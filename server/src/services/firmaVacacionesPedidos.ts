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
import { getTenantDropboxConfig, listFolder, uploadFile } from "./dropboxService.js";
type TenantDropboxConfig = NonNullable<ReturnType<typeof getTenantDropboxConfig>>;
import { resolverCarpetaPorProposito } from "../utils/estadoCarpetas.js";
import { leerAnclas } from "../utils/anclasNombre.js";
import { borrarArchivoStorage, leerArchivoStorage } from "./firmaDigital/documentos.js";
import { Pdf } from "../models/Pdf.js";
import { DropboxSignEnvio } from "../models/DropboxSignEnvio.js";
import { User } from "../models/User.js";
import { generateOrderPDF, generateVacationPDF } from "../utils/pdfGenerator.js";
import { resolveContractEmpresa } from "../utils/contractEmpresa.js";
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
  registro.firmaEnCircuito = true;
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

/* ═══════════════ GENERAR DOCUMENTOS (paso 2 del flujo, 08/12/2026) ═══════════════
   «Tengo que poder generar el documento como en contratos, y poder elegir la empresa; por defecto la del contrato, y
   automático igual que en contratos». La empresa por defecto es la del contrato vigente de la persona (la misma
   resolución que el PDF de siempre: `resolveContractEmpresa`); se puede elegir otra de las del proyecto. */

/** La empresa por defecto (la del contrato) y las que se pueden elegir (las del proyecto). */
export async function empresasDelDocumento(userId: any): Promise<{ porDefecto: string | null; opciones: { id: string; label: string }[] }> {
  const r = await resolveContractEmpresa(String(userId || ""));
  const opciones = [...r.projectEmpresas];
  if (r.empresa && !opciones.some((o) => o.id === String((r.empresa as any)._id))) opciones.unshift({ id: String((r.empresa as any)._id), label: (r.empresa as any).razonSocial || "Empresa del contrato" });
  return { porDefecto: r.empresa ? String((r.empresa as any)._id) : opciones[0]?.id || null, opciones };
}

/** La plantilla del pedido: la de su categoría o, si no tiene, la del tipo (la misma cuenta que «regenerate-pdf»). */
async function plantillaDelPedido(tenantId: any, category: any): Promise<any> {
  if (category?.pdfId) {
    const t = await Pdf.findOne({ _id: category.pdfId, tenantId, isActive: true });
    if (t) return t;
  }
  const codigo = category?.categoryType === "fecha" ? (category.dateMode === "range" ? "fechaRango" : "fechasMultiples") : category?.categoryType === "dinero" ? "dinero" : category?.categoryType === "objeto" ? "objeto" : category?.categoryType === "cambio_turno" ? "cambioTurno" : "otros";
  return (await Pdf.findOne({ tenantId, code: codigo, isActive: true })) || (codigo === "fechasMultiples" ? await Pdf.findOne({ tenantId, code: "fechaUnica", isActive: true }) : null);
}

/**
 * GENERA (o vuelve a generar) EL PDF con la empresa elegida —sin elegir, la del contrato—. No con el documento ya en
 * Dropbox Sign: el que se firma es el que se mandó. Deja el anterior borrado del disco.
 */
