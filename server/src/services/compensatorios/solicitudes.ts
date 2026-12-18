import { Types } from "mongoose";
import { SolicitudCompensatorio } from "../../models/SolicitudCompensatorio.js";
import { MovimientoCompensatorio } from "../../models/MovimientoCompensatorio.js";
import { ConfigCompensatorios } from "../../models/ConfigCompensatorios.js";
import { Vacation } from "../../models/Vacation.js";
import { Request } from "../../models/Request.js";
import { RequestConfig } from "../../models/RequestConfig.js";
import { User } from "../../models/User.js";
import { lotesConRestante } from "../../compartido/compensatorios/reglas.js";
import { normalizarFechas, puedeCancelarLaPersona, revisarSolicitud, type RevisionSolicitud } from "../../compartido/compensatorios/solicitud.js";
import { aprobadoresDe, nivelQueFalta, puedeAprobarEtapa, type Nivel } from "../../compartido/vacaciones/etapaDeAprobacion.js";
import { esMotivoCompensatorio } from "../../compartido/compensatorios/generacion.js";
import { hoyArgentina } from "../../utils/contratoVigencia.js";
import { cadenaDeAprobacion } from "../vacaciones/cadenaDeAprobacion.js";
import { notificar } from "../novedadesNotificaciones.js";
import { adminsDelTenant } from "../pruebasPorVencer.js";
import { alAprobarConFirma, firmaPorDropboxSignActiva, generarDocumento, yaEnDropboxSign } from "../firmaVacacionesPedidos.js";
import { aBase, ErrorCompensatorio, movimientosDe, oid } from "./banco.js";
import { anularMovimiento, registrarSalida } from "./ledger.js";
import { sincronizarNovedad } from "./desdeNovedades.js";

/**
 * BANCO DE COMPENSATORIOS (15/12/2026): la solicitud de la persona.
 *
 * Jerarquía, la de Vacaciones (18/12/2026, pedido del usuario): Colaborador → Supervisor de su área/turno →
 * Coordinador del proyecto → ADMIN. La aprobación final la da el admin desde el panel, no el coordinador. Se reusa
 * la cadena de Vacaciones (`cadenaDeAprobacion`): un nivel sin nadie se saltea, lo de un supervisor pasa sólo por el
 * coordinador, y lo de un coordinador (o sin cadena) va directo al admin. El admin puede aprobar sin esperar a la
 * jerarquía (el panel le avisa quién falta).
 *
 * Mientras está pendiente, sus días quedan RESERVADOS: no se pueden volver a pedir, y al rechazarla o cancelarla
 * vuelven solos. Al aprobarla, si la configuración pide firma, se genera el documento («compensatorio») y sigue el
 * circuito de Dropbox Sign de vacaciones y pedidos.
 *
 * Al aprobar: un consumo por día (FIFO estricto, «sol:<solicitud>:<fecha>») y la persona queda ausente
 * «Compensatorios» en los partes ya cargados de ese día; si el parte todavía no existe, la app la precarga así
 * (decisión del usuario: el sistema no crea partes).
 */

export const NOVEDAD_COMPENSATORIO_PARA_APROBAR = "compensatorio_para_aprobar";
export const NOVEDAD_COMPENSATORIO_RESUELTO = "compensatorio_resuelto";

const ACTIVAS_VACACION = ["pending", "pre_approved", "approved", "delivered"];
const dm = (iso: string) => iso.split("-").reverse().join("/");
const nombre = (u: any) => (u ? [u.firstName, u.lastName].filter(Boolean).join(" ").trim() || u.fullName || u.name || "" : "");

