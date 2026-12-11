import React, { useEffect, useMemo, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCakeCandles } from '@fortawesome/free-solid-svg-icons';
import { usersAPI, type PersonaCumple } from '../../api/users';
import { LoadingSpinner } from '../ui/LoadingSpinner';
import { TablaConEncabezadoFijo } from '../ui/TablaConEncabezadoFijo';
import { useTodasLasFilas } from '../ui/useTodasLasFilas';
import { SearchAndFilters } from '../ui/SearchAndFilters';
import { PaginacionNumerada } from '../ui/PaginacionNumerada';
import { textoDeDias, tituloDelMes } from '@compartido/cumpleanios';
import { CLASE_BADGE_CENTRO_COSTO } from '../../utils/centroCosto';

/*
  PRÓXIMOS CUMPLEAÑOS (30/11/2026, pedido del usuario): la pestaña «Cumpleaños» de Usuarios. Una lista de las
  personas con fecha de nacimiento, ordenada por cuántos días faltan y agrupada por mes, con la edad que cumplen.
  La cuenta la hace el server con el día argentino (`compartido/cumpleanios.ts`). Los filtros van como en el resto
  de las pantallas (pedido del usuario, 30/11/2026): el buscador y el embudo de «Filtros Avanzados», con el estado
  (de fábrica sólo las activas), los próximos (hoy, esta semana, 30 días) y un rango de fechas del cumpleaños. Se
  traen todas las personas una vez y se filtra acá: son pocas y livianas.
*/

