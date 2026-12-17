/**
 * ANTICIPACIÓN MÍNIMA POR FECHAS (08/12/2026, pedido del usuario): con cuántos días de anticipación se piden las
 * vacaciones, en escalones según el DÍA EN QUE SE HACE EL PEDIDO. Pensado para una temporada que arranca tarde:
 *
 *   · pedidos hechos hasta el 31/12/2026 → 7 días antes;
 *   · pedidos hechos hasta el 30/01/2027 → 15 días antes;
 *   · de ahí en adelante → 30 días antes (la «Anticipación mínima» de siempre, `anticipacionMinimaDias`).
 *
 * POR QUÉ EL DÍA DEL PEDIDO Y NO EL DE INICIO (08/12/2026): la primera versión miraba la fecha de inicio de las
 * vacaciones, y así cada escalón que sube abre un HUECO: el 10/01, con «inicio hasta el 30/1 → 15 días, después
 * 30», se podía empezar del 25/1 al 30/1, NO del 31/1 al 8/2, y sí desde el 9/2. Mirando el día del pedido, hoy rige
 * un solo número para cualquier fecha de inicio: todo lo que está a esa distancia o más se puede pedir.
 *
 * Rige el PRIMER escalón (ordenados por fecha) cuya fecha «hasta» es igual o posterior a hoy; si ninguno, la base.
 * Sin escalones es exactamente la regla de antes. Fechas completas (con año): es una regla de temporada.
 *
 * Reglas puras, compartidas por el server (que frena el pedido) y la pantalla de Configuración (que la explica).
 */
export interface EscalonAnticipacion {
    /** "YYYY-MM-DD": los pedidos hechos hasta este día, incluido. */
    hasta: string;
    /** Días de anticipación entre el día del pedido y el primer día de vacaciones. */
    dias: number;
}
export declare const MAX_DIAS_ANTICIPACION = 365;
/** Lo que llega de la pantalla o de la base: descarta filas incompletas, ordena por fecha y, con fechas repetidas, gana la última. */
export declare function normalizarEscalones(x: unknown): EscalonAnticipacion[];
/** Qué fila está mal, para que la pantalla no guarde en silencio menos de lo que se ve. null si están todas bien. */
export declare function errorDeEscalones(x: unknown): string | null;
/** Los días de anticipación que rigen para un pedido hecho el `hoy` (para cualquier fecha de inicio). */
export declare function anticipacionPara(hoy: string, escalones: EscalonAnticipacion[] | undefined, base: number | undefined): number;
/** El primer día que hoy se puede pedir como inicio. */
export declare function primerInicioPosible(hoy: string, escalones: EscalonAnticipacion[] | undefined, base: number | undefined): string;
/** El texto del rechazo, o null si se puede pedir. Sólo para lo que la persona pide desde la app. */
export declare function errorDeAnticipacion(hoy: string, inicioISO: string, escalones: EscalonAnticipacion[] | undefined, base: number | undefined): string | null;
/**
 * EL AVISO PARA LA PERSONA (08/12/2026, pedido del usuario: «que sea un aviso con un SweetAlert para la gente»): lo que
 * rige HOY (días y primera fecha que puede pedir) y los cambios que vienen, en el orden en que llegan. null si hoy no
 * hay anticipación y tampoco va a haber.
 */
export declare function avisoDeAnticipacion(hoy: string, escalones: EscalonAnticipacion[] | undefined, base: number | undefined): {
    dias: number;
    primera: string;
    proximos: {
        desde: string;
        dias: number;
    }[];
    firma: string;
} | null;
/** La regla entera en palabras, una línea por escalón, para la pantalla de Configuración. */
export declare function resumenDeAnticipacion(escalones: EscalonAnticipacion[] | undefined, base: number | undefined): string[];
