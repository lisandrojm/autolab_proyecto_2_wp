import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCalendarAlt, faCheck, faChevronRight, faCircleCheck, faCircleInfo, faClock, faFilePdf, faHourglassHalf, faPen, faPlus, faTrash, faTriangleExclamation, faUmbrellaBeach } from "@fortawesome/free-solid-svg-icons";
import { LoadingSpinner } from "../../../../components/ui/LoadingSpinner";
import { campaniasVacacionesAPI, errorDeCampania, type MiInvitacion, type Tramo } from "../../../../api/campaniasVacaciones";
import { fechaCorta } from "@compartido/planVacaciones/fechas";
import { contarDiasTramo, erroresDePropuesta, erroresDelTramo, minimoDelTramo } from "@compartido/vacaciones/campania";
import { textoDeQuienesRevisan } from "@compartido/vacaciones/etapaDeAprobacion";
import { avisoDelPlazo, faltaFirma, textoEstadoVacacion, diaDeRegreso, fechaSinAnio, nombreDelPeriodo, erroresDelTramoEnPantalla, motivoDelBoton, parrafoDeInvitacion, pasoDe, progreso, puedeAgregarTramo, reglaDelPaso, situacionDe, textoDeFechas, textoDeRegreso, type DatosDePantalla } from "@compartido/vacaciones/pantallaEmpleado";
import { getImageUrl } from "../../../../utils/imageHelpers";
import SectionHeader from "../components/SectionHeader";
import MenuDeTarjetas from "../components/MenuDeTarjetas";
import { ModalInfo } from "../components/ModalInfo";
import CalendarioVacaciones, { type ModoCalendario } from "../components/CalendarioVacaciones";
import { useVacations } from "../hooks/useVacations";
import { useProfile } from "../hooks/useProfile";
import VacationDetailModal from "../components/VacationDetailModal";
import { vacationsAPI, type VacationRequest } from "../../../../api/vacations";
import { fechaPermitida } from "@compartido/ventanaGoce";
import { useRefrescoEnFoco } from "../hooks/useRefrescoEnFoco";
import Swal from "sweetalert2";
import { sweetAlert } from "../utils/sweetAlert";
import { ViewType } from "../types";
import { useAuthStore } from "../../../../stores/authStore";
import { MOBILE_APPROVALS } from "../../../../utils/permisosMobile";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «VACACIONES» DEL EMPLEADO INVITADO (campaña de goce, 15/11/2026; por pasos desde el 27/11/2026)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * La empresa invita a elegir las vacaciones de la temporada dentro de la ventana, con fecha límite. Esta
 * pantalla va por pasos, con una sola cosa protagonista en cada uno (las decisiones están en
 * `@compartido/vacaciones/pantallaEmpleado`, probadas):
 *   · A — invitada: qué le toca y hasta cuándo, y dos tarjetas (las mismas del menú de cada sección, pedido
 *     del usuario): «Mis solicitudes y saldo» y «Solicitar vacaciones» (registra el acuse de la invitación
 *     como acto de la persona y pasa a elegir).
 *   · B — eligiendo: el avance en días, la regla en una línea, los tramos como tarjetas (editar y borrar,
 *     también con uno solo) y el botón de enviar fijo abajo, con el motivo neutro mientras no se pueda.
 *   · C — enviada, otorgada, asignada por la empresa o vencida: el resumen, quién la tiene y qué sigue; el
 *     aviso por escrito con su acuse cuando llega. Sin formulario.
 *
 * Las reglas de la propuesta son las mismas del server (`@compartido/vacaciones/campania`): lo que acá cambia
 * es que «te faltan repartir N días» es avance (gris) y sólo un tramo mal armado se marca en rojo. El texto
 * completo de las reglas vive en un solo lugar: el ⓘ del encabezado.
 */

const INFO =
  "La empresa te invita a elegir tus vacaciones de la temporada dentro de la ventana, antes de la fecha límite.\n\nPodés tomarlas de una vez o dividirlas en tramos: en orden de fecha, cada uno de al menos el mínimo, salvo el último si te quedan menos. Si tenés menos días que el mínimo, van seguidos. Si en tu rol eligen por antigüedad, esperás tu turno. Tu propuesta la aprueba tu supervisor, tu coordinador y RR.HH.; cuando se aprueba te llega el aviso por escrito y acusás recibo.\n\nSi no elegís a tiempo, la empresa te asigna un período continuo. Las vacaciones se gozan: no se pagan en lugar de tomarlas.";

const caja = "rounded-xl border bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900/70";
// El azul de los botones de la app (bg-blue-500, como el «Enviar» de los avisos). `bg-primary` no existe: el color
// `primary` sólo tiene tonos (primary-500…), y sin tono el botón quedaba sin fondo (28/11/2026).
/*
  LA TARJETA DE UN TRAMO (29/11/2026, rediseño pedido por el usuario): «TRAMO N» + estado, «Lun 7 dic → Mié 23 dic» con los días al lado y «Volvés el jueves 24/12» debajo.
  Cada tramo tiene su tono en su segmento de la barra de avance. Sin franja de color a la izquierda (la sacó el usuario).
*/
const TONOS_TRAMO = ["bg-blue-500", "bg-sky-400", "bg-indigo-400", "bg-cyan-400", "bg-violet-400"];
const tonoDelTramo = (numero: number) => TONOS_TRAMO[(Math.max(1, numero) - 1) % TONOS_TRAMO.length];
const DIA_TARJETA = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const DIA_LARGO = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MES_TARJETA = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const diaDe = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
/** «Lun 7 dic». */
const fechaDeTarjeta = (iso: string) => `${DIA_TARJETA[diaDe(iso)]} ${Number(iso.slice(8, 10))} ${MES_TARJETA[Number(iso.slice(5, 7)) - 1]}`;
/** «Volvés el jueves 24/12». */
const volvesEl = (hasta: string) => {
  const d = diaDeRegreso(hasta);
  return d ? `Volvés el ${DIA_LARGO[diaDe(d)]} ${fechaSinAnio(d)}` : "";
};

