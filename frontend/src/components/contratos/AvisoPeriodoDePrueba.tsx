import React, { useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCircleInfo, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons';
import { finDePrueba, infoDePruebaVisible } from '@compartido/escaleraContratacion';
import type { ConfigEscalera } from '@compartido/escaleraContratacion';
import { escaleraContratacionAPI } from '../../api/escaleraContratacion';

/*
  EL TIPO «A PRUEBA» NO LLEVA FECHA DE BAJA (29/11/2026, pedido del usuario). Cuando el tipo elegido es el «a prueba»,
  se explica por qué no se pide la baja y cuándo termina la prueba (\`mesesDePrueba\` desde el alta). Es información: el
  contrato es por tiempo indeterminado y en ARCA va sin fecha de fin.

  YA TRABAJÓ PARA ESTA EMPLEADORA (29/11/2026, «Pruebas por vencer», punto e): si la persona ya tiene antigüedad con la
  empleadora elegida (ARCA o WeProdu, como la escalera), el período de prueba no aplica: se avisa en rojo. No bloquea.
*/
const fecha = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** ¿El tipo elegido es el «a prueba», con la escalera o «Pruebas por vencer» prendidas? */
export const esTipoAPrueba = (config: ConfigEscalera | null, contratoId: string | null | undefined): boolean => !!config && infoDePruebaVisible(config) && contratoId === config.tipoAPruebaId;

export const AvisoPeriodoDePrueba: React.FC<{ alta: string; meses: number; userId?: string | null; empresaId?: string | null; className?: string }> = ({ alta, meses, userId, empresaId, className = '' }) => {
  const altaValida = /^\d{4}-\d{2}-\d{2}/.test(alta || '');
  const inicio = altaValida ? alta.slice(0, 10) : '';
  const [yaTrabajo, setYaTrabajo] = useState(false);
  useEffect(() => {
    setYaTrabajo(false);
    if (!userId || !empresaId || !inicio) return;
    let vigente = true;
    const t = setTimeout(() => {
      escaleraContratacionAPI
        .antiguedad({ userId, empresaId, inicio })
        .then((r) => vigente && setYaTrabajo(r.visible && r.yaTrabajo))
        .catch(() => undefined);
    }, 300);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [userId, empresaId, inicio]);
  return (
    <div className={`space-y-1.5 ${className}`}>
      {yaTrabajo && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-[11px] font-semibold leading-snug text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          <FontAwesomeIcon icon={faTriangleExclamation} className="mt-0.5 h-3 w-3 shrink-0" />
          <p>Ya trabajó para esta empleadora: el período de prueba no aplica.</p>
        </div>
      )}
      <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 p-2.5 text-[11px] leading-snug text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-100">
        <FontAwesomeIcon icon={faCircleInfo} className="mt-0.5 h-3 w-3 shrink-0" />
        <p>
          <strong>Período de prueba: no lleva fecha de baja.</strong> {altaValida ? `La prueba termina el ${fecha(finDePrueba(inicio, meses))}` : `La prueba termina ${meses === 1 ? '1 mes' : `${meses} meses`} después del alta`}. Hasta ese día se puede extinguir sin causa ni indemnización; después sigue por tiempo indeterminado.
        </p>
      </div>
    </div>
  );
};
