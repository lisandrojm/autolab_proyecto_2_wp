import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';
import { MongoClient, ObjectId, type Document } from 'mongodb';
import { correoDeRelleno } from '../server/src/compartido/identidadDeFicha.ts';
import { id } from './identidades.mts';

const ETAPA = 'absorber-perfiles-1';
const camposPersona = {
  _id: 1, tenantId: 1, origenIds: 1, nombre: 1, apellido: 1, emailContacto: 1, activo: 1, hireDate: 1,
  perfil: 1, detallePerfil: 1, historialPerfiles: 1, fechaNacimientoPendiente: 1,
};

type Caso = {
  motivo: string;
  tenantId?: unknown;
  personaId?: unknown;
  perfilId?: unknown;
  userId?: unknown;
  campos?: string[];
};

const valorEn = (doc: Document, ruta: string) => ruta.split('.').reduce((valor, clave) => valor?.[clave], doc);
const objeto = (valor: unknown) => valor != null && typeof valor === 'object' && Object.getPrototypeOf(valor) === Object.prototype;
const texto = (valor: unknown) => typeof valor === 'string' && valor.trim() ? valor : undefined;
const fecha = (valor: unknown) => valor instanceof Date && Number.isFinite(valor.getTime()) ? valor : undefined;
const numero = (valor: any) => (
  (typeof valor === 'number' || ['Int32', 'Double', 'Long'].includes(valor?._bsontype)) && Number.isFinite(Number(valor)) && Number(valor) >= 0
) ? valor : undefined;

function datosParaCompletar(persona: Document, origen: Document) {
  const campos: Document = {};
  const discrepancias: string[] = [];
  const agregar = (ruta: string, previo: unknown, legado: unknown) => {
    if (legado === undefined) return;
    if (previo == null) campos[ruta] = legado;
    else if (!isDeepStrictEqual(previo, legado)) discrepancias.push(ruta);
  };
  const perfil = persona.perfil ?? {};
  const detalle = persona.detallePerfil ?? {};
  agregar('nombre', texto(persona.nombre), texto(origen.firstName));
  agregar('apellido', texto(persona.apellido), texto(origen.lastName));
  agregar('emailContacto', persona.emailContacto, correoDeRelleno(origen.email) ? undefined : texto(origen.email));
  agregar('hireDate', persona.hireDate, fecha(origen.hireDate));
  if (typeof origen.isActive === 'boolean') agregar('activo', persona.activo, origen.isActive);

  // Una unificación puede haber dejado la fecha de nacimiento explícitamente pendiente.
  const nacimiento = fecha(origen.birthDate)?.toISOString().slice(0, 10);
  if (objeto(perfil)) {
    agregar('perfil.telefono', perfil.telefono, texto(origen.phone));
    if (persona.fechaNacimientoPendiente && nacimiento) discrepancias.push('perfil.fechaNac');
    else agregar('perfil.fechaNac', perfil.fechaNac, nacimiento);
  }

  if (objeto(detalle)) {
    agregar('detallePerfil.origenId', detalle.origenId, origen._id);
    for (const clave of ['position', 'department', 'profilePhotoUrl']) {
      agregar(`detallePerfil.${clave}`, detalle[clave], texto(origen[clave]));
    }
    // La dirección de contacto se conserva como texto cuando falta su equivalente en la ficha.
    const calle = [perfil.calle, perfil.altura, perfil.pisoDepto].map(texto).filter(Boolean).join(' ');
    const enFicha: Record<string, unknown> = { street: calle || undefined, city: perfil.localidad, zip: perfil.codigoPostal };
    if (detalle.address == null || objeto(detalle.address)) {
      for (const clave of ['street', 'city', 'state', 'country', 'zip']) {
        agregar(`detallePerfil.address.${clave}`, detalle.address?.[clave] ?? enFicha[clave], texto(origen.address?.[clave]));
      }
    }
    if (detalle.vacationPolicy == null || objeto(detalle.vacationPolicy)) {
      for (const clave of ['annualDays', 'carryOverDays']) {
        agregar(`detallePerfil.vacationPolicy.${clave}`, detalle.vacationPolicy?.[clave], numero(origen.vacationPolicy?.[clave]));
      }
    }
  }

  // Mongo permite crear rutas dentro de campos ausentes, pero no dentro de un valor null.
  for (const raiz of ['perfil', 'detallePerfil', 'detallePerfil.address', 'detallePerfil.vacationPolicy']) {
    if (valorEn(persona, raiz) !== null) continue;
    const ramas = Object.keys(campos).filter((ruta) => ruta.startsWith(`${raiz}.`));
    if (ramas.length) {
      discrepancias.push(raiz);
      for (const ruta of ramas) delete campos[ruta];
    }
  }
  return { campos, discrepancias };
}