const botonPrimario = "flex w-full items-center justify-center gap-2 rounded-lg bg-blue-500 py-3 text-sm font-bold text-white shadow-lg shadow-blue-500/20 transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none";
const iso = (v: unknown): string => String(v ?? "").slice(0, 10);
const colorDeEstado = (status: string): string => (["approved", "delivered"].includes(status) ? "text-emerald-600 dark:text-emerald-400" : ["rejected", "cancelled"].includes(status) ? "text-red-600 dark:text-red-400" : "text-amber-600 dark:text-amber-400");
const TRAMO_VACIO: Tramo = { desde: "", hasta: "" };

export default function Campania({ onNavigate }: { onNavigate: (view: ViewType) => void }) {
  const [datos, setDatos] = useState<MiInvitacion | null | undefined>(undefined);
  // Paso B: la persona entró a elegir (lo demás lo decide el server).
  const [eligiendo, setEligiendo] = useState(false);
  // El ⓘ de la tarjeta del paso A: qué le toca y qué pasa si no elige (pedido del 27/11/2026: en un info, no a la vista).
  const [verInvitacion, setVerInvitacion] = useState(false);
  const [tramos, setTramos] = useState<Tramo[]>([TRAMO_VACIO]);
  const [enviando, setEnviando] = useState(false);
  // El calendario de «Mis Vacaciones», abierto para un tramo.
  const [calendario, setCalendario] = useState<{ tramo: number; modo: ModoCalendario | null } | null>(null);
  const { occupiedDates, pendingDates, refetch: refrescarOcupadas } = useVacations();
  // El detalle de un tramo (la misma ficha que «Mis Vacaciones»), con la cancelación de la campaña.
  const { profile } = useProfile();
  const [detalle, setDetalle] = useState<VacationRequest | null>(null);
  const abrirDetalle = async (id: string) => {
    try {
      setDetalle(await vacationsAPI.getById(id));
    } catch (e) {
      sweetAlert.error("No se pudo", errorDeCampania(e));
    }
  };

  /*
    APROBACIONES TAMBIÉN DENTRO DE VACACIONES (10/12/2026, pedido del usuario): quien aprueba las vacaciones de su gente
    (permiso de la app «Aprobaciones») tiene la tarjeta acá, con el mismo número que en la home.
  */
  const { user } = useAuthStore();
  const puedeAprobar = (user?.permissions || []).includes(MOBILE_APPROVALS);
  const [paraAprobar, setParaAprobar] = useState(0);
  const contarParaAprobar = useCallback(() => {
    if (!puedeAprobar) return;
    vacationsAPI
      .contarParaAprobar()
      .then(setParaAprobar)
      .catch(() => undefined);
  }, [puedeAprobar]);
  useEffect(() => {
    contarParaAprobar();
  }, [contarParaAprobar]);
  useRefrescoEnFoco(contarParaAprobar);
  const tarjetasDeAprobacion = puedeAprobar ? [{ id: "approvals" as const, label: "Aprobaciones", icon: faCircleCheck, contador: paraAprobar }] : [];

  const cargar = useCallback(() => {
    campaniasVacacionesAPI
      .mia()
      .then(setDatos)
      .catch(() => setDatos(null));
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);
  useRefrescoEnFoco(cargar);

  const inv = datos?.invitacion;
  const c = datos?.campania;
  const diasCorridos = inv?.diasCorridos ?? true;
  // Lo que la pantalla decide con lo que manda el server.
  const pantalla: DatosDePantalla | null =
    datos && inv && c
      ? {
          estado: inv.estado,
          estadoVisible: datos.estadoVisible,
          puedeProponer: datos.puedeProponer,
          turnoCerradoDesde: datos.turno && !datos.turno.abierto ? datos.turno.desde || "" : null,
          diasDisponibles: datos.diasDisponibles,
          diasCorridos,
          minPorTramo: c.minDiasPorTramo,
          diasDeInicio: c.diasDeInicio,
          ventanaDesde: c.ventanaDesde,
          ventanaHasta: c.ventanaHasta,
          fechaLimite: c.fechaLimite,
          nombreCampania: c.nombre,
          acuseOtorgamientoAt: inv.acuseOtorgamientoAt,
          hayAviso: !!inv.notificacion,
          asignadaPorEmpresa: !!inv.asignacion?.vacationId,
          rechazoMotivo: inv.estado === "rechazada" && inv.rechazo ? inv.rechazo.motivo || "" : null,
          vacaciones: datos.vacaciones,
        }
      : null;
  const paso = pantalla ? pasoDe(pantalla, eligiendo) : null;

  /*
    EL BORRADOR SE GUARDA SIN ENVIAR (29/11/2026, pedido del usuario: «si salgo sin querer tengo que elegir todo de
    vuelta»). Los tramos elegidos y si estaba eligiendo quedan en este navegador, por invitación, y vuelven al entrar
    mientras la persona pueda proponer. Al enviar la propuesta se borra. Es por dispositivo: no viaja al server.
  */
  const claveBorrador = inv?._id ? `campania-borrador:${inv._id}` : null;
  const borradorCargado = useRef<string | null>(null);
  useEffect(() => {
    if (!claveBorrador || !datos?.puedeProponer || borradorCargado.current === claveBorrador) return;
    borradorCargado.current = claveBorrador;
    try {
      const b = JSON.parse(localStorage.getItem(claveBorrador) || "null");
      const guardados: Tramo[] = Array.isArray(b?.tramos) ? b.tramos.filter((t: any) => t && typeof t.desde === "string" && typeof t.hasta === "string").map((t: any) => ({ desde: t.desde, hasta: t.hasta })) : [];
      if (guardados.length > 0) setTramos(guardados);
      if (b?.eligiendo && inv?.acuseInvitacionAt) setEligiendo(true);
    } catch {
      /* sin almacenamiento o dato roto: se empieza de cero */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveBorrador, datos?.puedeProponer]);
  useEffect(() => {
    if (!claveBorrador || borradorCargado.current !== claveBorrador || !datos?.puedeProponer) return;
    try {
      const vacio = tramos.every((t) => !t.desde && !t.hasta);
      if (vacio && !eligiendo) localStorage.removeItem(claveBorrador);
      else localStorage.setItem(claveBorrador, JSON.stringify({ tramos, eligiendo }));
    } catch {
      /* sin almacenamiento: no se guarda */
    }
  }, [claveBorrador, datos?.puedeProponer, tramos, eligiendo]);
  const borrarBorrador = () => {
    try {
      if (claveBorrador) localStorage.removeItem(claveBorrador);
    } catch {
      /* nada */
    }
  };

  // Los tramos con las dos fechas y en qué posición de `tramos` está cada uno (los errores apuntan a `completos`).
  const indicesCompletos = tramos.map((_, i) => i).filter((i) => tramos[i].desde && tramos[i].hasta);
  const completos = indicesCompletos.map((i) => tramos[i]);
  const erroresDeLaPropuesta = useMemo(
    () =>
      datos && c && inv
        ? erroresDePropuesta({ tramos: completos, diasDisponibles: datos.diasDisponibles, ventana: { desde: c.ventanaDesde, hasta: c.ventanaHasta }, ventanaPersona: (inv as any).ventanaPersona?.enabled ? (inv as any).ventanaPersona : null, hoy: datos.hoy, avisoDias: c.avisoMinimoDias, minPorTramo: c.minDiasPorTramo, diasCorridos, diasDeInicio: c.diasDeInicio, feriados: c.feriados, anticipacionDias: c.anticipacionDias })
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [datos, JSON.stringify(completos)],
  );
  const avance = pantalla ? progreso(tramos, pantalla.diasDisponibles, diasCorridos) : null;
  /*
    LOS TRAMOS EN ORDEN DE FECHA (29/11/2026, rediseño de la tarjeta): se muestran y se numeran por fecha de inicio
    (los que todavía no tienen fechas, al final), sin reordenar `tramos`: cada tarjeta sigue usando su índice real
    para editar, borrar y los errores. Si al editar uno queda antes que otro, la numeración se acomoda sola.
  */
  const ordenEnPantalla = tramos
    .map((t, i) => ({ t, i }))
    .sort((a, b) => (a.t.desde && b.t.desde ? a.t.desde.localeCompare(b.t.desde) || a.i - b.i : a.t.desde ? -1 : b.t.desde ? 1 : a.i - b.i))
    .map((x) => x.i);
  const numeroDelTramo = (i: number) => ordenEnPantalla.indexOf(i) + 1;
  // El segmento de la barra resaltado al pasar o tocar una tarjeta (índice real del tramo).
  const [resaltado, setResaltado] = useState<number | null>(null);
  const motivo =pantalla && avance ? motivoDelBoton({ tramos, errores: erroresDeLaPropuesta, indicesCompletos, faltan: avance.faltan }) : null;

  /** Una acción contra el server; `true` si salió. */
  const accion = async (fn: () => Promise<MiInvitacion | null>, ok?: string): Promise<boolean> => {
    setEnviando(true);
    try {
      setDatos(await fn());
      if (ok) sweetAlert.success("Listo", ok);
      return true;
    } catch (e) {
      sweetAlert.error("No se pudo", errorDeCampania(e));
      return false;
    } finally {
      setEnviando(false);
    }
  };

  // «Solicitar vacaciones»: el acuse de la invitación queda registrado como acto de la persona, y pasa a elegir.
  const solicitar = async () => {
    if (!inv?.acuseInvitacionAt && !(await accion(() => campaniasVacacionesAPI.acusar()))) return;
    setEligiendo(true);
  };

  const proponer = async () => {
    // Quién la revisa depende de su lugar en la jerarquía (08/12/2026): colaborador → supervisor, coordinador y RR.HH.;
    // supervisor → coordinador y RR.HH.; coordinador → sólo RR.HH. Lo manda el server con la cadena real.
    const revisan = datos?.revisan;
    const quienes = revisan ? `La revisa${revisan.length ? "n" : ""} ${textoDeQuienesRevisan(revisan)}` : "La revisan tus responsables y RR.HH.";
    const r = await sweetAlert.confirm("¿Enviar tu propuesta?", `${completos.map((t) => `${fechaCorta(t.desde)} al ${fechaCorta(t.hasta)}`).join(" y ")} (${avance?.repartidos ?? 0} días). ${quienes}`, "Enviar");
    if (!r.isConfirmed) return;
    if (await accion(() => campaniasVacacionesAPI.proponer(completos), "Tu propuesta quedó enviada. Te avisamos cuando se apruebe.")) {
      borrarBorrador();
      setEligiendo(false);
      setTramos([TRAMO_VACIO]);
      await refrescarOcupadas();
    }
  };

  const agregarTramo = () => {
    setTramos([...tramos, TRAMO_VACIO]);
    setCalendario({ tramo: tramos.length, modo: "start" });
  };
  // Borrar el único tramo lo deja vacío: siempre se puede borrar (pedido del 27/11/2026).
  // Con fechas elegidas, pregunta antes de borrar (29/11/2026, pedido del usuario); un tramo agregado y vacío se va sin preguntar.
  const borrarTramo = async (i: number) => {
    const t = tramos[i];
    if (t?.desde) {
      const fechas = t.hasta ? `${fechaDeTarjeta(t.desde)} → ${fechaDeTarjeta(t.hasta)} (${contarDiasTramo(t, diasCorridos)} días)` : `desde el ${fechaDeTarjeta(t.desde)}`;
      const r = await sweetAlert.confirm(`¿Eliminar el tramo ${numeroDelTramo(i)}?`, `Se borran las fechas elegidas: ${fechas}. Después podés elegirlas de nuevo.`, "Eliminar");
      if (!r.isConfirmed) return;
    }
    setTramos((actuales) => (actuales.length > 1 ? actuales.filter((_, k) => k !== i) : [TRAMO_VACIO]));
  };

  if (datos === undefined) return <LoadingSpinner message="Cargando..." />;

  if (!datos || !inv || !c || !pantalla || !paso || !avance)
    return (
      <div className="flex-1 pb-24">
        <SectionHeader icon={faUmbrellaBeach} titulo="Vacaciones" onBack={() => onNavigate("home")} info={INFO} />
        {/*
          SIN INVITACIÓN, LA MISMA PANTALLA (29/11/2026, pedido del usuario): quien no está en la campaña (por ejemplo,
          por su tipo de contrato) ve las mismas tarjetas que los demás, con «Solicitar» apagado, y llega a su saldo y
          sus solicitudes como siempre.
        */}
        <div className="space-y-3 px-4 pt-4">
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-300">
            <FontAwesomeIcon icon={faCircleInfo} className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span>No estás en la campaña de vacaciones: por ahora no podés solicitarlas desde acá.</span>
          </div>
          <MenuDeTarjetas
            opciones={[
              { id: "solicitar" as const, label: "Solicitar", icon: faCalendarAlt, disabled: true },
              { id: "vacations" as const, label: "Saldo y Solicitudes", icon: faUmbrellaBeach },
              ...tarjetasDeAprobacion,
            ]}
            onElegir={(id) => id !== "solicitar" && onNavigate(id)}
          />
        </div>
      </div>
    );

  const desdeMinimo = datos.primerInicioPosible > c.ventanaDesde ? datos.primerInicioPosible : c.ventanaDesde;
  const ventanaPersona = (inv as any).ventanaPersona?.enabled ? (inv as any).ventanaPersona : null;
  /*
    EL AVISO DE ANTICIPACIÓN (08/12/2026, decisión del usuario: la campaña usa la misma regla que los pedidos sueltos,
    con el mismo SweetAlert). El server ya manda la que rige hoy en `anticipacionDias` y la primera fecha en
    `primerInicioPosible`; el aviso sale al tocar «Elegí las fechas», una vez por día (y de nuevo si cambia).
  */
  const abrirCalendarioConAviso = async (tramo: number) => {
    const dias = Number(c.anticipacionDias) || 0;
    if (dias > 1) {
      const clave = `aviso-anticipacion-campania:${dias}:${desdeMinimo}`;
      let visto = false;
      try {
        visto = localStorage.getItem(clave) === datos.hoy;
      } catch {
        /* sin almacenamiento: se muestra siempre */
      }
      if (!visto) {
        await Swal.fire({
          icon: "info",
          title: "Anticipación para pedir vacaciones",
          html: `<div class="text-sm text-left text-slate-600 dark:text-slate-300"><p>Hoy las vacaciones se piden con al menos <b>${dias} días de anticipación</b>.</p><p class="mt-2">La primera fecha de inicio que podés elegir es el <b>${fechaCorta(desdeMinimo)}</b>.</p><p class="mt-3">La anticipación va subiendo con el tiempo: si ya sabés cuándo querés salir, elegí cuanto antes.</p></div>`,
          confirmButtonText: "Entendido",
          confirmButtonColor: "#3b82f6",
          customClass: { popup: "mobile-swal-popup", title: "mobile-swal-title" },
        });
        try {
          localStorage.setItem(clave, datos.hoy);
        } catch {
          /* idem */
        }
      }
    }
    setCalendario({ tramo, modo: "start" });
  };
  // Lo que el calendario avisa del tramo que se está eligiendo: su mínimo al fraccionar y lo que está mal con lo elegido hasta ahora.
  const tramoEnEdicion = calendario ? tramos[calendario.tramo] : null;
  const minimoDelCalendario = calendario && tramoEnEdicion ? minimoDelTramo({ desde: tramoEnEdicion.desde, otros: tramos.filter((_, k) => k !== calendario.tramo), diasDisponibles: datos.diasDisponibles, minPorTramo: c.minDiasPorTramo, diasCorridos }) : 0;
  const kEnEdicion = calendario ? indicesCompletos.indexOf(calendario.tramo) : -1;
  const erroresDelCalendario = kEnEdicion >= 0 ? erroresDelTramo(erroresDeLaPropuesta, kEnEdicion).map((e) => e.mensaje) : [];
  const situacion = situacionDe(pantalla);

  // Las acciones, como las tarjetas del menú de cada sección (pedido del 27/11/2026).
  // «Saldo y Solicitudes» (28/11/2026, pedido del usuario): va segunda; primero «Solicitar».
  const misSolicitudes = { id: "vacations" as const, label: "Saldo y Solicitudes", icon: faUmbrellaBeach };
  // Aprobaciones desde acá va directo a las de vacaciones (10/12/2026): el menú Vacaciones/Pedidos es de la home.
  const elegir = (id: "vacations" | "solicitar" | "approvals") => (id === "solicitar" ? void solicitar() : onNavigate(id === "approvals" ? "approvals_vacaciones" : id));

  // Lo propuesto o lo asignado, con su estado (A: lo que quedó de una propuesta rechazada en parte; C: la propuesta).
  // Con la propuesta enviada, sólo lo que hay que firmar: el resto está en «Saldo y Solicitudes» (11/12/2026, pedido del usuario).
  const soloPorFirmar = paso === "C" && situacion.clave === "enviada";
  const enLaLista = soloPorFirmar ? datos.vacaciones.filter((v) => faltaFirma(v) === "solicitud_firma") : datos.vacaciones;
  const listaDeVacaciones = enLaLista.length > 0 && (
    <div className="mt-2 space-y-2">
      {enLaLista.map((v) => (
        <button type="button" key={v._id} onClick={() => abrirDetalle(v._id)} className="flex w-full items-center justify-between gap-2 rounded-lg px-1 py-1 text-left active:bg-slate-100 dark:active:bg-slate-800">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
              {textoDeFechas(iso(v.startDate), iso(v.endDate))} · {v.daysRequested} {v.daysRequested === 1 ? "día" : "días"}
            </span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">{textoDeRegreso(iso(v.endDate))}</span>
          </span>
          <span className={`shrink-0 text-[11px] font-bold ${faltaFirma(v) ? "text-orange-600 dark:text-orange-400" : colorDeEstado(v.status)}`}>{textoEstadoVacacion(v)}</span>
          <FontAwesomeIcon icon={faChevronRight} className="h-3 w-3 shrink-0 text-slate-400" />
        </button>
      ))}
    </div>
  );

  return (
    <div className={`flex-1 ${paso === "B" ? "pb-44" : "pb-24"}`}>
      <SectionHeader icon={faUmbrellaBeach} titulo="Vacaciones" onBack={() => (paso === "B" ? setEligiendo(false) : onNavigate("home"))} info={INFO} />
      {/*
        ARRIBA DE TODO, «2026/2027 · 21 DÍAS» (sin «Vacaciones» ni «Período») (29/11/2026, pedido del usuario), en todos los pasos; debajo, el
        aviso con campanita (color de notificación) sólo con el plazo: «Tenés tiempo de solicitarlas hasta el 18/12 ·
        quedan 19 días». Cuando ya no hay plazo para elegir, el aviso no está.
        Con todo pedido, «0 días» no dice nada y el saldo está en «Saldo y Solicitudes»: no va (11/12/2026, pedido del usuario).
      */}
      {/*
        UNA SOLA CAJA DEBAJO DEL ENCABEZADO (17/12/2026, pedido del usuario: «simplificar el header como Notificaciones»).
        El período con sus días y, debajo, el plazo en una línea; antes el plazo iba en su propia caja naranja con
        campanita, que ahora es el aviso de la campanita de la barra (`hooks/avisoCampania`).
      */}
      {(() => {
        const plazo = avisoDelPlazo(pantalla, datos.diasParaLaFechaLimite);
        const conPeriodo = !(paso === "C" && datos.diasDisponibles === 0);
        if (!conPeriodo && !plazo) return null;
        return (
          <div className={`mx-4 mt-4 ${caja.replace("p-4", "px-4 py-2")}`}>
            {conPeriodo && (
            <div className="flex items-center justify-between gap-2">
              <p className="flex min-w-0 items-baseline gap-2">
                <span className="truncate text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">{nombreDelPeriodo(c.nombre)}</span>
                <span className="shrink-0 text-base font-bold text-slate-900 dark:text-slate-100">
                  {datos.diasDisponibles} {datos.diasDisponibles === 1 ? "día" : "días"}
                </span>
              </p>
              <button type="button" onClick={() => setVerInvitacion(true)} aria-label="Qué te toca y hasta cuándo" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-400 active:bg-slate-100 dark:active:bg-slate-800">
                <FontAwesomeIcon icon={faCircleInfo} className="h-4 w-4" />
              </button>
            </div>
            )}
            {plazo && (
              <p className={`text-xs text-orange-700 dark:text-orange-300 ${conPeriodo ? "mt-1 border-t border-slate-100 pt-1.5 dark:border-slate-800" : ""}`}>
                <span className="font-bold">{plazo}.</span> Si no las pedís hasta esa fecha, la empresa te va a asignar los días y te los va a avisar con al menos {c.avisoMinimoDias || 30} días de anticipación.
              </p>
            )}
          </div>
        );
      })()}

      {/* ───────── A: invitada ───────── */}
      {paso === "A" && (
        <div className="space-y-3 px-4 pt-4">
          {/* «2026/2027 · 21 días» subió arriba de todo (29/11/2026); acá quedan sólo los avisos de rechazo y de turno. */}
          <div className="space-y-3 empty:hidden">
            {pantalla.rechazoMotivo != null && (
              <p className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-300">
                <FontAwesomeIcon icon={faTriangleExclamation} className="mt-0.5 shrink-0" />
                <span>
                  No se aprobó parte de tu propuesta{pantalla.rechazoMotivo ? `: ${pantalla.rechazoMotivo}` : ""}. Elegí de nuevo esos días.
                </span>
              </p>
            )}
            {/* Eligen por antigüedad en su rol: espera su turno (no pierde su plazo). */}
            {datos.turno && !datos.turno.abierto && (
              <p className="flex items-start gap-2 rounded-lg bg-violet-50 p-3 text-sm text-violet-700 dark:bg-violet-950/20 dark:text-violet-300">
                <FontAwesomeIcon icon={faHourglassHalf} className="mt-0.5 shrink-0" />
                <span>
                  Tu turno para elegir empieza el {fechaCorta(datos.turno.desde || "")}: en tu rol eligen primero las personas con más antigüedad (sos la {datos.turno.orden}ª de {datos.turno.de}).
                </span>
              </p>
            )}
          </div>

          {listaDeVacaciones && (
            <div className={caja}>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Lo que ya quedó</p>
              {listaDeVacaciones}
            </div>
          )}

          <MenuDeTarjetas opciones={[{ id: "solicitar", label: "Solicitar", icon: faCalendarAlt, disabled: !datos.puedeProponer || enviando }, misSolicitudes, ...tarjetasDeAprobacion]} onElegir={elegir} />
        </div>
      )}

      {/* ───────── B: eligiendo ───────── */}
      {paso === "B" && (
        <div className="space-y-3 px-4 pt-4">
          <div className={caja}>
            {/* Las reglas para elegir, en el ⓘ (28/11/2026, pedido del usuario: el texto largo no va a la vista). */}
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                {avance.texto}
                <button type="button" onClick={() => Swal.fire({ icon: "info", title: "Cómo elegir", text: reglaDelPaso(pantalla), confirmButtonText: "Entendido", confirmButtonColor: "#3b82f6", customClass: { popup: "mobile-swal-popup", title: "mobile-swal-title" } })} aria-label="Cómo elegir tus vacaciones" className="flex h-6 w-6 items-center justify-center rounded-full text-slate-400 active:bg-slate-100 dark:active:bg-slate-800">
                  <FontAwesomeIcon icon={faCircleInfo} className="h-3.5 w-3.5" />
                </button>
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{avance.faltan > 0 ? `quedan ${avance.faltan}` : "todos"}</p>
            </div>
            {/* Un segmento por tramo, en su tono y en orden de fecha (29/11/2026); al pasar o tocar una tarjeta, su segmento se destaca. */}
            <div className="mt-2 flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
              {ordenEnPantalla
                .filter((i) => tramos[i].desde && tramos[i].hasta && tramos[i].hasta >= tramos[i].desde)
                .map((i) => {
                  const dias = contarDiasTramo(tramos[i], diasCorridos);
                  const ancho = avance.total > 0 ? Math.min(100, (dias / avance.total) * 100) : 0;
                  return <div key={i} className={`h-full shrink-0 transition-all ${tonoDelTramo(numeroDelTramo(i))} ${resaltado !== null && resaltado !== i ? "opacity-30" : ""}`} style={{ width: `${ancho}%` }} />;
                })}
            </div>
          </div>

          {ordenEnPantalla.map((i) => {
            const t = tramos[i];
            const numero = numeroDelTramo(i);
            const errores = erroresDelTramoEnPantalla(erroresDeLaPropuesta, indicesCompletos, i);
            const completo = !!(t.desde && t.hasta && t.hasta >= t.desde);
            /*
              SIN LA CAJA «TUS VACACIONES» (28/11/2026, pedido del usuario: redundante). Con un solo tramo y nada elegido
              va sólo el botón; con fechas, la caja sin título (con varios tramos, «Tramo N» sigue).
            */
            if (tramos.length === 1 && !t.desde)
              return (
                <button key={i} type="button" onClick={() => abrirCalendarioConAviso(i)} className={botonPrimario}>
                  <FontAwesomeIcon icon={faCalendarAlt} />
                  Elegí las fechas
                </button>
              );
            const editar = (
              <button type="button" onClick={() => setCalendario({ tramo: i, modo: t.desde ? "end" : "start" })} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 active:bg-slate-100 dark:text-slate-400 dark:active:bg-slate-800" aria-label={`Editar el tramo ${numero}`}>
                <FontAwesomeIcon icon={faPen} className="h-3.5 w-3.5" />
              </button>
            );
            const borrar = (
              <button type="button" onClick={() => borrarTramo(i)} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 active:bg-slate-100 dark:text-slate-400 dark:active:bg-slate-800" aria-label={`Borrar el tramo ${numero}`}>
                <FontAwesomeIcon icon={faTrash} className="h-3.5 w-3.5" />
              </button>
            );
            return (
              <div
                key={i}
                onPointerEnter={() => setResaltado(i)}
                onPointerLeave={() => setResaltado((r) => (r === i ? null : r))}
                onTouchStart={() => setResaltado(i)}
                className={`relative overflow-hidden rounded-xl border bg-white py-4 pl-4 pr-3 shadow-sm dark:bg-slate-900/70 ${errores.length > 0 ? "border-red-300 dark:border-red-900/60" : "dark:border-slate-700"}`}
              >
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <span>Tramo {numero}</span>
                  {completo && errores.length === 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/15 px-2 py-0.5 normal-case tracking-normal text-blue-600 dark:text-blue-300">
                      <FontAwesomeIcon icon={faCheck} className="h-2.5 w-2.5" /> Elegido
                    </span>
                  )}
                  {completo && errores.length > 0 && <span className="rounded-full bg-red-500/15 px-2 py-0.5 normal-case tracking-normal text-red-600 dark:text-red-300">Revisar</span>}
                  {!completo && t.desde && <span className="rounded-full bg-slate-500/15 px-2 py-0.5 normal-case tracking-normal">Falta el último día</span>}
                </div>
                {completo ? (
                  <>
                    <div className="mt-1 flex items-center gap-2">
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="text-[17px] font-semibold leading-snug text-slate-900 dark:text-slate-100">
                          {fechaDeTarjeta(t.desde)} → {fechaDeTarjeta(t.hasta)}
                        </p>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {contarDiasTramo(t, diasCorridos)} {contarDiasTramo(t, diasCorridos) === 1 ? "día" : "días"}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center">
                        {editar}
                        {borrar}
                      </div>
                    </div>
                    <p className="text-[13px] text-slate-500 dark:text-slate-400">{volvesEl(t.hasta)}</p>
                  </>
                ) : (
                  <div className="mt-2 flex items-center gap-2">
                    <button type="button" onClick={() => setCalendario({ tramo: i, modo: t.desde ? "end" : "start" })} className="flex min-w-0 flex-1 items-center justify-center gap-2 rounded-lg bg-blue-500 py-2.5 text-sm font-bold text-white shadow-lg shadow-blue-500/20 transition-all active:scale-[0.98]">
                      <FontAwesomeIcon icon={faCalendarAlt} />
                      {t.desde ? `Desde el ${fechaCorta(t.desde)}: elegí hasta cuándo` : "Elegí las fechas"}
                    </button>
                    {(t.desde || tramos.length > 1) && borrar}
                  </div>
                )}
                {errores.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs text-red-600 dark:text-red-400">
                    {errores.map((e) => (
                      <li key={e}>· {e}</li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}

          {puedeAgregarTramo({ tramos, faltan: avance.faltan, diasDisponibles: pantalla.diasDisponibles, minPorTramo: pantalla.minPorTramo }) && (
            <button type="button" onClick={agregarTramo} className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 py-3 text-sm font-bold text-slate-600 active:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:active:bg-slate-800">
              <FontAwesomeIcon icon={faPlus} /> Agregar tramo
            </button>
          )}

          {/*
            EL BOTÓN FIJO ABAJO, SOLO (28/11/2026, pedido del usuario): sin la caja que lo envolvía, pegado arriba de la
            barra de navegación. Azul, apagado mientras no se pueda (el motivo queda en el title).
          */}
          <div className="pointer-events-none fixed bottom-20 left-1/2 z-10 w-full -translate-x-1/2 px-4 pb-3 xl:w-1/2">
            <button type="button" disabled={!!motivo || enviando} onClick={proponer} title={motivo ?? undefined} className={`pointer-events-auto ${botonPrimario}`}>
              <FontAwesomeIcon icon={enviando ? faClock : faCheck} />
              {enviando ? "Enviando..." : "Enviar propuesta"}
            </button>
          </div>
        </div>
      )}

      {/* ───────── C: enviada, otorgada, asignada o vencida ───────── */}
      {paso === "C" && (
        <div className="space-y-3 px-4 pt-4">
          {(!soloPorFirmar || listaDeVacaciones) && (
          <div className={caja}>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{situacion.titulo}</p>
            {listaDeVacaciones}
            {situacion.clave === "vencida" && (
              <p className="mt-2 flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
                <FontAwesomeIcon icon={faClock} className="mt-0.5 shrink-0 text-amber-500" />
                <span>Pasó el {fechaCorta(c.fechaLimite)} sin elegir.</span>
              </p>
            )}
            {situacion.detalle && <p className="mt-3 text-sm text-slate-700 dark:text-slate-300">{situacion.detalle}</p>}
            {situacion.queSigue && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{situacion.queSigue}</p>}
          </div>
          )}

          {/* El aviso por escrito del otorgamiento, y su acuse. */}
          {situacion.clave === "otorgada" && inv.notificacion && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
              <p className="mb-1 text-xs font-bold uppercase tracking-wider">Aviso de otorgamiento</p>
              <p className="whitespace-pre-wrap">{inv.notificacion.texto}</p>
              {inv.notificacion.pdfUrls.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-3">
                  {inv.notificacion.pdfUrls.map((u, k) => (
                    <a key={k} href={getImageUrl(u)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-bold text-violet-700 dark:text-violet-300">
                      <FontAwesomeIcon icon={faFilePdf} /> Ver PDF{inv.notificacion!.pdfUrls.length > 1 ? ` ${k + 1}` : ""}
                    </a>
                  ))}
                </div>
              )}
              {inv.acuseOtorgamientoAt ? (
                <p className="mt-3 text-xs">
                  <FontAwesomeIcon icon={faCircleCheck} className="mr-1" />
                  Acusaste recibo el {new Date(inv.acuseOtorgamientoAt).toLocaleString("es-AR")}
                </p>
              ) : (
                <button type="button" disabled={enviando} onClick={() => accion(() => campaniasVacacionesAPI.acusarOtorgamiento(), "Registramos que recibiste el aviso.")} className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 py-2.5 text-sm font-bold text-white active:scale-[0.99] disabled:opacity-50">
                  <FontAwesomeIcon icon={faCheck} /> Recibí el aviso
                </button>
              )}
            </div>
          )}

          <MenuDeTarjetas opciones={[misSolicitudes, ...tarjetasDeAprobacion]} onElegir={elegir} />
        </div>
      )}

      {verInvitacion && <ModalInfo icono={faUmbrellaBeach} titulo={nombreDelPeriodo(c.nombre)} texto={parrafoDeInvitacion(pantalla)} onCerrar={() => setVerInvitacion(false)} />}

      {/* Ver la propuesta completa; se puede cancelar mientras nada esté aprobado, nunca editar. */}
      <VacationDetailModal
        vacation={detalle}
        profile={profile}
        isOpen={!!detalle}
        onClose={() => setDetalle(null)}
        cancelacion={{
          permitida: !!detalle && !inv.asignacion?.vacationId && ["pending", "pre_approved"].includes(detalle.status) && !datos.vacaciones.some((v) => ["approved", "delivered"].includes(v.status)),
          titulo: "¿Cancelar tu propuesta?",
          texto:
            (datos.vacaciones.length > 1 ? `Se cancelan los ${datos.vacaciones.length} tramos de tu propuesta y se te devuelven los días.` : "Se cancela tu propuesta y se te devuelven los días.") +
            (datos.diasParaLaFechaLimite >= 0 ? " Después podés volver a elegir tus fechas." : " Como ya pasó la fecha límite, la empresa te va a proponer unas fechas."),
          cancelar: async () => {
            setDatos(await campaniasVacacionesAPI.cancelarPropuesta());
            setEligiendo(false);
            await refrescarOcupadas();
          },
        }}
      />

      {/* El mismo calendario que «Mis Vacaciones»: sólo cambia qué días se pueden elegir y el tope del tramo. */}
      {calendario && tramos[calendario.tramo] && (
        <CalendarioVacaciones
          modo={calendario.modo}
          setModo={(m) => setCalendario(m ? { ...calendario, modo: m } : null)}
          desde={tramos[calendario.tramo].desde}
          hasta={tramos[calendario.tramo].hasta}
          onCambiar={(desde, hasta) => setTramos(tramos.map((x, k) => (k === calendario.tramo ? { desde, hasta } : x)))}
          disponibles={datos.diasDisponibles - tramos.reduce((s, t, k) => s + (k !== calendario.tramo && t.desde && t.hasta && t.hasta >= t.desde ? contarDiasTramo(t, diasCorridos) : 0), 0)}
          diasCorridos={diasCorridos}
          ocupadas={occupiedDates}
          pendientes={pendingDates || []}
          permitida={(f) => f >= desdeMinimo && f <= c.ventanaHasta && (!ventanaPersona || fechaPermitida(f, ventanaPersona))}
          textoVentana={`entre el ${fechaCorta(desdeMinimo)} y el ${fechaCorta(c.ventanaHasta)}${(c.anticipacionDias || 0) > 1 ? ` (con al menos ${c.anticipacionDias} días de anticipación)` : ""}`}
          mesInicial={desdeMinimo}
          diasDeInicio={c.diasDeInicio}
          feriados={c.feriados}
          minimo={minimoDelCalendario}
          modulo={c.minDiasPorTramo}
          errores={erroresDelCalendario}
          otrosTramos={[
            ...tramos.map((t, k) => ({ ...t, numero: numeroDelTramo(k) })).filter((_, k) => k !== calendario.tramo),
            // Lo ya propuesto y en juego (otro tramo con la propuesta enviada, 09/12/2026): sus días no se eligen de nuevo.
            ...datos.vacaciones.filter((v) => !["rejected", "cancelled"].includes(v.status)).map((v) => ({ desde: iso(v.startDate), hasta: iso(v.endDate), numero: 0 })),
          ]}
          onConfirmar={() => setCalendario(null)}
        />
      )}
    </div>
  );
}
