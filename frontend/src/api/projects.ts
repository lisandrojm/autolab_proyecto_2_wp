import axios from "./axiosConfig";
import { useAuthStore } from "../stores/authStore";
import { emitProjectsChanged } from "../utils/navbarEvents";
import { invalidateRefCache } from "../utils/refCache";
import { CentroCosto } from "./centrosCosto";

/* ------------------------------ Tipos base ------------------------------ */
type ObjectIdString = string & { readonly __objectIdBrand: unique symbol };

export interface TenantRef {
  _id: ObjectIdString;
  slug?: string;
  name?: string;
}

/* ------------------------------ Tipos de dominio ------------------------------ */
export interface Client {
  _id: string;
  name: string;
}

// Removed WorkSchedule types

/** Un contrato cuya valoración quedó distinta de la del proyecto. */
export interface ContratoDesalineado {
  /** Identifica la fila: el vínculo siempre existe, el `userId` no (hay huérfanos de FRAME). */
  userProjectId: string;
  userId: string | null;
  persona: string;
  contratoIndex: number;
  categoria: string;
  funcion: string;
  desde: string;
  hasta: string;
  valoracionContrato: string;
  valoracionProyecto: string;
  /** Se salteó a propósito, con motivo: es una decisión ya tomada, no un problema a resolver. */
  conOverride: boolean;
  motivoOverride: string | null;
}

export interface ContratosDesalineados {
  proyecto: string;
  valoracionProyecto: string | null;
  /** El proyecto no está valorado: la pregunta no aplica (distinto de «no hay ninguno»). */
  sinValorar: boolean;
  total?: number;
  conOverride?: number;
  contratos: ContratoDesalineado[];
}

export interface Project {
  _id: string;

  /** ← ahora viaja como OBJETO, no como tenantId string */
  tenant?: TenantRef;

  /** puede venir como string o como objeto ligero del cliente */
  clientId: string | { _id: string; name?: string };

  /** ObjectIds de las empresas (colección companies) para el contrato / release */
  contratoEmpresas?: string[];
  /**
   * Los convenios bajo los que contrata este proyecto. Cuelgan de `contratoEmpresas`.
   *
   * Vacío = «todavía no se acotó», no «ninguno»: el alta ofrece entonces todos los de la empresa.
   */
  convenioIds?: string[];
  releaseEmpresas?: string[];

  name: string;
  description?: string;
  status: "active" | "completed" | "on_hold" | "archived";
  startDate?: string;
  endDate?: string;
  createdBy: string;
  createdAt: string;
  objectives?: string[];
  targetAudience?: string;
  /**
   * El presupuesto, el margen y la valoración comercial que sale del margen.
   *
   * `valoracionId` la calcula el SERVER (`resolverValoracion`) a partir del MARGEN, no esta pantalla:
   * la regla vive en un solo lugar y acá sólo se muestra lo resuelto. Por eso no hay vista previa
   * mientras se tipea — el nivel se ve al guardar—. Ver `server/src/utils/valoracionAutomatica.ts`.
   */
  presupuesto?: number | null;
  presupuestoMoneda?: string;
  /** El margen, en PORCENTAJE. Es lo que decide la valoración; el presupuesto es contexto. */
  margen?: number | null;
  valoracionId?: string | { _id: string; name?: string; color?: string } | null;
  /** La valoración la fijó una persona: el recálculo automático no la pisa. */
  valoracionManual?: boolean;
  /** Excepciones por rol empresa + tipo de contrato («a este rol, con este contrato, siempre Oro»). Leer con `valoracionParaRol`. */
  valoracionesPorRol?: Array<{ rolFrameId: number; contratoId?: string | null; valoracionId: string }>;
  assignedUsers?: string[] | any[];
  updatedAt: string;
  vacationConfig?: {
    useGlobalConfig: boolean;
    permiteFraccionadas: boolean;
    minDiasFraccion?: number;
    diasCorridos?: boolean;
    /** Ventana anual de goce propia ("MM-DD"); sólo rige con `useGlobalConfig: false`. */
    ventanaGoceEnabled?: boolean;
    ventanaGoceInicio?: string;
    ventanaGoceFin?: string;
  };
  activityLogConfig?: {
    useGlobalConfig: boolean;
    enableFastEntry?: boolean;
    allowsAdditionalStaff?: boolean;
    allowedPastDays?: number;
    /** Ventana para EDITAR una novedad ya cargada. La resuelve el server: si el proyecto hereda, llega la global. */
    allowedEditPastDays?: number;
    schedule?: {
      type: "daily" | "workdays" | "custom";
      days: number[];
    };
  };
  teamConfig?: {
    userId: string;
    canRegister: boolean;
    useProjectSchedule?: boolean;
    startTime?: string;
    endTime?: string;
    areaId?: string | any;
    shiftId?: string | any;
    /** El área y turno de esta persona DENTRO del proyecto. Es de donde lee la jerarquía quién trabaja en qué. */
    areaShiftAssignments?: {
      areaId: string | any;
      shiftIds: (string | any)[];
      /** La sede de la fila del proyecto (ver `compartido/areaTurno.ts`). */
      sedeId?: number | null;
    }[];
  }[];
  turnos?: (string | any)[];
  /** Las áreas con sus turnos; `sedeId` opcional: la misma área puede estar una vez por sede (ver `compartido/areaTurno.ts`). */
  areasConfig?: {
    areaId: string | any;
    shiftIds: string[] | any[];
    sedeId?: number | null;
  }[];
  coordinatorAssignments?: {
    areaId: string | any;
    shiftId: string | any;
    userId: string | any;
    sedeId?: number | null;
  }[];
  metadata?: any;
  metadataResolutions?: {
    responsable?: any;
    cliente?: any;
    /** La sede principal (la primera). */
    sede?: any;
    /** Todas las sedes del proyecto, en orden. */
    sedes?: any[];
    /*
      El centro de costo resuelto por el server: el documento de `centros-costo`, con el CÓDIGO de
      FRAME (`codAuxiliar`), que es lo que se muestra. `name` y `data` siguen llegando derivados.
    */
    centroCosto?: CentroCosto;
  };
  metadataUserCount?: number;
}

/** Fila del detalle de personas de un área + turno (endpoint area-shift-members). */
export interface AreaShiftMember {
  _id: string;
  firstName: string;
  lastName: string;
  email: string;
  /** Estado del usuario (metadata.activo). */
  activo: boolean;
  /** Último contrato sin baja o con baja de hoy en adelante. */
  vigente: boolean;
  /** Suma al número que muestra la columna Área/Turno Coordinada: activo + contrato vigente. */
  cuenta: boolean;
  /** Turnos que la persona tiene en el área consultada. */
  shiftIds: string[];
  /** Todas sus combinaciones "areaId::shiftId[::s<sede>]" en el proyecto, sin importar el área consultada. */
  claves?: string[];
  /** La sede (`data.id`) del contrato que rige, o null. Sólo informativa: la fila sale de la asignación. */
  sedeContrato?: number | null;
  /** Áreas (ids) donde está asignada pero FALTA ELEGIR SEDE (el área tiene varias sedes y no está en ninguna). */
  pendientesSede?: string[];
  nombreContrato: string;
  estadoContrato: string;
  fechaAlta: string;
  fechaBaja: string;
  /** El horario («HH:mm») y los días (0=domingo…6=sábado) del contrato que rige; vacíos si el contrato no los tiene. */
  horaInicio?: string;
  horaFin?: string;
  diasSemana?: number[];
  /**
   * Sólo quien tiene MÁS DE UN CONTRATO VIGENTE A LA VEZ EN TURNOS DISTINTOS (14/11/2026): qué combinaciones
   * área × turno × sede pone cada contrato, con su nombre, fechas y horario. El reporte de asistencia lista a
   * la persona una vez por contrato, y Equipos muestra en cada turno el contrato que corresponde.
   */
  porContrato?: TurnosDeUnContrato[];
}

export interface TurnosDeUnContrato {
  claves: string[];
  nombreContrato: string;
  estadoContrato: string;
  fechaAlta: string;
  fechaBaja: string;
  horaInicio: string;
  horaFin: string;
  diasSemana?: number[];
}

export interface AreaShiftCountsResponse {
  /** "areaId::shiftId" → cantidad de personas activas con contrato vigente. */
  counts: Record<string, number>;
  /** "areaId::shiftId" → ids de esas personas. */
  userIds: Record<string, string[]>;
}

export interface AreaShiftMembersResponse {
  members: AreaShiftMember[];
  total: number;
  cuentan: number;
}

/**
 * El contrato que RIGE de un miembro, en sólo lectura y con los nombres ya resueltos: lo que muestra
 * «Configurar Miembro» en el panel, para verlo desde la app (Mis equipos → ícono de contrato).
 * Lo arma `GET /projects/:projectId/miembros/:userId/contrato` (ver `routes/contratoMiembro.ts`).
 */
export interface DetalleContratoMiembro {
  empleado: string;
  email: string;
  cuil: string;
  proyecto: string;
  rolFrame: string;
  empresaContrato: string;
  empresaRelease: string;
  convenio: string;
  categoria: string;
  tipoContrato: string;
  estado: string;
  /** "YYYY-MM-DD" */
  fechaAlta: string;
  /** "YYYY-MM-DD"; vacío = tiempo indeterminado. */
  fechaBaja: string;
  vigente: boolean;
  horario: string;
  sede: string;
  diasSemana: number[];
  diasPorSemana: number | null;
  diasRotativos: boolean;
  reemplazo: boolean;
  reemplazado: string;
  areasTurnos: { area: string; turnos: string[] }[];
  sucursalArca: string;
  actividadArca: string;
  obraSocial: string;
  observaciones: string;
  sueldo: {
    jornadas: number | null;
    porJornada: number | null;
    enMano: number | null;
    enManoTexto: string;
    diarioNeto: number | null;
    diferenciaDiariaNeto: number | null;
    neto: number | null;
    bruto: number | null;
  };
}

