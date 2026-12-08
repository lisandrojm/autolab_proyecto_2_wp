import { diasHasta, esISO, fechaCorta, sumarDias } from "../planVacaciones/fechas.js";
export const MAX_DIAS_ANTICIPACION = 365;
const esFechaReal = (v) => {
    if (!esISO(v))
        return false;
    const d = new Date(`${v}T12:00:00Z`);
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
const diasValidos = (v) => {
    const n = Number(v);
    if (v === null || v === undefined || v === "" || !Number.isFinite(n) || n < 0)
        return null;
    return Math.min(MAX_DIAS_ANTICIPACION, Math.floor(n));
};
/** Lo que llega de la pantalla o de la base: descarta filas incompletas, ordena por fecha y, con fechas repetidas, gana la última. */
export function normalizarEscalones(x) {
    if (!Array.isArray(x))
        return [];
    const porFecha = new Map();
    for (const e of x) {
        const dias = diasValidos(e?.dias);
        if (!esFechaReal(e?.hasta) || dias === null)
            continue;
        porFecha.set(e.hasta, dias);
    }
    return [...porFecha.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([hasta, dias]) => ({ hasta, dias }));
}
/** Qué fila está mal, para que la pantalla no guarde en silencio menos de lo que se ve. null si están todas bien. */
export function errorDeEscalones(x) {
    if (x === undefined || x === null)
        return null;
    if (!Array.isArray(x))
        return "La anticipación por fechas tiene que ser una lista.";
    const vistas = new Set();
    for (const [i, e] of x.entries()) {
        const fila = `Fila ${i + 1} de la anticipación por fechas`;
        if (!esFechaReal(e?.hasta))
            return `${fila}: falta la fecha o no es válida.`;
        if (diasValidos(e?.dias) === null)
            return `${fila}: los días tienen que ser un número de 0 en adelante.`;
        if (vistas.has(e.hasta))
            return `${fila}: la fecha ${fechaCorta(e.hasta)} está repetida.`;
        vistas.add(e.hasta);
    }
    return null;
}
/** Los días de anticipación que rigen para unas vacaciones que empiezan el `inicioISO`. */
export function anticipacionPara(inicioISO, escalones, base) {
    const e = normalizarEscalones(escalones).find((x) => inicioISO <= x.hasta);
    return e ? e.dias : Math.max(0, Math.floor(Number(base) || 0));
}
/** El primer día que hoy se puede pedir como inicio (mira hasta dos años; con la regla razonable aparece enseguida). */
export function primerInicioPosible(hoy, escalones, base) {
    for (let i = 0; i <= 2 * MAX_DIAS_ANTICIPACION; i++) {
        const d = sumarDias(hoy, i);
        if (i >= anticipacionPara(d, escalones, base))
            return d;
    }
    return sumarDias(hoy, MAX_DIAS_ANTICIPACION);
}
const dias = (n) => `${n} ${n === 1 ? "día" : "días"}`;
/** El texto del rechazo, o null si se puede pedir. Sólo para lo que la persona pide desde la app. */
export function errorDeAnticipacion(hoy, inicioISO, escalones, base) {
    const n = anticipacionPara(inicioISO, escalones, base);
    if (n <= 0 || diasHasta(hoy, inicioISO) >= n)
        return null;
    const esc = normalizarEscalones(escalones);
    const tramo = esc.find((x) => inicioISO <= x.hasta);
    const cual = esc.length === 0 ? "Las vacaciones se piden" : tramo ? `Las vacaciones que empiezan hasta el ${fechaCorta(tramo.hasta)} se piden` : `Las vacaciones que empiezan después del ${fechaCorta(esc[esc.length - 1].hasta)} se piden`;
    return `${cual} con al menos ${dias(n)} de anticipación: hoy, la primera fecha que se puede pedir es el ${fechaCorta(primerInicioPosible(hoy, escalones, base))}.`;
}
/** La regla entera en palabras, una línea por escalón, para la pantalla de Configuración. */
export function resumenDeAnticipacion(escalones, base) {
    const esc = normalizarEscalones(escalones);
    const b = Math.max(0, Math.floor(Number(base) || 0));
    const txt = (n) => (n > 0 ? `con ${dias(n)} de anticipación` : "sin anticipación mínima");
    if (esc.length === 0)
        return [b > 0 ? `Las vacaciones se piden ${txt(b)}.` : "Sin anticipación mínima: se pueden pedir para cualquier fecha desde hoy."];
    return [
        ...esc.map((e, i) => `${i === 0 ? "Hasta" : `Del ${fechaCorta(sumarDias(esc[i - 1].hasta, 1))} al`} ${i === 0 ? `el ${fechaCorta(e.hasta)}` : fechaCorta(e.hasta)}: ${txt(e.dias)}.`),
        `Desde el ${fechaCorta(sumarDias(esc[esc.length - 1].hasta, 1))} en adelante: ${txt(b)}.`,
    ];
}
