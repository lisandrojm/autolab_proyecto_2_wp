import { Types } from "mongoose";
import { type RevisionSolicitud } from "../../compartido/compensatorios/solicitud.js";
import { type Nivel } from "../../compartido/vacaciones/etapaDeAprobacion.js";
/**
 * BANCO DE COMPENSATORIOS (15/12/2026): la solicitud de la persona.
 *
 * Jerarquía (pedido del usuario): Colaborador → Supervisor de su área/turno → Coordinador del proyecto, y con el
 * coordinador queda APROBADA. Se reusa la cadena de Vacaciones (`cadenaDeAprobacion`): un nivel sin nadie se saltea,
 * lo de un supervisor lo aprueba sólo el coordinador, y lo de un coordinador (o sin cadena) el admin.
 *
 * Al aprobar: un consumo por día (FIFO estricto, «sol:<solicitud>:<fecha>») y la persona queda ausente
 * «Compensatorios» en los partes ya cargados de ese día; si el parte todavía no existe, la app la precarga así
 * (decisión del usuario: el sistema no crea partes).
 */
export declare const NOVEDAD_COMPENSATORIO_PARA_APROBAR = "compensatorio_para_aprobar";
export declare const NOVEDAD_COMPENSATORIO_RESUELTO = "compensatorio_resuelto";
/** Lo que va a decir la revisión: saldo, aviso, bloques, superposición y compañeros. */
export declare function revisar(tenantId: Types.ObjectId, userId: string, fechas: string[], opciones?: {
    excluirSolicitudId?: string;
    ignorarAviso?: boolean;
}): Promise<RevisionSolicitud>;
export declare function crearSolicitud(tenantId: Types.ObjectId, userId: string, datos: {
    fechas: string[];
    comentario?: string;
}, actorId: string): Promise<import("../../models/SolicitudCompensatorio.js").ISolicitudCompensatorio & Required<{
    _id: Types.ObjectId;
}> & {
    __v: number;
}>;
/** En qué paso está: supervisor, coordinador o admin (lo del coordinador, o sin nadie en la cadena). */
export declare function pasoDe(s: any): Nivel | "admin" | null;
/** Aprueba el paso que le toca a `quien` (supervisor o coordinador). Con el coordinador queda aprobada. */
export declare function aprobarEtapa(tenantId: Types.ObjectId, id: string, quien: string): Promise<any>;
/** El admin aprueba cualquier solicitud pendiente (lo de un coordinador, o sin cadena, sólo lo puede él). */
export declare function aprobarComoAdmin(tenantId: Types.ObjectId, id: string, quien: string): Promise<import("mongoose").FlattenMaps<import("../../models/SolicitudCompensatorio.js").ISolicitudCompensatorio> & Required<{
    _id: Types.ObjectId;
}> & {
    __v: number;
}>;
export declare function rechazar(tenantId: Types.ObjectId, id: string, quien: string, esAdmin: boolean, motivo: string): Promise<import("mongoose").FlattenMaps<import("../../models/SolicitudCompensatorio.js").ISolicitudCompensatorio> & Required<{
    _id: Types.ObjectId;
}> & {
    __v: number;
}>;
/** La persona cancela la suya (pendiente, o aprobada hasta N días antes); el admin, cualquiera. Devuelve los días. */
export declare function cancelar(tenantId: Types.ObjectId, id: string, quien: string, esAdmin: boolean, motivo?: string): Promise<import("mongoose").FlattenMaps<import("../../models/SolicitudCompensatorio.js").ISolicitudCompensatorio> & Required<{
    _id: Types.ObjectId;
}> & {
    __v: number;
}>;
/** Para la bandeja: lo que espera a `quien` (supervisor/coordinador) y, al admin, todo lo pendiente. */
export declare function listarSolicitudes(tenantId: Types.ObjectId, filtro: {
    quien: string;
    esAdmin: boolean;
    estado?: string;
    userId?: string;
    soloMias?: boolean;
}): Promise<any[]>;
/** Los que tienen compensatorio aprobado ese día en el proyecto: la app los precarga ausentes al cargar el parte. */
export declare function aprobadosDelDia(tenantId: Types.ObjectId, fecha: string, projectId?: string | null): Promise<string[]>;
