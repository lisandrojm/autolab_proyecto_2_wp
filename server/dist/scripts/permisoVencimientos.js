/**
 * VENCIMIENTOS CON PERMISO PROPIO (03/12/2026). Hasta hoy la tarjeta Vencimientos de la app iba con Contratación
 * (`mobile_users:view`); ahora pide `mobile_vencimientos:view`. Para que nadie la pierda, se le da a cada rol que
 * tiene Contratación. Corre una vez: después se maneja en Roles o en Permisos («Lo ve»).
 *
 *   ./node_modules/.bin/dotenv -e .env.production -- ./node_modules/.bin/tsx src/scripts/permisoVencimientos.ts            # dry-run
 *   ... --commit
 *   En el VPS: NODE_ENV=production node dist/scripts/permisoVencimientos.js [--commit]
 *
 * Respaldo con los roles tocados en migraciones-respaldo/permiso-vencimientos-<fecha>.json.
 */
import mongoose from "mongoose";
import fs from "node:fs";
import path from "node:path";
import { env } from "../config/env.js";
import { MOBILE_USERS, MOBILE_VENCIMIENTOS } from "../utils/permisosMobile.js";
async function main() {
    await mongoose.connect(env.MONGO_URI, { dbName: env.MONGO_DB_NAME });
    const commit = process.argv.includes("--commit");
    console.log(commit ? "MODO COMMIT: escribe.\n" : "DRY-RUN: no escribe nada (con --commit escribe).\n");
    const roles = mongoose.connection.db.collection("roles");
    const aTocar = await roles.find({ permissions: MOBILE_USERS, $nor: [{ permissions: MOBILE_VENCIMIENTOS }] }).project({ name: 1, tenantId: 1 }).toArray();
    for (const r of aTocar)
        console.log(`  + ${r.name} (tenant ${r.tenantId})`);
    console.log(`${aTocar.length} rol(es) con Contratación sin Vencimientos.`);
    if (!commit || aTocar.length === 0)
        return;
    const carpeta = path.resolve(process.cwd(), "migraciones-respaldo");
    fs.mkdirSync(carpeta, { recursive: true });
    const archivo = path.join(carpeta, `permiso-vencimientos-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
    fs.writeFileSync(archivo, JSON.stringify({ permiso: MOBILE_VENCIMIENTOS, roles: aTocar.map((r) => ({ _id: String(r._id), name: r.name, tenantId: String(r.tenantId) })) }, null, 1));
    const res = await roles.updateMany({ _id: { $in: aTocar.map((r) => r._id) } }, { $addToSet: { permissions: MOBILE_VENCIMIENTOS } });
    console.log(`✔ ${res.modifiedCount} rol(es) actualizados. Respaldo: ${archivo}`);
}
main()
    .catch((e) => {
    console.error(`✖ ${e?.message || e}`);
    process.exitCode = 1;
})
    .finally(() => mongoose.disconnect());
