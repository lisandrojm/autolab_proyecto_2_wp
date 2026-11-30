import { Router } from "express";
import { authenticateToken } from "../middleware/auth.js";
import { requireTenant } from "../middleware/tenant.js";
import { cerrarTareaDeBaja, contarPruebasPorVencer, decidirPrueba, ErrorPrueba, listarPruebasPorVencer } from "../services/pruebasPorVencer.js";
const router = Router();
router.use(requireTenant, authenticateToken);
const manejar = (fn) => async (req, res) => {
    try {
        res.json(await fn(req));
    }
    catch (e) {
        if (e instanceof ErrorPrueba) {
            res.status(e.status).json({ error: e.message });
            return;
        }
        console.error("[PRUEBAS-POR-VENCER]", e);
        res.status(500).json({ error: "No se pudo completar la operación." });
    }
};
const tid = (req) => req.tenantObjectId;
const yo = (req) => String(req.user.userId);
const rol = (req) => req.user?.primaryRole || null;
router.get("/", manejar(async (req) => listarPruebasPorVencer(tid(req), yo(req), rol(req))));
// Sólo el número: la tarjeta «Pruebas por vencer» del inicio (urgentes + tareas de baja abiertas si es Admin).
router.get("/count", manejar(async (req) => ({ count: await contarPruebasPorVencer(tid(req), yo(req), rol(req)) })));
// «Sigue» o «No sigue» (con comentario). Body: userProjectId, indiceContrato, decision, comentario.
router.post("/decidir", manejar(async (req) => decidirPrueba(tid(req), yo(req), rol(req), req.body)));
// La tarea de baja, hecha (sólo Admin; el primero la cierra para todos).
router.post("/tareas/:id/hecha", manejar(async (req) => cerrarTareaDeBaja(tid(req), String(req.params.id), yo(req), rol(req))));
export { router as pruebasPorVencerRoutes };
