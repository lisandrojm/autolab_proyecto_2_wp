import { mongo, Types } from "mongoose";
import { Calificacion, ESTRELLAS_VALIDAS, OrigenCalificacion } from "../models/Calificacion.js";
import { User } from "../models/User.js";
import { datosDeCuentas } from "./cuentas.js";
import { tieneVinculo } from "./vinculos.js";
import { Project } from "../models/Project.js";
import { Tenant } from "../models/Tenant.js";
import { REGLAS_POR_DEFECTO, ReglasEstrellas, estrellasAGuardar, estrellasElegibles, normalizarReglas } from "../compartido/reglasEstrellas.js";
import { alcanceDeResponsable } from "../utils/visibilidadResponsable.js";

/*
  CALIFICACIONES DE LAS PERSONAS: las reglas que comparten todas las pantallas que califican.
  Qué es cada origen y por qué el 3 no existe está en `models/Calificacion.ts`.
*/

export interface ResumenCalificacion {
  /** 0 a 5, con un decimal. 0 = sin calificaciones. */
  promedio: number;
  cantidad: number;
}

/** Las reglas de las estrellas del tenant (por defecto, las cinco normales). */
export async function reglasDeEstrellas(tenantId: Types.ObjectId | string | undefined): Promise<ReglasEstrellas> {
  if (!tenantId) return REGLAS_POR_DEFECTO;
  const t: any = await Tenant.findById(tenantId).select("settings.calificacionesEstrellas").lean();
  return normalizarReglas(t?.settings?.calificacionesEstrellas);
}

/**
 * Lo que manda el formulario, validado y CONVERTIDO según las reglas del tenant: la estrella elegida
 * tiene que estar habilitada, y se devuelve con cuántas se guarda (elegir 3 puede guardar 2).
 * Comentario opcional. Devuelve el error en texto para mostrarlo tal cual.
 */
export function leerCalificacion(body: any, reglas: ReglasEstrellas = REGLAS_POR_DEFECTO): { estrellas: number; comentario?: string } | { error: string } {
  const elegida = Number(body?.estrellas);
  const guardada = estrellasAGuardar(reglas, elegida);
  if (guardada === null || !(ESTRELLAS_VALIDAS as readonly number[]).includes(guardada)) return { error: `La calificación tiene que ser de ${estrellasElegibles(reglas).join(", ")} estrellas.` };
  const estrellas = guardada;
  const comentario = typeof body?.comentario === "string" ? body.comentario.trim().slice(0, 1000) : "";
  return { estrellas, comentario: comentario || undefined };
}

/** El nombre de quien calificó: actúa con su cuenta (D8). */
export async function nombreDeUsuario(userId: string): Promise<string> {
  const u: any = (await datosDeCuentas([userId])).get(String(userId));
  return (u?.metadata?.fullName || `${u?.firstName || ""} ${u?.lastName || ""}`).trim();
}

/** Promedio y cantidad de cada persona pedida. Quien no tiene ninguna no viene en el mapa. */
export async function resumenDeCalificaciones(tenantId: Types.ObjectId, userIds: string[]): Promise<Record<string, ResumenCalificacion>> {
  const ids = [...new Set(userIds.filter((id) => Types.ObjectId.isValid(id)))].map((id) => new Types.ObjectId(id));
  if (ids.length === 0) return {};
  const filas: any[] = await Calificacion.aggregate([{ $match: { tenantId, userId: { $in: ids } } }, { $group: { _id: "$userId", promedio: { $avg: "$estrellas" }, cantidad: { $sum: 1 } } }]);
  const resumen: Record<string, ResumenCalificacion> = {};
  for (const f of filas) resumen[String(f._id)] = { promedio: Math.round(f.promedio * 10) / 10, cantidad: f.cantidad };
  return resumen;
}

/** Todas las de una persona, la más nueva primero, con el proyecto resuelto a nombre. */
export async function historialDeCalificaciones(tenantId: Types.ObjectId, userId: string) {
  const lista: any[] = await Calificacion.find({ tenantId, userId: new Types.ObjectId(userId) }).sort({ createdAt: -1 }).populate("projectId", "name").lean();
  const calificaciones = lista.map((c) => ({
    _id: String(c._id),
    estrellas: c.estrellas,
    comentario: c.comentario || "",
    origen: c.origen,
    decision: c.decision,
    proyectoNombre: c.projectId?.name || "",
    fechaBajaContrato: c.fechaBajaContrato,
    calificadoPorNombre: c.calificadoPorNombre || "",
    createdAt: c.createdAt,
  }));
  const promedio = lista.length ? Math.round((lista.reduce((s, c) => s + c.estrellas, 0) / lista.length) * 10) / 10 : 0;
  return { promedio, cantidad: lista.length, calificaciones };
}