/** Lo que va a decir la revisión: saldo, aviso, bloques, superposición y compañeros. */
export async function revisar(tenantId: Types.ObjectId, userId: string, fechas: string[], opciones: { excluirSolicitudId?: string; ignorarAviso?: boolean } = {}): Promise<RevisionSolicitud> {
  const lista = normalizarFechas(fechas);
  const [config, movs] = await Promise.all([ConfigCompensatorios.getOrCreateDefault(tenantId), movimientosDe(tenantId, userId)]);
  const lotes = lotesConRestante(movs.map(aBase)).filter((l) => (l.estado === "AVAILABLE" || l.estado === "USED") && l.restante > 0);

  const ocupadas: Record<string, string> = {};
  if (lista.length) {
    const desde = new Date(`${lista[0]}T00:00:00Z`);
    const hasta = new Date(`${lista[lista.length - 1]}T23:59:59Z`);
    const vacs: any[] = await Vacation.find({ tenantId, userId: oid(userId), status: { $in: ACTIVAS_VACACION }, startDate: { $lte: hasta }, endDate: { $gte: desde } }).select("startDate endDate").lean();
    for (const f of lista) {
      const d = new Date(`${f}T12:00:00Z`);
      if (vacs.some((v) => new Date(v.startDate) <= d && new Date(v.endDate) >= new Date(`${f}T00:00:00Z`))) ocupadas[f] = "vacaciones";
    }
    const otras: any[] = await SolicitudCompensatorio.find({ tenantId, userId: oid(userId), estado: { $in: ["pending", "approved"] }, fechas: { $in: lista }, ...(opciones.excluirSolicitudId ? { _id: { $ne: oid(opciones.excluirSolicitudId) } } : {}) })
      .select("numero fechas")
      .lean();
    for (const s of otras) for (const f of s.fechas) if (lista.includes(f) && !ocupadas[f]) ocupadas[f] = `otro compensatorio pedido (${s.numero})`;
  }
  const [companieros, pendientes] = await Promise.all([
    companierosConCompensatorio(tenantId, userId, lista),
    SolicitudCompensatorio.find({ tenantId, userId: oid(userId), estado: "pending", ...(opciones.excluirSolicitudId ? { _id: { $ne: oid(opciones.excluirSolicitudId) } } : {}) })
      .select("fechas")
      .lean(),
  ]);
  const reservadas = (pendientes as any[]).flatMap((s) => s.fechas);
  return revisarSolicitud({ fechas: lista, hoy: hoyArgentina(), config, lotes, reservadas, ocupadas, companieros }, { ignorarAviso: opciones.ignorarAviso });
}

/** Compañeros de la misma área (comparten supervisor; si no hay, el proyecto) con compensatorio aprobado ese día. */
async function companierosConCompensatorio(tenantId: Types.ObjectId, userId: string, fechas: string[]): Promise<Record<string, string[]>> {
  if (!fechas.length) return {};
  const cadena = await cadenaDeAprobacion(tenantId, userId);
  const supervisores = new Set(aprobadoresDe(cadena, "supervisor"));
  const proyectos = new Set(cadena.proyectos.map((p) => String(p.projectId)));
  if (!proyectos.size) return {};
  const otras: any[] = await SolicitudCompensatorio.find({ tenantId, estado: "approved", userId: { $ne: oid(userId) }, fechas: { $in: fechas }, "cadena.proyectos.projectId": { $in: [...proyectos].map(oid) } })
    .populate("userId", "firstName lastName fullName name")
    .lean();
  const out: Record<string, string[]> = {};
  for (const s of otras) {
    const susSup = aprobadoresDe(s.cadena, "supervisor");
    const mismaArea = supervisores.size ? susSup.some((x) => supervisores.has(x)) : true;
    if (!mismaArea) continue;
    for (const f of s.fechas) if (fechas.includes(f)) (out[f] ||= []).push(nombre(s.userId));
  }
  return out;
}

const avisarAlNivel = async (s: any, nivel: Nivel | "admin") => {
  const destinatarios = nivel === "admin" ? await adminsDelTenant(oid(s.tenantId)) : aprobadoresDe(s.cadena, nivel);
  if (!destinatarios.length) return;
  const persona: any = await User.findById(s.userId).select("firstName lastName fullName name").lean();
  await notificar({
    tenantId: s.tenantId,
    destinatarios,
    type: NOVEDAD_COMPENSATORIO_PARA_APROBAR,
    title: "Compensatorio para aprobar",
    message: `${nombre(persona)} pidió ${s.cantidadDias} día(s) de compensatorio: ${s.fechas.map(dm).join(", ")} (${s.numero}).`,
    linkUrl: "/compensatorios/solicitudes",
    refId: s._id,
  });
};

export async function crearSolicitud(tenantId: Types.ObjectId, userId: string, datos: { fechas: string[]; comentario?: string }, actorId: string) {
  const rev = await revisar(tenantId, userId, datos.fechas);
  if (rev.errores.length) throw new ErrorCompensatorio(rev.errores.join(" "), 409, "SOLICITUD_INVALIDA");
  const cadena = await cadenaDeAprobacion(tenantId, userId);
  const s = await SolicitudCompensatorio.create({
    tenantId,
    userId: oid(userId),
    fechas: rev.fechas,
    cantidadDias: rev.fechas.length,
    projectId: cadena.proyectos[0]?.projectId ? oid(cadena.proyectos[0].projectId) : null,
    estado: "pending",
    comentario: datos.comentario?.trim() || undefined,
    avisos: rev.avisos.length ? rev.avisos : undefined,
    cadena,
    creadoPor: oid(actorId),
  });
  await avisarAlNivel(s.toObject(), nivelQueFalta(s as any));
  return s.toObject();
}

