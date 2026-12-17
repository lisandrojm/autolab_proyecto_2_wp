import { Types } from "mongoose";
import UserProject from "../../models/UserProject.js";
import { actualizarContratos } from "../escrituraContratos.js";
import { contratosPorVinculo, vinculosConContrato } from "../contratosDeVinculos.js";
import { Project } from "../../models/Project.js";
import { User } from "../../models/User.js";
import { Company } from "../../models/Company.js";
import { ConstanciaArca, IConstanciaArca } from "../../models/ConstanciaArca.js";
import {
  carpetaMasAvanzada,
  categoriaDe,
  claveConstancia,
  elegirEncadenadas,
  elegirParaCorrida,
  esDelPaseHistorico,
  estadoPorCarpeta,
  puedeRetomarCircuito,
  puedeVolverABajarse,
  siguienteEstado,
  trasUnFallo,
  yaTieneConstancia,
  type CarpetaDelDocumento,
  type CategoriaConstancia,
  type EstadoConstancia,
  type Fallo,
  type FueraDeLaCorrida,
  type Intento,
  type OrigenDescarga,
  type Redescarga,
  vuelveAlTramite,
} from "./cicloConstancia.js";
import { borradoEl, copyEntry, downloadFileContent, getTenantDropboxConfig, listFolder, ubicarArchivo } from "../dropboxService.js";
import { evaluarConstancia, leerConstanciaTrabajador, leerConstanciaTrabajadorPdf, type ConstanciaTrabajador } from "../../utils/constanciaTrabajadorPdf.js";
import { resolverCarpetaPorProposito } from "../../utils/estadoCarpetas.js";
import { devolverAlTramiteImpositivo } from "./vueltaAlTramite.js";

/**
 * LAS CONSTANCIAS DE ARCA EN LA BASE (`constancias_arca`): de dónde salen, quién las pide, qué pasó en
 * cada intento y dónde está hoy cada documento. Las reglas son de `cicloConstancia.ts` (puro); esto
 * es lo que lee y escribe.
 *
 *   · `sincronizarConstancias`: una fila por cada alta presentada (idempotente: la clave es persona +
 *     empleadora + fecha de alta). La llaman la descarga antes de elegir y el script de migración.
 *   · `colaDeDescarga`: qué se pide en esta corrida y qué queda afuera (y por qué).
 *   · `anotarDescarga` / `anotarFallo`: el resultado de cada persona.
 *   · `actualizarUbicaciones`: dónde está hoy cada documento (Outbox, Pendbox, firmados…) y el estado
 *     que eso significa; archiva el firmado en «Alta temprana de Arca/Firmadas». Corre con el escaneo
 *     de carpetas (polling y webhook de Dropbox) y después de cada descarga.
 *   · `constanciasDeLaPantalla`: lo que leen las pantallas. SOLO LEE: si una presentada todavía no
 *     tiene fila (antes de la migración), se deduce del contrato sin escribir nada.
 */

const digitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const fechaIso = (v: unknown) => (/^\d{4}-\d{2}-\d{2}/.test(String(v ?? "")) ? String(v).slice(0, 10) : "");
const codigoDe = (nombre: unknown) => /ID-\d{6,}/.exec(String(nombre ?? ""))?.[0] || "";

/**
 * La huella de una constancia de alta por su NOMBRE: CUIL|fecha de alta|CUIT de la empleadora. Sólo
 * para nombres de constancias de alta (AltaAFIP / AltaArca) que traen las tres cosas; si no, "". Puro.
 */
export function huellaDelNombre(nombre: string): string {
  const n = String(nombre || "");
  if (!/_Alta(AFIP|Arca)_/i.test(n)) return "";
  const fecha = /_D-(\d{8})_/.exec(n)?.[1];
  const cuil = /_(\d{11})_/.exec(n)?.[1];
  const cuit = /Empresa-(\d{11})/.exec(n)?.[1];
  return fecha && cuil && cuit ? `${cuil}|${fecha}|${cuit}` : "";
}
/** La misma huella, de una fila de `constancias_arca`. Puro. */
export const huellaDe = (d: { cuil: string; fechaAlta: string; empresaCuit: string }): string => `${digitos(d.cuil)}|${String(d.fechaAlta || "").replace(/-/g, "")}|${digitos(d.empresaCuit)}`;

/** La subcarpeta de «Alta temprana de Arca» donde se archiva la constancia firmada (la raíz la lee el escaneo de estados). */
export const SUBCARPETA_FIRMADAS = "Firmadas";

/** Lo que una presentación ya tiene dicho en el contrato, como fila de `constancias_arca` (sin `_id`). */
export interface FilaConstancia {
  clave: string;
  cuil: string;
  nombre: string;
  userId: string;
  userProjectId: string;
  contractIndex: number;
  /** Etapa 2c: la clave del contrato (hex), o null si el contrato todavía no la tiene. */
  contratoKey: string | null;
  empresaId: string;
  empresaCuit: string;
  empresaRazonSocial: string;
  fechaAlta: string;
  fechaBaja: string;
  presentadaEl: Date | null;
  logId: string | null;
  estado: EstadoConstancia;
  tipoConstancia: "alta" | "baja" | null;
  mismoDia: boolean;
  documento: IConstanciaArca["documento"];
}

/**
 * El estado que dice el contrato, para una presentación que todavía no tiene fila. Puro.
 *
 * Con la constancia validada: descargada si fue al Outbox; archivada si fue a «No firmar». Dónde está
 * HOY lo dice después `actualizarUbicaciones`; esto es sólo el punto de partida.
 */
export function filaDesdeContrato(o: { up: any; idx: number; c: any; user: any; empresa: { _id: unknown; cuit: string; razonSocial: string } }): FilaConstancia | null {
  const cuil = digitos(o.user?.metadata?.cuit);
  const fechaAlta = fechaIso(o.c.fecha_alta_contrato);
  if (cuil.length !== 11 || !fechaAlta) return null;
  const fechaBaja = fechaIso(o.c.fecha_baja_contrato);
  const k = o.c.altaConstancia;
  const archivadaEn = String(k?.archivadaEn || "");
  const noFirmar = /\/No firmar\//i.test(archivadaEn);
  const tipo: "alta" | "baja" | null = k?.validadaEl ? (k.tipo === "baja" ? "baja" : "alta") : null;
  return {
    clave: claveConstancia({ cuil, empresaCuit: o.empresa.cuit, fechaAlta }),
    cuil,
    nombre: `${o.user?.firstName || ""} ${o.user?.lastName || ""}`.trim(),
    userId: String(o.up.userId),
    userProjectId: String(o.up._id),
    contractIndex: o.idx,
    contratoKey: o.c.contratoKey ? String(o.c.contratoKey) : null,
    empresaId: String(o.empresa._id),
    empresaCuit: digitos(o.empresa.cuit),
    empresaRazonSocial: o.empresa.razonSocial,
    fechaAlta,
    fechaBaja,
    presentadaEl: o.c.altaArcaPresentada?.fecha ? new Date(o.c.altaArcaPresentada.fecha) : null,
    logId: o.c.altaArcaPresentada?.logId ? String(o.c.altaArcaPresentada.logId) : null,
    estado: !k?.validadaEl ? "presentada" : noFirmar ? (tipo === "baja" ? "baja_mismo_dia_ok" : "archivada") : "constancia_descargada",
    tipoConstancia: tipo,
    mismoDia: tipo === "baja" && !!fechaBaja && fechaBaja === fechaAlta,
    documento: k?.validadaEl
      ? { codigo: codigoDe(k.enviadaComo || archivadaEn), nombre: String(k.enviadaComo || ""), path: archivadaEn || undefined, dropboxId: k.dropboxId || undefined, carpeta: !archivadaEn ? null : noFirmar ? "no_firmar" : "outbox", vaAFirma: k.vaAFirma !== false, firmadaEl: null, archivadaEn: null, ubicadoEl: null, noUbicadoDesde: null }
      : null,
  };
}

