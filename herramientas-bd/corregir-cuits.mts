import { readFileSync } from 'node:fs';
import { MongoClient, ObjectId, type Document } from 'mongodb';
import { cuitEsValido } from '../server/src/compartido/cuit.ts';
import { declaraSinCuit, documentoDeFicha, documentoIdentifica } from '../server/src/compartido/identidadDeFicha.ts';
import { clasificarCuit, digitos, id } from './identidades.mts';
import { baseNoPermitida } from './base-de-trabajo.mts';

/*
  APLICA LAS CORRECCIONES DE CUIT APROBADAS sobre las fichas de `users` de la copia.

  Cada corrección viene de un archivo privado: `[{ "id": "<ficha>", "cuit": "<11 dígitos>", "evidencia": "…" }]`.
  Para una persona sin CUIT argentino se usa `"sinCuit": true` en lugar de `cuit`: la ficha queda
  identificada por su tipo y número de documento, que tienen que estar cargados y no repetirse entre
  quienes declaran no tener CUIT en el tenant.
  La evidencia es texto libre y queda registrada (por ejemplo «calculado desde el DNI y confirmado en el
  Padrón»). La ficha conserva su `_id` y guarda el CUIT anterior en `correccionCuit`. Después se vuelve a
  correr migrar-personas-usuarios.mts, que crea la persona con el CUIT corregido.

  Simula por defecto. Con `--aplicar` escribe en una transacción; repetirla no cambia nada.
*/

const { MONGO_URI, DB } = process.env;
const [archivo, ...resto] = process.argv.slice(2);
if (!MONGO_URI || !DB || baseNoPermitida(DB) || !archivo || resto.some((a) => a !== '--aplicar')) {
  console.error('Uso: MONGO_URI=… DB=weprodu_propuesta node corregir-cuits.mts aprobadas.json [--aplicar]');
  process.exit(1);
}
const aplicar = resto.includes('--aplicar');
const aprobadas: { id: string; cuit?: string; sinCuit?: true; evidencia: string }[] = JSON.parse(readFileSync(archivo, 'utf8'));
if (!Array.isArray(aprobadas) || aprobadas.some((a) => !id(a?.id) || (typeof a.cuit === 'string') === (a.sinCuit === true) || !a.evidencia?.trim())) {
  console.error('Cada corrección necesita id, evidencia y cuit o "sinCuit": true (uno de los dos).');
  process.exit(1);
}
if (new Set(aprobadas.map((a) => id(a.id))).size !== aprobadas.length) {
  console.error('Hay fichas repetidas en el archivo.');
  process.exit(1);
}

