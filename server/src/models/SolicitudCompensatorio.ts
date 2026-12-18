import mongoose, { Schema, Document, Types } from "mongoose";
import { ConfigCompensatorios } from "./ConfigCompensatorios.js";

/**
 * BANCO DE COMPENSATORIOS (15/12/2026): el pedido de la persona para tomarse días del banco.
 *
 * Igual que Vacaciones (18/12/2026, pedido del usuario): Colaborador → Supervisor de su área/turno → Coordinador
 * del proyecto → ADMIN, que da la aprobación final desde el panel. La cadena es la misma foto que arma Vacaciones
 * (`services/vacaciones/cadenaDeAprobacion.ts`). Aprobada, lleva un documento para firmar por el mismo circuito de
 * Dropbox Sign que vacaciones y pedidos (`services/firmaVacacionesPedidos.ts`, entidad «compensatorio»).
 *
 * Al aprobarla se escriben los consumos (`MovimientoCompensatorio` CONSUMPTION, uno por día, FIFO) y la persona
 * queda ausente «Compensatorios» en el parte de ese día (si ya está cargado) o precargada así (si no).
 */
export const ESTADOS_SOLICITUD_COMPENSATORIO = ["pending", "approved", "rejected", "cancelled"] as const;
export type EstadoSolicitudCompensatorio = (typeof ESTADOS_SOLICITUD_COMPENSATORIO)[number];

export interface ISolicitudCompensatorio extends Document {
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  numero: string;
  fechas: string[];
  cantidadDias: number;
  projectId?: Types.ObjectId | null;
  estado: EstadoSolicitudCompensatorio;
  comentario?: string;
  avisos?: string[];
  cadena?: { proyectos: { projectId: Types.ObjectId; supervisores: Types.ObjectId[]; coordinadores: Types.ObjectId[] }[]; calculadaAt?: Date; nivelDeQuienPide?: "coordinador" | "supervisor" | "colaborador" };
  aprobaciones?: {
    supervisor?: { userId: Types.ObjectId; projectId?: Types.ObjectId; at: Date };
    coordinador?: { userId: Types.ObjectId; projectId?: Types.ObjectId; at: Date };
    admin?: { userId: Types.ObjectId; at: Date };
  };
  rechazo?: { userId: Types.ObjectId; nivel: "supervisor" | "coordinador" | "admin"; motivo: string; at: Date } | null;
  cancelacion?: { userId: Types.ObjectId; at: Date; motivo?: string } | null;
  creadoPor?: Types.ObjectId | null;
  approvedBy?: Types.ObjectId | null;
  approvedAt?: Date | null;
  /** La firma del documento: los mismos campos que Vacation y Order. */
  requiresSignature?: boolean;
  signatureStatus?: "pending" | "sent" | "signed";
  signatureSentAt?: Date;
  signedAt?: Date;
  signedBy?: Types.ObjectId | null;
  estadoFirmaId?: Types.ObjectId | null;
  firmaEnCircuito?: boolean;
  pdfPreAprobacionUrl?: string;
  createdAt: Date;
  updatedAt: Date;
}

const quien = () => new Schema({ userId: { type: Schema.Types.ObjectId, ref: "User" }, projectId: { type: Schema.Types.ObjectId, ref: "Project" }, at: Date }, { _id: false });

const solicitudSchema = new Schema<ISolicitudCompensatorio>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    numero: { type: String },
    fechas: { type: [String], required: true, validate: (v: string[]) => Array.isArray(v) && v.length > 0 && v.every((f) => /^\d{4}-\d{2}-\d{2}$/.test(f)) },
    cantidadDias: { type: Number, required: true, min: 0.5 },
    projectId: { type: Schema.Types.ObjectId, ref: "Project", default: null },
    estado: { type: String, enum: ESTADOS_SOLICITUD_COMPENSATORIO, default: "pending" },
    comentario: { type: String, trim: true },
    avisos: { type: [String], default: undefined },
    cadena: {
      type: new Schema(
        {
          proyectos: {
            type: [{ _id: false, projectId: { type: Schema.Types.ObjectId, ref: "Project" }, supervisores: [{ type: Schema.Types.ObjectId, ref: "User" }], coordinadores: [{ type: Schema.Types.ObjectId, ref: "User" }] }],
            default: [],
          },
          calculadaAt: Date,
          nivelDeQuienPide: { type: String, enum: ["coordinador", "supervisor", "colaborador"] },
        },
        { _id: false },
      ),
      required: false,
    },
    aprobaciones: {
      supervisor: { type: quien(), required: false },
      coordinador: { type: quien(), required: false },
      admin: { type: quien(), required: false },
    },
    rechazo: { type: new Schema({ userId: { type: Schema.Types.ObjectId, ref: "User" }, nivel: { type: String, enum: ["supervisor", "coordinador", "admin"] }, motivo: String, at: Date }, { _id: false }), default: null },
    cancelacion: { type: new Schema({ userId: { type: Schema.Types.ObjectId, ref: "User" }, at: Date, motivo: String }, { _id: false }), default: null },
    creadoPor: { type: Schema.Types.ObjectId, ref: "User", default: null },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    approvedAt: { type: Date, default: null },
    requiresSignature: { type: Boolean, default: false },
    signatureStatus: { type: String, enum: ["pending", "sent", "signed"] },
    signatureSentAt: Date,
    signedAt: Date,
    signedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    estadoFirmaId: { type: Schema.Types.ObjectId, default: null },
    firmaEnCircuito: { type: Boolean, default: false },
    pdfPreAprobacionUrl: String,
  },
  { timestamps: true, collection: "compensatorios_solicitudes" },
);

solicitudSchema.index({ tenantId: 1, userId: 1, estado: 1 });
solicitudSchema.index({ tenantId: 1, estado: 1, createdAt: -1 });
solicitudSchema.index({ tenantId: 1, fechas: 1 });
solicitudSchema.index({ tenantId: 1, numero: 1 }, { unique: true, partialFilterExpression: { numero: { $type: "string" } } });

// Número correlativo «XXX-COMP-000001», como el «XXX-VAC-…» de Vacaciones.
solicitudSchema.pre("validate", async function (next) {
  if (!this.isNew || this.numero) return next();
  try {
    const tenant: any = await mongoose.model("Tenant").findById(this.tenantId).select("slug").lean();
    const prefijo = String(tenant?.slug || "WP").toUpperCase().slice(0, 3);
    let numero = "";
    do {
      const n = await ConfigCompensatorios.siguienteNumero(this.tenantId);
      numero = `${prefijo}-COMP-${String(n).padStart(6, "0")}`;
    } while (await mongoose.model("SolicitudCompensatorio").exists({ tenantId: this.tenantId, numero }));
    this.numero = numero;
    next();
  } catch (e) {
    next(e as Error);
  }
});

export const SolicitudCompensatorio = mongoose.model<ISolicitudCompensatorio>("SolicitudCompensatorio", solicitudSchema);
