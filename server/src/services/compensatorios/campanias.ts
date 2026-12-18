import { Types } from "mongoose";
import { CampaniaCompensatorio } from "../../models/CampaniaCompensatorio.js";
import { ConfigCompensatorios } from "../../models/ConfigCompensatorios.js";
import { MovimientoCompensatorio } from "../../models/MovimientoCompensatorio.js";
import { User } from "../../models/User.js";
import { esLote, lotesConRestante, saldoDe, sePisan, vencimientoConCampanias, vencimientoDe, type PlazoDeCampania } from "../../compartido/compensatorios/reglas.js";
import { hoyArgentina } from "../../utils/contratoVigencia.js";
import { notificar } from "../novedadesNotificaciones.js";
import { aBase, ErrorCompensatorio, oid } from "./banco.js";

/**
 * CAMPAÑAS DE COMPENSATORIOS (17/12/2026). Ver `models/CampaniaCompensatorio.ts`.
 *
 * El vencimiento de un lote se GUARDA en el lote (la tarea diaria y los avisos lo leen de ahí), así que todo lo
 * que cambia una campaña lanzada (lanzarla, moverle fechas, eliminarla) recalcula el `vencimiento` de los lotes de su
 * período con `vencimientoConCampanias`, y los lotes nuevos nacen con `resolverVencimiento`. Lo ya vencido
 * (`EXPIRED`) o anulado no se toca: una campaña no revive días perdidos.
 */
export const NOVEDAD_COMPENSATORIO_CAMPANIA = "compensatorio_campania";

const dm = (iso: string) => iso.split("-").reverse().join("/");
const redondear = (n: number) => Math.round(n * 10) / 10;
const ESTADOS_QUE_SE_MUEVEN = ["AVAILABLE", "USED", "PENDING_VALIDATION"];

async function lanzadas(tenantId: Types.ObjectId | string): Promise<PlazoDeCampania[]> {
  const cs: any[] = await CampaniaCompensatorio.find({ tenantId: oid(tenantId), estado: "lanzada" }).select("desde hasta fechaLimite").lean();
  return cs.map((c) => ({ desde: c.desde, hasta: c.hasta, fechaLimite: c.fechaLimite }));
}

/** El vencimiento de lo que se genera hoy, con las campañas lanzadas del tenant. Se arma una vez por proceso. */
export async function resolverVencimiento(tenantId: Types.ObjectId | string): Promise<(fechaOrigen: string) => string> {
  const [config, campanias] = await Promise.all([ConfigCompensatorios.getOrCreateDefault(tenantId), lanzadas(tenantId)]);
  return (fechaOrigen: string) => vencimientoConCampanias(fechaOrigen, config.vencimiento, campanias);
}

/** Recalcula el vencimiento de los lotes ganados en los períodos dados. Devuelve cuántos cambiaron. */
async function recalcularLotes(tenantId: Types.ObjectId, periodos: { desde: string; hasta: string }[]): Promise<number> {
  const resolver = await resolverVencimiento(tenantId);
  const lotes: any[] = await MovimientoCompensatorio.find({
    tenantId,
    cantidad: { $gt: 0 },
    estado: { $in: ESTADOS_QUE_SE_MUEVEN },
    $or: periodos.map((p) => ({ fechaOrigen: { $gte: p.desde, $lte: p.hasta } })),
  })
    .select("tipo cantidad fechaOrigen vencimiento")
    .lean();
  const porVencimiento = new Map<string, Types.ObjectId[]>();
  for (const l of lotes) {
    if (!esLote(l)) continue;
    const nuevo = resolver(l.fechaOrigen);
    if (nuevo === l.vencimiento) continue;
    porVencimiento.set(nuevo, [...(porVencimiento.get(nuevo) ?? []), l._id]);
  }
  let cambiados = 0;
  // Con otro vencimiento, los avisos de 60/30 días vuelven a correr desde cero.
  for (const [vencimiento, ids] of porVencimiento) cambiados += (await MovimientoCompensatorio.updateMany({ _id: { $in: ids } }, { $set: { vencimiento }, $unset: { alertas: 1 } })).modifiedCount;
  return cambiados;
}

const estadoVisible = (c: { estado: string; fechaLimite: string }, hoy: string) => (c.estado === "lanzada" && c.fechaLimite < hoy ? "cerrada" : c.estado);

