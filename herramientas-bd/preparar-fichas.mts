/** D8/D5. Última lectura de la colección original antes del corte. La vista no depende de ella. */
import { MongoClient } from 'mongodb';
import { isDeepStrictEqual } from 'node:util';
import { vistaFichas, VISTA_FICHAS } from '../server/src/compartido/vistaFichas.ts';
import { CAMPOS_PERSONALES, CAMPOS_PERSONALES_AGREGADOS } from '../server/src/compartido/identidadDeFicha.ts';
import { cuitEsValido } from '../server/src/compartido/cuit.ts';
import { baseNoPermitida } from './base-de-trabajo.mts';

const { DB, MONGO_URI } = process.env;
const args = process.argv.slice(2);
if (!DB || !MONGO_URI || baseNoPermitida(DB) || args.some(a => a !== '--aplicar')) {
  throw new Error('Uso: MONGO_URI=… DB=weprodu_propuesta tsx preparar-fichas.mts [--aplicar]');
}
const aplicar = args.includes('--aplicar');
const cliente = await MongoClient.connect(MONGO_URI);
try {
  const db = cliente.db(DB);
  const colecciones = await db.listCollections().toArray();
  const existe = (n: string) => colecciones.some(c => c.name === n);
  for (const n of ['personas', 'usuarios', 'solicitudes']) if (!existe(n)) throw new Error('Falta migrar ' + n);
  const vista = colecciones.find(c => c.name === VISTA_FICHAS);
  const pipeline = vistaFichas();
  if (vista && (vista.type !== 'view' || vista.options?.viewOn !== 'personas')) throw new Error('Destino ocupado por una estructura ajena.');
  const archivo = db.collection('fichas_historicas');
  const porId = async (n: string) => new Map((await db.collection(n).find({}, { projection: { password: 0 } }).toArray()).map(d => [String(d._id), d]));
  const [personas, cuentas, solicitudes, antiguas] = await Promise.all(['personas','usuarios','solicitudes','fichas_historicas'].map(porId));
  const pendientes = [], complementos = [];
  let conflictos = 0, unificadas = 0;
  const motivos: Record<string, string[]> = {};
  const conflicto = (motivo: string, id: unknown) => { conflictos++; (motivos[motivo] ??= []).push(String(id)); };
  const mismoTenant = (a: any, b: any) => a?.tenantId && String(a.tenantId) === String(b?.tenantId);
  const orig = new Map([...personas.values()].flatMap(p => (p.origenIds ?? []).map((id: unknown) => [String(id),p])));
  const claves = new Set([...CAMPOS_PERSONALES, ...CAMPOS_PERSONALES_AGREGADOS, 'id','nombre','apellido','cuit','email','activo','estadoId','inHouse']);
  for (const c of cuentas.values()) if (c.personaId && (!mismoTenant(c,personas.get(String(c.personaId))) || String(c._id) !== String(c.personaId))) conflicto('cuenta_sin_su_persona', c._id);
  // Con la vista instalada sólo verificar. Los datos viejos ya no se pueden volver a importar.
  if (!vista) {
    if (!existe('users')) throw new Error('Falta el origen del ensayo.');
    // Un CUIT repetido entre fichas fue la excepción histórica del migrador (§9.5): esas fichas se archivan.
    const cuitsRepetidos = new Set((await db.collection('users').aggregate([
      { $match: { 'metadata.cuit': { $type: 'string' }, 'metadata.isSolicitud': { $ne: true }, migracionIdentidad: { $exists: false } } },
      { $group: { _id: { t: '$tenantId', c: '$metadata.cuit' }, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } },
    ]).toArray()).map(g => `${g._id.t}:${String(g._id.c).replace(/\D/g, '')}`));
    for await (const u of db.collection('users').find({}, { projection: { password: 0 } })) {
      const id = String(u._id);
      const p = personas.get(id), c = cuentas.get(id), sol = solicitudes.get(id);
      if (u.migracionIdentidad) {
        if (!mismoTenant(u, orig.get(id))) conflicto('unificada_sin_persona', id);
        unificadas++;
        continue;
      }
      if ((p && !mismoTenant(u,p)) || (c && !mismoTenant(u,c)) || (sol && !mismoTenant(u,sol))) { conflicto('otro_tenant', id); continue; }
      if (sol) continue;
      if (p) {
        const agregar: Record<string,unknown> = {};
        for (const k of ['areaId','extraVacationDays','carryOverVacationDays','usarDiasEmpresa']) {
          if (u[k] && p.perfil?.[k] === undefined) agregar['perfil.' + k] = u[k];
        }
        for (const k of ['estadoId','inHouse']) if (u.metadata?.[k] != null && p.perfil?.[k] === undefined) agregar['perfil.' + k] = u.metadata[k];
        if (Object.keys(agregar).length) complementos.push({ u, agregar });
        continue;
      }
      if (c && !c.personaId) continue;
      if (u.metadata?.isSolicitud || u.metadata?.solicitudStatus || u.isSystem || (cuitEsValido(u.metadata?.cuit) && !cuitsRepetidos.has(`${u.tenantId}:${String(u.metadata.cuit).replace(/\D/g, '')}`) && !Array.from(personas.values()).some(x => mismoTenant(x,u) && x.cuit === String(u.metadata.cuit).replace(/\D/g,'')))) {
        conflicto(u.metadata?.isSolicitud || u.metadata?.solicitudStatus ? 'solicitud_sin_migrar' : u.isSystem ? 'sistema_sin_cuenta' : 'cuit_valido_sin_persona', id);
        continue;
      }
      const meta = Object.fromEntries(Object.entries(u.metadata ?? {}).filter(([k]) => claves.has(k)));
      const copia = { _id: u._id, tenantId: u.tenantId, firstName: u.firstName, lastName: u.lastName, email: u.email,
        hireDate: u.hireDate, createdAt: u.createdAt, updatedAt: u.updatedAt, metadata: { ...meta, isSolicitud: false } };
      if (!antiguas.has(id)) pendientes.push(copia);
      else if (!mismoTenant(u,antiguas.get(id))) conflicto('archivada_en_otro_tenant', id);
    }
  }
  const cambiarVista = !vista || !isDeepStrictEqual(vista.options?.pipeline, pipeline);
  console.log({ base: DB, aplicar, unificadas, archivar: pendientes.length, complementar: complementos.length, cambiarVista, conflictos });
  if (conflictos) console.log(JSON.stringify(Object.fromEntries(Object.entries(motivos).map(([m, ids]) => [m, { cantidad: ids.length, ids: ids.slice(0, 10) }])), null, 2));
  if (conflictos) throw new Error('Hay fichas o cuentas sin destino conciliado. No se aplicó el corte.');
  if (aplicar) {
    if (pendientes.length) await archivo.insertMany(pendientes);
    if (complementos.length) await db.collection('personas').bulkWrite(complementos.map(({u,agregar}) => ({
      updateOne: { filter: { _id: u._id, tenantId: u.tenantId, ...Object.fromEntries(Object.keys(agregar).map(k=>[k,{$exists:false}])) }, update: { $set: agregar } },
    })));
    if (!vista) await db.createCollection(VISTA_FICHAS, { viewOn: 'personas', pipeline });
    else if (cambiarVista) await db.command({ collMod: VISTA_FICHAS, viewOn: 'personas', pipeline });
  }
  if (aplicar || vista) {
    const leidas = db.collection(VISTA_FICHAS);
    const total = await leidas.countDocuments();
    const ids = await leidas.distinct('_id');
    const esperadas = personas.size + [...cuentas.values()].filter(c=>!c.personaId).length + solicitudes.size + await archivo.countDocuments();
    if (total !== esperadas || ids.length !== total || await leidas.findOne({ password: { $exists: true } })) throw new Error('Verificación de fichas fallida');
    console.log({ fichas: total, idsUnicos: ids.length, verificacion: 'ok' });
  }
} finally { await cliente.close(); }
