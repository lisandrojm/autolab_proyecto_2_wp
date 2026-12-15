import mongoose, { type ClientSession, type Schema } from "mongoose";
import { conInactivos } from "./vinculosInactivos.js";
import { contratosDelVinculo, type Anulado, type Contexto } from "../compartido/contratoComoDocumento.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * `contratos` AL DÍA DURANTE LA TRANSICIÓN (D3)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Mientras la aplicación siga escribiendo los contratos en `users_&_projects.contracts[]`, cada
 * escritura se refleja en la colección `contratos` desde acá, con la misma transformación que el
 * migrador (`compartido/contratoComoDocumento.ts`). Así los lectores pueden pasar a `contratos` de a uno.
 *
 * Trabaja por vínculo: arma los documentos que el vínculo tiene que tener (los de su array, y sus
 * anulados archivados) y escribe sólo la diferencia; lo que ya no corresponde se saca. Eso cubre también
 * el vínculo que se borra al anular su último contrato: quedan sólo sus anulados, con `vinculoEliminado`.
 *
 * Lo disparan los hooks de `UserProject` (guardar, actualizar y borrar, también el borrado de un documento
 * suelto), los de `ContratoAnulado` (archivar un anulado) y `escribirContratosAuditado`, que usan los
 * scripts que escriben con el driver. Dentro de una transacción, escribe en la misma sesión.
 *
 * No hace nada hasta que exista la colección `contratos` de personas: la crea el migrador
 * (`herramientas-bd/extraer-contratos.mts`), que además reconcilia lo que se haya escapado (por ejemplo,
 * un cambio en el catálogo de tipos o en una plantilla, que puede cambiar `tipoContratoId`).
 *
 * Si sincronizar falla, la escritura ya ocurrió: se avisa en el log y no se rompe la operación.
 * Cuando todos los escritores pasen a `contratos`, esto se borra.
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

/** Deja en `contratos` lo que tienen que tener estos vínculos. Devuelve cuánto escribió y borró. */
export async function sincronizarContratosDeVinculos(ids: unknown[], opciones: { session?: ClientSession | null } = {}): Promise<{ escritos: number; borrados: number }> {
  const unicos = [...new Set(ids.map(s))].filter((id) => mongoose.Types.ObjectId.isValid(id)).map((id) => new mongoose.Types.ObjectId(id));
  if (!unicos.length || !(await activa())) return { escritos: 0, borrados: 0 };
  const session = opciones.session ?? undefined;
  const contextoActual = await ctx();
  const [vinculos, archivados, existentes] = await Promise.all([
    db().collection("users_&_projects").find({ _id: { $in: unicos } }, { projection: { projectId: 1, contracts: 1, inactivoDesde: 1 }, session }).toArray(),
    db().collection("contratos_anulados").find({ userProjectId: { $in: unicos } }, { session }).toArray(),
    db().collection(COLECCION).find({ userProjectId: { $in: unicos } }, { session }).toArray(),
  ]);
  const proyectos = [...new Set([...vinculos.map((v) => s(v.projectId)), ...archivados.map((a) => s(a.projectId))])].filter((id) => mongoose.Types.ObjectId.isValid(id));
  const tenantDe = new Map((await db().collection("projects").find({ _id: { $in: proyectos.map((id) => new mongoose.Types.ObjectId(id)) } }, { projection: { tenantId: 1 }, session }).toArray()).map((p) => [s(p._id), p.tenantId ?? null]));
  const vinculoDe = new Map(vinculos.map((v) => [s(v._id), v]));
  const existente = new Map(existentes.map((e) => [s(e._id), e]));

  const ops: any[] = [];
  const esperadas = new Set<string>();
  for (const id of unicos) {
    const docs = contratosDelVinculo(id, (vinculoDe.get(s(id)) as any) ?? null, archivados.filter((a) => s(a.userProjectId) === s(id)) as unknown as Anulado[], (p) => tenantDe.get(s(p)) ?? null, contextoActual, esObjectId);
    for (const [clave, d] of docs) {
      esperadas.add(clave);
      const e = existente.get(clave);
      if (!e || canonico(e) !== canonico(d)) ops.push({ replaceOne: { filter: { _id: d._id }, replacement: d, upsert: true } });
    }
  }
  const sobrantes = existentes.filter((e) => !esperadas.has(s(e._id)));
  for (const e of sobrantes) ops.push({ deleteOne: { filter: { _id: e._id, userProjectId: e.userProjectId } } });
  if (ops.length) await db().collection(COLECCION).bulkWrite(ops, { ordered: false, session });
  return { escritos: ops.length - sobrantes.length, borrados: sobrantes.length };
}

