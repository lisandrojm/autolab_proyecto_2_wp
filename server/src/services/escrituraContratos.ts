import { ErrorDeContrato } from "./errorDeContrato.js";
import mongoose, { type ClientSession } from "mongoose";
import UserProject from "../models/UserProject.js";
import { consultasDelServicio, sincronizarContratosDeVinculos } from "./contratosAlDia.js";
import { contratosPorVinculo } from "./contratosDeVinculos.js";
import { registrarEventos } from "./auditoriaContratos.js";
import { camposTocados, diferenciasDeContratos } from "../utils/auditoriaContratos.js";
import { esLapida } from "../utils/anulacionContrato.js";
import { conClaveNueva } from "../utils/identidadContrato.js";
import { conEstadoCalculado } from "./estadoContratoAlGuardar.js";
import { conInactivos } from "./vinculosInactivos.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * EL SERVICIO DE ESCRITURA DE CONTRATOS (D3, D4)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Todo cambio a un contrato existente pasa por acá. Los contratos viven en la colección `contratos`
 * (el array `users_&_projects.contracts[]` ya no se escribe ni se lee: ver `contratosAlDia.ts` y
 * `contratosEnLaCarga.ts`). Cada operación, en UNA transacción:
 *  1. arma en memoria los contratos del vínculo como quedan: los de la colección, con el cambio;
 *  2. rechaza un contrato anulado: su lápida no se escribe;
 *  3. registra la auditoría por `contratoKey` (la diferencia entre cómo estaban y cómo quedan);
 *  4. deja en `contratos` los documentos que el vínculo tiene que tener (la misma transformación que
 *     el migrador). Si esto falla, no queda nada escrito.
 *
 * Con `session`, se suma a la transacción de quien llama; sin ella, abre la suya.
 *
 * Las formas de usarlo:
 *  - `cambiarContrato` / `cambiarContratos`: cambiar campos de contratos que ya existen. Carga el vínculo
 *    adentro de la transacción, así que se puede reintentar.
 *  - `guardarVinculo`: guardar un vínculo que quien llama ya cargó y cambió, cuando el cambio no es de
 *    campos sueltos: el asistente reemplaza el contrato entero, lo agrega o crea el vínculo con su primer
 *    contrato. Va sin reintentos (ver `enTransaccionUnica`). Los ganchos del modelo (la clave de cada
 *    contrato, el estado, la auditoría y la colección) corren con el `save`.
 *  - `actualizarContratos`: lo que antes era un `updateOne` sobre campos del contrato ($set, $unset, $inc,
 *    con condiciones), sin reescribir el contrato entero (las corridas de ARCA, las transiciones diarias).
 *  - `actualizarContratosDeVinculos`: lo mismo en muchos vínculos, de a tandas (renombrar un proyecto o un estado).
 *  - `agregarContratos`: sumar contratos sin cargar el vínculo (la importación de FRAME): les pone la clave
 *    y el estado que falten.
 *  - `inactivarVinculo`: sacar a una persona del equipo sin borrar su historia (D3, paso 4).
 *  - La anulación (`anulacionContrato.ts`): archivo, lápida (y el vínculo inactivo si era el último), y la colección, juntos.
 */

export { ErrorDeContrato };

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

/** Corre `fn` con el documento en la sesión (los ganchos del modelo usan esa sesión). Lo deja como estaba al terminar. */
export async function conElVinculoEnLaSesion<T>(vinculo: any, session: ClientSession | null, fn: () => Promise<T>): Promise<T> {
  const anterior = typeof vinculo?.$session === "function" ? vinculo.$session() : null;
  if (session && typeof vinculo?.$session === "function") vinculo.$session(session);
  try {
    return await fn();
  } finally {
    if (typeof vinculo?.$session === "function") vinculo.$session(anterior ?? null);
  }
}

/** ¿El vínculo trae un contrato vivo que no tenía al cargarlo? Es el que se agrega cuando la persona vuelve al proyecto. */
function sumaUnContratoVivo(vinculo: any): boolean {
  const alCargar = new Set(((vinculo?.$locals?.contratosAlCargar || []) as any[]).map((c) => String(c?.contratoKey ?? "")).filter(Boolean));
  return ((vinculo?.contracts || []) as any[]).some((c) => c && !esLapida(c) && (!c.contratoKey || !alCargar.has(String(c.contratoKey))));
}

