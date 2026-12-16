import { Types } from "mongoose";
import { Request } from "../../models/Request.js";
import { Holiday } from "../../models/Holiday.js";
import { Project } from "../../models/Project.js";
import { User } from "../../models/User.js";
import UserProject from "../../models/UserProject.js";
import { Contrato } from "../../models/Contrato.js";
import { MovimientoCompensatorio } from "../../models/MovimientoCompensatorio.js";
import { ConfigCompensatorios } from "../../models/ConfigCompensatorios.js";
import { SolicitudCompensatorio } from "../../models/SolicitudCompensatorio.js";
import { sumarDias, vencimientoDe } from "../../compartido/compensatorios/reglas.js";
import { francoPorContrato, personasDelParte, queGenera, rotacionDe, semanaDe, type ContratoDelDia, type FeriadoDelDia, type Generacion } from "../../compartido/compensatorios/generacion.js";
import { esContratoAnulado, fechaISO } from "../../utils/contratoVigencia.js";
import { oid } from "./banco.js";
import { anularMovimiento, registrarSalida, saldarDeudas } from "./ledger.js";

/**
 * BANCO DE COMPENSATORIOS (15/12/2026): el parte (novedad) → el banco. Se llama al crear, editar y borrar una
 * novedad, y desde «Reprocesar partes» (feriados cargados después, o partes viejos). Es IDEMPOTENTE: compara lo que
 * el parte dice hoy con los movimientos que ya generó (por `claveOrigen`) y sólo cambia la diferencia.
 *
 *   · Generado («nov:<parte>:<persona>:gen»): nace POR VALIDAR. Si el parte deja de decir que trabajó, se anula
 *     (si ya se usó, queda marcado para revisar). Si vuelve a decirlo, se reactiva por validar.
 *   · Tomado según el parte («nov:<parte>:<persona>:consumo»): descuenta aunque no haya solicitud (decisión del
 *     usuario). Si el día ya lo cubre una solicitud aprobada, no se descuenta dos veces.
 *   · Una solicitud aprobada para ese día y el parte lo marca TRABAJANDO: se revierte el consumo de ese día.
 */

export interface AccionNovedad {
  accion: "generar" | "reactivar" | "actualizar" | "anular_generado" | "descontar" | "anular_descuento" | "revertir_solicitud";
  userId: string;
  detalle: string;
}

const str = (v: unknown) => (v == null ? "" : String(v));

export async function feriadoDelDia(tenantId: Types.ObjectId, fecha: string): Promise<FeriadoDelDia | null> {
  const filas: any[] = await Holiday.find({ tenantId, date: { $gte: new Date(`${fecha}T00:00:00Z`), $lte: new Date(`${fecha}T23:59:59Z`) } })
    .select("name type date")
    .lean();
  const h = filas.find((f) => new Date(f.date).toISOString().slice(0, 10) === fecha) ?? filas[0];
  return h ? { nombre: h.name, tipo: h.type || "Nacional" } : null;
}

/**
 * Los tipos de contrato marcados «Es franco trabajado» (16/12/2026): por id y, para contratos sin `contrato_id`,
 * por nombre. Un contrato de esos dice que ese día la persona trabaja un franco.
 */
async function tiposDeFranco(): Promise<{ ids: Set<string>; nombres: Set<string> }> {
  const tipos: any[] = await Contrato.find({ "data.esFrancoTrabajado": true }).select("_id name").lean();
  return { ids: new Set(tipos.map((x) => str(x._id))), nombres: new Set(tipos.map((x) => str(x.name).trim().toLowerCase())) };
}
const esDeFranco = (c: any, tipos: { ids: Set<string>; nombres: Set<string> }) => tipos.ids.has(str(c.contrato_id)) || (!c.contrato_id && tipos.nombres.has(str(c.nombre_contrato).trim().toLowerCase()));

const CAMPOS_CONTRATO =
  "userId contracts.fecha_alta_contrato contracts.fecha_baja_contrato contracts.dias_semana contracts.dias_por_semana contracts.dias_rotativos contracts.fechas_trabajadas contracts.estadoContrato contracts.anulado contracts.anuladoEl contracts.contrato_id contracts.nombre_contrato";

