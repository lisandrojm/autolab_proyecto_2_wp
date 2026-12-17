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
export declare const ORIGENES_QUE_GENERAN: readonly ["HOLIDAY_WORKED", "REST_DAY_WORKED", "TV_WORKER_DAY", "NON_WORKING_DAY"];
export declare const TIPOS_MOVIMIENTO: readonly ["HOLIDAY_WORKED", "REST_DAY_WORKED", "TV_WORKER_DAY", "NON_WORKING_DAY", "MANUAL_ADJUSTMENT", "CONSUMPTION", "EXPIRATION"];
export type TipoMovimiento = (typeof TIPOS_MOVIMIENTO)[number];
export declare const ESTADOS_MOVIMIENTO: readonly ["PENDING_VALIDATION", "AVAILABLE", "USED", "EXPIRED", "CANCELLED"];
export type EstadoMovimiento = (typeof ESTADOS_MOVIMIENTO)[number];
export declare const ETIQUETA_TIPO: Record<TipoMovimiento, string>;
export declare const ETIQUETA_ESTADO: Record<EstadoMovimiento, string>;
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
export declare const REGLA_VENCIMIENTO_POR_DEFECTO: ReglaVencimiento;
export declare function sumarDias(iso: string, dias: number): string;
export declare function diasEntre(desde: string, hasta: string): number;
/** 0 = domingo … 6 = sábado, como `Date.getDay()` y los `dias_semana` de los contratos. */
export declare function diaDeLaSemana(iso: string): number;
/** El vencimiento de lo generado en `fechaOrigen`: el día/mes de la regla del año siguiente (31/03 por defecto). */
export declare function vencimientoDe(fechaOrigen: string, regla?: ReglaVencimiento): string;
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
export declare function campaniaDe<T extends PlazoDeCampania>(fechaOrigen: string, campanias: T[]): T | null;
export declare function vencimientoConCampanias(fechaOrigen: string, regla: ReglaVencimiento | undefined, campanias: PlazoDeCampania[]): string;
/** ¿Se pisan dos períodos? (bordes incluidos) */
export declare const sePisan: (a: {
    desde: string;
    hasta: string;
}, b: {
    desde: string;
    hasta: string;
}) => boolean;
/** Desde cuándo se puede tomar lo generado en `fechaOrigen`: el lunes de la semana siguiente. */
export declare function usableDesde(fechaOrigen: string): string;
export declare const esLote: (m: Pick<MovimientoBase, "cantidad" | "tipo">) => boolean;
export declare const esSalidaActiva: (m: Pick<MovimientoBase, "cantidad" | "estado">) => boolean;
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
export declare function lotesConRestante(movs: MovimientoBase[]): LoteConRestante[];
/** Lo que se puede usar `hoy`: lotes validados, no anulados ni vencidos, con algo restante. */
export declare function lotesDisponibles(movs: MovimientoBase[], hoy: string): LoteConRestante[];
export declare function saldoDe(movs: MovimientoBase[], hoy: string): number;
/**
 * FIFO: de qué lotes sale `cantidad` días tomados el `fechaUso`. Primero el que vence antes (a igual vencimiento, el
 * más viejo). Sólo lotes vigentes ese día. `estricto` exige además que el lote ya se pueda usar (semana siguiente a
 * generarlo): es lo que valida una solicitud. Sin `estricto` (el parte ya dice que se tomó), si no hay lote usable se
 * toma igual de uno vigente, y lo que no alcanza queda `sinCubrir`.
 */
export declare function asignarFIFO(lotes: LoteConRestante[], cantidad: number, fechaUso: string, opciones?: {
    estricto?: boolean;
}): {
    asignaciones: Asignacion[];
    sinCubrir: number;
};
export type Semaforo = "rojo" | "amarillo" | "verde" | "sin_saldo";
export interface ResumenBanco {
    saldo: number;
    generados: number;
    porValidar: number;
    usados: number;
    vencidos: number;
    proximoVencimiento: string | null;
    diasAlProximoVencimiento: number | null;
    porVencer: {
        vencimiento: string;
        cantidad: number;
        dias: number;
    }[];
    semaforo: Semaforo;
}
/** Totales de una persona. `alertas` = umbrales en días (por defecto 60 y 30): el más chico es rojo, el resto amarillo. */
export declare function resumenDe(movs: MovimientoBase[], hoy: string, alertas?: number[]): ResumenBanco;
/** Lotes que vencieron antes de `hoy` y todavía tienen restante: los que la tarea diaria tiene que cerrar. */
export declare function lotesParaVencer(movs: MovimientoBase[], hoy: string): LoteConRestante[];
