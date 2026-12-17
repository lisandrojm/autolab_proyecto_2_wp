import { diasHasta, esISO, fechaCorta, sumarDias } from "../planVacaciones/fechas.js";

/**
 * ANTICIPACIÓN MÍNIMA POR FECHAS (08/12/2026, pedido del usuario): con cuántos días de anticipación se piden las
 * vacaciones, en escalones según el DÍA EN QUE SE HACE EL PEDIDO. Pensado para una temporada que arranca tarde:
 *
 *   · pedidos hechos hasta el 31/12/2026 → 7 días antes;
 *   · pedidos hechos hasta el 30/01/2027 → 15 días antes;
 *   · de ahí en adelante → 30 días antes (la «Anticipación mínima» de siempre, `anticipacionMinimaDias`).
 *
 * POR QUÉ EL DÍA DEL PEDIDO Y NO EL DE INICIO (08/12/2026): la primera versión miraba la fecha de inicio de las
 * vacaciones, y así cada escalón que sube abre un HUECO: el 10/01, con «inicio hasta el 30/1 → 15 días, después
 * 30», se podía empezar del 25/1 al 30/1, NO del 31/1 al 8/2, y sí desde el 9/2. Mirando el día del pedido, hoy rige
 * un solo número para cualquier fecha de inicio: todo lo que está a esa distancia o más se puede pedir.
 *
 * Rige el PRIMER escalón (ordenados por fecha) cuya fecha «hasta» es igual o posterior a hoy; si ninguno, la base.
 * Sin escalones es exactamente la regla de antes. Fechas completas (con año): es una regla de temporada.
 *
 * Reglas puras, compartidas por el server (que frena el pedido) y la pantalla de Configuración (que la explica).
 */

export interface EscalonAnticipacion {
  /** "YYYY-MM-DD": los pedidos hechos hasta este día, incluido. */
  hasta: string;
  /** Días de anticipación entre el día del pedido y el primer día de vacaciones. */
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

/** El escalón que rige para un pedido hecho el `hoy`, o null si rige la base. */
const escalonDe = (hoy: string, escalones: EscalonAnticipacion[] | undefined) => normalizarEscalones(escalones).find((x) => hoy <= x.hasta) || null;

/** Los días de anticipación que rigen para un pedido hecho el `hoy` (para cualquier fecha de inicio). */
export function anticipacionPara(hoy: string, escalones: EscalonAnticipacion[] | undefined, base: number | undefined): number {
  const e = escalonDe(hoy, escalones);
  return e ? e.dias : Math.max(0, Math.floor(Number(base) || 0));
}

/** El primer día que hoy se puede pedir como inicio. */
export function primerInicioPosible(hoy: string, escalones: EscalonAnticipacion[] | undefined, base: number | undefined): string {
  return sumarDias(hoy, anticipacionPara(hoy, escalones, base));
}

const dias = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;

/** El texto del rechazo, o null si se puede pedir. Sólo para lo que la persona pide desde la app. */
export function errorDeAnticipacion(hoy: string, inicioISO: string, escalones: EscalonAnticipacion[] | undefined, base: number | undefined): string | null {
  const n = anticipacionPara(hoy, escalones, base);
  if (n <= 0 || diasHasta(hoy, inicioISO) >= n) return null;
  const e = escalonDe(hoy, escalones);
  const cuando = e ? `Hasta el ${fechaCorta(e.hasta)} las vacaciones se piden` : "Las vacaciones se piden";
  return `${cuando} con al menos ${dias(n)} de anticipación: hoy, la primera fecha que se puede pedir es el ${fechaCorta(primerInicioPosible(hoy, escalones, base))}.`;
}

/**
 * EL AVISO PARA LA PERSONA (08/12/2026, pedido del usuario: «que sea un aviso con un SweetAlert para la gente»): lo que
 * rige HOY (días y primera fecha que puede pedir) y los cambios que vienen, en el orden en que llegan. null si hoy no
 * hay anticipación y tampoco va a haber.
 */
export function avisoDeAnticipacion(hoy: string, escalones: EscalonAnticipacion[] | undefined, base: number | undefined): { dias: number; primera: string; proximos: { desde: string; dias: number }[]; firma: string } | null {
  const esc = normalizarEscalones(escalones);
  const b = Math.max(0, Math.floor(Number(base) || 0));
  const dias = anticipacionPara(hoy, esc, b);
  const proximos: { desde: string; dias: number }[] = [];
  let anterior = dias;
  for (const [i, e] of esc.entries()) {
    if (e.hasta < hoy) continue;
    const siguiente = i + 1 < esc.length ? esc[i + 1].dias : b;
    if (siguiente !== anterior) proximos.push({ desde: sumarDias(e.hasta, 1), dias: siguiente });
    anterior = siguiente;
  }
  if (dias <= 0 && proximos.every((p) => p.dias <= 0)) return null;
  return { dias, primera: primerInicioPosible(hoy, esc, b), proximos, firma: `${dias}|${proximos.map((p) => `${p.desde}:${p.dias}`).join(",")}` };
}

/** La regla entera en palabras, una línea por escalón, para la pantalla de Configuración. */
export function resumenDeAnticipacion(escalones: EscalonAnticipacion[] | undefined, base: number | undefined): string[] {
  const esc = normalizarEscalones(escalones);
  const b = Math.max(0, Math.floor(Number(base) || 0));
  const txt = (n: number) => (n > 0 ? `${dias(n)} de anticipación` : "sin anticipación mínima");
  if (esc.length === 0) return [b > 0 ? `Las vacaciones se piden con ${txt(b)}.` : "Sin anticipación mínima: se pueden pedir para cualquier fecha desde hoy."];
  return [
    ...esc.map((e, i) => `Pedidos hechos ${i === 0 ? `hasta el ${fechaCorta(e.hasta)}` : `del ${fechaCorta(sumarDias(esc[i - 1].hasta, 1))} al ${fechaCorta(e.hasta)}`}: ${txt(e.dias)}.`),
    `Pedidos hechos desde el ${fechaCorta(sumarDias(esc[esc.length - 1].hasta, 1))}: ${txt(b)}.`,
  ];
}
