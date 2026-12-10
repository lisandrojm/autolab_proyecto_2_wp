import mongoose from "mongoose";
import { User } from "../models/User.js";
import { sincronizarPersonaDesdeFicha } from "../services/personas.js";

/*
  RECONCILIA `personas` CON LAS FICHAS DE `users` (transición D8).

  La aplicación mantiene las personas al día en cada escritura (ver `services/personas.ts`). Esto
  recorre todas las fichas y aplica la misma regla, para lo que haya quedado atrás: un script que
  escribió `users` directo o un error registrado en el momento. Simula por defecto.

    MONGO_URI=… MONGO_DB_NAME=… npx tsx src/scripts/sincronizarPersonas.ts [--aplicar] [--detalles]
*/

const { MONGO_URI, MONGO_DB_NAME } = process.env;
const args = process.argv.slice(2);
if (!MONGO_URI || !MONGO_DB_NAME || MONGO_DB_NAME === "weprodu_production_integration" || args.some((a) => !["--aplicar", "--detalles"].includes(a))) {
  console.error("Uso: MONGO_URI=… MONGO_DB_NAME=… npx tsx src/scripts/sincronizarPersonas.ts [--aplicar] [--detalles]");
  process.exit(1);
}
const aplicar = args.includes("--aplicar");

await mongoose.connect(MONGO_URI, { dbName: MONGO_DB_NAME, autoIndex: false, autoCreate: false });
try {
  const ids = await User.collection.distinct("_id");
  const conteo: Record<string, number> = {};
  const camposCambiados: Record<string, number> = {};
  const casos: unknown[] = [];
  for (const id of ids) {
    const r = await sincronizarPersonaDesdeFicha(id, { simular: !aplicar });
    const clave = r.motivo ? `${r.resultado}:${r.motivo}` : r.resultado;
    conteo[clave] = (conteo[clave] ?? 0) + 1;
    for (const c of r.cambios ?? []) camposCambiados[c] = (camposCambiados[c] ?? 0) + 1;
    if (r.resultado !== "sin_cambios" && r.resultado !== "omitida") casos.push(r);
  }
  console.log(JSON.stringify({ base: MONGO_DB_NAME, modo: aplicar ? "aplicación" : "simulación", fichas: ids.length, conteo, camposCambiados, ...(args.includes("--detalles") ? { casos } : {}) }, null, 2));
} finally {
  await mongoose.disconnect();
}
