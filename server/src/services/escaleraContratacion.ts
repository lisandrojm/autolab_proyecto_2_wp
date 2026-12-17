import { Types } from "mongoose";
import { EscaleraContratacion } from "../models/EscaleraContratacion.js";
import { TipoContrato } from "../models/TipoContrato.js";
import { ContratoFrame } from "../models/ContratoFrame.js";
import { Company } from "../models/Company.js";
import { Project } from "../models/Project.js";
import { User } from "../models/User.js";
import UserProject from "../models/UserProject.js";
import {
  CONFIG_ESCALERA_POR_DEFECTO,
  DIAS_POR_MES,
  entraEnLaEscalera,
  tipoEnLaEscalera,
  infoDePruebaVisible,
  normalizarConfigEscalera,
  plazoEnMeses,
  sugerirPlazo,
  sumarDias,
  finDePrueba,
  validarConfigEscalera,
  type ConfigEscalera,
  type SugerenciaEscalera,
} from "../compartido/escaleraContratacion.js";
import { tipoDelCatalogo } from "../compartido/vacaciones/tipoDeContrato.js";
import { antiguedadAlInicio, type AntiguedadAlInicio } from "../utils/antiguedadEscalera.js";
import { cambioDeBajaSegunArca } from "../utils/bajasArcaContrato.js";
import { fechaISO, hoyArgentina } from "../utils/contratoVigencia.js";
import { fechaISOExpr } from "../utils/contratosQueRigen.js";
import { relacionesArcaDe, type RelacionArcaResumida } from "./arca/altasVigentes.js";
import { lectorDeTramites } from "./superposicion.js";
import { DecisionContinuidad } from "../models/DecisionContinuidad.js";

/*
  LA ESCALERA DE CONTRATACIÓN EN EL SERVER (29/11/2026): leer y guardar la configuración del tenant, y armar la
  sugerencia de cada contrato con los datos de la base. El cálculo en sí es puro (`compartido/escaleraContratacion.ts`
  y `utils/antiguedadEscalera.ts`); acá sólo se junta lo que necesita, EN BLOQUE: Por vencer pide la sugerencia de
  todos sus contratos a la vez, y con ~90 KB/s desde Atlas una consulta por persona no se puede.
*/

/* ─── Configuración ─── */

const CACHE_CONFIG_MS = 30_000;
const cacheConfig = new Map<string, { hasta: number; config: ConfigEscalera }>();

/** La configuración del tenant; sin documento guardado, la de fábrica (todo apagado). */
export async function leerConfigEscalera(tenantId: Types.ObjectId | string): Promise<ConfigEscalera> {
  const clave = String(tenantId);
  const guardada = cacheConfig.get(clave);
  if (guardada && guardada.hasta > Date.now()) return guardada.config;
  const doc: any = await EscaleraContratacion.findOne({ tenantId: new Types.ObjectId(clave) }).lean();
  const config = doc
    ? normalizarConfigEscalera({ ...doc, tipoAPruebaId: doc.tipoAPruebaId ? String(doc.tipoAPruebaId) : null, tipoIndeterminadoId: doc.tipoIndeterminadoId ? String(doc.tipoIndeterminadoId) : null, tiposIncluidosIds: (doc.tiposIncluidosIds || []).map(String) })
    : { ...CONFIG_ESCALERA_POR_DEFECTO, tiposIncluidosIds: [] };
  cacheConfig.set(clave, { hasta: Date.now() + CACHE_CONFIG_MS, config });
  return config;
}

export class ErrorEscalera extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/**
 * Guarda lo que manda la pantalla. Además de la regla pura, lo que sólo se sabe con el catálogo (revisión del
 * 29/11/2026): los tipos «indeterminado» y «a prueba» tienen que ser de tiempo indeterminado y estar activos, y los
 * tildados, elegibles (alta temprana, no indeterminados) y activos — lo mismo que ofrecen los selectores.
 */
