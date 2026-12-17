import { writeFileSync } from 'node:fs';
import { MongoClient, type Db, type Document } from 'mongodb';
import { baseNoPermitida } from './base-de-trabajo.mts';

/*
  PROPUESTA DE TIPO DEL CATÁLOGO PARA LOS CONTRATOS QUE NO LO TIENEN (D3). SÓLO LEE.

  Para extraer los contratos a `contratos` cada uno necesita su `tipoContratoId`. Los importados de FRAME
  no tienen `contrato_id`: sólo el número de tipo de FRAME, que no identifica un tipo (el 7 es «Eventual
  Talento» y también «Eventual Talento Surrender Nudity rider»), y el nombre, que es la mejor pista.

  Agrupa por nombre y proyecto los contratos sin tipo del catálogo y propone, con la regla y la evidencia
  de cada grupo:
    1. `nombre exacto`: el nombre es el de un tipo del catálogo.
    2. `sin el sufijo del cliente`: el nombre sin « - Reelshort» al final es el de un tipo.
    3. `por proyecto`: los demás contratos del proyecto usan un único tipo del catálogo de la misma
       familia (Crew, Talento, Músico). No cuentan los contratos duplicados (ver abajo): en un proyecto
       de 2025 los duplicados llevan el nombre de un tipo de otra producción.
    4. `único de la familia`: el catálogo tiene un solo tipo de esa familia.
    5. `a decidir`: no hay tipo que corresponda (hay que crearlo o restaurarlo).
  También agrupa los que apuntan a un tipo que ya no existe.

  Aparte informa los CONTRATOS DUPLICADOS: dos contratos vivos del mismo vínculo con las mismas fechas
  de alta y de baja. No es un problema de tipo, pero la extracción tiene que saber cuál queda. Un
  contrato sin tipo que tiene un duplicado con tipo lleva esa marca en su evidencia.

  Escribe la propuesta completa, contrato por contrato, en `SALIDA` (un JSON para `privado/`, fuera de
  Git) y muestra el resumen. Nada se aplica: la extracción tomará las resoluciones aprobadas de ese
  archivo (§9.4).
*/

const { MONGO_URI, DB, SALIDA } = process.env;
if (!MONGO_URI || !DB || baseNoPermitida(DB) || process.argv.length > 2) {
  console.error('Uso: MONGO_URI=… DB=weprodu_propuesta [SALIDA=../privado/propuesta.json] node proponer-tipos-contratos.mts');
  process.exit(1);
}

const s = (v: unknown) => (v == null ? '' : String(v));
const norm = (v: unknown) => s(v).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');
const dia = (v: unknown) => s(v).trim().slice(0, 10);
const familia = (nombre: string) => (/\bcrew\b/.test(nombre) ? 'crew' : /\btalento\b/.test(nombre) ? 'talento' : /\bmusico\b/.test(nombre) ? 'musico' : '');
const SUFIJOS_DE_CLIENTE = [/\s*-\s*reelshort$/];

type Contrato = { up: string; pos: number; clave: string; nombre: string; frame: unknown; proyecto: string; alta: string; baja: string; contratoId: string };
type Propuesta = { regla: string; tipoId?: string; tipo?: string; confianza: 'alta' | 'media' | 'baja' | 'decidir'; evidencia: string };

