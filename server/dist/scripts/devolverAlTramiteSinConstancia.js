import "dotenv/config";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { connectDB, disconnectDB } from "../config/db.js";
import { Tenant } from "../models/Tenant.js";
import { devolverLasSinConstancia } from "../services/arca/vueltaAlTramite.js";
import { contextoDeScript } from "../utils/contextoAuditoria.js";
/**
 * LAS ALTAS QUE ARCA NO MUESTRA, DE VUELTA A TRÁMITE IMPOSITIVO (09/12/2026).
 *
 * Desde hoy, cuando una constancia va a revisión porque ARCA no mostró la relación, el alta pasa a fallida
 * y el contrato vuelve a Trámite impositivo solo (`services/arca/vueltaAlTramite.ts`). Este script hace lo
 * mismo con las que ya estaban en revisión por esa causa antes de la regla (Jorge García, jornada del 15/11).
 *
 * Todos los tenants. Idempotente. DRY por defecto; con `--commit` escribe.
 *
 *   npm run arca:devolver-sin-constancia:dry
 *   npm run arca:devolver-sin-constancia
 */
async function main() {
    const COMMIT = process.argv.includes("--commit");
    contextoDeScript("devolverAlTramiteSinConstancia", { motivo: "altas sin constancia en ARCA vuelven al trámite" });
    await connectDB();
    mongoose.set("debug", false);
    console.log(`\n${COMMIT ? "APLICANDO CAMBIOS (--commit)" : "DRY RUN: no escribe nada (agregá --commit para aplicar)"}`);
    const tenants = await Tenant.find().select("_id name slug").lean();
    let total = 0;
    for (const t of tenants) {
        const r = await devolverLasSinConstancia(t._id, { dry: !COMMIT });
        if (!r.length)
            continue;
        console.log(`\n[${t.slug || t.name}]`);
        for (const x of r)
            console.log(`  ${x.ok ? "·" : "✗"} ${x.nombre} (${x.clave}): ${x.motivo}`);
        total += r.filter((x) => x.ok).length;
    }
    console.log(COMMIT ? `\n${total} alta(s) devueltas a Trámite impositivo.` : total ? `\nDRY RUN: ${total} alta(s) por devolver. Corré con --commit para aplicar.` : "\nNada que hacer.");
    await disconnectDB();
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    main().catch(async (e) => {
        console.error(e);
        await disconnectDB().catch(() => { });
        process.exit(1);
    });
}
