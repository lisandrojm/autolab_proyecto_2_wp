import { etapasFichaDeSolicitud } from "./fichaDeSolicitud.js";

/** Formato de lectura de la API y los populate antiguos. Sin credenciales ni estado de sesión.
 * Los nombres de las personas y sus correos de contacto son independientes de la cuenta. */
export const VISTA_FICHAS = "fichas_lectura";
export function vistaFichas() {
  const nombre = { $trim: { input: { $concat: [{ $ifNull: ["$nombre", ""] }, " ", { $ifNull: ["$apellido", ""] }] } } };
  return [
    // La cuenta de una persona lleva su mismo `_id` (lo verifica herramientas-bd/preparar-fichas.mts).
    // Un cruce simple por `_id` usa el índice; con un sub-pipeline por persona la vista tardaba diez
    // veces más en cualquier búsqueda que no fuera por `_id`. La persona y el tenant se confirman después.
    { $lookup: { from: "usuarios", localField: "_id", foreignField: "_id", as: "cuenta" } },
    { $set: { cuenta: { $first: { $filter: {
      input: "$cuenta", as: "c",
      cond: { $and: [{ $eq: ["$$c.personaId", "$_id"] }, { $eq: ["$$c.tenantId", "$tenantId"] }] },
    } } } } },
    { $project: {
      _id: 1, tenantId: 1, createdAt: 1, updatedAt: 1, hireDate: 1,
      firstName: "$nombre", lastName: "$apellido", name: nombre,
      email: { $ifNull: ["$emailContacto", "$cuenta.email"] },
      roles: { $ifNull: ["$cuenta.roles", []] }, lastLoginAt: "$cuenta.lastLoginAt",
      isSystem: { $ifNull: ["$cuenta.isSystem", false] },
      isProjectResponsible: { $ifNull: ["$cuenta.isProjectResponsible", false] },
      tieneCuenta: { $ne: [{ $ifNull: ["$cuenta._id", null] }, null] },
      accesoActivo: { $eq: ["$cuenta.activo", true] },
      areaId: "$perfil.areaId",
      extraVacationDays: { $ifNull: ["$perfil.extraVacationDays", 0] }, carryOverVacationDays: { $ifNull: ["$perfil.carryOverVacationDays", 0] },
      // Lo que heredan las campañas anteriores a «Días Empresa por campaña» (11/12/2026, `diasPorCampania.ts`).
      usarDiasEmpresa: { $ifNull: ["$perfil.usarDiasEmpresa", false] },
      metadata: { $mergeObjects: ["$perfil", {
        id: "$legajoFrame", nombre: "$nombre", apellido: "$apellido", fullName: nombre, cuit: "$cuit",
        email: "$emailContacto", activo: "$activo", sinCuit: "$sinCuit", isSolicitud: false,
      }] },
    } },
    { $unionWith: { coll: "usuarios", pipeline: [
      { $match: { personaId: null } },
      { $project: {
        _id: 1, tenantId: 1, firstName: 1, lastName: 1, email: 1, roles: 1, isSystem: 1,
        isProjectResponsible: 1, lastLoginAt: 1, createdAt: 1, updatedAt: 1,
        tieneCuenta: { $literal: true }, accesoActivo: "$activo",
        metadata: { activo: "$activo", isSolicitud: { $literal: false } },
      } },
    ] } },
    { $unionWith: { coll: "fichas_historicas", pipeline: [
      { $project: { _id: 1, tenantId: 1, firstName: 1, lastName: 1, email: 1, hireDate: 1, createdAt: 1, updatedAt: 1,
        metadata: 1, historica: { $literal: true }, isSystem: { $literal: false } } },
    ] } },
    { $unionWith: { coll: "solicitudes", pipeline: etapasFichaDeSolicitud({ conPersona: false }) } },
  ];
}
