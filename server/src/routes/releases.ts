import { Router } from "express";
import { z } from "zod";
import { Release } from "../models/Release.js";
import { ReleaseTipo } from "../models/ReleaseTipo.js";
import { Company } from "../models/Company.js";
import { Project } from "../models/Project.js";
import UserProject from "../models/UserProject.js";
import { conInactivos } from "../services/vinculosInactivos.js";
import { fichaDePersona } from "../services/personas.js";
import { authenticateToken, AuthenticatedRequest } from "../middleware/auth.js";
import { requireTenant, TenantRequest } from "../middleware/tenant.js";
import { buildEmployeeDocData } from "../utils/employeeDocData.js";
import { nombreArchivoDocumento } from "../services/nomenclaturaService.js";
import { buildDocPdf, getDummyDocVariables, htmlHasText, empresaToMembrete } from "../utils/documentPdf.js";
import { capturarFirmaDePlantilla, guardarFirmaDelDocumento, probarFirmaDePlantilla } from "../services/colocacionDePlantilla.js";
import { PLACEHOLDER_RELEASE_CUSTOM, textoCustomDeRelease, textoCustomUsable } from "../compartido/textoCustom.js";

import { asegurarPlantillasCustomSinRomper, MENSAJE_DEL_SISTEMA } from "../services/plantillasCustomSistema.js";
import { esLapida, ultimoNoAnulado } from "../utils/anulacionContrato.js";
const router = Router();

// El release se redacta en la plataforma (editor con formato) y se guarda como HTML en `content`.
// El PDF se genera al descargar, reemplazando las variables `{{variable}}`.
const ReleaseSchema = z.object({
  name: z.string().min(1).max(150),
  version: z.string().min(1).max(50),
  description: z.string().max(2000).optional(),
  content: z.string().max(200000).optional(),
  releaseTipoId: z.string().optional(),
  isActive: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => (typeof v === "string" ? v === "true" : v)),
  esCustom: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => (typeof v === "string" ? v === "true" : v)),
  usaMembrete: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => (typeof v === "string" ? v === "true" : v)),
  // Los tipos de contrato a los que pertenece. Vacío = todos (ver el modelo).
  contratoIds: z.array(z.string()).optional(),
});

/** Ids de tipo de contrato únicos y válidos. */
const limpiarContratoIds = (ids: string[] | undefined): string[] => [...new Set((ids || []).map(String).filter((id) => /^[a-f0-9]{24}$/i.test(id)))];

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

const sendPdf = (res: any, buffer: Buffer, baseName: string) => {
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", contentDisposition(baseName));
  res.send(buffer);
};

router.get("/", authenticateToken, requireTenant, async (req: AuthenticatedRequest & TenantRequest, res) => {
  try {
    await asegurarPlantillasCustomSinRomper(req.tenantObjectId);
    const releases = await Release.find({
      tenantId: req.tenantObjectId,
    })
      .sort({ createdAt: -1 })
      .populate({ path: "releaseTipoId", select: "name isActive requiereFirma", model: ReleaseTipo });

    res.json(releases);
  } catch (error) {
    console.error("Get releases error:", error);
    res.status(500).json({ error: "Error al obtener releases" });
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

/** POST /releases/probar-firma {content, usaMembrete} — dónde va a quedar la firma (ver la de contratos-frame). */
router.post("/probar-firma", authenticateToken, requireTenant, async (req: AuthenticatedRequest & TenantRequest, res) => {
  try {
    const content = String(req.body?.content ?? "");
    const membrete = await getExampleMembrete(req.body?.usaMembrete === true || req.body?.usaMembrete === "true");
    res.json(await probarFirmaDePlantilla(content, membrete));
  } catch (error: any) {
    console.error("Probar firma release error:", error);
    res.status(500).json({ error: error?.message || "No se pudo probar la firma." });
  }
});

// POST /releases/preview — genera un PDF de ejemplo con el contenido del editor (sin guardar).
router.post("/preview", authenticateToken, requireTenant, async (req: AuthenticatedRequest & TenantRequest, res) => {
  try {
    const { content, usaMembrete } = z
      .object({ content: z.string().max(200000), usaMembrete: z.union([z.boolean(), z.string()]).optional() })
      .parse(req.body);
    const membrete = await getExampleMembrete(usaMembrete === true || usaMembrete === "true");
    const buffer = await buildDocPdf(content, getDummyDocVariables(), membrete, { resaltarVariables: true });
    sendPdf(res, buffer, "Preview_Release");
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: "Datos inválidos", details: error.errors });
      return;
    }
    console.error("Preview release error:", error);
    res.status(500).json({ error: "No se pudo generar la previsualización" });
  }
});

