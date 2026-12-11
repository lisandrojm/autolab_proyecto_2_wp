import mongoose, { Types } from "mongoose";
import type { IRequest } from "../models/Request.js";
import { formatoConPrefijo, mayorSufijo, siguienteDeLaSerie } from "../services/contadores.js";

/**
 * El próximo número de parte del tenant («ABC-REG-000123»), del contador `partes` (§3.10),
 * independiente del de pedidos. Si el tenant todavía no tiene contador, arranca desde el mayor número
 * de parte que ya exista.
 */
export async function getNextReportNumber(tenantId: Types.ObjectId, prefix: string): Promise<string> {
  const numero = await siguienteDeLaSerie("partes", tenantId, async () => {
    const Request = mongoose.model<IRequest>("Request");
    const partes = await Request.find({ tenantId }).select("reportNumber").lean().exec();
    return mayorSufijo(partes.map((p) => p.reportNumber), "REG");
  });
  return formatoConPrefijo(prefix, "REG", numero);
}
