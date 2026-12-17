import { MongoClient, ObjectId, type Db, type Document } from 'mongodb';
import { baseNoPermitida } from './base-de-trabajo.mts';

/*
  ETAPA responsables-1 (D8, §3.3 de la propuesta).

  Carga `projects.responsableUsuarioId`: la cuenta de `usuarios` del responsable del proyecto. Hoy el
  proyecto guarda el legajo de FRAME (`metadata.responsableId`); de ahí se llega a la persona del mismo
  tenant con ese legajo (`personas.legajoFrame`), si hay una sola, y a su cuenta (`usuarios.personaId`).

  Simula por defecto. Con `--aplicar` completa los proyectos que no tienen el campo, crea el índice
  `{tenantId, responsableUsuarioId}` y verifica. No pisa un responsable ya cargado: si no coincide con
  el legajo, lo informa como discrepancia. Repetirla no cambia nada.

  Tiene que correr antes de desplegar el código que lee `responsableUsuarioId`: ese código ya no busca
  al responsable por el legajo.
*/

const { MONGO_URI, DB } = process.env;
const args = process.argv.slice(2);
const opciones = ['--aplicar', '--detalles'];
if (!MONGO_URI || !DB || baseNoPermitida(DB) || new Set(args).size !== args.length || args.some((a) => !opciones.includes(a))) {
  console.error('Uso: MONGO_URI=… DB=weprodu_propuesta node migrar-responsables.mts [--aplicar] [--detalles]');
  process.exit(1);
}
const aplicar = args.includes('--aplicar');
const detalles = args.includes('--detalles');

type Decision =
  | { estado: 'cargar'; cuentaId: ObjectId }
  | { estado: 'sin_cambios' }
  | { estado: 'discrepancia'; actual: string; esperada: string | null }
  | { estado: 'pendiente'; motivo: string };

const legajoValido = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

async function decidir(db: Db) {
  const proyectos = await db.collection('projects').find({}, { projection: { tenantId: 1, name: 1, 'metadata.responsableId': 1, responsableUsuarioId: 1 } }).toArray();
  const legajos = [...new Set(proyectos.map((p) => legajoValido(p.metadata?.responsableId)).filter((n): n is number => n !== null))];
  const personas = await db.collection('personas').find({ legajoFrame: { $in: legajos } }, { projection: { tenantId: 1, legajoFrame: 1 } }).toArray();
  const personasPorClave = new Map<string, Document[]>();
  for (const p of personas) {
    const clave = `${p.tenantId}:${legajoValido(p.legajoFrame)}`;
    personasPorClave.set(clave, [...(personasPorClave.get(clave) ?? []), p]);
  }
  const cuentas = await db.collection('usuarios').find({ personaId: { $in: personas.map((p) => p._id) } }, { projection: { tenantId: 1, personaId: 1, activo: 1 } }).toArray();
  const cuentaDePersona = new Map(cuentas.map((c) => [`${c.tenantId}:${c.personaId}`, c]));

  const decisiones: { p: Document; decision: Decision; cuentaActiva?: boolean }[] = [];
  for (const p of proyectos) {
    const legajo = legajoValido(p.metadata?.responsableId);
    const candidatas = legajo ? personasPorClave.get(`${p.tenantId}:${legajo}`) ?? [] : [];
    const cuenta = candidatas.length === 1 ? cuentaDePersona.get(`${p.tenantId}:${candidatas[0]._id}`) : undefined;
    const actual = p.responsableUsuarioId ? String(p.responsableUsuarioId) : null;
    let decision: Decision;
    if (actual) decision = cuenta && String(cuenta._id) === actual ? { estado: 'sin_cambios' } : { estado: 'discrepancia', actual, esperada: cuenta ? String(cuenta._id) : null };
    else if (!legajo) decision = { estado: 'pendiente', motivo: 'sin legajo de responsable' };
    else if (candidatas.length === 0) decision = { estado: 'pendiente', motivo: 'el legajo no tiene persona en el tenant' };
    else if (candidatas.length > 1) decision = { estado: 'pendiente', motivo: `el legajo tiene ${candidatas.length} personas en el tenant` };
    else if (!cuenta) decision = { estado: 'pendiente', motivo: 'la persona no tiene cuenta' };
    else decision = { estado: 'cargar', cuentaId: cuenta._id as ObjectId };
    decisiones.push({ p, decision, cuentaActiva: cuenta ? cuenta.activo === true : undefined });
  }
  return decisiones;
}

function resumir(decisiones: Awaited<ReturnType<typeof decidir>>) {
  const porTenant: Record<string, Record<string, number>> = {};
  for (const { p, decision, cuentaActiva } of decisiones) {
    const clave = decision.estado === 'pendiente' ? `pendiente: ${decision.motivo}` : decision.estado;
    const t = (porTenant[String(p.tenantId)] ??= {});
    t[clave] = (t[clave] ?? 0) + 1;
    if (cuentaActiva === false) t['responsable con el acceso cortado'] = (t['responsable con el acceso cortado'] ?? 0) + 1;
  }
  return porTenant;
}

const cliente = await MongoClient.connect(MONGO_URI);
let codigo = 0;
try {
  const db = cliente.db(DB);
  const antes = await decidir(db);
  console.log(JSON.stringify({ base: DB, modo: aplicar ? 'aplicar' : 'simulación', proyectos: antes.length, porTenant: resumir(antes) }, null, 2));
  if (detalles) {
    for (const { p, decision } of antes) if (decision.estado !== 'sin_cambios') console.log(JSON.stringify({ proyecto: String(p._id), nombre: p.name, legajo: p.metadata?.responsableId ?? null, ...decision }));
  }

  if (aplicar) {
    await db.collection('projects').createIndex({ tenantId: 1, responsableUsuarioId: 1 }, { name: 'tenantId_1_responsableUsuarioId_1' });
    const cargar = antes.filter((d) => d.decision.estado === 'cargar');
    if (cargar.length) {
      // Sólo si sigue vacío: un alta o una edición posterior a la lectura ya lo resolvió.
      const r = await db.collection('projects').bulkWrite(cargar.map(({ p, decision }) => ({
        updateOne: { filter: { _id: p._id, responsableUsuarioId: { $in: [null] } }, update: { $set: { responsableUsuarioId: (decision as { cuentaId: ObjectId }).cuentaId } } },
      })), { ordered: false });
      console.log(JSON.stringify({ cargados: r.modifiedCount, previstos: cargar.length }));
    }
    const despues = await decidir(db);
    const fallan = despues.filter(({ p, decision }) => decision.estado === 'cargar' || (decision.estado === 'discrepancia' && antes.find((a) => String(a.p._id) === String(p._id))?.decision.estado !== 'discrepancia'));
    console.log(JSON.stringify({ verificacion: fallan.length ? 'FALLA' : 'ok', porTenant: resumir(despues) }, null, 2));
    if (fallan.length) codigo = 2;
  }
} finally {
  await cliente.close();
}
process.exit(codigo);
