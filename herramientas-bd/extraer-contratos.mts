import { BSON, MongoClient, ObjectId, type Db, type Document } from 'mongodb';
import { contratosDelVinculo, type Anulado } from '../server/src/compartido/contratoComoDocumento.ts';
import { baseNoPermitida } from './base-de-trabajo.mts';

/*
  ETAPA contratos-1 (D3, §3.2 de la propuesta): un documento por contrato en `contratos`.

  Antes de D3 cada contrato vivía dentro de `users_&_projects.contracts[]`. Este migrador arma la colección
  `contratos` a partir de ese array y de `contratos_anulados`:

    - `_id` es la `contratoKey` del contrato (única en toda la base, verificado por
      `diagnosticar-contratos.mts`).
    - `tenantId` (del proyecto) y `userProjectId` (el vínculo). La persona y el proyecto salen del vínculo.
    - `posicion`: el lugar que tenía en el array. Lo necesitan las referencias viejas por posición
      mientras existan.
    - Los demás campos del contrato se copian tal cual, salvo:
        · `fecha_alta_contrato` y `fecha_baja_contrato` quedan como «AAAA-MM-DD» con la regla de la app
          (los diez primeros caracteres; ver `diagnosticar-contratos.mts`), y la baja vacía como `null`;
        · `tipoContratoId`: el tipo del catálogo que la app ya resuelve (`tipoDelCatalogo`), o `null`
          (excepción histórica, «Criterio para lo viejo de los contratos» en la propuesta).
    - Un contrato anulado se guarda con lo que guarda `contratos_anulados` (el contrato entero, no la
      lápida), `estadoContrato: "ANULADO"` y `anulacion` (cuándo, quién, por qué, desde dónde).
    - Si al anularlo se borró el vínculo, el contrato queda con su `userProjectId` original y
      `vinculoEliminado: true`; recuperar esos vínculos es parte del cambio de código.

  Sólo inserta durante la carga inicial, con la app pausada. Se puede reanudar una carga parcial si
  todo lo ya insertado coincide. Tras la verificación se cierra la etapa. Con diferencias se detiene
  antes de escribir: la app nueva ya no actualiza el array y puede haber altas y ediciones legítimas.

  Simula por defecto. Con `--aplicar` escribe, crea los índices y verifica.

  Necesita `tsx` porque usa el resolutor de tipos del servidor:
    MONGO_URI=… DB=… ../server/node_modules/.bin/tsx extraer-contratos.mts [--aplicar] [--detalles]
*/

const { MONGO_URI, DB } = process.env;
const args = process.argv.slice(2);
const opciones = ['--aplicar', '--detalles'];
if (!MONGO_URI || !DB || baseNoPermitida(DB) || args.some((a) => !opciones.includes(a))) {
  console.error('Uso: MONGO_URI=… DB=weprodu_propuesta ../server/node_modules/.bin/tsx extraer-contratos.mts [--aplicar] [--detalles]');
  process.exit(1);
}
const aplicar = args.includes('--aplicar');
const detalles = args.includes('--detalles');
const ETAPA = 'contratos-1';
const DESTINO = 'contratos';

const s = (v: unknown) => (v == null ? '' : String(v));
const canonico = (d: Document) => BSON.EJSON.stringify(Object.fromEntries(Object.entries(d).filter(([k]) => k !== 'migracion')), { relaxed: false });

