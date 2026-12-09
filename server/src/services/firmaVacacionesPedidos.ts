import path from "node:path";
import { Types } from "mongoose";
import { Vacation } from "../models/Vacation.js";
import { Order } from "../models/Order.js";
import { OrderConfig } from "../models/OrderConfig.js";
import { VacationConfig } from "../models/VacationConfig.js";
import { OrderGeneralConfig } from "../models/OrderGeneralConfig.js";
import { DocumentoGenerado } from "../models/DocumentoGenerado.js";
import { Notification } from "../models/Notification.js";
import { Tenant } from "../models/Tenant.js";
import { createFolder, getTenantDropboxConfig, listFolder, moveEntry, uploadFile } from "./dropboxService.js";
import { desencolar } from "./dropboxSignBot/corridaEnvio.js";
type TenantDropboxConfig = NonNullable<ReturnType<typeof getTenantDropboxConfig>>;
import { resolverCarpetaPorProposito } from "../utils/estadoCarpetas.js";
import { leerAnclas } from "../utils/anclasNombre.js";
import { leerArchivoStorage } from "./firmaDigital/documentos.js";
import { adjustBalanceOnRequestChange } from "./vacaciones/crearVacacion.js";
import { aplicarSiCorresponde } from "./pedidoCambioDeTurno.js";
import type { EntidadFirma } from "../compartido/firmaDocumentos.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * FIRMA DE VACACIONES Y PEDIDOS POR DROPBOX SIGN (parte B, 08/12/2026)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Pedido del usuario: «para Firma pendiente, Firma enviada y Disponible deben ser exactamente las mismas carpetas de
 * Dropbox Sign, ya que todo corre por Dropbox Sign». Las mismas que contratos, sin carpetas nuevas:
 *
 *   Outbox                → Firma pendiente  (signatureStatus «pending»)   — al aprobar se sube el PDF acá.
 *   Pendbox               → Firma enviada    («sent»)                      — el aviso de Dropbox Sign lo movió acá.
 *   Requested signatures  → Disponible       («signed»)                    — volvió firmado: lo mismo que «Firmado».
 *
 * APAGADO POR DEFECTO, un interruptor por entidad (`firmaPorDropboxSign` en VacationConfig / OrderGeneralConfig).
 * Apagado, todo sigue como antes: al aprobar queda «enviada» y la firma se marca a mano.
 *
 * Cómo se reconoce cada archivo: por su código (`ID-…`, como contratos y recibos). Al subirlo, el registro del código
 * (`documentos_generados`) queda con `clase` «vacacion»/«pedido» y `refId` = la solicitud o el pedido. Con esa clase el
 * circuito de contratos lo deja pasar sin tocar ningún contrato (`esDocumentoDelContrato`).
 */

export const CLASES_FIRMA: Record<EntidadFirma, string> = { vacacion: "vacacion", pedido: "pedido" };
const ES_CLASE = (c: unknown): c is "vacacion" | "pedido" => c === "vacacion" || c === "pedido";

/** ¿Está prendida la firma por Dropbox Sign para esa entidad en el tenant? */
export async function firmaPorDropboxSignActiva(tenantId: any, entidad: EntidadFirma): Promise<boolean> {
  const cfg: any = entidad === "vacacion" ? await VacationConfig.findOne({ tenantId }).select("firmaPorDropboxSign").lean() : await OrderGeneralConfig.findOne({ tenantId }).select("firmaPorDropboxSign").lean();
  return cfg?.firmaPorDropboxSign === true;
}

async function dropboxDe(tenantId: any): Promise<TenantDropboxConfig | null> {
  const tenant = await Tenant.findById(tenantId).lean();
  return getTenantDropboxConfig(tenant);
}

/** ¿Ya subió este circuito el documento de esa solicitud o pedido? (para no mandar dos copias al Outbox). */
export async function yaEnDropboxSign(entidad: EntidadFirma, registro: any): Promise<boolean> {
  return !!(await DocumentoGenerado.exists({ tenantId: registro.tenantId, refId: registro._id, clase: CLASES_FIRMA[entidad] }));
}

/**
 * SUBE EL PDF AL OUTBOX y deja la solicitud o el pedido en «Firma pendiente». Lanza si no se puede (sin PDF, sin
 * Dropbox conectado, sin Outbox configurado, el archivo no tiene código): quien llama decide qué hacer (al aprobar,
 * se sigue con la firma manual de siempre).
 */
