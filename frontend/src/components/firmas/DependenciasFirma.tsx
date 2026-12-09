import React, { useEffect, useMemo, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faLayerGroup, faArrowUp, faArrowDown, faTrash, faXmark, faCheck, faClock, faFileLines, faPlus, faCircleInfo, faGripVertical, faPenToSquare, faPaperPlane, faSitemap, faFileText, faCog, faSpinner } from "@fortawesome/free-solid-svg-icons";
import { DndContext, DragOverlay, pointerWithin, rectIntersection, PointerSensor, KeyboardSensor, useSensor, useSensors, useDroppable, type CollisionDetection, type DragStartEvent, type DragOverEvent, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, arrayMove, sortableKeyboardCoordinates, rectSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { estadosFirmaAPI } from "../../api/estadosFirma";
import { firmaDigitalAPI } from "../../api/firmaDigital";
import { sweetAlert } from "../../utils/sweetAlert";
import { usePuedeAbrir } from "../../hooks/usePuedeAbrir";
import { BadgePreview } from "../estados/piezasDeEstado";
import type { BaseFirma, EntidadFirma, EstadoFirma } from "@compartido/firmaDocumentos";

/**
 * DEPENDENCIAS DE LA FIRMA (08/12/2026, «Dependencias debe ser como es en contratos, tanto en vacaciones como en
 * pedidos»). Mismo armado y mismas piezas que `contratos/DependencyFlowEditor.tsx`: «Sin asignar (fuera del flujo)»,
 * los pasos con subir / bajar / borrar, los estados se ARRASTRAN entre pasos (los del mismo paso son alternativas),
 * «Descartar cambios» / «Guardar flujo», y cada etapa muestra su carpeta de Dropbox Sign —las MISMAS que contratos:
 * Outbox, Pendbox, Requested signatures—. Reglas (las valida el server): un paso es de una sola etapa, los pasos siguen
 * pendiente → enviada → firmada, y las tres etapas del circuito no salen del flujo.
 */
const UNASSIGNED = "unassigned";
const ICONO_ETAPA: Record<BaseFirma, typeof faCheck> = { solicitud: faClock, envio_documentacion: faFileLines, pending: faPenToSquare, sent: faPaperPlane, signed: faCheck };
const TITULO_ETAPA: Record<BaseFirma, string> = { solicitud: "Solicitud", envio_documentacion: "Envío de documentación", pending: "Pendiente", sent: "Enviada", signed: "Firmada" };

/** Como en contratos: el contenedor bajo el puntero aunque esté vacío; si no, por intersección. */
const collisionDetection: CollisionDetection = (args) => {
  const p = pointerWithin(args);
  return p.length > 0 ? p : rectIntersection(args);
};

const nombreCarpeta = (ruta?: string | null): string => {
  const partes = (ruta || "").split("/").filter(Boolean);
  return partes[partes.length - 1] || ruta || "";
};

let secuencia = 0;
const nuevoPasoId = () => `paso-${Date.now()}-${secuencia++}`;

const Droppable: React.FC<{ id: string; className?: string; children: React.ReactNode }> = ({ id, className = "", children }) => {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={`${className} ${isOver ? "ring-2 ring-blue-400/60" : ""}`}>
      {children}
    </div>
  );
};

/** Chip arrastrable, como el de contratos: manija, badge, carpeta de Dropbox Sign (las etapas) y «sacar del flujo». */
const SortableChip: React.FC<{ estado: EstadoFirma; carpeta?: string | null; detalle?: string; categorias?: string; onRemove?: () => void }> = ({ estado, carpeta, detalle, categorias, onRemove }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: String(estado._id) });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1, touchAction: "none" as const };
  return (
    <span ref={setNodeRef} style={style} {...attributes} {...listeners} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-1.5 py-1 shadow-sm cursor-grab active:cursor-grabbing select-none">
      <FontAwesomeIcon icon={faGripVertical} className="h-3 w-3 text-gray-400 shrink-0" />
      <BadgePreview texto={estado.nombre} color={estado.color} icono={ICONO_ETAPA[estado.base]} />
      {categorias && <span className="text-[10px] text-gray-500 dark:text-gray-400 max-w-[160px] truncate" title={categorias}>{categorias}</span>}
      {carpeta && (
        <span className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/30 border-blue-100 dark:border-blue-800" title={detalle || carpeta}>
          <FontAwesomeIcon icon={faSitemap} className="h-3 w-3 shrink-0" />
          <span className="truncate max-w-[140px]">{nombreCarpeta(carpeta)}</span>
        </span>
      )}
      {onRemove && (
        <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={onRemove} title="Sacar del flujo" className="text-gray-400 hover:text-red-500 px-0.5">
          <FontAwesomeIcon icon={faXmark} className="h-3 w-3" />
        </button>
      )}
    </span>
  );
};

