import { ConfigCompensatorios } from "../../models/ConfigCompensatorios.js";
import { Pdf, type IPdf } from "../../models/Pdf.js";

/**
 * LA PLANTILLA DEL DOCUMENTO DE COMPENSATORIOS (18/12/2026, pedido del usuario: «tiene que ser igual al de pedidos pero
 * creemos uno junto con su plantilla, como vacaciones»). Es una plantilla más (`Pdf`, código «compensatorio»), que se
 * edita en Plantillas | Compensatorios. La primera vez se crea con el mismo texto que tenía el tipo de pedido
 * «Compensatorio»: la autorización y el art. 18 del convenio 634/11.
 */
export const PLANTILLA_COMPENSATORIO = {
  name: "Solicitud de Compensatorio",
  title: "AUTORIZACIÓN GENERAL DE SOLICITUDES DE RECURSOS HUMANOS",
  usaMembrete: true,
  content: [
    "<p>Por la presente notifico que hemos aprobado su solicitud de Compensatorio para el/los día/s {{fechas}}.</p>",
    "<p></p>",
    "<p>Art.18° - Compensatorios (Convenio 634/11 - Satsaid)</p>",
    "<p>El trabajador podrá hacer goce de los francos compensatorios a partir de la semana subsiguiente de haber sido generados y hasta el 31 de marzo del año siguiente. La solicitud debe ser comunicada al departamento de Recursos Humanos de las empresas con un mínimo de siete (7) días corridos de anticipación y su goce no podrá superar los siete (7) días de goce continuos. Las empresas podrán rechazar la solicitud en caso de que la misma sea efectuada simultáneamente por más de un trabajador de una misma área o sector. Si la empresa no hubiera concedido el franco compensatorio por cualquier causa y el plazo para que el trabajador goce de la misma se venciera, aquel hará uso de su derecho, previa notificación fehaciente de modo que las licencias compensatorias concluyan antes del 31 de marzo del año siguiente de haber sido generados.</p>",
  ].join(""),
};

/** Si el tenant no tiene ninguna con ese código, la crea. El índice único (tenant + código) evita dos a la vez. */
export async function asegurarPlantillaDeCompensatorio(tenantId: unknown): Promise<void> {
  if (await Pdf.exists({ tenantId, code: "compensatorio" })) return;
  await Pdf.updateOne({ tenantId, code: "compensatorio" } as any, { $setOnInsert: { ...PLANTILLA_COMPENSATORIO, isActive: true } }, { upsert: true }).catch((e: any) => {
    if (e?.code !== 11000) throw e;
  });
}

/** La que eligió la configuración, si sigue activa; si no, la del código «compensatorio». null = está desactivada. */
export async function plantillaDeCompensatorio(tenantId: unknown): Promise<IPdf | null> {
  const cfg: any = await ConfigCompensatorios.findOne({ tenantId } as any).select("pdfId").lean();
  if (cfg?.pdfId) {
    const elegida = await Pdf.findOne({ _id: cfg.pdfId, tenantId, isActive: true } as any);
    if (elegida) return elegida;
  }
  await asegurarPlantillaDeCompensatorio(tenantId);
  return Pdf.findOne({ tenantId, code: "compensatorio", isActive: true } as any);
}
