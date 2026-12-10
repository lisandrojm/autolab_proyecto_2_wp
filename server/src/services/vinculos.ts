import { Types } from "mongoose";
import UserProject from "../models/UserProject.js";
import { Project } from "../models/Project.js";
import { Usuario } from "../models/Usuario.js";
import { Persona } from "../models/Persona.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * VÍNCULOS Y ALCANCE (D1, D8)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * La relación persona↔proyecto tiene una sola fuente: `users_&_projects`. `User.projectIds`,
 * `User.metadata.projects` y `Project.assignedUsers` son copias que se mantienen mientras quede algún
 * lector, y después se retiran.
 *
 * Qué proyectos alcanza una cuenta que no es administradora:
 *  - aquellos donde su persona tiene un vínculo;
 *  - los que coordina (`coordinatorAssignments`);
 *  - los que tiene a cargo como responsable. Por ahora por el legajo de FRAME de su persona; pasa a
 *    `projects.responsableUsuarioId` cuando se cargue.
 *
 * Contra la copia de producción del 10/12/2026, esta regla da el mismo alcance que la anterior
 * (`assignedUsers` más los proyectos a cargo) para las 111 cuentas activas que no administran.
 */

const aObjectId = (id: unknown) => new Types.ObjectId(String(id));

/** Los proyectos de cada persona, según sus vínculos. */
export async function proyectosDePersonas(personaIds: unknown[]): Promise<Map<string, Types.ObjectId[]>> {
  const ids = [...new Set(personaIds.map(String))].filter((id) => Types.ObjectId.isValid(id)).map(aObjectId);
  const resultado = new Map<string, Types.ObjectId[]>(ids.map((id) => [String(id), []]));
  if (!ids.length) return resultado;
  for (const v of await UserProject.find({ userId: { $in: ids } }).select("userId projectId").lean()) {
    resultado.get(String(v.userId))?.push(v.projectId as Types.ObjectId);
  }
  return resultado;
}

/** Los proyectos que alcanza una cuenta (ver el comentario del módulo). */
export async function proyectosAlAlcance(tenantId: unknown, usuarioId: unknown): Promise<Types.ObjectId[]> {
  if (!tenantId || !Types.ObjectId.isValid(String(usuarioId))) return [];
  const tid = aObjectId(tenantId);
  const uid = aObjectId(usuarioId);
  const cuenta = await Usuario.findOne({ _id: uid, tenantId: tid }).select("personaId").lean();
  const personaId = cuenta?.personaId ?? null;
  const [vinculos, coordina, persona] = await Promise.all([
    personaId ? UserProject.find({ userId: personaId }).select("projectId").lean() : [],
    Project.find({ tenantId: tid, "coordinatorAssignments.userId": uid }).select("_id").lean(),
    personaId ? Persona.findById(personaId).select("legajoFrame").lean() : null,
  ]);
  const legajo = Number(persona?.legajoFrame);
  const aCargo = Number.isFinite(legajo) && legajo > 0 ? await Project.find({ tenantId: tid, "metadata.responsableId": legajo }).select("_id").lean() : [];
  const ids = new Map<string, Types.ObjectId>();
  for (const p of [...(vinculos as any[]).map((v) => v.projectId), ...coordina.map((p) => p._id), ...aCargo.map((p) => p._id)]) ids.set(String(p), p as Types.ObjectId);
  return [...ids.values()];
}

/** Las personas con vínculo en cada proyecto. */
export async function personasDeProyectos(projectIds: unknown[]): Promise<Map<string, Types.ObjectId[]>> {
  const ids = [...new Set(projectIds.map(String))].filter((id) => Types.ObjectId.isValid(id)).map(aObjectId);
  const resultado = new Map<string, Types.ObjectId[]>(ids.map((id) => [String(id), []]));
  if (!ids.length) return resultado;
  for (const v of await UserProject.find({ projectId: { $in: ids } }).select("userId projectId").lean()) {
    resultado.get(String(v.projectId))?.push(v.userId as Types.ObjectId);
  }
  return resultado;
}

/** ¿La persona tiene vínculo con el proyecto (de ese tenant)? */
export async function tieneVinculo(tenantId: unknown, personaId: unknown, projectId: unknown): Promise<boolean> {
  if (!Types.ObjectId.isValid(String(personaId)) || !Types.ObjectId.isValid(String(projectId))) return false;
  const [proyecto, vinculo] = await Promise.all([
    Project.exists({ _id: aObjectId(projectId), tenantId: aObjectId(tenantId) }),
    UserProject.exists({ userId: aObjectId(personaId), projectId: aObjectId(projectId) }),
  ]);
  return !!proyecto && !!vinculo;
}

/**
 * Los vínculos de cada persona, como objetos planos, con el `select` y el `populate` que se pidan sobre
 * `UserProject`. Reemplaza a poblar `metadata.projects`, la copia de la relación que guardaba la ficha.
 */