/** Mapa de contenedores (pasos y «Sin asignar») a partir del `paso` guardado de cada estado. */
const armar = (estados: EstadoFirma[]): { pasos: string[]; items: Record<string, string[]> } => {
  const numeros = [...new Set(estados.map((e) => e.paso).filter((p): p is number => typeof p === "number"))].sort((a, b) => a - b);
  const pasos = numeros.map(() => nuevoPasoId());
  const items: Record<string, string[]> = { [UNASSIGNED]: estados.filter((e) => typeof e.paso !== "number").map((e) => String(e._id)) };
  numeros.forEach((n, i) => (items[pasos[i]] = estados.filter((e) => e.paso === n).map((e) => String(e._id))));
  return { pasos, items };
};

export const DependenciasFirma: React.FC<{ entidad: EntidadFirma; estados: EstadoFirma[]; nombreCategoria: Map<string, string>; onGuardado: (estados: EstadoFirma[]) => void; onInfo: () => void }> = ({ entidad, estados, nombreCategoria, onGuardado, onInfo }) => {
  const puedeAbrir = usePuedeAbrir();
  const inicial = useMemo(() => armar(estados), [estados]);
  const [pasos, setPasos] = useState<string[]>(inicial.pasos);
  const [items, setItems] = useState<Record<string, string[]>>(inicial.items);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [carpetas, setCarpetas] = useState<Record<BaseFirma, string | null>>({ solicitud: null, envio_documentacion: null, pending: null, sent: null, signed: null });
  useEffect(() => {
    setPasos(inicial.pasos);
    setItems(inicial.items);
  }, [inicial]);
  useEffect(() => {
    firmaDigitalAPI
      .config()
      .then((c: any) => setCarpetas({ solicitud: null, envio_documentacion: null, pending: c?.outboxCarpeta || null, sent: c?.pendienteFirmaCarpeta || null, signed: c?.firmadosCarpeta || null }))
      .catch(() => undefined);
  }, []);

  const porId = useMemo(() => new Map(estados.map((e) => [String(e._id), e])), [estados]);
  const firma = (ps: string[], it: Record<string, string[]>) => JSON.stringify(ps.map((p) => it[p] || []).filter((x) => x.length));
  const sucio = firma(pasos, items) !== firma(inicial.pasos, inicial.items);
  const esPedido = entidad === "pedido";

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const findContainer = (id: string): string | undefined => (id === UNASSIGNED || pasos.includes(id) ? id : Object.keys(items).find((k) => items[k].includes(id)));

  const onDragStart = (e: DragStartEvent) => setActiveId(String(e.active.id));
  const onDragOver = (e: DragOverEvent) => {
    const aId = String(e.active.id);
    const overId = e.over ? String(e.over.id) : null;
    if (!overId) return;
    const from = findContainer(aId);
    const to = findContainer(overId);
    if (!from || !to || from === to) return;
    // Las tres etapas del circuito no salen del flujo.
    if (to === UNASSIGNED && porId.get(aId)?.esBase) return;
    setItems((prev) => {
      const toItems = prev[to] || [];
      const isContainer = overId === UNASSIGNED || pasos.includes(overId);
      const overIndex = isContainer ? toItems.length : toItems.indexOf(overId);
      const insertAt = overIndex >= 0 ? overIndex : toItems.length;
      return { ...prev, [from]: (prev[from] || []).filter((id) => id !== aId), [to]: [...toItems.slice(0, insertAt), aId, ...toItems.slice(insertAt)] };
    });
  };
  const onDragEnd = (e: DragEndEvent) => {
    const aId = String(e.active.id);
    const overId = e.over ? String(e.over.id) : null;
    setActiveId(null);
    if (!overId) return;
    const from = findContainer(aId);
    const to = findContainer(overId);
    if (!from || !to || from !== to) return;
    const arr = items[from] || [];
    const a = arr.indexOf(aId);
    const b = arr.indexOf(overId);
    if (a !== -1 && b !== -1 && a !== b) setItems((prev) => ({ ...prev, [from]: arrayMove(prev[from], a, b) }));
  };

  const addPaso = () => {
    const pid = nuevoPasoId();
    setPasos((p) => [...p, pid]);
    setItems((prev) => ({ ...prev, [pid]: [] }));
  };
  const removePaso = (pid: string) => {
    setItems((prev) => {
      const rest = { ...prev };
      const movidos = rest[pid] || [];
      delete rest[pid];
      rest[UNASSIGNED] = [...(rest[UNASSIGNED] || []), ...movidos];
      return rest;
    });
    setPasos((prev) => prev.filter((p) => p !== pid));
  };
  const movePaso = (i: number, d: -1 | 1) => setPasos((prev) => (i + d < 0 || i + d >= prev.length ? prev : arrayMove(prev, i, i + d)));
  const sacarDelFlujo = (id: string) => setItems((prev) => ({ ...Object.fromEntries(Object.entries(prev).map(([k, v]) => [k, v.filter((x) => x !== id)])), [UNASSIGNED]: [...(prev[UNASSIGNED] || []), id] }));

  const descartar = () => {
    const n = armar(estados);
    setPasos(n.pasos);
    setItems(n.items);
  };
  const guardar = async () => {
    setGuardando(true);
    try {
      onGuardado(await estadosFirmaAPI.guardarDependencias(entidad, pasos.map((p) => items[p] || []).filter((x) => x.length)));
      sweetAlert.success("Flujo guardado", "");
    } catch (e: any) {
      sweetAlert.error("No se guardó el flujo", e?.response?.data?.error || "");
    } finally {
      setGuardando(false);
    }
  };

  const chip = (id: string, enPaso: boolean) => {
    const e = porId.get(id);
    if (!e) return null;
    const cats = esPedido && !e.esBase && (e.categoriaIds || []).length ? (e.categoriaIds || []).map((c) => nombreCategoria.get(c) || "—").join(", ") : "";
    // La carpeta de Dropbox Sign va en la etapa del circuito: cuando el documento aparece ahí, pasa a ese estado.
    const carpeta = e.esBase ? carpetas[e.base] : null;
    const detalle = carpeta ? `${carpeta} — la misma carpeta de Dropbox Sign que contratos: cuando el documento ${esPedido ? "del pedido" : "de la solicitud"} aparece acá, pasa a «${e.nombre}» (con la firma por Dropbox Sign prendida).` : undefined;
    return <SortableChip key={id} estado={e} carpeta={carpeta} detalle={detalle} categorias={cats} onRemove={enPaso && !e.esBase ? () => sacarDelFlujo(id) : undefined} />;
  };
  const activo = activeId ? porId.get(activeId) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="inline-flex items-center gap-2 text-base font-bold text-gray-900 dark:text-gray-100">
            Orden de dependencias
            <button type="button" onClick={onInfo} title="¿Cómo funciona el flujo de dependencias?" aria-label="¿Cómo funciona el flujo de dependencias?" className="text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
              <FontAwesomeIcon icon={faCircleInfo} className="h-4 w-4" />
            </button>
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Los estados en el mismo paso son alternativas (uno u otro). Es independiente del orden visual. Cada paso es de una sola etapa y los pasos siguen el circuito: pendiente → enviada → firmada.</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" onClick={descartar} disabled={!sucio || guardando} className="px-3 py-2 rounded-md border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-all text-sm flex items-center gap-2 disabled:opacity-50">
            <FontAwesomeIcon icon={faXmark} />
            Descartar cambios
          </button>
          <button type="button" onClick={guardar} disabled={!sucio || guardando} className="px-3 py-2 rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-all text-sm flex items-center gap-2 disabled:opacity-50">
            <FontAwesomeIcon icon={guardando ? faSpinner : faCheck} spin={guardando} />
            Guardar flujo
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {puedeAbrir("/documents") && (
          <a href="/documents" title="Ver las carpetas de Dropbox (HelloSign y ARCA)" className="px-4 py-2 rounded border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors flex items-center gap-2 text-sm">
            <FontAwesomeIcon icon={faFileText} />
            <span>Dropbox | Documentos</span>
          </a>
        )}
        {puedeAbrir("/escaneo-dropbox") && (
          <a href="/escaneo-dropbox" title="Configuración del escaneo automático (intervalo, carpetas vigiladas)" className="px-4 py-2 rounded border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors flex items-center gap-2 text-sm">
            <FontAwesomeIcon icon={faCog} />
            <span>Configuración | Dropbox</span>
          </a>
        )}
      </div>

      <DndContext sensors={sensors} collisionDetection={collisionDetection} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
        <Droppable id={UNASSIGNED} className="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 bg-gray-50/60 dark:bg-gray-900/30 p-3">
          <p className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-widest mb-2">Sin asignar (fuera del flujo)</p>
          <SortableContext items={items[UNASSIGNED] || []} strategy={rectSortingStrategy}>
            <div className="flex flex-wrap gap-2 min-h-[40px]">{(items[UNASSIGNED] || []).length === 0 ? <span className="text-[11px] text-gray-400 italic self-center">Todos los estados están en el flujo.</span> : (items[UNASSIGNED] || []).map((id) => chip(id, false))}</div>
          </SortableContext>
        </Droppable>

        <div className="mt-4 space-y-3">
          {pasos.map((pid, i) => {
            const ids = items[pid] || [];
            const etapas = [...new Set(ids.map((id) => porId.get(id)?.base).filter(Boolean))] as BaseFirma[];
            const tieneBase = ids.some((id) => porId.get(id)?.esBase);
            return (
              <Droppable key={pid} id={pid} className="rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/40 dark:bg-blue-900/10 p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="inline-flex items-center gap-2 text-xs font-bold text-blue-700 dark:text-blue-300 uppercase tracking-widest">
                    <FontAwesomeIcon icon={faLayerGroup} className="h-3.5 w-3.5" />
                    Paso {i + 1}
                    {ids.length > 1 && <span className="normal-case tracking-normal text-[10px] text-gray-500 dark:text-gray-400">({ids.length} alternativas)</span>}
                    {etapas.length > 1 && <span className="normal-case tracking-normal text-[10px] text-red-500">mezcla etapas: separalos en pasos distintos</span>}
                    {etapas.length === 1 && <span className="normal-case tracking-normal text-[10px] text-gray-500 dark:text-gray-400">· {TITULO_ETAPA[etapas[0]]}</span>}
                  </span>
                  <div className="flex items-center gap-1">
                    <button onClick={() => movePaso(i, -1)} disabled={i === 0} title="Subir paso" className="p-1.5 rounded text-gray-500 hover:text-blue-600 hover:bg-blue-100 dark:hover:bg-blue-900/30 disabled:opacity-30 disabled:cursor-not-allowed">
                      <FontAwesomeIcon icon={faArrowUp} className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => movePaso(i, 1)} disabled={i === pasos.length - 1} title="Bajar paso" className="p-1.5 rounded text-gray-500 hover:text-blue-600 hover:bg-blue-100 dark:hover:bg-blue-900/30 disabled:opacity-30 disabled:cursor-not-allowed">
                      <FontAwesomeIcon icon={faArrowDown} className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => removePaso(pid)} disabled={tieneBase} title={tieneBase ? "Tiene una etapa del circuito: no se elimina" : "Eliminar paso (sus estados vuelven a Sin asignar)"} className="p-1.5 rounded text-gray-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 disabled:opacity-30 disabled:cursor-not-allowed">
                      <FontAwesomeIcon icon={faTrash} className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <SortableContext items={ids} strategy={rectSortingStrategy}>
                  <div className="flex flex-wrap gap-2 min-h-[40px]">{ids.length === 0 ? <span className="text-[11px] text-gray-400 italic self-center">Arrastrá acá los estados de este paso.</span> : ids.map((id) => chip(id, true))}</div>
                </SortableContext>
              </Droppable>
            );
          })}
        </div>

        <button type="button" onClick={addPaso} className="mt-3 inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-blue-300 dark:border-blue-700 text-blue-600 dark:text-blue-400 text-sm font-semibold hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors">
          <FontAwesomeIcon icon={faPlus} />
          Agregar paso
        </button>

        <DragOverlay>{activo ? <BadgePreview texto={activo.nombre} color={activo.color} icono={ICONO_ETAPA[activo.base]} /> : null}</DragOverlay>
      </DndContext>
    </div>
  );
};

export default DependenciasFirma;
