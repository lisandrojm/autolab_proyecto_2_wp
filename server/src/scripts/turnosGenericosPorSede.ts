import "dotenv/config";
import { fileURLToPath } from "node:url";
import mongoose, { Types } from "mongoose";
import { connectDB, disconnectDB } from "../config/db.js";
import { Tenant } from "../models/Tenant.js";
import { Project } from "../models/Project.js";
import { Shift } from "../models/Shift.js";
import { Client } from "../models/Client.js";
import { Area } from "../models/Area.js";
import { idDe, sedeDe, sedePrincipalDe, turnoValeEnSede } from "../compartido/areaTurno.js";
import { horariosPorSedeDe, type HorarioPorSede } from "../compartido/horarioTurno.js";
import { contextoDeScript } from "../utils/contextoAuditoria.js";
import { exigirContratosEmbebidos } from "./soloContratosEmbebidos.js";

/**
 * DEL «UN TURNO POR SEDE Y HORARIO» A TURNOS GENÉRICOS CON HORARIO POR PROYECTO (04/12/2026).
 *
 * El catálogo de Demo tenía «Huidobro Mañana» (08–16), «Huidobro Tarde» (14–22), «Tronador Mañana» (09–15)
 * y «Tronador Tarde» (11–17): un turno por sede y horario. Desde `compartido/horarioTurno.ts` cada proyecto
 * fija a qué hora va cada turno en cada sede, así que alcanza con Mañana/Tarde/Noche/Trasnoche. Este script:
 *
 *   1. En cada proyecto que usa uno de los cuatro, lo cambia por el genérico (Mañana / Tarde) en
 *      `areasConfig`, `teamConfig` (asignaciones y el `shiftId` viejo), `coordinatorAssignments` y `turnos`,
 *      y escribe en `metadata.horariosPorSede` el horario del viejo PARA LA SEDE DE ESA FILA. Si el proyecto
 *      ya fija otro horario para (sede, turno), se deja el suyo y se avisa.
 *   2. Borra los cuatro turnos, pero SÓLO si nada más los referencia: contratos (`users_&_projects`), el
 *      espejo en `users`, partes (`requests`), planes de vacaciones, plantillas de equipo, links de registro
 *      y pedidos. Esas referencias no se reescriben acá (los contratos no se tocan; ver decisión 1 del plan:
 *      hora_inicio/hora_fin quedan como están). Si hay alguna, el turno se deja y se lista.
 *   3. Mañana, Tarde, Noche y Trasnoche quedan sin sedes (`sedeIds: []` = valen en todas): el horario de
 *      cada sede lo pone el proyecto.
 *
 * Al final verifica, proyecto activo por proyecto activo, que ninguna fila quede con un turno que ya no vale
 * en su sede (antes / después), y lista aparte los proyectos del cliente La Nación.
 *
 * Idempotente: corrido dos veces, la segunda no encuentra nada que hacer.
 * DRY por defecto: lista los cambios y no escribe. Con `--commit` escribe.
 *
 *   TENANT_SLUG=demo-tenant ./node_modules/.bin/dotenv -e .env.production -- ./node_modules/.bin/tsx src/scripts/turnosGenericosPorSede.ts
 *   ... y con --commit al final para aplicar.
 */

export const REEMPLAZOS: { viejo: string; nuevo: string }[] = [
  { viejo: "Huidobro Mañana", nuevo: "Mañana" },
  { viejo: "Huidobro Tarde", nuevo: "Tarde" },
  { viejo: "Tronador Mañana", nuevo: "Mañana" },
  { viejo: "Tronador Tarde", nuevo: "Tarde" },
];
export const GENERICOS = ["Mañana", "Tarde", "Noche", "Trasnoche"];

const norm = (s: unknown) => String(s || "").normalize("NFC").trim().toLowerCase();

export interface TurnoViejo {
  id: string;
  nombre: string;
  nuevoId: string;
  nuevoNombre: string;
  startTime: string;
  endTime: string;
}

export interface PlanDelProyecto {
  cambios: string[];
  avisos: string[];
  set: Record<string, unknown> | null;
}

/**
 * Lo que cambia en UN proyecto (puro: recibe el proyecto crudo y devuelve el `$set` y lo que hay que contar).
 * `viejos` por id. Devuelve `set: null` si no hay nada que cambiar.
 */
