import mongoose, { Schema } from "mongoose";
const decisionContinuidadSchema = new Schema({
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    cuil: { type: String, required: true, match: /^\d{11}$/ },
    empresaCuit: { type: String, required: true, match: /^\d{11}$/ },
    decision: { type: String, enum: ["sigue", "no_sigue"], required: true },
    motivo: { type: String, default: "" },
    decididoPor: { type: Schema.Types.ObjectId, ref: "User", default: null },
    decididoPorNombre: { type: String, default: "" },
    decididoEl: { type: Date, required: true },
}, { timestamps: true, collection: "decisiones_continuidad" });
decisionContinuidadSchema.index({ tenantId: 1, cuil: 1, empresaCuit: 1 }, { unique: true });
export const DecisionContinuidad = mongoose.model("DecisionContinuidad", decisionContinuidadSchema);
export default DecisionContinuidad;