/** Lo mismo, sin romper la operación que lo dispara si falla. */
export async function contratosAlDia(ids: unknown[], session?: ClientSession | null): Promise<void> {
  try {
    await sincronizarContratosDeVinculos(ids, { session: session ?? null });
  } catch (err: any) {
    console.error(`[CONTRATOS] ✖ No se pudo reflejar en \`contratos\` la escritura de ${ids.length} vínculo(s): ${err?.message || err}. Lo reconcilia herramientas-bd/extraer-contratos.mts.`);
  }
}

/** ¿El update toca los contratos o el proyecto del vínculo? */
function tocaContratos(update: any): boolean {
  if (!update) return false;
  const lista = Array.isArray(update) ? update : [update];
  return lista.some((u) => Object.entries(u ?? {}).some(([op, valor]) => (op.startsWith("$") ? Object.keys((valor as any) ?? {}) : [op]).some((campo) => campo === "contracts" || campo.startsWith("contracts.") || campo === "projectId")));
}

const ESCRITURAS = ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne"] as const;
const BORRADOS = ["deleteOne", "deleteMany", "findOneAndDelete"] as const;
const pendientes = new WeakMap<object, unknown[]>();
const sesionDe = (q: any) => q.getOptions()?.session ?? null;

/**
 * Las consultas del servicio de escritura (`actualizarContratos` en `escrituraContratos.ts`): sincroniza
 * él mismo, en su transacción y sin tragarse el error, así que los ganchos no las repiten.
 */
export const consultasDelServicio = new WeakSet<object>();

/** Engancha la sincronización en `UserProject`. */
export function instalarContratosAlDia(schema: Schema): void {
  schema.pre("save", function (this: any) {
    this.$locals.contratosASincronizar = this.isNew || this.isModified("contracts") || this.isModified("projectId");
  });
  schema.post("save", async function (this: any) {
    // El servicio de escritura (`escrituraContratos.ts`) sincroniza él mismo, y un error suyo deshace todo.
    if (this.$locals.contratosASincronizar && !this.$locals.contratosLosEscribeElServicio) await contratosAlDia([this._id], this.$session());
  });
  schema.post("insertMany", async function (docs: any[]) {
    await contratosAlDia((docs ?? []).map((d) => d._id), null);
  });
  schema.pre(ESCRITURAS as any, { document: false, query: true }, async function (this: any) {
    if (consultasDelServicio.has(this) || !tocaContratos(this.getUpdate())) return;
    // Con los inactivos: la escritura también los toca (ver `vinculosInactivos.ts`).
    const ids = (await conInactivos(this.model.find(this.getFilter())).select("_id").session(sesionDe(this)).lean()).map((d: any) => d._id);
    pendientes.set(this, ids);
  });
  schema.post(ESCRITURAS as any, { document: false, query: true }, async function (this: any, resultado: any) {
    const ids = pendientes.get(this);
    if (!ids) return;
    pendientes.delete(this);
    if (resultado?.upsertedId) ids.push(resultado.upsertedId);
    await contratosAlDia(ids, sesionDe(this));
  });
  schema.pre(BORRADOS as any, { document: false, query: true }, async function (this: any) {
    pendientes.set(this, (await conInactivos(this.model.find(this.getFilter())).select("_id").session(sesionDe(this)).lean()).map((d: any) => d._id));
  });
  schema.post(BORRADOS as any, { document: false, query: true }, async function (this: any) {
    const ids = pendientes.get(this);
    pendientes.delete(this);
    if (ids?.length) await contratosAlDia(ids, sesionDe(this));
  });
  // `documento.deleteOne()`: el borrado del vínculo al anular su último contrato (`eliminarVinculo`).
  schema.post("deleteOne", { document: true, query: false }, async function (this: any) {
    await contratosAlDia([this._id], this.$session());
  });
}

/** Engancha la sincronización en `ContratoAnulado`: archivar un anulado cambia el documento de su contrato. */
export function instalarContratosAlDiaEnAnulados(schema: Schema): void {
  schema.post("save", async function (this: any) {
    await contratosAlDia([this.userProjectId], this.$session());
  });
  schema.pre(BORRADOS as any, { document: false, query: true }, async function (this: any) {
    pendientes.set(this, (await this.model.find(this.getFilter()).select("userProjectId").session(sesionDe(this)).lean()).map((d: any) => d.userProjectId));
  });
  schema.post(BORRADOS as any, { document: false, query: true }, async function (this: any) {
    const ids = pendientes.get(this);
    pendientes.delete(this);
    if (ids?.length) await contratosAlDia(ids, sesionDe(this));
  });
}
