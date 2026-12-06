import React, { useEffect, useState, useMemo } from "react";
import { infoAPI, InfoItem } from "../api/info";
import { PageLayout } from "../components/ui/PageLayout";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { SearchAndFilters } from "../components/ui/SearchAndFilters";
import { faBuilding, faTable, faGrip, faPlus, faEdit, faTrash, faGripVertical, faLocationDot, faClock } from "@fortawesome/free-solid-svg-icons";
import { erroresDeHorario, cruzaMedianoche, normalizarDias, normalizarDireccion, normalizarHorario, textoDias, textoDireccionCorta, textoDireccionCompleta, textoHorario, type DireccionSede, type HorarioSede } from "@compartido/sedeDatos";
import { DIAS_SEMANA } from "../components/contratos/DiasDeTrabajo";
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { Modal } from "../components/ui/Modal";
import { Card } from "../components/ui/Card";
import { sweetAlert } from "../utils/sweetAlert";

import { getHelp, hasHelp } from "../data/help/helpContent";
import { TablaConEncabezadoFijo } from "../components/ui/TablaConEncabezadoFijo";

interface SedeForm {
  nombre: string;
  direccion: Required<DireccionSede>;
  /** null = sin horario cargado (nunca se asume 24 hs). */
  horarioTipo: "24hs" | "rango" | null;
  desde: string;
  hasta: string;
  /** Días en que abre (0 = domingo). Vacío = sin cargar. */
  dias: number[];
}
const DIRECCION_VACIA: Required<DireccionSede> = { calle: "", numero: "", pisoDepto: "", localidad: "", provincia: "", codigoPostal: "", referencia: "" };
const FORM_VACIO: SedeForm = { nombre: "", direccion: DIRECCION_VACIA, horarioTipo: null, desde: "", hasta: "", dias: [] };

/** El horario del formulario como lo guarda el server (null si no hay). */
const horarioDelForm = (f: SedeForm): HorarioSede | null =>
  f.horarioTipo === "24hs" ? { tipo: "24hs" } : f.horarioTipo === "rango" ? { tipo: "rango", desde: f.desde, hasta: f.hasta } : null;

/** Lunes primero, como las tarjetas de Turnos. */
const ORDEN_DIAS = [1, 2, 3, 4, 5, 6, 0];

/**
 * El cuerpo de la tarjeta de una sede, con la misma estructura que la de Turnos: horario con reloj,
 * los días como etiquetas y la dirección. Sin días cargados no se muestran etiquetas: los turnos
 * valen ahí todos los días.
 */
const TarjetaSede: React.FC<{ sede: InfoItem }> = ({ sede }) => {
  const direccion = textoDireccionCorta(sede.data?.direccion);
  const horario = textoHorario(sede.data?.horario);
  const dias = normalizarDias(sede.data?.dias);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-200">
        <FontAwesomeIcon icon={faClock} className="text-blue-500 dark:text-blue-400 w-4" />
        <span>{horario ? horario.replace(/(\d{2}:\d{2})–(\d{2}:\d{2})/, "$1 — $2 hs") : "Sin horario"}</span>
      </div>
      {dias && (
        <div className="flex flex-wrap gap-1">
          {ORDEN_DIAS.filter((d) => dias.includes(d)).map((d) => (
            <span key={d} className="text-[10px] px-2 py-0.5 bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded-md font-medium uppercase">
              {DIAS_SEMANA[d].largo.slice(0, 3)}
            </span>
          ))}
        </div>
      )}
      {direccion && (
        <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate" title={textoDireccionCompleta(sede.data?.direccion)}>
          <FontAwesomeIcon icon={faLocationDot} className="mr-1.5 w-3 text-gray-400" />
          {direccion}
        </p>
      )}
    </div>
  );
};

/**
 * Una fila de la tabla de Sedes, arrastrable en modo ordenar. Mismo comportamiento que las filas de
 * Tipos de Pedidos: fuera del modo, clic en el ⋮⋮ lo activa; dentro, se arrastra la fila entera.
 */
