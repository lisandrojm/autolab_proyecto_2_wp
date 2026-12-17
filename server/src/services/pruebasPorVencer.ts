import { Types } from "mongoose";
import UserProject from "../models/UserProject.js";
import { Project } from "../models/Project.js";
import { User } from "../models/User.js";
import { Role } from "../models/Role.js";
import { Company } from "../models/Company.js";
import { TipoContrato } from "../models/TipoContrato.js";
import { ContratoFrame } from "../models/ContratoFrame.js";
import { DecisionPrueba } from "../models/DecisionPrueba.js";
import { finDePrueba, pruebasPrendidas } from "../compartido/escaleraContratacion.js";
import { cerrarTarea, diasParaFinDePrueba, estadoDePrueba, tareaDeBaja, validarDecision, type EstadoPrueba } from "../compartido/pruebasPorVencer.js";
import { tipoDelCatalogo } from "../compartido/vacaciones/tipoDeContrato.js";
import { claveEnPosicion } from "../utils/identidadContrato.js";
import { fechaISO, hoyArgentina } from "../utils/contratoVigencia.js";
import { alcanceDeQuienMira } from "./alcancePorVencer.js";
import { leerConfigEscalera } from "./escaleraContratacion.js";
import { nombreDePersona, notificar } from "./novedadesNotificaciones.js";
import { vinculosConContrato } from "./contratosDeVinculos.js";

/*
  PRUEBAS POR VENCER (29/11/2026): lo que lee y escribe de la base. Las reglas (en qué estado está cada prueba, qué
  decisión vale, cómo se cierra una tarea) son puras y están en `compartido/pruebasPorVencer.ts`.

  Apagado de fábrica (`pruebasActivo`), independiente de la escalera: sólo necesita el tipo «a prueba» elegido.
  Quién ve qué prueba: la misma regla que «Por vencer» (`alcancePorVencer.ts`). Las tareas de baja: cualquier Admin
  del tenant.
*/

export const NOVEDAD_PRUEBA_NO_SIGUE = "prueba_no_sigue";

export class ErrorPrueba extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export interface PruebaPorVencer {
  userProjectId: string;
  /** Posición del contrato en `UserProject.contracts`: su identidad (con `userProjectId`). */
  indice: number;
  userId: string;
  nombre: string;
  projectId: string;
  proyectoNombre: string;
  clienteNombre: string;
  empresa: string;
  contrato: string;
  /** "YYYY-MM-DD" */
  fechaAlta: string;
  /** "YYYY-MM-DD": el último día de la prueba. */
  finPrueba: string;
  /** Negativo: la prueba ya terminó (superada sin evaluación). */
  diasRestantes: number;
  estado: Extract<EstadoPrueba, "por_vencer" | "urgente" | "superada_sin_evaluacion">;
}

export interface TareaDeBaja {
  id: string;
  userId: string;
  nombre: string;
  projectId: string;
  proyectoNombre: string;
  /** "YYYY-MM-DD": hasta cuándo notificar y hacer la baja en ARCA. */
  limite: string;
  atrasada: boolean;
  comentario: string;
  decididoPorNombre: string;
  decididoEl: string;
  estado: "abierta" | "hecha";
  cerradaPorNombre: string | null;
  cerradaEl: string | null;
}

export interface ListaDePruebas {
  activo: boolean;
  esAdmin: boolean;
  /** Por vencer (las urgentes primero). */
  porVencer: PruebaPorVencer[];
  /** Pasó el último día y nadie decidió: «prueba superada sin evaluación». */
  sinEvaluacion: PruebaPorVencer[];
  /** Sólo para Admin: las abiertas, y las cerradas en los últimos 30 días (con quién y cuándo). */
  tareas: TareaDeBaja[];
  avisoPruebaDias: number;
  urgentePruebaDias: number;
}

/* ─── Admin ─── */

const ES_ADMIN = /^(admin|superadmin)$/i;

/** ¿Es Admin (o SuperAdmin) del tenant? Por su rol principal o por alguno de sus roles. */
export async function esAdminDelTenant(tenantId: Types.ObjectId, userId: string, primaryRole?: string | null): Promise<boolean> {
  if (primaryRole && ES_ADMIN.test(primaryRole)) return true;
  if (!Types.ObjectId.isValid(userId)) return false;
  const u: any = await User.findOne({ _id: new Types.ObjectId(userId), tenantId }).select("roles").lean();
  if (!u?.roles?.length) return false;
  return (await Role.countDocuments({ _id: { $in: u.roles }, tenantId, name: ES_ADMIN })) > 0;
}

