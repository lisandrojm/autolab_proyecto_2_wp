import { ErrorDeContrato } from "./errorDeContrato.js";
import { contratosPorVinculo } from "./contratosDeVinculos.js";
import mongoose, { type ClientSession, type Schema } from "mongoose";
import { conInactivos } from "./vinculosInactivos.js";
import { contratosDelVinculo, type Anulado, type Contexto } from "../compartido/contratoComoDocumento.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * LA COLECCIÓN `contratos` ES LA FUENTE (D3, paso 5)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Hasta el 15/12/2026 los contratos se escribían en `users_&_projects.contracts[]` y desde acá se
 * reflejaban en `contratos`. Ahora al revés: el array ya no se escribe (y nadie lo lee: ver
 * `contratosEnLaCarga.ts`). Cada escritura arma en MEMORIA los contratos del vínculo como quedan
 * (con los ganchos del modelo de siempre: la clave de cada uno, el estado al guardar, la auditoría) y
 * este módulo deja en `contratos` los documentos que el vínculo tiene que tener (la misma
 * transformación que el migrador: `compartido/contratoComoDocumento.ts`), escribiendo sólo la diferencia.
 *
 *  - `guardar` de un vínculo (`save`): el gancho final toma el array de la memoria, lo saca de lo que se
 *    persiste (el documento del vínculo se guarda sin `contracts`) y, ya guardado, sincroniza.
 *  - Las operaciones del servicio de escritura (`escrituraContratos.ts`) arman el array ellas mismas y
 *    llaman a `sincronizarContratosDeVinculos` con `enMemoria`.
 *  - Sin `enMemoria`, el vínculo se rearma desde los documentos que ya tiene en la colección: sirve para
 *    lo que cambia del VÍNCULO y no de sus contratos (quedar inactivo, cambiar de proyecto).
 *
 * Si sincronizar falla, falla la escritura: el contrato no tiene ningún otro lugar donde haber quedado.
 * Dentro de una transacción (la del servicio de escritura), no queda nada.
 *
 * Un `update` por consulta con rutas de `contracts` ya no se puede: lo rechaza el modelo (ver
 * `instalarContratosAlDia`).
 */

const COLECCION = "contratos";
const db = () => mongoose.connection.db!;
const s = (v: unknown) => (v == null ? "" : String(v));
const esObjectId = (v: unknown) => (v as any)?._bsontype === "ObjectId";
const canonico = (d: Record<string, unknown>) => mongoose.mongo.BSON.EJSON.stringify(Object.fromEntries(Object.entries(d).filter(([k]) => k !== "migracion")), { relaxed: false });

const VIGENCIA_MS = 60_000;
let contexto: { ctx: Contexto; vence: number } | null = null;
let coleccionActiva: { activa: boolean; vence: number } | null = null;

/** Para las pruebas y para quien cambie el catálogo o las plantillas. */
export function olvidarCacheDeContratos(): void {
  contexto = null;
  coleccionActiva = null;
}

async function activa(): Promise<boolean> {
  if (coleccionActiva && coleccionActiva.vence > Date.now()) return coleccionActiva.activa;
  const existe = (await db().listCollections({ name: COLECCION }, { nameOnly: true }).toArray()).length > 0;
  // Es la de personas si sus documentos tienen vínculo (antes de D3 `contratos` era el catálogo de tipos).
  const activaAhora = existe && !(await db().collection(COLECCION).findOne({ userProjectId: { $exists: false } }, { projection: { _id: 1 } }));
  coleccionActiva = { activa: activaAhora, vence: Date.now() + VIGENCIA_MS };
  return activaAhora;
}

async function ctx(): Promise<Contexto> {
  if (contexto && contexto.vence > Date.now()) return contexto.ctx;
  const [tipos, plantillas] = await Promise.all([db().collection("tipos_contratos").find({}, { projection: { name: 1 } }).toArray(), db().collection("contratos-frame").find({}).toArray()]);
  const c: Contexto = { catalogo: tipos.map((t) => ({ _id: s(t._id), name: s(t.name) })), plantillas: plantillas as any[], aObjectId: (id: string) => new mongoose.Types.ObjectId(id) };
  contexto = { ctx: c, vence: Date.now() + VIGENCIA_MS };
  return c;
}

