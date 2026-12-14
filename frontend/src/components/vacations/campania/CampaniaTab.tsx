import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Swal from "sweetalert2";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowLeft, faBell, faCheck, faCircleCheck, faCircleExclamation, faClockRotateLeft, faListUl, faDownload, faEdit, faEye, faFilePdf, faLock, faPaperPlane, faPlus, faRotateLeft, faScaleBalanced, faSpinner, faTrash, faTriangleExclamation, faWandMagicSparkles, faTable, faCalendarDays } from "@fortawesome/free-solid-svg-icons";
import { campaniasVacacionesAPI, errorDeCampania, type Alerta, type Campania, type CambioDeTipos, type EquipoDeLaPersona, type EstadoVisible, type Invitacion, type Tablero, type VistaPreviaDeInvitacion } from "../../../api/campaniasVacaciones";
import { vacationConfigAPI, type TipoContratoVacaciones } from "../../../api/vacationConfig";
import { SelectorTiposContrato } from "./SelectorTiposContrato";
import { SelectorDiasDeInicio } from "./SelectorDiasDeInicio";
import { sweetAlert } from "../../../utils/sweetAlert";
import { fechaCorta, sumarDias } from "@compartido/planVacaciones/fechas";
import { ETIQUETA_ESTADO, PUEDE_PROPONER, TEXTO_MOTIVO_NO_INVITAR, anticipacionDeLaPersona, nombreLibre, nombrePorDefecto, textoLanzadaQueBloquea, contarDiasTramo, errorDeVentanaDeCampania, normalizarConfigCampania, estadoDelTurno, normalizarDiasDeInicio, normalizarTiposContrato, resumenDeInvitables, textoDiasDeInicio } from "@compartido/vacaciones/campania";
import { TablaConEncabezadoFijo } from "../../ui/TablaConEncabezadoFijo";
import { Modal } from "../../ui/Modal";
import { LoadingSpinner } from "../../ui/LoadingSpinner";
import { fuzzyMatch } from "../../../utils/searchHelpers";
import { SearchAndFilters, type FilterOption } from "../../ui/SearchAndFilters";
import { Paginador, POR_PAGINA } from "../../ui/Paginador";
import { BadgeCentroCosto } from "../../ui/BadgeCentroCosto";
import { getImageUrl } from "../../../utils/imageHelpers";
import { formatCuit } from "../../../utils/cuit";
import { BotonOrden, useOrdenTabla, type ValorOrden } from "../../ui/OrdenTabla";
import { CalendarioCampania } from "./CalendarioCampania";
import { vacationsAPI } from "../../../api/vacations";

/**
 * «CAMPAÑA» (Vacaciones, 15/11/2026): la campaña de goce. Lista por temporada y, al abrir una, el tablero
 * de estados por persona con las acciones masivas (invitar, recordar, sugerir y confirmar el tramo único
 * que asigna la empresa, exportar) y, por fila, mover o confirmar la asignación y ver el historial.
 * En borrador se elige a qué tipos de contrato se invita, con la cuenta de a cuántas personas alcanza.
 * La campaña abierta va en la URL (`?campaniaId=`), como el plan por proyecto.
 */

const CLASE_ESTADO: Record<EstadoVisible, string> = {
  pendiente_de_invitar: "bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300",
  invitado: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  acuso_recibo: "bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300",
  propuso_fechas: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  rechazada: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
  aprobado_notificado: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
  vencido_sin_definir: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400",
  asignado_por_empresa_notificado: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400",
  sin_dias_pendientes: "bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400",
  en_curso: "bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300",
  gozado: "bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-300",
  retirada: "bg-gray-100 text-gray-400 line-through dark:bg-gray-800 dark:text-gray-500",
};
const ORDEN_ESTADOS: EstadoVisible[] = ["invitado", "acuso_recibo", "propuso_fechas", "rechazada", "vencido_sin_definir", "aprobado_notificado", "asignado_por_empresa_notificado", "en_curso", "gozado", "sin_dias_pendientes", "retirada"];
const CLASE_CAMPANIA: Record<Campania["estado"], string> = {
  borrador: "bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300",
  lanzada: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  cerrada: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
};
const TEXTO_CAMPANIA: Record<Campania["estado"], string> = { borrador: "Borrador", lanzada: "Lanzada", cerrada: "Cerrada" };
const TEXTO_STATUS_VAC: Record<string, string> = { pending: "En la jerarquía", pre_approved: "Para aprobar (admin)", approved: "Aprobada", delivered: "Entregada", rejected: "Rechazada", cancelled: "Cancelada" };

