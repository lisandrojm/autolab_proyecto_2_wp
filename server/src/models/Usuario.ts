import { Schema, model, Types, type HydratedDocument, type Model } from "mongoose";
import bcrypt from "bcryptjs";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * USUARIO: CÓMO ENTRA ALGUIEN A LA PLATAFORMA (D8)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * La cuenta: email, contraseña, roles y estado de acceso. Se crea cuando una persona necesita
 * entrar; tener una ficha en el padrón ya no habilita el ingreso por sí solo.
 *
 * - `personaId` apunta a `personas`. Es obligatorio para colaboradores; pueden no tenerlo las cuentas
 *   de clientes, de sistema y las que se conservan deshabilitadas sólo por su historial.
 * - Una cuenta de colaborador usa el mismo `_id` que su persona. Así las referencias viejas, que
 *   guardaban un solo ID para las dos cosas, siguen valiendo en las dos colecciones.
 * - `activo` es el estado de ACCESO. Apagarlo corta también las sesiones abiertas (ver
 *   `middleware/auth.ts`). El estado operativo de la persona es `Persona.activo`.
 */
export interface IUsuario {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  personaId: Types.ObjectId | null;
  email: string;
  password: string;
  roles: Types.ObjectId[];
  isSystem: boolean;
  activo: boolean;
  /** Sólo en cuentas sin persona: las demás muestran el nombre de su persona. */
  firstName?: string;
  lastName?: string;
  lastLoginAt?: Date;
  /** Acceso a clientes de antes de D2, congelado: el acceso está en `usuarios_clientes`. Se retira con un `$unset`. */
  clientIds: Types.ObjectId[];
  /** Si la persona eligió su contraseña al registrarse con un link: no es «primer ingreso con el DNI». */
  registro?: { linkId?: Types.ObjectId; registradoAt?: Date };
  isProjectResponsible?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IUsuarioMetodos {
  comparePassword(candidata: string): Promise<boolean>;
}

type UsuarioModel = Model<IUsuario, object, IUsuarioMetodos>;

const usuarioSchema = new Schema<IUsuario, UsuarioModel, IUsuarioMetodos>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    personaId: { type: Schema.Types.ObjectId, ref: "Persona", default: null },
    email: { type: String, required: true, lowercase: true, trim: true },
    password: { type: String, required: true, minlength: 6 },
    roles: { type: [Schema.Types.ObjectId], ref: "Role", default: [] },
    isSystem: { type: Boolean, default: false },
    activo: { type: Boolean, default: true },
    firstName: { type: String, trim: true },
    lastName: { type: String, trim: true },
    lastLoginAt: { type: Date },
    clientIds: { type: [Schema.Types.ObjectId], ref: "Client", default: [] },
    registro: { linkId: { type: Schema.Types.ObjectId, ref: "RegistroLink" }, registradoAt: { type: Date } },
    isProjectResponsible: { type: Boolean },
  },
  { timestamps: true, collection: "usuarios" },
);

usuarioSchema.index({ tenantId: 1, email: 1 }, { unique: true });
usuarioSchema.index({ tenantId: 1, personaId: 1 }, { unique: true, partialFilterExpression: { personaId: { $type: "objectId" } } });

// Las cuentas migradas traen el hash de `users`: sólo se cifra lo que se cambia por acá.
usuarioSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();
  try {
    this.password = await bcrypt.hash(this.password, await bcrypt.genSalt(12));
    next();
  } catch (error) {
    next(error as Error);
  }
});

usuarioSchema.methods.comparePassword = function (this: HydratedDocument<IUsuario>, candidata: string) {
  return bcrypt.compare(candidata, this.password);
};

export const Usuario = model<IUsuario, UsuarioModel>("Usuario", usuarioSchema);
