import { Types } from "mongoose";
import { MovimientoCompensatorio } from "../../models/MovimientoCompensatorio.js";
import { ConfigCompensatorios } from "../../models/ConfigCompensatorios.js";
import { ParteNovedades } from "../../models/ParteNovedades.js";
import { vencimientoDe } from "../../compartido/compensatorios/reglas.js";
import { ErrorCompensatorio, oid } from "./banco.js";
import { anularMovimiento, registrarSalida, saldarDeudas } from "./ledger.js";
import { sincronizarNovedad, type AccionNovedad } from "./desdeNovedades.js";

/**
 * BANCO DE COMPENSATORIOS (15/12/2026): la bandeja de validación, las altas manuales y el reproceso de partes.
 * Lo generado por un parte lo valida quien lo cargó (el supervisor de esa gente) o el coordinador del proyecto
 * (`validadores`); el admin del módulo, todo.
 */

const nombre = (u: any) => (u ? [u.firstName, u.lastName].filter(Boolean).join(" ").trim() || u.fullName || u.name || u.email || "" : "");

export async function bandejaDeValidacion(tenantId: Types.ObjectId, quien: string, esAdmin: boolean): Promise<any[]> {
  const filtro: any = { tenantId, estado: "PENDING_VALIDATION" };
  if (!esAdmin) filtro.validadores = oid(quien);
  const movs: any[] = await MovimientoCompensatorio.find(filtro)
    .sort({ fechaOrigen: -1 })
    .limit(2000)
    .populate("userId", "firstName lastName fullName name email")
    .populate("projectId", "name")
    .populate("novedadId", "reportNumber date userId")
    .lean();
  return movs.map((m) => ({
    _id: String(m._id),
    userId: String(m.userId?._id ?? m.userId),
    persona: nombre(m.userId),
    proyecto: m.projectId?.name ?? "",
    projectId: m.projectId?._id ? String(m.projectId._id) : null,
    novedadId: m.novedadId?._id ? String(m.novedadId._id) : null,
    novedad: m.novedadId?.reportNumber ?? null,
    fechaOrigen: m.fechaOrigen,
    tipo: m.tipo,
    cantidad: m.cantidad,
    vencimiento: m.vencimiento,
    feriado: m.feriado ?? null,
    aRevisar: m.aRevisar ?? null,
  }));
}

/**
 * Lo que movió un parte en el banco (generados y descuentos, sin los anulados), para el detalle de la novedad
 * en el escritorio. Lo ve el admin del módulo, quien cargó el parte o quien valida lo que generó.
 */
export async function deLaNovedad(tenantId: Types.ObjectId, novedadId: string, quien: string, esAdmin: boolean): Promise<any[]> {
  if (!Types.ObjectId.isValid(novedadId)) return [];
  const movs: any[] = await MovimientoCompensatorio.find({ tenantId, novedadId: oid(novedadId), estado: { $ne: "CANCELLED" } })
    .sort({ fechaOrigen: 1 })
    .populate("userId", "firstName lastName fullName name email")
    .lean();
  if (!movs.length) return [];
  if (!esAdmin) {
    const esValidador = movs.some((m) => (m.validadores || []).some((v: any) => String(v) === String(quien)));
    const parte: any = esValidador ? null : await ParteNovedades.findOne({ _id: oid(novedadId), tenantId }, { userId: 1 }).lean();
    if (!esValidador && String(parte?.userId ?? "") !== String(quien)) return [];
  }
  return movs.map((m) => ({
    _id: String(m._id),
    userId: String(m.userId?._id ?? m.userId),
    persona: nombre(m.userId),
    tipo: m.tipo,
    cantidad: m.cantidad,
    estado: m.estado,
    fechaOrigen: m.fechaOrigen,
    vencimiento: m.vencimiento ?? null,
    feriado: m.feriado ?? null,
    puedoValidar: m.estado === "PENDING_VALIDATION" && (esAdmin || (m.validadores || []).some((v: any) => String(v) === String(quien))),
  }));
}

export async function contarPorValidar(tenantId: Types.ObjectId, quien: string, esAdmin: boolean): Promise<number> {
  const filtro: any = { tenantId, estado: "PENDING_VALIDATION" };
  if (!esAdmin) filtro.validadores = oid(quien);
  return MovimientoCompensatorio.countDocuments(filtro);
}

