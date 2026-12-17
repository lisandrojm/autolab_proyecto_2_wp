import { Types } from "mongoose";
/**
 * BANCO DE COMPENSATORIOS (15/12/2026): importación inicial de los saldos que ya se llevaban en planillas.
 * Cada fila = un ajuste manual + ya validado, que vence el 31/03 del año siguiente a su fecha (hoy si no tiene).
 * La persona se busca por CUIL, DNI o email. En seco devuelve la vista previa; aplicar no duplica si se vuelve
 * a subir el mismo archivo (`claveOrigen` = huella del archivo + fila).
 */
export declare const COLUMNAS_IMPORTACION: string[];
export declare function plantillaImportacion(): Buffer;
export interface FilaImportada {
    fila: number;
    persona: string | null;
    userId: string | null;
    dias: number | null;
    fecha: string | null;
    vencimiento: string | null;
    comentario: string;
    error: string | null;
    yaImportada?: boolean;
}
export declare function importarSaldos(tenantId: Types.ObjectId, archivo: Buffer, opciones: {
    enSeco: boolean;
    actorId: string;
}): Promise<{
    enSeco: boolean;
    importacionId: string;
    total: number;
    validas: number;
    conError: number;
    yaImportadas: number;
    dias: number;
    filas: FilaImportada[];
}>;
