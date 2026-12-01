import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faStar, faXmark, faSpinner } from "@fortawesome/free-solid-svg-icons";
import { faStar as faStarVacia } from "@fortawesome/free-regular-svg-icons";
import { ESTRELLAS, REGLAS_POR_DEFECTO, ReglasEstrellas, TEXTO_ESTRELLAS, validarReglas } from "@compartido/reglasEstrellas";
import { guardarReglasEstrellas, useReglasEstrellas } from "./useReglasEstrellas";

/*
  CONFIGURAR LAS ESTRELLAS (pedido del 01/12/2026). Sólo Admin.

  Para cada estrella: se guarda como ella misma, como otra (ej. elegir 3 guarda 2), o está anulada y no
  se puede elegir. Vale para lo que se califique de ahí en adelante: lo ya guardado no cambia.
*/

const ANULADA = "anulada";

export const ConfigEstrellasModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const { reglas } = useReglasEstrellas();
  const [borrador, setBorrador] = useState<ReglasEstrellas>(reglas);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (isOpen) {
      setBorrador(reglas);
      setError("");
    }
  }, [isOpen, reglas]);

  if (!isOpen) return null;

  const cambiar = (n: number, valor: string) => setBorrador((b) => ({ ...b, [n]: valor === ANULADA ? null : Number(valor) }));

  const guardar = async () => {
    const e = validarReglas(borrador);
    if (e) return setError(e);
    setGuardando(true);
    setError("");
    try {
      await guardarReglasEstrellas(borrador);
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.error || "No se pudieron guardar las reglas.");
    } finally {
      setGuardando(false);
    }
  };

  // Al body: se abre desde adentro de los modales de calificar (z-1000), que pueden tener transform.
  return createPortal(
    <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="w-full max-w-md overflow-hidden rounded-xl bg-white shadow-xl dark:bg-gray-800" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b border-gray-200 px-5 py-4 dark:border-gray-700">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Calificaciones</p>
            <h3 className="text-lg font-bold text-gray-900 dark:text-white">Configurar estrellas</h3>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200" aria-label="Cerrar">
            <FontAwesomeIcon icon={faXmark} className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3 px-5 py-4">
          <p className="text-xs text-gray-500 dark:text-gray-400">Elegí qué pasa con cada estrella cuando alguien califica. Vale para las calificaciones nuevas; las ya guardadas no cambian.</p>
          {ESTRELLAS.map((n) => {
            const v = borrador[n];
            return (
              <div key={n} className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-700">
                <div className="min-w-0">
                  <span className="inline-flex gap-px text-amber-400" aria-label={`${n} estrellas`}>
                    {ESTRELLAS.map((k) => (
                      <FontAwesomeIcon key={k} icon={k <= n ? faStar : faStarVacia} className={k <= n ? "text-xs" : "text-xs text-gray-300 dark:text-gray-600"} />
                    ))}
                  </span>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">{TEXTO_ESTRELLAS[n]}</p>
                </div>
                <select
                  value={v === null ? ANULADA : String(v)}
                  onChange={(e) => cambiar(n, e.target.value)}
                  className={`rounded-lg border px-2 py-1.5 text-sm dark:bg-gray-900 ${v === null ? "border-red-300 text-red-600 dark:border-red-800 dark:text-red-400" : v !== n ? "border-amber-300 text-amber-700 dark:border-amber-700 dark:text-amber-300" : "border-gray-300 text-gray-800 dark:border-gray-600 dark:text-gray-100"}`}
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
          {error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-gray-200 px-5 py-3 dark:border-gray-700">
          <button type="button" onClick={() => setBorrador(REGLAS_POR_DEFECTO)} className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400">
            Volver a las de siempre (3 anulada)
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-semibold text-gray-700 dark:border-gray-600 dark:text-gray-200">
              Cancelar
            </button>
            <button type="button" onClick={guardar} disabled={guardando} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
              {guardando && <FontAwesomeIcon icon={faSpinner} spin />}
              Guardar
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
