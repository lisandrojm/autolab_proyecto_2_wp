import React, { useEffect, useMemo, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faLayerGroup, faArrowUp, faArrowDown, faTrash, faXmark, faCheck, faMultiply, faPlus, faCircleInfo, faGripVertical, faPenToSquare, faPaperPlane } from "@fortawesome/free-solid-svg-icons";
import { estadosFirmaAPI } from "../../api/estadosFirma";
import { sweetAlert } from "../../utils/sweetAlert";
import { BadgePreview } from "../estados/piezasDeEstado";
import type { BaseFirma, EntidadFirma, EstadoFirma } from "@compartido/firmaDocumentos";

/**
 * DEPENDENCIAS DE LA FIRMA (08/12/2026, «son estados y dependencias, que sea igual que en contratos»). Mismo armado que
 * Contratos › Dependencias: «Sin asignar (fuera del flujo)», los pasos con subir / bajar / borrar, los estados de un
 * mismo paso son alternativas, y «Descartar cambios» / «Guardar flujo». En vez de arrastrar, cada estado tiene a qué
 * paso va. Reglas (las valida el server): un paso es de una sola etapa, los pasos respetan pendiente → enviada →
 * firmada, y las tres etapas del circuito no salen del flujo.
 */
const ICONO_ETAPA: Record<BaseFirma, typeof faCheck> = { pending: faPenToSquare, sent: faPaperPlane, signed: faCheck };
const TITULO_ETAPA: Record<BaseFirma, string> = { pending: "Pendiente", sent: "Enviada", signed: "Firmada" };

const armarPasos = (estados: EstadoFirma[]): string[][] => {
  const numeros = [...new Set(estados.map((e) => e.paso).filter((p): p is number => typeof p === "number"))].sort((a, b) => a - b);
  return numeros.map((n) => estados.filter((e) => e.paso === n).map((e) => String(e._id)));
};

