import axios from "./axiosConfig";
import type { Alerta, EstadoDelTurno, EstadoInvitacion, EstadoVisible, PoblacionPorTipo, Tramo, TurnoDeEleccion } from "@compartido/vacaciones/campania";

/**
 * CAMPAÑA DE GOCE DE VACACIONES: `/api/v1/campanias-vacaciones` (ver `routes/campaniasVacaciones.ts` en el
 * server). Las reglas (validar una propuesta, alertas de plazo) son las de `@compartido/vacaciones/campania`.
 */

export type { Alerta, EstadoInvitacion, EstadoVisible, Tramo };

export interface Campania {
  _id: string;
  anio: number;
  nombre: string;
  ventanaDesde: string;
  ventanaHasta: string;
  plazoParaDefinirDias: number;
  avisoMinimoDias: number;
  minDiasPorTramo: number;
  /** En qué días de la semana puede empezar un tramo (0 = domingo). Vacío = cualquier día. */
  diasDeInicio?: number[];
  /** Con cuántos días de anticipación pide la persona (0 = desde mañana); null = la de la configuración (campañas viejas). */
  anticipacionPersonaDias?: number | null;
  fechaLimite?: string | null;
  /** Los tipos del catálogo que invita (vacío = todos los habilitados). Se elige en borrador. */
  tiposContratoInvitar?: string[];
  /** Los nombres de esos tipos (lo manda el tablero). */
  tiposInvitados?: string[];
  /** Lo que se usó al lanzar: los tipos que entraron y cuántas personas con días quedaron afuera. */
  /** `id`: el tipo del catálogo (en las lanzadas antes del 23/11/2026, el número de FRAME). */
  lanzamiento?: { todosLosTipos: boolean; tipos: { id: string | number; nombre: string; invitadas: number }[]; excluidas: Excluidas } | null;
  estado: "borrador" | "lanzada" | "cerrada";
  lanzadaAt?: string;
  cerradaAt?: string;
  createdAt: string;
  invitaciones?: { total: number; resueltas: number };
}

/** Lo que hace (o haría, en seco) cambiar los tipos de contrato de una campaña lanzada. */
export interface CambioDeTipos {
  tiposContratoInvitar: string[];
  tipos?: string[];
  retirar?: number;
  retirarPorMotivo?: Partial<Record<"tipo_deshabilitado" | "tipo_no_incluido" | "sin_contrato_vigente", number>>;
  vuelven?: number;
  invitar?: number;
  conservan?: number;
  quedan?: number;
  aplicado: boolean;
}

export interface Excluidas {
  tipoDeshabilitado: number;
  tipoNoIncluido: number;
  sinContrato: number;
}

/** La vista previa del borrador: la gente con días por tipo de contrato, los tipos sin vacaciones y la selección guardada. */
export interface VistaPreviaDeInvitacion extends PoblacionPorTipo {
  deshabilitados: string[];
  tiposContratoInvitar: string[];
}

export interface VacacionDeTramo {
  _id: string;
  status: string;
  startDate: string;
  endDate: string;
  daysRequested: number;
  pdfPreAprobacionUrl?: string;
  requiresSignature?: boolean;
  signatureStatus?: string;
}

export interface Invitacion {
  _id: string;
  campaniaId: string;
  userId: string;
  nombre: string;
  diasDisponibles: number;
  diasCorridos: boolean;
  /** «Elige libre» (10/12/2026): cualquier día de inicio, con los módulos de la campaña, sólo para esta persona. */
  eleccionLibre?: boolean;
  fechaLimite: string;
  estado: EstadoInvitacion;
  estadoVisible: EstadoVisible;
  etiquetaEstado: string;
  invitadoAt?: string;
  acuseInvitacionAt?: string | null;
  propuestaAt?: string | null;
  tramos: (Tramo & { dias: number; vacationId?: string; vacacion?: VacacionDeTramo | null })[];
  rechazo?: { motivo?: string; at: string } | null;
  asignacion?: { desde: string; hasta: string; dias: number; sugeridaAt?: string; confirmadaAt?: string; vacationId?: string; problema?: string | null } | null;
  vacacionAsignada?: VacacionDeTramo | null;
  notificacion?: { enviadaAt: string; texto: string; pdfUrls: string[] } | null;
  acuseOtorgamientoAt?: string | null;
  historial: { accion: string; porUserId?: string | null; at: string; detalle?: string }[];
  recordatorios: { at: string; automatico: boolean }[];
  /** Su turno para elegir por antigüedad (reglas de solapamiento con orden). Vacío = elige cuando quiere. */
  turnos?: TurnoDeEleccion[];
  /** El tipo de su contrato vigente en la empresa de cómputo, hoy; null = sin contrato vigente en WeProdu. */
  tipoContrato?: { id: string; nombre: string; empresa: string } | null;
  /**
   * El contrato que se VE (el que rige en cualquier proyecto: el vigente o, sin vigentes, el último), con si está
   * vigente. null = no tiene ningún contrato en WeProdu. La campaña decide con `tipoContrato`, no con éste.
   */
  contrato?: { nombre: string; proyecto: string; empresa: string; alta: string; baja: string; vigente: boolean } | null;
  /** Los proyectos a los que está asignada, con el código del centro de costo, y sus clientes. */
  proyectos?: { nombre: string; centroCosto: string; cliente: string }[];
  clientes?: string[];
  /** Sus roles empresa (los de la ficha). */
  roles?: string[];
  /** Su CUIT (el de la ficha), sin formato; vacío si no está cargado. */
  cuit?: string;
  /** De qué se componen sus días hoy (llega aparte del tablero, con el tipo de contrato). */
  dias?: ComposicionDeDias;
  /** Área, turno, supervisor/es y coordinador en cada proyecto con contrato vigente (llega aparte del tablero). */
  equipo?: EquipoDeLaPersona[];
  alertas: Alerta[];
}

