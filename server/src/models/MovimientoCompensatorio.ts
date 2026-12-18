import mongoose, { Schema, Document, Types } from "mongoose";
import { ESTADOS_MOVIMIENTO, TIPOS_MOVIMIENTO, type EstadoMovimiento, type TipoMovimiento } from "../compartido/compensatorios/reglas.js";

/**
 * BANCO DE COMPENSATORIOS (15/12/2026): una fila por evento. El saldo NO se guarda: se calcula sumando
 * (`compartido/compensatorios/reglas.ts`). Nunca se borra un movimiento: se anula (`CANCELLED`).
 *
 *   · Lotes (cantidad > 0): feriado / franco / 12 de agosto / no laborable trabajado, o ajuste manual +.
 *     Los que nacen de un parte arrancan `AVAILABLE` (desde el 17/12/2026; antes `PENDING_VALIDATION` y había que validarlos), y a `USED`
 *     cuando se consumieron enteros (vuelven a `AVAILABLE` si se revierte el consumo).
 *   · Salidas (cantidad < 0): consumo (solicitud aprobada o parte con «Compensatorios»), ajuste manual −,
 *     vencimiento. `asignaciones` = de qué lotes salió (FIFO); `sinCubrir` = lo que no alcanzó.
 *
 * `claveOrigen` hace idempotente lo automático: «nov:<novedad>:<persona>:gen» (lo generado por un parte),
 * «nov:<novedad>:<persona>:consumo» (lo tomado según un parte), «sol:<solicitud>:<fecha>» (lo de una solicitud),
 * «venc:<lote>». Volver a procesar lo mismo encuentra la fila en vez de duplicarla.
 */
export interface IMovimientoCompensatorio extends Document {
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  tipo: TipoMovimiento;
  cantidad: number;
  fechaOrigen: string;
  vencimiento?: string | null;
  estado: EstadoMovimiento;
  claveOrigen?: string | null;
  novedadId?: Types.ObjectId | null;
  attendanceId?: Types.ObjectId | null;
  solicitudId?: Types.ObjectId | null;
  movimientoOrigenId?: Types.ObjectId | null;
  projectId?: Types.ObjectId | null;
  feriado?: { nombre: string; tipo: string } | null;
  asignaciones?: { movimientoId: Types.ObjectId; cantidad: number }[];
  sinCubrir?: number;
  validadoPor?: Types.ObjectId | null;
  validadoEn?: Date | null;
  comentario?: string;
  anulacion?: { por?: Types.ObjectId | null; at: Date; motivo: string } | null;
  creadoPor?: Types.ObjectId | null;
  /** Quiénes pueden validar lo generado por un parte: quien lo cargó (el supervisor de esa gente) y el coordinador del proyecto. El admin, siempre. */
  validadores?: Types.ObjectId[];
  /** Algo que una persona tiene que mirar (p. ej. el parte ya no lo marca trabajando pero el día ya se usó). */
  aRevisar?: string | null;
  /** Umbrales de aviso de vencimiento ya avisados (60, 30): la tarea diaria no los repite. */
  alertas?: number[];
  importacionId?: string | null;
  /**
   * SALDO ARRASTRADO DE UNA PLANILLA (18/12/2026): la planilla ya contaba los feriados trabajados hasta este día
   * (inclusive), así que los partes no los generan de nuevo para esta persona. Ver `saldoInicial.ts`.
   */
  cubreFeriadosHasta?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const movimientoSchema = new Schema<IMovimientoCompensatorio>(
  {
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
  },
  { timestamps: true, collection: "compensatorios_movimientos" },
);

movimientoSchema.index({ tenantId: 1, userId: 1, fechaOrigen: 1 });
movimientoSchema.index({ tenantId: 1, estado: 1, vencimiento: 1 });
movimientoSchema.index({ tenantId: 1, novedadId: 1 });
movimientoSchema.index({ tenantId: 1, solicitudId: 1 });
movimientoSchema.index({ tenantId: 1, estado: 1, validadores: 1 });
movimientoSchema.index({ tenantId: 1, claveOrigen: 1 }, { unique: true, partialFilterExpression: { claveOrigen: { $type: "string" } } });

export const MovimientoCompensatorio = mongoose.model<IMovimientoCompensatorio>("MovimientoCompensatorio", movimientoSchema);
