import { isDeepStrictEqual } from 'node:util';
import { MongoClient, ObjectId } from 'mongodb';

const { MONGO_URI, DB } = process.env;
const args = process.argv.slice(2);
if (!MONGO_URI || !DB || new Set(args).size !== args.length || args.some((arg) => !['--aplicar', '--detalles'].includes(arg))) {
  console.error('Uso: MONGO_URI=… DB=… node migrar-solicitudes.mjs [--aplicar] [--detalles]');
  process.exit(1);
}

const aplicar = args.includes('--aplicar');
const estados = new Set(['pendiente', 'aprobada', 'rechazada', 'cancelada']);
const camposContrato = [
  'roleFrameId', 'rolesFrameIds', 'roles_frame', 'categoriaSatId', 'tipoImpositivo', 'nombre_contrato',
  'startDate', 'dueDate', 'workdaysCount', 'workdaysCalculated', 'workdaysOverridden',
  'workdaysOverrideReason', 'workdaysOverrideNote', 'diasPorSemana', 'diasSemana', 'fechasTrabajadas',
  'diasRotativos', 'schedule', 'dailyRate', 'areaShiftAssignments', 'empresaContratoId', 'modalidadId',
  'sedeId', 'convenioId', 'sindicatoIds', 'isReplacement', 'empleado_id_reemplezado', 'replacedUserId',
  'motivoReemplazoId', 'comentarios',
];
const camposHistorial = {
  creadaPor: 'solicitudCreadaPor', motivoRechazo: 'solicitudMotivoRechazo', rechazadaPor: 'solicitudRechazadaPor',
  rechazadaEl: 'solicitudRechazadaEl', reenviada: 'solicitudReenviada', revision: 'solicitudRevision',
};
const camposSolicitud = ['esRenovacion', 'renovacionDe', 'avisosSuperposicion', 'loteId', 'plantillaEquipoId', 'loteNombre'];

const array = (valor) => Array.isArray(valor) ? valor : [];
const id = (valor) => {
  if (valor instanceof ObjectId) return valor.toHexString();
  if (typeof valor === 'string' && /^[\da-f]{24}$/i.test(valor)) return valor.toLowerCase();
  return null;
};
const aObjectId = (valor) => id(valor) ? new ObjectId(id(valor)) : null;
const presente = (valor) => valor != null && valor !== '';
const correoProvisorio = (user) => typeof user.email === 'string' && /^solicitud_.+@pending\.com$/i.test(user.email);
const tieneMarca = (user) => user.metadata?.isSolicitud === true || presente(user.metadata?.solicitudStatus) || correoProvisorio(user);
const campos = (origen, nombres) => Object.fromEntries(nombres.filter((nombre) => Object.hasOwn(origen, nombre)).map((nombre) => [nombre, origen[nombre]]));

// Cada referencia conserva su documento y posición para que se pueda revisar en el origen.
const origenes = [
  { nombre: 'users_&_projects', campos: { 'contracts.solicitudId': 1, 'contracts.contratoKey': 1 }, refs: (d) => array(d.contracts).map((c, posicion) => ({ solicitud: c?.solicitudId, contratoKey: c?.contratoKey, posicion })) },
  { nombre: 'contratos_anulados', campos: { 'contrato.solicitudId': 1, contratoKey: 1, origen: 1 }, refs: (d) => [{ solicitud: d.contrato?.solicitudId, contratoKey: d.contratoKey, origen: d.origen }] },
  { nombre: 'lotes_contratacion', campos: { solicitudIds: 1 }, refs: (d) => array(d.solicitudIds).map((solicitud, posicion) => ({ solicitud, posicion })) },
  { nombre: 'renovaciones_contrato', campos: { solicitudId: 1 }, refs: (d) => [{ solicitud: d.solicitudId }] },
  { nombre: 'calificaciones', campos: { solicitudId: 1 }, refs: (d) => [{ solicitud: d.solicitudId }] },
  { nombre: 'planes_vacaciones', campos: { 'reemplazos.solicitudId': 1, 'reemplazos.userId': 1 }, refs: (d) => array(d.reemplazos).map((r, posicion) => ({ solicitud: r?.solicitudId, personaId: r?.userId, posicion })) },
  { nombre: 'notifications', filtro: { type: { $in: ['solicitud_nueva', 'solicitud_aprobada', 'solicitud_rechazada', 'solicitud_cancelada', 'solicitud_reabierta'] } }, campos: { refId: 1 }, refs: (d) => [{ solicitud: d.refId }] },
];

