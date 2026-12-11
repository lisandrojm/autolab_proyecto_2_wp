import { Types, type FilterQuery, type UpdateQuery } from "mongoose";
import bcrypt from "bcryptjs";
import { Usuario, type IUsuario } from "../models/Usuario.js";
import { clientesDeCuenta } from "./accesoClientes.js";
import { Persona } from "../models/Persona.js";
import { User } from "../models/User.js";
import { Role } from "../models/Role.js";
import { cuitEsValido } from "../compartido/cuit.js";
import { correoDeRelleno, cuentaDesdeFicha, declaraSinCuit, documentoDeFicha, documentoIdentifica, personaDesdeFicha } from "../compartido/identidadDeFicha.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * CUENTAS: EL ÚNICO LUGAR QUE LEE Y ESCRIBE `usuarios` (D8)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * El ingreso, el estado de las sesiones y los cambios de acceso pasan por acá.
 *
 * TRANSICIÓN. El resto de la aplicación todavía lee roles, correo y contraseña de `users`. Hasta que
 * cambien esos lectores, cada escritura de cuenta se aplica en las dos colecciones con el mismo
 * cambio (los campos se llaman igual en ambas). El estado de acceso es la excepción: vive sólo en
 * `usuarios.activo`, porque `users.metadata.activo` es también el estado operativo de la persona.
 */

export class ErrorDeCuenta extends Error {
  codigo: string;
  status: number;
  constructor(codigo: string, status: number, mensaje: string) {
    super(mensaje);
    this.codigo = codigo;
    this.status = status;
  }
}

export const normalizarEmail = (email: unknown) => String(email ?? "").trim().toLowerCase();

/* ─── Lectura ─────────────────────────────────────────────────────────── */

/** Las cuentas habilitadas con ese correo, en todos los tenants, con roles y tenant cargados. */
export function cuentasHabilitadasPorEmail(email: unknown) {
  return Usuario.find({ email: normalizarEmail(email), activo: true }).populate("roles", "name permissions").populate("tenantId", "_id name slug");
}

/** El nombre que se muestra para una cuenta: el de su persona, o el propio si no tiene. */
export async function nombreDeCuenta(cuenta: Pick<IUsuario, "personaId" | "firstName" | "lastName">): Promise<{ firstName?: string; lastName?: string }> {
  if (cuenta.personaId) {
    const persona = await Persona.findById(cuenta.personaId).select("nombre apellido").lean();
    if (persona) return { firstName: persona.nombre || undefined, lastName: persona.apellido || undefined };
  }
  return { firstName: cuenta.firstName, lastName: cuenta.lastName };
}

/**
 * ¿Es el primer ingreso de este correo? Lo es si ninguna de sus cuentas entró nunca ni eligió su
 * contraseña al registrarse con un link: para esas el aviso «tu contraseña es tu DNI» sería falso.
 */
export async function esPrimerIngreso(email: unknown): Promise<{ exists: boolean; isFirstLogin: boolean }> {
  const cuentas = await Usuario.find({ email: normalizarEmail(email), activo: true }).select("lastLoginAt registro").lean();
  if (!cuentas.length) return { exists: false, isFirstLogin: false };
  return { exists: true, isFirstLogin: cuentas.every((c) => !c.lastLoginAt && !c.registro?.linkId && !c.registro?.registradoAt) };
}

/* ─── Sesiones ────────────────────────────────────────────────────────── */

export type Sesion = { activo: boolean; tenantId: string; email: string; roles: string[]; clientIds: string[] };

/*
  El token identifica la cuenta; su estado, roles y clientes se leen de la base. Así una baja o un
  cambio de roles alcanza a las sesiones ya abiertas. La caché es por proceso y dura poco: con varias
  instancias, un cambio tarda como mucho ese tiempo en llegar a todas. Las escrituras de este módulo
  la limpian en el proceso que las hace.
*/
const DURACION_CACHE_MS = 30_000;
const cache = new Map<string, { sesion: Sesion | null; vence: number }>();