/** En qué paso está: supervisor, coordinador o admin (lo del coordinador, o sin nadie en la cadena). */
export function pasoDe(s: any): Nivel | "admin" | null {
  if (s.estado !== "pending") return null;
  return nivelQueFalta(s);
}

async function cargar(tenantId: Types.ObjectId, id: string) {
  if (!Types.ObjectId.isValid(id)) throw new ErrorCompensatorio("Solicitud inválida");
  const s: any = await SolicitudCompensatorio.findOne({ _id: oid(id), tenantId }).lean();
  if (!s) throw new ErrorCompensatorio("No existe la solicitud", 404);
  return s;
}

/** Aprueba el paso que le toca a `quien` (supervisor o coordinador) y pasa al siguiente; el último es siempre el admin. */
export async function aprobarEtapa(tenantId: Types.ObjectId, id: string, quien: string) {
  const s = await cargar(tenantId, id);
  const nivel = puedeAprobarEtapa({ status: s.estado, cadena: s.cadena, aprobaciones: s.aprobaciones }, quien);
  if (!nivel) throw new ErrorCompensatorio("Esta solicitud no espera tu aprobación.", 403);
  const proyecto = s.cadena?.proyectos?.find((p: any) => (nivel === "supervisor" ? p.supervisores : p.coordinadores).some((u: any) => String(u) === quien))?.projectId ?? null;
  await SolicitudCompensatorio.updateOne({ _id: s._id }, { $set: { [`aprobaciones.${nivel}`]: { userId: oid(quien), projectId: proyecto, at: new Date() } } });
  const actualizada: any = await SolicitudCompensatorio.findById(s._id).lean();
  const sigue = nivelQueFalta(actualizada);
  await avisarAlNivel(actualizada, sigue);
  return actualizada;
}

/** LA APROBACIÓN FINAL, la del admin: descuenta los días y manda el documento a firmar. */
export async function aprobarComoAdmin(tenantId: Types.ObjectId, id: string, quien: string) {
  const s = await cargar(tenantId, id);
  if (s.estado !== "pending") throw new ErrorCompensatorio("La solicitud ya no está pendiente.", 409);
  await SolicitudCompensatorio.updateOne({ _id: s._id }, { $set: { "aprobaciones.admin": { userId: oid(quien), at: new Date() } } });
  return aplicarAprobacion({ ...s, aprobaciones: { ...(s.aprobaciones || {}), admin: { userId: oid(quien), at: new Date() } } }, quien);
}

const motivoDelParte = async (tenantId: Types.ObjectId): Promise<string> => {
  const tipos: any[] = await RequestConfig.find({ tenantId, isActive: { $ne: false } }).select("name").lean();
  return tipos.find((t) => esMotivoCompensatorio(t.name))?.name || "Compensatorios";
};

