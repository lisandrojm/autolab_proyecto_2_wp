import { Types } from "mongoose";
/**
 * BANCO DE COMPENSATORIOS (15/12/2026): la tarea diaria.
 *   1. VENCE lo que pasó su fecha: un movimiento EXPIRATION por el restante de cada lote y el lote a EXPIRED.
 *   2. AVISA a la persona y al coordinador del proyecto cuando a un lote le quedan 60 / 30 días (configurable),
 *      una vez por umbral (`alertas` del lote).
 *   3. El día 1 de cada mes, RESUMEN al admin con los totales por proyecto.
 */
export declare const NOVEDAD_COMPENSATORIO_POR_VENCER = "compensatorio_por_vencer";
export declare const NOVEDAD_COMPENSATORIO_RESUMEN = "compensatorio_resumen_mensual";
export declare function vencerLotes(tenantId: Types.ObjectId, hoy: string): Promise<number>;
export declare function avisarPorVencer(tenantId: Types.ObjectId, hoy: string, umbrales: number[]): Promise<number>;
/** Totales por proyecto: saldo disponible y lo que vence en los próximos 60 días. */
export declare function totalesPorProyecto(tenantId: Types.ObjectId, hoy: string): Promise<{
    projectId: string;
    proyecto: any;
    saldo: number;
    porVencer: number;
    personas: number;
}[]>;
export declare function tareaDiaria(tenantId: Types.ObjectId, hoy?: string): Promise<{
    vencidos: number;
    avisos: number;
    resumen: boolean;
}>;
export declare function initCompensatoriosScheduler(): void;
