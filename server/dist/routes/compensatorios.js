import { Router } from "express";
import { z } from "zod";
import { Types } from "mongoose";
import { authenticateToken } from "../middleware/auth.js";
import { requireTenant } from "../middleware/tenant.js";
import { requirePermission, tienePermiso } from "../middleware/permissions.js";
import { ConfigCompensatorios } from "../models/ConfigCompensatorios.js";
import { TIPOS_DE_FERIADO } from "../compartido/tiposDeFeriado.js";
import { altaManual, bandejaDeValidacion, contarPorValidar, reprocesarPartes, validarEnLote } from "../services/compensatorios/validacion.js";
import { anularMovimiento } from "../services/compensatorios/ledger.js";
import { MovimientoCompensatorio } from "../models/MovimientoCompensatorio.js";
import { ErrorCompensatorio, PERMISO_ADMIN_COMPENSATORIOS, PERMISO_CONFIG_COMPENSATORIOS, puedeVerPersona, resumenDePersona } from "../services/compensatorios/banco.js";
/**
 * BANCO DE COMPENSATORIOS (15/12/2026) — /api/v1/compensatorios
 *
 * Quién puede qué (pedido del usuario, jerarquía Coordinador / Supervisor / Colaborador):
 *   · Colaborador: ve su banco (`/mi-banco`), pide y cancela lo suyo.
 *   · Supervisor y coordinador: ven el banco de la gente de su cadena, validan lo generado, aprueban/rechazan.
 *   · Admin del módulo (`admin_compensatorios:view`): todo el banco, altas manuales, importación.
 *   · Configuración (`config_compensatorios:view`): parámetros del tenant.
 */
