import mongoose, { Types } from "mongoose";
/**
 * SI LA PERSONA SIGUE O NO EN UNA RAZÓN SOCIAL EN SU PRÓXIMO CONTRATO (06/12/2026, pedido del usuario: «botón de sigue /
 * no sigue para definir que cuando se le tenga que hacer el próximo contrato no siga»). Se decide en Documentos ›
 * Antigüedad ARCA, típicamente cuando se acerca a los 24 meses (plazo fijo o jornal) en esa empleadora.
 *
 * Una decisión por persona (CUIL) y empleadora (CUIT): es de la razón social, no de un contrato. No cambia ningún
 * contrato ni nada en ARCA: la escalera la muestra como alerta al armar el próximo contrato con esa empleadora
 * (renovación o alta). «No sigue» lleva motivo obligatorio. Deshacer = borrarla.
 */
export interface IDecisionContinuidad {
    tenantId: Types.ObjectId;
    /** 11 dígitos. */
    cuil: string;
    /** 11 dígitos: la razón social. */
    empresaCuit: string;
    decision: "sigue" | "no_sigue";
    motivo: string;
    decididoPor: Types.ObjectId | null;
    decididoPorNombre: string;
    decididoEl: Date;
}
export declare const DecisionContinuidad: mongoose.Model<IDecisionContinuidad, {}, {}, {}, mongoose.Document<unknown, {}, IDecisionContinuidad, {}, {}> & IDecisionContinuidad & {
    _id: Types.ObjectId;
} & {
    __v: number;
}, any>;
export default DecisionContinuidad;