async function leerReferencias(db, opciones, proyectos) {
  const referencias = [];
  for (const { nombre, campos: adicionales, filtro = {}, refs } of origenes) {
    const proyeccion = { tenantId: 1, projectId: 1, ...adicionales };
    // En notificaciones, userId es el destinatario del aviso.
    if (nombre !== 'notifications') proyeccion.userId = 1;
    for await (const doc of db.collection(nombre).find(filtro, { ...opciones, projection: proyeccion })) {
      const projectId = id(doc.projectId);
      const tenantProyecto = proyectos.get(projectId);
      const tenantDoc = id(doc.tenantId);
      const tenantInvalido = (presente(doc.tenantId) && !tenantDoc) || (tenantDoc && tenantProyecto && tenantDoc !== tenantProyecto);
      for (const { solicitud, personaId = doc.userId, ...detalle } of refs(doc)) {
        if (!presente(solicitud)) continue;
        referencias.push({ coleccion: nombre, documentoId: doc._id, solicitudId: id(solicitud),
          tenantId: tenantInvalido ? null : tenantDoc ?? tenantProyecto ?? null, projectId, personaId: id(personaId), ...detalle });
      }
    }
  }
  return referencias;
}

function prepararSolicitud(user, estado, tenantId, referencias, personas, proyectos) {
  const m = user.metadata ?? {};
  const problemas = [];
  const proyectosPropuestos = array(m.projectIds);
  const proyectosOrigen = proyectosPropuestos.length ? proyectosPropuestos.map(id) : referencias.map((r) => r.projectId).filter(Boolean);
  const projectIds = [...new Set(proyectosOrigen)];
  const [projectId] = projectIds;
  const proyectoValido = projectIds.length === 1 && projectId && proyectos.get(projectId) === tenantId
    && referencias.every((r) => !r.projectId || r.projectId === projectId);
  if (!proyectoValido) problemas.push('proyecto_pendiente');

  const personasReferidas = [...new Set(referencias.map((r) => r.personaId).filter(Boolean))];
  const personaExplicita = presente(m.solicitudUserId);
  const personaId = personaExplicita ? id(m.solicitudUserId) : personasReferidas.length === 1 ? personasReferidas[0] : null;
  const persona = personas.get(personaId);
  const personaCoincide = persona && id(persona.tenantId) === tenantId && personasReferidas.every((referida) => referida === personaId);
  const mismaPersonaAprobada = personaId === id(user._id) && estado === 'aprobada' && personasReferidas.includes(personaId);
  // Una solicitud que se convirtió en ficha puede compartir su _id con la persona de destino.
  const personaValida = personaCoincide && (mismaPersonaAprobada ||
    (personaId !== id(user._id) && persona.metadata?.isSolicitud !== true && !correoProvisorio(persona)));
  if (!personaValida) problemas.push('persona_pendiente');

  const contratoPropuesto = campos(m, camposContrato);
  if (Object.hasOwn(m, 'contratoId')) contratoPropuesto.tipoContratoId = aObjectId(m.contratoId);
  if (presente(m.contratoId) && !contratoPropuesto.tipoContratoId) problemas.push('tipo_contrato_invalido');

  return { problemas, documento: {
    _id: user._id,
    tenantId: new ObjectId(tenantId),
    estado,
    projectId: proyectoValido ? new ObjectId(projectId) : null,
    personaId: personaValida ? new ObjectId(personaId) : null,
    nombre: m.fullName || [user.firstName, user.lastName].filter(Boolean).join(' '),
    contratoPropuesto,
    historial: Object.fromEntries(Object.entries(camposHistorial).filter(([, origen]) => Object.hasOwn(m, origen)).map(([campo, origen]) => [campo, m[origen]])),
    ...campos(m, camposSolicitud),
    ...campos(user, ['createdAt', 'updatedAt']),
    migracion: { origen: 'users', version: 'solicitudes-1', ...campos(m, ['isSolicitud', 'solicitudStatus', 'solicitudUserId', 'projectIds', 'contratoId']) },
  } };
}

