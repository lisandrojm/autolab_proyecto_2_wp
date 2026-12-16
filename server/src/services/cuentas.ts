import { Types, type ClientSession, type FilterQuery, type UpdateQuery } from "mongoose";
import bcrypt from "bcryptjs";
import { Usuario, type IUsuario } from "../models/Usuario.js";
import { clientesDeCuenta } from "./accesoClientes.js";
import { Persona } from "../models/Persona.js";
import { Role } from "../models/Role.js";
import { correoDeRelleno } from "../compartido/identidadDeFicha.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * CUENTAS Y SESIONES (D8)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * El ingreso, el estado de las sesiones y los cambios de acceso pasan por acá.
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

/**
 * ¿El correo ya es de una cuenta o de una persona del tenant? Las altas y las ediciones lo comprueban
 * en las dos colecciones; `excepto` es la persona o cuenta que se está editando.
 */
export async function correoRegistrado(emailCrudo: unknown, tenantId?: Types.ObjectId, excepto?: unknown) {
  const email = normalizarEmail(emailCrudo);
  const alcance = { ...(tenantId ? { tenantId } : {}), ...(excepto && Types.ObjectId.isValid(String(excepto)) ? { _id: { $ne: new Types.ObjectId(String(excepto)) } } : {}) };
  const [cuenta, persona] = await Promise.all([
    Usuario.exists({ ...alcance, email }),
    Persona.exists({ ...alcance, emailContacto: email }),
  ]);
  return Boolean(cuenta || persona);
}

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