/**
 * Guarda un vínculo que quien llama ya cargó y cambió: los contratos y su auditoría, juntos.
 * Un vínculo inactivo al que se le suma un contrato vivo se reactiva (propuesta §3.3: si la persona
 * vuelve al proyecto, es el mismo vínculo; ver `vinculosInactivos.ts`). Guardarlo por otra cosa no lo
 * reactiva: el de alguien a quien se sacó del equipo puede conservar contratos vivos.
 */
export async function guardarVinculo(vinculo: any, opciones: { session?: ClientSession | null } = {}): Promise<void> {
  if (vinculo?.inactivoDesde && (vinculo.isNew || sumaUnContratoVivo(vinculo))) {
    vinculo.inactivoDesde = undefined;
    vinculo.inactivoMotivo = undefined;
  }
  // Con el `save` corren los ganchos del modelo: la clave, el estado, la auditoría y `contratos`.
  await enTransaccionUnica(opciones.session, (session) => conElVinculoEnLaSesion(vinculo, session, async () => void (await vinculo.save({ session }))));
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
    // Con el `save` corren los ganchos del modelo: la clave, el estado, la auditoría y `contratos`.
    await vinculo.save({ session });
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
 * Una actualización de un contrato: lo que hacían los escritores con `updateOne` ($set, $unset, $inc sobre
 * campos del contrato, con condiciones). Las rutas son relativas al contrato ("altaArcaPresentada",
 * "altaConstancia.validadaEl").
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

const esObjectId = (v: unknown) => (v as any)?._bsontype === "ObjectId";
const aObjectId = (v: unknown) => new mongoose.Types.ObjectId(String(v));

/** Una copia de un contrato (objetos, listas, fechas); los ObjectId se comparten, no cambian. */
function clonar<T>(v: T): T {
  if (v instanceof Date) return new Date(v.getTime()) as T;
  if (Array.isArray(v)) return v.map(clonar) as T;
  if (v && typeof v === "object" && !esObjectId(v)) return Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, clonar(x)])) as T;
  return v;
}

function rutaPorPuntos(obj: Record<string, any>, ruta: string, crear: boolean): { padre: Record<string, any>; clave: string } | null {
  const partes = ruta.split(".");
  let actual: any = obj;
  for (const parte of partes.slice(0, -1)) {
    if (actual[parte] == null || typeof actual[parte] !== "object") {
      if (!crear) return null;
      actual[parte] = {};
    }
    actual = actual[parte];
  }
  return { padre: actual, clave: partes[partes.length - 1] };
}

const esquemaDelContrato = () => (UserProject.schema.path("contracts") as any).schema as mongoose.Schema;
const aPlano = (v: any): any => (v && typeof v.toObject === "function" ? v.toObject({ depopulate: true, virtuals: false }) : Array.isArray(v) ? v.map(aPlano) : v);

/**
 * El valor de `ruta` (de un contrato) como lo guardaba Mongoose en un `$set`: del tipo del esquema (un id
 * como ObjectId, un número como número) y, en un subdocumento, con sus valores por defecto. Lo que el esquema no
 * conoce se deja como viene; un valor que no se puede convertir, también (Mongoose habría dado un error de tipo).
 */
function castear(ruta: string, valor: unknown): unknown {
  if (valor === undefined || valor === null) return valor;
  const esquema = esquemaDelContrato();
  const tipo: any = esquema.path(ruta);
  if (tipo) {
    try {
      return aPlano(tipo.cast(valor));
    } catch {
      return valor;
    }
  }
  if (esquema.pathType(ruta) === "nested" && typeof valor === "object" && !Array.isArray(valor) && !esObjectId(valor) && !(valor instanceof Date)) {
    return Object.fromEntries(Object.entries(valor as object).map(([k, v]) => [k, castear(`${ruta}.${k}`, v)]));
  }
  return valor;
}

