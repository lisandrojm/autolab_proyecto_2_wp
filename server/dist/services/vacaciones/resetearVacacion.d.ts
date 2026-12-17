import { type IVacation } from "../../models/Vacation.js";
/**
 * RESETEAR UNA SOLICITUD DE VACACIONES (08-09/12/2026, pedido del usuario: «si la elimino, que se resetee todo»). Es lo
 * que hace el tacho de Solicitudes y, desde el 09/12, también borrar su documento desde las bandejas de Dropbox Sign:
 *   · se borra la solicitud y los días reservados o tomados vuelven al saldo;
 *   · si era de la campaña de goce, la invitación vuelve a cero (sin acuse, propuesta, asignación ni aviso) y le llega
 *     de nuevo «Elegí tus vacaciones» (`alSalirDeLaCampania` con `porAdmin`);
 *   · si no, y la borró el administrador, le llega «Podés pedir tus vacaciones de nuevo»;
 *   · su documento sale del circuito de Dropbox Sign (cola del bot y registro del código).
 * `porAdmin`: la borró alguien que no es la dueña.
 */
export declare function resetearVacacion(existente: IVacation, opciones: {
    actorId: string | null;
    porAdmin: boolean;
}): Promise<void>;
