/**
 * Los tipos de Configuración › Feriados. «No laborable» (Jueves Santo y los que decrete el Gobierno) y «Convencional»
 * (el 12 de agosto, Día del Trabajador de la Televisión, CCT 634/11) se sumaron el 15/12/2026 por el Banco de
 * Compensatorios: qué tipos generan compensatorio al trabajarlos se elige en su configuración.
 */
export declare const TIPOS_DE_FERIADO: readonly ["Nacional", "Provincial", "Feriado Puente", "No laborable", "Convencional", "Otro"];
export type TipoDeFeriado = (typeof TIPOS_DE_FERIADO)[number];
export declare const esTipoDeFeriado: (v: unknown) => v is TipoDeFeriado;
