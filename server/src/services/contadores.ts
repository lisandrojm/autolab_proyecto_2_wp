import { Contador } from "../models/Contador.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * CORRELATIVOS ATÓMICOS POR TENANT (§3.10 de la propuesta)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Antes el número de un pedido o de un parte se sacaba leyendo el último guardado y sumándole uno.
 * Dos altas al mismo tiempo leían el mismo último y chocaban en el índice único. Además, «el último» era
 * el mayor como texto, no como número.
 *
 * Ahora cada serie tiene su contador en `contadores` y se incrementa con `$inc`. Si una serie todavía no
 * tiene contador, arranca desde el mayor sufijo numérico que ya exista (`mayorExistente`): nunca entrega
 * un número usado. Un número pedido para algo que al final no se guardó deja un salto, y está bien: lo
 * que importa es que no se repita.
 */

export const claveDeContador = (serie: string, tenantId: unknown) => `${serie}:${String(tenantId)}`;

/** El próximo número de la serie del tenant. */
export async function siguienteDeLaSerie(serie: string, tenantId: unknown, mayorExistente?: () => Promise<number>): Promise<number> {
  const _id = claveDeContador(serie, tenantId);
  const r = await Contador.findOneAndUpdate({ _id }, { $inc: { seq: 1 } }, { new: true }).lean();
  if (r) return Number(r.seq);
  // Primera vez: el contador arranca en el mayor número que ya exista. `$max` no lo baja nunca, y si dos
  // pedidos llegan juntos acá, el segundo `upsert` choca (E11000) o actualiza: los dos siguen igual.
  const base = mayorExistente ? await mayorExistente() : 0;
  try {
    await Contador.updateOne({ _id }, { $max: { seq: base } }, { upsert: true });
  } catch (error: any) {
    if (error?.code !== 11000) throw error;
  }
  const s = await Contador.findOneAndUpdate({ _id }, { $inc: { seq: 1 } }, { new: true }).lean();
  return Number(s!.seq);
}

/** El mayor sufijo numérico de los números con forma «ABC-<tramo>-000123» de una lista. */
export function mayorSufijo(numeros: unknown[], tramo: string): number {
  const re = new RegExp(`-${tramo}-(\\d+)$`);
  let mayor = 0;
  for (const n of numeros) {
    const m = String(n ?? "").match(re);
    if (m) mayor = Math.max(mayor, parseInt(m[1], 10));
  }
  return mayor;
}

/** «ABC-ORD-000123»: seis dígitos como mínimo. */
export const formatoConPrefijo = (prefijo: string, tramo: string, numero: number) => `${prefijo}-${tramo}-${String(numero).padStart(6, "0")}`;
