import mongoose, { Schema, Types } from "mongoose";

/**
 * LA CONFIGURACIÓN DE LA ESCALERA DE CONTRATACIÓN, UNA POR TENANT (29/11/2026).
 *
 * Qué plazo sugerir al renovar o dar de alta un plazo fijo según la antigüedad de la persona (el cálculo es puro y
 * está en `compartido/escaleraContratacion.ts`). Configuración → Contratos → Escalera.
 *
 * Todo nace APAGADO: la escalera (`activo`) y el preaviso largo de Por vencer (`preavisoActivo`) son dos
 * interruptores separados —el usuario quiere poder prender el preaviso sin la escalera—. Sin documento guardado
 * vale lo de fábrica (`CONFIG_ESCALERA_POR_DEFECTO`), o sea apagado.
 *
 * Los tipos «a prueba» e «indeterminado» se eligen POR ID del catálogo `contratos`: no se asume que existan por nombre.
 */
export interface IEscaleraContratacion {
  tenantId: Types.ObjectId;
  activo: boolean;
  preavisoActivo: boolean;
  hitosMeses: number[];
  topeMeses: number;
  topeSaltoMeses: number | null;
  medida: "diasTrabajados" | "antiguedadDesdePrimeraAlta";
  tipoAPruebaId: Types.ObjectId | null;
  tipoIndeterminadoId: Types.ObjectId | null;
  /** Los tipos a los que aplica, tildados (revisión del 29/11/2026). De fábrica, ninguno. */
  tiposIncluidosIds: Types.ObjectId[];
  /** El vencimiento sugerido se corre a fin de mes (prendido de fábrica). */
  terminarAFinDeMes: boolean;
  /** Meses del período de prueba del tipo «a prueba» (6 de fábrica). */
  mesesDePrueba: number;
  /** «Pruebas por vencer» (29/11/2026): prendido, aviso y urgencia en días. Apagado de fábrica e independiente de `activo`. */
  pruebasActivo: boolean;
  avisoPruebaDias: number;
  urgentePruebaDias: number;
  actualizadoPor?: Types.ObjectId;
}

const escaleraContratacionSchema = new Schema<IEscaleraContratacion>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, unique: true },
    activo: { type: Boolean, default: false },
    preavisoActivo: { type: Boolean, default: false },
    hitosMeses: { type: [Number], default: [1, 4, 7, 12, 18, 24] },
    topeMeses: { type: Number, default: 6 },
    topeSaltoMeses: { type: Number, default: null },
    medida: { type: String, enum: ["diasTrabajados", "antiguedadDesdePrimeraAlta"], default: "diasTrabajados" },
    tipoAPruebaId: { type: Schema.Types.ObjectId, ref: "TipoContrato", default: null },
    tipoIndeterminadoId: { type: Schema.Types.ObjectId, ref: "TipoContrato", default: null },
    tiposIncluidosIds: { type: [Schema.Types.ObjectId], ref: "TipoContrato", default: [] },
    terminarAFinDeMes: { type: Boolean, default: true },
    mesesDePrueba: { type: Number, default: 6 },
    pruebasActivo: { type: Boolean, default: false },
    avisoPruebaDias: { type: Number, default: 45 },
    urgentePruebaDias: { type: Number, default: 15 },
    actualizadoPor: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, collection: "config_escalera_contratacion" },
);

export const EscaleraContratacion = mongoose.model<IEscaleraContratacion>("EscaleraContratacion", escaleraContratacionSchema);
