import axios from "./axiosConfig";
import type { EstadoMovimiento, ResumenBanco, TipoMovimiento } from "@compartido/compensatorios/reglas";

/**
 * BANCO DE COMPENSATORIOS (15/12/2026): `/api/v1/compensatorios` (ver `routes/compensatorios.ts` en el server).
 * Las reglas (saldo, FIFO, vencimiento, validar una solicitud) son las de `@compartido/compensatorios/*`.
 */
const BASE = "/compensatorios";

export type { EstadoMovimiento, ResumenBanco, TipoMovimiento };

export interface ConfigCompensatorios {
  vencimiento: { dia: number; mes: number };
  avisoMinimoDias: number;
  maximoContinuoDias: number;
  generaPorFranco: boolean;
  diasPorFeriado: number;
  diasPorFranco: number;
  tiposDeFeriadoQueGeneran: string[];
  alertasVencimientoDias: number[];
  cancelacionHastaDiasAntes: number;
  /** La solicitud aprobada lleva un documento para firmar (18/12/2026). */
  requiereFirma: boolean;
}

export interface Movimiento {
  _id: string;
  tipo: TipoMovimiento;
  cantidad: number;
  estado: EstadoMovimiento;
  fechaOrigen: string;
  vencimiento?: string | null;
  restante?: number | null;
  sinCubrir?: number;
  feriado?: { nombre: string; tipo: string } | null;
  comentario?: string;
  aRevisar?: string | null;
  anulacion?: { motivo: string; at: string } | null;
  novedadId?: { _id: string; reportNumber?: string; date?: string } | null;
  projectId?: { _id: string; name?: string } | null;
  solicitudId?: { _id: string; numero?: string } | null;
  validadoPor?: { firstName?: string; lastName?: string } | null;
  validadoEn?: string | null;
  creadoPor?: { firstName?: string; lastName?: string } | null;
  createdAt: string;
}

export interface BancoDePersona {
  resumen: ResumenBanco;
  /** Días pedidos que esperan aprobación: están reservados. */
  pendientes: number;
  /** El saldo menos lo pendiente: lo que todavía se puede pedir. */
  disponibles: number;
  movimientos: Movimiento[];
  config: Pick<ConfigCompensatorios, "alertasVencimientoDias" | "avisoMinimoDias" | "maximoContinuoDias" | "cancelacionHastaDiasAntes">;
}

export interface FilaBanco {
  userId: string;
  persona: string;
  cuil: string;
  proyectoIds: string[];
  resumen: ResumenBanco;
  pendientes: number;
}

export interface TablaBanco {
  filas: FilaBanco[];
  proyectos: { _id: string; name: string; clientId: string | null }[];
  clientes: { _id: string; name: string }[];
}

export interface PorValidar {
  _id: string;
  userId: string;
  persona: string;
  proyecto: string;
  projectId: string | null;
  novedadId: string | null;
  novedad: string | null;
  fechaOrigen: string;
  tipo: TipoMovimiento;
  cantidad: number;
  vencimiento: string | null;
  feriado: { nombre: string; tipo: string } | null;
  aRevisar: string | null;
}

export interface MovimientoDelParte {
  _id: string;
  userId: string;
  persona: string;
  tipo: TipoMovimiento;
  cantidad: number;
  estado: EstadoMovimiento;
  fechaOrigen: string;
  vencimiento: string | null;
  feriado: { nombre: string; tipo: string } | null;
  puedoValidar: boolean;
}

export type EstadoSolicitud = "pending" | "approved" | "rejected" | "cancelled";

export interface Solicitud {
  _id: string;
  numero: string;
  userId: string;
  persona: string;
  proyecto: string;
  fechas: string[];
  cantidadDias: number;
  estado: EstadoSolicitud;
  comentario?: string;
  avisos?: string[];
  paso: "supervisor" | "coordinador" | "admin" | null;
  puedoResolver: boolean;
  aprobaciones?: Record<string, { at: string } | undefined>;
  rechazo?: { motivo: string; nivel: string; at: string } | null;
  cancelacion?: { at: string; motivo?: string } | null;
  requiresSignature?: boolean;
  signatureStatus?: "pending" | "sent" | "signed";
  firmaEnCircuito?: boolean;
  estadoFirmaId?: string | null;
  pdfPreAprobacionUrl?: string | null;
  createdAt: string;
}