export async function generarDocumento(entidad: EntidadFirma, registro: any, empresaId?: string | null): Promise<string> {
  if (await yaEnDropboxSign(entidad, registro)) throw new Error("ya está en Dropbox Sign: no se vuelve a generar");
  const tenant: any = await Tenant.findById(registro.tenantId).lean();
  const tenantName = tenant?.name || tenant?.slug || "Organización";
  const user: any = await User.findById(registro.userId);
  if (!user) throw new Error("la persona ya no está");
  const empresa = empresaId || (await empresasDelDocumento(registro.userId)).porDefecto || undefined;
  let r: { success: boolean; pdfUrl?: string; error?: string };
  if (entidad === "vacacion") {
    const templateId = registro.rules?.pdfId || (await Pdf.findOne({ tenantId: registro.tenantId, code: { $regex: /^vacaciones$/i }, isActive: true }).select("_id").lean())?._id;
    const template = templateId ? await Pdf.findOne({ _id: templateId, tenantId: registro.tenantId, isActive: true }) : null;
    if (!template) throw new Error("no hay plantilla de vacaciones activa");
    r = await generateVacationPDF(registro, template, user, String(registro.tenantId), tenantName, registro.vacationNumber, empresa);
  } else {
    const category = registro.categoryId?._id ? registro.categoryId : await OrderConfig.findById(registro.categoryId);
    const template = await plantillaDelPedido(registro.tenantId, category);
    if (!template) throw new Error("no hay plantilla para esta categoría de pedido");
    r = await generateOrderPDF(registro, category, template, user, String(registro.tenantId), tenantName, empresa);
  }
  if (!r.success || !r.pdfUrl) throw new Error(r.error || "no se pudo generar el PDF");
  const anterior = registro.pdfPreAprobacionUrl;
  registro.pdfPreAprobacionUrl = r.pdfUrl;
  await registro.save();
  if (anterior && anterior !== r.pdfUrl) borrarArchivoStorage(anterior);
  return r.pdfUrl;
}

/** Lo aprobado que requiere firma, no está firmado y todavía no entró a Dropbox Sign (la bandeja «Generar documentos»). */
export async function paraGenerar(tid: Types.ObjectId, entidad: EntidadFirma): Promise<any[]> {
  const enCircuito = new Set((await DocumentoGenerado.find({ tenantId: tid, clase: entidad }).select("refId").lean()).map((d: any) => String(d.refId)));
  if (entidad === "vacacion") {
    const vs: any[] = await Vacation.find({ tenantId: tid, status: "approved", signatureStatus: { $ne: "signed" }, $or: [{ requiresSignature: true }, { "rules.requiereFirma": true }] })
      .populate("userId", "firstName lastName")
      .select("vacationNumber userId startDate endDate daysRequested signatureStatus pdfPreAprobacionUrl campaniaId approvedAt")
      .sort({ approvedAt: -1 })
      .lean();
    return vs.filter((v) => !enCircuito.has(String(v._id)));
  }
  const os: any[] = await Order.find({ tenantId: tid, status: "approved", signatureStatus: { $ne: "signed" } })
    .populate("userId", "firstName lastName")
    .populate("categoryId", "name requiresSignature")
    .select("orderNumber userId categoryId category signatureStatus pdfPreAprobacionUrl approvedAt")
    .sort({ approvedAt: -1 })
    .lean();
  return os.filter((o) => o.categoryId?.requiresSignature && !enCircuito.has(String(o._id)));
}

/**
 * LA AUTOMATIZACIÓN (la misma «Generación y envío automáticos de documentos» de contratos, con su interruptor y su
 * frecuencia): a lo que está en «Generar documentos» le genera el PDF si no lo tiene (empresa del contrato) y lo
 * manda al Outbox. Todo va a la misma cola de Dropbox Sign que contratos; cada archivo tiene su código, no se pisan.
 */
export async function generarYEnviarPendientes(tid: Types.ObjectId, log: (l: string) => void, escribir = true): Promise<{ revisados: number; generados: number; enviados: number; errores: { persona: string; proyecto: string; motivo: string }[] }> {
  const res = { revisados: 0, generados: 0, enviados: 0, errores: [] as { persona: string; proyecto: string; motivo: string }[] };
  for (const entidad of ["vacacion", "pedido"] as EntidadFirma[]) {
    for (const item of await paraGenerar(tid, entidad)) {
      res.revisados++;
      if (!escribir) continue;
      const persona = `${item.userId?.firstName || ""} ${item.userId?.lastName || ""}`.trim() || "Persona";
      const numero = entidad === "vacacion" ? item.vacationNumber : item.orderNumber;
      try {
        const registro: any = entidad === "vacacion" ? await Vacation.findById(item._id) : await Order.findById(item._id).populate("categoryId");
        if (!registro.pdfPreAprobacionUrl) {
          await generarDocumento(entidad, registro);
          res.generados++;
        }
        await enviarAOutbox(entidad, registro);
        res.enviados++;
        log(`${persona} (${numero}): al Outbox`);
      } catch (e: any) {
        res.errores.push({ persona, proyecto: numero, motivo: e?.message || String(e) });
        log(`${persona} (${numero}): ${e?.message || e}`);
      }
    }
  }
  return res;
}