/** Descuenta los días (FIFO estricto) y marca a la persona ausente por compensatorio en los partes ya cargados. */
async function aplicarAprobacion(s: any, quien: string) {
  const tid = oid(s.tenantId);
  const uid = String(s.userId);
  // Un parte ya pudo haberlo descontado (ausente «Compensatorios» sin solicitud): lo reemplaza la solicitud.
  const delParte: any[] = await MovimientoCompensatorio.find({ tenantId: tid, userId: oid(uid), tipo: "CONSUMPTION", fechaOrigen: { $in: s.fechas }, novedadId: { $ne: null }, estado: { $ne: "CANCELLED" } }).lean();
  for (const m of delParte) await anularMovimiento(m, `Lo cubre la solicitud ${s.numero}`, quien);

  const hechos: any[] = [];
  try {
    for (const f of s.fechas) hechos.push(await registrarSalida({ tenantId: tid, userId: uid, tipo: "CONSUMPTION", dias: 1, fecha: f, claveOrigen: `sol:${s._id}:${f}`, solicitudId: s._id, projectId: s.projectId, estricto: true, creadoPor: quien, comentario: `Solicitud ${s.numero}` }));
  } catch (e) {
    for (const m of hechos) await anularMovimiento(m, "No se pudo aprobar la solicitud", quien);
    for (const m of delParte) await MovimientoCompensatorio.updateOne({ _id: m._id }, { $set: { estado: "AVAILABLE", anulacion: null } });
    throw e;
  }
  const requiereFirma = (await ConfigCompensatorios.getOrCreateDefault(tid)).requiereFirma !== false;
  await SolicitudCompensatorio.updateOne({ _id: s._id }, { $set: { estado: "approved", approvedBy: oid(quien), approvedAt: new Date(), requiresSignature: requiereFirma, ...(requiereFirma ? { signatureStatus: "pending" } : {}) } });

  // El parte: si ya está cargado ese día, la fila de la persona pasa a ausente «Compensatorios».
  const motivo = await motivoDelParte(tid);
  const partes: any[] = await Request.find({ tenantId: tid, date: { $in: s.fechas }, $or: [{ "attendance.employeeId": oid(uid) }] }).select("_id").lean();
  for (const p of partes) {
    await Request.updateOne({ _id: p._id }, { $set: { "attendance.$[f].status": "absent", "attendance.$[f].absenceReason": motivo } }, { arrayFilters: [{ "f.employeeId": oid(uid) }] });
    await sincronizarNovedad(tid, p._id, { actorId: quien });
  }

  await notificar({
    tenantId: tid,
    destinatarios: [uid],
    type: NOVEDAD_COMPENSATORIO_RESUELTO,
    title: "Compensatorio aprobado",
    message: `Te aprobaron el compensatorio ${s.fechas.map(dm).join(", ")} (${s.numero}).${requiereFirma ? " Te va a llegar por mail el documento para firmar." : ""}`,
    linkUrl: "/compensatorios",
    refId: s._id,
    excepto: quien,
  });
  if (requiereFirma) await prepararDocumento(s._id);
  return SolicitudCompensatorio.findById(s._id).lean();
}

/**
 * Con la firma por Dropbox Sign prendida, al aprobar se genera el documento y va al Outbox. Apagada, o si algo falla,
 * la solicitud queda aprobada igual y espera en «Generar documentos», como las de vacaciones.
 */
async function prepararDocumento(id: unknown) {
  try {
    const registro: any = await SolicitudCompensatorio.findById(id);
    if (!registro || !(await firmaPorDropboxSignActiva(registro.tenantId, "compensatorio"))) return;
    await generarDocumento("compensatorio", registro);
    await alAprobarConFirma("compensatorio", registro);
  } catch (e: any) {
    console.warn(`[COMPENSATORIOS] documento de ${id}: ${e?.message || e}. Queda en «Generar documentos».`);
  }
}

/** «Firmado» a mano (firmó en papel o por fuera). No con el documento ya en Dropbox Sign: ése avanza solo. */
export async function marcarFirmada(tenantId: Types.ObjectId, id: string, quien: string) {
  const s = await cargar(tenantId, id);
  if (s.estado !== "approved" || !s.requiresSignature) throw new ErrorCompensatorio("Sólo se marca firmada una aprobada que requiere firma.", 409);
  if (await yaEnDropboxSign("compensatorio", s)) throw new ErrorCompensatorio("Su documento está en Dropbox Sign: queda firmada sola cuando vuelve.", 409);
  await SolicitudCompensatorio.updateOne({ _id: s._id }, { $set: { signatureStatus: "signed", signedAt: new Date(), signedBy: oid(quien), estadoFirmaId: null } });
  return SolicitudCompensatorio.findById(s._id).lean();
}

export async function rechazar(tenantId: Types.ObjectId, id: string, quien: string, esAdmin: boolean, motivo: string) {
  if (!String(motivo ?? "").trim()) throw new ErrorCompensatorio("El motivo es obligatorio.");
  const s = await cargar(tenantId, id);
  if (s.estado !== "pending") throw new ErrorCompensatorio("La solicitud ya no está pendiente.", 409);
  const nivel = puedeAprobarEtapa({ status: s.estado, cadena: s.cadena, aprobaciones: s.aprobaciones }, quien) ?? (esAdmin ? "admin" : null);
  if (!nivel) throw new ErrorCompensatorio("Esta solicitud no espera tu aprobación.", 403);
  await SolicitudCompensatorio.updateOne({ _id: s._id }, { $set: { estado: "rejected", rechazo: { userId: oid(quien), nivel, motivo: motivo.trim(), at: new Date() } } });
  await notificar({ tenantId, destinatarios: [String(s.userId)], type: NOVEDAD_COMPENSATORIO_RESUELTO, title: "Compensatorio rechazado", message: `Te rechazaron el compensatorio ${s.fechas.map(dm).join(", ")}: ${motivo.trim()}`, linkUrl: "/compensatorios", refId: s._id, excepto: quien });
  return SolicitudCompensatorio.findById(s._id).lean();
}

