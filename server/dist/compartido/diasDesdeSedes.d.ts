export declare const TODOS_LOS_DIAS: number[];
/** Lo que hace falta de una sede del catálogo (Info «sede»): su `data.id` y sus `data.dias`. */
export interface SedeConDias {
    id: number;
    /** Días en que abre (0 = domingo … 6). `null` = sin días cargados = abre todos los días. */
    dias: number[] | null;
}
/** El catálogo de sedes como lo devuelve `/info?type=sede`, reducido a id y días. Las rotas se ignoran. */
export declare function sedesConDias(infos: unknown): SedeConDias[];
/** Los días en que abre `sedeId`; `null` si no tiene días cargados (= todos) o si la sede no está en el catálogo. */
export declare function diasDeLaSede(sedeId: unknown, catalogo: SedeConDias[]): number[] | null;
/**
 * Los días del turno según sus sedes: la unión de los días de cada sede donde vale (`sedeIds`; vacío = todas
 * las del catálogo). Una sede sin días cuenta como todos los días. Siempre devuelve al menos un día: con un
 * catálogo vacío, o sin ninguna sede con días, son todos.
 */
export declare function diasDelTurnoSegunSedes(sedeIds: unknown, catalogo: SedeConDias[]): number[];
/**
 * Las filas del horario por sede con los días de su sede (y sin `dias` si la sede no tiene). Si una sede
 * tenía varias filas (de cuando los días se cargaban a mano), queda la primera: con los días en la sede ya
 * no hay por qué separar una sede en varias filas.
 */
export declare function filasConDiasDeSede<T extends {
    sedeId: unknown;
    startTime: string;
    endTime: string;
    dias?: unknown;
}>(filas: T[], catalogo: SedeConDias[]): (Omit<T, "dias"> & {
    sedeId: number;
    dias?: number[];
})[];
/** ¿Dos listas de días son la misma? (orden y repetidos aparte) */
export declare const mismosDias: (a: unknown, b: unknown) => boolean;
/**
 * Lo que habría que escribir en un turno para que sus días sigan a sus sedes, o `null` si ya está así.
 * `days` y `horariosPorSede` son los que tiene hoy; se devuelven los nuevos.
 */
export declare function cambiosDeDias(turno: {
    sedeIds?: unknown;
    days?: unknown;
    horariosPorSede?: {
        sedeId: unknown;
        startTime: string;
        endTime: string;
        dias?: unknown;
    }[] | null;
}, catalogo: SedeConDias[]): {
    days: number[];
    horariosPorSede: {
        sedeId: number;
        startTime: string;
        endTime: string;
        dias?: number[];
    }[];
} | null;
