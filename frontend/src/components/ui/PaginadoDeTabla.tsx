import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronLeft, faChevronRight } from '@fortawesome/free-solid-svg-icons';
import { useTodasLasFilas } from './useTodasLasFilas';

/*
  El paginado de las tablas de Contratación (Todos, Trámite, Generar) y de las bandejas de Dropbox (Para firmar,
  Enviado a la firma, Firmados). Vivía adentro de ContractBulkTabs; se separó el 13/12/2026 para usarlo también
  en ContractDropboxTabs sin arrastrar ese módulo entero.
*/

export const FILAS_POR_PAGINA = 25;

/**
 * PAGINADO DEL RENDER, NO DE LOS DATOS.
 *
 * La pantalla trae de una todos los contratos de los estados que le interesan y de ahí salen los
 * contadores de cada pestaña, el "seleccionar todos los del listado" y las acciones masivas: todas
 * trabajan sobre el conjunto FILTRADO COMPLETO, no sobre lo que se ve. Paginar en el server
 * cambiaría esa semántica sin que nadie lo pida —"todos" pasaría a significar "los 25 de esta
 * página", que es justo lo que rompe un TXT masivo.
 *
 * Así que se pagina lo único que sobraba: las filas MONTADAS. Cada fila de esta tabla son
 * diecinueve celdas, varias con `<select>` y lógica propia, así que dibujar ochocientas es lo que
 * hace que la pestaña tarde en aparecer y que después cada click vaya lento. Con veinticinco a la
 * vez el conjunto sigue entero en memoria —los contadores y el masivo no se enteran— y el DOM baja
 * dos órdenes de magnitud.
 */
/** `completando`: la lista todavía está llegando; el Excel espera a que esté entera. */
export function usePaginado<T>(items: T[], porPagina: number = FILAS_POR_PAGINA, completando = false) {
  const [pagina, setPagina] = React.useState(1);
  const totalPaginas = Math.max(1, Math.ceil(items.length / porPagina));
  // Al filtrar, la página actual puede dejar de existir: se vuelve a la primera en vez de mostrar
  // una página vacía. Editar una fila no cambia el total, así que no mueve de página.
  const paginaValida = Math.min(pagina, totalPaginas);
  React.useEffect(() => {
    if (pagina !== paginaValida) setPagina(paginaValida);
  }, [pagina, paginaValida]);
  const desde = (paginaValida - 1) * porPagina;
  const visibles = React.useMemo(() => items.slice(desde, desde + porPagina), [items, desde, porPagina]);
  const ultimo = React.useRef({ items, completando });
  ultimo.current = { items, completando };
  // `enTabla` es lo que va en el `<tbody>`: la página, o todas mientras se arma el Excel.
  const { filas: enTabla, todas } = useTodasLasFilas(visibles, async () => {
    while (ultimo.current.completando) await new Promise((r) => setTimeout(r, 200));
    return ultimo.current.items;
  });
  return { pagina: paginaValida, setPagina, totalPaginas, visibles, enTabla, todas, total: items.length, desde };
}

export const Paginador: React.FC<{ pagina: number; totalPaginas: number; total: number; desde: number; mostrados: number; onPagina: (p: number) => void }> = ({ pagina, totalPaginas, total, desde, mostrados, onPagina }) => {
  if (totalPaginas <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-3 px-1 pt-3">
      {/* Se dice el rango y el total: sin el total, paginar esconde cuántos quedaron seleccionables
          por el filtro, que es el número con el que se decide si correr una acción masiva. */}
      <span className="text-xs text-gray-500 dark:text-gray-400">
        {desde + 1}–{desde + mostrados} de {total}
      </span>
      <div className="flex items-center gap-1">
        <button type="button" onClick={() => onPagina(pagina - 1)} disabled={pagina <= 1} className="p-2 rounded border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50 dark:hover:bg-gray-800" title="Página anterior">
          <FontAwesomeIcon icon={faChevronLeft} className="h-3 w-3" />
        </button>
        <span className="text-xs text-gray-500 dark:text-gray-400 px-2 whitespace-nowrap">
          {pagina} / {totalPaginas}
        </span>
        <button type="button" onClick={() => onPagina(pagina + 1)} disabled={pagina >= totalPaginas} className="p-2 rounded border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50 dark:hover:bg-gray-800" title="Página siguiente">
          <FontAwesomeIcon icon={faChevronRight} className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
};

