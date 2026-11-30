import { Router, Response } from "express";
import { Types } from "mongoose";
import { authenticateToken, AuthenticatedRequest } from "../middleware/auth.js";
import { requireTenant, TenantRequest } from "../middleware/tenant.js";
import { cerrarTareaDeBaja, contarPruebasPorVencer, decidirPrueba, ErrorPrueba, listarPruebasPorVencer } from "../services/pruebasPorVencer.js";

/*
  PRUEBAS POR VENCER (29/11/2026). Qué entra y quién lo ve está en `services/pruebasPorVencer.ts` (la misma regla que
  «Por vencer»: el supervisor, todo el proyecto; el coordinador, sus áreas y turnos). Las tareas de baja, los Admin.
  Con el módulo apagado todo responde vacío: la app no muestra la tarjeta.
*/
type Req = AuthenticatedRequest & TenantRequest;
const router = Router();
router.use(requireTenant, authenticateToken);

const manejar = (fn: (req: Req) => Promise<unknown>) => async (req: Req, res: Response) => {
  try {
    res.json(await fn(req));
  } catch (e: any) {
    if (e instanceof ErrorPrueba) {
      res.status(e.status).json({ error: e.message });
      return;
    }
    console.error("[PRUEBAS-POR-VENCER]", e);
    res.status(500).json({ error: "No se pudo completar la operación." });
  }
};
const tid = (req: Req) => req.tenantObjectId as Types.ObjectId;
const yo = (req: Req) => String(req.user!.userId);
const rol = (req: Req) => (req.user as any)?.primaryRole || null;

router.get("/", manejar(async (req) => listarPruebasPorVencer(tid(req), yo(req), rol(req))));
// Sólo el número: la tarjeta «Pruebas por vencer» del inicio (urgentes + tareas de baja abiertas si es Admin).
router.get("/count", manejar(async (req) => ({ count: await contarPruebasPorVencer(tid(req), yo(req), rol(req)) })));
// «Sigue» o «No sigue» (con comentario). Body: userProjectId, indiceContrato, decision, comentario.
router.post("/decidir", manejar(async (req) => decidirPrueba(tid(req), yo(req), rol(req), req.body)));
// La tarea de baja, hecha (sólo Admin; el primero la cierra para todos).
router.post("/tareas/:id/hecha", manejar(async (req) => cerrarTareaDeBaja(tid(req), String(req.params.id), yo(req), rol(req))));

export { router as pruebasPorVencerRoutes };