router.get("/:id", authenticateToken, requireTenant, async (req: AuthenticatedRequest & TenantRequest, res) => {
  try {
    const release = await Release.findOne({
      _id: req.params.id,
      tenantId: req.tenantObjectId,
    });

    if (!release) {
      res.status(404).json({ error: "Release no encontrado" });
      return;
    }

    res.json(release);
  } catch (error) {
    console.error("Get release error:", error);
    res.status(500).json({ error: "Error al obtener release" });
  }
});

// GET /releases/:id/download — PDF del release con valores de ejemplo (sin persona asociada).
router.get("/:id/download", authenticateToken, requireTenant, async (req: AuthenticatedRequest & TenantRequest, res) => {
  try {
    const release = await Release.findOne({ _id: req.params.id, tenantId: req.tenantObjectId });
    if (!release) {
      res.status(404).json({ error: "Release no encontrado" });
      return;
    }
    if (!htmlHasText(release.content)) {
      res.status(400).json({ error: "El release no tiene contenido redactado" });
      return;
    }

    const membrete = await getExampleMembrete(!!release.usaMembrete);
    const buffer = await buildDocPdf(release.content, getDummyDocVariables(), membrete, { resaltarVariables: true });
    sendPdf(res, buffer, `${release.name || "Release"}`);
  } catch (error) {
    console.error("Download release error:", error);
    res.status(500).json({ error: "Error al generar el archivo" });
  }
});

export interface ReleasePdfResult {
  buffer: Buffer;
  filename: string;
  empresaIdUsado: string;
}

/**
 * Arma el PDF del Release con las variables reemplazadas por los datos de la persona/contrato y de
 * la empresa elegida (releaseEmpresas del proyecto) — misma lógica que usaba `/download-filled`
 * directo en el handler, reutilizable desde otros routers (p. ej. "Generar" de Firma Digital) sin
 * pasar por un round-trip HTTP.
 */
/**
 * RELEASE CUSTOM (`esCustom`): el cuerpo es el texto escrito para este trámite
 * (`contract.contenidoCustomReleases`), o `contenidoCustom` si se pasa (la vista previa de Firma
 * digital). Ver `generarContratoPdf`.
 */
export async function generarReleasePdf(opts: { tenantId: string; releaseId: string; userId: string; projectId: string; contractIndex: number; empresaId?: string; extra?: string; contenidoCustom?: string }): Promise<ReleasePdfResult> {
  const { tenantId, releaseId, userId, projectId, contractIndex, empresaId } = opts;
  const release = await Release.findOne({ _id: releaseId, tenantId });
  if (!release) throw new Error("Release no encontrado");
  if (!release.esCustom && !htmlHasText(release.content)) throw new Error("El release no tiene contenido redactado");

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

  const cuerpo = release.esCustom ? (opts.contenidoCustom ?? textoCustomDeRelease(contract.contenidoCustomReleases, String(release._id)) ?? "") : release.content;
  if (release.esCustom && !textoCustomUsable(cuerpo)) throw new Error(`El release custom «${release.name}» no tiene texto escrito para este trámite: escribilo en Firma digital antes de generarlo`);

  const project = await Project.findOne({ _id: projectId, tenantId }).lean();
  const empresas: any[] = (project as any)?.releaseEmpresas || [];
  const empresasIds = empresas.map((e) => String(e));
  const empresaIdValida = !!empresaId && (empresasIds.length === 0 || empresasIds.includes(String(empresaId)));
  const chosenId = empresaIdValida ? String(empresaId) : empresasIds[0];
  const empresa = chosenId ? await Company.findById(chosenId).lean() : null;
  const data = await buildEmployeeDocData(user, up, contract, empresa);

  const membrete = release.usaMembrete && empresa ? empresaToMembrete(empresa) : undefined;
  const buffer = await buildDocPdf(cuerpo, data, membrete);
  // Dónde va la firma, ubicada en el PDF recién hecho (antes del nombre: si falla, no se gasta un código).
  const firma = await capturarFirmaDePlantilla(cuerpo, buffer, { tipo: "release", id: String(release._id), nombre: release.name, version: Number((release as any).versionContenido) || 1 });
  // Ver `nomenclaturaService`: el patrón es configurable y el default reproduce el nombre de antes.
  const filename = await nombreArchivoDocumento({ tenantId: opts.tenantId, tipo: "Release", user, up, contract, empresa, docName: release.name, extra: opts.extra });
  await guardarFirmaDelDocumento(opts.tenantId, filename, firma);
  return { buffer, filename, empresaIdUsado: chosenId || "" };
}