async function main(db: Db) {
  const tipos = await db.collection('tipos_contratos').find({}, { projection: { name: 1, isActive: 1 } }).toArray();
  // El catálogo de FRAME (`infos` de tipo «contrato»): qué nombre tenía cada número.
  const frameNombre = new Map((await db.collection('infos').find({ type: 'contrato' }, { projection: { name: 1, 'data.id': 1, 'data.nombre': 1 } }).toArray()).map((i) => [s(i.data?.id), s(i.name || i.data?.nombre).trim()]));
  const tipoPorNombre = new Map(tipos.map((t) => [norm(t.name), t]));
  const tipoPorId = new Map(tipos.map((t) => [s(t._id), t]));
  const proyectos = new Map((await db.collection('projects').find({}, { projection: { name: 1 } }).toArray()).map((p) => [s(p._id), s(p.name)]));

  // Todos los contratos vivos, con el tipo que ya resuelven (por id o por nombre).
  const todos: (Contrato & { tipoResuelto: string | null })[] = [];
  for await (const up of db.collection('users_&_projects').find({}, { projection: { projectId: 1, contracts: 1 } })) {
    (up.contracts ?? []).forEach((c: Document, pos: number) => {
      if (c?.estadoContrato === 'ANULADO') return;
      const porId = c?.contrato_id && tipoPorId.has(s(c.contrato_id)) ? s(c.contrato_id) : null;
      const porNombre = tipoPorNombre.get(norm(c?.nombre_contrato));
      todos.push({ up: s(up._id), pos, clave: s(c?.contratoKey), nombre: s(c?.nombre_contrato).trim(), frame: c?.tipo_contrato_id ?? null, proyecto: proyectos.get(s(up.projectId)) ?? s(up.projectId), alta: dia(c?.fecha_alta_contrato), baja: dia(c?.fecha_baja_contrato), contratoId: s(c?.contrato_id), tipoResuelto: porId ?? (c?.contrato_id ? null : porNombre ? s(porNombre._id) : null) });
    });
  }
  const porVinculo = new Map<string, typeof todos>();
  for (const c of todos) porVinculo.set(c.up, [...(porVinculo.get(c.up) ?? []), c]);
  // Duplicados: mismo vínculo, mismas fechas de alta y de baja.
  const gemeloDe = new Map<(typeof todos)[number], (typeof todos)[number]>();
  for (const lista of porVinculo.values()) {
    const porFechas = new Map<string, typeof todos>();
    for (const c of lista) if (c.alta) porFechas.set(`${c.alta}|${c.baja}`, [...(porFechas.get(`${c.alta}|${c.baja}`) ?? []), c]);
    for (const l of porFechas.values()) if (l.length > 1) for (const c of l) gemeloDe.set(c, l.find((o) => o !== c && o.tipoResuelto) ?? l.find((o) => o !== c)!);
  }

  const sinSufijo = (nombre: string) => { let n = norm(nombre); for (const re of SUFIJOS_DE_CLIENTE) n = n.replace(re, ''); return n; };
  // Tipos que usan los contratos resueltos de cada proyecto (por id, nombre exacto o sin el sufijo).
  const tiposDelProyecto = new Map<string, Map<string, number>>();
  for (const c of todos) {
    if (gemeloDe.has(c)) continue;
    const t = c.tipoResuelto ?? (tipoPorNombre.get(sinSufijo(c.nombre)) ? s(tipoPorNombre.get(sinSufijo(c.nombre))!._id) : null);
    if (!t) continue;
    const m = tiposDelProyecto.get(c.proyecto) ?? new Map();
    m.set(t, (m.get(t) ?? 0) + 1);
    tiposDelProyecto.set(c.proyecto, m);
  }

  const proponer = (c: (typeof todos)[number]): Propuesta | null => {
    if (c.tipoResuelto) return null;
    const exacto = tipoPorNombre.get(norm(c.nombre));
    if (exacto) return { regla: 'nombre exacto', tipoId: s(exacto._id), tipo: exacto.name, confianza: 'alta', evidencia: 'el nombre es el del tipo' };
    const recortado = tipoPorNombre.get(sinSufijo(c.nombre));
    if (recortado) return { regla: 'sin el sufijo del cliente', tipoId: s(recortado._id), tipo: recortado.name, confianza: 'alta', evidencia: `«${c.nombre}» sin « - Reelshort»` };
    const fam = familia(norm(c.nombre));
    if (fam) {
      const delProyecto = [...(tiposDelProyecto.get(c.proyecto) ?? new Map()).entries()].filter(([t]) => familia(norm(tipoPorId.get(t)?.name)) === fam);
      if (delProyecto.length === 1) {
        const t = tipoPorId.get(delProyecto[0][0])!;
        return { regla: 'por proyecto', tipoId: s(t._id), tipo: t.name, confianza: 'media', evidencia: `en «${c.proyecto}» los contratos ${fam} con tipo usan sólo «${t.name}» (${delProyecto[0][1]})` };
      }
      const delCatalogo = tipos.filter((t) => familia(norm(t.name)) === fam);
      if (delCatalogo.length === 1 && delProyecto.length === 0) return { regla: 'único de la familia', tipoId: s(delCatalogo[0]._id), tipo: delCatalogo[0].name, confianza: 'media', evidencia: `el catálogo tiene un solo tipo ${fam}` };
      return { regla: 'a decidir', confianza: 'decidir', evidencia: delProyecto.length ? `en «${c.proyecto}» hay ${delProyecto.length} tipos ${fam}` : `ningún tipo ${fam} del catálogo corresponde a «${c.proyecto}»` };
    }
    return { regla: 'a decidir', confianza: 'decidir', evidencia: 'no hay tipo con ese nombre ni familia' };
  };

  const grupos = new Map<string, { nombre: string; proyecto: string; frame: Set<string>; propuesta: Propuesta; contratos: Contrato[]; altas: string[] }>();
  const inexistentes = new Map<string, { contratoId: string; nombre: string; proyectos: Set<string>; contratos: Contrato[] }>();
  for (const c of todos) {
    if (c.contratoId && !tipoPorId.has(c.contratoId)) {
      const g = inexistentes.get(c.contratoId) ?? { contratoId: c.contratoId, nombre: c.nombre, proyectos: new Set(), contratos: [] };
      g.proyectos.add(c.proyecto);
      g.contratos.push(c);
      inexistentes.set(c.contratoId, g);
      continue;
    }
    const p = proponer(c);
    if (!p) continue;
    const g0 = gemeloDe.get(c);
    if (g0) p.evidencia += ` · DUPLICADO de «${g0.nombre}» (mismas fechas)`;
    const k = `${c.nombre}|${c.proyecto}|${p.regla}|${p.tipoId ?? ''}|${gemeloDe.has(c)}`;
    const g = grupos.get(k) ?? { nombre: c.nombre, proyecto: c.proyecto, frame: new Set(), propuesta: p, contratos: [], altas: [] };
    g.frame.add(s(c.frame));
    g.contratos.push(c);
    if (c.alta) g.altas.push(c.alta);
    grupos.set(k, g);
  }

  const resumen = [...grupos.values()].sort((a, b) => b.contratos.length - a.contratos.length).map((g) => ({
    nombre: g.nombre, proyecto: g.proyecto, contratos: g.contratos.length, frame: [...g.frame].map((f) => `${f}${frameNombre.has(f) ? ` (${frameNombre.get(f)})` : ''}`).join(', '), altas: g.altas.length ? `${g.altas.sort()[0]} a ${g.altas.sort().at(-1)}` : '',
    regla: g.propuesta.regla, propuesta: g.propuesta.tipo ?? '—', confianza: g.propuesta.confianza, evidencia: g.propuesta.evidencia,
  }));
  const tiposInexistentes = [...inexistentes.values()].map((g) => ({ contratoId: g.contratoId, nombre: g.nombre, proyectos: [...g.proyectos], contratos: g.contratos.length, propuesta: 'a decidir: recrear el tipo con su _id o asignar uno del catálogo' }));
  // El informe de duplicados, por proyecto y par de nombres.
  const duplicados: Record<string, number> = {};
  const paresVistos = new Set<string>();
  let pares = 0;
  for (const [c, o] of gemeloDe) {
    const k = [`${c.up}:${c.pos}`, `${o.up}:${o.pos}`].sort().join('|');
    if (paresVistos.has(k)) continue;
    paresVistos.add(k);
    pares++;
    const nombres = [c.nombre, o.nombre].sort().join(' + ');
    duplicados[`${c.proyecto} · ${nombres}`] = (duplicados[`${c.proyecto} · ${nombres}`] ?? 0) + 1;
  }
  const totales: Record<string, number> = {};
  for (const r of resumen) totales[`${r.regla} (${r.confianza})`] = (totales[`${r.regla} (${r.confianza})`] ?? 0) + r.contratos;

  const vinculosConDuplicados = new Set([...gemeloDe.keys()].map((c) => c.up)).size;
  console.log(JSON.stringify({ base: DB, totales, grupos: resumen, tiposInexistentes, duplicados: { pares, contratos: gemeloDe.size, vinculos: vinculosConDuplicados, porProyectoYNombres: Object.fromEntries(Object.entries(duplicados).sort((a, b) => b[1] - a[1])) } }, null, 2));
  if (SALIDA) {
    const listaDuplicados = [...gemeloDe].map(([c, o]) => ({ up: c.up, pos: c.pos, clave: c.clave, nombre: c.nombre, conPos: o.pos, conClave: o.clave, conNombre: o.nombre, alta: c.alta, baja: c.baja }));
    writeFileSync(SALIDA, JSON.stringify({ base: DB, generado: new Date().toISOString(), grupos: [...grupos.values()].map((g) => ({ ...g, frame: [...g.frame] })), tiposInexistentes: [...inexistentes.values()].map((g) => ({ ...g, proyectos: [...g.proyectos] })), duplicados: listaDuplicados }, null, 1), { mode: 0o600 });
    console.error(`Propuesta contrato por contrato en ${SALIDA}`);
  }
}

const cliente = await MongoClient.connect(MONGO_URI);
try {
  await main(cliente.db(DB));
} finally {
  await cliente.close();
}
