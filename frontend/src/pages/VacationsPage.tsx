import React, { useState, useEffect, useMemo } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import Swal from 'sweetalert2';
import { RUTA_VACACIONES, rutaNuevaDeVacaciones, seccionDeVacaciones } from '../config/seccionesVacaciones';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faSpinner, faCalendar, faClock, faCheckCircle, faTimesCircle, faBan, faChartSimple, faTrash, faCheck, faTruck, faFilePdf, faFileArrowUp, faTimes, faTable, faGrip, faFileSignature, faBuilding, faIdCard, faBriefcase, faExclamationTriangle, faRotateRight, faEye, faBullhorn } from '@fortawesome/free-solid-svg-icons';
import { vacationsAPI, type VacationRequest } from '../api/vacations';
import { campaniasVacacionesAPI } from '../api/campaniasVacaciones';
import { projectsAPI, Project } from '../api/projects';
import { clientsAPI, Client } from '../api/clients';
import { roleFrameAPI, RoleFrameItem } from '../api/roleFrames';
import { PageLayout } from '../components/ui/PageLayout';
import { SearchAndFilters } from '../components/ui/SearchAndFilters';
import { UserVacationManagementTab } from '../components/vacations/UserVacationManagementTab';
import { PlanesPorProyectoTab } from '../components/vacations/plan/PlanesPorProyectoTab';
import { CampaniaTab } from '../components/vacations/campania/CampaniaTab';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';
import { SelectorEstadoFirma } from '../components/firmas/SelectorEstadoFirma';
import { PasoDelFlujoFirma } from '../components/firmas/PasoDelFlujoFirma';
import { useFlujoFirmaStore } from '../stores/flujoFirmaStore';
import { MS_SALIDA_FILA } from '../components/solicitudes/SolicitudesTable';
import { useEstadoFirmaStore } from '../stores/estadoFirmaStore';
import { BADGE_DE_BASE, BASE_DE_BADGE, ESTADO_FIRMA_POR_DEFECTO, estadoFirmaPara, type BaseFirma } from '@compartido/firmaDocumentos';
import { CardItemGeneric } from '../components/ui/CardItemGeneric';
import { LoadingSpinner } from '../components/ui/LoadingSpinner';
import { sweetAlert } from '../utils/sweetAlert';
import { getHelp, hasHelp } from '../data/help/helpContent';
import { mapVacationStatusToStatusType, mapVacationSignatureStateToStatusType, isVacationInFinalState } from '../utils/statusHelpers';
import { usePuedeAbrir } from '../hooks/usePuedeAbrir';
import { TablaConEncabezadoFijo } from '../components/ui/TablaConEncabezadoFijo';
import { NivelDeAprobacion } from '../components/vacations/NivelDeAprobacion';
import { NombreArca, estadoNombreArca } from '../components/arca/NombreArca';
import { etiquetaCentroCosto } from '../utils/centroCosto';
import { aprobadoresDe, etapaDe } from '@compartido/vacaciones/etapaDeAprobacion';

const HELP_KEY = 'vacations' as const;

/**
 * La línea y la sombra que marcan dónde termina la columna fija (Solicitante). La línea es una sombra
 * interna y no un `border-r`: la tabla tiene `border-collapse`, y ahí el borde de una celda sticky se queda
 * en su lugar cuando la tabla se corre. Va en `-left-px` y no en `left-0`: con el zoom de Windows al 125 %
 * quedaba una astilla de 1 px de lo que pasa por debajo.
 */
const FIN_COL_FIJA = 'shadow-[inset_-2px_0_0_0_#d1d5db,4px_0_6px_-4px_rgba(0,0,0,0.25)] dark:shadow-[inset_-2px_0_0_0_#4b5563,4px_0_6px_-4px_rgba(0,0,0,0.5)]';

interface VacationRequestMock {
  id: string;
  userId?: string;
  /** El año de saldo del que descuenta (si no viene, el del inicio). */
  periodoSaldo?: number | null;
  /** CUIT y validación del nombre en ARCA del colaborador (para el tilde). */
  arcaNombre?: { cuit: string | null; sinCuit: boolean; validadoAt: string | null } | null;
  /** Lo que escribió al pedirlas, si escribió algo. */
  comentario?: string | null;
  numeroPedido: string;
  reglas: string[];
  solicitante: {
    nombre: string;
    cargo: string;
  };
  estado: 'pending' | 'pre_approved' | 'approved' | 'rejected' | 'cancelled' | 'delivered';
  firmaEstado: 'not_required' | 'pending' | 'sent' | 'signed';
  /** Estado de firma elegido dentro de su etapa (Estados de firma). */
  estadoFirmaId?: string | null;
  /** La campaña de goce de la que salió (08/12/2026: la solicitud remite a la campaña). */
  campaniaId?: string | null;
  /** El nombre de esa campaña (lo manda el server desde el 13/12/2026; antes, null y se busca en la lista de campañas). */
  campaniaNombre?: string | null;
  /** Su documento entró a Dropbox Sign: distingue «Envío de documentación» de «Firma pendiente» (09/12/2026). */
  firmaEnCircuito?: boolean;
  fechaSolicitud: string;
  startDate: string;
  endDate: string;
  diasSolicitados: number;
  requiresSignature?: boolean;
  signatureNotifiedAt?: string;
  pdfPreAprobacionUrl?: string;
  userProject?: string;
  userRoleFrame?: string;
  projectsInfo?: { name: string; role: string }[];
  userSnapshot?: {
    sedes: string[];
    rolFrames: string[];
    clients: string[];
    projects: { name: string; clientName?: string }[];
    rolesFrameIds?: string[];
  };
  /** La jerarquía que la aprueba (15/11/2026): ver `@compartido/vacaciones/etapaDeAprobacion`. */
  cadena?: VacationRequest['cadena'];
  aprobaciones?: VacationRequest['aprobaciones'];
  rechazo?: VacationRequest['rechazo'];
  nombresAprobadores?: Record<string, string>;
}

/** La forma de la página a partir de lo que manda el server (la usan la carga y el PDF regenerado). */
const aSolicitud = (item: any): VacationRequestMock => ({
  id: item._id,
  userId: item.userId ? String(item.userId?._id ?? item.userId) : undefined,
  periodoSaldo: item.periodoSaldo ?? null,
  arcaNombre: item.arcaNombre ?? null,
  // «Solicitud de vacaciones» es el texto que pone la app cuando no se escribe nada: no es un comentario.
  comentario: [item.comments, item.reason].map((t) => String(t || '').trim()).find((t) => t && t !== 'Solicitud de vacaciones') || null,
  numeroPedido: item.vacationNumber || item._id,
  reglas: item.vacationRuleIds && Array.isArray(item.vacationRuleIds) ? item.vacationRuleIds.map((rule: any) => (typeof rule === 'object' && rule.name ? rule.name : '')).filter((name: string) => name !== '') : [],
  solicitante: {
    nombre: item.userName || 'Usuario',
    cargo: item.position || '-',
  },
  estado: item.status || 'pending',
  firmaEstado: item.signatureStatus || 'not_required',
  estadoFirmaId: (item as any).estadoFirmaId ? String((item as any).estadoFirmaId) : null,
  campaniaId: (item as any).campaniaId ? String((item as any).campaniaId) : null,
  campaniaNombre: (item as any).campaniaNombre || null,
  firmaEnCircuito: !!(item as any).firmaEnCircuito,
  fechaSolicitud: item.createdAt,
  startDate: item.startDate,
  endDate: item.endDate,
  diasSolicitados: item.daysRequested || 0,
  requiresSignature: item.requiresSignature || false,
  signatureNotifiedAt: item.signatureNotifiedAt,
  pdfPreAprobacionUrl: item.pdfPreAprobacionUrl,
  userProject: item.userProject || '-',
  userRoleFrame: item.userRoleFrame || '-',
  projectsInfo: item.projectsInfo || [],
  userSnapshot: item.userSnapshot || { sedes: [], rolFrames: [], clients: [], projects: [], rolesFrameIds: [] },
  cadena: item.cadena,
  aprobaciones: item.aprobaciones,
  rechazo: item.rechazo,
  nombresAprobadores: item.nombresAprobadores,
});

/** «2026-09-28T…» → «28/09/2026», como las fechas de Alta / Baja de los contratos. */
const fechaDMA = (iso?: string) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');

/** El año de saldo de una solicitud: el que tiene anotado o, si no, el de su inicio (como `saldosDeVacaciones`). */
const anioDeSaldo = (v: VacationRequestMock) => v.periodoSaldo ?? (v.startDate ? Number(String(v.startDate).slice(0, 4)) : null);

/** En qué paso está (para el estado y el pie del modal). Las viejas sin cadena, `pending`, son del admin. */
const etapaDeSolicitud = (v: VacationRequestMock) => etapaDe({ status: v.estado, cadena: v.cadena as any, aprobaciones: v.aprobaciones as any });

/** El badge de su etapa de firma, o null si no requiere firma o ya no sigue. */
const badgeDeFirma = (v: VacationRequestMock) =>
  mapVacationSignatureStateToStatusType({
    status: v.estado,
    requiresSignature: v.requiresSignature || v.firmaEstado !== 'not_required',
    signatureStatus: v.firmaEstado,
    firmaEnCircuito: v.firmaEnCircuito,
  });

/**
 * LA INSTANCIA EN LA QUE ESTÁ (11/12/2026, paso 6 «Vacaciones»: todas, cada una con un solo estado). Una aprobada que
 * lleva firma muestra su etapa de la firma (Envío de documentación → Firma pendiente → Firma enviada → Disponible); el
 * resto, el estado de la solicitud.
 */
const instanciaDe = (v: VacationRequestMock): string => (v.estado === 'approved' && badgeDeFirma(v)) || v.estado;

/** Las etapas de la firma por las que pasa una aprobada, en orden (para el filtro del paso 6). */
const ETAPAS_DE_APROBADA: BaseFirma[] = ['envio_documentacion', 'pending', 'sent', 'signed'];

// Mock vacation data removed - now using API

/**
 * La solicitud salió de la campaña de goce: link a esa campaña en Vacaciones › Campaña (08/12/2026, «que remitan a la
 * campaña»). Desde el 13/12/2026 dice CUÁL («cómo identifico a qué campaña pertenece»), en su propia columna.
 */
