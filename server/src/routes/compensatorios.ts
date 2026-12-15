import { Router, Response } from "express";
import { z } from "zod";
import { Types } from "mongoose";
import { authenticateToken, AuthenticatedRequest } from "../middleware/auth.js";
import { requireTenant } from "../middleware/tenant.js";
import { requirePermission, tienePermiso } from "../middleware/permissions.js";
import { ConfigCompensatorios } from "../models/ConfigCompensatorios.js";
import { TIPOS_DE_FERIADO } from "../compartido/tiposDeFeriado.js";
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

type Req = AuthenticatedRequest & { tenantObjectId?: Types.ObjectId };

export function responderError(res: Response, e: unknown, donde: string) {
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

router.get("/config", async (req: Req, res: Response) => {
  try {
    res.json(await ConfigCompensatorios.getOrCreateDefault(req.tenantObjectId!));
  } catch (e) {
    responderError(res, e, "GET /config");
  }
});

router.put("/config", requirePermission(PERMISO_CONFIG_COMPENSATORIOS), async (req: Req, res: Response) => {
  try {
    const datos = configSchema.partial().parse(req.body);
    await ConfigCompensatorios.getOrCreateDefault(req.tenantObjectId!);
    const c = await ConfigCompensatorios.findOneAndUpdate({ tenantId: req.tenantObjectId }, { $set: datos }, { new: true });
    res.json(c);
  } catch (e) {
    responderError(res, e, "PUT /config");
  }
});

// ─── saldo ────────────────────────────────────────────────────────────────

router.get("/mi-banco", async (req: Req, res: Response) => {
  try {
    res.json(await resumenDePersona(req.tenantObjectId!, req.user!.userId));
  } catch (e) {
    responderError(res, e, "GET /mi-banco");
  }
});

router.get("/personas/:userId", async (req: Req, res: Response) => {
  try {
    const { userId } = req.params;
    if (!Types.ObjectId.isValid(userId)) throw new ErrorCompensatorio("Persona inválida");
    const esAdmin = await tienePermiso(req, PERMISO_ADMIN_COMPENSATORIOS);
    if (!(await puedeVerPersona(req.tenantObjectId!, req.user!.userId, userId, esAdmin))) throw new ErrorCompensatorio("No tenés acceso al banco de esta persona", 403);
    res.json(await resumenDePersona(req.tenantObjectId!, userId));
  } catch (e) {
    responderError(res, e, "GET /personas/:userId");
  }
});

export const compensatoriosRoutes = router;
