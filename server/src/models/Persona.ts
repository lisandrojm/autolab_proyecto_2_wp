import { Schema, model, Types, type Model } from "mongoose";
import { cuitEsValido } from "../compartido/cuit.js";
import type { IUserMetadata } from "./User.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * PERSONA: QUIÉN ES ALGUIEN (D8)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * El padrón del tenant: nombre, CUIT, documento, domicilio, banco. Una persona puede trabajar en
 * proyectos, pedir vacaciones y recibir recibos sin tener cuenta: la cuenta (`Usuario`) existe sólo
 * si necesita entrar a la plataforma, y apunta acá con `personaId`.
 *
 * Lo que es DE la persona (vínculos con proyectos, vacaciones, pedidos, saldos, recibos) apunta a la
 * persona; lo que hizo alguien (aprobó, firmó, cargó) apunta a la cuenta.
 *
 * Las personas migradas conservan el `_id` de su ficha de `users`. Cuando dos fichas eran la misma
 * persona, `origenIds` guarda los dos IDs para que las referencias viejas sigan resolviendo.
 *
 * Mientras dure la transición, `users` sigue siendo lo que lee la mayor parte de la aplicación y
 * esta colección se carga con `herramientas-bd/migrar-personas-usuarios.mts`.
 */
export interface IPersona {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  /** 11 dígitos, sin guiones. Único por tenant. `null` sólo si la persona declara no tener CUIT. */
  cuit: string | null;
  /** Declara no tener CUIT argentino: se la identifica por `documento`. */
  sinCuit?: boolean;
  /** Tipo (catálogo FRAME `tipo-documento`) y número normalizado. Identifica a quien no tiene CUIT. */
  documento?: { tipoId: number; numero: string };
  nombre: string;
  apellido: string;
  /** El correo de contacto. No es el de ingreso: ése es de la cuenta. */
  emailContacto?: string | null;
  /** El legajo del sistema anterior (FRAME). */
  legajoFrame?: number | null;
  /** Estado operativo de la persona. El acceso a la plataforma es `Usuario.activo`. */
  activo: boolean;
  perfil: Partial<IUserMetadata> & {
    telefono2?: string; visa?: unknown; extraVacationDays?: number; carryOverVacationDays?: number; usarDiasEmpresa?: boolean;
    /** En `users` era `metadata.roles_frame` (alias `rolesFrameIds`); en la persona se guarda con su nombre crudo. */
    roles_frame?: Types.ObjectId[]; pais?: string;
  };
  detallePerfil?: IDetallePerfil;
  /** Copias de los perfiles originales, incluidas las versiones de fichas unificadas. */
  historialPerfiles?: Record<string, unknown>[];
  /** Las fichas de `users` que dieron origen a esta persona. */
  origenIds: Types.ObjectId[];
  hireDate?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface IDetallePerfil {
  origenId?: Types.ObjectId;
  position?: string;
  department?: string;
  address?: { street?: string; city?: string; state?: string; country?: string; zip?: string };
  profilePhotoUrl?: string;
  /** Dato histórico de la API de RR.HH. El saldo se calcula en el servicio de vacaciones. */
  vacationPolicy?: { annualDays?: number; carryOverDays?: number };
}

const detallePerfilSchema = new Schema<IDetallePerfil>({
  origenId: Schema.Types.ObjectId,
  position: { type: String, trim: true },
  department: { type: String, trim: true },
  address: {
    street: { type: String, trim: true },
    city: { type: String, trim: true },
    state: { type: String, trim: true },
    country: { type: String, trim: true },
    zip: { type: String, trim: true },
  },
  profilePhotoUrl: { type: String, trim: true },
  vacationPolicy: {
    annualDays: { type: Number, min: 0 },
    carryOverDays: { type: Number, min: 0 },
  },
}, { _id: false });

const personaSchema = new Schema<IPersona>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    cuit: { type: String, default: null },
    sinCuit: { type: Boolean },
    documento: { tipoId: { type: Number }, numero: { type: String } },
    nombre: { type: String, default: "" },
    apellido: { type: String, default: "" },
    emailContacto: { type: String, default: null },
    legajoFrame: { type: Number, default: null },
    activo: { type: Boolean, default: true },
    // Los mismos datos personales que hoy viven en `User.metadata` (ver `compartido/identidadDeFicha.ts`).
    perfil: { type: Schema.Types.Mixed, default: {} },
    detallePerfil: { type: detallePerfilSchema },
    historialPerfiles: { type: [{ type: Schema.Types.Mixed }], default: undefined, select: false },
    origenIds: { type: [Schema.Types.ObjectId], default: [] },
    hireDate: { type: Date },
  },
  { timestamps: true, collection: "personas" },
);

/*
  La identidad: un CUIT válido o, para quien declara no tenerlo, tipo y número de documento. Va como
  validación del documento entero porque depende de dos campos.
*/
personaSchema.pre("validate", function (next) {
  if (this.sinCuit === true) {
    const d = this.documento;
    if (this.cuit != null) return next(new Error("Quien declara no tener CUIT no puede tener uno cargado."));
    if (!d?.tipoId || !d.numero || d.numero.length < 5 || !/^[0-9A-Z]+$/.test(d.numero)) return next(new Error("Sin CUIT, hace falta el tipo y el número de documento."));
    return next();
  }
  if (!this.cuit || !/^\d{11}$/.test(this.cuit) || !cuitEsValido(this.cuit)) return next(new Error("CUIT inválido"));
  next();
});

personaSchema.index({ tenantId: 1, cuit: 1 }, { unique: true, partialFilterExpression: { cuit: { $type: "string" } } });
personaSchema.index({ tenantId: 1, "documento.tipoId": 1, "documento.numero": 1 }, { unique: true, partialFilterExpression: { sinCuit: true } });
personaSchema.index({ tenantId: 1, origenIds: 1 }, { unique: true, partialFilterExpression: { origenIds: { $type: "objectId" } } });

export const Persona: Model<IPersona> = model<IPersona>("Persona", personaSchema);