/** Un vínculo con sus contratos como los armó quien escribe, sin pasar por la base. */
export interface VinculoEnMemoria {
  projectId?: unknown;
  contracts: Record<string, any>[];
  inactivoDesde?: unknown;
}

/** Los campos que agrega la colección y no estaban en el array: no vuelven a la transformación. */
const DE_LA_COLECCION = new Set(["_id", "userProjectId", "tenantId", "posicion", "tipoContratoId", "vinculoInactivo", "vinculoEliminado", "migracion"]);

/** Un documento de la colección como elemento del array, para volver a derivarlo (los anulados, como su marca). */
function comoElementoDelArray(doc: Record<string, any>): Record<string, any> {
  if (doc.estadoContrato === "ANULADO") return { contratoKey: doc._id, estadoContrato: "ANULADO" };
  const salida: Record<string, any> = { contratoKey: doc._id };
  for (const [k, v] of Object.entries(doc)) if (!DE_LA_COLECCION.has(k)) salida[k] = v;
  return salida;
}

/**
 * Deja en `contratos` lo que tienen que tener estos vínculos. `enMemoria`: los vínculos que quien llama
 * armó (por `_id`); los demás se rearman desde la colección. Devuelve cuánto escribió y borró.
 */
export async function sincronizarContratosDeVinculos(
  ids: unknown[],
  opciones: { session?: ClientSession | null; enMemoria?: Record<string, VinculoEnMemoria> } = {},
): Promise<{ escritos: number; borrados: number }> {
  const unicos = [...new Set(ids.map(s))].filter((id) => mongoose.Types.ObjectId.isValid(id)).map((id) => new mongoose.Types.ObjectId(id));
  if (!unicos.length) return { escritos: 0, borrados: 0 };
  if (!(await activa())) throw new Error("Falta la colección contratos de personas. Verificar la extracción antes de escribir.");
  const session = opciones.session ?? undefined;
  const enMemoria = opciones.enMemoria ?? {};
  const contextoActual = await ctx();
  // Una sesión transaccional no admite consultas en paralelo.
  const vinculosDeLaBase = await db().collection("users_&_projects").find({ _id: { $in: unicos } }, { projection: { projectId: 1, inactivoDesde: 1 }, session }).toArray();
  const archivados = await db().collection("contratos_anulados").find({ userProjectId: { $in: unicos } }, { session }).toArray();
  const existentes = await db().collection(COLECCION).find({ userProjectId: { $in: unicos } }, { session }).toArray();
  const existente = new Map(existentes.map((e) => [s(e._id), e]));
  // El vínculo: el de la memoria si quien llama lo armó; si no, el de la base con sus contratos rearmados desde la colección.
  const vinculoDe = new Map<string, VinculoEnMemoria | null>();
  for (const id of unicos) {
    const enBase = vinculosDeLaBase.find((v) => s(v._id) === s(id));
    const memoria = enMemoria[s(id)];
    if (memoria) {
      if (!enBase) throw new ErrorDeContrato("El vínculo ya no existe.", 409);
      const claves = memoria.contracts.map((c) => s(c.contratoKey));
      if (new Set(claves).size !== claves.length || memoria.contracts.some((c) => !esObjectId(c.contratoKey))) {
        throw new ErrorDeContrato("Hay contratos sin clave válida o con clave repetida.", 409);
      }
      vinculoDe.set(s(id), { ...memoria, projectId: enBase.projectId, inactivoDesde: enBase.inactivoDesde });
      continue;
    }
    if (!enBase) {
      if (existentes.some((e) => s(e.userProjectId) === s(id) && e.estadoContrato !== "ANULADO")) {
        throw new ErrorDeContrato("No se pueden borrar contratos al eliminar un vínculo con historia.", 409);
      }
      vinculoDe.set(s(id), null);
      continue;
    }
    const suyos = existentes.filter((e) => s(e.userProjectId) === s(id)).sort((a, b) => (a.posicion ?? 0) - (b.posicion ?? 0));
    vinculoDe.set(s(id), { projectId: enBase.projectId, inactivoDesde: enBase.inactivoDesde, contracts: suyos.map(comoElementoDelArray) });
  }
  const proyectos = [...new Set([...[...vinculoDe.values()].map((v) => s(v?.projectId)), ...archivados.map((a) => s(a.projectId))])].filter((id) => mongoose.Types.ObjectId.isValid(id));
  const tenantDe = new Map((await db().collection("projects").find({ _id: { $in: proyectos.map((id) => new mongoose.Types.ObjectId(id)) } }, { projection: { tenantId: 1 }, session }).toArray()).map((p) => [s(p._id), p.tenantId ?? null]));

  const ops: any[] = [];
  const esperadas = new Set<string>();
  for (const id of unicos) {
    const docs = contratosDelVinculo(id, vinculoDe.get(s(id)) ?? null, archivados.filter((a) => s(a.userProjectId) === s(id)) as unknown as Anulado[], (p) => tenantDe.get(s(p)) ?? null, contextoActual, esObjectId);
    for (const [clave, d] of docs) {
      esperadas.add(clave);
      const e = existente.get(clave);
      // Un anulado sin archivo, rearmado desde la colección, no tiene de dónde salir: se queda como está (sólo la marca de su vínculo se actualiza).
      const sinArchivo = !!e && e.estadoContrato === "ANULADO" && !enMemoria[s(id)] && !archivados.some((a) => s(a.contratoKey) === clave);
      let nuevo: Record<string, unknown> = d;
      if (sinArchivo) {
        nuevo = { ...e };
        if (vinculoDe.get(s(id))?.inactivoDesde) nuevo.vinculoInactivo = true;
        else delete nuevo.vinculoInactivo;
      }
      if (!e) ops.push({ insertOne: { document: nuevo } });
      else if (canonico(e) !== canonico(nuevo)) {
        if (s(e.userProjectId) !== s(id) || (e.estadoContrato === "ANULADO" && nuevo.estadoContrato !== "ANULADO")) {
          throw new ErrorDeContrato("El contrato ya está anulado o pertenece a otro vínculo.", 409);
        }
        ops.push({ replaceOne: { filter: { _id: nuevo._id, userProjectId: id }, replacement: nuevo } });
      }
    }
  }
  const sobrantes = existentes.filter((e) => !esperadas.has(s(e._id)));
  for (const e of sobrantes) ops.push({ deleteOne: { filter: { _id: e._id, userProjectId: e.userProjectId } } });
  // `ignoreUndefined`: lo que quedó `undefined` en un contrato no se escribe (ni como `null`), como en un `$set` de Mongoose.
  if (ops.length) await db().collection(COLECCION).bulkWrite(ops, { ordered: false, session, ignoreUndefined: true });
  return { escritos: ops.length - sobrantes.length, borrados: sobrantes.length };
}

