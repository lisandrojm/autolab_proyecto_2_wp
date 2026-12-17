import mongoose, { Schema, Document, Types } from "mongoose";
import type { EstadoInvitacion, TurnoDeEleccion } from "../compartido/vacaciones/campania.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * CAMPAÑA DE GOCE DE VACACIONES (15/11/2026)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Una por temporada y tenant: invita a cada persona activa con días disponibles (y, si la campaña lo
 * pide, con su contrato vigente de ciertos tipos: `tiposContratoInvitar`) a elegir sus fechas
 * dentro de la ventana, con fecha límite; si no elige, la empresa le asigna un tramo único. Las reglas
 * puras están en `compartido/vacaciones/campania.ts`, el circuito en `services/vacaciones/campaniaVacaciones.ts`.
 *
 * Los plazos se copian de `VacationConfig.campania` al crearla: cambiar la configuración no le mueve
 * las reglas a una campaña que ya está corriendo.
 *
 * Los índices van en el schema (abajo). `npm run indices` muestra y aplica las diferencias con la base.
 */

export type EstadoCampania = "borrador" | "lanzada" | "cerrada";

export interface ICampaniaVacaciones extends Document {
  tenantId: Types.ObjectId;
  /** El año de saldo del que descuentan las vacaciones que otorga (`Vacation.periodoSaldo`). */
  anio: number;
  nombre: string;
  /** La ventana de la temporada, con año ("YYYY-MM-DD"). */
  ventanaDesde: string;
  ventanaHasta: string;
  plazoParaDefinirDias: number;
  avisoMinimoDias: number;
  minDiasPorTramo: number;
  /** En qué días de la semana puede empezar un tramo (0 = domingo … 6 = sábado). Vacío = cualquier día. Se edita lanzada. */
  diasDeInicio: number[];
  /**
   * Con cuántos días de anticipación pide la persona (07/12/2026, pedido del usuario: «la lanzamos tarde: con 30 no
   * podrían tomarse el 1 de enero»). 0 = desde mañana. La copia de la configuración al crearla y se edita lanzada.
   * Sin el campo (campañas anteriores), rige la de la configuración.
   */
  anticipacionPersonaDias?: number | null;
  /** "YYYY-MM-DD": se fija al lanzarla (hoy + plazo). */
  fechaLimite?: string | null;
  /**
   * A QUIÉN SE INVITA (16/11/2026): los `tipo_contrato_id` cuyo contrato vigente en la empresa de cómputo
   * hace que se invite a la persona. Vacío = todos los tipos habilitados. Se elige en borrador.
   */
  /** Tipos del catálogo (`_id` de `tipos_contratos`). Las lanzadas antes del 23/11/2026 pueden tener números de FRAME. */
  tiposContratoInvitar: string[];
  /**
   * LO QUE SE USÓ AL LANZAR, para que quede escrito: los tipos que entraron (con su nombre de ese día y
   * cuántas personas), si fue «todos los habilitados», y cuántas con días quedaron afuera por cada motivo.
   */
  lanzamiento?: {
    todosLosTipos: boolean;
    /** `id`: el tipo del catálogo; en las lanzadas antes del 23/11/2026, el número de FRAME. */
    tipos: { id: string | number; nombre: string; invitadas: number }[];
    excluidas: { tipoDeshabilitado: number; tipoNoIncluido: number; sinContrato: number };
  } | null;
  /** Los cambios de tipos de contrato con la campaña lanzada (23/11/2026): quién, cuándo y qué movió. */
  cambiosDeTipos?: { at: Date; porUserId?: Types.ObjectId | null; tipos: string[]; detalle: string }[];
  estado: EstadoCampania;
  creadaPor?: Types.ObjectId;
  lanzadaPor?: Types.ObjectId;
  lanzadaAt?: Date;
  cerradaPor?: Types.ObjectId;
  cerradaAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const campaniaSchema = new Schema<ICampaniaVacaciones>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    anio: { type: Number, required: true },
    nombre: { type: String, required: true },
    ventanaDesde: { type: String, required: true },
    ventanaHasta: { type: String, required: true },
    plazoParaDefinirDias: { type: Number, required: true },
    avisoMinimoDias: { type: Number, required: true },
    minDiasPorTramo: { type: Number, required: true },
    diasDeInicio: { type: [Number], default: [] },
    anticipacionPersonaDias: { type: Number, default: null, min: 0, max: 180 },
    fechaLimite: { type: String, default: null },
    tiposContratoInvitar: { type: [String], default: [] },
    lanzamiento: {
      type: new Schema(
        {
          todosLosTipos: Boolean,
          tipos: [{ _id: false, id: Schema.Types.Mixed, nombre: String, invitadas: Number }],
          excluidas: { tipoDeshabilitado: Number, tipoNoIncluido: Number, sinContrato: Number },
        },
        { _id: false },
      ),
      default: null,
    },
    cambiosDeTipos: [{ _id: false, at: Date, porUserId: { type: Schema.Types.ObjectId, ref: "User" }, tipos: [String], detalle: String }],
    estado: { type: String, enum: ["borrador", "lanzada", "cerrada"], default: "borrador" },
    creadaPor: { type: Schema.Types.ObjectId, ref: "User" },
    lanzadaPor: { type: Schema.Types.ObjectId, ref: "User" },
    lanzadaAt: { type: Date },
    cerradaPor: { type: Schema.Types.ObjectId, ref: "User" },
    cerradaAt: { type: Date },
  },
  { timestamps: true, collection: "campanias_vacaciones" },
);

