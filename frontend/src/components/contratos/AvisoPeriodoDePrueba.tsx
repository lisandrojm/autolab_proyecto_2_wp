import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCircleInfo } from '@fortawesome/free-solid-svg-icons';
import { finDePrueba } from '@compartido/escaleraContratacion';
import type { ConfigEscalera } from '@compartido/escaleraContratacion';

/*
  EL TIPO «A PRUEBA» NO LLEVA FECHA DE BAJA (29/11/2026, pedido del usuario). Cuando el tipo elegido es el «a prueba»
  de la escalera, se explica por qué no se pide la baja y cuándo termina la prueba (\`mesesDePrueba\` desde el alta).
  Es sólo información: el contrato es por tiempo indeterminado y en ARCA va sin fecha de fin.
*/
const fecha = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** ¿El tipo elegido es el «a prueba» de la escalera (prendida)? */
export const esTipoAPrueba = (config: ConfigEscalera | null, contratoId: string | null | undefined): boolean => !!config?.activo && !!config.tipoAPruebaId && contratoId === config.tipoAPruebaId;

export const AvisoPeriodoDePrueba: React.FC<{ alta: string; meses: number; className?: string }> = ({ alta, meses, className = '' }) => {
  const altaValida = /^\d{4}-\d{2}-\d{2}/.test(alta || '');
  return (
    <div className={`flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 p-2.5 text-[11px] leading-snug text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-100 ${className}`}>
      <FontAwesomeIcon icon={faCircleInfo} className="mt-0.5 h-3 w-3 shrink-0" />
      <p>
        <strong>Período de prueba: no lleva fecha de baja.</strong>{' '}
        {altaValida ? `La prueba termina el ${fecha(finDePrueba(alta.slice(0, 10), meses))}` : `La prueba termina ${meses === 1 ? '1 mes' : `${meses} meses`} después del alta`}. Hasta ese día se puede extinguir sin causa ni indemnización; después sigue por tiempo indeterminado.
      </p>
    </div>
  );
};
