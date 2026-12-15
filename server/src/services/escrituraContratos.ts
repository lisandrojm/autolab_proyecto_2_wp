import mongoose, { type ClientSession } from "mongoose";
import UserProject from "../models/UserProject.js";
import { consultasDelServicio, sincronizarContratosDeVinculos } from "./contratosAlDia.js";
import { esLapida } from "../utils/anulacionContrato.js";
import { conClaveNueva } from "../utils/identidadContrato.js";
import { conEstadoCalculado } from "./estadoContratoAlGuardar.js";
import { conInactivos } from "./vinculosInactivos.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * EL SERVICIO DE ESCRITURA DE CONTRATOS (D3, D4)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Todo cambio a un contrato existente pasa por acá. En una sola transacción:
 *  1. carga el vínculo y encuentra el contrato por su `contratoKey` (la posición sólo para quien
 *     todavía no tiene la clave, y si vienen las dos tienen que coincidir);
 *  2. rechaza un contrato anulado: su lápida no se escribe (el modelo también se niega);
 *  3. escribe el contrato en el array de `users_&_projects`, con los ganchos del modelo de siempre: la
 *     clave, el estado al guardar y la auditoría (que ahora se registra en la misma transacción);
 *  4. escribe el documento de la colección `contratos` con la misma transformación que el migrador.
 *     Si esto falla, no queda nada escrito: ni el array, ni la auditoría.
 *
 * Mientras el array exista, es lo que se escribe primero y la colección se arma desde ahí. Cuando ya no
 * lo lea nadie, este servicio pasa a escribir sólo la colección, y quien lo usa no cambia.
 *
 * Con `session`, se suma a la transacción de quien llama; sin ella, abre la suya.
 *
 * Las formas de usarlo:
 *  - `cambiarContrato` / `cambiarContratos`: cambiar campos de contratos que ya existen. Carga el vínculo
 *    adentro de la transacción, así que se puede reintentar.
 *  - `guardarVinculo`: guardar un vínculo que quien llama ya cargó y cambió, cuando el cambio no es de
 *    campos sueltos: el asistente reemplaza el contrato entero, lo agrega o crea el vínculo con su primer
 *    contrato. Va sin reintentos (ver `enTransaccionUnica`).
 *  - `actualizarContratos`: lo que antes era un `updateOne` sobre campos del contrato ($set, $unset, $inc,
 *    con condiciones), sin reescribir el contrato entero (las corridas de ARCA, las transiciones diarias).
 *  - `actualizarContratosDeVinculos`: lo mismo en muchos vínculos, de a tandas (renombrar un proyecto o un estado).
 *  - `agregarContratos`: sumar contratos sin cargar el vínculo (la importación de FRAME): les pone la clave
 *    y el estado que falten.
 *  - `inactivarVinculo`: sacar a una persona del equipo sin borrar su historia (D3, paso 4).
 *  - La anulación (`anulacionContrato.ts`): archivo, lápida (y el vínculo inactivo si era el último), y la colección, juntos.
 */

export class ErrorDeContrato extends Error {
  constructor(
    message: string,
    public status: number = 400,
  ) {
    super(message);
    this.name = "ErrorDeContrato";
  }
}

/** Los campos que se cambian, o una función que los calcula a partir del contrato como está guardado. */
export type CambiosDeContrato = Record<string, unknown> | ((actual: Record<string, any>) => Record<string, unknown>);

/** Un contrato del vínculo: por su clave y, si se sabe, por su posición (tienen que coincidir). */
export interface ContratoAEscribir {
  contratoKey?: unknown;
  posicion?: number;
  cambios: CambiosDeContrato;
}

/** Corre `fn` en una transacción: la de quien llama, o una nueva. */
export async function enTransaccion<T>(session: ClientSession | null | undefined, fn: (session: ClientSession) => Promise<T>): Promise<T> {
  if (session) return fn(session);
  const propia = await mongoose.startSession();
  try {
    let resultado!: T;
    await propia.withTransaction(async () => {
      resultado = await fn(propia);
    });
    return resultado;
  } finally {
    await propia.endSession();
  }
}

/**
 * Una transacción SIN reintentos, para escribir un documento que quien llama ya cargó y cambió: si se
 * reintentara, Mongoose lo encontraría ya «guardado» y no escribiría nada. Ante una falla pasajera, el
 * error llega a quien llama y no queda nada escrito.
 */
