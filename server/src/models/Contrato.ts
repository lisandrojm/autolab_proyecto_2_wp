import { Schema, model, Types } from "mongoose";
import { instalarContratosDeVinculosInactivos } from "../services/vinculosInactivos.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * CONTRATO DE UNA PERSONA EN UN PROYECTO (D3, colección `contratos`)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Un documento por contrato. `_id` es la `contratoKey` que el contrato tenía en
 * `users_&_projects.contracts[]`; `userProjectId` es su vínculo y `posicion` el lugar que ocupa en ese
 * array (lo siguen usando las referencias viejas por posición). Los demás campos son los del contrato,
 * con las fechas de alta y baja como «AAAA-MM-DD» y `tipoContratoId` del catálogo.
 *
 * Durante la transición la fuente sigue siendo el array: esta colección la arma
 * `herramientas-bd/extraer-contratos.mts` y la mantiene al día `services/contratosAlDia.ts` con la misma
 * transformación (`compartido/contratoComoDocumento.ts`). Por eso el modelo es sólo para LEER: no se
 * escribe por acá hasta que los escritores pasen a esta colección.
 *
 * `strict: false`: el contrato tiene más de cien campos y se leen tal cual vienen; el esquema declara los
 * que se consultan.
 */
export interface IContrato {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId | null;
  userProjectId: Types.ObjectId;
  posicion: number | null;
  tipoContratoId: Types.ObjectId | null;
  estadoContrato?: string | null;
  fecha_alta_contrato: string | null;
  fecha_baja_contrato: string | null;
  solicitudId?: Types.ObjectId;
  vinculoEliminado?: boolean;
  /** Su vínculo está inactivo (D3, paso 4): fuera de las lecturas que enumeran. Ver `services/vinculosInactivos.ts`. */
  vinculoInactivo?: boolean;
  [campo: string]: unknown;
}

const contratoSchema = new Schema<IContrato>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", default: null },
    userProjectId: { type: Schema.Types.ObjectId, ref: "UserProject", required: true },
    posicion: { type: Number, default: null },
    tipoContratoId: { type: Schema.Types.ObjectId, ref: "TipoContrato", default: null },
    estadoContrato: { type: String },
    fecha_alta_contrato: { type: String, default: null },
    fecha_baja_contrato: { type: String, default: null },
    solicitudId: { type: Schema.Types.ObjectId },
    vinculoEliminado: { type: Boolean },
    vinculoInactivo: { type: Boolean },
  },
  // Ni la colección ni sus índices se crean al arrancar: los crea el migrador. Si la app creara una
  // `contratos` vacía, `services/contratosAlDia.ts` la tomaría por extraída y escribiría documentos sueltos.
  { collection: "contratos", strict: false, versionKey: false, autoCreate: false, autoIndex: false },
);

// Los mismos que crea el migrador. El primero es el de los contratos de un vínculo, en orden: lo que
// leen casi todos (y los `$lookup` desde `users_&_projects`).
contratoSchema.index({ userProjectId: 1, posicion: 1 });
contratoSchema.index({ tenantId: 1, userProjectId: 1, posicion: 1 });
contratoSchema.index({ tenantId: 1, tipoContratoId: 1 });
contratoSchema.index({ tenantId: 1, fecha_baja_contrato: 1 });
contratoSchema.index({ solicitudId: 1 }, { partialFilterExpression: { solicitudId: { $type: "objectId" } } });

// Vínculos inactivos (D3, paso 4): las lecturas que enumeran no ven sus contratos (ver `services/vinculosInactivos.ts`).
instalarContratosDeVinculosInactivos(contratoSchema);

export const Contrato = model<IContrato>("Contrato", contratoSchema);