export async function sesionDeCuenta(usuarioId: string): Promise<Sesion | null> {
  if (!Types.ObjectId.isValid(usuarioId)) return null;
  const guardada = cache.get(usuarioId);
  if (guardada && guardada.vence > Date.now()) return guardada.sesion;
  const cuenta = await Usuario.findById(usuarioId).select("tenantId email activo roles").populate("roles", "name").lean();
  // Sus clientes, de `usuarios_clientes` (D2).
  const clientes = cuenta ? await clientesDeCuenta(cuenta.tenantId, cuenta._id) : [];
  const sesion: Sesion | null = cuenta
    ? {
        activo: cuenta.activo === true,
        tenantId: String(cuenta.tenantId),
        email: cuenta.email,
        roles: (cuenta.roles as unknown as { name?: string }[]).map((r) => r?.name).filter((n): n is string => !!n),
        clientIds: clientes.map(String),
      }
    : null;
  cache.set(usuarioId, { sesion, vence: Date.now() + DURACION_CACHE_MS });
  return sesion;
}

export function olvidarSesiones(ids?: (string | Types.ObjectId)[]) {
  if (!ids) cache.clear();
  else for (const id of ids) cache.delete(String(id));
}

/* ─── Escritura ───────────────────────────────────────────────────────── */

/** Los campos de cuenta que todavía se escriben también en `users` (mismo nombre en las dos). */
const CAMPOS_ESPEJADOS = new Set(["roles", "password", "email", "lastLoginAt", "isProjectResponsible"]);

function camposDelCambio(cambio: UpdateQuery<unknown>): string[] {
  return Object.entries(cambio).flatMap(([operador, valor]) =>
    operador.startsWith("$") && valor && typeof valor === "object" ? Object.keys(valor) : [operador]);
}

/**
 * Aplica el mismo cambio de cuenta en `users` y en `usuarios`. Para roles, contraseña (ya cifrada),
 * correo, último ingreso y la marca de responsable de proyecto. El filtro tiene que usar campos que
 * existan en las dos (`_id`, `tenantId`, `roles`, `email`). Los clientes están en `usuarios_clientes` (D2).
 */
export async function actualizarCuentas(filtro: FilterQuery<IUsuario>, cambio: UpdateQuery<IUsuario>, opciones: { session?: any } = {}) {
  const ajenos = camposDelCambio(cambio).filter((campo) => !CAMPOS_ESPEJADOS.has(campo.split(".")[0]));
  if (ajenos.length) throw new Error(`actualizarCuentas no espeja: ${ajenos.join(", ")}`);
  const legado = await User.updateMany(filtro as any, cambio as any, opciones);
  const cuentas = await Usuario.updateMany(filtro, cambio, opciones);
  olvidarSesiones();
  return { legado: legado.modifiedCount, cuentas: cuentas.modifiedCount };
}

export async function cifrar(plano: string) {
  return bcrypt.hash(plano, await bcrypt.genSalt(12));
}

export async function cambiarPassword(usuarioId: string | Types.ObjectId, tenantId: Types.ObjectId, plano: string) {
  return actualizarCuentas({ _id: usuarioId, tenantId }, { $set: { password: await cifrar(plano) } });
}

export async function registrarIngreso(usuarioId: string | Types.ObjectId) {
  return actualizarCuentas({ _id: usuarioId }, { $set: { lastLoginAt: new Date() } });
}

/** Prende o apaga el acceso. Apagarlo corta las sesiones abiertas de esa cuenta. */
export async function cambiarAcceso(usuarioId: string | Types.ObjectId, tenantId: Types.ObjectId, activo: boolean) {
  const r = await Usuario.updateOne({ _id: usuarioId, tenantId }, { $set: { activo } });
  olvidarSesiones([usuarioId]);
  return r.matchedCount > 0;
}