export interface ProjectsListResponse {
  projects: Project[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}

/* ------------------------------ Normalizadores opcionales ------------------------------ */
function normalizeTenant(raw: any): TenantRef | undefined {
  // Puede venir como project.tenant {_id, slug, name} o como project.tenantId/string
  const t = raw?.tenant ?? {};
  const idLike = t?._id ?? raw?.tenantId ?? t?.id ?? (typeof t === "string" ? t : undefined);

  const id = typeof idLike === "string" && /^[a-f\d]{24}$/i.test(idLike) ? (idLike as ObjectIdString) : undefined;

  if (!id) return undefined;

  const slug = t?.slug ?? raw?.tenantSlug ?? undefined;
  const name = t?.name ?? raw?.tenantName ?? undefined;

  return { _id: id, slug, name };
}

function normalizeProject(raw: any): Project {
  return {
    _id: String(raw?._id ?? ""),
    tenant: normalizeTenant(raw),
    clientId: raw?.clientId && typeof raw.clientId === "object" ? { _id: String(raw.clientId._id ?? raw.clientId.id ?? ""), name: raw.clientId.name } : String(raw?.clientId ?? ""),
    contratoEmpresas: Array.isArray(raw?.contratoEmpresas) ? raw.contratoEmpresas.map((e: any) => String(e?._id ?? e)) : [],
    releaseEmpresas: Array.isArray(raw?.releaseEmpresas) ? raw.releaseEmpresas.map((e: any) => String(e?._id ?? e)) : [],
    // Sin esto el formulario abría con los convenios vacíos y, al guardar, los borraba.
    convenioIds: Array.isArray(raw?.convenioIds) ? raw.convenioIds.map((c: any) => String(c?._id ?? c)) : [],
    name: raw?.name ?? "",
    description: raw?.description ?? "",
    status: raw?.status ?? "active",
    startDate: raw?.startDate ?? undefined,
    endDate: raw?.endDate ?? undefined,
    createdBy: String(raw?.createdBy ?? ""),
    createdAt: String(raw?.createdAt ?? ""),
    objectives: Array.isArray(raw?.objectives) ? raw.objectives : [],
    targetAudience: raw?.targetAudience ?? "",
    assignedUsers: Array.isArray(raw?.assignedUsers) ? raw.assignedUsers : [],
    updatedAt: String(raw?.updatedAt ?? ""),
    vacationConfig: raw?.vacationConfig,
    activityLogConfig: raw?.activityLogConfig,
    turnos: Array.isArray(raw?.turnos) ? raw.turnos : [],
    teamConfig: raw?.teamConfig,
    areasConfig: Array.isArray(raw?.areasConfig) ? raw.areasConfig : [],
    coordinatorAssignments: Array.isArray(raw?.coordinatorAssignments) ? raw.coordinatorAssignments : [],
    metadata: raw?.metadata,
    metadataResolutions: raw?.metadataResolutions,
    metadataUserCount: typeof raw?.metadataUserCount === "number" ? raw.metadataUserCount : Array.isArray(raw?.assignedUsers) ? raw.assignedUsers.length : 0,
    /* Esta función es una LISTA BLANCA: lo que no se copia acá no llega a ninguna pantalla, aunque
       el server lo mande. Faltaban los cinco de la valoración y todo se veía «Sin valorar» —la ficha
       y la columna del listado— con el proyecto ya valorado en la base. */
    presupuesto: typeof raw?.presupuesto === "number" ? raw.presupuesto : null,
    presupuestoMoneda: raw?.presupuestoMoneda ?? undefined,
    margen: typeof raw?.margen === "number" ? raw.margen : null,
    valoracionId: raw?.valoracionId ?? null,
    valoracionManual: raw?.valoracionManual === true,
    valoracionesPorRol: Array.isArray(raw?.valoracionesPorRol)
      ? raw.valoracionesPorRol.map((x: any) => ({ rolFrameId: Number(x?.rolFrameId), contratoId: x?.contratoId ? String(x.contratoId?._id || x.contratoId) : null, valoracionId: String(x?.valoracionId?._id || x?.valoracionId || "") }))
      : [],
  };
}

/* ------------------------------ API ------------------------------ */
/** Resumen de un contrato para reconocerlo en pantalla. */
export interface ResumenContrato {
  contratoKey: string | null;
  nombre_contrato: string;
  fecha_alta_contrato: string;
  fecha_baja_contrato: string;
  nombre_empresa_contrato: string;
  nombre_estado_empleado: string;
}

/** La vista previa antes de anular (GET .../contracts/:index/referencias). */
export interface ReferenciasContrato {
  posicion: number;
  contrato: ResumenContrato;
  arca: { resultado: string; bloquea: boolean };
  referencias: {
    bloqueantes: { recibos: { periodo: string; estado: string }[]; lotesDeRecibos: number; renovaciones: number; solicitudesDeRenovacion: number };
    informativas: { verificacionesArca: number; constanciasArca: number; logsDeAltas: number };
    totalBloqueantes: number;
    textoBloqueantes: string;
    textoInformativas: string;
  };
  esUltimoContrato: boolean;
  destinosParaRecibos: (ResumenContrato & { index: number })[];
}

class ProjectsAPI {
  /** Lee credenciales desde localStorage y, si faltan, cae al Zustand store */
  private getHeaders() {
    const lsToken = localStorage.getItem("token");
    const lsTenantId = localStorage.getItem("tenantId");
    const lsTenantSlug = localStorage.getItem("tenantSlug");

    const store = (() => {
      try {
        return useAuthStore.getState?.();
      } catch {
        return {} as any;
      }
    })();

    const token = lsToken || store?.token || "";
    const tenantScope = lsTenantSlug || lsTenantId || store?.tenantId || "";

    return {
      Authorization: `Bearer ${token}`,
      // preferimos scopear por slug si está disponible
      "X-Tenant-Id": tenantScope,
      "Content-Type": "application/json",
    };
  }

  async getProjectsCount(clientId: string): Promise<{ count: number }> {
    const { data } = await axios.get(`/clients/${clientId}/projects/count`, {
      headers: this.getHeaders(),
    });
    return data;
  }

  async getClientProjects(clientId: string, params: { q?: string; page?: number; limit?: number } = {}): Promise<ProjectsListResponse> {
    const sp = new URLSearchParams();
    if (params.q) sp.append("q", params.q);
    if (params.page) sp.append("page", String(params.page));
    if (params.limit) sp.append("limit", String(params.limit));

    const { data } = await axios.get(`/clients/${clientId}/projects?${sp.toString()}`, {
      headers: this.getHeaders(),
    });

    // Si querés homogeneizar la forma:
    const rows: any[] = Array.isArray(data?.projects) ? data.projects : Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : [];

    return {
      projects: rows.map(normalizeProject),
      pagination: data?.pagination ?? {
        page: Number(params.page ?? 1),
        limit: Number(params.limit ?? rows.length ?? 0),
        total: Number(data?.total ?? rows.length ?? 0),
        pages: Number(data?.pages ?? 1),
      },
    };
  }

  async list(params: { q?: string; page?: number; limit?: number; slim?: boolean } = {}): Promise<ProjectsListResponse> {
    const sp = new URLSearchParams();
    if (params.q) sp.append("q", params.q);
    if (params.page) sp.append("page", String(params.page));
    if (params.limit) sp.append("limit", String(params.limit));
    // `slim`: nombre, cliente, estado, las empresas/convenios y la VALORACIÓN del proyecto. Para elegir
    // uno de una lista; sin áreas, turnos, coordinadores ni las resoluciones de sede y centro de costo.
    if (params.slim) sp.append("slim", "true");

    const { data } = await axios.get(`/projects?${sp.toString()}`, {
      headers: this.getHeaders(),
    });

    const rows: any[] = Array.isArray(data?.projects) ? data.projects : Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : [];

    return {
      projects: rows.map(normalizeProject),
      pagination: data?.pagination ?? {
        page: Number(params.page ?? 1),
        limit: Number(params.limit ?? rows.length ?? 0),
        total: Number(data?.total ?? rows.length ?? 0),
        pages: Number(data?.pages ?? 1),
      },
    };
  }

  async getMiniProjects(ids: string[]): Promise<{ _id: string; name: string; clientId?: { _id: string; name: string } }[]> {
    if (ids.length === 0) return [];
    const { data } = await axios.get(`/miniprojects?ids=${ids.join(",")}`, { headers: this.getHeaders() });
    return data;
  }

  /**
   * OJO CON EL `limit`: el server lo capea a 100 (`GET /projects`, "Cap limit to 100 to prevent
   * OOM/Timeouts"). Pedir 500 no trae 500, trae 100 — y el resto sale por paginación.
   *
   * Esas páginas restantes iban de a una, encadenadas con `await`: con unos cientos de proyectos
   * eran varias idas y vueltas en serie, cada una con todos los populates del listado. Van juntas;
   * el orden se mantiene porque se reensamblan por índice, no por orden de llegada. Si alguna
   * choca contra el límite de 200 req/min, el interceptor la reintenta respetando `Retry-After`.
   */
  /**
   * ¿Tengo áreas y turnos a cargo? Cuántas combinaciones área × turno, y en qué proyectos.
   *
   * Lo pregunta Novedades para no ofrecer la pestaña de carga a quien no tiene de quién hablar:
   * «Cargar novedades» es un permiso, tener gente a cargo es otra cosa. El server contesta un
   * número; no hace falta bajar los proyectos para saberlo.
   */
  /**
   * El área y turno de cada miembro SEGÚN EL EQUIPO (`teamConfig`): lo que muestra Gestionar Equipo.
   * `{ [projectId]: { [userId]: [{ areaId, shiftIds }] } }`. Lo usa el reporte de Novedades.
   */
  async asignacionesDeEquipo(projectIds: string[]): Promise<Record<string, Record<string, { areaId: string; shiftIds: string[] }[]>>> {
    if (projectIds.length === 0) return {};
    const { data } = await axios.get(`/projects/asignaciones-de-equipo?projectIds=${encodeURIComponent(projectIds.join(","))}`, { headers: this.getHeaders() });
    return data && typeof data === "object" ? data : {};
  }

