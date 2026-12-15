import { Types } from "mongoose";
import { pathToFileURL } from "node:url";
import UserProject from "../../models/UserProject.js";
import { actualizarContratos } from "../escrituraContratos.js";
import { ArcaAltasLog } from "../../models/ArcaAltasLog.js";
import { clavesDeContratos } from "../claveDeContrato.js";
import { abrirSesionArca, credencialesDe, guardarSesion } from "./navegador.js";
import { MOTOR_ALTAS } from "./motor.js";
import { soltarCandado, tomarCandado } from "./candadoArca.js";
import { ItemLoteAltas, LoteAltasError, LoteAltasValidado, validarLoteAltas } from "./validarLoteAltas.js";
import { EventoTandas, GuardadoTandas, ItemTanda, ResultadoTandas, correrTandas } from "./tandasAltas.js";
import type { ModoAltas } from "./cotejoAltas.js";
import { aplicarTransicion, estadoDestinoPorProposito } from "../estadoTransicionAutomaticaService.js";
import { encadenarDescarga } from "./descargaEncadenada.js";
import { presentadasDeLaCorrida } from "./colaEncadenada.js";

/**
 * PRESENTADA EN ARCA → GENERAR DOCUMENTOS (01/11/2026, pedido del usuario). Apenas ARCA confirma el
 * alta, el trámite impositivo terminó: el contrato pasa al estado que alimenta la carpeta de altas
 * (el mismo al que lo lleva la constancia, ver `registrarAltaDeContrato`), sin esperar a que se baje
 * la constancia. La constancia se sigue bajando igual —la busca por `altaArcaPresentada`, no por el
 * estado— y cuando llega ya no mueve nada («ya_estaba»).
 *
 * Sólo hacia adelante (`aplicarTransicion`), y nunca corta la corrida: si falla, queda el log.
 */
/** El contrato de un ítem de la corrida para el servicio de escritura (D4): por su clave; la posición, si no la tiene. */
function contratoDelItem(claves: Map<string, Types.ObjectId | null>, i: { userProjectId: string; contractIndex: number }): { contratoKey?: unknown; posicion?: number } {
  const clave = claves.get(`${i.userProjectId}:${i.contractIndex}`);
  return clave ? { contratoKey: clave } : { posicion: i.contractIndex };
}

export async function avanzarPresentada(userProjectId: string, contractIndex: number): Promise<void> {
  try {
    const destino = await estadoDestinoPorProposito("alta_temprana");
    if (!destino) return;
    const up = await UserProject.findById(userProjectId);
    if (!up?.contracts[contractIndex]) return;
    await aplicarTransicion(up, contractIndex, destino);
  } catch (e: any) {
    console.error("Altas ARCA: la presentada no pudo pasar a Generar Documentos:", e?.message || e);
  }
}

/**
 * PRESENTAR ALTAS EN ARCA DESDE EL SERVIDOR: Carga Masiva (archivo de 130) o Altas Masivas (pegado
 * de 85, de a 9 por tanda: cualquier cantidad, en tandas sucesivas — ver `tandasAltas.ts`).
 *
 * Mismo mecanismo que la validación de obras sociales (`corridaServidor.ts`): arranca, vuelve
 * enseguida, y el progreso se sigue por eventos que el modal pide cada ~2 s. Comparte con ella el
 * CANDADO (`candadoArca.ts`): usan la misma sesión de ARCA y no pueden correr a la vez.
 *
 * Lo que agrega es que ESTA corrida no se deshace. Las reglas:
 *
 *   · El lote lo decide el servidor (`validarLoteAltas.ts`): cada registro se coteja contra la base.
 *   · «Detener» funciona hasta el paso ANTERIOR al envío. Desde el evento `irreversible` ya no.
 *     En Altas Masivas por tandas corta al TERMINAR la tanda en curso: una tanda no se abandona.
 *   · Nunca se reintenta un Enviar ni un Aceptar. Si después del click algo falla o no se puede leer,
 *     el resultado es «indeterminado», y queda así en el contrato para que nadie lo vuelva a presentar
 *     sin mirar ARCA primero.
 *   · En desarrollo corre EN SECO por defecto (ver `enSecoForzado`).
 */

