/**
 * ═══════════════════════════════════════════════════════════════════════
 * BANCO DE COMPENSATORIOS (15/12/2026): reglas puras
 * ═══════════════════════════════════════════════════════════════════════
 *
 * CCT 634/11 (SATSAID–CAPIT, articulado al 131/75): quien trabaja un feriado, un día no laborable pago, su franco
 * semanal o el 12 de agosto cobra el 100% y además se le debe un franco compensatorio. Se puede tomar desde la semana
 * siguiente a generarlo, con aviso, en bloques de hasta 7 días corridos, y vence el 31/03 del año siguiente.
 *
 * El banco es un LEDGER: una fila por evento, nunca un saldo editado a mano.
 *
 *   · LOTE  = movimiento positivo (feriado/franco trabajado, 12/08, no laborable, ajuste manual +). Tiene vencimiento.
 *   · SALIDA = movimiento negativo (consumo, ajuste manual −). Guarda de qué lotes salió (`asignaciones`, FIFO por
 *     vencimiento) y lo que no alcanzó a cubrir (`sinCubrir`: un parte con «Compensatorios» sin saldo igual descuenta).
 *   · VENCIMIENTO = movimiento negativo que cierra lo que quedaba de un lote vencido (lo escribe la tarea diaria).
 *
 * Saldo = lo que queda de los lotes disponibles no vencidos − lo que las salidas no alcanzaron a cubrir.
 * Todas las fechas son ISO `YYYY-MM-DD` sin zona horaria.
 */

export const ORIGENES_QUE_GENERAN = ["HOLIDAY_WORKED", "REST_DAY_WORKED", "TV_WORKER_DAY", "NON_WORKING_DAY"] as const;
export const TIPOS_MOVIMIENTO = [...ORIGENES_QUE_GENERAN, "MANUAL_ADJUSTMENT", "CONSUMPTION", "EXPIRATION"] as const;
export type TipoMovimiento = (typeof TIPOS_MOVIMIENTO)[number];

export const ESTADOS_MOVIMIENTO = ["PENDING_VALIDATION", "AVAILABLE", "USED", "EXPIRED", "CANCELLED"] as const;
export type EstadoMovimiento = (typeof ESTADOS_MOVIMIENTO)[number];

export const ETIQUETA_TIPO: Record<TipoMovimiento, string> = {
  HOLIDAY_WORKED: "Feriado trabajado",
  REST_DAY_WORKED: "Franco trabajado",
  TV_WORKER_DAY: "12 de agosto trabajado",
  NON_WORKING_DAY: "No laborable trabajado",
  MANUAL_ADJUSTMENT: "Ajuste manual",
  CONSUMPTION: "Compensatorio tomado",
  EXPIRATION: "Vencimiento",
};

export const ETIQUETA_ESTADO: Record<EstadoMovimiento, string> = {
  PENDING_VALIDATION: "Por validar",
  AVAILABLE: "Disponible",
  USED: "Usado",
  EXPIRED: "Vencido",
  CANCELLED: "Anulado",
};

export interface Asignacion {
  movimientoId: string;
  cantidad: number;
}

/** Lo mínimo de un movimiento que necesitan las reglas (el documento de Mongo lo cumple con `_id` como string). */
export interface MovimientoBase {
  _id: string;
  tipo: TipoMovimiento;
  cantidad: number;
  estado: EstadoMovimiento;
  fechaOrigen: string;
  vencimiento?: string | null;
  asignaciones?: Asignacion[];
  sinCubrir?: number;
  movimientoOrigenId?: string | null;
}

export interface ReglaVencimiento {
  dia: number;
  mes: number;
}

export const REGLA_VENCIMIENTO_POR_DEFECTO: ReglaVencimiento = { dia: 31, mes: 3 };

// ─── fechas ───────────────────────────────────────────────────────────────

const aFecha = (iso: string) => new Date(`${iso}T00:00:00Z`);
const aIso = (d: Date) => d.toISOString().slice(0, 10);

export function sumarDias(iso: string, dias: number): string {
  const d = aFecha(iso);
  d.setUTCDate(d.getUTCDate() + dias);
  return aIso(d);
}

export function diasEntre(desde: string, hasta: string): number {
  return Math.round((aFecha(hasta).getTime() - aFecha(desde).getTime()) / 86_400_000);
}

/** 0 = domingo … 6 = sábado, como `Date.getDay()` y los `dias_semana` de los contratos. */
export function diaDeLaSemana(iso: string): number {
  return aFecha(iso).getUTCDay();
}

