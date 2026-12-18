import { Types } from "mongoose";
import { type RevisionSolicitud } from "../../compartido/compensatorios/solicitud.js";
import { type Nivel } from "../../compartido/vacaciones/etapaDeAprobacion.js";
/**
 * BANCO DE COMPENSATORIOS (15/12/2026): la solicitud de la persona.
 *
 * Jerarquía, la de Vacaciones (18/12/2026, pedido del usuario): Colaborador → Supervisor de su área/turno →
 * Coordinador del proyecto → ADMIN. La aprobación final la da el admin desde el panel, no el coordinador. Se reusa
 * la cadena de Vacaciones (`cadenaDeAprobacion`): un nivel sin nadie se saltea, lo de un supervisor pasa sólo por el
 * coordinador, y lo de un coordinador (o sin cadena) va directo al admin. El admin puede aprobar sin esperar a la
 * jerarquía (el panel le avisa quién falta).
 *
 * Mientras está pendiente, sus días quedan RESERVADOS: no se pueden volver a pedir, y al rechazarla o cancelarla
 * vuelven solos. Al aprobarla, si la configuración pide firma, se genera el documento («compensatorio») y sigue el
 * circuito de Dropbox Sign de vacaciones y pedidos.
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
/** Aprueba el paso que le toca a `quien` (supervisor o coordinador) y pasa al siguiente; el último es siempre el admin. */
export declare function aprobarEtapa(tenantId: Types.ObjectId, id: string, quien: string): Promise<any>;
/** LA APROBACIÓN FINAL, la del admin: descuenta los días y manda el documento a firmar. */
export declare function aprobarComoAdmin(tenantId: Types.ObjectId, id: string, quien: string): Promise<import("mongoose").FlattenMaps<import("../../models/SolicitudCompensatorio.js").ISolicitudCompensatorio> & Required<{
    _id: Types.ObjectId;
}> & {
    __v: number;
}>;
/** «Firmado» a mano (firmó en papel o por fuera). No con el documento ya en Dropbox Sign: ése avanza solo. */
export declare function marcarFirmada(tenantId: Types.ObjectId, id: string, quien: string): Promise<import("mongoose").FlattenMaps<import("../../models/SolicitudCompensatorio.js").ISolicitudCompensatorio> & Required<{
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