/** Las altas presentadas del tenant (o de una empleadora), como filas. SOLO LEE. */
export async function filasPresentadas(tenantObjectId: any, o: { empresaId?: string } = {}): Promise<FilaConstancia[]> {
  const [empresas, proyectos] = await Promise.all([Company.find({}).select("razonSocial cuit").lean(), Project.find({ tenantId: tenantObjectId }).select("_id").lean()]);
  const empresaPorId = new Map((empresas as any[]).filter((e) => digitos(e.cuit).length === 11).map((e) => [String(e._id), { _id: e._id, cuit: digitos(e.cuit), razonSocial: String(e.razonSocial || "") }]));
  const match: Record<string, unknown> = { "altaArcaPresentada.resultado": "presentada" };
  if (o.empresaId && Types.ObjectId.isValid(o.empresaId)) match.empresaContratoId = { $in: [new Types.ObjectId(o.empresaId), o.empresaId] };
  // Los vínculos con algún alta presentada, de la colección `contratos` (D3).
  const ups: any[] = await UserProject.find({ projectId: { $in: proyectos.map((p: any) => p._id) }, _id: { $in: await vinculosConContrato(match) } })
    .select("userId contracts.empresaContratoId contracts.altaArcaPresentada contracts.altaConstancia contracts.fecha_alta_contrato contracts.fecha_baja_contrato contracts.estadoContrato contracts.contratoKey contracts.creadoDesdeArca")
    .lean();
  const usuarios: any[] = await User.find({ _id: { $in: ups.map((u) => u.userId) }, tenantId: tenantObjectId }).select("firstName lastName metadata.cuit").lean();
  const porId = new Map(usuarios.map((u) => [String(u._id), u]));
  const out: FilaConstancia[] = [];
  for (const up of ups) {
    (up.contracts || []).forEach((c: any, idx: number) => {
      const empresa = empresaPorId.get(String(c.empresaContratoId || ""));
      if (!empresa || c.altaArcaPresentada?.resultado !== "presentada") return;
      if (o.empresaId && String(empresa._id) !== o.empresaId) return;
      // El pase histórico de ARCA no lleva constancia (ver `esDelPaseHistorico`).
      if (esDelPaseHistorico(c)) return;
      const f = filaDesdeContrato({ up, idx, c, user: porId.get(String(up.userId)), empresa });
      if (f) out.push(f);
    });
  }
  return out;
}

/**
 * UNA FILA POR CADA ALTA PRESENTADA, sin duplicar nunca (upsert por clave). Lo que ya existe no se pisa
 * —sus intentos y su estado son la historia—, salvo para reconocer una constancia que entró por otro
 * lado (subida a mano en Contratos): eso la saca de pendiente o de revisión.
 */
export async function sincronizarConstancias(tenantObjectId: any, o: { empresaId?: string } = {}): Promise<{ filas: number; nuevas: number; actualizadas: number }> {
  const filas = await filasPresentadas(tenantObjectId, o);
  if (filas.length === 0) return { filas: 0, nuevas: 0, actualizadas: 0 };
  const ahora = new Date();
  const tenantId = new Types.ObjectId(String(tenantObjectId));
  const ops: any[] = [];
  for (const f of filas) {
    const base = { ...f, userId: new Types.ObjectId(f.userId), userProjectId: new Types.ObjectId(f.userProjectId), empresaId: new Types.ObjectId(f.empresaId), logId: f.logId && Types.ObjectId.isValid(f.logId) ? new Types.ObjectId(f.logId) : null, contratoKey: f.contratoKey ? new Types.ObjectId(f.contratoKey) : null };
    const { nombre, fechaBaja, empresaRazonSocial, ...soloAlCrear } = base;
    ops.push({
      updateOne: {
        filter: { tenantId, clave: f.clave },
        update: { $setOnInsert: { ...soloAlCrear, tenantId, intentos: [], historial: [{ estado: f.estado, fecha: ahora, motivo: "Alta presentada" }] }, $set: { nombre, fechaBaja, empresaRazonSocial } },
        upsert: true,
      },
    });
    // Etapa 2c: una fila vieja sin clave la toma del contrato, sólo si sigue apuntando a la misma posición.
    if (base.contratoKey) {
      ops.push({ updateOne: { filter: { tenantId, clave: f.clave, userProjectId: base.userProjectId, contractIndex: f.contractIndex, contratoKey: null }, update: { $set: { contratoKey: base.contratoKey } } } });
    }
    /*
      EL ALTA VUELTA A PRESENTAR (09/12/2026): si la fila se había devuelto al trámite (ARCA no mostraba la
      relación) y el contrato tiene una presentación posterior, la fila se reabre como recién presentada:
      intentos en cero, y entra en la cola como nueva.
    */
    if (f.presentadaEl) {
      ops.push({
        updateOne: {
          filter: { tenantId, clave: f.clave, estado: "requiere_revision", devueltaAlTramiteEl: { $ne: null, $lt: f.presentadaEl } },
          update: { $set: { estado: "presentada", presentadaEl: f.presentadaEl, logId: base.logId, intentos: [], proximoIntentoEl: null, motivoRevision: null, devueltaAlTramiteEl: null, redescarga: null }, $push: { historial: { estado: "presentada", fecha: ahora, motivo: "El alta se volvió a presentar" } } },
        },
      });
    }
    if (yaTieneConstancia(f.estado)) {
      /*
        En revisión se reconoce sólo una constancia DISTINTA de la que ya conoce la fila (otro código: se
        subió a mano). La misma es la del documento que se perdió: hasta el 07/11/2026 esto la devolvía a
        «bajada» en cada sincronización y el escaneo de Dropbox, a revisión, una y otra vez.
      */
      ops.push({
        updateOne: {
          filter: { tenantId, clave: f.clave, $or: [{ estado: { $in: ["presentada", "constancia_pendiente"] } }, { estado: "requiere_revision", "documento.codigo": { $ne: f.documento?.codigo || "" } }] },
          update: { $set: { estado: f.estado, documento: f.documento, tipoConstancia: f.tipoConstancia, mismoDia: f.mismoDia, proximoIntentoEl: null, motivoRevision: null }, $push: { historial: { estado: f.estado, fecha: ahora, motivo: "La constancia ya estaba en el contrato" } } },
        },
      });
    }
  }
  const r = await ConstanciaArca.bulkWrite(ops, { ordered: false });
  return { filas: filas.length, nuevas: r.upsertedCount || 0, actualizadas: r.modifiedCount || 0 };
}

export interface ElegidaParaDescargar {
  userProjectId: string;
  contractIndex: number;
  clave: string;
  /** El reintento a mano de una que estaba en revisión o esperando: no gasta intentos automáticos. */
  manual: boolean;
}

/**
 * QUÉ SE PIDE EN ESTA CORRIDA DE UNA EMPLEADORA. La automática respeta el cupo (nuevas primero), las
 * esperas y la revisión; la forzada (`soloItems`) pide lo que se eligió aunque esté esperando o en
 * revisión. En las dos, lo que ya tiene su constancia no se pide nunca.
 */
