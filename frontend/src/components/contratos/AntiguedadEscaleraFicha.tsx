import React, { useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faStairs, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons';
import { escaleraContratacionAPI, type AntiguedadEnLaFicha } from '../../api/escaleraContratacion';

/*
  LA ANTIGÜEDAD Y LA ALERTA DEL UMBRAL EN LA FICHA DE LA PERSONA (29/11/2026, escalera de contratación).

  Arriba de las pestañas, para que se vea sin buscarla: la antigüedad con cada empleadora (la mayor entre ARCA y los
  contratos de WeProdu, con de dónde sale) y, en rojo, la alerta de quien pasó los 24 meses y sigue con plazo fijo.
  Con la escalera apagada no se muestra nada.
*/
const coma = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');

export const AntiguedadEscaleraFicha: React.FC<{ userId: string }> = ({ userId }) => {
  const [filas, setFilas] = useState<AntiguedadEnLaFicha[]>([]);
  // El período de prueba en curso (29/11/2026): hasta qué día, mientras no termine.
  const [pruebas, setPruebas] = useState<{ empresa: string; alta: string; finPrueba: string }[]>([]);
  useEffect(() => {
    let vigente = true;
    setFilas([]);
    setPruebas([]);
    escaleraContratacionAPI
      .persona(userId)
      .then((r) => {
        if (!vigente) return;
        setFilas(r.activo ? r.empresas : []);
        setPruebas(r.activo ? r.pruebas || [] : []);
      })
      // Sin permiso o con la escalera apagada: la ficha sigue igual.
      .catch(() => undefined);
    return () => {
      vigente = false;
    };
  }, [userId]);

  if (filas.length === 0 && pruebas.length === 0) return null;
  const alertas = filas.filter((f) => f.alerta);
  const fecha = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  return (
    <div className="shrink-0 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/40 px-6 py-2 text-xs">
      {alertas.map((f) => (
        <p key={f.empresaId} className="mb-1 flex items-start gap-1.5 font-semibold text-red-600 dark:text-red-400">
          <FontAwesomeIcon icon={faTriangleExclamation} className="mt-0.5 h-3 w-3 shrink-0" />
          {f.alerta}
        </p>
      ))}
      {pruebas.map((p) => (
        <p key={`${p.empresa}-${p.alta}`} className="mb-1 font-semibold text-sky-700 dark:text-sky-300">
          Período de prueba hasta el {fecha(p.finPrueba)}
          {p.empresa ? ` (${p.empresa})` : ''}: hasta ese día se puede extinguir sin causa ni indemnización.
        </p>
      ))}
      {filas.length > 0 && (
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-gray-600 dark:text-gray-300">
        <span className="flex items-center gap-1.5 font-semibold text-gray-500 dark:text-gray-400">
          <FontAwesomeIcon icon={faStairs} className="h-3 w-3" />
          Antigüedad
        </span>
        {filas.map((f) => (
          <span key={f.empresaId} title={`ARCA: ${f.arca ?? '—'} días · WeProdu: ${f.weprodu ?? '—'} días`}>
            {f.empresa}: <strong>{coma(f.meses)} meses</strong>
            {f.fuente && <span className="text-gray-400"> ({f.fuente === 'arca' ? 'ARCA' : 'WeProdu'})</span>}
            {f.difieren && <span className="font-semibold text-amber-600 dark:text-amber-400"> · ARCA y WeProdu difieren</span>}
          </span>
        ))}
      </p>
      )}
    </div>
  );
};
