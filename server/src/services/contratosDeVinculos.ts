import { Types, type PipelineStage } from "mongoose";
import { Contrato } from "../models/Contrato.js";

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
 *  - En el array, un contrato anulado es una LÁPIDA: sólo `contratoKey`, `estadoContrato: "ANULADO"` y
 *    `anulacion`. En la colección está el contrato entero. Acá se devuelve como lápida (de lo pedido,
 *    sólo `contratoKey`, `estadoContrato` y `posicion`), para que nadie cuente fechas, empresas o roles
 *    de un contrato que no existió. `anulacion` no se ofrece: la de la colección viene del archivo y
 *    no tiene las claves de FRAME que guarda la lápida.
 *
 * `contratoKey` es el `_id` del documento; `posicion`, su lugar en el array.
 */

/** Lo que conserva un anulado: lo que tiene la lápida del array, más su posición. */
const DE_LA_LAPIDA = new Set(["contratoKey", "estadoContrato", "posicion"]);

const sinRepetir = (campos: string[]) => [...new Set(campos)];

/**
 * Etapas de agregación sobre `users_&_projects` que dejan en `contracts` los contratos del vínculo, desde
 * la colección. Conviene proyectar antes sólo lo que se use del vínculo: `contracts` se reemplaza.
 *
 * Un `$lookup` simple (usa el índice `{userProjectId, posicion}`) y el orden con `$sortArray`: un
 * `$lookup` con subconsulta corre una consulta por vínculo y en un proyecto de 1.281 vínculos tardaba
 * 130 ms contra 30 (medido en la réplica local, 11/12/2026).
 */
export function contratosComoArray(campos: string[]): PipelineStage[] {
  const pedidos = sinRepetir(campos);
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
  const anulado = doc.estadoContrato === "ANULADO";
  const salida: Record<string, unknown> = {};
  for (const campo of campos) {
    if (anulado && !DE_LA_LAPIDA.has(campo)) continue;
    const v = campo === "contratoKey" ? doc._id : doc[campo];
    if (v !== undefined) salida[campo] = v;
  }
  return salida;
}

/** Los contratos de cada vínculo, en el orden del array y con los campos pedidos. Un vínculo sin contratos da `[]`. */
export async function contratosPorVinculo(vinculoIds: unknown[], campos: string[]): Promise<Map<string, Record<string, unknown>[]>> {
  const ids = sinRepetir(vinculoIds.map(String)).filter((id) => Types.ObjectId.isValid(id));
  const resultado = new Map<string, Record<string, unknown>[]>(ids.map((id) => [id, []]));
  if (!ids.length) return resultado;
  const pedidos = sinRepetir(campos);
  const proyeccion: Record<string, 1> = { userProjectId: 1, posicion: 1, estadoContrato: 1 };
  for (const c of pedidos) if (c !== "contratoKey") proyeccion[c] = 1;
  const docs: any[] = await Contrato.find({ userProjectId: { $in: ids.map((id) => new Types.ObjectId(id)) } }, proyeccion)
    .sort({ userProjectId: 1, posicion: 1 })
    .lean();
  for (const d of docs) resultado.get(String(d.userProjectId))?.push(comoEnElArray(d, pedidos));
  return resultado;
}

/** Pone en `contracts` de cada vínculo (objetos planos con `_id`) sus contratos de la colección. */
export async function conContratos<T extends { _id: unknown; contracts?: unknown }>(vinculos: T[], campos: string[]): Promise<T[]> {
  const porVinculo = await contratosPorVinculo(
    vinculos.map((v) => v._id),
    campos,
  );
  for (const v of vinculos) v.contracts = porVinculo.get(String(v._id)) ?? [];
  return vinculos;
}
