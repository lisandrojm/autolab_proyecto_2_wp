import { exigirAntesDeExtraer } from './antes-de-extraer-contratos.mts';
import { readFileSync, writeFileSync } from 'node:fs';
import { MongoClient, ObjectId, type Db } from 'mongodb';
import { baseNoPermitida } from './base-de-trabajo.mts';

/*
  APLICA LOS TIPOS DE CONTRATO APROBADOS (D3, `resoluciones/tipos-contratos.json`).

  Cada regla dice: los contratos vivos con este nombre exacto, en este proyecto, que no tienen
  `contrato_id`, son de este tipo del catálogo. La propuesta la armó `proponer-tipos-contratos.mts` y
  la aprobó el responsable de la tarea.

  Sólo escribe `contrato_id`. `nombre_contrato` queda como estaba: es el texto que se cargó, y la
  extracción a `contratos` toma el tipo del `_id`. No toca lápidas ni contratos que ya tienen tipo: si
  uno de esos tiene otro tipo, lo informa como conflicto.

  Simula por defecto. Con `--aplicar` guarda antes en `RESPALDO` (fuera de Git) lo que cambia, escribe
  y deja una entrada en `auditoria_contratos` por contrato (origen `script`). `--deshacer <respaldo>`
  vuelve atrás sólo los contratos que siguen con el tipo que se les puso. Repetirla no cambia nada.
*/

const { MONGO_URI, DB, RESOLUCIONES = new URL('./resoluciones/tipos-contratos.json', import.meta.url).pathname, RESPALDO } = process.env;
const args = process.argv.slice(2);
const aplicar = args[0] === '--aplicar';
const deshacer = args[0] === '--deshacer' ? args[1] : null;
const usoValido = args.length === 0 || (aplicar && args.length === 1 && RESPALDO) || (deshacer && args.length === 2);
if (!MONGO_URI || !DB || baseNoPermitida(DB) || !usoValido) {
  console.error('Uso: MONGO_URI=… DB=weprodu_propuesta node aplicar-tipos-contratos.mts [--aplicar (con RESPALDO=../privado/…json) | --deshacer <respaldo>]');
  process.exit(1);
}

type Regla = { nombre: string; proyecto: string; projectId: string; tipo: string; tipoId: string };
type Cambio = { up: string; projectId: string; userId: string; contratoKey: string; posicion: number; nombre: string; alta: string; baja: string; tipoId: string; tipo: string };
const s = (v: unknown) => (v == null ? '' : String(v));
const DETALLE = 'herramientas-bd aplicar-tipos-contratos';

async function relevar(db: Db, reglas: Regla[]) {
  const resumen: Record<string, { aAplicar: number; yaAplicados: number; conOtroTipo: number }> = {};
  const cambios: Cambio[] = [];
  for (const r of reglas) {
    const fila = (resumen[`${r.nombre} @ ${r.proyecto} → ${r.tipo}`] = { aAplicar: 0, yaAplicados: 0, conOtroTipo: 0 });
    for await (const up of db.collection('users_&_projects').find({ projectId: new ObjectId(r.projectId) }, { projection: { userId: 1, projectId: 1, contracts: 1 } })) {
      (up.contracts ?? []).forEach((c: any, posicion: number) => {
        if (c?.estadoContrato === 'ANULADO' || s(c?.nombre_contrato).trim() !== r.nombre) return;
        if (c.contrato_id == null) {
          fila.aAplicar++;
          cambios.push({ up: s(up._id), projectId: s(up.projectId), userId: s(up.userId), contratoKey: s(c.contratoKey), posicion, nombre: s(c.nombre_contrato), alta: s(c.fecha_alta_contrato).slice(0, 10), baja: s(c.fecha_baja_contrato).slice(0, 10), tipoId: r.tipoId, tipo: r.tipo });
        } else if (s(c.contrato_id) === r.tipoId) fila.yaAplicados++;
        else fila.conOtroTipo++;
      });
    }
  }
  return { resumen, cambios };
}

