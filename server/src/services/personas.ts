import mongoose, { Types, type ClientSession, type UpdateQuery } from "mongoose";
import { isDeepStrictEqual } from "node:util";
import { User } from "../models/User.js";
import { Persona } from "../models/Persona.js";
import { Usuario } from "../models/Usuario.js";
import { cuitEsValido } from "../compartido/cuit.js";
import {
  CAMPOS_PERSONALES, CAMPOS_PERSONALES_AGREGADOS, declaraSinCuit, documentoDeFicha, documentoIdentifica, personaDesdeFicha,
} from "../compartido/identidadDeFicha.js";
import { olvidarSesiones } from "./cuentas.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * PERSONAS AL DÍA DURANTE LA TRANSICIÓN (D8)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * La aplicación todavía escribe los datos de las personas en `users`. Hasta que cada escritor pase a
 * `personas`, esta colección se mantiene como reflejo de las fichas: cada escritura del modelo `User`
 * llama a `sincronizarPersonas` con las fichas que tocó (ver el final de `models/User.ts`). Así los
 * lectores se pueden pasar a `personas` de a uno, sin leer datos viejos.
 *
 * La regla es la misma del migrador (`compartido/identidadDeFicha.ts`), con tres cuidados:
 *  - Lo que no sale de la ficha se respeta: los orígenes de una persona unificada y la fecha de
 *    nacimiento que una unificación dejó pendiente.
 *  - La identidad (CUIT, o documento para quien declara no tener CUIT) sólo cambia si la nueva es
 *    válida y no es de otra persona. Si no, se conservan la anterior y el resto de los cambios.
 *  - Una ficha sin identidad válida, o con la misma identidad que otra ficha, no crea persona: queda
 *    fuera, como en el migrador (las 37 fichas de la §9.5 de la propuesta).
 *
 * Se lee y escribe con el driver, sin pasar por los modelos: los números conservan su tipo BSON y no
 * se disparan los ganchos de `User` otra vez. Un error se registra y no corta la escritura original;
 * `scripts/sincronizarPersonas.ts` reconcilia lo que haya quedado atrás.
 */

const BSON = mongoose.mongo.BSON;
const comoSeGuarda = <T>(doc: T): T => BSON.deserialize(BSON.serialize(doc as any), { promoteValues: false }) as T;

/** Campos de `metadata` que forman la persona (identidad, nombre y perfil). */
const METADATA_DE_PERSONA = new Set([
  ...CAMPOS_PERSONALES, ...CAMPOS_PERSONALES_AGREGADOS, "nombre", "apellido", "cuit", "email", "id", "activo",
]);
const RAIZ_DE_PERSONA = new Set(["firstName", "lastName", "email", "hireDate", "metadata"]);

/** ¿Un cambio sobre `users` puede alterar la persona? Los de roles, contraseña o solicitudes, no. */
export function cambioAfectaPersona(cambio: UpdateQuery<unknown> | unknown[] | null | undefined): boolean {
  if (!cambio) return false;
  if (Array.isArray(cambio)) return true; // un pipeline de actualización: no se analiza
  const rutas = Object.entries(cambio).flatMap(([clave, valor]) =>
    clave.startsWith("$") ? (valor && typeof valor === "object" ? Object.keys(valor) : []) : [clave]);
  return rutas.some((ruta) => {
    const [raiz, campo] = ruta.split(".");
    if (!RAIZ_DE_PERSONA.has(raiz)) return false;
    return raiz !== "metadata" || campo === undefined || METADATA_DE_PERSONA.has(campo);
  });
}

export type ResultadoSincronizacion = { id: string; resultado: "creada" | "actualizada" | "sin_cambios" | "omitida" | "conflicto"; motivo?: string };

type Identidad = { cuit: string } | { documento: { tipoId: number; numero: string } } | { invalida: string };

function identidadDe(ficha: any): Identidad {
  if (declaraSinCuit(ficha)) {
    if (cuitEsValido(ficha.metadata?.cuit)) return { invalida: "sin_cuit_con_cuit_valido" };
    const d = documentoDeFicha(ficha);
    return documentoIdentifica(d) ? { documento: d as { tipoId: number; numero: string } } : { invalida: "sin_cuit_sin_documento" };
  }
  const cuit = String(ficha.metadata?.cuit ?? "").replace(/\D/g, "");
  return cuitEsValido(cuit) ? { cuit } : { invalida: "cuit_invalido" };
}

