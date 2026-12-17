/**
 * Los tipos de Configuración › Feriados. «No laborable» (Jueves Santo y los que decrete el Gobierno) y «Convencional»
 * (el 12 de agosto, Día del Trabajador de la Televisión, CCT 634/11) se sumaron el 15/12/2026 por el Banco de
 * Compensatorios: qué tipos generan compensatorio al trabajarlos se elige en su configuración.
 */
export const TIPOS_DE_FERIADO = ["Nacional", "Provincial", "Feriado Puente", "No laborable", "Convencional", "Otro"] as const;
export type TipoDeFeriado = (typeof TIPOS_DE_FERIADO)[number];

export const esTipoDeFeriado = (v: unknown): v is TipoDeFeriado => (TIPOS_DE_FERIADO as readonly string[]).includes(String(v ?? "").trim());