/**
 * Crea la cuenta de una persona que necesita entrar (D8: tener ficha ya no habilita el ingreso).
 *
 * La cuenta usa el mismo `_id` que la persona. Si la persona todavía no está en `personas`, se arma
 * desde su ficha de `users` con la misma regla que el migrador; hace falta una identidad válida y
 * libre: el CUIT o, si declara no tenerlo, el tipo y número de documento.
 * Sin contraseña nueva conserva la de la ficha (la inicial es el DNI). Sin roles toma los de la ficha
 * o, si no tiene, el rol por defecto del tenant. Si la cuenta ya existía deshabilitada, la vuelve a
 * habilitar.
 */
export async function habilitarAcceso(p: { tenantId: Types.ObjectId; fichaId: string; email?: string; password?: string }) {
  if (!Types.ObjectId.isValid(p.fichaId)) throw new ErrorDeCuenta("ficha_inexistente", 404, "La persona no existe.");
  const fichaId = new Types.ObjectId(p.fichaId);
  const ficha: any = await User.findOne({ _id: fichaId, tenantId: p.tenantId }).lean();
  if (!ficha) throw new ErrorDeCuenta("ficha_inexistente", 404, "La persona no existe.");
  if (ficha.migracionIdentidad || ficha.metadata?.isSolicitud) throw new ErrorDeCuenta("no_es_persona", 409, "Ese registro no es una persona del padrón.");

  const existente = await Usuario.findOne({ _id: fichaId, tenantId: p.tenantId });
  if (existente?.activo) throw new ErrorDeCuenta("ya_tiene_cuenta", 409, "La persona ya tiene una cuenta habilitada.");
  if (existente) {
    if (p.password) await cambiarPassword(fichaId, p.tenantId, p.password);
    await cambiarAcceso(fichaId, p.tenantId, true);
    return { creada: false, usuarioId: String(fichaId) };
  }

  const personaId = await asegurarPersonaDesdeFicha(ficha);

  const email = normalizarEmail(p.email ?? ficha.email);
  if (!email || correoDeRelleno(email)) throw new ErrorDeCuenta("correo_requerido", 422, "Hace falta un correo para ingresar.");
  const [cuentaConCorreo, fichaConCorreo] = await Promise.all([
    Usuario.exists({ tenantId: p.tenantId, email }),
    User.exists({ tenantId: p.tenantId, email, _id: { $ne: fichaId } }),
  ]);
  if (cuentaConCorreo || fichaConCorreo) throw new ErrorDeCuenta("correo_en_uso", 409, "Ese correo ya lo usa otra cuenta.");

  let roles: Types.ObjectId[] = Array.isArray(ficha.roles) ? ficha.roles : [];
  if (!roles.length) {
    const porDefecto = await Role.findOne({ tenantId: p.tenantId, isDefault: true }).select("_id").lean();
    if (porDefecto) roles = [porDefecto._id as Types.ObjectId];
  }
  const password = p.password ? await cifrar(p.password) : ficha.password;
  const ahora = new Date();
  // Se inserta sin pasar por el hook: la contraseña ya va cifrada.
  await Usuario.collection.insertOne({
    // Sin `clientIds`: el acceso a clientes está en `usuarios_clientes` (D2).
    _id: fichaId, tenantId: p.tenantId, personaId, email, password, roles, isSystem: false, activo: true,
    createdAt: ahora, updatedAt: ahora,
  } as any);
  if (email !== ficha.email || password !== ficha.password) await User.updateOne({ _id: fichaId }, { $set: { email, password } });
  olvidarSesiones([fichaId]);
  return { creada: true, usuarioId: String(fichaId) };
}

/**
 * La persona de una ficha de `users`. Si todavía no está en `personas`, la crea con la misma regla que
 * el migrador (`compartido/identidadDeFicha.ts`). Hace falta un CUIT válido que no sea de otra persona
 * o, si la persona declara no tener CUIT, un tipo y número de documento que no sean de otra.
 */