/** De qué se componen los días de la persona: ley (de la empresa de cómputo) + Días Extra + beneficio + arrastre. */
export interface ComposicionDeDias {
  ley: number;
  empresa: string;
  extra: number;
  beneficio: number;
  arrastre: number;
  total: number;
  tomados: number;
  pendientes: number;
  disponibles: number;
  ajusteManual: boolean;
}

/** Una combinación área × turno de la persona en un proyecto, con quién la supervisa y quién coordina el proyecto. */
export interface EquipoDeLaPersona {
  proyecto: string;
  area: string;
  /** La sede de la fila del área (la fila sin sede se nombra con la principal del proyecto), o "". */
  sede: string;
  /** El área tiene varias sedes y la persona no está en ninguna («falta sede»). */
  faltaSede?: boolean;
  turno: string;
  /** «06:00 - 12:00», o "". */
  horario: string;
  supervisores: string[];
  coordinador: string;
}

export interface Tablero {
  campania: Campania;
  invitaciones: Invitacion[];
  conteos: Partial<Record<EstadoVisible, number>>;
  alertas: Alerta[];
  hoy: string;
  /** Otra campaña ya lanzada en la temporada: un borrador no se puede lanzar mientras tanto (07/12/2026). */
  otraLanzada?: { _id: string; nombre: string } | null;
}

/** Lo que ve la persona en «Elegí tus vacaciones». */
export interface MiInvitacion {
  invitacion: Omit<Invitacion, "estadoVisible" | "etiquetaEstado" | "alertas" | "historial">;
  campania: { _id: string; nombre: string; anio: number; ventanaDesde: string; ventanaHasta: string; avisoMinimoDias: number; minDiasPorTramo: number; diasDeInicio?: number[]; /** Feriados de la ventana (YYYY-MM-DD): un inicio que cae feriado pasa al día hábil siguiente. */ feriados?: string[]; /** Anticipación para lo que elige la persona (0 = desde mañana). */ anticipacionDias?: number; fechaLimite: string };
  estadoVisible: EstadoVisible;
  diasDisponibles: number;
  diasParaLaFechaLimite: number;
  puedeProponer: boolean;
  /** Si tiene que esperar su turno (eligen primero las más antiguas de su rol): desde cuándo y cuántas tiene adelante. */
  turno?: EstadoDelTurno | null;
  primerInicioPosible: string;
  /** Los niveles que revisan su propuesta antes de RR.HH., según su lugar en la jerarquía; null si el server no lo sabe. */
  revisan?: ("supervisor" | "coordinador")[] | null;
  vacaciones: VacacionDeTramo[];
  pendienteDeAccion: boolean;
  hoy: string;
}

const BASE = "/campanias-vacaciones";

