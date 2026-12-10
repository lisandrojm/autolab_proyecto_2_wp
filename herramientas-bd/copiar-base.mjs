// Clona una base Mongo: colecciones (con sus opciones), documentos e índices.
// La base origen solo se LEE. La destino tiene que no existir (o estar vacía): este script no pisa nada.
//
// Uso:
//   MONGO_URI='mongodb+srv://...' ORIGEN=weprodu_production_integration DESTINO=weprodu_propuesta node copiar-base.mjs
// Para otra instancia, definir MONGO_URI_DESTINO. CON_SNAPSHOT=1 lee los documentos en una sola sesión snapshot.
//
// Deja en el destino la colección `_copia_meta` con el origen y la fecha de la copia.
import { MongoClient } from 'mongodb';

const { MONGO_URI, MONGO_URI_DESTINO, ORIGEN, DESTINO, CON_SNAPSHOT } = process.env;
if (!MONGO_URI || !ORIGEN || !DESTINO) throw new Error('Faltan MONGO_URI, ORIGEN o DESTINO');
if (ORIGEN === DESTINO) throw new Error('ORIGEN y DESTINO son la misma base');
if (Buffer.byteLength(DESTINO) > 38) throw new Error('Atlas Free/Flex no admite nombres de base de más de 38 bytes');

const LOTE = 1000;
const client = new MongoClient(MONGO_URI);
const clienteDestino = MONGO_URI_DESTINO ? new MongoClient(MONGO_URI_DESTINO) : client;
const sesion = CON_SNAPSHOT === '1' ? client.startSession({ snapshot: true }) : undefined;
let coleccionActual;
try {
  await client.connect();
  if (clienteDestino !== client) await clienteDestino.connect();
  const origen = client.db(ORIGEN);
  const destino = clienteDestino.db(DESTINO);

  if ((await destino.listCollections({}, { nameOnly: true }).toArray()).length) {
    console.error(`La base destino ${DESTINO} ya tiene colecciones. Elegí un destino vacío.`);
    process.exitCode = 1;
  } else {
    await copiar(origen, destino);
  }
} catch (error) {
  console.error('Falló la copia.', coleccionActual ?? '', error.name, error.codeName ?? error.code ?? '');
  process.exitCode = 1;
} finally {
  await sesion?.endSession();
  if (clienteDestino !== client) await clienteDestino.close();
  await client.close();
}

async function copiar(origen, destino) {
  const colecciones = (await origen.listCollections().toArray()).filter((c) => c.type === 'collection' && !c.name.startsWith('system.'));
  const resumen = [];
  for (const col of colecciones) {
    const { name, options = {} } = col;
    coleccionActual = name;
    await destino.createCollection(name, options);
    const origenCol = origen.collection(name);
    const destinoCol = destino.collection(name);

    let copiados = 0;
    let lote = [];
    for await (const doc of origenCol.find({}, { sort: { _id: 1 }, session: sesion, promoteValues: false })) {
      lote.push(doc);
      if (lote.length === LOTE) { await destinoCol.insertMany(lote, { ordered: true }); copiados += lote.length; lote = []; }
    }
    if (lote.length) { await destinoCol.insertMany(lote, { ordered: true }); copiados += lote.length; }

    // Índices después de los datos (más rápido y, si un único fallara, se ve acá y no a mitad de la carga).
    const indices = (await origenCol.indexes()).filter((i) => i.name !== '_id_');
    if (indices.length) {
      await destinoCol.createIndexes(indices.map(({ v, ns, ...spec }) => spec));
    }

    const [total, enDestino] = await Promise.all([origenCol.countDocuments({}, { session: sesion }), destinoCol.countDocuments()]);
    const ok = total === copiados && copiados === enDestino;
    resumen.push({ name, total, copiados, enDestino, indices: indices.length, ok });
    console.error(`${ok ? '✓' : '✗'} ${name}: ${enDestino}/${total} docs, ${indices.length} índices secundarios`);
  }

  const malos = resumen.filter((r) => !r.ok);
  console.log(JSON.stringify({ colecciones: resumen.length, docs: resumen.reduce((s, r) => s + r.copiados, 0), conDiferencias: malos }, null, 1));
  if (malos.length) {
    process.exitCode = 1;
    return;
  }
  await destino.collection('_copia_meta').insertOne({ origen: ORIGEN, fecha: new Date(), snapshot: sesion?.snapshotTime ?? null, colecciones: resumen.length });
}
