import { Types } from "mongoose";
import { User } from "../models/User.js";
import { Persona } from "../models/Persona.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * LAS PERSONAS CON LA FORMA DE SU FICHA (D8)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Los lectores que todavía esperan la ficha de `users` (`firstName`, `metadata.cuit`…) la arman desde
 * `personas`. Un ID que no es de una persona (una cuenta sin persona, una solicitud, una ficha
 * histórica) se busca en la vista de lectura del modelo `User` (`compartido/vistaFichas.ts`).
 */

export type FichaDePersona = {
  _id: Types.ObjectId; personaId: Types.ObjectId | null; tenantId: Types.ObjectId;
  firstName?: string; lastName?: string; email?: string; hireDate?: Date;
  metadata: Record<string, any>; desde: "personas" | "users";
};

function fichaDesdePersona(p: any, id: Types.ObjectId): FichaDePersona {
  return {
    _id: id, personaId: p._id, tenantId: p.tenantId,
    firstName: p.nombre || undefined, lastName: p.apellido || undefined, email: p.emailContacto ?? undefined, hireDate: p.hireDate,
    metadata: {
      ...(p.perfil ?? {}), nombre: p.nombre, apellido: p.apellido, cuit: p.cuit ?? undefined, ...(p.sinCuit === true ? { sinCuit: true } : {}),
      id: p.legajoFrame ?? undefined, activo: p.activo, email: p.emailContacto ?? undefined,
    },
    desde: "personas",
  };
}

const aObjectIds = (ids: unknown[]) => [...new Set(ids.map((id) => String(id)))].filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));

/** Las personas de esos IDs (de persona o de una ficha unificada), con la forma de su ficha. */
export async function fichasDePersonas(ids: unknown[], opciones: { tenantId?: unknown } = {}): Promise<Map<string, FichaDePersona>> {
  const pedidos = aObjectIds(ids);
  const resultado = new Map<string, FichaDePersona>();
  if (!pedidos.length) return resultado;
  const deTenant = opciones.tenantId ? { tenantId: new Types.ObjectId(String(opciones.tenantId)) } : {};
  const personas = await Persona.find({ ...deTenant, $or: [{ _id: { $in: pedidos } }, { origenIds: { $in: pedidos } }] }).lean();
  const pedido = new Set(pedidos.map(String));
  for (const p of personas) {
    for (const id of [p._id, ...(p.origenIds ?? [])]) if (pedido.has(String(id)) && !resultado.has(String(id))) resultado.set(String(id), fichaDesdePersona(p, id as Types.ObjectId));
  }
  const faltan = pedidos.filter((id) => !resultado.has(String(id)));
  if (faltan.length) {
    const fichas: any[] = await User.find({ ...deTenant, _id: { $in: faltan } }).select("-password").lean();
    for (const f of fichas) resultado.set(String(f._id), { ...f, metadata: f.metadata ?? {}, personaId: null, desde: "users" });
  }
  return resultado;
}

export async function fichaDePersona(id: unknown, opciones: { tenantId?: unknown } = {}): Promise<FichaDePersona | null> {
  return (await fichasDePersonas([id], opciones)).get(String(id)) ?? null;
}

/**
 * Las personas de un tenant, con la forma de su ficha. Para búsquedas por CUIT, legajo o correo. Las
 * fichas sin identidad válida no están en `personas` y no aparecen: quedaron fuera por decisión.
 */
export async function fichasDelTenant(tenantId: unknown, filtro: { conCuit?: boolean; cuits?: string[]; legajo?: number; email?: string } = {}): Promise<FichaDePersona[]> {
  const consulta: Record<string, unknown> = { tenantId: new Types.ObjectId(String(tenantId)) };
  if (filtro.conCuit) consulta.cuit = { $type: "string" };
  if (filtro.cuits) consulta.cuit = { $in: [...new Set(filtro.cuits.map((c) => String(c).replace(/\D/g, "")))] };
  if (filtro.legajo != null) consulta.legajoFrame = filtro.legajo;
  if (filtro.email) consulta.emailContacto = new RegExp(`^${filtro.email.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
  const personas = await Persona.find(consulta).lean();
  return personas.map((p) => fichaDesdePersona(p, p._id as Types.ObjectId));
}

/**
 * Los datos para nombrar a una lista que mezcla personas y cuentas (por ejemplo, quien pidió unas
 * vacaciones y quien las aprobó): la persona si el ID tiene, si no la cuenta.
 */
export async function personasOCuentas(ids: unknown[]): Promise<Map<string, { _id: unknown; firstName?: string; lastName?: string; email?: string; metadata?: Record<string, any> }>> {
  const { datosDeCuentas } = await import("./cuentas.js");
  const [personas, cuentas] = await Promise.all([fichasDePersonas(ids), datosDeCuentas(ids)]);
  const resultado = new Map<string, any>();
  for (const id of new Set(ids.map(String))) {
    const p = personas.get(id);
    const c = cuentas.get(id);
    // Una cuenta sin persona (sistema, clientes) puede tener todavía ficha: se prefiere la cuenta.
    const dato = p && p.desde === "personas" ? p : c ?? p;
    if (dato) resultado.set(id, dato);
  }
  return resultado;
}
