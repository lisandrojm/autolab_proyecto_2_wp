import { Router } from "express";
import { authenticateToken } from "../middleware/auth.js";
import { requireTenant } from "../middleware/tenant.js";
import { requirePermission } from "../middleware/permissions.js";
import { antiguedadParaLaFicha, ErrorEscalera, guardarConfigEscalera, leerConfigEscalera, sugerenciasEscalera, tiposParaLaEscalera } from "../services/escaleraContratacion.js";
import { olvidarContratosPorVencer } from "../services/contratosPorVencer.js";
const router = Router();
router.use(requireTenant, authenticateToken);
const manejar = (fn) => async (req, res) => {
    try {
        res.json(await fn(req));
    }
    catch (e) {
        if (e instanceof ErrorEscalera) {
            res.status(e.status).json({ error: e.message });
            return;
        }
        console.error("[ESCALERA]", e);
        res.status(500).json({ error: "No se pudo completar la operación." });
    }
};
const tid = (req) => req.tenantObjectId;
// La configuración y los tipos para elegir. La leen también las pantallas que muestran la sugerencia (¿está prendida?).
router.get("/config", manejar(async (req) => ({ config: await leerConfigEscalera(tid(req)), tipos: await tiposParaLaEscalera() })));
router.put("/config", requirePermission("admin_contracts:view"), manejar(async (req) => {
    const config = await guardarConfigEscalera(tid(req), req.body || {}, String(req.user.userId));
    // El preaviso y la sugerencia cambian la lista de Por vencer de todos.
    olvidarContratosPorVencer();
    return { config };
}));
/**
 * La sugerencia para un alta o para configurar un miembro. `null` si la escalera está apagada o el tipo no entra.
 * Query: userId (o cuil), empresaId, contratoId (el tipo), inicio (YYYY-MM-DD), projectId.
 */
router.get("/sugerencia", manejar(async (req) => {
    const q = req.query;
    const inicio = String(q.inicio || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio))
        throw new ErrorEscalera("Falta la fecha de inicio.");
    const mapa = await sugerenciasEscalera(tid(req), [{ clave: "x", userId: q.userId || null, cuil: q.cuil || null, empresaId: q.empresaId || null, tipoId: q.contratoId || null, inicio, projectId: q.projectId || null }]);
    return { sugerencia: mapa.get("x") ?? null };
}));
// La antigüedad por empleadora y la alerta del umbral, para la ficha de la persona.
router.get("/persona/:userId", requirePermission(["admin_users:view", "admin_contracts:view"]), manejar(async (req) => antiguedadParaLaFicha(tid(req), String(req.params.userId))));
export { router as escaleraContratacionRoutes };
