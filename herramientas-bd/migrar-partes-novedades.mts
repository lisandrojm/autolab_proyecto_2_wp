import { isDeepStrictEqual } from 'node:util';
import { MongoClient, type Db } from 'mongodb';

/*
  ETAPA partes-novedades-1 (§3.9 y etapa 4 de la §8.3).

  Renombra la colección de partes de novedades de `requests` a `partes_novedades`. `renameCollection`
  conserva cada documento con su `_id`, su autor (`userId`), su asistencia y sus reemplazos, y también
  los índices. No suma una colección al cluster.

  Antes del renombre, pausar la aplicación. Si el código anterior sigue corriendo después, vuelve a
  crear `requests` con los partes que se carguen. En ese caso el script mueve esos partes a
  `partes_novedades` (los mismos `_id`) y borra `requests` sólo si quedó todo copiado e igual.

  Informa también si el autor y las personas de la asistencia resuelven en `usuarios` y `personas`: es
  lo que necesita el cambio de esos campos (§3.9), que no se hace acá.

  Simula por defecto. Con `--aplicar` renombra o mueve, y verifica. Repetirla no cambia nada.
*/

const { MONGO_URI, DB } = process.env;
const args = process.argv.slice(2);
const opciones = ['--aplicar'];
if (!MONGO_URI || !DB || DB === 'weprodu_production_integration' || new Set(args).size !== args.length || args.some((a) => !opciones.includes(a))) {
  console.error('Uso: MONGO_URI=… DB=weprodu_propuesta node migrar-partes-novedades.mts [--aplicar]');
  process.exit(1);
}
const aplicar = args.includes('--aplicar');
const ORIGEN = 'requests';
const DESTINO = 'partes_novedades';

async function estado(db: Db) {
  const nombres = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  const origen = nombres.has(ORIGEN), destino = nombres.has(DESTINO);
  const contar = async (c: string) => (nombres.has(c) ? db.collection(c).countDocuments() : 0);
  const indices = async (c: string) => (nombres.has(c) ? (await db.collection(c).indexes()).map((i) => i.name).sort() : []);
  return { origen, destino, enOrigen: await contar(ORIGEN), enDestino: await contar(DESTINO), indicesOrigen: await indices(ORIGEN), indicesDestino: await indices(DESTINO) };
}

async function referencias(db: Db, coleccion: string) {
  const [usuarios, personas] = await Promise.all([db.collection('usuarios').distinct('_id'), db.collection('personas').distinct('_id')]);
  const u = new Set(usuarios.map(String)), p = new Set(personas.map(String));
  const r = { partes: 0, autorSinCuenta: 0, renglones: 0, asistenteSinPersona: 0, reemplazos: 0, reemplazoSinPersona: 0 };
  for await (const d of db.collection(coleccion).find({}, { projection: { userId: 1, attendance: 1 } })) {
    r.partes++;
    if (!u.has(String(d.userId))) r.autorSinCuenta++;
    for (const a of d.attendance ?? []) {
      r.renglones++;
      if (!p.has(String(a.employeeId))) r.asistenteSinPersona++;
      if (a.replacementId) { r.reemplazos++; if (!p.has(String(a.replacementId))) r.reemplazoSinPersona++; }
    }
  }
  return r;
}

const cliente = await MongoClient.connect(MONGO_URI);
let codigo = 0;
try {
  const db = cliente.db(DB);
  const antes = await estado(db);
  const decision = antes.origen && !antes.destino ? 'renombrar' : antes.origen && antes.destino ? 'mover lo que quedó en requests' : antes.destino ? 'sin_cambios' : 'no hay partes';
  console.log(JSON.stringify({ base: DB, modo: aplicar ? 'aplicar' : 'simulación', decision, ...antes, referencias: await referencias(db, antes.origen && !antes.destino ? ORIGEN : DESTINO) }, null, 2));

  if (aplicar && decision === 'renombrar') {
    await db.collection(ORIGEN).rename(DESTINO);
  } else if (aplicar && decision === 'mover lo que quedó en requests') {
    const destino = db.collection(DESTINO);
    let movidos = 0, distintos = 0;
    for await (const d of db.collection(ORIGEN).find({})) {
      const ya = await destino.findOne({ _id: d._id });
      if (!ya) { await destino.insertOne(d); movidos++; }
      else if (!isDeepStrictEqual(ya, d)) distintos++;
    }
    console.log(JSON.stringify({ movidos, conElMismoIdYDistintos: distintos }));
    if (distintos) {
      console.error('Hay partes con el mismo _id y distinto contenido en las dos colecciones: requests no se borra. Revisarlos a mano.');
      codigo = 2;
    } else {
      await db.collection(ORIGEN).drop();
    }
  }

  if (aplicar) {
    const despues = await estado(db);
    // Renombrar: los mismos documentos y los mismos índices. Mover: cada parte de `requests` quedó en
    // `partes_novedades` (copiado o ya igual), y `requests` ya no existe.
    const ok = decision === 'renombrar'
      ? !despues.origen && despues.enDestino === antes.enOrigen && isDeepStrictEqual(despues.indicesDestino, antes.indicesOrigen)
      : decision === 'mover lo que quedó en requests' ? !despues.origen && despues.destino : despues.destino || decision === 'no hay partes';
    console.log(JSON.stringify({ verificacion: ok && codigo === 0 ? 'ok' : 'FALLA', ...despues }, null, 2));
    if (!ok) codigo = 2;
  }
} finally {
  await cliente.close();
}
process.exit(codigo);
