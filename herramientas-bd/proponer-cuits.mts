import { MongoClient, type Db, type Document } from 'mongodb';
import { cuitEsValido } from '../server/src/compartido/cuit.ts';
import { declaraSinCuit, documentoDeFicha, documentoIdentifica } from '../server/src/compartido/identidadDeFicha.ts';
import { clasificarCuit, digitos, id } from './identidades.mts';
import { baseNoPermitida } from './base-de-trabajo.mts';

/*
  PROPUESTAS DE CUIT PARA LAS FICHAS QUE NO PUEDEN PASAR A `personas` (sólo lectura).

  Para cada ficha con CUIT faltante, de relleno o inválido, y para cada grupo con el mismo CUIT, junta
  la evidencia disponible en la copia: relaciones laborales y antigüedad de ARCA, constancias y
  consultas al Padrón. También calcula el CUIL que corresponde al documento y al género declarados.
  Nada de esto se aplica solo: el informe es para decidir cada caso y armar el archivo de
  correcciones aprobadas (ver corregir-cuits.mts).

  El informe incluye nombres y documentos: guardarlo fuera de Git y con permisos restringidos.
*/

const { MONGO_URI, DB } = process.env;
if (!MONGO_URI || !DB || baseNoPermitida(DB) || process.argv.length !== 2) {
  console.error('Uso: MONGO_URI=… DB=weprodu_propuesta node proponer-cuits.mts > propuestas-privadas.json');
  process.exit(1);
}

