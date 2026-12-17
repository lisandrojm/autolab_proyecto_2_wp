import type { CobraEn, CuentaDeTercero } from "@compartido/cuentasDeTerceros";
import axios from "./axiosConfig";
import { emitUsersChanged } from "../utils/navbarEvents";

import type { AltaArcaPresentada, ContractOverviewRow, OperacionArcaPresentada } from "@compartido/arca/tiposArca";
import type { AntiguedadArcaResumen } from "@compartido/antiguedadTexto";
export type { AntiguedadArcaResumen } from "@compartido/antiguedadTexto";
export type { SinCuitDocumento, SinCuitValidacion, AltaArcaPresentada, OperacionArcaPresentada, ContractOverviewRow } from "@compartido/arca/tiposArca";

/** Una solicitud sin aprobar, tal como la lista el padrón de Contratados (`GET /users/solicitudes-pendientes`). */
export interface SolicitudPendienteDeContrato {
  _id: string;
  nombre: string;
  email: string;
  cuit: string;
  sinCuit: boolean;
  clientId: string;
  clientName: string;
  projectId: string;
  /** Todos sus proyectos, separados por coma: una solicitud puede pedir varios. */
  projectName: string;
  /** El centro de costo del primer proyecto ("" si no tiene). */
  centroCosto: string;
  nombreContrato: string;
  /** «Rol empresa»: los roles pedidos, separados por coma. */
  rolEmpresa?: string;
  desde: string;
  hasta: string;
  creadaEl: string;
  esRenovacion: boolean;
  comentarios: string;
  /** El horario pedido, como texto («18:00 - 00:00»). */
  horario?: string;
  /** Quién la cargó, para la columna «Solicitó». */
  solicitante?: { nombre: string; roles: string[] } | null;
  /** Las áreas y turnos que pidió (con la sede, si la eligió), para la columna «Área / Turno». */
  areasTurnos?: { area: string; turnos: string[]; sede?: string }[];
  /** Si entra en reemplazo de otra persona, de quién y el motivo, por nombre. */
  reemplazo?: boolean;
  reemplazaA?: string;
  motivoReemplazo?: string;
}

/* ---------- Tipos base ---------- */
type ObjectIdString = string & { readonly __objectIdBrand: unique symbol };

/** Lo que se pide, para revisar si se superpone (ver `utils/superposicionContratos.ts` en el server). */
export interface PedidoParaSuperposicion {
  desde: string;
  hasta: string;
  fechas?: string[];
  dias: number[];
  rotativos?: boolean;
  inTime: string;
  outTime: string;
  shiftIds?: string[];
}

/** Un alta de ARCA que la persona ya tiene en las fechas pedidas (ver `compartido/altaVigente.ts` del server). */
export interface ContratoEnFechas {
  proyectoNombre: string;
  desde: string;
  hasta: string;
  mensaje: string;
  liquidacion?: "jornal" | "mensual";
  empresaNombre?: string;
  nombreContrato?: string;
  modalidadContrato?: string;
  liquidacionTexto?: string;
}

/** Lo que la regla del alta vigente dice para esas fechas. */
export interface AltaEnFechas {
  /** Un alta mensual: sólo Servicios. */
  contrato: ContratoEnFechas | null;
  /** Un alta por jornada con la MISMA empresa: con ella, sólo Servicios. */
  mismaEmpleadora: ContratoEnFechas | null;
  /** Qué va a pasar, para cuando todavía no hay fechas. */
  aviso: string;
}

/** El contrato de la persona en cualquier proyecto: el vigente (primero el indeterminado) o el último. */
export interface ContratoQueRige {
  alta: string;
  baja: string | null;
  nombre: string;
  /** Con el nombre, dice de qué plantilla viene y por eso su trámite (`estadoImpositivoDelContrato`). */
  tipoContratoId: number | string | null;
  /** El número de centro de costo del proyecto; vacío si no tiene. */
  centroCosto: string;
  proyecto: string;
  vigente: boolean;
}

/** Un aviso de superposición: `horario` es el grave (misma hora, algún día en común), `fechas` el leve. */
export interface AvisoSuperposicion {
  tipo: "horario" | "fechas";
  origen: "contrato" | "solicitud";
  proyectoNombre: string;
  desde: string;
  hasta: string;
  vigente: boolean;
  sinDatos: string[];
  mensaje: string;
}

export interface TenantRef {
  _id: ObjectIdString;
  slug?: string;
  name?: string;
}

/* ---------- Tipos dominio ---------- */
export interface Contract {
  /** La identidad del contrato (etapa 2) y las marcas de ARCA, cuando el server manda el contrato entero (gestor «Todos los contratos»). */
  contratoKey?: string | null;
  estadoContrato?: string;
  altaArcaPresentada?: AltaArcaPresentada | null;
  bajaArcaPresentada?: OperacionArcaPresentada | null;
  modificacionArcaPresentada?: OperacionArcaPresentada | null;
  anulacionArcaPresentada?: OperacionArcaPresentada | null;
  fecha_alta_contrato: string;
  fecha_baja_contrato: string;
  /** De qué proyecto vino, si entró con «Agregar con contrato vigente» (copia del contrato de ese proyecto). */
  origenContrato?: { nombre_proyecto?: string; proyecto_id?: number | null; fecha_alta_contrato?: string } | null;
  /** Sólo en `lastContract` de la tabla de equipo: qué decir sobre su renovación (ver `estadoDeRenovacion` en el server). */
  renovacion?: "renovar" | "en_proceso" | "renovado" | null;
  nombre_proyecto: string;
  nombre_sede: string;
  nombre_rol_frame: string;
  nombre_contrato: string;
  sueldo_mano: number;
  observaciones?: string;
  sueldo_jornada?: number;
  cantidad_jornadas_laborales?: number;
  hora_inicio?: string;
  hora_fin?: string;
  nombre_estado_empleado?: string;
  nombre_categoria_sat?: string;
  nombre_turno?: string;
  /** Modalidad (Presencial, Remoto…). Sin dato = la por defecto de la productora. */
  modalidadId?: string | null;
  nombre_modalidad?: string;
  nombre_area?: string;
  // Numeric IDs from UserProject collection
  categoria_sat_id?: number;
  estado_id?: number;
  tipo_contrato_id?: number;
  sede_id?: number;
  rol_frame_id?: number;
  sueldo_diario_neto?: number;
  diferencia_diaria_neto?: number;
  sueldo_neto?: number;
  sueldo_bruto?: number;
  sueldo_mano_texto?: string;
  reemplazo?: boolean;
  empleado_id_reemplezado?: number;
  // Empresas (contrato / release) elegidas para este miembro
  empresaContratoId?: string;
  empresaReleaseId?: string;
  nombre_empresa_contrato?: string;
  nombre_empresa_release?: string;
  // Documento de "Alta" (ARCA o Servicios, según el Estado impositivo vinculado a la Plantilla).
  altaDocumentoUrl?: string;
  altaDocumentoNombre?: string;
  areaShiftAssignments?: {
    areaId: string | any;
    shiftIds: string[] | any[];
  }[];
}