// Antes los creaba un script aparte; ahora se aplican con `npm run indices`.
campaniaSchema.index({ tenantId: 1, estado: 1, anio: 1 });

export const CampaniaVacaciones = mongoose.model<ICampaniaVacaciones>("CampaniaVacaciones", campaniaSchema);

/**
 * LA INVITACIÓN DE UNA PERSONA: su recorrido por la campaña, con todo lo que hace falta de respaldo
 * legal — cuándo se la invitó, cuándo acusó recibo, qué propuso o qué le asignó la empresa, el aviso
 * por escrito y su acuse — y un historial de quién hizo qué y cuándo.
 */
export interface ITramoInvitacion {
  desde: string;
  hasta: string;
  dias: number;
  vacationId?: Types.ObjectId;
}

export interface IInvitacionVacaciones extends Document {
  tenantId: Types.ObjectId;
  campaniaId: Types.ObjectId;
  userId: Types.ObjectId;
  nombre: string;
  /** Los días a otorgar al invitarla (`display.available` del año de la campaña). Se recalcula al proponer y al asignar. */
  diasDisponibles: number;
  /** Cómo se cuentan sus días (configuración efectiva de su proyecto): corridos o de lunes a viernes. */
  diasCorridos: boolean;
  /** Su ventana efectiva (área > proyectos > global), si tiene; vacía = la de la campaña. */
  ventanaPersona?: { enabled: boolean; tramos: { inicio: string; fin: string }[] };
  /**
   * ELIGE LIBRE (10/12/2026, pedido del usuario): excepción para esta persona. Puede empezar cualquier día de la
   * semana. El tramo mínimo y los módulos de la campaña le siguen rigiendo (corregido el mismo día, pedido del
   * usuario). Lo prende el administrador desde el tablero.
   */
  eleccionLibre?: boolean;
  fechaLimite: string;
  estado: EstadoInvitacion;
  invitadoAt?: Date;
  acuseInvitacionAt?: Date | null;
  propuestaAt?: Date | null;
  /** Lo que propuso (uno o más tramos): cada uno es una `Vacation` que sube por la jerarquía. */
  tramos: ITramoInvitacion[];
  rechazo?: { motivo?: string; at: Date } | null;
  /** El tramo único que fija la empresa si no eligió: sugerido por el sistema, movible por el admin, confirmado. */
  asignacion?: { desde: string; hasta: string; dias: number; sugeridaAt?: Date; editadaPor?: Types.ObjectId; confirmadaPor?: Types.ObjectId; confirmadaAt?: Date; vacationId?: Types.ObjectId; problema?: string | null } | null;
  /** El aviso por escrito del otorgamiento: cuándo salió, qué decía y los PDF (uno por vacación). */
  notificacion?: { enviadaAt: Date; texto: string; pdfUrls: string[] } | null;
  acuseOtorgamientoAt?: Date | null;
  historial: { accion: string; porUserId?: Types.ObjectId | null; at: Date; detalle?: string }[];
  recordatorios: { at: Date; porUserId?: Types.ObjectId | null; automatico: boolean }[];
  /**
   * SU TURNO PARA ELEGIR (23/11/2026): uno por cada regla de solapamiento con orden por antigüedad que la alcanza
   * (ver `TurnoDeEleccion` en `compartido/vacaciones/campania.ts`). Vacío = elige cuando quiere. Lo arma
   * `services/vacaciones/turnosDeEleccion.ts`.
   */
  turnos: TurnoDeEleccion[];
  createdAt: Date;
  updatedAt: Date;
}

