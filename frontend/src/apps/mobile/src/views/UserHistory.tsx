import { useEffect, useMemo, useState } from "react";
import { LoadingSpinner } from "../../../../components/ui/LoadingSpinner";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPlus, faUsers, faUserPlus, faBriefcase, faCalendarAlt, faLayerGroup, faIdCard, faFileContract, faClock, faTrash, faSpinner, faFilter, faXmark, faMagnifyingGlass } from "@fortawesome/free-solid-svg-icons";
import { useUserHistory } from "../hooks/useUserHistory";
import { useCargaProgresiva } from "../hooks/useCargaProgresiva";
import { ViewType } from "../types";
import { UserRegistrationModal } from "../components/UserRegistrationModal";
/*
  EL DETALLE ES EL MISMO QUE EN EL PANEL.

  Antes había uno propio de la app («Detalles del Alta») que mostraba otra cosa que lo cargado: el área
  salía de un campo que una solicitud nunca llena, la categoría aparecía hasta en un servicio —que no
  la tiene— y faltaban el tipo de contrato, la empresa, los días, las jornadas y los importes. Se
  reemplazó por el compartido: lo que se ve acá es exactamente lo que se pidió.
*/
import { SolicitudDetalleModal } from "../../../../components/solicitudes/SolicitudDetalleModal";
import { solicitudDesdeUser, useCatalogosDeSolicitudes } from "../../../../components/solicitudes/SolicitudesTable";
import { User, usersAPI } from "../../../../api/users";
import SectionHeader from "../components/SectionHeader";
import MenuDeTarjetas from "../components/MenuDeTarjetas";
import { contratosPorVencerAPI, ContratoPorVencer, DIAS_DE_AVISO_OPCIONES } from "../../../../api/contratosPorVencer";
import { PruebasQueTerminan } from "./PruebasPorVencer";
import { SugerenciaEscalera } from "../../../../components/contratos/SugerenciaEscalera";
import { sweetAlert } from "../utils/sweetAlert";
import AvisoNovedades from "../components/AvisoNovedades";
import { useNovedades } from "../hooks/useNovedades";
import { NOVEDADES_CONTRATACION } from "../../../../api/personnel";
import { useAuthStore } from "../../../../stores/authStore";
import { usePermisoInactivo } from "../../../../stores/permisosInactivosStore";
import { MOBILE_HIRING_TEMPLATES } from "../../../../utils/permisosMobile";
import ListaGrupos from "../components/plantillas/ListaGrupos";
import { ProveedorPlantillas } from "../components/plantillas/contexto";
import { CalificarModal } from "../../../../components/calificaciones/CalificarModal";
import { NuevaCalificacion } from "../../../../api/calificaciones";
import { invalidateRefCache } from "../../../../utils/refCache";

