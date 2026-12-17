import { useCallback, useEffect, useState } from "react";
import { compensatoriosAPI } from "../../../../api/compensatorios";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
/*
  Cada tarjeta lleva EL ÍCONO DE SU SECCIÓN, el mismo que muestra su encabezado al entrar. Es lo que
  hace que la tarjeta y la pantalla se lean como la misma cosa; con íconos elegidos aparte, entrar a
  «Contratación» llevaba a una pantalla que arriba mostraba otro dibujo.
*/
import { faArrowRight, faBell, faBriefcase, faCalendar, faCircleCheck, faFileContract, faHourglassHalf, faLink, faScaleBalanced, faShoppingCart, faSignOutAlt, faSitemap, faUmbrellaBeach, faUser, faUsers } from "@fortawesome/free-solid-svg-icons";
import { ViewType } from "../types";
import { useAuthStore } from "../../../../stores/authStore";
import { salirDeLaApp } from "../utils/salirDeLaApp";
import { useNotifications } from "../hooks/useNotifications";
import { useRefrescoEnFoco } from "../hooks/useRefrescoEnFoco";
import UserHeader from "../components/UserHeader";
import SectionHeader from "../components/SectionHeader";
import { useProfile } from "../hooks/useProfile";
import { usePermisoInactivo } from "../../../../stores/permisosInactivosStore";
import { NOVEDADES_CONTRATACION, NOVEDAD_REGISTRO, ProfileData } from "../../../../api/personnel";
import { contratosPorVencerAPI } from "../../../../api/contratosPorVencer";
import { pruebasPorVencerAPI } from "../../../../api/pruebasPorVencer";
// Una tarjeta = un permiso. El porqué y la contraparte del server están en ese módulo.
import { MOBILE_ACTIVITY_COMPLIANCE, MOBILE_ACTIVITY_LOGS, MOBILE_APPROVALS, MOBILE_ORDERS, MOBILE_PRUEBAS, MOBILE_REGISTRO, MOBILE_TEAMS, MOBILE_USERS, MOBILE_VACATIONS, MOBILE_VENCIMIENTOS } from "../../../../utils/permisosMobile";
import { vacationsAPI } from "../../../../api/vacations";
import { campaniasVacacionesAPI, type MiInvitacion } from "../../../../api/campaniasVacaciones";
import { OTORGADOS } from "@compartido/vacaciones/campania";
import { diasHasta, fechaCorta } from "@compartido/planVacaciones/fechas";
import { hoyISO } from "../../../../utils/contratoVigencia";
import { esFechaBajaVigente } from "../../../../utils/contratoVigencia";
import { LoadingSpinner } from "../../../../components/ui/LoadingSpinner";

/** La notificación destacada arriba de las tarjetas, apagada hasta que vivan en la campanita. Ver el render. */
const MOSTRAR_NOTIFICACION_DESTACADA = false;

/**
 * EL ORDEN DE LAS TARJETAS: Equipos, Contratación, Cumplimiento, Novedades, y al final lo
 * propio —Pedidos y Vacaciones—. Va por vista y no por el orden en que se agregan abajo, así sumar una
 * tarjeta no reordena las demás.
 */
// Registro va pegado a Contratación: son las dos formas de sumar gente.
// «Equipos» va después de Registro (06/12/2026): con Contratos y Registro, lo de su gente. También sigue en la barra de abajo.
// «Aprobaciones» va después de Vacaciones: lo propio y, al lado, lo de su gente (15/11/2026).
// «Elegí tus vacaciones» (campaña de goce, 15/11/2026) va justo antes de Vacaciones: es lo mismo, con fecha límite.
/*
  DOS BOTONES DE ENTRADA: PERSONAL Y GESTIÓN (17/12/2026, pedido del usuario: «quedó muy cargado», «el Mis queda mal»
  y, después de probar pestañas, «los tabs confunden»). El inicio muestra dos tarjetas; cada una entra a las suyas y
  la flecha vuelve. «Personal» es lo de la persona que inició sesión (vacaciones, compensatorios, pedidos, sus
  contratos); «Gestión», lo de su gente. Quien no tiene nada de gestión entra directo a las suyas.

  La sección abierta se recuerda en la sesión (sessionStorage): al volver de Vacaciones se cae de nuevo en
  «Personal», no en los dos botones. Al abrir la app otra vez, arranca en los dos botones.
*/
const VISTAS_PERSONALES: ViewType[] = ["campania", "vacations", "compensatorios", "orders", "mis_contratos"];
const CLAVE_SECCION = "home.seccion";
const ORDEN_DE_TARJETAS: ViewType[] = ["campania", "vacations", "compensatorios", "orders", "mis_contratos", "contratos", "registro", "my_teams", "activity_logs", "approvals"];