export async function guardarConfigEscalera(tenantId: Types.ObjectId, body: any, userId: string): Promise<ConfigEscalera> {
  const config = normalizarConfigEscalera(body);
  const error = validarConfigEscalera(config);
  if (error) throw new ErrorEscalera(error);
  const tipos = new Map((await tiposParaLaEscalera()).map((t) => [t.id, t]));
  for (const [id, cual] of [
    [config.tipoIndeterminadoId, "de tiempo indeterminado"],
    [config.tipoAPruebaId, "«a prueba»"],
  ] as const) {
    if (!id) continue;
    const t = tipos.get(id);
    if (!t) throw new ErrorEscalera(`El tipo ${cual} elegido ya no existe.`);
    if (!t.esTiempoIndeterminado || !t.activo) throw new ErrorEscalera(`El tipo ${cual} tiene que ser por tiempo indeterminado y estar activo («${t.nombre}» no lo es).`);
  }
  const noValidos = config.tiposIncluidosIds.map((id) => ({ id, t: tipos.get(id) })).filter((x) => !x.t || !x.t.elegible || !x.t.activo);
  if (noValidos.length) throw new ErrorEscalera(`Estos tipos tildados ya no pueden entrar en la escalera (tienen que ser de alta temprana, no indeterminados y activos): ${noValidos.map((x) => x.t?.nombre || "uno que ya no existe").join(", ")}. Destildalos.`);
  await EscaleraContratacion.updateOne(
    { tenantId },
    {
      $set: {
        ...config,
        tipoAPruebaId: config.tipoAPruebaId ? new Types.ObjectId(config.tipoAPruebaId) : null,
        tipoIndeterminadoId: config.tipoIndeterminadoId ? new Types.ObjectId(config.tipoIndeterminadoId) : null,
        tiposIncluidosIds: config.tiposIncluidosIds.map((id) => new Types.ObjectId(id)),
        actualizadoPor: new Types.ObjectId(userId),
      },
    },
    { upsert: true },
  );
  cacheConfig.delete(String(tenantId));
  return config;
}

/** Los tipos de contrato para elegir en la pantalla, con su trámite y si se pueden tildar (`elegible`). */
export async function tiposParaLaEscalera(): Promise<{ id: string; nombre: string; activo: boolean; esTiempoIndeterminado: boolean; tramite: string | null; elegible: boolean }[]> {
  const [tipos, tramiteDe]: [any[], Awaited<ReturnType<typeof lectorDeTramites>>] = await Promise.all([TipoContrato.find().select("name isActive orden data.esTiempoIndeterminado").sort({ orden: 1, name: 1 }).lean(), lectorDeTramites()]);
  return tipos.map((t) => {
    const tramite = tramiteDe({ contrato_id: String(t._id) } as any);
    return { id: String(t._id), nombre: String(t.name || ""), activo: t.isActive !== false, esTiempoIndeterminado: !!t.data?.esTiempoIndeterminado, tramite, elegible: entraEnLaEscalera(t.data, tramite) };
  });
}

/* ─── La sugerencia ─── */

export interface PedidoDeSugerencia {
  /** Para encontrar la respuesta. */
  clave: string;
  userId?: string | null;
  /** Si no hay usuario (o no tiene CUIL cargado): el de la solicitud. */
  cuil?: string | null;
  /** La empleadora del contrato (`companies._id`). */
  empresaId?: string | null;
  /** El tipo de contrato del catálogo (`contratos._id`). */
  tipoId?: string | null;
  /** O el contrato tal como está guardado: el tipo se resuelve con `tipoDelCatalogo` (los de FRAME no tienen `contrato_id`). */
  contrato?: { contrato_id?: unknown; nombre_contrato?: string | null; tipo_contrato_id?: unknown } | null;
  /** "YYYY-MM-DD": inicio del contrato nuevo. */
  inicio: string;
  projectId?: string | null;
  /** El contrato que se renueva (Por vencer): su duración es el último plazo, y se mira si se cumplió. */
  anterior?: { alta: string; baja: string; estadoContrato?: string | null } | null;
  /**
   * Un alta que todavía no tiene tipo (03/12/2026): se calcula con el último tipo de la escalera que la persona tuvo
   * con esa empleadora, o con el primero de la escalera. La respuesta dice qué tipo poner (`tipoId`).
   */
  tipoPorDefecto?: boolean;
}