export async function validarEnLote(tenantId: Types.ObjectId, ids: string[], accion: "confirmar" | "rechazar", quien: string, esAdmin: boolean, motivo?: string) {
  if (accion === "rechazar" && !String(motivo ?? "").trim()) throw new ErrorCompensatorio("Para rechazar hace falta el motivo.");
  const movs: any[] = await MovimientoCompensatorio.find({ tenantId, _id: { $in: ids.filter((i) => Types.ObjectId.isValid(i)).map(oid) } }).lean();
  let hechos = 0;
  const saltados: string[] = [];
  const personas = new Set<string>();
  for (const m of movs) {
    if (m.estado !== "PENDING_VALIDATION") {
      saltados.push(`${m.fechaOrigen}: ya no está por validar`);
      continue;
    }
    if (!esAdmin && !(m.validadores || []).some((v: any) => String(v) === String(quien))) {
      saltados.push(`${m.fechaOrigen}: no te toca validarlo`);
      continue;
    }
    if (accion === "confirmar") await MovimientoCompensatorio.updateOne({ _id: m._id, estado: "PENDING_VALIDATION" }, { $set: { estado: "AVAILABLE", validadoPor: oid(quien), validadoEn: new Date() } });
    else await anularMovimiento(m, `Rechazado al validar: ${String(motivo).trim()}`, quien);
    personas.add(String(m.userId));
    hechos++;
  }
  // Lo validado puede cubrir compensatorios que se tomaron sin saldo.
  if (accion === "confirmar") for (const p of personas) await saldarDeudas(tenantId, p);
  return { hechos, saltados };
}

export interface AltaManual {
  userId: string;
  cantidad: number;
  fecha: string;
  comentario: string;
  projectId?: string | null;
}

/** Alta manual (+ suma un lote ya validado; − descuenta FIFO). Comentario obligatorio: el ledger es la auditoría. */
export async function altaManual(tenantId: Types.ObjectId, a: AltaManual, quien: string) {
  if (!String(a.comentario ?? "").trim()) throw new ErrorCompensatorio("El comentario es obligatorio.");
  if (!a.cantidad || Math.round(a.cantidad * 2) !== a.cantidad * 2) throw new ErrorCompensatorio("La cantidad va en días o medios días, distinta de 0.");
  if (a.cantidad < 0) return registrarSalida({ tenantId, userId: a.userId, tipo: "MANUAL_ADJUSTMENT", dias: -a.cantidad, fecha: a.fecha, projectId: a.projectId, creadoPor: quien, comentario: a.comentario.trim() });
  const config = await ConfigCompensatorios.getOrCreateDefault(tenantId);
  const mov = await MovimientoCompensatorio.create({
    tenantId,
    userId: oid(a.userId),
    tipo: "MANUAL_ADJUSTMENT",
    cantidad: a.cantidad,
    fechaOrigen: a.fecha,
    vencimiento: vencimientoDe(a.fecha, config.vencimiento),
    estado: "AVAILABLE",
    projectId: a.projectId && Types.ObjectId.isValid(a.projectId) ? oid(a.projectId) : null,
    validadoPor: oid(quien),
    validadoEn: new Date(),
    comentario: a.comentario.trim(),
    creadoPor: oid(quien),
  });
  await saldarDeudas(tenantId, a.userId);
  return mov.toObject();
}

/** Vuelve a pasar los partes de un período por el banco (feriados cargados después, partes viejos). En seco por defecto. */
export async function reprocesarPartes(tenantId: Types.ObjectId, desde: string, hasta: string, opciones: { enSeco: boolean; actorId: string }) {
  const partes: any[] = await ParteNovedades.find({ tenantId, date: { $gte: desde, $lte: hasta } }).select("_id").lean();
  const acciones: (AccionNovedad & { novedadId: string })[] = [];
  const PARALELO = 6; // Atlas: varias consultas en paralelo rinden más que una grande (ver memoria).
  for (let i = 0; i < partes.length; i += PARALELO) {
    const lote = partes.slice(i, i + PARALELO);
    const res = await Promise.all(lote.map((p) => sincronizarNovedad(tenantId, p._id, { enSeco: opciones.enSeco, actorId: opciones.actorId }).then((a) => a.map((x) => ({ ...x, novedadId: String(p._id) })))));
    for (const r of res) acciones.push(...r);
  }
  const porAccion: Record<string, number> = {};
  for (const a of acciones) porAccion[a.accion] = (porAccion[a.accion] ?? 0) + 1;
  return { partes: partes.length, porAccion, acciones: acciones.slice(0, 500), enSeco: opciones.enSeco };
}