const lista = (valor: unknown): Document[] => Array.isArray(valor) ? valor : [];
const documentoNormalizado = (valor: unknown) => digitos(valor).replace(/^0+/, '');
const tokens = (nombre: unknown) => String(nombre ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter((t) => t.length > 1);
const nombreDe = (u: Document) => [u.metadata?.apellido || u.lastName, u.metadata?.nombre || u.firstName].filter(Boolean).join(' ') || u.metadata?.fullName || u.name || '';

/** igual: mismas palabras; contenido: todas las palabras del más corto están en el otro; null: no coincide. */
function compararNombres(a: unknown, b: unknown): 'igual' | 'contenido' | null {
  const [x, y] = [new Set(tokens(a)), new Set(tokens(b))];
  if (!x.size || !y.size) return null;
  const [corto, largo] = x.size <= y.size ? [x, y] : [y, x];
  const todas = [...corto].every((t) => largo.has(t));
  if (!todas) return null;
  return x.size === y.size ? 'igual' : corto.size >= 2 ? 'contenido' : null;
}

/** CUIL que ARCA asigna a partir del DNI: 20 (masculino) o 27 (femenino); si el verificador da 10, 23. */
function cuilsDesdeDocumento(documento: string, generoId: unknown, tipoDocumentoId: unknown): string[] {
  // Un pasaporte o una cédula extranjera no forman el CUIL.
  if ([2, 5].includes(Number(tipoDocumentoId)) || documento.length < 6 || documento.length > 8) return [];
  const dni = documento.padStart(8, '0');
  const prefijos = Number(generoId) === 1 ? ['20'] : Number(generoId) === 2 ? ['27'] : ['20', '27'];
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  return prefijos.map((prefijo) => {
    const base = prefijo + dni;
    const resto = pesos.reduce((acc, p, i) => acc + p * Number(base[i]), 0) % 11;
    if (resto === 0) return `${base}0`;
    if (resto !== 1) return `${base}${11 - resto}`;
    return `23${dni}${prefijo === '20' ? 9 : 4}`;
  }).filter((cuil) => cuitEsValido(cuil));
}

type Evidencia = { fuente: string; cuil: string; nombre?: string; documentoCoincide: boolean; nombreCoincide: 'igual' | 'contenido' | null; registros: number };

async function leerFuentes(db: Db, tenant: unknown) {
  const filas: { fuente: string; cuil: string; nombre?: string; documento?: string }[] = [];
  const agrupar = async (coleccion: string, campoCuil: string, campoNombre: string | null, campoDocumento: string | null, filtro: Document) => {
    const grupos = await db.collection(coleccion).aggregate([{ $match: filtro },
      { $group: { _id: { cuil: `$${campoCuil}`, nombre: campoNombre ? `$${campoNombre}` : null, documento: campoDocumento ? `$${campoDocumento}` : null }, n: { $sum: 1 } } }]).toArray();
    for (const g of grupos) for (let i = 0; i < g.n; i++) filas.push({ fuente: coleccion, cuil: digitos(g._id.cuil), nombre: g._id.nombre ?? undefined, documento: g._id.documento != null ? documentoNormalizado(g._id.documento) : undefined });
  };
  await agrupar('relaciones_laborales_arca', 'cuil', 'apellidoNombre', null, { tenantId: tenant });
  await agrupar('antiguedad_arca', 'cuil', 'apellidoNombre', null, { tenantId: tenant });
  await agrupar('constancias_arca', 'cuil', 'nombre', 'documento', { tenantId: tenant });
  await agrupar('afip_logs', 'raw.persona.idPersona', 'raw.persona.apellido', 'raw.persona.numeroDocumento', { tenantId: tenant, 'raw.persona.idPersona': { $exists: true } });
  return filas;
}

function evidenciaPara(u: Document, filas: Awaited<ReturnType<typeof leerFuentes>>): Evidencia[] {
  const documento = documentoNormalizado(u.metadata?.documento);
  const nombre = nombreDe(u);
  const porClave = new Map<string, Evidencia>();
  for (const f of filas) {
    if (!cuitEsValido(f.cuil)) continue;
    const documentoCoincide = documento.length >= 6 && (documentoNormalizado(f.cuil.slice(2, 10)) === documento || f.documento === documento);
    const nombreCoincide = f.nombre ? compararNombres(nombre, f.nombre) : null;
    // En afip_logs el nombre guardado es sólo el apellido: alcanza con que esté contenido.
    if (!documentoCoincide && !nombreCoincide) continue;
    const clave = `${f.fuente}/${f.cuil}/${f.nombre ?? ''}`;
    const previa = porClave.get(clave);
    if (previa) previa.registros++;
    else porClave.set(clave, { fuente: f.fuente, cuil: f.cuil, nombre: f.nombre, documentoCoincide, nombreCoincide, registros: 1 });
  }
  return [...porClave.values()];
}

/** fuerte: documento y nombre en ARCA; documento: sólo documento; derivado: sólo el cálculo desde el DNI. */
function proponer(u: Document, evidencias: Evidencia[], usados: Map<string, string[]>) {
  const tenant = id(u.tenantId);
  const porCuil = new Map<string, { cuil: string; nivel: string; fuentes: string[] }>();
  const nivelDe = (e: Evidencia) => e.documentoCoincide && e.nombreCoincide ? 'fuerte' : e.documentoCoincide ? 'documento' : 'nombre';
  const orden = ['fuerte', 'documento', 'derivado', 'nombre'];
  for (const e of evidencias) {
    const actual = porCuil.get(e.cuil);
    const nivel = nivelDe(e);
    if (!actual) porCuil.set(e.cuil, { cuil: e.cuil, nivel, fuentes: [e.fuente] });
    else {
      if (orden.indexOf(nivel) < orden.indexOf(actual.nivel)) actual.nivel = nivel;
      if (!actual.fuentes.includes(e.fuente)) actual.fuentes.push(e.fuente);
    }
  }
  for (const cuil of cuilsDesdeDocumento(documentoNormalizado(u.metadata?.documento), u.metadata?.generoId, u.metadata?.tipoDocumentoId)) {
    if (!porCuil.has(cuil)) porCuil.set(cuil, { cuil, nivel: 'derivado', fuentes: [] });
    else porCuil.get(cuil)!.fuentes.push('cálculo desde el DNI');
  }
  return [...porCuil.values()].sort((a, b) => orden.indexOf(a.nivel) - orden.indexOf(b.nivel))
    .map((c) => ({ ...c, usadoPor: (usados.get(`${tenant}/${c.cuil}`) ?? []).filter((otro) => otro !== id(u._id)) }));
}

const client = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 5000 });
try {
  const db = client.db(DB);
  const [usuarios, personas, solicitudes] = await Promise.all([
    db.collection('users').find({}, { projection: { password: 0 } }).toArray(),
    db.collection('personas').find({}, { projection: { tenantId: 1, cuit: 1, origenIds: 1 } }).toArray(),
    db.collection('solicitudes').find({}, { projection: { personaId: 1 } }).toArray(),
  ]);
  const enPersonas = new Set(personas.flatMap((p) => lista(p.origenIds).map((o) => id(o))));
  const soloSolicitud = new Set(solicitudes.filter((s) => id(s._id) !== id(s.personaId)).map((s) => id(s._id)));
  const fichas = usuarios.filter((u) => !enPersonas.has(id(u._id)) && !soloSolicitud.has(id(u._id)) && u.isSystem !== true && !u.migracionIdentidad);
  const usados = new Map<string, string[]>();
  const usar = (tenant: unknown, cuit: string, quien: string) => { const k = `${id(tenant)}/${cuit}`; usados.set(k, [...(usados.get(k) ?? []), quien]); };
  for (const p of personas) usar(p.tenantId, p.cuit, id(p._id)!);
  for (const u of fichas) if (clasificarCuit(u.metadata?.cuit) === 'válido') usar(u.tenantId, digitos(u.metadata.cuit), id(u._id)!);

  const fuentesPorTenant = new Map<string | null, Awaited<ReturnType<typeof leerFuentes>>>();
  const casos = [];
  for (const u of fichas) {
    const estado = clasificarCuit(u.metadata?.cuit);
    const duplicado = estado === 'válido' && (usados.get(`${id(u.tenantId)}/${digitos(u.metadata.cuit)}`) ?? []).length > 1;
    if (estado === 'válido' && !duplicado) continue;
    // Ya se identifica por documento: no necesita CUIT.
    if (declaraSinCuit(u) && estado !== 'válido' && documentoIdentifica(documentoDeFicha(u))) continue;
    if (!fuentesPorTenant.has(id(u.tenantId))) fuentesPorTenant.set(id(u.tenantId), await leerFuentes(db, u.tenantId));
    const evidencias = evidenciaPara(u, fuentesPorTenant.get(id(u.tenantId))!);
    const m = u.metadata ?? {};
    casos.push({
      id: String(u._id), tenant: id(u.tenantId), motivo: duplicado ? 'cuit_duplicado' : `cuit_${estado.replace(' ', '_')}`,
      nombre: nombreDe(u), documento: m.documento ?? null, tipoDocumentoId: m.tipoDocumentoId ?? null, generoId: m.generoId ?? null,
      cuitGuardado: m.cuit ?? null, marcadoSinCuit: m.sinCuit === true, legajoFrame: m.id ?? null, activo: m.activo === true,
      candidatos: proponer(u, evidencias, usados), evidencias,
    });
  }
  const resumen: Record<string, Record<string, number>> = {};
  for (const c of casos) {
    const mejor = c.candidatos.find((x) => !x.usadoPor.length);
    // Con pasaporte o cédula extranjera, lo probable es que no tenga CUIT: se puede declarar con corregir-cuits («sinCuit»).
    const clave = c.marcadoSinCuit || [2, 5].includes(Number(c.tipoDocumentoId)) ? 'sin_cuit_argentino?' : mejor?.nivel ?? (c.candidatos.length ? 'sólo_cuits_en_uso' : 'sin_candidato');
    (resumen[c.motivo] ??= {})[clave] = ((resumen[c.motivo] ??= {})[clave] ?? 0) + 1;
  }
  console.log(JSON.stringify({ base: DB, casos: casos.length, resumen, detalle: casos }, null, 2));
} catch (error) {
  const e = error as Error & { codeName?: string; code?: string };
  console.error('Falló la propuesta de CUIT.', e.name, e.codeName ?? e.code ?? '');
  process.exitCode = 1;
} finally {
  await client.close();
}