  /** `responsable`: es «Coordinador del proyecto» de alguno (18/12/2026). `undefined` con un server viejo. */
  async misAreasYTurnos(): Promise<{ combinaciones: number; proyectos: { _id: string; name: string }[]; responsable?: boolean }> {
    const { data } = await axios.get(`/projects/mis-areas-turnos`, { headers: this.getHeaders() });
    return { combinaciones: Number(data?.combinaciones) || 0, proyectos: Array.isArray(data?.proyectos) ? data.proyectos : [], responsable: typeof data?.responsable === "boolean" ? data.responsable : undefined };
  }

  /**
   * Todos los proyectos visibles. Con `slim` viene sólo lo necesario para elegir uno de una lista y
   * el server devuelve todo en una sola página, así que ni siquiera se pagina.
   */
  async listAll(params: { q?: string; limit?: number; slim?: boolean } = {}): Promise<Project[]> {
    const pageSize = params.limit ?? 200;
    const primera = await this.list({ ...params, page: 1, limit: pageSize });

    const totalPages = primera.pagination?.pages ?? 1;
    if (totalPages <= 1) return primera.projects;

    const restantes = await Promise.all(Array.from({ length: totalPages - 1 }, (_, i) => this.list({ ...params, page: i + 2, limit: pageSize })));
    return [...primera.projects, ...restantes.flatMap((r) => r.projects)];
  }

   async createProject(
    clientId: string,
    data: {
      name: string;
      description?: string;
      objectives?: string[];
      targetAudience?: string;
      contratoEmpresas?: string[];
      convenioIds?: string[];
      releaseEmpresas?: string[];
      turnos?: string[];
      areasConfig?: {
        areaId: string;
        shiftIds: string[];
        sedeId?: number | null;
      }[];
      /* Mandarla la deja FIJADA a mano. Sin ella nace automática: la del margen y, sin margen, la
         valoración por defecto (la resuelve el server). */
      valoracionId?: string;
      margen?: number | null;
      valoracionesPorRol?: Array<{ rolFrameId: number; contratoId?: string | null; valoracionId: string }>;
    },
  ): Promise<Project> {
    const resp = await axios.post(`/clients/${clientId}/projects`, data, {
      headers: this.getHeaders(),
    });
    const project = normalizeProject(resp.data);
    emitProjectsChanged("create", project._id, clientId);
    return project;
  }

  /**
   * `team: "ids"` trae `assignedUsers` como ids pelados en lugar de las personas con su historial
   * de contratos. Poblar el equipo es lo caro de este endpoint —proyectos grandes se iban a más de
   * 60 s y cortaban por timeout— y las pantallas del panel solo necesitan cuántos son y quiénes,
   * porque el equipo real lo cargan por su endpoint paginado. El móvil sí necesita los datos
   * (los usa de fallback cuando el coordinador recibe 403 en `/users`), así que el default es poblar.
   */
  async getProject(projectId: string, opts?: { team?: "full" | "ids" }): Promise<Project> {
    const resp = await axios.get(`/projects/${projectId}`, {
      headers: this.getHeaders(),
      params: opts?.team === "ids" ? { team: "ids" } : undefined,
    });
    return normalizeProject(resp.data);
  }

  /**
   * Personas del equipo por combinación exacta de área + turno, indexadas por "areaId::shiftId".
   * Solo cuenta activos con contrato vigente. Se calcula en el server porque el equipo se lista
   * paginado. `userIds` trae quiénes son, para poder totalizar un área sin repetir a quien está en
   * más de uno de sus turnos.
   */
  async getAreaShiftCounts(projectId: string): Promise<AreaShiftCountsResponse> {
    const resp = await axios.get(`/projects/${projectId}/area-shift-counts`, {
      headers: this.getHeaders(),
    });
    return { counts: resp.data?.counts || {}, userIds: resp.data?.userIds || {} };
  }

  /**
   * Detalle de las personas asignadas a un área + turno (todas, con su estado y contrato).
   * Con `shiftIds` se acota a esos horarios (los que coordina esa persona); sin ninguno de los dos,
   * devuelve el área completa.
   */
  async getAreaShiftMembers(projectId: string, areaId: string, shiftId?: string, shiftIds?: string[], sedeId?: number | null): Promise<AreaShiftMembersResponse> {
    const sp = new URLSearchParams({ areaId });
    // La fila con sede (área × turno × sede): sin sede, la fila «todas las sedes» como siempre.
    if (sedeId) sp.append("sedeId", String(sedeId));
    if (shiftId) sp.append("shiftId", shiftId);
    else if (shiftIds?.length) sp.append("shiftIds", shiftIds.join(","));
    const resp = await axios.get(`/projects/${projectId}/area-shift-members?${sp.toString()}`, {
      headers: this.getHeaders(),
    });
    return { members: resp.data?.members || [], total: resp.data?.total || 0, cuentan: resp.data?.cuentan || 0 };
  }

  /** El mismo detalle (estado, vigencia, alta/baja) para TODO el equipo del proyecto, tenga área o no. */
  async getProjectMembersStatus(projectId: string): Promise<AreaShiftMember[]> {
    const resp = await axios.get(`/projects/${projectId}/area-shift-members?todos=true`, {
      headers: this.getHeaders(),
    });
    return resp.data?.members || [];
  }

  /** El contrato que rige de un miembro, en sólo lectura. `null` si la persona no tiene contrato en el proyecto. */
  async getContratoDeMiembro(projectId: string, userId: string): Promise<DetalleContratoMiembro | null> {
    const resp = await axios.get(`/projects/${projectId}/miembros/${userId}/contrato`, {
      headers: this.getHeaders(),
    });
    return resp.data?.contrato || null;
  }

  async updateProject(
    projectId: string,
    data: {
      name?: string;
      description?: string;
      objectives?: string[];
      targetAudience?: string;
      contratoEmpresas?: string[];
      convenioIds?: string[];
      releaseEmpresas?: string[];
      assignedUsers?: string[];
      vacationConfig?: {
        useGlobalConfig: boolean;
        permiteFraccionadas: boolean;
        minDiasFraccion?: number;
        diasCorridos?: boolean;
        /** Ventana anual de goce propia ("MM-DD"); sólo rige con `useGlobalConfig: false`. */
        ventanaGoceEnabled?: boolean;
        ventanaGoceInicio?: string;
        ventanaGoceFin?: string;
      };
      activityLogConfig?: {
        useGlobalConfig: boolean;
        enableFastEntry?: boolean;
        allowsAdditionalStaff?: boolean;
        allowedPastDays?: number;
        schedule?: {
          type: "daily" | "workdays" | "custom";
          days: number[];
        };
      };
      turnos?: string[];
      /* La valoración. Mandar `valoracionId` la FIJA a mano; `valoracionManual: false` vuelve al
         cálculo por margen, y el server recalcula en el acto. */
      presupuesto?: number | null;
      margen?: number | null;
      valoracionId?: string | null;
      valoracionManual?: boolean;
      valoracionesPorRol?: Array<{ rolFrameId: number; contratoId?: string | null; valoracionId: string }>;
      areasConfig?: {
        areaId: string;
        shiftIds: string[];
        sedeId?: number | null;
      }[];
      coordinatorAssignments?: {
        areaId: string;
        shiftId: string;
        userId: string;
        sedeId?: number | null;
      }[];
    },
  ): Promise<Project> {
    const resp = await axios.patch(`/projects/${projectId}`, data, {
      headers: this.getHeaders(),
    });
    const project = normalizeProject(resp.data);
    const clientId = typeof project.clientId === "string" ? project.clientId : project.clientId._id;
    emitProjectsChanged("update", project._id, clientId);
    return project;
  }

  /**
   * Cambia el área y turno de UNA persona del equipo, sin tocar el resto de su configuración.
   *
   * Lo usa el tab de jerarquía al arrastrar. No reescribe `teamConfig` entero —así dos personas pueden
   * acomodar el mismo equipo sin pisarse— y no toca contratos.
   */
  /** Ubica en una sede, en lote, a gente de un área (sólo `teamConfig`, nunca contratos). Devuelve cuántos cambió. */
  async ponerSedeEnArea(projectId: string, body: { areaId: string; sedeId: number; userIds: string[] }): Promise<number> {
    const resp = await axios.patch(`/projects/${projectId}/team-config/sede-de-area`, body, { headers: this.getHeaders() });
    return Number(resp.data?.cambiadas || 0);
  }

  async asignarAreasDeMiembro(projectId: string, userId: string, areaShiftAssignments: { areaId: string; shiftIds: string[]; sedeId?: number | null }[]): Promise<void> {
    await axios.patch(`/projects/${projectId}/team-config/${userId}/areas`, { areaShiftAssignments }, { headers: this.getHeaders() });
  }

  /**
   * Cambia de turno a una persona DENTRO DE LA MISMA FILA DE ÁREA (área + sede), desde Equipos en la app.
   * Sólo el coordinador del proyecto (el server lo controla). `sedeId` es la sede de la fila: null = la fila sin sede.
   * Escribe lo mismo que la Jerarquía: equipo, historial y el contrato que rige (`routes/contratoMiembro.ts`).
   */
  async cambiarTurnoDeMiembro(projectId: string, userId: string, cambio: { areaId: string; sedeId: number | null; deShiftId: string; aShiftId: string }): Promise<void> {
    await axios.patch(`/projects/${projectId}/miembros/${userId}/turno`, cambio, { headers: this.getHeaders() });
  }

  async updateTeamConfig(
    projectId: string,
    config: {
      userId: string;
      isNotifier: boolean;
      canRegister: boolean;
      useProjectSchedule?: boolean;
      startTime?: string;
      endTime?: string;
    }[],
  ): Promise<Project> {
    const resp = await axios.patch(
      `/projects/${projectId}/team-config`,
      { config },
      {
        headers: this.getHeaders(),
      },
    );
    return normalizeProject(resp.data);
  }

  async getProjectCampaigns(projectId: string): Promise<any[]> {
    const resp = await axios.get(`/projects/${projectId}/campaigns`, {
      headers: this.getHeaders(),
    });
    return resp.data;
  }

