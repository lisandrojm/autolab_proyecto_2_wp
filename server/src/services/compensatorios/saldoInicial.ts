import { Types } from "mongoose";
import { MovimientoCompensatorio } from "../../models/MovimientoCompensatorio.js";
import { oid } from "./banco.js";
import { saldarDeudas } from "./ledger.js";

/**
 * SALDO INICIAL DE UNA PLANILLA (18/12/2026, decisión del usuario): la planilla vale para los feriados hasta su
 * último día contado y los partes suman recién desde el siguiente. Antes se contaban dos veces: adentro del saldo
 * arrastrado y otra vez por el parte. El día va en `cubreFeriadosHasta`, en el movimiento que trajo el saldo, y no en
 * la configuración, porque sólo vale para quien estaba en la planilla. Los francos trabajados no los toca.
 */

/** De estas personas, las que ya tienen ese feriado adentro del saldo de la planilla. */
export async function cubiertosPorSaldoInicial(tenantId: Types.ObjectId, userIds: string[], fecha: string): Promise<Set<string>> {
  if (!userIds.length) return new Set();
  const ids = await MovimientoCompensatorio.distinct("userId", { tenantId, userId: { $in: userIds.map(oid) }, cubreFeriadosHasta: { $gte: fecha }, estado: { $ne: "CANCELLED" } });
  return new Set(ids.map(String));
}

/**
 * Anula los feriados de los partes que la planilla ya contaba. Si alguno ya se había usado, lo tomado pasa a salir
 * de los otros días de la persona (el saldo inicial) en lugar de quedar colgado de un día anulado. Devuelve los que
 * anula (o anularía, en seco).
 */
export async function absorberFeriadosDelSaldoInicial(tenantId: Types.ObjectId, userId: Types.ObjectId | string, hasta: string, opciones: { enSeco: boolean; motivo: string }): Promise<any[]> {
  const uid = oid(userId);
  const lotes: any[] = await MovimientoCompensatorio.find({ tenantId, userId: uid, claveOrigen: /^nov:.*:gen$/, feriado: { $ne: null }, fechaOrigen: { $lte: hasta }, estado: { $in: ["AVAILABLE", "USED", "PENDING_VALIDATION"] } })
    .sort({ fechaOrigen: 1 })
    .lean();
  if (opciones.enSeco || !lotes.length) return lotes;
  const anulados = new Set(lotes.map((l) => String(l._id)));
  const salidas: any[] = await MovimientoCompensatorio.find({ tenantId, userId: uid, estado: { $ne: "CANCELLED" }, cantidad: { $lt: 0 }, "asignaciones.movimientoId": { $in: lotes.map((l) => l._id) } }).lean();
  for (const s of salidas) {
    const quedan = s.asignaciones.filter((a: any) => !anulados.has(String(a.movimientoId)));
    const liberado = s.asignaciones.filter((a: any) => anulados.has(String(a.movimientoId))).reduce((t: number, a: any) => t + a.cantidad, 0);
    await MovimientoCompensatorio.updateOne({ _id: s._id }, { $set: { asignaciones: quedan, sinCubrir: (s.sinCubrir ?? 0) + liberado } });
  }
  await MovimientoCompensatorio.updateMany({ _id: { $in: lotes.map((l) => l._id) } }, { $set: { estado: "CANCELLED", anulacion: { por: null, at: new Date(), motivo: opciones.motivo }, aRevisar: null } });
  await saldarDeudas(tenantId, uid);
  return lotes;
}
