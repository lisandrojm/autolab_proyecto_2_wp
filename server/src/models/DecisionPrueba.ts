import mongoose, { Schema, Types } from "mongoose";

/**
 * QUÉ SE DECIDIÓ CON EL PERÍODO DE PRUEBA DE UN CONTRATO «A PRUEBA» (29/11/2026, módulo «Pruebas por vencer»).
 *
 * Modelo propio, como `RenovacionContrato` para los vencimientos. Una decisión por contrato:
 *   · `sigue`: sigue por tiempo indeterminado. No cambia nada en el contrato; sale de la lista.
 *   · `no_sigue`: NO da de baja nada. Abre una TAREA para los Admin del tenant: notificar a la persona y hacer la baja
 *     en ARCA antes de `tarea.limite` (el último día de la prueba). La cierra el primer admin que la marca hecha.
 *
 * EL CONTRATO SE IDENTIFICA POR (vínculo, posición), como en todo lo de contratos (son subdocumentos sin `_id`), con la
 * `contratoKey` al lado. NO por el fin de la prueba: ese día depende de `mesesDePrueba`, que se puede cambiar en la
 * configuración, y la decisión no tiene que perderse por eso. `finPrueba` queda como dato: el que regía al decidir.
 */
export interface IDecisionPrueba {
  tenantId: Types.ObjectId;
  userProjectId: Types.ObjectId;
  indiceContrato: number;
  contratoKey?: Types.ObjectId | null;
  userId: Types.ObjectId;
  projectId: Types.ObjectId;
  /** "YYYY-MM-DD": el último día de la prueba al decidir. */
  finPrueba: string;
  decision: "sigue" | "no_sigue";
  /** Obligatorio en «No sigue»: es lo que lee el admin que hace la baja. */
  comentario?: string;
  /** Se decidió después del último día (estaba «superada sin evaluación»). */
  tardia: boolean;
  decididoPor: Types.ObjectId;
  decididoPorNombre: string;
  decididoEl: Date;
  /** Sólo con «No sigue». */
  tarea?: {
    estado: "abierta" | "hecha";
    /** "YYYY-MM-DD": hasta cuándo hay que notificar y hacer la baja. */
    limite: string;
    /** Se decidió con la prueba ya superada: el límite ya pasó al crearla. */
    atrasada: boolean;
    cerradaPor?: Types.ObjectId | null;
    cerradaPorNombre?: string | null;
    cerradaEl?: Date | null;
  } | null;
}

const decisionPruebaSchema = new Schema<IDecisionPrueba>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    userProjectId: { type: Schema.Types.ObjectId, ref: "UserProject", required: true },
    indiceContrato: { type: Number, required: true },
    contratoKey: { type: Schema.Types.ObjectId, default: null },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    projectId: { type: Schema.Types.ObjectId, ref: "Project", required: true },
    finPrueba: { type: String, required: true },
    decision: { type: String, enum: ["sigue", "no_sigue"], required: true },
    comentario: { type: String, default: "" },
    tardia: { type: Boolean, default: false },
    decididoPor: { type: Schema.Types.ObjectId, ref: "User", required: true },
    decididoPorNombre: { type: String, default: "" },
    decididoEl: { type: Date, required: true },
    tarea: {
      type: new Schema(
        {
          estado: { type: String, enum: ["abierta", "hecha"], required: true },
          limite: { type: String, required: true },
          atrasada: { type: Boolean, default: false },
          cerradaPor: { type: Schema.Types.ObjectId, ref: "User", default: null },
          cerradaPorNombre: { type: String, default: null },
          cerradaEl: { type: Date, default: null },
        },
        { _id: false },
      ),
      default: null,
    },
  },
  { timestamps: true, collection: "decisiones_prueba" },
);

// Una decisión por contrato: decidir dos veces el mismo choca acá, aunque dos personas lo hagan a la vez.
decisionPruebaSchema.index({ tenantId: 1, userProjectId: 1, indiceContrato: 1 }, { unique: true });
// Las tareas abiertas del tenant (lo que ve cada Admin).
decisionPruebaSchema.index({ tenantId: 1, "tarea.estado": 1 });

export const DecisionPrueba = mongoose.model<IDecisionPrueba>("DecisionPrueba", decisionPruebaSchema);