export function planDelProyecto(p: any, viejos: Map<string, TurnoViejo>, nombreArea: (id: string) => string = (id) => id): PlanDelProyecto {
  const cambios: string[] = [];
  const avisos: string[] = [];
  const principal = sedePrincipalDe(p.metadata);
  const mapear = (s: unknown): string => viejos.get(idDe(s))?.nuevoId ?? idDe(s);
  const esViejo = (s: unknown) => viejos.has(idDe(s));
  const set: Record<string, unknown> = {};

  // 1. areasConfig + los horarios que escribe en la sede de cada fila.
  let horarios: HorarioPorSede[] = horariosPorSedeDe(p);
  const areasConfig = (p.areasConfig || []).map((fila: any) => {
    const ids: unknown[] = fila.shiftIds || [];
    if (!ids.some(esViejo)) return fila;
    const sede = sedeDe(fila.sedeId) ?? sedeDe(principal);
    const nuevos: string[] = [];
    for (const s of ids) {
      const v = viejos.get(idDe(s));
      const id = v ? v.nuevoId : idDe(s);
      if (!nuevos.includes(id)) nuevos.push(id);
      if (!v) continue;
      cambios.push(`areasConfig: área ${nombreArea(idDe(fila.areaId))} sede ${sede ?? "—"}: «${v.nombre}» → «${v.nuevoNombre}»`);
      if (sede == null) {
        avisos.push(`fila del área ${nombreArea(idDe(fila.areaId))} sin sede (el proyecto no tiene sedes): «${v.nuevoNombre}» queda con el horario del catálogo, no ${v.startTime}–${v.endTime}`);
        continue;
      }
      const ya = horarios.find((h) => h.sedeId === sede && h.shiftId === v.nuevoId);
      if (ya && (ya.startTime !== v.startTime || ya.endTime !== v.endTime)) {
        avisos.push(`sede ${sede}: el proyecto ya fija «${v.nuevoNombre}» ${ya.startTime}–${ya.endTime}; queda ése (el viejo «${v.nombre}» era ${v.startTime}–${v.endTime})`);
      } else if (!ya) {
        horarios = [...horarios, { sedeId: sede, shiftId: v.nuevoId, startTime: v.startTime, endTime: v.endTime }];
        cambios.push(`horariosPorSede: sede ${sede} «${v.nuevoNombre}» ${v.startTime}–${v.endTime}`);
      }
    }
    if (nuevos.length < ids.length) avisos.push(`área ${nombreArea(idDe(fila.areaId))} sede ${sede ?? "—"}: ya tenía el genérico y el viejo; quedan unidos`);
    return { ...fila, shiftIds: nuevos.map((id) => new Types.ObjectId(id)) };
  });
  if (cambios.length) {
    set.areasConfig = areasConfig;
    set["metadata.horariosPorSede"] = horarios.map((h) => ({ ...h, shiftId: new Types.ObjectId(h.shiftId) }));
  }

  // 2. teamConfig: asignaciones por área y el shiftId viejo de una sola área.
  let tocaEquipo = false;
  let miembros = 0;
  const teamConfig = (p.teamConfig || []).map((m: any) => {
    const tocaAsignaciones = (m.areaShiftAssignments || []).some((a: any) => (a.shiftIds || []).some(esViejo));
    const tocaShiftId = !!m.shiftId && esViejo(m.shiftId);
    if (!tocaAsignaciones && !tocaShiftId) return m;
    tocaEquipo = true;
    miembros++;
    const asignaciones = (m.areaShiftAssignments || []).map((a: any) => {
      if (!(a.shiftIds || []).some(esViejo)) return a;
      const ids = [...new Set((a.shiftIds || []).map(mapear))] as string[];
      return { ...a, shiftIds: ids.map((id) => new Types.ObjectId(id)) };
    });
    return { ...m, areaShiftAssignments: asignaciones, ...(tocaShiftId ? { shiftId: new Types.ObjectId(mapear(m.shiftId)) } : {}) };
  });
  if (tocaEquipo) {
    set.teamConfig = teamConfig;
    cambios.push(`teamConfig: ${miembros} miembro(s) pasan al genérico`);
  }

  // 3. coordinatorAssignments: el genérico; si queda duplicado exacto (misma persona, área, turno, sede), uno solo.
  const coords: any[] = p.coordinatorAssignments || [];
  if (coords.some((a) => esViejo(a.shiftId))) {
    const vistos = new Set<string>();
    const nuevos: any[] = [];
    for (const a of coords) {
      const shiftId = mapear(a.shiftId);
      const clave = `${idDe(a.userId)}|${idDe(a.areaId)}|${shiftId}|${sedeDe(a.sedeId) ?? ""}`;
      if (vistos.has(clave)) {
        avisos.push(`coordinación duplicada al unificar (persona ${idDe(a.userId)}, área ${nombreArea(idDe(a.areaId))}): queda una`);
        continue;
      }
      vistos.add(clave);
      nuevos.push(esViejo(a.shiftId) ? { ...a, shiftId: new Types.ObjectId(shiftId) } : a);
    }
    const porCombo = new Map<string, Set<string>>();
    for (const a of nuevos) {
      const k = `${idDe(a.areaId)}|${idDe(a.shiftId)}|${sedeDe(a.sedeId) ?? ""}`;
      porCombo.set(k, (porCombo.get(k) || new Set()).add(idDe(a.userId)));
    }
    for (const [k, us] of porCombo) if (us.size > 1) avisos.push(`área|turno|sede ${k} queda con ${us.size} supervisores`);
    set.coordinatorAssignments = nuevos;
    cambios.push(`coordinatorAssignments: ${coords.filter((a) => esViejo(a.shiftId)).length} pasan al genérico`);
  }

  // 4. turnos (lista vieja del proyecto).
  if ((p.turnos || []).some(esViejo)) {
    set.turnos = [...new Set((p.turnos || []).map(mapear))].map((id) => new Types.ObjectId(id as string));
    cambios.push("turnos: pasan al genérico");
  }

  return { cambios, avisos, set: Object.keys(set).length ? set : null };
}