export interface Revision {
  errores: string[];
  avisos: string[];
  fechas: string[];
}

export const ETIQUETA_ESTADO_SOLICITUD: Record<EstadoSolicitud, string> = {
  pending: "Pendiente",
  approved: "Aprobada",
  rejected: "Rechazada",
  cancelled: "Cancelada",
};

export const ETIQUETA_PASO: Record<string, string> = { supervisor: "Supervisor", coordinador: "Coordinador", admin: "Admin" };

/** Campaña (17/12/2026): lo ganado entre `desde` y `hasta` vence en `fechaLimite` en vez del 31/03. */
export interface CampaniaCompensatorio {
  _id: string;
  nombre: string;
  desde: string;
  hasta: string;
  fechaLimite: string;
  estado: "borrador" | "lanzada" | "cerrada";
  lanzadaEl?: string | null;
  lanzadaPor?: { firstName?: string; lastName?: string } | null;
  ganados?: number;
  personas?: number;
  /** La anual que sale de la configuración (id `anual-AAAA`): no se edita, lanza ni elimina. */
  porConfiguracion?: boolean;
}

export interface FilaCampania {
  userId: string;
  persona: string;
  ganados: number;
  tomados: number;
  vencidos: number;
  disponibles: number;
  vence: string | null;
  /** El saldo de la persona en todo el banco: las deudas no son de ninguna campaña y no se resetean. */
  saldoGlobal: number;
}

export type DatosCampania = Pick<CampaniaCompensatorio, "nombre" | "desde" | "hasta" | "fechaLimite">;