const fechaDMA = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
/** Las mismas 25 por página que la lista de usuarios. */
const POR_PAGINA = 25;
const SIN_CONTRATO = '__sin_contrato__';
const SIN_TIPO = '__sin_tipo__';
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
  // TIPO DE CONTRATO (07/12/2026, pedido del usuario): los tipos del catálogo, como en «Tipo de contrato» al contratar.
  // Cuenta el contrato que rige en cada proyecto; con «Contrato: Vigente» sólo los vigentes.
  const [tiposFiltro, setTiposFiltro] = useState<string[]>([]);
  const [vigencia, setVigencia] = useState('');
  // Paginado en memoria (pedido del usuario, 30/11/2026), con la misma paginación que la lista de usuarios.
  const [pagina, setPagina] = useState(1);
  useEffect(() => {
    setPagina(1);
  }, [busqueda, filtroEstado, filtroProximos, desde, hasta, tiposFiltro, vigencia]);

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
      const contratos = (p.proyectos || []).filter((pr) => pr.contrato);
      if (vigencia === 'vigente' && !contratos.some((pr) => pr.vigente)) return false;
      if (vigencia === 'no_vigente' && (contratos.length === 0 || contratos.some((pr) => pr.vigente))) return false;
      if (vigencia === 'sin' && contratos.length > 0) return false;
      if (tiposFiltro.length) {
        const queCuentan = vigencia === 'vigente' ? contratos.filter((pr) => pr.vigente) : contratos;
        const tipos = queCuentan.map((pr) => pr.tipoId || SIN_TIPO);
        if (!(tipos.length ? tipos : [SIN_CONTRATO]).some((t) => tiposFiltro.includes(t))) return false;
      }
      return true;
    });
  }, [personas, busqueda, filtroEstado, filtroProximos, desde, hasta, tiposFiltro, vigencia]);

  // Las opciones: los tipos que aparecen en la lista, con cuántas personas tienen cada uno.
  const opcionesTipo = useMemo(() => {
    const cuenta = new Map<string, { label: string; n: number }>();
    for (const p of personas || []) {
      const contratos = (p.proyectos || []).filter((pr) => pr.contrato);
      const ids = contratos.length ? [...new Set(contratos.map((pr) => pr.tipoId || SIN_TIPO))] : [SIN_CONTRATO];
      for (const id of ids) {
        const label = id === SIN_CONTRATO ? 'Sin contrato' : id === SIN_TIPO ? 'Tipo sin identificar' : contratos.find((pr) => pr.tipoId === id)?.tipo || id;
        const x = cuenta.get(id) || { label, n: 0 };
        x.n += 1;
        cuenta.set(id, x);
      }
    }
    return [...cuenta.entries()]
      .sort(([a, x], [b, y]) => (a === SIN_CONTRATO || a === SIN_TIPO ? 1 : 0) - (b === SIN_CONTRATO || b === SIN_TIPO ? 1 : 0) || x.label.localeCompare(y.label, 'es'))
      .map(([value, x]) => ({ value, label: `${x.label} (${x.n})` }));
  }, [personas]);

  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const desdeFila = (paginaActual - 1) * POR_PAGINA;
  const enPagina = useMemo(() => filtradas.slice(desdeFila, desdeFila + POR_PAGINA), [filtradas, desdeFila]);
  const { filas: enTabla, todas } = useTodasLasFilas(enPagina, () => filtradas);

  // Las filas de la página por mes, en el orden en que vienen (ya ordenadas por días): el título va una vez por mes,
  // con cuántos cumplen ese mes en TODA la lista filtrada (no sólo en la página).
  const conSeparadores = useMemo(() => {
    const out: ({ tipo: 'mes'; titulo: string; cantidad: number } | { tipo: 'persona'; p: PersonaCumple })[] = [];
    let ultimo = '';
    for (const p of enTabla) {
      const mes = p.fecha.slice(0, 7);
      if (mes !== ultimo) {
        ultimo = mes;
        out.push({ tipo: 'mes', titulo: tituloDelMes(p.fecha), cantidad: filtradas.filter((x) => x.fecha.slice(0, 7) === mes).length });
      }
      out.push({ tipo: 'persona', p });
    }
    return out;
  }, [enTabla, filtradas]);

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
          {
            label: 'Contrato',
            value: vigencia,
            onChange: setVigencia,
            options: [
              { label: 'Con o sin contrato', value: '' },
              { label: 'Vigente', value: 'vigente' },
              { label: 'No vigente', value: 'no_vigente' },
              { label: 'Sin contrato', value: 'sin' },
            ],
          },
        ]}
        multiSelectFilters={[{ label: 'Tipo de contrato', values: tiposFiltro, onChange: setTiposFiltro, options: opcionesTipo, placeholder: 'Todos los tipos' }]}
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
          <p className="text-sm text-gray-500 dark:text-gray-400">{busqueda || filtroProximos || desde || hasta || tiposFiltro.length || vigencia || filtroEstado !== 'active' ? 'Nadie coincide con los filtros.' : 'No hay personas con fecha de nacimiento cargada.'}</p>
        </div>
      ) : (
        <>
        <TablaConEncabezadoFijo todasLasFilas={todas} className="rounded-xl border border-gray-100 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-800/50" tabla="w-full text-left" exportar="Cumpleaños">
          <thead>
            <tr className="border-b border-gray-100 dark:border-gray-800">
              <th className={th}>Cumpleaños</th>
              <th className={th}>Falta</th>
              <th className={th}>Persona</th>
              <th className={th}>Proyectos y contratos</th>
              <th className={th}>Cumple</th>
              <th className={th}>Nacimiento</th>
              <th className={th}>Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {conSeparadores.map((fila, i) =>
              fila.tipo === 'mes' ? (
                <tr key={`mes-${i}`} className="bg-gray-50/80 dark:bg-gray-900/40">
                  <td colSpan={7} className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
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
                  {/* Cada proyecto con su centro de costo (el badge de la tarjeta de usuario) y el tipo del contrato que rige en él. */}
                  <td className="px-4 py-3">
                    {/* `|| []`: un server anterior a esta columna no manda `proyectos`; la pestaña no se cae por eso. */}
                    {(fila.p.proyectos || []).length === 0 ? (
                      <span className="text-xs text-gray-400">—</span>
                    ) : (
                      <div className="flex flex-col gap-1">
                        {(fila.p.proyectos || []).map((pr, k) => (
                          <div key={k} className="flex flex-wrap items-center gap-1.5 text-xs" title={pr.centroCosto ? `${pr.nombre} · Centro de costo ${pr.centroCosto}` : pr.nombre}>
                            {pr.centroCosto && <span className={`${CLASE_BADGE_CENTRO_COSTO} px-1.5 py-0.5 text-[10px]`}>{pr.centroCosto}</span>}
                            <span className="font-semibold uppercase text-gray-800 dark:text-gray-200">{pr.nombre}</span>
                            {pr.contrato && (
                              <span className={pr.vigente ? 'text-gray-500 dark:text-gray-400' : 'text-gray-400 line-through dark:text-gray-500'} title={pr.vigente ? 'Contrato vigente' : 'El último contrato en este proyecto, ya no vigente'}>
                                · {pr.contrato}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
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
          <PaginacionNumerada pagina={paginaActual} totalPaginas={totalPaginas} mostrados={enPagina.length} total={filtradas.length} onPagina={setPagina} />
        </>
      )}
    </div>
  );
};

export default ProximosCumpleanios;
