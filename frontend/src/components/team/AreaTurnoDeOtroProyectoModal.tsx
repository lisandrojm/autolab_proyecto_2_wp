import React, { useMemo, useState } from "react";
import { Modal } from "../ui/Modal";
import { projectsAPI } from "../../api/projects";
import { sweetAlert } from "../../utils/sweetAlert";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faChevronDown, faChevronRight, faLayerGroup } from "@fortawesome/free-solid-svg-icons";
import { claveAreaTurno, sedeDe, sedeDeLaFila, sedeParaGuardar, sedePrincipalDe } from "@compartido/areaTurno";
import { conHorarioDelProyecto, textoHorarioTurno } from "@compartido/horarioTurno";
import { textoDeDias } from "../../utils/jerarquiaTurnos";

/*
  QUIEN TIENE EL CONTRATO EN OTRO PROYECTO: SÓLO ÁREA Y TURNO (06/12/2026, pedido del usuario: «las personas que ya
  tienen un contrato deberían dejar todo fijo y sólo configurar área, turno o lo que se necesite para ese contrato…
  la empresa del release y el resto deben mostrar las de su contrato vigente»; alcance elegido: sólo cuando el contrato
  es de OTRO proyecto, como el coordinador que figura en varios).

  Antes el lápiz abría «Configurar Miembro» completo, que arma un contrato nuevo en este proyecto con los datos a elegir
  de nuevo (empresas, rol, importes): confundía. Acá el contrato se ve como resumen fijo y sólo se eligen el área y el
  turno de este proyecto. Se guarda con el mismo endpoint que Jerarquía (`asignarAreasDeMiembro`): no crea ni toca
  ningún contrato.
*/

interface ContratoResumen {
  nombre_contrato?: string | null;
  nombre_proyecto?: string | null;
  nombre_estado_empleado?: string | null;
  nombre_empresa_contrato?: string | null;
  nombre_empresa_release?: string | null;
  nombre_rol_frame?: string | null;
  nombre_categoria_sat?: string | null;
  fecha_alta_contrato?: string;
  fecha_baja_contrato?: string;
}

interface Opcion {
  clave: string;
  areaId: string;
  shiftId: string;
  sedeId: number | null;
  turno: string;
  detalle: string;
}
interface FilaArea {
  clave: string;
  area: string;
  sede: string;
  turnos: Opcion[];
}

const idDe = (x: any) => String(x && typeof x === "object" ? x._id ?? "" : x ?? "");
const fecha = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—");

