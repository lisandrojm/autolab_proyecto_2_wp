import mongoose, { Schema, Document, Types } from "mongoose";

/**
 * ESTADOS DE FIRMA DE VACACIONES Y PEDIDOS (08/12/2026): cómo se ve cada etapa de la firma (nombre y color), por
 * tenant. No cambian el estado interno (`signatureStatus`). Reglas y por qué está aparte del catálogo de estados de
 * contratos: `compartido/firmaDocumentos.ts`.
 */
export interface IEstadoFirma extends Document {
  tenantId: Types.ObjectId;
  entidad: "vacacion" | "pedido" | "compensatorio";
  base: "solicitud" | "envio_documentacion" | "pending" | "sent" | "signed";
  nombre: string;
  color: string;
  categoriaIds: Types.ObjectId[];
  esBase: boolean;
  /** Paso del flujo (Dependencias); null = fuera del flujo. */
  paso: number | null;
}

const estadoFirmaSchema = new Schema<IEstadoFirma>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    entidad: { type: String, enum: ["vacacion", "pedido", "compensatorio"], required: true },
    base: { type: String, enum: ["solicitud", "envio_documentacion", "pending", "sent", "signed"], required: true },
    nombre: { type: String, required: true, trim: true, maxlength: 40 },
    color: { type: String, required: true },
    categoriaIds: [{ type: Schema.Types.ObjectId, ref: "OrderConfig" }],
    esBase: { type: Boolean, default: false },
    paso: { type: Number, default: null },
  },
  { timestamps: true, collection: "estados_firma" },
);

estadoFirmaSchema.index({ tenantId: 1, entidad: 1, base: 1 });

export const EstadoFirma = mongoose.model<IEstadoFirma>("EstadoFirma", estadoFirmaSchema);
