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
 */

const marcadas = new WeakSet<object>();

/** Que esta consulta o agregación de vínculos vea también los inactivos. Devuelve la misma consulta. */
export function conInactivos<T extends object>(consulta: T): T {
  marcadas.add(consulta);
  return consulta;
}

/** El filtro de los vínculos activos, para quien consulta la colección cruda o arma un `$lookup`. */
export const SOLO_ACTIVOS = Object.freeze({ inactivoDesde: null });

const LECTURAS = ["find", "findOne", "countDocuments", "distinct"] as const;
const dejaPasar = (filtro: Record<string, unknown> | undefined) => !!filtro && ("_id" in filtro || "inactivoDesde" in filtro);

/** Engancha el filtro por defecto en `UserProject`. */
export function instalarVinculosInactivos(schema: Schema): void {
  schema.pre(LECTURAS as any, { document: false, query: true }, function (this: any) {
    if (marcadas.has(this) || dejaPasar(this.getFilter())) return;
    this.where({ ...SOLO_ACTIVOS });
  });
  schema.pre("aggregate", function (this: any) {
    if (marcadas.has(this) || dejaPasar(this.pipeline()[0]?.$match)) return;
    this.pipeline().unshift({ $match: { ...SOLO_ACTIVOS } });
  });
}
