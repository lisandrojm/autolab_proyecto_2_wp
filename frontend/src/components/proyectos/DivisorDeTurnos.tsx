import React, { useMemo, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faTriangleExclamation, faXmark } from "@fortawesome/free-solid-svg-icons";
import { textoDuracion } from "@compartido/horarioTurno";
import { textoDeDiasCortos } from "@compartido/coberturaTurnos";
import { textoHorario, type HorarioSede } from "@compartido/sedeDatos";
import {
  ventanaDeSede,
  cortesIguales,
  tramosDeCortes,
  moverCorte,
  estadoInicial,
  asignarDias,
  copiarADia,
  erroresDelReparto,
  resultadoDelReparto,
  aHora,
  type GrupoDelDivisor,
  type ResultadoDelReparto,
} from "@compartido/divisorTurnos";

/*
  DIVISOR DE TURNOS (04/12/2026): reemplaza al sugeridor. Parte la ventana de la sede en 1 a 4 turnos,
  iguales o a medida (arrastrando los bordes), con un reparto por grupo de días (Lu–Vi en 3, Sá en 1).
  Doble clic en un tramo para elegir qué turno del catálogo es. La lógica está en @compartido/divisorTurnos.
*/

export type TurnoDelDivisor = { _id: string; name: string; startTime?: string; endTime?: string; days?: number[]; horariosPorSede?: { sedeId: number; startTime: string; endTime: string; dias?: number[] }[] };

interface Props {
  sede: { id: number; nombre: string; horario?: HorarioSede | null; dias?: number[] | null };
  /** Los turnos que se pueden asignar (valen en la sede, sin los de sistema). */
  turnos: TurnoDelDivisor[];
  /** Los que la etiqueta ya tiene tildados (sin los de sistema), para arrancar desde ahí. */
  tildados: TurnoDelDivisor[];
  /** El proyecto como está en el formulario (para resolver el horario actual de cada día). */
  proyecto: { metadata?: { horariosPorSede?: unknown; sedeIds?: unknown; sedeId?: unknown } | null };
  /** Ids de los genéricos en orden (Mañana, Tarde, Noche, Trasnoche) que existen en la sede. */
  genericos: string[];
  /** La etiqueta ya tiene turnos u horarios: se avisa que se reemplazan. */
  tieneAlgo: boolean;
  onAplicar: (r: ResultadoDelReparto) => void;
  onCerrar: () => void;
}

const DIAS = ["Do", "Lu", "Ma", "Mi", "Ju", "Vi", "Sá"];
const ORDEN_DIAS = [0, 1, 2, 3, 4, 5, 6];
const PISADAS = [0, 30, 60, 120, 180];
const COLORES = ["bg-sky-500/80", "bg-amber-500/80", "bg-indigo-500/80", "bg-emerald-500/80"];

