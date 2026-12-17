import { createHash } from 'node:crypto';
import { BSON, MongoClient, ObjectId, type Db, type Document } from 'mongodb';
import { baseNoPermitida } from './base-de-trabajo.mts';

const { EJSON } = BSON;

/*
  ETAPA 6: RETIRAR `users`, `users_profiles` Y LAS COPIAS VIEJAS (D1, D2, D5, D8; §9.5 de la propuesta).

  Después del corte de `users` la aplicación ya no lee ni escribe estas colecciones ni estos campos:
    - `users` y `users_profiles`: las fichas viejas. La app lee la vista `fichas_lectura` (personas,
      cuentas, solicitudes y `fichas_historicas`) y escribe en `personas`, `usuarios` y `solicitudes`.
      Con ellas se van `users.projectIds`, `users.metadata.projects` y `users.clientIds`.
    - `projects.assignedUsers` (D1): el equipo sale de los vínculos, la coordinación y el responsable.
    - `clients.assignedUsers` y `clients.usuarios`, y `usuarios.clientIds` (D2): el acceso a clientes
      está en `usuarios_clientes`.

  TRES PASOS, en este orden:
    1. `--sellar`, apenas se aplica el corte (después de `preparar-fichas.mts --aplicar`, con la app
       detenida): guarda la huella de `users` y `users_profiles` (cantidad de documentos y un hash de
       su contenido) en `semillas_aplicadas`, con la clave `huella-users-corte`.
    2. Se despliega el código nuevo y se lo deja andar en producción.
    3. `--aplicar`: vuelve a calcular la huella. Si cambió, algo escribió en `users` después del corte
       y no se retira nada. Si no cambió, y ninguna cuenta pierde un acceso a un cliente que tendría que
       estar en `usuarios_clientes`, borra los campos y sus índices y renombra las dos colecciones a
       `users_retirada` y `users_profiles_retirada`. Así lo que todavía dependiera de ellas falla a la
       vista, y los datos siguen ahí para volver atrás (renombrándolas de nuevo). Borrarlas del todo
       es un paso manual posterior, con un respaldo (ver el README).

  Sin opciones simula: muestra la huella, si coincide, y qué haría. Repetir `--aplicar` no cambia nada.
    MONGO_URI=… DB=… node retirar-copias.mts [--sellar | --aplicar] [--detalles]
*/

const { MONGO_URI, DB } = process.env;
const args = process.argv.slice(2);
const opciones = ['--sellar', '--aplicar', '--detalles'];
if (!MONGO_URI || !DB || baseNoPermitida(DB) || new Set(args).size !== args.length || args.some((a) => !opciones.includes(a)) || (args.includes('--sellar') && args.includes('--aplicar'))) {
  console.error('Uso: MONGO_URI=… DB=weprodu_propuesta node retirar-copias.mts [--sellar | --aplicar] [--detalles]');
  process.exit(1);
}
const sellar = args.includes('--sellar');
const aplicar = args.includes('--aplicar');
const detalles = args.includes('--detalles');

const CLAVE = 'huella-users-corte';
const RETIRAR = [
  { origen: 'users', destino: 'users_retirada' },
  { origen: 'users_profiles', destino: 'users_profiles_retirada' },
] as const;
const CAMPOS = [
  { coleccion: 'projects', campos: ['assignedUsers'] },
  { coleccion: 'clients', campos: ['assignedUsers', 'usuarios'] },
  { coleccion: 'usuarios', campos: ['clientIds'] },
] as const;

type Huella = Record<string, { documentos: number; sha256: string }>;
const s = (v: unknown) => (v == null ? '' : String(v));

async function nombres(db: Db) {
  return new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
}

/** Cantidad y hash del contenido de cada colección, documento por documento en orden de `_id`. */
async function huellaDe(db: Db, colecciones: readonly string[]): Promise<Huella> {
  const huella: Huella = {};
  for (const c of colecciones) {
    const hash = createHash('sha256');
    let documentos = 0;
    for await (const d of db.collection(c).find({}).sort({ _id: 1 })) {
      hash.update(EJSON.stringify(d, { relaxed: false }));
      hash.update('\n');
      documentos++;
    }
    huella[c] = { documentos, sha256: hash.digest('hex') };
  }
  return huella;
}

/** Los índices cuya clave usa alguno de los campos (también como prefijo de un subcampo). */
async function indicesDe(db: Db, coleccion: string, campos: readonly string[]) {
  const usa = (k: string) => campos.some((c) => k === c || k.startsWith(c + '.'));
  return (await db.collection(coleccion).indexes()).filter((i) => Object.keys(i.key).some(usa)).map((i) => String(i.name));
}