/** La persona cancela la suya (pendiente, o aprobada hasta N días antes); el admin, cualquiera. Devuelve los días. */
export async function cancelar(tenantId: Types.ObjectId, id: string, quien: string, esAdmin: boolean, motivo?: string) {
  const s = await cargar(tenantId, id);
  if (s.estado !== "pending" && s.estado !== "approved") throw new ErrorCompensatorio("La solicitud ya está cerrada.", 409);
  const esSuya = String(s.userId) === quien;
  if (!esAdmin && !esSuya) throw new ErrorCompensatorio("Sólo quien la pidió o el admin la cancelan.", 403);
  if (!esAdmin && s.estado === "approved") {
    const config = await ConfigCompensatorios.getOrCreateDefault(tenantId);
    if (!puedeCancelarLaPersona(s.fechas, hoyArgentina(), config.cancelacionHastaDiasAntes)) throw new ErrorCompensatorio(`Una aprobada se cancela hasta ${Math.max(1, config.cancelacionHastaDiasAntes)} día(s) antes; ahora sólo la puede cancelar el admin.`, 409);
  }
  const consumos: any[] = await MovimientoCompensatorio.find({ tenantId, solicitudId: s._id, estado: { $ne: "CANCELLED" } }).lean();
  for (const m of consumos) await anularMovimiento(m, `Se canceló la solicitud ${s.numero}`, quien);
  await SolicitudCompensatorio.updateOne({ _id: s._id }, { $set: { estado: "cancelled", cancelacion: { userId: oid(quien), at: new Date(), motivo: motivo?.trim() || undefined } } });
  if (!esSuya) await notificar({ tenantId, destinatarios: [String(s.userId)], type: NOVEDAD_COMPENSATORIO_RESUELTO, title: "Compensatorio cancelado", message: `Se canceló tu compensatorio ${s.fechas.map(dm).join(", ")}${motivo ? `: ${motivo}` : ""}.`, linkUrl: "/compensatorios", refId: s._id });
  return SolicitudCompensatorio.findById(s._id).lean();
}

/** Para la bandeja: lo que espera a `quien` (supervisor/coordinador) y, al admin, todo lo pendiente. */
export async function listarSolicitudes(tenantId: Types.ObjectId, filtro: { quien: string; esAdmin: boolean; estado?: string; userId?: string; soloMias?: boolean }) {
  const q: any = { tenantId };
  if (filtro.estado) q.estado = filtro.estado;
  if (filtro.soloMias) q.userId = oid(filtro.quien);
  else if (filtro.userId) q.userId = oid(filtro.userId);
  else if (!filtro.esAdmin) q.$or = [{ "cadena.proyectos.supervisores": oid(filtro.quien) }, { "cadena.proyectos.coordinadores": oid(filtro.quien) }];
  const lista: any[] = await SolicitudCompensatorio.find(q).sort({ createdAt: -1 }).limit(1000).populate("userId", "firstName lastName fullName name").populate("projectId", "name").lean();
  return lista.map((s) => {
    const paso = pasoDe(s);
    const puedo = filtro.esAdmin ? paso !== null : !!puedeAprobarEtapa({ status: s.estado, cadena: s.cadena, aprobaciones: s.aprobaciones }, filtro.quien);
    return { ...s, persona: nombre(s.userId), userId: String(s.userId?._id ?? s.userId), proyecto: s.projectId?.name ?? "", paso, puedoResolver: puedo };
  });
}

/** Los que tienen compensatorio aprobado ese día en el proyecto: la app los precarga ausentes al cargar el parte. */
export async function aprobadosDelDia(tenantId: Types.ObjectId, fecha: string, projectId?: string | null): Promise<string[]> {
  const q: any = { tenantId, estado: "approved", fechas: fecha };
  if (projectId && Types.ObjectId.isValid(projectId)) q["cadena.proyectos.projectId"] = oid(projectId);
  const lista: any[] = await SolicitudCompensatorio.find(q).select("userId").lean();
  return [...new Set(lista.map((s) => String(s.userId)))];
}
