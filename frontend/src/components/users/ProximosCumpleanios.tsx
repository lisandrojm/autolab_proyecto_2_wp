import React, { useEffect, useMemo, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCakeCandles } from '@fortawesome/free-solid-svg-icons';
import { usersAPI, type PersonaCumple } from '../../api/users';
import { LoadingSpinner } from '../ui/LoadingSpinner';
import { TablaConEncabezadoFijo } from '../ui/TablaConEncabezadoFijo';
import { SearchAndFilters } from '../ui/SearchAndFilters';
import { Paginador } from '../contratos/ContractBulkTabs';
import { textoDeDias, tituloDelMes } from '@compartido/cumpleanios';

/*
  PRÓXIMOS CUMPLEAÑOS (30/11/2026, pedido del usuario): la pestaña «Cumpleaños» de Usuarios. Una lista de las
  personas con fecha de nacimiento, ordenada por cuántos días faltan y agrupada por mes, con la edad que cumplen.
  La cuenta la hace el server con el día argentino (`compartido/cumpleanios.ts`). Los filtros van como en el resto
  de las pantallas (pedido del usuario, 30/11/2026): el buscador y el embudo de «Filtros Avanzados», con el estado
  (de fábrica sólo las activas), los próximos (hoy, esta semana, 30 días) y un rango de fechas del cumpleaños. Se
  traen todas las personas una vez y se filtra acá: son pocas y livianas.
*/

const fechaDMA = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
/** Cuántas filas por página se pueden elegir (como en Renovaciones). */
const TAMANIOS_PAGINA = [25, 50, 100];
const th = 'px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900';