export interface DatosCampania {
  nombre: string;
  desde: string;
  hasta: string;
  fechaLimite: string;
}

function validarFechas(d: DatosCampania) {
  if (!d.nombre?.trim()) throw new ErrorCompensatorio("Poné un nombre.");
  if (d.desde > d.hasta) throw new ErrorCompensatorio("El período empieza después de terminar.");
  if (d.fechaLimite < d.hasta) throw new ErrorCompensatorio("La fecha límite no puede ser anterior al fin del período: lo ganado ese último tramo nacería vencido.");
}

async function validarLanzable(tenantId: Types.ObjectId, d: DatosCampania, excepto: string | null, hoy: string) {
  if (d.fechaLimite < hoy) throw new ErrorCompensatorio("La fecha límite ya pasó.");
  const otras: any[] = await CampaniaCompensatorio.find({ tenantId, estado: "lanzada", ...(excepto ? { _id: { $ne: oid(excepto) } } : {}) }).lean();
  const pisada = otras.find((o) => sePisan(o, d));
  if (pisada) throw new ErrorCompensatorio(`El período se pisa con la campaña «${pisada.nombre}» (${dm(pisada.desde)} al ${dm(pisada.hasta)}).`, 409);
}

/*
  LA CAMPAÑA ANUAL POR CONFIGURACIÓN (18/12/2026, pedido del usuario: «el vencimiento 31/03/2027 en realidad es una
  campaña de Compensatorios; tendría que haber un global y una campaña»). Sin campaña propia, lo ganado en el año Y
  vence el día/mes de la configuración del año Y+1: eso se muestra como la campaña «Compensatorios Y», que no se
  guarda (id `anual-Y`) ni se edita. Los días de ese año que cubre una campaña lanzada son de esa campaña, no de la
  anual. Los saldos negativos (deudas) no son de ninguna campaña: viven en el global y no se resetean.
*/
const PREFIJO_ANUAL = "anual-";
function noEsAnual(id: string) {
  if (id.startsWith(PREFIJO_ANUAL)) throw new ErrorCompensatorio("La campaña anual sale de la configuración (vencimiento): no se edita, lanza ni elimina. Para cambiar la fecha de ese período, creá una campaña que lo cubra.", 409);
  if (!Types.ObjectId.isValid(id)) throw new ErrorCompensatorio("No existe la campaña.", 404);
}

async function campaniaAnual(tenantId: Types.ObjectId, anio: number, hoy: string) {
  const config = await ConfigCompensatorios.getOrCreateDefault(tenantId);
  const fechaLimite = vencimientoDe(`${anio}-06-30`, config.vencimiento);
  return { _id: `${PREFIJO_ANUAL}${anio}`, nombre: `Compensatorios ${anio}`, desde: `${anio}-01-01`, hasta: `${anio}-12-31`, fechaLimite, estado: fechaLimite < hoy ? "cerrada" : "lanzada", porConfiguracion: true };
}

/** Los lotes válidos del período de la campaña (en la anual, sin los que cubre una campaña lanzada). */
async function lotesDeLaCampania(tenantId: Types.ObjectId, c: { _id: any; desde: string; hasta: string; porConfiguracion?: boolean }, campos: string) {
  const lotes: any[] = await MovimientoCompensatorio.find({ tenantId, cantidad: { $gt: 0 }, estado: { $ne: "CANCELLED" }, fechaOrigen: { $gte: c.desde, $lte: c.hasta } })
    .select(`${campos} tipo cantidad fechaOrigen`)
    .lean();
  const cubiertos = c.porConfiguracion ? (await lanzadas(tenantId)).filter((x) => sePisan(x, c)) : [];
  return lotes.filter((l) => esLote(l) && !cubiertos.some((x) => x.desde <= l.fechaOrigen && l.fechaOrigen <= x.hasta));
}

async function campaniaPorId(tenantId: Types.ObjectId, id: string, hoy: string): Promise<any> {
  if (id.startsWith(PREFIJO_ANUAL)) {
    const anio = Number(id.slice(PREFIJO_ANUAL.length));
    if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) throw new ErrorCompensatorio("No existe la campaña.", 404);
    return campaniaAnual(tenantId, anio, hoy);
  }
  if (!Types.ObjectId.isValid(id)) throw new ErrorCompensatorio("No existe la campaña.", 404);
  const c: any = await CampaniaCompensatorio.findOne({ _id: oid(id), tenantId }).lean();
  if (!c) throw new ErrorCompensatorio("No existe la campaña.", 404);
  return { ...c, estado: estadoVisible(c, hoy) };
}

