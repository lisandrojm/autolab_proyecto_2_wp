import mongoose, { Schema } from "mongoose";
const contratoSchema = new Schema({
    // `unique` evita duplicados aunque dos requests concurrentes disparen el backfill al mismo
    // tiempo (ver `ensureContratosBackfilled` en routes/contratos.ts).
    name: { type: String, required: true, unique: true },
    data: {
        descripcion: { type: String, default: "" },
        importesEnCero: { type: Boolean, default: false },
        formasPagoIds: { type: [Schema.Types.ObjectId], ref: "FormaPago", default: [] },
        formaPagoDefaultId: { type: Schema.Types.ObjectId, ref: "FormaPago", default: null },
        cantidadJornadas: { type: Number, default: 0 },
        multiplicadorDiario: { type: Number, default: 0 },
        esTiempoIndeterminado: { type: Boolean, default: false },
        modoFechas: { type: String, enum: ["periodo", "dias"], default: "periodo" },
        horasPorJornada: { type: Number, default: null },
        diasPorSemana: { type: Number, default: null },
        requiereFirma: { type: Boolean, default: true },
        requiereFirmaRelease: { type: Boolean, default: true },
        requiereFirmaAlta: { type: Boolean, default: true },
        validaCuit: { type: Boolean, default: true },
        esFrancoTrabajado: { type: Boolean, default: false },
        seSumaAVigente: { type: Boolean, default: false },
        afipModalidadContrato: { type: String },
        afipTipoServicio: { type: String },
        afipActividad: { type: String },
        afipModalidadLiquidacion: { type: String },
        generaAlta: { type: Boolean, default: true },
    },
    isActive: { type: Boolean, default: true },
    delSistema: { type: Boolean, default: false },
    // 0 = sin ordenar todavía: va después de los ordenados, por nombre (ver el GET).
    orden: { type: Number, default: 0 },
}, {
    timestamps: true,
    collection: "contratos",
});
export const Contrato = mongoose.model("Contrato", contratoSchema);