export async function asegurarPersonaDesdeFicha(ficha: any): Promise<Types.ObjectId> {
  const existente = await Persona.findOne({ tenantId: ficha.tenantId, $or: [{ _id: ficha._id }, { origenIds: ficha._id }] }).select("_id").lean();
  if (existente) return existente._id as Types.ObjectId;
  const doc = personaDesdeFicha(ficha);
  if (declaraSinCuit(ficha)) {
    if (cuitEsValido(ficha.metadata?.cuit)) throw new ErrorDeCuenta("sin_cuit_con_cuit", 409, "La persona declara no tener CUIT pero tiene uno válido cargado: hay que revisarla.");
    const d = documentoDeFicha(ficha);
    if (!documentoIdentifica(d)) throw new ErrorDeCuenta("documento_requerido", 422, "Sin CUIT, la persona necesita el tipo y el número de documento.");
    if (await Persona.exists({ tenantId: ficha.tenantId, sinCuit: true, "documento.tipoId": d.tipoId, "documento.numero": d.numero })) throw new ErrorDeCuenta("documento_de_otra_persona", 409, "Ese documento ya es de otra persona del padrón.");
  } else {
    if (!cuitEsValido(doc.cuit ?? "")) throw new ErrorDeCuenta("cuit_invalido", 422, "La persona necesita un CUIT válido para tener cuenta.");
    if (await Persona.exists({ tenantId: ficha.tenantId, cuit: doc.cuit })) throw new ErrorDeCuenta("cuit_de_otra_persona", 409, "Ese CUIT ya es de otra persona del padrón.");
  }
  await Persona.collection.insertOne(doc as any);
  return ficha._id as Types.ObjectId;
}

/**
 * Crea en `usuarios` la cuenta de una ficha recién guardada en `users`. Es para los altas que dan
 * ingreso (registro por link, alta de un cliente o del administrador de un tenant) mientras esos
 * altas sigan escribiendo la ficha.
 *
 * Con `conPersona` la cuenta queda vinculada a su persona, que se crea desde la misma ficha si falta.
 * Si la persona no se puede crear (CUIT inválido o de otra persona), la cuenta queda sin persona y se
 * avisa por consola: el migrador la lista para conciliar. Con `sincronizar` (sólo la semilla de
 * desarrollo) pisa los datos de acceso de una cuenta que ya existía.
 */
export async function crearCuentaDesdeFicha(fichaId: unknown, opciones: { conPersona: boolean; sincronizar?: boolean }) {
  const ficha: any = await User.findById(fichaId).lean();
  if (!ficha) throw new ErrorDeCuenta("ficha_inexistente", 404, "La persona no existe.");
  let personaId: Types.ObjectId | null = null;
  if (opciones.conPersona) {
    try {
      personaId = await asegurarPersonaDesdeFicha(ficha);
    } catch (error) {
      if (!(error instanceof ErrorDeCuenta)) throw error;
      console.warn(`[Cuentas] ${String(ficha._id)}: la cuenta queda sin persona (${error.codigo}).`);
    }
  }
  const { _id, createdAt, ...cuenta } = cuentaDesdeFicha(ficha, personaId) as Record<string, any>;
  const ahora = new Date();
  await Usuario.collection.updateOne(
    { _id },
    opciones.sincronizar
      ? { $set: { ...cuenta, updatedAt: ahora }, $setOnInsert: { createdAt: createdAt ?? ahora } }
      : { $setOnInsert: { ...cuenta, createdAt: createdAt ?? ahora } },
    { upsert: true },
  );
  olvidarSesiones([_id]);
}

export type ResumenAccesos = { habilitadas: number; yaTenian: number; accesoCortado: number; sinAcceso: Record<string, number>; sinAccesoIds: string[] };