  /**
   * Crea campaña bajo un proyecto.
   * Body recomendado: { name, description, objectives, targetAudience, status, budget, timeline, platforms, projectId, clientId? }
   */
  async createProjectCampaign(projectId: string, data: any): Promise<any> {
    const resp = await axios.post(`/projects/${projectId}/campaigns`, data, {
      headers: this.getHeaders(),
    });
    return resp.data;
  }

  async deleteProject(projectId: string): Promise<void> {
    await axios.delete(`/projects/${projectId}`, {
      headers: this.getHeaders(),
    });
    emitProjectsChanged("delete", projectId);
  }

  async cleanupTeam(projectId: string): Promise<{ message: string; removedCount: number; newCount: number }> {
    const resp = await axios.post(
      `/projects/${projectId}/cleanup-team`,
      {},
      {
        headers: this.getHeaders(),
      },
    );
    return resp.data;
  }

  async getClient(clientId: string): Promise<Client> {
    const resp = await axios.get(`/clients/${clientId}`, {
      headers: this.getHeaders(),
    });
    return resp.data as Client;
  }

  /** `approveSolicitud`: el id de la solicitud que se está aprobando (el contrato va en `userId`, que es la persona real). */
  /**
   * Los contratos cuya valoración no coincide con la del proyecto. Se LISTAN, no se corrigen: cambiar
   * el margen no le reescribe el sueldo a gente ya contratada. Ver la ruta en el server.
   */
  async contratosDesalineados(projectId: string): Promise<ContratosDesalineados> {
    const { data } = await axios.get(`/projects/${projectId}/contratos-desalineados`, { headers: this.getHeaders() });
    return data;
  }

  async assignMember(projectId: string, data: { userId: string; contract: any; isUpdate?: boolean; contractIndex?: number; approveSolicitud?: string | boolean; comentarioRevision?: string; actualizarEquipo?: { areas: boolean; rol: boolean } }): Promise<{ userProject?: { contracts?: any[] }; sinContratoPropio?: boolean }> {
    const { data: respuesta } = await axios.post(`/projects/${projectId}/assign-member`, data, {
      headers: this.getHeaders(),
    });
    /*
      Las bandejas de Gestión de Contratos (Trámite impositivo, Para firmar…) se cachean 5 minutos
      (`contracts-overview:` en ContractBulkTabs). Sin esto, aprobar una solicitud y abrir Contratos
      mostraba la lista de antes: el alta recién guardada no aparecía en «Alta temprana de ARCA»
      hasta que vencía el caché o se recargaba la página.
    */
    invalidateRefCache("contracts-overview:");
    const project = await this.getProject(projectId, { team: "ids" });
    const clientId = typeof project.clientId === "string" ? project.clientId : project.clientId._id;
    emitProjectsChanged("update", projectId, clientId);
    // Lo que guardó el server: con el contrato nuevo, quien aprueba sabe a qué bandeja fue (ver ProjectTeamPage).
    return respuesta || {};
  }

  async removeMember(projectId: string, userId: string): Promise<void> {
    await axios.delete(`/projects/${projectId}/members/${userId}`, {
      headers: this.getHeaders(),
    });
    invalidateRefCache("contracts-overview:");
    const project = await this.getProject(projectId, { team: "ids" });
    const clientId = typeof project.clientId === "string" ? project.clientId : project.clientId._id;
    emitProjectsChanged("update", projectId, clientId);
  }

  /**
   * Anula un contrato puntual (etapa 2b): queda guardado entero con el motivo y en su posición queda una
   * lápida, así no se corren los demás. Reemplaza a `deleteMemberContract`.
   */
  async anularMemberContract(projectId: string, userId: string, index: number, motivo: string): Promise<void> {
    await axios.post(`/projects/${projectId}/members/${userId}/contracts/${index}/anular`, { motivo }, { headers: this.getHeaders() });
  }

  /** Lo que hay que saber antes de anular: ARCA, referencias por posición, si es el último, adónde mover recibos. */
  async referenciasContrato(projectId: string, userId: string, index: number): Promise<ReferenciasContrato> {
    const { data } = await axios.get(`/projects/${projectId}/members/${userId}/contracts/${index}/referencias`, { headers: this.getHeaders() });
    return data;
  }

  /** Mueve los recibos de sueldo de un contrato a otro de la misma persona en el mismo proyecto. */
  async moverRecibos(projectId: string, userId: string, index: number, destino: number): Promise<{ movidos: number; lotesMovidos: number }> {
    const { data } = await axios.post(`/projects/${projectId}/members/${userId}/contracts/${index}/mover-recibos`, { destino }, { headers: this.getHeaders() });
    return data;
  }

  /** Termina el circuito sin firma: el contrato pasa al estado final así como está (sus documentos no se mandan a firmar). */
  async cerrarSinFirma(projectId: string, userId: string, index: number, motivo: string): Promise<{ estadoAnterior: string; estadoNuevo: string; constancia: string }> {
    const { data } = await axios.post(`/projects/${projectId}/members/${userId}/contracts/${index}/cerrar-sin-firma`, { motivo }, { headers: this.getHeaders() });
    return data;
  }

  /** @deprecated Usar `anularMemberContract`. El server ya no borra: anula sin motivo. */
  async deleteMemberContract(projectId: string, userId: string, index: number): Promise<void> {
    await axios.delete(`/projects/${projectId}/members/${userId}/contracts/${index}`, {
      headers: this.getHeaders(),
    });
  }

  /** Actualiza SOLO la Empresa del Contrato de un contrato puntual (por índice), sin abrir el wizard
   *  completo de "Configurar Miembro". Pasar "" para desasignarla. */
  async updateContratoEmpresa(
    projectId: string,
    userId: string,
    contractIndex: number,
    empresaContratoId: string,
  ): Promise<{
    empresaContratoId: string | null;
    nombre_empresa_contrato: string;
    /** La obra social del contrato ya no está registrada por la empleadora NUEVA. Es aviso, no bloqueo. */
    avisoObraSocial?: string;
    /** Al quitar la empleadora se borró la validación de la obra social: sin CUIT no tiene sujeto. */
    obraSocialLimpiada?: boolean;
  }> {
    const { data } = await axios.patch(`/projects/${projectId}/members/${userId}/contracts/${contractIndex}/empresa-contrato`, { empresaContratoId }, { headers: this.getHeaders() });
    return data;
  }

  /**
   * Elige la Sucursal de ARCA (domicilio de desempeño) de un contrato puntual. El server valida que
   * esté asignada a la empresa del contrato. Al cambiarla se limpia la actividad elegida, porque las
   * actividades son de la sucursal. Pasar "" para desasignarla.
   */
  async updateSucursalArca(projectId: string, userId: string, contractIndex: number, sucursalArcaId: string): Promise<{ sucursalArcaId: string | null; actividadArca: string }> {
    const { data } = await axios.patch(`/projects/${projectId}/members/${userId}/contracts/${contractIndex}/sucursal-arca`, { sucursalArcaId }, { headers: this.getHeaders() });
    return data;
  }

  /**
   * Fija la obra social de UN contrato (RNOS, pos. 40-45 del TXT).
   *
   * `obraSocialId: null` la desfija y vuelve a resolver por la cascada (convenio → excepción de la
   * empresa → excluidos), que es el caso normal. El server valida que esté entre las registradas por
   * la empleadora: la SSS no sabe nada de la empresa y puede devolver una que ARCA le rechace.
   */
  async updateObraSocialContrato(
    projectId: string,
    userId: string,
    contractIndex: number,
    /**
     * `noFigura: true` registra que se consultó y NO hay obra social registrada para esa persona. Es
     * una respuesta, no un vacío: se guarda sin obra social —corresponde la del convenio— pero
     * sellando la fecha, así el contrato deja de pedir que se vuelva a consultar.
     *
     * `forzar: true` sobrescribe un valor ya sellado en ARCA, que por defecto es inmutable (el server
     * contesta 409). Solo se manda después de una confirmación explícita de quien lo usa.
     */
    payload: ({ obraSocialId: number | null; origen: "constatada" | "manual"; constatadaEn?: "sss" | "arca" } | { noFigura: true; constatadaEn: "sss" | "arca" }) & { forzar?: boolean },
  ): Promise<{ obraSocialId: number | null; obraSocialOrigen: string; obraSocialConstatadaEn: string; obraSocialConstatadaEl: string; obraSocialNoFigura?: boolean }> {
    const { data } = await axios.patch(`/projects/${projectId}/members/${userId}/contracts/${contractIndex}/obra-social`, payload, { headers: this.getHeaders() });
    // Contratos guarda su listado 5 min (`refCache`): sin esto, lo validado desde otra pantalla
    // (Solicitudes) se seguía viendo «sin validar» y no dejaba armar el TXT.
    invalidateRefCache("contracts-overview:");
    return data;
  }

  /**
   * Aplica de una vez lo que ARCA devolvió para una tanda de CUIL.
   *
   * `rnos` vacío = ARCA no devolvió obra social para ese CUIL: se registra como consultado y rige la
   * del convenio. Es una respuesta, no una fila que falte.
   */
  async aplicarObrasSocialesLote(
    empresaId: string,
    /** `nombreArca`: el nombre que ARCA mostró en la misma pantalla, para que el server lo compare
     *  con el guardado sin tener que volver a preguntarle al padrón por cada persona. */
    filas: Array<{ cuil: string; rnos: string; nombreArca?: string }>,
    /** `true` calcula el mismo resultado sin escribir nada: es la previsualización. */
    previsualizar?: boolean,
  ): Promise<{
    aplicados: number;
    contratosAlcanzados: number;
    sinContrato: string[];
    rnosDesconocido: Array<{ cuil: string; rnos: string }>;
    noRegistrada: Array<{ cuil: string; rnos: string; nombre: string }>;
    yaBloqueados: string[];
    noFigura: number;
    previsualizacion: boolean;
  }> {
    const { data } = await axios.post(`/projects/obras-sociales/aplicar-lote`, { empresaId, filas, previsualizar: !!previsualizar }, { headers: this.getHeaders() });
    if (!previsualizar) invalidateRefCache("contracts-overview:");
    return data;
  }