/** Una persona en la lista de próximos cumpleaños (`GET /users/cumpleanios`). */
export interface PersonaCumple {
  userId: string;
  nombre: string;
  email: string;
  activo: boolean;
  /** "YYYY-MM-DD" de nacimiento. */
  fechaNac: string;
  /** "YYYY-MM-DD" del próximo cumpleaños (hoy incluido). */
  fecha: string;
  /** Cuántos días faltan: 0 = hoy. */
  dias: number;
  /** Los años que cumple. */
  edad: number;
  mes: number;
  dia: number;
  /** Sus proyectos, con el centro de costo y el tipo del contrato que rige en cada uno (vigente o el último). */
  proyectos: { nombre: string; centroCosto: string; contrato: string; vigente: boolean; tipoId?: string; tipo?: string }[];
}

/** Fila de la página global "Contratos" (`GET /users/contracts-overview`): usuario × proyecto, con su contrato activo. */



/**
 * Una fila de `GET /users/solicitudes-overview`: el equivalente de `ContractOverviewRow` para lo que
 * todavía no es un contrato.
 *
 * Una fila por SOLICITUD (no por solicitud × proyecto): `metadata.projectIds` es un array —se puede
 * pedir a la misma persona para varios proyectos en un solo pedido— y repetirla haría ver tres
 * solicitudes donde hay una. Por eso los proyectos vienen adentro, ya con su cliente resuelto.
 *
 * Los campos que dependen de un catálogo (rol frame, categoría, trámite) vienen CRUDOS: los resuelve
 * la pantalla contra el ABM, para que muestren el nombre que el catálogo tiene hoy y no el que tenía
 * el día en que se pidió el alta.
 */
export interface SolicitudOverviewRow {
  _id: string;
  /** Si la persona entra como reemplazo, y el motivo (id del catálogo de Novedades). */
  esReemplazo?: boolean;
  motivoReemplazoId?: string | null;
  /** El nombre de la persona a la que reemplaza (lo resuelve el server). */
  reemplazaA?: string | null;
  nombre: string;
  email: string;
  estado: "pendiente" | "aprobada" | "rechazada" | "cancelada";
  creadaEl?: string;
  /** Quién la cargó (`solicitudCreadaPor`), para la columna «Solicitó». */
  solicitante?: { nombre: string; roles: string[] } | null;
  proyectos: { _id: string; name: string; clienteId: string; clienteNombre: string; /** El código del centro de costo del proyecto ("" si no tiene). */ centroCosto?: string }[];
  roleFrameId?: any;
  rolesFrameIds?: any[] | null;
  roles_frame?: any[] | null;
  categoriaSatId?: string | null;
  tipoImpositivo?: string | null;
  /** El tipo de contrato pedido y su nombre al pedirlo (lo resuelve la pantalla contra el ABM). */
  contratoId?: string | null;
  nombreContrato?: string | null;
  startDate?: string | null;
  dueDate?: string | null;
  schedule?: string | null;
  dailyRate?: number | null;
  comentarios?: string | null;
  /** Usuario real al que corresponde, si la solicitud es para alguien que ya existe. */
  solicitudUserId?: string | null;
  /** Por qué se rechazó, para no tener que preguntarlo por afuera. */
  motivoRechazo?: string | null;
  /** Renueva un contrato por vencer (etiqueta «Renovación»). */
  esRenovacion?: boolean;
  /** A quién se valida en ARCA: la persona del contrato, la que apunta la solicitud, o ella misma. */
  personaId?: string;
  /** CUIT, «sin CUIT» y sello del nombre son de esa PERSONA, no de la solicitud de paso. */
  cuit?: string | null;
  sinCuit?: boolean;
  /** Sello de «Validar nombres en ARCA»: el nombre ya se confirmó contra el padrón. */
  nombreValidadoArcaAt?: string | null;
  /** La empleadora pedida: contra ella se valida la obra social una vez aprobada. */
  empresaContratoId?: string | null;
  /** Sólo las aprobadas: la obra social del contrato que dejó la aprobación. */
  obraSocial?: ObraSocialDeSolicitud | null;
  /** El último contrato de la persona, en cualquier proyecto (fechas YYYY-MM-DD). null = no tiene. */
  ultimoContrato?: { alta: string; baja: string | null; nombre: string; proyecto: string; estadoContrato?: string } | null;
  /** Con qué se superpone lo pedido: la foto `metadata.avisosSuperposicion` (lo mismo que muestra el detalle). */
  superposiciones?: Array<{ tipo: "horario" | "fechas"; mensaje: string }>;
}

/**
 * La obra social del contrato de una solicitud aprobada, tal como la ve la columna de Solicitudes.
 *
 * `estado` es el mismo `constatacion` de la grilla de Contratos: `afiliada` = ARCA devolvió una
 * (`rnos`), `no_figura` = ARCA no devolvió ninguna y rige la del convenio, `sin_constatar` = nadie
 * consultó. El CUIL es el de la PERSONA del contrato, que es contra quien contesta ARCA.
 */
export interface ObraSocialDeSolicitud {
  projectId: string;
  userId: string;
  contratoId: string;
  cuil: string;
  empresaContratoId: string | null;
  empresaNombre: string;
  estado: "afiliada" | "no_figura" | "sin_constatar";
  rnos: string;
  nombre: string;
  constatadaEl: string | null;
  /** La del convenio (o de la empleadora, si es excluida): lo que rige cuando ARCA no devuelve una propia. Resuelta en el server con la misma cascada que la grilla de Contratos. */
  rnosSugerido: string;
  nombreSugerida: string;
  convenioCct: string;
  /** Sin categoría no se puede validar: de ella sale el convenio, y del convenio la obra social por defecto. Un server anterior no lo manda. */
  tieneCategoria?: boolean;
  /** La que rige está entre las registradas por la empleadora ante ARCA. `null` = la empleadora no tiene el padrón extraído. */
  registrada: boolean | null;
  /** El CUIT de la empleadora: con él el Asistente la elige solo en ARCA. */
  empresaCuit: string;
}

export interface UserProjectMetadata {
  _id: string;
  projectId?: string | { _id: string; name?: string };
  nombre_proyecto: string;
  nombre_rol_frame: string;
  contracts: Contract[];
}

export interface AccesoCuenta {
  esPersona: boolean;
  propia: boolean;
  isSystem: boolean;
  tieneCuenta: boolean;
  cuenta: { email: string; activo: boolean; lastLoginAt: string | null; roles: string[] } | null;
}

