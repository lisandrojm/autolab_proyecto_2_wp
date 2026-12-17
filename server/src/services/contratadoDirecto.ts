import { Types } from "mongoose";
import { Info, IInfo } from "../models/Info.js";
import { TipoContrato } from "../models/TipoContrato.js";
import { resolverEstadoPorPropositos } from "../utils/estadoCarpetas.js";
import { quedaContratadoAlCrearse, tipoEnviaAFirmar } from "../compartido/estadosFirma.js";
import { Project } from "../models/Project.js";
import { Tenant } from "../models/Tenant.js";
import { getTenantDropboxConfig, copyEntry } from "./dropboxService.js";
import { resolverContratadosSinFirma } from "../utils/estadoCarpetas.js";

const ESTADO_TYPE = "estado-empleado";

/**
 * EL ESTADO «CONTRATADO» (paso 6 de Gestión de Contratos): el último del circuito, al que llega el
 * contrato cuando Dropbox Sign devuelve el firmado (la carpeta con propósito «firmados»). No hay un
 * nombre fijo: se resuelve por la configuración del tenant, como el de Envío de documentación.
 */
export async function estadoContratado(): Promise<IInfo | null> {
  const nombre = await resolverEstadoPorPropositos(["firmados"]);
  return nombre ? Info.findOne({ type: ESTADO_TYPE, name: nombre }).lean<IInfo>() : null;
}

/**
 * TIPOS QUE NO PASAN POR EL CIRCUITO (28/10/2026): un contrato nuevo de un tipo que no manda nada a
 * firmar y no lleva trámite impositivo no tiene nada que hacer en los pasos 1 a 5. Queda
 * contratado al crearse. Devuelve ese estado, o null si el contrato sigue el circuito normal.
 *
 * DESDE EL 14/11/2026 LOS DE SERVICIOS (constancia de CUIT) NO: aunque no firmen nada pasan por Trámite
 * impositivo › Constancia de CUIT, y recién con el CUIT validado van a Contratos (`destinoSiNoSeFirma`).
 * Salvo que el tipo tenga apagado «Valida el CUIT en ARCA antes de Contratos» (25/11/2026): Servicios
 * Adicional e Intercambio, donde nadie factura. Ver `quedaContratadoAlCrearse`.
 *
 * Si genera alta lo dice el estado impositivo que ya trae el contrato (el de su plantilla): el
 * `generaAlta` guardado en el tipo quedó viejo, ahora lo decide ese estado (ver ContractTypesTab).
 */
/**
 * TERMINADO EL TRÁMITE IMPOSITIVO, LOS QUE NO SE FIRMAN VAN A CONTRATADOS (29/10/2026). La constancia de
 * CUIT archivada (o el alta registrada) llevaba el contrato a «Envío de documentación», la bandeja
 * Generar Documentos, aunque su tipo no mande nada a firmar: quedaba ahí diciendo «No se firma». Si el
 * tipo no firma nada —contando la firma del alta sólo si el contrato viene de un alta temprana—, el
 * destino pasa a ser Contratados. Sólo contratos de WeProdu (solicitud o «Agregar miembro»), como el
 * paso 6. Devuelve el estado que corresponde, o el mismo destino.
 */
export async function destinoSiNoSeFirma(contrato: any, destino: IInfo): Promise<IInfo> {
  if (!(contrato?.solicitudId || contrato?.origen === "agregar_miembro")) return destino;
  const final = await estadoContratado();
  if (!final?.data?.id || final.data.id === destino.data?.id) return destino;
  if ((Number(destino.data?.ordenDependencia) || 0) >= (Number(final.data?.ordenDependencia) || 0)) return destino;
  // Un destino impositivo es el trámite mismo, no lo que viene después: ése no se saltea.
  if ((destino.data as any)?.esImpositivo) return destino;
  const contratoId = contrato?.contrato_id;
  if (!contratoId || !Types.ObjectId.isValid(String(contratoId))) return destino;
  const tipo: any = await TipoContrato.findById(contratoId).select("data.requiereFirma data.requiereFirmaRelease data.requiereFirmaAlta data.seSumaAVigente").lean();
  if (!tipo) return destino;
  const actual: any = contrato.estado_id != null ? await Info.findOne({ type: ESTADO_TYPE, "data.id": Number(contrato.estado_id) }).select("data.tipoImpositivo").lean() : null;
  const generaAlta = actual?.data?.tipoImpositivo === "alta_temprana_afip";
  return tipoEnviaAFirmar({ ...(tipo.data || {}), generaAlta }) ? destino : (final as IInfo);
}