const LinkCampania: React.FC<{ id: string; nombre?: string | null; className?: string }> = ({ id, nombre, className = "" }) => (
  <Link to={`/vacations/campania?campaniaId=${encodeURIComponent(id)}`} onClick={(e) => e.stopPropagation()} title={nombre ? `Elegida en la campaña «${nombre}»: ver la campaña` : "Elegida en la campaña de goce: ver la campaña"} className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold border bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:border-amber-800 hover:underline whitespace-nowrap ${className}`}>
    <FontAwesomeIcon icon={faBullhorn} className="h-2.5 w-2.5" /> {nombre || "Campaña"}
  </Link>
);

export const VacationsPage: React.FC = () => {
  const navigate = useNavigate();
  const puedeAbrir = usePuedeAbrir();
  const helpEntry = getHelp(HELP_KEY);

  const [openInfo, setOpenInfo] = useState(false);
  // Lo que va entre paréntesis en «Vacaciones | Campaña»: campañas en la lista, personas filtradas en el tablero.
  const [cantidadCampania, setCantidadCampania] = useState<number | undefined>(undefined);
  // Los botones de la campaña que van en el header (el de editar, en el tablero).
  const [accionesCampania, setAccionesCampania] = useState<React.ReactNode>(null);
  /**
   * Las dos vistas de la misma cosa: las SOLICITUDES (lo que la gente pidió) y la GESTIÓN por persona
   * (cuántos días tiene cada una y cómo van sus saldos). Estaban en módulos distintos —solicitudes en
   * Vacaciones, saldos adentro de Configuración— y para responder "¿le quedan días?" había que saltar
   * de un lado al otro. Acá conviven.
   */
  /*
    LA SECCIÓN SALE DE LA RUTA (16/11/2026): las que eran pestañas son ítems del grupo «Vacaciones» del
    menú, cada una con su ruta (ver `config/seccionesVacaciones.ts`). Un link viejo con `?tab=` se
    redirige más abajo; una ruta que no es de ninguna sección vuelve a Solicitudes.
  */
  const location = useLocation();
  const seccion = seccionDeVacaciones(location.pathname);
  const activeTab = seccion?.clave ?? 'solicitudes';
  /* Solicitudes (paso 1) y Vacaciones (paso 6, todas) son la misma lista: cambia con qué filtro abre y cómo dice el estado. */
  const esTodas = activeTab === 'todas';
  const esLista = activeTab === 'solicitudes' || esTodas;
  const estadosFirma = useEstadoFirmaStore((st) => st.estados);
  const [mockVacations, setMockVacations] = useState<VacationRequestMock[]>([]);
  const [selectedVacation, setSelectedVacation] = useState<VacationRequestMock | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showStatsModal, setShowStatsModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isRegeneratingPdf, setIsRegeneratingPdf] = useState(false);
  const [empresaInfo, setEmpresaInfo] = useState<{ hasContractEmpresa: boolean; contractEmpresa: { id: string; label: string } | null; projectEmpresas: { id: string; label: string }[] } | null>(null);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages] = useState(1);
  const [searchTerm, setSearchTerm] = useState('');
  /* El paso 1 del flujo muestra lo que espera aprobación (como Solicitudes de Contratación); el filtro deja ver el resto. */
  const [statusFilter, setStatusFilter] = useState<string>(esTodas ? 'all' : 'por_aprobar');
  // Es el mismo componente en las dos rutas: al pasar de una a la otra, el filtro vuelve al de esa pantalla.
  useEffect(() => {
    setStatusFilter(esTodas ? 'all' : 'por_aprobar');
  }, [esTodas]);
  /** Las filas que se están yendo (aprobadas): se deslizan antes de salir de la lista. */
  const [saliendo, setSaliendo] = useState<Set<string>>(new Set());
  /** Las tildadas en la tabla, para resetearlas juntas (12/12/2026). */
  const [tildadas, setTildadas] = useState<Set<string>>(new Set());
  const [reseteandoMasivo, setReseteandoMasivo] = useState<{ hechos: number; total: number } | null>(null);
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [stats, setStats] = useState({ pending: 0, pre_approved: 0, approved: 0, rejected: 0, delivered: 0, cancelled: 0 });
  const [currentVacationIndex, setCurrentVacationIndex] = useState<number>(0);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [isXXL, setIsXXL] = useState(window.innerWidth >= 1200);
  const [allProjects, setAllProjects] = useState<Project[]>([]);
  const [allClients, setAllClients] = useState<Client[]>([]);
  const [allRoleFrames, setAllRoleFrames] = useState<RoleFrameItem[]>([]);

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
          const saved = localStorage.getItem('vacationViewMode');
          if (saved && (saved === 'table' || saved === 'cards')) {
            setViewMode(saved as 'table' | 'cards');
          } else {
            setViewMode('table');
          }
        }
      }, 150);
    };

    const isInitialXXL = window.innerWidth >= 1200;
    setIsXXL(isInitialXXL);

    if (isInitialXXL) {
      const saved = localStorage.getItem('vacationViewMode');
      if (saved && (saved === 'table' || saved === 'cards')) {
        setViewMode(saved as 'table' | 'cards');
      } else {
        setViewMode('table');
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
      localStorage.setItem('vacationViewMode', viewMode);
    }
  }, [viewMode, isXXL]);

  // Al abrir el detalle de una vacación con PDF, resolvemos la info de empresa para la descarga.
  useEffect(() => {
    setDownloadMenuOpen(false);
    if (showDetailModal && selectedVacation?.id && selectedVacation?.pdfPreAprobacionUrl) {
      vacationsAPI
        .getEmpresaInfo(selectedVacation.id)
        .then(setEmpresaInfo)
        .catch(() => setEmpresaInfo(null));
    } else {
      setEmpresaInfo(null);
    }
  }, [showDetailModal, selectedVacation?.id, selectedVacation?.pdfPreAprobacionUrl]);

  /** Descarga el PDF con una empresa (opcional): regenera SIEMPRE y abre el nuevo PDF. */
  const handleDownloadWithEmpresa = async (empresaId?: string) => {
    if (!selectedVacation) return;
    try {
      setIsRegeneratingPdf(true);
      const item = await vacationsAPI.regeneratePDF(selectedVacation.id, empresaId);
      setDownloadMenuOpen(false);
      if (item.pdfPreAprobacionUrl) {
        window.open(`${import.meta.env.VITE_API_URL}${item.pdfPreAprobacionUrl}`, '_blank');
        setSelectedVacation((prev) => (prev ? { ...prev, pdfPreAprobacionUrl: item.pdfPreAprobacionUrl } : prev));
      }
    } catch {
      /* noop */
    } finally {
      setIsRegeneratingPdf(false);
    }
  };

  useEffect(() => {
    if (!hasLoadedOnce) {
      loadRecords();
    }
  }, [hasLoadedOnce]);

  const loadRecords = async () => {
    try {
      setLoading(true);
      setHasLoadedOnce(true);

      // Load vacations, projects, and clients in parallel
      const [data, projectsData, clientsData, roleFramesData] = await Promise.all([vacationsAPI.listAll(), projectsAPI.listAll({ limit: 500 }), clientsAPI.listAll(), roleFrameAPI.list()]);

      setAllProjects(Array.isArray(projectsData) ? projectsData : (projectsData as any).data || []);
      setAllClients(Array.isArray(clientsData) ? clientsData : (clientsData as any).data || []);
      setAllRoleFrames(roleFramesData);
      // Transform API data to match VacationRequestMock interface
      const transformedRecords: VacationRequestMock[] = data.map(aSolicitud);
      setMockVacations(transformedRecords);
      calculateStats(transformedRecords);
      void cargarSaldos(transformedRecords);
    } catch (error) {
      console.error('Error loading vacation records:', error);
    } finally {
      setLoading(false);
    }
  };

  /*
    CUÁNTOS DÍAS LE QUEDAN A CADA SOLICITANTE: el «Disponible» de Gestión por Usuario (total del año menos
    lo tomado y lo pendiente, esta solicitud incluida), por año de saldo y sólo para quienes están en la
    lista. Se pide aparte y después de la tabla, para no demorarla: hasta que llega, la celda dice «…».
  */
  const [quedan, setQuedan] = useState<Record<string, number>>({});
  const cargarSaldos = async (solicitudes: VacationRequestMock[]) => {
    const porAnio = new Map<number, Set<string>>();
    for (const v of solicitudes) {
      const anio = anioDeSaldo(v);
      if (!anio || !v.userId) continue;
      if (!porAnio.has(anio)) porAnio.set(anio, new Set());
      porAnio.get(anio)!.add(v.userId);
    }
    const tandas: [number, Set<string>][] = [];
    for (const [anio, ids] of porAnio) {
      const lista = [...ids];
      for (let i = 0; i < lista.length; i += 100) tandas.push([anio, new Set(lista.slice(i, i + 100))]);
    }
    const nuevos: Record<string, number> = {};
    await Promise.all(
      // De a 100 personas: los ids viajan en la URL, y con todas las solicitudes no entrarían.
      tandas.map(async ([anio, ids]) => {
        try {
          const filas = await vacationsAPI.getUsersBalance(anio, [...ids]);
          for (const f of filas) if (ids.has(String(f.userId))) nuevos[`${f.userId}|${anio}`] = Number(f.display?.available ?? 0);
        } catch {
          /* sin saldo: la celda queda en «—» */
        }
      }),
    );
    setQuedan(nuevos);
  };

  /** Los roles empresa de la persona, por nombre y separados por coma (los ids sin nombre no se muestran). */
  /*
    EL NOMBRE DE LA CAMPAÑA (columna «Campaña», 13/12/2026). Lo manda el server con cada solicitud; mientras el server
    publicado no lo mande, sale de la lista de campañas (sólo la puede leer el admin: si no, queda «Campaña»).
  */
  const [nombresDeCampanias, setNombresDeCampanias] = useState<Record<string, string>>({});
  const faltaNombreDeCampania = useMemo(() => mockVacations.some((v) => v.campaniaId && !v.campaniaNombre), [mockVacations]);
  useEffect(() => {
    if (!faltaNombreDeCampania) return;
    let vivo = true;
    campaniasVacacionesAPI
      .listar()
      .then((l) => vivo && setNombresDeCampanias(Object.fromEntries(l.map((c) => [c._id, c.nombre]))))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [faltaNombreDeCampania]);
  const nombreDeCampania = (v: VacationRequestMock): string | null => (v.campaniaId ? v.campaniaNombre || nombresDeCampanias[v.campaniaId] || null : null);

  const rolesEmpresaDe = (v: VacationRequestMock): string => {
    const ids = v.userSnapshot?.rolesFrameIds || [];
    const nombres = ids.length ? ids.map((id) => allRoleFrames.find((r) => r._id === id)?.name).filter(Boolean) : v.userSnapshot?.rolFrames || [];
    return [...new Set(nombres as string[])].join(", ");
  };

  /** El centro de costo de un proyecto (por nombre, que es lo que trae la solicitud), como en Solicitudes. */
  const centroCostoDe = (nombreProyecto: string): string => etiquetaCentroCosto((allProjects.find((p: any) => p.name === nombreProyecto) as any)?.metadataResolutions?.centroCosto);

  /** El cliente de un proyecto: el que guardó la solicitud o, si no lo trae, el del proyecto en la lista. */
  const clienteDe = (p: { name: string; clientName?: string }): string => {
    if (p.clientName) return p.clientName;
    const proyecto: any = allProjects.find((x: any) => x.name === p.name);
    const cid = typeof proyecto?.clientId === 'object' ? proyecto?.clientId?._id : proyecto?.clientId;
    return (typeof proyecto?.clientId === 'object' && proyecto?.clientId?.name) || allClients.find((c) => c._id === cid)?.name || '';
  };

  const getFormattedVacationNumber = (vacationNumber: string): string => {
    return vacationNumber || '';
  };

  const getUserName = (solicitante: any): string => {
    if (!solicitante) return 'Usuario desconocido';
    if (typeof solicitante === 'string') return solicitante;
    return solicitante.nombre || 'Usuario desconocido';
  };

  const getUserPosition = (solicitante: any): string => {
    if (!solicitante) return '-';
    if (typeof solicitante === 'string') return '-';
    return solicitante.cargo || '-';
  };

  const formatDateShort = (date: string): string => {
    if (!date) return '-';
    // Parse YYYY-MM-DD manually to create Local Date without timezone shift
    const datePart = date.toString().split('T')[0];
    const [year, month, day] = datePart.split('-').map(Number);
    // Use local Date constructor
    return new Date(year, month - 1, day).toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'short',
    });
  };

  const getAvatarFallback = (solicitante: any): string => {
    const name = getUserName(solicitante);
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const renderSignatureStatus = (vacation: VacationRequestMock): JSX.Element => {
    const statusType = badgeDeFirma(vacation);

    const isInFinalState = isVacationInFinalState(vacation.estado);
    const isFinalStatus = ['delivered', 'rejected', 'cancelled'].includes(vacation.estado);

    if (!statusType) {
      return <span className="text-gray-400 dark:text-gray-600 text-sm">-</span>;
    }

    const isWaitingVerification = vacation.firmaEstado === 'sent' && vacation.signatureNotifiedAt;

    return (
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <StatusBadge type={statusType} size="sm" overrideStyle={isInFinalState} firma={{ entidad: "vacacion", estadoFirmaId: vacation.estadoFirmaId }} />
        </div>
        <div className="flex gap-3">
          {isWaitingVerification && <FontAwesomeIcon icon={faClock} className={`${isFinalStatus ? 'text-gray-600 dark:text-gray-400' : 'text-amber-500 dark:text-amber-400'} text-sm`} title="Usuario notificó que completó la firma - Esperando verificación" />}
          {vacation.pdfPreAprobacionUrl && (
            <a href={`${import.meta.env.VITE_API_URL}${vacation.pdfPreAprobacionUrl}`} target="_blank" rel="noopener noreferrer" className={`${isFinalStatus ? 'text-gray-600 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-300' : 'text-violet-600 hover:text-violet-800 dark:text-violet-600 dark:hover:text-violet-300'} transition-colors`} title="Descargar documento PDF" onClick={(e) => e.stopPropagation()}>
              <FontAwesomeIcon icon={faFilePdf} className="text-lg" />
            </a>
          )}
        </div>
      </div>
    );
  };

  const calculateStats = (vacations: VacationRequestMock[]) => {
    const newStats = vacations.reduce(
      (acc, vacation) => {
        acc[vacation.estado] = (acc[vacation.estado] || 0) + 1;
        return acc;
      },
      { pending: 0, pre_approved: 0, approved: 0, rejected: 0, delivered: 0, cancelled: 0 },
    );
    // Sólo si cambió algún número. `filteredVacations` es un arreglo nuevo en cada render y el efecto
    // que llama acá depende de él: con un objeto nuevo siempre, cada setStats pedía otro render y el
    // efecto volvía a correr sin fin («Maximum update depth exceeded», 02/12/2026).
    setStats((prev) => ((Object.keys(newStats) as (keyof typeof newStats)[]).every((k) => prev[k] === newStats[k]) && Object.keys(prev).length === Object.keys(newStats).length ? prev : newStats));
  };

  const handleDelete = async (vacationId: string, numeroPedido: string, e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
    }

    /*
      RESETEAR, NO PERDER (08/12/2026, pedido del usuario: «si elimino una solicitud, que la persona pueda hacerla de
      vuelta, que se resetee»). La solicitud se borra, los días vuelven al saldo y la persona puede pedir de nuevo: si era
      de la campaña, vuelve a elegir desde cero (con su aviso); si no, le llega un aviso de que la puede volver a pedir.
    */
    const deCampania = !!mockVacations.find((v) => v.id === vacationId)?.campaniaId;
    const result = await sweetAlert.confirm('¿Resetear esta solicitud?', `La solicitud ${getFormattedVacationNumber(numeroPedido)} se borra y sus días vuelven al saldo: la persona la puede pedir de nuevo.${deCampania ? ' Como es de la campaña, vuelve a elegir sus fechas desde cero y le llega el aviso.' : ' Le llega un aviso.'}`, 'Sí, resetear', 'Cancelar');

    if (!result.isConfirmed) return;

    try {
      await vacationsAPI.delete(vacationId);

      setMockVacations((prev) => prev.filter((v) => v.id !== vacationId));

      if (selectedVacation && selectedVacation.id === vacationId) {
        setSelectedVacation(null);
        setShowDetailModal(false);
      }

      await sweetAlert.success('Reseteada', 'La persona la puede pedir de nuevo');
      await loadRecords(); // Refresh to be sure
    } catch (error: any) {
      await sweetAlert.error('Error', error?.response?.data?.error || 'No se pudo eliminar la solicitud');
    }
  };

  /*
    RESETEAR VARIAS JUNTAS (12/12/2026, «botón para eliminar masivo con multicheck»). Lo mismo que el tacho de cada
    fila (`handleDelete`), una por una contra el server: cada una vuelve al saldo y la persona recibe su aviso. Sólo
    cuentan las tildadas que se ven con el filtro de ahora; si alguna falla, sigue con las demás y al final se dice cuáles.
  */
  const handleBulkReset = async (ids: string[]) => {
    if (!ids.length || reseteandoMasivo) return;
    const elegidas = mockVacations.filter((v) => ids.includes(v.id));
    const deCampania = elegidas.filter((v) => v.campaniaId).length;
    const result = await sweetAlert.confirm(
      `¿Resetear ${elegidas.length} solicitud${elegidas.length === 1 ? '' : 'es'}?`,
      `Se borran y sus días vuelven al saldo: cada persona la puede pedir de nuevo y le llega un aviso.${deCampania ? ` ${deCampania} ${deCampania === 1 ? 'es' : 'son'} de la campaña: vuelve${deCampania === 1 ? '' : 'n'} a elegir sus fechas desde cero.` : ''}`,
      'Sí, resetear',
      'Cancelar',
    );
    if (!result.isConfirmed) return;

    const fallidas: string[] = [];
    setReseteandoMasivo({ hechos: 0, total: elegidas.length });
    for (const [i, v] of elegidas.entries()) {
      try {
        await vacationsAPI.delete(v.id);
        setMockVacations((prev) => prev.filter((x) => x.id !== v.id));
      } catch (error: any) {
        fallidas.push(`${getFormattedVacationNumber(v.numeroPedido)} (${getUserName(v.solicitante)}): ${error?.response?.data?.error || 'no se pudo'}`);
      }
      setReseteandoMasivo({ hechos: i + 1, total: elegidas.length });
    }
    setReseteandoMasivo(null);
    setTildadas(new Set());
    if (selectedVacation && ids.includes(selectedVacation.id)) {
      setSelectedVacation(null);
      setShowDetailModal(false);
    }
    const hechas = elegidas.length - fallidas.length;
    if (fallidas.length) await sweetAlert.error(`Se resetearon ${hechas} de ${elegidas.length}`, `No se pudieron resetear: ${fallidas.join(' · ')}`);
    else await sweetAlert.success(`${hechas} reseteada${hechas === 1 ? '' : 's'}`, 'Las personas las pueden pedir de nuevo');
    await loadRecords();
  };

  const handleRegeneratePdf = async (id: string) => {
    try {
      setIsRegeneratingPdf(true);
      const item = await vacationsAPI.regeneratePDF(id);

      // Transform API response (el regenerate-pdf no trae el snapshot ni los nombres: se conservan los de la fila).
      const previa = mockVacations.find((v) => v.id === id);
      const nueva = aSolicitud(item);
      const transformed: VacationRequestMock = previa ? { ...nueva, userSnapshot: previa.userSnapshot, projectsInfo: previa.projectsInfo, nombresAprobadores: previa.nombresAprobadores } : nueva;

      // Update state
      setMockVacations((prev) => prev.map((v) => (v.id === id ? transformed : v)));
      setSelectedVacation(transformed);

      sweetAlert.success('¡Éxito!', 'El PDF ha sido regenerado correctamente');
    } catch (error: any) {
      console.error('Error regenerating PDF:', error);
      sweetAlert.error('Error', error.response?.data?.error || 'No se pudo regenerar el PDF');
    } finally {
      setIsRegeneratingPdf(false);
    }
  };

  /*
    EL ADMIN YA NO PRE-APRUEBA (15/11/2026, pedido del usuario): la pre-aprobación la hacen el supervisor
    y el coordinador desde la app («Aprobaciones»). Acá sólo se aprueba lo que llegó a `pre_approved`
    («Para aprobar») y se rechaza en cualquier momento.
  */
  /** Desde el modal (la abierta) o desde la columna Acciones de la fila (`objetivo`). */
  const handleApprove = async (objetivo?: VacationRequestMock) => {
    const v = objetivo ?? selectedVacation;
    if (!v || updating) return;

    const requiresSignature = v.requiresSignature || v.firmaEstado !== 'not_required';
    const message = requiresSignature ? 'Al aprobarse la solicitud, se enviará una notificación para informar que el documento ya se encuentra cargado en la plataforma y listo para su firma.' : 'El usuario será notificado';

    /*
      EL RESUMEN DE LO QUE SE APRUEBA (08/12/2026, pedido del usuario): con los datos de la tabla, para aprobar sabiendo
      qué se pide sin abrir el detalle. Todo se escapa: trae nombres de personas y lo que escribió quien pidió.
    */
    const esc = (t: unknown) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const fecha = (x?: string) => (x ? new Date(x).toLocaleDateString('es-AR', { timeZone: 'UTC' }) : '—');
    const proyectos = v.userSnapshot?.projects || [];
    const fila = (rotulo: string, valor: string) => (valor ? `<tr><td style="padding:3px 10px 3px 0;color:#9ca3af;white-space:nowrap;vertical-align:top">${rotulo}</td><td style="padding:3px 0;vertical-align:top">${valor}</td></tr>` : '');
    const resumen = `<table style="width:100%;text-align:left;font-size:13px;line-height:1.35">${[
      fila('Colaborador', `<b>${esc(getUserName(v.solicitante))}</b>`),
      fila('N° solicitud', `${esc(getFormattedVacationNumber(v.numeroPedido))}`),
      fila('Campaña', v.campaniaId ? `<span style="color:#d97706">${esc(nombreDeCampania(v) || 'Campaña')}</span>` : ''),
      fila('Período', `<b>${fecha(v.startDate)} → ${fecha(v.endDate)}</b> (${esc(v.diasSolicitados)} días)`),
      fila('Pedida el', fecha(v.fechaSolicitud)),
      fila('Rol/es Empresa', esc(rolesEmpresaDe(v))),
      fila('Cliente', esc([...new Set(proyectos.map((p) => clienteDe(p)).filter(Boolean))].join(', '))),
      fila('Proyecto', esc(proyectos.map((p) => p.name).filter(Boolean).join(', '))),
      fila('Comentario', esc(v.comentario || '')),
      fila('Firma', requiresSignature ? 'Requiere firma' : 'No requiere firma'),
    ].join('')}</table><p style="margin-top:12px;font-size:12px;color:#9ca3af;text-align:left">${esc(message)}</p>`;

    const result = await Swal.fire({ title: '¿Aprobar esta solicitud?', html: resumen, icon: 'question', showCancelButton: true, confirmButtonText: 'Sí, Aprobar', cancelButtonText: 'Cancelar', confirmButtonColor: '#16a34a', reverseButtons: true, focusCancel: true, width: 560 });
    if (!result.isConfirmed) return;

    setUpdating(true);
    try {
      await vacationsAPI.approve(v.id);
      // El menú del flujo cuenta de nuevo (pasa de Solicitudes a Generar documentos o a Para firmar).
      useFlujoFirmaStore.getState().cargar(true);

      /*
        APROBADA, Y SE VE QUE SE VA (08/12/2026, pedido del usuario: «la misma animación de Solicitudes», como en
        Contratación): primero el aviso centrado; al cerrarse, la fila se desliza hacia la izquierda y sale de la lista.
        Una aprobada ya no es del paso 1: si requiere firma sigue en Generar documentos.
      */
      setShowDetailModal(false);
      setSelectedVacation(null);
      await sweetAlert.successBreve('Solicitud aprobada', `${getUserName(v.solicitante)} ${requiresSignature ? 'pasa a Generar documentos' : 'queda aprobada (no requiere firma)'}.`);
      // En «Vacaciones» (todas) la fila se queda: sólo cambia de estado.
      if (esTodas) {
        await loadRecords();
        return;
      }
      setSaliendo((prev) => new Set(prev).add(v.id));
      window.setTimeout(() => {
        setSaliendo((prev) => {
          const n = new Set(prev);
          n.delete(v.id);
          return n;
        });
        loadRecords();
      }, MS_SALIDA_FILA);
    } catch (error: any) {
      await sweetAlert.error('Error', error?.response?.data?.error || 'No se pudo aprobar la solicitud');
      await loadRecords();
      setShowDetailModal(false);
    } finally {
      setUpdating(false);
    }
  };

  const handleReject = async (objetivo?: VacationRequestMock) => {
    const v = objetivo ?? selectedVacation;
    if (!v || updating) return;

    // Con motivo, como el rechazo de Solicitudes: le llega a quien pidió las vacaciones.
    const result = await sweetAlert.prompt('¿Rechazar esta solicitud?', {
      text: `Contale a ${getUserName(v.solicitante)} por qué no se aprueban sus vacaciones.`,
      placeholder: 'Ej.: se superpone con el cierre del proyecto',
      multilinea: true,
      confirmText: 'Rechazar',
      mensajeVacio: 'Escribí el motivo del rechazo.',
    });
    if (!result.isConfirmed) return;

    setUpdating(true);
    try {
      await vacationsAPI.reject(v.id, String(result.value || '').trim());

      setSelectedVacation((prev) =>
        prev && prev.id === v.id
          ? {
              ...prev,
              estado: 'rejected',
            }
          : null,
      );

      await loadRecords();

      await sweetAlert.success('Rechazada', 'La solicitud ha sido rechazada');
    } catch (error: any) {
      await sweetAlert.error('Error', error?.response?.data?.error || 'No se pudo rechazar la solicitud');
      await loadRecords();
      setShowDetailModal(false);
    } finally {
      setUpdating(false);
    }
  };

  const handleDeliver = async () => {
    if (!selectedVacation || updating) return;

    const result = await sweetAlert.confirm('¿Marcar como Entregado?', 'La solicitud será marcada como entregada', 'Sí, Marcar Entregado', 'Cancelar');
    if (!result.isConfirmed) return;

    setUpdating(true);
    try {
      await vacationsAPI.deliver(selectedVacation.id);

      setSelectedVacation((prev) =>
        prev
          ? {
              ...prev,
              estado: 'delivered',
            }
          : null,
      );

      await loadRecords();

      await sweetAlert.success('Solicitud Entregada', 'Su solicitud ha sido entregada exitosamente.');
    } catch (error: any) {
      await sweetAlert.error('Error', error?.response?.data?.error || 'No se pudo marcar como entregado');
      await loadRecords();
      setShowDetailModal(false);
    } finally {
      setUpdating(false);
    }
  };

  const handleSendSignature = async () => {
    if (!selectedVacation || updating) return;

    const reenvio = selectedVacation.firmaEstado === 'sent';
    const result = await sweetAlert.confirm(reenvio ? '¿Reenviar para firma?' : '¿Enviar para Firma?', reenvio ? 'Le va a volver a llegar a la persona el aviso para firmar el documento.' : 'Se enviará una notificación al usuario para firmar el documento', reenvio ? 'Sí, reenviar' : 'Sí, Enviar', 'Cancelar');
    if (!result.isConfirmed) return;

    setUpdating(true);
    try {
      await vacationsAPI.sendSignature(selectedVacation.id);
      await loadRecords();
      const refreshed = mockVacations.find((v) => v.id === selectedVacation.id);
      if (refreshed) {
        setSelectedVacation(refreshed);
      }
      await sweetAlert.success('Enviado', 'El documento ha sido enviado para firma');
    } catch (error: any) {
      await sweetAlert.error('Error', error?.response?.data?.error || 'No se pudo enviar para firma');
    } finally {
      setUpdating(false);
    }
  };

  const handleMarkSigned = async () => {
    if (!selectedVacation || updating) return;

    const result = await sweetAlert.confirm('¿Confirmar firma del documento?', 'Esto marcará el documento como firmado. Asegúrate de haber verificado que la firma fue completada correctamente.', 'Sí, confirmar firma', 'Cancelar');
    if (!result.isConfirmed) return;

    setUpdating(true);
    try {
      await vacationsAPI.markSigned(selectedVacation.id);

      setSelectedVacation((prev) =>
        prev
          ? {
              ...prev,
              firmaEstado: 'signed',
            }
          : null,
      );

      await loadRecords();

      await sweetAlert.success('Firma confirmada', 'El documento ha sido marcado como firmado. El usuario será notificado.');
    } catch (error: any) {
      await sweetAlert.error('Error', error?.response?.data?.error || 'No se pudo confirmar la firma');
    } finally {
      setUpdating(false);
    }
  };

  const handleOpenModal = (vacation: VacationRequestMock, index?: number) => {
    setSelectedVacation(vacation);
    if (index !== undefined) setCurrentVacationIndex(index);
    setShowDetailModal(true);
  };

  const getUserInitials = (name: string): string => {
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const filteredVacations = mockVacations.filter((vacation) => {
    const searchLower = searchTerm.toLowerCase();
    const matchesSearch = !searchTerm || getUserName(vacation.solicitante).toLowerCase().includes(searchLower) || vacation.reglas.some((r) => r.toLowerCase().includes(searchLower)) || vacation.numeroPedido.includes(searchTerm);

    const matchesStatus = statusFilter === 'all' || (statusFilter === 'por_aprobar' ? vacation.estado === 'pending' || vacation.estado === 'pre_approved' || saliendo.has(vacation.id) : (esTodas ? instanciaDe(vacation) : vacation.estado) === statusFilter);

    let projectNames: string[] = [];
    if (vacation.userSnapshot?.projects) {
      projectNames = vacation.userSnapshot.projects.map((p: any) => p.name);
    }
    const matchesProject = projectFilter === 'all' || projectNames.includes(projectFilter);

    return matchesSearch && matchesStatus && matchesProject;
  });

  /* Las tildadas que se ven con el filtro de ahora: una tildada que el filtro escondió no se resetea sin verla. */
  const idsTildadas = filteredVacations.filter((v) => tildadas.has(v.id)).map((v) => v.id);
  const todasTildadas = filteredVacations.length > 0 && idsTildadas.length === filteredVacations.length;

  const uniqueProjects = React.useMemo(() => {
    const map = new Map<string, string>();
    mockVacations.forEach((vacation) => {
      if (vacation.userSnapshot?.projects && vacation.userSnapshot.projects.length > 0) {
        vacation.userSnapshot.projects.forEach((p: any) => {
          if (p.name) map.set(p.name, p.name);
        });
      }
    });
    return Array.from(map.values()).sort();
  }, [mockVacations]);

  useEffect(() => {
    calculateStats(filteredVacations);
  }, [filteredVacations]);

  const renderModalFooter = () => {
    if (updating) {
      return (
        <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
          <FontAwesomeIcon icon={faSpinner} spin />
          <span className="text-sm">Actualizando...</span>
        </div>
      );
    }

    if (!selectedVacation) return null;

    /*
      CANCELAR, RECHAZAR Y APROBAR, como «Editar y Aprobar» de Solicitudes: Aprobar es el grande, verde con
      el tilde; Rechazar, rojo con la cruz. Aprobar sólo aparece cuando la jerarquía terminó; mientras tanto
      el pie dice a quién espera (decisión del usuario, 15/11/2026: el admin no se adelanta).
    */
    const botonCancelar = (
      <button type="button" onClick={() => setShowDetailModal(false)} className="btn-secondary !py-2.5 !px-6 uppercase tracking-wider font-bold">
        Cancelar
      </button>
    );
    const botonRechazar = (
      <button type="button" onClick={() => handleReject()} disabled={updating} className="inline-flex items-center justify-center gap-2 py-2.5 px-6 rounded border font-bold uppercase tracking-wider transition-colors bg-red-100 text-red-700 border-red-200 hover:bg-red-200 dark:bg-red-900/30 dark:text-red-400 dark:border-red-900/60 dark:hover:bg-red-900/50 disabled:opacity-60">
        <FontAwesomeIcon icon={faTimes} />
        Rechazar
      </button>
    );

    if (selectedVacation.estado === 'pending') {
      const etapa = etapaDeSolicitud(selectedVacation);
      const nivel = etapa === 'supervisor' || etapa === 'coordinador' ? etapa : null;
      const quien = nivel ? aprobadoresDe(selectedVacation.cadena as any, nivel).map((id) => selectedVacation.nombresAprobadores?.[id]).filter(Boolean).join(', ') : '';
      return (
        <div className="flex flex-wrap items-center gap-3 w-full">
          {nivel ? (
            <span className="flex-1 min-w-[12rem] inline-flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400">
              <FontAwesomeIcon icon={faClock} />
              Espera la aprobación del {nivel}
              {quien ? ` (${quien})` : ''}
            </span>
          ) : (
            // Pendiente sin jerarquía que esperar (anterior al 15/11 o sin cadena): la aprueba el admin.
            <span className="flex-1" />
          )}
          {botonCancelar}
          {botonRechazar}
          {!nivel && (
            <button type="button" onClick={() => handleApprove()} disabled={updating} className="flex-1 min-w-[10rem] inline-flex items-center justify-center gap-2 py-2.5 rounded border font-bold uppercase tracking-wider transition-all active:scale-95 bg-green-100 text-green-700 border-green-200 hover:bg-green-200 dark:bg-green-900/30 dark:text-green-400 dark:border-green-900/60 dark:hover:bg-green-900/50 disabled:opacity-60">
              <FontAwesomeIcon icon={faCheck} />
              Aprobar
            </button>
          )}
        </div>
      );
    }

    if (selectedVacation.estado === 'pre_approved') {
      return (
        <div className="flex flex-wrap items-center gap-3 w-full">
          {botonCancelar}
          {botonRechazar}
          <button type="button" onClick={() => handleApprove()} disabled={updating} className="flex-1 min-w-[10rem] inline-flex items-center justify-center gap-2 py-2.5 rounded border font-bold uppercase tracking-wider transition-all active:scale-95 bg-green-100 text-green-700 border-green-200 hover:bg-green-200 dark:bg-green-900/30 dark:text-green-400 dark:border-green-900/60 dark:hover:bg-green-900/50 disabled:opacity-60">
            <FontAwesomeIcon icon={faCheck} />
            Aprobar
          </button>
        </div>
      );
    }

    if (selectedVacation.estado === 'approved') {
      return (
        <>
          <button onClick={() => handleReject()} disabled={updating} className="px-6 py-2.5 rounded bg-red-500/10 dark:bg-red-500/20 text-red-600 dark:text-red-400 font-semibold text-sm hover:bg-red-500/20 dark:hover:bg-red-500/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex gap-1">
            <FontAwesomeIcon icon={faBan} className="text-lg" />
            Rechazar
          </button>

          {selectedVacation.requiresSignature && (
            <>
              {/*
                ENVIAR / REENVIAR PARA FIRMA (08/12/2026): antes dependía de «pending», que el circuito actual no produce
                (al aprobar ya queda «enviada»), así que no aparecía nunca. Ahora: sin enviar → «Enviar para Firma»;
                enviada y sin firmar → «Reenviar» (le vuelve a llegar el aviso a la persona).
              */}
              {selectedVacation.firmaEstado !== 'signed' && (
                <button onClick={handleSendSignature} disabled={updating} className="px-6 py-2.5 rounded bg-gray-500 text-white font-semibold text-sm hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2">
                  <FontAwesomeIcon icon={faFileArrowUp} />
                  {selectedVacation.firmaEstado === 'sent' ? 'Reenviar para firma' : 'Enviar para Firma'}
                </button>
              )}
              {selectedVacation.firmaEstado === 'sent' && (
                <button onClick={handleMarkSigned} disabled={updating} className="px-6 py-2.5 rounded bg-blue-500 text-white font-semibold text-sm hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2">
                  <FontAwesomeIcon icon={faCheckCircle} />
                  Firmado
                </button>
              )}
            </>
          )}

          {(!selectedVacation.requiresSignature || selectedVacation.firmaEstado === 'signed') && (
            <button onClick={handleDeliver} disabled={updating} className="px-6 py-2.5 rounded bg-blue-500 text-white font-semibold text-sm hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2">
              <FontAwesomeIcon icon={faTruck} />
              Marcar como Entregado
            </button>
          )}
        </>
      );
    }

    if (selectedVacation.estado === 'delivered') {
      return (
        <button onClick={(e) => handleDelete(selectedVacation.id, selectedVacation.numeroPedido, e)} disabled={updating} className="px-6 py-2.5 rounded bg-red-500/10 dark:bg-red-500/20 text-red-600 dark:text-red-400 font-semibold text-sm hover:bg-red-500/20 dark:hover:bg-red-500/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex gap-1">
          Cancelar Solicitud
        </button>
      );
    }

    return null;
  };

  const renderCardsView = () => {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredVacations.map((vacation) => {
          const isInFinalState = isVacationInFinalState(vacation.estado);

          const badgesTop = [
            <span key="vacation-number" className="inline-flex items-center px-2.5 py-1 rounded text-xs font-medium bg-gray-50 text-gray-600 dark:bg-gray-600/20 dark:text-gray-400">
              {getFormattedVacationNumber(vacation.numeroPedido)}
            </span>,
            // En «Vacaciones» (todas) va un solo estado: el de la instancia en la que está.
            !(esTodas && instanciaDe(vacation) !== vacation.estado) && <StatusBadge key="status" type={mapVacationStatusToStatusType(vacation.estado, etapaDeSolicitud(vacation))} size="sm" />,
            !(esTodas && instanciaDe(vacation) === vacation.estado) && <StatusBadge
              key="signature"
              type={badgeDeFirma(vacation)}
              size="sm"
              overrideStyle={isInFinalState}
              firma={{ entidad: "vacacion", estadoFirmaId: vacation.estadoFirmaId }}
            />,
            vacation.firmaEstado === 'sent' && vacation.signatureNotifiedAt ? <FontAwesomeIcon key="clock-icon" icon={faClock} className={`${['delivered', 'rejected', 'cancelled'].includes(vacation.estado) ? 'text-gray-600 dark:text-gray-400' : 'text-amber-500 dark:text-amber-400'} text-sm`} title="Esperando verificación de firma" /> : null,
            vacation.pdfPreAprobacionUrl ? <FontAwesomeIcon key="pdf-icon" icon={faFilePdf} className={`${['delivered', 'rejected', 'cancelled'].includes(vacation.estado) ? 'text-gray-600 dark:text-gray-400' : 'text-violet-600 dark:text-violet-600'} text-sm`} title="PDF disponible" /> : null,
          ].filter(Boolean);

          const badgesBottom = vacation.reglas.map((regla, index) => (
            <span key={`regla-${index}`} className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-medium bg-gray-50 text-gray-600 dark:bg-gray-600/50 dark:text-gray-300">
              {regla}
            </span>
          ));

          return (
            <CardItemGeneric
              key={vacation.id}
              title={getUserName(vacation.solicitante)}
              subtitle={getUserPosition(vacation.solicitante)}
              avatarUrl={null}
              avatarFallback={getAvatarFallback(vacation.solicitante)}
              badgesTop={badgesTop}
              badgesBottom={badgesBottom}
              footerLeft={
                <div className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
                  <FontAwesomeIcon icon={faCalendar} className="h-3 w-3" />
                  <span>{formatDateShort(vacation.fechaSolicitud)}</span>
                </div>
              }
              footerActions={
                [
                  {
                    icon: faTrash,
                    onClick: (e: any) => {
                      e?.stopPropagation();
                      handleDelete(vacation.id, vacation.numeroPedido, e);
                    },
                    title: 'Resetear solicitud (la persona la puede pedir de nuevo)',
                    variant: 'default',
                  },
                ].filter(Boolean) as any
              }
              onClick={() => {
                setSelectedVacation(vacation);
                setShowDetailModal(true);
              }}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-600 dark:text-gray-400">Período:</span>
                  <span className="font-medium text-gray-900 dark:text-white text-xs">
                    {vacation.startDate && vacation.endDate ? (
                      <>
                        {formatDateShort(vacation.startDate)} - {formatDateShort(vacation.endDate)}
                      </>
                    ) : (
                      '-'
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-600 dark:text-gray-400">Días solicitados:</span>
                  <span className="font-semibold text-blue-600 dark:text-blue-400">{vacation.diasSolicitados || 0}</span>
                </div>
              </div>
            </CardItemGeneric>
          );
        })}
      </div>
    );
  };

  const linkViejo = rutaNuevaDeVacaciones(location.search);
  if (linkViejo) return <Navigate to={linkViejo} replace />;
  if (!seccion) return <Navigate to={RUTA_VACACIONES} replace />;

  return (
    <PageLayout
      title={`Vacaciones | ${seccion.label}`}
      // El contador y los botones del encabezado son de las SOLICITUDES: en la Gestión contarían otra
      // cosa (personas, no pedidos) y el resumen de estados no aplica. La Gestión trae su propio título
      // con su propio contador.
      itemCount={esLista ? filteredVacations.length : activeTab === 'campania' ? cantidadCampania : undefined}
      subtitle={activeTab === 'solicitudes' ? 'Gestión de solicitudes de vacaciones del personal' : esTodas ? 'Todas las solicitudes, cada una con el estado de la instancia en la que está' : undefined}
      faIcon={{ icon: faCalendar }}
      // Solicitudes es el paso 1 del flujo de vacaciones y «Vacaciones» (todas), el 6 (ver config/flujoFirma.ts).
      // «Todas» no es un paso del flujo (12/12/2026): va arriba de «Flujo» en el menú, sin número.
      titleBadge={activeTab === 'solicitudes' ? <PasoDelFlujoFirma entidad="vacacion" clave="solicitudes" /> : undefined}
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
        esLista ? (
          <div className="flex items-center gap-2">
            <button onClick={() => setShowStatsModal(true)} className="p-2 rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors flex items-center gap-2 text-sm" aria-label="Ver resumen de vacaciones" title="Ver resumen de vacaciones">
              <FontAwesomeIcon icon={faChartSimple} className="h-4 w-4" />
            </button>
            {puedeAbrir('/vacations/calendar') && (
              <button onClick={() => navigate('/vacations/calendar')} className="hidden lg:flex p-2 rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors items-center gap-2 text-sm h-full" title="Ver calendario de vacaciones" aria-label="Ver calendario de vacaciones">
                <FontAwesomeIcon icon={faCalendar} className="h-4 w-4" />
              </button>
            )}
          </div>
        ) : activeTab === 'campania' && accionesCampania ? (
          <div className="flex items-center gap-2">{accionesCampania}</div>
        ) : undefined
      }
      searchAndFilters={
        <div className="space-y-4">
          {/* Las secciones ya no son pestañas: van en el menú (grupo «Vacaciones»). La Gestión trae sus propios filtros, así que los de acá solo salen con las solicitudes. */}
          {/* Los filtros van en el modal de «Filtros», igual que en Usuarios y Pedidos. El sentinela
              "all" se conserva adentro de la página —lo leen `matchesStatus`, `matchesProject` y el
              texto del vacío— y se traduce a "" acá, que es lo que `SearchAndFilters` entiende por
              "sin filtro" para el badge y el contador. */}
          {esLista && (
            <SearchAndFilters
              searchTerm={searchTerm}
              onSearchChange={setSearchTerm}
              searchPlaceholder="Buscar solicitudes..."
              selectFilters={[
                {
                  label: 'Proyecto',
                  value: projectFilter === 'all' ? '' : projectFilter,
                  onChange: (v) => setProjectFilter(v || 'all'),
                  placeholder: 'Todos los Proyectos',
                  options: uniqueProjects.map((pName) => ({ value: pName, label: pName })),
                },
                {
                  label: 'Estado',
                  value: statusFilter === 'all' ? '' : statusFilter,
                  onChange: (v) => setStatusFilter(v || 'all'),
                  placeholder: 'Todos los estados',
                  options: esTodas
                    ? [
                        { value: 'pending', label: 'Pendientes (en la jerarquía)' },
                        { value: 'pre_approved', label: 'Para aprobar' },
                        // Las etapas de la firma, con el nombre que tengan configurado.
                        ...ETAPAS_DE_APROBADA.map((base) => ({ value: BADGE_DE_BASE[base], label: estadoFirmaPara(estadosFirma, 'vacacion', base)?.nombre || ESTADO_FIRMA_POR_DEFECTO[base].nombre })),
                        { value: 'approved', label: 'Aprobadas (sin firma)' },
                        { value: 'delivered', label: 'Entregadas' },
                        { value: 'rejected', label: 'Rechazadas' },
                        { value: 'cancelled', label: 'Canceladas' },
                      ]
                    : [
                    { value: 'por_aprobar', label: 'Por aprobar (paso 1)' },
                    { value: 'pending', label: 'Pendientes (en la jerarquía)' },
                    { value: 'pre_approved', label: 'Para aprobar' },
                    { value: 'approved', label: 'Aprobadas' },
                    { value: 'rejected', label: 'Rechazadas' },
                    { value: 'cancelled', label: 'Canceladas' },
                  ],
                },
              ]}
              extraActions={
                isXXL ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <button onClick={() => setViewMode('cards')} className={`px-4 py-2 rounded-md transition-all border dark:border-gray-700 ${viewMode === 'cards' ? 'bg-blue-500 text-white shadow-sm border-blue-500' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'}`} title="Vista de tarjetas" aria-label="Vista de tarjetas">
                      <FontAwesomeIcon icon={faGrip} className="h-4 w-4" />
                    </button>
                    <button onClick={() => setViewMode('table')} className={`px-4 py-2 rounded-md transition-all border dark:border-gray-700 ${viewMode === 'table' ? 'bg-blue-500 text-white shadow-sm border-blue-500' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'}`} title="Vista de tabla" aria-label="Vista de tabla">
                      <FontAwesomeIcon icon={faTable} className="h-4 w-4" />
                    </button>
                  </div>
                ) : undefined
              }
            />
          )}
        </div>
      }
    >
      {activeTab === 'campania' ? (
        <CampaniaTab onCantidad={setCantidadCampania} onAcciones={setAccionesCampania} />
      ) : activeTab === 'plan' ? (
        <PlanesPorProyectoTab />
      ) : activeTab === 'gestion' ? (
        <UserVacationManagementTab />
      ) : (
        <div className="space-y-6">
          <div>
            {loading ? (
              <div className="flex justify-center items-center py-12">
                <LoadingSpinner message="Cargando vacaciones..." />
              </div>
            ) : (
              <>
                {viewMode === 'cards' ? (
                  renderCardsView()
                ) : (
                  <>
                  {/* Barra de selección masiva, como la de Para firmar en Contratos. */}
                  {idsTildadas.length > 0 && (
                    <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-blue-200 dark:border-blue-900/50 bg-blue-50 dark:bg-blue-900/20 px-4 py-2.5">
                      <span className="text-sm font-medium text-blue-700 dark:text-blue-300">
                        {idsTildadas.length} solicitud{idsTildadas.length === 1 ? '' : 'es'} seleccionada{idsTildadas.length === 1 ? '' : 's'}
                      </span>
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={() => setTildadas(new Set())} disabled={!!reseteandoMasivo} className="text-xs text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 whitespace-nowrap disabled:opacity-60">
                          Deseleccionar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleBulkReset(idsTildadas)}
                          disabled={!!reseteandoMasivo}
                          title="Resetear las tildadas: se borran y cada persona la puede pedir de nuevo"
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-600 text-white hover:bg-red-700 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          <FontAwesomeIcon icon={reseteandoMasivo ? faSpinner : faTrash} spin={!!reseteandoMasivo} />
                          {reseteandoMasivo ? `Reseteando ${reseteandoMasivo.hechos} de ${reseteandoMasivo.total}…` : `Eliminar (${idsTildadas.length})`}
                        </button>
                      </div>
                    </div>
                  )}
                  <TablaConEncabezadoFijo className="rounded border dark:border-slate-800" tabla="w-full dark:bg-slate-800/80 table-auto">
                    <thead>
                      <tr>
                        {/* Colaborador primero y fija a la izquierda: es lo que identifica la fila al correr la tabla. La casilla va adentro, así queda fija con el nombre. */}
                        <th className={`text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300 sticky -left-px z-[15] bg-white dark:bg-gray-800 ${FIN_COL_FIJA}`}>
                          <span className="flex items-center gap-3">
                            <input
                              type="checkbox"
                              className="cursor-pointer accent-blue-600"
                              checked={todasTildadas}
                              ref={(el) => {
                                if (el) el.indeterminate = !todasTildadas && idsTildadas.length > 0;
                              }}
                              onChange={() => setTildadas(todasTildadas ? new Set() : new Set(filteredVacations.map((v) => v.id)))}
                              disabled={filteredVacations.length === 0 || !!reseteandoMasivo}
                              title="Seleccionar todas las solicitudes de la lista"
                              aria-label="Seleccionar todas"
                            />
                            Colaborador
                          </span>
                        </th>
                        <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300 text-nowrap">Período</th>
                        <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300 text-nowrap">Fecha</th>
                        <th className="text-left text-nowrap py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">N° Solicitud</th>
                        <th className="text-left text-nowrap py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Campaña</th>
                        {/*                       <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Regla/s</th> */}
                        {/*<th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Cliente</th>*/}
                        <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300 whitespace-nowrap">Rol/es Empresa</th>
                        <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Cliente</th>
                        <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Proyecto</th>
                        <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Estado</th>
                        {/* La jerarquía que la aprueba (15/11/2026): qué dijo cada nivel, o que el proyecto no lo tiene. */}
                        <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Supervisor</th>
                        <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Coordinador</th>
                        {!esTodas && <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Firma</th>}
                        {/* Fija a la derecha, como en Solicitudes: con la tabla ancha, los botones quedaban fuera de la vista. */}
                        <th className="col-acciones text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Acciones</th>
                      </tr>
                    </thead>

                    <tbody>
                      {filteredVacations.map((vacation) => (
                        <tr key={vacation.id} style={saliendo.has(vacation.id) ? { transform: 'translateX(-110%)', opacity: 0, transition: `transform ${MS_SALIDA_FILA}ms ease-in, opacity ${MS_SALIDA_FILA}ms ease-in`, pointerEvents: 'none' } : undefined} className={`group border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50 cursor-pointer ${saliendo.has(vacation.id) ? 'bg-green-50 dark:bg-green-900/20' : ''}`} onClick={() => handleOpenModal(vacation)}>
                          {/* Fondo opaco: la celda fija tapa lo que pasa por debajo al correr la tabla. */}
                          {/*
                            Como el Colaborador de Solicitudes y Contratos: el nombre, el tilde si ya se validó
                            contra el Padrón de ARCA y el globo si dejó un comentario (en el hover; el click abre el detalle).
                          */}
                          <td className={`py-3 px-4 sticky -left-px z-[5] bg-white dark:bg-[#1b2637] group-hover:bg-gray-50 dark:group-hover:bg-[#293344] ${FIN_COL_FIJA}`}>
                            <p className="flex items-center gap-1.5 font-medium text-gray-900 dark:text-white text-sm whitespace-nowrap">
                              <input
                                type="checkbox"
                                className="mr-1.5 cursor-pointer accent-blue-600"
                                checked={tildadas.has(vacation.id)}
                                onClick={(e) => e.stopPropagation()}
                                onChange={() =>
                                  setTildadas((prev) => {
                                    const nuevo = new Set(prev);
                                    if (nuevo.has(vacation.id)) nuevo.delete(vacation.id);
                                    else nuevo.add(vacation.id);
                                    return nuevo;
                                  })
                                }
                                disabled={!!reseteandoMasivo}
                                aria-label={`Seleccionar la solicitud de ${getUserName(vacation.solicitante)}`}
                              />
                              <span>{getUserName(vacation.solicitante)}</span>
                              {vacation.arcaNombre && <NombreArca estado={estadoNombreArca({ cuit: vacation.arcaNombre.cuit || undefined, sinCuit: vacation.arcaNombre.sinCuit, validadoAt: vacation.arcaNombre.validadoAt })} fecha={vacation.arcaNombre.validadoAt} rotuloEnTooltip />}
                            </p>
                          </td>
                          {/* Mismo formato que Alta / Baja en Equipo del proyecto. Los días y el saldo están en el detalle. */}
                          <td className="py-3 px-4">
                            {vacation.startDate && vacation.endDate ? (
                              <div className="flex flex-col gap-1 text-xs text-gray-600 dark:text-gray-400 whitespace-nowrap">
                                <span>
                                  <span className="text-gray-400">Desde:</span> {fechaDMA(vacation.startDate)}
                                </span>
                                <span>
                                  <span className="text-gray-400">Hasta:</span> {fechaDMA(vacation.endDate)}
                                </span>
                              </div>
                            ) : (
                              <span className="text-xs text-gray-400 dark:text-gray-500">-</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-sm text-gray-600 dark:text-gray-400 text-nowrap">{vacation.fechaSolicitud ? new Date(vacation.fechaSolicitud).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}</td>
                          <td className="py-3 px-4">
                            <span className="bg-gray-50 dark:bg-gray-600/20 text-xs text-nowrap text-gray-600 dark:text-gray-400 px-2 rounded">{getFormattedVacationNumber(vacation.numeroPedido)}</span>
                          </td>
                          <td className="py-3 px-4">{vacation.campaniaId ? <LinkCampania id={vacation.campaniaId} nombre={nombreDeCampania(vacation)} /> : <span className="text-xs text-gray-400 dark:text-gray-500">-</span>}</td>
                          {/*                         <td className="py-3 px-4">
                        <div className="flex flex-col gap-2">
                          {vacation.reglas.map((regla, index) => (
                            <span key={index} className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-medium bg-gray-50 text-gray-600 dark:bg-gray-600/50 dark:text-gray-300 text-nowrap w-fit">
                              {regla}
                            </span>
                          ))}
                        </div>
                      </td> */}
                          {/* <td className="py-3 px-4">
                          {(() => {
                            // Calculate client from project
                            const clientNames: string[] = [];
                            if (vacation.projectsInfo && vacation.projectsInfo.length > 0) {
                              vacation.projectsInfo.forEach((pInfo) => {
                                const fullProject = allProjects.find((proj) => proj.name === pInfo.name);
                                if (fullProject && fullProject.clientId) {
                                  const cid = typeof fullProject.clientId === "object" ? (fullProject.clientId as any)._id : fullProject.clientId;
                                  const client = allClients.find((c) => c._id === cid);
                                  if (client && client.name && !clientNames.includes(client.name)) {
                                    clientNames.push(client.name);
                                  }
                                }
                              });
                            }
                            if (clientNames.length > 0) {
                              return <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-cyan-100 dark:bg-cyan-900 text-cyan-800 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800 whitespace-nowrap">{clientNames.join(", ")}</span>;
                            }
                            return <span className="text-xs text-gray-500">-</span>;
                          })()}
                        </td> */}
                          {/* Rol/es Empresa, Cliente y Proyecto con la misma tipografía que Solicitudes de contratación. */}
                          <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">{rolesEmpresaDe(vacation) || <span className="text-xs text-gray-400">-</span>}</td>
                          {/* Cliente y proyecto en dos columnas, línea a línea: el proyecto queda enfrentado a su cliente. */}
                          <td className="px-4 py-3">
                            {vacation.userSnapshot?.projects?.length ? (
                              <div className="flex flex-col gap-1">
                                {vacation.userSnapshot.projects.map((p, idx) => (
                                  <span key={idx} className="text-xs text-gray-700 dark:text-gray-300 whitespace-nowrap">
                                    {clienteDe(p) || <span className="text-gray-400">-</span>}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-xs text-gray-400">-</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {vacation.userSnapshot?.projects?.length ? (
                              <div className="flex flex-col gap-1">
                                {vacation.userSnapshot.projects.map((p, idx) => {
                                  const centro = centroCostoDe(p.name);
                                  return (
                                    <span key={idx} className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-700 dark:text-gray-300 whitespace-nowrap">
                                      {/* El centro de costo, adelante del nombre, con el badge violeta de Solicitudes. */}
                                      {centro && <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold leading-none bg-purple-50 dark:bg-purple-900/20 text-purple-700 dark:text-purple-400 border border-purple-100 dark:border-purple-800/50">{centro}</span>}
                                      {p.name}
                                    </span>
                                  );
                                })}
                              </div>
                            ) : (
                              <span className="text-xs text-gray-400 italic">Sin proyecto</span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            {/* En «Vacaciones» (todas), un solo estado: el de la firma si la aprobada la lleva, con su PDF. */}
                            {esTodas && instanciaDe(vacation) !== vacation.estado ? renderSignatureStatus(vacation) : <StatusBadge type={mapVacationStatusToStatusType(vacation.estado, etapaDeSolicitud(vacation))} size="sm" />}
                          </td>
                          <td className="py-3 px-4">
                            <NivelDeAprobacion vacation={{ status: vacation.estado, cadena: vacation.cadena as any, aprobaciones: vacation.aprobaciones as any, nombresAprobadores: vacation.nombresAprobadores }} nivel="supervisor" />
                          </td>
                          <td className="py-3 px-4">
                            <NivelDeAprobacion vacation={{ status: vacation.estado, cadena: vacation.cadena as any, aprobaciones: vacation.aprobaciones as any, nombresAprobadores: vacation.nombresAprobadores }} nivel="coordinador" />
                          </td>
                          {!esTodas && <td className="py-3 px-4">{renderSignatureStatus(vacation)}</td>}
                          {/*
                            ACCIONES, COMO EN SOLICITUDES: Aprobar (verde, tilde) arriba de Rechazar (rojo, cruz) y el tacho al
                            lado. Aprobar sólo se habilita cuando la jerarquía terminó; mientras espera al supervisor o al
                            coordinador queda apagado y el hover dice a quién (el admin no se adelanta). Rechazar, siempre que
                            siga en juego.
                          */}
                          <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-center gap-2">
                              {(vacation.estado === 'pending' || vacation.estado === 'pre_approved') && (() => {
                                const etapa = etapaDeSolicitud(vacation);
                                const espera = vacation.estado === 'pending' && (etapa === 'supervisor' || etapa === 'coordinador') ? etapa : null;
                                return (
                                  <div className="flex flex-col items-stretch gap-2">
                                    <button
                                      onClick={() => handleApprove(vacation)}
                                      disabled={!!espera || updating}
                                      className="h-8 w-8 rounded transition-colors flex items-center justify-center bg-green-100 text-green-700 hover:bg-green-200 dark:bg-green-900/30 dark:text-green-400 dark:hover:bg-green-900/50 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-green-100 dark:disabled:hover:bg-green-900/30"
                                      title={espera ? `Espera la aprobación del ${espera}` : 'Aprobar'}
                                      aria-label="Aprobar"
                                    >
                                      <FontAwesomeIcon icon={faCheck} className="h-3.5 w-3.5" />
                                    </button>
                                    <button onClick={() => handleReject(vacation)} disabled={updating} className="h-8 w-8 rounded transition-colors flex items-center justify-center bg-red-100 text-red-700 hover:bg-red-200 dark:bg-red-900/30 dark:text-red-400 dark:hover:bg-red-900/50 disabled:opacity-40" title="Rechazar" aria-label="Rechazar">
                                      <FontAwesomeIcon icon={faTimes} className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                );
                              })()}
                              {/* EL COMENTARIO DE QUIEN PIDIÓ (08/12/2026, pedido del usuario): un ojito al lado del tacho, en vez del globito junto al nombre. */}
                              {vacation.comentario && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    Swal.fire({ title: `Comentario de ${getUserName(vacation.solicitante)}`, text: vacation.comentario || "", icon: "info", confirmButtonText: "Cerrar", confirmButtonColor: "#3b82f6" });
                                  }}
                                  className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors"
                                  title={`Ver el comentario: ${vacation.comentario}`}
                                  aria-label="Ver el comentario"
                                >
                                  <FontAwesomeIcon icon={faEye} className="h-4 w-4" />
                                </button>
                              )}
                              <button onClick={(e) => handleDelete(vacation.id, vacation.numeroPedido, e)} className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-red-50 dark:hover:bg-red-900/30 hover:text-red-600 dark:hover:text-red-400 transition-colors" title="Resetear: se borra y la persona la puede pedir de nuevo" aria-label="Resetear">
                                <FontAwesomeIcon icon={faTrash} className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </TablaConEncabezadoFijo>
                  </>
                )}

                {!loading && filteredVacations.length === 0 && (
                  <div className="text-center py-12">
                    <FontAwesomeIcon icon={faCalendar} className="h-16 w-16 text-gray-400 mb-4" />
                    <p className="text-gray-600 dark:text-gray-400">{searchTerm || statusFilter !== 'all' ? 'No se encontraron solicitudes con los filtros aplicados' : 'No hay solicitudes de vacaciones registradas'}</p>
                  </div>
                )}

                {totalPages > 1 && (
                  <div className="flex justify-center items-center gap-2 mt-6">
                    <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="px-4 py-2 rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                      Anterior
                    </button>
                    <span className="text-gray-600 dark:text-gray-400">
                      Página {page} de {totalPages}
                    </span>
                    <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="px-4 py-2 rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                      Siguiente
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      <Modal
        isOpen={showDetailModal && !!selectedVacation}
        onClose={() => setShowDetailModal(false)}
        title="Detalles de Vacaciones"
        size="md"
        footer={renderModalFooter()}
        customHeader={
          <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-slate-900 sticky top-0 py-3 z-50">
            <div className="flex items-center gap-3">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">Detalles de Vacaciones</h2>
              {currentVacationIndex >= 0 && (
                <span className="text-sm text-gray-500 dark:text-gray-400 ml-2">
                  {currentVacationIndex + 1} de {filteredVacations.length}
                </span>
              )}
            </div>
            <button onClick={() => setShowDetailModal(false)} className="p-2 rounded hover:bg-gray-100 dark:hover:bg-gray-700" aria-label="Cerrar modal" title="Cerrar">
              <FontAwesomeIcon icon={faTimes} className="h-5 w-5 text-gray-500" />
            </button>
          </div>
        }
      >
        {selectedVacation && (
          <div className="space-y-6">
            <div className="flex flex-wrap justify-between gap-3">
              <span>
                <p className="text-sm px-2 text-gray-600 dark:bg-gray-600/20 dark:text-gray-400 rounded">Nº Solicitud: {getFormattedVacationNumber(selectedVacation.numeroPedido)}</p>
                {selectedVacation.campaniaId && <LinkCampania id={selectedVacation.campaniaId} nombre={nombreDeCampania(selectedVacation)} className="mt-1 ml-2" />}
              </span>
              <div className="flex flex-wrap gap-2">
                <StatusBadge type={mapVacationStatusToStatusType(selectedVacation.estado, etapaDeSolicitud(selectedVacation))} size="sm" />
                <div className="flex items-center gap-1.5">
                  {(selectedVacation.requiresSignature || selectedVacation.firmaEstado !== 'not_required') && (
                    <StatusBadge
                      type={
                        mapVacationSignatureStateToStatusType({
                          status: selectedVacation.estado,
                          requiresSignature: selectedVacation.requiresSignature || true,
                          signatureStatus: selectedVacation.firmaEstado,
                          firmaEnCircuito: selectedVacation.firmaEnCircuito,
                        })!
                      }
                      size="sm"
                      overrideStyle={isVacationInFinalState(selectedVacation.estado)}
                      firma={{ entidad: "vacacion", estadoFirmaId: selectedVacation.estadoFirmaId }}
                    />
                  )}
                  {/* Mover el estado dentro de su etapa (Estados de firma, 08/12/2026). */}
                  {(selectedVacation.requiresSignature || selectedVacation.firmaEstado !== 'not_required') && (
                    <SelectorEstadoFirma
                      entidad="vacacion"
                      id={selectedVacation.id}
                      base={BASE_DE_BADGE[mapVacationSignatureStateToStatusType({ status: selectedVacation.estado, requiresSignature: true, signatureStatus: selectedVacation.firmaEstado, firmaEnCircuito: selectedVacation.firmaEnCircuito }) || '']}
                      estadoFirmaId={selectedVacation.estadoFirmaId}
                      onCambio={(estadoFirmaId) => { setSelectedVacation((prev) => (prev ? { ...prev, estadoFirmaId } : prev)); loadRecords(); }}
                    />
                  )}
                  {selectedVacation.firmaEstado === 'sent' && selectedVacation.signatureNotifiedAt && <FontAwesomeIcon icon={faClock} className={`${['delivered', 'rejected', 'cancelled'].includes(selectedVacation.estado) ? 'text-gray-600 dark:text-gray-400' : 'text-amber-500 dark:text-amber-400'} text-sm`} title="Esperando verificación de firma" />}
                  {selectedVacation.pdfPreAprobacionUrl && <FontAwesomeIcon icon={faFilePdf} className={`${['delivered', 'rejected', 'cancelled'].includes(selectedVacation.estado) ? 'text-gray-600 dark:text-gray-400' : 'text-violet-600 dark:text-violet-600'} text-sm`} title="PDF disponible" />}
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded bg-blue-500 dark:bg-blue-600 flex items-center justify-center text-white font-semibold flex-shrink-0">{getUserInitials(getUserName(selectedVacation.solicitante))}</div>
                <div>
                  <p className="font-semibold text-slate-800 dark:text-slate-100 text-lg">{getUserName(selectedVacation.solicitante)}</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-6 pt-2 w-full border-t border-gray-100 dark:border-gray-700/50">
                {/* Sede */}
                <div className="flex flex-col">
                  <span className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1 flex gap-1 items-center">
                    <FontAwesomeIcon icon={faBuilding} className="h-3 w-3 text-gray-400" /> Sede
                  </span>
                  {selectedVacation.userSnapshot?.sedes && selectedVacation.userSnapshot.sedes.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {selectedVacation.userSnapshot.sedes.map((s, idx) => (
                        <span key={idx} className="inline-flex items-center px-2 py-1 rounded-md text-xs font-medium bg-amber-100 dark:bg-amber-900 text-amber-800 dark:text-amber-300">
                          {s}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs text-gray-500">Sin sede</span>
                  )}
                </div>

                {/* Rol/es Empresa */}
                <div className="flex flex-col">
                  <span className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1 flex gap-1 items-center">
                    <FontAwesomeIcon icon={faIdCard} className="h-3 w-3 text-gray-400" /> Rol/es Empresa
                  </span>
                  {(() => {
                    const rfIds = selectedVacation.userSnapshot?.rolesFrameIds || [];
                    if (rfIds.length === 0) {
                      const oldFrames = selectedVacation.userSnapshot?.rolFrames || [];
                      if (oldFrames.length === 0) return <span className="text-xs text-gray-500">Sin rol frame</span>;
                      return (
                        <div className="flex flex-wrap gap-1">
                          {oldFrames.map((rf, idx) => (
                            <span key={idx} className="inline-flex items-center px-2 py-1 rounded-md text-[10px] font-bold bg-purple-600 text-white dark:bg-purple-900 dark:text-purple-300 shadow-sm uppercase tracking-tight">
                              {rf}
                            </span>
                          ))}
                        </div>
                      );
                    }
                    return (
                      <div className="flex flex-wrap gap-1">
                        {rfIds.map((rfId, idx) => {
                          const roleFrameObj = allRoleFrames.find((item) => item._id === rfId);
                          const name = roleFrameObj ? roleFrameObj.name : rfId;
                          return (
                            <span key={idx} className="inline-flex items-center px-2 py-1 rounded-md text-[10px] font-bold bg-purple-600 text-white dark:bg-purple-900 dark:text-purple-300 shadow-sm uppercase tracking-tight">
                              {name}
                            </span>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>

                {/* Cliente/s */}
                <div className="flex flex-col">
                  <span className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1 flex gap-1 items-center">
                    <FontAwesomeIcon icon={faBuilding} className="h-3 w-3 text-gray-400" /> Cliente/s
                  </span>
                  {(() => {
                    const clientSet = new Set<string>();
                    // 1. From userSnapshot clients (if backend provided any)
                    if (selectedVacation.userSnapshot?.clients && selectedVacation.userSnapshot.clients.length > 0) {
                      selectedVacation.userSnapshot.clients.forEach((c) => clientSet.add(c));
                    }
                    // 2. From projects in userSnapshot - lookup in allProjects to get clientId
                    if (selectedVacation.userSnapshot?.projects && selectedVacation.userSnapshot.projects.length > 0) {
                      selectedVacation.userSnapshot.projects.forEach((p) => {
                        // Find project in allProjects by name
                        const fullProject = allProjects.find((proj) => proj.name === p.name);
                        if (fullProject && fullProject.clientId) {
                          const cid = typeof fullProject.clientId === 'object' ? (fullProject.clientId as any)._id : fullProject.clientId;
                          const client = allClients.find((c) => c._id === cid);
                          if (client && client.name) clientSet.add(client.name);
                        }
                      });
                    }
                    // 3. Also check projectsInfo from metadata
                    if (selectedVacation.projectsInfo && selectedVacation.projectsInfo.length > 0) {
                      selectedVacation.projectsInfo.forEach((pInfo) => {
                        const fullProject = allProjects.find((proj) => proj.name === pInfo.name);
                        if (fullProject && fullProject.clientId) {
                          const cid = typeof fullProject.clientId === 'object' ? (fullProject.clientId as any)._id : fullProject.clientId;
                          const client = allClients.find((c) => c._id === cid);
                          if (client && client.name) clientSet.add(client.name);
                        }
                      });
                    }

                    const uniqueClients = Array.from(clientSet);
                    if (uniqueClients.length > 0) {
                      return (
                        <div className="flex flex-wrap gap-1">
                          {uniqueClients.map((name, idx) => (
                            <span key={idx} className="inline-flex items-center px-2 py-1 rounded-md text-xs font-medium bg-cyan-100 dark:bg-cyan-900 text-cyan-800 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800">
                              {name}
                            </span>
                          ))}
                        </div>
                      );
                    }
                    return <span className="text-xs text-gray-500">Sin clientes</span>;
                  })()}
                </div>

                {/* Proyectos */}
                <div className="flex flex-col">
                  <span className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1 flex gap-1 items-center">
                    <FontAwesomeIcon icon={faBriefcase} className="h-3 w-3 text-gray-400" /> Proyecto/s
                  </span>
                  {selectedVacation.userSnapshot?.projects && selectedVacation.userSnapshot.projects.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {selectedVacation.userSnapshot.projects.map((p, idx) => (
                        <span key={idx} className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-blue-600 text-white dark:bg-blue-900 dark:text-blue-300 shadow-sm">
                          {p.name}
                          {p.clientName && <span className="ml-1 text-[10px] opacity-90 font-normal">({p.clientName})</span>}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs text-gray-500">Sin proyectos</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-4">
              {selectedVacation.reglas && selectedVacation.reglas.length > 0 && (
                <div>
                  <p className="text-sm text-slate-500 dark:text-slate-400">Reglas aplicadas</p>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {selectedVacation.reglas.map((regla, index) => (
                      <span key={index} className="inline-flex items-center px-2.5 py-0.5 rounded text-sm font-medium bg-gray-50 text-gray-600 dark:bg-gray-600/50 dark:text-gray-300">
                        {regla}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {selectedVacation.pdfPreAprobacionUrl
                ? (() => {
                    // Empresa(s) para descargar: si el contrato del solicitante tiene empresa fija, se usa SOLO esa
                    // (descarga directa con ella); si no, se ofrecen todas las empresas del proyecto para elegir.
                    // Réplica de la fila "Contrato | Empresa" del modal de Contratos.
                    const effectiveEmpresas = empresaInfo?.hasContractEmpresa && empresaInfo.contractEmpresa ? [empresaInfo.contractEmpresa] : (empresaInfo?.projectEmpresas ?? []);
                    const empresaLabel = effectiveEmpresas.map((e) => e.label).join(' | ');
                    const docLabel = 'Solicitud de Vacaciones';
                    const multiEmpresa = effectiveEmpresas.length > 1;

                    return (
                      <div>
                        <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Documento | Empresa</p>
                        <div className="flex items-center justify-between gap-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-2.5 py-1.5">
                          <span className="text-sm text-gray-700 dark:text-gray-200 flex items-center gap-1.5 flex-wrap min-w-0" title={empresaLabel ? `${docLabel} | ${empresaLabel}` : docLabel}>
                            <FontAwesomeIcon icon={faFilePdf} className="h-4 w-4 text-violet-600 shrink-0" />
                            <span className="truncate">{docLabel}</span>
                            {effectiveEmpresas.map((emp) => (
                              <span key={emp.id} className="inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-bold bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-800/50 shrink-0" title={empresaInfo?.hasContractEmpresa ? 'Empresa fija del contrato' : 'Empresa del proyecto'}>
                                {emp.label}
                              </span>
                            ))}
                            {effectiveEmpresas.length === 0 && <span className="text-[10px] text-gray-400 italic shrink-0">Sin empresa</span>}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            {/*
                              VISUALIZAR (08/12/2026, pedido del usuario: «un ojito de visualizar en vez de descargar»): abre el
                              documento TAL COMO ESTÁ, sin regenerarlo. Antes el botón lo generaba de nuevo en cada clic, aun
                              después de mandarlo a firmar. La empresa es siempre la del contrato (memoria del usuario).
                            */}
                            <a href={`${import.meta.env.VITE_API_URL}${selectedVacation.pdfPreAprobacionUrl}`} target="_blank" rel="noopener noreferrer" title="Ver documento" aria-label="Ver documento" className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors shrink-0">
                              <FontAwesomeIcon icon={faEye} className="h-4 w-4" />
                            </a>
                            {/* Sólo si el contrato no tiene empresa y el proyecto tiene varias: generarlo con otra. */}
                            {multiEmpresa && (
                              <div className="relative shrink-0">
                                <button type="button" onClick={() => setDownloadMenuOpen((o) => !o)} disabled={isRegeneratingPdf} title="Generarlo con otra empresa (el contrato no tiene una)" className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors">
                                  <FontAwesomeIcon icon={isRegeneratingPdf ? faSpinner : faRotateRight} spin={isRegeneratingPdf} className="h-4 w-4" />
                                </button>
                                {downloadMenuOpen && !isRegeneratingPdf && (
                                  <div className="absolute right-0 z-50 mt-1 w-56 max-h-60 overflow-auto rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-lg py-1">
                                    <p className="px-3 py-1.5 text-xs font-semibold text-gray-400 uppercase tracking-wider">Generar con:</p>
                                    {effectiveEmpresas.map((e) => (
                                      <button key={e.id} type="button" onClick={() => handleDownloadWithEmpresa(e.id)} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors">
                                        <FontAwesomeIcon icon={faRotateRight} className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                                        <span className="truncate">{e.label}</span>
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                        {selectedVacation.estado === 'pre_approved' && (
                          <p className="text-sm text-green-600 dark:text-green-400 mt-2 flex items-center gap-2">
                            <FontAwesomeIcon icon={faCheckCircle} />
                            Su pdf fue generado.
                          </p>
                        )}
                      </div>
                    );
                  })()
                : selectedVacation.estado === 'pre_approved' && (
                    <div className="p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded">
                      <div className="flex items-start gap-3">
                        <FontAwesomeIcon icon={faExclamationTriangle} className="text-amber-500 mt-0.5" />
                        <div className="flex-1">
                          <p className="text-sm font-medium text-amber-800 dark:text-amber-300">PDF no disponible</p>
                          <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">Hubo un problema al generar el PDF de pre-aprobación o no se encontró una plantilla.</p>
                          <button onClick={() => handleRegeneratePdf(selectedVacation.id)} disabled={isRegeneratingPdf} className="mt-2 text-xs font-bold text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 flex items-center gap-1">
                            <FontAwesomeIcon icon={isRegeneratingPdf ? faSpinner : faRotateRight} spin={isRegeneratingPdf} />
                            {isRegeneratingPdf ? 'Generando...' : 'Intentar generar PDF ahora'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

              <div className="flex flex-wrap gap-x-10 gap-y-4">
                {selectedVacation.startDate && (
                  <div>
                    <p className="text-sm text-slate-500 dark:text-slate-400">Fecha de Inicio</p>
                    <p className="font-medium text-slate-800 dark:text-slate-100">{formatDateShort(selectedVacation.startDate)}</p>
                  </div>
                )}
                {selectedVacation.endDate && (
                  <div>
                    <p className="text-sm text-slate-500 dark:text-slate-400">Fecha de Fin</p>
                    <p className="font-medium text-slate-800 dark:text-slate-100">{formatDateShort(selectedVacation.endDate)}</p>
                  </div>
                )}
                <div>
                  <p className="text-sm text-slate-500 dark:text-slate-400">Días Solicitados</p>
                  <p className="font-medium text-slate-800 dark:text-slate-100">
                    {selectedVacation.diasSolicitados} día{selectedVacation.diasSolicitados > 1 ? 's' : ''}
                  </p>
                </div>
                {/* El «Disponible» de Gestión por Usuario para su año de saldo, con esta solicitud ya descontada. */}
                {(() => {
                  const anio = anioDeSaldo(selectedVacation);
                  const clave = `${selectedVacation.userId}|${anio}`;
                  const valor = clave in quedan ? quedan[clave] : null;
                  return (
                    <div title={anio ? `Lo que le queda del saldo ${anio}, contando esta solicitud y las demás pendientes (Gestión por Usuario › Disponible)` : undefined}>
                      <p className="text-sm text-slate-500 dark:text-slate-400">Le quedan</p>
                      <p className="font-medium text-slate-800 dark:text-slate-100">{valor === null ? (Object.keys(quedan).length ? '—' : '…') : `${valor} día${valor === 1 ? '' : 's'}`}</p>
                    </div>
                  );
                })()}
              </div>
            </div>

            {selectedVacation.estado === 'delivered' && (
              <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 p-4 rounded">
                <div className="flex items-start gap-3">
                  <FontAwesomeIcon icon={faCheckCircle} className="h-5 w-5 text-green-600 dark:text-green-400 mt-0.5" />
                  <div className="flex-1">
                    <h4 className="font-semibold text-green-800 dark:text-green-400 mb-1">Solicitud Entregada</h4>
                    <p className="text-sm text-green-700 dark:text-green-300 mb-2">Su solicitud ha sido entregada exitosamente.</p>
                  </div>
                </div>
              </div>
            )}

            {selectedVacation.estado === 'approved' && selectedVacation.requiresSignature && selectedVacation.firmaEstado === 'sent' && !selectedVacation.signatureNotifiedAt && (
              <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 p-4 rounded">
                <div className="flex items-start gap-3">
                  <FontAwesomeIcon icon={faFileSignature} className="h-5 w-5 text-blue-600 dark:text-blue-400 mt-0.5" />
                  <div className="flex-1">
                    <h4 className="font-semibold text-blue-800 dark:text-blue-400 mb-1">Documento Enviado para Firma</h4>
                    <p className="text-sm text-blue-700 dark:text-blue-300 mb-2">Se le ha enviado un email con el documento para firmar.</p>
                    <p className="text-xs text-blue-600 dark:text-blue-400 opacity-90">Una vez que haya completado la firma, podrá avisar que firmó. Si no llega el aviso igualmente revisar en la plataforma de Firmas si esta fue realizada.</p>
                  </div>
                </div>
              </div>
            )}

            {(() => {
              if (selectedVacation.estado === 'delivered') return null;

              return (
                selectedVacation.requiresSignature &&
                selectedVacation.firmaEstado === 'sent' &&
                selectedVacation.signatureNotifiedAt && (
                  <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-500/50 p-4 rounded">
                    <div className="flex items-start gap-3">
                      <FontAwesomeIcon icon={faClock} className="h-5 w-5 text-amber-600 dark:text-amber-400 mt-0.5" />
                      <div className="flex-1">
                        <h4 className="font-semibold text-amber-800 dark:text-amber-400 mb-1">Usuario notificó firma completada</h4>
                        <p className="text-sm text-amber-700 dark:text-amber-300 mb-2">El usuario {getUserName(selectedVacation.solicitante)} indica que completó la firma del documento. Por favor verificá antes de confirmar.</p>
                        <p className="text-xs text-amber-600 dark:text-amber-400">Notificado el: {new Date(selectedVacation.signatureNotifiedAt).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                      </div>
                    </div>
                  </div>
                )
              );
            })()}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-x-8 gap-y-4 pt-6 border-t border-slate-200 dark:border-slate-700">
              <div>
                <p className="text-sm text-slate-500 dark:text-slate-400">Fecha de Solicitud</p>
                <p className="font-medium text-slate-800 dark:text-slate-100">{new Date(selectedVacation.fechaSolicitud).toLocaleDateString()}</p>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={showStatsModal} onClose={() => setShowStatsModal(false)} title="Resumen de vacaciones" size="md">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-4">
            {[
              { label: 'Pendientes', value: stats.pending, icon: faClock, color: 'bg-yellow-50 dark:bg-yellow-900/20 text-yellow-600 dark:text-yellow-400' },
              { label: 'Preaprobadas', value: stats.pre_approved, icon: faCheck, color: 'bg-cyan-50 dark:bg-cyan-900/20 text-cyan-600 dark:text-cyan-400' },
              { label: 'Aprobadas', value: stats.approved, icon: faCheckCircle, color: 'bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400' },
              { label: 'Entregadas', value: stats.delivered, icon: faCheckCircle, color: 'bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400' },
              { label: 'Rechazadas', value: stats.rejected, icon: faTimesCircle, color: 'bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400' },
              { label: 'Canceladas', value: stats.cancelled, icon: faBan, color: 'bg-orange-50 dark:bg-orange-600/20 text-orange-600 dark:text-orange-400' },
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
    </PageLayout>
  );
};