export async function colaDeDescarga(
  tenantObjectId: any,
  empresaId: string,
  o: { ahora: Date; tope?: number; soloItems?: Array<{ userProjectId: string; contractIndex: number }>; /** `soloItems` son las altas recién presentadas de una tanda: corrida automática, no un pedido a mano. */ encadenada?: boolean },
): Promise<{ elegidas: ElegidaParaDescargar[]; fuera: FueraDeLaCorrida; total: number }> {
  await sincronizarConstancias(tenantObjectId, { empresaId });
  const docs: any[] = await ConstanciaArca.find({ tenantId: tenantObjectId, empresaId: new Types.ObjectId(empresaId) }).select("clave estado proximoIntentoEl fechaAlta userProjectId contractIndex").lean();
  /*
    Las filas que ya existían de contratos del pase histórico (ver `esDelPaseHistorico`) no se piden aunque sigan en la
    colección: `sincronizarConstancias` ya no las crea, pero las de antes del 13/12/2026 quedan hasta que se corra
    `constancias:sacar-pase-historico`.
  */
  const idsUp = [...new Set(docs.map((d) => String(d.userProjectId)))].filter((i) => Types.ObjectId.isValid(i)).map((i) => new Types.ObjectId(i));
  const delPase = new Set<string>();
  if (idsUp.length > 0) {
    // Los contratos, de la colección `contratos` (D3), en el orden del array.
    const conPase = await vinculosConContrato({ userProjectId: { $in: idsUp }, "creadoDesdeArca.historico": { $exists: true } });
    const ups: any[] = conPase.length ? await UserProject.find({ _id: { $in: conPase } }).select("contracts.creadoDesdeArca").lean() : [];
    for (const up of ups) (up.contracts || []).forEach((c: any, i: number) => { if (esDelPaseHistorico(c)) delPase.add(`${up._id}#${i}`); });
  }
  const sinConstancia = docs.filter((d) => !yaTieneConstancia(d.estado) && !delPase.has(`${d.userProjectId}#${d.contractIndex}`));
  if (o.soloItems && o.encadenada) {
    // Un fallo acá cuenta como intento automático y sigue el ciclo normal (reintento → barrido), no va derecho a revisión.
    const pedidas = elegirEncadenadas(sinConstancia, o.soloItems, o.ahora);
    return { elegidas: pedidas.map((d) => ({ userProjectId: String(d.userProjectId), contractIndex: d.contractIndex, clave: d.clave, manual: false })), fuera: { nuevasPorTope: 0, reintentosPorTope: 0, esperandoReintento: 0, enRevision: 0 }, total: sinConstancia.length };
  }
  if (o.soloItems) {
    const pedidas = sinConstancia.filter((d) => o.soloItems!.some((i) => i.userProjectId === String(d.userProjectId) && Number(i.contractIndex) === d.contractIndex));
    return { elegidas: pedidas.map((d) => ({ userProjectId: String(d.userProjectId), contractIndex: d.contractIndex, clave: d.clave, manual: true })), fuera: { nuevasPorTope: 0, reintentosPorTope: 0, esperandoReintento: 0, enRevision: 0 }, total: sinConstancia.length };
  }
  const { elegidas, fuera } = elegirParaCorrida(sinConstancia, { ahora: o.ahora, tope: o.tope ?? 0 });
  return { elegidas: elegidas.map((d) => ({ userProjectId: String(d.userProjectId), contractIndex: d.contractIndex, clave: d.clave, manual: false })), fuera, total: sinConstancia.length };
}

/** La constancia se bajó y quedó subida (o cargada en el contrato). */
export async function anotarDescarga(tenantObjectId: any, clave: string, r: { tipo: "alta" | "baja"; mismoDia: boolean; vaAFirma: boolean; archivadaEn?: string; nombre?: string; dropboxId?: string; manual?: boolean; origen?: OrigenDescarga }): Promise<void> {
  const noFirmar = !!r.archivadaEn && /\/No firmar\//i.test(r.archivadaEn);
  const estado: EstadoConstancia = !noFirmar ? "constancia_descargada" : r.tipo === "baja" ? "baja_mismo_dia_ok" : "archivada";
  const ahora = new Date();
  await ConstanciaArca.updateOne(
    { tenantId: tenantObjectId, clave },
    {
      $set: {
        estado,
        tipoConstancia: r.tipo,
        mismoDia: r.mismoDia,
        proximoIntentoEl: null,
        motivoRevision: null,
        documento: { codigo: codigoDe(r.nombre || r.archivadaEn), nombre: r.nombre || "", path: r.archivadaEn || undefined, dropboxId: r.dropboxId, carpeta: r.archivadaEn ? (noFirmar ? "no_firmar" : "outbox") : null, vaAFirma: r.vaAFirma, firmadaEl: null, archivadaEn: null, ubicadoEl: r.archivadaEn ? ahora : null, noUbicadoDesde: null },
      },
      $push: {
        intentos: { fecha: ahora, resultado: "descargada", detalle: r.tipo === "baja" ? (r.mismoDia ? "Constancia de la relación (alta y baja el mismo día)." : "Constancia de la relación ya terminada (de baja).") : undefined, manual: !!r.manual, origen: r.origen },
        historial: { estado, fecha: ahora, motivo: r.tipo === "baja" ? "Constancia de baja aceptada: la relación ya terminó" : "Constancia bajada de ARCA" },
      },
    },
  );
  await cerrarRedescarga(tenantObjectId, clave, ahora);
}

/** La re-descarga terminó (se bajó, o volvió a revisión): deja de mostrarse como «Re-descarga» y se puede volver a pedir. */
const cerrarRedescarga = (tenantObjectId: any, clave: string, ahora: Date) => ConstanciaArca.updateOne({ tenantId: tenantObjectId, clave, "redescarga.enCurso": true }, { $set: { "redescarga.enCurso": false, "redescarga.terminadaEl": ahora } });

/** Un intento que no trajo la constancia: cuenta, espera o pasa a revisión (ver `trasUnFallo`). */
export async function anotarFallo(tenantObjectId: any, clave: string, fallo: Fallo, o: { manual?: boolean; origen?: OrigenDescarga } = {}): Promise<{ estado: EstadoConstancia; motivoRevision?: string }> {
  const doc: any = await ConstanciaArca.findOne({ tenantId: tenantObjectId, clave }).select("intentos estado").lean();
  if (!doc || yaTieneConstancia(doc.estado)) return { estado: doc?.estado || "presentada" };
  const ahora = new Date();
  const r = trasUnFallo((doc.intentos || []) as Intento[], fallo, ahora, o);
  await ConstanciaArca.updateOne(
    { tenantId: tenantObjectId, clave },
    {
      $set: { estado: r.estado, proximoIntentoEl: r.proximoIntentoEl, motivoRevision: r.motivoRevision ?? null },
      $push: {
        intentos: { fecha: ahora, resultado: fallo.resultado, detalle: fallo.detalle, manual: !!o.manual, origen: o.origen },
        ...(r.estado !== doc.estado ? { historial: { estado: r.estado, fecha: ahora, motivo: r.motivoRevision } } : {}),
      },
    },
  );
  if (r.estado === "requiere_revision") await cerrarRedescarga(tenantObjectId, clave, ahora);
  // ARCA no mostró la relación: el alta no está, vuelve a Trámite impositivo (09/12/2026, ver `vueltaAlTramite.ts`).
  if (vuelveAlTramite(fallo, r.estado)) {
    const v = await devolverAlTramiteImpositivo(tenantObjectId, clave, { ahora }).catch((e: any) => ({ ok: false, motivo: e?.message || String(e) }));
    if (!v.ok) console.warn(`[constancias] ${clave}: no volvió al trámite: ${v.motivo}`);
  }
  return r;
}