export async function enviarAOutbox(entidad: EntidadFirma, registro: any): Promise<{ archivo: string; codigo: string }> {
  const url = String(registro.pdfPreAprobacionUrl || "");
  if (!url) throw new Error("no tiene el PDF generado");
  if (await yaEnDropboxSign(entidad, registro)) throw new Error("su documento ya está en el circuito de Dropbox Sign");
  const nombre = path.posix.basename(url);
  const codigo = leerAnclas(nombre).codigo;
  if (!codigo) throw new Error(`el archivo «${nombre}» no tiene código (ID-…): Dropbox Sign no lo podría reconocer`);
  const cfg = await dropboxDe(registro.tenantId);
  if (!cfg) throw new Error("Dropbox no está conectado");
  const carpeta = await resolverCarpetaPorProposito("outbox");
  if (!carpeta) throw new Error("no hay una carpeta Outbox configurada (Configuración › Documentos › Dropbox)");
  await uploadFile(String(registro.tenantId), cfg, `${carpeta}/${nombre}`, leerArchivoStorage(url));
  await DocumentoGenerado.updateOne({ tenantId: registro.tenantId, codigo }, { $set: { clase: CLASES_FIRMA[entidad], refId: registro._id } });
  registro.requiresSignature = true;
  registro.signatureStatus = "pending";
  registro.estadoFirmaId = null;
  await registro.save();
  console.log(`[FIRMA-${entidad.toUpperCase()}] ${nombre} subido al Outbox (${codigo}).`);
  return { archivo: nombre, codigo };
}

/**
 * AL APROBAR (lo llaman las rutas de aprobación): con el interruptor prendido, sube al Outbox. Si no se puede, queda la
 * firma manual de siempre («enviada») y se anota por qué. Devuelve true si quedó en el Outbox.
 */
export async function alAprobarConFirma(entidad: EntidadFirma, registro: any): Promise<boolean> {
  try {
    if (!(await firmaPorDropboxSignActiva(registro.tenantId, entidad))) return false;
    await enviarAOutbox(entidad, registro);
    return true;
  } catch (e: any) {
    console.warn(`[FIRMA-${entidad.toUpperCase()}] No se subió al Outbox (${registro?._id}): ${e?.message || e}. Queda la firma manual.`);
    return false;
  }
}

const registroDe = async (clase: "vacacion" | "pedido", refId: any) => (clase === "vacacion" ? Vacation.findById(refId) : Order.findById(refId).populate("categoryId"));
const VIVO = (r: any) => r && !["rejected", "cancelled"].includes(String(r.status));

/** Pendbox: Dropbox Sign ya lo mandó. «Firma pendiente» → «Firma enviada». Idempotente. */
export async function marcarEnviado(doc: { clase?: string | null; refId?: any }): Promise<string> {
  if (!ES_CLASE(doc.clase) || !doc.refId) return "";
  const r: any = await registroDe(doc.clase, doc.refId);
  if (!VIVO(r)) return ` La ${doc.clase === "vacacion" ? "solicitud" : "pedido"} ya no está vigente: no cambia.`;
  if (r.signatureStatus !== "pending") return r.signatureStatus === "sent" ? " Ya estaba en «Firma enviada»." : "";
  r.signatureStatus = "sent";
  r.signatureSentAt = new Date();
  r.estadoFirmaId = null;
  await r.save();
  const numero = doc.clase === "vacacion" ? r.vacationNumber : r.orderNumber;
  await Notification.create({ tenantId: r.tenantId, userId: r.userId, type: doc.clase === "vacacion" ? "vacation" : "order", title: "Documento para firmar", message: `Te llegó por mail (Dropbox Sign) el documento de ${doc.clase === "vacacion" ? "tus vacaciones" : "tu pedido"} N°: ${numero} para firmar.`, linkUrl: doc.clase === "vacacion" ? "/vacations" : `/orders/${r._id}` }).catch(() => undefined);
  return ` ${doc.clase === "vacacion" ? "La solicitud" : "El pedido"} ${numero} pasó a «Firma enviada».`;
}

/**
 * Requested signatures: volvió firmado. Lo mismo que «Firmado» a mano (rutas mark-signed): la vacación pasa los días a
 * tomados; el pedido aplica el cambio de turno si corresponde. Idempotente.
 */
export async function marcarFirmado(doc: { clase?: string | null; refId?: any }): Promise<string> {
  if (!ES_CLASE(doc.clase) || !doc.refId) return "";
  const r: any = await registroDe(doc.clase, doc.refId);
  if (!VIVO(r) || r.signatureStatus === "signed" || !["pending", "sent"].includes(String(r.signatureStatus))) return "";
  r.signatureStatus = "signed";
  r.signedAt = new Date();
  r.signedBy = r.approvedBy || null;
  r.estadoFirmaId = null;
  if (doc.clase === "vacacion") {
    await r.save();
    await adjustBalanceOnRequestChange(r.tenantId, r.userId, new Date(r.startDate).getFullYear(), r.daysRequested, "sign");
    if (r.approvedBy) await Notification.create({ tenantId: r.tenantId, userId: r.approvedBy, type: "vacation", title: "Documento firmado", message: `Volvió firmado por Dropbox Sign el documento de la solicitud N°: ${r.vacationNumber}.`, linkUrl: `/vacations/${r._id}` }).catch(() => undefined);
    return ` La solicitud ${r.vacationNumber} quedó firmada.`;
  }
  const category = r.categoryId?._id ? r.categoryId : await OrderConfig.findById(r.categoryId);
  await aplicarSiCorresponde(r, category, { tenantId: r.tenantId, porUserId: r.approvedBy ? String(r.approvedBy) : undefined } as any);
  await r.save();
  await Notification.create({ tenantId: r.tenantId, userId: r.userId, type: "order", title: "Firma confirmada", message: `Volvió firmado por Dropbox Sign el documento de tu pedido N°: ${r.orderNumber}.`, linkUrl: `/orders/${r._id}` }).catch(() => undefined);
  return ` El pedido ${r.orderNumber} quedó firmado.`;
}