/**
 * Une por identificador de la misma empresa. Si hay varios perfiles de la misma persona, sólo se
 * usan para completar datos cuando hay un único perfil principal o un único perfil en total.
 * Todos los orígenes comprobados quedan en el historial, incluidos los que aportan valores distintos.
 */
export function planDePerfiles(originales: Document[], personas: Document[]) {
  const porOrigen = new Map<string, Set<Document>>();
  for (const persona of personas) {
    const tenant = id(persona.tenantId);
    if (!tenant) continue;
    for (const origen of [persona._id, ...(Array.isArray(persona.origenIds) ? persona.origenIds : [])]) {
      if (!id(origen)) continue;
      const clave = `${tenant}/${id(origen)}`;
      if (!porOrigen.has(clave)) porOrigen.set(clave, new Set());
      porOrigen.get(clave)!.add(persona);
    }
  }

  const porPersona = new Map<Document, Document[]>();
  const casos: Caso[] = [];
  for (const perfil of originales) {
    const coincidencias = porOrigen.get(`${id(perfil.tenantId)}/${id(perfil.userId)}`);
    if (!id(perfil._id) || !id(perfil.tenantId) || !id(perfil.userId) || coincidencias?.size !== 1) {
      const motivo = !id(perfil._id) || !id(perfil.tenantId) || !id(perfil.userId)
        ? 'referencia_invalida'
        : coincidencias?.size ? 'referencia_ambigua' : 'sin_persona';
      casos.push({ motivo, tenantId: perfil.tenantId, perfilId: perfil._id, userId: perfil.userId });
      continue;
    }
    const [persona] = coincidencias;
    if (!porPersona.has(persona)) porPersona.set(persona, []);
    porPersona.get(persona)!.push(perfil);
  }

  let yaArchivados = 0;
  const cambios: { persona: Document; campos: Document; archivados: number }[] = [];
  for (const [persona, perfiles] of porPersona) {
    const destino = { tenantId: persona.tenantId, personaId: persona._id };
    if (persona.historialPerfiles != null && !Array.isArray(persona.historialPerfiles)) {
      casos.push({ ...destino, motivo: 'historial_invalido' });
      continue;
    }
    const anteriores = persona.historialPerfiles ?? [];
    const anterioresPorId = new Map<string | null, Document>(anteriores.filter(objeto).map((previo: Document) => [id(previo._id), previo]));
    const nuevos = perfiles.filter((perfil) => {
      const existente = anterioresPorId.get(id(perfil._id));
      if (!existente) return true;
      if (isDeepStrictEqual(existente, perfil)) yaArchivados++;
      else casos.push({ ...destino, motivo: 'origen_modificado', perfilId: perfil._id });
      return false;
    });
    const principales = perfiles.filter((perfil) => id(perfil.userId) === id(persona._id));
    const [fuente] = principales.length === 1 ? principales : perfiles.length === 1 ? perfiles : [];
    if (perfiles.length > 1) casos.push({ ...destino, motivo: fuente ? 'perfiles_unificados' : 'perfil_principal_ambiguo' });

    if (!nuevos.length) continue;
    const campos: Document = { historialPerfiles: [...anteriores, ...nuevos] };
    if (fuente && anteriores.length === 0) {
      const datos = datosParaCompletar(persona, fuente);
      Object.assign(campos, datos.campos);
      if (datos.discrepancias.length) {
        casos.push({ ...destino, motivo: 'valores_existentes_conservados', perfilId: fuente._id, campos: datos.discrepancias });
      }
    }
    cambios.push({ persona, campos, archivados: nuevos.length });
  }
  return { casos, cambios, yaArchivados };
}