/*
  «VOLVER A BAJAR» UNA CONSTANCIA CUYO DOCUMENTO SE PERDIÓ (07/11/2026). La constancia se validó, se subió
  al Outbox y alguien la borró de ahí antes de enviarla a firmar (Tiero, Aquino y Veliz, 24/10). Para el
  sistema ya la tenía (`altaConstancia.validadaEl`), así que no volvía a la cola nunca. Volver a bajarla
  es: limpiar esa validación del contrato (queda anotada en el intento y en `redescarga`) y dejar la fila
  como recién presentada. Entra en la cola como nueva (primera en el cupo), y la que baje sigue el
  circuito de siempre: se valida (la de baja de una relación terminada vale), va a firma y se archiva.
*/

/** La fila y el contrato después de pedir volver a bajarla, o por qué no. Puro (lo prueba `constanciasArca.test.ts`). */
export function planDeRedescarga(
  fila: { estado: EstadoConstancia; fechaAlta: string; documento?: any; redescarga?: Redescarga | null; intentos?: Intento[] },
  contrato: { fecha_alta_contrato?: unknown; altaConstancia?: any } | null | undefined,
  o: { ahora: Date; porUsuarioId?: string | null },
): { ok: false; motivo: string } | { ok: true; fila: { estado: EstadoConstancia; proximoIntentoEl: null; motivoRevision: null; documento: null; tipoConstancia: null; mismoDia: false; redescarga: Redescarga; intentos: Intento[] }; intento: Intento; contrato: any } {
  const puede = puedeVolverABajarse(fila);
  if (puede.ok === false) return { ok: false, motivo: puede.motivo };
  if (!contrato || fechaIso(contrato.fecha_alta_contrato) !== fila.fechaAlta) return { ok: false, motivo: "El contrato ya no es el de esta constancia (se borró o cambió su fecha de alta)." };
  const anterior: Date | null = contrato.altaConstancia?.validadaEl ? new Date(contrato.altaConstancia.validadaEl) : null;
  const doc = fila.documento || {};
  const intento: Intento = {
    fecha: o.ahora,
    resultado: "redescarga",
    detalle: `Re-descarga pedida: ${doc.fueraDelCircuito ? "el documento que apareció fuera del circuito no es la constancia de este contrato" : "documento no ubicado"}${doc.codigo ? ` (${doc.codigo})` : ""}.${anterior ? ` La constancia anterior se había validado el ${fechaHoraArgentina(anterior)}.` : ""}`,
    manual: true,
  };
  const { validadaEl: _, ...sinValidar } = contrato.altaConstancia || {};
  return {
    ok: true,
    intento,
    fila: {
      estado: "presentada",
      proximoIntentoEl: null,
      motivoRevision: null,
      documento: null,
      tipoConstancia: null,
      mismoDia: false,
      redescarga: { pedidaEl: o.ahora, porUsuarioId: o.porUsuarioId || null, validadaElAnterior: anterior, documentoAnterior: doc.codigo || doc.path ? { codigo: doc.codigo, nombre: doc.nombre, path: doc.path } : null, enCurso: true, terminadaEl: null },
      intentos: [...(fila.intentos || []), intento],
    },
    contrato: { ...contrato, altaConstancia: contrato.altaConstancia ? sinValidar : contrato.altaConstancia },
  };
}

export interface ResultadoRedescarga {
  clave: string;
  nombre: string;
  cuil: string;
  pedida: boolean;
  motivo: string;
}

/**
 * Pide volver a bajar esas constancias. Por cada una: la fila se toma con una escritura condicionada
 * (sigue en revisión por documento no ubicado), así dos pedidos a la vez no la encolan dos veces; recién
 * después se limpia la validación del contrato. Si el contrato no se pudo tocar, la fila vuelve a como
 * estaba. Antes de llamar, `actualizarUbicaciones` sobre estas filas: un documento que reapareció sale
 * de revisión y acá ya no se toca.
 */
/** El contrato de una constancia para el servicio de escritura (D4): por su clave; la posición, sólo si no la tiene. */
function contratoDeLaConstancia(d: { contratoKey?: unknown; contractIndex: number }): { contratoKey?: unknown; posicion?: number } {
  return d.contratoKey ? { contratoKey: d.contratoKey } : { posicion: d.contractIndex };
}

export async function pedirRedescarga(tenantObjectId: any, claves: string[], o: { porUsuarioId?: string | null; ahora?: Date } = {}): Promise<ResultadoRedescarga[]> {
  const ahora = o.ahora || new Date();
  const docs: any[] = await ConstanciaArca.find({ tenantId: tenantObjectId, clave: { $in: claves } }).select("-historial").lean();
  const porClave = new Map(docs.map((d) => [d.clave, d]));
  const out: ResultadoRedescarga[] = [];
  for (const clave of [...new Set(claves)]) {
    const d = porClave.get(clave);
    if (!d) {
      out.push({ clave, nombre: "", cuil: "", pedida: false, motivo: "No está en el registro de constancias." });
      continue;
    }
    const base = { clave, nombre: d.nombre, cuil: d.cuil };
    // El contrato de esa posición, de la colección `contratos` (D3).
    const contrato: any = ((await contratosPorVinculo([d.userProjectId], ["fecha_alta_contrato", "altaConstancia"])).get(String(d.userProjectId)) ?? [])[d.contractIndex];
    const plan = planDeRedescarga(d, contrato, { ahora, porUsuarioId: o.porUsuarioId });
    if (plan.ok === false) {
      out.push({ ...base, pedida: false, motivo: plan.motivo });
      continue;
    }
    const { intentos: _, ...set } = plan.fila;
    const tomada = await ConstanciaArca.updateOne(
      { _id: d._id, estado: "requiere_revision", $or: [{ "documento.noUbicadoDesde": { $ne: null } }, { "documento.fueraDelCircuito": true }] },
      { $set: set, $push: { intentos: plan.intento, historial: { estado: "presentada", fecha: ahora, motivo: plan.intento.detalle } } },
    );
    if (tomada.modifiedCount === 0) {
      out.push({ ...base, pedida: false, motivo: "Ya se pidió volver a bajarla, o el documento reapareció." });
      continue;
    }
    // Por el servicio de escritura (D4): por su clave (la posición, si la constancia no la tiene), si sigue con esa fecha de alta.
    const limpio = await actualizarContratos(d.userProjectId, [{ ...contratoDeLaConstancia(d), unset: ["altaConstancia.validadaEl"], si: { fecha_alta_contrato: contrato.fecha_alta_contrato } }]);
    if (!limpio.coincidio) {
      await ConstanciaArca.updateOne(
        { _id: d._id },
        { $set: { estado: d.estado, documento: d.documento, motivoRevision: d.motivoRevision, tipoConstancia: d.tipoConstancia, mismoDia: d.mismoDia, redescarga: d.redescarga ?? null }, $pull: { intentos: { fecha: ahora, resultado: "redescarga" } }, $push: { historial: { estado: d.estado, fecha: new Date(), motivo: "Re-descarga cancelada: el contrato cambió mientras se pedía" } } },
      );
      out.push({ ...base, pedida: false, motivo: "El contrato cambió mientras se pedía: no se tocó nada." });
      continue;
    }
    out.push({ ...base, pedida: true, motivo: plan.intento.detalle || "" });
  }
  return out;
}

