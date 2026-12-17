import { exigirAntesDeExtraer } from './antes-de-extraer-contratos.mts';
import { MongoClient, type Db } from 'mongodb';
import { aplicarRenombre, decidir, estadoDelRenombre } from './renombrar-coleccion.mts';
import { baseNoPermitida } from './base-de-trabajo.mts';

/*
  ETAPA tipos-contratos-1 (D3, §9.2 punto 5 de la propuesta).

  Renombra el catálogo de tipos de contrato de `contratos` a `tipos_contratos`, con los mismos `_id` y
  sus índices. Así queda libre el nombre `contratos` para la colección de contratos de personas que se
  arma después con los contratos de `users_&_projects` (D3).

  Las referencias al catálogo guardan sólo el `_id` y no cambian: `users_&_projects.contracts.contrato_id`,
  `contratos-frame.contratoId(s)`, `plantillas_equipo`, `projects.contratoEmpresas`, planes y campañas de
  vacaciones. El script informa cuántas resuelven antes y después.

  Pausar la aplicación durante el renombre y desplegar enseguida el código que usa `tipos_contratos`. Si
  el código anterior vuelve a crear `contratos` con algún tipo, repetirlo: lo mueve con su `_id`
  (ver `renombrar-coleccion.mts`).

  Simula por defecto. Con `--aplicar` renombra o mueve, y verifica. Repetirla no cambia nada.
*/

const { MONGO_URI, DB } = process.env;
const args = process.argv.slice(2);
if (!MONGO_URI || !DB || baseNoPermitida(DB) || args.some((a) => a !== '--aplicar')) {
  console.error('Uso: MONGO_URI=… DB=weprodu_propuesta node migrar-tipos-contratos.mts [--aplicar]');
  process.exit(1);
}
const aplicar = args.includes('--aplicar');
const ORIGEN = 'contratos';
const DESTINO = 'tipos_contratos';

/** Cuántas referencias al catálogo resuelven, por campo. */
async function referencias(db: Db, catalogo: string) {
  const ids = new Set((await db.collection(catalogo).distinct('_id')).map(String));
  const r: Record<string, { resuelven: number; noResuelven: number }> = {};
  const contar = (nombre: string, valores: unknown[]) => {
    const f = (r[nombre] ??= { resuelven: 0, noResuelven: 0 });
    for (const v of valores) if (v != null && v !== '') ids.has(String(v)) ? f.resuelven++ : f.noResuelven++;
  };
  for await (const up of db.collection('users_&_projects').find({}, { projection: { 'contracts.contrato_id': 1 } })) contar('users_&_projects.contracts.contrato_id', (up.contracts ?? []).map((c: any) => c?.contrato_id));
  for await (const f of db.collection('contratos-frame').find({}, { projection: { contratoId: 1, contratoIds: 1 } })) contar('contratos-frame.contratoId(s)', [f.contratoId, ...(f.contratoIds ?? [])]);
  for await (const p of db.collection('plantillas_equipo').find({}, { projection: { contratoId: 1, 'equipos.contratoId': 1 } })) contar('plantillas_equipo.contratoId', [p.contratoId, ...(p.equipos ?? []).map((e: any) => e?.contratoId)]);
  return r;
}

const cliente = await MongoClient.connect(MONGO_URI);
let codigo = 0;
try {
  const db = cliente.db(DB);
  await exigirAntesDeExtraer(db);
  const antes = await estadoDelRenombre(db, ORIGEN, DESTINO);
  const decision = decidir(antes);
  const catalogo = antes.origen && !antes.destino ? ORIGEN : DESTINO;
  console.log(JSON.stringify({ base: DB, modo: aplicar ? 'aplicar' : 'simulación', decision, ...antes, referencias: await referencias(db, catalogo) }, null, 2));
  if (aplicar) {
    codigo = await aplicarRenombre(db, ORIGEN, DESTINO, antes);
    console.log(JSON.stringify({ referenciasDespues: await referencias(db, DESTINO) }, null, 2));
  }
} finally {
  await cliente.close();
}
process.exit(codigo);
