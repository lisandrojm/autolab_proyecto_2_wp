// ... imports
import { soloSeleccionables } from "@compartido/proyectoSeleccionable";
import React, { useState, useMemo } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faFileText, faUser, faCalendar, faTrash, faUserSlash, faGrip, faTable, faBriefcase, faChartSimple, faClock, faChevronDown, faChevronUp, faFileLines, faLayerGroup, faPen, faCalendarCheck, faEye, faChevronLeft, faChevronRight } from "@fortawesome/free-solid-svg-icons";
import { NewsReportsModal } from "../components/orders/news/NewsReportsModal";
import { ComplianceView } from "../components/activity_logs/ComplianceView";
import { PageLayout } from "../components/ui/PageLayout";
import { CardItemGeneric } from "../components/ui/CardItemGeneric";
import { Modal } from "../components/ui/Modal";
import { SearchAndFilters } from "../components/ui/SearchAndFilters";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { ActivityReport as BaseActivityReport, AttendanceRecord, AttendanceStatus } from "../types/activityTypes";
import { getHelp, hasHelp } from "../data/help/helpContent";
import { activityReportsAPI } from "../api/request";
import { activityLogTypesAPI, RequestConfig } from "../api/requestConfig";
import { usersAPI, User } from "../api/users";
import { projectsAPI } from "../api/projects";
import { areasAPI } from "../api/areas";
import { shiftsAPI } from "../api/shifts";
import { sweetAlert } from "../utils/sweetAlert";

interface ActivityReport extends Omit<BaseActivityReport, "id"> {
  id: string; // Ensure id compatibility if needed
  reportNumber?: string; // Added field
  projectIdRaw?: string; // Add this field
  /* El área y el turno DEL PARTE, cuando se cargó apuntando a uno. La lista ya los leía; nunca
     estuvieron declarados, así que el tipo decía que no existían. */
  areaName?: string;
  shiftId?: string;
  shiftName?: string;
  /*
    LOS NÚMEROS DE LA FILA, CONTADOS POR EL SERVER.

    La lista ya no recibe el detalle de asistencia —quince o veinte renglones por parte, cada uno
    con su gente poblada: 4,5 MB y 27 segundos para 720 partes— sino estos números, que es lo único
    que la tabla dibuja. El detalle se pide al abrir un parte.

    `empleados` son los ids, sin repetir, de quienes figuran en el parte: con eso se arma la columna
    «Área | Turno», que busca a cada uno en el directorio (ver `getAreaTurnoDeReporte`).
  */
  registros?: number;
  ausentes?: number;
  reemplazos?: number;
  otrosPresentes?: number;
  compensatorios?: number;
  conHorasExtra?: number;
  sumaHorasExtra?: number;
  empleados?: string[];
  // .. other fields are inherited
}

// ... reusing MOCK_AREAS and MOCK_REPORTS ...

// Los mismos criterios que usan los tabs del detalle, para que la columna de la lista y el número
// del tab no puedan decir cosas distintas de la misma novedad. Antes divergían: la columna "Ausentes"
// contaba `status !== "present"` (o sea que sumaba a los que llegaron tarde) y el tab los excluía.
export const esAusente = (r: AttendanceRecord) => r.status !== "present" && r.status !== "late";
export const esOtroPresente = (r: AttendanceRecord) => !!r.absenceReason?.toLowerCase().includes("adicional");
export const tieneHorasExtras = (r: AttendanceRecord) => (r.overtimeHours || 0) > 0;

/**
 * Si la ausencia la cubrió alguien.
 *
 * OJO CON LOS HORARIOS: `entryTime`/`exitTime` NO son del reemplazante — salen de `scheduleInTime`/
 * `scheduleOutTime`, que es el horario que le tocaba al AUSENTE. Mostrarlos bajo el encabezado
 * "Información del Reemplazo" cuando no hay nadie hacía leer "lo cubrieron de 12 a 18" en una
 * ausencia que quedó descubierta. Por eso la fila sin reemplazo ya no dibuja esas celdas.
 */
export const tieneReemplazo = (r: AttendanceRecord) => !!(r.replacementName || "").trim();

/** Lo que el detalle necesita de una fila para editarla y para decir quién la editó (16/12/2026). */
type FilaConEdicion = AttendanceRecord & { filaId?: string; editadoPor?: { nombre: string; at: string } | null; overtimeHours50?: number; overtimeHours100?: number };