async function auditar(db: Db, c: Cambio, antes: unknown, despues: unknown, motivo: string) {
  await db.collection('auditoria_contratos').insertOne({
    contratoKey: new ObjectId(c.contratoKey), userProjectId: new ObjectId(c.up), projectId: new ObjectId(c.projectId), userId: new ObjectId(c.userId), posicion: c.posicion,
    tipo: 'modificado', cambios: [{ campo: 'contrato_id', antes, despues }], resumen: { nombre_contrato: c.nombre, fecha_alta_contrato: c.alta, fecha_baja_contrato: c.baja },
    motivo, el: new Date(), origen: 'script', detalle: DETALLE, operacion: 'crudo:updateOne',
  });
}

const cliente = await MongoClient.connect(MONGO_URI);
let codigo = 0;
try {
  const db = cliente.db(DB);
  await exigirAntesDeExtraer(db);
  const col = db.collection('users_&_projects');
  if (deshacer) {
    const respaldo: { cambios: Cambio[] } = JSON.parse(readFileSync(deshacer, 'utf8'));
    let revertidos = 0;
    for (const c of respaldo.cambios) {
      const r = await col.updateOne({ _id: new ObjectId(c.up) }, { $unset: { 'contracts.$[c].contrato_id': '' } }, { arrayFilters: [{ 'c.contratoKey': new ObjectId(c.contratoKey), 'c.contrato_id': new ObjectId(c.tipoId) }] });
      if (r.modifiedCount) { revertidos++; await auditar(db, c, c.tipoId, null, `Se deshace el tipo aprobado «${c.tipo}»`); }
    }
    console.log(JSON.stringify({ deshacer: deshacer, enElRespaldo: respaldo.cambios.length, revertidos }));
  } else {
    const { reglas } = JSON.parse(readFileSync(RESOLUCIONES, 'utf8')) as { reglas: Regla[] };
    // El tipo tiene que seguir existiendo con el nombre aprobado.
    for (const r of reglas) {
      const t = await db.collection('tipos_contratos').findOne({ _id: new ObjectId(r.tipoId) }, { projection: { name: 1 } });
      if (!t || s(t.name) !== r.tipo) throw new Error(`El tipo ${r.tipoId} no existe o ya no se llama «${r.tipo}»`);
    }
    const antes = await relevar(db, reglas);
    console.log(JSON.stringify({ base: DB, modo: aplicar ? 'aplicar' : 'simulación', reglas: antes.resumen }, null, 2));
    if (aplicar && antes.cambios.length) {
      writeFileSync(RESPALDO!, JSON.stringify({ base: DB, el: new Date().toISOString(), resoluciones: RESOLUCIONES, cambios: antes.cambios }, null, 1), { mode: 0o600 });
      let escritos = 0;
      for (const c of antes.cambios) {
        const r = await col.updateOne({ _id: new ObjectId(c.up) }, { $set: { 'contracts.$[c].contrato_id': new ObjectId(c.tipoId) } }, { arrayFilters: [{ 'c.contratoKey': new ObjectId(c.contratoKey), 'c.contrato_id': null, 'c.estadoContrato': { $ne: 'ANULADO' } }] });
        if (r.modifiedCount) { escritos++; await auditar(db, c, null, c.tipoId, `Tipo del catálogo aprobado el 11/12/2026 para «${c.nombre}» (resoluciones/tipos-contratos.json)`); }
      }
      const despues = await relevar(db, reglas);
      const ok = despues.cambios.length === 0;
      console.log(JSON.stringify({ escritos, respaldo: RESPALDO, verificacion: ok ? 'ok' : 'FALLA', reglas: despues.resumen }, null, 2));
      if (!ok) codigo = 2;
    }
  }
} finally {
  await cliente.close();
}
process.exit(codigo);
