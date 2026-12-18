import mongoose, { Schema } from "mongoose";
const estadoFirmaSchema = new Schema({
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    entidad: { type: String, enum: ["vacacion", "pedido", "compensatorio"], required: true },
    base: { type: String, enum: ["solicitud", "envio_documentacion", "pending", "sent", "signed"], required: true },
    nombre: { type: String, required: true, trim: true, maxlength: 40 },
    color: { type: String, required: true },
    categoriaIds: [{ type: Schema.Types.ObjectId, ref: "OrderConfig" }],
    esBase: { type: Boolean, default: false },
    paso: { type: Number, default: null },
}, { timestamps: true, collection: "estados_firma" });
estadoFirmaSchema.index({ tenantId: 1, entidad: 1, base: 1 });
export const EstadoFirma = mongoose.model("EstadoFirma", estadoFirmaSchema);
