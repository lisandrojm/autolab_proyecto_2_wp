import React, { useMemo, useState } from "react";
import { Modal } from "../ui/Modal";
import { projectsAPI } from "../../api/projects";
import { sweetAlert } from "../../utils/sweetAlert";
import { claveAreaTurno, sedeDe, sedeParaGuardar, sedePrincipalDe } from "@compartido/areaTurno";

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
  etiqueta: string;
}

const idDe = (x: any) => String(x && typeof x === "object" ? x._id ?? "" : x ?? "");
const fecha = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—");

export const AreaTurnoDeOtroProyectoModal: React.FC<{
  project: any;
  persona: { _id: string; nombre: string };
  contrato: ContratoResumen;
  asignaciones: { areaId: any; shiftIds?: any[]; sedeId?: any }[];
  areas: { _id: string; name: string }[];
  turnos: { _id: string; name: string }[];
  sedes?: { id: number; nombre: string }[];
  onClose: () => void;
  onGuardado: () => void;
}> = ({ project, persona, contrato, asignaciones, areas, turnos, sedes = [], onClose, onGuardado }) => {
  const sedePrincipal = sedePrincipalDe(project?.metadata);
  // Las combinaciones área · turno (· sede) que el proyecto tiene configuradas.
  const opciones: Opcion[] = useMemo(() => {
    const out: Opcion[] = [];
    for (const ac of project?.areasConfig || []) {
      const areaId = idDe(ac.areaId);
      const sedeId = sedeDe(ac.sedeId) ?? null;
      const area = areas.find((a) => String(a._id) === areaId)?.name || (typeof ac.areaId === "object" ? ac.areaId?.name : "") || "Área";
      const sede = sedeId ? sedes.find((s) => s.id === sedeId)?.nombre || `Sede ${sedeId}` : "";
      for (const s of ac.shiftIds || []) {
        const shiftId = idDe(s);
        const turno = turnos.find((t) => String(t._id) === shiftId)?.name || (typeof s === "object" ? s?.name : "") || "Turno";
        out.push({ clave: claveAreaTurno({ areaId, shiftId, sedeId }), areaId, shiftId, sedeId, etiqueta: `${area} · ${turno}${sede ? ` · ${sede}` : ""}` });
      }
    }
    return out;
  }, [project, areas, turnos, sedes]);

  const [elegidas, setElegidas] = useState<Set<string>>(() => {
    const set = new Set<string>();
    for (const a of asignaciones || []) for (const s of a.shiftIds || []) set.add(claveAreaTurno({ areaId: idDe(a.areaId), shiftId: idDe(s), sedeId: sedeDe(a.sedeId) ?? null }));
    return set;
  });
  const [guardando, setGuardando] = useState(false);

  const alternar = (clave: string) =>
    setElegidas((prev) => {
      const nuevo = new Set(prev);
      if (nuevo.has(clave)) nuevo.delete(clave);
      else nuevo.add(clave);
      return nuevo;
    });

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
          <button type="button" onClick={onClose} className="btn-secondary">Cancelar</button>
          <button type="button" onClick={() => void guardar()} disabled={guardando} className="btn-primary disabled:opacity-60">{guardando ? "Guardando…" : "Guardar"}</button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          Su contrato vigente es del proyecto <strong>{contrato.nombre_proyecto || "otro proyecto"}</strong>. Acá no se crea ni se cambia ningún contrato: sólo se elige el área y el turno en este proyecto.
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
            <div className="space-y-1.5">
              {opciones.map((o) => (
                <label key={o.clave} className="flex cursor-pointer items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800">
                  <input type="checkbox" checked={elegidas.has(o.clave)} onChange={() => alternar(o.clave)} />
                  <span className="text-gray-800 dark:text-gray-200">{o.etiqueta}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};

export default AreaTurnoDeOtroProyectoModal;