export type EventoAltas =
  | { tipo: "abriendo" }
  | { tipo: "sesion"; seLogueo: boolean }
  | { tipo: "empleadoraVerificada"; cuit: string }
  | { tipo: "pantalla"; que: string }
  | { tipo: "novedadCreada"; codigo: string }
  | { tipo: "archivoCargado" }
  | { tipo: "validacion"; estado: string; errores: string; registrosLeidos: number; enviados: number }
  | { tipo: "grillaVacia" }
  | { tipo: "pegado"; registros: number }
  | { tipo: "grillaCargada"; cuils: string[] }
  | { tipo: "irreversible"; que: "enviar" | "aceptar" }
  | { tipo: "enviada"; estado: string; fechaPresentacion: string; nroTransaccion: string }
  | { tipo: "persona"; cuil: string; estado: "alta" | "rechazada" | "devuelta" | "indeterminado"; motivo?: string }
  | { tipo: "dialogoInesperado"; mensaje: string }
  | EventoTandas
  | { tipo: "seco"; codigoNovedad?: string }
  | { tipo: "indeterminado"; comoVerificar: string }
  | { tipo: "fin"; resultado: string }
  | { tipo: "fallo"; mensaje: string; textoArca?: string; codigoNovedad?: string };

interface CorridaAltas {
  tenantId: string;
  tipo: ModoAltas;
  empresaId: string;
  empresaRazonSocial: string;
  empresaCuit: string;
  /** Con el REGISTRO tal cual se manda a ARCA: la pantalla muestra exactamente lo que se presentó. */
  personas: Array<{ cuil: string; nombre: string; registro?: string }>;
  total: number;
  enSeco: boolean;
  eventos: EventoAltas[];
  terminada: boolean;
  /** Se apretó (o se está por apretar) el botón que no se deshace. Desde acá «Detener» no corta. */
  irreversible: boolean;
  /** Altas Masivas: la corrida va por tandas, y «Detener» corta al terminar la que está en curso. */
  porTandas: boolean;
  detenerPedido: boolean;
  /** ARCA abrió un diálogo que nadie esperaba: la corrida por tandas no arranca otra tanda. */
  dialogoInesperado?: string;
  /** Lo que venía en la selección y no se presenta porque ya tenía marca (ver `validarLoteAltas`). */
  descartadas: Array<{ cuil: string; nombre: string; motivo: "presentada" | "incierta" }>;
  /**
   * Altas de la selección que ya estaban hechas a mano en ARCA (idénticas en las Relaciones Laborales
   * sincronizadas): se adoptaron como presentadas y no se presentan. En seco, las que SE ADOPTARÍAN.
   */
  externas?: Array<{ cuil: string; nombre: string; motivo: string; enSeco: boolean }>;
  señal: { cortada: boolean };
  arrancadaEl: Date;
  /** La lanzó la presentación automática de las 14 h (ver `presentacionAutomatica.ts`), no una persona. */
  automatica?: boolean;
}

/** Una por tenant, en memoria, igual que la de obras sociales (ver allí por qué). */
const corridas = new Map<string, CorridaAltas>();

export const corridaAltasDe = (tenantId: string): CorridaAltas | undefined => corridas.get(tenantId);

/**
 * En desarrollo NO se presenta nada de verdad salvo que se pida explícito con
 * `ARCA_ALTAS_EN_SECO=false`. En producción es real salvo `ARCA_ALTAS_EN_SECO=true`. El cliente puede
 * pedir seco, nunca lo contrario.
 */
export const enSecoForzado = (): boolean => {
  const v = String(process.env.ARCA_ALTAS_EN_SECO || "").toLowerCase();
  if (v === "true") return true;
  if (v === "false") return false;
  return process.env.NODE_ENV !== "production";
};

export function detenerCorridaAltas(tenantId: string): { detenida: boolean; motivo?: string } {
  const c = corridas.get(tenantId);
  if (!c || c.terminada) return { detenida: false, motivo: "No hay una corrida de altas en curso." };
  if (c.porTandas) {
    // No se corta en el medio de una tanda: lo que ya está en la grilla de ARCA se termina de presentar
    // y se guarda. La que no arranca es la tanda siguiente.
    c.detenerPedido = true;
    return { detenida: true, motivo: "Se detiene al terminar la tanda en curso." };
  }
  if (c.irreversible) return { detenida: false, motivo: "Ya se apretó el botón que presenta las altas: no se puede detener. Esperá el resultado." };
  c.señal.cortada = true;
  return { detenida: true };
}

