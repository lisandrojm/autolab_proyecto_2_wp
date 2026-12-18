import { IOrder } from "../models/Order.js";
import { IOrderConfig } from "../models/OrderConfig.js";
import { IPdf } from "../models/Pdf.js";
import { IUser } from "../models/User.js";
import { IVacation } from "../models/Vacation.js";
export declare function generatePreviewPDF(content: string, code: string, tenantId: string, isGlobalPreview?: boolean, title?: string, pdfText?: string, usaMembrete?: boolean): Promise<Buffer>;
interface GeneratePdfResult {
    pdfUrl: string;
    success: boolean;
    error?: string;
}
export declare function generateOrderPDF(order: IOrder, category: IOrderConfig, template: IPdf, user: IUser, tenantId: string, tenantName: string, empresaIdOverride?: string): Promise<GeneratePdfResult>;
export declare function generateVacationPDF(vacation: IVacation, template: IPdf, user: IUser, tenantId: string, tenantName: string, vacationNumber: string, empresaIdOverride?: string): Promise<GeneratePdfResult>;
/** EL DOCUMENTO DE UNA SOLICITUD DE COMPENSATORIO (18/12/2026): el mismo armado que vacaciones, con su plantilla. */
export declare function generateCompensatorioPDF(solicitud: {
    numero: string;
    userId: unknown;
    fechas: string[];
    cantidadDias: number;
    comentario?: string;
}, template: IPdf, user: IUser, tenantId: string, tenantName: string, empresaIdOverride?: string): Promise<GeneratePdfResult>;
export {};