async function ejecutar() {
  const { MONGO_URI, DB } = process.env;
  const args = process.argv.slice(2);
  const aplicar = args.includes('--aplicar');
  if (!MONGO_URI || !DB || new Set(args).size !== args.length || args.some((arg) => !['--aplicar', '--detalles'].includes(arg))) {
    console.error('Uso: MONGO_URI=… DB=weprodu_propuesta node absorber-perfiles.mts [--aplicar] [--detalles]');
    process.exitCode = 1;
    return;
  }

  const cliente = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  try {
    const db = cliente.db(DB);
    const coleccionPersonas = db.collection('personas');
    if (!await db.listCollections({ name: 'personas' }, { nameOnly: true }).hasNext()) {
      console.error('Primero se debe completar la migración de personas en la base indicada.');
      process.exitCode = 1;
      return;
    }
    const [originales, personas] = await Promise.all([
      db.collection('users_profiles').find({}, { promoteValues: false }).toArray(),
      coleccionPersonas.find({}, { projection: camposPersona, promoteValues: false }).toArray(),
    ]);
    const { casos, cambios, yaArchivados } = planDePerfiles(originales, personas);
    const porTenant: Record<string, { originales: number; previstos: number; verificados: number }> = {};
    for (const perfil of originales) {
      const tenant = id(perfil.tenantId) ?? 'sin_tenant';
      (porTenant[tenant] ??= { originales: 0, previstos: 0, verificados: 0 }).originales++;
    }

    for (const cambio of cambios) {
      const { persona, campos, archivados } = cambio;
      const totales = porTenant[id(persona.tenantId)!];
      totales.previstos += archivados;
      if (!aplicar) continue;

      // Comparar la lectura previa con el documento evita aplicar datos sobre una ficha que cambió
      // desde la planificación. Historial y datos completados se escriben en la misma operación.
      const condiciones = Object.keys(camposPersona).filter((ruta) => !['_id', 'tenantId'].includes(ruta)).map((ruta) =>
        persona[ruta] === undefined ? { [ruta]: { $exists: false } } : { [ruta]: { $eq: persona[ruta] } });
      const filtro = { _id: persona._id as ObjectId, tenantId: persona.tenantId };
      const resultado = await coleccionPersonas.updateOne({ ...filtro, $and: condiciones }, { $set: campos });
      const guardada = await coleccionPersonas.findOne(filtro, { projection: camposPersona, promoteValues: false });
      if (resultado.modifiedCount !== 1 || !guardada || Object.entries(campos).some(([ruta, valor]) => !isDeepStrictEqual(valorEn(guardada, ruta), valor))) {
        casos.push({ motivo: 'escritura_no_verificada', tenantId: persona.tenantId, personaId: persona._id });
        process.exitCode = 1;
      } else {
        totales.verificados += archivados;
      }
    }

    const casosPorMotivo: Record<string, number> = {};
    for (const { motivo } of casos) casosPorMotivo[motivo] = (casosPorMotivo[motivo] ?? 0) + 1;
    console.log(JSON.stringify({ etapa: ETAPA, base: DB, simulacion: !aplicar, porTenant, yaArchivados, casosPorMotivo, ...(args.includes('--detalles') ? { casos } : {}) }, null, 2));
  } catch (error) {
    const e = error as Error & { code?: number };
    console.error(`Falló la etapa ${ETAPA}.`, e.name, e.code ?? '');
    process.exitCode = 1;
  } finally {
    await cliente.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await ejecutar();