export interface User {
  _id: string;
  email: string;
  tieneCuenta?: boolean;
  accesoActivo?: boolean;
  historica?: boolean;
  /** La antigüedad según ARCA (Documentos → Antigüedad ARCA), si la persona está ahí. `null` si no. */
  antiguedadArca?: AntiguedadArcaResumen | null;
  firstName?: string;
  lastName?: string;
  role?: "admin" | "user" | "manager" | "client";
  primaryRole?: string;
  areaId?: string | { _id: string; name: string };
  turnos?: (string | { _id: string; name: string })[];
  roles: {
    _id: string;
    name: string;
    description?: string;
    permissions: string[];
  }[];
  clientIds?: {
    _id: string;
    name: string;
  }[];
  projectIds?: {
    _id: string;
    name: string;
    clientId?: {
      _id: string;
      name: string;
    };
  }[];
  /** ← ahora viaja como OBJETO (no tenantId string) */
  tenant?: TenantRef;
  tenantId?: string;
  lastLoginAt?: string;
  hireDate?: string;
  extraVacationDays?: number;
  seniorityAtEndOfYear?: number;
  vacationDays?: {
    lawDays: number;
    extraDays: number;
    totalDays: number;
  };
  createdAt: string;
  updatedAt: string;
  isSystem: boolean;
  /**
   * Puede quedar a cargo de un proyecto: es lo que llena el selector de responsable. Es un atributo
   * de la persona, no de sus roles —antes era el permiso `project_responsible:eligible`, que obligaba
   * a inventarle un rol a alguien para poder elegirlo—.
   */
  isProjectResponsible?: boolean;
  externalInfo?: {
    sedes: string[];
    rolFrames: string[];
  };
  /**
   * Solicitudes de alta pendientes que corresponden a ESTA persona (las pedidas para alguien que ya
   * es usuario). Vienen del listado para poder mostrarlas dentro de su ficha en vez de como una
   * tarjeta aparte.
   */
  solicitudesPendientes?: {
    _id: string;
    proyectos: { _id: string; name: string   /** Es una solicitud de renovación de un contrato que vence. */
    esRenovacion?: boolean;
  }[];
    startDate?: string;
    dueDate?: string;
    createdAt?: string;
  }[];
  /*
    EL CONTRATO QUE RIGE, ELEGIDO EN EL SERVER (sólo en la tabla de Gestionar Equipo, `?teamTable=true`).

    Ese listado NO manda el historial: cada persona tiene 22 contratos de promedio y la tabla muestra
    uno. `lastContract` es ese uno —con la misma regla que `getContratoActivo`—, `contractCount`
    cuántos hay en total (la columna CONTRATOS) y `lastContractIndex` su posición en el array del
    UserProject, que es la que esperan editar, descargar y subir documentación.

    El historial se pide aparte, con `contratosDelProyecto`.
  */
  lastContract?: Contract | null;
  /**
   * Las dos fechas del contrato que rige HOY, con todos sus proyectos juntos (sólo en modo selector,
   * `picker`). Reemplaza a bajarse las fechas de todos los contratos de todas las personas para
   * calcularlo en el cliente. `null` = no tiene ninguno.
   */
  contratoQueRige?: ({ fecha_alta_contrato: string; fecha_baja_contrato: string; nombre_proyecto?: string } & Partial<Contract>) | null;
  contractCount?: number;
  lastContractIndex?: number;
  /** Sólo en la tabla de equipo, para quien no tiene contrato en este proyecto: el que rige en otro. */
  contratoEnOtroProyecto?: { projectId?: string | null; nombre_contrato?: string | null; nombre_proyecto?: string | null; nombre_estado_empleado?: string | null; fecha_alta_contrato?: string; fecha_baja_contrato?: string; estadoContrato?: string } | null;
  metadata?: {
    id?: number;
    projects?: UserProjectMetadata[];
    documento?: string;
    fullName?: string;
    isSolicitud?: boolean;
    /** Estado de la solicitud de alta (ciclo tipo Pedido). */
    solicitudStatus?: "pendiente" | "aprobada" | "rechazada" | "cancelada";
    /** Usuario real al que corresponde la solicitud (vacío si el alta es de alguien que no existe aún). */
    solicitudUserId?: string;
    /** La solicitud RENUEVA un contrato por vencer: se muestra con la etiqueta «Renovación». */
    esRenovacion?: boolean;
    renovacionDe?: { userProjectId?: string; fechaBajaContrato?: string; indiceContrato?: number };
    /** Con qué se superponía el alta cuando se pidió. La pone el server. */
    avisosSuperposicion?: AvisoSuperposicion[];
    roles_frame?: (string | { _id: string; name: string })[];
    activo?: boolean;
    roleFrameId?: string;
    categoriaSatId?: string;
    startDate?: string;
    dueDate?: string;
    workdaysCount?: number;
    /** Lo que dio el calendario (fechas × días fijos). Se guarda siempre; null con días rotativos. */
    workdaysCalculated?: number | null;
    /** `workdaysCount` se cargó a mano distinto del calculado. */
    workdaysOverridden?: boolean;
    /** Ver `MOTIVOS_AJUSTE_JORNADAS` en `utils/jornadas.ts`. */
    workdaysOverrideReason?: "extension_rodaje" | "jornada_caida" | "feriado_trabajado" | "franco_trabajado" | "alta_baja_parcial" | "reemplazo_parcial" | "otro" | null;
    workdaysOverrideNote?: string | null;
    schedule?: string;
    dailyRate?: number;
    isReplacement?: boolean;
    /*
      Lo que declara la solicitud de contratación de mobile, además de lo de arriba.

      `empleado_id_reemplezado` es el id numérico que usa el contrato y solo lo tienen las fichas
      sincronizadas de FRAME; `replacedUserId` es el `_id`, que existe siempre. Se guardan los dos.
    */
    /** Trámite declarado: alta temprana ante ARCA o locación de servicios. */
    tipoImpositivo?: "alta_temprana_afip" | "constancia_cuit";
    empleado_id_reemplezado?: string | number;
    replacedUserId?: string;
    /** Por qué falta quien se reemplaza. Es un tipo de novedad (`request-config`), no texto libre. */
    motivoReemplazoId?: string;
    /** Texto libre de quien pidió el alta. Opcional. */
    comentarios?: string;
    projectIds?: string[];
    rolesFrameIds?: (string | { _id: string; name: string })[];
    // Domicilio & Personal
    generoId?: number;
    tipoDocumentoId?: number;
    cuit?: string;
    /**
     * Cuándo se tomó el nombre del Padrón de ARCA como el bueno.
     *
     * Es un sello del ORGANISMO, no una revisión interna: afirma que `firstName`/`lastName` son
     * literalmente lo que ARCA tiene registrado para ese CUIT. Hoy lo ponen «Validar CUIT» y la
     * validación de obras sociales; más adelante, el alta por link y una validación masiva desde
     * Usuarios.
     */
    nombreValidadoArcaAt?: string;
    /** Declaró no tener CUIT/CUIL argentino (extranjeros). */
    sinCuit?: boolean;
    /** Los términos y condiciones que aceptó al registrarse con link: cuáles, qué versión, cuándo y desde dónde. */
    terminosAceptados?: { terminosId: string; version: number; titulo: string; aceptadoEl: string; ip?: string };
    estadoCivil?: string;
    calle?: string;
    altura?: string;
    pisoDepto?: string;
    codigoPostal?: string;
    localidad?: string;
    paisId?: number;
    nacionalidadId?: number;
    /** Argentino/a por naturalización, no nativo/a. Ver `esCuilObligatorio`. */
    nacionalizado?: boolean;
    /** País de nacimiento, solo para quien se declaró `nacionalizado`. */
    paisNacimientoId?: number;
    nivelEstudioId?: number;
    osId?: number;
    osPrepaga?: boolean;
    fechaNac?: string;
    telefono?: string;
    // Bancarios
    tipoEntidadFinanciera?: string;
    solicitaCreacionCuenta?: boolean;
    /** Con «No tengo Banco»: cuál de las situaciones es. Ver `MOTIVOS_SIN_BANCO` en utils/bancarios. */
    sinBancoMotivo?: "crear_cuenta" | "proveera_cuenta" | "otro" | null;
    sinBancoDetalle?: string | null;
    cuentaBancariaConfirmada?: boolean;
    cuentaBancariaConfirmadaAt?: string;
    solicitaCambioCuenta?: boolean;
    cambioCuentaConfirmada?: boolean;
    cambioCuentaConfirmadaAt?: string;
    bancoId?: number;
    cbu?: string;
    tipoDeCuentaBancaria?: string;
    nroDeCuentaBancaria?: string;
    aliasBancario?: string;
    /** A nombre de quién se cobra y quiénes facturan por la persona (13/12/2026, ver `compartido/cuentasDeTerceros.ts`). */
    cobraEn?: CobraEn | null;
    cuentasDeTerceros?: CuentaDeTercero[] | null;
    /** Nº de legajo en Tango. Estaba en el modelo del server pero faltaba acá. */
    numeroLegajoTango?: string;
    afiliadoAlSindicato?: boolean;
    /** `_id` del catálogo Sindicato. Solo con `afiliadoAlSindicato`; puede ser más de uno. */
    sindicatoIds?: string[];
  };
}