/** Los Admin del tenant: a quienes les llega la tarea de baja. */
async function adminsDelTenant(tenantId: Types.ObjectId): Promise<string[]> {
  const roles = await Role.find({ tenantId, name: ES_ADMIN }).select("_id").lean();
  if (!roles.length) return [];
  const users = await User.find({ tenantId, roles: { $in: roles.map((r) => r._id) } }).select("_id").lean();
  return users.map((u) => String(u._id));
}

/* ─── Los contratos «a prueba» ─── */

const CAMPOS = ["fecha_alta_contrato", "fecha_baja_contrato", "estadoContrato", "contrato_id", "tipo_contrato_id", "nombre_contrato", "areaShiftAssignments", "areaId", "shiftId", "empresaContratoId", "contratoKey"];
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * LOS CONTRATOS DEL TIPO «A PRUEBA» en estos proyectos, sin baja y no anulados. También los importados de FRAME, que
 * no tienen `contrato_id`: se buscan además por el nombre del tipo (con el sufijo de la empleadora que les pone FRAME)
 * y por el número de sus plantillas, y cada uno se confirma con `tipoDelCatalogo`, como la sugerencia de la escalera.
 */
async function contratosAPrueba(projectIds: string[], tipoId: string): Promise<{ up: any; c: any; indice: number; alta: string }[]> {
  if (!projectIds.length || !Types.ObjectId.isValid(tipoId)) return [];
  const [catalogo, plantillas]: [any[], any[]] = await Promise.all([TipoContrato.find().select("name").lean(), ContratoFrame.find().select("name data.id data.nombre contratoId contratoIds").lean()]);
  const catalogoPlano = catalogo.map((t) => ({ _id: String(t._id), name: String(t.name || "") }));
  const tipo = catalogoPlano.find((t) => t._id === tipoId);
  const suyas = plantillas.filter((p) => [p.contratoId, ...(p.contratoIds || [])].some((x) => String(x || "") === tipoId));
  const numeros = suyas.map((p) => Number(p.data?.id)).filter((n) => Number.isFinite(n) && n > 0);
  const nombres = [tipo?.name, ...suyas.map((p) => p.name || p.data?.nombre)].filter((x): x is string => !!x);
  // Los vínculos con algún contrato de ese tipo, de la colección `contratos` (D3).
  const conElTipo = await vinculosConContrato({
    $or: [
      { contrato_id: new Types.ObjectId(tipoId) },
      ...nombres.map((n) => ({ nombre_contrato: { $regex: `^${escapar(n)}`, $options: "i" } })),
      ...(numeros.length ? [{ tipo_contrato_id: { $in: numeros } }] : []),
    ],
  });
  const ups: any[] = await UserProject.find({
    projectId: { $in: projectIds.map((id) => new Types.ObjectId(id)) },
    _id: { $in: conElTipo },
  })
    .select(["projectId", "userId", ...CAMPOS.map((c) => `contracts.${c}`)].join(" "))
    .lean();
  const out: { up: any; c: any; indice: number; alta: string }[] = [];
  for (const up of ups)
    for (const [indice, c] of ((up.contracts || []) as any[]).entries()) {
      if (c.estadoContrato === "ANULADO") continue;
      const alta = fechaISO(c.fecha_alta_contrato);
      // Con fecha de baja ya no hay un período de prueba abierto: se decidió otra cosa.
      if (!alta || fechaISO(c.fecha_baja_contrato)) continue;
      if (tipoDelCatalogo(c, catalogoPlano, plantillas) !== tipoId) continue;
      out.push({ up, c, indice, alta });
    }
  return out;
}

/**
 * ¿ESTE CONTRATO ESTÁ EN PERÍODO DE PRUEBA HOY? Para el filtro «En período de prueba» de Gestionar Equipo (29/11/2026):
 * del tipo «a prueba» (también los de FRAME, por `tipoDelCatalogo`), sin baja, no anulado, con la prueba sin terminar.
 * `null` con el módulo apagado.
 */
