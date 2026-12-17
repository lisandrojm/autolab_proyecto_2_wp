/**
 * UN BULTO GRANDE DE MONGO, EN TANDAS Y TODAS A LA VEZ (17/12/2026).
 *
 * Atlas entrega acotado POR CONEXIÓN: una consulta con un `$in` de miles de ids que trae megas tarda lo que tarda en
 * pasar por un solo caño, aunque la base la resuelva en milisegundos. Partida en tandas que salen en paralelo, cada
 * una va por su conexión del pool. Medido en el padrón de Contratación (2327 filas): los contratos de cada fila
 * tardaban 22 s y los demás contratos de cada asignación 58 s en una sola consulta.
 *
 * Devuelve los resultados de todas las tandas juntos, en el orden de las tandas.
 */
export async function enTandasParalelas<T, R>(items: T[], tamanio: number, fn: (tanda: T[]) => Promise<R[]>): Promise<R[]> {
  if (items.length === 0) return [];
  const tandas: T[][] = [];
  for (let i = 0; i < items.length; i += tamanio) tandas.push(items.slice(i, i + tamanio));
  return (await Promise.all(tandas.map(fn))).flat();
}