const AttendanceTable: React.FC<{ attendance: AttendanceRecord[]; onEditar?: (r: FilaConEdicion) => void }> = ({ attendance, onEditar }) => {
  return (
    <TablaConEncabezadoFijo className="rounded border border-gray-200 dark:border-gray-700" tabla="w-full text-sm text-left">
      <thead className="shadow-sm bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-300 font-semibold outline outline-1 outline-gray-200 dark:outline-gray-700">
        <tr>
          <th className="py-3 px-4">Colaborador</th>
          <th className="py-3 px-4 text-left">Presente</th>
          <th className="py-3 px-4">Motivo</th>
          <th className="py-3 px-4">Area</th>
          <th className="py-3 px-4 text-left">Entrada</th>
          <th className="py-3 px-4 text-left">Salida</th>
          <th className="py-3 px-4 text-left">Hs. Exts.</th>
          <th className="py-3 px-4 text-left">Entrada Exts.</th>
          <th className="py-3 px-4 text-left">Salida Exts.</th>
          <th className="py-3 px-4 text-left">Reemplazo</th>
          {onEditar && <th className="py-3 px-4 text-center">Editar</th>}
        </tr>
      </thead>
      <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
        {attendance.map((rec) => {
          const record = rec as FilaConEdicion;
          const isAbsent = record.status !== "present" && record.status !== "late";
          // Check if status implies absence but maybe check absenceReason too?
          // "late" is usually present but late. "present" is present.
          // All others (sick, vacation, etc) are absent.

          return (
            <tr key={record.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/30">
              <td className={`py-3 px-4 font-medium ${isAbsent ? "text-red-600 dark:text-red-400" : "text-gray-900 dark:text-white"}`}>
                <div className="flex items-center gap-2">
                  <span>{record.employeeName}</span>
                  {record.absenceReason?.toLowerCase().includes("adicional") && <span className="bg-amber-100 text-amber-800 text-[9px] font-bold px-1.5 py-0.5 rounded dark:bg-amber-900/30 dark:text-amber-400 border border-amber-200 dark:border-amber-800 uppercase tracking-wider">Otros Presentes</span>}
                </div>
                {record.editadoPor && (
                  <div className="mt-0.5 text-[11px] font-normal text-indigo-600 dark:text-indigo-400" title="Editado desde el panel">
                    Editado por {record.editadoPor.nombre} · {(() => { try { return format(new Date(record.editadoPor.at), "dd/MM/yyyy HH:mm"); } catch { return ""; } })()}
                  </div>
                )}
              </td>
              <td className="py-3 px-4 text-center">
                <span className={`inline-block px-2 py-1 rounded text-xs font-semibold ${!isAbsent ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"}`}>{!isAbsent ? "Sí" : "No"}</span>
              </td>
              <td className="py-3 px-4 text-gray-600 dark:text-gray-400 capitalize">{isAbsent ? record.absenceReason || "Ausente" : record.absenceReason?.toLowerCase().includes("adicional") ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400 border border-amber-200 dark:border-amber-800 uppercase tracking-wide">Otros Presentes</span> : "-"}</td>
              <td className="py-3 px-4 text-gray-600 dark:text-gray-400">{record.areaName || "-"}</td>
              <td className="py-3 px-4 text-center text-gray-600 dark:text-gray-400">{record.entryTime || "-"}</td>
              <td className="py-3 px-4 text-center text-gray-600 dark:text-gray-400">{record.exitTime || "-"}</td>
              <td className="py-3 px-4 text-center">
                <span className={`inline-block px-2 py-1 rounded text-xs font-semibold ${record.overtimeHours > 0 ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400"}`}>{record.overtimeHours}</span>
              </td>
              <td className="py-3 px-4 text-center text-xs font-medium">{record.overtimeEntryTime ? <span className="bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 px-2 py-1 rounded">{record.overtimeEntryTime}</span> : <span className="text-gray-400 dark:text-gray-600">-</span>}</td>
              <td className="py-3 px-4 text-center text-xs font-medium">{record.overtimeExitTime ? <span className="bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 px-2 py-1 rounded">{record.overtimeExitTime}</span> : <span className="text-gray-400 dark:text-gray-600">-</span>}</td>
              <td className="py-3 px-4 text-center text-xs font-medium">
                {/* Un "-" no distinguía "no necesita reemplazo" (está presente) de "faltó y nadie lo cubrió". */}
                {record.replacementName ? (
                  // Mismo ámbar que el badge "No" de dos filas más abajo: toda la columna habla de
                  // reemplazo, así que el color dice "esto es un reemplazante" y no se confunde con
                  // el nombre del colaborador de la primera columna.
                  <span className="text-amber-700 dark:text-amber-400 font-medium">{record.replacementName}</span>
                ) : isAbsent ? (
                  <span className="inline-block px-2 py-1 rounded text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-800">No</span>
                ) : (
                  <span className="text-gray-400 dark:text-gray-600">-</span>
                )}
              </td>
              {onEditar && (
                <td className="py-3 px-4 text-center">
                  {record.filaId ? (
                    <button type="button" onClick={() => onEditar(record)} className="p-2 rounded text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-900/30" title="Editar horario y horas extras" aria-label={`Editar ${record.employeeName}`}>
                      <FontAwesomeIcon icon={faPen} className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <span className="text-gray-400">-</span>
                  )}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </TablaConEncabezadoFijo>
  );
};

const minutosDe = (h?: string) => {
  const m = String(h || "").match(/^(\d{1,2}):(\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
/** Minutos de un tramo (cruza la medianoche si la salida es menor). */
const duracion = (desde?: string, hasta?: string) => {
  const a = minutosDe(desde);
  const b = minutosDe(hasta);
  if (a === null || b === null) return null;
  return b > a ? b - a : b + 24 * 60 - a;
};

/**
 * EDITAR UNA FILA DEL PARTE (16/12/2026, pedido del usuario): el horario del turno, la entrada y salida
 * reales y las horas extras. Las extras se recalculan como en la app (trabajado − horario, repartidas en
 * 50% / 100% con el glosario y el feriado del día), y se pueden corregir a mano.
 */
const EditarFilaModal: React.FC<{ fila: FilaConEdicion | null; parteId: string; fecha: string; onCerrar: () => void; onGuardado: () => void }> = ({ fila, parteId, fecha, onCerrar, onGuardado }) => {
  const [v, setV] = useState({ scheduleInTime: "", scheduleOutTime: "", inTime: "", outTime: "", h: 0, h50: 0, h100: 0 });
  const [feriado, setFeriado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  useEffect(() => {
    if (!fila) return;
    setV({ scheduleInTime: fila.entryTime || "", scheduleOutTime: fila.exitTime || "", inTime: fila.overtimeEntryTime || "", outTime: fila.overtimeExitTime || "", h: fila.overtimeHours || 0, h50: fila.overtimeHours50 || 0, h100: fila.overtimeHours100 || 0 });
    let vigente = true;
    void activityReportsAPI.feriadosDelPeriodo(fecha, fecha).then((f) => vigente && setFeriado(f.length > 0)).catch(() => vigente && setFeriado(false));
    return () => {
      vigente = false;
    };
  }, [fila, fecha]);

  const recalcular = (n: typeof v) => {
    // Sin entrada ni salida real no hay extras.
    if (!n.inTime && !n.outTime) return { ...n, h: 0, h50: 0, h100: 0 };
    const trabajado = duracion(n.inTime, n.outTime);
    if (trabajado === null) return n;
    const horario = duracion(n.scheduleInTime, n.scheduleOutTime) ?? 0;
    const h = Number((Math.max(0, trabajado - horario) / 60).toFixed(2));
    const { h50, h100 } = splitOvertime(fecha, n.inTime, n.outTime, h, overtimeUtils.getGlossary(), n.scheduleInTime || undefined, n.scheduleOutTime || undefined, { feriado });
    return { ...n, h, h50, h100 };
  };
  const cambiarHora = (k: "scheduleInTime" | "scheduleOutTime" | "inTime" | "outTime", valor: string) => setV((p) => recalcular({ ...p, [k]: valor }));

  const guardar = async () => {
    if (!fila?.filaId) return;
    setGuardando(true);
    try {
      await activityReportsAPI.editarFila(parteId, fila.filaId, { scheduleInTime: v.scheduleInTime, scheduleOutTime: v.scheduleOutTime, inTime: v.inTime, outTime: v.outTime, overtimeHours: Number(v.h) || 0, overtimeHours50: Number(v.h50) || 0, overtimeHours100: Number(v.h100) || 0 });
      onGuardado();
      onCerrar();
    } catch (e: any) {
      void sweetAlert.error("No se pudo guardar", e?.response?.data?.error || "Probá de nuevo.");
    } finally {
      setGuardando(false);
    }
  };

  const input = "w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-gray-100";
  const etiqueta = "block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1";
  const etiquetaReal = "block text-xs font-bold uppercase tracking-wide text-blue-600 dark:text-blue-400 mb-1";
  const hhmm = (min: number | null) => (min === null ? "" : `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ""}`);
  const duracionContrato = duracion(v.scheduleInTime, v.scheduleOutTime);
  const tiempoRegistrado = duracion(v.inTime, v.outTime);
  // Corregir a mano el 50% o el 100% mueve el total: es la suma de los dos, como en la app.
  const cambiarParte = (k: "h50" | "h100", n: number) => setV((p) => {
    const sig = { ...p, [k]: n };
    return { ...sig, h: Number(((Number(sig.h50) || 0) + (Number(sig.h100) || 0)).toFixed(2)) };
  });
  return (
    <Modal
      isOpen={!!fila}
      onClose={onCerrar}
      zIndex={80}
      size="md"
      title={`Configurar Horas Extras · ${fila?.employeeName || ""}`}
      footer={
        <>
          <button type="button" onClick={onCerrar} className="px-4 py-2 rounded border border-gray-300 dark:border-gray-600 text-sm text-gray-700 dark:text-gray-300">Cancelar</button>
          <button type="button" onClick={() => void guardar()} disabled={guardando} className="px-4 py-2 rounded bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50">{guardando ? "Guardando…" : "Guardar"}</button>
        </>
      }
    >
      <div className="space-y-4">
        {/* El horario del contrato: contra él se miden las extras. Se puede corregir si el parte lo trajo mal. */}
        <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
          <div className="grid grid-cols-2 gap-3">
            <div><label className={etiqueta}>Entrada contrato</label><input type="time" className={input} value={v.scheduleInTime} onChange={(e) => cambiarHora("scheduleInTime", e.target.value)} /></div>
            <div><label className={etiqueta}>Salida contrato</label><input type="time" className={input} value={v.scheduleOutTime} onChange={(e) => cambiarHora("scheduleOutTime", e.target.value)} /></div>
          </div>
          {duracionContrato !== null && <p className="mt-2 text-center text-xs text-gray-500 dark:text-gray-400">Duración contrato: {hhmm(duracionContrato)}</p>}
        </div>
        <div><label className={etiquetaReal}>Horario entrada real</label><input type="time" className={input} value={v.inTime} onChange={(e) => cambiarHora("inTime", e.target.value)} /></div>
        <div>
          <label className={etiquetaReal}>Horario salida real</label>
          <input type="time" className={input} value={v.outTime} onChange={(e) => cambiarHora("outTime", e.target.value)} />
          {tiempoRegistrado !== null && <p className="mt-1 text-right text-xs font-semibold text-blue-600 dark:text-blue-400">Tiempo registrado: {hhmm(tiempoRegistrado)}</p>}
        </div>
        <div><label className={etiqueta}>Cantidad de horas extras al 50%</label><input type="number" min={0} max={24} step={0.25} className={input} value={v.h50} onChange={(e) => cambiarParte("h50", Number(e.target.value))} /></div>
        <div>
          <label className={etiqueta}>Cantidad de horas extras al 100%</label>
          <input type="number" min={0} max={24} step={0.25} className={input} value={v.h100} onChange={(e) => cambiarParte("h100", Number(e.target.value))} />
          <p className="mt-1 text-xs italic text-gray-500 dark:text-gray-400">
            Se calculan solas con la lógica de horas extras (lo trabajado fuera del horario del contrato, al 50% o al 100% según el glosario{feriado ? "; hoy es feriado: todo al 100%" : ""}). Se pueden ajustar. Total: {v.h} h. Queda registrado quién lo editó.
          </p>
        </div>
      </div>
    </Modal>
  );
};

/**
 * Un motivo de ausencia (Franco, Enfermedad, …) con sus dos mitades separadas.
 *
 * POR QUÉ SEPARADAS. Antes era una sola tabla y TODA fila —hubiera reemplazante o no— caía bajo el
 * encabezado "Información del Reemplazo / Jornalero", con sus seis columnas. En una ausencia que
 * nadie cubrió eso anuncia datos que no existen, y encima las columnas Entrada/Salida se llenaban
 * con el horario programado del ausente, que se leía como si alguien lo hubiera cubierto.
 *
 * Ahora el encabezado de reemplazo aparece solamente si hay a quién ponerle abajo, y los descubiertos
 * van en su propia lista, sin columnas que no les corresponden.
 */
const AbsenceBlock: React.FC<{ title: string; records: AttendanceRecord[] }> = ({ title, records }) => {
  const relevantRecords = records;
  const conReemplazo = relevantRecords.filter(tieneReemplazo);
  const sinReemplazo = relevantRecords.filter((r) => !tieneReemplazo(r));

  const count = relevantRecords.length;
  // Default open if there are records
  const [isOpen, setIsOpen] = useState(count > 0);

  return (
    <div className="bg-white dark:bg-gray-800 rounded shadow-sm border border-gray-200 dark:border-gray-700 overflow-clip">
      <button onClick={() => setIsOpen(!isOpen)} className="px-5 py-4 flex justify-between items-center w-full text-left focus:outline-none hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
        <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">
          {title} <span className={count > 0 ? "text-red-600 dark:text-red-400 font-semibold" : "text-gray-500 font-normal"}>({count})</span>
        </h3>
        <FontAwesomeIcon icon={isOpen ? faChevronUp : faChevronDown} className="text-gray-400 text-xs" />
      </button>

      {isOpen && (
        <div className="border-t border-gray-100 dark:border-gray-700 animate-fade-in">
          {count === 0 && <div className="py-4 text-center text-sm text-gray-500 italic bg-gray-50/30 dark:bg-gray-900/10">No hay registro de Ausentes por {title}</div>}

          {/* Los que sí cubrió alguien: acá el encabezado de reemplazo tiene sentido porque hay datos debajo. */}
          {conReemplazo.length > 0 && (
            <TablaConEncabezadoFijo tabla="w-full text-sm">
              <thead className="shadow-sm text-[9px] uppercase text-gray-500 font-medium outline outline-1 outline-gray-100 dark:outline-gray-700 bg-white dark:bg-gray-800">
                <tr className="border-b border-gray-100 dark:border-gray-700">
                  <th rowSpan={2} className="py-2 px-4 text-left font-black text-gray-400 border-r border-gray-100 dark:border-gray-700 align-middle w-[180px]">
                    Colaborador Ausente
                  </th>
                  <th colSpan={6} className="py-1 px-4 text-left font-black bg-blue-50/50 dark:bg-blue-900/10 text-blue-600 dark:text-blue-400 border-b border-blue-100 dark:border-blue-900/30">
                    Información del Reemplazo / Jornalero
                  </th>
                </tr>
                <tr>
                  <th className="py-1.5 px-4 text-left font-semibold text-blue-500/80">Nombre / Detalle</th>
                  <th className="py-1.5 px-2 text-left font-medium">Entrada</th>
                  <th className="py-1.5 px-2 text-left font-medium">Salida</th>
                  <th className="py-1.5 px-2 text-left font-medium">Hs. Exts.</th>
                  <th className="py-1.5 px-2 text-left font-medium text-[8px]">Entr. Exts.</th>
                  <th className="py-1.5 px-2 text-left font-medium text-[8px]">Sal. Exts.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                {conReemplazo.map((rec) => (
                  <tr key={rec.id} className="hover:bg-gray-50/50 dark:hover:bg-gray-800/50">
                    <td className="py-2 px-4 font-bold text-red-600 dark:text-red-400 whitespace-nowrap border-r border-gray-50 dark:border-gray-700/50">{rec.employeeName}</td>
                    <td className="py-2 px-4 text-blue-600 dark:text-blue-400 font-medium whitespace-nowrap bg-blue-50/20 dark:bg-blue-900/5">{rec.replacementName}</td>
                    <td className="py-2 px-2 text-center text-[11px] text-gray-500 dark:text-gray-400 bg-blue-50/20 dark:bg-blue-900/5">{rec.entryTime || "-"}</td>
                    <td className="py-2 px-2 text-center text-[11px] text-gray-500 dark:text-gray-400 bg-blue-50/20 dark:bg-blue-900/5">{rec.exitTime || "-"}</td>
                    <td className="py-2 px-2 text-center bg-blue-50/20 dark:bg-blue-900/5">
                      <span className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-black ${rec.overtimeHours > 0 ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-gray-100 text-gray-400 dark:bg-gray-700 dark:text-gray-500"}`}>{rec.overtimeHours}</span>
                    </td>
                    <td className="py-2 px-2 text-center text-[10px] text-gray-500 dark:text-gray-400 bg-blue-50/20 dark:bg-blue-900/5">{rec.overtimeEntryTime || "-"}</td>
                    <td className="py-2 px-2 text-center text-[10px] text-gray-500 dark:text-gray-400 bg-blue-50/20 dark:bg-blue-900/5">{rec.overtimeExitTime || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </TablaConEncabezadoFijo>
          )}

          {/* Los descubiertos: sin columnas de reemplazo, porque no hay nada que poner en ellas. */}
          {sinReemplazo.length > 0 && (
            <div className={conReemplazo.length > 0 ? "border-t border-gray-100 dark:border-gray-700" : ""}>
              <div className="px-4 py-2 flex items-center gap-2 bg-amber-50/60 dark:bg-amber-900/10 border-b border-amber-100 dark:border-amber-900/30">
                <FontAwesomeIcon icon={faUserSlash} className="h-3 w-3 text-amber-600 dark:text-amber-400 opacity-80" />
                <span className="text-[9px] uppercase font-black tracking-wide text-amber-700 dark:text-amber-400">Sin reemplazo ({sinReemplazo.length})</span>
              </div>
              <ul className="divide-y divide-gray-100 dark:divide-gray-700">
                {sinReemplazo.map((rec) => (
                  <li key={rec.id} className="py-2 px-4 text-sm font-bold text-red-600 dark:text-red-400 hover:bg-gray-50/50 dark:hover:bg-gray-800/50">
                    {rec.employeeName}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

import { useSearchParams } from "react-router-dom";
import { useEffect } from "react";
import { etiquetaCentroCosto, CLASE_BADGE_CENTRO_COSTO } from "../utils/centroCosto";
import { TablaConEncabezadoFijo } from "../components/ui/TablaConEncabezadoFijo";
import { CompensatoriosDelParte } from "../components/compensatorios/CompensatoriosDelParte";
import { traerTodas, useTodasLasFilas } from "../components/ui/useTodasLasFilas";
import { useAuthStore } from "../stores/authStore";
import { periodosDeLiquidacion } from "../utils/periodoLiquidacion";
import { overtimeUtils, splitOvertime } from "../utils/overtimeUtils";

/*
  EL ORDEN DE LA TABLA DE NOVEDADES (13/12/2026, pedido del usuario): Proyecto (con su centro de costo al lado, ya
  no en columna propia) | Área / Turno | F. Novedad | Enviado Por | Registros | Ausentes | Reemplazos | Otros
  Presentes | Compensatorios | Horas Extras | Comentarios | No Registro | F. Carga. Proyecto y Área / Turno quedan
  FIJAS A LA IZQUIERDA al scrollear a lo ancho, como Colaborador en Contratación: Proyecto con ancho fijo (lo que
  no entra se corta con «…» y el título lo muestra entero) para que Área / Turno sepa dónde pegarse.
*/
const TH_NOVEDAD = "bg-gray-50 dark:bg-slate-800 shadow-[inset_0_-1px_0_0_rgb(229_231_235)] dark:shadow-[inset_0_-1px_0_0_rgb(51_65_85)] text-nowrap text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300";
const FIJA_PROYECTO = "sticky left-0 w-[220px] min-w-[220px] max-w-[220px]";
/* Sin borde ni sombra al final de las fijas: se notan por el fondo más claro, como todas (index.css, 13/12/2026). */
const FIJA_AREA = "sticky left-[220px]";
const SOMBRA_FIN_DE_FIJAS = "";
/** Las celdas fijas tapan lo que pasa por debajo: fondo opaco, y el mismo del hover de la fila. */
const FONDO_CELDA_FIJA = "bg-white dark:bg-slate-800 group-hover:bg-gray-50 dark:group-hover:bg-[#2b3442]";

/** «426 LN+»: el código del centro de costo delante del nombre del proyecto (si el nombre no lo trae ya). */
const conCodigoDeCentro = (p: any): string => {
  const codigo = etiquetaCentroCosto(p?.metadataResolutions?.centroCosto);
  const nombre = String(p?.name || "");
  return codigo && !nombre.startsWith(codigo) ? `${codigo} ${nombre}` : nombre;
};

export const RequestsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [viewMode, setViewMode] = useState<"list" | "detail">("list");
  const [listLayout, setListLayout] = useState<"table" | "cards">("table");
  /*
    Cumplimiento de coordinadores es un MODAL, no una vista que reemplaza la lista.

    Antes `showCompliance` cambiaba el contenido de la página: abrirlo hacía desaparecer la tabla de
    novedades, y para cotejar un DEM-REG del calendario contra la lista había que cerrarlo y volver a
    abrirlo. Ahora la tabla queda siempre atrás y el calendario se superpone.

    Tampoco se persiste ya en localStorage: recordar "estaba abierto" tenía sentido cuando era una
    vista —volvías del detalle y seguías donde estabas—, pero un modal que se reabre solo en cada
    recarga es una molestia. La lista, que es lo que hay que no perder, ahora nunca se va.
  */
  const [showCompliance, setShowCompliance] = useState(false);

  // Force cards view on screen resize < 1200px
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 1200) {
        setListLayout("cards");
      }
    };

    // Check initially
    handleResize();

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);
  const [selectedReport, setSelectedReport] = useState<ActivityReport | null>(null);
  /*
    EL DETALLE VIAJA APARTE, así que hay un rato en que el parte está abierto y sus renglones no
    llegaron. Sin distinguirlo, «todavía no llegó» se leía igual que «este parte no tiene renglones»
    y se disparaba el camino de abajo, que arma una lista figurada con todo el personal del proyecto
    y los da por presentes. Un error de red terminaba mostrando 256 personas presentes que nadie
    cargó.
  */
  const [detalleCargando, setDetalleCargando] = useState(false);
  const [detalleFallo, setDetalleFallo] = useState(false);
  const [openInfo, setOpenInfo] = useState(false);
  const [showDetailStatsModal, setShowDetailStatsModal] = useState(false);
  const [detailTab, setDetailTab] = useState<"attendance" | "absences" | "comments" | "overtime" | "additional">("attendance");
  const [reports, setReports] = useState<ActivityReport[]>([]);
  const [logTypes, setLogTypes] = useState<RequestConfig[]>([]);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  /*
    EL DIRECTORIO TIENE SU PROPIA ESPERA, y hay que mostrarla.

    `loading` cubre las novedades, pero el modal de Reportes arma sus filas recorriendo `allUsers`:
    con el directorio todavía en camino la tabla sale vacía y decía "No se encontraron registros",
    que afirma que no hay nada cuando lo que pasa es que todavía no llegó. Son 22 segundos contra
    Atlas, así que la ventana es larga y se ve siempre.
  */
  const [cargandoUsuarios, setCargandoUsuarios] = useState(true);
  const [allProjects, setAllProjects] = useState<{ id: string; name: string; areasConfig?: any[]; centroCosto?: string; status?: string }[]>([]);
  /** El código del centro de costo por id de proyecto, para la columna del listado. */
  const centroPorProyecto = useMemo(() => new Map(allProjects.filter((p) => p.centroCosto).map((p) => [String(p.id), String(p.centroCosto)])), [allProjects]);
  const [allAreas, setAllAreas] = useState<{ id: string; name: string }[]>([]);
  const [allShifts, setAllShifts] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  // Varios a la vez (25/10/2026): vacío = todos. A la API y a Cumplimiento viajan separados por coma.
  const [areaFilter, setAreaFilter] = useState<string[]>([]);
  const [shiftFilter, setShiftFilter] = useState<string[]>([]);
  const [projectFilter, setProjectFilter] = useState<string[]>([]);
  // Fecha de la novedad desde / hasta y «Novedades con…» (16/12/2026, pedido del usuario).
  const [fechaDesde, setFechaDesde] = useState("");
  const [fechaHasta, setFechaHasta] = useState("");
  const [filtroCon, setFiltroCon] = useState("");
  const periodosLiquidacion = useMemo(() => periodosDeLiquidacion(new Date()), []);
  const [searchTerm, setSearchTerm] = useState("");
  const [showStatsModal, setShowStatsModal] = useState(false);
  const [showReportsModal, setShowReportsModal] = useState(false);
  const [reportsInitialProject, setReportsInitialProject] = useState("");

  /*
    FILTRAR Y PAGINAR LOS HACE EL SERVER.

    Acá se filtraba la lista entera en memoria y se le cortaban 25 filas: para eso había que bajar
    los 720 partes con su detalle de asistencia, 4,5 MB y 27 segundos, aunque se vieran 25.

    `reports` ES la página: ya viene filtrada y recortada (ver `fetchReports`). Se conservan los dos
    nombres —`filteredReports` y `pagedReports`— porque los usa media pantalla y renombrarlos no
    cambiaría nada de lo que se ve.
  */
  const REQUESTS_PAGE_SIZE = 25;
  const [reqPage, setReqPage] = useState(1);
  const [reqTotalPages, setReqTotalPages] = useState(1);
  /** Los de la cabecera, sobre TODO lo filtrado: si contaran la página, cambiarían al pasar de página. */
  const [totales, setTotales] = useState({ partes: 0, ausentes: 0, horasExtra: 0 });
  const filteredReports = reports;
  const pagedReports = reports;

  // Check for URL params to auto-open report detail
  useEffect(() => {
    const reportId = searchParams.get("report");
    const reportsProject = searchParams.get("reportsProject");
    if (reportId) {
      /*
        Se pide por su id y no se busca en `reports`: ahora `reports` es UNA página, y el parte que
        manda el link casi nunca está entre esas 25 filas.
      */
      void activityReportsAPI
        .getById(reportId)
        .then((completo) => {
          setSelectedReport(mapearParte(completo));
          setViewMode("detail");
          setDetailTab("attendance");
        })
        .catch(() => sweetAlert.error("Novedad no encontrada", "No se pudo abrir esa novedad. Puede haber sido eliminada."));
      // Clean up URL after handling
      setSearchParams({}, { replace: true });
    } else if (reportsProject) {
      // Shortcut desde Proyectos: abrir el modal de Reportes de Novedades con el proyecto filtrado
      setReportsInitialProject(reportsProject);
      setShowReportsModal(true);
      setSearchParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    fetchLogTypes();
    fetchUsers();
    fetchProjects();
    fetchAreas();
    fetchShifts();
  }, []);

  /*
    CADA PÁGINA ES UNA CONSULTA, y cambiar un filtro vuelve a la primera.

    Los 300 ms de espera son por la búsqueda: sin ellos, escribir «Martínez» son ocho consultas y
    las siete primeras se tiran. Los filtros no los necesitan —se elige uno y listo— pero comparten
    el efecto y esperar un instante de más no se nota.
  */
  useEffect(() => {
    const t = setTimeout(() => void fetchReports(reqPage), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reqPage, searchTerm, projectFilter, areaFilter, shiftFilter, fechaDesde, fechaHasta, filtroCon]);

  // Cambiar un filtro con la página 5 abierta dejaría pidiendo una página que quizá ya no existe.
  useEffect(() => {
    setReqPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm, projectFilter, areaFilter, shiftFilter, fechaDesde, fechaHasta, filtroCon]);

  useEffect(() => {
    if (reqPage > reqTotalPages) setReqPage(reqTotalPages);
  }, [reqPage, reqTotalPages]);

  const fetchProjects = async () => {
    try {
      const data = await projectsAPI.listAll();
      // El código del centro de costo delante del nombre («426 LN+»): es como se nombra el proyecto en la oficina.
      setAllProjects(data.map((p: any) => ({ id: p._id, name: conCodigoDeCentro(p), areasConfig: p.areasConfig, centroCosto: etiquetaCentroCosto(p?.metadataResolutions?.centroCosto) || undefined, status: p.status })));
    } catch (e) {
      console.error("Error loading projects", e);
    }
  };

  const fetchAreas = async () => {
    try {
      const data = await areasAPI.listAll();
      setAllAreas(data.map((a: any) => ({ id: a._id, name: a.name })));
    } catch (e) {
      console.error("Error loading areas", e);
    }
  };

  const fetchShifts = async () => {
    try {
      const data = await shiftsAPI.getAll();
      setAllShifts(data.map((s: any) => ({ id: s._id, name: s.name, startTime: s.startTime, endTime: s.endTime })));
    } catch (e) {
      console.error("Error loading shifts", e);
    }
  };

  const fetchUsers = async () => {
    try {
      setCargandoUsuarios(true);
      const users = await usersAPI.getDirectory();
      setAllUsers(users);
    } catch (e) {
      console.error("Error loading users", e);
    } finally {
      setCargandoUsuarios(false);
    }
  };

  const fetchLogTypes = async () => {
    try {
      const types = await activityLogTypesAPI.getAll();
      setLogTypes(types);
    } catch (e) {
      console.error("Error loading log types", e);
    }
  };

  /*
    DE LO QUE MANDA EL API A LO QUE DIBUJA LA PANTALLA.

    Se usa en los dos lados: el LISTADO, donde `attendance` viene vacío y los números llegan
    contados, y el DETALLE de un parte, que sí trae sus renglones. Una sola función para no tener
    dos formas del mismo objeto según de dónde salga.
  */
  const mapearParte = (r: any): ActivityReport => ({
        id: r._id,
        reportNumber: r.reportNumber, // Use real backend number
        date: r.date,
        formName: r.areaId?.name || "General", // Area or generic
        projectIdRaw: r.projectId?._id || (typeof r.projectId === "string" ? r.projectId : ""),
        projectName: r.projectId?.name || "Sin Proyecto",
        areaId: r.areaId?._id || "",
        areaName: r.areaId?.name || "",
        shiftId: r.shiftId?._id || "",
        shiftName: r.shiftId?.name || "",
        status: "sent" as "sent", // Default status for now
        submittedBy: `${r.userId?.firstName || ""} ${r.userId?.lastName || ""}`.trim(),
        submittedAt: r.createdAt || r.submittedAt,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        comments: r.comments,
        attendance: r.attendance
          ? r.attendance.map((att: any, idx: number) => ({
              id: att._id || idx.toString(),
              filaId: att._id ? String(att._id) : undefined,
              // La última edición desde el panel de esta fila (por su _id o, si la app la regeneró, por el empleado).
              editadoPor: (() => {
                const emp = String(att.employeeId?._id || att.employeeId || "");
                const ed = [...(r.edicionesPanel || [])].reverse().find((e: any) => String(e.filaId) === String(att._id) || (!!emp && String(e.employeeId || "") === emp));
                return ed ? { nombre: String(ed.nombre || ""), at: String(ed.at || "") } : null;
              })(),
              employeeId: att.employeeId?._id || att.employeeId,
              employeeName: att.employeeId ? `${att.employeeId.firstName} ${att.employeeId.lastName}` : "Desconocido",
              areaId: "", // Not in attendance record usually
              areaName: "",
              hasOvertime: (att.overtimeHours || 0) > 0,
              overtimeHours: att.overtimeHours || 0,
              overtimeHours50: att.overtimeHours50 || 0,
              overtimeHours100: att.overtimeHours100 || 0,
              replacementOvertimeHours50: att.replacementOvertimeHours50 || 0,
              replacementOvertimeHours100: att.replacementOvertimeHours100 || 0,
              status: att.status || "present",
              absenceReason: att.absenceReason,
              notes: att.notes,
              // Map Schedule to Standard Entry/Exit Columns
              entryTime: att.scheduleInTime || undefined,
              exitTime: att.scheduleOutTime || undefined,
              // Map Actual to Overtime Entry/Exit Columns (as requested)
              overtimeEntryTime: att.inTime || undefined,
              overtimeExitTime: att.outTime || undefined,
              replacementName: att.replacementId ? `${att.replacementId.firstName} ${att.replacementId.lastName}` : undefined,
            }))
          : [],
    // Los números de la fila: el listado los trae contados; el detalle de un parte, no (los tiene él).
    registros: r.registros,
    ausentes: r.ausentes,
    reemplazos: r.reemplazos,
    otrosPresentes: r.otrosPresentes,
    compensatorios: r.compensatorios,
    conHorasExtra: r.conHorasExtra,
    sumaHorasExtra: r.sumaHorasExtra,
    empleados: (r.empleados || []).map((id: any) => String(id?._id || id)),
  });

  /*
    UNA PÁGINA, con los filtros y la búsqueda puestos.

    `all` es el valor que usan los selectores para «sin filtrar»; el API espera que ese parámetro
    directamente no vaya.
  */
  const filtrosDelListado = () => ({
    search: searchTerm.trim() || undefined,
    projectId: projectFilter.length ? projectFilter.join(",") : undefined,
    areaId: areaFilter.length ? areaFilter.join(",") : undefined,
    shiftId: shiftFilter.length ? shiftFilter.join(",") : undefined,
    desde: fechaDesde || undefined,
    hasta: fechaHasta || undefined,
    con: filtroCon || undefined,
  });
  const { filas: partesEnTabla, todas: todosLosPartes } = useTodasLasFilas(reports, () =>
    traerTodas(async (n) => {
      const r = await activityReportsAPI.list({ page: n, limit: 200, ...filtrosDelListado() });
      return { filas: r.rows.map(mapearParte), total: r.pagination.total };
    }),
  );

  const fetchReports = async (pagina = 1) => {
    try {
      setLoading(true);
      const resp = await activityReportsAPI.list({
        page: pagina,
        limit: REQUESTS_PAGE_SIZE,
        ...filtrosDelListado(),
      });
      setReports(resp.rows.map(mapearParte));
      setReqTotalPages(resp.pagination.totalPages);
      setTotales(resp.totales);
    } catch (error) {
      console.error("Error fetching reports", error);
    } finally {
      setLoading(false);
    }
  };

  /*
    EL DETALLE SE PIDE AL ABRIRLO.

    El listado ya no lo trae (ver `mapearParte`), así que abrir un parte es una consulta por ese
    parte. Se muestra enseguida con lo que ya se tiene —encabezado y números— y los renglones
    aparecen cuando llegan: esperar a la respuesta para abrir haría que el click no hiciera nada
    durante medio segundo.
  */
  const abrirDetalle = async (report: ActivityReport) => {
    setSelectedReport(report);
    setViewMode("detail");
    setDetailTab("attendance");
    setDetalleCargando(true);
    setDetalleFallo(false);
    try {
      const completo = await activityReportsAPI.getById(report.id);
      // Si mientras tanto se cerró o se abrió otro, no se pisa lo que el usuario está mirando.
      setSelectedReport((actual) => (actual && actual.id === report.id ? mapearParte(completo) : actual));
    } catch (error) {
      console.error("Error fetching report detail", error);
      setDetalleFallo(true);
    } finally {
      setDetalleCargando(false);
    }
  };

  // Los tres números de la cabecera: los cuenta el server sobre todo lo filtrado (ver `fetchReports`).
  const stats = { totalReports: totales.partes, totalAbsences: totales.ausentes, totalOvertimeHours: totales.horasExtra };

  // Compute merged attendance for selected report
  const mergedAttendance = useMemo(() => {
    if (!selectedReport) return [];

    // If the report has attendance records, those ARE the complete set for the report's scope
    // (area/shift filtered). No need to pad with virtual "present" records from all project users.
    if (selectedReport.attendance.length > 0) {
      // Enrich with area names from user directory if available
      return selectedReport.attendance
        .map((record) => {
          const empId = typeof record.employeeId === "object" && record.employeeId ? (record.employeeId as any)._id : record.employeeId;
          const user = allUsers.find((u) => String(u._id) === String(empId));
          if (user) {
            // Find project-specific area
            const userProj = (user as any).metadata?.projects?.find((p: any) => String(p.projectId?._id || p.projectId || "") === String(selectedReport.projectIdRaw));
            let areaId = userProj?.areaId || user.areaId;
            if (!areaId && userProj?.contracts && Array.isArray(userProj.contracts)) {
              const activeContract = userProj.contracts.find((c: any) => c.areaId);
              if (activeContract) {
                areaId = activeContract.areaId;
              }
            }
            const area = allAreas.find((a) => String(a.id) === String(areaId));
            const aName = area?.name || (!user.areaId ? "-" : typeof user.areaId === "string" ? "Area " + user.areaId.slice(-4) : user.areaId.name);
            return { ...record, areaName: aName };
          }
          return record;
        })
        .sort((a, b) => a.employeeName.localeCompare(b.employeeName));
    }

    /*
      Mientras el detalle viaja —o si no llegó— NO se arma nada: una lista inventada de presentes es
      peor que una tabla vacía, porque parece un parte cargado que nadie cargó.
    */
    if (detalleCargando || detalleFallo) return [];

    // Legacy fallback: If report has NO attendance records, build virtual list from all project users
    const targetProjId = selectedReport.projectIdRaw;
    const projectUsers = allUsers.filter((u) => u.projectIds?.some((p) => p._id === targetProjId));

    const fullAttendance = projectUsers.map((user) => {
      const getAreaName = (u: User) => {
        if (!u.areaId) return "-";
        return typeof u.areaId === "string" ? "Area " + u.areaId.slice(-4) : u.areaId.name;
      };

      return {
        id: `virtual-${user._id}`,
        employeeId: user._id,
        employeeName: `${user.firstName} ${user.lastName}`,
        areaName: getAreaName(user),
        status: "present" as AttendanceStatus,
        overtimeHours: 0,
        hasOvertime: false,
      } as AttendanceRecord;
    });

    return fullAttendance.sort((a, b) => a.employeeName.localeCompare(b.employeeName));
  }, [selectedReport, allUsers, detalleCargando, detalleFallo]);

  // Help integration
  const HELP_KEY = "activityLogs";
  const helpEntry = getHelp(HELP_KEY);

  const authUser = useAuthStore((st) => st.user);
  const puedeEditarFilas = ["admin", "superadmin"].includes(String(authUser?.primaryRole || "").toLowerCase()) || (authUser?.roles || []).some((r: any) => ["admin", "superadmin"].includes(String(typeof r === "string" ? r : r?.name || "").toLowerCase()));
  const [filaEditando, setFilaEditando] = useState<FilaConEdicion | null>(null);
  /** Después de editar una fila: el detalle se vuelve a pedir (sin cambiar de pestaña) y la lista, también. */
  const recargarDetalle = async () => {
    const id = selectedReport?.id;
    if (!id) return;
    try {
      const completo = await activityReportsAPI.getById(id);
      setSelectedReport((actual) => (actual && actual.id === id ? mapearParte(completo) : actual));
    } catch (e) {
      console.error("Error recargando la novedad", e);
    }
    void fetchReports(reqPage);
  };

  const handleViewDetail = (report: ActivityReport) => {
    void abrirDetalle(report);
  };

  const handleBackToList = () => {
    setSelectedReport(null);
    setViewMode("list");
  };

  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  const handleDeleteReport = async (id: string) => {
    const confirm = await sweetAlert.confirm("¿Eliminar reporte?", "Esta acción no se puede deshacer.", "Sí, eliminar", "Cancelar");
    if (confirm) {
      try {
        await activityReportsAPI.delete(id);
        await sweetAlert.success("Eliminado", "El reporte ha sido eliminado.");
        void fetchReports(reqPage);
      } catch (error) {
        console.error("Error deleting report", error);
        await sweetAlert.error("Error", "No se pudo eliminar el reporte.");
      }
    }
  };

  const renderAreaShiftBadges = (report: ActivityReport, isCard = false) => {
    const textClass = isCard ? "text-xs gap-1.5" : "text-[11px] gap-1";
    const iconClass = isCard ? "text-[10px]" : "text-[9px]";

    // Dynamic distinct collection
    const distinctAreas = new Set<string>();
    const distinctShifts = new Map<string, { name: string; startTime?: string; endTime?: string }>();

    if (report.areaName) distinctAreas.add(report.areaName);
    if (report.shiftName) {
      const shift = allShifts.find((s) => String(s.id) === String(report.shiftId) || s.name === report.shiftName);
      distinctShifts.set(report.shiftName, {
        name: report.shiftName,
        startTime: shift?.startTime,
        endTime: shift?.endTime,
      });
    }

    // If area is specified, but no specific shift is selected, pull all shifts configured for this area inside the project
    if (report.areaName && !report.shiftName) {
      const project = allProjects.find((p) => String(p.id) === String(report.projectIdRaw));
      if (project && project.areasConfig) {
        const targetArea = allAreas.find((a) => a.name === report.areaName || String(a.id) === String(report.areaId));
        if (targetArea) {
          const areaCfg = project.areasConfig.find((ac: any) => {
            const acAreaId = typeof ac.areaId === "object" ? ac.areaId?._id : ac.areaId;
            return String(acAreaId) === String(targetArea.id);
          });
          if (areaCfg && Array.isArray(areaCfg.shiftIds)) {
            areaCfg.shiftIds.forEach((sid: any) => {
              const idToCheck = typeof sid === "object" ? sid?._id : sid;
              const shift = allShifts.find((s) => String(s.id) === String(idToCheck));
              if (shift) {
                distinctShifts.set(shift.name, {
                  name: shift.name,
                  startTime: shift.startTime,
                  endTime: shift.endTime,
                });
              }
            });
          }
        }
      }
    }

    /*
      De `empleados` —los ids que manda el listado— y no del detalle de asistencia, que la lista ya
      no recibe. Es la misma gente: son los ids, sin repetir, de quienes figuran en el parte.
    */
    (report.empleados || []).forEach((empId: string) => {
      const user = allUsers.find((u) => String(u._id) === String(empId));
      if (user) {
        const userProj = (user as any).metadata?.projects?.find((p: any) => String(p.projectId?._id || p.projectId || "") === String(report.projectIdRaw));
        let areaId = userProj?.areaId || user.areaId;
        let shiftId = userProj?.shiftId || (user as any).shiftId;

        // Fallback to contracts if not present at top level of UserProject
        if (!areaId && userProj?.contracts && Array.isArray(userProj.contracts)) {
          const activeContract = userProj.contracts.find((c: any) => c.areaId);
          if (activeContract) {
            areaId = activeContract.areaId;
          }
        }

        if (!shiftId && userProj?.contracts && Array.isArray(userProj.contracts)) {
          const activeContract = userProj.contracts.find((c: any) => c.shiftId);
          if (activeContract) {
            shiftId = activeContract.shiftId;
          }
        }

        if (areaId) {
          const area = allAreas.find((a) => String(a.id) === String(areaId));
          if (area) distinctAreas.add(area.name);
        }
        if (shiftId) {
          const shift = allShifts.find((s) => String(s.id) === String(shiftId));
          if (shift) {
            distinctShifts.set(shift.name, {
              name: shift.name,
              startTime: shift.startTime,
              endTime: shift.endTime,
            });
          }
        }
      }
    });

    if (distinctAreas.size === 0 && distinctShifts.size === 0) {
      return !isCard ? <span className={`inline-flex items-center px-2 py-0.5 rounded font-medium bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-gray-700 ${textClass} w-fit whitespace-nowrap`}>Todas las Áreas | Turnos</span> : null;
    }

    return (
      /*
        LOS BADGES NO SE PARTEN, y por eso la columna no se encoge.

        El nombre de un turno es una unidad —«Mañana 6 a 12 - Lun a Dom (06:00 - 12:00)»— y al
        envolverse quedaba en cuatro renglones dentro del recuadro: la fila crecía hasta cinco veces
        su alto y la tabla dejaba de poder recorrerse. El `w-fit` de cada badge, contra un texto ya
        partido, además los dejaba de anchos distintos.

        `whitespace-nowrap` en el badge y `w-max` en el contenedor: el ancho lo pide el contenido y la
        columna se estira. La tabla ya scrollea en horizontal, que es la dirección donde sobra lugar;
        hacia abajo no.
      */
      <div className="flex flex-col gap-1 w-max">
        {Array.from(distinctAreas).map((areaName) => (
          <span key={areaName} className={`inline-flex items-center whitespace-nowrap px-2 py-0.5 rounded font-medium bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-800 ${textClass} w-fit`}>
            <FontAwesomeIcon icon={faLayerGroup} className={`${iconClass}`} />
            {areaName}
          </span>
        ))}
        {Array.from(distinctShifts.values()).map((shift) => {
          // Sólo el nombre (04/12/2026): el horario de un turno lo fija cada proyecto en cada sede
          // (`compartido/horarioTurno.ts`), y el del catálogo acá diría una hora que ese proyecto no usa.
          const scheduleText = "";
          return (
            <span key={shift.name} className={`inline-flex items-center whitespace-nowrap px-2 py-0.5 rounded font-medium bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 border border-purple-100 dark:border-purple-800 ${textClass} w-fit`}>
              <FontAwesomeIcon icon={faClock} className={`${iconClass}`} />
              {shift.name}
              {scheduleText}
            </span>
          );
        })}
      </div>
    );
  };

  const renderAreaShiftBadgesDetail = (report: any) => {
    // Dynamic distinct collection
    const distinctAreas = new Set<string>();
    const distinctShifts = new Map<string, { name: string; startTime?: string; endTime?: string }>();

    if (report.areaName) distinctAreas.add(report.areaName);
    if (report.shiftName) {
      const shift = allShifts.find((s) => String(s.id) === String(report.shiftId) || s.name === report.shiftName);
      distinctShifts.set(report.shiftName, {
        name: report.shiftName,
        startTime: shift?.startTime,
        endTime: shift?.endTime,
      });
    }

    if (report.areaName && !report.shiftName) {
      const project = allProjects.find((p) => String(p.id) === String(report.projectIdRaw));
      if (project && project.areasConfig) {
        const targetArea = allAreas.find((a) => a.name === report.areaName || String(a.id) === String(report.areaId));
        if (targetArea) {
          const areaCfg = project.areasConfig.find((ac: any) => {
            const acAreaId = typeof ac.areaId === "object" ? ac.areaId?._id : ac.areaId;
            return String(acAreaId) === String(targetArea.id);
          });
          if (areaCfg && Array.isArray(areaCfg.shiftIds)) {
            areaCfg.shiftIds.forEach((sid: any) => {
              const idToCheck = typeof sid === "object" ? sid?._id : sid;
              const shift = allShifts.find((s) => String(s.id) === String(idToCheck));
              if (shift) {
                distinctShifts.set(shift.name, {
                  name: shift.name,
                  startTime: shift.startTime,
                  endTime: shift.endTime,
                });
              }
            });
          }
        }
      }
    }

    /*
      De `empleados` —los ids que manda el listado— y no del detalle de asistencia, que la lista ya
      no recibe. Es la misma gente: son los ids, sin repetir, de quienes figuran en el parte.
    */
    (report.empleados || []).forEach((empId: string) => {
      const user = allUsers.find((u) => String(u._id) === String(empId));
      if (user) {
        const userProj = (user as any).metadata?.projects?.find((p: any) => String(p.projectId?._id || p.projectId || "") === String(report.projectIdRaw));
        let areaId = userProj?.areaId || user.areaId;
        let shiftId = userProj?.shiftId || (user as any).shiftId;

        if (!areaId && userProj?.contracts && Array.isArray(userProj.contracts)) {
          const activeContract = userProj.contracts.find((c: any) => c.areaId);
          if (activeContract) {
            areaId = activeContract.areaId;
          }
        }

        if (!shiftId && userProj?.contracts && Array.isArray(userProj.contracts)) {
          const activeContract = userProj.contracts.find((c: any) => c.shiftId);
          if (activeContract) {
            shiftId = activeContract.shiftId;
          }
        }

        if (areaId) {
          const area = allAreas.find((a) => String(a.id) === String(areaId));
          if (area) distinctAreas.add(area.name);
        }
        if (shiftId) {
          const shift = allShifts.find((s) => String(s.id) === String(shiftId));
          if (shift) {
            distinctShifts.set(shift.name, {
              name: shift.name,
              startTime: shift.startTime,
              endTime: shift.endTime,
            });
          }
        }
      }
    });

    if (distinctAreas.size === 0 && distinctShifts.size === 0) {
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-gray-700 whitespace-nowrap">
          Todas las Áreas | Turnos
        </span>
      );
    }

    return (
      <div className="flex flex-wrap gap-2">
        {Array.from(distinctAreas).map((areaName) => (
          <span key={areaName} className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-800">
            <FontAwesomeIcon icon={faLayerGroup} className="text-indigo-400 mr-1.5 text-xs" />
            {areaName}
          </span>
        ))}
        {Array.from(distinctShifts.values()).map((shift) => {
          // Sólo el nombre (04/12/2026): el horario de un turno lo fija cada proyecto en cada sede
          // (`compartido/horarioTurno.ts`), y el del catálogo acá diría una hora que ese proyecto no usa.
          const scheduleText = "";
          return (
            <span key={shift.name} className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 border border-purple-100 dark:border-purple-800">
              <FontAwesomeIcon icon={faClock} className="text-purple-400 mr-1.5 text-xs" />
              {shift.name}
              {scheduleText}
            </span>
          );
        })}
      </div>
    );
  };

  // --- RENDER CARDS VIEW ---
  const renderCardsView = () => {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {pagedReports.map((report) => {
          const isEdited = report.createdAt && report.updatedAt && (new Date(report.updatedAt).getTime() - new Date(report.createdAt).getTime() > 1000);
          const badgesTop = [
            <span key="id" className="inline-flex items-center px-2.5 py-1 rounded text-xs font-medium bg-gray-50 text-gray-600 dark:bg-gray-600/20 dark:text-gray-400">
              {report.reportNumber || "Pendiente"}
            </span>,
          ];

          if (isEdited) {
            badgesTop.push(
              <span key="edited" className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 shadow-sm whitespace-nowrap">
                <FontAwesomeIcon icon={faPen} className="text-[8px]" />
                EDITADO ({(() => {
                  try {
                    const d = new Date(report.updatedAt!);
                    const day = String(d.getDate()).padStart(2, "0");
                    const month = String(d.getMonth() + 1).padStart(2, "0");
                    const year = d.getFullYear();
                    return `${day}/${month}/${year}`;
                  } catch {
                    return "";
                  }
                })()})
              </span>
            );
          }

          return (
            <CardItemGeneric
              key={report.id}
              title={report.submittedBy}
              subtitle={report.formName}
              avatarFallback={getInitials(report.submittedBy)}
              badgesTop={badgesTop}
              footerLeft={
                <div className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
                  <FontAwesomeIcon icon={faCalendar} className="h-3 w-3" />
                  <span>
                    {(() => {
                      try {
                        return report.date ? format(new Date(report.date + "T00:00:00"), "dd MMM yyyy", { locale: es }) : "-";
                      } catch (e) {
                        return "-";
                      }
                    })()}
                  </span>
                </div>
              }
              footerActions={[
                {
                  icon: faTrash,
                  onClick: (e) => {
                    e?.stopPropagation();
                    handleDeleteReport(report.id);
                  },
                  title: "Eliminar",
                  variant: "default",
                },
              ]}
              onClick={() => handleViewDetail(report)}
            >
              <div className="flex flex-wrap gap-1.5 mt-2">
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 border border-blue-100 dark:border-blue-800">
                  <FontAwesomeIcon icon={faBriefcase} className="text-blue-400 text-[10px]" />
                  {report.projectName}
                </span>
                {renderAreaShiftBadges(report, true)}
              </div>
              <div className="text-sm text-gray-600 dark:text-gray-400">
                <span className="font-medium">{report.registros ?? report.attendance.length}</span> registros de asistencia
              </div>
            </CardItemGeneric>
          );
        })}
        {!loading && filteredReports.length === 0 && <div className="col-span-full py-12 text-center text-gray-500">No se encontraron reportes.</div>}
      </div>
    );
  };

  /**
   * El detalle de una novedad, para mostrarlo en un modal sobre la lista.
   *
   * Antes era un `return` temprano que reemplazaba la pantalla entera por otro PageLayout: abrir
   * una novedad hacía desaparecer la tabla, y al volver la lista se remontaba perdiendo el scroll
   * y la página en la que estabas.
   */
  const renderDetalleNovedad = () => {
    if (!selectedReport) return null;
    return (
        <div className="space-y-6 animate-fade-in">
          {/* Header Info Card Removed as per request to save space */}

          {/* ... Tabs ... */}

          {/* Detail Stats Modal */}
          <Modal
            isOpen={showDetailStatsModal}
            onClose={() => setShowDetailStatsModal(false)}
            zIndex={70}
            title={
              <div className="flex items-center gap-3">
                <span>Estadísticas: {selectedReport.projectName}</span>
                <span className="bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 text-xs px-2.5 py-0.5 rounded font-medium border border-blue-200 dark:border-blue-800">
                  {(() => {
                    try {
                      return selectedReport.date ? format(new Date(selectedReport.date + "T00:00:00"), "dd MMM yyyy", { locale: es }) : "-";
                    } catch (e) {
                      return "-";
                    }
                  })()}
                </span>
              </div>
            }
            size="md"
          >
            <div className="flex flex-wrap gap-4 justify-center">
              <div className="rounded-xl shadow-sm p-4 py-2 flex items-center gap-3 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400">
                <FontAwesomeIcon icon={faUser} className="lg:h-5 w-5 opacity-80" />
                <div className="flex gap-2 items-center">
                  <span className="text-sm font-medium opacity-80">Total Personal</span>
                  <span className="lg:text-lg font-bold">{mergedAttendance.length}</span>
                </div>
              </div>

              <div className="rounded-xl shadow-sm p-4 py-2 flex items-center gap-3 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400">
                <FontAwesomeIcon icon={faUserSlash} className="lg:h-5 w-5 opacity-80" />
                <div className="flex gap-2 items-center">
                  <span className="text-sm font-medium opacity-80">Ausentes</span>
                  <span className="lg:text-lg font-bold">{selectedReport.attendance.filter(esAusente).length}</span>
                </div>
              </div>

              <div className="rounded-xl shadow-sm p-4 py-2 flex items-center gap-3 bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400">
                <FontAwesomeIcon icon={faClock} className="lg:h-5 w-5 opacity-80" />
                <div className="flex gap-2 items-center">
                  <span className="text-sm font-medium opacity-80">Hs. Extras</span>
                  <span className="lg:text-lg font-bold">{selectedReport.attendance.reduce((acc, curr) => acc + (curr.overtimeHours || 0), 0)}</span>
                </div>
              </div>
            </div>
          </Modal>

          {(() => {
            const isReportEdited = selectedReport.createdAt && selectedReport.updatedAt && (new Date(selectedReport.updatedAt).getTime() - new Date(selectedReport.createdAt).getTime() > 1000);
            if (!isReportEdited) return null;
            return (
              <div className="mb-4 bg-amber-50 dark:bg-amber-950/30 p-3 rounded-lg border border-amber-100 dark:border-amber-900/50 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5 shadow-sm">
                <FontAwesomeIcon icon={faPen} className="mt-0.5 text-amber-500 flex-shrink-0" />
                <div>
                  <span className="font-bold block mb-0.5">Novedad Editada</span>
                  <span>Última edición: {new Date(selectedReport.updatedAt!).toLocaleString()}</span>
                </div>
              </div>
            );
          })()}

          {/* Area/Turno Badges above Tabs */}
          <div className="mb-4 bg-white dark:bg-gray-800 rounded-lg p-3 shadow-sm border border-gray-100 dark:border-gray-700/50">
            <div className="flex items-start justify-between gap-3 mb-2">
              <h4 className="text-[11px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Área / Turno Informado</h4>
              <button onClick={() => setShowDetailStatsModal(true)} className="shrink-0 p-2 rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors flex items-center gap-2 text-sm" aria-label="Ver estadísticas del reporte" title="Ver estadísticas del reporte">
                <FontAwesomeIcon icon={faChartSimple} className="h-4 w-4" />
              </button>
            </div>
            {renderAreaShiftBadgesDetail(selectedReport)}
          </div>

          {/* Banco de Compensatorios (15/12/2026): lo que generó o descontó este parte; no se ve si no hay nada. */}
          <CompensatoriosDelParte novedadId={selectedReport.id} />

          {/* Tabs Navigation */}
          <div className="flex border-b border-gray-200 dark:border-gray-700 mb-6 bg-white dark:bg-gray-800 rounded-t-lg px-2 pt-2 overflow-x-auto">
            <button onClick={() => setDetailTab("attendance")} className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${detailTab === "attendance" ? "border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400" : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"}`}>
              Asistencia del Personal ({selectedReport.registros ?? mergedAttendance.length})
            </button>
            <button onClick={() => setDetailTab("additional")} className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${detailTab === "additional" ? "border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400" : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"}`}>
              Otros Presentes ({selectedReport.otrosPresentes ?? mergedAttendance.filter(esOtroPresente).length})
            </button>
            <button onClick={() => setDetailTab("absences")} className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${detailTab === "absences" ? "border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400" : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"}`}>
              Ausentes | Reemplazos ({selectedReport.ausentes ?? selectedReport.attendance.filter(esAusente).length})
            </button>
            <button onClick={() => setDetailTab("overtime")} className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${detailTab === "overtime" ? "border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400" : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"}`}>
              Horas Extras ({selectedReport.conHorasExtra ?? selectedReport.attendance.filter(tieneHorasExtras).length})
            </button>
            <button onClick={() => setDetailTab("comments")} className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${detailTab === "comments" ? "border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400" : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"}`}>
              Comentarios ({selectedReport.comments ? 1 : 0})
            </button>
          </div>

          <div className="space-y-6">
            {/*
              QUÉ PASA MIENTRAS EL DETALLE VIAJA.

              Los renglones se piden aparte al abrir el parte. Sin decirlo, el rato de espera se ve
              igual que un parte vacío —y si la consulta falla, se queda así para siempre—.
            */}
            {detalleCargando && (
              <div className="p-8 text-center text-gray-500 bg-white dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-700">Cargando el detalle de la novedad…</div>
            )}
            {!detalleCargando && detalleFallo && (
              <div className="p-8 text-center text-red-600 dark:text-red-400 bg-white dark:bg-gray-800 rounded border border-red-200 dark:border-red-900">
                No se pudo cargar el detalle de esta novedad. Cerrá y volvé a abrirla.
              </div>
            )}

            {!detalleCargando && !detalleFallo && detailTab === "attendance" &&
              (mergedAttendance.length > 0 ? (
                <div className="bg-white dark:bg-gray-800 rounded shadow-sm border border-gray-200 dark:border-gray-700 p-0 overflow-hidden animate-fade-in">
                  <div className="p-4">
                    <AttendanceTable attendance={mergedAttendance} onEditar={puedeEditarFilas ? setFilaEditando : undefined} />
                  </div>
                </div>
              ) : (
                <div className="p-8 text-center text-gray-500 bg-white dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-700">No hay registro de Asistencia del Personal</div>
              ))}

            {!detalleCargando && !detalleFallo && detailTab === "additional" &&
              (() => {
                const additionalRecords = mergedAttendance.filter(esOtroPresente);
                return additionalRecords.length > 0 ? (
                  <div className="bg-white dark:bg-gray-800 rounded shadow-sm border border-gray-200 dark:border-gray-700 p-0 overflow-hidden animate-fade-in">
                    <div className="p-4">
                      <AttendanceTable attendance={additionalRecords} onEditar={puedeEditarFilas ? setFilaEditando : undefined} />
                    </div>
                  </div>
                ) : (
                  <div className="p-8 text-center text-gray-500 bg-white dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-700">No hay registros de Personal Adicional</div>
                );
              })()}

            {!detalleCargando && !detalleFallo && detailTab === "absences" &&
              (() => {
                const absentRecords = selectedReport.attendance.filter(esAusente);

                // Group by available log types
                const dynamicBlocks = logTypes
                  .map((type) => {
                    const typeRecords = absentRecords.filter((r) => r.absenceReason === type.name);
                    if (typeRecords.length === 0) return null;
                    return <AbsenceBlock key={type._id} title={type.name} records={typeRecords} />;
                  })
                  .filter(Boolean);

                const knownNames = logTypes.map((t) => t.name);
                const otherRecords = absentRecords.filter((r) => !r.absenceReason || !knownNames.includes(r.absenceReason));
                if (otherRecords.length > 0) {
                  dynamicBlocks.push(<AbsenceBlock key="others" title="Otros / Sin Clasificar" records={otherRecords} />);
                }

                return dynamicBlocks.length > 0 ? <div className="space-y-4 animate-fade-in">{dynamicBlocks}</div> : <div className="p-8 text-center text-gray-500 bg-white dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-700">No hay registro de Ausentes</div>;
              })()}

            {!detalleCargando && !detalleFallo && detailTab === "overtime" &&
              (() => {
                const overtimeRecords = selectedReport.attendance.filter(tieneHorasExtras);

                return overtimeRecords.length > 0 ? (
                  <div className="bg-white dark:bg-gray-800 rounded shadow-sm border border-gray-200 dark:border-gray-700 p-0 overflow-hidden animate-fade-in">
                    <div className="p-4">
                      <AttendanceTable attendance={overtimeRecords} onEditar={puedeEditarFilas ? setFilaEditando : undefined} />
                    </div>
                  </div>
                ) : (
                  <div className="p-8 text-center text-gray-500 bg-white dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-700">No hay registros de Horas Extras</div>
                );
              })()}

            {!detalleCargando && !detalleFallo && detailTab === "comments" &&
              (selectedReport.comments ? (
                <div className="bg-white dark:bg-gray-800 rounded shadow-sm border border-gray-200 dark:border-gray-700 p-5 animate-fade-in">
                  <div className="p-4 bg-yellow-50 dark:bg-yellow-900/10 rounded border border-yellow-100 dark:border-yellow-900/30 text-sm text-gray-700 dark:text-gray-300 font-mono whitespace-pre-line">{selectedReport.comments}</div>
                </div>
              ) : (
                <div className="p-8 text-center text-gray-500 bg-white dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-700">No hay comentarios</div>
              ))}
          </div>
        </div>
    );
  };

  // --- RENDER LIST VIEW ---
  return (
    <PageLayout
      title="Novedades"
      itemCount={filteredReports.length}
      subtitle="Historial de reportes diarios de asistencia y novedades"
      faIcon={{ icon: faFileText }}
      infoModal={{
        isOpen: openInfo,
        onOpen: () => setOpenInfo(true),
        onClose: () => setOpenInfo(false),
        title: helpEntry.title,
        size: helpEntry.size,
        content: helpEntry.content,
      }}
      shouldShowInfo={hasHelp(HELP_KEY)}
      /*
        En tarjetas los filtros suben al bloque sticky del título: no hay encabezado de tabla que
        haga de ancla, así que al scrollear se perdía de vista con qué proyecto/área/turno estabas
        filtrando. En tabla no hace falta —el `thead` ya queda fijo— y sumar los filtros ahí arriba
        se comería una franja de alto que le sirve más a las filas.
      */
      stickySearchAndFilters={listLayout === "cards"}
      headerActions={
        <div className="flex items-center gap-2">
          <button onClick={() => setShowStatsModal(true)} className="p-2 rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors flex items-center gap-2 text-sm" aria-label="Ver resumen" title="Resumen de Novedades">
            <FontAwesomeIcon icon={faChartSimple} className="h-4 w-4" />
          </button>
          <button onClick={() => setShowCompliance((v) => !v)} className={`p-2 rounded transition-colors flex items-center gap-2 text-sm ${showCompliance ? "bg-blue-700 text-white ring-2 ring-blue-300 dark:ring-blue-500" : "bg-blue-600 text-white hover:bg-blue-700"}`} aria-label="Cumplimiento de supervisores" title="Cumplimiento de supervisores">
            <FontAwesomeIcon icon={faCalendarCheck} className="h-4 w-4" />
          </button>
          {/*
            REPORTES LLEVA TEXTO; los otros dos, solo ícono.

            Es la acción más usada de la pantalla y con tres botones azules idénticos había que
            acertarle por el dibujo. El rótulo lo saca de la fila de íconos anónimos sin necesidad de
            otro color: la jerarquía la da el ancho, no un segundo tono de azul que competiría con los
            botones que ya son primarios.
          */}
          <button onClick={() => setShowReportsModal(true)} className="px-3 py-2 rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors flex items-center gap-2 text-sm font-semibold" aria-label="Reportes" title="Reportes de novedades">
            <FontAwesomeIcon icon={faFileLines} className="h-4 w-4" />
            <span className="hidden sm:block">Reportes</span>
          </button>
        </div>
      }
      searchAndFilters={
        <SearchAndFilters
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          searchPlaceholder="Buscar por proyecto, supervisor o número..."
          selectFilters={[
            {
              label: "Novedades con",
              value: filtroCon,
              onChange: setFiltroCon,
              placeholder: "Todas",
              options: [
                { value: "ausentes", label: "Ausentes" },
                { value: "reemplazos", label: "Reemplazos" },
                { value: "otrosPresentes", label: "Otros presentes" },
                { value: "compensatorios", label: "Compensatorios" },
                { value: "conHorasExtra", label: "Horas extras" },
              ],
            },
          ]}
          antesDeLosFiltros={
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1 w-[230px]">
                <label className="text-[10px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Período de liquidación</label>
                <select
                  value={periodosLiquidacion.find((p) => p.desde === fechaDesde && p.hasta === fechaHasta)?.desde || ""}
                  onChange={(e) => {
                    const p = periodosLiquidacion.find((x) => x.desde === e.target.value);
                    setFechaDesde(p ? p.desde : "");
                    setFechaHasta(p ? p.hasta : "");
                    setReqPage(1);
                  }}
                  className="w-full px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded focus:ring-2 focus:ring-blue-500 dark:bg-gray-700 dark:text-white"
                >
                  <option value="">{fechaDesde || fechaHasta ? "Rango libre (fechas a mano)" : "Todas las fechas"}</option>
                  {periodosLiquidacion.map((p) => (
                    <option key={p.desde} value={p.desde}>{p.etiqueta}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1 w-[150px]">
                <label className="text-[10px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Fecha desde</label>
                <input type="date" value={fechaDesde} max={fechaHasta || undefined} onChange={(e) => { setFechaDesde(e.target.value); setReqPage(1); }} className="w-full px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded focus:ring-2 focus:ring-blue-500 dark:bg-gray-700 dark:text-white" />
              </div>
              <div className="space-y-1 w-[150px]">
                <label className="text-[10px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Fecha hasta</label>
                <input type="date" value={fechaHasta} min={fechaDesde || undefined} onChange={(e) => { setFechaHasta(e.target.value); setReqPage(1); }} className="w-full px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded focus:ring-2 focus:ring-blue-500 dark:bg-gray-700 dark:text-white" />
              </div>
              {(fechaDesde || fechaHasta) && (
                <button type="button" onClick={() => { setFechaDesde(""); setFechaHasta(""); setReqPage(1); }} className="px-3 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700">
                  Limpiar fechas
                </button>
              )}
            </div>
          }
          /*
            VARIOS A LA VEZ, Y EN CASCADA (25/10/2026). Cada filtro abre la ventana de casillas con
            buscador —la misma de «Rol/es Empresa»— y deja lo elegido como badges. Los proyectos elegidos
            definen qué áreas se ofrecen (la unión de sus áreas), y las áreas qué turnos. Al cambiar un
            nivel se sacan de los de abajo los que ya no corresponden, en vez de borrarlos todos: si no,
            quedaba un turno de un área que ya no está y la lista salía vacía sin motivo visible.
          */
          multiSelectFilters={(() => {
            const idDe = (x: any) => String(typeof x === "object" ? x?._id : x);
            const proyectosElegidos = projectFilter.length ? allProjects.filter((p) => projectFilter.includes(p.id)) : [];
            // Áreas que existen en los proyectos elegidos (todas, si no se eligió ninguno).
            const areasPosibles: { value: string; label: string }[] = proyectosElegidos.length
              ? [...new Map(proyectosElegidos.flatMap((p) => (p.areasConfig || []).map((ac: any) => idDe(ac.areaId))).map((id) => [id, { value: id, label: allAreas.find((a) => a.id === id)?.name || "Área " + id.slice(-4) }])).values()]
              : allAreas.map((a) => ({ value: a.id, label: a.name }));
            // Turnos de las áreas elegidas en esos proyectos (todos, si falta alguno de los dos niveles).
            const turnosPosibles: { value: string; label: string }[] =
              proyectosElegidos.length && areaFilter.length
                ? [
                    ...new Map(
                      proyectosElegidos
                        .flatMap((p) => (p.areasConfig || []).filter((ac: any) => areaFilter.includes(idDe(ac.areaId))).flatMap((ac: any) => (ac.shiftIds || []).map(idDe)))
                        .map((id) => [id, { value: id, label: allShifts.find((s) => s.id === id)?.name || "Turno " + id.slice(-4) }]),
                    ).values(),
                  ]
                : allShifts.map((s) => ({ value: s.id, label: s.name }));
            /*
              PODA EN CASCADA: con los proyectos y áreas nuevos, qué áreas y turnos elegidos siguen
              valiendo. Se aplica en cada cambio, así el estado nunca guarda —y nunca manda al server—
              un turno de un área que ya no está elegida (la lista saldría vacía sin motivo visible).
            */
            const podar = (proys: string[], areas: string[], turnos: string[]) => {
              const ps = proys.length ? allProjects.filter((p) => proys.includes(p.id)) : [];
              const areasOk = ps.length ? areas.filter((a) => ps.some((p) => (p.areasConfig || []).some((ac: any) => idDe(ac.areaId) === a))) : areas;
              const turnosOk =
                ps.length && areasOk.length
                  ? turnos.filter((t) => ps.some((p) => (p.areasConfig || []).some((ac: any) => areasOk.includes(idDe(ac.areaId)) && (ac.shiftIds || []).map(idDe).includes(t))))
                  : turnos;
              return { areasOk, turnosOk };
            };
            return [
              {
                label: "Proyectos",
                values: projectFilter,
                onChange: (v: string[]) => {
                  const r = podar(v, areaFilter, shiftFilter);
                  setProjectFilter(v);
                  setAreaFilter(r.areasOk);
                  setShiftFilter(r.turnosOk);
                },
                placeholder: "Todos los proyectos",
                options: soloSeleccionables(allProjects, projectFilter).sort((a, b) => a.name.localeCompare(b.name, "es")).map((p) => ({ value: p.id, label: p.name })),
              },
              {
                label: "Áreas",
                values: areaFilter,
                onChange: (v: string[]) => {
                  const r = podar(projectFilter, v, shiftFilter);
                  setAreaFilter(r.areasOk);
                  setShiftFilter(r.turnosOk);
                },
                placeholder: "Todas las áreas",
                options: areasPosibles,
              },
              {
                label: "Turnos",
                values: shiftFilter,
                onChange: (v: string[]) => setShiftFilter(v),
                placeholder: "Todos los turnos",
                options: turnosPosibles,
              },
            ];
          })()}
          extraActions={
            <div className="hidden min-[1200px]:flex items-center gap-2 shrink-0">
              <button onClick={() => setListLayout("cards")} className={`px-4 py-2 rounded-md transition-all border dark:border-gray-700 ${listLayout === "cards" ? "bg-blue-500 text-white shadow-sm border-blue-500" : "text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"}`} title="Vista de tarjetas" aria-label="Vista de tarjetas">
                <FontAwesomeIcon icon={faGrip} className="h-4 w-4" />
              </button>
              <button onClick={() => setListLayout("table")} className={`px-4 py-2 rounded-md transition-all border dark:border-gray-700 ${listLayout === "table" ? "bg-blue-500 text-white shadow-sm border-blue-500" : "text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"}`} title="Vista de tabla" aria-label="Vista de tabla">
                <FontAwesomeIcon icon={faTable} className="h-4 w-4" />
              </button>
            </div>
          }
        />
      }
    >
      <div className="space-y-6">
        {/* List Content */}
        {loading ? (
          <div className="flex justify-center items-center py-12">
            <LoadingSpinner message="Cargando novedades..." />
          </div>
        ) : listLayout === "cards" ? (
          renderCardsView()
        ) : (
          /*
            El alto acotado es lo que hace posible el encabezado fijo.

            `overflow-x-auto` ya convertía a este div en contenedor de scroll (con un eje en `auto`,
            el otro deja de ser `visible`), así que un `sticky` contra el scroll de la página nunca
            iba a funcionar acá: se pega al contenedor, y un contenedor sin alto no scrollea. Con un
            alto máximo, el que scrollea es el div y el `thead sticky top-0` queda donde tiene que
            quedar — justo debajo del bloque "Novedades", que es sticky a `top-16` en PageLayout.

            Es el mismo patrón que ya usan AttendanceTable y AbsenceBlock más arriba en este archivo.
            Los 260px son el título + los filtros + la paginación de abajo.
          */
          <TablaConEncabezadoFijo todasLasFilas={todosLosPartes} className="rounded border dark:border-slate-800" tabla="w-full dark:bg-slate-800/80 table-auto">
            <thead>
              <tr>
                <th className={`${TH_NOVEDAD} ${FIJA_PROYECTO} z-[15]`}>Proyecto</th>
                <th className={`${TH_NOVEDAD} ${FIJA_AREA} z-[15]`}>Área | Turno</th>
                <th className={TH_NOVEDAD}>F. Novedad</th>
                <th className={TH_NOVEDAD}>Enviado Por</th>
                <th className="bg-gray-50 dark:bg-slate-800 shadow-[inset_0_-1px_0_0_rgb(229_231_235)] dark:shadow-[inset_0_-1px_0_0_rgb(51_65_85)] text-nowrap text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300" title="Total Registros de Asistencia">
                  Registros
                </th>
                <th className="bg-gray-50 dark:bg-slate-800 shadow-[inset_0_-1px_0_0_rgb(229_231_235)] dark:shadow-[inset_0_-1px_0_0_rgb(51_65_85)] text-nowrap text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Ausentes</th>
                <th className="bg-gray-50 dark:bg-slate-800 shadow-[inset_0_-1px_0_0_rgb(229_231_235)] dark:shadow-[inset_0_-1px_0_0_rgb(51_65_85)] text-nowrap text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300" title="Ausencias que cubrió un reemplazante">
                  Reemplazos
                </th>
                <th className="bg-gray-50 dark:bg-slate-800 shadow-[inset_0_-1px_0_0_rgb(229_231_235)] dark:shadow-[inset_0_-1px_0_0_rgb(51_65_85)] text-nowrap text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Otros Presentes</th>
                <th className="bg-gray-50 dark:bg-slate-800 shadow-[inset_0_-1px_0_0_rgb(229_231_235)] dark:shadow-[inset_0_-1px_0_0_rgb(51_65_85)] text-nowrap text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300" title="Personas que se tomaron un compensatorio. Van también en «Ausentes»: un compensatorio es una ausencia.">
                  Compensatorios
                </th>
                <th className="bg-gray-50 dark:bg-slate-800 shadow-[inset_0_-1px_0_0_rgb(229_231_235)] dark:shadow-[inset_0_-1px_0_0_rgb(51_65_85)] text-nowrap text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300" title="Personas con horas extras">
                  Horas Extras
                </th>
                <th className="bg-gray-50 dark:bg-slate-800 shadow-[inset_0_-1px_0_0_rgb(229_231_235)] dark:shadow-[inset_0_-1px_0_0_rgb(51_65_85)] text-nowrap text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300" title="Comentarios del supervisor">
                  Comentarios
                </th>
                <th className={TH_NOVEDAD}>No Registro</th>
                <th className={TH_NOVEDAD}>F. Carga</th>
                {/* «Acciones» fija a la derecha, como en todas las tablas (13/12/2026, pedido del usuario). */}
                <th className={`${TH_NOVEDAD} col-acciones`}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {partesEnTabla.map((report) => (
                <tr key={report.id} className="group border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50 cursor-pointer" onClick={() => handleViewDetail(report)}>
                  {/* Fija a la izquierda, con el código del centro de costo («705») al lado del nombre (13/12/2026). */}
                  <td className={`py-3 px-4 z-[5] ${FIJA_PROYECTO} ${FONDO_CELDA_FIJA}`}>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span title={report.projectName} className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-100 dark:border-blue-800 min-w-0">
                        <FontAwesomeIcon icon={faBriefcase} className="text-blue-400 text-[10px] shrink-0" />
                        <span className="truncate">{report.projectName}</span>
                      </span>
                      {centroPorProyecto.get(String(report.projectIdRaw || "")) && <span className={`${CLASE_BADGE_CENTRO_COSTO} px-2 py-0.5 text-xs shrink-0`}>{centroPorProyecto.get(String(report.projectIdRaw || ""))}</span>}
                    </div>
                  </td>
                  {/* `whitespace-nowrap` en la celda: sin esto la columna se sigue encogiendo hasta
                      el ancho del texto más corto y los badges, que ya no se parten, se desbordan. */}
                  <td className={`py-3 px-4 whitespace-nowrap z-[5] ${FIJA_AREA} ${SOMBRA_FIN_DE_FIJAS} ${FONDO_CELDA_FIJA}`}>
                    <div className="flex flex-wrap gap-1">{renderAreaShiftBadges(report, false)}</div>
                  </td>
                  <td className="py-3 px-4 text-sm text-gray-500 dark:text-gray-400 font-medium">
                    {(() => {
                      try {
                        return report.date ? format(new Date(report.date + "T00:00:00"), "dd MMM yyyy", { locale: es }) : "-";
                      } catch {
                        return "-";
                      }
                    })()}
                  </td>
                  <td className="py-3 px-4 text-sm text-gray-600 dark:text-gray-400">{report.submittedBy}</td>
                  <td className="py-3 px-4 text-sm text-gray-600 dark:text-gray-400 font-medium">{report.registros ?? report.attendance.length}</td>
                  {(() => {
                    // Dos columnas, dos números: cuántos faltaron y a cuántos los cubrió alguien.
                    // La resta —los que quedaron descubiertos— se lee sola, y en el detalle cada
                    // fila dice cuál es cuál.
                    // Los cuenta el server (`ausentes`, `reemplazos`); el `??` cubre un parte ya abierto,
                    // que sí trae su detalle, y cualquier respuesta vieja que todavía no los traiga.
                    const ausentes = report.ausentes ?? report.attendance.filter(esAusente).length;
                    const reemplazos = report.reemplazos ?? report.attendance.filter(esAusente).filter(tieneReemplazo).length;
                    return (
                      <>
                        <td className="py-3 px-4 text-sm text-gray-600 dark:text-gray-400">
                          {ausentes > 0 ? <span className="text-red-600 dark:text-red-400 font-medium">{ausentes}</span> : "0"}
                        </td>
                        <td className="py-3 px-4 text-sm text-gray-600 dark:text-gray-400">
                          {reemplazos > 0 ? <span className="text-blue-600 dark:text-blue-400 font-medium">{reemplazos}</span> : "0"}
                        </td>
                      </>
                    );
                  })()}
                  <td className="py-3 px-4 text-sm text-gray-600 dark:text-gray-400">
                    {(() => {
                      const otrosPresentes = report.otrosPresentes ?? report.attendance.filter(esOtroPresente).length;
                      return otrosPresentes > 0 ? <span className="text-amber-600 dark:text-amber-400 font-medium">{otrosPresentes}</span> : "0";
                    })()}
                  </td>
                  <td className="py-3 px-4 text-sm text-gray-600 dark:text-gray-400">
                    {(() => {
                      // Los cuenta el server; el `??` cubre un parte ya abierto, que sí trae su detalle.
                      const compensatorios = report.compensatorios ?? report.attendance.filter((r) => r.status === "compensatory").length;
                      return compensatorios > 0 ? <span className="text-violet-600 dark:text-violet-400 font-medium">{compensatorios}</span> : "0";
                    })()}
                  </td>
                  <td className="py-3 px-4 text-sm text-gray-600 dark:text-gray-400">
                    {(() => {
                      const overtimeCount = report.conHorasExtra ?? report.attendance.filter(tieneHorasExtras).length;
                      return overtimeCount > 0 ? <span className="text-green-600 dark:text-green-400 font-medium">{overtimeCount}</span> : "0";
                    })()}
                  </td>
                  <td className="py-3 px-4 text-sm text-gray-600 dark:text-gray-400">
                    {(() => {
                      // `comments` es un único texto libre por novedad, no una lista: el contador da 0 o 1,
                      // igual que el tab "Comentarios (n)" del detalle. Si alguna vez pasa a ser varios,
                      // los dos lugares tienen que cambiar juntos.
                      const tieneComentario = (report.comments || "").trim().length > 0;
                      return tieneComentario ? <span className="text-yellow-600 dark:text-yellow-400 font-medium">1</span> : "0";
                    })()}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex flex-col gap-1 items-start">
                      <span className="bg-gray-50 dark:bg-gray-600/20 text-xs text-nowrap text-gray-600 dark:text-gray-400 px-2 rounded">{report.reportNumber || "Pendiente"}</span>
                      {(() => {
                        const isEdited = report.createdAt && report.updatedAt && (new Date(report.updatedAt).getTime() - new Date(report.createdAt).getTime() > 1000);
                        if (!isEdited) return null;
                        return (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[9px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 rounded shadow-sm whitespace-nowrap">
                            <FontAwesomeIcon icon={faPen} className="text-[8px]" />
                            EDITADO ({(() => {
                              try {
                                const d = new Date(report.updatedAt!);
                                const day = String(d.getDate()).padStart(2, "0");
                                const month = String(d.getMonth() + 1).padStart(2, "0");
                                const year = d.getFullYear();
                                return `${day}/${month}/${year}`;
                              } catch {
                                return "";
                              }
                            })()})
                          </span>
                        );
                      })()}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-sm text-gray-500 dark:text-gray-400">
                    {(() => {
                      try {
                        return report.submittedAt ? format(new Date(report.submittedAt), "dd MMM yyyy", { locale: es }) : "-";
                      } catch {
                        return "-";
                      }
                    })()}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="flex items-center justify-end gap-1">
                      {/* El click en toda la fila sigue abriendo el detalle: esto es el gesto explícito
                          para quien lo busca como botón, no un reemplazo. */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleViewDetail(report);
                        }}
                        className="text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 transition-colors px-2 py-1 rounded"
                        title="Ver detalle"
                        aria-label="Ver detalle"
                      >
                        <FontAwesomeIcon icon={faEye} />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteReport(report.id);
                        }}
                        className="text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 transition-colors px-2 py-1 rounded"
                        title="Eliminar"
                        aria-label="Eliminar"
                      >
                        <FontAwesomeIcon icon={faTrash} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </TablaConEncabezadoFijo>
        )}

        {!loading && filteredReports.length === 0 && (
          <div className="text-center py-12">
            <FontAwesomeIcon icon={faFileText} className="h-16 w-16 text-gray-400 mb-4" />
            <p className="text-gray-600 dark:text-gray-400">No hay novedades registradas</p>
          </div>
        )}

        {/* Paginación (misma UX que Contratos) */}
        {reqTotalPages > 1 && (
          <div className="mt-8 flex items-center justify-between bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-100 dark:border-gray-700 shadow-sm">
            <div className="text-sm text-gray-500 dark:text-gray-400">
              <span className="font-semibold text-gray-900 dark:text-gray-100">{pagedReports.length}</span> de <span className="font-semibold text-gray-900 dark:text-gray-100">{filteredReports.length}</span> novedades · pág. {reqPage}/{reqTotalPages}
            </div>
            <div className="flex gap-2">
              <button onClick={() => setReqPage((p) => Math.max(1, p - 1))} disabled={reqPage === 1} className="p-2 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                <FontAwesomeIcon icon={faChevronLeft} />
              </button>
              <div className="flex items-center px-4 text-sm font-medium dark:text-gray-100">
                Página {reqPage} de {reqTotalPages}
              </div>
              <button onClick={() => setReqPage((p) => Math.min(reqTotalPages, p + 1))} disabled={reqPage === reqTotalPages} className="p-2 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                <FontAwesomeIcon icon={faChevronRight} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* El detalle de la novedad: modal sobre la lista, que queda intacta detrás. */}
      <Modal
        isOpen={viewMode === "detail" && !!selectedReport}
        onClose={handleBackToList}
        // Por encima del calendario de Cumplimiento: abierto desde ahí, al cerrarlo se vuelve al calendario (16/12/2026).
        zIndex={60}
        title={selectedReport?.projectName || ""}
        subtitle={`${selectedReport?.reportNumber || "Pendiente"} | ${(() => {
          try {
            return selectedReport?.date ? format(new Date(selectedReport.date + "T00:00:00"), "EEEE d 'de' MMMM, yyyy", { locale: es }).replace(/^\w/, (c) => c.toUpperCase()) : "-";
          } catch {
            return "-";
          }
        })()}`}
        /*
          `full` da alto FIJO (`h-[96svh]`), no un máximo.

          Con `fullscreen` el alto lo definía el contenido, así que el modal cambiaba de tamaño al
          pasar de un tab a otro —Asistencia con 16 filas contra Comentarios vacío— y saltaba en
          pantalla. Con alto fijo el marco no se mueve nunca y lo que scrollea es el cuerpo.
        */
        size="full"
      >
        <div className="p-4 sm:p-6">{renderDetalleNovedad()}</div>
      </Modal>
      <EditarFilaModal fila={filaEditando} parteId={selectedReport?.id || ""} fecha={selectedReport?.date || ""} onCerrar={() => setFilaEditando(null)} onGuardado={() => void recargarDetalle()} />

      {/* `full` = alto fijo (`h-[96svh]`), igual que el detalle: con `fullscreen` el alto lo definía el
          contenido y el modal cambiaba de tamaño al elegir un coordinador o cambiar de mes. El padding
          va acá porque los tamaños fullscreen/full no aplican el del modal, y los chips y los botones
          quedaban pegados a los bordes. */}
      <Modal isOpen={showCompliance} onClose={() => setShowCompliance(false)} title="Cumplimiento de supervisores" subtitle="Qué novedades se esperaban de cada supervisor y cuáles faltan." size="full">
        <div className="p-4 sm:p-6">
        <ComplianceView
          projectFilter={projectFilter.length ? projectFilter.join(",") : "all"}
          areaFilter={areaFilter.length ? areaFilter.join(",") : "all"}
          shiftFilter={shiftFilter.length ? shiftFilter.join(",") : "all"}
          onOpenReport={(reportNumber) => {
            /*
              Se busca por su número contra el server: `reports` es la página que se está viendo, y el
              parte que se toca en el calendario de cumplimiento puede ser de cualquier fecha.
            */
            void activityReportsAPI
              .list({ page: 1, limit: 1, search: reportNumber })
              .then(({ rows }) => {
                const rep = rows[0];
                if (!rep) {
                  void sweetAlert.error("Novedad no encontrada", `No se pudo abrir ${reportNumber}. Puede haber sido eliminada.`);
                  return;
                }
                // MODAL SOBRE MODAL (16/12/2026, pedido del usuario): el calendario queda abierto debajo y,
                // al cerrar la novedad, se vuelve a él con el mismo supervisor y mes, no a la lista.
                handleViewDetail(mapearParte(rep));
              })
              .catch(() => sweetAlert.error("Novedad no encontrada", `No se pudo abrir ${reportNumber}.`));
          }}
        />
        </div>
      </Modal>

      <Modal isOpen={showStatsModal} onClose={() => setShowStatsModal(false)} title="Resumen de Novedades" size="md">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-4 justify-center">
            {[
              { label: "Reportes", value: stats.totalReports, icon: faFileText, color: "bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400" },
              { label: "Ausentes", value: stats.totalAbsences, icon: faUserSlash, color: "bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400" },
              { label: "Hs. Extras", value: stats.totalOvertimeHours, icon: faClock, color: "bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400" },
            ].map((stat, index) => (
              <div key={index} className={`rounded-xl shadow-sm p-4 py-2 flex items-center gap-3 ${stat.color}`}>
                <FontAwesomeIcon icon={stat.icon} className="lg:h-5 w-5 opacity-80" />
                <div className="flex gap-2 items-center">
                  <span className="text-sm font-medium opacity-80">{stat.label}</span>
                  <span className="lg:text-lg font-bold">{stat.value}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Modal>

      <NewsReportsModal isOpen={showReportsModal} onClose={() => { setShowReportsModal(false); setReportsInitialProject(""); }} allUsers={allUsers} allProjects={allProjects} initialProjectFilter={reportsInitialProject} cargando={loading || cargandoUsuarios} />
    </PageLayout>
  );
};
