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

const TURISTICO = "Día no laborable con fines turísticos";
const TV = "Día del Trabajador de la Televisión (CCT 634/11)";

export const FERIADOS_ARGENTINA: FeriadoBase[] = [
  // 2026
  { fecha: "2026-01-01", nombre: "Año Nuevo", tipo: "Nacional" },
  { fecha: "2026-02-16", nombre: "Carnaval", tipo: "Nacional" },
  { fecha: "2026-02-17", nombre: "Carnaval", tipo: "Nacional" },
  { fecha: "2026-03-23", nombre: TURISTICO, tipo: "Feriado Puente" },
  { fecha: "2026-03-24", nombre: "Día Nacional de la Memoria por la Verdad y la Justicia", tipo: "Nacional" },
  { fecha: "2026-04-02", nombre: "Día del Veterano y de los Caídos en la Guerra de Malvinas (y Jueves Santo)", tipo: "Nacional" },
  { fecha: "2026-04-03", nombre: "Viernes Santo", tipo: "Nacional" },
  { fecha: "2026-05-01", nombre: "Día del Trabajador", tipo: "Nacional" },
  { fecha: "2026-05-25", nombre: "Día de la Revolución de Mayo", tipo: "Nacional" },
  { fecha: "2026-06-15", nombre: "Paso a la Inmortalidad del General Martín Miguel de Güemes (trasladado del 17/06)", tipo: "Nacional" },
  { fecha: "2026-06-20", nombre: "Paso a la Inmortalidad del General Manuel Belgrano", tipo: "Nacional" },
  { fecha: "2026-07-09", nombre: "Día de la Independencia", tipo: "Nacional" },
  { fecha: "2026-07-10", nombre: TURISTICO, tipo: "Feriado Puente" },
  { fecha: "2026-08-12", nombre: TV, tipo: "Convencional" },
  { fecha: "2026-08-17", nombre: "Paso a la Inmortalidad del General José de San Martín", tipo: "Nacional" },
  { fecha: "2026-10-12", nombre: "Día del Respeto a la Diversidad Cultural", tipo: "Nacional" },
  { fecha: "2026-11-23", nombre: "Día de la Soberanía Nacional (trasladado del 20/11)", tipo: "Nacional" },
  { fecha: "2026-12-07", nombre: TURISTICO, tipo: "Feriado Puente" },
  { fecha: "2026-12-08", nombre: "Inmaculada Concepción de María", tipo: "Nacional" },
  { fecha: "2026-12-25", nombre: "Navidad", tipo: "Nacional" },
  // 2027
  { fecha: "2027-01-01", nombre: "Año Nuevo", tipo: "Nacional" },
  { fecha: "2027-02-08", nombre: "Carnaval", tipo: "Nacional" },
  { fecha: "2027-02-09", nombre: "Carnaval", tipo: "Nacional" },
  { fecha: "2027-03-24", nombre: "Día Nacional de la Memoria por la Verdad y la Justicia", tipo: "Nacional" },
  { fecha: "2027-03-25", nombre: "Jueves Santo", tipo: "No laborable" },
  { fecha: "2027-03-26", nombre: "Viernes Santo", tipo: "Nacional" },
  { fecha: "2027-04-02", nombre: "Día del Veterano y de los Caídos en la Guerra de Malvinas", tipo: "Nacional" },
  { fecha: "2027-05-01", nombre: "Día del Trabajador", tipo: "Nacional" },
  { fecha: "2027-05-25", nombre: "Día de la Revolución de Mayo", tipo: "Nacional" },
  { fecha: "2027-06-20", nombre: "Paso a la Inmortalidad del General Manuel Belgrano", tipo: "Nacional" },
  { fecha: "2027-06-21", nombre: "Paso a la Inmortalidad del General Martín Miguel de Güemes (trasladado del 17/06)", tipo: "Nacional" },
  { fecha: "2027-07-09", nombre: "Día de la Independencia", tipo: "Nacional" },
  { fecha: "2027-08-12", nombre: TV, tipo: "Convencional" },
  { fecha: "2027-08-16", nombre: "Paso a la Inmortalidad del General José de San Martín (trasladado del 17/08)", tipo: "Nacional" },
  { fecha: "2027-10-11", nombre: "Día del Respeto a la Diversidad Cultural (trasladado del 12/10)", tipo: "Nacional" },
  { fecha: "2027-12-08", nombre: "Inmaculada Concepción de María", tipo: "Nacional" },
  { fecha: "2027-12-25", nombre: "Navidad", tipo: "Nacional" },
];
