import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { Types } from "mongoose";
import { authenticateToken } from "../middleware/auth.js";
import { requireTenant } from "../middleware/tenant.js";
import { requirePermission, tienePermiso } from "../middleware/permissions.js";
import { ConfigCompensatorios } from "../models/ConfigCompensatorios.js";
import { TIPOS_DE_FERIADO } from "../compartido/tiposDeFeriado.js";
import { altaManual, bandejaDeValidacion, contarPorValidar, deLaNovedad, reprocesarPartes, validarEnLote } from "../services/compensatorios/validacion.js";
import { anularMovimiento } from "../services/compensatorios/ledger.js";
import { aprobadosDelDia, aprobarComoAdmin, aprobarEtapa, cancelar, crearSolicitud, listarSolicitudes, marcarFirmada, rechazar, revisar } from "../services/compensatorios/solicitudes.js";
import { puedeAprobarEtapa } from "../compartido/vacaciones/etapaDeAprobacion.js";
import { SolicitudCompensatorio } from "../models/SolicitudCompensatorio.js";
import { importarSaldos, plantillaImportacion } from "../services/compensatorios/importacion.js";
import { tareaDiaria, totalesPorProyecto } from "../services/compensatorios/vencimientos.js";
import { actualizarCampania, crearCampania, detalleDeCampania, eliminarCampania, lanzarCampania, listarCampanias } from "../services/compensatorios/campanias.js";
import { hoyArgentina } from "../utils/contratoVigencia.js";
import { MovimientoCompensatorio } from "../models/MovimientoCompensatorio.js";
import { ErrorCompensatorio, PERMISO_ADMIN_COMPENSATORIOS, PERMISO_CONFIG_COMPENSATORIOS, puedeVerPersona, resumenDePersona, tablaDelBanco } from "../services/compensatorios/banco.js";
/**
 * BANCO DE COMPENSATORIOS (15/12/2026) — /api/v1/compensatorios
 *
 * Quién puede qué (pedido del usuario, jerarquía Coordinador / Supervisor / Colaborador):
 *   · Colaborador: ve su banco (`/mi-banco`), pide y cancela lo suyo.
 *   · Supervisor y coordinador: ven el banco de la gente de su cadena y aprueban su paso (la final es del admin, 18/12/2026).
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
    requiereFirma: z.boolean(),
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
router.get("/banco", async (req, res) => {
    try {
        res.json(await tablaDelBanco(req.tenantObjectId, req.user.userId, await tienePermiso(req, PERMISO_ADMIN_COMPENSATORIOS)));
    }
    catch (e) {
        responderError(res, e, "GET /banco");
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
/** Lo que movió un parte en el banco: el detalle de la novedad en el escritorio. */
router.get("/novedad/:novedadId", async (req, res) => {
    try {
        res.json(await deLaNovedad(req.tenantObjectId, req.params.novedadId, req.user.userId, await esAdminDe(req)));
    }
    catch (e) {
        responderError(res, e, "GET /novedad/:novedadId");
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
// ─── solicitudes ──────────────────────────────────────────────────────────
const fechasSchema = z.array(fechaIso).min(1).max(60);
router.post("/solicitudes/revisar", async (req, res) => {
    try {
        const { fechas } = z.object({ fechas: fechasSchema }).parse(req.body);
        res.json(await revisar(req.tenantObjectId, req.user.userId, fechas));
    }
    catch (e) {
        responderError(res, e, "POST /solicitudes/revisar");
    }
});
router.post("/solicitudes", async (req, res) => {
    try {
        const datos = z.object({ fechas: fechasSchema, comentario: z.string().max(1000).optional() }).parse(req.body);
        res.status(201).json(await crearSolicitud(req.tenantObjectId, req.user.userId, datos, req.user.userId));
    }
    catch (e) {
        responderError(res, e, "POST /solicitudes");
    }
});
router.get("/solicitudes", async (req, res) => {
    try {
        const esAdmin = req.query.jerarquia !== "1" && (await esAdminDe(req));
        const userId = typeof req.query.userId === "string" && Types.ObjectId.isValid(req.query.userId) ? req.query.userId : undefined;
        if (userId && !(await puedeVerPersona(req.tenantObjectId, req.user.userId, userId, esAdmin)))
            throw new ErrorCompensatorio("No tenés acceso a esta persona", 403);
        const estado = typeof req.query.estado === "string" && req.query.estado ? req.query.estado : undefined;
        // `jerarquia=1` (la app): sólo lo de mi cadena, aunque sea admin. La aprobación final se da desde el panel.
        res.json(await listarSolicitudes(req.tenantObjectId, { quien: req.user.userId, esAdmin, estado, userId, soloMias: req.query.mias === "1" }));
    }
    catch (e) {
        responderError(res, e, "GET /solicitudes");
    }
});
router.get("/solicitudes/contar", async (req, res) => {
    try {
        const esAdmin = req.query.jerarquia !== "1" && (await esAdminDe(req));
        const lista = await listarSolicitudes(req.tenantObjectId, { quien: req.user.userId, esAdmin, estado: "pending" });
        res.json({ total: lista.filter((s) => s.puedoResolver).length });
    }
    catch (e) {
        responderError(res, e, "GET /solicitudes/contar");
    }
});
router.put("/solicitudes/:id/aprobar", async (req, res) => {
    try {
        const s = await SolicitudCompensatorio.findOne({ _id: req.params.id, tenantId: req.tenantObjectId }).lean();
        if (!s)
            throw new ErrorCompensatorio("No existe la solicitud", 404);
        const quien = req.user.userId;
        // El panel manda `final`: quien es admin y además coordinador del proyecto da ahí la aprobación final, no su paso.
        if (req.body?.final === true) {
            if (!(await esAdminDe(req)))
                throw new ErrorCompensatorio("La aprobación final la da el administrador.", 403);
            res.json(await aprobarComoAdmin(req.tenantObjectId, req.params.id, quien));
        }
        else if (puedeAprobarEtapa({ status: s.estado, cadena: s.cadena, aprobaciones: s.aprobaciones }, quien))
            res.json(await aprobarEtapa(req.tenantObjectId, req.params.id, quien));
        else
            throw new ErrorCompensatorio("Esta solicitud no espera tu aprobación.", 403);
    }
    catch (e) {
        responderError(res, e, "PUT /solicitudes/:id/aprobar");
    }
});
router.put("/solicitudes/:id/firmada", requirePermission(PERMISO_ADMIN_COMPENSATORIOS), async (req, res) => {
    try {
        res.json(await marcarFirmada(req.tenantObjectId, req.params.id, req.user.userId));
    }
    catch (e) {
        responderError(res, e, "PUT /solicitudes/:id/firmada");
    }
});
router.put("/solicitudes/:id/rechazar", async (req, res) => {
    try {
        const { motivo } = z.object({ motivo: z.string().min(1).max(500) }).parse(req.body);
        res.json(await rechazar(req.tenantObjectId, req.params.id, req.user.userId, await esAdminDe(req), motivo));
    }
    catch (e) {
        responderError(res, e, "PUT /solicitudes/:id/rechazar");
    }
});
router.put("/solicitudes/:id/cancelar", async (req, res) => {
    try {
        const { motivo } = z.object({ motivo: z.string().max(500).optional() }).parse(req.body ?? {});
        res.json(await cancelar(req.tenantObjectId, req.params.id, req.user.userId, await esAdminDe(req), motivo));
    }
    catch (e) {
        responderError(res, e, "PUT /solicitudes/:id/cancelar");
    }
});
/** La app, al cargar el parte: quiénes tienen compensatorio aprobado ese día (se precargan ausentes). */
router.get("/aprobados-del-dia", async (req, res) => {
    try {
        const fecha = fechaIso.parse(req.query.fecha);
        res.json({ userIds: await aprobadosDelDia(req.tenantObjectId, fecha, typeof req.query.projectId === "string" ? req.query.projectId : null) });
    }
    catch (e) {
        responderError(res, e, "GET /aprobados-del-dia");
    }
});
// ─── importación inicial, totales y tarea diaria a mano ────────────────────
const subida = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
router.get("/importar/plantilla", requirePermission(PERMISO_ADMIN_COMPENSATORIOS), (_req, res) => {
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", 'attachment; filename="plantilla-compensatorios.xlsx"');
    res.send(plantillaImportacion());
});
router.post("/importar", requirePermission(PERMISO_ADMIN_COMPENSATORIOS), subida.single("archivo"), async (req, res) => {
    try {
        if (!req.file)
            throw new ErrorCompensatorio("Falta el archivo");
        res.json(await importarSaldos(req.tenantObjectId, req.file.buffer, { enSeco: req.query.enSeco !== "false", actorId: req.user.userId }));
    }
    catch (e) {
        responderError(res, e, "POST /importar");
    }
});
// ─── campañas (17/12/2026): lo ganado en un período vence en la fecha límite de la campaña ───
const campaniaSchema = z.object({ nombre: z.string().trim().min(1).max(120), desde: fechaIso, hasta: fechaIso, fechaLimite: fechaIso });
router.get("/campanias", requirePermission(PERMISO_ADMIN_COMPENSATORIOS), async (req, res) => {
    try {
        res.json(await listarCampanias(req.tenantObjectId));
    }
    catch (e) {
        responderError(res, e, "GET /campanias");
    }
});
router.get("/campanias/:id", requirePermission(PERMISO_ADMIN_COMPENSATORIOS), async (req, res) => {
    try {
        res.json(await detalleDeCampania(req.tenantObjectId, req.params.id));
    }
    catch (e) {
        responderError(res, e, "GET /campanias/:id");
    }
});
router.post("/campanias", requirePermission(PERMISO_ADMIN_COMPENSATORIOS), async (req, res) => {
    try {
        res.status(201).json(await crearCampania(req.tenantObjectId, campaniaSchema.parse(req.body), req.user.userId));
    }
    catch (e) {
        responderError(res, e, "POST /campanias");
    }
});
router.put("/campanias/:id", requirePermission(PERMISO_ADMIN_COMPENSATORIOS), async (req, res) => {
    try {
        res.json(await actualizarCampania(req.tenantObjectId, req.params.id, campaniaSchema.parse(req.body)));
    }
    catch (e) {
        responderError(res, e, "PUT /campanias/:id");
    }
});
router.post("/campanias/:id/lanzar", requirePermission(PERMISO_ADMIN_COMPENSATORIOS), async (req, res) => {
    try {
        res.json(await lanzarCampania(req.tenantObjectId, req.params.id, req.user.userId));
    }
    catch (e) {
        responderError(res, e, "POST /campanias/:id/lanzar");
    }
});
router.delete("/campanias/:id", requirePermission(PERMISO_ADMIN_COMPENSATORIOS), async (req, res) => {
    try {
        res.json(await eliminarCampania(req.tenantObjectId, req.params.id));
    }
    catch (e) {
        responderError(res, e, "DELETE /campanias/:id");
    }
});
router.get("/totales-por-proyecto", requirePermission(PERMISO_ADMIN_COMPENSATORIOS), async (req, res) => {
    try {
        res.json(await totalesPorProyecto(req.tenantObjectId, hoyArgentina()));
    }
    catch (e) {
        responderError(res, e, "GET /totales-por-proyecto");
    }
});
router.post("/tarea-diaria", requirePermission(PERMISO_ADMIN_COMPENSATORIOS), async (req, res) => {
    try {
        res.json(await tareaDiaria(req.tenantObjectId));
    }
    catch (e) {
        responderError(res, e, "POST /tarea-diaria");
    }
});
export const compensatoriosRoutes = router;
