import { BSON, MongoClient, ObjectId, type Db, type Document } from 'mongodb';
import { tipoDelCatalogo } from '../server/src/compartido/vacaciones/tipoDeContrato.ts';

/*
  ETAPA contratos-1 (D3, §3.2 de la propuesta): un documento por contrato en `contratos`.

  Hoy cada contrato vive dentro de `users_&_projects.contracts[]`. Este migrador arma la colección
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

  Mientras la app siga leyendo el array, el array es la fuente: el migrador se puede volver a correr y
  sincroniza (agrega, reemplaza lo que cambió y saca lo que ya no está). No toca `users_&_projects` ni
  `contratos_anulados`. En la migración real corre con la app pausada, justo antes de desplegar el
  código que lea `contratos`.

  Simula por defecto. Con `--aplicar` escribe, crea los índices y verifica.

  Necesita `tsx` porque usa el resolutor de tipos del servidor:
    MONGO_URI=… DB=… ../server/node_modules/.bin/tsx extraer-contratos.mts [--aplicar] [--detalles]
*/

const { MONGO_URI, DB } = process.env;
const args = process.argv.slice(2);
const opciones = ['--aplicar', '--detalles'];
if (!MONGO_URI || !DB || DB === 'weprodu_production_integration' || args.some((a) => !opciones.includes(a))) {
  console.error('Uso: MONGO_URI=… DB=weprodu_propuesta ../server/node_modules/.bin/tsx extraer-contratos.mts [--aplicar] [--detalles]');
  process.exit(1);
}
const aplicar = args.includes('--aplicar');
const detalles = args.includes('--detalles');
const ETAPA = 'contratos-1';
const DESTINO = 'contratos';

const s = (v: unknown) => (v == null ? '' : String(v));
/** El día que usa la app (`fechaISO`): los diez primeros caracteres de «AAAA-MM-DD…», o «DD/MM/AAAA». */
function dia(v: unknown): string | null {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const t = s(v).trim();
  if (!t || ['null', 'undefined', '-', '—'].includes(t.toLowerCase())) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  const p = t.split(/[-/]/);
  return p.length === 3 && p[2].length === 4 ? `${p[2]}-${p[1].padStart(2, '0')}-${p[0].padStart(2, '0')}` : null;
}
const canonico = (d: Document) => BSON.EJSON.stringify(Object.fromEntries(Object.entries(d).filter(([k]) => k !== 'migracion')), { relaxed: false });

async function construir(db: Db) {
  const [tipos, plantillas, proyectos, anulados] = await Promise.all([
    db.collection('tipos_contratos').find({}, { projection: { name: 1 } }).toArray(),
    db.collection('contratos-frame').find({}).toArray(),
    db.collection('projects').find({}, { projection: { tenantId: 1 } }).toArray(),
    db.collection('contratos_anulados').find({}).toArray(),
  ]);
  const catalogo = tipos.map((t) => ({ _id: s(t._id), name: s(t.name) }));
  const tenantDe = new Map(proyectos.map((p) => [s(p._id), p.tenantId ?? null]));
  const archivado = new Map(anulados.map((a) => [s(a.contratoKey), a]));
  const docs = new Map<string, Document>();
  const informe: Record<string, number> = {};
  const sumar = (k: string) => { informe[k] = (informe[k] ?? 0) + 1; };
  const casos: Document[] = [];

  const armar = (c: Document, base: { clave: ObjectId; tenantId: unknown; userProjectId: ObjectId; posicion: number }, anulado?: Document) => {
    const { contratoKey: _k, ...resto } = c;
    const alta = dia(resto.fecha_alta_contrato), baja = dia(resto.fecha_baja_contrato);
    const tipo = tipoDelCatalogo(resto as any, catalogo, plantillas as any);
    const doc: Document = {
      _id: base.clave,
      tenantId: base.tenantId,
      userProjectId: base.userProjectId,
      posicion: base.posicion,
      ...resto,
      fecha_alta_contrato: alta,
      fecha_baja_contrato: baja,
      tipoContratoId: tipo ? new ObjectId(tipo) : null,
    };
    if (anulado) {
      doc.estadoContrato = 'ANULADO';
      doc.anulacion = { el: anulado.anuladoEl ?? null, por: anulado.anuladoPor ?? null, porNombre: anulado.anuladoPorNombre ?? '', motivo: anulado.motivo ?? '', origen: anulado.origen ?? null };
      if (anulado.vinculoEliminado) doc.vinculoEliminado = true;
    }
    if (!tipo) { sumar(`sin tipo del catálogo${anulado ? ' (anulado)' : ''}`); if (detalles) casos.push({ caso: 'sin tipo', _id: s(base.clave), nombre: s(resto.nombre_contrato) }); }
    if (!alta && !anulado) sumar('sin fecha de alta');
    if (base.tenantId == null) sumar('sin tenant (el proyecto no existe)');
    return doc;
  };

  for await (const up of db.collection('users_&_projects').find({}, { projection: { projectId: 1, contracts: 1 } })) {
    (up.contracts ?? []).forEach((c: Document, posicion: number) => {
      const clave = c?.contratoKey;
      if (!(clave instanceof ObjectId)) { sumar('sin clave: no se extrae'); return; }
      if (docs.has(s(clave))) { sumar('clave repetida: no se extrae la segunda'); return; }
      const base = { clave, tenantId: tenantDe.get(s(up.projectId)) ?? null, userProjectId: up._id as ObjectId, posicion };
      if (c.estadoContrato === 'ANULADO') {
        const a = archivado.get(s(clave));
        if (a) { docs.set(s(clave), armar(a.contrato ?? {}, base, a)); sumar('anulados (de su archivo)'); }
        else { docs.set(s(clave), armar(c, base, { origen: null })); sumar('lápidas sin archivo'); }
      } else {
        docs.set(s(clave), armar(c, base));
        sumar('contratos vivos');
      }
    });
  }
  // Anulados cuyo vínculo se borró: no tienen lápida en ningún array.
  for (const a of anulados) {
    if (docs.has(s(a.contratoKey))) continue;
    docs.set(s(a.contratoKey), armar(a.contrato ?? {}, { clave: a.contratoKey, tenantId: a.tenantId ?? tenantDe.get(s(a.projectId)) ?? null, userProjectId: a.userProjectId, posicion: a.posicion ?? null }, a));
    sumar('anulados de vínculos borrados');
  }
  return { docs, informe, casos };
}