export interface SugerenciaConContexto extends SugerenciaEscalera {
  antiguedad: AntiguedadAlInicio & { empresa: string; meses: number | null };
  ultimoPlazoMeses: number | null;
  /** Para mostrar: «Antigüedad con 2030 S.R.L.: 11,6 meses según ARCA (WeProdu: 10,2)». */
  textoAntiguedad: string;
  /** Los nombres del tipo sugerido y de la alternativa, para mostrar sin otro pedido. */
  tipoNombre: string;
  alternativaNombre: string;
}

const dig = (v: unknown) => String(v ?? "").replace(/\D/g, "");
/** Una relación de ARCA excluida a mano (mal cargada, 03/12/2026) no suma antigüedad; para todo lo demás sigue siendo de ARCA. */
const cuentaParaAntiguedad = (r: RelacionArcaResumida) => !r.excluidaDeAntiguedad;
const coma = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
/**
 * Los días de antigüedad como «3 años, 6 meses y 21 días» (03/12/2026, pedido del usuario: los meses solos no se
 * reconocían contra la antigüedad de Vacaciones). Se cuenta en calendario hacia atrás desde hoy.
 */
const enAniosMesesDias = (dias: number): string => {
  const fin = new Date(`${hoyArgentina()}T12:00:00Z`);
  const ini = new Date(fin.getTime() - Math.round(dias) * 86_400_000);
  let a = fin.getUTCFullYear() - ini.getUTCFullYear();
  let m = fin.getUTCMonth() - ini.getUTCMonth();
  let d = fin.getUTCDate() - ini.getUTCDate();
  if (d < 0) {
    m -= 1;
    d += new Date(Date.UTC(fin.getUTCFullYear(), fin.getUTCMonth(), 0)).getUTCDate();
  }
  if (m < 0) {
    a -= 1;
    m += 12;
  }
  const partes = [a ? `${a} ${a === 1 ? "año" : "años"}` : "", m ? `${m} ${m === 1 ? "mes" : "meses"}` : "", d || (!a && !m) ? `${d} ${d === 1 ? "día" : "días"}` : ""].filter(Boolean);
  return partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1]}` : partes[0];
};
const valido = (ids: (string | null | undefined)[]) => [...new Set(ids.filter((x): x is string => !!x && Types.ObjectId.isValid(x)))].map((x) => new Types.ObjectId(x));

/** Lo que se lee de cada contrato de las personas: sólo fechas, empresa, estado y tipo. Pesa poco. */
const contratosDeLasPersonas = (ids: Types.ObjectId[]) =>
  UserProject.aggregate([
    { $match: { userId: { $in: ids } } },
    {
      $project: {
        _id: 0,
        userId: 1,
        contratos: {
          $map: {
            input: { $ifNull: ["$contracts", []] },
            as: "c",
            in: {
              alta: fechaISOExpr("$$c.fecha_alta_contrato"),
              baja: fechaISOExpr("$$c.fecha_baja_contrato"),
              empresa: "$$c.empresaContratoId",
              estadoContrato: "$$c.estadoContrato",
              contrato_id: "$$c.contrato_id",
              nombre_contrato: "$$c.nombre_contrato",
              tipo_contrato_id: "$$c.tipo_contrato_id",
            },
          },
        },
      },
    },
  ]);

/**
 * LAS SUGERENCIAS DE UN BLOQUE DE CONTRATOS. `null` para cada uno que no entra (escalera apagada, o el tipo no es
 * un plazo fijo con alta temprana). Las que entran pero no tienen con qué calcular salen «sin_datos» con el motivo.
 */
export async function sugerenciasEscalera(tenantId: Types.ObjectId | string, pedidos: PedidoDeSugerencia[], hoy: string = hoyArgentina()): Promise<Map<string, SugerenciaConContexto | null>> {
  const out = new Map<string, SugerenciaConContexto | null>(pedidos.map((p) => [p.clave, null]));
  const tid = new Types.ObjectId(String(tenantId));
  const config = await leerConfigEscalera(tid);
  if (!config.activo || pedidos.length === 0) return out;

  const [catalogo, plantillas, tramiteDe]: [any[], any[], Awaited<ReturnType<typeof lectorDeTramites>>] = await Promise.all([
    TipoContrato.find().select("name data.esTiempoIndeterminado").lean(),
    ContratoFrame.find().select("name data.id data.nombre contratoId contratoIds").lean(),
    lectorDeTramites(),
  ]);
  const tipoPorId = new Map(catalogo.map((t) => [String(t._id), t]));
  const catalogoPlano = catalogo.map((t) => ({ _id: String(t._id), name: String(t.name || "") }));
  // Entra sólo lo tildado (y que siga siendo elegible). Vale para el contrato nuevo y para buscar el anterior.
  const entra = (tipoId: string | null | undefined) => tipoEnLaEscalera(config, tipoId, !!tipoId && entraEnLaEscalera(tipoPorId.get(tipoId)?.data, tramiteDe({ contrato_id: tipoId } as any)));
  for (const p of pedidos) if (!p.tipoId && p.contrato) p.tipoId = tipoDelCatalogo(p.contrato, catalogoPlano, plantillas);
  // Altas sin tipo todavía (ver `tipoPorDefecto`): el último de la escalera con esa empleadora, o el primero tildado.
  const sinTipo = pedidos.filter((p) => !p.tipoId && !p.contrato && p.tipoPorDefecto);
  if (sinTipo.length) {
    const deLasPersonas: any[] = await contratosDeLasPersonas(valido(sinTipo.map((p) => p.userId)));
    const primero = config.tiposIncluidosIds.find((id) => entra(id)) || null;
    for (const p of sinTipo) {
      const ultimo = deLasPersonas
        .filter((v) => String(v.userId) === String(p.userId))
        .flatMap((v) => v.contratos || [])
        .filter((c: any) => c.alta && c.estadoContrato !== "ANULADO" && String(c.empresa || "") === String(p.empresaId || ""))
        .sort((a: any, b: any) => (a.alta < b.alta ? 1 : -1))
        .map((c: any) => tipoDelCatalogo(c, catalogoPlano, plantillas))
        .find((id: string | null) => entra(id));
      p.tipoId = ultimo || primero;
    }
  }
  const enAlcance = pedidos.filter((p) => entra(p.tipoId) && /^\d{4}-\d{2}-\d{2}$/.test(p.inicio));
  if (enAlcance.length === 0) return out;

  // Sólo personas y proyectos DEL TENANT: los contratos se leen de las personas encontradas, nunca del id pedido.
  const [personas, empresas, proyectos]: any[][] = await Promise.all([
    User.find({ _id: { $in: valido(enAlcance.map((p) => p.userId)) }, tenantId: tid }).select("metadata.cuit").lean(),
    Company.find({ _id: { $in: valido(enAlcance.map((p) => p.empresaId)) } }).select("razonSocial cuit").lean(),
    Project.find({ _id: { $in: valido(enAlcance.map((p) => p.projectId)) }, tenantId: tid }).select("metadata.fechaFin endDate").lean(),
  ]);
  const vinculos: any[] = personas.length ? await contratosDeLasPersonas(personas.map((u) => u._id as Types.ObjectId)) : [];
  const cuilDeUsuario = new Map(personas.map((u) => [String(u._id), dig(u.metadata?.cuit)]));
  const empresaPorId = new Map(empresas.map((e) => [String(e._id), { nombre: String(e.razonSocial || "la empleadora"), cuit: dig(e.cuit) }]));
  const finDeProyecto = new Map(proyectos.map((p) => [String(p._id), fechaISO(p.metadata?.fechaFin) || fechaISO(p.endDate) || ""]));
  const contratosDe = new Map<string, any[]>();
  for (const v of vinculos) contratosDe.set(String(v.userId), [...(contratosDe.get(String(v.userId)) || []), ...(v.contratos || [])]);

  const cuilDe = (p: PedidoDeSugerencia) => (p.userId && cuilDeUsuario.get(p.userId)) || dig(p.cuil);
  const relaciones: RelacionArcaResumida[] = await relacionesArcaDe(tid, enAlcance.map(cuilDe).filter((c) => c.length === 11));
  // «Sigue / No sigue» en esa razón social (06/12/2026, Antigüedad ARCA): va como alerta del próximo contrato.
  const decisiones: any[] = await DecisionContinuidad.find({ tenantId: tid, cuil: { $in: enAlcance.map(cuilDe).filter((c) => c.length === 11) } }).lean();
  const fechaDia = (d: Date) => new Date(d).toISOString().slice(0, 10).split("-").reverse().join("/");

  for (const p of enAlcance) {
    // Una persona que no es del tenant no tiene sugerencia (la ruta ya responde 404; esto es por si llega de otro lado).
    if (p.userId && !cuilDeUsuario.has(p.userId)) continue;
    const cuil = cuilDe(p);
    const empresa = p.empresaId ? empresaPorId.get(p.empresaId) : undefined;
    const base = { config, ultimoPlazoMeses: null, inicio: p.inicio, tipoActualId: p.tipoId || null };
    const sinDatos = (motivo: string): SugerenciaConContexto => ({
      ...sugerirPlazo({ ...base, antiguedadDias: null }),
      motivo,
      antiguedad: { dias: 0, fuente: null, arca: null, weprodu: null, difieren: false, empresa: empresa?.nombre || "", meses: null },
      ultimoPlazoMeses: null,
      textoAntiguedad: motivo,
      tipoNombre: "",
      alternativaNombre: "",
    });
    // Sin CUIL no se sabe si estuvo antes (decisión del usuario, 29/11/2026): no se la trata como nueva.
    if (cuil.length !== 11) {
      out.set(p.clave, sinDatos("Sin datos de antigüedad: la persona no tiene CUIL cargado."));
      continue;
    }
    if (!empresa) {
      out.set(p.clave, sinDatos("Sin datos de antigüedad: el contrato no tiene empleadora."));
      continue;
    }

    // Los contratos de WeProdu con ESA empleadora: no anulados, con alta, y que no sean Servicios (no es relación laboral).
    const suyos = (contratosDe.get(String(p.userId)) || []).filter((c) => String(c.empresa || "") === p.empresaId && c.estadoContrato !== "ANULADO" && c.alta && tramiteDe(c) !== "constancia_cuit");
    const rels = empresa.cuit.length === 11 ? relaciones.filter((r) => r.cuil === cuil && r.empleadoraCuit === empresa.cuit) : [];
    const antiguedad = antiguedadAlInicio({
      relacionesArca: rels.filter(cuentaParaAntiguedad).map((r) => ({ empleadoraCuit: r.empleadoraCuit, fechaInicio: r.inicio, fechaFin: r.fin || null })),
      contratos: suyos.map((c) => ({ alta: c.alta, baja: c.baja || null })),
      inicio: p.inicio,
      medida: config.medida,
    });

    /*
      EL CONTRATO ANTERIOR: el que se renueva, o en un alta el último plazo fijo (en la escalera) con esta empleadora
      que ya terminó antes del inicio. «Se cumplió» = llegó a su fin pactado: si ARCA tiene una baja ANTERIOR a esa
      fecha (renuncia, despido; no un vencimiento), no se cumplió y la sugerencia no avanza.
    */
    const anterior =
      p.anterior ||
      suyos
        .filter((c) => c.baja && c.baja < p.inicio && entra(tipoDelCatalogo(c, catalogoPlano, plantillas)))
        .sort((a, b) => (a.baja < b.baja ? 1 : -1))
        .map((c) => ({ alta: c.alta as string, baja: c.baja as string, estadoContrato: c.estadoContrato }))[0] ||
      null;
    const ultimoPlazoMeses = anterior?.alta && anterior?.baja ? plazoEnMeses(anterior.alta, anterior.baja) : null;
    const otrasAltas = suyos.map((c) => c.alta as string).filter((a) => a !== anterior?.alta);
    const cambio = anterior && empresa.cuit.length === 11 ? cambioDeBajaSegunArca({ fecha_alta_contrato: anterior.alta, fecha_baja_contrato: anterior.baja, estadoContrato: anterior.estadoContrato }, cuil, empresa.cuit, rels, hoy, otrasAltas) : null;
    const anteriorCumplido = cambio?.tipo !== "baja_anterior";

    const fin = p.projectId ? finDeProyecto.get(p.projectId) || null : null;
    const s = sugerirPlazo({ ...base, antiguedadDias: antiguedad.dias, ultimoPlazoMeses, anteriorCumplido, finProyecto: fin });
    const meses = antiguedad.fuente ? antiguedad.dias / DIAS_POR_MES : 0;
    const otra = antiguedad.fuente === "arca" ? antiguedad.weprodu : antiguedad.arca;
    const nombreFuente = (f: "arca" | "weprodu") => (f === "arca" ? "ARCA" : "contratos de WeProdu");
    const textoAntiguedad = antiguedad.fuente
      ? `Antigüedad con ${empresa.nombre} (la empresa que contrata): ${enAniosMesesDias(antiguedad.dias)} (${coma(meses)} meses) según ${nombreFuente(antiguedad.fuente)}${otra !== null ? `; según ${antiguedad.fuente === "arca" ? "WeProdu" : "ARCA"}: ${enAniosMesesDias(otra)}` : ""}.`
      : `Sin antigüedad con ${empresa.nombre} (ni en ARCA ni en WeProdu).`;
    const decision = decisiones.find((d) => d.cuil === cuil && d.empresaCuit === empresa.cuit);
    if (decision?.decision === "no_sigue") s.alertas.unshift({ codigo: "decision_no_sigue", texto: `No se recomienda renovarlo en ${empresa.nombre}: decisión de la empresa del ${fechaDia(decision.decididoEl)}${decision.decididoPorNombre ? ` (${decision.decididoPorNombre})` : ""}${decision.motivo ? `: «${decision.motivo}»` : ""}. Si sigue, tiene que ser por tiempo indeterminado.` });
    else if (decision?.decision === "sigue") s.alertas.unshift({ codigo: "decision_sigue", texto: `Decisión de la empresa del ${fechaDia(decision.decididoEl)}: sigue en ${empresa.nombre}.` });
    if (antiguedad.difieren) s.alertas.push({ codigo: "fuentes_difieren", texto: `ARCA y WeProdu difieren en más de 30 días (ARCA ${antiguedad.arca} días, WeProdu ${antiguedad.weprodu}): se usó la mayor.` });
    const nombre = (id: string | null | undefined) => (id ? String(tipoPorId.get(id)?.name || "") : "");
    out.set(p.clave, { ...s, antiguedad: { ...antiguedad, empresa: empresa.nombre, meses: antiguedad.fuente ? meses : 0 }, ultimoPlazoMeses, textoAntiguedad, tipoNombre: nombre(s.tipoId), alternativaNombre: nombre(s.alternativa?.tipoId) });
  }
  return out;
}

/* ─── La ficha de la persona ─── */

export interface AntiguedadEnLaFicha {
  empresaId: string;
  empresa: string;
  meses: number;
  fuente: "arca" | "weprodu" | null;
  arca: number | null;
  weprodu: number | null;
  difieren: boolean;
  /** Tiene un plazo fijo de la escalera vigente con esa empleadora. */
  plazoFijoVigente: boolean;
  /** Pasó el umbral con un plazo fijo vigente: corresponde tiempo indeterminado. */
  alerta: string | null;
}

/** Un contrato «a prueba» con la prueba en curso: hasta qué día (`finPrueba`, inclusive). */
export interface PruebaEnLaFicha {
  empresa: string;
  alta: string;
  finPrueba: string;
}

/**
 * LA ANTIGÜEDAD DE UNA PERSONA CON CADA EMPLEADORA, HOY, para la ficha. La alerta del umbral (24 meses) sale sólo si
 * sigue con un plazo fijo vigente con esa empleadora: a quien ya es indeterminado no hay nada que avisarle.
 */
export async function antiguedadParaLaFicha(tenantId: Types.ObjectId, userId: string, hoy: string = hoyArgentina()): Promise<{ activo: boolean; umbral: number; empresas: AntiguedadEnLaFicha[]; pruebas: PruebaEnLaFicha[] }> {
  const config = await leerConfigEscalera(tenantId);
  const umbral = Math.max(...config.hitosMeses);
  if (!Types.ObjectId.isValid(userId) || !(await User.exists({ _id: new Types.ObjectId(userId), tenantId }))) throw new ErrorEscalera("La persona no existe.", 404);
  // La antigüedad por empleadora es de la escalera; el período de prueba se ve también con «Pruebas por vencer» prendido.
  if (!config.activo && !infoDePruebaVisible(config)) return { activo: false, umbral, empresas: [], pruebas: [] };
  const [persona, vinculos, catalogo, plantillas, tramiteDe]: [any, any[], any[], any[], Awaited<ReturnType<typeof lectorDeTramites>>] = await Promise.all([
    User.findById(userId).select("metadata.cuit").lean(),
    contratosDeLasPersonas([new Types.ObjectId(userId)]),
    TipoContrato.find().select("name data.esTiempoIndeterminado").lean(),
    ContratoFrame.find().select("name data.id data.nombre contratoId contratoIds").lean(),
    lectorDeTramites(),
  ]);
  const cuil = dig(persona?.metadata?.cuit);
  const contratos = vinculos.flatMap((v) => v.contratos || []).filter((c) => c.estadoContrato !== "ANULADO" && c.alta && c.empresa && tramiteDe(c) !== "constancia_cuit");
  const relaciones = cuil.length === 11 ? await relacionesArcaDe(tenantId, [cuil]) : [];
  const empresas: any[] = await Company.find({ $or: [{ _id: { $in: valido(contratos.map((c) => String(c.empresa))) } }, ...(relaciones.length ? [{ cuit: { $in: [...new Set(relaciones.map((r) => r.empleadoraCuit))] } }] : [])] }).select("razonSocial cuit").lean();
  const tipoPorId = new Map(catalogo.map((t) => [String(t._id), t]));
  const catalogoPlano = catalogo.map((t) => ({ _id: String(t._id), name: String(t.name || "") }));
  const manana = sumarDias(hoy, 1);
  const filas: AntiguedadEnLaFicha[] = [];
  for (const e of empresas) {
    const id = String(e._id);
    const cuit = dig(e.cuit);
    const suyos = contratos.filter((c) => String(c.empresa) === id);
    const rels = cuit.length === 11 ? relaciones.filter((r) => r.empleadoraCuit === cuit) : [];
    if (!suyos.length && !rels.length) continue;
    // «Mañana» como inicio: cuenta hasta hoy inclusive.
    const a = antiguedadAlInicio({ relacionesArca: rels.filter(cuentaParaAntiguedad).map((r) => ({ empleadoraCuit: r.empleadoraCuit, fechaInicio: r.inicio, fechaFin: r.fin || null })), contratos: suyos.map((c) => ({ alta: c.alta, baja: c.baja || null })), inicio: manana, medida: config.medida });
    const plazoFijoVigente = suyos.some((c) => c.alta <= hoy && (!c.baja || c.baja >= hoy) && (() => {
      const tipo = tipoDelCatalogo(c, catalogoPlano, plantillas);
      // La misma lista que la sugerencia: un plazo fijo de un tipo no tildado no dispara la alerta.
      return tipoEnLaEscalera(config, tipo, !!tipo && entraEnLaEscalera(tipoPorId.get(tipo)?.data, tramiteDe({ contrato_id: tipo } as any)));
    })());
    const meses = a.dias / DIAS_POR_MES;
    filas.push({
      empresaId: id,
      empresa: String(e.razonSocial || ""),
      meses,
      fuente: a.fuente,
      arca: a.arca,
      weprodu: a.weprodu,
      difieren: a.difieren,
      plazoFijoVigente,
      alerta: plazoFijoVigente && meses >= umbral ? `Pasó los ${umbral} meses con ${e.razonSocial || "esta empleadora"} y sigue con plazo fijo: corresponde tiempo indeterminado.` : null,
    });
  }
  /*
    EL PERÍODO DE PRUEBA EN CURSO (29/11/2026): los contratos del tipo «a prueba», sin fecha de baja, cuya prueba todavía
    no terminó. Se muestra hasta qué día; pasado ese día ya es tiempo indeterminado y no se muestra más.
  */
  const nombreEmpresa = new Map(empresas.map((e) => [String(e._id), String(e.razonSocial || "")]));
  const pruebas: PruebaEnLaFicha[] = config.tipoAPruebaId
    ? vinculos
        .flatMap((v) => v.contratos || [])
        .filter((c) => c.estadoContrato !== "ANULADO" && c.alta && c.alta <= hoy && !c.baja && tipoDelCatalogo(c, catalogoPlano, plantillas) === config.tipoAPruebaId)
        .map((c) => ({ empresa: nombreEmpresa.get(String(c.empresa || "")) || "", alta: c.alta as string, finPrueba: finDePrueba(c.alta, config.mesesDePrueba) }))
        .filter((x) => x.finPrueba >= hoy)
    : [];
  return { activo: true, umbral, empresas: config.activo ? filas.sort((x, y) => y.meses - x.meses) : [], pruebas: infoDePruebaVisible(config) ? pruebas : [] };
}

/**
 * ¿YA TRABAJÓ PARA ESTA EMPLEADORA? (29/11/2026, «Pruebas por vencer», punto e). Al elegir el tipo «a prueba» para
 * alguien con antigüedad con esa empleadora, el período de prueba no aplica: el alta lo avisa en rojo (no bloquea).
 * Es la misma antigüedad que la escalera —la mayor entre ARCA y los contratos de WeProdu, a la víspera del inicio—,
 * en días trabajados: lo que importa es si estuvo, no cuánto. `visible: false` con el módulo y la escalera apagados.
 */
export async function antiguedadConEmpleadora(tenantId: Types.ObjectId, userId: string, empresaId: string, inicio: string): Promise<{ visible: boolean; yaTrabajo: boolean; dias: number; fuente: "arca" | "weprodu" | null; empresa: string }> {
  const config = await leerConfigEscalera(tenantId);
  const nada = { visible: false, yaTrabajo: false, dias: 0, fuente: null, empresa: "" };
  if (!infoDePruebaVisible(config) || !Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(empresaId)) return nada;
  const [persona, empresa, vinculos, tramiteDe]: [any, any, any[], Awaited<ReturnType<typeof lectorDeTramites>>] = await Promise.all([
    User.findOne({ _id: new Types.ObjectId(userId), tenantId }).select("metadata.cuit").lean(),
    Company.findById(empresaId).select("razonSocial cuit").lean(),
    contratosDeLasPersonas([new Types.ObjectId(userId)]),
    lectorDeTramites(),
  ]);
  if (!persona || !empresa) return nada;
  const cuil = dig(persona.metadata?.cuit);
  const cuit = dig(empresa.cuit);
  const relaciones = cuil.length === 11 && cuit.length === 11 ? (await relacionesArcaDe(tenantId, [cuil])).filter((r) => r.empleadoraCuit === cuit) : [];
  const suyos = vinculos.flatMap((v) => v.contratos || []).filter((c) => String(c.empresa || "") === empresaId && c.estadoContrato !== "ANULADO" && c.alta && tramiteDe(c) !== "constancia_cuit");
  const a = antiguedadAlInicio({ relacionesArca: relaciones.filter(cuentaParaAntiguedad).map((r) => ({ empleadoraCuit: r.empleadoraCuit, fechaInicio: r.inicio, fechaFin: r.fin || null })), contratos: suyos.map((c) => ({ alta: c.alta, baja: c.baja || null })), inicio, medida: "diasTrabajados" });
  return { visible: true, yaTrabajo: a.dias > 0, dias: a.dias, fuente: a.fuente, empresa: String(empresa.razonSocial || "") };
}