class CampaniasVacacionesAPI {
  async listar(): Promise<Campania[]> {
    const { data } = await axios.get(BASE);
    return data;
  }
  /** Un borrador nuevo; con `copiarDe`, con los parámetros de esa campaña en vez de los de la configuración (07/12/2026). */
  async crear(nombre?: string, copiarDe?: string | null): Promise<{ campania: Campania; alertas: Alerta[] }> {
    const { data } = await axios.post(BASE, { nombre, copiarDe: copiarDe || undefined });
    return data;
  }
  /** El tipo de contrato que cuenta para la campaña de cada invitada (aparte del tablero: es lo lento; el server lo guarda 10 min). */
  async tiposDeContrato(id: string): Promise<{ tipos: Record<string, { id: string; nombre: string; empresa: string } | null>; dias?: Record<string, ComposicionDeDias> }> {
    const { data } = await axios.get(`${BASE}/${id}/tipos-de-contrato`, { timeout: 3 * 60 * 1000 });
    return data;
  }
  /** Área, turno, supervisor y coordinador de cada invitada (aparte del tablero). */
  async equipo(id: string): Promise<{ equipo: Record<string, EquipoDeLaPersona[]> }> {
    const { data } = await axios.get(`${BASE}/${id}/equipo`, { timeout: 2 * 60 * 1000 });
    return data;
  }
  async tablero(id: string): Promise<Tablero> {
    const { data } = await axios.get(`${BASE}/${id}`);
    return data;
  }
  async lanzar(id: string, tiposContratoInvitar?: string[]): Promise<{ invitadas: number; excluidas?: Excluidas; alertas: Alerta[] }> {
    const { data } = await axios.post(`${BASE}/${id}/lanzar`, tiposContratoInvitar ? { tiposContratoInvitar } : {});
    return data;
  }
  async vistaPrevia(id: string): Promise<VistaPreviaDeInvitacion> {
    const { data } = await axios.get(`${BASE}/${id}/vista-previa`);
    return data;
  }
  async guardarTiposContrato(id: string, tiposContratoInvitar: string[]): Promise<{ tiposContratoInvitar: string[] }> {
    const { data } = await axios.put(`${BASE}/${id}/tipos-contrato`, { tiposContratoInvitar });
    return data;
  }
  async recordatorio(id: string): Promise<{ recordadas: number }> {
    const { data } = await axios.post(`${BASE}/${id}/recordatorio`);
    return data;
  }
  async sugerirAsignaciones(id: string): Promise<{ sugeridas: number }> {
    const { data } = await axios.post(`${BASE}/${id}/sugerir-asignaciones`);
    return data;
  }
  async editarAsignacion(id: string, invId: string, tramo: Tramo): Promise<void> {
    await axios.put(`${BASE}/${id}/invitaciones/${invId}/asignacion`, tramo);
  }
  async confirmarAsignaciones(id: string, invitacionIds?: string[]): Promise<{ confirmadas: number; fallas: { invitacionId: string; nombre: string; error: string }[] }> {
    const { data } = await axios.post(`${BASE}/${id}/confirmar-asignaciones`, invitacionIds ? { invitacionIds } : {});
    return data;
  }
  /** Cambia la fecha límite para elegir de una campaña lanzada (la de la campaña y la de cada invitación a la que le corre el plazo). No avisa a nadie. */
  async cambiarFechaLimite(id: string, fechaLimite: string): Promise<{ anterior: string; nueva: string; invitaciones: number; primeraAsignacion: string; aplicado: boolean }> {
    const { data } = await axios.put(`${BASE}/${id}/fecha-limite`, { fechaLimite });
    return data;
  }
  /**
   * Los tipos de contrato que invita la campaña, en borrador o lanzada. Lanzada, retira la invitación a quien todavía
   * no eligió y queda afuera, e invita a quien entra. `usarGlobal`: los de la configuración. `enSeco`: sólo la cuenta.
   */
  async cambiarTiposContrato(id: string, o: { tiposContratoInvitar?: string[]; usarGlobal?: boolean; enSeco?: boolean }): Promise<CambioDeTipos> {
    const { data } = await axios.post(`${BASE}/${id}/tipos-contrato`, o);
    return data;
  }
  /**
   * Resetear una campaña lanzada a como estaba recién lanzada (14/12/2026). `enSeco`: sólo la cuenta. Quien tiene algo
   * aprobado o entregado de la campaña no se toca (`respetadas`).
   */
  async resetearCampania(id: string, enSeco = false, confirmarNombre?: string): Promise<{ campania: string; personas: number; seResetean: number; seRespetan: number; respetadas: string[]; solicitudesQueSeBorran: number; reseteada: boolean }> {
    const { data } = await axios.post(`${BASE}/${id}/resetear`, confirmarNombre ? { confirmarNombre } : {}, { params: enSeco ? { enSeco: "true" } : {} });
    return data;
  }
  /** Resetear a una persona (14/12/2026): vuelve a «Invitado» desde cero. `enSeco`: sólo la cuenta. */
  async resetearInvitacion(id: string, invId: string, enSeco = false, incluirOtorgadas = false): Promise<{ nombre: string; solicitudesQueSeBorran: number; otorgadas: string[]; reseteada: boolean }> {
    const { data } = await axios.post(`${BASE}/${id}/invitaciones/${invId}/resetear`, incluirOtorgadas ? { incluirOtorgadas: true } : {}, { params: enSeco ? { enSeco: "true" } : {} });
    return data;
  }
  /** Eliminar la campaña con todas sus vacaciones (07/12/2026). `enSeco`: sólo cuenta qué se borraría. */
  async eliminarCampania(id: string, enSeco = false, confirmarNombre?: string): Promise<{ campania: string; estado: string; invitaciones: number; vacaciones: number; personasConVacaciones: number; porEstado: Record<string, number>; eliminada: boolean }> {
    // Una lanzada o cerrada se confirma con su nombre; un borrador, no (07/12/2026).
    const { data } = await axios.delete(`${BASE}/${id}`, { params: enSeco ? { enSeco: "true" } : {}, data: confirmarNombre ? { confirmarNombre } : undefined });
    return data;
  }