/**
 * ¿Otra persona u otra ficha ya tiene esa identidad? Es la misma regla del migrador: dos fichas con el
 * mismo CUIT (o documento, sin CUIT) no pasan a `personas` hasta que alguien decida cuál es cuál.
 * No cuentan las solicitudes, las fichas archivadas por una unificación ni las cuentas de sistema.
 */
async function identidadOcupada(tenantId: unknown, identidad: { cuit: string } | { documento: { tipoId: number; numero: string } }, salvo: Types.ObjectId, session?: ClientSession): Promise<string | null> {
  const enPersonas = "cuit" in identidad
    ? { tenantId, cuit: identidad.cuit }
    : { tenantId, sinCuit: true, "documento.tipoId": identidad.documento.tipoId, "documento.numero": identidad.documento.numero };
  if (await Persona.collection.findOne({ ...enPersonas, _id: { $ne: salvo } } as any, { session, projection: { _id: 1 } })) return "de_otra_persona";
  const fichasComparables = { tenantId, _id: { $ne: salvo }, "metadata.isSolicitud": { $ne: true }, migracionIdentidad: { $exists: false }, isSystem: { $ne: true }, email: { $not: /@pending\.com$/i } };
  if ("cuit" in identidad) {
    const c = identidad.cuit;
    const variantes = [c, `${c.slice(0, 2)}-${c.slice(2, 10)}-${c.slice(10)}`];
    const otra: any = await User.collection.findOne({ ...fichasComparables, "metadata.cuit": { $in: variantes } } as any, { session, projection: { "metadata.sinCuit": 1 } });
    return otra && otra.metadata?.sinCuit !== true ? "repetida_en_fichas" : null;
  }
  const declaran = await User.collection.find({ ...fichasComparables, "metadata.sinCuit": true } as any, { session, projection: { "metadata.tipoDocumentoId": 1, "metadata.documento": 1 } }).toArray();
  const { tipoId, numero } = identidad.documento;
  return declaran.some((u) => { const d = documentoDeFicha(u); return d.tipoId === tipoId && d.numero === numero; }) ? "repetida_en_fichas" : null;
}

/** Refleja en `personas` una ficha de `users`. Ver el comentario del módulo. */
export async function sincronizarPersonaDesdeFicha(fichaId: unknown, opciones: { session?: ClientSession | null; simular?: boolean } = {}): Promise<ResultadoSincronizacion & { cambios?: string[] }> {
  const session = opciones.session ?? undefined;
  const id = String(fichaId);
  if (!Types.ObjectId.isValid(id)) return { id, resultado: "omitida", motivo: "id_invalido" };
  const _id = new Types.ObjectId(id);
  const ficha: any = await User.collection.findOne({ _id }, { session, promoteValues: false, projection: { password: 0 } });
  if (!ficha) return { id, resultado: "omitida", motivo: "ficha_inexistente" };
  if (ficha.metadata?.isSolicitud === true) return { id, resultado: "omitida", motivo: "solicitud" };
  if (ficha.migracionIdentidad) return { id, resultado: "omitida", motivo: "ficha_unificada" };
  if (ficha.isSystem === true) return { id, resultado: "omitida", motivo: "cuenta_de_sistema" };

  const persona: any = await Persona.collection.findOne({ tenantId: ficha.tenantId, $or: [{ _id }, { origenIds: _id }] }, { session, promoteValues: false });
  if (persona && String(persona._id) !== id) return { id, resultado: "omitida", motivo: "origen_de_otra_persona" };
  const nueva: any = comoSeGuarda(personaDesdeFicha(ficha));
  const identidad = identidadDe(ficha);

  if (!persona) {
    if ("invalida" in identidad) return { id, resultado: "omitida", motivo: identidad.invalida };
    const ocupada = await identidadOcupada(ficha.tenantId, identidad, _id, session);
    if (ocupada) return { id, resultado: "omitida", motivo: `identidad_${ocupada}` };
    if (!opciones.simular) await Persona.collection.insertOne(nueva, { session });
    return { id, resultado: "creada" };
  }

  const $set: Record<string, unknown> = {};
  const $unset: Record<string, ""> = {};
  for (const campo of ["nombre", "apellido", "emailContacto", "legajoFrame", "activo", "hireDate"]) {
    if (nueva[campo] === undefined) { if (persona[campo] !== undefined) $unset[campo] = ""; }
    else if (!isDeepStrictEqual(persona[campo], nueva[campo])) $set[campo] = nueva[campo];
  }
  const perfil = { ...nueva.perfil };
  // La unificación dejó la fecha de nacimiento para decidir: no la pisa la ficha.
  if (persona.fechaNacimientoPendiente) {
    if (persona.perfil && Object.hasOwn(persona.perfil, "fechaNac")) perfil.fechaNac = persona.perfil.fechaNac;
    else delete perfil.fechaNac;
  }
  if (!isDeepStrictEqual(persona.perfil ?? {}, perfil)) $set.perfil = perfil;

  let motivo: string | undefined;
  if ("invalida" in identidad) motivo = `identidad_conservada:${identidad.invalida}`;
  else {
    const cambia = "cuit" in identidad
      ? persona.cuit !== identidad.cuit || persona.sinCuit === true
      : persona.sinCuit !== true || !isDeepStrictEqual(persona.documento, nueva.documento);
    if (cambia) {
      const ocupada = await identidadOcupada(ficha.tenantId, identidad, _id, session);
      if (ocupada) motivo = `identidad_conservada:${ocupada}`;
      else if ("cuit" in identidad) { $set.cuit = identidad.cuit; $unset.sinCuit = ""; $unset.documento = ""; }
      else { $set.cuit = null; $set.sinCuit = true; $set.documento = nueva.documento; }
    }
  }

  if (!Object.keys($set).length && !Object.keys($unset).length) return motivo ? { id, resultado: "conflicto", motivo } : { id, resultado: "sin_cambios" };
  const cambios = [...Object.keys($set), ...Object.keys($unset)];
  $set.updatedAt = new Date();
  if (!opciones.simular) await Persona.collection.updateOne({ _id }, { $set, ...(Object.keys($unset).length ? { $unset } : {}) }, { session });
  return motivo ? { id, resultado: "conflicto", motivo, cambios } : { id, resultado: "actualizada", cambios };
}

