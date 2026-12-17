import React, { useCallback, useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faScaleBalanced } from "@fortawesome/free-solid-svg-icons";
import { compensatoriosAPI, type MovimientoDelParte } from "../../api/compensatorios";
import { ETIQUETA_TIPO, ETIQUETA_ESTADO } from "@compartido/compensatorios/reglas";
import { fechaDM, errorDe } from "./comunes";
import { sweetAlert } from "../../utils/sweetAlert";

/**
 * COMPENSATORIOS DE UN PARTE (15/12/2026), en el detalle de la novedad: qué generó (feriado o franco
 * trabajado) y qué descontó, con validar ahí mismo lo que me toca. Sin movimientos (o sin acceso), no se muestra.
 */
export const CompensatoriosDelParte: React.FC<{ novedadId: string }> = ({ novedadId }) => {
  const [movs, setMovs] = useState<MovimientoDelParte[]>([]);
  const [procesando, setProcesando] = useState(false);

  const cargar = useCallback(() => {
    compensatoriosAPI
      .deLaNovedad(novedadId)
      .then(setMovs)
      .catch(() => setMovs([]));
  }, [novedadId]);
  useEffect(() => cargar(), [cargar]);

  if (!movs.length) return null;
  const pendientes = movs.filter((m) => m.puedoValidar);

  const validar = async () => {
    setProcesando(true);
    try {
      const { hechos, saltados } = await compensatoriosAPI.validar(
        pendientes.map((m) => m._id),
        "confirmar",
      );
      if (saltados.length) sweetAlert.warning("Algunos no se validaron", saltados.join("\n"));
      else sweetAlert.success(`${hechos} ${hechos === 1 ? "día validado" : "días validados"}`);
      cargar();
      window.dispatchEvent(new Event("compensatorios:contadores"));
    } catch (e) {
      sweetAlert.error("No se pudo validar", errorDe(e));
    } finally {
      setProcesando(false);
    }
  };

  return (
    <div className="mb-4 rounded-lg border border-gray-100 bg-white p-3 shadow-sm dark:border-gray-700/50 dark:bg-gray-800">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h4 className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">
          <FontAwesomeIcon icon={faScaleBalanced} /> Compensatorios de este parte
        </h4>
        {pendientes.length > 0 && (
          <button onClick={validar} disabled={procesando} className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
            {procesando ? "Validando..." : `Validar ${pendientes.length}`}
          </button>
        )}
      </div>
      <ul className="space-y-1 text-sm">
        {movs.map((m) => (
          <li key={m._id} className="flex flex-wrap items-center gap-2">
            <span className={`font-semibold ${m.cantidad < 0 ? "text-red-600" : "text-emerald-600 dark:text-emerald-400"}`}>{m.cantidad > 0 ? `+${m.cantidad}` : m.cantidad}</span>
            <span className="text-gray-800 dark:text-gray-200">{m.persona}</span>
            <span className="text-gray-500">
              · {m.feriado ? `${m.feriado.nombre} (${m.feriado.tipo})` : ETIQUETA_TIPO[m.tipo]} · {fechaDM(m.fechaOrigen)}
            </span>
            <span className={`rounded px-1.5 py-0.5 text-[11px] ${m.estado === "PENDING_VALIDATION" ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300" : "bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300"}`}>
              {m.cantidad < 0 ? "Descontado" : ETIQUETA_ESTADO[m.estado]}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};
