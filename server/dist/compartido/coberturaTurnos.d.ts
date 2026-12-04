/**
 * ¿LOS TURNOS ELEGIDOS CUBREN TODO EL HORARIO DE APERTURA DE LA SEDE? (04/12/2026)
 *
 * Cada proyecto elige los turnos de cada sede y les fija el horario (`horarioTurno.ts`). El control es
 * que entre todos cubran el horario de la sede: superponerse está bien, dejar huecos no. No bloquea
 * nada; se muestra en Configuración por Área y se avisa al guardar el proyecto.
 *
 * Se trabaja en minutos sobre la semana entera (7 × 1440, domingo = 0 como `Shift.days` y
 * `data.dias` de la sede) para que los cruces de medianoche —una sede que abre 18:00–02:00, un turno
 * 22:00–06:00, el sábado a la noche que sigue el domingo— no necesiten casos especiales.
 *
 * - Sede «24hs»: 00:00–24:00 cada uno de sus días.
 * - Sede SIN HORARIO CARGADO: no se controla (null). Nunca se asume 24 hs.
 * - Sede con horario pero sin días cargados: abre todos los días (el horario es lo que se cargó).
 * - Un turno cubre sólo sus `days`; un turno sin días cargados cubre todos (es lo que muestra la
 *   pantalla de turnos: sin días no hay restricción).
 * - Inicio = fin es un turno (o una sede) de 24 h.
 *
 * Puro, sin imports de modelos: lo usan el server y el front (vía `@compartido`).
 */
import type { HorarioSede } from "./sedeDatos.js";
export interface TurnoParaCobertura {
    startTime: string;
    endTime: string;
    /** 0 = domingo … 6 = sábado. Vacío o ausente = todos los días. */
    days?: number[] | null;
}
export interface Franja {
    desde: string;
    hasta: string;
}
export interface HuecoDeCobertura {
    /** Días de apertura (0–6) con exactamente estos huecos. */
    dias: number[];
    /** Las franjas sin turno, dentro del horario de apertura de esos días (pueden cruzar medianoche). */
    franjas: Franja[];
    /** El día entero de apertura sin ningún turno. */
    sinTurnos: boolean;
    /** «lun–vie 16:00–17:00», «dom sin turnos». */
    texto: string;
}
/** «lun–vie», «sáb y dom», «lun, mié, vie», «dom». */
export declare function textoDeDiasCortos(dias: number[]): string;
/**
 * Los huecos de cobertura, agrupados por días con los mismos huecos. `null` = no se controla (la sede no
 * tiene horario cargado). `[]` = cubre todo.
 */
export declare function huecosDeCobertura(horarioSede: HorarioSede | null | undefined, diasSede: unknown, turnos: TurnoParaCobertura[]): HuecoDeCobertura[] | null;
