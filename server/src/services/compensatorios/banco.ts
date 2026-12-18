import { Types } from "mongoose";
import { MovimientoCompensatorio } from "../../models/MovimientoCompensatorio.js";
import { ConfigCompensatorios } from "../../models/ConfigCompensatorios.js";
import { SolicitudCompensatorio } from "../../models/SolicitudCompensatorio.js";
import { lotesConRestante, resumenDe, type MovimientoBase } from "../../compartido/compensatorios/reglas.js";
import { hoyArgentina } from "../../utils/contratoVigencia.js";
import { cadenaDeAprobacion } from "../vacaciones/cadenaDeAprobacion.js";

/**
 * BANCO DE COMPENSATORIOS (15/12/2026): lectura del ledger. El saldo se calcula siempre desde los movimientos
 * (`compartido/compensatorios/reglas.ts`); acá sólo se traen y se arma el resumen.
 */
export const PERMISO_ADMIN_COMPENSATORIOS = "admin_compensatorios:view";
export const PERMISO_CONFIG_COMPENSATORIOS = "config_compensatorios:view";

export class ErrorCompensatorio extends Error {
  constructor(
    message: string,
    public status = 400,
    public codigo?: string,
  ) {
    super(message);
  }
}

export const oid = (v: unknown) => new Types.ObjectId(String(v));

/** Los movimientos como los quieren las reglas (ids en string). */
export function aBase(m: any): MovimientoBase {
  return {
    _id: String(m._id),
    tipo: m.tipo,
    cantidad: m.cantidad,
    estado: m.estado,
    fechaOrigen: m.fechaOrigen,
    vencimiento: m.vencimiento ?? null,
    asignaciones: (m.asignaciones || []).map((a: any) => ({ movimientoId: String(a.movimientoId), cantidad: a.cantidad })),
    sinCubrir: m.sinCubrir ?? 0,
    movimientoOrigenId: m.movimientoOrigenId ? String(m.movimientoOrigenId) : null,
  };
}

export async function movimientosDe(tenantId: Types.ObjectId | string, userId: Types.ObjectId | string): Promise<any[]> {
  return MovimientoCompensatorio.find({ tenantId: oid(tenantId), userId: oid(userId) }).sort({ fechaOrigen: 1, createdAt: 1 }).lean();
}

/** Los días pedidos que esperan aprobación, por persona: están reservados, todavía no descontados (18/12/2026). */
export async function pendientesPorPersona(tenantId: Types.ObjectId | string, userIds: unknown[]): Promise<Map<string, number>> {
  const filas: any[] = await SolicitudCompensatorio.aggregate([{ $match: { tenantId: oid(tenantId), userId: { $in: userIds.map(oid) }, estado: "pending" } }, { $group: { _id: "$userId", dias: { $sum: "$cantidadDias" } } }]);
  return new Map(filas.map((f) => [String(f._id), Number(f.dias) || 0]));
}

export async function resumenDePersona(tenantId: Types.ObjectId | string, userId: Types.ObjectId | string, hoy: string = hoyArgentina()) {
  const { MovimientoCompensatorio: M } = await import("../../models/MovimientoCompensatorio.js");
  const [movs, config, pendientes, detalle] = await Promise.all([
    movimientosDe(tenantId, userId),
    ConfigCompensatorios.getOrCreateDefault(tenantId),
    pendientesPorPersona(tenantId, [userId]),
    M.find({ tenantId: oid(tenantId), userId: oid(userId) })
      .sort({ fechaOrigen: -1, createdAt: -1 })
      .populate("novedadId", "reportNumber date")
      .populate("projectId", "name")
      .populate("solicitudId", "numero")
      .populate("validadoPor", "firstName lastName")
      .populate("creadoPor", "firstName lastName")
      .lean(),
  ]);
  const restante = new Map(lotesConRestante(movs.map(aBase)).map((l) => [l._id, l.restante]));
  const movimientos = (detalle as any[]).map((m) => ({ ...m, restante: restante.get(String(m._id)) ?? null }));
  const resumen = resumenDe(movs.map(aBase), hoy, config.alertasVencimientoDias);
  const pedidos = pendientes.get(String(userId)) ?? 0;
  // `pendientes`: pedidos sin aprobar. `disponibles`: lo que todavía se puede pedir.
  return { resumen, pendientes: pedidos, disponibles: resumen.saldo - pedidos, movimientos, config: { alertasVencimientoDias: config.alertasVencimientoDias, avisoMinimoDias: config.avisoMinimoDias, maximoContinuoDias: config.maximoContinuoDias, cancelacionHastaDiasAntes: config.cancelacionHastaDiasAntes } };
}

