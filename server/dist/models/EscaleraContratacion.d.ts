import mongoose, { Types } from "mongoose";
/**
 * LA CONFIGURACIÓN DE LA ESCALERA DE CONTRATACIÓN, UNA POR TENANT (29/11/2026).
 *
 * Qué plazo sugerir al renovar o dar de alta un plazo fijo según la antigüedad de la persona (el cálculo es puro y
 * está en `compartido/escaleraContratacion.ts`). Configuración → Contratos → Escalera.
 *
 * Todo nace APAGADO: la escalera (`activo`) y el preaviso largo de Por vencer (`preavisoActivo`) son dos
 * interruptores separados —el usuario quiere poder prender el preaviso sin la escalera—. Sin documento guardado
 * vale lo de fábrica (`CONFIG_ESCALERA_POR_DEFECTO`), o sea apagado.
 *
 * Los tipos «a prueba» e «indeterminado» se eligen POR ID del catálogo `contratos`: no se asume que existan por nombre.
 */
export interface IEscaleraContratacion {
    tenantId: Types.ObjectId;
    activo: boolean;
    preavisoActivo: boolean;
    hitosMeses: number[];
    topeMeses: number;
    topeSaltoMeses: number | null;
    medida: "diasTrabajados" | "antiguedadDesdePrimeraAlta";
    tipoAPruebaId: Types.ObjectId | null;
    tipoIndeterminadoId: Types.ObjectId | null;
    /** Los tipos a los que aplica, tildados (revisión del 29/11/2026). De fábrica, ninguno. */
    tiposIncluidosIds: Types.ObjectId[];
    /** El vencimiento sugerido se corre a fin de mes (prendido de fábrica). */
    terminarAFinDeMes: boolean;
    /** Meses del período de prueba del tipo «a prueba» (6 de fábrica). */
    mesesDePrueba: number;
    /** «Pruebas por vencer» (29/11/2026): prendido, aviso y urgencia en días. Apagado de fábrica e independiente de `activo`. */
    pruebasActivo: boolean;
    avisoPruebaDias: number;
    urgentePruebaDias: number;
    actualizadoPor?: Types.ObjectId;
}
export declare const EscaleraContratacion: mongoose.Model<IEscaleraContratacion, {}, {}, {}, mongoose.Document<unknown, {}, IEscaleraContratacion, {}, {}> & IEscaleraContratacion & {
    _id: Types.ObjectId;
} & {
    __v: number;
}, any>;