export async function arrancarCorridaAltas(opts: {
  tenantId: string;
  tenantObjectId: any;
  usuarioId?: string;
  modo: ModoAltas;
  empresaId: string;
  items: ItemLoteAltas[];
  enSeco?: boolean;
  forzar?: boolean;
  automatica?: boolean;
}): Promise<{ total: number; enSeco: boolean; empresa: LoteAltasValidado["empresa"] }> {
  const { tenantId, tenantObjectId, usuarioId, modo } = opts;
  // El candado ANTES de cualquier await: dos clicks seguidos no pueden arrancar dos corridas.
  tomarCandado(tenantId, modo);
  try {
    /*
      ANTES DE VALIDAR, LAS ALTAS YA HECHAS A MANO EN ARCA (04/11/2026): las altas pendientes de esta
      empleadora que están idénticas en las Relaciones Laborales sincronizadas se adoptan como presentadas
      y salen del lote —nunca se presenta un alta que ya existe—. Toda la empleadora y no sólo la selección:
      el prechequeo del modal (`/bloqueadas`) ya sacó del lote las que ARCA tiene ese día, avisando que se
      adoptan. En seco no se escribe nada: sólo se informa, y sólo de la selección.
      También con «Forzar»: forzar saltea controles, no autoriza a presentar dos veces la misma alta.
    */
    const secoPedido = enSecoForzado() || !!opts.enSeco;
    const { adoptarAltasExternas } = await import("./adopcionAltasExternas.js");
    const adopcion = await adoptarAltasExternas({
      tenantObjectId,
      detectadaPor: "presentacion_masiva",
      usuarioId,
      enSeco: secoPedido,
      ...(secoPedido ? { soloContratos: opts.items.map((i) => ({ userProjectId: String(i?.userProjectId || ""), contractIndex: Number(i?.contractIndex) })) } : { empresaId: opts.empresaId }),
    });
    const externas = adopcion.filter((r) => r.decision === "adoptar" && (r.accion === "marcada_presentada" || r.accion === "en_seco"));
    const fueraDelLote = new Set(externas.map((r) => `${r.userProjectId}:${r.contractIndex}`));
    const items = opts.items.filter((i) => !fueraDelLote.has(`${String(i?.userProjectId || "")}:${Number(i?.contractIndex)}`));
    if (items.length === 0) {
      throw new LoteAltasError(
        secoPedido
          ? `Las ${externas.length} altas de la selección ya están hechas a mano en ARCA: en una corrida de verdad se adoptarían como alta externa, sin presentar nada.`
          : `Las ${externas.length} altas de la selección ya estaban hechas a mano en ARCA: se adoptaron como alta externa (quedan presentadas y siguen el circuito). No queda nada por presentar.`,
      );
    }
    // Altas Masivas valida TODA la selección de una vez, sin tope, y saltea lo ya presentado: así
    // una corrida cortada se relanza con la misma selección y no duplica.
    const lote = await validarLoteAltas({ tenantObjectId, modo, empresaId: opts.empresaId, items, forzar: !!opts.forzar, descartarPresentadas: modo === "altas_masivas" });
    if (lote.items.length === 0 && !lote.descartadas.some((d) => d.motivo === "incierta")) {
      throw new LoteAltasError("Todos los contratos de la selección ya están presentados en ARCA: no queda nada por presentar.");
    }
    const cred = await credencialesDe(tenantId);
    if (!cred) throw new Error("Faltan las credenciales de ARCA. Cargalas en Configuración → ARCA → Conexión.");
    const enSeco = enSecoForzado() || !!opts.enSeco;

    const corrida: CorridaAltas = {
      tenantId,
      tipo: modo,
      empresaId: lote.empresa._id,
      empresaRazonSocial: lote.empresa.razonSocial,
      empresaCuit: lote.empresa.cuit,
      personas: lote.items.map((i) => ({ cuil: i.cuil, nombre: i.nombre, registro: i.registro })),
      total: lote.items.length,
      enSeco,
      eventos: [],
      terminada: false,
      irreversible: false,
      porTandas: modo === "altas_masivas",
      detenerPedido: false,
      descartadas: lote.descartadas.map((d) => ({ cuil: d.cuil, nombre: d.nombre, motivo: d.motivo })),
      externas: externas.map((r) => ({ cuil: r.cuil, nombre: r.nombre, motivo: r.motivo, enSeco: r.accion === "en_seco" })),
      señal: { cortada: false },
      arrancadaEl: new Date(),
      automatica: !!opts.automatica,
    };
    corridas.set(tenantId, corrida);
    void (modo === "altas_masivas" ? correrPorTandas : correr)({ corrida, lote, tenantObjectId, usuarioId, cred });
    return { total: lote.items.length, enSeco, empresa: lote.empresa };
  } catch (e) {
    soltarCandado(tenantId, modo);
    throw e;
  }
}