  /** La anticipación de la campaña (07/12/2026): 0 = desde mañana. */
  async cambiarAnticipacion(id: string, dias: number): Promise<{ anticipacionDias: number; aplicado: boolean }> {
    const { data } = await axios.put(`${BASE}/${id}/anticipacion`, { dias });
    return data;
  }

  /** La ventana de la campaña (07/12/2026), en borrador o lanzada. */
  async cambiarVentana(id: string, ventana: { desde: string; hasta: string }): Promise<{ ventana: { desde: string; hasta: string }; aplicado: boolean }> {
    const { data } = await axios.put(`${BASE}/${id}/ventana`, ventana);
    return data;
  }

  /** Los días de la semana en que puede empezar un tramo (borrador o lanzada). Vacío = cualquier día. */
  async cambiarDiasDeInicio(id: string, diasDeInicio: number[]): Promise<{ diasDeInicio: number[]; aplicado: boolean }> {
    const { data } = await axios.put(`${BASE}/${id}/dias-de-inicio`, { diasDeInicio });
    return data;
  }
  /** Rearma los turnos por antigüedad (también se rearman solos al cambiar una regla de solapamiento con orden). */
  async rearmarTurnos(id: string): Promise<{ grupos: number; conTurno: number; recortados: number; cambiadas: number }> {
    const { data } = await axios.post(`${BASE}/${id}/turnos`);
    return data;
  }
  /** Borra el registro entero de una persona en la campaña (invitación, acuse, historial). Sólo sin solicitudes vivas. */
  async eliminarInvitacion(id: string, invId: string): Promise<{ eliminada: boolean; nombre: string; campania: string; estado: string }> {
    const { data } = await axios.delete(`${BASE}/${id}/invitaciones/${invId}`);
    return data;
  }
  /** Resetea el recibo de la invitación (vuelve a «No») y le reenvía el aviso. Sólo mientras todavía puede elegir. */
  async resetearAcuse(id: string, invId: string): Promise<{ reseteado: boolean; nombre: string }> {
    const { data } = await axios.post(`${BASE}/${id}/invitaciones/${invId}/resetear-acuse`);
    return data;
  }
  /** Prende o apaga «Elige libre» de una persona: cualquier día de inicio, con los módulos de la campaña. */
  async cambiarEleccionLibre(id: string, invId: string, eleccionLibre: boolean): Promise<{ eleccionLibre: boolean; aplicado: boolean }> {
    const { data } = await axios.put(`${BASE}/${id}/invitaciones/${invId}/eleccion-libre`, { eleccionLibre });
    return data;
  }
  async cerrar(id: string): Promise<Campania> {
    const { data } = await axios.post(`${BASE}/${id}/cerrar`);
    return data;
  }
  async reporte(id: string): Promise<Blob> {
    const { data } = await axios.get(`${BASE}/${id}/reporte.csv`, { responseType: "blob" });
    return data;
  }

  /* ── La persona ── */
  async mia(): Promise<MiInvitacion | null> {
    const { data } = await axios.get(`${BASE}/mia`);
    return data?.invitacion ?? null;
  }
  async acusar(): Promise<MiInvitacion | null> {
    const { data } = await axios.post(`${BASE}/mia/acuse`);
    return data;
  }
  async proponer(tramos: Tramo[]): Promise<MiInvitacion | null> {
    const { data } = await axios.post(`${BASE}/mia/proponer`, { tramos });
    return data;
  }
  /** Cancela la propuesta entera mientras no esté aprobada; después se puede volver a elegir. */
  async cancelarPropuesta(): Promise<MiInvitacion | null> {
    const { data } = await axios.post(`${BASE}/mia/cancelar-propuesta`);
    return data;
  }
  async acusarOtorgamiento(): Promise<MiInvitacion | null> {
    const { data } = await axios.post(`${BASE}/mia/acuse-otorgamiento`);
    return data;
  }
}

export const campaniasVacacionesAPI = new CampaniasVacacionesAPI();

export const errorDeCampania = (err: any): string => err?.response?.data?.error || err?.message || "Error";
