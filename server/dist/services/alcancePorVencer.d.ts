import { Types } from "mongoose";
/** Las combinaciones área/turno de un contrato. */
export declare const combosDeContrato: (c: any) => {
    areaId: string;
    shiftIds: string[];
    sedeId?: number;
}[];
/** Las combinaciones área/turno de la PERSONA en el proyecto: su fila del equipo, o el contrato si no tiene fila. */
export declare const combosDelMiembro: (fila: any, c: any) => {
    areaId: string;
    shiftIds: string[];
    sedeId?: number;
}[];
export interface AlcanceDeQuienMira {
    /** Los proyectos que supervisa o coordina. */
    projectIds: string[];
    supervisa: Set<string>;
    /** La fila del equipo de cada persona en cada proyecto (`${projectId}:${userId}`). */
    filaDelEquipo: Map<string, any>;
    /** ¿Ve a esta persona (de este vínculo) con este contrato? */
    loVe: (pid: string, up: {
        userId: unknown;
    }, c: any) => boolean;
}
export declare function alcanceDeQuienMira(tenantId: Types.ObjectId | string, userId: string): Promise<AlcanceDeQuienMira>;
