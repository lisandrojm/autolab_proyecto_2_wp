/**
 * ═══════════════════════════════════════════════════════════════════════
 * SINCRONIZAR ÍNDICES — el schema es la única fuente de verdad
 * ═══════════════════════════════════════════════════════════════════════
 *
 *   npm run indices                    # simulación: muestra qué falta y qué sobra. NO escribe.
 *   npm run indices -- --crear         # crea los índices declarados que faltan
 *   npm run indices -- --crear --borrar   # además borra los que no están declarados en ningún schema
 *
 * Usa `MONGO_URI` y `MONGO_DB_NAME` del entorno (los scripts de npm cargan `.env.production`:
 * para otra base, pasar las variables a mano).
 *
 * Reemplaza a `indicesFaltantes.ts` e `indicesCampaniaVacaciones.ts`. Esos índices ahora están
 * declarados en los modelos, así que la decisión sigue siendo la misma de antes —crear un índice es
 * algo que uno decide mirando, no algo que pasa solo— pero ya no hay dos lugares donde mirar.
 *
 * Antes de crear un índice ÚNICO cuenta los duplicados que tendría: si hay, no lo intenta y los
 * muestra. Mongo fallaría igual, pero así el reporte dice cuáles son.
 *
 * `--borrar` usa `diffIndexes().toDrop`: los índices de la base que ningún schema declara. Revisar la
 * simulación antes: un índice creado a mano que no se llevó a su schema aparece ahí.
 */
import mongoose from "mongoose";
import { readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

/** Modelos que no se cargan: registran el mismo nombre que otro vigente, o no se usan. */
const EXCLUIDOS = new Set(["DemoCredential.ts"]);

interface IndiceDeclarado {
  key: Record<string, any>;
  options: Record<string, any>;
}

async function cargarModelos(): Promise<void> {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "models");
  for (const archivo of readdirSync(dir).sort()) {
    if (!archivo.endsWith(".ts") || archivo.endsWith(".d.ts") || EXCLUIDOS.has(archivo)) continue;
    await import(pathToFileURL(path.join(dir, archivo)).href);
  }
}

/** Cuántos grupos repetidos tendría un índice único (respetando su filtro parcial). */
async function duplicados(model: mongoose.Model<any>, idx: IndiceDeclarado) {
  const grupo: Record<string, string> = {};
  for (const campo of Object.keys(idx.key)) grupo[campo.replace(/\./g, "_")] = `$${campo}`;
  const match = idx.options.partialFilterExpression ?? (idx.options.sparse ? { [Object.keys(idx.key)[0]]: { $exists: true } } : {});
  const filas = await model.collection
    .aggregate([{ $match: match }, { $group: { _id: grupo, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }, { $sort: { n: -1 } }, { $limit: 5 }])
    .toArray();
  return filas;
}

const describir = (idx: IndiceDeclarado) => {
  const opciones = Object.entries(idx.options)
    .filter(([k]) => !["background", "name"].includes(k))
    .map(([k, v]) => `${k}:${JSON.stringify(v)}`)
    .join(" ");
  return `${JSON.stringify(idx.key)}${opciones ? "  " + opciones : ""}`;
};

async function main(): Promise<void> {
  const crear = process.argv.includes("--crear");
  const borrar = process.argv.includes("--borrar");
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error("Falta MONGO_URI en el entorno.");

  await mongoose.connect(uri, { dbName: process.env.MONGO_DB_NAME, autoIndex: false, autoCreate: false });
  await cargarModelos();
  const db = mongoose.connection.db!;
  const colecciones = await db.listCollections({}, { nameOnly: false }).toArray();
  const existentes = new Set(colecciones.map((c) => c.name));
  // Las vistas no tienen índices propios (`fichas_lectura`, que lee el modelo `User` desde el corte de D8).
  const vistas = new Set(colecciones.filter((c) => c.type === "view").map((c) => c.name));
  console.log(`\nBase: ${db.databaseName}   ${crear ? "(CREA" + (borrar ? " y BORRA)" : ")") : "(simulación: no se escribe nada)"}\n`);

  let faltan = 0;
  let sobran = 0;
  let bloqueados = 0;
  for (const nombre of Object.keys(mongoose.models).sort()) {
    const model = mongoose.models[nombre];
    const coleccion = model.collection.collectionName;
    if (vistas.has(coleccion)) continue;
    if (!existentes.has(coleccion)) {
      const n = model.schema.indexes().length;
      if (n) console.log(`·  ${coleccion} (${nombre}): la colección no existe; sus ${n} índices se crean con ella.`);
      continue;
    }
    // `indexOptionsToCreate` hace que devuelva [clave, opciones] y no solo la clave.
    const diff = (await model.diffIndexes({ indexOptionsToCreate: true } as any)) as { toCreate: [Record<string, any>, Record<string, any>][]; toDrop: string[] };
    const toCreate: IndiceDeclarado[] = diff.toCreate.map(([key, options]) => ({ key, options: options ?? {} }));
    const { toDrop } = diff;
    if (!toCreate.length && !toDrop.length) continue;
    console.log(`── ${coleccion} (${nombre})`);

    /*
      REEMPLAZOS: un índice que cambia de opciones (p. ej. pasa a ser único) con la MISMA clave. Mongo no
      admite dos índices con la misma clave, así que el viejo se borra antes de crear el nuevo, y por eso
      un reemplazo solo se aplica con --borrar.
    */
    const enBase = await model.collection.indexes();
    const claveDe = (nombreIndice: string) => JSON.stringify(enBase.find((i) => i.name === nombreIndice)?.key);
    const reemplazoDe = (idx: IndiceDeclarado) => toDrop.find((n) => claveDe(n) === JSON.stringify(idx.key));

    for (const idx of toCreate) {
      faltan++;
      const viejo = reemplazoDe(idx);
      const dup = idx.options.unique ? await duplicados(model, idx) : [];
      if (dup.length) {
        bloqueados++;
        console.log(`   ✗ falta ${describir(idx)}\n       NO SE PUEDE CREAR: hay duplicados, p. ej. ${dup.map((d) => `${JSON.stringify(d._id)}×${d.n}`).join(", ")}`);
        continue;
      }
      console.log(`   + falta ${describir(idx)}${viejo ? `   (reemplaza a ${viejo})` : ""}`);
      if (crear && viejo && !borrar) {
        console.log(`     · no se aplica: reemplaza a ${viejo} y eso necesita --borrar`);
        continue;
      }
      if (crear) {
        try {
          if (viejo) {
            await model.collection.dropIndex(viejo);
            console.log(`     ✓ borrado ${viejo}`);
          }
          await model.collection.createIndex(idx.key, idx.options);
          console.log(`     ✓ creado`);
        } catch (e: any) {
          console.log(`     ✗ ${e?.message || e}`);
        }
      }
    }
    for (const nombreIndice of toDrop) {
      if (toCreate.some((idx) => reemplazoDe(idx) === nombreIndice)) continue; // se informó (y se aplicó) como reemplazo
      sobran++;
      console.log(`   - sobra ${nombreIndice}`);
      if (crear && borrar) {
        try {
          await model.collection.dropIndex(nombreIndice);
          console.log(`     ✓ borrado`);
        } catch (e: any) {
          console.log(`     ✗ ${e?.message || e}`);
        }
      }
    }
  }

  console.log(`\nFaltan ${faltan} (${bloqueados} bloqueados por duplicados) · sobran ${sobran}.`);
  if (!crear) console.log("Nada se escribió. --crear crea los que faltan; --crear --borrar además borra los que sobran.\n");
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
