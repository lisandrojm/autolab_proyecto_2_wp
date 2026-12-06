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
export const ESTRELLAS = [1, 2, 3, 4, 5];
export const REGLAS_POR_DEFECTO = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5 };
export const TEXTO_ESTRELLAS = { 1: "Muy mala", 2: "Mala", 3: "Regular", 4: "Buena", 5: "Muy buena" };
const esEstrella = (v) => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5;
/** Lo guardado (o nada) como reglas completas; lo que no se entienda queda como por defecto. */
export function normalizarReglas(raw) {
    const r = raw && typeof raw === "object" ? raw : {};
    const out = { ...REGLAS_POR_DEFECTO };
    for (const n of ESTRELLAS) {
        const v = r[n] ?? r[String(n)];
        if (v === null)
            out[n] = null;
        else if (esEstrella(Number(v)))
            out[n] = Number(v);
    }
    return out;
}
/** El error en texto, o null si se puede guardar. */
export function validarReglas(raw) {
    if (!raw || typeof raw !== "object")
        return "Faltan las reglas de las estrellas.";
    const r = raw;
    for (const n of ESTRELLAS) {
        const v = r[n] ?? r[String(n)];
        if (v === undefined)
            return `Falta la regla de ${n} ${n === 1 ? "estrella" : "estrellas"}.`;
        if (v !== null && !esEstrella(v))
            return `La regla de ${n} ${n === 1 ? "estrella" : "estrellas"} tiene que guardarse como 1 a 5, o estar anulada.`;
    }
    if (ESTRELLAS.every((n) => (r[n] ?? r[String(n)]) === null))
        return "Tiene que quedar al menos una estrella para elegir.";
    return null;
}
/** Las que se pueden tocar. */
export const estrellasElegibles = (r) => ESTRELLAS.filter((n) => r[n] !== null);
/** Con cuántas se guarda la elegida; null si está anulada o no es una estrella. */
export function estrellasAGuardar(r, elegida) {
    if (!esEstrella(elegida))
        return null;
    return r[elegida];
}
/** Para la pantalla: «Se guarda como 2», «Anulada» o «Normal». */
export function textoRegla(r, n) {
    const v = r[n];
    if (v === null)
        return "Anulada";
    if (v === n)
        return "Normal";
    return `Se guarda como ${v}`;
}