export async function enTransaccionUnica<T>(session: ClientSession | null | undefined, fn: (session: ClientSession) => Promise<T>): Promise<T> {
  if (session) return fn(session);
  const propia = await mongoose.startSession();
  try {
    propia.startTransaction();
    const resultado = await fn(propia);
    await propia.commitTransaction();
    return resultado;
  } catch (e) {
    if (propia.inTransaction()) await propia.abortTransaction().catch(() => {});
    throw e;
  } finally {
    await propia.endSession();
  }
}

/**
 * Corre `fn` con el documento en la sesión y marcado como escrito por el servicio (los ganchos del modelo
 * usan esa sesión y no sincronizan por su cuenta). Lo deja como estaba al terminar.
 */
export async function conElVinculoEnLaSesion<T>(vinculo: any, session: ClientSession | null, fn: () => Promise<T>): Promise<T> {
  const anterior = typeof vinculo?.$session === "function" ? vinculo.$session() : null;
  if (session && typeof vinculo?.$session === "function") vinculo.$session(session);
  if (vinculo?.$locals) vinculo.$locals.contratosLosEscribeElServicio = true;
  try {
    return await fn();
  } finally {
    if (vinculo?.$locals) vinculo.$locals.contratosLosEscribeElServicio = false;
    if (typeof vinculo?.$session === "function") vinculo.$session(anterior ?? null);
  }
}

/** ¿El vínculo trae un contrato vivo que no tenía al cargarlo? Es el que se agrega cuando la persona vuelve al proyecto. */
function sumaUnContratoVivo(vinculo: any): boolean {
  const alCargar = new Set(((vinculo?.$locals?.contratosAlCargar || []) as any[]).map((c) => String(c?.contratoKey ?? "")).filter(Boolean));
  return ((vinculo?.contracts || []) as any[]).some((c) => c && !esLapida(c) && (!c.contratoKey || !alCargar.has(String(c.contratoKey))));
}

/**
 * Guarda un vínculo que quien llama ya cargó y cambió: el array, la auditoría y la colección, juntos.
 * Un vínculo inactivo al que se le suma un contrato vivo se reactiva (propuesta §3.3: si la persona
 * vuelve al proyecto, es el mismo vínculo; ver `vinculosInactivos.ts`). Guardarlo por otra cosa no lo
 * reactiva: el de alguien a quien se sacó del equipo puede conservar contratos vivos.
 */
export async function guardarVinculo(vinculo: any, opciones: { session?: ClientSession | null } = {}): Promise<void> {
  if (vinculo?.inactivoDesde && (vinculo.isNew || sumaUnContratoVivo(vinculo))) {
    vinculo.inactivoDesde = undefined;
    vinculo.inactivoMotivo = undefined;
  }
  await enTransaccionUnica(opciones.session, (session) =>
    conElVinculoEnLaSesion(vinculo, session, async () => {
      await vinculo.save({ session });
      await sincronizarContratosDeVinculos([vinculo._id], { session });
    }),
  );
}

/** La posición del contrato en el array. -1 si no está; error si la clave y la posición no coinciden. */
function posicionDe(contratos: any[], c: Pick<ContratoAEscribir, "contratoKey" | "posicion">): number {
  const clave = c.contratoKey != null && String(c.contratoKey) !== "" ? String(c.contratoKey) : null;
  if (clave) {
    const i = contratos.findIndex((x) => String(x?.contratoKey ?? "") === clave);
    if (i >= 0 && c.posicion != null && Number(c.posicion) !== i) throw new ErrorDeContrato("El contrato cambió de lugar mientras se editaba: volvé a abrirlo.", 409);
    return i;
  }
  const p = Number(c.posicion);
  return Number.isInteger(p) && p >= 0 && p < contratos.length ? p : -1;
}

/**
 * Cambia uno o varios contratos del MISMO vínculo, todos juntos o ninguno. Devuelve cada contrato como
 * quedó guardado, en el orden en que se pidieron.
 */