  /**
   * Dispara la validación contra ARCA DESDE EL SERVIDOR.
   *
   * No hace falta instalar nada ni dejar ninguna ventana abierta: el VPS abre su propio Chromium y
   * entra con el usuario delegado de clave fiscal. Vuelve enseguida — la corrida dura minutos y se
   * sigue con `estadoValidacionServidor`.
   *
   * Los CUIL NO se mandan desde acá: los resuelve el server con la misma función que alimenta el
   * contador de la grilla. Mandarlos permitiría validar a alguien que la pantalla nunca mostró.
   */
  /**
   * Arranca la corrida en el servidor.
   *
   * `cuils` ACOTA: el server sigue decidiendo quién está pendiente y solo se queda con la
   * intersección, así que mandar de más no valida a nadie que la pantalla no haya mostrado. Omitirlo
   * corre a todos los pendientes de la empleadora.
   */
  async validarObrasSocialesEnServidor(empresaId: string, cuils?: string[]): Promise<{ arrancada: boolean; total: number }> {
    return this.validarObrasSocialesEnServidorPorGrupos([{ empresaId, cuils }]);
  }

  /**
   * Varias empleadoras en UNA corrida: el servidor las lee en la misma sesión de ARCA, cambiando de
   * CUIT en el selector, en vez de abrir un navegador y loguearse por cada una.
   *
   * `arrancada: false` con `total: 0` = no había nadie pendiente: no es un error.
   */
  async validarObrasSocialesEnServidorPorGrupos(grupos: Array<{ empresaId: string; cuils?: string[] }>): Promise<{ arrancada: boolean; total: number; grupos?: Array<{ empresaId: string; total: number }> }> {
    // Antes de contestar, el server resuelve quiénes están pendientes leyendo contratos de Atlas: con
    // muchas personas puede pasar del minuto del cliente general, y cortar acá dejaba la corrida
    // arrancando igual, sin pantalla que la siga. Margen propio, generoso.
    const { data } = await axios.post(`/contratos/obras-sociales/validar-servidor`, { grupos }, { headers: this.getHeaders(), timeout: 5 * 60 * 1000 });
    return data;
  }

  /**
   * El estado de la corrida. Se consulta por polling.
   *
   * Trae TODOS los eventos y no solo los nuevos: una pantalla que se abre a mitad de camino tiene que
   * ver lo que ya pasó en vez de arrancar en blanco.
   */
  async estadoValidacionServidor(): Promise<{
    hay: boolean;
    corriendo: boolean;
    empresaId?: string;
    empresaIds?: string[];
    total?: number;
    arrancadaEl?: string;
    eventos: Array<Record<string, any>>;
    /** La lanzó la validación automática (al crear contratos o el barrido), no una persona. */
    automatica?: boolean;
  }> {
    const { data } = await axios.get(`/contratos/obras-sociales/validar-servidor`, { headers: this.getHeaders() });
    // La corrida guarda en los contratos de a una persona: mientras hay novedades, el listado
    // cacheado de Contratos ya no vale (ver `updateObraSocialContrato`).
    if (data?.corriendo || (Array.isArray(data?.eventos) && data.eventos.length > 0)) invalidateRefCache("contracts-overview:");
    return data;
  }

  /** Corta la corrida. Lo ya validado queda guardado: se aplica de a una persona. */
  async detenerValidacionServidor(): Promise<{ detenida: boolean }> {
    const { data } = await axios.post(`/contratos/obras-sociales/validar-servidor/detener`, {}, { headers: this.getHeaders() });
    return data;
  }

  /** Cómo viene la validación automática de obras sociales (la línea de estado de Contratos). */
  async estadoValidacionAutomaticaOS(): Promise<EstadoValidacionAutomaticaOS> {
    const { data } = await axios.get(`/contratos/obras-sociales/automatica`, { headers: this.getHeaders() });
    return data;
  }

  /** Prende o apaga la validación automática de obras sociales del tenant. */
  async setValidacionAutomaticaOS(activa: boolean): Promise<{ activa: boolean }> {
    const { data } = await axios.put(`/contratos/obras-sociales/automatica`, { activa }, { headers: this.getHeaders() });
    return data;
  }

  /** Manda YA a todos los pendientes, sin esperar la cola ni el reintento. */
  async validarObrasSocialesAhora(): Promise<{ resultado: string; total: number }> {
    const { data } = await axios.post(`/contratos/obras-sociales/automatica/validar-ahora`, {}, { headers: this.getHeaders(), timeout: 120000 });
    return data;
  }

  /** Da por terminada una corrida colgada y libera ARCA. */
  async destrabarValidacionOS(): Promise<{ destrabada: boolean }> {
    const { data } = await axios.post(`/contratos/obras-sociales/automatica/destrabar`, {}, { headers: this.getHeaders() });
    return data;
  }

  /**
   * Presenta altas en ARCA desde el servidor: Carga Masiva (registros de 130) o Altas Masivas (85,
   * cualquier cantidad: el servidor las presenta en tandas de a 9). El servidor coteja cada registro contra la base antes de abrir ARCA: si algo no
   * coincide, contesta 400 con el `detalle` y no manda nada.
   */
  async arrancarAltasArca(payload: { modo: ModoAltasArca; empresaId: string; items: Array<{ userProjectId: string; contractIndex: number; registro: string }>; enSeco?: boolean; forzar?: boolean }): Promise<{ arrancada: boolean; total: number; enSeco: boolean; empresa: { _id: string; cuit: string; razonSocial: string } }> {
    const { data } = await axios.post(`/contratos/altas-arca/corrida`, payload, { headers: this.getHeaders() });
    return data;
  }

  /**
   * Qué contratos de una selección no se pueden presentar todavía porque la persona tiene algo activo con
   * esa empleadora en ARCA (o el alta de ese día ya está hecha), con el motivo. Sólo lee.
   */
  async altasBloqueadasPorVigencia(empresaId: string, items: Array<{ userProjectId: string; contractIndex: number }>): Promise<Array<{ userProjectId: string; contractIndex: number; motivo: string; /** Hecha a mano en ARCA: idéntica (se adopta) o parecida (revisión manual). */ externa?: "adoptar" | "revision_manual" }>> {
    const { data } = await axios.post(`/contratos/altas-arca/bloqueadas`, { empresaId, items }, { headers: this.getHeaders() });
    return Array.isArray(data?.bloqueadas) ? data.bloqueadas : [];
  }

  /** Altas Automáticas: estado, horario configurado y las altas pendientes con su cuenta regresiva. `soloConfig` ahorra los candidatos. */
  /** «A.R.C.A Descargas Automáticas»: las que esperan su constancia, la próxima descarga y lo que corre ahora. */
  async descargasArca(): Promise<EstadoDescargasArca> {
    const { data } = await axios.get(`/contratos/altas-arca/constancias/pendientes`, { headers: this.getHeaders() });
    return data;
  }
  /** Baja YA las constancias pedidas: una corrida por empleadora, en fila. */
  async forzarDescargasArca(items: Array<{ userProjectId: string; contractIndex: number }>): Promise<{ arrancada: boolean; total: number; empresas: string[]; omitidas: number }> {
    const { data } = await axios.post(`/contratos/altas-arca/constancias/forzar`, { items }, { headers: this.getHeaders() });
    invalidateRefCache("contracts-overview:");
    return data;
  }
  /**
   * «Volver a bajar» las constancias cuyo documento no se ubica: vuelven a la cola como nuevas (no abre ARCA).
   * Lo que ya se pidió, o cuyo documento reapareció, vuelve con `pedida: false` y el motivo.
   */
  async volverABajarConstancias(claves: string[]): Promise<{ resultados: Array<{ clave: string; nombre: string; cuil: string; pedida: boolean; motivo: string }> }> {
    const { data } = await axios.post(`/contratos/altas-arca/constancias/redescargar`, { claves }, { headers: this.getHeaders() });
    invalidateRefCache("contracts-overview:");
    return data;
  }
  /**
   * «Retomar el circuito»: el documento apareció fuera de las carpetas del circuito. Se valida y se copia al
   * Outbox (o a «No firmar»); si no es la constancia, se vuelve a bajar de ARCA.
   */
  async retomarCircuitoConstancias(claves: string[]): Promise<{ resultados: Array<{ clave: string; nombre: string; cuil: string; resultado: "retomada" | "no_sirve" | "salteada"; motivo: string; desde?: string; hacia?: string }> }> {
    const { data } = await axios.post(`/contratos/altas-arca/constancias/retomar`, { claves }, { headers: this.getHeaders() });
    invalidateRefCache("contracts-overview:");
    return data;
  }
  /** Descarga automática de constancias (ver `descargaConstanciasAutomatica.ts` en el server). */
  async descargaConstanciasAutomatica(): Promise<EstadoDescargaConstancias> {
    const { data } = await axios.get(`/contratos/altas-arca/constancias/automatica`, { headers: this.getHeaders() });
    return data;
  }
  async setDescargaConstanciasAutomatica(cambios: Partial<{ activa: boolean; alPresentar: boolean } & ConfigDescargaConstancias>): Promise<{ activa: boolean; alPresentar?: boolean; config: ConfigDescargaConstancias }> {
    const { data } = await axios.put(`/contratos/altas-arca/constancias/automatica`, cambios, { headers: this.getHeaders() });
    return data;
  }
  async presentacionAutomatica(opts: { soloConfig?: boolean } = {}): Promise<EstadoPresentacionAutomatica> {
    const { data } = await axios.get(`/contratos/altas-arca/automatica${opts.soloConfig ? "?soloConfig=true" : ""}`, { headers: this.getHeaders() });
    return data;
  }

  /** Prende o apaga las Altas Automáticas y/o cambia su horario. Cada campo es opcional: se toca sólo lo que viene. */
  async setPresentacionAutomatica(cambios: Partial<{ activa: boolean } & ConfigAltasAutomaticas>): Promise<{ activa: boolean; config: ConfigAltasAutomaticas }> {
    const { data } = await axios.put(`/contratos/altas-arca/automatica`, cambios, { headers: this.getHeaders() });
    return data;
  }