const tramoSchema = new Schema<ITramoInvitacion>({ desde: String, hasta: String, dias: Number, vacationId: { type: Schema.Types.ObjectId, ref: "Vacation" } }, { _id: false });

const invitacionSchema = new Schema<IInvitacionVacaciones>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    campaniaId: { type: Schema.Types.ObjectId, ref: "CampaniaVacaciones", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    nombre: { type: String, default: "" },
    diasDisponibles: { type: Number, default: 0 },
    diasCorridos: { type: Boolean, default: true },
    ventanaPersona: { enabled: Boolean, tramos: [{ _id: false, inicio: String, fin: String }] },
    eleccionLibre: { type: Boolean, default: false },
    fechaLimite: { type: String, required: true },
    estado: {
      type: String,
      enum: ["pendiente_de_invitar", "invitado", "acuso_recibo", "propuso_fechas", "rechazada", "aprobado_notificado", "vencido_sin_definir", "asignado_por_empresa_notificado", "sin_dias_pendientes", "retirada"],
      default: "pendiente_de_invitar",
    },
    invitadoAt: { type: Date },
    acuseInvitacionAt: { type: Date, default: null },
    propuestaAt: { type: Date, default: null },
    tramos: { type: [tramoSchema], default: [] },
    rechazo: { type: new Schema({ motivo: String, at: Date }, { _id: false }), default: null },
    asignacion: {
      type: new Schema(
        {
          desde: String,
          hasta: String,
          dias: Number,
          sugeridaAt: Date,
          editadaPor: { type: Schema.Types.ObjectId, ref: "User" },
          confirmadaPor: { type: Schema.Types.ObjectId, ref: "User" },
          confirmadaAt: Date,
          vacationId: { type: Schema.Types.ObjectId, ref: "Vacation" },
          problema: { type: String, default: null },
        },
        { _id: false },
      ),
      default: null,
    },
    notificacion: { type: new Schema({ enviadaAt: Date, texto: String, pdfUrls: [String] }, { _id: false }), default: null },
    acuseOtorgamientoAt: { type: Date, default: null },
    historial: [{ _id: false, accion: String, porUserId: { type: Schema.Types.ObjectId, ref: "User" }, at: Date, detalle: String }],
    recordatorios: [{ _id: false, at: Date, porUserId: { type: Schema.Types.ObjectId, ref: "User" }, automatico: Boolean }],
    turnos: {
      type: [{ _id: false, grupo: String, reglaId: String, regla: String, orden: Number, de: Number, base: String, diasPorTurno: Number, desde: String, delante: [String], recortado: Boolean }],
      default: [],
    },
  },
  { timestamps: true, collection: "invitaciones_vacaciones" },
);

invitacionSchema.index({ tenantId: 1, campaniaId: 1, estado: 1 });
// Una invitación por persona y campaña.
invitacionSchema.index({ tenantId: 1, userId: 1, campaniaId: 1 }, { unique: true });

export const InvitacionVacaciones = mongoose.model<IInvitacionVacaciones>("InvitacionVacaciones", invitacionSchema);