export async function cambiarContratos(userProjectId: unknown, lista: ContratoAEscribir[], opciones: { session?: ClientSession | null } = {}): Promise<Record<string, any>[]> {
  if (!mongoose.Types.ObjectId.isValid(String(userProjectId))) throw new ErrorDeContrato("Vínculo inválido.", 400);
  return enTransaccion(opciones.session, async (session) => {
    const vinculo: any = await UserProject.findById(userProjectId).session(session);
    if (!vinculo) throw new ErrorDeContrato("No hay contratos para esta persona en el proyecto.", 404);
    const posiciones: number[] = [];
    for (const c of lista) {
      const i = posicionDe(vinculo.contracts || [], c);
      if (i < 0) throw new ErrorDeContrato("Contrato no encontrado.", 404);
      const actual = vinculo.contracts[i].toObject();
      if (esLapida(actual)) throw new ErrorDeContrato("El contrato está anulado: no se puede modificar.", 409);
      const cambios = typeof c.cambios === "function" ? c.cambios(actual) : c.cambios;
      vinculo.contracts[i] = { ...actual, ...cambios };
      posiciones.push(i);
    }
    vinculo.markModified("contracts");
    // La colección la escribe este servicio (abajo), sin tragarse el error como el gancho del modelo.
    vinculo.$locals.contratosLosEscribeElServicio = true;
    await vinculo.save({ session });
    await sincronizarContratosDeVinculos([vinculo._id], { session });
    return posiciones.map((i) => vinculo.contracts[i].toObject());
  });
}

/** Cambia UN contrato (ver `cambiarContratos`). */
export async function cambiarContrato(
  ref: { userProjectId: unknown; contratoKey?: unknown; posicion?: number },
  cambios: CambiosDeContrato,
  opciones: { session?: ClientSession | null } = {},
): Promise<Record<string, any>> {
  const [contrato] = await cambiarContratos(ref.userProjectId, [{ contratoKey: ref.contratoKey, posicion: ref.posicion, cambios }], opciones);
  return contrato;
}

/**
 * Una actualización por consulta de un contrato: lo que hacían los escritores con `updateOne` ($set,
 * $unset, $inc sobre campos del contrato, con condiciones). Las rutas son relativas al contrato
 * ("altaArcaPresentada", "altaConstancia.validadaEl").
 */
export interface ActualizacionDeContrato {
  contratoKey?: unknown;
  /** Sólo para un contrato sin clave. */
  posicion?: number;
  set?: Record<string, unknown>;
  unset?: string[];
  inc?: Record<string, number>;
  /** Condiciones sobre el contrato, como en un filtro de MongoDB (admite `$or`). */
  si?: Record<string, unknown>;
}

/** Las condiciones de un contrato con cada ruta antepuesta (`c0.campo`, `contracts.3.campo`), también adentro de `$or`/`$and`. */
function conPrefijo(cond: Record<string, unknown>, prefijo: string): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(cond).map(([k, v]) => (k === "$or" || k === "$and" || k === "$nor" ? [k, (v as any[]).map((x) => conPrefijo(x, prefijo))] : [`${prefijo}.${k}`, v])),
  );
}

/**
 * La condición de un contrato como filtro de `arrayFilters`. Los lógicos (`$or`) van adentro de un
 * `$and`: al lado de otros campos, mongoose los castea como si fueran el valor del contrato (los
 * convierte en contratos con sus valores por defecto) y MongoDB rechaza el filtro.
 */
function filtroDeArray(cond: Record<string, unknown>, identificador: string): Record<string, unknown> {
  const conP = conPrefijo(cond, identificador);
  const logicos = Object.keys(conP).filter((k) => k.startsWith("$"));
  if (!logicos.length) return conP;
  return { $and: [Object.fromEntries(Object.entries(conP).filter(([k]) => !k.startsWith("$"))), ...logicos.map((k) => ({ [k]: conP[k] }))] };
}

/**
 * Actualiza contratos de un vínculo con UNA operación por consulta, como los escritores de `updateOne`:
 * no reescribe el contrato entero, no completa los valores por defecto del esquema y no pasa por los
 * ganchos de guardar (sí por los de auditoría por consulta). En una transacción, con la colección.
 *
 * Nunca escribe una lápida. Con un solo contrato, las condiciones van también en el filtro del
 * documento: `coincidio` dice si el contrato existe y las cumple. Con varios, cada uno se aplica si
 * cumple las suyas, independiente de los demás.
 */
