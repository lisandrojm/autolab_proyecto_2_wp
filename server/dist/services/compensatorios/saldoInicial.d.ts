import { Types } from "mongoose";
/**
 * SALDO INICIAL DE UNA PLANILLA (18/12/2026, decisión del usuario): la planilla vale para los feriados hasta su
 * último día contado y los partes suman recién desde el siguiente. Antes se contaban dos veces: adentro del saldo
 * arrastrado y otra vez por el parte. El día va en `cubreFeriadosHasta`, en el movimiento que trajo el saldo, y no en
 * la configuración, porque sólo vale para quien estaba en la planilla. Los francos trabajados no los toca.
 */
/** De estas personas, las que ya tienen ese feriado adentro del saldo de la planilla. */
export declare function cubiertosPorSaldoInicial(tenantId: Types.ObjectId, userIds: string[], fecha: string): Promise<Set<string>>;
/**
 * Anula los feriados de los partes que la planilla ya contaba. Si alguno ya se había usado, lo tomado pasa a salir
 * de los otros días de la persona (el saldo inicial) en lugar de quedar colgado de un día anulado. Devuelve los que
 * anula (o anularía, en seco).
 */
export declare function absorberFeriadosDelSaldoInicial(tenantId: Types.ObjectId, userId: Types.ObjectId | string, hasta: string, opciones: {
    enSeco: boolean;
    motivo: string;
}): Promise<any[]>;
