/**
 * ═══════════════════════════════════════════════════════════════════════
 * QUÉ SALE DEL OUTBOX A «Outbox_cancelados» (08/12/2026, pedido del usuario)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * «Que funcione para contratos, pedidos y vacaciones, que es todo lo que se manda a firmar». Un documento que todavía
 * no se mandó (sigue en el Outbox) y cuyo origen ya no va a firmarse sale de la cola del bot y se mueve a
 * «Outbox_cancelados», al lado del Outbox. Lo que ya está en Pendbox ya se mandó: no se toca.
 *
 * Cuándo es «cancelado», sin arriesgar nunca algo vivo:
 *   · Vacación / pedido / compensatorio: la solicitud o el pedido está rechazado, cancelado o ya no existe.
 *   · Contrato / release: su contrato quedó ANULADO. El anulado es una «lápida» sin fechas en el lugar que tenía el
 *     contrato (etapa 2b), así que se reconoce por la posición guardada al generar el documento y SÓLO si ninguna
 *     fila coincide por fechas. Si el contrato no se identifica con seguridad, no se toca.
 *   · Cualquier otra cosa (constancias de ARCA, recibos, archivos sin registro): no se toca.
 *
 * Regla pura; la usa `services/outboxCanceladosService.ts`.
 */
export type MotivoCancelado = "vacacion_no_vigente" | "pedido_no_vigente" | "compensatorio_no_vigente" | "contrato_anulado";
/** ¿El registro (`documentos_generados`) es de un contrato ANULADO? Ver arriba. */
export declare function contratoAnuladoDelRegistro(reg: {
    contrato?: {
        indice?: number | null;
        alta?: string;
        baja?: string;
        carga?: string;
    } | null;
} | null | undefined, contratos: any[] | null | undefined): boolean;
/** ¿Una solicitud o pedido (o su ausencia) ya no se va a firmar? */
export declare const registroNoVigente: (r: {
    status?: string | null;
} | null | undefined) => boolean;