export async function actualizarContratos(userProjectId: unknown, lista: ActualizacionDeContrato[], opciones: { session?: ClientSession | null } = {}): Promise<{ coincidio: boolean; cambio: boolean }> {
  if (!mongoose.Types.ObjectId.isValid(String(userProjectId))) throw new ErrorDeContrato("Vínculo inválido.", 400);
  const _id = new mongoose.Types.ObjectId(String(userProjectId));
  const filtro: Record<string, unknown> = { _id };
  const set: Record<string, unknown> = {};
  const unset: Record<string, ""> = {};
  const inc: Record<string, number> = {};
  const arrayFilters: Record<string, unknown>[] = [];
  const unico = lista.length === 1;
  lista.forEach((c, n) => {
    const clave = c.contratoKey != null && String(c.contratoKey) !== "" ? new mongoose.Types.ObjectId(String(c.contratoKey)) : null;
    let ruta: string;
    if (clave) {
      ruta = `contracts.$[c${n}]`;
      const condicion = { contratoKey: clave, estadoContrato: { $ne: "ANULADO" }, ...(c.si || {}) };
      arrayFilters.push(filtroDeArray(condicion, `c${n}`));
      if (unico) filtro.contracts = { $elemMatch: condicion };
    } else {
      const p = Number(c.posicion);
      if (!Number.isInteger(p) || p < 0) throw new ErrorDeContrato("Contrato no encontrado.", 404);
      ruta = `contracts.${p}`;
      // Que exista: un `$set` en una posición que no está rellena el array con `null` hasta ella.
      filtro[ruta] = { $type: "object" };
      Object.assign(filtro, conPrefijo({ estadoContrato: { $ne: "ANULADO" }, ...(c.si || {}) }, ruta));
    }
    for (const [k, v] of Object.entries(c.set || {})) set[`${ruta}.${k}`] = v;
    for (const k of c.unset || []) unset[`${ruta}.${k}`] = "";
    for (const [k, v] of Object.entries(c.inc || {})) inc[`${ruta}.${k}`] = v;
  });
  const update: Record<string, unknown> = {};
  if (Object.keys(set).length) update.$set = set;
  if (Object.keys(unset).length) update.$unset = unset;
  if (Object.keys(inc).length) update.$inc = inc;
  if (!Object.keys(update).length) return { coincidio: false, cambio: false };
  return enTransaccion(opciones.session, async (session) => {
    const consulta = UserProject.updateOne(filtro, update, { session, ...(arrayFilters.length ? { arrayFilters } : {}) });
    consultasDelServicio.add(consulta);
    const r = await consulta;
    if (r.modifiedCount > 0) await sincronizarContratosDeVinculos([_id], { session });
    return { coincidio: r.matchedCount > 0, cambio: r.modifiedCount > 0 };
  });
}

/**
 * Un cambio en los contratos de MUCHOS vínculos (renombrar un proyecto o un estado): los campos de `set`
 * en cada contrato que cumpla `si`, y los de `vinculo` en el vínculo mismo. Nunca una lápida. Va de a
 * tandas de vínculos, cada una en su transacción con la colección: un renombre que se corta a la mitad
 * se completa repitiéndolo. Devuelve cuántos vínculos coincidieron y cuántos cambiaron.
 */
export async function actualizarContratosDeVinculos(
  filtroVinculos: Record<string, unknown>,
  cambios: { set: Record<string, unknown>; si?: Record<string, unknown>; vinculo?: Record<string, unknown> },
  opciones: { session?: ClientSession | null; tanda?: number } = {},
): Promise<{ vinculos: number; cambiados: number }> {
  const enContratos = Object.entries(cambios.set);
  const $set = { ...(cambios.vinculo || {}), ...Object.fromEntries(enContratos.map(([k, v]) => [`contracts.$[c].${k}`, v])) };
  if (!Object.keys($set).length) return { vinculos: 0, cambiados: 0 };
  const arrayFilters = enContratos.length ? [filtroDeArray({ estadoContrato: { $ne: "ANULADO" }, ...(cambios.si || {}) }, "c")] : undefined;
  // Con los inactivos: un renombre también les llega (sus lápidas no se tocan igual).
  const ids = ((await conInactivos(UserProject.find(filtroVinculos)).select("_id").sort({ _id: 1 }).session(opciones.session ?? null).lean()) as any[]).map((d) => d._id);
  const tanda = opciones.tanda ?? 200;
  let vinculos = 0;
  let cambiados = 0;
  for (let i = 0; i < ids.length; i += tanda) {
    const parte = ids.slice(i, i + tanda);
    const r = await enTransaccion(opciones.session, async (session) => {
      // Por `_id`: los vínculos ya se eligieron, y la auditoría relee los mismos.
      const consulta = UserProject.updateMany({ _id: { $in: parte } }, { $set }, { session, ...(arrayFilters ? { arrayFilters } : {}) });
      consultasDelServicio.add(consulta);
      const res = await consulta;
      if (res.modifiedCount > 0) await sincronizarContratosDeVinculos(parte, { session });
      return res;
    });
    vinculos += r.matchedCount;
    cambiados += r.modifiedCount;
  }
  return { vinculos, cambiados };
}

