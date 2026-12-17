import { Types } from "mongoose";
import { type TipoMovimiento } from "../../compartido/compensatorios/reglas.js";
/** Lote consumido entero → USED; con algo restante → AVAILABLE. */
export declare function recalcularLotes(tenantId: Types.ObjectId | string, userId: Types.ObjectId | string): Promise<void>;
/** Cubre, con los lotes disponibles, lo que las salidas dejaron sin cubrir (de la más vieja a la más nueva). */
export declare function saldarDeudas(tenantId: Types.ObjectId | string, userId: Types.ObjectId | string): Promise<void>;
export interface SalidaNueva {
    tenantId: Types.ObjectId | string;
    userId: Types.ObjectId | string;
    tipo: Extract<TipoMovimiento, "CONSUMPTION" | "MANUAL_ADJUSTMENT">;
    /** Días que salen, en positivo. */
    dias: number;
    fecha: string;
    claveOrigen?: string | null;
    novedadId?: Types.ObjectId | string | null;
    attendanceId?: Types.ObjectId | string | null;
    solicitudId?: Types.ObjectId | string | null;
    projectId?: Types.ObjectId | string | null;
    /** Una solicitud exige saldo usable ese día (semana siguiente, no vencido); el parte descuenta igual. */
    estricto?: boolean;
    creadoPor?: Types.ObjectId | string | null;
    comentario?: string;
}
export declare function registrarSalida(s: SalidaNueva): Promise<any>;
/**
 * Anula un movimiento. Un lote que ya se usó (alguna salida activa sale de él) no se anula: se marca para revisar
 * y se devuelve `false`. Una salida anulada devuelve sus días y puede cubrir deudas de otras.
 */
export declare function anularMovimiento(mov: any, motivo: string, por?: Types.ObjectId | string | null): Promise<boolean>;
