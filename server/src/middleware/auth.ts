import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { Types } from "mongoose";
import { enContexto } from "../utils/contextoAuditoria.js";
import { sesionDeCuenta, type Sesion } from "../services/cuentas.js";

export interface AuthenticatedRequest extends Request {
  user?: {
    userId: string;
    email: string;
    primaryRole?: string | null;
    role?: string | null; // Alias para compatibilidad
    roles: string[];
    clientIds?: string[];
    tenantId: string;
    scopes?: string[];
  };
  tenantId?: string;
  tenantObjectId?: Types.ObjectId;
}

type JWTPayload = {
  sub: string;
  email: string;
  primaryRole?: string | null;
  roles: string[];
  clientIds?: string[];
  tenantId: string;
  scopes?: string[];
  iat?: number;
  exp?: number;
};

/*
  El token dice QUIÉN es; lo que puede hacer se lee de su cuenta en cada pedido (con una caché corta,
  ver `services/cuentas.ts`). Una cuenta deshabilitada o borrada deja de entrar aunque su token siga
  vigente, y un cambio de roles o de clientes llega a las sesiones ya abiertas.
*/
export async function authenticateToken(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const h = req.header("Authorization") ?? "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!token) {
    res.status(401).json({ error: "Missing token" });
    return;
  }

  let payload: JWTPayload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET) as JWTPayload;
  } catch {
    res.status(401).json({ error: "Invalid token" });
    return;
  }

  let sesion: Sesion | null;
  try {
    sesion = await sesionDeCuenta(payload.sub);
  } catch (error) {
    next(error);
    return;
  }
  if (!sesion || !sesion.activo || sesion.tenantId !== payload.tenantId) {
    res.status(401).json({ error: "Session revoked" });
    return;
  }

  try {
    req.user = {
      userId: payload.sub,
      email: sesion.email,
      primaryRole: sesion.roles[0] || null,
      role: sesion.roles[0] || null, // Alias para compatibilidad
      roles: sesion.roles,
      clientIds: sesion.clientIds,
      tenantId: payload.tenantId,
      scopes: payload.scopes ?? [],
    };
    // Agregar tenantObjectId para queries de MongoDB
    req.tenantId = payload.tenantId;
    req.tenantObjectId = new Types.ObjectId(payload.tenantId);
    // Todo lo que escriba este request queda a nombre de esta persona en la auditoría de contratos.
    enContexto({ origen: "app", por: { userId: payload.sub, email: sesion.email }, detalle: `${req.method} ${req.originalUrl.split("?")[0]}` }, () => next());
    return;
  } catch (error) {
    next(error);
    return;
  }
}

export function requireRole(allowedRoles: string[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    // Check if user has any of the allowed roles (case-insensitive)
    const lowerAllowedRoles = allowedRoles.map(r => r.toLowerCase());
    const hasRole = req.user.roles.some(role => lowerAllowedRoles.includes(role.toLowerCase()));
    if (!hasRole) {
      res.status(403).json({ error: "Insufficient permissions" });
      return;
    }
    next();
  };
}