/**
 * LO CANCELADO SALE DEL OUTBOX (08/12/2026): una solicitud o un pedido rechazado, cancelado o borrado cuyo documento
 * todavía no se mandó (sigue en el Outbox) se saca de la cola del bot y se mueve a «Outbox_cancelados», al lado del
 * Outbox (se crea si no está). Va en el barrido y no en cada ruta de rechazo/cancelación (hay varias, y duplicadas).
 * Lo que ya está en Pendbox ya se mandó: no se toca (al volver firmado, `marcarFirmado` lo ignora).
 */
export async function retirarCanceladosDelOutbox(tenantId: string, cfg: TenantDropboxConfig): Promise<number> {
  const outbox = await resolverCarpetaPorProposito("outbox");
  if (!outbox) return 0;
  const { entries } = await listFolder(tenantId, cfg, outbox);
  const porCodigo = new Map(entries.filter((e) => e.tag === "file").map((e) => [leerAnclas(e.name).codigo, e] as const).filter(([c]) => !!c) as [string, any][]);
  if (!porCodigo.size) return 0;
  const docs: any[] = await DocumentoGenerado.find({ tenantId: new Types.ObjectId(tenantId), codigo: { $in: [...porCodigo.keys()] }, clase: { $in: ["vacacion", "pedido"] } }).select("clase refId codigo").lean();
  const destino = `${path.posix.dirname(outbox)}/Outbox_cancelados`;
  let movidos = 0;
  for (const d of docs) {
    const r: any = d.refId ? await (d.clase === "vacacion" ? Vacation.findById(d.refId).select("status") : Order.findById(d.refId).select("status")) : null;
    if (VIVO(r)) continue;
    const archivo = porCodigo.get(d.codigo)!;
    try {
      await desencolar(tenantId, [d.codigo]);
      await createFolder(tenantId, cfg, destino).catch(() => undefined); // ya existe: sigue
      await moveEntry(tenantId, cfg, archivo.path, `${destino}/${archivo.name}`);
      movidos++;
      console.log(`[FIRMA-VAC-PED] ${archivo.name}: ${d.clase === "vacacion" ? "la solicitud" : "el pedido"} ya no está vigente, sale del Outbox a ${destino}.`);
    } catch (e: any) {
      console.warn(`[FIRMA-VAC-PED] ${archivo.name}: no se pudo sacar del Outbox (${e?.message || e}).`);
    }
  }
  return movidos;
}

/**
 * EL BARRIDO (lo llama el escaneo de Dropbox de cada tenant): mira Pendbox y Requested signatures y, por el código de
 * cada archivo, avanza las solicitudes y pedidos que subió este circuito. Va aparte del escaneo de contratos (que sólo
 * mira archivos con un contrato candidato), así que no depende de que la persona tenga contratos en curso.
 */
export async function barrerFirmaVacacionesPedidos(tenantId: string, cfg: TenantDropboxConfig): Promise<{ enviados: number; firmados: number }> {
  const res = { enviados: 0, firmados: 0 };
  // Sin ninguna entidad prendida, ni se lista Dropbox.
  const [vac, ped] = await Promise.all([firmaPorDropboxSignActiva(tenantId, "vacacion"), firmaPorDropboxSignActiva(tenantId, "pedido")]);
  if (!vac && !ped) return res;
  const clases = [vac && "vacacion", ped && "pedido"].filter(Boolean) as string[];
  await retirarCanceladosDelOutbox(tenantId, cfg).catch((e) => console.warn("[FIRMA-VAC-PED] no se pudo limpiar el Outbox:", e?.message || e));
  for (const [proposito, marcar] of [
    ["pendbox", marcarEnviado],
    ["firmados", marcarFirmado],
  ] as const) {
    const carpeta = await resolverCarpetaPorProposito(proposito);
    if (!carpeta) continue;
    const { entries } = await listFolder(tenantId, cfg, carpeta);
    const codigos = [...new Set(entries.filter((e) => e.tag === "file").map((e) => leerAnclas(e.name).codigo).filter(Boolean) as string[])];
    if (!codigos.length) continue;
    const docs: any[] = await DocumentoGenerado.find({ tenantId: new Types.ObjectId(tenantId), codigo: { $in: codigos }, clase: { $in: clases } }).select("clase refId codigo").lean();
    for (const d of docs) {
      try {
        const texto = await marcar(d);
        if (texto) {
          console.log(`[FIRMA-VAC-PED] ${d.codigo} (${proposito}):${texto}`);
          if (proposito === "pendbox") res.enviados++;
          else res.firmados++;
        }
      } catch (e: any) {
        console.warn(`[FIRMA-VAC-PED] ${d.codigo}: no se pudo avanzar (${e?.message || e}); se reintenta en la próxima pasada.`);
      }
    }
  }
  return res;
}
