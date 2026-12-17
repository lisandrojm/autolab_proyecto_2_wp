import mongoose, { Schema, Document, Types } from "mongoose";
import type { ReglasCambioTurno } from "../compartido/cambioDeTurno.js";

export type TipoAccionFutura = "documento" | "otra";

export type DeadlineMode = "none" | "plazoDias" | "fechaEspecifica";

export type DateMode = "single" | "range";

export interface ISubtype {
  id: string;
  label: string;
  requiere_certificado?: boolean;
  maxDays?: number; // Added
  [key: string]: any;
}

export interface IFutureActionConfig {
  enabled?: boolean;
  tipoAccionPorDefecto?: string;
  plazoDiasPorDefecto?: number;
  responsablePorDefecto?: string;
  requiereDocumento?: boolean;
  documentoRequerido?: string;
}

export interface ITypeConfig {
  subtipos?: ISubtype[];
  futureActionConfig?: IFutureActionConfig;
  /** Reglas del tipo de sistema «Cambio de turno» (ver `compartido/cambioDeTurno.ts`). */
  reglasCambioTurno?: Partial<ReglasCambioTurno>;
  [key: string]: any;
}

export interface IOrderConfig extends Document {
  tenantId: Types.ObjectId;
  name: string;
  /**
   * TIPO DE SISTEMA (26/11/2026): lo crea el server para cada tenant (`services/orderConfigInitService.ts`),
   * no se borra y no cambia de `categoryType`. Mismo patrón que los turnos (`Shift.isSystem`), más una
   * `systemKey` para reconocerlo aunque lo renombren.
   */
  isSystem: boolean;
  systemKey?: string;
  informacion?: string;
  icon?: string;
  isActive: boolean;
  sortOrder: number;
  categoryType: "fecha" | "dinero" | "objeto" | "otros" | "datos_personales" | "cambio_turno";
  dateMode?: DateMode;
  maxDays?: number; // Added
  config: ITypeConfig;
  limitType?: "monto" | "porcentaje";
  montoMaximo?: number;
  porcentajeMaximo?: number;
  requiresAction?: boolean;
  actionText?: string;
  actionDescription?: string;
  tituloAccion?: string;
  futureActionType?: TipoAccionFutura;
  deadlineMode?: DeadlineMode;
  plazoDias?: number;
  fechaLimite?: Date;
  documentoRequerido?: string;
  requiresSignature?: boolean;
  requiresUserConfirmation?: boolean;
  pdfId?: Types.ObjectId;
  pdfText?: string;
  createdAt: Date;
  updatedAt: Date;
}

const orderConfigSchema = new Schema<IOrderConfig>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    name: { type: String, required: true, trim: true },
    isSystem: { type: Boolean, default: false },
    systemKey: { type: String, trim: true },
    informacion: { type: String, trim: true },
    icon: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
    categoryType: {
      type: String,
      enum: ["fecha", "dinero", "objeto", "otros", "datos_personales", "cambio_turno"],
      default: "otros",
      index: true,
    },
    dateMode: {
      type: String,
      enum: ["single", "range"],
      default: "single",
      trim: true,
    },
    maxDays: { type: Number, min: 1 },
    config: { type: Schema.Types.Mixed, default: {} },
    limitType: { type: String, enum: ["monto", "porcentaje"] },
    montoMaximo: { type: Number, min: 0 },
    porcentajeMaximo: { type: Number, min: 0, max: 100 },
    requiresAction: { type: Boolean, default: false },
    actionText: { type: String, trim: true },
    actionDescription: { type: String, trim: true },
    tituloAccion: { type: String, trim: true },
    futureActionType: {
      type: String,
      enum: ["documento", "otra"],
      trim: true,
    },
    deadlineMode: {
      type: String,
      enum: ["none", "plazoDias", "fechaEspecifica"],
      default: "none",
      trim: true,
    },
    plazoDias: { type: Number, min: 1, max: 365 },
    fechaLimite: { type: Date },
    documentoRequerido: { type: String, trim: true },
    requiresSignature: { type: Boolean, default: true },
    requiresUserConfirmation: { type: Boolean, default: false },
    pdfId: { type: Schema.Types.ObjectId, ref: "Pdf" },
    pdfText: { type: String, trim: true },
  },
  { timestamps: true, collection: "orders_configs" },
);

orderConfigSchema.index({ tenantId: 1, isActive: 1, sortOrder: 1 });
orderConfigSchema.index({ tenantId: 1, name: 1 }, { unique: true });
orderConfigSchema.index({ tenantId: 1, categoryType: 1 });
// Un tipo de sistema por clave y tenant; los tipos comunes no tienen clave.
// Parcial y no `sparse`: en un índice compuesto, `sparse` incluye a los que tienen `tenantId` aunque no tengan
// `systemKey`, y esos chocan entre sí (el índice no se podía crear: 8 configuraciones sin clave en un tenant).
orderConfigSchema.index({ tenantId: 1, systemKey: 1 }, { unique: true, partialFilterExpression: { systemKey: { $type: "string" } } });

export const OrderConfig = mongoose.model<IOrderConfig>("OrderConfig", orderConfigSchema);