/** Por persona: lo ganado en el período, lo tomado, lo vencido y lo que le queda; y su saldo global. */
export async function detalleDeCampania(tenantId: Types.ObjectId, id: string, hoy: string = hoyArgentina()) {
  const c = await campaniaPorId(tenantId, id, hoy);
  const delPeriodo = await lotesDeLaCampania(tenantId, c, "userId");
  const idsDelPeriodo = new Set(delPeriodo.map((l) => String(l._id)));
  const personas = [...new Set(delPeriodo.map((m) => String(m.userId)))];
  if (!personas.length) return { campania: c, filas: [] };
  const [movs, usuarios] = await Promise.all([
    MovimientoCompensatorio.find({ tenantId, userId: { $in: personas.map(oid) } }).sort({ fechaOrigen: 1, createdAt: 1 }).lean() as Promise<any[]>,
    User.find({ _id: { $in: personas.map(oid) } }).select("firstName lastName email").lean() as Promise<any[]>,
  ]);
  const porPersona = new Map<string, any[]>();
  for (const m of movs) porPersona.set(String(m.userId), [...(porPersona.get(String(m.userId)) ?? []), m]);
  const nombre = new Map(usuarios.map((u) => [String(u._id), [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email || "(sin nombre)"]));
  const filas = personas.map((userId) => {
    const deLaPersona = porPersona.get(userId) ?? [];
    const lotes = lotesConRestante(deLaPersona.map(aBase)).filter((l) => idsDelPeriodo.has(l._id));
    const ids = new Set(lotes.map((l) => l._id));
    const vencidos = deLaPersona.filter((m) => m.tipo === "EXPIRATION" && m.estado !== "CANCELLED" && m.movimientoOrigenId && ids.has(String(m.movimientoOrigenId))).reduce((s, m) => s - m.cantidad, 0);
    const ganados = lotes.reduce((s, l) => s + l.cantidad, 0);
    const disponibles = lotes.filter((l) => l.estado !== "EXPIRED" && (!l.vencimiento || l.vencimiento >= hoy)).reduce((s, l) => s + l.restante, 0);
    const vencimientos = [...new Set(lotes.filter((l) => l.restante > 0 && l.vencimiento).map((l) => l.vencimiento!))].sort();
    return {
      userId,
      persona: nombre.get(userId) ?? "(sin nombre)",
      ganados: redondear(ganados),
      tomados: redondear(Math.max(0, ganados - disponibles - vencidos)),
      vencidos: redondear(vencidos),
      disponibles: redondear(disponibles),
      vence: vencimientos[0] ?? null,
      saldoGlobal: saldoDe(deLaPersona.map(aBase), hoy),
    };
  });
  filas.sort((a, b) => a.persona.localeCompare(b.persona, "es"));
  return { campania: c, filas };
}

export async function listarCampanias(tenantId: Types.ObjectId, hoy: string = hoyArgentina()) {
  const cs: any[] = await CampaniaCompensatorio.find({ tenantId }).sort({ desde: -1 }).populate("creadoPor", "firstName lastName").populate("lanzadaPor", "firstName lastName").lean();
  // Las anuales: el año en curso y cada año con algo ganado.
  const fechas: string[] = await MovimientoCompensatorio.distinct("fechaOrigen", { tenantId, cantidad: { $gt: 0 }, estado: { $ne: "CANCELLED" } });
  const anios = [...new Set([Number(hoy.slice(0, 4)), ...fechas.map((f) => Number(f.slice(0, 4)))])].sort((a, b) => b - a);
  const anuales = await Promise.all(anios.map((a) => campaniaAnual(tenantId, a, hoy)));
  const todas = [...cs.map((c) => ({ ...c, estado: estadoVisible(c, hoy) })), ...anuales].sort((a: any, b: any) => (a.desde === b.desde ? (a.porConfiguracion ? 1 : -1) : a.desde < b.desde ? 1 : -1));
  return Promise.all(
    todas.map(async (c: any) => {
      const validos = await lotesDeLaCampania(tenantId, c, "userId");
      return { ...c, ganados: redondear(validos.reduce((s, l) => s + l.cantidad, 0)), personas: new Set(validos.map((l) => String(l.userId))).size };
    }),
  );
}

export async function crearCampania(tenantId: Types.ObjectId, d: DatosCampania, quien: string) {
  validarFechas(d);
  return CampaniaCompensatorio.create({ tenantId, nombre: d.nombre.trim(), desde: d.desde, hasta: d.hasta, fechaLimite: d.fechaLimite, estado: "borrador", creadoPor: oid(quien) });
}

export async function actualizarCampania(tenantId: Types.ObjectId, id: string, d: DatosCampania, hoy: string = hoyArgentina()) {
  noEsAnual(id);
  const c: any = await CampaniaCompensatorio.findOne({ _id: oid(id), tenantId }).lean();
  if (!c) throw new ErrorCompensatorio("No existe la campaña.", 404);
  if (estadoVisible(c, hoy) === "cerrada") throw new ErrorCompensatorio("La campaña ya cerró: no se edita.", 409);
  validarFechas(d);
  if (c.estado === "lanzada") await validarLanzable(tenantId, d, id, hoy);
  await CampaniaCompensatorio.updateOne({ _id: c._id }, { $set: { nombre: d.nombre.trim(), desde: d.desde, hasta: d.hasta, fechaLimite: d.fechaLimite } });
  const lotesMovidos = c.estado === "lanzada" ? await recalcularLotes(tenantId, [c, d]) : 0;
  return { lotesMovidos };
}

export async function lanzarCampania(tenantId: Types.ObjectId, id: string, quien: string, hoy: string = hoyArgentina()) {
  noEsAnual(id);
  const c: any = await CampaniaCompensatorio.findOne({ _id: oid(id), tenantId }).lean();
  if (!c) throw new ErrorCompensatorio("No existe la campaña.", 404);
  if (c.estado === "lanzada") throw new ErrorCompensatorio("La campaña ya está lanzada.", 409);
  validarFechas(c);
  await validarLanzable(tenantId, c, id, hoy);
  const r = await CampaniaCompensatorio.updateOne({ _id: c._id, estado: "borrador" }, { $set: { estado: "lanzada", lanzadaEl: new Date(), lanzadaPor: oid(quien) } });
  if (!r.modifiedCount) throw new ErrorCompensatorio("La campaña ya está lanzada.", 409);
  const lotesMovidos = await recalcularLotes(tenantId, [c]);
  // Aviso a cada persona con días del período para tomar.
  const { filas } = await detalleDeCampania(tenantId, id, hoy);
  let avisadas = 0;
  for (const f of filas) {
    if (f.disponibles <= 0) continue;
    await notificar({
      tenantId,
      destinatarios: [f.userId],
      type: NOVEDAD_COMPENSATORIO_CAMPANIA,
      title: `Compensatorios: ${c.nombre}`,
      message: `Tenés ${f.disponibles} día(s) de compensatorio ganados entre el ${dm(c.desde)} y el ${dm(c.hasta)}. Pedilos para tomarlos hasta el ${dm(c.fechaLimite)}: lo que no tomes para esa fecha se pierde.`,
      linkUrl: "/compensatorios",
      refId: id,
    });
    avisadas++;
  }
  return { lotesMovidos, avisadas };
}

export async function eliminarCampania(tenantId: Types.ObjectId, id: string, hoy: string = hoyArgentina()) {
  noEsAnual(id);
  const c: any = await CampaniaCompensatorio.findOne({ _id: oid(id), tenantId }).lean();
  if (!c) throw new ErrorCompensatorio("No existe la campaña.", 404);
  if (estadoVisible(c, hoy) === "cerrada") throw new ErrorCompensatorio("La campaña ya cerró: lo que venció con ella no vuelve. No se elimina.", 409);
  await CampaniaCompensatorio.deleteOne({ _id: c._id });
  // Sin la campaña, los lotes del período vuelven a vencer según la configuración (31/03).
  const lotesMovidos = c.estado === "lanzada" ? await recalcularLotes(tenantId, [c]) : 0;
  return { lotesMovidos };
}