export interface UsersListResponse {
  users: User[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}

/** Contrato de una persona enriquecido con su proyecto, cliente y empresas (para gestionarlo cross-proyecto). */
/** Un contrato anulado de la persona (GET /users/:id/contratos-anulados). */
export interface ContratoAnuladoFila {
  contratoKey: string;
  projectId: string;
  projectName: string;
  posicion: number;
  anuladoEl: string;
  anuladoPorNombre: string;
  motivo: string;
  origen: string;
  vinculoEliminado: boolean;
  /** Era el último contrato: el vínculo quedó inactivo y la persona salió del equipo (desde el 15/12/2026). */
  vinculoInactivo?: boolean;
  contrato: { nombre_contrato: string; fecha_alta_contrato: string; fecha_baja_contrato: string; nombre_empresa_contrato: string; nombre_estado_empleado: string };
}

/** Un evento del historial de un contrato (auditoría, etapa 3). */
export interface EventoAuditoriaContrato {
  _id: string;
  el: string;
  tipo: "creado" | "modificado" | "anulado" | "quitado";
  cambios: { campo: string; antes: unknown; despues: unknown }[];
  resumen: { nombre_contrato?: string; fecha_alta_contrato?: string; fecha_baja_contrato?: string };
  motivo: string;
  nota: string;
  origen: "app" | "script" | "sistema";
  porNombre: string;
  detalle: string;
  operacion: string;
  posicion: number;
}

export interface ManagedContract {
  /** El vínculo (users_&_projects) al que pertenece el contrato: con él se nombra en las operaciones de ARCA. */
  userProjectId?: string;
  /** El vínculo está inactivo: la persona salió del equipo y el contrato es historial (no se edita ni se anula desde acá). */
  vinculoInactivo?: boolean;
  projectId: string;
  projectName: string;
  clientId: string;
  clientName: string;
  contratoEmpresas: { id: string; label: string }[];
  releaseEmpresas: { id: string; label: string }[];
  contractIndex: number;
  contract: Contract;
  /**
   * Contrato ANULADO (etapa 2b): `contract` es la lápida y esto es lo que era, quién lo anuló, cuándo y
   * por qué. Si era el último contrato, la persona salió del equipo: `vinculoInactivo` (el vínculo quedó
   * inactivo, con su lápida) o, hasta el 15/12/2026, `vinculoEliminado` (el vínculo se borró: no hay lápida).
   */
  anulado?: {
    el: string | null;
    porNombre: string;
    motivo: string;
    origen: string;
    vinculoEliminado: boolean;
    vinculoInactivo?: boolean;
    contrato: { nombre_contrato?: string; fecha_alta_contrato?: string; fecha_baja_contrato?: string; nombre_empresa_contrato?: string; nombre_estado_empleado?: string };
  };
}

/* ---------- Normalizadores ---------- */
function normalizeTenant(raw: any): TenantRef | undefined {
  // Prioridad 1: Objeto completo en raw.tenant o raw.tenantId
  const obj = raw?.tenant || (typeof raw?.tenantId === "object" ? raw.tenantId : undefined) || {};

  // Prioridad 2: ID explícito en el objeto o ID string en raw.tenantId
  const idLike = obj._id || obj.id || (typeof raw?.tenantId === "string" ? raw.tenantId : undefined);

  // Validar formato ObjectId
  if (!idLike || typeof idLike !== "string" || !/^[a-f\d]{24}$/i.test(idLike)) {
    return undefined;
  }

  // Extraer slug y name si existen en el objeto encontrado o en propiedades planas
  const slug = obj.slug || raw?.tenantSlug;
  const name = obj.name || raw?.tenantName;

  return { _id: idLike as ObjectIdString, slug, name };
}

function normalizeUser(raw: any): User {
  const firstName = raw?.firstName && String(raw.firstName).trim() !== "" ? String(raw.firstName) : undefined;
  const lastName = raw?.lastName && String(raw.lastName).trim() !== "" ? String(raw.lastName) : undefined;



  return {
    _id: String(raw?._id ?? ""),
    email: String(raw?.email ?? ""),
    firstName,
    lastName,
    role: raw?.role ?? undefined,
    primaryRole: raw?.primaryRole ?? undefined,
    roles: Array.isArray(raw?.roles)
      ? raw.roles.map((r: any) => ({
          _id: String(r?._id ?? r?.id ?? ""),
          name: String(r?.name ?? ""),
          description: r?.description ?? undefined,
          permissions: Array.isArray(r?.permissions) ? r.permissions : [],
        }))
      : [],
    clientIds: Array.isArray(raw?.clientIds)
      ? raw.clientIds.map((c: any) => {
          const id = typeof c === "string" ? c : (c?._id ?? c?.id ?? "");
          const name = typeof c === "object" ? (c?.name ?? "") : "";
          return {
            _id: String(id),
            name: String(name),
          };
        })
      : undefined,
    projectIds: Array.isArray(raw?.projectIds)
      ? raw.projectIds.map((p: any) => {
          const id = typeof p === "string" ? p : (p?._id ?? p?.id ?? "");
          const name = typeof p === "object" ? (p?.name ?? "") : "";
          let clientIdFormatted = undefined;

          if (typeof p === "object" && p?.clientId) {
            if (typeof p.clientId === "object") {
              clientIdFormatted = {
                _id: String(p.clientId._id ?? p.clientId.id ?? ""),
                name: String(p.clientId.name ?? ""),
              };
            } else if (typeof p.clientId === "string") {
              clientIdFormatted = {
                _id: String(p.clientId),
                name: "",
              };
            }
          }

          return {
            _id: String(id),
            name: String(name),
            clientId: clientIdFormatted,
          };
        })
      : undefined,
    tenant: normalizeTenant(raw),
    tenantId: raw?.tenantId ?? undefined,
    lastLoginAt: raw?.lastLoginAt ? String(raw.lastLoginAt) : undefined,
    hireDate: raw?.hireDate ? String(raw.hireDate) : undefined,
    extraVacationDays: typeof raw?.extraVacationDays === "number" ? raw.extraVacationDays : 0,
    seniorityAtEndOfYear: typeof raw?.seniorityAtEndOfYear === "number" ? raw.seniorityAtEndOfYear : undefined,
    vacationDays: raw?.vacationDays
      ? {
          lawDays: Number(raw.vacationDays.lawDays || 0),
          extraDays: Number(raw.vacationDays.extraDays || 0),
          totalDays: Number(raw.vacationDays.totalDays || 0),
        }
      : undefined,
    createdAt: String(raw?.createdAt ?? ""),
    updatedAt: String(raw?.updatedAt ?? ""),
    isSystem: !!raw?.isSystem,
    tieneCuenta: typeof raw?.tieneCuenta === "boolean" ? raw.tieneCuenta : undefined,
    accesoActivo: typeof raw?.accesoActivo === "boolean" ? raw.accesoActivo : undefined,
    historica: raw?.historica === true,
    isProjectResponsible: !!raw?.isProjectResponsible,
    externalInfo: raw?.externalInfo,
    // Los manda el listado en modo tabla de equipo; en el resto vienen `undefined` (ver el tipo).
    // `null` (no tiene contrato) es distinto de ausente (el listado no lo manda): no colapsarlos.
    lastContract: raw?.lastContract,
    contratoQueRige: raw?.contratoQueRige,
    contractCount: typeof raw?.contractCount === "number" ? raw.contractCount : undefined,
    lastContractIndex: typeof raw?.lastContractIndex === "number" ? raw.lastContractIndex : undefined,
    /*
      Quien está en el equipo sin contrato acá (el coordinador, cuyo contrato es de su proyecto de origen):
      el que rige en otro proyecto. Faltaba en esta lista y se perdía: la tabla mostraba «-» y el proyecto
      actual en vez de «Tiempo Indeterminado · PRODUCTORA» (02/12/2026).
    */
    contratoEnOtroProyecto: raw?.contratoEnOtroProyecto ?? null,
    metadata: raw?.metadata,
  };
}

/* ---------- API ---------- */
class UsersAPI {
  private getHeaders() {
    const token = localStorage.getItem("token");
    const tenantSlug = localStorage.getItem("tenantSlug");
    const tenantId = localStorage.getItem("tenantId");

    return {
      Authorization: `Bearer ${token}`,
      // Preferimos slug para scoping; si no, id
      "X-Tenant-Id": tenantSlug || tenantId || "",
      "Content-Type": "application/json",
    };
  }

