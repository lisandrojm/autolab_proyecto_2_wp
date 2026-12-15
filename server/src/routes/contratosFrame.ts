import { Router, Response } from "express";
import { ContratoFrame } from "../models/ContratoFrame.js";
import { Info } from "../models/Info.js";
import { ESTADO_TYPE } from "../utils/estadosImpositivosSistema.js";
import { Types } from "mongoose";
import { TipoContrato } from "../models/TipoContrato.js";
import { Company } from "../models/Company.js";
import { Project } from "../models/Project.js";
import UserProject from "../models/UserProject.js";
import { conInactivos } from "../services/vinculosInactivos.js";
import { fichaDePersona } from "../services/personas.js";
import { authenticateToken, AuthenticatedRequest } from "../middleware/auth.js";
import { buildEmployeeDocData } from "../utils/employeeDocData.js";
import { nombreArchivoDocumento } from "../services/nomenclaturaService.js";
import { buildDocPdf, getDummyDocVariables, htmlHasText, empresaToMembrete } from "../utils/documentPdf.js";
import { capturarFirmaDePlantilla, guardarFirmaDelDocumento, probarFirmaDePlantilla } from "../services/colocacionDePlantilla.js";
import { ensureContratosBackfilled } from "./contratos.js";
import { PLACEHOLDER_CONTRATO_CUSTOM, textoCustomUsable } from "../compartido/textoCustom.js";

import { asegurarPlantillasCustomSinRomper, MENSAJE_DEL_SISTEMA } from "../services/plantillasCustomSistema.js";
import { esLapida, ultimoNoAnulado } from "../utils/anulacionContrato.js";
const router = Router();

const parseNum = (val: any): number => {
  if (val === undefined || val === null || val === "") return 0;
  const n = Number(val);
  return isNaN(n) ? 0 : n;
};

/**
 * Cabecera de descarga con el nombre canónico del archivo (`buildDocFileName`).
 *
 * Se emiten las DOS formas del nombre a propósito:
 *  - `filename*=UTF-8''…` (RFC 5987) es la que vale: los nombres llevan acentos y las cabeceras HTTP
 *    no son UTF-8, así que sin esto un apellido con tilde llega mal.
 *  - `filename="…"` queda como respaldo ASCII para cualquier cliente que no entienda `filename*`.
 *
 * El frontend NO arma el nombre por su cuenta: lo lee de acá (ver `fileNameFromDisposition`). Es el
 * único lugar donde se decide cómo se llama un documento.
 */
