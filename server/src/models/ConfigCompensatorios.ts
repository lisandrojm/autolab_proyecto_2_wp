import mongoose, { Schema, Document, Model, Types } from "mongoose";

/**
 * BANCO DE COMPENSATORIOS (15/12/2026): los parámetros de cada tenant (uno por tenant, como `VacationConfig`).
 * Los defaults son los del CCT 634/11: vence el 31/03 del año siguiente, 7 días de aviso, bloques de hasta 7 días.
 */
export interface IConfigCompensatorios extends Document {
  tenantId: Types.ObjectId;
  vencimiento: { dia: number; mes: number };
  avisoMinimoDias: number;
  maximoContinuoDias: number;
  generaPorFranco: boolean;
  diasPorFeriado: number;
  diasPorFranco: number;
  /** Los tipos de Configuración › Feriados que generan compensatorio al trabajarlos. */
  tiposDeFeriadoQueGeneran: string[];
  /** Umbrales de aviso de vencimiento, en días (60 y 30). */
  alertasVencimientoDias: number[];
  /** El colaborador puede cancelar su solicitud aprobada hasta N días antes del primer día (0 = hasta el día anterior). */
  cancelacionHastaDiasAntes: number;
  /** La solicitud aprobada lleva un documento para firmar (18/12/2026), con la plantilla «compensatorio» o la de `pdfId`. */
  requiereFirma: boolean;
  pdfId?: string | null;
  /** Al aprobar, el documento va solo al Outbox de Dropbox Sign (Configuración › Compensatorios › Estados de firma). */
  firmaPorDropboxSign?: boolean;
  secuenciaSolicitudes: number;
  /** El último mes («AAAA-MM») en que se mandó el resumen mensual al admin. */
  ultimoResumenMensual?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface IConfigCompensatoriosModel extends Model<IConfigCompensatorios> {
  getOrCreateDefault(tenantId: Types.ObjectId | string): Promise<IConfigCompensatorios>;
  siguienteNumero(tenantId: Types.ObjectId | string): Promise<number>;
}

export const TIPOS_DE_FERIADO_QUE_GENERAN_POR_DEFECTO = ["Nacional", "Feriado Puente", "No laborable", "Convencional"];

const configSchema = new Schema<IConfigCompensatorios, IConfigCompensatoriosModel>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, unique: true },
    vencimiento: {
      dia: { type: Number, default: 31, min: 1, max: 31 },
      mes: { type: Number, default: 3, min: 1, max: 12 },
    },
    avisoMinimoDias: { type: Number, default: 7, min: 0 },
    maximoContinuoDias: { type: Number, default: 7, min: 1 },
    generaPorFranco: { type: Boolean, default: true },
    diasPorFeriado: { type: Number, default: 1, min: 0 },
    diasPorFranco: { type: Number, default: 1, min: 0 },
    tiposDeFeriadoQueGeneran: { type: [String], default: () => [...TIPOS_DE_FERIADO_QUE_GENERAN_POR_DEFECTO] },
    alertasVencimientoDias: { type: [Number], default: () => [60, 30] },
    cancelacionHastaDiasAntes: { type: Number, default: 1, min: 0 },
    requiereFirma: { type: Boolean, default: true },
    pdfId: { type: String, default: null },
    firmaPorDropboxSign: { type: Boolean, default: false },
    secuenciaSolicitudes: { type: Number, default: 0, min: 0 },
    ultimoResumenMensual: { type: String, default: null },
  },
  { timestamps: true, collection: "compensatorios_config" },
);

configSchema.statics.getOrCreateDefault = async function (tenantId: Types.ObjectId | string) {
  const tid = new Types.ObjectId(String(tenantId));
  return this.findOneAndUpdate({ tenantId: tid }, { $setOnInsert: { tenantId: tid } }, { new: true, upsert: true, setDefaultsOnInsert: true });
};

configSchema.statics.siguienteNumero = async function (tenantId: Types.ObjectId | string): Promise<number> {
  const tid = new Types.ObjectId(String(tenantId));
  const c = await this.findOneAndUpdate({ tenantId: tid }, { $inc: { secuenciaSolicitudes: 1 } }, { new: true, upsert: true, setDefaultsOnInsert: true });
  return c.secuenciaSolicitudes;
};

export const ConfigCompensatorios = mongoose.model<IConfigCompensatorios, IConfigCompensatoriosModel>("ConfigCompensatorios", configSchema);
