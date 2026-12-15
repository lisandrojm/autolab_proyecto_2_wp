import { Types } from "mongoose";
import { RoleFrame } from "../../models/RoleFrame.js";
import { resolverPuesto } from "../../compartido/puestosDesempenados.js";
import { actividadesDeSucursalParaEmpresa, codigoDeSucursalParaEmpresa } from "../../compartido/sucursalesDeEmpresa.js";
import UserProject from "../../models/UserProject.js";
import { conContratos } from "../contratosDeVinculos.js";
import { Project } from "../../models/Project.js";
import { fichasDePersonas } from "../personas.js";
import { Company } from "../../models/Company.js";
import { Convenio } from "../../models/Convenio.js";
import { ObraSocial } from "../../models/ObraSocial.js";
import { Info } from "../../models/Info.js";
import { ArcaSucursal } from "../../models/ArcaSucursal.js";
import { ArcaTipoServicio } from "../../models/ArcaTipoServicio.js";
import { ArcaModalidadContratacion } from "../../models/ArcaModalidadContratacion.js";
import { ArcaModalidadLiquidacion } from "../../models/ArcaModalidadLiquidacion.js";
import { getArcaDefaults } from "../../models/ArcaDefault.js";
import { listarCategoriasCompat } from "../../utils/categoriaCompat.js";
import { claveEstado } from "../../utils/estadoClave.js";
import { ESTADO_TYPE } from "../../utils/estadosImpositivosSistema.js";
import { unirRegistros } from "../../compartido/layoutAltaArca.js";
import { TipoContrato } from "../../models/TipoContrato.js";
import { buscarTipoContrato } from "../../compartido/arca/afipCompleteness.js";
import { conCascada } from "../../compartido/arca/cascadaArca.js";
import { campoDeModalidad, retribucionPactada } from "../../compartido/arca/retribucionPactada.js";
import { altasPresentadasDe, relacionesArcaDe } from "./altasVigentes.js";
import { bloqueoPorVigencia } from "./secuenciaPorPersona.js";
import { fechaISO, hoyArgentina } from "../../utils/contratoVigencia.js";
import { CatalogosCotejo, Diferencia, EsperadoAlta, ModoAltas, cotejarRegistro, cuilDeRegistro, problemasDeForma } from "./cotejoAltas.js";

/**
 * EL LOTE LO DECIDE EL SERVIDOR.
 *
 * El cliente manda `{ userProjectId, contractIndex, registro }` por contrato. Acá se comprueba que
 * cada registro sea EXACTAMENTE el de ese contrato —posición por posición contra la base, ver
 * `cotejoAltas.ts`— y que el lote sea presentable: una sola empleadora (la de la pestaña), contratos
 * en el estado de Alta temprana, sin CUILs repetidos, y no más de 9 si es Altas Masivas.
 *
 * Si UNA línea no coincide se rechaza el lote ENTERO. Mandar «los que estén bien» haría que el
 * resultado en ARCA dependa de un filtrado que nadie vio.
 */

export interface ItemLoteAltas {
  userProjectId: string;
  contractIndex: number;
  registro: string;
}

export interface LoteAltasValidado {
  modo: ModoAltas;
  empresa: { _id: string; cuit: string; razonSocial: string };
  items: Array<{ userProjectId: string; contractIndex: number; cuil: string; nombre: string; registro: string }>;
  /** El texto tal cual va a ARCA: LF, LF final en el archivo; sin LF final en el pegado. */
  texto: string;
  /**
   * Solo con `descartarPresentadas`: lo que venía en la selección y NO se presenta porque ya tiene
   * marca. `presentada` se saltea; `incierta` (sin resultado: «presentando» o «indeterminado») se
   * consulta en ARCA antes que nada, y tampoco se presenta.
   */
  descartadas: Array<{ userProjectId: string; contractIndex: number; cuil: string; nombre: string; registro: string; motivo: "presentada" | "incierta" }>;
}

