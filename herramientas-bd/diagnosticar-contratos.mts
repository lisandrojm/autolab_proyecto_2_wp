import { MongoClient, type Db, type Document } from 'mongodb';
import { baseNoPermitida } from './base-de-trabajo.mts';

/*
  DIAGNÓSTICO ANTES DE EXTRAER LOS CONTRATOS (D3, §8.2 «Contratos» y §9.2 puntos 1 a 3). SÓLO LEE.

  Hoy cada contrato vive dentro de `users_&_projects.contracts[]`. La etapa 5 los pasa a la colección
  `contratos`, un documento por contrato, con `contratoKey` como `_id`. Antes hay que saber:

  1. La clave. Contratos sin `contratoKey`, con otro tipo o con la clave repetida dentro de un vínculo
     o entre vínculos. Las lápidas (contratos anulados que quedan en el array para no correr las
     posiciones) y su archivo en `contratos_anulados`: el mismo contrato tiene que contarse una vez.
  2. Los vínculos borrados al anular el último contrato (`vinculoEliminado`). Se puede recuperar el
     vínculo con su `_id` si no hay otro de la misma persona y proyecto; si hay otro, se mapea a ése.
  3. Las referencias. Cada colección que nombra un contrato, por clave o por posición (y fechas):
     cuántas resuelven al contrato de su vínculo, cuántas a una lápida, cuántas a otro vínculo y
     cuántas a nada.
  4. Las fechas. La app toma el día de una fecha como sus primeros diez caracteres
     (`fechaISO`, `utils/contratoVigencia.ts`): un texto ISO con hora vale por su fecha en UTC. Si la
     extracción normalizara con la zona de Argentina, las horas entre 00:00 y 02:59 UTC caerían el día
     anterior. Se cuentan.

  `--detalles` lista cada caso que no sea el esperado, un JSON por línea. Contiene IDs: guardarlo fuera
  de Git (umask 077).
*/

const { MONGO_URI, DB } = process.env;
const args = process.argv.slice(2);
if (!MONGO_URI || !DB || baseNoPermitida(DB) || args.some((a) => a !== '--detalles')) {
  console.error('Uso: MONGO_URI=… DB=weprodu_propuesta node diagnosticar-contratos.mts [--detalles]');
  process.exit(1);
}
const detalles = args.includes('--detalles');

const s = (v: unknown) => (v == null ? '' : String(v));
const sumar = (o: Record<string, number>, k: string, n = 1) => { o[k] = (o[k] ?? 0) + n; };
const casos: Document[] = [];
const caso = (tipo: string, datos: Document) => { if (detalles) casos.push({ tipo, ...datos }); };

/** El día que usa la app: los primeros diez caracteres de «AAAA-MM-DD…», o «DD/MM/AAAA». */
function dia(v: unknown): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const t = s(v).trim();
  if (!t) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  const p = t.split(/[-/]/);
  return p.length === 3 && p[2].length === 4 ? `${p[2]}-${p[1].padStart(2, '0')}-${p[0].padStart(2, '0')}` : '';
}
function formato(v: unknown): string {
  if (v == null || v === '') return 'vacío';
  if (v instanceof Date) return 'Date';
  const t = s(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return 'AAAA-MM-DD';
  if (/^\d{4}-\d{2}-\d{2}T/.test(t)) return 'ISO con hora';
  return 'otro';
}
/** ¿El día en Argentina (UTC-3) es otro que el que toma la app? */
function cambiaEnArgentina(v: unknown): boolean {
  const t = v instanceof Date ? v.toISOString() : s(v);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(t)) return false;
  const fecha = new Date(t);
  if (isNaN(fecha.getTime())) return false;
  return new Date(fecha.getTime() - 3 * 3600_000).toISOString().slice(0, 10) !== dia(t);
}

