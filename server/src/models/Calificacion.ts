import mongoose, { Schema, Types } from "mongoose";

/**
 * UNA CALIFICACIÓN DE UNA PERSONA: DE 1 A 5 ESTRELLAS, SIN EL 3.
 *
 * El 3 no se puede elegir a propósito: no se quieren calificaciones «del medio», hay que decidir si la
 * actuación fue buena (4, 5) o mala (1, 2). Al marcar 4 o 5 la tercera estrella aparece pintada, pero
 * lo que se guarda es el número elegido. La calificación DE LA PERSONA (0 a 5) es el promedio de todas
 * las suyas; 0 quiere decir que nadie la calificó todavía.
 *
 * Se guarda cada una por separado —nunca se pisa— con quién la puso, cuándo (día y hora exactos,
 * `createdAt`) y el comentario si lo dejó. `origen` dice desde dónde:
 *
 *  - `fin_contrato`: en «Por vencer» (móvil), al decidir Renovar o Dejar vencer. Es la ÚNICA que se
 *    pisa: hay UNA por contrato, identificado por `contratoKey`.
 *    Si se califica, se abre la renovación y se cierra sin mandarla, el contrato vuelve a la lista;
 *    calificarlo otra vez corrige la anterior en vez de sumarle una segunda.
 *  - `equipos`: en Equipos (móvil), una calificación extra por una buena o mala actitud.
 *  - `usuarios`: en la lista de Usuarios del escritorio, en cualquier momento y por cualquier motivo.
 *  - `solicitud_renovacion`: en el escritorio, al revisar una solicitud de renovación.
 */
/*
  Desde el 01/12/2026 qué estrella se puede elegir y con cuántas se guarda lo configura cada tenant
  (`compartido/reglasEstrellas.ts`): elegir 3 puede guardar 2. Lo guardado siempre es de 1 a 5.
*/
export const ESTRELLAS_VALIDAS = [1, 2, 3, 4, 5] as const;
export const ORIGENES_CALIFICACION = ["fin_contrato", "equipos", "usuarios", "solicitud_renovacion"] as const;
export type OrigenCalificacion = (typeof ORIGENES_CALIFICACION)[number];
export const INDICE_CALIFICACION_FIN_CONTRATO = {
  clave: { tenantId: 1, contratoKey: 1 } as const,
  opciones: {
    name: "tenantId_1_contratoKey_1",
    unique: true,
    partialFilterExpression: { origen: "fin_contrato", contratoKey: { $type: "objectId" } },
  },
};

export interface ICalificacion {
  tenantId: Types.ObjectId;
  /** La persona calificada. */
  userId: Types.ObjectId;
  estrellas: number;
  comentario?: string;
  origen: OrigenCalificacion;
  projectId?: Types.ObjectId;
  /** Vínculo y fecha de baja al calificar (sólo `fin_contrato`). */
  userProjectId?: Types.ObjectId;
  fechaBajaContrato?: string;
  /** Identidad del contrato calificado. Puede faltar en el historial anterior a la migración. */
  contratoKey?: Types.ObjectId;
  /** Qué se decidió con ese contrato (sólo `fin_contrato`). */
  decision?: "renovar" | "dejar_vencer";
  /** La solicitud de renovación desde la que se calificó (sólo `solicitud_renovacion`). */
  solicitudId?: Types.ObjectId;
  calificadoPor: Types.ObjectId;
  calificadoPorNombre?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

const calificacionSchema = new Schema<ICalificacion>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    estrellas: { type: Number, enum: ESTRELLAS_VALIDAS as unknown as number[], required: true },
    comentario: { type: String, trim: true, maxlength: 1000 },
    origen: { type: String, enum: ORIGENES_CALIFICACION as unknown as string[], required: true },
    projectId: { type: Schema.Types.ObjectId, ref: "Project" },
    userProjectId: { type: Schema.Types.ObjectId, ref: "UserProject" },
    fechaBajaContrato: { type: String },
    contratoKey: { type: Schema.Types.ObjectId },
    decision: { type: String, enum: ["renovar", "dejar_vencer"] },
    solicitudId: { type: Schema.Types.ObjectId, ref: "User" },
    calificadoPor: { type: Schema.Types.ObjectId, ref: "User", required: true },
    calificadoPorNombre: { type: String },
  },
  { timestamps: true, collection: "calificaciones" },
);

calificacionSchema.index({ tenantId: 1, userId: 1, createdAt: -1 });
calificacionSchema.index(INDICE_CALIFICACION_FIN_CONTRATO.clave, INDICE_CALIFICACION_FIN_CONTRATO.opciones);

export const Calificacion = mongoose.model<ICalificacion>("Calificacion", calificacionSchema);
