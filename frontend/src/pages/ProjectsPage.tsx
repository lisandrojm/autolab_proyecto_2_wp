import React, { useEffect, useState, useMemo } from 'react';
import { useThemeStore } from '../stores/themeStore';
import { badgesDeValoracion, ChipValoracionDelProyecto, idValoracionDe, useValoraciones } from '../components/proyectos/ChipValoracion';
import { CampoValoracion, cambiosDeValoracion, valorInicialValoracion } from '../components/proyectos/CampoValoracion';
import { ValoracionesPorRol } from '../components/proyectos/ValoracionesPorRol';
import { BadgeCoordinador } from '../components/proyectos/BadgeCoordinador';
import { RotuloConInfo } from '../components/proyectos/RotuloConInfo';
import { nombreCentroCosto, idOpcional, CLASE_BADGE_CENTRO_COSTO } from '../utils/centroCosto';
import { SelectorCentroCosto } from '../components/proyectos/SelectorCentroCosto';
import { fuzzyMatch } from '../utils/searchHelpers';
import { BloqueEstado } from '../components/ui/BloqueEstado';
import { useNavigate } from 'react-router-dom';
import { projectsAPI, Project } from '../api/projects';
import { clientsAPI, Client } from '../api/clients';
import { companiesAPI, Company } from '../api/companies';
import { shiftsAPI, Shift } from '../api/shifts';
import { areasAPI, Area } from '../api/areas';
import { useAuthStore } from '../stores/authStore';
import { useClientContextStore } from '../stores/clientContextStore';
import { AlcanceBanner } from '../components/context/AlcanceBanner';
import { PageLayout } from '../components/ui/PageLayout';
import { Card } from '../components/ui/Card';
import { Modal } from '../components/ui/Modal';
import { InfoModal } from '../components/ui/InfoModal';
import { ConveniosDelProyecto, precargarConvenios } from '../components/proyectos/ConveniosDelProyecto';
import { SedesDelProyecto } from '../components/proyectos/SedesDelProyecto';
import { ConfiguracionPorArea, sedesDelProyectoConNombre, huecosDelProyecto, parrafosDeHuecos, horariosParaGuardar } from '../components/proyectos/ConfiguracionPorArea';
import type { HorarioPorSede } from '@compartido/horarioTurno';
import { CompanyMultiSelect } from '../components/CompanyMultiSelect';
import { sedesDelForm, nombresDeSedes, sedesParaElForm } from '../utils/sedesProyecto';
import { LoadingSpinner } from '../components/ui/LoadingSpinner';
import { SearchAndFilters } from '../components/ui/SearchAndFilters';
import { sweetAlert } from '../utils/sweetAlert';
import { emitProjectsChanged } from '../utils/navbarEvents';
import { faBriefcase, faBuilding, faTable, faGrip, faPlus, faEdit, faTrash, faInfoCircle, faCalendarDay, faCalendarCheck, faUsers, faFileLines, faBell, faPiggyBank, faCopy } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import { getHelp, hasHelp } from '../data/help/helpContent';
import { usePuedeAbrir } from '../hooks/usePuedeAbrir';
import { fechaDeCalendario } from '../utils/fechas';
import { TablaConEncabezadoFijo } from '../components/ui/TablaConEncabezadoFijo';
import { BadgeCentroCosto } from '../components/ui/BadgeCentroCosto';

