import mongoose, { Schema, Document, Model } from "mongoose";

export interface IBanco extends Document {
  externalId: string;
  name: string;
  /** Tipo de entidad financiera: "banco" | "billetera_virtual" | "otro". */
  tipoEntidad?: string;
  /**
   * Si se ofrece en los selectores (registro, alta de usuario). Una inactiva NO se borra: quien ya la
   * tiene cargada la sigue viendo, pero nadie nuevo la puede elegir. Ausente = activa, así las
   * entidades cargadas antes de este campo no desaparecen de golpe.
   */
  activo?: boolean;
  data: {
    id: number;
    nombre: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

const bancoSchema = new Schema<IBanco>(
  {
    externalId: { type: String },
    name: { type: String, required: true },
    tipoEntidad: { type: String },
    activo: { type: Boolean, default: true },
    data: {
      id: { type: Number },
      nombre: { type: String },
    },
  },
  {
    timestamps: true,
    collection: "bancos",
  }
);

// Se busca por `data.id` (registroLinks) y se importa por `externalId`.
bancoSchema.index({ externalId: 1 }, { unique: true, name: "codigo_unico", partialFilterExpression: { externalId: { $gt: "" } } });
bancoSchema.index({ "data.id": 1 }, { unique: true, name: "id_unico", partialFilterExpression: { "data.id": { $type: "number" } } });

export const Banco: Model<IBanco> = mongoose.model<IBanco>("Banco", bancoSchema);