export async function detectorDePruebaEnCurso(tenantId: Types.ObjectId | string, hoy: string = hoyArgentina()): Promise<((c: any) => boolean) | null> {
  const config = await leerConfigEscalera(tenantId);
  if (!pruebasPrendidas(config)) return null;
  const [catalogo, plantillas]: [any[], any[]] = await Promise.all([TipoContrato.find().select("name").lean(), ContratoFrame.find().select("name data.id data.nombre contratoId contratoIds").lean()]);
  const catalogoPlano = catalogo.map((t) => ({ _id: String(t._id), name: String(t.name || "") }));
  return (c: any) => {
    if (!c || c.estadoContrato === "ANULADO" || fechaISO(c.fecha_baja_contrato)) return false;
    const alta = fechaISO(c.fecha_alta_contrato);
    if (!alta || alta > hoy || finDePrueba(alta, config.mesesDePrueba) < hoy) return false;
    return tipoDelCatalogo(c, catalogoPlano, plantillas) === config.tipoAPruebaId;
  };
}

/* ─── La lista ─── */

const CACHE_MS = 60_000;
const cache = new Map<string, { hasta: number; promesa: Promise<ListaDePruebas> }>();
export const olvidarPruebasPorVencer = () => cache.clear();

export function listarPruebasPorVencer(tenantId: Types.ObjectId, userId: string, primaryRole?: string | null, hoy: string = hoyArgentina(), sinCache = false): Promise<ListaDePruebas> {
  const ahora = Date.now();
  for (const [k, v] of cache) if (v.hasta <= ahora) cache.delete(k);
  const clave = `${tenantId}:${userId}:${primaryRole || ""}:${hoy}`;
  const guardado = sinCache ? undefined : cache.get(clave);
  if (guardado) return guardado.promesa;
  const promesa = calcular(tenantId, userId, primaryRole, hoy);
  cache.set(clave, { hasta: ahora + CACHE_MS, promesa });
  promesa.catch(() => cache.delete(clave));
  return promesa;
}

async function calcular(tenantId: Types.ObjectId, userId: string, primaryRole: string | null | undefined, hoy: string): Promise<ListaDePruebas> {
  const config = await leerConfigEscalera(tenantId);
  const vacia: ListaDePruebas = { activo: false, esAdmin: false, porVencer: [], sinEvaluacion: [], tareas: [], avisoPruebaDias: config.avisoPruebaDias, urgentePruebaDias: config.urgentePruebaDias };
  if (!pruebasPrendidas(config)) return vacia;
  const [esAdmin, alcance] = await Promise.all([esAdminDelTenant(tenantId, userId, primaryRole), alcanceDeQuienMira(tenantId, userId)]);

  const contratos = (await contratosAPrueba(alcance.projectIds, config.tipoAPruebaId!)).filter((x) => x.alta <= hoy && alcance.loVe(String(x.up.projectId), x.up, x.c));
  const decisiones: any[] = contratos.length ? await DecisionPrueba.find({ tenantId, userProjectId: { $in: contratos.map((x) => x.up._id) } }).select("userProjectId indiceContrato").lean() : [];
  const decidida = new Set(decisiones.map((d) => `${d.userProjectId}::${d.indiceContrato}`));

  const pendientes = contratos
    .map((x) => {
      const fin = finDePrueba(x.alta, config.mesesDePrueba);
      const estado = estadoDePrueba({ finPrueba: fin, hoy, avisoDias: config.avisoPruebaDias, urgenteDias: config.urgentePruebaDias, decidida: decidida.has(`${x.up._id}::${x.indice}`) });
      return { ...x, fin, estado };
    })
    .filter((x) => x.estado === "por_vencer" || x.estado === "urgente" || x.estado === "superada_sin_evaluacion");

  const [personas, proyectos, empresas]: any[][] = pendientes.length
    ? await Promise.all([
        User.find({ _id: { $in: pendientes.map((x) => x.up.userId) } }).select("firstName lastName email metadata.fullName").lean(),
        Project.find({ _id: { $in: pendientes.map((x) => x.up.projectId) } }).select("name clientId").populate("clientId", "name").lean(),
        Company.find({ _id: { $in: pendientes.map((x) => x.c.empresaContratoId).filter(Boolean) } }).select("razonSocial").lean(),
      ])
    : [[], [], []];
  const personaDe = new Map(personas.map((u) => [String(u._id), u]));
  const proyectoDe = new Map(proyectos.map((p) => [String(p._id), p]));
  const empresaDe = new Map(empresas.map((e) => [String(e._id), String(e.razonSocial || "")]));

  const filas: PruebaPorVencer[] = pendientes.map((x) => {
    const proyecto = proyectoDe.get(String(x.up.projectId));
    return {
      userProjectId: String(x.up._id),
      indice: x.indice,
      userId: String(x.up.userId),
      nombre: nombreDePersona(personaDe.get(String(x.up.userId))) || "Sin nombre",
      projectId: String(x.up.projectId),
      proyectoNombre: proyecto?.name || "",
      clienteNombre: proyecto?.clientId?.name || "",
      empresa: empresaDe.get(String(x.c.empresaContratoId || "")) || "",
      contrato: String(x.c.nombre_contrato || ""),
      fechaAlta: x.alta,
      finPrueba: x.fin,
      diasRestantes: diasParaFinDePrueba(x.fin, hoy),
      estado: x.estado as PruebaPorVencer["estado"],
    };
  });
  const orden = (a: PruebaPorVencer, b: PruebaPorVencer) => a.finPrueba.localeCompare(b.finPrueba) || a.nombre.localeCompare(b.nombre, "es");

  return {
    ...vacia,
    activo: true,
    esAdmin,
    porVencer: filas.filter((f) => f.estado !== "superada_sin_evaluacion").sort(orden),
    sinEvaluacion: filas.filter((f) => f.estado === "superada_sin_evaluacion").sort(orden),
    tareas: esAdmin ? await tareasDeBaja(tenantId, hoy) : [],
  };
}

