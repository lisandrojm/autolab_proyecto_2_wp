import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { MongoClient, ObjectId, type ClientSession, type Db, type Document } from 'mongodb';
import { cuitEsValido } from '../server/src/compartido/cuit.ts';
import { fechaISO } from '../server/src/utils/contratoVigencia.ts';
import { asegurarIndicesPersonas, construirPersona, digitos, id, revisarReferencias } from './identidades.mts';
import { baseNoPermitida, produccionConfirmada } from './base-de-trabajo.mts';

const { MONGO_URI, DB } = process.env;
const [archivo, opcion, ...resto] = process.argv.slice(2);
const aplicar = opcion === '--aplicar';
if (!MONGO_URI || !/^mongodb:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?\//.test(MONGO_URI) ||
    !DB || baseNoPermitida(DB) || !archivo || (opcion && !aplicar) || resto.length) {
  console.error('Uso: MONGO_URI=mongodb://127.0.0.1:… DB=… node unificar-fichas-arca.mts cruces-aprobados.json [--aplicar]');
  process.exit(1);
}

type Cruce = {
  principal: ObjectId; duplicado: ObjectId; fichaConCuit: ObjectId; fichaOrigen: ObjectId;
  vinculo: ObjectId; cuil: string; cuitAnteriorEsperado?: unknown;
  aceptarNombreAbreviado: boolean; fechaNacimientoPendiente: boolean; mismoCuil: boolean;
  contratoRepetidoPendiente?: { vinculoOperativo: ObjectId; contratoOperativo: ObjectId; contratoHistorico: ObjectId };
};
const documentosHistoricos = ['constancias_arca', 'documentos_generados'];
const variantes = (v: ObjectId) => [v, v.toHexString()];
const nombreNormalizado = (v: unknown) => String(v ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').sort().join(' ');
const nombreDe = (u: Document) => u.metadata?.fullName || [u.metadata?.nombre || u.firstName, u.metadata?.apellido || u.lastName].filter(Boolean).join(' ');
const documento = (v: unknown) => digitos(v).replace(/^0+/, '');

function coincideNombre(nombre: string, nombreOficial: unknown, admiteAbreviado: boolean) {
  const oficial = nombreNormalizado(nombreOficial);
  if (!nombre || !oficial) return false;
  if (nombre === oficial) return true;
  if (!admiteAbreviado) return false;
  const partes = nombre.split(' ');
  const restantes = oficial.split(' ');
  return partes.length >= 2 && partes.every((parte) => {
    const i = restantes.indexOf(parte);
    if (i < 0) return false;
    restantes.splice(i, 1);
    return true;
  });
}

function leerCruces(): Cruce[] {
  const filas = JSON.parse(readFileSync(archivo, 'utf8'));
  if (!Array.isArray(filas) || !filas.length) throw new Error('El archivo debe listar los cruces aprobados.');
  const ids = filas.flatMap((f) => [id(f.origenId), id(f.destinoId)]);
  const vinculos = filas.map((f) => f.vinculosDestino?.length === 1 && id(f.vinculosDestino[0].id));
  if (ids.some((v) => !v) || new Set(ids).size !== ids.length || vinculos.some((v) => !v) || new Set(vinculos).size !== vinculos.length) {
    throw new Error('Cada cruce requiere dos fichas distintas y un vínculo histórico identificado.');
  }
  return filas.map((f) => {
    const fichaOrigen = new ObjectId(f.origenId);
    const fichaConCuit = new ObjectId(f.destinoId);
    const elegida = f.conservarId === undefined ? id(fichaOrigen) : id(f.conservarId);
    if (elegida !== id(fichaOrigen) && elegida !== id(fichaConCuit)) throw new Error('La ficha a conservar debe pertenecer al cruce.');
    const conservaCuitValido = elegida === id(fichaConCuit);
    const mismoCuil = f.mismoCuil === true;
    if (mismoCuil && conservaCuitValido) throw new Error('Para un CUIL compartido, indicar la ficha principal como origen y la histórica como destino.');
    const repetido = f.contratoRepetidoPendiente;
    const contratoRepetidoPendiente = repetido === undefined ? undefined : {
      vinculoOperativo: id(repetido?.vinculoOperativo), contratoOperativo: id(repetido?.contratoOperativo), contratoHistorico: id(repetido?.contratoHistorico),
    };
    if (contratoRepetidoPendiente && (!mismoCuil || Object.values(contratoRepetidoPendiente).some((valor) => !valor) ||
        contratoRepetidoPendiente.contratoOperativo === contratoRepetidoPendiente.contratoHistorico)) {
      throw new Error('El contrato repetido requiere dos claves distintas y el vínculo operativo del cruce con CUIL compartido.');
    }
    return { principal: conservaCuitValido ? fichaConCuit : fichaOrigen,
      duplicado: conservaCuitValido ? fichaOrigen : fichaConCuit, fichaConCuit, fichaOrigen, mismoCuil,
      vinculo: new ObjectId(f.vinculosDestino[0].id), cuil: digitos(f.cuil), cuitAnteriorEsperado: f.cuitAnteriorEsperado,
      aceptarNombreAbreviado: f.aceptarNombreAbreviado === true, fechaNacimientoPendiente: f.fechaNacimientoPendiente === true,
      ...(contratoRepetidoPendiente ? { contratoRepetidoPendiente: {
        vinculoOperativo: new ObjectId(contratoRepetidoPendiente.vinculoOperativo!),
        contratoOperativo: new ObjectId(contratoRepetidoPendiente.contratoOperativo!),
        contratoHistorico: new ObjectId(contratoRepetidoPendiente.contratoHistorico!),
      } } : {}),
    };
  });
}

async function prepararAvisos(db: Db, tenantId: ObjectId, cruce: Cruce, cantidad: number, aplicado: boolean, session?: ClientSession) {
  const avisos = db.collection('notifications');
  const anteriores = await avisos.find({ userId: { $in: variantes(cruce.duplicado) }, tenantId },
    { session, projection: { type: 1, refId: 1, isRead: 1, readAt: 1 } }).toArray();
  if (anteriores.length !== cantidad) throw new Error('Hay avisos del duplicado fuera del tenant.');
  const trasladar = [];
  const invitacionesRepetidas = [];
  for (const aviso of anteriores) {
    const invitacionExistente = aviso.type === 'campania_invitacion' && aviso.refId && await avisos.findOne({
      tenantId, userId: cruce.principal, type: aviso.type, refId: aviso.refId,
    }, { session, projection: { isRead: 1 } });
    if (invitacionExistente) {
      invitacionesRepetidas.push({ actual: invitacionExistente._id, marcarLeida: aviso.isRead === true && !invitacionExistente.isRead, leidaEl: aviso.readAt });
    } else {
      trasladar.push(aviso._id);
    }
  }
  if (aplicado && (trasladar.length || invitacionesRepetidas.some((a) => a.marcarLeida))) {
    throw new Error('Quedan avisos del duplicado por conciliar.');
  }
  return { trasladar, invitacionesRepetidas };
}

async function preparar(db: Db, cruces: Cruce[], refs: Awaited<ReturnType<typeof revisarReferencias>>, session?: ClientSession) {
  const opciones = { session };
  const usuarios = db.collection('users');
  const personas = db.collection('personas');
  const ids = cruces.flatMap((c) => [c.principal, c.duplicado]);
  const fichas = new Map((await usuarios.find({ _id: { $in: ids } }, { ...opciones, projection: { password: 0 } }).toArray()).map((u) => [id(u._id), u]));
  const fichasConCuit = await usuarios.find({ tenantId: { $in: [...fichas.values()].map((u) => u.tenantId) } },
    { ...opciones, projection: { tenantId: 1, 'metadata.cuit': 1 } }).toArray();
  const plan = [];

  for (const cruce of cruces) {
    const principal = fichas.get(id(cruce.principal));
    const duplicado = fichas.get(id(cruce.duplicado));
    const origen = fichas.get(id(cruce.fichaOrigen));
    const valida = fichas.get(id(cruce.fichaConCuit));
    const trasladarVinculo = id(cruce.principal) !== id(cruce.fichaConCuit);
    const marca = duplicado?.migracionIdentidad;
    const aplicado = marca?.tipo === 'ficha_unificada_arca' && id(marca.personaId) === id(cruce.principal);
    const tenantId = principal?.tenantId;
    const m = principal?.metadata ?? {};
    const h = duplicado?.metadata ?? {};
    const cuitOrigen = aplicado
      ? (trasladarVinculo ? marca.cuitAnteriorPrincipal : marca.cuitAnterior)
      : origen?.metadata?.cuit;

    if (!principal || !duplicado || !origen || !id(tenantId) || id(tenantId) !== id(duplicado.tenantId) ||
        m.activo !== true || principal.isSystem || duplicado.isSystem || m.isSolicitud || h.isSolicitud ||
        !cuitEsValido(cruce.cuil) || documento(origen.metadata?.documento) !== documento(cruce.cuil.slice(2, 10)) ||
        (cruce.mismoCuil ? digitos(cuitOrigen) !== cruce.cuil || documento(h.documento) !== documento(m.documento) : cuitEsValido(cuitOrigen)) ||
        (cruce.cuitAnteriorEsperado !== undefined && digitos(cuitOrigen) !== digitos(cruce.cuitAnteriorEsperado)) ||
        (aplicado ? digitos(m.cuit) !== cruce.cuil || !!h.cuit || h.activo !== false ||
          !!marca.fechaNacimientoPendiente !== cruce.fechaNacimientoPendiente || (cruce.fechaNacimientoPendiente && Object.hasOwn(m, 'fechaNac'))
          : !!marca || (trasladarVinculo && !cruce.mismoCuil && h.activo !== false) || digitos(valida?.metadata?.cuit) !== cruce.cuil)) {
      throw new Error('Las fichas ya no coinciden con el cruce aprobado.');
    }
    if (fichasConCuit.some((u) => id(u.tenantId) === id(tenantId) && digitos(u.metadata?.cuit) === cruce.cuil &&
        ![id(cruce.principal), id(cruce.duplicado)].includes(id(u._id)))) {
      throw new Error('El CUIL aprobado también figura en otra ficha del tenant.');
    }
    const evidencia = await db.collection('relaciones_laborales_arca').find({ tenantId, cuil: cruce.cuil },
      { ...opciones, projection: { apellidoNombre: 1 } }).toArray();
    if (!evidencia.some((r) => coincideNombre(nombreNormalizado(nombreDe(origen)), r.apellidoNombre, cruce.aceptarNombreAbreviado))) {
      throw new Error('El nombre del respaldo laboral de ARCA no coincide con el cruce.');
    }
    if (!trasladarVinculo && !evidencia.some((r) => coincideNombre(nombreNormalizado(nombreDe(principal)), r.apellidoNombre, cruce.aceptarNombreAbreviado))) {
      throw new Error('El respaldo de ARCA no coincide con el nombre de la ficha que conserva el CUIL.');
    }
    if (cruce.mismoCuil && !evidencia.some((r) => coincideNombre(nombreNormalizado(nombreDe(duplicado)), r.apellidoNombre, false))) {
      throw new Error('La ficha histórica no coincide con el nombre del respaldo de ARCA.');
    }
    const roles = duplicado.roles ?? [];
    const rolesBase = await db.collection('roles').countDocuments({ _id: { $in: roles }, tenantId, isDefault: true }, opciones);
    if (rolesBase !== roles.length || duplicado.lastLoginAt || h.registro?.linkId || h.registro?.registradoAt || duplicado.clientIds?.length ||
        duplicado.isProjectResponsible || await db.collection('usuarios').countDocuments({ _id: cruce.duplicado }, opciones)) {
      throw new Error('La ficha a archivar tiene evidencia de acceso que requiere conciliación.');
    }

    const vinculos = db.collection('users_&_projects');
    const vinculo = await vinculos.findOne({ _id: cruce.vinculo }, opciones);
    const proyecto = vinculo && await db.collection('projects').findOne({ _id: vinculo.projectId, tenantId, name: 'Histórico ARCA' }, opciones);
    const titular = aplicado ? cruce.principal : cruce.fichaConCuit;
    if (!vinculo || !proyecto || id(vinculo.userId) !== id(titular) ||
        proyecto.assignedUsers?.filter((u: unknown) => id(u) === id(titular)).length !== 1 ||
        proyecto.teamConfig?.filter((u: Document) => id(u.userId) === id(titular)).length !== 1) {
      throw new Error('El vínculo aprobado y la membresía de Histórico ARCA no coinciden.');
    }
    const repetido = cruce.contratoRepetidoPendiente;
    if (repetido) {
      const operativo = await vinculos.findOne({ _id: repetido.vinculoOperativo, userId: cruce.principal }, opciones);
      const proyectoOperativo = operativo && await db.collection('projects').findOne({ _id: operativo.projectId, tenantId }, opciones);
      const contratosHistoricos = (vinculo.contracts ?? []).filter((c: Document) => id(c.contratoKey) === id(repetido.contratoHistorico));
      const contratosOperativos = (operativo?.contracts ?? []).filter((c: Document) => id(c.contratoKey) === id(repetido.contratoOperativo));
      const [historico] = contratosHistoricos;
      const [contratoOperativo] = contratosOperativos;
      if (!proyectoOperativo || id(proyectoOperativo._id) === id(proyecto._id) || contratosHistoricos.length !== 1 || contratosOperativos.length !== 1 ||
          !id(historico.empresaContratoId) || id(historico.empresaContratoId) !== id(contratoOperativo.empresaContratoId) ||
          !fechaISO(historico.fecha_alta_contrato) || fechaISO(historico.fecha_alta_contrato) !== fechaISO(contratoOperativo.fecha_alta_contrato) ||
          !fechaISO(historico.fecha_baja_contrato) || fechaISO(historico.fecha_baja_contrato) !== fechaISO(contratoOperativo.fecha_baja_contrato)) {
        throw new Error('Los contratos pendientes ya no coinciden por vínculo, empleadora y fechas.');
      }
    }
    const trasladar = !aplicado && trasladarVinculo;
    const cantidadVinculosDuplicado = await vinculos.countDocuments({ userId: cruce.duplicado }, opciones);
    if (cantidadVinculosDuplicado !== Number(trasladar) || (trasladar &&
        (await vinculos.countDocuments({ userId: cruce.principal, projectId: proyecto._id }, opciones) ||
        proyecto.teamConfig.some((fila: Document) => id(fila.userId) === id(cruce.principal))))) {
      throw new Error('Existe una segunda vinculación a conciliar antes del traspaso.');
    }
    if (aplicado && (!principal.projectIds?.some((v: unknown) => id(v) === id(proyecto._id)) ||
        !m.projectIds?.some((v: unknown) => id(v) === id(proyecto._id)) || !m.projects?.some((v: unknown) => id(v) === id(cruce.vinculo)))) {
      throw new Error('Faltan referencias al historial en la ficha principal.');
    }
    const tenant = await db.collection('tenants').findOne({ _id: tenantId }, { ...opciones, projection: { userIds: 1 } });
    if (!tenant) throw new Error('Falta el tenant del cruce.');
    const conciliarConteo = tenant.userIds?.some((u: unknown) => id(u) === id(cruce.duplicado)) === true;
    if ((aplicado && conciliarConteo) || (trasladarVinculo && !cruce.mismoCuil && !tenant.userIds?.some((u: unknown) => id(u) === id(titular)))) {
      throw new Error('El conteo legado del tenant no coincide con el estado del cruce.');
    }

    const referencias = refs.get(cruce.duplicado.toHexString()) ?? [];
    const inesperadas = referencias.filter((r) => !(
      (r.coleccion === 'personas' && r.campo === 'origenIds' && id(r.documento) === id(cruce.principal)) ||
      (r.coleccion === 'notifications' && r.campo === 'userId') ||
      (trasladarVinculo && r.coleccion === 'auditoria_contratos' && r.campo === 'userId') ||
      (conciliarConteo && r.coleccion === 'tenants' && r.campo === 'userIds' && id(r.documento) === id(tenantId)) ||
      (trasladar && ((r.coleccion === 'users_&_projects' && r.campo === 'userId' && id(r.documento) === id(cruce.vinculo)) ||
        (r.coleccion === 'projects' && ['assignedUsers', 'teamConfig.userId'].includes(r.campo) && id(r.documento) === id(proyecto._id)) ||
        (documentosHistoricos.includes(r.coleccion) && r.campo === 'userId')))));
    if (inesperadas.length) throw new Error(`Hay referencias que requieren conciliación: ${inesperadas.map((r) => `${r.coleccion}.${r.campo}`).join(', ')}.`);
    // La auditoría es un registro de sólo anexado. Sus lectores usan el vínculo y la clave de contrato.
    const claves = (vinculo.contracts ?? []).map((c: Document) => c.contratoKey).filter(Boolean);
    const eventosDelVinculo = await db.collection('auditoria_contratos').countDocuments({
      userId: { $in: variantes(cruce.fichaConCuit) }, userProjectId: cruce.vinculo, contratoKey: { $in: claves },
    }, opciones);
    if (trasladarVinculo && eventosDelVinculo !== referencias.filter((r) => r.coleccion === 'auditoria_contratos').length) {
      throw new Error('Hay eventos de auditoría fuera de los contratos del vínculo histórico.');
    }
    const historiales = new Map<string, ObjectId[]>();
    for (const coleccion of documentosHistoricos) {
      const documentos = await db.collection(coleccion).find({ userId: { $in: variantes(titular) }, userProjectId: cruce.vinculo, tenantId },
        { ...opciones, projection: { _id: 1 } }).toArray();
      if (trasladar && documentos.length !== referencias.filter((r) => r.coleccion === coleccion).length) {
        throw new Error(`Hay documentos fuera del vínculo o del tenant en ${coleccion}.`);
      }
      if (coleccion === 'constancias_arca' && !documentos.length) throw new Error('Falta la constancia del vínculo histórico aprobado.');
      historiales.set(coleccion, documentos.map((doc) => doc._id));
    }
    const avisos = await prepararAvisos(db, tenantId, cruce, referencias.filter((r) => r.coleccion === 'notifications').length, aplicado, session);
    const persona = { ...construirPersona(principal, cruce.duplicado, cruce.cuil),
      ...(cruce.fechaNacimientoPendiente ? { fechaNacimientoPendiente: true } : {}),
      ...(repetido ? { contratoRepetidoPendiente: { ...repetido, vinculoHistorico: cruce.vinculo } } : {}) };
    if (cruce.fechaNacimientoPendiente) delete persona.perfil.fechaNac;
    const existentes = await personas.find({ $or: [{ _id: { $in: [cruce.principal, cruce.duplicado] } }, { tenantId, cuit: cruce.cuil },
      { origenIds: { $in: [cruce.principal, cruce.duplicado] } }] }, opciones).toArray();
    if (aplicado ? existentes.length !== 1 || !isDeepStrictEqual(existentes[0], persona) : existentes.length > 0) {
      throw new Error('La persona de destino ya tiene datos u orígenes distintos.');
    }
    const archivo = { tipo: 'ficha_unificada_arca', personaId: cruce.principal, activoAnterior: h.activo === true,
      cuitAnterior: h.cuit, cuitAnteriorPrincipal: m.cuit, ...(cruce.fechaNacimientoPendiente ? {
        fechaNacimientoPendiente: true, fechaNacimientoPrincipalAnterior: m.fechaNac, fechaNacimientoDuplicado: h.fechaNac,
      } : {}) };
    plan.push({ ...cruce, proyectoId: proyecto._id, tenantId, persona, aplicado, trasladar, conciliarConteo,
      historiales, eventosDelVinculo, avisos, archivo,
      vinculosOperativos: await vinculos.countDocuments({ userId: cruce.principal, projectId: { $ne: proyecto._id } }, opciones) });
  }
  return plan;
}

async function aplicarCruce(db: Db, f: Awaited<ReturnType<typeof preparar>>[number], session: ClientSession) {
  const opciones = { session };
  const proyectos = db.collection<{ assignedUsers: (ObjectId | string)[]; teamConfig: Document[] }>('projects');
  const tenants = db.collection<{ userIds: (ObjectId | string)[] }>('tenants');
  await db.collection('personas').insertOne(f.persona, opciones);
  await db.collection('users').updateOne({ _id: f.principal }, {
    $set: { 'metadata.cuit': f.cuil },
    $addToSet: { projectIds: f.proyectoId, 'metadata.projectIds': f.proyectoId, 'metadata.projects': f.vinculo },
    ...(f.fechaNacimientoPendiente ? { $unset: { 'metadata.fechaNac': '' } } : {}),
  }, opciones);
  await db.collection('users').updateOne({ _id: f.duplicado }, {
    $unset: { 'metadata.cuit': '' },
    $set: { 'metadata.activo': false, migracionIdentidad: f.archivo },
  }, opciones);
  if (f.trasladar) {
    await db.collection('users_&_projects').updateOne({ _id: f.vinculo }, { $set: { userId: f.principal } }, opciones);
    const retirarMembresia: Document = { $pull: { assignedUsers: { $in: variantes(f.duplicado) } } };
    await proyectos.updateOne({ _id: f.proyectoId }, retirarMembresia, opciones);
    await proyectos.updateOne({ _id: f.proyectoId }, {
      $addToSet: { assignedUsers: f.principal }, $set: { 'teamConfig.$[anterior].userId': f.principal },
    }, { ...opciones, arrayFilters: [{ 'anterior.userId': { $in: variantes(f.duplicado) } }] });
    for (const [coleccion, ids] of f.historiales) {
      if (ids.length) await db.collection(coleccion).updateMany({ _id: { $in: ids } }, { $set: { userId: f.principal } }, opciones);
    }
  }
  if (f.conciliarConteo) {
    const retirarDelConteo: Document = { $pull: { userIds: { $in: variantes(f.duplicado) } } };
    await tenants.updateOne({ _id: f.tenantId }, retirarDelConteo, opciones);
    await tenants.updateOne({ _id: f.tenantId }, { $addToSet: { userIds: f.principal } }, opciones);
  }
  const avisos = db.collection('notifications');
  if (f.avisos.trasladar.length) await avisos.updateMany({ _id: { $in: f.avisos.trasladar } }, { $set: { userId: f.principal } }, opciones);
  for (const invitacion of f.avisos.invitacionesRepetidas.filter((a) => a.marcarLeida)) {
    await avisos.updateOne({ _id: invitacion.actual }, { $set: { isRead: true, ...(invitacion.leidaEl ? { readAt: invitacion.leidaEl } : {}) } }, opciones);
  }
}

const client = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 5000 });
try {
  const db = client.db(DB);
  if (!produccionConfirmada(DB) && !await db.collection('_copia_meta').findOne({ origen: 'weprodu_production_integration' }, { projection: { _id: 1 } })) {
    throw new Error('Falta el manifiesto de la copia.');
  }
  const cruces = leerCruces();
  const idsDuplicados = cruces.map((c) => c.duplicado);
  const referencias = await revisarReferencias(db, idsDuplicados);
  const plan = await preparar(db, cruces, referencias);
  const pendientes = plan.filter((f) => !f.aplicado);
  const documentosPorColeccion = Object.fromEntries(documentosHistoricos.map((c) => [c, pendientes.reduce((n, f) => n + (f.trasladar ? f.historiales.get(c)?.length ?? 0 : 0), 0)]));
  if (aplicar && pendientes.length) {
    await asegurarIndicesPersonas(db);
    await client.withSession(async (session) => session.withTransaction(async () => {
      for (const f of await preparar(db, cruces, referencias, session)) if (!f.aplicado) await aplicarCruce(db, f, session);
    }));
  }
  if (aplicar) {
    const verificado = await preparar(db, cruces, await revisarReferencias(db, idsDuplicados));
    if (verificado.some((f) => !f.aplicado)) throw new Error('Quedaron cruces pendientes después de la aplicación.');
  }
  console.log(JSON.stringify({ base: DB, etapa: 'unificar-fichas-arca-1', modo: aplicar ? 'aplicación verificada' : 'simulación',
    crucesRevisados: plan.length, unificacionesPendientesAlInicio: pendientes.length, vinculosHistoricosPorTrasladar: pendientes.filter((f) => f.trasladar).length,
    vinculosOperativosConservados: plan.reduce((n, f) => n + f.vinculosOperativos, 0),
    eventosAuditoriaConservados: plan.reduce((n, f) => n + f.eventosDelVinculo, 0), documentosPorColeccion,
    avisosPorTrasladar: pendientes.reduce((n, f) => n + f.avisos.trasladar.length, 0),
    invitacionesRepetidasConservadasEnOrigen: plan.reduce((n, f) => n + f.avisos.invitacionesRepetidas.length, 0),
    nacimientosPendientes: plan.filter((f) => f.fechaNacimientoPendiente).length,
    contratosRepetidosPendientes: plan.filter((f) => f.contratoRepetidoPendiente).length }, null, 2));
} catch (error) {
  const e = error as Error & { codeName?: string; code?: string };
  console.error('Falló la unificación con ARCA.', e.name, e.codeName ?? e.code ?? (e.name === 'Error' ? e.message : ''));
  process.exitCode = 1;
} finally {
  await client.close();
}