/**
 * HABILITAR EL ACCESO DE QUIENES SE INVITA A HACER ALGO EN LA APP (decisión del 10/12/2026).
 *
 * Una persona sin cuenta no puede responder una invitación que se contesta desde la app, como la de
 * una campaña de vacaciones. Al invitarla se le crea la cuenta con la contraseña de su ficha (la
 * inicial es el DNI), igual que si se la habilitara desde el panel.
 *
 * No vuelve a habilitar una cuenta cuyo acceso se cortó a propósito: la cuenta como `accesoCortado`.
 * Quien no puede tener cuenta (sin correo, sin identidad válida) queda en `sinAcceso` con el motivo, para
 * que se vea a quién no le va a llegar la invitación.
 */
export async function habilitarAccesoPorInvitacion(tenantId: Types.ObjectId, personaIds: (string | Types.ObjectId)[]): Promise<ResumenAccesos> {
  const resumen: ResumenAccesos = { habilitadas: 0, yaTenian: 0, accesoCortado: 0, sinAcceso: {}, sinAccesoIds: [] };
  const ids = [...new Set(personaIds.map(String))].filter((id) => Types.ObjectId.isValid(id));
  if (!ids.length) return resumen;
  const existentes = new Map((await Usuario.find({ tenantId, _id: { $in: ids } }).select("activo").lean()).map((c) => [String(c._id), c.activo === true]));
  const faltan: string[] = [];
  for (const id of ids) {
    if (!existentes.has(id)) faltan.push(id);
    else if (existentes.get(id)) resumen.yaTenian++;
    else resumen.accesoCortado++;
  }
  // De a pocos a la vez: una campaña invita a cientos de personas.
  const CONCURRENCIA = 8;
  for (let i = 0; i < faltan.length; i += CONCURRENCIA) {
    await Promise.all(faltan.slice(i, i + CONCURRENCIA).map(async (fichaId) => {
      try {
        await habilitarAcceso({ tenantId, fichaId });
        resumen.habilitadas++;
      } catch (error) {
        if (!(error instanceof ErrorDeCuenta)) throw error;
        // Otra invitación simultánea ya la creó: cuenta como que la tenía.
        if (error.codigo === "ya_tiene_cuenta") { resumen.yaTenian++; return; }
        resumen.sinAcceso[error.codigo] = (resumen.sinAcceso[error.codigo] ?? 0) + 1;
        resumen.sinAccesoIds.push(fichaId);
      }
    }));
  }
  return resumen;
}

/**
 * Nombre y correo de quien actuó con una cuenta (aprobó, envió, cargó). La autoría es de la cuenta: el
 * nombre sale de su persona, o el propio si no tiene. Si el ID no es de una cuenta, se lee la ficha
 * de `users` mientras exista.
 */
export async function datosDeCuentas(ids: unknown[]): Promise<Map<string, { _id: Types.ObjectId; firstName?: string; lastName?: string; email?: string }>> {
  const oids = [...new Set(ids.map(String))].filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
  const resultado = new Map<string, { _id: Types.ObjectId; firstName?: string; lastName?: string; email?: string }>();
  if (!oids.length) return resultado;
  const cuentas = await Usuario.find({ _id: { $in: oids } }).select("email personaId firstName lastName").lean();
  const personas = new Map((await Persona.find({ _id: { $in: cuentas.map((c) => c.personaId).filter(Boolean) } }).select("nombre apellido").lean()).map((p) => [String(p._id), p]));
  for (const c of cuentas) {
    const p = c.personaId ? personas.get(String(c.personaId)) : null;
    resultado.set(String(c._id), { _id: c._id as Types.ObjectId, firstName: p ? p.nombre || undefined : c.firstName, lastName: p ? p.apellido || undefined : c.lastName, email: c.email });
  }
  const faltan = oids.filter((id) => !resultado.has(String(id)));
  if (faltan.length) for (const f of await User.find({ _id: { $in: faltan } }).select("firstName lastName email").lean()) resultado.set(String(f._id), f as any);
  return resultado;
}
