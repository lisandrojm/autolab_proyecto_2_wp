import mongoose, { Schema, Document, Types } from "mongoose";

export interface IShift extends Document {
  tenantId: Types.ObjectId;
  name: string;
  /**
   * Días en que se trabaja el turno (0 = domingo … 6). DERIVADO (04/12/2026): no se carga, sale de los días en
   * que abren las sedes donde vale (`compartido/diasDesdeSedes.ts`, lo escribe `services/diasDeTurnos.ts`).
   * Queda en el modelo porque lo leen cumplimiento, superposición, reemplazos, mobile, etc.
   */
  days: number[]; // [0-6]
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  order: number;
  description?: string;
  isSystem: boolean;
  /**
   * En qué sedes vale (03/12/2026): `data.id` del Info «sede», como `Project.metadata.sedeIds`.
   * Vacío = en TODAS (lo que eran todos los turnos antes). La regla está en `compartido/areaTurno.ts`
   * (`turnoValeEnSede`).
   */
  sedeIds: number[];
  /**
   * El horario del turno EN CADA SEDE (04/12/2026): «Mañana» va 08–16 en Huidobro y 09–15 en Tronador sin
   * que cada proyecto lo tenga que fijar. Entre el override del proyecto y el horario por defecto
   * (`startTime`/`endTime`); el orden está en `compartido/horarioTurno.ts` (`horarioDelTurno`).
   * `dias` también es DERIVADO: son los días en que abre esa sede (una fila por sede).
   */
  horariosPorSede: { sedeId: number; startTime: string; endTime: string; dias?: number[] }[];
  createdAt: Date;

  updatedAt: Date;
}

const shiftSchema = new Schema<IShift>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    name: { type: String, required: true, trim: true },
    order: { type: Number, default: 0 },
    days: { type: [Number], required: true, default: [1, 2, 3, 4, 5] },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    description: { type: String, trim: true },
    isSystem: { type: Boolean, default: false },
    sedeIds: { type: [Number], default: [] },
    horariosPorSede: {
      type: [new Schema({ sedeId: { type: Number, required: true }, startTime: { type: String, required: true }, endTime: { type: String, required: true }, dias: { type: [Number], default: undefined } }, { _id: false })],
      default: [],
    },
  },

  { timestamps: true }
);

shiftSchema.index({ tenantId: 1, name: 1 }, { unique: true });

export const Shift = mongoose.model<IShift>("Shift", shiftSchema);
