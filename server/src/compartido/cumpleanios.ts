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

const MS_DIA = 86_400_000;
const utc = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const bisiesto = (anio: number) => (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0;
const dosDigitos = (n: number) => String(n).padStart(2, "0");

export const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** Día y mes de nacimiento (1 a 12), o `null` si la fecha no se puede leer. */
export function diaYMesDeNacimiento(fechaNac: unknown): { anio: number; mes: number; dia: number } | null {
  const s = fechaNac instanceof Date ? fechaNac.toISOString() : String(fechaNac ?? "");
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return null;
  const anio = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  if (anio < 1900 || mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  return { anio, mes, dia };
}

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

/** El cumpleaños de ese año; un 29 de febrero cae el 28 si el año no es bisiesto. */
const cumpleEnElAnio = (anio: number, mes: number, dia: number): string => `${anio}-${dosDigitos(mes)}-${dosDigitos(mes === 2 && dia === 29 && !bisiesto(anio) ? 28 : dia)}`;

export function proximoCumple(fechaNac: unknown, hoy: string): ProximoCumple | null {
  const n = diaYMesDeNacimiento(fechaNac);
  if (!n || !/^\d{4}-\d{2}-\d{2}$/.test(hoy)) return null;
  const anioHoy = Number(hoy.slice(0, 4));
  let fecha = cumpleEnElAnio(anioHoy, n.mes, n.dia);
  if (fecha < hoy) fecha = cumpleEnElAnio(anioHoy + 1, n.mes, n.dia);
  const dias = Math.round((utc(fecha) - utc(hoy)) / MS_DIA);
  return { fecha, dias, edad: Number(fecha.slice(0, 4)) - n.anio, mes: n.mes, dia: n.dia };
}

/** Primero el que cumple antes; a igual día, por nombre. */
export const compararPorCumple = <T extends { dias: number; nombre: string }>(a: T, b: T): number => a.dias - b.dias || a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" });

/** «Hoy», «Mañana», «En 12 días». */
export function textoDeDias(dias: number): string {
  if (dias <= 0) return "Hoy";
  if (dias === 1) return "Mañana";
  return `En ${dias} días`;
}

/** «Diciembre 2026», para agrupar la lista. */
export const tituloDelMes = (fecha: string): string => {
  const mes = MESES_LARGOS[Number(fecha.slice(5, 7)) - 1] || "";
  return `${mes.charAt(0).toUpperCase()}${mes.slice(1)} ${fecha.slice(0, 4)}`;
};