/** Sincroniza varias fichas. No corta por un error: lo registra y sigue. */
export async function sincronizarPersonas(ids: unknown[], opciones: { session?: ClientSession | null } = {}) {
  const resultados: ResultadoSincronizacion[] = [];
  for (const id of new Set(ids.map(String))) {
    try {
      const r = await sincronizarPersonaDesdeFicha(id, opciones);
      if (r.resultado === "conflicto") console.warn(`[Personas] ${id}: ${r.motivo}`);
      resultados.push(r);
    } catch (error) {
      console.error(`[Personas] ${id}: no se pudo sincronizar:`, (error as Error)?.message || error);
      resultados.push({ id, resultado: "conflicto", motivo: "error" });
    }
  }
  return resultados;
}

/**
 * Una ficha borrada de `users` se lleva su persona, como hasta ahora se llevaba la ficha entera. La
 * cuenta no se borra: queda deshabilitada y sin persona, para que su autoría siga resolviendo.
 */
export async function retirarPersonas(ids: unknown[], opciones: { session?: ClientSession | null } = {}) {
  const session = opciones.session ?? undefined;
  const oids = [...new Set(ids.map(String))].filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
  if (!oids.length) return;
  try {
    await Persona.collection.deleteMany({ _id: { $in: oids } }, { session });
    await Usuario.collection.updateMany({ _id: { $in: oids } }, { $set: { activo: false, personaId: null, updatedAt: new Date() } }, { session });
    olvidarSesiones(oids);
  } catch (error) {
    console.error(`[Personas] no se pudieron retirar ${oids.length} persona(s):`, (error as Error)?.message || error);
  }
}

/* ─── Lectura (transición) ─────────────────────────────────────────────── */

/**
 * Los datos de una persona con la forma de su ficha de `users`: `firstName`, `lastName`, `email` y
 * `metadata` (el perfil más nombre, apellido, CUIT, legajo y estado). Sirve para pasar un lector de
 * `users` a `personas` sin reescribir lo que hace con el resultado.
 *
 * `_id` es el ID que se pidió (puede ser el de una ficha unificada) y `personaId` el de la persona.
 * `desde` dice de dónde salió: las fichas que no tienen persona (las excluidas por identidad y las
 * solicitudes) se leen de `users` mientras exista.
 */
export type FichaDePersona = {
  _id: Types.ObjectId; personaId: Types.ObjectId | null; tenantId: Types.ObjectId;
  firstName?: string; lastName?: string; email?: string; hireDate?: Date;
  metadata: Record<string, any>; desde: "personas" | "users";
};

