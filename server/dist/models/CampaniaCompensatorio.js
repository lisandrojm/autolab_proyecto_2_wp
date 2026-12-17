import mongoose, { Schema } from "mongoose";
const fecha = { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ };
const schema = new Schema({
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    nombre: { type: String, required: true, trim: true },
    desde: fecha,
    hasta: fecha,
    fechaLimite: fecha,
    estado: { type: String, enum: ["borrador", "lanzada"], default: "borrador" },
    creadoPor: { type: Schema.Types.ObjectId, ref: "User", default: null },
    lanzadaEl: { type: Date, default: null },
    lanzadaPor: { type: Schema.Types.ObjectId, ref: "User", default: null },
}, { timestamps: true, collection: "compensatorios_campanias" });
export const CampaniaCompensatorio = mongoose.model("CampaniaCompensatorio", schema);
