import { Types } from "mongoose";
import { Persona, type IDetallePerfil, type IPersona } from "../models/Persona.js";
import { Usuario, type IUsuario } from "../models/Usuario.js";

type Id = string | Types.ObjectId;
type CuentaDePerfil = Pick<IUsuario, "_id" | "personaId" | "tenantId" | "email" | "firstName" | "lastName" | "activo" | "roles" | "createdAt" | "updatedAt">;

/** Forma que consumen las pantallas de Perfil y RR.HH. */
export function perfilParaPersona(persona: IPersona, userId = persona._id, correoCuenta?: string) {
  const perfil = persona.perfil ?? {};
  const detalle = persona.detallePerfil;
  const calle = [perfil.calle, perfil.altura, perfil.pisoDepto].filter(Boolean).join(" ");
  return {
    _id: detalle?.origenId ?? persona._id,
    tenantId: persona.tenantId,
    userId,
    firstName: persona.nombre,
    lastName: persona.apellido,
    email: persona.emailContacto ?? correoCuenta ?? "",
    phone: perfil.telefono,
    position: detalle?.position,
    department: detalle?.department,
    hireDate: persona.hireDate,
    birthDate: perfil.fechaNac,
    address: { street: calle || undefined, city: perfil.localidad ?? undefined, zip: perfil.codigoPostal ?? undefined, ...detalle?.address },
    profilePhotoUrl: detalle?.profilePhotoUrl,
    vacationPolicy: { annualDays: 20, carryOverDays: 0, ...detalle?.vacationPolicy },
    isActive: persona.activo,
    createdAt: persona.createdAt,
    updatedAt: persona.updatedAt,
  };
}

export function perfilParaCuentaSinPersona(cuenta: CuentaDePerfil) {
  return {
    _id: cuenta._id,
    tenantId: cuenta.tenantId,
    userId: cuenta._id,
    firstName: cuenta.firstName || cuenta.email.split("@")[0],
    lastName: cuenta.lastName || "-",
    email: cuenta.email,
    vacationPolicy: { annualDays: 20, carryOverDays: 0 },
    isActive: cuenta.activo,
    createdAt: cuenta.createdAt,
    updatedAt: cuenta.updatedAt,
  };
}

/** Una ficha unificada también resuelve por sus IDs de origen dentro del tenant. */
export async function perfilesDePersonas(tenantId: Id, ids: Id[]) {
  const pedidos = new Set(ids.map((id) => String(id).toLowerCase()).filter((id) => Types.ObjectId.isValid(id)));
  const resultado = new Map<string, ReturnType<typeof perfilParaPersona>>();
  if (!pedidos.size) return resultado;

  const oids = [...pedidos].map((id) => new Types.ObjectId(id));
  const personas = await Persona.find({ tenantId, $or: [{ _id: { $in: oids } }, { origenIds: { $in: oids } }] }).lean();
  const ambiguos = new Set<string>();
  for (const persona of personas) {
    const idsDePersona = new Set([persona._id, ...(persona.origenIds ?? [])].map(String));
    for (const id of idsDePersona) {
      if (!pedidos.has(id) || ambiguos.has(id)) continue;
      if (resultado.has(id)) {
        resultado.delete(id);
        ambiguos.add(id);
      } else {
        resultado.set(id, perfilParaPersona(persona, new Types.ObjectId(id)));
      }
    }
  }
  return resultado;
}

export async function perfilDePersona(tenantId: Id, personaId: Id) {
  return (await perfilesDePersonas(tenantId, [personaId])).get(String(personaId).toLowerCase()) ?? null;
}

/** El ID de una sesión identifica una cuenta. El perfil se toma de la persona que la cuenta indica. */
export async function contextoPerfilDeCuenta(tenantId: Id, cuentaId: Id) {
  const cuenta = await Usuario.findOne({ _id: cuentaId, tenantId })
    .select("personaId tenantId email firstName lastName activo roles createdAt updatedAt")
    .lean<CuentaDePerfil>();
  if (!cuenta) return null;
  const persona = cuenta.personaId ? await Persona.findOne({ _id: cuenta.personaId, tenantId }).lean() : null;
  return { cuenta, persona };
}

type CambiosDePerfil = Omit<IDetallePerfil, "origenId"> & {
  firstName?: string;
  lastName?: string;
  hireDate?: Date;
  isActive?: boolean;
  phone?: string;
};

export async function actualizarPerfilDePersona(tenantId: Id, personaId: Id, cambios: CambiosDePerfil) {
  const campos = {
    nombre: cambios.firstName?.trim(),
    apellido: cambios.lastName?.trim(),
    hireDate: cambios.hireDate,
    activo: cambios.isActive,
    "perfil.telefono": cambios.phone?.trim(),
    "detallePerfil.position": cambios.position,
    "detallePerfil.department": cambios.department,
    "detallePerfil.profilePhotoUrl": cambios.profilePhotoUrl,
    "detallePerfil.address.street": cambios.address?.street,
    "detallePerfil.address.city": cambios.address?.city,
    "detallePerfil.address.state": cambios.address?.state,
    "detallePerfil.address.country": cambios.address?.country,
    "detallePerfil.address.zip": cambios.address?.zip,
    "detallePerfil.vacationPolicy.annualDays": cambios.vacationPolicy?.annualDays,
    "detallePerfil.vacationPolicy.carryOverDays": cambios.vacationPolicy?.carryOverDays,
  };
  const filtro = { _id: personaId, tenantId };
  const $set = Object.fromEntries(Object.entries(campos).filter(([, valor]) => valor !== undefined));
  if (!Object.keys($set).length) return Persona.findOne(filtro).lean();
  return Persona.findOneAndUpdate(filtro, { $set }, { new: true, runValidators: true }).lean();
}
