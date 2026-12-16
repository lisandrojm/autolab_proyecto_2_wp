import { Types, type ClientSession, type PipelineStage } from "mongoose";
import { Contrato } from "../models/Contrato.js";
import UserProject from "../models/UserProject.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * LOS CONTRATOS DE CADA VÍNCULO, DESDE LA COLECCIÓN `contratos` (D3)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Para pasar los lectores del array `users_&_projects.contracts[]` a la colección sin cambiar lo que
 * reciben: los contratos de cada vínculo, en el orden del array (`posicion`) y sólo con los campos
 * pedidos, como los daba una proyección `contracts.<campo>`.
 *
 * Dos diferencias con el array, las mismas que tiene la colección:
 *  - Las fechas de alta y de baja son «AAAA-MM-DD» o `null` (en el array hay también «…T00:00:00.000Z»
 *    y cadenas vacías). Interpretadas con `fechaISO` o como instante, dan el mismo día.
 *  - En el array, un contrato anulado es una LÁPIDA: `contratoKey`, `estadoContrato: "ANULADO"`,
 *    `anulacion` y los valores vacíos que el esquema le pone al guardarla. En la colección está el
 *    contrato entero. Acá se devuelve como lápida, para que nadie cuente fechas, empresas o roles de un
 *    contrato que no existió. En la lectura por vínculos (`contratosPorVinculo`) es la lápida como se
 *    guardaba, con sus valores vacíos; en la agregación (`contratosComoArray`), sólo `contratoKey`,
 *    `estadoContrato` y `posicion`. `anulacion` sólo viene con `"todos"` (ver abajo).
 *
 * `contratoKey` es el `_id` del documento; `posicion`, su lugar en el array.
 *
 * Con `"todos"` en lugar de una lista de campos, cada contrato llega ENTERO, como estaba en el array: lo
 * que guarda la colección menos lo que agrega ella (`userProjectId`, `tenantId`, `posicion`,
 * `tipoContratoId`). Es lo que hace falta donde el contrato viaja al frontend y puede volver al guardarse.
 * Un anulado llega como lápida con `anulacion` (cuándo, quién y por qué), sin las claves de FRAME que
 * guarda la lápida del array (`claveFrame`, `claveIdentidad`), que sólo usaba la importación de FRAME.
 */

/** Lo que conserva un anulado: lo que tiene la lápida del array, más su posición. */
const DE_LA_LAPIDA = new Set(["contratoKey", "estadoContrato", "posicion"]);

const sinRepetir = (campos: string[]) => [...new Set(campos)];

/**
 * Los campos pedidos que un elemento del array podía tener. Lo que agrega la colección (`_id`, que es
 * la clave, `userProjectId`…) no estaba en el array y no se devuelve aunque se pida; `posicion` sí, a
 * propósito. Ejemplo: las filas de Contratos piden `_id` y en el array nunca existió.
 */
const delArray = (campos: string[]) => sinRepetir(campos).filter((c) => c === "posicion" || !DE_LA_COLECCION.has(c));

/** Los campos pedidos, o `"todos"`: el contrato entero, como estaba en el array. */
export type CamposDeContrato = string[] | "todos";

/** Lo que agrega la colección y no estaba en el array. */
const DE_LA_COLECCION = new Set(["_id", "userProjectId", "tenantId", "posicion", "tipoContratoId", "vinculoInactivo", "vinculoEliminado", "migracion"]);

/** Una lápida como se guardaba en el array: con los valores vacíos que el esquema le pone al guardarla. */
const lapidaGuardada = (lapida: Record<string, unknown>): Record<string, any> => (UserProject.hydrate({ contracts: [lapida] }, { contracts: 1 }) as any).contracts[0].toObject();

/** Un documento de la colección como estaba entero en el array (ver arriba). */
function enteroComoEnElArray(doc: Record<string, any>): Record<string, unknown> {
  if (doc.estadoContrato === "ANULADO") {
    const a = doc.anulacion ?? {};
    return lapidaGuardada({ contratoKey: doc._id, estadoContrato: "ANULADO", anulacion: { el: a.el ?? null, por: a.por ?? null, porNombre: a.porNombre ?? "", motivo: a.motivo ?? "" } });
  }
  const salida: Record<string, unknown> = { contratoKey: doc._id };
  for (const [k, v] of Object.entries(doc)) if (!DE_LA_COLECCION.has(k)) salida[k] = v;
  return salida;
}

/**
 * Etapas de agregación sobre `users_&_projects` que dejan en `contracts` los contratos del vínculo, desde
 * la colección. Conviene proyectar antes sólo lo que se use del vínculo: `contracts` se reemplaza.
 *
 * Un `$lookup` simple (usa el índice `{userProjectId, posicion}`) y el orden con `$sortArray`: un
 * `$lookup` con subconsulta corre una consulta por vínculo y en un proyecto de 1.281 vínculos tardaba
 * 130 ms contra 30 (medido en la réplica local, 11/12/2026).
 */
export function contratosComoArray(campos: string[]): PipelineStage[] {
  const pedidos = delArray(campos);
  const valor = (campo: string) => (campo === "contratoKey" ? "$$c._id" : `$$c.${campo}`);
  const objeto = (lista: string[]) => (lista.length ? Object.fromEntries(lista.map((c) => [c, valor(c)])) : { $literal: {} });
  return [
    { $lookup: { from: Contrato.collection.collectionName, localField: "_id", foreignField: "userProjectId", as: "contracts" } },
    {
      $addFields: {
        contracts: {
          $map: {
            input: { $sortArray: { input: "$contracts", sortBy: { posicion: 1 } } },
            as: "c",
            in: { $cond: [{ $eq: ["$$c.estadoContrato", "ANULADO"] }, objeto(pedidos.filter((c) => DE_LA_LAPIDA.has(c))), objeto(pedidos)] },
          },
        },
      },
    },
  ];
}