const FilaSede: React.FC<{
  sede: InfoItem;
  /** Posición en el orden guardado. */
  posicion: number;
  /** Posición en la lista que se está viendo (en modo ordenar, la que va a quedar). */
  indice: number;
  ordenando: boolean;
  onEmpezarOrden: () => void;
  onEditar: (s: InfoItem) => void;
  onEliminar: (s: InfoItem) => void;
}> = ({ sede, posicion, indice, ordenando, onEmpezarOrden, onEditar, onEliminar }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: sede._id, disabled: !ordenando });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 };
  return (
    <tr ref={setNodeRef} style={style} {...(ordenando ? { ...attributes, ...listeners } : {})} className={`transition-colors ${ordenando ? "bg-blue-50 dark:bg-blue-900/20 cursor-grab active:cursor-grabbing" : "hover:bg-gray-50 dark:hover:bg-gray-700/30"}`}>
      <td
        className={`px-6 py-4 ${!ordenando ? "cursor-pointer" : ""}`}
        onClick={(e) => {
          if (!ordenando) {
            e.preventDefault();
            e.stopPropagation();
            onEmpezarOrden();
          }
        }}
        title={!ordenando ? "Clic para activar modo ordenar" : ""}
      >
        <div className={`flex items-center justify-center ${ordenando ? "text-blue-600 dark:text-blue-400" : "text-gray-400 dark:text-gray-600 hover:text-blue-500"}`}>
          <FontAwesomeIcon icon={faGripVertical} className="h-5 w-5" />
        </div>
      </td>
      <td className="px-6 py-4">
        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{ordenando ? indice : posicion}</span>
      </td>
      <td className="px-6 py-4">
        <div className="flex items-center gap-3">
          <FontAwesomeIcon icon={faBuilding} className="h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0" />
          <span className="text-sm font-semibold text-gray-900 dark:text-gray-100">{sede.name}</span>
        </div>
      </td>
      <td className="px-6 py-4">
        <span className="block min-w-[12rem] text-sm text-gray-600 dark:text-gray-400" title={textoDireccionCompleta(sede.data?.direccion)}>{textoDireccionCorta(sede.data?.direccion) || "—"}</span>
      </td>
      <td className="px-6 py-4">
        {(() => {
          // El horario y los días sin cortar; sólo «(cierra al día siguiente)» baja de renglón.
          const [soloHoras, ...nota] = textoHorario(sede.data?.horario).split(" (");
          const horas = [soloHoras, textoDias(sede.data?.dias)].filter(Boolean).join(" · ") || "—";
          return (
            <span className="text-sm text-gray-600 dark:text-gray-400">
              <span className="whitespace-nowrap">{horas}</span>
              {nota.length > 0 && <span className="block text-xs text-gray-400">({nota.join(" (")}</span>}
            </span>
          );
        })()}
      </td>
      <td className="px-6 py-4">
        <span className="text-sm text-gray-600 dark:text-gray-400">{sede.data?.id ?? "-"}</span>
      </td>
      <td className="px-6 py-4">
        {!ordenando && (
          <div className="flex items-center justify-end gap-1">
            <button onClick={() => onEditar(sede)} title="Editar sede" className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors">
              <FontAwesomeIcon icon={faEdit} className="h-4 w-4" />
            </button>
            <button onClick={() => onEliminar(sede)} title="Eliminar sede" className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-red-50 dark:hover:bg-red-900/30 hover:text-red-600 dark:hover:text-red-400 transition-colors">
              <FontAwesomeIcon icon={faTrash} className="h-4 w-4" />
            </button>
          </div>
        )}
      </td>
    </tr>
  );
};