/*
  ACCESOS A CLIENTES QUE SE PIERDEN: cada par (cuenta, cliente) de las listas viejas tiene que estar en
  `usuarios_clientes` (lo carga `migrar-accesos-clientes.mts`). Si la cuenta existe y es del tenant del
  cliente y el acceso falta, no se retira nada. Si la persona no tiene cuenta, sólo se informa: con D8
  el acceso exige una cuenta, que se habilita desde Usuarios.
*/
async function accesosSinMigrar(db: Db, hay: Set<string>) {
  const pares = new Map<string, { usuarioId: string; clientId: string; fuentes: Set<string> }>();
  const sumar = (usuarioId: unknown, clientId: unknown, fuente: string) => {
    if (!usuarioId || !clientId) return;
    const clave = `${s(usuarioId)}:${s(clientId)}`;
    const p = pares.get(clave) ?? { usuarioId: s(usuarioId), clientId: s(clientId), fuentes: new Set<string>() };
    p.fuentes.add(fuente);
    pares.set(clave, p);
  };
  for (const c of await db.collection('clients').find({ $or: [{ 'assignedUsers.0': { $exists: true } }, { 'usuarios.0': { $exists: true } }] }, { projection: { assignedUsers: 1, usuarios: 1 } }).toArray()) {
    for (const u of c.assignedUsers ?? []) sumar(u, c._id, 'clients.assignedUsers');
    for (const u of c.usuarios ?? []) sumar(u?.userId, c._id, 'clients.usuarios');
  }
  for (const col of ['usuarios', 'users'].filter((c) => hay.has(c))) {
    for (const u of await db.collection(col).find({ 'clientIds.0': { $exists: true } }, { projection: { clientIds: 1 } }).toArray()) {
      for (const cl of u.clientIds ?? []) sumar(u._id, cl, `${col}.clientIds`);
    }
  }
  const lista = [...pares.values()];
  if (!lista.length) return { pares: 0, faltan: [], sinCuenta: [], sinCliente: 0 };
  const ids = (xs: string[]) => [...new Set(xs)].filter((x) => ObjectId.isValid(x)).map((x) => new ObjectId(x));
  const [cuentas, clientes, accesos] = await Promise.all([
    db.collection('usuarios').find({ _id: { $in: ids(lista.map((p) => p.usuarioId)) } }, { projection: { tenantId: 1 } }).toArray(),
    db.collection('clients').find({ _id: { $in: ids(lista.map((p) => p.clientId)) } }, { projection: { tenantId: 1 } }).toArray(),
    db.collection('usuarios_clientes').find({}, { projection: { usuarioId: 1, clientId: 1 } }).toArray(),
  ]);
  const cuenta = new Map(cuentas.map((c) => [s(c._id), c]));
  const cliente = new Map(clientes.map((c) => [s(c._id), c]));
  const cargados = new Set(accesos.map((a) => `${s(a.usuarioId)}:${s(a.clientId)}`));
  const faltan: Document[] = [], sinCuenta: Document[] = [];
  let sinCliente = 0;
  for (const p of lista) {
    const cl = cliente.get(p.clientId);
    if (!cl) { sinCliente++; continue; }
    const cu = cuenta.get(p.usuarioId);
    const fila = { usuarioId: p.usuarioId, clientId: p.clientId, fuentes: [...p.fuentes] };
    if (!cu) sinCuenta.push(fila);
    else if (s(cu.tenantId) === s(cl.tenantId) && !cargados.has(`${p.usuarioId}:${p.clientId}`)) faltan.push(fila);
  }
  return { pares: lista.length, faltan, sinCuenta, sinCliente };
}

