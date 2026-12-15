import { ClientSession, Types } from "mongoose";
/**
 * ANTES DE GUARDAR: valida lo que el server exige y pone lo que sólo el server pone. Modifica
 * `metadata`. Devuelve el motivo del rechazo, o `null` si se puede guardar.
 */
export declare function prepararSolicitudNueva(tenantId: Types.ObjectId, creadorId: string, metadata: any): Promise<string | null>;
/**
 * EL NOMBRE DE LA SOLICITUD TIENE QUE SER EL DE LA PERSONA A LA QUE APUNTA (15/12/2026).
 *
 * Al aprobar, el contrato va a la ficha de `solicitudUserId`, pero todas las pantallas muestran el nombre.
 * Si no coinciden, el contrato termina en otra persona sin que nadie lo vea (13 casos en noviembre, ver
 * `compartido/nombresCoinciden.ts`). Devuelve el motivo del rechazo, o `null`.
 */
export declare function personaDeLaSolicitudNoCoincide(tenantId: Types.ObjectId, metadata: any): Promise<string | null>;
/** El rol por defecto del tenant, que es con el que nace un alta que no pide otro. */
export declare function rolesPorDefecto(tenantId: Types.ObjectId, session?: ClientSession): Promise<string[]>;
/** Editada una solicitud, su registro en Dropbox se reescribe: si no, seguiría diciendo lo pedido al principio. */
export declare function efectosDeSolicitudEditada(tenantId: Types.ObjectId, user: any, nombreAnterior?: string): void;
/**
 * DESPUÉS DE GUARDAR: lo que la solicitud dispara afuera. Cada efecto con su propio catch donde hace
 * falta: la solicitud ya existe, y eso es lo que no se puede perder.
 */
export declare function efectosDeSolicitudNueva(tenantId: Types.ObjectId, creadorId: string, user: any): Promise<void>;
