import { Vacation, type IVacation } from "../../models/Vacation.js";
import { Notification } from "../../models/Notification.js";
import { DocumentoGenerado } from "../../models/DocumentoGenerado.js";
import { DropboxSignEnvio } from "../../models/DropboxSignEnvio.js";
import { adjustBalanceOnRequestChange } from "./crearVacacion.js";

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
export async function resetearVacacion(existente: IVacation, opciones: { actorId: string | null; porAdmin: boolean }): Promise<void> {
  const tenantId = existente.tenantId;
  await Vacation.deleteOne({ _id: existente._id, tenantId });
  if (["pending", "pre_approved", "approved", "delivered"].includes(existente.status)) {
    await adjustBalanceOnRequestChange(tenantId, existente.userId, new Date(existente.startDate).getFullYear(), existente.daysRequested, "cancel");
  }
  // Fuera del circuito de Dropbox Sign: lo que quedara en la cola no se manda y el código ya no apunta a nada.
  const docs = await DocumentoGenerado.find({ tenantId, clase: "vacacion", refId: existente._id }).select("_id codigo").lean();
  if (docs.length) {
    await DropboxSignEnvio.deleteMany({ tenantId, codigo: { $in: docs.map((d: any) => d.codigo) }, estado: "en_cola" });
    await DocumentoGenerado.updateMany({ _id: { $in: docs.map((d: any) => d._id) } }, { $unset: { clase: "", refId: "" } });
  }
  if (existente.campaniaId) {
    await import("./campaniaVacaciones.js")
      .then((m) => m.alSalirDeLaCampania(existente, "Eliminada", false, { eliminadaPor: opciones.actorId, porAdmin: opciones.porAdmin }))
      .catch((e) => console.error("[CAMPANIA] eliminación:", e?.message || e));
  } else if (opciones.porAdmin) {
    await Notification.create({
      tenantId,
      userId: existente.userId,
      type: "vacation",
      title: "Podés pedir tus vacaciones de nuevo",
      message: `Tu solicitud de vacaciones N°: ${existente.vacationNumber} se reseteó: los días volvieron a tu saldo y la podés pedir de nuevo desde la app.`,
      linkUrl: "/vacations",
    }).catch((e) => console.error("[VACATIONS] aviso de reseteo:", e?.message || e));
  }
}
