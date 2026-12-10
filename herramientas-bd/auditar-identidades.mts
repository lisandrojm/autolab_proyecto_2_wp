import { MongoClient, ObjectId, type Db, type Document } from 'mongodb';
import { cuitEsValido, PREFIJOS_CUIT } from '../server/src/compartido/cuit.ts';

const { MONGO_URI, DB } = process.env;
if (!MONGO_URI || !DB || DB === 'weprodu_production_integration' || process.argv.length !== 2) {
  console.error('Uso: MONGO_URI=… DB=weprodu_propuesta node auditar-identidades.mts > informe-privado.json');
  process.exit(1);
}

type Uso = 'persona' | 'autoría' | 'conducción' | 'accesoCliente' | 'avisos';
type TipoCuit = 'válido' | 'faltante' | 'relleno' | 'longitud' | 'prefijo' | 'dígito verificador';
type Referencia = {
  uso: Uso; coleccion: string; campo: string; id: string; tenant: string | null;
  mismoTenant: boolean | null; proyecto?: string; detalle?: unknown;
};

// Los campos `userId` tienen significados distintos en cada colección.
const referenciasPorColeccion: Record<string, Partial<Record<Uso, string[]>>> = {
  'users_&_projects': { persona: ['userId'], autoría: ['contracts.obraSocialAplicadaPor', 'contracts.contenidoCustomEditadoPor', 'contracts.sinCuitValidacion.documentos.cargadoPor', 'contracts.sinCuitValidacion.validadoPor'] },
  contratos_anulados: { persona: ['userId'], autoría: ['anuladoPor', 'contrato.obraSocialAplicadaPor', 'contrato.contenidoCustomEditadoPor'] },
  solicitudes: { persona: ['personaId', 'contratoPropuesto.replacedUserId'], autoría: ['historial.creadaPor', 'historial.rechazadaPor'] },
  projects: { persona: ['assignedUsers', 'teamConfig.userId'], conducción: ['coordinatorAssignments.userId'], autoría: ['createdBy', 'teamConfig.updatedBy'] },
  clients: { accesoCliente: ['assignedUsers', 'usuarios.userId'], autoría: ['createdBy'] },
  requests: { persona: ['attendance.employeeId', 'attendance.replacementId'], autoría: ['userId'] },
  orders: { persona: ['userId'], autoría: ['preApprovedBy', 'approvedBy', 'signedBy', 'documents.uploadedBy'] },
  vacations: { persona: ['userId'], autoría: ['approvedBy', 'preApprovedBy', 'signedBy', 'aprobaciones.supervisor.userId', 'aprobaciones.coordinador.userId', 'rechazo.userId', 'recordatorios.porUserId'], conducción: ['cadena.proyectos.supervisores', 'cadena.proyectos.coordinadores'] },
  users_profiles: { persona: ['userId'] },
  user_order_balances: { persona: ['userId'] },
  user_vacation_balances: { persona: ['userId'] },
  recibos_sueldo_enviados: { persona: ['userId'], autoría: ['enviadoPor'] },
  recibos_sueldo_lotes: { persona: ['recibos.userId'], autoría: ['subidoPor'] },
  campanias_vacaciones: { autoría: ['creadaPor', 'lanzadaPor', 'cerradaPor', 'cambiosDeTipos.porUserId'] },
  invitaciones_vacaciones: { persona: ['userId'], autoría: ['historial.porUserId', 'recordatorios.porUserId'] },
  planes_vacaciones: { persona: ['equipo.userId', 'items.userId', 'reemplazos.userId', 'reemplazos.cubreA.userId'], autoría: ['creadoPor', 'enviadoPor', 'items.aprobadoPor', 'items.rechazadoPor', 'reemplazos.creadoPor'] },
  lotes_contratacion: { autoría: ['creadoPor'] },
  calificaciones: { persona: ['userId'], autoría: ['calificadoPor'] },
  renovaciones_contrato: { persona: ['userId'], autoría: ['decididoPor'] },
  documentos_generados: { persona: ['userId'] },
  historial_equipo: { persona: ['userId'], autoría: ['por'] },
  constancias_arca: { persona: ['userId'] },
  arca_altas_logs: { autoría: ['usuarioId'] },
  arca_verificaciones_altas: { autoría: ['usuarioId'] },
  arca_obras_sociales_logs: { autoría: ['usuarioId'] },
  notifications: { avisos: ['userId'] },
  'registro-links': { autoría: ['createdBy'] },
  users: { autoría: ['metadata.registro.invitadoPor', 'metadata.solicitudCreadaPor', 'metadata.solicitudRechazadaPor'] },
};