export class LoteAltasError extends Error {
  constructor(
    message: string,
    public status = 400,
    public detalle: Array<string | Diferencia> = [],
    /** Los contratos que tienen algún problema: la pantalla ofrece sacarlos del lote y presentar el resto. */
    public conProblema: Array<{ userProjectId: string; contractIndex: number }> = [],
  ) {
    super(message);
  }
}

const digitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const pad = (v: unknown, largo: number) => digitos(v).slice(-largo).padStart(largo, "0");
/** La fecha de alta más temprana de los contratos del lote: desde ahí importan las Relaciones Laborales de ARCA. */
const primeraAltaDe = (items: Array<{ userProjectId: string; contractIndex: number }>, upPorId: Map<string, any>): string | undefined =>
  items
    .map((i) => fechaISO(upPorId.get(i.userProjectId)?.contracts?.[i.contractIndex]?.fecha_alta_contrato))
    .filter(Boolean)
    .sort()[0];

export async function validarLoteAltas(o: { tenantObjectId: any; modo: ModoAltas; empresaId: string; items: ItemLoteAltas[]; forzar?: boolean; descartarPresentadas?: boolean }): Promise<LoteAltasValidado> {
  const { tenantObjectId, modo, empresaId } = o;
  if (modo !== "carga_masiva" && modo !== "altas_masivas") throw new LoteAltasError("Modo de alta desconocido.");
  if (!Array.isArray(o.items)) throw new LoteAltasError("Falta la lista de contratos.");
  const items = o.items.map((i) => ({ userProjectId: String(i?.userProjectId || ""), contractIndex: Number(i?.contractIndex), registro: String(i?.registro ?? "") }));

  const forma = problemasDeForma(
    modo,
    items.map((i) => i.registro),
  );
  if (forma.length > 0) throw new LoteAltasError("El lote no tiene la forma de un registro de alta.", 400, forma);

  if (!Types.ObjectId.isValid(empresaId)) throw new LoteAltasError("La corrida arranca desde la pestaña de UNA empleadora: elegí una en «Empresa Contrato».");
  const empresa: any = await Company.findById(empresaId).select("cuit razonSocial sucursalIds sucursalActividades obrasSocialesIds obraSocialDefaultId obraSocialId defaultsArca").lean();
  if (!empresa) throw new LoteAltasError("La empleadora no existe.", 404);
  const empresaCuit = digitos(empresa.cuit);
  if (empresaCuit.length !== 11) throw new LoteAltasError("La empleadora no tiene CUIT cargado: sin eso no se puede elegir en ARCA.");

  // CUILs repetidos: dos altas de la misma persona en el mismo lote es un error del armado, y ARCA
  // rechaza la segunda (o peor, la acepta como otra relación).
  const cuils = items.map((i) => cuilDeRegistro(modo, i.registro));
  const repetidos = cuils.filter((c, i) => cuils.indexOf(c) !== i);
  if (repetidos.length > 0) throw new LoteAltasError("El lote repite personas.", 400, [`CUIL repetido: ${[...new Set(repetidos)].join(", ")}`]);

  // ── Contratos, con el tenant comprobado por el proyecto ─────────────────────────────────────────
  const ids = items.map((i) => i.userProjectId);
  if (ids.some((id) => !Types.ObjectId.isValid(id)) || items.some((i) => !Number.isInteger(i.contractIndex) || i.contractIndex < 0)) throw new LoteAltasError("Hay contratos mal identificados en el lote.");
  // Los contratos enteros, de la colección `contratos` (D3), en el orden del array: `contractIndex` es su posición.
  const ups: any[] = await conContratos(
    await UserProject.find({ _id: { $in: ids } })
      .select("projectId userId")
      .lean(),
    "todos",
  );
  const upPorId = new Map(ups.map((u) => [String(u._id), u]));
  const proyectosDelTenant = new Set(
    (
      await Project.find({ _id: { $in: ups.map((u) => u.projectId) }, tenantId: tenantObjectId })
        .select("_id")
        .lean()
    ).map((p: any) => String(p._id)),
  );
  const usuarios: any[] = [...(await fichasDePersonas(ups.map((u) => u.userId))).values()];
  const userPorId = new Map(usuarios.map((u) => [String(u._id), u]));
  // Lo que estas personas ya tienen activo con esta empleadora —presentado desde WeProdu o según las
  // Relaciones Laborales de ARCA—: mientras tanto ARCA rechaza otra alta (ver `secuenciaPorPersona.ts`).
  const [presentadasPrevias, relacionesLote] = await Promise.all([
    altasPresentadasDe([...proyectosDelTenant], ups.map((u) => String(u.userId)), tenantObjectId),
    relacionesArcaDe(tenantObjectId, usuarios.map((u) => digitos(u.metadata?.cuit)), primeraAltaDe(items, upPorId)),
  ]);
  const hoy = hoyArgentina();

  // ── Lo que hace falta para resolver lo esperado ─────────────────────────────────────────────────
  const [categorias, convenios, obrasSociales, estados, defaultsGlobales, sucursales, modalidadesC, modalidadesL, tipos, tiposContrato] = await Promise.all([
    listarCategoriasCompat(),
    Convenio.find().select("externalId obraSocialDefaultId puestoDesempenadoDefault").lean(),
    ObraSocial.find().select("externalId data.id").lean(),
    Info.find({ type: ESTADO_TYPE }).select("name data").lean(),
    getArcaDefaults(),
    ArcaSucursal.find({ _id: { $in: (empresa.sucursalIds || []).map(String) } })
      .select("codigo")
      .lean(),
    ArcaModalidadContratacion.find().select("externalId").lean(),
    ArcaModalidadLiquidacion.find().select("externalId retribucionPactada").lean(),
    ArcaTipoServicio.find().select("externalId").lean(),
    // De la modalidad de liquidación del tipo sale qué importe del contrato es la retribución pactada.
    TipoContrato.find().select("name data.afipModalidadLiquidacion data.cantidadJornadas data.diasPorSemana data.esTiempoIndeterminado").lean(),
  ]);
  const clavesAltaTemprana = new Set(
    (estados as any[]).filter((e) => e?.data?.esImpositivo && e?.data?.tipoImpositivo === "alta_temprana_afip").map((e) => claveEstado(String(e.name || ""))),
  );
  const rnosPorDataId = (id: unknown) => {
    if (id === null || id === undefined || id === "") return "";
    const os: any = (obrasSociales as any[]).find((x) => Number(x?.data?.id) === Number(id));
    return digitos(os?.externalId);
  };
  const actividadesPorSucursal = new Map<string, Set<string>>();
  for (const s of sucursales as any[]) {
    const declaradas = actividadesDeSucursalParaEmpresa(empresa.sucursalActividades, s._id);
    // La clave es el código de ESTA EMPRESA para ese domicilio (`compartido/sucursalesDeEmpresa.ts`),
    // el mismo que escribe el generador: con el del catálogo, un registro bien armado para 2030
    // (sucursal 00001) no encontraba su sucursal acá y el lote se rechazaba.
    // Con el mismo relleno que el registro: el código guardado puede venir sin los ceros.
    actividadesPorSucursal.set(
      pad(codigoDeSucursalParaEmpresa(empresa.sucursalActividades, s._id, s.codigo).codigo, 5),
      new Set(declaradas.map((a: any) => digitos(a.codigo)).filter(Boolean).map((a: string) => pad(a, 6))),
    );
  }
  const cat: CatalogosCotejo = {
    modalidadesContrato: new Set((modalidadesC as any[]).filter((m) => digitos(m.externalId)).map((m) => pad(m.externalId, 3))),
    modalidadesLiquidacion: new Set((modalidadesL as any[]).filter((m) => digitos(m.externalId)).map((m) => pad(m.externalId, 1))),
    tiposServicio: new Set((tipos as any[]).filter((m) => digitos(m.externalId)).map((m) => pad(m.externalId, 3))),
    sucursales: actividadesPorSucursal,
  };
  const dg: any = defaultsGlobales || {};
  // Los Roles Empresa de los contratos del lote: de ahí sale primero el puesto desempeñado.
  const rolIds = [...new Set(ups.flatMap((u) => (u.contracts || []).map((c: any) => Number(c?.rol_frame_id)).filter((n: number) => Number.isFinite(n) && n > 0)))];
  const rolPorId = new Map(((await RoleFrame.find({ "data.rol.id": { $in: rolIds } }).select("data.rol.id data.puestoDesempenado").lean()) as any[]).map((r) => [Number(r.data?.rol?.id), r]));
  const de: any = empresa.defaultsArca || {};

  const errores: Array<string | Diferencia> = [];
  const salida: LoteAltasValidado["items"] = [];
  const descartadas: LoteAltasValidado["descartadas"] = [];
  const conProblema: Array<{ userProjectId: string; contractIndex: number }> = [];

  items.forEach((it, n) => {
    const falla = (...m: Array<string | Diferencia>) => {
      errores.push(...m);
      conProblema.push({ userProjectId: it.userProjectId, contractIndex: it.contractIndex });
    };
    const up = upPorId.get(it.userProjectId);
    const nro = `Registro ${n + 1}`;
    if (!up || !proyectosDelTenant.has(String(up.projectId))) {
      falla(`${nro}: el contrato no existe en esta cuenta.`);
      return;
    }
    const c: any = (up.contracts || [])[it.contractIndex];
    const u = userPorId.get(String(up.userId));
    const nombre = `${u?.firstName || ""} ${u?.lastName || ""}`.trim() || "(sin nombre)";
    const etiqueta = `${nombre} (contrato ${it.contractIndex + 1})`;
    if (!c) {
      falla(`${etiqueta}: el contrato ya no existe.`);
      return;
    }
    if (String(c.empresaContratoId || "") !== String(empresaId)) {
      falla(`${etiqueta}: su Empresa Contrato no es ${empresa.razonSocial}. Un lote es de UNA empleadora.`);
      return;
    }
    if (!clavesAltaTemprana.has(claveEstado(String(c.nombre_estado_empleado || "")))) {
      falla(`${etiqueta}: no está en el estado de Alta temprana de ARCA (está en «${c.nombre_estado_empleado || "sin estado"}»).`);
      return;
    }
    // Una fallida o una ANULADA en ARCA (desde Modificaciones y Bajas) no es un alta vigente: se puede volver a presentar.
    const sinAltaVigente = !c.altaArcaPresentada || c.altaArcaPresentada.resultado === "fallida" || c.altaArcaPresentada.resultado === "anulada";
    if (!o.forzar && o.descartarPresentadas && !sinAltaVigente) {
      // Por tandas se RETOMA: lo ya presentado no es un error del lote, se saltea. Así una corrida
      // cortada se relanza con la misma selección y sigue desde la primera tanda sin resultado.
      descartadas.push({ userProjectId: it.userProjectId, contractIndex: it.contractIndex, cuil: digitos(u?.metadata?.cuit), nombre, registro: it.registro, motivo: c.altaArcaPresentada.resultado === "presentada" ? "presentada" : "incierta" });
      return;
    }
    if (!o.forzar && !sinAltaVigente) {
      falla(`${etiqueta}: ya se presentó en ARCA (${c.altaArcaPresentada.via === "altas_masivas" ? "Altas Masivas" : "Carga Masiva"}, ${new Date(c.altaArcaPresentada.fecha).toLocaleDateString("es-AR")}). No se presenta dos veces.`);
      return;
    }

    const rels = relacionesLote.filter((r) => r.cuil === digitos(u?.metadata?.cuit) && r.empleadoraCuit === empresaCuit);
    const bloqueo = bloqueoPorVigencia({ userId: String(up.userId), userProjectId: it.userProjectId, contractIndex: it.contractIndex, empresaId: String(empresaId), alta: c.fecha_alta_contrato, baja: c.fecha_baja_contrato }, presentadasPrevias, rels, { hoy });
    if (bloqueo) {
      falla(`${etiqueta}: ${bloqueo.motivo}`);
      return;
    }

    const categoria: any = categorias.find((x: any) => Number(x?.data?.id) === Number(c.categoria_sat_id));
    const convenioCodigo = String(categoria?.data?.convenio || "").trim();
    // La categoría tiene que coincidir con lo que ARCA dice de su código (espejo). Un código cruzado
    // pasa todos los demás chequeos —es un código válido, de otra categoría— y ARCA lo acepta.
    const est = categoria?.data?.estadoArca;
    if (est && est !== "ok" && !(est === "nombre_distinto" && categoria?.data?.estadoArcaConfirmada)) {
      falla(`${etiqueta}: la categoría «${categoria?.data?.nombre || categoria?.name}» tiene el código ${categoria?.data?.codigoArca}, que ARCA describe como «${categoria?.data?.descripcionArca || "—"}» (${est}). Corregila en Configuración → ARCA → Categorías.`);
      return;
    }

    // La misma cascada de obra social que `resolveAfipValues`: validada en ARCA, o la del convenio
    // si ARCA respondió que no figura. Sin validar NO hay obra social, y el lote no sale.
    let rnos = "";
    let rnosMotivo = "";
    if (c.obraSocialId !== null && c.obraSocialId !== undefined && c.obraSocialId !== "") rnos = rnosPorDataId(c.obraSocialId);
    else if (c.obraSocialNoFigura) {
      if (convenioCodigo === "9999/99") rnos = rnosPorDataId(empresa.obraSocialDefaultId ?? empresa.obraSocialId);
      else rnos = rnosPorDataId((convenios as any[]).find((x) => String(x.externalId || "").trim() === convenioCodigo)?.obraSocialDefaultId);
      if (!rnos) rnosMotivo = "la obra social del convenio (no está cargada)";
    } else rnosMotivo = "una obra social validada en ARCA (está sin validar)";

    const esperado: EsperadoAlta = {
      etiqueta,
      cuil: digitos(u?.metadata?.cuit),
      fechaInicio: String(c.fecha_alta_contrato || ""),
      fechaFin: String(c.fecha_baja_contrato || ""),
      categoria: String(categoria?.data?.codigoArca || categoria?.data?.codigoAfip || ""),
      convenio: convenioCodigo,
      // La misma regla que `resolveAfipValues`: el importe del contrato que pide la modalidad de liquidación, o el bruto de la escala.
      retribucion: (() => {
        const tipo: any = buscarTipoContrato(tiposContrato as any[], c.nombre_contrato);
        const modalidad = conCascada(tipo?.data?.afipModalidadLiquidacion, "tipo_contrato", "modalidadLiquidacion", de, dg).valor;
        return retribucionPactada(campoDeModalidad(modalidad, modalidadesL as any[]), c, { tipo: tipo?.data, escala: categoria?.data }).valor;
      })(),
      rnos,
      rnosMotivo,
      // Mismo orden que el generador del registro: contrato → Rol Empresa → Categoría → convenio → empresa → instalación.
      puesto: resolverPuesto({ contrato: c.puestoDesempenado, rol: rolPorId.get(Number(c.rol_frame_id))?.data?.puestoDesempenado, categoria: categoria?.data?.puestoDesempenado, convenio: (convenios as any[]).find((x) => String(x.externalId || "").trim() === convenioCodigo)?.puestoDesempenadoDefault, empresa: de.puestoDesempenado, global: dg.puestoDesempenado }).codigo,
      situacionRevista: digitos(de.situacionRevista || dg.situacionRevista || "01"),
    };
    const dif = cotejarRegistro(modo, it.registro, esperado, cat);
    if (dif.length > 0) {
      falla(...dif);
      return;
    }
    salida.push({ userProjectId: it.userProjectId, contractIndex: it.contractIndex, cuil: esperado.cuil, nombre, registro: it.registro });
  });

  if (errores.length > 0) throw new LoteAltasError(`Hay ${errores.length} problema(s) en el lote: no se mandó nada a ARCA.`, 400, errores, conProblema);

  const registros = salida.map((s) => s.registro);
  return {
    modo,
    empresa: { _id: String(empresa._id), cuit: empresaCuit, razonSocial: String(empresa.razonSocial || "") },
    items: salida,
    descartadas,
    // El archivo de Carga Masiva cierra con LF; el pegado no (una línea vacía al final puede leerse
    // como un registro más). Ver `buildAltasMasivasTexto` en el frontend.
    texto: modo === "carga_masiva" ? unirRegistros(registros) : registros.join("\n"),
  };
}