/** `$set`, `$unset` e `$inc` sobre un contrato, con rutas de puntos. Cambia el objeto que recibe. */
function aplicarCambios(contrato: Record<string, any>, c: Pick<ActualizacionDeContrato, "set" | "unset" | "inc">, crudo = false): void {
  for (const [ruta, valor] of Object.entries(c.set || {})) {
    const r = rutaPorPuntos(contrato, ruta, true)!;
    r.padre[r.clave] = crudo ? valor : castear(ruta, valor);
  }
  for (const ruta of c.unset || []) {
    const r = rutaPorPuntos(contrato, ruta, false);
    if (r) delete r.padre[r.clave];
  }
  for (const [ruta, n] of Object.entries(c.inc || {})) {
    const r = rutaPorPuntos(contrato, ruta, true)!;
    r.padre[r.clave] = (Number(r.padre[r.clave]) || 0) + n;
  }
}

/** Los campos de primer nivel del contrato que tocan estos cambios (lo que compara la auditoría). */
const camposDe = (cs: Pick<ActualizacionDeContrato, "set" | "unset" | "inc">[]): string[] => [...new Set(cs.flatMap((c) => [...Object.keys(c.set || {}), ...(c.unset || []), ...Object.keys(c.inc || {})]).map((r) => r.split(".")[0]))];

const mismoContrato = (a: unknown, b: unknown) => mongoose.mongo.BSON.EJSON.stringify(a as any, { relaxed: false }) === mongoose.mongo.BSON.EJSON.stringify(b as any, { relaxed: false });

/**
 * Lo que queda de un vínculo después de cambiar sus contratos en memoria: la auditoría (por `contratoKey`)
 * y la colección `contratos`, en la transacción de quien llama. `operacion` es el nombre con que se
 * registra el evento (el de la escritura por consulta que esto reemplaza).
 */
async function dejarVinculo(
  vinculo: { _id: unknown; projectId?: unknown; userId?: unknown; inactivoDesde?: unknown },
  antes: Record<string, any>[],
  despues: Record<string, any>[],
  o: { session: ClientSession | null; operacion: string; campos?: string[] },
): Promise<void> {
  await registrarEventos(vinculo as any, diferenciasDeContratos(antes, despues, { campos: o.campos }), o.operacion, o.session);
  await sincronizarContratosDeVinculos([vinculo._id], { session: o.session, enMemoria: { [String(vinculo._id)]: { projectId: vinculo.projectId, contracts: despues, inactivoDesde: vinculo.inactivoDesde } } });
}

/** ¿El contrato de la colección cumple estas condiciones (de MongoDB)? Se evalúa en la base, en la transacción. */
async function cumple(contratoKey: unknown, si: Record<string, unknown> | undefined, session: ClientSession | null): Promise<boolean> {
  if (!si || !Object.keys(si).length) return true;
  return (await mongoose.connection.db!.collection("contratos").countDocuments({ _id: aObjectId(contratoKey), ...si }, { session: session ?? undefined, limit: 1 })) > 0;
}

/**
 * Actualiza contratos de un vínculo: lo que hacían los escritores de `updateOne`. No reescribe el contrato
 * entero ni completa los valores por defecto del esquema, y no pasa por los ganchos de guardar (la
 * auditoría y la colección las hace este servicio). En una transacción.
 *
 * Nunca escribe una lápida. Con un solo contrato, `coincidio` dice si el contrato existe y cumple sus
 * condiciones. Con varios, cada uno se aplica si cumple las suyas, independiente de los demás, y
 * `coincidio` dice si existe el vínculo. `cambio`: algún valor cambió de verdad.
 */
