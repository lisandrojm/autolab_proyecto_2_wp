/**
 * AUDITORÍA DE CONTRATOS (etapa 3, 19/11/2026; decisiones del usuario del 18/11).
 *
 * El modelo registra los guardados y borrados. El servicio de escritura registra los cambios
 * por consulta, comparando los contratos por clave dentro de la misma transacción.
 * La autoría sale del contexto de auditoría.
 *
 * Los scripts que escriben con el driver (sin Mongoose) no pasan por los hooks: usan
 * `escribirContratosAuditado` (mismo antes/después). El test `test:auditoria-contratos` revisa que
 * ningún script nuevo escriba contratos sin eso.
 *
 * Si falla la auditoría en una transacción, se cancela la escritura completa.
 */
import { Types } from "mongoose";
import { conInactivos } from "./vinculosInactivos.js";
import type { Schema, Collection, ClientSession } from "mongoose";
import { AuditoriaContrato } from "../models/AuditoriaContrato.js";
import { contextoActual } from "../utils/contextoAuditoria.js";
import { diferenciasDeContratos, proyeccionPara, type CamposTocados, type EventoContrato } from "../utils/auditoriaContratos.js";

const oid = (v: any) => (v && Types.ObjectId.isValid(String(v)) ? new Types.ObjectId(String(v)) : null);

/** Guarda los eventos de varios vínculos, en una sola escritura, con el contexto actual. */
export async function registrarEventosDeVarios(lista: { vinculo: { _id: any; projectId?: any; userId?: any }; eventos: EventoContrato[] }[], operacion: string, session?: ClientSession | null): Promise<void> {
  const ctx = contextoActual();
  const el = new Date();
  const filas = lista.flatMap(({ vinculo, eventos }) =>
    eventos.map((e) => ({
      ...e,
      contratoKey: oid(e.contratoKey),
      userProjectId: vinculo._id,
      projectId: oid(vinculo.projectId),
      userId: oid(vinculo.userId),
      el,
      origen: ctx?.origen || "sistema",
      por: ctx?.por,
      detalle: ctx?.detalle || "sin contexto",
      motivo: e.motivo || ctx?.motivo || undefined,
      operacion,
    })),
  );
  if (!filas.length) return;
  try {
    // En la transacción de la escritura, si la hay: si la escritura se deshace, su registro también.
    await AuditoriaContrato.insertMany(filas, { ordered: false, ...(session ? { session } : {}) });
  } catch (err: any) {
    if (session?.inTransaction()) throw err;
    console.error(`[AUDITORIA] ✖ No se pudo registrar ${filas.length} evento(s) (${operacion}): ${err?.message || err}`);
  }
}

/** Lo mismo, para un vínculo. */
export const registrarEventos = (vinculo: { _id: any; projectId?: any; userId?: any }, eventos: EventoContrato[], operacion: string, session?: ClientSession | null) => registrarEventosDeVarios([{ vinculo, eventos }], operacion, session);

/**
 * Para los scripts que escriben con el driver: la misma auditoría que antes (y ahora la colección `contratos`,
 * que es la fuente: el array ya no se escribe). Es parte del servicio de escritura (`escrituraContratos.ts`,
 * `escribirCrudo`), que traduce el `update` de MongoDB a sus operaciones; se importa recién al usarlo porque
 * el modelo importa este archivo y el servicio importa el modelo. `uno` = updateOne.
 */
export async function escribirContratosAuditado(coleccion: Collection, filtro: any, update: any, opciones: any = {}, uno = true) {
  const { escribirCrudo } = await import("./escrituraContratos.js");
  return escribirCrudo(coleccion as any, filtro, update, opciones, uno);
}

const pendientes = new WeakMap<object, { antes: any[]; proy: Record<string, 1>; t: CamposTocados; filtro: any }>();

export function instalarAuditoriaDeContratos(schema: Schema): void {
  // ---- save: el crudo al cargar es el «antes» (referencia, sin copiar: Mongoose arma sus propios subdocumentos).
  schema.pre("init", function (this: any, crudo: any) {
    this.$locals.contratosAlCargar = crudo && "contracts" in crudo ? crudo.contracts || [] : undefined;
  });
  schema.pre("save", function (this: any) {
    if (!this.isNew && !this.isModified("contracts")) {
      this.$locals.auditoriaPendiente = null;
      return;
    }
    const despues = this.toObject({ depopulate: true, virtuals: false }).contracts || [];
    const antes = this.isNew ? [] : this.$locals.contratosAlCargar;
    this.$locals.auditoriaPendiente = diferenciasDeContratos(antes === undefined ? null : antes, despues);
    this.$locals.contratosDespues = despues;
  });
  schema.post("save", async function (this: any) {
    const eventos = this.$locals.auditoriaPendiente;
    this.$locals.auditoriaPendiente = null;
    if (this.$locals.contratosDespues) this.$locals.contratosAlCargar = this.$locals.contratosDespues;
    if (eventos?.length) await registrarEventos(this, eventos, "save", this.$session());
  });

  // ---- updates por query: ya no hay. Un `update` con rutas de `contracts` lo rechaza el modelo (ver
  // `contratosAlDia.ts`) y las operaciones del servicio de escritura registran su auditoría ellas mismas.
  const sesionDe = (q: any) => q.getOptions?.()?.session ?? null;
  const leerConModelo = (modelo: any, sort?: any, session?: any) => (filtro: any, proy: Record<string, 1>, uno: boolean) => {
    // Con los vínculos inactivos: la escritura también los toca (ver `vinculosInactivos.ts`).
    let q = conInactivos(modelo.find(filtro)).select(proy).lean();
    if (session) q = q.session(session);
    if (uno) q = q.sort(sort || {}).limit(1);
    return q.exec();
  };

  // ---- borrados del vínculo: todos sus contratos quedan quitados.
  const borrados = ["deleteOne", "deleteMany", "findOneAndDelete"] as const;
  const proyBorrado = proyeccionPara({ toca: true, todo: false, campos: [] });
  schema.pre(borrados as any, { document: false, query: true }, async function (this: any) {
    const antes = await leerConModelo(this.model, this.getOptions()?.sort, sesionDe(this))(this.getFilter(), proyBorrado, this.op !== "deleteMany");
    if (antes.length) pendientes.set(this, { antes, proy: proyBorrado, t: { toca: true, todo: false, campos: [] }, filtro: this.getFilter() });
  });
  schema.post(borrados as any, { document: false, query: true }, async function (this: any) {
    const p = pendientes.get(this);
    if (!p) return;
    pendientes.delete(this);
    const quedan = new Set((await leerConModelo(this.model, undefined, sesionDe(this))({ _id: { $in: p.antes.map((d) => d._id) } }, { _id: 1 } as any, false)).map((d: any) => String(d._id)));
    const lista = p.antes.filter((a) => !quedan.has(String(a._id))).map((a) => ({ vinculo: a, eventos: diferenciasDeContratos(a.contracts || [], null, { motivoQuitado: "vínculo eliminado" }) }));
    await registrarEventosDeVarios(lista, this.op, sesionDe(this));
  });
}

