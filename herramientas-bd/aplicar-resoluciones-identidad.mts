import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { MongoClient, ObjectId, type ClientSession, type Db, type Document } from 'mongodb';
import { cuitEsValido } from '../server/src/compartido/cuit.ts';
import { asegurarIndicesPersonas, construirPersona, digitos, id, revisarReferencias, seleccionar } from './identidades.mts';
import { baseNoPermitida, produccionConfirmada } from './base-de-trabajo.mts';

const { MONGO_URI, DB } = process.env;
const [archivo, opcion, ...resto] = process.argv.slice(2);
const aplicar = opcion === '--aplicar';
if (!MONGO_URI || !/^mongodb:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?\//.test(MONGO_URI) ||
    !DB || baseNoPermitida(DB) || !archivo || (opcion && !aplicar) || resto.length) {
  console.error('Uso: MONGO_URI=mongodb://127.0.0.1:… DB=… node aplicar-resoluciones-identidad.mts resoluciones.json [--aplicar]');
  process.exit(1);
}

type Orden = { unificaciones: { principal: ObjectId; duplicado: ObjectId }[]; cuentas: ObjectId[] };
function leerOrden(): Orden {
  const resoluciones = JSON.parse(readFileSync(archivo, 'utf8'));
  if (!Array.isArray(resoluciones.unificaciones) || !Array.isArray(resoluciones.cuentasSistemaSinPersona)) {
    throw new Error('El archivo debe contener unificaciones y cuentasSistemaSinPersona.');
  }
  const elegidos = [...resoluciones.unificaciones.flatMap((u: Document) => [u.principal, u.duplicado]), ...resoluciones.cuentasSistemaSinPersona].map(id);
  if (!elegidos.length || elegidos.some((i) => !i) || new Set(elegidos).size !== elegidos.length) {
    throw new Error('Cada ficha requiere un ObjectId distinto en el archivo de resoluciones.');
  }
  return {
    unificaciones: resoluciones.unificaciones.map((u: Document) => ({ principal: new ObjectId(u.principal), duplicado: new ObjectId(u.duplicado) })),
    cuentas: resoluciones.cuentasSistemaSinPersona.map((i: string) => new ObjectId(i)),
  };
}

async function preparar(db: Db, orden: Orden, referencias: Awaited<ReturnType<typeof revisarReferencias>>, session?: ClientSession) {
  const opciones = { session };
  const users = db.collection('users');
  const personas = db.collection('personas');
  const cuentas = db.collection('usuarios');
  const ids = [...orden.unificaciones.flatMap((u) => [u.principal, u.duplicado]), ...orden.cuentas];
  const fichas = new Map((await users.find({ _id: { $in: ids } }, opciones).toArray()).map((u) => [id(u._id), u]));
  const fusiones = [];
  const sistemas = [];

  for (const { principal: principalId, duplicado: duplicadoId } of orden.unificaciones) {
    const principal = fichas.get(id(principalId));
    const duplicado = fichas.get(id(duplicadoId));
    const m = principal?.metadata ?? {};
    const d = duplicado?.metadata ?? {};
    const cuit = digitos(m.cuit);
    const documento = digitos(m.documento).replace(/^0+/, '');
    if (!principal || !duplicado || !id(principal.tenantId) || id(principal.tenantId) !== id(duplicado.tenantId) ||
        !cuitEsValido(cuit) || digitos(d.cuit) !== cuit || !documento || documento !== digitos(d.documento).replace(/^0+/, '') ||
        principal.isSystem || duplicado.isSystem || m.isSolicitud === true || d.isSolicitud === true) {
      throw new Error('La unificación requiere fichas personales del mismo tenant con CUIT válido y documento coincidentes.');
    }
    const roles = duplicado.roles ?? [];
    const rolesBase = await db.collection('roles').countDocuments({ _id: { $in: roles }, tenantId: duplicado.tenantId, isDefault: true }, opciones);
    if (duplicado.lastLoginAt || d.registro?.linkId || d.registro?.registradoAt || duplicado.isProjectResponsible ||
        duplicado.clientIds?.length || rolesBase !== roles.length || await cuentas.countDocuments({ _id: { $in: [principalId, duplicadoId] } }, opciones)) {
      throw new Error('La unificación necesita conciliar antes la evidencia de acceso de las fichas.');
    }
    const refs = referencias.get(duplicadoId.toHexString()) ?? [];
    if (refs.some((r) => !((r.coleccion === 'projects' && r.campo === 'assignedUsers') ||
        (r.coleccion === 'signaturedocuments' && r.campo === 'userId') ||
        (r.coleccion === 'personas' && r.campo === 'origenIds' && id(r.documento) === id(principalId))))) {
      throw new Error('El duplicado tiene referencias fuera de la asignación simple a proyectos y el archivo histórico de firmas.');
    }

    const persona = construirPersona(principal, duplicadoId, cuit);
    const existentes = await personas.find({ $or: [
      { _id: { $in: [principalId, duplicadoId] } }, { tenantId: principal.tenantId, cuit }, { origenIds: { $in: [principalId, duplicadoId] } },
    ] }, opciones).toArray();
    if (existentes.length && (existentes.length !== 1 || !isDeepStrictEqual(existentes[0], persona))) {
      throw new Error('La persona de destino ya existe con datos u orígenes distintos.');
    }

    const idDuplicado = [duplicadoId, duplicadoId.toHexString()];
    const proyectos = await db.collection('projects').find({ assignedUsers: { $in: idDuplicado } }, { ...opciones, projection: { assignedUsers: 1, tenantId: 1 } }).toArray();
    if (proyectos.some((p) => id(p.tenantId) !== id(principal.tenantId))) throw new Error('La asignación al proyecto cruza tenants.');
    const marcaOriginal = duplicado.migracionIdentidad;
    const yaArchivado = marcaOriginal?.tipo === 'ficha_unificada' && id(marcaOriginal.personaId) === id(principalId) && d.activo === false;
    if (marcaOriginal && !yaArchivado) throw new Error('La ficha de origen ya tiene otra resolución aplicada.');
    const marca = marcaOriginal ?? { tipo: 'ficha_unificada', personaId: principalId, ...(d.activo === undefined ? {} : { activoAnterior: d.activo }) };
    fusiones.push({ persona, insertar: !existentes.length, duplicadoId, yaArchivado, marca, proyectos, firmasHistoricas: refs.filter((r) => r.coleccion === 'signaturedocuments').length });
  }

  for (const cuentaId of orden.cuentas) {
    const origen = fichas.get(id(cuentaId));
    if (origen?.isSystem !== true || !id(origen.tenantId) || typeof origen.email !== 'string' || !origen.email ||
        typeof origen.password !== 'string' || !origen.password || !Array.isArray(origen.roles) ||
        await personas.countDocuments({ $or: [{ _id: cuentaId }, { origenIds: cuentaId }] }, opciones)) {
      throw new Error('La excepción requiere una cuenta de sistema con acceso definido y sin persona asociada.');
    }
    const usuario = {
      _id: cuentaId, tenantId: origen.tenantId, personaId: null, email: origen.email.trim().toLowerCase(),
      password: origen.password, roles: origen.roles, isSystem: true, activo: origen.metadata?.activo === true,
      ...seleccionar(origen, ['firstName', 'lastName', 'lastLoginAt', 'clientIds', 'createdAt', 'updatedAt']),
    };
    const existentes = await cuentas.find({ $or: [{ _id: cuentaId }, { tenantId: usuario.tenantId, email: usuario.email }] }, opciones).toArray();
    if (existentes.length && (existentes.length !== 1 || !isDeepStrictEqual(existentes[0], usuario))) {
      throw new Error('La cuenta de sistema ya existe con otros datos o una persona asociada.');
    }
    sistemas.push({ usuario, insertar: !existentes.length });
  }
  return { fusiones, sistemas };
}

