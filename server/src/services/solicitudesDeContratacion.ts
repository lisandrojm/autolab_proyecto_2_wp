import { Types } from "mongoose";
import { CAMPOS_CONTRATO_PROPUESTO, CAMPOS_HISTORIAL_SOLICITUD, CAMPOS_SOLICITUD } from "../compartido/fichaDeSolicitud.js";
import type { IPersona } from "../models/Persona.js";
import type { EstadoSolicitud, ISolicitud } from "../models/Solicitud.js";

type MetadataSolicitud = Record<string, any>;
type AltaSolicitud = Omit<ISolicitud, "_id" | "createdAt" | "updatedAt" | "migracion">;
type PersonaSolicitud = Pick<IPersona, "_id" | "tenantId" | "origenIds" | "cuit" | "sinCuit" | "perfil">;

export type FichaDeSolicitud = Pick<ISolicitud, "_id" | "tenantId" | "createdAt" | "updatedAt"> & {
  firstName: string;
  lastName: string;
  metadata: MetadataSolicitud;
};

function tomar(origen: MetadataSolicitud, campos: readonly string[]): MetadataSolicitud {
  return Object.fromEntries(campos.filter((campo) => Object.hasOwn(origen, campo) && origen[campo] !== undefined).map((campo) => [campo, origen[campo]]));
}

function objectId(valor: unknown): Types.ObjectId | null {
  if (valor instanceof Types.ObjectId) return valor;
  if (valor && typeof valor === "object" && "_id" in valor) return objectId(valor._id);
  return typeof valor === "string" && Types.ObjectId.isValid(valor) ? new Types.ObjectId(valor) : null;
}

export function proyectoDeSolicitud(projectIds: unknown): Types.ObjectId | null {
  if (!Array.isArray(projectIds) || !projectIds.length) return null;
  const primero = objectId(projectIds[0]);
  return primero && projectIds.every((id) => primero.equals(objectId(id))) ? primero : null;
}

/** Lee una solicitud en el formato que consumen las pantallas existentes. */
export function fichaDeSolicitud(s: ISolicitud, persona?: PersonaSolicitud | null): FichaDeSolicitud {
  const nombre = String(s.nombre ?? "").trim();
  const [firstName, ...apellidos] = nombre.split(" ");
  const personaVerificada = persona && s.personaId && persona.tenantId.equals(s.tenantId) &&
    (persona._id.equals(s.personaId) || persona.origenIds?.some((id) => id.equals(s.personaId)));
  const identidad = personaVerificada
    ? { ...tomar(persona, ["cuit", "sinCuit"]), ...tomar(persona.perfil ?? {}, ["nombreValidadoArcaAt"]) }
    : {};
  return {
    _id: s._id,
    tenantId: s.tenantId,
    ...tomar(s, ["createdAt", "updatedAt"]),
    firstName,
    lastName: apellidos.join(" "),
    metadata: {
      ...identidad,
      ...tomar(s.contratoPropuesto ?? {}, CAMPOS_CONTRATO_PROPUESTO),
      ...Object.fromEntries(Object.entries(CAMPOS_HISTORIAL_SOLICITUD)
        .filter(([campo]) => s.historial?.[campo] !== undefined)
        .map(([campo, anterior]) => [anterior, s.historial[campo]])),
      ...tomar(s, CAMPOS_SOLICITUD),
      fullName: nombre,
      activo: false,
      isSolicitud: s.estado !== "aprobada",
      solicitudStatus: s.estado,
      solicitudUserId: s.personaId,
      projectIds: s.projectId ? [s.projectId] : [],
      ...(s.contratoPropuesto?.tipoContratoId !== undefined ? { contratoId: s.contratoPropuesto.tipoContratoId } : {}),
    },
  };
}

/** Convierte un $set en la forma de la API a rutas de la colección de solicitudes. */
export function cambiosDeSolicitud(metadata: MetadataSolicitud): MetadataSolicitud {
  const cambios: MetadataSolicitud = {};
  for (const [campo, valor] of Object.entries(tomar(metadata, CAMPOS_CONTRATO_PROPUESTO))) cambios[`contratoPropuesto.${campo}`] = valor;
  for (const [campo, anterior] of Object.entries(CAMPOS_HISTORIAL_SOLICITUD)) {
    if (metadata[anterior] !== undefined) cambios[`historial.${campo}`] = metadata[anterior];
  }
  if (metadata.contratoId !== undefined) cambios["contratoPropuesto.tipoContratoId"] = objectId(metadata.contratoId);
  if (metadata.projectIds !== undefined) cambios.projectId = proyectoDeSolicitud(metadata.projectIds);
  if (metadata.solicitudUserId !== undefined) cambios.personaId = objectId(metadata.solicitudUserId);
  if (metadata.solicitudStatus !== undefined) cambios.estado = metadata.solicitudStatus;
  if (metadata.fullName !== undefined) cambios.nombre = String(metadata.fullName ?? "").trim();
  return { ...cambios, ...tomar(metadata, CAMPOS_SOLICITUD) };
}

/** Convierte los datos de la API al mismo esquema que usa el migrador. */
export function solicitudDesdeFicha(tenantId: Types.ObjectId, metadata: MetadataSolicitud, nombre?: string): AltaSolicitud {
  const cambios = cambiosDeSolicitud(metadata);
  const entradas = Object.entries(cambios);
  const anidado = (ruta: string) => Object.fromEntries(entradas.filter(([campo]) => campo.startsWith(ruta + ".")).map(([campo, valor]) => [campo.slice(ruta.length + 1), valor]));
  return {
    tenantId,
    estado: (cambios.estado as EstadoSolicitud | undefined) ?? "pendiente",
    personaId: cambios.personaId ?? null,
    projectId: cambios.projectId ?? null,
    nombre: cambios.nombre || nombre || "",
    contratoPropuesto: anidado("contratoPropuesto"),
    historial: anidado("historial"),
    ...tomar(cambios, CAMPOS_SOLICITUD),
  };
}
