import { cobraEnDe, cuentasParaMostrar } from "@compartido/cuentasDeTerceros";
import { soloSeleccionables } from "@compartido/proyectoSeleccionable";
import React, { useState, useEffect, useRef } from 'react';
import { diasComoAniosMesesDias } from "../utils/antiguedadTexto";
import { AntiguedadEscaleraFicha } from '../components/contratos/AntiguedadEscaleraFicha';
import { useAuthStore } from '../stores/authStore';
import { usersAPI, User } from '../api/users';
import { formatDate } from '../components/team/ContractCard';
import { fechaISO, ordenarContratosDesc } from '../utils/contratoVigencia';
import { afipAPI, ResultadoValidarNombres } from '../api/afip';
import { motivoCuitInvalido, cuitEsValido } from '../utils/cuit';
import { NombreArca, estadoNombreArca } from '../components/arca/NombreArca';
import { esperaCuentaBancaria, esperaDatosDeCuenta, motivoSinBancoDe, resumenSinBanco } from '../utils/bancarios';
import { RegistroModal } from '../components/users/RegistroModal';
import { rolesAPI, Role } from '../api/roles';
import { areasAPI, Area } from '../api/areas';
import { clientsAPI, Client } from '../api/clients';
import { projectsAPI, Project } from '../api/projects';
import { roleFrameAPI, RoleFrameItem } from '../api/roleFrames';
import { infoAPI, InfoItem } from '../api/info';
import { createSimpleCatalogApi, SimpleCatalogItem } from '../api/simpleCatalog';
import { shiftsAPI, Shift } from '../api/shifts';
import { vacationsAPI, VacationRequest } from '../api/vacations';
import { PageLayout } from '../components/ui/PageLayout';
import { EstadoBadge } from '../components/EstadoSelect';
import { InfoModal } from '../components/ui/InfoModal';
import { SearchAndFilters } from '../components/ui/SearchAndFilters';
import { EmptyState } from '../components/ui/EmptyState';
import { LoadingSpinner } from '../components/ui/LoadingSpinner';
import { AccesoPlataforma, estadoAcceso } from '../components/users/AccesoPlataforma';
import { UserCard } from '../components/users/UserCard';
import { UserFormModal } from '../components/users/UserFormModal';
import { ProximosCumpleanios } from '../components/users/ProximosCumpleanios';
import { Card } from '../components/ui/Card';
import { sweetAlert } from '../utils/sweetAlert';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faUser, faUserShield, faEdit, faTrash, faKey, faPlus, faLayerGroup, faCalendar, faBriefcase, faChevronLeft, faChevronRight, faBuilding, faIdCard, faTable, faGrip, faClock, faFileContract, faChevronDown, faChevronUp, faMapMarkerAlt, faUniversity, faPassport, faVenusMars, faGraduationCap, faCreditCard, faLock, faUmbrellaBeach, faInfoCircle, faLink, faCheck, faBell, faSort, faSortUp, faSortDown, faLandmark, faCircleCheck, faTriangleExclamation, faSpinner, faPeopleGroup, faFileSignature, faStar, faCakeCandles, faEnvelope } from '@fortawesome/free-solid-svg-icons';
import { RichTextViewer } from '../components/ui/RichTextEditor';
import { terminosCondicionesAPI } from '../api/terminosCondiciones';
import { getHelp, hasHelp } from '../data/help/helpContent';
import { useParams } from 'react-router-dom';
import { getImageUrl } from '../utils/imageHelpers';
import { cachedFetch, invalidateRefCache } from '../utils/refCache';
import { formatCuit } from '../utils/cuit';
import { CuentasBancariasResumen } from '../components/users/CuentasBancariasResumen';
import { cargaNovedades, MOBILE_ACTIVITY_LOGS } from '../utils/permisosMobile';
import { noPoseeCuit } from '../components/contratos/ConstanciaBulk';
import { calificacionesAPI, ResumenCalificacion } from '../api/calificaciones';
import { CalificacionesModal, CalificacionesPanel } from '../components/calificaciones/CalificacionesModal';
import { CalificacionPromedio } from '../components/calificaciones/Estrellas';
import { TablaConEncabezadoFijo } from '../components/ui/TablaConEncabezadoFijo';
import { traerTodas, useTodasLasFilas } from '../components/ui/useTodasLasFilas';
import { horarioDelTurno, textoHorarioTurno } from "@compartido/horarioTurno";

/** « (08:00 - 16:00 · de este proyecto)»: el horario que fija el proyecto para el turno en esa sede, o el del catálogo. */
const horarioEntreParentesis = (project: any, sedeId: number | null, shift: any): string => {
  const texto = textoHorarioTurno(horarioDelTurno(project, sedeId, shift), " - ");
  return texto ? ` (${texto})` : "";
};

const HELP_KEY = 'users' as const;

type ModalTab = 'general' | 'domicilio' | 'bancarios' | 'sistema' | 'proyectos' | 'calificaciones';

type ModalMode = 'edit' | 'password';

/** Columnas ordenables de la tabla. Cada valor lo entiende `GET /users?sort=`. */
type SortableColumn = 'name' | 'roles' | 'cuit' | 'contratos' | 'estado';

/** Encabezado clickeable, estilo datatable: 1er click asc, 2do desc, 3ro vuelve al orden por defecto. */
const SortableTh: React.FC<{
  columna: SortableColumn;
  activa: SortableColumn | null;
  direccion: 'asc' | 'desc';
  onSort: (c: SortableColumn) => void;
  className?: string;
  children: React.ReactNode;
}> = ({ columna, activa, direccion, onSort, className = '', children }) => {
  const esActiva = activa === columna;
  return (
    <th className={`py-4 px-6 text-xs font-bold uppercase tracking-widest ${esActiva ? 'text-primary-600 dark:text-primary-400' : 'text-gray-400'} ${className}`}>
      <button
        type="button"
        onClick={() => onSort(columna)}
        className="inline-flex items-center gap-1.5 uppercase tracking-widest hover:text-primary-600 dark:hover:text-primary-400 transition-colors focus:outline-none"
        title={esActiva ? (direccion === 'asc' ? 'Orden ascendente — clic para invertir' : 'Orden descendente — clic para quitar el orden') : 'Ordenar por esta columna'}
      >
        <span>{children}</span>
        <FontAwesomeIcon
          icon={esActiva ? (direccion === 'asc' ? faSortUp : faSortDown) : faSort}
          className={esActiva ? 'text-[11px]' : 'text-[11px] opacity-40'}
        />
      </button>
    </th>
  );
};

// Invalida el caché compartido (mapa de nombres + proyectos) tras mutar usuarios.
const invalidateUsersPageCache = () => {
  invalidateRefCache('userLookup:all');
  invalidateRefCache('projects:all');
};

/** Cuántos nombres consulta el server por corrida (`POST /afip/nombres/validar`, `limite`). */
const TOPE_VALIDAR_NOMBRES = 300;
/** Cuántos van en cada pedido: chico para que ninguno pase el tiempo de espera (ver `validarNombresEnArca`). */
const TANDA_NOMBRES = 20;

