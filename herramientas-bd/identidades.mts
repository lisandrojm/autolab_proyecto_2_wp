import { ObjectId, type Db, type Document } from 'mongodb';

export type Referencia = { coleccion: string; campo: string; documento: ObjectId | string };

export const id = (v: unknown) => v instanceof ObjectId ? v.toHexString() :
  typeof v === 'string' && /^[\da-f]{24}$/i.test(v) ? v.toLowerCase() : null;
export const digitos = (v: unknown) => String(v ?? '').replace(/\D/g, '');
export const seleccionar = (origen: Document, campos: string[]) => Object.fromEntries(campos.filter((campo) => Object.hasOwn(origen, campo)).map((campo) => [campo, origen[campo]]));

const camposPersonales = [
  'generoId', 'tipoDocumentoId', 'documento', 'estadoCivil', 'calle', 'altura', 'pisoDepto', 'codigoPostal',
  'localidad', 'paisId', 'nacionalidadId', 'nacionalizado', 'paisNacimientoId', 'nivelEstudioId', 'fechaNac',
  'fechaAlta', 'telefono', 'telefono2', 'visa', 'bancoId', 'cbu', 'tipoDeCuentaBancaria', 'nroDeCuentaBancaria',
  'aliasBancario', 'bancoReceptor', 'swift', 'informacionBancariaAdicional', 'numeroLegajoTango', 'afiliadoAlSindicato',
  'sindicatoIds', 'rutaImagen', 'roles_frame', 'nombreValidadoArcaAt', 'terminosAceptados', 'registro',
];

export function construirPersona(principal: Document, duplicadoId: ObjectId, cuit: string) {
  const m = principal.metadata ?? {};
  const principalId = principal._id;
  return {
    _id: principalId, tenantId: principal.tenantId, cuit, nombre: m.nombre || principal.firstName || '',
    apellido: m.apellido || principal.lastName || '', emailContacto: m.email || principal.email || null,
    legajoFrame: m.id ?? null, activo: m.activo === true,
    perfil: seleccionar(m, camposPersonales), origenIds: [principalId, duplicadoId],
    ...seleccionar(principal, ['hireDate', 'createdAt', 'updatedAt']),
  };
}

export async function asegurarIndicesPersonas(db: Db) {
  await db.collection('personas').createIndex({ tenantId: 1, cuit: 1 }, { unique: true });
  await db.collection('personas').createIndex({ tenantId: 1, origenIds: 1 }, { unique: true, partialFilterExpression: { origenIds: { $type: 'objectId' } } });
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
