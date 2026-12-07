import { Router } from "express";
import { authenticateToken } from "../middleware/auth.js";
import { requireTenant } from "../middleware/tenant.js";
import { tienePermiso } from "../middleware/permissions.js";
import { MOBILE_PRUEBAS } from "../utils/permisosMobile.js";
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
/*
  EL PERMISO `mobile_pruebas:view` (06/12/2026). Sin él, la lista y el número responden como con el módulo apagado (la
  app no muestra la tarjeta) y decidir o cerrar una tarea se rechaza. Admin y SuperAdmin lo tienen siempre (`tienePermiso`).
*/
const conPermiso = async (req) => {
    if (!(await tienePermiso(req, MOBILE_PRUEBAS)))
        throw new ErrorPrueba("No tenés el permiso «Pruebas por vencer».", 403);
};
router.get("/", manejar(async (req) => ((await tienePermiso(req, MOBILE_PRUEBAS)) ? listarPruebasPorVencer(tid(req), yo(req), rol(req)) : { activo: false, esAdmin: false, porVencer: [], sinEvaluacion: [], tareas: [], avisoPruebaDias: 0, urgentePruebaDias: 0 })));
// Sólo el número: la tarjeta «Pruebas por vencer» del inicio (urgentes + tareas de baja abiertas si es Admin).
router.get("/count", manejar(async (req) => ((await tienePermiso(req, MOBILE_PRUEBAS)) ? contarPruebasPorVencer(tid(req), yo(req), rol(req)) : { count: 0, visible: false })));
// «Sigue» o «No sigue» (con comentario). Body: userProjectId, indiceContrato, decision, comentario.
router.post("/decidir", manejar(async (req) => (await conPermiso(req), decidirPrueba(tid(req), yo(req), rol(req), req.body))));
// La tarea de baja, hecha (sólo Admin; el primero la cierra para todos).
router.post("/tareas/:id/hecha", manejar(async (req) => (await conPermiso(req), cerrarTareaDeBaja(tid(req), String(req.params.id), yo(req), rol(req)))));
export { router as pruebasPorVencerRoutes };