async function planificar(db, session) {
  const opciones = { session, promoteValues: false };
  const nombresMeta = [...camposContrato, ...Object.values(camposHistorial), ...camposSolicitud,
    'fullName', 'isSolicitud', 'solicitudStatus', 'solicitudUserId', 'projectIds', 'contratoId'];
  const projection = { tenantId: 1, email: 1, firstName: 1, lastName: 1, createdAt: 1, updatedAt: 1,
    ...Object.fromEntries(nombresMeta.map((nombre) => [`metadata.${nombre}`, 1])) };
  const usuarios = await db.collection('users').find({}, { ...opciones, projection }).sort({ _id: 1 }).toArray();
  const personas = new Map(usuarios.filter((u) => id(u._id)).map((u) => [id(u._id), u]));
  const proyectos = new Map((await db.collection('projects').find({}, { ...opciones, projection: { tenantId: 1 } }).toArray())
    .map((doc) => [id(doc._id), id(doc.tenantId)]));
  const referencias = await leerReferencias(db, opciones, proyectos);
  const porSolicitud = new Map();
  for (const ref of referencias) {
    if (!ref.solicitudId) continue;
    if (!porSolicitud.has(ref.solicitudId)) porSolicitud.set(ref.solicitudId, []);
    porSolicitud.get(ref.solicitudId).push(ref);
  }

  const documentos = [];
  const casos = [];
  for (const user of usuarios) {
    const refs = porSolicitud.get(id(user._id)) ?? [];
    if (!tieneMarca(user) && refs.length === 0) continue;
    const tenantId = id(user.tenantId);
    const m = user.metadata ?? {};
    const estado = estados.has(m.solicitudStatus) ? m.solicitudStatus : !presente(m.solicitudStatus) && m.isSolicitud === true ? 'pendiente' : null;
    const caso = { solicitudId: user._id, tenantId, referencias: refs };
    if (!tenantId || !(user._id instanceof ObjectId) || !estado) {
      const motivo = !tenantId || !(user._id instanceof ObjectId) ? 'origen_sin_identidad_valida' : 'origen_sin_estado_confirmado';
      casos.push({ ...caso, motivo });
      continue;
    }
    const refsMismoTenant = refs.filter((ref) => ref.tenantId === tenantId);
    const { documento, problemas } = prepararSolicitud(user, estado, tenantId, refsMismoTenant, personas, proyectos);
    documentos.push(documento);
    for (const motivo of problemas) casos.push({ ...caso, motivo });
    const contratos = refsMismoTenant.filter((ref) => ref.coleccion === 'users_&_projects');
    if (contratos.length > 1) casos.push({ ...caso, motivo: 'varios_contratos_embebidos', referencias: contratos });
  }

  const destinoPorId = new Map(documentos.map((doc) => [id(doc._id), id(doc.tenantId)]));
  const resumenReferencias = {};
  for (const ref of referencias) {
    const migrada = destinoPorId.get(ref.solicitudId);
    let resultado = 'misma_solicitud_y_tenant';
    if (!ref.solicitudId) resultado = 'id_invalido';
    else if (!personas.has(ref.solicitudId)) resultado = 'origen_ausente';
    else if (!migrada) resultado = 'origen_pendiente';
    else if (!ref.tenantId) resultado = 'tenant_no_verificado';
    else if (migrada !== ref.tenantId) resultado = 'otro_tenant';
    const conteo = resumenReferencias[ref.coleccion] ??= {};
    conteo[resultado] = (conteo[resultado] ?? 0) + 1;
    if (resultado !== 'misma_solicitud_y_tenant') casos.push({ motivo: resultado, ...ref });
  }
  return { documentos, casos, resumenReferencias, totalUsuarios: usuarios.length };
}

