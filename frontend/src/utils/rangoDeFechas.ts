import { fechaISO } from "./contratoVigencia";

/**
 * FILTRAR POR UN RANGO DE FECHAS, con las dos puntas incluidas y cualquiera de las dos vacía.
 *
 * Los contratos mezclan días sueltos («2026-12-10», «10/12/2026») con momentos en UTC («…T01:30:00.000Z»).
 * Un momento se compara por su día ARGENTINO, que es el que muestra la tabla: lo cargado a las 22:30 del
 * 10/12 está guardado como 11/12 en UTC, y filtrando «hasta el 10/12» desaparecería.
 */
export interface Rango {
  desde: string;
  hasta: string;
}

export const RANGO_VACIO: Rango = { desde: "", hasta: "" };
export const hayRango = (r?: Rango | null): r is Rango => !!r && !!(r.desde || r.hasta);

const diaArgentino = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit" });

/** El día «AAAA-MM-DD» de una fecha o de un momento. Vacío si no hay o no se entiende. */
export const diaDe = (valor?: string | Date | null): string => {
  if (!valor) return "";
  const texto = valor instanceof Date ? (Number.isNaN(valor.getTime()) ? "" : valor.toISOString()) : String(valor).trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(texto)) {
    const d = new Date(texto);
    return Number.isNaN(d.getTime()) ? "" : diaArgentino.format(d);
  }
  return fechaISO(texto);
};

/** ¿El día cae en el rango? Sin fecha, no: quien filtra por una fecha busca a los que la tienen. */
export const enRango = (dia: string, r: Rango): boolean => !!dia && (!r.desde || dia >= r.desde) && (!r.hasta || dia <= r.hasta);

/** ¿El período [alta, baja] toca el rango aunque sea un día? Sin baja, el período sigue abierto. */
export const seCruzaConRango = (alta: string, baja: string, r: Rango): boolean => !!alta && (!r.hasta || alta <= r.hasta) && (!r.desde || !baja || baja >= r.desde);
