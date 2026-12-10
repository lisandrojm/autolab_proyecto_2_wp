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
  /** 11 dígitos, sin guiones. Obligatorio y único por tenant. */
  cuit: string;
  nombre: string;
  apellido: string;
  /** El correo de contacto. No es el de ingreso: ése es de la cuenta. */
  emailContacto?: string | null;
  /** El legajo del sistema anterior (FRAME). */
  legajoFrame?: number | null;
  /** Estado operativo de la persona. El acceso a la plataforma es `Usuario.activo`. */
  activo: boolean;
  perfil: Partial<IUserMetadata> & { telefono2?: string; visa?: unknown };
  /** Las fichas de `users` que dieron origen a esta persona. */
  origenIds: Types.ObjectId[];
  hireDate?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const personaSchema = new Schema<IPersona>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    cuit: { type: String, required: true, validate: { validator: (v: string) => cuitEsValido(v) && /^\d{11}$/.test(v), message: "CUIT inválido" } },
    nombre: { type: String, default: "" },
    apellido: { type: String, default: "" },
    emailContacto: { type: String, default: null },
    legajoFrame: { type: Number, default: null },
    activo: { type: Boolean, default: true },
    // Los mismos datos personales que hoy viven en `User.metadata` (ver `compartido/identidadDeFicha.ts`).
    perfil: { type: Schema.Types.Mixed, default: {} },
    origenIds: { type: [Schema.Types.ObjectId], default: [] },
    hireDate: { type: Date },
  },
  { timestamps: true, collection: "personas" },
);

personaSchema.index({ tenantId: 1, cuit: 1 }, { unique: true });
personaSchema.index({ tenantId: 1, origenIds: 1 }, { unique: true, partialFilterExpression: { origenIds: { $type: "objectId" } } });

export const Persona: Model<IPersona> = model<IPersona>("Persona", personaSchema);
