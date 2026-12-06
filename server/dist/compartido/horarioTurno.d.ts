export declare const HORA_HHMM: RegExp;
export declare const esHoraHHMM: (v: unknown) => v is string;
export interface HorarioPorSede {
    sedeId: number;
    shiftId: string;
    startTime: string;
    endTime: string;
    /** Días en que vale esta fila (0 = domingo … 6). Ausente = los días del turno que ninguna otra fila nombra. */
    dias?: number[];
}
export type OrigenHorario = "proyecto" | "sede" | "catalogo";
/** Un horario del turno en una sede, como lo guarda el catálogo (`Shift.horariosPorSede`). */
export interface HorarioDeSede {
    sedeId: number;
    startTime: string;
    endTime: string;
    dias?: number[];
}
/** Días con el mismo horario. */
export interface GrupoHorario {
    dias: number[];
    startTime: string;
    endTime: string;
}
export interface HorarioResuelto {
    startTime: string;
    endTime: string;
    origen: OrigenHorario;
    /** Los días (0–6, ordenados) en que el turno se trabaja en esa sede. */
    dias: number[];
    /** Los días agrupados por horario, de lunes a domingo. Uno solo si todos los días tienen el mismo. */
    grupos: GrupoHorario[];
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
    days?: unknown;
    horariosPorSede?: unknown;
} | string | null | undefined;
/** Días válidos (0–6), sin repetir y ordenados. `undefined` si no hay ninguno (= «sin restricción»). */
export declare function diasDeFila(v: unknown): number[] | undefined;
/** Las filas válidas de `Shift.horariosPorSede` (las rotas se ignoran). */
export declare function horariosDeSedeDelTurno(shift: {
    horariosPorSede?: unknown;
} | null | undefined): HorarioDeSede[];
/** Las filas válidas de `metadata.horariosPorSede` (las rotas se ignoran: nunca tiran abajo una pantalla). */
export declare function horariosPorSedeDe(project: ProyectoConHorarios): HorarioPorSede[];
/**
 * El horario del turno en `sedeId` SIN mirar ningún proyecto: el de esa sede en el catálogo, o el por defecto.
 * `diasSede`: los días en que abre esa sede; si viene, la semana se recorta a ellos.
 */
export declare function horarioDelCatalogo(shift: TurnoConHorario, sedeId: unknown, dia?: number | null, diasSede?: number[] | null): HorarioResuelto;
/**
 * El horario de `shift` en `sedeId` dentro de `project`. Sin sede (null), la principal del proyecto.
 * Si el proyecto no lo fija, el del turno en esa sede (`origen: "sede"`) y si no, el por defecto
 * (`origen: "catalogo"`). Si el turno vino como id pelado y no hay override, horario vacío.
 * `dia` (0–6): el horario de ese día de la semana, si ese día se trabaja; si no, el del grupo más grande.
 * `diasSede`: los días en que abre la sede; si viene, la semana se recorta a ellos (también la del proyecto).
 */
export declare function horarioDelTurno(project: ProyectoConHorarios, sedeId: unknown, shift: TurnoConHorario, dia?: number | null, diasSede?: number[] | null): HorarioResuelto;
/** Día de la semana (0 = domingo) de una fecha «AAAA-MM-DD» o Date, en UTC; null si no se entiende. */
export declare function diaDeLaSemana(fecha: unknown): number | null;
/**
 * El turno con su horario resuelto en lugar del de catálogo (y `horarioOrigen`, `horarioGrupos`), para pasarlo a
 * quien ya dibuja `startTime`/`endTime`. `days` pasa a ser los días en que se trabaja en esa sede.
 */
export declare function conHorarioDelProyecto<T extends {
    _id?: unknown;
    startTime?: string | null;
    endTime?: string | null;
}>(shift: T, project: ProyectoConHorarios, sedeId: unknown, dia?: number | null, diasSede?: number[] | null): T & {
    startTime: string;
    endTime: string;
    horarioOrigen: OrigenHorario;
    horarioGrupos: GrupoHorario[];
    days: number[];
};
/**
 * «08:00–16:00», con « · de este proyecto» o « · de la sede» según de dónde sale. Con horarios distintos según
 * el día: «lun–vie 08:00–12:40 · sáb 09:00–15:00 · de este proyecto». Vacío si no hay horario.
 */
export declare function textoHorarioTurno(h: {
    startTime?: string | null;
    endTime?: string | null;
    origen?: OrigenHorario;
    horarioOrigen?: OrigenHorario;
    grupos?: GrupoHorario[];
    horarioGrupos?: GrupoHorario[];
} | null | undefined, separador?: string): string;
/** ¿Dos semanas resueltas son iguales día por día? */
export declare function mismaSemana(a: Pick<HorarioResuelto, "grupos">, b: Pick<HorarioResuelto, "grupos">): boolean;
/** Minutos que dura (cruza medianoche si fin ≤ inicio; inicio = fin son 24 h). */
export declare function duracionMinutos(startTime: string, endTime: string): number;
/** «8 h», «7 h 30 min». */
export declare function textoDuracion(startTime: string, endTime: string): string;
/**
 * Escribe (o borra, con `horario` null) el override de (sede, turno). Devuelve una lista nueva.
 * Un override igual al catálogo SE GUARDA igual: quien lo escribió fijó ese horario para el proyecto, y
 * si mañana alguien cambia el turno en el ABM, este proyecto no se tiene que mover. Para volver a seguir
 * al catálogo está «volver al horario del catálogo» (`horario` null).
 * Si (sede, turno) tenía UNA sola fila con días, se le cambia la hora y se le dejan los días.
 */
export declare function fijarHorarioEnSede(lista: unknown, sedeId: number, shiftId: string, horario: {
    startTime: string;
    endTime: string;
} | null): HorarioPorSede[];
/**
 * Reemplaza TODAS las filas de (sede, turno) por `grupos` (cada uno con sus días; sin días = los del turno),
 * o las borra con `null` (vuelve a seguir al catálogo). Devuelve una lista nueva.
 */
export declare function fijarGruposEnSede(lista: unknown, sedeId: number, shiftId: string, grupos: {
    startTime: string;
    endTime: string;
    dias?: number[];
}[] | null): HorarioPorSede[];
/**
 * ¿Las filas de un mismo (sede, turno) se pisan? Dos filas que nombran el mismo día, o dos filas sin días.
 * Devuelve el texto del error para un 400, o null.
 */
export declare function errorDeFilasSuperpuestas(filas: {
    clave: string;
    dias?: number[];
}[]): string | null;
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
