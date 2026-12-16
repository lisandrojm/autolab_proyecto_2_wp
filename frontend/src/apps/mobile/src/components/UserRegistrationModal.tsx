import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { claveFilaArea, sedeDe, sedePrincipalDe, turnoValeEnSede } from "@compartido/areaTurno";
import { conHorarioDelProyecto, textoHorarioTurno } from "@compartido/horarioTurno";
import { valoracionesDeCategoria } from "@compartido/valoracionesDeCategoria";
import { Modal } from "./Modal";
import { CampoTipoContrato, ModalTipoContrato } from "./contratacion/SelectorTipoContrato";
import { CampoCategoria, ModalCategoria } from "./contratacion/SelectorCategoria";
import { CampoRolesEmpresa, ModalOtroRol } from "./contratacion/SelectorRolEmpresa";
import { BloqueReemplazo } from "./contratacion/BloqueReemplazo";
import { CampoComentarios } from "./contratacion/CampoComentarios";
import { AyudaImportes, PROPS_IMPORTES_MOVIL } from "./contratacion/AyudaImportes";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCheck, faTimes, faBriefcase, faClock, faArrowRight, faSearch, faFilter, faPlus, faBuilding, faFileContract, faLink, faSpinner, faCircleQuestion, faChevronDown, faChevronRight, faUser } from "@fortawesome/free-solid-svg-icons";
import { AvisoSuperposicion, usersAPI } from "../../../../api/users";
import { reglaDelAlta, useAltaEnFechas } from "../../../../hooks/useContratoEnFechas";
import { ContratoDeLaPersona } from "../../../../components/contratos/ContratoDeLaPersona";
import { DiasDeTrabajo, semanaDelTipoDeContrato } from "../../../../components/contratos/DiasDeTrabajo";
import { JornadasSolicitud } from "../../../../components/contratacion/JornadasSolicitud";
import { avisoIndeterminado, erroresDeJornadas, fechasDelCalendario, hayAjuste, jornadasCalculadasDelPedido, jornadasDelCalendario, jornadasFijadasPorElTipo, mesesEquivalentes, periodoDeCalculo } from "../../../../utils/jornadas";
import { sedeElegida, sedesDelContrato } from "../../../../utils/sedesProyecto";
import { armarPayloadDeSolicitud } from "@compartido/solicitudDeContratacion";
import { valoracionParaRoles } from "@compartido/valoracionPorRol";
import { AvisosSuperposicion } from "../../../../components/solicitudes/AvisosSuperposicion";
import { roleFrameAPI, RoleFrameItem } from "../../../../api/roleFrames";
import { areasAPI, Area } from "../../../../api/areas";
import { cachedFetch } from "../../../../utils/refCache";
import { categoriaSatAPI, CategoriaSatItem } from "../../../../api/categoriasSat";
// La cadena empleadora → convenio → categoría es la MISMA que usa el escritorio. Ver ese módulo.
import { categoriaPorDefecto, categoriasOfrecidas, codigosDeConveniosDeLaEmpleadora, codigosDeConveniosDelProyecto, conveniosOfrecidos, importePorJornadaDeCategoria, proporcionNetoDeCategoria } from "../../../../utils/seleccionConvenioCategoria";
import { tramiteSinConvenioNiCategoria } from "@compartido/tramiteSinEscala";
import { useValoraciones } from "../../../../components/proyectos/ChipValoracion";
import { sweetAlert } from "../utils/sweetAlert";
import { CustomDatePicker } from "./CustomDatePicker";
// El mismo calendario de Vacaciones: se pintan los días de a uno.
import { CustomMultiDatePicker } from "./CustomMultiDatePicker";
import { projectsAPI, Project } from "../../../../api/projects";
import { companiesAPI, Company } from "../../../../api/companies";
import { createSimpleCatalogApi, SimpleCatalogItem } from "../../../../api/simpleCatalog";
import { useProfile } from "../hooks/useProfile";
import { LoadingSpinner } from "../../../../components/ui/LoadingSpinner";
import { infoAPI, InfoItem } from "../../../../api/info";
import { activityLogTypesAPI, RequestConfig } from "../../../../api/requestConfig";
import { fuzzyMatch } from "../../../../utils/searchHelpers";
import { estadosImpositivos, estadoImpositivoPorTipo, esTipoImpositivo, TipoImpositivo, tipoImpositivoDeContrato } from "../../../../utils/tramiteImpositivo";
import { escaleraContratacionAPI, type SugerenciaConContexto } from "../../../../api/escaleraContratacion";
import { SugerenciaEscalera } from "../../../../components/contratos/SugerenciaEscalera";
import { usePrecargaEscalera } from "../../../../hooks/usePrecargaEscalera";
import { useConfigEscalera } from "../../../../hooks/useConfigEscalera";
import { AvisoPeriodoDePrueba, esTipoAPrueba } from "../../../../components/contratos/AvisoPeriodoDePrueba";
import { claveOrdenTurno, textoDeDias } from "../../../../utils/jerarquiaTurnos";
import { SelectorHora } from "../../../../components/contratacion/SelectorHora";
import { ImportesDelContrato } from "../../../../components/contratacion/ImportesDelContrato";
import { EscalaDelContrato } from "../../../../components/contratacion/EscalaDelContrato";
import { horarioDentroDelTurno, horasDelHorario, sumarMinutos } from "../../../../utils/horario";
import { esContratoVigente, fechaISO, hoyISO } from "../../../../utils/contratoVigencia";
import { contratosAPI, ContratoItem } from "../../../../api/contratos";
import { contratoFrameAPI, ContratoFrameItem } from "../../../../api/contratosFrame";
import { useAuthStore } from "../../../../stores/authStore";
import { usePermisoInactivo } from "../../../../stores/permisosInactivosStore";
import { MOBILE_HIRING_TEMPLATES, MOBILE_REGISTRO, PROJECT_SUPERVISOR } from "../../../../utils/permisosMobile";
import { plantillasEquipoAPI } from "../../../../api/plantillasEquipo";
import Swal from "sweetalert2";
import { copiarMiLinkDeRegistro } from "../utils/portapapeles";
import { SelectorDeProyecto } from "./SelectorDeProyecto";


/**
 * HOY, EN LA ZONA HORARIA DE QUIEN LO ESTÁ USANDO.
 *
 * No sale de `toISOString()`: eso da la fecha UTC, y en Argentina —UTC-3— después de las 21:00
 * devuelve la de MAÑANA. Un calendario que bloquea el pasado con esa fecha deja de aceptar el día de
 * hoy a partir de la noche, que es justo cuando se cargan las solicitudes del día siguiente.
 */
const fechaDeHoy = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};



/** Un área y turno que se puede asignar en la solicitud, ya con los nombres para mostrarlo. */
interface OpcionAreaTurno {
  areaId: string;
  areaNombre: string;
  shiftId: string;
  turnoNombre: string;
  horario: string;
  /** Hora de inicio y de fin del turno ("HH:MM"), para cruzarlas con el horario elegido. */
  inicio: string;
  fin: string;
  /** Los días en que corre el turno, en texto («Lun a Vie»). Vacío si el turno no los trae. */
  dias: string;
  /** Para ordenar los turnos como en el admin (ver `claveOrdenTurno`). */
  orden: string;
  /** La sede de la fila de «Configuración por Área» (área × turno × sede), o null = todas las sedes. */
  sedeId: number | null;
  /** En qué sedes vale el turno (`Shift.sedeIds`, 03/12/2026); vacío = todas, o no vino poblado. */
  turnoSedeIds: number[];
  /** Ya elegido, pero el turno dejó de valer en la sede de la fila: se muestra marcado para sacarlo. */
  yaNoVale?: boolean;
}

/**
 * Arma la opción a partir de área y turno, poblados (con nombre) o como id pelado, y la sede de la fila.
 * El horario es el que fija `proyecto` para el turno en esa sede (`compartido/horarioTurno.ts`): es el que se
 * precarga en la solicitud y contra el que se avisa «se sale del turno».
 */
const opcionAreaTurno = (area: any, turno: any, sedeId: unknown = null, proyecto: any = null): OpcionAreaTurno => {
  const idDe = (x: any) => (x && typeof x === "object" ? String(x._id) : String(x || ""));
  const t = turno && typeof turno === "object" ? conHorarioDelProyecto(turno, proyecto, sedeId) : null;
  return {
    areaId: idDe(area),
    areaNombre: (area && typeof area === "object" && area.name) || "Área",
    shiftId: idDe(turno),
    turnoNombre: t?.name || "Turno",
    horario: textoHorarioTurno(t, " a "),
    inicio: t?.startTime || "",
    fin: t?.endTime || "",
    dias: Array.isArray(t?.days) && t.days.length > 0 ? textoDeDias(t.days) : "",
    orden: claveOrdenTurno(t),
    sedeId: sedeDe(sedeId),
    turnoSedeIds: Array.isArray(t?.sedeIds) ? t.sedeIds.map(Number) : [],
  };
};

/*
  UNA SOLICITUD NUEVA ARRANCA CON LA SEMANA LABORAL TÍPICA: 5 días, de lunes a viernes (1 = lunes …
  5 = viernes; 0 es domingo). Es el caso más común, y así sólo se toca cuando es otra cosa: se agregan
  o se sacan días, o se cambia cuántos por semana. Al EDITAR una solicitud no se usa: se leen los días
  que se guardaron (y una vieja sin días se abre vacía, en vez de inventarle una semana).
*/
const SEMANA_POR_DEFECTO = { diasPorSemana: "5", diasSemana: [1, 2, 3, 4, 5] };

/** Las clases del campo de hora en la app; en el panel son otras. */
const CLASE_HORA = "w-full h-12 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 outline-none focus:ring-2 focus:ring-primary/20 transition-all font-medium text-slate-900 dark:text-white";

interface UserRegistrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  editingUser?: any | null;
  /**
   * RENOVACIÓN de un contrato por vencer (pestaña «Por vencer» de Contratación). Abre el formulario de
   * ALTA —no de edición— ya completo con los datos del contrato, y la solicitud sale con la etiqueta
   * «Renovación» y el contrato que renueva, que es lo que lo saca de la lista (ver `routes/users.ts`).
   */
  renovacion?: { plantilla: any; userProjectId: string; fechaBajaContrato: string; indiceContrato?: number } | null;
  /**
   * UN ALTA CON LA PERSONA Y EL PROYECTO YA ELEGIDOS (06/12/2026): «Nuevo contrato» desde Equipos › Agregar personal.
   * Se eligen como si se hubieran tocado en la ventana (`elegirPersona`), así arrastran rol y categoría; todo se puede cambiar.
   * Desde el «+» de un turno (06/12/2026) viene también el área y turno (y la sede de la fila, null = la principal):
   * queda elegido. Si el rol de la persona no va en esa área, la Solicitud lo limpia sola, como al cambiar de rol.
   */
  inicial?: { personaId: string; projectId: string; areaId?: string; shiftId?: string; sedeId?: number | null } | null;
}