async function main(db: Db) {
  const nombres = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  const catalogo = nombres.has('tipos_contratos') ? 'tipos_contratos' : 'contratos';
  const [vinculos, proyectos, tipos, personas, fichas, anulados, solicitudesCol] = await Promise.all([
    db.collection('users_&_projects').find({}, { projection: { userId: 1, projectId: 1, 'contracts.contratoKey': 1, 'contracts.estadoContrato': 1, 'contracts.fecha_alta_contrato': 1, 'contracts.fecha_baja_contrato': 1, 'contracts.fecha_carga': 1, 'contracts.contrato_id': 1, 'contracts.solicitudId': 1 } }).toArray(),
    db.collection('projects').find({}, { projection: { tenantId: 1 } }).toArray(),
    db.collection(catalogo).distinct('_id'),
    nombres.has('personas') ? db.collection('personas').distinct('_id') : Promise.resolve([]),
    db.collection('users').distinct('_id'),
    db.collection('contratos_anulados').find({}, { projection: { userProjectId: 1, userId: 1, projectId: 1, contratoKey: 1, posicion: 1, vinculoEliminado: 1, origen: 1, 'contrato.fecha_alta_contrato': 1, 'contrato.fecha_baja_contrato': 1 } }).toArray(),
    nombres.has('solicitudes') ? db.collection('solicitudes').distinct('_id') : Promise.resolve([]),
  ]);
  const tenantDe = new Map(proyectos.map((p) => [s(p._id), s(p.tenantId)]));
  const tipoExiste = new Set(tipos.map(s));
  const personaExiste = new Set(personas.map(s));
  const fichaExiste = new Set(fichas.map(s));
  const solicitudExiste = new Set([...solicitudesCol.map(s), ...fichas.map(s)]);
  const vinculoPorId = new Map(vinculos.map((v) => [s(v._id), v]));

  // ── 1. Contratos embebidos y su clave ───────────────────────────────────
  const contratos: Record<string, number> = {};
  const fechas: Record<string, number> = {};
  const porTenant: Record<string, number> = {};
  const porClave = new Map<string, { up: string; pos: number; lapida: boolean }[]>();
  const porSolicitud = new Map<string, { up: string; pos: number }[]>();
  const pares = new Map<string, string[]>();
  for (const v of vinculos) {
    const up = s(v._id);
    const tenant = tenantDe.get(s(v.projectId)) ?? 'sin proyecto';
    sumar(contratos, 'vínculos');
    if (!tenantDe.has(s(v.projectId))) { sumar(contratos, 'vínculos con un proyecto que no existe'); caso('vínculo sin proyecto', { up }); }
    if (!personaExiste.has(s(v.userId))) {
      sumar(contratos, fichaExiste.has(s(v.userId)) ? 'vínculos de una ficha sin persona' : 'vínculos de alguien que no existe');
      caso('vínculo sin persona', { up, userId: s(v.userId) });
    }
    const par = `${s(v.userId)}|${s(v.projectId)}`;
    pares.set(par, [...(pares.get(par) ?? []), up]);
    const lista: Document[] = v.contracts ?? [];
    if (!lista.length) sumar(contratos, 'vínculos sin contratos');
    lista.forEach((c, pos) => {
      sumar(contratos, 'contratos');
      sumar(porTenant, tenant);
      const lapida = c?.estadoContrato === 'ANULADO';
      if (lapida) sumar(contratos, 'lápidas');
      const k = c?.contratoKey;
      if (k == null) { sumar(contratos, 'sin clave'); caso('contrato sin clave', { up, pos }); }
      else {
        if (k?._bsontype !== 'ObjectId') { sumar(contratos, 'clave que no es ObjectId'); caso('clave de otro tipo', { up, pos, tipo: typeof k }); }
        porClave.set(s(k), [...(porClave.get(s(k)) ?? []), { up, pos, lapida }]);
      }
      if (lapida) return;
      if (c?.contrato_id == null || c.contrato_id === '') sumar(contratos, 'sin tipo de contrato');
      else if (!tipoExiste.has(s(c.contrato_id))) { sumar(contratos, 'tipo de contrato que no existe'); caso('tipo inexistente', { up, pos, contrato_id: s(c.contrato_id) }); }
      if (c?.solicitudId) {
        porSolicitud.set(s(c.solicitudId), [...(porSolicitud.get(s(c.solicitudId)) ?? []), { up, pos }]);
        if (!solicitudExiste.has(s(c.solicitudId))) { sumar(contratos, 'solicitud que no existe'); caso('solicitud inexistente', { up, pos, solicitudId: s(c.solicitudId) }); }
      }
      for (const campo of ['fecha_alta_contrato', 'fecha_baja_contrato', 'fecha_carga']) {
        const valor = c?.[campo];
        sumar(fechas, `${campo}: ${formato(valor)}`);
        if (formato(valor) !== 'ISO con hora') continue;
        // A medianoche UTC es la forma en que se guardan las fechas importadas: el día es el de los diez
        // primeros caracteres. Otra hora es rara en una fecha de contrato y se lista para revisarla.
        const medianoche = /T00:00:00(\.000)?Z$/.test(s(valor));
        sumar(fechas, `${campo}: ISO ${medianoche ? 'a medianoche UTC' : 'con otra hora'}`);
        if (cambiaEnArgentina(valor)) sumar(fechas, `${campo}: otro día si se lee en hora de Argentina`);
        if (!medianoche && campo !== 'fecha_carga') caso('fecha de contrato con hora', { up, pos, campo, valor: s(valor) });
      }
      const alta = dia(c?.fecha_alta_contrato), baja = dia(c?.fecha_baja_contrato);
      if (alta && baja && baja < alta) { sumar(fechas, 'baja anterior al alta'); caso('baja anterior al alta', { up, pos, alta, baja }); }
    });
  }
  for (const [k, l] of porClave) {
    if (l.length < 2) continue;
    const vinculosDistintos = new Set(l.map((x) => x.up)).size;
    sumar(contratos, vinculosDistintos === 1 ? 'claves repetidas dentro de un vínculo' : 'claves repetidas entre vínculos');
    caso('clave repetida', { clave: k, en: l });
  }
  for (const [sol, l] of porSolicitud) {
    if (l.length < 2) continue;
    sumar(contratos, new Set(l.map((x) => x.up)).size === 1 ? 'solicitudes con varios contratos en el mismo vínculo' : 'solicitudes con contratos en varios vínculos');
    caso('solicitud con varios contratos', { solicitudId: sol, en: l });
  }
  for (const [par, ups] of pares) if (ups.length > 1) { sumar(contratos, 'pares persona y proyecto con más de un vínculo'); caso('vínculo duplicado', { par, ups }); }

  // ── 2. Contratos anulados y vínculos borrados ───────────────────────────
  const archivo: Record<string, number> = {};
  const archivadas = new Map(anulados.map((a) => [s(a.contratoKey), a]));
  for (const a of anulados) {
    sumar(archivo, 'archivados');
    const enArray = porClave.get(s(a.contratoKey)) ?? [];
    const suVinculo = vinculoPorId.get(s(a.userProjectId));
    const enSuVinculo = enArray.filter((x) => x.up === s(a.userProjectId));
    if (enSuVinculo.some((x) => !x.lapida)) { sumar(archivo, 'conflicto: la clave sigue viva en su vínculo'); caso('anulado vivo', { clave: s(a.contratoKey), up: s(a.userProjectId) }); }
    else if (enSuVinculo.length) sumar(archivo, 'con su lápida en el vínculo');
    else if (suVinculo) { sumar(archivo, 'su vínculo existe pero sin la lápida'); caso('anulado sin lápida', { clave: s(a.contratoKey), up: s(a.userProjectId) }); }
    if (enArray.some((x) => x.up !== s(a.userProjectId))) { sumar(archivo, 'conflicto: la clave está en otro vínculo'); caso('anulado en otro vínculo', { clave: s(a.contratoKey), en: enArray }); }
    if (!suVinculo) {
      const otros = pares.get(`${s(a.userId)}|${s(a.projectId)}`) ?? [];
      const decision = !tenantDe.has(s(a.projectId)) || !(personaExiste.has(s(a.userId)) || fichaExiste.has(s(a.userId)))
        ? 'vínculo borrado: revisar a mano (falta la persona o el proyecto)'
        : otros.length === 0 ? 'vínculo borrado: recuperarlo con su _id' : otros.length === 1 ? 'vínculo borrado: hay otro de la misma persona y proyecto' : 'vínculo borrado: hay varios otros, revisar';
      sumar(archivo, decision);
      caso(decision, { clave: s(a.contratoKey), up: s(a.userProjectId), otros });
    }
  }
  for (const [k, l] of porClave) if (l.some((x) => x.lapida) && !archivadas.has(k)) { sumar(archivo, 'lápidas sin su contrato archivado'); caso('lápida sin archivo', { clave: k, en: l }); }

  // ── 3. Referencias a contratos ──────────────────────────────────────────
  type Ref = { up: unknown; clave?: unknown; pos?: unknown; alta?: unknown; baja?: unknown; doc: unknown };
  const fuentes: [string, () => AsyncIterable<Ref>][] = [];
  const top = (coleccion: string, campoPos: string | null, campoBaja?: string, campoAlta?: string) => fuentes.push([coleccion, async function* () {
    if (!nombres.has(coleccion)) return;
    for await (const d of db.collection(coleccion).find({ userProjectId: { $ne: null } })) yield { up: d.userProjectId, clave: d.contratoKey, pos: campoPos ? d[campoPos] : undefined, baja: campoBaja ? d[campoBaja] : undefined, alta: campoAlta ? d[campoAlta] : undefined, doc: d._id };
  }]);
  const enArreglo = (coleccion: string, arreglo: string) => fuentes.push([`${coleccion}.${arreglo}`, async function* () {
    if (!nombres.has(coleccion)) return;
    // `$elemMatch`: con `{"arreglo.userProjectId": {$ne: null}}` se pierde el documento entero si algún elemento no tiene vínculo.
    for await (const d of db.collection(coleccion).find({ [arreglo]: { $elemMatch: { userProjectId: { $ne: null } } } }, { projection: { [arreglo]: 1 } })) for (const x of d[arreglo] ?? []) if (x?.userProjectId) yield { up: x.userProjectId, clave: x.contratoKey, pos: x.contractIndex, doc: d._id };
  }]);
  top('arca_verificaciones_altas', 'contractIndex', undefined, 'alta');
  top('constancias_arca', 'contractIndex', undefined, 'fechaAlta');
  top('renovaciones_contrato', 'indiceContrato', 'fechaBajaContrato');
  top('recibos_sueldo_enviados', 'contractIndex');
  top('calificaciones', null, 'fechaBajaContrato');
  top('auditoria_contratos', null);
  top('discrepancias_frame', null);
  enArreglo('arca_altas_logs', 'contratos');
  enArreglo('recibos_sueldo_lotes', 'recibos');
  for (const [nombre, campo] of [['users (solicitudes de renovación)', 'metadata.renovacionDe'], ['solicitudes (renovaciones)', 'renovacionDe']] as const) {
    const coleccion = nombre.startsWith('users') ? 'users' : 'solicitudes';
    fuentes.push([nombre, async function* () {
      if (!nombres.has(coleccion)) return;
      for await (const d of db.collection(coleccion).find({ [`${campo}.userProjectId`]: { $ne: null } }, { projection: { [campo]: 1 } })) {
        const r = campo.split('.').reduce((o: any, p) => o?.[p], d);
        yield { up: r.userProjectId, clave: r.contratoKey, pos: r.indiceContrato, baja: r.fechaBajaContrato, doc: d._id };
      }
    }]);
  }
  fuentes.push(['documentos_generados.contrato', async function* () {
    for await (const d of db.collection('documentos_generados').find({ userProjectId: { $ne: null }, contrato: { $ne: null } }, { projection: { userProjectId: 1, contrato: 1 } })) yield { up: d.userProjectId, pos: d.contrato?.indice, alta: d.contrato?.alta, baja: d.contrato?.baja, doc: d._id };
  }]);

  const referencias: Record<string, Record<string, number>> = {};
  for (const [nombre, leer] of fuentes) {
    const r: Record<string, number> = {};
    for await (const ref of leer()) {
      sumar(r, 'total');
      const up = s(ref.up);
      const v = vinculoPorId.get(up);
      const lista: Document[] = v?.contracts ?? [];
      const coincideFecha = (c: Document | undefined) => !!c && (!ref.alta || dia(ref.alta) === dia(c.fecha_alta_contrato)) && (!ref.baja || dia(ref.baja) === dia(c.fecha_baja_contrato));
      let clase: string;
      if (ref.clave != null) {
        const donde = porClave.get(s(ref.clave)) ?? [];
        const aqui = donde.find((x) => x.up === up);
        if (aqui) clase = aqui.lapida ? 'clave: lápida de su vínculo' : 'clave: contrato de su vínculo';
        else if (archivadas.has(s(ref.clave))) clase = 'clave: anulado de un vínculo borrado';
        else if (donde.length) clase = 'clave: contrato de OTRO vínculo';
        else clase = 'clave: no existe';
        if (aqui && Number.isInteger(ref.pos) && ref.pos !== aqui.pos) sumar(r, '  (la posición guardada no es la del contrato)');
      } else if (!v) {
        clase = archivadas.size && anulados.some((a) => s(a.userProjectId) === up) ? 'sin clave: vínculo borrado al anular' : 'sin clave: el vínculo no existe';
      } else if (ref.alta || ref.baja) {
        const porFecha = lista.map((c, i) => ({ c, i })).filter(({ c }) => c?.estadoContrato !== 'ANULADO' && coincideFecha(c));
        const enPos = Number.isInteger(ref.pos) ? lista[ref.pos as number] : undefined;
        clase = porFecha.length === 1 ? (porFecha[0].i === ref.pos || ref.pos == null ? 'sin clave: fechas y posición coinciden' : 'sin clave: las fechas señalan otra posición')
          : porFecha.length > 1 ? (enPos && coincideFecha(enPos) ? 'sin clave: varias con esas fechas, la posición desempata' : 'sin clave: ambigua (varias con esas fechas)')
          : enPos ? 'sin clave: ninguna con esas fechas (queda la posición)' : 'sin clave: sin fechas que coincidan ni posición válida';
      } else if (Number.isInteger(ref.pos)) {
        const c = lista[ref.pos as number];
        clase = !c ? 'sin clave: posición fuera de rango' : c.estadoContrato === 'ANULADO' ? 'sin clave: posición en una lápida' : 'sin clave: sólo la posición';
      } else clase = 'sin clave ni posición';
      sumar(r, clase);
      if (!/contrato de su vínculo|fechas y posición coinciden/.test(clase)) caso(`${nombre}: ${clase}`, { doc: s(ref.doc), up, clave: s(ref.clave), pos: ref.pos ?? null });
    }
    if (r.total) referencias[nombre] = r;
  }

  console.log(JSON.stringify({ base: DB, catalogo, contratos, contratosPorTenant: porTenant, fechas, anulados: archivo, referencias }, null, 2));
  for (const c of casos) console.log(JSON.stringify(c));
}

const cliente = await MongoClient.connect(MONGO_URI);
try {
  await main(cliente.db(DB));
} finally {
  await cliente.close();
}
