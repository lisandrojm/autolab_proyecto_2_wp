import { ObjectId, type Db, type Document } from 'mongodb';
import { cuitEsValido, PREFIJOS_CUIT } from '../server/src/compartido/cuit.ts';
import { CAMPOS_PERSONALES, CAMPOS_PERSONALES_AGREGADOS } from '../server/src/compartido/identidadDeFicha.ts';

export type Referencia = { coleccion: string; campo: string; documento: ObjectId | string };

export const id = (v: unknown) => v instanceof ObjectId ? v.toHexString() :
  typeof v === 'string' && /^[\da-f]{24}$/i.test(v) ? v.toLowerCase() : null;
export const digitos = (v: unknown) => String(v ?? '').replace(/\D/g, '');
export const seleccionar = (origen: Document, campos: string[]) => Object.fromEntries(campos.filter((campo) => Object.hasOwn(origen, campo)).map((campo) => [campo, origen[campo]]));

export type TipoCuit = 'válido' | 'faltante' | 'relleno' | 'longitud' | 'prefijo' | 'dígito verificador';

export function clasificarCuit(original: unknown): TipoCuit {
  if (!String(original ?? '').trim()) return 'faltante';
  const normalizado = digitos(original);
  if (cuitEsValido(normalizado)) return 'válido';
  if (normalizado.length !== 11) return 'longitud';
  if (/^(\d)\1{10}$/.test(normalizado)) return 'relleno';
  return PREFIJOS_CUIT.includes(normalizado.slice(0, 2)) ? 'dígito verificador' : 'prefijo';
}

/** Recorre una ruta con puntos y aplana los arrays que encuentra en el camino. */
export function valoresEn(origen: unknown, ruta: string[]): unknown[] {
  if (Array.isArray(origen)) return origen.flatMap((item) => valoresEn(item, ruta));
  if (!ruta.length) return [origen];
  if (!origen || typeof origen !== 'object') return [];
  const [campo, ...resto] = ruta;
  return valoresEn((origen as Document)[campo], resto);
}

export type Uso = 'persona' | 'autoría' | 'conducción' | 'accesoCliente' | 'avisos';

// Los campos `userId` tienen significados distintos en cada colección.
export const referenciasPorColeccion: Record<string, Partial<Record<Uso, string[]>>> = {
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

export const camposPersonales = CAMPOS_PERSONALES;
export const camposPersonalesAgregados = CAMPOS_PERSONALES_AGREGADOS;

export function construirPersona(principal: Document, duplicadoId: ObjectId, cuit: string) {
  const m = principal.metadata ?? {};
  const principalId = principal._id;
  return {
    _id: principalId, tenantId: principal.tenantId, cuit, nombre: principal.firstName || m.nombre || '',
    apellido: principal.lastName || m.apellido || '', emailContacto: principal.email || m.email || null,
    legajoFrame: m.id ?? null, activo: m.activo === true,
    perfil: seleccionar(m, camposPersonales), origenIds: [principalId, duplicadoId],
    ...seleccionar(principal, ['hireDate', 'createdAt', 'updatedAt']),
  };
}

/**
 * Los índices de identidad de `personas` (los mismos que declara `server/src/models/Persona.ts`).
 * El CUIT es único entre quienes lo tienen; quien declara no tenerlo es único por tipo y número de
 * documento. Si encuentra el índice de CUIT anterior, que no admitía personas sin CUIT, lo reemplaza
 * después de crear los demás: la colección no queda nunca sin una restricción de identidad.
 */
export async function asegurarIndicesPersonas(db: Db) {
  const personas = db.collection('personas');
  await personas.createIndex({ tenantId: 1, origenIds: 1 }, { unique: true, partialFilterExpression: { origenIds: { $type: 'objectId' } } });
  await personas.createIndex({ tenantId: 1, 'documento.tipoId': 1, 'documento.numero': 1 }, { unique: true, partialFilterExpression: { sinCuit: true } });
  // El transitorio filtra distinto para que MongoDB lo acepte junto al viejo y junto al definitivo.
  const transitorio = 'tenantId_1_cuit_1_transicion';
  const viejo = (await personas.indexes()).find((i) => i.name === 'tenantId_1_cuit_1' && !i.partialFilterExpression);
  if (viejo) {
    await personas.createIndex({ tenantId: 1, cuit: 1 }, { unique: true, name: transitorio, partialFilterExpression: { cuit: { $type: 'string' }, tenantId: { $type: 'objectId' } } });
    await personas.dropIndex('tenantId_1_cuit_1');
  }
  await personas.createIndex({ tenantId: 1, cuit: 1 }, { unique: true, partialFilterExpression: { cuit: { $type: 'string' } } });
  if ((await personas.indexes()).some((i) => i.name === transitorio)) await personas.dropIndex(transitorio);
}

export async function revisarReferencias(db: Db, duplicados: ObjectId[]) {
  const referencias = new Map<string, Referencia[]>(duplicados.map((duplicado) => [duplicado.toHexString(), []]));
  if (!referencias.size) return referencias;

  function recorrer(valor: unknown, campo: string, coleccion: string, documento: ObjectId | string) {
    const clave = id(valor);
    if (clave) {
      if (coleccion !== 'users' || campo !== '_id') {
        const destinos = referencias.get(clave);
        if (destinos && !destinos.some((r) => r.coleccion === coleccion && r.campo === campo && String(r.documento) === String(documento))) {
          destinos.push({ coleccion, campo, documento });
        }
      }
    } else if (Array.isArray(valor)) {
      for (const elemento of valor) recorrer(elemento, campo, coleccion, documento);
    } else if (valor && typeof valor === 'object' && !(valor instanceof Date) && !('_bsontype' in valor)) {
      for (const [subcampo, elemento] of Object.entries(valor)) recorrer(elemento, campo ? `${campo}.${subcampo}` : subcampo, coleccion, documento);
    }
  }

  const colecciones = await db.listCollections({}, { nameOnly: true }).toArray();
  for (const col of colecciones.filter((c) => c.type === 'collection' && !c.name.startsWith('system.'))) {
    for await (const doc of db.collection(col.name).find({}, { projection: { password: 0 } })) recorrer(doc, '', col.name, doc._id);
  }
  return referencias;
}