const lista = <T,>(valor: T[] | undefined) => Array.isArray(valor) ? valor : [];
const digitos = (valor: unknown) => String(valor ?? '').replace(/\D/g, '');
const documentoNormalizado = (valor: unknown) => digitos(valor).replace(/^0+/, '');
const id = (valor: unknown) => valor instanceof ObjectId ? valor.toHexString() :
  typeof valor === 'string' && /^[a-f\d]{24}$/i.test(valor) ? valor.toLowerCase() : null;
const clave = (tenant: unknown, valor: string) => `${id(tenant)}/${valor}`;
const nombreDe = (u: Document) => u.metadata?.fullName || [u.firstName || u.metadata?.nombre, u.lastName || u.metadata?.apellido].filter(Boolean).join(' ') || u.name || '';
const compararNombre = (nombre: string) => String(nombre).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').sort().join(' ');

function clasificarCuit(original: unknown): TipoCuit {
  if (!String(original ?? '').trim()) return 'faltante';
  const normalizado = digitos(original);
  if (cuitEsValido(normalizado)) return 'válido';
  if (normalizado.length !== 11) return 'longitud';
  if (/^(\d)\1{10}$/.test(normalizado)) return 'relleno';
  return PREFIJOS_CUIT.includes(normalizado.slice(0, 2)) ? 'dígito verificador' : 'prefijo';
}

function valoresEn(origen: unknown, ruta: string[]): unknown[] {
  if (Array.isArray(origen)) return origen.flatMap((item) => valoresEn(item, ruta));
  if (!ruta.length) return [origen];
  if (!origen || typeof origen !== 'object') return [];
  const [campo, ...resto] = ruta;
  return valoresEn((origen as Document)[campo], resto);
}

async function leerReferencias(db: Db, candidatos: Document[], usuarios: Document[], proyectos: Map<string | null, Document>) {
  const porId = new Map<string | null, { usuario: Document; refs: Referencia[] }>(candidatos.map((usuario) => [id(usuario._id), { usuario, refs: [] }]));
  const variantes = candidatos.flatMap((u) => [u._id, String(u._id)]);
  if (!variantes.length) return porId;

  function registrar(usuarioId: string | null, entrada: Omit<Referencia, 'mismoTenant'>) {
    const candidato = porId.get(usuarioId);
    if (candidato) candidato.refs.push({ ...entrada, mismoTenant: entrada.tenant ? entrada.tenant === id(candidato.usuario.tenantId) : null });
  }

  for (const [coleccion, definiciones] of Object.entries(referenciasPorColeccion)) {
    const campos = (Object.entries(definiciones) as [Uso, string[]][]).flatMap(([uso, rutas]) => rutas.map((campo) => ({ uso, campo, ruta: campo.split('.') })));
    const filtro = { $or: campos.map(({ campo }) => ({ [campo]: { $in: variantes } })) };
    const projection = { tenantId: 1, projectId: 1, ...Object.fromEntries(campos.map(({ campo }) => [campo, 1])),
      ...(coleccion === 'clients' ? { name: 1, 'usuarios.permiso': 1 } : {}),
      ...(coleccion === 'constancias_arca' ? { cuil: 1, estado: 1, presentadaEl: 1 } : {}) };
    for await (const doc of db.collection(coleccion).find(filtro, { projection })) {
      const proyecto = proyectos.get(id(coleccion === 'projects' ? doc._id : doc.projectId));
      const tenant = id(doc.tenantId) ?? id(proyecto?.tenantId);
      for (const { uso, campo, ruta } of campos) {
        for (const usuarioId of new Set(valoresEn(doc, ruta).map(id))) {
          if (!usuarioId) continue;
          const entrada: Omit<Referencia, 'mismoTenant'> = { uso, coleccion, campo, id: String(doc._id), tenant };
          if (proyecto) entrada.proyecto = proyecto.name;
          if (coleccion === 'clients' && uso === 'accesoCliente') {
            entrada.detalle = { cliente: doc.name, permisos: campo === 'usuarios.userId'
              ? lista<Document>(doc.usuarios).filter((u) => id(u.userId) === usuarioId).map((u) => u.permiso) : [] };
          }
          if (coleccion === 'constancias_arca') entrada.detalle = { cuil: doc.cuil, estado: doc.estado, presentadaEl: doc.presentadaEl };
          registrar(usuarioId, entrada);
        }
      }
    }
  }

  // Proyectos históricos guardan el responsable como legajo FRAME en vez de ObjectId.
  for (const proyecto of proyectos.values()) {
    const legajo = Number(proyecto.metadata?.responsableId);
    const tenant = id(proyecto.tenantId);
    if (!tenant || !(legajo > 0)) continue;
    const coincidencias = usuarios.filter((u) => id(u.tenantId) === tenant && Number(u.metadata?.id) === legajo);
    for (const u of coincidencias) registrar(id(u._id), { uso: 'conducción', coleccion: 'projects', campo: 'metadata.responsableId',
      id: String(proyecto._id), tenant, proyecto: proyecto.name, detalle: { legajo, coincidencias: coincidencias.length } });
  }
  return porId;
}

