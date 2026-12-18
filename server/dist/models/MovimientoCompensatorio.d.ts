import mongoose, { Document, Types } from "mongoose";
import { type EstadoMovimiento, type TipoMovimiento } from "../compartido/compensatorios/reglas.js";
/**
 * BANCO DE COMPENSATORIOS (15/12/2026): una fila por evento. El saldo NO se guarda: se calcula sumando
 * (`compartido/compensatorios/reglas.ts`). Nunca se borra un movimiento: se anula (`CANCELLED`).
 *
 *   · Lotes (cantidad > 0): feriado / franco / 12 de agosto / no laborable trabajado, o ajuste manual +.
 *     Los que nacen de un parte arrancan `AVAILABLE` (desde el 17/12/2026; antes `PENDING_VALIDATION` y había que validarlos), y a `USED`
 *     cuando se consumieron enteros (vuelven a `AVAILABLE` si se revierte el consumo).
 *   · Salidas (cantidad < 0): consumo (solicitud aprobada o parte con «Compensatorios»), ajuste manual −,
 *     vencimiento. `asignaciones` = de qué lotes salió (FIFO); `sinCubrir` = lo que no alcanzó.
 *
 * `claveOrigen` hace idempotente lo automático: «nov:<novedad>:<persona>:gen» (lo generado por un parte),
 * «nov:<novedad>:<persona>:consumo» (lo tomado según un parte), «sol:<solicitud>:<fecha>» (lo de una solicitud),
 * «venc:<lote>». Volver a procesar lo mismo encuentra la fila en vez de duplicarla.
 */
export interface IMovimientoCompensatorio extends Document {
    tenantId: Types.ObjectId;
    userId: Types.ObjectId;
    tipo: TipoMovimiento;
    cantidad: number;
    fechaOrigen: string;
    vencimiento?: string | null;
    estado: EstadoMovimiento;
    claveOrigen?: string | null;
    novedadId?: Types.ObjectId | null;
    attendanceId?: Types.ObjectId | null;
    solicitudId?: Types.ObjectId | null;
    movimientoOrigenId?: Types.ObjectId | null;
    projectId?: Types.ObjectId | null;
    feriado?: {
        nombre: string;
        tipo: string;
    } | null;
    asignaciones?: {
        movimientoId: Types.ObjectId;
        cantidad: number;
    }[];
    sinCubrir?: number;
    validadoPor?: Types.ObjectId | null;
    validadoEn?: Date | null;
    comentario?: string;
    anulacion?: {
        por?: Types.ObjectId | null;
        at: Date;
        motivo: string;
    } | null;
    creadoPor?: Types.ObjectId | null;
    /** Quiénes pueden validar lo generado por un parte: quien lo cargó (el supervisor de esa gente) y el coordinador del proyecto. El admin, siempre. */
    validadores?: Types.ObjectId[];
    /** Algo que una persona tiene que mirar (p. ej. el parte ya no lo marca trabajando pero el día ya se usó). */
    aRevisar?: string | null;
    /** Umbrales de aviso de vencimiento ya avisados (60, 30): la tarea diaria no los repite. */
    alertas?: number[];
    importacionId?: string | null;
    /**
     * SALDO ARRASTRADO DE UNA PLANILLA (18/12/2026): la planilla ya contaba los feriados trabajados hasta este día
     * (inclusive), así que los partes no los generan de nuevo para esta persona. Ver `saldoInicial.ts`.
     */
    cubreFeriadosHasta?: string | null;
    createdAt: Date;
    updatedAt: Date;
}
export declare const MovimientoCompensatorio: mongoose.Model<IMovimientoCompensatorio, {}, {}, {}, mongoose.Document<unknown, {}, IMovimientoCompensatorio, {}, {}> & IMovimientoCompensatorio & Required<{
    _id: Types.ObjectId;
}> & {
    __v: number;
}, any>;
