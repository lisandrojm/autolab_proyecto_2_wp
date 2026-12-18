import mongoose, { Document, Types } from "mongoose";
/**
 * ESTADOS DE FIRMA DE VACACIONES Y PEDIDOS (08/12/2026): cómo se ve cada etapa de la firma (nombre y color), por
 * tenant. No cambian el estado interno (`signatureStatus`). Reglas y por qué está aparte del catálogo de estados de
 * contratos: `compartido/firmaDocumentos.ts`.
 */
export interface IEstadoFirma extends Document {
    tenantId: Types.ObjectId;
    entidad: "vacacion" | "pedido" | "compensatorio";
    base: "solicitud" | "envio_documentacion" | "pending" | "sent" | "signed";
    nombre: string;
    color: string;
    categoriaIds: Types.ObjectId[];
    esBase: boolean;
    /** Paso del flujo (Dependencias); null = fuera del flujo. */
    paso: number | null;
}
export declare const EstadoFirma: mongoose.Model<IEstadoFirma, {}, {}, {}, mongoose.Document<unknown, {}, IEstadoFirma, {}, {}> & IEstadoFirma & Required<{
    _id: Types.ObjectId;
}> & {
    __v: number;
}, any>;
