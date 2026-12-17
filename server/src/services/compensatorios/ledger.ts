import { Types } from "mongoose";
import { MovimientoCompensatorio } from "../../models/MovimientoCompensatorio.js";
import { asignarFIFO, esLote, esSalidaActiva, lotesConRestante, type MovimientoBase, type TipoMovimiento } from "../../compartido/compensatorios/reglas.js";
import { aBase, ErrorCompensatorio, movimientosDe, oid } from "./banco.js";

/**
 * BANCO DE COMPENSATORIOS (15/12/2026): las escrituras del ledger. Todo lo que mueve días pasa por acá:
 *   · `registrarSalida` (consumo o ajuste −): elige los lotes FIFO y deja lo que no alcanzó como `sinCubrir`.
 *   · `anularMovimiento`: un lote ya usado no se anula; una salida anulada devuelve sus días.
 *   · `recalcularLotes` / `saldarDeudas`: mantienen el estado USED/AVAILABLE de cada lote y, cuando aparece saldo
 *     (un lote validado, una salida anulada), cubren lo que había quedado sin cubrir.
 */

const usables = (base: MovimientoBase[]) => lotesConRestante(base).filter((l) => (l.estado === "AVAILABLE" || l.estado === "USED") && l.restante > 0);

/** Lote consumido entero → USED; con algo restante → AVAILABLE. */
export async function recalcularLotes(tenantId: Types.ObjectId | string, userId: Types.ObjectId | string): Promise<void> {
  const base = (await movimientosDe(tenantId, userId)).map(aBase);
  const ops: any[] = [];
  for (const l of lotesConRestante(base)) {
    if (l.estado === "AVAILABLE" && l.restante <= 0) ops.push({ updateOne: { filter: { _id: oid(l._id) }, update: { $set: { estado: "USED" } } } });
    if (l.estado === "USED" && l.restante > 0) ops.push({ updateOne: { filter: { _id: oid(l._id) }, update: { $set: { estado: "AVAILABLE" } } } });
  }
  if (ops.length) await MovimientoCompensatorio.bulkWrite(ops);
}

/** Cubre, con los lotes disponibles, lo que las salidas dejaron sin cubrir (de la más vieja a la más nueva). */
export async function saldarDeudas(tenantId: Types.ObjectId | string, userId: Types.ObjectId | string): Promise<void> {
  const base = (await movimientosDe(tenantId, userId)).map(aBase);
  const deudas = base.filter((m) => esSalidaActiva(m) && (m.sinCubrir ?? 0) > 0 && m.tipo !== "EXPIRATION").sort((a, b) => a.fechaOrigen.localeCompare(b.fechaOrigen));
  for (const d of deudas) {
    const { asignaciones, sinCubrir } = asignarFIFO(usables(base), d.sinCubrir!, d.fechaOrigen);
    if (!asignaciones.length) continue;
    d.asignaciones = [...(d.asignaciones || []), ...asignaciones];
    d.sinCubrir = sinCubrir;
    await MovimientoCompensatorio.updateOne({ _id: oid(d._id) }, { $set: { asignaciones: d.asignaciones.map((a) => ({ movimientoId: oid(a.movimientoId), cantidad: a.cantidad })), sinCubrir } });
  }
  await recalcularLotes(tenantId, userId);
}

export interface SalidaNueva {
  tenantId: Types.ObjectId | string;
  userId: Types.ObjectId | string;
  tipo: Extract<TipoMovimiento, "CONSUMPTION" | "MANUAL_ADJUSTMENT">;
  /** Días que salen, en positivo. */
  dias: number;
  fecha: string;
  claveOrigen?: string | null;
  novedadId?: Types.ObjectId | string | null;
  attendanceId?: Types.ObjectId | string | null;
  solicitudId?: Types.ObjectId | string | null;
  projectId?: Types.ObjectId | string | null;
  /** Una solicitud exige saldo usable ese día (semana siguiente, no vencido); el parte descuenta igual. */
  estricto?: boolean;
  creadoPor?: Types.ObjectId | string | null;
  comentario?: string;
}

const oidONull = (v: unknown) => (v && Types.ObjectId.isValid(String(v)) ? oid(v) : null);

export async function registrarSalida(s: SalidaNueva): Promise<any> {
  const tid = oid(s.tenantId);
  const uid = oid(s.userId);
  const existente: any = s.claveOrigen ? await MovimientoCompensatorio.findOne({ tenantId: tid, claveOrigen: s.claveOrigen }).lean() : null;
  if (existente && existente.estado !== "CANCELLED") return existente;

  const base = (await movimientosDe(tid, uid)).map(aBase).filter((m) => !existente || m._id !== String(existente._id));
  const { asignaciones, sinCubrir } = asignarFIFO(usables(base), s.dias, s.fecha, { estricto: s.estricto });
  if (s.estricto && sinCubrir > 0) throw new ErrorCompensatorio(`No hay saldo para el ${s.fecha.split("-").reverse().join("/")}: faltan ${sinCubrir} día(s) que ya se puedan usar.`, 409, "SALDO_INSUFICIENTE");

  const datos = {
    tenantId: tid,
    userId: uid,
    tipo: s.tipo,
    cantidad: -Math.abs(s.dias),
    fechaOrigen: s.fecha,
    vencimiento: null,
    estado: "AVAILABLE",
    claveOrigen: s.claveOrigen ?? null,
    novedadId: oidONull(s.novedadId),
    attendanceId: oidONull(s.attendanceId),
    solicitudId: oidONull(s.solicitudId),
    projectId: oidONull(s.projectId),
    asignaciones: asignaciones.map((a) => ({ movimientoId: oid(a.movimientoId), cantidad: a.cantidad })),
    sinCubrir,
    creadoPor: oidONull(s.creadoPor),
    comentario: s.comentario,
    anulacion: null,
  };
  const mov = existente ? await MovimientoCompensatorio.findByIdAndUpdate(existente._id, { $set: datos }, { new: true }).lean() : (await MovimientoCompensatorio.create(datos)).toObject();
  await recalcularLotes(tid, uid);
  return mov;
}

/**
 * Anula un movimiento. Un lote que ya se usó (alguna salida activa sale de él) no se anula: se marca para revisar
 * y se devuelve `false`. Una salida anulada devuelve sus días y puede cubrir deudas de otras.
 */
export async function anularMovimiento(mov: any, motivo: string, por?: Types.ObjectId | string | null): Promise<boolean> {
  if (!mov || mov.estado === "CANCELLED") return true;
  const tid = mov.tenantId;
  const uid = mov.userId;
  if (esLote(mov)) {
    const usadoPor = await MovimientoCompensatorio.exists({ tenantId: tid, userId: uid, estado: { $ne: "CANCELLED" }, cantidad: { $lt: 0 }, "asignaciones.movimientoId": mov._id });
    if (usadoPor) {
      await MovimientoCompensatorio.updateOne({ _id: mov._id }, { $set: { aRevisar: `${motivo} — no se anuló porque el día ya se usó.` } });
      return false;
    }
  }
  await MovimientoCompensatorio.updateOne({ _id: mov._id }, { $set: { estado: "CANCELLED", anulacion: { por: oidONull(por), at: new Date(), motivo }, aRevisar: null } });
  if (!esLote(mov)) await saldarDeudas(tid, uid);
  return true;
}