async function compararDestino(destino, documentos, opciones = {}) {
  const faltantes = [];
  const conflictos = [];
  for (let i = 0; i < documentos.length; i += 500) {
    const lote = documentos.slice(i, i + 500);
    const existentes = new Map((await destino.find({ _id: { $in: lote.map((doc) => doc._id) } }, { promoteValues: false, ...opciones }).toArray())
      .map((doc) => [id(doc._id), doc]));
    for (const doc of lote) {
      const existente = existentes.get(id(doc._id));
      if (!existente) faltantes.push(doc);
      else if (!isDeepStrictEqual(doc, existente)) conflictos.push({ motivo: 'destino_distinto', solicitudId: doc._id, tenantId: doc.tenantId });
    }
  }
  return { faltantes, conflictos };
}

const client = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 5000 });
try {
  const db = client.db(DB);
  const destino = db.collection('solicitudes');
  const { plan, comparacion } = await client.withSession({ snapshot: true }, async (session) => {
    const plan = await planificar(db, session);
    return { plan, comparacion: await compararDestino(destino, plan.documentos, { session }) };
  });
  const informe = { base: DB, etapa: 'solicitudes-1', modo: aplicar ? 'aplicación' : 'simulación', usuariosRevisados: plan.totalUsuarios,
    solicitudesPorTenant: {}, referenciasPorColeccion: plan.resumenReferencias, casosPorMotivo: {},
    referenciasSinOrigenDistintas: new Set(plan.casos.filter((c) => c.motivo === 'origen_ausente').map((c) => c.solicitudId)).size,
    previstas: plan.documentos.length, faltantesAntes: comparacion.faltantes.length, insertadas: 0 };
  const casos = [...plan.casos, ...comparacion.conflictos];
  for (const doc of plan.documentos) {
    const porEstado = informe.solicitudesPorTenant[id(doc.tenantId)] ??= {};
    porEstado[doc.estado] = (porEstado[doc.estado] ?? 0) + 1;
  }
  if (comparacion.conflictos.length) {
    process.exitCode = 1;
  } else if (aplicar) {
    for (let i = 0; i < comparacion.faltantes.length; i += 500) {
      const lote = comparacion.faltantes.slice(i, i + 500);
      const resultado = await destino.bulkWrite(lote.map(({ _id, ...campos }) => ({
        updateOne: { filter: { _id }, update: { $setOnInsert: campos }, upsert: true },
      })));
      informe.insertadas += resultado.upsertedCount;
    }
    const verificacion = await compararDestino(destino, plan.documentos);
    casos.push(...verificacion.conflictos);
    informe.verificadas = plan.documentos.length - verificacion.faltantes.length - verificacion.conflictos.length;
    if (informe.verificadas !== plan.documentos.length) process.exitCode = 1;
  }
  for (const { motivo } of casos) informe.casosPorMotivo[motivo] = (informe.casosPorMotivo[motivo] ?? 0) + 1;
  if (args.includes('--detalles')) informe.casos = casos;
  console.log(JSON.stringify(informe, null, 2));
} catch (error) {
  console.error('Falló la etapa solicitudes-1.', error.name, error.codeName ?? error.code ?? '');
  process.exitCode = 1;
} finally {
  await client.close();
}
