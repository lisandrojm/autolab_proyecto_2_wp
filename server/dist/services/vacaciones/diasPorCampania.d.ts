import { Types } from "mongoose";
import { type DiasDeCampania } from "../../compartido/vacaciones/diasPorCampania.js";
/** `ficha`: las personas con sus dos campos viejos (`extraVacationDays`, `usarDiasEmpresa`), de donde se hereda. */
export declare function lectorDeDiasPorCampania(tenantId: unknown, anio: number, userIds?: unknown[]): Promise<{
    campania: string | null;
    de: (ficha: any) => DiasDeCampania;
}>;
export declare class ErrorDiasPorCampania extends Error {
}
export declare function guardarDiasPorCampania(tid: Types.ObjectId, anio: number, items: {
    userId: string;
    diasExtra?: number;
    usarDiasEmpresa?: boolean;
}[], actorId: string): Promise<number>;
