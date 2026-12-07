/**
 * PRUEBAS POR VENCER CON PERMISO PROPIO (06/12/2026). Hasta hoy la tarjeta de la app la decidía sólo el server (módulo
 * prendido y algo para mostrar —por ser supervisor o coordinador de un proyecto—, o ser Admin); ahora además pide
 * `mobile_pruebas:view`. Para que nadie la pierda, se le da a cada rol que hoy la puede ver: los que pueden ser
 * Coordinador del Proyecto o supervisar áreas y turnos (`project_supervisor:eligible`, `project_coordinator:eligible`)
 * y los roles Admin / SuperAdmin (la app lee los permisos crudos: sin él, al Admin no le aparecería). Corre una vez:
 * después se maneja en Roles o en Permisos.
 *
 *   ./node_modules/.bin/dotenv -e .env.production -- ./node_modules/.bin/tsx src/scripts/permisoPruebas.ts            # dry-run
 *   ... --commit
 *   En el VPS: NODE_ENV=production node dist/scripts/permisoPruebas.js [--commit]
 *
 * Respaldo con los roles tocados en migraciones-respaldo/permiso-pruebas-<fecha>.json.
 */
import mongoose from "mongoose";
import fs from "node:fs";
import path from "node:path";
import { env } from "../config/env.js";
import { MOBILE_PRUEBAS, PROJECT_COORDINATOR, PROJECT_SUPERVISOR } from "../utils/permisosMobile.js";
async function main() {
    await mongoose.connect(env.MONGO_URI, { dbName: env.MONGO_DB_NAME });
    const commit = process.argv.includes("--commit");
    console.log(commit ? "MODO COMMIT: escribe.\n" : "DRY-RUN: no escribe nada (con --commit escribe).\n");
    const roles = mongoose.connection.db.collection("roles");
    const aTocar = await roles
        .find({
        $and: [{ $or: [{ permissions: { $in: [PROJECT_SUPERVISOR, PROJECT_COORDINATOR] } }, { name: { $regex: /^(admin|superadmin)$/i } }] }, { $nor: [{ permissions: MOBILE_PRUEBAS }] }],
    })
        .project({ name: 1, tenantId: 1 })
        .toArray();
    for (const r of aTocar)
        console.log(`  + ${r.name} (tenant ${r.tenantId})`);
    console.log(`${aTocar.length} rol(es) que hoy ven Pruebas por vencer, sin el permiso.`);
    if (!commit || aTocar.length === 0)
        return;
    const carpeta = path.resolve(process.cwd(), "migraciones-respaldo");
    fs.mkdirSync(carpeta, { recursive: true });
    const archivo = path.join(carpeta, `permiso-pruebas-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
    fs.writeFileSync(archivo, JSON.stringify({ permiso: MOBILE_PRUEBAS, roles: aTocar.map((r) => ({ _id: String(r._id), name: r.name, tenantId: String(r.tenantId) })) }, null, 1));
    const res = await roles.updateMany({ _id: { $in: aTocar.map((r) => r._id) } }, { $addToSet: { permissions: MOBILE_PRUEBAS } });
    console.log(`✔ ${res.modifiedCount} rol(es) actualizados. Respaldo: ${archivo}`);
}
main()
    .catch((e) => {
    console.error(`✖ ${e?.message || e}`);
    process.exitCode = 1;
})
    .finally(() => mongoose.disconnect());
