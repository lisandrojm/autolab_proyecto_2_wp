import { Router, Response } from "express";
import { Types } from "mongoose";
import { authenticateToken, AuthenticatedRequest } from "../middleware/auth.js";
import { requireTenant, TenantRequest } from "../middleware/tenant.js";
import { requirePermission } from "../middleware/permissions.js";
import { antiguedadParaLaFicha, ErrorEscalera, guardarConfigEscalera, leerConfigEscalera, sugerenciasEscalera, tiposParaLaEscalera } from "../services/escaleraContratacion.js";
import { olvidarContratosPorVencer } from "../services/contratosPorVencer.js";

/*
  ESCALERA DE CONTRATACIÓN (29/11/2026). La configuración es de Configuración → Contratos → Escalera (permiso de
  contratos); la sugerencia la pide quien carga un alta (escritorio o móvil), y la ficha, quien ve usuarios.
  Las reglas están en `compartido/escaleraContratacion.ts` y lo que lee de la base, en `services/escaleraContratacion.ts`.
*/
type Req = AuthenticatedRequest & TenantRequest;
const router = Router();
router.use(requireTenant, authenticateToken);

const manejar = (fn: (req: Req) => Promise<unknown>) => async (req: Req, res: Response) => {
  try {
    res.json(await fn(req));
  } catch (e: any) {
    if (e instanceof ErrorEscalera) {
      res.status(e.status).json({ error: e.message });
      return;
    }
    console.error("[ESCALERA]", e);
    res.status(500).json({ error: "No se pudo completar la operación." });
  }
};
const tid = (req: Req) => req.tenantObjectId as Types.ObjectId;

// La configuración y los tipos para elegir. La leen también las pantallas que muestran la sugerencia (¿está prendida?).
router.get(
  "/config",
  manejar(async (req) => ({ config: await leerConfigEscalera(tid(req)), tipos: await tiposParaLaEscalera() })),
);

router.put(
  "/config",
  requirePermission("admin_contracts:view"),
  manejar(async (req) => {
    const config = await guardarConfigEscalera(tid(req), req.body || {}, String(req.user!.userId));
    // El preaviso y la sugerencia cambian la lista de Por vencer de todos.
    olvidarContratosPorVencer();
    return { config };
  }),
);

/**
 * La sugerencia para un alta o para configurar un miembro. `null` si la escalera está apagada o el tipo no entra.
 * Query: userId (o cuil), empresaId, contratoId (el tipo), inicio (YYYY-MM-DD), projectId.
 */
router.get(
  "/sugerencia",
  manejar(async (req) => {
    const q = req.query as Record<string, string | undefined>;
    const inicio = String(q.inicio || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio)) throw new ErrorEscalera("Falta la fecha de inicio.");
    const mapa = await sugerenciasEscalera(tid(req), [{ clave: "x", userId: q.userId || null, cuil: q.cuil || null, empresaId: q.empresaId || null, tipoId: q.contratoId || null, inicio, projectId: q.projectId || null }]);
    return { sugerencia: mapa.get("x") ?? null };
  }),
);

// La antigüedad por empleadora y la alerta del umbral, para la ficha de la persona.
router.get(
  "/persona/:userId",
  requirePermission(["admin_users:view", "admin_contracts:view"]),
  manejar(async (req) => antiguedadParaLaFicha(tid(req), String(req.params.userId))),
);

export { router as escaleraContratacionRoutes };