  /** Presenta YA una sola alta, sin esperar su día. El servidor arma el registro; después se sigue la corrida con `estadoAltasArca`. */
  /** Fuerza varias de una vez: una corrida por empleadora, en fila. `omitidas` = las que no se pudieron presentar y por qué. */
  async forzarPresentacionArcaMasiva(items: Array<{ userProjectId: string; contractIndex: number }>): Promise<{ arrancada: boolean; error?: string; total: number; empresas: string[]; omitidas: Array<{ nombre: string; motivo: string }>; enSeco: boolean }> {
    const { data } = await axios.post(`/contratos/altas-arca/automatica/forzar`, { items }, { headers: this.getHeaders() });
    return data;
  }
  async forzarPresentacionArca(item: { userProjectId: string; contractIndex: number }): Promise<{ arrancada: boolean; total: number; enSeco: boolean }> {
    const { data } = await axios.post(`/contratos/altas-arca/automatica/forzar`, item, { headers: this.getHeaders() });
    return data;
  }

  /** «Reverificar en ARCA»: consulta ARCA por altas trabadas por un alta del mismo día (solo lectura en ARCA). Se sigue en `verificacion` del estado. */
  async verificarAltasArca(items: Array<{ userProjectId: string; contractIndex: number }>): Promise<{ arrancada: boolean; total: number }> {
    const { data } = await axios.post(`/contratos/altas-arca/automatica/verificar`, { items }, { headers: this.getHeaders() });
    return data;
  }
  /** Una verificación auditada: lo que mostró ARCA y qué se hizo. */
  async verificacionAltaArca(id: string): Promise<VerificacionAuditada> {
    const { data } = await axios.get(`/contratos/altas-arca/verificaciones/${id}`, { headers: this.getHeaders() });
    return data;
  }
  /** La pantalla de Consultas de ARCA de esa verificación (HTML anonimizado). */
  async htmlVerificacionAltaArca(id: string): Promise<string> {
    const { data } = await axios.get(`/contratos/altas-arca/verificaciones/${id}/html`, { headers: this.getHeaders(), responseType: "text" });
    return String(data);
  }

  /** Estado de la corrida de altas, con TODOS sus eventos. Se consulta por polling. */
  async estadoAltasArca(): Promise<EstadoCorridaAltas> {
    const { data } = await axios.get(`/contratos/altas-arca/corrida`, { headers: this.getHeaders() });
    // Al terminar se marcan los contratos presentados: el listado cacheado ya no vale.
    if (data?.hay && !data?.corriendo) invalidateRefCache("contracts-overview:");
    return data;
  }

  /** Baja de ARCA las constancias de las altas ya presentadas de esa empleadora y las rutea. Arranca y vuelve. */
  async descargarConstanciasAlta(empresaId: string): Promise<{ arrancada: boolean; total: number }> {
    const { data } = await axios.post(`/contratos/altas-arca/constancias`, { empresaId }, { headers: this.getHeaders() });
    return data;
  }

  /** Cuántas altas esperan su constancia, y el avance de la descarga en curso (o de la última). */
  async estadoConstanciasAlta(empresaId?: string): Promise<EstadoConstanciasAlta> {
    const { data } = await axios.get(`/contratos/altas-arca/constancias`, { headers: this.getHeaders(), params: empresaId ? { empresaId } : undefined });
    if (data?.hay && !data?.corriendo) invalidateRefCache("contracts-overview:");
    return data;
  }

  /** El registro de lo presentado por Altas Masivas (URGENTE): las últimas corridas guardadas. */
  async historialAltasArca(empresaId?: string): Promise<CorridaAltasGuardada[]> {
    const { data } = await axios.get(`/contratos/altas-arca/historial`, { headers: this.getHeaders(), params: empresaId ? { empresaId } : undefined });
    return data;
  }

  /** La búsqueda global del Registro: persona, CUIL o código, en las constancias y en todas las carpetas de Dropbox. */
  async buscarConstanciasArca(q: string): Promise<{ registros: ConstanciaArcaEnPantalla[]; documentos: Array<{ nombre: string; path: string; carpeta: string }> }> {
    const { data } = await axios.get(`/contratos/altas-arca/constancias/buscar`, { headers: this.getHeaders(), params: { q } });
    return data;
  }

  /** La pantalla de ARCA (HTML anonimizado) tal como quedó en una tanda, para verla en una pestaña. */
  async htmlTandaAltasArca(logId: string, n: number): Promise<string> {
    const { data } = await axios.get(`/contratos/altas-arca/historial/${logId}/tandas/${n}/html`, { headers: this.getHeaders(), responseType: "text" });
    return String(data);
  }

  /** Corta la corrida, solo hasta el paso anterior al envío. Después el servidor contesta 409. */
  async detenerAltasArca(): Promise<{ detenida: boolean; motivo?: string }> {
    const { data } = await axios.post(`/contratos/altas-arca/corrida/detener`, {}, { headers: this.getHeaders(), validateStatus: (s) => s === 200 || s === 409 });
    return data;
  }

  /**
   * Saca la obra social de varios contratos de una vez. Cada uno vuelve a quedar SIN VALIDAR.
   *
   * Es un endpoint y no un bucle de `updateObraSocialContrato` por el mismo motivo que
   * `aplicarObrasSocialesLote`: veinte requests desde el navegador dejan el resultado a mitad de
   * camino ante cualquier corte, y sin forma de saber cuáles entraron. En algo que BORRA, quedarse
   * sin saber qué se borró es el peor final posible.
   *
   * Devuelve los que no se pudieron tocar con su motivo, para poder decir qué pasó con cada uno.
   */
  async quitarObrasSocialesLote(contratos: Array<{ projectId: string; userId: string; contratoId: string }>): Promise<{
    quitados: number;
    fallidos: Array<{ projectId: string; userId: string; contratoId: string; motivo: string }>;
  }> {
    const { data } = await axios.post(`/projects/obras-sociales/quitar-lote`, { contratos }, { headers: this.getHeaders() });
    invalidateRefCache("contracts-overview:");
    return data;
  }

  /**
   * Elige la actividad del domicilio de desempeño de un contrato puntual. Solo hace falta cuando la
   * sucursal tiene más de una actividad declarada; con una sola se hereda. Pasar "" para desasignarla.
   */
  /**
   * Elige el puesto desempeñado (registro de 85) de un contrato puntual. Pasar "" para que vuelva a
   * heredar el que le toca por defecto.
   */
  async updatePuestoDesempenado(projectId: string, userId: string, contractIndex: number, puestoDesempenado: string): Promise<{ puestoDesempenado: string }> {
    const { data } = await axios.patch(`/projects/${projectId}/members/${userId}/contracts/${contractIndex}/puesto-desempenado`, { puestoDesempenado }, { headers: this.getHeaders() });
    return data;
  }

  /**
   * El puesto desempeñado que le toca POR DEFECTO a un contrato con ese rol, esa categoría y esa
   * empleadora. Lo resuelve el server con la misma cascada que arma el archivo.
   */
  async puestoPorDefecto(o: { rolFrameId?: string | number | null; categoriaSatId?: string | number | null; empresaId?: string | null }): Promise<{ codigo: string; origen: "contrato" | "funcion" | "categoria" | "convenio" | "empresa" | "global" | "ninguno"; descripcion: string }> {
    const { data } = await axios.get(`/arca/puestos-desempenados/por-defecto`, { params: { rolFrameId: o.rolFrameId ?? "", categoriaSatId: o.categoriaSatId ?? "", empresaId: o.empresaId ?? "" }, headers: this.getHeaders() });
    return data;
  }

  async updateActividadArca(projectId: string, userId: string, contractIndex: number, actividadArca: string): Promise<{ actividadArca: string }> {
    const { data } = await axios.patch(`/projects/${projectId}/members/${userId}/contracts/${contractIndex}/actividad-arca`, { actividadArca }, { headers: this.getHeaders() });
    return data;
  }

  /**
   * Cambia la categoría profesional de un contrato, desde «Datos ARCA».
   *
   * El server recalcula los sueldos derivados (neto, bruto, diario, diferencia) y devuelve los
   * valores nuevos: guardar solo el id dejaría la categoría de un convenio con el sueldo de otro.
   */
  async updateCategoriaSat(projectId: string, userId: string, contractIndex: number, categoriaSatId: number | null): Promise<{ categoria_sat_id: number | null; nombre_categoria_sat: string; sueldo_neto: number; sueldo_bruto: number; sueldo_diario_neto: number; diferencia_diaria_neto: number }> {
    const { data } = await axios.patch(`/projects/${projectId}/members/${userId}/contracts/${contractIndex}/categoria-sat`, { categoriaSatId }, { headers: this.getHeaders() });
    return data;
  }

  /** Igual que `updateContratoEmpresa`, pero para la Empresa del Release (no es obligatoria). */
  async updateReleaseEmpresa(projectId: string, userId: string, contractIndex: number, empresaReleaseId: string): Promise<{ empresaReleaseId: string | null; nombre_empresa_release: string }> {
    const { data } = await axios.patch(`/projects/${projectId}/members/${userId}/contracts/${contractIndex}/empresa-release`, { empresaReleaseId }, { headers: this.getHeaders() });
    return data;
  }

