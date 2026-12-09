import { getTenantDropboxConfig } from "./dropboxService.js";
import { type MotivoCancelado } from "../utils/outboxCancelados.js";
type TenantDropboxConfig = NonNullable<ReturnType<typeof getTenantDropboxConfig>>;
export declare const CARPETA_CANCELADOS = "Outbox_cancelados";
/**
 * LO CANCELADO SALE DEL OUTBOX (08/12/2026): contratos, vacaciones y pedidos —todo lo que se manda a firmar—. Qué es
 * «cancelado»: `utils/outboxCancelados.ts`. Cada documento cancelado que sigue en el Outbox sale de la cola del bot y
 * se mueve a «Outbox_cancelados», al lado del Outbox (se crea si no está). Corre en cada escaneo de Dropbox del tenant
 * (`estadoDropboxCronService.scanTenant`). `enSeco`: sólo dice qué movería.
 */
export declare function retirarCanceladosDelOutbox(tenantId: string, cfg: TenantDropboxConfig, opciones?: {
    enSeco?: boolean;
}): Promise<{
    archivo: string;
    codigo: string;
    motivo: MotivoCancelado;
    movido: boolean;
    error?: string;
}[]>;
export {};
