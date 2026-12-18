import { Document, Model, Types } from "mongoose";
/**
 * BANCO DE COMPENSATORIOS (15/12/2026): los parámetros de cada tenant (uno por tenant, como `VacationConfig`).
 * Los defaults son los del CCT 634/11: vence el 31/03 del año siguiente, 7 días de aviso, bloques de hasta 7 días.
 */
export interface IConfigCompensatorios extends Document {
    tenantId: Types.ObjectId;
    vencimiento: {
        dia: number;
        mes: number;
    };
    avisoMinimoDias: number;
    maximoContinuoDias: number;
    generaPorFranco: boolean;
    diasPorFeriado: number;
    diasPorFranco: number;
    /** Los tipos de Configuración › Feriados que generan compensatorio al trabajarlos. */
    tiposDeFeriadoQueGeneran: string[];
    /** Umbrales de aviso de vencimiento, en días (60 y 30). */
    alertasVencimientoDias: number[];
    /** El colaborador puede cancelar su solicitud aprobada hasta N días antes del primer día (0 = hasta el día anterior). */
    cancelacionHastaDiasAntes: number;
    /** La solicitud aprobada lleva un documento para firmar (18/12/2026), con la plantilla «compensatorio» o la de `pdfId`. */
    requiereFirma: boolean;
    pdfId?: string | null;
    /** Al aprobar, el documento va solo al Outbox de Dropbox Sign (Configuración › Compensatorios › Estados de firma). */
    firmaPorDropboxSign?: boolean;
    secuenciaSolicitudes: number;
    /** El último mes («AAAA-MM») en que se mandó el resumen mensual al admin. */
    ultimoResumenMensual?: string | null;
    createdAt: Date;
    updatedAt: Date;
}
interface IConfigCompensatoriosModel extends Model<IConfigCompensatorios> {
    getOrCreateDefault(tenantId: Types.ObjectId | string): Promise<IConfigCompensatorios>;
    siguienteNumero(tenantId: Types.ObjectId | string): Promise<number>;
}
export declare const TIPOS_DE_FERIADO_QUE_GENERAN_POR_DEFECTO: string[];
export declare const ConfigCompensatorios: IConfigCompensatoriosModel;
export {};
