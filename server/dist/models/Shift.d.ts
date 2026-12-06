import mongoose, { Document, Types } from "mongoose";
export interface IShift extends Document {
    tenantId: Types.ObjectId;
    name: string;
    /**
     * Días en que se trabaja el turno (0 = domingo … 6). DERIVADO (04/12/2026): no se carga, sale de los días en
     * que abren las sedes donde vale (`compartido/diasDesdeSedes.ts`, lo escribe `services/diasDeTurnos.ts`).
     * Queda en el modelo porque lo leen cumplimiento, superposición, reemplazos, mobile, etc.
     */
    days: number[];
    startTime: string;
    endTime: string;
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
    horariosPorSede: {
        sedeId: number;
        startTime: string;
        endTime: string;
        dias?: number[];
    }[];
    createdAt: Date;
    updatedAt: Date;
}
export declare const Shift: mongoose.Model<IShift, {}, {}, {}, mongoose.Document<unknown, {}, IShift, {}, {}> & IShift & Required<{
    _id: Types.ObjectId;
}> & {
    __v: number;
}, any>;