/**
 * Agrega contratos al final de un vínculo con una operación por consulta, como la importación de FRAME:
 * sin cargar el vínculo ni pasar por los ganchos de guardar. Por eso la clave y el estado de cada contrato
 * nuevo se ponen acá: se respeta la clave que traiga y el estado que traiga; lo que falta se completa
 * (una clave nueva, el estado con la regla compartida). Con `vinculo`, también campos del vínculo, en la
 * misma escritura. En una transacción, con la colección.
 */
export async function agregarContratos(
  userProjectId: unknown,
  contratos: Record<string, unknown>[],
  opciones: { vinculo?: Record<string, unknown>; session?: ClientSession | null } = {},
): Promise<{ coincidio: boolean; cambio: boolean }> {
  if (!mongoose.Types.ObjectId.isValid(String(userProjectId))) throw new ErrorDeContrato("Vínculo inválido.", 400);
  if (contratos.some((c) => c?.estadoContrato === "ANULADO")) throw new ErrorDeContrato("No se agrega un contrato anulado.", 400);
  const _id = new mongoose.Types.ObjectId(String(userProjectId));
  const conClave = contratos.map((c) => (c.contratoKey ? c : conClaveNueva([c])[0]));
  const update: Record<string, unknown> = {};
  if (Object.keys(opciones.vinculo || {}).length) update.$set = opciones.vinculo;
  if (contratos.length) {
    update.$push = { contracts: { $each: await conEstadoCalculado(conClave) } };
    // Un contrato vivo reactiva el vínculo, si estaba inactivo (ver `guardarVinculo`).
    update.$unset = { inactivoDesde: "", inactivoMotivo: "" };
  }
  if (!Object.keys(update).length) return { coincidio: false, cambio: false };
  return enTransaccion(opciones.session, async (session) => {
    const consulta = UserProject.updateOne({ _id }, update, { session });
    consultasDelServicio.add(consulta);
    const r = await consulta;
    if (r.modifiedCount > 0) await sincronizarContratosDeVinculos([_id], { session });
    return { coincidio: r.matchedCount > 0, cambio: r.modifiedCount > 0 };
  });
}

/**
 * Deja inactivo un vínculo sin tocar sus contratos (D3, paso 4): sacar a una persona del equipo. Sus
 * contratos, vivos o anulados, quedan en su vínculo y, en la colección, con `vinculoInactivo`: las
 * lecturas que enumeran dejan de verlos, como cuando el vínculo se borraba. En una transacción, con la
 * colección. Devuelve si estaba activo.
 */
export async function inactivarVinculo(userProjectId: unknown, motivo: string, opciones: { session?: ClientSession | null; desde?: Date } = {}): Promise<boolean> {
  if (!mongoose.Types.ObjectId.isValid(String(userProjectId))) throw new ErrorDeContrato("Vínculo inválido.", 400);
  const _id = new mongoose.Types.ObjectId(String(userProjectId));
  return enTransaccion(opciones.session, async (session) => {
    const consulta = UserProject.updateOne({ _id, inactivoDesde: null }, { $set: { inactivoDesde: opciones.desde ?? new Date(), inactivoMotivo: motivo } }, { session });
    consultasDelServicio.add(consulta);
    const r = await consulta;
    if (r.modifiedCount > 0) await sincronizarContratosDeVinculos([_id], { session });
    return r.modifiedCount > 0;
  });
}

/** El contrato de la posición `idx` de un vínculo ya cargado: por su clave y su posición (tienen que coincidir al escribir). */
export const refDelContrato = (up: any, idx: number) => ({ userProjectId: up._id, contratoKey: up.contracts?.[idx]?.contratoKey, posicion: idx });

/** La respuesta para un `ErrorDeContrato` en una ruta; `false` si el error es otro. */
export function responderErrorDeContrato(res: { status: (n: number) => { json: (b: unknown) => unknown } }, error: unknown): boolean {
  if (!(error instanceof ErrorDeContrato)) return false;
  res.status(error.status).json({ error: error.message });
  return true;
}
