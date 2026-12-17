import { MongoClient, type Db } from 'mongodb';
import { aplicarRenombre, decidir, estadoDelRenombre } from './renombrar-coleccion.mts';
import { baseNoPermitida } from './base-de-trabajo.mts';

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
if (!MONGO_URI || !DB || baseNoPermitida(DB) || new Set(args).size !== args.length || args.some((a) => !opciones.includes(a))) {
  console.error('Uso: MONGO_URI=… DB=weprodu_propuesta node migrar-partes-novedades.mts [--aplicar]');
  process.exit(1);
}
const aplicar = args.includes('--aplicar');
const ORIGEN = 'requests';
const DESTINO = 'partes_novedades';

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
  const antes = await estadoDelRenombre(db, ORIGEN, DESTINO);
  const decision = decidir(antes);
  console.log(JSON.stringify({ base: DB, modo: aplicar ? 'aplicar' : 'simulación', decision, ...antes, referencias: await referencias(db, antes.origen && !antes.destino ? ORIGEN : DESTINO) }, null, 2));
  if (aplicar) codigo = await aplicarRenombre(db, ORIGEN, DESTINO, antes);
} finally {
  await cliente.close();
}
process.exit(codigo);
