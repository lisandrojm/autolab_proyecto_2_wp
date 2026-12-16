import type { PipelineStage } from "mongoose";

// Campos que conserva herramientas-bd/migrar-solicitudes.mjs en contratoPropuesto.
export const CAMPOS_CONTRATO_PROPUESTO = [
  "roleFrameId", "rolesFrameIds", "roles_frame", "categoriaSatId", "tipoImpositivo", "nombre_contrato",
  "startDate", "dueDate", "workdaysCount", "workdaysCalculated", "workdaysOverridden",
  "workdaysOverrideReason", "workdaysOverrideNote", "diasPorSemana", "diasSemana", "fechasTrabajadas",
  "diasRotativos", "schedule", "dailyRate", "areaShiftAssignments", "empresaContratoId", "modalidadId",
  "sedeId", "convenioId", "sindicatoIds", "isReplacement", "empleado_id_reemplezado", "replacedUserId",
  "motivoReemplazoId", "comentarios",
] as const;

export const CAMPOS_HISTORIAL_SOLICITUD = {
  creadaPor: "solicitudCreadaPor",
  motivoRechazo: "solicitudMotivoRechazo",
  rechazadaPor: "solicitudRechazadaPor",
  rechazadaEl: "solicitudRechazadaEl",
  reenviada: "solicitudReenviada",
  revision: "solicitudRevision",
} as const;

export const CAMPOS_SOLICITUD = [
  "esRenovacion", "renovacionDe", "avisosSuperposicion", "loteId", "plantillaEquipoId", "loteNombre", "planVacacionesId",
] as const;

/**
 * Proyecta una solicitud a la forma que consume la API de fichas. Si una referencia histórica
 * quedó sin resolver, su valor de origen sigue en migracion para revisión.
 */
export function etapasFichaDeSolicitud({ conPersona = true }: { conPersona?: boolean } = {}): PipelineStage[] {
  const persona: PipelineStage[] = conPersona ? [
    {
      $lookup: {
        from: "personas",
        let: { persona: "$personaId", tenant: "$tenantId" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$tenantId", "$$tenant"] },
                  { $ne: ["$$persona", null] },
                  { $or: [
                    { $eq: ["$_id", "$$persona"] },
                    { $in: ["$$persona", { $ifNull: ["$origenIds", []] }] },
                  ] },
                ],
              },
            },
          },
          { $limit: 1 },
          { $project: { _id: 0, cuit: 1, sinCuit: 1, nombreValidadoArcaAt: "$perfil.nombreValidadoArcaAt" } },
        ],
        as: "_personaSolicitud",
      },
    },
    { $set: { _personaSolicitud: { $arrayElemAt: ["$_personaSolicitud", 0] } } },
  ] : [];
  return [
    ...persona,
    {
      $set: {
        _nombreSolicitud: { $trim: { input: { $convert: { input: "$nombre", to: "string", onError: "", onNull: "" } } } },
      },
    },
    { $set: { _separadorNombre: { $indexOfCP: ["$_nombreSolicitud", " "] } } },
    {
      $project: {
        _id: 1,
        tenantId: 1,
        createdAt: 1,
        updatedAt: 1,
        firstName: { $arrayElemAt: [{ $split: ["$_nombreSolicitud", " "] }, 0] },
        lastName: {
          $cond: [
            { $lt: ["$_separadorNombre", 0] },
            "",
            { $substrCP: ["$_nombreSolicitud", { $add: ["$_separadorNombre", 1] }, { $strLenCP: "$_nombreSolicitud" }] },
          ],
        },
        metadata: {
          fullName: "$_nombreSolicitud",
          activo: { $literal: false },
          isSolicitud: { $ne: ["$estado", "aprobada"] },
          solicitudStatus: "$estado",
          solicitudUserId: "$personaId",
          projectIds: {
            $cond: [{ $eq: [{ $ifNull: ["$projectId", null] }, null] }, [], ["$projectId"]],
          },
          contratoId: "$contratoPropuesto.tipoContratoId",
          ...(conPersona ? {
            cuit: "$_personaSolicitud.cuit",
            sinCuit: "$_personaSolicitud.sinCuit",
            nombreValidadoArcaAt: "$_personaSolicitud.nombreValidadoArcaAt",
          } : {}),
          ...Object.fromEntries(CAMPOS_CONTRATO_PROPUESTO.map((campo) => [campo, `$contratoPropuesto.${campo}`])),
          ...Object.fromEntries(Object.entries(CAMPOS_HISTORIAL_SOLICITUD).map(([campo, anterior]) => [anterior, `$historial.${campo}`])),
          ...Object.fromEntries(CAMPOS_SOLICITUD.map((campo) => [campo, `$${campo}`])),
        },
      },
    },
  ];
}
