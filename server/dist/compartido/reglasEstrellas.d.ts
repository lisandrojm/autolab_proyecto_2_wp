export type Estrella = 1 | 2 | 3 | 4 | 5;
/** Para cada estrella, con cuántas se guarda (1 a 5) o `null` si está anulada. */
export type ReglasEstrellas = Record<Estrella, number | null>;
export declare const ESTRELLAS: Estrella[];
export declare const REGLAS_POR_DEFECTO: ReglasEstrellas;
export declare const TEXTO_ESTRELLAS: Record<number, string>;
/** Lo guardado (o nada) como reglas completas; lo que no se entienda queda como por defecto. */
export declare function normalizarReglas(raw: unknown): ReglasEstrellas;
/** El error en texto, o null si se puede guardar. */
export declare function validarReglas(raw: unknown): string | null;
/** Las que se pueden tocar. */
export declare const estrellasElegibles: (r: ReglasEstrellas) => number[];
/** Con cuántas se guarda la elegida; null si está anulada o no es una estrella. */
export declare function estrellasAGuardar(r: ReglasEstrellas, elegida: number): number | null;
/** Para la pantalla: «Se guarda como 2», «Anulada» o «Normal». */
export declare function textoRegla(r: ReglasEstrellas, n: Estrella): string;
