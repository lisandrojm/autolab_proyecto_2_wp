import mongoose, { Types } from "mongoose";
import { Tenant } from "../models/Tenant.js";
import { Holiday } from "../models/Holiday.js";
import { FERIADOS_ARGENTINA } from "../compartido/feriadosArgentina.js";
/**
 * PRECARGA DE FERIADOS 2026/2027 + 12 DE AGOSTO (15/12/2026, Banco de Compensatorios).
 *
 * Agrega a Configuración › Feriados de cada tenant las fechas de `compartido/feriadosArgentina.ts` que todavía no
 * tiene. Lo ya cargado NO se toca: si la fecha existe con otro nombre o tipo, sólo se informa (lo corrige una persona
 * desde la pantalla). La fecha se guarda como medianoche de Argentina, igual que el alta desde la pantalla.
 *
 * Uso (desde server/):
 *   npm run feriados:precargar:dry                         → en seco, todos los tenants
 *   TENANT_SLUG=demo-tenant npm run feriados:precargar:dry → en seco, un tenant
 *   npm run feriados:precargar                             → escribe
 */
const APLICAR = process.argv.includes("--aplicar");
const iso = (d) => new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 10); // día en Argentina
async function main() {
    const uri = process.env.MONGO_URI;
    const dbName = process.env.MONGO_DB_NAME;
    if (!uri || !dbName)
        throw new Error("Faltan MONGO_URI / MONGO_DB_NAME (usar dotenv -e .env.production)");
    await mongoose.connect(uri, { dbName });
    const slug = process.env.TENANT_SLUG?.trim();
    const tenants = await Tenant.find(slug ? { slug } : {}).select("_id slug name").lean();
    if (!tenants.length)
        throw new Error(slug ? `No existe el tenant ${slug}.` : "No hay tenants.");
    console.log(`${APLICAR ? "" : "[EN SECO] "}Base: ${dbName} · ${tenants.length} tenant(s) · ${FERIADOS_ARGENTINA.length} fechas en la lista`);
    const desde = new Date(`${FERIADOS_ARGENTINA[0].fecha}T00:00:00Z`);
    const hasta = new Date(`${FERIADOS_ARGENTINA[FERIADOS_ARGENTINA.length - 1].fecha}T23:59:59Z`);
    for (const t of tenants) {
        const tid = new Types.ObjectId(String(t._id));
        const ya = await Holiday.find({ tenantId: tid, date: { $gte: new Date(desde.getTime() - 86400_000), $lte: new Date(hasta.getTime() + 86400_000) } }).lean();
        const porDia = new Map(ya.map((h) => [iso(new Date(h.date)), h]));
        const faltan = FERIADOS_ARGENTINA.filter((f) => !porDia.has(f.fecha));
        const distintos = FERIADOS_ARGENTINA.filter((f) => porDia.has(f.fecha) && (porDia.get(f.fecha).type !== f.tipo));
        console.log(`\n${t.slug}: ${ya.length} ya cargados en el período · ${faltan.length} por agregar · ${distintos.length} con otro tipo`);
        for (const f of faltan)
            console.log(`  + ${f.fecha} ${f.tipo.padEnd(14)} ${f.nombre}`);
        for (const f of distintos) {
            const h = porDia.get(f.fecha);
            console.log(`  ≠ ${f.fecha} cargado como «${h.type}» (${h.name}); la lista dice «${f.tipo}». No se toca.`);
        }
        if (!APLICAR || !faltan.length)
            continue;
        const r = await Holiday.insertMany(faltan.map((f) => ({ tenantId: tid, date: new Date(`${f.fecha}T03:00:00Z`), name: f.nombre, type: f.tipo, description: "Precarga 15/12/2026 (Banco de Compensatorios)" })), { ordered: false });
        console.log(`  → agregados ${r.length}`);
    }
    if (!APLICAR)
        console.log("\nEn seco: no se escribió nada. Para escribir: npm run feriados:precargar");
    await mongoose.disconnect();
}
main().catch(async (e) => {
    console.error(e);
    await mongoose.disconnect().catch(() => { });
    process.exit(1);
});
