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
export declare const SIN_LIMITE = -1;
/** Tope del valor numérico (antes 30: a pedido, hasta un año). */
export declare const MAX_DIAS = 365;
export declare const esSinLimite: (v: unknown) => boolean;
/** `null` si el valor sirve (Libre, o un entero de 1 a 365); si no, por qué no. */
export declare function validarDias(v: unknown): string | null;
/** Lo que se guarda a partir de lo que escribió alguien: Libre queda Libre; un número se recorta a 1..365. */
export declare function normalizarDias(v: unknown, porDefecto: number): number;
export interface ConfigDiasDelProyecto {
    useGlobalConfig?: boolean | null;
    allowedPastDays?: number | null;
    allowedEditPastDays?: number | null;
}
/** La ventana de CARGA que rige en un proyecto: la global si hereda (o no tiene valor propio), si no la suya. */
export declare const diasDeCarga: (cfg: ConfigDiasDelProyecto | null | undefined, global: number) => number;
/** La ventana de EDICIÓN que rige en un proyecto, con la misma regla. */
export declare const diasDeEdicion: (cfg: ConfigDiasDelProyecto | null | undefined, global: number) => number;
/** «Libre», «1 día», «25 días». */
export declare const textoDias: (v: number) => string;
/** La ayuda de «Días Permitidos»: qué se puede reportar con ese valor. */
export declare const descripcionDeCarga: (v: number) => string;
/** La ayuda de «Días para Editar». */
export declare const descripcionDeEdicion: (v: number) => string;
/**
 * ¿Una novedad de hace `diasDesde` días (0 = hoy) sigue dentro de una ventana de `dias`? Con Libre, siempre. Con N,
 * hoy y los N-1 anteriores (la regla de siempre de la app: `diasDesde <= dias - 1`).
 */
export declare const dentroDeLaVentana: (diasDesde: number, dias: number) => boolean;