function resumen(plan: Awaited<ReturnType<typeof preparar>>) {
  return { personasPorCrear: plan.fusiones.filter((f) => f.insertar).length, cuentasPorCrear: plan.sistemas.filter((s) => s.insertar).length,
    fichasPorArchivar: plan.fusiones.filter((f) => !f.yaArchivado).length,
    proyectosPorConciliar: plan.fusiones.reduce((n, f) => n + f.proyectos.length, 0),
    firmasHistoricasConAlias: plan.fusiones.reduce((n, f) => n + f.firmasHistoricas, 0) };
}

const client = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 5000 });
try {
  const db = client.db(DB);
  if (!produccionConfirmada(DB) && !await db.collection('_copia_meta').findOne({ origen: 'weprodu_production_integration' }, { projection: { _id: 1 } })) {
    throw new Error('Falta el manifiesto de la copia.');
  }
  const orden = leerOrden();
  const duplicados = orden.unificaciones.map((u) => u.duplicado);
  const refs = await revisarReferencias(db, duplicados);
  const plan = await preparar(db, orden, refs);
  const cambios = resumen(plan);

  if (aplicar) {
    await asegurarIndicesPersonas(db);
    await db.collection('usuarios').createIndex({ tenantId: 1, email: 1 }, { unique: true });
    await db.collection('usuarios').createIndex({ tenantId: 1, personaId: 1 }, { unique: true, partialFilterExpression: { personaId: { $type: 'objectId' } } });
    await client.withSession(async (session) => session.withTransaction(async () => {
      const aplicado = await preparar(db, orden, refs, session);
      for (const f of aplicado.fusiones) {
        if (f.insertar) await db.collection('personas').insertOne(f.persona, { session });
        if (!f.yaArchivado) await db.collection('users').updateOne({ _id: f.duplicadoId }, {
          $set: { 'metadata.activo': false, migracionIdentidad: f.marca },
        }, { session });
        for (const proyecto of f.proyectos) {
          const principal = id(f.persona._id);
          const primero = proyecto.assignedUsers.findIndex((u: ObjectId | string) => id(u) === principal);
          const assignedUsers = proyecto.assignedUsers.filter((u: ObjectId | string, i: number) =>
            id(u) !== id(f.duplicadoId) && (id(u) !== principal || i === primero));
          if (primero < 0) assignedUsers.push(f.persona._id);
          await db.collection('projects').updateOne({ _id: proyecto._id }, { $set: { assignedUsers } }, { session });
        }
      }
      for (const s of aplicado.sistemas) if (s.insertar) await db.collection('usuarios').insertOne(s.usuario, { session });
    }));
    const verificacion = resumen(await preparar(db, orden, await revisarReferencias(db, duplicados)));
    if (verificacion.personasPorCrear || verificacion.cuentasPorCrear || verificacion.fichasPorArchivar || verificacion.proyectosPorConciliar) {
      throw new Error('Quedaron resoluciones pendientes de aplicar.');
    }
  }
  console.log(JSON.stringify({ base: DB, etapa: 'resoluciones-identidad-1', modo: aplicar ? 'aplicación verificada' : 'simulación', ...cambios }, null, 2));
} catch (error) {
  const e = error as Error & { codeName?: string; code?: string };
  console.error('Falló la etapa de identidad.', e.name, e.codeName ?? e.code ?? (e.name === 'Error' ? e.message : ''));
  process.exitCode = 1;
} finally {
  await client.close();
}
