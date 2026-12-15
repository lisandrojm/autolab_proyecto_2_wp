import { MovimientoCompensatorio } from "../../models/MovimientoCompensatorio.js";
import { ConfigCompensatorios } from "../../models/ConfigCompensatorios.js";
import { Role } from "../../models/Role.js";
import { User } from "../../models/User.js";
import { Project } from "../../models/Project.js";
import { diasEntre, lotesConRestante, lotesParaVencer } from "../../compartido/compensatorios/reglas.js";
import { hoyArgentina } from "../../utils/contratoVigencia.js";
import { notificar, responsablesDeProyectos } from "../novedadesNotificaciones.js";
import { aBase, movimientosDe, oid } from "./banco.js";
/**
 * BANCO DE COMPENSATORIOS (15/12/2026): la tarea diaria.
 *   1. VENCE lo que pasó su fecha: un movimiento EXPIRATION por el restante de cada lote y el lote a EXPIRED.
 *   2. AVISA a la persona y al coordinador del proyecto cuando a un lote le quedan 60 / 30 días (configurable),
 *      una vez por umbral (`alertas` del lote).
 *   3. El día 1 de cada mes, RESUMEN al admin con los totales por proyecto.
 */
export const NOVEDAD_COMPENSATORIO_POR_VENCER = "compensatorio_por_vencer";
export const NOVEDAD_COMPENSATORIO_RESUMEN = "compensatorio_resumen_mensual";
const dm = (iso) => iso.split("-").reverse().join("/");
export async function vencerLotes(tenantId, hoy) {
    const usuarios = await MovimientoCompensatorio.distinct("userId", { tenantId, estado: "AVAILABLE", cantidad: { $gt: 0 }, vencimiento: { $lt: hoy } });
    let vencidos = 0;
    for (const userId of usuarios) {
        const base = (await movimientosDe(tenantId, userId)).map(aBase);
        for (const l of lotesParaVencer(base, hoy)) {
            await MovimientoCompensatorio.updateOne({ tenantId, claveOrigen: `venc:${l._id}` }, { $setOnInsert: { tenantId, userId, tipo: "EXPIRATION", cantidad: -l.restante, fechaOrigen: l.vencimiento, vencimiento: null, estado: "AVAILABLE", movimientoOrigenId: oid(l._id), asignaciones: [{ movimientoId: oid(l._id), cantidad: l.restante }], sinCubrir: 0, comentario: `Venció el ${dm(l.vencimiento)}` } }, { upsert: true });
            await MovimientoCompensatorio.updateOne({ _id: oid(l._id) }, { $set: { estado: "EXPIRED" } });
            vencidos++;
        }
    }
    return vencidos;
}
export async function avisarPorVencer(tenantId, hoy, umbrales) {
    const orden = [...new Set(umbrales.filter((n) => n > 0))].sort((a, b) => b - a);
    if (!orden.length)
        return 0;
    const hasta = new Date(`${hoy}T00:00:00Z`);
    hasta.setUTCDate(hasta.getUTCDate() + orden[0]);
    const candidatos = await MovimientoCompensatorio.find({ tenantId, estado: "AVAILABLE", cantidad: { $gt: 0 }, vencimiento: { $gte: hoy, $lte: hasta.toISOString().slice(0, 10) } })
        .select("userId projectId vencimiento alertas")
        .lean();
    const porPersona = new Map();
    for (const m of candidatos)
        porPersona.set(String(m.userId), [...(porPersona.get(String(m.userId)) ?? []), m]);
    let avisos = 0;
    for (const [userId, lotesDeLaPersona] of porPersona) {
        const restantes = new Map(lotesConRestante((await movimientosDe(tenantId, userId)).map(aBase)).map((l) => [l._id, l.restante]));
        // El umbral más chico alcanzado y no avisado, por lote; se agrupa por umbral para mandar un solo aviso.
        const porUmbral = new Map();
        for (const m of lotesDeLaPersona) {
            const restante = restantes.get(String(m._id)) ?? 0;
            if (restante <= 0)
                continue;
            const faltan = diasEntre(hoy, m.vencimiento);
            const alcanzado = [...orden].reverse().find((u) => faltan <= u && !(m.alertas || []).includes(u));
            if (alcanzado == null)
                continue;
            const g = porUmbral.get(alcanzado) ?? { dias: 0, vencimiento: m.vencimiento, ids: [], proyectos: new Set() };
            g.dias += restante;
            if (m.vencimiento < g.vencimiento)
                g.vencimiento = m.vencimiento;
            g.ids.push(m._id);
            if (m.projectId)
                g.proyectos.add(String(m.projectId));
            porUmbral.set(alcanzado, g);
        }
        for (const [umbral, g] of porUmbral) {
            const persona = await User.findById(userId).select("firstName lastName").lean();
            const coordinadores = await responsablesDeProyectos(tenantId, [...g.proyectos]);
            const texto = `${g.dias} día(s) de compensatorio vencen el ${dm(g.vencimiento)} (faltan ${diasEntre(hoy, g.vencimiento)} días).`;
            await notificar({ tenantId, destinatarios: [userId], type: NOVEDAD_COMPENSATORIO_POR_VENCER, title: "Compensatorios por vencer", message: `Tenés ${texto} Pedilos antes de esa fecha.`, linkUrl: "/compensatorios", refId: userId });
            await notificar({ tenantId, destinatarios: coordinadores, type: NOVEDAD_COMPENSATORIO_POR_VENCER, title: "Compensatorios por vencer", message: `${[persona?.firstName, persona?.lastName].filter(Boolean).join(" ")}: ${texto}`, linkUrl: "/compensatorios", refId: userId, excepto: userId });
            // Al avisar el umbral más chico también se dan por avisados los más grandes (no llega uno de 60 después del de 30).
            await MovimientoCompensatorio.updateMany({ _id: { $in: g.ids } }, { $addToSet: { alertas: { $each: orden.filter((u) => u >= umbral) } } });
            avisos++;
        }
    }
    return avisos;
}
/** Totales por proyecto: saldo disponible y lo que vence en los próximos 60 días. */
export async function totalesPorProyecto(tenantId, hoy) {
    const usuarios = await MovimientoCompensatorio.distinct("userId", { tenantId, cantidad: { $gt: 0 }, estado: { $in: ["AVAILABLE", "USED"] } });
    const tot = new Map();
    for (const u of usuarios) {
        const movs = await movimientosDe(tenantId, u);
        const proyectoDe = new Map(movs.map((m) => [String(m._id), m.projectId ? String(m.projectId) : ""]));
        for (const l of lotesConRestante(movs.map(aBase))) {
            if (l.estado !== "AVAILABLE" || l.restante <= 0 || (l.vencimiento && l.vencimiento < hoy))
                continue;
            const k = proyectoDe.get(l._id) ?? "";
            const t = tot.get(k) ?? { saldo: 0, porVencer: 0, personas: new Set() };
            t.saldo += l.restante;
            if (l.vencimiento && diasEntre(hoy, l.vencimiento) <= 60)
                t.porVencer += l.restante;
            t.personas.add(String(u));
            tot.set(k, t);
        }
    }
    const nombres = new Map((await Project.find({ _id: { $in: [...tot.keys()].filter(Boolean).map(oid) } }).select("name").lean()).map((p) => [String(p._id), p.name]));
    return [...tot.entries()].map(([k, t]) => ({ projectId: k || null, proyecto: k ? (nombres.get(k) ?? "(proyecto)") : "Sin proyecto", saldo: Math.round(t.saldo * 10) / 10, porVencer: Math.round(t.porVencer * 10) / 10, personas: t.personas.size })).sort((a, b) => b.saldo - a.saldo);
}
async function resumenMensual(tenantId, hoy) {
    const mes = hoy.slice(0, 7);
    const config = await ConfigCompensatorios.getOrCreateDefault(tenantId);
    if (config.ultimoResumenMensual === mes)
        return false;
    // Se reserva el mes antes de mandar: dos ticks no mandan dos resúmenes.
    const r = await ConfigCompensatorios.updateOne({ tenantId, ultimoResumenMensual: { $ne: mes } }, { $set: { ultimoResumenMensual: mes } });
    if (!r.modifiedCount)
        return false;
    const filas = await totalesPorProyecto(tenantId, hoy);
    if (!filas.length)
        return false;
    const roles = await Role.find({ tenantId, name: { $in: [/^admin$/i, /^superadmin$/i] } }).select("_id").lean();
    const admins = roles.length ? await User.find({ tenantId, roles: { $in: roles.map((x) => x._id) } }).select("_id").lean() : [];
    const total = filas.reduce((s, f) => s + f.saldo, 0);
    const porVencer = filas.reduce((s, f) => s + f.porVencer, 0);
    const detalle = filas.slice(0, 8).map((f) => `${f.proyecto}: ${f.saldo} (${f.porVencer} por vencer)`).join(" · ");
    await notificar({ tenantId, destinatarios: admins.map((a) => String(a._id)), type: NOVEDAD_COMPENSATORIO_RESUMEN, title: `Compensatorios: resumen de ${mes.split("-").reverse().join("/")}`, message: `${Math.round(total * 10) / 10} días en el banco, ${Math.round(porVencer * 10) / 10} vencen en 60 días. ${detalle}`, linkUrl: "/compensatorios" });
    return true;
}
export async function tareaDiaria(tenantId, hoy = hoyArgentina()) {
    const config = await ConfigCompensatorios.getOrCreateDefault(tenantId);
    const vencidos = await vencerLotes(tenantId, hoy);
    const avisos = await avisarPorVencer(tenantId, hoy, config.alertasVencimientoDias);
    const resumen = hoy.slice(8, 10) === "01" ? await resumenMensual(tenantId, hoy) : false;
    return { vencidos, avisos, resumen };
}
// ─── el reloj ─────────────────────────────────────────────────────────────
const CADA_MS = 30 * 60_000;
let ultimoDia = "";
let enCurso = false;
async function tick() {
    if (enCurso)
        return;
    const hoy = hoyArgentina();
    if (ultimoDia === hoy)
        return;
    enCurso = true;
    try {
        const tenants = (await MovimientoCompensatorio.distinct("tenantId"));
        for (const t of tenants) {
            const r = await tareaDiaria(t, hoy);
            if (r.vencidos || r.avisos || r.resumen)
                console.log(`[compensatorios] ${hoy} tenant ${t}: ${r.vencidos} vencidos, ${r.avisos} avisos${r.resumen ? ", resumen mensual" : ""}`);
        }
        ultimoDia = hoy;
    }
    catch (e) {
        console.error("[compensatorios] falló la tarea diaria:", e?.message || e);
    }
    finally {
        enCurso = false;
    }
}
export function initCompensatoriosScheduler() {
    setTimeout(() => void tick(), 180_000);
    setInterval(() => void tick(), CADA_MS);
    console.log("[compensatorios] programado: vencimientos, avisos a 60/30 días y resumen mensual (cada 30 min, corre una vez por día)");
}
