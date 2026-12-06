export interface DireccionSede {
    calle?: string;
    numero?: string;
    pisoDepto?: string;
    localidad?: string;
    provincia?: string;
    codigoPostal?: string;
    referencia?: string;
}
export type HorarioSede = {
    tipo: "24hs";
} | {
    tipo: "rango";
    desde: string;
    hasta: string;
};
export declare const CAMPOS_DIRECCION: (keyof DireccionSede)[];
/** Sólo los campos de la dirección, recortados y sin vacíos; null si no queda ninguno. */
export declare function normalizarDireccion(raw: unknown): DireccionSede | null;
export declare const esHora: (v: unknown) => v is string;
export interface ErroresHorario {
    desde?: string;
    hasta?: string;
    tipo?: string;
}
/** Errores por campo, para mostrarlos debajo de cada uno. Vacío = se puede guardar. */
export declare function erroresDeHorario(raw: unknown): ErroresHorario;
/** El primer error en texto, o null: el 400 del server. */
export declare function errorDeHorario(raw: unknown): string | null;
/** El horario limpio, o null si no está cargado o no es válido (validar antes con `errorDeHorario`). */
export declare function normalizarHorario(raw: unknown): HorarioSede | null;
/** Un rango que cierra al día siguiente (18:00 a 02:00). */
export declare const cruzaMedianoche: (h: HorarioSede | null | undefined) => boolean;
/** «Abierto 24 hs», «08:00–20:00» o «18:00–02:00 (cierra al día siguiente)»; "" sin horario. */
export declare function textoHorario(h: HorarioSede | null | undefined): string;
/** «Huidobro 1234, CABA»: calle y número, y la localidad (o la provincia si no hay); "" sin datos. */
export declare function textoDireccionCorta(d: DireccionSede | null | undefined): string;
/** Todo el texto de la dirección junto, para buscar. */
export declare const textoDireccionCompleta: (d: DireccionSede | null | undefined) => string;
/** Días válidos (0 a 6), sin repetir y ordenados; null si no queda ninguno. */
export declare function normalizarDias(raw: unknown): number[] | null;
/**
 * «Lu a Vi», «Lun a Dom» o «Lu, Mi, Vi»: misma forma que los días de los turnos
 * (`frontend/src/utils/jerarquiaTurnos.ts`, `textoDeDias`). "" sin días.
 */
export declare function textoDias(raw: unknown): string;
/** El horario con los días: «08:00–22:00 · Lu a Vi», sólo una de las dos partes, o "". */
export declare const textoHorarioYDias: (h: HorarioSede | null | undefined, dias: unknown) => string;
