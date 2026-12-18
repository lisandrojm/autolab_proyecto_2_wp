import mongoose, { Schema } from "mongoose";
import { ESTADOS_MOVIMIENTO, TIPOS_MOVIMIENTO } from "../compartido/compensatorios/reglas.js";
const movimientoSchema = new Schema({
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    tipo: { type: String, enum: TIPOS_MOVIMIENTO, required: true },
    cantidad: { type: Number, required: true },
    fechaOrigen: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    vencimiento: { type: String, default: null },
    estado: { type: String, enum: ESTADOS_MOVIMIENTO, required: true },
    claveOrigen: { type: String, default: null },
    novedadId: { type: Schema.Types.ObjectId, ref: "Request", default: null },
    attendanceId: { type: Schema.Types.ObjectId, default: null },
    solicitudId: { type: Schema.Types.ObjectId, ref: "SolicitudCompensatorio", default: null },
    movimientoOrigenId: { type: Schema.Types.ObjectId, ref: "MovimientoCompensatorio", default: null },
    projectId: { type: Schema.Types.ObjectId, ref: "Project", default: null },
    feriado: { type: new Schema({ nombre: String, tipo: String }, { _id: false }), default: null },
    asignaciones: { type: [{ _id: false, movimientoId: { type: Schema.Types.ObjectId, ref: "MovimientoCompensatorio" }, cantidad: Number }], default: undefined },
    sinCubrir: { type: Number, default: undefined },
    validadoPor: { type: Schema.Types.ObjectId, ref: "User", default: null },
    validadoEn: { type: Date, default: null },
    comentario: { type: String, trim: true },
    anulacion: { type: new Schema({ por: { type: Schema.Types.ObjectId, ref: "User" }, at: Date, motivo: String }, { _id: false }), default: null },
    creadoPor: { type: Schema.Types.ObjectId, ref: "User", default: null },
    validadores: { type: [{ type: Schema.Types.ObjectId, ref: "User" }], default: undefined },
    aRevisar: { type: String, default: null },
    alertas: { type: [Number], default: undefined },
    importacionId: { type: String, default: null },
    cubreFeriadosHasta: { type: String },
}, { timestamps: true, collection: "compensatorios_movimientos" });
movimientoSchema.index({ tenantId: 1, userId: 1, fechaOrigen: 1 });
movimientoSchema.index({ tenantId: 1, estado: 1, vencimiento: 1 });
movimientoSchema.index({ tenantId: 1, novedadId: 1 });
movimientoSchema.index({ tenantId: 1, solicitudId: 1 });
movimientoSchema.index({ tenantId: 1, estado: 1, validadores: 1 });
movimientoSchema.index({ tenantId: 1, claveOrigen: 1 }, { unique: true, partialFilterExpression: { claveOrigen: { $type: "string" } } });
export const MovimientoCompensatorio = mongoose.model("MovimientoCompensatorio", movimientoSchema);
