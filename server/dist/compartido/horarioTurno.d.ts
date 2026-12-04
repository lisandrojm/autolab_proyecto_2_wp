export declare const HORA_HHMM: RegExp;
export declare const esHoraHHMM: (v: unknown) => v is string;
export interface HorarioPorSede {
    sedeId: number;
    shiftId: string;
    startTime: string;
    endTime: string;
}
export type OrigenHorario = "proyecto" | "sede" | "catalogo";
/** Un horario del turno en una sede, como lo guarda el catálogo (`Shift.horariosPorSede`). */
export interface HorarioDeSede {
    sedeId: number;
    startTime: string;
    endTime: string;
}
export interface HorarioResuelto {
    startTime: string;
    endTime: string;
    origen: OrigenHorario;
}
type ProyectoConHorarios = {
    metadata?: {
        horariosPorSede?: unknown;
        sedeIds?: unknown;
        sedeId?: unknown;
    } | null;
} | null | undefined;
type TurnoConHorario = {
    _id?: unknown;
    startTime?: string | null;
    endTime?: string | null;
    horariosPorSede?: unknown;
} | string | null | undefined;
/** Las filas válidas de `Shift.horariosPorSede` (una por sede: si se repite, vale la primera). */
export declare function horariosDeSedeDelTurno(shift: {
    horariosPorSede?: unknown;
} | null | undefined): HorarioDeSede[];
/** El horario del turno en `sedeId` SIN mirar ningún proyecto: el de esa sede en el catálogo, o el por defecto. */
export declare function horarioDelCatalogo(shift: TurnoConHorario, sedeId: unknown): HorarioResuelto;
/** Las filas válidas de `metadata.horariosPorSede` (las rotas se ignoran: nunca tiran abajo una pantalla). */
export declare function horariosPorSedeDe(project: ProyectoConHorarios): HorarioPorSede[];
/**
 * El horario de `shift` en `sedeId` dentro de `project`. Sin sede (null), la principal del proyecto.
 * Si el proyecto no lo fija, el del turno en esa sede (`origen: "sede"`) y si no, el por defecto
 * (`origen: "catalogo"`). Si el turno vino como id pelado y no hay override, horario vacío.
 */
export declare function horarioDelTurno(project: ProyectoConHorarios, sedeId: unknown, shift: TurnoConHorario): HorarioResuelto;
/** El turno con su horario resuelto en lugar del de catálogo (y `horarioOrigen`), para pasarlo a quien ya dibuja `startTime`/`endTime`. */
export declare function conHorarioDelProyecto<T extends {
    _id?: unknown;
    startTime?: string | null;
    endTime?: string | null;
}>(shift: T, project: ProyectoConHorarios, sedeId: unknown): T & {
    startTime: string;
    endTime: string;
    horarioOrigen: OrigenHorario;
};
/** «08:00–16:00», con « · de este proyecto» o « · de la sede» según de dónde sale. Vacío si no hay horario. */
export declare function textoHorarioTurno(h: {
    startTime?: string | null;
    endTime?: string | null;
    origen?: OrigenHorario;
    horarioOrigen?: OrigenHorario;
} | null | undefined, separador?: string): string;
/** Minutos que dura (cruza medianoche si fin ≤ inicio; inicio = fin son 24 h). */
export declare function duracionMinutos(startTime: string, endTime: string): number;
/** «8 h», «7 h 30 min». */
export declare function textoDuracion(startTime: string, endTime: string): string;
/**
 * Escribe (o borra, con `horario` null) el override de (sede, turno). Devuelve una lista nueva.
 * Un override igual al catálogo SE GUARDA igual: quien lo escribió fijó ese horario para el proyecto, y
 * si mañana alguien cambia el turno en el ABM, este proyecto no se tiene que mover. Para volver a seguir
 * al catálogo está «volver al horario del catálogo» (`horario` null).
 */
export declare function fijarHorarioEnSede(lista: unknown, sedeId: number, shiftId: string, horario: {
    startTime: string;
    endTime: string;
} | null): HorarioPorSede[];
export interface UsoDelTurno {
    projectId: string;
    nombre: string;
    /** Las sedes de ese proyecto donde el cambio lo alcanza (null = fila de un proyecto sin sedes). */
    sedes: (number | null)[];
}
/**
 * ¿QUÉ PROYECTOS TOCA UN CAMBIO EN EL ABM DE TURNOS? (04/12/2026) Para avisar antes de guardar, sin frenar.
 *
 * - `motivo: "horario"`: cambiar el horario por defecto mueve sólo a quien lo sigue. Cuenta las filas de
 *   `areasConfig` con el turno en una sede donde ni el proyecto ni el horario por sede del catálogo lo fijan.
 * - `motivo: "horarioSede"`: cambiar (o poner, o quitar) el horario de `sedes` en el catálogo. Cuenta las
 *   filas con el turno en esas sedes donde el proyecto NO fija su propio horario.
 * - `motivo: "sedes"`: quitarle sedes. `quitadas` son las sedes que deja de cubrir; `quedan` es la lista nueva
 *   (vacía = todas, no toca a nadie). Cuenta las filas con el turno en una sede que ya no queda.
 *
 * La sede de cada fila es la de `sedeDeLaFila`: sin sede, la principal. Puro: el server le pasa los proyectos.
 */
export declare function proyectosQueUsanElTurno(proyectos: {
    _id: unknown;
    name?: string;
    areasConfig?: {
        shiftIds?: unknown[];
        sedeId?: unknown;
    }[];
    metadata?: any;
}[], turno: string | {
    _id: unknown;
    horariosPorSede?: unknown;
}, cambio: {
    motivo: "horario";
} | {
    motivo: "horarioSede";
    sedes: number[];
} | {
    motivo: "sedes";
    quedan: number[];
}): UsoDelTurno[];
export {};