/** Los contratos (no anulados) de cada persona en el proyecto, como los quiere `esFranco`, con sus fechas. */
async function contratosDePersonas(projectId: Types.ObjectId | null, userIds: string[]): Promise<Map<string, (ContratoDelDia & { alta: string; baja: string })[]>> {
  const porPersona = new Map<string, (ContratoDelDia & { alta: string; baja: string })[]>();
  if (!projectId || !userIds.length) return porPersona;
  const [ups, tipos] = await Promise.all([UserProject.find({ projectId, userId: { $in: userIds.map(oid) } }).select(CAMPOS_CONTRATO).lean() as Promise<any[]>, tiposDeFranco()]);
  for (const up of ups) {
    const lista = porPersona.get(str(up.userId)) ?? [];
    for (const c of (up.contracts || []) as any[]) {
      if (esContratoAnulado(c)) continue;
      const alta = fechaISO(c.fecha_alta_contrato);
      if (!alta) continue;
      lista.push({ alta, baja: fechaISO(c.fecha_baja_contrato) || "", diasSemana: (c.dias_semana || []).map(Number), diasPorSemana: c.dias_por_semana ?? null, rotativo: !!c.dias_rotativos, fechasTrabajadas: c.fechas_trabajadas || [], esFrancoTrabajado: esDeFranco(c, tipos) });
    }
    porPersona.set(str(up.userId), lista);
  }
  return porPersona;
}

const cubre = (c: { alta: string; baja: string }, fecha: string) => c.alta <= fecha && (!c.baja || c.baja >= fecha);

/** Los contratos de cada persona en el proyecto que cubren la fecha (no anulados), como los quiere `esFranco`. */
async function contratosDelDia(projectId: Types.ObjectId | null, userIds: string[], fecha: string): Promise<Map<string, ContratoDelDia[]>> {
  const todos = await contratosDePersonas(projectId, userIds);
  return new Map([...todos].map(([u, cs]) => [u, cs.filter((c) => cubre(c, fecha))]));
}

/**
 * ROTATIVOS: las fechas de la semana (lunes a domingo) de `fecha` en que cada persona figura trabajando en algún parte
 * del proyecto, sin los días de enroque / cambio de turno. Sólo para quienes tienen una rotación calculable.
 */
async function diasTrabajadosEnLaSemana(tenantId: Types.ObjectId, projectId: Types.ObjectId | null, fecha: string, userIds: string[]): Promise<Map<string, string[]>> {
  const porPersona = new Map<string, string[]>();
  if (!projectId || !userIds.length) return porPersona;
  const [lunes, domingo] = semanaDe(fecha);
  const partes: any[] = await Request.find({ tenantId, projectId, date: { $gte: lunes, $lte: domingo } }).select("date attendance.employeeId attendance.status attendance.absenceReason attendance.replacementId").lean();
  const quienes = new Set(userIds);
  // Los días con contrato de franco ya son franco por el contrato: no cuentan para el tope de la semana.
  const contratos = await contratosDePersonas(projectId, [...quienes]);
  const conContratoDeFranco = (userId: string, dia: string) => francoPorContrato(dia, (contratos.get(userId) ?? []).filter((c) => cubre(c, dia)));
  for (const p of partes) {
    for (const [userId, { enroque }] of personasDelParte(p.attendance).trabajaron) {
      const dia = str(p.date).slice(0, 10);
      if (!quienes.has(userId) || enroque || conContratoDeFranco(userId, dia)) continue;
      porPersona.set(userId, [...(porPersona.get(userId) ?? []), dia]);
    }
  }
  return porPersona;
}

/**
 * Un parte cambia el franco de los OTROS días de esa semana de un rotativo (el sexto día depende de los otros cinco):
 * al guardar o borrar uno se vuelven a revisar los demás partes del proyecto de esa semana. Sólo si el proyecto
 * tiene algún contrato rotativo y la configuración genera por franco.
 */
