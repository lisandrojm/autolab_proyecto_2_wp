import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronLeft, faChevronRight } from '@fortawesome/free-solid-svg-icons';

/*
  LA PAGINACIÓN NUMERADA DE LA LISTA DE USUARIOS (30/11/2026), como componente: «Mostrando N de total» a la
  izquierda y, a la derecha, ‹ 1 2 3 … 64 › con la página actual en azul; en pantallas chicas, «Anterior» y
  «Siguiente». Es la misma marca que dibuja `pages/UsersPage.tsx` (que sigue con la suya), para que las pestañas
  de Usuarios se vean iguales. No se dibuja con una sola página.
*/
export const PaginacionNumerada: React.FC<{ pagina: number; totalPaginas: number; mostrados: number; total: number; onPagina: (p: number) => void }> = ({ pagina, totalPaginas, mostrados, total, onPagina }) => {
  if (totalPaginas <= 1) return null;
  const anterior = () => onPagina(Math.max(pagina - 1, 1));
  const siguiente = () => onPagina(Math.min(pagina + 1, totalPaginas));
  return (
    <div className="mt-8 flex flex-col sm:flex-row items-center justify-between border-t border-gray-200 dark:border-gray-700 pt-6 pb-8 gap-4">
      <div className="flex-1 flex justify-between sm:hidden w-full">
        <button type="button" onClick={anterior} disabled={pagina === 1} className="relative inline-flex items-center px-4 py-2 border border-gray-300 text-sm font-medium rounded-md bg-white disabled:opacity-50">
          Anterior
        </button>
        <button type="button" onClick={siguiente} disabled={pagina === totalPaginas} className="ml-3 relative inline-flex items-center px-4 py-2 border border-gray-300 text-sm font-medium rounded-md bg-white disabled:opacity-50">
          Siguiente
        </button>
      </div>
      <div className="hidden sm:flex-1 sm:flex sm:items-center sm:justify-between w-full">
        <p className="text-sm text-gray-700 dark:text-gray-300">
          Mostrando <span className="font-semibold text-primary-600">{mostrados}</span> de <span className="font-semibold text-primary-600">{total}</span>
        </p>
        <nav className="relative z-0 inline-flex rounded-md shadow-sm -space-x-px">
          <button type="button" onClick={anterior} disabled={pagina === 1} className="relative inline-flex items-center px-2 py-2 rounded-l-md border border-gray-300 bg-white text-gray-500 hover:bg-gray-50 disabled:opacity-50">
            <FontAwesomeIcon icon={faChevronLeft} className="h-4 w-4" />
          </button>
          {Array.from({ length: totalPaginas }).map((_, i) => {
            const p = i + 1;
            if (p === 1 || p === totalPaginas || (p >= pagina - 2 && p <= pagina + 2)) {
              return (
                <button type="button" key={p} onClick={() => onPagina(p)} className={`relative inline-flex items-center px-4 py-2 border text-sm font-semibold ${pagina === p ? 'bg-primary-600 border-primary-600 text-white z-10' : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'}`}>
                  {p}
                </button>
              );
            }
            if ((p === 2 && pagina > 4) || (p === totalPaginas - 1 && pagina < totalPaginas - 3))
              return (
                <span key={`dots-${p}`} className="relative inline-flex items-center px-4 py-2 border border-gray-300 bg-white text-gray-700">
                  ...
                </span>
              );
            return null;
          })}
          <button type="button" onClick={siguiente} disabled={pagina === totalPaginas} className="relative inline-flex items-center px-2 py-2 rounded-r-md border border-gray-300 bg-white text-gray-500 hover:bg-gray-50 disabled:opacity-50">
            <FontAwesomeIcon icon={faChevronRight} className="h-4 w-4" />
          </button>
        </nav>
      </div>
    </div>
  );
};

export default PaginacionNumerada;
