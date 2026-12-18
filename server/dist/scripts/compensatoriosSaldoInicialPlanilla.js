/**
 * FERIADOS CONTADOS DOS VECES: PLANILLA + PARTES (18/12/2026, decisión del usuario).
 *
 *   NODE_ENV=production node dist/scripts/compensatoriosSaldoInicialPlanilla.js            (sólo lectura)
 *   APLICAR=1 NODE_ENV=production node dist/scripts/compensatoriosSaldoInicialPlanilla.js  (escribe)
 *
 * La planilla de LN+ al 17/12/2026 ya contaba los feriados hasta el 08/12 (23/11, 07/12 y 08/12). A quien tiene un
 * movimiento traído de esa planilla se le marca `cubreFeriadosHasta` y se le anulan los feriados que los partes
 * sumaron de nuevo hasta ese día. Los partes posteriores y los francos no se tocan. Se puede correr dos veces.
 *
 * YA IGUALADOS: el 18/12 a la mañana los saldos se igualaron a mano a la planilla. Los feriados que una persona había
 * validado ANTES ya sumaban en ese momento, así que el ajuste los descontó: al anularlos se devuelve ese día con un
 * ajuste, o el saldo quedaría uno por debajo de la planilla. Los «por validar» no sumaban y no llevan nada.
 *
 *   HASTA=AAAA-MM-DD   último feriado que contaba la planilla (por defecto 2026-12-08)
 */
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { MovimientoCompensatorio } from "../models/MovimientoCompensatorio.js";
import { User } from "../models/User.js";
// `resumenDePersona` completa con estos: sin importarlos, mongoose no los conoce.
import "../models/Request.js";
import "../models/Project.js";
import "../models/SolicitudCompensatorio.js";
import { resumenDePersona } from "../services/compensatorios/banco.js";
import { absorberFeriadosDelSaldoInicial } from "../services/compensatorios/saldoInicial.js";
const APLICAR = process.env.APLICAR === "1";
const HASTA = process.env.HASTA || "2026-12-08";
/** Cuándo se empezó a igualar los saldos a la planilla (primer ajuste: 18/12/2026 09:56:57 UTC). */
const IGUALADOS_EL = new Date("2026-12-18T09:56:00Z");
const PLANILLA = /planilla compensatorios LN al 17\/12\/2026/i;
async function main() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(HASTA))
        throw new Error("HASTA va como AAAA-MM-DD");
    await mongoose.connect(env.MONGO_URI, { dbName: env.MONGO_DB_NAME });
    const deLaPlanilla = await MovimientoCompensatorio.find({ comentario: PLANILLA, estado: { $ne: "CANCELLED" } }).select("tenantId userId").lean();
    const personas = [...new Map(deLaPlanilla.map((m) => [`${m.tenantId}:${m.userId}`, m])).values()];
    const usuarios = await User.find({ _id: { $in: personas.map((p) => p.userId) } }).select("firstName lastName").lean();
    const nombre = new Map(usuarios.map((u) => [String(u._id), [u.firstName, u.lastName].filter(Boolean).join(" ")]));
    console.log(`Personas con saldo de la planilla: ${personas.length} · feriados contados hasta el ${HASTA}\n`);
    // Primero la marca: si un parte se edita mientras corre, ya no vuelve a generar el feriado.
    if (APLICAR)
        await MovimientoCompensatorio.updateMany({ _id: { $in: deLaPlanilla.map((m) => m._id) } }, { $set: { cubreFeriadosHasta: HASTA } });
    let afectadas = 0;
    let dias = 0;
    for (const p of personas.sort((a, b) => (nombre.get(String(a.userId)) || "").localeCompare(nombre.get(String(b.userId)) || ""))) {
        const antes = (await resumenDePersona(p.tenantId, p.userId)).resumen.saldo;
        const yaIgualados = (await absorberFeriadosDelSaldoInicial(p.tenantId, p.userId, HASTA, { enSeco: true, motivo: "" })).filter((l) => l.validadoPor && l.validadoEn && new Date(l.validadoEn) < IGUALADOS_EL && l.estado !== "PENDING_VALIDATION");
        const devuelto = yaIgualados.reduce((t, l) => t + l.cantidad, 0);
        // Antes de anular, para que lo ya tomado tenga de dónde salir. `claveOrigen` evita repetirlo.
        if (APLICAR)
            for (const l of yaIgualados)
                await MovimientoCompensatorio.updateOne({ tenantId: p.tenantId, claveOrigen: `saldoinicial:${l._id}` }, {
                    $setOnInsert: {
                        tenantId: p.tenantId,
                        userId: p.userId,
                        tipo: "MANUAL_ADJUSTMENT",
                        cantidad: l.cantidad,
                        fechaOrigen: "2026-12-17",
                        vencimiento: l.vencimiento,
                        estado: "AVAILABLE",
                        projectId: l.projectId ?? null,
                        validadoEn: new Date(),
                        comentario: `Ajuste: el feriado del ${l.fechaOrigen.split("-").reverse().join("/")} ya estaba descontado al igualar el saldo con la planilla`,
                    },
                }, { upsert: true });
        const lotes = await absorberFeriadosDelSaldoInicial(p.tenantId, p.userId, HASTA, { enSeco: !APLICAR, motivo: "Ese feriado ya está en el saldo inicial de la planilla" });
        if (!lotes.length)
            continue;
        const suma = lotes.reduce((t, l) => t + l.cantidad, 0);
        const despues = APLICAR ? (await resumenDePersona(p.tenantId, p.userId)).resumen.saldo : antes - suma + devuelto;
        afectadas++;
        dias += suma - devuelto;
        console.log(`  ${(nombre.get(String(p.userId)) || String(p.userId)).padEnd(38)} ${String(antes).padStart(4)} → ${String(despues).padStart(4)}   (${lotes.map((l) => l.fechaOrigen.slice(5).split("-").reverse().join("/")).join(", ")})${devuelto ? ` · devuelve ${devuelto} ya igualado` : ""}`);
    }
    console.log(`\n${afectadas} persona(s), ${dias} día(s) ${APLICAR ? "de más corregidos" : "de más"}.`);
    if (!APLICAR)
        console.log("Nada escrito. Para aplicar: APLICAR=1");
    await mongoose.disconnect();
}
main().catch(async (e) => {
    console.error(e);
    await mongoose.disconnect();
    process.exit(1);
});