function fichaDesdePersona(p: any, id: Types.ObjectId): FichaDePersona {
  return {
    _id: id, personaId: p._id, tenantId: p.tenantId,
    firstName: p.nombre || undefined, lastName: p.apellido || undefined, email: p.emailContacto ?? undefined, hireDate: p.hireDate,
    metadata: {
      ...(p.perfil ?? {}), nombre: p.nombre, apellido: p.apellido, cuit: p.cuit ?? undefined, ...(p.sinCuit === true ? { sinCuit: true } : {}),
      id: p.legajoFrame ?? undefined, activo: p.activo, email: p.emailContacto ?? undefined,
    },
    desde: "personas",
  };
}

const aObjectIds = (ids: unknown[]) => [...new Set(ids.map((id) => String(id)))].filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));

/** Las personas de esos IDs (de persona o de una ficha unificada), con la forma de su ficha. */
export async function fichasDePersonas(ids: unknown[], opciones: { tenantId?: unknown } = {}): Promise<Map<string, FichaDePersona>> {
  const pedidos = aObjectIds(ids);
  const resultado = new Map<string, FichaDePersona>();
  if (!pedidos.length) return resultado;
  const deTenant = opciones.tenantId ? { tenantId: new Types.ObjectId(String(opciones.tenantId)) } : {};
  const personas = await Persona.find({ ...deTenant, $or: [{ _id: { $in: pedidos } }, { origenIds: { $in: pedidos } }] }).lean();
  const pedido = new Set(pedidos.map(String));
  for (const p of personas) {
    for (const id of [p._id, ...(p.origenIds ?? [])]) if (pedido.has(String(id)) && !resultado.has(String(id))) resultado.set(String(id), fichaDesdePersona(p, id as Types.ObjectId));
  }
  const faltan = pedidos.filter((id) => !resultado.has(String(id)));
  if (faltan.length) {
    const fichas: any[] = await User.find({ ...deTenant, _id: { $in: faltan } }).select("-password").lean();
    for (const f of fichas) resultado.set(String(f._id), { ...f, metadata: f.metadata ?? {}, personaId: null, desde: "users" });
  }
  return resultado;
}

export async function fichaDePersona(id: unknown, opciones: { tenantId?: unknown } = {}): Promise<FichaDePersona | null> {
  return (await fichasDePersonas([id], opciones)).get(String(id)) ?? null;
}

/**
 * Las personas de un tenant, con la forma de su ficha. Para búsquedas por CUIT, legajo o correo. Las
 * fichas sin identidad válida no están en `personas` y no aparecen: quedaron fuera por decisión.
 */
export async function fichasDelTenant(tenantId: unknown, filtro: { conCuit?: boolean; cuits?: string[]; legajo?: number; email?: string } = {}): Promise<FichaDePersona[]> {
  const consulta: Record<string, unknown> = { tenantId: new Types.ObjectId(String(tenantId)) };
  if (filtro.conCuit) consulta.cuit = { $type: "string" };
  if (filtro.cuits) consulta.cuit = { $in: [...new Set(filtro.cuits.map((c) => String(c).replace(/\D/g, "")))] };
  if (filtro.legajo != null) consulta.legajoFrame = filtro.legajo;
  if (filtro.email) consulta.emailContacto = new RegExp(`^${filtro.email.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
  const personas = await Persona.find(consulta).lean();
  return personas.map((p) => fichaDesdePersona(p, p._id as Types.ObjectId));
}

/**
 * Los datos para nombrar a una lista que mezcla personas y cuentas (por ejemplo, quien pidió unas
 * vacaciones y quien las aprobó): la persona si el ID tiene, si no la cuenta.
 */
export async function personasOCuentas(ids: unknown[]): Promise<Map<string, { _id: unknown; firstName?: string; lastName?: string; email?: string; metadata?: Record<string, any> }>> {
  const { datosDeCuentas } = await import("./cuentas.js");
  const [personas, cuentas] = await Promise.all([fichasDePersonas(ids), datosDeCuentas(ids)]);
  const resultado = new Map<string, any>();
  for (const id of new Set(ids.map(String))) {
    const p = personas.get(id);
    const c = cuentas.get(id);
    // Una cuenta sin persona (sistema, clientes) puede tener todavía ficha: se prefiere la cuenta.
    const dato = p && p.desde === "personas" ? p : c ?? p;
    if (dato) resultado.set(id, dato);
  }
  return resultado;
}
