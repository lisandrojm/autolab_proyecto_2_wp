import mongoose, { Schema } from "mongoose";
const escaleraContratacionSchema = new Schema({
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, unique: true },
    activo: { type: Boolean, default: false },
    preavisoActivo: { type: Boolean, default: false },
    hitosMeses: { type: [Number], default: [1, 4, 7, 12, 18, 24] },
    topeMeses: { type: Number, default: 6 },
    topeSaltoMeses: { type: Number, default: null },
    medida: { type: String, enum: ["diasTrabajados", "antiguedadDesdePrimeraAlta"], default: "diasTrabajados" },
    tipoAPruebaId: { type: Schema.Types.ObjectId, ref: "Contrato", default: null },
    tipoIndeterminadoId: { type: Schema.Types.ObjectId, ref: "Contrato", default: null },
    tiposIncluidosIds: { type: [Schema.Types.ObjectId], ref: "Contrato", default: [] },
    terminarAFinDeMes: { type: Boolean, default: true },
    mesesDePrueba: { type: Number, default: 6 },
    pruebasActivo: { type: Boolean, default: false },
    avisoPruebaDias: { type: Number, default: 45 },
    urgentePruebaDias: { type: Number, default: 15 },
    actualizadoPor: { type: Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true, collection: "config_escalera_contratacion" });
export const EscaleraContratacion = mongoose.model("EscaleraContratacion", escaleraContratacionSchema);