const router = Router();
router.use(requireTenant, authenticateToken);
export function responderError(res, e, donde) {
    if (e instanceof ErrorCompensatorio) {
        res.status(e.status).json({ error: e.message, codigo: e.codigo });
        return;
    }
    if (e instanceof z.ZodError) {
        res.status(400).json({ error: "Datos inválidos", details: e.errors });
        return;
    }
    console.error(`[COMPENSATORIOS] ${donde}:`, e);
    res.status(500).json({ error: "Error interno del servidor" });
}
// ─── configuración ────────────────────────────────────────────────────────
const configSchema = z.object({
    vencimiento: z.object({ dia: z.number().int().min(1).max(31), mes: z.number().int().min(1).max(12) }),
    avisoMinimoDias: z.number().int().min(0).max(365),
    maximoContinuoDias: z.number().int().min(1).max(365),
    generaPorFranco: z.boolean(),
    diasPorFeriado: z.number().min(0).max(10),
    diasPorFranco: z.number().min(0).max(10),
    tiposDeFeriadoQueGeneran: z.array(z.enum(TIPOS_DE_FERIADO)),
    alertasVencimientoDias: z.array(z.number().int().min(1).max(365)).max(5),
    cancelacionHastaDiasAntes: z.number().int().min(0).max(365),
});
router.get("/config", async (req, res) => {
    try {
        res.json(await ConfigCompensatorios.getOrCreateDefault(req.tenantObjectId));
    }
    catch (e) {
        responderError(res, e, "GET /config");
    }
});
router.put("/config", requirePermission(PERMISO_CONFIG_COMPENSATORIOS), async (req, res) => {
    try {
        const datos = configSchema.partial().parse(req.body);
        await ConfigCompensatorios.getOrCreateDefault(req.tenantObjectId);
        const c = await ConfigCompensatorios.findOneAndUpdate({ tenantId: req.tenantObjectId }, { $set: datos }, { new: true });
        res.json(c);
    }
    catch (e) {
        responderError(res, e, "PUT /config");
    }
});
// ─── saldo ────────────────────────────────────────────────────────────────
router.get("/mi-banco", async (req, res) => {
    try {
        res.json(await resumenDePersona(req.tenantObjectId, req.user.userId));
    }
    catch (e) {
        responderError(res, e, "GET /mi-banco");
    }
});
router.get("/personas/:userId", async (req, res) => {
    try {
        const { userId } = req.params;
        if (!Types.ObjectId.isValid(userId))
            throw new ErrorCompensatorio("Persona inválida");
        const esAdmin = await tienePermiso(req, PERMISO_ADMIN_COMPENSATORIOS);
        if (!(await puedeVerPersona(req.tenantObjectId, req.user.userId, userId, esAdmin)))
            throw new ErrorCompensatorio("No tenés acceso al banco de esta persona", 403);
        res.json(await resumenDePersona(req.tenantObjectId, userId));
    }
    catch (e) {
        responderError(res, e, "GET /personas/:userId");
    }
});
// ─── validación de lo generado por los partes ─────────────────────────────
const esAdminDe = (req) => tienePermiso(req, PERMISO_ADMIN_COMPENSATORIOS);
const fechaIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha AAAA-MM-DD");
router.get("/validacion", async (req, res) => {
    try {
        res.json(await bandejaDeValidacion(req.tenantObjectId, req.user.userId, await esAdminDe(req)));
    }
    catch (e) {
        responderError(res, e, "GET /validacion");
    }
});
router.get("/validacion/contar", async (req, res) => {
    try {
        res.json({ total: await contarPorValidar(req.tenantObjectId, req.user.userId, await esAdminDe(req)) });
    }
    catch (e) {
        responderError(res, e, "GET /validacion/contar");
    }
});
router.post("/validacion", async (req, res) => {
    try {
        const { ids, accion, motivo } = z.object({ ids: z.array(z.string()).min(1).max(2000), accion: z.enum(["confirmar", "rechazar"]), motivo: z.string().max(500).optional() }).parse(req.body);
        res.json(await validarEnLote(req.tenantObjectId, ids, accion, req.user.userId, await esAdminDe(req), motivo));
    }
    catch (e) {
        responderError(res, e, "POST /validacion");
    }
});
// ─── alta manual y anulación ──────────────────────────────────────────────
router.post("/manual", async (req, res) => {
    try {
        const datos = z.object({ userId: z.string(), cantidad: z.number().min(-60).max(60), fecha: fechaIso, comentario: z.string().min(1).max(1000), projectId: z.string().nullish() }).parse(req.body);
        if (!Types.ObjectId.isValid(datos.userId))
            throw new ErrorCompensatorio("Persona inválida");
        const esAdmin = await esAdminDe(req);
        if (!esAdmin && datos.userId === req.user.userId)
            throw new ErrorCompensatorio("No podés cargarte días a vos mismo.", 403);
        if (!(await puedeVerPersona(req.tenantObjectId, req.user.userId, datos.userId, esAdmin)))
            throw new ErrorCompensatorio("Sólo el supervisor o coordinador de la persona, o el admin, cargan días a mano.", 403);
        res.status(201).json(await altaManual(req.tenantObjectId, datos, req.user.userId));
    }
    catch (e) {
        responderError(res, e, "POST /manual");
    }
});
router.post("/movimientos/:id/anular", requirePermission(PERMISO_ADMIN_COMPENSATORIOS), async (req, res) => {
    try {
        const { motivo } = z.object({ motivo: z.string().min(1).max(500) }).parse(req.body);
        const mov = await MovimientoCompensatorio.findOne({ _id: req.params.id, tenantId: req.tenantObjectId }).lean();
        if (!mov)
            throw new ErrorCompensatorio("No existe el movimiento", 404);
        const anulado = await anularMovimiento(mov, motivo, req.user.userId);
        if (!anulado)
            throw new ErrorCompensatorio("Ese día ya se usó: primero hay que anular el compensatorio tomado.", 409, "LOTE_USADO");
        res.json({ ok: true });
    }
    catch (e) {
        responderError(res, e, "POST /movimientos/:id/anular");
    }
});
// ─── reprocesar partes de un período ──────────────────────────────────────
router.post("/reprocesar", requirePermission(PERMISO_ADMIN_COMPENSATORIOS), async (req, res) => {
    try {
        const { desde, hasta } = z.object({ desde: fechaIso, hasta: fechaIso }).parse(req.body);
        if (hasta < desde)
            throw new ErrorCompensatorio("«Hasta» es anterior a «desde».");
        const enSeco = req.query.enSeco !== "false";
        res.json(await reprocesarPartes(req.tenantObjectId, desde, hasta, { enSeco, actorId: req.user.userId }));
    }
    catch (e) {
        responderError(res, e, "POST /reprocesar");
    }
});
export const compensatoriosRoutes = router;