/**
 * ¿Puede `quien` ver el banco de `userId`? La propia persona, el admin del módulo, o quien está en su cadena de
 * aprobación (su supervisor de área/turno o el coordinador del proyecto).
 */
export async function puedeVerPersona(tenantId: Types.ObjectId | string, quien: string, userId: string, esAdmin: boolean): Promise<boolean> {
  if (esAdmin || String(quien) === String(userId)) return true;
  const cadena = await cadenaDeAprobacion(tenantId, userId);
  return cadena.proyectos.some((p) => [...(p.supervisores || []), ...(p.coordinadores || [])].some((u) => String(u) === String(quien)));
}

/**
 * LA TABLA DEL BANCO: una fila por persona con movimientos, con su resumen. El admin ve a todos; supervisores y
 * coordinadores, a la gente de los proyectos que tienen a cargo (o de la que validan algo).
 */
export async function tablaDelBanco(tenantId: Types.ObjectId, quien: string, esAdmin: boolean, hoy: string = hoyArgentina()) {
  const { MovimientoCompensatorio: M } = await import("../../models/MovimientoCompensatorio.js");
  const { User } = await import("../../models/User.js");
  const { Project } = await import("../../models/Project.js");
  const { Client } = await import("../../models/Client.js");
  const filtro: any = { tenantId };
  if (!esAdmin) {
    const yo: any = await User.findById(quien).select("metadata.id").lean();
    const idFrame = Number(yo?.metadata?.id);
    const mios: any[] = await Project.find({ tenantId, $or: [{ "coordinatorAssignments.userId": oid(quien) }, ...(Number.isFinite(idFrame) && idFrame > 0 ? [{ "metadata.responsableId": idFrame }] : [])] }).select("_id").lean();
    const personas = await M.distinct("userId", { tenantId, $or: [{ projectId: { $in: mios.map((p) => p._id) } }, { validadores: oid(quien) }] });
    if (!personas.length) return { filas: [], proyectos: [], clientes: [] };
    filtro.userId = { $in: personas };
  }
  const movs: any[] = await M.find(filtro).select("userId tipo cantidad estado fechaOrigen vencimiento asignaciones sinCubrir movimientoOrigenId projectId").lean();
  const porPersona = new Map<string, any[]>();
  for (const m of movs) porPersona.set(String(m.userId), [...(porPersona.get(String(m.userId)) ?? []), m]);
  const config = await ConfigCompensatorios.getOrCreateDefault(tenantId);
  const pendientes = await pendientesPorPersona(tenantId, [...porPersona.keys()]);
  const usuarios: any[] = await User.find({ _id: { $in: [...porPersona.keys()].map(oid) } }).select("firstName lastName email documento cuit metadata.cuit metadata.documento projectIds").lean();
  const idsProyecto = new Set<string>();
  for (const u of usuarios) for (const p of u.projectIds || []) idsProyecto.add(String(p));
  for (const m of movs) if (m.projectId) idsProyecto.add(String(m.projectId));
  const proyectos: any[] = await Project.find({ _id: { $in: [...idsProyecto].map(oid) } }).select("name clientId").lean();
  const clientes: any[] = await Client.find({ _id: { $in: [...new Set(proyectos.map((p) => String(p.clientId || "")).filter(Boolean))].map(oid) } }).select("name").lean();
  const filas = usuarios.map((u) => {
    const deLaPersona = porPersona.get(String(u._id)) ?? [];
    const ids = new Set<string>([...(u.projectIds || []).map(String), ...deLaPersona.filter((m) => m.projectId).map((m) => String(m.projectId))]);
    return {
      userId: String(u._id),
      persona: [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email,
      cuil: u.cuit || u.metadata?.cuit || "",
      proyectoIds: [...ids].filter((id) => proyectos.some((p) => String(p._id) === id)),
      pendientes: pendientes.get(String(u._id)) ?? 0,
      resumen: resumenDe(deLaPersona.map(aBase), hoy, config.alertasVencimientoDias),
    };
  });
  filas.sort((a, b) => a.persona.localeCompare(b.persona, "es"));
  return { filas, proyectos: proyectos.map((p) => ({ _id: String(p._id), name: p.name, clientId: p.clientId ? String(p.clientId) : null })), clientes: clientes.map((c) => ({ _id: String(c._id), name: c.name })) };
}
