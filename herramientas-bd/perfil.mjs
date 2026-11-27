// Relevamiento SOLO LECTURA de una base Mongo: colecciones, tamaños, índices, validadores,
// y por cada colección la frecuencia y los tipos de cada campo (hasta 2 niveles + arrays).
// Uso: MONGO_URI='mongodb+srv://...' DB=weprodu_production_integration node perfil.mjs > perfil.json
import { MongoClient } from 'mongodb';

const MUESTRA = Number(process.env.MUESTRA || 5000); // docs por colección (los más recientes)
const PROF = 3;

const tipo = (v) => {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (v instanceof Date) return 'date';
  if (v?._bsontype) return v._bsontype; // ObjectId, Decimal128, Long...
  return typeof v;
};

function recorrer(doc, pref, campos, nivel) {
  for (const [k, v] of Object.entries(doc)) {
    const ruta = pref ? `${pref}.${k}` : k;
    const c = (campos[ruta] ??= { n: 0, tipos: {}, ejemplos: new Set() });
    c.n++;
    const t = tipo(v);
    c.tipos[t] = (c.tipos[t] || 0) + 1;
    if ((t === 'string' || t === 'number' || t === 'boolean') && c.ejemplos.size < 6) c.ejemplos.add(String(v).slice(0, 40));
    if (t === 'array') {
      c.maxLen = Math.max(c.maxLen || 0, v.length);
      const primero = v.find((x) => x && typeof x === 'object' && !x._bsontype && !(x instanceof Date));
      if (primero && nivel < PROF) recorrer(primero, ruta + '[]', campos, nivel + 1);
    } else if (t === 'object' && nivel < PROF) {
      recorrer(v, ruta, campos, nivel + 1);
    }
  }
}

const client = new MongoClient(process.env.MONGO_URI, { readPreference: 'secondaryPreferred' });
await client.connect();
const db = client.db(process.env.DB);
const out = { db: process.env.DB, fecha: new Date(), colecciones: [] };

for (const col of await db.listCollections().toArray()) {
  const n = col.name;
  const coll = db.collection(n);
  let st = {};
  try { st = (await coll.aggregate([{ $collStats: { storageStats: {} } }]).toArray())[0]?.storageStats ?? {}; } catch {}
  const indices = await coll.indexes().catch(() => []);
  const total = st.count ?? (await coll.estimatedDocumentCount());
  const campos = {};
  let muestreados = 0;
  if (col.type !== 'view') {
    for await (const d of coll.find({}, { sort: { _id: -1 }, limit: MUESTRA })) { recorrer(d, '', campos, 0); muestreados++; }
  }
  for (const c of Object.values(campos)) c.ejemplos = [...c.ejemplos];
  out.colecciones.push({
    nombre: n, tipo: col.type, total, muestreados, bytes: st.size, avgObj: st.avgObjSize,
    validador: col.options?.validator ?? null,
    indices: indices.map((i) => ({ nombre: i.name, key: i.key, unique: !!i.unique, sparse: !!i.sparse, partial: i.partialFilterExpression ?? null, ttl: i.expireAfterSeconds ?? null })),
    campos,
  });
  console.error(`${n}: ${total}`);
}
console.log(JSON.stringify(out));
await client.close();