/** Todos los documentos, con la transformación compartida (`server/src/compartido/contratoComoDocumento.ts`). */
async function construir(db: Db) {
  const [tipos, plantillas, proyectos, anulados] = await Promise.all([
    db.collection('tipos_contratos').find({}, { projection: { name: 1 } }).toArray(),
    db.collection('contratos-frame').find({}).toArray(),
    db.collection('projects').find({}, { projection: { tenantId: 1 } }).toArray(),
    db.collection('contratos_anulados').find({}).toArray(),
  ]);
  const ctx = { catalogo: tipos.map((t) => ({ _id: s(t._id), name: s(t.name) })), plantillas: plantillas as any[], aObjectId: (id: string) => new ObjectId(id) };
  const tenantDe = new Map(proyectos.map((p) => [s(p._id), p.tenantId ?? null]));
  const tenantDelProyecto = (id: unknown) => tenantDe.get(s(id)) ?? null;
  const esObjectId = (v: unknown) => v instanceof ObjectId;
  const archivadosDe = new Map<string, Anulado[]>();
  for (const a of anulados) archivadosDe.set(s(a.userProjectId), [...(archivadosDe.get(s(a.userProjectId)) ?? []), a as unknown as Anulado]);

  const docs = new Map<string, Document>();
  const informe: Record<string, number> = {};
  const sumar = (k: string) => { informe[k] = (informe[k] ?? 0) + 1; };
  const casos: Document[] = [];
  const agregar = (m: Map<string, Document>) => {
    for (const [k, d] of m) {
      if (docs.has(k)) { sumar('clave repetida: no se extrae la segunda'); continue; }
      docs.set(k, d);
      sumar(d.estadoContrato === 'ANULADO' ? (d.vinculoEliminado ? 'anulados de vínculos borrados' : d.anulacion && (d.anulacion as any).origen === null && !(d.anulacion as any).el ? 'lápidas sin archivo' : 'anulados (de su archivo)') : 'contratos vivos');
      if (d.tipoContratoId == null) { sumar(`sin tipo del catálogo${d.estadoContrato === 'ANULADO' ? ' (anulado)' : ''}`); if (detalles) casos.push({ caso: 'sin tipo', _id: s(k), nombre: s(d.nombre_contrato) }); }
      if (d.tenantId == null) sumar('sin tenant (el proyecto no existe)');
    }
  };
  const vistos = new Set<string>();
  for await (const up of db.collection('users_&_projects').find({}, { projection: { projectId: 1, contracts: 1, inactivoDesde: 1 } })) {
    vistos.add(s(up._id));
    const claves = new Set<string>();
    for (const c of up.contracts ?? []) {
      if (!(c?.contratoKey instanceof ObjectId)) sumar('sin clave: no se extrae');
      else if (claves.has(s(c.contratoKey))) sumar('clave repetida: no se extrae la segunda');
      else claves.add(s(c.contratoKey));
    }
    agregar(contratosDelVinculo(up._id, up as any, archivadosDe.get(s(up._id)) ?? [], tenantDelProyecto, ctx, esObjectId));
  }
  // Anulados cuyo vínculo se borró al anularlos.
  for (const [up, lista] of archivadosDe) if (!vistos.has(up)) agregar(contratosDelVinculo(lista[0].userProjectId, null, lista, tenantDelProyecto, ctx, esObjectId));
  return { docs, informe, casos };
}

async function comparar(db: Db, docs: Map<string, Document>) {
  const existentes = new Map<string, Document>();
  for await (const d of db.collection(DESTINO).find({})) existentes.set(s(d._id), d);
  const insertar: Document[] = [];
  let diferentes = 0;
  let sinCambios = 0;
  for (const [k, d] of docs) {
    const e = existentes.get(k);
    if (!e) insertar.push(d);
    else if (canonico(e) !== canonico(d)) diferentes++;
    else sinCambios++;
  }
  const soloEnDestino = existentes.size - sinCambios - diferentes;
  return { insertar, diferentes, sinCambios, soloEnDestino };
}

/** ¿Las referencias por clave de las demás colecciones encuentran su contrato en `contratos`? */
async function referencias(db: Db) {
  const ids = new Set((await db.collection(DESTINO).distinct('_id')).map(s));
  const r: Record<string, { resuelven: number; noResuelven: number }> = {};
  const contar = (nombre: string, clave: unknown) => {
    if (clave == null) return;
    const f = (r[nombre] ??= { resuelven: 0, noResuelven: 0 });
    ids.has(s(clave)) ? f.resuelven++ : f.noResuelven++;
  };
  const nombres = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  for (const col of ['arca_verificaciones_altas', 'constancias_arca', 'renovaciones_contrato', 'recibos_sueldo_enviados', 'calificaciones', 'auditoria_contratos', 'discrepancias_frame']) {
    if (!nombres.has(col)) continue;
    for await (const d of db.collection(col).find({ contratoKey: { $ne: null } }, { projection: { contratoKey: 1 } })) contar(col, d.contratoKey);
  }
  for (const [col, arreglo] of [['arca_altas_logs', 'contratos'], ['recibos_sueldo_lotes', 'recibos']] as const) {
    // `$elemMatch`: con `{"arreglo.contratoKey": {$ne: null}}` se pierde el documento entero si algún elemento no tiene clave.
    for await (const d of db.collection(col).find({ [arreglo]: { $elemMatch: { contratoKey: { $ne: null } } } }, { projection: { [`${arreglo}.contratoKey`]: 1 } })) for (const x of d[arreglo] ?? []) contar(`${col}.${arreglo}`, x?.contratoKey);
  }
  return r;
}

const hash = async (db: Db, cols: string[]) => (await db.command({ dbHash: 1, collections: cols })).collections as Record<string, string>;

