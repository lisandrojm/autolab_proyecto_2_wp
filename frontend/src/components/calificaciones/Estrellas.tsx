import React, { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faStar, faStarHalfStroke, faGear } from "@fortawesome/free-solid-svg-icons";
import { faStar as faStarVacia } from "@fortawesome/free-regular-svg-icons";
import { TEXTO_ESTRELLAS, estrellasAGuardar, estrellasElegibles } from "@compartido/reglasEstrellas";
import { useReglasEstrellas } from "./useReglasEstrellas";
import { ConfigEstrellasModal } from "./ConfigEstrellasModal";

/*
  LAS ESTRELLAS DE LAS CALIFICACIONES. Las usan el escritorio y el móvil.

  Qué estrella se puede tocar y con cuántas se guarda lo configura cada tenant (01/12/2026, ver
  `compartido/reglasEstrellas.ts`). Por defecto el 3 está anulado: no se toca, pero se pinta solo al
  elegir 4 o 5. Si una estrella se guarda como otra (ej. 3 → 2), se avisa debajo antes de guardar.
  Un Admin ve el engranaje para configurarlas.
*/

const TEXTO = TEXTO_ESTRELLAS;

interface InputProps {
  valor: number;
  onChange: (estrellas: number) => void;
  disabled?: boolean;
}

export const EstrellasInput: React.FC<InputProps> = ({ valor, onChange, disabled }) => {
  const [sobre, setSobre] = useState(0);
  const [configurando, setConfigurando] = useState(false);
  const { reglas, puedeConfigurar } = useReglasEstrellas();
  const elegibles = estrellasElegibles(reglas);
  const mostrada = sobre || valor;
  const guardada = mostrada ? estrellasAGuardar(reglas, mostrada) : null;
  // Si cambiaron las reglas y la elegida quedó anulada, se descarta.
  React.useEffect(() => {
    if (valor && !elegibles.includes(valor)) onChange(0);
  }, [valor, elegibles.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="flex items-center gap-1" onMouseLeave={() => setSobre(0)}>
        {[1, 2, 3, 4, 5].map((n) => {
          const elegible = elegibles.includes(n);
          const llena = n <= mostrada;
          return (
            <button
              key={n}
              type="button"
              disabled={disabled || !elegible}
              onClick={() => elegible && onChange(n)}
              onMouseEnter={() => elegible && setSobre(n)}
              title={elegible ? `${n} ${n === 1 ? "estrella" : "estrellas"} · ${TEXTO[n]}${reglas[n as 1] !== n ? ` · se guarda como ${reglas[n as 1]}` : ""}` : `${n} ${n === 1 ? "estrella" : "estrellas"}: anulada, no se puede elegir`}
              aria-label={elegible ? `${n} estrellas` : `${n} estrellas (no disponible)`}
              className={`p-1 text-3xl leading-none transition-transform ${elegible && !disabled ? "cursor-pointer hover:scale-110 active:scale-95" : "cursor-default"} ${llena ? "text-amber-400" : "text-slate-300 dark:text-slate-600"} ${!elegible && !llena ? "opacity-40" : ""}`}
            >
              <FontAwesomeIcon icon={llena ? faStar : faStarVacia} />
            </button>
          );
        })}
      </div>
      <p className={`h-4 text-xs font-semibold ${mostrada ? "text-amber-600 dark:text-amber-400" : "text-slate-400"}`}>
        {mostrada ? TEXTO[mostrada] : "Elegí una calificación"}
        {mostrada && guardada && guardada !== mostrada ? <span className="font-normal text-slate-500 dark:text-slate-400"> · se guarda como {guardada} {guardada === 1 ? "estrella" : "estrellas"}</span> : null}
      </p>
      {puedeConfigurar && (
        <button type="button" onClick={() => setConfigurando(true)} className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-blue-600 dark:hover:text-blue-400">
          <FontAwesomeIcon icon={faGear} className="h-3 w-3" />
          Configurar estrellas
        </button>
      )}
      <ConfigEstrellasModal isOpen={configurando} onClose={() => setConfigurando(false)} />
    </div>
  );
};

interface VistaProps {
  /** 0 a 5. Admite decimales (el promedio): se redondea a media estrella. */
  valor: number;
  className?: string;
}

/** Cinco estrellas de sólo lectura. */
export const EstrellasVista: React.FC<VistaProps> = ({ valor, className = "" }) => {
  const medias = Math.round(valor * 2);
  return (
    <span className={`inline-flex items-center gap-px text-amber-400 ${className}`} aria-label={`${valor} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <FontAwesomeIcon key={n} icon={medias >= n * 2 ? faStar : medias === n * 2 - 1 ? faStarHalfStroke : faStarVacia} className={medias >= n * 2 - 1 ? "" : "text-slate-300 dark:text-slate-600"} />
      ))}
    </span>
  );
};

/** El promedio de una persona con su número y cuántas la forman; «Sin calificar» si no hay ninguna. */
export const CalificacionPromedio: React.FC<{ promedio?: number; cantidad?: number; compacta?: boolean }> = ({ promedio = 0, cantidad = 0, compacta }) => {
  if (!cantidad) return <span className="text-[11px] text-slate-400 dark:text-slate-500 whitespace-nowrap">Sin calificar</span>;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap" title={`${promedio.toFixed(1)} de 5 · ${cantidad} ${cantidad === 1 ? "calificación" : "calificaciones"}`}>
      <EstrellasVista valor={promedio} className={compacta ? "text-[10px]" : "text-xs"} />
      <span className={`font-bold text-slate-700 dark:text-slate-200 ${compacta ? "text-[10px]" : "text-xs"}`}>{promedio.toFixed(1)}</span>
      {!compacta && <span className="text-[11px] text-slate-400">({cantidad})</span>}
    </span>
  );
};