/** Actualiza cuentas y elimina las sesiones en caché para reflejar el cambio de acceso. */
export async function actualizarCuentas(filtro: FilterQuery<IUsuario>, cambio: UpdateQuery<IUsuario>, opciones: { session?: ClientSession } = {}) {
  const resultado = await Usuario.updateMany(filtro, cambio, opciones);
  olvidarSesiones();
  return resultado;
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

type DatosDeAlta = {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  email: string;
  password: string;
  roles?: Types.ObjectId[];
  metadata?: { registro?: IUsuario["registro"] };
};

/** Crea la cuenta de una persona existente. Recibe la contraseña en texto plano. */
export async function crearCuentaDesdeFicha(ficha: DatosDeAlta, opciones: { session?: ClientSession } = {}) {
  const { _id, tenantId, password, roles, metadata } = ficha;
  if (!await Persona.exists({ _id, tenantId }).session(opciones.session ?? null)) {
    throw new ErrorDeCuenta("ficha_inexistente", 404, "La persona no existe.");
  }
  const email = normalizarEmail(ficha.email);
  if (!email || correoDeRelleno(email)) throw new ErrorDeCuenta("correo_requerido", 422, "Hace falta un correo para ingresar.");

  const cuenta = new Usuario({ _id, tenantId, personaId: _id, email, password, roles, registro: metadata?.registro, activo: true });
  await cuenta.save(opciones);
  if (!opciones.session) olvidarSesiones([cuenta._id]);
  return cuenta;
}

/** Habilita el acceso manualmente. Una cuenta deshabilitada conserva su identidad y su contraseña. */
export async function habilitarAcceso(p: { tenantId: Types.ObjectId; fichaId: string; email?: string; password?: string }) {
  const persona = await personaParaAcceso(p.tenantId, p.fichaId);
  return habilitarAccesoDePersona(persona, p, { rehabilitar: true });
}

function personaParaAcceso(tenantId: Types.ObjectId, fichaId: string) {
  if (!Types.ObjectId.isValid(fichaId)) throw new ErrorDeCuenta("ficha_inexistente", 404, "La persona no existe.");
  return Persona.findOne({ tenantId, _id: fichaId })
    .select("tenantId emailContacto perfil.documento documento").lean().orFail(() => new ErrorDeCuenta("ficha_inexistente", 404, "La persona no existe."));
}

async function habilitarAccesoDePersona(
  persona: Awaited<ReturnType<typeof personaParaAcceso>>,
  datos: { email?: string; password?: string },
  { rehabilitar }: { rehabilitar: boolean },
) {
  const { _id: personaId, tenantId } = persona;
  // La búsqueda por personaId cubre cuentas migradas que conservan el ID original de su autoría.
  const cuenta = await Usuario.findOne({ tenantId, $or: [{ personaId }, { _id: personaId }] }).select("personaId activo").lean();
  if (cuenta) {
    if (String(cuenta.personaId) !== String(personaId) || (!cuenta.activo && !rehabilitar)) {
      throw new ErrorDeCuenta("acceso_cortado", 409, "La cuenta tiene el acceso cortado.");
    }
    if (cuenta.activo) throw new ErrorDeCuenta("ya_tiene_cuenta", 409, "La persona ya tiene una cuenta habilitada.");
    const cambio: { activo: boolean; password?: string } = { activo: true };
    if (datos.password) cambio.password = await cifrar(datos.password);
    await Usuario.updateOne({ _id: cuenta._id, tenantId, personaId, activo: false }, { $set: cambio });
    olvidarSesiones([cuenta._id]);
    return { creada: false, usuarioId: String(cuenta._id) };
  }

  const email = normalizarEmail(datos.email ?? persona.emailContacto);
  if (!email || correoDeRelleno(email)) throw new ErrorDeCuenta("correo_requerido", 422, "Hace falta un correo para ingresar.");
  const password = datos.password ?? String(persona.perfil?.documento || persona.documento?.numero || "").trim();
  if (password.length < 6) throw new ErrorDeCuenta("password_requerida", 422, "Hace falta una contraseña de al menos 6 caracteres para habilitar el acceso.");

  if (await Persona.exists({ tenantId, _id: { $ne: personaId }, emailContacto: email })) {
    throw new ErrorDeCuenta("correo_en_uso", 409, "Ese correo ya lo usa otra persona.");
  }
  const porDefecto = await Role.findOne({ tenantId, isDefault: true }).select("_id").lean();
  const roles = porDefecto ? [porDefecto._id] : [];
  try {
    await crearCuentaDesdeFicha({ _id: personaId, tenantId, email, password, roles });
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    // Otra alta pudo crear la cuenta o reservar el correo en el mismo tenant entre estas consultas.
    const concurrente = await Usuario.findOne({ tenantId, personaId }).select("activo").lean();
    if (concurrente?.activo) throw new ErrorDeCuenta("ya_tiene_cuenta", 409, "La persona ya tiene una cuenta habilitada.");
    if (concurrente) throw new ErrorDeCuenta("acceso_cortado", 409, "La cuenta tiene el acceso cortado.");
    throw new ErrorDeCuenta("correo_en_uso", 409, "Ese correo ya lo usa otra cuenta.");
  }
  return { creada: true, usuarioId: String(personaId) };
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
  // De a pocos a la vez: una campaña invita a cientos de personas.
  const CONCURRENCIA = 8;
  for (let i = 0; i < ids.length; i += CONCURRENCIA) {
    await Promise.all(ids.slice(i, i + CONCURRENCIA).map(async (fichaId) => {
      try {
        const persona = await personaParaAcceso(tenantId, fichaId);
        await habilitarAccesoDePersona(persona, {}, { rehabilitar: false });
        resumen.habilitadas++;
      } catch (error) {
        if (!(error instanceof ErrorDeCuenta)) throw error;
        if (error.codigo === "ya_tiene_cuenta") { resumen.yaTenian++; return; }
        if (error.codigo === "acceso_cortado") { resumen.accesoCortado++; return; }
        resumen.sinAcceso[error.codigo] = (resumen.sinAcceso[error.codigo] ?? 0) + 1;
        resumen.sinAccesoIds.push(fichaId);
      }
    }));
  }
  return resumen;
}

/**
 * Nombre y correo de quien actuó con una cuenta (aprobó, envió, cargó). La autoría es de la cuenta: el
 * nombre sale de su persona, o el propio si la cuenta no tiene persona vinculada.
 */
export async function datosDeCuentas(ids: unknown[], tenantId?: Types.ObjectId | string): Promise<Map<string, { _id: Types.ObjectId; firstName?: string; lastName?: string; email?: string }>> {
  const oids = [...new Set(ids.map(String))].filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
  const resultado = new Map<string, { _id: Types.ObjectId; firstName?: string; lastName?: string; email?: string }>();
  if (!oids.length) return resultado;
  const cuentas = await Usuario.find({ _id: { $in: oids }, ...(tenantId ? { tenantId } : {}) }).select("tenantId email personaId firstName lastName").lean();
  const personas = new Map((await Persona.find({ _id: { $in: cuentas.map((c) => c.personaId).filter(Boolean) } }).select("tenantId nombre apellido").lean()).map((p) => [String(p._id), p]));
  for (const c of cuentas) {
    const persona = c.personaId ? personas.get(String(c.personaId)) : undefined;
    const p = persona && String(persona.tenantId) === String(c.tenantId) ? persona : undefined;
    resultado.set(String(c._id), { _id: c._id as Types.ObjectId, firstName: p ? p.nombre || undefined : c.firstName, lastName: p ? p.apellido || undefined : c.lastName, email: c.email });
  }
  return resultado;
}
