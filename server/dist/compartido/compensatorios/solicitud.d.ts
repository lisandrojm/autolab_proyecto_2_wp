import { type LoteConRestante } from "./reglas.js";
/**
 * BANCO DE COMPENSATORIOS (15/12/2026): las reglas de una solicitud (CCT 634/11 + configuración del tenant).
 * Las usan el server (decide) y la app (avisa antes de mandar). Fechas ISO `YYYY-MM-DD`.
 *
 *   · Aviso mínimo: el primer día, al menos N días corridos después de hoy (7 por defecto).
 *   · Bloques de hasta N días corridos seguidos (7 por defecto). Puede pedir varios bloques sueltos.
 *   · Saldo: cada día tiene que salir de un lote ya usable ese día (desde la semana siguiente a generarlo) y no
 *     vencido. Se simula el FIFO día por día.
 *   · Sin superponerse con vacaciones ni con otra solicitud de compensatorio.
 *   · Compañeros de la misma área con compensatorio aprobado ese día: AVISO, no bloquea.
 */
export interface ConfigSolicitud {
    avisoMinimoDias: number;
    maximoContinuoDias: number;
}
export interface RevisionSolicitud {
    errores: string[];
    avisos: string[];
    fechas: string[];
}
export declare function normalizarFechas(fechas: string[]): string[];
/** Los bloques de días corridos seguidos. */
export declare function bloquesDe(fechas: string[]): string[][];
export declare function revisarSolicitud(entrada: {
    fechas: string[];
    hoy: string;
    config: ConfigSolicitud;
    lotes: LoteConRestante[];
    /** Días de otras solicitudes que esperan aprobación: ya apartan su saldo (18/12/2026). */
    reservadas?: string[];
    /** Días que ya ocupa otra cosa: fecha → qué (vacaciones, otra solicitud). */
    ocupadas?: Record<string, string>;
    /** Compañeros con compensatorio aprobado: fecha → nombres. */
    companieros?: Record<string, string[]>;
}, opciones?: {
    ignorarAviso?: boolean;
}): RevisionSolicitud;
/** ¿Todavía la puede cancelar quien la pidió? Hasta N días antes del primer día (0 = hasta el día anterior). */
export declare function puedeCancelarLaPersona(fechas: string[], hoy: string, hastaDiasAntes: number): boolean;