const contentDisposition = (baseName: string): string => {
  const conExtension = `${baseName}.pdf`;
  const ascii = conExtension.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "'");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(conExtension)}`;
};

const sendPdf = (res: Response, buffer: Buffer, baseName: string) => {
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", contentDisposition(baseName));
  res.send(buffer);
};

/**
 * LOS TIPOS DE CONTRATO QUE PIDE EL FORMULARIO: `contratoIds` (varios) o, de un cliente viejo,
 * `contratoId` (uno). Sin repetidos y en el orden elegido: el primero es el principal. Devuelve los
 * documentos, o un error para el 400.
 */
async function contratosDelBody(body: any): Promise<{ contratos: any[] } | { error: string }> {
  const crudos: unknown[] = Array.isArray(body?.contratoIds) ? body.contratoIds : body?.contratoId ? [body.contratoId] : [];
  const ids = [...new Set(crudos.map((x) => String(x || "")).filter(Boolean))];
  if (ids.length === 0) return { error: "Elegí a qué Contrato(s) pertenece esta plantilla" };
  if (ids.some((id) => !Types.ObjectId.isValid(id))) return { error: "Hay un Contrato inválido en la lista" };
  const encontrados: any[] = await TipoContrato.find({ _id: { $in: ids } }).lean();
  if (encontrados.length !== ids.length) return { error: "Alguno de los Contratos elegidos no existe" };
  return { contratos: ids.map((id) => encontrados.find((c) => String(c._id) === id)) };
}

// GET / - listar
router.get("/", authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    await asegurarPlantillasCustomSinRomper(req.tenantObjectId);
    await ensureContratosBackfilled();
    const items = await ContratoFrame.find().sort({ name: 1 }).populate({ path: "contratoId", select: "name isActive data.requiereFirma data.requiereFirmaRelease data.requiereFirmaAlta", model: TipoContrato }).lean();
    res.json(items);
  } catch (error) {
    console.error("Get contratos-frame error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Membrete de EJEMPLO para previews/descargas sin persona: usa una empresa real con membrete
// cargado (logo/firma) si existe; si no, datos de ejemplo. Solo cuando la plantilla lleva membrete.
async function getExampleMembrete(usaMembrete: boolean) {
  if (!usaMembrete) return undefined;
  const empresa =
    (await Company.findOne({ $or: [{ logoUrl: { $nin: [null, ""] } }, { signatureUrl: { $nin: [null, ""] } }] }).lean()) ||
    (await Company.findOne().lean());
  if (empresa) return empresaToMembrete(empresa);
  return { razonSocial: "2030 S.R.L.", cuit: "30-71234567-9", domicilio: "Av. Corrientes 1234, Piso 5, CABA, Buenos Aires", firmanteNombre: "María González", firmanteCargo: "Apoderada" };
}

// POST /preview — genera un PDF de ejemplo con el contenido del editor (sin guardar).
router.post("/preview", authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const content = String(req.body?.content ?? "");
    if (!content.trim()) {
      res.status(400).json({ error: "El contenido es obligatorio" });
      return;
    }
    const membrete = await getExampleMembrete(req.body?.usaMembrete === true || req.body?.usaMembrete === "true");
    const buffer = await buildDocPdf(content, getDummyDocVariables(), membrete, { resaltarVariables: true });
    sendPdf(res, buffer, "Preview_Contrato");
  } catch (error) {
    console.error("Preview contrato error:", error);
    res.status(500).json({ error: "No se pudo generar la previsualización" });
  }
});

/*
  POST /probar-firma {content, usaMembrete} — DÓNDE VA A QUEDAR LA FIRMA (25/10/2026): genera la
  plantilla con datos de ejemplo, ubica {{firma}} en el PDF como al generar un documento real, y
  devuelve la página con el campo para dibujar el recuadro. Con el contenido del editor (sin guardar).
*/
router.post("/probar-firma", authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const content = String(req.body?.content ?? "");
    const membrete = await getExampleMembrete(req.body?.usaMembrete === true || req.body?.usaMembrete === "true");
    res.json(await probarFirmaDePlantilla(content, membrete));
  } catch (error: any) {
    console.error("Probar firma contrato error:", error);
    res.status(500).json({ error: error?.message || "No se pudo probar la firma." });
  }
});

// GET /:id/download - PDF del contrato con valores de ejemplo (sin persona asociada)
router.get("/:id/download", authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const item = await ContratoFrame.findById(req.params.id);
    if (!item) {
      res.status(404).json({ error: "Contrato no encontrado" });
      return;
    }
    if (!htmlHasText(item.content)) {
      res.status(400).json({ error: "El contrato no tiene contenido redactado" });
      return;
    }
    const membrete = await getExampleMembrete(!!item.usaMembrete);
    const buffer = await buildDocPdf(item.content, getDummyDocVariables(), membrete, { resaltarVariables: true });
    sendPdf(res, buffer, `${item.name || "Contrato"}`);
  } catch (error) {
    console.error("Download ContratoFrame error:", error);
    res.status(500).json({ error: "Error al generar el archivo" });
  }
});

export interface DocPdfResult {
  buffer: Buffer;
  filename: string;
  empresaIdUsado: string;
}

/**
 * Arma el PDF del Contrato con las variables reemplazadas por los datos de la persona/contrato y de
 * la empresa elegida (contratoEmpresas del proyecto) — la misma lógica que usaba `/download-filled`
 * directo en el handler, ahora reutilizable desde otros routers (p. ej. "Generar" de Firma Digital)
 * sin pasar por un round-trip HTTP.
 */
/**
 * PLANTILLA CUSTOM (`esCustom`): el cuerpo no es `item.content` (el placeholder) sino el texto escrito
 * para este trámite (`contract.contenidoCustomContrato`), o `contenidoCustom` si se pasa — la vista
 * previa de Firma digital muestra lo que está en el editor sin guardarlo. Membrete, datos y nombre del
 * archivo salen igual que siempre.
 */
export async function generarContratoPdf(opts: { tenantId: string; templateId: string; userId: string; projectId: string; contractIndex: number; empresaId?: string; extra?: string; contenidoCustom?: string }): Promise<DocPdfResult> {
  const { tenantId, templateId, userId, projectId, contractIndex, empresaId } = opts;
  const item = await ContratoFrame.findById(templateId);
  if (!item) throw new Error("Contrato no encontrado");
  if (!item.esCustom && !htmlHasText(item.content)) throw new Error("El contrato no tiene contenido redactado");

  const user = await fichaDePersona(userId, { tenantId });
  if (!user) throw new Error("Empleado no encontrado");

  // El vínculo sale de `users_&_projects`, su fuente (D1), y no de la copia que guardaba la ficha.
  // También el vínculo inactivo (D3, paso 4): el documento de un contrato de alguien que salió del equipo es su historial.
  const vinculos: any[] = await conInactivos(UserProject.find({ userId: { $in: [user._id, user.personaId].filter(Boolean) }, projectId })).lean();
  const up = vinculos.find((v) => String(v.userId) === String(user.personaId ?? user._id)) ?? vinculos[0];
  const contracts: any[] = up?.contracts || [];
  let idx = contractIndex;
  // Sin índice válido (o apuntando a un contrato anulado), el último contrato de verdad (etapa 2b).
  if (!Number.isInteger(idx) || idx < 0 || idx >= contracts.length || esLapida(contracts[idx])) idx = ultimoNoAnulado(contracts);
  const contract: any = contracts[idx] || {};

  const cuerpo = item.esCustom ? (opts.contenidoCustom ?? contract.contenidoCustomContrato ?? "") : item.content;
  if (item.esCustom && !textoCustomUsable(cuerpo)) throw new Error("El contrato custom no tiene texto escrito para este trámite: escribilo en Firma digital antes de generarlo");

  const project = await Project.findOne({ _id: projectId, tenantId }).lean();
  const empresas: any[] = (project as any)?.contratoEmpresas || [];
  const empresasIds = empresas.map((e) => String(e));
  const empresaIdValida = !!empresaId && (empresasIds.length === 0 || empresasIds.includes(String(empresaId)));
  const chosenId = empresaIdValida ? String(empresaId) : empresasIds[0];
  const empresa = chosenId ? await Company.findById(chosenId).lean() : null;
  const data = await buildEmployeeDocData(user, up, contract, empresa);

  const membrete = item.usaMembrete && empresa ? empresaToMembrete(empresa) : undefined;
  const buffer = await buildDocPdf(cuerpo, data, membrete);
  // Dónde va la firma, ubicada en el PDF recién hecho (antes del nombre: si falla, no se gasta un código).
  const firma = await capturarFirmaDePlantilla(cuerpo, buffer, { tipo: "contrato", id: String(item._id), nombre: item.name, version: Number((item as any).versionContenido) || 1 });
  // El nombre sale del patrón que el tenant tenga configurado (Plantillas → Nomenclatura de
  // archivos). Sin configurar, rige el de fábrica, que es exactamente el de antes.
  const filename = await nombreArchivoDocumento({ tenantId: opts.tenantId, tipo: "Contrato", user, up, contract, empresa, extra: opts.extra });
  await guardarFirmaDelDocumento(opts.tenantId, filename, firma);
  return { buffer, filename, empresaIdUsado: chosenId || "" };
}

// GET /:id/download-filled?userId=&projectId=&contractIndex=
// Genera el PDF del contrato con las variables reemplazadas por los datos de la persona/contrato
// y de la empresa seteada en el proyecto (contratoEmpresas).
router.get("/:id/download-filled", authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { userId, projectId, contractIndex, empresaId } = req.query as { userId?: string; projectId?: string; contractIndex?: string; empresaId?: string };
    const { buffer, filename } = await generarContratoPdf({
      tenantId: String(req.tenantObjectId),
      templateId: req.params.id,
      userId: String(userId),
      projectId: String(projectId),
      contractIndex: Number(contractIndex),
      empresaId,
    });
    sendPdf(res, buffer, filename);
  } catch (error: any) {
    console.error("Download filled ContratoFrame error:", error);
    const msg = String(error?.message || "");
    const status = /no encontrado/i.test(msg) ? 404 : /no tiene contenido redactado|no tiene texto escrito|declara firma/i.test(msg) ? 400 : 500;
    res.status(status).json({ error: msg || "No se pudo generar el contrato con los datos." });
  }
});

// POST / - crear
router.post("/", authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { nombre, externalId, content, usaMembrete, isActive, duplicarDe, esCustom } = req.body;
    const custom = esCustom === "true" || esCustom === true;
    if (!nombre || !String(nombre).trim()) {
      res.status(400).json({ error: "El nombre es obligatorio" });
      return;
    }
    const elegidos = await contratosDelBody(req.body);
    if ("error" in elegidos) {
      res.status(400).json({ error: elegidos.error });
      return;
    }
    // El principal (el primero): de él se copian los datos de `data`, como cuando había uno solo.
    const contrato = elegidos.contratos[0];

    const idNum = externalId ? Number(externalId) : undefined;
    const created = await ContratoFrame.create({
      name: String(nombre).trim(),
      externalId: externalId ? String(externalId).trim() : "",
      // Custom: la plantilla guarda sólo el placeholder; el texto se escribe en cada trámite.
      content: custom ? PLACEHOLDER_CONTRATO_CUSTOM : htmlHasText(content) ? String(content) : "",
      esCustom: custom,
      contratoId: contrato._id,
      contratoIds: elegidos.contratos.map((c) => c._id),
      usaMembrete: usaMembrete === "true" || usaMembrete === true,
      isActive: isActive === undefined ? true : isActive === "true" || isActive === true,
      // Se copian del Contrato: son la fuente de verdad. Se mantienen acá porque todo el resto del
      // código (wizard, PDF, filtros) lee estos campos directamente de la Plantilla.
      data: {
        id: idNum !== undefined && !isNaN(idNum) ? idNum : undefined,
        nombre: String(nombre).trim(),
        cantidadJornadas: contrato.data?.cantidadJornadas || 0,
        multiplicadorDiario: contrato.data?.multiplicadorDiario || 0,
        esTiempoIndeterminado: !!contrato.data?.esTiempoIndeterminado,
      },
    });
    /*
      DUPLICAR: la copia queda en los MISMOS estados que la original.

      Los estados (y su trámite impositivo) se vinculan por plantilla (`Info.data.contratoFrameIds`);
      una plantilla nueva no está en ninguno, y sin estado impositivo los contratos que la usen no
      caen en la bandeja de ARCA. La copia es otra plantilla del mismo tipo: tiene que comportarse igual.
    */
    if (duplicarDe && Types.ObjectId.isValid(String(duplicarDe))) {
      await Info.updateMany({ type: ESTADO_TYPE, "data.contratoFrameIds": String(duplicarDe) }, { $addToSet: { "data.contratoFrameIds": String(created._id) } });
    }
    res.status(201).json(created);
  } catch (error) {
    console.error("Create ContratoFrame error:", error);
    res.status(500).json({ error: "Error interno del servidor" });
  }
});

// PUT /:id - actualizar
router.put("/:id", authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { nombre, externalId, content, contratoId, contratoIds, usaMembrete, isActive, esCustom } = req.body;
    const item = await ContratoFrame.findById(id);
    if (!item) {
      res.status(404).json({ error: "Contrato no encontrado" });
      return;
    }
    if (usaMembrete !== undefined) item.usaMembrete = usaMembrete === "true" || usaMembrete === true;
    if (isActive !== undefined) item.isActive = isActive === "true" || isActive === true;
    if (nombre !== undefined) {
      item.name = String(nombre).trim();
      item.data.nombre = String(nombre).trim();
    }
    if (externalId !== undefined) {
      item.externalId = String(externalId).trim();
      const idNum = Number(externalId);
      if (!isNaN(idNum)) item.data.id = idNum;
    }
    // La del sistema es custom siempre: sin eso deja de ser «Contrato custom».
    if (esCustom !== undefined && !item.delSistema) item.esCustom = esCustom === "true" || esCustom === true;
    if (item.esCustom) item.content = PLACEHOLDER_CONTRATO_CUSTOM;
    else if (content !== undefined) item.content = htmlHasText(content) ? String(content) : "";

    if (contratoId !== undefined || contratoIds !== undefined) {
      const elegidos = await contratosDelBody(req.body);
      if ("error" in elegidos) {
        res.status(400).json({ error: elegidos.error });
        return;
      }
      const contrato = elegidos.contratos[0];
      item.contratoId = contrato._id as any;
      item.contratoIds = elegidos.contratos.map((c) => c._id) as any;
      // Se sincronizan con el Contrato elegido (fuente de verdad de estos tres campos).
      item.data.cantidadJornadas = contrato.data?.cantidadJornadas || 0;
      item.data.multiplicadorDiario = contrato.data?.multiplicadorDiario || 0;
      item.data.esTiempoIndeterminado = !!contrato.data?.esTiempoIndeterminado;
    }

    item.markModified("data");
    await item.save();
    res.json(item);
  } catch (error) {
    console.error("Update ContratoFrame error:", error);
    res.status(500).json({ error: "Error interno del servidor" });
  }
});

// DELETE /:id - eliminar
router.delete("/:id", authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const item = await ContratoFrame.findById(req.params.id);
    if (!item) {
      res.status(404).json({ error: "Contrato no encontrado" });
      return;
    }
    if ((item as any).delSistema) {
      res.status(409).json({ error: MENSAJE_DEL_SISTEMA });
      return;
    }
    await item.deleteOne();
    res.json({ message: "Contrato eliminado correctamente" });
  } catch (error) {
    console.error("Delete ContratoFrame error:", error);
    res.status(500).json({ error: "Error interno del servidor" });
  }
});

export { router as contratoFrameRoutes };
