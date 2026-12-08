import { diasHasta, esISO, fechaCorta, sumarDias } from "../planVacaciones/fechas.js";

/**
 * ANTICIPACIÓN MÍNIMA POR FECHAS (08/12/2026, pedido del usuario): con cuántos días de anticipación se piden las
 * vacaciones, en escalones según la FECHA DE INICIO de las vacaciones. Por ejemplo:
 *
 *   · las que empiezan hasta el 31/12/2026 → 7 días antes;
 *   · las que empiezan hasta el 30/01/2027 → 15 días antes;
 *   · de ahí en adelante → 30 días antes (la «Anticipación mínima» de siempre, `anticipacionMinimaDias`).
 *
 * Rige el PRIMER escalón (ordenados por fecha) cuya fecha «hasta» es igual o posterior al inicio; si ninguno, la
 * base. Sin escalones es exactamente la regla de antes. Fechas completas (con año), en "YYYY-MM-DD": es una regla
 * de temporada, no se repite sola cada año.
 *
 * Reglas puras, compartidas por el server (que frena el pedido) y la pantalla de Configuración (que la explica).
 */

export interface EscalonAnticipacion {
  /** "YYYY-MM-DD": las vacaciones que empiezan hasta este día, incluido. */
  hasta: string;
  /** Días de anticipación entre hoy y el primer día de vacaciones. */
  dias: number;
}

export const MAX_DIAS_ANTICIPACION = 365;

const esFechaReal = (v: unknown): v is string => {
  if (!esISO(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

const diasValidos = (v: unknown): number | null => {
  const n = Number(v);
  if (v === null || v === undefined || v === "" || !Number.isFinite(n) || n < 0) return null;
  return Math.min(MAX_DIAS_ANTICIPACION, Math.floor(n));
};

/** Lo que llega de la pantalla o de la base: descarta filas incompletas, ordena por fecha y, con fechas repetidas, gana la última. */
export function normalizarEscalones(x: unknown): EscalonAnticipacion[] {
  if (!Array.isArray(x)) return [];
  const porFecha = new Map<string, number>();
  for (const e of x as any[]) {
    const dias = diasValidos(e?.dias);
    if (!esFechaReal(e?.hasta) || dias === null) continue;
    porFecha.set(e.hasta, dias);
  }
  return [...porFecha.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([hasta, dias]) => ({ hasta, dias }));
}

/** Qué fila está mal, para que la pantalla no guarde en silencio menos de lo que se ve. null si están todas bien. */
export function errorDeEscalones(x: unknown): string | null {
  if (x === undefined || x === null) return null;
  if (!Array.isArray(x)) return "La anticipación por fechas tiene que ser una lista.";
  const vistas = new Set<string>();
  for (const [i, e] of (x as any[]).entries()) {
    const fila = `Fila ${i + 1} de la anticipación por fechas`;
    if (!esFechaReal(e?.hasta)) return `${fila}: falta la fecha o no es válida.`;
    if (diasValidos(e?.dias) === null) return `${fila}: los días tienen que ser un número de 0 en adelante.`;
    if (vistas.has(e.hasta)) return `${fila}: la fecha ${fechaCorta(e.hasta)} está repetida.`;
    vistas.add(e.hasta);
  }
  return null;
}

/** Los días de anticipación que rigen para unas vacaciones que empiezan el `inicioISO`. */
export function anticipacionPara(inicioISO: string, escalones: EscalonAnticipacion[] | undefined, base: number | undefined): number {
  const e = normalizarEscalones(escalones).find((x) => inicioISO <= x.hasta);
  return e ? e.dias : Math.max(0, Math.floor(Number(base) || 0));
}

/** El primer día que hoy se puede pedir como inicio (mira hasta dos años; con la regla razonable aparece enseguida). */
export function primerInicioPosible(hoy: string, escalones: EscalonAnticipacion[] | undefined, base: number | undefined): string {
  for (let i = 0; i <= 2 * MAX_DIAS_ANTICIPACION; i++) {
    const d = sumarDias(hoy, i);
    if (i >= anticipacionPara(d, escalones, base)) return d;
  }
  return sumarDias(hoy, MAX_DIAS_ANTICIPACION);
}

const dias = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;

/** El texto del rechazo, o null si se puede pedir. Sólo para lo que la persona pide desde la app. */
export function errorDeAnticipacion(hoy: string, inicioISO: string, escalones: EscalonAnticipacion[] | undefined, base: number | undefined): string | null {
  const n = anticipacionPara(inicioISO, escalones, base);
  if (n <= 0 || diasHasta(hoy, inicioISO) >= n) return null;
  const esc = normalizarEscalones(escalones);
  const tramo = esc.find((x) => inicioISO <= x.hasta);
  const cual = esc.length === 0 ? "Las vacaciones se piden" : tramo ? `Las vacaciones que empiezan hasta el ${fechaCorta(tramo.hasta)} se piden` : `Las vacaciones que empiezan después del ${fechaCorta(esc[esc.length - 1].hasta)} se piden`;
  return `${cual} con al menos ${dias(n)} de anticipación: hoy, la primera fecha que se puede pedir es el ${fechaCorta(primerInicioPosible(hoy, escalones, base))}.`;
}

/** La regla entera en palabras, una línea por escalón, para la pantalla de Configuración. */
export function resumenDeAnticipacion(escalones: EscalonAnticipacion[] | undefined, base: number | undefined): string[] {
  const esc = normalizarEscalones(escalones);
  const b = Math.max(0, Math.floor(Number(base) || 0));
  const txt = (n: number) => (n > 0 ? `con ${dias(n)} de anticipación` : "sin anticipación mínima");
  if (esc.length === 0) return [b > 0 ? `Las vacaciones se piden ${txt(b)}.` : "Sin anticipación mínima: se pueden pedir para cualquier fecha desde hoy."];
  return [
    ...esc.map((e, i) => `${i === 0 ? "Hasta" : `Del ${fechaCorta(sumarDias(esc[i - 1].hasta, 1))} al`} ${i === 0 ? `el ${fechaCorta(e.hasta)}` : fechaCorta(e.hasta)}: ${txt(e.dias)}.`),
    `Desde el ${fechaCorta(sumarDias(esc[esc.length - 1].hasta, 1))} en adelante: ${txt(b)}.`,
  ];
}
