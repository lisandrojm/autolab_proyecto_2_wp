import { esSinLimite } from "../compartido/diasPermitidos.js";
/**
 * Comportamiento (decisión de producto): intersectar con los días del turno.
 * Los feriados NO se excluyen (04/12/2026, pedido del usuario): en un feriado se trabaja y se carga la
 * novedad como cualquier día (la app sólo pasa las extras al 100%), así que Cumplimiento de supervisores
 * tiene que mostrar ese día como esperado. Antes el 23/11 (Soberanía Nacional) quedaba en gris, sin estado.
 */
export const INTERSECT_SHIFT_DAYS = true;
export const EXCLUDE_HOLIDAYS = false;
/** Día de la semana (0=Dom .. 6=Sáb) de un "YYYY-MM-DD", sin drift de timezone. */
export function weekdayOf(dateStr) {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(y, m - 1, d).getDay();
}
/** Suma `n` días a un "YYYY-MM-DD" y devuelve otro "YYYY-MM-DD". */
export function addDaysStr(dateStr, n) {
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(y, m - 1, d + n);
    const yy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    const dd = String(dt.getDate()).padStart(2, "0");
    return `${yy}-${mm}-${dd}`;
}
/** Lista inclusiva de "YYYY-MM-DD" entre from..to (string-safe). */
export function eachDateStr(from, to) {
    const out = [];
    if (!from || !to || from > to)
        return out;
    let cur = from;
    // guard para no colgar en rangos absurdos
    for (let i = 0; i < 1000 && cur <= to; i++) {
        out.push(cur);
        cur = addDaysStr(cur, 1);
    }
    return out;
}
/** Resuelve un schedule a los índices de día de semana permitidos. */
export function resolveScheduleDays(type, days) {
    if (Array.isArray(days) && days.length > 0)
        return days;
    if (type === "daily")
        return [0, 1, 2, 3, 4, 5, 6];
    if (type === "workdays")
        return [1, 2, 3, 4, 5];
    return []; // custom sin days => nada esperado
}
/** Normaliza un `Date` (o string) de feriado a "YYYY-MM-DD" (UTC slice, consistente). */
export function holidayToDateStr(d) {
    if (typeof d === "string")
        return d.slice(0, 10);
    return new Date(d).toISOString().slice(0, 10);
}
/**
 * Expande el schedule (∩ shiftDays, − feriados sólo si EXCLUDE_HOLIDAYS) a fechas concretas dentro de [from, to],
 * sin días futuros. Mirror server-side de `isDayInFrequency` del mobile.
 */
export function expandExpectedDates(opts) {
    const { from, to, scheduleType, scheduleDays, shiftDays, holidays, excludeFuture = true, today } = opts;
    const scheduleSet = new Set(resolveScheduleDays(scheduleType, scheduleDays));
    if (scheduleSet.size === 0)
        return [];
    let allowed = scheduleSet;
    if (INTERSECT_SHIFT_DAYS && Array.isArray(shiftDays) && shiftDays.length > 0) {
        allowed = new Set([...scheduleSet].filter((d) => shiftDays.includes(d)));
    }
    if (allowed.size === 0)
        return [];
    const cutoff = excludeFuture ? (today || todayStr()) : to;
    const effectiveTo = to < cutoff ? to : cutoff;
    return eachDateStr(from, effectiveTo).filter((dateStr) => {
        if (!allowed.has(weekdayOf(dateStr)))
            return false;
        if (EXCLUDE_HOLIDAYS && holidays && holidays.has(dateStr))
            return false;
        return true;
    });
}
export function computeOpenWindow(opts) {
    const { scheduleType, scheduleDays, allowedPastDays } = opts;
    const out = new Set();
    const days = resolveScheduleDays(scheduleType, scheduleDays);
    const hoy = opts.today || todayStr();
    // «LIBRE» (30/11/2026): cualquier día esperado por el schedule, de hoy para atrás, sigue abierto.
    if (days.length > 0 && esSinLimite(allowedPastDays))
        return { ilimitada: true, has: (fecha) => fecha <= hoy && days.includes(weekdayOf(fecha)) };
    if (days.length === 0 || !allowedPastDays || allowedPastDays <= 0)
        return { ilimitada: false, has: () => false };
    let cur = hoy;
    const maxSearch = Math.max(30, allowedPastDays * 10);
    for (let i = 0; i < maxSearch && out.size < allowedPastDays; i++) {
        if (days.includes(weekdayOf(cur)))
            out.add(cur);
        cur = addDaysStr(cur, -1);
    }
    return { ilimitada: false, has: (fecha) => out.has(fecha) };
}
/** "YYYY-MM-DD" de hoy en horario local del server. */
export function todayStr() {
    const dt = new Date();
    const yy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    const dd = String(dt.getDate()).padStart(2, "0");
    return `${yy}-${mm}-${dd}`;
}