type TenantDropboxConfig = NonNullable<ReturnType<typeof getTenantDropboxConfig>>;

/**
 * DÓNDE ESTÁ HOY CADA CONSTANCIA, y el estado que eso dice. Lista una vez cada carpeta del circuito y
 * busca el código de cada documento; la carpeta más avanzada donde aparece manda. La firmada se
 * archiva (copia) en «Alta temprana de Arca/Firmadas». Lo que no aparece en ninguna se sigue por su
 * path o su id de Dropbox: si se movió a otra carpeta, se anota; si se borró, pasa a revisión
 * («documento no ubicado») con la fecha en que se borró.
 */
export interface ResultadoUbicaciones {
  revisadas: number;
  cambiadas: number;
  archivadas: number;
  noUbicadas: number;
  /** Aparecieron fuera de las carpetas del circuito (se movieron): quedan en revisión con «Retomar el circuito». */
  fueraDelCircuito: number;
  /** Cada cambio de estado, con su motivo (lo imprime el script de migración). */
  cambios: Array<{ clave: string; de: EstadoConstancia; a: EstadoConstancia; motivo: string; path?: string; fueraDelCircuito?: boolean }>;
}

/**
 * `enSeco`: no copia ni escribe nada; devuelve lo que haría. `docs`: las filas a ubicar (el script en seco
 * pasa las deducidas de los contratos, porque `constancias_arca` todavía está vacía).
 */
/** Lo que `actualizarUbicaciones` le pide a Dropbox: se inyecta en los tests (ver `constanciasArca.test.ts`). */
export interface AdaptadorDropbox {
  listar: (path: string) => Promise<Array<{ tag: string; name: string; path: string; id?: string }>>;
  copiar: (desde: string, hacia: string) => Promise<{ path: string; name: string; id?: string }>;
  ubicar: (ref: string) => Promise<{ path: string; name?: string; id?: string; borrado?: boolean } | null>;
  borradoEl: (path: string) => Promise<string | null>;
}

export async function actualizarUbicaciones(tenantId: string, cfg: TenantDropboxConfig | null, o: { log?: (l: string) => void; enSeco?: boolean; docs?: any[]; dropbox?: AdaptadorDropbox; carpetas?: { outbox: string | null; pendbox: string | null; firmados: string | null; altaTemprana: string | null } } = {}): Promise<ResultadoUbicaciones> {
  const dbx: AdaptadorDropbox = o.dropbox ?? {
    listar: async (path) => (await listFolder(tenantId, cfg!, path, true)).entries || [],
    copiar: (desde, hacia) => copyEntry(tenantId, cfg!, desde, hacia),
    ubicar: (ref) => ubicarArchivo(tenantId, cfg!, ref, { borrados: true }),
    borradoEl: (path) => borradoEl(tenantId, cfg!, path),
  };
  const log = o.log || (() => {});
  const docs: any[] = o.docs ?? await ConstanciaArca.find({ tenantId: new Types.ObjectId(tenantId), documento: { $ne: null }, estado: { $in: ["constancia_descargada", "enviada_a_firmar", "firmada", "requiere_revision", "archivada"] } })
    .select("clave cuil empresaCuit fechaAlta estado documento tipoConstancia")
    .lean();
  const r: ResultadoUbicaciones = { revisadas: docs.length, cambiadas: 0, archivadas: 0, noUbicadas: 0, fueraDelCircuito: 0, cambios: [] };
  if (docs.length === 0) return r;
  const { outbox, pendbox, firmados, altaTemprana } = o.carpetas ?? Object.fromEntries(await Promise.all((["outbox", "pendbox", "firmados", "altaTemprana"] as const).map(async (k) => [k, await resolverCarpetaPorProposito(k === "altaTemprana" ? "alta_temprana" : (k as any))]))) as { outbox: string | null; pendbox: string | null; firmados: string | null; altaTemprana: string | null };
  const carpetas: Array<{ carpeta: CarpetaDelDocumento; path: string }> = [];
  if (outbox) carpetas.push({ carpeta: "outbox", path: outbox });
  if (pendbox) carpetas.push({ carpeta: "pendbox", path: pendbox });
  if (firmados) carpetas.push({ carpeta: "firmados", path: firmados });
  if (altaTemprana) {
    carpetas.push({ carpeta: "alta_firmadas", path: `${altaTemprana.replace(/\/$/, "")}/${SUBCARPETA_FIRMADAS}` });
    carpetas.push({ carpeta: "no_firmar", path: `${altaTemprana.replace(/\/$/, "")}/No firmar` });
  }
  /*
    Código → dónde aparece; y, para las constancias de antes de los códigos (25/10/2026), su HUELLA:
    CUIL + fecha de alta + CUIT de la empleadora, que van en el nombre de toda constancia de alta
    («…_AltaAFIP_…_D-20261024_…_20327243994_…_Empresa-30717068374…»). Una carpeta que no existe
    todavía («Firmadas» antes del primer archivo) es una carpeta vacía.
  */
  type Aparicion = { carpeta: CarpetaDelDocumento; name: string; path: string; id?: string };
  const porCodigo = new Map<string, Aparicion[]>();
  const porHuella = new Map<string, Aparicion[]>();
  const anotar = (m: Map<string, Aparicion[]>, k: string, a: Aparicion) => m.set(k, [...(m.get(k) || []), a]);
  for (const c of carpetas) {
    let entradas: any[] = [];
    try {
      entradas = await dbx.listar(c.path);
    } catch (e: any) {
      if (!/not_found/.test(String(e?.response?.data?.error_summary || e?.message || ""))) throw e;
    }
    for (const e of entradas) {
      if (e.tag !== "file") continue;
      const a = { carpeta: c.carpeta, name: e.name, path: e.path, id: e.id };
      const cod = codigoDe(e.name);
      if (cod) anotar(porCodigo, cod, a);
      const h = huellaDelNombre(e.name);
      if (h) anotar(porHuella, h, a);
    }
  }
  const ahora = new Date();
  for (const d of docs) {
    const doc = d.documento || {};
    const donde = (doc.codigo && porCodigo.get(doc.codigo)) || porHuella.get(huellaDe(d)) || [];
    let carpeta = carpetaMasAvanzada(donde.map((x) => x.carpeta));
    let archivo = donde.find((x) => x.carpeta === carpeta);
    const set: Record<string, unknown> = {};
    let motivo = "";
    // Firmada y todavía sin archivar: copia en «Alta temprana de Arca/Firmadas» con el mismo nombre (el patrón de siempre).
    if (carpeta === "firmados" && archivo && altaTemprana) {
      const destino = `${altaTemprana.replace(/\/$/, "")}/${SUBCARPETA_FIRMADAS}/${archivo.name}`;
      try {
        const copia = o.enSeco ? { path: destino, name: archivo.name, id: undefined } : await dbx.copiar(archivo.path, destino);
        set["documento.firmadaEl"] = doc.firmadaEl || ahora;
        set["documento.archivadaEn"] = copia.path;
        r.archivadas++;
        log(`[constancias] ${doc.codigo}: firmada, archivada en ${copia.path}`);
        carpeta = "alta_firmadas";
        archivo = { carpeta, name: copia.name, path: copia.path, id: copia.id };
      } catch (e: any) {
        log(`[constancias] ${doc.codigo}: firmada, pero no se pudo archivar (${e?.message || e}); se reintenta en la próxima pasada`);
      }
    }
    if (carpeta && archivo) {
      if (carpeta === "firmados" || carpeta === "alta_firmadas") set["documento.firmadaEl"] = set["documento.firmadaEl"] || doc.firmadaEl || ahora;
      set["documento.carpeta"] = carpeta;
      set["documento.path"] = archivo.path;
      set["documento.nombre"] = archivo.name;
      // Encontrada por la huella: si el archivo ya tiene código (se lo puso un renombre), queda anotado.
      if (!doc.codigo && codigoDe(archivo.name)) set["documento.codigo"] = codigoDe(archivo.name);
      if (archivo.id && carpeta === "outbox") set["documento.dropboxId"] = archivo.id;
      set["documento.ubicadoEl"] = ahora;
      set["documento.noUbicadoDesde"] = null;
      set["documento.fueraDelCircuito"] = false;
      const nuevo = siguienteEstado(d.estado, estadoPorCarpeta(carpeta, { esDeBaja: d.tipoConstancia === "baja" }));
      if (nuevo !== d.estado) {
        set.estado = nuevo;
        set.motivoRevision = null;
        motivo = `El documento está en ${ETIQUETA_CARPETA[carpeta]}`;
      }
    } else if (d.estado !== "archivada") {
      // No está en ninguna carpeta del circuito: se lo sigue por su id o su path.
      const ref = doc.dropboxId || doc.path;
      const aca = ref ? await dbx.ubicar(ref).catch(() => null) : null;
      if (aca && !aca.borrado) {
        /*
          EXISTE, PERO FUERA DEL CIRCUITO (se movió del Outbox a otra carpeta). No es «en Outbox» ni
          «no ubicado»: pasa a revisión con dónde está, para «Retomar el circuito». Hasta el 07/11/2026
          acá sólo se anotaba el path y la fila quedaba en revisión con el motivo viejo («no ubicado»),
          sin ninguna acción que la sacara.
        */
        if (!doc.fueraDelCircuito || doc.path !== aca.path || d.estado !== "requiere_revision") {
          motivo = `El documento apareció en ${aca.path.replace(/\/[^/]+$/, "") || "/"}, fuera del circuito de firma: no está en Outbox, Pendbox, Requested signatures ni «Alta temprana de Arca». «Retomar el circuito» lo vuelve a poner en el Outbox.`;
          set["documento.path"] = aca.path;
          if (aca.name) set["documento.nombre"] = aca.name;
          if (aca.id) set["documento.dropboxId"] = aca.id;
          set["documento.carpeta"] = null;
          set["documento.ubicadoEl"] = ahora;
          set["documento.noUbicadoDesde"] = null;
          set["documento.fueraDelCircuito"] = true;
          set.estado = siguienteEstado(d.estado, "requiere_revision");
          set.motivoRevision = motivo;
          r.fueraDelCircuito++;
        }
      } else if (!doc.noUbicadoDesde || d.estado !== "requiere_revision") {
        const cuando = doc.path ? await dbx.borradoEl(doc.path) : null;
        const lugar = doc.path ? doc.path.replace(/\/[^/]+$/, "") : "su carpeta";
        motivo = `Documento no ubicado: ${cuando ? `se borró de ${lugar} el ${fechaHoraArgentina(cuando)} y` : ""} no está en Outbox, Pendbox, Requested signatures ni «Alta temprana de Arca». No se envió a firmar.`;
        set.estado = siguienteEstado(d.estado, "requiere_revision");
        set.motivoRevision = motivo;
        set["documento.noUbicadoDesde"] = ahora;
        set["documento.fueraDelCircuito"] = false;
        r.noUbicadas++;
      }
    }
    if (Object.keys(set).length === 0) continue;
    const otroEstado = !!set.estado && set.estado !== d.estado;
    if (otroEstado) r.cambiadas++;
    // Un motivo nuevo cuenta aunque siga en revisión: es lo que se ve en pantalla.
    if (otroEstado || (motivo && set.motivoRevision === motivo && motivo !== d.motivoRevision)) {
      r.cambios.push({ clave: d.clave, de: d.estado, a: (set.estado as EstadoConstancia) || d.estado, motivo, ...(set["documento.path"] ? { path: set["documento.path"] as string } : {}), ...("documento.fueraDelCircuito" in set ? { fueraDelCircuito: !!set["documento.fueraDelCircuito"] } : {}) });
    }
    if (o.enSeco) continue;
    const anotar = otroEstado || (!!motivo && motivo !== d.motivoRevision);
    await ConstanciaArca.updateOne({ _id: d._id }, { $set: set, ...(anotar ? { $push: { historial: { estado: set.estado || d.estado, fecha: ahora, motivo } } } : {}) });
  }
  return r;
}

