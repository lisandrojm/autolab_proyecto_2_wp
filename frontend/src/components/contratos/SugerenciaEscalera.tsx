import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faStairs, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons';
import type { SugerenciaConContexto } from '../../api/escaleraContratacion';
import type { PrecargaEscalera } from '../../hooks/usePrecargaEscalera';

/*
  LA SUGERENCIA DE LA ESCALERA DE CONTRATACIÓN, EN UNA CAJA (29/11/2026). La misma en Por vencer, en la renovación,
  en el alta de miembros (escritorio y móvil): qué plazo, hasta cuándo, de dónde sale la antigüedad, por qué ese
  plazo y las alertas. Al llegar al umbral (24 meses) la caja va en rojo: corresponde tiempo indeterminado.

  `onUsar`: si viene, la caja ofrece «Usar sugerencia» (en el alta). En la renovación ya va precargada: sin botón.
  `paraLaProximaRenovacion`: al editar un contrato que ya existe la caja es sólo información —es lo que conviene
  cuando ese contrato se renueve— y lo dice arriba, para que nadie la lea como una fecha para este.
  `precarga` (29/11/2026): en las altas nuevas la baja se precarga sola (`usePrecargaEscalera`). Arriba dice qué
  pasó: «Fecha de baja precargada por la escalera», o «Cambiaste la fecha sugerida» con «Volver a la sugerida».
*/

const fecha = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const meses = (n: number) => (n === 1 ? '1 mes' : `${n} meses`);
/** En rojo sólo lo que pide tiempo indeterminado; lo demás (también ARCA y WeProdu distintos) va en ámbar. */
export const ALERTAS_ROJAS = new Set(['umbral', 'sin_hito_siguiente', 'sin_tipo_indeterminado', 'decision_no_sigue']);

export const tituloDeLaSugerencia = (s: SugerenciaConContexto): string =>
  s.resultado === 'indeterminado'
    ? `Corresponde tiempo indeterminado${s.tipoNombre ? ` (${s.tipoNombre})` : ''}`
    : s.resultado === 'sin_datos'
      ? 'Sin sugerencia'
      : `Sugiere ${meses(s.plazoMeses || 0)}${s.fin ? `, hasta el ${fecha(s.fin)}` : ''}${s.tipoNombre ? ` · ${s.tipoNombre}` : ''}`;

export const SugerenciaEscalera: React.FC<{ s: SugerenciaConContexto; onUsar?: () => void; textoUsar?: string; precargada?: boolean; paraLaProximaRenovacion?: boolean; precarga?: PrecargaEscalera; className?: string }> = ({ s, onUsar, textoUsar = 'Usar sugerencia', precargada, paraLaProximaRenovacion, precarga, className = '' }) => {
  const indeterminado = s.resultado === 'indeterminado';
  const marco = indeterminado ? 'border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/30' : 'border-blue-100 bg-blue-50/60 dark:border-blue-900/50 dark:bg-blue-950/20';
  return (
    <div className={`rounded-lg border p-2.5 text-[11px] leading-snug ${marco} ${className}`}>
      {paraLaProximaRenovacion && <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Para la próxima renovación · este contrato no se cambia</p>}
      {precarga?.estado && precarga.sugerida && (
        <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className={`text-xs font-bold ${precarga.estado === 'precargada' ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>
            {precarga.estado === 'precargada'
              ? `Fecha de baja precargada por la escalera: ${fecha(precarga.sugerida)}`
              : precarga.estado === 'cambiada'
                ? `Cambiaste la fecha sugerida (era el ${fecha(precarga.sugerida)})`
                : `La fecha de baja no es la sugerida (sugiere el ${fecha(precarga.sugerida)})`}
          </p>
          {precarga.estado !== 'precargada' && (
            <button type="button" onClick={precarga.volver} className="rounded-md bg-blue-600 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-blue-700 active:bg-blue-800">
              {precarga.estado === 'cambiada' ? 'Volver a la sugerida' : 'Usar la sugerida'}
            </button>
          )}
        </div>
      )}
      <p className={`flex items-center gap-1.5 text-xs font-bold ${indeterminado ? 'text-red-700 dark:text-red-300' : 'text-blue-800 dark:text-blue-200'}`}>
        <FontAwesomeIcon icon={indeterminado ? faTriangleExclamation : faStairs} className="h-3 w-3 shrink-0" />
        {tituloDeLaSugerencia(s)}
      </p>
      {s.resultado !== 'sin_datos' && <p className="mt-1 text-slate-600 dark:text-slate-300">{s.textoAntiguedad}</p>}
      <p className="mt-0.5 text-slate-600 dark:text-slate-300">{s.motivo}</p>
      {s.alternativa && (
        <p className="mt-0.5 text-blue-700 dark:text-blue-300">
          Alternativa: {s.alternativaNombre || 'a prueba'}. {s.alternativa.motivo}
        </p>
      )}
      {s.alertas.filter((a) => a.codigo !== 'sin_datos' && !(indeterminado && a.codigo === 'umbral')).length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {s.alertas
            .filter((a) => a.codigo !== 'sin_datos' && !(indeterminado && a.codigo === 'umbral'))
            .map((a) => (
              <li key={a.codigo} className={`flex items-start gap-1 ${ALERTAS_ROJAS.has(a.codigo) ? 'font-semibold text-red-600 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'}`}>
                <FontAwesomeIcon icon={faTriangleExclamation} className="mt-0.5 h-2.5 w-2.5 shrink-0" />
                {a.texto}
              </li>
            ))}
        </ul>
      )}
      {precargada && s.resultado !== 'sin_datos' && <p className="mt-1 text-slate-500 dark:text-slate-400">Ya está precargada en el formulario: se puede cambiar.</p>}
      {onUsar && s.resultado !== 'sin_datos' && (
        <button type="button" onClick={onUsar} className="mt-2 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-blue-700 active:bg-blue-800">
          {textoUsar}
        </button>
      )}
    </div>
  );
};