const client = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 5000 });
try {
  const db = client.db(DB);
  const informe: Document = { base: DB, modo: aplicar ? 'aplicación' : 'simulación', recibidas: aprobadas.length, aplicables: 0, yaAplicadas: 0, rechazadas: [] as Document[], escritas: 0 };
  await client.withSession(async (session) => session.withTransaction(async () => {
    informe.aplicables = 0; informe.yaAplicadas = 0; informe.rechazadas = []; informe.escritas = 0;
    const fichas = new Map((await db.collection('users').find({ _id: { $in: aprobadas.map((a) => new ObjectId(id(a.id)!)) } }, { session }).toArray()).map((u) => [id(u._id), u]));
    const personas = await db.collection('personas').find({}, { session, projection: { tenantId: 1, cuit: 1, sinCuit: 1, documento: 1, origenIds: 1 } }).toArray();
    const enPersonas = new Set(personas.flatMap((p) => (p.origenIds ?? []).map((o: unknown) => id(o))));
    const solicitudes = new Set((await db.collection('solicitudes').find({}, { session, projection: { personaId: 1 } }).toArray())
      .filter((s) => id(s._id) !== id(s.personaId)).map((s) => id(s._id)));

    const escrituras: Document[] = [];
    // Lo aprobado en esta misma corrida también cuenta: dos entradas no pueden quedarse con la misma identidad.
    const enEstaCorrida = new Set<string>();
    for (const a of aprobadas) {
      const u = fichas.get(id(a.id));
      const rechazarSinCuit = (motivo: string) => informe.rechazadas.push({ id: a.id, motivo });
      if (a.sinCuit === true) {
        if (!u) { rechazarSinCuit('ficha_inexistente'); continue; }
        if (u.correccionCuit && declaraSinCuit(u)) { informe.yaAplicadas++; continue; }
        if (solicitudes.has(id(u._id)) || u.migracionIdentidad || u.isSystem === true) { rechazarSinCuit('no_es_ficha_de_persona'); continue; }
        if (enPersonas.has(id(u._id))) { rechazarSinCuit('ya_esta_en_personas'); continue; }
        const actual = clasificarCuit(u.metadata?.cuit);
        if (actual === 'válido') { rechazarSinCuit('cuit_actual_valido'); continue; }
        const d = documentoDeFicha(u);
        if (!documentoIdentifica(d)) { rechazarSinCuit('documento_insuficiente'); continue; }
        const otraPersona = personas.some((p) => id(p.tenantId) === id(u.tenantId) && p.sinCuit === true && p.documento?.tipoId === d.tipoId && p.documento?.numero === d.numero);
        const otraFicha = (await db.collection('users').find({ tenantId: u.tenantId, _id: { $ne: u._id }, 'metadata.sinCuit': true, migracionIdentidad: { $exists: false } },
          { session, projection: { 'metadata.tipoDocumentoId': 1, 'metadata.documento': 1 } }).toArray())
          .some((o) => { const od = documentoDeFicha(o); return od.tipoId === d.tipoId && od.numero === d.numero; });
        const clave = `${id(u.tenantId)}/documento/${d.tipoId}/${d.numero}`;
        if (otraPersona || otraFicha || enEstaCorrida.has(clave)) { rechazarSinCuit('documento_usado_por_otro_registro'); continue; }
        enEstaCorrida.add(clave);
        informe.aplicables++;
        escrituras.push({ updateOne: { filter: { _id: u._id, correccionCuit: { $exists: false } },
          update: { $set: { 'metadata.sinCuit': true, correccionCuit: { cuitAnterior: u.metadata?.cuit ?? null, motivo: `cuit_${actual}`, declaraSinCuit: true, evidencia: a.evidencia.trim(), aplicadaEl: new Date() } },
            $unset: { 'metadata.cuit': '' } } } });
        continue;
      }
      const cuit = digitos(a.cuit);
      const rechazar = (motivo: string) => informe.rechazadas.push({ id: a.id, motivo });
      if (!u) { rechazar('ficha_inexistente'); continue; }
      if (u.correccionCuit && digitos(u.metadata?.cuit) === cuit) { informe.yaAplicadas++; continue; }
      if (solicitudes.has(id(u._id)) || u.migracionIdentidad || u.isSystem === true) { rechazar('no_es_ficha_de_persona'); continue; }
      if (enPersonas.has(id(u._id))) { rechazar('ya_esta_en_personas'); continue; }
      if (!cuitEsValido(cuit)) { rechazar('cuit_nuevo_invalido'); continue; }
      // Otro registro del tenant con el mismo CUIT es una unificación, no una corrección.
      const otraPersona = personas.some((p) => id(p.tenantId) === id(u.tenantId) && p.cuit === cuit);
      const otraFicha = await db.collection('users').countDocuments({ tenantId: u.tenantId, _id: { $ne: u._id }, 'metadata.cuit': { $in: [cuit, a.cuit!] }, migracionIdentidad: { $exists: false } }, { session });
      if (otraPersona || otraFicha || enEstaCorrida.has(`${id(u.tenantId)}/cuit/${cuit}`)) { rechazar('cuit_usado_por_otro_registro'); continue; }
      enEstaCorrida.add(`${id(u.tenantId)}/cuit/${cuit}`);
      const actual = clasificarCuit(u.metadata?.cuit);
      const duplicado = actual === 'válido' && await db.collection('users').countDocuments({ tenantId: u.tenantId, _id: { $ne: u._id }, 'metadata.cuit': u.metadata.cuit }, { session }) > 0;
      if (actual === 'válido' && !duplicado) { rechazar('cuit_actual_valido_y_unico'); continue; }
      informe.aplicables++;
      escrituras.push({ updateOne: { filter: { _id: u._id, 'metadata.cuit': u.metadata?.cuit ?? null, correccionCuit: { $exists: false } },
        update: { $set: { 'metadata.cuit': cuit, correccionCuit: { cuitAnterior: u.metadata?.cuit ?? null, motivo: duplicado ? 'cuit_duplicado' : `cuit_${actual}`, evidencia: a.evidencia.trim(), aplicadaEl: new Date() } } } } });
    }
    if (aplicar && escrituras.length) informe.escritas = (await db.collection('users').bulkWrite(escrituras, { session })).modifiedCount;
    if (aplicar && informe.escritas !== informe.aplicables) throw new Error('Una ficha cambió durante la corrección.');
  }));
  console.log(JSON.stringify(informe, null, 2));
  if (informe.rechazadas.length) process.exitCode = 1;
} catch (error) {
  const e = error as Error & { codeName?: string; code?: string };
  console.error('Falló la corrección de CUIT.', e.name, e.codeName ?? e.code ?? e.message);
  process.exitCode = 1;
} finally {
  await client.close();
}
