import { useState } from 'react';

/*
  EL EXCEL DE UNA TABLA PAGINADA LLEVA TODAS LAS PÁGINAS (11/12/2026, pedido del usuario).

  El botón «Excel» de `TablaConEncabezadoFijo` lee la tabla dibujada, así que en una paginada salía sólo la
  página a la vista. Con esto, al apretarlo la tabla se dibuja un instante con TODAS las filas —con los
  filtros y el orden puestos—, se lee y vuelve a su página. Todo pasa antes de que el navegador pinte: no se
  ve parpadear y la página, la selección y el scroll quedan como estaban.

      const { filas, todas } = useTodasLasFilas(visibles, () => filtradas);          // paginada en pantalla
      const { filas, todas } = useTodasLasFilas(rows, () => traerTodas(pedirPagina)); // paginada en el server
      <TablaConEncabezadoFijo todasLasFilas={todas}> … {filas.map((r) => <tr>…)}

  `filas` es SÓLO para el `<tbody>`: los contadores, el paginador y «marcar las de esta página» siguen con
  las de la página. Una tabla paginada que no pase `todasLasFilas` exporta sólo lo que se ve.
*/
export interface TodasLasFilas {
  traer: () => unknown[] | Promise<unknown[]>;
  poner: (filas: unknown[] | null) => void;
}

export function useTodasLasFilas<T>(enPagina: T[], traer: () => T[] | Promise<T[]>): { filas: T[]; todas: TodasLasFilas } {
  const [completas, setCompletas] = useState<T[] | null>(null);
  return { filas: completas ?? enPagina, todas: { traer, poner: (f) => setCompletas(f as T[] | null) } };
}

/**
 * Junta todas las páginas de un listado del server. `pedir` recibe la página (desde 1) y conviene que pida de
 * a muchas filas: se corta al llegar al total que informa el server, o cuando una página viene vacía.
 */
export async function traerTodas<T>(pedir: (pagina: number) => Promise<{ filas: T[]; total: number }>): Promise<T[]> {
  const juntas: T[] = [];
  for (let pagina = 1; ; pagina++) {
    const { filas, total } = await pedir(pagina);
    juntas.push(...filas);
    if (filas.length === 0 || juntas.length >= total) return juntas;
  }
}
