import UserProject from "../models/UserProject.js";
import { ContratoAnulado } from "../models/ContratoAnulado.js";
import { conInactivos } from "./vinculosInactivos.js";

/**
 * LO QUE NO SE BORRA (D3, paso 4; lo decidió el usuario el 15/12/2026).
 *
 * Borrar un proyecto o una persona se llevaba sus vínculos con todos sus contratos (o los dejaba
 * huérfanos): contratos firmados, altas en ARCA, recibos. Ahora, si tienen historia, no se borran:
 * el proyecto se archiva y la persona se marca inactiva, que es lo que ya existe para eso. Sin
 * historia (un proyecto o un registro que nunca tuvo contratos) se siguen borrando.
 *
 * Cuenta los contratos de sus vínculos, también de los inactivos y los anulados (las lápidas), y los
 * anulados de vínculos que se borraron antes de esta regla (sólo están en el archivo).
 */
export async function contratosEnLaHistoria(filtro: { projectId: unknown } | { userId: unknown }): Promise<number> {
  const vinculos: any[] = await conInactivos(UserProject.find(filtro)).select("contracts.contratoKey").lean();
  const enVinculos = vinculos.reduce((n, v) => n + ((v.contracts as unknown[]) || []).length, 0);
  const sueltos = await ContratoAnulado.countDocuments({ ...filtro, vinculoEliminado: true });
  return enVinculos + sueltos;
}

/** El texto del rechazo, con cuántos contratos y qué hacer en cambio. */
export function porQueNoSeBorra(que: "proyecto" | "persona" | "solicitud", contratos: number): string {
  const cuantos = contratos === 1 ? "1 contrato" : `${contratos} contratos`;
  if (que === "proyecto") return `Este proyecto tiene ${cuantos} en su historia: no se borra, porque se perderían. Si ya no se usa, cambiale el estado a «Archivado».`;
  if (que === "solicitud") return `Esta solicitud tiene ${cuantos} en su historia: no se borra, porque se perderían.`;
  return `Esta persona tiene ${cuantos} en su historia: no se borra, porque se perderían. Si ya no trabaja, marcala como inactiva.`;
}
