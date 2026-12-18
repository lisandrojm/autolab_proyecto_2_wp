import { Router } from "express";
import { z } from "zod";
import { Pdf } from "../models/Pdf.js";
import { authenticateToken } from "../middleware/auth.js";
import { requireTenant } from "../middleware/tenant.js";
import { asegurarPlantillaDeCompensatorio } from "../services/compensatorios/plantilla.js";
import { htmlHasText } from "../utils/documentPdf.js";
const router = Router();
const PdfSchema = z.object({
    code: z.enum(["dinero", "fechaRango", "fechaUnica", "fechasMultiples", "vacaciones", "objeto", "otros", "datosPersonales", "cambioTurno", "compensatorio"]),
    name: z.string().min(1).max(100),
    title: z.string().optional(),
    // El editor devuelve "<p></p>" cuando está vacío (pasa min(10) con "<p><br></p>"), así que además
    // se exige texto real para no guardar/generar PDFs en blanco.
    content: z.string().min(10).max(50000).refine((v) => htmlHasText(v), { message: "El contenido no puede estar vacío" }),
    variablesHint: z.string().max(1000).optional(),
    isActive: z.boolean().optional(),
    usaMembrete: z.boolean().optional(),
});
router.get("/", authenticateToken, requireTenant, async (req, res) => {
    try {
        await asegurarPlantillaDeCompensatorio(req.tenantObjectId); // la primera vez, con el texto que tenía el pedido
        const templates = await Pdf.find({
            tenantId: req.tenantObjectId,
        }).sort({ createdAt: -1 });
        res.json(templates);
    }
    catch (error) {
        console.error("Get PDF templates error:", error);
        res.status(500).json({ error: "Error al obtener plantillas" });
    }
});
router.get("/:id", authenticateToken, requireTenant, async (req, res) => {
    try {
        const template = await Pdf.findOne({
            _id: req.params.id,
            tenantId: req.tenantObjectId,
        });
        if (!template) {
            res.status(404).json({ error: "Plantilla no encontrada" });
            return;
        }
        res.json(template);
    }
    catch (error) {
        console.error("Get PDF template error:", error);
        res.status(500).json({ error: "Error al obtener plantilla" });
    }
});
router.post("/", authenticateToken, requireTenant, async (req, res) => {
    try {
        const validatedData = PdfSchema.parse(req.body);
        const existingTemplate = await Pdf.findOne({
            tenantId: req.tenantObjectId,
            code: validatedData.code,
        });
        if (existingTemplate) {
            res.status(400).json({ error: `Ya existe una plantilla con el código '${validatedData.code}'` });
            return;
        }
        const template = await Pdf.create({
            ...validatedData,
            tenantId: req.tenantObjectId,
        });
        res.status(201).json(template);
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            res.status(400).json({ error: "Datos inválidos", details: error.errors });
            return;
        }
        console.error("Create PDF template error:", error);
        res.status(500).json({ error: "Error al crear plantilla" });
    }
});
router.put("/:id", authenticateToken, requireTenant, async (req, res) => {
    try {
        const validatedData = PdfSchema.parse(req.body);
        const template = await Pdf.findOne({
            _id: req.params.id,
            tenantId: req.tenantObjectId,
        });
        if (!template) {
            res.status(404).json({ error: "Plantilla no encontrada" });
            return;
        }
        if (template.code !== validatedData.code) {
            const existingTemplate = await Pdf.findOne({
                tenantId: req.tenantObjectId,
                code: validatedData.code,
                _id: { $ne: template._id },
            });
            if (existingTemplate) {
                res.status(400).json({ error: `Ya existe otra plantilla con el código '${validatedData.code}'` });
                return;
            }
        }
        Object.assign(template, validatedData);
        await template.save();
        res.json(template);
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            res.status(400).json({ error: "Datos inválidos", details: error.errors });
            return;
        }
        console.error("Update PDF template error:", error);
        res.status(500).json({ error: "Error al actualizar plantilla" });
    }
});
router.delete("/:id", authenticateToken, requireTenant, async (req, res) => {
    try {
        const template = await Pdf.findOne({
            _id: req.params.id,
            tenantId: req.tenantObjectId,
        });
        if (!template) {
            res.status(404).json({ error: "Plantilla no encontrada" });
            return;
        }
        await template.deleteOne();
        res.json({ message: "Plantilla eliminada correctamente" });
    }
    catch (error) {
        console.error("Delete PDF template error:", error);
        res.status(500).json({ error: "Error al eliminar plantilla" });
    }
});
export { router as PdfRoutes };