export const DependenciasFirma: React.FC<{ entidad: EntidadFirma; estados: EstadoFirma[]; nombreCategoria: Map<string, string>; onGuardado: (estados: EstadoFirma[]) => void; onInfo: () => void }> = ({ entidad, estados, nombreCategoria, onGuardado, onInfo }) => {
  const original = useMemo(() => armarPasos(estados), [estados]);
  const [pasos, setPasos] = useState<string[][]>(original);
  const [guardando, setGuardando] = useState(false);
  useEffect(() => setPasos(original), [original]);

  const porId = useMemo(() => new Map(estados.map((e) => [String(e._id), e])), [estados]);
  const enFlujo = new Set(pasos.flat());
  const sinAsignar = estados.filter((e) => !enFlujo.has(String(e._id)));
  const sucio = JSON.stringify(pasos) !== JSON.stringify(original);
  const esPedido = entidad === "pedido";

  const sacar = (id: string, ps: string[][]) => ps.map((p) => p.filter((x) => x !== id));
  /** Mover un estado al paso `destino` (índice), a uno nuevo al final («nuevo») o fuera del flujo («fuera»). */
  const mover = (id: string, destino: number | "nuevo" | "fuera") =>
    setPasos((ps) => {
      const sin = sacar(id, ps);
      if (destino === "fuera") return sin;
      if (destino === "nuevo") return [...sin, [id]];
      return sin.map((p, i) => (i === destino ? [...p, id] : p));
    });
  const moverPaso = (i: number, d: -1 | 1) =>
    setPasos((ps) => {
      const j = i + d;
      if (j < 0 || j >= ps.length) return ps;
      const n = [...ps];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  const borrarPaso = (i: number) => setPasos((ps) => ps.filter((_, j) => j !== i));

  const guardar = async () => {
    setGuardando(true);
    try {
      const nuevos = await estadosFirmaAPI.guardarDependencias(entidad, pasos.filter((p) => p.length > 0));
      onGuardado(nuevos);
      sweetAlert.success("Flujo guardado", "");
    } catch (e: any) {
      sweetAlert.error("No se guardó el flujo", e?.response?.data?.error || "");
    } finally {
      setGuardando(false);
    }
  };

  const Chip: React.FC<{ id: string; i: number | null }> = ({ id, i }) => {
    const e = porId.get(id);
    if (!e) return null;
    const cats = esPedido && !e.esBase && (e.categoriaIds || []).length ? (e.categoriaIds || []).map((c) => nombreCategoria.get(c) || "—").join(", ") : "";
    return (
      <div className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 py-1.5">
        <FontAwesomeIcon icon={faGripVertical} className="h-3 w-3 text-gray-400" />
        <BadgePreview texto={e.nombre} color={e.color} icono={ICONO_ETAPA[e.base]} />
        <span className="text-[10px] text-gray-500 dark:text-gray-400">{TITULO_ETAPA[e.base]}{cats ? ` · ${cats}` : ""}</span>
        <select
          value={i === null ? "fuera" : String(i)}
          onChange={(ev) => mover(id, ev.target.value === "fuera" || ev.target.value === "nuevo" ? (ev.target.value as "fuera" | "nuevo") : Number(ev.target.value))}
          title="A qué paso va"
          aria-label={`Paso de ${e.nombre}`}
          className="ml-1 px-1.5 py-0.5 text-[11px] rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200"
        >
          {pasos.map((_, k) => (
            <option key={k} value={String(k)}>
              Paso {k + 1}
            </option>
          ))}
          <option value="nuevo">Paso nuevo</option>
          {!e.esBase && <option value="fuera">Fuera del flujo</option>}
        </select>
        {i !== null && !e.esBase && (
          <button type="button" onClick={() => mover(id, "fuera")} title="Sacar del flujo" aria-label={`Sacar ${e.nombre} del flujo`} className="p-1 text-gray-400 hover:text-red-600">
            <FontAwesomeIcon icon={faXmark} className="h-3 w-3" />
          </button>
        )}
      </div>
    );
  };

  return (
    <section>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-base font-bold text-gray-800 dark:text-gray-100 flex items-center gap-2">
            Orden de dependencias
            <button type="button" onClick={onInfo} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300" aria-label="Información">
              <FontAwesomeIcon icon={faCircleInfo} className="h-3.5 w-3.5" />
            </button>
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400">Los estados en el mismo paso son alternativas (uno u otro). Cada paso es de una sola etapa y los pasos siguen el circuito: pendiente → enviada → firmada.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setPasos(original)} disabled={!sucio || guardando} className="btn-secondary inline-flex items-center gap-2 disabled:opacity-50">
            <FontAwesomeIcon icon={faMultiply} />
            Descartar cambios
          </button>
          <button type="button" onClick={guardar} disabled={!sucio || guardando} className="btn-primary inline-flex items-center gap-2 disabled:opacity-50">
            <FontAwesomeIcon icon={faCheck} />
            {guardando ? "Guardando..." : "Guardar flujo"}
          </button>
        </div>
      </div>

      {/* Sin asignar (fuera del flujo) */}
      <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 p-3">
        <p className="mb-2 text-xs font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400">Sin asignar (fuera del flujo)</p>
        <div className="flex flex-wrap gap-2 min-h-[32px]">{sinAsignar.length === 0 ? <span className="text-[11px] text-gray-400 italic self-center">Todos los estados están en el flujo.</span> : sinAsignar.map((e) => <Chip key={e._id} id={String(e._id)} i={null} />)}</div>
      </div>

      <div className="mt-4 space-y-3">
        {pasos.map((ids, i) => {
          const etapas = [...new Set(ids.map((id) => porId.get(id)?.base).filter(Boolean))] as BaseFirma[];
          const tieneBase = ids.some((id) => porId.get(id)?.esBase);
          return (
            <div key={i} className="rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/40 dark:bg-blue-900/10 p-3">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="inline-flex items-center gap-2 text-xs font-bold text-blue-700 dark:text-blue-300 uppercase tracking-widest">
                  <FontAwesomeIcon icon={faLayerGroup} className="h-3.5 w-3.5" />
                  Paso {i + 1}
                  {etapas.length === 1 && <span className="normal-case tracking-normal text-[10px] text-gray-500 dark:text-gray-400">· {TITULO_ETAPA[etapas[0]]}</span>}
                  {ids.length > 1 && <span className="normal-case tracking-normal text-[10px] text-gray-500 dark:text-gray-400">({ids.length} alternativas)</span>}
                  {etapas.length > 1 && <span className="normal-case tracking-normal text-[10px] text-red-500">mezcla etapas: separalos en pasos distintos</span>}
                </span>
                <div className="flex items-center gap-1">
                  <button onClick={() => moverPaso(i, -1)} disabled={i === 0} title="Subir paso" className="p-1.5 rounded text-gray-500 hover:text-blue-600 hover:bg-blue-100 dark:hover:bg-blue-900/30 disabled:opacity-30 disabled:cursor-not-allowed">
                    <FontAwesomeIcon icon={faArrowUp} className="h-3.5 w-3.5" />
                  </button>
                  <button onClick={() => moverPaso(i, 1)} disabled={i === pasos.length - 1} title="Bajar paso" className="p-1.5 rounded text-gray-500 hover:text-blue-600 hover:bg-blue-100 dark:hover:bg-blue-900/30 disabled:opacity-30 disabled:cursor-not-allowed">
                    <FontAwesomeIcon icon={faArrowDown} className="h-3.5 w-3.5" />
                  </button>
                  <button onClick={() => borrarPaso(i)} disabled={tieneBase} title={tieneBase ? "Tiene una etapa del circuito: no se borra" : "Eliminar paso (sus estados vuelven a Sin asignar)"} className="p-1.5 rounded text-gray-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 disabled:opacity-30 disabled:cursor-not-allowed">
                    <FontAwesomeIcon icon={faTrash} className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 min-h-[40px]">{ids.length === 0 ? <span className="text-[11px] text-gray-400 italic self-center">Elegí «Paso {i + 1}» en un estado para traerlo acá.</span> : ids.map((id) => <Chip key={id} id={id} i={i} />)}</div>
            </div>
          );
        })}
        <button type="button" onClick={() => setPasos((ps) => [...ps, []])} className="inline-flex items-center gap-2 px-3 py-1.5 text-sm rounded border border-blue-600 text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:border-blue-400 dark:hover:bg-blue-900/30">
          <FontAwesomeIcon icon={faPlus} className="h-3 w-3" />
          Agregar paso
        </button>
      </div>
    </section>
  );
};

export default DependenciasFirma;