export async function resincronizarSemana(tenantId: Types.ObjectId, projectId: unknown, fecha: string, salvoId: unknown, actorId?: string | null): Promise<number> {
  if (!projectId || !fecha) return 0;
  const config = await ConfigCompensatorios.getOrCreateDefault(tenantId);
  if (!config.generaPorFranco) return 0;
  if (!(await UserProject.exists({ projectId: oid(str(projectId)), "contracts.dias_rotativos": true }))) return 0;
  const [lunes, domingo] = semanaDe(fecha);
  const partes: any[] = await Request.find({ tenantId, projectId: oid(str(projectId)), date: { $gte: lunes, $lte: domingo }, _id: { $ne: oid(str(salvoId)) } }).select("_id").lean();
  for (const p of partes) await sincronizarNovedad(tenantId, p._id, { actorId });
  return partes.length;
}

/** Quien carga el parte (supervisor de esa gente) y el coordinador del proyecto: los que validan lo generado. */
async function validadoresDe(tenantId: Types.ObjectId, nov: any): Promise<Types.ObjectId[]> {
  const ids = new Set<string>([str(nov.userId)].filter(Boolean));
  if (nov.projectId) {
    const p: any = await Project.findById(nov.projectId).select("metadata.responsableId").lean();
    const idFrame = Number(p?.metadata?.responsableId);
    if (Number.isFinite(idFrame) && idFrame > 0) {
      const u: any = await User.findOne({ tenantId, "metadata.id": idFrame }).select("_id").lean();
      if (u) ids.add(str(u._id));
    }
  }
  return [...ids].map(oid);
}