export const ProximosCumpleanios: React.FC = () => {
  const [personas, setPersonas] = useState<PersonaCumple[] | null>(null);
  const [hoy, setHoy] = useState('');
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');
  // Los filtros del embudo: estado (como en la lista de usuarios), próximos y el rango de fechas del cumpleaños.
  const [filtroEstado, setFiltroEstado] = useState('active');
  const [filtroProximos, setFiltroProximos] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  // Paginado en memoria (pedido del usuario, 30/11/2026): la lista completa está cargada, se recorta lo que se dibuja.
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(25);
  useEffect(() => {
    setPagina(1);
  }, [busqueda, filtroEstado, filtroProximos, desde, hasta, porPagina]);

  useEffect(() => {
    let cancelado = false;
    usersAPI
      .cumpleanios(true)
      .then((r) => {
        if (cancelado) return;
        setPersonas(r.personas);
        setHoy(r.hoy);
      })
      .catch(() => !cancelado && setError('No se pudieron leer los cumpleaños.'));
    return () => {
      cancelado = true;
    };
  }, []);

  const filtradas = useMemo(() => {
    if (!personas) return [];
    const q = busqueda.trim().toLowerCase();
    const topeDias = filtroProximos === 'hoy' ? 0 : filtroProximos === 'semana' ? 7 : filtroProximos === 'mes' ? 30 : null;
    return personas.filter((p) => {
      if (filtroEstado === 'active' && !p.activo) return false;
      if (filtroEstado === 'inactive' && p.activo) return false;
      if (topeDias !== null && p.dias > topeDias) return false;
      if (desde && p.fecha < desde) return false;
      if (hasta && p.fecha > hasta) return false;
      if (q && !p.nombre.toLowerCase().includes(q) && !p.email.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [personas, busqueda, filtroEstado, filtroProximos, desde, hasta]);

  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / porPagina));
  const paginaActual = Math.min(pagina, totalPaginas);
  const desdeFila = (paginaActual - 1) * porPagina;
  const enPagina = useMemo(() => filtradas.slice(desdeFila, desdeFila + porPagina), [filtradas, desdeFila, porPagina]);

  // Las filas de la página por mes, en el orden en que vienen (ya ordenadas por días): el título va una vez por mes,
  // con cuántos cumplen ese mes en TODA la lista filtrada (no sólo en la página).
  const conSeparadores = useMemo(() => {
    const out: ({ tipo: 'mes'; titulo: string; cantidad: number } | { tipo: 'persona'; p: PersonaCumple })[] = [];
    let ultimo = '';
    for (const p of enPagina) {
      const mes = p.fecha.slice(0, 7);
      if (mes !== ultimo) {
        ultimo = mes;
        out.push({ tipo: 'mes', titulo: tituloDelMes(p.fecha), cantidad: filtradas.filter((x) => x.fecha.slice(0, 7) === mes).length });
      }
      out.push({ tipo: 'persona', p });
    }
    return out;
  }, [enPagina, filtradas]);

  const hoyCumplen = filtradas.filter((p) => p.dias === 0).length;
  const estaSemana = filtradas.filter((p) => p.dias <= 7).length;

  return (
    <div className="space-y-4">
      <SearchAndFilters
        searchTerm={busqueda}
        onSearchChange={setBusqueda}
        searchPlaceholder="Buscar por nombre o email..."
        dateFilter={{ label: 'Cumpleaños entre', startDate: desde, endDate: hasta, onStartDateChange: setDesde, onEndDateChange: setHasta }}
        selectFilters={[
          {
            label: 'Estado de usuarios',
            value: filtroEstado,
            onChange: setFiltroEstado,
            options: [
              { label: 'Usuarios Activos', value: 'active' },
              { label: 'Usuarios Inactivos', value: 'inactive' },
              { label: 'Todos los usuarios (Activos e Inactivos)', value: '' },
            ],
          },
          {
            label: 'Próximos',
            value: filtroProximos,
            onChange: setFiltroProximos,
            options: [
              { label: 'Todos los próximos', value: '' },
              { label: 'Hoy', value: 'hoy' },
              { label: 'Esta semana', value: 'semana' },
              { label: 'Próximos 30 días', value: 'mes' },
            ],
          },
        ]}
        extraActions={
          personas ? (
            <span className="whitespace-nowrap text-xs text-gray-500 dark:text-gray-400" title={hoy ? `Contado desde el ${fechaDMA(hoy)}` : undefined}>
              {filtradas.length} personas · hoy {hoyCumplen} · esta semana {estaSemana}
            </span>
          ) : null
        }
      />

      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</p>
      ) : !personas ? (
        <div className="flex items-center justify-center py-20">
          <LoadingSpinner message="Cargando datos..." />
        </div>
      ) : filtradas.length === 0 ? (
        <div className="flex flex-col items-center rounded-xl border border-gray-100 bg-white p-10 text-center dark:border-gray-800 dark:bg-gray-800/50">
          <FontAwesomeIcon icon={faCakeCandles} className="mb-3 h-8 w-8 text-gray-300" />
          <p className="text-sm text-gray-500 dark:text-gray-400">{busqueda || filtroProximos || desde || hasta || filtroEstado !== 'active' ? 'Nadie coincide con los filtros.' : 'No hay personas con fecha de nacimiento cargada.'}</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {desdeFila + 1}–{desdeFila + enPagina.length} de {filtradas.length}
            </span>
            <label className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
              Por página
              <select value={porPagina} onChange={(e) => setPorPagina(Number(e.target.value))} className="rounded border border-gray-200 bg-white px-2 py-1 text-xs dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200">
                {TAMANIOS_PAGINA.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>
        <TablaConEncabezadoFijo className="rounded-xl border border-gray-100 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-800/50" tabla="w-full text-left" exportar="Cumpleaños">
          <thead>
            <tr className="border-b border-gray-100 dark:border-gray-800">
              <th className={th}>Cumpleaños</th>
              <th className={th}>Falta</th>
              <th className={th}>Persona</th>
              <th className={th}>Cumple</th>
              <th className={th}>Nacimiento</th>
              <th className={th}>Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {conSeparadores.map((fila, i) =>
              fila.tipo === 'mes' ? (
                <tr key={`mes-${i}`} className="bg-gray-50/80 dark:bg-gray-900/40">
                  <td colSpan={6} className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    {fila.titulo} <span className="font-normal normal-case text-gray-400">· {fila.cantidad}</span>
                  </td>
                </tr>
              ) : (
                <tr key={fila.p.userId} className={fila.p.dias === 0 ? 'bg-emerald-50/60 dark:bg-emerald-950/20' : 'hover:bg-gray-50 dark:hover:bg-gray-900/20'}>
                  <td className="whitespace-nowrap px-4 py-3 text-sm font-semibold text-gray-900 dark:text-white">{fechaDMA(fila.p.fecha).slice(0, 5)}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span className={`inline-flex rounded px-2 py-0.5 text-[11px] font-bold ${fila.p.dias === 0 ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : fila.p.dias <= 7 ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' : 'bg-gray-100 text-gray-600 dark:bg-gray-700/60 dark:text-gray-300'}`}>{textoDeDias(fila.p.dias)}</span>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-sm font-semibold text-gray-900 dark:text-white">{fila.p.nombre}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">{fila.p.email}</p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-sm text-gray-700 dark:text-gray-300">{fila.p.edad} años</td>
                  <td className="whitespace-nowrap px-4 py-3 text-sm text-gray-500 dark:text-gray-400">{fechaDMA(fila.p.fechaNac)}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded px-2 py-0.5 text-[10px] font-bold uppercase ${fila.p.activo ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-gray-100 text-gray-500 dark:bg-gray-700/60 dark:text-gray-400'}`}>{fila.p.activo ? 'Activo' : 'Inactivo'}</span>
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </TablaConEncabezadoFijo>
          <Paginador pagina={paginaActual} totalPaginas={totalPaginas} total={filtradas.length} desde={desdeFila} mostrados={enPagina.length} onPagina={setPagina} />
        </>
      )}
    </div>
  );
};

export default ProximosCumpleanios;
