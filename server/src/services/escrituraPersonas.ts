import mongoose, { Types, type ClientSession } from "mongoose";
import { Persona } from "../models/Persona.js";
import { CAMPOS_PERSONALES, CAMPOS_PERSONALES_AGREGADOS, correoDeRelleno, documentoDeFicha, personaDesdeFicha } from "../compartido/identidadDeFicha.js";
import { cuitEsValido } from "../compartido/cuit.js";

export class ErrorPersona extends Error {
  constructor(message: string, public status = 422) { super(message); }
}

const perfil = new Set([...CAMPOS_PERSONALES, ...CAMPOS_PERSONALES_AGREGADOS, "estadoId", "inHouse", "pais", "areaId"]);
const objetoId = (id: unknown) => new Types.ObjectId(String(id));

function datosPerfil(m: Record<string, any>) {
  const datos = Object.fromEntries(Object.entries(m).filter(([k, v]) => perfil.has(k) && v !== undefined));
  if (m.rolesFrameIds && !m.roles_frame) datos.roles_frame = m.rolesFrameIds;
  if (datos.roles_frame) datos.roles_frame = datos.roles_frame.map((r: any) => objetoId(r?._id ?? r));
  return datos;
}

type Opciones = { session?: ClientSession | null };

/** Guarda la persona y traduce lo que rechaza el padrón (identidad inválida o repetida) a un error para la respuesta. */
async function guardar(persona: InstanceType<typeof Persona>, opciones: Opciones) {
  try {
    return await persona.save({ session: opciones.session ?? undefined });
  } catch (e: any) {
    if (e?.code === 11000) throw new ErrorPersona("Esa identidad (CUIT o documento) ya es de otra persona del padrón.", 409);
    // Los ganchos de validación de `models/Persona.ts` (identidad) cortan con un Error simple.
    if (e instanceof mongoose.Error.ValidationError || (e?.name === "Error" && /CUIT|documento/.test(String(e.message)))) throw new ErrorPersona(String(e.message));
    throw e;
  }
}
type Ficha = Record<string, any>;

/** La cuenta y la solicitud se crean por separado. Ninguna credencial entra al padrón. */
export async function crearPersonaDesdeFicha(ficha: Ficha, opciones: Opciones = {}) {
  const m = ficha.metadata ?? {};
  if (m.isSolicitud || m.solicitudStatus) throw new ErrorPersona("Una solicitud no es una persona.");
  if (m.sinCuit && cuitEsValido(m.cuit)) throw new ErrorPersona("Revisá la declaración sin CUIT.");
  const _id = ficha._id ? objetoId(ficha._id) : new Types.ObjectId();
  const datos = personaDesdeFicha({ ...ficha, _id });
  const persona = new Persona({
    ...datos, activo: m.activo ?? ficha.isActive ?? true,
    perfil: {
      ...datosPerfil(m),
      extraVacationDays: ficha.extraVacationDays ?? 0, carryOverVacationDays: ficha.carryOverVacationDays ?? 0,
      ...(ficha.areaId ? { areaId: ficha.areaId } : {}),
    },
  });
  return guardar(persona, opciones);
}

/** Los cambios parciales conservan el resto del perfil, los orígenes y los datos de registro. */
export async function actualizarPersona(filtro: { _id: unknown; tenantId: unknown }, cambio: { $set?: Ficha; $addToSet?: Ficha }, opciones: Opciones = {}) {
  if (!filtro.tenantId || !filtro._id) throw new ErrorPersona("Falta identificar la persona y su tenant.");
  const persona = await Persona.findOne(filtro).session(opciones.session ?? null);
  if (!persona) throw new ErrorPersona("La persona no está en el padrón de este tenant.", 404);
  const campos = cambio.$set ?? {};
  const m: Ficha = { ...(campos.metadata ?? {}) };
  for (const [k, v] of Object.entries(campos)) if (k.startsWith("metadata.")) m[k.slice(9)] = v;
  if (m.isSolicitud || m.solicitudStatus) throw new ErrorPersona("No se puede convertir una persona en solicitud.");
  if (campos.firstName !== undefined || m.nombre !== undefined) persona.nombre = campos.firstName ?? m.nombre ?? "";
  if (campos.lastName !== undefined || m.apellido !== undefined) persona.apellido = campos.lastName ?? m.apellido ?? "";
  const email = campos.email ?? m.email;
  if (email !== undefined) persona.emailContacto = correoDeRelleno(email) ? null : String(email || "").trim().toLowerCase() || null;
  if (m.id !== undefined) persona.legajoFrame = m.id;
  if (m.activo !== undefined) persona.activo = m.activo;
  if (campos.hireDate !== undefined) persona.hireDate = campos.hireDate;
  const actual = persona.perfil ?? {};
  const datos = datosPerfil(m);
  for (const campo of ["extraVacationDays", "carryOverVacationDays"]) if (campos[campo] !== undefined) datos[campo] = campos[campo];
  const agregar = cambio.$addToSet?.["metadata.roles_frame"];
  if (agregar) {
    const ids = [...(actual.roles_frame ?? []), ...(agregar.$each ?? [agregar])].map(String);
    datos.roles_frame = [...new Set(ids)].map(objetoId);
  }
  if (m.cuit !== undefined || m.sinCuit !== undefined || persona.sinCuit) {
    const cuit = String(m.cuit === undefined ? persona.cuit ?? "" : m.cuit ?? "").replace(/\D/g, "");
    const sinCuit = m.sinCuit ?? (persona.sinCuit && !cuit);
    if (sinCuit && cuitEsValido(cuit)) throw new ErrorPersona("Revisá la declaración sin CUIT.");
    persona.cuit = sinCuit ? null : cuit;
    persona.sinCuit = !!sinCuit;
    persona.documento = sinCuit ? documentoDeFicha({ metadata: { ...actual, ...datos } }) : undefined;
    datos.sinCuit = !!sinCuit;
  }
  for (const [k, v] of Object.entries(datos)) persona.set("perfil." + k, v);
  await guardar(persona, opciones);
  return persona;
}

/**
 * Como `actualizarPersona`, para los procesos que recorren fichas (ARCA, importaciones): si el ID no es
 * una persona del padrón (una ficha histórica, una cuenta sin persona) no hace nada y devuelve null.
 */
export async function actualizarPersonaSiExiste(filtro: { _id: unknown; tenantId: unknown }, cambio: { $set?: Ficha; $addToSet?: Ficha }, opciones: Opciones = {}) {
  try {
    return await actualizarPersona(filtro, cambio, opciones);
  } catch (e) {
    if (e instanceof ErrorPersona && e.status === 404) return null;
    throw e;
  }
}