/*
  CÓMO SE MUESTRA EL ESTADO DE UNA SOLICITUD.

  Las mismas cuatro etiquetas y los mismos colores que el detalle y que el panel: una solicitud que
  acá dice APROBADA y allá PENDIENTE es una solicitud que nadie sabe en qué estado está.
*/
const ESTADOS_SOLICITUD: Record<string, { label: string; cls: string }> = {
  pendiente: { label: "PENDIENTE", cls: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400" },
  aprobada: { label: "APROBADA", cls: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" },
  rechazada: { label: "RECHAZADA", cls: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" },
  cancelada: { label: "CANCELADA", cls: "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300" },
};

/**
 * Con cuánta anticipación mirar los contratos por vencer, guardado EN ESTE TELÉFONO.
 *
 * Quien trabaja mirando 15 días no quiere volver a elegirlo cada vez que entra, y no es una
 * configuración de la empresa: es cómo mira esta persona. El `catch` es para el modo privado, donde
 * `localStorage` tira excepción: sin guardar, la pantalla sigue funcionando con el valor de siempre.
 */
/*
  POR DEFECTO, TODOS Y 30 DÍAS PARA CADA LADO (03/12/2026, pedido del usuario): vencidos en los últimos 30 y
  por vencer en los próximos 30. Antes abría en «Por vencer» a 7 días y casi siempre se veía vacío. La clave
  del teléfono cambió («:v2») para que el 7 que quedó guardado no tape el nuevo valor por defecto.
*/
const DIAS_POR_DEFECTO = DIAS_DE_AVISO_OPCIONES.includes(30) ? 30 : DIAS_DE_AVISO_OPCIONES[0];
const SENTIDO_POR_DEFECTO = "todos" as const;
const CLAVE_DIAS = "porVencer:dias:v2";
const leerDiasGuardados = (): number => {
  try {
    const guardado = Number(localStorage.getItem(CLAVE_DIAS));
    return DIAS_DE_AVISO_OPCIONES.includes(guardado) ? guardado : DIAS_POR_DEFECTO;
  } catch {
    return DIAS_POR_DEFECTO;
  }
};

interface UserHistoryProps {
  /** Con qué pestaña abre (al volver desde las pantallas de Plantillas). */
  pestanaInicial?: "historial" | "por_vencer" | "plantillas";
  onNavigate: (view: ViewType) => void;
  /** Adónde vuelve la flecha desde el menú (o desde Enviados, cuando no hay menú): «contratos» o el inicio. */
  volverA?: ViewType;
}

export default function UserHistory({ onNavigate, pestanaInicial, volverA = "contratos" }: UserHistoryProps) {
  const { users, loading, refetch } = useUserHistory();
  const [showRegistrationModal, setShowRegistrationModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  /** Los catálogos con los que el detalle resuelve rol empresa, categoría y trámite. */
  const catalogosSolicitudes = useCatalogosDeSolicitudes();
  const [cancelando, setCancelando] = useState(false);
  /** Qué solicitud se está borrando: la tarjeta se apaga mientras el server contesta. */
  const [borrando, setBorrando] = useState<string | null>(null);
  /** Qué solicitudes son nuevas (aviso sin leer) y cómo marcarlas leídas, de a una o todas. */
  const novedades = useNovedades(NOVEDADES_CONTRATACION);

  /* La pestaña Plantillas: mismo criterio que `App.tsx` (el permiso está Y no está marcado «en desarrollo»). */
  const { user: yo } = useAuthStore();
  const permisoInactivo = usePermisoInactivo();
  const puedePlantillas = (yo?.permissions || []).includes(MOBILE_HIRING_TEMPLATES) && !permisoInactivo(MOBILE_HIRING_TEMPLATES);
  /**
   * Borrar una APROBADA deshace la contratación. Se puede la PROPIA (la que pidió quien mira) o
   * cualquiera con `admin_users:view` — la misma regla que `permisoSobreSolicitudPropia` en el server.
   */
  const esAdminUsuarios = useAuthStore((s) => s.hasPermission)("admin_users:view");
  const puedeBorrar = (u: User) => {
    const creadaPor = (u.metadata as any)?.solicitudCreadaPor;
    return esAdminUsuarios || !creadaPor || String(creadaPor) === String(yo?.id || "");
  };

  /*
    POR VENCER: los contratos de la gente a cargo que terminan en la próxima semana, para renovarlos o
    dejarlos vencer. Qué entra y quién lo ve lo decide el server (`services/contratosPorVencer.ts`).
    Se piden al entrar y no al abrir la pestaña: el número va en la pestaña, y avisar es el punto.
  */
  /** «menu» = las tarjetas; las otras, adentro de una sección (la flecha vuelve al menú). */
  /*
    SIN MENÚ CUANDO SÓLO HAY «ENVIADOS» (17/12/2026, pedido del usuario: «en Contratos debe mostrar directamente las
    enviadas y el + para hacer una»). Sin «Plantilla de equipos», el menú tenía una sola tarjeta: se entra directo.
  */
  const soloEnviados = !puedePlantillas;
  const [pestana, setPestana] = useState<"menu" | "historial" | "por_vencer" | "plantillas">(pestanaInicial || (soloEnviados ? "historial" : "menu"));
  const SECCIONES: { id: "historial" | "por_vencer" | "plantillas"; label: string; icon: typeof faClock }[] = [
    // Orden de las tarjetas: Enviados y Vencimientos arriba (en fila), Plantilla de equipos debajo.
    { id: "historial", label: "Enviados", icon: faClock },
    { id: "por_vencer", label: "Renovaciones", icon: faCalendarAlt },
    // Tarjeta propia del permiso «Plantillas de equipo» (`dentroDe` Contratación).
    ...(puedePlantillas ? [{ id: "plantillas" as const, label: "Plantilla de equipos", icon: faLayerGroup }] : []),
  ];
  const [porVencer, setPorVencer] = useState<ContratoPorVencer[] | null>(null);
  const [procesando, setProcesando] = useState<string | null>(null);
  /** El contrato que se está renovando: abre el formulario de solicitud ya completo. */
  const [renovacion, setRenovacion] = useState<{ plantilla: any; userProjectId: string; fechaBajaContrato: string; indiceContrato: number } | null>(null);

  /*
    EL FILTRO: con cuánta anticipación, y qué tipos de contrato.

    Los DÍAS los resuelve el server —es otra lista, no un recorte de la que ya está— y quedan guardados
    en el teléfono. Los TIPOS se filtran acá, sobre lo que llegó, y las opciones salen de los contratos
    que hay: ofrecer tipos que no aparecen en ninguno es ofrecer listas vacías.
  */
  const [diasAviso, setDiasAviso] = useState<number>(leerDiasGuardados);
  const [tiposElegidos, setTiposElegidos] = useState<string[]>([]);
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);
  /*
    «YA VENCIDOS»: la misma lista mirando hacia atrás —los que terminaron en los últimos N días sin que
    nadie decidiera—. No se guarda en el teléfono: es una consulta puntual, y abrir la pestaña y ver
    vencidos en vez de lo que viene sería una sorpresa.

    «TODOS» (04/11/2026): las dos a la vez —vencidos en los últimos N días y por vencer en los próximos
    N—. El server no tiene ese modo: se piden las dos listas y se juntan. No se pisan (vencidos llega
    hasta ayer, por vencer arranca hoy), así que no hay duplicados. Orden: del más vencido al más lejano.
  */
  const [sentido, setSentido] = useState<"por_vencer" | "vencidos" | "todos">(SENTIDO_POR_DEFECTO);
  const vencidos = sentido === "vencidos";
  const todos = sentido === "todos";

  const cargarPorVencer = (dias: number = diasAviso, s: typeof sentido = sentido) => {
    const pedidos = s === "todos" ? [contratosPorVencerAPI.listar(dias, true), contratosPorVencerAPI.listar(dias, false)] : [contratosPorVencerAPI.listar(dias, s === "vencidos")];
    return Promise.all(pedidos)
      .then((listas) => listas.flat().sort((a, b) => a.diasRestantes - b.diasRestantes))
      .catch(() => [] as ContratoPorVencer[]);
  };
  useEffect(() => {
    // Sólo en Vencimientos (30/11/2026): su tarjeta pasó a Contratos y acá ya no hay número que mostrar.
    if (pestana !== "por_vencer") return;
    let vigente = true; // cambiar el filtro rápido no tiene que dejar ganar a la respuesta vieja
    setPorVencer(null);
    cargarPorVencer(diasAviso, sentido).then((l) => vigente && setPorVencer(l));
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diasAviso, sentido, pestana]);

  const cambiarDias = (dias: number) => {
    setDiasAviso(dias);
    try {
      localStorage.setItem(CLAVE_DIAS, String(dias));
    } catch {
      /* sin guardar, la pantalla sigue andando */
    }
  };
  const alternarTipo = (tipo: string) => setTiposElegidos((prev) => (prev.includes(tipo) ? prev.filter((x) => x !== tipo) : [...prev, tipo]));

  const tipoDe = (c: ContratoPorVencer) => c.contrato || "Sin tipo";
  const cuentaPorTipo = new Map<string, number>();
  (porVencer || []).forEach((c) => cuentaPorTipo.set(tipoDe(c), (cuentaPorTipo.get(tipoDe(c)) || 0) + 1));
  const tiposDisponibles = [...cuentaPorTipo.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  /*
    BUSCADOR Y FILTROS DE VENCIMIENTOS (04/11/2026), con la misma UI que el Historial. El buscador mira
    lo que muestra la tarjeta —persona, cliente y proyecto, área, turno, rol, contrato, horario—; CUIL no,
    porque el server no lo manda en esta lista. Proyecto y área se ofrecen sólo si hay más de uno: con un
    único valor, filtrar por él no cambia nada.
  */
  const [vBusqueda, setVBusqueda] = useState("");
  const [proyectosElegidos, setProyectosElegidos] = useState<string[]>([]);
  const [areasElegidas, setAreasElegidas] = useState<string[]>([]);
  const [soloRechazadas, setSoloRechazadas] = useState(false);
  const proyectoDe = (c: ContratoPorVencer) => (c.clienteNombre ? `${c.clienteNombre} | ${c.proyectoNombre}` : c.proyectoNombre || "Sin proyecto");
  const areaDe = (c: ContratoPorVencer) => c.areaNombre || "Sin área";
  const contarPor = (f: (c: ContratoPorVencer) => string) => {
    const m = new Map<string, number>();
    (porVencer || []).forEach((c) => m.set(f(c), (m.get(f(c)) || 0) + 1));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  };
  const proyectosDisponibles = contarPor(proyectoDe);
  const areasDisponibles = contarPor(areaDe);
  const cantidadRechazadas = (porVencer || []).filter((c) => c.renovacionRechazada).length;
  const alternarEn = (set: React.Dispatch<React.SetStateAction<string[]>>) => (v: string) => set((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]));
  const alternarProyecto = alternarEn(setProyectosElegidos);
  const alternarArea = alternarEn(setAreasElegidas);
  const sinTildes = (t: unknown) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const vTerminos = sinTildes(vBusqueda).split(/\s+/).filter(Boolean);
  const porVencerVisibles = (porVencer || []).filter((c) => {
    if (tiposElegidos.length > 0 && !tiposElegidos.includes(tipoDe(c))) return false;
    if (proyectosElegidos.length > 0 && !proyectosElegidos.includes(proyectoDe(c))) return false;
    if (areasElegidas.length > 0 && !areasElegidas.includes(areaDe(c))) return false;
    if (soloRechazadas && !c.renovacionRechazada) return false;
    if (vTerminos.length === 0) return true;
    const texto = sinTildes([c.nombre, c.clienteNombre, c.proyectoNombre, c.areaNombre, c.turnoNombre, c.rolFrame, c.contrato, c.horario, c.renovacionRechazada ? "rechazada" : ""].join(" "));
    return vTerminos.every((t) => texto.includes(t));
  });
  // Scroll infinito: 20 tarjetas y 20 más al llegar al final. Buscar o filtrar vuelve a las primeras.
  const { visibles: porVencerEnPantalla, hayMas: hayMasPorVencer, centinela: centinelaPorVencer } = useCargaProgresiva(
    porVencerVisibles,
    [vBusqueda, tiposElegidos, proyectosElegidos, areasElegidas, soloRechazadas, diasAviso, sentido].join("|"),
  );
  const cantidadFiltros = tiposElegidos.length + proyectosElegidos.length + areasElegidas.length + (soloRechazadas ? 1 : 0) + (diasAviso === DIAS_POR_DEFECTO ? 0 : 1) + (sentido !== SENTIDO_POR_DEFECTO ? 1 : 0);
  /** Filtros que recortan lo que llegó (no los días ni «vencidos», que piden otra lista al server). */
  const recortaLista = vTerminos.length > 0 || tiposElegidos.length + proyectosElegidos.length + areasElegidas.length > 0 || soloRechazadas;
  const rangoTexto = todos ? `los últimos y los próximos ${diasAviso} días` : vencidos ? `los últimos ${diasAviso} días` : `los próximos ${diasAviso} días`;

  /*
    Un contrato no tiene `_id` propio: lo nombran su asignación, su fecha de baja y SU POSICIÓN en el
    array de contratos.

    La posición hace falta de verdad: en la base hay 515 asignaciones con más de un contrato que
    termina el mismo día. Sin ella, dos filas distintas compartían clave —React avisaba— y, peor,
    decidir sobre una sacaba de la lista a las dos y guardaba una sola decisión.
  */
  const claveDe = (c: ContratoPorVencer) => `${c.userProjectId}::${c.fechaBaja}::${c.indice}`;

  /**
   * LA CLAVE DE REACT, que además tiene que ser única AUNQUE EL SERVER NO MANDE LA POSICIÓN.
   *
   * Un server que todavía no la manda deja `indice` en `undefined`, y entonces `claveDe` vuelve a ser
   * (asignación, fecha) — que es justamente lo que se repite. La posición en la lista la desempata.
   *
   * Va sólo en la clave y NO en `claveDe`: eso es la identidad del contrato, y la posición en una
   * lista filtrada no lo es. Mezclarlas haría que decidir sobre una fila actuara sobre otra cuando
   * el filtro de tipos cambia el orden.
   */
  const claveDeReact = (c: ContratoPorVencer, posicion: number) => (c.indice === undefined || c.indice === null ? `${claveDe(c)}::#${posicion}` : claveDe(c));
  const fechaCorta = (f: string) => {
    const [y, m, d] = String(f || "").slice(0, 10).split("-");
    return y && m && d ? `${d}/${m}/${y.slice(2)}` : f || "—";
  };
  const textoVence = (dias: number) => (dias < -1 ? `Venció hace ${-dias} días` : dias === -1 ? "Venció ayer" : dias === 0 ? "Vence hoy" : dias === 1 ? "Vence mañana" : `Vence en ${dias} días`);

  /*
    DECIDIR ES CALIFICAR: tanto Renovar como Dejar vencer piden primero calificar la actuación de la
    persona en ese contrato (estrellas obligatorias, comentario opcional). El modal ES la confirmación:
    con «Dejar vencer» se guardan juntas la decisión y la calificación; con «Renovar» se guarda la
    calificación y recién ahí se abre el formulario de la renovación.
  */
  /*
    «pedir» (17/12/2026): el SUPERVISOR (áreas/turnos, `motivo: "coordina"`) no manda la renovación, la pide; el
    coordinador del proyecto la completa y la manda desde Aprobaciones › Vencimientos. Ver el server.
  */
  const [calificando, setCalificando] = useState<{ contrato: ContratoPorVencer; decision: "renovar" | "dejar_vencer" | "pedir" | "pedir_no_renovar" } | null>(null);

  const renovar = (c: ContratoPorVencer) => setCalificando({ contrato: c, decision: c.motivo === "coordina" ? "pedir" : "renovar" });
  const dejarVencer = (c: ContratoPorVencer) => setCalificando({ contrato: c, decision: "dejar_vencer" });
  /** 18/12/2026: el supervisor también puede sugerir NO renovar; lo decide el coordinador del proyecto. */
  const noRenovar = (c: ContratoPorVencer) => setCalificando({ contrato: c, decision: "pedir_no_renovar" });

  /** El supervisor cancela la solicitud que mandó: el contrato vuelve a quedar como estaba. */
  const cancelarPedido = async (c: ContratoPorVencer) => {
    const r = await sweetAlert.confirm("Cancelar la solicitud", `La renovación de ${c.nombre} deja de esperar al coordinador y vuelve a tu bandeja.`, "Cancelar solicitud", "Volver");
    if (!r.isConfirmed) return;
    setProcesando(claveDe(c));
    try {
      await contratosPorVencerAPI.cancelarPedido(c);
      cargarPorVencer().then(setPorVencer);
    } catch (e: any) {
      sweetAlert.error("No se pudo cancelar", e?.response?.data?.error || "Probá de nuevo en un momento.");
    } finally {
      setProcesando(null);
    }
  };

  /** Tira error para que el modal quede abierto y lo muestre. */
  const confirmarCalificacion = async (calificacion: NuevaCalificacion, nota?: string) => {
    if (!calificando) return;
    const { contrato: c, decision } = calificando;
    if (decision === "pedir" || decision === "pedir_no_renovar") {
      const noRenueva = decision === "pedir_no_renovar";
      setProcesando(claveDe(c));
      try {
        await contratosPorVencerAPI.pedirRenovacion(c, calificacion, noRenueva ? "no_renovar" : "renovar", nota || "");
        setCalificando(null);
        cargarPorVencer().then(setPorVencer);
        sweetAlert.success("Solicitud enviada", noRenueva ? "El coordinador del proyecto decide si el contrato termina en su fecha." : "El coordinador del proyecto la completa y la manda.");
      } finally {
        setProcesando(null);
      }
      return;
    }
    if (decision === "renovar") {
      await contratosPorVencerAPI.calificar(c, calificacion);
      setCalificando(null);
      setEditingUser(null);
      setRenovacion({ plantilla: c.plantilla, userProjectId: c.userProjectId, fechaBajaContrato: c.fechaBaja, indiceContrato: c.indice });
      setShowRegistrationModal(true);
      return;
    }
    setProcesando(claveDe(c));
    try {
      await contratosPorVencerAPI.dejarVencer(c, calificacion);
      setCalificando(null);
      setPorVencer((prev) => (prev || []).filter((x) => claveDe(x) !== claveDe(c)));
      sweetAlert.success("Listo", "El contrato va a terminar en su fecha.");
    } finally {
      setProcesando(null);
    }
  };

  /** Un botón de opción de los modales de filtro (Historial y Vencimientos usan el mismo). */
  const claseChip = (activo: boolean) => `inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors ${activo ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 text-slate-700 dark:border-slate-600 dark:text-slate-200"}`;
  /** Una etiqueta de filtro puesto, con su ✕ para sacarlo. */
  const badgeFiltro = (texto: string, quitar: () => void) => (
    <span key={texto} className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/40 bg-blue-500/15 py-1 pl-3 pr-1.5 text-xs font-semibold text-blue-600 dark:text-blue-300">
      {texto}
      <button type="button" onClick={quitar} aria-label={`Quitar ${texto}`} className="flex h-4 w-4 items-center justify-center rounded-full transition-colors hover:bg-blue-500/25">
        <FontAwesomeIcon icon={faXmark} className="h-2.5 w-2.5" />
      </button>
    </span>
  );

  /*
    Pegada debajo del encabezado y con el mismo ancho, botones y espaciado que la del Historial
    (SectionHeader mide 73px). -mx-4/px-4: el fondo tapa de borde a borde la lista, que va en px-4.
  */
  const barraDeFiltros = (
    <>
      <div className="sticky top-[73px] z-20 -mx-4 space-y-2 bg-slate-50/90 px-4 py-2 backdrop-blur-sm dark:bg-slate-900/90">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <FontAwesomeIcon icon={faMagnifyingGlass} className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={vBusqueda}
              onChange={(e) => setVBusqueda(e.target.value)}
              placeholder="Buscar por nombre, proyecto, área, rol o contrato…"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-100"
            />
            {vBusqueda && (
              <button type="button" onClick={() => setVBusqueda("")} aria-label="Borrar búsqueda" className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400">
                <FontAwesomeIcon icon={faXmark} className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setFiltrosAbiertos(true)}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <FontAwesomeIcon icon={faFilter} className="h-3 w-3" />
            Filtrar{cantidadFiltros ? <span className="text-blue-600 dark:text-blue-400">({cantidadFiltros})</span> : null}
          </button>
        </div>
        {/* Qué filtros están puestos, con su ✕: «Filtrar (2)» avisa que hay, pero no cuáles. */}
        {cantidadFiltros > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {sentido !== SENTIDO_POR_DEFECTO && badgeFiltro(vencidos ? "Ya vencidos" : "Sólo por vencer", () => setSentido(SENTIDO_POR_DEFECTO))}
            {diasAviso !== DIAS_POR_DEFECTO && badgeFiltro(todos ? `± ${diasAviso} días` : vencidos ? `Últimos ${diasAviso} días` : `Vencen en ${diasAviso} días`, () => cambiarDias(DIAS_POR_DEFECTO))}
            {soloRechazadas && badgeFiltro("Renovación rechazada", () => setSoloRechazadas(false))}
            {proyectosElegidos.map((t) => badgeFiltro(t, () => alternarProyecto(t)))}
            {areasElegidas.map((t) => badgeFiltro(t, () => alternarArea(t)))}
            {tiposElegidos.map((t) => badgeFiltro(t, () => alternarTipo(t)))}
          </div>
        )}
      </div>
      <p className="px-1 text-xs text-slate-500 dark:text-slate-400">
        {porVencer && recortaLista ? `${porVencerVisibles.length} de ${porVencer.length} · ${rangoTexto}` : todos ? `Vencidos y por vencer · ${diasAviso} días para cada lado` : vencidos ? `Vencidos en los últimos ${diasAviso} días` : `Vencen en los próximos ${diasAviso} días`}
      </p>
    </>
  );

  const renderPorVencer = () => {
    if (porVencer === null)
      return (
        <LoadingSpinner message="Cargando datos..." />
      );
    // La barra va SIEMPRE, también sin resultados: si no hay nada en 7 días, mirar 15 es lo que sigue.
    if (porVencer.length === 0)
      return (
        <div className="space-y-3">
          {barraDeFiltros}
          <div className="flex flex-col items-center justify-center rounded-xl border bg-slate-50 p-10 text-center dark:bg-slate-800/50">
            {/* Contrato con reloj: lo que se muestra acá son contratos a los que se les acaba el tiempo. */}
            <div className="relative mb-3">
              <FontAwesomeIcon icon={faFileContract} className="w-10 h-10 text-slate-300" />
              <span className="absolute -bottom-1 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-slate-50 dark:bg-slate-800">
                <FontAwesomeIcon icon={faClock} className="w-3.5 h-3.5 text-amber-500" />
              </span>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">{todos ? "No hay contratos vencidos ni por vencer" : vencidos ? "No hay contratos vencidos sin decidir" : "No hay contratos por vencer"}</p>
            <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
              {todos ? `Acá aparecen los contratos de tu gente que terminaron en los últimos ${diasAviso} días sin decidir y los que terminan en los próximos ${diasAviso}.` : vencidos ? `Acá aparecen los contratos de tu gente que terminaron en los últimos ${diasAviso} días sin que nadie decidiera si se renuevan.` : `Acá aparecen los contratos de tu gente que terminan en los próximos ${diasAviso} días.`} Con «Filtrar» podés mirar más lejos.
            </p>
          </div>
        </div>
      );
    if (porVencerVisibles.length === 0)
      return (
        <div className="space-y-3">
          {barraDeFiltros}
          <p className="rounded-xl border p-6 text-center text-sm text-slate-500 dark:border-slate-700">Ningún contrato que {todos ? "vence o venció en" : vencidos ? "venció en" : "vence en"} {rangoTexto} coincide con la búsqueda o los filtros.</p>
        </div>
      );
    return (
      <div className="space-y-3">
        {barraDeFiltros}
        {porVencerEnPantalla.map((c, posicion) => {
          const clave = claveDe(c);
          // El server lo decide (con el preaviso largo, los de más de un mes son urgentes desde los 30 días); un server viejo no lo manda.
          const urgente = c.urgente ?? c.diasRestantes <= 2;
          return (
            <div key={claveDeReact(c, posicion)} className="bg-white border dark:border-slate-700 dark:bg-slate-900/70 rounded-xl p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="font-bold text-slate-900 dark:text-slate-100 truncate">{c.nombre}</h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{c.clienteNombre ? `${c.clienteNombre} | ${c.proyectoNombre}` : c.proyectoNombre}</p>
                </div>
                <span className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-bold uppercase whitespace-nowrap ${urgente ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"}`}>{textoVence(c.diasRestantes)}</span>
              </div>

              <div className="grid grid-cols-2 gap-2 mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                <div className="flex items-center gap-1.5 min-w-0">
                  <FontAwesomeIcon icon={faLayerGroup} className="w-3 h-3 opacity-70 text-primary" />
                  <span className="truncate">{[c.areaNombre, c.turnoNombre].filter(Boolean).join(" · ") || "Sin área"}</span>
                </div>
                <div className="flex items-center gap-1.5 min-w-0">
                  <FontAwesomeIcon icon={faIdCard} className="w-3 h-3 opacity-70 text-primary" />
                  <span className="truncate">{c.rolFrame || "Sin rol"}</span>
                </div>
                <div className="flex items-center gap-1.5 min-w-0">
                  <FontAwesomeIcon icon={faBriefcase} className="w-3 h-3 opacity-70 text-primary" />
                  <span className="truncate">{c.contrato || "Sin contrato"}</span>
                </div>
                <div className="flex items-center gap-1.5 min-w-0">
                  <FontAwesomeIcon icon={faCalendarAlt} className="w-3 h-3 opacity-70 text-primary" />
                  <span className="truncate">
                    {fechaCorta(c.fechaAlta)} → {fechaCorta(c.fechaBaja)}
                  </span>
                </div>
              </div>

              {c.pedidoRechazado ? (
                <p className="mt-2 text-[11px] font-medium text-red-600 dark:text-red-400">
                  {c.pedidoRechazado.porNombre || "El coordinador"} rechazó {c.pedidoRechazado.pedido === "no_renovar" ? "no renovar" : "el pedido de renovación"}{c.pedidoRechazado.motivo ? `: ${c.pedidoRechazado.motivo}` : "."}
                </p>
              ) : (
                c.renovacionRechazada && <p className="mt-2 text-[11px] font-medium text-red-600 dark:text-red-400">Ya se pidió la renovación y la rechazaron o cancelaron.</p>
              )}
              {/* Pedida por un supervisor (17/12/2026): espera al coordinador del proyecto. */}
              {c.renovacionPedida && c.motivo !== "coordina" && (
                <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-700 dark:bg-amber-900/20 dark:text-amber-400">
                  {c.renovacionPedida.pedido === "no_renovar" ? "Sugieren no renovar" : "Renovación pedida"}
                  {c.renovacionPedida.porNombre ? ` por ${c.renovacionPedida.porNombre}` : ""}
                  {c.renovacionPedida.el ? ` el ${fechaCorta(c.renovacionPedida.el)}` : ""} · {c.renovacionPedida.pedido === "no_renovar" ? "lo resolvés desde Aprobaciones" : "la podés completar y mandar desde acá o desde Aprobaciones"}
                  {c.renovacionPedida.comentario && <span className="mt-0.5 block font-normal italic">«{c.renovacionPedida.comentario}»</span>}
                </p>
              )}
              {/* La escalera de contratación (29/11/2026): qué plazo conviene para la renovación y por qué; en rojo, el umbral de 24 meses. */}
              {/* El supervisor no ve la sugerencia (17/12/2026, pedido del usuario): el plazo lo decide el coordinador al completarla. */}
              {c.sugerencia && c.motivo !== "coordina" && <SugerenciaEscalera s={c.sugerencia} className="mt-3" />}

              {/*
                SUPERVISOR (17/12/2026, pedido del usuario): «Renovar» manda la solicitud al coordinador del proyecto; desde el
                18/12 también «No renovar», que se la sugiere. Las dos con comentario opcional para el coordinador. Enviada, la
                tarjeta lo dice y se puede cancelar: vuelve a quedar como estaba.
              */}
              {c.motivo === "coordina" &&
                (c.renovacionPedida ? (
                  <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2 dark:bg-emerald-900/20">
                    <span className="min-w-0 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                      {c.renovacionPedida.pedido === "no_renovar" ? "No renovar sugerido" : "Solicitud enviada"}
                      {c.renovacionPedida.el ? ` · ${fechaCorta(c.renovacionPedida.el)}` : ""}
                      {c.renovacionPedida.comentario && <span className="block truncate font-normal italic">«{c.renovacionPedida.comentario}»</span>}
                    </span>
                    <button type="button" onClick={() => void cancelarPedido(c)} disabled={procesando === clave} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-600 active:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-400">
                      {procesando === clave ? "Cancelando..." : "Cancelar"}
                    </button>
                  </div>
                ) : (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => noRenovar(c)} disabled={procesando === clave} className="rounded-lg border border-slate-200 py-2 text-xs font-bold text-slate-600 active:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:active:bg-slate-800">
                      No renovar
                    </button>
                    <button type="button" onClick={() => renovar(c)} disabled={procesando === clave} className="rounded-lg bg-emerald-600 py-2 text-xs font-bold text-white active:bg-emerald-700 disabled:opacity-50">
                      {procesando === clave ? "Enviando..." : "Renovar"}
                    </button>
                  </div>
                ))}

              {/* El supervisor que ya pidió la renovación no tiene nada más que hacer: espera al coordinador. */}
              {c.motivo !== "coordina" && (
              <div className="grid grid-cols-2 gap-2 mt-3">
                <button type="button" onClick={() => dejarVencer(c)} disabled={procesando === clave} className="rounded-lg border border-slate-200 dark:border-slate-700 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 active:bg-slate-50 dark:active:bg-slate-800 disabled:opacity-50">
                  {procesando === clave ? "Guardando..." : "Dejar vencer"}
                </button>
                <button type="button" onClick={() => renovar(c)} disabled={procesando === clave} className="rounded-lg bg-emerald-600 py-2 text-xs font-bold text-white active:bg-emerald-700 disabled:opacity-50">
                  Renovar
                </button>
              </div>
              )}
            </div>
          );
        })}
        {hayMasPorVencer && (
          <div ref={centinelaPorVencer} className="py-4">
            <LoadingSpinner naked size="sm" className="mx-auto text-slate-400" />
          </div>
        )}
      </div>
    );
  };

  /*
    LAS SOLICITUDES DE UN MISMO LOTE (contratación de una plantilla de equipo) VAN JUNTAS, bajo el nombre
    del equipo y cerradas: veinte tarjetas iguales una debajo de otra no se leen. Se abren tocándolas.
  */
  const [lotesAbiertos, setLotesAbiertos] = useState<Set<string>>(new Set());
  /*
    BUSCADOR DEL HISTORIAL (02/11/2026): por nombre, email, CUIL, tipo de contrato, estado o nombre del
    equipo, sin tildes ni mayúsculas. Busca en todo el historial (el hook lo trae entero). Mientras se
    busca, los equipos con coincidencias se muestran abiertos y sólo con las que coinciden.
  */
  const [busqueda, setBusqueda] = useState("");
  /*
    FILTROS DEL HISTORIAL (02/11/2026), en el mismo modal que «Por vencer»: estado, renovación, tipo de
    contrato y cuándo se pidió. Se combinan con el buscador.
  */
  const [hEstados, setHEstados] = useState<string[]>([]);
  const [hRenovacion, setHRenovacion] = useState<"todas" | "si" | "no">("todas");
  const [hTipos, setHTipos] = useState<string[]>([]);
  const [hDias, setHDias] = useState<number>(0);
  const [hFiltrosAbiertos, setHFiltrosAbiertos] = useState(false);
  const estadoDeSolicitud = (u: User) => {
    const m: any = u.metadata || {};
    return String(m.solicitudStatus || (m.isSolicitud ? "pendiente" : "aprobada"));
  };
  const tipoDeSolicitud = (u: User) => String((u.metadata as any)?.nombre_contrato || "").trim() || "Sin tipo";
  const pasaFiltros = (u: User) => {
    const m: any = u.metadata || {};
    if (hEstados.length && !hEstados.includes(estadoDeSolicitud(u))) return false;
    if (hRenovacion !== "todas" && !!m.esRenovacion !== (hRenovacion === "si")) return false;
    if (hTipos.length && !hTipos.includes(tipoDeSolicitud(u))) return false;
    if (hDias && (!u.createdAt || Date.now() - new Date(u.createdAt).getTime() > hDias * 86_400_000)) return false;
    return true;
  };
  const alternar = (lista: string[], v: string) => (lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]);
  const hCantidadFiltros = hEstados.length + hTipos.length + (hRenovacion !== "todas" ? 1 : 0) + (hDias ? 1 : 0);
  const limpiarFiltrosHistorial = () => {
    setHEstados([]);
    setHRenovacion("todas");
    setHTipos([]);
    setHDias(0);
  };
  const normalizar = (t: unknown) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const terminos = normalizar(busqueda).split(/\s+/).filter(Boolean);
  const coincide = (u: User) => {
    if (terminos.length === 0) return true;
    const m: any = u.metadata || {};
    const texto = normalizar(
      [m.fullName, u.firstName, u.lastName, u.email, m.cuit, String(m.cuit || "").replace(/\D/g, ""), m.nombre_contrato, m.schedule, m.loteNombre, m.solicitudStatus || (m.isSolicitud ? "pendiente" : "aprobada"), m.esRenovacion ? "renovacion" : ""].join(" "),
    );
    return terminos.every((t) => texto.includes(t));
  };
  type Entrada = { tipo: "sola"; user: User } | { tipo: "lote"; loteId: string; nombre: string; users: User[] };
  const entradasHistorial = useMemo<Entrada[]>(() => {
    const out: Entrada[] = [];
    const lotes = new Map<string, Extract<Entrada, { tipo: "lote" }>>();
    for (const u of users) {
      if (!coincide(u) || !pasaFiltros(u)) continue;
      const m: any = u.metadata || {};
      const loteId = m.loteId ? String(m.loteId) : "";
      if (!loteId) {
        out.push({ tipo: "sola", user: u });
        continue;
      }
      let g = lotes.get(loteId);
      if (!g) {
        g = { tipo: "lote", loteId, nombre: m.loteNombre || "Equipo", users: [] };
        lotes.set(loteId, g);
        out.push(g);
      }
      g.users.push(u);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [users, busqueda, hEstados, hRenovacion, hTipos, hDias]);
  const resumenEstados = (lista: User[]) => {
    const cuenta = new Map<string, number>();
    for (const u of lista) {
      const m: any = u.metadata || {};
      const k = String(m.solicitudStatus || (m.isSolicitud ? "pendiente" : "aprobada"));
      cuenta.set(k, (cuenta.get(k) || 0) + 1);
    }
    return [...cuenta.entries()].map(([k, n]) => `${n} ${(ESTADOS_SOLICITUD[k]?.label || k).toLowerCase()}`).join(" · ");
  };

  const tarjeta = (user: User) => {
    const meta: any = user.metadata || {};
    const displayName = meta.fullName || `${user.firstName} ${user.lastName}`.trim();
    // Fallback para las solicitudes anteriores al campo `solicitudStatus`, igual que en el detalle.
    const estadoClave = String(meta.solicitudStatus || (meta.isSolicitud ? "pendiente" : "aprobada"));
    const estado = ESTADOS_SOLICITUD[estadoClave] || ESTADOS_SOLICITUD.pendiente;
    const periodo = [fechaCorta(meta.startDate), meta.dueDate ? fechaCorta(meta.dueDate) : "indeterminado"].join(" → ");
    /*
      APROBADA, PERO NO COMO LA PEDISTE.

      Quien aprueba muchas veces corrige algo antes de guardar. Sin decirlo en la tarjeta, la
      solicitud se ve igual que una que salió tal cual y nadie la abre: el cambio —y lo que
      quien aprobó dejó explicado— no lo lee nunca, y el mismo error se carga de nuevo.
    */
    const revision: any = meta.solicitudRevision || null;
    /** Se rechazó, se corrigió y volvió a la bandeja (ver `solicitudReenviada`). */
    const reenviada: any = meta.solicitudReenviada?.el ? meta.solicitudReenviada : null;
    const cantidadDeCambios = revision?.cambios?.length || 0;
    const hayRevision = cantidadDeCambios > 0 || !!revision?.comentario;

    return (
      <div
        key={user._id}
        onClick={() => {
          setSelectedUser(user);
          setShowDetailModal(true);
          // Abrirla ES mirarla: queda leído su aviso y no el de las otras.
          void novedades.marcarLeido(user._id);
        }}
        className={`relative bg-white border dark:border-slate-700 dark:bg-slate-900/70 rounded-xl p-4 shadow-sm active:bg-slate-50 dark:active:bg-slate-800 transition-colors cursor-pointer ${borrando === user._id ? "opacity-50" : ""}`}
      >
        <div className="flex items-start gap-3 mb-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-bold text-slate-900 dark:text-slate-100 truncate">{displayName}</h4>
              <div className="flex shrink-0 items-center gap-1">
                {/* Sin tag «Nueva» (pedido del 18/10/2026): lo que importa es el estado (aprobada/rechazada); lo no leído lo cuenta el banner y se marca al abrir. */}
                {/* Renueva un contrato que vencía: no es un ingreso nuevo. */}
                {meta.esRenovacion && <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">Renovación</span>}
                {/* Ya se corrigió después de un rechazo: la que está esperando es la corregida. */}
                {reenviada && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300">
                    Corregida{(reenviada.veces || 1) > 1 ? ` ×${reenviada.veces}` : ""}
                  </span>
                )}
                {/* Se aprobó con correcciones: el detalle dice cuáles y por qué (ver `solicitudRevision`). */}
                {hayRevision && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
                    {cantidadDeCambios > 0 ? `${cantidadDeCambios} ${cantidadDeCambios === 1 ? "cambio" : "cambios"}` : "Comentario"}
                  </span>
                )}
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${estado.cls}`}>{estado.label}</span>
              </div>
            </div>
            {/* El período pedido: es lo que distingue una solicitud de otra de la misma persona. */}
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              <FontAwesomeIcon icon={faCalendarAlt} className="w-3 h-3 opacity-70" />
              <span className="truncate">{periodo}</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pr-10 pt-2 dark:border-slate-800">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <FontAwesomeIcon icon={faFileContract} className="w-3 h-3 opacity-70 text-primary" />
            <span className="truncate">{meta.nombre_contrato || "Sin tipo de contrato"}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <FontAwesomeIcon icon={faClock} className="w-3 h-3 opacity-70 text-primary" />
            <span className="truncate">{meta.schedule || "Sin horario"}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <FontAwesomeIcon icon={faCalendarAlt} className="w-3 h-3 opacity-70 text-primary" />
            <span>Solicitado: {new Date(user.createdAt).toLocaleDateString("es-ES")}</span>
          </div>
        </div>

        {/*
          BORRAR LA SOLICITUD.

          Para lo que no aporta historial —una prueba, una cargada dos veces—: lo que sí se
          pidió y se dio de baja se cancela, y queda registrado como cancelado. Una aprobada se
          borra con su contrato: la propia, o cualquiera con permiso de admin.
        */}
        {/* Una aprobada también se borra (deshace su contrato), pero sólo la propia o con permiso de admin. */}
        {(estadoClave !== "aprobada" || puedeBorrar(user)) && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void borrarSolicitud(user);
          }}
          disabled={borrando === user._id}
          aria-label={`Borrar la solicitud de ${displayName}`}
          title="Borrar la solicitud"
          className="absolute bottom-3 right-3 flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-400 transition-colors active:scale-95 disabled:opacity-50 dark:border-slate-700 dark:text-slate-500"
        >
          <FontAwesomeIcon icon={borrando === user._id ? faSpinner : faTrash} className={`h-3.5 w-3.5 ${borrando === user._id ? "animate-spin" : ""}`} />
        </button>
        )}
      </div>
    );
  };

  /*
    CANCELAR LA SOLICITUD: la da de baja quien la pidió, mientras nadie la decidió todavía.

    NO SE BORRA: queda con estado «cancelada», para que el historial diga que se pidió y se dio de baja
    —y no que nunca existió—.
  */
  const cancelarSolicitud = async () => {
    if (!selectedUser) return;
    const nombre = selectedUser.metadata?.fullName || `${selectedUser.firstName || ""} ${selectedUser.lastName || ""}`.trim();
    const r: any = await sweetAlert.confirm("¿Cancelar la solicitud?", `La solicitud de ${nombre} queda cancelada y no se va a aprobar.`, "Sí, cancelar", "No");
    if (!(r === true || r?.isConfirmed)) return;
    setCancelando(true);
    try {
      await usersAPI.setSolicitudStatus(selectedUser._id, "cancelada");
      sweetAlert.success("Solicitud cancelada", "Quedó registrada como cancelada.");
      setShowDetailModal(false);
      setSelectedUser(null);
      refetch();
    } catch (e: any) {
      sweetAlert.error("No se pudo cancelar", e?.response?.data?.error || "Probá de nuevo en un momento.");
    } finally {
      setCancelando(false);
    }
  };

  /*
    BORRAR LA SOLICITUD, que es distinto de cancelarla.

    Cancelar la deja registrada como cancelada —hubo un pedido y se dio de baja—. Borrar es para lo que
    no aporta historial: una prueba, una cargada dos veces. El server no deja borrar una aprobada y, si
    era una renovación, al borrarla el contrato vuelve a «Vencimientos» para decidirlo de nuevo.
  */
  const borrarSolicitud = async (user: User) => {
    const nombre = user.metadata?.fullName || `${user.firstName || ""} ${user.lastName || ""}`.trim();
    const aprobada = String((user.metadata as any)?.solicitudStatus || ((user.metadata as any)?.isSolicitud ? "pendiente" : "aprobada")) === "aprobada";
    const r: any = aprobada
      ? await sweetAlert.confirm(
          "¿Borrar la solicitud aprobada?",
          `Se borra la solicitud de ${nombre} y el contrato que creó al aprobarse. Si ya la diste de alta en ARCA, hay que darla de baja allá a mano. ${nombre} sigue como usuario. No se puede deshacer.`,
          "Borrar",
          "Cancelar",
        )
      : await sweetAlert.confirm("¿Borrar la solicitud?", `Se borra la solicitud de ${nombre} y desaparece del historial. Esto no se puede deshacer; si querés que quede registrada, canceliá en vez de borrarla.`, "Borrar", "Cancelar");
    if (!(r === true || r?.isConfirmed)) return;
    setBorrando(user._id);
    try {
      await usersAPI.eliminarSolicitud(user._id);
      // Si era una aprobada se llevó su contrato: las bandejas de Contratos no lo pueden seguir mostrando.
      invalidateRefCache("contracts-overview:");
      sweetAlert.success("Solicitud borrada", `${nombre} salió del historial.`);
      refetch();
    } catch (e: any) {
      sweetAlert.error("No se pudo borrar", e?.response?.data?.error || "Probá de nuevo en un momento.");
    } finally {
      setBorrando(null);
    }
  };


  const handleEdit = (user: User) => {
    setEditingUser(user);
    setShowDetailModal(false);
    setShowRegistrationModal(true);
  };

  return (
    <div className="flex-1 pb-24">
      {/* HEADER */}
      {/* Adentro de una sección, el título es el de la sección y la flecha vuelve al menú de tarjetas. */}
      <SectionHeader
        icon={pestana === "menu" ? faUsers : (SECCIONES.find((s) => s.id === pestana)?.icon ?? faUsers)}
        titulo={pestana === "menu" ? "Solicitud de Contratación" : (SECCIONES.find((s) => s.id === pestana)?.label ?? "Solicitud de Contratación")}
        onBack={() => (pestana === "menu" || pestana === "por_vencer" || (soloEnviados && pestana === "historial") ? onNavigate(volverA) : setPestana("menu"))}
        info={"Pedí altas de personal. Con el + cargás una solicitud con los datos de la persona, el área y el turno donde va a trabajar.\n\nLa solicitud queda pendiente hasta que la aprueben. En «Enviados» están las solicitudes de contratación con el estado de cada una —pendiente, aprobada, rechazada o cancelada—; tocá una para ver el detalle. Quiénes se registraron con tu link no son solicitudes: eso se mira en Registro.\n\nEn «Renovaciones» aparecen los contratos de tu gente que terminan: renovalos —sale una solicitud con la etiqueta Renovación— o dejalos vencer. Si sos supervisor, «Renovar» le manda la solicitud al coordinador del proyecto, que la completa y la envía, y «No renovar» le sugiere dejarlo terminar en su fecha; en los dos podés dejarle un comentario y, mientras espera, cancelarlo. Con «Filtrar» elegís con cuánta anticipación verlos (7, 15, 30, 45 o 60 días, y queda guardado) y por qué tipo de contrato."}
      />

      <div className="px-4 pt-4">
        {(pestana === "menu" || pestana === "historial") && <AvisoNovedades tipos={NOVEDADES_CONTRATACION} texto={(n) => (n === 1 ? "1 novedad de contratación" : `${n} novedades de contratación`)} />}
        {/*
          UN MENÚ DE TARJETAS, COMO LA HOME (25/10/2026). Eran pestañas en una barra gris, siempre arriba
          de la lista. Ahora la pantalla abre con las tarjetas —las mismas de la home: dos columnas, ícono
          chico a la izquierda, contador verde en la esquina— y tocar una ENTRA a esa sección: las tarjetas
          desaparecen, el título pasa a ser el de la sección y la flecha vuelve acá. Así la lista usa toda
          la pantalla del celular. Con lugar de tarjeta, «Vencimientos» va con su nombre entero.
        */}
        {pestana === "menu" && (
          // «Vencimientos» ya no es tarjeta de acá (30/11/2026): tiene la suya en Contratos y la flecha vuelve allá.
          <MenuDeTarjetas className="mb-4" opciones={SECCIONES.filter((t) => t.id !== "por_vencer")} onElegir={setPestana} />
        )}

        {pestana === "menu" ? null : pestana === "plantillas" && puedePlantillas ? (
          <ProveedorPlantillas>
            <ListaGrupos embebida />
          </ProveedorPlantillas>
        ) : pestana === "por_vencer" ? (
          /*
            Un poco más adentro que las pestañas. Las tarjetas de Vencimientos son las más cargadas de
            la pantalla —nombre, proyecto, cuatro datos y dos botones— y a ras del selector de pestañas
            se leían como si siguieran la barra en vez de colgar de ella. Ocho píxeles de aire a cada
            lado alcanzan para que se vean como una lista debajo de un título.
          */
          // «Termina la prueba» (Pruebas por vencer, 29/11/2026) arriba de los vencimientos, con sus propias acciones.
          <>
            <PruebasQueTerminan />
            {renderPorVencer()}
          </>
        ) : loading ? (
          <LoadingSpinner message="Cargando datos..." />
        ) : users.length > 0 ? (
          <div className="space-y-3">
            {/*
              Buscar y Filtrar quedan pegados debajo del encabezado (SectionHeader, sticky top-0, 73px de
              alto: py-4 + botón de 40 + borde) para no tener que volver arriba a cambiar la búsqueda.
              Los chips de filtros activos van en el mismo bloque: dicen qué está filtrando la lista.
            */}
            <div className="sticky top-[73px] z-20 -mx-4 space-y-2 bg-slate-50/90 px-4 py-2 backdrop-blur-sm dark:bg-slate-900/90">
            <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <FontAwesomeIcon icon={faMagnifyingGlass} className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por nombre, CUIL, contrato o estado…"
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-100"
              />
              {busqueda && (
                <button type="button" onClick={() => setBusqueda("")} aria-label="Borrar búsqueda" className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400">
                  <FontAwesomeIcon icon={faXmark} className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
              <button
                type="button"
                onClick={() => setHFiltrosAbiertos(true)}
                className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <FontAwesomeIcon icon={faFilter} className="h-3 w-3" />
                Filtrar{hCantidadFiltros ? <span className="text-blue-600 dark:text-blue-400">({hCantidadFiltros})</span> : null}
              </button>
            </div>
            {hCantidadFiltros > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {hEstados.map((e) => badgeFiltro(ESTADOS_SOLICITUD[e]?.label || e, () => setHEstados((l) => alternar(l, e))))}
                {hRenovacion !== "todas" && badgeFiltro(hRenovacion === "si" ? "Renovaciones" : "Sin renovaciones", () => setHRenovacion("todas"))}
                {hTipos.map((t) => badgeFiltro(t, () => setHTipos((l) => alternar(l, t))))}
                {hDias > 0 && badgeFiltro(`Pedidas en ${hDias} días`, () => setHDias(0))}
              </div>
            )}
            </div>
            {(terminos.length > 0 || hCantidadFiltros > 0) && (
              <p className="px-1 text-xs text-slate-500 dark:text-slate-400">
                {(() => {
                  const n = entradasHistorial.reduce((a, e) => a + (e.tipo === "sola" ? 1 : e.users.length), 0);
                  return n === 0 ? "Ninguna solicitud coincide." : `${n} ${n === 1 ? "solicitud coincide" : "solicitudes coinciden"} de ${users.length}.`;
                })()}
              </p>
            )}
            {entradasHistorial.map((e) =>
              e.tipo === "sola" ? (
                <div key={e.user._id}>{tarjeta(e.user)}</div>
              ) : (
                <div key={e.loteId} className="rounded-xl border border-blue-200 bg-blue-50/40 dark:border-blue-900/60 dark:bg-blue-950/20">
                  <button type="button" onClick={() => setLotesAbiertos((p) => { const n = new Set(p); if (n.has(e.loteId)) n.delete(e.loteId); else n.add(e.loteId); return n; })} className="flex w-full items-center justify-between gap-2 p-3 text-left">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                        <FontAwesomeIcon icon={faUsers} className="mr-1.5 text-blue-500" />
                        {e.nombre}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {e.users.length} solicitudes del equipo · {new Date(e.users[0].createdAt).toLocaleDateString("es-ES")} · {resumenEstados(e.users)}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs font-bold text-blue-600 dark:text-blue-400">{lotesAbiertos.has(e.loteId) ? "Ocultar" : "Ver"}</span>
                  </button>
                  {(lotesAbiertos.has(e.loteId) || terminos.length > 0 || hCantidadFiltros > 0) && <div className="space-y-3 px-2 pb-2">{e.users.map((u) => <div key={u._id}>{tarjeta(u)}</div>)}</div>}
                </div>
              ),
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-xl border bg-slate-50 p-10 dark:bg-slate-800/50">
            <FontAwesomeIcon icon={faUserPlus} className="w-10 h-10 text-slate-300 mb-3" />
            <p className="text-sm text-slate-500 dark:text-slate-400">Todavía no hay solicitudes de contratación</p>
            <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">Con el + pedís un alta; acá queda, con el estado en que está.</p>
          </div>
        )}
      </div>

      {/* FILTRAR «POR VENCER»: anticipación y tipo de contrato. Centrado, como el resto de la app. */}
      {filtrosAbiertos && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setFiltrosAbiertos(false)}>
          <div className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-700">
              <p className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                <FontAwesomeIcon icon={faFilter} className="h-4 w-4" /> Filtrar vencimientos
              </p>
              <button type="button" onClick={() => setFiltrosAbiertos(false)} aria-label="Cerrar" className="flex h-9 w-9 items-center justify-center rounded text-slate-500">
                <FontAwesomeIcon icon={faXmark} className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-4">
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Contratos</p>
                <div className="flex flex-wrap gap-2">
                  {[
                    { v: "todos" as const, t: "Todos" },
                    { v: "por_vencer" as const, t: "Por vencer" },
                    { v: "vencidos" as const, t: "Ya vencidos" },
                  ].map((o) => (
                    <button key={o.t} type="button" onClick={() => setSentido(o.v)} aria-pressed={sentido === o.v} className={claseChip(sentido === o.v)}>
                      {o.t}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400">«Ya vencidos»: los que terminaron sin que nadie decidiera. Todavía se pueden renovar o dejar vencer.</p>
              </div>

              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{todos ? "¿Cuántos días para cada lado?" : vencidos ? "¿Hasta cuánto atrás?" : "¿Cuánto antes querés verlos?"}</p>
                <div className="flex flex-wrap gap-2">
                  {DIAS_DE_AVISO_OPCIONES.map((d) => (
                    <button key={d} type="button" onClick={() => cambiarDias(d)} aria-pressed={diasAviso === d} className={claseChip(diasAviso === d)}>
                      {d} días
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400">Queda guardado en este teléfono. Los contratos que duran una semana o menos no aparecen, mires con la anticipación que mires.</p>
              </div>

              {cantidadRechazadas > 0 && (
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Renovación</p>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { v: false, t: "Todos" },
                      { v: true, t: "Renovación rechazada", n: cantidadRechazadas },
                    ].map((o) => (
                      <button key={o.t} type="button" onClick={() => setSoloRechazadas(o.v)} aria-pressed={soloRechazadas === o.v} className={claseChip(soloRechazadas === o.v)}>
                        {o.t}
                        {o.n !== undefined && <span className={soloRechazadas === o.v ? "text-blue-100" : "text-slate-400"}>{o.n}</span>}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-400">Los que ya se pidieron renovar y la solicitud se rechazó o canceló.</p>
                </div>
              )}

              {[
                { titulo: "Proyecto", opciones: proyectosDisponibles, elegidos: proyectosElegidos, alternar: alternarProyecto },
                { titulo: "Área", opciones: areasDisponibles, elegidos: areasElegidas, alternar: alternarArea },
              ]
                .filter((g) => g.opciones.length > 1)
                .map((g) => (
                  <div key={g.titulo}>
                    <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{g.titulo}</p>
                    <div className="flex flex-wrap gap-2">
                      {g.opciones.map(([valor, cuenta]) => {
                        const elegido = g.elegidos.includes(valor);
                        return (
                          <button key={valor} type="button" onClick={() => g.alternar(valor)} aria-pressed={elegido} className={claseChip(elegido)}>
                            {valor}
                            <span className={elegido ? "text-blue-100" : "text-slate-400"}>{cuenta}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Tipo de contrato</p>
                {porVencer === null ? (
                  <p className="text-[11px] text-slate-400">Cargando…</p>
                ) : tiposDisponibles.length === 0 ? (
                  <p className="text-[11px] text-slate-400">{todos ? "No hay contratos para filtrar." : vencidos ? "No hay contratos vencidos para filtrar." : "No hay contratos por vencer para filtrar."}</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {tiposDisponibles.map(([tipo, cuenta]) => {
                      const elegido = tiposElegidos.includes(tipo);
                      return (
                        <button key={tipo} type="button" onClick={() => alternarTipo(tipo)} aria-pressed={elegido} className={claseChip(elegido)}>
                          {tipo}
                          <span className={elegido ? "text-blue-100" : "text-slate-400"}>{cuenta}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
                <p className="mt-1.5 text-[11px] text-slate-400">{tiposElegidos.length ? "Se muestran los de cualquiera de los tipos marcados." : "Sin marcar, se muestran todos."}</p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 dark:border-slate-700">
              <button
                type="button"
                onClick={() => {
                  setTiposElegidos([]);
                  setProyectosElegidos([]);
                  setAreasElegidas([]);
                  setSoloRechazadas(false);
                  setSentido(SENTIDO_POR_DEFECTO);
                  cambiarDias(DIAS_POR_DEFECTO);
                }}
                disabled={cantidadFiltros === 0}
                className="text-sm font-bold text-red-600 disabled:opacity-40 dark:text-red-400"
              >
                Limpiar
              </button>
              <button type="button" onClick={() => setFiltrosAbiertos(false)} className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-bold text-white hover:bg-blue-700">
                {/* Sin número: cambiar «Contratos» o los días pide otra lista al server, y mientras llega diría 0. */}
                Ver contratos
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FILTRAR EL HISTORIAL: estado, renovación, tipo de contrato y cuándo se pidió. */}
      {hFiltrosAbiertos && (() => {
        const cuentaTipos = new Map<string, number>();
        users.forEach((u) => cuentaTipos.set(tipoDeSolicitud(u), (cuentaTipos.get(tipoDeSolicitud(u)) || 0) + 1));
        const cuentaEstados = new Map<string, number>();
        users.forEach((u) => cuentaEstados.set(estadoDeSolicitud(u), (cuentaEstados.get(estadoDeSolicitud(u)) || 0) + 1));
        const visibles = entradasHistorial.reduce((a, e) => a + (e.tipo === "sola" ? 1 : e.users.length), 0);
        const chip = claseChip;
        const titulo = (t: string) => <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{t}</p>;
        return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setHFiltrosAbiertos(false)}>
            <div className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-700">
                <p className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                  <FontAwesomeIcon icon={faFilter} className="h-4 w-4" /> Filtrar historial
                </p>
                <button type="button" onClick={() => setHFiltrosAbiertos(false)} aria-label="Cerrar" className="flex h-9 w-9 items-center justify-center rounded text-slate-500">
                  <FontAwesomeIcon icon={faXmark} className="h-5 w-5" />
                </button>
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto p-4">
                <div>
                  {titulo("Estado")}
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(ESTADOS_SOLICITUD).map(([clave, e]) => {
                      const activo = hEstados.includes(clave);
                      return (
                        <button key={clave} type="button" onClick={() => setHEstados((l) => alternar(l, clave))} aria-pressed={activo} className={chip(activo)}>
                          {e.label.charAt(0) + e.label.slice(1).toLowerCase()}
                          <span className={activo ? "text-blue-100" : "text-slate-400"}>{cuentaEstados.get(clave) || 0}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  {titulo("Renovación")}
                  <div className="flex flex-wrap gap-2">
                    {([
                      ["todas", "Todas"],
                      ["si", "Sólo renovaciones"],
                      ["no", "Sin renovaciones"],
                    ] as const).map(([v, t]) => (
                      <button key={v} type="button" onClick={() => setHRenovacion(v)} aria-pressed={hRenovacion === v} className={chip(hRenovacion === v)}>
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  {titulo("Pedidas en")}
                  <div className="flex flex-wrap gap-2">
                    {[0, 7, 30, 90].map((d) => (
                      <button key={d} type="button" onClick={() => setHDias(d)} aria-pressed={hDias === d} className={chip(hDias === d)}>
                        {d ? `Últimos ${d} días` : "Cualquier fecha"}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  {titulo("Tipo de contrato")}
                  <div className="flex flex-wrap gap-2">
                    {[...cuentaTipos.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([tipo, cuenta]) => {
                      const activo = hTipos.includes(tipo);
                      return (
                        <button key={tipo} type="button" onClick={() => setHTipos((l) => alternar(l, tipo))} aria-pressed={activo} className={chip(activo)}>
                          {tipo}
                          <span className={activo ? "text-blue-100" : "text-slate-400"}>{cuenta}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-400">{hTipos.length || hEstados.length ? "Dentro de cada grupo, vale cualquiera de los marcados." : "Sin marcar, se muestran todos."}</p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 dark:border-slate-700">
                <button type="button" onClick={limpiarFiltrosHistorial} disabled={hCantidadFiltros === 0} className="text-sm font-bold text-red-600 disabled:opacity-40 dark:text-red-400">
                  Limpiar
                </button>
                <button type="button" onClick={() => setHFiltrosAbiertos(false)} className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-bold text-white hover:bg-blue-700">
                  Ver {visibles} {visibles === 1 ? "solicitud" : "solicitudes"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Floating Action Button. En Vencimientos no (03/12/2026, pedido del usuario): ahí se renueva o se deja vencer, no se contrata. */}
      {pestana !== "por_vencer" && (
      <div className="fixed bottom-24 z-10 w-full xl:w-1/2 left-1/2 -translate-x-1/2 flex justify-end px-6 pointer-events-none">
        <button
          onClick={() => {
            setEditingUser(null);
            setShowRegistrationModal(true);
          }}
          className="pointer-events-auto flex items-center justify-center w-14 h-14 bg-blue-600 hover:bg-blue-700 text-white rounded-full shadow-xl transition-transform hover:scale-105 active:scale-95"
          title="Nuevo Usuario"
        >
          <FontAwesomeIcon icon={faPlus} className="w-6 h-6" />
        </button>
      </div>
      )}


      <CalificarModal
        isOpen={!!calificando}
        onClose={() => setCalificando(null)}
        titulo={calificando?.decision === "renovar" || calificando?.decision === "pedir" ? "Calificar y renovar" : calificando?.decision === "pedir_no_renovar" ? "Calificar y no renovar" : "Calificar y dejar vencer"}
        nombre={calificando?.contrato.nombre || ""}
        detalle={
          calificando
            ? calificando.decision === "renovar"
              ? `Después se abre la renovación del contrato en ${calificando.contrato.proyectoNombre}.`
              : calificando.decision === "pedir"
              ? `El pedido va al coordinador de ${calificando.contrato.proyectoNombre}: él completa la renovación y la manda.`
              : calificando.decision === "pedir_no_renovar"
              ? `La sugerencia va al coordinador de ${calificando.contrato.proyectoNombre}: él decide si el contrato termina el ${fechaCorta(calificando.contrato.fechaBaja)}.`
              : `El contrato en ${calificando.contrato.proyectoNombre} termina el ${fechaCorta(calificando.contrato.fechaBaja)} y no se renueva. Sale de esta lista.`
            : undefined
        }
        textoConfirmar={calificando?.decision === "renovar" ? "Seguir con la renovación" : calificando?.decision === "pedir" || calificando?.decision === "pedir_no_renovar" ? "Enviar solicitud" : "Dejar vencer"}
        peligro={calificando?.decision === "dejar_vencer" || calificando?.decision === "pedir_no_renovar"}
        notaPara={calificando?.decision === "pedir" || calificando?.decision === "pedir_no_renovar" ? "Comentario para el coordinador" : undefined}
        onConfirmar={confirmarCalificacion}
      />

      <UserRegistrationModal
        isOpen={showRegistrationModal}
        onClose={() => {
          setShowRegistrationModal(false);
          setEditingUser(null);
          setRenovacion(null);
        }}
        editingUser={editingUser}
        renovacion={renovacion}
        onSuccess={() => {
          setShowRegistrationModal(false);
          setEditingUser(null);
          // La renovación enviada saca al contrato de «Vencimientos»: se vuelve a pedir la lista.
          if (renovacion) cargarPorVencer().then(setPorVencer);
          setRenovacion(null);
          refetch();
        }}
      />

      {/* `solicitudCompleta`: la app ya la tiene del listado, y pedirla por id exige permiso de administración. */}
      <SolicitudDetalleModal
        isOpen={showDetailModal}
        onClose={() => {
          setShowDetailModal(false);
          setSelectedUser(null);
        }}
        solicitud={selectedUser ? solicitudDesdeUser(selectedUser) : null}
        catalogos={catalogosSolicitudes}
        solicitudCompleta={selectedUser}
        onEditar={() => selectedUser && handleEdit(selectedUser)}
        onCancelar={() => void cancelarSolicitud()}
        cancelando={cancelando}
      />
    </div>
  );
}