const client = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 5000 });
try {
  const db = client.db(DB);
  const copia = await db.collection('_copia_meta').findOne({}, { projection: { origen: 1, fecha: 1, snapshot: 1, proyeccion: 1 } });
  const [coleccionSolicitudes] = await db.listCollections({ name: 'solicitudes' }, { nameOnly: true }).toArray();
  if (!copia || !coleccionSolicitudes) throw new Error('La base debe contener el manifiesto de copia y la colección solicitudes.');

  const [usuarios, solicitudes, proyectos, roles, links, personasMigradas, cuentasSistema] = await Promise.all([
    db.collection('users').find({}, { projection: { tenantId: 1, email: 1, firstName: 1, lastName: 1, name: 1, isSystem: 1, roles: 1,
      clientIds: 1, lastLoginAt: 1, 'metadata.cuit': 1, 'metadata.documento': 1, 'metadata.fullName': 1, 'metadata.nombre': 1, 'metadata.apellido': 1,
      'metadata.activo': 1, 'metadata.id': 1, 'metadata.registro.linkId': 1, 'metadata.registro.registradoAt': 1, 'metadata.fechaNac': 1,
      'metadata.sinCuit': 1, 'metadata.nombreValidadoArcaAt': 1, 'metadata.tipoDocumentoId': 1 } }).toArray(),
    db.collection('solicitudes').find({}, { projection: { personaId: 1 } }).toArray(),
    db.collection('projects').find({}, { projection: { name: 1, tenantId: 1, 'metadata.responsableId': 1 } }).toArray(),
    db.collection('roles').find({}, { projection: { name: 1, tenantId: 1, isDefault: 1, permissions: 1 } }).toArray(),
    db.collection('registro-links').find({}, { projection: { tenantId: 1, active: 1, expiresAt: 1 } }).toArray(),
    db.collection('personas').find({}, { projection: { tenantId: 1, origenIds: 1 } }).toArray(),
    db.collection('usuarios').find({ isSystem: true, personaId: { $type: 'null' } }, { projection: { tenantId: 1 } }).toArray(),
  ]);
  const idsSoloSolicitud = new Set(solicitudes.filter((s) => id(s._id) !== id(s.personaId)).map((s) => id(s._id)));
  const fichasUnificadas = new Set(personasMigradas.flatMap((p) => lista<unknown>(p.origenIds)
    .filter((origenId) => id(origenId) && id(origenId) !== id(p._id)).map((origenId) => clave(p.tenantId, id(origenId)!))));
  const cuentasConExcepcion = new Set(cuentasSistema.map((u) => clave(u.tenantId, id(u._id)!)));
  const resueltas = { fichasUnificadas: 0, cuentasSistemaSinPersona: 0 };
  const fichas = usuarios.filter((u) => {
    const userId = id(u._id);
    if (!userId || idsSoloSolicitud.has(userId)) return false;
    const identidad = clave(u.tenantId, userId);
    if (fichasUnificadas.has(identidad)) { resueltas.fichasUnificadas++; return false; }
    if (u.isSystem === true && cuentasConExcepcion.has(identidad)) { resueltas.cuentasSistemaSinPersona++; return false; }
    return true;
  });
  const porCuit = new Map<string, Document[]>();
  const sinCuitValido = [];
  for (const u of fichas) {
    const estado = clasificarCuit(u.metadata?.cuit);
    if (estado !== 'válido') { sinCuitValido.push({ estado, u }); continue; }
    const k = clave(u.tenantId, digitos(u.metadata.cuit));
    const grupo = porCuit.get(k) ?? [];
    grupo.push(u);
    porCuit.set(k, grupo);
  }
  const duplicados = [...porCuit.values()].filter((grupo) => grupo.length > 1);
  const candidatos = [...duplicados.flat(), ...sinCuitValido.map(({ u }) => u)];
  const porProyecto = new Map(proyectos.map((p) => [id(p._id), p]));
  const porRol = new Map(roles.map((r) => [id(r._id), r]));
  const porLink = new Map(links.map((l) => [id(l._id), l]));
  const refs = await leerReferencias(db, candidatos, usuarios, porProyecto);
  const arca = await db.collection('relaciones_laborales_arca').aggregate<{ _id: { tenant: ObjectId; cuil: string; nombre: string }; relaciones: number }>([
    { $group: { _id: { tenant: '$tenantId', cuil: '$cuil', nombre: '$apellidoNombre' }, relaciones: { $sum: 1 } } },
  ]).toArray();

  function detalleDe(u: Document) {
    const m = u.metadata ?? {};
    const roles = lista<unknown>(u.roles).map((valor) => {
      const rol = porRol.get(id(valor));
      return { id: String(valor), nombre: rol?.name ?? null, porDefecto: rol?.isDefault ?? null,
        mismoTenant: rol ? id(rol.tenantId) === id(u.tenantId) : null, permisos: rol?.permissions ?? [] };
    });
    const referencias = refs.get(id(u._id))?.refs ?? [];
    const link = porLink.get(id(m.registro?.linkId));
    return { id: String(u._id), tenant: id(u.tenantId), nombre: nombreDe(u), email: u.email, documento: m.documento, tipoDocumentoId: m.tipoDocumentoId,
      cuitGuardado: m.cuit, fechaNacimiento: m.fechaNac, legajoFrame: m.id, sistema: u.isSystem === true, habilitada: m.activo === true,
      ultimoIngreso: u.lastLoginAt, registroCompletado: m.registro?.registradoAt, roles,
      marcadoSinCuit: m.sinCuit === true, nombreValidadoArcaEl: m.nombreValidadoArcaAt,
      registroLink: link ? { id: link._id, activo: link.active, vence: link.expiresAt, mismoTenant: id(link.tenantId) === id(u.tenantId) } : m.registro?.linkId,
      clientesEnFicha: lista<unknown>(u.clientIds).map(String), referencias };
  }

  function coincidencias(u: Document) {
    const doc = documentoNormalizado(u.metadata?.documento);
    const nombre = compararNombre(nombreDe(u));
    return fichas.flatMap((otra) => {
      if (id(otra._id) === id(u._id) || id(otra.tenantId) !== id(u.tenantId)) return [];
      const porDocumento = doc.length >= 7 && documentoNormalizado(otra.metadata?.documento) === doc;
      const porNombre = !!nombre && compararNombre(nombreDe(otra)) === nombre;
      if (!porDocumento && !porNombre) return [];
      return [{ id: String(otra._id), nombre: nombreDe(otra), documentoCoincide: porDocumento, nombreCoincide: porNombre,
        cuitValido: cuitEsValido(digitos(otra.metadata?.cuit)) ? otra.metadata.cuit : null }];
    });
  }

  function coincidenciasArca(u: Document) {
    const doc = documentoNormalizado(u.metadata?.documento);
    const nombre = compararNombre(nombreDe(u));
    return arca.flatMap(({ _id: fila, relaciones }) => {
      const cuil = digitos(fila.cuil);
      if (id(fila.tenant) !== id(u.tenantId) || !cuitEsValido(cuil)) return [];
      const coincideDocumento = doc.length >= 7 && documentoNormalizado(cuil.slice(2, 10)) === doc;
      const coincideNombre = !!nombre && compararNombre(fila.nombre) === nombre;
      if (!coincideDocumento && !coincideNombre) return [];
      const fichasConEseCuit = (porCuit.get(clave(u.tenantId, cuil)) ?? []).map((ficha) => String(ficha._id));
      return [{ cuil, nombre: fila.nombre, relaciones, coincideDocumento, coincideNombre, fichasConEseCuit }];
    });
  }

  const conteosCUIT = Object.fromEntries(sinCuitValido.map(({ estado }) => [estado, 0]));
  for (const { estado } of sinCuitValido) conteosCUIT[estado]++;
  const segundosSnapshot = copia.snapshot?.getHighBitsUnsigned?.();
  console.log(JSON.stringify({ base: DB, origen: copia.origen, fechaCopia: copia.fecha,
    corte: segundosSnapshot ? new Date(segundosSnapshot * 1000) : null, proyeccion: copia.proyeccion ?? null,
    usuariosLeidos: usuarios.length, fichasRevisadas: fichas.length, solicitudesExcluidas: usuarios.filter((u) => idsSoloSolicitud.has(id(u._id))).length, resueltas,
    resumen: { gruposDuplicados: duplicados.length, fichasDuplicadas: duplicados.flat().length, sinCuitValido: conteosCUIT },
    coleccionesConsultadas: [...Object.keys(referenciasPorColeccion), 'relaciones_laborales_arca'],
    duplicados: duplicados.map((grupo) => ({ tenant: id(grupo[0].tenantId), cuit: digitos(grupo[0].metadata.cuit), fichas: grupo.map(detalleDe) })),
    sinCuitValido: sinCuitValido.map(({ estado, u }) => ({ estado, ...detalleDe(u), coincidencias: coincidencias(u), coincidenciasArca: coincidenciasArca(u) })),
  }, null, 2));
} catch (error) {
  const e = error as Error & { codeName?: string; code?: string };
  console.error('Falló la auditoría de identidades.', e.name, e.codeName ?? e.code ?? (e.message.startsWith('La base debe') ? e.message : ''));
  process.exitCode = 1;
} finally {
  await client.close();
}
