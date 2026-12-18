import mongoose, { Document, Types } from "mongoose";
export interface IPdf extends Document {
    tenantId: Types.ObjectId;
    code: "dinero" | "fechaRango" | "fechaUnica" | "fechasMultiples" | "vacaciones" | "objeto" | "otros" | "datosPersonales" | "cambioTurno" | "compensatorio";
    name: string;
    title?: string;
    content: string;
    variablesHint?: string;
    isActive: boolean;
    /** Si la plantilla lleva membrete (logo + encabezado de empresa) y firma al generar el PDF. */
    usaMembrete: boolean;
    createdAt: Date;
    updatedAt: Date;
}
export declare const Pdf: mongoose.Model<IPdf, {}, {}, {}, mongoose.Document<unknown, {}, IPdf, {}, {}> & IPdf & Required<{
    _id: Types.ObjectId;
}> & {
    __v: number;
}, any>;
