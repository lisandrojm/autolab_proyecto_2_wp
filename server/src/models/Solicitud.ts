import { Schema, model, type Types } from "mongoose";

export const ESTADOS_SOLICITUD = ["pendiente", "aprobada", "rechazada", "cancelada"] as const;
export type EstadoSolicitud = (typeof ESTADOS_SOLICITUD)[number];

export interface ISolicitud {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  estado: EstadoSolicitud;
  projectId: Types.ObjectId | null;
  personaId: Types.ObjectId | null;
  nombre: string;
  contratoPropuesto: Record<string, any>;
  historial: Record<string, any>;
  esRenovacion?: boolean;
  renovacionDe?: Record<string, any>;
  avisosSuperposicion?: unknown[];
  loteId?: Types.ObjectId;
  plantillaEquipoId?: Types.ObjectId;
  loteNombre?: string;
  planVacacionesId?: Types.ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
  migracion?: Record<string, unknown>;
}

const solicitudSchema = new Schema<ISolicitud>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    estado: { type: String, enum: ESTADOS_SOLICITUD, required: true },
    // Una referencia histórica sin resolver queda en null y conserva los datos de origen en migracion.
    projectId: { type: Schema.Types.ObjectId, ref: "Project", default: null },
    personaId: { type: Schema.Types.ObjectId, ref: "Persona", default: null },
    nombre: { type: String, default: "" },
    // El migrador conserva los tipos BSON y los campos que existían en cada solicitud.
    contratoPropuesto: { type: Schema.Types.Mixed, default: {} },
    historial: { type: Schema.Types.Mixed, default: {} },
    esRenovacion: Boolean,
    renovacionDe: Schema.Types.Mixed,
    avisosSuperposicion: { type: [Schema.Types.Mixed], default: undefined },
    loteId: { type: Schema.Types.ObjectId, ref: "LoteContratacion" },
    plantillaEquipoId: { type: Schema.Types.ObjectId, ref: "PlantillaEquipo" },
    loteNombre: String,
    planVacacionesId: { type: Schema.Types.ObjectId, ref: "PlanVacaciones" },
    migracion: Schema.Types.Mixed,
  },
  { collection: "solicitudes", timestamps: true, versionKey: false, minimize: false },
);

solicitudSchema.index({ tenantId: 1, estado: 1, createdAt: -1 });
solicitudSchema.index({ tenantId: 1, projectId: 1, estado: 1, createdAt: -1 });
solicitudSchema.index({ tenantId: 1, personaId: 1, estado: 1 });
solicitudSchema.index({ tenantId: 1, "historial.creadaPor": 1, estado: 1 });

export const Solicitud = model<ISolicitud>("Solicitud", solicitudSchema);