async function correr(o: { corrida: CorridaAltas; lote: LoteAltasValidado; tenantObjectId: any; usuarioId?: string; cred: NonNullable<Awaited<ReturnType<typeof credencialesDe>>> }) {
  const { corrida, lote, tenantObjectId, usuarioId, cred } = o;
  const emitir = (e: EventoAltas) => {
    if (e.tipo === "irreversible") corrida.irreversible = true;
    corrida.eventos.push(e);
  };
  const inicio = Date.now();
  let sesion: Awaited<ReturnType<typeof abrirSesionArca>> | null = null;
  let r: any = null;
  let resultado = "fallo";
  let error: string | undefined;
  let textoArca: string | undefined;
  let codigoNovedad: string | undefined;

  try {
    emitir({ tipo: "abriendo" });
    sesion = await abrirSesionArca(corrida.tenantId, cred);
    emitir({ tipo: "sesion", seLogueo: sesion.seLogueo });
    // Como URL `file://`: en Windows una ruta absoluta («C:\…») no se puede importar tal cual.
    const motor = (await import(pathToFileURL(MOTOR_ALTAS).href)) as any;
    const comun = { page: sesion.page, empresaCuit: lote.empresa.cuit, enSeco: corrida.enSeco, onProgreso: emitir, señal: corrida.señal };
    r =
      lote.modo === "carga_masiva"
        ? await motor.cargaMasiva({ ...comun, txt: lote.texto, registros: lote.items.length })
        : await motor.altasMasivas({ ...comun, texto: lote.texto, cuils: lote.items.map((i) => i.cuil) });
    resultado = r?.resultado || "indeterminado";
    codigoNovedad = r?.codigoNovedad;
    emitir({ tipo: "fin", resultado });
  } catch (e: any) {
    error = String(e?.message || e);
    textoArca = e?.textoArca;
    codigoNovedad = e?.codigoNovedad || codigoNovedad;
    if (corrida.irreversible) {
      // Algo falló DESPUÉS de apretar el botón: no sabemos si ARCA lo tomó. No se reintenta: se marca
      // indeterminado para que alguien lo mire en ARCA antes de volver a presentar.
      resultado = "indeterminado";
      emitir({ tipo: "indeterminado", comoVerificar: `Después de presentar hubo un error (${error}). Revisá en ARCA si las altas figuran antes de hacer nada: NO las vuelvas a presentar desde acá.` });
      emitir({ tipo: "fin", resultado });
    } else {
      resultado = e?.detenido ? "detenida" : "fallo";
      emitir({ tipo: "fallo", mensaje: error, textoArca, codigoNovedad });
    }
  } finally {
    const s: any = sesion;
    if (s && !error) await guardarSesion(corrida.tenantId, s.ctx).catch(() => {});
    await s?.browser.close().catch(() => {});
    soltarCandado(corrida.tenantId, lote.modo);
    // «Terminada» DESPUÉS de soltar el candado: cerrar el navegador tarda, y en ese rato la pantalla
    // veía una corrida terminada con la sesión todavía tomada y avisaba «hay otra corrida de ARCA en
    // curso» justo cuando la propia acababa de salir bien.
    corrida.terminada = true;

    // Resultado por contrato. Solo se escribe en el contrato lo que se PRESENTÓ (o puede haberse
    // presentado): un seco, un fallo antes del envío o un «Detener» no dejan marca.
    const porCuil = new Map<string, { estado: string; motivo?: string }>((r?.porPersona || []).map((p: any) => [String(p.cuil), { estado: p.estado, motivo: p.motivo }]));
    const resultadoDe = (cuil: string): { log: string; contrato?: "presentada" | "indeterminado" | "fallida"; motivo?: string } => {
      if (resultado === "seco" || resultado === "detenida" || (resultado === "fallo" && !corrida.irreversible)) return { log: resultado };
      if (lote.modo === "carga_masiva") return resultado === "enviada" ? { log: "presentada", contrato: "presentada" } : { log: "indeterminado", contrato: "indeterminado" };
      const p = porCuil.get(cuil);
      if (p?.estado === "alta") return { log: "presentada", contrato: "presentada" };
      if (p?.estado === "rechazada") return { log: "rechazada", contrato: "fallida", motivo: p.motivo };
      return { log: "indeterminado", contrato: "indeterminado" };
    };

    const claves = await clavesDeContratos(lote.items).catch(() => new Map<string, Types.ObjectId | null>());
    const log = await ArcaAltasLog.create({
      tenantId: tenantObjectId,
      tipo: lote.modo,
      usuarioId: usuarioId && Types.ObjectId.isValid(usuarioId) ? usuarioId : undefined,
      empresaId: lote.empresa._id,
      empresaCuit: lote.empresa.cuit,
      empresaRazonSocial: lote.empresa.razonSocial,
      enSeco: corrida.enSeco,
      contratos: lote.items.map((i) => {
        const x = resultadoDe(i.cuil);
        return { userProjectId: i.userProjectId, contractIndex: i.contractIndex, contratoKey: claves.get(`${i.userProjectId}:${i.contractIndex}`) ?? null, cuil: i.cuil, nombre: i.nombre, resultado: x.log, motivo: x.motivo };
      }),
      codigoNovedad,
      nroTransaccion: r?.nroTransaccion,
      fechaPresentacion: r?.fechaPresentacion,
      estadoArca: r?.estado,
      resultado,
      irreversible: corrida.irreversible,
      pasoFallido: error ? corrida.eventos.filter((e) => e.tipo !== "fallo").slice(-1)[0]?.tipo : undefined,
      error,
      textoArca,
      dialogos: r?.dialogos,
      seLogueo: s?.seLogueo,
      tiempos: s?.tiempos,
      duracionMs: Date.now() - inicio,
      htmlResultado: r?.html,
    }).catch((e: any) => {
      console.error("Altas ARCA: no pude guardar el log:", e?.message || e);
      return null;
    });

    for (const i of lote.items) {
      const x = resultadoDe(i.cuil);
      if (!x.contrato) continue;
      // Por el servicio de escritura (D4): por su clave (la posición, si no la tiene).
      await actualizarContratos(i.userProjectId, [
        {
          ...contratoDelItem(claves, i),
          set: {
            altaArcaPresentada: {
              via: lote.modo,
              fecha: new Date(),
              resultado: x.contrato,
              codigoNovedad,
              nroTransaccion: r?.nroTransaccion,
              motivo: x.motivo,
              logId: log?._id,
            },
          },
          // Llegó a ARCA (con el resultado que sea): un envío más. Ver `enviosArca` en UserProject.
          inc: { enviosArca: 1 },
        },
      ]      ).catch((e: any) => console.error("Altas ARCA: no pude marcar el contrato:", e?.message || e));
      if (x.contrato === "presentada") await avanzarPresentada(i.userProjectId, i.contractIndex);
    }
    // Lo presentado se baja enseguida (ver `descargaEncadenada.ts`): después de marcar los contratos, que es de donde sale la cola.
    void encadenarDescarga({
      tenantId: corrida.tenantId,
      tenantObjectId,
      empresaId: lote.empresa._id,
      empresaRazonSocial: lote.empresa.razonSocial,
      items: lote.items.filter((i) => resultadoDe(i.cuil).contrato === "presentada").map((i) => ({ userProjectId: i.userProjectId, contractIndex: i.contractIndex })),
      terminadaEl: new Date(),
      logId: log?._id ? String(log._id) : null,
      automatica: !!corrida.automatica,
      usuarioId,
    });
  }
}