const cliente = await MongoClient.connect(MONGO_URI);
let codigo = 0;
try {
  const db = cliente.db(DB);
  const nombres = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  if (!nombres.has('tipos_contratos')) throw new Error('Falta `tipos_contratos`: primero `migrar-tipos-contratos.mts` (el catálogo todavía se llama `contratos`).');
  if (nombres.has(DESTINO) && (await db.collection(DESTINO).findOne({ userProjectId: { $exists: false } }))) throw new Error('`contratos` tiene documentos sin `userProjectId`: no es la colección de contratos de personas.');

  const { docs, informe, casos } = await construir(db);
  const antes = await comparar(db, docs);
  const etapas = db.collection<{ _id: string; verificadaEl: Date }>('migraciones_bd');
  const cerrada = !!(await etapas.findOne({ _id: ETAPA }));
  const bloqueada = antes.diferentes > 0 || antes.soloEnDestino > 0 || (cerrada && antes.insertar.length > 0)
    || !!informe['sin clave: no se extrae'] || !!informe['clave repetida: no se extrae la segunda'];
  console.log(JSON.stringify({ base: DB, modo: aplicar ? 'aplicar' : 'simulación', contratos: docs.size, informe, cerrada, bloqueada, soloEnOrigen: antes.insertar.length, diferentes: antes.diferentes, sinCambios: antes.sinCambios, soloEnDestino: antes.soloEnDestino }, null, 2));
  for (const c of casos) console.log(JSON.stringify(c));

  if (bloqueada) {
    console.error('Extracción bloqueada. No se escribió nada. Revisar las diferencias y las claves. Después del cambio a contratos el array queda desactualizado y no se debe volver a importar.');
    codigo = 2;
  } else if (aplicar && !cerrada) {
    const fuentes = ['users_&_projects', 'contratos_anulados'];
    const hashAntes = await hash(db, fuentes);
    const col = db.collection(DESTINO);
    const el = new Date();
    // Incluso si hay una carrera después del diagnóstico, una clave ocupada falla sin pisar el destino.
    for (let i = 0; i < antes.insertar.length; i += 1000) {
      await col.insertMany(antes.insertar.slice(i, i + 1000).map((d) => ({ ...d, migracion: { etapa: ETAPA, el } })));
    }
    await col.createIndex({ userProjectId: 1, posicion: 1 }, { name: 'userProjectId_1_posicion_1' });
    await col.createIndex({ tenantId: 1, userProjectId: 1, posicion: 1 }, { name: 'tenantId_1_userProjectId_1_posicion_1' });
    await col.createIndex({ tenantId: 1, tipoContratoId: 1 }, { name: 'tenantId_1_tipoContratoId_1' });
    await col.createIndex({ tenantId: 1, fecha_baja_contrato: 1 }, { name: 'tenantId_1_fecha_baja_contrato_1' });
    await col.createIndex({ solicitudId: 1 }, { name: 'solicitudId_1', partialFilterExpression: { solicitudId: { $type: 'objectId' } } });

    const despues = await comparar(db, (await construir(db)).docs);
    const hashDespues = await hash(db, fuentes);
    const fuentesIntactas = fuentes.every((c) => hashAntes[c] === hashDespues[c]);
    const vinculosQueNoExisten = (await col.aggregate([
      { $match: { vinculoEliminado: { $ne: true } } },
      { $lookup: { from: 'users_&_projects', localField: 'userProjectId', foreignField: '_id', as: 'v' } },
      { $match: { v: { $size: 0 } } }, { $count: 'n' },
    ]).toArray())[0]?.n ?? 0;
    const ok = despues.insertar.length === 0 && !despues.diferentes && !despues.soloEnDestino && fuentesIntactas && vinculosQueNoExisten === 0 && (await col.countDocuments()) === docs.size;
    const referenciasPorClave = await referencias(db);
    if (ok) await etapas.insertOne({ _id: ETAPA, verificadaEl: new Date() });
    console.log(JSON.stringify({
      escritos: antes.insertar.length, borrados: 0, enLaColeccion: await col.countDocuments(),
      fuentesIntactas, vinculosQueNoExisten, referenciasPorClave, verificacion: ok ? 'ok' : 'FALLA',
    }, null, 2));
    if (!ok) codigo = 2;
  } else if (aplicar) {
    console.log(JSON.stringify({ escritos: 0, borrados: 0, verificacion: 'ok', cerrada }));
  }
} finally {
  await cliente.close();
}
process.exit(codigo);
