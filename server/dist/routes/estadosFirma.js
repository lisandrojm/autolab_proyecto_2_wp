import { Router } from "express";
import { Types } from "mongoose";
import { EstadoFirma } from "../models/EstadoFirma.js";
import { authenticateToken } from "../middleware/auth.js";
import { requireTenant } from "../middleware/tenant.js";
import { tienePermiso } from "../middleware/permissions.js";
import { BASES_FIRMA, ENTIDADES_FIRMA, ESTADO_FIRMA_POR_DEFECTO, validarEstadoFirma } from "../compartido/firmaDocumentos.js";
/**
 * ESTADOS DE FIRMA DE VACACIONES Y PEDIDOS (08/12/2026). Ver `compartido/firmaDocumentos.ts`.
 *   GET    /?entidad=vacacion|pedido  → cualquiera con sesión (los badges de la app también los dibujan).
 *   POST   /                          → un estado de pedidos para algunas categorías.
 *   PUT    /:id                       → nombre y color (y categorías, si no es de los tres generales).
 *   DELETE /:id                       → sólo los que no son de los tres generales.
 * Escribir pide el permiso de la configuración de esa entidad (Vacaciones o Pedidos).
 */
const router = Router();
router.use(requireTenant, authenticateToken);
const PERMISO = { vacacion: "config_vacations:view", pedido: "config_orders:view" };
const tenantDe = (req) => new Types.ObjectId(String(req.tenantObjectId || req.tenantId));
const plano = (e) => ({ _id: String(e._id), entidad: e.entidad, base: e.base, nombre: e.nombre, color: e.color, categoriaIds: (e.categoriaIds || []).map(String), esBase: !!e.esBase });
/** Los tres generales de cada entidad, si faltan (la primera vez que alguien mira): con el nombre y el color de siempre. */
async function asegurarBases(tid) {
    const hay = await EstadoFirma.find({ tenantId: tid, esBase: true }).select("entidad base").lean();
    const falta = ENTIDADES_FIRMA.flatMap((entidad) => BASES_FIRMA.filter((base) => !hay.some((h) => h.entidad === entidad && h.base === base)).map((base) => ({ tenantId: tid, entidad, base, nombre: ESTADO_FIRMA_POR_DEFECTO[base].nombre, color: ESTADO_FIRMA_POR_DEFECTO[base].color, categoriaIds: [], esBase: true })));
    if (falta.length)
        await EstadoFirma.insertMany(falta);
}
router.get("/", async (req, res) => {
    try {
        const tid = tenantDe(req);
        await asegurarBases(tid);
        const entidad = ENTIDADES_FIRMA.includes(req.query.entidad) ? req.query.entidad : null;
        const estados = await EstadoFirma.find({ tenantId: tid, ...(entidad ? { entidad } : {}) }).sort({ entidad: 1, base: 1, esBase: -1, nombre: 1 }).lean();
        res.json(estados.map(plano));
    }
    catch (e) {
        console.error("[ESTADOS-FIRMA] listar:", e?.message || e);
        res.status(500).json({ error: "No se pudieron cargar los estados de firma" });
    }
});
router.post("/", async (req, res) => {
    try {
        const tid = tenantDe(req);
        if (req.body?.entidad !== "pedido")
            return res.status(400).json({ error: "Sólo se agregan estados de pedidos (por categoría). En vacaciones se editan las tres etapas." });
        if (!(await tienePermiso(req, PERMISO.pedido)))
            return res.status(403).json({ error: "No tenés permiso para configurar Pedidos." });
        const existentes = (await EstadoFirma.find({ tenantId: tid, entidad: "pedido" }).lean()).map(plano);
        const r = validarEstadoFirma(req.body, { existentes });
        if ("error" in r)
            return res.status(400).json({ error: r.error });
        if (r.estado.categoriaIds.some((c) => !Types.ObjectId.isValid(c)))
            return res.status(400).json({ error: "Alguna categoría no existe." });
        const creado = await EstadoFirma.create({ ...r.estado, tenantId: tid, esBase: false });
        res.status(201).json(plano(creado));
    }
    catch (e) {
        console.error("[ESTADOS-FIRMA] crear:", e?.message || e);
        res.status(500).json({ error: "No se pudo crear el estado" });
    }
});
router.put("/:id", async (req, res) => {
    try {
        const tid = tenantDe(req);
        if (!Types.ObjectId.isValid(req.params.id))
            return res.status(404).json({ error: "Estado no encontrado" });
        const actual = await EstadoFirma.findOne({ _id: req.params.id, tenantId: tid });
        if (!actual)
            return res.status(404).json({ error: "Estado no encontrado" });
        if (!(await tienePermiso(req, PERMISO[actual.entidad])))
            return res.status(403).json({ error: "No tenés permiso para configurar esta sección." });
        const existentes = (await EstadoFirma.find({ tenantId: tid, entidad: actual.entidad }).lean()).map(plano);
        // La entidad no cambia, y la etapa de los tres generales tampoco.
        const r = validarEstadoFirma({ ...req.body, entidad: actual.entidad, base: actual.esBase ? actual.base : req.body?.base }, { existentes, editandoId: String(actual._id), esBase: actual.esBase });
        if ("error" in r)
            return res.status(400).json({ error: r.error });
        actual.nombre = r.estado.nombre;
        actual.color = r.estado.color;
        actual.base = r.estado.base;
        actual.categoriaIds = (r.estado.categoriaIds || []).filter((c) => Types.ObjectId.isValid(c)).map((c) => new Types.ObjectId(c));
        await actual.save();
        res.json(plano(actual));
    }
    catch (e) {
        console.error("[ESTADOS-FIRMA] editar:", e?.message || e);
        res.status(500).json({ error: "No se pudo guardar el estado" });
    }
});
router.delete("/:id", async (req, res) => {
    try {
        const tid = tenantDe(req);
        if (!Types.ObjectId.isValid(req.params.id))
            return res.status(404).json({ error: "Estado no encontrado" });
        const actual = await EstadoFirma.findOne({ _id: req.params.id, tenantId: tid });
        if (!actual)
            return res.status(404).json({ error: "Estado no encontrado" });
        if (actual.esBase)
            return res.status(400).json({ error: "Las tres etapas generales no se borran: se les cambia el nombre y el color." });
        if (!(await tienePermiso(req, PERMISO[actual.entidad])))
            return res.status(403).json({ error: "No tenés permiso para configurar esta sección." });
        await actual.deleteOne();
        res.json({ eliminado: true });
    }
    catch (e) {
        console.error("[ESTADOS-FIRMA] borrar:", e?.message || e);
        res.status(500).json({ error: "No se pudo borrar el estado" });
    }
});
export default router;
