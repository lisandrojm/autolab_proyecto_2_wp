import { Types } from "mongoose";
/**
 * CAMPAÑAS DE COMPENSATORIOS (17/12/2026). Ver `models/CampaniaCompensatorio.ts`.
 *
 * El vencimiento de un lote se GUARDA en el lote (la tarea diaria y los avisos lo leen de ahí), así que todo lo
 * que cambia una campaña lanzada (lanzarla, moverle fechas, eliminarla) recalcula el `vencimiento` de los lotes de su
 * período con `vencimientoConCampanias`, y los lotes nuevos nacen con `resolverVencimiento`. Lo ya vencido
 * (`EXPIRED`) o anulado no se toca: una campaña no revive días perdidos.
 */
export declare const NOVEDAD_COMPENSATORIO_CAMPANIA = "compensatorio_campania";
/** El vencimiento de lo que se genera hoy, con las campañas lanzadas del tenant. Se arma una vez por proceso. */
export declare function resolverVencimiento(tenantId: Types.ObjectId | string): Promise<(fechaOrigen: string) => string>;
export interface DatosCampania {
    nombre: string;
    desde: string;
    hasta: string;
    fechaLimite: string;
}
/** Por persona: lo ganado en el período, lo tomado, lo vencido y lo que le queda; y su saldo global. */
export declare function detalleDeCampania(tenantId: Types.ObjectId, id: string, hoy?: string): Promise<{
    campania: any;
    filas: {
        userId: string;
        persona: any;
        ganados: number;
        tomados: number;
        vencidos: number;
        disponibles: number;
        vence: string;
        saldoGlobal: number;
    }[];
}>;
export declare function listarCampanias(tenantId: Types.ObjectId, hoy?: string): Promise<any[]>;
export declare function crearCampania(tenantId: Types.ObjectId, d: DatosCampania, quien: string): Promise<import("mongoose").Document<unknown, {}, import("../../models/CampaniaCompensatorio.js").ICampaniaCompensatorio, {}, {}> & import("../../models/CampaniaCompensatorio.js").ICampaniaCompensatorio & Required<{
    _id: Types.ObjectId;
}> & {
    __v: number;
}>;
export declare function actualizarCampania(tenantId: Types.ObjectId, id: string, d: DatosCampania, hoy?: string): Promise<{
    lotesMovidos: number;
}>;
export declare function lanzarCampania(tenantId: Types.ObjectId, id: string, quien: string, hoy?: string): Promise<{
    lotesMovidos: number;
    avisadas: number;
}>;
export declare function eliminarCampania(tenantId: Types.ObjectId, id: string, hoy?: string): Promise<{
    lotesMovidos: number;
}>;