export async function actualizarContratos(userProjectId: unknown, lista: ActualizacionDeContrato[], opciones: { session?: ClientSession | null; crudo?: boolean } = {}): Promise<{ coincidio: boolean; cambio: boolean }> {
  if (!mongoose.Types.ObjectId.isValid(String(userProjectId))) throw new ErrorDeContrato("Vínculo inválido.", 400);
  const _id = aObjectId(userProjectId);
  const unico = lista.length === 1;
  for (const c of lista) {
    if (!(c.contratoKey != null && String(c.contratoKey) !== "") && !(Number.isInteger(Number(c.posicion)) && Number(c.posicion) >= 0)) throw new ErrorDeContrato("Contrato no encontrado.", 404);
  }
  if (!lista.some((c) => Object.keys(c.set || {}).length || (c.unset || []).length || Object.keys(c.inc || {}).length)) return { coincidio: false, cambio: false };
  return enTransaccion(opciones.session, async (session) => {
    // Por `_id`: el vínculo puede estar inactivo y sus contratos también se escriben.
    const vinculo: any = await UserProject.findById(_id).select("projectId userId inactivoDesde").session(session).lean();
    if (!vinculo) return { coincidio: false, cambio: false };
    const antes = (await contratosPorVinculo([_id], "todos", { session })).get(String(_id)) ?? [];
    const despues = antes.map(clonar);
    let coincidio = !unico;
    for (const c of lista) {
      const clave = c.contratoKey != null && String(c.contratoKey) !== "" ? String(c.contratoKey) : null;
      const i = clave ? despues.findIndex((x) => String(x.contratoKey) === clave) : Number(c.posicion);
      if (!(i >= 0 && i < despues.length) || esLapida(despues[i])) continue;
      if (!(await cumple(despues[i].contratoKey, c.si, session))) continue;
      if (unico) coincidio = true;
      aplicarCambios(despues[i], c, opciones.crudo);
    }
    const cambio = !mismoContrato(antes, despues);
    if (cambio) await dejarVinculo(vinculo, antes, despues, { session, operacion: "updateOne", campos: camposDe(lista) });
    return { coincidio, cambio };
  });
}

/**
 * LA ESCRITURA DE LOS SCRIPTS (`escribirContratosAuditado`, ver `auditoriaContratos.ts`): un `update` de
 * MongoDB sobre `users_&_projects` con rutas de `contracts` (`contracts.$[c].campo` con `arrayFilters`,
 * `contracts.3.campo`, `contracts.$[].campo`), traducido a las operaciones de este servicio sobre la
 * colección `contratos`. Sólo `$set`, `$unset` e `$inc`: reemplazar el array o sus elementos enteros ya no
 * existe (hay que usar `guardarVinculo`). Los filtros del vínculo sobre `contracts.*` se descartan: la
 * clave del contrato (y sus condiciones) viajan en `arrayFilters`.
 *
 * Lo que no toca contratos va derecho a la colección, como siempre. Devuelve lo que devolvía el driver
 * (`matchedCount` = vínculos, `modifiedCount` = vínculos que cambiaron).
 */