async function comparar(db: Db, docs: Map<string, Document>) {
  const existentes = new Map<string, Document>();
  for await (const d of db.collection(DESTINO).find({})) existentes.set(s(d._id), d);
  const insertar: Document[] = [], reemplazar: Document[] = [];
  let sinCambios = 0;
  for (const [k, d] of docs) {
    const e = existentes.get(k);
    if (!e) insertar.push(d);
    else if (canonico(e) !== canonico(d)) reemplazar.push(d);
    else sinCambios++;
  }
  const sobrantes = [...existentes.values()].filter((e) => !docs.has(s(e._id)));
  return { insertar, reemplazar, sinCambios, sobrantes };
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
  console.log(JSON.stringify({ base: DB, modo: aplicar ? 'aplicar' : 'simulación', contratos: docs.size, informe, insertar: antes.insertar.length, reemplazar: antes.reemplazar.length, sinCambios: antes.sinCambios, sobrantes: antes.sobrantes.length }, null, 2));
  for (const c of casos) console.log(JSON.stringify(c));

  if (aplicar) {
    const fuentes = ['users_&_projects', 'contratos_anulados'];
    const hashAntes = await hash(db, fuentes);
    const col = db.collection(DESTINO);
    const el = new Date();
    const ops: any[] = [
      ...[...antes.insertar, ...antes.reemplazar].map((d) => ({ replaceOne: { filter: { _id: d._id }, replacement: { ...d, migracion: { etapa: ETAPA, el } }, upsert: true } })),
      ...antes.sobrantes.map((d) => ({ deleteOne: { filter: { _id: d._id } } })),
    ];
    for (let i = 0; i < ops.length; i += 1000) await col.bulkWrite(ops.slice(i, i + 1000), { ordered: false });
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
    const ok = despues.insertar.length === 0 && despues.reemplazar.length === 0 && despues.sobrantes.length === 0 && fuentesIntactas && vinculosQueNoExisten === 0 && (await col.countDocuments()) === docs.size;
    console.log(JSON.stringify({
      escritos: antes.insertar.length + antes.reemplazar.length, borrados: antes.sobrantes.length, enLaColeccion: await col.countDocuments(),
      fuentesIntactas, vinculosQueNoExisten, referenciasPorClave: await referencias(db), verificacion: ok ? 'ok' : 'FALLA',
    }, null, 2));
    if (!ok) codigo = 2;
  }
} finally {
  await cliente.close();
}
process.exit(codigo);
