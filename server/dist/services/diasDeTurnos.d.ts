import { Types } from "mongoose";
import { type SedeConDias } from "../compartido/diasDesdeSedes.js";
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
export declare function catalogoDeSedesConDias(): Promise<SedeConDias[]>;
/**
 * `days` y `horariosPorSede` que corresponden a `turno` según sus sedes. Para guardar un turno: se le pasa lo
 * que trae el body (sedes y filas por sede) y se escribe esto en lugar de los días que haya mandado.
 */
export declare function diasSegunSedes(turno: {
    sedeIds?: unknown;
    horariosPorSede?: {
        sedeId?: unknown;
        startTime?: string;
        endTime?: string;
        dias?: unknown;
    }[] | null;
}, catalogo?: SedeConDias[]): Promise<{
    days: number[];
    horariosPorSede: FilaDerivada[];
}>;
/**
 * Vuelve a derivar los días de todos los turnos (o los de un tenant) y escribe sólo los que cambian.
 * Devuelve cuántos tocó. Con `dry` no escribe. Nunca tira: un error acá no tiene que frenar el ABM de sedes.
 */
type FilaDerivada = {
    sedeId: number;
    startTime: string;
    endTime: string;
    dias?: number[];
};
export type TurnoRecalculado = {
    _id: string;
    name: string;
    days: number[];
    horariosPorSede: FilaDerivada[];
};
export declare function recalcularDiasDeTurnos(opciones?: {
    tenantId?: Types.ObjectId | string;
    dry?: boolean;
}): Promise<{
    revisados: number;
    cambiados: TurnoRecalculado[];
}>;
/**
 * Para las rutas de sedes: espera el recálculo (así la pantalla de turnos ya lo ve) pero NUNCA tira. La sede ya
 * se guardó; si esto falla, va al log y el backfill (`npm run turnos:dias-desde-sedes`) lo deja consistente.
 */
export declare function recalcularDiasDeTurnosSinFrenar(motivo: string): Promise<void>;
export {};