/** Filas de `areasConfig` con un turno que no vale en su sede, con un catálogo dado (para el antes / después). */
export function filasQueNoValen(p: any, turnoPorId: Map<string, { name?: string; sedeIds?: unknown[] }>): string[] {
  const principal = sedePrincipalDe(p.metadata);
  const out: string[] = [];
  for (const fila of p.areasConfig || []) {
    const sede = sedeDe(fila.sedeId) ?? sedeDe(principal);
    for (const s of fila.shiftIds || []) {
      const t = turnoPorId.get(idDe(s));
      if (t && !turnoValeEnSede(t, sede)) out.push(`«${t.name}» en sede ${sede}`);
    }
  }
  return out;
}

async function main() {
  const COMMIT = process.argv.includes("--commit");
  const slug = process.env.TENANT_SLUG?.trim() || "demo-tenant";
  contextoDeScript("turnosGenericosPorSede", { motivo: "turnos genéricos con horario por proyecto y sede" });
  await connectDB();
  // Lee y escribe el array de contratos y `users`: después de la migración (D3, D8) quedan congelados.
  await exigirContratosEmbebidos();
  mongoose.set("debug", false);
  console.log(`\n${COMMIT ? "APLICANDO CAMBIOS (--commit)" : "DRY RUN: no escribe nada (agregá --commit para aplicar)"}  · tenant ${slug}`);

  const tenant: any = await Tenant.findOne({ slug }).select("_id name").lean();
  if (!tenant) throw new Error(`No existe el tenant ${slug}`);
  const tid = tenant._id as Types.ObjectId;

  const areas: any[] = await Area.find({ tenantId: tid }).select("name").lean();
  const nombresDeArea = new Map(areas.map((a) => [String(a._id), String(a.name)]));
  const nombreArea = (id: string) => nombresDeArea.get(id) || id;
  const catalogo: any[] = await Shift.find({ tenantId: tid }).select("name startTime endTime sedeIds").lean();
  const porNombre = (n: string) => catalogo.filter((t) => norm(t.name) === norm(n));

  // Los viejos que todavía existen, con su genérico.
  const viejos = new Map<string, TurnoViejo>();
  for (const r of REEMPLAZOS) {
    const [nuevo, ...otrosNuevos] = porNombre(r.nuevo);
    if (!nuevo) throw new Error(`No existe el turno genérico «${r.nuevo}» en ${slug}`);
    if (otrosNuevos.length) throw new Error(`Hay ${otrosNuevos.length + 1} turnos «${r.nuevo}» en ${slug}: no se sabe a cuál pasar`);
    for (const v of porNombre(r.viejo)) {
      viejos.set(String(v._id), { id: String(v._id), nombre: v.name, nuevoId: String(nuevo._id), nuevoNombre: nuevo.name, startTime: v.startTime, endTime: v.endTime });
    }
  }
  console.log(`\nTurnos a reemplazar: ${viejos.size ? [...viejos.values()].map((v) => `«${v.nombre}» ${v.startTime}–${v.endTime} → «${v.nuevoNombre}»`).join(", ") : "ninguno (ya se corrió)"}`);

  // Catálogo después (para verificar): sin los viejos y con los genéricos sin sedes.
  const despuesPorId = new Map<string, any>(
    catalogo.filter((t) => !viejos.has(String(t._id))).map((t) => [String(t._id), GENERICOS.some((g) => norm(g) === norm(t.name)) ? { ...t, sedeIds: [] } : t]),
  );
  const antesPorId = new Map<string, any>(catalogo.map((t) => [String(t._id), t]));

  // 1. Proyectos.
  const idsViejos = [...viejos.keys()].map((id) => new Types.ObjectId(id));
  const proyectos: any[] = idsViejos.length
    ? await Project.find({ tenantId: tid, $or: [{ "areasConfig.shiftIds": { $in: idsViejos } }, { "teamConfig.areaShiftAssignments.shiftIds": { $in: idsViejos } }, { "teamConfig.shiftId": { $in: idsViejos } }, { "coordinatorAssignments.shiftId": { $in: idsViejos } }, { turnos: { $in: idsViejos } }] })
        .select("name status areasConfig teamConfig coordinatorAssignments turnos metadata.sedeIds metadata.sedeId metadata.horariosPorSede")
        .lean()
    : [];
  console.log(`\n1. Proyectos que usan los turnos viejos: ${proyectos.length}`);
  for (const p of proyectos) {
    const plan = planDelProyecto(p, viejos, nombreArea);
    if (!plan.set) continue;
    console.log(`\n  · ${p.name} (${p.status})`);
    plan.cambios.forEach((c) => console.log(`      ${c}`));
    plan.avisos.forEach((a) => console.log(`      ⚠ ${a}`));
    if (COMMIT) await Project.updateOne({ _id: p._id }, { $set: plan.set });
  }

  // 2. Otras referencias: no se reescriben; el turno con referencias no se borra.
  const db = Project.db;
  // Las grandes, por sus campos (con índice o casi).
  const porCampos: [string, string, (ids: Types.ObjectId[]) => any][] = [
    ["users_&_projects", "contratos", (ids) => ({ $or: [{ "contracts.areaShiftAssignments.shiftIds": { $in: ids } }, { "contracts.shiftId": { $in: ids } }] })],
    ["users", "espejo de proyectos de la persona", (ids) => ({ tenantId: tid, $or: [{ "metadata.projects.shiftId": { $in: ids } }, { "metadata.projects.areaShiftAssignments.shiftIds": { $in: ids } }, { turnos: { $in: ids } }] })],
    ["requests", "partes y pedidos", (ids) => ({ tenantId: tid, $or: [{ shiftId: { $in: ids } }, { "attendance.shiftId": { $in: ids } }] })],
  ];
  // Las chicas, buscando el id en TODO el documento: sus turnos van anidados en estructuras que cambian (grupos,
  // ítems y reemplazos del plan; puestos y equipos de la plantilla; el pedido de cambio de turno).
  const porTexto = ["planes_vacaciones", "plantillas_equipo", "registro-links", "orders"];
  const textos = new Map<string, string[]>();
  for (const col of porTexto) textos.set(col, (await db.collection(col).find({ tenantId: tid }).toArray()).map((d) => JSON.stringify(d)));
  console.log("\n2. Borrar los turnos viejos (sólo los que nada más referencia):");
  for (const v of viejos.values()) {
    const id = [new Types.ObjectId(v.id)];
    const refs: string[] = [];
    for (const [coleccion, que, filtro] of porCampos) {
      const n = await db.collection(coleccion).countDocuments(filtro(id));
      if (n) refs.push(`${coleccion} (${que}): ${n}`);
    }
    for (const [coleccion, docs] of textos) {
      const n = docs.filter((d) => d.includes(v.id)).length;
      if (n) refs.push(`${coleccion}: ${n}`);
    }
    if (refs.length) {
      console.log(`  · «${v.nombre}» NO se borra; lo siguen usando → ${refs.join("; ")}`);
      continue;
    }
    console.log(`  · «${v.nombre}» se borra`);
    if (COMMIT) {
      // Después de pasar los proyectos: si quedó alguno (no debería), tampoco se borra.
      const queda = await Project.countDocuments({ tenantId: tid, $or: [{ "areasConfig.shiftIds": id[0] }, { "teamConfig.areaShiftAssignments.shiftIds": id[0] }, { "teamConfig.shiftId": id[0] }, { "coordinatorAssignments.shiftId": id[0] }, { turnos: id[0] }] });
      if (queda) console.log(`      ⚠ quedó en ${queda} proyecto(s); no se borra`);
      else await Shift.deleteOne({ _id: id[0], tenantId: tid });
    }
  }

  // 3. Genéricos sin sedes.
  console.log("\n3. Turnos genéricos sin sedes (valen en todas):");
  for (const g of GENERICOS) {
    for (const t of porNombre(g)) {
      const sedes = (t.sedeIds || []) as number[];
      if (sedes.length === 0) {
        console.log(`  · «${t.name}» ya está sin sedes`);
        continue;
      }
      console.log(`  · «${t.name}»: sedes ${JSON.stringify(sedes)} → []`);
      if (COMMIT) await Shift.updateOne({ _id: t._id, tenantId: tid }, { $set: { sedeIds: [] } });
    }
  }

  // 4. Verificación: filas con un turno que no vale en su sede, antes y después (en DRY, simulado).
  console.log("\n4. Verificación: filas con un turno que ya no vale en su sede (proyectos activos)");
  const activos: any[] = await Project.find({ tenantId: tid, status: "active" }).select("name clientId areasConfig metadata.sedeIds metadata.sedeId").lean();
  const planPorId = new Map(proyectos.map((p) => [String(p._id), planDelProyecto(p, viejos, nombreArea)]));
  // Con --commit, el catálogo y los proyectos ya escritos; en DRY, lo simulado.
  const catalogoFinal = COMMIT ? new Map<string, any>((await Shift.find({ tenantId: tid }).select("name sedeIds").lean()).map((t: any) => [String(t._id), t])) : despuesPorId;
  let antes = 0, despues = 0;
  for (const p of activos) {
    const nuevo = !COMMIT && planPorId.get(String(p._id))?.set?.areasConfig ? { ...p, areasConfig: planPorId.get(String(p._id))!.set!.areasConfig } : p;
    const a = COMMIT ? [] : filasQueNoValen(p, antesPorId);
    const d = filasQueNoValen(nuevo, catalogoFinal);
    antes += a.length;
    despues += d.length;
    if (a.length || d.length) console.log(`  · ${p.name}: antes ${a.length}${a.length ? ` (${[...new Set(a)].join(", ")})` : ""} · después ${d.length}${d.length ? ` (${[...new Set(d)].join(", ")})` : ""}`);
  }
  console.log(COMMIT ? `  Total después: ${despues} (el «antes» se ve en el DRY)` : `  Total: antes ${antes}, después ${despues}`);

  const ln: any[] = await Client.find({ tenantId: tid, name: /naci[oó]n/i }).select("name").lean();
  const deLN = activos.filter((p) => ln.some((c) => String(c._id) === idDe(p.clientId)));
  console.log(`\n  La Nación (${ln.map((c) => c.name).join(", ") || "cliente no encontrado"}): ${deLN.length} proyecto(s) activo(s)`);
  for (const p of deLN) {
    const nuevo = !COMMIT && planPorId.get(String(p._id))?.set?.areasConfig ? { ...p, areasConfig: planPorId.get(String(p._id))!.set!.areasConfig } : p;
    console.log(`  · ${p.name}: ${filasQueNoValen(nuevo, catalogoFinal).length} fila(s) con un turno que no vale; ${planPorId.has(String(p._id)) ? "se modifica" : "no se modifica (no usa los turnos viejos)"}`);
  }

  console.log(COMMIT ? "\nListo." : "\nDRY RUN: no se escribió nada. Para aplicar: agregá --commit.");
  await disconnectDB();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(async (e) => {
    console.error(e);
    await disconnectDB().catch(() => {});
    process.exit(1);
  });
}
