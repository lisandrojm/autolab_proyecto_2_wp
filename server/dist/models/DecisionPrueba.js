import mongoose, { Schema } from "mongoose";
const decisionPruebaSchema = new Schema({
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
        type: new Schema({
            estado: { type: String, enum: ["abierta", "hecha"], required: true },
            limite: { type: String, required: true },
            atrasada: { type: Boolean, default: false },
            cerradaPor: { type: Schema.Types.ObjectId, ref: "User", default: null },
            cerradaPorNombre: { type: String, default: null },
            cerradaEl: { type: Date, default: null },
        }, { _id: false }),
        default: null,
    },
}, { timestamps: true, collection: "decisiones_prueba" });
// Una decisión por contrato: decidir dos veces el mismo choca acá, aunque dos personas lo hagan a la vez.
decisionPruebaSchema.index({ tenantId: 1, userProjectId: 1, indiceContrato: 1 }, { unique: true });
// Las tareas abiertas del tenant (lo que ve cada Admin).
decisionPruebaSchema.index({ tenantId: 1, "tarea.estado": 1 });
export const DecisionPrueba = mongoose.model("DecisionPrueba", decisionPruebaSchema);
