import React, { useEffect, useState, useMemo, useRef } from 'react';
import { bandejaPorClave } from '../config/bandejasContratacion';
import { valoracionesDeCategoria } from '@compartido/valoracionesDeCategoria';
import { diferenciasConElEquipo, firmaDeAreas, horarioAlElegirTurno, queActualizarDelEquipo } from '@compartido/configDelEquipo';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import axios from '../api/axiosConfig';
import { projectsAPI, Project, AreaShiftMembersResponse } from '../api/projects';
import { claveAreaTurno, claveFilaArea, sedeDe, sedeDeLaFila, sedeEnArea, sedeParaGuardar, sedePrincipalDe, turnoValeEnSede } from '@compartido/areaTurno';
import { conHorarioDelProyecto, horarioDelTurno, textoHorarioTurno } from '@compartido/horarioTurno';
import { usersAPI, User, Contract } from '../api/users';
import { useAuthStore } from '../stores/authStore';
import { sweetAlert } from '../utils/sweetAlert';

import { PageLayout } from '../components/ui/PageLayout';
import { LoadingSpinner } from '../components/ui/LoadingSpinner';
import { EmptyState } from '../components/ui/EmptyState';
import { UserCard } from '../components/users/UserCard';
import { Modal } from '../components/ui/Modal';
import { AreaTurnoDeOtroProyectoModal } from '../components/team/AreaTurnoDeOtroProyectoModal';
import { SelectorBadges } from '../components/ui/SelectorBadges';
import { InfoModal } from '../components/ui/InfoModal';
import { SearchAndFilters } from '../components/ui/SearchAndFilters';

import { getHelp } from '../data/help/helpContent';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faRotateRight, faUsers, faSearch, faFilter, faTrash, faBriefcase, faClock, faGrip, faTable, faPlus, faEdit, faIdCard, faUmbrellaBeach, faClipboardList, faUserTie, faLayerGroup, faUserShield, faLock, faUserGraduate, faBuilding, faFileContract, faInfoCircle, faTriangleExclamation, faChevronDown, faXmark, faChevronLeft, faChevronRight, faSitemap, faCommentDots , faSpinner, faCheck } from '@fortawesome/free-solid-svg-icons';
import { vacationsAPI, VacationRequest } from '../api/vacations';
import { TeamSolicitudesTab } from '../components/team/TeamSolicitudesTab';
import { TeamVacacionesTab } from '../components/team/TeamVacacionesTab';
import { TeamCoordinadoresTab } from '../components/team/TeamCoordinadoresTab';
import { TeamJerarquiaTab } from '../components/team/TeamJerarquiaTab';
import { EmployeeContractsModal } from '../components/team/EmployeeContractsModal';
import { MiembroElegible, SelectorMiembroModal } from '../components/team/SelectorMiembroModal';
import { DiasDeTrabajo, faltaDefinirDias, DIAS_SEMANA, semanaDelTipoDeContrato } from '../components/contratos/DiasDeTrabajo';
import { JornadasSolicitud } from '../components/contratacion/JornadasSolicitud';
import { ImportesDelContrato } from '../components/contratacion/ImportesDelContrato';
import { SelectorHora } from '../components/contratacion/SelectorHora';
import { horarioDentroDelTurno, horasDelHorario, sumarMinutos } from '../utils/horario';
import { numeroALetras } from '../utils/numeroALetras';
import { avisoIndeterminado, erroresDeJornadas, fechasDelCalendario, hayAjuste, sueldosDelContrato, jornadasCalculadasDelPedido, jornadasFijadasPorElTipo, mesesEquivalentes, periodoDeCalculo } from '../utils/jornadas';
import { CustomMultiDatePicker } from '../apps/mobile/src/components/CustomMultiDatePicker';
import { EstadoBadge, EstadoSecundarioBadge, estadoLabel, claveEstado } from '../components/EstadoSelect';
import { noPoseeCuit } from '../components/contratos/ConstanciaBulk';
import { estadoImpositivoDelContrato, formatDate as fechaDDMMAAAA } from '../components/team/ContractCard';
import { esContratoVigente, getContratoActivo, hoyISO } from '../utils/contratoVigencia';
import { copiaParaOtroProyecto } from '../utils/copiaContratoVigente';
import { useColorDeEstado } from '../components/EstadoSelect';
import { CampoTipoContrato, ModalTipoContrato } from '../components/contratos/ModalTipoContrato';
import { contratoFrameAPI, ContratoFrameItem, plantillaEsDeContrato, plantillaActivaParaFiltrar } from '../api/contratosFrame';
import { activityLogTypesAPI, RequestConfig } from '../api/requestConfig';
import { TipoImpositivo, esTipoImpositivo, estadosImpositivos, estadoImpositivoDePlantilla, estadoImpositivoPorTipo, tipoImpositivoDeContrato } from '../utils/tramiteImpositivo';
// «Coordinador» pasó a ser un permiso (cargar novedades), no el nombre de un rol. Ver ese módulo.
import { coordinaAreas, PROJECT_COORDINATOR, PROJECT_SUPERVISOR } from '../utils/permisosMobile';
import { contratosAPI, ContratoItem, tiposDeContratoActivos } from '../api/contratos';
import { formasPagoAPI, FormaPagoItem } from '../api/formasPago';
import { claveCacheCatalogo } from '../api/simpleCatalog';
import { formasDelTipo, rechazoPorDatosBancarios } from '@compartido/formasPago';
import { releasesAPI, Release } from '../api/release';
import { companiesAPI, Company } from '../api/companies';
import { CampoPuestoConDefaultDelServer } from '../components/contratos/CampoPuestoDesempenado';
import { createSimpleCatalogApi, SimpleCatalogItem } from '../api/simpleCatalog';
import { Area, areasAPI } from '../api/areas';
import { userProjectsAPI } from '../api/userProjects';
import { shiftsAPI, Shift } from '../api/shifts';
// Los días de un turno en texto («Lun a Vie»), dichos igual que en la app y en Jerarquía.
import { textoDeDias } from '../utils/jerarquiaTurnos';
import { clientsAPI } from '../api/clients';
import { infoAPI, InfoItem } from '../api/info';
import { categoriaSatAPI, CategoriaSatItem } from '../api/categoriasSat';
import { roleFrameAPI, RoleFrameItem } from '../api/roleFrames';
import { fuzzyMatch } from '../utils/searchHelpers';
// La cadena empleadora → convenio → categoría vive acá, compartida con la solicitud del móvil.
import { categoriaPorDefecto, categoriasOfrecidas, codigosDeConveniosDeLaEmpleadora, codigosDeConveniosDelProyecto, conveniosOfrecidos, proporcionNetoDeCategoria, importePorJornadaDeCategoria } from '../utils/seleccionConvenioCategoria';
import { tramiteSinConvenioNiCategoria } from '@compartido/tramiteSinEscala';
import { ChipValoracion, idValoracionDe, useValoraciones, useValoracionDelProyecto } from '../components/proyectos/ChipValoracion';
import { SelectorCategoria, ModalCategorias } from '../components/contratos/SelectorCategoria';
import { valoracionParaRol, excepcionDelRol } from '@compartido/valoracionPorRol';
import { sedeElegida, sedesDelContrato } from '../utils/sedesProyecto';
import { cachedFetch } from '../utils/refCache';
import { BotonOrden, useOrden } from '../components/ui/OrdenTabla';
import { usePuedeAbrir } from '../hooks/usePuedeAbrir';
import { reglaDelAlta, useAltaEnFechas } from '../hooks/useContratoEnFechas';
import { ContratoDeLaPersona } from '../components/contratos/ContratoDeLaPersona';
import { LinkSiPuede } from '../components/LinkSiPuede';
import { TablaConEncabezadoFijo } from '../components/ui/TablaConEncabezadoFijo';
import { traerTodas, useTodasLasFilas } from '../components/ui/useTodasLasFilas';
import { NombreArca, estadoNombreArca } from '../components/arca/NombreArca';
import { SugerenciaEscalera } from '../components/contratos/SugerenciaEscalera';
import { useSugerenciaEscalera } from '../hooks/useSugerenciaEscalera';
import { usePrecargaEscalera } from '../hooks/usePrecargaEscalera';
import { leerConfigEscalera, useConfigEscalera } from '../hooks/useConfigEscalera';
import { AvisoPeriodoDePrueba, esTipoAPrueba } from '../components/contratos/AvisoPeriodoDePrueba';
import { pruebasPrendidas } from '@compartido/escaleraContratacion';

const HELP_KEY = 'projectTeam' as const;

/*
  EL VÍNCULO DE LA PERSONA CON EL PROYECTO ABIERTO.
*/
function vinculoConElProyecto(user: any, projectId?: string): any {
  return (user?.metadata?.projects || []).find((p: any) => {
    const pId = p?.projectId;
    return String(typeof pId === 'object' ? pId?._id : pId) === String(projectId);
  });
}

/*
  EL CONTRATO QUE RIGE DE UNA FILA DE LA TABLA.

  La tabla muestra UNO de los contratos de cada persona: el que rige hoy. Antes llegaban los 22 de
  promedio que tiene cada una para elegirlo acá —354 contratos completos para dibujar 25 filas— y
  esa era la mayor parte de lo que tardaba la pantalla en cargar.

  Ahora lo elige el server (`?teamTable=true`, con la misma regla que `getContratoActivo`) y lo manda
  en `lastContract`. El cálculo local queda de respaldo para las pantallas que traen al usuario
  completo —el wizard, el detalle— donde sí viaja el historial.
*/
function contratoQueRige(user: any, projectId?: string): any {
  if (user?.lastContract !== undefined) return user.lastContract;
  return getContratoActivo(vinculoConElProyecto(user, projectId)?.contracts as any[]);
}

/**
 * La POSICIÓN del contrato que rige en los contratos de la persona en el proyecto (los contratos no
 * tienen `_id`). La manda el server con la tabla (`lastContractIndex`); si vino el historial, se busca
 * ahí. `null` = no se sabe, y entonces no se ofrece renovar: precargaría otro contrato.
 */
function indiceDelContratoQueRige(user: any, projectId?: string): number | null {
  if (typeof user?.lastContractIndex === 'number') return user.lastContractIndex >= 0 ? user.lastContractIndex : null;
  const contratos = (vinculoConElProyecto(user, projectId)?.contracts as any[]) || [];
  const i = contratos.indexOf(contratoQueRige(user, projectId));
  return i >= 0 ? i : null;
}

/** Cuántos contratos tiene la persona en el proyecto: lo cuenta el server, o el array si vino. */
function cantidadDeContratos(user: any, projectId?: string): number {
  if (typeof user?.contractCount === 'number') return user.contractCount;
  // Sin las lápidas de los contratos anulados (etapa 2b).
  return (vinculoConElProyecto(user, projectId)?.contracts || []).filter((c: any) => c?.estadoContrato !== 'ANULADO').length;
}

// Formatea una fecha de contrato (ISO "YYYY-MM-DD...") a d/m/yyyy sin corrimiento de zona horaria.
/** Lo que decide la regla del alta vigente en un contrato: tipo, fechas y empresa (ver el wizard). */
function claveDeAlta(c: any): string {
  const dia = (v: unknown) => String(v || '').slice(0, 10);
  return JSON.stringify([String(c?.contrato_id || ''), dia(c?.fecha_alta_contrato), dia(c?.fecha_baja_contrato), String(c?.empresaContratoId || ''), [...(c?.fechas_trabajadas || [])].map(dia).sort()]);
}

function formatContractDate(d?: string): string {
  if (!d) return '—';
  const iso = String(d).substring(0, 10);
  const parts = iso.split('-');
  if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
    return `${Number(parts[2])}/${Number(parts[1])}/${parts[0]}`;
  }
  const dt = new Date(d);
  return isNaN(dt.getTime()) ? '—' : dt.toLocaleDateString();
}

/**
 * EL ÚLTIMO CONTRATO DE LA PERSONA EN OTRO PROYECTO, para quien no tiene ninguno en éste (el
 * coordinador del proyecto, alguien asignado a mano). Lo manda el server (`contratoEnOtroProyecto`):
 * el que rige hoy en cualquier lado o, si no hay vigente, el más reciente. Va rotulado con su proyecto
 * para que no se lea como un contrato de este equipo.
 */
/**
 * A QUÉ PROYECTO ESTÁ ATADO EL CONTRATO: un tag con el nombre del proyecto, en todos los contratos. Si el
 * contrato entró con «Agregar con contrato vigente» es una copia del de otro proyecto y el tag lleva el
 * nombre de aquel, en ámbar; si nació acá, el de este proyecto, en gris.
 */
const BadgeContratoDe: React.FC<{ contrato: { origenContrato?: { nombre_proyecto?: string } | null } | null | undefined; proyectoActual?: string }> = ({ contrato, proyectoActual }) => {
  const origen = contrato?.origenContrato?.nombre_proyecto;
  const nombre = origen || proyectoActual;
  if (!nombre) return null;
  const clases = origen
    ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 border-amber-300/60 dark:border-amber-700/60"
    : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300 border-gray-300/60 dark:border-gray-600/60";
  return (
    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] uppercase font-bold w-fit border ${clases}`} title={origen ? `Entró con el contrato vigente que tiene en ${origen}: este contrato es una copia de aquel.` : `Contrato de este proyecto (${nombre}).`}>
      <FontAwesomeIcon icon={faBriefcase} className="h-2.5 w-2.5" />
      {nombre}
    </span>
  );
};

const ContratoDeOtroProyecto: React.FC<{ contrato: { nombre_contrato?: string | null; nombre_proyecto?: string | null; fecha_alta_contrato?: string; fecha_baja_contrato?: string }; conNombre?: boolean }> = ({ contrato, conNombre = false }) => {
  const vigente = esContratoVigente(contrato as any);
  return (
    <div className="flex flex-col gap-1 text-xs text-gray-600 dark:text-gray-400 whitespace-nowrap" title="No tiene contrato en este proyecto: es su último contrato en otro">
      {conNombre && <span className="text-gray-700 dark:text-gray-300">{contrato.nombre_contrato || 'Contrato'}</span>}
      <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] uppercase font-bold w-fit ${vigente ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'}`}>{vigente ? 'VIGENTE' : 'NO VIGENTE'}</span>
      <span>
        <span className="text-gray-400">Alta:</span> {formatContractDate(contrato.fecha_alta_contrato)}
      </span>
      <span>
        <span className="text-gray-400">Baja:</span> {contrato.fecha_baja_contrato ? formatContractDate(contrato.fecha_baja_contrato) : '—'}
      </span>
      {/* Un badge, no una nota en cursiva: tiene que saltar a la vista que este contrato NO es de este proyecto. */}
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] uppercase font-bold w-fit bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 border border-amber-300/60 dark:border-amber-700/60" title={`Contrato de otro proyecto${contrato.nombre_proyecto ? `: ${contrato.nombre_proyecto}` : ''}. No pertenece a este equipo.`}>
        <FontAwesomeIcon icon={faBriefcase} className="h-2.5 w-2.5" />
        {contrato.nombre_proyecto || 'Otro proyecto'}
      </span>
    </div>
  );
};

/*
  Se filtra por lo que la persona PUEDE HACER en la app, no por cómo se llama su rol.

  Antes el valor viajaba como `roleName=mobile-<value>` y matcheaba el nombre completo del rol
  tolerando el separador ("Mobile-Coordinador", "Mobile Coordinador", …). Esos dos roles dejaron de
  ser fijos: cualquiera puede armar los suyos y llamarlos como quiera, así que buscar por nombre
  vaciaba el filtro sin decir por qué. Lo que se quiere separar es quién carga las novedades del
  equipo, y eso es un permiso.
*/
/*
  Rol/es, con los nombres de negocio (15/11/2026): Supervisor/es (capacidad `project_coordinator:eligible`),
  Coordinador/es (`project_supervisor:eligible`; los nombres están cruzados, ver `utils/permisosMobile`) y
  Colaboradores, que son los que no tienen ninguna de las dos.
*/
const MOBILE_ROLE_OPTIONS = [
  { value: 'supervisor', label: 'Supervisor/es' },
  { value: 'coordinador', label: 'Coordinador/es' },
  { value: 'colaborador', label: 'Colaboradores' },
];


/**
 * ABRIR EL WIZARD DE CONTRATACIÓN DESDE OTRA PANTALLA, sin mudarse a Gestionar Equipo.
 *
 * «Editar para Aprobar» de Solicitudes abría esta pantalla entera para que la persona volviera a
 * buscar la solicitud y tocara el mismo botón por segunda vez. Ahora Solicitudes monta esta misma
 * pantalla en modo «sólo aprobación»: se dibujan únicamente sus modales y el wizard se abre solo,
 * arriba de Solicitudes.
 *
 * Por qué montar la PANTALLA y no un componente propio: el wizard son ~1400 líneas de JSX sobre
 * cuarenta piezas de estado de acá (catálogos, el proyecto, el equipo, los cálculos de jornadas).
 * Sacarlo a un archivo es un refactor que vale la pena hacer, pero aparte y con tiempo de probarlo;
 * duplicarlo para esta pantalla sería garantizar que las dos versiones se separen. Esto no mueve
 * una línea de esa lógica: sólo elige qué se dibuja.
 */
export interface AprobacionEnModal {
  projectId: string;
  /** La solicitud a aprobar. Es también el id del usuario-solicitud, que es lo que el wizard recibe. */
  solicitudId: string;
  /**
   * Una solicitud YA APROBADA no se aprueba de nuevo: se corrige el contrato que creó. Con esto el
   * modal abre ESE contrato en el mismo formulario, en vez de arrancar una aprobación.
   */
  editarContrato?: { userId: string; contractIndex: number };
  /**
   * RENOVAR un contrato vencido, desde la pantalla de Renovaciones: el mismo modal «Renovar contrato»
   * del equipo (el vencido precargado, las fechas vacías), sin salir de esa pantalla. `solicitudId` va vacío.
   */
  renovarContrato?: { userId: string; contractIndex: number };
  onCerrar: () => void;
  /** Se guardó: la solicitud quedó aprobada, o el contrato corregido. `destino`: al aprobar, la bandeja a la que fue el contrato. */
  onAprobada: (destino?: string) => void;
  /** Rechazar la solicitud desde «Editar y Aprobar» (pide el motivo). Sin esto no hay botón «Rechazar». */
  onRechazar?: () => void | Promise<void>;
}

/** A dónde lleva «Contratos» desde el equipo de un proyecto: la bandeja de trabajo, filtrada por él. */
const RUTA_TRAMITE_IMPOSITIVO = bandejaPorClave('tramite-impositivo').ruta;

export const ProjectTeamPage: React.FC<{ soloAprobacion?: AprobacionEnModal }> = ({ soloAprobacion }) => {
  const { projectId: projectIdDeLaUrl } = useParams<{ projectId: string }>();
  // En modo «sólo aprobación» no hay URL de proyecto: lo dice quien abre el modal.
  const projectId = soloAprobacion?.projectId || projectIdDeLaUrl;
  const navigate = useNavigate();
  const puedeAbrir = usePuedeAbrir();
  const location = useLocation();
  const { token } = useAuthStore();

  // Help
  // Help
  const [openInfo, setOpenInfo] = useState(false);
  const [openCoordinadoresInfo, setOpenCoordinadoresInfo] = useState(false);
  const [openCoordCountInfo, setOpenCoordCountInfo] = useState(false);
  const helpEntry = getHelp(HELP_KEY);

  // Data
  const [project, setProject] = useState<Project | null>(null);
  // Sólo para el tag: el filtro de categorías usa el id, que ya viene en el proyecto.
  const valoraciones = useValoraciones();
  const valoracionDelProyecto = useValoracionDelProyecto(project, valoraciones);
  const tagValoracion = valoracionDelProyecto ? <ChipValoracion nombre={valoracionDelProyecto.nombre} color={valoracionDelProyecto.color} manual={project?.valoracionManual} /> : null;
  const [allUsers, setAllUsers] = useState<User[]>([]);

  // --- Paginación server-side del Equipo (misma lógica que Usuarios) ---
  // allUsers = equipo completo pero liviano (para Coordinadores/contadores/lookups).
  // teamRows = página actual con datos completos que se muestra en la tabla.
  const TEAM_PAGE_SIZE = 25;
  const [teamRows, setTeamRows] = useState<User[]>([]);
  const [teamPage, setTeamPage] = useState(1);
  const [teamTotal, setTeamTotal] = useState(0);
  const [teamTotalPages, setTeamTotalPages] = useState(1);
  const [teamFetching, setTeamFetching] = useState(false);
  /*
    LOS TÍTULOS DE LA TABLA DEL EQUIPO, FIJOS DEBAJO DE LAS PESTAÑAS. La barra de pestañas (Equipo,
    Supervisores…) es sticky en 144px y tapaba el encabezado fijo de la tabla, que se pegaba a la
    altura del encabezado de la página. Se mide la barra (cambia de alto si las pestañas pasan a dos
    renglones) y el encabezado de la tabla se pega justo debajo.

    LA BARRA SE PEGA DONDE TERMINA EL ENCABEZADO (29/11/2026, «el tab tapa el header en el sticky»): estaba fija en
    144px, y el encabezado de un proyecto con cliente y sedes (la fila «La Nación · LN+ · La corte» arriba del
    título) es más alto: la barra se le metía encima y cortaba el título. Ahora lee el alto que mide `PageLayout`
    (`--wp-sticky-top-pagina`), y la tabla se pega debajo de los dos.
  */
  const [altoBarraTabs, setAltoBarraTabs] = useState(0);
  const observadorBarraTabs = useRef<ResizeObserver | null>(null);
  const barraTabsRef = React.useCallback((el: HTMLDivElement | null) => {
    observadorBarraTabs.current?.disconnect();
    observadorBarraTabs.current = null;
    if (!el) return;
    const medir = () => setAltoBarraTabs(el.getBoundingClientRect().height);
    medir();
    observadorBarraTabs.current = new ResizeObserver(medir);
    observadorBarraTabs.current.observe(el);
  }, []);
  const teamReqIdRef = React.useRef(0);
  const [candidateUsers, setCandidateUsers] = useState<User[]>([]);
  const [searchingCandidates, setSearchingCandidates] = useState(false);
  // Paginación server-side del listado de candidatos (Agregar Miembros).
  const CAND_PAGE_SIZE = 25;
  const [candPage, setCandPage] = useState(1);
  const [candTotal, setCandTotal] = useState(0);
  const [candTotalPages, setCandTotalPages] = useState(1);
  const candReqIdRef = React.useRef(0);
  const [loading, setLoading] = useState(true);
  const [teamConfig, setTeamConfig] = useState<any[]>([]);
  // Personas por área+turno exacto ("areaId::shiftId" → cantidad). Viene del server porque el
  // equipo se lista paginado y acá solo tenemos la página actual.
  const [areaShiftCounts, setAreaShiftCounts] = useState<Record<string, number>>({});
  // Quiénes son, por combinación: permite totalizar un área sin repetir a quien está en varios turnos.
  const [areaShiftUserIds, setAreaShiftUserIds] = useState<Record<string, string[]>>({});
  // Detalle (modal) de las personas de un área+turno: qué combinación se está viendo y sus filas.
  // `shift` en null = el área, acotada a los turnos de `shifts` (los que coordina esa persona).
  const [viewingAreaShift, setViewingAreaShift] = useState<{ areaId: string; areaName: string; shift: any | null; shifts?: any[] } | null>(null);
  const [areaShiftMembers, setAreaShiftMembers] = useState<AreaShiftMembersResponse | null>(null);
  const [loadingAreaShiftMembers, setLoadingAreaShiftMembers] = useState(false);
  const [vacations, setVacations] = useState<VacationRequest[]>([]);
  const [allAreas, setAllAreas] = useState<Area[]>([]);
  const [allClients, setAllClients] = useState<any[]>([]);
  const [allProjects, setAllProjects] = useState<Project[]>([]);
  const [allSedes, setAllSedes] = useState<InfoItem[]>([]);
  // Catálogo REAL de Categorías (aplanado desde `categorias` + `convenio-grupos`, el mismo que
  // consume el TXT de ARCA). OJO: NO usar infoAPI.listByType("categoria-sat") → esa colección está vacía.
  const [allCategoriasSat, setAllCategoriasSat] = useState<CategoriaSatItem[]>([]);
  // Catálogo de Convenios: solo para traducir los `convenioIds` de la empresa (que son refs) al
  // código de CCT ("0634/11") con el que se filtra qué categorías puede elegir el contrato.
  const [allConvenios, setAllConvenios] = useState<SimpleCatalogItem[]>([]);
  const [allEstados, setAllEstados] = useState<InfoItem[]>([]);
  const [allTiposContrato, setAllTiposContrato] = useState<InfoItem[]>([]);
  const [allRoleFrames, setAllRoleFrames] = useState<RoleFrameItem[]>([]);
  /*
    LOS MOTIVOS DEL REEMPLAZO (pedido del 26/10/2026), en Agregar, Configurar y Renovar miembro. Son los
    de Novedades (`request-config`), con el mismo filtro que la app: activos y sin «horas extra».
  */
  const [motivosReemplazo, setMotivosReemplazo] = useState<RequestConfig[]>([]);
  useEffect(() => {
    activityLogTypesAPI
      .getAll()
      .then((tipos) => setMotivosReemplazo(tipos.filter((t) => t.isActive && !t.name.toLowerCase().includes('horas extra'))))
      .catch(() => setMotivosReemplazo([]));
  }, []);
  // Contratos (tipo real: jornadas/multiplicador/tiempo indeterminado) — lo que elige el wizard como
  // "Tipo de Contrato". Cada uno resuelve a una Plantilla (`contratoFrames`) para generar el PDF.
  const [contratos, setContratos] = useState<ContratoItem[]>([]);
  // Configuración → Formas de pago: para saber con cuáles paga el tipo de contrato elegido (`formasDelTipo`).
  const [formasPago, setFormasPago] = useState<FormaPagoItem[]>([]);
  const [allShifts, setAllShifts] = useState<Shift[]>([]);
  const [userLookup, setUserLookup] = useState<Map<number | string, string>>(new Map());

  // Filters
  const [searchTerm, setSearchTerm] = useState(''); // For Disponibles (Modal)
  const [filterRole, setFilterRole] = useState(''); // Filter by Role
  const [filterRoleFrame, setFilterRoleFrame] = useState(''); // Filter by Role Frame
  const [filterProject, setFilterProject] = useState(''); // Filter by Project
  // Tipos de contrato (29/11/2026, pedido del usuario): varios a la vez, por el nombre que muestra la columna «Contrato».
  const [filterTiposContrato, setFilterTiposContrato] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false); // Toggle filters UI
  const [searchTermTeam, setSearchTermTeam] = useState(''); // For Equipo Actual
  const [filterUserStatus, setFilterUserStatus] = useState<string>('');
  const [filterVigencia, setFilterVigencia] = useState<string>(''); // "" | "vigente" | "novigente" (client-side sobre la página)
  const [filterTipoContrato, setFilterTipoContrato] = useState<string>(''); // nombre_contrato (client-side sobre la página)
  const [filterAreaTurno, setFilterAreaTurno] = useState<string>(''); // "" | "__none__" | "areaId::shiftId" (client-side sobre la página)
  const [filterEstadoContrato, setFilterEstadoContrato] = useState<string>(''); // nombre_estado_empleado (client-side sobre la página)
  const [filterRolMobile, setFilterRolMobile] = useState<string>(''); // "" | "colaborador" | "coordinador" (server-side, paginado)
  const [filterReemplazo, setFilterReemplazo] = useState<string>(''); // "" | "con" | "sin" (server-side, paginado)
  // Dos pasos: Contrato y Sueldo. «Extras» (sede y observaciones) se sacó: la sede sale del proyecto.
  // Un solo formulario, como la solicitud de la app: el paso quedó sólo para resetear al abrir.
  const [, setWizardStep] = useState<1 | 2>(1);
  const [selectedUserForWizard, setSelectedUserForWizard] = useState<User | null>(null);
  const [showEstadoInfo, setShowEstadoInfo] = useState(false);
  const [showComentarioInfo, setShowComentarioInfo] = useState(false);
  // De dónde salen las empresas del contrato y del release, y por qué a veces hay una sola.
  const [showEmpresasInfo, setShowEmpresasInfo] = useState(false);
  // La ventana para elegir a quién reemplaza (ver `SelectorMiembroModal`).
  const [reemplazadoModalOpen, setReemplazadoModalOpen] = useState(false);
  // Índice (en el array original de contracts del UserProject) del contrato que se está editando desde el
  // modal de contratos. null = no se edita uno puntual (alta nueva o edición genérica → se toca el último).
  const [editingContractIndex, setEditingContractIndex] = useState<number | null>(null);
  /*
    CONTRATO NUEVO EN ESTE PROYECTO aunque la persona ya figure en el equipo (06/12/2026): quien está por un contrato de
    OTRO proyecto («Crear un contrato en este proyecto») no tiene nada que editar acá. Se trata como un alta: título
    «Agregar Miembro», estado impositivo del tipo, escalera y fechas sugeridas. Lo fija `abrirWizardAhora`.
  */
  const [altaEnEsteProyecto, setAltaEnEsteProyecto] = useState(false);
  /*
    LO QUE VA A ARCA NO SE CAMBIA EDITANDO (03/12/2026, pedido del usuario). Editando un contrato que ya existe,
    el tipo, el alta, la baja (o los días, en los por día), el rol FRAME y las dos empresas quedan como están:
    otro tipo, otras fechas u otra empresa es una renovación o un contrato nuevo. Cada uno se bloquea SÓLO si el
    contrato guardado lo tiene cargado (a uno viejo al que le falta se le completa). Guarda los valores TAL CUAL
    estaban, y eso es lo que se manda: el formulario reinterpreta las fechas viejas («DD/MM/AAAA») y sin esto las
    corría. El server aplica la misma regla (`utils/datosArcaDelContrato.ts`). null = no se edita un contrato.
  */
  const [datosArcaOriginales, setDatosArcaOriginales] = useState<Record<string, any> | null>(null);
  /** La valoración con la que NACIÓ el contrato que se está editando (si salió de una excepción del proyecto). */
  const [reglaContratoEditado, setReglaContratoEditado] = useState('');
  // Lo que decide la regla del alta vigente (tipo, fechas, empresa) del contrato que se edita, como entró al wizard.
  const [claveAltaEditado, setClaveAltaEditado] = useState('');
  // Si el wizard se abrió para APROBAR una solicitud, guardamos su id: al guardar, el backend marca la
  // solicitud como aprobada. null = alta/edición normal.
  const [approvingSolicitudId, setApprovingSolicitudId] = useState<string | null>(null);
  /** El comentario de quien pidió el alta (de la solicitud, no de la persona real): va arriba en «Editar y Aprobar». */
  const [comentarioSolicitud, setComentarioSolicitud] = useState('');
  /**
   * El wizard se abrió para RENOVAR un contrato vencido (botón «Renovar» de Contratos).
   *
   * Es un contrato NUEVO, como aprobar una solicitud: se agrega al lado del vencido —que queda como
   * historial— y arranca en el estado impositivo de su plantilla. Lo que cambia es la precarga: el
   * contrato vencido tal cual (categoría, rol, empresa, sueldo, área y turno), con las fechas vacías.
   */
  const [renovando, setRenovando] = useState(false);
  /*
    CONTRATO CUSTOM AL RENOVAR: el texto que se escribió en Firma digital para el contrato vencido, como
    punto de partida del nuevo (ver `@compartido/textoCustom`). Viaja sólo si el contrato nuevo es del
    mismo tipo (misma plantilla); si se cambió el tipo, el texto viejo no tiene nada que ver.
  */
  const textoCustomDeRenovacion = useRef<{ nombreContrato: string; texto: string } | null>(null);
  /*
    LO DEL EQUIPO AL ABRIR EL WIZARD (ver `compartido/configDelEquipo.ts`): lo precargado (para mandar
    sólo lo que el usuario cambió), si el contrato que se edita es el que rige, y el área/rol que el
    miembro tiene hoy en el equipo (para preguntar antes de cambiarlos al aprobar o renovar).
  */
  // Si la lista del equipo no cargó, no se sabe quién ya está: el wizard no guarda (ver `guardarWizard`).
  const equipoCargado = useRef(false);
  const equipoAlAbrir = useRef<{ precarga: { rolFrameId: string; areas: string }; editaElQueRige: boolean; areasEquipo: string; rolEquipo: string } | null>(null);
  /*
    LO QUE QUIEN APRUEBA LE QUIERE DECIR A QUIEN PIDIÓ EL ALTA.

    Aprobar casi nunca es sólo decir que sí: se abre el alta y se corrige lo que venga mal. Los
    cambios los detecta el server solo (compara la solicitud contra el contrato guardado); esto es
    para lo que ningún diff puede decir —por qué estaba mal y cómo cargarlo la próxima—.
  */
  const [comentarioRevision, setComentarioRevision] = useState('');
  // Se incrementa tras aprobar para que la pestaña Solicitudes recargue su lista.
  const [solicitudesRefresh, setSolicitudesRefresh] = useState(0);
  const [viewingShiftsData, setViewingShiftsData] = useState<{ user: User; areaId: string; areaName: string; sedeId?: number | null } | null>(null);

  /* ------------------------- Convenio: FILTRO, no dato -------------------------
   * El CCT no se guarda en ninguna parte: ARCA lo deduce de la categoría profesional, y el TXT lo
   * manda en blanco (pos. 91-100). Esto existe porque el encuadre lo terminaba decidiendo quien cargó
   * las categorías de la función Frame: de 85 funciones, 78 ofrecen un solo convenio, así que
   * convenios que la empleadora SÍ tiene registrados ante ARCA —y que el organismo acepta— eran
   * inalcanzables desde el wizard.
   *
   * VIVE FUERA DE `wizardData` A PROPÓSITO. El guardado manda `{ ...wizardData }`, así que un campo
   * puesto ahí se persistiría solo, en silencio, y este no tiene que persistirse.
   *
   * `""` = todos los convenios de la empleadora.
   */
  const [convenioFiltro, setConvenioFiltro] = useState<string>('');
  /*
    «VER TODAS LAS DEL CONVENIO» ABRE UN MODAL (15/11/2026, pedido del usuario) con todas las categorías
    del convenio elegido, sin el filtro por función Frame. Antes cambiaba lo que ofrecía el desplegable
    y había que volver a subir a abrirlo.

    Y LA VALORACIÓN YA NO FILTRA: el desplegable ofrece las categorías de la función de TODAS las
    valoraciones, con su tag y «corresponde» en las del nivel que rige. Se elige igual sola la que
    corresponde (`categoriaPorDefecto`), y la leyenda dice si la elegida difiere.
  */
  const [modalCategoriasConvenio, setModalCategoriasConvenio] = useState(false);
  const [motivoValoracion, setMotivoValoracion] = useState('');
  /** Aviso inline cuando el cambio de convenio dejó sin efecto la categoría que estaba elegida. */
  const [avisoConvenio, setAvisoConvenio] = useState('');

  /*
    POR QUÉ VÍA SE CONTRATA: filtra los tipos de contrato por su trámite impositivo.

    La lista de tipos mezcla los que van por alta temprana ante ARCA con los que van por locación de
    servicios, y de un vistazo no se distinguen: son todos nombres de contrato. Quien viene
    aprobando una solicitud ya sabe por cuál de las dos vías se pidió contratar —lo declaró quien la
    cargó desde mobile—, así que el filtro arranca en esa, y el resto de los tipos queda fuera de la
    lista en vez de estar ahí para elegirse por error.

    Vacío = sin filtrar. No es lo mismo que «ninguno de los dos»: es no haber filtrado.
  */
  const [filtroTramite, setFiltroTramite] = useState<TipoImpositivo | ''>('');
  const [filtroTramiteOpen, setFiltroTramiteOpen] = useState(false);
  const [tipoContratoOpen, setTipoContratoOpen] = useState(false);
  const [wizardData, setWizardData] = useState({
    // Step 1: Contrato
    rol_frame_id: '',
    categoria_sat_id: '',
    contrato_id: '', // _id del Contrato elegido (Tipo de Contrato, valor del select principal)
    contrato_frame_id: '', // _id de la Plantilla resuelta para ese Contrato (para el PDF/Estados/filtros)
    nombre_contrato: '', // nombre de la Plantilla resuelta (identificador estable / match PDF)
    tipo_contrato_id: '', // ID Externo numérico, solo si la contratos-frame lo tiene
    estado_id: '',
    // Empresas del proyecto elegidas para el contrato / release de este miembro (ObjectId o "")
    empresaContratoId: '',
    empresaReleaseId: '',
    // Modalidad (Presencial, Remoto…). Vacío = la por defecto de la productora (el server la escribe).
    modalidadId: '',
    hora_inicio: '09:00',
    hora_fin: '18:00',
    fecha_alta_contrato: new Date().toISOString().split('T')[0],
    fecha_baja_contrato: '',
    /*
      Los días del contrato. CAMPO PROPIO, separado de `cantidad_jornadas_laborales`.

      Ese otro son las jornadas TOTALES del contrato (22, 30…) y es lo que multiplica al sueldo por
      jornada. Reusarlo hacía que la pantalla mostrara «días por semana: 22» y que editarlo desde acá
      cambiara el sueldo sin que nadie lo pidiera.
    */
    dias_por_semana: 5,
    dias_semana: [] as number[],
    dias_rotativos: false,
    /*
      LOS DÍAS EXACTOS ("YYYY-MM-DD") cuando el tipo de contrato se elige por días sueltos (`modoFechas`
      en su ABM). De ellos salen el alta y la baja, los días de la semana y las jornadas. Vacío en los
      contratos por período.
    */
    fechas_trabajadas: [] as string[],
    // Step 2: Sueldo
    cantidad_jornadas_laborales: 5,
    sueldo_jornada: 0,
    sueldo_mano: 0,
    sueldo_mano_texto: '',
    sueldo_diario_neto: 0,
    diferencia_diaria_neto: 0,
    sueldo_neto: 0,
    sueldo_bruto: 0,
    // Step 3: Extras
    sede_id: '',
    reemplazo: false,
    empleado_id_reemplezado: '',
    // El motivo del reemplazo: los MISMOS motivos de Novedades, igual que en la app (ver `motivosReemplazo`).
    motivoReemplazoId: '',
    // Puesto desempeñado elegido para ESTE contrato (registro de 85). Vacío = hereda el que le toca.
    puestoDesempenado: '',
    observaciones: '',
    // `sedeId`: la de la fila de «Configuración por Área» elegida, si el proyecto tiene esa área por sede.
    // `sedeId` = la sede de la FILA elegida (ausente = la fila sin sede, la principal). Al guardar se
    // convierte con `sedeParaGuardar`. `pendienteSede`: la asignación cargada no está en ninguna fila
    // (el área tiene varias sedes y no tiene una elegida): hay que elegirla. No se envía.
    areaShiftAssignments: [] as { areaId: string; shiftIds: string[]; sedeId?: number | null; pendienteSede?: boolean }[],
  });

  // UI States
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [showAddModal, setShowAddModal] = useState(false);
  const [isLg, setIsLg] = useState(window.innerWidth >= 1024);
  /**
   * `?tab=solicitudes` abre directo esa pestaña.
   *
   * Lo usa el botón «Aprobar» de la pantalla global de Solicitudes: aprobar necesita el wizard de
   * Configurar Miembro, que vive acá, así que la vista global manda para acá. Sin el parámetro caía
   * en Equipo y había que buscar la pestaña a mano, que es justo lo que el botón venía a evitar.
   */
  const tabInicial = new URLSearchParams(location.search).get('tab');
  const [activeTab, setActiveTab] = useState<'equipo' | 'solicitudes' | 'coordinadores' | 'jerarquia' | 'vacaciones'>(tabInicial === 'solicitudes' || tabInicial === 'coordinadores' || tabInicial === 'jerarquia' || tabInicial === 'vacaciones' ? tabInicial : 'equipo');
  const [solicitudesCount, setSolicitudesCount] = useState(0);
  const [showCandidatesInfo, setShowCandidatesInfo] = useState(false);
  const [showSinAreasInfo, setShowSinAreasInfo] = useState(false);
  // Aviso de la herencia de área/turno al marcar un reemplazo (qué se copió o por qué no se pudo).
  const [herenciaReemplazo, setHerenciaReemplazo] = useState<{ ok: boolean; replacedName: string; detalle: string } | null>(null);
  /**
   * Qué área está abierta en «Asignación por Área y Turno» (una sola a la vez).
   *
   * `undefined` es «nadie tocó nada»: ahí manda la elección —se abre el área elegida, o ninguna si es
   * un alta nueva—. `null` es un área cerrada a mano, que tiene que quedarse cerrada.
   */
  const [areaExpandida, setAreaExpandida] = useState<string | null | undefined>(undefined);

  // Modal de detalle del empleado (contratos del proyecto + descargas)
  const [selectedMemberForDetail, setSelectedMemberForDetail] = useState<User | null>(null);
  const [contratoFrames, setContratoFrames] = useState<ContratoFrameItem[]>([]);
  /** Terminó la carga en segundo plano de los catálogos del wizard (ver `handleOpenWizard`). */
  const [catalogosWizardListos, setCatalogosWizardListos] = useState(false);
  const [releases, setReleases] = useState<Release[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  /** Modalidades de la productora (Presencial, Remoto…). La por defecto viene elegida en el wizard. */
  const [modalidades, setModalidades] = useState<SimpleCatalogItem[]>([]);
  useEffect(() => {
    createSimpleCatalogApi('/modalidades')
      .list()
      .then((l) => setModalidades([...l].sort((a, b) => Number(a.orden ?? 999) - Number(b.orden ?? 999) || String(a.name).localeCompare(String(b.name)))))
      .catch(() => setModalidades([]));
  }, []);
  const modalidadPorDefectoId = String(modalidades.find((m) => m.esDefault === true && m.activo !== false)?._id || modalidades.find((m) => m.activo !== false)?._id || '');
  const [detailRefsLoaded, setDetailRefsLoaded] = useState(false);

  const handleOpenMemberDetail = async (user: User) => {
    setSelectedMemberForDetail(user);
    if (detailRefsLoaded) return;
    // Carga perezosa de plantillas de contrato, releases y empresas (puede fallar por permisos → listas vacías)
    const [cf, rel, emp] = await Promise.all([
      contratoFrameAPI.list().catch(() => [] as ContratoFrameItem[]),
      releasesAPI.getAll().catch(() => [] as Release[]), // `slim`: acá la empresa es un nombre en un desplegable de descarga, no su ficha de ARCA.
      companiesAPI.list({ slim: true }).catch(() => [] as Company[]),
    ]);
    setContratoFrames(cf);
    setReleases(rel);
    setCompanies(emp);
    setDetailRefsLoaded(true);
  };

  // Empresas (razón social) seteadas en el proyecto para contratos/releases → se muestran en el modal
  // y permiten elegir con cuál descargar el documento. Si el proyecto no tiene ninguna configurada,
  // se ofrecen TODAS las empresas del ABM (si no, no habría con qué generar el documento).
  const allEmpresas = companies.map((c) => ({ id: c._id, label: c.razonSocial })).filter((e) => e.label);
  const resolveEmpresas = (ids?: string[]) => {
    const fromProject = (ids || []).map((id) => ({ id, label: companies.find((c) => c._id === id)?.razonSocial || '' })).filter((e) => e.label);
    return fromProject.length > 0 ? fromProject : allEmpresas;
  };
  const contratoEmpresas = resolveEmpresas(project?.contratoEmpresas);
  const releaseEmpresas = resolveEmpresas(project?.releaseEmpresas);
  /*
    CON UNA SOLA EMPRESA NO HAY NADA QUE ELEGIR: queda puesta.

    El proyecto define con qué empresas se contrata y con cuáles se firma el release; cuando definió
    una sola, el desplegable tenía igual un «Selecciona empresa…» vacío adelante, y el contrato se
    podía guardar sin empleadora por no haber tocado un campo que tenía una única respuesta posible.

    Sólo se completa lo VACÍO: un contrato que ya venía con otra empresa guardada no se pisa —puede
    ser de antes de que el proyecto acotara la lista, y cambiárselo por debajo sería reescribirle la
    empleadora a alguien que entró a tocar otra cosa—.
  */
  // La empresa por defecto del proyecto: la primera de su lista (06/12/2026; antes sólo se ponía si tenía una sola).
  const unicaEmpresaContrato = (project?.contratoEmpresas || []).length >= 1 && contratoEmpresas.length >= 1 ? contratoEmpresas[0].id : '';
  const unicaEmpresaRelease = (project?.releaseEmpresas || []).length >= 1 && releaseEmpresas.length >= 1 ? releaseEmpresas[0].id : '';
  useEffect(() => {
    if (!selectedUserForWizard) return;
    setWizardData((prev) => {
      const empresaContratoId = unicaEmpresaContrato && !prev.empresaContratoId ? unicaEmpresaContrato : prev.empresaContratoId;
      const empresaReleaseId = unicaEmpresaRelease && !prev.empresaReleaseId ? unicaEmpresaRelease : prev.empresaReleaseId;
      if (empresaContratoId === prev.empresaContratoId && empresaReleaseId === prev.empresaReleaseId) return prev;
      return { ...prev, empresaContratoId, empresaReleaseId };
    });
  }, [selectedUserForWizard, unicaEmpresaContrato, unicaEmpresaRelease]);

  /*
    LA SEDE DEL CONTRATO: una de las del proyecto (ver `sedesDelContrato`). La primera es la principal,
    la que el proyecto tiene por defecto.

    Vacía, se completa sola con la principal. Al CAMBIAR de empresa (sólo importa si el proyecto no
    tiene sedes y se ofrecen las de la empresa), si la elegida dejó de valer se reemplaza. Lo que no se hace es pisar al abrir la sede guardada de un contrato de antes: se
    muestra igual (ver `opcionesSedeWizard`) y se cambia sólo si alguien lo decide.
  */
  const sedesOpcionesWizard = useMemo(() => sedesDelContrato(project?.metadata, wizardData.empresaContratoId, companies as any, allSedes), [project?.metadata, wizardData.empresaContratoId, companies, allSedes]);
  const opcionesSedeWizard = useMemo(() => {
    const actual = Number(wizardData.sede_id);
    const ids = actual > 0 && !sedesOpcionesWizard.includes(actual) ? [...sedesOpcionesWizard, actual] : sedesOpcionesWizard;
    return ids.map((id) => ({ id, nombre: allSedes.find((s) => Number(s.data?.id) === id)?.name || `Sede ${id}`, fuera: !sedesOpcionesWizard.includes(id) }));
  }, [sedesOpcionesWizard, wizardData.sede_id, allSedes]);
  /*
    Si el área elegida es de una sede («Edición · Libertador»), la sede del contrato es ésa: la sede de
    cada persona sale de su contrato, y un contrato en Huidobro con el área de Libertador la dejaría en
    la fila equivocada. El select queda fijo mientras esa sea la elección.
  */
  const sedePrincipalProyecto = sedePrincipalDe(project?.metadata);
  const eleccionActual = wizardData.areaShiftAssignments[0];
  const sedeFijadaPorArea = eleccionActual && !eleccionActual.pendienteSede ? sedeParaGuardar(project?.areasConfig as any, eleccionActual.areaId, eleccionActual.sedeId, sedePrincipalProyecto) ?? null : null;
  /*
    LA SEDE MANDA SOBRE LAS ÁREAS (03/12/2026, pedido del usuario; antes era al revés y la sede quedaba fija).
    Se elige la sede y abajo se ofrecen las filas de área de ESA sede y las que no tienen sede. La sede de una
    fila es la misma que se guarda (`sedeParaGuardar`): la fila sin sede de un área que también está en otras
    sedes es la de la principal. Si ninguna fila es de la sede elegida, el listado lo aclara.
  */
  const sedeDeFila = (ac: any): number | null => sedeParaGuardar(project?.areasConfig as any, typeof ac?.areaId === 'object' ? ac.areaId?._id : ac?.areaId, ac?.sedeId, sedePrincipalProyecto) ?? null;
  const filaEnLaSede = (ac: any, sede: number | null): boolean => !sede || (() => { const s = sedeDeFila(ac); return s == null || s === sede; })();
  /** Cambiar la sede: si el área elegida es de otra sede, se suelta (hay que elegir una de la sede nueva). */
  const cambiarSedeWizard = (valor: string) =>
    setWizardData((prev) => {
      const sede = Number(valor) || null;
      const fueraDeLaSede = prev.areaShiftAssignments.some((a) => {
        if (a.pendienteSede) return false;
        const fila = (project?.areasConfig || []).find((ac: any) => String(typeof ac.areaId === 'object' ? ac.areaId?._id : ac.areaId) === String(a.areaId) && sedeDe(ac.sedeId) === sedeDe(a.sedeId));
        return !!fila && !filaEnLaSede(fila, sede);
      });
      return { ...prev, sede_id: valor, ...(fueraDeLaSede ? { areaShiftAssignments: [] } : {}) };
    });
  // Si el área elegida es de otra sede que la cargada (p. ej. el área sólo existe en Libertador), manda el área:
  // si no, el select bloqueado mostraría una sede y el contrato se guardaría con otra.
  useEffect(() => {
    if (sedeFijadaPorArea && wizardData.sede_id !== String(sedeFijadaPorArea)) setWizardData((prev) => ({ ...prev, sede_id: String(sedeFijadaPorArea) }));
  }, [sedeFijadaPorArea, wizardData.sede_id]);
  const empresaDeLaSede = useRef<string>('');
  useEffect(() => {
    if (!selectedUserForWizard) {
      empresaDeLaSede.current = '';
      return;
    }
    const cambioEmpresa = !!empresaDeLaSede.current && empresaDeLaSede.current !== wizardData.empresaContratoId;
    empresaDeLaSede.current = wizardData.empresaContratoId;
    setWizardData((prev) => {
      const actual = Number(prev.sede_id);
      if (actual > 0 && (!cambioEmpresa || sedesOpcionesWizard.includes(actual))) return prev;
      const nueva = sedeElegida(actual, sedesOpcionesWizard);
      const texto = nueva ? String(nueva) : '';
      return texto === prev.sede_id ? prev : { ...prev, sede_id: texto };
    });
  }, [selectedUserForWizard, wizardData.empresaContratoId, sedesOpcionesWizard]);

  // Persistence for view mode
  useEffect(() => {
    const saved = localStorage.getItem('projectTeamViewMode');
    if (saved === 'table' || saved === 'cards') {
      setViewMode(saved as 'table' | 'cards');
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('projectTeamViewMode', viewMode);
  }, [viewMode]);

  useEffect(() => {
    const handleResize = () => setIsLg(window.innerWidth >= 1024);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const effectiveViewMode = isLg ? viewMode : 'cards';

  /*
    LOS PROYECTOS, SÓLO SI HAY TARJETAS EN PANTALLA.

    `UserCard` los usa para poner el nombre de los otros proyectos de cada persona; la tabla no los
    mira. Se pedían siempre —150 KB en la carga inicial— para una vista que en escritorio no es la
    que se abre por defecto. Se piden una sola vez: `cachedFetch` los comparte con el resto de la app.
  */
  useEffect(() => {
    if (effectiveViewMode !== 'cards' || allProjects.length > 0) return;
    let cancelado = false;
    cachedFetch('projects:all', () => projectsAPI.listAll({ limit: 500 }))
      .then((ps) => !cancelado && setAllProjects(ps))
      .catch((e) => console.error('Error cargando proyectos para las tarjetas:', e));
    return () => {
      cancelado = true;
    };
  }, [effectiveViewMode, allProjects.length]);

  /**
   * EL IMPORTE POR JORNADA CON EL QUE ABRIÓ EL FORMULARIO: el que pidió la solicitud o el que tenía el
   * contrato. La «Diferencia diaria neto» se mide contra ESTE valor —arranca en 0 y muestra cuánto se lo
   * subió o bajó al editar—, no contra la escala. `null` = no había (contrato nuevo sin solicitud):
   * ahí se compara contra el diario neto de la escala, como antes.
   */
  const jornadaBaseWizard = useRef<number | null>(null);
  /** La categoría y el tipo de contrato con los que se propuso el importe por última vez (ver el efecto de la propuesta). */
  const propuestaWizard = useRef('');

  /* -------------------------- Auto-Calculations ---------------------------
   * LOS SUELDOS DEL CONTRATO, con la MISMA cuenta que la solicitud del móvil (`sueldosDelContrato`):
   * parten del importe por jornada pactado —bruto— y de las jornadas del contrato.
   *
   *   diario neto = jornada bruta × neto/bruto de la escala · en mano = neto = diario neto × jornadas
   *   bruto = jornada bruta × jornadas · diferencia = diario neto − diario neto de la escala
   *
   * Antes el neto y el bruto eran los mensuales de la escala aunque el contrato fuera de un día, y el
   * diario neto el neto ÷ 30. Sin categoría (un servicio) no hay escala: neto = bruto, sin diferencia.
   */
  useEffect(() => {
    const cat = allCategoriasSat.find((c) => String(c.data?.id) === String(wizardData.categoria_sat_id));
    const contratoTipo = contratos.find((c) => c._id === wizardData.contrato_id);
    const jornadaEscala = cat ? importePorJornadaDeCategoria(cat, Number(contratoTipo?.data?.multiplicadorDiario) || null, Number(contratoTipo?.data?.cantidadJornadas) || null) : null;
    // La diferencia se mide contra la jornada con la que ABRIÓ el formulario (`jornadaBaseWizard`): lo
    // pedido en la solicitud o lo pactado en el contrato arranca en 0. Sólo sin esa base se compara
    // con la escala. Antes se comparaba siempre con la escala y un alta aprobada tal cual la pidieron
    // mostraba una «diferencia» en rojo que nadie había decidido.
    const calculados = sueldosDelContrato({
      jornadaBruto: Number(wizardData.sueldo_jornada) || 0,
      jornadas: Number(wizardData.cantidad_jornadas_laborales) || 0,
      proporcionNeto: proporcionNetoDeCategoria(cat),
      jornadaBrutoEscala: jornadaBaseWizard.current ?? jornadaEscala,
    });
    const sueldo_mano_texto = numeroALetras(calculados.sueldo_mano);
    const { sueldo_mano, sueldo_neto, sueldo_bruto, sueldo_diario_neto, diferencia_diaria_neto } = calculados;

    if (sueldo_mano !== wizardData.sueldo_mano || sueldo_neto !== wizardData.sueldo_neto || sueldo_bruto !== wizardData.sueldo_bruto || sueldo_diario_neto !== wizardData.sueldo_diario_neto || diferencia_diaria_neto !== wizardData.diferencia_diaria_neto || sueldo_mano_texto !== wizardData.sueldo_mano_texto) {
      setWizardData((prev) => ({
        ...prev,
        sueldo_mano,
        sueldo_neto,
        sueldo_bruto,
        sueldo_diario_neto,
        diferencia_diaria_neto,
        sueldo_mano_texto,
      }));
    }
  }, [wizardData.sueldo_jornada, wizardData.cantidad_jornadas_laborales, wizardData.categoria_sat_id, wizardData.contrato_id, allCategoriasSat, contratos]);

  /* ------------------------------ Fetchers ------------------------------- */

  // Página actual del equipo (datos completos). TODOS los filtros se resuelven en el server: si se
  // aplicaran acá sobre la página cargada, la paginación mostraría resultados salteados y páginas vacías.
  /*
    ORDEN DE LA TABLA DEL EQUIPO, COMO UN DATATABLE: click asc → desc → sin orden.

    Lo resuelve el SERVER (`GET /users?sort=…&order=…`): la tabla está paginada, y ordenar acá sería
    ordenar sólo las 25 filas visibles. Las columnas del contrato (último contrato, tipo, estado,
    jornadas…) se ordenan por el contrato que RIGE en el proyecto, el mismo que muestra la fila.
    Va por ref porque `fetchTeamPage` se llama desde efectos que capturan un render anterior.
  */
  const { orden: ordenEquipo, alternar: alternarOrdenEquipo } = useOrden();
  const ordenEquipoRef = useRef(ordenEquipo);
  ordenEquipoRef.current = ordenEquipo;
  const ordenEquipoProps = { orden: ordenEquipo, onAlternar: alternarOrdenEquipo };

  /** Los filtros y el orden puestos en la tabla del equipo. Los comparten la página y el Excel. */
  const paramsDelEquipo = (opts?: { search?: string; status?: string; rolMobile?: string; vigencia?: string; tipoContrato?: string; areaTurno?: string; estadoContrato?: string; reemplazo?: string }) => {
    const search = opts?.search ?? searchTermTeam;
    const status = opts?.status ?? filterUserStatus;
    const rolMobile = opts?.rolMobile ?? filterRolMobile;
    const vigencia = opts?.vigencia ?? filterVigencia;
    const tipoContrato = opts?.tipoContrato ?? filterTipoContrato;
    const areaTurno = opts?.areaTurno ?? filterAreaTurno;
    const estadoContrato = opts?.estadoContrato ?? filterEstadoContrato;
    const reemplazo = opts?.reemplazo ?? filterReemplazo;
    /*
      `teamTable`: el server manda sólo la entrada de ESTE proyecto y, de sus contratos, los campos
      que estas filas leen. Antes viajaban todos los proyectos de cada persona con el historial
      completo de contratos: 400 KB por página para dibujar una tabla de un solo proyecto.
    */
    const orden = ordenEquipoRef.current;
    const params: any = { projectId, sort: orden ? orden.columna : 'name', teamTable: true };
    if (orden) params.order = orden.direccion;
    if (search) params.email = search; // el backend busca fuzzy en nombre/email
    if (status === 'active') params.metadataActivo = 'true';
    if (status === 'inactive') params.metadataActivo = 'false';
    if (rolMobile === 'supervisor' || rolMobile === 'con') params.permission = PROJECT_COORDINATOR;
    if (rolMobile === 'coordinador') params.permission = PROJECT_SUPERVISOR;
    if (rolMobile === 'colaborador') params.notPermission = `${PROJECT_COORDINATOR},${PROJECT_SUPERVISOR}`;
    if (rolMobile === 'sin') params.notPermission = PROJECT_COORDINATOR;
    if (vigencia) params.vigencia = vigencia;
    if (tipoContrato) params.tipoContrato = tipoContrato;
    if (areaTurno) params.areaTurno = areaTurno;
    if (estadoContrato) params.estadoContrato = estadoContrato;
    if (reemplazo) params.reemplazo = reemplazo;
    return params;
  };
  const { filas: equipoEnTabla, todas: todoElEquipo } = useTodasLasFilas(teamRows, () =>
    traerTodas(async (n) => {
      const r = await usersAPI.list({ ...paramsDelEquipo(), page: n, limit: 200 });
      return { filas: r.users, total: r.pagination.total };
    }),
  );

  const fetchTeamPage = async (page: number, opts?: { search?: string; status?: string; rolMobile?: string; vigencia?: string; tipoContrato?: string; areaTurno?: string; estadoContrato?: string; reemplazo?: string }) => {
    if (!projectId) return;
    const reqId = ++teamReqIdRef.current;
    try {
      setTeamFetching(true);
      const params = { ...paramsDelEquipo(opts), page, limit: TEAM_PAGE_SIZE };
      const resp = await usersAPI.list(params);
      if (reqId !== teamReqIdRef.current) return; // descartar respuestas viejas
      setTeamRows(resp.users);
      setTeamTotal(resp.pagination.total);
      setTeamTotalPages(resp.pagination.pages);
    } catch (e) {
      if (reqId === teamReqIdRef.current) console.error('Error fetching team page:', e);
    } finally {
      if (reqId === teamReqIdRef.current) setTeamFetching(false);
    }
  };

  // Equipo completo pero liviano (sin populates pesados ni N+1) para Coordinadores, contadores y lookups.
  const fetchFullTeamLite = async (): Promise<User[]> => {
    if (!projectId) return [];
    try {
      const resp = await usersAPI.list({ projectId, limit: 10000, lightweight: true });
      setAllUsers(resp.users);
      equipoCargado.current = true;
      return resp.users;
    } catch (e) {
      console.error('Error fetching full team (lite):', e);
      equipoCargado.current = false;
      return [];
    }
  };

  useEffect(() => {
    if (!projectId || !token) return;

    /**
     * QUÉ BLOQUEA EL SPINNER Y QUÉ NO.
     *
     * Esto era una cadena de SIETE tandas encadenadas con `await` —proyecto, cleanup, equipo
     * liviano, clientes+proyectos, y siete catálogos— y "Cargando equipo..." no se iba hasta que
     * terminaba la última. Se pagaban siete idas y vueltas en serie aunque ninguna dependiera de
     * la anterior, y cualquiera de ellas lenta congelaba la pantalla entera.
     *
     * Ahora son dos grupos. El primero es lo único que la tabla necesita para dibujarse bien
     * (proyecto, equipo y los catálogos con los que se resuelven área/turno de cada fila) y corre
     * todo en paralelo. El segundo —los catálogos del wizard y de las tarjetas, más el cleanup de
     * ids huérfanos— se completa en segundo plano: son listas que hasta que no se abre un modal no
     * se miran, y mientras tanto degradan a vacío sin romper nada.
     */
    const init = async () => {
      // Segundo grupo: en paralelo con el primero, pero NO retiene el spinner.
      const enSegundoPlano = async () => {
        /*
          EL LISTADO DE PROYECTOS SE FUE DE ACÁ. Son 150 KB que sólo usa la vista de TARJETAS, para
          resolver los nombres de los otros proyectos de cada persona. En escritorio la vista por
          defecto es la tabla, así que se bajaba siempre para no mostrarse nunca. Ahora se pide cuando
          las tarjetas están en pantalla (ver el efecto más abajo).
        */
        const [clientes, sedes, cats, estados, tipos, rf, cfs, contratosData] = await Promise.all([cachedFetch('clients:all', () => clientsAPI.listAll()), cachedFetch('info:sede', () => infoAPI.listByType('sede')), cachedFetch('categoriaSat:all', () => categoriaSatAPI.list()), cachedFetch('info:estado-empleado', () => infoAPI.listByType('estado-empleado')), cachedFetch('info:contrato', () => infoAPI.listByType('contrato')), cachedFetch('roleFrames:all', () => roleFrameAPI.list()), cachedFetch('contratoFrames:all', () => contratoFrameAPI.list()), cachedFetch('contratos:all', () => contratosAPI.list())]);
        setAllClients(clientes);
        setAllSedes(sedes);
        setAllCategoriasSat(cats);
        setAllEstados(estados);
        setAllTiposContrato(tipos);
        setAllRoleFrames(rf);
        setContratoFrames(cfs);
        setContratos(contratosData);
        // Aparte y sin frenar la pantalla: sin formas de pago el alta sigue (el campo es opcional).
        cachedFetch(claveCacheCatalogo('/formas-de-pago'), () => formasPagoAPI.list())
          .then((l) => setFormasPago(l as FormaPagoItem[]))
          .catch(() => setFormasPago([]));
      };

      /*
        ACÁ CORRÍA EL CLEANUP DE IDS HUÉRFANOS (`projectsAPI.cleanupTeam`) Y SE SACÓ.

        Es una MUTACIÓN —borra ids de `assignedUsers`— y se disparaba sola al abrir una pantalla de
        lectura, dos veces por montaje. Encima encadenaba: si borraba algo, releía el proyecto y
        reescribía `teamConfig`, lo que volvía a disparar los contadores de área y turno.

        Sigue disponible en `projectsAPI.cleanupTeam` para colgarlo de un botón de mantenimiento o de
        un job. Lo que no puede es correr porque alguien miró el equipo.
      */

      try {
        setLoading(true);

        // Con error también se da por terminada: el wizard abre igual, con lo que haya, en vez de colgarse.
        enSegundoPlano()
          .catch((e) => console.error('Error cargando catálogos:', e))
          .finally(() => setCatalogosWizardListos(true));

        /*
          LA PRIMERA PÁGINA DE LA TABLA ARRANCA YA, junto con lo demás. Esperaba a que terminara todo
          el grupo de abajo, así que lo que se veía era la llamada más lenta del grupo MÁS la de la
          tabla, una detrás de la otra. Sólo necesita `projectId`.
        */
        fetchTeamPage(1);
        // Las vacaciones las usa el wizard, no la pantalla: se piden sin frenar el spinner.
        cachedFetch('vacations:all', () => vacationsAPI.getAll())
          .then(setVacations)
          .catch((e) => console.error('Error cargando vacaciones:', e));

        const [projectData, teamUsers, areasData, shiftsData] = await Promise.all([
          projectsAPI.getProject(projectId, { team: 'ids' }), // específico del proyecto: no se cachea
          // Equipo: lista liviana completa (Coordinadores/contadores). La página de la tabla ya está en camino.
          fetchFullTeamLite(),
          cachedFetch('areas:all', () => areasAPI.listAll()),
          cachedFetch('shifts:all', () => shiftsAPI.getAll()),
        ]);

        setProject(projectData);
        setTeamConfig(projectData.teamConfig || []);
        setAllAreas(areasData);
        setAllShifts(shiftsData);


        // Build user lookup map
        const lookupMap = new Map<number | string, string>();
        teamUsers.forEach((u: User) => {
          const metaId = (u.metadata as any)?.id;
          if (metaId) {
            const name = u.firstName || u.lastName ? `${u.firstName || ''} ${u.lastName || ''}`.trim() : u.email.split('@')[0];
            lookupMap.set(metaId, name);
          }
        });
        setUserLookup(lookupMap);
      } catch (error) {
        console.error('Error loading data:', error);
        sweetAlert.error('Error', 'No se pudieron cargar los datos del equipo.');
      } finally {
        setLoading(false);
      }
    };

    init();
  }, [projectId, token]);

  // Cualquier filtro del Equipo → server-side, resetea a página 1 (debounced, como Usuarios).
  const teamFiltersInitedRef = React.useRef(false);
  useEffect(() => {
    if (!projectId) return;
    if (!teamFiltersInitedRef.current) {
      teamFiltersInitedRef.current = true; // evita doble fetch en el montaje (init ya carga la página 1)
      return;
    }
    const h = setTimeout(() => {
      setTeamPage(1);
      fetchTeamPage(1, {
        search: searchTermTeam,
        status: filterUserStatus,
        rolMobile: filterRolMobile,
        vigencia: filterVigencia,
        tipoContrato: filterTipoContrato,
        areaTurno: filterAreaTurno,
        estadoContrato: filterEstadoContrato,
        reemplazo: filterReemplazo,
      });
    }, 300);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTermTeam, filterUserStatus, filterRolMobile, filterVigencia, filterTipoContrato, filterAreaTurno, filterEstadoContrato, filterReemplazo]);

  /*
    LA FIRMA DEL EQUIPO, NO EL ARRAY.

    El efecto de abajo dependía de `teamConfig`, que durante la carga se reescribe con OTRO array del
    mismo contenido. Cada reescritura era otra vuelta del efecto: cuatro pedidos de 2,5 a 4 s por
    pantalla para traer 3,5 KB. Comparando el contenido se vuelve a pedir sólo cuando el equipo cambió
    de verdad —un alta, una edición—, que es lo que el comentario de abajo siempre dijo que hacía.
  */
  const teamConfigKey = useMemo(() => JSON.stringify(teamConfig ?? []), [teamConfig]);

  // Cantidad de personas por área/turno: se recalcula en el server (equipo completo, no la página).
  // Se refresca cuando cambia `teamConfig`, o sea después de cada alta/edición de miembro.
  useEffect(() => {
    if (!projectId || !token) return;
    // Recién con el proyecto cargado: antes se pedía una vez al montar y otra al llegar `teamConfig`,
    // y cada pedido recorre todos los contratos del proyecto en el server.
    if (!project) return;
    let cancelled = false;
    projectsAPI
      .getAreaShiftCounts(projectId)
      .then(({ counts, userIds }) => {
        if (cancelled) return;
        setAreaShiftCounts(counts);
        setAreaShiftUserIds(userIds);
      })
      .catch((e) => console.error('Error fetching area/shift counts:', e));
    return () => {
      cancelled = true;
    };
    // `teamConfigKey` y no `teamConfig`: ver arriba.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, token, teamConfigKey, !!project]);

  // Cambio de orden → volver a la página 1 con el orden nuevo (lo lee `fetchTeamPage` del ref).
  const ordenEquipoInitedRef = React.useRef(false);
  useEffect(() => {
    if (!ordenEquipoInitedRef.current) {
      ordenEquipoInitedRef.current = true;
      return;
    }
    setTeamPage(1);
    fetchTeamPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ordenEquipo]);

  // Cambio de página → traer esa página del server.
  const teamPageInitedRef = React.useRef(false);
  useEffect(() => {
    if (!projectId) return;
    if (!teamPageInitedRef.current) {
      teamPageInitedRef.current = true; // la página 1 ya la cargó init
      return;
    }
    fetchTeamPage(teamPage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamPage]);

  // Fetch solicitudes count for this project
  useEffect(() => {
    if (!projectId) return;
    const fetchCount = async () => {
      try {
        // Un conteo en el server: antes bajaban las 500 solicitudes del tenant, con sus contratos, para contar las de este proyecto.
        setSolicitudesCount(await usersAPI.contarSolicitudesPendientesDelProyecto(projectId));
      } catch (e) {
        console.error('Error fetching solicitudes count:', e);
      }
    };
    fetchCount();
  }, [projectId]);

  // Al cambiar la búsqueda, volver a la página 1 (mientras el modal está abierto).
  useEffect(() => {
    if (showAddModal) setCandPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm]);

  // Candidatos: por defecto TODOS los usuarios activos (paginados); filtra en vivo al tipear.
  useEffect(() => {
    if (!showAddModal) {
      setCandidateUsers([]);
      setSearchTerm('');
      setCandTotal(0);
      setCandTotalPages(1);
      setCandPage(1);
      return;
    }

    const reqId = ++candReqIdRef.current;
    const delayDebounceFn = setTimeout(async () => {
      try {
        setSearchingCandidates(true);
        // slimProjects (sin contratos) → carga liviana; el contrato se trae on-demand en handleOpenWizard.
        const response = await usersAPI.list({ page: candPage, limit: CAND_PAGE_SIZE, metadataActivo: 'true', email: searchTerm || undefined, slimProjects: true, conContrato: true });
        if (reqId !== candReqIdRef.current) return;
        setCandidateUsers(response.users);
        setCandTotal(response.pagination.total);
        setCandTotalPages(response.pagination.pages);
      } catch (error) {
        if (reqId === candReqIdRef.current) console.error('Error fetching candidates:', error);
      } finally {
        if (reqId === candReqIdRef.current) setSearchingCandidates(false);
      }
    }, 250);

    return () => clearTimeout(delayDebounceFn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showAddModal, searchTerm, candPage]);

  /* ------------------------------- Logic --------------------------------- */

  // Derived state
  const clientName = useMemo(() => {
    if (!project) return '';
    if (typeof project.clientId === 'object' && project.clientId?.name) {
      return project.clientId.name;
    }
    return '';
  }, [project]);

  const projectMap = useMemo(() => new Map(allProjects.map((p) => [p._id, p])), [allProjects]);
  const clientMap = useMemo(() => new Map(allClients.map((c) => [c._id, c])), [allClients]);

  /** El nombre de una sede por su `data.id`, o "" sin sede: el sufijo de «Edición · Libertador». */
  const nombreDeSedeId = (id: number | null | undefined): string => (id ? allSedes.find((x) => Number(x.data?.id) === Number(id))?.name || `Sede ${id}` : '');

  // Combinaciones Área · Turno configuradas en el proyecto (para el filtro). Una fila con sede da su
  // propia opción («Edición · Libertador · Mañana»), con la misma clave que usa el server para filtrar.
  const areaTurnoOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [];
    const seen = new Set<string>();
    (project?.areasConfig || []).forEach((ac: any) => {
      const aId = typeof ac.areaId === 'object' ? ac.areaId?._id : ac.areaId;
      const aName = typeof ac.areaId === 'object' ? ac.areaId?.name : allAreas.find((a) => String(a._id) === String(aId))?.name;
      if (!aId || !aName) return;
      (ac.shiftIds || []).forEach((sid: any) => {
        const sId = typeof sid === 'object' ? sid?._id : sid;
        const sName = typeof sid === 'object' ? sid?.name : allShifts.find((s) => String(s._id) === String(sId))?.name;
        if (!sId || !sName) return;
        const sedeId = sedeDe(ac.sedeId);
        const key = claveAreaTurno({ areaId: aId, shiftId: sId, sedeId });
        if (seen.has(key)) return;
        seen.add(key);
        opts.push({ value: key, label: sedeId ? `${aName} · ${nombreDeSedeId(sedeId)} · ${sName}` : `${aName} · ${sName}` });
      });
    });
    return opts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, allAreas, allShifts, allSedes]);

  // Estados de contrato para filtrar: el catálogo (Info "estados") más los que aparezcan en los contratos
  // cargados, por si alguno quedó con un estado que ya no está en el catálogo.
  const estadoContratoOptions = useMemo(() => {
    // Se deduplica por etiqueta canónica: "Falta pedido de ARCA" y "Pedido de ARCA" son el mismo estado.
    const seen = new Set<string>();
    allEstados.forEach((e) => e.name && seen.add(estadoLabel(e.name)));
    // El contrato que rige de cada miembro en este proyecto (lo elige el server; ver `contratoQueRige`).
    teamRows.forEach((u) => {
      const estado = (contratoQueRige(u, projectId) as any)?.nombre_estado_empleado || null;
      if (estado) seen.add(estadoLabel(estado));
    });
    return [...seen].map((name) => ({ value: name, label: name }));
  }, [allEstados, teamRows, projectId]);

  // `teamMembers` es un alias de `allUsers` (useMemo declarado más abajo); se usa `allUsers`
  // directo acá para no depender de una variable declarada después en el archivo.
  /*
    APROBAR UNA SOLICITUD ES SIEMPRE UN CONTRATO NUEVO, aunque la persona ya esté en el equipo.

    El backend lo agrega al lado del anterior (`isUpdate: false`), así que su estado tiene que ser el
    del arranque del circuito —el impositivo de su Tipo de Contrato—, igual que un alta. Antes, si la
    persona ya era del equipo, el wizard entraba en modo «Configurar Miembro»: arrastraba el estado del
    contrato ANTERIOR (p. ej. «Firmado») y, como la plantilla pedida solía ser la misma de la vez
    pasada, el re-sincronizado por cambio de tipo nunca corría. El contrato nuevo quedaba guardado
    con el estado del viejo, sin «Pedido de ARCA», y no aparecía en Contratos › Alta temprana de ARCA.
  */
  /*
    Y EDITAR UN CONTRATO PUNTUAL NUNCA ES UN ALTA: tiene índice, así que existe. Sin esto, abrirlo antes
    de que cargue el equipo (desde Contratos o desde una solicitud aprobada) lo daba por nuevo y le
    pisaba el estado con el impositivo de su tipo, como si el trámite no hubiera avanzado.
  */
  const esAltaNueva = !!approvingSolicitudId || renovando || (editingContractIndex === null && (altaEnEsteProyecto || !allUsers.some((m) => m._id === selectedUserForWizard?._id)));

  // Un estado impositivo solo puede estar vinculado a una Plantilla (lo exige el ABM de Estados),
  // así que a lo sumo hay uno por Tipo de contrato/Plantilla elegido: no hace falta que el usuario
  // elija, se muestra directo. En "Agregar Miembro" el Estado SIEMPRE sale del Tipo de Contrato
  // elegido (no se elige a mano); en "Configurar Miembro" se elige de un select, que además incluye
  // este estado impositivo como una opción más (ver `estadosDisponibles`).
  const estadoImpositivoAuto = useMemo(() => estadoImpositivoDePlantilla(allEstados, wizardData.contrato_frame_id), [allEstados, wizardData.contrato_frame_id]);

  /**
   * Estados que se ofrecen en "Configurar Miembro" (edición): los del ABM vinculados al tipo de
   * contrato elegido (incluye el impositivo si corresponde), más los que no están vinculados a
   * ninguno (disponibles siempre). Si el estado ya guardado en el contrato quedó fuera del filtro,
   * se agrega igual para no perder el valor actual.
   */

  /** El estado que va a quedar guardado. Se muestra; ya no se elige a mano. */
  const estadoElegido = useMemo(() => allEstados.find((e) => String(e.data?.id) === String(wizardData.estado_id)), [allEstados, wizardData.estado_id]);

  // Recuerda el último contrato_frame_id "visto" para distinguir, en "Configurar Miembro", entre
  // abrir el wizard (no debe tocar el estado ya guardado) y que el usuario CAMBIE el Tipo de
  // Contrato durante la edición (ahí sí hay que re-sincronizar el estado impositivo). Se resetea al
  // abrir el wizard (ver `handleOpenWizard`) para que la primera corrida de este efecto no cuente
  // como "cambio".
  const prevContratoFrameIdRef = useRef<string>('');

  useEffect(() => {
    if (esAltaNueva) {
      // "Agregar Miembro": el estado siempre es el impositivo automático (no lo elige el usuario).
      const nuevoId = estadoImpositivoAuto ? String(estadoImpositivoAuto.data.id) : '';
      setWizardData((prev) => (prev.estado_id === nuevoId ? prev : { ...prev, estado_id: nuevoId }));
      prevContratoFrameIdRef.current = wizardData.contrato_frame_id || '';
      return;
    }

    // "Configurar Miembro": el estado lo elige el usuario, pero si cambia el Tipo de Contrato/
    // Plantilla durante la edición, se re-sincroniza con el impositivo del tipo nuevo (si no tiene
    // ninguno vinculado, se deja el estado como está, para no pisarlo con algo sin sentido).
    const cambioDeTipo = prevContratoFrameIdRef.current !== (wizardData.contrato_frame_id || '');
    prevContratoFrameIdRef.current = wizardData.contrato_frame_id || '';
    if (!cambioDeTipo || !estadoImpositivoAuto) return;
    const nuevoId = String(estadoImpositivoAuto.data.id);
    setWizardData((prev) => (prev.estado_id === nuevoId ? prev : { ...prev, estado_id: nuevoId }));
  }, [esAltaNueva, estadoImpositivoAuto, wizardData.contrato_frame_id]);

  /*
    QUÉ TRÁMITE DECLARA CADA TIPO DE CONTRATO.

    El estado impositivo se vincula a la PLANTILLA, no al tipo de contrato, así que hay que ir por
    ese camino en cada fila de la lista. Se calcula una vez para todos en vez de una por opción.
  */
  const tramitePorContrato = useMemo(() => {
    const m = new Map<string, TipoImpositivo>();
    for (const c of contratos) {
      const t = tipoImpositivoDeContrato(c._id, contratoFrames, allEstados);
      if (t) m.set(c._id, t);
    }
    return m;
  }, [contratos, contratoFrames, allEstados]);

  const impositivosDelAbm = useMemo(() => estadosImpositivos(allEstados), [allEstados]);

  /*
    La lista de tipos que se ofrece.

    Con filtro puesto se muestran solo los de ese trámite… MÁS el que ya está elegido, aunque no
    coincida: si no, cambiar de filtro haría desaparecer de la lista el tipo que el contrato tiene
    guardado y el select quedaría mostrando un valor que no está entre sus opciones.
  */
  const contratosFiltradosPorTramite = useMemo(() => {
    // Sólo los activos (el elegido se conserva aunque no lo esté: ver `tiposDeContratoActivos`).
    const activos = tiposDeContratoActivos(contratos, wizardData.contrato_id);
    if (!filtroTramite) return activos;
    return activos.filter((c) => tramitePorContrato.get(c._id) === filtroTramite || c._id === wizardData.contrato_id);
  }, [contratos, filtroTramite, tramitePorContrato, wizardData.contrato_id]);

  /*
    SERVICIOS: el tipo de contrato elegido declara «Constancia de CUIT» (locación de servicios).

    Un servicio no se encuadra en convenio ni categoría —son datos del alta ante ARCA—, así que se
    esconden, la categoría deja de ser obligatoria y se suelta. El sueldo por jornada se carga a mano
    y el sueldo en mano sigue saliendo de jornada × jornadas; lo que cuelga de la categoría (neto,
    bruto, diario) queda en 0, como ya pasaba sin categoría. Es la misma regla que la solicitud del móvil.
  */
  // Sin convenio ni categoría según el trámite: hoy ninguno (ver `tramiteSinConvenioNiCategoria`).
  const esServicios = !!wizardData.contrato_id && tramiteSinConvenioNiCategoria(tramitePorContrato.get(wizardData.contrato_id));
  // Pedido de servicios: lleva convenio y categoría, pero sólo se ven los netos (ver `soloNeto` en `ImportesDelContrato`).
  const soloNetoWizard = !!wizardData.contrato_id && tramitePorContrato.get(wizardData.contrato_id) === 'constancia_cuit';
  // El estado impositivo del tipo (p. ej. «Pedido de Servicios»): el aviso de valor de referencia y los (*) van de su color.
  const nombreEstadoWizard = allEstados.find((e) => String(e.data?.id) === String(wizardData.estado_id))?.name || 'Pedido de Servicios';
  const colorReferenciaWizard = useColorDeEstado(soloNetoWizard ? nombreEstadoWizard : undefined) || '#f59e0b';
  const marcaReferencia = soloNetoWizard ? (
    <span className="ml-1 font-black normal-case tracking-normal" style={{ color: colorReferenciaWizard }} title="Valor de referencia">
      (*)
    </span>
  ) : null;

  /*
    EN UN CONTRATO NUEVO, EL IMPORTE POR JORNADA LO PROPONE LA ESCALA, como en la solicitud del móvil.

    Al cambiar la categoría o el tipo de contrato (del que salen el multiplicador y las jornadas) se
    propone `importePorJornadaDeCategoria`: la misma cuenta que el móvil. Se propone, no se impone: el
    campo sigue editable. Abrir el formulario NO es cambiarlos (ver `propuestaWizard` en la apertura),
    así que lo que pidió una solicitud o lo que trae una renovación no se pisa. Editar un contrato que
    ya existe tampoco: ahí manda lo que se pactó.
  */
  useEffect(() => {
    if (!selectedUserForWizard || !esAltaNueva || esServicios || !wizardData.categoria_sat_id) return;
    // Un tipo «importes en 0» (cambio de franco) no se paga: no hay importe que proponer.
    if (contratos.find((c) => c._id === wizardData.contrato_id)?.data?.importesEnCero) return;
    const clave = `${wizardData.categoria_sat_id}::${wizardData.contrato_id}`;
    if (propuestaWizard.current === clave) return;
    propuestaWizard.current = clave;
    const cat = allCategoriasSat.find((c) => String(c.data?.id) === String(wizardData.categoria_sat_id));
    const tipo = contratos.find((c) => c._id === wizardData.contrato_id);
    const propuesto = importePorJornadaDeCategoria(cat, Number(tipo?.data?.multiplicadorDiario) || null, Number(tipo?.data?.cantidadJornadas) || null);
    if (propuesto > 0) setWizardData((prev) => ({ ...prev, sueldo_jornada: propuesto }));
  }, [selectedUserForWizard, esAltaNueva, esServicios, wizardData.categoria_sat_id, wizardData.contrato_id, allCategoriasSat, contratos]);

  /*
    LAS MISMAS CUENTAS QUE LA SOLICITUD DE LA APP (ver `utils/jornadas.ts` e `ImportesDelContrato`).

    El alta del panel y la solicitud del móvil describen el mismo contrato, así que las jornadas, los
    meses del período y los importes salen de las mismas funciones: si no, el mismo período daba un
    número acá y otro allá, y quien aprobaba tenía que rehacer la cuenta a mano.
  */
  const diasSemanaWizard = wizardData.dias_rotativos ? Number(wizardData.dias_por_semana) || 0 : wizardData.dias_semana.length;
  // Sin fecha de baja (tiempo indeterminado) se cuenta sobre el mes del alta: ver `periodoDeCalculo`.
  const indeterminadoWizard = !!contratos.find((c) => c._id === wizardData.contrato_id)?.data?.esTiempoIndeterminado;
  /*
    EL TIPO DE CONTRATO SE ELIGE POR DÍAS SUELTOS (ver `modoFechas` en su ABM), igual que en la solicitud
    de la app: en vez de alta y baja se pintan los días en un calendario y cada uno es una jornada.
  */
  const porDiasSueltosWizard = contratos.find((c) => c._id === wizardData.contrato_id)?.data?.modoFechas === 'dias';
  /*
    SERVICIOS POR DÍA, CON DESDE/HASTA Y DÍAS DE LA SEMANA (27/11/2026, pedido del usuario).

    Un tipo que se contrata por días sueltos («Servicios Adicional», «Servicios Intercambio») pedía marcar
    los días uno por uno en el calendario, y «Cómo trabaja en este turno» no ofrecía días por semana ni
    jornadas: un mes de lunes a sábado eran veintipico de clics. Con trámite de constancia de CUIT no hay
    un alta por día ante ARCA que justifique el calendario, así que va como un período: desde y hasta, y
    los días de la semana que trabaja (en el panel del turno) arman la lista de días —una jornada cada
    uno—, que es lo que el contrato guarda igual que antes (`fechas_trabajadas`; el server deriva de ahí
    alta, baja, días y jornadas). Los tipos por día de ARCA («Jornada») siguen con el calendario: cada día
    marcado es un alta. La lista se rearma al tocar el desde, el hasta, los días o el tipo; no sola al
    abrir, para no cambiarle los días a una solicitud que se está aprobando.
  */
  // Por el trámite y no por `esServicios`: ése es «sin convenio ni categoría», que desde el 09/10 no es ninguno.
  const rangoConDiasWizard = porDiasSueltosWizard && tramitePorContrato.get(wizardData.contrato_id) === 'constancia_cuit';
  const fechasDeRango = (desde: string, hasta: string, dias: number[]) => {
    const fechas = fechasDelCalendario(desde, hasta, dias);
    return { fechas_trabajadas: fechas, cantidad_jornadas_laborales: fechas.length };
  };
  const cambiarFechaWizard = (campo: 'fecha_alta_contrato' | 'fecha_baja_contrato', valor: string) =>
    setWizardData((prev) => {
      const siguiente = campo === 'fecha_alta_contrato' ? { ...prev, fecha_alta_contrato: valor } : { ...prev, fecha_baja_contrato: valor };
      return rangoConDiasWizard ? { ...siguiente, ...fechasDeRango(siguiente.fecha_alta_contrato, siguiente.fecha_baja_contrato, siguiente.dias_semana) } : siguiente;
    });
  /*
    LA ESCALERA DE CONTRATACIÓN (29/11/2026): al agregar o configurar un miembro con un plazo fijo de alta temprana,
    qué plazo conviene según su antigüedad con la empresa elegida. Se ofrece («Usar fecha sugerida»), nunca se aplica
    sola. Si corresponde tiempo indeterminado no hay botón: el tipo se cambia a mano, con lo que eso arrastra.
  */
  /*
    EDITAR UN CONTRATO QUE YA EXISTE (29/11/2026, probado por el usuario: «Usar fecha sugerida» estiraba el mismo
    contrato). La sugerencia es para la PRÓXIMA renovación: se calcula desde el día siguiente a su baja —con este
    contrato como el anterior— y se muestra sólo como información, sin botón. El botón queda en altas y renovaciones.
  */
  const editaContratoExistente = !esAltaNueva;
  const diaSiguiente = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? new Date(Date.parse(`${iso.slice(0, 10)}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10) : '');
  // Editando un contrato que ya existe, la escalera no se muestra (03/12/2026, pedido del usuario): «para la próxima renovación» confundía.
  const sugerenciaWizard = useSugerenciaEscalera({
    activo: !!selectedUserForWizard && !editaContratoExistente,
    // Al aprobar una solicitud, la persona es la de la solicitud, no el documento de la solicitud.
    userId: (selectedUserForWizard as any)?.metadata?.solicitudUserId || selectedUserForWizard?._id,
    empresaId: wizardData.empresaContratoId,
    contratoId: wizardData.contrato_id,
    // Sin alta todavía, la sugerencia se calcula desde hoy: es la que pone las fechas por defecto (abajo).
    inicio: editaContratoExistente ? diaSiguiente(wizardData.fecha_baja_contrato || '') : /^\d{4}-\d{2}-\d{2}$/.test(wizardData.fecha_alta_contrato || '') ? wizardData.fecha_alta_contrato : hoyISO(),
    projectId,
  });
  /*
    EN ALTAS NUEVAS LA BAJA SUGERIDA SE PRECARGA SOLA (29/11/2026, pedido del usuario): vacía o puesta por la escalera,
    se completa y se sigue actualizando; escrita a mano, no se toca (ver `usePrecargaEscalera`). Editar un contrato
    existente no toca fechas.
  */
  const precargaWizard = usePrecargaEscalera({
    activa: !!selectedUserForWizard && !editaContratoExistente && !porDiasSueltosWizard,
    sugerencia: sugerenciaWizard,
    baja: wizardData.fecha_baja_contrato,
    ponerBaja: (f) => cambiarFechaWizard('fecha_baja_contrato', f),
  });
  /*
    LAS FECHAS SUGERIDAS, PUESTAS POR DEFECTO (06/12/2026, pedido del usuario, como en la solicitud del celular). En un
    alta con las dos fechas vacías, si la escalera sugiere un plazo fijo (calculado desde hoy), el alta va a hoy y la
    baja la completa la precarga de arriba con el fin sugerido. Una sola vez por persona: si después se borran o se
    cambian, no se vuelven a poner. Se pueden cambiar; la sugerencia se recalcula con el nuevo inicio.
  */
  const fechasPuestasWizard = useRef<string | null>(null);
  const personaDelWizard = selectedUserForWizard?._id || null;
  useEffect(() => {
    if (!personaDelWizard) fechasPuestasWizard.current = null;
  }, [personaDelWizard]);
  useEffect(() => {
    const s = sugerenciaWizard;
    if (!s || s.resultado !== 'plazo_fijo' || !s.fin || editaContratoExistente || porDiasSueltosWizard || !personaDelWizard) return;
    if (wizardData.fecha_alta_contrato || wizardData.fecha_baja_contrato || fechasPuestasWizard.current === personaDelWizard) return;
    fechasPuestasWizard.current = personaDelWizard;
    cambiarFechaWizard('fecha_alta_contrato', hoyISO());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sugerenciaWizard]);
  const fechasDeLaEscaleraWizard = !!personaDelWizard && fechasPuestasWizard.current === personaDelWizard && wizardData.fecha_alta_contrato === hoyISO() && precargaWizard.estado === 'precargada';
  // El tipo «a prueba» de la escalera: no lleva baja, se avisa cuándo termina la prueba.
  const configEscalera = useConfigEscalera();
  /*
    LOS TRES PASOS DE LA SOLICITUD DE CONTRATACIÓN DE LA APP (27/11/2026, pedido del usuario): la persona,
    el tipo de contrato con sus fechas, y recién después el resto. Hasta que no estén el tipo y las fechas,
    lo demás se ve pero apagado (`fieldset disabled`): rol, empresa, área y turno, categoría e importes
    dependen de ellos. Editando o aprobando ya vienen cargados, así que nada queda apagado. Sin tipos de
    contrato configurados no hay qué elegir y no se traba.
  */
  const paso2Completo = (!!wizardData.contrato_id || contratos.length === 0) && (porDiasSueltosWizard && !rangoConDiasWizard ? wizardData.fechas_trabajadas.length > 0 : !!wizardData.fecha_alta_contrato && (indeterminadoWizard || !!wizardData.fecha_baja_contrato));
  /** Lo que explica el importe total, debajo del campo (ver `resumenTotal` en `ImportesDelContrato`). */
  const fechaARWizard = (f: string) => (f ? new Date(`${f}T00:00:00`).toLocaleDateString('es-AR') : '');
  const resumenDelTotalWizard = {
    tipoContrato: [contratos.find((c) => c._id === wizardData.contrato_id)?.name, wizardData.contrato_id ? estadoImpositivoPorTipo(allEstados, tramitePorContrato.get(wizardData.contrato_id))?.name : ''].filter(Boolean).join(' · '),
    periodo: porDiasSueltosWizard
      ? [...wizardData.fechas_trabajadas].sort().map(fechaARWizard).join(', ')
      : wizardData.fecha_alta_contrato
        ? indeterminadoWizard
          ? `Desde el ${fechaARWizard(wizardData.fecha_alta_contrato)} (tiempo indeterminado)`
          : `Del ${fechaARWizard(wizardData.fecha_alta_contrato)} al ${fechaARWizard(wizardData.fecha_baja_contrato)}`
        : '',
    areaTurno: wizardData.areaShiftAssignments
      .flatMap((a) => {
        const area = allAreas.find((x: any) => String(x._id) === String(a.areaId)) as any;
        return a.shiftIds.map((sid) => {
          const turno = allShifts.find((x: any) => String(x._id) === String(sid)) as any;
          const h = turno ? textoHorarioTurno(horarioDelTurno(project as any, sedeDe(a.sedeId), turno), ' a ') : '';
          const horario = h ? ` (${h})` : '';
          const sede = nombreDeSedeId(sedeDe(a.sedeId));
          return `${area?.name || 'Área'}${sede ? ` · ${sede}` : ''} · ${turno?.name || 'Turno'}${horario}`;
        });
      })
      .join('; '),
    dias: porDiasSueltosWizard
      ? `${wizardData.fechas_trabajadas.length} ${wizardData.fechas_trabajadas.length === 1 ? 'día marcado' : 'días marcados'}`
      : wizardData.dias_rotativos
        ? 'Rotativos'
        : [textoDeDias(wizardData.dias_semana), wizardData.dias_por_semana ? `${wizardData.dias_por_semana} por semana` : ''].filter(Boolean).join(' · '),
  };
  /*
    «Alta: 05/10/2026 · Baja: 05/10/2026», como la columna «Último contrato» de las tablas (02/11/2026,
    pedido del usuario: antes era «05 oct 2026 → 05 oct 2026»). Por días sueltos, del primero al último.
  */
  const periodoAltaBajaWizard = (() => {
    const fechas = porDiasSueltosWizard ? [...wizardData.fechas_trabajadas].sort() : [wizardData.fecha_alta_contrato, wizardData.fecha_baja_contrato];
    const desde = fechas[0];
    const hasta = fechas[fechas.length - 1];
    if (!desde) return null;
    return { desde: fechaDDMMAAAA(desde), hasta: hasta ? fechaDDMMAAAA(hasta) : 'Indeterminado' };
  })();
  const periodoWizard = periodoDeCalculo(wizardData.fecha_alta_contrato, wizardData.fecha_baja_contrato, indeterminadoWizard && !porDiasSueltosWizard);
  // «Cantidad de jornadas» del tipo de contrato (un plazo fijo, 30): manda sobre el calendario y no se ajusta.
  const tipoDelWizard = contratos.find((c) => c._id === wizardData.contrato_id);
  const jornadasFijadasWizard = jornadasFijadasPorElTipo(tipoDelWizard?.data?.cantidadJornadas, porDiasSueltosWizard, periodoWizard.desde, periodoWizard.hasta, wizardData.dias_rotativos ? [] : wizardData.dias_semana);
  const jornadasCalculadasWizard = jornadasCalculadasDelPedido({ porDiasSueltos: porDiasSueltosWizard, fechas: wizardData.fechas_trabajadas, rotativos: wizardData.dias_rotativos, desde: periodoWizard.desde, hasta: periodoWizard.hasta, dias: wizardData.dias_semana, jornadasDelTipo: tipoDelWizard?.data?.cantidadJornadas });
  /**
   * Los días marcados en el calendario, y lo que se deduce de ellos: el período (primero y último),
   * los días de la semana que tocan y las jornadas (una por día). Misma cuenta que `elegirDiasSueltos`
   * de la solicitud de mobile; el server la vuelve a hacer al guardar.
   */
  const elegirDiasSueltosWizard = (fechas: string[]) => {
    const dias = [...new Set(fechas.filter(Boolean))].sort();
    const diasSemana = [...new Set(dias.map((d) => new Date(`${d}T00:00:00`).getDay()))].sort((a, b) => a - b);
    setAjusteJornadas({ ajustado: false, motivo: '', nota: '' });
    setWizardData((prev) => ({
      ...prev,
      fechas_trabajadas: dias,
      fecha_alta_contrato: dias[0] || prev.fecha_alta_contrato,
      fecha_baja_contrato: dias[dias.length - 1] || '',
      dias_semana: diasSemana,
      dias_por_semana: diasSemana.length || prev.dias_por_semana,
      dias_rotativos: false,
      cantidad_jornadas_laborales: dias.length,
    }));
  };
  const mesesEqWizard = mesesEquivalentes(periodoWizard.desde, periodoWizard.hasta, wizardData.dias_semana, porDiasSueltosWizard ? wizardData.fechas_trabajadas : undefined);
  /** El ajuste manual de las jornadas es de la pantalla: al contrato va el número final. */
  const [ajusteJornadas, setAjusteJornadas] = useState<{ ajustado: boolean; motivo: string; nota: string }>({ ajustado: false, motivo: '', nota: '' });
  const datosJornadasWizard = {
    desde: periodoWizard.desde,
    hasta: periodoWizard.hasta,
    diasPorSemana: String(wizardData.dias_por_semana || ''),
    dias: wizardData.dias_semana,
    rotativos: wizardData.dias_rotativos,
    jornadas: String(wizardData.cantidad_jornadas_laborales || ''),
    calculadas: jornadasCalculadasWizard,
    ajustado: ajusteJornadas.ajustado,
    motivo: ajusteJornadas.motivo,
    nota: ajusteJornadas.nota,
  };
  const erroresJornadasWizard = erroresDeJornadas(datosJornadasWizard);
  // Fijadas por el tipo con días rotativos: no hay ajuste a mano que conservar (con días fijos sí se ajustan, 12/11/2026).
  useEffect(() => {
    if (jornadasFijadasWizard !== null && wizardData.dias_rotativos && ajusteJornadas.ajustado) setAjusteJornadas({ ajustado: false, motivo: '', nota: '' });
  }, [jornadasFijadasWizard, wizardData.dias_rotativos, ajusteJornadas.ajustado]);
  useEffect(() => {
    if (ajusteJornadas.ajustado || jornadasCalculadasWizard === null) return;
    setWizardData((prev) => (prev.cantidad_jornadas_laborales === jornadasCalculadasWizard ? prev : { ...prev, cantidad_jornadas_laborales: jornadasCalculadasWizard }));
  }, [jornadasCalculadasWizard, ajusteJornadas.ajustado]);

  /*
    LÍMITES DEL TIPO DE CONTRATO: horas por jornada y días por semana (se cargan en Contratos).

    Mismo criterio que la solicitud: los días se acotan en el momento y las horas se avisan y frenan el
    guardado, porque cuál de las dos puntas corregir lo decide quien carga.
  */
  const contratoDelWizard = contratos.find((c) => c._id === wizardData.contrato_id) || null;
  /*
    IMPORTES EN 0 (27/10/2026): el tipo es un cambio de franco —el día trabajado reemplaza a uno de
    franco y no se paga—. El importe por jornada queda en 0 (de él salen todos los demás, que quedan en
    0 solos) y los campos se bloquean. El server también los guarda en cero.
  */
  const importesEnCeroWizard = !!contratoDelWizard?.data?.importesEnCero;
  /*
    EL IMPORTE NO ES EL DE LA ESCALA VIGENTE (28/10/2026). Al aprobar una solicitud se abre con lo que
    pidió el móvil, y la «Diferencia diaria neto» se mide contra eso: arranca en 0 aunque el número sea
    de otro grupo o de una cuenta vieja (pasó con un G7 «Jornada» que traía el bruto del G6 ÷ 30). Se
    avisa con la cuenta de la escala y se ofrece usarla; no se pisa solo, porque puede ser a propósito.
  */
  const categoriaDelWizard = allCategoriasSat.find((c) => String(c.data?.id) === String(wizardData.categoria_sat_id));
  const jornadaDeLaEscalaWizard = !esServicios && !importesEnCeroWizard && categoriaDelWizard ? importePorJornadaDeCategoria(categoriaDelWizard, Number(contratoDelWizard?.data?.multiplicadorDiario) || null, Number(contratoDelWizard?.data?.cantidadJornadas) || null) : 0;
  const fmtPesos = (n: number) => `$ ${n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const importeFueraDeEscalaWizard =jornadaDeLaEscalaWizard > 0 && Number(wizardData.sueldo_jornada) > 0 && Math.abs(Number(wizardData.sueldo_jornada) - jornadaDeLaEscalaWizard) > 0.01;
  /*
    FORMAS DE PAGO (28/10/2026): son del TIPO de contrato, no se eligen acá. Si todas piden datos bancarios y
    a la persona le faltan, un alta nueva no se puede guardar (el server aplica la misma regla).
  */
  const rechazoFormaPago = esAltaNueva ? rechazoPorDatosBancarios(formasDelTipo(formasPago, contratoDelWizard?.data), (selectedUserForWizard?.metadata as any) || null) : null;
  useEffect(() => {
    if (importesEnCeroWizard && Number(wizardData.sueldo_jornada) !== 0) setWizardData((prev) => ({ ...prev, sueldo_jornada: 0 }));
  }, [importesEnCeroWizard, wizardData.sueldo_jornada]);
  const limiteHorasWizard = contratoDelWizard?.data?.horasPorJornada ?? null;
  const limiteDiasWizard = contratoDelWizard?.data?.diasPorSemana ?? null;
  const duracionHorarioWizard = horasDelHorario(wizardData.hora_inicio, wizardData.hora_fin);
  const horarioExcedidoWizard = limiteHorasWizard != null && duracionHorarioWizard != null && duracionHorarioWizard > limiteHorasWizard;
  /*
    LOS TURNOS ELEGIDOS A LOS QUE EL HORARIO SE LES SALE (ver `horarioDentroDelTurno`).

    Que alguien entre antes o se quede después de su turno es legítimo y hay que poder contratarlo así;
    lo que no puede pasar es que se guarde sin que nadie lo haya visto. Por eso es un aviso, no un error.
  */
  const turnosFueraDeHorario = useMemo(() => {
    if (!wizardData.hora_inicio || !wizardData.hora_fin) return [];
    return wizardData.areaShiftAssignments
      // El horario del turno en este proyecto y sede (04/12/2026): contra ése se avisa, no contra el del catálogo.
      .flatMap((a) => a.shiftIds.map((id) => {
        const sh = allShifts.find((s) => String(s._id) === String(id));
        return sh ? conHorarioDelProyecto(sh, project as any, sedeDe((a as any).sedeId)) : undefined;
      }))
      .filter((sh): sh is NonNullable<typeof sh> => !!sh && !!sh.startTime && !!sh.endTime)
      .filter((sh) => !horarioDentroDelTurno(sh.startTime, sh.endTime, wizardData.hora_inicio, wizardData.hora_fin));
  }, [wizardData.areaShiftAssignments, wizardData.hora_inicio, wizardData.hora_fin, allShifts, project]);
  /*
    CÓMO TRABAJA EN ESE TURNO: los días, el horario y las jornadas, adentro del turno que se eligió.

    Es una sola cosa —cuántos días por semana y cuáles trabaja en ese turno, a qué hora entra y sale,
    y cuántas jornadas suma el contrato— y estaba repartida en tres lugares del formulario, dos de
    ellos antes de que se supiera de qué turno se hablaba. Va adentro del área desplegada, debajo de
    los turnos, para que se lea como lo que es: la continuación de haber elegido ese turno.

    Es una función y no un bloque suelto porque se dibuja en dos lugares: adentro del área elegida y,
    cuando el proyecto no tiene áreas configuradas, sola —ahí no hay turno al que pertenecer, y
    esconderla dejaría el contrato sin días, sin horario y sin jornadas—.

    Cuántos días por semana se admiten como MÁXIMO lo sigue mandando el tipo de contrato
    (`limiteDiasWizard`): el turno dice cuáles, el contrato cuántos.
  */
  const panelComoTrabaja = (titulo: string) => (
    <div className="space-y-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white/60 dark:bg-gray-900/30 p-4">
      <p className="text-[11px] font-bold uppercase tracking-widest text-gray-400">{titulo}</p>
      {/*
        Los días de la semana. EL MISMO componente que la Solicitud de Contratación de mobile.

        Va arriba del horario porque es la otra mitad del mismo dato: esto dice qué días, el horario
        dice a qué hora. Estaban separados —uno acá y el otro solo en mobile— y el escritorio
        guardaba 5 jornadas fijas sin que nadie lo eligiera.
      */}
      {porDiasSueltosWizard && !rangoConDiasWizard ? (
        /* Con días sueltos de ARCA no hay días por semana que elegir: salen de los días marcados arriba. Servicios por día va al revés (`rangoConDiasWizard`): los días de la semana arman la lista. */
        <div className="md:col-span-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white/60 dark:bg-gray-900/40 p-2.5 text-[11px] text-gray-500 dark:text-gray-400">
          {wizardData.fechas_trabajadas.length > 0 ? (
            <>
              <span className="font-semibold text-gray-700 dark:text-gray-200">
                {wizardData.fechas_trabajadas.length} {wizardData.fechas_trabajadas.length === 1 ? 'jornada' : 'jornadas'}
              </span>
              : {wizardData.fechas_trabajadas.map((d) => new Date(`${d}T00:00:00`).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })).join(' · ')}
            </>
          ) : (
            'Marcá los días en el calendario de arriba: de ahí salen las jornadas y los días que trabaja.'
          )}
        </div>
      ) : (
      <div className="md:col-span-2 space-y-3">
        <DiasDeTrabajo jornadas={wizardData.dias_por_semana} onJornadas={(n) => setWizardData((prev) => ({ ...prev, dias_por_semana: limiteDiasWizard != null ? Math.min(n, limiteDiasWizard) : n }))} rotativos={wizardData.dias_rotativos} onRotativos={(v) => setWizardData((prev) => ({ ...prev, dias_rotativos: v }))} dias={wizardData.dias_semana} onDias={(d) => setWizardData((prev) => ({ ...prev, dias_semana: d, ...(rangoConDiasWizard ? fechasDeRango(prev.fecha_alta_contrato, prev.fecha_baja_contrato, d) : {}) }))} limiteContrato={limiteDiasWizard} desde={wizardData.fecha_alta_contrato} hasta={wizardData.fecha_baja_contrato} jornadasTotales={wizardData.cantidad_jornadas_laborales} onJornadasTotales={rangoConDiasWizard ? undefined : (n) => setWizardData((prev) => ({ ...prev, cantidad_jornadas_laborales: n }))} sinRotativos={rangoConDiasWizard} />
        {/* Servicios por día: las jornadas son los días que caen entre el desde y el hasta; no hay nada que ajustar a mano. */}
        {rangoConDiasWizard && (
          <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white/60 dark:bg-gray-900/40 p-2.5 text-[11px] text-gray-500 dark:text-gray-400">
            <p className="text-[11px] font-bold uppercase tracking-widest text-gray-400">Cantidad de jornadas</p>
            <p className="mt-1 text-base font-bold text-gray-900 dark:text-white">{wizardData.fechas_trabajadas.length}</p>
            <p className="mt-1">
              {wizardData.fechas_trabajadas.length > 0
                ? `Una por cada día que trabaja entre el desde y el hasta: ${wizardData.fechas_trabajadas.map((d) => new Date(`${d}T00:00:00`).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })).join(' · ')}`
                : 'Salen solas del desde, el hasta y los días de la semana: todavía no cae ninguno en ese período.'}
            </p>
          </div>
        )}
      </div>
      )}
      {/*
        EL HORARIO, QUE YA VIENE PUESTO CON EL DEL TURNO.

        Se llama «Modificar» porque es lo que se hace acá: el turno elegido lo completa, y esto es
        para cuando esta persona entra o sale a otra hora que el turno. Inicio y fin van juntos —son
        las dos puntas de lo mismo— con una sola aclaración debajo del par.
      */}
      <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4">
        <label className="md:col-span-2 block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1 -mb-2">
          <FontAwesomeIcon icon={faClock} className="mr-1" />
          Modificar Horario (Entrada - Salida) <span className="text-red-500">*</span>
        </label>
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Entrada</label>
          <SelectorHora valor={wizardData.hora_inicio} onCambio={(h) => setWizardData((prev) => ({ ...prev, hora_inicio: h, hora_fin: !prev.hora_fin && h && limiteHorasWizard != null ? sumarMinutos(h, limiteHorasWizard * 60) : prev.hora_fin }))} etiqueta="Entrada" placeholder="Entrada" className="input-field w-full" />
        </div>
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Salida</label>
          {/* `desde`: en la salida, cada hora muestra cuántas horas da la jornada. */}
          <SelectorHora valor={wizardData.hora_fin} onCambio={(h) => setWizardData((prev) => ({ ...prev, hora_fin: h }))} etiqueta="Salida" placeholder="Salida" className="input-field w-full" desde={wizardData.hora_inicio} />
        </div>
        {horarioExcedidoWizard ? (
          <p className="md:col-span-2 text-[11px] font-medium text-red-600 dark:text-red-400 ml-1 -mt-2">
            El tipo de contrato admite hasta {limiteHorasWizard} h por jornada y el horario suma {duracionHorarioWizard?.toLocaleString('es-AR', { maximumFractionDigits: 2 })} h. Ajustá la entrada o la salida.
          </p>
        ) : (
          <p className="md:col-span-2 text-[10px] text-gray-400 ml-1 -mt-2">Se completa con el horario del turno elegido; cambialo si esta persona entra o sale a otra hora.{limiteHorasWizard != null ? ` Hasta ${limiteHorasWizard} h por jornada, según el tipo de contrato.` : ''}</p>
        )}
        {/* Se sale del turno: se avisa y se guarda igual (ver `turnosFueraDeHorario`). */}
        {turnosFueraDeHorario.length > 0 && (
          <p className="md:col-span-2 text-[11px] font-medium text-amber-600 dark:text-amber-400 ml-1 -mt-1">
            Ojo: {wizardData.hora_inicio} a {wizardData.hora_fin} se sale {turnosFueraDeHorario.length === 1 ? 'del turno' : 'de los turnos'} {turnosFueraDeHorario.map((sh) => `${sh.name} (${sh.startTime} a ${sh.endTime})`).join(', ')}. Se puede guardar igual.
          </p>
        )}
      </div>
      {/* Las jornadas que se pagan: se calculan con las fechas y los días, y se ajustan a mano con motivo.
          Con días sueltos son los días marcados y no se pregunta (igual que en la solicitud de la app). */}
      {!porDiasSueltosWizard && (
      <div className="md:col-span-2">
        <JornadasSolicitud
          fijadasPorTipo={jornadasFijadasWizard !== null ? tipoDelWizard?.name : null}
          desde={periodoWizard.desde}
          hasta={periodoWizard.hasta}
          aviso={avisoIndeterminado(wizardData.fecha_alta_contrato, indeterminadoWizard)}
          rotativos={wizardData.dias_rotativos}
          calculadas={jornadasCalculadasWizard}
          dias={wizardData.dias_semana}
          valor={String(wizardData.cantidad_jornadas_laborales || '')}
          onValor={(v) => setWizardData((prev) => ({ ...prev, cantidad_jornadas_laborales: Number(v) || 0 }))}
          ajustado={ajusteJornadas.ajustado}
          motivo={ajusteJornadas.motivo}
          nota={ajusteJornadas.nota}
          onEditarManual={() => setAjusteJornadas((a) => ({ ...a, ajustado: true }))}
          onCancelarAjuste={() => {
            setAjusteJornadas({ ajustado: false, motivo: '', nota: '' });
            if (jornadasCalculadasWizard !== null) setWizardData((prev) => ({ ...prev, cantidad_jornadas_laborales: jornadasCalculadasWizard }));
          }}
          onMotivo={(m) => setAjusteJornadas((a) => ({ ...a, motivo: m }))}
          onNota={(n) => setAjusteJornadas((a) => ({ ...a, nota: n }))}
          errores={erroresJornadasWizard}
          mostrarErrores
        />
      </div>
      )}
    </div>
  );

  useEffect(() => {
    // Con días sueltos los días de la semana salen del calendario: recortarlos desarmaría lo marcado.
    if (limiteDiasWizard == null || porDiasSueltosWizard) return;
    setWizardData((prev) => {
      if ((Number(prev.dias_por_semana) || 0) <= limiteDiasWizard) return prev;
      const lunesPrimero = [1, 2, 3, 4, 5, 6, 0];
      const dias = prev.dias_rotativos
        ? prev.dias_semana
        : lunesPrimero
            .filter((d) => prev.dias_semana.includes(d))
            .slice(0, limiteDiasWizard)
            .sort((a, b) => a - b);
      return { ...prev, dias_por_semana: limiteDiasWizard, dias_semana: dias };
    });
  }, [limiteDiasWizard, porDiasSueltosWizard]);
  // Al soltar la categoría, el importe que venía de su escala (bruto) pasa a NETO: en un Pedido de
  // servicios se paga el neto. Misma regla que la solicitud del móvil.
  useEffect(() => {
    if (!esServicios || !wizardData.categoria_sat_id) return;
    const proporcion = proporcionNetoDeCategoria(allCategoriasSat.find((c) => String(c.data?.id) === String(wizardData.categoria_sat_id)));
    setWizardData((prev) => ({ ...prev, categoria_sat_id: '', ...(proporcion && Number(prev.sueldo_jornada) > 0 ? { sueldo_jornada: Math.round(Number(prev.sueldo_jornada) * proporcion * 100) / 100 } : {}) }));
  }, [esServicios, wizardData.categoria_sat_id, allCategoriasSat]);

  const sedeName = useMemo(() => {
    if (!project) return null;
    return (project as any).metadataResolutions?.sede?.name || (project as any).metadataResolutions?.sede?.data?.nombre || null;
  }, [project]);

  const [client, setClient] = useState<any>(null);

  useEffect(() => {
    if (project && typeof project.clientId === 'string' && !clientName) {
      // fetch client
      projectsAPI.getClient(project.clientId).then(setClient).catch(console.error);
    }
  }, [project, clientName]);

  const displayedClientName = client?.name || clientName || 'Cliente';

  // Unificamos los IDs de usuarios asignados (cruce entre la lista del proyecto y los metadatos de los usuarios)
  const assignedUserIds = useMemo(() => {
    if (!project || !projectId) return [];

    // 1. Usuarios explícitamente asignados en el objeto Proyecto
    const fromProject = ((project.assignedUsers as any[]) || []).map((u) => (typeof u === 'string' ? u : u._id));

    return Array.from(new Set(fromProject));
  }, [project, projectId]);

  const activeAddFiltersCount = useMemo(() => [filterRole, filterRoleFrame, filterProject].filter(Boolean).length + (filterTiposContrato.length > 0 ? 1 : 0), [filterRole, filterRoleFrame, filterProject, filterTiposContrato]);

  /*
    FILTRO POR TIPO DE CONTRATO (29/11/2026, pedido del usuario: «poder seleccionar varios en un modal con los badges
    de los que muestra, con multicheck»). Es el nombre del contrato que rige de cada candidato —lo mismo que dice la
    columna «Contrato»—, o «Sin contrato». Las opciones son los que aparecen en la lista cargada, con cuántos hay de
    cada uno; lo ya elegido queda aunque no aparezca en esta página. Como los otros filtros de este modal, filtra
    la página cargada.
  */
  const tipoDeContratoDelCandidato = (u: User): string => (u.contratoQueRige ? u.contratoQueRige.nombre_contrato || 'Contrato' : 'Sin contrato');
  const opcionesTipoContrato = useMemo(() => {
    const cuenta = new Map<string, number>();
    for (const u of showAddModal ? candidateUsers : allUsers) {
      if (assignedUserIds.includes(u._id)) continue;
      const t = tipoDeContratoDelCandidato(u);
      cuenta.set(t, (cuenta.get(t) || 0) + 1);
    }
    for (const t of filterTiposContrato) if (!cuenta.has(t)) cuenta.set(t, 0);
    return [...cuenta.entries()].sort((a, b) => (a[0] === 'Sin contrato' ? 1 : b[0] === 'Sin contrato' ? -1 : a[0].localeCompare(b[0], 'es'))).map(([nombre, n]) => ({ id: nombre, nombre, insignia: String(n) }));
  }, [candidateUsers, allUsers, showAddModal, assignedUserIds, filterTiposContrato]);

  // Filtered Users (candidates to add) - only search by name or email
  const filtrarCandidatos = (source: User[]) =>
    source.filter((user) => {
      // 1. Exclude already assigned
      if (assignedUserIds.includes(user._id)) return false;

      // 2. Búsqueda: la resuelve el server (param email). Acá sólo filtros secundarios.

      // 3. Filter by Role
      if (filterRole) {
        if (!user.roles?.some((r) => r.name === filterRole)) return false;
      }

      // 4. Filter by Role Frame (contratos/proyectos + propios del usuario en metadata.roles_frame)
      if (filterRoleFrame) {
        const ownRFNames = (((user.metadata as any)?.rolesFrameIds || (user.metadata as any)?.roles_frame || []) as any[]).map((rf: any) => (typeof rf === 'object' ? rf?.name : allRoleFrames.find((i) => i._id === rf)?.name)).filter(Boolean) as string[];
        const userRFs = Array.from(new Set([...(user.externalInfo?.rolFrames || []), ...ownRFNames]));
        if (!userRFs.includes(filterRoleFrame)) return false;
      }

      // 5. Filter by Project
      if (filterProject) {
        const metadataProjects = user.metadata?.projects || [];
        const hasProject = metadataProjects.some((p) => p.nombre_proyecto === filterProject);
        if (!hasProject) return false;
      }

      // 6. Tipo de contrato: cualquiera de los elegidos.
      if (filterTiposContrato.length > 0 && !filterTiposContrato.includes(tipoDeContratoDelCandidato(user))) return false;

      return true;
    });
  const filteredCandidates = useMemo(() => {
    // When in Add Modal, we use candidateUsers (which contains active users from API)
    return filtrarCandidatos(showAddModal ? candidateUsers : allUsers);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allUsers, candidateUsers, showAddModal, assignedUserIds, filterRole, filterRoleFrame, filterProject, filterTiposContrato, allRoleFrames]);
  const { filas: candidatosEnTabla, todas: todosLosCandidatos } = useTodasLasFilas(filteredCandidates, async () =>
    filtrarCandidatos(
      await traerTodas(async (n) => {
        const r = await usersAPI.list({ page: n, limit: 200, metadataActivo: 'true', email: searchTerm || undefined, slimProjects: true, conContrato: true });
        return { filas: r.users, total: r.pagination.total };
      }),
    ),
  );

  // El equipo real es lo que devuelve la consulta por projectId (allUsers, versión liviana);
  // no depende de project.assignedUsers (que puede quedar desincronizado).
  const teamMembers = useMemo(() => allUsers, [allUsers]);

  /*
    EL TÍTULO DEL FORMULARIO (06/12/2026, pedido del usuario): «Agregar Miembro» cuando arma un contrato nuevo (`esAltaNueva`,
    también para quien ya figura en el equipo por un contrato de otro proyecto) y «Editar Miembro» cuando toca uno que
    existe. Antes decía «Configurar Miembro» con sólo estar en el equipo, aunque fuera a crear un contrato.
  */

  /** Personas distintas asignadas como coordinadoras (una puede coordinar varias combinaciones área/turno). */
  const coordinadoresCount = useMemo(() => {
    const coordIds = new Set((project?.coordinatorAssignments || []).map((asm) => (typeof asm.userId === 'object' ? asm.userId?._id : asm.userId)).filter(Boolean));
    return coordIds.size;
  }, [project?.coordinatorAssignments]);

  const displayedCount = useMemo(() => {
    if (activeTab === 'equipo') {
      return teamTotal;
    }
    if (activeTab === 'coordinadores') {
      return coordinadoresCount;
    }
    if (activeTab === 'solicitudes') {
      return solicitudesCount;
    }
    return teamMembers.length;
  }, [activeTab, teamTotal, coordinadoresCount, solicitudesCount, teamMembers.length]);

  // ¿Hay en el equipo alguien que pueda tener un área a cargo? Ver `coordinaAreas`.
  const hasMobileCoordinator = useMemo(() => teamMembers.some((u) => coordinaAreas(u.roles)), [teamMembers]);

  /**
   * Códigos de CCT habilitados para la empleadora elegida en el contrato.
   *
   * ARCA no tiene un catálogo global de categorías: el combo `l_CatCCT` viene filtrado por convenio y
   * solo ofrece los de los CCT que la empleadora tiene habilitados. Una categoría de otro convenio
   * pasa todos los controles y llega mal, porque el convenio no viaja en el TXT (ARCA lo infiere del
   * código de categoría).
   *
   * `null` = no filtrar. Pasa cuando todavía no se eligió empresa, cuando la empresa no tiene
   * convenios cargados, o cuando el catálogo de Convenios no se pudo leer: en los tres casos, filtrar
   * dejaría el select vacío sin que el operador pueda hacer nada al respecto desde acá. El checklist
   * de Datos ARCA ya marca esos casos por su cuenta.
   */
  // Acotados por los convenios del proyecto, si los declaró: misma regla que la solicitud de la app.
  const conveniosDeLaEmpleadora = useMemo(
    () =>
      codigosDeConveniosDelProyecto(
        codigosDeConveniosDeLaEmpleadora(
          companies.find((c) => c._id === wizardData.empresaContratoId),
          allConvenios,
        ),
        project?.convenioIds || [],
        allConvenios,
      ),
    [companies, allConvenios, wizardData.empresaContratoId, project?.convenioIds],
  );
  /** El proyecto declaró sus convenios y acotan la lista: los textos dicen «del proyecto», no «de la empleadora». */
  const conveniosAcotadosPorProyecto = (project?.convenioIds || []).length > 0;

  /**
   * Los convenios que se pueden elegir. NUNCA el catálogo entero (~2.669): solo los de la empleadora.
   *
   * Se muestra cuántas categorías tiene cada uno porque es lo que dice si elegirlo va a servir de
   * algo: un convenio registrado ante ARCA pero sin categorías cargadas en WeProdu deja el select de
   * abajo vacío, y sin el número eso parece un error de la pantalla.
   *
   * Un convenio SIN categorías no se ofrece —no hay nada que filtrar con él— salvo que sea el que
   * está elegido: sacarlo de la lista mientras está seleccionado haría saltar el select a otro valor.
   */
  /**
   * Cambiar de convenio con una categoría ya elegida.
   *
   * Si la categoría no es del convenio nuevo se limpia, porque dejarla sería mostrar un encuadre y
   * guardar otro — y lo que viaja a ARCA es la categoría, no el convenio. Se avisa en la pantalla:
   * un campo obligatorio que se vacía solo, en silencio, se descubre recién al intentar guardar.
   *
   * Los sueldos derivados (neto, bruto, diario, diferencia) se recalculan solos: cuelgan de
   * `categoria_sat_id` en el efecto de auto-cálculo, y con la categoría vacía vuelven a 0.
   */
  const cambiarConvenioFiltro = (nuevo: string) => {
    setConvenioFiltro(nuevo);
    // El escape hatch es por convenio: al cambiar de convenio vuelve a su default.
    setModalCategoriasConvenio(false);
    setMotivoValoracion('');
    setAvisoConvenio('');
    if (!nuevo || !wizardData.categoria_sat_id) return;
    const cat = allCategoriasSat.find((c) => String(c.data?.id) === String(wizardData.categoria_sat_id));
    if (String(cat?.data?.convenio || '').trim() !== nuevo) {
      setWizardData((prev) => ({ ...prev, categoria_sat_id: '' }));
      setAvisoConvenio('Se limpió la categoría: no pertenece al convenio elegido.');
    }
  };

  /*
    LA VALORACIÓN QUE RIGE PARA EL ROL Y EL TIPO DE CONTRATO ELEGIDOS: la del proyecto, salvo que el
    proyecto tenga una excepción para esa combinación («Camarógrafo con Jornada, siempre Oro»). Es la que filtra las categorías, la que elige
    la por defecto y contra la que se pide motivo — lo mismo que revalida el server.
  */
  /*
    Las excepciones son para contratos NUEVOS (Agregar miembro, aprobar una solicitud). Editar uno que
    ya existe lo mide contra la regla con la que nació, o la del proyecto — lo mismo que el server
    (`reglaDeValoracion`), con el mismo criterio de «edición» que el guardado (`isUpdate`/índice).
  */
  const wizardEditaContrato = !approvingSolicitudId && !renovando && (editingContractIndex != null || (!!selectedUserForWizard && teamMembers.some((m) => m._id === selectedUserForWizard._id)));
  /** Si ese dato de ARCA está bloqueado en esta edición (ver `datosArcaOriginales`). */
  const bloqueadoArca = (campo: string) => !!datosArcaOriginales && campo in datosArcaOriginales;
  const tituloBloqueoArca = 'Dato de ARCA: no se cambia editando el contrato. Para otro tipo, otras fechas u otra empresa, hacé una renovación o un contrato nuevo.';
  /*
    LA REGLA DEL ALTA VIGENTE (05/11/2026; nueva el 21/11/2026, ver `hooks/useContratoEnFechas.ts`): un alta
    mensual en esas fechas deja sólo Servicios; una por jornada, sólo frena otra alta con la misma empresa.
    En un contrato nuevo, siempre. EDITAR MIEMBRO: sólo si cambió lo que la decide —tipo, fechas o empresa—,
    y sin contar el contrato que se edita; igual que el server. Sin baja cargada todavía se mira el día del
    alta; sin fin, sólo si el tipo lo es.
  */
  const fechasDelWizard = porDiasSueltosWizard && wizardData.fechas_trabajadas.length > 0 ? [...wizardData.fechas_trabajadas].sort() : undefined;
  const editaYCambioElAlta = wizardEditaContrato && !!claveAltaEditado && claveDeAlta(wizardData) !== claveAltaEditado;
  const altaEnFechas = useAltaEnFechas({
    activo: !!selectedUserForWizard && (!wizardEditaContrato || editaYCambioElAlta),
    userId: selectedUserForWizard?._id,
    desde: fechasDelWizard?.[0] || wizardData.fecha_alta_contrato,
    hasta: fechasDelWizard ? fechasDelWizard[fechasDelWizard.length - 1] : indeterminadoWizard ? '' : wizardData.fecha_baja_contrato || wizardData.fecha_alta_contrato,
    fechas: fechasDelWizard,
    empresaId: wizardData.empresaContratoId || null,
    excluir: wizardEditaContrato && project?._id ? { projectId: String(project._id), contractIndex: editingContractIndex ?? null } : null,
  });
  const contratoEnFechas = reglaDelAlta(altaEnFechas).soloServicios ? { mensaje: reglaDelAlta(altaEnFechas).soloServicios } : null;
  const tiposParaElegir = useMemo(() => {
    const activos = tiposDeContratoActivos(contratos, wizardData.contrato_id);
    // El tipo que «se suma a un contrato vigente» (franco trabajado) no es un alta nueva: justamente
    // necesita el contrato de ARCA vigente, así que «sólo Servicios» no lo saca.
    return contratoEnFechas ? activos.filter((c) => tramitePorContrato.get(c._id) === 'constancia_cuit' || c.data?.seSumaAVigente) : activos;
  }, [contratos, wizardData.contrato_id, contratoEnFechas?.mensaje, tramitePorContrato]);
  const tipoWizardSeSuma = !!contratos.find((c) => c._id === wizardData.contrato_id)?.data?.seSumaAVigente;
  const contratoArcaNoPermitido = !!contratoEnFechas && !tipoWizardSeSuma && tramitePorContrato.get(wizardData.contrato_id) === 'alta_temprana_afip';
  const valoracionProyectoId = wizardEditaContrato ? reglaContratoEditado || idValoracionDe(project?.valoracionId) : valoracionParaRol(project, wizardData.rol_frame_id, wizardData.contrato_id);
  /*
    LAS VALORACIONES QUE NO PIDEN MOTIVO: la del proyecto, la de la excepción para este rol + tipo de
    contrato y, al editar, la regla con la que nació el contrato. La misma lista que arma el server
    (`reglaDeValoracion`). El motivo queda para lo que no contempla ninguna de las tres.
  */
  const valoracionesAceptadas = useMemo(
    () => [...new Set([wizardEditaContrato ? reglaContratoEditado : '', valoracionParaRol(project, wizardData.rol_frame_id, wizardData.contrato_id), idValoracionDe(project?.valoracionId)].filter(Boolean).map(String))],
    [wizardEditaContrato, reglaContratoEditado, project, wizardData.rol_frame_id, wizardData.contrato_id],
  );
  const rolConValoracionPropia = wizardEditaContrato ? !!reglaContratoEditado : !!excepcionDelRol(project, wizardData.rol_frame_id, wizardData.contrato_id);
  const valoracionDelRol = useMemo(() => {
    const v = valoraciones.find((x) => String(x._id) === valoracionProyectoId);
    return v ? { nombre: String(v.name), color: String(v.color || '') } : null;
  }, [valoraciones, valoracionProyectoId]);
  const conveniosDisponibles = useMemo(() => conveniosOfrecidos({ codigosEmpleadora: conveniosDeLaEmpleadora, convenioElegido: convenioFiltro, categorias: allCategoriasSat, convenios: allConvenios }), [conveniosDeLaEmpleadora, convenioFiltro, allCategoriasSat, allConvenios]);
  const {
    categorias: availableCategoriasSat,
    ocultasPorConvenio: categoriasOcultasPorConvenio,
    ocultasPorFiltroConvenio,
    rolNoTieneCategoriasDelConvenio,
    rolNoTieneCategoriasDeLaValoracion,
    rolSinValorar,
  } = useMemo(
    () =>
      categoriasOfrecidas({
        // El wizard elige UN rol frame; la función recibe lista porque el móvil admite varios.
        rolesFrame: allRoleFrames.filter((rf) => String(rf.data?.rol?.id) === String(wizardData.rol_frame_id)),
        convenioElegido: convenioFiltro,
        codigosEmpleadora: conveniosDeLaEmpleadora,
        categorias: allCategoriasSat,
        verTodasDelConvenio: false,
        categoriaElegidaId: wizardData.categoria_sat_id,
        // La del ROL en este proyecto (la del proyecto, o su excepción): define qué categorías corresponden.
        valoracionProyecto: valoracionProyectoId,
        // Todas las valoraciones, siempre (ver `modalCategoriasConvenio`).
        verTodasLasValoraciones: true,
      }),
    [allRoleFrames, allCategoriasSat, wizardData.rol_frame_id, wizardData.categoria_sat_id, conveniosDeLaEmpleadora, convenioFiltro, valoracionProyectoId],
  );
  /** Lo que muestra el modal «Ver todas las del convenio»: todas las del convenio elegido, sin el filtro por función. Sólo se arma abierto. */
  const categoriasDelConvenioEntero = useMemo(
    () =>
      modalCategoriasConvenio && convenioFiltro
        ? categoriasOfrecidas({
            rolesFrame: allRoleFrames.filter((rf) => String(rf.data?.rol?.id) === String(wizardData.rol_frame_id)),
            convenioElegido: convenioFiltro,
            codigosEmpleadora: conveniosDeLaEmpleadora,
            categorias: allCategoriasSat,
            verTodasDelConvenio: true,
            valoracionProyecto: valoracionProyectoId,
            verTodasLasValoraciones: true,
          }).categorias
        : [],
    [modalCategoriasConvenio, allRoleFrames, allCategoriasSat, wizardData.rol_frame_id, conveniosDeLaEmpleadora, convenioFiltro, valoracionProyectoId],
  );

  /*
    LA CATEGORÍA ELEGIDA ES DE OTRA VALORACIÓN que la del proyecto: pide motivo, se llegue como se llegue.

    No sólo por «Elegir de todas formas». Cuando la función no tiene NINGUNA categoría del nivel del
    proyecto, el filtro se sale solo y ofrece las de otro nivel —para no dejar la lista vacía—, pero
    el server igual exige el motivo (422). La caja sólo aparecía con el escape abierto, así que en
    ese caso el alta quedaba trabada: el error pedía un motivo que no había dónde cargar.

    Se decide igual que en el server (`revisarValoracion`): por la valoración de la categoría EN
    ESTA FUNCIÓN, que es donde se carga. Una categoría sin valorar no está desalineada.
  */
  const categoriaElegidaDeOtraValoracion = useMemo(() => {
    if (!valoracionProyectoId || !wizardData.categoria_sat_id) return false;
    const rol = allRoleFrames.find((rf) => String(rf.data?.rol?.id) === String(wizardData.rol_frame_id));
    const asociada = ((rol?.data?.categoriasSat as any[]) || []).find((c) => String(c?.id) === String(wizardData.categoria_sat_id));
    // Con varios niveles, alcanza con que UNO sea de los aceptados.
    const deLaCategoria = valoracionesDeCategoria(asociada);
    return deLaCategoria.length > 0 && !deLaCategoria.some((id) => valoracionesAceptadas.includes(id));
  }, [valoracionProyectoId, valoracionesAceptadas, allRoleFrames, wizardData.rol_frame_id, wizardData.categoria_sat_id]);

  /*
    LA CATEGORÍA VIENE ELEGIDA SEGÚN LA VALORACIÓN DEL PROYECTO.

    Un proyecto Plata se contrata con las categorías Plata de la función: si existe una, es ÉSA, aunque
    la lista traiga también de otros niveles. Y si la función no tiene ninguna de ese nivel, se propone
    igual la más cercana y la leyenda de abajo dice que difiere: es una decisión particular de este
    contrato —el server va a pedir el motivo— y no un descuido. Dejar el campo vacío escondía las dos
    cosas y obligaba a elegir a mano algo que el dato ya decide.

    La regla vive en `categoriaPorDefecto`, con tests. Acá sólo se decide CUÁNDO aplicarla: nunca pisa
    una elección previa, ni corre con el escape manual abierto —ahí ya eligió una persona—.
  */
  /*
    LA QUE PUSO ESTE EFECTO, y con qué valoración. Si después cambia la valoración que rige —se eligió
    el rol antes que el tipo de contrato y aparece la excepción «Director de Programas + Jornada →
    Oro»— la categoría automática ya no corresponde: se vuelve a elegir. La que eligió una persona
    (distinta de la automática) no se toca nunca.
  */
  const categoriaAutomatica = useRef<{ id: string; valoracion: string } | null>(null);
  useEffect(() => {
    // Con un tipo de Servicios no hay categoría (otro efecto la suelta): elegir una armaba un rebote.
    if (esServicios) return;
    const auto = categoriaAutomatica.current;
    const esLaAutomatica = !!auto && auto.id === String(wizardData.categoria_sat_id);
    if (wizardData.categoria_sat_id && !(esLaAutomatica && auto!.valoracion !== valoracionProyectoId)) return;
    // `orden` viaja como `unknown` en el catálogo genérico; sin número, `categoriaPorDefecto` no
    // inventa cercanía y devuelve null.
    const niveles = valoraciones.map((v) => ({ _id: String(v._id), orden: Number((v as any).orden) }));
    const porDefecto = categoriaPorDefecto({ categorias: availableCategoriasSat, valoracionProyecto: valoracionProyectoId, niveles });
    if (!porDefecto) return;
    categoriaAutomatica.current = { id: String(porDefecto.id), valoracion: valoracionProyectoId };
    if (String(porDefecto.id) !== String(wizardData.categoria_sat_id)) setWizardData((prev) => ({ ...prev, categoria_sat_id: porDefecto.id }));
  }, [availableCategoriasSat, wizardData.categoria_sat_id, valoracionProyectoId, valoraciones, esServicios]);

  /*
    EL OFICIO QUE SE AGREGA DESDE EL BUSCADOR, y que la persona todavía no tiene en su ficha.

    Vive aparte de `wizardData` porque no es un dato del contrato: es lo que hay que sumarle a la ficha
    al guardar. Se limpia al cerrar el wizard, como todo lo demás.
  */
  const [rolFrameAgregado, setRolFrameAgregado] = useState<RoleFrameItem | null>(null);
  const [rolFrameBuscadorOpen, setRolFrameBuscadorOpen] = useState(false);
  const [rolFrameBusqueda, setRolFrameBusqueda] = useState('');

  const userAssignedRoleFrames = useMemo(() => {
    if (!selectedUserForWizard) return [];

    const assignedNames = selectedUserForWizard.externalInfo?.rolFrames || [];
    const projectsRFNames = (selectedUserForWizard.metadata?.projects || []).map((p) => p.nombre_rol_frame).filter(Boolean);

    // Add names from all contracts in projects as well!
    const contractRFNames: string[] = [];
    (selectedUserForWizard.metadata?.projects || []).forEach((p: any) => {
      (p.contracts || []).forEach((c: any) => {
        if (c.nombre_rol_frame) contractRFNames.push(c.nombre_rol_frame);
      });
    });

    const allAssignedNames = Array.from(new Set([...assignedNames, ...projectsRFNames, ...contractRFNames]));

    let filtered = allRoleFrames.filter((rf) => allAssignedNames.includes(rf.name));

    // Role frames propios del usuario (colección users.metadata.roles_frame / rolesFrameIds)
    const ownRoleFrameIds = (((selectedUserForWizard.metadata as any)?.rolesFrameIds || (selectedUserForWizard.metadata as any)?.roles_frame || []) as any[])
      .map((rf: any) => (typeof rf === 'object' ? rf?._id : rf))
      .filter(Boolean)
      .map(String);
    if (ownRoleFrameIds.length > 0) {
      const ownFrames = allRoleFrames.filter((rf) => ownRoleFrameIds.includes(String(rf._id)));
      // Merge sin duplicar: ambas listas provienen de allRoleFrames (mismas referencias)
      filtered = Array.from(new Set([...filtered, ...ownFrames]));
    }

    // If still empty, check the specific ID in metadata
    if (filtered.length === 0 && selectedUserForWizard.metadata?.roleFrameId) {
      const rfId = String(selectedUserForWizard.metadata.roleFrameId);
      filtered = allRoleFrames.filter((rf) => String(rf.data?.rol?.id) === rfId);
    }

    // Check contracts' rol_frame_id
    if (filtered.length === 0) {
      const contractRFIds: string[] = [];
      (selectedUserForWizard.metadata?.projects || []).forEach((p: any) => {
        (p.contracts || []).forEach((c: any) => {
          if (c.rol_frame_id) contractRFIds.push(String(c.rol_frame_id));
        });
      });
      if (contractRFIds.length > 0) {
        filtered = allRoleFrames.filter((rf) => contractRFIds.includes(String(rf.data?.rol?.id)));
      }
    }

    // If STILL empty (e.g. editing existing member with no rolFrame history), show all role frames
    if (filtered.length === 0) {
      filtered = allRoleFrames;
    }

    return filtered;
  }, [allRoleFrames, selectedUserForWizard]);

  /** Lo que ofrece el desplegable: los oficios de la persona, más el que se haya agregado a mano. */
  /*
    Los que se sacaron de las opciones con el tacho (02/11/2026, la misma experiencia que el móvil). Sólo
    de ESTE alta: la ficha de la persona no se toca. Cambiar de persona los vuelve a mostrar.
  */
  const [rolesQuitados, setRolesQuitados] = useState<string[]>([]);
  useEffect(() => {
    setRolesQuitados([]);
  }, [selectedUserForWizard?._id]);
  const rolesFrameOfrecidos = useMemo(() => {
    const todos = rolFrameAgregado && !userAssignedRoleFrames.some((rf) => rf._id === rolFrameAgregado._id) ? [...userAssignedRoleFrames, rolFrameAgregado] : userAssignedRoleFrames;
    return todos.filter((rf) => !rolesQuitados.includes(rf._id));
  }, [userAssignedRoleFrames, rolFrameAgregado, rolesQuitados]);

  /** El catálogo entero para el buscador, sin los que la persona ya tiene. */
  const rolesFrameParaBuscar = useMemo(() => {
    const suyos = new Set(userAssignedRoleFrames.map((rf) => rf._id));
    const base = allRoleFrames.filter((rf) => !suyos.has(rf._id));
    return rolFrameBusqueda.trim() ? base.filter((rf) => fuzzyMatch(rf.name, rolFrameBusqueda)) : base;
  }, [allRoleFrames, userAssignedRoleFrames, rolFrameBusqueda]);

  // Coordinador = tiene áreas a cargo. Se conserva el fallback por el nombre de la persona, que cubre
  // a quien tiene el puesto escrito en el nombre y ningún rol detrás.
  const checkIsCoordinator = (user: User) => coordinaAreas(user.roles) || user.firstName?.toLowerCase().includes('coordinador') || user.lastName?.toLowerCase().includes('coordinador');

  // Get standard shifts for a user assigned to an area
  const getStandardShifts = (user: User, userConfig: any, activeContract: any, areaId: string, areaName: string) => {
    let shifts: any[] = [];
    if (!user) return shifts;

    // Helper to get coordinated shift IDs for exclusion
    const getCoordinatedShiftIds = () => {
      if (!project?.coordinatorAssignments) return [];
      return project.coordinatorAssignments
        .filter((asm) => {
          const uid = typeof asm.userId === 'object' ? (asm.userId as any)?._id : asm.userId;
          const aid = typeof asm.areaId === 'object' ? (asm.areaId as any)?._id : asm.areaId;
          return String(uid) === String(user._id) && String(aid) === String(areaId);
        })
        .map((asm) => (typeof asm.shiftId === 'object' ? (asm.shiftId as any)?._id : asm.shiftId));
    };

    const coordShiftIds = getCoordinatedShiftIds();

    // 1. Check team configuration assignments (Wizard) and EXCLUDE coordinated ones
    const assignments = userConfig?.areaShiftAssignments || [];
    const areaAssign = assignments.find((a: any) => {
      const aid = typeof a.areaId === 'object' ? a.areaId?._id : a.areaId;
      if (String(aid) === String(areaId)) return true;
      const aData = allAreas.find((area) => String(area._id) === String(aid) || String(area.data?.id) === String(aid));
      return aData && areaName && aData.name.toLowerCase() === areaName.toLowerCase();
    });

    if (areaAssign) {
      const sids = areaAssign.shiftIds || [];
      sids.forEach((sid: any) => {
        const actualSid = typeof sid === 'object' ? sid?._id : sid;
        if (coordShiftIds.includes(actualSid)) return;
        const shift = allShifts.find((s) => String(s._id) === String(actualSid));
        if (shift && !shifts.some((s) => String(s._id) === String(shift._id))) {
          shifts.push(shift);
        }
      });
    }

    // 2. Check user's contract history fallback
    // Sólo si no tiene fila en el equipo: una fila (aunque vacía) es la verdad.
    if (shifts.length === 0 && !userConfig) {
      if (activeContract?.areaShiftAssignments && activeContract.areaShiftAssignments.length > 0) {
        const fallbackAssign = activeContract.areaShiftAssignments.find((a: any) => {
          const aid = typeof a.areaId === 'object' ? a.areaId?._id : a.areaId;
          if (String(aid) === String(areaId)) return true;
          const aData = allAreas.find((area) => String(area._id) === String(aid) || String(area.data?.id) === String(aid));
          return aData && areaName && aData.name.toLowerCase() === areaName.toLowerCase();
        });

        if (fallbackAssign) {
          const sids = fallbackAssign.shiftIds || [];
          sids.forEach((sid: any) => {
            const actualSid = typeof sid === 'object' ? sid?._id : sid;
            if (coordShiftIds.includes(actualSid)) return;
            const shift = allShifts.find((s) => String(s._id) === String(actualSid));
            if (shift && !shifts.some((s) => String(s._id) === String(shift._id))) {
              shifts.push(shift);
            }
          });
        }
      }
    }

    // 3. Legacy members fallback
    if (shifts.length === 0) {
      const shiftIdFromUser = user.turnos && user.turnos.length > 0 ? (typeof user.turnos[0] === 'object' ? user.turnos[0]._id : user.turnos[0]) : undefined;
      const finalShiftId = userConfig?.shiftId || shiftIdFromUser;
      const shift = allShifts.find((sh) => String(sh._id) === String(finalShiftId));
      if (shift) shifts = [shift];
    }

    return shifts;
  };

  // Personas ACTIVAS y con contrato VIGENTE asignadas a ese área + turno exacto (incluye al
  // coordinador si él también pertenece a esa combinación). Lo calcula el server sobre el equipo completo.
  const getAreaShiftPeopleCount = (areaId: string, shiftId: string, sedeId?: number | null): number => areaShiftCounts[claveAreaTurno({ areaId, shiftId, sedeId })] || 0;

  /**
   * Total del área sumando esos turnos, contando a cada persona UNA sola vez: alguien asignado a
   * dos turnos de la misma área es una persona, no dos.
   */
  const getAreaPeopleCount = (areaId: string, shiftIds: string[], sedeId?: number | null): number => {
    const unicos = new Set<string>();
    for (const shiftId of shiftIds) {
      for (const userId of areaShiftUserIds[claveAreaTurno({ areaId, shiftId, sedeId })] || []) unicos.add(userId);
    }
    return unicos.size;
  };

  // Detalle de quiénes están en ese área + turno (todo el equipo, no solo la página cargada).
  // Con `shift` en null se listan los turnos de `shiftsDelArea`, que son los que coordina esa
  // persona: el modal del área no muestra turnos del área que el coordinador no tiene asignados.
  const handleOpenAreaShiftDetail = async (areaId: string, areaName: string, shift: any | null, shiftsDelArea?: any[], sedeId?: number | null) => {
    if (!projectId) return;
    setViewingAreaShift({ areaId, areaName, shift, shifts: shiftsDelArea, sedeId } as any);
    setAreaShiftMembers(null);
    setLoadingAreaShiftMembers(true);
    try {
      // `sedeId`: la fila área + sede (sin sede, la fila «todas las sedes», como siempre).
      setAreaShiftMembers(await projectsAPI.getAreaShiftMembers(projectId, areaId, shift ? String(shift._id) : undefined, shift ? undefined : (shiftsDelArea || []).map((s) => String(s._id)), sedeId));
    } catch (e) {
      console.error('Error fetching area/shift members:', e);
      sweetAlert.error('Error', 'No se pudo cargar el detalle del área/turno.');
      setViewingAreaShift(null);
    } finally {
      setLoadingAreaShiftMembers(false);
    }
  };

  // Get coordinated shifts for a user assigned to an area
  // `sedeId` (opcional): sólo los turnos que supervisa en esa fila área + sede. Sin pasarlo, todos los del área.
  const getCoordinatedShifts = (user: User, areaId: string, sedeId?: number | null) => {
    let shifts: any[] = [];
    if (!user) return shifts;
    if (project?.coordinatorAssignments) {
      const myCoordAsgn = project.coordinatorAssignments.filter((asm) => {
        const uid = typeof asm.userId === 'object' ? (asm.userId as any)?._id : asm.userId;
        const aid = typeof asm.areaId === 'object' ? (asm.areaId as any)?._id : asm.areaId;
        if (sedeId !== undefined && sedeDe(asm.sedeId) !== sedeId) return false;
        return String(uid) === String(user._id) && String(aid) === String(areaId);
      });
      myCoordAsgn.forEach((asm) => {
        const sid = typeof asm.shiftId === 'object' ? (asm.shiftId as any)?._id : asm.shiftId;
        const shift = allShifts.find((s) => String(s._id) === String(sid));
        if (shift && !shifts.some((s) => String(s._id) === String(shift._id))) {
          shifts.push(shift);
        }
      });
    }
    return shifts;
  };

  const getUserVacationStatus = (userId: string) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return vacations.find((v) => {
      if (v.userId !== userId) return false;
      const isFinal = v.status === 'delivered' || v.signatureStatus === 'signed' || (v.status === 'approved' && v.signatureStatus === 'not_required');
      if (!isFinal) return false;

      const start = new Date(v.startDate);
      const end = new Date(v.endDate);
      start.setHours(0, 0, 0, 0);
      end.setHours(0, 0, 0, 0);

      return today >= start && today <= end;
    });
  };

  const calculateDuration = (start: string, end: string) => {
    if (!start || !end) return '';
    try {
      const [startH, startM] = start.split(':').map(Number);
      const [endH, endM] = end.split(':').map(Number);
      if (isNaN(startH) || isNaN(startM) || isNaN(endH) || isNaN(endM)) return '';

      let startTotal = startH * 60 + startM;
      let endTotal = endH * 60 + endM;

      if (endTotal <= startTotal) {
        endTotal += 24 * 60; // Cruza la medianoche
      }

      const diff = endTotal - startTotal;
      const hours = Math.floor(diff / 60);
      const mins = diff % 60;

      if (mins === 0) return `${hours}hs`;
      return `${hours}h ${mins}m`;
    } catch (e) {
      return '';
    }
  };

  /* --------------------------- Notifications Logic ------------------------- */

  const updateTeamConfig = async (newConfig: any[]) => {
    if (!project) return;
    try {
      const updatedProject = await projectsAPI.updateTeamConfig(project._id, newConfig);
      setTeamConfig(updatedProject.teamConfig || []);
    } catch (err) {
      console.error('Error updating team config', err);
      sweetAlert.error('Error', 'No se pudo guardar la configuración del equipo.');
    }
  };
  /*
    CONTRATO EN OTRO PROYECTO → SÓLO ÁREA Y TURNO (06/12/2026, pedido del usuario): si la persona no tiene contrato en
    este proyecto pero sí uno en otro, el lápiz no abre «Configurar Miembro» (que armaría un contrato nuevo acá): abre la
    ventana chica con su contrato fijo y el área y turno de este proyecto. Ver `AreaTurnoDeOtroProyectoModal`.
  */
  const [areaTurnoDe, setAreaTurnoDe] = useState<User | null>(null);
  const handleOpenScheduleModal = (user: User, contractOverride?: Contract, contractIndex?: number) => {
    if (!contractOverride && contractIndex === undefined && !contratoQueRige(user, projectId) && (user as any).contratoEnOtroProyecto) {
      setAreaTurnoDe(user);
      return;
    }
    handleOpenWizard(user._id, contractOverride, contractIndex);
  };

  /*
    MODO «SÓLO APROBACIÓN»: el wizard se abre solo, una vez, apenas el proyecto está cargado.

    Es el mismo camino que el botón de la pestaña Solicitudes —`handleOpenWizard(id, …, id)`, donde
    el id de la solicitud es también el del usuario que la representa—, así que aprobar desde
    Solicitudes y aprobar desde el equipo del proyecto son literalmente la misma operación.

    Espera al proyecto porque de ahí salen las áreas, los turnos y la configuración del equipo con
    los que el formulario se precarga: abrirlo antes lo dejaría a medio llenar.
  */
  const wizardAutoAbierto = useRef(false);
  useEffect(() => {
    if (!soloAprobacion || wizardAutoAbierto.current || !project) return;
    wizardAutoAbierto.current = true;
    const { editarContrato, renovarContrato } = soloAprobacion;
    if (renovarContrato) void handleOpenWizard(renovarContrato.userId, undefined, renovarContrato.contractIndex, undefined, { renovar: true });
    else if (editarContrato) void handleOpenWizard(editarContrato.userId, undefined, editarContrato.contractIndex);
    else void handleOpenWizard(soloAprobacion.solicitudId, undefined, undefined, soloAprobacion.solicitudId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soloAprobacion, project]);

  /* ------------------------------- Actions -------------------------------- */

  const abrirWizardAhora = async (userId: string, contractOverride?: Contract, contractIndex?: number, approveSolicitudId?: string, opciones?: { renovar?: boolean }) => {
    // Renovar precarga el contrato del índice, pero NO lo edita: guarda uno nuevo (ver `renovando`).
    const renovar = !!opciones?.renovar && typeof contractIndex === 'number';
    setRenovando(renovar);
    setDatosArcaOriginales(null);
    // Si viene de editar una tarjeta puntual del modal de contratos, guardamos ese índice para
    // actualizar EXACTAMENTE ese contrato al guardar (si no, el backend toca el último).
    setEditingContractIndex(typeof contractIndex === 'number' && !renovar ? contractIndex : null);
    // La categoría que se precargue ahora no la puso el efecto automático (ver `categoriaAutomatica`).
    categoriaAutomatica.current = null;
    // Si viene de aprobar una solicitud, recordamos el id para marcarla aprobada al guardar.
    setApprovingSolicitudId(approveSolicitudId ?? null);
    setComentarioRevision('');
    // La lista de candidatos viene "slim" (sin contratos) para no cargar 100 historiales
    // de una. Traemos el usuario completo (con contratos) on-demand para el pre-fill.
    const cached = allUsers.find((u) => u._id === userId) || candidateUsers.find((u) => u._id === userId);
    let user = cached;
    try {
      const full = await usersAPI.get(userId);
      if (full) user = full;
    } catch (e) {
      console.error('No se pudo traer el usuario completo, uso el de la lista:', e);
    }
    if (!user) return;

    /*
      EL CONTRATO VA A LA FICHA DE LA PERSONA REAL, no a la de la solicitud.

      Una solicitud cargada desde la app es un usuario de paso (`solicitud_…@pending.com`) que guarda a
      quién se pidió contratar en `metadata.solicitudUserId`. Si el contrato quedaba en ese usuario de
      paso, la persona real seguía sin contrato: no aparecía en el equipo, ni en Mis equipos, ni en «Por
      vencer». Se cambia acá a la persona real; la solicitud sólo queda marcada como aprobada al guardar.

      Además, así el historial precargado (el contrato anterior, el proyecto, la categoría) es el de
      quien va a firmar y no el de un usuario recién creado que nunca tuvo ninguno.
    */
    let solicitud: User | null = null;
    // El comentario es de la SOLICITUD: se guarda antes de cambiar a la persona real, que no lo tiene.
    setComentarioSolicitud(approveSolicitudId ? String((user.metadata as any)?.comentarios || '').trim() : '');
    if (approveSolicitudId) {
      solicitud = user;
      const idPersonaReal = String((user.metadata as any)?.solicitudUserId || '');
      if (idPersonaReal && idPersonaReal !== String(user._id)) {
        try {
          const real = await usersAPI.get(idPersonaReal);
          if (real) user = real;
        } catch (e) {
          console.error('No se pudo traer a la persona de la solicitud; sigo con la solicitud:', e);
        }
      }
    }

    // Attempt to find existing data to pre-fill from user history
    const metadataProjects = user.metadata?.projects || [];

    // Prioritize current project if existing
    const currentProjectMeta = metadataProjects.find((p: any) => String(typeof p.projectId === 'string' ? p.projectId : p.projectId?._id) === String(project?._id));

    const lastProject = currentProjectMeta || (metadataProjects.length > 0 ? metadataProjects[metadataProjects.length - 1] : null);
    // Si se editó una tarjeta puntual del modal de contratos, precargar ESE contrato; si no, el que
    // rige hoy (el vigente más reciente), que no siempre es el último cargado.
    const elQueRige = getContratoActivo(lastProject?.contracts as any[]);
    /*
      EL CONTRATO SALE DE LA FICHA COMPLETA, no de la fila de la tabla.

      Al editar una tarjeta del modal de contratos llega `contractOverride`, que es el objeto de la
      fila; desde que la tabla pide `teamTable`, esa fila trae sólo los campos que se muestran y le
      faltan categoría, estado, sede e importes, que son justo los que el wizard precarga. Con el
      índice alcanza para tomar ESE MISMO contrato del usuario completo que se acaba de traer
      (`usersAPI.get`, arriba). El override queda de respaldo por si esa consulta falló.
    */
    const contratoPorIndice = typeof contractIndex === 'number' ? ((lastProject?.contracts as any[])?.[contractIndex] ?? null) : null;
    const lastContract = contratoPorIndice || contractOverride || elQueRige;
    /*
      EDITAR UN CONTRATO QUE VINO DE UNA SOLICITUD: su comentario también va arriba (01/11/2026, pedido
      del usuario, editando desde Contratos). Se trae aparte, sin frenar la apertura del formulario.
    */
    const solicitudDelContrato = !approveSolicitudId && !renovar && contratoPorIndice ? String((contratoPorIndice as any).solicitudId || '') : '';
    if (solicitudDelContrato) {
      usersAPI
        .get(solicitudDelContrato)
        .then((s: any) => setComentarioSolicitud(String(s?.metadata?.comentarios || '').trim()))
        .catch(() => {});
    }
    /*
      PRECARGA DE OTRO PROYECTO: SIN FECHAS. Si la persona no tiene contrato en ESTE proyecto, la base
      es su contrato del último proyecto donde lo tiene —rol, categoría, horario, empresa: es la misma
      persona—. Pero las fechas son de aquel contrato, y con el mismo turno el server lo rechaza por
      superposición con… su propio contrato del otro proyecto. Quedan vacías, como al renovar.
    */
    const precargaDeOtroProyecto = !currentProjectMeta && !contractOverride && typeof contractIndex !== 'number' && !!lastContract;
    /*
      AGREGAR A ALGUIEN NUEVO EN EL EQUIPO: SIN FECHAS Y SIN TIPO DE CONTRATO (05/11/2026). Lo que se puede
      elegir depende de las fechas, así que el tipo de su contrato anterior no se precarga. Aprobar trae el
      de la solicitud; renovar y editar, el del contrato.
    */
    const agregaNuevo = !approveSolicitudId && !renovar && !contractOverride && typeof contractIndex !== 'number' && !teamMembers.some((m) => m._id === userId);
    const sinFechasPrecargadas = renovar || precargaDeOtroProyecto || agregaNuevo;
    // Ya en el equipo pero sin contrato en ESTE proyecto (está por uno de otro): es un alta acá (ver `altaEnEsteProyecto`).
    const sinContratoAca = !approveSolicitudId && !renovar && !contractOverride && typeof contractIndex !== 'number' && !((currentProjectMeta?.contracts as any[])?.length);
    setAltaEnEsteProyecto(agregaNuevo || sinContratoAca);
    /*
      RENOVAR CON LA ESCALERA PRENDIDA (30/11/2026, pedido del usuario: «verificar que se esté sugiriendo y poniendo la
      fecha»). Sin alta la escalera no tiene desde dónde calcular, y el formulario de renovar abre con las fechas vacías.
      Con la escalera prendida, el alta arranca el día siguiente a la baja del vencido —como Vencimientos en el
      celular—, u hoy si ese día ya pasó. Con eso la escalera sugiere y la baja se precarga sola (`usePrecargaEscalera`).
      Las dos fechas se pueden cambiar. Con la escalera apagada, vacías como siempre.
    */
    // La config se espera acá (y no se lee del hook): abierto desde Renovaciones, el formulario puede ganarle a su carga.
    const escaleraPrendida = renovar ? !!(await leerConfigEscalera())?.activo : false;
    const altaDeLaRenovacion = (() => {
      if (!renovar || !escaleraPrendida) return '';
      const baja = String((lastContract as any)?.fecha_baja_contrato || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(baja)) return '';
      const siguiente = new Date(Date.parse(`${baja}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
      const ahora = new Date();
      const hoy = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-${String(ahora.getDate()).padStart(2, '0')}`;
      return siguiente > hoy ? siguiente : hoy;
    })();
    textoCustomDeRenovacion.current = renovar && (lastContract as any)?.contenidoCustomContrato ? { nombreContrato: String(lastContract?.nombre_contrato || ''), texto: String((lastContract as any).contenidoCustomContrato) } : null;

    /*
      Sin índice explícito el backend actualiza el ÚLTIMO contrato del array. Como acá se precargó el
      que rige, se fija su índice para que se guarde sobre ese mismo y no sobre otro.

      Aprobar es la excepción: ahí el contrato precargado es SÓLO el punto de partida y lo que se pidió
      es una contratación nueva —típicamente una renovación de quien ya está—. Fijar el índice haría
      que aprobar pisara el contrato vigente en vez de agregarle el nuevo, y se perdería el anterior.
    */
    /*
      SÓLO SI ESE CONTRATO ES DE ESTE PROYECTO. `lastProject` cae al último proyecto de la persona
      cuando todavía no está en éste (para precargar sus datos), y fijar el índice de un contrato de
      OTRO proyecto convertía el alta en una «edición»: el wizard dejaba de aplicar las excepciones de
      valoración por rol y tipo de contrato (Director de Programas + Jornada → Oro quedaba en Plata, la
      del proyecto) y el server, con ese índice, medía igual.
    */
    if (!approveSolicitudId && typeof contractIndex !== 'number' && !contractOverride && elQueRige && currentProjectMeta && lastProject === currentProjectMeta && Array.isArray(lastProject?.contracts)) {
      const idxQueRige = (lastProject!.contracts as any[]).indexOf(elQueRige);
      if (idxQueRige >= 0) setEditingContractIndex(idxQueRige);
    }

    console.log('[Wizard] user:', user._id, 'lastProject:', lastProject?._id, 'lastContract keys:', lastContract ? Object.keys(lastContract) : 'null');
    console.log('[Wizard] lastContract:', lastContract ? JSON.stringify({ categoria_sat_id: (lastContract as any).categoria_sat_id, nombre_categoria_sat: (lastContract as any).nombre_categoria_sat, estado_id: (lastContract as any).estado_id, nombre_estado_empleado: (lastContract as any).nombre_estado_empleado }) : 'null');

    // Default statuses and IDs
    const activoEstado = allEstados.find((e) => e.name.toLowerCase().includes('activo'));

    /*
      CONTRATO NUEVO EN ESTE PROYECTO (la persona todavía no está en el equipo, o se aprueba una
      solicitud): la categoría NO se hereda de otro proyecto ni de la ficha. La elige la regla de
      valoración (`categoriaPorDefecto`, más abajo) con el rol que va a desempeñar: la del nivel del
      proyecto —o de la excepción de su rol y tipo de contrato—. Heredarla dejaba puesta, por ejemplo,
      la categoría de otro cliente, y con el campo ya lleno la regla no corría nunca.
    */
    const nuevoEnEsteProyecto = !!approveSolicitudId || (typeof contractIndex !== 'number' && !contractOverride && !allUsers.some((m) => m._id === user._id));

    // Prioritize IDs from last contract if they exist (numeric IDs stored in UserProject)
    let initialCatId = '';
    if (lastContract && !nuevoEnEsteProyecto) {
      const catIdFromDb = (lastContract as any).categoria_sat_id;
      const catNameFromDb = (lastContract as any).nombre_categoria_sat;

      console.log('[Wizard] lastContract categoria_sat_id:', catIdFromDb, 'nombre_categoria_sat:', catNameFromDb);
      console.log(
        '[Wizard] allCategoriasSat count:',
        allCategoriasSat.length,
        'sample:',
        allCategoriasSat.slice(0, 3).map((c) => ({ _id: c._id, dataId: c.data?.id, name: c.name })),
      );

      // Try to find the category in the global list first by numeric ID, MongoDB ID, or Name
      let matchedCat = allCategoriasSat.find((c) => {
        const numericIdMatch = catIdFromDb != null && catIdFromDb !== '' && String(c.data?.id) === String(catIdFromDb);
        const mongoIdMatch = catIdFromDb != null && catIdFromDb !== '' && String(c._id) === String(catIdFromDb);
        const nameMatch = catNameFromDb && catNameFromDb !== 'Sin categoria' && (c.name?.toLowerCase() === catNameFromDb.toLowerCase() || c.data?.nombre?.toLowerCase() === catNameFromDb.toLowerCase());
        return numericIdMatch || mongoIdMatch || nameMatch;
      });

      // Fallback: If not found, try to look up in the current Role Frame's categories
      if (!matchedCat) {
        const foundRF = allRoleFrames.find((rf) => rf.name === lastProject?.nombre_rol_frame);
        const rfCats = foundRF?.data?.categoriasSat || [];
        const matchedInRF = rfCats.find((c: any) => {
          const numericIdMatch = catIdFromDb != null && catIdFromDb !== '' && String(c.id) === String(catIdFromDb);
          const nameMatch = catNameFromDb && catNameFromDb !== 'Sin categoria' && c.nombre?.toLowerCase() === catNameFromDb.toLowerCase();
          return numericIdMatch || nameMatch;
        });

        if (matchedInRF) {
          // Find global category matching that name
          matchedCat = allCategoriasSat.find((c) => c.name?.toLowerCase() === matchedInRF.nombre?.toLowerCase() || c.data?.nombre?.toLowerCase() === matchedInRF.nombre?.toLowerCase());
        }
      }

      if (matchedCat) {
        initialCatId = String(matchedCat.data?.id ?? matchedCat._id);
        console.log('[Wizard] Matched cat:', matchedCat.name, '-> initialCatId:', initialCatId);
      } else {
        console.log('[Wizard] No matched cat found. catIdFromDb:', catIdFromDb, 'catNameFromDb:', catNameFromDb);
        // Last resort: if we have a numeric catIdFromDb, just use it directly
        if (catIdFromDb != null && catIdFromDb !== '' && catIdFromDb !== 0) {
          initialCatId = String(catIdFromDb);
          console.log('[Wizard] Using catIdFromDb directly as initialCatId:', initialCatId);
        }
      }
    }

    // Secondary Fallbacks: User Metadata (no para un contrato nuevo: ver `nuevoEnEsteProyecto`)
    if (nuevoEnEsteProyecto) {
      // la decide la regla de valoración
    } else if (!initialCatId && user.metadata?.categoriaSatId) {
      initialCatId = String(user.metadata.categoriaSatId);
    } else if (!initialCatId && (user.metadata as any)?.categoria_sat_id) {
      initialCatId = String((user.metadata as any).categoria_sat_id);
    }

    console.log('[Wizard] FINAL initialCatId:', initialCatId);

    let initialTipoContratoId = lastContract?.tipo_contrato_id ? String(lastContract.tipo_contrato_id) : '';
    if (!initialTipoContratoId && lastContract?.nombre_contrato) {
      initialTipoContratoId = String(allTiposContrato.find((t) => t.name === lastContract.nombre_contrato)?.data.id || '');
    }
    if (!initialTipoContratoId && (user.metadata as any)?.tipoContratoId) {
      initialTipoContratoId = String((user.metadata as any).tipoContratoId);
    }
    if (!initialTipoContratoId && (user.metadata as any)?.tipo_contrato_id) {
      initialTipoContratoId = String((user.metadata as any).tipo_contrato_id);
    }

    // Preseleccionar la contratos-frame del último contrato: primero por nombre (identificador estable),
    // fallback por ID Externo numérico.
    const initialCf = contratoFrames.find((cf) => cf.name === lastContract?.nombre_contrato) || (initialTipoContratoId ? contratoFrames.find((cf) => cf.data?.id != null && String(cf.data.id) === initialTipoContratoId) : undefined);
    const initialContratoFrameId = initialCf?._id || '';
    const initialNombreContrato = initialCf?.name || lastContract?.nombre_contrato || '';
    if (initialCf?.data?.id != null) initialTipoContratoId = String(initialCf.data.id);
    /*
      El Contrato (tipo) se resuelve a partir de la Plantilla del último contrato del miembro, y si no
      hay, de lo que declaró la SOLICITUD.

      Desde que la solicitud del móvil pide el tipo de contrato —y no sólo el trámite—, ese dato llega
      elegido por quien conoce a la persona. Volver a preguntarlo acá era pedir dos veces lo mismo y
      arriesgarse a que la respuesta no coincida con la de la solicitud que se está aprobando.
    */
    /*
      EL TIPO DE CONTRATO, PRIMERO EL GUARDADO EN EL CONTRATO (`contrato_id`). Deducirlo de la plantilla
      ya no alcanza: una plantilla puede servir a varios tipos (`contratoIds`) y su `contratoId` es sólo
      el principal. Los contratos de antes no lo guardaron: para ésos queda la deducción.
    */
    const contratoGuardado = (lastContract as any)?.contrato_id;
    const initialContratoId = String((contratoGuardado && typeof contratoGuardado === 'object' ? contratoGuardado._id : contratoGuardado) || '') || (typeof initialCf?.contratoId === 'object' ? initialCf?.contratoId?._id : initialCf?.contratoId) || (user.metadata as any)?.contratoId || '';

    let initialEstadoId = '';
    if (lastContract) {
      const estadoIdFromDb = (lastContract as any).estado_id;
      const estadoNameFromDb = (lastContract as any).nombre_estado_empleado;
      console.log('[Wizard] lastContract estado_id:', estadoIdFromDb, 'nombre_estado_empleado:', estadoNameFromDb);
      console.log(
        '[Wizard] allEstados count:',
        allEstados.length,
        'sample:',
        allEstados.slice(0, 3).map((e) => ({ _id: e._id, dataId: e.data?.id, name: e.name })),
      );

      // Match by numeric ID first
      if (estadoIdFromDb != null && estadoIdFromDb !== '' && estadoIdFromDb !== 0) {
        const matchedEstado = allEstados.find((e) => String(e.data?.id) === String(estadoIdFromDb) || String(e._id) === String(estadoIdFromDb));
        if (matchedEstado) {
          initialEstadoId = String(matchedEstado.data?.id ?? matchedEstado._id);
          console.log('[Wizard] Matched estado by ID:', matchedEstado.name, '-> initialEstadoId:', initialEstadoId);
        } else {
          // Use the numeric ID directly as fallback
          initialEstadoId = String(estadoIdFromDb);
          console.log('[Wizard] Using estadoIdFromDb directly:', initialEstadoId);
        }
      }
      // Match by name as fallback
      if (!initialEstadoId && estadoNameFromDb && estadoNameFromDb !== 'Activo') {
        const matchedEstado = allEstados.find((e) => e.name?.toLowerCase() === estadoNameFromDb.toLowerCase());
        if (matchedEstado) {
          initialEstadoId = String(matchedEstado.data?.id ?? matchedEstado._id);
          console.log('[Wizard] Matched estado by name:', matchedEstado.name, '-> initialEstadoId:', initialEstadoId);
        }
      }
    }
    if (!initialEstadoId && user.metadata?.estadoId) {
      initialEstadoId = String(user.metadata.estadoId);
    }
    if (!initialEstadoId && (user.metadata as any)?.estado_id) {
      initialEstadoId = String((user.metadata as any).estado_id);
    }
    if (!initialEstadoId) {
      initialEstadoId = String(activoEstado?.data?.id || '');
    }
    console.log('[Wizard] FINAL initialEstadoId:', initialEstadoId);

    /*
      LA SEDE SE ELIGE EN EL ALTA, entre las del proyecto (ver `sedesOpcionesWizard`). Se precarga la
      del contrato que se edita; si no hay, queda vacía y la completa el efecto de la sede con la
      principal del proyecto. La de una solicitud pisa a las dos
      (`deLaSolicitud`).
    */
    let initialSedeId = lastContract?.sede_id ? String(lastContract.sede_id) : '';
    if (!initialSedeId && lastContract?.nombre_sede) {
      const foundSede = allSedes.find((s) => s.name === lastContract.nombre_sede);
      if (foundSede) initialSedeId = String(foundSede.data.id);
    }

    /*
      EL ROL A DESEMPEÑAR, AUTOMÁTICO.

      Contrato nuevo en este proyecto: el de su ficha («Rol/es Empresa», `metadata.roles_frame`), que es
      lo que la persona hace. Si tiene varios, el primero. Si no tiene ninguno, lo de antes: el de su
      último contrato, o el que guarde la ficha en `roleFrameId`. Editando un contrato de este
      proyecto, manda el de ese contrato.
    */
    const rolesDeLaFicha = (((user.metadata as any)?.rolesFrameIds || (user.metadata as any)?.roles_frame || []) as any[])
      .map((rf: any) => String(typeof rf === 'object' ? rf?._id || '' : rf || ''))
      .filter(Boolean);
    const rolDeLaFicha = rolesDeLaFicha.map((id) => allRoleFrames.find((rf) => String(rf._id) === id)).find((rf) => rf?.data?.rol?.id != null);
    let initialRolFrameId = nuevoEnEsteProyecto && rolDeLaFicha ? String(rolDeLaFicha.data.rol.id) : lastContract?.rol_frame_id ? String(lastContract.rol_frame_id) : '';
    // Sin rol en el contrato: el del equipo en ESTE proyecto (el de otro proyecto no es el suyo acá).
    if (!initialRolFrameId && currentProjectMeta?.nombre_rol_frame) {
      const foundRF = allRoleFrames.find((rf) => rf.name === currentProjectMeta.nombre_rol_frame);
      if (foundRF) initialRolFrameId = String(foundRF.data.rol.id);
    }
    if (!initialRolFrameId && rolDeLaFicha) initialRolFrameId = String(rolDeLaFicha.data.rol.id);
    if (!initialRolFrameId && user.metadata?.roleFrameId) {
      initialRolFrameId = String(user.metadata.roleFrameId);
    }

    // Pre-fill assignments if they already exist in teamConfig
    // Primary source: project teamConfig
    const existingConfig = teamConfig.find((c) => String(c.userId) === String(user._id));
    /*
      EDITAR UN CONTRATO ABRE CON SU ÁREA (también el que rige, 30/10/2026). Con la del equipo primero,
      guardar sin tocar nada le copiaba al contrato el área del equipo. Un contrato nuevo (alta, aprobar,
      renovar) sí parte del área que tiene hoy en el equipo.
    */
    const editaContratoExistente = !approveSolicitudId && !renovar && !nuevoEnEsteProyecto && !!currentProjectMeta && lastProject === currentProjectMeta && !!lastContract;
    {
      const editaEse = !approveSolicitudId && !renovar && !!lastContract && (editaContratoExistente || (typeof contractIndex === 'number' && !!contratoPorIndice));
      const c: any = lastContract;
      const tiene = (v: any) => v != null && String(v).trim() !== '' && String(v) !== 'null';
      setDatosArcaOriginales(
        editaEse
          ? Object.fromEntries(
              (
                [
                  ['contrato_id', c.contrato_id],
                  ['fecha_alta_contrato', c.fecha_alta_contrato],
                  ['fecha_baja_contrato', c.fecha_baja_contrato],
                  ['fechas_trabajadas', Array.isArray(c.fechas_trabajadas) && c.fechas_trabajadas.length ? c.fechas_trabajadas : null],
                  ['rol_frame_id', Number(c.rol_frame_id) > 0 ? c.rol_frame_id : null],
                  ['empresaContratoId', c.empresaContratoId],
                  ['empresaReleaseId', c.empresaReleaseId],
                ] as [string, any][]
              ).filter(([, v]) => tiene(v)),
            )
          : null,
      );
    }
    const delContratoEditado: any[] = editaContratoExistente ? (lastContract as any)?.areaShiftAssignments || [] : [];
    let existingAssignments = delContratoEditado.length ? delContratoEditado : existingConfig?.areaShiftAssignments || [];

    // Secondary source: user contract history (if teamConfig is missing it)
    if (existingAssignments.length === 0 && lastContract?.areaShiftAssignments) {
      existingAssignments = lastContract.areaShiftAssignments;
    }

    /*
      El área y turno que declaró la SOLICITUD.

      Al aprobar va PRIMERO, por encima del equipo y del contrato anterior: es lo que se pidió, y para
      alguien que ya está en el proyecto (una renovación) las otras dos fuentes traen el área vieja,
      que es justamente lo que la solicitud puede venir a cambiar.

      Para un alta nueva las dos de arriba están vacías —la persona todavía no es del equipo ni tiene
      contratos—, así que el wizard abría sin área y había que elegirla de nuevo. La solicitud la trae
      desde el móvil: es el área que coordina quien pidió el alta.
    */
    const areasDeLaSolicitud = Array.isArray((solicitud?.metadata as any)?.areaShiftAssignments) ? (solicitud!.metadata as any).areaShiftAssignments : [];
    /*
      Sin sede en la asignación (solicitudes del móvil anteriores al 03/11/2026, o el área elegida antes
      de que cargaran las del proyecto) vale la SEDE DE LA SOLICITUD: en un área con varias filas, si no,
      abría como «falta elegir sede». Si esa sede no es una fila del área, sigue pendiente (`sedeEnArea`).
    */
    const sedeDeLaSolicitud = Number((solicitud?.metadata as any)?.sedeId) || null;
    if (areasDeLaSolicitud.length > 0) existingAssignments = areasDeLaSolicitud.map((a: any) => (sedeDe(a?.sedeId) || !sedeDeLaSolicitud ? a : { ...a, sedeId: sedeDeLaSolicitud }));

    // Map existing assignments to the wizard format, ensuring we use string IDs
    const areaShiftAssignments = (existingAssignments || []).map((a: any) => {
      const areaId = String(a.areaId?._id || a.areaId || '');
      // La fila área + sede donde está, explícita (ver `sedeEnArea`): sin sede elegida en un área con varias, queda pendiente.
      const sedeId = sedeEnArea(project?.areasConfig as any, areaId, a.sedeId, sedePrincipalDe(project?.metadata));
      return {
        areaId,
        shiftIds: (a.shiftIds || []).map((s: any) => String(s?._id || s)),
        ...(sedeId ? { sedeId } : {}),
        ...(sedeId === undefined ? { pendienteSede: true } : {}),
      };
    });

    // ¿El contrato que se edita es el que rige? Sin tarjeta puntual, sí: se está configurando al miembro.
    const contratosAca = currentProjectMeta && lastProject === currentProjectMeta && Array.isArray(lastProject?.contracts) ? (lastProject!.contracts as any[]) : [];
    const indiceQueRige = elQueRige ? contratosAca.indexOf(elQueRige) : contratosAca.length - 1;
    const editaElQueRige = typeof contractIndex === 'number' ? contractIndex === indiceQueRige : !contractOverride;
    equipoAlAbrir.current = {
      precarga: { rolFrameId: String(initialRolFrameId), areas: firmaDeAreas(areaShiftAssignments) },
      editaElQueRige,
      areasEquipo: firmaDeAreas(existingConfig?.areaShiftAssignments as any),
      rolEquipo: String(currentProjectMeta?.nombre_rol_frame || ''),
    };

    setSelectedUserForWizard(user);
    setWizardStep(1);
    setHerenciaReemplazo(null); // el aviso de herencia es por cada vez que se elige a quién reemplaza
    setAreaExpandida(undefined); // que el acordeón vuelva a abrir el área de ESTE miembro, no la del anterior

    // Aseguramos tener la lista de empresas para poblar los selects de Empresa del Contrato / Release.
    if (companies.length === 0) {
      companiesAPI
        .list()
        .then(setCompanies)
        .catch(() => {});
    }
    // El catálogo de Convenios traduce los `convenioIds` de la empresa a códigos de CCT: es lo que
    // permite ofrecer solo las categorías que ARCA le va a aceptar a esa empleadora. Si falla, la
    // lista queda vacía y no se filtra nada — mejor ofrecer de más que dejar al operador sin opciones.
    if (allConvenios.length === 0) {
      createSimpleCatalogApi('/convenios')
        .list()
        .then(setAllConvenios)
        .catch(() => {});
    }

    // Helper for date formatting
    const formatDate = (dateStr: any) => {
      if (!dateStr) return '';
      try {
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return '';
        return d.toISOString().split('T')[0];
      } catch {
        return '';
      }
    };

    // Horario de la solicitud (metadata.schedule = "HH:MM - HH:MM") como fallback cuando no hay contrato
    // previo (p.ej. al aprobar una solicitud desde el wizard).
    // De la SOLICITUD cuando se aprueba: `user` ya es la persona real, que no tiene el horario pedido.
    const metaSchedule = String(((solicitud ?? user).metadata as any)?.schedule || '');
    const [metaHoraInicio, metaHoraFin] = metaSchedule.includes('-') ? metaSchedule.split('-').map((s) => s.trim()) : ['', ''];

    // Se resetea ACÁ (no en el efecto) para que la primera corrida del auto-set de estado, tras este
    // reset, no confunda "recién abrí el wizard" con "el usuario cambió el Tipo de Contrato".
    prevContratoFrameIdRef.current = initialContratoFrameId;

    /*
      El filtro arranca en el convenio de la categoría que ya está cargada.

      Al editar un contrato existente —o al precargar desde el último contrato— la categoría YA define
      un encuadre. Arrancar en «todos» mostraría el catálogo entero de la empleadora con una categoría
      elegida de uno solo, y el primer cambio de convenio la limpiaría sin que nadie hubiera pedido
      cambiar de encuadre.

      Sin categoría todavía, queda en «todos»: no hay nada de dónde deducirlo.
    */
    /*
      El filtro de trámite arranca en el que ya está declarado, mirando en este orden:

        1. el tipo de contrato que PIDE la solicitud que se está aprobando;
        2. el trámite que la solicitud declaró;
        3. el tipo de contrato que se precargó de un contrato anterior (ese ya lo decidió).

      Al aprobar manda la solicitud: es el contrato que el formulario va a tener elegido, y arrancar
      filtrando por el trámite del contrato VIEJO dejaría el filtro contradiciendo al tipo elegido.
      Fuera de una aprobación no hay solicitud y queda el contrato anterior, que es un hecho consumado.
      Si no hay ninguno, queda sin filtrar: no se inventa una vía.
    */
    /*
      YA NO SE PRE-FILTRA (pedido del 17/10/2026). Arrancar con el filtro del trámite puesto escondía la
      mitad de los tipos de contrato y había que descubrir la X del badge para verlos todos. La lista
      arranca completa; el filtro por trámite sigue estando, a mano, dentro de la ventana de elegir.
    */
    setFiltroTramite('');

    /*
      LO QUE PIDIÓ QUIEN CARGÓ LA SOLICITUD MANDA.

      La solicitud ya trae el contrato entero —tipo, período, días, jornadas, horario, categoría,
      importe, empresa y reemplazo—, así que aprobar es revisar y guardar, no volver a cargarlo todo
      mirando otra pantalla. Va al final del `setWizardData`, pisando lo que se dedujo de un contrato
      anterior (en un alta nueva no hay ninguno).

      La categoría viaja como `_id` del catálogo y el formulario trabaja con el id numérico: se traduce
      acá. Sin esa traducción quedaba sin elegir, y con ella en 0 quedaban el neto, el bruto y el resto.
    */
    const metaSolicitud: any = solicitud ? (solicitud.metadata as any) || {} : null;
    const catDeSolicitud = metaSolicitud?.categoriaSatId ? allCategoriasSat.find((c) => String(c._id) === String(metaSolicitud.categoriaSatId) || String(c.data?.id) === String(metaSolicitud.categoriaSatId)) : undefined;
    const rolDeSolicitud = (() => {
      const rf = metaSolicitud?.roles_frame?.[0] ?? metaSolicitud?.rolesFrameIds?.[0];
      const id = rf && typeof rf === 'object' ? rf._id : rf;
      return id ? allRoleFrames.find((r) => String(r._id) === String(id)) : undefined;
    })();
    const plantillasDeSolicitud = metaSolicitud?.contratoId ? contratoFrames.filter((cf) => plantillaEsDeContrato(cf, metaSolicitud.contratoId)) : [];
    /*
      La plantilla del tipo pedido: la única que tenga, o la del contrato anterior si es de ESTE tipo.
      Con varias y ninguna conocida queda vacía y se elige en el select de «Plantilla» —que es lo que
      define el Estado—, en vez de arrastrar la de un contrato anterior de OTRO tipo, que daría el
      estado de ese otro tipo.
    */
    const unicaPlantillaSolicitud = plantillasDeSolicitud.length === 1 ? plantillasDeSolicitud[0] : plantillasDeSolicitud.find((cf) => cf._id === initialContratoFrameId);
    const deLaSolicitud: Record<string, any> = !metaSolicitud
      ? {}
      : {
          ...(rolDeSolicitud?.data?.rol?.id != null ? { rol_frame_id: String(rolDeSolicitud.data.rol.id) } : {}),
          ...(catDeSolicitud?.data?.id != null ? { categoria_sat_id: String(catDeSolicitud.data.id) } : {}),
          ...(metaSolicitud.contratoId ? { contrato_id: String(metaSolicitud.contratoId) } : {}),
          ...(metaSolicitud.contratoId ? (unicaPlantillaSolicitud ? { contrato_frame_id: unicaPlantillaSolicitud._id, nombre_contrato: unicaPlantillaSolicitud.name, tipo_contrato_id: unicaPlantillaSolicitud.data?.id != null ? String(unicaPlantillaSolicitud.data.id) : '' } : { contrato_frame_id: '', nombre_contrato: '', tipo_contrato_id: '' }) : {}),
          // El horario pedido, por encima del de un contrato anterior.
          ...(metaHoraInicio && metaHoraFin ? { hora_inicio: metaHoraInicio, hora_fin: metaHoraFin } : {}),
          ...(metaSolicitud.empresaContratoId ? { empresaContratoId: String(metaSolicitud.empresaContratoId) } : {}),
          // La modalidad pedida; sin ella, la por defecto (no la del contrato anterior de la persona).
          modalidadId: metaSolicitud.modalidadId ? String(metaSolicitud.modalidadId) : '',
          // La sede que eligió quien pidió el alta.
          ...(Number((metaSolicitud as any).sedeId) > 0 ? { sede_id: String((metaSolicitud as any).sedeId) } : {}),
          ...(metaSolicitud.startDate ? { fecha_alta_contrato: String(metaSolicitud.startDate).slice(0, 10) } : {}),
          ...(metaSolicitud.dueDate ? { fecha_baja_contrato: String(metaSolicitud.dueDate).slice(0, 10) } : {}),
          ...(Number(metaSolicitud.diasPorSemana) ? { dias_por_semana: Number(metaSolicitud.diasPorSemana) } : {}),
          ...(Array.isArray(metaSolicitud.diasSemana) && metaSolicitud.diasSemana.length > 0 ? { dias_semana: metaSolicitud.diasSemana as number[] } : {}),
          ...(metaSolicitud.diasRotativos !== undefined ? { dias_rotativos: !!metaSolicitud.diasRotativos } : {}),
          // Los días sueltos pedidos (contratos por día): sin esto aprobar los perdía y quedaba sólo el período.
          ...(Array.isArray(metaSolicitud.fechasTrabajadas) ? { fechas_trabajadas: (metaSolicitud.fechasTrabajadas as string[]).map((f) => String(f).slice(0, 10)) } : {}),
          ...(Number(metaSolicitud.workdaysCount) ? { cantidad_jornadas_laborales: Number(metaSolicitud.workdaysCount) } : {}),
          // Un 0 pedido es un importe: tratado como «sin importe», abría con la jornada del contrato anterior de la persona.
          ...(metaSolicitud.dailyRate != null && Number.isFinite(Number(metaSolicitud.dailyRate)) ? { sueldo_jornada: Number(metaSolicitud.dailyRate) } : {}),
          ...(metaSolicitud.isReplacement !== undefined ? { reemplazo: !!metaSolicitud.isReplacement } : {}),
          ...(metaSolicitud.empleado_id_reemplezado ? { empleado_id_reemplezado: String(metaSolicitud.empleado_id_reemplezado) } : {}),
          // El motivo que eligió quien pidió el alta.
          ...((metaSolicitud as any).motivoReemplazoId ? { motivoReemplazoId: String((metaSolicitud as any).motivoReemplazoId) } : {}),
        };

    /*
      UN CONTRATO NUEVO ARRANCA EN EL ESTADO IMPOSITIVO DE SU PLANTILLA, no en el del contrato anterior.

      Se fija acá y no se deja sólo al efecto de `estadoImpositivoAuto`: ese efecto corre cuando cambia
      la plantilla, y abrir el wizard con la MISMA que la vez anterior —aprobar dos solicitudes de
      «Jornada» seguidas— no la cambia. El estado quedaba en `initialEstadoId` (el del contrato
      anterior, o «Activo») y el contrato no caía en la bandeja de ARCA. Es la misma regla que
      `esAltaNueva`, evaluada con la persona que se acaba de resolver.
    */
    const esContratoNuevo = !!approveSolicitudId || renovar || (typeof contractIndex !== 'number' && !contractOverride && !allUsers.some((m) => m._id === user._id));
    const estadoDelContratoNuevo = esContratoNuevo ? estadoImpositivoDePlantilla(allEstados, deLaSolicitud.contrato_frame_id ?? initialContratoFrameId) : undefined;

    const catInicial = initialCatId ? allCategoriasSat.find((c) => String(c.data?.id) === String(initialCatId)) : undefined;
    setConvenioFiltro(String((catDeSolicitud || catInicial)?.data?.convenio || '').trim());
    setModalCategoriasConvenio(false);
    // El motivo de otra valoración ya no se pide (15/11/2026); el que un contrato viejo tenga cargado se
    // conserva al editarlo. Sólo con un contrato puntual de ESTE proyecto: el de otro no justifica nada acá.
    setMotivoValoracion(String((contratoPorIndice as any)?.valoracionOverride?.motivo || ''));
    // El contrato de ESTE proyecto que se va a editar (el del índice, o el último): su regla de nacimiento.
    const contratosDelProyecto = (currentProjectMeta?.contracts as any[]) || [];
    // El último de verdad: una lápida (contrato anulado) no tiene regla (etapa 2b).
    const editado = contratoPorIndice || [...contratosDelProyecto].reverse().find((c: any) => c?.estadoContrato !== 'ANULADO') || null;
    setReglaContratoEditado(String(editado?.valoracion_regla_id?._id || editado?.valoracion_regla_id || ''));
    setClaveAltaEditado(editado ? claveDeAlta(editado) : '');
    setAvisoConvenio('');

    const contratoInicial = contratos.find((c) => c._id === (deLaSolicitud.contrato_id ?? initialContratoId));
    const semanaInicialCalc =
      esContratoNuevo && !metaSolicitud && contratoInicial?.data?.modoFechas !== 'dias'
        ? semanaDelTipoDeContrato(contratoInicial?.data?.diasPorSemana, Array.isArray((lastContract as any)?.dias_semana) ? ((lastContract as any).dias_semana as number[]) : [], !!(lastContract as any)?.dias_rotativos)
        : null;
    const semanaInicial = semanaInicialCalc ? { dias_por_semana: semanaInicialCalc.diasPorSemana, dias_semana: semanaInicialCalc.dias } : {};

    /*
      La jornada con la que abre: lo pedido en la solicitud, o lo que tenía el contrato.

      RENOVAR ES UN CONTRATO NUEVO: el importe sale de la ESCALA VIGENTE de su categoría con su tipo de
      contrato (`importePorJornadaDeCategoria`), como cuando se elige la categoría en un alta. Copiar el
      del vencido arrastraba un importe calculado con otra escala —o con la cuenta vieja— y el
      formulario lo mostraba como una «diferencia» que nadie había decidido.
    */
    const catParaEscala = allCategoriasSat.find((c) => String(c.data?.id) === String(deLaSolicitud.categoria_sat_id ?? initialCatId));
    const tipoParaEscala = contratos.find((c) => c._id === (deLaSolicitud.contrato_id ?? initialContratoId));
    const jornadaDeEscala = catParaEscala ? importePorJornadaDeCategoria(catParaEscala, Number(tipoParaEscala?.data?.multiplicadorDiario) || null, Number(tipoParaEscala?.data?.cantidadJornadas) || null) : 0;
    const jornadaInicial = renovar && jornadaDeEscala > 0 ? jornadaDeEscala : Number(deLaSolicitud.sueldo_jornada ?? lastContract?.sueldo_jornada) || 0;
    jornadaBaseWizard.current = jornadaInicial > 0 || deLaSolicitud.sueldo_jornada === 0 ? jornadaInicial : null;
    // La propuesta automática (ver abajo) arranca con la categoría y el tipo con los que abre: abrir no es «cambiarlos».
    propuestaWizard.current = `${deLaSolicitud.categoria_sat_id ?? initialCatId}::${deLaSolicitud.contrato_id ?? initialContratoId}`;
    // Reset wizard data with pulled data or defaults
    setWizardData({
      rol_frame_id: initialRolFrameId,
      categoria_sat_id: initialCatId,
      contrato_id: agregaNuevo ? '' : initialContratoId,
      contrato_frame_id: agregaNuevo ? '' : initialContratoFrameId,
      nombre_contrato: agregaNuevo ? '' : initialNombreContrato,
      tipo_contrato_id: agregaNuevo ? '' : initialTipoContratoId,
      estado_id: agregaNuevo ? '' : initialEstadoId,
      empresaContratoId: lastContract?.empresaContratoId ? String(lastContract.empresaContratoId) : '',
      empresaReleaseId: lastContract?.empresaReleaseId ? String(lastContract.empresaReleaseId) : '',
      modalidadId: lastContract?.modalidadId ? String(lastContract.modalidadId) : '',
      // Editando un contrato, su horario o vacío (se pide al guardar): inventarle 09:00–18:00 lo cambiaba sin avisar.
      hora_inicio: lastContract?.hora_inicio || (editaContratoExistente ? '' : metaHoraInicio || '09:00'),
      hora_fin: lastContract?.hora_fin || (editaContratoExistente ? '' : metaHoraFin || '18:00'),
      // Renovar deja el período vacío: es lo único que cambia, y precargar el vencido invita a guardarlo igual.
      fecha_alta_contrato: sinFechasPrecargadas ? altaDeLaRenovacion : formatDate(lastContract?.fecha_alta_contrato) || formatDate(new Date()),
      fecha_baja_contrato: sinFechasPrecargadas ? '' : formatDate(lastContract?.fecha_baja_contrato),
      cantidad_jornadas_laborales: lastContract?.cantidad_jornadas_laborales || 5,
      // Los contratos anteriores a este campo no traen días: se abren vacíos y hay que elegirlos,
      // en vez de inventar una semana que nadie declaró.
      dias_por_semana: Number((lastContract as any)?.dias_por_semana) || 5,
      dias_semana: Array.isArray((lastContract as any)?.dias_semana) ? ((lastContract as any).dias_semana as number[]) : [],
      dias_rotativos: !!(lastContract as any)?.dias_rotativos,
      fechas_trabajadas: !sinFechasPrecargadas && Array.isArray((lastContract as any)?.fechas_trabajadas) ? ((lastContract as any).fechas_trabajadas as string[]) : [],
      sueldo_jornada: renovar && jornadaDeEscala > 0 ? jornadaDeEscala : lastContract?.sueldo_jornada || 0,
      sueldo_mano: lastContract?.sueldo_mano || 0,
      sueldo_mano_texto: lastContract?.sueldo_mano_texto || '',
      sueldo_diario_neto: lastContract?.sueldo_diario_neto || 0,
      diferencia_diaria_neto: lastContract?.diferencia_diaria_neto || 0,
      sueldo_neto: lastContract?.sueldo_neto || 0,
      sueldo_bruto: lastContract?.sueldo_bruto || 0,
      sede_id: initialSedeId,
      reemplazo: lastContract?.reemplazo || false,
      empleado_id_reemplezado: lastContract?.empleado_id_reemplezado || '',
      motivoReemplazoId: (lastContract as any)?.motivoReemplazoId ? String((lastContract as any).motivoReemplazoId) : '',
      // Un contrato NUEVO no arrastra la excepción del anterior: arranca heredando el que le toca.
      // Renovar sí lo conserva: es el mismo puesto, con otro período.
      puestoDesempenado: esContratoNuevo && !renovar ? '' : String((lastContract as any)?.puestoDesempenado || ''),
      observaciones: lastContract?.observaciones || '',
      areaShiftAssignments: areaShiftAssignments,
      // Contrato NUEVO sin solicitud: la semana del tipo de contrato precargado (ver `semanaDelTipoDeContrato`).
      ...semanaInicial,
      // Lo de la solicitud, último: es lo que pidió quien la cargó.
      ...deLaSolicitud,
      ...(esContratoNuevo ? { estado_id: estadoDelContratoNuevo ? String(estadoDelContratoNuevo.data.id) : '' } : {}),
    });

    /*
      LAS JORNADAS AJUSTADAS A MANO EN LA SOLICITUD SIGUEN AJUSTADAS.

      Sin esto el wizard las recalculaba del calendario apenas abría y pisaba el número que se pidió,
      con su motivo. Fuera de una aprobación arranca sin ajuste: el estado es de la pantalla y, si no
      se limpia, queda el de la vez anterior.
    */
    setAjusteJornadas(metaSolicitud?.workdaysOverridden ? { ajustado: true, motivo: String(metaSolicitud.workdaysOverrideReason || ''), nota: String(metaSolicitud.workdaysOverrideNote || '') } : { ajustado: false, motivo: '', nota: '' });
    // El rol pedido tiene que estar en el desplegable aunque no esté en la ficha: si falta, se suma al guardar.
    setRolFrameAgregado(rolDeSolicitud || null);
  };

  /*
    EL WIZARD ESPERA A LOS CATÁLOGOS.

    Se precarga TRADUCIENDO lo guardado contra ellos: el rol de la solicitud a su id del desplegable,
    la categoría a su convenio, el tipo de contrato a su plantilla y de ahí al Estado. Los catálogos
    se cargan en segundo plano y, desde Solicitudes, el modal se abría apenas estaba el proyecto: con
    las listas todavía vacías no se traducía nada —sin rol, sin Estado— y lo que se veía era lo del
    contrato ANTERIOR (su categoría, su convenio). Si todavía no llegaron, la apertura queda pendiente
    y se hace cuando llegan.
  */
  /*
    AGREGAR CON EL CONTRATO VIGENTE QUE YA TIENE EN OTRO PROYECTO, sin pasar por el wizard. Se copia ese
    contrato a este proyecto (ver `copiaParaOtroProyecto`: sin área ni turno, que se asignan después
    desde la tabla, y sin los documentos del otro proyecto) y se manda al mismo `assign-member` que usa
    el wizard, así pasa por las mismas validaciones (valoración del proyecto, puesto, escala).
  */
  const [agregandoConContrato, setAgregandoConContrato] = useState<string | null>(null);
  const agregarConContratoVigente = async (user: User) => {
    const contrato = user.contratoQueRige;
    if (!project || !contrato) return;
    /*
      TAMBIÉN CON UN CONTRATO NO VIGENTE (02/12/2026, pedido del usuario): se lo suma al equipo con el
      contrato que tiene, aunque ya haya terminado. El server lo acepta igual que la copia de uno vigente
      (mismo estado, sin regla de alta ARCA porque es una copia, no un alta). Se avisa que no rige hoy.
    */
    const vigente = esContratoVigente(contrato as any);
    const nombre = user.metadata?.fullName || `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email;
    const r = await sweetAlert.confirm(
      vigente ? 'Agregar con su contrato vigente' : 'Agregar con su contrato (no vigente)',
      `${nombre} entra a este proyecto con su contrato ${contrato.nombre_contrato || ''} (alta ${formatContractDate(contrato.fecha_alta_contrato)}, baja ${contrato.fecha_baja_contrato ? formatContractDate(contrato.fecha_baja_contrato) : '—'})${contrato.nombre_proyecto ? `, el mismo que tiene en ${contrato.nombre_proyecto}` : ''}.${vigente ? '' : ' Ese contrato NO está vigente: queda en el equipo con esas fechas. Si va a volver a trabajar, usá «Nuevo contrato».'} El área y el turno se le asignan después desde la tabla de equipo.`,
      'Sí, agregar',
      'Cancelar',
    );
    if (!r.isConfirmed) return;
    setAgregandoConContrato(user._id);
    try {
      const resultado = await projectsAPI.assignMember(project._id, {
        userId: user._id,
        contract: {
          ...copiaParaOtroProyecto(contrato as any),
          externalEmployeeId: (user.metadata as any)?.id,
          externalProjectId: (project.metadata as any)?.id || (project as any).externalId,
        },
      });
      // Un coordinador no se copia el contrato (server, 02/12/2026): queda en el equipo con el de su proyecto.
      if (resultado?.sinContratoPropio) sweetAlert.success('Miembro agregado', `${nombre} es coordinador: queda en el equipo con su contrato de ${contrato.nombre_proyecto || 'su proyecto'}, sin copiarlo a este proyecto. Los recibos le siguen llegando por ese contrato.`);
      else sweetAlert.success('Miembro agregado', `${nombre} entró con su contrato${vigente ? ' vigente' : ''}.`);
      const updatedProject = await projectsAPI.getProject(project._id, { team: 'ids' });
      setProject(updatedProject);
      setTeamConfig(updatedProject.teamConfig || []);
      await fetchFullTeamLite();
      fetchTeamPage(teamPage);
    } catch (error: any) {
      const msg = error?.response?.data?.error || error?.message || 'No se pudo agregar.';
      sweetAlert.error('No se pudo agregar con ese contrato', `${msg}\nPodés agregarlo con un contrato nuevo desde «Nuevo contrato».`);
    } finally {
      setAgregandoConContrato(null);
    }
  };
  const [aperturaPendiente, setAperturaPendiente] = useState<Parameters<typeof abrirWizardAhora> | null>(null);
  const handleOpenWizard = async (...args: Parameters<typeof abrirWizardAhora>) => {
    if (!catalogosWizardListos) {
      setAperturaPendiente(args);
      return;
    }
    await abrirWizardAhora(...args);
  };
  useEffect(() => {
    if (!catalogosWizardListos || !aperturaPendiente) return;
    const args = aperturaPendiente;
    setAperturaPendiente(null);
    void abrirWizardAhora(...args);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogosWizardListos, aperturaPendiente]);

  /*
    AL LLEGAR DESDE «Ver su contrato en X» (03/12/2026): el modal de contratos de otro proyecto, sin contratos
    ahí, manda acá con la persona. Cuando el equipo de ESTE proyecto está cargado se le abre la ventana.
  */
  useEffect(() => {
    const quien = (location.state as any)?.abrirContratosDe;
    if (!quien || !project || String(project._id) !== String(projectId)) return;
    const u = allUsers.find((x) => String(x._id) === String(quien));
    if (!u) return;
    navigate(location.pathname, { replace: true, state: null });
    void handleOpenMemberDetail(u);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state, project, allUsers]);

  // Al llegar desde "Editar" del modal de Contratos (admin), abrir el wizard precargado con ese contrato.
  const wizardAutoOpenedRef = useRef(false);
  useEffect(() => {
    const st = location.state as any;
    if (wizardAutoOpenedRef.current) return;
    if (!st?.openWizardFor || !project) return;
    const { userId, contractIndex, renovar } = st.openWizardFor;
    if (!userId) return;
    wizardAutoOpenedRef.current = true;
    handleOpenWizard(userId, undefined, typeof contractIndex === 'number' ? contractIndex : undefined, undefined, { renovar: !!renovar });
    navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state, project]);

  /**
   * Campos del paso 1 que faltan completar. Es la única fuente de verdad de qué es obligatorio: los
   * asteriscos de las etiquetas salen de esta misma lista, para que no prometan algo que después no
   * se valida (antes el único chequeo real era el de área/turno).
   */
  const faltantesPaso1 = (): string[] => {
    const faltan: string[] = [];
    if (!wizardData.rol_frame_id) faltan.push('Role Frame a Desempeñar');
    if (!esServicios && !wizardData.categoria_sat_id) faltan.push('Categoría');
    if (!wizardData.contrato_id) faltan.push('Tipo de contrato');
    // La Plantilla solo se elige a mano cuando el contrato tiene más de una (si hay una sola se
    // asigna sola, y si no hay ninguna se puede guardar igual: solo no se podrá generar el PDF).
    const plantillas = contratoFrames.filter((cf) => plantillaEsDeContrato(cf, wizardData.contrato_id));
    if (plantillas.length > 1 && !wizardData.contrato_frame_id) faltan.push('Plantilla');
    if (!wizardData.estado_id) faltan.push('Estado');
    // Un contrato a plazo tiene que decir cuándo termina; los de tiempo indeterminado no llevan baja
    // (de hecho el campo ni se muestra).
    const contratoSel = contratos.find((c) => c._id === wizardData.contrato_id);
    const diasSueltos = contratoSel?.data?.modoFechas === 'dias';
    // Servicios por día (ver `rangoConDiasWizard`): desde/hasta como un período, y la lista de días sale de los de la semana.
    const rango = diasSueltos && tramitePorContrato.get(wizardData.contrato_id) === 'constancia_cuit';
    if (diasSueltos && !rango && wizardData.fechas_trabajadas.length === 0) faltan.push('Días que trabaja (marcalos en el calendario)');
    if (rango && wizardData.fecha_alta_contrato && wizardData.fecha_baja_contrato && wizardData.fechas_trabajadas.length === 0) faltan.push('Días que trabaja (ningún día de la semana elegido cae entre el desde y el hasta)');
    // Antes venía siempre precargada (hoy o la del contrato); renovar la deja vacía a propósito.
    if ((!diasSueltos || rango) && !wizardData.fecha_alta_contrato) faltan.push('Fecha alta contrato');
    if (contratoSel && (!diasSueltos || rango) && !contratoSel.data.esTiempoIndeterminado && !wizardData.fecha_baja_contrato) faltan.push('Fecha baja contrato');
    if (!wizardData.areaShiftAssignments || wizardData.areaShiftAssignments.length === 0) faltan.push('Área y turno');
    else if (wizardData.areaShiftAssignments.some((a) => a.pendienteSede)) faltan.push('La sede del área (elegí el turno en la sede donde trabaja)');
    if (!wizardData.hora_inicio || !wizardData.hora_fin) faltan.push('Horario (entrada y salida)');
    if (horarioExcedidoWizard) faltan.push(`Horario dentro de las ${limiteHorasWizard} h por jornada del contrato`);
    if (erroresJornadasWizard.jornadas) faltan.push('Cantidad de jornadas');
    if (erroresJornadasWizard.motivo || erroresJornadasWizard.nota) faltan.push('Motivo del ajuste de jornadas');
    // Igual que en la app: un reemplazo dice a quién y por qué.
    if (wizardData.reemplazo && motivosReemplazo.length > 0 && !wizardData.motivoReemplazoId) faltan.push('Motivo del reemplazo');
    /*
      LOS DÍAS QUE TRABAJA SON OBLIGATORIOS, no una sugerencia.

      El aviso ámbar de abajo del campo («Elegí exactamente 5 día(s)») decía lo que faltaba pero no
      frenaba nada: se guardaba igual, con la cantidad declarada y ningún día marcado. Eso deja un
      contrato afirmando que trabaja cinco días sin decir cuáles — el dato queda a medias justo donde
      importa, que es cuando hay que saber si un feriado o una licencia le caen en día laborable.

      La regla vive en `faltaDefinirDias` y no se copia acá: comparte con el aviso del campo la parte
      de los días, y agrega la cantidad — que al guardar tampoco puede quedar vacía.
    */
    const faltaDias = diasSueltos && !rango ? '' : faltaDefinirDias(wizardData.dias_por_semana, wizardData.dias_rotativos, wizardData.dias_semana);
    if (faltaDias) faltan.push(`Días que trabaja (${faltaDias})`);
    return faltan;
  };

  /*
    GUARDAR UNA SOLA VEZ. Dos clics seguidos en GUARDAR mandaban dos `assign-member` y creaban dos
    contratos (o dos solicitudes). El ref corta la reentrada en el acto —el estado de React llega un
    render tarde— y el estado apaga el botón y lo hace decir «Guardando…» mientras tanto.
  */
  const guardandoWizardRef = useRef(false);
  const [guardandoWizard, setGuardandoWizard] = useState(false);

  /** Cerrar el wizard sin guardar: la cruz, el fondo o «Cancelar». */
  const cerrarWizard = () => {
    setSelectedUserForWizard(null);
    setRenovando(false);
    // El oficio agregado a mano es de ESTA carga: si se cierra sin guardar, no queda nada.
    setRolFrameAgregado(null);
    setRolFrameBusqueda('');
    // Abierto desde Solicitudes no hay pantalla atrás: cerrarlo es cerrar el modo entero.
    soloAprobacion?.onCerrar();
  };

  const handleSaveWizard = async () => {
    if (guardandoWizardRef.current) return;
    guardandoWizardRef.current = true;
    setGuardandoWizard(true);
    try {
      await guardarWizard();
    } finally {
      guardandoWizardRef.current = false;
      setGuardandoWizard(false);
    }
  };
  const guardarWizard = async () => {
    if (!selectedUserForWizard || !project) return;

    const faltan = faltantesPaso1();
    if (faltan.length > 0) {
      sweetAlert.error('Faltan campos obligatorios', `Completá: ${faltan.join(', ')}.`);
      setWizardStep(1);
      return;
    }
    if (contratoArcaNoPermitido) {
      sweetAlert.error('Tipo de contrato', contratoEnFechas!.mensaje);
      setWizardStep(1);
      return;
    }
    // La forma de pago elegida pide datos bancarios que la persona no tiene (o ya no se ofrece).
    if (rechazoFormaPago) {
      sweetAlert.error('Forma de pago', rechazoFormaPago);
      setWizardStep(1);
      return;
    }

    /*
      SIN LA LISTA DEL EQUIPO NO SE GUARDA. Si falló al cargar, todos parecen nuevos: guardar a alguien que
      ya está le agregaba un contrato y le reescribía el área y el rol del equipo.
    */
    if (!equipoCargado.current) {
      sweetAlert.error('No se cargó el equipo', 'No se pudo leer quiénes forman el equipo, así que no se puede saber si esta persona ya está. Recargá la página y volvé a intentar.');
      return;
    }
    // Determine if this is an update (existing member) or new assignment
    const isExistingMember = teamMembers.some((m) => m._id === selectedUserForWizard._id);

    /*
      QUÉ DE LO DEL EQUIPO SE ESCRIBE (ver `compartido/configDelEquipo.ts`). ÁREA Y TURNO: el equipo queda
      exactamente como el contrato que rige o el nuevo (aprobar/renovar), sin preguntar (12/11/2026).
      ROL: editando, sólo si se cambió; en un contrato nuevo con otro rol que el del equipo, se pregunta.
    */
    const contratoNuevoDeMiembro = isExistingMember && (!!approvingSolicitudId || renovando);
    const nombreRolElegido = allRoleFrames.find((rf) => String(rf.data?.rol?.id) === String(wizardData.rol_frame_id))?.name || '';
    const alAbrir = equipoAlAbrir.current;
    let confirmado: { areas?: boolean; rol?: boolean } = {};
    if (contratoNuevoDeMiembro && alAbrir) {
      const areasContrato = firmaDeAreas(wizardData.areaShiftAssignments);
      const dif = diferenciasConElEquipo({ areasEquipo: alAbrir.areasEquipo, areasContrato, rolEquipo: alAbrir.rolEquipo, rolContrato: nombreRolElegido });
      if (dif.rol) {
        const linea = `Rol: ${approvingSolicitudId ? 'la solicitud declara' : 'el contrato nuevo tiene'} ${nombreRolElegido}; hoy en el equipo es ${alAbrir.rolEquipo}.`;
        const r = await sweetAlert.confirm('¿Cambiar también el rol en el equipo?', `${linea} El contrato se guarda igual con lo elegido; «No» deja el rol del equipo como está. El área y el turno del equipo pasan a ser los del contrato.`, 'Sí, cambiar el rol', 'No, sólo el contrato');
        confirmado = r.isConfirmed ? { rol: true } : {};
      }
    }
    const actualizarEquipo = queActualizarDelEquipo({
      nuevoEnElEquipo: !isExistingMember,
      contratoNuevo: contratoNuevoDeMiembro,
      editaElQueRige: !!alAbrir?.editaElQueRige,
      precarga: alAbrir?.precarga || null,
      ahora: { rolFrameId: String(wizardData.rol_frame_id || ''), areas: firmaDeAreas(wizardData.areaShiftAssignments) },
      confirmado,
    });

    try {
      setLoading(true);
      // Construct the data to send to specific assignment endpoint
      // backend will handle UserProject and internal assignedUsers
      // Extract first assignment for backward-compatible contract fields
      const firstAssignment = wizardData.areaShiftAssignments[0];
      const primaryShiftId = firstAssignment?.shiftIds?.[0] || '';
      const primaryAreaId = firstAssignment?.areaId || '';

      // Los contratos de tiempo indeterminado no llevan fecha de baja
      // El Contrato (tipo) es la fuente de verdad de "tiempo indeterminado"; se resuelve por ahí y no
      // por la Plantilla, para que funcione aunque el Contrato todavía no tenga ninguna asignada.
      const contratoSel = contratos.find((c) => c._id === wizardData.contrato_id);
      const esTiempoIndeterminado = contratoSel ? contratoSel.data.esTiempoIndeterminado : false;

      // El rol frame se toma de `roles_frame`; el backend no lo resuelve desde `infos`, así que
      // mandamos el nombre elegido para que no quede "Sin rol frame".
      const rfSel = allRoleFrames.find((rf) => String(rf.data?.rol?.id) === String(wizardData.rol_frame_id));

      const respuestaAlta = await projectsAPI.assignMember(project._id, {
        userId: selectedUserForWizard._id,
        // Aprobar SIEMPRE agrega un contrato, aunque la persona ya esté en el equipo: una renovación
        // es un contrato nuevo y el anterior tiene que seguir estando (es el historial de la persona).
        // Renovar, lo mismo: el contrato vencido queda y se agrega el nuevo.
        isUpdate: approvingSolicitudId || renovando ? false : isExistingMember,
        // Si se está editando un contrato puntual, el backend actualiza ESE índice (no el último).
        contractIndex: approvingSolicitudId || renovando ? undefined : (editingContractIndex ?? undefined),
        // Si el wizard se abrió para aprobar una solicitud, el backend la marca aprobada.
        // Qué solicitud se está aprobando: el contrato va en la persona real, así que hay que decir cuál.
        approveSolicitud: approvingSolicitudId || undefined,
        // Sólo al aprobar: queda guardado en la solicitud y se lee desde la app (ver `solicitudRevision`).
        comentarioRevision: approvingSolicitudId ? comentarioRevision.trim() || undefined : undefined,
        actualizarEquipo,
        contract: {
          ...wizardData,
          ...(renovando && textoCustomDeRenovacion.current && textoCustomDeRenovacion.current.nombreContrato === wizardData.nombre_contrato ? { contenidoCustomContrato: textoCustomDeRenovacion.current.texto } : {}),
          fecha_baja_contrato: esTiempoIndeterminado && !porDiasSueltosWizard ? '' : wizardData.fecha_baja_contrato,
          // Sólo con días sueltos: si el tipo pasó a ser por período, los días que hubiera quedan afuera.
          fechas_trabajadas: porDiasSueltosWizard ? wizardData.fechas_trabajadas : [],
          areaId: primaryAreaId,
          shiftId: primaryShiftId,
          areaShiftAssignments: wizardData.areaShiftAssignments.map(({ pendienteSede, sedeId, ...a }) => {
            const guardar = sedeParaGuardar(project.areasConfig as any, a.areaId, sedeId, sedePrincipalDe(project.metadata));
            return { ...a, ...(guardar ? { sedeId: guardar } : {}) };
          }),
          externalEmployeeId: (selectedUserForWizard.metadata as any)?.id,
          externalProjectId: (project.metadata as any)?.id || project.externalId,
          sede_id: Number(wizardData.sede_id),
          estado_id: Number(wizardData.estado_id),
          categoria_sat_id: Number(wizardData.categoria_sat_id),
          nombre_contrato: wizardData.nombre_contrato,
          tipo_contrato_id: wizardData.tipo_contrato_id ? Number(wizardData.tipo_contrato_id) : null,
          nombre_rol_frame: rfSel?.name || '',
          rol_frame_id: Number(wizardData.rol_frame_id),
          /*
            El motivo de una categoría de otra valoración ya no se pide (15/11/2026, pedido del usuario).
            Sólo viaja el que traía un contrato viejo al editarlo, para no borrarlo.
          */
          valoracionOverride: categoriaElegidaDeOtraValoracion && motivoValoracion.trim() ? { motivo: motivoValoracion.trim() } : undefined,
          empleado_id_reemplezado: wizardData.empleado_id_reemplezado ? Number(wizardData.empleado_id_reemplezado) : null,
          // null (no "") para que Mongoose no falle al castear a ObjectId; sin reemplazo no hay motivo.
          motivoReemplazoId: wizardData.reemplazo && wizardData.motivoReemplazoId ? wizardData.motivoReemplazoId : null,
          // Vacío = hereda. Sólo viaja un código cuando se eligió uno distinto del que le toca.
          puestoDesempenado: wizardData.puestoDesempenado || '',
          dias_por_semana: wizardData.dias_por_semana,
          dias_semana: wizardData.dias_semana,
          dias_rotativos: wizardData.dias_rotativos,
          // Enviar null (no "") para que Mongoose no falle al castear a ObjectId cuando no se elige empresa.
          empresaContratoId: wizardData.empresaContratoId || null,
          empresaReleaseId: wizardData.empresaReleaseId || null,
          // Vacío = la por defecto: el server la resuelve y la deja escrita en el contrato.
          modalidadId: wizardData.modalidadId || modalidadPorDefectoId || null,
          // Los datos de ARCA bloqueados viajan TAL CUAL estaban guardados (ver `datosArcaOriginales`).
          ...(datosArcaOriginales || {}),
          // Jornadas cargadas a mano: el server no las pisa con las que fija el tipo de contrato.
          jornadas_ajustadas: hayAjuste(datosJornadasWizard),
          motivo_ajuste_jornadas: hayAjuste(datosJornadasWizard) ? [ajusteJornadas.motivo, ajusteJornadas.nota.trim()].filter(Boolean).join(' · ') : '',
        },
      });

      /*
        El oficio elegido por el buscador se le suma a la FICHA de la persona.

        Que además sea Utilero no es un dato de este contrato: la próxima vez tiene que aparecer en la
        lista corta sin que nadie lo vuelva a buscar. Va con su propio catch porque el miembro ya quedó
        guardado y eso es lo que no se puede perder.
      */
      // Sólo si es el que quedó elegido: si después se cambió por otro, no hay nada que sumar.
      if (rolFrameAgregado && String(rolFrameAgregado.data?.rol?.id) === String(wizardData.rol_frame_id) && !userAssignedRoleFrames.some((rf) => rf._id === rolFrameAgregado._id)) {
        try {
          await usersAPI.agregarRolesFrame(selectedUserForWizard._id, [rolFrameAgregado._id]);
        } catch (e) {
          console.error('No se pudo agregar el rol empresa a la ficha:', e);
        }
      }

      const wasApproving = !!approvingSolicitudId;
      const nombre = selectedUserForWizard.metadata?.fullName || selectedUserForWizard.firstName || 'El usuario';
      // Aprobada desde Solicitudes, el aviso lo da esa pantalla (centrado, y después la fila se va a Contratos).
      if (!(soloAprobacion && wasApproving)) sweetAlert.success(renovando ? 'Contrato renovado' : wasApproving ? 'Solicitud Aprobada' : isExistingMember ? 'Miembro Actualizado' : 'Miembro Agregado', renovando ? `${nombre} tiene un contrato nuevo; el vencido quedó en su historial. Ya está en Contratos › Trámite impositivo para gestionarlo.` : `${nombre} ha sido ${wasApproving ? 'aprobado e incorporado al equipo' : isExistingMember ? 'actualizado' : 'incorporado al equipo'}.`);

      /*
        MODO «SÓLO APROBACIÓN» (abierto desde Solicitudes): el alta ya está guardada y la solicitud ya
        figura aprobada en el server. Se avisa YA a quien abrió el modal —que recarga su lista— y no se
        pasa por los refrescos de la pantalla del equipo (equipo, pestañas, contador), que acá no se
        ven y, si uno tardaba o fallaba, dejaban la lista de Solicitudes con el estado viejo.
      */
      if (soloAprobacion) {
        setApprovingSolicitudId(null);
        setRenovando(false);
        setSelectedUserForWizard(null);
        setRolFrameAgregado(null);
        setRolFrameBusqueda('');
        setShowAddModal(false);
        /*
          A QUÉ BANDEJA FUE EL CONTRATO NUEVO (15/11/2026): el aviso de Solicitudes decía siempre «pasa a
          Contratos», y casi siempre va a Trámite impositivo. Sale del estado con que lo guardó el server
          (que lo manda directo a Contratos si el tipo no firma nada) y del CUIT de la persona.
        */
        let destinoAlta: string | undefined;
        if (wasApproving) {
          const nuevo = (respuestaAlta?.userProject?.contracts || []).find((c: any) => String(c?.solicitudId || '') === String(approvingSolicitudId));
          const est = nuevo ? allEstados.find((e) => claveEstado(e.name) === claveEstado(String(nuevo.nombre_estado_empleado || ''))) : undefined;
          if (est?.data?.esImpositivo) {
            const sinCuit = noPoseeCuit(selectedUserForWizard.metadata?.cuit, selectedUserForWizard.metadata?.sinCuit);
            destinoAlta = `Trámite impositivo › ${sinCuit ? 'Sin CUIT' : est.data?.tipoImpositivo === 'alta_temprana_afip' ? 'Alta temprana de ARCA' : 'Constancia de CUIT'}`;
          } else if (est) destinoAlta = 'Contratos';
        }
        soloAprobacion.onAprobada(destinoAlta);
        return;
      }

      // Refresh Data
      const updatedProject = await projectsAPI.getProject(project._id, { team: 'ids' });
      setProject(updatedProject);
      setTeamConfig(updatedProject.teamConfig || []);

      await fetchFullTeamLite();
      fetchTeamPage(teamPage);

      // Si se aprobó una solicitud, refrescar la pestaña Solicitudes y su contador.
      if (wasApproving) {
        setSolicitudesRefresh((x) => x + 1);
        try {
          const solis = await usersAPI.listSolicitudes();
          setSolicitudesCount(solis.filter((u) => u.metadata?.projectIds?.includes(projectId!) && (u.metadata?.solicitudStatus || 'pendiente') === 'pendiente').length);
        } catch {
          /* noop */
        }
      }
      setApprovingSolicitudId(null);
      setRenovando(false);

      setSelectedUserForWizard(null);
      setRolFrameAgregado(null);
      setRolFrameBusqueda('');
      setShowAddModal(false);
      // (En modo «sólo aprobación» se avisó más arriba y se salió antes de los refrescos.)
    } catch (error: any) {
      console.error('Assign member error:', error);
      /*
        LA SOLICITUD YA TIENE SU CONTRATO (19/11/2026): el server no crea un segundo y dice cuál es.
        En vez de dejar a quien aprueba trabado con un «ya existe», se ofrece abrir ESE contrato para
        editarlo, que es lo que se quería hacer (lo cargado en este formulario se descarta).
      */
      const existente = error.response?.status === 409 && error.response?.data?.codigo === 'SOLICITUD_YA_TIENE_CONTRATO' ? error.response.data.contrato : null;
      if (existente && typeof existente.contractIndex === 'number') {
        const periodo = `${existente.nombre_contrato || 'Contrato'} · alta ${existente.fecha_alta_contrato || '—'}${existente.fecha_baja_contrato ? ` · baja ${existente.fecha_baja_contrato}` : ''}`;
        const r = await sweetAlert.confirm('Esta solicitud ya tiene su contrato', `${periodo}.\n\nAprobarla de nuevo crearía un segundo contrato para la misma solicitud. Si hay que cambiar algo, se edita ése. Lo cargado en este formulario no se guarda.`, 'Abrir ese contrato', 'Cancelar');
        if (r.isConfirmed) await handleOpenWizard(String(existente.userId), undefined, existente.contractIndex);
        return;
      }
      let errorMsg = 'Internal server error during assignment';
      if (error.response?.data?.error) {
        errorMsg = error.response.data.error;
        // `details` a veces es un objeto (la superposición manda proyecto y fechas): pegarlo tal cual
        // decía «Detalles: [object Object]». El mensaje del server ya trae lo que hay que saber.
        if (typeof error.response?.data?.details === 'string' && error.response.data.details) {
          errorMsg += `\nDetalles: ${error.response.data.details}`;
        }
      }
      sweetAlert.error('Error', errorMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveUser = async (userId: string) => {
    if (!project) return;
    const result = await sweetAlert.confirm('¿Retirar del equipo?', 'El usuario será retirado del proyecto y se eliminarán sus asignaciones de áreas y turnos.');
    if (!result.isConfirmed) return;

    try {
      setLoading(true);

      // Use the new thorough removal endpoint
      await projectsAPI.removeMember(project._id, userId);

      // Refresh local state (equipo liviano + página actual, no todo el tenant → evita OOM)
      const updatedProject = await projectsAPI.getProject(project._id, { team: 'ids' });
      setProject(updatedProject);
      setTeamConfig(updatedProject.teamConfig || []);
      await fetchFullTeamLite();
      fetchTeamPage(teamPage);

      sweetAlert.success('Usuario Retirado', 'El usuario ha sido retirado del equipo y sus asignaciones han sido limpiadas.');
    } catch (error: any) {
      console.error('Error removing user:', error);
      sweetAlert.error('Error', error.response?.data?.error || 'No se pudo retirar al usuario.');
    } finally {
      setLoading(false);
    }
  };

  /**
   * Sube el PDF de "Alta ARCA"/"Alta Servicios" de un contrato puntual. A diferencia de editar/eliminar,
   * el modal de contratos queda ABIERTO después de subir, así que en vez de recargar todo el equipo se
   * actualiza `selectedMemberForDetail` in-place (misma referencia que usa EmployeeContractsModal).
   */
  const handleUploadAltaDocumento = async (user: User, contractIndex: number, file: File) => {
    if (!projectId) return;
    try {
      const { altaDocumentoUrl, altaDocumentoNombre } = await projectsAPI.uploadAltaDocumento(projectId, user._id, contractIndex, file);
      setSelectedMemberForDetail((prev) => {
        if (!prev || prev._id !== user._id || !prev.metadata?.projects) return prev;
        return {
          ...prev,
          metadata: {
            ...prev.metadata,
            projects: prev.metadata.projects.map((p) => {
              const pId = typeof p.projectId === 'object' ? (p.projectId as any)?._id : p.projectId;
              if (String(pId) !== String(projectId)) return p;
              const contracts = [...(p.contracts || [])];
              if (!contracts[contractIndex]) return p;
              contracts[contractIndex] = { ...contracts[contractIndex], altaDocumentoUrl, altaDocumentoNombre };
              return { ...p, contracts };
            }),
          },
        };
      });
      sweetAlert.success('Documento subido', 'El documento se guardó correctamente.');
    } catch (error: any) {
      sweetAlert.error('Error', error.response?.data?.error || 'No se pudo subir el documento.');
    }
  };

  /* --------------------------------View ---------------------------------- */

  if (!project && !loading) {
    return <EmptyState icon={faBriefcase} title="Proyecto no encontrado" description="El proyecto no existe o no tienes acceso." action={{ label: 'volver', onClick: () => navigate(-1) }} />;
  }

  // Último contrato del empleado en ESTE proyecto (mismo criterio que la columna Contrato).
  const getActiveContract = (user: User): any => contratoQueRige(user, projectId);

  // Áreas/turnos de un miembro en el proyecto: misma fuente que usa el wizard al abrirse (teamConfig y,
  // si ahí no está, el último contrato del miembro).
  const getMemberAssignments = (memberId: string): { areaId: string; shiftIds: string[]; sedeId: number | null | undefined }[] => {
    const config = teamConfig.find((c) => String(c.userId) === String(memberId));
    const member = teamMembers.find((m) => String(m._id) === String(memberId));
    const lastContract = member ? getActiveContract(member) : null;
    // Misma regla que el server (`asignacionesDelMiembro`): la fila del equipo, aunque esté vacía; el contrato si no hay fila.
    const assignments: any[] = config ? config.areaShiftAssignments || [] : lastContract?.areaShiftAssignments || [];
    return (assignments || []).map((a: any) => {
      const areaId = String(a.areaId?._id || a.areaId || '');
      return {
        areaId,
        shiftIds: (a.shiftIds || []).map((s: any) => String(s?._id || s)),
        // La fila área + sede donde está, explícita (undefined = falta elegir sede: no se hereda).
        sedeId: sedeEnArea(project?.areasConfig as any, areaId, a.sedeId, sedePrincipalDe(project?.metadata)),
      };
    });
  };

  /**
   * Al elegir a quién reemplaza, el miembro hereda por defecto el área/turno de esa persona. Se descarta
   * lo que ya no aplique: áreas que el proyecto no tiene, turnos que el área ya no ofrece y áreas de
   * sistema (coordinador) si el miembro no tiene ese rol.
   */
  const applyReplacedMemberAssignments = (empleadoExternoId: string) => {
    const replaced = teamMembers.find((m) => String((m.metadata as any)?.id) === String(empleadoExternoId));
    if (!replaced) {
      setHerenciaReemplazo(null);
      return;
    }
    const replacedName = `${replaced.firstName || ''} ${replaced.lastName || ''}`.trim() || replaced.email;
    const isCoordinadorRole = coordinaAreas(selectedUserForWizard?.roles);

    const assignments = getMemberAssignments(replaced._id)
      .map((a) => {
        const areaConfig = (project?.areasConfig || []).find((c: any) => String(typeof c.areaId === 'object' ? c.areaId?._id : c.areaId) === a.areaId && sedeDe(c.sedeId) === a.sedeId);
        if (!areaConfig) return null;
        const areaObj = allAreas.find((ar) => String(ar._id) === a.areaId);
        if (areaObj?.isSystem && !isCoordinadorRole) return null;
        const allowedShiftIds = ((areaConfig as any).shiftIds || []).map((s: any) => String(typeof s === 'object' ? s._id : s));
        // Heredar es una asignación NUEVA: sólo turnos que valen en la sede de la fila (03/12/2026, turnos por sede).
        const sedeDeTurnos = sedeDeLaFila(areaConfig as any, sedePrincipalProyecto);
        const shiftIds = a.shiftIds.filter((s) => allowedShiftIds.includes(s) && turnoValeEnSede(allShifts.find((sh) => String(sh._id) === s), sedeDeTurnos));
        return shiftIds.length > 0 ? { areaId: a.areaId, shiftIds, sedeId: a.sedeId } : null;
      })
      .filter(Boolean) as { areaId: string; shiftIds: string[]; sedeId: number | null }[];

    if (assignments.length === 0) {
      // Sin nada heredable se deja lo que ya eligió el usuario, pero se avisa para que lo cargue a mano.
      const origen = getMemberAssignments(replaced._id);
      setHerenciaReemplazo({
        ok: false,
        replacedName,
        detalle: origen.length === 0 ? 'Esa persona no tiene área ni turno cargados en el proyecto. Elegí el área y el turno abajo.' : 'Su área o sus turnos ya no están disponibles en la configuración del proyecto. Elegí el área y el turno abajo.',
      });
      return;
    }

    /*
      SE HEREDA UN ÁREA Y UN TURNO, no todo lo que tenga la persona reemplazada.

      Es la misma regla que la elección a mano: dejar dos heredadas pondría al wizard en un estado que
      nadie puede volver a armar desde la pantalla, y bastaría tocar cualquier turno para perder una
      sin haber querido. Si la reemplazada tiene más de uno se avisa cuál se tomó, en `detalle`.
    */
    const sedeHeredada = assignments[0].sedeId;
    const heredadas = [{ areaId: assignments[0].areaId, shiftIds: assignments[0].shiftIds.slice(0, 1), ...(sedeHeredada ? { sedeId: sedeHeredada } : {}) }];
    const sedeContratoHeredada = sedeParaGuardar(project?.areasConfig as any, assignments[0].areaId, sedeHeredada, sedePrincipalProyecto);

    const detalle = heredadas
      .map((a) => {
        const areaName = allAreas.find((ar) => String(ar._id) === a.areaId)?.name || a.areaId;
        const turnos = a.shiftIds.map((s) => allShifts.find((sh) => String(sh._id) === s)?.name || s).join(', ');
        return `${areaName}${sedeHeredada ? ` · ${nombreDeSedeId(sedeHeredada)}` : ''} (${turnos})`;
      })
      .join(' + ');

    // Un área con sede fija también la sede del contrato (la sede de la persona sale de ahí).
    setWizardData((prev) => ({ ...prev, areaShiftAssignments: heredadas, ...(sedeContratoHeredada ? { sede_id: String(sedeContratoHeredada) } : {}) }));
    setAreaExpandida(undefined); // que se abra el área heredada, y no la que estuviera abierta
    setHerenciaReemplazo({ ok: true, replacedName, detalle });
  };

  // Render function for Table Row
  /**
   * CUÁNTAS HORAS SALEN DE UN HORARIO. Se calcula, no se guarda.
   *
   * Guardarlo sería un tercer dato que puede contradecir a los otros dos: alguien corrige la hora de
   * salida y el total queda diciendo otra cosa. Derivado, no se puede desincronizar.
   *
   * EL TURNO QUE CRUZA MEDIANOCHE es el caso que hay que contemplar: «18:00 - 00:00» son seis horas,
   * no menos veinticuatro. Cuando la salida no es posterior a la entrada, se le suma un día.
   */
  const horasPorDia = (inicio?: string, fin?: string): number | null => {
    const minutos = (h?: string) => {
      const m = /^(\d{1,2}):(\d{2})$/.exec(String(h || '').trim());
      return m ? Number(m[1]) * 60 + Number(m[2]) : null;
    };
    const desde = minutos(inicio);
    const hasta = minutos(fin);
    if (desde == null || hasta == null) return null;
    const total = (hasta > desde ? hasta - desde : hasta + 24 * 60 - desde) / 60;
    // Un decimal: los horarios parten en medias horas, y «7,5» se lee mejor que «7,50».
    return Math.round(total * 10) / 10;
  };

  /**
   * A QUIÉN SE PUEDE REEMPLAZAR: el equipo del proyecto, menos la persona que se está contratando.
   *
   * Se arma acá y no adentro de la ventana porque el rol de cada uno sale de `metadata.projects` de
   * ESTE proyecto —el mismo cruce que hace la tabla del equipo (`renderUserRow`)—, y el id que el
   * contrato guarda es el de FRAME (`metadata.id`), no el `_id` de la plataforma.
   */
  const candidatosAReemplazar = useMemo<MiembroElegible[]>(
    () =>
      teamMembers
        .filter((m) => String(m._id) !== String(selectedUserForWizard?._id))
        .map((m) => {
          const proyectoMeta = (m.metadata?.projects || []).find((p: any) => String(typeof p.projectId === 'object' ? (p.projectId as any)?._id : p.projectId) === String(projectId));
          return {
            user: m,
            idFrame: String((m.metadata as any)?.id || ''),
            nombre: `${m.firstName || ''} ${m.lastName || ''}`.trim() || m.email || 'Sin nombre',
            email: m.email || '',
            rolFrame: (proyectoMeta as any)?.nombre_rol_frame || m.externalInfo?.rolFrames?.[0] || '-',
          };
        })
        .sort((a, b) => a.nombre.localeCompare(b.nombre)),
    [teamMembers, selectedUserForWizard, projectId],
  );

  const reemplazadoElegido = candidatosAReemplazar.find((c) => c.idFrame && c.idFrame === String(wizardData.empleado_id_reemplezado));

  const renderUserRow = (user: User) => {
    const userConfig = teamConfig.find((c) => c.userId === user._id);
    const projectMeta = vinculoConElProyecto(user, projectId);
    const rolFrame = projectMeta?.nombre_rol_frame || (user.externalInfo?.rolFrames?.length ? user.externalInfo.rolFrames[0] : '-');
    const activeContract = contratoQueRige(user, projectId);

    // `group` para que la celda fija pueda repintar su propio fondo en el hover: al ser opaca no la
    // alcanza el `hover:` de la fila, que queda por detrás.
    // El borde de abajo va en las celdas y no en el `<tr>`: la tabla usa `border-separate`, que
    // ignora los bordes de fila (ver el comentario del `<table>`).
    return (
      <tr key={user._id} onClick={() => handleOpenMemberDetail(user)} className="group [&>td]:border-b [&>td]:border-gray-100 dark:[&>td]:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors cursor-pointer">
        <td className="sticky left-0 z-[5] px-4 py-3 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-gray-800">
          {/* Sin avatar: era el mismo ícono genérico en las 65 filas, así que no distinguía a nadie
              y solo corría el nombre —lo único que sí identifica— hacia la derecha. */}
          <div className="flex items-center gap-3">
            <div className="min-w-0">
              {/*
                El tilde de «nombre validado en ARCA», como en Solicitudes y Contratos. El estado lo resuelve el
                server (`nombreArca`): en la tabla del equipo el CUIL no viaja.
              */}
              <p className="flex items-center gap-1.5 font-medium text-gray-900 dark:text-white text-sm min-w-0">
                <span className="truncate">{user.firstName || user.lastName ? `${user.firstName || ''} ${user.lastName || ''}` : user.email}</span>
                <NombreArca estado={(user as any).nombreArca ?? estadoNombreArca({ cuit: user.metadata?.cuit, sinCuit: user.metadata?.sinCuit, validadoAt: user.metadata?.nombreValidadoArcaAt })} fecha={user.metadata?.nombreValidadoArcaAt} rotuloEnTooltip />
              </p>
              <div className="flex flex-col gap-1.5 mt-0.5 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <p className="text-xs text-gray-500 truncate">{user.email}</p>
                  {getUserVacationStatus(user._id) && (
                    <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
                      <FontAwesomeIcon icon={faUmbrellaBeach} className="mr-1" />
                      VC
                    </span>
                  )}
                </div>
                {(() => {
                  const projectRespId = project?.metadata?.responsableId;
                  const userMetaId = user.metadata?.id;
                  const isReallyResponsable = projectRespId && userMetaId && Number(projectRespId) === Number(userMetaId);

                  if (isReallyResponsable) {
                    return <span className="w-fit text-[10px] px-2 py-0.5 rounded font-medium border whitespace-nowrap border-green-500/30 text-green-700 bg-green-50 dark:bg-green-900/20 dark:text-green-400">Coordinador del Proyecto</span>;
                  }
                  return null;
                })()}
              </div>
            </div>
          </div>
        </td>
        {/* Vigencia y fechas del ÚLTIMO contrato, pegadas al nombre: es lo primero que se mira de
            cada persona. Ver el encabezado «Último Contrato». */}
        <td className="px-4 py-3 text-xs text-gray-600 dark:text-gray-400 whitespace-nowrap">
          {activeContract ? (
            <div className="flex flex-col gap-1">
              {(() => {
                const vigente = esContratoVigente(activeContract);
                // Qué decir sobre la renovación lo calcula el server (`estadoDeRenovacion`): «Renovar»
                // sólo en contratos viejos vencidos; «En proceso» / «Renovado» para los que vinieron
                // por Solicitudes o «Agregar miembro». Misma regla que en Contratos.
                const renovacion = (activeContract as any)?.renovacion ?? null;
                const indice = renovacion === 'renovar' ? indiceDelContratoQueRige(user, projectId) : null;
                return (
                  <div className="flex items-center gap-1.5">
                    {renovacion === 'en_proceso' && (
                      <span title="La renovación ya está en marcha y recorre el circuito de contratación." className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] uppercase font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 whitespace-nowrap">
                        En proceso
                      </span>
                    )}
                    {renovacion === 'renovado' && (
                      <span title="La renovación terminó el circuito y todavía no venció. Cuando venza, se edita; no se renueva." className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] uppercase font-bold bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 whitespace-nowrap">
                        Renovado
                      </span>
                    )}
                    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] uppercase font-bold w-fit ${vigente ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'}`}>{vigente ? 'VIGENTE' : 'NO VIGENTE'}</span>
                    {/* Mismo botón que en Contratos: contrato NUEVO con éste precargado y las fechas vacías (ver `renovando`). */}
                    {indice !== null && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleOpenWizard(user._id, undefined, indice, undefined, { renovar: true });
                        }}
                        title="Crear un contrato nuevo con los mismos datos de éste, para cargarle las fechas"
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] uppercase font-bold bg-green-600 text-white hover:bg-green-700 transition-colors whitespace-nowrap"
                      >
                        <FontAwesomeIcon icon={faRotateRight} className="h-2.5 w-2.5" />
                        Renovar
                      </button>
                    )}
                  </div>
                );
              })()}
              <div className="flex flex-col gap-0.5">
                <span>
                  <span className="text-gray-400">Alta:</span> {formatContractDate(activeContract.fecha_alta_contrato)}
                </span>
                <span>
                  <span className="text-gray-400">Baja:</span> {activeContract.fecha_baja_contrato ? formatContractDate(activeContract.fecha_baja_contrato) : '—'}
                </span>
              </div>
              <BadgeContratoDe contrato={activeContract as any} proyectoActual={project?.name} />
            </div>
          ) : (user as any).contratoEnOtroProyecto ? (
            <ContratoDeOtroProyecto contrato={(user as any).contratoEnOtroProyecto} />
          ) : (
            '—'
          )}
        </td>
        {/* Cantidad de contratos de la persona EN ESTE PROYECTO (la columna Contrato muestra el último). */}
        <td className="px-4 py-3 text-center">
          <span className="text-sm font-bold px-2.5 py-1 rounded bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400" title="Contratos de esta persona en el proyecto">
            {cantidadDeContratos(user, projectId)}
          </span>
        </td>
        <td className="px-4 py-3">
          <div className="flex flex-wrap gap-1">
            {(() => {
              const filteredRoles = user.roles.filter((r) => !r.name.toLowerCase().includes('responsable'));

              return (
                <>
                  {filteredRoles.slice(0, 3).map((r) => {
                    const lower = r.name.toLowerCase();
                    const isCoordinador = lower.includes('coordinador');

                    let badgeClasses = 'border-blue-500/30 text-blue-700 bg-blue-50 dark:bg-blue-900/20 dark:text-blue-400';
                    if (isCoordinador) {
                      badgeClasses = 'border-amber-500/30 text-amber-700 bg-amber-50 dark:bg-amber-900/20 dark:text-amber-400';
                    }

                    return (
                      <span key={r._id} className={`text-[10px] px-2 py-0.5 rounded font-medium border whitespace-nowrap ${badgeClasses}`}>
                        {r.name}
                      </span>
                    );
                  })}
                  {filteredRoles.length > 3 && <span className="text-[10px] text-gray-400 font-medium whitespace-nowrap">+{filteredRoles.length - 3}</span>}
                </>
              );
            })()}
          </div>
        </td>
        <td className="px-4 py-3 text-xs text-gray-600 dark:text-gray-400">{rolFrame}</td>
        <td className="px-4 py-3">
          <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] uppercase font-bold ${user.metadata?.activo ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'}`}>{user.metadata?.activo ? 'ACTIVO' : 'INACTIVO'}</span>
        </td>
        <td
          className="px-4 py-3 cursor-pointer"
          title="Editar miembro"
          onClick={(e) => {
            e.stopPropagation();
            handleOpenScheduleModal(user);
          }}
        >
          {(() => {
            const isCoord = checkIsCoordinator(user);

            // Build area data list
            let areaData: { id: string; name: string; sede?: string; sedeNum?: number | null; faltaSede?: boolean }[] = [];
            // La sede en que cae en esa área (sólo si el proyecto tiene esa área por sede): se muestra «Edición · Libertador».
            const filaDe = (asa: any, aId: any) => sedeEnArea(project?.areasConfig as any, aId, asa?.sedeId, sedePrincipalDe(project?.metadata));
            // La fila sin sede es la de la sede PRINCIPAL del proyecto: se nombra también («Técnica · La corte»),
            // así la columna siempre dice dónde está (12/11/2026). `undefined` = falta elegir: no se inventa.
            const sedeDeLaFila = (asa: any, aId: any) => {
              const fila = filaDe(asa, aId);
              return fila === undefined ? '' : nombreDeSedeId(fila ?? sedeDe(asa?.sedeId) ?? sedePrincipalDe(project?.metadata) ?? null);
            };

            // 1. Priority: Detailed project team configuration (areaShiftAssignments)
            const config = teamConfig.find((c) => String(c.userId) === String(user._id));
            if (config?.areaShiftAssignments && config.areaShiftAssignments.length > 0) {
              areaData = config.areaShiftAssignments
                .map((asa: any) => {
                  const aId = typeof asa.areaId === 'object' ? asa.areaId?._id : asa.areaId;
                  const aName = typeof asa.areaId === 'object' ? asa.areaId?.name : allAreas.find((a) => String(a._id) === String(aId) || String(a.data?.id) === String(aId))?.name;
                  return aName ? { id: String(aId), name: aName, sede: sedeDeLaFila(asa, aId), sedeNum: filaDe(asa, aId) ?? sedeDe(asa?.sedeId) ?? null, faltaSede: filaDe(asa, aId) === undefined } : null;
                })
                .filter(Boolean) as { id: string; name: string; sede?: string; sedeNum?: number | null; faltaSede?: boolean }[];
            }

            // 1b. Alternative: Check last contract in projects metadata (backup source)
            // Sólo si no tiene fila en el equipo: una fila vacía es «sin área» (el contrato que rige cambia con el calendario).
            if (areaData.length === 0 && !config && activeContract?.areaShiftAssignments && activeContract.areaShiftAssignments.length > 0) {
              areaData = activeContract.areaShiftAssignments
                .map((asa: any) => {
                  const aId = typeof asa.areaId === 'object' ? asa.areaId?._id : asa.areaId;
                  const aName = typeof asa.areaId === 'object' ? asa.areaId?.name : allAreas.find((a) => String(a._id) === String(aId))?.name;
                  return aName ? { id: String(aId), name: aName, sede: sedeDeLaFila(asa, aId), sedeNum: filaDe(asa, aId) ?? sedeDe(asa?.sedeId) ?? null, faltaSede: filaDe(asa, aId) === undefined } : null;
                })
                .filter(Boolean) as { id: string; name: string; sede?: string; sedeNum?: number | null; faltaSede?: boolean }[];
            }
            // 2. Secondary: If coordinator and no detailed config, check coordinatorAssignments
            if (areaData.length === 0 && isCoord && project?.coordinatorAssignments) {
              const myAssignments = project.coordinatorAssignments.filter((asm) => {
                const uid = typeof asm.userId === 'object' ? asm.userId?._id : asm.userId;
                return String(uid) === String(user._id);
              });
              const areaIds = Array.from(new Set(myAssignments.map((asm) => (typeof asm.areaId === 'object' ? asm.areaId?._id : asm.areaId))));
              areaData = areaIds
                .map((id) => {
                  const a = allAreas.find((area) => String(area._id) === String(id));
                  return a ? { id: String(a._id), name: a.name } : null;
                })
                .filter(Boolean) as { id: string; name: string }[];
            }

            // 3. Fallback: Global user area (legacy/basic). Sólo sin fila en el equipo (una fila vacía es «sin área»).
            if (areaData.length === 0 && !config) {
              const userAreaId = typeof user.areaId === 'object' ? user.areaId?._id : user.areaId;
              const userAreaName = typeof user.areaId === 'object' ? user.areaId?.name : allAreas.find((a) => String(a._id) === String(userAreaId))?.name;
              if (userAreaId && userAreaName) {
                areaData = [{ id: String(userAreaId), name: userAreaName }];
              }
            }

            if (areaData.length === 0) return <span className="text-xs text-gray-400">—</span>;

            return (
              <div className="flex flex-wrap items-center gap-1.5">
                {areaData.map((ad, i) => {
                  // Con el horario de este proyecto en la sede de la fila (04/12/2026).
                  const shifts = getStandardShifts(user, userConfig, activeContract, ad.id, ad.name).map((s: any) => (s && typeof s === 'object' ? conHorarioDelProyecto(s, project as any, ad.sedeNum ?? null) : s));
                  return (
                    <div key={i} className="flex flex-col gap-1">
                      <div className="group relative flex items-center gap-1.5 bg-blue-50 dark:bg-blue-900/20 pl-2 pr-1 py-1 rounded-lg border border-blue-100 dark:border-blue-800 hover:border-blue-300 dark:hover:border-blue-600 transition-all w-fit">
                        <span className="text-blue-700 dark:text-blue-400 text-[10px] font-black uppercase tracking-widest whitespace-nowrap">
                          {ad.name}
                          {ad.sede && <span className="normal-case tracking-normal text-orange-500"> · {ad.sede}</span>}
                          {/* El área tiene varias sedes y esta persona no tiene una elegida: se ubica desde Jerarquía. */}
                          {ad.faltaSede && <span className="normal-case tracking-normal text-red-500"> · falta sede</span>}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setViewingShiftsData({ user, areaId: ad.id, areaName: ad.name, assignmentType: 'standard', sedeId: ad.sedeNum ?? null } as any);
                          }}
                          className="flex items-center justify-center w-4 h-4 rounded-md text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-200 transition-colors text-xs font-black"
                          title="Ver turnos"
                        >
                          +
                        </button>
                      </div>
                      {shifts.length > 0 && (
                        <div className="flex flex-col gap-1 mt-0.5 pl-0.5">
                          {shifts.map((s, idx) => (
                            <span key={idx} className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-semibold bg-blue-50/50 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400 border border-blue-100/50 dark:border-blue-900/40 whitespace-nowrap w-fit" title={textoHorarioTurno(s, ' - ')}>
                              {s.name} ({textoHorarioTurno(s, ' - ')})
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </td>
        <td className="px-4 py-3">
          {(() => {
            const myCoordinatedAssignments =
              project?.coordinatorAssignments?.filter((asm) => {
                const uid = typeof asm.userId === 'object' ? (asm.userId as any)?._id : asm.userId;
                return String(uid) === String(user._id);
              }) || [];

            if (myCoordinatedAssignments.length === 0) return <span className="text-xs text-gray-400">—</span>;

            // Una entrada por fila área + sede: quien supervisa Edición en dos sedes ve dos chips, cada uno con su número.
            const coordAreaDataMap = new Map<string, { id: string; name: string; sedeId: number | null }>();
            myCoordinatedAssignments.forEach((asm) => {
              const aid = typeof asm.areaId === 'object' ? (asm.areaId as any)?._id : asm.areaId;
              const aName = typeof asm.areaId === 'object' ? (asm.areaId as any)?.name : allAreas.find((a) => String(a._id) === String(aid))?.name;
              if (aid && aName) {
                const sedeId = sedeDe(asm.sedeId);
                coordAreaDataMap.set(claveFilaArea({ areaId: String(aid), sedeId }), { id: String(aid), name: sedeId ? `${aName} · ${nombreDeSedeId(sedeId)}` : aName, sedeId });
              }
            });

            const coordAreaData = Array.from(coordAreaDataMap.values());

            return (
              <div className="flex flex-wrap items-center gap-1.5">
                {coordAreaData.map((ad, i) => {
                  const shifts = getCoordinatedShifts(user, ad.id, ad.sedeId).map((s: any) => (s && typeof s === 'object' ? conHorarioDelProyecto(s, project as any, ad.sedeId ?? null) : s));
                  // Total del área: personas distintas entre todos sus horarios (sin repetir a
                  // quien esté asignado a más de uno).
                  const totalArea = getAreaPeopleCount(
                    ad.id,
                    shifts.map((s) => String(s._id)),
                    ad.sedeId,
                  );
                  return (
                    <div key={i} className="flex flex-col gap-1">
                      <div className="group relative flex items-center gap-1.5 bg-amber-50 dark:bg-amber-900/20 pl-2 pr-1 py-1 rounded-lg border border-amber-100 dark:border-amber-800 hover:border-amber-300 dark:hover:border-amber-600 transition-all w-fit">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenAreaShiftDetail(ad.id, ad.name, null, shifts, ad.sedeId);
                          }}
                          className="text-amber-700 dark:text-amber-400 text-[10px] font-black uppercase tracking-widest whitespace-nowrap hover:text-amber-900 dark:hover:text-amber-200 transition-colors cursor-pointer"
                          title={`Ver las personas de ${ad.name} en los horarios que supervisa: ${totalArea} activa${totalArea === 1 ? '' : 's'} con contrato vigente (cada persona una sola vez)`}
                        >
                          {ad.name} ({totalArea})
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setViewingShiftsData({ user, areaId: ad.id, areaName: ad.name, assignmentType: 'coordinated', sedeId: ad.sedeId ?? null } as any);
                          }}
                          className="flex items-center justify-center w-4 h-4 rounded-md text-amber-600 dark:text-amber-400 hover:text-amber-800 dark:hover:text-amber-200 transition-colors text-xs font-black"
                          title="Ver turnos supervisados"
                        >
                          +
                        </button>
                      </div>
                      {shifts.length > 0 && (
                        <div className="flex flex-col gap-1 mt-0.5 pl-0.5">
                          {shifts.map((s, idx) => {
                            const coordinados = getAreaShiftPeopleCount(ad.id, String(s._id), ad.sedeId);
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenAreaShiftDetail(ad.id, ad.name, s, undefined, ad.sedeId);
                                }}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-amber-50/50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400 border border-amber-100/50 dark:border-amber-900/40 hover:bg-amber-100 dark:hover:bg-amber-900/40 hover:border-amber-300 dark:hover:border-amber-700 transition-colors whitespace-nowrap w-fit cursor-pointer"
                                title={`Ver las ${coordinados} persona${coordinados === 1 ? '' : 's'} activa${coordinados === 1 ? '' : 's'} con contrato vigente en ${ad.name} / ${s.name}`}
                              >
                                {s.name} ({textoHorarioTurno(s, ' - ')})<span className="font-black text-amber-800 dark:text-amber-300">({coordinados})</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </td>
        {/*
          Coordinadores supervisados: sólo en la fila del supervisor del proyecto. Cada coordinador con
          las áreas que tiene a cargo, sin turnos: el detalle por turno está en Área/Turno Coordinada
          de la fila de cada coordinador. Los nombres salen de `allUsers` (el equipo completo), no de
          la página cargada, para que no falte ninguno.
        */}
        <td className="px-4 py-3">
          {(() => {
            const respId = project?.metadata?.responsableId;
            const userMetaId = (user.metadata as any)?.id;
            const esSupervisor = respId != null && userMetaId != null && Number(respId) === Number(userMetaId);
            if (!esSupervisor) return <span className="text-xs text-gray-400">—</span>;

            const areasPorCoordinador = new Map<string, Map<string, string>>();
            for (const asm of project?.coordinatorAssignments || []) {
              const uid = typeof asm.userId === 'object' ? asm.userId?._id : asm.userId;
              const aid = typeof asm.areaId === 'object' ? asm.areaId?._id : asm.areaId;
              if (!uid || !aid) continue;
              const nombreArea = (typeof asm.areaId === 'object' ? asm.areaId?.name : '') || allAreas.find((a) => String(a._id) === String(aid))?.name || 'Área';
              if (!areasPorCoordinador.has(String(uid))) areasPorCoordinador.set(String(uid), new Map());
              const sedeAsm = sedeDe(asm.sedeId);
              areasPorCoordinador.get(String(uid))!.set(claveFilaArea({ areaId: String(aid), sedeId: sedeAsm }), sedeAsm ? `${nombreArea} · ${nombreDeSedeId(sedeAsm)}` : nombreArea);
            }
            if (areasPorCoordinador.size === 0) return <span className="text-xs italic text-gray-400">Sin supervisores</span>;

            return (
              <div className="flex flex-col gap-2">
                {[...areasPorCoordinador].map(([uid, areas]) => {
                  const coord = allUsers.find((x) => String(x._id) === uid);
                  return (
                    <div key={uid} className="flex flex-col gap-1">
                      <span className="text-xs font-semibold text-gray-800 dark:text-gray-200 whitespace-nowrap">{coord ? `${coord.firstName || ''} ${coord.lastName || ''}`.trim() || coord.email : 'Supervisor'}</span>
                      <div className="flex flex-wrap gap-1">
                        {[...areas].map(([aid, nombre]) => (
                          <span key={aid} className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-widest whitespace-nowrap bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-400 dark:border-emerald-800">
                            {nombre}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </td>
        <td className="px-4 py-3">
          {!activeContract && (user as any).contratoEnOtroProyecto ? (
            <ContratoDeOtroProyecto contrato={(user as any).contratoEnOtroProyecto} conNombre />
          ) : (
            <span className="flex flex-col gap-1 items-start text-xs text-gray-700 dark:text-gray-300" title="Ver contratos para descargar">
              <span className="flex items-center gap-1.5">
                <FontAwesomeIcon icon={faFileContract} className="h-3 w-3 text-blue-500 dark:text-blue-400 shrink-0" />
                {activeContract?.nombre_contrato || '-'}
              </span>
              <BadgeContratoDe contrato={activeContract as any} proyectoActual={project?.name} />
            </span>
          )}
        </td>
        {/* Estado del contrato (Pedido servicios, Disponible, ...) — distinto del estado del usuario. */}
        <td className="px-4 py-3">{activeContract?.nombre_estado_empleado ? <EstadoBadge name={activeContract.nombre_estado_empleado} className="text-[10px] whitespace-nowrap" /> : (user as any).contratoEnOtroProyecto?.nombre_estado_empleado ? <span className="flex flex-col gap-0.5 items-start" title="Estado de su contrato en otro proyecto"><EstadoBadge name={(user as any).contratoEnOtroProyecto.nombre_estado_empleado} className="text-[10px] whitespace-nowrap opacity-80" /><span className="text-[9px] uppercase font-bold text-amber-600 dark:text-amber-400">de otro proyecto</span></span> : <span className="text-xs text-gray-400">—</span>}</td>
        {/* Estado impositivo (Alta ARCA / Alta Servicios): según el Tipo de Contrato, no el estado actual. */}
        <td className="px-4 py-3">
          {(() => {
            const estadoImpositivo = activeContract ? estadoImpositivoDelContrato(activeContract, contratoFrames, allEstados) : null;
            if (!estadoImpositivo) return <span className="text-xs text-gray-400">—</span>;
            return estadoImpositivo.data?.etiquetaSecundaria?.trim() ? <EstadoSecundarioBadge estado={estadoImpositivo} className="text-[10px] whitespace-nowrap" /> : <EstadoBadge name={estadoImpositivo.name} className="text-[10px] whitespace-nowrap" />;
          })()}
        </td>
        {/* Reemplazo: a quién reemplaza esta persona en su contrato vigente. */}
        <td className="px-4 py-3">
          {activeContract?.reemplazo ? (
            <div className="flex items-center gap-1.5 text-[10px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 px-1.5 py-0.5 rounded border border-amber-200/50 dark:border-amber-800/50 w-fit">
              <FontAwesomeIcon icon={faIdCard} className="text-[9px]" />
              <span>
                {(() => {
                  const replaced = allUsers.find((u) => (u.metadata as any)?.id === activeContract.empleado_id_reemplezado);
                  return replaced ? `${replaced.firstName} ${replaced.lastName}` : `ID: ${activeContract.empleado_id_reemplezado}`;
                })()}
              </span>
            </div>
          ) : (
            <span className="text-xs text-gray-400">—</span>
          )}
        </td>
        {/* «Monto / Jorn.» se sacó (06/12/2026, pedido del usuario): confundía con el importe por jornada del contrato. */}
        {/*
          LAS JORNADAS, EN SU PROPIA COLUMNA.

          Ya estaban, pero como renglón chico debajo del monto: ahí se leen como una aclaración de la
          cifra —«$44.282,11 de 1 jornada»— y no como un dato que se pueda recorrer y comparar entre
          filas, que es para lo que se mira. En su columna se pueden barrer con el ojo.

        */}
        <td className="px-4 py-3 text-right whitespace-nowrap">{activeContract?.cantidad_jornadas_laborales ? <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 tabular-nums">{activeContract.cantidad_jornadas_laborales}</span> : <span className="text-xs text-gray-400">—</span>}</td>
        {/*
          CUÁNTOS DÍAS Y CUÁLES.

          La cantidad con la unidad pegada («5 d»), porque el número solo, en una fila que al lado
          tiene jornadas y horas, no dice de qué es. Y debajo los días concretos: «5» no alcanza para
          saber si son de lunes a viernes o rotativos, que es la diferencia que importa al armar un
          turno o al cruzar con las novedades.

          ROTATIVOS NO ES UNA LISTA VACÍA: trabaja esa cantidad de días pero no siempre los mismos.
          Mostrarlo como «—» lo haría indistinguible de un contrato al que le falta cargar los días,
          que es un dato incompleto y no una modalidad.
        */}
        <td className="px-4 py-3 text-right whitespace-nowrap">
          {activeContract?.dias_por_semana ? (
            <div className="flex flex-col items-end gap-1">
              <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 tabular-nums">
                {activeContract.dias_por_semana}
                <span className="ml-0.5 text-xs font-normal text-gray-400">d</span>
              </span>
              {activeContract?.dias_rotativos ? (
                <span className="text-[11px] text-gray-500 dark:text-gray-400 italic">Rotativos</span>
              ) : Array.isArray(activeContract?.dias_semana) && activeContract.dias_semana.length > 0 ? (
                // Sin `flex-wrap`: los días son una unidad y partirlos en dos renglones —«Lu Ma Mi Ju»
                // arriba y «Vi» abajo— hace crecer la fila y que la semana deje de leerse de un
                // vistazo. La columna se ensancha, que es hacia donde la tabla ya scrollea.
                <span className="flex justify-end gap-1 whitespace-nowrap">
                  {DIAS_SEMANA.filter((d) => (activeContract.dias_semana as number[]).includes(d.indice)).map((d) => (
                    <span key={d.indice} title={d.largo} className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200">
                      {d.corto}
                    </span>
                  ))}
                </span>
              ) : (
                // Ámbar y no gris: no es «no aplica», es un dato que falta y que el alta necesita.
                <span className="text-[11px] text-amber-600 dark:text-amber-400">Sin definir</span>
              )}
            </div>
          ) : (
            <span className="text-xs text-gray-400">—</span>
          )}
        </td>
        <td className="px-4 py-3 text-xs text-gray-600 dark:text-gray-400 font-medium whitespace-nowrap">{activeContract?.hora_inicio ? `${activeContract.hora_inicio} - ${activeContract.hora_fin}` : '-'}</td>
        {/* Las horas que sale de ese horario. Se calcula y no se guarda: ver `horasPorDia`. */}
        <td className="px-4 py-3 text-right whitespace-nowrap">
          {(() => {
            const horas = horasPorDia(activeContract?.hora_inicio, activeContract?.hora_fin);
            return horas == null ? (
              <span className="text-xs text-gray-400">—</span>
            ) : (
              <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 tabular-nums">
                {horas.toLocaleString('es-AR')}
                <span className="ml-0.5 text-xs font-normal text-gray-400">h</span>
              </span>
            );
          })()}
        </td>
        {/* «Acciones» fija a la derecha, con su borde: la fija la regla `col-acciones` de index.css (01/11/2026, igual en todas las tablas). */}
        <td className="px-4 py-3 text-right bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-gray-800">
          <div className="flex items-center justify-end gap-1">
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleOpenScheduleModal(user);
              }}
              className="p-1 text-gray-400 hover:text-blue-500 transition-colors"
              title="Editar miembro"
            >
              <FontAwesomeIcon icon={faEdit} className="h-4 w-4" />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleRemoveUser(user._id);
              }}
              className="p-1 text-gray-400 hover:text-red-500 transition-colors ml-1"
              title="Retirar del proyecto"
            >
              <FontAwesomeIcon icon={faTrash} className="h-4 w-4" />
            </button>
          </div>
        </td>
      </tr>
    );
  };

  const renderUserCard = (user: User) => {
    const userConfig = teamConfig.find((c) => String(c.userId) === String(user._id));
    return (
      <UserCard
        key={user._id}
        user={user}
        allProjects={allProjects}
        allClients={allClients}
        vacations={vacations as any}
        projectContext={project!}
        userConfig={userConfig}
        userLookup={userLookup}
        onClick={() => handleOpenMemberDetail(user)}
        actions={[
          {
            icon: faEdit,
            title: 'Editar Horario',
            onClick: () => handleOpenScheduleModal(user),
          },
          {
            icon: faTrash,
            title: 'Retirar del equipo',
            onClick: () => handleRemoveUser(user._id),
            className: 'text-red-500 hover:text-red-700',
          },
        ]}
      />
    );
  };
  /*
    LOS MODALES, APARTE DEL CONTENIDO DE LA PANTALLA.

    Están en variables y no escritos adentro del `PageLayout` por el modo «sólo aprobación» (ver
    `soloAprobacion`): ahí se dibujan los modales SIN la pantalla, para que el wizard de contratación
    se pueda abrir desde Solicitudes sin mudarlo de archivo ni tener una segunda copia.

    Son dos grupos porque así estaban: los del proyecto viven adentro del `project ? (…)` —necesitan
    el proyecto cargado— y los sueltos cuelgan del layout.
  */
  const modalesDelProyecto = (
    <>
      {/* Modals */}

      <Modal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        title="Agregar Miembros al Equipo"
        subtitle={
          <div className="flex items-center gap-2">
            <span>Disponibles para asignar ({filteredCandidates.length})</span>
            <button type="button" onClick={() => setShowCandidatesInfo(true)} className="text-gray-400 hover:text-blue-500 transition-colors" title="¿Qué usuarios se muestran?">
              <FontAwesomeIcon icon={faInfoCircle} className="text-xs" />
            </button>
          </div>
        }
        // 95vw: con la columna Contrato la tabla ya no entra en 6xl y aparecía un scroll horizontal.
        size="95"
      >
        <div className="space-y-4 max-h-[85vh] flex flex-col">
          <div className="flex flex-col gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <FontAwesomeIcon icon={faSearch} className="text-gray-400" />
                </div>
                <input type="text" placeholder="Buscar usuario por nombre o email..." className="input-field pl-10 w-full" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} autoFocus />
              </div>
              <button onClick={() => setShowFilters(true)} className={`relative px-4 py-2 rounded-lg border transition-all flex items-center gap-2 text-sm font-medium ${activeAddFiltersCount > 0 ? 'bg-blue-50 border-blue-200 text-blue-600 dark:bg-blue-900/20 dark:border-blue-800' : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400'}`}>
                <FontAwesomeIcon icon={faFilter} className="text-xs" />
                Filtros
                {activeAddFiltersCount > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] flex items-center justify-center bg-blue-500 text-white text-[10px] font-bold rounded-full border-2 border-white dark:border-gray-800 shadow-sm">{activeAddFiltersCount}</span>}
              </button>
            </div>

            {/* Filter Badges */}
            {activeAddFiltersCount > 0 && (
              <div className="flex flex-wrap items-center gap-2 mt-1 px-1">
                {filterRole && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                    <span className="opacity-60">Rol:</span> {filterRole}
                    <button onClick={() => setFilterRole('')} className="hover:text-blue-900 dark:hover:text-blue-100 transition-colors">
                      <FontAwesomeIcon icon={faXmark} className="text-[10px]" />
                    </button>
                  </span>
                )}
                {filterRoleFrame && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-purple-50 dark:bg-purple-900/20 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                    <span className="opacity-60">Role Frame:</span> {filterRoleFrame}
                    <button onClick={() => setFilterRoleFrame('')} className="hover:text-purple-900 dark:hover:text-purple-100 transition-colors">
                      <FontAwesomeIcon icon={faXmark} className="text-[10px]" />
                    </button>
                  </span>
                )}
                {filterProject && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300 border border-green-200 dark:border-green-800">
                    <span className="opacity-60">Proyecto:</span> {filterProject}
                    <button onClick={() => setFilterProject('')} className="hover:text-green-900 dark:hover:text-green-100 transition-colors">
                      <FontAwesomeIcon icon={faXmark} className="text-[10px]" />
                    </button>
                  </span>
                )}
                {filterTiposContrato.map((t) => (
                  <span key={t} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                    <span className="opacity-60">Contrato:</span> {t}
                    <button onClick={() => setFilterTiposContrato((prev) => prev.filter((x) => x !== t))} className="hover:text-indigo-900 dark:hover:text-indigo-100 transition-colors">
                      <FontAwesomeIcon icon={faXmark} className="text-[10px]" />
                    </button>
                  </span>
                ))}
                <button
                  onClick={() => {
                    setFilterRole('');
                    setFilterRoleFrame('');
                    setFilterProject('');
                    setFilterTiposContrato([]);
                  }}
                  className="text-[10px] text-gray-500 hover:text-red-500 font-bold ml-1 transition-colors uppercase tracking-wider"
                >
                  Limpiar Todo
                </button>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto custom-scrollbar border border-gray-100 dark:border-gray-700 rounded-lg">
            <TablaConEncabezadoFijo todasLasFilas={todosLosCandidatos} tabla="w-full text-left border-collapse min-w-[800px]">
              <thead>
                <tr className="bg-gray-50/50 dark:bg-gray-900/50 border-b border-gray-100 dark:border-gray-700 text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">
                  <th className="px-4 py-3">Nombre</th>
                  <th className="px-4 py-3">Rol</th>
                  <th className="px-4 py-3">Rol/es Empresa</th>
                  <th className="px-4 py-3">Proyecto/s</th>
                  <th className="px-4 py-3">Turnos asociados</th>
                  <th className="px-4 py-3">Contrato</th>
                  <th className="col-acciones px-4 py-3 text-left">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-700 text-xs">
                {searchingCandidates ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-gray-500">
                      <FontAwesomeIcon icon={faSearch} className="animate-pulse mr-2" />
                      Buscando candidatos...
                    </td>
                  </tr>
                ) : filteredCandidates.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-gray-500">
                      {searchTerm ? `No se encontraron usuarios para "${searchTerm}"` : 'No hay usuarios disponibles para asignar'}
                    </td>
                  </tr>
                ) : (
                  candidatosEnTabla.map((user) => {
                    const isCoordinator = checkIsCoordinator(user);
                    const metadataProjects = user.metadata?.projects || [];
                    // Role frames desde contratos/proyectos (unificados por el backend) + los propios del usuario (metadata.roles_frame)
                    const ownRolFrameNames = (((user.metadata as any)?.rolesFrameIds || (user.metadata as any)?.roles_frame || []) as any[]).map((rf: any) => (typeof rf === 'object' ? rf?.name : allRoleFrames.find((i) => i._id === rf)?.name)).filter(Boolean) as string[];
                    const rolFrames = Array.from(new Set([...(user.externalInfo?.rolFrames || []), ...ownRolFrameNames])).filter(Boolean);
                    const activeProjects = Array.from(new Set(metadataProjects.map((p) => p.nombre_proyecto))).filter(Boolean);

                    return (
                      <tr key={user._id} className="hover:bg-gray-50 dark:hover:bg-gray-800/40 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex flex-col">
                            <span className="text-sm font-bold text-gray-900 dark:text-gray-100">{user.firstName || user.lastName ? `${user.firstName || ''} ${user.lastName || ''}` : user.email}</span>
                            <span className="text-[10px] text-gray-500 dark:text-gray-400 truncate max-w-[180px]">{user.email}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1 max-w-[150px]">
                            {(user.roles || []).map((r) => {
                              const lower = r.name.toLowerCase();
                              const isCoord = lower.includes('coordinador');
                              const isResp = lower.includes('responsable');

                              let classes = 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 border-blue-100 dark:border-blue-800';
                              if (isCoord) {
                                classes = 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400 border-amber-200 dark:border-amber-800';
                              } else if (isResp) {
                                classes = 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400 border-green-200 dark:border-green-800';
                              }

                              return (
                                <span key={r._id} className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium whitespace-nowrap border ${classes}`}>
                                  {r.name}
                                </span>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {rolFrames.length > 0 ? (
                            <div className="flex flex-wrap gap-1 max-w-[180px]">
                              {rolFrames.map((rf, idx) => (
                                <span key={idx} className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase whitespace-nowrap bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400 border border-purple-200 dark:border-purple-800">
                                  {rf}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-gray-400">-</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col gap-0.5">
                            {activeProjects.length > 0 ? (
                              activeProjects.map((p, idx) => (
                                <span key={idx} className="text-[10px] text-gray-500 dark:text-gray-400 italic truncate max-w-[150px]">
                                  {p}
                                </span>
                              ))
                            ) : (
                              <span className="text-xs text-gray-400">—</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col gap-1.5">
                            {user.turnos && user.turnos.length > 0 ? (
                              user.turnos.map((t) => (
                                <div key={typeof t === 'string' ? t : t._id} className="flex flex-col gap-0.5">
                                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400 border border-gray-200 dark:border-gray-700 uppercase w-fit">{typeof t === 'object' ? t.name : 'Turno'}</span>
                                  {typeof t === 'object' && t.startTime && t.endTime && (
                                    <span className="text-[9px] text-gray-400 dark:text-gray-500 font-medium ml-0.5 italic">
                                      {t.startTime} - {t.endTime}
                                    </span>
                                  )}
                                </div>
                              ))
                            ) : (
                              <span className="text-xs text-gray-400">—</span>
                            )}
                          </div>
                        </td>
                        {/* Su contrato que rige (vigente o no, en el proyecto que sea): decide cómo se lo puede agregar. */}
                        <td className="px-4 py-3">
                          {user.contratoQueRige ? <ContratoDeOtroProyecto contrato={user.contratoQueRige as any} conNombre /> : <span className="text-xs text-gray-400">Sin contrato</span>}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {user.contratoQueRige ? (
                            <div className="flex flex-col items-end gap-1.5">
                              <button
                                onClick={() => void agregarConContratoVigente(user)}
                                disabled={agregandoConContrato === user._id}
                                title={esContratoVigente(user.contratoQueRige as any) ? "Entra a este proyecto con el mismo contrato que ya tiene vigente; el área y el turno se asignan después" : "Entra a este proyecto con el último contrato que tiene, aunque ya no esté vigente; el área y el turno se asignan después"}
                                className="btn-primary text-[11px] py-1.5 px-3 flex items-center gap-2 ml-auto font-bold disabled:opacity-60 whitespace-nowrap"
                              >
                                <FontAwesomeIcon icon={agregandoConContrato === user._id ? faSpinner : faFileContract} spin={agregandoConContrato === user._id} className="text-[10px]" />
                                {esContratoVigente(user.contratoQueRige as any) ? 'Agregar con contrato vigente' : 'Agregar con su contrato'}
                              </button>
                              <button onClick={() => handleOpenWizard(user._id)} className="btn-secondary text-[11px] py-1.5 px-3 flex items-center gap-2 ml-auto hover:bg-primary-600 hover:text-white hover:border-primary-600 transition-all font-bold whitespace-nowrap">
                                <FontAwesomeIcon icon={faPlus} className="text-[10px]" />
                                Nuevo contrato
                              </button>
                            </div>
                          ) : (
                            <button onClick={() => handleOpenWizard(user._id)} className="btn-secondary text-[11px] py-1.5 px-3 flex items-center gap-2 ml-auto hover:bg-primary-600 hover:text-white hover:border-primary-600 transition-all font-bold">
                              <FontAwesomeIcon icon={faPlus} className="text-[10px]" />
                              Agregar
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </TablaConEncabezadoFijo>
          </div>

          {/* Paginación de candidatos (misma UX que Contratos/Novedades) */}
          {candTotalPages > 1 && (
            <div className="mt-1 flex items-center justify-between bg-white dark:bg-gray-800 p-3 rounded-xl border border-gray-100 dark:border-gray-700 shrink-0">
              <div className="text-sm text-gray-500 dark:text-gray-400">
                <span className="font-semibold text-gray-900 dark:text-gray-100">{filteredCandidates.length}</span> en esta página · <span className="font-semibold text-gray-900 dark:text-gray-100">{candTotal}</span> usuarios · pág. {candPage}/{candTotalPages}
              </div>
              <div className="flex gap-2">
                <button onClick={() => setCandPage((p) => Math.max(1, p - 1))} disabled={candPage === 1 || searchingCandidates} className="p-2 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                  <FontAwesomeIcon icon={faChevronLeft} />
                </button>
                <div className="flex items-center px-4 text-sm font-medium dark:text-gray-100">
                  Página {candPage} de {candTotalPages}
                </div>
                <button onClick={() => setCandPage((p) => Math.min(candTotalPages, p + 1))} disabled={candPage === candTotalPages || searchingCandidates} className="p-2 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                  <FontAwesomeIcon icon={faChevronRight} />
                </button>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Candidates Filter Modal */}
      <Modal
        isOpen={showFilters}
        onClose={() => setShowFilters(false)}
        title="Filtros Avanzados"
        subtitle="Configura los filtros para refinar los candidatos"
        size="sm"
        footer={
          <div className="flex items-center justify-between w-full">
            <button
              onClick={() => {
                setFilterRole('');
                setFilterRoleFrame('');
                setFilterProject('');
                setFilterTiposContrato([]);
                setShowFilters(false);
              }}
              className="btn-secondary"
            >
              Limpiar Todo
            </button>
            <button onClick={() => setShowFilters(false)} className="btn-primary">
              Aplicar
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1">Filtrar por Rol</label>
            <div className="relative">
              <select className="input-field py-2 w-full text-xs pr-8" value={filterRole} onChange={(e) => setFilterRole(e.target.value)}>
                <option value="">Todos los Roles</option>
                {Array.from(new Set(allUsers.flatMap((u) => (u.roles || []).map((r) => r.name))))
                  .sort()
                  .map((roleName) => (
                    <option key={roleName} value={roleName}>
                      {roleName}
                    </option>
                  ))}
              </select>
              <FontAwesomeIcon icon={faChevronDown} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-3 w-3 text-gray-400" />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1">Filtrar por Rol/es Empresa</label>
            <div className="relative">
              <select className="input-field py-2 w-full text-xs pr-8" value={filterRoleFrame} onChange={(e) => setFilterRoleFrame(e.target.value)}>
                <option value="">Todos los Rol Frames</option>
                {allRoleFrames.map((rf) => (
                  <option key={rf._id} value={rf.name}>
                    {rf.name}
                  </option>
                ))}
              </select>
              <FontAwesomeIcon icon={faChevronDown} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-3 w-3 text-gray-400" />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1">Filtrar por Proyecto/s</label>
            <div className="relative">
              <select className="input-field py-2 w-full text-xs pr-8" value={filterProject} onChange={(e) => setFilterProject(e.target.value)}>
                <option value="">Todos los Proyectos</option>
                {Array.from(new Set(allUsers.flatMap((u) => (u.metadata?.projects || []).map((p) => p.nombre_proyecto))))
                  .filter(Boolean)
                  .sort()
                  .map((projectName) => (
                    <option key={projectName} value={projectName}>
                      {projectName}
                    </option>
                  ))}
              </select>
              <FontAwesomeIcon icon={faChevronDown} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-3 w-3 text-gray-400" />
            </div>
          </div>

          <SelectorBadges
            etiqueta="Filtrar por tipo de contrato"
            items={opcionesTipoContrato}
            value={filterTiposContrato}
            onChange={setFilterTiposContrato}
            tituloModal="Tipos de contrato"
            descripcion="Los que muestra la columna «Contrato»; el número es cuántos candidatos hay de cada uno"
            placeholder="Buscar tipo de contrato…"
            textoVacio="Todos los tipos de contrato"
            permitirTodos
            zIndex={120}
          />

          {activeAddFiltersCount > 0 && (
            <div className="p-3 bg-blue-50 dark:bg-blue-900/20 rounded border border-blue-200 dark:border-blue-800">
              <p className="text-[11px] text-blue-700 dark:text-blue-300 font-medium">
                Tienes <strong>{activeAddFiltersCount}</strong> filtro{activeAddFiltersCount > 1 ? 's' : ''} aplicado{activeAddFiltersCount > 1 ? 's' : ''}.
              </p>
            </div>
          )}
        </div>
      </Modal>

      {/* Info Modal for Candidates */}
      <Modal isOpen={showCandidatesInfo} onClose={() => setShowCandidatesInfo(false)} title="Usuarios Disponibles" size="md">
        <div className="space-y-4">
          <div className="flex items-start gap-4 p-4 bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 rounded-xl">
            <FontAwesomeIcon icon={faInfoCircle} className="text-blue-600 dark:text-blue-400 mt-1" />
            <div className="text-sm text-gray-700 dark:text-gray-300">
              <p className="font-bold mb-2">¿Quiénes aparecen en esta lista?</p>
              <p>
                La lista muestra a todos los <strong>usuarios activos</strong> de la plataforma que actualmente <strong>no forman parte del equipo</strong> de este proyecto.
              </p>
            </div>
          </div>
          <ul className="space-y-2 text-sm text-gray-600 dark:text-gray-400 ml-4 list-disc">
            <li>Usuarios con estado "Activo" en sus metadatos.</li>
            <li>Se excluyen usuarios que ya están asignados a este proyecto.</li>
            <li>Puedes buscar por nombre o email para filtrar resultados específicos.</li>
          </ul>
        </div>
      </Modal>

      {/* Viewing Shifts Modal */}
      <Modal
        isOpen={!!viewingShiftsData}
        onClose={() => setViewingShiftsData(null)}
        title={`Turnos ${viewingShiftsData?.assignmentType === 'coordinated' ? 'Supervisados' : 'Asignados'} - ${viewingShiftsData?.areaName}`}
        subtitle={
          viewingShiftsData ? (
            <p className="text-lg font-black text-blue-600 dark:text-blue-400 mt-1 uppercase tracking-tight">
              {viewingShiftsData.user.firstName} {viewingShiftsData.user.lastName}
            </p>
          ) : (
            ''
          )
        }
        size="md"
      >
        <div className="space-y-4">
          {(() => {
            if (!viewingShiftsData) return null;
            const { user, areaId, assignmentType } = viewingShiftsData;
            const userConfig = teamConfig.find((c) => String(c.userId) === String(user._id));
            let shifts: any[] = [];

            // Helper to get coordinated shift IDs for exclusion
            const getCoordinatedShiftIds = () => {
              if (!project?.coordinatorAssignments) return [];
              return project.coordinatorAssignments
                .filter((asm) => {
                  const uid = typeof asm.userId === 'object' ? (asm.userId as any)?._id : asm.userId;
                  const aid = typeof asm.areaId === 'object' ? (asm.areaId as any)?._id : asm.areaId;
                  return String(uid) === String(user._id) && String(aid) === String(areaId);
                })
                .map((asm) => (typeof asm.shiftId === 'object' ? (asm.shiftId as any)?._id : asm.shiftId));
            };

            const coordShiftIds = getCoordinatedShiftIds();

            // 1. If viewing coordinated, check ONLY coordinatorAssignments
            if (assignmentType === 'coordinated') {
              if (project?.coordinatorAssignments) {
                const myCoordAsgn = project.coordinatorAssignments.filter((asm) => {
                  const uid = typeof asm.userId === 'object' ? (asm.userId as any)?._id : asm.userId;
                  const aid = typeof asm.areaId === 'object' ? (asm.areaId as any)?._id : asm.areaId;
                  return String(uid) === String(user._id) && String(aid) === String(areaId);
                });
                myCoordAsgn.forEach((asm) => {
                  const sid = typeof asm.shiftId === 'object' ? (asm.shiftId as any)?._id : asm.shiftId;
                  const shift = allShifts.find((s) => String(s._id) === String(sid));
                  if (shift && !shifts.some((s) => String(s._id) === String(shift._id))) shifts.push(shift);
                });
              }
            } else {
              // 2. If viewing standard, check team configuration assignments (Wizard) and EXCLUDE coordinated ones
              const assignments = userConfig?.areaShiftAssignments || [];
              const areaAssign = assignments.find((a: any) => {
                const aid = typeof a.areaId === 'object' ? a.areaId?._id : a.areaId;
                if (String(aid) === String(areaId)) return true;
                const aData = allAreas.find((area) => String(area._id) === String(aid) || String(area.data?.id) === String(aid));
                const targetName = viewingShiftsData.areaName;
                return aData && targetName && aData.name.toLowerCase() === targetName.toLowerCase();
              });

              if (areaAssign) {
                const sids = areaAssign.shiftIds || [];
                sids.forEach((sid: any) => {
                  const actualSid = typeof sid === 'object' ? sid?._id : sid;

                  // EXCLUDE if it's in coordinated
                  if (coordShiftIds.includes(actualSid)) return;

                  const shift = allShifts.find((s) => String(s._id) === String(actualSid));
                  if (shift && !shifts.some((s) => String(s._id) === String(shift._id))) {
                    shifts.push(shift);
                  }
                });
              }

              // 3. Check user's contract history (metadata) fallback
              if (shifts.length === 0 && !userConfig) {
                const activeContract = contratoQueRige(user, project?._id);

                if (activeContract?.areaShiftAssignments && activeContract.areaShiftAssignments.length > 0) {
                  const fallbackAssign = activeContract.areaShiftAssignments.find((a: any) => {
                    const aid = typeof a.areaId === 'object' ? a.areaId?._id : a.areaId;
                    if (String(aid) === String(areaId)) return true;
                    const aData = allAreas.find((area) => String(area._id) === String(aid) || String(area.data?.id) === String(aid));
                    const targetName = viewingShiftsData.areaName;
                    return aData && targetName && aData.name.toLowerCase() === targetName.toLowerCase();
                  });

                  if (fallbackAssign) {
                    const sids = fallbackAssign.shiftIds || [];
                    sids.forEach((sid: any) => {
                      const actualSid = typeof sid === 'object' ? sid?._id : sid;

                      // EXCLUDE if it's in coordinated
                      if (coordShiftIds.includes(actualSid)) return;

                      const shift = allShifts.find((s) => String(s._id) === String(actualSid));
                      if (shift && !shifts.some((s) => String(s._id) === String(shift._id))) {
                        shifts.push(shift);
                      }
                    });
                  }
                }
              }
            }

            // 4. Legacy members fallback
            if (shifts.length === 0) {
              // Fallback for legacy members (only if nothing found yet)
              const shiftIdFromUser = user.turnos && user.turnos.length > 0 ? (typeof user.turnos[0] === 'object' ? user.turnos[0]._id : user.turnos[0]) : undefined;
              const finalShiftId = userConfig?.shiftId || shiftIdFromUser;
              const shift = allShifts.find((sh) => String(sh._id) === String(finalShiftId));
              if (shift) shifts = [shift];
            }

            if (shifts.length === 0) return <p className="text-center text-gray-500 py-12">No hay turnos asignados para esta área.</p>;

            // En los que coordina, cada turno abre el detalle de sus personas: la columna de la
            // tabla ya muestra sólo las áreas, así que es el camino para ver un horario puntual.
            const abrirDetalle = (s: any) => {
              setViewingShiftsData(null);
              handleOpenAreaShiftDetail(areaId, viewingShiftsData.areaName, s, undefined, viewingShiftsData.sedeId ?? undefined);
            };
            // Con el horario de este proyecto en la sede de la fila (04/12/2026).
            return shifts.map((sh: any) => (sh && typeof sh === 'object' ? conHorarioDelProyecto(sh, project as any, viewingShiftsData.sedeId ?? null) : sh)).map((s, idx) => (
              <div key={idx} onClick={assignmentType === 'coordinated' ? () => abrirDetalle(s) : undefined} title={assignmentType === 'coordinated' ? 'Ver las personas de este turno' : undefined} className={`p-4 rounded-2xl bg-blue-50/50 dark:bg-blue-900/10 border border-blue-100 dark:border-blue-800 flex flex-col gap-3 ${assignmentType === 'coordinated' ? 'cursor-pointer hover:border-amber-300 dark:hover:border-amber-600 transition-colors' : ''}`}>
                <div className="flex justify-between items-center">
                  <span className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-tighter">
                    {s.name}
                    {assignmentType === 'coordinated' && <span className="ml-1.5 text-amber-600 dark:text-amber-400">({getAreaShiftPeopleCount(areaId, String(s._id))})</span>}
                  </span>
                  <span className="px-2 py-1 bg-blue-500 text-white rounded-lg text-[10px] font-black shadow-sm">
                    {s.startTime} — {s.endTime} HS{s.horarioOrigen === 'proyecto' && <span className="ml-1 font-semibold normal-case opacity-80">· de este proyecto</span>}{s.horarioOrigen === 'sede' && <span className="ml-1 font-semibold normal-case opacity-80">· de la sede</span>}
                  </span>
                </div>
                {s.days && s.days.length > 0 && (
                  <div className="flex gap-1.5 mt-1">
                    {['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa'].map((label, dIdx) => (
                      <span key={dIdx} className={`text-[10px] font-black px-2 py-1 rounded-md transition-all ${s.days.includes(dIdx) ? 'bg-white dark:bg-blue-800 text-blue-600 dark:text-blue-300 shadow-sm ring-1 ring-blue-200 dark:ring-blue-700' : 'text-gray-300 dark:text-gray-600'}`}>
                        {label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ));
          })()}
        </div>
      </Modal>

      {/* Detalle de personas de un área/turno: click en el chip del área (todos los horarios) o en un turno */}
      <Modal
        isOpen={!!viewingAreaShift}
        onClose={() => {
          setViewingAreaShift(null);
          setAreaShiftMembers(null);
        }}
        title={viewingAreaShift ? `Personas en ${viewingAreaShift.areaName}` : 'Personas'}
        subtitle={viewingAreaShift ? <p className="text-sm font-bold text-amber-600 dark:text-amber-400 mt-1">{viewingAreaShift.shift ? `${viewingAreaShift.shift.name} (${textoHorarioTurno(conHorarioDelProyecto(viewingAreaShift.shift, project as any, (viewingAreaShift as any).sedeId ?? null), ' - ')})` : (viewingAreaShift.shifts || []).map((s: any) => s.name).join(' · ') || 'Todos los horarios del área'}</p> : ''}
        size="lg"
      >
        {loadingAreaShiftMembers ? (
          <div className="py-12">
            <LoadingSpinner message="Cargando personas..." />
          </div>
        ) : !areaShiftMembers || areaShiftMembers.total === 0 ? (
          <p className="text-center text-gray-500 py-12">No hay personas asignadas a esta área y turno.</p>
        ) : (
          (() => {
            const cuentan = areaShiftMembers.members.filter((m) => m.cuenta);
            const noCuentan = areaShiftMembers.members.filter((m) => !m.cuenta);
            // Viendo el área completa, cada persona muestra en qué horarios está.
            const mostrarTurnos = !viewingAreaShift?.shift;

            const renderMember = (m: (typeof areaShiftMembers.members)[number]) => (
              <div key={m._id} className={`flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border ${m.cuenta ? 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700' : 'bg-gray-50 dark:bg-gray-900/40 border-gray-200/70 dark:border-gray-700/60 opacity-80'}`}>
                <div className="flex flex-col min-w-0 gap-1">
                  <span className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate">{m.firstName || m.lastName ? `${m.firstName} ${m.lastName}`.trim() : m.email}</span>
                  <span className="text-[10px] text-gray-500 dark:text-gray-400 truncate">{m.email}</span>
                  {/* El tipo del contrato que rige (Jornada, Tiempo Indeterminado…), con el ícono de la columna Contrato del equipo. */}
                  <span className="flex items-center gap-1.5 text-xs text-gray-700 dark:text-gray-300">
                    <FontAwesomeIcon icon={faFileContract} className="h-3 w-3 text-blue-500 dark:text-blue-400 shrink-0" />
                    {m.nombreContrato || <span className="text-gray-400">Sin contrato</span>}
                  </span>
                  {mostrarTurnos && (m.shiftIds || []).length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {(m.shiftIds || []).map((sid) => {
                        const enCatalogo: any = allShifts.find((x) => String(x._id) === String(sid));
                        const s: any = enCatalogo ? conHorarioDelProyecto(enCatalogo, project as any, (viewingAreaShift as any)?.sedeId ?? null) : null;
                        return (
                          <span key={sid} className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-semibold bg-amber-50/50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400 border border-amber-100/50 dark:border-amber-900/40 whitespace-nowrap">
                            {s ? `${s.name} (${textoHorarioTurno(s, ' - ')})` : 'Turno'}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] uppercase font-bold ${m.activo ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'}`}>{m.activo ? 'ACTIVO' : 'INACTIVO'}</span>
                  {m.estadoContrato ? <EstadoBadge name={m.estadoContrato} className="text-[10px] whitespace-nowrap" /> : <span className="text-[10px] text-gray-400">Sin contrato</span>}
                  <div className="flex flex-col items-end gap-0.5 text-[10px] text-gray-600 dark:text-gray-400 whitespace-nowrap">
                    <span className={`inline-flex items-center px-1.5 py-0.5 rounded uppercase font-bold ${m.vigente ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'}`}>{m.vigente ? 'VIGENTE' : 'NO VIGENTE'}</span>
                    <span>Alta: {formatContractDate(m.fechaAlta)}</span>
                    <span>Baja: {m.fechaBaja ? formatContractDate(m.fechaBaja) : '—'}</span>
                  </div>
                </div>
              </div>
            );

            return (
              <div className="space-y-4">
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
                  <p className="text-xs text-amber-800 dark:text-amber-300">
                    <strong>{areaShiftMembers.cuentan}</strong> persona{areaShiftMembers.cuentan === 1 ? '' : 's'} activa{areaShiftMembers.cuentan === 1 ? '' : 's'} con contrato vigente
                    {areaShiftMembers.total !== areaShiftMembers.cuentan ? (
                      <>
                        {' '}
                        · <strong>{areaShiftMembers.total}</strong> asignada{areaShiftMembers.total === 1 ? '' : 's'} en total
                      </>
                    ) : null}
                    {mostrarTurnos ? ' en los horarios que supervisa de esta área.' : '. El número de la columna Área/Turno Supervisada es el primero.'}
                  </p>
                </div>

                {cuentan.length > 0 && <div className="space-y-2">{cuentan.map(renderMember)}</div>}

                {noCuentan.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest pt-2">No suman al total ({noCuentan.length})</p>
                    {noCuentan.map(renderMember)}
                  </div>
                )}
              </div>
            );
          })()
        )}
      </Modal>

      {/*
        Buscador del catálogo completo de oficios, para cuando el que corresponde no está entre
        los de la persona. Se elige UNO: es con el que se la contrata acá, y al guardar se le suma
        a la ficha. Va por encima del wizard, que es desde donde se abre.
      */}
      <Modal
        isOpen={rolFrameBuscadorOpen}
        onClose={() => setRolFrameBuscadorOpen(false)}
        title="Otro rol empresa"
        subtitle="El que elijas se le agrega a la ficha de la persona al guardar"
        size="md"
        zIndex={110}
        footer={
          <div className="flex w-full justify-end">
            <button type="button" onClick={() => setRolFrameBuscadorOpen(false)} className="btn-secondary">
              Cancelar
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <input type="text" autoFocus value={rolFrameBusqueda} onChange={(e) => setRolFrameBusqueda(e.target.value)} placeholder="Buscar especialidad…" className="input-field w-full" />
          <div className="grid max-h-[45vh] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
            {rolesFrameParaBuscar.length === 0 ? (
              <p className="col-span-full py-8 text-center text-xs italic text-gray-400">{rolFrameBusqueda ? `No hay especialidades que coincidan con "${rolFrameBusqueda}"` : 'La persona ya tiene todos los oficios del catálogo.'}</p>
            ) : (
              rolesFrameParaBuscar.map((rf) => (
                <button
                  key={rf._id}
                  type="button"
                  onClick={() => {
                    setRolFrameAgregado(rf);
                    // Se deja elegido en el desplegable, que es lo que el wizard guarda.
                    setWizardData((prev) => ({ ...prev, rol_frame_id: String(rf.data?.rol?.id || ''), categoria_sat_id: '' }));
                    setRolFrameBuscadorOpen(false);
                    setRolFrameBusqueda('');
                  }}
                  className="rounded-lg border border-gray-200 bg-gray-50 p-2.5 text-left text-sm text-gray-700 transition-all hover:border-blue-400 dark:border-gray-700 dark:bg-gray-900/40 dark:text-gray-200"
                >
                  {rf.name}
                </button>
              ))
            )}
          </div>
        </div>
      </Modal>

      {/* A quién reemplaza: el equipo del proyecto, con buscador y filtro por rol. */}
      <SelectorMiembroModal
        isOpen={reemplazadoModalOpen}
        onClose={() => setReemplazadoModalOpen(false)}
        miembros={candidatosAReemplazar}
        valor={String(wizardData.empleado_id_reemplezado || '')}
        onElegir={(idFrame) => {
          setWizardData((prev) => ({ ...prev, empleado_id_reemplezado: idFrame }));
          // Por defecto, el reemplazo trabaja en el mismo área/turno que la persona reemplazada.
          applyReplacedMemberAssignments(idFrame);
        }}
        onQuitar={() => {
          setWizardData((prev) => ({ ...prev, empleado_id_reemplezado: '' }));
          setHerenciaReemplazo(null);
        }}
      />

      {/* Wizard Modal */}
      <Modal
        isOpen={!!selectedUserForWizard}
        onClose={cerrarWizard}
        // Aprobando una solicitud (desde Solicitudes o desde la pestaña del equipo) es «Editar y Aprobar», como el botón que lo abre (01/11/2026).
        // Editando un contrato encima de otra pantalla (Contratos, una solicitud aprobada) es «Editar Miembro».
        title={renovando ? 'Renovar contrato' : approvingSolicitudId ? 'Editar y Aprobar' : soloAprobacion?.editarContrato ? 'Editar Miembro' : esAltaNueva ? 'Agregar Miembro' : 'Editar Miembro'}
        subtitle={
          selectedUserForWizard ? (
            <div className="flex flex-col gap-0.5">
              {/* La valoración al lado del proyecto: es la que decide qué categorías se ofrecen abajo. */}
              <span className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">{project?.name}</span>
                {tagValoracion}
              </span>
              <p className="text-base font-black text-blue-600 dark:text-blue-400 uppercase tracking-tight">
                {selectedUserForWizard.firstName} {selectedUserForWizard.lastName}
              </p>
            </div>
          ) : (
            <span className="flex items-center gap-2">
              {project?.name}
              {tagValoracion}
            </span>
          )
        }
        size="xl"
        footer={
          <div className="flex gap-3 w-full">
            {approvingSolicitudId ? (
              /*
                EDITAR Y APROBAR: CANCELAR, RECHAZAR Y APROBAR (15/11/2026, pedido del usuario). Guardar acá es
                aprobar, así que el botón lo dice. Aprobar es el grande; los colores y los íconos son los del
                tilde y la cruz de la columna de acciones de Solicitudes. Rechazar pide el motivo, como en la tabla.
              */
              <>
                <button type="button" onClick={cerrarWizard} disabled={guardandoWizard} className="btn-secondary !py-3 !px-6 !rounded-xl uppercase tracking-wider font-bold">
                  Cancelar
                </button>
                {soloAprobacion?.onRechazar && (
                  <button
                    type="button"
                    onClick={() => void soloAprobacion.onRechazar?.()}
                    disabled={guardandoWizard}
                    className="inline-flex items-center justify-center gap-2 py-3 px-6 rounded-xl border font-bold uppercase tracking-wider transition-colors bg-red-100 text-red-700 border-red-200 hover:bg-red-200 dark:bg-red-900/30 dark:text-red-400 dark:border-red-900/60 dark:hover:bg-red-900/50 disabled:opacity-60"
                  >
                    <FontAwesomeIcon icon={faXmark} />
                    Rechazar
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSaveWizard}
                  disabled={guardandoWizard}
                  aria-busy={guardandoWizard}
                  className="flex-1 inline-flex items-center justify-center gap-2 py-3 rounded-xl border font-bold uppercase tracking-wider transition-all active:scale-95 bg-green-100 text-green-700 border-green-200 hover:bg-green-200 dark:bg-green-900/30 dark:text-green-400 dark:border-green-900/60 dark:hover:bg-green-900/50 disabled:opacity-60 disabled:cursor-wait disabled:active:scale-100"
                >
                  <FontAwesomeIcon icon={guardandoWizard ? faSpinner : faCheck} spin={guardandoWizard} />
                  {guardandoWizard ? 'Aprobando…' : 'Aprobar'}
                </button>
              </>
            ) : (
              /* Una sola acción: el formulario es uno solo y se guarda desde cualquier punto. */
              <button
                type="button"
                onClick={handleSaveWizard}
                disabled={guardandoWizard}
                aria-busy={guardandoWizard}
                className="flex-1 py-3 rounded-xl bg-blue-500 text-white font-bold hover:bg-blue-600 shadow-lg shadow-blue-500/20 transition-all active:scale-95 uppercase tracking-wider disabled:opacity-60 disabled:cursor-wait disabled:active:scale-100"
              >
                {guardandoWizard ? (
                  <>
                    <FontAwesomeIcon icon={faSpinner} spin className="mr-2" />
                    GUARDANDO…
                  </>
                ) : (
                  'GUARDAR'
                )}
              </button>
            )}
          </div>
        }
      >
        <div className="flex flex-col h-[520px]">
          {/* Un solo formulario, en una sola columna con scroll: el orden va de arriba hacia abajo. */}
          <div className="flex-1 overflow-y-auto custom-scrollbar pr-1 space-y-4">
            {/*
              EL COMENTARIO DE QUIEN PIDIÓ EL ALTA, ARRIBA DE TODO (01/11/2026, pedido del usuario): el mismo
              aviso amarillo que el detalle de la solicitud. Es contexto para decidir antes de completar nada.
            */}
            {comentarioSolicitud && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-300">
                <p className="flex items-start gap-2">
                  <FontAwesomeIcon icon={faCommentDots} className="mt-px h-3 w-3 shrink-0" />
                  <span className="whitespace-pre-wrap">{comentarioSolicitud}</span>
                </p>
              </div>
            )}
            {
              <div className="space-y-4">
                {/*
                  LOS TRES PASOS DE LA SOLICITUD DE CONTRATACIÓN DE LA APP (27/11/2026, pedido del usuario): primero LA
                  PERSONA (ya elegida al abrir, con su contrato vigente debajo), después EL TIPO DE CONTRATO CON SUS
                  FECHAS, y recién con eso el resto —rol, empresas, área y turno, categoría, importes—, que hasta
                  entonces se ve apagado (ver `paso2Completo`). Antes era una sola grilla de arriba abajo y el tipo de
                  contrato aparecía después del rol, la empresa y la sede, que dependen de él.
                */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Paso 1: la persona. Sólo lectura —el nombre de quien se está configurando— a media fila. */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">
                    Empleado <span className="text-red-500">*</span>
                  </label>
                  <input type="text" className="input-field w-full bg-gray-50 dark:bg-transparent" value={`${selectedUserForWizard?.firstName} ${selectedUserForWizard?.lastName}`} readOnly />
                </div>
                {/* El contrato de la persona, justo arriba de las fechas: es contra lo que se eligen. */}
                {!wizardEditaContrato && (
                  <ContratoDeLaPersona
                    userId={selectedUserForWizard?._id}
                    contratoFrames={contratoFrames}
                    estados={allEstados}
                    className="md:col-span-2"
                    rotulo={<label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Contrato</label>}
                  />
                )}
                </div>

                {/* Paso 2: el tipo de contrato, con su estado y su plantilla, y las fechas. */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  {/*
                    RÓTULO, FILTRO Y BADGE, TODO EN UNA FILA DE ALTO FIJO.

                    Antes los tres trámites estaban como botones sueltos entre el rótulo y el
                    desplegable: además de ser tres cosas para elegir una, esa fila empujaba el
                    select hacia abajo y lo desalineaba de «Categoría», que está a la izquierda en
                    la misma grilla. Y como la fila aparecía o no según el caso, la desalineación
                    cambiaba sola.

                    Ahora el filtro se elige en una ventana aparte —el mismo patrón de «Filtros
                    avanzados»— y acá arriba queda solo el que está aplicado, como badge con una X
                    para sacarlo. El `h-6` es lo que garantiza la alineación: la fila mide siempre
                    lo mismo, haya badge o no, igual que la de «Categoría».
                  */}
                  <div className="h-6 flex items-center gap-2 ml-1">
                    <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest">
                      Tipo de contrato <span className="text-red-500">*</span>
                    </label>
                    {impositivosDelAbm.length > 0 && !bloqueadoArca('contrato_id') && (
                      /*
                        DICE «FILTRAR», no sólo el embudo.

                        El ícono solo no decía qué filtraba ni que filtrara algo: es el único embudo
                        del formulario y estaba entre un rótulo y un badge de color, así que se leía
                        como decoración. La palabra ocupa dos centímetros y saca la pregunta.
                      */
                      <button type="button" onClick={() => setFiltroTramiteOpen(true)} title="Filtrar por trámite (ARCA / Servicios)" className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-400 hover:text-blue-500 transition-colors">
                        <FontAwesomeIcon icon={faFilter} className="h-3 w-3" />
                        Filtrar
                      </button>
                    )}
                    {estadoImpositivoPorTipo(allEstados, filtroTramite) && (
                      /*
                        EL FILTRO APLICADO, MÁS CHICO QUE EL BADGE DE ESTADO Y CON LA X ADENTRO.

                        Son dos badges de color a pocos centímetros —éste dice «por qué la lista
                        está recortada» y el de Estado dice «qué estado va a quedar»— y del mismo
                        tamaño se leen como lo mismo. Acá va en 9px y con la X dentro del recuadro:
                        pegada por fuera parecía otro control suelto, no la forma de sacar ESTE
                        filtro.
                      */
                      <EstadoBadge name={estadoImpositivoPorTipo(allEstados, filtroTramite)!.name} className="text-[9px] px-1.5 py-0 whitespace-nowrap">
                        <button type="button" onClick={() => setFiltroTramite('')} title="Quitar el filtro" className="ml-0.5 opacity-60 hover:opacity-100 transition-opacity" aria-label="Quitar el filtro de trámite">
                          <FontAwesomeIcon icon={faXmark} className="h-2.5 w-2.5" />
                        </button>
                      </EstadoBadge>
                    )}
                  </div>

                  {/*
                    Lista propia y no un <select> nativo: un <option> solo admite texto, y acá
                    cada tipo tiene que mostrar SU badge de trámite al lado del nombre. Es el
                    mismo badge de Contratos, para que se lea como lo mismo. Ver
                    `components/contratos/TipoContratoSelect.tsx`.
                  */}
                  {/* El tipo va primero y las fechas después (27/11/2026): con fechas ya cargadas la lista se recorta a Servicios si hay un contrato de ARCA en ellas; sin fechas, se avisa y se rechaza al guardar. */}
                  <CampoTipoContrato contratos={bloqueadoArca('contrato_id') ? contratos : contratosFiltradosPorTramite} contratoId={wizardData.contrato_id} estados={allEstados} tramitePorContrato={tramitePorContrato} onAbrir={() => setTipoContratoOpen(true)} bloqueado={bloqueadoArca('contrato_id')} titulo={bloqueadoArca('contrato_id') ? tituloBloqueoArca : undefined} />
                  {/* La escalera, debajo del tipo (03/12/2026): qué contrato corresponde y por qué, antes de las fechas. */}
                  {!sugerenciaWizard && !editaContratoExistente && !wizardData.empresaContratoId && (
                    <p className="text-xs font-medium text-sky-700 dark:text-sky-300">Elegí la empresa que contrata y se sugiere el tipo de contrato y la fecha de fin que corresponden, con la antigüedad de la persona en esa empresa.</p>
                  )}
                  {sugerenciaWizard && <SugerenciaEscalera s={sugerenciaWizard} paraLaProximaRenovacion={editaContratoExistente} precarga={editaContratoExistente ? undefined : precargaWizard} />}
                  {fechasDeLaEscaleraWizard && <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Fechas puestas según la sugerencia (desde hoy). Si hace falta, cambialas abajo: la sugerencia se recalcula con el nuevo inicio.</p>}
                  <ModalTipoContrato
                    abierto={tipoContratoOpen}
                    onCerrar={() => setTipoContratoOpen(false)}
                    contratos={tiposParaElegir}
                    contratoId={wizardData.contrato_id}
                    estados={allEstados}
                    tramitePorContrato={tramitePorContrato}
                    filtro={filtroTramite}
                    onFiltro={setFiltroTramite}
                    impositivos={impositivosDelAbm}
                    onElegir={(contratoId) => {
                      const contrato = contratos.find((c) => c._id === contratoId);
                      // Plantilla(s) de este Contrato: si hay una sola, se resuelve sola; si hay
                      // varias, la elige el select de abajo; si no hay ninguna, queda pendiente.
                      const plantillasDelContrato = contratoFrames.filter((cf) => plantillaEsDeContrato(cf, contratoId));
                      const unicaPlantilla = plantillasDelContrato.length === 1 ? plantillasDelContrato[0] : undefined;
                      /*
                        LOS DÍAS POR SEMANA DEL TIPO («6x6» → 6), PRECARGADOS: no son sólo un tope.
                        Los días marcados se acomodan a esa cantidad (ver `semanaDelTipoDeContrato`).
                        Con días sueltos no aplica: los días salen del calendario.
                      */
                      setWizardData((prev) => {
                        // Servicios por día (ver `rangoConDiasWizard`): desde/hasta y días de la semana, no el calendario; la semana del tipo sí aplica.
                        const rango = contrato?.data?.modoFechas === 'dias' && tramitePorContrato.get(contratoId) === 'constancia_cuit';
                        const semana = contrato?.data?.modoFechas === 'dias' && !rango ? null : semanaDelTipoDeContrato(contrato?.data?.diasPorSemana, prev.dias_semana, rango ? false : prev.dias_rotativos);
                        return {
                        ...prev,
                        ...(semana ? { dias_por_semana: semana.diasPorSemana, dias_semana: semana.dias } : {}),
                        ...(rango ? { dias_rotativos: false, ...fechasDeRango(prev.fecha_alta_contrato, prev.fecha_baja_contrato, semana ? semana.dias : prev.dias_semana) } : {}),
                        contrato_id: contratoId,
                        contrato_frame_id: unicaPlantilla?._id || '',
                        nombre_contrato: unicaPlantilla?.name || '',
                        tipo_contrato_id: unicaPlantilla?.data?.id != null ? String(unicaPlantilla.data.id) : '',
                        fecha_baja_contrato: contrato?.data.esTiempoIndeterminado && contrato?.data.modoFechas !== 'dias' ? '' : prev.fecha_baja_contrato,
                        };
                      });
                    }}
                  />

                  {contratoEnFechas && <p className={`ml-1 text-[11px] font-medium ${contratoArcaNoPermitido ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400'}`}>{contratoEnFechas.mensaje}</p>}
                  {filtroTramite && contratosFiltradosPorTramite.length === 0 && <p className="text-[11px] text-amber-600 dark:text-amber-400 ml-1">Ningún tipo de contrato está configurado para este trámite. Vinculalo desde el ABM de Estados, o mirá todos.</p>}
                  {contratoDelWizard && (limiteHorasWizard != null || limiteDiasWizard != null) && (
                    <p className="ml-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-600 dark:text-gray-400">
                      {limiteHorasWizard != null && (
                        <span>
                          <strong className="text-gray-900 dark:text-white">{limiteHorasWizard}</strong> h por jornada
                        </span>
                      )}
                      {limiteDiasWizard != null && (
                        <span>
                          <strong className="text-gray-900 dark:text-white">{limiteDiasWizard}</strong> días por semana
                        </span>
                      )}
                      <span className="text-gray-400">Limitan el horario y los días.</span>
                    </p>
                  )}
                  {/* El ayudamemoria del tipo (Configuración → Contratos → Descripción): en qué casos se usa. */}
                  {contratoDelWizard?.data?.descripcion && (
                    <p className="ml-1 flex items-start gap-1.5 rounded-md bg-blue-50 px-2 py-1.5 text-[11px] text-blue-800 whitespace-pre-line dark:bg-blue-900/20 dark:text-blue-200">
                      <FontAwesomeIcon icon={faInfoCircle} className="mt-0.5 h-3 w-3 shrink-0" />
                      <span>{contratoDelWizard.data.descripcion}</span>
                    </p>
                  )}
                </div>

                {/* El Estado, a la DERECHA del Tipo de contrato y en su misma fila (27/10/2026): sale de él y así se aprovecha el ancho. */}
                <div className="space-y-1.5">
                  {esAltaNueva ? (
                    <>
                      {/* `h-6`, el mismo alto fijo que el rótulo de «Tipo de contrato» que está a
                          la izquierda en esta fila: es lo que hace que los dos campos arranquen a
                          la misma altura. Sin esto el rótulo mide lo que mida su contenido —acá,
                          un botón de info; allá, un badge que aparece o no— y la desalineación
                          cambia sola según el caso. */}
                      <div className="h-6 flex items-center gap-1.5 ml-1">
                        <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest">
                          Estado <span className="text-red-500">*</span>
                        </label>
                        <button type="button" onClick={() => setShowEstadoInfo(true)} className="text-gray-400 hover:text-blue-500 transition-colors" title="¿Dónde se configura?" aria-label="Información sobre el Estado">
                          <FontAwesomeIcon icon={faInfoCircle} className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="input-field w-full flex items-center">{estadoImpositivoAuto ? <EstadoBadge name={estadoImpositivoAuto.name} /> : <span className="text-gray-400 dark:text-gray-500 text-sm">{wizardData.contrato_frame_id ? 'Este tipo de contrato no tiene un estado impositivo configurado' : 'Elegí primero el Tipo de contrato'}</span>}</div>
                    </>
                  ) : (
                    <>
                      <div className="h-6 flex items-center ml-1">
                        <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest">
                          Estado <span className="text-red-500">*</span>
                        </label>
                      </div>
                      {/*
                        SE MUESTRA, NO SE ELIGE — igual que en el alta.

                        El estado sale del Tipo de Contrato: al cambiarlo, este valor se recalcula
                        solo. Mientras fue un selector, elegir a mano acá dejaba un estado que el
                        siguiente cambio de tipo pisaba sin avisar, y no había forma de saber si el
                        que se veía era el elegido o el derivado.
                      */}
                      <div className="input-field w-full flex items-center">{estadoElegido ? <EstadoBadge name={estadoElegido.name} /> : <span className="text-gray-400 dark:text-gray-500 text-sm">{wizardData.contrato_id ? 'Este tipo de contrato no tiene un estado configurado' : 'Elegí primero el Tipo de contrato'}</span>}</div>
                    </>
                  )}
                </div>

                {(() => {
                  if (!wizardData.contrato_id) return null;
                  const plantillasDelContrato = contratoFrames.filter((cf) => plantillaEsDeContrato(cf, wizardData.contrato_id));

                  // Varias Plantillas para el mismo Contrato: hay que elegir cuál usar para el PDF.
                  if (plantillasDelContrato.length > 1) {
                    return (
                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">
                          Plantilla <span className="text-red-500">*</span>
                        </label>
                        <select
                          className="input-field w-full"
                          value={wizardData.contrato_frame_id}
                          onChange={(e) => {
                            const cf = plantillasDelContrato.find((p) => p._id === e.target.value);
                            setWizardData((prev) => ({
                              ...prev,
                              contrato_frame_id: cf?._id || '',
                              nombre_contrato: cf?.name || '',
                              tipo_contrato_id: cf?.data?.id != null ? String(cf.data.id) : '',
                            }));
                          }}
                          required
                        >
                          <option value="">Selecciona plantilla...</option>
                          {plantillasDelContrato.map((cf) => (
                            <option key={cf._id} value={cf._id}>
                              {cf.name}
                            </option>
                          ))}
                        </select>
                        <p className="text-[10px] text-gray-400 ml-1">Este contrato tiene más de una plantilla: elegí cuál se usa para generar el PDF.</p>
                      </div>
                    );
                  }

                  // Ninguna Plantilla asignada todavía: se puede guardar, pero no se podrá generar el PDF.
                  if (plantillasDelContrato.length === 0) {
                    return (
                      <div className="md:col-span-2 -mt-2">
                        <p className="text-[11px] text-amber-600 dark:text-amber-400">
                          Este contrato todavía no tiene ninguna Plantilla asignada: se puede guardar, pero no se va a poder generar el PDF hasta asignarle una desde <strong>Plantillas | Contratos</strong>.
                        </p>
                      </div>
                    );
                  }

                  return null;
                })()}

                {/*
                  LAS FECHAS, DESPUÉS DEL TIPO DE CONTRATO (27/11/2026, como la Solicitud de Contratación de la app):
                  de él depende si son días sueltos o un período, así que sin tipo no se eligen. Hasta el 27/11 iban
                  antes (05/11: con un contrato de ARCA en esas fechas, sólo se ofrecen los de Servicios); esa regla
                  sigue valiendo igual que en la app: recorta la lista cuando ya hay fechas, avisa debajo del tipo y
                  rechaza al guardar (`contratoArcaNoPermitido`).
              
                  Cada par va en su PROPIA fila de dos columnas y no suelto en el grid de arriba: «Fecha baja»
                  desaparece cuando el tipo es de tiempo indeterminado, y con los campos sueltos ese hueco corría a
                  todos los de abajo.
                */}
                {!wizardData.contrato_id && contratos.length > 0 ? (
                  <div className="md:col-span-2 space-y-1.5">
                    <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">
                      Fechas del contrato <span className="text-red-500">*</span>
                    </label>
                    <p className="flex h-10 items-center rounded-lg border border-dashed border-gray-300 px-4 text-sm text-gray-400 dark:border-gray-600 dark:text-gray-500">Elegí primero el tipo de contrato: de él depende si se contrata por días sueltos o por período.</p>
                  </div>
                ) : porDiasSueltosWizard && !rangoConDiasWizard ? (
                  /*
                    DÍAS SUELTOS (ver `modoFechas` en el ABM del tipo de contrato): el mismo calendario
                    que la solicitud de la app. Cada día marcado es una jornada; alta y baja son el
                    primero y el último.
                  */
                  <div className="md:col-span-2 space-y-1.5">
                    {/* Bloqueado (contrato por día que ya existe): cada día marcado es un alta en ARCA. */}
                    <div className={bloqueadoArca('fechas_trabajadas') ? 'pointer-events-none opacity-70' : ''} title={bloqueadoArca('fechas_trabajadas') ? tituloBloqueoArca : undefined} aria-disabled={bloqueadoArca('fechas_trabajadas') || undefined}>
                      <CustomMultiDatePicker label="Días que trabaja" value={wizardData.fechas_trabajadas} onChange={(d: string | string[]) => elegirDiasSueltosWizard(Array.isArray(d) ? d : d ? [d] : [])} />
                    </div>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400 ml-1">
                      {wizardData.fechas_trabajadas.length > 0 ? (
                        <>
                          <span className="font-semibold text-gray-700 dark:text-gray-200">
                            {wizardData.fechas_trabajadas.length} {wizardData.fechas_trabajadas.length === 1 ? 'jornada' : 'jornadas'}
                          </span>
                          , entre el {new Date(`${wizardData.fechas_trabajadas[0]}T00:00:00`).toLocaleDateString('es-AR')} y el {new Date(`${wizardData.fechas_trabajadas[wizardData.fechas_trabajadas.length - 1]}T00:00:00`).toLocaleDateString('es-AR')}.
                        </>
                      ) : (
                        <>«{contratoDelWizard?.name}» se contrata por día: marcá los días en el calendario. Cada uno es una jornada.</>
                      )}
                    </p>
                  </div>
                ) : (
                <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Fecha alta contrato</label>
                    <input type="date" className="input-field w-full text-sm disabled:cursor-not-allowed disabled:opacity-70" value={wizardData.fecha_alta_contrato} onChange={(e) => cambiarFechaWizard('fecha_alta_contrato', e.target.value)} disabled={bloqueadoArca('fecha_alta_contrato')} title={bloqueadoArca('fecha_alta_contrato') ? tituloBloqueoArca : undefined} />
                  </div>
                  {/* Un tiempo indeterminado que ya terminó tiene baja: bloqueada, se muestra igual. */}
                  {(bloqueadoArca('fecha_baja_contrato') || !(contratos.find((c) => c._id === wizardData.contrato_id)?.data.esTiempoIndeterminado ?? false)) && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">
                        Fecha baja contrato <span className="text-red-500">*</span>
                      </label>
                      <input type="date" className="input-field w-full text-sm disabled:cursor-not-allowed disabled:opacity-70" value={wizardData.fecha_baja_contrato} onChange={(e) => cambiarFechaWizard('fecha_baja_contrato', e.target.value)} disabled={bloqueadoArca('fecha_baja_contrato')} title={bloqueadoArca('fecha_baja_contrato') ? tituloBloqueoArca : undefined} />
                    </div>
                  )}
                  {/*
                    EL MOTIVO DE BAJA PARA ARCA NO VA ACÁ (27/11/2026, pedido del usuario): estuvo junto a la fecha de
                    baja del 22/11 al 27/11, en Agregar Miembro y en Editar y Aprobar. Se carga desde Gestión › Bajas
                    ARCA (`MotivoBajaModal`); este formulario no manda el campo y el server conserva el del contrato.
                  */}
                  {/* Servicios por día (ver `rangoConDiasWizard`): las jornadas salen del desde/hasta y de los días de la semana del panel del turno. */}
                  {rangoConDiasWizard && (
                    <p className="md:col-span-2 -mt-2 text-[11px] text-gray-500 dark:text-gray-400 ml-1">
                      «{contratoDelWizard?.name}» se contrata por día: cada día de la semana que trabaja entre el desde y el hasta es una jornada. Los días se eligen en «Cómo trabaja en este turno».{' '}
                      {wizardData.fechas_trabajadas.length > 0 ? (
                        <span className="font-semibold text-gray-700 dark:text-gray-200">
                          {wizardData.fechas_trabajadas.length} {wizardData.fechas_trabajadas.length === 1 ? 'jornada' : 'jornadas'}, entre el {new Date(`${wizardData.fechas_trabajadas[0]}T00:00:00`).toLocaleDateString('es-AR')} y el {new Date(`${wizardData.fechas_trabajadas[wizardData.fechas_trabajadas.length - 1]}T00:00:00`).toLocaleDateString('es-AR')}.
                        </span>
                      ) : wizardData.fecha_alta_contrato && wizardData.fecha_baja_contrato ? (
                        <span className="font-medium text-amber-600 dark:text-amber-400">Ningún día de la semana elegido cae entre esas fechas.</span>
                      ) : null}
                    </p>
                  )}
                  {esTipoAPrueba(configEscalera, wizardData.contrato_id) && <AvisoPeriodoDePrueba className="md:col-span-2" alta={wizardData.fecha_alta_contrato} meses={configEscalera!.mesesDePrueba} userId={(selectedUserForWizard as any)?.metadata?.solicitudUserId || selectedUserForWizard?._id} empresaId={wizardData.empresaContratoId} />}
                </div>
                )}

                {/* La forma de pago es del tipo de contrato: acá sólo se avisa si pide datos bancarios que la persona no tiene. */}
                {rechazoFormaPago && (
                  <div className="md:col-span-2">
                    <p className="flex items-start gap-1.5 rounded-md border border-red-300 bg-red-50 px-2 py-1.5 text-[11px] text-red-700 dark:border-red-800 dark:bg-red-950/30 dark:text-red-300">
                      <FontAwesomeIcon icon={faInfoCircle} className="mt-0.5 h-3 w-3 shrink-0" />
                      {rechazoFormaPago}
                    </p>
                  </div>
                )}
                </div>

                {/* Paso 3: el resto, apagado hasta que estén el tipo de contrato y las fechas (el navegador propaga el `disabled` a todos los controles). */}
                {!paso2Completo && (
                  <p className="rounded-lg border border-dashed border-gray-300 p-3 text-center text-xs text-gray-500 dark:border-gray-600 dark:text-gray-400">
                    {!wizardData.contrato_id && contratos.length > 0 ? 'Elegí el tipo de contrato y las fechas para completar el resto: rol, empresa, área y turno, categoría e importes.' : porDiasSueltosWizard && !rangoConDiasWizard ? 'Marcá los días que trabaja para completar el resto.' : indeterminadoWizard ? 'Cargá la fecha de alta para completar el resto.' : 'Cargá la fecha de alta y la de baja para completar el resto.'}
                  </p>
                )}
                <fieldset disabled={!paso2Completo} className="m-0 min-w-0 border-0 p-0 disabled:opacity-50">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/*
                  EL DESPLEGABLE OFRECE LOS OFICIOS DE LA PERSONA; EL BOTÓN, TODOS LOS DEMÁS.

                  La lista corta es la correcta el 90% de las veces y por eso sigue siendo la que se
                  ve. Pero cuando se contrata a alguien para algo que no figura en su ficha —porque
                  nunca lo hizo acá, o porque quedó incompleta— antes no había salida: el select no
                  lo ofrecía y el wizard exige uno. Se elegía cualquiera con tal de avanzar.

                  Lo que se elige por el buscador se le AGREGA a la ficha al guardar: que además sea
                  Utilero es un dato de la persona, no de este contrato, y la próxima vez tiene que
                  estar en la lista corta.
                */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">
                    Role Frame a Desempeñar <span className="text-red-500">*</span>
                  </label>
                  {/*
                    LA MISMA EXPERIENCIA QUE EN EL MÓVIL (02/11/2026): los oficios de la persona uno debajo del
                    otro, se marca UNO —con el que se la contrata acá—; el tacho, afuera de la opción, lo saca de
                    las opciones de este alta (con confirmación); «Otro rol» suma uno del catálogo.
                  */}
                  {bloqueadoArca('rol_frame_id') ? (
                    // Editando: el rol del contrato, sin elegir otro (ver `datosArcaOriginales`).
                    <div className="input-field flex w-full cursor-not-allowed items-center gap-2.5 opacity-70" title={tituloBloqueoArca}>
                      <FontAwesomeIcon icon={faLock} className="h-3 w-3 shrink-0 text-gray-400" />
                      <span className="flex-1 truncate font-medium">{allRoleFrames.find((rf) => String(rf.data?.rol?.id) === String(wizardData.rol_frame_id))?.name || `Rol ${wizardData.rol_frame_id}`}</span>
                    </div>
                  ) : rolesFrameOfrecidos.length === 0 ? (
                    <p className="ml-1 text-xs text-gray-400">La persona no tiene roles en su ficha: elegí uno con «Otro rol».</p>
                  ) : (
                    <div className="space-y-1.5">
                      {rolesFrameOfrecidos.map((rf) => {
                        const valor = String(rf.data?.rol?.id || '');
                        const elegido = !!valor && String(wizardData.rol_frame_id) === valor;
                        const nuevo = !userAssignedRoleFrames.some((p) => p._id === rf._id);
                        return (
                          <div key={rf._id} className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => !elegido && setWizardData((prev) => ({ ...prev, rol_frame_id: valor, categoria_sat_id: '' }))}
                              aria-pressed={elegido}
                              className={`flex flex-1 items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${elegido ? 'border-blue-500 bg-blue-50 text-blue-700 ring-2 ring-blue-500/20 dark:bg-blue-900/20 dark:text-blue-300' : 'border-gray-300 text-gray-700 hover:border-blue-400 dark:border-gray-600 dark:text-gray-200'}`}
                            >
                              <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${elegido ? 'border-blue-600 bg-blue-600' : 'border-gray-400'}`}>{elegido && <span className="h-1.5 w-1.5 rounded-full bg-white" />}</span>
                              <span className="flex-1 truncate font-medium">{rf.name}</span>
                              {nuevo && <span className="shrink-0 rounded-full border border-amber-300 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-600 dark:border-amber-700 dark:text-amber-400">nuevo</span>}
                            </button>
                            <button
                              type="button"
                              title={`Quitar ${rf.name} de las opciones`}
                              onClick={async () => {
                                const r: any = await sweetAlert.confirm('¿Quitar el rol?', `«${rf.name}» deja de ofrecerse en este alta. La ficha de la persona no cambia.`, 'Sí, quitar');
                                if (!r?.isConfirmed) return;
                                setRolesQuitados((l) => [...l, rf._id]);
                                if (rolFrameAgregado?._id === rf._id) setRolFrameAgregado(null);
                                if (elegido) setWizardData((prev) => ({ ...prev, rol_frame_id: '', categoria_sat_id: '' }));
                              }}
                              className="shrink-0 rounded-lg border border-gray-300 p-2 text-gray-400 transition-colors hover:border-red-300 hover:text-red-500 dark:border-gray-600"
                            >
                              <FontAwesomeIcon icon={faTrash} className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {!bloqueadoArca('rol_frame_id') && <button type="button" onClick={() => setRolFrameBuscadorOpen(true)} title="Buscar otro rol empresa" className="ml-1 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400">
                    <FontAwesomeIcon icon={faPlus} className="h-3 w-3" /> Otro rol
                  </button>}
                  {rolFrameAgregado && !userAssignedRoleFrames.some((rf) => rf._id === rolFrameAgregado._id) && <p className="ml-1 text-[11px] text-amber-600 dark:text-amber-400">«{rolFrameAgregado.name}» no estaba en su ficha: se le agrega al guardar.</p>}
                </div>

                {/* Las dos empresas, una debajo de la otra al lado del rol: se eligen de la misma lista y se confunden si están separadas. */}
                <div className="space-y-4">
                {/*
                  LA EMPRESA VA ANTES QUE EL CONVENIO, Y ESO NO ES ORDEN ESTÉTICO.

                  La cadena es empresa → convenios registrados por ese CUIT → categorías de esos
                  convenios. Estaba 200 líneas más abajo, así que quien cargaba de arriba hacia
                  abajo llegaba a Convenio sin empresa elegida y se encontraba el select apagado
                  diciéndole que eligiera algo que todavía no había aparecido en pantalla.
                */}
                {/*
                  EL «SELECCIONA EMPRESA…» SÓLO CUANDO HAY ALGO QUE ELEGIR.

                  Con una sola empresa configurada en el proyecto, la opción vacía era la única forma
                  de equivocarse: el contrato quedaba sin empleadora por no haber desplegado una lista
                  de un elemento. Se deja igual si lo guardado no está en la lista —el proyecto cambió
                  sus empresas después—, porque ahí el campo sí está diciendo algo raro y esconderlo
                  detrás de una única opción haría creer que quedó elegida la que se ve.
                */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 ml-1">
                    <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest">Empresa del Contrato</label>
                    <button type="button" onClick={() => setShowEmpresasInfo(true)} className="text-gray-400 hover:text-blue-500 transition-colors" title="¿De dónde salen estas empresas?" aria-label="Información sobre las empresas del contrato y del release">
                      <FontAwesomeIcon icon={faInfoCircle} className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <select className="input-field w-full disabled:cursor-not-allowed disabled:opacity-70" value={wizardData.empresaContratoId} onChange={(e) => setWizardData((prev) => ({ ...prev, empresaContratoId: e.target.value }))} disabled={bloqueadoArca('empresaContratoId')} title={bloqueadoArca('empresaContratoId') ? tituloBloqueoArca : undefined}>
                    {(contratoEmpresas.length !== 1 || !contratoEmpresas.some((e) => e.id === wizardData.empresaContratoId)) && <option value="">{contratoEmpresas.length ? 'Selecciona empresa...' : 'No hay empresas cargadas'}</option>}
                    {contratoEmpresas.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400 ml-1">Define qué convenios y categorías se pueden elegir abajo.</p>
                </div>

                {/* Las dos empresas juntas: se eligen de la misma lista y se confunden si están separadas. */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 ml-1">
                    <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest">Empresa del Release</label>
                    <button type="button" onClick={() => setShowEmpresasInfo(true)} className="text-gray-400 hover:text-blue-500 transition-colors" title="¿De dónde salen estas empresas?" aria-label="Información sobre las empresas del contrato y del release">
                      <FontAwesomeIcon icon={faInfoCircle} className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <select className="input-field w-full disabled:cursor-not-allowed disabled:opacity-70" value={wizardData.empresaReleaseId} onChange={(e) => setWizardData((prev) => ({ ...prev, empresaReleaseId: e.target.value }))} disabled={bloqueadoArca('empresaReleaseId')} title={bloqueadoArca('empresaReleaseId') ? tituloBloqueoArca : undefined}>
                    {(releaseEmpresas.length !== 1 || !releaseEmpresas.some((e) => e.id === wizardData.empresaReleaseId)) && <option value="">{releaseEmpresas.length ? 'Selecciona empresa...' : 'No hay empresas cargadas'}</option>}
                    {releaseEmpresas.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.label}
                      </option>
                    ))}
                  </select>
                </div>
                </div>

                {/*
                  LA MODALIDAD (Presencial, Remoto…), del ABM de Usuarios › Modalidades. Viene elegida la
                  por defecto; una inactiva sólo aparece si es la que este contrato ya tenía.
                */}
                {modalidades.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Modalidad</label>
                    <select className="input-field w-full" value={wizardData.modalidadId || modalidadPorDefectoId} onChange={(e) => setWizardData((prev) => ({ ...prev, modalidadId: e.target.value }))}>
                      {modalidades
                        .filter((m) => m.activo !== false || String(m._id) === wizardData.modalidadId)
                        .map((m) => (
                          <option key={m._id} value={m._id}>
                            {m.name}
                            {m.esDefault === true ? ' (por defecto)' : ''}
                            {m.activo === false ? ' (inactiva)' : ''}
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                {/*
                  EL PUESTO DESEMPEÑADO, siempre cargado con el que le toca por el rol, la categoría,
                  el convenio y la empleadora elegidos arriba. El alta masiva URGENTE lo exige, y acá
                  no existía: se descubría que faltaba recién al generar el archivo. Cambiarlo vale
                  sólo para este contrato; sin tocarlo, el contrato hereda y no se guarda nada.
                */}
                <CampoPuestoConDefaultDelServer
                  rolFrameId={wizardData.rol_frame_id}
                  categoriaSatId={wizardData.categoria_sat_id}
                  empresaId={wizardData.empresaContratoId}
                  valor={wizardData.puestoDesempenado}
                  onCambiar={(codigo) => setWizardData((prev) => ({ ...prev, puestoDesempenado: codigo }))}
                />

                {/* La sede, debajo de la empresa: sale de las del proyecto donde trabaja esa empresa. */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Sede</label>
                  <select className="input-field w-full" value={wizardData.sede_id} onChange={(e) => cambiarSedeWizard(e.target.value)} disabled={opcionesSedeWizard.length === 0}>
                    {(opcionesSedeWizard.length === 0 || !wizardData.sede_id) && <option value="">{opcionesSedeWizard.length ? 'Elegí la sede...' : 'El proyecto no tiene sedes cargadas'}</option>}
                    {opcionesSedeWizard.map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {s.nombre}
                        {s.fuera ? ' (no es del proyecto)' : ''}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400 ml-1">
                    Las sedes del proyecto. Abajo se ofrecen las áreas de esta sede y las que no tienen sede asignada; si cambiás la sede y el área elegida es de otra, hay que elegirla de nuevo.
                  </p>
                </div>

                {/* --- CONFIGURACIÓN POR ÁREA (visual toggle) --- */}
                <div className="md:col-span-2 space-y-3 pt-6 border-t border-gray-100 dark:border-gray-700">
                  <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">
                    <FontAwesomeIcon icon={faLayerGroup} className="mr-1" />
                    Asignación por Área y Turno <span className="text-red-500">*</span>
                  </label>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400 -mt-1 ml-1">Elegí el área y el turno donde va a trabajar este miembro: uno solo de cada uno. Tocá un área para ver sus turnos. Con el turno elegido, acá abajo se cargan los días que trabaja y el horario de entrada y salida.</p>

                  {(project?.areasConfig || []).length === 0 && (
                    // Sin áreas en el proyecto no se puede completar este paso (es obligatorio) → link a Editar Proyecto.
                    <div className="flex flex-col items-center gap-2 py-4 text-center bg-gray-50 dark:bg-gray-900/30 rounded-lg">
                      <p className="text-sm text-gray-500">Este proyecto no tiene áreas configuradas.</p>
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={() => navigate(`/projects/${projectId}`, { state: { openEdit: true } })} className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline" title="Ir a Editar Proyecto para agregar áreas">
                          <FontAwesomeIcon icon={faLayerGroup} className="h-3 w-3" />
                          Editar proyecto para agregar áreas
                        </button>
                        <button type="button" onClick={() => setShowSinAreasInfo(true)} className="text-blue-500 hover:text-blue-600 transition-colors" title="Por qué no puedo guardar los cambios del miembro" aria-label="Información: el proyecto no tiene áreas configuradas">
                          <FontAwesomeIcon icon={faInfoCircle} className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    {(() => {
                      const isCoordinadorRole = coordinaAreas(selectedUserForWizard?.roles);
                      /*
                        UN ÁREA Y UN TURNO, Y LAS ÁREAS CERRADAS HASTA QUE SE ABRAN.

                        Antes se podían tildar varios turnos de varias áreas a la vez, y por eso hacía falta
                        toda una maquinaria que detectaba superposiciones horarias y bloqueaba los turnos
                        incompatibles. Elegir de a uno la vuelve innecesaria —no hay con qué superponerse— y
                        saca de la pantalla los avisos de «se superpone» que hoy tapan la mitad de la grilla.

                        Un proyecto con ocho áreas por cuatro turnos son treinta y dos tarjetas abiertas, que
                        es lo que empuja el resto del formulario fuera de la pantalla. Cerradas se leen las
                        áreas de un vistazo, y la elegida muestra su turno en el encabezado sin abrirla.

                        Al contrato que ya tenga varias áreas guardadas de antes no se le toca nada: se
                        muestran todas marcadas y la primera elección lo deja en una sola. Normalizarlo al
                        abrir el wizard sería borrarle asignaciones a alguien que sólo vino a mirar.
                      */
                      const seleccionActual = wizardData.areaShiftAssignments[0];
                      // Sin tocar nada se abre la que tiene la elección; `null` es «la cerré yo».
                      // Las áreas se identifican por fila (área + sede): la misma área puede estar una vez por sede.
                      const areaAbierta = areaExpandida === undefined ? (seleccionActual ? claveFilaArea(seleccionActual) : null) : areaExpandida;

                      /*
                        SÓLO LAS ÁREAS DEL ROL (27/10/2026). Cada área del catálogo dice qué roles empresa
                        trabajan en ella (Áreas → «Roles empresa»): con el rol elegido arriba se ofrecen sólo
                        las del proyecto donde ese rol trabaja. Quedan siempre: las de sistema (coordinación,
                        con su propia regla) y la que el contrato ya tiene elegida (no se esconde lo guardado).
                        Si el rol no trabaja en ninguna área del proyecto, se muestran todas con un aviso.
                      */
                      const rolElegido = allRoleFrames.find((rf) => String(rf.data?.rol?.id) === String(wizardData.rol_frame_id) || String(rf._id) === String(wizardData.rol_frame_id));
                      const elegidas = new Set(wizardData.areaShiftAssignments.map((a) => String(a.areaId)));
                      // Sólo las filas de la sede elegida y las que no tienen sede (ver `filaEnLaSede`).
                      const sedeElegida = Number(wizardData.sede_id) || null;
                      const filasDelProyecto = (project?.areasConfig || []) as any[];
                      const todasLasFilas = filasDelProyecto.filter((ac) => filaEnLaSede(ac, sedeElegida));
                      if (filasDelProyecto.length > 0 && todasLasFilas.length === 0) {
                        return [
                          <p key="sin-areas-sede" className="ml-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
                            Ninguna área del proyecto está en la sede «{nombreDeSedeId(sedeElegida!)}»: todas tienen otra sede asignada. Elegí otra sede, o agregá el área en esta sede desde Editar proyecto (Configuración por Área).
                          </p>,
                        ];
                      }
                      const areaDeFila = (ac: any) => allAreas.find((a) => a._id === String(typeof ac.areaId === 'object' ? ac.areaId?._id : ac.areaId));
                      const trabajaElRol = (ac: any) => !!rolElegido && (areaDeFila(ac)?.rolesFrame || []).map(String).includes(String(rolElegido._id));
                      const delRol = (ac: any) => !!areaDeFila(ac)?.isSystem || elegidas.has(String(typeof ac.areaId === 'object' ? ac.areaId?._id : ac.areaId)) || trabajaElRol(ac);
                      const filtradas = rolElegido ? todasLasFilas.filter(delRol) : todasLasFilas;
                      /*
                        «Ninguna área» es que el rol no está en NINGUNA (03/12/2026). Antes la elegida no contaba aunque el rol
                        estuviera en ella: el Iluminador ya en Técnica veía «no figura en ninguna área… se muestran todas».
                      */
                      const sinCoincidencias = !!rolElegido && !todasLasFilas.some((ac) => !areaDeFila(ac)?.isSystem && trabajaElRol(ac));
                      const filasVisibles = sinCoincidencias ? todasLasFilas : filtradas;
                      const avisoRol = rolElegido && todasLasFilas.length > 0 ? (
                        <p key="aviso-rol" className={`text-[11px] ml-1 ${sinCoincidencias ? 'text-amber-600 dark:text-amber-400' : 'text-gray-500 dark:text-gray-400'}`}>
                          {sinCoincidencias ? `«${rolElegido.name}» no figura en ninguna área ${sedeElegida && filasDelProyecto.length !== todasLasFilas.length ? `de esta sede (${nombreDeSedeId(sedeElegida)})` : "de este proyecto"} (Áreas → Roles empresa): se muestran todas.` : `Sólo las áreas donde trabaja «${rolElegido.name}»: ${filasVisibles.length} de ${todasLasFilas.length}.`}
                        </p>
                      ) : null;

                      return [avisoRol, ...filasVisibles.map((ac: any) => {
                        const aId = typeof ac.areaId === 'object' ? ac.areaId?._id : ac.areaId;
                        const sedeFila = sedeDe(ac.sedeId);
                        const filaKey = claveFilaArea({ areaId: aId, sedeId: sedeFila });
                        // Sin sede es la fila de la sede principal: se aclara si el área también está en otras sedes.
                        const principalDelProyecto = Number((project?.metadata as any)?.sedeIds?.[0] || (project?.metadata as any)?.sedeId) || null;
                        const sedeNombreFila = sedeFila
                          ? nombreDeSedeId(sedeFila)
                          : (project?.areasConfig || []).some((x: any) => String(typeof x.areaId === "object" ? x.areaId?._id : x.areaId) === String(aId) && sedeDe(x.sedeId)) && principalDelProyecto
                            ? `${nombreDeSedeId(principalDelProyecto)} (principal)`
                            : "";
                        const areaObj = allAreas.find((a) => a._id === aId);
                        const aName = typeof ac.areaId === 'object' ? ac.areaId?.name : areaObj?.name;
                        const isCoordinadorArea = areaObj?.isSystem;
                        const isAreaRestricted = isCoordinadorArea && !isCoordinadorRole;

                        // Current assignment for this area
                        const currentAssignment = wizardData.areaShiftAssignments.find((a) => !a.pendienteSede && a.areaId === aId && sedeDe(a.sedeId) === sedeFila);
                        const selectedShiftIds = currentAssignment?.shiftIds || [];

                        /*
                          TURNOS POR SEDE (03/12/2026): de los turnos de la fila, sólo los que valen en su sede (la de la
                          fila, o la principal si es la fila sin sede; sin sedes en el proyecto no se filtra). Uno ya
                          elegido que dejó de valer se sigue mostrando, marcado, para poder sacarlo: no se pierde en silencio.
                        */
                        const sedeDeTurnos = sedeDeLaFila(ac, sedePrincipalProyecto);
                        const shiftIdsForArea = (ac.shiftIds || []).map((s: any) => String(typeof s === 'object' ? s._id : s));
                        const shiftsForArea = allShifts.filter((s) => shiftIdsForArea.includes(String(s._id)) && (turnoValeEnSede(s, sedeDeTurnos) || selectedShiftIds.includes(String(s._id)))).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
                        const isAreaActive = selectedShiftIds.length > 0;
                        const estaAbierta = areaAbierta === filaKey;
                        // Qué turno quedó elegido, para leerlo con el área cerrada.
                        const turnosElegidos = selectedShiftIds
                          .map((id) => allShifts.find((s) => String(s._id) === id)?.name)
                          .filter(Boolean)
                          .join(', ');

                        return (
                          <div key={filaKey} className={`rounded-xl border overflow-hidden transition-all ${isAreaActive ? 'border-blue-300 dark:border-blue-700 bg-blue-50/50 dark:bg-blue-900/10' : isAreaRestricted ? 'border-amber-200 dark:border-amber-800 bg-amber-50/30 dark:bg-amber-900/10 opacity-75' : 'border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-900/20'}`}>
                            <button type="button" onClick={() => setAreaExpandida(estaAbierta ? null : filaKey)} className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-gray-100/60 dark:hover:bg-gray-800/40 transition-colors" aria-expanded={estaAbierta} title={estaAbierta ? 'Cerrar el área' : 'Ver los turnos del área'}>
                              <div className="flex items-center gap-2 min-w-0">
                                <FontAwesomeIcon icon={estaAbierta ? faChevronDown : faChevronRight} className="h-3 w-3 text-gray-400 shrink-0" />
                                <FontAwesomeIcon icon={faLayerGroup} className={`h-4 w-4 shrink-0 ${isAreaActive ? 'text-blue-500' : isAreaRestricted ? 'text-amber-500' : 'text-gray-400'}`} />
                                <span className="font-bold text-sm uppercase tracking-wide truncate">
                                  {aName || aId}
                                  {sedeNombreFila && <span className="normal-case tracking-normal text-orange-500"> · {sedeNombreFila}</span>}
                                </span>
                                {isAreaRestricted && <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400 border border-amber-200 dark:border-amber-800 uppercase tracking-tighter shrink-0">Requiere Supervisor</span>}
                              </div>
                              {isAreaActive ? <span className="text-[10px] font-bold text-green-600 dark:text-green-400 uppercase truncate shrink-0">{turnosElegidos}</span> : <span className="text-[10px] font-medium text-gray-400 uppercase shrink-0">Sin turno</span>}
                            </button>
                            {estaAbierta && (
                              <>
                                {isAreaRestricted && (
                                  <div className="px-4 pb-3">
                                    <p className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">Esta persona no puede tener áreas a cargo: le falta «Supervisa áreas y turnos». Dale un rol que lo incluya desde su ficha.</p>
                                  </div>
                                )}
                                {/*
                                  LOS TURNOS, COMO EN LA SOLICITUD DE CONTRATACIÓN DE LA APP.

                                  Misma fila con el redondelito de elegido, el nombre y, debajo, el horario y los
                                  días en texto. Se reemplazó a la tarjeta con las siete iniciales de la semana:
                                  pintadas una al lado de la otra había que decodificar cuáles estaban encendidas,
                                  y ocupaban el ancho que hace que entren tres turnos donde entraban cuatro.

                                  Las dos pantallas piden lo mismo —un área y un turno— y ahora se eligen con el
                                  mismo gesto, que es de lo que se trata: quien carga la solicitud en el teléfono
                                  y quien la aprueba en el escritorio están mirando la misma lista.
                                */}
                                <div className={`grid grid-cols-1 gap-2 px-4 pb-3 sm:grid-cols-2 lg:grid-cols-3 ${isAreaRestricted ? 'pointer-events-none grayscale-[0.5]' : ''}`}>
                                  {shiftsForArea.map((shift) => {
                                    const isSelected = selectedShiftIds.includes(String(shift._id));
                                    const yaNoVale = !turnoValeEnSede(shift, sedeDeTurnos);
                                    // El horario de este turno en este proyecto y sede (04/12/2026): el que se muestra y el que completa el contrato.
                                    const shiftEnSede = conHorarioDelProyecto(shift, project as any, sedeDeTurnos);
                                    const horario = textoHorarioTurno(shiftEnSede, ' a ');
                                    const dias = textoDeDias(shift.days);

                                    return (
                                      <button
                                        key={shift._id}
                                        type="button"
                                        disabled={isAreaRestricted}
                                        aria-pressed={isSelected}
                                        onClick={() => {
                                          setWizardData((prev) => ({
                                            ...prev,
                                            // Elegir uno reemplaza lo que hubiera; volver a tocarlo lo deja sin área.
                                            areaShiftAssignments: isSelected ? [] : [{ areaId: aId, shiftIds: [String(shift._id)], ...(sedeFila ? { sedeId: sedeFila } : {}) }],
                                            // La sede de la fila fija la del contrato (la principal, si es la fila sin sede de un área con varias). Ver `sedeFijadaPorArea`.
                                            ...(!isSelected && sedeParaGuardar(project?.areasConfig as any, aId, sedeFila, sedePrincipalProyecto) ? { sede_id: String(sedeParaGuardar(project?.areasConfig as any, aId, sedeFila, sedePrincipalProyecto)) } : {}),
                                            /*
                                              ELEGIR UN TURNO COMPLETA EL HORARIO DEL CONTRATO con el de ese turno.

                                              Antes eran independientes y el horario se cargaba a mano, con los turnos
                                              filtrados por él: había que saber a qué hora entra cada turno para que
                                              apareciera. Ahora manda el turno, que es el dato que se conoce, y el
                                              horario queda editable abajo para cuando esta persona entra o sale a otra
                                              hora. Al DESELECCIONARLO no se toca: borrar el horario de un contrato
                                              porque se destildó un turno sería perder un dato que nadie pidió cambiar.
                                            */
                                            // Salvo que tuviera un horario PROPIO (distinto del default del turno que tenía): ése se conserva.
                                            ...(isSelected
                                              ? {}
                                              : horarioAlElegirTurno({
                                                  horaInicio: prev.hora_inicio,
                                                  horaFin: prev.hora_fin,
                                                  turnoAnterior: (() => {
                                                    const anterior = allShifts.find((sh) => String(sh._id) === String(prev.areaShiftAssignments[0]?.shiftIds?.[0]));
                                                    return anterior ? conHorarioDelProyecto(anterior, project as any, sedeDe((prev.areaShiftAssignments[0] as any)?.sedeId) ?? sedePrincipalProyecto ?? null) : null;
                                                  })(),
                                                  turnoNuevo: shiftEnSede,
                                                }) || {}),
                                          }));
                                        }}
                                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-all ${yaNoVale ? 'border-red-400 bg-red-50 text-red-700 dark:border-red-700 dark:bg-red-900/20 dark:text-red-300' : isSelected ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-600 dark:bg-blue-900/20 dark:text-blue-300' : 'border-gray-200 bg-white text-gray-600 hover:border-blue-300 dark:border-gray-700 dark:bg-gray-800/50 dark:text-gray-300 dark:hover:border-blue-600'}`}
                                        title={yaNoVale ? `${shift.name}: ya no vale en esta sede (se cambió en Turnos). Tocá para quitarlo.` : isSelected ? `${shift.name} (tocá para quitarlo)` : shift.name}
                                      >
                                        <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${isSelected ? 'border-blue-600' : 'border-gray-300 dark:border-gray-600'}`}>{isSelected && <span className="h-2 w-2 rounded-full bg-blue-600" />}</span>
                                        <span className="min-w-0">
                                          <span className="block truncate text-sm font-medium">{shift.name}</span>
                                          {yaNoVale && <span className="block text-[10px] font-bold text-red-600 dark:text-red-400">Ya no vale en esta sede</span>}
                                          {/* Horario y días en que corre: con eso se elige el turno, no sólo con el nombre. */}
                                          {(horario || dias) && <span className="block text-[10px] text-gray-400">{[horario, dias].filter(Boolean).join(' · ')}</span>}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                                {/* Elegido el turno, acá mismo se dice cómo trabaja en él. */}
                                {isAreaActive && <div className="px-4 pb-3">{panelComoTrabaja('Cómo trabaja en este turno')}</div>}
                              </>
                            )}
                          </div>
                        );
                      })];
                    })()}
                  </div>

                  {/*
                    LO ELEGIDO, EN UN BADGE, FUERA DE LA LISTA.

                    Con las áreas cerradas la elección se ve en el encabezado de UNA de ellas, y hay que
                    acordarse de cuál para encontrarla. Acá abajo queda siempre en el mismo lugar, se lee
                    sin abrir nada y trae el área además del turno —que es el par que importa—. La ✕ lo
                    saca sin tener que volver a entrar al área para destildarlo.

                    Es una lista y no un solo badge por los contratos viejos con varias áreas guardadas:
                    se muestran todas, y cada una se puede sacar por separado.
                  */}
                  {wizardData.areaShiftAssignments.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 ml-1">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Elegido</span>
                      {wizardData.areaShiftAssignments.flatMap((a) =>
                        a.shiftIds.map((sid) => {
                          const areaNombre = allAreas.find((ar) => String(ar._id) === String(a.areaId))?.name || a.areaId;
                          const turnoNombre = allShifts.find((sh) => String(sh._id) === String(sid))?.name || sid;
                          const sedeNombre = a.pendienteSede ? 'falta elegir sede' : nombreDeSedeId(sedeDe(a.sedeId));
                          const texto = sedeNombre ? `${areaNombre} · ${sedeNombre} · ${turnoNombre}` : `${areaNombre} · ${turnoNombre}`;
                          return (
                            <span key={`${a.areaId}-${sid}`} className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800">
                              {texto}
                              <button
                                type="button"
                                title={`Quitar ${texto}`}
                                onClick={() =>
                                  setWizardData((prev) => ({
                                    ...prev,
                                    areaShiftAssignments: prev.areaShiftAssignments.map((x) => (x.areaId === a.areaId ? { ...x, shiftIds: x.shiftIds.filter((s) => s !== sid) } : x)).filter((x) => x.shiftIds.length > 0),
                                  }))
                                }
                                className="rounded-full hover:bg-blue-200 dark:hover:bg-blue-800/60 p-0.5"
                              >
                                <FontAwesomeIcon icon={faXmark} className="h-2.5 w-2.5" />
                              </button>
                            </span>
                          );
                        }),
                      )}
                    </div>
                  )}

                  {wizardData.areaShiftAssignments.length === 0 && (project?.areasConfig || []).length > 0 && <p className="text-[11px] text-amber-500 dark:text-amber-400 ml-1">⚠ Elegí el área y el turno donde va a trabajar.</p>}

                  {/* Sin áreas configuradas no hay turno al que pertenecer: va sola, para poder cargarla igual. */}
                  {(project?.areasConfig || []).length === 0 && panelComoTrabaja('Cómo trabaja')}
                </div>

                {/* Con un tipo de Servicios no hay convenio ni categoría: ver `esServicios`. */}
                {!esServicios && (
                  <>
                    {/*
                  CONVENIO — es un FILTRO, no un dato del contrato.

                  Replica el flujo de ARCA (convenio → categoría) sin cambiar el modelo: no se
                  guarda, no viaja en el payload y no toca el TXT. Está acá porque el encuadre lo
                  terminaba decidiendo quien cargó las categorías de la función Frame, y así había
                  convenios habilitados por ARCA que no se podían usar.
                */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Convenio (CCT)</label>
                      <select className="input-field w-full" value={convenioFiltro} onChange={(e) => cambiarConvenioFiltro(e.target.value)} disabled={!wizardData.empresaContratoId || conveniosDisponibles.length === 0}>
                        <option value="">{conveniosAcotadosPorProyecto ? 'Todos los convenios del proyecto' : 'Todos los convenios de la empleadora'}</option>
                        {conveniosDisponibles.map((c) => (
                          <option key={c.externalId} value={c.externalId}>
                            {c.externalId}
                            {c.name ? ` — ${c.name}` : ''} ({c.cantidadCategorias}){c.registrado ? '' : ' · no registrado en ARCA'}
                          </option>
                        ))}
                      </select>
                      {!wizardData.empresaContratoId ? <p className="text-[11px] text-gray-500 dark:text-gray-400 ml-1">Elegí primero la empresa contratante.</p> : conveniosDisponibles.length === 0 ? <p className="text-[11px] text-amber-700 dark:text-amber-400 ml-1">La empleadora no tiene convenios registrados. Cargalos en Empresas → ARCA.</p> : <p className="text-[11px] text-gray-500 dark:text-gray-400 ml-1">Filtra las categorías. No se guarda: ARCA lo deduce de la categoría.</p>}
                    </div>

                    <div className="space-y-1.5">
                      {/* Alto fijo, igual que el rótulo de «Tipo de contrato»: es lo que mantiene
                      los dos desplegables alineados aunque el de al lado muestre un badge. */}
                      <div className="h-6 flex items-center ml-1">
                        <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest">
                          Categoría <span className="text-red-500">*</span>
                        </label>
                      </div>
                      <SelectorCategoria
                        opciones={availableCategoriasSat as any[]}
                        valor={wizardData.categoria_sat_id}
                        onChange={(id) => {
                          setAvisoConvenio('');
                          setWizardData((prev) => ({ ...prev, categoria_sat_id: id }));
                        }}
                        valoraciones={valoraciones}
                        valoracionQueRige={valoracionProyectoId}
                      />
                      {/*
                    EL NIVEL DE LA CATEGORÍA ELEGIDA, CON SU COLOR, Y SI COINCIDE CON EL DEL PROYECTO.

                    Es la comparación que decide si el encuadre corresponde, y estaba a medias: el
                    proyecto muestra su tag en el encabezado del alta y la categoría no mostraba
                    ninguno, así que había que acordarse de memoria de cuál era cuál. Se dice también
                    con palabras: Oro y Plata, en chico, se parecen demasiado.
                  */}
                      {(() => {
                        if (!wizardData.categoria_sat_id) return null;
                        const elegida = availableCategoriasSat.find((c: any) => String(c.id) === String(wizardData.categoria_sat_id));
                        if (!elegida) return null;
                        const idsCat = valoracionesDeCategoria(elegida);
                        const vs = valoraciones.filter((x) => idsCat.includes(String(x._id)));
                        if (vs.length === 0) return <p className="ml-1 mt-1.5 text-[11px] text-gray-500 dark:text-gray-400">Esta categoría no tiene valoración cargada en la función.</p>;
                        const coincide = !!valoracionProyectoId && idsCat.includes(valoracionProyectoId);
                        // Varias del mismo nivel: la elegida vino por ser la primera de la lista, no por ser
                        // LA correcta. Decirlo es la diferencia entre proponer y decidir por el otro.
                        const delMismoNivel = coincide ? availableCategoriasSat.filter((c: any) => valoracionesDeCategoria(c).includes(valoracionProyectoId)).length : 0;
                        return (
                          <p className="ml-1 mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                            {vs.map((v) => (
                              <ChipValoracion key={String(v._id)} nombre={String(v.name)} color={String(v.color || '')} />
                            ))}
                            {valoracionProyectoId ? (
                              <span className={coincide ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                                {/* Cuando la función NO tiene ninguna del nivel del proyecto, la que quedó no es un
                                descuido: es lo más cercano que hay. Decirlo así evita que se lea como un error y
                                deja claro que hay que justificarlo. */}
                                {coincide
                                  ? `coincide con la valoración del proyecto${delMismoNivel > 1 ? ` · la función tiene ${delMismoNivel} de este nivel, revisá que sea la correcta` : ''}`
                                  : rolNoTieneCategoriasDeLaValoracion
                                    ? `la función no tiene categorías ${valoracionDelRol?.nombre || 'de la valoración del proyecto'}: ésta difiere`
                                    : `difiere de ${rolConValoracionPropia ? 'la valoración de este rol en el proyecto' : 'la valoración del proyecto'} (${valoracionDelRol?.nombre || 'otra'})`}
                              </span>
                            ) : (
                              <span className="text-gray-500 dark:text-gray-400">el proyecto no está valorado</span>
                            )}
                          </p>
                        );
                      })()}
                      {/* La categoría que se limpió sola tiene que decirlo acá y no descubrirse al guardar. */}
                      {avisoConvenio && <p className="text-[11px] text-amber-700 dark:text-amber-400 ml-1">{avisoConvenio}</p>}

                      {rolNoTieneCategoriasDelConvenio && <p className="text-[11px] text-amber-700 dark:text-amber-400 ml-1">La función Frame «{allRoleFrames.find((rf) => String(rf.data?.rol?.id) === String(wizardData.rol_frame_id))?.name || wizardData.rol_frame_id}» no tiene categorías de este convenio; se muestran todas las del convenio.</p>}

                      {/*
                    El filtro se dice, no se aplica en silencio: si una categoría que el operador
                    esperaba ver no está, tiene que saber por qué y qué la destraba.

                    Las dos causas van separadas porque llevan a acciones distintas: lo que oculta
                    ARCA no se puede destrabar desde acá (hay que registrar el convenio en la
                    empleadora); lo que oculta el filtro se destraba cambiando el select de arriba.
                  */}
                      {conveniosDeLaEmpleadora && (
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 ml-1">
                          {convenioFiltro ? `Solo las del convenio ${convenioFiltro}.` : `Solo las de los convenios ${conveniosAcotadosPorProyecto ? 'del proyecto' : 'de la empleadora'} (${conveniosDeLaEmpleadora.join(', ')}).`}
                          {categoriasOcultasPorConvenio > 0 ? conveniosAcotadosPorProyecto ? ` Se ocultaron ${categoriasOcultasPorConvenio} de otros convenios: no son del proyecto o ARCA no las acepta para esta empresa.` : ` Se ocultaron ${categoriasOcultasPorConvenio} de otro convenio: ARCA no las acepta para esta empresa.` : ''}
                          {ocultasPorFiltroConvenio > 0 ? ` Otras ${ocultasPorFiltroConvenio} quedaron fuera por el convenio elegido: cambiá el filtro para verlas.` : ''}
                        </p>
                      )}

                      {/*
                    LA VALORACIÓN: lo que quedó afuera, y el escape.

                    Va abajo de los avisos de convenio porque es el último filtro de la cadena, y se
                    lee en ese orden: primero lo que ARCA no acepta, después lo que no corresponde a
                    este proyecto. Nunca deja una lista vacía sin explicar — si la función no tiene
                    ninguna de esta valoración, el filtro se salta solo y lo dice.
                  */}
                      {rolNoTieneCategoriasDeLaValoracion && <p className="text-[11px] text-amber-700 dark:text-amber-400 ml-1">La función «{allRoleFrames.find((rf) => String(rf.data?.rol?.id) === String(wizardData.rol_frame_id))?.name || wizardData.rol_frame_id}» no tiene ninguna categoría de la valoración de este proyecto; se muestran todas.</p>}

                      {/* El modo permisivo, dicho: sin esto parece que el filtro no anduvo. Nueva
                      pestaña para no perder lo cargado en el formulario. */}
                      {rolSinValorar && valoracionDelRol && (
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 ml-1">
                          La función «{allRoleFrames.find((rf) => String(rf.data?.rol?.id) === String(wizardData.rol_frame_id))?.name || wizardData.rol_frame_id}» todavía no tiene categorías valoradas: se ofrecen todas, sin filtrar por la valoración {rolConValoracionPropia ? 'de este rol en el proyecto' : 'del proyecto'} ({valoracionDelRol.nombre}). Para que se ofrezca y se elija sola la de {valoracionDelRol.nombre},{' '}
                          {puedeAbrir('/roles-empresa') ? (
                            <a href="/roles-empresa" target="_blank" rel="noreferrer" className="font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 underline underline-offset-2">
                              valorala en Roles Empresa
                            </a>
                          ) : (
                            'valorala en Roles Empresa'
                          )}
                          .
                        </p>
                      )}

                      {/*
                    «VER TODAS LAS DEL CONVENIO»: abre el modal con la lista completa (ver `modalCategoriasConvenio`).
                    Sólo con un convenio elegido y una función: sin convenio no quiere decir nada, y si la
                    función no tiene ninguna categoría del convenio el desplegable ya las muestra todas.
                  */}
                      {convenioFiltro && wizardData.rol_frame_id && !rolNoTieneCategoriasDelConvenio && (
                        <div className="ml-1 mt-1">
                          <button
                            type="button"
                            onClick={() => setModalCategoriasConvenio(true)}
                            title="Todas las categorías del convenio, aunque no sean de la función Frame"
                            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 dark:border-sky-800/60 dark:bg-sky-900/20 dark:text-sky-300 dark:hover:bg-sky-900/40"
                          >
                            <FontAwesomeIcon icon={faLayerGroup} className="h-3 w-3" />
                            Ver todas las del convenio
                          </button>
                          <ModalCategorias
                            abierto={modalCategoriasConvenio}
                            onCerrar={() => setModalCategoriasConvenio(false)}
                            titulo={`Categorías del convenio ${convenioFiltro}`}
                            subtitulo={conveniosDisponibles.find((c) => c.externalId === convenioFiltro)?.name || undefined}
                            opciones={categoriasDelConvenioEntero as any[]}
                            valor={wizardData.categoria_sat_id}
                            onChange={(id) => {
                              setAvisoConvenio('');
                              setWizardData((prev) => ({ ...prev, categoria_sat_id: id }));
                            }}
                            valoraciones={valoraciones}
                            valoracionQueRige={valoracionProyectoId}
                          />
                        </div>
                      )}
                    </div>
                  </>
                )}

                {/*
                  LOS IMPORTES: los mismos cuatro que la solicitud de la app, enlazados entre sí. Se
                  carga cualquiera —jornada, semana, mes o total— y los otros se recalculan; el
                  mensual es el ancla, así que un mes completo totaliza exactamente el mensual.
                  Lo que se guarda sigue siendo el sueldo por jornada.
                */}
                <div className="md:col-span-2 space-y-4 pt-6 border-t border-gray-100 dark:border-gray-700">
                  {importeFueraDeEscalaWizard && (
                    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-900/20 dark:text-amber-200">
                      <span className="flex-1 min-w-[16rem]">
                        El importe por jornada (<b>{fmtPesos(Number(wizardData.sueldo_jornada))}</b>{approvingSolicitudId ? ', el que pidió la solicitud' : ''}) no es el de la escala vigente: {categoriaDelWizard?.data?.numeroCategoria != null ? `G${categoriaDelWizard.data.numeroCategoria}` : 'la categoría'}
                        {contratoDelWizard?.name ? ` con «${contratoDelWizard.name}»` : ''} da <b>{fmtPesos(jornadaDeLaEscalaWizard)}</b>
                        {Number(contratoDelWizard?.data?.cantidadJornadas) > 0 ? ` (bruto mensual ÷ ${Number(contratoDelWizard?.data?.cantidadJornadas)}${Number(contratoDelWizard?.data?.multiplicadorDiario) > 0 ? ` × ${Number(contratoDelWizard?.data?.multiplicadorDiario).toLocaleString('es-AR')}` : ''})` : ''}.
                      </span>
                      <button
                        type="button"
                        className="rounded-md bg-amber-600 px-3 py-1 font-semibold text-white hover:bg-amber-700"
                        onClick={() => {
                          jornadaBaseWizard.current = jornadaDeLaEscalaWizard;
                          setWizardData((prev) => ({ ...prev, sueldo_jornada: jornadaDeLaEscalaWizard }));
                        }}
                      >
                        Usar la escala
                      </button>
                    </div>
                  )}
                  <ImportesDelContrato conservarJornadaExterna className="grid grid-cols-1 md:grid-cols-2 gap-4" valorJornada={wizardData.sueldo_jornada || approvingSolicitudId ? String(wizardData.sueldo_jornada) : ''} onValorJornada={(v) => setWizardData((prev) => ({ ...prev, sueldo_jornada: Number(v) || 0 }))} mesesEq={mesesEqWizard} indeterminado={indeterminadoWizard} jornadas={Number(wizardData.cantidad_jornadas_laborales) || 0} jornadasDelTipo={Number(contratos.find((c) => c._id === wizardData.contrato_id)?.data?.cantidadJornadas) || null} diasPorSemanaDelTipo={Number(contratos.find((c) => c._id === wizardData.contrato_id)?.data?.diasPorSemana) || null} proporcionNeto={esServicios ? null : proporcionNetoDeCategoria(allCategoriasSat.find((c) => String(c.data?.id) === String(wizardData.categoria_sat_id)))} diasSemana={diasSemanaWizard} soloNeto={soloNetoWizard} estadoReferencia={nombreEstadoWizard} resumenTotal={resumenDelTotalWizard} bloqueado={importesEnCeroWizard || (!esServicios && !wizardData.categoria_sat_id)} textoBloqueado={importesEnCeroWizard ? "En 0: este tipo de contrato es un cambio de franco (el día no se paga)." : "Se habilita al elegir la categoría: el importe sale de su escala."} claseEtiqueta="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1" claseCampo="input-field w-full" claseCampoTotal="input-field w-full font-bold text-emerald-700 dark:text-emerald-300" claseAyuda="text-[11px] text-gray-500 dark:text-gray-400 ml-1" />

                  {/* Lo que se deriva de la categoría y de las jornadas: se muestra, no se carga. */}
                  <div className="space-y-1.5 pt-2 border-t border-gray-100 dark:border-gray-700">
                    <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Sueldo en mano{marcaReferencia}</label>
                    <input type="number" className="input-field w-full bg-gray-50 dark:bg-gray-900/50 cursor-not-allowed" value={wizardData.sueldo_mano} readOnly />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">
                      Sueldo en mano texto <span className="text-red-500">*</span>
                      {marcaReferencia}
                    </label>
                    <input type="text" className="input-field w-full bg-gray-50 dark:bg-gray-900/50 cursor-not-allowed" placeholder="Ej: Cincuenta mil pesos" value={wizardData.sueldo_mano_texto} readOnly />
                  </div>

                  {/*
                  LA ESCALA DEL CONVENIO NO APLICA A UN SERVICIO.

                  Sueldo diario neto, diferencia diaria, neto y bruto salen de la CATEGORÍA del
                  convenio, y un contrato de Servicios no tiene categoría —la pantalla ni siquiera la
                  ofrece, y el efecto de arriba la limpia si venía puesta—. Se mostraban igual, los
                  cuatro en cero, debajo de un importe total que sí está cargado: cuatro campos que no
                  se pueden completar y que contradicen al de arriba.

                  Se mira el TRÁMITE (`esServicios` → `constancia_cuit`) y no el nombre del estado:
                  «Pedido de Servicios» se puede renombrar desde el ABM en cualquier momento.
                */}
                  {/* Pedido de servicios: sólo el sueldo neto, como valor de referencia de la categoría. */}
                  {!esServicios && soloNetoWizard && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Sueldo neto{marcaReferencia}</label>
                      <input type="number" className="input-field w-full bg-gray-50 dark:bg-gray-900/50 cursor-not-allowed" value={wizardData.sueldo_neto} readOnly />
                      <p className="text-[11px] text-gray-500 dark:text-gray-400 ml-1">Es un valor de referencia: el sueldo neto de la escala de la categoría asignada, del sindicato y convenio elegidos.</p>
                    </div>
                  )}
                  {!esServicios && !soloNetoWizard && (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Sueldo diario neto</label>
                          <input type="number" step="0.01" className="input-field w-full bg-gray-50 dark:bg-gray-900/50 cursor-not-allowed" value={wizardData.sueldo_diario_neto} readOnly />
                        </div>
                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Diferencia diaria neto</label>
                          <input type="number" step="0.01" className="input-field w-full bg-gray-50 dark:bg-gray-900/50 cursor-not-allowed font-bold" style={{ color: wizardData.diferencia_diaria_neto < 0 ? '#ef4444' : '#22c55e' }} value={wizardData.diferencia_diaria_neto} readOnly />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-gray-100 dark:border-gray-700">
                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Sueldo bruto</label>
                          <input type="number" className="input-field w-full bg-gray-50 dark:bg-gray-900/50 cursor-not-allowed" value={wizardData.sueldo_bruto} readOnly />
                        </div>
                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Sueldo neto</label>
                          <input type="number" className="input-field w-full bg-gray-50 dark:bg-gray-900/50 cursor-not-allowed" value={wizardData.sueldo_neto} readOnly />
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* --- REEMPLAZO --- va antes del área porque define el área/turno por defecto --- */}
                <div className="md:col-span-2 space-y-3 pt-6 border-t border-gray-100 dark:border-gray-700">
                  <div className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-900/30 rounded-lg border border-gray-100 dark:border-gray-800">
                    <input
                      type="checkbox"
                      id="esReemplazo"
                      className="hidden"
                      checked={wizardData.reemplazo}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setWizardData((prev) => ({ ...prev, reemplazo: checked, empleado_id_reemplezado: checked ? prev.empleado_id_reemplezado : '', motivoReemplazoId: checked ? prev.motivoReemplazoId : '' }));
                        if (!checked) setHerenciaReemplazo(null);
                      }}
                    />
                    {/*
                      UN SWITCH, COMO «DÍAS ROTATIVOS».

                      Es un sí/no que cambia lo que muestra el formulario —abajo aparece a quién
                      reemplaza y de ahí se heredan área y turno—, y ésos en esta app son switches. El
                      checkbox cuadrado de 14px era el único del formulario y se leía como un ítem de
                      lista, no como algo que enciende otra cosa.
                    */}
                    <label htmlFor="esReemplazo" className="flex cursor-pointer select-none items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300">
                      <span className={`flex h-6 w-10 shrink-0 items-center rounded-full p-1 duration-300 ease-in-out ${wizardData.reemplazo ? 'bg-blue-500 dark:bg-blue-600' : 'bg-gray-300 dark:bg-gray-700'}`}>
                        <span className={`h-4 w-4 transform rounded-full bg-white shadow-md duration-300 ease-in-out ${wizardData.reemplazo ? 'translate-x-4' : ''}`} />
                      </span>
                      {/*
                        El período a la vista al decidir si es reemplazo (al aprobar, el de la solicitud); también en
                        «Agregar Miembro». En la misma línea, a la derecha (15/11/2026, pedido del usuario):
                        «Es reemplazo | Alta: 14/11/2026 | Baja: 15/11/2026».
                      */}
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        Es reemplazo
                        {periodoAltaBajaWizard ? (
                          <>
                            <span className="text-gray-300 dark:text-gray-600" aria-hidden="true">|</span>
                            <span className="whitespace-nowrap">
                              <span className="font-normal text-gray-400 dark:text-gray-500">Alta:</span> {periodoAltaBajaWizard.desde}
                            </span>
                            <span className="text-gray-300 dark:text-gray-600" aria-hidden="true">|</span>
                            <span className="whitespace-nowrap">
                              <span className="font-normal text-gray-400 dark:text-gray-500">Baja:</span> {periodoAltaBajaWizard.hasta}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="text-gray-300 dark:text-gray-600" aria-hidden="true">|</span>
                            <span className="text-[11px] font-normal italic text-gray-500 dark:text-gray-400">sin fechas cargadas</span>
                          </>
                        )}
                      </span>
                    </label>
                  </div>

                  {wizardData.reemplazo && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Empleado reemplazado</label>
                      {/* El reemplazo cubre el contrato entero; uno de un día va en su propio contrato (igual que en la app). */}
                      <p className="text-[11px] font-medium text-red-600 dark:text-red-400 ml-1">
                        {resumenDelTotalWizard.periodo ? (
                          <>
                            El reemplazo vale para TODO el contrato: {porDiasSueltosWizard ? `${wizardData.fechas_trabajadas.length} ${wizardData.fechas_trabajadas.length === 1 ? 'jornada' : 'jornadas'}: ` : ''}
                            {resumenDelTotalWizard.periodo}
                            {!porDiasSueltosWizard && Number(wizardData.cantidad_jornadas_laborales) > 0 ? ` (${wizardData.cantidad_jornadas_laborales} jornadas)` : ''}.
                          </>
                        ) : (
                          'El reemplazo vale para todos los días del contrato.'
                        )}{' '}
                        Si es sólo por uno de esos días, hacé un contrato aparte para ese día.
                      </p>
                      {/*
                        SE ELIGE EN UNA VENTANA CON BUSCADOR, no en un desplegable.

                        El `<select>` listaba a las sesenta personas del equipo por nombre, sin buscar
                        y sin decir qué hace cada una: con dos apellidos parecidos no había forma de
                        saber cuál era. Ver `SelectorMiembroModal`.
                      */}
                      <button type="button" onClick={() => setReemplazadoModalOpen(true)} aria-haspopup="dialog" className="input-field flex w-full items-center justify-between gap-2 py-2.5 text-left">
                        {reemplazadoElegido ? (
                          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
                            <span className="font-medium">{reemplazadoElegido.nombre}</span>
                            {reemplazadoElegido.rolFrame && reemplazadoElegido.rolFrame !== '-' && <span className="text-gray-500 dark:text-gray-400">{reemplazadoElegido.rolFrame}</span>}
                          </span>
                        ) : (
                          <span className="flex-1 text-gray-400 dark:text-gray-500">Elegí a quién reemplaza...</span>
                        )}
                        <FontAwesomeIcon icon={faSearch} className="h-3 w-3 shrink-0 text-gray-400" />
                      </button>
                    </div>
                  )}

                  {/* EL MOTIVO DEL REEMPLAZO: obligatorio cuando es reemplazo (como en la app). */}
                  {wizardData.reemplazo && (
                    <div className="space-y-1.5">
                      <label htmlFor="motivoReemplazo" className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">
                        Motivo del reemplazo {motivosReemplazo.length > 0 && <span className="text-red-500">*</span>}
                      </label>
                      <select
                        id="motivoReemplazo"
                        value={wizardData.motivoReemplazoId}
                        onChange={(e) => setWizardData((prev) => ({ ...prev, motivoReemplazoId: e.target.value }))}
                        className={`input-field w-full py-2.5 ${!wizardData.motivoReemplazoId && motivosReemplazo.length > 0 ? 'border-red-400 dark:border-red-500' : ''}`}
                      >
                        <option value="">{motivosReemplazo.length ? 'Elegí el motivo…' : 'No hay motivos cargados en Novedades'}</option>
                        {/* Un motivo guardado que ya no está activo se sigue mostrando, para no perderlo al guardar. */}
                        {wizardData.motivoReemplazoId && !motivosReemplazo.some((m) => m._id === wizardData.motivoReemplazoId) && <option value={wizardData.motivoReemplazoId}>(motivo inactivo)</option>}
                        {motivosReemplazo.map((m) => (
                          <option key={m._id} value={m._id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Aviso de la herencia: qué se copió (o por qué no se pudo) antes de mostrar las áreas. */}
                  {herenciaReemplazo && (
                    <div className={`rounded-lg border p-3 text-xs ${herenciaReemplazo.ok ? 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-300' : 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'}`}>
                      <p className="font-bold flex items-center gap-2">
                        <FontAwesomeIcon icon={herenciaReemplazo.ok ? faInfoCircle : faTriangleExclamation} />
                        {herenciaReemplazo.ok ? `Área y turno heredados de ${herenciaReemplazo.replacedName}` : `No se pudo heredar el área de ${herenciaReemplazo.replacedName}`}
                      </p>
                      <p className="mt-1 leading-normal">
                        {herenciaReemplazo.ok ? (
                          <>
                            Se preseleccionó <strong>{herenciaReemplazo.detalle}</strong>. Si necesitás otra cosa, cambiala más arriba, en Asignación por Área y Turno.
                          </>
                        ) : (
                          herenciaReemplazo.detalle
                        )}
                      </p>
                    </div>
                  )}
                </div>
                </div>
                </fieldset>
              </div>
            }

            {/* Step 2: Sueldo */}

            {/*
              Acá estaba el paso «Extras»: sede y observaciones. Se sacó. La sede se configura en el
              proyecto y se toma de ahí (ver `initialSedeId`); las observaciones no se piden más. Las
              que ya tenga un contrato no se borran: viajan tal cual en `wizardData`.
            */}

            {/*
              APROBANDO UNA SOLICITUD: qué decirle a quien la pidió.

              Va acá abajo, pegado a GUARDAR, porque se escribe al final: recién después de corregir
              el alta se sabe qué hubo que corregir. Los cambios los lista el server solo comparando
              la solicitud con lo que se guarda; esto es lo que un diff no puede explicar.
            */}
            {approvingSolicitudId && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 dark:border-blue-900 dark:bg-blue-950/20">
                {/* La explicación va detrás de la «i»: el recuadro queda en rótulo y campo. */}
                <div className="flex items-center gap-2">
                  <label htmlFor="comentario-revision" className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300">
                    <FontAwesomeIcon icon={faCommentDots} className="h-3.5 w-3.5" />
                    Comentario para quien pidió el alta
                  </label>
                  <button type="button" onClick={() => setShowComentarioInfo(true)} aria-label="Para qué sirve el comentario" className="shrink-0 text-blue-500 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-200">
                    <FontAwesomeIcon icon={faInfoCircle} className="h-3.5 w-3.5" />
                  </button>
                </div>
                <textarea id="comentario-revision" value={comentarioRevision} onChange={(e) => setComentarioRevision(e.target.value)} rows={3} maxLength={2000} placeholder="Ej: la fecha de baja tenía que ser el último día del rodaje, no el primero." className="mt-2 w-full resize-y rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-blue-900 dark:bg-gray-900 dark:text-white" />
              </div>
            )}
          </div>
        </div>
      </Modal>
    </>
  );

  const modalesSueltos = (
    <>
      {/*
    FILTRO DE TRÁMITE — ventana aparte, como «Filtros avanzados».

    Elegir entre ARCA y Servicios es una decisión de filtrado, no un campo del contrato: metida
    en el formulario competía visualmente con lo que sí se está cargando y desalineaba la fila.
    Acá tiene lugar para mostrarse con los badges de color de verdad —que en una ventana de
    filtros ayudan a reconocerlos, mientras que en el medio del formulario distraían—.
  */}
      <Modal
        isOpen={filtroTramiteOpen}
        onClose={() => setFiltroTramiteOpen(false)}
        title="Filtrar tipos de contrato"
        subtitle="Por el trámite que declaran ante ARCA"
        size="sm"
        zIndex={120}
        footer={
          <div className="flex items-center justify-between w-full gap-3">
            <button
              type="button"
              onClick={() => {
                setFiltroTramite('');
                setFiltroTramiteOpen(false);
              }}
              className="btn-secondary"
            >
              Ver todos
            </button>
            <button type="button" onClick={() => setFiltroTramiteOpen(false)} className="btn-primary">
              Cerrar
            </button>
          </div>
        }
      >
        <div className="space-y-2">
          {impositivosDelAbm.map((e) => {
            const tipo = e.data?.tipoImpositivo;
            if (!esTipoImpositivo(tipo)) return null;
            const activo = filtroTramite === tipo;
            const cuantos = contratos.filter((c) => tramitePorContrato.get(c._id) === tipo).length;
            return (
              <button
                key={e._id}
                type="button"
                onClick={() => {
                  setFiltroTramite(activo ? '' : tipo);
                  setFiltroTramiteOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-3 p-3 rounded-lg border text-left transition-colors ${activo ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 ring-2 ring-blue-500/20' : 'border-gray-200 dark:border-gray-700 hover:border-blue-400 dark:hover:border-blue-600'}`}
              >
                <EstadoBadge name={e.name} />
                {/* Cuántos tipos de contrato quedan de cada lado: evita elegir un filtro que deja
                la lista vacía y después no entender por qué no hay nada para seleccionar. */}
                <span className="text-[11px] text-gray-500 dark:text-gray-400 whitespace-nowrap">{cuantos === 1 ? '1 tipo' : `${cuantos} tipos`}</span>
              </button>
            );
          })}
          <p className="text-[11px] text-gray-500 dark:text-gray-400 pt-1">El filtro solo acota la lista de tipos de contrato. No cambia nada de lo que se guarda.</p>
        </div>
      </Modal>

      {areaTurnoDe && project && (
        <AreaTurnoDeOtroProyectoModal
          project={project}
          persona={{ _id: areaTurnoDe._id, nombre: `${areaTurnoDe.firstName || ''} ${areaTurnoDe.lastName || ''}`.trim() || areaTurnoDe.email }}
          contrato={(areaTurnoDe as any).contratoEnOtroProyecto || {}}
          asignaciones={teamConfig.find((c) => c.userId === areaTurnoDe._id)?.areaShiftAssignments || []}
          areas={allAreas as any}
          turnos={allShifts as any}
          sedes={allSedes.map((x: any) => ({ id: Number(x.data?.id), nombre: String(x.data?.nombre || x.name || '') })).filter((x) => x.id)}
          onClose={() => setAreaTurnoDe(null)}
          onCrearContrato={() => {
            const id = areaTurnoDe._id;
            setAreaTurnoDe(null);
            void handleOpenWizard(id);
          }}
          onGuardado={async () => {
            setAreaTurnoDe(null);
            const updatedProject = await projectsAPI.getProject(projectId!, { team: 'ids' });
            setProject(updatedProject);
            setTeamConfig(updatedProject.teamConfig || []);
            sweetAlert.success('Listo', 'Se guardó el área y turno en este proyecto.');
          }}
        />
      )}

      {/* Modal de detalle del empleado: contratos del proyecto + descargas */}
      <EmployeeContractsModal
        isOpen={!!selectedMemberForDetail}
        onClose={() => setSelectedMemberForDetail(null)}
        user={selectedMemberForDetail}
        projectId={projectId || ''}
        contratoFrames={contratoFrames}
        releases={releases}
        contratoEmpresas={contratoEmpresas}
        releaseEmpresas={releaseEmpresas}
        onEdit={(u, contract, contractIndex) => {
          setSelectedMemberForDetail(null);
          handleOpenScheduleModal(u, contract, contractIndex);
        }}
        onDelete={(id) => {
          setSelectedMemberForDetail(null);
          handleRemoveUser(id);
        }}
        onUploadAltaDocumento={handleUploadAltaDocumento}
        onIrAlProyectoDelContrato={(otroProyectoId, u) => {
          setSelectedMemberForDetail(null);
          navigate(`/projects/${otroProyectoId}/team`, { state: { abrirContratosDe: u._id } });
        }}
      />

      {/* Info: por qué no se puede guardar el miembro si el proyecto no tiene áreas */}
      <InfoModal
        isOpen={showSinAreasInfo}
        onClose={() => setShowSinAreasInfo(false)}
        title="El proyecto no tiene áreas configuradas"
        subtitle="Por qué no podés guardar los cambios del miembro"
        size="sm"
        zIndex={100}
        actions={[
          {
            label: 'Ir a Editar Proyecto',
            onClick: () => {
              setShowSinAreasInfo(false);
              navigate(`/projects/${projectId}`, { state: { openEdit: true } });
            },
            variant: 'primary',
          },
          { label: 'Entendido', onClick: () => setShowSinAreasInfo(false), variant: 'secondary' },
        ]}
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
            La <strong>asignación por área y turno es obligatoria</strong> para guardar un miembro. Si el proyecto no tiene áreas, no hay nada para seleccionar y cualquier cambio del miembro (sueldo, contrato, extras) queda bloqueado.
          </p>
          <ul className="space-y-3">
            <li className="flex items-start gap-3">
              <div className="mt-1.5 w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
              <span className="text-sm text-gray-700 dark:text-gray-300">
                Entrá a <strong>Editar Proyecto → Configuración por Área</strong> y agregá al menos un área con sus turnos.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <div className="mt-1.5 w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
              <span className="text-sm text-gray-700 dark:text-gray-300">Volvé al equipo y configurá el miembro: ya vas a poder elegir área y turno, y guardar.</span>
            </li>
            <li className="flex items-start gap-3">
              <div className="mt-1.5 w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
              <span className="text-sm text-gray-700 dark:text-gray-300">Sin áreas, además, los usuarios no pueden cargar su área y los supervisores no pueden informar novedades sobre ellos.</span>
            </li>
          </ul>
        </div>
      </InfoModal>

      {/* Info: de dónde sale el Estado del contrato (Agregar/Configurar miembro) */}
      <InfoModal isOpen={showComentarioInfo} onClose={() => setShowComentarioInfo(false)} title="Comentario para quien pidió el alta" size="sm" zIndex={120} actions={[{ label: 'Entendido', onClick: () => setShowComentarioInfo(false), variant: 'primary' }]}>
        <div className="space-y-3 text-sm leading-relaxed text-gray-600 dark:text-gray-400">
          <p>Lo va a leer en la app quien pidió el alta, junto con los campos que le hayas cambiado.</p>
          <p>Contale qué corregiste y cómo cargarlo la próxima vez.</p>
          <p>Es opcional.</p>
        </div>
      </InfoModal>
      <InfoModal isOpen={showEstadoInfo} onClose={() => setShowEstadoInfo(false)} title="Estado del contrato" subtitle="De dónde sale y dónde se configura" size="sm" zIndex={120} actions={[{ label: 'Entendido', onClick: () => setShowEstadoInfo(false), variant: 'primary' }]}>
        <div className="space-y-4">
          <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
            El Estado se resuelve solo, a partir del <strong>Tipo de Contrato</strong> elegido: si tiene un Estado impositivo vinculado (por ejemplo "Pedido de ARCA" o "Pedido de Servicios"), se muestra acá. Si no tiene ninguno, no hay nada para mostrar.
          </p>
          <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
            Los Estados (nombre, color, y a qué Tipos de Contrato están vinculados) se configuran en{' '}
            <LinkSiPuede sinPermiso="texto" to="/contratos?tab=states" target="_blank" className="font-semibold text-blue-600 dark:text-blue-400 hover:underline">
              Contratos → Estados de Contratos
            </LinkSiPuede>
            .
          </p>
        </div>
      </InfoModal>

      {/* Info: de dónde salen las empresas del contrato y del release */}
      <InfoModal isOpen={showEmpresasInfo} onClose={() => setShowEmpresasInfo(false)} title="Empresa del Contrato y del Release" subtitle="Por qué aparecen esas empresas y dónde se eligen" size="sm" zIndex={120} actions={[{ label: 'Entendido', onClick: () => setShowEmpresasInfo(false), variant: 'primary' }]}>
        <div className="space-y-4">
          <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
            Las dos listas salen de <strong>este proyecto</strong>: son las empresas que tiene configuradas para contratar y para firmar el release. Por eso acá no aparecen todas las del sistema, sino las que el proyecto habilitó.
          </p>
          <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
            Si ves <strong>una sola</strong>, es porque el proyecto definió una sola para ese uso: queda elegida y no hay nada que decidir. Con el proyecto sin ninguna configurada se ofrecen todas, que es lo único que permite generar el documento.
          </p>
          <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
            Se cambian en{' '}
            <Link to={`/projects/${projectId}`} target="_blank" className="font-semibold text-blue-600 dark:text-blue-400 hover:underline">
              el proyecto → Editar
            </Link>
            , en Empresa del contrato y Empresa del release.
          </p>
        </div>
      </InfoModal>

      {/* Info: qué significa el número entre paréntesis en Área/Turno Coordinada */}
      <InfoModal isOpen={openCoordCountInfo} onClose={() => setOpenCoordCountInfo(false)} title="Personas supervisadas por área y turno" subtitle="Qué significa el número entre paréntesis" size="sm" zIndex={100} actions={[{ label: 'Entendido', onClick: () => setOpenCoordCountInfo(false), variant: 'primary' }]}>
        <div className="space-y-4">
          <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
            El número al lado de cada turno es la cantidad de <strong>usuarios activos y con contrato vigente</strong> asignados a esa combinación exacta de área y turno, o sea a quiénes supervisa esa persona en ese horario.
          </p>
          <ul className="space-y-3">
            <li className="flex items-start gap-3">
              <div className="mt-1.5 w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
              <span className="text-sm text-gray-700 dark:text-gray-300">
                <strong>Estado activo</strong>: el usuario figura como ACTIVO. <strong>Contrato vigente</strong>: su contrato no tiene fecha de baja, o la baja es de hoy en adelante. Quien no cumple las dos cosas no suma.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <div className="mt-1.5 w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
              <span className="text-sm text-gray-700 dark:text-gray-300">
                Haciendo <strong>click en el turno</strong> se abre el detalle de esas personas con su estado, estado de contrato y alta/baja. Las que no cumplen aparecen al final, en <strong>"No suman al total"</strong>.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <div className="mt-1.5 w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
              <span className="text-sm text-gray-700 dark:text-gray-300">
                Cada turno cuenta el <strong>área y el horario exactos</strong>. El número al lado del <strong>área</strong> es el total de esos horarios contando a cada <strong>persona una sola vez</strong>: quien está asignado a dos turnos de la misma área suma uno, no dos.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <div className="mt-1.5 w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
              <span className="text-sm text-gray-700 dark:text-gray-300">
                El <strong>supervisor se incluye a sí mismo</strong> si además pertenece a esa área y turno.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <div className="mt-1.5 w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
              <span className="text-sm text-gray-700 dark:text-gray-300">
                Se calcula sobre <strong>todo el equipo del proyecto</strong>, no solo sobre la página que estás viendo, y se actualiza cuando cambian las asignaciones de los miembros.
              </span>
            </li>
          </ul>
        </div>
      </InfoModal>
    </>
  );

  /*
    EN MODO «SÓLO APROBACIÓN» NO SE DIBUJA LA PANTALLA, sólo sus modales.

    El velo tapa el rato entre el click y el wizard: hay que traer el proyecto, el equipo y la ficha
    completa de la persona, y sin nada en pantalla el botón parece no haber hecho nada.
  */
  if (soloAprobacion)
    return (
      <>
        {!selectedUserForWizard && (
          <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/40">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/30 border-t-white" />
          </div>
        )}
        {modalesDelProyecto}
        {modalesSueltos}
      </>
    );

  return (
    <PageLayout
      title="Gestionar Equipo"
      titleBadge={tagValoracion}
      itemCount={displayedCount}
      subtitle="Agrega o quita miembros del equipo"
      onBack={() => navigate(-1)}
      faIcon={{ icon: faUsers }}
      clientMiniAvatar={
        project
          ? {
              label: displayedClientName,
              fallback: displayedClientName.charAt(0).toUpperCase(),
              src: client?.logo,
            }
          : undefined
      }
      badge={project ? { text: project.name, variant: 'default' } : undefined}
      badgeSecondary={sedeName ? { text: sedeName, variant: 'default' } : undefined}
      infoModal={{
        isOpen: openInfo,
        onOpen: () => setOpenInfo(true),
        onClose: () => setOpenInfo(false),
        title: helpEntry?.title || 'Información',
        content: helpEntry?.content,
      }}
      modal={
        openCoordinadoresInfo
          ? {
              isOpen: true,
              onClose: () => setOpenCoordinadoresInfo(false),
              title: 'Asignación de Supervisores',
              content: <p className="text-gray-600 dark:text-gray-300">Asigna un supervisor designado para cada combinación de Área y Turno del proyecto. Todas las combinaciones deben estar cubiertas.</p>,
            }
          : undefined
      }
      headerActions={
        <div className="flex items-center gap-2">
          <button onClick={() => setShowAddModal(true)} title="Agregar miembro" aria-label="Agregar miembro" className="inline-flex items-center gap-2 px-2 py-2 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700">
            <FontAwesomeIcon icon={faPlus} />
          </button>
          {/* Atajo a Contratos → Gestión de Contratos, ya filtrado por este proyecto. */}
          {puedeAbrir(RUTA_TRAMITE_IMPOSITIVO) && (
            <button onClick={() => navigate(`${RUTA_TRAMITE_IMPOSITIVO}?projectId=${projectId}`)} title="Trámite impositivo de los contratos de este proyecto" className="px-4 py-2 rounded border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors flex items-center gap-2 text-sm">
              <FontAwesomeIcon icon={faFileContract} />
              <span className="hidden lg:block whitespace-nowrap">Gestión masiva de Contratos</span>
            </button>
          )}
        </div>
      }
    >
      {/* Loading state */}
      {loading ? (
        <div className="flex justify-center items-center py-20">
          <LoadingSpinner message="Cargando equipo..." />
        </div>
      ) : project ? (
        // Lo de adentro de las pestañas se pega DEBAJO de la barra de pestañas, no debajo del encabezado de la página:
        // los títulos de columna de la grilla del plan de vacaciones se metían detrás de «Equipo | Supervisores…»
        // (12/12/2026). La barra misma lee `--wp-sticky-top-pagina`, así que no se corre.
        <div className="flex flex-col gap-6" style={altoBarraTabs ? ({ '--wp-sticky-top': `calc(var(--wp-sticky-top-pagina, 144px) + ${altoBarraTabs}px)` } as React.CSSProperties) : undefined}>
          {/* TABS */}
          <div ref={barraTabsRef} className="sticky top-[var(--wp-sticky-top-pagina,144px)] pb-1 pt-3 z-[40] bg-[#f3f4f6] dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 flex items-center justify-between shadow-sm lg:shadow-none hover:shadow-md transition-shadow">
            <div className="flex items-center gap-1 overflow-x-auto custom-scrollbar flex-nowrap">
              <button onClick={() => setActiveTab('equipo')} className={`px-4 py-2.5 text-sm font-semibold transition-colors border-b-2 flex items-center gap-2 whitespace-nowrap ${activeTab === 'equipo' ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'}`}>
                <FontAwesomeIcon icon={faUsers} className="text-xs" />
                Equipo ({teamTotal})
              </button>
              <button onClick={() => setActiveTab('coordinadores')} className={`px-4 py-2.5 text-sm font-semibold transition-colors border-b-2 flex items-center gap-2 whitespace-nowrap ${activeTab === 'coordinadores' ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'}`}>
                <FontAwesomeIcon icon={faUserTie} className="text-xs" />
                Supervisores ({coordinadoresCount})
                <span
                  role="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenCoordinadoresInfo(true);
                  }}
                  className={`ml-1.5 text-gray-400 hover:text-blue-500 transition-colors cursor-pointer ${activeTab === 'coordinadores' ? 'text-blue-400' : ''}`}
                  title="Información de asignación"
                >
                  <FontAwesomeIcon icon={faInfoCircle} className="h-3.5 w-3.5" />
                </span>
              </button>
              <button onClick={() => setActiveTab('jerarquia')} className={`px-4 py-2.5 text-sm font-semibold transition-colors border-b-2 flex items-center gap-2 whitespace-nowrap ${activeTab === 'jerarquia' ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'}`}>
                <FontAwesomeIcon icon={faSitemap} className="text-xs" />
                Jerarquía
              </button>
              <button onClick={() => setActiveTab('solicitudes')} className={`px-4 py-2.5 text-sm font-semibold transition-colors border-b-2 flex items-center gap-2 whitespace-nowrap ${activeTab === 'solicitudes' ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'}`}>
                <FontAwesomeIcon icon={faClipboardList} className="text-xs" />
                Solicitudes
                {solicitudesCount > 0 && <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] text-[10px] font-bold rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 px-1">{solicitudesCount}</span>}
              </button>
              {/* El plan de vacaciones de este proyecto: el coordinador aprueba desde acá (es adonde llega su aviso). */}
              <button onClick={() => setActiveTab('vacaciones')} className={`px-4 py-2.5 text-sm font-semibold transition-colors border-b-2 flex items-center gap-2 whitespace-nowrap ${activeTab === 'vacaciones' ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'}`}>
                <FontAwesomeIcon icon={faUmbrellaBeach} className="text-xs" />
                Vacaciones
              </button>
            </div>
            {/* The right side portal target */}
            <div id="tab-actions-portal" className="shrink-0 mb-1 lg:mb-0"></div>
          </div>

          {/* Tab Content */}
          <div className="mt-0">
            {activeTab === 'equipo' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row gap-4 items-start justify-between">
                  <div className="flex-1 w-full">
                    <SearchAndFilters
                      searchTerm={searchTermTeam}
                      onSearchChange={setSearchTermTeam}
                      searchPlaceholder="Buscar en equipo actual..."
                      radioFilters={[
                        {
                          label: 'Estado de usuarios',
                          value: filterUserStatus,
                          onChange: setFilterUserStatus,
                          options: [
                            { label: 'Usuarios Activos', value: 'active' },
                            { label: 'Usuarios Inactivos', value: 'inactive' },
                            { label: 'Todos los usuarios', value: '' },
                          ],
                        },
                        {
                          label: 'Contratos',
                          value: filterVigencia,
                          onChange: setFilterVigencia,
                          options: [
                            { label: 'Vigentes', value: 'vigente' },
                            { label: 'No Vigentes', value: 'novigente' },
                            // Pruebas por vencer (29/11/2026): el contrato que rige es el «a prueba» y la prueba no terminó.
                            ...(configEscalera && pruebasPrendidas(configEscalera) ? [{ label: 'En período de prueba', value: 'prueba' }] : []),
                            { label: 'Todos los contratos', value: '' },
                          ],
                        },
                      ]}
                      selectFilters={[
                        {
                          label: 'Rol/es',
                          value: filterRolMobile,
                          onChange: setFilterRolMobile,
                          placeholder: 'Todos',
                          options: MOBILE_ROLE_OPTIONS,
                          enModal: true,
                        },
                        {
                          label: 'Tipo de contrato',
                          value: filterTipoContrato,
                          onChange: setFilterTipoContrato,
                          placeholder: 'Todos los tipos',
                          enModal: true,
                          options: contratoFrames.filter(plantillaActivaParaFiltrar).map((cf) => ({ value: cf.name, label: cf.name })),
                        },
                        {
                          label: 'Área / Turno',
                          value: filterAreaTurno,
                          onChange: setFilterAreaTurno,
                          placeholder: 'Todas las áreas/turnos',
                          enModal: true,
                          options: [{ value: '__none__', label: 'Sin área/turno' }, ...areaTurnoOptions],
                        },
                        {
                          label: 'Estado de contrato',
                          value: filterEstadoContrato,
                          onChange: setFilterEstadoContrato,
                          placeholder: 'Todos los estados',
                          enModal: true,
                          options: estadoContratoOptions,
                          renderOption: (opt) => <EstadoBadge name={opt.label} />,
                        },
                        {
                          label: 'Reemplazo',
                          value: filterReemplazo,
                          onChange: setFilterReemplazo,
                          placeholder: 'Con y sin reemplazo',
                          options: [
                            { value: 'con', label: 'Con reemplazo' },
                            { value: 'sin', label: 'Sin reemplazo' },
                          ],
                        },
                      ]}
                    />
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button onClick={() => setViewMode('cards')} className={`px-3 py-2 rounded-md transition-all border dark:border-gray-700 ${effectiveViewMode === 'cards' ? 'bg-blue-500 text-white shadow-sm border-blue-500' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'}`} title="Vista de tarjetas">
                      <FontAwesomeIcon icon={faGrip} className="h-4 w-4" />
                    </button>
                    <button onClick={() => setViewMode('table')} className={`px-3 py-2 rounded-md transition-all border dark:border-gray-700 ${effectiveViewMode === 'table' ? 'bg-blue-500 text-white shadow-sm border-blue-500' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'}`} title="Vista de tabla">
                      <FontAwesomeIcon icon={faTable} className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Sin áreas en el proyecto no se puede guardar ningún cambio de miembro (área/turno es obligatorio). */}
                {(project?.areasConfig || []).length === 0 && (
                  <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 p-4 rounded-xl space-y-1.5 animate-in fade-in slide-in-from-top-2 duration-300">
                    <p className="text-red-800 dark:text-red-400 font-bold flex items-center gap-2 text-sm">
                      <FontAwesomeIcon icon={faTriangleExclamation} />
                      El proyecto no tiene áreas asignadas
                    </p>
                    <p className="text-red-700 dark:text-red-500 text-xs leading-normal">La asignación por área y turno es obligatoria: hasta que el proyecto tenga al menos un área, no vas a poder configurar ni editar a los miembros del equipo.</p>
                    <div className="flex items-center gap-3 pt-1">
                      <button type="button" onClick={() => navigate(`/projects/${projectId}`, { state: { openEdit: true } })} className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400 hover:underline" title="Ir a Editar Proyecto para agregar áreas">
                        <FontAwesomeIcon icon={faLayerGroup} className="h-3 w-3" />
                        Editar proyecto para agregar áreas
                      </button>
                      <button type="button" onClick={() => setShowSinAreasInfo(true)} className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700/80 dark:text-red-400/80 hover:underline" title="Qué implica que el proyecto no tenga áreas">
                        <FontAwesomeIcon icon={faInfoCircle} className="h-3 w-3" />
                        Más información
                      </button>
                    </div>
                  </div>
                )}

                {!hasMobileCoordinator && teamMembers.length > 0 && (
                  <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 p-4 rounded-xl space-y-1.5 animate-in fade-in slide-in-from-top-2 duration-300">
                    <p className="text-amber-800 dark:text-amber-400 font-bold flex items-center gap-2 text-sm">
                      <FontAwesomeIcon icon={faInfoCircle} />
                      Asignación requerida
                    </p>
                    <p className="text-amber-700 dark:text-amber-500 text-xs leading-normal">
                      Para asignar áreas y turnos hace falta que el equipo tenga a alguien con un rol que incluya <strong>«Supervisa áreas y turnos»</strong>.
                    </p>
                  </div>
                )}

                {(() => {
                  // Todos los filtros se aplican en el server (ver fetchTeamPage), así que la página
                  // que llega ya viene filtrada y la paginación muestra los resultados correlativos.
                  const rows = teamRows;
                  const hayFiltros = !!(searchTermTeam || filterUserStatus || filterRolMobile || filterVigencia || filterTipoContrato || filterAreaTurno || filterEstadoContrato || filterReemplazo);

                  // Orden alfabético tal como lo devuelve el server (sort=name).
                  if (teamTotal === 0 && !teamFetching) {
                    return (
                      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 flex flex-col items-center justify-center h-64 text-gray-500">
                        <FontAwesomeIcon icon={faUsers} className="h-12 w-12 mb-4 opacity-10" />
                        <p className="text-base font-medium">{hayFiltros ? 'No se encontraron miembros' : 'Aún no hay miembros en el equipo'}</p>
                        <p className="text-sm mt-1">{hayFiltros ? 'Probá ajustar la búsqueda o los filtros.' : 'Usa el botón "Agregar Miembro" para comenzar.'}</p>
                      </div>
                    );
                  }

                  return effectiveViewMode === 'table' ? (
                    <div className={`bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-clip transition-opacity ${teamFetching ? 'opacity-60' : ''}`}>
                      <TablaConEncabezadoFijo todasLasFilas={todoElEquipo} tabla="w-full text-left border-separate border-spacing-0" top={altoBarraTabs ? `calc(var(--wp-sticky-top-pagina, 144px) + ${altoBarraTabs}px)` : undefined}>
                      {/*
                        `border-separate` Y NO `border-collapse`, PARA PODER FIJAR «Usuario».

                        Con el modelo colapsado los bordes no son de la celda sino de la grilla de
                        la tabla, así que no acompañan a una celda `sticky`: la columna viaja y su
                        filo se queda. Separado, cada celda pinta lo suyo y se mueve con ella —es
                        la misma configuración que usan las tablas de Contratos, que tienen tres
                        columnas fijas.
                        A cambio, el modelo separado IGNORA los bordes puestos en `<tr>`: los que
                        separan las filas pasan a las celdas (`[&>td]:border-b`), que es de donde
                        sí se dibujan.
                      */}
                        <thead>
                          <tr className="bg-gray-50 dark:bg-gray-900/50 [&>th]:border-b [&>th]:border-gray-200 dark:[&>th]:border-gray-700 text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                            {/*
                              «Usuario» fija a la izquierda: con dieciocho columnas, al llegar a
                              Contrato o Estado Impositivo ya no se sabía de quién era la fila, y
                              justamente ahí es donde se está completando.
                              El fondo va OPACO y no `dark:bg-gray-900/50` como el resto de la
                              fila: por una celda fija translúcida se ve pasar lo que scrollea.
                              `#18202f` es ese mismo gris ya mezclado sobre el fondo del panel.
                            */}
                            <th className="sticky left-0 z-[15] px-4 py-3 font-semibold bg-gray-50 dark:bg-[#18202f]"><BotonOrden columna="name" {...ordenEquipoProps}>Colaborador</BotonOrden></th>
                            {/*
                              «Último Contrato», y no «Alta / Baja».

                              Una persona puede tener varios contratos en el proyecto —la columna
                              «Contratos» dice cuántos—, así que un par de fechas sueltas no decía
                              de CUÁL eran. Estas son las del último, que es el que manda. El detalle
                              no se pierde: la celda sigue rotulando sus dos líneas con «Alta:» y
                              «Baja:».
                            */}
                            <th className="px-4 py-3 font-semibold whitespace-nowrap"><BotonOrden columna="ultimoContrato" {...ordenEquipoProps}>Último Contrato</BotonOrden></th>
                            <th className="px-4 py-3 font-semibold text-left"><BotonOrden columna="contratosProyecto" {...ordenEquipoProps}>Contratos</BotonOrden></th>
                            <th className="px-4 py-3 font-semibold"><BotonOrden columna="roles" {...ordenEquipoProps}>Rol/es</BotonOrden></th>
                            <th className="px-4 py-3 font-semibold"><BotonOrden columna="rolEmpresa" {...ordenEquipoProps}>Rol/es Empresa</BotonOrden></th>
                            <th className="px-4 py-3 font-semibold"><BotonOrden columna="estado" {...ordenEquipoProps}>Estado</BotonOrden></th>
                            <th className="px-4 py-3 font-semibold">Área / Turno</th>
                            <th className="px-4 py-3 font-semibold text-amber-600 dark:text-amber-400">
                              <span className="inline-flex items-center gap-1.5">
                                Área/Turno Supervisada
                                <button type="button" onClick={() => setOpenCoordCountInfo(true)} className="text-amber-500/70 hover:text-amber-500 transition-colors" title="Qué significa el número entre paréntesis" aria-label="Información del número de personas supervisadas">
                                  <FontAwesomeIcon icon={faInfoCircle} className="h-3.5 w-3.5" />
                                </button>
                              </span>
                            </th>
                            <th className="px-4 py-3 font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">Supervisores coordinados</th>
                            <th className="px-4 py-3 font-semibold"><BotonOrden columna="tipoContrato" {...ordenEquipoProps}>Contrato</BotonOrden></th>
                            <th className="px-4 py-3 font-semibold whitespace-nowrap"><BotonOrden columna="estadoContrato" {...ordenEquipoProps}>Estado Contrato</BotonOrden></th>
                            <th className="px-4 py-3 font-semibold whitespace-nowrap">Estado Impositivo</th>
                            <th className="px-4 py-3 font-semibold"><BotonOrden columna="reemplazo" {...ordenEquipoProps}>Reemplazo</BotonOrden></th>
                            <th className="px-4 py-3 font-semibold text-left whitespace-nowrap"><BotonOrden columna="jornadas" {...ordenEquipoProps}>Jornadas</BotonOrden></th>
                            <th className="px-4 py-3 font-semibold text-left whitespace-nowrap"><BotonOrden columna="diasPorSemana" {...ordenEquipoProps}>Días por semana</BotonOrden></th>
                            <th className="px-4 py-3 font-semibold"><BotonOrden columna="horario" {...ordenEquipoProps}>Horario</BotonOrden></th>
                            <th className="px-4 py-3 font-semibold text-left whitespace-nowrap">Horas / día</th>
                            {/* «Acciones» fija a la derecha, con su borde: los botones siempre a mano aunque la tabla esté corrida. */}
                            <th className="col-acciones px-4 py-3 font-semibold text-left bg-gray-50 dark:bg-[#18202f]">Acciones</th>
                          </tr>
                        </thead>
                        {/* Sin `divide-y`: en el modelo separado los bordes de `<tr>` no se
                            dibujan. La línea entre filas la pone cada celda (ver `renderUserRow`). */}
                        <tbody>
                          {/* Primera carga: sin filas y buscando. Con los encabezados solos la tabla parecía colgada. */}
                          {rows.length === 0 && teamFetching ? (
                            <tr>
                              <td colSpan={99} className="py-16">
                                <LoadingSpinner message="Cargando equipo..." />
                              </td>
                            </tr>
                          ) : (
                            equipoEnTabla.map((u) => renderUserRow(u))
                          )}
                        </tbody>
                      </TablaConEncabezadoFijo>
                    </div>
                  ) : (
                    rows.length === 0 && teamFetching ? (
                    <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 py-16">
                      <LoadingSpinner message="Cargando equipo..." />
                    </div>
                    ) : (
                    <div className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 transition-opacity ${teamFetching ? 'opacity-60' : ''}`}>{rows.map((u) => renderUserCard(u))}</div>
                    )
                  );
                })()}

                {/* Paginación server-side (misma lógica que Usuarios) */}
                {teamTotalPages > 1 && (
                  <div className="mt-6 flex flex-col sm:flex-row items-center justify-between border-t border-gray-200 dark:border-gray-700 pt-4 gap-4">
                    {/* Mobile */}
                    <div className="flex-1 flex justify-between sm:hidden w-full">
                      <button onClick={() => setTeamPage((p) => Math.max(p - 1, 1))} disabled={teamPage === 1} className="px-4 py-2 rounded-md border border-gray-300 dark:border-gray-600 text-sm disabled:opacity-50 disabled:cursor-not-allowed">
                        Anterior
                      </button>
                      <button onClick={() => setTeamPage((p) => Math.min(p + 1, teamTotalPages))} disabled={teamPage === teamTotalPages} className="px-4 py-2 rounded-md border border-gray-300 dark:border-gray-600 text-sm disabled:opacity-50 disabled:cursor-not-allowed">
                        Siguiente
                      </button>
                    </div>

                    {/* Desktop */}
                    <div className="hidden sm:flex-1 sm:flex sm:items-center sm:justify-between w-full">
                      <p className="text-sm text-gray-700 dark:text-gray-300">
                        Mostrando <span className="font-semibold text-primary-600">{teamRows.length}</span> de <span className="font-semibold text-primary-600">{teamTotal}</span>
                      </p>
                      <nav className="relative z-0 inline-flex rounded-md shadow-sm -space-x-px">
                        <button onClick={() => setTeamPage((p) => Math.max(p - 1, 1))} disabled={teamPage === 1} className="relative inline-flex items-center px-2 py-2 rounded-l-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed">
                          <FontAwesomeIcon icon={faChevronLeft} className="h-4 w-4" />
                        </button>
                        {Array.from({ length: teamTotalPages }).map((_, i) => {
                          const p = i + 1;
                          if (p === 1 || p === teamTotalPages || (p >= teamPage - 2 && p <= teamPage + 2)) {
                            return (
                              <button key={p} onClick={() => setTeamPage(p)} className={`relative inline-flex items-center px-4 py-2 border text-sm font-medium ${teamPage === p ? 'bg-primary-600 border-primary-600 text-white z-10' : 'bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
                                {p}
                              </button>
                            );
                          }
                          if ((p === 2 && teamPage > 4) || (p === teamTotalPages - 1 && teamPage < teamTotalPages - 3)) {
                            return (
                              <span key={`dots-${p}`} className="relative inline-flex items-center px-4 py-2 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-500 dark:text-gray-400 text-sm">
                                ...
                              </span>
                            );
                          }
                          return null;
                        })}
                        <button onClick={() => setTeamPage((p) => Math.min(p + 1, teamTotalPages))} disabled={teamPage === teamTotalPages} className="relative inline-flex items-center px-2 py-2 rounded-r-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed">
                          <FontAwesomeIcon icon={faChevronRight} className="h-4 w-4" />
                        </button>
                      </nav>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'coordinadores' && project && (
              <TeamCoordinadoresTab
                projectId={projectId!}
                project={project}
                allUsers={allUsers}
                teamMembers={teamMembers}
                onGoToTeam={() => setActiveTab('equipo')}
                onUpdated={async () => {
                  const updatedProject = await projectsAPI.getProject(projectId!, { team: 'ids' });
                  setProject(updatedProject);
                  setTeamConfig(updatedProject.teamConfig || []);
                }}
              />
            )}

            {activeTab === 'jerarquia' && project && (
              <TeamJerarquiaTab
                project={project}
                teamMembers={teamMembers}
                allAreas={allAreas}
                allShifts={allShifts}
                onRefresh={async () => {
                  const updatedProject = await projectsAPI.getProject(projectId!, { team: 'ids' });
                  setProject(updatedProject);
                  setTeamConfig(updatedProject.teamConfig || []);
                }}
              />
            )}

            {activeTab === 'vacaciones' && project && <TeamVacacionesTab projectId={projectId!} />}

            {activeTab === 'solicitudes' && project && (
              <TeamSolicitudesTab
                projectId={projectId!}
                project={project}
                refreshSignal={solicitudesRefresh}
                onApprove={(u) => handleOpenWizard(u._id, undefined, undefined, u._id)}
                // El contrato de una aprobada puede estar en otro de los proyectos que pidió: ahí se va a ese equipo.
                onEditarContrato={(u) => (u.projectId === projectId ? handleOpenWizard(u.userId, undefined, u.contractIndex) : navigate(`/projects/${u.projectId}/team`, { state: { openWizardFor: { userId: u.userId, contractIndex: u.contractIndex } } }))}
              />
            )}
          </div>

          {modalesDelProyecto}
        </div>
      ) : null}

      {modalesSueltos}
    </PageLayout>
  );
};