// GET /releases/:id/download-filled?userId=&projectId=&contractIndex=
// Genera el PDF del release con las variables reemplazadas por los datos de la persona/contrato
// y de la empresa seteada en el proyecto (releaseEmpresas).
router.get("/:id/download-filled", authenticateToken, requireTenant, async (req: AuthenticatedRequest & TenantRequest, res) => {
  try {
    const { userId, projectId, contractIndex, empresaId } = req.query as { userId?: string; projectId?: string; contractIndex?: string; empresaId?: string };
    const { buffer, filename } = await generarReleasePdf({
      tenantId: String(req.tenantObjectId),
      releaseId: req.params.id,
      userId: String(userId),
      projectId: String(projectId),
      contractIndex: Number(contractIndex),
      empresaId,
    });
    sendPdf(res, buffer, filename);
  } catch (error: any) {
    console.error("Download filled release error:", error);
    const msg = String(error?.message || "");
    const status = /no encontrado/i.test(msg) ? 404 : /no tiene contenido redactado|no tiene texto escrito|declara firma/i.test(msg) ? 400 : 500;
    res.status(status).json({ error: msg || "No se pudo generar el release con los datos." });
  }
});

router.post("/", authenticateToken, requireTenant, async (req: AuthenticatedRequest & TenantRequest, res) => {
  try {
    const validatedData = ReleaseSchema.parse(req.body);

    if (!validatedData.releaseTipoId) {
      res.status(400).json({ error: "El tipo de release es obligatorio" });
      return;
    }
    const tipo = await ReleaseTipo.findOne({ _id: validatedData.releaseTipoId, tenantId: req.tenantObjectId }).lean();
    if (!tipo) {
      res.status(400).json({ error: "El tipo de release seleccionado no existe" });
      return;
    }

    const release = new Release({
      ...validatedData,
      // Custom: la plantilla guarda sólo el placeholder; el texto se escribe en cada trámite.
      content: validatedData.esCustom ? PLACEHOLDER_RELEASE_CUSTOM : htmlHasText(validatedData.content) ? validatedData.content : "",
      esCustom: !!validatedData.esCustom,
      contratoIds: limpiarContratoIds(validatedData.contratoIds),
      tenantId: req.tenantObjectId,
    });

    await release.save();
    res.status(201).json(release);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: "Datos inválidos", details: error.errors });
      return;
    }
    console.error("Create release error:", error);
    res.status(500).json({ error: "Error al crear release" });
  }
});

router.put("/:id", authenticateToken, requireTenant, async (req: AuthenticatedRequest & TenantRequest, res) => {
  try {
    const validatedData = ReleaseSchema.parse(req.body);

    const release = await Release.findOne({
      _id: req.params.id,
      tenantId: req.tenantObjectId,
    });

    if (!release) {
      res.status(404).json({ error: "Release no encontrado" });
      return;
    }

    if (validatedData.releaseTipoId !== undefined) {
      if (!validatedData.releaseTipoId) {
        res.status(400).json({ error: "El tipo de release es obligatorio" });
        return;
      }
      const tipo = await ReleaseTipo.findOne({ _id: validatedData.releaseTipoId, tenantId: req.tenantObjectId }).lean();
      if (!tipo) {
        res.status(400).json({ error: "El tipo de release seleccionado no existe" });
        return;
      }
      release.releaseTipoId = tipo._id as any;
    }

    release.name = validatedData.name;
    release.version = validatedData.version;
    if (validatedData.description !== undefined) release.description = validatedData.description;
    // El del sistema es custom siempre: sin eso deja de ser «Release custom».
    if (validatedData.esCustom !== undefined && !release.delSistema) release.esCustom = validatedData.esCustom;
    if (release.esCustom) release.content = PLACEHOLDER_RELEASE_CUSTOM;
    else if (validatedData.content !== undefined) release.content = htmlHasText(validatedData.content) ? validatedData.content : "";
    if (validatedData.isActive !== undefined) release.isActive = validatedData.isActive;
    if (validatedData.usaMembrete !== undefined) release.usaMembrete = validatedData.usaMembrete;
    if (validatedData.contratoIds !== undefined) release.contratoIds = limpiarContratoIds(validatedData.contratoIds);

    await release.save();
    res.json(release);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: "Datos inválidos", details: error.errors });
      return;
    }
    console.error("Update release error:", error);
    res.status(500).json({ error: "Error al actualizar release" });
  }
});

router.delete("/:id", authenticateToken, requireTenant, async (req: AuthenticatedRequest & TenantRequest, res) => {
  try {
    const release = await Release.findOne({
      _id: req.params.id,
      tenantId: req.tenantObjectId,
    });

    if (!release) {
      res.status(404).json({ error: "Release no encontrado" });
      return;
    }
    if ((release as any).delSistema) {
      res.status(409).json({ error: MENSAJE_DEL_SISTEMA });
      return;
    }

    await release.deleteOne();
    res.json({ message: "Release eliminado correctamente" });
  } catch (error) {
    console.error("Delete release error:", error);
    res.status(500).json({ error: "Error al eliminar release" });
  }
});

export { router as ReleaseRoutes };