/** Una calificación nueva. Nunca pisa otra (salvo las de fin de contrato: ver `calificarFinDeContrato`). */
export async function crearCalificacion(datos: { tenantId: Types.ObjectId; userId: string; estrellas: number; comentario?: string; origen: Exclude<OrigenCalificacion, "fin_contrato">; projectId?: string; solicitudId?: string; calificadoPor: string }) {
  return Calificacion.create({
    tenantId: datos.tenantId,
    userId: new Types.ObjectId(datos.userId),
    estrellas: datos.estrellas,
    comentario: datos.comentario,
    origen: datos.origen,
    projectId: datos.projectId && Types.ObjectId.isValid(datos.projectId) ? new Types.ObjectId(datos.projectId) : undefined,
    solicitudId: datos.solicitudId && Types.ObjectId.isValid(datos.solicitudId) ? new Types.ObjectId(datos.solicitudId) : undefined,
    calificadoPor: new Types.ObjectId(datos.calificadoPor),
    calificadoPorNombre: await nombreDeUsuario(datos.calificadoPor),
  });
}

/**
 * La calificación de un contrato que termina, al decidir renovarlo o dejarlo vencer. Una por contrato:
 * si ya había una (se calificó, se abrió la renovación y no se mandó), se corrige esa.
 */
export async function calificarFinDeContrato(datos: { tenantId: Types.ObjectId; contrato: { userId: string; projectId: string; userProjectId: string; fechaBaja: string }; contratoKey: string; estrellas: number; comentario?: string; decision: "renovar" | "dejar_vencer"; calificadoPor: string }) {
  const { contrato } = datos;
  const filtro = {
    tenantId: datos.tenantId,
    origen: "fin_contrato",
    contratoKey: new Types.ObjectId(datos.contratoKey),
    userProjectId: new Types.ObjectId(contrato.userProjectId),
  };
  const actualizacion = {
    $set: {
      userId: new Types.ObjectId(contrato.userId),
      projectId: new Types.ObjectId(contrato.projectId),
      fechaBajaContrato: contrato.fechaBaja,
      estrellas: datos.estrellas,
      ...(datos.comentario ? { comentario: datos.comentario } : {}),
      decision: datos.decision,
      calificadoPor: new Types.ObjectId(datos.calificadoPor),
      calificadoPorNombre: await nombreDeUsuario(datos.calificadoPor),
    },
    // Corregirla sin comentario borra el de antes: la calificación es la última que se dio, entera.
    ...(datos.comentario ? {} : { $unset: { comentario: "" } }),
  };
  try {
    await Calificacion.updateOne(filtro, actualizacion, { upsert: true });
  } catch (error) {
    // Otra calificación concurrente pudo insertar esta misma clave entre la búsqueda y el upsert.
    if (!(error instanceof mongo.MongoServerError) || error.code !== 11000 || error.keyPattern?.tenantId !== 1 || error.keyPattern?.contratoKey !== 1) throw error;
    const actualizada = await Calificacion.updateOne(filtro, actualizacion);
    if (!actualizada.matchedCount) throw error;
  }
}

/**
 * ¿Puede quien pregunta calificar (o ver las calificaciones) de la gente de este proyecto desde Equipos?
 * Lo mismo que le muestra Equipos: el proyecto que supervisa (es su responsable) o en el que coordina
 * algún área/turno.
 */
export async function tieneAlCargoElProyecto(tenantId: Types.ObjectId, userId: string, projectId: string): Promise<boolean> {
  if (!Types.ObjectId.isValid(projectId)) return false;
  const [{ proyectos }, coordina] = await Promise.all([
    alcanceDeResponsable(tenantId, userId),
    Project.exists({ _id: new Types.ObjectId(projectId), tenantId, "coordinatorAssignments.userId": new Types.ObjectId(userId) }),
  ]);
  return !!coordina || proyectos.some((p) => String(p) === projectId);
}

/** ¿La persona es del proyecto? Se califica a la gente del equipo, no a cualquiera del tenant. */
export async function esDelProyecto(tenantId: Types.ObjectId, userId: string, projectId: string): Promise<boolean> {
  if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(projectId)) return false;
  return tieneVinculo(tenantId, userId, projectId);
}
