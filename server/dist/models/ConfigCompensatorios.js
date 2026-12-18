import mongoose, { Schema, Types } from "mongoose";
export const TIPOS_DE_FERIADO_QUE_GENERAN_POR_DEFECTO = ["Nacional", "Feriado Puente", "No laborable", "Convencional"];
const configSchema = new Schema({
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, unique: true },
    vencimiento: {
        dia: { type: Number, default: 31, min: 1, max: 31 },
        mes: { type: Number, default: 3, min: 1, max: 12 },
    },
    avisoMinimoDias: { type: Number, default: 7, min: 0 },
    maximoContinuoDias: { type: Number, default: 7, min: 1 },
    generaPorFranco: { type: Boolean, default: true },
    diasPorFeriado: { type: Number, default: 1, min: 0 },
    diasPorFranco: { type: Number, default: 1, min: 0 },
    tiposDeFeriadoQueGeneran: { type: [String], default: () => [...TIPOS_DE_FERIADO_QUE_GENERAN_POR_DEFECTO] },
    alertasVencimientoDias: { type: [Number], default: () => [60, 30] },
    cancelacionHastaDiasAntes: { type: Number, default: 1, min: 0 },
    requiereFirma: { type: Boolean, default: true },
    pdfId: { type: String, default: null },
    firmaPorDropboxSign: { type: Boolean, default: false },
    secuenciaSolicitudes: { type: Number, default: 0, min: 0 },
    ultimoResumenMensual: { type: String, default: null },
}, { timestamps: true, collection: "compensatorios_config" });
configSchema.statics.getOrCreateDefault = async function (tenantId) {
    const tid = new Types.ObjectId(String(tenantId));
    return this.findOneAndUpdate({ tenantId: tid }, { $setOnInsert: { tenantId: tid } }, { new: true, upsert: true, setDefaultsOnInsert: true });
};
configSchema.statics.siguienteNumero = async function (tenantId) {
    const tid = new Types.ObjectId(String(tenantId));
    const c = await this.findOneAndUpdate({ tenantId: tid }, { $inc: { secuenciaSolicitudes: 1 } }, { new: true, upsert: true, setDefaultsOnInsert: true });
    return c.secuenciaSolicitudes;
};
export const ConfigCompensatorios = mongoose.model("ConfigCompensatorios", configSchema);