/**
 * LO QUE SE PERDIÓ VUELVE A «GENERAR DOCUMENTOS» (09/12/2026, caso DEM-VAC-000038: el archivo se borró del Outbox y la
 * solicitud quedó trabada en «Firma pendiente», fuera de Generar documentos y con su lugar en la cola del bot). Un
 * documento del circuito cuya solicitud o pedido sigue esperando firma, y que no está en Outbox, Pendbox ni Requested
 * signatures, sale de la cola y su registro se suelta: vuelve a aparecer en Generar documentos para generarlo de nuevo.
 * Con 15 minutos de gracia desde que se subió, para no confundir un movimiento en curso con una pérdida.
 */
export async function liberarPerdidos(tenantId: string, cfg: TenantDropboxConfig): Promise<number> {
  const tid = new Types.ObjectId(tenantId);
  const limite = new Date(Date.now() - 15 * 60_000);
  const docs: any[] = await DocumentoGenerado.find({ tenantId: tid, clase: { $in: ["vacacion", "pedido"] }, updatedAt: { $lt: limite } }).select("codigo clase refId").lean();
  if (!docs.length) return 0;
  // Sólo los que siguen esperando firma (los firmados o cancelados ya tienen su camino).
  const esperando: any[] = [];
  for (const d of docs) {
    const r: any = d.refId ? await (d.clase === "vacacion" ? Vacation.findById(d.refId).select("status signatureStatus").lean() : Order.findById(d.refId).select("status signatureStatus").lean()) : null;
    if (r && VIVO(r) && ["pending", "sent"].includes(String(r.signatureStatus))) esperando.push(d);
  }
  if (!esperando.length) return 0;
  const presentes = new Set<string>();
  for (const proposito of ["outbox", "pendbox", "firmados"] as const) {
    const carpeta = await resolverCarpetaPorProposito(proposito);
    if (!carpeta) return 0; // sin las tres carpetas no se puede saber qué falta: no se toca nada
    const { entries } = await listFolder(tenantId, cfg, carpeta);
    for (const e of entries) if (e.tag === "file") {
      const c = leerAnclas(e.name).codigo;
      if (c) presentes.add(c);
    }
  }
  let liberados = 0;
  for (const d of esperando) {
    if (presentes.has(d.codigo)) continue;
    await DropboxSignEnvio.deleteMany({ tenantId: tid, codigo: d.codigo, estado: "en_cola" });
    await DocumentoGenerado.updateOne({ _id: d._id }, { $unset: { clase: "", refId: "" } });
    await (d.clase === "vacacion" ? Vacation : (Order as any)).updateOne({ _id: d.refId }, { $set: { firmaEnCircuito: false, estadoFirmaId: null } });
    liberados++;
    console.log(`[FIRMA-VAC-PED] ${d.codigo}: no está en ninguna carpeta de Dropbox Sign; sale de la cola y vuelve a Generar documentos.`);
  }
  return liberados;
}

/** «Eliminar y volver a generar», como en contratos: borra el PDF generado (no con el documento ya en Dropbox Sign). */
export async function quitarDocumento(entidad: EntidadFirma, registro: any): Promise<void> {
  if (await yaEnDropboxSign(entidad, registro)) throw new Error("ya está en Dropbox Sign: el documento que se firma es el que se mandó");
  const anterior = registro.pdfPreAprobacionUrl;
  registro.pdfPreAprobacionUrl = undefined;
  await registro.save();
  if (anterior) borrarArchivoStorage(anterior);
}