export async function escribirCrudo(
  coleccion: mongoose.mongo.Collection,
  filtro: Record<string, any>,
  update: Record<string, any>,
  opciones: { arrayFilters?: Record<string, any>[]; session?: ClientSession | null } = {},
  uno = true,
): Promise<{ acknowledged: boolean; matchedCount: number; modifiedCount: number; upsertedId: null; upsertedCount: number }> {
  const t = camposTocados(update);
  if (!t.toca) {
    const r: any = uno ? await coleccion.updateOne(filtro, update, opciones as any) : await coleccion.updateMany(filtro, update, opciones as any);
    return r;
  }
  type Pedido = { set: Record<string, unknown>; unset: string[]; inc: Record<string, number> };
  const porIdentificador = new Map<string, Pedido>();
  const porPosicion = new Map<number, Pedido>();
  const pedido = (m: Map<any, Pedido>, k: any) => m.get(k) ?? m.set(k, { set: {}, unset: [], inc: {} }).get(k)!;
  const NO = (ruta: string) => new ErrorDeContrato(`Esta escritura no se puede hacer sobre \`contracts\` (${ruta}): usar guardarVinculo o las operaciones de services/escrituraContratos.ts.`, 400);
  for (const [op, campos] of Object.entries(update)) {
    if (!["$set", "$unset", "$inc"].includes(op)) {
      if (Object.keys(campos as object).some((r) => r === "contracts" || r.startsWith("contracts."))) throw NO(`${op} ${Object.keys(campos as object).join(", ")}`);
      continue;
    }
    for (const [ruta, valor] of Object.entries(campos as Record<string, unknown>)) {
      if (!(ruta === "contracts" || ruta.startsWith("contracts."))) continue;
      const m = /^contracts\.(?:\$\[(\w*)\]|(\d+))\.(.+)$/.exec(ruta);
      if (!m) throw NO(ruta);
      const [, id, pos, resto] = m;
      const p = id !== undefined ? pedido(porIdentificador, id) : pedido(porPosicion, Number(pos));
      if (op === "$set") p.set[resto] = valor;
      else if (op === "$unset") p.unset.push(resto);
      else p.inc[resto] = Number(valor);
    }
  }
  // Las condiciones de cada identificador: `c.contratoKey` es el contrato; las demás, condiciones sobre él.
  const condiciones = new Map<string, { clave?: unknown; si: Record<string, unknown> }>();
  for (const f of opciones.arrayFilters ?? []) {
    for (const [k, v] of Object.entries(f)) {
      const [id, ...resto] = k.split(".");
      const c = condiciones.get(id) ?? condiciones.set(id, { si: {} }).get(id)!;
      if (resto.join(".") === "contratoKey") {
        if (v && typeof v === "object" && !esObjectId(v)) c.si._id = v;
        else c.clave = v;
      } else c.si[resto.join(".")] = v;
    }
  }
  for (const id of porIdentificador.keys()) if (id && !condiciones.has(id)) throw NO("falta el filtro de " + id);
  const filtroDelVinculo = Object.fromEntries(Object.entries(filtro).filter(([k]) => k !== "contracts" && !k.startsWith("contracts.")));
  const r = await enTransaccion(opciones.session, async (session) => {
    const vinculos = await coleccion.find(filtroDelVinculo, { projection: { _id: 1 }, session: session ?? undefined, ...(uno ? { limit: 1 } : {}) }).toArray();
    let modificados = 0;
    for (const v of vinculos) {
      const lista: ActualizacionDeContrato[] = [];
      for (const [id, p] of porIdentificador) {
        const c = condiciones.get(id) ?? { si: {} };
        if (c.clave != null) lista.push({ contratoKey: c.clave, ...p, si: c.si });
        else {
          // Sin clave: todos los contratos del vínculo (sin los anulados) que cumplen las condiciones.
          const claves = await mongoose.connection.db!.collection("contratos").find({ userProjectId: v._id, estadoContrato: { $ne: "ANULADO" }, ...c.si }, { projection: { _id: 1 }, session: session ?? undefined }).toArray();
          for (const k of claves) lista.push({ contratoKey: k._id, ...p });
        }
      }
      for (const [posicion, p] of porPosicion) lista.push({ posicion, ...p });
      if (!lista.length) continue;
      const { cambio } = await actualizarContratos(v._id, lista, { session, crudo: true });
      if (cambio) modificados++;
    }
    return { matchedCount: vinculos.length, modifiedCount: modificados };
  });
  return { acknowledged: true, ...r, upsertedId: null, upsertedCount: 0 };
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
  const enContratos = Object.keys(cambios.set).length > 0;
  const camposDelVinculo = Object.entries(cambios.vinculo || {});
  if (!enContratos && !camposDelVinculo.length) return { vinculos: 0, cambiados: 0 };
  // Con los inactivos: un renombre también les llega (sus lápidas no se tocan igual).
  const ids = ((await conInactivos(UserProject.find(filtroVinculos)).select("_id").sort({ _id: 1 }).session(opciones.session ?? null).lean()) as any[]).map((d) => d._id);
  const tanda = opciones.tanda ?? 200;
  let vinculos = 0;
  let cambiados = 0;
  for (let i = 0; i < ids.length; i += tanda) {
    const parte = ids.slice(i, i + tanda);
    const r = await enTransaccion(opciones.session, async (session) => {
      const modificados = new Set<string>();
      // Los campos del vínculo mismo: cuáles de la tanda los tienen distintos.
      if (camposDelVinculo.length) {
        const distintos: any[] = await conInactivos(UserProject.find({ _id: { $in: parte }, $or: camposDelVinculo.map(([k, v]) => ({ [k]: { $ne: v } })) })).select("_id").session(session).lean();
        for (const d of distintos) modificados.add(String(d._id));
        const consulta = UserProject.updateMany({ _id: { $in: parte } }, { $set: cambios.vinculo }, { session });
        consultasDelServicio.add(consulta);
        await consulta;
      }
      if (enContratos) {
        // Los contratos que cumplen `si`, de la colección (sin los anulados): de ésos se arma el cambio.
        const quedan = await mongoose.connection.db!.collection("contratos").find({ userProjectId: { $in: parte }, estadoContrato: { $ne: "ANULADO" }, ...(cambios.si || {}) }, { projection: { userProjectId: 1 }, session }).toArray();
        const aplicables = new Set(quedan.map((d) => String(d._id)));
        const afectados = [...new Set(quedan.map((d) => String(d.userProjectId)))];
        if (afectados.length) {
          const propios: any[] = await conInactivos(UserProject.find({ _id: { $in: afectados.map(aObjectId) } })).select("projectId userId inactivoDesde").session(session).lean();
          const arrays = await contratosPorVinculo(afectados, "todos", { session });
          for (const v of propios) {
            const antes = arrays.get(String(v._id)) ?? [];
            const despues = antes.map(clonar);
            for (const c of despues) if (aplicables.has(String(c.contratoKey)) && !esLapida(c)) aplicarCambios(c, { set: cambios.set });
            if (mismoContrato(antes, despues)) continue;
            modificados.add(String(v._id));
            await dejarVinculo(v, antes, despues, { session, operacion: "updateMany", campos: camposDe([{ set: cambios.set }]) });
          }
        }
      }
      return { vinculos: parte.length, cambiados: modificados.size };
    });
    vinculos += r.vinculos;
    cambiados += r.cambiados;
  }
  return { vinculos, cambiados };
}