/**
 * «VOLVER A BAJAR», completo: primero se mira en Dropbox dónde están hoy esos documentos (uno que
 * reapareció sale de revisión y no se toca) y después se pide la re-descarga de lo que sigue perdido.
 * Sin Dropbox conectado no se puede mirar: se pide igual (la constancia nueva tampoco tendría a dónde ir,
 * pero queda en el contrato).
 */
export async function volverABajar(tenantObjectId: any, claves: string[], o: { cfg: TenantDropboxConfig | null; porUsuarioId?: string | null; log?: (l: string) => void }): Promise<ResultadoRedescarga[]> {
  if (o.cfg && claves.length > 0) {
    const docs = await ConstanciaArca.find({ tenantId: tenantObjectId, clave: { $in: claves }, estado: "requiere_revision", documento: { $ne: null } }).select("clave cuil empresaCuit fechaAlta estado documento tipoConstancia").lean();
    if (docs.length > 0) await actualizarUbicaciones(String(tenantObjectId), o.cfg, { docs, log: o.log });
  }
  return pedirRedescarga(tenantObjectId, claves, { porUsuarioId: o.porUsuarioId });
}

/*
  «RETOMAR EL CIRCUITO» (07/11/2026): el documento de una constancia apareció fuera de las carpetas del
  circuito (se movió del Outbox a otra carpeta). Antes de devolverlo se lee el PDF y se lo valida contra
  la fila como en la descarga (CUIL, empleadora, inicio; la de baja vale si su cese es la baja): si es la
  constancia, se COPIA (no se mueve: lo de la otra carpeta no se toca) a donde iba —Outbox, o «Alta
  temprana de Arca/No firmar» si no se firma— y el ciclo sigue solo (en firma → firmada → archivada).
  Si no lo es, se vuelve a bajar de ARCA.
*/
export interface ResultadoRetomar {
  clave: string;
  nombre: string;
  cuil: string;
  resultado: "retomada" | "no_sirve" | "salteada";
  motivo: string;
  /** Dónde estaba y a dónde se copió. */
  desde?: string;
  hacia?: string;
  /** Cómo queda la fila (también en seco, para mostrarlo). */
  estado?: EstadoConstancia;
}

/** Lo que `retomarCircuito` le pide a Dropbox (se inyecta en los tests). */
export interface AdaptadorRetomar {
  copiar: (desde: string, hacia: string) => Promise<{ path: string; name: string; id?: string }>;
  descargar: (path: string) => Promise<Buffer>;
}

