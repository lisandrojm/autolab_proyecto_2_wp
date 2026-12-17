/**
 * PRÓXIMOS CUMPLEAÑOS (30/11/2026, pedido del usuario): la pestaña «Cumpleaños» de Usuarios.
 *
 * Puro, sin reloj: «hoy» entra por parámetro ("YYYY-MM-DD", el día argentino). La fecha de nacimiento viene como se
 * guardó en `metadata.fechaNac` ("YYYY-MM-DD" o ISO con hora): sólo importan sus primeros diez caracteres.
 *
 *   · El próximo cumpleaños es el de este año si todavía no pasó (hoy cuenta: «Hoy»), si no el del año que viene.
 *   · Quien nació un 29 de febrero lo cumple el 28 en los años que no son bisiestos.
 *   · Sin fecha, o con una que no se puede leer, no entra (`null`).
 */
export declare const MESES_LARGOS: string[];
/** Día y mes de nacimiento (1 a 12), o `null` si la fecha no se puede leer. */
export declare function diaYMesDeNacimiento(fechaNac: unknown): {
    anio: number;
    mes: number;
    dia: number;
} | null;
export interface ProximoCumple {
    /** "YYYY-MM-DD" del próximo cumpleaños (hoy incluido). */
    fecha: string;
    /** Cuántos días faltan: 0 = hoy. */
    dias: number;
    /** Los años que cumple ese día. */
    edad: number;
    mes: number;
    dia: number;
}
export declare function proximoCumple(fechaNac: unknown, hoy: string): ProximoCumple | null;
/** Primero el que cumple antes; a igual día, por nombre. */
export declare const compararPorCumple: <T extends {
    dias: number;
    nombre: string;
}>(a: T, b: T) => number;
/** «Hoy», «Mañana», «En 12 días». */
export declare function textoDeDias(dias: number): string;
/** «Diciembre 2026», para agrupar la lista. */
export declare const tituloDelMes: (fecha: string) => string;
