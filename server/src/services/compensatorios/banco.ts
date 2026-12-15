import { Types } from "mongoose";
import { MovimientoCompensatorio } from "../../models/MovimientoCompensatorio.js";
import { ConfigCompensatorios } from "../../models/ConfigCompensatorios.js";
import { resumenDe, type MovimientoBase } from "../../compartido/compensatorios/reglas.js";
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

export async function resumenDePersona(tenantId: Types.ObjectId | string, userId: Types.ObjectId | string, hoy: string = hoyArgentina()) {
  const [movs, config] = await Promise.all([movimientosDe(tenantId, userId), ConfigCompensatorios.getOrCreateDefault(tenantId)]);
  return { resumen: resumenDe(movs.map(aBase), hoy, config.alertasVencimientoDias), movimientos: movs };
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
