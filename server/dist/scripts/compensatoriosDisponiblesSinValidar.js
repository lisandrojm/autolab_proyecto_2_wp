/**
 * COMPENSATORIOS «POR VALIDAR» → DISPONIBLES (17/12/2026, decisión del usuario).
 *
 *   NODE_ENV=production node dist/scripts/compensatoriosDisponiblesSinValidar.js            (sólo lectura)
 *   APLICAR=1 NODE_ENV=production node dist/scripts/compensatoriosDisponiblesSinValidar.js  (escribe)
 *
 * Desde el 17/12 el día a favor que nace de un parte (feriado o franco trabajado) nace disponible: si el parte
 * lo marca presente, ya suma. Los que quedaron «por validar» de antes pasan a disponibles, y con eso se cubren
 * los compensatorios que alguien se tomó sin saldo (`saldarDeudas`). No toca los rechazados (anulados).
 */
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { MovimientoCompensatorio } from "../models/MovimientoCompensatorio.js";
import { saldarDeudas } from "../services/compensatorios/ledger.js";
const APLICAR = process.env.APLICAR === "1";
async function main() {
    await mongoose.connect(env.MONGO_URI, { dbName: env.MONGO_DB_NAME });
    const pendientes = await MovimientoCompensatorio.find({ estado: "PENDING_VALIDATION", novedadId: { $ne: null } }).select("tenantId userId fechaOrigen tipo cantidad").lean();
    console.log(`Por validar que nacieron de un parte: ${pendientes.length}`);
    const porTipo = new Map();
    for (const m of pendientes)
        porTipo.set(m.tipo, (porTipo.get(m.tipo) || 0) + 1);
    for (const [t, n] of porTipo)
        console.log(`  ${t}: ${n}`);
    const personas = new Map();
    for (const m of pendientes)
        personas.set(`${m.tenantId}:${m.userId}`, { tenantId: m.tenantId, userId: m.userId });
    console.log(`Personas: ${personas.size}`);
    if (!APLICAR) {
        console.log("\nNada escrito. Para aplicar: APLICAR=1");
        await mongoose.disconnect();
        return;
    }
    const r = await MovimientoCompensatorio.updateMany({ _id: { $in: pendientes.map((m) => m._id) }, estado: "PENDING_VALIDATION" }, { $set: { estado: "AVAILABLE", validadoEn: new Date() } });
    console.log(`Pasaron a disponibles: ${r.modifiedCount}`);
    for (const p of personas.values())
        await saldarDeudas(p.tenantId, p.userId);
    console.log("Deudas saldadas con lo nuevo disponible.");
    await mongoose.disconnect();
}
main().catch(async (e) => {
    console.error(e);
    await mongoose.disconnect();
    process.exit(1);
});