export async function retomarCircuito(
  tenantId: string,
  cfg: TenantDropboxConfig | null,
  o: { docs: any[]; enSeco?: boolean; dropbox?: AdaptadorRetomar; carpetas?: { outbox: string | null; altaTemprana: string | null }; leer?: (b: Buffer) => Promise<ConstanciaTrabajador>; guardar?: GuardarRetomar; log?: (l: string) => void },
): Promise<ResultadoRetomar[]> {
  const guardar = o.guardar ?? guardarEnLaBase;
  const dbx: AdaptadorRetomar = o.dropbox ?? { copiar: (desde, hacia) => copyEntry(tenantId, cfg!, desde, hacia), descargar: (path) => downloadFileContent(tenantId, cfg!, path) };
  const leer = o.leer ?? ((b: Buffer) => leerConstanciaTrabajadorPdf(b).catch(() => leerConstanciaTrabajador("")));
  const log = o.log || (() => {});
  const { outbox, altaTemprana } = o.carpetas ?? { outbox: await resolverCarpetaPorProposito("outbox"), altaTemprana: await resolverCarpetaPorProposito("alta_temprana") };
  const out: ResultadoRetomar[] = [];
  for (const d of o.docs) {
    const base = { clave: d.clave, nombre: d.nombre || "", cuil: d.cuil };
    const puede = puedeRetomarCircuito(d);
    if (puede.ok === false) {
      out.push({ ...base, resultado: "salteada", motivo: puede.motivo });
      continue;
    }
    const doc = d.documento;
    const vaAFirma = doc.vaAFirma !== false;
    const carpetaDestino = vaAFirma ? outbox : altaTemprana ? `${altaTemprana.replace(/\/$/, "")}/No firmar` : null;
    if (!carpetaDestino) {
      out.push({ ...base, resultado: "salteada", motivo: `No hay una carpeta de «${vaAFirma ? "Outbox" : "Alta temprana de ARCA"}» configurada.` });
      continue;
    }
    // ¿Es la constancia de esta presentación? La misma validación que al bajarla de ARCA.
    const ev = evaluarConstancia(await leer(await dbx.descargar(doc.path)), { cuil: d.cuil, empleadorCuit: d.empresaCuit, fechaInicio: d.fechaAlta, fechaBaja: d.fechaBaja });
    if (ev.problemas.length > 0) {
      out.push({ ...base, resultado: "no_sirve", motivo: `El PDF de ${doc.path} no es la constancia de este contrato: ${ev.problemas.join(" ")}`, desde: doc.path });
      continue;
    }
    const nombre = doc.nombre || doc.path.split("/").pop();
    const hacia = `${carpetaDestino.replace(/\/$/, "")}/${nombre}`;
    const carpeta: CarpetaDelDocumento = vaAFirma ? "outbox" : "no_firmar";
    const estado = siguienteEstado(d.estado, estadoPorCarpeta(carpeta, { esDeBaja: ev.deBaja }));
    const motivo = `Circuito retomado: el documento estaba en ${doc.path.replace(/\/[^/]+$/, "")} y se copió a ${ETIQUETA_CARPETA[carpeta]}.`;
    if (o.enSeco) {
      out.push({ ...base, resultado: "retomada", motivo, desde: doc.path, hacia, estado });
      continue;
    }
    // Se toma la fila antes de copiar: dos pedidos a la vez no dejan dos copias en el Outbox.
    if (!(await guardar.tomar(d, { estado, tipoConstancia: ev.deBaja ? "baja" : "alta", mismoDia: ev.mismoDia, carpeta, motivo }))) {
      out.push({ ...base, resultado: "salteada", motivo: "Ya se retomó el circuito, o el documento volvió solo." });
      continue;
    }
    try {
      const copia = await dbx.copiar(doc.path, hacia);
      await guardar.copiada(d, copia);
      log(`[constancias] ${doc.codigo || d.clave}: ${motivo}`);
      out.push({ ...base, resultado: "retomada", motivo, desde: doc.path, hacia: copia.path, estado });
    } catch (e: any) {
      await guardar.revertir(d, `No se pudo copiar a ${ETIQUETA_CARPETA[carpeta]}: ${e?.message || e}`);
      out.push({ ...base, resultado: "salteada", motivo: `No se pudo copiar a ${carpetaDestino}: ${e?.message || e}` });
    }
  }
  return out;
}

/** Lo que `retomarCircuito` escribe: en la base (por defecto) o en memoria (tests). */
export interface GuardarRetomar {
  /** Toma la fila si sigue fuera del circuito (escritura condicionada: dos pedidos a la vez no copian dos veces). */
  tomar: (d: any, c: { estado: EstadoConstancia; tipoConstancia: "alta" | "baja"; mismoDia: boolean; carpeta: CarpetaDelDocumento; motivo: string }) => Promise<boolean>;
  copiada: (d: any, copia: { path: string; name: string; id?: string }) => Promise<void>;
  revertir: (d: any, motivo: string) => Promise<void>;
}

const guardarEnLaBase: GuardarRetomar = {
  tomar: async (d, c) => {
    const ahora = new Date();
    const r = await ConstanciaArca.updateOne(
      { _id: d._id, estado: "requiere_revision", "documento.fueraDelCircuito": true },
      { $set: { estado: c.estado, motivoRevision: null, tipoConstancia: c.tipoConstancia, mismoDia: c.mismoDia, "documento.fueraDelCircuito": false, "documento.carpeta": c.carpeta, "documento.ubicadoEl": ahora }, $push: { historial: { estado: c.estado, fecha: ahora, motivo: c.motivo } } },
    );
    return r.modifiedCount > 0;
  },
  copiada: async (d, copia) => {
    await ConstanciaArca.updateOne({ _id: d._id }, { $set: { "documento.path": copia.path, "documento.nombre": copia.name, ...(copia.id ? { "documento.dropboxId": copia.id } : {}) } });
    // El contrato dice a dónde se subió su constancia: ahora es la copia.
    await actualizarContratos(d.userProjectId, [
      { ...contratoDeLaConstancia(d), set: { "altaConstancia.archivadaEn": copia.path, "altaConstancia.enviadaComo": copia.name, ...(copia.id ? { "altaConstancia.dropboxId": copia.id } : {}) }, si: { fecha_alta_contrato: d.fechaAlta } },
    ]);
  },
  revertir: async (d, motivo) => {
    await ConstanciaArca.updateOne({ _id: d._id }, { $set: { estado: d.estado, motivoRevision: d.motivoRevision, tipoConstancia: d.tipoConstancia ?? null, mismoDia: !!d.mismoDia, "documento.fueraDelCircuito": true, "documento.carpeta": null }, $push: { historial: { estado: d.estado, fecha: new Date(), motivo } } });
  },
};

/**
 * «Retomar el circuito», completo: las que no sirven (el PDF no es la constancia) se vuelven a bajar.
 * Primero se mira dónde están hoy (si volvió solo al circuito, no se toca).
 */