export const compensatoriosAPI = {
  async config(): Promise<ConfigCompensatorios> {
    return (await axios.get(`${BASE}/config`)).data;
  },
  async guardarConfig(datos: Partial<ConfigCompensatorios>): Promise<ConfigCompensatorios> {
    return (await axios.put(`${BASE}/config`, datos)).data;
  },
  async miBanco(): Promise<BancoDePersona> {
    return (await axios.get(`${BASE}/mi-banco`)).data;
  },
  async persona(userId: string): Promise<BancoDePersona> {
    return (await axios.get(`${BASE}/personas/${userId}`)).data;
  },
  async banco(): Promise<TablaBanco> {
    return (await axios.get(`${BASE}/banco`, { timeout: 3 * 60 * 1000 })).data;
  },
  async porValidar(): Promise<PorValidar[]> {
    return (await axios.get(`${BASE}/validacion`)).data;
  },
  async contarPorValidar(): Promise<number> {
    return (await axios.get(`${BASE}/validacion/contar`)).data?.total ?? 0;
  },
  async deLaNovedad(novedadId: string): Promise<MovimientoDelParte[]> {
    return (await axios.get(`${BASE}/novedad/${novedadId}`)).data;
  },
  async validar(ids: string[], accion: "confirmar" | "rechazar", motivo?: string): Promise<{ hechos: number; saltados: string[] }> {
    return (await axios.post(`${BASE}/validacion`, { ids, accion, motivo })).data;
  },
  async altaManual(datos: { userId: string; cantidad: number; fecha: string; comentario: string }) {
    return (await axios.post(`${BASE}/manual`, datos)).data;
  },
  async anular(id: string, motivo: string) {
    return (await axios.post(`${BASE}/movimientos/${id}/anular`, { motivo })).data;
  },
  async reprocesar(desde: string, hasta: string, enSeco: boolean): Promise<{ partes: number; porAccion: Record<string, number>; acciones: { accion: string; userId: string; detalle: string }[]; enSeco: boolean }> {
    return (await axios.post(`${BASE}/reprocesar`, { desde, hasta }, { params: { enSeco }, timeout: 10 * 60 * 1000 })).data;
  },
  async solicitudes(filtro: { estado?: string; mias?: boolean; userId?: string; /** Sólo lo de mi cadena, aunque sea admin (la app). */ jerarquia?: boolean } = {}): Promise<Solicitud[]> {
    return (await axios.get(`${BASE}/solicitudes`, { params: { estado: filtro.estado || undefined, mias: filtro.mias ? 1 : undefined, userId: filtro.userId, jerarquia: filtro.jerarquia ? 1 : undefined } })).data;
  },
  /** Las que esperan mi aprobación como supervisor o coordinador (la final, la del admin, se da en el panel). */
  async contarSolicitudes(): Promise<number> {
    return (await axios.get(`${BASE}/solicitudes/contar`, { params: { jerarquia: 1 } })).data?.total ?? 0;
  },
  async revisar(fechas: string[]): Promise<Revision> {
    return (await axios.post(`${BASE}/solicitudes/revisar`, { fechas })).data;
  },
  async solicitar(fechas: string[], comentario?: string): Promise<Solicitud> {
    return (await axios.post(`${BASE}/solicitudes`, { fechas, comentario })).data;
  },
  /** Sin `final`, el paso de la jerarquía; con `final`, la aprobación del administrador. */
  async aprobar(id: string, final = false): Promise<Solicitud> {
    return (await axios.put(`${BASE}/solicitudes/${id}/aprobar`, { final })).data;
  },
  async rechazar(id: string, motivo: string): Promise<Solicitud> {
    return (await axios.put(`${BASE}/solicitudes/${id}/rechazar`, { motivo })).data;
  },
  async marcarFirmada(id: string): Promise<Solicitud> {
    return (await axios.put(`${BASE}/solicitudes/${id}/firmada`)).data;
  },
  async cancelar(id: string, motivo?: string): Promise<Solicitud> {
    return (await axios.put(`${BASE}/solicitudes/${id}/cancelar`, { motivo })).data;
  },
  async aprobadosDelDia(fecha: string, projectId?: string | null): Promise<string[]> {
    return (await axios.get(`${BASE}/aprobados-del-dia`, { params: { fecha, projectId: projectId || undefined } })).data?.userIds ?? [];
  },
  async campanias(): Promise<CampaniaCompensatorio[]> {
    return (await axios.get(`${BASE}/campanias`)).data;
  },
  async campania(id: string): Promise<{ campania: CampaniaCompensatorio; filas: FilaCampania[] }> {
    return (await axios.get(`${BASE}/campanias/${id}`, { timeout: 3 * 60 * 1000 })).data;
  },
  async crearCampania(datos: DatosCampania): Promise<CampaniaCompensatorio> {
    return (await axios.post(`${BASE}/campanias`, datos)).data;
  },
  async editarCampania(id: string, datos: DatosCampania): Promise<{ lotesMovidos: number }> {
    return (await axios.put(`${BASE}/campanias/${id}`, datos)).data;
  },
  async lanzarCampania(id: string): Promise<{ lotesMovidos: number; avisadas: number }> {
    return (await axios.post(`${BASE}/campanias/${id}/lanzar`, {}, { timeout: 5 * 60 * 1000 })).data;
  },
  async eliminarCampania(id: string): Promise<{ lotesMovidos: number }> {
    return (await axios.delete(`${BASE}/campanias/${id}`)).data;
  },
  async plantilla(): Promise<Blob> {
    return (await axios.get(`${BASE}/importar/plantilla`, { responseType: "blob" })).data;
  },
  async importar(archivo: File, enSeco: boolean) {
    const form = new FormData();
    form.append("archivo", archivo);
    return (await axios.post(`${BASE}/importar`, form, { params: { enSeco }, headers: { "Content-Type": "multipart/form-data" }, timeout: 5 * 60 * 1000 })).data;
  },
  async totalesPorProyecto(): Promise<{ projectId: string | null; proyecto: string; saldo: number; porVencer: number; personas: number }[]> {
    return (await axios.get(`${BASE}/totales-por-proyecto`, { timeout: 3 * 60 * 1000 })).data;
  },
};
