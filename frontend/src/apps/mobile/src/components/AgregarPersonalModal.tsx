import { useEffect, useMemo, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowLeft, faBriefcase, faFilter, faCircle, faCircleCheck, faFileContract, faLayerGroup, faPlus, faLocationDot, faSearch, faSpinner, faUserTie, faXmark } from "@fortawesome/free-solid-svg-icons";
import { Modal } from "./Modal";
import { sweetAlert } from "../utils/sweetAlert";
import { usersAPI, type User } from "../../../../api/users";
import { roleFrameAPI } from "../../../../api/roleFrames";
import { projectsAPI, type Project } from "../../../../api/projects";
import { esContratoVigente } from "../../../../utils/contratoVigencia";
import { copiaParaOtroProyecto } from "../../../../utils/copiaContratoVigente";
import { partirClaveFilaArea } from "@compartido/areaTurno";
import type { AreaACargo, TurnoACargo } from "../views/MyTeams";

/**
 * AGREGAR PERSONAL AL PROYECTO DESDE EQUIPOS (06/12/2026, pedido del usuario: «aquí tengo que poder cargar personal;
 * cuando busco a la persona, agregar con su contrato o crear un nuevo contrato; misma lógica de Agregar Miembros al
 * Equipo»). Sólo para el coordinador del proyecto (lo monta «Equipos de supervisores a mi cargo»).
 *
 * Es la misma lógica que el escritorio (`ProjectTeamPage` › Agregar Miembros):
 *  · «Agregar con su contrato»: copia a este proyecto el contrato que rige de la persona (`copiaParaOtroProyecto`) y
 *    lo manda al mismo `assign-member`, con sus mismas validaciones. A diferencia del escritorio, el área y el turno
 *    se eligen acá mismo: en el celular no hay tabla de equipo donde asignarlos después. Se puede dejar sin área.
 *    Un coordinador de otro proyecto no se copia el contrato (lo decide el server, `sinContratoPropio`): queda en el
 *    equipo con el suyo, y el área y turno se le guardan aparte, como en «Área y turno» del escritorio.
 *  · «Nuevo contrato»: abre la Solicitud de Contratación con la persona y el proyecto ya elegidos (`onNuevoContrato`).
 *
 * La lista es la de «Agregar Miembros al Equipo» del escritorio, en tarjetas: los disponibles (quien ya está en el
 * equipo no se ofrece), con rol empresa, contrato que rige y los mismos botones.
 *
 * Desde el «+» de un turno (06/12/2026, pedido del usuario: «un + en cada uno de los turnos para que ya directo tome
 * el turno») llega `turnoFijo`: con su contrato, el paso 2 arranca con ese turno elegido (se puede cambiar o
 * dejar sin área); con «Nuevo contrato», la Solicitud lo trae elegido.
 */
interface AgregarPersonalModalProps {
  isOpen: boolean;
  onClose: () => void;
  proyecto: Project;
  /** Todas las áreas del proyecto con sus turnos (las propias y las de los supervisores). */
  areas: AreaACargo[];
  /** Los ids de quienes ya están en el equipo. */
  enElEquipo: Set<string>;
  /** Se agregó a alguien: `clave` es el turno donde quedó (para abrirlo), o null si quedó sin área. */
  onAgregado: (clave: string | null) => void;
  /** El área y turno de la que se pide alta nueva (null = sin turno elegido): la Solicitud lo trae puesto. */
  onNuevoContrato: (persona: { _id: string; nombre: string }, turno: { areaId: string; shiftId: string; sedeId: number | null } | null) => void;
  /** Abierta desde el «+» de un turno: la fila de área (`filaKey`) y el turno ya elegidos. */
  turnoFijo?: { filaKey: string; shiftId: string } | null;
}

const fecha = (d?: string): string => {
  const [y, m, dia] = String(d || "").substring(0, 10).split("-");
  return y && m && dia ? `${Number(dia)}/${Number(m)}/${y}` : "—";
};
const nombreDe = (u: User): string => `${u.firstName || ""} ${u.lastName || ""}`.trim() || String((u.metadata as any)?.fullName || "") || u.email;