/** Pausa entre tandas: el ritmo de una persona, no el de un script. Configurable para los tests. */
const pausaEntreTandas = (): Promise<void> => {
  const base = Number(process.env.ARCA_ALTAS_PAUSA_TANDAS_MS);
  const ms = (Number.isFinite(base) && base >= 0 ? base : 4000) + Math.floor(Math.random() * 2000);
  return new Promise((r) => setTimeout(r, ms));
};

/** Cómo se llama en el contrato y en el log cada estado de una persona de la corrida por tandas. */
const NOMBRE_EN_LOG: Record<string, string> = { registrada: "presentada", rechazada: "rechazada", incierta: "indeterminado", pendiente: "pendiente", seco: "seco", presentando: "indeterminado" };

/**
 * ALTAS MASIVAS POR TANDAS. El orden lo decide `correrTandas` (`tandasAltas.ts`); acá se le dan el
 * navegador y la base.
 *
 * Lo que cambia respecto de `correr` es CUÁNDO se escribe: el contrato se marca «presentando» antes
 * de cada «Aceptar» y con su resultado apenas ARCA contesta, tanda por tanda. Si el servidor se cae
 * a mitad, lo que quedó «presentando» no se vuelve a presentar: la corrida siguiente lo consulta.
 */
async function correrPorTandas(o: { corrida: CorridaAltas; lote: LoteAltasValidado; tenantObjectId: any; usuarioId?: string; cred: NonNullable<Awaited<ReturnType<typeof credencialesDe>>> }) {
  const { corrida, lote, tenantObjectId, usuarioId, cred } = o;
  const emitir = (e: EventoAltas) => {
    if (e.tipo === "dialogoInesperado") corrida.dialogoInesperado = e.mensaje;
    corrida.eventos.push(e);
  };
  const inicio = Date.now();
  let sesion: Awaited<ReturnType<typeof abrirSesionArca>> | null = null;
  let r: ResultadoTandas | null = null;
  let resultado = "fallo";
  let error: string | undefined;

  // Etapa 2c: la clave de cada contrato, una sola consulta antes de presentar (los ítems traen sólo la posición).
  const claves = await clavesDeContratos(lote.items).catch(() => new Map<string, Types.ObjectId | null>());
  const claveDe = (i: { userProjectId: string; contractIndex: number }) => claves.get(`${i.userProjectId}:${i.contractIndex}`) ?? null;
  const contratosParaLog = (resultados: ResultadoTandas["resultados"] | null) =>
    resultados
      ? resultados.map((x) => ({ userProjectId: x.item.userProjectId, contractIndex: x.item.contractIndex, contratoKey: claveDe(x.item), cuil: x.item.cuil, nombre: x.item.nombre, registro: x.item.registro, resultado: NOMBRE_EN_LOG[x.estado] || x.estado, motivo: x.motivo, tanda: x.tanda, cat: x.cat, porConsulta: x.porConsulta }))
      : lote.items.map((i) => ({ userProjectId: i.userProjectId, contractIndex: i.contractIndex, contratoKey: claveDe(i), cuil: i.cuil, nombre: i.nombre, registro: i.registro, resultado: "pendiente" }));

  // El log se crea ANTES de presentar y se va completando por tanda: si el servidor se cae, queda.
  const log = await ArcaAltasLog.create({
      automatica: corrida.automatica || undefined,
    tenantId: tenantObjectId,
    tipo: "altas_masivas",
    usuarioId: usuarioId && Types.ObjectId.isValid(usuarioId) ? usuarioId : undefined,
    empresaId: lote.empresa._id,
    empresaCuit: lote.empresa.cuit,
    empresaRazonSocial: lote.empresa.razonSocial,
    enSeco: corrida.enSeco,
    contratos: contratosParaLog(null),
    resultado: "en_curso",
    irreversible: false,
  }).catch((e: any) => {
    console.error("Altas ARCA: no pude crear el log:", e?.message || e);
    return null;
  });

  // Por el servicio de escritura (D4): por su clave (la posición, si no la tiene).
  const marcar = async (i: ItemTanda, campos: Record<string, unknown>, envio = false) => {
    await actualizarContratos(i.userProjectId, [{ ...contratoDelItem(claves, i), set: { altaArcaPresentada: { via: "altas_masivas", fecha: new Date(), logId: log?._id, ...campos } }, ...(envio ? { inc: { enviosArca: 1 } } : {}) }]);
  };
  /*
    LOS INTENTOS PREVIOS DE CADA CONTRATO, leídos ANTES de tocar nada: `marcar` reescribe el subdocumento
    `altaArcaPresentada` entero (también al poner «presentando»), y el contador de rechazos de la
    automática se perdería. Se lee una vez por corrida, sólo ese subcampo de cada contrato.
    Ver `MAX_INTENTOS_AUTOMATICOS` en `horarioAltasAutomaticas.ts`.
  */
  const previoDe = new Map<string, { intentos: number; primerIntentoEl?: Date }>();
  {
    const ids = [...new Set(lote.items.map((i) => i.userProjectId))];
    const ups: any[] = ids.length > 0 ? await UserProject.find({ _id: { $in: ids } }).select("contracts.altaArcaPresentada contracts.estadoContrato").lean() : [];
    for (const u of ups) {
      (u.contracts || []).forEach((c: any, idx: number) => {
        const a = c?.altaArcaPresentada;
        if (a?.intentos) previoDe.set(`${u._id}:${idx}`, { intentos: Number(a.intentos) || 0, primerIntentoEl: a.primerIntentoEl });
      });
    }
  }
  const conteoPrevio = (i: ItemTanda) => previoDe.get(`${i.userProjectId}:${i.contractIndex}`);
  // Sin `catch` a propósito: si no se puede dejar el rastro, la tanda NO se presenta (ver `correrTandas`).
  const guardar: GuardadoTandas = {
    presentando: async (items, tanda) => {
      for (const i of items) await marcar(i, { resultado: "presentando", tanda, ...(conteoPrevio(i) || {}) });
    },
    resultado: async (x) => {
      if (x.estado === "pendiente") {
        // No se presentó: se borra la marca de «presentando», y solo esa.
        await actualizarContratos(x.item.userProjectId, [{ ...contratoDelItem(claves, x.item), unset: ["altaArcaPresentada"], si: { "altaArcaPresentada.resultado": "presentando" } }]);
        return;
      }
      const res = x.estado === "registrada" ? "presentada" : x.estado === "rechazada" ? "fallida" : "indeterminado";
      // Un rechazo de la AUTOMÁTICA suma un intento; el de una presentación a mano (forzada o manual) conserva lo que había.
      const previo = conteoPrevio(x.item);
      const conteo = res === "fallida" && corrida.automatica ? { intentos: (previo?.intentos || 0) + 1, primerIntentoEl: previo?.primerIntentoEl || new Date() } : res === "fallida" ? previo : undefined;
      // Un envío a ARCA es un resultado de una tanda presentada; el de una consulta de una incierta de
      // otra corrida (sin tanda) no se volvió a mandar.
      // El registro rechazado queda guardado: el rechazo por alta activa se destraba si cambian sus fechas (ver `secuenciaPorPersona.ts`).
      await marcar(x.item, { resultado: res, tanda: x.tanda, motivo: x.motivo, cat: x.cat, porConsulta: x.porConsulta || undefined, ...(conteo || {}), ...(res === "fallida" ? { registro: x.item.registro } : {}) }, x.tanda !== undefined);
      if (res === "presentada") await avanzarPresentada(x.item.userProjectId, x.item.contractIndex);
    },
    tanda: async (t, resultados) => {
      if (!log) return;
      await ArcaAltasLog.updateOne({ _id: log._id }, { $push: { tandas: t }, $set: { contratos: contratosParaLog(resultados), irreversible: true } }).catch((e: any) => console.error("Altas ARCA: no pude actualizar el log:", e?.message || e));
    },
  };

  try {
    emitir({ tipo: "abriendo" });
    sesion = await abrirSesionArca(corrida.tenantId, cred);
    emitir({ tipo: "sesion", seLogueo: sesion.seLogueo });
    const motor = (await import(pathToFileURL(MOTOR_ALTAS).href)) as any;
    const page = sesion.page;
    const comun = { page, empresaCuit: lote.empresa.cuit, onProgreso: emitir };
    const aItem = (i: { userProjectId: string; contractIndex: number; cuil: string; nombre: string; registro: string }): ItemTanda => ({ userProjectId: i.userProjectId, contractIndex: i.contractIndex, cuil: i.cuil, nombre: i.nombre, registro: i.registro });
    r = await correrTandas({
      items: lote.items.map(aItem),
      // La automática no se traba con los rechazos (pedido del 20/10/2026): pega la vuelta entera. Los
      // errores de sesión o del motor la siguen cortando. La manual mantiene el corte por rechazos seguidos.
      maxRechazos: corrida.automatica ? Infinity : undefined,
      inciertas: lote.descartadas.filter((d) => d.motivo === "incierta").map(aItem),
      enSeco: corrida.enSeco,
      motor: {
        leerTope: () => motor.leerTopeAltasMasivas(comun),
        // «Detener» no entra al motor: corta entre tandas (`cortePedido`), nunca en el medio de una.
        // `yaAdentro`: la empleadora ya se eligió al leer el tope. Volver al selector de CUIT desde
        // adentro cierra la sesión de ARCA (FinSession), y la primera tanda moría ahí.
        presentar: (t) => motor.altasMasivas({ ...comun, ...t, yaAdentro: true, enSeco: corrida.enSeco, señal: { cortada: false } }),
        consultar: (c) => motor.consultarAltaPorCuil({ page, ...c }),
      },
      guardar,
      emitir,
      cortePedido: () =>
        corrida.dialogoInesperado
          ? { motivo: "dialogo", mensaje: `ARCA preguntó algo que no se esperaba («${corrida.dialogoInesperado}») y se respondió que no. Se cortó antes de la tanda siguiente: mirá la pantalla de ARCA.` }
          : corrida.detenerPedido
            ? { motivo: "detenida", mensaje: "Detenida a pedido, al terminar la tanda en curso." }
            : null,
      pausa: pausaEntreTandas,
    });
    resultado = r.corte ? (r.corte.motivo === "detenida" ? "detenida" : "cortada") : corrida.enSeco ? "seco" : r.resultados.some((x) => x.estado === "incierta") ? "indeterminado" : "aceptada";
    error = r.corte && r.corte.motivo !== "detenida" ? r.corte.mensaje : undefined;
    emitir({ tipo: "fin", resultado });
  } catch (e: any) {
    error = String(e?.message || e);
    emitir({ tipo: "fallo", mensaje: error, textoArca: e?.textoArca });
  } finally {
    const s: any = sesion;
    if (s && !error) await guardarSesion(corrida.tenantId, s.ctx).catch(() => {});
    await s?.browser.close().catch(() => {});
    soltarCandado(corrida.tenantId, "altas_masivas");
    // «Terminada» después de soltar el candado (ver `correr`).
    corrida.terminada = true;
    if (log) {
      await ArcaAltasLog.updateOne(
        { _id: log._id },
        {
          $set: {
            ...(r ? { contratos: contratosParaLog(r.resultados), topeEnPantalla: r.topeEnPantalla ?? undefined, topeUsado: r.tope, motivoCorte: r.corte?.motivo } : {}),
            resultado,
            error,
            seLogueo: s?.seLogueo,
            tiempos: s?.tiempos,
            duracionMs: Date.now() - inicio,
          },
        },
      ).catch((e: any) => console.error("Altas ARCA: no pude cerrar el log:", e?.message || e));
    }
    /*
      LA DESCARGA ENCADENADA (11/11/2026): las altas que ARCA aceptó en esta corrida se bajan ya, con la
      relación todavía activa, en vez de esperar a la descarga de las 15:00 (para entonces la jornada
      terminó y ARCA da la constancia de baja). Se encola y sigue sola: espera el candado y a que
      termine la fila de presentaciones (ver `colaEncadenada.ts`). En seco no hay nada que bajar.
    */
    if (r && !corrida.enSeco) {
      void encadenarDescarga({
        tenantId: corrida.tenantId,
        tenantObjectId,
        empresaId: lote.empresa._id,
        empresaRazonSocial: lote.empresa.razonSocial,
        items: presentadasDeLaCorrida(r.resultados),
        terminadaEl: new Date(),
        logId: log?._id ? String(log._id) : null,
        automatica: !!corrida.automatica,
        usuarioId,
      });
    }
  }
}