export async function sincronizarNovedad(tenantId: Types.ObjectId | string, novedadId: Types.ObjectId | string, opciones: { enSeco?: boolean; actorId?: string | null } = {}): Promise<AccionNovedad[]> {
  const tid = oid(tenantId);
  const nid = oid(novedadId);
  const acciones: AccionNovedad[] = [];
  const enSeco = !!opciones.enSeco;
  const [nov, existentes] = await Promise.all([Request.findOne({ _id: nid, tenantId: tid }).lean() as Promise<any>, MovimientoCompensatorio.find({ tenantId: tid, novedadId: nid }).lean() as Promise<any[]>]);

  const genExistente = new Map(existentes.filter((m) => str(m.claveOrigen).endsWith(":gen")).map((m) => [str(m.userId), m]));
  const consumoExistente = new Map(existentes.filter((m) => str(m.claveOrigen).endsWith(":consumo")).map((m) => [str(m.userId), m]));

  // El parte se borró: se anula todo lo que había generado.
  if (!nov) {
    for (const [userId, m] of genExistente) if (m.estado !== "CANCELLED") {
      acciones.push({ accion: "anular_generado", userId, detalle: "Se borró el parte" });
      if (!enSeco) await anularMovimiento(m, "Se borró el parte", opciones.actorId);
    }
    for (const [userId, m] of consumoExistente) if (m.estado !== "CANCELLED") {
      acciones.push({ accion: "anular_descuento", userId, detalle: "Se borró el parte" });
      if (!enSeco) await anularMovimiento(m, "Se borró el parte", opciones.actorId);
    }
    return acciones;
  }

  const fecha = str(nov.date).slice(0, 10);
  const numero = nov.reportNumber || "parte";
  const config = await ConfigCompensatorios.getOrCreateDefault(tid);
  const { trabajaron, tomaron } = personasDelParte(nov.attendance);
  const feriado = await feriadoDelDia(tid, fecha);
  const contratos = config.generaPorFranco ? await contratosDelDia(nov.projectId ?? null, [...trabajaron.keys()], fecha) : new Map<string, ContratoDelDia[]>();

  // Rotativos (15/12/2026): qué días de la semana figura trabajando en los partes del proyecto (sin enroques).
  const trabajadosEnLaSemana = await diasTrabajadosEnLaSemana(tid, nov.projectId ?? null, fecha, [...contratos].filter(([, cs]) => rotacionDe(cs)).map(([u]) => u));

  // ── lo generado ──
  const deseado = new Map<string, Generacion>();
  for (const [userId, { enroque }] of trabajaron) {
    const g = queGenera(fecha, feriado, contratos.get(userId) ?? [], enroque, config, trabajadosEnLaSemana.get(userId) ?? []);
    if (g) deseado.set(userId, g);
  }
  const validadores = deseado.size ? await validadoresDe(tid, nov) : [];
  const filaDe = (userId: string) => (nov.attendance || []).find((f: any) => str(f.employeeId) === userId || str(f.replacementId) === userId);

  for (const [userId, g] of deseado) {
    const m = genExistente.get(userId);
    const datos = { tipo: g.tipo, cantidad: g.cantidad, feriado: g.feriado, fechaOrigen: fecha, vencimiento: vencimientoDe(fecha, config.vencimiento), projectId: nov.projectId ?? null, validadores };
    if (!m) {
      acciones.push({ accion: "generar", userId, detalle: `${g.feriado ? g.feriado.nombre : "Franco"} trabajado (${numero})` });
      if (!enSeco)
        await MovimientoCompensatorio.updateOne(
          { tenantId: tid, claveOrigen: `nov:${nid}:${userId}:gen` },
          { $setOnInsert: { ...datos, tenantId: tid, userId: oid(userId), estado: "PENDING_VALIDATION", novedadId: nid, attendanceId: filaDe(userId)?._id ?? null, creadoPor: opciones.actorId ? oid(opciones.actorId) : null } },
          { upsert: true },
        );
    } else if (m.estado === "CANCELLED") {
      acciones.push({ accion: "reactivar", userId, detalle: `El parte ${numero} vuelve a decir que trabajó` });
      if (!enSeco) await MovimientoCompensatorio.updateOne({ _id: m._id }, { $set: { ...datos, estado: "PENDING_VALIDATION", anulacion: null, aRevisar: null, validadoPor: null, validadoEn: null } });
    } else if (m.estado === "PENDING_VALIDATION" && (m.tipo !== g.tipo || m.cantidad !== g.cantidad)) {
      acciones.push({ accion: "actualizar", userId, detalle: `Cambió el motivo (${numero})` });
      if (!enSeco) await MovimientoCompensatorio.updateOne({ _id: m._id }, { $set: datos });
    } else if (m.aRevisar) {
      if (!enSeco) await MovimientoCompensatorio.updateOne({ _id: m._id }, { $set: { aRevisar: null } });
    }
  }
  for (const [userId, m] of genExistente) {
    if (deseado.has(userId) || m.estado === "CANCELLED") continue;
    acciones.push({ accion: "anular_generado", userId, detalle: `El parte ${numero} ya no dice que trabajó ese día` });
    if (!enSeco) await anularMovimiento(m, `El parte ${numero} ya no dice que trabajó ese día`, opciones.actorId);
  }

  // ── lo tomado ──
  const conSolicitud = new Map<string, any[]>();
  const involucrados = [...new Set([...tomaron, ...trabajaron.keys()])];
  if (involucrados.length) {
    const deSolicitud: any[] = await MovimientoCompensatorio.find({ tenantId: tid, userId: { $in: involucrados.map(oid) }, tipo: "CONSUMPTION", fechaOrigen: fecha, solicitudId: { $ne: null }, estado: { $ne: "CANCELLED" } }).lean();
    for (const m of deSolicitud) conSolicitud.set(str(m.userId), [...(conSolicitud.get(str(m.userId)) ?? []), m]);
  }
  for (const userId of tomaron) {
    if (conSolicitud.has(userId)) continue; // ya lo descontó la solicitud aprobada
    const m = consumoExistente.get(userId);
    if (m && m.estado !== "CANCELLED") continue;
    acciones.push({ accion: "descontar", userId, detalle: `Ausente por compensatorio en el parte ${numero}` });
    if (!enSeco)
      await registrarSalida({ tenantId: tid, userId, tipo: "CONSUMPTION", dias: 1, fecha, claveOrigen: `nov:${nid}:${userId}:consumo`, novedadId: nid, attendanceId: filaDe(userId)?._id, projectId: nov.projectId, creadoPor: opciones.actorId, comentario: `Parte ${numero}` });
  }
  for (const [userId, m] of consumoExistente) {
    if (m.estado === "CANCELLED") continue;
    if (tomaron.has(userId) && !conSolicitud.has(userId)) continue;
    const motivo = conSolicitud.has(userId) ? "Lo cubre una solicitud aprobada" : `El parte ${numero} ya no lo marca ausente por compensatorio`;
    acciones.push({ accion: "anular_descuento", userId, detalle: motivo });
    if (!enSeco) await anularMovimiento(m, motivo, opciones.actorId);
  }

  // ── una solicitud aprobada y el parte dice que trabajó: se revierte ese día ──
  for (const userId of trabajaron.keys()) {
    for (const m of conSolicitud.get(userId) ?? []) {
      acciones.push({ accion: "revertir_solicitud", userId, detalle: `El parte ${numero} lo marca trabajando el ${fecha.split("-").reverse().join("/")}` });
      if (enSeco) continue;
      await anularMovimiento(m, `El parte ${numero} lo marca trabajando ese día`, opciones.actorId);
      await SolicitudCompensatorio.updateOne({ _id: m.solicitudId }, { $addToSet: { avisos: `El ${fecha.split("-").reverse().join("/")} figura trabajando en el parte ${numero}: ese día se devolvió al banco.` } });
    }
  }

  if (!enSeco) for (const userId of deseado.keys()) await saldarDeudas(tid, userId);
  return acciones;
}

