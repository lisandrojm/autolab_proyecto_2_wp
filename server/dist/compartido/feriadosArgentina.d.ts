import type { TipoDeFeriado } from "./tiposDeFeriado.js";
/**
 * FERIADOS NACIONALES DE ARGENTINA 2026 Y 2027 (relevados el 15/12/2026), más el 12 de agosto (Día del Trabajador de
 * la Televisión, CCT 634/11) como «Convencional». Los precarga `scripts/precargarFeriados.ts`; no reemplaza lo que
 * cada tenant ya tenga cargado en Configuración › Feriados.
 *
 * Fuentes: Ley 27.399 (inamovibles, trasladables y hasta 3 días con fines turísticos por año) y Res. 164/2025 de la
 * Jefatura de Gabinete (turísticos 2026: 23/03, 10/07 y 07/12). Pascua 2026 = 05/04 (Jueves Santo cae el 02/04, que
 * ya es Malvinas); Pascua 2027 = 28/03.
 *
 * FALTAN DE 2027 (sin decreto al 15/12/2026): los días con fines turísticos y el Día de la Soberanía Nacional
 * (sábado 20/11: se decide si pasa al viernes 19 o al lunes 22). Se cargan a mano cuando salgan.
 */
export interface FeriadoBase {
    fecha: string;
    nombre: string;
    tipo: TipoDeFeriado;
}
export declare const FERIADOS_ARGENTINA: FeriadoBase[];
