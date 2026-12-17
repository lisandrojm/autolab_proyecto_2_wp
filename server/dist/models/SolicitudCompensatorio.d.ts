import mongoose, { Document, Types } from "mongoose";
/**
 * BANCO DE COMPENSATORIOS (15/12/2026): el pedido de la persona para tomarse días del banco.
 *
 * Sube por la jerarquía del usuario (15/12): Colaborador → Supervisor de su área/turno → Coordinador del
 * proyecto, y con el coordinador queda APROBADA (a diferencia de Vacaciones, no pasa por el admin). La cadena
 * es la misma foto que arma Vacaciones (`services/vacaciones/cadenaDeAprobacion.ts`): lo de un supervisor lo
 * aprueba sólo el coordinador, y lo de un coordinador (o sin cadena) el admin.
 *
 * Al aprobarla se escriben los consumos (`MovimientoCompensatorio` CONSUMPTION, uno por día, FIFO) y la persona
 * queda ausente «Compensatorios» en el parte de ese día (si ya está cargado) o precargada así (si no).
 */
export declare const ESTADOS_SOLICITUD_COMPENSATORIO: readonly ["pending", "approved", "rejected", "cancelled"];
export type EstadoSolicitudCompensatorio = (typeof ESTADOS_SOLICITUD_COMPENSATORIO)[number];
export interface ISolicitudCompensatorio extends Document {
    tenantId: Types.ObjectId;
    userId: Types.ObjectId;
    numero: string;
    fechas: string[];
    cantidadDias: number;
    projectId?: Types.ObjectId | null;
    estado: EstadoSolicitudCompensatorio;
    comentario?: string;
    avisos?: string[];
    cadena?: {
        proyectos: {
            projectId: Types.ObjectId;
            supervisores: Types.ObjectId[];
            coordinadores: Types.ObjectId[];
        }[];
        calculadaAt?: Date;
        nivelDeQuienPide?: "coordinador" | "supervisor" | "colaborador";
    };
    aprobaciones?: {
        supervisor?: {
            userId: Types.ObjectId;
            projectId?: Types.ObjectId;
            at: Date;
        };
        coordinador?: {
            userId: Types.ObjectId;
            projectId?: Types.ObjectId;
            at: Date;
        };
        admin?: {
            userId: Types.ObjectId;
            at: Date;
        };
    };
    rechazo?: {
        userId: Types.ObjectId;
        nivel: "supervisor" | "coordinador" | "admin";
        motivo: string;
        at: Date;
    } | null;
    cancelacion?: {
        userId: Types.ObjectId;
        at: Date;
        motivo?: string;
    } | null;
    creadoPor?: Types.ObjectId | null;
    createdAt: Date;
    updatedAt: Date;
}
export declare const SolicitudCompensatorio: mongoose.Model<ISolicitudCompensatorio, {}, {}, {}, mongoose.Document<unknown, {}, ISolicitudCompensatorio, {}, {}> & ISolicitudCompensatorio & Required<{
    _id: Types.ObjectId;
}> & {
    __v: number;
}, any>;