/**
 * Para los handlers de Novedades: nunca hace fallar el parte. Después revisa los otros partes de la semana (rotativos).
 * `parte`: fecha y proyecto del parte, para cuando se borró y ya no se puede leer.
 */
export function sincronizarNovedadSinFallar(tenantId: unknown, novedadId: unknown, actorId?: string | null, parte?: { date?: unknown; projectId?: unknown } | null): void {
  if (!tenantId || !novedadId) return;
  const tid = oid(str(tenantId));
  sincronizarNovedad(tid, novedadId as any, { actorId })
    .then(async () => {
      const p: any = parte ?? (await Request.findOne({ _id: oid(str(novedadId)), tenantId: tid }).select("date projectId").lean());
      await resincronizarSemana(tid, p?.projectId, str(p?.date).slice(0, 10), novedadId, actorId);
    })
    .catch((e) => console.error("[COMPENSATORIOS] sincronizar novedad", String(novedadId), e));
}

/**
 * UN CONTRATO DE FRANCO QUE LLEGA DESPUÉS DEL PARTE (16/12/2026). Lo normal es que el contrato «Servicios Franco»
 * se apruebe al día siguiente de cargado el parte: al aprobarlo (o anularlo) se vuelven a revisar los partes del
 * proyecto en sus días, para que el compensatorio aparezca (o se anule) sin tener que reprocesar a mano. Sólo con
 * tipos «Es franco trabajado» y hasta 62 días. Nunca hace fallar a quien lo llama.
 */
export function resincronizarPorContratoSinFallar(tenantId: unknown, projectId: unknown, contrato: any, actorId?: string | null): void {
  if (!tenantId || !projectId || !contrato) return;
  const tid = oid(str(tenantId));
  (async () => {
    const tipos = await tiposDeFranco();
    if (!esDeFranco(contrato, tipos)) return;
    const alta = fechaISO(contrato.fecha_alta_contrato);
    if (!alta) return;
    const baja = fechaISO(contrato.fecha_baja_contrato) || alta;
    const hasta = baja < sumarDias(alta, 62) ? baja : sumarDias(alta, 62);
    const partes: any[] = await Request.find({ tenantId: tid, projectId: oid(str(projectId)), date: { $gte: alta, $lte: `${hasta}￿` } }).select("_id date projectId").lean();
    for (const p of partes) sincronizarNovedadSinFallar(tid, p._id, actorId, { date: p.date, projectId: p.projectId });
  })().catch((e) => console.error("[COMPENSATORIOS] resincronizar por contrato de franco", e));
}
