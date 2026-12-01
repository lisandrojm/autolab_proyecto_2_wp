/*
  QUÉ HACE CADA ESTRELLA AL CALIFICAR (pedido del 01/12/2026). Se configura por tenant.

  Cada una de las cinco estrellas tiene una regla:
   - se guarda como ella misma (lo normal),
   - se guarda como OTRA (ej. elegir 3 guarda 2: «el del medio cuenta como malo»), o
   - está ANULADA: no se puede elegir.

  Por defecto las cinco son normales (pedido del 01/12/2026; del 24/09 al 01/12 el 3 estaba anulado
  para todos). Un tenant sin reglas guardadas usa éstas. El cambio vale para
  las calificaciones que se cargan de ahí en adelante; las guardadas no se tocan.

  Lo usan el server (que convierte y valida lo que llega) y las estrellas del escritorio y del móvil.
*/

export type Estrella = 1 | 2 | 3 | 4 | 5;
/** Para cada estrella, con cuántas se guarda (1 a 5) o `null` si está anulada. */
export type ReglasEstrellas = Record<Estrella, number | null>;

export const ESTRELLAS: Estrella[] = [1, 2, 3, 4, 5];

export const REGLAS_POR_DEFECTO: ReglasEstrellas = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5 };

export const TEXTO_ESTRELLAS: Record<number, string> = { 1: "Muy mala", 2: "Mala", 3: "Regular", 4: "Buena", 5: "Muy buena" };

const esEstrella = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5;

/** Lo guardado (o nada) como reglas completas; lo que no se entienda queda como por defecto. */
export function normalizarReglas(raw: unknown): ReglasEstrellas {
  const r: any = raw && typeof raw === "object" ? raw : {};
  const out = { ...REGLAS_POR_DEFECTO };
  for (const n of ESTRELLAS) {
    const v = r[n] ?? r[String(n)];
    if (v === null) out[n] = null;
    else if (esEstrella(Number(v))) out[n] = Number(v);
  }
  return out;
}

/** El error en texto, o null si se puede guardar. */
export function validarReglas(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return "Faltan las reglas de las estrellas.";
  const r: any = raw;
  for (const n of ESTRELLAS) {
    const v = r[n] ?? r[String(n)];
    if (v === undefined) return `Falta la regla de ${n} ${n === 1 ? "estrella" : "estrellas"}.`;
    if (v !== null && !esEstrella(v)) return `La regla de ${n} ${n === 1 ? "estrella" : "estrellas"} tiene que guardarse como 1 a 5, o estar anulada.`;
  }
  if (ESTRELLAS.every((n) => (r[n] ?? r[String(n)]) === null)) return "Tiene que quedar al menos una estrella para elegir.";
  return null;
}

/** Las que se pueden tocar. */
export const estrellasElegibles = (r: ReglasEstrellas): number[] => ESTRELLAS.filter((n) => r[n] !== null);

/** Con cuántas se guarda la elegida; null si está anulada o no es una estrella. */
export function estrellasAGuardar(r: ReglasEstrellas, elegida: number): number | null {
  if (!esEstrella(elegida)) return null;
  return r[elegida as Estrella];
}

/** Para la pantalla: «Se guarda como 2», «Anulada» o «Normal». */
export function textoRegla(r: ReglasEstrellas, n: Estrella): string {
  const v = r[n];
  if (v === null) return "Anulada";
  if (v === n) return "Normal";
  return `Se guarda como ${v}`;
}
