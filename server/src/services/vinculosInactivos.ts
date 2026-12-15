import type { Schema } from "mongoose";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * VÍNCULOS INACTIVOS (D3, paso 4; propuesta §3.3 y §9.2)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Al anular el último contrato que quedaba sin anular, el vínculo persona-proyecto ya no se borra: queda
 * INACTIVO (`inactivoDesde`), con su `_id` y sus lápidas. Lo que apunta a él (el archivo de anulados,
 * documentos, ARCA, recibos) sigue encontrándolo. Si la persona vuelve al proyecto, se reactiva el mismo
 * vínculo (ver `guardarVinculo` y `agregarContratos` en `escrituraContratos.ts`).
 *
 * SEGURO POR DEFECTO. Hay casi 200 lecturas de vínculos, y todas se escribieron cuando un vínculo sin
 * contratos vivos directamente no existía. Por eso el modelo agrega `inactivoDesde: null` a toda lectura
 * que ENUMERA vínculos (por proyecto, por persona, por contrato): el equipo operativo, los conteos y los
 * listados siguen viendo lo mismo que antes. No lo agrega:
 *  - a una búsqueda por `_id` (`findById`, `populate`, `_id: {$in}`): es una referencia, e histórica;
 *  - a una consulta que ya habla de `inactivoDesde`;
 *  - a una marcada con `conInactivos`: el historial, y quien busca el vínculo para reactivarlo.
 * Las escrituras no se filtran: apuntan a lo que apuntan.
 *
 * LOS CONTRATOS, IGUAL. Un vínculo inactivo puede tener contratos vivos: los de alguien a quien se sacó
 * del equipo (antes se borraban con el vínculo). En la colección `contratos` llevan `vinculoInactivo`, y
 * el modelo `Contrato` los deja fuera de las lecturas que enumeran (usos de un catálogo, por vencer,
 * solapamientos). No los saca de una lectura por `_id` ni por `userProjectId`: ésas ya parten de un
 * vínculo elegido (el historial lee los contratos de los vínculos inactivos de la persona por ahí).
 */

const marcadas = new WeakSet<object>();

/** Que esta consulta o agregación de vínculos vea también los inactivos. Devuelve la misma consulta. */
export function conInactivos<T extends object>(consulta: T): T {
  marcadas.add(consulta);
  return consulta;
}

/** El filtro de los vínculos activos, para quien consulta la colección cruda o arma un `$lookup`. */
export const SOLO_ACTIVOS = Object.freeze({ inactivoDesde: null });
/** El de los contratos de vínculos activos, en la colección `contratos` (nuevo cada vez: mongoose castea en el lugar). */
export const soloDeVinculosActivos = () => ({ vinculoInactivo: { $ne: true } });

const LECTURAS = ["find", "findOne", "countDocuments", "distinct"] as const;

/** Agrega el filtro a las lecturas del modelo, salvo las marcadas y las que ya nombran alguno de `pasan`. */
function instalarFiltroPorDefecto(schema: Schema, filtro: () => Record<string, unknown>, pasan: string[]): void {
  const dejaPasar = (f: Record<string, unknown> | undefined) => !!f && pasan.some((k) => k in f);
  schema.pre(LECTURAS as any, { document: false, query: true }, function (this: any) {
    if (marcadas.has(this) || dejaPasar(this.getFilter())) return;
    this.where(filtro());
  });
  schema.pre("aggregate", function (this: any) {
    if (marcadas.has(this) || dejaPasar(this.pipeline()[0]?.$match)) return;
    this.pipeline().unshift({ $match: filtro() });
  });
}

/** Engancha el filtro por defecto en `UserProject`. */
export function instalarVinculosInactivos(schema: Schema): void {
  instalarFiltroPorDefecto(schema, () => ({ ...SOLO_ACTIVOS }), ["_id", "inactivoDesde"]);
}

/** Engancha el filtro por defecto en `Contrato` (la colección `contratos`). */
export function instalarContratosDeVinculosInactivos(schema: Schema): void {
  instalarFiltroPorDefecto(schema, soloDeVinculosActivos, ["_id", "userProjectId", "vinculoInactivo"]);
}
