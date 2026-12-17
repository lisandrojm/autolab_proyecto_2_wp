/**
 * Utilidades de fechas para el cálculo de "días esperados" de novedades.
 *
 * IMPORTANTE (timezone): las fechas de novedad se guardan como strings "YYYY-MM-DD".
 * NUNCA usar `new Date("YYYY-MM-DD")` para obtener el día de la semana (se parsea en UTC
 * y da off-by-one en zonas negativas como AR). Siempre construir la fecha en horario local
 * con `new Date(y, m-1, d)`, igual que hace el mobile (`day.getDay()`).
 */
export type ScheduleType = "daily" | "workdays" | "custom";
/**
 * Comportamiento (decisión de producto): intersectar con los días del turno.
 * Los feriados NO se excluyen (04/12/2026, pedido del usuario): en un feriado se trabaja y se carga la
 * novedad como cualquier día (la app sólo pasa las extras al 100%), así que Cumplimiento de supervisores
 * tiene que mostrar ese día como esperado. Antes el 23/11 (Soberanía Nacional) quedaba en gris, sin estado.
 */
export declare const INTERSECT_SHIFT_DAYS = true;
export declare const EXCLUDE_HOLIDAYS = false;
/** Día de la semana (0=Dom .. 6=Sáb) de un "YYYY-MM-DD", sin drift de timezone. */
export declare function weekdayOf(dateStr: string): number;
/** Suma `n` días a un "YYYY-MM-DD" y devuelve otro "YYYY-MM-DD". */
export declare function addDaysStr(dateStr: string, n: number): string;
/** Lista inclusiva de "YYYY-MM-DD" entre from..to (string-safe). */
export declare function eachDateStr(from: string, to: string): string[];
/** Resuelve un schedule a los índices de día de semana permitidos. */
export declare function resolveScheduleDays(type?: ScheduleType, days?: number[]): number[];
/** Normaliza un `Date` (o string) de feriado a "YYYY-MM-DD" (UTC slice, consistente). */
export declare function holidayToDateStr(d: Date | string): string;
export interface ExpandOptions {
    from: string;
    to: string;
    scheduleType?: ScheduleType;
    scheduleDays?: number[];
    /** Días del turno; si se provee y INTERSECT_SHIFT_DAYS, se intersecta con el schedule. */
    shiftDays?: number[];
    /** Set de "YYYY-MM-DD" a excluir (feriados). */
    holidays?: Set<string>;
    /** Excluir días futuros (default true). `today` inclusive. */
    excludeFuture?: boolean;
    /** "YYYY-MM-DD" de hoy (inyectable para tests). */
    today?: string;
}
/**
 * Expande el schedule (∩ shiftDays, − feriados sólo si EXCLUDE_HOLIDAYS) a fechas concretas dentro de [from, to],
 * sin días futuros. Mirror server-side de `isDayInFrequency` del mobile.
 */
export declare function expandExpectedDates(opts: ExpandOptions): string[];
/**
 * Ventana de carga: los últimos `allowedPastDays` días ESPERADOS (según el schedule del
 * proyecto) contando hacia atrás desde hoy (hoy inclusive si es día esperado).
 *
 * Réplica exacta del criterio del mobile (`isDayAllowedForReporting`): la ventana NO son
 * N días corridos, son los últimos N días de reporte activos.
 */
/** Los días en que todavía se puede cargar: una lista cerrada, o «cualquier día esperado hasta hoy» con Libre. */
export interface VentanaDeCarga {
    has(fecha: string): boolean;
    /** Con «Libre» (sin límite de días hacia atrás): no hay lista que enumerar. */
    ilimitada: boolean;
}
export declare function computeOpenWindow(opts: {
    scheduleType?: ScheduleType;
    scheduleDays?: number[];
    /** Días hacia atrás, o `SIN_LIMITE` (-1) = Libre. */
    allowedPastDays: number;
    today?: string;
}): VentanaDeCarga;
/** "YYYY-MM-DD" de hoy en horario local del server. */
export declare function todayStr(): string;
