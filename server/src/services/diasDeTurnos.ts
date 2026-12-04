import { Types } from "mongoose";
import { Shift } from "../models/Shift.js";
import { Info } from "../models/Info.js";
import { cambiosDeDias, sedesConDias, type SedeConDias } from "../compartido/diasDesdeSedes.js";

/**
 * ESCRIBIR EN LOS TURNOS LOS DÍAS QUE SALEN DE SUS SEDES (04/12/2026).
 *
 * La regla está en `compartido/diasDesdeSedes.ts`: `Shift.days` es la unión de los días en que abren las
 * sedes donde vale el turno, y cada fila de `horariosPorSede` lleva los días de su sede. Esto es lo que
 * lo escribe en la base:
 *
 *   - `diasSegunSedes(turno)`: lo que va a guardar POST/PATCH /shifts, en lugar de lo que mande el body.
 *   - `recalcularDiasDeTurnos()`: después de crear, editar o borrar una sede (POST/PATCH/DELETE /info/sede),
 *     para TODOS los turnos de todos los tenants (las sedes son un catálogo global). Toca sólo los que cambian.
 *
 * Nada de esto mira los proyectos: los días por proyecto (divisor de turnos) son un override aparte.
 */

/** El catálogo global de sedes (Info «sede»), reducido a id y días. */
export async function catalogoDeSedesConDias(): Promise<SedeConDias[]> {
  const infos = await Info.find({ type: "sede" }).select("data.id data.dias").lean();
  return sedesConDias(infos);
}

/**
 * `days` y `horariosPorSede` que corresponden a `turno` según sus sedes. Para guardar un turno: se le pasa lo
 * que trae el body (sedes y filas por sede) y se escribe esto en lugar de los días que haya mandado.
 */
export async function diasSegunSedes(
  turno: { sedeIds?: unknown; horariosPorSede?: { sedeId?: unknown; startTime?: string; endTime?: string; dias?: unknown }[] | null },
  catalogo?: SedeConDias[],
): Promise<{ days: number[]; horariosPorSede: FilaDerivada[] }> {
  const sedes = catalogo ?? (await catalogoDeSedesConDias());
  // Filas como objetos planos (pueden venir como subdocumentos de Mongoose). Con `days` vacío siempre difiere.
  const filas = (Array.isArray(turno.horariosPorSede) ? turno.horariosPorSede : []).map((h: any) => ({ sedeId: h?.sedeId, startTime: String(h?.startTime || ""), endTime: String(h?.endTime || "") }));
  const sedeIds = Array.isArray(turno.sedeIds) ? [...turno.sedeIds] : [];
  return cambiosDeDias({ sedeIds, horariosPorSede: filas, days: [] }, sedes)!;
}

/**
 * Vuelve a derivar los días de todos los turnos (o los de un tenant) y escribe sólo los que cambian.
 * Devuelve cuántos tocó. Con `dry` no escribe. Nunca tira: un error acá no tiene que frenar el ABM de sedes.
 */
type FilaDerivada = { sedeId: number; startTime: string; endTime: string; dias?: number[] };
export type TurnoRecalculado = { _id: string; name: string; days: number[]; horariosPorSede: FilaDerivada[] };

export async function recalcularDiasDeTurnos(opciones: { tenantId?: Types.ObjectId | string; dry?: boolean } = {}): Promise<{ revisados: number; cambiados: TurnoRecalculado[] }> {
  const catalogo = await catalogoDeSedesConDias();
  const filtro: Record<string, unknown> = opciones.tenantId ? { tenantId: opciones.tenantId } : {};
  const turnos: any[] = await Shift.find(filtro).select("name sedeIds days horariosPorSede").lean();
  const cambiados: TurnoRecalculado[] = [];
  for (const t of turnos) {
    const cambio = cambiosDeDias(t, catalogo);
    if (!cambio) continue;
    cambiados.push({ _id: String(t._id), name: String(t.name || ""), ...cambio });
  }
  if (!opciones.dry && cambiados.length) {
    await Shift.bulkWrite(cambiados.map((c) => ({ updateOne: { filter: { _id: c._id }, update: { $set: { days: c.days, horariosPorSede: c.horariosPorSede } } } })));
  }
  return { revisados: turnos.length, cambiados };
}

/**
 * Para las rutas de sedes: espera el recálculo (así la pantalla de turnos ya lo ve) pero NUNCA tira. La sede ya
 * se guardó; si esto falla, va al log y el backfill (`npm run turnos:dias-desde-sedes`) lo deja consistente.
 */
export async function recalcularDiasDeTurnosSinFrenar(motivo: string): Promise<void> {
  try {
    const r = await recalcularDiasDeTurnos();
    if (r.cambiados.length) console.log(`[diasDeTurnos] ${motivo}: ${r.cambiados.length} turno(s) con días recalculados (${r.revisados} revisados)`);
  } catch (e) {
    console.error(`[diasDeTurnos] ${motivo}: no se pudieron recalcular los días de los turnos`, e);
  }
}