const fechaHora = (d?: string | null) => (d ? new Date(d).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
const th = "text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300 whitespace-nowrap";
// Las dos columnas fijas, más angostas (29/11/2026): menos aire a los costados.
const thFija = th.replace("px-4", "px-3");
/** El botón de ordenar con la tipografía de estos encabezados (sin mayúsculas). */
const CLASE_ORDEN = "normal-case !tracking-normal !font-semibold";
/*
  LAS DOS COLUMNAS FIJAS (29/11/2026): Colaborador y Días. Para que «Días» quede pegada a la derecha de Colaborador,
  Colaborador lleva un ancho fijo (el nombre largo pasa a dos renglones) y «Días» arranca justo ahí.
*/
const COL_COLABORADOR = "w-[12rem] min-w-[12rem] max-w-[12rem]";
const COL_DIAS = "left-[calc(12rem-1px)] w-[8.5rem] min-w-[8.5rem] max-w-[8.5rem]";
// «Días» SIN bordes (13/12/2026, pedido del usuario: «el cambio de color ya hace lo suyo»; antes, 29/11, llevaba una raya
// a cada lado). Queda sólo la sombra suave que marca dónde termina lo fijo.
const BORDES_DIAS = "shadow-[4px_0_6px_-4px_rgba(0,0,0,0.25)] dark:shadow-[4px_0_6px_-4px_rgba(0,0,0,0.5)]";

const Alertas: React.FC<{ alertas: Alerta[] }> = ({ alertas }) =>
  alertas.length === 0 ? null : (
    <div className="space-y-1">
      {alertas.map((a) => (
        <p key={a.codigo} className={`text-sm flex items-start gap-2 ${a.nivel === "error" ? "text-red-700 dark:text-red-400" : "text-amber-700 dark:text-amber-400"}`}>
          <FontAwesomeIcon icon={a.nivel === "error" ? faCircleExclamation : faTriangleExclamation} className="mt-0.5" />
          {a.mensaje}
        </p>
      ))}
    </div>
  );

/**
 * `onCantidad`: lo que va entre paréntesis en el título de la página (23/11/2026, pedido del usuario). En la lista,
 * cuántas campañas; en el tablero, cuántas personas se están mostrando con los filtros aplicados.
 */
/**
 * `onAcciones`: los botones que van en el header de la página, al lado del título, como el «+» de Proyectos
 * (28/11/2026, pedido del usuario). Hoy, en el tablero, el de editar la campaña.
 */
export const CampaniaTab: React.FC<{ onCantidad?: (n: number | undefined) => void; onAcciones?: (n: React.ReactNode) => void }> = ({ onCantidad, onAcciones }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const campaniaId = new URLSearchParams(location.search).get("campaniaId") || "";
  const abrir = (id: string) => {
    const q = new URLSearchParams(location.search);
    if (id) q.set("campaniaId", id);
    else q.delete("campaniaId");
    navigate({ search: q.toString() ? `?${q.toString()}` : "" });
  };
  return campaniaId ? <TableroCampania id={campaniaId} onVolver={() => abrir("")} onCantidad={onCantidad} onAcciones={onAcciones} /> : <ListaCampanias onAbrir={abrir} onCantidad={onCantidad} />;
};

/* ─────────────────────────── Lista ─────────────────────────── */

const ListaCampanias: React.FC<{ onAbrir: (id: string) => void; onCantidad?: (n: number | undefined) => void }> = ({ onAbrir, onCantidad }) => {
  const [campanias, setCampanias] = useState<Campania[] | null>(null);
  useEffect(() => {
    onCantidad?.(campanias ? campanias.length : undefined);
  }, [campanias, onCantidad]);
  const [creando, setCreando] = useState(false);
  // La campaña a la que se le está cambiando la fecha límite (el lápiz de la fila), o null.
  const [editando, setEditando] = useState<Campania | null>(null);

  const cargar = useCallback(() => {
    campaniasVacacionesAPI
      .listar()
      .then(setCampanias)
      .catch((e) => {
        sweetAlert.error("No se pudieron cargar las campañas", errorDeCampania(e));
        setCampanias((prev) => prev || []);
      });
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);

  /*
    ELIMINAR LA CAMPAÑA (07/12/2026, pedido del usuario): con todas las vacaciones pedidas en ella. Primero se cuenta
    qué se borraría (en seco) y hay que escribir el nombre de la campaña para confirmar: no tiene vuelta atrás desde
    la pantalla (el server deja una copia de respaldo).
  */
  const [eliminando, setEliminando] = useState<string | null>(null);
  const eliminar = async (c: Campania) => {
    // UN BORRADOR (07/12/2026) no tiene invitaciones ni vacaciones: se borra con una confirmación simple.
    if (c.estado === "borrador") {
      const r = await sweetAlert.confirm(`¿Eliminar el borrador «${c.nombre}»?`, "Todavía no se lanzó: no tiene invitaciones ni vacaciones. No se avisa a nadie.", "Eliminar");
      if (!r.isConfirmed) return;
      setEliminando(c._id);
      try {
        await campaniasVacacionesAPI.eliminarCampania(c._id);
        sweetAlert.success("Borrador eliminado", `«${c.nombre}» ya no está.`);
        cargar();
      } catch (e) {
        sweetAlert.error("No se pudo eliminar", errorDeCampania(e));
      } finally {
        setEliminando(null);
      }
      return;
    }
    setEliminando(c._id);
    try {
      const previa = await campaniasVacacionesAPI.eliminarCampania(c._id, true);
      const detalle = Object.entries(previa.porEstado)
        .map(([estado, n]) => `${n} ${({ pending: "pendientes", pre_approved: "preaprobadas", approved: "aprobadas", delivered: "entregadas", rejected: "rechazadas", cancelled: "canceladas" } as Record<string, string>)[estado] || estado}`)
        .join(", ");
      const r = await sweetAlert.prompt(`¿Eliminar «${c.nombre}»?`, {
        text: `Se borran ${previa.vacaciones} solicitud(es) de vacaciones de ${previa.personasConVacaciones} persona(s)${detalle ? ` (${detalle})` : ""} y sus días vuelven al saldo; también las ${previa.invitaciones} invitaciones (acuses, propuestas, historial). No se avisa a nadie. Para confirmar, escribí el nombre de la campaña.`,
        placeholder: c.nombre,
        confirmText: "Eliminar todo",
        mensajeVacio: "Escribí el nombre de la campaña.",
        validar: (v) => (v.trim() === c.nombre.trim() ? null : "No coincide con el nombre de la campaña."),
      });
      if (!r.isConfirmed) return;
      const hecho = await campaniasVacacionesAPI.eliminarCampania(c._id, false, String(r.value || ""));
      sweetAlert.success("Campaña eliminada", `Se borraron ${hecho.vacaciones} solicitud(es) de vacaciones y ${hecho.invitaciones} invitaciones.`);
      cargar();
    } catch (e) {
      sweetAlert.error("No se pudo eliminar", errorDeCampania(e));
    } finally {
      setEliminando(null);
    }
  };

  /*
    NUEVA CAMPAÑA (07/12/2026): siempre un borrador, aunque haya una lanzada (se pueden tener varios). Si hay una lanzada
    o cerrada, se ofrece copiar sus parámetros (ventana, anticipación, días de inicio, tipos, plazos) en vez de los de
    Configuración; nunca las invitaciones ni la fecha límite. Después se le pone nombre (sugerido, sin repetir).
  */
  const nueva = async () => {
    const origen = (campanias || []).find((x) => x.estado === "lanzada") || (campanias || []).find((x) => x.estado === "cerrada") || null;
    let copiarDe: string | null = null;
    if (origen) {
      const r = await Swal.fire({
        icon: "question",
        title: "¿Crear un borrador?",
        text: "Se crea en borrador: no invita a nadie ni avisa nada hasta que se lance (y se lanza una sola por temporada).",
        showDenyButton: true,
        showCancelButton: true,
        confirmButtonText: `Copiar los parámetros de «${origen.nombre}»`,
        denyButtonText: "Usar la configuración",
        cancelButtonText: "Cancelar",
        confirmButtonColor: "#2563eb",
        denyButtonColor: "#6b7280",
        reverseButtons: true,
      });
      if (r.isDismissed) return;
      copiarDe = r.isConfirmed ? origen._id : null;
    } else {
      const r = await sweetAlert.confirm("¿Crear la campaña de la temporada?", "Se crea en borrador con la ventana de la temporada y los plazos de Configuración › Vacaciones › Campaña de goce. Antes de lanzarla vas a ver las alertas de plazo.", "Crear");
      if (!r.isConfirmed) return;
    }
    const anio = copiarDe && origen ? origen.anio : origen?.anio ?? (campanias || [])[0]?.anio;
    const sugerido = anio ? nombreLibre(nombrePorDefecto(anio), anio, campanias || []) : "";
    const n = await sweetAlert.prompt("Nombre del borrador", { valorInicial: sugerido, placeholder: "Vacaciones 2026/27 (prueba)", confirmText: "Crear", mensajeVacio: "Escribí un nombre." });
    if (!n.isConfirmed) return;
    setCreando(true);
    try {
      const { campania } = await campaniasVacacionesAPI.crear(String(n.value || "").trim(), copiarDe);
      onAbrir(campania._id);
    } catch (e) {
      sweetAlert.error("No se pudo crear", errorDeCampania(e));
    } finally {
      setCreando(false);
    }
  };

  if (!campanias) return <LoadingSpinner message="Cargando campañas..." />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl">
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Cada temporada, la empresa invita a cada persona con días disponibles a elegir sus vacaciones dentro de la ventana anual, con una fecha límite. Si no elige, la empresa le asigna un <strong>tramo único</strong>. En los dos casos queda el aviso por escrito y el acuse de recibo. <strong>Nunca se paga en lugar de gozar.</strong>
          </p>
        </div>
        <button type="button" onClick={nueva} disabled={creando} className="btn-primary inline-flex items-center gap-2">
          <FontAwesomeIcon icon={creando ? faSpinner : faPlus} spin={creando} />
          Nueva campaña
        </button>
      </div>
      {campanias.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 p-10 text-center text-sm text-gray-500">Todavía no hay campañas. Activala en Configuración › Vacaciones › Campaña de goce y creá la de esta temporada.</div>
      ) : (
        <TablaConEncabezadoFijo className="rounded border dark:border-slate-800" tabla="w-full dark:bg-slate-800/80 table-auto">
          <thead>
            <tr>
              <th className={th}>Campaña</th>
              <th className={th}>Ventana</th>
              <th className={th}>Estado</th>
              <th className={th}>Fecha límite</th>
              <th className={th}>Otorgadas</th>
              <th className={`${th} col-acciones`}>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {campanias.map((c) => (
              <tr key={c._id} onClick={() => onAbrir(c._id)} className="border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50 cursor-pointer">
                <td className="py-3 px-4 font-medium text-gray-900 dark:text-white">{c.nombre}</td>
                <td className="py-3 px-4 text-sm text-gray-600 dark:text-gray-400 whitespace-nowrap">
                  {fechaCorta(c.ventanaDesde)} al {fechaCorta(c.ventanaHasta)}
                </td>
                <td className="py-3 px-4">
                  <span className={`inline-flex px-2 py-0.5 rounded text-xs font-bold ${CLASE_CAMPANIA[c.estado]}`}>{TEXTO_CAMPANIA[c.estado]}</span>
                </td>
                <td className="py-3 px-4 text-sm text-gray-600 dark:text-gray-400">{c.fechaLimite ? fechaCorta(c.fechaLimite) : "—"}</td>
                <td className="py-3 px-4 text-sm text-gray-600 dark:text-gray-400">{c.invitaciones?.total ? `${c.invitaciones.resueltas} de ${c.invitaciones.total}` : "—"}</td>
                <td className="py-2 px-4 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => onAbrir(c._id)} className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700" title="Ver la campaña">
                      <FontAwesomeIcon icon={faEye} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditando(c)}
                      disabled={c.estado === "cerrada"}
                      className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                      title={c.estado === "cerrada" ? "La campaña está cerrada" : c.estado === "lanzada" ? "Editar: ventana, días en que pueden empezar y fecha límite para elegir" : "Editar: ventana y días en que pueden empezar"}
                    >
                      <FontAwesomeIcon icon={faEdit} />
                    </button>
                    <button type="button" onClick={() => void eliminar(c)} disabled={eliminando === c._id} className="p-1.5 rounded text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 disabled:opacity-40" title="Eliminar la campaña y todas las vacaciones pedidas en ella">
                      <FontAwesomeIcon icon={eliminando === c._id ? faSpinner : faTrash} spin={eliminando === c._id} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </TablaConEncabezadoFijo>
      )}
      {editando && (
        <ModalEditarCampania
          campania={editando}
          onCerrar={() => setEditando(null)}
          onGuardado={() => {
            setEditando(null);
            cargar();
          }}
        />
      )}
    </div>
  );
};

/* ─────────────────────── Editar campaña ─────────────────────── */

/**
 * EDITAR UNA CAMPAÑA (23/11/2026): los días de la semana en que pueden empezar las vacaciones (borrador o lanzada) y,
 * en una lanzada, la fecha límite para elegir: la de la campaña y la de cada persona a la que todavía le corre el
 * plazo, de hoy en adelante y dejando lugar para asignar con el aviso dentro de la ventana. No avisa a nadie.
 */
const ModalEditarCampania: React.FC<{ campania: Campania; onCerrar: () => void; onGuardado: () => void }> = ({ campania: c, onCerrar, onGuardado }) => {
  const lanzada = c.estado === "lanzada";
  const diasAntes = normalizarDiasDeInicio(c.diasDeInicio);
  const [dias, setDias] = useState<number[]>(diasAntes);
  const [fecha, setFecha] = useState(c.fechaLimite || "");
  const [guardando, setGuardando] = useState(false);
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
  // La ventana de la campaña (07/12/2026, pedido del usuario): borrador o lanzada. El server no deja afuera lo ya elegido.
  const [ventanaDesde, setVentanaDesde] = useState(c.ventanaDesde);
  const [ventanaHasta, setVentanaHasta] = useState(c.ventanaHasta);
  const cambiaVentana = ventanaDesde !== c.ventanaDesde || ventanaHasta !== c.ventanaHasta;
  // Con cuántos días de anticipación pide la persona (07/12/2026): la de la campaña o, en una vieja, la de la configuración.
  const [anticipacionAntes, setAnticipacionAntes] = useState<number | null>(typeof c.anticipacionPersonaDias === "number" ? c.anticipacionPersonaDias : null);
  const [anticipacion, setAnticipacion] = useState<string>(typeof c.anticipacionPersonaDias === "number" ? String(c.anticipacionPersonaDias) : "");
  useEffect(() => {
    if (anticipacionAntes !== null) return;
    vacationConfigAPI
      .getConfig()
      .then((config) => {
        const n = anticipacionDeLaPersona(normalizarConfigCampania(config?.campania));
        setAnticipacionAntes(n);
        setAnticipacion(String(n));
      })
      .catch(() => setAnticipacionAntes(0));
  }, []);
  const anticipacionNum = Number(anticipacion);
  const anticipacionValida = anticipacion.trim() !== "" && Number.isInteger(anticipacionNum) && anticipacionNum >= 0 && anticipacionNum <= 180;
  const cambiaAnticipacion = anticipacionAntes !== null && anticipacionValida && anticipacionNum !== anticipacionAntes;
  const primerDiaConAnticipacion = anticipacionValida ? sumarDias(hoy, Math.max(1, anticipacionNum)) : "";
  const errorVentana = cambiaVentana ? errorDeVentanaDeCampania({ desde: ventanaDesde, hasta: ventanaHasta }, hoy) : "";
  const valida = /^\d{4}-\d{2}-\d{2}$/.test(fecha) && fecha >= hoy;
  const desde = valida ? sumarDias(fecha, c.avisoMinimoDias) : "";
  const entra = valida && desde <= ventanaHasta;
  const cambiaDias = normalizarDiasDeInicio(dias).join(",") !== diasAntes.join(",");
  const cambiaFecha = lanzada && fecha !== (c.fechaLimite || "");

  // Los tipos de contrato: los de la configuración global o una selección propia de esta campaña.
  const tiposAntes = normalizarTiposContrato(c.tiposContratoInvitar);
  const [catalogo, setCatalogo] = useState<TipoContratoVacaciones[]>([]);
  const [tiposGlobal, setTiposGlobal] = useState<string[] | null>(null);
  const [modoTipos, setModoTipos] = useState<"global" | "propia" | null>(null);
  const [tiposPropios, setTiposPropios] = useState<string[]>(tiposAntes);
  const [previaTipos, setPreviaTipos] = useState<CambioDeTipos | null>(null);
  const [errorTipos, setErrorTipos] = useState("");
  useEffect(() => {
    Promise.all([vacationConfigAPI.getTiposContrato(), vacationConfigAPI.getConfig()])
      .then(([tipos, config]) => {
        setCatalogo(tipos);
        const global = normalizarTiposContrato(config?.campania?.tiposContratoInvitar);
        setTiposGlobal(global);
        setModoTipos(global.join(",") === tiposAntes.join(",") ? "global" : "propia");
      })
      .catch((e) => setErrorTipos(errorDeCampania(e)));
  }, []);
  const tiposElegidos = modoTipos === "global" ? tiposGlobal || [] : normalizarTiposContrato(tiposPropios);
  const cambiaTipos = modoTipos !== null && tiposElegidos.join(",") !== tiposAntes.join(",");
  const nombreTipo = (id: string) => catalogo.find((t) => t.id === id)?.name || "(tipo sin nombre)";
  const textoTipos = (ids: string[]) => (ids.length ? ids.map(nombreTipo).join(", ") : "todos los habilitados");
  /*
    Lanzada: qué haría el cambio (en seco), cada vez que cambia la selección. SIN CAMBIAR LOS TIPOS TAMBIÉN
    (08/12/2026): con la misma selección dice quiénes cumplen y no están en la campaña (entraron después, o los
    sacó un borrado viejo) y se los puede sumar con «Invitar a los que faltan».
  */
  useEffect(() => {
    setPreviaTipos(null);
    if (!lanzada || modoTipos === null) return;
    let vigente = true;
    const t = setTimeout(() => {
      campaniasVacacionesAPI
        .cambiarTiposContrato(c._id, { tiposContratoInvitar: tiposElegidos, enSeco: true })
        .then((p) => vigente && setPreviaTipos(p))
        .catch((e) => vigente && setErrorTipos(errorDeCampania(e)));
    }, 350);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [tiposElegidos.join(","), lanzada, modoTipos === null]);
  const faltan = !cambiaTipos && previaTipos ? (previaTipos.vuelven || 0) + (previaTipos.invitar || 0) : 0;
  const invitarFaltantes = async () => {
    // Es el mismo recálculo que cambiar los tipos: quien ya no cumple (y todavía no eligió) sale. Se avisa antes.
    if (previaTipos?.retirar) {
      const r = await sweetAlert.confirm(`Además salen ${previaTipos.retirar} persona(s)`, `Ya no cumplen con la selección y todavía no eligieron: se les retira la invitación (sin aviso). Quedan ${previaTipos.quedan} invitadas.`, "Invitar igual");
      if (!r.isConfirmed) return;
    }
    setGuardando(true);
    try {
      const r = await campaniasVacacionesAPI.cambiarTiposContrato(c._id, { tiposContratoInvitar: tiposElegidos });
      sweetAlert.success("Listo", `Vuelven ${r.vuelven ?? 0} e invitadas nuevas ${r.invitar ?? 0}: reciben la invitación en la app.`);
      onGuardado();
    } catch (e) {
      sweetAlert.error("No se pudo invitar", errorDeCampania(e));
    } finally {
      setGuardando(false);
    }
  };

  const guardar = async () => {
    if (cambiaTipos && lanzada && previaTipos?.retirar) {
      const r = await sweetAlert.confirm(
        `¿Sacar a ${previaTipos.retirar} persona(s) de la campaña?`,
        `Con ${textoTipos(tiposElegidos)}, a quien todavía no eligió y queda afuera se le retira la invitación: no elige ni se le asignan fechas en esta campaña, y no recibe ningún aviso. Quedan ${previaTipos.quedan} invitadas. Se puede volver atrás cambiando otra vez los tipos.`,
        "Aplicar",
      );
      if (!r.isConfirmed) return;
    }
    setGuardando(true);
    const hecho: string[] = [];
    try {
      // La ventana primero: la fecha límite se controla contra el fin de la ventana nueva.
      if (cambiaVentana) {
        await campaniasVacacionesAPI.cambiarVentana(c._id, { desde: ventanaDesde, hasta: ventanaHasta });
        hecho.push(`Ventana del ${fechaCorta(ventanaDesde)} al ${fechaCorta(ventanaHasta)}.`);
      }
      if (cambiaAnticipacion) {
        await campaniasVacacionesAPI.cambiarAnticipacion(c._id, anticipacionNum);
        hecho.push(anticipacionNum > 1 ? `Se piden con al menos ${anticipacionNum} días de anticipación.` : "Se pueden pedir desde mañana.");
      }
      if (cambiaTipos) {
        const r = await campaniasVacacionesAPI.cambiarTiposContrato(c._id, { tiposContratoInvitar: tiposElegidos });
        hecho.push(lanzada ? `Tipos: ${textoTipos(tiposElegidos)}; fuera de la campaña ${r.retirar ?? 0}, vuelven ${r.vuelven ?? 0}, invitadas nuevas ${r.invitar ?? 0}.` : `Tipos: ${textoTipos(tiposElegidos)}.`);
      }
      if (cambiaDias) {
        await campaniasVacacionesAPI.cambiarDiasDeInicio(c._id, dias);
        hecho.push(`Las vacaciones empiezan ${textoDiasDeInicio(dias)}.`);
      }
      if (cambiaFecha) {
        const r = await campaniasVacacionesAPI.cambiarFechaLimite(c._id, fecha);
        if (r.aplicado) hecho.push(`Fecha límite al ${fechaCorta(r.nueva)} para ${r.invitaciones} persona(s).`);
      }
      sweetAlert.success("Listo", `${hecho.join(" ") || "No cambió nada."} No se avisó a nadie${lanzada && cambiaTipos ? " (salvo a las invitadas nuevas, que reciben la invitación)" : ""}.`);
      onGuardado();
    } catch (e) {
      sweetAlert.error(hecho.length ? `Se guardó una parte: ${hecho.join(" ")}` : "No se pudo guardar", errorDeCampania(e));
      if (hecho.length) onGuardado();
    } finally {
      setGuardando(false);
    }
  };
  return (
    <Modal
      isOpen
      onClose={onCerrar}
      title="Editar campaña"
      subtitle={`${c.nombre} · ${TEXTO_CAMPANIA[c.estado].toLowerCase()}`}
      size="lg"
      footer={
        <>
          <button type="button" onClick={onCerrar} className="btn-secondary" disabled={guardando}>Cancelar</button>
          <button type="button" onClick={() => void guardar()} className="btn-primary" disabled={guardando || (!cambiaDias && !cambiaFecha && !cambiaTipos && !cambiaVentana && !cambiaAnticipacion) || (cambiaFecha && !entra) || (cambiaTipos && lanzada && !previaTipos) || !!errorVentana}>{guardando ? "Guardando…" : "Guardar"}</button>
        </>
      }
    >
      <div className="space-y-5 text-sm">
        <div className="space-y-2">
          <p className="font-medium text-gray-800 dark:text-gray-200">Tipos de contrato que se invitan</p>
          {errorTipos ? (
            <p className="text-xs text-red-600">{errorTipos}</p>
          ) : modoTipos === null ? (
            <p className="text-xs text-gray-500">Cargando tipos…</p>
          ) : (
            <>
              <label className="flex items-start gap-2 cursor-pointer">
                <input type="radio" checked={modoTipos === "global"} onChange={() => setModoTipos("global")} disabled={guardando} className="mt-1" />
                <span>
                  Los de la configuración global: <strong>{textoTipos(tiposGlobal || [])}</strong>
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input type="radio" checked={modoTipos === "propia"} onChange={() => setModoTipos("propia")} disabled={guardando} className="mt-1" />
                <span>Elegir para esta campaña</span>
              </label>
              {modoTipos === "propia" && (
                <SelectorTiposContrato tipos={catalogo} deshabilitados={catalogo.filter((t) => !t.vacationsEnabled).map((t) => t.id)} seleccion={tiposPropios} onChange={setTiposPropios} personas={Object.fromEntries(catalogo.map((t) => [t.id, t.vigentes]))} queCuenta="personas con un contrato vigente de este tipo" disabled={guardando} />
              )}
              <p className="text-xs text-gray-600 dark:text-gray-400">Se mira el contrato vigente de cada persona en su empresa de cómputo. Quien no tiene contrato vigente en WeProdu no se invita nunca.</p>
              {lanzada && !cambiaTipos && faltan > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-sky-300 bg-sky-50 p-3 text-xs text-sky-900 dark:border-sky-800 dark:bg-sky-900/20 dark:text-sky-200">
                  <span>
                    <strong>{faltan}</strong> persona(s) cumplen con esta selección y no están en la campaña.
                  </span>
                  <button type="button" onClick={invitarFaltantes} disabled={guardando} className="rounded bg-sky-600 px-3 py-1.5 font-semibold text-white hover:bg-sky-700 disabled:opacity-50">
                    Invitar a los que faltan
                  </button>
                </div>
              )}
              {lanzada && cambiaTipos && (
                <div className="rounded border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200 space-y-1">
                  {!previaTipos ? (
                    <p>Calculando qué cambia…</p>
                  ) : (
                    <>
                      <p>
                        Quedan <strong>{previaTipos.quedan}</strong> invitadas. Se retira la invitación a <strong>{previaTipos.retirar}</strong>
                        {previaTipos.retirar ? ` (${Object.entries(previaTipos.retirarPorMotivo || {}).map(([m, n]) => `${n}: ${TEXTO_MOTIVO_NO_INVITAR[m as keyof typeof TEXTO_MOTIVO_NO_INVITAR]}`).join("; ")})` : ""}.
                      </p>
                      {(previaTipos.vuelven || 0) + (previaTipos.invitar || 0) > 0 && <p>Vuelven {previaTipos.vuelven}; se invita a {previaTipos.invitar} nueva(s), que reciben la invitación en la app.</p>}
                      {!!previaTipos.conservan && <p>{previaTipos.conservan} fuera de la selección siguen en la campaña porque ya propusieron, tienen otorgadas o vencieron.</p>}
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
        <div className="space-y-2">
          <p className="font-medium text-gray-800 dark:text-gray-200">Ventana de la campaña <span className="font-normal text-gray-500">(hoy: del {fechaCorta(c.ventanaDesde)} al {fechaCorta(c.ventanaHasta)})</span></p>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs text-gray-600 dark:text-gray-400">
              Desde
              <input type="date" value={ventanaDesde} onChange={(e) => setVentanaDesde(e.target.value)} disabled={guardando} className="input-field mt-1 w-full" />
            </label>
            <label className="text-xs text-gray-600 dark:text-gray-400">
              Hasta
              <input type="date" value={ventanaHasta} min={ventanaDesde} onChange={(e) => setVentanaHasta(e.target.value)} disabled={guardando} className="input-field mt-1 w-full" />
            </label>
          </div>
          <p className="text-xs text-gray-600 dark:text-gray-400">Entre estas fechas se eligen y se asignan las vacaciones de la campaña. {lanzada ? "No se puede dejar afuera nada que ya esté elegido, asignado u otorgado. " : ""}La ventana de goce de cada persona (la de su área o proyecto, si tiene) sigue rigiendo aparte.</p>
          {errorVentana && <p className="text-xs text-red-600">{errorVentana}</p>}
        </div>
        <div className="space-y-2">
          <p className="font-medium text-gray-800 dark:text-gray-200">
            Anticipación para pedir <span className="font-normal text-gray-500">(hoy: {anticipacionAntes === null ? "…" : anticipacionAntes > 1 ? `${anticipacionAntes} días` : "desde mañana"})</span>
          </p>
          <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
            Como mínimo
            <input type="number" min={0} max={180} value={anticipacion} onChange={(e) => setAnticipacion(e.target.value)} disabled={guardando || anticipacionAntes === null} className="input-field w-24" />
            días antes del inicio
          </label>
          <p className="text-xs text-gray-600 dark:text-gray-400">
            Con cuántos días de anticipación tiene que pedir la persona lo que elige. 0 = puede empezar desde mañana (para una campaña que se lanzó tarde).
            {anticipacionValida && <> Con {anticipacionNum > 1 ? `${anticipacionNum} días` : "esto"}, hoy se puede pedir desde el <strong>{fechaCorta(primerDiaConAnticipacion)}</strong>.</>} Vale para lo que se proponga desde ahora: lo ya propuesto no se toca.
          </p>
          {!anticipacionValida && anticipacion !== "" && <p className="text-xs text-red-600">Tiene que ser un número de días entre 0 y 180.</p>}
        </div>
        <div className="space-y-2">
          <p className="font-medium text-gray-800 dark:text-gray-200">Días en que pueden empezar las vacaciones</p>
          <SelectorDiasDeInicio value={dias} onChange={setDias} disabled={guardando} />
          <p className="text-xs text-gray-600 dark:text-gray-400">Vale para lo que se elija y se asigne desde ahora: lo ya propuesto u otorgado no se toca.</p>
        </div>
        {lanzada && (
          <div className="space-y-2">
            <p className="font-medium text-gray-800 dark:text-gray-200">Fecha límite para elegir <span className="font-normal text-gray-500">(hoy: hasta el {c.fechaLimite ? fechaCorta(c.fechaLimite) : "—"})</span></p>
            <input type="date" value={fecha} min={hoy} max={ventanaHasta} onChange={(e) => setFecha(e.target.value)} className="input-field w-full" />
            <p className="text-xs text-gray-600 dark:text-gray-400">Cambia la de la campaña y la de cada persona a la que todavía le corre el plazo (las que ya tienen sus vacaciones otorgadas no se tocan). Queda en el historial de cada una.</p>
            {valida && entra && <p className="text-xs text-gray-600 dark:text-gray-400">A quien no elija, la empresa le asigna desde el {fechaCorta(desde)} (aviso de {c.avisoMinimoDias} días).</p>}
            {valida && !entra && <p className="text-xs text-red-600">Con el aviso de {c.avisoMinimoDias} días, a quien no elija se le asignaría desde el {fechaCorta(desde)}, después del fin de la ventana ({fechaCorta(ventanaHasta)}).</p>}
            {!valida && fecha !== "" && <p className="text-xs text-red-600">Tiene que ser de hoy en adelante.</p>}
          </div>
        )}
        <p className="text-xs font-semibold text-gray-700 dark:text-gray-300">No se avisa a nadie.</p>
      </div>
    </Modal>
  );
};

/* ─────────────────────────── Tablero ─────────────────────────── */

const SIN_CONTRATO = "Sin contratos en WeProdu";
const SIN_DATO = "(sin dato)";

/** Las opciones de los filtros del equipo, con cuántas personas tiene cada una. */
const delEquipoParaFiltros = (inv: Invitacion[], contar: (valores: string[]) => FilterOption[]) => {
  const de = (campo: (e: EquipoDeLaPersona) => string[]) => contar(inv.flatMap((i) => (delEquipo(i, campo).length ? delEquipo(i, campo) : [SIN_DATO])));
  return { areas: de(AREA), turnos: de(TURNO), supervisores: de(SUPERVISOR), coordinadores: de(COORDINADOR) };
};

/** Lo de una columna del equipo (área, turno, supervisor, coordinador), sin repetir y sin vacíos. */
const delEquipo = (i: Invitacion, campo: (e: EquipoDeLaPersona) => string[]): string[] => [...new Set((i.equipo || []).flatMap(campo).filter(Boolean))];
const AREA = (e: EquipoDeLaPersona) => [e.area];
const TURNO = (e: EquipoDeLaPersona) => [e.turno];
const SUPERVISOR = (e: EquipoDeLaPersona) => e.supervisores;
const COORDINADOR = (e: EquipoDeLaPersona) => [e.coordinador];
/** El detalle por proyecto, para el globo al pasar el mouse (con varios proyectos, qué va con qué). */
const detalleDelEquipo = (i: Invitacion): string =>
  (i.equipo || [])
    .map((e) => [e.proyecto, [e.area, e.turno].filter(Boolean).join(" · ") || "sin área", e.supervisores.length ? `Supervisor: ${e.supervisores.join(", ")}` : "", e.coordinador ? `Coordinador: ${e.coordinador}` : ""].filter(Boolean).join(" — "))
    .join("\n");

/*
  SUPERVISOR Y COORDINADOR (29/11/2026, pedido del usuario; área y turno van juntos en `CeldaAreaTurno`): una celda por columna, con lo de todos sus
  proyectos sin repetir; el detalle por proyecto va en el globo. Llega aparte del tablero: mientras tanto, «…».
*/
const CeldaDelEquipo: React.FC<{ i: Invitacion; campo: (e: EquipoDeLaPersona) => string[] }> = ({ i, campo }) => {
  if (i.equipo === undefined) return <span className="text-xs text-gray-400">…</span>;
  const valores = delEquipo(i, campo);
  if (!valores.length) return <span className="text-xs text-gray-400">—</span>;
  return (
    <div className="flex flex-col gap-0.5" title={detalleDelEquipo(i)}>
      {valores.map((v) => (
        <span key={v} className="text-sm text-gray-700 dark:text-gray-300 whitespace-nowrap">
          {v}
        </span>
      ))}
    </div>
  );
};

/*
  ÁREA Y TURNO EN UNA COLUMNA, CON BADGES (29/11/2026, pedido del usuario): como en el equipo del proyecto, el área en
  mayúsculas con su sede en naranja y debajo cada turno con su horario («Mañana (06:00 - 12:00)»). Una persona con
  áreas en varios proyectos lleva el nombre del proyecto arriba de cada una.
*/
const CeldaAreaTurno: React.FC<{ i: Invitacion }> = ({ i }) => {
  if (i.equipo === undefined) return <span className="text-xs text-gray-400">…</span>;
  const grupos = new Map<string, { proyecto: string; area: string; sede: string; faltaSede: boolean; turnos: { turno: string; horario: string }[] }>();
  for (const e of i.equipo) {
    if (!e.area) continue;
    const clave = `${e.proyecto}|${e.area}|${e.sede}`;
    const g = grupos.get(clave) || { proyecto: e.proyecto, area: e.area, sede: e.sede, faltaSede: !!e.faltaSede, turnos: [] };
    if (e.turno && !g.turnos.some((t) => t.turno === e.turno)) g.turnos.push({ turno: e.turno, horario: e.horario });
    grupos.set(clave, g);
  }
  if (!grupos.size) return <span className="text-xs text-gray-400">—</span>;
  const variosProyectos = new Set([...grupos.values()].map((g) => g.proyecto)).size > 1;
  return (
    <div className="flex flex-col gap-2">
      {[...grupos.entries()].map(([clave, g]) => (
        <div key={clave} className="flex flex-col gap-1">
          {variosProyectos && <span className="text-[10px] text-gray-500 dark:text-gray-400 whitespace-nowrap">{g.proyecto}</span>}
          <span className="w-fit px-2 py-1 rounded-lg border border-blue-100 bg-blue-50 dark:border-blue-800 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 text-[10px] font-black uppercase tracking-widest whitespace-nowrap">
            {g.area}
            {g.sede && <span className="normal-case tracking-normal text-orange-500"> · {g.sede}</span>}
            {/* El área tiene varias sedes y no está en ninguna: se ubica desde la Jerarquía del proyecto. */}
            {g.faltaSede && <span className="normal-case tracking-normal text-red-500"> · falta sede</span>}
          </span>
          {g.turnos.map((t) => (
            <span key={t.turno} className="w-fit inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-semibold bg-blue-50/50 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400 border border-blue-100/50 dark:border-blue-900/40 whitespace-nowrap">
              {t.turno}
              {t.horario ? ` (${t.horario})` : ""}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
};

/*
  DE QUÉ SE COMPONEN LOS DÍAS (29/11/2026, pedido del usuario: «ver cómo se componen esos días, a qué empresa
  pertenecen y si la persona tiene días a nivel usuario»): debajo del badge, un renglón por parte —los de ley con el
  nombre de la empresa de cómputo, y al final los Días Extra de la persona— y el total. Lo tomado, lo pendiente y lo disponible van en sus columnas (13/12/2026). Es el
  saldo de HOY (el mismo de Gestión por usuario); el badge es lo que quedó en la invitación.
*/
const ComposicionDeLosDias: React.FC<{ i: Invitacion }> = ({ i }) => {
  const d = i.dias;
  if (!d) return null;
  const renglones: [string, string, string][] = [
    [d.empresa || "Por ley", `${d.ley}`, "text-gray-700 dark:text-gray-300"],
    ...(d.beneficio ? [["Beneficio", `+${d.beneficio}`, "text-gray-700 dark:text-gray-300"] as [string, string, string]] : []),
    ...(d.arrastre ? [["Arrastre", `+${d.arrastre}`, "text-gray-700 dark:text-gray-300"] as [string, string, string]] : []),
    ...(d.extra ? [["Días Extra", `+${d.extra}`, "text-blue-600 dark:text-blue-400"] as [string, string, string]] : []),
  ];
  // Tomados, Pendientes y Disponibles van en sus columnas (13/12/2026, pedido del usuario: «marea que se agreguen en Días»).
  return (
    <div className="mt-1.5 space-y-0.5 text-[11px]">
      {renglones.map(([etiqueta, valor, clase]) => (
        <div key={etiqueta} className="flex items-baseline justify-between gap-2">
          <span className={`truncate ${clase}`} title={etiqueta}>
            {etiqueta}
          </span>
          <span className={`font-semibold tabular-nums ${clase}`}>{valor}</span>
        </div>
      ))}
      <div className="flex items-baseline justify-between gap-2 border-t border-gray-200 dark:border-gray-700 pt-0.5 font-bold text-gray-900 dark:text-white">
        <span>Total</span>
        <span className="tabular-nums">{d.total}</span>
      </div>
      {d.ajusteManual && <p className="text-[10px] text-amber-600 dark:text-amber-400">Con ajuste manual en Gestión por usuario</p>}
    </div>
  );
};

/*
  LOS DÍAS EXTRA DE LA PERSONA EN ESTA CAMPAÑA (13/12/2026, pedido del usuario: «la columna de Días Extra, que iba a ser
  por campaña y no por usuario»). Se guardan por el año de la campaña (`dias_por_campania`, PUT /vacations/dias-campania),
  los mismos que se cargan en Gestión por usuario con ese año. Se edita en la celda: al salir o con Enter.
*/
const DiasExtraDeLaFila: React.FC<{ i: Invitacion; anio: number; editable: boolean; onGuardado: (userId: string, extra: number) => void; compacto?: boolean }> = ({ i, anio, editable, onGuardado, compacto }) => {
  const actual = i.dias?.extra;
  const [valor, setValor] = useState(actual === undefined ? "" : String(actual));
  const [guardando, setGuardando] = useState(false);
  useEffect(() => setValor(actual === undefined ? "" : String(actual)), [actual]);
  if (!i.dias) return <FontAwesomeIcon icon={faSpinner} spin className="h-3 w-3 text-gray-400" title="Cargando los días…" />;
  if (!editable) return <span className={`text-sm font-semibold tabular-nums ${actual ? "text-blue-600 dark:text-blue-400" : "text-gray-400"}`}>{actual ? `+${actual}` : "0"}</span>;
  const guardar = async () => {
    const n = valor.trim() === "" ? 0 : Number(valor);
    if (!Number.isInteger(n) || n < 0) {
      sweetAlert.error("Días Extra", "Tienen que ser un número entero, de cero en adelante.");
      setValor(String(actual ?? 0));
      return;
    }
    if (n === (actual ?? 0)) {
      setValor(String(n));
      return;
    }
    setGuardando(true);
    try {
      await vacationsAPI.guardarDiasDeCampania(anio, [{ userId: String(i.userId), diasExtra: n }]);
      onGuardado(String(i.userId), n);
    } catch (e) {
      sweetAlert.error("No se guardaron los Días Extra", errorDeCampania(e));
      setValor(String(actual ?? 0));
    } finally {
      setGuardando(false);
    }
  };
  if (compacto)
    return (
      <label className="inline-flex flex-col items-center gap-0.5" title={`Días Extra de ${i.nombre} en esta campaña (${anio}): se suman a los de ley`}>
        <input
          type="number"
          min={0}
          step={1}
          value={valor}
          disabled={guardando}
          onChange={(e) => setValor(e.target.value)}
          onBlur={() => void guardar()}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
          aria-label={`Días Extra de ${i.nombre} (Acciones)`}
          className="w-12 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-1 py-0.5 text-xs text-center tabular-nums text-gray-900 dark:text-white disabled:opacity-60"
        />
        <span className="text-[10px] leading-tight text-center whitespace-nowrap text-gray-500 dark:text-gray-400">{guardando ? "Guardando…" : "Días extra"}</span>
      </label>
    );
  return (
    <span className="inline-flex items-center gap-1.5">
      <input
        type="number"
        min={0}
        step={1}
        value={valor}
        disabled={guardando}
        onChange={(e) => setValor(e.target.value)}
        onBlur={() => void guardar()}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
        aria-label={`Días Extra de ${i.nombre}`}
        title={`Días Extra de ${i.nombre} en esta campaña (${anio}): se suman a los de ley`}
        className="w-16 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 py-1 text-sm tabular-nums text-gray-900 dark:text-white disabled:opacity-60"
      />
      {guardando && <FontAwesomeIcon icon={faSpinner} spin className="h-3 w-3 text-gray-400" />}
    </span>
  );
};

/** Una de las columnas Tomados / Pendientes / Disponibles: el número del saldo de hoy (los días llegan aparte). */
const CeldaDeSaldo: React.FC<{ i: Invitacion; campo: "tomados" | "pendientes" | "disponibles" }> = ({ i, campo }) => {
  if (!i.dias) return <FontAwesomeIcon icon={faSpinner} spin className="h-3 w-3 text-gray-400" />;
  const n = i.dias[campo];
  if (campo === "disponibles") return <span className="text-sm font-bold tabular-nums text-gray-900 dark:text-white">{n}</span>;
  if (!n) return <span className="text-sm tabular-nums text-gray-400">0</span>;
  return <span className={`text-sm font-semibold tabular-nums ${campo === "tomados" ? "text-red-600 dark:text-red-400" : "text-amber-600 dark:text-amber-400"}`}>{n}</span>;
};

type ProyectoDeLaFila = { nombre: string; centroCosto: string; cliente: string };
/** Los proyectos de la persona: los que manda el server (con el centro de costo) o, si no los manda, el del contrato. */
const proyectosDeLaFila = (i: Invitacion): ProyectoDeLaFila[] =>
  i.proyectos ?? (i.contrato?.proyecto ? [{ nombre: i.contrato.proyecto, centroCosto: "", cliente: "" }] : []);

/**
 * EL CONTRATO DE LA PERSONA, como en la ficha (23/11/2026, pedido del usuario): el tipo, VIGENTE / NO VIGENTE, alta,
 * baja y la empresa (el proyecto va en su propia columna, con el centro de costo). Es el que rige (el vigente o, si no tiene, el último). Si está vigente pero no es de su
 * empresa de cómputo, se aclara que no cuenta para la campaña (la campaña mira ése).
 */
const ContratoDeLaFila: React.FC<{ i: Invitacion }> = ({ i }) => {
  const k = i.contrato;
  if (!k) return <p className="text-amber-600 dark:text-amber-400 text-xs max-w-[10rem]">{SIN_CONTRATO}</p>;
  return (
    <div className="space-y-1 min-w-[10rem]">
      <p className="text-gray-800 dark:text-gray-200 whitespace-nowrap">{k.nombre}</p>
      <span className={`inline-flex px-1.5 py-0.5 rounded text-[10px] uppercase font-bold ${k.vigente ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"}`}>
        {k.vigente ? "Vigente" : "No vigente"}
      </span>
      {k.alta && <p className="text-[11px] text-gray-500 dark:text-gray-400 whitespace-nowrap">Alta: {fechaCorta(k.alta)}</p>}
      <p className="text-[11px] text-gray-500 dark:text-gray-400 whitespace-nowrap">{k.baja ? `Baja: ${fechaCorta(k.baja)}` : "Sin baja"}</p>
      {k.empresa && <p className="text-[11px] text-gray-400 whitespace-nowrap">{k.empresa}</p>}
      {k.vigente && i.tipoContrato === null && <p className="text-[11px] text-amber-600 dark:text-amber-400 max-w-[12rem]">No es de su empresa de cómputo: no cuenta para la campaña.</p>}
    </div>
  );
};

const TableroCampania: React.FC<{ id: string; onVolver: () => void; onCantidad?: (n: number | undefined) => void; onAcciones?: (n: React.ReactNode) => void }> = ({ id, onVolver, onCantidad, onAcciones }) => {
  const [datos, setDatos] = useState<Tablero | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  /*
    FILTROS (23/11/2026, pedido del usuario: «un botón de filtros con todo para poder ver lo que sirve»): el patrón de
    la app, buscador + «Filtros avanzados», sin chips. Por defecto se ve sólo a quien está EN la campaña (sin las
    «Fuera de la campaña»); el filtro aplicado queda a la vista y se quita con la ✕.
  */
  const [busqueda, setBusqueda] = useState("");
  const [participacion, setParticipacion] = useState("en");
  const [estados, setEstados] = useState<string[]>([]);
  const [tiposFiltro, setTiposFiltro] = useState<string[]>([]);
  const [vigencia, setVigencia] = useState("");
  const [empresasFiltro, setEmpresasFiltro] = useState<string[]>([]);
  const [proyectosFiltro, setProyectosFiltro] = useState<string[]>([]);
  const [clientesFiltro, setClientesFiltro] = useState<string[]>([]);
  const [rolesFiltro, setRolesFiltro] = useState<string[]>([]);
  const [areasFiltro, setAreasFiltro] = useState<string[]>([]);
  const [turnosFiltro, setTurnosFiltro] = useState<string[]>([]);
  const [supervisoresFiltro, setSupervisoresFiltro] = useState<string[]>([]);
  const [coordinadoresFiltro, setCoordinadoresFiltro] = useState<string[]>([]);
  const [acuse, setAcuse] = useState("");
  // Filtros de las excepciones de la persona (13/12/2026, pedido del usuario): con Días Extra y con «Elige libre».
  const [conDiasExtra, setConDiasExtra] = useState("");
  const [eligeLibre, setEligeLibre] = useState("");
  // Tabla o calendario (14/12/2026, pedido del usuario). Los dos con los mismos filtros.
  const [vista, setVista] = useState<"tabla" | "calendario">(() => (localStorage.getItem("campaniaVista") === "calendario" ? "calendario" : "tabla"));
  const cambiarVista = (v: "tabla" | "calendario") => {
    setVista(v);
    localStorage.setItem("campaniaVista", v);
  };
  const [cuenta, setCuenta] = useState("");
  const [conAlertas, setConAlertas] = useState(false);
  const [editando, setEditando] = useState<Invitacion | null>(null);
  const [historial, setHistorial] = useState<Invitacion | null>(null);
  // Cambiar la fecha límite para elegir (sólo lanzada).
  const [cambiandoLimite, setCambiandoLimite] = useState(false);
  // A quién se invita (sólo en borrador): la selección de tipos y la gente con días por tipo, para la vista previa.
  const [tipos, setTipos] = useState<string[]>([]);
  const [catalogo, setCatalogo] = useState<TipoContratoVacaciones[]>([]);
  const [previa, setPrevia] = useState<VistaPreviaDeInvitacion | null>(null);
  const [errorPrevia, setErrorPrevia] = useState("");
  const esBorrador = datos?.campania.estado === "borrador";

  useEffect(() => {
    if (!esBorrador) return;
    let vigente = true;
    setPrevia(null);
    setErrorPrevia("");
    Promise.all([campaniasVacacionesAPI.vistaPrevia(id), vacationConfigAPI.getTiposContrato()])
      .then(([p, contratos]) => {
        if (!vigente) return;
        setPrevia(p);
        setTipos(p.tiposContratoInvitar);
        setCatalogo(contratos);
      })
      .catch((e) => vigente && setErrorPrevia(errorDeCampania(e)));
    return () => {
      vigente = false;
    };
  }, [id, esBorrador]);

  // Cada cambio se guarda en la campaña; si falla, vuelve a lo que estaba guardado.
  const cambiarTipos = async (nueva: string[]) => {
    const antes = tipos;
    setTipos(nueva);
    try {
      await campaniasVacacionesAPI.guardarTiposContrato(id, nueva);
    } catch (e) {
      setTipos(antes);
      sweetAlert.error("No se pudo guardar la selección", errorDeCampania(e));
    }
  };

  /*
    EL TIPO DE CONTRATO LLEGA APARTE (28/11/2026): el tablero viene sin él —era lo que lo hacía tardar más de un
    minuto— y se pide después; mientras tanto `tipoContrato` queda sin definir (no es «no cuenta»).
  */
  const cargar = useCallback(async () => {
    try {
      setDatos(await campaniasVacacionesAPI.tablero(id));
    } catch (e) {
      sweetAlert.error("No se pudo cargar la campaña", errorDeCampania(e));
      return;
    }
    campaniasVacacionesAPI
      .tiposDeContrato(id)
      .then((r) => setDatos((prev) => (prev ? { ...prev, invitaciones: prev.invitaciones.map((i) => ({ ...i, tipoContrato: r.tipos[String(i.userId)] ?? null, dias: r.dias?.[String(i.userId)] })) } : prev)))
      .catch(() => undefined);
    // Área, turno, supervisor y coordinador: también aparte. Si falla, las celdas quedan en «—».
    campaniasVacacionesAPI
      .equipo(id)
      .then((r) => setDatos((prev) => (prev ? { ...prev, invitaciones: prev.invitaciones.map((i) => ({ ...i, equipo: r.equipo[String(i.userId)] ?? [] })) } : prev)))
      .catch(() => setDatos((prev) => (prev ? { ...prev, invitaciones: prev.invitaciones.map((i) => ({ ...i, equipo: i.equipo ?? [] })) } : prev)));
  }, [id]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  /*
    BORRAR EL REGISTRO DE UNA PERSONA (24/11/2026): se va todo —invitación, acuse, propuesta, historial—, no queda
    «retirada» ni nada a la vista. Si tiene solicitudes vivas de la campaña, el servidor se niega y dice cuáles:
    se eliminan desde Vacaciones y, al eliminar la última desde el admin, el registro se borra solo.
  */
  const borrarRegistro = async (i: Invitacion) => {
    const r = await sweetAlert.confirm(`Borrar el registro de ${i.nombre}`, "Se borra todo lo de esta persona en la campaña: la invitación, el acuse de recibo, lo propuesto, el aviso y el historial. Queda fuera de la campaña. Si tiene solicitudes de vacaciones de la campaña, primero hay que eliminarlas.", "Sí, borrar todo");
    if (!r.isConfirmed) return;
    await accion("borrar", async () => {
      const x = await campaniasVacacionesAPI.eliminarInvitacion(id, i._id);
      return `Se borró el registro de ${x.nombre}.`;
    });
  };

  /*
    RESETEAR A UNA PERSONA (14/12/2026, pedido del usuario): vuelve a «Invitado» desde cero y le llega el aviso de que su
    campaña fue reseteada. Primero cuenta en seco (si tiene algo otorgado, el servidor se niega y dice qué).
  */
  const resetearPersona = async (i: Invitacion) => {
    await accion("resetear-persona", async () => {
      const previa = await campaniasVacacionesAPI.resetearInvitacion(id, i._id, true);
      const otorgadas = previa.otorgadas || [];
      const r = await sweetAlert.confirm(
        `Resetear a ${i.nombre}`,
        `${otorgadas.length ? `ATENCIÓN: tiene ${otorgadas.length} vacación(es) ya otorgada(s) (${otorgadas.join("; ")}). Se eliminan también y sus días vuelven al saldo. ` : ""}Vuelve a «Invitado» como recién lanzada: se borra${previa.solicitudesQueSeBorran ? `n sus ${previa.solicitudesQueSeBorran} solicitud(es) de la campaña (los días vuelven al saldo),` : ""} el acuse, lo propuesto, la asignación, el aviso y el historial; «Elige libre» se apaga y los Días extra quedan en 0. Le llega un aviso de que su campaña fue reseteada.`,
        otorgadas.length ? "Sí, eliminar y resetear" : "Sí, resetear",
      );
      if (!r.isConfirmed) return;
      const x = await campaniasVacacionesAPI.resetearInvitacion(id, i._id, false, otorgadas.length > 0);
      return `Se reseteó a ${x.nombre}: le llegó el aviso de que su campaña fue reseteada.`;
    });
  };

  /*
    RESETEAR EL RECIBO (28/11/2026, pedido del usuario): el «Sí» vuelve a «No» y a la persona le llega de nuevo el
    aviso de la invitación. Sólo mientras todavía puede elegir; con una propuesta hecha el servidor se niega.
  */
  const resetearRecibo = async (i: Invitacion) => {
    const r = await sweetAlert.confirm(`Resetear el recibo de ${i.nombre}`, "El recibo vuelve a «No» y le llega de nuevo el aviso de la invitación para que la vuelva a abrir. Queda anotado en el historial.", "Sí, resetear");
    if (!r.isConfirmed) return;
    await accion("resetear-acuse", async () => {
      const x = await campaniasVacacionesAPI.resetearAcuse(id, i._id);
      return `Se reseteó el recibo de ${x.nombre}: le volvió a llegar el aviso.`;
    });
  };

  /*
    ELIGE LIBRE (10/12/2026, pedido del usuario): excepción para una persona. Puede empezar cualquier día (lunes a
    domingo). Los tramos siguen en módulos de la campaña (7, 14, …). Rige para lo que proponga desde ahora.
  */
  const cambiarEleccionLibre = async (i: Invitacion) => {
    const prender = !i.eleccionLibre;
    await accion(`libre-${i._id}`, async () => {
      await campaniasVacacionesAPI.cambiarEleccionLibre(id, i._id, prender);
    });
  };

  /*
    Días Extra guardados desde la columna: se ven al instante (lo de ley no cambia) y la composición se vuelve a pedir,
    porque el saldo puede tener un ajuste manual que manda sobre la suma.
  */
  const diasExtraGuardados = (userId: string, extra: number) => {
    setDatos((prev) =>
      prev
        ? {
            ...prev,
            invitaciones: prev.invitaciones.map((x) => {
              if (String(x.userId) !== userId || !x.dias) return x;
              const delta = x.dias.ajusteManual ? 0 : extra - x.dias.extra;
              return { ...x, dias: { ...x.dias, extra, total: x.dias.total + delta, disponibles: x.dias.disponibles + delta } };
            }),
          }
        : prev,
    );
    campaniasVacacionesAPI
      .tiposDeContrato(id)
      .then((r) => setDatos((prev) => (prev ? { ...prev, invitaciones: prev.invitaciones.map((x) => (r.dias?.[String(x.userId)] ? { ...x, dias: r.dias[String(x.userId)] } : x)) } : prev)))
      .catch(() => undefined);
  };

  const accion = async (clave: string, fn: () => Promise<string | void>) => {
    setOcupado(clave);
    try {
      const mensaje = await fn();
      if (mensaje) sweetAlert.success("Listo", mensaje);
      await cargar();
    } catch (e) {
      sweetAlert.error("No se pudo", errorDeCampania(e));
    } finally {
      setOcupado(null);
    }
  };

  // El estado de cada invitación por id: para saber si las que alguien tiene adelante en su turno ya eligieron.
  const estadoPorId = useMemo(() => new Map((datos?.invitaciones || []).map((i) => [i._id, i.estado])), [datos]);
  const filas = useMemo(
    () =>
      (datos?.invitaciones || []).filter((i) => {
        const k = i.contrato;
        if (participacion === "en" && i.estadoVisible === "retirada") return false;
        if (participacion === "fuera" && i.estadoVisible !== "retirada") return false;
        if (estados.length && !estados.includes(i.estadoVisible)) return false;
        if (tiposFiltro.length && !tiposFiltro.includes(k ? k.nombre : SIN_CONTRATO)) return false;
        if (vigencia && vigencia !== (k ? (k.vigente ? "vigente" : "no_vigente") : "sin")) return false;
        if (empresasFiltro.length && !empresasFiltro.includes(k?.empresa || SIN_DATO)) return false;
        if (proyectosFiltro.length && !(proyectosDeLaFila(i).length ? proyectosDeLaFila(i).map((p) => p.nombre) : [SIN_DATO]).some((p) => proyectosFiltro.includes(p))) return false;
        if (clientesFiltro.length && !(i.clientes?.length ? i.clientes : [SIN_DATO]).some((x) => clientesFiltro.includes(x))) return false;
        if (rolesFiltro.length && !(i.roles?.length ? i.roles : [SIN_DATO]).some((x) => rolesFiltro.includes(x))) return false;
        const enEquipo = (filtro: string[], campo: (e: EquipoDeLaPersona) => string[]) => !filtro.length || (delEquipo(i, campo).length ? delEquipo(i, campo) : [SIN_DATO]).some((x) => filtro.includes(x));
        if (!enEquipo(areasFiltro, AREA) || !enEquipo(turnosFiltro, TURNO) || !enEquipo(supervisoresFiltro, SUPERVISOR) || !enEquipo(coordinadoresFiltro, COORDINADOR)) return false;
        if (acuse && (acuse === "si") !== !!i.acuseInvitacionAt) return false;
        if (cuenta && i.tipoContrato !== undefined && (cuenta === "si") !== !!i.tipoContrato) return false;
        if (conAlertas && i.alertas.length === 0) return false;
        // Los días llegan aparte: mientras no llegaron, el filtro de Días Extra no saca a nadie (como «Cuenta para la campaña»).
        if (conDiasExtra && i.dias && (conDiasExtra === "si") !== i.dias.extra > 0) return false;
        if (eligeLibre && (eligeLibre === "si") !== !!i.eleccionLibre) return false;
        // El buscador también encuentra por CUIT (07/12/2026), con o sin guiones.
        const q = busqueda.trim();
        const qDigitos = q.replace(/\D/g, "");
        if (qDigitos.length >= 3 && qDigitos.length === q.replace(/[\s-]/g, "").length && (i.cuit || "").replace(/\D/g, "").includes(qDigitos)) return true;
        return fuzzyMatch(i.nombre, q);
      }),
    [datos, participacion, estados, tiposFiltro, vigencia, empresasFiltro, proyectosFiltro, clientesFiltro, rolesFiltro, areasFiltro, turnosFiltro, supervisoresFiltro, coordinadoresFiltro, acuse, cuenta, conAlertas, conDiasExtra, eligeLibre, busqueda],
  );
  /*
    ORDENAR DESDE LAS COLUMNAS (13/12/2026, pedido del usuario), como en Gestión por usuario: asc → desc → sin orden.
    Se ordena el resultado de los filtros entero y recién después se pagina.
  */
  const unir = (xs?: string[]) => (xs && xs.length ? xs.join(", ") : null);
  const valoresDeOrden: Record<string, (i: Invitacion) => ValorOrden> = {
    colaborador: (i) => i.nombre,
    dias: (i) => i.asignacion?.dias || i.diasDisponibles,
    tomados: (i) => i.dias?.tomados,
    pendientes: (i) => i.dias?.pendientes,
    disponibles: (i) => i.dias?.disponibles,
    cuit: (i) => i.cuit || null,
    clientes: (i) => unir(i.clientes),
    proyectos: (i) => unir(proyectosDeLaFila(i).map((p) => p.nombre)),
    area: (i) => unir(delEquipo(i, AREA)),
    supervisor: (i) => unir(delEquipo(i, SUPERVISOR)),
    coordinador: (i) => unir(delEquipo(i, COORDINADOR)),
    roles: (i) => unir(i.roles),
    tipo: (i) => i.contrato?.nombre || null,
    estado: (i) => i.etiquetaEstado,
    recibo: (i) => !!i.acuseInvitacionAt,
    acuse: (i) => i.acuseInvitacionAt || null,
    fechas: (i) => i.tramos[0]?.desde || i.asignacion?.desde || null,
    aviso: (i) => i.notificacion?.enviadaAt || null,
    acuseAviso: (i) => i.acuseOtorgamientoAt || null,
  };
  const { ordenados: filasOrdenadas, orden, alternar } = useOrdenTabla(filas, valoresDeOrden);

  /*
    PAGINADO (28/11/2026, pedido del usuario): de a 50 filas. Los filtros y el buscador miran SIEMPRE el total y el
    resultado se vuelve a paginar; cambiar un filtro vuelve a la página 1, recargar después de una acción no.
  */
  const [pagina, setPagina] = useState(1);
  useEffect(() => {
    setPagina(1);
  }, [participacion, estados, tiposFiltro, vigencia, empresasFiltro, proyectosFiltro, clientesFiltro, rolesFiltro, areasFiltro, turnosFiltro, supervisoresFiltro, coordinadoresFiltro, acuse, cuenta, conAlertas, conDiasExtra, eligeLibre, busqueda]);
  const paginas = Math.max(1, Math.ceil(filas.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, paginas);
  const visibles = filasOrdenadas.slice((paginaActual - 1) * POR_PAGINA, paginaActual * POR_PAGINA);
  // El número del título: las que se ven con los filtros aplicados.
  useEffect(() => {
    onCantidad?.(datos ? filas.length : undefined);
  }, [datos, filas, onCantidad]);

  // «Editar campaña» va en el header de la página (como el «+» de Proyectos); al salir del tablero se saca.
  const estadoCampania = datos?.campania.estado;
  useEffect(() => {
    onAcciones?.(
      estadoCampania && estadoCampania !== "cerrada" ? (
        <button type="button" onClick={() => setCambiandoLimite(true)} disabled={!!ocupado} aria-label="Editar campaña" title="Editar campaña: ventana, tipos de contrato, días en que pueden empezar y fecha límite para elegir" className="inline-flex items-center gap-2 px-2 py-2 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">
          <FontAwesomeIcon icon={faEdit} />
        </button>
      ) : null,
    );
  }, [estadoCampania, ocupado, onAcciones]);
  useEffect(() => () => onAcciones?.(null), [onAcciones]);
  // Las opciones de cada filtro salen de lo que hay en la campaña, con cuántas personas tiene cada una.
  const opciones = useMemo(() => {
    const contar = (valores: string[]): FilterOption[] => {
      const m = new Map<string, number>();
      for (const v of valores) m.set(v, (m.get(v) || 0) + 1);
      return [...m.entries()].sort((a, b) => ((a[0] === SIN_CONTRATO || a[0] === SIN_DATO) ? 1 : (b[0] === SIN_CONTRATO || b[0] === SIN_DATO) ? -1 : a[0].localeCompare(b[0], "es"))).map(([v, n]) => ({ value: v, label: `${v} · ${n}` }));
    };
    const inv = datos?.invitaciones || [];
    return {
      estados: ORDEN_ESTADOS.filter((e) => datos?.conteos[e]).map((e) => ({ value: e, label: `${ETIQUETA_ESTADO[e]} · ${datos?.conteos[e]}` })),
      tipos: contar(inv.map((i) => i.contrato?.nombre || SIN_CONTRATO)),
      empresas: contar(inv.map((i) => i.contrato?.empresa || SIN_DATO)),
      proyectos: contar(inv.flatMap((i) => (proyectosDeLaFila(i).length ? proyectosDeLaFila(i).map((p) => p.nombre) : [SIN_DATO]))),
      clientes: contar(inv.flatMap((i) => (i.clientes?.length ? i.clientes : [SIN_DATO]))),
      roles: contar(inv.flatMap((i) => (i.roles?.length ? i.roles : [SIN_DATO]))),
      // Los del equipo, de quienes ya lo tienen (llega aparte del tablero).
      ...delEquipoParaFiltros(inv.filter((i) => i.equipo !== undefined), contar),
    };
  }, [datos]);
  if (!datos) return <LoadingSpinner message="Cargando campaña..." />;
  const { campania: c, conteos } = datos;
  const vencidas = datos.invitaciones.filter((i) => i.estado === "vencido_sin_definir");
  const paraConfirmar = vencidas.filter((i) => i.asignacion?.desde && !i.asignacion?.vacationId);

  // Los tipos que no se invitan nunca no cuentan como tildados, aunque hayan quedado guardados.
  const seleccion = previa ? tipos.filter((t) => !previa.deshabilitados.includes(t)) : tipos;
  const resumen = previa ? resumenDeInvitables(previa, seleccion, previa.deshabilitados) : null;
  const nombreDeTipo = (idTipo: string) => catalogo.find((t) => t.id === idTipo)?.name || previa?.porTipo.find((t) => t.id === idTipo)?.nombre || "(tipo sin nombre)";
  const textoTipos = seleccion.length ? seleccion.map(nombreDeTipo).join(", ") : "todos los habilitados";

  const lanzar = async () => {
    const r = await sweetAlert.confirm(
      "¿Lanzar la campaña?",
      `Se invita a ${resumen ? `${resumen.invitar} persona(s): ` : ""}cada persona activa con días disponibles del período ${c.anio}${seleccion.length ? ` cuyo contrato vigente en su empresa de cómputo sea ${textoTipos}` : ""}, con fecha límite en ${c.plazoParaDefinirDias} días. Les llega el aviso en la app.`,
      "Lanzar",
    );
    if (!r.isConfirmed) return;
    await accion("lanzar", async () => {
      const res = await campaniasVacacionesAPI.lanzar(c._id, previa ? tipos : undefined);
      if (res.alertas.some((a) => a.nivel === "error")) sweetAlert.warningAlert("Lanzada, con alertas de plazo", res.alertas.map((a) => a.mensaje).join("\n\n"));
      return `Se invitó a ${res.invitadas} persona(s).`;
    });
  };
  const confirmarTodas = async (ids?: string[]) => {
    const n = ids?.length ?? paraConfirmar.length;
    const r = await sweetAlert.confirm(`¿Confirmar ${n === 1 ? "la asignación" : `${n} asignaciones`}?`, "Se otorgan las fechas asignadas (tramo único), sale el aviso por escrito (PDF) y le llega a cada persona para que acuse recibo. Verificá que el aviso llegue con la anticipación configurada.", "Confirmar y notificar");
    if (!r.isConfirmed) return;
    await accion("confirmar", async () => {
      const res = await campaniasVacacionesAPI.confirmarAsignaciones(c._id, ids);
      if (res.fallas.length) sweetAlert.warningAlert(`${res.confirmadas} confirmada(s), ${res.fallas.length} con problemas`, res.fallas.map((f) => `${f.nombre}: ${f.error}`).join("\n\n"));
      else return `${res.confirmadas} asignación(es) confirmada(s) y notificada(s).`;
    });
  };
  const exportar = () =>
    accion("csv", async () => {
      const blob = await campaniasVacacionesAPI.reporte(c._id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `campania-vacaciones-${c.anio}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    });

  const boton = (clave: string, icono: any, texto: string, onClick: () => void, opciones: { primario?: boolean; disabled?: boolean; title?: string } = {}) => (
    <button type="button" onClick={onClick} disabled={!!ocupado || opciones.disabled} title={opciones.title} className={`${opciones.primario ? "btn-primary" : "btn-secondary"} inline-flex items-center gap-2 disabled:opacity-50`}>
      <FontAwesomeIcon icon={ocupado === clave ? faSpinner : icono} spin={ocupado === clave} />
      {texto}
    </button>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={onVolver} className="text-gray-500 hover:text-gray-800 dark:hover:text-gray-200" title="Volver a las campañas">
          <FontAwesomeIcon icon={faArrowLeft} />
        </button>
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{c.nombre}</h3>
        <span className={`inline-flex px-2 py-0.5 rounded text-xs font-bold ${CLASE_CAMPANIA[c.estado]}`}>{TEXTO_CAMPANIA[c.estado]}</span>
        {/* Las reglas de la campaña, cada una en su badge (23/11/2026, pedido del usuario). */}
        {(
          [
            ["Ventana", `${fechaCorta(c.ventanaDesde)} al ${fechaCorta(c.ventanaHasta)}`],
            ["Aviso", `${c.avisoMinimoDias} días`],
            ["Tramo mínimo", `${c.minDiasPorTramo} días`],
            ["Empiezan", textoDiasDeInicio(c.diasDeInicio)],
            c.fechaLimite ? ["Elegir hasta", fechaCorta(c.fechaLimite)] : ["Plazo", `${c.plazoParaDefinirDias} días desde el lanzamiento`],
            ["Invita", c.tiposInvitados?.length ? c.tiposInvitados.join(", ") : "todos los tipos habilitados"],
          ] as [string, string][]
        ).map(([etiqueta, valor]) => (
          <span key={etiqueta} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-gray-200 bg-gray-50 text-xs dark:border-gray-700 dark:bg-gray-800">
            <span className="text-gray-500 dark:text-gray-400">{etiqueta}</span>
            <span className="font-semibold text-gray-800 dark:text-gray-100">{valor}</span>
          </span>
        ))}
      </div>

      {/* Con qué tipos de contrato se lanzó: queda escrito en la campaña. */}
      {c.estado !== "borrador" && c.lanzamiento && (
        <p className="text-sm text-gray-600 dark:text-gray-400">
          <span className="font-semibold text-gray-800 dark:text-gray-200">Tipos:</span> {c.lanzamiento.todosLosTipos ? "todos los habilitados" : ""}
          {c.lanzamiento.tipos.length > 0 && (c.lanzamiento.todosLosTipos ? ` (${c.lanzamiento.tipos.map((t) => t.nombre || `Tipo ${t.id}`).join(", ")})` : c.lanzamiento.tipos.map((t) => t.nombre || `Tipo ${t.id}`).join(", "))}
          {!c.lanzamiento.todosLosTipos && c.lanzamiento.tipos.length === 0 && "—"}
          {c.lanzamiento.excluidas.tipoNoIncluido + c.lanzamiento.excluidas.tipoDeshabilitado + c.lanzamiento.excluidas.sinContrato > 0 && (
            <span className="text-xs text-gray-500">
              {" "}
              · con días y sin invitar: {[c.lanzamiento.excluidas.tipoNoIncluido && `${c.lanzamiento.excluidas.tipoNoIncluido} de otro tipo de contrato`, c.lanzamiento.excluidas.tipoDeshabilitado && `${c.lanzamiento.excluidas.tipoDeshabilitado} de un tipo sin vacaciones`, c.lanzamiento.excluidas.sinContrato && `${c.lanzamiento.excluidas.sinContrato} sin contrato vigente en su empresa de cómputo`].filter(Boolean).join(", ")}
            </span>
          )}
        </p>
      )}

      {datos.alertas.length > 0 && (
        <div className="rounded border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 p-3">
          <Alertas alertas={datos.alertas} />
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {c.estado === "borrador" && boton("lanzar", faPaperPlane, resumen ? `Lanzar e invitar a ${resumen.invitar}` : "Lanzar e invitar", lanzar, { primario: true, disabled: !!datos.otraLanzada || (!!resumen && resumen.invitar === 0), title: datos.otraLanzada ? textoLanzadaQueBloquea(c.anio, datos.otraLanzada) : resumen && resumen.invitar === 0 ? "Con esta selección no se invitaría a nadie" : undefined })}
        {/* Una sola lanzada por temporada (07/12/2026): el motivo, a la vista. */}
        {c.estado === "borrador" && datos.otraLanzada && <p className="basis-full text-xs text-amber-700 dark:text-amber-300">{textoLanzadaQueBloquea(c.anio, datos.otraLanzada)}</p>}
        {c.estado === "lanzada" && (
          <>
            {boton("recordar", faBell, "Recordatorio", () => accion("recordar", async () => `Se le recordó a ${(await campaniasVacacionesAPI.recordatorio(c._id)).recordadas} persona(s).`), { title: "A quienes todavía no propusieron fechas" })}
            {boton("sugerir", faWandMagicSparkles, `Sugerir asignaciones${vencidas.length ? ` (${vencidas.length})` : ""}`, () => accion("sugerir", async () => `Se sugirió el tramo único a ${(await campaniasVacacionesAPI.sugerirAsignaciones(c._id)).sugeridas} persona(s).`), { disabled: vencidas.length === 0, title: "Para quienes vencieron sin elegir" })}
            {boton("confirmar", faCheck, `Confirmar asignaciones${paraConfirmar.length ? ` (${paraConfirmar.length})` : ""}`, () => confirmarTodas(), { primario: true, disabled: paraConfirmar.length === 0 })}
          </>
        )}
        {boton("csv", faDownload, "Exportar CSV", exportar, { disabled: datos.invitaciones.length === 0 })}
        {/*
          RESETEAR (14/12/2026, pedido del usuario): vuelve la campaña a como estaba recién lanzada. Primero cuenta (en
          seco) y se confirma escribiendo el nombre, como al eliminarla. La configuración no cambia.
        */}
        {c.estado === "lanzada" &&
          boton("resetear", faRotateLeft, "Resetear campaña", () =>
            accion("resetear", async () => {
              const previa = await campaniasVacacionesAPI.resetearCampania(c._id, true);
              const respetadas = previa.seRespetan
                ? ` No se tocan ${previa.seRespetan} persona(s) con vacaciones aprobadas o entregadas de la campaña: ${previa.respetadas.slice(0, 8).join(", ")}${previa.respetadas.length > 8 ? ` y ${previa.respetadas.length - 8} más` : ""}.`
                : "";
              const r = await sweetAlert.prompt(`¿Resetear «${c.nombre}»?`, {
                text: `${previa.seResetean} persona(s) vuelven a «Invitado» como recién lanzada: se borran sus ${previa.solicitudesQueSeBorran} solicitud(es) de la campaña sin otorgar (los días vuelven al saldo), acuses, propuestas, asignaciones, avisos e historial; «Elige libre» se apaga y los Días extra quedan en 0. A cada una le vuelve a llegar el aviso de la invitación. La configuración de la campaña no cambia.${respetadas} Para confirmar, escribí el nombre de la campaña.`,
                placeholder: c.nombre,
                confirmText: "Resetear",
                mensajeVacio: "Escribí el nombre de la campaña.",
                validar: (v) => (v.trim() === c.nombre.trim() ? null : "No coincide con el nombre de la campaña."),
              });
              if (!r.isConfirmed) return;
              const hecho = await campaniasVacacionesAPI.resetearCampania(c._id, false, String(r.value || ""));
              return `Se resetearon ${hecho.seResetean} persona(s) y se borraron ${hecho.solicitudesQueSeBorran} solicitud(es).${hecho.seRespetan ? ` ${hecho.seRespetan} con vacaciones otorgadas quedaron como estaban.` : ""}`;
            }),
            { title: "Volver la campaña a como estaba recién lanzada (se respeta lo aprobado)" },
          )}
        {c.estado === "lanzada" &&
          boton("cerrar", faLock, "Cerrar campaña", async () => {
            const r = await sweetAlert.confirm("¿Cerrar la campaña?", "Sólo se cierra si todas las personas tienen sus vacaciones otorgadas y notificadas (o no les quedan días).", "Cerrar");
            if (r.isConfirmed) await accion("cerrar", async () => void (await campaniasVacacionesAPI.cerrar(c._id)));
          })}
      </div>

      {/* El buscador y «Filtros avanzados» (sin chips): lo aplicado queda a la vista y se quita con la ✕. */}
      {datos.invitaciones.length > 0 && (
        <div className="space-y-1">
          <SearchAndFilters
            searchTerm={busqueda}
            onSearchChange={setBusqueda}
            searchPlaceholder="Buscar colaborador o CUIT..."
            selectFilters={[
              { label: "Participación", value: participacion, onChange: setParticipacion, placeholder: `Todas (${datos.invitaciones.length})`, options: [{ value: "en", label: `En la campaña (${datos.invitaciones.length - (conteos.retirada || 0)})` }, { value: "fuera", label: `Fuera de la campaña (${conteos.retirada || 0})` }] },
              { label: "Contrato", value: vigencia, onChange: setVigencia, placeholder: "Con o sin contrato", options: [{ value: "vigente", label: "Vigente" }, { value: "no_vigente", label: "No vigente" }, { value: "sin", label: SIN_CONTRATO }] },
              { label: "Cuenta para la campaña", value: cuenta, onChange: setCuenta, placeholder: "Todas", options: [{ value: "si", label: "Con contrato vigente en su empresa de cómputo" }, { value: "no", label: "Sin contrato vigente en su empresa de cómputo" }] },
              { label: "Días Extra", value: conDiasExtra, onChange: setConDiasExtra, placeholder: "Con o sin Días Extra", options: [{ value: "si", label: `Con Días Extra (${datos.invitaciones.filter((i) => (i.dias?.extra || 0) > 0).length})` }, { value: "no", label: `Sin Días Extra (${datos.invitaciones.filter((i) => i.dias && !i.dias.extra).length})` }] },
              { label: "Elige libre (L a D)", value: eligeLibre, onChange: setEligeLibre, placeholder: "Con o sin Elige libre", options: [{ value: "si", label: `Elige libre activo (${datos.invitaciones.filter((i) => i.eleccionLibre).length})` }, { value: "no", label: `Sin Elige libre (${datos.invitaciones.filter((i) => !i.eleccionLibre).length})` }] },
              { label: "Acuse de la invitación", value: acuse, onChange: setAcuse, placeholder: "Con o sin acuse", options: [{ value: "si", label: "Acusó recibo" }, { value: "no", label: "No acusó recibo" }] },
            ]}
            multiSelectFilters={[
              { label: "Estado", values: estados, onChange: setEstados, options: opciones.estados, placeholder: "Todos los estados" },
              { label: "Tipo de contrato", values: tiposFiltro, onChange: setTiposFiltro, options: opciones.tipos, placeholder: "Todos los tipos" },
              { label: "Empresa", values: empresasFiltro, onChange: setEmpresasFiltro, options: opciones.empresas, placeholder: "Todas las empresas" },
              { label: "Cliente", values: clientesFiltro, onChange: setClientesFiltro, options: opciones.clientes, placeholder: "Todos los clientes" },
              { label: "Proyecto", values: proyectosFiltro, onChange: setProyectosFiltro, options: opciones.proyectos, placeholder: "Todos los proyectos" },
              { label: "Rol empresa", values: rolesFiltro, onChange: setRolesFiltro, options: opciones.roles, placeholder: "Todos los roles" },
              { label: "Área", values: areasFiltro, onChange: setAreasFiltro, options: opciones.areas, placeholder: "Todas las áreas" },
              { label: "Turno", values: turnosFiltro, onChange: setTurnosFiltro, options: opciones.turnos, placeholder: "Todos los turnos" },
              { label: "Supervisor", values: supervisoresFiltro, onChange: setSupervisoresFiltro, options: opciones.supervisores, placeholder: "Todos los supervisores" },
              { label: "Coordinador", values: coordinadoresFiltro, onChange: setCoordinadoresFiltro, options: opciones.coordinadores, placeholder: "Todos los coordinadores" },
            ]}
            switchFilters={[{ label: "Sólo con alertas", value: conAlertas, onChange: setConAlertas }]}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-gray-500 dark:text-gray-400">Mostrando {filas.length} de {datos.invitaciones.length}</p>
            {c.estado !== "borrador" && (
              <div className="inline-flex rounded-lg border border-gray-300 dark:border-gray-600 overflow-hidden text-xs font-semibold" role="group" aria-label="Vista">
                {(["tabla", "calendario"] as const).map((v) => (
                  <button key={v} type="button" onClick={() => cambiarVista(v)} aria-pressed={vista === v} className={`inline-flex items-center gap-1.5 px-3 py-1.5 ${vista === v ? "bg-blue-600 text-white" : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"}`}>
                    <FontAwesomeIcon icon={v === "tabla" ? faTable : faCalendarDays} /> {v === "tabla" ? "Tabla" : "Calendario"}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {c.estado === "borrador" ? (
        <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-5 space-y-3">
          <div>
            <p className="text-sm font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-2">
              <FontAwesomeIcon icon={faScaleBalanced} className="text-gray-400" /> A quién se invita
            </p>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              A cada persona activa con días disponibles del período {c.anio} y un contrato vigente en WeProdu (quien no tiene contrato vigente no se invita). Podés limitarlo por tipo de contrato: se mira el <strong>contrato vigente en su empresa de cómputo</strong> (la empleadora de la que sale su antigüedad); si ahí tiene varios, el de alta más reciente.
            </p>
          </div>
          {errorPrevia ? (
            <p className="text-sm text-red-700 dark:text-red-400">No se pudo calcular a quién se invitaría: {errorPrevia}</p>
          ) : !previa || !resumen ? (
            <LoadingSpinner message="Cargando datos..." />
          ) : (
            <>
              <SelectorTiposContrato tipos={catalogo} deshabilitados={previa.deshabilitados} seleccion={seleccion} onChange={cambiarTipos} personas={Object.fromEntries(previa.porTipo.map((t) => [t.id, t.personas]))} queCuenta="personas con días disponibles, por su contrato vigente en la empresa de cómputo" disabled={!!ocupado} />
              <p className={`text-sm ${resumen.invitar > 0 ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400"}`}>
                Con esta selección se invitaría a <strong>{resumen.invitar}</strong> persona{resumen.invitar === 1 ? "" : "s"}.
              </p>
              {resumen.tipoNoIncluido + resumen.tipoDeshabilitado + resumen.sinContrato > 0 && (
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Tienen días y quedan afuera: {[resumen.tipoNoIncluido && `${resumen.tipoNoIncluido} con un tipo de contrato no tildado`, resumen.tipoDeshabilitado && `${resumen.tipoDeshabilitado} con un tipo sin vacaciones (Visibilidad por tipo de Contrato)`, resumen.sinContrato && `${resumen.sinContrato} sin contrato vigente en su empresa de cómputo`].filter(Boolean).join(" · ")}.
                </p>
              )}
              <p className="text-xs text-gray-500 dark:text-gray-400">Revisá antes las alertas de plazo. La cuenta es de este momento: al lanzar se vuelve a hacer con los contratos y los días de ese día.</p>
            </>
          )}
        </div>
      ) : vista === "calendario" ? (
        <CalendarioCampania invitaciones={filas} ventanaDesde={c.ventanaDesde} ventanaHasta={c.ventanaHasta} onCambio={() => void cargar()} />
      ) : (
        <TablaConEncabezadoFijo sinExportar className="rounded border dark:border-slate-800" tabla="w-full dark:bg-slate-800/80 table-auto">
          <thead>
            <tr>
              <th className={`${thFija} sticky -left-px z-[15] bg-white dark:bg-gray-800 ${COL_COLABORADOR}`}><BotonOrden columna="colaborador" orden={orden} onAlternar={alternar} className={CLASE_ORDEN}>Colaborador</BotonOrden></th>
              {/* «Días» después de Colaborador y FIJA con él (29/11/2026, pedido del usuario): la sombra de fin de lo fijo pasa a ella. */}
              <th className={`${thFija} sticky z-[15] bg-white dark:bg-gray-800 ${COL_DIAS} ${BORDES_DIAS}`}><BotonOrden columna="dias" orden={orden} onAlternar={alternar} className={CLASE_ORDEN}>Días</BotonOrden></th>
              {/* El saldo de hoy en columnas, no dentro de Días (13/12/2026, pedido del usuario). */}
              <th className={th}><BotonOrden columna="tomados" orden={orden} onAlternar={alternar} className={CLASE_ORDEN}>Tomados</BotonOrden></th>
              <th className={th}><BotonOrden columna="pendientes" orden={orden} onAlternar={alternar} className={CLASE_ORDEN}>Pendientes</BotonOrden></th>
              <th className={th}><BotonOrden columna="disponibles" orden={orden} onAlternar={alternar} className={CLASE_ORDEN}>Disponibles</BotonOrden></th>
              {/* CUIT entre Días y Cliente/s (07/12/2026, pedido del usuario). */}
              <th className={th}><BotonOrden columna="cuit" orden={orden} onAlternar={alternar} className={CLASE_ORDEN}>CUIT</BotonOrden></th>
              <th className={th}><BotonOrden columna="clientes" orden={orden} onAlternar={alternar} className={CLASE_ORDEN}>Cliente/s</BotonOrden></th>
              <th className={th}><BotonOrden columna="proyectos" orden={orden} onAlternar={alternar} className={CLASE_ORDEN}>Proyecto/s</BotonOrden></th>
              <th className={th}><BotonOrden columna="area" orden={orden} onAlternar={alternar} className={CLASE_ORDEN}>Área / Turno</BotonOrden></th>
              <th className={th}><BotonOrden columna="supervisor" orden={orden} onAlternar={alternar} className={CLASE_ORDEN}>Supervisor</BotonOrden></th>
              <th className={th}><BotonOrden columna="coordinador" orden={orden} onAlternar={alternar} className={CLASE_ORDEN}>Coordinador</BotonOrden></th>
              <th className={th}><BotonOrden columna="roles" orden={orden} onAlternar={alternar} className={CLASE_ORDEN}>Rol/es empresa</BotonOrden></th>
              <th className={th}><BotonOrden columna="tipo" orden={orden} onAlternar={alternar} className={CLASE_ORDEN}>Tipo de contrato</BotonOrden></th>
              <th className={th}><BotonOrden columna="estado" orden={orden} onAlternar={alternar} className={CLASE_ORDEN}>Estado</BotonOrden></th>
              <th className={th}><BotonOrden columna="recibo" orden={orden} onAlternar={alternar} className={CLASE_ORDEN}>Recibo</BotonOrden></th>
              <th className={th}><BotonOrden columna="acuse" orden={orden} onAlternar={alternar} className={CLASE_ORDEN}>Acuse invitación</BotonOrden></th>
              <th className={th}><BotonOrden columna="fechas" orden={orden} onAlternar={alternar} className={CLASE_ORDEN}>Fechas</BotonOrden></th>
              <th className={th}><BotonOrden columna="aviso" orden={orden} onAlternar={alternar} className={CLASE_ORDEN}>Aviso escrito</BotonOrden></th>
              <th className={th}><BotonOrden columna="acuseAviso" orden={orden} onAlternar={alternar} className={CLASE_ORDEN}>Acuse aviso</BotonOrden></th>
              <th className={`col-acciones ${th}`}>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {filas.length === 0 && (
              <tr>
                <td colSpan={20} className="py-8 px-4 text-center text-sm text-gray-500 dark:text-gray-400">
                  Nadie coincide con {busqueda.trim() ? `«${busqueda.trim()}»` : "los filtros"}.
                </td>
              </tr>
            )}
            {visibles.map((i) => (
              <tr key={i._id} className="group border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50 align-top">
                <td className={`py-3 px-3 sticky -left-px z-[5] bg-white dark:bg-[#1b2637] group-hover:bg-gray-50 dark:group-hover:bg-[#293344] ${COL_COLABORADOR}`}>
                  <p className="font-medium text-gray-900 dark:text-white text-sm">{i.nombre}</p>
                </td>
                <td className={`py-3 px-3 sticky z-[5] bg-white dark:bg-[#1b2637] group-hover:bg-gray-50 dark:group-hover:bg-[#293344] ${COL_DIAS} ${BORDES_DIAS}`}>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 whitespace-nowrap">{i.asignacion?.dias || i.diasDisponibles} d</span>
                  <ComposicionDeLosDias i={i} />
                </td>
                <td className="py-3 px-4">
                  <CeldaDeSaldo i={i} campo="tomados" />
                </td>
                <td className="py-3 px-4">
                  <CeldaDeSaldo i={i} campo="pendientes" />
                </td>
                <td className="py-3 px-4">
                  <CeldaDeSaldo i={i} campo="disponibles" />
                </td>
                <td className="py-3 px-4">
                  {i.cuit ? <span className="font-mono text-sm text-gray-700 dark:text-gray-300 whitespace-nowrap">{formatCuit(i.cuit)}</span> : <span className="text-xs text-gray-400">—</span>}
                </td>
                {/* Cliente/s y Proyecto/s (con el centro de costo adelante), como en la lista de Usuarios. */}
                <td className="py-3 px-4">
                  {i.clientes?.length ? (
                    <div className="flex flex-col gap-1">
                      {i.clientes.map((x) => (
                        <span key={x} className="inline-flex w-fit items-center px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800 uppercase whitespace-nowrap">{x}</span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs text-gray-400">—</span>
                  )}
                </td>
                <td className="py-3 px-4">
                  {proyectosDeLaFila(i).length ? (
                    <div className="flex flex-col gap-1">
                      {proyectosDeLaFila(i).map((p) => (
                        // Como la columna Proyecto de Contratos (24/11/2026, pedido del usuario): el centro de costo en el badge violeta, adelante del nombre.
                        <span key={p.nombre} className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-700 dark:text-gray-300 whitespace-nowrap">
                          <BadgeCentroCosto codigo={p.centroCosto} />
                          {p.nombre}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs text-gray-400 italic">Sin proyecto</span>
                  )}
                </td>
                <td className="py-3 px-4">
                  <CeldaAreaTurno i={i} />
                </td>
                <td className="py-3 px-4">
                  <CeldaDelEquipo i={i} campo={SUPERVISOR} />
                </td>
                <td className="py-3 px-4">
                  <CeldaDelEquipo i={i} campo={COORDINADOR} />
                </td>
                {/* Los roles empresa de la ficha, con el badge de la ficha de Usuarios (24/11/2026). */}
                <td className="py-3 px-4">
                  {i.roles?.length ? (
                    <div className="flex flex-col gap-1">
                      {i.roles.map((r) => (
                        <span key={r} className="inline-flex w-fit items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300 border border-purple-200 dark:border-purple-800 uppercase tracking-tight whitespace-nowrap">{r}</span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs text-gray-400">—</span>
                  )}
                </td>
                <td className="py-3 px-4 text-sm">
                  <ContratoDeLaFila i={i} />
                </td>
                <td className="py-3 px-4">
                  <span className={`inline-flex px-2 py-0.5 rounded text-[11px] font-bold whitespace-nowrap ${CLASE_ESTADO[i.estadoVisible]}`}>{i.etiquetaEstado}</span>
                  {i.rechazo?.motivo && <p className="mt-1 text-[11px] text-red-600 dark:text-red-400 max-w-[14rem]">{i.rechazo.motivo}</p>}
                  <p className="mt-1 text-[11px] text-gray-400 whitespace-nowrap">Límite {fechaCorta(i.fechaLimite)}</p>
                  {i.turnos?.length && PUEDE_PROPONER.includes(i.estado)
                    ? (() => {
                        const t = estadoDelTurno(i.turnos, datos.hoy, (otra) => !PUEDE_PROPONER.includes(estadoPorId.get(otra) as any));
                        return (
                          <p className={`mt-1 text-[11px] whitespace-nowrap ${t.abierto ? "text-violet-600 dark:text-violet-300" : "text-amber-600 dark:text-amber-400"}`} title={`Eligen por antigüedad (${t.regla}). Su turno abre el ${fechaCorta(t.desde || "")}, o antes si ya eligieron las que tiene adelante.`}>
                            Turno {t.orden} de {t.de} · {t.abierto ? "ya puede elegir" : `desde el ${fechaCorta(t.desde || "")}`}
                          </p>
                        );
                      })()
                    : null}
                  {i.alertas
                    .filter((a) => a.codigo !== "sin_acuse")
                    .map((a) => (
                      <p key={a.codigo} className={`mt-1 text-[11px] flex items-start gap-1 max-w-[14rem] ${a.nivel === "error" ? "text-red-600 dark:text-red-400" : "text-amber-600 dark:text-amber-400"}`}>
                        <FontAwesomeIcon icon={a.nivel === "error" ? faCircleExclamation : faTriangleExclamation} className="mt-0.5" />
                        {a.mensaje}
                      </p>
                    ))}
                </td>
                <td className="py-3 px-4">
                  {i.acuseInvitacionAt ? (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                      <span title={`Acusó recibo de la invitación el ${fechaHora(i.acuseInvitacionAt)}`} className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400">
                        <FontAwesomeIcon icon={faCircleCheck} className="h-3 w-3" /> Sí
                      </span>
                      {/* Resetear el recibo: sólo mientras todavía puede elegir (ver `resetearRecibo`). */}
                      {c.estado === "lanzada" && ["invitado", "acuso_recibo", "rechazada"].includes(i.estado) && (
                        <button type="button" onClick={() => resetearRecibo(i)} disabled={!!ocupado} aria-label={`Resetear el recibo de ${i.nombre}`} title="Resetear el recibo: vuelve a «No» y le llega de nuevo el aviso de la invitación" className="h-6 w-6 inline-flex items-center justify-center rounded text-gray-500 hover:bg-amber-100 hover:text-amber-700 dark:text-gray-400 dark:hover:bg-amber-900/30 dark:hover:text-amber-300 disabled:opacity-50">
                          <FontAwesomeIcon icon={faRotateLeft} className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  ) : (
                    <span title="No acusó recibo de la invitación" className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                      <FontAwesomeIcon icon={faTriangleExclamation} className="h-3 w-3" /> No
                    </span>
                  )}
                </td>
                <td className="py-3 px-4 text-xs text-gray-600 dark:text-gray-400 whitespace-nowrap">{i.acuseInvitacionAt ? fechaHora(i.acuseInvitacionAt) : <span className="text-gray-400">—</span>}</td>
                <td className="py-3 px-4 text-xs text-gray-700 dark:text-gray-300">
                  {i.tramos.length > 0 &&
                    i.tramos.map((t, k) => (
                      <p key={k} className="whitespace-nowrap">
                        {fechaCorta(t.desde)} al {fechaCorta(t.hasta)} ({t.dias} d){t.vacacion ? <span className="text-gray-400"> · {TEXTO_STATUS_VAC[t.vacacion.status] || t.vacacion.status}</span> : null}
                      </p>
                    ))}
                  {i.asignacion && (
                    <div className="mt-0.5">
                      {i.asignacion.desde ? (
                        <p className="whitespace-nowrap">
                          <span className="text-orange-600 dark:text-orange-400 font-semibold">{i.asignacion.vacationId ? "Asignado" : "Sugerido"}:</span> {fechaCorta(i.asignacion.desde)} al {fechaCorta(i.asignacion.hasta)} ({i.asignacion.dias} d)
                        </p>
                      ) : null}
                      {i.asignacion.problema && <p className="text-red-600 dark:text-red-400 max-w-[16rem]">{i.asignacion.problema}</p>}
                    </div>
                  )}
                  {i.tramos.length === 0 && !i.asignacion && <span className="text-gray-400">—</span>}
                </td>
                <td className="py-3 px-4 text-xs text-gray-600 dark:text-gray-400">
                  {i.notificacion ? (
                    <div className="space-y-1">
                      <p className="whitespace-nowrap">{fechaHora(i.notificacion.enviadaAt)}</p>
                      {i.notificacion.pdfUrls.map((u, k) => (
                        <a key={k} href={getImageUrl(u)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-violet-600 hover:underline mr-2">
                          <FontAwesomeIcon icon={faFilePdf} /> PDF{i.notificacion!.pdfUrls.length > 1 ? ` ${k + 1}` : ""}
                        </a>
                      ))}
                    </div>
                  ) : (
                    <span className="text-gray-400">—</span>
                  )}
                </td>
                <td className="py-3 px-4 text-xs text-gray-600 dark:text-gray-400 whitespace-nowrap">{i.acuseOtorgamientoAt ? <span className="inline-flex items-center gap-1 text-green-700 dark:text-green-400"><FontAwesomeIcon icon={faCircleCheck} /> {fechaHora(i.acuseOtorgamientoAt)}</span> : <span className="text-gray-400">—</span>}</td>
                <td className="py-3 px-4">
                  <div className="flex items-center justify-center gap-2">
                    {/* Los Días Extra de esta campaña, en Acciones (fija) y no en una columna aparte (13/12/2026, pedido del usuario). */}
                    {i.dias && <DiasExtraDeLaFila i={i} anio={c.anio} editable={c.estado !== "cerrada"} onGuardado={diasExtraGuardados} compacto />}
                    {/* «Elige libre (L a D)» en Acciones, que queda fija a la derecha (13/12/2026, pedido del usuario). */}
                    {c.estado !== "cerrada" ? (
                      <label className="inline-flex flex-col items-center gap-0.5 cursor-pointer select-none" title={`Elige libre: puede empezar cualquier día, de lunes a domingo, con tramos en módulos de ${c.minDiasPorTramo} días como el resto. Sólo para esta persona.`}>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={!!i.eleccionLibre}
                          aria-label={`Elige libre: ${i.nombre}`}
                          disabled={!!ocupado}
                          onClick={() => cambiarEleccionLibre(i)}
                          className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${i.eleccionLibre ? "bg-indigo-600" : "bg-gray-300 dark:bg-gray-600"}`}
                        >
                          <span className={`inline-block h-3 w-3 rounded-full bg-white shadow transition-transform ${i.eleccionLibre ? "translate-x-3.5" : "translate-x-0.5"}`} />
                        </button>
                        <span className={`text-[10px] leading-tight text-center whitespace-nowrap ${i.eleccionLibre ? "font-semibold text-indigo-700 dark:text-indigo-300" : "text-gray-500 dark:text-gray-400"}`}>Elige libre<br />(L a D)</span>
                      </label>
                    ) : (
                      i.eleccionLibre && <span className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 text-center leading-tight" title="Eligió libre: cualquier día de lunes a domingo">Eligió libre<br />(L a D)</span>
                    )}
                    {i.estado === "vencido_sin_definir" && c.estado === "lanzada" && (
                      <>
                        <button type="button" onClick={() => setEditando(i)} disabled={!!ocupado} className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40" title="Mover las fechas asignadas">
                          <FontAwesomeIcon icon={faEdit} className="h-4 w-4" />
                        </button>
                        <button type="button" onClick={() => confirmarTodas([i._id])} disabled={!!ocupado || !i.asignacion?.desde} className="h-8 w-8 rounded flex items-center justify-center bg-green-100 text-green-700 hover:bg-green-200 dark:bg-green-900/30 dark:text-green-400 dark:hover:bg-green-900/50 disabled:opacity-40" title={i.asignacion?.desde ? "Confirmar y notificar" : "Primero sugerí o cargá las fechas"}>
                          <FontAwesomeIcon icon={faCheck} className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                    <button type="button" onClick={() => setHistorial(i)} className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700" title="Historial (quién, cuándo, qué)">
                      <FontAwesomeIcon icon={faListUl} className="h-4 w-4" />
                    </button>
                    {/* Resetear a la persona (14/12/2026): el ↺ es esto; el historial pasó a la lista para no confundirlos. */}
                    {c.estado === "lanzada" && i.estado !== "retirada" && (
                      <button type="button" onClick={() => resetearPersona(i)} disabled={!!ocupado} aria-label={`Resetear a ${i.nombre}`} className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-amber-100 hover:text-amber-700 dark:hover:bg-amber-900/40 dark:hover:text-amber-300 disabled:opacity-50" title="Resetear: vuelve a «Invitado» desde cero y le avisa que su campaña fue reseteada">
                        <FontAwesomeIcon icon={faClockRotateLeft} className="h-4 w-4" />
                      </button>
                    )}
                    {c.estado !== "cerrada" && (
                      <button type="button" onClick={() => borrarRegistro(i)} disabled={!!ocupado} className="p-1.5 rounded text-gray-500 dark:text-gray-400 hover:bg-red-100 hover:text-red-700 dark:hover:bg-red-900/40 dark:hover:text-red-300 disabled:opacity-50" title="Borrar el registro de la persona en la campaña (invitación, acuse, historial). Sólo sin solicitudes vivas.">
                        <FontAwesomeIcon icon={faTrash} className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </TablaConEncabezadoFijo>
      )}
      {datos && vista === "tabla" && <Paginador total={filas.length} pagina={paginaActual} onCambiar={setPagina} entidadPlural="personas" />}

      {editando && <ModalAsignacion campania={c} invitacion={editando} onCerrar={() => setEditando(null)} onGuardado={() => { setEditando(null); void cargar(); }} />}
      {cambiandoLimite && (
        <ModalEditarCampania
          campania={c}
          onCerrar={() => setCambiandoLimite(false)}
          onGuardado={() => {
            setCambiandoLimite(false);
            void cargar();
          }}
        />
      )}
      {historial && (
        <Modal isOpen onClose={() => setHistorial(null)} title={`Historial · ${historial.nombre}`} subtitle="Respaldo de cada paso: quién, cuándo y qué" size="lg">
          <div className="space-y-2">
            {[...historial.historial].reverse().map((h, k) => (
              <div key={k} className="rounded border border-gray-200 dark:border-gray-700 p-2.5 text-sm">
                <p className="text-xs text-gray-500">{fechaHora(h.at)} · {h.accion.replace(/_/g, " ")}</p>
                {h.detalle && <p className="text-gray-800 dark:text-gray-200">{h.detalle}</p>}
              </div>
            ))}
            {historial.notificacion?.texto && (
              <div className="rounded border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20 p-3 text-sm text-blue-900 dark:text-blue-100">
                <p className="text-xs font-semibold mb-1">Texto del aviso por escrito</p>
                {historial.notificacion.texto}
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};

/** Mover el tramo único: misma cantidad de días, dentro de la ventana y con el aviso. */
const ModalAsignacion: React.FC<{ campania: Campania; invitacion: Invitacion; onCerrar: () => void; onGuardado: () => void }> = ({ campania, invitacion, onCerrar, onGuardado }) => {
  const [desde, setDesde] = useState(invitacion.asignacion?.desde || "");
  const [hasta, setHasta] = useState(invitacion.asignacion?.hasta || "");
  const [guardando, setGuardando] = useState(false);
  const dias = invitacion.asignacion?.dias || invitacion.diasDisponibles;
  const tiene = desde && hasta && hasta >= desde ? contarDiasTramo({ desde, hasta }, invitacion.diasCorridos) : 0;
  const guardar = async () => {
    setGuardando(true);
    try {
      await campaniasVacacionesAPI.editarAsignacion(campania._id, invitacion._id, { desde, hasta });
      sweetAlert.success("Guardado", "Fechas asignadas actualizadas. Falta confirmarlas para notificar.");
      onGuardado();
    } catch (e) {
      sweetAlert.error("No se pudo guardar", errorDeCampania(e));
    } finally {
      setGuardando(false);
    }
  };
  return (
    <Modal
      isOpen
      onClose={onCerrar}
      title={`Asignar fechas · ${invitacion.nombre}`}
      subtitle={`Un tramo único de ${dias} días ${invitacion.diasCorridos ? "corridos" : "hábiles"} (la empresa no fracciona sin acuerdo)`}
      size="md"
      footer={
        <>
          <button type="button" onClick={onCerrar} className="btn-secondary">
            Cancelar
          </button>
          <button type="button" onClick={guardar} disabled={guardando || tiene !== dias} className="btn-primary disabled:opacity-50">
            {guardando ? "Guardando..." : "Guardar"}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm">
            <span className="block text-gray-600 dark:text-gray-400 mb-1">Desde</span>
            <input type="date" value={desde} min={campania.ventanaDesde} max={campania.ventanaHasta} onChange={(e) => setDesde(e.target.value)} className="input-field" />
          </label>
          <label className="text-sm">
            <span className="block text-gray-600 dark:text-gray-400 mb-1">Hasta</span>
            <input type="date" value={hasta} min={desde || campania.ventanaDesde} max={campania.ventanaHasta} onChange={(e) => setHasta(e.target.value)} className="input-field" />
          </label>
        </div>
        <p className={`text-sm ${tiene === dias ? "text-green-700 dark:text-green-400" : "text-amber-700 dark:text-amber-400"}`}>
          {tiene ? `${tiene} de ${dias} días` : `Elegí el tramo: tiene que tener ${dias} días.`}
        </p>
        <p className="text-xs text-gray-500">Ventana {fechaCorta(campania.ventanaDesde)} al {fechaCorta(campania.ventanaHasta)}. El inicio tiene que estar al menos {campania.avisoMinimoDias} días después de la fecha en que se confirme (el aviso por escrito sale ese día).</p>
      </div>
    </Modal>
  );
};
