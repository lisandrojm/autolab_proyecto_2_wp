import mongoose, { Schema } from "mongoose";
const esquema = new Schema({
    _id: { type: String, required: true },
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    anio: { type: Number, required: true },
    diasExtra: { type: Number, min: 0 },
    usarDiasEmpresa: { type: Boolean },
    actualizadoPor: { type: Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true, collection: "dias_por_campania" });
export const DiasPorCampania = mongoose.model("DiasPorCampania", esquema);