/** Las tareas de baja del tenant: las abiertas y las cerradas en los últimos 30 días. */
async function tareasDeBaja(tenantId: Types.ObjectId, hoy: string): Promise<TareaDeBaja[]> {
  const desde = new Date(Date.parse(`${hoy}T00:00:00Z`) - 30 * 86_400_000);
  const docs: any[] = await DecisionPrueba.find({ tenantId, decision: "no_sigue", $or: [{ "tarea.estado": "abierta" }, { "tarea.cerradaEl": { $gte: desde } }] }).lean();
  if (!docs.length) return [];
  const [personas, proyectos]: any[][] = await Promise.all([
    User.find({ _id: { $in: docs.map((d) => d.userId) } }).select("firstName lastName email metadata.fullName").lean(),
    Project.find({ _id: { $in: docs.map((d) => d.projectId) } }).select("name").lean(),
  ]);
  const personaDe = new Map(personas.map((u) => [String(u._id), u]));
  const proyectoDe = new Map(proyectos.map((p) => [String(p._id), String(p.name || "")]));
  return docs
    .map((d) => ({
      id: String(d._id),
      userId: String(d.userId),
      nombre: nombreDePersona(personaDe.get(String(d.userId))) || "Sin nombre",
      projectId: String(d.projectId),
      proyectoNombre: proyectoDe.get(String(d.projectId)) || "",
      limite: String(d.tarea?.limite || d.finPrueba),
      atrasada: !!d.tarea?.atrasada,
      comentario: String(d.comentario || ""),
      decididoPorNombre: String(d.decididoPorNombre || ""),
      decididoEl: new Date(d.decididoEl).toISOString(),
      estado: d.tarea?.estado === "hecha" ? ("hecha" as const) : ("abierta" as const),
      cerradaPorNombre: d.tarea?.cerradaPorNombre || null,
      cerradaEl: d.tarea?.cerradaEl ? new Date(d.tarea.cerradaEl).toISOString() : null,
    }))
    .sort((a, b) => (a.estado === b.estado ? a.limite.localeCompare(b.limite) : a.estado === "abierta" ? -1 : 1));
}

/**
 * La tarjeta del inicio: el número (las urgentes que ve y, si es Admin, las tareas de baja abiertas) y si se muestra
 * (módulo prendido, y algo que ver o ser Admin: un supervisor sin pruebas no tiene por qué ver una tarjeta vacía).
 */
export async function contarPruebasPorVencer(tenantId: Types.ObjectId, userId: string, primaryRole?: string | null): Promise<{ count: number; visible: boolean }> {
  const l = await listarPruebasPorVencer(tenantId, userId, primaryRole);
  const count = l.porVencer.filter((p) => p.estado === "urgente").length + l.tareas.filter((t) => t.estado === "abierta").length;
  return { count, visible: l.activo && (l.esAdmin || l.porVencer.length + l.sinEvaluacion.length + l.tareas.length > 0) };
}

/* ─── Decidir y cerrar ─── */

/**
 * «SIGUE» O «NO SIGUE». El permiso ES la lista: sólo se decide sobre una prueba que hoy le aparece a quien decide (por
 * vencer o superada sin evaluación). «No sigue» abre la tarea de baja y les avisa a los Admin.
 */
