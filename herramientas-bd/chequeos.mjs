// Chequeos puntuales SOLO LECTURA. Uso: MONGO_URI=... DB=weprodu_production_integration node chequeos.mjs > chequeos.json
import { MongoClient } from 'mongodb';
const client = new MongoClient(process.env.MONGO_URI, { readPreference: 'secondaryPreferred' });
await client.connect();
const db = client.db(process.env.DB);
const C = (n) => db.collection(n);
const r = {};
const cnt = (n, f) => C(n).countDocuments(f);
const dups = async (n, key, match = {}) => {
  const g = await C(n).aggregate([{ $match: match }, { $group: { _id: key, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }, { $sort: { n: -1 } }]).toArray();
  return { grupos: g.length, docsDe_mas: g.reduce((s, x) => s + x.n - 1, 0), ej: g.slice(0, 4).map((x) => x._id) };
};
const run = async (k, f) => { try { r[k] = await f(); } catch (e) { r[k] = 'ERR ' + e.message; } };

// 1. Colecciones huérfanas
await run('signaturedocuments', async () => (await C('signaturedocuments').aggregate([{ $group: { _id: null, minC: { $min: '$createdAt' }, maxC: { $max: '$createdAt' }, maxSync: { $max: '$lastSyncedAt' }, tenants: { $addToSet: '$tenantId' } } }]).toArray())[0]);
for (const n of ['pdf_configs', 'project_pdf_configs']) await run(n, async () => (await C(n).find({}, { projection: { createdAt: 1, updatedAt: 1 } }).toArray()));

// 2. Campos deprecados que siguen en datos
const dep = {
  users: ['isActive', 'osId', 'metadata.osId', 'name', 'swift', 'metadata.swift', 'metadata.bancoReceptor', 'metadata.informacionBancariaAdicional', 'metadata.rutaImagen', 'metadata.inHouse', 'metadata.estadoId', 'metadata.empleado_id_reemplezado', 'positionId', 'turnos', 'metadata.visa', 'projectIds', 'metadata.projects', 'metadata.projectIds', 'clientIds', 'extraVacationDays', 'carryOverVacationDays'],
  tenants: ['userIds', 'billing', 'invoices', 'usage', 'subscription', 'domain', 'company.firmaRRHHUrl'],
  clients: ['costCenters', 'brief', 'ownerUserId', 'proyectos', 'assignedUsers', 'usuarios', 'brandKit', 'attachments'],
  contratos: ['data.afipActividad'],
  convenios: ['sindicatosAdicionalesIds', 'obraSocialId'],
  'obras-sociales': ['data.porDefecto'],
  'arca-sucursales': ['actividades'],
  projects: ['teamConfig.areaId', 'teamConfig.shiftId', 'turnos', 'assignedUsers', 'metadata.responsableId'],
  plantillas_equipo: ['contratoId', 'equipos.asignaciones.reemplazadoDePersonaId'],
  release: ['valoracionId'], roles_frame: ['valoracionId'],
  orders: ['requiereAccionFutura', 'category', 'futureActionId'],
  vacations_configs: ['contractRules.contractId'],
  order_general_configs: ['contractRules.contractId'],
  companies: ['obraSocialId', 'sedes', 'tenantId'],
  'users_&_projects': ['areaId', 'tenantId', 'contracts.areaId', 'contracts.shiftId', 'contracts.contratoKey', 'contracts.constanciaAfipRaw', 'contracts.contenidoCustomContrato'],
};
r.deprecados = {};
for (const [n, fs] of Object.entries(dep)) {
  r.deprecados[n] = { total: await cnt(n, {}) };
  for (const f of fs) r.deprecados[n][f] = await cnt(n, { [f]: { $exists: true } });
}

// 3. Solicitudes guardadas como User
await run('solicitudesUser', async () => ({
  isSolicitud: await cnt('users', { 'metadata.isSolicitud': true }),
  emailPending: await cnt('users', { email: /@pending\.com$/ }),
  porEstado: await C('users').aggregate([{ $match: { 'metadata.isSolicitud': true } }, { $group: { _id: '$metadata.solicitudStatus', n: { $sum: 1 } } }]).toArray(),
  activo: await C('users').aggregate([{ $group: { _id: '$metadata.activo', n: { $sum: 1 } } }]).toArray(),
}));

// 4. Duplicados que impiden índices únicos
await run('dup_companies_cuit', () => dups('companies', '$cuit'));
await run('dup_convenios_externalId', () => dups('convenios', '$externalId'));
for (const n of ['arca-actividades', 'arca-modalidades-contratacion', 'arca-modalidades-liquidacion', 'arca-tipos-servicio', 'arca-grupos-tipo-servicio', 'arca-situaciones-revista', 'arca-situaciones-baja', 'arca-puestos-desempenados', 'obras-sociales', 'sindicatos', 'bancos'])
  await run('dup_' + n + '_externalId', () => dups(n, '$externalId'));
await run('dup_bancos_dataid', () => dups('bancos', '$data.id'));
await run('dup_obras_dataid', () => dups('obras-sociales', '$data.id'));
await run('dup_paises_dataid', () => dups('paises_residencia', '$data.id'));
await run('dup_categorias_legacyId', () => dups('categorias', '$legacyId', { legacyId: { $ne: null } }));
await run('dup_infos_type_ext', () => dups('infos', { t: '$type', e: '$externalId' }));
await run('dup_contratosframe_dataid', () => dups('contratos-frame', '$data.id'));
await run('dup_rolesframe_ext', () => dups('roles_frame', '$externalId'));
await run('dup_modalidades_default', () => dups('modalidades', '$tenantId', { esDefault: true }));
await run('dup_valoraciones_default', () => dups('valoraciones', '$tenantId', { esDefault: true }));
await run('dup_terminos_vigente', () => dups('terminos_condiciones', '$tenantId', { vigente: true }));
await run('dup_arcadefaults', () => cnt('arcadefaults', {}));
await run('dup_calificaciones_key', () => dups('calificaciones', { t: '$tenantId', u: '$userProjectId', k: '$contratoKey' }));
await run('dup_users_cuit', () => dups('users', { t: '$tenantId', c: '$metadata.cuit' }, { 'metadata.cuit': { $nin: [null, ''] }, 'metadata.isSolicitud': { $ne: true } }));
await run('dup_centroscosto', () => dups('centros-costo', { e: '$empresaTangoId', i: '$idAuxiliar' }));
await run('centroscosto_idAux_repetido_entre_empresas', () => dups('centros-costo', '$idAuxiliar'));

// 5. Tipos de externalId / data.id mezclados en catálogos
r.tiposExternalId = {};
for (const n of ['arca-actividades', 'arca-tipos-servicio', 'obras-sociales', 'convenios', 'infos', 'clients', 'projects', 'contratos-frame', 'roles_frame', 'bancos'])
  r.tiposExternalId[n] = await C(n).aggregate([{ $group: { _id: { $type: '$externalId' }, n: { $sum: 1 } } }]).toArray();

// 6. users_&_projects: tamaño y contratos
await run('up_tamanos', async () => (await C('users_&_projects').aggregate([
  { $project: { s: { $bsonSize: '$$ROOT' }, nc: { $size: { $ifNull: ['$contracts', []] } } } },
  { $group: { _id: null, maxBytes: { $max: '$s' }, avgBytes: { $avg: '$s' }, maxContratos: { $max: '$nc' }, avgContratos: { $avg: '$nc' }, mas5: { $sum: { $cond: [{ $gt: ['$nc', 5] }, 1, 0] } }, sinContratos: { $sum: { $cond: [{ $eq: ['$nc', 0] }, 1, 0] } } } },
]).toArray())[0]);
await run('up_contratos_sin_key', async () => (await C('users_&_projects').aggregate([{ $unwind: '$contracts' }, { $group: { _id: null, total: { $sum: 1 }, sinKey: { $sum: { $cond: [{ $ifNull: ['$contracts.contratoKey', false] }, 0, 1] } } } }]).toArray())[0]);
await run('up_huerfanos', async () => (await C('users_&_projects').aggregate([
  { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u', pipeline: [{ $project: { _id: 1 } }] } },
  { $lookup: { from: 'projects', localField: 'projectId', foreignField: '_id', as: 'p', pipeline: [{ $project: { _id: 1 } }] } },
  { $group: { _id: null, sinUser: { $sum: { $cond: [{ $eq: [{ $size: '$u' }, 0] }, 1, 0] } }, sinProject: { $sum: { $cond: [{ $eq: [{ $size: '$p' }, 0] }, 1, 0] } } } },
]).toArray())[0]);
await run('up_dup_user_project', () => dups('users_&_projects', { u: '$userId', p: '$projectId' }));
await run('users_metadataProjects_rotos', async () => (await C('users').aggregate([
  { $match: { 'metadata.projects.0': { $exists: true } } }, { $unwind: '$metadata.projects' },
  { $lookup: { from: 'users_&_projects', localField: 'metadata.projects', foreignField: '_id', as: 'x', pipeline: [{ $project: { _id: 1 } }] } },
  { $group: { _id: null, refs: { $sum: 1 }, rotas: { $sum: { $cond: [{ $eq: [{ $size: '$x' }, 0] }, 1, 0] } } } },
]).toArray())[0]);
await run('projects_assignedUsers_vs_up', async () => (await C('projects').aggregate([
  { $project: { a: { $ifNull: ['$assignedUsers', []] } } },
  { $lookup: { from: 'users_&_projects', localField: '_id', foreignField: 'projectId', as: 'up', pipeline: [{ $project: { userId: 1 } }] } },
  { $project: { a: 1, up: '$up.userId' } },
  { $project: { soloEnAssigned: { $size: { $setDifference: ['$a', '$up'] } }, soloEnUP: { $size: { $setDifference: ['$up', '$a'] } } } },
  { $group: { _id: null, soloEnAssigned: { $sum: '$soloEnAssigned' }, soloEnUP: { $sum: '$soloEnUP' }, proyectosDistintos: { $sum: { $cond: [{ $gt: [{ $add: ['$soloEnAssigned', '$soloEnUP'] }, 0] }, 1, 0] } } } },
]).toArray())[0]);
await run('users_profiles_huerfanos', async () => (await C('users_profiles').aggregate([{ $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u', pipeline: [{ $project: { _id: 1 } }] } }, { $match: { u: { $size: 0 } } }, { $count: 'n' }]).toArray())[0] ?? { n: 0 });

// 7. Tenants / infos
await run('tenants', async () => (await C('tenants').find({}, { projection: { name: 1, slug: 1, nUsers: { $size: { $ifNull: ['$userIds', []] } } } }).toArray()));
await run('users_por_tenant', async () => C('users').aggregate([{ $group: { _id: '$tenantId', n: { $sum: 1 } } }]).toArray());
await run('infos_estado_con_tenant', async () => ({ conTenant: await cnt('infos', { type: 'estado-empleado', tenantId: { $exists: true } }), total: await cnt('infos', { type: 'estado-empleado' }) }));
await run('infos_tipos', async () => C('infos').aggregate([{ $group: { _id: '$type', n: { $sum: 1 } } }, { $sort: { n: -1 } }]).toArray());
await run('nullTenant', async () => ({ contratos_anulados: await cnt('contratos_anulados', { tenantId: null }), historial_equipo: await cnt('historial_equipo', { tenantId: null }) }));

// 8. Fechas: string vs date para el mismo concepto
await run('fechas_users', async () => ({
  hireDate_tipo: await C('users').aggregate([{ $group: { _id: { $type: '$hireDate' }, n: { $sum: 1 } } }]).toArray(),
  fechaAlta_tipo: await C('users').aggregate([{ $group: { _id: { $type: '$metadata.fechaAlta' }, n: { $sum: 1 } } }]).toArray(),
  fechaAlta_malformada: await cnt('users', { 'metadata.fechaAlta': { $type: 'string', $not: /^\d{4}-\d{2}-\d{2}/, $ne: '' } }),
}));
await run('fechas_contratos_malformadas', async () => (await C('users_&_projects').aggregate([{ $unwind: '$contracts' }, { $match: { 'contracts.fecha_alta_contrato': { $type: 'string', $not: /^\d{4}-\d{2}-\d{2}$/ } } }, { $group: { _id: '$contracts.fecha_alta_contrato', n: { $sum: 1 } } }, { $limit: 10 }]).toArray()));

// 9. Uso de índices (desde el último reinicio del nodo)
// 10. Tamaños extremos
await run('max_doc', async () => {
  const o = {};
  for (const n of ['recibos_sueldo_lotes', 'arca_altas_logs', 'tenants', 'arca_catalogo_lecturas', 'contratos-frame', 'publicaciones-paritaria'])
    o[n] = (await C(n).aggregate([{ $project: { s: { $bsonSize: '$$ROOT' } } }, { $group: { _id: null, max: { $max: '$s' } } }]).toArray())[0]?.max;
  return o;
});
await run('notifications', async () => ({ leidas: await cnt('notifications', { isRead: true }), total: await cnt('notifications', {}), masVieja: (await C('notifications').find().sort({ createdAt: 1 }).limit(1).toArray())[0]?.createdAt }));
await run('relaciones_laborales_arca', async () => ({ porTenant: await C('relaciones_laborales_arca').aggregate([{ $group: { _id: '$tenantId', n: { $sum: 1 } } }]).toArray() }));

console.log(JSON.stringify(r, null, 1));
await client.close();
