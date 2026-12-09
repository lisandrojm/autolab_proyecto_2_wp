import { Types } from "mongoose";
import { getTenantDropboxConfig } from "./dropboxService.js";
type TenantDropboxConfig = NonNullable<ReturnType<typeof getTenantDropboxConfig>>;
import type { EntidadFirma } from "../compartido/firmaDocumentos.js";
/**
 * ═══════════════════════════════════════════════════════════════════════
 * FIRMA DE VACACIONES Y PEDIDOS POR DROPBOX SIGN (parte B, 08/12/2026)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Pedido del usuario: «para Firma pendiente, Firma enviada y Disponible deben ser exactamente las mismas carpetas de
 * Dropbox Sign, ya que todo corre por Dropbox Sign». Las mismas que contratos, sin carpetas nuevas:
 *
 *   Outbox                → Firma pendiente  (signatureStatus «pending»)   — al aprobar se sube el PDF acá.
 *   Pendbox               → Firma enviada    («sent»)                      — el aviso de Dropbox Sign lo movió acá.
 *   Requested signatures  → Disponible       («signed»)                    — volvió firmado: lo mismo que «Firmado».
 *
 * APAGADO POR DEFECTO, un interruptor por entidad (`firmaPorDropboxSign` en VacationConfig / OrderGeneralConfig).
 * Apagado, todo sigue como antes: al aprobar queda «enviada» y la firma se marca a mano.
 *
 * Cómo se reconoce cada archivo: por su código (`ID-…`, como contratos y recibos). Al subirlo, el registro del código
 * (`documentos_generados`) queda con `clase` «vacacion»/«pedido» y `refId` = la solicitud o el pedido. Con esa clase el
 * circuito de contratos lo deja pasar sin tocar ningún contrato (`esDocumentoDelContrato`).
 */
export declare const CLASES_FIRMA: Record<EntidadFirma, string>;
/** ¿Está prendida la firma por Dropbox Sign para esa entidad en el tenant? */
export declare function firmaPorDropboxSignActiva(tenantId: any, entidad: EntidadFirma): Promise<boolean>;
/** ¿Ya subió este circuito el documento de esa solicitud o pedido? (para no mandar dos copias al Outbox). */
export declare function yaEnDropboxSign(entidad: EntidadFirma, registro: any): Promise<boolean>;
/**
 * SUBE EL PDF AL OUTBOX y deja la solicitud o el pedido en «Firma pendiente». Lanza si no se puede (sin PDF, sin
 * Dropbox conectado, sin Outbox configurado, el archivo no tiene código): quien llama decide qué hacer (al aprobar,
 * se sigue con la firma manual de siempre).
 */
export declare function enviarAOutbox(entidad: EntidadFirma, registro: any): Promise<{
    archivo: string;
    codigo: string;
}>;
/**
 * AL APROBAR (lo llaman las rutas de aprobación): con el interruptor prendido, sube al Outbox. Si no se puede, queda la
 * firma manual de siempre («enviada») y se anota por qué. Devuelve true si quedó en el Outbox.
 */
export declare function alAprobarConFirma(entidad: EntidadFirma, registro: any): Promise<boolean>;
/** Pendbox: Dropbox Sign ya lo mandó. «Firma pendiente» → «Firma enviada». Idempotente. */
export declare function marcarEnviado(doc: {
    clase?: string | null;
    refId?: any;
}): Promise<string>;
/**
 * Requested signatures: volvió firmado. Lo mismo que «Firmado» a mano (rutas mark-signed): la vacación pasa los días a
 * tomados; el pedido aplica el cambio de turno si corresponde. Idempotente.
 */
export declare function marcarFirmado(doc: {
    clase?: string | null;
    refId?: any;
}): Promise<string>;
/**
 * EL BARRIDO (lo llama el escaneo de Dropbox de cada tenant): mira Pendbox y Requested signatures y, por el código de
 * cada archivo, avanza las solicitudes y pedidos que subió este circuito. Va aparte del escaneo de contratos (que sólo
 * mira archivos con un contrato candidato), así que no depende de que la persona tenga contratos en curso.
 */
export declare function barrerFirmaVacacionesPedidos(tenantId: string, cfg: TenantDropboxConfig): Promise<{
    enviados: number;
    firmados: number;
}>;
/** La empresa por defecto (la del contrato) y las que se pueden elegir (las del proyecto). */
export declare function empresasDelDocumento(userId: any): Promise<{
    porDefecto: string | null;
    opciones: {
        id: string;
        label: string;
    }[];
}>;
/**
 * GENERA (o vuelve a generar) EL PDF con la empresa elegida —sin elegir, la del contrato—. No con el documento ya en
 * Dropbox Sign: el que se firma es el que se mandó. Deja el anterior borrado del disco.
 */
export declare function generarDocumento(entidad: EntidadFirma, registro: any, empresaId?: string | null): Promise<string>;
/** Lo aprobado que requiere firma, no está firmado y todavía no entró a Dropbox Sign (la bandeja «Generar documentos»). */
export declare function paraGenerar(tid: Types.ObjectId, entidad: EntidadFirma): Promise<any[]>;
/**
 * LA AUTOMATIZACIÓN (la misma «Generación y envío automáticos de documentos» de contratos, con su interruptor y su
 * frecuencia): a lo que está en «Generar documentos» le genera el PDF si no lo tiene (empresa del contrato) y lo
 * manda al Outbox. Todo va a la misma cola de Dropbox Sign que contratos; cada archivo tiene su código, no se pisan.
 */
export declare function generarYEnviarPendientes(tid: Types.ObjectId, log: (l: string) => void, escribir?: boolean): Promise<{
    revisados: number;
    generados: number;
    enviados: number;
    errores: {
        persona: string;
        proyecto: string;
        motivo: string;
    }[];
}>;
/**
 * LO QUE SE PERDIÓ VUELVE A «GENERAR DOCUMENTOS» (09/12/2026, caso DEM-VAC-000038: el archivo se borró del Outbox y la
 * solicitud quedó trabada en «Firma pendiente», fuera de Generar documentos y con su lugar en la cola del bot). Un
 * documento del circuito cuya solicitud o pedido sigue esperando firma, y que no está en Outbox, Pendbox ni Requested
 * signatures, sale de la cola y su registro se suelta: vuelve a aparecer en Generar documentos para generarlo de nuevo.
 * Con 15 minutos de gracia desde que se subió, para no confundir un movimiento en curso con una pérdida.
 */
export declare function liberarPerdidos(tenantId: string, cfg: TenantDropboxConfig): Promise<number>;
/** «Eliminar y volver a generar», como en contratos: borra el PDF generado (no con el documento ya en Dropbox Sign). */
export declare function quitarDocumento(entidad: EntidadFirma, registro: any): Promise<void>;
export {};