/**
 * Agrega contratos al final de un vínculo sin cargarlo entero, como la importación de FRAME: la clave y el
 * estado de cada contrato nuevo se ponen acá (se respeta la clave que traiga y el estado que traiga; lo
 * que falta se completa: una clave nueva, el estado con la regla compartida). Con `vinculo`, también
 * campos del vínculo, en la misma transacción. Un contrato vivo reactiva el vínculo, si estaba inactivo.
 */
export async function agregarContratos(
  userProjectId: unknown,
  contratos: Record<string, unknown>[],
  opciones: { vinculo?: Record<string, unknown>; session?: ClientSession | null } = {},
): Promise<{ coincidio: boolean; cambio: boolean }> {
  if (!mongoose.Types.ObjectId.isValid(String(userProjectId))) throw new ErrorDeContrato("Vínculo inválido.", 400);
  if (contratos.some((c) => c?.estadoContrato === "ANULADO")) throw new ErrorDeContrato("No se agrega un contrato anulado.", 400);
  const _id = aObjectId(userProjectId);
  const conClave = contratos.map((c) => (c.contratoKey ? c : conClaveNueva([c])[0]));
  const nuevos = contratos.length ? await conEstadoCalculado(conClave) : [];
  const $set = Object.keys(opciones.vinculo || {}).length ? opciones.vinculo : undefined;
  if (!$set && !nuevos.length) return { coincidio: false, cambio: false };
  return enTransaccion(opciones.session, async (session) => {
    const vinculo: any = await UserProject.findById(_id).select("projectId userId inactivoDesde").session(session).lean();
    if (!vinculo) return { coincidio: false, cambio: false };
    let cambio = nuevos.length > 0;
    const update: Record<string, unknown> = {};
    if ($set) update.$set = $set;
    // Un contrato vivo reactiva el vínculo, si estaba inactivo (ver `guardarVinculo`).
    if (nuevos.length) {
      update.$unset = { inactivoDesde: "", inactivoMotivo: "" };
      // Fuerza un conflicto entre altas concurrentes aunque el vínculo ya esté activo.
      update.$inc = { __v: 1 };
    }
    const consulta = UserProject.updateOne({ _id }, update, { session });
    consultasDelServicio.add(consulta);
    const r = await consulta;
    if (r.modifiedCount > 0) cambio = true;
    if (nuevos.length) {
      const antes = (await contratosPorVinculo([_id], "todos", { session })).get(String(_id)) ?? [];
      // Los contratos nuevos pasan por el esquema (tipos y valores por defecto), como cuando se agregaban con un `$push`.
      const delEsquema = new UserProject({ contracts: nuevos }).toObject({ depopulate: true, virtuals: false }).contracts as Record<string, any>[];
      const despues = [...antes, ...delEsquema];
      await dejarVinculo({ ...vinculo, ...(opciones.vinculo || {}), inactivoDesde: undefined }, antes, despues, { session, operacion: "updateOne" });
    }
    return { coincidio: r.matchedCount > 0, cambio };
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
