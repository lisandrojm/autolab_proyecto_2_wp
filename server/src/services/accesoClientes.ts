import { Types, type ClientSession } from "mongoose";
import { UsuarioCliente, type PermisoCliente } from "../models/UsuarioCliente.js";
import { Client } from "../models/Client.js";
import { Usuario } from "../models/Usuario.js";
import { alcanceDeResponsable } from "../utils/visibilidadResponsable.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * ACCESO DE CUENTAS A CLIENTES (D2)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * La única fuente es `usuarios_clientes` (ver `models/UsuarioCliente.ts`). Las listas de antes
 * (`Client.assignedUsers`, `Client.usuarios`, `clientIds` de la ficha y de la cuenta) quedan congeladas
 * hasta retirarlas.
 *
 * Qué permite cada cosa a una cuenta que no administra:
 *  - consultar (listar, abrir): un acceso `ver` o `editar`, o tener a cargo un proyecto del cliente;
 *  - modificar: un acceso `editar`;
 *  - borrar: nada; es de Admin y Superadmin.
 * Una cuenta de cliente entra por cualquiera de sus clientes.
 */

export class ErrorDeAcceso extends Error {}

const valido = (id: unknown) => !!id && Types.ObjectId.isValid(String(id));
const oid = (id: unknown) => new Types.ObjectId(String(id));

/** Los clientes de una cuenta. Con `permiso: "editar"`, sólo los que puede modificar. */
export async function clientesDeCuenta(tenantId: unknown, usuarioId: unknown, opciones: { permiso?: PermisoCliente } = {}): Promise<Types.ObjectId[]> {
  if (!valido(tenantId) || !valido(usuarioId)) return [];
  const filtro: any = { tenantId: oid(tenantId), usuarioId: oid(usuarioId) };
  if (opciones.permiso === "editar") filtro.permiso = "editar";
  return (await UsuarioCliente.find(filtro).select("clientId").sort({ _id: 1 }).lean()).map((a) => a.clientId as Types.ObjectId);
}

/** Los clientes que puede consultar una cuenta que no administra: los suyos y los de los proyectos que tiene a cargo. */
export async function clientesVisibles(tenantId: unknown, usuarioId: unknown): Promise<Types.ObjectId[]> {
  const [propios, { clientes }] = await Promise.all([clientesDeCuenta(tenantId, usuarioId), alcanceDeResponsable(tenantId as any, String(usuarioId))]);
  const todos = new Map<string, Types.ObjectId>();
  for (const id of [...propios, ...clientes]) todos.set(String(id), id);
  return [...todos.values()];
}

/** Las cuentas con acceso a un cliente, con su permiso. */
export async function cuentasDeCliente(tenantId: unknown, clientId: unknown): Promise<{ usuarioId: Types.ObjectId; permiso: PermisoCliente }[]> {
  if (!valido(tenantId) || !valido(clientId)) return [];
  return (await UsuarioCliente.find({ tenantId: oid(tenantId), clientId: oid(clientId) }).select("usuarioId permiso").sort({ _id: 1 }).lean()).map((a) => ({ usuarioId: a.usuarioId as Types.ObjectId, permiso: a.permiso }));
}

/** Da acceso a un cliente, o cambia el permiso si ya lo tenía. La cuenta y el cliente tienen que ser del tenant. */
export async function darAccesoCliente(p: { tenantId: unknown; usuarioId: unknown; clientId: unknown; permiso: PermisoCliente; origen?: string; session?: ClientSession }): Promise<void> {
  if (!valido(p.tenantId) || !valido(p.usuarioId) || !valido(p.clientId)) throw new ErrorDeAcceso("Cuenta o cliente inválidos.");
  const tenantId = oid(p.tenantId);
  const cliente = await Client.exists({ _id: oid(p.clientId), tenantId }).session(p.session ?? null);
  if (!cliente) throw new ErrorDeAcceso("El cliente no existe en este tenant.");
  const cuenta = await Usuario.exists({ _id: oid(p.usuarioId), tenantId }).session(p.session ?? null);
  if (!cuenta) throw new ErrorDeAcceso("La persona no tiene cuenta en este tenant.");
  await UsuarioCliente.updateOne(
    { tenantId, usuarioId: oid(p.usuarioId), clientId: oid(p.clientId) },
    { $set: { permiso: p.permiso }, ...(p.origen ? { $setOnInsert: { origen: p.origen } } : {}) },
    { upsert: true, session: p.session },
  );
}

/** Saca todos los accesos de una cuenta (al borrarla). */
export async function quitarAccesosDeCuenta(tenantId: unknown, usuarioId: unknown, session?: ClientSession): Promise<void> {
  if (!valido(tenantId) || !valido(usuarioId)) return;
  await UsuarioCliente.deleteMany({ tenantId: oid(tenantId), usuarioId: oid(usuarioId) }, { session });
}

/** Saca todos los accesos a un cliente (al borrarlo). */
export async function quitarAccesosDeCliente(tenantId: unknown, clientId: unknown): Promise<void> {
  if (!valido(tenantId) || !valido(clientId)) return;
  await UsuarioCliente.deleteMany({ tenantId: oid(tenantId), clientId: oid(clientId) });
}

/**
 * Pone en `clientIds` de cada ficha los clientes de su cuenta (la cuenta de un colaborador tiene el
 * mismo `_id`), con los campos que se pidan, como cuando se poblaba la lista de la ficha. Sólo objetos
 * planos. Acepta un objeto o una lista y devuelve lo mismo que recibe.
 */
export async function conClientes<T>(fichas: T, select = "name"): Promise<T> {
  const lista = (Array.isArray(fichas) ? fichas : [fichas]).filter((f: any) => f && typeof f === "object" && f._id) as any[];
  if (!lista.length) return fichas;
  const accesos = await UsuarioCliente.find({ usuarioId: { $in: lista.map((f) => oid(f._id)) } }).select("usuarioId clientId").sort({ _id: 1 }).lean();
  const clientes = accesos.length ? new Map((await Client.find({ _id: { $in: accesos.map((a) => a.clientId) } }).select(select).lean()).map((c: any) => [String(c._id), c])) : new Map();
  const porCuenta = new Map<string, any[]>();
  for (const a of accesos) {
    const c = clientes.get(String(a.clientId));
    if (c) porCuenta.set(String(a.usuarioId), [...(porCuenta.get(String(a.usuarioId)) ?? []), c]);
  }
  for (const f of lista) f.clientIds = porCuenta.get(String(f._id)) ?? [];
  return fichas;
}