export async function decidirPrueba(tenantId: Types.ObjectId, quienId: string, primaryRole: string | null | undefined, body: any): Promise<{ ok: true }> {
  const error = validarDecision({ decision: body?.decision, comentario: body?.comentario });
  if (error) throw new ErrorPrueba(error);
  const hoy = hoyArgentina();
  const lista = await listarPruebasPorVencer(tenantId, quienId, primaryRole, hoy, true);
  const p = [...lista.porVencer, ...lista.sinEvaluacion].find((x) => x.userProjectId === String(body?.userProjectId || "") && x.indice === Number(body?.indiceContrato));
  if (!p) throw new ErrorPrueba("Esa prueba ya no está por vencer o no está a tu cargo.", 404);

  const [quien, up]: [any, any] = await Promise.all([User.findById(quienId).select("firstName lastName email metadata.fullName").lean(), UserProject.findById(p.userProjectId).select("contracts.contratoKey").lean()]);
  const decision = body.decision as "sigue" | "no_sigue";
  try {
    await DecisionPrueba.create({
      tenantId,
      userProjectId: new Types.ObjectId(p.userProjectId),
      indiceContrato: p.indice,
      contratoKey: claveEnPosicion(up?.contracts, p.indice),
      userId: new Types.ObjectId(p.userId),
      projectId: new Types.ObjectId(p.projectId),
      finPrueba: p.finPrueba,
      decision,
      comentario: String(body?.comentario || "").trim(),
      tardia: p.estado === "superada_sin_evaluacion",
      decididoPor: new Types.ObjectId(quienId),
      decididoPorNombre: nombreDePersona(quien),
      decididoEl: new Date(),
      tarea: decision === "no_sigue" ? tareaDeBaja({ finPrueba: p.finPrueba, hoy }) : null,
    });
  } catch (e: any) {
    if (e?.code === 11000) throw new ErrorPrueba("Esa prueba ya tiene una decisión.", 409);
    throw e;
  }
  olvidarPruebasPorVencer();
  if (decision === "no_sigue") {
    const dma = `${p.finPrueba.slice(8, 10)}/${p.finPrueba.slice(5, 7)}/${p.finPrueba.slice(0, 4)}`;
    await notificar({
      tenantId,
      destinatarios: await adminsDelTenant(tenantId),
      type: NOVEDAD_PRUEBA_NO_SIGUE,
      title: "Baja por período de prueba",
      message: `${p.nombre} no sigue (${p.proyectoNombre}). Notificarle y hacer la baja en ARCA antes del ${dma}. Decidió ${nombreDePersona(quien)}.`,
      linkUrl: `/projects/${p.projectId}/team`,
    });
  }
  return { ok: true };
}

/**
 * «HECHA»: la cierra el primer Admin que la marca, para todos. Atómico: sólo se actualiza si sigue abierta; si otro
 * llegó antes, se contesta quién y cuándo (la regla del mensaje está en `cerrarTarea`).
 */
export async function cerrarTareaDeBaja(tenantId: Types.ObjectId, tareaId: string, quienId: string, primaryRole: string | null | undefined): Promise<{ ok: true }> {
  if (!(await esAdminDelTenant(tenantId, quienId, primaryRole))) throw new ErrorPrueba("Sólo un Admin cierra las tareas de baja.", 403);
  if (!Types.ObjectId.isValid(tareaId)) throw new ErrorPrueba("No existe esa tarea.", 404);
  const quien: any = await User.findById(quienId).select("firstName lastName email metadata.fullName").lean();
  const nombre = nombreDePersona(quien);
  const ahora = new Date();
  const hecha = await DecisionPrueba.findOneAndUpdate(
    { _id: new Types.ObjectId(tareaId), tenantId, decision: "no_sigue", "tarea.estado": "abierta" },
    { $set: { "tarea.estado": "hecha", "tarea.cerradaPor": new Types.ObjectId(quienId), "tarea.cerradaPorNombre": nombre, "tarea.cerradaEl": ahora } },
    { new: true },
  ).lean();
  if (!hecha) {
    const doc: any = await DecisionPrueba.findOne({ _id: new Types.ObjectId(tareaId), tenantId, decision: "no_sigue" }).lean();
    if (!doc?.tarea) throw new ErrorPrueba("No existe esa tarea.", 404);
    const r = cerrarTarea({ ...doc.tarea, cerradaPor: doc.tarea.cerradaPor ? String(doc.tarea.cerradaPor) : null }, { id: quienId, nombre }, ahora);
    if ("error" in r) throw new ErrorPrueba(r.error, 409);
  }
  olvidarPruebasPorVencer();
  return { ok: true };
}
