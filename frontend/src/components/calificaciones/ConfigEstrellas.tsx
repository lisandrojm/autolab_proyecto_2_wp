import React, { useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faStar, faSpinner, faCheck } from "@fortawesome/free-solid-svg-icons";
import { faStar as faStarVacia } from "@fortawesome/free-regular-svg-icons";
import { ESTRELLAS, REGLAS_POR_DEFECTO, ReglasEstrellas, TEXTO_ESTRELLAS, validarReglas } from "@compartido/reglasEstrellas";
import { guardarReglasEstrellas, useReglasEstrellas } from "./useReglasEstrellas";

/*
  CONFIGURAR LAS ESTRELLAS (pedido del 01/12/2026). Vive en Configuración › Calificaciones: al calificar
  no se ve nada de esto, la regla actúa sola (elegir 3 guarda 2 sin avisar). Sólo un Admin guarda.

  Para cada estrella: se guarda como ella misma, como otra (ej. elegir 3 guarda 2), o está anulada y no
  se puede elegir. Vale para lo que se califique de ahí en adelante: lo ya guardado no cambia.
*/

const ANULADA = "anulada";

export const ConfigEstrellas: React.FC = () => {
  const { reglas, puedeConfigurar } = useReglasEstrellas();
  const [borrador, setBorrador] = useState<ReglasEstrellas>(reglas);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [guardado, setGuardado] = useState(false);

  useEffect(() => setBorrador(reglas), [reglas]);

  const cambiar = (n: number, valor: string) => {
    setGuardado(false);
    setBorrador((b) => ({ ...b, [n]: valor === ANULADA ? null : Number(valor) }));
  };

  const guardar = async () => {
    const e = validarReglas(borrador);
    if (e) return setError(e);
    setGuardando(true);
    setError("");
    try {
      await guardarReglasEstrellas(borrador);
      setGuardado(true);
    } catch (err: any) {
      setError(err?.response?.data?.error || "No se pudieron guardar las reglas.");
    } finally {
      setGuardando(false);
    }
  };

  const cambio = JSON.stringify(borrador) !== JSON.stringify(reglas);

  return (
    <div className="max-w-xl space-y-3">
      <p className="text-sm text-gray-500 dark:text-gray-400">
        Qué pasa con cada estrella cuando alguien califica a una persona: se guarda como ella misma, como otra (por ejemplo, elegir 3 guarda 2) o queda anulada y no se puede elegir. Quien califica no ve esta regla. Vale para las calificaciones nuevas; las ya guardadas no cambian.
      </p>
      {ESTRELLAS.map((n) => {
        const v = borrador[n];
        return (
          <div key={n} className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3 dark:border-gray-700 dark:bg-gray-800">
            <div className="min-w-0">
              <span className="inline-flex gap-0.5 text-amber-400" aria-label={`${n} estrellas`}>
                {ESTRELLAS.map((k) => (
                  <FontAwesomeIcon key={k} icon={k <= n ? faStar : faStarVacia} className={k <= n ? "text-sm" : "text-sm text-gray-300 dark:text-gray-600"} />
                ))}
              </span>
              <p className="text-xs text-gray-500 dark:text-gray-400">{TEXTO_ESTRELLAS[n]}</p>
            </div>
            <select
              value={v === null ? ANULADA : String(v)}
              disabled={!puedeConfigurar}
              onChange={(e) => cambiar(n, e.target.value)}
              className={`rounded-lg border px-2 py-1.5 text-sm disabled:opacity-70 dark:bg-gray-900 ${v === null ? "border-red-300 text-red-600 dark:border-red-800 dark:text-red-400" : v !== n ? "border-amber-300 text-amber-700 dark:border-amber-700 dark:text-amber-300" : "border-gray-300 text-gray-800 dark:border-gray-600 dark:text-gray-100"}`}
            >
              <option value={String(n)}>Normal (se guarda como {n})</option>
              {ESTRELLAS.filter((k) => k !== n).map((k) => (
                <option key={k} value={String(k)}>
                  Se guarda como {k}
                </option>
              ))}
              <option value={ANULADA}>Anulada (no se puede elegir)</option>
            </select>
          </div>
        );
      })}
      {error && <p className="text-sm font-medium text-red-600 dark:text-red-400">{error}</p>}
      {puedeConfigurar ? (
        <div className="flex items-center justify-between gap-2 pt-1">
          <button type="button" onClick={() => { setGuardado(false); setBorrador(REGLAS_POR_DEFECTO); }} className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400">
            Volver a las de siempre (3 anulada)
          </button>
          <div className="flex items-center gap-3">
            {guardado && !cambio && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-green-600 dark:text-green-400">
                <FontAwesomeIcon icon={faCheck} /> Guardado
              </span>
            )}
            <button type="button" onClick={guardar} disabled={guardando || !cambio} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
              {guardando && <FontAwesomeIcon icon={faSpinner} spin />}
              Guardar
            </button>
          </div>
        </div>
      ) : (
        <p className="text-xs text-gray-500 dark:text-gray-400">Sólo un administrador puede cambiarlas.</p>
      )}
    </div>
  );
};
