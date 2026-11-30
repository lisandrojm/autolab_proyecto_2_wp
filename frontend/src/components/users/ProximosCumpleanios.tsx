import React, { useEffect, useMemo, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCakeCandles, faSearch } from '@fortawesome/free-solid-svg-icons';
import { usersAPI, type PersonaCumple } from '../../api/users';
import { LoadingSpinner } from '../ui/LoadingSpinner';
import { TablaConEncabezadoFijo } from '../ui/TablaConEncabezadoFijo';
import { textoDeDias, tituloDelMes } from '@compartido/cumpleanios';

/*
  PRÓXIMOS CUMPLEAÑOS (30/11/2026, pedido del usuario): la pestaña «Cumpleaños» de Usuarios. Una lista de las
  personas con fecha de nacimiento, ordenada por cuántos días faltan y agrupada por mes, con la edad que cumplen.
  La cuenta la hace el server con el día argentino (`compartido/cumpleanios.ts`); acá sólo se busca por nombre y se
  elige si entran también las personas inactivas (de fábrica, sólo las activas).
*/

const fechaDMA = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const th = 'px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900';

export const ProximosCumpleanios: React.FC = () => {
  const [personas, setPersonas] = useState<PersonaCumple[] | null>(null);
  const [hoy, setHoy] = useState('');
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [incluirInactivos, setIncluirInactivos] = useState(false);

  useEffect(() => {
    let cancelado = false;
    setPersonas(null);
    setError('');
    usersAPI
      .cumpleanios(incluirInactivos)
      .then((r) => {
        if (cancelado) return;
        setPersonas(r.personas);
        setHoy(r.hoy);
      })
      .catch(() => !cancelado && setError('No se pudieron leer los cumpleaños.'));
    return () => {
      cancelado = true;
    };
  }, [incluirInactivos]);

  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!personas) return [];
    return q ? personas.filter((p) => p.nombre.toLowerCase().includes(q) || p.email.toLowerCase().includes(q)) : personas;
  }, [personas, busqueda]);

  // Las filas por mes, en el orden en que vienen (ya ordenadas por días): el título va una vez por mes.
  const conSeparadores = useMemo(() => {
    const out: { tipo: 'mes'; titulo: string; cantidad: number }[] | { tipo: 'persona'; p: PersonaCumple }[] = [] as any;
    let ultimo = '';
    for (const p of filtradas) {
      const mes = p.fecha.slice(0, 7);
      if (mes !== ultimo) {
        ultimo = mes;
        (out as any[]).push({ tipo: 'mes', titulo: tituloDelMes(p.fecha), cantidad: filtradas.filter((x) => x.fecha.slice(0, 7) === mes).length });
      }
      (out as any[]).push({ tipo: 'persona', p });
    }
    return out as ({ tipo: 'mes'; titulo: string; cantidad: number } | { tipo: 'persona'; p: PersonaCumple })[];
  }, [filtradas]);

  const hoyCumplen = filtradas.filter((p) => p.dias === 0).length;
  const estaSemana = filtradas.filter((p) => p.dias <= 7).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full md:max-w-md">
          <FontAwesomeIcon icon={faSearch} className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input type="text" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por nombre o email..." className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-10 pr-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/40 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100" />
        </div>
        <div className="flex items-center gap-4 text-sm text-gray-600 dark:text-gray-300">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input type="checkbox" checked={incluirInactivos} onChange={(e) => setIncluirInactivos(e.target.checked)} className="h-4 w-4 rounded border-gray-300" />
            Incluir inactivos
          </label>
          {personas && (
            <span className="whitespace-nowrap text-xs text-gray-500 dark:text-gray-400" title={hoy ? `Contado desde el ${fechaDMA(hoy)}` : undefined}>
              {filtradas.length} personas · hoy {hoyCumplen} · esta semana {estaSemana}
            </span>
          )}
        </div>
      </div>

      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</p>
      ) : !personas ? (
        <div className="flex items-center justify-center py-20">
          <LoadingSpinner message="Cargando datos..." />
        </div>
      ) : filtradas.length === 0 ? (
        <div className="flex flex-col items-center rounded-xl border border-gray-100 bg-white p-10 text-center dark:border-gray-800 dark:bg-gray-800/50">
          <FontAwesomeIcon icon={faCakeCandles} className="mb-3 h-8 w-8 text-gray-300" />
          <p className="text-sm text-gray-500 dark:text-gray-400">{busqueda ? 'Nadie coincide con la búsqueda.' : 'No hay personas con fecha de nacimiento cargada.'}</p>
        </div>
      ) : (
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
      )}
    </div>
  );
};

export default ProximosCumpleanios;
