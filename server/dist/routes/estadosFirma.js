import { Router } from "express";
import { Types } from "mongoose";
import { EstadoFirma } from "../models/EstadoFirma.js";
import { Vacation } from "../models/Vacation.js";
import { Order } from "../models/Order.js";
import { VacationConfig } from "../models/VacationConfig.js";
import { OrderGeneralConfig } from "../models/OrderGeneralConfig.js";
import { firmaPorDropboxSignActiva } from "../services/firmaVacacionesPedidos.js";
import { authenticateToken } from "../middleware/auth.js";
import { requireTenant } from "../middleware/tenant.js";
import { tienePermiso } from "../middleware/permissions.js";
import { BASES_FIRMA, ENTIDADES_FIRMA, ESTADO_FIRMA_POR_DEFECTO, PASO_POR_DEFECTO, opcionesDeEstadoFirma, validarDependencias, validarEstadoFirma } from "../compartido/firmaDocumentos.js";
/**
 * ESTADOS Y DEPENDENCIAS DE LA FIRMA DE VACACIONES Y PEDIDOS (08/12/2026). Ver `compartido/firmaDocumentos.ts`.
 *   GET    /?entidad=vacacion|pedido  → cualquiera con sesión (los badges de la app también los dibujan).
 *   POST   /                          → un estado nuevo (atado a una etapa).
 *   PUT    /dependencias              → los pasos del flujo («Guardar flujo»).
 *   PUT    /asignar                   → el estado de una solicitud o un pedido, dentro de su etapa.
 *   PUT    /:id                       → nombre, color (y etapa y categorías, si no es de los que vienen cargados).
 *   DELETE /:id                       → sólo los que no vienen cargados.
 * Configurar pide el permiso de la configuración de esa entidad; asignar, el de la administración.
 */