  /**
   * «Seleccionar todas las páginas» de Validar nombres en ARCA: los ids de TODOS los que se pueden
   * validar con estos filtros (CUIT válido, sin el sello), sin paginar y sin la ficha.
   */
  async idsValidablesArca(params: ListadoUsuariosParams = {}): Promise<string[]> {
    const searchParams = paramsDelListado({ ...params, page: undefined, limit: undefined });
    searchParams.append("validablesArca", "true");
    const { data } = await axios.get(`/users?${searchParams.toString()}`, { headers: this.getHeaders() });
    // Un server sin este modo ignora el parámetro y contesta la página de siempre: sin `ids` no es
    // «nadie para validar», es que falta deployar el server. Se dice en vez de tildar cero.
    if (!Array.isArray(data?.ids)) throw new Error("El servidor todavía no tiene «Seleccionar todas las páginas»: falta deployar el server.");
    return data.ids;
  }

  async list(
    params: ListadoUsuariosParams = {},
  ): Promise<UsersListResponse> {
    const searchParams = paramsDelListado(params);

    const { data } = await axios.get(`/users?${searchParams.toString()}`, { headers: this.getHeaders() });

    const rows: any[] = Array.isArray(data?.users) ? data.users : Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : [];

    const users = rows.map(normalizeUser);

    const pagination = data?.pagination ?? {
      page: Number(params.page ?? 1),
      limit: Number(params.limit ?? users.length ?? 0),
      total: Number(data?.total ?? users.length ?? 0),
      pages: Number(data?.pages ?? 1),
    };

    return { users, pagination };
  }

  /**
   * Contratos activos de todos los clientes/proyectos (página global "Contratos"): una fila por
   * (usuario × proyecto), mostrando su contrato vigente/más reciente. A diferencia de `list()`, acá
   * la paginación es por fila/contrato, no por usuario.
   */
  async listContractsOverview(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      clientId?: string;
      projectId?: string;
      metadataActivo?: string;
      roleName?: string;
      /** Filtro por permiso: `permission` deja los que lo tienen, `notPermission` los que no. */
      permission?: string;
      notPermission?: string;
      vigencia?: string;
      tipoContrato?: string;
      estadoContrato?: string;
      reemplazo?: string;
      /**
       * Empleadora FIJADA en el contrato. Lo usa el contexto Empresa: un alta de ARCA pertenece a la
       * empleadora que se eligió, no a las candidatas que ofrece el proyecto.
       */
      empresaContratoId?: string;
      /** Varios estados a la vez (nombres). Lo usa Gestión de Contratos para pedirle al server solo
       *  los contratos con estado impositivo en vez de traerse el padrón entero. */
      estados?: string[];
      /** Con `estados`: todos los contratos en esos estados, sin la ventana de 90 días de las bandejas (Contratados). */
      sinVentana?: boolean;
      /** Cada contrato, en cualquier estado, no sólo el que rige. Lo usa Contratados (el padrón). */
      todosLosContratos?: boolean;
      /** Varios tipos de contrato a la vez (por nombre). Lo usa Renovaciones. */
      tiposContrato?: string[];
      /** `sistema`: sólo los contratos creados en WeProdu (Solicitudes o «Agregar miembro»). */
      origen?: "sistema";
      /** Varias personas en un pedido: filas cuyo nombre o email coincide con CUALQUIERA (sólo letras y números en cada una). */
      busquedas?: string[];
      /** Contratos por su código «ID-000123» (el del documento, un release o la constancia de alta): vuelven sólo ésos. */
      codigos?: string[];
      /** Sólo los vencidos sin renovar: sin contrato posterior, sin futuro, sin renovación pedida. */
      renovables?: boolean;
      /** Columna por la que ordena el server (ver `COLUMNAS_ORDEN` en la ruta) y su dirección. */
      sort?: string;
      dir?: "asc" | "desc";
    } = {},
  ): Promise<{ rows: ContractOverviewRow[]; total: number; page: number; totalPages: number; /** El server entendió `busquedas` (uno anterior lo ignora). */ busquedasAplicadas?: boolean; /** Ídem `codigos`. */ codigosAplicados?: boolean }> {
    const searchParams = new URLSearchParams();
    if (params.busquedas?.length) searchParams.append("busquedas", params.busquedas.join(","));
    if (params.codigos?.length) searchParams.append("codigos", params.codigos.join(","));
    if (params.page) searchParams.append("page", params.page.toString());
    if (params.limit) searchParams.append("limit", params.limit.toString());
    if (params.search) searchParams.append("search", params.search);
    if (params.clientId) searchParams.append("clientId", params.clientId);
    if (params.projectId) searchParams.append("projectId", params.projectId);
    if (params.metadataActivo) searchParams.append("metadataActivo", params.metadataActivo);
    if (params.empresaContratoId) searchParams.append("empresaContratoId", params.empresaContratoId);
    if (params.roleName) searchParams.append("roleName", params.roleName);
    if (params.permission) searchParams.append("permission", params.permission);
    if (params.notPermission) searchParams.append("notPermission", params.notPermission);
    if (params.vigencia) searchParams.append("vigencia", params.vigencia);
    if (params.tipoContrato) searchParams.append("tipoContrato", params.tipoContrato);
    if (params.estadoContrato) searchParams.append("estadoContrato", params.estadoContrato);
    if (params.reemplazo) searchParams.append("reemplazo", params.reemplazo);
    if (params.estados?.length) searchParams.append("estados", params.estados.join(","));
    if (params.sinVentana) searchParams.append("sinVentana", "true");
    if (params.todosLosContratos) searchParams.append("todosLosContratos", "true");
    if (params.origen) searchParams.append("origen", params.origen);
    if (params.renovables) searchParams.append("renovables", "true");
    for (const t of params.tiposContrato || []) searchParams.append("tiposContrato", t);
    if (params.sort) {
      searchParams.append("sort", params.sort);
      searchParams.append("dir", params.dir || "asc");
    }

    const { data } = await axios.get(`/users/contracts-overview?${searchParams.toString()}`, { headers: this.getHeaders() });
    return {
      busquedasAplicadas: !!data?.busquedasAplicadas,
      codigosAplicados: !!data?.codigosAplicados,
      rows: Array.isArray(data?.rows) ? data.rows : [],
      total: Number(data?.total ?? 0),
      page: Number(data?.page ?? 1),
      totalPages: Number(data?.totalPages ?? 1),
    };
  }