  /** Sube (o reemplaza) el PDF de "Alta" (ARCA/Servicios) de un contrato puntual (por índice). */
  async uploadAltaDocumento(
    projectId: string,
    userId: string,
    contractIndex: number,
    file: File,
  ): Promise<{ altaDocumentoUrl: string; altaDocumentoNombre: string; /** Solo si era la constancia de alta temprana: por dónde siguió. */ ruteo?: { vaAFirma: boolean; archivadaEn?: string; aviso?: string; estado?: string } }> {
    const formData = new FormData();
    formData.append("document", file);
    // Sin headers explícitos: el interceptor global de axios pone Authorization/X-Tenant-Id y deja que
    // el browser setee el Content-Type multipart con el boundary (getHeaders() fuerza JSON y rompe esto).
    const { data } = await axios.patch(`/projects/${projectId}/members/${userId}/contracts/${contractIndex}/alta-documento`, formData);
    return data;
  }
}

export const projectsAPI = new ProjectsAPI();

export type ModoAltasArca = "carga_masiva" | "altas_masivas";

export interface EstadoConstanciasAlta {
  /** Altas presentadas de esa empleadora que todavía no tienen su constancia validada. */
  pendientes: number;
  hay: boolean;
  corriendo: boolean;
  empresaId?: string;
  total: number;
  eventos: Array<Record<string, any> & { tipo: string }>;
}

/** Una corrida de Altas Masivas como quedó en `arca_altas_logs`. */
export interface CorridaAltasGuardada {
  _id: string;
  createdAt: string;
  /** Quién la lanzó («Automática» si fue la corrida programada). */
  usuario: string;
  /** La lanzó la presentación automática, no una persona. */
  automatica?: boolean;
  empresaId: string;
  empresaCuit: string;
  empresaRazonSocial: string;
  enSeco: boolean;
  resultado: string;
  motivoCorte?: string;
  error?: string;
  duracionMs?: number;
  tandas: number;
  /**
   * Qué devolvió ARCA en cada tanda (rechazo o fallo). Ausente en logs anteriores al 17/10/2026 y en
   * servidores viejos. `conHtml`: hay una pantalla guardada, se baja con `htmlTandaAltasArca`.
   */
  tandasDetalle?: Array<{ n: number; resultado: string; error?: string; textoArca?: string; dialogos?: string[]; textoNuevo?: string; enRojo?: string[]; duracionMs?: number; conHtml: boolean }>;
  contratos: Array<{
    cuil: string;
    nombre: string;
    resultado: string;
    motivo?: string;
    tanda?: number;
    cat?: string;
    porConsulta?: boolean;
    registro?: string;
    /**
     * La constancia de alta ya validada y por dónde siguió. `null` = todavía no se bajó. Ausente = el
     * servidor que contestó es anterior a este dato y no lo informa (no significa que falte).
     */
    constancia?: { destino: "outbox" | "no_firmar" | "sin_subir"; archivadaEn?: string; validadaEl?: string; clave?: string; /** Cómo llegó: `automatica`, `descarga` (alguien la bajó desde ARCA) o `subida` (a mano); vacío en las anteriores al 18/10/2026. */ origen?: "automatica" | "descarga" | "subida" | ""; por?: string } | null;
    /**
     * Esta fila no fue «presentada», pero el contrato se presentó después en OTRA corrida (forzada a
     * mano o la automática del día siguiente): cuándo y quién. `null` = sigue sin presentarse. Ausente =
     * servidor anterior al 18/10/2026.
     */
    presentadaDespues?: { fecha: string; logId: string; automatica: boolean; usuario: string; via: string } | null;
    /** El desde/hasta del contrato ("YYYY-MM-DD"; baja vacía = indeterminado). Distingue dos altas de la misma persona con la misma empleadora. */
    contrato?: { alta: string; baja: string } | null;
    /** El ciclo de su constancia HOY (`constancias_arca`, 07/11/2026). Ausente = servidor anterior. */
    ciclo?: ConstanciaArcaEnPantalla | null;
  }>;
}

/** Una constancia de ARCA como la ven las pantallas (ver `server/src/services/arca/constanciasArca.ts`). */
export interface ConstanciaArcaEnPantalla {
  clave: string;
  cuil: string;
  nombre: string;
  userProjectId: string;
  contractIndex: number;
  empresaId: string;
  empresaRazonSocial: string;
  fechaAlta: string;
  fechaBaja: string;
  presentadaEl: string | null;
  estado: EstadoConstancia;
  categoria: "pendientes" | "descargadas" | "en_firma" | "firmadas" | "revision";
  mismoDia: boolean;
  tipoConstancia: "alta" | "baja" | null;
  intentos: IntentoConstancia[];
  proximoIntentoEl: string | null;
  motivoRevision: string | null;
  documento: { codigo: string; nombre: string; path: string; carpeta: string | null; etiquetaCarpeta: string; firmada: boolean } | null;
  /** En revisión porque el documento no está en ninguna carpeta: se puede «Volver a bajar». Servidores anteriores no lo mandan. */
  noUbicado?: boolean;
  /** En revisión porque el documento apareció fuera de las carpetas del circuito (se movió): «Retomar el circuito». */
  fueraDelCircuito?: boolean;
  redescarga?: RedescargaConstancia | null;
  deducida?: boolean;
}

export interface EstadoCorridaAltas {
  hay: boolean;
  corriendo: boolean;
  tipo?: ModoAltasArca;
  empresaId?: string;
  empresaRazonSocial?: string;
  empresaCuit?: string;
  personas?: Array<{ cuil: string; nombre: string; registro?: string }>;
  total?: number;
  enSeco?: boolean;
  /** Ya se apretó el botón que presenta: «Detener» no corta. */
  irreversible?: boolean;
  /** Altas Masivas: la corrida va por tandas y «Detener» corta al terminar la que está en curso. */
  porTandas?: boolean;
  detenerPedido?: boolean;
  /** Lo que venía en la selección y no se presenta: ya presentado, o sin resultado (solo se consulta). */
  descartadas?: Array<{ cuil: string; nombre: string; motivo: "presentada" | "incierta" }>;
  /** Hechas a mano en ARCA: se adoptaron como alta externa en vez de presentarse (en seco: se adoptarían). */
  externas?: Array<{ cuil: string; nombre: string; motivo: string; enSeco: boolean }>;
  arrancadaEl?: string;
  eventos: Array<Record<string, any> & { tipo: string }>;
  /** El servidor corre en seco salvo configuración explícita (desarrollo). */
  enSecoForzado?: boolean;
  /** Otra corrida de ARCA tiene la sesión del tenant (obras sociales, nombres, altas). */
  ocupadaPor?: string | null;
}

/** Un alta temprana pendiente, como la ve «Presentaciones Automáticas A.R.C.A». */
export interface AltaPendienteArca {
  userProjectId: string;
  contractIndex: number;
  userId: string;
  /** Un server anterior no lo manda: sin él no se puede editar ni eliminar desde la cola. */
  projectId?: string;
  nombre: string;
  cuil: string;
  proyecto: string;
  cliente: string;
  tipoContrato: string;
  fechaAlta: string;
  fechaBaja: string;
  empresa: { _id: string; razonSocial: string } | null;
  /**
   * La próxima corrida automática que la presenta, ISO. Nada queda fuera de la automática (pedido del
   * 19/10/2026). Vacío si espera algo sin fecha: lo dice `desbloqueo`.
   */
  momento: string;
  /** Si espera algo (un alta activa en ARCA, su turno, una sincronización): qué la destraba. Vacío si no. */
  desbloqueo?: string;
  presentable: boolean;
  /** La baja ya pasó. Informativo: igual entra en la automática. */
  terminado?: boolean;
  /** ARCA ya lo rechazó con un motivo del padrón («ya posee una relación laboral activa»). Informativo: sigue en la cola. */
  rechazoDefinitivo?: string;
  /** Cuántas veces la automática ya la presentó y ARCA la rechazó. */
  intentos?: number;
  /** ISO del primero de esos rechazos; vacío si no hubo. */
  primerIntentoEl?: string;
  /** ISO del último rechazo; vacío si no está rechazada. Va al final de la próxima pasada (la del padrón, mañana). */
  rechazadaEl?: string;
  /** Cuántas veces se mandó a ARCA (automática o forzada, con cualquier resultado). Un server anterior no lo manda. */
  envios?: number;
  motivo: string;
  /** Trabada porque ARCA ya tiene un alta de ese día: se puede verificar en ARCA («Reverificar en ARCA»). */
  verificable?: boolean;
  /** Espera la baja de una relación activa en ARCA: se puede «Verificar en ARCA» por si el alta ya se hizo a mano. */
  verificableActiva?: boolean;
  /** Otro contrato de WeProdu ya presentado empieza el mismo día (duplicado). */
  otroContratoMismoDia?: boolean;
  /** La última verificación en ARCA, si la hubo. */
  verificacion?: VerificacionDeAlta | null;
}

export interface VerificacionDeAlta {
  el: string;
  /** `sin_alta`: se miró ARCA y el alta todavía no está (sigue esperando la baja de la activa). */
  resultado: "presentada" | "revision_manual" | "sin_alta";
  motivo: string;
  relacion?: { inicio: string; fin: string; baja?: string; modalidad?: string };
  /** `sync`: la miró la adopción de altas externas (Relaciones Laborales sincronizadas); `consulta`: ARCA en vivo. */
  origen?: "consulta" | "sync";
  /** Alta externa que no coincide: lo esperado y lo encontrado en ARCA, lado a lado. */
  esperado?: { inicio: string; fin: string; modalidad: string };
  encontradas?: Array<{ inicio: string; fin: string; modalidad: string }>;
  automatica: boolean;
  auditoriaId: string;
}

export interface VerificacionAuditada {
  _id: string;
  createdAt: string;
  cuil: string;
  nombre: string;
  empresaRazonSocial?: string;
  alta: string;
  baja: string;
  automatica: boolean;
  usuario: string;
  consulta: null | { ok: boolean; error?: string; encontrada?: boolean | null; relaciones?: Array<{ inicio: string; fin: string; baja?: string; texto?: string }> };
  decision: "presentada" | "revision_manual";
  motivo: string;
  accion: string;
  conPantalla: boolean;
}

/** El horario de las Altas Automáticas (ver `horarioAltasAutomaticas.ts` en el server). */
export interface ConfigAltasAutomaticas {
  /** Hora argentina de la corrida diaria, 0-23. */
  hora: number;
  minuto: number;
  /** Con cuánta anticipación: 0 = el mismo día del alta; N = hasta N días antes. */
  diasAntes: number;
  /** "diaria": sólo la corrida del día. "frecuente": además, la cola de pendientes cada `cadaMinutos`. */
  modo: "diaria" | "frecuente";
  cadaMinutos: number;
}

/** Todo el horario en una frase: «todos los días a las 14:00, el mismo día del alta; las pendientes, cada 30 minutos». */
export const horarioTexto = (c?: ConfigAltasAutomaticas | null): string =>
  `todos los días a las ${horaTexto(c)}, ${anticipacionTexto(c)}${c?.modo === "frecuente" ? `; las pendientes, ${frecuenciaTexto(c.cadaMinutos)}` : ""}`;

/** «cada 30 minutos» / «cada 2 horas». */
export const frecuenciaTexto = (min: number): string => (min < 60 ? `cada ${min} minutos` : min === 60 ? "cada 1 hora" : `cada ${min / 60} horas`);

/** "14:00". */
export const horaTexto = (c?: { hora: number; minuto: number } | null): string => (c ? `${String(c.hora).padStart(2, "0")}:${String(c.minuto).padStart(2, "0")}` : "14:00");

/** «el mismo día del alta» / «hasta 2 días antes del alta». */
export const anticipacionTexto = (c?: ConfigAltasAutomaticas | null): string => (!c || c.diasAntes === 0 ? "el mismo día del alta" : c.diasAntes === 1 ? "hasta 1 día antes del alta" : `hasta ${c.diasAntes} días antes del alta`);

/** El horario de la descarga automática de constancias. */
export interface ConfigDescargaConstancias {
  hora: number;
  minuto: number;
}

export interface EstadoDescargaConstancias {
  /** El barrido diario. */
  activa: boolean;
  /**
   * «Bajar constancias al presentar» (11/11/2026): cada constancia se baja apenas se presenta su alta, y
   * la corrida diaria queda como barrido. Sin dato = un servidor anterior al cambio (sólo la corrida diaria).
   */
  alPresentar?: boolean;
  config: ConfigDescargaConstancias;
  ahora: string;
  hoy: string;
  /** Tope de constancias por empleadora y por corrida. */
  maxPorEmpleadora: number;
  ultimaCorrida: null | {
    fecha: string;
    dia: string;
    // `fuera`: las que no entraron y por qué (07/11/2026): el tope, nuevas primero; reintentos esperando su fecha; en revisión.
    empresas: Array<{ empresa: string; pendientes: number; pedidas: number; listas: number; fuera?: FueraDeLaCorrida; error?: string }>;
    error?: string;
  };
}

/** Un alta presentada que espera su constancia (pantalla «A.R.C.A Descargas Automáticas»). */
export interface PendienteDeConstancia {
  userProjectId: string;
  contractIndex: number;
  userId: string;
  nombre: string;
  cuil: string;
  fechaAlta: string;
  presentadaEl: string;
  empresa: { _id: string; razonSocial: string };
  /** El ciclo de su constancia (`constancias_arca`); null si todavía no tiene fila (antes de la migración). */
  ciclo?: { clave?: string; estado: EstadoConstancia; intentos: IntentoConstancia[]; proximoIntentoEl: string | null; motivoRevision: string | null; redescarga?: RedescargaConstancia | null } | null;
}

/** Los estados de la constancia de un alta presentada (ver `server/src/services/arca/cicloConstancia.ts`). */
export type EstadoConstancia = "presentada" | "constancia_pendiente" | "constancia_descargada" | "enviada_a_firmar" | "firmada" | "archivada" | "baja_mismo_dia_ok" | "requiere_revision";
/** «Volver a bajar» pedido: cuándo, qué documento se había perdido, y si sigue en la cola. */
export interface RedescargaConstancia {
  pedidaEl: string;
  enCurso: boolean;
  codigoAnterior: string;
}
export interface IntentoConstancia {
  fecha: string;
  /** «redescarga»: la marca de «Volver a bajar»; los intentos se cuentan desde ahí. */
  resultado: "descargada" | "rechazada" | "sin_constancia" | "ambigua" | "error" | "redescarga";
  detalle?: string;
  manual?: boolean;
}
/** Una corrida de descarga de una empleadora: encadenada a una presentación, el barrido diario o pedida a mano. */
export interface CorridaDeDescarga {
  _id: string;
  origen: "encadenada" | "barrido" | "manual";
  empresaRazonSocial: string;
  arrancadaEl: string;
  terminadaEl: string;
  /** Sólo la encadenada: la presentación de la que salió. */
  presentacion?: { terminadaEl: string; automatica: boolean } | null;
  pedidas: number;
  listas: number;
  /** De ALTA (la relación seguía activa) y de BAJA (ya terminada): la medida de si el encadenamiento funciona. */
  deAlta: number;
  deBaja: number;
  items: Array<{ cuil: string; nombre: string; estado: "descargando" | "lista" | "rechazada" | "sin_constancia" | "error"; detalle?: string; tipoConstancia?: "alta" | "baja" | null }>;
  error?: string | null;
}

export interface FueraDeLaCorrida {
  nuevasPorTope: number;
  reintentosPorTope: number;
  esperandoReintento: number;
  enRevision: number;
}

export interface EstadoDescargasArca extends EstadoDescargaConstancias {
  /** ISO de la próxima descarga automática; null si está apagada. */
  proximaCorrida: string | null;
  pendientes: PendienteDeConstancia[];
  /** Validadas cuyo documento se perdió (borrado: «Volver a bajar») o se movió fuera del circuito («Retomar el circuito»). */
  noUbicadas?: ConstanciaArcaEnPantalla[];
  /** La descarga de UNA empleadora que corre ahora (o la última), con sus eventos. */
  descarga: null | { empresaId: string; empresaRazonSocial: string; total: number; corriendo: boolean; arrancadaEl: string; eventos: Array<Record<string, any> & { tipo: string }>; origen?: CorridaDeDescarga["origen"]; presentacionTerminadaEl?: string | null };
  /** Las tandas recién presentadas que esperan su turno en ARCA o se están bajando. */
  encadenadas?: Array<{ empresaId: string; empresaRazonSocial: string; estado: "en_fila" | "bajando"; presentadaEl: string; items: Array<{ userProjectId: string; contractIndex: number }> }>;
  /** El historial: las últimas corridas, la más nueva primero. */
  corridas?: CorridaDeDescarga[];
  /** El forzado en masa (varias empleadoras en fila), si lo hay. */
  forzado: null | { arrancadoEl: string; total: number; empresas: string[]; empresaActual: string; terminadas: number; listas: number; terminado: boolean; errores: string[] };
}

export interface ResumenCorridaAutomatica {
  fecha: string;
  dia: string;
  tipo?: "dia" | "cola";
  empresas: Array<{ empresa: string; enviados: number; enSeco?: boolean; error?: string }>;
  omitidos: Array<{ nombre: string; cuil: string; empresa: string; motivo: string }>;
  /** Las altas trabadas por un alta del mismo día que se verificaron en ARCA después de la corrida del día. */
  verificaciones?: Array<{ nombre: string; cuil: string; empresa: string; alta: string; resultado: "presentada" | "revision_manual" | "error"; accion: string; motivo: string }>;
  error?: string;
}

export interface EstadoPresentacionAutomatica {
  activa: boolean;
  config: ConfigAltasAutomaticas;
  /** Las frecuencias que acepta el servidor para la cola, en minutos. */
  frecuencias?: number[];
  ahora: string;
  hoy: string;
  enSeco: boolean;
  /** Cuántas veces insiste la automática con una rechazada antes de dejarla marcada (3). */
  maxIntentos?: number;
  /** El último «Forzar presentación de N»: una corrida por empleadora (y por vuelta), con cómo terminó cada una. */
  /** «Reverificar en ARCA» en curso o la última: qué filas esperan resultado. */
  verificacion?: null | { arrancadaEl: string; claves: string[]; terminada: boolean; resultados: Array<{ clave: string; nombre: string; resultado: string; motivo: string }>; error?: string };
  forzado?: null | { arrancadoEl: string; total: number; empresas: string[]; resultados: Array<{ empresa: string; enviados: number; enSeco?: boolean; error?: string }>; omitidas: Array<{ nombre: string; motivo: string }>; terminado: boolean };
  ultimaCorrida: null | ResumenCorridaAutomatica;
  /** Modo frecuente: la última pasada de la cola y cuándo es la próxima (ISO). */
  ultimaCorridaCola?: null | ResumenCorridaAutomatica;
  proximaCola?: string | null;
  contratos: AltaPendienteArca[];
}

/** Estado de la validación automática de obras sociales (ver `barridoObrasSociales.ts` en el server). */
export interface EstadoValidacionAutomaticaOS {
  activa: boolean;
  /** Apagada por entorno (`ARCA_VALIDACION_AUTOMATICA=0`): el server local. */
  apagadaPorEntorno: boolean;
  conCredenciales: boolean;
  enCola: number;
  esperandoReintento: number;
  corriendo: boolean;
  proximoBarrido: string;
  ultimaCorrida: null | { fecha: string; total: number; validadas: number; guardadas: number; errores: number; faltaron: number; motivo: string };
  /** La corrida de obras sociales en curso (o la última), y si quedó colgada. */
  corrida: null | { corriendo: boolean; automatica: boolean; arrancadaEl: string; ultimoEventoEl: string; total: number; hechas: number; colgada: boolean };
  /** Quiénes esperan validarse, con su estado. */
  pendientes: PendienteValidacionOS[];
  /** Las últimas corridas automáticas, con el resultado por persona. */
  ultimas: Array<{
    _id: string;
    fecha: string;
    empresaRazonSocial: string;
    total: number;
    validadas: number;
    guardadas: number;
    sinDeclarar: number;
    errores: number;
    faltaron: number;
    motivo: string;
    error: string;
    detalle: Array<{ cuil: string; nombre: string; rnos?: string; obraSocial?: string; error?: string; empresa?: string; contrato: ContratoDeValidacionOS | null }>;
  }>;
}

/** El contrato que se está validando, para la pantalla. */
export interface ContratoDeValidacionOS {
  tipo: string;
  alta: string;
  baja: string;
  estado: string;
  proyecto: string;
  /** La obra social que tiene hoy el contrato, por nombre; vacío si no tiene. */
  obraSocialActual: string;
}

export interface PendienteValidacionOS {
  cuil: string;
  nombre: string;
  empresaId: string;
  empresa: string;
  proyecto: string;
  fechaCarga: string;
  estado: "en_corrida" | "en_cola" | "esperando_reintento" | "pendiente";
  detalle?: string;
  contrato: ContratoDeValidacionOS | null;
}
