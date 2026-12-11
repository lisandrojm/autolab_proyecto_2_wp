import mongoose, { Schema, type Model } from "mongoose";

/**
 * LOS CORRELATIVOS DE LA PLATAFORMA (§3.10 de la propuesta). Un documento por serie y tenant, con el
 * último número entregado: `_id` es `<serie>:<tenantId>` y `seq` el número. Lo escribe
 * `services/contadores.ts` con `$inc`, que es atómico: dos pedidos al mismo tiempo nunca reciben el
 * mismo número.
 *
 * Series: `documentos` (códigos «ID-000123»), `pedidos` («ABC-ORD-000123») y `partes` («ABC-REG-000123»).
 */
export interface IContador {
  _id: string;
  seq: number;
}

const contadorSchema = new Schema<IContador>({ _id: { type: String, required: true }, seq: { type: Number, default: 0 } }, { collection: "contadores", versionKey: false });

export const Contador: Model<IContador> = (mongoose.models.Contador as Model<IContador>) || mongoose.model<IContador>("Contador", contadorSchema);