  /** Las solicitudes que todavía no son un contrato, para el padrón de Contratados. */
  async listSolicitudesPendientes(params: { clientId?: string; projectId?: string } = {}): Promise<SolicitudPendienteDeContrato[]> {
    const sp = new URLSearchParams();
    if (params.clientId) sp.append("clientId", params.clientId);
    if (params.projectId) sp.append("projectId", params.projectId);
    const { data } = await axios.get(`/users/solicitudes-pendientes?${sp.toString()}`, { headers: this.getHeaders() });
    return Array.isArray(data?.solicitudes) ? data.solicitudes : [];
  }

  async get(id: string): Promise<User> {
    const { data } = await axios.get(`/users/${id}`, { headers: this.getHeaders() });
    return normalizeUser(data);
  }

  async create(data: { email: string; password: string; firstName?: string; lastName?: string; roles?: string[]; isProjectResponsible?: boolean; hireDate?: string; extraVacationDays?: number; clientIds?: string[]; projectIds?: string[]; metadata?: any }): Promise<User> {
    const { data: created } = await axios.post(`/users`, data, { headers: this.getHeaders() });
    const user = normalizeUser(created);
    emitUsersChanged("create", user._id);
    return user;
  }

  /** Genera un token de invitación y devuelve la URL pública de registro. */
  async generateRegistroLink(clientId?: string): Promise<string> {
    const { data } = await axios.post(`/auth/registro-link`, { clientId }, { headers: this.getHeaders() });
    return `${window.location.origin}/registro?token=${data.token}`;
  }

  async update(
    id: string,
    data: {
      email?: string;
      firstName?: string;
      lastName?: string;
      roles?: string[];
      isProjectResponsible?: boolean;
      hireDate?: string;
      clientIds?: string[];
      projectIds?: string[];
    },
  ): Promise<User> {
    const { data: updated } = await axios.patch(`/users/${id}`, data, { headers: this.getHeaders() });
    const user = normalizeUser(updated);
    emitUsersChanged("update", user._id);
    return user;
  }

  /**
   * Le suma oficios (roles empresa) a la ficha de una persona, sin tocar el resto de la ficha.
   *
   * Lo usan la solicitud del móvil y el wizard de Configurar Miembro: cuando se contrata a alguien
   * puede aparecer que además hace otra cosa, y eso es un dato de la persona, no del contrato.
   * Sólo agrega; quitar se hace desde Usuarios.
   */
  async agregarRolesFrame(id: string, roleFrameIds: string[]): Promise<void> {
    if (roleFrameIds.length === 0) return;
    await axios.post(`/users/${id}/roles-frame`, { roleFrameIds }, { headers: this.getHeaders() });
    emitUsersChanged("update", id);
  }

  async updatePassword(id: string, password: string): Promise<void> {
    await axios.patch(`/users/${id}/password`, { password }, { headers: this.getHeaders() });
  }

  async acceso(id: string): Promise<AccesoCuenta> {
    const { data } = await axios.get(`/users/${id}/acceso`, { headers: this.getHeaders() });
    return data;
  }

  async habilitarAcceso(id: string, datos: { email?: string; password?: string }): Promise<void> {
    await axios.post(`/users/${id}/acceso`, datos, { headers: this.getHeaders() });
    emitUsersChanged("update", id);
  }

  async cortarAcceso(id: string): Promise<void> {
    await axios.delete(`/users/${id}/acceso`, { headers: this.getHeaders() });
    emitUsersChanged("update", id);
  }

  /** Confirma que la cuenta bancaria fue creada y los datos cargados (plataforma + banco). */
  async confirmarCuentaBancaria(id: string): Promise<User> {
    const { data: updated } = await axios.patch(`/users/${id}/confirmar-cuenta-bancaria`, {}, { headers: this.getHeaders() });
    const user = normalizeUser(updated);
    emitUsersChanged("update", user._id);
    return user;
  }

  /** Confirma que el cambio de datos bancarios solicitado fue aplicado en el banco/FRAME. */
  async confirmarCambioCuenta(id: string): Promise<User> {
    const { data: updated } = await axios.patch(`/users/${id}/confirmar-cambio-cuenta`, {}, { headers: this.getHeaders() });
    const user = normalizeUser(updated);
    emitUsersChanged("update", user._id);
    return user;
  }

  async remove(id: string): Promise<void> {
    await axios.delete(`/users/${id}`, { headers: this.getHeaders() });
    emitUsersChanged("delete", id);
  }

  async getDirectory(params?: { status?: "active" | "inactive" | "all" }): Promise<User[]> {
    const queryParams = params?.status ? `?status=${params.status}` : "";
    const { data } = await axios.get(`/users/directory${queryParams}`, { headers: this.getHeaders() });
    return Array.isArray(data) ? data.map(normalizeUser) : [];
  }



  /** Lo mismo que `contratosDelProyecto` más el alta temprana de ARCA de cada contrato, por índice (03/12/2026). */
  async contratosYAltasDelProyecto(userId: string, projectId: string): Promise<{ contracts: Contract[]; altasArca: Record<number, AltaArcaDelContrato> }> {
    const { data } = await axios.get(`/users/${userId}/contracts`, { params: { projectId }, headers: this.getHeaders() });
    return { contracts: Array.isArray(data?.contracts) ? data.contracts : [], altasArca: data?.altasArca && typeof data.altasArca === "object" ? data.altasArca : {} };
  }

  /**
   * El historial de contratos de una persona EN UN PROYECTO, en el orden de la base.
   *
   * La tabla de Gestionar Equipo dejó de traerlo (mandaba los de las 25 filas para mostrar uno de
   * cada una); esto lo pide el modal de contratos cuando se abre el historial, para una sola persona.
   * El orden importa: la posición en el array es la que usan editar, descargar y subir el alta.
   */
  async contratosDelProyecto(userId: string, projectId: string): Promise<Contract[]> {
    const { data } = await axios.get(`/users/${userId}/contracts`, { params: { projectId }, headers: this.getHeaders() });
    return Array.isArray(data?.contracts) ? data.contracts : [];
  }

  /**
   * Cuánta gente tiene cada rol empresa, para el filtro por rol del buscador de personas.
   *
   * Lo cuenta el server con una agregación: antes se contaba en el cliente recorriendo la lista
   * completa de personas, que es justamente lo que el buscador dejó de bajarse.
   */
  /** Los próximos cumpleaños (pestaña «Cumpleaños» de Usuarios), ya ordenados por cuántos días faltan. */
  async cumpleanios(todos = false): Promise<{ hoy: string; personas: PersonaCumple[] }> {
    const { data } = await axios.get(`/users/cumpleanios${todos ? "?todos=true" : ""}`, { headers: this.getHeaders() });
    return { hoy: String(data?.hoy || ""), personas: Array.isArray(data?.personas) ? data.personas : [] };
  }

  async rolesFrameCounts(): Promise<{ name: string; count: number }[]> {
    const { data } = await axios.get(`/users/roles-frame-counts`, { headers: this.getHeaders() });
    return Array.isArray(data) ? data : [];
  }