export default function AgregarPersonalModal({ isOpen, onClose, proyecto, areas, enElEquipo, onAgregado, onNuevoContrato, turnoFijo }: AgregarPersonalModalProps) {
  const [busca, setBusca] = useState("");
  /** Los disponibles, como en el escritorio: de entrada todos (paginados); al tipear, los que coinciden. */
  const [lista, setLista] = useState<User[] | null>(null);
  const [pagina, setPagina] = useState(1);
  const [paginas, setPaginas] = useState(1);
  const [cargando, setCargando] = useState(false);
  /** La persona que se está agregando con su contrato: el segundo paso, donde se elige el turno. */
  const [conContrato, setConContrato] = useState<User | null>(null);
  const [elegido, setElegido] = useState<{ area: AreaACargo; turno: TurnoACargo } | null>(null);
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set());
  const [guardando, setGuardando] = useState(false);
  const pedido = useRef(0);
  /*
    FILTROS (06/12/2026, pedido del usuario: «para encontrar más rápido a una persona por rol»). El rol empresa lo
    filtra el server (`rolFrame`, el mismo filtro del listado de usuarios: vínculo, contratos y ficha), así la
    paginación sigue siendo correlativa. El contrato (vigente / no vigente / sin contrato) y su tipo se filtran sobre
    lo ya cargado: el server sólo los resuelve dentro del equipo de un proyecto. Si no aparece nadie, «Ver más».
  */
  const [verFiltros, setVerFiltros] = useState(false);
  const [roles, setRoles] = useState<string[] | null>(null);
  const [rolFiltro, setRolFiltro] = useState("");
  const [contratoFiltro, setContratoFiltro] = useState<"" | "vigente" | "novigente" | "sin">("");
  const [tipoFiltro, setTipoFiltro] = useState("");
  useEffect(() => {
    if (!isOpen || !verFiltros || roles !== null) return;
    roleFrameAPI
      .list()
      .then((r) => setRoles([...new Set((r || []).map((x) => String(x.name || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"))))
      .catch(() => setRoles([]));
  }, [isOpen, verFiltros, roles]);

  useEffect(() => {
    if (isOpen) return;
    setBusca("");
    setLista(null);
    setPagina(1);
    setVerFiltros(false);
    setRolFiltro("");
    setContratoFiltro("");
    setTipoFiltro("");
    setConContrato(null);
    setElegido(null);
    setAbiertas(new Set());
  }, [isOpen]);

  /*
    LA LISTA, COMO «AGREGAR MIEMBROS AL EQUIPO» DEL ESCRITORIO (pedido del usuario: «tal cual esto»): se abre con
    todos los activos, de a 25, y el buscador la filtra en el server. Cada uno trae su contrato que rige entero,
    para copiarlo. En modo selector: es el listado que puede pedir quien carga Solicitudes de Contratación.
  */
  const texto = busca.trim();
  useEffect(() => {
    if (!isOpen) return;
    const id = ++pedido.current;
    const t = setTimeout(
      () => {
        setCargando(true);
        usersAPI
          .list({ picker: true, conContrato: true, metadataActivo: "true", email: texto || undefined, rolFrame: rolFiltro || undefined, page: pagina, limit: 25 })
          .then((r) => {
            if (id !== pedido.current) return;
            setLista((prev) => (pagina === 1 ? r.users || [] : [...(prev || []), ...(r.users || [])]));
            setPaginas(r.pagination?.pages || 1);
          })
          .catch(() => id === pedido.current && pagina === 1 && setLista([]))
          .finally(() => id === pedido.current && setCargando(false));
      },
      pagina === 1 ? 250 : 0,
    );
    return () => clearTimeout(t);
  }, [isOpen, texto, rolFiltro, pagina]);
  const buscar = (v: string) => {
    setBusca(v);
    setPagina(1);
  };
  /** Quien ya está en el equipo no se ofrece (como en el escritorio). */
  const sinEquipo = (lista || []).filter((u) => !enElEquipo.has(String(u._id)));
  const tiposCargados = [...new Set(sinEquipo.map((u) => String((u.contratoQueRige as any)?.nombre_contrato || "")).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  const disponibles = sinEquipo.filter((u) => {
    const c: any = u.contratoQueRige;
    if (contratoFiltro === "sin" && c) return false;
    if (contratoFiltro === "vigente" && !(c && esContratoVigente(c))) return false;
    if (contratoFiltro === "novigente" && !(c && !esContratoVigente(c))) return false;
    if (tipoFiltro && String(c?.nombre_contrato || "") !== tipoFiltro) return false;
    return true;
  });
  const filtrosActivos = [rolFiltro, contratoFiltro, tipoFiltro].filter(Boolean).length;
  const limpiarFiltros = () => {
    setRolFiltro("");
    setContratoFiltro("");
    setTipoFiltro("");
    setPagina(1);
  };

  const areasOrdenadas = useMemo(() => areas.filter((a) => a.turnos.some((t) => !t.yaNoVale)), [areas]);
  /** El turno del «+», resuelto a su área y turno (null si no vino o ya no está entre los del proyecto). */
  const fijo = useMemo(() => {
    if (!turnoFijo) return null;
    const area = areas.find((a) => a.filaKey === turnoFijo.filaKey);
    const turno = area?.turnos.find((t) => t.shiftId === turnoFijo.shiftId);
    return area && turno ? { area, turno } : null;
  }, [areas, turnoFijo]);

  const agregar = async () => {
    const persona = conContrato;
    const contrato: any = persona?.contratoQueRige;
    if (!persona || !contrato || guardando) return;
    const asignacion = elegido ? [{ areaId: elegido.area.areaId, shiftIds: [elegido.turno.shiftId], sedeId: partirClaveFilaArea(elegido.area.filaKey).sedeId ?? null }] : [];
    setGuardando(true);
    try {
      const resultado = await projectsAPI.assignMember(proyecto._id, {
        userId: persona._id,
        contract: {
          ...copiaParaOtroProyecto(contrato),
          ...(asignacion.length ? { areaShiftAssignments: asignacion } : {}),
          externalEmployeeId: (persona.metadata as any)?.id,
          externalProjectId: (proyecto.metadata as any)?.id || (proyecto as any).externalId,
        },
        ...(asignacion.length ? { actualizarEquipo: { areas: true, rol: false } } : {}),
      });
      // Coordinador de otro proyecto: entra sin copia del contrato; el área y turno van aparte (no toca contratos).
      if (resultado?.sinContratoPropio && asignacion.length) await projectsAPI.asignarAreasDeMiembro(proyecto._id, persona._id, asignacion);
      const dondeQuedo = elegido ? `${elegido.area.nombre} · ${elegido.turno.nombre}` : "sin área (la elegís después desde el escritorio)";
      sweetAlert.success(
        `${nombreDe(persona)} se sumó al equipo`,
        resultado?.sinContratoPropio ? `Es coordinador: queda con su contrato de ${contrato.nombre_proyecto || "su proyecto"}, sin copiarlo. Quedó en ${dondeQuedo}.` : `Con su contrato ${contrato.nombre_contrato || ""}. Quedó en ${dondeQuedo}.`,
      );
      onAgregado(elegido ? elegido.turno.clave : null);
    } catch (e: any) {
      sweetAlert.error("No se pudo agregar con ese contrato", `${e?.response?.data?.error || e?.message || "Probá de nuevo en un momento."}\nPodés pedirle un contrato nuevo con «Nuevo contrato».`);
    } finally {
      setGuardando(false);
    }
  };

  // PASO 2: con su contrato, dónde trabaja (área y turno). Un turno, como en el escritorio; se puede dejar sin área.
  if (conContrato) {
    const c: any = conContrato.contratoQueRige;
    const vigente = esContratoVigente(c);
    return (
      <Modal
        isOpen={isOpen}
        onClose={guardando ? () => undefined : onClose}
        size="md"
        title="Agregar con su contrato"
        subtitle={
          <div className="text-sm text-gray-600 dark:text-gray-400">
            <p className="font-semibold text-gray-900 dark:text-white">{nombreDe(conContrato)}</p>
            <p className="text-xs">
              {c?.nombre_contrato || "Contrato"} · {fecha(c?.fecha_alta_contrato)} al {c?.fecha_baja_contrato ? fecha(c.fecha_baja_contrato) : "—"}
              {c?.nombre_proyecto ? ` · el mismo que tiene en ${c.nombre_proyecto}` : ""}
            </p>
          </div>
        }
        footer={
          <>
            <button type="button" onClick={() => setConContrato(null)} disabled={guardando} className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 active:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:active:bg-slate-800">
              <FontAwesomeIcon icon={faArrowLeft} className="h-3 w-3" />
              Volver
            </button>
            <button type="button" onClick={agregar} disabled={guardando} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white active:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">
              {guardando && <FontAwesomeIcon icon={faSpinner} className="animate-spin" />}
              {elegido ? `Agregar en ${elegido.turno.nombre}` : "Agregar sin área"}
            </button>
          </>
        }
      >
        <div className="space-y-2">
          {!vigente && <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">Ese contrato NO está vigente: entra al equipo con esas fechas. Si va a volver a trabajar, mejor «Nuevo contrato».</p>}
          <p className="text-xs text-slate-500 dark:text-slate-400">Elegí el área y el turno donde va a trabajar. Pasa a estar a cargo de quien supervisa ese turno.</p>
          {areasOrdenadas.map((a) => {
            const abierta = abiertas.has(a.filaKey) || elegido?.area.filaKey === a.filaKey;
            return (
              <div key={a.filaKey} className="rounded-xl border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => {
                    const n = new Set(abiertas);
                    if (n.has(a.filaKey)) n.delete(a.filaKey);
                    else n.add(a.filaKey);
                    setAbiertas(n);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left"
                >
                  <FontAwesomeIcon icon={faLayerGroup} className="h-3.5 w-3.5 text-blue-500" />
                  <span className="flex min-w-0 flex-1 flex-col items-start">
                    <span className="text-sm font-black uppercase tracking-wide text-slate-900 dark:text-slate-100">{a.nombre}</span>
                    {a.sedeEtiqueta && (
                      <span className="mt-0.5 inline-flex items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-700 dark:border-orange-800 dark:bg-orange-900/20 dark:text-orange-300">
                        <FontAwesomeIcon icon={faLocationDot} className="h-2.5 w-2.5" />
                        {a.sedeEtiqueta}
                      </span>
                    )}
                  </span>
                  <span className={`text-[11px] font-semibold ${elegido?.area.filaKey === a.filaKey ? "text-blue-600 dark:text-blue-400" : "text-slate-400"}`}>{elegido?.area.filaKey === a.filaKey ? elegido.turno.nombre : "Sin turno"}</span>
                </button>
                {abierta && (
                  <div className="space-y-1.5 border-t border-slate-200 p-2 dark:border-slate-700">
                    {a.turnos
                      .filter((t) => !t.yaNoVale)
                      .map((t) => {
                        const activo = elegido?.area.filaKey === a.filaKey && elegido.turno.shiftId === t.shiftId;
                        return (
                          <button
                            key={t.clave}
                            type="button"
                            // Tocar el elegido lo deja sin área.
                            onClick={() => setElegido(activo ? null : { area: a, turno: t })}
                            aria-pressed={activo}
                            className={`flex w-full items-start gap-3 rounded-lg border px-3 py-2 text-left ${activo ? "border-blue-500 bg-blue-50 dark:border-blue-400 dark:bg-blue-900/20" : "border-slate-200 bg-white active:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60"}`}
                          >
                            <FontAwesomeIcon icon={activo ? faCircleCheck : faCircle} className={`mt-0.5 h-4 w-4 shrink-0 ${activo ? "text-blue-600 dark:text-blue-400" : "text-slate-300 dark:text-slate-600"}`} />
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-bold text-slate-900 dark:text-slate-100">{t.nombre}</span>
                              <span className="block text-[11px] text-slate-500 dark:text-slate-400">{[t.horario, t.dias].filter(Boolean).join(" · ")}</span>
                              <span className="mt-1 inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
                                <FontAwesomeIcon icon={faUserTie} className="h-2.5 w-2.5" />
                                {t.coordinadorNombre || "Sin supervisor"}
                              </span>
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
      </Modal>
    );
  }

  // PASO 1: los disponibles, cada uno en una tarjeta con las columnas de la tabla del escritorio.
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      title={fijo ? `Agregar a ${fijo.turno.nombre}` : "Agregar Miembros al Equipo"}
      subtitle={
        <div className="text-sm text-gray-600 dark:text-gray-400">
          {fijo && (
            <p className="font-semibold text-gray-900 dark:text-white">
              {fijo.area.nombre}
              {fijo.area.sedeEtiqueta ? ` (${fijo.area.sedeEtiqueta})` : ""} · {fijo.turno.nombre}
              {fijo.turno.coordinadorNombre ? <span className="font-normal text-gray-500 dark:text-gray-400"> · supervisa {fijo.turno.coordinadorNombre}</span> : null}
            </p>
          )}
          <p>Disponibles para asignar ({lista === null ? "…" : `${disponibles.length}${pagina < paginas ? "+" : ""}`})</p>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <FontAwesomeIcon icon={faSearch} className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            enterKeyHint="search"
            autoComplete="off"
            value={busca}
            onChange={(e) => buscar(e.target.value)}
            placeholder="Buscar usuario por nombre o email…"
            aria-label="Buscar usuario"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
          />
          {busca && (
            <button type="button" onClick={() => buscar("")} aria-label="Limpiar búsqueda" className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-slate-400">
              <FontAwesomeIcon icon={faXmark} className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
          <button
            type="button"
            onClick={() => setVerFiltros((v) => !v)}
            aria-expanded={verFiltros}
            aria-label="Filtros"
            title="Filtros"
            className={`relative flex h-[38px] w-[42px] shrink-0 items-center justify-center rounded-lg border ${verFiltros || filtrosActivos ? "border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-900/30 dark:text-blue-300" : "border-slate-300 bg-white text-slate-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}
          >
            <FontAwesomeIcon icon={faFilter} className="h-3.5 w-3.5" />
            {filtrosActivos > 0 && <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white">{filtrosActivos}</span>}
          </button>
        </div>

        {verFiltros && (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold text-slate-500 dark:text-slate-400">Rol empresa</span>
              <select
                value={rolFiltro}
                onChange={(e) => {
                  setRolFiltro(e.target.value);
                  setPagina(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
              >
                <option value="">{roles === null ? "Cargando roles…" : "Todos los roles"}</option>
                {(roles || []).map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
            <div>
              <span className="mb-1 block text-[11px] font-bold text-slate-500 dark:text-slate-400">Contrato</span>
              <div className="grid grid-cols-2 gap-1.5">
                {([
                  ["", "Todos"],
                  ["vigente", "Vigente"],
                  ["novigente", "No vigente"],
                  ["sin", "Sin contrato"],
                ] as const).map(([v, l]) => (
                  <button
                    key={v || "todos"}
                    type="button"
                    onClick={() => setContratoFiltro(v)}
                    aria-pressed={contratoFiltro === v}
                    className={`rounded-lg border px-2 py-1.5 text-xs font-semibold ${contratoFiltro === v ? "border-blue-500 bg-blue-600 text-white" : "border-slate-300 bg-white text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold text-slate-500 dark:text-slate-400">Tipo de contrato</span>
              <select value={tipoFiltro} onChange={(e) => setTipoFiltro(e.target.value)} disabled={contratoFiltro === "sin"} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-white">
                <option value="">Todos los tipos</option>
                {[...new Set([...tiposCargados, ...(tipoFiltro ? [tipoFiltro] : [])])].map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-center justify-between">
              <button type="button" onClick={limpiarFiltros} disabled={!filtrosActivos} className="text-xs font-semibold text-slate-500 disabled:opacity-40 dark:text-slate-400">
                Limpiar filtros
              </button>
              <button type="button" onClick={() => setVerFiltros(false)} className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-bold text-white active:bg-blue-700">
                Listo
              </button>
            </div>
          </div>
        )}

        {lista === null || (cargando && pagina === 1) ? (
          <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            <FontAwesomeIcon icon={faSpinner} className="mr-1.5 animate-spin" />
            Buscando candidatos…
          </p>
        ) : disponibles.length === 0 && pagina >= paginas ? (
          <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">{texto || filtrosActivos ? `No se encontraron usuarios${texto ? ` para «${texto}»` : ""}${filtrosActivos ? " con esos filtros" : ""}.` : "No hay usuarios disponibles para asignar."}</p>
        ) : (
          <div className="space-y-2">
            {disponibles.length === 0 && <p className="py-3 text-center text-xs text-slate-500 dark:text-slate-400">Nadie con esos filtros entre los cargados: tocá «Ver más».</p>}
            {disponibles.map((u) => {
              const c: any = u.contratoQueRige;
              const vigente = !!c && esContratoVigente(c);
              const rolesEmpresa = (u.externalInfo?.rolFrames || []).filter(Boolean);
              const nuevo = () => onNuevoContrato({ _id: String(u._id), nombre: nombreDe(u) }, fijo ? { areaId: fijo.area.areaId, shiftId: fijo.turno.shiftId, sedeId: partirClaveFilaArea(fijo.area.filaKey).sedeId ?? null } : null);
              return (
                <div key={u._id} className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900/60">
                  <p className="truncate text-sm font-bold uppercase text-slate-900 dark:text-slate-100">{nombreDe(u)}</p>
                  <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{u.email}</p>
                  {rolesEmpresa.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {rolesEmpresa.map((rf) => (
                        <span key={rf} className="inline-flex items-center rounded border border-purple-200 bg-purple-100 px-2 py-0.5 text-[10px] font-bold uppercase text-purple-700 dark:border-purple-800 dark:bg-purple-900/30 dark:text-purple-400">
                          {rf}
                        </span>
                      ))}
                    </div>
                  )}
                  {/* El contrato que rige (vigente o no, en el proyecto que sea): decide cómo se lo puede agregar. */}
                  {c ? (
                    <div className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                      <p className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">{c.nombre_contrato || "Contrato"}</span>
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${vigente ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"}`}>{vigente ? "Vigente" : "No vigente"}</span>
                      </p>
                      <p>
                        <span className="text-slate-400">Alta:</span> {fecha(c.fecha_alta_contrato)} · <span className="text-slate-400">Baja:</span> {c.fecha_baja_contrato ? fecha(c.fecha_baja_contrato) : "—"}
                      </p>
                      <span className="inline-flex w-fit items-center gap-1 rounded border border-amber-300/60 bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:border-amber-700/60 dark:bg-amber-900/30 dark:text-amber-400">
                        <FontAwesomeIcon icon={faBriefcase} className="h-2.5 w-2.5" />
                        {c.nombre_proyecto || "Otro proyecto"}
                      </span>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Sin contrato</p>
                  )}
                  {/* Los botones del escritorio: con contrato, «Agregar con …» y «Nuevo contrato»; sin contrato, «Agregar» (contrato nuevo). */}
                  <div className={`mt-2.5 grid gap-2 ${c ? "grid-cols-2" : "grid-cols-1"}`}>
                    {c && (
                      <button
                        type="button"
                        onClick={() => {
                          setConContrato(u);
                          setElegido(fijo);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-2 py-2 text-xs font-bold leading-tight text-white active:bg-blue-700"
                      >
                        <FontAwesomeIcon icon={faFileContract} className="h-3 w-3" />
                        {vigente ? "Agregar con contrato vigente" : "Agregar con su contrato"}
                      </button>
                    )}
                    <button type="button" onClick={nuevo} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-600 px-2 py-2 text-xs font-bold leading-tight text-white active:bg-slate-700 dark:bg-slate-600">
                      <FontAwesomeIcon icon={faPlus} className="h-3 w-3" />
                      {c ? "Nuevo contrato" : "Agregar"}
                    </button>
                  </div>
                </div>
              );
            })}
            {pagina < paginas && (
              <button type="button" onClick={() => setPagina((n) => n + 1)} disabled={cargando} className="w-full rounded-lg border border-slate-300 py-2 text-xs font-semibold text-slate-600 active:bg-slate-100 disabled:opacity-50 dark:border-slate-600 dark:text-slate-300 dark:active:bg-slate-800">
                {cargando ? <FontAwesomeIcon icon={faSpinner} className="animate-spin" /> : "Ver más"}
              </button>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