/** El vencimiento de lo generado en `fechaOrigen`: el día/mes de la regla del año siguiente (31/03 por defecto). */
export function vencimientoDe(fechaOrigen: string, regla: ReglaVencimiento = REGLA_VENCIMIENTO_POR_DEFECTO): string {
  const anio = Number(fechaOrigen.slice(0, 4)) + 1;
  const mes = Math.min(12, Math.max(1, regla.mes));
  const ultimoDelMes = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  const dia = Math.min(ultimoDelMes, Math.max(1, regla.dia));
  return `${anio}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

/**
 * CAMPAÑAS DE COMPENSATORIOS (17/12/2026): lo ganado entre `desde` y `hasta` vence en la `fechaLimite` de la
 * campaña lanzada en vez del 31/03 de la regla. Si hubiera dos que cubren el mismo día (no debería: al lanzar se
 * valida que no se pisen), gana la que vence después.
 */
export interface PlazoDeCampania {
  desde: string;
  hasta: string;
  fechaLimite: string;
}

export function campaniaDe<T extends PlazoDeCampania>(fechaOrigen: string, campanias: T[]): T | null {
  let elegida: T | null = null;
  for (const c of campanias) if (c.desde <= fechaOrigen && fechaOrigen <= c.hasta && (!elegida || c.fechaLimite > elegida.fechaLimite)) elegida = c;
  return elegida;
}

export function vencimientoConCampanias(fechaOrigen: string, regla: ReglaVencimiento | undefined, campanias: PlazoDeCampania[]): string {
  return campaniaDe(fechaOrigen, campanias)?.fechaLimite ?? vencimientoDe(fechaOrigen, regla);
}

/** ¿Se pisan dos períodos? (bordes incluidos) */
export const sePisan = (a: { desde: string; hasta: string }, b: { desde: string; hasta: string }) => a.desde <= b.hasta && b.desde <= a.hasta;

/** Desde cuándo se puede tomar lo generado en `fechaOrigen`: el lunes de la semana siguiente. */
export function usableDesde(fechaOrigen: string): string {
  const dow = diaDeLaSemana(fechaOrigen); // domingo = 0
  const hastaLunes = dow === 0 ? 1 : 8 - dow;
  return sumarDias(fechaOrigen, hastaLunes);
}

// ─── lotes y saldo ────────────────────────────────────────────────────────

export const esLote = (m: Pick<MovimientoBase, "cantidad" | "tipo">) => m.cantidad > 0 && m.tipo !== "CONSUMPTION" && m.tipo !== "EXPIRATION";
export const esSalidaActiva = (m: Pick<MovimientoBase, "cantidad" | "estado">) => m.cantidad < 0 && m.estado !== "CANCELLED";

const redondear = (n: number) => Math.round(n * 1000) / 1000;

export interface LoteConRestante {
  _id: string;
  tipo: TipoMovimiento;
  fechaOrigen: string;
  vencimiento: string | null;
  cantidad: number;
  restante: number;
  estado: EstadoMovimiento;
}

/** Cada lote con lo que le queda, descontando las salidas activas (consumos, ajustes −, vencimientos). */
export function lotesConRestante(movs: MovimientoBase[]): LoteConRestante[] {
  const usado = new Map<string, number>();
  for (const m of movs) {
    if (!esSalidaActiva(m)) continue;
    for (const a of m.asignaciones ?? []) usado.set(a.movimientoId, (usado.get(a.movimientoId) ?? 0) + a.cantidad);
  }
  return movs
    .filter(esLote)
    .map((m) => ({
      _id: String(m._id),
      tipo: m.tipo,
      fechaOrigen: m.fechaOrigen,
      vencimiento: m.vencimiento ?? null,
      cantidad: m.cantidad,
      restante: redondear(Math.max(0, m.cantidad - (usado.get(String(m._id)) ?? 0))),
      estado: m.estado,
    }));
}

const vigenteEl = (l: { vencimiento: string | null }, fecha: string) => !l.vencimiento || l.vencimiento >= fecha;

/** Lo que se puede usar `hoy`: lotes validados, no anulados ni vencidos, con algo restante. */
export function lotesDisponibles(movs: MovimientoBase[], hoy: string): LoteConRestante[] {
  return lotesConRestante(movs).filter((l) => (l.estado === "AVAILABLE" || l.estado === "USED") && l.restante > 0 && vigenteEl(l, hoy));
}

export function saldoDe(movs: MovimientoBase[], hoy: string): number {
  const disponible = lotesDisponibles(movs, hoy).reduce((s, l) => s + l.restante, 0);
  const deuda = movs.filter(esSalidaActiva).reduce((s, m) => s + (m.sinCubrir ?? 0), 0);
  return redondear(disponible - deuda);
}

/**
 * FIFO: de qué lotes sale `cantidad` días tomados el `fechaUso`. Primero el que vence antes (a igual vencimiento, el
 * más viejo). Sólo lotes vigentes ese día. `estricto` exige además que el lote ya se pueda usar (semana siguiente a
 * generarlo): es lo que valida una solicitud. Sin `estricto` (el parte ya dice que se tomó), si no hay lote usable se
 * toma igual de uno vigente, y lo que no alcanza queda `sinCubrir`.
 */
export function asignarFIFO(lotes: LoteConRestante[], cantidad: number, fechaUso: string, opciones: { estricto?: boolean } = {}): { asignaciones: Asignacion[]; sinCubrir: number } {
  const vigentes = lotes
    .filter((l) => l.restante > 0 && vigenteEl(l, fechaUso))
    .sort((a, b) => (a.vencimiento ?? "9999").localeCompare(b.vencimiento ?? "9999") || a.fechaOrigen.localeCompare(b.fechaOrigen));
  const usables = vigentes.filter((l) => usableDesde(l.fechaOrigen) <= fechaUso);
  const orden = opciones.estricto ? usables : [...usables, ...vigentes.filter((l) => !usables.includes(l))];

  const asignaciones: Asignacion[] = [];
  let falta = cantidad;
  for (const l of orden) {
    if (falta <= 0) break;
    const toma = redondear(Math.min(falta, l.restante));
    asignaciones.push({ movimientoId: l._id, cantidad: toma });
    falta = redondear(falta - toma);
  }
  return { asignaciones, sinCubrir: redondear(Math.max(0, falta)) };
}

// ─── resumen para el banco y Mi Perfil ────────────────────────────────────

export type Semaforo = "rojo" | "amarillo" | "verde" | "sin_saldo";

export interface ResumenBanco {
  saldo: number;
  generados: number;
  porValidar: number;
  usados: number;
  vencidos: number;
  proximoVencimiento: string | null;
  diasAlProximoVencimiento: number | null;
  porVencer: { vencimiento: string; cantidad: number; dias: number }[];
  semaforo: Semaforo;
}

/** Totales de una persona. `alertas` = umbrales en días (por defecto 60 y 30): el más chico es rojo, el resto amarillo. */
export function resumenDe(movs: MovimientoBase[], hoy: string, alertas: number[] = [60, 30]): ResumenBanco {
  const lotes = movs.filter(esLote);
  const generados = lotes.filter((m) => m.estado !== "CANCELLED" && m.estado !== "PENDING_VALIDATION").reduce((s, m) => s + m.cantidad, 0);
  const porValidar = lotes.filter((m) => m.estado === "PENDING_VALIDATION").reduce((s, m) => s + m.cantidad, 0);
  const salidas = movs.filter(esSalidaActiva);
  const usados = salidas.filter((m) => m.tipo !== "EXPIRATION").reduce((s, m) => s - m.cantidad, 0);
  const vencidos = salidas.filter((m) => m.tipo === "EXPIRATION").reduce((s, m) => s - m.cantidad, 0);

  const porFecha = new Map<string, number>();
  for (const l of lotesDisponibles(movs, hoy)) {
    if (!l.vencimiento) continue;
    porFecha.set(l.vencimiento, redondear((porFecha.get(l.vencimiento) ?? 0) + l.restante));
  }
  const porVencer = [...porFecha.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([vencimiento, cantidad]) => ({ vencimiento, cantidad, dias: diasEntre(hoy, vencimiento) }));
  const saldo = saldoDe(movs, hoy);
  const proximo = porVencer[0] ?? null;
  const umbrales = [...alertas].filter((n) => n > 0).sort((a, b) => a - b);
  let semaforo: Semaforo = "verde";
  if (saldo <= 0 || !proximo) semaforo = "sin_saldo";
  else if (umbrales.length && proximo.dias <= umbrales[0]) semaforo = "rojo";
  else if (umbrales.length && proximo.dias <= umbrales[umbrales.length - 1]) semaforo = "amarillo";

  return {
    saldo,
    generados: redondear(generados),
    porValidar: redondear(porValidar),
    usados: redondear(usados),
    vencidos: redondear(vencidos),
    proximoVencimiento: proximo?.vencimiento ?? null,
    diasAlProximoVencimiento: proximo?.dias ?? null,
    porVencer,
    semaforo,
  };
}

/** Lotes que vencieron antes de `hoy` y todavía tienen restante: los que la tarea diaria tiene que cerrar. */
export function lotesParaVencer(movs: MovimientoBase[], hoy: string): LoteConRestante[] {
  return lotesConRestante(movs).filter((l) => l.estado === "AVAILABLE" && l.restante > 0 && !!l.vencimiento && l.vencimiento < hoy);
}
