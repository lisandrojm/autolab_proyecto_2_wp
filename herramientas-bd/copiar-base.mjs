// Clona una base Mongo en otra del mismo cluster: colecciones (con sus opciones), documentos e índices.
// La base origen solo se LEE. La destino tiene que no existir (o estar vacía): este script no pisa nada.
//
// Uso:
//   MONGO_URI='mongodb+srv://...' ORIGEN=weprodu_production_integration DESTINO=weprodu_propuesta node copiar-base.mjs
//
// Deja en el destino la colección `_copia_meta` con el origen y la fecha de la copia.
import { MongoClient } from 'mongodb';

const { MONGO_URI, ORIGEN, DESTINO } = process.env;
if (!MONGO_URI || !ORIGEN || !DESTINO) throw new Error('Faltan MONGO_URI, ORIGEN o DESTINO');
if (ORIGEN === DESTINO) throw new Error('ORIGEN y DESTINO son la misma base');
if (Buffer.byteLength(DESTINO) > 38) throw new Error('Atlas Free/Flex no admite nombres de base de más de 38 bytes');

const LOTE = 1000;
const client = new MongoClient(MONGO_URI);
await client.connect();
try {
  const origen = client.db(ORIGEN);
  const destino = client.db(DESTINO);

  if ((await destino.listCollections({}, { nameOnly: true }).toArray()).length) {
    throw new Error(`La base destino ${DESTINO} ya tiene colecciones: no se pisa. Borrala a mano si querés rehacerla.`);
  }

  const colecciones = (await origen.listCollections().toArray()).filter((c) => c.type === 'collection' && !c.name.startsWith('system.'));
  const resumen = [];
  for (const col of colecciones) {
    const { name, options = {} } = col;
    await destino.createCollection(name, options);

    let copiados = 0;
    let lote = [];
    for await (const doc of origen.collection(name).find({}, { sort: { _id: 1 } })) {
      lote.push(doc);
      if (lote.length === LOTE) { await destino.collection(name).insertMany(lote, { ordered: true }); copiados += lote.length; lote = []; }
    }
    if (lote.length) { await destino.collection(name).insertMany(lote, { ordered: true }); copiados += lote.length; }

    // Índices después de los datos (más rápido y, si un único fallara, se ve acá y no a mitad de la carga).
    const indices = (await origen.collection(name).indexes()).filter((i) => i.name !== '_id_');
    if (indices.length) {
      await destino.collection(name).createIndexes(indices.map(({ v, ns, ...spec }) => spec));
    }

    const total = await origen.collection(name).countDocuments();
    const ok = total === copiados;
    resumen.push({ name, total, copiados, indices: indices.length, ok });
    console.error(`${ok ? '✓' : '✗'} ${name}: ${copiados}/${total} docs, ${indices.length} índices`);
  }

  await destino.collection('_copia_meta').insertOne({ origen: ORIGEN, fecha: new Date(), colecciones: resumen.length });

  const malos = resumen.filter((r) => !r.ok);
  console.log(JSON.stringify({ colecciones: resumen.length, docs: resumen.reduce((s, r) => s + r.copiados, 0), conDiferencias: malos }, null, 1));
  if (malos.length) process.exitCode = 1;
} finally {
  await client.close();
}