  /** El historial de un contrato: cada cambio, quién y cuándo (por su clave, no por su posición). */
  async auditoriaDeContrato(userId: string, contratoKey: string): Promise<EventoAuditoriaContrato[]> {
    const { data } = await axios.get(`/users/${userId}/contratos/${contratoKey}/auditoria`, { headers: this.getHeaders() });
    return Array.isArray(data) ? data : [];
  }

  /** Todos los contratos de una persona (cross-proyecto/cliente), enriquecidos para gestionarlos. */
  async getAllContracts(userId: string): Promise<ManagedContract[]> {
    const { data } = await axios.get(`/users/${userId}/all-contracts`, { headers: this.getHeaders() });
    return Array.isArray(data) ? data : [];
  }

  /** Los contratos anulados de la persona: qué eran, quién los anuló, cuándo y por qué. */
  async contratosAnulados(userId: string): Promise<ContratoAnuladoFila[]> {
    const { data } = await axios.get(`/users/${userId}/contratos-anulados`, { headers: this.getHeaders() });
    return Array.isArray(data) ? data : [];
  }

  /** Cuántas solicitudes pendientes tiene un proyecto (el badge de Gestionar Equipo). */
  async contarSolicitudesPendientesDelProyecto(projectId: string): Promise<number> {
    const { data } = await axios.get(`/users/solicitudes-pendientes/conteo`, { headers: this.getHeaders(), params: { projectId } });
    return Number(data?.pendientes) || 0;
  }

  /** Trae las solicitudes de alta en CUALQUIER estado (pendiente/aprobada/rechazada/cancelada). */
  async listSolicitudes(): Promise<User[]> {
    const { data } = await axios.get(`/users?solicitudAny=true&limit=500`, { headers: this.getHeaders() });
    const rows: any[] = Array.isArray(data?.users) ? data.users : Array.isArray(data) ? data : [];
    return rows.map(normalizeUser);
  }

  /**
   * Listado GLOBAL de solicitudes, con filtros y paginado en el server (el equivalente de
   * `contracts-overview` para lo que todavía no es un contrato).
   *
   * `listSolicitudes` de arriba sigue existiendo para la pestaña de un proyecto, que necesita el
   * `User` completo para pasárselo al wizard de aprobación. Acá vuelven filas ya armadas: una por
   * solicitud, con sus proyectos y clientes resueltos.
   */
  /** Quiénes cargaron alguna solicitud (opciones del filtro «Solicitó» de Solicitudes). */
  async listSolicitantesDeSolicitudes(estado?: string): Promise<{ _id: string; nombre: string }[]> {
    const { data } = await axios.get(`/users/solicitudes-overview/solicitantes${estado ? `?estado=${encodeURIComponent(estado)}` : ""}`, { headers: this.getHeaders() });
    return Array.isArray(data) ? data : [];
  }

  async listSolicitudesOverview(params: { search?: string; estado?: string; clientId?: string; projectId?: string; solicitadoPor?: string; orden?: "antiguas" | "recientes" | "aprobadas" | "desde" | "desde_desc"; page?: number; limit?: number } = {}): Promise<{ rows: SolicitudOverviewRow[]; total: number; page: number; totalPages: number }> {
    const sp = new URLSearchParams();
    if (params.search) sp.append("search", params.search);
    if (params.estado) sp.append("estado", params.estado);
    if (params.clientId) sp.append("clientId", params.clientId);
    if (params.projectId) sp.append("projectId", params.projectId);
    if (params.solicitadoPor) sp.append("solicitadoPor", params.solicitadoPor);
    if (params.orden && params.orden !== "recientes") sp.append("orden", params.orden);
    sp.append("page", String(params.page ?? 1));
    sp.append("limit", String(params.limit ?? 25));
    const { data } = await axios.get(`/users/solicitudes-overview?${sp.toString()}`, { headers: this.getHeaders() });
    return {
      rows: Array.isArray(data?.rows) ? data.rows : [],
      total: Number(data?.total ?? 0),
      page: Number(data?.page ?? 1),
      totalPages: Number(data?.totalPages ?? 1),
    };
  }

  /**
   * LA BANDEJA DE TRABAJO DE CONTRATACIÓN: cuántas solicitudes esperan una decisión y cuántos
   * contratos esperan su trámite impositivo. Son los números del menú (ver `Navbar`).
   *
   * Cada uno con su permiso del lado del server, así que van por separado y quien no tenga uno de
   * los dos recibe 403 en ése y el otro se muestra igual.
   */
  async contarSolicitudesPendientes(): Promise<number> {
    const { data } = await axios.get("/users/solicitudes-pendientes/count", { headers: this.getHeaders() });
    return Number(data?.count) || 0;
  }

  /** Los números de las bandejas de Contratación que viven en la base (menú lateral), con el corte de la pantalla. */
  async contadoresDeContratacion(): Promise<{ alta: number; cuit: number; sinCuit: number; generarDocumentos: number }> {
    const { data } = await axios.get("/users/contratacion/contadores", { headers: this.getHeaders() });
    return { alta: Number(data?.alta) || 0, cuit: Number(data?.cuit) || 0, sinCuit: Number(data?.sinCuit) || 0, generarDocumentos: Number(data?.generarDocumentos) || 0 };
  }

  async contarContratosPendientes(): Promise<number> {
    const { data } = await axios.get("/users/contratos-pendientes/count", { headers: this.getHeaders() });
    return Number(data?.count) || 0;
  }

  /**
   * ¿Lo que se está pidiendo se superpone con lo que la persona ya tiene? Contratos en cualquier
   * proyecto (también el mismo) y otras solicitudes pendientes. Son avisos, no frenan nada.
   * `excluirSolicitudId`: al editar, la solicitud no se cuenta a sí misma.
   */
  async contratoQueRige(userId: string): Promise<ContratoQueRige | null> {
    const { data } = await axios.get(`/users/${userId}/contrato-que-rige`, { headers: this.getHeaders() });
    return data?.contrato || null;
  }

  async contratoEnFechas(userId: string, periodo: { desde: string; hasta: string; fechas?: string[]; empresaId?: string; excluir?: { projectId: string; contractIndex?: number | null } }): Promise<AltaEnFechas> {
    const { data } = await axios.post(`/users/contrato-en-fechas`, { userId, ...periodo }, { headers: this.getHeaders() });
    return { contrato: data?.contrato || null, mismaEmpleadora: data?.mismaEmpleadora || null, aviso: data?.aviso || "" };
  }

  async superposiciones(userId: string, pedido: PedidoParaSuperposicion, excluirSolicitudId?: string): Promise<AvisoSuperposicion[]> {
    const { data } = await axios.post(`/users/superposiciones`, { userId, pedido, excluirSolicitudId }, { headers: this.getHeaders() });
    return Array.isArray(data?.superposiciones) ? data.superposiciones : [];
  }

  /**
   * Cambia el estado de una solicitud SIN borrarla. "pendiente" deshace un rechazo/cancelación.
   *
   * El `motivo` es el del rechazo: se guarda con la solicitud para que quien la pidió sepa qué
   * corregir. Volver a "pendiente" lo borra, así no queda colgada una objeción que ya no rige.
   */
  async setSolicitudStatus(id: string, status: "rechazada" | "cancelada" | "pendiente", motivo?: string): Promise<User> {
    const { data } = await axios.patch(`/users/${id}/solicitud-status`, { status, motivo }, { headers: this.getHeaders() });
    const user = normalizeUser(data);
    emitUsersChanged("update", id);
    return user;
  }