export const ProjectsPage: React.FC = () => {
  const navigate = useNavigate();
  const puedeAbrir = usePuedeAbrir();
  const { setSelectedClient, selectedClient } = useClientContextStore();

  const [projects, setProjects] = useState<Project[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [openInfo, setOpenInfo] = useState(false);
  const [showResponsableInfo, setShowResponsableInfo] = useState(false);
  const [showEmpresaInfo, setShowEmpresaInfo] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');

  const HELP_KEY = 'projects';
  const helpEntry = getHelp(HELP_KEY);

  const [viewMode, setViewMode] = useState<'table' | 'cards'>('cards');
  const [isXXL, setIsXXL] = useState(window.innerWidth >= 1200);

  // Create modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  /**
   * DUPLICAR PROYECTO (06/12/2026, pedido del usuario): el original del que sale el «Nuevo Proyecto» precargado.
   * Se copia la configuración (cliente, sedes y horarios, áreas y turnos, empresas, convenios, valoración,
   * coordinador del proyecto), NUNCA el equipo: ni miembros, ni contratos, ni supervisores de turno. Pasa por el
   * alta de siempre, así que el coordinador queda como único miembro inicial, como en cualquier proyecto nuevo.
   */
  const [duplicandoDe, setDuplicandoDe] = useState<Project | null>(null);
  // Aparte de `formData`: no es un campo más del proyecto sino un modo (automática / fijada), y lo
  // que se manda al guardar depende de cómo estaba (ver `cambiosDeValoracion`).
  const [valoracionElegida, setValoracionElegida] = useState('');
  const [creating, setCreating] = useState(false);
  const [selectedClientId, setSelectedClientIdLocal] = useState('');
  const [availableSedes, setAvailableSedes] = useState<any[]>([]);
  const [availableCoordinators, setAvailableCoordinators] = useState<any[]>([]);
  const [availableShifts, setAvailableShifts] = useState<Shift[]>([]);
  const [availableAreas, setAvailableAreas] = useState<Area[]>([]);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    status: 'active' as 'active' | 'completed' | 'on_hold' | 'archived',
    startDate: '',
    endDate: '',
    contratoEmpresas: [] as string[],
    convenioIds: [] as string[],
    /* El margen (%) como texto mientras se edita; decide la valoración. */
    margen: '',
    valoracionesPorRol: [] as Array<{ rolFrameId: number; contratoId?: string | null; valoracionId: string }>,
    releaseEmpresas: [] as string[],
    areasConfig: [] as { areaId: string; shiftIds: string[]; sedeId?: number | null }[],
    metadata: {
      centroCostoId: undefined as number | undefined,
      // La empresa de Tango del centro: el id solo es ambiguo entre empresas (ver `SelectorCentroCosto`).
      centroCostoEmpresaTangoId: undefined as number | undefined,
      sedeId: undefined as number | undefined,
      sedeIds: [] as number[],
      responsableId: undefined as number | undefined,
      // Horario de cada turno en cada sede de este proyecto (override del catálogo; ver `compartido/horarioTurno.ts`).
      horariosPorSede: [] as HorarioPorSede[],
    },
  });

  // El catálogo de convenios se pide ya, para que el formulario lo tenga al abrirse (ver `precargarConvenios`).
  useEffect(() => precargarConvenios(), []);

  useEffect(() => {
    const handleResize = () => {
      const isNowXXL = window.innerWidth >= 1200;
      setIsXXL(isNowXXL);
      if (!isNowXXL) setViewMode('cards');
    };

    const saved = localStorage.getItem('projectsViewMode');
    if (saved === 'table' || saved === 'cards') {
      if (window.innerWidth >= 1200) setViewMode(saved as 'table' | 'cards');
    }

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (isXXL) {
      localStorage.setItem('projectsViewMode', viewMode);
    }
  }, [viewMode, isXXL]);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [projectsData, clientsData, companiesData] = await Promise.all([projectsAPI.listAll({ limit: 500 }), clientsAPI.listAll(), companiesAPI.list()]);
      setProjects(projectsData);
      setCompanies(companiesData);
      setClients(clientsData);
    } catch (error) {
      console.error('Error fetching projects data:', error);
    } finally {
      setLoading(false);
    }
  };

  // Fetch aux data for the create modal
  const fetchAuxData = async () => {
    try {
      const { token, tenantId } = useAuthStore.getState();
      const headers = { Authorization: `Bearer ${token}`, 'X-Tenant-Id': tenantId };

      const [sedesRes, responsablesRes] = await Promise.all([fetch(`${import.meta.env.VITE_API_URL}/info?type=sede`, { headers }), fetch(`${import.meta.env.VITE_API_URL}/users/eligible-responsables`, { headers })]);
      /*
        EL CATÁLOGO DE CENTROS DE COSTO YA NO SE BAJA.

        Eran 2.208 registros, más de un megabyte y nueve segundos de espera, dos veces por pantalla,
        para dos cosas: mostrar el código de cada proyecto y llenar un selector. Lo primero lo resuelve
        el server en el propio listado (`metadataResolutions.centroCosto`); lo segundo lo hace el
        selector buscando contra el server (ver `SelectorCentroCosto`).
      */

      if (sedesRes.ok) setAvailableSedes(await sedesRes.json());
      if (responsablesRes.ok) setAvailableCoordinators(await responsablesRes.json());

      // Also fetch shifts and areas
      const [shifts, areas] = await Promise.all([shiftsAPI.getAll(), areasAPI.listAll()]);
      setAvailableShifts(shifts);
      setAvailableAreas(areas);
    } catch (err) {
      console.error('Error fetching aux data:', err);
    }
  };

  /*
    Las valoraciones del tenant: para pintar el chip y para el filtro.

    Sólo nombre y color — el nivel de cada proyecto lo resolvió el SERVER y viene en
    `project.valoracionId`. Acá no se recalcula nada: una segunda implementación de la regla diría
    algo distinto de lo guardado el día que los rangos cambien.
  */
  const valoraciones = useValoraciones();
  const temaOscuro = useThemeStore((s) => s.theme) === 'dark';
  const [filtroValoracion, setFiltroValoracion] = useState('');
  /*
    LOS FILTROS AVANZADOS DE PROYECTOS (30/11/2026, pedido del usuario): el embudo del buscador, como en el resto
    de las pantallas. Estado, cliente, coordinador, empresa (del contrato o del release), valoración, sede, si
    tiene miembros y el fin del proyecto entre dos fechas. Todo del lado del cliente: la página ya tiene los
    proyectos completos (son decenas, no miles).
  */
  const [filtroEstado, setFiltroEstado] = useState('');
  const [filtroCliente, setFiltroCliente] = useState('');
  const [filtroCoordinador, setFiltroCoordinador] = useState('');
  const [filtroEmpresa, setFiltroEmpresa] = useState('');
  const [filtroSede, setFiltroSede] = useState('');
  const [filtroMiembros, setFiltroMiembros] = useState('');
  const [finDesde, setFinDesde] = useState('');
  const [finHasta, setFinHasta] = useState('');
  const idDelCliente = (p: Project) => (typeof p.clientId === 'object' ? p.clientId._id : p.clientId);
  const porNombre = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' });
  // Las opciones salen de lo cargado: clientes y empresas del ABM, sedes del catálogo, y los coordinadores que tienen proyectos.
  const opcionesCliente = useMemo(() => clients.map((c) => ({ value: c._id, label: c.name || '' })).sort(porNombre), [clients]);
  const opcionesEmpresa = useMemo(() => companies.map((c) => ({ value: c._id, label: c.razonSocial || '' })).sort(porNombre), [companies]);
  const opcionesSede = useMemo(() => availableSedes.map((s: any) => ({ value: String(s.data?.id ?? s.id ?? ''), label: String(s.name || '') })).filter((o) => o.value).sort(porNombre), [availableSedes]);
  const opcionesCoordinador = useMemo(() => {
    const porId = new Map<string, string>();
    for (const p of projects) {
      const id = p.metadata?.responsableId;
      if (id === undefined || id === null || id === '') continue;
      const r: any = p.metadataResolutions?.responsable;
      const nombre = r ? `${r.firstName || ''} ${r.lastName || ''}`.trim() || String(r.name || '') : '';
      porId.set(String(id), nombre || `ID: ${id}`);
    }
    return [...porId].map(([value, label]) => ({ value, label })).sort(porNombre);
  }, [projects]);

  const clientMap = useMemo(() => {
    const map = new Map<string, Client>();
    clients.forEach((c) => map.set(c._id, c));
    return map;
  }, [clients]);

  const filteredProjects = useMemo(() => {
    // Los filtros van ANTES del buscador: son un recorte del conjunto, no una búsqueda.
    const fin = (p: Project) => String(p.endDate || '').slice(0, 10);
    const base = projects.filter((p) => {
      if (filtroValoracion && idValoracionDe(p.valoracionId) !== filtroValoracion) return false;
      if (filtroEstado && p.status !== filtroEstado) return false;
      if (filtroCliente && idDelCliente(p) !== filtroCliente) return false;
      if (filtroCoordinador && String(p.metadata?.responsableId ?? '') !== filtroCoordinador) return false;
      if (filtroEmpresa && !(p.contratoEmpresas || []).includes(filtroEmpresa) && !(p.releaseEmpresas || []).includes(filtroEmpresa)) return false;
      if (filtroSede && !sedesDelForm(p.metadata).map(String).includes(filtroSede)) return false;
      const miembros = Number(p.metadataUserCount ?? 0);
      if (filtroMiembros === 'con' && miembros <= 0) return false;
      if (filtroMiembros === 'sin' && miembros > 0) return false;
      if (finDesde && (!fin(p) || fin(p) < finDesde)) return false;
      if (finHasta && (!fin(p) || fin(p) > finHasta)) return false;
      return true;
    });
    if (!searchTerm) return base;
    const lowerSearch = searchTerm.toLowerCase();
    return base.filter((p) => {

      /*
        El centro de costo también entra en la búsqueda.

        Es un número («99», «701») y es lo que la gente tiene a mano cuando busca un proyecto. Acá el
        filtro es del lado del cliente, así que se resuelve contra el catálogo ya cargado en vez de
        pedirlo al server como en el listado por cliente — el resultado tiene que ser el mismo.
      */
      const centro = nombreCentroCosto(p);
      return (
        fuzzyMatch(p.name, lowerSearch) ||
        fuzzyMatch(p.description || '', lowerSearch) ||
        fuzzyMatch(typeof p.clientId === 'object' ? p.clientId.name : clientMap.get(p.clientId)?.name || '', lowerSearch) ||
        fuzzyMatch(p.metadataResolutions?.responsable?.name || '', lowerSearch) ||
        fuzzyMatch(centro, lowerSearch)
      );
    });
  }, [projects, searchTerm, clientMap, filtroValoracion, filtroEstado, filtroCliente, filtroCoordinador, filtroEmpresa, filtroSede, filtroMiembros, finDesde, finHasta]);

  const handleProjectClick = (project: Project) => {
    const cId = typeof project.clientId === 'object' ? project.clientId._id : project.clientId;
    const client = clientMap.get(cId);

    if (client) {
      setSelectedClient(client);
    }

    navigate(`/projects/${project._id}`);
  };

  const handleOpenCreate = () => {
    setModalMode('create');
    setEditingProject(null);
    setDuplicandoDe(null);
    setSelectedClientIdLocal('');
    setValoracionElegida('');
    setFormData({
      name: '',
      description: '',
      status: 'active',
      startDate: '',
      endDate: '',
      contratoEmpresas: [] as string[],
      convenioIds: [] as string[],
      margen: '',
      valoracionesPorRol: [] as Array<{ rolFrameId: number; contratoId?: string | null; valoracionId: string }>,
      releaseEmpresas: [] as string[],
      areasConfig: [],
      metadata: {
        centroCostoId: undefined,
        centroCostoEmpresaTangoId: undefined,
        sedeId: undefined,
        sedeIds: [],
        responsableId: undefined,
        horariosPorSede: [],
      },
    });
    setShowCreateModal(true);
    // Note: Coordinador will be added inside fetchAuxData once areas/shifts are loaded
    fetchAuxData();
  };

  const handleOpenEdit = (project: Project, duplicar = false) => {
    setModalMode(duplicar ? 'create' : 'edit');
    setEditingProject(duplicar ? null : project);
    setDuplicandoDe(duplicar ? project : null);
    const cId = typeof project.clientId === 'object' ? project.clientId._id : project.clientId;
    setSelectedClientIdLocal(cId || '');
    setValoracionElegida(valorInicialValoracion(project));
    setFormData({
      // El nombre es único por cliente: la copia lleva «(copia)» para poder guardarse de una; se cambia en el formulario.
      name: duplicar ? `${project.name || ''} (copia)` : project.name || '',
      description: project.description || '',
      // La copia nace activa aunque el original ya haya terminado: es para arrancar algo nuevo.
      status: duplicar ? 'active' : project.status || 'active',
      startDate: project.startDate ? project.startDate.split('T')[0] : '',
      endDate: project.endDate ? project.endDate.split('T')[0] : '',
      contratoEmpresas: project.contratoEmpresas || [],
      convenioIds: project.convenioIds || [],
      margen: project.margen == null ? '' : String(project.margen),
      valoracionesPorRol: (project.valoracionesPorRol || []).map((x: any) => ({ rolFrameId: Number(x.rolFrameId), contratoId: x.contratoId ? String(x.contratoId?._id || x.contratoId) : null, valoracionId: String(x.valoracionId?._id || x.valoracionId) })),
      releaseEmpresas: project.releaseEmpresas || [],
      areasConfig: (project.areasConfig || []).map((ac: any) => ({
        areaId: typeof ac.areaId === 'string' ? ac.areaId : ac.areaId._id,
        shiftIds: ac.shiftIds.map((s: any) => (typeof s === 'string' ? s : s._id)),
        sedeId: ac.sedeId ?? null,
      })),
      metadata: {
        centroCostoId: project.metadata?.centroCostoId,
        centroCostoEmpresaTangoId: (project.metadata as any)?.centroCostoEmpresaTangoId,
        sedeId: project.metadata?.sedeId,
        sedeIds: sedesDelForm(project.metadata),
        responsableId: project.metadata?.responsableId,
        horariosPorSede: (project.metadata as any)?.horariosPorSede || [],
      },
    });
    setShowCreateModal(true);
    fetchAuxData();
  };

  const handleDeleteProject = async (projectId: string) => {
    const result = await sweetAlert.confirm('¿Eliminar proyecto?', 'Esta acción no se puede deshacer.');
    if (!result.isConfirmed) return;

    try {
      setLoading(true);
      await projectsAPI.deleteProject(projectId);
      sweetAlert.success('Proyecto eliminado', 'El proyecto fue eliminado correctamente');
      fetchData();
    } catch (error: any) {
      console.error('Error deleting project:', error);
      sweetAlert.error('Error', error?.response?.data?.error || 'No se pudo eliminar el proyecto');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClientId) {
      sweetAlert.error('Error', 'Seleccioná un cliente para el proyecto');
      return;
    }
    if (!formData.metadata?.responsableId) {
      sweetAlert.error('Datos incompletos', 'El coordinador del proyecto es obligatorio');
      return;
    }
    if (sedesDelForm(formData.metadata).length === 0) {
      sweetAlert.error('Datos incompletos', 'Elegí al menos una sede');
      return;
    }
    try {
      setCreating(true);

      // Validation for Area and Shift configuration
      if (!formData.areasConfig || formData.areasConfig.length === 0) {
        sweetAlert.error('Configuración requerida', 'Debes agregar al menos un área al proyecto.');
        setCreating(false);
        return;
      }

      const hasInvalidArea = formData.areasConfig.some((ac) => !ac.shiftIds || ac.shiftIds.length === 0);
      if (hasInvalidArea) {
        sweetAlert.error('Configuración requerida', 'Cada área configurada debe tener al menos un turno asignado.');
        setCreating(false);
        return;
      }

      // Huecos de cobertura: se avisan, no se bloquea.
      const huecos = huecosDelProyecto(formData.areasConfig, availableAreas, availableShifts, sedesDelProyectoConNombre(availableSedes, sedesDelForm(formData.metadata)), formData.metadata.horariosPorSede);
      if (huecos.length > 0) {
        const r = await sweetAlert.confirmParrafos('Hay horario de sede sin turno', parrafosDeHuecos(huecos), 'Guardar igual');
        if (!r.isConfirmed) {
          setCreating(false);
          return;
        }
      }
      const metadataParaGuardar = { ...formData.metadata, horariosPorSede: horariosParaGuardar(formData.metadata.horariosPorSede, sedesDelForm(formData.metadata)) };

      if (modalMode === 'edit' && editingProject) {
        await projectsAPI.updateProject(editingProject._id, {
          ...formData,
          // El cliente también se puede cambiar al editar (06/12/2026, pedido del usuario).
          clientId: selectedClientId,
          metadata: metadataParaGuardar,
          margen: formData.margen.trim() === '' ? null : Number(formData.margen),
          ...cambiosDeValoracion(valoracionElegida, editingProject),
        } as any);
        sweetAlert.success('Proyecto actualizado', 'El proyecto se ha actualizado correctamente');
      } else {
        await projectsAPI.createProject(selectedClientId, {
          ...formData,
          metadata: metadataParaGuardar,
          margen: formData.margen.trim() === '' ? null : Number(formData.margen),
          ...cambiosDeValoracion(valoracionElegida),
        } as any);
        if (duplicandoDe) {
          sweetAlert.warningAlert(
            'Proyecto duplicado, sin equipo',
            `«${formData.name}» tiene la misma configuración que «${duplicandoDe.name}» (áreas, turnos, sedes, horarios y empresas), pero el equipo NO se copió. Entrá a Equipo para sumar a las personas y asignar los supervisores de cada turno.`,
            'Entendido',
          );
        } else sweetAlert.success('Proyecto creado', 'El proyecto se ha creado correctamente');
      }

      setShowCreateModal(false);
      emitProjectsChanged(modalMode === 'edit' ? 'update' : 'create', editingProject?._id || '', selectedClientId);
      fetchData();
    } catch (error: any) {
      console.error('Error saving project:', error);
      sweetAlert.error('Error', error?.response?.data?.error || (modalMode === 'edit' ? 'No se pudo actualizar el proyecto' : 'No se pudo crear el proyecto'));
    } finally {
      setCreating(false);
    }
  };

  return (
    <PageLayout
      title="Proyectos"
      subtitle="Todos los proyectos del sistema"
      itemCount={filteredProjects.length}
      faIcon={{ icon: faBriefcase }}
      headerActions={
        <button onClick={handleOpenCreate} className="inline-flex items-center gap-2 px-2 py-2 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700" title="Nuevo proyecto" aria-label="Nuevo proyecto">
          <FontAwesomeIcon icon={faPlus} />
        </button>
      }
      infoModal={{
        isOpen: openInfo,
        onOpen: () => setOpenInfo(true),
        onClose: () => setOpenInfo(false),
        title: helpEntry?.title || 'Ayuda',
        size: helpEntry?.size as any,
        content: helpEntry?.content,
      }}
      shouldShowInfo={hasHelp(HELP_KEY)}
      // Esta pantalla NO respeta el contexto Cliente: lista los proyectos de todos. Con un cliente
      // activo eso es indistinguible de una lista filtrada, así que se dice y se ofrece el atajo a la
      // versión acotada.
      preSearchContent={<AlcanceBanner eje="cliente" modo="global" irAlFiltrado={selectedClient ? `/clients/${selectedClient._id}/projects` : undefined} />}
      searchAndFilters={
        <div className="flex flex-col md:flex-row gap-4 items-center justify-between w-full">
          <div className="flex-1 w-full">
            <SearchAndFilters
              searchTerm={searchTerm}
              onSearchChange={setSearchTerm}
              searchPlaceholder="Buscar por nombre, cliente o centro de costo..."
              dateFilter={{ label: 'Fin del proyecto entre', startDate: finDesde, endDate: finHasta, onStartDateChange: setFinDesde, onEndDateChange: setFinHasta }}
              selectFilters={[
                {
                  label: 'Estado',
                  value: filtroEstado,
                  onChange: setFiltroEstado,
                  options: [
                    { label: 'Todos los estados', value: '' },
                    { label: 'Activo', value: 'active' },
                    { label: 'En espera', value: 'on_hold' },
                    { label: 'Completado', value: 'completed' },
                    { label: 'Archivado', value: 'archived' },
                  ],
                },
                { label: 'Cliente', value: filtroCliente, onChange: setFiltroCliente, options: [{ label: 'Todos los clientes', value: '' }, ...opcionesCliente] },
                { label: 'Coordinador', value: filtroCoordinador, onChange: setFiltroCoordinador, options: [{ label: 'Todos los coordinadores', value: '' }, ...opcionesCoordinador] },
                { label: 'Empresa (del contrato o del release)', value: filtroEmpresa, onChange: setFiltroEmpresa, options: [{ label: 'Todas las empresas', value: '' }, ...opcionesEmpresa] },
                // Sólo si hay valoraciones cargadas: un filtro de una sola opción no es una elección.
                ...(valoraciones.length > 0 ? [{ label: 'Valoración', value: filtroValoracion, onChange: setFiltroValoracion, options: [{ label: 'Todas las valoraciones', value: '' }, ...valoraciones.map((v) => ({ label: String(v.name), value: v._id }))] }] : []),
                ...(opcionesSede.length > 0 ? [{ label: 'Sede', value: filtroSede, onChange: setFiltroSede, options: [{ label: 'Todas las sedes', value: '' }, ...opcionesSede] }] : []),
                {
                  label: 'Miembros',
                  value: filtroMiembros,
                  onChange: setFiltroMiembros,
                  options: [
                    { label: 'Con o sin miembros', value: '' },
                    { label: 'Con miembros', value: 'con' },
                    { label: 'Sin miembros', value: 'sin' },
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
      }
    >
      {loading ? (
        <LoadingSpinner message="Cargando proyectos..." />
      ) : filteredProjects.length === 0 ? (
        <div className="text-center py-12">
          <FontAwesomeIcon icon={faBriefcase} className="h-12 w-12 text-gray-400 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-2">No se encontraron proyectos</h3>
        </div>
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-6">
          {filteredProjects.map((project) => {
            const logoUrl = typeof project.clientId === 'object' ? (project.clientId as any).logo : undefined;
            // Empresas del proyecto (contrato / release): resolvemos los ObjectIds a razón social.
            const contratoEmpresaNames = (project.contratoEmpresas || []).map((id) => companies.find((c) => String(c._id) === String(id))?.razonSocial).filter((n): n is string => Boolean(n));
            const releaseEmpresaNames = (project.releaseEmpresas || []).map((id) => companies.find((c) => String(c._id) === String(id))?.razonSocial).filter((n): n is string => Boolean(n));
            // El código del centro de costo, con el mismo helper que la tabla y la ficha.
            const centroCostoTarjeta = nombreCentroCosto(project);
            return (
              <Card
                key={project._id}
                onClick={() => handleProjectClick(project)}
                className="hover:scale-105 hover:shadow-lg transition-all duration-200 cursor-pointer"
                header={{
                  title: project.name,
                  // Su centro de costo al lado del nombre, que es como se lo nombra muchas veces («el 426»).
                  titlePrefix: <BadgeCentroCosto codigo={centroCostoTarjeta} className="mr-1" />,
                  subtitle: project.description,
                  icon: faBriefcase,
                  avatar: logoUrl
                    ? {
                        src: logoUrl,
                        fallback: '?',
                        alt: typeof project.clientId === 'object' ? project.clientId.name : undefined,
                      }
                    : undefined,
                  iconClassName: 'text-primary-600 dark:text-primary-400',
                  badges: [
                    {
                      text: project.status === 'active' ? 'Activo' : project.status === 'on_hold' ? 'En Espera' : project.status === 'completed' ? 'Completado' : 'Archivado',
                      variant: project.status === 'active' ? 'green' : project.status === 'on_hold' ? 'warning' : project.status === 'completed' ? 'info' : 'default',
                    },
                    {
                      text: (typeof project.clientId === 'object' ? project.clientId.name : clientMap.get(project.clientId as string)?.name) || 'Cliente Desconocido',
                      variant: 'cyan',
                    },
                    // La valoración, si tiene: es lo que decide qué categorías se le ofrecen al contratar.
                    ...badgesDeValoracion(project, valoraciones, temaOscuro),
                  ],
                  badgesPosition: 'top',
                }}
                footer={{
                  leftContent: <div className="text-xs text-gray-500 dark:text-gray-500">Creado: {new Date(project.createdAt).toLocaleDateString()}</div>,
                  actions: [
                    {
                      icon: faFileLines,
                      onClick: (e: any) => {
                        e.stopPropagation();
                        // TODO: destino de Reportes (a definir)
                      },
                      title: 'Reportes',
                      tooltip: 'Reportes',
                      variant: 'default',
                    },
                    ...(puedeAbrir('/requests')
                      ? [
                          {
                            icon: faBell,
                            onClick: (e: any) => {
                              e.stopPropagation();
                              navigate(`/requests?reportsProject=${project._id}`);
                            },
                            title: 'Novedades',
                            tooltip: 'Novedades',
                            variant: 'default' as const,
                          },
                        ]
                      : []),
                    {
                      icon: faUsers,
                      onClick: (e: any) => {
                        e.stopPropagation();
                        navigate(`/projects/${project._id}/team`);
                      },
                      title: 'Equipo',
                      tooltip: 'Equipo',
                      variant: 'default',
                    },
                    {
                      icon: faEdit,
                      onClick: (e: any) => {
                        e.stopPropagation();
                        handleOpenEdit(project);
                      },
                      title: 'Editar proyecto',
                      variant: 'default',
                    },
                    {
                      icon: faCopy,
                      onClick: (e: any) => {
                        e.stopPropagation();
                        handleOpenEdit(project, true);
                      },
                      title: 'Duplicar proyecto (sin equipo)',
                      tooltip: 'Duplicar',
                      variant: 'default',
                    },
                    {
                      icon: faTrash,
                      onClick: (e: any) => {
                        e.stopPropagation();
                        handleDeleteProject(project._id);
                      },
                      title: 'Eliminar proyecto',
                      variant: 'default',
                    },
                  ],
                }}
              >
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-4 pb-4 border-b border-gray-100 dark:border-gray-800">
                  <div className="flex items-center gap-1.5 text-sm text-gray-600 dark:text-gray-400" title="Fecha desde">
                    <FontAwesomeIcon icon={faCalendarDay} className="h-3.5 w-3.5 text-gray-400" />
                    <span>{project.startDate ? fechaDeCalendario(project.startDate)?.toLocaleDateString() : '—'}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-sm text-gray-600 dark:text-gray-400" title="Fecha hasta">
                    <FontAwesomeIcon icon={faCalendarCheck} className="h-3.5 w-3.5 text-gray-400" />
                    <span>{project.endDate ? fechaDeCalendario(project.endDate)?.toLocaleDateString() : '—'}</span>
                  </div>
                </div>
                {/*
                  SEDE Y CENTRO DE COSTO, JUNTOS Y EN LA MISMA FILA.

                  El centro de costo estaba sólo en la vista de tabla, así que en tarjetas —que es como
                  se abre la pantalla— había que entrar al proyecto para saber a qué centro se imputa.
                  Va con el mismo badge violeta que la tabla, la ficha y la lista por cliente: es el
                  mismo dato en las cuatro pantallas y se reconoce por el color.
                */}
                {(project.metadataResolutions?.sede || centroCostoTarjeta) && (
                  <div className="flex flex-wrap gap-x-6 gap-y-3">
                    {project.metadataResolutions?.sede && (
                      <div className="flex flex-col">
                        <label className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1 flex gap-1 items-center">
                          <FontAwesomeIcon icon={faBuilding} className="h-3 w-3 text-gray-400" />
                          Sede
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                      {nombresDeSedes(project).map((nombre) => (
                        <span key={nombre} className="inline-flex items-center px-2 py-1 rounded-md text-xs font-medium bg-amber-100 dark:bg-amber-900 text-amber-800 dark:text-amber-300 w-fit">
                          {nombre}
                        </span>
                      ))}
                    </div>
                      </div>
                    )}
                    {centroCostoTarjeta && (
                      <div className="flex flex-col">
                        <label className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1 flex gap-1 items-center">
                          <FontAwesomeIcon icon={faPiggyBank} className="h-3 w-3 text-gray-400" />
                          Centro de costo
                        </label>
                        {/* El código, en mono: es un número y se compara de un vistazo entre tarjetas. */}
                        <span className={`${CLASE_BADGE_CENTRO_COSTO} px-2 py-1 text-xs`} title={project.metadataResolutions?.centroCosto?.descAuxiliar || undefined}>
                          {centroCostoTarjeta}
                        </span>
                      </div>
                    )}
                  </div>
                )}
                {/* Coordinador del proyecto, como badge (antes «Responsable» en texto, al pie). */}
                <BadgeCoordinador project={project} className="mt-4" />
                <div className="flex flex-col mt-4 pt-4 border-t border-gray-100 dark:border-gray-800">
                  <label className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1 flex gap-1 items-center">
                    <FontAwesomeIcon icon={faUsers} className="h-3 w-3 text-gray-400" />
                    Miembros
                  </label>
                  <span className="text-sm font-semibold text-gray-900 dark:text-white">{project.metadataUserCount ?? 0}</span>
                </div>
                {/* Empresas del Contrato / Release (misma UI que Información del Proyecto) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4 pt-4 border-t border-gray-100 dark:border-gray-800">
                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest flex items-center gap-1.5">
                      <FontAwesomeIcon icon={faBuilding} className="text-indigo-500/50" />
                      Empresa del Contrato
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {contratoEmpresaNames.length > 0 ? (
                        contratoEmpresaNames.map((n, i) => (
                          <span key={i} className="inline-flex items-center px-2 py-1 rounded-lg text-[10px] font-bold bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-800/50 w-fit">
                            {n}
                          </span>
                        ))
                      ) : (
                        <span className="text-[10px] text-gray-400 italic">Sin empresa</span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest flex items-center gap-1.5">
                      <FontAwesomeIcon icon={faBuilding} className="text-teal-500/50" />
                      Empresa del Release
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {releaseEmpresaNames.length > 0 ? (
                        releaseEmpresaNames.map((n, i) => (
                          <span key={i} className="inline-flex items-center px-2 py-1 rounded-lg text-[10px] font-bold bg-teal-50 dark:bg-teal-900/20 text-teal-700 dark:text-teal-400 border border-teal-100 dark:border-teal-800/50 w-fit">
                            {n}
                          </span>
                        ))
                      ) : (
                        <span className="text-[10px] text-gray-400 italic">Sin empresa</span>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <div className="mt-6 overflow-clip border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-800 shadow-sm">
          <TablaConEncabezadoFijo tabla="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-700">
                {/* PRIMERA COLUMNA (pedido del 15/10/2026): el centro de costo es como se nombra y se busca un
                    proyecto. Mismo badge violeta que la ficha y la lista por cliente. */}
                <th className="px-6 py-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider whitespace-nowrap">Centro de Costo</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Proyecto</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Cliente</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Estado</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Valoración</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Sede/s</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Coordinador</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Creado</th>
                <th className="col-acciones px-6 py-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider text-left">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700/50">
              {filteredProjects.map((project) => {
                const clientName = (typeof project.clientId === 'object' ? project.clientId.name : clientMap.get(project.clientId as string)?.name) || 'Cliente Desconocido';
                const sedeName = nombresDeSedes(project).join(', ') || '-';
                /* `ID: n` y no un guion cuando el id no resuelve: distingue «no tiene centro de
                   costo» de «apunta a uno que no está en el catálogo», que son cosas distintas. */
                const centroCosto = nombreCentroCosto(project);

                const statusColors: any = {
                  active: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
                  on_hold: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
                  completed: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
                  archived: 'bg-gray-100 text-gray-700 dark:bg-gray-900/30 dark:text-gray-400',
                };
                const statusLabel: any = {
                  active: 'Activo',
                  on_hold: 'En Espera',
                  completed: 'Completado',
                  archived: 'Archivado',
                };

                return (
                  <tr key={project._id} className="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors group cursor-pointer" onClick={() => handleProjectClick(project)}>
                    <td className="px-6 py-4">
                      {centroCosto ? (
                        <span className="inline-flex items-center px-2 py-1 rounded-md text-xs font-medium bg-purple-50 dark:bg-purple-900/20 text-purple-700 dark:text-purple-400 border border-purple-100 dark:border-purple-800/50 whitespace-nowrap">{centroCosto}</span>
                      ) : (
                        <span className="text-sm text-gray-400">—</span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex items-center justify-center shrink-0">
                          <FontAwesomeIcon icon={faBriefcase} className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                        </div>
                        <div className="flex flex-col">
                          <span className="text-sm font-semibold text-gray-900 dark:text-gray-100">{project.name}</span>
                          <span className="text-xs text-gray-500 truncate max-w-[200px]">{project.description || 'Sin descripción'}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center px-2 py-1 rounded-md text-xs font-medium bg-cyan-50 dark:bg-cyan-900/30 text-cyan-700 dark:text-cyan-300">{clientName}</span>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center px-2 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider ${statusColors[project.status] || statusColors.archived}`}>{statusLabel[project.status] || project.status}</span>
                    </td>
                    <td className="px-6 py-4">
                      {idValoracionDe(project.valoracionId) ? (
                        <ChipValoracionDelProyecto project={project} valoraciones={valoraciones} className="py-1 rounded-md" />
                      ) : (
                        <span className="text-xs text-gray-400 dark:text-gray-600">—</span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-sm text-gray-600 dark:text-gray-400">{sedeName}</span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-col">
                        <span className="text-sm font-medium text-gray-900 dark:text-gray-100">{project.metadataResolutions?.responsable ? `${project.metadataResolutions.responsable.firstName} ${project.metadataResolutions.responsable.lastName || ''}` : project.metadata?.responsableId ? `ID: ${project.metadata.responsableId}` : '-'}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-500">{new Date(project.createdAt).toLocaleDateString()}</td>
                    <td className="px-6 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenEdit(project);
                          }}
                          className="p-1.5 text-gray-400 hover:text-gray-300 rounded transition-colors"
                          title="Editar"
                        >
                          <FontAwesomeIcon icon={faEdit} />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenEdit(project, true);
                          }}
                          className="p-1.5 text-gray-400 hover:text-gray-300 rounded transition-colors"
                          title="Duplicar proyecto (sin equipo)"
                        >
                          <FontAwesomeIcon icon={faCopy} />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteProject(project._id);
                          }}
                          className="p-1.5 text-gray-400 hover:text-gray-300 rounded transition-colors"
                          title="Eliminar"
                        >
                          <FontAwesomeIcon icon={faTrash} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TablaConEncabezadoFijo>
        </div>
      )}

      {/* Create Project Modal */}
      <Modal isOpen={showCreateModal} onClose={() => setShowCreateModal(false)} title={modalMode === 'edit' ? 'Editar Proyecto' : duplicandoDe ? 'Duplicar Proyecto' : 'Nuevo Proyecto'} subtitle={modalMode === 'edit' ? 'Actualiza los datos del proyecto' : duplicandoDe ? `Copia de «${duplicandoDe.name}»: misma configuración, sin equipo (se gestiona después). Revisá el nombre y las fechas.` : 'Seleccioná el cliente y completá los datos'}
        size="lg"
        /*
          GUARDAR Y CANCELAR EN EL PIE FIJO DEL MODAL (06/12/2026, pedido del usuario: «así no tengo que bajar para guardar
          cuando edito»). Quedan fuera del área que se desplaza; el botón envía el formulario por su id (`form`), así
          Enter y las validaciones del navegador siguen igual.
        */
        footer={
          <>
            <button type="submit" form="form-proyecto" disabled={creating} className="px-6 py-2.5 bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white rounded-lg font-medium transition-colors">
              {creating ? (modalMode === 'edit' ? 'Guardando...' : 'Creando...') : modalMode === 'edit' ? 'Guardar' : 'Crear'}
            </button>
            <button type="button" onClick={() => setShowCreateModal(false)} className="px-6 py-2.5 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 rounded-lg font-medium hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors">
              Cancelar
            </button>
          </>
        }
      >
        <form id="form-proyecto" onSubmit={handleCreateProject}>
          <div className="space-y-6">
            {/* Client selector - first field */}
            <div>
              <label className="block text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest mb-2">Cliente *</label>
              <select className="input-field py-2.5 disabled:opacity-60 disabled:cursor-not-allowed" required value={selectedClientId} onChange={(e) => setSelectedClientIdLocal(e.target.value)}>
                <option value="">Seleccionar cliente...</option>
                {clients.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="border-t border-gray-200 dark:border-gray-700 pt-4">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Nombre del Proyecto *</label>
              <input type="text" required value={formData.name} onChange={(e) => setFormData((p) => ({ ...p, name: e.target.value }))} className="input-field" placeholder="Ej: Campaña Verano 2024" />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Descripción</label>
              <textarea value={formData.description} onChange={(e) => setFormData((p) => ({ ...p, description: e.target.value }))} rows={3} className="input-field resize-none" placeholder="Descripción del proyecto..." />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-gray-100 dark:border-gray-800/50">
              <div>
                <CompanyMultiSelect
                  label={
                    <span className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest flex items-center gap-2">
                      Empresa del Contrato
                      <button type="button" onClick={() => setShowEmpresaInfo(true)} className="text-blue-500 hover:text-blue-600 transition-colors">
                    <FontAwesomeIcon icon={faInfoCircle} />
                  </button>
                    </span>
                  }
                  titulo="Empresa del Contrato"
                  companies={companies} value={formData.contratoEmpresas} onChange={(ids) => setFormData((p) => ({ ...p, contratoEmpresas: ids, metadata: { ...p.metadata, ...sedesParaElForm(sedesDelForm(p.metadata), ids, companies, availableSedes) } }))}
                />
              </div>


              <div>
                <CompanyMultiSelect
                  label={
                    <span className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest flex items-center gap-2">
                      Empresa del Release
                      <button type="button" onClick={() => setShowEmpresaInfo(true)} className="text-blue-500 hover:text-blue-600 transition-colors">
                    <FontAwesomeIcon icon={faInfoCircle} />
                  </button>
                    </span>
                  }
                  titulo="Empresa del Release"
                  companies={companies} value={formData.releaseEmpresas} onChange={(ids) => setFormData((p) => ({ ...p, releaseEmpresas: ids }))}
                />
              </div>

              {/*
                LOS CONVENIOS DEL PROYECTO, a lo ancho y después de las dos empresas: se eligen igual que ellas
                (badges con ✕ y ventana con buscador) y salen de los que registró la Empresa del Contrato.
              */}
              <div className="md:col-span-2">
                <ConveniosDelProyecto companies={companies as any} empresasContrato={formData.contratoEmpresas} value={formData.convenioIds} onChange={(ids) => setFormData((p) => ({ ...p, convenioIds: ids }))} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 pt-4 border-t border-gray-100 dark:border-gray-800/50">
              <div>
                {/* Varias sedes, como los roles empresa: la primera es la principal (precarga el alta de contratos). */}
                <SedesDelProyecto sedes={availableSedes} companies={companies} empresasContrato={formData.contratoEmpresas || []} metadata={formData.metadata} onChange={(sedes) => setFormData((p) => ({ ...p, metadata: { ...p.metadata, ...sedes } }))} />
              </div>

              <div>
<div className="mb-2">
                  <RotuloConInfo texto="Centro de costo *" titulo="Centro de costo">
                    <p>
                      Es el <strong>centro de costo de Tango</strong>, el sistema de gestión contable: el código y la descripción con los que se imputan en Tango los costos de este proyecto.
                    </p>
                    <p>La lista sale de Tango, con su empresa al lado. Se busca por código o por nombre.</p>
                  </RotuloConInfo>
                </div>
                {/* Código + descripción, y con buscador: son 806 y el número solo no dice qué es. */}
                <SelectorCentroCosto required valor={formData.metadata?.centroCostoId} empresaTangoId={formData.metadata?.centroCostoEmpresaTangoId} onCambio={(id, empresa) => setFormData((p) => ({ ...p, metadata: { ...p.metadata, centroCostoId: id, centroCostoEmpresaTangoId: empresa } }))} />
              </div>
            </div>

            <div className="pt-2">
              <label className="block text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest mb-2 flex items-center gap-2">
                Coordinador del Proyecto
                <button type="button" onClick={() => setShowResponsableInfo(true)} className="text-blue-500 hover:text-blue-600 transition-colors">
                  <FontAwesomeIcon icon={faInfoCircle} />
                </button>
              </label>
              <select className="input-field py-2.5" required value={formData.metadata?.responsableId || ''} onChange={(e) => setFormData((p) => ({ ...p, metadata: { ...p.metadata, responsableId: idOpcional(e.target.value) } }))}>
                <option value="">Seleccionar del sistema...</option>
                {availableCoordinators.map((c) => (
                  <option key={c._id} value={c.metadata?.id}>
                    {c.firstName} {c.lastName}
                  </option>
                ))}
              </select>
            </div>

            <CampoValoracion className="pt-2" valoraciones={valoraciones} valor={valoracionElegida} onChange={setValoracionElegida} proyecto={modalMode === 'edit' ? editingProject : null} margen={formData.margen} onMargen={(v) => setFormData((p) => ({ ...p, margen: v }))} />

            <ValoracionesPorRol className="pt-2" valoraciones={valoraciones} value={formData.valoracionesPorRol || []} onChange={(v) => setFormData((p) => ({ ...p, valoracionesPorRol: v }))} />


            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Fecha Inicio</label>
                <input type="date" className="input-field" value={formData.startDate} onChange={(e) => setFormData((p) => ({ ...p, startDate: e.target.value }))} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Fecha Fin</label>
                <input type="date" className="input-field" value={formData.endDate} onChange={(e) => setFormData((p) => ({ ...p, endDate: e.target.value }))} />
              </div>

              {/* Áreas y Turnos (y la sede de cada área, si el proyecto trabaja en varias): ver `ConfiguracionPorArea`. */}
              <div className="col-span-2"><ConfiguracionPorArea areasConfig={formData.areasConfig} onChange={(next) => setFormData((p) => ({ ...p, areasConfig: next }))} areas={availableAreas} shifts={availableShifts} sedes={sedesDelProyectoConNombre(availableSedes, sedesDelForm(formData.metadata))} horariosPorSede={formData.metadata.horariosPorSede} onHorariosChange={(h) => setFormData((p) => ({ ...p, metadata: { ...p.metadata, horariosPorSede: h } }))} /></div>



              {/* Estado, al final. El bloque es compartido: ver `components/ui/BloqueEstado`. */}
              <BloqueEstado
                activo={formData.status === 'active'}
                onChange={(activo) => setFormData((p) => ({ ...p, status: activo ? 'active' : 'on_hold' }))}
                etiquetaInactivo="En Espera"
                className="col-span-2"
              />
            </div>
          </div>

        </form>
      </Modal>
      {/* Modal Informativo Responsable */}
      <InfoModal isOpen={showResponsableInfo} onClose={() => setShowResponsableInfo(false)} title="Coordinador del Proyecto" subtitle="Información sobre la selección de coordinadores" size="sm" zIndex={100} actions={[{ label: 'Entendido', onClick: () => setShowResponsableInfo(false), variant: 'primary' }]}>
        <div className="space-y-4">
          <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">Para que un usuario aparezca en esta lista, debe cumplir con los siguientes requisitos de sistema:</p>
          <ul className="space-y-3">
            <li className="flex items-start gap-3">
              <div className="mt-1.5 w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
              <span className="text-sm text-gray-700 dark:text-gray-300">
                <strong>Estado Activo:</strong> El usuario debe estar marcado como activo en el módulo de Usuarios.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <div className="mt-1.5 w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
              <span className="text-sm text-gray-700 dark:text-gray-300">
                <strong>Capacidad «Coordinador del Proyecto»:</strong> alguno de sus roles tiene que tenerla tildada (Usuarios → Roles, sección Proyectos; la trae el rol «Coordinador»). Al crear el proyecto, el coordinador elegido queda como su primer y único miembro.
              </span>
            </li>
          </ul>
        </div>
      </InfoModal>

      <InfoModal isOpen={showEmpresaInfo} onClose={() => setShowEmpresaInfo(false)} title="Empresa del Contrato y del Release" subtitle="Cómo se vinculan con los contratos y releases" size="sm" zIndex={100} actions={[{ label: 'Entendido', onClick: () => setShowEmpresaInfo(false), variant: 'primary' }]}>
        <div className="space-y-4">
          <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
            Cada Contrato (Configuración → Contratos) y cada Release (Configuración → Releases) está <strong>tagueado con una empresa</strong>.
          </p>
          <ul className="space-y-3">
            <li className="flex items-start gap-3">
              <div className="mt-1.5 w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
              <span className="text-sm text-gray-700 dark:text-gray-300">
                Al elegir acá la <strong>Empresa del Contrato</strong> y la <strong>Empresa del Release</strong>, el proyecto queda vinculado a esas empresas.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <div className="mt-1.5 w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
              <span className="text-sm text-gray-700 dark:text-gray-300">
                En el equipo del proyecto, al cargar los contratos y releases de una persona <strong>solo se mostrarán los que pertenezcan a la empresa seteada</strong>. Los que no tienen empresa no aparecen.
              </span>
            </li>
          </ul>
        </div>
      </InfoModal>
    </PageLayout>
  );
};