/**
 * ¿Al contrato se le genera algo en Generar Documentos (contrato o release)? Un tipo que sólo firma el
 * alta, o nada, no: ése no tiene que esperar documentos para avanzar. Sin tipo, sí (como la pantalla).
 */
export async function tipoGeneraDocumentos(contrato: any): Promise<boolean> {
  const contratoId = contrato?.contrato_id;
  if (!contratoId || !Types.ObjectId.isValid(String(contratoId))) return true;
  const tipo: any = await TipoContrato.findById(contratoId).select("data.requiereFirma data.requiereFirmaRelease").lean();
  if (!tipo) return true;
  return tipo.data?.requiereFirma !== false || tipo.data?.requiereFirmaRelease !== false;
}

export async function estadoDirectoAContratado(contratoId: unknown, estadoId: unknown): Promise<IInfo | null> {
  if (!contratoId || !Types.ObjectId.isValid(String(contratoId))) return null;
  const tipo: any = await TipoContrato.findById(contratoId).select("data.requiereFirma data.requiereFirmaRelease data.requiereFirmaAlta data.validaCuit data.seSumaAVigente").lean();
  if (!tipo) return null;
  const estadoActual: any = Number.isFinite(Number(estadoId)) && estadoId !== "" && estadoId != null ? await Info.findOne({ type: ESTADO_TYPE, "data.id": Number(estadoId) }).select("data.tipoImpositivo").lean() : null;
  // Servicios (constancia de CUIT) no nace contratado aunque no firme nada: primero se valida el CUIT, salvo que el tipo lo tenga apagado (ver `quedaContratadoAlCrearse`).
  if (!quedaContratadoAlCrearse(tipo.data || {}, estadoActual?.data?.tipoImpositivo)) return null;
  return estadoContratado();
}

/**
 * LA CONSTANCIA, COPIADA A «CONTRATADOS SIN FIRMA» (29/10/2026). Un contrato que no se firma no tiene
 * documento firmado que quede en la carpeta del estado final; lo único que tiene es la constancia de
 * CUIT archivada. Se COPIA —el original sigue en la carpeta del trámite, que es la que vigila el
 * escaneo— a la carpeta de los contratados sin firma. Best-effort: si Dropbox falla, el contrato ya
 * está en Contratados igual y queda el motivo en el log. Devuelve el path copiado o el motivo.
 */
export async function copiarConstanciaAContratados(projectId: unknown, contrato: any): Promise<{ path?: string; motivo?: string }> {
  const origen = String(contrato?.constanciaAfipDropboxPath || "");
  if (!origen) return { motivo: "el contrato no tiene constancia archivada" };
  try {
    const proyecto: any = await Project.findById(projectId).select("tenantId").lean();
    const tenant = proyecto?.tenantId ? await Tenant.findById(proyecto.tenantId).lean() : null;
    const cfg = getTenantDropboxConfig(tenant);
    if (!cfg) return { motivo: "Dropbox no está conectado" };
    const { carpeta } = await resolverContratadosSinFirma();
    if (!carpeta) return { motivo: "no hay carpeta de Constancia de CUIT de la que deducir «Contratados/Sin firma»" };
    const nombre = origen.split("/").pop();
    const copia = await copyEntry(String(proyecto.tenantId), cfg, origen, `${carpeta.replace(/\/$/, "")}/${nombre}`);
    return { path: copia.path };
  } catch (e: any) {
    const detalle = e?.response?.data ? JSON.stringify(e.response.data) : e?.message || String(e);
    console.error(`CONTRATADOS: no se pudo copiar la constancia ${origen} a «Contratados sin firma»:`, detalle);
    return { motivo: detalle };
  }
}