export async function vinculosDePersonas(personaIds: unknown[], opciones: { select?: string; populate?: any; conEsquema?: boolean | "toJSON" } = {}): Promise<Map<string, any[]>> {
  const ids = [...new Set(personaIds.map(String))].filter((id) => Types.ObjectId.isValid(id)).map(aObjectId);
  const resultado = new Map<string, any[]>(ids.map((id) => [String(id), []]));
  if (!ids.length) return resultado;
  let consulta: any = UserProject.find({ userId: { $in: ids } });
  if (opciones.select) consulta = consulta.select(`userId ${opciones.select}`);
  if (opciones.populate) consulta = consulta.populate(opciones.populate);
  // `conEsquema`: como un `populate` sobre la ficha, sólo los campos que declara el modelo (sin los
  // que se escribieron por fuera, como el HTML de los contratos personalizados).
  // `"toJSON"`: como lo que manda `res.json` de un documento poblado.
  const vinculos: any[] = opciones.conEsquema
    ? (await consulta.exec()).map((d: any) => (opciones.conEsquema === "toJSON" ? d.toJSON() : d.toObject()))
    : await consulta.lean();
  const pidioUserId = !opciones.select || /(^|\s)userId(\s|$)/.test(opciones.select);
  for (const v of vinculos) {
    resultado.get(String(v.userId))?.push(v);
    if (!pidioUserId) delete v.userId;
  }
  return resultado;
}

/**
 * Pone en `metadata.projects` de cada ficha sus vínculos (ver `vinculosDePersonas`), para que el código
 * que recorría esa lista siga igual mientras pasa a leer la fuente (D1). Sólo para objetos planos
 * (`lean` o `toObject`): sobre un documento de Mongoose, un `save` posterior escribiría la copia.
 */
export async function conVinculos<T extends { _id: unknown; metadata?: any }>(fichas: T[], opciones: { select?: string; populate?: any } = {}): Promise<T[]> {
  const vinculos = await vinculosDePersonas(fichas.map((f) => f._id), opciones);
  for (const f of fichas) f.metadata = { ...(f.metadata ?? {}), projects: vinculos.get(String(f._id)) ?? [] };
  return fichas;
}

/** ¿Alguno de sus vínculos tiene un contrato con ese rol de FRAME? */
export const tieneRolEnVinculos = (vinculos: any[], valores: unknown[]) =>
  vinculos.some((v) => (v?.contracts ?? []).some((c: any) => valores.some((x) => x != null && c?.rol_frame_id == x)));

/**
 * Un documento (o una lista) listo para responder, con la persona poblada en `campo` y sus vínculos de
 * `users_&_projects` en `metadata.projects`, como cuando se poblaba la copia de la ficha. Con
 * `conProyectos`, también los proyectos de esos vínculos en `projectIds`. Devuelve objetos planos,
 * convertidos igual que lo haría `res.json`.
 */
export async function conVinculosDeLaPersona(docs: any, opciones: { campo?: string; select?: string; populate?: any; conProyectos?: { select: string; populate?: any } } = {}): Promise<any> {
  if (!docs) return docs;
  const campo = opciones.campo ?? "userId";
  const lista: any[] = Array.isArray(docs) ? docs : [docs];
  const planos = lista.map((d) => (typeof d?.toJSON === "function" ? d.toJSON() : d));
  const personas = planos.map((d) => d?.[campo]).filter((u) => u && typeof u === "object" && u._id);
  const vinculos = await vinculosDePersonas(personas.map((p) => p._id), { select: opciones.select, populate: opciones.populate, conEsquema: "toJSON" });
  let proyectos = new Map<string, any>();
  if (opciones.conProyectos) {
    const ids = [...new Set((await vinculosDePersonas(personas.map((p) => p._id), { select: "projectId" })).values())].flat().map((v: any) => String(v.projectId));
    let consulta: any = Project.find({ _id: { $in: [...new Set(ids)] } }).select(opciones.conProyectos.select);
    if (opciones.conProyectos.populate) consulta = consulta.populate(opciones.conProyectos.populate);
    proyectos = new Map((await consulta.exec()).map((d: any) => [String(d._id), d.toJSON()]));
  }
  const propios = opciones.conProyectos ? await vinculosDePersonas(personas.map((p) => p._id), { select: "projectId" }) : null;
  for (const p of personas) {
    p.metadata = { ...(p.metadata ?? {}), projects: vinculos.get(String(p._id)) ?? [] };
    if (propios) p.projectIds = [...new Set((propios.get(String(p._id)) ?? []).map((v: any) => String(v.projectId)))].map((id) => proyectos.get(id)).filter(Boolean);
  }
  return Array.isArray(docs) ? planos : planos[0];
}