const pesosAR = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const UserRegistrationModal: React.FC<UserRegistrationModalProps> = ({ isOpen, onClose, onSuccess, editingUser, renovacion, inicial }) => {
  const { profile } = useProfile();
  const [submitting, setSubmitting] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  /**
   * Terminaron de llegar los catálogos de los que dependen las cascadas de limpieza (proyectos, roles,
   * categorías, tipos de contrato). Ver `cascadasListas`.
   */
  const [catalogosCargados, setCatalogosCargados] = useState(false);
  const [roleFrames, setRoleFrames] = useState<RoleFrameItem[]>([]);
  /*
    LOS ROLES EMPRESA SE ACOTAN A LAS ÁREAS DEL PROYECTO (pedido del 18/10/2026). Cada área dice qué
    roles trabajan en ella (Admin › Usuarios › Áreas); el proyecto tiene sus áreas y turnos. Al pedir
    un contrato se ofrecen sólo los roles de esas áreas: un Iluminador no aparece en un proyecto que
    no tiene área Técnica, y quien contrata no tiene que buscar entre 86 oficios. Si el proyecto no
    tiene áreas con roles asignados, se ofrecen todos (no hay con qué acotar) y el ⓘ lo dice.
  */
  const [areasConRoles, setAreasConRoles] = useState<Area[]>([]);
  const [infoRolesOpen, setInfoRolesOpen] = useState(false);
  useEffect(() => {
    if (!isOpen) return;
    cachedFetch("areas:all", () => areasAPI.listAll())
      .then(setAreasConRoles)
      .catch(() => setAreasConRoles([]));
  }, [isOpen]);
  const [categoriasSat, setCategoriasSat] = useState<CategoriaSatItem[]>([]);
  const [proyectosActivos, setProjects] = useState<Project[]>([]);

  /**
   * Los proyectos que se ofrecen: los que la persona coordina, si el perfil dice cuáles.
   *
   * El filtro se aplica ACÁ y no al pedirlos. El perfil llega por su cuenta unos milisegundos después
   * de que el modal abre, y cuando el filtro vivía dentro del `.then` había que poner `profile` en las
   * dependencias del efecto de carga: eso hacía que las seis consultas salieran dos veces y que el
   * spinner se reiniciara a mitad de camino.
   */
  const projects = useMemo(() => {
    const propios = profile?.projectIds || [];
    return propios.length > 0 ? proyectosActivos.filter((p) => propios.includes(p._id)) : proyectosActivos;
  }, [proyectosActivos, profile]);

  /** «Cliente | Proyecto», que es como se lo reconoce: el nombre solo se repite entre clientes. */
  const etiquetaProyecto = (p: Project) => (typeof p.clientId === "object" && p.clientId?.name ? `${p.clientId.name} | ${p.name}` : p.name);
  /** Catálogo de empresas y de convenios, para resolver nombres y la cadena proyecto → empresa → CCT. */
  const [companies, setCompanies] = useState<Company[]>([]);
  /** El catálogo de sedes (Info `sede`): los nombres y el orden general para el campo Sede. */
  const [catalogoSedes, setCatalogoSedes] = useState<InfoItem[]>([]);
  /** Ya contestó el catálogo de empleadoras (haya traído algo o no). Ver el campo «Empresa que contrata». */
  const [empresasCargadas, setEmpresasCargadas] = useState(false);
  /** Modalidades de la productora (Presencial, Remoto…). Vacía en el formulario = la por defecto. */
  const [modalidades, setModalidades] = useState<SimpleCatalogItem[]>([]);
  useEffect(() => {
    createSimpleCatalogApi("/modalidades")
      .list()
      .then((l) => setModalidades([...l].filter((m) => m.activo !== false).sort((a, b) => Number(a.orden ?? 999) - Number(b.orden ?? 999))))
      .catch(() => setModalidades([]));
  }, []);
  const modalidadPorDefectoId = String(modalidades.find((m) => m.esDefault === true)?._id || modalidades[0]?._id || "");
  const [convenios, setConvenios] = useState<SimpleCatalogItem[]>([]);
  /*
    LAS PERSONAS LAS BUSCA EL SERVER, NO EL TELÉFONO.

    Acá vivía la lista COMPLETA de personas activas del tenant —1577— y el buscador filtraba sobre
    ella. Para eso había que bajarla: dos pedidos de 1000, ~1,5 MB, casi 11 segundos cada uno, porque
    cada persona venía con las fechas de todos sus contratos (4592 en una sola página) para poder
    decir "Vigente" al lado del nombre. El modal entero esperaba eso antes de dibujar nada.

    Ahora se pide una página de `POR_PAGINA` filas por búsqueda, ya filtrada por texto y por rol, y el
    contrato que rige de cada una viene elegido por Mongo. Medido: 731 ms y 21,7 KB.

    Y deja de empeorar sola: antes cada persona nueva del tenant hacía más lenta esta pantalla.
  */
  const POR_PAGINA = 50;
  const [personas, setPersonas] = useState<any[]>([]);
  const [totalPersonas, setTotalPersonas] = useState(0);
  const [buscandoPersonas, setBuscandoPersonas] = useState(false);
  /** Cuánta gente tiene cada rol empresa, para el filtro por rol (lo cuenta el server). */
  const [personasPorRol, setPersonasPorRol] = useState<Map<string, number>>(new Map());
  const [selectedUser, setSelectedUser] = useState<any | null>(null);
  /** Roles empresa de la persona elegida (vacío si el nombre se escribió a mano). Ver ese select. */
  const rolesDelUsuario: string[] = selectedUser?.metadata?.roleFrameIds || [];
  const [userSearchTerm, setUserSearchTerm] = useState("");
  const [selectedRoleFilters, setSelectedRoleFilters] = useState<string[]>([]);
  /* Los dos estados impositivos configurados. Salen del ABM y no de una lista escrita acá: si
     alguien les cambia el nombre o el color, esta pantalla lo muestra igual. */
  const [impositivos, setImpositivos] = useState<InfoItem[]>([]);
  /*
    Los TIPOS DE CONTRATO y sus plantillas.

    El trámite (ARCA o Servicios) no se elige más a mano: lo declara el tipo de contrato, a través de
    sus plantillas. `tipoImpositivoDeContrato` hace ese recorrido —tipo → plantillas → estado
    impositivo— y necesita la lista COMPLETA de estados, no sólo los impositivos, así que se guarda
    aparte de `impositivos`.
  */
  const [contratos, setContratos] = useState<ContratoItem[]>([]);
  const [contratoFrames, setContratoFrames] = useState<ContratoFrameItem[]>([]);
  const [todosLosEstados, setTodosLosEstados] = useState<InfoItem[]>([]);
  const [contratoModalOpen, setContratoModalOpen] = useState(false);
  const [convenioModalOpen, setConvenioModalOpen] = useState(false);
  const [categoriaModalOpen, setCategoriaModalOpen] = useState(false);
  /** El escape del filtro por rol, por convenio: ver todas las categorías de ESTE convenio. */
  const [verTodasDelConvenio, setVerTodasDelConvenio] = useState(false);
  /*
    LA CATEGORÍA QUE SE ESTÁ MIRANDO, antes de elegirla.

    Lo que se paga no sale de la categoría sino de su GRUPO —doce escalas cubren más de cien
    categorías—, y de la lista no se podía saber ni a qué grupo pertenece cada una ni cuánto es. Tocar
    la fila abre esa escala; el círculo de la izquierda sigue eligiendo de una, sin pasar por acá.
  */

  /** Elegir la categoría, desde la lista o desde su detalle: un solo lugar que cierra lo que quedó abierto. */
  const elegirCategoria = (id: string) => {
    setFormData((prev) => ({ ...prev, categoriaSatId: id }));
    setAvisoCascada("");
    setCategoriaModalOpen(false);
  };
  /** Lo último que la cascada limpió sola. Se muestra para que no parezca un error de la pantalla. */
  const [avisoCascada, setAvisoCascada] = useState("");
  const [showRoleFilterMenu, setShowRoleFilterMenu] = useState(false);
  /** Las dos ventanas de selección de personas. Reemplazan a los desplegables flotantes. */
  const [personaModalOpen, setPersonaModalOpen] = useState(false);
  const [reemplazoModalOpen, setReemplazoModalOpen] = useState(false);
  /*
    Los motivos son LOS MISMOS que los de Novedades (`request-config`), no una lista propia.

    Un reemplazo existe porque alguien falta, y por qué falta ya está tipificado ahí: Franco,
    Vacaciones, Enfermedad, Cambios de Turno… Escribir otra lista acá haría que el mismo hecho se
    llame distinto según por qué pantalla se cargó, y después no se pueden cruzar.
  */
  const [motivos, setMotivos] = useState<RequestConfig[]>([]);
  /** Ventana de rol empresa, con su propio buscador. Mismo patrón que la de Usuarios. */
  const [rolModalOpen, setRolModalOpen] = useState(false);
  const [rolSearchTerm, setRolSearchTerm] = useState("");
  /** Texto del buscador dentro de la ventana de "a quién reemplaza". */
  const [replacedSearchTerm, setReplacedSearchTerm] = useState("");

  useEffect(() => {
    // Aparte de la carga grande y con su propio catch: si esto falla, el alta tiene que poder
    // enviarse igual — sin empresa elegida, no rota.
    /*
      `slim`: de cada empleadora sólo hace falta con qué se contrata —nombre, CUIT y convenios
      registrados—. La ficha completa son 15 KB por empresa, y 13 de ellos son el padrón de obras
      sociales que esta pantalla no mira: 45 KB y 384 ms para pintar un nombre.
    */
    void Promise.all([companiesAPI.list({ slim: true }).catch(() => [] as Company[]), conveniosApi.list().catch(() => [] as SimpleCatalogItem[])]).then(([cs, cv]) => {
      setCompanies(cs);
      setConvenios(cv);
      setEmpresasCargadas(true);
    });
  }, []);

  const [formData, setFormData] = useState({
    fullName: "",
    projectIds: [] as string[],
    roleFrameIds: [] as string[],
    categoriaSatId: "",
    startDate: "",
    dueDate: "",
    /**
     * Los días exactos, cuando el tipo de contrato se pide por días sueltos («YYYY-MM-DD»).
     *
     * Vacío con un contrato por período: ahí las fechas son el desde y el hasta, y los días de la
     * semana dicen cuáles se trabajan adentro.
     */
    fechasTrabajadas: [] as string[],
    workdaysCount: "",
    diasPorSemana: SEMANA_POR_DEFECTO.diasPorSemana,
    diasSemana: [...SEMANA_POR_DEFECTO.diasSemana],
    diasRotativos: false,
    /** Jornadas cargadas a mano distintas del calendario, y por qué. Ver `utils/jornadas.ts`. */
    workdaysOverridden: false,
    workdaysOverrideReason: "",
    workdaysOverrideNote: "",
    inTime: "",
    outTime: "",
    /** La empleadora que contrata y el convenio bajo el que lo hace. Salen del proyecto elegido. */
    empresaContratoId: "",
    /** Modalidad (Presencial, Remoto…). Vacía = la por defecto. */
    modalidadId: "",
    /** La sede donde va a trabajar: una de las del proyecto, la principal por defecto (ver `sedesDelContrato`). */
    sedeId: "",
    convenioId: "",
    dailyRate: "",
    isReplacement: false,
    /** Por qué vía se contrata: alta temprana ante ARCA o locación de servicios. */
    tipoImpositivo: "" as TipoImpositivo | "",
    /** El tipo de contrato elegido (`Contrato._id`). De él sale el trámite. */
    contratoId: "",
    /** El área y turno que coordina quien pide, ya puestos en la solicitud. */
    areaShiftAssignments: [] as { areaId: string; shiftIds: string[]; sedeId?: number }[],
    /** A quién reemplaza: el id numérico que usa el contrato (puede faltar) y el `_id`, que no. */
    empleado_id_reemplezado: "",
    replacedUserId: "",
    /** Por qué falta la persona reemplazada. Es un tipo de novedad, no un texto libre. */
    motivoReemplazoId: "",
    /** Lo que no entra en ningún otro campo. Opcional. */
    comentarios: "",
  });

  /*
    Los errores de los días y las jornadas se dicen DEBAJO DE CADA CAMPO, y recién después del primer
    intento de enviar: marcar en rojo lo que alguien todavía no llegó a completar es ruido.
  */
  const [intentoEnviar, setIntentoEnviar] = useState(false);
  /** Algo que cambió sin que la persona lo pidiera (se descartó un ajuste de jornadas). */
  const [avisoJornadas, setAvisoJornadas] = useState("");
  useEffect(() => {
    if (!isOpen) return;
    setIntentoEnviar(false);
    setAvisoJornadas("");
  }, [isOpen]);

  /**
   * LA CADENA: proyecto → empresa del contrato → convenio.
   *
   * Las empresas ofrecidas son las de los proyectos elegidos, no todas: contratar por un CUIT que
   * este proyecto no usa es un alta que después nadie sabe explicar.
   */
  const empresasDelProyecto = useMemo(() => {
    const ids = new Set<string>();
    for (const p of projects) {
      if (!formData.projectIds.includes(p._id)) continue;
      for (const id of p.contratoEmpresas || []) ids.add(String(id));
    }
    return companies.filter((c) => ids.has(c._id));
  }, [projects, companies, formData.projectIds]);

  /**
  /**
   * Los CCT que se pueden usar: los de la empleadora, acotados por el proyecto si éste acotó.
   *
   * ARCA sólo acepta categorías de un convenio que la EMPLEADORA registró, así que ese es el filtro
   * duro. El proyecto puede recortar más —si declaró sus convenios— y si no declaró ninguno significa
   * «todavía no se acotó», no «ninguno»: leerlo al revés dejaría el alta sin convenios que elegir.
   *
   * Se devuelven CÓDIGOS de CCT («0634/11») y no ids, porque es con eso con lo que las categorías
   * declaran a qué convenio pertenecen (`data.convenio`).
   */
  const codigosEmpleadora = useMemo(() => {
    const deLaEmpresa = codigosDeConveniosDeLaEmpleadora(
      companies.find((c) => c._id === formData.empresaContratoId),
      convenios,
    );
    const delProyecto = projects.filter((p) => formData.projectIds.includes(p._id)).flatMap((p) => p.convenioIds || []);
    return codigosDeConveniosDelProyecto(deLaEmpresa, delProyecto, convenios);
  }, [companies, convenios, projects, formData.projectIds, formData.empresaContratoId]);

  /** El CCT elegido. `formData.convenioId` guarda el `_id`, que es lo que viaja en la solicitud. */
  const convenioCct = useMemo(() => String(convenios.find((c) => c._id === formData.convenioId)?.externalId || "").trim(), [convenios, formData.convenioId]);

  /** Los convenios ofrecidos, con cuántas categorías tiene cada uno. Misma lógica que el escritorio. */
  const conveniosDisponibles = useMemo(
    () => conveniosOfrecidos({ codigosEmpleadora, convenioElegido: convenioCct, categorias: categoriasSat, convenios }),
    [codigosEmpleadora, convenioCct, categoriasSat, convenios],
  );

  /** De un CCT al documento del convenio, para poder guardar su `_id`. */
  const convenioPorCct = useMemo(() => new Map(convenios.map((c) => [String(c.externalId || "").trim(), c])), [convenios]);

  /** El convenio elegido, ya resuelto: se muestra su código y su nombre. */
  const convenioElegido = useMemo(() => conveniosDisponibles.find((c) => c.externalId === convenioCct) || null, [conveniosDisponibles, convenioCct]);

  /*
    HASTA QUE NO HAY PERSONA, EL RESTO NO SE TOCA.

    Todo lo que sigue habla DE ELLA: con qué oficio entra, qué categoría le corresponde, cuánto se le
    paga. Completarlo antes es cargar datos que no se sabe de quién son, y encima el formulario hereda
    del elegido su oficio y su categoría —así que lo cargado a mano se pisaría solo—.

    Se hace con un <fieldset disabled>, que el navegador propaga a TODOS los controles de adentro: no
    hay que acordarse de deshabilitar cada uno, ni se escapa el que se agregue mañana.
  */
  /*
    LA SOLICITUD ES PARA ALGUIEN REGISTRADO.

    Antes se podía escribir el nombre a mano y la solicitud creaba una ficha nueva, vacía: sin CUIT, sin
    domicilio ni cuenta, que alguien tenía que completar después preguntando. Ahora la persona se
    registra sola con el link —carga ella sus datos— y recién ahí se la elige acá.

    `nombreLegado`: una solicitud que se cargó con el nombre a mano ANTES de esta regla. Se deja editar
    tal cual para no trabarla; si la persona ya se registró, conviene elegirla.
  */
  const personaRegistrada = !!selectedUser || !!(editingUser?.metadata as any)?.solicitudUserId;
  /** Se está corrigiendo una solicitud RECHAZADA: guardarla la vuelve a mandar. */
  const eraRechazada = (editingUser?.metadata as any)?.solicitudStatus === "rechazada";
  const nombreLegado = !!editingUser && !personaRegistrada && !!formData.fullName;
  const sinPersona = !personaRegistrada && !nombreLegado;


  /**
   * ¿Se ve el bloque de la persona? Cuando sale de la vista al bajar, su nombre aparece en la franja
   * fija de las fechas; con el bloque a la vista no se repite. IntersectionObserver ya descuenta el
   * recorte del contenedor que scrollea, así que no hace falta conocerlo.
   */
  const [personaFueraDeVista, setPersonaFueraDeVista] = useState(false);
  const observadorPersona = useRef<IntersectionObserver | null>(null);
  const refPersona = useCallback((el: HTMLDivElement | null) => {
    observadorPersona.current?.disconnect();
    observadorPersona.current = null;
    if (!el || typeof IntersectionObserver === "undefined") return;
    observadorPersona.current = new IntersectionObserver(([e]) => setPersonaFueraDeVista(!e.isIntersecting));
    observadorPersona.current.observe(el);
  }, []);

  // Quien tiene «Registro» puede mandarle su link a la persona que no encuentra, sin salir de acá.
  const { user: yo } = useAuthStore();
  const permisoInactivo = usePermisoInactivo();
  const puedeCompartirLink = (yo?.permissions || []).includes(MOBILE_REGISTRO) && !permisoInactivo(MOBILE_REGISTRO);
  const [copiandoLink, setCopiandoLink] = useState(false);
  /** «¿No aparece?»: la explicación y el link, en su propia ventana en vez de apretados al pie de la lista. */
  const [noApareceOpen, setNoApareceOpen] = useState(false);
  const copiarLinkDeRegistro = async () => {
    setCopiandoLink(true);
    try {
      await copiarMiLinkDeRegistro("Mandáselo a la persona. Cuando se registre, va a aparecer en esta lista y vas a poder elegirla.");
    } finally {
      setCopiandoLink(false);
    }
  };

  /*
    SERVICIOS: el tipo de contrato declara «Constancia de CUIT» (locación de servicios), no un alta
    temprana ante ARCA.

    Un servicio no se encuadra en un convenio ni en una categoría: esos dos datos son los del alta ante
    ARCA. Así que con un tipo de Servicios se esconden, no viajan en la solicitud, y el importe por
    jornada queda libre —no hay escala de donde proponerlo—. La cuenta del total (importe × jornadas)
    no cambia: nunca dependió de la categoría.
  */
  // Sin convenio ni categoría según el trámite: hoy ninguno (ver `tramiteSinConvenioNiCategoria`).
  const esServicios = tramiteSinConvenioNiCategoria(formData.tipoImpositivo);
  // Pedido de servicios: lleva convenio y categoría, pero sólo se ven los netos (ver `soloNeto` en `ImportesDelContrato`).
  const soloNeto = formData.tipoImpositivo === "constancia_cuit";

  /** La categoría elegida, resuelta al catálogo: de ahí salen su código de ARCA y su escala. */
  const categoriaElegida = useMemo(() => categoriasSat.find((c) => c._id === formData.categoriaSatId) || null, [categoriasSat, formData.categoriaSatId]);

  /*
    CUANDO HAY UNA SOLA OPCIÓN, SE ELIGE SOLA.

    Es el caso normal —un proyecto, una empleadora, un CCT— y obligar a abrir un combo de un ítem
    para confirmar lo único posible es trabajo sin decisión. Con dos o más, no se presume nada: elegir
    mal la empleadora manda el alta con el CUIT equivocado.

    También limpia lo que dejó de ser válido: si se cambia de proyecto, la empresa que ya no
    pertenece no puede quedar seleccionada de arrastre.
  */
  /*
    LAS CASCADAS DE LIMPIEZA ESPERAN A LOS CATÁLOGOS.

    Borran la empleadora, el convenio o la categoría que «ya no son válidos». Al abrir una solicitud
    para editarla, los catálogos todavía están llegando: con las listas vacías, lo guardado parecía
    inválido y se borraba —y con la categoría se iba el importe, que quedaba en 0—. Hasta que llegan,
    no se limpia nada.
  */
  const cascadasListas = empresasCargadas && catalogosCargados;

  useEffect(() => {
    if (!cascadasListas) return;
    const valida = empresasDelProyecto.some((c) => c._id === formData.empresaContratoId);
    if (!valida) {
      // La empresa por defecto del proyecto: la primera (06/12/2026; antes sólo si tenía una sola).
      const unica = empresasDelProyecto.length >= 1 ? empresasDelProyecto[0]._id : "";
      /*
        Cambiar de empleadora se lleva convenio, categoría e importe.

        Los convenios registrados son de CADA CUIT: la categoría que había salía de los de la empresa
        anterior y no tiene por qué ser válida acá. Y el importe salía de la escala de esa categoría,
        así que arrastrarlo sería declarar el sueldo de un convenio que ya no interviene.
      */
      if (formData.empresaContratoId !== unica) setFormData((p) => ({ ...p, empresaContratoId: unica, convenioId: "", categoriaSatId: "", dailyRate: esServicios ? p.dailyRate : "" }));
    }
  }, [cascadasListas, empresasDelProyecto, formData.empresaContratoId, esServicios]);

  /*
    LA SEDE: una de las del proyecto, con la principal (la que el proyecto tiene por defecto)
    preseleccionada. Misma regla que el alta del escritorio (`sedesDelContrato`). Al cambiar de
    proyecto, la que dejó de valer se reemplaza por la principal del nuevo.
  */
  const opcionesSede = useMemo(() => {
    const proyecto = projects.find((p) => p._id === formData.projectIds[0]);
    if (!proyecto) return [];
    return sedesDelContrato(proyecto.metadata, formData.empresaContratoId, companies as any, catalogoSedes).map((id) => ({ id, nombre: catalogoSedes.find((s) => Number(s.data?.id) === id)?.name || `Sede ${id}` }));
  }, [projects, formData.projectIds, formData.empresaContratoId, companies, catalogoSedes]);
  useEffect(() => {
    const ids = opcionesSede.map((o) => o.id);
    const nueva = sedeElegida(formData.sedeId, ids);
    const texto = nueva ? String(nueva) : "";
    if (texto !== formData.sedeId) setFormData((p) => ({ ...p, sedeId: texto }));
  }, [opcionesSede, formData.sedeId]);

  const conveniosApi = createSimpleCatalogApi("/convenios");


  useEffect(() => {
    if (isOpen) {
      /*
        CADA DATO SE PINTA CUANDO LLEGA, NO CUANDO LLEGAN TODOS.

        Esto era un `Promise.all` de seis consultas con un solo `await`: bastaba que UNA tardara para
        que el formulario entero siguiera en "Cargando datos...", aunque los proyectos ya estuvieran
        en la mano. Y si una fallaba, el `catch` se comía las otras cinco y el modal quedaba vacío sin
        decir por qué. Ahora cada una setea lo suyo al resolverse y falla sola.

        El spinner lo sueltan los proyectos: son lo primero del formulario y sin ellos no se puede
        empezar a cargar nada. El resto (personas, categorías, motivos) termina de llegar solo, y
        hasta entonces esos campos aparecen vacíos en vez de tapar la pantalla.
      */
      const loadData = () => {
        setLoadingData(true);

        /*
          Las personas NO se cargan acá: las trae el buscador contra el server, a medida que se escribe
          (ver `personas`). Lo único que se pide de entrada es cuánta gente tiene cada rol, que es lo
          que necesita el filtro por rol para no ser una lista de nombres sin números.
        */
        usersAPI
          .rolesFrameCounts()
          .then((filas) => setPersonasPorRol(new Map(filas.map((f) => [f.name, f.count]))))
          .catch((e) => console.error("Error contando roles empresa:", e));

        /*
          Se guardan los proyectos ACTIVOS sin filtrar por el perfil: el filtro se aplica al pintar.

          Estaba dentro del `.then`, y el efecto dependía de `profile`. Como el perfil llega por su
          cuenta unos milisegundos después que el modal abre, el efecto se ejecutaba DOS veces: las
          seis consultas salían duplicadas y el spinner se reiniciaba en el medio. Lo que se ve como
          "tarda un montón en traer los proyectos" era, en buena parte, traerlos dos veces.
        */
        const proyectos = projectsAPI
          // `slim`: nombre, cliente, estado, las empresas/convenios y la valoración del proyecto, que es
          // todo lo que esta pantalla lee. El listado normal trae además áreas, turnos y coordinadores poblados,
          // y resuelve sede, centro de costo y responsable: 1451 ms y 84 KB contra 142 ms y 5 KB.
          .listAll({ slim: true })
          .then((projs) => setProjects(projs.filter((p) => p.status === "active")))
          .catch((e) => console.error("Error cargando proyectos:", e));

        const cargaRoles = roleFrameAPI
          .list()
          .then(setRoleFrames)
          .catch((e) => console.error("Error cargando roles empresa:", e));
        const cargaCategorias = categoriaSatAPI
          .list()
          .then(setCategoriasSat)
          .catch((e) => console.error("Error cargando categorías:", e));
        infoAPI
          .listByType("sede")
          .then(setCatalogoSedes)
          .catch((e) => console.error("Error cargando sedes:", e));
        infoAPI
          .listByType("estado-empleado")
          .then((estados) => {
            setTodosLosEstados(estados);
            setImpositivos(estadosImpositivos(estados));
          })
          .catch((e) => console.error("Error cargando estados:", e));
        // Los tipos de contrato y sus plantillas: de ahí sale el trámite, que ya no se elige a mano.
        const cargaContratos = contratosAPI
          .list()
          .then((cs) => setContratos(cs.filter((c) => c.isActive !== false)))
          .catch((e) => console.error("Error cargando tipos de contrato:", e));
        contratoFrameAPI
          .list()
          .then(setContratoFrames)
          .catch((e) => console.error("Error cargando plantillas de contrato:", e));
        activityLogTypesAPI
          .getAll()
          // Mismo filtro que Novedades: solo los activos y sin "horas extra", que no es una ausencia.
          .then((tipos) => setMotivos(tipos.filter((t) => t.isActive && !t.name.toLowerCase().includes("horas extra"))))
          .catch((e) => console.error("Error cargando motivos:", e));

        // El spinner lo sueltan los proyectos y nada más: son el primer campo del formulario y sin
        // ellos no se puede empezar. El buscador de personas ya no bloquea porque ya no baja nada.
        proyectos.finally(() => setLoadingData(false));
        setCatalogosCargados(false);
        void Promise.allSettled([proyectos, cargaRoles, cargaCategorias, cargaContratos]).then(() => setCatalogosCargados(true));
      };
      loadData();
    }
    // Depende SOLO de `isOpen`: ver el comentario de los proyectos. Con `profile` en la lista, todo
    // se pedía de nuevo apenas llegaba el perfil.
  }, [isOpen]);

  useEffect(() => {
    // Una renovación se carga igual que una solicitud existente —desde su `metadata`—, pero se CREA.
    const fuente = editingUser || renovacion?.plantilla;
    if (isOpen && fuente) {
      const meta = fuente.metadata || {};
      const [inTime, outTime] = (meta.schedule || " - ").split(" - ");
      /*
        Una solicitud guardada ANTES de esta regla puede traer jornadas que no coinciden con su propio
        calendario. No se pisan en silencio —cambiaría lo que se liquida—: se abre en ajuste, con la
        diferencia a la vista, y hay que justificarla o volver al calculado.
      */
      const m: any = meta;
      const rotativos = !!m.diasRotativos;
      const guardadas = meta.workdaysCount;
      const calculadasAlAbrir = rotativos ? null : jornadasDelCalendario(meta.startDate || fuente.hireDate?.split("T")[0] || "", meta.dueDate || "", Array.isArray(m.diasSemana) ? m.diasSemana : []);
      const abreEnAjuste = !rotativos && (!!m.workdaysOverridden || (guardadas != null && calculadasAlAbrir !== null && guardadas !== calculadasAlAbrir));
      // El importe guardado es el que se pactó: abrir la solicitud no es «cambiar de categoría», así que
      // no se le vuelve a proponer la escala encima (ver `propuestaAnterior`).
      propuestaAnterior.current = `${meta.categoriaSatId || ""}::${(meta as any).contratoId || ""}`;
      // Y no es una propuesta de la app: no se recalcula solo (sí si se cambia la categoría o el tipo).
      ultimaPropuesta.current = "";
      setFormData({
        fullName: meta.fullName || `${fuente.firstName} ${fuente.lastName}`,
        projectIds: meta.projectIds || [],
        // Las tres formas en que quedó guardado el rol según quién creó la solicitud.
        roleFrameIds: (meta.rolesFrameIds?.length ? meta.rolesFrameIds : meta.roles_frame?.length ? meta.roles_frame : meta.roleFrameId ? [meta.roleFrameId] : []).map((rf: any) => String(typeof rf === "string" ? rf : rf?._id)).filter(Boolean),
        categoriaSatId: meta.categoriaSatId || "",
        startDate: meta.startDate || fuente.hireDate?.split("T")[0] || "",
        // Los días marcados, si la solicitud se pidió con un contrato por días sueltos.
        fechasTrabajadas: Array.isArray((m as any).fechasTrabajadas) ? ((m as any).fechasTrabajadas as string[]) : [],
        dueDate: meta.dueDate || "",
        workdaysCount: meta.workdaysCount?.toString() || "",
        // Las solicitudes anteriores a este campo no traen días: se abren vacías y hay que
        // elegirlos, en vez de inventar una semana que nadie declaró.
        diasPorSemana: (meta as any).diasPorSemana?.toString() || "",
        diasSemana: Array.isArray((meta as any).diasSemana) ? ((meta as any).diasSemana as number[]) : [],
        diasRotativos: !!(meta as any).diasRotativos,
        workdaysOverridden: abreEnAjuste,
        workdaysOverrideReason: abreEnAjuste ? m.workdaysOverrideReason || "" : "",
        workdaysOverrideNote: abreEnAjuste ? m.workdaysOverrideNote || "" : "",
        inTime: inTime || "",
        empresaContratoId: meta.empresaContratoId || "",
        modalidadId: (meta as any).modalidadId ? String((meta as any).modalidadId) : "",
        sedeId: Number((meta as any).sedeId) > 0 ? String((meta as any).sedeId) : "",
        convenioId: meta.convenioId || "",
        outTime: outTime || "",
        dailyRate: meta.dailyRate?.toString() || "",
        isReplacement: meta.isReplacement || false,
        // Las solicitudes anteriores a este campo se abren sin trámite: hay que elegirlo, en vez de
        // dar por hecho uno de los dos.
        tipoImpositivo: esTipoImpositivo(meta.tipoImpositivo) ? meta.tipoImpositivo : "",
        contratoId: (meta as any).contratoId || "",
        areaShiftAssignments: Array.isArray((meta as any).areaShiftAssignments) ? (meta as any).areaShiftAssignments : [],
        empleado_id_reemplezado: meta.empleado_id_reemplezado != null ? String(meta.empleado_id_reemplezado) : "",
        replacedUserId: meta.replacedUserId ? String(meta.replacedUserId) : "",
        motivoReemplazoId: meta.motivoReemplazoId ? String(meta.motivoReemplazoId) : "",
        comentarios: meta.comentarios || "",
      });
    } else if (isOpen && !fuente) {
      setFormData({
        fullName: "",
        projectIds: [],
        roleFrameIds: [],
        categoriaSatId: "",
        startDate: "",
        fechasTrabajadas: [],
        dueDate: "",
        workdaysCount: "",
        diasPorSemana: SEMANA_POR_DEFECTO.diasPorSemana,
        diasSemana: [...SEMANA_POR_DEFECTO.diasSemana],
        diasRotativos: false,
        workdaysOverridden: false,
        workdaysOverrideReason: "",
        workdaysOverrideNote: "",
        inTime: "",
        empresaContratoId: "",
        modalidadId: "",
        sedeId: "",
        convenioId: "",
        outTime: "",
        dailyRate: "",
        isReplacement: false,
        tipoImpositivo: "",
        contratoId: "",
        areaShiftAssignments: [],
        empleado_id_reemplezado: "",
        replacedUserId: "",
        motivoReemplazoId: "",
        comentarios: "",
      });
      setReplacedSearchTerm("");
      setUserSearchTerm("");
      setSelectedUser(null);
    }
    // La renovación arranca sin persona elegida: la pone el efecto de abajo, desde la lista de usuarios.
    if (isOpen && renovacion && !editingUser) setSelectedUser(null);
  }, [isOpen, editingUser, renovacion]);

  /*
    AL EDITAR, LA PERSONA ELEGIDA VUELVE A ESTAR ELEGIDA.

    La solicitud guarda a quién es (`solicitudUserId`), pero al abrirla sólo se recuperaba el nombre:
    la persona quedaba como si no estuviera elegida. Va DESPUÉS del efecto de arriba, que la limpia al abrir.
  */
  /*
    Se PIDE por su id. Antes se buscaba en la lista completa que el modal tenía en memoria; ahora esa
    lista no existe y la persona puede no estar entre las que muestra el buscador.
  */
  const traerPersonaPorId = async (id: string) => {
    const { users } = await usersAPI.list({ picker: true, ids: String(id), limit: 1 });
    return users?.[0] || null;
  };

  /*
    LA PERSONA ES LA DE ESTA SOLICITUD, NO LA QUE QUEDÓ DE LA ANTERIOR (15/12/2026).

    Al editar solicitudes seguidas desde «Enviados», el efecto de arriba sólo limpia la persona en un alta
    nueva, y acá se salteaba si ya había una elegida: la segunda solicitud se guardaba con el nombre propio
    y el `solicitudUserId` de la primera, y al aprobarla el contrato iba a la ficha de otra persona (13
    solicitudes de noviembre). Ahora, si la elegida no es la de la solicitud, se suelta y se trae la suya.
    El server además rechaza un nombre que no coincide con la persona (`personaDeLaSolicitudNoCoincide`).
  */
  useEffect(() => {
    if (!isOpen || !editingUser) return;
    const id = (editingUser?.metadata as any)?.solicitudUserId;
    if (!id) {
      setSelectedUser(null);
      return;
    }
    if (selectedUser && String(selectedUser._id) === String(id)) return;
    setSelectedUser(null);
    let vigente = true;
    void traerPersonaPorId(String(id))
      .then((persona) => { if (vigente && persona) setSelectedUser(persona); })
      .catch((e) => console.error("Error trayendo la persona de la solicitud:", e));
    return () => { vigente = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editingUser]);

  // RENOVACIÓN: la persona es la del contrato que vence.
  useEffect(() => {
    const id = renovacion?.plantilla?.metadata?.solicitudUserId;
    if (!isOpen || !id || editingUser) return;
    let vigente = true;
    void traerPersonaPorId(String(id))
      .then((persona) => { if (vigente && persona) setSelectedUser(persona); })
      .catch((e) => console.error("Error trayendo la persona de la renovación:", e));
    return () => { vigente = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, renovacion, editingUser]);

  /*
    ARRANCA EN «PEDIDO DE ARCA».

    Es la vía de la enorme mayoría de las contrataciones, así que dejarlo vacío hacía que el
    coordinador tuviera que elegir siempre lo mismo. El default es visible y se cambia con un click:
    no es un dato que se guarde a espaldas de nadie.

    Solo rellena cuando está vacío, así que no pisa lo que traiga una solicitud que se está
    editando. Y sale de los estados del ABM: si el de alta temprana no está configurado, no se
    inventa una selección que no existe.
  */

  /*
    LAS PERSONAS QUE OFRECE LA VENTANA: por texto y por rol.

    Estaba escrito adentro del JSX del desplegable; al mudarse a la ventana se saca acá para que la
    condición se lea una vez y no se recalcule en cada tecla dentro del render.
  */
  /*
    300 ms DE ESPERA ANTES DE PREGUNTAR.

    Sin la espera, escribir «Martínez» son ocho consultas y las siete primeras se tiran. Con la
    espera es una. El `pedidoPersonasRef` descarta las respuestas viejas: sin eso, una consulta lenta
    que vuelve tarde pisa el resultado de la que se escribió después.
  */
  const pedidoPersonasRef = useRef(0);
  const rolesParaElServer = selectedRoleFilters.join(",");
  useEffect(() => {
    if (!isOpen) return;
    const id = ++pedidoPersonasRef.current;
    setBuscandoPersonas(true);
    const t = setTimeout(() => {
      usersAPI
        .list({
          page: 1,
          limit: POR_PAGINA,
          metadataActivo: "true",
          picker: true,
          // `email` es el parámetro de búsqueda del listado: mira el mail, el nombre y el apellido.
          email: userSearchTerm.trim() || undefined,
          rolFrame: rolesParaElServer || undefined,
        })
        .then((r) => {
          if (id !== pedidoPersonasRef.current) return;
          setPersonas(r.users || []);
          setTotalPersonas(r.pagination?.total ?? (r.users || []).length);
        })
        .catch((e) => {
          if (id !== pedidoPersonasRef.current) return;
          console.error("Error buscando personas:", e);
          setPersonas([]);
          setTotalPersonas(0);
        })
        .finally(() => {
          if (id === pedidoPersonasRef.current) setBuscandoPersonas(false);
        });
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, userSearchTerm, rolesParaElServer]);

  /** Lo que la lista dibuja: ya viene filtrado y recortado por el server. */
  const personasFiltradas = personas;

  /*
    EL CONTRATO QUE RIGE DE CADA PERSONA, para decirlo en su fila.

    La lista trae a TODAS las personas registradas, tengan o no contrato vigente. Sin decirlo, alguien
    que trabaja hace años y alguien que hizo una jornada el año pasado se veían iguales, y parecía que
    el listado filtraba algo. Misma regla que el resto de la plataforma (`getContratoActivo`), sobre
    los contratos de todos sus proyectos.
  */
  const contratoDePersona = useMemo(() => {
    const ddmmaaaa = (iso: string) => {
      const [y, m, d] = iso.split("-");
      return y && m && d ? `${d}/${m}/${y}` : "—";
    };
    const mapa = new Map<string, { vigente: boolean; alta: string; baja: string } | null>();
    for (const u of personasFiltradas) {
      /*
        `contratoQueRige` lo eligió el server con la misma regla que `getContratoActivo` (ver
        `contratosQueRigenDeLasPersonas`). Antes se elegía acá, y para poder hacerlo había que bajarse
        las fechas de TODOS los contratos de TODAS las personas.
      */
      const c = (u as any).contratoQueRige;
      mapa.set(String(u._id), c ? { vigente: esContratoVigente(c), alta: ddmmaaaa(fechaISO(c.fecha_alta_contrato)), baja: ddmmaaaa(fechaISO(c.fecha_baja_contrato)) } : null);
    }
    return mapa;
  }, [personasFiltradas]);
  const conContratoVigente = useMemo(() => [...contratoDePersona.values()].filter((c) => c?.vigente).length, [contratoDePersona]);

  /*
    CUÁNTA GENTE TIENE CADA ROL, para el filtro de la ventana de personas.

    Sin el número, el filtro es una lista de trescientas especialidades donde la mayoría no filtra
    nada: se elige una, la lista de personas queda vacía y no hay forma de saber si el filtro está mal
    o si de verdad no hay nadie. El conteo contesta eso antes de tocar nada.

    Se cuenta con el MISMO criterio que después filtra (`personasFiltradas`): el rol figura en su
    ficha o en alguno de sus proyectos. Si contara distinto, el número prometería un resultado que el
    filtro no da.
  */
  // El conteo por rol lo hace el server (`usersAPI.rolesFrameCounts`): ver `personasPorRol` arriba.

  /*
    QUIÉNES PUEDEN SER REEMPLAZADOS: el equipo del proyecto elegido, menos la persona del alta.

    Se filtra por los proyectos que tiene cargados cada ficha (`metadata.projects`), que es el mismo
    criterio que usa el escritorio para armar el equipo. Reemplazar a alguien que no está en el
    proyecto no es un reemplazo, y ofrecer la lista completa de la plataforma convertiría el
    buscador en una lista de cientos de nombres donde el correcto es uno.
  */
  /** El proyecto elegido, resuelto. La solicitud es de UNO: `projectIds` guarda ese uno. */
  const proyectoElegido = useMemo(() => projects.find((p) => formData.projectIds.includes(p._id)) || null, [projects, formData.projectIds]);

  const contratoElegido = useMemo(() => contratos.find((c) => c._id === formData.contratoId) || null, [contratos, formData.contratoId]);

  /*
    LOS LÍMITES DEL TIPO DE CONTRATO: horas por jornada y días por semana (se cargan en Contratos).

    Un «5x7» no se puede pedir con 6 días ni con un horario de 9 horas. Los días se acotan en el
    momento —el campo no pasa del tope y, si ya había más, se recortan—; las horas se avisan debajo
    del horario y frenan el envío, porque cuál de las dos puntas corregir lo decide quien carga.
    Sin límite cargado en el contrato, no se acota nada.
  */
  /*
    EL MULTIPLICADOR DEL TIPO DE CONTRATO. Un «Jornada» con 1,5 paga una vez y media la escala.

    Cero, vacío o sin cargar es «sin multiplicador» y vale 1: multiplicar por cero dejaría el importe
    en nada, que es lo contrario de lo que un campo vacío quiere decir.
  */
  const multiplicadorDiario = Number(contratoElegido?.data?.multiplicadorDiario) > 0 ? Number(contratoElegido!.data!.multiplicadorDiario) : 1;
  /** Las jornadas del tipo de contrato: el importe por jornada divide la escala mensual por esto (ver `importePorJornada`). */
  const jornadasDelTipo = Number(contratoElegido?.data?.cantidadJornadas) > 0 ? Number(contratoElegido!.data!.cantidadJornadas) : null;

  /**
   * ESTE TIPO DE CONTRATO SE PIDE POR DÍAS SUELTOS, no por período (ver `modoFechas` en el ABM).
   *
   * Cambia el calendario del formulario: en vez de «desde» y «hasta» se pintan los días uno por uno,
   * como en Vacaciones, y cada día marcado es una jornada. Se puede marcar uno solo.
   */
  const porDiasSueltos = contratoElegido?.data?.modoFechas === "dias";
  /*
    SERVICIOS POR DÍA, CON LOS DÍAS DE LA SEMANA (27/11/2026, pedido del usuario: «falta la elección de días en
    Editar Solicitud», «como la solicitud de contratación»). Un tipo por días sueltos con trámite constancia
    de CUIT («Servicios Adicional», «Servicios Intercambio») se pide como un período —Desde y Hasta, no el
    calendario— y, en «Cómo trabaja en este turno», los días de la semana que trabaja: la lista de días es el
    período filtrado por esos días, una jornada cada uno, y se guarda como siempre (`fechasTrabajadas`). Antes
    iba por el calendario entero (domingos incluidos) y el panel sólo mostraba la lista. Los tipos por día de ARCA («Jornada») siguen con el rango entero: cada día
    es un alta, y días no correlativos van en contratos separados (decisión del 04/11). Igual que en el
    escritorio (`rangoConDiasWizard` en ProjectTeamPage).
  */
  // Por el trámite y no por `esServicios`: ése es «sin convenio ni categoría», que desde el 09/10 no es ninguno.
  const rangoConDias = porDiasSueltos && formData.tipoImpositivo === "constancia_cuit";
  /** La lista de días del rango que caen en los días de la semana elegidos, con lo que de ella se deduce. */
  const fechasDeRango = (desde: string, hasta: string, dias: number[]) => {
    const fechas = fechasDelCalendario(desde, hasta, dias);
    return { fechasTrabajadas: fechas, workdaysCount: String(fechas.length), workdaysOverridden: false, workdaysOverrideReason: "", workdaysOverrideNote: "" };
  };

  /**
   * LOS DÍAS MARCADOS EN EL CALENDARIO, y todo lo que se deduce de ellos.
   *
   * De la lista salen las cuatro cosas que el contrato necesita y que nadie tendría por qué volver a
   * cargar a mano: el período que abarcan (el primero y el último), cuántas jornadas son (una por
   * día), qué días de la semana toca y cuántos son. La lista exacta se guarda aparte
   * (`fechasTrabajadas`): «los martes de septiembre» y «el 2, el 9 y el 23» tienen los mismos días
   * de la semana y el mismo período, y no son lo mismo.
   */
  const elegirDiasSueltos = (fechas: string[]) => {
    const dias = [...new Set(fechas.filter(Boolean))].sort();
    if (dias.length === 0) {
      setFormData((p) => ({ ...p, fechasTrabajadas: [], startDate: "", dueDate: "", workdaysCount: "", diasSemana: [], diasPorSemana: "" }));
      return;
    }
    const diasSemana = [...new Set(dias.map((d) => new Date(`${d}T00:00:00`).getDay()))].sort((a, b) => a - b);
    setFormData((p) => ({
      ...p,
      fechasTrabajadas: dias,
      startDate: dias[0],
      dueDate: dias[dias.length - 1],
      diasSemana,
      diasPorSemana: String(diasSemana.length),
      diasRotativos: false,
      workdaysCount: String(dias.length),
      // Es el número real de jornadas, no un ajuste a mano: cada día marcado es una.
      workdaysOverridden: false,
      workdaysOverrideReason: "",
      workdaysOverrideNote: "",
    }));
  };

  /*
    LA DIFERENCIA CONTRA LA ESCALA, cuando se pisa el importe propuesto.

    El número de la categoría es el del convenio; el que se paga puede ser otro, y está bien que lo
    sea. Lo que no puede pasar es que la diferencia quede invisible: pagar de menos que la escala es
    un problema, y pagar de más es una decisión que alguien tomó y conviene que se vea escrita.

    `null` mientras no haya categoría o el importe coincida: no hay nada que mostrar.
  */
  const diferenciaContraEscala = useMemo(() => {
    // Con el multiplicador incluido: si no, un contrato de 1,5 mostraría siempre «+50% contra la escala».
    const escala = importePorJornadaDeCategoria(categoriaElegida || undefined, multiplicadorDiario, jornadasDelTipo);
    const cargado = Number(formData.dailyRate);
    if (!escala || !Number.isFinite(cargado) || !formData.dailyRate) return null;
    const delta = Number((cargado - escala).toFixed(2));
    return delta === 0 ? null : { escala, delta };
  }, [categoriaElegida, formData.dailyRate, multiplicadorDiario, jornadasDelTipo]);

  const limiteHoras = contratoElegido?.data?.horasPorJornada ?? null;
  const limiteDias = contratoElegido?.data?.diasPorSemana ?? null;
  const duracionHorario = horasDelHorario(formData.inTime, formData.outTime);
  const horarioExcedido = limiteHoras != null && duracionHorario != null && duracionHorario > limiteHoras;
  useEffect(() => {
    if (limiteDias == null) return;
    setFormData((p) => {
      if ((Number(p.diasPorSemana) || 0) <= limiteDias) return p;
      // Con días fijos se quedan los primeros de la semana (lunes primero); con rotativos, el conjunto entre los que rota no cambia.
      const lunesPrimero = [1, 2, 3, 4, 5, 6, 0];
      const dias = p.diasRotativos ? p.diasSemana : lunesPrimero.filter((d) => p.diasSemana.includes(d)).slice(0, limiteDias).sort((a, b) => a - b);
      // Servicios por día: menos días de la semana son menos días en la lista.
      return { ...p, diasPorSemana: String(limiteDias), diasSemana: dias, ...(rangoConDias && p.startDate && p.dueDate ? fechasDeRango(p.startDate, p.dueDate, dias) : {}) };
    });
  }, [limiteDias]);

  /** El trámite que declara cada tipo de contrato, por sus plantillas. Es lo que pinta el badge. */
  const tramitePorContrato = useMemo(() => {
    const m = new Map<string, TipoImpositivo>();
    for (const c of contratos) {
      const t = tipoImpositivoDeContrato(c._id, contratoFrames, todosLosEstados);
      if (t) m.set(c._id, t);
    }
    return m;
  }, [contratos, contratoFrames, todosLosEstados]);


  /*
    LAS COORDINACIONES DE QUIEN PIDE EN EL PROYECTO ELEGIDO.

    El server manda en `coordinatorAssignments` sólo las propias (ver `?slim=true` en
    `routes/projects.ts`), así que esto es «mis áreas y turnos acá». Es lo que se deja puesto en la
    solicitud: el coordinador pide el alta para su área, no para el proyecto entero.
  */
  const coordinacionesEnProyecto = useMemo<OpcionAreaTurno[]>(() => {
    return ((proyectoElegido as any)?.coordinatorAssignments || [])
      .filter((a: any) => a?.areaId && a?.shiftId)
      .map((a: any) => opcionAreaTurno(a.areaId, a.shiftId, a.sedeId, proyectoElegido));
  }, [proyectoElegido]);

  /*
    QUIÉN ELIGE ENTRE TODAS LAS ÁREAS Y TURNOS DEL PROYECTO, aunque además supervise algunas.

    El coordinador del proyecto (el responsable, `metadata.responsableId` = su id de FRAME) contrata
    para cualquier área, y lo mismo quien tiene la capacidad de serlo (`PROJECT_SUPERVISOR`). Antes
    alcanzaba con tener UNA área/turno a cargo en el proyecto para que la lista se redujera a esas:
    quien es las dos cosas —responsable y a cargo de un turno— no podía pedir un alta para otra área.
    Sólo quien supervisa áreas y turnos, sin nada más, sigue viendo únicamente las suyas.
  */
  const idFrameMio = (profile as any)?.metadata?.id ?? (yo as any)?.metadata?.id;
  const esResponsableDelProyecto = idFrameMio != null && (proyectoElegido as any)?.metadata?.responsableId != null && String((proyectoElegido as any).metadata.responsableId) === String(idFrameMio);
  const veTodoElProyecto = esResponsableDelProyecto || (yo?.permissions || []).includes(PROJECT_SUPERVISOR);
  const coordinaEnElProyecto = !veTodoElProyecto && coordinacionesEnProyecto.length > 0;

  /*
    Y SI QUIEN PIDE NO SUPERVISA NADA ACÁ, O ES COORDINADOR DEL PROYECTO (ver `veTodoElProyecto`), TODAS LAS DEL PROYECTO.

    El área y turno es obligatorio: es lo que precarga el wizard de aprobación. El listado de proyectos
    del móvil es liviano y no trae las áreas, así que se pide el proyecto con `team: "ids"` (sin el
    equipo poblado, que pesa MB). `null` mientras llega.
  */
  const [areasDelProyecto, setAreasDelProyecto] = useState<OpcionAreaTurno[] | null>(null);
  // La sede principal según el proyecto completo: la lista liviana del móvil puede no traer `metadata.sedeIds`.
  const [sedePrincipalCargada, setSedePrincipalCargada] = useState<number | null>(null);
  useEffect(() => {
    const id = proyectoElegido?._id;
    setAreasDelProyecto(null);
    setSedePrincipalCargada(null);
    // Siempre, también para quien coordina (que elige sólo entre sus áreas): las áreas del proyecto acotan los roles.
    if (!id) return;
    let cancelado = false;
    projectsAPI
      .getProject(id, { team: "ids" })
      .then((p) => {
        if (cancelado) return;
        setSedePrincipalCargada(sedePrincipalDe((p as any).metadata));
        setAreasDelProyecto(((p.areasConfig || []) as any[]).flatMap((ac) => (ac.shiftIds || []).map((s: any) => opcionAreaTurno(ac.areaId, s, ac.sedeId, p))));
      })
      .catch(() => !cancelado && setAreasDelProyecto([]));
    return () => {
      cancelado = true;
    };
  }, [proyectoElegido?._id]);

  /** Las áreas del proyecto (una vez cada una) con los roles empresa que trabajan en ellas. */
  const areasDelProyectoConRoles = useMemo(() => {
    const ids = [...new Set((areasDelProyecto || []).map((o) => o.areaId))];
    return ids.map((id) => {
      const a = areasConRoles.find((x) => x._id === id);
      return { areaId: id, nombre: a?.name || (areasDelProyecto || []).find((o) => o.areaId === id)?.areaNombre || "Área", rolesFrame: (a?.rolesFrame || []).map(String) };
    });
  }, [areasDelProyecto, areasConRoles]);
  /*
    UN SUPERVISOR PIDE ALTAS SÓLO PARA SUS ÁREAS (pedido del 18/10/2026): los roles que se le ofrecen son
    los de las áreas que supervisa en este proyecto, y se le avisa. El coordinador del proyecto (y quien
    ve todo el proyecto, ver `veTodoElProyecto`) puede dar de alta a cualquiera: ve los de todas las áreas.
  */
  const areasParaRoles = useMemo(() => {
    if (!coordinaEnElProyecto) return areasDelProyectoConRoles;
    const mias = new Set(coordinacionesEnProyecto.map((o) => o.areaId));
    return areasDelProyectoConRoles.filter((a) => mias.has(a.areaId));
  }, [areasDelProyectoConRoles, coordinaEnElProyecto, coordinacionesEnProyecto]);
  /** Los roles que se ofrecen: la unión de los de esas áreas. Vacío = no hay con qué acotar. */
  const rolesDeLasAreasDelProyecto = useMemo(() => new Set(areasParaRoles.flatMap((a) => a.rolesFrame)), [areasParaRoles]);
  const rolesAcotadosPorArea = !!proyectoElegido && rolesDeLasAreasDelProyecto.size > 0;
  /*
    Al supervisor no le queda elegido un rol de un área que no supervisa: el que viene precargado de la
    ficha de la persona (o de un proyecto anterior) se saca, y se elige entre los de sus áreas. Sólo
    cuando ya llegaron las áreas del proyecto, para no vaciarlo durante la carga.
  */
  useEffect(() => {
    if (!coordinaEnElProyecto || !rolesAcotadosPorArea || areasDelProyecto === null) return;
    setFormData((p) => {
      const quedan = p.roleFrameIds.filter((id) => rolesDeLasAreasDelProyecto.has(id));
      return quedan.length === p.roleFrameIds.length ? p : { ...p, roleFrameIds: quedan };
    });
  }, [coordinaEnElProyecto, rolesAcotadosPorArea, rolesDeLasAreasDelProyecto, areasDelProyecto, formData.roleFrameIds]);

  /** Lo que se puede elegir. `null` = todavía cargando las áreas del proyecto. */
  const opcionesCrudas: OpcionAreaTurno[] | null = coordinaEnElProyecto ? coordinacionesEnProyecto : areasDelProyecto;
  /*
    TURNOS POR SEDE (03/12/2026): de cada fila, sólo los turnos que valen en su sede (la de la fila, o la
    principal para la fila sin sede; `turnoValeEnSede`). Uno ya elegido que dejó de valer no desaparece:
    queda marcado (`yaNoVale`) para que se vea y se pueda cambiar.
  */
  const principalParaTurnos = sedePrincipalDe((proyectoElegido as any)?.metadata) ?? sedePrincipalCargada;
  const opcionesDelProyecto: OpcionAreaTurno[] | null = opcionesCrudas
    ? opcionesCrudas.flatMap((o) => {
        if (turnoValeEnSede({ sedeIds: o.turnoSedeIds }, o.sedeId ?? principalParaTurnos)) return [o];
        const yaElegida = formData.areaShiftAssignments.some((a) => a.areaId === o.areaId && a.shiftIds.includes(o.shiftId));
        return yaElegida ? [{ ...o, yaNoVale: true }] : [];
      })
    : null;
  /*
    EL TURNO VA PRIMERO Y EL HORARIO SALE DE ÉL.

    Antes era al revés: se cargaba el horario y de los turnos quedaban sólo los que lo cubrían. Había
    que saber de memoria a qué hora entra cada turno para que apareciera el que se quería, y hasta
    entonces la lista estaba deshabilitada. Ahora se elige el área y el turno —que es el dato que quien
    pide el alta tiene— y el horario queda puesto con el del turno, modificable abajo.

    Lo único que acota es el ROL (pedido del 18/10/2026): con un rol elegido se ofrecen sólo las áreas
    del proyecto donde ese rol trabaja (según `Area.rolesFrame`). Si ninguna lo tiene, no se ofrece
    ninguna y se dice por qué: el área de ese rol no está dada de alta en el proyecto.
  */
  const rolesDelAreaDe = (areaId: string) => areasDelProyectoConRoles.find((a) => a.areaId === areaId)?.rolesFrame || [];
  const filtraPorRol = rolesAcotadosPorArea && formData.roleFrameIds.length > 0;
  /*
    LA SEDE FILTRA LAS ÁREAS (pedido del 19/10/2026): con La corte elegida se ofrecen sólo las áreas que
    están en La corte. La fila sin sede es la de la sede principal. Sin sedes en el proyecto no se filtra.
  */
  const principalDelProyecto = sedePrincipalDe((proyectoElegido as any)?.metadata);
  const sedeDeLaOpcion = (o: OpcionAreaTurno) => o.sedeId ?? principalDelProyecto;
  const sedeElegidaNum = Number(formData.sedeId) || null;
  const opcionesPorSede: OpcionAreaTurno[] | null = opcionesDelProyecto && sedeElegidaNum && principalDelProyecto ? opcionesDelProyecto.filter((o) => sedeDeLaOpcion(o) === sedeElegidaNum) : opcionesDelProyecto;
  /** Al supervisor, sólo las sedes donde supervisa algo: en otra no tendría áreas para cargar. */
  const sedesDelSupervisor = useMemo(() => (coordinaEnElProyecto ? new Set(coordinacionesEnProyecto.map((o) => o.sedeId ?? principalDelProyecto).filter((x): x is number => x != null)) : null), [coordinaEnElProyecto, coordinacionesEnProyecto, principalDelProyecto]);
  const opcionesSedeVisibles = sedesDelSupervisor && sedesDelSupervisor.size > 0 ? opcionesSede.filter((o) => sedesDelSupervisor.has(o.id)) : opcionesSede;
  useEffect(() => {
    if (!sedesDelSupervisor || sedesDelSupervisor.size === 0 || opcionesSedeVisibles.length === 0) return;
    if (!opcionesSedeVisibles.some((o) => String(o.id) === formData.sedeId)) setFormData((p) => ({ ...p, sedeId: String(opcionesSedeVisibles[0].id) }));
  }, [sedesDelSupervisor, opcionesSedeVisibles, formData.sedeId]);

  const opcionesAreaTurno: OpcionAreaTurno[] | null = opcionesPorSede && filtraPorRol ? opcionesPorSede.filter((o) => rolesDelAreaDe(o.areaId).some((id) => formData.roleFrameIds.includes(id))) : opcionesPorSede;
  /** Había áreas en esa sede, pero ninguna tiene el rol elegido: no se ofrece ninguna y se explica. */
  const sinAreaParaElRol = filtraPorRol && (opcionesPorSede || []).length > 0 && (opcionesAreaTurno || []).length === 0;
  /** La sede elegida no tiene áreas en el proyecto (las hay en otras sedes). */
  const sinAreasEnLaSede = (opcionesDelProyecto || []).length > 0 && (opcionesPorSede || []).length === 0;
  /*
    El rol SÍ está en un área del proyecto, pero quien pide no la supervisa: un supervisor sólo pide
    para sus áreas (ver `coordinacionesEnProyecto`). Antes el aviso decía que el rol no estaba en
    ninguna área del proyecto, que es falso y mandaba a tocar la configuración sin motivo.
  */
  const areasDelRolEnProyecto = areasDelProyectoConRoles.filter((a) => a.rolesFrame.some((id) => formData.roleFrameIds.includes(id))).map((a) => a.nombre);
  const rolEnAreaQueNoSupervisa = sinAreaParaElRol && coordinaEnElProyecto && areasDelRolEnProyecto.length > 0;

  /** Por área, con sus turnos en el orden del día: con muchas combinaciones, una lista plana no se lee. */
  // Una entrada por fila área + sede: «Edición · Libertador» y «Edición · Huidobro» son dos, cada una con su supervisor.
  const nombreDeSede = (id: number | null) => (id ? catalogoSedes.find((x) => Number(x.data?.id) === id)?.name || `Sede ${id}` : "");
  const areasAgrupadas = useMemo(() => {
    const porArea = new Map<string, { areaId: string; filaKey: string; sedeId: number | null; nombre: string; turnos: OpcionAreaTurno[] }>();
    for (const o of opcionesAreaTurno || []) {
      const filaKey = claveFilaArea(o);
      // Sin sede es la fila de la sede principal: se aclara si la misma área también se ofrece en otra sede.
      const principal = Number((proyectoElegido as any)?.metadata?.sedeIds?.[0] || (proyectoElegido as any)?.metadata?.sedeId) || null;
      const otraSede = !o.sedeId && (opcionesAreaTurno || []).some((x) => x.areaId === o.areaId && x.sedeId);
      const nombre = o.sedeId ? `${o.areaNombre} · ${nombreDeSede(o.sedeId)}` : otraSede && principal ? `${o.areaNombre} · ${nombreDeSede(principal)} (principal)` : o.areaNombre;
      const area = porArea.get(filaKey) || { areaId: o.areaId, filaKey, sedeId: o.sedeId, nombre, turnos: [] };
      if (!area.turnos.some((t) => t.shiftId === o.shiftId)) area.turnos.push(o);
      porArea.set(filaKey, area);
    }
    return [...porArea.values()].map((a) => ({ ...a, turnos: a.turnos.sort((x, y) => x.orden.localeCompare(y.orden)) })).sort((a, b) => a.nombre.localeCompare(b.nombre));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opcionesAreaTurno, catalogoSedes, proyectoElegido]);

  /** La combinación elegida, si es una de las ofrecidas. Sin esto la solicitud no se envía. */
  /*
    ÁREA × SEDE EXPLÍCITA (18/10/2026): la asignación guarda la sede de la fila; para la fila sin sede de
    un área que está en varias sedes, guarda la principal del proyecto (si no, quedaría «falta elegir
    sede»). Con una sola fila no se guarda sede, como siempre.
  */
  const sedePrincipalProyecto = sedePrincipalDe((proyectoElegido as any)?.metadata) ?? sedePrincipalCargada;
  const areaEnVariasSedes = (areaId: string) => [...(areasDelProyecto || []), ...(opcionesAreaTurno || [])].some((x) => x.areaId === areaId && x.sedeId);
  const sedeAGuardar = (o: { areaId: string; sedeId: number | null }): number | null => o.sedeId ?? (areaEnVariasSedes(o.areaId) ? sedePrincipalProyecto : null);
  const coincideLaSede = (a: { sedeId?: number | null }, o: OpcionAreaTurno) => {
    const sedeA = sedeDe(a.sedeId);
    if (sedeA === o.sedeId) return true;
    // La principal guardada explícita es la fila sin sede.
    return o.sedeId === null && sedeA !== null && sedeA === sedePrincipalProyecto;
  };
  const areaTurnoElegido = (opcionesAreaTurno || []).find((o) => formData.areaShiftAssignments.some((a) => a.areaId === o.areaId && a.shiftIds.includes(o.shiftId) && coincideLaSede(a, o))) || null;
  /** Un área de una sede fija la sede de la solicitud: la sede de la persona sale de su contrato. */
  // La sede ya no la fija el área: se elige primero y filtra las áreas (ver `opcionesPorSede`).
  const sedeFijadaPorArea: number | null = null;
  const elegirAreaTurno = (o: OpcionAreaTurno) => {
    const guardar = sedeAGuardar(o);
    setFormData((prev) => ({ ...prev, areaShiftAssignments: [{ areaId: o.areaId, shiftIds: [o.shiftId], ...(guardar ? { sedeId: guardar } : {}) }], ...(guardar ? { sedeId: String(guardar) } : {}) }));
  };

  /*
    LAS ÁREAS SE COLAPSAN.

    Un proyecto grande son muchas áreas con tres turnos cada una: abiertas todas, la lista empujaba el
    resto del formulario fuera de la pantalla. Arrancan cerradas, salvo la del turno ya elegido —para
    verlo sin buscarlo— o la única, si hay una sola. Cerrada, el encabezado dice el turno elegido ahí.
    `null` = nadie tocó nada todavía: manda ese default. Cambiar de proyecto vuelve a empezar.
  */
  const [areasTocadas, setAreasTocadas] = useState<Set<string> | null>(null);
  useEffect(() => setAreasTocadas(null), [isOpen, proyectoElegido?._id]);
  const areasAbiertas: Set<string> = areasTocadas ?? new Set(areasAgrupadas.length === 1 ? [areasAgrupadas[0].filaKey] : areaTurnoElegido ? [claveFilaArea(areaTurnoElegido)] : []);
  const alternarArea = (areaId: string) => {
    const next = new Set(areasAbiertas);
    if (next.has(areaId)) next.delete(areaId);
    else next.add(areaId);
    setAreasTocadas(next);
  };

  /*
    El trámite se DEDUCE del tipo de contrato elegido y se guarda con la solicitud.

    Antes se elegía a mano, con «Pedido de ARCA» preseleccionado. Ahora el tipo de contrato lo
    determina, así que este efecto sólo copia el resultado al formulario: el wizard de aprobación
    sigue leyendo `tipoImpositivo` para precargarse, y así no se entera del cambio.
  */
  useEffect(() => {
    const tipo = formData.contratoId ? tramitePorContrato.get(formData.contratoId) || "" : "";
    if (tipo !== formData.tipoImpositivo) setFormData((p) => ({ ...p, tipoImpositivo: tipo }));
  }, [formData.contratoId, formData.tipoImpositivo, tramitePorContrato]);

  /*
    Con UNA sola opción —el coordinador de un área y un turno, el caso normal— queda puesta sola: es
    exactamente el dato que el alta necesita. Con varias se elige abajo. Si lo que estaba elegido ya
    no es una opción (cambió el proyecto), se limpia. Mientras cargan las áreas no se toca nada: una
    solicitud que se está editando no tiene que perder su área por un instante sin datos.
  */
  useEffect(() => {
    if (!opcionesAreaTurno) return;
    if (opcionesAreaTurno.length === 1) {
      const { areaId, shiftId } = opcionesAreaTurno[0];
      const sedeId = sedeAGuardar(opcionesAreaTurno[0]);
      // Sólo si no había nada elegido: una renovación o una solicitud que se edita traen su área, y si es
      // una opción válida se respeta (si no lo es, la limpia el caso de abajo y entonces se completa).
      const yaElegidaValida = (p: typeof formData) => p.areaShiftAssignments.some((a) => a.areaId === areaId && a.shiftIds.includes(shiftId));
      setFormData((p) =>
        yaElegidaValida(p) || (p.areaShiftAssignments.length === 1 && p.areaShiftAssignments[0].areaId === areaId && p.areaShiftAssignments[0].shiftIds.includes(shiftId) && sedeDe(p.areaShiftAssignments[0].sedeId) === sedeId)
          ? p
          : { ...p, areaShiftAssignments: [{ areaId, shiftIds: [shiftId], ...(sedeId ? { sedeId } : {}) }], ...(sedeId ? { sedeId: String(sedeId) } : {}) },
      );
      return;
    }
    setFormData((p) => {
      const sigueValida = p.areaShiftAssignments.some((a) => opcionesAreaTurno.some((o) => o.areaId === a.areaId && a.shiftIds.includes(o.shiftId)));
      return sigueValida || p.areaShiftAssignments.length === 0 ? p : { ...p, areaShiftAssignments: [] };
    });
  }, [opcionesAreaTurno]);

  /*
    EL HORARIO DEL TURNO ELEGIDO, COPIADO AL FORMULARIO.

    Se aplica cuando CAMBIA el turno y no en cada render: si se reescribiera siempre, no se podría
    modificar la entrada ni la salida, que es justo para lo que está el campo («Modificar horario»).

    El primer turno que se ve con un horario ya cargado NO se pisa: es una solicitud que se está
    editando, o una renovación precargada del contrato anterior, y ahí el horario guardado manda —puede
    diferir del del turno a propósito—. Recién un cambio posterior de turno trae su horario.
  */
  const turnoAplicado = useRef<string>("");
  useEffect(() => {
    const clave = areaTurnoElegido ? `${areaTurnoElegido.areaId}::${areaTurnoElegido.shiftId}` : "";
    if (clave === turnoAplicado.current) return;
    const yaTeniaHorario = turnoAplicado.current === "" && !!formData.inTime && !!formData.outTime;
    turnoAplicado.current = clave;
    if (!clave || yaTeniaHorario) return;
    const { inicio, fin } = areaTurnoElegido!;
    if (!inicio || !fin) return;
    setFormData((p) => (p.inTime === inicio && p.outTime === fin ? p : { ...p, inTime: inicio, outTime: fin }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaTurnoElegido]);

  /*
    ¿El horario elegido se sale del turno? (ver `horarioDentroDelTurno`). Sólo para avisar: no frena.
  */
  const fueraDelTurno = !!areaTurnoElegido?.horario && !!formData.inTime && !!formData.outTime && !horarioDentroDelTurno(areaTurnoElegido.inicio, areaTurnoElegido.fin, formData.inTime, formData.outTime);

  /*
    LOS DÍAS Y EL HORARIO NO EXISTEN HASTA QUE HAYA ÁREA Y TURNO.

    Antes estaban sueltos en el formulario y sólo se deshabilitaba el horario: se podía declarar «5
    días, lunes a viernes, de 00:00 a 07:00» sin decir de qué turno se estaba hablando, y al elegirlo
    el horario se pisaba con el del turno —trabajo tirado—. Ahora los dos campos viven adentro del
    turno elegido, que es a lo que pertenecen: son cómo trabaja ESTA persona en ESE turno.

    Si el proyecto no tiene áreas y turnos cargados no se pide ninguno (ver el envío): ahí se muestran
    igual y sueltos (`proyectoSinAreas`), porque esconderlos dejaría la solicitud sin días ni horario
    y sin forma de cargarlos.
  */
  const proyectoSinAreas = opcionesAreaTurno !== null && opcionesAreaTurno.length === 0;

  /*
    CÓMO TRABAJA EN ESE TURNO: los días, el horario y las jornadas, adentro del turno que se eligió.

    Es una sola cosa —cuántos días por semana y cuáles trabaja en ese turno, a qué hora entra y sale,
    y cuántas jornadas suma el período— y estaba repartida en tres lugares del formulario, dos de
    ellos antes de que se supiera de qué turno se hablaba. Va adentro del área desplegada, debajo de
    los turnos, para que se lea como lo que es: la continuación de haber elegido ese turno.

    Es una función y no un bloque suelto porque se dibuja en tres lugares: adentro del área elegida,
    debajo del área y turno únicos cuando el proyecto ofrece uno solo, y sola cuando el proyecto no
    tiene áreas configuradas —ahí no hay turno al que pertenecer, y esconderla dejaría la solicitud
    sin días, sin horario y sin jornadas—.

    Cuántos días por semana se admiten como MÁXIMO lo sigue mandando el tipo de contrato
    (`limiteDias`): el turno dice cuáles, el contrato cuántos.
  */
  const panelComoTrabaja = (titulo: string) => (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-800/40">
      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{titulo}</p>
      {/*
        CON DÍAS SUELTOS NO HAY DÍAS POR SEMANA QUE ELEGIR.

        Todo sale de los días marcados en el calendario: una jornada por día y los días de la semana
        que tocan. Dejar los campos abiertos permitiría cargar «5 días por semana» sobre tres días
        marcados —un dato que se contradice con el calendario de arriba—.
      */}
      {porDiasSueltos && !rangoConDias ? (
        <div id="bloque-dias" className="rounded-lg border border-slate-200 bg-white/60 p-2.5 text-[11px] text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400">
          {formData.fechasTrabajadas.length > 0 ? (
            <>
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {formData.fechasTrabajadas.length} {formData.fechasTrabajadas.length === 1 ? "jornada" : "jornadas"}
              </span>
              : {formData.fechasTrabajadas.map((d) => new Date(`${d}T00:00:00`).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" })).join(" · ")}
            </>
          ) : (
            "Marcá los días arriba: de ahí salen las jornadas y los días que trabaja."
          )}
        </div>
      ) : (
        <div id="bloque-dias" className="space-y-3">
          <DiasDeTrabajo
            variante="mobile"
            jornadas={Number(formData.diasPorSemana) || 0}
            onJornadas={(n) => setFormData((p) => ({ ...p, diasPorSemana: n ? String(limiteDias != null ? Math.min(n, limiteDias) : n) : "" }))}
            rotativos={formData.diasRotativos}
            onRotativos={cambiarRotativos}
            dias={formData.diasSemana}
            // Servicios por día: cambiar los días de la semana rearma la lista de días dentro del rango (ver `rangoConDias`).
            onDias={(d) => setFormData((p) => (rangoConDias ? { ...p, diasSemana: d, ...fechasDeRango(p.startDate, p.dueDate, d) } : { ...p, diasSemana: d }))}
            limiteContrato={limiteDias}
            sinRotativos={rangoConDias}
            errorDiasPorSemana={intentoEnviar ? erroresJornadas.diasPorSemana : undefined}
            errorDias={intentoEnviar ? erroresJornadas.dias : undefined}
          />
          {/* Servicios por día: las jornadas son los días del rango que caen en esos días de la semana; no hay nada que ajustar a mano. */}
          {rangoConDias && (
            <div className="rounded-lg border border-slate-200 bg-white/60 p-2.5 text-[11px] text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Cantidad de jornadas</p>
              <p className="mt-1 text-base font-bold text-slate-900 dark:text-white">{formData.fechasTrabajadas.length}</p>
              <p className="mt-1">
                {formData.fechasTrabajadas.length > 0
                  ? `Una por cada día que trabaja entre el ${new Date(`${formData.startDate}T00:00:00`).toLocaleDateString("es-AR")} y el ${new Date(`${formData.dueDate}T00:00:00`).toLocaleDateString("es-AR")}: ${formData.fechasTrabajadas.map((d) => new Date(`${d}T00:00:00`).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" })).join(" · ")}`
                  : "Ningún día de la semana elegido cae en el rango: elegí otros días o cambiá el rango arriba."}
              </p>
            </div>
          )}
        </div>
      )}
      {/*
        EL HORARIO, QUE YA VIENE PUESTO CON EL DEL TURNO.
        Se llama «Modificar» porque es lo que se hace acá: el turno elegido lo completa, y esto
        es para el caso en que esta persona entra o sale a otra hora que el turno.
      */}
      <div className="space-y-1">
        <label className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2">
          <FontAwesomeIcon icon={faClock} className="text-blue-500 text-[10px]" />
          Modificar Horario (Entrada - Salida)*
        </label>
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <SelectorHora valor={formData.inTime} onCambio={(h) => setFormData((p) => ({ ...p, inTime: h, outTime: !p.outTime && h && limiteHoras != null ? sumarMinutos(h, limiteHoras * 60) : p.outTime }))} etiqueta="Entrada" placeholder="Entrada" className={CLASE_HORA} />
          </div>
          <FontAwesomeIcon icon={faArrowRight} className="text-slate-400 text-xs" />
          <div className="flex-1">
            {/* `desde`: en la salida, cada hora muestra cuántas horas da la jornada. */}
            <SelectorHora valor={formData.outTime} onCambio={(h) => setFormData((p) => ({ ...p, outTime: h }))} etiqueta="Salida" placeholder="Salida" className={CLASE_HORA} desde={formData.inTime} />
          </div>
        </div>
        {horarioExcedido ? (
          <p className="text-[11px] font-medium text-red-600 dark:text-red-400">
            El tipo de contrato admite hasta {limiteHoras} h por jornada y el horario suma {duracionHorario?.toLocaleString("es-AR", { maximumFractionDigits: 2 })} h. Ajustá la entrada o la salida.
          </p>
        ) : (
          <p className="text-[11px] text-slate-400">
            {areaTurnoElegido?.horario ? `Viene del turno ${areaTurnoElegido.turnoNombre} (${areaTurnoElegido.horario}). Cambialo si esta persona entra o sale a otra hora.` : "Cargá la entrada y la salida: este proyecto no tiene turnos de los que sacarlas."}
            {limiteHoras != null && ` Hasta ${limiteHoras} h por jornada, según el tipo de contrato.`}
          </p>
        )}
        {/*
          EL HORARIO SE SALE DEL TURNO: SE AVISA, NO SE BLOQUEA.
          Que alguien entre antes o se quede después del turno es legítimo y hay que poder pedirlo;
          lo que no puede pasar es que se mande sin que nadie lo haya visto. Por eso es un aviso al
          lado del campo y no un error: la solicitud se envía igual.
        */}
        {fueraDelTurno && (
          <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
            Ojo: {formData.inTime} a {formData.outTime} se sale del turno {areaTurnoElegido!.turnoNombre} ({areaTurnoElegido!.horario}). Se puede pedir igual.
          </p>
        )}
      </div>
      {/*
        Las jornadas TOTALES (22, 30…): lo que multiplica al sueldo por jornada.

        Con días sueltos son los días marcados y no se pregunta: el bloque entero —con su cálculo, su
        ajuste a mano y su motivo— existe para repartir un período entre meses, y acá no hay período.
      */}
      {!porDiasSueltos && (
      <div className="md:col-span-3">
        <JornadasSolicitud
          fijadasPorTipo={jornadasFijadas !== null ? contratoElegido?.name : null}
          desde={periodo.desde}
          hasta={periodo.hasta}
          rotativos={formData.diasRotativos}
          calculadas={jornadasCalculadas}
          dias={formData.diasSemana}
          valor={formData.workdaysCount}
          onValor={(v) => setFormData((p) => ({ ...p, workdaysCount: v }))}
          ajustado={formData.workdaysOverridden}
          motivo={formData.workdaysOverrideReason}
          nota={formData.workdaysOverrideNote}
          onEditarManual={editarJornadasAMano}
          onCancelarAjuste={volverAlCalculado}
          onMotivo={(m) => setFormData((p) => ({ ...p, workdaysOverrideReason: m }))}
          onNota={(n) => setFormData((p) => ({ ...p, workdaysOverrideNote: n }))}
          errores={erroresJornadas}
          mostrarErrores={intentoEnviar}
          aviso={avisoJornadas || avisoIndeterminado(formData.startDate, indeterminado)}
        />
      </div>
      )}
    </div>
  );


  /*
    QUIÉNES PUEDEN SER REEMPLAZADOS: el equipo del proyecto elegido, buscado en el server.

    Es la misma consulta que el buscador de personas, acotada al proyecto (`projectId`). Antes se
    filtraba la lista completa en el teléfono; sin esa lista, el equipo lo arma el server, que además
    sabe quién está en el proyecto sin tener que mirar los `metadata.projects` de todo el mundo.

    La persona del alta se saca acá: nadie se reemplaza a sí mismo.
  */
  const [candidatosAReemplazar, setCandidatosAReemplazar] = useState<any[]>([]);
  const pedidoReemplazoRef = useRef(0);
  const proyectoDelAlta = formData.projectIds[0] || "";
  useEffect(() => {
    if (!isOpen || !proyectoDelAlta) {
      setCandidatosAReemplazar([]);
      return;
    }
    const id = ++pedidoReemplazoRef.current;
    const t = setTimeout(() => {
      usersAPI
        .list({ page: 1, limit: POR_PAGINA, metadataActivo: "true", picker: true, projectId: proyectoDelAlta, email: replacedSearchTerm.trim() || undefined })
        .then((r) => {
          if (id !== pedidoReemplazoRef.current) return;
          setCandidatosAReemplazar((r.users || []).filter((u: any) => !selectedUser || String(u._id) !== String(selectedUser._id)));
        })
        .catch((e) => {
          if (id !== pedidoReemplazoRef.current) return;
          console.error("Error buscando a quién reemplaza:", e);
          setCandidatosAReemplazar([]);
        });
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, proyectoDelAlta, replacedSearchTerm, selectedUser?._id]);

  /*
    PROYECTO POR DEFECTO SÓLO SI HAY UNO (pedido del 19/10/2026). Con varios se elegía el primero de la
    lista sin que nadie lo decidiera, y la solicitud salía para un proyecto que el coordinador no miró.
    Ahora, con más de uno, el campo dice «Seleccionar proyecto» y abre la ventana para elegirlo.
  */
  useEffect(() => {
    if (projects.length === 1 && formData.projectIds.length === 0) {
      setFormData((prev) => ({ ...prev, projectIds: [projects[0]._id] }));
    }
  }, [projects, formData.projectIds.length]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value, type } = e.target;
    const val = type === "checkbox" ? (e.target as HTMLInputElement).checked : value;
    setFormData((prev) => ({ ...prev, [name]: val }));
  };

  /**
   * Elegir a la persona del alta. Es el mismo cuerpo que tenía el desplegable, movido a una función
   * para que la ventana lo use sin duplicarlo.
   *
   * Trae consigo el rol y la categoría que la persona ya tiene cargados: es la razón por la que
   * conviene elegir de la lista en vez de tipear el nombre a mano.
   */
  const elegirPersona = (user: any) => {
    const userFullName = `${user.firstName || ""} ${user.lastName || ""}`.trim() || user.email;
    const meta = user.metadata || {};
    const projects = Array.isArray(meta.projects) ? meta.projects : [];

    const externalRolFrames = user.externalInfo?.rolFrames || [];

    // Collect all assigned role frame IDs and category IDs from project history
    // Los roles frame de una persona pueden estar guardados con tres nombres
    // distintos según cómo se creó el usuario. Si no se leen los tres, la
    // solicitud arranca sin rol aunque la persona lo tenga cargado
    // (`roles_frame` es el campo real del modelo, y era el que faltaba).
    const assignedRoleFrameIds = new Set<string>();
    [...(meta.roles_frame || []), ...(meta.rolesFrameIds || []), ...(meta.roleFrameId ? [meta.roleFrameId] : [])].forEach((rf: any) => {
      const rfId = typeof rf === "string" ? rf : rf?._id;
      if (rfId) assignedRoleFrameIds.add(String(rfId));
    });

    const assignedCategoriaSatIds = new Set<string>();
    if (meta.categoriaSatId) assignedCategoriaSatIds.add(meta.categoriaSatId);

    // Try to match external roles by name
    externalRolFrames.forEach((rfName: string) => {
      const match = roleFrames.find((rf) => rf.name === rfName);
      if (match) assignedRoleFrameIds.add(match._id);
    });

    projects.forEach((proj: any) => {
      const rfMatch = roleFrames.find((rf) => rf._id === proj.roleFrameId || rf.externalId === String(proj.rol_frame_id) || rf.name === proj.nombre_rol_frame);
      if (rfMatch) assignedRoleFrameIds.add(rfMatch._id);

      const catMatch = categoriasSat.find((cat) => cat._id === proj.categoriaSatId || cat.externalId === String(proj.categoria_sat_id) || cat.name === proj.nombre_categoria_sat);
      if (catMatch) assignedCategoriaSatIds.add(catMatch._id);
    });

    // Convert sets to arrays for the selectedUser state
    const roleFrameIds = Array.from(assignedRoleFrameIds);
    const categoriaSatIds = Array.from(assignedCategoriaSatIds);

    setFormData((prev) => ({
      ...prev,
      fullName: userFullName,
      // Pre-select the first one if available
      // UNO SOLO, no todos los que tenga la persona: la solicitud declara con qué rol la van a
      // contratar, y alguien con cinco oficios cargados no entra por los cinco a la vez. Los demás
      // se agregan a mano con el «+» si de verdad corresponden.
      roleFrameIds: roleFrameIds.length > 0 ? [roleFrameIds[0]] : prev.roleFrameIds,
      categoriaSatId: categoriaSatIds[0] || prev.categoriaSatId,
    }));
    setUserSearchTerm(userFullName);
    setSelectedUser({
      ...user,
      metadata: {
        ...meta,
        roleFrameIds,
        categoriaSatIds,
      },
    });
    setPersonaModalOpen(false);
  };

  // La persona y el proyecto de `inicial`, una vez por apertura y con los catálogos ya cargados (de ellos salen rol y categoría).
  const inicialAplicado = useRef<string | null>(null);
  useEffect(() => {
    if (!isOpen) inicialAplicado.current = null;
    // Cerrado, no queda ninguna persona elegida para la próxima apertura (ver arriba, 15/12/2026).
    if (!isOpen) setSelectedUser(null);
  }, [isOpen]);
  useEffect(() => {
    if (!isOpen || !inicial || editingUser || renovacion || !catalogosCargados) return;
    const clave = `${inicial.personaId}::${inicial.projectId}::${inicial.areaId || ""}::${inicial.shiftId || ""}`;
    if (inicialAplicado.current === clave) return;
    inicialAplicado.current = clave;
    const { areaId, shiftId, sedeId } = inicial;
    setFormData((prev) => ({
      ...prev,
      projectIds: [inicial.projectId],
      ...(areaId && shiftId ? { areaShiftAssignments: [{ areaId, shiftIds: [shiftId], ...(sedeId ? { sedeId } : {}) }], ...(sedeId ? { sedeId: String(sedeId) } : {}) } : {}),
    }));
    void traerPersonaPorId(inicial.personaId)
      .then((persona) => persona && elegirPersona(persona))
      .catch((e) => console.error("Error trayendo la persona del alta:", e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, inicial, editingUser, renovacion, catalogosCargados]);

  /** Los roles elegidos, resueltos a su ficha para poder mostrar el nombre. */
  const rolesElegidos = formData.roleFrameIds.map((id) => roleFrames.find((rf) => rf._id === id)).filter(Boolean) as RoleFrameItem[];


  /**
   * SE OFRECE EL CATÁLOGO ENTERO, con los de la persona arriba.
   *
   * Antes la lista se recortaba a los oficios que la persona tenía cargados, y eso dejaba sin salida
   * al caso más común: el coordinador la contrata para algo que no figura en su ficha —porque nunca lo
   * hizo acá, o porque quedó incompleta— y no había forma de decirlo. Ahora están todos, y los suyos
   * se muestran primero y marcados, que es la señal que hacía falta: no es lo mismo elegir uno de los
   * suyos que sumarle uno nuevo.
   */
  /*
    EL ROL DE LA SOLICITUD ES UNO, ELEGIDO ENTRE LAS OPCIONES (02/11/2026). Las opciones son los oficios de
    la ficha de la persona (con el recorte por áreas del proyecto, como el selector) más los que se sumen
    con el «+». Con dos o más se muestran todas y se marca una: tocar otra la reemplaza. Así la categoría
    se ofrece sólo para ese rol, y no la mezcla de todos.
  */
  const [rolesSumados, setRolesSumados] = useState<string[]>([]);
  /** Los que se sacaron de las opciones con el tacho: sólo de esta solicitud, la ficha no cambia. */
  const [rolesQuitados, setRolesQuitados] = useState<string[]>([]);
  useEffect(() => {
    setRolesSumados([]);
    setRolesQuitados([]);
  }, [isOpen, selectedUser?._id]);
  const opcionesDeRol = useMemo(() => {
    const deLaFicha = selectedUser ? rolesDelUsuario.filter((id) => !rolesAcotadosPorArea || rolesDeLasAreasDelProyecto.has(id) || formData.roleFrameIds.includes(id)) : [];
    const ids = [...new Set([...deLaFicha, ...rolesSumados, ...formData.roleFrameIds])].filter((id) => !rolesQuitados.includes(id) || formData.roleFrameIds.includes(id));
    return ids.map((id) => roleFrames.find((rf) => rf._id === id)).filter((rf): rf is RoleFrameItem => !!rf);
  }, [selectedUser, rolesDelUsuario, rolesAcotadosPorArea, rolesDeLasAreasDelProyecto, formData.roleFrameIds, rolesSumados, rolesQuitados, roleFrames]);
  const elegirRol = (id: string) => {
    setRolesQuitados((l) => l.filter((x) => x !== id));
    if (!rolesDelUsuario.includes(id)) setRolesSumados((l) => (l.includes(id) ? l : [...l, id]));
    setFormData((prev) => (prev.roleFrameIds.length === 1 && prev.roleFrameIds[0] === id ? prev : { ...prev, roleFrameIds: [id] }));
  };
  const quitarOpcionDeRol = async (rf: RoleFrameItem) => {
    const r: any = await sweetAlert.confirm("¿Quitar el rol?", `«${rf.name}» deja de ofrecerse en esta solicitud. La ficha de la persona no cambia.`, "Sí, quitar", "Cancelar");
    if (!r?.isConfirmed) return;
    const id = rf._id;
    setRolesQuitados((l) => [...l, id]);
    setRolesSumados((l) => l.filter((x) => x !== id));
    setFormData((prev) => ({ ...prev, roleFrameIds: prev.roleFrameIds.filter((x) => x !== id) }));
  };

  const rolesDisponibles = useMemo(() => {
    // Sólo los roles de las áreas del proyecto (ver `rolesAcotadosPorArea`); los ya elegidos se dejan ver para poder quitarlos.
    // Al supervisor, sólo los de sus áreas, sin excepción (ver `areasParaRoles`).
    const delProyecto = rolesAcotadosPorArea ? roleFrames.filter((rf) => rolesDeLasAreasDelProyecto.has(rf._id) || (!coordinaEnElProyecto && formData.roleFrameIds.includes(rf._id))) : roleFrames;
    const base = rolSearchTerm.trim() ? delProyecto.filter((rf) => fuzzyMatch(rf.name, rolSearchTerm)) : delProyecto;
    if (rolesDelUsuario.length === 0) return base;
    const suyos = base.filter((rf) => rolesDelUsuario.includes(rf._id));
    return [...suyos, ...base.filter((rf) => !rolesDelUsuario.includes(rf._id))];
  }, [roleFrames, rolesDelUsuario, rolSearchTerm, rolesAcotadosPorArea, rolesDeLasAreasDelProyecto, formData.roleFrameIds, coordinaEnElProyecto]);

  /** El catálogo para «Otro rol», sin los que ya están en la lista de opciones. */
  const rolesParaOtro = useMemo(() => {
    const yaEstan = new Set(opcionesDeRol.map((rf) => rf._id));
    return rolesDisponibles.filter((rf) => !yaEstan.has(rf._id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opcionesDeRol, rolSearchTerm, roleFrames, rolesAcotadosPorArea, rolesDeLasAreasDelProyecto]);

  /** Los elegidos que la persona NO tenía en su ficha: se le suman al guardar. */
  const rolesNuevosParaLaFicha = useMemo(() => (selectedUser ? formData.roleFrameIds.filter((id) => !rolesDelUsuario.includes(id)) : []), [selectedUser, formData.roleFrameIds, rolesDelUsuario]);

  /*
    LAS CATEGORÍAS QUE SE OFRECEN: el cruce rol empresa ∩ convenio ∩ convenios de la empleadora.

    Antes se filtraba SÓLO por el rol empresa, sin mirar el convenio: se podía elegir el convenio
    0634/11 y una categoría del 0131/75. La pantalla lo aceptaba y ARCA rechazaba el alta, que es la
    peor forma de un error —se descubre lejos de donde se cometió—.

    La regla es la misma que usa el escritorio, literalmente la misma función: ver
    `utils/seleccionConvenioCategoria.ts`. Con varios oficios elegidos se SUMAN sus categorías: un
    Animador 2D que además es Asistente de Cámara puede entrar por cualquiera de los dos.
  */
  /*
    La valoración del proyecto elegido.

    Una solicitud puede pedir varios proyectos, y en ese caso `proyectoElegido` es el primero: no hay
    una valoración única que aplicar. Se deja pasar sin filtrar —el alta real la hace después el
    wizard, que sí trabaja contra UN proyecto y revalida contra el server— en vez de recortar con el
    criterio del primero de la lista, que sería adivinar.
  */
  /*
    Y la del ROL: el proyecto puede tener una excepción para el rol pedido («a este rol, siempre
    Oro»). Con varios roles que rigen distinto, tampoco se filtra (`valoracionParaRoles`).
  */
  const valoracionDelProyecto =
    formData.projectIds.length === 1 && proyectoElegido
      ? valoracionParaRoles(
          proyectoElegido as any,
          roleFrames.filter((rf) => formData.roleFrameIds.includes(rf._id)).map((rf) => rf.data?.rol?.id),
          formData.contratoId,
        )
      : "";

  const { categorias: categoriasOfrecidasLista, rolNoTieneCategoriasDelConvenio, ocultasPorValoracion, rolNoTieneCategoriasDeLaValoracion } = useMemo(
    () =>
      categoriasOfrecidas({
        rolesFrame: roleFrames.filter((rf) => formData.roleFrameIds.includes(rf._id)),
        convenioElegido: convenioCct,
        codigosEmpleadora,
        categorias: categoriasSat,
        verTodasDelConvenio,
        categoriaElegidaId: categoriasSat.find((c) => c._id === formData.categoriaSatId)?.data?.id,
        valoracionProyecto: valoracionDelProyecto,
      }),
    [roleFrames, formData.roleFrameIds, convenioCct, codigosEmpleadora, categoriasSat, verTodasDelConvenio, formData.categoriaSatId, valoracionDelProyecto],
  );

  /*
    Las mismas categorías, resueltas al documento del catálogo.

    La lista de arriba trabaja con `data.id` —es el identificador que comparten el catálogo y la copia
    denormalizada de las funciones FRAME—, pero la solicitud guarda el `_id`, que es lo que el wizard
    de aprobación busca después. Traducir acá una vez evita hacerlo en cada lugar que la use.
  */
  const categoriasDisponibles = useMemo(() => {
    const porDataId = new Map(categoriasSat.map((c) => [String(c.data?.id), c]));
    return categoriasOfrecidasLista.map((c) => porDataId.get(String(c.id))).filter(Boolean) as CategoriaSatItem[];
  }, [categoriasOfrecidasLista, categoriasSat]);


  /*
    EL NIVEL DE CADA CATEGORÍA (Oro, Plata…), para verlo mientras se elige.

    La lista de arriba (`categoriasOfrecidasLista`) ya trae el `valoracionId` de la asociación
    función ↔ categoría; acá se le pone el nombre y el color. Sin esto hay que elegir una para recién
    después enterarse de si corresponde al nivel del proyecto.
  */
  const valoraciones = useValoraciones();
  // Todos los niveles de cada categoría (puede valer para más de uno); `nivelDeCategoria` da el primero.
  const nivelesDeCategoria = useMemo(() => {
    const porDataId = new Map(categoriasOfrecidasLista.map((c) => [String(c.id), valoracionesDeCategoria(c)]));
    return (cat: CategoriaSatItem) =>
      (porDataId.get(String(cat.data?.id)) || [])
        .map((id) => valoraciones.find((x) => String(x._id) === id))
        .filter(Boolean)
        .map((v: any) => ({ nombre: String(v.name), color: String(v.color || "") }));
  }, [categoriasOfrecidasLista, valoraciones]);
  const nivelDeCategoria = useMemo(() => (cat: CategoriaSatItem) => nivelesDeCategoria(cat)[0] || null, [nivelesDeCategoria]);


  /*
    LA CASCADA: cambiar el convenio limpia la categoría, pero SÓLO si no le pertenece.

    Limpiar siempre castigaba al que volvía a mirar el mismo convenio, y no limpiar nunca dejaba la
    contradicción que ARCA rechaza. Va con aviso: un campo que se vacía solo, sin decir por qué, se
    lee como un error de la pantalla.
  */
  useEffect(() => {
    if (!cascadasListas) return;
    const valido = conveniosDisponibles.some((c) => c.externalId === convenioCct);
    if (!valido) {
      const unico = conveniosDisponibles.length === 1 ? convenioPorCct.get(conveniosDisponibles[0].externalId)?._id || "" : "";
      if (formData.convenioId !== unico) setFormData((p) => ({ ...p, convenioId: unico }));
      return;
    }
    if (!formData.categoriaSatId) return;
    const cctDeLaCategoria = String(categoriasSat.find((c) => c._id === formData.categoriaSatId)?.data?.convenio || "").trim();
    if (convenioCct && cctDeLaCategoria !== convenioCct) {
      setFormData((p) => ({ ...p, categoriaSatId: "", dailyRate: "" }));
      setAvisoCascada("Se limpió la categoría: no pertenece al convenio elegido.");
    }
  }, [cascadasListas, conveniosDisponibles, convenioCct, convenioPorCct, formData.convenioId, formData.categoriaSatId, categoriasSat]);

  /*
    EL CONVENIO SE PRECARGA DESDE EL ROL EMPRESA DE LA PERSONA.

    El oficio ya está cargado en la plataforma y sus categorías declaran a qué CCT pertenecen: si
    todas apuntan al mismo —y ese está entre los de la empleadora— no hay nada que preguntar. Elegirlo
    a mano sería pedir un dato que el sistema ya tiene.

    Sólo cuando NO hay convenio elegido: no pisa lo que alguien eligió, ni lo que traiga una solicitud
    que se está editando. Y sólo si el rol apunta a UNO: con dos, la decisión es real y se pregunta.
  */
  useEffect(() => {
    if (formData.convenioId || formData.roleFrameIds.length === 0) return;

    const cctDelRol = new Set<string>();
    for (const rf of roleFrames.filter((r) => formData.roleFrameIds.includes(r._id))) {
      for (const c of (rf.data?.categoriasSat || []) as any[]) {
        const cct = String(categoriasSat.find((x) => String(x.data?.id) === String(c?.id))?.data?.convenio || "").trim();
        if (cct && (!codigosEmpleadora || codigosEmpleadora.includes(cct))) cctDelRol.add(cct);
      }
    }
    if (cctDelRol.size !== 1) return;

    const unico = [...cctDelRol][0];
    const id = convenioPorCct.get(unico)?._id;
    if (id) setFormData((p) => ({ ...p, convenioId: id }));
  }, [formData.convenioId, formData.roleFrameIds, roleFrames, categoriasSat, codigosEmpleadora, convenioPorCct]);

  /* Cambiar de convenio vuelve a esconder las que el rol no habilita: el escape es por convenio. */
  useEffect(() => {
    setVerTodasDelConvenio(false);
  }, [convenioCct]);

  /*
    Si la categoría elegida dejó de estar ofrecida —porque cambió el rol o el convenio— se limpia.

    Antes se limpiaba SIEMPRE al tocar el rol, y con varios roles eso era peor: agregar un segundo
    oficio borraba una categoría que seguía siendo válida. Ahora sólo se borra la que de verdad ya no
    corresponde, que es la que seguía viajando en el submit aunque el desplegable no la listara.
  */
  useEffect(() => {
    if (!cascadasListas || !formData.categoriaSatId) return;
    if (categoriasDisponibles.some((c) => c._id === formData.categoriaSatId)) return;
    setFormData((prev) => ({ ...prev, categoriaSatId: "", dailyRate: "" }));
    setAvisoCascada("Se limpió la categoría: ya no la habilita el rol empresa elegido.");
  }, [cascadasListas, categoriasDisponibles, formData.categoriaSatId]);

  /*
    LA CATEGORÍA VIENE ELEGIDA SEGÚN LA VALORACIÓN DEL PROYECTO, como en el escritorio y en las
    plantillas: un proyecto Plata trae elegida la Plata de la función (o la más cercana, o la única que
    haya). Quien carga la cambia sólo si hace falta, en vez de buscar entre todas algo que el dato ya
    decide. La regla es `categoriaPorDefecto` (con tests); acá sólo se decide CUÁNDO: nunca pisa una
    elegida, ni corre con «Ver todas las de este convenio» abierto —ahí está eligiendo una persona—.
  */
  /*
    La que puso este efecto, y con qué valoración: si después cambia la que rige (se eligió el tipo de
    contrato y aparece la excepción del rol, «Director de Programas + Jornada → Oro»), se vuelve a
    elegir. La que eligió una persona no se toca.
  */
  const categoriaAutomatica = useRef<{ id: string; valoracion: string } | null>(null);
  // Cada apertura empieza de cero: la categoría de una solicitud que se edita no la puso el efecto.
  useEffect(() => {
    if (isOpen) categoriaAutomatica.current = null;
  }, [isOpen]);
  useEffect(() => {
    // Con un tipo de Servicios no hay categoría (el efecto de abajo la suelta): proponer una armaba un
    // rebote —se elegía, se soltaba, se volvía a elegir— y cada vuelta reponía el importe de la escala.
    if (esServicios || verTodasDelConvenio || !convenioCct) return;
    const auto = categoriaAutomatica.current;
    const esLaAutomatica = !!auto && auto.id === formData.categoriaSatId;
    if (formData.categoriaSatId && !(esLaAutomatica && auto!.valoracion !== String(valoracionDelProyecto || ""))) return;
    const niveles = valoraciones.map((v) => ({ _id: String(v._id), orden: Number((v as any).orden) }));
    const elegida = categoriaPorDefecto({ categorias: categoriasOfrecidasLista, valoracionProyecto: valoracionDelProyecto, niveles });
    const doc = elegida ? categoriasSat.find((c) => String(c.data?.id) === elegida.id) : undefined;
    if (!doc) return;
    categoriaAutomatica.current = { id: doc._id, valoracion: String(valoracionDelProyecto || "") };
    if (doc._id !== formData.categoriaSatId) setFormData((prev) => ({ ...prev, categoriaSatId: doc._id }));
    setAvisoCascada("");
  }, [formData.categoriaSatId, verTodasDelConvenio, convenioCct, categoriasOfrecidasLista, valoracionDelProyecto, valoraciones, categoriasSat, esServicios]);

  /*
    EL IMPORTE POR JORNADA LO PROPONE LA CATEGORÍA.

    Es `neto / 30` de la escala del convenio, el mismo número que el escritorio calcula como
    `sueldo_diario_neto`. Se PROPONE: lo pactado puede ser otro y el campo queda editable. Pero que
    haya que sacarlo a mano de una escala que la plataforma ya tiene cargada es trabajo inventado.

    Sólo pisa el campo cuando cambia la categoría, no en cada render: si no, sería imposible escribir
    un importe distinto.
  */
  const propuestaAnterior = useRef(`${formData.categoriaSatId}::${formData.contratoId}`);
  /*
    EL ÚLTIMO IMPORTE QUE PROPUSO LA APP (28/10/2026). Mientras el campo siga diciendo eso —nadie lo
    escribió encima—, la propuesta se recalcula cuando cambia la escala de la categoría o el tipo de
    contrato, aunque la clave sea la misma.

    Sin esto la propuesta se hacía UNA vez por clave: si la categoría se elegía antes que el tipo de
    contrato (o el tipo todavía no había cargado), quedaba la escala ÷ 30 × 1 en vez de ÷ 22 × 1,5, y
    si después la categoría cambiaba sin cambiar la clave, el importe seguía siendo el de la anterior.
    Así salió una «Jornada» G7 con 44.667,34 (el bruto del G6 ÷ 30) en vez de 84.532,22.
  */
  const ultimaPropuesta = useRef("");
  useEffect(() => {
    /*
      Se vuelve a proponer cuando cambia la categoría O el tipo de contrato: el multiplicador sale del
      contrato, así que elegir primero la categoría y después el contrato tiene que actualizar el
      número. Sin el contrato en la clave, quedaba la escala sin multiplicar.
    */
    /*
      Sin categoría no hay nada que proponer, y NO se registra como cambio: si la misma categoría se
      vacía y vuelve (una cascada que la limpia y la elige de nuevo), no es otra categoría, y reponer la
      escala pisaba el importe que se acababa de escribir.
    */
    if (!formData.categoriaSatId) return;
    // Un tipo «importes en 0» (cambio de franco) no se paga: no hay importe que proponer.
    if ((contratoElegido as any)?.data?.importesEnCero) return;
    // Sin la categoría o el tipo de contrato cargados todavía no hay con qué proponer: se espera, sin registrar la clave.
    const categoria = categoriasSat.find((c) => c._id === formData.categoriaSatId);
    if (!categoria || (formData.contratoId && !contratoElegido)) return;
    const propuesto = importePorJornadaDeCategoria(categoria, multiplicadorDiario, jornadasDelTipo);
    if (!(propuesto > 0)) return;
    const clave = `${formData.categoriaSatId}::${formData.contratoId}`;
    const cambioLaClave = propuestaAnterior.current !== clave;
    // Con la misma clave sólo se repone si el campo sigue con lo que propuso la app (o vacío): lo escrito a mano no se pisa.
    const sigueLaPropuesta = formData.dailyRate === "" || formData.dailyRate === ultimaPropuesta.current;
    if (!cambioLaClave && !sigueLaPropuesta) return;
    propuestaAnterior.current = clave;
    ultimaPropuesta.current = String(propuesto);
    if (formData.dailyRate !== String(propuesto)) setFormData((p) => ({ ...p, dailyRate: String(propuesto) }));
  }, [formData.categoriaSatId, formData.contratoId, formData.dailyRate, categoriasSat, multiplicadorDiario, jornadasDelTipo, contratoElegido]);

  /*
    AL ELEGIR UN TIPO DE SERVICIOS SE SUELTA LA CATEGORÍA, y el importe se queda… EN NETO.

    La categoría escondida seguiría viajando si no se limpia. El importe, en cambio, es lo que se va a
    pagar y ahora se carga a mano: borrarlo sería hacerle perder a alguien lo que acaba de escribir.
    El convenio no se toca acá —lo reponen solos los efectos de arriba— y simplemente no se manda.

    Con categoría, el importe por jornada es BRUTO (sale de la escala). Un Pedido de servicios no lleva
    descuentos de ley: lo que se paga es el neto. Se pasa a neto con la proporción neto/bruto de la
    escala de esa categoría (pedido del 09/10/2026: en servicios, sólo los netos).
  */
  useEffect(() => {
    if (!cascadasListas || !esServicios || !formData.categoriaSatId) return;
    const proporcion = proporcionNetoDeCategoria(categoriasSat.find((c) => c._id === formData.categoriaSatId));
    setFormData((p) => {
      const bruto = Number(p.dailyRate);
      const dailyRate = proporcion && bruto > 0 ? String(Math.round(bruto * proporcion * 100) / 100) : p.dailyRate;
      return { ...p, categoriaSatId: "", dailyRate };
    });
    setAvisoCascada("");
  }, [cascadasListas, esServicios, formData.categoriaSatId, categoriasSat]);

  /** El motivo elegido, para mostrar su nombre sin repetir el `find` en cada lugar donde se usa. */

  /*
    CÓMO SE LLAMA LA PERSONA REEMPLAZADA.

    Sale de la lista de candidatos cuando se la acaba de elegir. Al ABRIR una solicitud ya guardada
    puede no estar ahí —el id viene de `metadata`, y los candidatos son los del proyecto y la
    búsqueda actual—, así que en ese caso se la pide por su id.
  */
  const [nombreReemplazadoPedido, setNombreReemplazadoPedido] = useState<{ id: string; nombre: string } | null>(null);
  const nombreDe = (u: any) => (u ? `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email || "" : "");
  const enCandidatos = formData.replacedUserId ? candidatosAReemplazar.find((c) => String(c._id) === String(formData.replacedUserId)) : null;
  const nombreReemplazado = enCandidatos ? nombreDe(enCandidatos) : nombreReemplazadoPedido?.id === String(formData.replacedUserId) ? nombreReemplazadoPedido.nombre : "";
  useEffect(() => {
    const id = formData.replacedUserId;
    if (!isOpen || !id || enCandidatos || nombreReemplazadoPedido?.id === String(id)) return;
    let vigente = true;
    void traerPersonaPorId(String(id))
      .then((u) => { if (vigente && u) setNombreReemplazadoPedido({ id: String(id), nombre: nombreDe(u) }); })
      .catch((e) => console.error("Error trayendo a la persona reemplazada:", e));
    return () => { vigente = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, formData.replacedUserId, enCandidatos]);

  /*
    ═══ LAS JORNADAS: CALCULADAS, O A MANO CON MOTIVO ═══  (la regla completa, en `utils/jornadas.ts`)

    Con días fijos salen del calendario —cuántas veces caen los días marcados entre las dos fechas— y
    se recalculan solas ante cualquier cambio de fechas, días o del switch. Con rotativos no hay patrón
    del cual deducirlas: se cargan a mano y ahí no existe «calculado» ni ajuste.
  */
  // Tiempo indeterminado: sin fecha de baja se cuenta sobre el mes del alta (ver `periodoDeCalculo`).
  const indeterminado = !!contratoElegido?.data?.esTiempoIndeterminado;
  /** Ya hay período: días marcados, o desde y hasta (sin hasta en tiempo indeterminado). Abre el resto del formulario. */
  // Servicios por día: con el rango alcanza (la lista puede quedar vacía al destildar días y hay que poder volver a tildarlos).
  const hayFechasCargadas = porDiasSueltos && !rangoConDias ? formData.fechasTrabajadas.length > 0 : !!formData.startDate && (indeterminado || !!formData.dueDate);
  const periodo = useMemo(() => periodoDeCalculo(formData.startDate, formData.dueDate, indeterminado), [formData.startDate, formData.dueDate, indeterminado]);

  /*
    ¿SE SUPERPONE CON LO QUE LA PERSONA YA TIENE? Contratos en cualquier proyecto (también este) y otras
    solicitudes pendientes suyas. Se pregunta al server mientras se carga —con una pausa, para no pedir
    en cada tecla— y se muestra arriba de Comentarios; al enviar, si alguno es de HORARIO, se pide
    confirmación. Regla en `server/src/utils/superposicionContratos.ts`. Son avisos: no frenan el alta.
  */
  const [avisosSuperposicion, setAvisosSuperposicion] = useState<AvisoSuperposicion[]>([]);
  const claveSuperposicion = JSON.stringify([
    selectedUser?._id,
    formData.startDate,
    indeterminado && !porDiasSueltos ? "" : formData.dueDate,
    formData.fechasTrabajadas,
    formData.diasSemana,
    formData.diasRotativos,
    formData.inTime,
    formData.outTime,
    formData.areaShiftAssignments,
  ]);
  useEffect(() => {
    const personaId = selectedUser?._id;
    const hayFechas = porDiasSueltos ? formData.fechasTrabajadas.length > 0 : !!formData.startDate;
    if (!isOpen || !personaId || !hayFechas) {
      setAvisosSuperposicion([]);
      return;
    }
    let vigente = true;
    const t = setTimeout(() => {
      usersAPI
        .superposiciones(
          personaId,
          {
            desde: porDiasSueltos ? [...formData.fechasTrabajadas].sort()[0] : formData.startDate,
            hasta: porDiasSueltos ? [...formData.fechasTrabajadas].sort().slice(-1)[0] : indeterminado ? "" : formData.dueDate,
            fechas: porDiasSueltos ? formData.fechasTrabajadas : undefined,
            dias: formData.diasSemana,
            rotativos: formData.diasRotativos,
            inTime: formData.inTime,
            outTime: formData.outTime,
            shiftIds: formData.areaShiftAssignments.flatMap((a) => a.shiftIds),
          },
          editingUser?._id,
        )
        .then((r) => vigente && setAvisosSuperposicion(r))
        // Sin respuesta no hay aviso: el alta sigue su curso y el server vuelve a revisar al guardar.
        .catch(() => vigente && setAvisosSuperposicion([]));
    }, 500);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, claveSuperposicion, porDiasSueltos, editingUser?._id]);

  /*
    CON UN CONTRATO EN ESAS FECHAS, SÓLO SERVICIOS (05/11/2026): la ventana no ofrece los de ARCA y, si ya
    hay uno elegido, no se manda. Sin «Hasta» cargado se mira el día de inicio; sin fin, sólo si el tipo lo es.
  */
  const diasMarcados = porDiasSueltos && formData.fechasTrabajadas.length > 0 ? [...formData.fechasTrabajadas].sort() : undefined;
  /*
    SIN FECHAS TODAVÍA, DE HOY EN ADELANTE (21/11/2026). El tipo de contrato se elige antes que los días,
    así que se mira desde hoy sin fin: un alta SIN baja (un indeterminado) recorta ya a Servicios; una que
    termina (una jornada, un plazo fijo que vence mañana) sólo avisa, y al cargar las fechas se vuelve a
    mirar con ellas (ver `reglaDelAlta`). Con la empresa del contrato: una jornada con OTRA empresa no frena.
  */
  /*
    LA ESCALERA DE CONTRATACIÓN (29/11/2026). En una RENOVACIÓN la sugerencia ya viene del server con el formulario
    precargado (tipo y fecha de fin): sólo se muestra por qué. En un ALTA se pide con la persona, la empresa, el tipo
    y el inicio elegidos, y se ofrece «Usar sugerencia»: nunca se aplica sola. `null` = apagada o el tipo no entra.
  */
  const sugerenciaDeLaRenovacion: SugerenciaConContexto | null = !editingUser ? renovacion?.plantilla?.sugerencia ?? null : null;
  const [sugerenciaDelAlta, setSugerenciaDelAlta] = useState<SugerenciaConContexto | null>(null);
  const personaDelAlta = String(selectedUser?._id || (editingUser?.metadata as any)?.solicitudUserId || "");
  useEffect(() => {
    // Sin tipo también (03/12/2026): el server calcula con el último tipo de la escalera de la persona y dice cuál poner.
    if (!isOpen || sugerenciaDeLaRenovacion || !personaDelAlta || !formData.empresaContratoId) {
      setSugerenciaDelAlta(null);
      return;
    }
    // Sin fecha de inicio todavía, desde hoy (03/12/2026): el tipo se elige antes que las fechas y la sugerencia tiene que estar ahí.
    const inicioSugerencia = /^\d{4}-\d{2}-\d{2}$/.test(formData.startDate || "") ? formData.startDate : hoyISO();
    let vigente = true;
    // Un respiro: el inicio se cambia tocando el calendario y no hace falta un pedido por cada toque.
    const t = setTimeout(() => {
      escaleraContratacionAPI
        .sugerencia({ userId: personaDelAlta, empresaId: formData.empresaContratoId, contratoId: formData.contratoId || undefined, inicio: inicioSugerencia, projectId: formData.projectIds[0] || undefined })
        .then((s) => vigente && setSugerenciaDelAlta(s))
        .catch(() => vigente && setSugerenciaDelAlta(null));
    }, 400);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [isOpen, sugerenciaDeLaRenovacion, personaDelAlta, formData.contratoId, formData.empresaContratoId, formData.startDate, formData.projectIds]);
  // En el alta la baja sugerida se precarga sola (29/11/2026): vacía o puesta por la escalera; escrita a mano, no se toca.
  const precargaDelAlta = usePrecargaEscalera({
    activa: isOpen && !sugerenciaDeLaRenovacion && !porDiasSueltos && /^\d{4}-\d{2}-\d{2}$/.test(formData.startDate || ""),
    sugerencia: sugerenciaDelAlta,
    baja: formData.dueDate,
    ponerBaja: (f) => setFormData((p) => ({ ...p, dueDate: f })),
  });
  // El tipo «a prueba» de la escalera: no lleva baja, se avisa cuándo termina la prueba.
  const configEscalera = useConfigEscalera();

  /** Elegir el tipo de contrato: lo mismo desde la ventana que desde la escalera. */
  const elegirTipoContrato = (id: string) =>
    setFormData((prev) => {
      // Los días por semana del tipo («6x6» → 6), precargados y no sólo como tope. Con días sueltos de ARCA no aplica; Servicios por día (ver `rangoConDias`) sí, y rearma la lista si ya hay rango.
      const tipo = contratos.find((c) => c._id === id);
      const rango = tipo?.data?.modoFechas === "dias" && tramitePorContrato.get(id) === "constancia_cuit";
      const semana = tipo?.data?.modoFechas === "dias" && !rango ? null : semanaDelTipoDeContrato(tipo?.data?.diasPorSemana, prev.diasSemana, rango ? false : prev.diasRotativos);
      const dias = semana ? semana.dias : prev.diasSemana;
      return {
        ...prev,
        contratoId: id,
        ...(semana ? { diasPorSemana: String(semana.diasPorSemana), diasSemana: semana.dias } : {}),
        ...(rango && prev.startDate && prev.dueDate && dias.length ? { diasRotativos: false, ...fechasDeRango(prev.startDate, prev.dueDate, dias) } : {}),
      };
    });
  /*
    EL TIPO QUE SUGIERE LA ESCALERA, PUESTO SOLO (03/12/2026, pedido del usuario: «me tendría que poner el contrato
    que sugiere y por qué»). Si la escalera dice otro tipo (corresponde tiempo indeterminado), se elige ése y la caja
    explica por qué. Una vez que alguien elige el tipo a mano, no se vuelve a tocar. La sugerencia que lo puso queda
    guardada: con el tipo nuevo la escalera puede no decir nada (un indeterminado no entra en ella) y la caja se iría.
  */
  const tipoElegidoAMano = useRef(false);
  const [sugerenciaAplicada, setSugerenciaAplicada] = useState<SugerenciaConContexto | null>(null);
  useEffect(() => {
    if (!isOpen) {
      tipoElegidoAMano.current = false;
      setSugerenciaAplicada(null);
    }
  }, [isOpen]);
  useEffect(() => {
    tipoElegidoAMano.current = false;
    setSugerenciaAplicada(null);
  }, [personaDelAlta]);
  useEffect(() => {
    const s = sugerenciaDelAlta;
    if (!s || s.resultado === "sin_datos" || !s.tipoId || s.tipoId === formData.contratoId || tipoElegidoAMano.current || editingUser) return;
    if (!contratosElegibles.some((c) => c._id === s.tipoId)) return;
    setSugerenciaAplicada(s);
    elegirTipoContrato(s.tipoId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sugerenciaDelAlta]);
  const sugerenciaParaMostrar = sugerenciaDelAlta && sugerenciaDelAlta.resultado !== "sin_datos" ? sugerenciaDelAlta : sugerenciaAplicada && sugerenciaAplicada.tipoId === formData.contratoId ? sugerenciaAplicada : sugerenciaDelAlta;
  /*
    LAS FECHAS SUGERIDAS, PUESTAS POR DEFECTO (06/12/2026, pedido del usuario: «sugiere, pero debería poner las fechas
    sugeridas por defecto y decirle al usuario que en todo caso las cambie»). En un alta con las fechas vacías, si la
    escalera sugiere un plazo fijo (calculado desde hoy), el «desde» va a hoy y el «hasta» lo completa la precarga de
    siempre con el fin sugerido. Una sola vez por persona: si después se borran o se cambian, no se vuelven a poner.
  */
  const fechasPuestas = useRef<string | null>(null);
  useEffect(() => {
    if (!isOpen) fechasPuestas.current = null;
  }, [isOpen]);
  useEffect(() => {
    const s = sugerenciaDelAlta;
    if (!s || s.resultado !== "plazo_fijo" || !s.fin || editingUser || sugerenciaDeLaRenovacion || porDiasSueltos) return;
    if (formData.startDate || formData.dueDate || fechasPuestas.current === personaDelAlta) return;
    fechasPuestas.current = personaDelAlta;
    setFormData((prev) => (prev.startDate ? prev : { ...prev, startDate: hoyISO() }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sugerenciaDelAlta]);
  const fechasDeLaEscalera = !!fechasPuestas.current && fechasPuestas.current === personaDelAlta && formData.startDate === hoyISO() && precargaDelAlta.estado === "precargada";

  const hayFechasParaContrato = !!(diasMarcados?.length || formData.startDate);
  const altaEnFechas = useAltaEnFechas({
    activo: isOpen,
    userId: selectedUser?._id,
    desde: diasMarcados?.[0] || formData.startDate || fechaDeHoy(),
    hasta: diasMarcados ? diasMarcados[diasMarcados.length - 1] : !hayFechasParaContrato ? "" : indeterminado ? "" : formData.dueDate || formData.startDate,
    fechas: diasMarcados,
    empresaId: formData.empresaContratoId || null,
  });
  const reglaAlta = reglaDelAlta(altaEnFechas, !hayFechasParaContrato);
  // El tipo que «se suma a un contrato vigente» necesita justamente el contrato de ARCA: no lo saca «sólo Servicios».
  const contratosElegibles = reglaAlta.soloServicios ? contratos.filter((c) => tramitePorContrato.get(c._id) === "constancia_cuit" || c.data?.seSumaAVigente) : contratos;
  const tipoSeSumaAVigente = !!contratos.find((c) => c._id === formData.contratoId)?.data?.seSumaAVigente;
  const contratoArcaNoPermitido = !!reglaAlta.soloServicios && !tipoSeSumaAVigente && formData.tipoImpositivo === "alta_temprana_afip";

  /*
    Cambiar a tiempo indeterminado BORRA la fecha de baja que hubiera quedado cargada.

    Esconder el campo sin limpiarlo dejaría la fecha vieja viajando en la solicitud: no se ve, no se
    puede corregir, y llega al alta como si alguien la hubiera puesto a propósito.
  */
  useEffect(() => {
    // `porDiasSueltos` queda afuera: ahí las fechas las fija el calendario, y limpiarlas sería pelearle.
    if (indeterminado && !porDiasSueltos && formData.dueDate) setFormData((p) => ({ ...p, dueDate: "" }));
  }, [indeterminado, porDiasSueltos, formData.dueDate]);
  // Con días sueltos son los días marcados (antes se contaban los días de la semana del período, y
  // «martes 1 y martes 15» salía con 3): regla compartida con el alta masiva, en `jornadas.ts`.
  const jornadasCalculadas = useMemo(
    () => jornadasCalculadasDelPedido({ porDiasSueltos, fechas: formData.fechasTrabajadas, rotativos: formData.diasRotativos, desde: periodo.desde, hasta: periodo.hasta, dias: formData.diasSemana, jornadasDelTipo: contratoElegido?.data?.cantidadJornadas }),
    [porDiasSueltos, formData.fechasTrabajadas, formData.diasRotativos, periodo, formData.diasSemana, contratoElegido?.data?.cantidadJornadas],
  );

  /*
    Corre SÓLO cuando cambia el calculado (fechas, días o switch), no mientras se escribe: así un valor
    manual no se pisa tecla a tecla. Sin ajuste, el campo es el calculado. Con ajuste, se respeta lo
    cargado; pero si el cambio de fechas o días hace que vuelvan a coincidir, ya no hay nada que
    justificar y se sale solo del ajuste, limpiando motivo y aclaración.
  */
  // «Cantidad de jornadas» del tipo de contrato (un plazo fijo, 30): manda sobre el calendario. Ya viene
  // en `jornadasCalculadas`, así que el ajuste a mano funciona igual que con el calendario; sólo con días
  // rotativos (sin ajuste posible) se impone tal cual.
  const jornadasFijadas = jornadasFijadasPorElTipo(contratoElegido?.data?.cantidadJornadas, porDiasSueltos, periodo.desde, periodo.hasta, formData.diasRotativos ? [] : formData.diasSemana);
  useEffect(() => {
    if (jornadasFijadas !== null && formData.diasRotativos) {
      setFormData((p) => (p.workdaysCount === String(jornadasFijadas) && !p.workdaysOverridden ? p : { ...p, workdaysCount: String(jornadasFijadas), workdaysOverridden: false, workdaysOverrideReason: "", workdaysOverrideNote: "" }));
      return;
    }
    if (formData.diasRotativos) return;
    setFormData((p) => {
      if (p.workdaysOverridden) {
        const coinciden = jornadasCalculadas !== null && p.workdaysCount !== "" && Number(p.workdaysCount) === jornadasCalculadas;
        return coinciden ? { ...p, workdaysOverridden: false, workdaysOverrideReason: "", workdaysOverrideNote: "" } : p;
      }
      const valor = jornadasCalculadas === null ? "" : String(jornadasCalculadas);
      return p.workdaysCount === valor ? p : { ...p, workdaysCount: valor };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jornadasCalculadas, formData.diasRotativos, jornadasFijadas]);

  const editarJornadasAMano = () => {
    setFormData((p) => ({ ...p, workdaysOverridden: true }));
    setAvisoJornadas("");
  };

  /** Cancelar el ajuste vuelve al calculado: lo manual, el motivo y la aclaración se descartan. */
  const volverAlCalculado = () =>
    setFormData((p) => ({ ...p, workdaysOverridden: false, workdaysOverrideReason: "", workdaysOverrideNote: "", workdaysCount: jornadasCalculadas === null ? "" : String(jornadasCalculadas) }));

  /*
    Encender «Días rotativos» con un ajuste en curso lo descarta: con rotativos no hay calculado contra
    el cual justificar nada. Se avisa, porque se pierde algo que la persona escribió. Los días marcados
    NO se borran: se ignoran mientras el switch esté encendido y vuelven a contar si se apaga.
  */
  const cambiarRotativos = (v: boolean) => {
    const descartaAjuste = v && formData.workdaysOverridden;
    setFormData((p) => ({ ...p, diasRotativos: v, ...(descartaAjuste ? { workdaysOverridden: false, workdaysOverrideReason: "", workdaysOverrideNote: "" } : {}) }));
    setAvisoJornadas(descartaAjuste ? "Se descartó el ajuste manual de jornadas y su motivo: con días rotativos las jornadas se cargan a mano." : "");
  };

  const datosJornadas = {
    desde: periodo.desde,
    hasta: periodo.hasta,
    diasPorSemana: formData.diasPorSemana,
    dias: formData.diasSemana,
    rotativos: formData.diasRotativos,
    jornadas: formData.workdaysCount,
    calculadas: jornadasCalculadas,
    ajustado: formData.workdaysOverridden,
    motivo: formData.workdaysOverrideReason,
    nota: formData.workdaysOverrideNote,
  };
  const erroresJornadas = erroresDeJornadas(datosJornadas);

  /*
    CON QUÉ SE CALCULAN LOS IMPORTES. Las cuentas y el ancla viven en `ImportesDelContrato`, que es el
    mismo componente que usa el alta del panel: así las dos pantallas dan el mismo número.
  */
  const diasSemanaNum = formData.diasRotativos ? Number(formData.diasPorSemana) || 0 : formData.diasSemana.length;
  // Las jornadas que se pagan: las ajustadas a mano si se ajustaron (o con días rotativos); si no, las del calendario.
  const jornadasDelContrato = (formData.workdaysOverridden || formData.diasRotativos ? Number(formData.workdaysCount) : jornadasCalculadas) || 0;
  // Cuánto dura el contrato en meses: siempre desde las fechas reales, aunque las jornadas se hayan ajustado.
  const mesesEq = useMemo(() => mesesEquivalentes(periodo.desde, periodo.hasta, formData.diasSemana, porDiasSueltos ? formData.fechasTrabajadas : undefined), [periodo, formData.diasSemana, porDiasSueltos, formData.fechasTrabajadas]);
  /*
    SIN CATEGORÍA, LOS IMPORTES ESTÁN BLOQUEADOS.

    El importe sale de la escala de la categoría: cargarlo antes es escribir un número que la
    categoría va a pisar apenas se elija (y que, si no, viaja sin encuadre). Todos, incluido el total,
    porque editar cualquiera cambia la jornada. Un servicio no tiene categoría: ahí van libres.
  */
  /*
    IMPORTES EN 0 (27/10/2026): el tipo es un cambio de franco (el día trabajado reemplaza a uno de franco
    y no se paga). El importe queda en 0 y bloqueado; el server también guarda el contrato en cero.
  */
  const importesEnCero = !!(contratoElegido as any)?.data?.importesEnCero;
  useEffect(() => {
    if (importesEnCero && formData.dailyRate !== "0") setFormData((p) => ({ ...p, dailyRate: "0" }));
  }, [importesEnCero, formData.dailyRate]);
  const importesBloqueados = importesEnCero || (!esServicios && !formData.categoriaSatId);
  const textoImportesBloqueados = importesEnCero ? "En 0: este tipo de contrato es un cambio de franco (el día no se paga)." : "Se habilita al elegir la categoría.";

  /** Qué días cubre el contrato, dicho para el aviso del motivo de reemplazo. */
  const alcanceDelContrato = (() => {
    const n = jornadasDelContrato;
    const jornadasTexto = n > 0 ? `${n} ${n === 1 ? "jornada" : "jornadas"}` : "";
    if (porDiasSueltos) return formData.fechasTrabajadas.length ? `${jornadasTexto}: ${[...formData.fechasTrabajadas].sort().map((f) => new Date(`${f}T00:00:00`).toLocaleDateString("es-AR")).join(", ")}` : "";
    if (!formData.startDate) return "";
    const desde = new Date(`${formData.startDate}T00:00:00`).toLocaleDateString("es-AR");
    if (indeterminado) return `desde el ${desde}, sin fecha de baja`;
    if (!formData.dueDate) return "";
    return `del ${desde} al ${new Date(`${formData.dueDate}T00:00:00`).toLocaleDateString("es-AR")}${jornadasTexto ? ` (${jornadasTexto})` : ""}`;
  })();

  /** Lo que explica el importe total, debajo del campo (ver `resumenTotal` en `ImportesDelContrato`). */
  const fechaAR = (f: string) => (f ? new Date(`${f}T00:00:00`).toLocaleDateString("es-AR") : "");
  const resumenDelTotal = {
    tipoContrato: [contratoElegido?.name, estadoImpositivoPorTipo(impositivos, formData.tipoImpositivo as TipoImpositivo)?.name].filter(Boolean).join(" · "),
    periodo: porDiasSueltos
      ? [...formData.fechasTrabajadas].sort().map(fechaAR).join(", ")
      : formData.startDate
        ? indeterminado
          ? `Desde el ${fechaAR(formData.startDate)} (tiempo indeterminado)`
          : `Del ${fechaAR(formData.startDate)} al ${fechaAR(formData.dueDate)}`
        : "",
    areaTurno: areaTurnoElegido ? `${areaTurnoElegido.areaNombre}${areaTurnoElegido.sedeId ? ` · ${nombreDeSede(areaTurnoElegido.sedeId)}` : ""} · ${areaTurnoElegido.turnoNombre}${areaTurnoElegido.horario ? ` (${areaTurnoElegido.horario})` : ""}` : "",
    dias: porDiasSueltos
      ? `${formData.fechasTrabajadas.length} ${formData.fechasTrabajadas.length === 1 ? "día marcado" : "días marcados"}`
      : formData.diasRotativos
        ? "Rotativos"
        : [textoDeDias(formData.diasSemana), formData.diasPorSemana ? `${formData.diasPorSemana} por semana` : ""].filter(Boolean).join(" · "),
  };


  /*
    «GUARDAR COMO PLANTILLA DE EQUIPO»: arma una plantilla con esta persona y estos valores (proyecto,
    empresa, convenio, tipo de contrato, área y turno, horario, días y comentario), para después sumarle
    más gente en la pestaña Plantillas. No envía la solicitud: es otra cosa. Las fechas y los importes no
    se guardan (se eligen al contratar); el importe sólo si se pisó a mano la escala, y queda «fijado».
  */
  const puedeGuardarPlantilla = !editingUser && !renovacion && !!selectedUser && formData.projectIds.length === 1 && (yo?.permissions || []).includes(MOBILE_HIRING_TEMPLATES) && !permisoInactivo(MOBILE_HIRING_TEMPLATES);
  const [guardandoPlantilla, setGuardandoPlantilla] = useState(false);
  const guardarComoPlantilla = async () => {
    if (!selectedUser) return;
    const r = await Swal.fire({
      title: "Guardar como plantilla",
      input: "text",
      inputLabel: "Nombre del equipo",
      inputPlaceholder: "Ej. Equipo cámara noche",
      showCancelButton: true,
      confirmButtonText: "Guardar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#3b82f6",
      customClass: { popup: "mobile-swal-popup", title: "mobile-swal-title" },
      inputValidator: (v) => (!String(v || "").trim() ? "Poné un nombre" : undefined),
    });
    if (!r.isConfirmed) return;
    setGuardandoPlantilla(true);
    try {
      /*
        La plantilla nace con UN puesto —el de este pedido: rol, área y turno, horario, días, categoría—
        y la persona asignada en «Equipo 1». El tipo de contrato también va en el puesto (es de cada
        persona contratada); la empresa y el convenio, en la plantilla.
      */
      const asignacion = formData.areaShiftAssignments.find((a) => a.areaId && a.shiftIds.length);
      await plantillasEquipoAPI.crear({
        projectId: formData.projectIds[0],
        nombre: String(r.value).trim(),
        empresaContratoId: formData.empresaContratoId || null,
        convenioId: esServicios ? null : formData.convenioId || null,
        comentarios: formData.comentarios.trim(),
        puestos: [
          {
            userId: selectedUser._id,
            rolesFrame: formData.roleFrameIds,
            contratoId: formData.contratoId || null,
            nombreContrato: contratoElegido?.name || null,
            tipoImpositivo: formData.tipoImpositivo || null,
            areaId: asignacion?.areaId || null,
            shiftId: asignacion?.shiftIds[0] || null,
            inTime: formData.inTime || null,
            outTime: formData.outTime || null,
            diasSemana: porDiasSueltos ? [] : formData.diasSemana,
            diasPorSemana: porDiasSueltos ? null : Number(formData.diasPorSemana) || null,
            diasRotativos: porDiasSueltos ? false : formData.diasRotativos,
            categoriaSatId: esServicios ? null : formData.categoriaSatId || null,
            // Sólo si se pisó la escala (o es un servicio, que no tiene escala): si no, que la tome al contratar.
            dailyRateManual: esServicios || diferenciaContraEscala ? Number(formData.dailyRate) || null : null,
          },
        ],
      });
      sweetAlert.success("Plantilla guardada", "Sumale más puestos y armá sus equipos desde Contratación → Plantillas.");
    } catch (e: any) {
      sweetAlert.error("No se pudo guardar la plantilla", e?.response?.data?.error || "Probá de nuevo.");
    } finally {
      setGuardandoPlantilla(false);
    }
  };

  const handleSubmit = async () => {
    // Servicios por día (ver `rangoConDias`): con el rango puesto, la lista de días no puede quedar vacía.
    if (rangoConDias && formData.startDate && formData.fechasTrabajadas.length === 0) {
      sweetAlert.warning("Faltan los días", "Ningún día de la semana elegido cae en el rango. Elegí otros días en «Cómo trabaja en este turno» o cambiá el rango.");
      return;
    }
    if (sinPersona) {
      sweetAlert.warning("Falta la persona", puedeCompartirLink ? "Elegí a una persona registrada. Si todavía no se registró, mandale tu link de registro desde el buscador." : "Elegí a una persona registrada. Si todavía no se registró, pedí el link de registro para mandarle.");
      return;
    }
    if (!formData.fullName ||!formData.projectIds.length || formData.roleFrameIds.length === 0 || (!esServicios && !formData.categoriaSatId)) {
      sweetAlert.warning("Campos incompletos", "Por favor completa los campos obligatorios.");
      return;
    }
    /*
      SIN ÁREA Y TURNO NO SE MANDA: es lo que precarga la aprobación. El mensaje va en el campo y la
      pantalla baja hasta él. El server también lo exige al crear.
    */
    if (!areaTurnoElegido) {
      setIntentoEnviar(true);
      document.getElementById("bloque-area-turno")?.scrollIntoView({ behavior: "smooth", block: "center" });
      // Si no hay área que ofrecer porque el rol no está en ninguna del proyecto, se dice qué pedir y a quién (pedido del 18/10/2026).
      if (rolEnAreaQueNoSupervisa) {
        const roles = rolesElegidos.map((rf) => `«${rf.name}»`).join(" / ") || "elegido";
        sweetAlert.warning("No se puede enviar: no supervisás esa área", `El rol ${roles} trabaja en ${areasDelRolEnProyecto.join(", ")}, y en este proyecto vos supervisás otras áreas. La solicitud la tiene que pedir quien supervisa ${areasDelRolEnProyecto.join(", ")} o el coordinador del proyecto.`);
      } else if (sinAreaParaElRol) {
        const roles = rolesElegidos.map((rf) => `«${rf.name}»`).join(" / ") || "elegido";
        const areasDelRol = areasConRoles.filter((a) => (a.rolesFrame || []).some((id) => formData.roleFrameIds.includes(String(id)))).map((a) => a.name);
        sweetAlert.warning(
          "No se puede enviar: sin área y turno",
          `El rol ${roles} no está en ninguna área y turno de este proyecto. Hablá con un administrador para que agregue ese rol a un área del proyecto, o para que agregue al proyecto ${areasDelRol.length > 0 ? `el área que lo tiene (${areasDelRol.join(", ")})` : "un área que lo tenga"}.`,
        );
      }
      return;
    }
    /*
      LOS DÍAS QUE TRABAJA SON OBLIGATORIOS TAMBIÉN ACÁ.

      Una solicitud sin los días se convierte en un contrato sin los días: la carga la sigue alguien
      del otro lado, que no sabe cuáles eran y termina preguntando por mensaje. Es más barato pedirlo
      donde está la persona que lo sabe.
    /*
      SIN TIPO DE CONTRATO NO SE MANDA.

      Es lo que define qué se firma y, con eso, por qué vía se declara el vínculo ante el organismo:
      el TXT de ARCA y los papeles que hay que juntar salen de ahí. Dejarlo opcional lo convierte en
      algo que alguien completa más tarde adivinando, y adivinar mal acá se descubre recién cuando el
      alta sale mal ante ARCA.
    */
    if (!formData.contratoId && contratos.length > 0) {
      sweetAlert.warning("Falta el tipo de contrato", "Elegí qué tipo de contrato se le va a hacer a esta persona.");
      return;
    }
    if (contratoArcaNoPermitido) {
      sweetAlert.warning("Tipo de contrato", reglaAlta.soloServicios);
      return;
    }
    if (horarioExcedido) {
      sweetAlert.warning("El horario supera el del contrato", `«${contratoElegido?.name}» admite hasta ${limiteHoras} h por jornada y el horario elegido suma ${duracionHorario?.toLocaleString("es-AR", { maximumFractionDigits: 2 })} h.`);
      return;
    }
    // Un servicio no tiene categoría que proponga el importe: si no se carga, la solicitud no dice cuánto se paga.
    if (esServicios && !importesEnCero && !(Number(formData.dailyRate) > 0)) {
      sweetAlert.warning("Falta el importe por jornada", "Es un servicio: no sale de ninguna categoría, así que hay que cargarlo a mano.");
      return;
    }

    /*
      LA CATEGORÍA TIENE QUE SER DEL CONVENIO ELEGIDO.

      La pantalla ya lo impide —la lista sale del cruce— pero esto viaja al alta de ARCA, que rechaza
      la combinación incoherente sin decir cuál de los dos estaba mal. Vale el cinturón además de los
      tirantes: un estado viejo del formulario, o un `metadata` de una solicitud que se está editando,
      pueden traer una categoría de otro convenio.
    */
    if (!esServicios && conveniosDisponibles.length > 0 && !formData.convenioId) {
      sweetAlert.warning("Falta el convenio", "Elegí el convenio: es lo que define qué categorías se le pueden dar de alta.");
      return;
    }
    const cctDeLaCategoria = String(categoriaElegida?.data?.convenio || "").trim();
    if (!esServicios && convenioCct && cctDeLaCategoria && cctDeLaCategoria !== convenioCct) {
      sweetAlert.warning("La categoría no es de ese convenio", `La categoría elegida es del convenio ${cctDeLaCategoria} y el alta va por el ${convenioCct}. ARCA rechaza esa combinación.`);
      return;
    }
    /*
      REEMPLAZO SIN REEMPLAZADO NO SE MANDA.

      Es el dato del que después cuelga la herencia de área y turno; sin él la marca de «reemplazo»
      no informa nada y alguien tiene que ir a preguntar a quién.
    */
    if (formData.isReplacement && !formData.replacedUserId) {
      sweetAlert.warning("Falta a quién reemplaza", "Marcaste que es un reemplazo: elegí a quién reemplaza, o apagá el switch.");
      return;
    }
    /*
      Y POR QUÉ FALTA. Un reemplazo sin motivo no se puede liquidar igual: no es lo mismo cubrir
      vacaciones que una enfermedad o un cambio de turno, y el que carga el alta es el único que lo
      sabe en ese momento.
    */
    if (formData.isReplacement && !formData.motivoReemplazoId && motivos.length > 0) {
      sweetAlert.warning("Falta el motivo", "Indicá por qué falta la persona que se reemplaza.");
      return;
    }
    /*
      FECHAS, DÍAS Y JORNADAS: el mensaje va en el campo, no en un alert, y se lleva la pantalla hasta
      el primero que falla. Un alert se cierra y la persona tiene que volver a buscar qué estaba mal.
    */
    if (Object.keys(erroresJornadas).length > 0) {
      setIntentoEnviar(true);
      const bloque = erroresJornadas.fechas ? "bloque-fechas" : erroresJornadas.diasPorSemana || erroresJornadas.dias ? "bloque-dias" : "bloque-jornadas";
      document.getElementById(bloque)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    /*
      SUPERPOSICIÓN DE HORARIO: la persona ya tiene algo en esos días y ese horario. No se frena —los
      contratos de FRAME no siempre traen días u horario, y el aviso puede ser por falta de datos— pero
      se manda sólo con una confirmación explícita, con el detalle a la vista.
    */
    // Lo que se suma al contrato vigente se superpone con él a propósito: no se pregunta.
    const deHorario = tipoSeSumaAVigente ? [] : avisosSuperposicion.filter((a) => a.tipo === "horario");
    if (deHorario.length > 0) {
      const r: any = await sweetAlert.confirmLista("Se superpone con lo que ya tiene", deHorario.map((a) => a.mensaje), "¿Pedir el alta igual? Quien la apruebe va a ver este aviso.", "Pedir igual", "Revisar");
      if (!(r === true || r?.isConfirmed)) return;
    }

    setSubmitting(true);
    try {
      /*
        EL PAYLOAD LO ARMA LA FUNCIÓN COMPARTIDA con el alta masiva de plantillas de equipo
        (`server/src/compartido/solicitudDeContratacion.ts`): así una solicitud individual y una del lote
        son idénticas por construcción. Acá sólo se le pasan los datos del formulario.
      */
      const submitData = armarPayloadDeSolicitud({
        fullName: formData.fullName,
        projectIds: formData.projectIds,
        solicitudUserId: selectedUser?._id || undefined,
        roleFrameIds: formData.roleFrameIds,
        esServicios,
        categoriaSatId: formData.categoriaSatId,
        startDate: formData.startDate,
        dueDate: formData.dueDate,
        indeterminado,
        porDiasSueltos,
        workdaysCount: formData.workdaysCount,
        workdaysCalculated: jornadasCalculadas,
        ajusteJornadas: hayAjuste(datosJornadas),
        motivoAjuste: formData.workdaysOverrideReason,
        notaAjuste: formData.workdaysOverrideNote,
        diasPorSemana: formData.diasPorSemana,
        diasSemana: formData.diasSemana,
        diasRotativos: formData.diasRotativos,
        fechasTrabajadas: formData.fechasTrabajadas,
        inTime: formData.inTime,
        outTime: formData.outTime,
        empresaContratoId: formData.empresaContratoId,
        modalidadId: formData.modalidadId || modalidadPorDefectoId || undefined,
        sedeId: formData.sedeId,
        convenioId: formData.convenioId,
        dailyRate: formData.dailyRate,
        isReplacement: formData.isReplacement,
        empleado_id_reemplezado: formData.empleado_id_reemplezado,
        replacedUserId: formData.replacedUserId,
        motivoReemplazoId: formData.motivoReemplazoId,
        comentarios: formData.comentarios,
        tipoImpositivo: formData.tipoImpositivo,
        contratoId: formData.contratoId,
        nombreContrato: contratoElegido?.name,
        /*
          LA SEDE DE LA FILA, SIEMPRE EXPLÍCITA. Si el área se eligió sola antes de que llegaran las áreas
          del proyecto (o viene de una solicitud vieja), quedó sin sede: en un área con varias, la
          aprobación la mostraba como «falta elegir sede». La fila sin sede es la de la principal.
        */
        areaShiftAssignments: formData.areaShiftAssignments.map((a) => {
          if (sedeDe(a.sedeId)) return a;
          const sede = sedeAGuardar({ areaId: a.areaId, sedeId: null });
          return sede ? { ...a, sedeId: sede } : a;
        }),
        /*
          RENOVACIÓN: la etiqueta y QUÉ contrato renueva. Al editar una renovación se conservan: si no,
          guardarla de nuevo le borraría la etiqueta.
        */
        esRenovacion: renovacion ? true : (editingUser?.metadata as any)?.esRenovacion || undefined,
        renovacionDe: renovacion ? { userProjectId: renovacion.userProjectId, fechaBajaContrato: renovacion.fechaBajaContrato, indiceContrato: renovacion.indiceContrato } : (editingUser?.metadata as any)?.renovacionDe || undefined,
      });

      if (editingUser) {
        await usersAPI.update(editingUser._id, submitData as any);
        // Corregir una RECHAZADA la devuelve a pendiente sola (ver `solicitudReenviada` en el server):
        // el aviso lo dice, porque guardar acá ya es volver a mandarla y no hay ningún paso más.
        if (eraRechazada) sweetAlert.success("Solicitud reenviada", "Se corrigió y volvió a quedar pendiente de aprobación.");
        else sweetAlert.success("Solicitud actualizada", "La solicitud de alta ha sido actualizada correctamente.");
      } else {
        await usersAPI.create(submitData as any);
        if (renovacion) sweetAlert.success("Renovación enviada", "La solicitud de renovación quedó pendiente de aprobación.");
        else sweetAlert.success("Solicitud enviada", "La solicitud de alta ha sido enviada correctamente.");
      }

      /*
        Los oficios nuevos quedan en la FICHA de la persona, no sólo en esta solicitud.

        Que alguien además sea Utilero es un dato de la persona: si quedara sólo acá, la próxima vez
        habría que volver a agregarlo. Va después de guardar y con su propio catch: si esto falla, la
        solicitud ya se mandó y eso es lo que no se puede perder.
      */
      if (selectedUser && rolesNuevosParaLaFicha.length > 0) {
        try {
          await usersAPI.agregarRolesFrame(selectedUser._id, rolesNuevosParaLaFicha);
        } catch (e) {
          console.error("No se pudieron agregar los roles empresa a la ficha:", e);
        }
      }
      onSuccess();
      onClose();
      setFormData({
        fullName: "",
        projectIds: [],
        roleFrameIds: [],
        categoriaSatId: "",
        startDate: "",
        fechasTrabajadas: [],
        dueDate: "",
        workdaysCount: "",
        diasPorSemana: SEMANA_POR_DEFECTO.diasPorSemana,
        diasSemana: [...SEMANA_POR_DEFECTO.diasSemana],
        diasRotativos: false,
        workdaysOverridden: false,
        workdaysOverrideReason: "",
        workdaysOverrideNote: "",
        inTime: "",
        empresaContratoId: "",
        modalidadId: "",
        sedeId: "",
        convenioId: "",
        outTime: "",
        dailyRate: "",
        isReplacement: false,
        tipoImpositivo: "",
        contratoId: "",
        areaShiftAssignments: [],
        empleado_id_reemplezado: "",
        replacedUserId: "",
        motivoReemplazoId: "",
        comentarios: "",
      });
      setReplacedSearchTerm("");
    } catch (error: any) {
      const msg = error.response?.data?.error || "Error al enviar la solicitud";
      sweetAlert.error("Error", msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Solicitud de Contratación de Usuario"
      size="lg"
      customHeader={
        <div className="flex flex-col flex-shrink-0 sticky top-0 z-50 shadow-sm border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="p-4 flex justify-between items-center ">
            <h3 className="font-bold text-lg text-slate-900 dark:text-white">{editingUser ? "Editar Solicitud" : renovacion ? "Renovación de Contratación" : "Solicitud de Contratación"}</h3>
            <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors">
              <FontAwesomeIcon icon={faTimes} className="text-slate-500 dark:text-slate-400" />
            </button>
          </div>
        </div>
      }
      footer={
        <div className="w-full border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex-shrink-0 sticky bottom-0 z-50">
        {puedeGuardarPlantilla && (
          <button type="button" onClick={() => void guardarComoPlantilla()} disabled={submitting || guardandoPlantilla} className="mx-4 mt-3 flex w-[calc(100%-2rem)] items-center justify-center gap-2 rounded-lg border border-dashed border-blue-400 py-2 text-xs font-bold text-blue-600 disabled:opacity-50 dark:text-blue-400">
            <FontAwesomeIcon icon={guardandoPlantilla ? faSpinner : faPlus} className={guardandoPlantilla ? "animate-spin" : ""} />
            Guardar como plantilla de equipo
          </button>
        )}
        <div className="flex w-full gap-3 p-4">
          <button onClick={onClose} className="flex-1 rounded h-12 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium hover:bg-slate-300 dark:hover:bg-slate-600 transition-colors">
            Cancelar
          </button>
          {/*
            EL VERBO SOLO, Y SIN TILDE.

            «Enviar Solicitud» con un tilde al lado no entraba en medio botón de un teléfono: la
            palabra se partía o se achicaba hasta perder peso. Y el tilde no agregaba nada — al lado
            de «Cancelar», que es su par, ya se sabe cuál es cuál; un ícono que repite lo que dice el
            texto sólo compite por el lugar.

            Los otros tres casos conservan su palabra porque ahí SÍ cambia lo que va a pasar: no es
            lo mismo enviar que corregir, actualizar o renovar.
          */}
          <button onClick={handleSubmit} disabled={submitting} className="flex-1 rounded h-12 bg-blue-500 text-white font-medium shadow-lg shadow-blue-500/20 hover:scale-[1.02] active:scale-[0.98] transition-all disabled:opacity-50 flex items-center justify-center">
            {submitting ? "Cargando..." : eraRechazada ? "Corregir y Reenviar" : editingUser ? "Actualizar" : renovacion ? "Renovar" : "Enviar"}
          </button>
        </div>
        </div>
      }
    >
      {/*
        SIN SCROLL PROPIO. El cuerpo del Modal ya es el que scrollea (y ya trae su padding).

        Acá había un `max-h-[70vh] overflow-y-auto` que sumaba una segunda barra adentro de la del
        modal: dos barras pegadas al costado derecho, y la rueda moviendo una u otra según dónde
        estuviera el puntero. El `p-4` también sobraba, encima del `p-6` del Modal.
      */}
      <div className="space-y-6">
        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2">
            <FontAwesomeIcon icon={faBriefcase} className="text-blue-500 text-[10px]" />
            Cliente | Proyecto* (elegí uno)
          </label>
          {/* Sin marco propio: cada proyecto YA es una tarjeta con su borde, y el contenedor
              alrededor los dejaba como una caja adentro de otra caja. El alto máximo queda para que
              una lista larga no empuje el resto del formulario fuera de la vista. */}
          {/*
            CON UN SOLO PROYECTO NO HAY NADA QUE ELEGIR: se muestra y listo.

            Con varios, la lista entera acá arriba ocupaba media pantalla del teléfono y empujaba el
            resto del formulario fuera de la vista. Se abre en su propia ventana, igual que Persona,
            Rol/es Empresa y Motivo, y acá queda sólo el elegido con un «Cambiar» al lado.
          */}
          {loadingData ? (
            <div className="flex items-center justify-center py-4">
              <LoadingSpinner message="Cargando datos..." />
            </div>
          ) : projects.length === 0 ? (
            <div className="flex items-center justify-center py-4 text-slate-500 italic text-sm">No hay proyectos disponibles</div>
          ) : (
            <SelectorDeProyecto proyectos={projects} valor={formData.projectIds[0] || ""} onElegir={(id) => setFormData((prev) => ({ ...prev, projectIds: [id] }))} />
          )}
        </div>

        {/*
          ELEGIR A LA PERSONA EN UNA VENTANA, no en un desplegable flotante.

          Antes esto era un input con una lista absoluta que se abría encima de los campos de abajo:
          tapaba el rol, la categoría y las fechas justo cuando había que compararlos, y el filtro de
          rol vivía en un botón al costado que abría OTRA ventana arriba de la primera.

          Ahora es un solo lugar, con el mismo formato que «Rol/es Empresa»: buscador arriba, la lista
          entera con lugar para leerla, y lo elegido como badge con su X. Nada se superpone al
          formulario porque el formulario no está debajo.
        */}
        {/*
          LA PERSONA YA NO QUEDA PEGADA (30/11/2026): desde el 09/10 se pegaba debajo del título con su
          contrato, y sumada a las fechas tapaba el formulario en el celular. Ahora sólo se pegan las fechas.
        */}
        <div ref={refPersona} className="space-y-1">
          <label className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2">
            <FontAwesomeIcon icon={faSearch} className="text-blue-500 text-[10px]" />
            Persona <span className="text-red-500">*</span>
          </label>
          {/*
            ELEGIDA = BADGE CON X. Sin nada elegido, el campo ancho que invita a buscar.

            Es el mismo patrón que «Rol/es Empresa», con una diferencia: acá se elige UNA sola, así
            que el badge reemplaza al campo en vez de acumularse arriba. Un campo de búsqueda debajo
            de algo ya elegido vuelve a invitar a buscar lo que ya está, y se lleva el alto de una
            fila entera para eso.

            La X vacía la elección; tocar el badge vuelve a abrir la ventana para cambiarla.
          */}
          {formData.fullName ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 rounded-full text-sm font-semibold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800">
                <button type="button" onClick={() => setPersonaModalOpen(true)} title="Cambiar la persona" className="truncate max-w-[16rem] text-left">
                  {formData.fullName}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedUser(null);
                    setUserSearchTerm("");
                    setFormData((prev) => ({ ...prev, fullName: "" }));
                  }}
                  title="Quitar"
                  className="rounded-full hover:bg-blue-200 dark:hover:bg-blue-800/60 p-1"
                >
                  <FontAwesomeIcon icon={faTimes} className="h-3 w-3" />
                </button>
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setPersonaModalOpen(true)}
              className="w-full h-12 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 outline-none focus:ring-2 focus:ring-primary/20 transition-all font-medium text-left flex items-center gap-2 hover:border-blue-400"
            >
              <FontAwesomeIcon icon={faSearch} className="text-sm text-slate-400 shrink-0" />
              <span className="text-slate-400 truncate">Buscar por nombre o apellidos…</span>
            </button>
          )}
          {/* Ver `nombreLegado`: sólo solicitudes viejas, cargadas con el nombre a mano. */}
          {nombreLegado && <p className="text-[11px] text-amber-600 dark:text-amber-400">Esta solicitud se cargó con el nombre escrito a mano. Si la persona ya se registró, elegila de la lista.</p>}
          {sinPersona && <p className="text-[11px] text-slate-400">Elegí a una persona registrada para completar el resto: lo que sigue habla de ella.</p>}
          {/* Dentro del bloque pegado: se sigue viendo al elegir las fechas y el tipo de contrato. */}
          <ContratoDeLaPersona
            userId={selectedUser?._id}
            contratoFrames={contratoFrames}
            estados={todosLosEstados}
            className="pt-2"
            rotulo={
              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2">
                <FontAwesomeIcon icon={faFileContract} className="text-blue-500 text-[10px]" />
                Contrato
              </label>
            }
          />
        </div>

        {/*
          EL NOMBRE DE LA PERSONA, FIJO ARRIBA (03/12/2026, pedido del usuario). Antes iba dentro de la franja de las
          fechas y sólo se veía cuando esa franja se pegaba: entre la persona y las fechas (rol, sede, tipo, escalera)
          no se sabía de quién era el formulario. Va en una caja `sticky` de alto 0, así aparecer no corre nada; se
          muestra recién cuando el bloque de la persona salió de la vista, y las fechas se pegan debajo de ella.
        */}
        <div className="sticky -top-6 z-30 -mx-6 h-0">
          {formData.fullName && personaFueraDeVista && (
            <p className="flex h-8 items-center truncate border-b border-slate-200 bg-white px-6 text-xs font-bold uppercase tracking-wide text-blue-600 shadow-sm dark:border-slate-700 dark:bg-gray-800 dark:text-blue-300">
              <FontAwesomeIcon icon={faUser} className="mr-1.5 text-[10px]" />
              {formData.fullName}
            </p>
          )}
        </div>

        {/* Ver `sinPersona`: el navegador propaga el `disabled` a todos los controles de adentro. */}
        <fieldset disabled={sinPersona} className="space-y-6 disabled:opacity-50">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1">
            {/*
              VENTANA, NO DESPLEGABLE. Es el mismo patrón que «Rol/es Empresa» en Usuarios.

              El catálogo tiene cientos de especialidades: en un <select> nativo son cientos de
              renglones sin buscador, que se recorren con la rueda hasta encontrar el correcto — y en
              mobile ese desplegable ocupa media pantalla. En la ventana hay lugar para buscar y ver
              la lista completa, y lo elegido queda como badges con su X.

              SON VARIOS. Alguien puede entrar a una producción con más de un oficio, y la solicitud
              tiene que poder decirlo. Con algo ya elegido, el campo ancho se reemplaza por un «+» al
              lado del rótulo: repetir la invitación a elegir debajo de lo ya elegido se lleva el alto
              de una fila entera para eso.

              Los roles salen de los que ya tiene la persona; si el nombre se escribió a mano —alguien
              que todavía no es usuario— se ofrecen todos.
            */}
            {/*
              COMO EN EL ESCRITORIO (02/11/2026): los roles uno debajo del otro, se marca UNO; el tacho, afuera
              de la opción, lo saca de las opciones de esta solicitud; «+ Otro rol» suma uno del catálogo. El
              campo es compartido con los puestos de los Equipos (`contratacion/SelectorRolEmpresa`).
            */}
            <CampoRolesEmpresa
              opciones={opcionesDeRol}
              elegidos={formData.roleFrameIds}
              rolesDeLaFicha={selectedUser ? rolesDelUsuario : null}
              onElegir={elegirRol}
              onQuitar={(rf) => void quitarOpcionDeRol(rf)}
              onOtro={() => setRolModalOpen(true)}
              onInfo={proyectoElegido ? () => setInfoRolesOpen(true) : undefined}
              vacio={selectedUser ? "La persona no tiene roles en su ficha: elegí uno con «Otro rol»." : "Elegí el rol con «Otro rol»."}
              nota={rolesNuevosParaLaFicha.length > 0 ? <p className="text-[11px] text-amber-600 dark:text-amber-400">{rolesElegidos.filter((rf) => rolesNuevosParaLaFicha.includes(rf._id)).map((rf) => `«${rf.name}»`).join(", ")} no estaba en su ficha: se le agrega al guardar.</p> : null}
            />
          </div>

          {/*
            CON QUÉ EMPLEADORA. Al lado del oficio, porque las dos cosas definen el contrato.

            Sale del proyecto: sus empresas del contrato. Con una sola se elige sola y el campo queda
            de lectura —un combo de un ítem no es una decisión—. Con dos o más hay que elegir:
            equivocar la empleadora manda el alta con el CUIT que no es, y eso se descubre cuando ARCA
            devuelve el archivo.
          */}
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2">
              <FontAwesomeIcon icon={faBuilding} className="text-blue-500 text-[10px]" />
              Empresa que contrata
            </label>
            {formData.projectIds.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">Elegí primero el proyecto: la empleadora sale de las que ese proyecto tiene asignadas.</p>
            ) : !empresasCargadas || projects.length === 0 ? (
              /*
                TODAVÍA NO SE SABE, así que no se dice nada.

                Acá aparecía «Ese proyecto no tiene empresa del contrato asignada» mientras el catálogo
                de empleadoras seguía viajando: el proyecto sí la tenía, y el formulario afirmaba lo
                contrario. Un dato que falta y un dato que no llegó no son lo mismo.
              */
              <p className="text-xs text-slate-400 py-2">Buscando la empleadora del proyecto…</p>
            ) : empresasDelProyecto.length === 0 ? (
              <p className="text-xs text-amber-600 dark:text-amber-400 py-2">Ese proyecto no tiene empresa del contrato asignada. Sin eso, el alta no sabe con qué CUIT se contrata.</p>
            ) : empresasDelProyecto.length === 1 ? (
              <p className="h-12 flex items-center px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm font-medium text-slate-900 dark:text-white">{empresasDelProyecto[0].razonSocial}</p>
            ) : (
              <select name="empresaContratoId" value={formData.empresaContratoId} onChange={handleChange} className="w-full h-12 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 outline-none focus:ring-2 focus:ring-primary/20 transition-all font-medium text-slate-900 dark:text-white appearance-none">
                <option value="">Elegí la empresa</option>
                {empresasDelProyecto.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.razonSocial}
                  </option>
                ))}
              </select>
            )}
          </div>
          {/* LA MODALIDAD (Usuarios › Modalidades), debajo de la empresa: viene elegida la por defecto. */}
          {modalidades.length > 0 && (
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2">
                <FontAwesomeIcon icon={faBuilding} className="text-blue-500 text-[10px]" />
                Modalidad
              </label>
              <select name="modalidadId" value={formData.modalidadId || modalidadPorDefectoId} onChange={handleChange} className="w-full h-12 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 outline-none focus:ring-2 focus:ring-primary/20 transition-all font-medium text-slate-900 dark:text-white appearance-none">
                {modalidades.map((m) => (
                  <option key={m._id} value={m._id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* LA SEDE, debajo de la empresa: depende de ella (ver `opcionesSede`). */}
        {formData.projectIds.length > 0 && opcionesSede.length > 0 && (
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2">
              <FontAwesomeIcon icon={faBuilding} className="text-blue-500 text-[10px]" />
              Sede
            </label>
            {sedeFijadaPorArea ? (
              // La fija el área elegida («Edición · Libertador»): para cambiarla se elige el área en otra sede.
              <p className="h-12 flex items-center px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm font-medium text-slate-900 dark:text-white">
                {nombreDeSede(sedeFijadaPorArea)}
                <span className="ml-2 text-[11px] font-normal text-slate-400">(la fija el área)</span>
              </p>
            ) : opcionesSedeVisibles.length === 1 ? (
              <p className="h-12 flex items-center px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm font-medium text-slate-900 dark:text-white">{opcionesSedeVisibles[0].nombre}</p>
            ) : (
              <select name="sedeId" value={formData.sedeId} onChange={handleChange} className="w-full h-12 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 outline-none focus:ring-2 focus:ring-primary/20 transition-all font-medium text-slate-900 dark:text-white appearance-none">
                {opcionesSedeVisibles.map((o) => (
                  <option key={o.id} value={String(o.id)}>
                    {o.nombre}
                  </option>
                ))}
              </select>
            )}
            {/* Qué hace la sede: acota las áreas de abajo. Al supervisor, además, sólo sus sedes. */}
            <p className="text-[11px] text-slate-400">{sedesDelSupervisor ? "Sólo las sedes donde supervisás un área. Las áreas de abajo son las de esta sede." : "Las áreas y turnos de abajo son los de esta sede."}</p>
          </div>
        )}

        {/*
          EL TIPO DE CONTRATO, ANTES DE LAS FECHAS (pedido del 21/11/2026). El calendario de abajo depende de
          él: con un tipo de días sueltos se marcan los días uno por uno; con uno de período, desde y hasta.
          Elegir las fechas primero obligaba a volver a marcarlas al cambiar de tipo. La regla de las fechas
          sigue: si en esas fechas ya tiene un contrato de ARCA, sólo vale uno de Servicios (el aviso sale
          abajo de este campo apenas se cargan las fechas, y no se puede enviar).

          El trámite (ARCA o Servicios) se deduce del tipo y se muestra al lado, de sólo lectura: va ANTES de
          convenio, categoría e importe porque decide si hacen falta.
        */}
        <div className="space-y-2">
          <CampoTipoContrato contratos={contratos} contratoId={formData.contratoId} tramitePorContrato={tramitePorContrato} estados={impositivos} onAbrir={() => setContratoModalOpen(true)} />
          {(reglaAlta.soloServicios || reglaAlta.aviso) && <p className={`text-[11px] font-medium ${contratoArcaNoPermitido ? "text-red-600 dark:text-red-400" : "text-amber-600 dark:text-amber-400"}`}>{reglaAlta.soloServicios ? (hayFechasParaContrato ? reglaAlta.soloServicios : reglaAlta.soloServicios.replace(/en esas fechas/, "vigente")) : reglaAlta.aviso}</p>}
          {contratoElegido && (limiteHoras != null || limiteDias != null) && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
              {limiteHoras != null && (
                <span>
                  <strong className="text-slate-900 dark:text-white">{limiteHoras}</strong> h por jornada
                </span>
              )}
              {limiteDias != null && (
                <span>
                  <strong className="text-slate-900 dark:text-white">{limiteDias}</strong> días por semana
                </span>
              )}
              <span className="text-[11px] text-slate-400">Limitan el horario y los días de abajo.</span>
            </p>
          )}
          {/* La escalera, debajo del tipo (03/12/2026): qué contrato sugiere y por qué, antes de cargar las fechas. */}
          {/* En la renovación también (03/12/2026): la sugerencia que la precargó, explicada debajo del tipo. */}
          {sugerenciaDeLaRenovacion && <SugerenciaEscalera s={sugerenciaDeLaRenovacion} precargada />}
          {/* Sin empresa no hay escalera: la antigüedad se cuenta con la empresa que contrata. */}
          {!sugerenciaDeLaRenovacion && !editingUser && personaDelAlta && !formData.empresaContratoId && (
            <p className="text-[11px] font-medium text-sky-700 dark:text-sky-300">Elegí la empresa que contrata y se sugiere el tipo de contrato y la fecha de fin que corresponden, con la antigüedad de la persona en esa empresa.</p>
          )}
          {!sugerenciaDeLaRenovacion && sugerenciaParaMostrar && (
            <div className="space-y-1">
              {sugerenciaAplicada && sugerenciaAplicada.tipoId === formData.contratoId && !tipoElegidoAMano.current && (
                <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">Tipo de contrato puesto por la escalera{sugerenciaAplicada.tipoNombre ? `: ${sugerenciaAplicada.tipoNombre}` : ""}. Lo podés cambiar.</p>
              )}
              <SugerenciaEscalera s={sugerenciaParaMostrar} precarga={/^\d{4}-\d{2}-\d{2}$/.test(formData.startDate || "") ? precargaDelAlta : undefined} />
              {!/^\d{4}-\d{2}-\d{2}$/.test(formData.startDate || "") && <p className="text-[10px] text-slate-400">Calculada desde hoy: con la fecha de inicio se vuelve a calcular.</p>}
              {fechasDeLaEscalera && <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">Fechas puestas según la sugerencia (desde hoy). Si hace falta, cambialas abajo: la sugerencia se recalcula con el nuevo inicio.</p>}
            </div>
          )}
        </div>


        {/*
          DESDE / HASTA, SIEMPRE A LA VISTA. Todo lo de abajo —días, jornadas, importes— depende de estas
          fechas: queda pegado debajo del título al bajar, para no perder de vista de qué período se habla.
          Los márgenes negativos compensan el padding del cuerpo del Modal, así el fondo tapa de lado a lado.
          Y `-top-6` (no `top-0`) por lo mismo arriba: el navegador pega un sticky al borde del CONTENIDO del
          contenedor que scrollea, o sea 24 px más abajo por el `p-6`, y en ese hueco se veía pasar el
          formulario entre el título y las fechas.
        */}
        {/*
          SÓLO LAS FECHAS QUEDAN PEGADAS (pedido del 30/11/2026): la persona y su contrato ya no se pegan
          arriba, y desde/hasta van en una fila compacta, también en el celular. Pegados los tres bloques
          tapaban media pantalla y no se veía el formulario.
        */}
        {/* Con el nombre fijo arriba (h-8 = 32 px), las fechas se pegan debajo: -24 + 32 = 8 px. */}
        <div id="bloque-fechas" className={`sticky ${formData.fullName && personaFueraDeVista ? "top-2" : "-top-6"} z-20 -mx-6 space-y-1 border-b border-slate-200 bg-white px-6 py-2 shadow-sm dark:border-slate-700 dark:bg-gray-800`}>
          {/*
            EL CALENDARIO LO DECIDE EL TIPO DE CONTRATO (ver `modoFechas` en su ABM).

            Con «días sueltos» se pintan los días uno por uno —el mismo calendario de Vacaciones— y
            cada uno es una jornada; se puede marcar uno solo. Un período ahí mentiría: diría que
            trabaja los treinta días del tramo cuando son tres salteados.
          */}
          {/* SIN TIPO DE CONTRATO NO SE ELIGEN FECHAS: de él depende si son días sueltos o un período. */}
          {!formData.contratoId && contratos.length > 0 ? (
            <div className="space-y-1">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Días que trabaja</p>
              <p className="flex h-12 items-center rounded-xl border border-dashed border-slate-300 px-4 text-sm text-slate-400 dark:border-slate-600">Elegí primero el tipo de contrato</p>
            </div>
          ) : porDiasSueltos && !rangoConDias ? (
            <div className="space-y-1">
              {/*
                SE PUEDEN MARCAR DÍAS QUE YA PASARON (pedido del 08/10/2026).

                Antes el calendario no dejaba elegir nada anterior a hoy: un pedido de contratación declara
                lo que la persona VA a trabajar. Pero hay que poder anotar a alguien que ya trabajó y no se
                cargó a tiempo. Se permite, y se avisa abajo: el alta temprana ante ARCA de un día que ya
                pasó se declara tarde y ARCA puede rechazarla.
              */}
              <CustomMultiDatePicker periodo label="Días que trabaja" value={formData.fechasTrabajadas} onChange={(d: string | string[]) => elegirDiasSueltos(Array.isArray(d) ? d : d ? [d] : [])} />
              {formData.fechasTrabajadas.some((f) => f < fechaDeHoy()) && (
                <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">Hay días anteriores a hoy. Si el contrato va con alta temprana ante ARCA, se declara tarde y ARCA puede rechazarla.</p>
              )}
              <p className="text-[11px] text-slate-400">
                {formData.fechasTrabajadas.length > 0 ? (
                  <>
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      {formData.fechasTrabajadas.length} {formData.fechasTrabajadas.length === 1 ? "jornada" : "jornadas"}
                    </span>
                    , entre el {new Date(`${formData.startDate}T00:00:00`).toLocaleDateString("es-AR")} y el {new Date(`${formData.dueDate}T00:00:00`).toLocaleDateString("es-AR")}.
                  </>
                ) : (
                  <>«{contratoElegido?.name}» se contrata por día: marcá los días en el calendario. Cada uno es una jornada.</>
                )}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <div>
                {/* Servicios por día (ver `rangoConDias`): desde y hasta como un período; la lista de días se rearma con cada cambio. */}
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">Desde</p>
                <CustomDatePicker triggerClassName="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" value={formData.startDate} onChange={(date) => setFormData((p) => ({ ...p, startDate: date, ...(rangoConDias ? fechasDeRango(date, p.dueDate, p.diasSemana) : {}) }))} />
              </div>
              {/*
                TIEMPO INDETERMINADO: NO HAY «HASTA».

                No es que el dato sea opcional: es que no existe. Un contrato de tiempo indeterminado
                no tiene fecha de baja —por eso se llama así—, y el campo vacío invitaba a inventar
                una, que después viajaba al alta como si alguien la hubiera decidido.

                Las jornadas no dependen de esto: con tiempo indeterminado se cuentan sobre el mes del
                alta (ver `periodoDeCalculo`), que es lo que explica el aviso de más abajo. El alta del
                panel hace lo mismo desde siempre.
              */}
              {indeterminado ? (
                <div>
                  <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">Hasta</p>
                  <p className="flex h-9 items-center rounded-lg bg-slate-100 px-3 text-sm font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">Sin fecha de baja</p>
                </div>
              ) : (
                <div>
                  <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">Hasta</p>
                  <CustomDatePicker triggerClassName="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" value={formData.dueDate} onChange={(date) => setFormData((p) => ({ ...p, dueDate: date, ...(rangoConDias ? fechasDeRango(p.startDate, date, p.diasSemana) : {}) }))} />
                </div>
              )}
            </div>
          )}
          {/* Se dice apenas pasa, no al enviar: con el fin antes del inicio no hay jornadas que calcular. */}
          {erroresJornadas.fechas && <p className="text-[11px] font-medium text-red-600 dark:text-red-400">{erroresJornadas.fechas}</p>}
        </div>

        {/*
          LA SUGERENCIA DE LA ESCALERA NO VA PEGADA (pedido del 30/11/2026, «el texto no debe ser sticky, solo
          las fechas»): con cuatro renglones de explicación, el bloque fijo tapaba media pantalla al bajar.
          Se lee una vez, debajo de las fechas, y scrollea con el resto.
        */}
        {esTipoAPrueba(configEscalera, formData.contratoId) && (
          <div className="space-y-1">
            {esTipoAPrueba(configEscalera, formData.contratoId) && <AvisoPeriodoDePrueba alta={formData.startDate} meses={configEscalera!.mesesDePrueba} userId={personaDelAlta} empresaId={formData.empresaContratoId} />}
          </div>
        )}

        {/*
          HASTA QUE HAYA FECHAS NO SE MUESTRA NADA DE LO DE ABAJO (pedido del 09/10/2026).

          Área y turno, días, jornadas e importes dependen del período: sin fechas quedaban a la vista
          campos que no se podían completar —jornadas en cero, mensual y total vacíos—. Con días
          sueltos alcanza un día marcado; con período, desde y hasta (tiempo indeterminado no tiene hasta).
        */}
        {!hayFechasCargadas ? (
          <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-slate-600 dark:text-slate-400">
            {!formData.contratoId && contratos.length > 0 ? "Elegí el tipo de contrato y las fechas" : porDiasSueltos && !rangoConDias ? "Marcá los días que trabaja" : indeterminado ? "Cargá la fecha de inicio" : "Cargá desde y hasta"} para seguir: el área y turno, los días y los importes dependen de las fechas.
          </p>
        ) : (
        <>

        {/*
          EL ÁREA Y TURNO DE LA PERSONA: OBLIGATORIO, y es lo que precarga el wizard de aprobación.

          El coordinador pide el alta para SU área: se le ofrecen sus coordinaciones en el proyecto (el
          server manda sólo las propias, ver `?slim=true`). Quien no coordina nada ahí —un supervisor, un
          admin— elige entre todas las del proyecto. Antes, en ese caso la solicitud viajaba sin área y
          había que elegirla al aprobar, sabiendo menos que quien la pidió.

          Con una sola opción no se pregunta: se informa, ya puesta.

          VA ANTES DEL HORARIO porque lo define: elegir el turno completa la entrada y la salida con las
          de ese turno (ver el efecto `turnoAplicado`). Estaba al final del formulario y era al revés
          —primero el horario, y de los turnos quedaban los que lo cubrían—, así que había que adivinar
          a qué hora entra cada turno para que apareciera el que se quería pedir.
        */}
        {proyectoElegido && (
          <div id="bloque-area-turno" className="space-y-2">
            <label className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2">
              <FontAwesomeIcon icon={faBriefcase} className="text-blue-500 text-[10px]" />
              Área y turno <span className="text-red-500">*</span>
            </label>
            {opcionesAreaTurno === null ? (
              <p className="text-xs text-slate-400">Cargando las áreas y turnos del proyecto…</p>
            ) : rolEnAreaQueNoSupervisa ? (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300 space-y-1">
                <p className="font-semibold">
                  El rol {rolesElegidos.map((rf) => `«${rf.name}»`).join(" / ")} trabaja en {areasDelRolEnProyecto.join(", ")}, un área que vos no supervisás en este proyecto.
                </p>
                <p>Un supervisor pide altas sólo para sus áreas. Esta solicitud la tiene que pedir quien supervisa {areasDelRolEnProyecto.join(", ")} o el coordinador del proyecto.</p>
              </div>
            ) : sinAreaParaElRol ? (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300 space-y-1">
                <p className="font-semibold">
                  El rol {rolesElegidos.map((rf) => `«${rf.name}»`).join(" / ")} de este colaborador no está en ninguna área y turno del proyecto.
                </p>
                <p>
                  Hay que dar de alta en el proyecto el área donde trabaja ese rol ({(() => {
                    const areasDelRol = areasConRoles.filter((a) => (a.rolesFrame || []).some((id) => formData.roleFrameIds.includes(String(id)))).map((a) => a.name);
                    return areasDelRol.length > 0 ? `hoy el rol está en ${areasDelRol.join(", ")}` : "el rol no está asignado a ningún área todavía";
                  })()}), o agregar el rol a una de las áreas del proyecto desde Admin › Usuarios › Áreas. Hasta entonces la solicitud no se puede enviar.
                </p>
              </div>
            ) : sinAreasEnLaSede ? (
              <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
                {sedesDelSupervisor ? "En esta sede no supervisás ningún área." : "Esta sede no tiene áreas y turnos en el proyecto."} Elegí otra sede arriba.
              </p>
            ) : opcionesAreaTurno.length === 0 ? (
              <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">Este proyecto no tiene áreas y turnos configurados. Avisale a administración: la solicitud no se puede enviar sin el área y el turno de la persona.</p>
            ) : opcionesAreaTurno.length === 1 ? (
              <>
                <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50">
                  <FontAwesomeIcon icon={faCheck} className="text-blue-600 text-xs" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                      {opcionesAreaTurno[0].areaNombre} · {opcionesAreaTurno[0].turnoNombre}
                    </span>
                    {(opcionesAreaTurno[0].horario || opcionesAreaTurno[0].dias) && <span className="block text-[11px] text-slate-400">{[opcionesAreaTurno[0].horario, opcionesAreaTurno[0].dias].filter(Boolean).join(" · ")}</span>}
                  </span>
                </div>
                {/* Con una sola opción no se elige: ya está puesta, y abajo va cómo trabaja en ella. */}
                {panelComoTrabaja("Cómo trabaja en este turno")}
              </>
            ) : (
              <>
                <p className="text-[11px] text-slate-400">
                  {coordinaEnElProyecto ? "Las áreas y turnos que supervisás en este proyecto." : filtraPorRol ? "Sólo las áreas del proyecto donde trabaja el rol elegido." : "Elegí en qué área y turno va a trabajar."} El horario de entrada y salida se completa con el del turno; abajo lo podés modificar.
                </p>
                <div className="space-y-2">
                  {areasAgrupadas.map((area) => (
                    <div key={area.filaKey} className="rounded-lg border border-slate-200 dark:border-slate-700">
                      <button type="button" onClick={() => alternarArea(area.filaKey)} aria-expanded={areasAbiertas.has(area.filaKey)} className="flex w-full items-center gap-2 p-2.5 text-left">
                        <FontAwesomeIcon icon={areasAbiertas.has(area.filaKey) ? faChevronDown : faChevronRight} className="h-3 w-3 shrink-0 text-slate-400" />
                        <span className="min-w-0 flex-1 truncate text-[11px] font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">{area.nombre}</span>
                        {areaTurnoElegido && claveFilaArea(areaTurnoElegido) === area.filaKey ? (
                          <span className="shrink-0 truncate rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">{areaTurnoElegido.turnoNombre}</span>
                        ) : (
                          <span className="shrink-0 text-[10px] text-slate-400">
                            {area.turnos.length} {area.turnos.length === 1 ? "turno" : "turnos"}
                          </span>
                        )}
                      </button>
                      {areasAbiertas.has(area.filaKey) && (
                        <>
                          <div className="grid grid-cols-1 gap-1.5 px-2.5 pb-2.5 sm:grid-cols-3">
                            {area.turnos.map((t) => {
                              const elegido = areaTurnoElegido?.areaId === t.areaId && areaTurnoElegido?.shiftId === t.shiftId && areaTurnoElegido?.sedeId === t.sedeId;
                              return (
                                <button
                                  key={`${t.areaId}-${t.shiftId}`}
                                  type="button"
                                  onClick={() => elegirAreaTurno(t)}
                                  aria-pressed={elegido}
                                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-all ${elegido ? "border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-600 dark:bg-blue-900/20 dark:text-blue-300" : "border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"}`}
                                >
                                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${elegido ? "border-blue-600" : "border-slate-300 dark:border-slate-600"}`}>{elegido && <span className="h-2 w-2 rounded-full bg-blue-600" />}</span>
                                  <span className="min-w-0">
                                    <span className="block truncate text-sm font-medium">{t.turnoNombre}</span>
                                    {t.yaNoVale && <span className="block text-[10px] font-bold text-red-600 dark:text-red-400">Ya no vale en esta sede</span>}
                                    {/* Horario y días en que corre: con eso se elige el turno, no sólo con el nombre. */}
                                    {(t.horario || t.dias) && <span className="block text-[10px] text-slate-400">{[t.horario, t.dias].filter(Boolean).join(" · ")}</span>}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                          {/* Elegido el turno, acá mismo se dice cómo trabaja en él. */}
                          {areaTurnoElegido && claveFilaArea(areaTurnoElegido) === area.filaKey && <div className="px-2.5 pb-2.5">{panelComoTrabaja("Cómo trabaja en este turno")}</div>}
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
            {intentoEnviar && !areaTurnoElegido && (opcionesAreaTurno?.length ?? 0) > 0 && <p className="text-[11px] font-medium text-red-600 dark:text-red-400">Elegí el área y el turno donde va a trabajar.</p>}

            {/* Sin áreas configuradas no hay turno al que pertenecer: va sola, para poder cargarla igual. */}
            {proyectoSinAreas && panelComoTrabaja("Cómo trabaja")}
          </div>
        )}

        {/*
          LA CADENA, EN ORDEN: convenio → categoría, y abajo el importe por jornada y por semana. Con un
          tipo de contrato de Servicios quedan sólo los importes, libres (ver `esServicios`).

          Va DESPUÉS de fechas, días y jornadas: el formulario sigue el orden de las dependencias —desde
          y hasta, días por semana, qué días, cantidad de jornadas— y el importe por semana necesita los
          días por semana ya cargados. Así se completa de arriba hacia abajo sin volver.

          Estaban repartidos por el formulario —el convenio abajo de todo, la categoría arriba— y esa
          distancia escondía que uno depende del otro. Puestos en fila y en el orden en que se
          completan, la dependencia se ve sin que nadie la explique.
        */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {!esServicios && (
          <>
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2">
              <FontAwesomeIcon icon={faFileContract} className="text-blue-500 text-[10px]" />
              Convenio
            </label>
            {!formData.empresaContratoId ? (
              <p className="text-xs text-slate-400 py-2">Elegí primero la empresa.</p>
            ) : conveniosDisponibles.length === 0 ? (
              <p className="text-xs text-amber-600 dark:text-amber-400 py-2">Esa empleadora no tiene convenios registrados ante ARCA, así que no hay categorías que se le puedan dar de alta.</p>
            ) : (
              /* Con uno solo no hay nada que elegir: se muestra. Con varios, se abre la ventana. */
              <button
                type="button"
                onClick={() => conveniosDisponibles.length > 1 && setConvenioModalOpen(true)}
                disabled={conveniosDisponibles.length === 1}
                className="flex h-12 w-full items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-left font-medium transition-all disabled:cursor-default dark:border-slate-700 dark:bg-slate-900"
              >
                {convenioElegido ? (
                  <>
                    <span className="font-mono text-xs text-blue-600 dark:text-blue-400">{convenioElegido.externalId}</span>
                    <span className="truncate text-sm text-slate-900 dark:text-white">{convenioElegido.name}</span>
                  </>
                ) : (
                  <>
                    <FontAwesomeIcon icon={faSearch} className="shrink-0 text-sm text-slate-400" />
                    <span className="text-slate-400">Elegí el convenio…</span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* La categoría: el campo compartido con las plantillas de equipo. Cuelga del convenio: la ventana queda cerrada hasta tenerlo. */}
          <CampoCategoria categoria={categoriaElegida || null} nivel={categoriaElegida ? nivelDeCategoria(categoriaElegida) : null} onAbrir={() => setCategoriaModalOpen(true)} deshabilitado={!convenioCct} motivoDeshabilitado="Elegí primero el convenio" aviso={avisoCascada} />
          </>
          )}

          {/*
            EL IMPORTE NO ES EL DE LA ESCALA: se dice y se ofrece reponerla, como en «Editar y Aprobar» del
            panel. Una solicitud guardada conserva su importe al editarla (ver `conservarJornadaExterna`
            abajo); las que guardó la cuenta vieja con la jornada ÷ 5,5 se arreglan con este botón.
          */}
          {!esServicios && !importesBloqueados && diferenciaContraEscala && (
            <div className="md:col-span-2 flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-900/20 dark:text-amber-200">
              <span className="flex-1 min-w-[12rem]">
                El importe por jornada (<b>{pesosAR(Number(formData.dailyRate))}</b>) no es el de la escala vigente: {categoriaElegida?.name || "la categoría"}
                {contratoElegido?.name ? ` con «${contratoElegido.name}»` : ""} da <b>{pesosAR(diferenciaContraEscala.escala)}</b>
                {jornadasDelTipo ? ` (bruto mensual ÷ ${jornadasDelTipo}${multiplicadorDiario !== 1 ? ` × ${multiplicadorDiario.toLocaleString("es-AR")}` : ""})` : ""}.
              </span>
              <button type="button" onClick={() => setFormData((p) => ({ ...p, dailyRate: String(diferenciaContraEscala.escala) }))} className="rounded-md bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700">
                Usar la escala
              </button>
            </div>
          )}

          {/*
            LA ESCALA DE LA CATEGORÍA, con lo que se paga en este contrato: básico, adicional, presentismo,
            bruto y neto. Editar cualquiera mueve el importe por jornada (y con él los cuatro de abajo);
            ver `EscalaDelContrato`. Un servicio no tiene categoría: no se muestra.
          */}
          {!esServicios && categoriaElegida && (
            <EscalaDelContrato
              className="contents"
              categoria={categoriaElegida}
              multiplicador={multiplicadorDiario}
              jornadasDelTipo={jornadasDelTipo}
              valorJornada={formData.dailyRate}
              onValorJornada={(v) => setFormData((p) => ({ ...p, dailyRate: v }))}
              bloqueado={importesBloqueados}
              soloNeto={soloNeto}
              sinBrutoNiNeto
              {...PROPS_IMPORTES_MOVIL}
            />
          )}

          {/*
            AL EDITAR, LA JORNADA GUARDADA MANDA (`conservarJornadaExterna`) hasta que se toque un importe.
            Anclado en el mensual, abrir la solicitud lo calculaba con los meses del calendario —un
            miércoles suelto de noviembre = ¼ de mes— antes de que llegara el tipo «Jornada» (1/22): la
            jornada quedaba ÷ 5,5 y se guardaba así en cada edición (66.686,15 → 12.124,75 → 2.204,50).
            En una solicitud nueva pasa lo mismo si el tipo cuenta jornadas por mes: ahí el mensual es
            jornada × esas jornadas, así que conservar la jornada propuesta ya conserva el mensual.
          */}
          <ImportesDelContrato
            className="contents"
            valorJornada={formData.dailyRate}
            onValorJornada={(v) => setFormData((p) => ({ ...p, dailyRate: v }))}
            conservarJornadaExterna={!!editingUser || !!jornadasDelTipo}
            mesesEq={mesesEq}
            indeterminado={indeterminado}
            jornadas={jornadasDelContrato}
            jornadasDelTipo={jornadasDelTipo}
            diasPorSemanaDelTipo={Number(contratoElegido?.data?.diasPorSemana) || null}
            proporcionNeto={esServicios ? null : proporcionNetoDeCategoria(categoriaElegida)}
            diasSemana={diasSemanaNum}
            bloqueado={importesBloqueados}
            soloNeto={soloNeto}
            resumenTotal={resumenDelTotal}
            textoBloqueado={textoImportesBloqueados}
            ayudaJornada={<AyudaImportes bloqueado={importesBloqueados} esServicios={esServicios} categoria={categoriaElegida?.name} cct={convenioElegido?.externalId} multiplicador={multiplicadorDiario} contrato={contratoElegido?.name} escalaBase={importePorJornadaDeCategoria(categoriaElegida || undefined, 1, jornadasDelTipo)} diferencia={diferenciaContraEscala} />}
            {...PROPS_IMPORTES_MOVIL}
          />
        </div>


        {/* El reemplazo: el bloque compartido con las plantillas de equipo (ver contratacion/BloqueReemplazo). */}
        <BloqueReemplazo
          alcance={alcanceDelContrato}
          activo={formData.isReplacement}
          onActivo={(v) => {
            // Apagar el switch LIMPIA a quién reemplaza y el motivo: una solicitud que dice «no es reemplazo» no lleva un reemplazado adentro.
            setFormData((prev) => ({ ...prev, isReplacement: v, empleado_id_reemplezado: v ? prev.empleado_id_reemplezado : "", replacedUserId: v ? prev.replacedUserId : "", motivoReemplazoId: v ? prev.motivoReemplazoId : "" }));
            if (!v) setReplacedSearchTerm("");
          }}
          motivos={motivos}
          motivoId={formData.motivoReemplazoId}
          onMotivo={(id) => setFormData((prev) => ({ ...prev, motivoReemplazoId: id }))}
          nombreReemplazado={nombreReemplazado}
          onElegirPersona={() => setReemplazoModalOpen(true)}
          onQuitarPersona={() => setFormData((prev) => ({ ...prev, empleado_id_reemplezado: "", replacedUserId: "" }))}
        />

        {/*
          UN COMENTARIO, POR SI HACE FALTA. Opcional, y el único campo de texto libre del formulario.

          Todo lo demás está tipificado —el trámite, el motivo, los días— porque se procesa del otro
          lado. Pero siempre hay algo que no entra en ningún campo («entra recién el 15», «lo pidió
          producción por WhatsApp»), y sin lugar para escribirlo eso viajaba por mensaje aparte y se
          perdía. Mismo control que los «Comentarios Generales» de Confirmar Reporte, en Novedades.

          Vacío está bien: es opcional de verdad, no un obligatorio disfrazado.
        */}
        <AvisosSuperposicion avisos={avisosSuperposicion} />

        <CampoComentarios valor={formData.comentarios} onCambio={(v) => setFormData((prev) => ({ ...prev, comentarios: v }))} />
        </>
        )}
        </fieldset>

        {/*
          VENTANA PARA ELEGIR A LA PERSONA DEL ALTA.

          Mismo formato que «Rol/es Empresa»: lo elegido arriba como badge con X, el buscador debajo y
          la lista con lugar de sobra. El filtro por rol vive ACÁ ADENTRO —era un botón al costado del
          campo que abría una segunda ventana encima de la primera—, porque filtra esta lista y no
          otra cosa.
        */}
        <Modal
          isOpen={personaModalOpen}
          onClose={() => setPersonaModalOpen(false)}
          title="Persona"
          subtitle={formData.fullName ? formData.fullName : "Personas registradas: buscá por nombre, apellido o email"}
          size="lg"
          zIndex={80}
          footer={
            <div className="flex w-full justify-between items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setUserSearchTerm("");
                  setSelectedRoleFilters([]);
                  setSelectedUser(null);
                  setFormData((prev) => ({ ...prev, fullName: "" }));
                }}
                className="text-red-500 hover:text-red-600 font-bold text-sm py-2 px-4 transition-colors"
              >
                Limpiar
              </button>
              <button type="button" onClick={() => setPersonaModalOpen(false)} className="bg-blue-500 text-white px-8 py-2.5 rounded-lg font-bold text-sm shadow-lg shadow-blue-500/20 hover:scale-[1.02] active:scale-[0.98] transition-all">
                Listo
              </button>
            </div>
          }
        >
          <div className="space-y-3">
            {formData.fullName && (
              <div className="flex flex-wrap gap-1.5">
                <span className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800">
                  {formData.fullName}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedUser(null);
                      setUserSearchTerm("");
                      setFormData((prev) => ({ ...prev, fullName: "" }));
                    }}
                    title="Quitar"
                    className="rounded-full hover:bg-blue-200 dark:hover:bg-blue-800/60 p-0.5"
                  >
                    <FontAwesomeIcon icon={faTimes} className="h-2.5 w-2.5" />
                  </button>
                </span>
              </div>
            )}

            <div className="flex gap-2">
              <div className="relative flex-1 group">
                <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-500 transition-colors pointer-events-none">
                  <FontAwesomeIcon icon={faSearch} className="text-sm" />
                </div>
                <input
                  type="text"
                  autoFocus
                  value={userSearchTerm}
                  /* Tipear SÓLO filtra. Antes el texto quedaba como nombre de una ficha nueva; ahora la
                     solicitud es para alguien registrado (ver `personaRegistrada`), y quien no aparece
                     recibe el link de registro. */
                  onChange={(e) => setUserSearchTerm(e.target.value)}
                  autoComplete="off"
                  className="w-full h-12 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-11 pr-4 outline-none focus:ring-2 focus:ring-primary/20 transition-all font-medium text-slate-900 dark:text-white"
                  placeholder="Nombre, apellido o email"
                />
              </div>
              <button type="button" onClick={() => setShowRoleFilterMenu(true)} className={`px-4 h-12 rounded-xl border flex items-center gap-2 transition-all font-bold text-sm shrink-0 ${selectedRoleFilters.length > 0 ? "bg-blue-500 border-blue-500 text-white" : "bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400"}`}>
                <FontAwesomeIcon icon={faFilter} className="text-xs" />
                Rol {selectedRoleFilters.length > 0 && `(${selectedRoleFilters.length})`}
              </button>
            </div>

            {/*
              QUÉ SE ESTÁ FILTRANDO, ESCRITO.

              El botón decía «Rol (1)»: avisaba que había un filtro pero no cuál, así que para saber
              por qué faltaba alguien en la lista había que abrir la otra ventana a mirar. Con los
              roles a la vista se lee de un vistazo, y cada uno se saca por separado desde su X —sin
              tener que entrar a destildarlo—.
            */}
            {selectedRoleFilters.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedRoleFilters.map((rol) => (
                  <span key={rol} className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800">
                    {rol}
                    <button type="button" onClick={() => setSelectedRoleFilters((prev) => prev.filter((r) => r !== rol))} title={`Quitar el filtro ${rol}`} className="rounded-full hover:bg-blue-200 dark:hover:bg-blue-800/60 p-0.5">
                      <FontAwesomeIcon icon={faTimes} className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))}
                {/* Con más de uno, sacarlos de a uno son varios clicks para volver al estado normal. */}
                {selectedRoleFilters.length > 1 && (
                  <button type="button" onClick={() => setSelectedRoleFilters([])} className="text-[11px] font-semibold text-slate-500 hover:text-red-500 transition-colors px-1">
                    Quitar todos
                  </button>
                )}
              </div>
            )}

            {/*
              La lista no filtra por contrato: se dice, y cuántos tienen uno vigente.

              EL TOTAL LO CUENTA EL SERVER y los vigentes son los de las filas que se están mostrando.
              Antes los dos números salían de la lista completa en memoria, que es lo que esta pantalla
              dejó de bajarse; por eso, cuando hay más de los que entran, se dice cuántos se muestran:
              si no, el número verde parecería hablar del total.
            */}
            {personasFiltradas.length > 0 && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {totalPersonas} {totalPersonas === 1 ? "persona" : "personas"}
                {totalPersonas > personasFiltradas.length ? ` · se muestran ${personasFiltradas.length}` : ""} · <span className="font-semibold text-green-600 dark:text-green-400">{conContratoVigente} con contrato vigente</span>. Aparecen todas, tengan contrato o no.
              </p>
            )}

            <div className="max-h-[45vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
              {buscandoPersonas && personasFiltradas.length === 0 ? (
                /* Buscando: NO se dice «no encontramos» todavía. La respuesta la da el server y tarda
                   lo que tarda; anunciar que no existe antes de que conteste es decir algo que no se sabe. */
                <div className="flex items-center justify-center gap-2 px-4 py-8 text-sm text-slate-500">
                  <FontAwesomeIcon icon={faSpinner} className="animate-spin" />
                  Buscando…
                </div>
              ) : personasFiltradas.length === 0 ? (
                /* NO APARECE: lo más probable es que no se haya registrado. Se dice eso, y se le da la
                   salida ahí mismo, en vez de dejarlo buscando variantes del nombre. */
                <div className="space-y-3 px-4 py-6 text-center">
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{userSearchTerm.trim() ? `No encontramos a «${userSearchTerm.trim()}»` : "No hay personas para mostrar"}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Solo aparecen las personas registradas en la plataforma.{" "}
                    {puedeCompartirLink ? "Si todavía no se registró, mandale tu link: cuando se registre, vas a poder elegirla acá." : "Si todavía no se registró, pedile a tu coordinador o a administración el link de registro para mandarle."}
                    {selectedRoleFilters.length > 0 && " También podés probar quitando el filtro de rol."}
                  </p>
                  {puedeCompartirLink && (
                    <button type="button" onClick={copiarLinkDeRegistro} disabled={copiandoLink} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60">
                      <FontAwesomeIcon icon={copiandoLink ? faSpinner : faLink} className={copiandoLink ? "animate-spin" : ""} />
                      Copiar link de registro
                    </button>
                  )}
                </div>
              ) : (
                personasFiltradas.map((u) => {
                  const nombre = `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email;
                  const elegida = selectedUser && String(selectedUser._id) === String(u._id);
                  const contrato = contratoDePersona.get(String(u._id));
                  return (
                    <button key={u._id} type="button" onClick={() => elegirPersona(u)} className={`w-full text-left px-4 py-3 transition-colors flex items-center gap-3 ${elegida ? "bg-blue-50 dark:bg-blue-900/20" : "hover:bg-blue-50 dark:hover:bg-blue-900/20"}`}>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate font-bold text-sm text-slate-900 dark:text-white">{nombre}</span>
                        <span className="truncate text-xs text-slate-500">{u.email}</span>
                      </span>
                      {/* Mismo badge y mismas fechas que la columna de contratos del panel. */}
                      <span className="flex shrink-0 flex-col items-end gap-0.5">
                        {contrato ? (
                          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${contrato.vigente ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"}`}>{contrato.vigente ? "Vigente" : "No vigente"}</span>
                        ) : (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-400">Sin contrato</span>
                        )}
                        {contrato && (
                          <span className="whitespace-nowrap text-[10px] text-slate-400">
                            Alta {contrato.alta} · Baja {contrato.baja}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
            {totalPersonas > personasFiltradas.length && (
              <p className="text-[11px] text-slate-400">
                Se muestran las primeras {personasFiltradas.length} de {totalPersonas}. Afiná la búsqueda o filtrá por rol.
              </p>
            )}
            {/*
              Siempre a la vista, no sólo con la lista vacía: quien no encuentra a alguien entre 50 nombres
              parecidos también tiene que saber por qué.

              Es UN botón que abre su propia ventana, y no el texto con el link al lado. Apretados en un
              renglón de 11px, la explicación y el "Copiar link" se leían como una sola cosa y el link no se
              encontraba. Ahora se ve de lejos y, al abrirlo, primero se explica y después se ofrece el link.
            */}
            {personasFiltradas.length > 0 && (
              <button
                type="button"
                onClick={() => setNoApareceOpen(true)}
                className="flex w-full items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-left transition-colors hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-900/20 dark:hover:bg-blue-900/30"
              >
                <span className="flex items-center gap-2.5">
                  <FontAwesomeIcon icon={faCircleQuestion} className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  <span className="text-sm font-semibold text-blue-700 dark:text-blue-300">¿No aparece? Solo se ven personas registradas</span>
                </span>
                <FontAwesomeIcon icon={faArrowRight} className="h-3.5 w-3.5 shrink-0 text-blue-500" />
              </button>
            )}
          </div>
        </Modal>

        {/* ¿NO APARECE?: por qué, y la salida. Va por encima de la ventana de Persona (zIndex 80). */}
        <Modal isOpen={noApareceOpen} onClose={() => setNoApareceOpen(false)} title="¿No aparece la persona?" size="sm" zIndex={90}>
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              En esta lista <strong>solo están las personas que ya se registraron</strong> en la plataforma. Si alguien no aparece, lo más probable es que todavía no lo haya hecho.
            </p>
            {selectedRoleFilters.length > 0 && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">Tenés un filtro de rol puesto: probá quitándolo antes, puede estar escondiéndola.</p>
            )}
            {puedeCompartirLink ? (
              <>
                <p className="text-sm text-slate-600 dark:text-slate-300">Mandale tu link de registro. Cuando se registre, va a aparecer en esta lista y vas a poder elegirla.</p>
                <button
                  type="button"
                  onClick={async () => {
                    await copiarLinkDeRegistro();
                    // El aviso con el link queda abierto por encima: esta ventana ya cumplió.
                    setNoApareceOpen(false);
                  }}
                  disabled={copiandoLink}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-blue-500/20 hover:bg-blue-700 disabled:opacity-60"
                >
                  <FontAwesomeIcon icon={copiandoLink ? faSpinner : faLink} className={copiandoLink ? "animate-spin" : ""} />
                  Copiar link de registro
                </button>
              </>
            ) : (
              <p className="text-sm text-slate-600 dark:text-slate-300">Pedile el link de registro a tu coordinador o a administración para mandárselo. Cuando se registre, va a aparecer en esta lista.</p>
            )}
          </div>
        </Modal>

        {/* La misma ventana, para a quién reemplaza. La lista es el equipo del proyecto. */}
        <Modal
          isOpen={reemplazoModalOpen}
          onClose={() => setReemplazoModalOpen(false)}
          title="¿A quién reemplaza?"
          subtitle={nombreReemplazado || "Solo el equipo del proyecto elegido"}
          size="lg"
          zIndex={80}
          footer={
            <div className="flex w-full justify-between items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setReplacedSearchTerm("");
                  setFormData((prev) => ({ ...prev, empleado_id_reemplezado: "", replacedUserId: "" }));
                }}
                className="text-red-500 hover:text-red-600 font-bold text-sm py-2 px-4 transition-colors"
              >
                Limpiar
              </button>
              <button type="button" onClick={() => setReemplazoModalOpen(false)} className="bg-blue-500 text-white px-8 py-2.5 rounded-lg font-bold text-sm shadow-lg shadow-blue-500/20 hover:scale-[1.02] active:scale-[0.98] transition-all">
                Listo
              </button>
            </div>
          }
        >
          <div className="space-y-3">
            {nombreReemplazado && (
              <div className="flex flex-wrap gap-1.5">
                <span className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800">
                  {nombreReemplazado}
                  <button type="button" onClick={() => setFormData((prev) => ({ ...prev, empleado_id_reemplezado: "", replacedUserId: "" }))} title="Quitar" className="rounded-full hover:bg-blue-200 dark:hover:bg-blue-800/60 p-0.5">
                    <FontAwesomeIcon icon={faTimes} className="h-2.5 w-2.5" />
                  </button>
                </span>
              </div>
            )}

            <div className="relative group">
              <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-500 transition-colors pointer-events-none">
                <FontAwesomeIcon icon={faSearch} className="text-sm" />
              </div>
              <input
                type="text"
                autoFocus
                value={replacedSearchTerm}
                onChange={(e) => setReplacedSearchTerm(e.target.value)}
                autoComplete="off"
                className="w-full h-12 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-11 pr-4 outline-none focus:ring-2 focus:ring-primary/20 transition-all font-medium text-slate-900 dark:text-white"
                placeholder="Nombre, apellido o email"
              />
            </div>

            <div className="max-h-[45vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
              {candidatosAReemplazar.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-slate-400 italic">{formData.projectIds.length === 0 ? "Elegí primero el proyecto." : "Nadie del proyecto coincide con esa búsqueda."}</div>
              ) : (
                candidatosAReemplazar.slice(0, 50).map((u) => {
                  const nombre = `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email;
                  const elegida = String(formData.replacedUserId) === String(u._id);
                  return (
                    <button
                      key={u._id}
                      type="button"
                      onClick={() => {
                        /*
                          Se guardan LOS DOS identificadores: `empleado_id_reemplezado` es el id
                          numérico que ya usa el contrato, pero solo lo tienen las fichas
                          sincronizadas de FRAME, así que va también el `_id`, que existe siempre.
                        */
                        setFormData((prev) => ({ ...prev, empleado_id_reemplezado: (u.metadata as any)?.id != null ? String((u.metadata as any).id) : "", replacedUserId: String(u._id) }));
                        setReemplazoModalOpen(false);
                      }}
                      className={`w-full text-left px-4 py-3 transition-colors flex flex-col ${elegida ? "bg-blue-50 dark:bg-blue-900/20" : "hover:bg-blue-50 dark:hover:bg-blue-900/20"}`}
                    >
                      <span className="font-bold text-sm text-slate-900 dark:text-white">{nombre}</span>
                      <span className="text-xs text-slate-500">{u.email}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </Modal>

        {/* Rol empresa: misma ventana que en Usuarios —buscador arriba, grilla con lugar para leer—
            porque el catálogo tiene cientos de especialidades. */}
        <ModalOtroRol
          abierto={rolModalOpen}
          onCerrar={() => setRolModalOpen(false)}
          subtitulo={selectedUser ? "El que elijas se le agrega a la ficha de la persona al guardar" : "El oficio con el que la persona trabaja en este proyecto"}
          aviso={
            !proyectoElegido
              ? null
              : rolesAcotadosPorArea && coordinaEnElProyecto
                ? `Como supervisor, sólo los roles de las áreas que supervisás (${areasParaRoles.filter((a) => a.rolesFrame.length > 0).map((a) => a.nombre).join(", ")}). Para otro rol, lo pide quien supervisa esa área o el coordinador del proyecto.`
                : rolesAcotadosPorArea
                  ? `Sólo los roles de las áreas del proyecto (${areasDelProyectoConRoles.filter((a) => a.rolesFrame.length > 0).map((a) => a.nombre).join(", ")}). Tocá para ver cómo sumar otros.`
                  : areasDelProyecto === null
                    ? "Buscando las áreas del proyecto…"
                    : "El proyecto no tiene áreas con roles asignados: se muestran todos. Tocá para ver cómo acotarlos."
          }
          onAviso={() => setInfoRolesOpen(true)}
          busqueda={rolSearchTerm}
          onBusqueda={setRolSearchTerm}
          roles={rolesParaOtro}
          onElegir={(id) => {
            elegirRol(id);
            setRolModalOpen(false);
            setRolSearchTerm("");
          }}
        />

        {/* Qué roles se ofrecen y por qué: las áreas del proyecto y sus roles, y cómo sumar otro. */}
        <Modal isOpen={infoRolesOpen} onClose={() => setInfoRolesOpen(false)} title="Roles empresa que se ofrecen" subtitle={proyectoElegido ? etiquetaProyecto(proyectoElegido) : undefined} size="md" zIndex={95} footer={<div className="flex justify-end"><button type="button" onClick={() => setInfoRolesOpen(false)} className="bg-blue-500 text-white px-6 py-2 rounded-lg font-bold text-sm">Entendido</button></div>}>
          <div className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
            {rolesAcotadosPorArea ? (
              <>
                {coordinaEnElProyecto ? (
                  <p>
                    Como <strong>supervisor</strong>, pedís altas <strong>sólo para las áreas que supervisás</strong> en este proyecto, así que se ofrecen los roles de esas áreas. Para otro rol, la solicitud la pide quien supervisa esa área o el coordinador del proyecto.
                  </p>
                ) : (
                  <p>
                    En este proyecto se ofrecen <strong>sólo los roles empresa de las áreas que tiene asociadas</strong>. Es para no mezclar oficios con áreas y turnos donde nunca trabajarían.
                  </p>
                )}
                <ul className="space-y-1.5">
                  {areasParaRoles.map((a) => (
                    <li key={a.areaId} className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2">
                      <p className="font-semibold text-slate-800 dark:text-slate-100">
                        {a.nombre} <span className="font-normal text-slate-400">({a.rolesFrame.length} {a.rolesFrame.length === 1 ? "rol" : "roles"})</span>
                      </p>
                      {a.rolesFrame.length > 0 ? (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{a.rolesFrame.map((id) => roleFrames.find((rf) => rf._id === id)?.name || "").filter(Boolean).sort((x, y) => x.localeCompare(y, "es")).join(" · ")}</p>
                      ) : (
                        <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5">Esta área no tiene roles asignados todavía.</p>
                      )}
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  ¿Falta un rol? Dos caminos: <strong>dar de alta en el proyecto el área</strong> donde trabaja ese rol (Proyecto › Áreas y turnos), o <strong>agregar el rol a una de estas áreas</strong> (Admin › Usuarios › Áreas › Editar).
                </p>
              </>
            ) : (
              <>
                <p>
                  Este proyecto {areasDelProyecto && areasDelProyecto.length > 0 ? "tiene áreas, pero ninguna tiene roles empresa asignados" : "no tiene áreas asociadas"}, así que se muestran <strong>todos</strong> los roles empresa.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Para acotar la lista: asociá al proyecto las áreas donde trabaja su gente (Proyecto › Áreas y turnos) y asignale a cada área sus roles (Admin › Usuarios › Áreas › Editar).</p>
              </>
            )}
          </div>
        </Modal>

        {/* Motivo del reemplazo: es «Configurar Ausencia» de Novedades con otro título, porque acá lo
            que se declara es por qué falta el que se reemplaza. Misma lista, mismo control. */}
        {/* Elegir el convenio: sólo los que la empleadora tiene registrados ante ARCA. */}
        <Modal
          isOpen={convenioModalOpen}
          onClose={() => setConvenioModalOpen(false)}
          title="Convenio"
          subtitle="Define qué categorías se pueden elegir"
          size="md"
          zIndex={80}
          footer={
            <div className="flex w-full justify-end items-center gap-3">
              <button type="button" onClick={() => setConvenioModalOpen(false)} className="bg-blue-500 text-white px-8 py-2.5 rounded-lg font-bold text-sm shadow-lg shadow-blue-500/20 hover:scale-[1.02] active:scale-[0.98] transition-all">
                Listo
              </button>
            </div>
          }
        >
          <div className="grid grid-cols-1 gap-2 py-2">
            {conveniosDisponibles.map((c) => {
              const elegido = c.externalId === convenioCct;
              return (
                <button
                  key={c.externalId}
                  type="button"
                  onClick={() => {
                    setFormData((prev) => ({ ...prev, convenioId: convenioPorCct.get(c.externalId)?._id || "" }));
                    setAvisoCascada("");
                    setConvenioModalOpen(false);
                  }}
                  aria-pressed={elegido}
                  className={`flex items-center gap-3 rounded-lg border p-3 text-left transition-all ${elegido ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-700 dark:bg-blue-900/20 dark:text-blue-400" : "border-slate-100 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"}`}
                >
                  <div className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${elegido ? "border-blue-600" : "border-slate-300 dark:border-slate-600"}`}>{elegido && <div className="h-2.5 w-2.5 rounded-full bg-blue-600" />}</div>
                  <span className="font-mono text-xs text-blue-600 dark:text-blue-400">{c.externalId}</span>
                  <span className="flex-1 truncate text-sm font-medium">{c.name}</span>
                  {/* Cuántas categorías tiene: es lo que anticipa si elegirlo va a servir de algo. */}
                  <span className="shrink-0 text-[10px] text-slate-400">{c.cantidadCategorias} cat.</span>
                </button>
              );
            })}
          </div>
        </Modal>

        {/*
          La categoría: la ventana compartida con las plantillas de equipo (ver contratacion/SelectorCategoria):
          buscador por nombre y por código, el nivel de cada una, «ver todas las de este convenio» y la escala.
          Ofrece el cruce rol empresa ∩ convenio, con la misma regla que el escritorio (`categoriasOfrecidas`).
        */}
        <ModalCategoria
          abierto={categoriaModalOpen}
          onCerrar={() => setCategoriaModalOpen(false)}
          subtitulo={convenioElegido ? `Del convenio ${convenioElegido.externalId}` : undefined}
          oferta={{ documentos: categoriasDisponibles, nivelDe: nivelDeCategoria, nivelesDe: nivelesDeCategoria, rolNoTieneCategoriasDelConvenio, rolNoTieneCategoriasDeLaValoracion, ocultasPorValoracion }}
          verTodasDelConvenio={verTodasDelConvenio}
          onVerTodasDelConvenio={() => setVerTodasDelConvenio(true)}
          categoriaId={formData.categoriaSatId}
          onElegir={elegirCategoria}
        />

        {/* El tipo de contrato: la ventana compartida con las plantillas de equipo (ver contratacion/SelectorTipoContrato). */}
        <ModalTipoContrato abierto={contratoModalOpen} onCerrar={() => setContratoModalOpen(false)} contratos={contratosElegibles} contratoId={formData.contratoId} tramitePorContrato={tramitePorContrato} estados={impositivos} onElegir={(id) => {
            tipoElegidoAMano.current = true;
            elegirTipoContrato(id);
          }} />

        {/*
          Elegir el proyecto, cuando hay más de uno.

          Una solicitud es de UN proyecto: cada uno tiene su contrato, sus fechas, su categoría y su
          empleadora, y todo eso se carga una sola vez en este formulario. Por eso es una lista de
          opciones excluyentes y elegir una cierra la ventana.
        */}
        {/* La ventana para elegir el proyecto la trae `SelectorDeProyecto`. */}


        {/* Filtro por rol de la lista de personas. Se abre desde la ventana de arriba, así que va por
            encima de ella. */}
        <Modal
          isOpen={showRoleFilterMenu}
          onClose={() => setShowRoleFilterMenu(false)}
          title="Filtrar por Rol"
          size="md"
          zIndex={90}
          footer={
            <div className="flex w-full justify-between items-center gap-3">
              <button type="button" onClick={() => setSelectedRoleFilters([])} className="text-red-500 hover:text-red-600 font-bold text-sm py-2 px-4 transition-colors">
                Limpiar Filtros
              </button>
              <button type="button" onClick={() => setShowRoleFilterMenu(false)} className="bg-blue-500 text-white px-8 py-2.5 rounded-lg font-bold text-sm shadow-lg shadow-blue-500/20 hover:scale-[1.02] active:scale-[0.98] transition-all">
                Listo
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <p className="text-slate-500 dark:text-slate-400 text-sm leading-relaxed">Seleccioná uno o más roles para acotar la lista de personas.</p>
            <div className="space-y-1 max-h-[50vh] overflow-y-auto pr-2 custom-scrollbar">
              {/*
                Los roles CON gente arriba y activos; los que no tienen a nadie quedan abajo y
                apagados. Se dejan a la vista —y no se esconden— porque «no está en la lista» se lee
                como que el rol no existe, y lo que pasa es otra cosa: existe y no lo tiene nadie.
              */}
              {[...roleFrames]
                .sort((a, b) => (personasPorRol.get(b.name) || 0) - (personasPorRol.get(a.name) || 0) || a.name.localeCompare(b.name, "es", { sensitivity: "base" }))
                .map((rf) => {
                  const isSelected = selectedRoleFilters.includes(rf.name);
                  const cantidad = personasPorRol.get(rf.name) || 0;
                  const sinGente = cantidad === 0;
                  return (
                    <div key={rf._id} className={`flex items-center justify-between gap-3 py-3 border-b border-slate-100 dark:border-slate-800/50 last:border-0 group ${sinGente ? "opacity-40" : ""}`}>
                      <span className={`text-sm font-semibold text-slate-700 dark:text-slate-200 ${sinGente ? "" : "group-hover:text-blue-500"} transition-colors`}>
                        {rf.name} <span className="font-normal text-slate-400">({cantidad})</span>
                      </span>
                      <button
                        type="button"
                        disabled={sinGente}
                        title={sinGente ? "Nadie tiene este rol: filtrar por él dejaría la lista vacía" : undefined}
                        onClick={() => {
                          if (isSelected) setSelectedRoleFilters((prev) => prev.filter((r) => r !== rf.name));
                          else setSelectedRoleFilters((prev) => [...prev, rf.name]);
                        }}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-all duration-300 focus:outline-none disabled:cursor-not-allowed ${isSelected ? "bg-blue-500 shadow-inner" : "bg-slate-200 dark:bg-slate-700"}`}
                      >
                        <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-md transition-transform duration-300 ${isSelected ? "translate-x-6" : "translate-x-1"}`} />
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        </Modal>
      </div>
    </Modal>
  );
};