/** Un documento de la colección con la forma de su elemento del array (ver arriba). */
function comoEnElArray(doc: Record<string, any>, campos: string[]): Record<string, unknown> {
  const lapida = doc.estadoContrato === "ANULADO" ? lapidaGuardada({ contratoKey: doc._id, estadoContrato: "ANULADO" }) : null;
  const salida: Record<string, unknown> = {};
  for (const campo of campos) {
    const v = campo === "posicion" ? doc.posicion : lapida ? lapida[campo] : campo === "contratoKey" ? doc._id : doc[campo];
    if (v !== undefined) salida[campo] = v;
  }
  return salida;
}

/**
 * Los contratos de cada vínculo, en el orden del array y con los campos pedidos. Un vínculo sin contratos da `[]`.
 * Con `session`, se lee dentro de esa transacción (ve lo que ella escribió).
 */
export async function contratosPorVinculo(vinculoIds: unknown[], campos: CamposDeContrato, opciones: { session?: ClientSession | null } = {}): Promise<Map<string, Record<string, unknown>[]>> {
  const ids = sinRepetir(vinculoIds.map(String)).filter((id) => Types.ObjectId.isValid(id));
  const resultado = new Map<string, Record<string, unknown>[]>(ids.map((id) => [id, []]));
  if (!ids.length) return resultado;
  const filtro = { userProjectId: { $in: ids.map((id) => new Types.ObjectId(id)) } };
  const session = opciones.session ?? null;
  if (campos === "todos") {
    const docs: any[] = await Contrato.find(filtro).sort({ userProjectId: 1, posicion: 1 }).session(session).lean();
    for (const d of docs) resultado.get(String(d.userProjectId))?.push(enteroComoEnElArray(d));
    return resultado;
  }
  const pedidos = delArray(campos);
  const proyeccion: Record<string, 1> = { userProjectId: 1, posicion: 1, estadoContrato: 1 };
  for (const c of pedidos) if (c !== "contratoKey") proyeccion[c] = 1;
  const docs: any[] = await Contrato.find(filtro, proyeccion).sort({ userProjectId: 1, posicion: 1 }).session(session).lean();
  for (const d of docs) resultado.get(String(d.userProjectId))?.push(comoEnElArray(d, pedidos));
  return resultado;
}

/** Pone en `contracts` de cada vínculo (objetos planos con `_id`) sus contratos de la colección. */
export async function conContratos<T extends { _id: unknown; contracts?: unknown }>(vinculos: T[], campos: CamposDeContrato, opciones: { session?: ClientSession | null } = {}): Promise<T[]> {
  const porVinculo = await contratosPorVinculo(
    vinculos.map((v) => v._id),
    campos,
    opciones,
  );
  for (const v of vinculos) v.contracts = porVinculo.get(String(v._id)) ?? [];
  return vinculos;
}

/**
 * Los vínculos con algún contrato que cumple `filtro` (sobre la colección), para acotar una consulta de
 * vínculos como lo hacía un `$elemMatch` sobre el array. Los anulados no cuentan: en el array eran
 * lápidas, sin los campos que se filtran. No sirve para un filtro que una lápida cumpliría con sus
 * valores vacíos (por ejemplo, `obraSocialId: null`).
 */
export async function vinculosConContrato(filtro: Record<string, unknown>, opciones: { conInactivos?: boolean } = {}): Promise<Types.ObjectId[]> {
  // `vinculoInactivo` en el filtro, aunque dé todo: el modelo no agrega su filtro por defecto si la consulta lo nombra.
  return (await Contrato.distinct("userProjectId", { $and: [filtro, { estadoContrato: { $ne: "ANULADO" } }], ...(opciones.conInactivos ? { vinculoInactivo: { $in: [true, false, null] } } : {}) })) as Types.ObjectId[];
}

/**
 * Los valores distintos de un campo en los contratos de los vínculos que cumplen `filtroVinculos`, como
 * `UserProject.distinct("contracts.<campo>", filtroVinculos)` sobre el array. Sin los anulados: en el
 * array eran lápidas, sin el campo.
 */
export async function distinctEnContratos(campo: string, filtroVinculos: Record<string, unknown>): Promise<unknown[]> {
  const vinculos = await UserProject.find(filtroVinculos).distinct("_id");
  return Contrato.distinct(campo, { userProjectId: { $in: vinculos }, estadoContrato: { $ne: "ANULADO" } });
}

/**
 * Para los scripts: el vínculo (documento crudo, como lo da el driver) que tiene el contrato de esa clave, con
 * `contracts` armado desde la colección `contratos` (el array ya no existe). `null` si no hay contrato o
 * vínculo.
 */
export async function vinculoDelContrato(clave: unknown): Promise<any | null> {
  const contrato = await Contrato.collection.findOne({ _id: new Types.ObjectId(String(clave)) }, { projection: { userProjectId: 1 } });
  if (!contrato) return null;
  const vinculo: any = await UserProject.collection.findOne({ _id: contrato.userProjectId });
  if (!vinculo) return null;
  await conContratos([vinculo], "todos");
  return vinculo;
}