export const DivisorDeTurnos: React.FC<Props> = ({ sede, turnos, tildados, proyecto, genericos, tieneAlgo, onAplicar, onCerrar }) => {
  const v = ventanaDeSede(sede.horario);
  const diasSede = sede.dias && sede.dias.length ? sede.dias : ORDEN_DIAS;
  const [grupos, setGrupos] = useState<GrupoDelDivisor[]>(() => (v ? estadoInicial(v, diasSede, tildados, proyecto, sede.id, genericos) : []));
  const [activo, setActivo] = useState(0);
  const [eligiendo, setEligiendo] = useState<number | null>(null);
  const barra = useRef<HTMLDivElement>(null);

  const g = grupos[activo];
  const errores = useMemo(() => erroresDelReparto(grupos), [grupos]);
  if (!v || !g) return null;

  const cambiarGrupo = (cambio: Partial<GrupoDelDivisor>) => setGrupos((gs) => gs.map((x, i) => (i === activo ? { ...x, ...cambio } : x)));

  /** Turnos para completar `n` tramos: los que ya están, después genéricos y otros que no se usen. */
  const completar = (ids: string[], n: number): string[] => {
    const out = ids.slice(0, n);
    for (const id of [...genericos, ...turnos.map((t) => t._id)]) {
      if (out.length >= n) break;
      if (!out.includes(id)) out.push(id);
    }
    while (out.length < n) out.push("");
    return out;
  };

  const elegirCantidad = (n: number) => cambiarGrupo({ shiftIds: completar(g.shiftIds, n), cortes: cortesIguales(v.largo, n, g.pisada), modo: "iguales" });
  const elegirModo = (modo: "iguales" | "medida") => cambiarGrupo(modo === "iguales" ? { modo, cortes: cortesIguales(v.largo, g.shiftIds.length, g.pisada) } : { modo });
  const elegirPisada = (pisada: number) => cambiarGrupo(g.modo === "iguales" ? { pisada, cortes: cortesIguales(v.largo, g.shiftIds.length, pisada) } : { pisada });

  const ponerDias = (dias: number[]) => {
    if (!dias.length) return;
    const r = asignarDias(grupos, activo, dias);
    setGrupos(r.grupos);
    setActivo(r.activo);
  };
  const alternarDia = (d: number) => ponerDias(g.dias.includes(d) ? g.dias.filter((x) => x !== d) : [...g.dias, d]);
  const copiar = (dia: number) => {
    const r = copiarADia(grupos, activo, dia);
    setGrupos(r.grupos);
    setActivo(r.activo);
  };

  // Arrastrar un borde: el minuto bajo el puntero, relativo a la barra.
  const arrastrar = (i: number) => (e: React.PointerEvent) => {
    e.preventDefault();
    const el = barra.current;
    if (!el) return;
    const mover = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const minuto = ((ev.clientX - r.left) / r.width) * v.largo;
      setGrupos((gs) => gs.map((x, j) => (j === activo ? { ...x, cortes: moverCorte(x.cortes, i, minuto, v.largo), modo: "medida" } : x)));
    };
    const soltar = () => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
  };

  const tramos = tramosDeCortes(v, g.cortes, g.pisada);
  const nombre = (id: string) => turnos.find((t) => t._id === id)?.name || "Elegir turno";
  const sinTurnos = ORDEN_DIAS.filter((d) => !grupos.some((x) => x.dias.includes(d)));
  const boton = (on: boolean) => `px-2.5 py-1 rounded-lg text-xs font-bold border transition-all ${on ? "border-blue-500 bg-blue-600 text-white" : "border-gray-200 text-gray-600 hover:border-blue-300 dark:border-gray-700 dark:text-gray-300"}`;
  const fin = (i: number) => (i === g.cortes.length - 1 ? v.largo : g.cortes[i + 1]);

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div role="dialog" aria-label="Dividir en turnos" className="bg-white dark:bg-gray-900 w-full max-w-2xl rounded-3xl shadow-2xl border border-gray-100 dark:border-gray-800 overflow-hidden">
        <div className="p-5 border-b border-gray-100 dark:border-gray-800 flex items-start justify-between">
          <div>
            <h3 className="text-sm font-bold text-gray-900 dark:text-white uppercase tracking-tight">Dividir en turnos</h3>
            <p className="text-[11px] text-gray-500 mt-0.5">
              {sede.nombre}: {textoHorario(sede.horario ?? null)}
            </p>
          </div>
          <button type="button" onClick={onCerrar} className="p-1 text-gray-400 hover:text-gray-600" aria-label="Cerrar">
            <FontAwesomeIcon icon={faXmark} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {grupos.length > 1 && (
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Grupos de días">
              {grupos.map((x, i) => (
                <button key={i} type="button" role="tab" aria-selected={i === activo} onClick={() => setActivo(i)} className={boton(i === activo)}>
                  {textoDeDiasCortos(x.dias)}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-3 text-xs font-bold text-gray-700 dark:text-gray-200">
            <span className="text-[10px] uppercase tracking-widest text-gray-400 w-16">Ventana</span>
            <span>{aHora(v.inicio)}</span>
            <span className="flex-1 border-t border-gray-300 dark:border-gray-600" />
            <span>{aHora(v.inicio + v.largo)}</span>
            <span className="text-gray-400 font-semibold">({textoDuracion(aHora(v.inicio), aHora(v.inicio + v.largo)) || "24 h"})</span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[10px] uppercase tracking-widest text-gray-400 w-16">Dividir en</span>
            <div className="flex gap-1">
              {[1, 2, 3, 4].map((n) => (
                <button key={n} type="button" onClick={() => elegirCantidad(n)} className={boton(g.shiftIds.length === n)} aria-label={`${n} turnos`}>
                  {n}
                </button>
              ))}
            </div>
            <span className="text-xs text-gray-500">turnos</span>
            <label className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300">
              <input type="radio" checked={g.modo === "iguales"} onChange={() => elegirModo("iguales")} /> iguales
            </label>
            <label className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300">
              <input type="radio" checked={g.modo === "medida"} onChange={() => elegirModo("medida")} /> a medida
            </label>
            {g.shiftIds.length > 1 && (
              <label className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300 ml-auto">
                se pisan
                <select value={g.pisada} onChange={(e) => elegirPisada(Number(e.target.value))} className="rounded-md border border-gray-200 bg-white px-1.5 py-0.5 dark:border-gray-700 dark:bg-gray-800" aria-label="Pisada">
                  {PISADAS.map((m) => (
                    <option key={m} value={m}>
                      {m === 0 ? "nada" : m < 60 ? `${m} min` : `${m / 60} h`}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <div>
            <div ref={barra} className="relative h-20 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden select-none" aria-label="Reparto">
              {tramos.map((t, i) => {
                const izq = (g.cortes[i] / v.largo) * 100;
                const ancho = ((fin(i) - g.cortes[i]) / v.largo) * 100;
                return (
                  <div
                    key={i}
                    data-tramo={i}
                    onDoubleClick={() => setEligiendo(i)}
                    className={`absolute inset-y-0 ${COLORES[i % COLORES.length]} flex flex-col items-center justify-center px-1 text-white cursor-default`}
                    style={{ left: `${izq}%`, width: `${ancho}%` }}
                    title="Doble clic para elegir el turno"
                  >
                    {eligiendo === i ? (
                      <select
                        autoFocus
                        value={g.shiftIds[i]}
                        onChange={(e) => {
                          cambiarGrupo({ shiftIds: g.shiftIds.map((x, j) => (j === i ? e.target.value : x)) });
                          setEligiendo(null);
                        }}
                        onBlur={() => setEligiendo(null)}
                        className="max-w-full rounded bg-white text-gray-900 text-xs px-1 py-0.5"
                        aria-label={`Turno del tramo ${i + 1}`}
                      >
                        {!g.shiftIds[i] && <option value="">Elegir…</option>}
                        {turnos.map((x) => (
                          <option key={x._id} value={x._id}>
                            {x.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-xs font-bold truncate max-w-full">{nombre(g.shiftIds[i])}</span>
                    )}
                    <span className="text-[10px] font-semibold opacity-90 truncate max-w-full">
                      {t.desde}–{t.hasta}
                    </span>
                  </div>
                );
              })}
              {g.cortes.slice(1).map((c, k) => (
                <div
                  key={k}
                  role="separator"
                  aria-label={`Borde ${k + 1}`}
                  onPointerDown={arrastrar(k + 1)}
                  className="absolute inset-y-0 w-3 -ml-1.5 cursor-ew-resize flex justify-center z-10 group"
                  style={{ left: `${(c / v.largo) * 100}%` }}
                >
                  <span className="w-1 h-full bg-white/90 group-hover:bg-white shadow" />
                </div>
              ))}
            </div>
            <p className="mt-1 text-[10px] text-gray-400">↔ arrastrá los bordes · doble clic en un tramo para elegir el turno</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] uppercase tracking-widest text-gray-400 w-16">Días</span>
            <div className="flex gap-1">
              {ORDEN_DIAS.map((d) => (
                <button key={d} type="button" onClick={() => alternarDia(d)} className={boton(g.dias.includes(d))} aria-pressed={g.dias.includes(d)}>
                  {DIAS[d]}
                </button>
              ))}
            </div>
            <div className="flex gap-1 ml-auto">
              <button type="button" onClick={() => ponerDias([1, 2, 3, 4, 5])} className={boton(false)}>
                Lu–Vi
              </button>
              <button type="button" onClick={() => ponerDias(ORDEN_DIAS)} className={boton(false)}>
                Todos
              </button>
              {!(g.dias.length === 1 && g.dias[0] === 6) && (
                <button type="button" onClick={() => copiar(6)} className={boton(false)}>
                  Copiar a Sá
                </button>
              )}
              {!(g.dias.length === 1 && g.dias[0] === 0) && (
                <button type="button" onClick={() => copiar(0)} className={boton(false)}>
                  Copiar a Do
                </button>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-gray-100 dark:border-gray-800 divide-y divide-gray-100 dark:divide-gray-800">
            {grupos.map((x, i) => (
              <div key={i} className="px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <span className="font-bold text-gray-900 dark:text-white w-24">{textoDeDiasCortos(x.dias)}</span>
                {tramosDeCortes(v, x.cortes, x.pisada).map((t, j) => (
                  <span key={j} className="text-gray-600 dark:text-gray-300">
                    <span className="font-semibold">{nombre(x.shiftIds[j])}</span> {t.desde}–{t.hasta} <span className="text-gray-400">· {textoDuracion(t.desde, t.hasta)}</span>
                  </span>
                ))}
              </div>
            ))}
            {sinTurnos.length > 0 && <p className="px-3 py-2 text-[11px] text-gray-500">Sin turnos: {textoDeDiasCortos(sinTurnos)}</p>}
          </div>

          {errores.map((e) => (
            <p key={e} className="text-[11px] font-semibold text-red-600 dark:text-red-400">
              {e}
            </p>
          ))}
          {turnos.length === 0 && <p className="text-[11px] font-semibold text-red-600 dark:text-red-400">No hay turnos que valgan en {sede.nombre}; crealos en Admin General › Turnos.</p>}
          {tieneAlgo && errores.length === 0 && (
            <p className="flex items-start gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-200">
              <FontAwesomeIcon icon={faTriangleExclamation} className="h-3 w-3 mt-0.5" />
              Se reemplazan los turnos y horarios de esta sede en el proyecto (los de sistema, como Oficina, quedan como están). Los horarios valen para todas las áreas del proyecto en {sede.nombre}.
            </p>
          )}
        </div>

        <div className="p-4 border-t border-gray-100 dark:border-gray-800 flex justify-end gap-2">
          <button type="button" onClick={onCerrar} className="px-4 py-2 text-xs font-bold text-gray-500 hover:text-gray-700 uppercase tracking-widest border border-gray-100 dark:border-gray-800 rounded-2xl">
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onAplicar(resultadoDelReparto(v, grupos, turnos, sede.id))}
            disabled={errores.length > 0 || turnos.length === 0}
            className="px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-2xl uppercase tracking-widest"
          >
            Aplicar
          </button>
        </div>
      </div>
    </div>
  );
};
