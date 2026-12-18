import mongoose, { Types } from "mongoose";
/**
 * QUÉ SE DECIDIÓ CON UN CONTRATO POR VENCER: RENOVARLO O DEJARLO VENCER.
 *
 * Es lo que saca un contrato de la pestaña «Por vencer» de Contratación (ver
 * `services/contratosPorVencer.ts`). Sin esto la lista no tiene memoria: el mismo contrato volvería a
 * aparecer cada día hasta su fecha de baja, aunque alguien ya lo hubiera resuelto.
 *
 * EL CONTRATO SE IDENTIFICA POR (UserProject, fecha de baja, POSICIÓN EN EL ARRAY). Los contratos son
 * subdocumentos sin `_id` (`UserProject.contracts[]`), así que nombrarlos es nombrar su posición —lo
 * mismo que ya hacen editar, descargar y subir documentación—.
 *
 * La posición se sumó porque acá decía que dentro de una misma asignación dos contratos no terminan
 * el mismo día, y NO ES CIERTO: en la base hay 515 pares (asignación, fecha de baja) con más de un
 * contrato. La lista dibujaba dos filas con la misma identidad y decidir sobre una resolvía la otra
 * en silencio: se guardaba un solo registro y las dos desaparecían de «Por vencer».
 *
 * - `renovar`: se pidió una solicitud de contratación con la etiqueta «Renovación» (`solicitudId`). Si
 *   esa solicitud después se RECHAZA o se CANCELA, el contrato vuelve a la lista: la renovación no pasó.
 * - `dejar_vencer`: no se renueva; el contrato termina en su fecha. Queda quién lo decidió y cuándo.
 *
 * - `pedida` (17/12/2026): el SUPERVISOR (áreas/turnos) pidió renovarlo y espera al coordinador del proyecto, que
 *   la completa y la manda (eso la pasa a `renovar`, conservando `pedidaPor*`) o la rechaza.
 * - `pedido_rechazado`: el coordinador rechazó el pedido del supervisor. El contrato vuelve a la lista marcado.
 *
 * QUÉ PIDE EL SUPERVISOR (18/12/2026, pedido del usuario): `pedido` = "renovar" (lo de siempre) o "no_renovar" (sugiere
 * dejarlo vencer; si el coordinador lo acepta la decisión pasa a `dejar_vencer`). `comentarioPedido`: lo que el supervisor
 * le quiere decir al coordinador, opcional. Lo viejo sin `pedido` es "renovar".
 *
 * Una decisión nueva sobre el mismo contrato pisa a la anterior (se guarda con upsert).
 */
export interface IRenovacionContrato {
    tenantId: Types.ObjectId;
    userProjectId: Types.ObjectId;
    userId?: Types.ObjectId;
    projectId?: Types.ObjectId;
    /** "YYYY-MM-DD": junto con `userProjectId` e `indiceContrato`, la identidad del contrato. */
    fechaBajaContrato: string;
    /** Posición del contrato en `UserProject.contracts`. Lo escrito antes de que esto existiera es 0. */
    indiceContrato: number;
    /** La `contratoKey` del contrato (etapa 2c): la identidad que no depende de la posición. `null` en lo viejo sin backfill. */
    contratoKey?: Types.ObjectId | null;
    decision: "renovar" | "dejar_vencer" | "pedida" | "pedido_rechazado";
    /** Quién pidió la renovación (supervisor) y cuándo. Queda también después de que el coordinador la manda. */
    pedidaPor?: Types.ObjectId;
    pedidaPorNombre?: string;
    pedidaEl?: Date;
    pedido?: "renovar" | "no_renovar";
    comentarioPedido?: string;
    /** Quién rechazó el pedido (coordinador), cuándo y por qué. */
    rechazadaPor?: Types.ObjectId;
    rechazadaPorNombre?: string;
    rechazadaEl?: Date;
    motivoRechazo?: string;
    /** La solicitud de renovación, cuando `decision` es "renovar". */
    solicitudId?: Types.ObjectId;
    decididoPor?: Types.ObjectId;
    decididoPorNombre?: string;
    decididoEl: Date;
}
export declare const RenovacionContrato: mongoose.Model<IRenovacionContrato, {}, {}, {}, mongoose.Document<unknown, {}, IRenovacionContrato, {}, {}> & IRenovacionContrato & {
    _id: Types.ObjectId;
} & {
    __v: number;
}, any>;
