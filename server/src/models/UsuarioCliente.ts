import { Schema, model, Types } from "mongoose";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * USUARIOS_CLIENTES: QUÉ CLIENTES ALCANZA UNA CUENTA (D2)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Un documento por cuenta y cliente, dentro del mismo tenant. Reemplaza a las tres listas que se
 * repartían el acceso: `Client.assignedUsers` (lo que filtraba las pantallas de clientes),
 * `Client.usuarios` (el permiso de las cuentas de cliente) y `clientIds` de la cuenta (el ingreso por
 * cliente).
 *
 * - `ver`: lo lista, lo abre y entra por él (cuentas de cliente).
 * - `editar`: además lo modifica. Borrar un cliente queda para Admin y Superadmin.
 *
 * Lo lee y lo escribe `services/accesoClientes.ts`. Lo cargó `herramientas-bd/migrar-accesos-clientes.mts`.
 */
export type PermisoCliente = "ver" | "editar";

export interface IUsuarioCliente {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  usuarioId: Types.ObjectId;
  clientId: Types.ObjectId;
  permiso: PermisoCliente;
  /** Cómo se otorgó: `alta-cliente`, `registro-cliente`, `registro-link`, `migracion`. */
  origen?: string;
  createdAt: Date;
  updatedAt: Date;
}

const usuarioClienteSchema = new Schema<IUsuarioCliente>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    usuarioId: { type: Schema.Types.ObjectId, ref: "Usuario", required: true },
    clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true },
    permiso: { type: String, enum: ["ver", "editar"], required: true },
    origen: { type: String },
  },
  { timestamps: true, collection: "usuarios_clientes" },
);

usuarioClienteSchema.index({ tenantId: 1, usuarioId: 1, clientId: 1 }, { unique: true });
usuarioClienteSchema.index({ tenantId: 1, clientId: 1 });

export const UsuarioCliente = model<IUsuarioCliente>("UsuarioCliente", usuarioClienteSchema);
