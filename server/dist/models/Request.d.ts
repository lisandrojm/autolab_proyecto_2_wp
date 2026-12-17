import mongoose, { Document, Types } from "mongoose";
export interface IRequest extends Document {
    tenantId: Types.ObjectId;
    userId: Types.ObjectId;
    reportNumber?: string;
    date: string;
    projectId?: Types.ObjectId;
    areaId?: Types.ObjectId;
    shiftId?: Types.ObjectId;
    /** La sede de la fila (área + sede) sobre la que se hizo el parte; null/ausente = la fila sin sede (principal). */
    sedeId?: number | null;
    hasActivity: boolean;
    comments?: string;
    attendance: Types.DocumentArray<any>;
    submittedAt: Date;
    /** Las ediciones de filas hechas desde el panel: quién, cuándo y qué cambió (ver PATCH /:id/asistencia/:filaId). */
    edicionesPanel?: {
        filaId: Types.ObjectId;
        employeeId?: Types.ObjectId;
        por: Types.ObjectId;
        nombre: string;
        at: Date;
        cambios: Record<string, unknown>;
    }[];
}
export declare const Request: mongoose.Model<IRequest, {}, {}, {}, mongoose.Document<unknown, {}, IRequest, {}, {}> & IRequest & Required<{
    _id: Types.ObjectId;
}> & {
    __v: number;
}, any>;