/**
 * EL PRECHEQUEO DE LA PRESENTACIÓN MASIVA (pedido del 01/11/2026): qué contratos de la selección no se
 * pueden presentar todavía porque la persona ya tiene algo activo con esta empleadora (o el alta de ese
 * día ya está hecha). Los mismos textos que `validarLoteAltas`, que igual rechazaría el lote: el modal los
 * saca ANTES, con aviso, como a las personas repetidas. Sólo lee.
 */
export async function bloqueadasPorVigencia(tenantObjectId: any, empresaId: string, items: Array<{ userProjectId: string; contractIndex: number }>): Promise<Array<{ userProjectId: string; contractIndex: number; motivo: string }>> {
  const validos = (Array.isArray(items) ? items : [])
    .map((i) => ({ userProjectId: String(i?.userProjectId || ""), contractIndex: Number(i?.contractIndex) }))
    .filter((i) => Types.ObjectId.isValid(i.userProjectId) && Number.isInteger(i.contractIndex) && i.contractIndex >= 0);
  if (!Types.ObjectId.isValid(empresaId) || validos.length === 0) return [];
  const empresa: any = await Company.findById(empresaId).select("cuit").lean();
  const empresaCuit = digitos(empresa?.cuit);
  if (empresaCuit.length !== 11) return [];
  const ups: any[] = await conContratos(
    await UserProject.find({ _id: { $in: [...new Set(validos.map((i) => i.userProjectId))] } })
      .select("projectId userId")
      .lean(),
    ["fecha_alta_contrato", "fecha_baja_contrato", "estadoContrato"],
  );
  const upPorId = new Map(ups.map((u) => [String(u._id), u]));
  const proyectos = new Set(
    ((await Project.find({ _id: { $in: ups.map((u) => u.projectId) }, tenantId: tenantObjectId }).select("_id").lean()) as any[]).map((p) => String(p._id)),
  );
  const usuarios: any[] = [...(await fichasDePersonas(ups.map((u) => u.userId))).values()];
  const cuilDe = new Map(usuarios.map((u) => [String(u._id), digitos(u.metadata?.cuit)]));
  const [presentadas, relaciones] = await Promise.all([
    altasPresentadasDe([...proyectos], ups.map((u) => String(u.userId)), tenantObjectId),
    relacionesArcaDe(tenantObjectId, cuilDe.values(), primeraAltaDe(validos, upPorId)),
  ]);
  const hoy = hoyArgentina();
  const out: Array<{ userProjectId: string; contractIndex: number; motivo: string }> = [];
  for (const it of validos) {
    const up = upPorId.get(it.userProjectId);
    const c = up?.contracts?.[it.contractIndex];
    if (!up || !c || !proyectos.has(String(up.projectId))) continue;
    const cuil = cuilDe.get(String(up.userId)) || "";
    const rels = relaciones.filter((r) => r.cuil === cuil && r.empleadoraCuit === empresaCuit);
    const b = bloqueoPorVigencia({ userId: String(up.userId), userProjectId: it.userProjectId, contractIndex: it.contractIndex, empresaId, alta: c.fecha_alta_contrato, baja: c.fecha_baja_contrato }, presentadas, rels, { hoy });
    if (b) out.push({ ...it, motivo: b.motivo });
  }
  return out;
}