/** ¿El update toca los contratos? (una ruta de `contracts`). */
function tocaContratos(update: any): boolean {
  if (!update) return false;
  const lista = Array.isArray(update) ? update : [update];
  return lista.some((u) => Object.entries(u ?? {}).some(([op, valor]) => (op.startsWith("$") ? Object.keys((valor as any) ?? {}) : [op]).some((campo) => campo === "contracts" || campo.startsWith("contracts."))));
}

/** ¿El update cambia el proyecto del vínculo? Cambia el tenant de sus contratos. */
function tocaElProyecto(update: any): boolean {
  if (!update) return false;
  const lista = Array.isArray(update) ? update : [update];
  return lista.some((u) => Object.entries(u ?? {}).some(([op, valor]) => (op.startsWith("$") ? Object.keys((valor as any) ?? {}) : [op]).some((campo) => campo === "projectId")));
}

/*
  Funciones y no constantes: `UserProject` instala sus ganchos al cargarse, y por el import circular
  (`contratosDeVinculos` → `UserProject` → acá) puede hacerlo antes de que este módulo termine de
  evaluarse. Una constante todavía no existiría en ese momento; una función declarada, sí.
*/
function ESCRITURAS() { return ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne"]; }
function BORRADOS() { return ["deleteOne", "deleteMany", "findOneAndDelete"]; }
const pendientes = new WeakMap<object, unknown[]>();
const sesionDe = (q: any) => q.getOptions()?.session ?? null;

/**
 * Las consultas del servicio de escritura (`inactivarVinculo` en `escrituraContratos.ts`): sincronizan
 * ellas mismas, en su transacción, así que los ganchos no las repiten.
 */
export const consultasDelServicio = new WeakSet<object>();

/** Un error que dice qué hacer en cambio: escribir por consulta rutas de `contracts` ya no es posible. */
export class EscrituraDeContratosPorConsulta extends Error {
  constructor() {
    super("Los contratos ya no se escriben en `users_&_projects.contracts[]`: escribirlos con `services/escrituraContratos.ts` (la colección `contratos` es la fuente).");
    this.name = "EscrituraDeContratosPorConsulta";
  }
}

/**
 * Engancha en `UserProject` lo que deja `contratos` al día. Tiene que instalarse DESPUÉS de los demás
 * ganchos de guardar (la auditoría): toma el array como queda al final.
 */
export function instalarContratosAlDia(schema: Schema): void {
  schema.pre("save", async function (this: any) {
    // Los contratos de la memoria valen sólo si el vínculo se cargó con todos (o es nuevo): un vínculo leído
    // sin ellos, o con algunos campos, no sabe cuáles son (ver `contratosEnLaCarga.ts`).
    const conContratos = this.isNew || this.$locals.contratosCargados === "todos";
    if (!conContratos && this.isModified("contracts")) throw new Error("No se pueden escribir los contratos de un vínculo que se leyó sin todos ellos: cargarlo entero.");
    this.$locals.contratosASincronizar = this.isNew || this.isModified("contracts") || this.isModified("projectId") || this.isModified("inactivoDesde");
    const escribir = this.isNew || this.isModified("contracts");
    if (escribir && !this.isNew) {
      // El asistente y la anulación pueden haber cargado el documento ANTES de la transacción.
      // Un guardado viejo no debe eliminar altas posteriores ni deshacer ediciones o anulaciones.
      const actuales = await contratosPorVinculo([this._id], "todos", { session: this.$session() });
      const originales = this.$locals.contratosAlCargar;
      if (canonico({ lista: actuales.get(s(this._id)) }) !== canonico({ lista: originales })) {
        throw new ErrorDeContrato("Los contratos cambiaron mientras se editaba el vínculo. Volvé a abrirlo.", 409);
      }
      // Dos altas simultáneas con claves distintas deben disputar la misma escritura del vínculo.
      this.increment();
    }
    this.$locals.contratosDeLaMemoria = escribir;
    // El array como queda, con la clave y el estado que le pusieron los ganchos de antes y el esquema aplicado
    // (los valores por defecto), como cuando se guardaba el array. Sólo se escribe lo que difiere de la colección.
    this.$locals.contratosParaEscribir = escribir ? ((this.toObject({ depopulate: true, virtuals: false }).contracts ?? []) as Record<string, any>[]) : undefined;
    this.$locals.contratosSubdocumentos = this._doc.contracts;
    // El documento del vínculo se guarda SIN el array: ni lo nuevo ni lo modificado llegan a la base.
    for (const ruta of this.modifiedPaths().filter((p: string) => p === "contracts" || p.startsWith("contracts."))) this.unmarkModified(ruta);
    if (this.isNew) delete this._doc.contracts;
  });
  schema.post("save", async function (this: any) {
    // Vuelve a la memoria lo que no se guardó: quien llamó sigue leyendo `vinculo.contracts`.
    const subdocumentos = this.$locals.contratosSubdocumentos;
    if (subdocumentos !== undefined) {
      this._doc.contracts = subdocumentos;
      for (const c of subdocumentos ?? []) if (c && typeof c === "object" && "$isNew" in c) c.$isNew = false;
    }
    const { contratosASincronizar: sincronizar, contratosDeLaMemoria: deLaMemoria, contratosParaEscribir: contracts } = this.$locals;
    this.$locals.contratosASincronizar = false;
    this.$locals.contratosParaEscribir = undefined;
    this.$locals.contratosSubdocumentos = undefined;
    if (!sincronizar) return;
    await sincronizarContratosDeVinculos([this._id], { session: this.$session(), ...(deLaMemoria ? { enMemoria: { [s(this._id)]: { projectId: this.projectId, contracts: contracts!, inactivoDesde: this.inactivoDesde } } } : {}) });
    if (deLaMemoria) {
      this.$locals.contratosCargados = "todos";
      // La colección normaliza fechas y lápidas. Usar su representación si se vuelve a guardar el mismo documento.
      this.$locals.contratosAlCargar = (await contratosPorVinculo([this._id], "todos", { session: this.$session() })).get(s(this._id));
    }
  });
  schema.pre("insertMany", function () {
    throw new EscrituraDeContratosPorConsulta();
  });
  // Por consulta: los contratos no se tocan (error); el proyecto sí cambia el tenant de sus contratos.
  schema.pre(ESCRITURAS() as any, { document: false, query: true }, async function (this: any) {
    if (consultasDelServicio.has(this)) return;
    if (tocaContratos(this.getUpdate())) throw new EscrituraDeContratosPorConsulta();
    if (!tocaElProyecto(this.getUpdate())) return;
    // Con los inactivos: la escritura también los toca (ver `vinculosInactivos.ts`).
    const ids = (await conInactivos(this.model.find(this.getFilter())).select("_id").session(sesionDe(this)).lean()).map((d: any) => d._id);
    pendientes.set(this, ids);
  });
  schema.post(ESCRITURAS() as any, { document: false, query: true }, async function (this: any, resultado: any) {
    const ids = pendientes.get(this);
    if (!ids) return;
    pendientes.delete(this);
    if (resultado?.upsertedId) ids.push(resultado.upsertedId);
    await sincronizarContratosDeVinculos(ids, { session: sesionDe(this) });
  });
  schema.pre(BORRADOS() as any, { document: false, query: true }, async function (this: any) {
    pendientes.set(this, (await conInactivos(this.model.find(this.getFilter())).select("_id").session(sesionDe(this)).lean()).map((d: any) => d._id));
  });
  schema.post(BORRADOS() as any, { document: false, query: true }, async function (this: any) {
    const ids = pendientes.get(this);
    pendientes.delete(this);
    if (ids?.length) await sincronizarContratosDeVinculos(ids, { session: sesionDe(this) });
  });
  // `documento.deleteOne()`: el borrado del vínculo (`eliminarVinculo`).
  schema.post("deleteOne", { document: true, query: false }, async function (this: any) {
    await sincronizarContratosDeVinculos([this._id], { session: this.$session() });
  });
}

/** Engancha la sincronización en `ContratoAnulado`: archivar un anulado cambia el documento de su contrato. */
export function instalarContratosAlDiaEnAnulados(schema: Schema): void {
  schema.post("save", async function (this: any) {
    await sincronizarContratosDeVinculos([this.userProjectId], { session: this.$session() });
  });
  schema.pre(BORRADOS() as any, { document: false, query: true }, async function (this: any) {
    pendientes.set(this, (await this.model.find(this.getFilter()).select("userProjectId").session(sesionDe(this)).lean()).map((d: any) => d.userProjectId));
  });
  schema.post(BORRADOS() as any, { document: false, query: true }, async function (this: any) {
    const ids = pendientes.get(this);
    pendientes.delete(this);
    if (ids?.length) await sincronizarContratosDeVinculos(ids, { session: sesionDe(this) });
  });
}