interface HomeProps {
  onNavigate: (view: ViewType) => void;
}

/**
 * EL GLOBO DE «VACACIONES» CON LA CAMPAÑA EN CURSO (28/11/2026, pedido del usuario): la tarjeta dice sólo
 * «Vacaciones», sin renglón debajo, y el globo ámbar de la esquina avisa lo que hay que hacer: «21 d» (sin «Pedir», pedido del 28/11/2026)
 * mientras puede pedirlas (con sus días de vacaciones), «Acusar» si llegó el aviso y falta el acuse. En los
 * demás casos no hay nada pendiente de la persona y queda el globo verde con sus días (`contador`).
 */
function badgeDeCampania(c: MiInvitacion): string | undefined {
  const inv = c.invitacion;
  if (c.puedeProponer) return c.diasDisponibles > 0 ? `${c.diasDisponibles} d` : "Pedir";
  if (OTORGADOS.includes(inv.estado) && !inv.acuseOtorgamientoAt) return "Acusar";
  return undefined;
}

export default function Home({ onNavigate }: HomeProps) {
  const { user } = useAuthStore();
  const { notifications, unreadCount, loading: notifLoading, porTipo } = useNotifications();
  /*
    LOS NÚMEROS DE LAS TARJETAS: lo que pasó y todavía no se miró.

    Registro cuenta quiénes se registraron con el link; Contratación, las solicitudes que entraron y
    las decisiones sobre las que uno pidió —aprobada o rechazada es tan novedad como una nueva—. El
    número no se borra al entrar a la pantalla: se marca leído desde ahí o desde la campanita, así
    nadie pierde de vista algo por haber tocado la tarjeta sin tiempo de resolverlo.
  */
  const nuevosRegistros = porTipo[NOVEDAD_REGISTRO] || 0;
  const nuevasContrataciones = NOVEDADES_CONTRATACION.reduce((total, tipo) => total + (porTipo[tipo] || 0), 0);
  /*
    CONTRATOS POR VENCER: el aviso de la semana previa. Se muestra en la tarjeta Contratación, que es
    donde se resuelven (pestaña «Vencimientos»). Con su catch: sin el número, la tarjeta sigue igual.

    Se vuelve a contar mientras la app está a la vista, igual que las novedades: un contrato entra en
    la ventana de aviso por el paso del tiempo, sin que nadie toque nada, y la app puede llevar días
    abierta con el número del día que se abrió.
  */
  const [porVencer, setPorVencer] = useState(0);
  type Seccion = "personal" | "gestion" | null;
  const [seccion, setSeccion] = useState<Seccion>(() => {
    const guardada = sessionStorage.getItem(CLAVE_SECCION);
    return guardada === "personal" || guardada === "gestion" ? guardada : null;
  });
  const elegirSeccion = (s: Seccion) => {
    setSeccion(s);
    if (s) sessionStorage.setItem(CLAVE_SECCION, s);
    else sessionStorage.removeItem(CLAVE_SECCION);
  };
  const contarPorVencer = useCallback(() => {
    if (!(user?.permissions || []).includes(MOBILE_VENCIMIENTOS)) return;
    contratosPorVencerAPI
      .contar()
      .then(setPorVencer)
      .catch(() => undefined);
  }, [user]);
  useEffect(() => {
    contarPorVencer();
  }, [contarPorVencer]);
  useRefrescoEnFoco(contarPorVencer);
  /*
    PRUEBAS POR VENCER (29/11/2026): tarjeta propia. El número son las urgentes y, para los Admin, las tareas de baja
    abiertas. Si se ve lo decide el server (módulo prendido, y algo que mostrar o ser Admin). El inicio espera esta
    respuesta para no dibujar la tarjeta tarde (ver `cargando`).
  */
  const [pruebas, setPruebas] = useState<{ count: number; visible: boolean } | null>(null);
  const contarPruebas = useCallback(() => {
    pruebasPorVencerAPI
      .contar()
      .then(setPruebas)
      .catch(() => setPruebas({ count: 0, visible: false }));
  }, []);
  useEffect(() => {
    contarPruebas();
  }, [contarPruebas]);
  useRefrescoEnFoco(contarPruebas);
  /*
    APROBACIONES (15/11/2026): cuántas vacaciones esperan MI aprobación. Al coordinador no le cuenta lo
    que todavía espera al supervisor —eso lo ve adentro, pero no es suyo para resolver—.
  */
  const [paraAprobar, setParaAprobar] = useState(0);
  const contarParaAprobar = useCallback(() => {
    if (!(user?.permissions || []).includes(MOBILE_APPROVALS)) return;
    // + pedidos de compensatorio que esperan mi aprobación (los días a favor ya no se validan, 17/12/2026).
    Promise.all([
      vacationsAPI.contarParaAprobar().catch(() => 0),
      compensatoriosAPI.contarSolicitudes().catch(() => 0),
    ]).then((n) => setParaAprobar(n.reduce((a, b) => a + b, 0)));
  }, [user]);
  useEffect(() => {
    contarParaAprobar();
  }, [contarParaAprobar]);
  useRefrescoEnFoco(contarParaAprobar);
  /*
    CAMPAÑA DE GOCE (15/11/2026): la tarjeta «Elegí tus vacaciones» aparece sólo mientras hay algo que
    hacer (elegir, esperar la aprobación, acusar recibo del aviso). Debajo del nombre dice qué hay que
    hacer (`badgeDeCampania`, el globo de la esquina desde el 28/11/2026): antes era un globo «24 d», que se leía
    como 24 días de vacaciones (pedido del usuario, 24/11/2026).
  */
  const [campania, setCampania] = useState<MiInvitacion | null>(null);
  // La primera respuesta (con o sin invitación, o con error): hasta entonces el inicio muestra «Cargando».
  const [campaniaRespondio, setCampaniaRespondio] = useState(false);
  const cargarCampania = useCallback(() => {
    if (!(user?.permissions || []).includes(MOBILE_VACATIONS)) return;
    campaniasVacacionesAPI
      .mia()
      .then(setCampania)
      .catch(() => undefined)
      .finally(() => setCampaniaRespondio(true));
  }, [user]);
  useEffect(() => {
    cargarCampania();
  }, [cargarCampania]);
  useRefrescoEnFoco(cargarCampania);
  const { profile, loading: profileLoading } = useProfile();

  /*
    Se leen los permisos crudos y no `hasPermission`: en el servidor un Admin pasa cualquier chequeo,
    y acá eso le mostraría tarjetas que su rol no tiene.
  */
  const puede = (permiso: string) => (user?.permissions || []).includes(permiso);
  const latestNotification = notifications.find((n) => !n.isRead);

  const hasActiveContract = (p: ProfileData | null): boolean => {
    if (!p || !p.metadata?.projects) return false;
    let hasActive = false;
    p.metadata.projects.forEach((proj: any) => {
      if (proj.contracts) {
        proj.contracts.forEach((c: any) => {
          if (c?.estadoContrato === "ANULADO") return; // lápida de un contrato anulado (etapa 2b)
          // Por fecha de calendario: `new Date("2026-10-13")` es el 12 a las 21 en Argentina, y el
          // contrato dejaba de contar como activo antes de que terminara su último día.
          const isActive = esFechaBajaVigente(c.fecha_baja_contrato);
          if (isActive) hasActive = true;
        });
      }
    });
    return hasActive;
  };

  /*
    LAS TARJETAS: UNA POR PERMISO.

    Antes se armaban por rol —el coordinador veía Novedades y Usuarios, el colaborador no— y cambiarlo
    exigía tocar este archivo. Ahora cada una aparece si el permiso está, y qué permisos tiene cada
    rol se decide en Usuarios → Roles. El campo `roles` de cada acción se fue con eso: no lo leía nadie.

    EL CHEQUEO DE CONTRATO AHORA VALE PARA TODOS, y antes no.

    Pedidos y Vacaciones se muestran apagadas, con el motivo, cuando no hay contrato activo. Es
    distinto de no tener el permiso —ahí la tarjeta directamente no está—: "sin contrato activo" es
    algo que se resuelve, y conviene que se vea.

    Antes ese chequeo lo esquivaba quien tuviera el rol Colaborador, que era casi todo el mundo: en
    los hechos sólo lo sufrían los coordinadores. No hay forma de traducir esa excepción sin el rol
    que la definía, así que la regla queda pareja para todos.

    Mientras el perfil se está cargando no se apaga nada: `profile` arranca en null y apagarlas ahí
    dejaría en gris, sin poder entrar, a alguien que sí tiene contrato —hasta que llegue la respuesta.
  */
  const sinContrato = !profileLoading && !hasActiveContract(profile);

  const novedadesAction = {
    icon: faCalendar,
    // El permiso del rol se sigue llamando «Cargar novedades»; la tarjeta, corta, para que entre en el teléfono.
    title: "Novedades",
    view: "activity_logs" as ViewType,
    disabled: false,
  };

  const vacationsAction = {
    icon: faUmbrellaBeach,
    title: "Vacaciones",
    view: "vacations" as ViewType,
    disabled: false,
  };

  const ordersAction = {
    icon: faShoppingCart,
    title: "Pedidos",
    view: "orders" as ViewType,
    disabled: false,
  };

  const userCreateAction = {
    // «Contratos» y no «Usuarios»: lo que se hace acá es pedir altas y renovar contratos, no administrar
    // gente. El nombre viejo prometía una pantalla de usuarios que esta no es.
    icon: faUsers,
    // «Contratación» desde el 17/12/2026: «Contratos» es ahora la de la persona, en «Personal».
    title: "Contratación",
    /*
      «CONTRATOS» PARA TODOS (29/11/2026, pedido del usuario): la tarjeta abre una pantalla con dos, «Solicitud de
      contratación» (la de siempre, con el permiso) y «Mis contratos» (los de la persona). Ver `views/Contratos`.
    */
    view: "contratos" as ViewType,
    disabled: false,
    /*
      EL NÚMERO CUENTA TAMBIÉN LOS CONTRATOS POR VENCER.

      No es una novedad sin leer —no se marca leído, baja cuando se renuevan o se dejan vencer— pero
      es lo mismo que pide la tarjeta: algo que espera que alguien lo resuelva. Yendo sólo en el
      renglón de abajo, en gris, se perdía entre las tarjetas; el punto naranja es lo que se mira.
    */
    nuevos: (puede(MOBILE_USERS) ? nuevasContrataciones : 0) + (puede(MOBILE_VENCIMIENTOS) ? porVencer : 0),
  };

  /*
    «EQUIPOS» TAMBIÉN COMO TARJETA (06/12/2026, pedido del usuario: «aparte de tenerlo en el footer, tener un botón»).
    Sigue en la barra de abajo —es a lo que se vuelve varias veces por día—; la tarjeta es para encontrarlo desde el
    inicio. La ven los mismos que la barra: el permiso `MOBILE_TEAMS` (plantillas Supervisor y Coordinador).
  */

  const quickActions: any[] = [];


  /*
    NOVEDADES: UNA SOLA TARJETA CON DOS PESTAÑAS.

    Cargar la asistencia y mirar quién la cargó son dos lados de la misma tarea: el supervisor la
    carga, el coordinador controla que esté. Eran DOS tarjetas, y eso obligaba a volver al inicio
    para pasar de una a la otra —justo lo que se hace cuando alguien no cargó: mirás el
    cumplimiento, le avisás, volvés a mirar—. Ahora entran las dos por acá (ver `views/Novedades`).

    Con UNO de los dos permisos alcanza para entrar: los roles no se superponen —el Supervisor
    sólo tiene «Cargar novedades» y el Coordinador sólo «Cumplimiento»— y exigir el primero habría
    dejado a todos los coordinadores sin su pantalla. Adentro, cada uno ve la pestaña que le toca.

    Qué encuentra adentro depende de sus permisos, y eso lo explica la «i» de la sección.
  */
  const cargaNovedades = puede(MOBILE_ACTIVITY_LOGS);
  const sigueCumplimiento = puede(MOBILE_ACTIVITY_COMPLIANCE);
  if (cargaNovedades || sigueCumplimiento) {
    quickActions.push(novedadesAction);
  }

  if (puede(MOBILE_ORDERS)) {
    quickActions.push(sinContrato ? { ...ordersAction, disabled: true } : ordersAction);
  }

  /*
    UNA SOLA TARJETA «VACACIONES» (16/11/2026, pedido del usuario): con la campaña de goce en curso, la
    tarjeta abre la campaña (con qué hay que hacer y hasta cuándo, debajo del nombre) y la de siempre no
    se muestra; desde la campaña se llega a «Mis Vacaciones». Sin campaña, es la de siempre.
  */
  const conCampania = puede(MOBILE_VACATIONS) && !!campania?.pendienteDeAccion;
  if (conCampania) {
    // El globo de la esquina son sus DÍAS DE VACACIONES (los que tiene para elegir), no los que faltan para el plazo.
    quickActions.push({ icon: faUmbrellaBeach, title: "Vacaciones", view: "campania" as ViewType, disabled: false, badge: badgeDeCampania(campania!), contador: campania!.diasDisponibles });
  }

  /*
    SIN NADA PENDIENTE DE LA CAMPAÑA, LA MISMA PANTALLA (29/11/2026, pedido del usuario): «Vacaciones» abre la de la
    campaña. QUIEN NO ESTÁ EN LA CAMPAÑA NO VE LA TARJETA (29/11/2026, pedido del usuario: «que ni aparezca»):
    `campania` llega en null sin invitación (y mientras carga, así no aparece y desaparece).
  */
  if (puede(MOBILE_VACATIONS) && !conCampania && !!campania) {
    const vacacionesDeshabilitadas = sinContrato || profile?.vacationsEnabled === false;
    const accion = { ...vacationsAction, view: "campania" as ViewType };
    quickActions.push(vacacionesDeshabilitadas ? { ...accion, disabled: true } : accion);
  }

  /*
    «MIS COMPENSATORIOS» (17/12/2026): tarjeta propia, como Vacaciones. Sin contrato vigente, apagada.
    «MIS CONTRATOS» (17/12/2026): de todos, directo a los suyos. «Contratos» queda sólo para quien gestiona
    (Solicitud de contratación o Vencimientos), y adentro ya no repite «Mis contratos».
  */
  quickActions.push({ icon: faScaleBalanced, title: "Compensatorios", view: "compensatorios" as ViewType, disabled: sinContrato });
  quickActions.push({ icon: faFileContract, title: "Contratos", view: "mis_contratos" as ViewType, disabled: false });
  if (puede(MOBILE_USERS) || puede(MOBILE_VENCIMIENTOS)) quickActions.push(userCreateAction);

  if (puede(MOBILE_TEAMS)) {
    quickActions.push({ icon: faSitemap, title: "Equipos", view: "my_teams" as ViewType, disabled: false });
  }

  // Registro: el link para que la gente de su área y turno se registre sola, y quiénes lo hicieron.
  if (puede(MOBILE_REGISTRO)) {
    quickActions.push({ icon: faLink, title: "Registro", view: "registro" as ViewType, disabled: false, nuevos: nuevosRegistros });
  }

  // Con su permiso (06/12/2026) y lo que diga el server (módulo prendido y algo para mostrar, o ser Admin).
  if (pruebas?.visible && puede(MOBILE_PRUEBAS)) {
    quickActions.push({ icon: faHourglassHalf, title: "Pruebas por vencer", view: "pruebas" as ViewType, disabled: false, nuevos: pruebas.count });
  }

  // Aprobaciones: las vacaciones de su gente que esperan su aprobación (supervisor y coordinador).
  if (puede(MOBILE_APPROVALS)) {
    quickActions.push({ icon: faCircleCheck, title: "Aprobaciones", view: "approvals" as ViewType, disabled: false, nuevos: paraAprobar });
  }

  /*
    LEGAJOS, RECIBOS, GESTIÓN DE EQUIPO Y REPORTES NO SE MUESTRAN.

    Estaban en la grilla en gris, con `disabled: true`, ocupando cuatro de las ocho tarjetas. Un botón
    apagado promete algo que existe y todavía no está habilitado —«será que me falta un permiso»,
    «será que hay que pedirlo»— y estas cuatro pantallas no existen: no hay nada que habilitar ni a
    quién pedírselo. Mostrarlas era hacer que la mitad de la pantalla de inicio no sirva para nada.

    Se borraron también sus definiciones y sus íconos, en vez de dejarlas sin usar: cuatro objetos que
    nadie lee envejecen apuntando a vistas que quizá nunca existan, y ensucian el chequeo de tipos. El
    historial las conserva; volver a mostrarlas es escribirlas con lo que la pantalla sea ese día.
  */

  /*
    LAS FUNCIONES EN DESARROLLO SE VEN, PERO APAGADAS.

    Si el permiso de una tarjeta está inactivo (Configuración → Permisos), la tarjeta sigue ahí —quien
    la tiene asignada sabe que viene—, gris y con «En desarrollo», sin poder entrar. `App.tsx` además
    cierra la vista, por si se llega sin pasar por acá.
  */
  const inactivo = usePermisoInactivo();
  const PERMISO_DE_VISTA: Partial<Record<ViewType, string>> = {
    /*
      Novedades NO entra acá: la abren dos permisos distintos y apagarla por uno solo dejaría
      «En desarrollo» a quien entra por el otro. Se resuelve abajo, mirando los dos.
    */

    orders: MOBILE_ORDERS,
    vacations: MOBILE_VACATIONS,
    user_history: MOBILE_USERS,
    registro: MOBILE_REGISTRO,
    approvals: MOBILE_APPROVALS,
    campania: MOBILE_VACATIONS,
    my_teams: MOBILE_TEAMS,
    pruebas: MOBILE_PRUEBAS,
  };
  const posicion = (vista: ViewType) => {
    const i = ORDEN_DE_TARJETAS.indexOf(vista);
    return i === -1 ? ORDEN_DE_TARJETAS.length : i; // una vista nueva sin lugar asignado va al final
  };
  // Novedades sólo se apaga si SUS DOS permisos están en desarrollo: con uno vivo, algo hay para ver.
  const novedadesEnDesarrollo = (!cargaNovedades || inactivo(MOBILE_ACTIVITY_LOGS)) && (!sigueCumplimiento || inactivo(MOBILE_ACTIVITY_COMPLIANCE));
  const enDesarrollo = (vista: ViewType) => (vista === "activity_logs" ? novedadesEnDesarrollo : inactivo(PERMISO_DE_VISTA[vista]));
  const acciones = quickActions
    /*
      Una función en desarrollo se ve APAGADA y nada más: sin el renglón que lo decía, la tarjeta
      gris y sin respuesta al tocarla ya cuenta que todavía no está.
    */
    .map((action) => (enDesarrollo(action.view as ViewType) ? { ...action, disabled: true } : action))
    .sort((a, b) => posicion(a.view as ViewType) - posicion(b.view as ViewType));
  const esPersonal = (a: any) => VISTAS_PERSONALES.includes(a.view as ViewType);
  const personales = acciones.filter(esPersonal);
  const deGestion = acciones.filter((a) => !esPersonal(a));
  const conEntrada = deGestion.length > 0 && personales.length > 0;
  const seccionVisible: Seccion = !conEntrada ? (deGestion.length ? "gestion" : "personal") : seccion;
  // Lo nuevo de adentro se suma en la tarjeta de entrada, así no queda escondido.
  const nuevosDe = (lista: any[]) => lista.reduce((t, a) => t + (a.disabled ? 0 : a.nuevos || 0), 0);
  const entradas = [
    { icon: faUser, title: "Personal", view: "home" as ViewType, disabled: false, onClick: () => elegirSeccion("personal"), nuevos: nuevosDe(personales) },
    { icon: faBriefcase, title: "Gestión", view: "home" as ViewType, disabled: false, onClick: () => elegirSeccion("gestion"), nuevos: nuevosDe(deGestion) },
  ];
  const visibles = seccionVisible === null ? entradas : seccionVisible === "gestion" ? deGestion : personales;

  const handleLogout = () => void salirDeLaApp();

  /*
    «CARGANDO» HASTA TENER TODO (29/11/2026, pedido del usuario): el aviso de vacaciones y la tarjeta «Vacaciones»
    dependen de la campaña, y las tarjetas apagadas, del perfil. Dibujar la grilla antes hacía que el aviso
    apareciera después, empujando todo hacia abajo. Sólo la primera vez: al volver a la app se refresca sin spinner
    (los números de las tarjetas pueden llegar después: no mueven nada).
  */
  const cargando = profileLoading || (puede(MOBILE_VACATIONS) && !campaniaRespondio) || pruebas === null;

  return (
    <div className="flex-1 pb-24">
      {/* HEADER */}
      <div className="flex items-center justify-between px-4 pt-4">
        <UserHeader user={user} perfil={profile} />

        <div className="flex items-center gap-1">
          {/* El cambio de tema se sacó: la app es siempre oscura (ver `stores/themeStore.ts`). */}
          <button onClick={handleLogout} className="flex h-10 w-10 items-center justify-center rounded text-red-600 dark:text-red-400 hover:text-gray-800 dark:hover:text-gray-300 transition-colors">
            <FontAwesomeIcon icon={faSignOutAlt} className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/*
        NOTIFICACIÓN DESTACADA: apagada por ahora. Mostraba la última no leída arriba de las tarjetas, sin
        contexto ni forma de verla entera, y confundía más de lo que avisaba. Las notificaciones van a
        vivir en la campanita de la barra de abajo; hasta entonces no se muestran acá.
      */}
      {MOSTRAR_NOTIFICACION_DESTACADA && !notifLoading && latestNotification && (
        <div className="p-4">
          <div className="flex items-start gap-3 rounded-xl border border-green-500 bg-green-50 p-4 shadow-sm dark:border-green-400 dark:bg-green-900/40">
            <FontAwesomeIcon icon={faBell} className="h-5 w-5 text-green-600 dark:text-green-400 mt-0.5" />
            <div className="flex-1">
              <p className="text-sm font-semibold text-green-800 dark:text-green-100">{latestNotification.title}</p>
              <p className="text-sm text-green-700 dark:text-green-300">{latestNotification.message}</p>
            </div>
            {unreadCount > 1 && (
              <div className="flex h-6 w-6 items-center justify-center rounded bg-blue-600 dark:bg-green-500">
                <span className="text-xs font-bold text-white">{unreadCount}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {cargando && (
        // El spinner ya trae su «Cargando...»: no se le suma otro texto abajo (salía dos veces).
        <LoadingSpinner />
      )}

      {/*
        «TENÉS 21 DÍAS PARA PEDIR TUS VACACIONES» (28/11/2026, pedido del usuario): un aviso arriba de las tarjetas,
        como el de novedades de contratación. Está mientras la persona puede proponer (`puedeProponer`: en plazo y
        con el turno abierto); cuando manda la propuesta deja de poder, y el aviso se va solo. Tocarlo abre la campaña.
      */}
      {!cargando && puede(MOBILE_VACATIONS) && campania?.puedeProponer && campania.diasDisponibles > 0 && (
        <button type="button" onClick={() => onNavigate("campania" as ViewType)} className="mx-4 mt-4 flex w-[calc(100%-2rem)] items-center justify-between gap-3 rounded-xl border border-orange-300 bg-orange-50 px-3 py-2.5 text-left active:scale-[0.99] dark:border-orange-900 dark:bg-orange-950/30">
          <span className="flex min-w-0 items-center gap-2 text-xs font-bold text-orange-700 dark:text-orange-300">
            <FontAwesomeIcon icon={faBell} className="h-3.5 w-3.5 shrink-0" />
            <span>
              {/*
                LOS DÍAS QUE QUEDAN HASTA LA FECHA LÍMITE (03/12/2026, pedido del usuario). Decía «Tenés 31 días» con los
                días de vacaciones de la persona, y se leía como el plazo: el 03/12 con límite el 18/12 son 15.
              */}
              {(() => {
                const limite = String(campania.campania.fechaLimite || "").slice(0, 10);
                const n = limite ? diasHasta(hoyISO(), limite) : NaN;
                if (!Number.isFinite(n)) return "Ya podés pedir tus vacaciones";
                if (n <= 0) return `Hoy es el último día para pedir tus vacaciones (${fechaCorta(limite)})`;
                return `Te ${n === 1 ? "queda 1 día" : `quedan ${n} días`} para pedir tus vacaciones, hasta el ${fechaCorta(limite)}`;
              })()}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5 rounded-lg border border-orange-300 px-2 py-1 text-[11px] font-bold text-orange-700 dark:border-orange-800 dark:text-orange-300">
            Pedir <FontAwesomeIcon icon={faArrowRight} className="h-3 w-3" />
          </span>
        </button>
      )}

      {/* GRID */}
      {!cargando && conEntrada && seccionVisible !== null && (
        <div className="-mb-2 mt-2">
          <SectionHeader icon={seccionVisible === "gestion" ? faBriefcase : faUser} titulo={seccionVisible === "gestion" ? "Gestión" : "Personal"} onBack={() => elegirSeccion(null)} info={seccionVisible === "gestion" ? "Lo de tu gente: contrataciones, registro, equipos, novedades y aprobaciones." : "Lo tuyo: tus vacaciones, compensatorios, pedidos y contratos."} />
        </div>
      )}
      {!cargando && (
      <div className={`grid grid-cols-2 gap-3 p-4`}>
        {visibles.map((action, index) => {
          return (
            <button
              key={index}
              onClick={() => {
                if (action.disabled) return;
                if ((action as any).onClick) {
                  (action as any).onClick();
                } else {
                  onNavigate(action.view);
                }
              }}
              disabled={action.disabled}
              /*
                TODAS DEL MISMO ALTO Y CON EL MISMO AIRE ALREDEDOR.

                `p-4` parejo en los cuatro lados: con el contenido en una sola línea, cualquier
                diferencia entre el margen de arriba y el de los costados se ve enseguida.

                `min-h` las iguala entre sí —una tarjeta de título corto quedaba más baja que la de al
                lado y la grilla se veía desparramada— y `items-center` mantiene el contenido centrado
                cuando un título ocupa dos renglones.
              */
              className={`relative flex min-h-[68px] items-center gap-2.5 rounded-xl border p-4 text-left shadow-sm transition-transform
                ${action.disabled ? "opacity-40 cursor-not-allowed bg-slate-200 dark:bg-slate-800 border-slate-300 dark:border-slate-600" : "bg-white hover:scale-[1.02] active:scale-[0.98] dark:bg-slate-900/70 border-slate-200 dark:border-slate-600"}`}
            >
              {/*
                ÍCONO CHICO A LA IZQUIERDA DEL NOMBRE.

                El ícono acompaña al nombre, no compite con él: al tamaño del texto y pegado a la
                izquierda se lee como parte del mismo bloque. Más grande, o arriba en su propia fila,
                se vuelve el elemento principal de una tarjeta cuyo dato es el nombre.
              */}
              <FontAwesomeIcon icon={action.icon} className={`h-4 w-4 shrink-0 ${action.disabled ? "text-slate-400 dark:text-slate-500" : "text-primary"}`} />
              {/* Con contador, el título deja libre la esquina: si no, un nombre largo le pasa por debajo. */}
              <div className="min-w-0 flex-1">
                <h2 className={`min-w-0 break-words text-[15px] font-bold leading-tight sm:text-base text-slate-900 dark:text-slate-100 ${(action as any).badge || (action as any).nuevos > 0 || (action as any).contador > 0 ? "pr-5" : ""}`}>{action.title}</h2>
                {/* Un renglón que dice qué hay que hacer y hasta cuándo (la campaña de goce): en ámbar cuando apura. */}
                {(action as any).subtitulo && (
                  <p className={`mt-0.5 whitespace-pre-line text-[11px] leading-snug ${(action as any).subtitulo.urgente ? "font-semibold text-amber-700 dark:text-amber-300" : "text-slate-500 dark:text-slate-400"}`}>{(action as any).subtitulo.texto}</p>
                )}
              </div>

              {/*
                CUÁNTO HAY SIN MIRAR: EN LA ESQUINA, CHICO Y VERDE.

                Iba al final del renglón, empujando al nombre: en «Contratación» —el título más largo—
                lo partía en dos o se salía de la tarjeta. En la esquina no le disputa el ancho a
                nadie, y como la tarjeta ya no tiene nada más, no tapa ningún dato.

                VERDE Y TRANSLÚCIDO, no naranja y macizo. El naranja se lee como un problema, y acá
                nunca lo es: son cosas nuevas para mirar. El fondo al 20% deja ver el número sin que
                el globo pese más que el nombre de la tarjeta; el color fuerte lo pone el texto, que
                es lo que hay que leer.
              */}
              {/*
                Un texto en vez de un número, en la esquina como «9+» (28/11/2026, pedido del usuario). Con «Pedir 21 d»
                partía «Vacaciones»; con «21 d» entra.
              */}
              {(action as any).badge && (
                <span className="absolute right-2 top-2 flex h-[18px] items-center justify-center rounded-full bg-amber-500/20 px-1.5 text-[10px] font-black leading-none text-amber-700 dark:bg-amber-400/20 dark:text-amber-300">{(action as any).badge}</span>
              )}
              {!(action as any).badge && (action as any).nuevos > 0 && (
                <span className="absolute right-2 top-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-emerald-500/20 px-1 text-[10px] font-black leading-none text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300">
                  {(action as any).nuevos > 9 ? "9+" : (action as any).nuevos}
                </span>
              )}
              {/* Un número ENTERO en el mismo globo (los días de vacaciones de la campaña): acá «21» tiene que leerse 21. */}
              {!(action as any).badge && !((action as any).nuevos > 0) && (action as any).contador > 0 && (
                <span
                  title={`${(action as any).contador} días de vacaciones`}
                  className="absolute right-2 top-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-emerald-500/20 px-1 text-[10px] font-black leading-none text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300"
                >
                  {/* «21 d»: son días (28/11/2026, pedido del usuario). */}
                  {(action as any).contador > 99 ? "99+ d" : `${(action as any).contador} d`}
                </span>
              )}
            </button>
          );
        })}
      </div>
      )}
    </div>
  );
}
