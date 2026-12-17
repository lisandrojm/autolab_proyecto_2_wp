import type { ObjectId } from 'mongodb';
import { baseNoPermitida } from './base-de-trabajo.mts';

/*
  D3, paso 4 (§3.3 y §9.2 de la propuesta): RECUPERAR COMO INACTIVOS LOS VÍNCULOS BORRADOS.

  Hasta el 15/12/2026, anular el último contrato de una persona en un proyecto borraba su vínculo
  (`users_&_projects`). El contrato quedó entero en `contratos_anulados`, con el `_id` del vínculo, la
  persona y el proyecto (`vinculoEliminado: true`). Desde ese día el vínculo queda INACTIVO (ver
  `server/src/services/vinculosInactivos.ts`). Este script lleva lo viejo a la regla nueva:
    - recupera el vínculo con su `_id` anterior, inactivo desde la última anulación, sin recrear el array;
      las lápidas se leen de la colección de contratos;
    - marca sus anulados como `vinculoInactivado` (y `vinculoRecuperadoEl`), sin `vinculoEliminado`;
    - sincroniza sus documentos de `contratos`.
  Todo por vínculo, en una transacción. No registra eventos de auditoría: no cambia ningún contrato, sólo
  vuelve a poner el vínculo que los contenía.

  Se deja archivado como está, sin vínculo, si la persona o el proyecto ya no existen: no hay a qué
  volver a vincularlo, y el contrato anulado se conserva en `contratos_anulados` y en `contratos`
  (revisado el 17/12/2026: el único caso de la copia es un contrato huérfano que se anuló a propósito
  porque su persona se había borrado). Se informa aparte, sin pedir revisión.

  Se deja para revisión manual (§9.2: «revisar manualmente tenant, persona o proyecto ambiguos») y no
  se toca:
    - si el proyecto o la persona son de otro tenant que el del archivo;
    - si ya hay otro vínculo para la misma persona y proyecto (§9.2 pide usarlo de destino y migrar las
      referencias; en la copia no hay ninguno, así que no está automatizado);
    - si las posiciones de sus anulados no son 0..n-1 (faltaría saber qué había en los huecos).

  Simula por defecto. Con `--aplicar` escribe. Se puede volver a correr: lo ya recuperado no aparece.
    MONGO_URI=… DB=… ../server/node_modules/.bin/tsx recuperar-vinculos.mts [--aplicar]
*/

const { MONGO_URI, DB } = process.env;
const args = process.argv.slice(2);
if (!MONGO_URI || !DB || baseNoPermitida(DB) || args.some((a) => a !== '--aplicar')) {
  console.error('Uso: MONGO_URI=… DB=weprodu_propuesta ../server/node_modules/.bin/tsx recuperar-vinculos.mts [--aplicar]');
  process.exit(1);
}
const aplicar = args.includes('--aplicar');

const S = '../server/src';
// El mongoose del servidor: es en el que se registran sus modelos.
const { default: mongoose } = await import('../server/node_modules/mongoose/index.js');
const { default: UserProject } = await import(`${S}/models/UserProject.ts`);
const { sincronizarContratosDeVinculos } = await import(`${S}/services/contratosAlDia.ts`);

await mongoose.connect(MONGO_URI, { dbName: DB, autoCreate: false, autoIndex: false });
const db = mongoose.connection.db!;
const s = (v: unknown) => (v == null ? '' : String(v));

// Los vínculos borrados: los que tienen anulados archivados con `vinculoEliminado` y ya no existen.
const borrados = (await db.collection('contratos_anulados').distinct('userProjectId', { vinculoEliminado: true })) as ObjectId[];
const existen = new Set(((await db.collection('users_&_projects').find({ _id: { $in: borrados } }, { projection: { _id: 1 } }).toArray()) as any[]).map((v) => s(v._id)));

/*
  La persona se busca en el padrón (`personas`) y en las fichas que quedaron fuera de él
  (`fichas_historicas`), porque este script corre después del corte de `users` (D8): la app ya no
  escribe ahí y la colección se retira. `users` sólo se consulta si todavía existe.
*/
const colecciones = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
const fuentesDePersona = ['personas', 'fichas_historicas', 'users'].filter((c) => colecciones.has(c));
if (!colecciones.has('personas') && !colecciones.has('users')) throw new Error('No hay dónde buscar a las personas: faltan `personas` y `users`.');
async function buscarPersona(_id: unknown) {
  for (const c of fuentesDePersona) {
    const p = await db.collection(c).findOne({ _id: _id as any }, { projection: { tenantId: 1 } });
    if (p) return p;
  }
  return null;
}