const client = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 5000 });
let codigo = 0;
try {
  const db = client.db(DB);
  const hay = await nombres(db);
  const informe: Document = { base: DB, modo: aplicar ? 'aplicación' : sellar ? 'sellado' : 'simulación' };

  for (const c of ['personas', 'usuarios', 'solicitudes', 'usuarios_clientes']) if (!hay.has(c)) throw new Error(`Falta \`${c}\`: el corte no está aplicado.`);
  const vista = (await db.listCollections({ name: 'fichas_lectura' }).toArray())[0] as Document | undefined;
  if (vista?.type !== 'view' || vista.options?.viewOn !== 'personas') throw new Error('Falta la vista `fichas_lectura` sobre `personas`: el corte no está aplicado (preparar-fichas.mts).');

  const semillas = db.collection('semillas_aplicadas');
  const guardada = await semillas.findOne({ clave: CLAVE });
  const pendientes = RETIRAR.filter((r) => hay.has(r.origen));
  const yaRetiradas = RETIRAR.filter((r) => !hay.has(r.origen) && hay.has(r.destino)).map((r) => r.origen);
  for (const r of pendientes) if (hay.has(r.destino)) throw new Error(`Ya existen \`${r.origen}\` y \`${r.destino}\`: revisar a mano antes de seguir.`);
  const actual = await huellaDe(db, pendientes.map((r) => r.origen));
  informe.huella = { guardada: guardada?.huella ?? null, selladaEl: guardada?.aplicadaEl ?? null, actual };

  if (sellar) {
    if (!pendientes.length) throw new Error('No hay nada que sellar: `users` y `users_profiles` ya no están.');
    if (guardada) {
      const igual = EJSON.stringify(guardada.huella) === EJSON.stringify(actual);
      informe.resultado = igual ? 'ya estaba sellada con la misma huella' : 'YA HAY OTRA HUELLA: no se pisa';
      if (!igual) codigo = 2;
    } else {
      await semillas.insertOne({ clave: CLAVE, aplicadaEl: new Date(), detalle: 'Huella de users y users_profiles al aplicar el corte (retirar-copias.mts).', huella: actual });
      informe.resultado = 'sellada';
    }
    console.log(JSON.stringify(informe, null, 2));
    process.exit(codigo);
  }

  // La huella: lo que queda de las colecciones tiene que estar igual que al sellar.
  const cambios = pendientes.map((r) => r.origen).filter((c) => !guardada?.huella?.[c] || EJSON.stringify(guardada.huella[c]) !== EJSON.stringify(actual[c]));
  informe.huellaCoincide = !!guardada && cambios.length === 0;
  if (!guardada && pendientes.length) informe.bloqueo = 'Falta sellar la huella (--sellar) al aplicar el corte.';
  else if (cambios.length) informe.bloqueo = `Cambió ${cambios.join(' y ')} desde el corte: algo escribió ahí. Averiguar qué antes de retirar.`;

  const accesos = await accesosSinMigrar(db, hay);
  informe.accesosAClientes = { paresEnListasViejas: accesos.pares, faltanEnUsuariosClientes: accesos.faltan.length, deFichasSinCuenta: accesos.sinCuenta.length, deClientesQueNoExisten: accesos.sinCliente };
  if (detalles) Object.assign(informe.accesosAClientes, { faltan: accesos.faltan, sinCuenta: accesos.sinCuenta });
  if (accesos.faltan.length && !informe.bloqueo) informe.bloqueo = 'Hay cuentas que perderían un acceso a un cliente: correr migrar-accesos-clientes.mts (ver --detalles).';

  const plan: Document = { campos: {}, indices: {}, colecciones: { renombrar: pendientes.map((r) => `${r.origen} → ${r.destino}`), yaRetiradas } };
  for (const { coleccion, campos } of CAMPOS) {
    plan.campos[coleccion] = Object.fromEntries(await Promise.all(campos.map(async (c) => [c, await db.collection(coleccion).countDocuments({ [c]: { $exists: true } })])));
    plan.indices[coleccion] = await indicesDe(db, coleccion, campos);
  }
  informe.plan = plan;

  if (aplicar && informe.bloqueo) {
    informe.resultado = 'NO SE APLICÓ';
    codigo = 2;
  } else if (aplicar) {
    for (const { coleccion, campos } of CAMPOS) {
      const r = await db.collection(coleccion).updateMany({ $or: campos.map((c) => ({ [c]: { $exists: true } })) }, { $unset: Object.fromEntries(campos.map((c) => [c, ''])) });
      plan.campos[coleccion].borrados = r.modifiedCount;
      for (const i of plan.indices[coleccion]) await db.collection(coleccion).dropIndex(i);
    }
    for (const r of pendientes) await db.collection(r.origen).rename(r.destino, { dropTarget: false });
    if (pendientes.length) await semillas.updateOne({ clave: CLAVE }, { $set: { retiradaEl: new Date() } });

    // Verificación.
    const despues = await nombres(db);
    const problemas: string[] = [];
    for (const { coleccion, campos } of CAMPOS) {
      for (const c of campos) if (await db.collection(coleccion).countDocuments({ [c]: { $exists: true } })) problemas.push(`quedó ${coleccion}.${c}`);
      if ((await indicesDe(db, coleccion, campos)).length) problemas.push(`quedó un índice en ${coleccion}`);
    }
    for (const r of RETIRAR) {
      if (despues.has(r.origen)) problemas.push(`sigue ${r.origen}`);
      if (!despues.has(r.destino)) problemas.push(`falta ${r.destino}`);
    }
    const retiradas = await huellaDe(db, pendientes.map((r) => r.destino));
    for (const r of pendientes) if (EJSON.stringify(retiradas[r.destino]) !== EJSON.stringify(actual[r.origen])) problemas.push(`${r.destino} no quedó igual que ${r.origen}`);
    informe.resultado = problemas.length ? 'APLICADA CON PROBLEMAS' : 'aplicada y verificada';
    if (problemas.length) { informe.problemas = problemas; codigo = 2; }
  }
  console.log(JSON.stringify(informe, null, 2));
} finally {
  await client.close();
}
process.exit(codigo);
