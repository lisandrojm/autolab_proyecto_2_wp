/**
 * ANTICIPACIÓN MÍNIMA POR FECHAS (08/12/2026, pedido del usuario): con cuántos días de anticipación se piden las
 * vacaciones, en escalones según la FECHA DE INICIO de las vacaciones. Por ejemplo:
 *
 *   · las que empiezan hasta el 31/12/2026 → 7 días antes;
 *   · las que empiezan hasta el 30/01/2027 → 15 días antes;
 *   · de ahí en adelante → 30 días antes (la «Anticipación mínima» de siempre, `anticipacionMinimaDias`).
 *
 * Rige el PRIMER escalón (ordenados por fecha) cuya fecha «hasta» es igual o posterior al inicio; si ninguno, la
 * base. Sin escalones es exactamente la regla de antes. Fechas completas (con año), en "YYYY-MM-DD": es una regla
 * de temporada, no se repite sola cada año.
 *
 * Reglas puras, compartidas por el server (que frena el pedido) y la pantalla de Configuración (que la explica).
 */
export interface EscalonAnticipacion {
    /** "YYYY-MM-DD": las vacaciones que empiezan hasta este día, incluido. */
    hasta: string;
    /** Días de anticipación entre hoy y el primer día de vacaciones. */
    dias: number;
}
export declare const MAX_DIAS_ANTICIPACION = 365;
/** Lo que llega de la pantalla o de la base: descarta filas incompletas, ordena por fecha y, con fechas repetidas, gana la última. */
export declare function normalizarEscalones(x: unknown): EscalonAnticipacion[];
/** Qué fila está mal, para que la pantalla no guarde en silencio menos de lo que se ve. null si están todas bien. */
export declare function errorDeEscalones(x: unknown): string | null;
/** Los días de anticipación que rigen para unas vacaciones que empiezan el `inicioISO`. */
export declare function anticipacionPara(inicioISO: string, escalones: EscalonAnticipacion[] | undefined, base: number | undefined): number;
/** El primer día que hoy se puede pedir como inicio (mira hasta dos años; con la regla razonable aparece enseguida). */
export declare function primerInicioPosible(hoy: string, escalones: EscalonAnticipacion[] | undefined, base: number | undefined): string;
/** El texto del rechazo, o null si se puede pedir. Sólo para lo que la persona pide desde la app. */
export declare function errorDeAnticipacion(hoy: string, inicioISO: string, escalones: EscalonAnticipacion[] | undefined, base: number | undefined): string | null;
/** La regla entera en palabras, una línea por escalón, para la pantalla de Configuración. */
export declare function resumenDeAnticipacion(escalones: EscalonAnticipacion[] | undefined, base: number | undefined): string[];