type Caso = { userProjectId: string; motivo: string; projectId: string; userId: string; anulados: number };
const recuperar: { id: ObjectId; vinculo: Record<string, any>; anulados: any[] }[] = [];
const revisar: Caso[] = [];
const archivados: Caso[] = [];
for (const id of borrados) {
  if (existen.has(s(id))) continue;
  const anulados = ((await db.collection('contratos_anulados').find({ userProjectId: id }).sort({ posicion: 1 }).toArray()) as any[]);
  const a = anulados[0];
  const datos = (motivo: string): Caso => ({ userProjectId: s(id), motivo, projectId: s(a.projectId), userId: s(a.userId), anulados: anulados.length });
  const caso = (motivo: string) => revisar.push(datos(motivo));
  const sinDestino = (motivo: string) => archivados.push(datos(motivo));
  const tenant = s(a.tenantId);
  if (anulados.some((x) => s(x.projectId) !== s(a.projectId) || s(x.userId) !== s(a.userId))) { caso('sus anulados no coinciden en persona o proyecto'); continue; }
  const [proyecto, persona]: any[] = await Promise.all([
    db.collection('projects').findOne({ _id: a.projectId }, { projection: { tenantId: 1, name: 1 } }),
    buscarPersona(a.userId),
  ]);
  if (!proyecto) { sinDestino('el proyecto ya no existe'); continue; }
  if (!persona) { sinDestino('la persona ya no existe'); continue; }
  if (tenant && (s(proyecto.tenantId) !== tenant || s(persona.tenantId) !== tenant)) { caso('el proyecto o la persona son de otro tenant'); continue; }
  const otro: any = await db.collection('users_&_projects').findOne({ projectId: a.projectId, userId: a.userId }, { projection: { _id: 1 } });
  if (otro) { caso(`ya hay otro vínculo para la misma persona y proyecto (${s(otro._id)})`); continue; }
  if (anulados.some((x, i) => x.posicion !== i)) { caso(`posiciones con huecos (${anulados.map((x) => x.posicion).join(', ')})`); continue; }

  const ultima = anulados.reduce((m, x) => (x.anuladoEl > m ? x.anuladoEl : m), anulados[0].anuladoEl);
  // El par de FRAME, si lo tenía y nadie más lo usa: con él el import reconoce el vínculo y sus lápidas.
  const pFrame = Number(a.contrato?.proyecto_id) > 0 ? Number(a.contrato.proyecto_id) : 0;
  const eFrame = Number(a.contrato?.empleado_id) > 0 ? Number(a.contrato.empleado_id) : 0;
  const parLibre = pFrame && eFrame && !(await db.collection('users_&_projects').findOne({ externalProjectId: pFrame, externalEmployeeId: eFrame }, { projection: { _id: 1 } }));
  // Los contratos ya están en la colección. El esquema inicializa un array vacío por defecto.
  const vinculo = new UserProject({
    _id: id,
    projectId: a.projectId,
    userId: a.userId,
    ...(parLibre ? { externalProjectId: pFrame, externalEmployeeId: eFrame } : {}),
    nombre_proyecto: s(proyecto.name),
    nombre_rol_frame: s(a.contrato?.nombre_rol_frame),
    inactivoDesde: ultima,
    inactivoMotivo: 'Se anuló su último contrato (vínculo borrado y recuperado).',
  }).toObject({ depopulate: true });
  delete vinculo.contracts;
  recuperar.push({ id, vinculo, anulados });
}

console.log(`${aplicar ? 'APLICA' : 'SIMULA'} en ${DB}: ${borrados.length} vínculos borrados en el archivo, ${borrados.length - existen.size} sin vínculo.`);
console.log(`  se recuperan: ${recuperar.length}`);
for (const r of recuperar) console.log(`    ${s(r.id)}: ${r.anulados.length} anulado(s), inactivo desde ${r.vinculo.inactivoDesde.toISOString().slice(0, 10)}`);
console.log(`  quedan archivados, sin vínculo: ${archivados.length}`);
for (const r of archivados) console.log(`    ${r.userProjectId}: ${r.motivo} (proyecto ${r.projectId}, persona ${r.userId}, ${r.anulados} anulado(s))`);
console.log(`  revisión manual: ${revisar.length}`);
for (const r of revisar) console.log(`    ${r.userProjectId}: ${r.motivo} (proyecto ${r.projectId}, persona ${r.userId}, ${r.anulados} anulado(s))`);

if (aplicar) {
  const ahora = new Date();
  for (const r of recuperar) {
    await mongoose.connection.transaction(async (session) => {
      await db.collection('users_&_projects').insertOne({ ...r.vinculo, createdAt: ahora, updatedAt: ahora }, { session });
      await db.collection('contratos_anulados').updateMany({ userProjectId: r.id }, { $set: { vinculoEliminado: false, vinculoInactivado: true, vinculoRecuperadoEl: ahora } }, { session });
      await sincronizarContratosDeVinculos([r.id], { session });
    });
  }
  // Verificación: cada vínculo recuperado está inactivo, y sus contratos ya no dicen `vinculoEliminado`.
  const ids = recuperar.map((r) => r.id);
  const [inactivos, conMarca] = await Promise.all([
    db.collection('users_&_projects').countDocuments({ _id: { $in: ids }, inactivoDesde: { $type: 'date' } }),
    db.collection('contratos').countDocuments({ userProjectId: { $in: ids }, vinculoEliminado: true }),
  ]);
  console.log(`  verificado: ${inactivos}/${ids.length} vínculos inactivos; contratos con vinculoEliminado: ${conMarca}`);
  if (inactivos !== ids.length || conMarca) process.exitCode = 1;
}
await mongoose.disconnect();