const router = Router();
router.use(requireTenant, authenticateToken);
const PERMISO_CONFIG = { vacacion: "config_vacations:view", pedido: "config_orders:view" };
const PERMISO_ADMIN = { vacacion: "admin_vacations:view", pedido: "admin_orders:view" };
const tenantDe = (req) => new Types.ObjectId(String(req.tenantObjectId || req.tenantId));
const plano = (e) => ({ _id: String(e._id), entidad: e.entidad, base: e.base, nombre: e.nombre, color: e.color, categoriaIds: (e.categoriaIds || []).map(String), esBase: !!e.esBase, paso: typeof e.paso === "number" ? e.paso : null });
/** Las tres etapas de cada entidad, si faltan (la primera vez que alguien mira), y su paso si no lo tienen. */
async function asegurarBases(tid) {
    const hay = await EstadoFirma.find({ tenantId: tid, esBase: true }).select("entidad base paso").lean();
    const falta = ENTIDADES_FIRMA.flatMap((entidad) => BASES_FIRMA.filter((base) => !hay.some((h) => h.entidad === entidad && h.base === base)).map((base) => ({ tenantId: tid, entidad, base, nombre: ESTADO_FIRMA_POR_DEFECTO[base].nombre, color: ESTADO_FIRMA_POR_DEFECTO[base].color, categoriaIds: [], esBase: true, paso: PASO_POR_DEFECTO[base] })));
    if (falta.length)
        await EstadoFirma.insertMany(falta);
    // Las cargadas antes de las Dependencias no tenían paso: van al de su etapa (nunca quedan fuera del flujo).
    for (const h of hay.filter((x) => typeof x.paso !== "number"))
        await EstadoFirma.updateOne({ _id: h._id }, { $set: { paso: PASO_POR_DEFECTO[h.base] } });
}
const listar = async (tid, entidad) => (await EstadoFirma.find({ tenantId: tid, ...(entidad ? { entidad } : {}) }).lean()).map(plano);
router.get("/", async (req, res) => {
    try {
        const tid = tenantDe(req);
        await asegurarBases(tid);
        res.json(await listar(tid, ENTIDADES_FIRMA.includes(req.query.entidad) ? req.query.entidad : null));
    }
    catch (e) {
        console.error("[ESTADOS-FIRMA] listar:", e?.message || e);
        res.status(500).json({ error: "No se pudieron cargar los estados de firma" });
    }
});
router.post("/", async (req, res) => {
    try {
        const tid = tenantDe(req);
        const entidad = req.body?.entidad;
        if (!ENTIDADES_FIRMA.includes(entidad))
            return res.status(400).json({ error: "Entidad desconocida." });
        if (!(await tienePermiso(req, PERMISO_CONFIG[entidad])))
            return res.status(403).json({ error: "No tenés permiso para configurar esta sección." });
        const r = validarEstadoFirma(req.body, {});
        if ("error" in r)
            return res.status(400).json({ error: r.error });
        if (r.estado.categoriaIds.some((c) => !Types.ObjectId.isValid(c)))
            return res.status(400).json({ error: "Alguna categoría no existe." });
        // Un estado nuevo nace fuera del flujo («Sin asignar»), como en Contratos: se ubica desde Dependencias.
        const creado = await EstadoFirma.create({ ...r.estado, tenantId: tid, esBase: false, paso: null });
        res.status(201).json(plano(creado));
    }
    catch (e) {
        console.error("[ESTADOS-FIRMA] crear:", e?.message || e);
        res.status(500).json({ error: "No se pudo crear el estado" });
    }
});
/** El interruptor de la firma por Dropbox Sign de esa entidad (parte B, apagado por defecto). */
router.get("/config", async (req, res) => {
    try {
        const entidad = req.query.entidad;
        if (!ENTIDADES_FIRMA.includes(entidad))
            return res.status(400).json({ error: "Entidad desconocida." });
        res.json({ entidad, firmaPorDropboxSign: await firmaPorDropboxSignActiva(tenantDe(req), entidad) });
    }
    catch (e) {
        res.status(500).json({ error: "No se pudo leer la configuración" });
    }
});
router.put("/config", async (req, res) => {
    try {
        const tid = tenantDe(req);
        const entidad = req.body?.entidad;
        if (!ENTIDADES_FIRMA.includes(entidad))
            return res.status(400).json({ error: "Entidad desconocida." });
        if (!(await tienePermiso(req, PERMISO_CONFIG[entidad])))
            return res.status(403).json({ error: "No tenés permiso para configurar esta sección." });
        const valor = req.body?.firmaPorDropboxSign === true;
        if (entidad === "vacacion") {
            const r = await VacationConfig.updateOne({ tenantId: tid }, { $set: { firmaPorDropboxSign: valor } });
            if (!r.matchedCount)
                return res.status(400).json({ error: "Primero guardá la Configuración Global de vacaciones." });
        }
        else
            await OrderGeneralConfig.updateOne({ tenantId: tid }, { $set: { firmaPorDropboxSign: valor } }, { upsert: true });
        res.json({ entidad, firmaPorDropboxSign: valor });
    }
    catch (e) {
        console.error("[ESTADOS-FIRMA] config:", e?.message || e);
        res.status(500).json({ error: "No se pudo guardar la configuración" });
    }
});
router.put("/dependencias", async (req, res) => {
    try {
        const tid = tenantDe(req);
        const entidad = req.body?.entidad;
        if (!ENTIDADES_FIRMA.includes(entidad))
            return res.status(400).json({ error: "Entidad desconocida." });
        if (!(await tienePermiso(req, PERMISO_CONFIG[entidad])))
            return res.status(403).json({ error: "No tenés permiso para configurar esta sección." });
        const estados = await listar(tid, entidad);
        const r = validarDependencias(estados, req.body?.pasos);
        if ("error" in r)
            return res.status(400).json({ error: r.error });
        await EstadoFirma.bulkWrite([...r.pasoDe.entries()].map(([id, paso]) => ({ updateOne: { filter: { _id: new Types.ObjectId(id), tenantId: tid }, update: { $set: { paso } } } })));
        res.json(await listar(tid, entidad));
    }
    catch (e) {
        console.error("[ESTADOS-FIRMA] dependencias:", e?.message || e);
        res.status(500).json({ error: "No se pudo guardar el flujo" });
    }
});
/** La etapa interna de un registro (la misma cuenta que los badges): sin firma requerida, null. */
const etapaDe = (requiere, signatureStatus) => (!requiere ? null : signatureStatus === "signed" ? "signed" : signatureStatus === "sent" ? "sent" : "pending");
router.put("/asignar", async (req, res) => {
    try {
        const tid = tenantDe(req);
        const entidad = req.body?.entidad;
        const id = String(req.body?.id || "");
        const estadoFirmaId = req.body?.estadoFirmaId ? String(req.body.estadoFirmaId) : null;
        if (!ENTIDADES_FIRMA.includes(entidad) || !Types.ObjectId.isValid(id))
            return res.status(400).json({ error: "Datos incompletos." });
        if (!(await tienePermiso(req, PERMISO_ADMIN[entidad])))
            return res.status(403).json({ error: "No tenés permiso para cambiar este estado." });
        const registro = entidad === "vacacion" ? await Vacation.findOne({ _id: id, tenantId: tid }) : await Order.findOne({ _id: id, tenantId: tid }).populate("categoryId", "requiresSignature");
        if (!registro)
            return res.status(404).json({ error: entidad === "vacacion" ? "Solicitud no encontrada." : "Pedido no encontrado." });
        const requiere = entidad === "vacacion" ? !!(registro.requiresSignature || registro.rules?.requiereFirma) : !!registro.categoryId?.requiresSignature;
        const etapa = etapaDe(requiere, registro.signatureStatus);
        if (!etapa)
            return res.status(400).json({ error: "No requiere firma: no tiene estado de firma." });
        const categoriaId = entidad === "pedido" ? String(registro.categoryId?._id || registro.categoryId || "") : null;
        if (estadoFirmaId) {
            const opciones = opcionesDeEstadoFirma(await listar(tid, entidad), entidad, etapa, categoriaId);
            if (!opciones.some((e) => e._id === estadoFirmaId))
                return res.status(400).json({ error: "Ese estado no es de la etapa en la que está (o no se ofrece para su categoría)." });
        }
        registro.estadoFirmaId = estadoFirmaId ? new Types.ObjectId(estadoFirmaId) : null;
        await registro.save();
        res.json({ _id: String(registro._id), estadoFirmaId: estadoFirmaId });
    }
    catch (e) {
        console.error("[ESTADOS-FIRMA] asignar:", e?.message || e);
        res.status(500).json({ error: "No se pudo cambiar el estado" });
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
        if (!(await tienePermiso(req, PERMISO_CONFIG[actual.entidad])))
            return res.status(403).json({ error: "No tenés permiso para configurar esta sección." });
        const r = validarEstadoFirma({ ...req.body, entidad: actual.entidad }, { esBase: actual.esBase, baseActual: actual.base });
        if ("error" in r)
            return res.status(400).json({ error: r.error });
        // Cambiar de etapa lo saca del flujo: su paso agrupaba estados de la etapa vieja.
        if (r.estado.base !== actual.base)
            actual.paso = null;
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
            return res.status(400).json({ error: "Las tres etapas del circuito no se eliminan: se les cambia el nombre y el color." });
        if (!(await tienePermiso(req, PERMISO_CONFIG[actual.entidad])))
            return res.status(403).json({ error: "No tenés permiso para configurar esta sección." });
        await actual.deleteOne();
        // Quien lo tenía vuelve a mostrar el de su etapa (el guardado que no existe no vale; se limpia igual).
        const Modelo = actual.entidad === "vacacion" ? Vacation : Order;
        await Modelo.updateMany({ tenantId: tid, estadoFirmaId: actual._id }, { $set: { estadoFirmaId: null } });
        res.json({ eliminado: true });
    }
    catch (e) {
        console.error("[ESTADOS-FIRMA] borrar:", e?.message || e);
        res.status(500).json({ error: "No se pudo borrar el estado" });
    }
});
export default router;