export const SedesPage: React.FC = () => {
  const [sedes, setSedes] = useState<InfoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [openInfo, setOpenInfo] = useState(false);

  // ABM
  const [showModal, setShowModal] = useState(false);
  const [editando, setEditando] = useState<InfoItem | null>(null);
  const [form, setForm] = useState<SedeForm>(FORM_VACIO);
  const [saving, setSaving] = useState(false);
  /** Los errores de "falta la hora" se muestran recién al intentar guardar; los de formato, al escribir. */
  const [intentoGuardar, setIntentoGuardar] = useState(false);
  const erroresHorario = useMemo(() => erroresDeHorario(horarioDelForm(form)), [form]);
  const verError = (campo: "desde" | "hasta") => {
    const e = erroresHorario[campo];
    if (!e) return "";
    const valor = campo === "desde" ? form.desde : form.hasta;
    return intentoGuardar || valor ? e : "";
  };
  const setDireccion = (campo: keyof DireccionSede, valor: string) => setForm((p) => ({ ...p, direccion: { ...p.direccion, [campo]: valor } }));
  const set24hs = (activo: boolean) =>
    setForm((p) => (activo ? { ...p, horarioTipo: "24hs" } : { ...p, horarioTipo: "rango", desde: p.desde || "08:00" }));

  const HELP_KEY = "sedes";
  const helpEntry = getHelp(HELP_KEY);

  const [viewMode, setViewMode] = useState<"table" | "cards">("cards");
  const [isXXL, setIsXXL] = useState(window.innerWidth >= 1200);

  useEffect(() => {
    const handleResize = () => {
      const isNowXXL = window.innerWidth >= 1200;
      setIsXXL(isNowXXL);
      if (!isNowXXL) setViewMode("cards");
    };

    const saved = localStorage.getItem("sedesViewMode");
    if (saved === "table" || saved === "cards") {
      if (window.innerWidth >= 1200) setViewMode(saved as "table" | "cards");
    }

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    if (isXXL) {
      localStorage.setItem("sedesViewMode", viewMode);
    }
  }, [viewMode, isXXL]);

  const cargar = async () => {
    try {
      setLoading(true);
      const data = await infoAPI.listSedes();
      setSedes(data);
      // «?editar=<id>»: llega del divisor de turnos del proyecto (link «Sedes → Huidobro») y abre esa sede.
      const editar = new URLSearchParams(window.location.search).get("editar");
      const aEditar = editar ? data.find((s) => String(s.data?.id) === editar) : undefined;
      if (aEditar) {
        abrirEditar(aEditar);
        window.history.replaceState(null, "", window.location.pathname);
      }
    } catch (error) {
      console.error("Error fetching sedes:", error);
      sweetAlert.error("Error", "No se pudieron cargar las sedes.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cargar();
  }, []);

  const filteredSedes = useMemo(() => {
    if (!searchTerm) return sedes;
    const lowerSearch = searchTerm.toLowerCase();
    return sedes.filter((s) => s.name.toLowerCase().includes(lowerSearch) || textoDireccionCompleta(s.data?.direccion).toLowerCase().includes(lowerSearch));
  }, [sedes, searchTerm]);

  const abrirCrear = () => {
    setEditando(null);
    setForm(FORM_VACIO);
    setIntentoGuardar(false);
    setShowModal(true);
  };

  const abrirEditar = (sede: InfoItem) => {
    setEditando(sede);
    const h = sede.data?.horario;
    setForm({
      nombre: sede.name || "",
      direccion: { ...DIRECCION_VACIA, ...(sede.data?.direccion || {}) },
      horarioTipo: h?.tipo === "24hs" || h?.tipo === "rango" ? h.tipo : null,
      desde: h?.tipo === "rango" ? h.desde : "",
      hasta: h?.tipo === "rango" ? h.hasta : "",
      dias: normalizarDias(sede.data?.dias) || [],
    });
    setIntentoGuardar(false);
    setShowModal(true);
  };

  const guardar = async () => {
    const nombre = form.nombre.trim();
    if (!nombre) {
      sweetAlert.error("Falta el nombre", "La sede necesita un nombre.");
      return;
    }
    setIntentoGuardar(true);
    if (Object.keys(erroresHorario).length) return;
    const payload = { nombre, direccion: normalizarDireccion(form.direccion), horario: normalizarHorario(horarioDelForm(form)), dias: normalizarDias(form.dias) };
    try {
      setSaving(true);
      if (editando) {
        await infoAPI.updateSede(editando._id, payload);
        sweetAlert.success("Sede actualizada", "Los cambios se guardaron con éxito.");
      } else {
        await infoAPI.createSede(payload);
        sweetAlert.success("Sede creada", "La sede fue creada.");
      }
      setShowModal(false);
      await cargar();
    } catch (e: any) {
      sweetAlert.error("Error", e?.response?.data?.error || "No se pudo guardar la sede.");
    } finally {
      setSaving(false);
    }
  };

  /*
    EL ORDEN GENERAL DE LAS SEDES, con la misma experiencia que el orden de Pedidos: «Ordenar» (o
    clic en el ⋮⋮ de una fila) activa el modo, se arrastran las filas, y se confirma con «Guardar
    Orden» o se descarta con «Cancelar».

    Es el orden de todos los listados y el de las sedes de un proyecto (la primera es la principal),
    salvo la favorita de la Empresa del Contrato, que va primero.
  */
  const [ordenando, setOrdenando] = useState(false);
  const [sedesTemp, setSedesTemp] = useState<InfoItem[]>([]);
  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const empezarOrden = () => {
    // Se ordena la lista ENTERA: con una búsqueda, arrastrar movería una sede respecto de otras que no se ven.
    setSearchTerm("");
    setSedesTemp([...sedes]);
    setOrdenando(true);
  };
  const cancelarOrden = () => {
    setOrdenando(false);
    setSedesTemp([]);
  };
  const guardarOrden = async () => {
    try {
      await infoAPI.reorderSedes(sedesTemp.map((s, i) => ({ id: s._id, orden: i + 1 })));
      sweetAlert.success("Orden guardado", "El orden se actualizó correctamente");
      setOrdenando(false);
      setSedesTemp([]);
      await cargar();
    } catch (e: any) {
      sweetAlert.error("Error", e?.response?.data?.error || "No se pudo guardar el orden");
    }
  };
  const alSoltar = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setSedesTemp((items) => arrayMove(items, items.findIndex((i) => i._id === active.id), items.findIndex((i) => i._id === over.id)));
  };

  const eliminar = async (sede: InfoItem) => {
    const result = await sweetAlert.confirm("¿Eliminar sede?", `Se va a eliminar "${sede.name}". Si viene de la sincronización de FRAME, puede volver a aparecer en la próxima sync.`);
    if (!result.isConfirmed) return;
    try {
      await infoAPI.deleteSede(sede._id);
      sweetAlert.success("Eliminada", "La sede fue eliminada.");
      await cargar();
    } catch (e: any) {
      sweetAlert.error("Error", e?.response?.data?.error || "No se pudo eliminar la sede.");
    }
  };

  return (
    <PageLayout
      title="Sedes"
      subtitle="Listado de todas las sedes del sistema"
      itemCount={filteredSedes.length}
      faIcon={{ icon: faBuilding }}
      infoModal={{
        isOpen: openInfo,
        onOpen: () => setOpenInfo(true),
        onClose: () => setOpenInfo(false),
        title: helpEntry?.title || "Ayuda",
        size: helpEntry?.size as any,
        content: helpEntry?.content,
      }}
      shouldShowInfo={hasHelp(HELP_KEY)}
      searchAndFilters={
        <div className="flex flex-col md:flex-row gap-4 items-center justify-between w-full">
          <div className="flex-1 w-full">
            <SearchAndFilters searchTerm={searchTerm} onSearchChange={setSearchTerm} searchPlaceholder="Buscar por nombre o dirección..." />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {ordenando ? (
              <>
                <button onClick={cancelarOrden} className="px-4 py-2 rounded border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors flex items-center gap-2 text-sm">
                  <span>Cancelar</span>
                </button>
                <button onClick={guardarOrden} className="px-4 py-2 rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors flex items-center gap-2 text-sm">
                  <span>Guardar Orden</span>
                </button>
              </>
            ) : (
              <>
                <button onClick={abrirCrear} title="Nueva sede" aria-label="Nueva sede" className="inline-flex items-center gap-2 px-2 py-2 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700">
                  <FontAwesomeIcon icon={faPlus} />
                </button>
                <button onClick={empezarOrden} disabled={sedes.length < 2} className="px-4 py-2 rounded border border-blue-600 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed text-sm">
                  <FontAwesomeIcon icon={faGripVertical} />
                  <span className="hidden lg:block">Ordenar</span>
                </button>
              </>
            )}
            {isXXL && !ordenando && (
              <>
                <button onClick={() => setViewMode("cards")} className={`px-4 py-2 rounded-md transition-all border dark:border-gray-700 ${viewMode === "cards" ? "bg-blue-500 text-white shadow-sm border-blue-500" : "text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"}`} title="Vista de tarjetas">
                  <FontAwesomeIcon icon={faGrip} className="h-4 w-4" />
                </button>
                <button onClick={() => setViewMode("table")} className={`px-4 py-2 rounded-md transition-all border dark:border-gray-700 ${viewMode === "table" ? "bg-blue-500 text-white shadow-sm border-blue-500" : "text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"}`} title="Vista de tabla">
                  <FontAwesomeIcon icon={faTable} className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        </div>
      }
    >
      {loading ? (
        <LoadingSpinner message="Cargando sedes..." />
      ) : filteredSedes.length === 0 ? (
        <div className="text-center py-12">
          <FontAwesomeIcon icon={faBuilding} className="h-12 w-12 text-gray-400 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-2">No se encontraron sedes</h3>
        </div>
      ) : viewMode === "cards" && !ordenando ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-6">
          {filteredSedes.map((sede) => (
            <Card
              key={sede._id}
              header={{ title: sede.name, icon: faBuilding }}
              footer={{
                actions: [
                  { icon: faEdit, onClick: () => abrirEditar(sede), title: "Editar sede" },
                  { icon: faTrash, onClick: () => eliminar(sede), title: "Eliminar sede" },
                ],
              }}
            >
              <TarjetaSede sede={sede} />
            </Card>
          ))}
        </div>
      ) : (
        <div className="mt-6">
          {ordenando && (
            <div className="mb-4 p-4 bg-blue-50 dark:bg-blue-900/20 rounded border border-blue-200 dark:border-blue-800">
              <p className="text-blue-900 dark:text-blue-100 text-sm">
                <FontAwesomeIcon icon={faGripVertical} className="mr-2" />
                <strong>Modo de reordenamiento activo:</strong> Arrastrá las filas para cambiar el orden. Hacé clic en "Guardar Orden" para confirmar los cambios o "Cancelar" para descartarlos.
              </p>
            </div>
          )}
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={alSoltar}>
        <div className="overflow-clip border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-800 shadow-sm">
          <TablaConEncabezadoFijo tabla="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-700">
                <th className="px-6 py-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider w-20">Ordenar</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider w-16">Orden</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Sede</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Dirección</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Horario</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">ID Interno</th>
                <th className="col-acciones px-6 py-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider text-left">Acciones</th>
              </tr>
            </thead>
            <SortableContext items={(ordenando ? sedesTemp : filteredSedes).map((x) => x._id)} strategy={verticalListSortingStrategy}>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-700/50">
                {(ordenando ? sedesTemp : filteredSedes).map((sede) => (
                  <FilaSede key={sede._id} sede={sede} posicion={sedes.findIndex((x) => x._id === sede._id) + 1} indice={(ordenando ? sedesTemp : filteredSedes).indexOf(sede) + 1} ordenando={ordenando} onEmpezarOrden={empezarOrden} onEditar={abrirEditar} onEliminar={eliminar} />
                ))}
              </tbody>
            </SortableContext>
          </TablaConEncabezadoFijo>
        </div>
        </DndContext>
        </div>
      )}

      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={editando ? "Editar Sede" : "Nueva Sede"}
        subtitle={editando ? editando.name : "Cargá una sede manualmente"}
        size="md"
        footer={
          <div className="flex items-center justify-end gap-3 w-full">
            <button onClick={() => setShowModal(false)} className="btn-secondary" disabled={saving}>
              Cancelar
            </button>
            <button onClick={guardar} className="btn-primary" disabled={saving}>
              {saving ? "Guardando..." : editando ? "Actualizar" : "Crear"}
            </button>
          </div>
        }
      >
        <div className="space-y-5">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Nombre *</label>
            <input className="input-field w-full" value={form.nombre} onChange={(e) => setForm((p) => ({ ...p, nombre: e.target.value }))} placeholder="Ej: La corte" />
          </div>

          <div className="space-y-3">
            <p className="text-sm font-semibold text-gray-700 dark:text-gray-200 flex items-center gap-2">
              <FontAwesomeIcon icon={faLocationDot} className="text-gray-400" />
              Dirección
              <span className="text-[11px] font-normal text-gray-400">(opcional)</span>
            </p>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5 col-span-2">
                <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Calle</label>
                <input className="input-field w-full" value={form.direccion.calle} onChange={(e) => setDireccion("calle", e.target.value)} placeholder="Ej: Huidobro" />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Número</label>
                <input className="input-field w-full" value={form.direccion.numero} onChange={(e) => setDireccion("numero", e.target.value)} placeholder="1234" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Piso / Depto</label>
                <input className="input-field w-full" value={form.direccion.pisoDepto} onChange={(e) => setDireccion("pisoDepto", e.target.value)} placeholder="Ej: 3° B" />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Código postal</label>
                <input className="input-field w-full" value={form.direccion.codigoPostal} onChange={(e) => setDireccion("codigoPostal", e.target.value)} placeholder="Ej: 1429" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Localidad</label>
                <input className="input-field w-full" value={form.direccion.localidad} onChange={(e) => setDireccion("localidad", e.target.value)} placeholder="Ej: CABA" />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Provincia</label>
                <input className="input-field w-full" value={form.direccion.provincia} onChange={(e) => setDireccion("provincia", e.target.value)} placeholder="Ej: Buenos Aires" />
              </div>
            </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Referencia</label>
                <input className="input-field w-full" value={form.direccion.referencia} onChange={(e) => setDireccion("referencia", e.target.value)} placeholder="Ej: Entrada por el portón verde" />
              </div>
          </div>

          <div className="space-y-3">
            <p className="text-sm font-semibold text-gray-700 dark:text-gray-200 flex items-center gap-2">
              <FontAwesomeIcon icon={faClock} className="text-gray-400" />
              Horario
              {form.horarioTipo === null && form.dias.length === 0 && <span className="text-[11px] font-normal text-gray-400">(sin cargar)</span>}
            </p>
            {/* Los días en que abre: los mismos chips que «Días que trabaja» del contrato. */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Días que abre</label>
              <div className="flex flex-wrap gap-1.5">
                {DIAS_SEMANA.map((d) => {
                  const elegido = form.dias.includes(d.indice);
                  return (
                    <button
                      key={d.indice}
                      type="button"
                      title={d.largo}
                      aria-pressed={elegido}
                      onClick={() => setForm((p) => ({ ...p, dias: elegido ? p.dias.filter((x) => x !== d.indice) : [...p.dias, d.indice].sort((a, b) => a - b) }))}
                      className={`w-11 h-9 rounded-lg text-xs font-bold border transition-colors ${elegido ? "bg-blue-600 text-white border-blue-600" : "bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:border-blue-400"}`}
                    >
                      {d.corto}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 ml-1">
                {form.dias.length === 0 ? "Sin días cargados: los turnos valen acá todos los días." : `${form.dias.length} ${form.dias.length === 1 ? "día" : "días"} por semana · ${textoDias(form.dias)}`}
              </p>
              {/* Los días de los turnos salen de acá (04/12/2026): ver @compartido/diasDesdeSedes. */}
              <p className="text-[11px] text-gray-400 dark:text-gray-500 ml-1">Estos días limitan los turnos de la sede: un turno vale acá sólo los días en que abre.</p>
            </div>
            <label className="flex items-center gap-3 cursor-pointer w-fit">
              <button
                type="button"
                role="switch"
                aria-checked={form.horarioTipo === "24hs"}
                onClick={() => set24hs(form.horarioTipo !== "24hs")}
                className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${form.horarioTipo === "24hs" ? "bg-blue-600" : "bg-gray-300 dark:bg-gray-600"}`}
              >
                <span className={`inline-block h-5 w-5 mt-0.5 rounded-full bg-white shadow transition-transform ${form.horarioTipo === "24hs" ? "translate-x-[22px]" : "translate-x-0.5"}`} />
              </button>
              <span className="text-sm text-gray-700 dark:text-gray-200">Abierto las 24 hs</span>
            </label>
            {form.horarioTipo !== "24hs" && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-3">
                  {(["desde", "hasta"] as const).map((campo) => (
                    <div key={campo} className="space-y-1.5">
                      <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">{campo === "desde" ? "Desde" : "Hasta"}</label>
                      <input
                        type="time"
                        step={900}
                        className={`input-field w-full ${verError(campo) ? "border-red-400 dark:border-red-500" : ""}`}
                        value={form[campo]}
                        onChange={(e) => setForm((p) => ({ ...p, horarioTipo: "rango", [campo]: e.target.value }))}
                      />
                      {verError(campo) && <p className="text-[11px] text-red-600 dark:text-red-400 ml-1">{verError(campo)}</p>}
                    </div>
                  ))}
                </div>
                {cruzaMedianoche(horarioDelForm(form)) && <p className="text-[11px] text-gray-500 dark:text-gray-400 ml-1">Cierra al día siguiente</p>}
                {form.horarioTipo === "rango" && (
                  <button type="button" onClick={() => setForm((p) => ({ ...p, horarioTipo: null, desde: "", hasta: "" }))} className="text-[11px] text-gray-500 hover:text-red-600 dark:text-gray-400 ml-1 underline">
                    Quitar horario
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/40 px-3 py-2.5">
            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              Las Sedes son los lugares de trabajo con los que opera el sistema (proyectos, personas, contratos) y <strong>no</strong> tienen relación con las Sucursales de ARCA. El domicilio de desempeño que se declara en el alta es una entidad aparte, con su propio código y actividades, y se carga en <strong>Configuración → ARCA → Sucursales</strong>.
            </p>
          </div>
        </div>
      </Modal>
    </PageLayout>
  );
};