export const UsersPage: React.FC = () => {
  const { clientId } = useParams<{ clientId: string }>();
  const { hasPermission } = useAuthStore();

  // data
  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [allClients, setAllClients] = useState<Client[]>([]);
  const [allProjects, setAllProjects] = useState<Project[]>([]);
  const [allRoleFrames, setAllRoleFrames] = useState<RoleFrameItem[]>([]);
  const [allShifts, setAllShifts] = useState<Shift[]>([]);
  const [allVacations, setAllVacations] = useState<VacationRequest[]>([]);
  const [initialLoading, setInitialLoading] = useState(true); // solo primer render
  const [isFetching, setIsFetching] = useState(false); // búsquedas/filtrado
  const [totalUsers, setTotalUsers] = useState(0);
  const [hasLoaded, setHasLoaded] = useState(false);
  // Map for ID -> Name lookup for all users
  const [userLookup, setUserLookup] = useState<Map<number | string, string>>(new Map());

  // Specific client context
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);

  // búsqueda/filters (server-side)
  const [searchTerm, setSearchTerm] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  // New filters
  const [filterProjectId, setFilterProjectId] = useState('');
  const [filterRoleFrameId, setFilterRoleFrameId] = useState('');
  const [filterRoleId, setFilterRoleId] = useState('');
  const [filterActiveContract, setFilterActiveContract] = useState(false);
  const [filterIsReplacement, setFilterIsReplacement] = useState(false);
  const [filterIsSolicitud, setFilterIsSolicitud] = useState(false);
  const [filterUserStatus, setFilterUserStatus] = useState<string>('');

  // Orden de la tabla. Se resuelve en el server (la lista está paginada: ordenar en el cliente
  // ordenaría solo las 25 filas visibles). `null` = orden por defecto (más nuevos primero).
  const [sortBy, setSortBy] = useState<SortableColumn | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const toggleSort = (col: SortableColumn) => {
    if (sortBy === col) {
      // 3er click sobre la misma columna: vuelve al orden por defecto.
      if (sortDir === 'desc') setSortBy(null);
      else setSortDir('desc');
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
  };

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [limit] = useState(25);
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('cards');
  // Las dos pestañas de la página (30/11/2026): la lista de usuarios de siempre y los próximos cumpleaños.
  const [vista, setVista] = useState<'usuarios' | 'cumpleanios'>('usuarios');
  const [validandoNombres, setValidandoNombres] = useState(false);
  /** Por dónde va «Validar nombres»: se manda de a tandas y la corrida puede tardar minutos. */
  const [avanceNombres, setAvanceNombres] = useState<{ hechos: number; total: number } | null>(null);
  /*
    QUÉ FILA se está validando, además de "se está validando algo".

    `validandoNombres` es uno solo para toda la tabla: alcanzaba para el botón masivo, pero al usarlo
    también en el botón de cada fila, validar a UNA persona ponía las 1564 filas en "Validando…" a la
    vez. Este id acota el spinner y el disabled a la fila que se apretó.
  */
  const [validandoFila, setValidandoFila] = useState<string | null>(null);
  /**
   * A quiénes se les va a validar el nombre. La acción es SOLO sobre lo tildado.
   *
   * Sin selección el botón queda apagado, igual que «Validar obras sociales» en Contratos: son
   * consultas reales a un organismo que además reescriben el nombre de una persona, y arrancarlas
   * sobre un conjunto que nadie eligió deja la duda de qué se está por mandar.
   */
  const [seleccionados, setSeleccionados] = useState<Set<string>>(new Set());
  const [isXXL, setIsXXL] = useState(window.innerWidth >= 1200);
  const [isHistoryExpanded, setIsHistoryExpanded] = useState(true);

  // vacation info modal
  const [vacationModalOpen, setVacationModalOpen] = useState(false);
  const [selectedVacationUser, setSelectedVacationUser] = useState<{ id: string; name: string } | null>(null);

  // modal create/edit/password
  const [showModal, setShowModal] = useState(false);
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [modalMode, setModalMode] = useState<ModalMode>('edit');
  const [editingUser, setEditingUser] = useState<User | null>(null);

  // Info data for selects
  const [genders, setGenders] = useState<InfoItem[]>([]);
  const [documentTypes, setDocumentTypes] = useState<InfoItem[]>([]);
  const [countries, setCountries] = useState<InfoItem[]>([]);
  // País del DOMICILIO: ABM de Países de residencia (nacimiento y nacionalidad siguen con los de FRAME).
  const [paisesResidencia, setPaisesResidencia] = useState<SimpleCatalogItem[]>([]);
  const [nationalities, setNationalities] = useState<InfoItem[]>([]);
  const [educationLevels, setEducationLevels] = useState<InfoItem[]>([]);
  const [banks, setBanks] = useState<InfoItem[]>([]);
  /** Para resolver `metadata.sindicatoIds` a nombres en la ficha. */
  const [sindicatos, setSindicatos] = useState<SimpleCatalogItem[]>([]);
  const [contractTypes, setContractTypes] = useState<InfoItem[]>([]);
  const [employeeStatuses, setEmployeeStatuses] = useState<InfoItem[]>([]);

  // info modal (ⓘ)
  const [openInfo, setOpenInfo] = useState(false);

  const helpEntry = getHelp(HELP_KEY);

  // Detalle de la ficha y acciones de acceso
  const [viewOpen, setViewOpen] = useState(false);
  const [viewUser, setViewUser] = useState<User | null>(null);
  const [viewActiveTab, setViewActiveTab] = useState<ModalTab>('general');
  /** El texto de los términos que aceptó la persona de la ficha, en la versión exacta que aceptó. */
  const [terminosLeidos, setTerminosLeidos] = useState<{ titulo: string; contenido: string; version: number; esLaActual: boolean } | null>(null);
  const [cargandoTerminos, setCargandoTerminos] = useState(false);

  const verTerminosAceptados = async (t: { terminosId: string; version: number }) => {
    try {
      setCargandoTerminos(true);
      setTerminosLeidos(await terminosCondicionesAPI.version(String(t.terminosId), t.version));
    } catch (e: any) {
      sweetAlert.error('No se pudo abrir el texto', e?.response?.data?.error || 'Probá de nuevo en un momento.');
    } finally {
      setCargandoTerminos(false);
    }
  };

  const canManage = hasPermission('admin_users:view');

  /*
    CALIFICACIONES: el promedio de las personas de la página (una llamada por página) y a quién se está
    calificando. Desde acá se califica en cualquier momento, por el motivo que sea.
  */
  const [calificaciones, setCalificaciones] = useState<Record<string, ResumenCalificacion>>({});
  const [calificandoA, setCalificandoA] = useState<User | null>(null);
  const cargarCalificaciones = (lista: User[]) => {
    if (!canManage) return;
    calificacionesAPI
      .resumen(lista.map((u) => u._id))
      .then(setCalificaciones)
      .catch(() => {});
  };
  useEffect(() => {
    cargarCalificaciones(users);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [users]);
  const nombreDeUsuario = (u: User) => (u.firstName || u.lastName ? `${u.firstName || ''} ${u.lastName || ''}`.trim() : u.email.split('@')[0]);

  // Para descartar respuestas viejas
  const requestIdRef = useRef(0);

  useEffect(() => {
    let timeoutId: any;

    const handleResize = () => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        const isNowXXL = window.innerWidth >= 1200;
        setIsXXL(isNowXXL);

        if (!isNowXXL) {
          setViewMode('cards');
        } else {
          const saved = localStorage.getItem('userViewMode');
          if (saved && (saved === 'table' || saved === 'cards')) {
            setViewMode(saved as 'table' | 'cards');
          } else {
            setViewMode('cards');
          }
        }
      }, 150);
    };

    const isInitialXXL = window.innerWidth >= 1200;
    setIsXXL(isInitialXXL);

    if (isInitialXXL) {
      const saved = localStorage.getItem('userViewMode');
      if (saved && (saved === 'table' || saved === 'cards')) {
        setViewMode(saved as 'table' | 'cards');
      } else {
        setViewMode('cards');
      }
    } else {
      setViewMode('cards');
    }

    window.addEventListener('resize', handleResize);

    return () => {
      clearTimeout(timeoutId);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  useEffect(() => {
    if (isXXL) {
      localStorage.setItem('userViewMode', viewMode);
    }
  }, [viewMode, isXXL]);

  useEffect(() => {
    // Carga inicial
    const init = async () => {
      try {
        setInitialLoading(true);
        // Prioridad: usuarios, roles, cargos, niveles, areas
        await Promise.all([fetchUsers({ silent: false }), fetchRoles(), fetchAreas()]);
      } finally {
        setInitialLoading(false);
        // Carga secundaria (no bloqueante para la lista inicial)
        fetchAllClients();
        fetchAllProjects();
        fetchAllRoleFrames();
        fetchAllShifts();
        fetchUserLookup(); // Fetch all users for name resolution
        fetchVacations();
        fetchInfo();
      }
    };
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Para las cuentas bancarias de la tarjeta y la tabla: el nombre de la entidad por su id.
  const nombreDeBanco = (id?: number) => (id === undefined ? undefined : banks.find((b) => b.data.id === id)?.name);

  const fetchInfo = async () => {
    try {
      const [g, dt, c, n, el, b, ct, es] = await Promise.all([infoAPI.listByType('genero'), infoAPI.listByType('tipo-documento'), infoAPI.listByType('pais'), infoAPI.listByType('nacionalidad'), infoAPI.listByType('nivel-estudio'), infoAPI.listByType('banco'), infoAPI.listByType('contrato'), infoAPI.listByType('estado-empleado')]);
      setGenders(g);
      setDocumentTypes(dt);
      setCountries(c);
      setNationalities(n);
      setEducationLevels(el);
      setBanks(b);
      /*
        Aparte del `Promise.all` de arriba y con su propio catch: es el único catálogo que puede no
        existir del otro lado —es nuevo—, y si entrara en el `all` un 404 suyo dejaría la pantalla de
        usuarios sin géneros, sin bancos y sin obras sociales. Que falte deja un solo dato sin
        resolver en la ficha.
      */
      void createSimpleCatalogApi('/sindicatos')
        .list()
        .then((sind) => setSindicatos(Array.isArray(sind) ? sind : []))
        .catch(() => setSindicatos([]));
      // Igual que los gremios: si no responde, el país se resuelve con los de FRAME, que comparten ids.
      void createSimpleCatalogApi('/paises-residencia')
        .list()
        .then((pr) => setPaisesResidencia(Array.isArray(pr) ? pr : []))
        .catch(() => setPaisesResidencia([]));
      setContractTypes(ct);
      setEmployeeStatuses(es);
    } catch (error) {
      console.error('Error fetching info:', error);
    }
  };

  const fetchVacations = async () => {
    try {
      const vacationsList = await vacationsAPI.getAll();
      setAllVacations(vacationsList);
    } catch (error) {
      console.error('Error fetching vacations:', error);
    }
  };

  const getUserActiveVacation = (userId: string) => {
    if (!allVacations || allVacations.length === 0) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return allVacations.find((v) => {
      const vUserId = typeof v.userId === 'object' && v.userId ? (v.userId as any)._id : v.userId;
      if (vUserId !== userId) return false;

      const statusUpper = v.status?.toUpperCase();
      if (statusUpper !== 'APPROVED' && statusUpper !== 'DELIVERED') return false;

      const start = new Date(v.startDate);
      const end = new Date(v.endDate);
      start.setHours(0, 0, 0, 0);
      end.setHours(23, 59, 59, 999);

      return today >= start && today <= end;
    });
  };

  const formatDateString = (dateStr: string) => {
    if (!dateStr) return '';
    try {
      if (dateStr.includes('-') && dateStr.length >= 10) {
        const parts = dateStr.substring(0, 10).split('-');
        if (parts.length === 3) {
          return `${parts[2]}/${parts[1]}/${parts[0]}`;
        }
      }
      const d = new Date(dateStr);
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      return `${day}/${month}/${year}`;
    } catch {
      return dateStr;
    }
  };

  const showVacationInfo = (empId: string, empName: string, e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const activeVac = getUserActiveVacation(empId);
    if (!activeVac) return;
    setSelectedVacationUser({ id: empId, name: empName });
    setVacationModalOpen(true);
  };

  // Debounce para refrescar la lista cuando cambian searchTerm / filterActive / fechas
  useEffect(() => {
    const h = setTimeout(() => {
      setCurrentPage(1); // Reset to first page on search/filter change
      fetchUsers({ silent: false, page: 1 });
    }, 300);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm, startDate, endDate, clientId, allProjects.length, filterProjectId, filterRoleFrameId, filterRoleId, filterActiveContract, filterIsReplacement, filterIsSolicitud, filterUserStatus, sortBy, sortDir]);

  // Refrescar cuando cambia la página
  useEffect(() => {
    if (!initialLoading) {
      fetchUsers({ silent: false, page: currentPage });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, limit]);

  const fetchUserLookup = async () => {
    try {
      // Cacheado (compartido): evita traer 1502 usuarios al reentrar a Usuarios.
      // lightweight: solo id/nombre, sin el populate pesado de proyectos/contratos.
      const map = await cachedFetch('userLookup:all', async () => {
        const response = await usersAPI.list({ limit: 10000, page: 1, lightweight: true });
        const m = new Map<number | string, string>();
        response.users.forEach((u) => {
          const metaId = (u.metadata as any)?.id;
          if (metaId) {
            const name = u.firstName || u.lastName ? `${u.firstName || ''} ${u.lastName || ''}`.trim() : u.email;
            m.set(metaId, name);
          }
        });
        return m;
      });
      setUserLookup(map);
    } catch (error) {
      console.error('Error fetching user lookup:', error);
    }
  };

  /**
   * Confirma nombres contra el Padrón de ARCA, de a tandas.
   *
   * Usa la conexión de «Constancia de CUIT» (el certificado): es la única que devuelve nombre y
   * apellido SEPARADOS, que es lo que hace falta para escribirlos.
   *
   * Toma solo a los que no tienen el sello todavía, y de a 100. Mil quinientas consultas SOAP en un
   * request son minutos que cualquier proxy corta a la mitad, y ahí no se sabe qué alcanzó a hacerse.
   * Cada tanda que termina queda guardada, y el aviso dice cuántos quedan para volver a apretar.
   */
  /**
   * A quién se le PUEDE validar el nombre. Dos condiciones, y las dos apagan el check:
   *
   *   1. Que tenga un CUIT válido. El Padrón se consulta POR CUIT: sin uno, la consulta solo devuelve
   *      error. Dejar tildar algo que la acción después saltea es lo que hace dudar de si el botón
   *      cuenta mal — tildás 10 y dice 7.
   *   2. Que NO esté validado ya. El sello significa que ARCA confirmó ese nombre; volver a
   *      preguntárselo es hacer trabajar al sistema y al organismo para llegar a la conclusión que ya
   *      estaba guardada.
   *
   * Si alguna vez hiciera falta forzar una revalidación, el endpoint la acepta (`revalidar: true`),
   * pero no se ofrece desde acá: sería la única forma de gastar consultas sin necesidad.
   */
  const puedeValidarse = (u: User) => !!u.metadata?.cuit && !u.metadata?.sinCuit && cuitEsValido(u.metadata.cuit) && !u.metadata?.nombreValidadoArcaAt;
  const validablesEnPantalla = users.filter(puedeValidarse);
  const todosTildados = validablesEnPantalla.length > 0 && validablesEnPantalla.every((u) => seleccionados.has(u._id));
  const alternarUno = (id: string) =>
    setSeleccionados((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const alternarTodos = () =>
    setSeleccionados((prev) => {
      const n = new Set(prev);
      if (todosTildados) validablesEnPantalla.forEach((u) => n.delete(u._id));
      else validablesEnPantalla.forEach((u) => n.add(u._id));
      return n;
    });

  /*
    SELECCIONAR TODAS LAS PÁGINAS: tilda a TODOS los que se pueden validar con los filtros de la tabla,
    no sólo los de esta página. El server devuelve sólo los ids (ver `validablesArca`), con la misma
    regla que `puedeValidarse`.
  */
  const [trayendoTodos, setTrayendoTodos] = useState(false);
  /** Cuántos trajo la última «todas las páginas»: el aviso lo muestra mientras la selección siga siendo ésa. */
  const [todasLasPaginas, setTodasLasPaginas] = useState(0);
  const seleccionarTodasLasPaginas = async () => {
    setTrayendoTodos(true);
    try {
      const ids = await usersAPI.idsValidablesArca(filtrosDelListado());
      setSeleccionados(new Set(ids));
      setTodasLasPaginas(ids.length);
      if (ids.length === 0) sweetAlert.info('Nada para validar', 'Con estos filtros no queda nadie con CUIT válido y el nombre sin validar.');
    } catch (e: any) {
      sweetAlert.error('No se pudo', e?.response?.data?.error || e?.message || 'No se pudieron traer todas las páginas. Probá de nuevo.');
    } finally {
      setTrayendoTodos(false);
    }
  };

  /** `ids` explícitos = validar una sola fila; sin argumento = validar la selección. */
  const validarNombresEnArca = async (idsPedidos?: string[]) => {
    const todos = idsPedidos ?? [...seleccionados];
    const esSeleccion = !idsPedidos;
    if (todos.length === 0) return;
    /*
      DE A 300, que es el tope del server por corrida. Con «Seleccionar todas las páginas» la selección
      puede pasarlo: se manda la primera tanda y el resto queda TILDADO, para seguir con el mismo botón.
      Mandarlos todos juntos hacía que el server consultara 300 y los demás se perdieran al destildar.
    */
    const ids = todos.slice(0, TOPE_VALIDAR_NOMBRES);
    const quedan = todos.length - ids.length;
    const ok = await sweetAlert.confirm(
      `¿Validar ${ids.length} nombre${ids.length === 1 ? '' : 's'} con ARCA?`,
      `Se consulta el Padrón por cada persona tildada y, si ARCA tiene otro nombre, se reemplaza por el del organismo. Es el mismo criterio que usa «Validar CUIT».${
        quedan > 0 ? `\n\nSe validan de a ${TOPE_VALIDAR_NOMBRES}: ahora van los primeros ${ids.length} y los otros ${quedan} quedan tildados para la próxima.` : ''
      }`,
      'Sí, validar',
    );
    if (!ok.isConfirmed) return;
    setValidandoNombres(true);
    setValidandoFila(idsPedidos?.length === 1 ? idsPedidos[0] : null);
    try {
      /*
        DE A POCOS POR PEDIDO, UNO DETRÁS DEL OTRO.

        Un pedido con 113 personas no volvía nunca: los CUIT inactivos se resuelven abriendo la
        pantalla de ARCA en el server, segundos por cada uno, y el navegador cortaba («Request
        timeout») mientras el server seguía. Volver a apretar lanzaba otra corrida encima de la que
        todavía estaba andando. De a `TANDA_NOMBRES` cada pedido termina, el botón dice por dónde va, lo
        hecho queda guardado aunque una tanda falle, y el error dice cuál y por qué.

        Sin `revalidar`: los que ya tienen el sello no se vuelven a consultar.
      */
      const r: ResultadoValidarNombres = { renombrados: [], confirmados: [], consultados: 0, pendientes: 0, cuitInvalido: 0, noEncontrados: [], inactivos: [] };
      const hechos: string[] = [];
      let fallo = '';
      for (let i = 0; i < ids.length; i += TANDA_NOMBRES) {
        const tanda = ids.slice(i, i + TANDA_NOMBRES);
        setAvanceNombres({ hechos: i, total: ids.length });
        try {
          const t = await afipAPI.validarNombres({ userIds: tanda, limite: TANDA_NOMBRES });
          if (t.motivoSinConsultar) {
            fallo = t.motivoSinConsultar;
            break;
          }
          r.renombrados.push(...t.renombrados);
          r.confirmados.push(...t.confirmados);
          r.noEncontrados.push(...t.noEncontrados);
          r.inactivos.push(...(t.inactivos || []));
          r.consultados += t.consultados;
          r.pendientes += t.pendientes;
          r.cuitInvalido += t.cuitInvalido;
          if (t.porPantalla) {
            r.porPantalla = {
              resueltos: (r.porPantalla?.resueltos || 0) + t.porPantalla.resueltos,
              sinResolver: [...(r.porPantalla?.sinResolver || []), ...t.porPantalla.sinResolver],
              motivoSinIntentar: t.porPantalla.motivoSinIntentar || r.porPantalla?.motivoSinIntentar,
            };
          }
          hechos.push(...tanda);
        } catch (e: any) {
          // Los CUIT que se conocen son los de la página a la vista; de las otras páginas sólo se tiene el id.
          const conocidos = tanda.map((id) => users.find((u) => u._id === id)?.metadata?.cuit).filter(Boolean).map((c) => formatCuit(String(c)));
          const quienes = conocidos.length ? `\n\nCUIT de esa tanda que están en esta página: ${conocidos.join(', ')}` : '';
          fallo =
            e?.code === 'ECONNABORTED'
              ? `La tanda ${i / TANDA_NOMBRES + 1} (${tanda.length} personas) no terminó en 4 minutos. Suele ser porque trae CUIT inactivos, que se buscan en la pantalla de ARCA, o porque ARCA está lento. El server puede haberla terminado igual: revisá el tilde de ARCA de esas personas antes de reintentar.${quienes}`
              : `La tanda ${i / TANDA_NOMBRES + 1} (${tanda.length} personas) falló: ${e?.response?.data?.error || e?.message || 'error desconocido'}.${quienes}`;
          break;
        }
      }
      setAvanceNombres(null);
      // Validar una fila suelta no tiene por qué destildar lo que el usuario venía juntando.
      // De la selección salen los que ya se procesaron; los demás siguen tildados.
      if (esSeleccion) setSeleccionados((prev) => new Set([...prev].filter((id) => !hechos.includes(id))));
      await fetchUsers({ silent: true });
      if (fallo) {
        const hecho = hechos.length > 0 ? `Se validaron ${hechos.length} de ${ids.length} antes del corte (${r.renombrados.length} nombre(s) corregido(s)); quedaron guardados. ` : '';
        const siguen = esSeleccion ? `Los ${todos.length - hechos.length} que faltan siguen tildados.\n\n` : '';
        sweetAlert.warningAlert('La validación se cortó', `${hecho}${siguen}${fallo}`);
        return;
      }
      if (r.motivoSinConsultar) {
        sweetAlert.warningAlert('No se pudo consultar', r.motivoSinConsultar);
        return;
      }
      const cola = [
        r.consultados > 0 ? `${r.consultados} consultado(s) en ARCA.` : 'No se consultó a nadie.',
        r.renombrados.length > 0 ? `${r.renombrados.length} nombre(s) corregido(s).` : 'Todos los nombres ya coincidían.',
        r.pendientes > 0 ? `Quedaron ${r.pendientes} sin consultar (el tope es 300 por vez): tildalos y repetí.` : '',
        quedan > 0 ? `Quedan ${quedan} tildados: apretá «Validar» otra vez para seguir.` : '',
        r.cuitInvalido > 0 ? `${r.cuitInvalido} no se consultaron porque su CUIT no es válido (revisá el dato).` : '',
      ]
        .filter(Boolean)
        .join('\n');

      /*
        ARCA rechazó a alguien: se avisa y se corta acá.

        Sin esto, "el CUIT no existe en el Padrón" terminaba en el mismo cartel verde que un éxito
        ("1 consultado · todos los nombres ya coincidían"), y no había forma de saber por qué la
        persona seguía sin el tilde después de apretar el botón.
      */
      /*
        CUIT DE BAJA: se informa distinto, porque pide otra cosa.

        Antes caía en el cartel de al lado —«ARCA no reconoció ese CUIT · corregí el dato en la
        ficha»— sobre un número que estaba perfecto. Los dos casos llegan del padrón como el mismo
        tipo de error, pero significan lo opuesto: uno es un número mal tipeado, el otro es una
        persona real con su CUIT dado de baja ante el organismo.

        Lo que se puede decir de estas personas es lo del DOCUMENTO, y no porque lo diga ARCA: en un
        CUIT de persona física los ocho dígitos del medio son el DNI. Se compara con el guardado y se
        informa. No se escribe nada: el nombre no se puede confirmar sin el organismo, y el DNI que
        no coincide es algo que alguien tiene que mirar, no que una corrida masiva decida.
      */
      /*
        LO QUE QUEDO SIN RESOLVER DESPUES DE LOS DOS CAMINOS.

        El servidor ya intento los dos: el Padron primero, y para los CUIT que rechaza por inactivos,
        la pantalla de altas de Simplificacion Registral, que los muestra igual. Los que resolvio por
        ahi salen en «renombrados» como cualquier otro y no llegan a esta lista.

        Asi que si algo llega aca es porque los DOS fallaron, y el aviso tiene que decir el motivo
        concreto de cada uno en vez de repetir la explicacion general.
      */
      const inactivos = r.inactivos || [];
      const motivosPantalla = new Map((r.porPantalla?.sinResolver || []).map((x) => [x.cuit, x.motivo]));
      if (inactivos.length > 0) {
        const linea = (x: { cuit: string; documento: string; documentoGuardado: string; coincide: boolean; documentoCorregido: boolean }) => {
          const dni = x.documentoCorregido ? ` · DNI corregido a ${x.documento}` : x.coincide ? ` · DNI ${x.documento} ✓` : '';
          const motivo = motivosPantalla.get(x.cuit);
          return `• ${formatCuit(x.cuit)} — CUIT inactivo${dni}${motivo ? `\n   ${motivo}` : ''}`;
        };
        const corregidos = inactivos.filter((x) => x.documentoCorregido).length;
        const cola = [
          r.porPantalla?.motivoSinIntentar
            ? `No se pudo intentar por la conexión de obras sociales: ${r.porPantalla.motivoSinIntentar}`
            : 'Se intentó por los dos caminos: el Padrón —que no devuelve el nombre de un CUIT inactivo— y la pantalla de altas de ARCA, que sí lo muestra. Estos quedaron sin resolver por el motivo de cada uno.',
          corregidos > 0 ? `El DNI sí se corrigió en ${corregidos === 1 ? 'una ficha' : `${corregidos} fichas`}: sale de los ocho dígitos del medio del CUIT y no depende de que ARCA conteste.` : '',
        ]
          .filter(Boolean)
          .join('\n\n');
        await sweetAlert.warningAlert(
          inactivos.length === 1 ? 'Ese CUIT existe, pero está INACTIVO' : `${inactivos.length} CUIT existen, pero están INACTIVOS`,
          `${inactivos.map(linea).join('\n')}\n\n${cola}`,
        );
      }

      const rechazados = r.noEncontrados || [];
      if (rechazados.length > 0 && r.renombrados.length === 0) {
        await sweetAlert.warningAlert(
          rechazados.length === 1 ? 'ARCA no reconoció ese CUIT' : `ARCA no reconoció ${rechazados.length} CUIT`,
          `${rechazados.map((x: { cuit: string; motivo: string }) => `• ${formatCuit(x.cuit)} — ${x.motivo}`).join('\n')}\n\nUn CUIT puede pasar el dígito verificador y aun así no existir: alcanza con un número cambiado. Corregí el dato en la ficha y volvé a intentar.`,
        );
        return;
      }
      // Solo inactivos: ya se informó arriba y no hay nada más que decir.
      if (inactivos.length > 0 && r.renombrados.length === 0 && r.confirmados.length === 0) return;

      if (r.renombrados.length > 0) {
        // Los renombres se listan, no se cuentan: son datos de personas que cambiaron sin que nadie
        // los escribiera, y «se corrigieron 7» no deja revisar ninguno.
        const detalle = r.renombrados
          .slice(0, 20)
          .map((x: { antes: string; ahora: string }) => `• ${x.antes}  →  ${x.ahora}`)
          .join('\n');
        await sweetAlert.warningAlert(
          `Se corrigieron ${r.renombrados.length} nombre(s) con los de ARCA`,
          `${cola}\n\nQuedaron tal cual los devuelve el organismo, en mayúsculas.\n\n${detalle}` + (r.renombrados.length > 20 ? `\n…y ${r.renombrados.length - 20} más.` : ''),
        );
      } else {
        sweetAlert.success('Nombres validados', cola);
      }
    } catch (e: any) {
      sweetAlert.error('No se pudo', e?.response?.data?.error || 'No se pudieron validar los nombres contra ARCA.');
    } finally {
      setAvanceNombres(null);
      setValidandoNombres(false);
      setValidandoFila(null);
    }
  };

  /** Los filtros de la tabla. Los comparte «Seleccionar todas las páginas», que tiene que ver lo mismo. */
  const filtrosDelListado = () => {
    const params: any = {};
    if (searchTerm) params.email = searchTerm;
    if (startDate) params.startDate = startDate;
    if (endDate) params.endDate = endDate;
    if (clientId) params.clientId = clientId;
    if (filterProjectId) params.projectId = filterProjectId;
    if (filterRoleId) params.roleId = filterRoleId;
    if (filterIsSolicitud) params.isSolicitud = 'true';
    if (filterUserStatus === 'active') params.metadataActivo = 'true';
    if (filterUserStatus === 'inactive') params.metadataActivo = 'false';
    return params;
  };

  const { filas: usuariosEnTabla, todas: todosLosUsuarios } = useTodasLasFilas(users, () =>
    traerTodas(async (n) => {
      const r = await usersAPI.list({ page: n, limit: 200, ...filtrosDelListado(), ...(sortBy ? { sort: sortBy, order: sortDir } : {}) } as any);
      return { filas: r.users, total: r.pagination.total };
    }),
  );

  const fetchUsers = async ({ silent = false, page = currentPage }: { silent?: boolean; page?: number } = {}) => {
    try {
      if (!silent) setIsFetching(true);
      const currentId = ++requestIdRef.current;

      // Always use server-side pagination and filtering
      const params: any = { page: page, limit: limit, ...filtrosDelListado() };
      if (sortBy) {
        params.sort = sortBy;
        params.order = sortDir;
      }

      // Reset client context if we're not filtering by client anymore (though normally we stay in the route)
      if (!clientId && selectedClient) setSelectedClient(null);

      const response = await usersAPI.list(params);

      // Solo aplico si esta respuesta es la más reciente
      if (currentId === requestIdRef.current) {
        let finalUsers = response.users;
        let finalTotal = response.pagination.total;
        let finalPages = response.pagination.pages;

        let workingList = response.users;

        // 3. APPLY SERVER RESPONSE DIRECTLY
        setUsers(response.users);
        // El alta de una cuenta también puede sumar roles a la ficha abierta.
        setViewUser(actual => actual && (response.users.find(u => u._id === actual._id) ?? actual));
        setTotalUsers(response.pagination.total);
        setTotalPages(response.pagination.pages);
        setHasLoaded(true);
        console.log('📋 Usuarios cargados:', response.users.length, 'de un total de:', response.pagination.total);
      }
    } catch (error) {
      console.error('Error fetching users:', error);
      sweetAlert.error('Error', 'No se pudieron cargar los usuarios');
      setHasLoaded(true);
    } finally {
      if (!silent) setIsFetching(false);
    }
  };

  // Fetch client details if filtering by client
  useEffect(() => {
    if (clientId) {
      const fetchClientDetails = async () => {
        try {
          const client = await clientsAPI.get(clientId);
          setSelectedClient(client);
        } catch (error) {
          console.error('Error fetching client details:', error);
        }
      };
      fetchClientDetails();
    } else {
      setSelectedClient(null);
    }
  }, [clientId]);

  const fetchRoles = async () => {
    try {
      const response = await rolesAPI.list({ limit: 100 });
      // Mostrar TODOS los roles disponibles
      setRoles(response.roles);
    } catch (error) {
      console.error('Error fetching roles:', error);
    }
  };

  const fetchAreas = async () => {
    try {
      const allAreas = await areasAPI.listAll();
      setAreas(allAreas);
    } catch (error) {
      console.error('Error fetching areas:', error);
    }
  };

  const fetchAllClients = async () => {
    try {
      const clients = await clientsAPI.listAll();
      setAllClients(clients);
    } catch (error) {
      console.error('Error fetching all clients:', error);
    }
  };

  const fetchAllProjects = async () => {
    try {
      // Cacheado (compartido con Equipo): evita traer hasta 500 proyectos al reentrar.
      const projects = await cachedFetch('projects:all', () => projectsAPI.listAll({ limit: 500 }));
      setAllProjects(projects);
    } catch (error: any) {
      console.error('Error fetching all projects:', error);
      // Solo loguear, pero podríamos poner un estado de error si quisiéramos
    }
  };

  const fetchAllRoleFrames = async () => {
    try {
      const roleFrames = await roleFrameAPI.list();
      const arrayData = Array.isArray(roleFrames) ? roleFrames : roleFrames && Array.isArray((roleFrames as any).data) ? (roleFrames as any).data : [];
      setAllRoleFrames(arrayData);
    } catch (error: any) {
      console.error('Error fetching role frames:', error);
      setAllRoleFrames([]);
    }
  };

  const fetchAllShifts = async () => {
    try {
      const shifts = await shiftsAPI.getAll();
      setAllShifts(shifts);
    } catch (error) {
      console.error('Error fetching shifts:', error);
    }
  };

  // Abrir modales (el formulario vive en <UserFormModal/>, que se autogestiona)
  const openCreate = () => {
    setEditingUser(null);
    setModalMode('edit');
    setShowModal(true);
  };

  // Links de registro y registrados: todo vive en <RegistroModal/>.
  const handleOpenLinkModal = () => setShowLinkModal(true);

  const openEdit = (user: User) => {
    setEditingUser(user);
    setModalMode('edit');
    setShowModal(true);
  };

  const openPassword = (user: User) => {
    setEditingUser(user);
    setModalMode('password');
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingUser(null);
    setModalMode('edit');
  };

  const openView = (user: User) => {
    setViewUser(user);
    setViewActiveTab('general');
    setViewOpen(true);
  };

  const closeView = () => {
    setViewOpen(false);
    setViewUser(null);
  };

  const handleConfirmarCuenta = async (user: User) => {
    const result = await sweetAlert.confirm('¿Confirmar cuenta creada?', 'Confirmás que la cuenta bancaria fue creada y que los datos están cargados tanto en la plataforma como en el banco.', 'Sí, confirmar');
    if (!result.isConfirmed) return;
    try {
      const updated = await usersAPI.confirmarCuentaBancaria(user._id);
      setViewUser(updated);
      sweetAlert.success('Cuenta confirmada', 'La cuenta bancaria quedó confirmada y los datos cargados.');
      fetchUsers({ silent: true });
    } catch (error: any) {
      const message = error.response?.data?.error || 'No se pudo confirmar la cuenta.';
      sweetAlert.error('Error', message);
    }
  };

  const handleConfirmarCambio = async (user: User) => {
    const result = await sweetAlert.confirm('¿Confirmar cambio de datos bancarios?', 'Confirmás que el cambio de datos bancarios solicitado ya fue aplicado en el banco/FRAME.', 'Sí, confirmar');
    if (!result.isConfirmed) return;
    try {
      const updated = await usersAPI.confirmarCambioCuenta(user._id);
      setViewUser(updated);
      sweetAlert.success('Cambio confirmado', 'El cambio de datos bancarios quedó confirmado.');
      fetchUsers({ silent: true });
    } catch (error: any) {
      const message = error.response?.data?.error || 'No se pudo confirmar el cambio.';
      sweetAlert.error('Error', message);
    }
  };

  const handleDelete = async (user: User) => {
    const result = await sweetAlert.confirm('¿Eliminar usuario?', `¿Estás seguro de que quieres eliminar al usuario "${user.email}"?`);
    if (result.isConfirmed) {
      try {
        await usersAPI.remove(user._id);
        sweetAlert.success('Usuario eliminado', 'El usuario ha sido eliminado correctamente');
        invalidateUsersPageCache(); // el mapa de nombres puede haber cambiado
        fetchUsers({ silent: true });
      } catch (error: any) {
        const message = error.response?.data?.error || 'Error al eliminar el usuario';
        sweetAlert.error('Error', message);
      }
    }
  };

  // Unused local helpers commented out to prevent TS6133 compile errors
  /*
  const getActiveContractType = (user: User): string | null => {
    let contractType: string | null = null;
    if (user.metadata?.projects) {
      user.metadata.projects.forEach((p: any) => {
        if (p.contracts) {
          p.contracts.forEach((c: any) => {
            const endDate = c.fecha_baja_contrato ? new Date(c.fecha_baja_contrato) : null;
            if (endDate) endDate.setHours(23, 59, 59, 999);

            const isActive = !endDate || endDate.getTime() >= new Date().getTime();

            const type = c.nombre_contrato || c.tipo_contrato;
            if (isActive && type) {
              contractType = type;
            }
          });
        }
      });
    }

    if (!contractType && user.externalInfo && (user.externalInfo as any).contracts && (user.externalInfo as any).contracts.length > 0) {
      contractType = (user.externalInfo as any).contracts[0];
    }
    return contractType;
  };

  const getActiveSchedule = (user: User): string | null => {
    let schedule: string | null = null;
    if (user.metadata?.projects) {
      user.metadata.projects.forEach((p: any) => {
        if (p.contracts) {
          p.contracts.forEach((c: any) => {
            const endDate = c.fecha_baja_contrato ? new Date(c.fecha_baja_contrato) : null;
            if (endDate) endDate.setHours(23, 59, 59, 999);

            const isActive = !endDate || endDate.getTime() >= new Date().getTime();

            if (isActive && (c.hora_inicio || c.hora_fin)) {
              const start = c.hora_inicio || "?";
              const end = c.hora_fin || "?";
              schedule = `${start} - ${end} Hs`;
            }
          });
        }
      });
    }
    return schedule;
  };
  */

  const projectMap = React.useMemo(() => new Map(allProjects.map((p) => [p._id, p])), [allProjects]);

  return (
    <PageLayout
      title={selectedClient ? 'Colaboradores del Cliente' : 'Colaboradores'}
      itemCount={totalUsers}
      subtitle={selectedClient ? `Gestiona los usuarios de ${selectedClient.name}` : 'Gestiona usuarios y sus roles'}
      faIcon={{ icon: faUser }}
      clientMiniAvatar={
        selectedClient
          ? {
              src: getImageUrl(selectedClient.attachments?.find((a) => a.name?.toLowerCase().includes('logo') || a.fileType?.includes('image'))?.url || selectedClient.brandKit?.logos?.[0]?.url),
              alt: selectedClient.name ? `${selectedClient.name} logo` : undefined,
              fallback: selectedClient.name?.charAt(0)?.toUpperCase() || '?',
              label: selectedClient.name,
            }
          : undefined
      }
      infoModal={{
        isOpen: openInfo,
        onOpen: () => setOpenInfo(true),
        onClose: () => setOpenInfo(false),
        title: helpEntry.title,
        size: helpEntry.size,
        content: helpEntry.content,
      }}
      shouldShowInfo={hasHelp(HELP_KEY)}
      headerActions={
        <div className="flex items-center gap-3">
          {canManage && (
            <button onClick={openCreate} title="Nuevo usuario" aria-label="Nuevo usuario" className="inline-flex items-center gap-2 px-2 py-2 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700">
              <FontAwesomeIcon icon={faPlus} />
            </button>
          )}
          {canManage && (
            <button onClick={handleOpenLinkModal} title="Link de registro" className="px-4 py-2 rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors flex items-center gap-2 text-sm">
              <FontAwesomeIcon icon={faLink} className="h-3 w-3 lg:h-4 lg:w-4" />
              <span className="hidden lg:block">Link</span>
            </button>
          )}
        </div>
      }
      searchAndFilters={
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            {(
              [
                { id: 'usuarios', label: 'Colaboradores', icon: faUser },
                { id: 'cumpleanios', label: 'Cumpleaños', icon: faCakeCandles },
              ] as const
            ).map((t) => (
              <button key={t.id} type="button" onClick={() => setVista(t.id)} className={`inline-flex items-center gap-2 px-4 py-2 rounded-md border text-sm font-semibold transition-all dark:border-gray-700 ${vista === t.id ? 'bg-blue-500 text-white border-blue-500 shadow-sm' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'}`}>
                <FontAwesomeIcon icon={t.icon} className="h-3.5 w-3.5" />
                {t.label}
              </button>
            ))}
          </div>
          {vista === 'usuarios' && (
        <div className="flex flex-col md:flex-row gap-4 items-start">
          <div className="flex-1 w-full">
            <SearchAndFilters
              searchTerm={searchTerm}
              onSearchChange={setSearchTerm}
              searchPlaceholder="Buscar por nombre, email o CUIT (también el de un tercero que factura)..."
              dateFilter={{
                startDate,
                endDate,
                onStartDateChange: setStartDate,
                onEndDateChange: setEndDate,
              }}
              selectFilters={[
                {
                  value: filterProjectId,
                  onChange: setFilterProjectId,
                  options: soloSeleccionables(allProjects, [filterProjectId]).map((p) => ({ value: p._id, label: p.name })),
                  label: 'Proyecto',
                  placeholder: 'Todos los proyectos',
                },
                {
                  value: filterRoleFrameId,
                  onChange: setFilterRoleFrameId,
                  options: allRoleFrames.map((rf) => ({ value: rf._id, label: rf.name })),
                  label: 'Role Frame',
                  placeholder: 'Todos los roles (Frame)',
                },
                {
                  value: filterRoleId,
                  onChange: setFilterRoleId,
                  options: roles.map((r) => ({ value: r._id, label: r.name })),
                  label: 'Rol Sistema',
                  placeholder: 'Todos los roles',
                },
              ]}
              switchFilters={[
                {
                  value: filterActiveContract,
                  onChange: setFilterActiveContract,
                  label: 'Contrato Activo',
                },
                {
                  value: filterIsReplacement,
                  onChange: setFilterIsReplacement,
                  label: 'Es Reemplazo',
                },
                {
                  value: filterIsSolicitud,
                  onChange: setFilterIsSolicitud,
                  label: 'Solicitudes',
                },
              ]}
              radioFilters={[
                {
                  label: 'Estado de usuarios',
                  value: filterUserStatus,
                  onChange: setFilterUserStatus,
                  options: [
                    { label: 'Usuarios Activos', value: 'active' },
                    { label: 'Usuarios Inactivos', value: 'inactive' },
                    { label: 'Todos los usuarios (Activos e Inactivos)', value: '' },
                  ],
                },
              ]}
            />
          </div>
          {isXXL && (
            <div className="flex items-center gap-2 shrink-0">
              <button onClick={() => setViewMode('cards')} className={`px-4 py-2 rounded-md transition-all border dark:border-gray-700 ${viewMode === 'cards' ? 'bg-blue-500 text-white shadow-sm border-blue-500' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'}`} title="Vista de tarjetas">
                <FontAwesomeIcon icon={faGrip} className="h-4 w-4" />
              </button>
              <button onClick={() => setViewMode('table')} className={`px-4 py-2 rounded-md transition-all border dark:border-gray-700 ${viewMode === 'table' ? 'bg-blue-500 text-white shadow-sm border-blue-500' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'}`} title="Vista de tabla">
                <FontAwesomeIcon icon={faTable} className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
          )}
        </div>
      }
      viewModal={{
        isOpen: viewOpen,
        onClose: closeView,
        title: viewUser ? `Detalle: ${viewUser.firstName || ''} ${viewUser.lastName || ''}`.trim() || viewUser.email : 'Detalle de Usuario',
        subtitle: undefined,
        size: 'lg',
        actions: [
          ...(canManage
            ? [
                {
                  label: 'Editar',
                  onClick: () => {
                    if (viewUser) openEdit(viewUser);
                    closeView();
                  },
                  variant: 'secondary',
                } as const,
                ...(viewUser?.tieneCuenta === false ? [] : [{
                  label: 'Cambiar contraseña',
                  onClick: () => {
                    if (viewUser) openPassword(viewUser);
                    closeView();
                  },
                  variant: 'ghost',
                } as const]),
              ]
            : []),
          {
            label: 'Cancelar',
            onClick: closeView,
            variant: 'ghost',
          },
        ],
        content: viewUser ? (
          <div className="flex flex-col h-[550px] -mx-6 -mb-6">
            {/* Tabs Header */}
            <div className="z-20 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-sm shrink-0">
              <div className="flex">
                <button type="button" onClick={() => setViewActiveTab('general')} className={`flex-1 px-4 py-3.5 text-sm font-bold whitespace-nowrap transition-all border-b-2 flex items-center justify-center gap-2 ${viewActiveTab === 'general' ? 'border-blue-500 text-blue-500 bg-blue-50/30 dark:bg-blue-500/10' : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'}`}>
                  <FontAwesomeIcon icon={faUser} className="text-xs" />
                  Personales
                </button>
                <button type="button" onClick={() => setViewActiveTab('domicilio')} className={`flex-1 px-4 py-3.5 text-sm font-bold whitespace-nowrap transition-all border-b-2 flex items-center justify-center gap-2 ${viewActiveTab === 'domicilio' ? 'border-blue-500 text-blue-500 bg-blue-50/30 dark:bg-blue-500/10' : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'}`}>
                  <FontAwesomeIcon icon={faMapMarkerAlt} className="text-xs" />
                  Domicilio
                </button>
                <button type="button" onClick={() => setViewActiveTab('bancarios')} className={`flex-1 px-4 py-3.5 text-sm font-bold whitespace-nowrap transition-all border-b-2 flex items-center justify-center gap-2 ${viewActiveTab === 'bancarios' ? 'border-blue-500 text-blue-500 bg-blue-50/30 dark:bg-blue-500/10' : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'}`}>
                  <FontAwesomeIcon icon={faUniversity} className="text-xs" />
                  Bancarios
                  {((viewUser.metadata?.solicitaCreacionCuenta && !viewUser.metadata?.cuentaBancariaConfirmada) || (viewUser.metadata?.solicitaCambioCuenta && !viewUser.metadata?.cambioCuentaConfirmada)) && <FontAwesomeIcon icon={faBell} className="text-xs text-amber-500 animate-pulse" title="Acción bancaria pendiente" />}
                </button>
                <button type="button" onClick={() => setViewActiveTab('sistema')} className={`flex-1 px-4 py-3.5 text-sm font-bold whitespace-nowrap transition-all border-b-2 flex items-center justify-center gap-2 ${viewActiveTab === 'sistema' ? 'border-blue-500 text-blue-500 bg-blue-50/30 dark:bg-blue-500/10' : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'}`}>
                  <FontAwesomeIcon icon={faUserShield} className="text-xs" />
                  Sistema
                </button>
                <button type="button" onClick={() => setViewActiveTab('proyectos')} className={`flex-1 px-4 py-3.5 text-sm font-bold whitespace-nowrap transition-all border-b-2 flex items-center justify-center gap-2 ${viewActiveTab === 'proyectos' ? 'border-blue-500 text-blue-500 bg-blue-50/30 dark:bg-blue-500/10' : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'}`}>
                  <FontAwesomeIcon icon={faBriefcase} className="text-xs" />
                  Proyectos
                </button>
                {/* Última: las calificaciones de la persona. Una solicitud todavía no es alguien a quien calificar. */}
                {canManage && !viewUser.metadata?.isSolicitud && (
                  <button type="button" onClick={() => setViewActiveTab('calificaciones')} className={`flex-1 px-4 py-3.5 text-sm font-bold whitespace-nowrap transition-all border-b-2 flex items-center justify-center gap-2 ${viewActiveTab === 'calificaciones' ? 'border-blue-500 text-blue-500 bg-blue-50/30 dark:bg-blue-500/10' : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'}`}>
                    <FontAwesomeIcon icon={faStar} className="text-xs" />
                    Calificaciones
                  </button>
                )}
              </div>
            </div>
            {/* Escalera de contratación (29/11/2026): la antigüedad por empleadora y, en rojo, el umbral de 24 meses con plazo fijo. */}
            {!viewUser.metadata?.isSolicitud && <AntiguedadEscaleraFicha userId={viewUser._id} />}

            <div className="flex-1 overflow-y-auto px-8 py-7 space-y-6">
              {viewActiveTab === 'general' && (
                <div className="space-y-6 animate-fadeIn transition-opacity duration-300">
                  <div className="flex justify-between items-start pb-4 border-b border-gray-100 dark:border-gray-800">
                    <div className="flex items-center gap-4">
                      <div className="w-16 h-16 rounded-full bg-blue-500 flex items-center justify-center text-white text-2xl font-bold shadow-md">{viewUser.firstName?.charAt(0) || viewUser.email.charAt(0).toUpperCase()}</div>
                      <div>
                        <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100">{viewUser.firstName || viewUser.lastName ? `${viewUser.firstName || ''} ${viewUser.lastName || ''}`.trim() : viewUser.email.split('@')[0]}</h3>
                        <p className="text-sm text-gray-500">{viewUser.email}</p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <span className={`inline-flex items-center rounded-md px-2 py-1 text-xs font-bold uppercase ${viewUser.metadata?.activo ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>{viewUser.metadata?.activo ? 'Activo' : 'Inactivo'}</span>
                    </div>
                  </div>

                  {canManage && estadoAcceso(viewUser) && (
                    <AccesoPlataforma key={viewUser._id} user={viewUser} onCambio={() => fetchUsers({ silent: true })} />
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-y-6 gap-x-4">
                    {/* Basic Info */}
                    {!!viewUser.metadata?.documento && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faIdCard} className="text-gray-300" />
                          Documento
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{viewUser.metadata.documento}</p>
                      </div>
                    )}

                    {!!viewUser.metadata?.tipoDocumentoId && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faPassport} className="text-gray-300" />
                          Tipo Documento
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{documentTypes.find((dt) => dt.data.id === viewUser.metadata?.tipoDocumentoId)?.name || '—'}</p>
                      </div>
                    )}

                    {!!viewUser.metadata?.fechaNac && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faCalendar} className="text-gray-300" />
                          Fecha Nacimiento
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{formatDate(String(viewUser.metadata.fechaNac))}</p>
                      </div>
                    )}

                    {!!viewUser.metadata?.generoId && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faVenusMars} className="text-gray-300" />
                          Género
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{genders.find((g) => g.data.id === viewUser.metadata?.generoId)?.name || '—'}</p>
                      </div>
                    )}

                    {!!viewUser.metadata?.estadoCivil && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faUser} className="text-gray-300" />
                          Estado Civil
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{viewUser.metadata.estadoCivil}</p>
                      </div>
                    )}

                    {!!viewUser.metadata?.nivelEstudioId && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faGraduationCap} className="text-gray-300" />
                          Nivel de Estudio
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{educationLevels.find((el) => el.data.id === viewUser.metadata?.nivelEstudioId)?.name || '—'}</p>
                      </div>
                    )}

                    {!!(viewUser.metadata?.nacionalidadId || viewUser.metadata?.paisId) && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faPassport} className="text-gray-300" />
                          Nacionalidad
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">
                          {(() => {
                            const targetId = viewUser.metadata?.nacionalidadId || viewUser.metadata?.paisId;
                            const list = nationalities.length > 0 ? nationalities : countries;
                            const nombre = list.find((n) => n.data.id === targetId)?.name || '—';
                            // Sin esto el dato de "nacionalizado/a" se cargaba y no se volvía a ver
                            // en ningún lado: quedaba invisible fuera del formulario de edición.
                            return viewUser.metadata?.nacionalizado ? `${nombre} (Nacionalizado/a)` : nombre;
                          })()}
                        </p>
                        {viewUser.metadata?.nacionalizado && viewUser.metadata?.paisNacimientoId && (
                          <p className="text-xs text-gray-500 dark:text-gray-400">Nació en {countries.find((c) => c.data.id === viewUser.metadata?.paisNacimientoId)?.name || '—'}</p>
                        )}
                      </div>
                    )}

                    {/* Sin «Obra Social» (13/11/2026): se declara en el CONTRATO, no en la persona; el formulario ya no la pide. */}

                    {!!viewUser.metadata?.cuit && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faIdCard} className="text-gray-300" />
                          CUIT / CUIL
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{viewUser.metadata.cuit}</p>
                      </div>
                    )}

                    {/* El email también como campo (01/12/2026), además de debajo del nombre: se copia de acá como el documento. */}
                    {!!viewUser.email && (
                      <div className="space-y-1 md:col-span-2">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faEnvelope} className="text-gray-300" />
                          Email
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200 break-all">{viewUser.email}</p>
                      </div>
                    )}

                  </div>
                </div>
              )}

              {viewActiveTab === 'domicilio' && (
                <div className="space-y-6 animate-fadeIn transition-opacity duration-300">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-y-6 gap-x-4">
                    {!!viewUser.metadata?.paisId && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faMapMarkerAlt} className="text-gray-300" />
                          País
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{paisesResidencia.find((p) => p.data?.id === viewUser.metadata?.paisId)?.name || countries.find((c) => c.data.id === viewUser.metadata?.paisId)?.name || '—'}</p>
                      </div>
                    )}

                    {!!viewUser.metadata?.localidad && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faMapMarkerAlt} className="text-gray-300" />
                          Localidad
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{viewUser.metadata.localidad}</p>
                      </div>
                    )}

                    {!!viewUser.metadata?.calle && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faMapMarkerAlt} className="text-gray-300" />
                          Calle
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">
                          {viewUser.metadata.calle} {viewUser.metadata.altura}
                        </p>
                      </div>
                    )}

                    {!!viewUser.metadata?.pisoDepto && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faMapMarkerAlt} className="text-gray-300" />
                          Piso/Depto
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{viewUser.metadata.pisoDepto}</p>
                      </div>
                    )}

                    {!!viewUser.metadata?.codigoPostal && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faMapMarkerAlt} className="text-gray-300" />
                          Código Postal
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{viewUser.metadata.codigoPostal}</p>
                      </div>
                    )}

                    {!!viewUser.metadata?.telefono && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faUser} className="text-gray-300" />
                          Teléfono
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{viewUser.metadata.telefono}</p>
                      </div>
                    )}


                  </div>
                </div>
              )}

              {viewActiveTab === 'bancarios' && (
                <div className="space-y-6 animate-fadeIn transition-opacity duration-300">
                  {viewUser.metadata?.solicitaCreacionCuenta && !viewUser.metadata?.cuentaBancariaConfirmada && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-900/20 p-4">
                      <FontAwesomeIcon icon={faBell} className="text-amber-500 mt-0.5 animate-pulse shrink-0" />
                      <div className="flex-1">
                        <p className="text-sm font-bold text-amber-800 dark:text-amber-300">Acción pendiente: crear cuenta bancaria</p>
                        <p className="text-xs text-amber-700 dark:text-amber-400/90 mt-0.5">
                          El usuario indicó que <strong>no tiene banco</strong> y solicitó que le creen una cuenta. Cargá sus datos bancarios (Editar) y luego confirmá.
                        </p>
                      </div>
                      {(() => {
                        const tieneDatos = !!(viewUser.metadata?.bancoId || viewUser.metadata?.cbu);
                        return (
                          <button type="button" onClick={() => handleConfirmarCuenta(viewUser)} disabled={!tieneDatos} title={tieneDatos ? 'Confirmar que la cuenta fue creada y los datos cargados' : 'Cargá primero los datos bancarios (Editar)'} className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                            <FontAwesomeIcon icon={faCheck} />
                            Confirmar cuenta creada
                          </button>
                        );
                      })()}
                    </div>
                  )}

                  {/* Sin banco, pero NO pidió que le abran una: trae la suya u otra situación. Se dice cuál. */}
                  {viewUser.metadata?.tipoEntidadFinanciera === 'sin_banco' && motivoSinBancoDe(viewUser.metadata) && motivoSinBancoDe(viewUser.metadata) !== 'crear_cuenta' && (
                    <div className={`flex items-start gap-3 rounded-lg border p-4 ${esperaDatosDeCuenta(viewUser.metadata) ? 'border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-900/20' : 'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20'}`}>
                      <FontAwesomeIcon icon={esperaDatosDeCuenta(viewUser.metadata) ? faBell : faInfoCircle} className={`mt-0.5 shrink-0 ${esperaDatosDeCuenta(viewUser.metadata) ? 'text-amber-500' : 'text-blue-500'}`} />
                      <div>
                        <p className={`text-sm font-bold ${esperaDatosDeCuenta(viewUser.metadata) ? 'text-amber-800 dark:text-amber-300' : 'text-blue-800 dark:text-blue-300'}`}>{esperaDatosDeCuenta(viewUser.metadata) ? 'Pendiente: datos de su cuenta' : 'Declaró no tener banco'}</p>
                        <p className={`text-xs mt-0.5 ${esperaDatosDeCuenta(viewUser.metadata) ? 'text-amber-700 dark:text-amber-400/90' : 'text-blue-700 dark:text-blue-400/90'}`}>{resumenSinBanco(viewUser.metadata)}</p>
                      </div>
                    </div>
                  )}

                  {!!viewUser.metadata?.cuentaBancariaConfirmada && (
                    <div className="flex items-start gap-3 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-900/20 p-4">
                      <FontAwesomeIcon icon={faCheck} className="text-emerald-500 mt-0.5 shrink-0" />
                      <div>
                        <p className="text-sm font-bold text-emerald-800 dark:text-emerald-300">Cuenta bancaria creada y confirmada</p>
                        <p className="text-xs text-emerald-700 dark:text-emerald-400/90 mt-0.5">
                          Los datos están cargados en la plataforma y en el banco.
                          {viewUser.metadata?.cuentaBancariaConfirmadaAt && <> Confirmada el {new Date(viewUser.metadata.cuentaBancariaConfirmadaAt).toLocaleDateString('es-AR')}.</>}
                        </p>
                      </div>
                    </div>
                  )}

                  {viewUser.metadata?.solicitaCambioCuenta && !viewUser.metadata?.cambioCuentaConfirmada && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-900/20 p-4">
                      <FontAwesomeIcon icon={faBell} className="text-amber-500 mt-0.5 animate-pulse shrink-0" />
                      <div className="flex-1">
                        <p className="text-sm font-bold text-amber-800 dark:text-amber-300">Acción pendiente: cambio de datos bancarios</p>
                        <p className="text-xs text-amber-700 dark:text-amber-400/90 mt-0.5">
                          El usuario <strong>solicitó cambiar sus datos bancarios</strong>. Aplicá el cambio en el banco/FRAME y luego confirmá acá.
                        </p>
                      </div>
                      <button type="button" onClick={() => handleConfirmarCambio(viewUser)} title="Confirmar que el cambio fue aplicado en el banco/FRAME" className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors">
                        <FontAwesomeIcon icon={faCheck} />
                        Confirmar cambio realizado
                      </button>
                    </div>
                  )}

                  {!!viewUser.metadata?.cambioCuentaConfirmada && (
                    <div className="flex items-start gap-3 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-900/20 p-4">
                      <FontAwesomeIcon icon={faCheck} className="text-emerald-500 mt-0.5 shrink-0" />
                      <div>
                        <p className="text-sm font-bold text-emerald-800 dark:text-emerald-300">Cambio de datos bancarios confirmado</p>
                        <p className="text-xs text-emerald-700 dark:text-emerald-400/90 mt-0.5">
                          El cambio fue aplicado en la plataforma y en el banco/FRAME.
                          {viewUser.metadata?.cambioCuentaConfirmadaAt && <> Confirmado el {new Date(viewUser.metadata.cambioCuentaConfirmadaAt).toLocaleDateString('es-AR')}.</>}
                        </p>
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-y-6 gap-x-4">
                    {!!viewUser.metadata?.bancoId && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faUniversity} className="text-gray-300" />
                          Banco
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{banks.find((b) => b.data.id === viewUser.metadata?.bancoId)?.name || '—'}</p>
                      </div>
                    )}

                    {!!viewUser.metadata?.cbu && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faCreditCard} className="text-gray-300" />
                          CBU / CVU
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200 tracking-wider transition-all hover:bg-gray-100 dark:hover:bg-gray-800 rounded px-1 -mx-1">{viewUser.metadata.cbu}</p>
                      </div>
                    )}

                    {!!viewUser.metadata?.tipoDeCuentaBancaria && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faUniversity} className="text-gray-300" />
                          Tipo de Cuenta
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{viewUser.metadata.tipoDeCuentaBancaria}</p>
                      </div>
                    )}

                    {!!viewUser.metadata?.nroDeCuentaBancaria && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faCreditCard} className="text-gray-300" />
                          Número de Cuenta
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{viewUser.metadata.nroDeCuentaBancaria}</p>
                      </div>
                    )}

                    {!!viewUser.metadata?.aliasBancario && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faUniversity} className="text-gray-300" />
                          Alias Bancario
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{viewUser.metadata.aliasBancario}</p>
                      </div>
                    )}
                  </div>
                  {/* A nombre de quién se cobra y los terceros que facturan por la persona (13/12/2026, ver compartido/cuentasDeTerceros.ts). */}
                  {cobraEnDe(viewUser.metadata) !== "propia" && (
                    <div className="space-y-2">
                      <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Cobra {cobraEnDe(viewUser.metadata) === "ambas" ? "en su cuenta y por terceros" : "por un tercero"}</p>
                      {(viewUser.metadata?.cuentasDeTerceros || []).map((c) => (
                        <div key={c.cuit} className="rounded-lg border border-gray-200 dark:border-gray-700 px-4 py-3">
                          <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">
                            {c.nombre} <span className="ml-1 font-mono text-[12px] font-normal text-gray-500 dark:text-gray-400">{formatCuit(c.cuit)}</span>
                          </p>
                          {c.vinculo && <p className="text-[12px] text-gray-500 dark:text-gray-400">{c.vinculo}</p>}
                          <p className="mt-1 text-[12px] text-gray-600 dark:text-gray-300">
                            {[banks.find((b) => b.data.id === c.bancoId)?.name, c.tipoDeCuentaBancaria, c.cbu && `CBU/CVU ${c.cbu}`, c.aliasBancario && `Alias ${c.aliasBancario}`, c.nroDeCuentaBancaria && `Cuenta ${c.nroDeCuentaBancaria}`].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {viewActiveTab === 'sistema' && (
                <div className="space-y-6 animate-fadeIn transition-opacity duration-300">
                  {/* Las mismas secciones que la pestaña Sistema del formulario, en solo lectura: lo
                      que se ve acá es exactamente lo que se edita allá. */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {!!viewUser.metadata?.numeroLegajoTango && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faIdCard} className="text-gray-300" />
                          Legajo Memo
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{viewUser.metadata.numeroLegajoTango}</p>
                      </div>
                    )}

                    {/*
                      SIN CONDICIÓN, a diferencia de los demás campos de la ficha: acá el "no" es
                      información. Los otros se esconden cuando están vacíos porque un dato que falta
                      no dice nada; "no está afiliado" sí dice algo —es lo que define si corresponde
                      retenerle la cuota sindical— y esconderlo obligaría a abrir el formulario de
                      edición para enterarse.
                    */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                        <FontAwesomeIcon icon={faPeopleGroup} className="text-gray-300" />
                        Afiliación sindical
                      </label>
                      {viewUser.metadata?.afiliadoAlSindicato ? (
                        (() => {
                          const suyos = (viewUser.metadata?.sindicatoIds || []).map((id) => sindicatos.find((s) => s._id === id)).filter(Boolean) as SimpleCatalogItem[];
                          /*
                            Afiliado/a sin ningún gremio se lee como NO afiliado/a, no como un tercer
                            estado: el formulario ya no deja guardarlo, y sin el gremio el dato no
                            distingue nada de quien no está afiliado. Queda como red para lo que
                            hubiera quedado cargado antes de esa validación.
                          */
                          if (suyos.length === 0) return <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">No afiliado/a</p>;
                          return (
                            <div className="flex flex-wrap gap-1.5">
                              {suyos.map((sind) => {
                                const sigla = typeof sind.sigla === 'string' ? sind.sigla.trim() : '';
                                return (
                                  <span
                                    key={sind._id}
                                    title={sind.name}
                                    className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800"
                                  >
                                    {sigla || sind.name}
                                  </span>
                                );
                              })}
                            </div>
                          );
                        })()
                      ) : (
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">No afiliado/a</p>
                      )}
                    </div>

                    {viewUser.hireDate && (
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                          <FontAwesomeIcon icon={faBriefcase} className="text-gray-300" />
                          Fecha de Ingreso
                        </label>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{formatDate(String(viewUser.hireDate))}</p>
                      </div>
                    )}

                    {(() => {
                      const totalDaysCount =
                        (viewUser.metadata?.projects as any[])?.reduce((acc: number, p: any) => {
                          return acc + (p.contracts?.reduce((pAcc: number, c: any) => pAcc + (c.cantidad_jornadas_laborales || 0), 0) || 0);
                        }, 0) || 0;

                      // Si la persona está en ARCA, manda esa cuenta (días trabajados según Simplificación Registral).
                      const arca = viewUser.antiguedadArca || null;
                      if (!arca && totalDaysCount === 0) return null;

                      return (
                        <div className="space-y-1">
                          <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                            <FontAwesomeIcon icon={faClock} className="text-gray-300" />
                            Antigüedad Total
                            {arca && <span className="px-1 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 text-[8px]" title="Según las relaciones laborales registradas en ARCA (Documentos → Antigüedad ARCA)">ARCA</span>}
                          </label>
                          <div>
                            <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">
                              {arca ? arca.texto : diasComoAniosMesesDias(totalDaysCount)}
                            </p>
                            <p className="text-[10px] text-gray-400 mt-0.5">
                              {arca ? `(${arca.diasTrabajados} días trabajados en ${arca.cantidadContratos} ${arca.cantidadContratos === 1 ? 'relación' : 'relaciones'}${totalDaysCount > 0 ? ` · ${totalDaysCount} jornadas en WeProdu` : ''})` : `(${totalDaysCount} días en total)`}
                            </p>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  <div className="space-y-4 pt-4 border-t border-gray-100 dark:border-gray-800">
                    {viewUser.roles.length > 0 && (
                      <div>
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2 mb-3">
                          <FontAwesomeIcon icon={faUserShield} className="text-gray-300" />
                          Roles de Sistema
                        </label>
                        <div className="flex flex-wrap gap-2">
                          {viewUser.roles.map((role) => {
                            // Se destaca el rol que carga novedades —lo que antes era «coordinador»—, ahora por permiso.
                            const isCoord = (role.permissions || []).includes(MOBILE_ACTIVITY_LOGS);
                            const classes = isCoord ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 border border-amber-200 dark:border-amber-800' : 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300 border border-blue-200 dark:border-blue-800';

                            return (
                              <span key={role._id} className={`inline-flex items-center px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider ${classes}`}>
                                {role.name}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {(() => {
                      const rfIds = viewUser.metadata?.rolesFrameIds || (viewUser.metadata as any)?.roles_frame;
                      if (!rfIds || rfIds.length === 0) return null;
                      return (
                        <div>
                          <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2 mb-3">
                            <FontAwesomeIcon icon={faLayerGroup} className="text-gray-300" />
                            Roles Empresa
                          </label>
                          <div className="flex flex-wrap gap-2">
                            {rfIds.map((rf: any, idx: number) => {
                              const roleFrameId = typeof rf === 'string' ? rf : rf._id;
                              const roleFrameObj = allRoleFrames.find((item) => item._id === roleFrameId);
                              const roleFrameName = roleFrameObj ? roleFrameObj.name : typeof rf === 'object' ? rf.name : roleFrameId;
                              return (
                                <span key={idx} className="inline-flex items-center px-2.5 py-1 rounded-md text-[10px] font-bold bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300 border border-purple-200 dark:border-purple-800 uppercase tracking-tight">
                                  {roleFrameName}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/*
                    TÉRMINOS Y CONDICIONES, sin condición: «no los aceptó» también es un dato. Se ve qué
                    aceptó, qué versión, cuándo y desde dónde, y el texto exacto de esa versión aunque
                    después se haya editado.
                  */}
                  <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2 mb-3">
                      <FontAwesomeIcon icon={faFileSignature} className="text-gray-300" />
                      Términos y condiciones
                    </label>
                    {viewUser.metadata?.terminosAceptados ? (
                      (() => {
                        const t = viewUser.metadata.terminosAceptados;
                        const cuando = new Date(t.aceptadoEl).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
                        return (
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="space-y-0.5">
                              <p className="text-sm font-semibold text-gray-700 dark:text-gray-200 flex items-center gap-2">
                                <FontAwesomeIcon icon={faCircleCheck} className="text-emerald-500" />
                                Aceptó «{t.titulo}»<span className="text-xs font-normal text-gray-500">· versión {t.version}</span>
                              </p>
                              <p className="text-xs text-gray-500">
                                El {cuando}
                                {t.ip ? ` · desde la IP ${t.ip}` : ''}
                              </p>
                            </div>
                            <button type="button" onClick={() => verTerminosAceptados(t)} disabled={cargandoTerminos} className="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 flex items-center gap-2">
                              <FontAwesomeIcon icon={cargandoTerminos ? faSpinner : faFileSignature} spin={cargandoTerminos} />
                              Ver texto aceptado
                            </button>
                          </div>
                        );
                      })()
                    ) : (
                      <div>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">Sin aceptación registrada</p>
                        <p className="text-xs text-gray-400 mt-0.5">Se guarda cuando la persona se registra con un link y hay términos vigentes.</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {viewActiveTab === 'proyectos' && (
                <div className="space-y-4 animate-fadeIn transition-opacity duration-300">
                  {viewUser.metadata?.projects && viewUser.metadata.projects.length > 0 ? (
                    /*
                      DE LO MÁS NUEVO A LO MÁS VIEJO (pedido del 20/10/2026): los proyectos por su contrato
                      más reciente y, adentro, los contratos igual (`ordenarContratosDesc`, la misma regla
                      que elige el contrato que rige). Antes salían en el orden en que se cargaron: el
                      contrato de 2024 arriba y el de este mes al final.
                    */
                    [...viewUser.metadata.projects]
                      .map((up: any) => ({ up, ultimo: ordenarContratosDesc(up.contracts || [])[0] }))
                      .sort((a, b) => fechaISO(b.ultimo?.fecha_alta_contrato).localeCompare(fechaISO(a.ultimo?.fecha_alta_contrato)))
                      .map(({ up }) => up)
                      .map((up: any, upIdx: number) => {
                      const pId = typeof up.projectId === 'object' ? up.projectId?._id : up.projectId;
                      const populatedProject = typeof up.projectId === 'object' ? up.projectId : null;
                      const project = { ...projectMap.get(pId), ...populatedProject };
                      const clientId = typeof project?.clientId === 'object' ? project?.clientId?._id : project?.clientId;
                      const client = allClients.find((c) => c._id === clientId);

                      return (
                        <div key={upIdx} className="bg-gray-50 dark:bg-gray-900/30 border border-gray-100 dark:border-gray-800 rounded-xl overflow-hidden shadow-sm">
                          {/* Project Header */}
                          <div className="bg-white dark:bg-gray-800 px-4 py-3 border-b border-gray-100 dark:border-gray-700 flex flex-col md:flex-row md:items-center justify-between gap-2">
                            <div className="flex flex-col">
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] font-black text-blue-500 uppercase tracking-widest">{client?.name || 'Cliente'}</span>
                                <span className="text-gray-300 dark:text-gray-600">/</span>
                                <span className="text-sm font-bold text-gray-900 dark:text-gray-100">{up.nombre_proyecto || project?.name || 'Proyecto'}</span>
                              </div>
                            </div>
                            {up.nombre_rol_frame && <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300 border border-purple-200 dark:border-purple-800 uppercase tracking-tight self-start">{up.nombre_rol_frame}</span>}
                          </div>

                          {/* Contracts List */}
                          <div className="p-4 space-y-3">
                            {up.contracts && up.contracts.length > 0 ? (
                              ordenarContratosDesc(up.contracts as any[]).map((c: any, cIdx: number) => {
                                // Build standard area data list
                                let standardAreaData: { id: string; name: string }[] = [];

                                // Debug: log shift resolution context (dev only)
                                if (import.meta.env.DEV) {
                                  console.log('DEBUG RESOLUTION:', {
                                    pId,
                                    viewUserId: viewUser?._id,
                                    teamConfig: project?.teamConfig?.length,
                                    coordinatorAssignments: project?.coordinatorAssignments?.length,
                                    areasLoaded: areas.length,
                                    shiftsLoaded: allShifts.length,
                                  });
                                }

                                const userConfig = project?.teamConfig?.find((tc: any) => {
                                  const tcUid = typeof tc.userId === 'object' ? tc.userId?._id : tc.userId;
                                  return String(tcUid) === String(viewUser?._id);
                                });

                                // 1. Priority: Detailed project team configuration (areaShiftAssignments) on the contract or config
                                if (c.areaShiftAssignments && Array.isArray(c.areaShiftAssignments) && c.areaShiftAssignments.length > 0) {
                                  standardAreaData = c.areaShiftAssignments
                                    .map((asa: any) => {
                                      const aId = typeof asa.areaId === 'object' ? asa.areaId?._id : asa.areaId;
                                      const aName = typeof asa.areaId === 'object' ? asa.areaId?.name : areas.find((a) => String(a._id) === String(aId))?.name;
                                      return aName ? { id: String(aId), name: aName } : null;
                                    })
                                    .filter(Boolean) as { id: string; name: string }[];
                                } else if (userConfig?.areaShiftAssignments && userConfig.areaShiftAssignments.length > 0) {
                                  standardAreaData = userConfig.areaShiftAssignments
                                    .map((asa: any) => {
                                      const aId = typeof asa.areaId === 'object' ? asa.areaId?._id : asa.areaId;
                                      const aName = typeof asa.areaId === 'object' ? asa.areaId?.name : areas.find((a) => String(a._id) === String(aId))?.name;
                                      return aName ? { id: String(aId), name: aName } : null;
                                    })
                                    .filter(Boolean) as { id: string; name: string }[];
                                }

                                // 2. Fallback: If coordinator and no detailed config, check coordinatorAssignments
                                const hasCoordAssignments =
                                  project?.coordinatorAssignments?.some((asm: any) => {
                                    const uid = typeof asm.userId === 'object' ? asm.userId?._id : asm.userId;
                                    return String(uid) === String(viewUser?._id);
                                  }) || false;

                                const isCoord = hasCoordAssignments || cargaNovedades(viewUser?.roles) || viewUser?.firstName?.toLowerCase().includes('coordinador') || viewUser?.lastName?.toLowerCase().includes('coordinador') || (up.nombre_rol_frame && String(up.nombre_rol_frame).toLowerCase().includes('coordinador')) || (c.nombre_rol_frame && String(c.nombre_rol_frame).toLowerCase().includes('coordinador')) || (viewUser?.externalInfo?.rolFrames && viewUser.externalInfo.rolFrames.some((rf: string) => rf.toLowerCase().includes('coordinador')));

                                if (standardAreaData.length === 0 && isCoord && project?.coordinatorAssignments) {
                                  const myAssignments = project.coordinatorAssignments.filter((asm: any) => {
                                    const uid = typeof asm.userId === 'object' ? asm.userId?._id : asm.userId;
                                    return String(uid) === String(viewUser?._id);
                                  });
                                  const areaIds = Array.from(new Set(myAssignments.map((asm: any) => (typeof asm.areaId === 'object' ? asm.areaId?._id : asm.areaId))));
                                  standardAreaData = areaIds
                                    .map((id) => {
                                      const a = areas.find((area) => String(area._id) === String(id));
                                      return a ? { id: String(a._id), name: a.name } : null;
                                    })
                                    .filter(Boolean) as { id: string; name: string }[];
                                }

                                // 3. Fallback: Global user area (legacy/basic) or contract nombre_area
                                if (standardAreaData.length === 0) {
                                  const userAreaId = typeof viewUser?.areaId === 'object' ? viewUser?.areaId?._id : viewUser?.areaId;
                                  const userAreaName = typeof viewUser?.areaId === 'object' ? viewUser?.areaId?.name : areas.find((a) => String(a._id) === String(userAreaId))?.name;
                                  const areaName = userAreaName || c.nombre_area;
                                  if (areaName) {
                                    standardAreaData = [{ id: String(userAreaId || ''), name: areaName }];
                                  }
                                }

                                // Resolve standard assignments list of { areaName, shiftNames }
                                const standardAssignments: { areaName: string; shiftNames: string[] }[] = [];

                                standardAreaData.forEach((ad) => {
                                  // Resolve shifts for this area
                                  let shiftsForArea: string[] = [];

                                  // Find assignments in contract or config (no exclusion of coordinated shifts)
                                  const contractAssign = c.areaShiftAssignments?.find((a: any) => String(typeof a.areaId === 'object' ? a.areaId?._id : a.areaId) === String(ad.id));
                                  const configAssign = userConfig?.areaShiftAssignments?.find((a: any) => String(typeof a.areaId === 'object' ? a.areaId?._id : a.areaId) === String(ad.id));
                                  const areaAssign = contractAssign || configAssign;

                                  if (areaAssign) {
                                    const sids = areaAssign.shiftIds || [];
                                    sids.forEach((sid: any) => {
                                      const actualSid = typeof sid === 'object' ? sid?._id : sid;
                                      const shift = allShifts.find((s) => String(s._id) === String(actualSid));
                                      if (shift) {
                                        const timeStr = horarioEntreParentesis(project, areaAssign.sedeId ?? null, shift);
                                        shiftsForArea.push(`${shift.name}${timeStr}`);
                                      }
                                    });
                                  }

                                  // Fallback: if no areaAssign found, check coordinator assignments for shifts in this area
                                  if (shiftsForArea.length === 0 && project?.coordinatorAssignments) {
                                    const coordForArea = project.coordinatorAssignments.filter((asm: any) => {
                                      const uid = typeof asm.userId === 'object' ? asm.userId?._id : asm.userId;
                                      const aid = typeof asm.areaId === 'object' ? asm.areaId?._id : asm.areaId;
                                      return String(uid) === String(viewUser?._id) && String(aid) === String(ad.id);
                                    });
                                    coordForArea.forEach((asm: any) => {
                                      const sId = typeof asm.shiftId === 'object' ? asm.shiftId?._id : asm.shiftId;
                                      const shift = allShifts.find((s) => String(s._id) === String(sId));
                                      if (shift) {
                                        const timeStr = horarioEntreParentesis(project, asm.sedeId ?? null, shift);
                                        shiftsForArea.push(`${shift.name}${timeStr}`);
                                      }
                                    });
                                  }

                                  // Last resort fallback: single shift fields
                                  if (shiftsForArea.length === 0) {
                                    const shiftIdFromUser = viewUser?.turnos && viewUser.turnos.length > 0 ? (typeof viewUser.turnos[0] === 'object' ? viewUser.turnos[0]._id : viewUser.turnos[0]) : undefined;
                                    const finalShiftId = c.shiftId || userConfig?.shiftId || shiftIdFromUser;
                                    const shift = allShifts.find((sh) => String(sh._id) === String(finalShiftId));
                                    if (shift) {
                                      const timeStr = horarioEntreParentesis(project, null, shift);
                                      shiftsForArea.push(`${shift.name}${timeStr}`);
                                    } else if (c.nombre_turno) {
                                      shiftsForArea.push(c.nombre_turno);
                                    }
                                  }

                                  if (shiftsForArea.length > 0) {
                                    standardAssignments.push({ areaName: ad.name, shiftNames: shiftsForArea });
                                  }
                                });

                                if (standardAssignments.length === 0) {
                                  standardAssignments.push({
                                    areaName: c.nombre_area || 'Área sin especificar',
                                    shiftNames: ['Sin asignar'],
                                  });
                                }

                                // Resolve coordinated assignments
                                const coordinatedAssignments: { areaName: string; shiftNames: string[] }[] = [];
                                if (project && project.coordinatorAssignments) {
                                  const myCoordinated =
                                    project.coordinatorAssignments.filter((asm: any) => {
                                      const uid = typeof asm.userId === 'object' ? asm.userId?._id : asm.userId;
                                      return String(uid) === String(viewUser?._id);
                                    }) || [];

                                  const coordGroups: { [key: string]: { areaName: string; shiftNames: string[] } } = {};
                                  myCoordinated.forEach((asm: any) => {
                                    const aId = typeof asm.areaId === 'object' ? asm.areaId?._id : asm.areaId;
                                    const aName = typeof asm.areaId === 'object' ? asm.areaId?.name : areas.find((a) => String(a._id) === String(aId))?.name || 'Área Supervisada';
                                    const sId = typeof asm.shiftId === 'object' ? asm.shiftId?._id : asm.shiftId;
                                    const shift = allShifts.find((s) => String(s._id) === String(sId));
                                    const sName = shift ? `${shift.name}${horarioEntreParentesis(project, asm.sedeId ?? null, shift)}` : typeof asm.shiftId === 'object' ? asm.shiftId?.name : undefined;

                                    if (aId && sName) {
                                      const key = String(aId);
                                      if (!coordGroups[key]) {
                                        coordGroups[key] = { areaName: aName, shiftNames: [] };
                                      }
                                      if (!coordGroups[key].shiftNames.includes(sName)) {
                                        coordGroups[key].shiftNames.push(sName);
                                      }
                                    }
                                  });

                                  Object.values(coordGroups).forEach((group) => {
                                    coordinatedAssignments.push(group);
                                  });
                                }

                                return (
                                  <div key={cIdx} className="bg-white dark:bg-gray-800/50 rounded-lg p-3 border border-gray-100 dark:border-gray-700/50 shadow-sm transition-all hover:border-blue-200 dark:hover:border-blue-800">
                                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                      <div className="flex items-center gap-2">
                                        <FontAwesomeIcon icon={faFileContract} className="text-blue-500 text-xs" />
                                        <span className="text-xs font-bold text-gray-700 dark:text-gray-300">{c.nombre_contrato || 'Contrato'}</span>
                                      </div>
                                      <div className="flex gap-2">
                                        {c.nombre_sede && <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400 border border-gray-200 dark:border-gray-600">{c.nombre_sede}</span>}
                                        {c.nombre_estado_empleado ? <EstadoBadge name={c.nombre_estado_empleado} className="text-[10px]" /> : null}
                                      </div>
                                    </div>

                                    <div className="space-y-3 pt-2 mt-2 border-t border-gray-100 dark:border-gray-700/50">
                                      <div className="grid grid-cols-2 gap-3 text-[11px]">
                                        <div className="space-y-0.5">
                                          <label className="text-[9px] font-black text-gray-400 uppercase tracking-widest block">Periodo</label>
                                          <p className="font-semibold text-gray-600 dark:text-gray-400">
                                            {c.fecha_alta_contrato ? formatDate(c.fecha_alta_contrato) : '?'} - {c.fecha_baja_contrato ? formatDate(c.fecha_baja_contrato) : 'Indef.'}
                                          </p>
                                        </div>
                                        <div className="space-y-0.5">
                                          <label className="text-[9px] font-black text-gray-400 uppercase tracking-widest block">Horario General</label>
                                          <div className="flex items-center gap-1.5 font-semibold text-gray-600 dark:text-gray-400">
                                            <FontAwesomeIcon icon={faClock} className="text-amber-500 text-[10px]" />
                                            {c.hora_inicio && c.hora_fin ? `${c.hora_inicio} - ${c.hora_fin}` : 'Sin horario'}
                                          </div>
                                        </div>
                                      </div>

                                      <div className="space-y-2 text-[11px] bg-slate-50/50 dark:bg-slate-900/30 p-2 rounded-lg border border-slate-100 dark:border-slate-800/50">
                                        <div>
                                          <label className="text-[9px] font-black text-blue-500 uppercase tracking-widest block mb-1">Área / Turno</label>
                                          <div className="flex flex-wrap gap-1.5 items-center">
                                            <FontAwesomeIcon icon={faGrip} className="text-blue-500 text-[10px] shrink-0" />
                                            {standardAssignments.map((sa, idx) => (
                                              <span key={idx} className="inline-flex flex-wrap items-center px-1.5 py-0.5 rounded text-[10px] bg-blue-50 text-blue-800 dark:bg-blue-900/20 dark:text-blue-300 border border-blue-100 dark:border-blue-800/50">
                                                <span className="font-bold mr-1">{sa.areaName}:</span>
                                                <span>{sa.shiftNames.join(', ')}</span>
                                              </span>
                                            ))}
                                          </div>
                                        </div>

                                        {coordinatedAssignments.length > 0 && (
                                          <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800/50">
                                            <label className="text-[9px] font-black text-amber-500 uppercase tracking-widest block mb-1">Área / Turno Supervisado</label>
                                            <div className="flex flex-wrap gap-1.5 items-center">
                                              <FontAwesomeIcon icon={faGrip} className="text-amber-500 text-[10px] shrink-0" />
                                              {coordinatedAssignments.map((ca, idx) => (
                                                <span key={idx} className="inline-flex flex-wrap items-center px-1.5 py-0.5 rounded text-[10px] bg-amber-50 text-amber-800 dark:bg-amber-900/20 dark:text-amber-300 border border-amber-100 dark:border-amber-800/50">
                                                  <span className="font-bold mr-1">{ca.areaName}:</span>
                                                  <span>{ca.shiftNames.join(', ')}</span>
                                                </span>
                                              ))}
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })
                            ) : (
                              <div className="text-center py-4 text-xs text-gray-400 italic">No hay contratos registrados para este proyecto.</div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="flex flex-col items-center justify-center py-12 text-center space-y-4">
                      <div className="w-16 h-16 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
                        <FontAwesomeIcon icon={faBriefcase} className="text-2xl text-gray-300" />
                      </div>
                      <div className="space-y-1">
                        <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100">Sin proyectos asignados</h4>
                        <p className="text-xs text-gray-500">Este usuario aún no tiene participación en proyectos.</p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {viewActiveTab === 'calificaciones' && canManage && !viewUser.metadata?.isSolicitud && (
                <div className="animate-fadeIn">
                  <CalificacionesPanel
                    userKey={viewUser._id}
                    ayuda="Calificá su actuación por algún motivo en especial."
                    cargar={() => calificacionesAPI.historial(viewUser._id)}
                    calificar={(c) => calificacionesAPI.calificar(viewUser._id, c, 'usuarios')}
                    onCalificada={() => cargarCalificaciones(users)}
                  />
                </div>
              )}
            </div>
          </div>
        ) : null,
      }}
    >
      {vista === 'cumpleanios' ? (
        <ProximosCumpleanios />
      ) : initialLoading || !hasLoaded ? (
        <div className="flex justify-center items-center py-20">
          <LoadingSpinner message="Cargando usuarios..." />
        </div>
      ) : (
        <>
          {/*
            La acción vive ACÁ y no en la fila de secciones de arriba: opera sobre las filas tildadas
            de esta tabla, así que tiene que estar donde está la selección.
          */}
          <div className="flex items-center justify-end gap-3 mb-3">
            {/*
              El «tildar todos» de la vista de tarjetas.

              En la tabla vive en la cabecera de la columna de checks; en tarjetas no hay cabecera, así
              que si no estuviera acá habría que tildar de a una para validar una página entera.
            */}
            {viewMode === 'cards' && validablesEnPantalla.length > 0 && (
              <label className="inline-flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={todosTildados}
                  onChange={alternarTodos}
                  title="Tildar todos los de esta página que estén sin validar y tengan CUIT válido"
                  className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                />
                Tildar todos
              </label>
            )}
            {seleccionados.size > 0 && <span className="text-xs text-gray-500 dark:text-gray-400">{seleccionados.size} seleccionado(s)</span>}
            {seleccionados.size > 0 && (
              <button type="button" onClick={() => setSeleccionados(new Set())} className="text-xs font-semibold text-gray-600 hover:underline dark:text-gray-300">
                Quitar selección
              </button>
            )}
            {totalPages > 1 && (
              <button
                type="button"
                onClick={() => void seleccionarTodasLasPaginas()}
                disabled={trayendoTodos || validandoNombres}
                title="Tildar a todos los que faltan validar con los filtros actuales, en todas las páginas (CUIT válido y nombre sin validar)"
                className="px-3 py-2 rounded border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors inline-flex items-center gap-2 text-sm disabled:opacity-50"
              >
                {trayendoTodos && <FontAwesomeIcon icon={faSpinner} spin className="h-3.5 w-3.5" />}
                {todasLasPaginas && seleccionados.size === todasLasPaginas ? `Todas las páginas (${todasLasPaginas})` : 'Seleccionar todas las páginas'}
              </button>
            )}
            <button
              onClick={() => validarNombresEnArca()}
              disabled={validandoNombres || seleccionados.size === 0}
              title={
                seleccionados.size > 0
                  ? `Confirma el nombre de ${seleccionados.size} persona(s) contra el Padrón de ARCA, con la conexión de Constancia de CUIT.`
                  : 'Tildá las personas a las que les querés validar el nombre contra ARCA.'
              }
              className="px-4 py-2 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors inline-flex items-center gap-2 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <FontAwesomeIcon icon={validandoNombres ? faSpinner : faLandmark} spin={validandoNombres} className="h-3.5 w-3.5" />
              {validandoNombres ? (avanceNombres && avanceNombres.total > TANDA_NOMBRES ? `Validando ${avanceNombres.hechos} de ${avanceNombres.total}…` : 'Validando…') : seleccionados.size > 0 ? `Validar ${seleccionados.size} nombre${seleccionados.size === 1 ? '' : 's'} en ARCA` : 'Validar nombres en ARCA'}
            </button>
          </div>

          {/*
            LA PREGUNTA DE SIEMPRE AL TILDAR EL ENCABEZADO: ¿sólo esta página o todas?

            El check del encabezado tilda la página, y ahí es donde se busca seguir: un botón aparte en
            la barra no se ve como la continuación de ese gesto. Cuando ya se trajeron todas, dice
            cuántas son para que no quede duda de que no son sólo las de la pantalla.
          */}
          {totalPages > 1 && todosTildados && (
            <div className="mb-3 flex flex-wrap items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200">
              {todasLasPaginas && seleccionados.size === todasLasPaginas ? (
                <>
                  Están tildados los <b>{todasLasPaginas}</b> que faltan validar, de todas las páginas.
                  <button type="button" onClick={() => setSeleccionados(new Set())} className="font-semibold underline">
                    Quitar selección
                  </button>
                </>
              ) : (
                <>
                  Están tildados los {validablesEnPantalla.length} validables de esta página.
                  <button type="button" onClick={() => void seleccionarTodasLasPaginas()} disabled={trayendoTodos} className="inline-flex items-center gap-1.5 font-semibold underline disabled:opacity-50">
                    {trayendoTodos && <FontAwesomeIcon icon={faSpinner} spin className="h-3 w-3" />}
                    Seleccionar todos los que faltan validar en todas las páginas
                  </button>
                </>
              )}
            </div>
          )}

          <div className="relative">
            {isFetching && (
              <div className="absolute inset-0 z-10 bg-white/50 dark:bg-gray-900/50 rounded-xl backdrop-blur-[1px]">
                <div className="sticky top-[40vh] flex justify-center w-full">
                  <LoadingSpinner message="Actualizando..." />
                </div>
              </div>
            )}
            {users.length === 0 && !isFetching ? (
              <EmptyState
                icon={faUser}
                title="No se encontraron usuarios"
                description="Ajusta los filtros."
                action={{
                  label: 'Limpiar',
                  onClick: () => {
                    setSearchTerm('');
                    setStartDate('');
                    setEndDate('');
                  },
                }}
              />
            ) : viewMode === 'cards' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mx-0.5 lg:mx-0">
                {users.map((user) => (
                  <UserCard
                    key={user._id}
                    user={user}
                    estadoAcceso={canManage ? estadoAcceso(user) : undefined}
                    allProjects={allProjects}
                    allClients={allClients}
                    vacations={allVacations}
                    onClick={() => openView(user)}
                    seleccionado={seleccionados.has(user._id)}
                    seleccionable={puedeValidarse(user)}
                    motivoNoSeleccionable={user.metadata?.nombreValidadoArcaAt ? 'El nombre ya está validado en ARCA: no hace falta volver a consultarlo' : 'Sin un CUIT válido no se puede consultar el Padrón'}
                    onToggleSeleccion={() => alternarUno(user._id)}
                    calificacion={calificaciones[user._id]}
                    onCalificar={canManage && !user.metadata?.isSolicitud ? () => setCalificandoA(user) : undefined}
                    userLookup={userLookup}
                    allRoleFrames={allRoleFrames}
                    nombreDeBanco={nombreDeBanco}
                    actions={
                      canManage
                        ? [
                            ...(user.metadata?.isSolicitud
                              ? [
                                  {
                                    icon: faPlus,
                                    onClick: (e: any) => {
                                      e.stopPropagation();
                                      openEdit(user);
                                    },
                                    title: 'Aprobar',
                                    className: 'text-green-500',
                                  },
                                ]
                              : []),
                            {
                              icon: faEdit,
                              onClick: (e) => {
                                e.stopPropagation();
                                openEdit(user);
                              },
                              title: 'Editar',
                            },
                            ...(user.tieneCuenta === false ? [] : [{
                              icon: faKey,
                              onClick: (e: React.MouseEvent) => {
                                e.stopPropagation();
                                openPassword(user);
                              },
                              title: 'Password',
                            }]),
                            ...(!user.metadata?.isSolicitud
                              ? [
                                  {
                                    icon: faStar,
                                    onClick: (e: any) => {
                                      e.stopPropagation();
                                      setCalificandoA(user);
                                    },
                                    title: calificaciones[user._id] ? `Calificación ${calificaciones[user._id].promedio.toFixed(1)} · Calificar` : 'Calificar',
                                    className: 'text-amber-500',
                                  },
                                ]
                              : []),
                            ...(!user.isSystem
                              ? [
                                  {
                                    icon: faTrash,
                                    onClick: (e: any) => {
                                      e.stopPropagation();
                                      handleDelete(user);
                                    },
                                    title: 'Eliminar',
                                    className: 'text-red-500',
                                  },
                                ]
                              : [
                                  {
                                    icon: faLock,
                                    onClick: (e: any) => e.stopPropagation(),
                                    title: 'Protegido',
                                    className: 'text-gray-400 cursor-not-allowed',
                                  },
                                ]),
                          ]
                        : undefined
                    }
                  />
                ))}
                {canManage && <Card variant="create" onClick={openCreate} header={{ title: 'Nuevo Usuario', subtitle: 'Crear un nuevo usuario', icon: faUser }} />}
              </div>
            ) : (
              <TablaConEncabezadoFijo todasLasFilas={todosLosUsuarios} className="rounded-xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-800/50 shadow-sm" tabla="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50/50 dark:bg-gray-900/30 border-b border-gray-100 dark:border-gray-800">
                    <th className="py-4 px-6 w-10">
                      <input
                        type="checkbox"
                        checked={todosTildados}
                        onChange={alternarTodos}
                        disabled={validablesEnPantalla.length === 0}
                        title="Tildar todos los de esta página que estén sin validar y tengan CUIT válido"
                        className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      />
                    </th>
                    <SortableTh columna="name" activa={sortBy} direccion={sortDir} onSort={toggleSort}>Usuario</SortableTh>
                    <SortableTh columna="roles" activa={sortBy} direccion={sortDir} onSort={toggleSort} className="hidden md:table-cell">Roles</SortableTh>
                    <SortableTh columna="cuit" activa={sortBy} direccion={sortDir} onSort={toggleSort} className="hidden lg:table-cell">CUIT</SortableTh>
                    <th className="py-4 px-6 text-xs font-bold text-gray-400 uppercase tracking-widest text-left hidden xl:table-cell" title="La cuenta propia y las de terceros que facturan por la persona">Cuenta bancaria</th>
                    <SortableTh columna="contratos" activa={sortBy} direccion={sortDir} onSort={toggleSort} className="hidden md:table-cell text-center">Contratos</SortableTh>
                    <th className="py-4 px-6 text-xs font-bold text-gray-400 uppercase tracking-widest text-left" title="Nombre confirmado contra el Padrón de ARCA">ARCA</th>
                    {/* `hidden lg:table-cell`: la tabla ya venía con siete columnas, y en pantallas
                        chicas esta es la primera que sobra — el dato completo sigue en la ficha. */}
                    <th className="py-4 px-6 text-xs font-bold text-gray-400 uppercase tracking-widest hidden lg:table-cell" title="Sindicato al que está afiliada la persona">Sindicato</th>
                    <th className="py-4 px-6 text-xs font-bold text-gray-400 uppercase tracking-widest hidden md:table-cell" title="Promedio de sus calificaciones (1 a 5 estrellas). Click para verlas o calificar.">Calificación</th>
                    <SortableTh columna="estado" activa={sortBy} direccion={sortDir} onSort={toggleSort}>Estado</SortableTh>
                    <th className="col-acciones py-4 px-6 text-xs font-bold text-gray-400 uppercase tracking-widest text-left">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 dark:divide-gray-800">
                  {usuariosEnTabla.map((user) => (
                    <tr key={user._id} className="hover:bg-gray-50/50 dark:hover:bg-gray-900/20 transition-colors cursor-pointer" onClick={() => openView(user)}>
                      {/* `stopPropagation`: la fila entera abre la ficha, y tildar no es abrir. */}
                      <td className="py-4 px-6" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={seleccionados.has(user._id)}
                          onChange={() => alternarUno(user._id)}
                          disabled={!puedeValidarse(user)}
                          title={
                            puedeValidarse(user)
                              ? 'Tildar para validar su nombre contra ARCA'
                              : user.metadata?.nombreValidadoArcaAt
                                ? 'El nombre ya está validado en ARCA: no hace falta volver a consultarlo'
                                : 'Sin un CUIT válido no se puede consultar el Padrón'
                          }
                          className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        />
                      </td>
                      <td className="py-4 px-6">
                        <div className="flex items-center gap-3">
                          <FontAwesomeIcon icon={faUser} className="text-blue-600" />
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-sm font-semibold">{user.firstName || user.lastName ? `${user.firstName || ''} ${user.lastName || ''}`.trim() : user.email.split('@')[0]}</p>
                              <NombreArca
                                estado={estadoNombreArca({ cuit: user.metadata?.cuit, sinCuit: user.metadata?.sinCuit, validadoAt: user.metadata?.nombreValidadoArcaAt })}
                                fecha={user.metadata?.nombreValidadoArcaAt}
                                conInfo
                              />
                              {/*
                                El mismo aviso que la tarjeta, en el ancho que tiene una fila.

                                Acá no entra un recuadro con dos renglones, así que va como badge al
                                lado del nombre — el texto completo está en el `title`. Lo que no
                                podía pasar es que el pedido se viera solo en una de las dos vistas:
                                quien trabaja en tabla nunca se enteraría de a quién hay que
                                abrirle la cuenta. La condición es la misma función que la tarjeta.
                              */}
                              {esperaCuentaBancaria(user.metadata) && (
                                <span
                                  title="Declaró no tener banco y autorizó que se le cree una cuenta a su nombre. Falta hacer el trámite y cargarle el CBU."
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-800 whitespace-nowrap"
                                >
                                  <FontAwesomeIcon icon={faTriangleExclamation} className="h-2.5 w-2.5" />
                                  Falta cuenta
                                </span>
                              )}
                              {(() => {
                                const activeVac = getUserActiveVacation(user._id);
                                if (!activeVac) return null;
                                const dateRangeStr = `Vacaciones: del ${formatDateString(activeVac.startDate)} al ${formatDateString(activeVac.endDate)}`;
                                const fullName = user.firstName || user.lastName ? `${user.firstName || ''} ${user.lastName || ''}`.trim() : user.email.split('@')[0];
                                return (
                                  <button type="button" onClick={(e) => showVacationInfo(user._id, fullName, e)} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/20 hover:border-amber-500/30 transition-all shadow-sm cursor-pointer focus:outline-none" title={dateRangeStr}>
                                    <FontAwesomeIcon icon={faUmbrellaBeach} className="text-[9px] mr-1" />
                                    <span>VACACIONES</span>
                                    <FontAwesomeIcon icon={faInfoCircle} className="text-[9px] ml-1 opacity-75 hover:opacity-100" />
                                  </button>
                                );
                              })()}
                            </div>
                            <p className="text-xs text-gray-500">{user.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-6 hidden md:table-cell">
                        <div className="flex flex-wrap gap-1">
                          {user.roles.map((r) => {
                            const isCoord = (r.permissions || []).includes(MOBILE_ACTIVITY_LOGS);

                            let classes = 'bg-primary-100 dark:bg-primary-900 text-primary-800 dark:text-primary-300';
                            if (isCoord) {
                              classes = 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 border border-amber-200 dark:border-amber-800';
                            }

                            return (
                              <span key={r._id} className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold ${classes}`}>
                                {r.name}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      <td className="py-4 px-6 hidden lg:table-cell">
                        {user.metadata?.cuit ? (
                          <span className="text-xs font-mono text-gray-700 dark:text-gray-300 select-all whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            {formatCuit(user.metadata.cuit)}
                          </span>
                        ) : (
                          <span className="text-xs text-gray-400 dark:text-gray-600">—</span>
                        )}
                      </td>
                      <td className="py-4 px-6 hidden xl:table-cell">
                        {cuentasParaMostrar(user.metadata).length > 0 ? (
                          <CuentasBancariasResumen metadata={user.metadata} nombreDeBanco={nombreDeBanco} variante="tabla" />
                        ) : (
                          <span className="text-xs text-gray-400 dark:text-gray-600">—</span>
                        )}
                      </td>
                      <td className="py-4 px-6 hidden md:table-cell text-center">
                        <span className="text-xs text-gray-500">{(user.metadata?.projects || []).reduce((acc: number, p: any) => acc + (p.contracts || []).filter((c: any) => c?.estadoContrato !== "ANULADO").length, 0)}</span>
                      </td>
                      {/*
                        Columna ARCA: el estado y su acción en la misma celda.

                        El ✓ ya estaba al lado del nombre, pero para arreglar un "sin validar" había
                        que tildar la fila, subir a la barra y apretar el masivo. Para una sola
                        persona son tres pasos y una selección que después hay que limpiar.
                      */}
                      <td className="py-4 px-6 text-center" onClick={(e) => e.stopPropagation()}>
                        {(() => {
                          const estado = estadoNombreArca({ cuit: user.metadata?.cuit, sinCuit: user.metadata?.sinCuit, validadoAt: user.metadata?.nombreValidadoArcaAt });
                          if (estado === 'validado')
                            return (
                              <span title={`Validado en ARCA${user.metadata?.nombreValidadoArcaAt ? ` el ${new Date(user.metadata.nombreValidadoArcaAt).toLocaleDateString()}` : ''}`} className="inline-flex text-green-600 dark:text-green-500">
                                <FontAwesomeIcon icon={faCircleCheck} className="h-4 w-4" />
                              </span>
                            );
                          /*
                            Sin CUIT válido no hay a quién preguntarle. Pero un "—" mudo se lee como
                            una falla del sistema —"no me deja validar y no entiendo por qué"— cuando
                            en realidad es un dato mal cargado. Se dice cuál es el problema.
                          */
                          if (estado === 'no_aplica') {
                            if (user.metadata?.sinCuit) return <span className="text-[11px] font-semibold text-violet-600 dark:text-violet-400" title="Declaró no tener CUIT/CUIL argentino: sus contratos van por el circuito Sin CUIT, no hay nada que consultar">Sin CUIT</span>;
                            const motivo = motivoCuitInvalido(user.metadata?.cuit);
                            return (
                              <button
                                onClick={() => openEdit(user)}
                                title={`${motivo?.detalle || 'No se puede consultar el Padrón con este CUIT.'} — Click para corregirlo.`}
                                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                              >
                                <FontAwesomeIcon icon={faTriangleExclamation} className="h-3 w-3" />
                                {motivo?.corto || 'CUIT inválido'}
                              </button>
                            );
                          }
                          return (
                            <button
                              onClick={() => validarNombresEnArca([user._id])}
                              // Deshabilitado mientras corre CUALQUIER validación —no se pisan entre sí—,
                              // pero el spinner solo gira en la fila que se apretó.
                              disabled={validandoNombres}
                              title="Consultar el Padrón de ARCA y confirmar el nombre de esta persona"
                              className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-semibold border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                            >
                              <FontAwesomeIcon icon={validandoFila === user._id ? faSpinner : faLandmark} spin={validandoFila === user._id} className="h-3 w-3" />
                              Validar
                            </button>
                          );
                        })()}
                      </td>
                      <td className="py-4 px-6 hidden lg:table-cell">
                        {(() => {
                          if (!user.metadata?.afiliadoAlSindicato) return <span className="text-gray-400 dark:text-gray-600">—</span>;
                          const suyos = (user.metadata?.sindicatoIds || []).map((id) => sindicatos.find((sind) => sind._id === id)).filter(Boolean) as SimpleCatalogItem[];
                          // Sin gremio elegido no hay afiliación que mostrar: mismo criterio que la
                          // ficha. El formulario ya no deja guardar ese estado.
                          if (suyos.length === 0) return <span className="text-gray-400 dark:text-gray-600">—</span>;
                          return (
                            <div className="flex flex-wrap gap-1">
                              {suyos.map((sind) => {
                                const sigla = typeof sind.sigla === 'string' ? sind.sigla.trim() : '';
                                return (
                                  <span
                                    key={sind._id}
                                    title={sind.name}
                                    className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800"
                                  >
                                    {sigla || sind.name}
                                  </span>
                                );
                              })}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-4 px-6 hidden md:table-cell" onClick={(e) => e.stopPropagation()}>
                        {/* Las solicitudes no son personas todavía: se califica a la persona, no al pedido. */}
                        {user.metadata?.isSolicitud ? (
                          <span className="text-gray-400 dark:text-gray-600">—</span>
                        ) : (
                          <button type="button" onClick={() => setCalificandoA(user)} title="Ver calificaciones o calificar" className="rounded px-1 py-0.5 hover:bg-amber-50 dark:hover:bg-amber-900/20">
                            <CalificacionPromedio promedio={calificaciones[user._id]?.promedio} cantidad={calificaciones[user._id]?.cantidad} />
                          </button>
                        )}
                      </td>
                      <td className="py-4 px-6">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`text-[10px] font-bold px-2 py-1 rounded uppercase ${user.metadata?.activo ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300' : 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300'}`}>{user.metadata?.activo ? 'Activo' : 'Inactivo'}</span>
                          {canManage && estadoAcceso(user) && (
                            <span className="text-xs text-blue-700 dark:text-blue-300">{estadoAcceso(user)}</span>
                          )}
                          {/* Sin CUIT/CUIL argentino: sus contratos van por el circuito "Sin CUIT". */}
                          {noPoseeCuit(user.metadata?.cuit, user.metadata?.sinCuit) && (
                            <span title="No tiene CUIT/CUIL argentino: sus contratos van por el circuito Sin CUIT" className="text-[10px] font-bold px-2 py-1 rounded uppercase border border-dashed bg-violet-100 text-violet-800 border-violet-500 dark:bg-violet-500/25 dark:text-violet-200 dark:border-violet-400">
                              Sin CUIT
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-4 px-6 text-right">
                        <div className="flex justify-end gap-1">
                          {canManage &&
                            (user.isSystem ? (
                              <div className="p-2 text-gray-400 cursor-not-allowed" title="Usuario del sistema protegido">
                                <FontAwesomeIcon icon={faLock} />
                              </div>
                            ) : (
                              <>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openEdit(user);
                                  }}
                                  className="p-2 text-gray-400 hover:text-primary-600 dark:hover:text-primary-400"
                                  title="Editar usuario"
                                >
                                  <FontAwesomeIcon icon={faEdit} />
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDelete(user);
                                  }}
                                  className="p-2 text-gray-400 hover:text-red-500"
                                  title="Eliminar usuario"
                                >
                                  <FontAwesomeIcon icon={faTrash} />
                                </button>
                              </>
                            ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </TablaConEncabezadoFijo>
            )}
          </div>
          {totalPages > 1 && (
            <div className="mt-8 flex flex-col sm:flex-row items-center justify-between border-t border-gray-200 dark:border-gray-700 pt-6 pb-8 gap-4">
              <div className="flex-1 flex justify-between sm:hidden w-full">
                <button onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))} disabled={currentPage === 1} className="relative inline-flex items-center px-4 py-2 border border-gray-300 text-sm font-medium rounded-md bg-white disabled:opacity-50">
                  Anterior
                </button>
                <button onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))} disabled={currentPage === totalPages} className="ml-3 relative inline-flex items-center px-4 py-2 border border-gray-300 text-sm font-medium rounded-md bg-white disabled:opacity-50">
                  Siguiente
                </button>
              </div>
              <div className="hidden sm:flex-1 sm:flex sm:items-center sm:justify-between w-full">
                <p className="text-sm text-gray-700 dark:text-gray-300">
                  Mostrando <span className="font-semibold text-primary-600">{users.length}</span> de <span className="font-semibold text-primary-600">{totalUsers}</span>
                </p>
                <nav className="relative z-0 inline-flex rounded-md shadow-sm -space-x-px">
                  <button onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))} disabled={currentPage === 1} className="relative inline-flex items-center px-2 py-2 rounded-l-md border border-gray-300 bg-white text-gray-500 hover:bg-gray-50 disabled:opacity-50">
                    <FontAwesomeIcon icon={faChevronLeft} className="h-4 w-4" />
                  </button>
                  {Array.from({ length: totalPages }).map((_, i) => {
                    const p = i + 1;
                    if (p === 1 || p === totalPages || (p >= currentPage - 2 && p <= currentPage + 2)) {
                      return (
                        <button key={p} onClick={() => setCurrentPage(p)} className={`relative inline-flex items-center px-4 py-2 border text-sm font-semibold ${currentPage === p ? 'bg-primary-600 border-primary-600 text-white z-10' : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'}`}>
                          {p}
                        </button>
                      );
                    }
                    if ((p === 2 && currentPage > 4) || (p === totalPages - 1 && currentPage < totalPages - 3))
                      return (
                        <span key={`dots-${p}`} className="relative inline-flex items-center px-4 py-2 border border-gray-300 bg-white text-gray-700">
                          ...
                        </span>
                      );
                    return null;
                  })}
                  <button onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))} disabled={currentPage === totalPages} className="relative inline-flex items-center px-2 py-2 rounded-r-md border border-gray-300 bg-white text-gray-500 hover:bg-gray-50 disabled:opacity-50">
                    <FontAwesomeIcon icon={faChevronRight} className="h-4 w-4" />
                  </button>
                </nav>
              </div>
            </div>
          )}
        </>
      )}
      {vacationModalOpen && selectedVacationUser && (
        <InfoModal
          isOpen={vacationModalOpen}
          onClose={() => {
            setVacationModalOpen(false);
            setSelectedVacationUser(null);
          }}
          title={`Vacaciones de ${selectedVacationUser.name}`}
          size="sm"
        >
          <div className="space-y-4 p-2 text-center">
            <div className="w-16 h-16 bg-amber-500/10 dark:bg-amber-500/20 rounded-full flex items-center justify-center mx-auto text-amber-600 dark:text-amber-400 border border-amber-500/20 dark:border-amber-500/30 shadow-sm">
              <FontAwesomeIcon icon={faUmbrellaBeach} className="text-3xl animate-pulse text-amber-500" />
            </div>
            <div className="space-y-2">
              <p className="text-base font-semibold text-slate-850 dark:text-slate-200">Período de Vacaciones Activo</p>
              {(() => {
                const activeVac = getUserActiveVacation(selectedVacationUser.id);
                if (!activeVac) return <p className="text-sm text-slate-500">No se encontraron vacaciones activas para este colaborador.</p>;
                return (
                  <div className="inline-block bg-slate-50 dark:bg-slate-900/50 rounded-lg p-3 border border-slate-100 dark:border-slate-800 shadow-sm mt-1">
                    <span className="text-lg font-black text-amber-600 dark:text-amber-400">
                      del {formatDateString(activeVac.startDate)} al {formatDateString(activeVac.endDate)}
                    </span>
                  </div>
                );
              })()}
            </div>
          </div>
        </InfoModal>
      )}

      {/* El texto que aceptó, arriba de la ficha. */}
      <InfoModal
        isOpen={!!terminosLeidos}
        onClose={() => setTerminosLeidos(null)}
        title={terminosLeidos?.titulo || 'Términos y condiciones'}
        subtitle={terminosLeidos ? `Versión ${terminosLeidos.version}${terminosLeidos.esLaActual ? '' : ' · después se editó: éste es el texto que aceptó'}` : undefined}
        size="lg"
        zIndex={120}
        actions={[{ label: 'Cerrar', onClick: () => setTerminosLeidos(null), variant: 'primary' }]}
      >
        {terminosLeidos && <RichTextViewer html={terminosLeidos.contenido} className="text-sm text-gray-800 dark:text-gray-200" />}
      </InfoModal>

      <UserFormModal
        isOpen={showModal}
        onClose={closeModal}
        user={editingUser}
        mode={modalMode}
        onSaved={() => {
          invalidateUsersPageCache();
          fetchUsers({ silent: true });
        }}
      />

      {/* Links de registro y quiénes se registraron con ellos. Ver el componente. */}
      <CalificacionesModal
        isOpen={!!calificandoA}
        onClose={() => setCalificandoA(null)}
        nombre={calificandoA ? nombreDeUsuario(calificandoA) : ''}
        ayuda="Calificá su actuación por algún motivo en especial."
        cargar={() => calificacionesAPI.historial(calificandoA!._id)}
        calificar={(c) => calificacionesAPI.calificar(calificandoA!._id, c, 'usuarios')}
        onCalificada={() => cargarCalificaciones(users)}
      />
      <RegistroModal isOpen={showLinkModal} onClose={() => setShowLinkModal(false)} clientId={clientId} onAbrirUsuario={openEdit} />
    </PageLayout>
  );
};
