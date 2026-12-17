/**
 * LOS «DÍAS PERMITIDOS» DE NOVEDADES, CON LA OPCIÓN «LIBRE» (30/11/2026, pedido del usuario).
 *
 * Dos ventanas, en días hacia atrás: hasta cuándo se puede CARGAR una novedad (`allowedPastDays`) y hasta cuándo
 * se puede EDITAR una ya cargada (`allowedEditPastDays`). Viven en la configuración global del tenant
 * (`ActivityLogGeneralConfig`) y, si el proyecto no hereda (`useGlobalConfig: false`), en `Project.activityLogConfig`.
 *
 * «LIBRE» (sin límite) SE GUARDA COMO -1. Por qué no `null`/`undefined`: en los proyectos esos valores ya significan
 * «no tiene valor propio, hereda la global» (`cfg.allowedPastDays ?? global`), y un cero significaba «ningún día».
 * -1 no se confunde con nada de eso y pasa por cualquier campo numérico existente sin migrar datos: los proyectos
 * con un número siguen igual.
 *
 * Puro: lo comparten el server (validación, cumplimiento), la pantalla de configuración y la app (carga y edición).
 */

export const SIN_LIMITE = -1;
/** Tope del valor numérico (antes 30: a pedido, hasta un año). */
export const MAX_DIAS = 365;

export const esSinLimite = (v: unknown): boolean => Number(v) === SIN_LIMITE;

/** `null` si el valor sirve (Libre, o un entero de 1 a 365); si no, por qué no. */
export function validarDias(v: unknown): string | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return "tiene que ser un número";
  if (v === SIN_LIMITE) return null;
  if (!Number.isInteger(v) || v < 1 || v > MAX_DIAS) return `tiene que ser Libre (-1) o un entero entre 1 y ${MAX_DIAS}`;
  return null;
}

/** Lo que se guarda a partir de lo que escribió alguien: Libre queda Libre; un número se recorta a 1..365. */
export function normalizarDias(v: unknown, porDefecto: number): number {
  const n = Number(v);
  if (n === SIN_LIMITE) return SIN_LIMITE;
  if (!Number.isFinite(n) || n < 1) return porDefecto;
  return Math.min(MAX_DIAS, Math.trunc(n));
}

export interface ConfigDiasDelProyecto {
  useGlobalConfig?: boolean | null;
  allowedPastDays?: number | null;
  allowedEditPastDays?: number | null;
}

/** La ventana de CARGA que rige en un proyecto: la global si hereda (o no tiene valor propio), si no la suya. */
export const diasDeCarga = (cfg: ConfigDiasDelProyecto | null | undefined, global: number): number => (cfg?.useGlobalConfig !== false ? global : (cfg?.allowedPastDays ?? global));

/** La ventana de EDICIÓN que rige en un proyecto, con la misma regla. */
export const diasDeEdicion = (cfg: ConfigDiasDelProyecto | null | undefined, global: number): number => (cfg?.useGlobalConfig !== false ? global : (cfg?.allowedEditPastDays ?? global));

/** «Libre», «1 día», «25 días». */
export const textoDias = (v: number): string => (esSinLimite(v) ? "Libre" : v === 1 ? "1 día" : `${v} días`);

/** La ayuda de «Días Permitidos»: qué se puede reportar con ese valor. */
export const descripcionDeCarga = (v: number): string => (esSinLimite(v) ? "Permite reportar cualquier fecha" : v <= 1 ? "Permite reportar sólo hoy" : `Permite reportar hoy y hasta los ${v - 1} días anteriores`);

/** La ayuda de «Días para Editar». */
export const descripcionDeEdicion = (v: number): string => (esSinLimite(v) ? "Se puede modificar una novedad de cualquier fecha" : v <= 1 ? "Se puede modificar sólo una novedad de hoy" : `Se puede modificar una novedad de hoy y de los ${v - 1} días anteriores`);

/**
 * ¿Una novedad de hace `diasDesde` días (0 = hoy) sigue dentro de una ventana de `dias`? Con Libre, siempre. Con N,
 * hoy y los N-1 anteriores (la regla de siempre de la app: `diasDesde <= dias - 1`).
 */
export const dentroDeLaVentana = (diasDesde: number, dias: number): boolean => esSinLimite(dias) || diasDesde <= dias - 1;
