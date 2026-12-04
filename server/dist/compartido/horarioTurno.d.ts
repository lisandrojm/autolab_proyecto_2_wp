export declare const HORA_HHMM: RegExp;
export declare const esHoraHHMM: (v: unknown) => v is string;
export interface HorarioPorSede {
    sedeId: number;
    shiftId: string;
    startTime: string;
    endTime: string;
}
export type OrigenHorario = "proyecto" | "catalogo";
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
} | string | null | undefined;
/** Las filas válidas de `metadata.horariosPorSede` (las rotas se ignoran: nunca tiran abajo una pantalla). */
export declare function horariosPorSedeDe(project: ProyectoConHorarios): HorarioPorSede[];
/**
 * El horario de `shift` en `sedeId` dentro de `project`. Sin sede (null), la principal del proyecto.
 * Si el proyecto no lo fija, el del catálogo (`origen: "catalogo"`); si el turno vino como id pelado y
 * no hay override, horario vacío.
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
/** «08:00–16:00», con « · de este proyecto» si lo fija el proyecto. Vacío si no hay horario. */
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
export {};
