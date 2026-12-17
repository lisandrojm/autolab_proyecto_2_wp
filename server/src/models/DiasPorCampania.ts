import mongoose, { Schema, Types } from "mongoose";

/**
 * Los Días Extra y el «Días Empresa» de una persona en la campaña de un año (11/12/2026, ver
 * `compartido/vacaciones/diasPorCampania.ts`). Un campo ausente = no se cargó en esta campaña (puede heredar de la ficha).
 *
 * El `_id` es «tenant:persona:año»: hace de clave única sin necesitar un índice aparte.
 * No va en `user_vacation_balances`: ahí la sola existencia del registro significa «saldo cargado a mano».
 */
export interface IDiasPorCampania {
  _id: string;
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  anio: number;
  diasExtra?: number;
  usarDiasEmpresa?: boolean;
  actualizadoPor?: Types.ObjectId | null;
}

const esquema = new Schema<IDiasPorCampania>(
  {
    _id: { type: String, required: true },
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    anio: { type: Number, required: true },
    diasExtra: { type: Number, min: 0 },
    usarDiasEmpresa: { type: Boolean },
    actualizadoPor: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, collection: "dias_por_campania" },
);

export const DiasPorCampania = mongoose.model<IDiasPorCampania>("DiasPorCampania", esquema);
