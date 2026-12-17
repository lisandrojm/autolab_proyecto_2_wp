import mongoose, { Schema, Document, Types } from "mongoose";

/**
 * CAMPAÑA DE COMPENSATORIOS (17/12/2026, pedido del usuario: «manejarlo como las vacaciones, una campaña que termina
 * cierto día»). Los compensatorios ganados entre `desde` y `hasta` vencen en `fechaLimite` en vez del 31/03 de la
 * configuración; lo que no se tomó para esa fecha se pierde (lo vence la tarea diaria, como cualquier lote).
 * Se piden igual que siempre, día por día.
 *
 *   · borrador: no toca nada.
 *   · lanzada: los lotes del período llevan `vencimiento = fechaLimite` y los nuevos nacen así
 *     (`services/compensatorios/campanias.ts`). Cambiar la fecha límite o eliminarla mueve esos lotes.
 *   · cerrada: no se guarda; es una lanzada cuya fecha límite ya pasó (no se edita ni se elimina).
 */
export type EstadoCampaniaCompensatorio = "borrador" | "lanzada";

export interface ICampaniaCompensatorio extends Document {
  tenantId: Types.ObjectId;
  nombre: string;
  desde: string;
  hasta: string;
  fechaLimite: string;
  estado: EstadoCampaniaCompensatorio;
  creadoPor?: Types.ObjectId | null;
  lanzadaEl?: Date | null;
  lanzadaPor?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const fecha = { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ };

const schema = new Schema<ICampaniaCompensatorio>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    nombre: { type: String, required: true, trim: true },
    desde: fecha,
    hasta: fecha,
    fechaLimite: fecha,
    estado: { type: String, enum: ["borrador", "lanzada"], default: "borrador" },
    creadoPor: { type: Schema.Types.ObjectId, ref: "User", default: null },
    lanzadaEl: { type: Date, default: null },
    lanzadaPor: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, collection: "compensatorios_campanias" },
);

export const CampaniaCompensatorio = mongoose.model<ICampaniaCompensatorio>("CampaniaCompensatorio", schema);