  async approveSolicitud(id: string, approvalData: {
    email: string;
    password: string;
    sueldo_jornada: number;
    sueldo_mano: number;
    nombre_contrato: string;
    nombre_sede: string;
    observaciones?: string;
  }): Promise<User> {
    const { data } = await axios.put(`/users/${id}/approve-solicitud`, approvalData, { headers: this.getHeaders() });
    const user = normalizeUser(data);
    emitUsersChanged("update", user._id);
    return user;
  }

  /**
   * BORRA la solicitud (no la persona). Una aprobada sólo desde el panel, y se lleva con ella el
   * contrato que creó al aprobarse: `contrato` dice cuál se borró, o que no se encontró.
   *
   * Va a `/users/:id/solicitud` y no a `/users/:id`: ese borra personas y pide permiso de
   * administración. Este además deshace lo que la solicitud dejó —la decisión de renovación, que si no
   * deja el contrato fuera de «Por vencer» esperando un pedido que ya no existe, y sus avisos— y lo
   * puede usar quien la pidió desde la app.
   */
  async eliminarSolicitud(id: string): Promise<ResultadoEliminarSolicitud> {
    const { data } = await axios.delete(`/users/${id}/solicitud`, { headers: this.getHeaders() });
    emitUsersChanged("delete", id);
    return data || {};
  }

  /**
   * Dónde está el contrato que creó una solicitud APROBADA, para abrirlo y corregirlo. Si no se
   * encuentra, el server contesta 404 con el motivo.
   */
  async contratoDeSolicitud(id: string): Promise<{ projectId: string; userId: string; contractIndex: number }> {
    const { data } = await axios.get(`/users/${id}/solicitud/contrato`, { headers: this.getHeaders() });
    return data;
  }
}

/** Qué pasó con el contrato al eliminar una solicitud APROBADA. Sin `contrato`: no era una aprobada. */
export interface ResultadoEliminarSolicitud {
  contrato?: { borrado: boolean; proyecto?: string; desde?: string; hasta?: string };
}

export type ListadoUsuariosParams = {
    page?: number;
    limit?: number;
    email?: string;
    areaId?: string;
    clientId?: string;
    projectId?: string;
    metadataActivo?: string;
    isSolicitud?: string;
    /** Sólo solicitudes de alta, en CUALQUIER estado (pendiente/aprobada/rechazada/cancelada). */
    solicitudAny?: string;
    /** Con `solicitudAny`: sólo las que cargó quien consulta (`metadata.solicitudCreadaPor`). Es lo que pide el historial del móvil. */
    creadasPorMi?: string;
    /** Nombre del rol (separadores flexibles), ej. "Administración". Filtra server-side. */
    roleName?: string;
    /*
      Filtro por PERMISO, que reemplaza al filtro por los dos roles Mobile que ya no existen.
      `permission` deja los que lo tienen; `notPermission`, los que no. Se resuelven server-side
      porque el cliente no puede listar /roles sin `admin_roles:view`.
    */
    permission?: string;
    notPermission?: string;
    /* Filtros del equipo de un proyecto (requieren `projectId`): se resuelven sobre el último
       contrato del miembro / su área-turno, para que la paginación sea correlativa. */
    vigencia?: string; // "vigente" | "novigente"
    tipoContrato?: string; // nombre_contrato
    estadoContrato?: string; // etiqueta del estado
    areaTurno?: string; // "__none__" | "areaId::shiftId"
    reemplazo?: string; // "con" | "sin"
    lightweight?: boolean;
    /**
     * Modo selector: nombre, mail, documento y con qué rol empresa figura en sus proyectos. Es lo
     * que necesita un buscador de personas, sin la ficha entera de cada una.
     */
    picker?: boolean;
    /** Filtro por rol empresa (uno o varios, separados por coma). Mira el vínculo, sus contratos y la ficha. */
    rolFrame?: string;
    /** Personas puntuales por _id (separados por coma): para resolver a alguien que no está en la página. */
    ids?: string;
    slimProjects?: boolean;
    /** El contrato que rige de cada persona, entero, en `contratoQueRige` (para copiarlo a otro proyecto). */
    conContrato?: boolean;
    /**
     * Modo tabla de equipo (requiere `projectId`): trae sólo la entrada de ESE proyecto y, de sus
     * contratos, los campos que la tabla muestra. Suma `metadata.jornadasTotales` y
     * `metadata.contratosTotales`, calculados en el server sobre todos los proyectos de la persona.
     */
    teamTable?: boolean;
    /** Columna de orden: "name" | "email" | "cuit" | "documento" | "estado" | "contratos" | "roles". */
    sort?: string;
    /** Dirección del orden. Por defecto "asc". */
    order?: "asc" | "desc";
  };

/** Los filtros del listado como query string: los usan `list` e `idsValidablesArca`, que tienen que filtrar igual. */
function paramsDelListado(params: ListadoUsuariosParams): URLSearchParams {
  const searchParams = new URLSearchParams();

  if (params.sort) searchParams.append("sort", params.sort);
  if (params.order) searchParams.append("order", params.order);
  if (params.page) searchParams.append("page", params.page.toString());
  if (params.limit) searchParams.append("limit", params.limit.toString());
  if (params.email) searchParams.append("email", params.email);
  if (params.areaId) searchParams.append("areaId", params.areaId);
  if (params.clientId) searchParams.append("clientId", params.clientId);
  if (params.projectId) searchParams.append("projectId", params.projectId);
  if (params.metadataActivo) searchParams.append("metadataActivo", params.metadataActivo);
  if (params.isSolicitud) searchParams.append("isSolicitud", params.isSolicitud);
  if (params.solicitudAny) searchParams.append("solicitudAny", params.solicitudAny);
  if (params.creadasPorMi) searchParams.append("creadasPorMi", params.creadasPorMi);
  if (params.roleName) searchParams.append("roleName", params.roleName);
  if (params.vigencia) searchParams.append("vigencia", params.vigencia);
  if (params.tipoContrato) searchParams.append("tipoContrato", params.tipoContrato);
  if (params.estadoContrato) searchParams.append("estadoContrato", params.estadoContrato);
  if (params.areaTurno) searchParams.append("areaTurno", params.areaTurno);
  if (params.reemplazo) searchParams.append("reemplazo", params.reemplazo);
  if (params.permission) searchParams.append("permission", params.permission);
  if (params.notPermission) searchParams.append("notPermission", params.notPermission);
  if (params.lightweight) searchParams.append("lightweight", "true");
  if (params.picker) searchParams.append("picker", "true");
  if (params.rolFrame) searchParams.append("rolFrame", params.rolFrame);
  if (params.ids) searchParams.append("ids", params.ids);
  if (params.slimProjects) searchParams.append("slimProjects", "true");
  if (params.conContrato) searchParams.append("conContrato", "true");
  if (params.teamTable) searchParams.append("teamTable", "true");
  return searchParams;
}

export const usersAPI = new UsersAPI();


/** El alta temprana de ARCA de un contrato, según el ciclo de constancias: dónde está hoy el PDF y en qué estado. */
export interface AltaArcaDelContrato {
  estado: string;
  presentadaEl: string | null;
  documento: { codigo: string; nombre: string; path: string; carpeta: string | null; etiquetaCarpeta: string; firmada: boolean } | null;
}