export async function retomarElCircuito(tenantObjectId: any, claves: string[], o: { cfg: TenantDropboxConfig | null; porUsuarioId?: string | null; log?: (l: string) => void }): Promise<ResultadoRetomar[]> {
  if (!o.cfg) throw new Error("Dropbox no está conectado: no se puede copiar el documento.");
  const filtro = { tenantId: tenantObjectId, clave: { $in: claves }, estado: "requiere_revision", documento: { $ne: null } };
  const antes = await ConstanciaArca.find(filtro).select("clave cuil empresaCuit fechaAlta estado documento tipoConstancia").lean();
  if (antes.length > 0) await actualizarUbicaciones(String(tenantObjectId), o.cfg, { docs: antes, log: o.log });
  const docs: any[] = await ConstanciaArca.find({ tenantId: tenantObjectId, clave: { $in: claves } }).select("-historial").lean();
  const r = await retomarCircuito(String(tenantObjectId), o.cfg, { docs, log: o.log });
  const sinServir = r.filter((x) => x.resultado === "no_sirve").map((x) => x.clave);
  if (sinServir.length > 0) {
    const re = await pedirRedescarga(tenantObjectId, sinServir, { porUsuarioId: o.porUsuarioId });
    for (const x of r) {
      const y = re.find((z) => z.clave === x.clave);
      if (y) x.motivo = `${x.motivo} ${y.pedida ? "Se vuelve a bajar de ARCA: quedó en la cola como «Re-descarga»." : `No se pudo re-encolar: ${y.motivo}`}`;
    }
  }
  const pedidas = new Set(claves);
  for (const c of pedidas) if (!docs.some((d) => d.clave === c)) r.push({ clave: c, nombre: "", cuil: "", resultado: "salteada", motivo: "No está en el registro de constancias." });
  return r;
}

export const ETIQUETA_CARPETA: Record<CarpetaDelDocumento, string> = {
  outbox: "Outbox",
  pendbox: "Pendbox",
  firmados: "Requested signatures",
  alta_firmadas: "Alta temprana de Arca / Firmadas",
  no_firmar: "Alta temprana de Arca / No firmar",
};

/** Lo que ven las pantallas de cada constancia. */
export interface ConstanciaEnPantalla {
  clave: string;
  cuil: string;
  nombre: string;
  userProjectId: string;
  contractIndex: number;
  empresaId: string;
  empresaRazonSocial: string;
  fechaAlta: string;
  fechaBaja: string;
  presentadaEl: string | null;
  estado: EstadoConstancia;
  categoria: CategoriaConstancia;
  mismoDia: boolean;
  tipoConstancia: "alta" | "baja" | null;
  intentos: Array<{ fecha: string; resultado: string; detalle?: string; manual?: boolean }>;
  proximoIntentoEl: string | null;
  motivoRevision: string | null;
  documento: { codigo: string; nombre: string; path: string; carpeta: string | null; etiquetaCarpeta: string; firmada: boolean } | null;
  /** En revisión porque el documento no está en ninguna carpeta del circuito: se puede «Volver a bajar». */
  noUbicado: boolean;
  /** En revisión porque el documento apareció fuera del circuito (se movió): se puede «Retomar el circuito». */
  fueraDelCircuito: boolean;
  /** «Volver a bajar» pedido: cuándo, qué documento se había perdido, y si sigue en curso. */
  redescarga: { pedidaEl: string; enCurso: boolean; codigoAnterior: string } | null;
  /** Sin fila en `constancias_arca` todavía: deducida del contrato (antes de la migración). */
  deducida?: boolean;
}

const aPantalla = (d: any, deducida = false): ConstanciaEnPantalla => ({
  clave: d.clave,
  cuil: d.cuil,
  nombre: d.nombre,
  userProjectId: String(d.userProjectId),
  contractIndex: d.contractIndex,
  empresaId: String(d.empresaId || ""),
  empresaRazonSocial: d.empresaRazonSocial || "",
  fechaAlta: d.fechaAlta,
  fechaBaja: d.fechaBaja || "",
  presentadaEl: d.presentadaEl ? new Date(d.presentadaEl).toISOString() : null,
  estado: d.estado,
  categoria: categoriaDe(d.estado, { firmada: !!d.documento?.firmadaEl }),
  mismoDia: !!d.mismoDia,
  tipoConstancia: d.tipoConstancia || null,
  intentos: (d.intentos || []).map((i: any) => ({ fecha: new Date(i.fecha).toISOString(), resultado: i.resultado, detalle: i.detalle, manual: !!i.manual })),
  proximoIntentoEl: d.proximoIntentoEl ? new Date(d.proximoIntentoEl).toISOString() : null,
  motivoRevision: d.motivoRevision || null,
  documento: d.documento?.codigo || d.documento?.path
    ? { codigo: d.documento.codigo || "", nombre: d.documento.nombre || "", path: d.documento.path || "", carpeta: d.documento.carpeta || null, etiquetaCarpeta: d.documento.carpeta ? ETIQUETA_CARPETA[d.documento.carpeta as CarpetaDelDocumento] || d.documento.carpeta : "", firmada: !!d.documento.firmadaEl }
    : null,
  noUbicado: d.estado === "requiere_revision" && !!d.documento?.noUbicadoDesde,
  fueraDelCircuito: puedeRetomarCircuito({ estado: d.estado, documento: d.documento }).ok,
  redescarga: d.redescarga?.pedidaEl ? { pedidaEl: new Date(d.redescarga.pedidaEl).toISOString(), enCurso: !!d.redescarga.enCurso && !yaTieneConstancia(d.estado), codigoAnterior: d.redescarga.documentoAnterior?.codigo || "" } : null,
  ...(deducida ? { deducida: true } : {}),
});

/** Las constancias para las pantallas: las de la colección y, para las presentadas sin fila, lo que dice el contrato. SOLO LEE. */
export async function constanciasDeLaPantalla(tenantObjectId: any, o: { empresaId?: string } = {}): Promise<ConstanciaEnPantalla[]> {
  const filtro: Record<string, unknown> = { tenantId: tenantObjectId };
  if (o.empresaId && Types.ObjectId.isValid(o.empresaId)) filtro.empresaId = new Types.ObjectId(o.empresaId);
  const [docs, filas] = await Promise.all([ConstanciaArca.find(filtro).select("-historial").lean(), filasPresentadas(tenantObjectId, o)]);
  const conFila = new Set(docs.map((d: any) => d.clave));
  return [...docs.map((d) => aPantalla(d)), ...filas.filter((f) => !conFila.has(f.clave)).map((f) => aPantalla({ ...f, intentos: [], proximoIntentoEl: null, motivoRevision: null }, true))];
}

/**
 * LA CONSTANCIA DE CADA CONTRATO, para el padrón de Contratados (09/11/2026: «ver en un solo lugar qué está
 * dado de alta en ARCA y qué no»). Clave `${userProjectId}:${contractIndex}`; si un contrato tiene más de
 * una fila, la última tocada. SOLO LEE.
 */
export async function constanciasPorContrato(tenantObjectId: any, userProjectIds: string[]): Promise<Map<string, ConstanciaEnPantalla>> {
  const ids = [...new Set(userProjectIds)].filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
  const porContrato = new Map<string, ConstanciaEnPantalla>();
  if (ids.length === 0) return porContrato;
  const docs = await ConstanciaArca.find({ tenantId: tenantObjectId, userProjectId: { $in: ids } }).select("-historial").sort({ updatedAt: 1 }).lean();
  // Una fila devuelta al trámite (ARCA no mostraba la relación) no es un alta: el padrón la ve como «sin alta».
  for (const d of docs) if (!(d.estado === "requiere_revision" && (d as any).devueltaAlTramiteEl)) porContrato.set(`${d.userProjectId}:${d.contractIndex}`, aPantalla(d));
  return porContrato;
}

/** «24/10/2026 17:59» en hora argentina (el `toLocaleString` de Node daba «05:59» sin el p. m.). */
export function fechaHoraArgentina(iso: string | Date): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Argentina/Buenos_Aires", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}