export const AreaTurnoDeOtroProyectoModal: React.FC<{
  project: any;
  persona: { _id: string; nombre: string };
  contrato: ContratoResumen;
  asignaciones: { areaId: any; shiftIds?: any[]; sedeId?: any }[];
  areas: { _id: string; name: string }[];
  turnos: any[];
  sedes?: { id: number; nombre: string }[];
  onClose: () => void;
  onGuardado: () => void;
  /** Crear un contrato en ESTE proyecto (06/12/2026): para cuando la persona empieza a trabajar acá. Abre Configurar Miembro. */
  onCrearContrato?: () => void;
}> = ({ project, persona, contrato, asignaciones, areas, turnos, sedes = [], onClose, onGuardado, onCrearContrato }) => {
  const sedePrincipal = sedePrincipalDe(project?.metadata);
  // Las combinaciones área · turno (· sede) que el proyecto tiene configuradas.
  // Las filas de área del proyecto (con su sede, si la tienen) y sus turnos, con el horario de ESTE proyecto y sede.
  const filas: FilaArea[] = useMemo(() => {
    const out: FilaArea[] = [];
    for (const ac of project?.areasConfig || []) {
      const areaId = idDe(ac.areaId);
      const sedeId = sedeDe(ac.sedeId) ?? null;
      const area = areas.find((a) => String(a._id) === areaId)?.name || (typeof ac.areaId === "object" ? ac.areaId?.name : "") || "Área";
      const sede = sedeId ? sedes.find((x) => x.id === sedeId)?.nombre || `Sede ${sedeId}` : "";
      const sedeDeTurnos = sedeDeLaFila(ac as any, sedePrincipal);
      const fila: FilaArea = { clave: `${areaId}|${sedeId ?? ""}`, area, sede, turnos: [] };
      for (const s of ac.shiftIds || []) {
        const shiftId = idDe(s);
        const t = turnos.find((x) => String(x._id) === shiftId);
        const enSede = t ? conHorarioDelProyecto(t, project, sedeDeTurnos) : null;
        const detalle = [enSede ? textoHorarioTurno(enSede, " a ") : "", t ? textoDeDias(t.days) : ""].filter(Boolean).join(" · ");
        fila.turnos.push({ clave: claveAreaTurno({ areaId, shiftId, sedeId }), areaId, shiftId, sedeId, turno: t?.name || (typeof s === "object" ? s?.name : "") || "Turno", detalle });
      }
      out.push(fila);
    }
    return out;
  }, [project, areas, turnos, sedes, sedePrincipal]);
  const opciones = useMemo(() => filas.flatMap((f) => f.turnos), [filas]);

  const [elegidas, setElegidas] = useState<Set<string>>(() => {
    const set = new Set<string>();
    for (const a of asignaciones || []) for (const s of a.shiftIds || []) set.add(claveAreaTurno({ areaId: idDe(a.areaId), shiftId: idDe(s), sedeId: sedeDe(a.sedeId) ?? null }));
    return set;
  });
  const [guardando, setGuardando] = useState(false);

  // Un turno, como en Configurar Miembro: elegir uno reemplaza al anterior; volver a tocarlo lo deja sin área.
  const alternar = (clave: string) => setElegidas((prev) => (prev.has(clave) ? new Set() : new Set([clave])));
  const [abierta, setAbierta] = useState<string | null>(() => filas.find((f) => f.turnos.some((t) => elegidas.has(t.clave)))?.clave || filas[0]?.clave || null);

  const guardar = async () => {
    // Se agrupan por área y sede, como las guarda el equipo.
    const grupos = new Map<string, { areaId: string; shiftIds: string[]; sedeId?: number }>();
    for (const o of opciones) {
      if (!elegidas.has(o.clave)) continue;
      const guardarSede = sedeParaGuardar(project?.areasConfig, o.areaId, o.sedeId, sedePrincipal);
      const k = `${o.areaId}|${guardarSede ?? ""}`;
      const g = grupos.get(k) || { areaId: o.areaId, shiftIds: [], ...(guardarSede ? { sedeId: guardarSede } : {}) };
      g.shiftIds.push(o.shiftId);
      grupos.set(k, g);
    }
    setGuardando(true);
    try {
      await projectsAPI.asignarAreasDeMiembro(String(project._id), persona._id, [...grupos.values()]);
      onGuardado();
    } catch (err: any) {
      sweetAlert.error("No se pudo guardar", err?.response?.data?.error || err?.message || "Probá de nuevo en un momento.");
    } finally {
      setGuardando(false);
    }
  };

  const dato = (rotulo: string, valor?: string | null) => (
    <div>
      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">{rotulo}</p>
      <p className="text-sm text-gray-900 dark:text-gray-100">{valor || "—"}</p>
    </div>
  );

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="md"
      title="Área y turno"
      subtitle={persona.nombre}
      footer={
        <>
          {/* Si empieza a trabajar en este proyecto, se le arma un contrato acá (06/12/2026, pedido del usuario). */}
          {onCrearContrato && (
            <button type="button" onClick={onCrearContrato} className="mr-auto rounded-lg border border-blue-300 px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50 dark:border-blue-700 dark:text-blue-300 dark:hover:bg-blue-900/30">
              Crear un contrato en este proyecto
            </button>
          )}
          <button type="button" onClick={onClose} className="btn-secondary">Cancelar</button>
          <button type="button" onClick={() => void guardar()} disabled={guardando} className="btn-primary disabled:opacity-60">{guardando ? "Guardando…" : "Guardar"}</button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          Su contrato vigente es del proyecto <strong>{contrato.nombre_proyecto || "otro proyecto"}</strong>. Acá no se cambia ese contrato: sólo se elige el área y el turno en este proyecto. Si empieza a trabajar acá, «Crear un contrato en este proyecto» (abajo) le arma uno propio.
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
          {dato("Contrato", contrato.nombre_contrato)}
          {dato("Estado", contrato.nombre_estado_empleado)}
          {dato("Alta", fecha(contrato.fecha_alta_contrato))}
          {dato("Baja", contrato.fecha_baja_contrato ? fecha(contrato.fecha_baja_contrato) : "Sin fecha de fin")}
          {dato("Empresa del contrato", contrato.nombre_empresa_contrato)}
          {dato("Empresa del release", contrato.nombre_empresa_release)}
          {dato("Rol", contrato.nombre_rol_frame)}
          {dato("Categoría", contrato.nombre_categoria_sat)}
        </div>
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-gray-500">Área y turno en este proyecto</p>
          {opciones.length === 0 ? (
            <p className="text-sm text-gray-500">El proyecto no tiene áreas y turnos configurados (Editar Proyecto › Configuración por Área).</p>
          ) : (
            // Como «Asignación por área y turno» de Configurar Miembro (06/12/2026, pedido del usuario): el área que se abre y sus turnos.
            <div className="space-y-2">
              {filas.map((f) => {
                const elegidos = f.turnos.filter((t) => elegidas.has(t.clave));
                const activa = elegidos.length > 0;
                const estaAbierta = abierta === f.clave;
                return (
                  <div key={f.clave} className={`overflow-hidden rounded-xl border transition-all ${activa ? "border-blue-300 bg-blue-50/50 dark:border-blue-700 dark:bg-blue-900/10" : "border-gray-200 bg-gray-50/50 dark:border-gray-700 dark:bg-gray-900/20"}`}>
                    <button type="button" onClick={() => setAbierta(estaAbierta ? null : f.clave)} aria-expanded={estaAbierta} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-gray-100/60 dark:hover:bg-gray-800/40">
                      <div className="flex min-w-0 items-center gap-2">
                        <FontAwesomeIcon icon={estaAbierta ? faChevronDown : faChevronRight} className="h-3 w-3 shrink-0 text-gray-400" />
                        <FontAwesomeIcon icon={faLayerGroup} className={`h-4 w-4 shrink-0 ${activa ? "text-blue-500" : "text-gray-400"}`} />
                        <span className="truncate text-sm font-bold uppercase tracking-wide text-gray-900 dark:text-gray-100">
                          {f.area}
                          {f.sede && <span className="normal-case tracking-normal text-orange-500"> · {f.sede}</span>}
                        </span>
                      </div>
                      {activa ? <span className="shrink-0 truncate text-[10px] font-bold uppercase text-green-600 dark:text-green-400">{elegidos.map((t) => t.turno).join(", ")}</span> : <span className="shrink-0 text-[10px] font-medium uppercase text-gray-400">Sin turno</span>}
                    </button>
                    {estaAbierta && (
                      <div className="grid grid-cols-1 gap-2 px-4 pb-3 sm:grid-cols-2">
                        {f.turnos.map((t) => {
                          const elegido = elegidas.has(t.clave);
                          return (
                            <button key={t.clave} type="button" aria-pressed={elegido} onClick={() => alternar(t.clave)} title={elegido ? `${t.turno} (tocá para quitarlo)` : t.turno} className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-all ${elegido ? "border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-600 dark:bg-blue-900/20 dark:text-blue-300" : "border-gray-200 bg-white text-gray-600 hover:border-blue-300 dark:border-gray-700 dark:bg-gray-800/50 dark:text-gray-300 dark:hover:border-blue-600"}`}>
                              <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${elegido ? "border-blue-600" : "border-gray-300 dark:border-gray-600"}`}>{elegido && <span className="h-2 w-2 rounded-full bg-blue-600" />}</span>
                              <span className="min-w-0">
                                <span className="block text-sm font-semibold">{t.turno}</span>
                                {t.detalle && <span className="block text-[11px] text-gray-500 dark:text-gray-400">{t.detalle}</span>}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};

export default AreaTurnoDeOtroProyectoModal;
