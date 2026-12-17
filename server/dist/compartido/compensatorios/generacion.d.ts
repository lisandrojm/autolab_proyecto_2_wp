import { type TipoMovimiento } from "./reglas.js";
/**
 * BANCO DE COMPENSATORIOS (15/12/2026): qué dice un parte (novedad) sobre el banco de cada persona.
 *
 * GENERA (un lote DISPONIBLE: desde el 17/12/2026 no pasa por «Días por validar», decisión del usuario) quien TRABAJÓ ese día —presente, tarde, o reemplazando a otro— si:
 *   · el día es feriado de un tipo que genera (Configuración › Feriados + configuración del banco). El 12/08 se
 *     carga como «Convencional»; «No laborable» y «Feriado Puente» cuentan como no laborable trabajado; o
 *   · es su FRANCO: decisión del usuario (15/12), franco = un día que NO está en los días de la semana de su
 *     contrato de esquema FIJO. Contratos por días sueltos o sin días cargados no generan solos: alta manual.
 *   · ROTATIVOS: NO generan solos (16/12/2026, decisión del usuario; el 15/12 se había probado «por cantidad
 *     semanal» y se sacó: no se sabe de antemano qué día es franco y el cálculo era una aproximación).
 *   · CONTRATO DE FRANCO (16/12/2026, decisión del usuario): el franco lo dice el contrato. Un contrato de un
 *     TIPO marcado «Es franco trabajado» (p. ej. «Servicios Franco», que además paga ese día con sus propios
 *     valores): si ese día tiene uno y figura presente, es franco, sin mirar los días de los otros contratos.
 *   Enroques y cambios de turno NO generan por franco (sí si el día es feriado), pedido del usuario.
 *
 * DESCUENTA (decisión del usuario, 15/12) quien figura ausente con motivo «Compensatorio(s)», haya o no solicitud.
 */
export interface FilaDelParte {
    employeeId?: unknown;
    status?: string;
    absenceReason?: string | null;
    replacementId?: unknown;
}
export interface FeriadoDelDia {
    nombre: string;
    tipo: string;
}
export interface ContratoDelDia {
    diasSemana: number[];
    /** Cuántos días de la semana trabaja (1 a 7). Con rotativo, entre los de `diasSemana`. */
    diasPorSemana?: number | null;
    rotativo: boolean;
    fechasTrabajadas: string[];
    /** El tipo de contrato está marcado «Es franco trabajado» (16/12/2026). */
    esFrancoTrabajado?: boolean;
}
export interface ConfigGeneracion {
    tiposDeFeriadoQueGeneran: string[];
    generaPorFranco: boolean;
    diasPorFeriado: number;
    diasPorFranco: number;
}
export declare const esMotivoCompensatorio: (motivo: unknown) => boolean;
export declare const esEnroqueOCambioDeTurno: (motivo: unknown) => boolean;
export interface PersonasDelParte {
    /** Quien trabajó: userId → ¿estaba por un enroque / cambio de turno? */
    trabajaron: Map<string, {
        enroque: boolean;
    }>;
    /** Quien figura ausente por compensatorio (y no trabajó en ninguna otra fila del mismo parte). */
    tomaron: Set<string>;
}
export declare function personasDelParte(filas: FilaDelParte[] | null | undefined): PersonasDelParte;
export declare function tipoPorFeriado(tipoFeriado: string): TipoMovimiento;
/** ¿Tiene ese día un contrato de un tipo «Es franco trabajado»? Por días sueltos, sólo en los días marcados. */
export declare function francoPorContrato(fecha: string, contratos: ContratoDelDia[]): boolean;
/** ¿Es franco para esta persona? Sólo con contratos de esquema fijo y días cargados, y ninguno con ese día. */
export declare function esFranco(fecha: string, todos: ContratoDelDia[]): boolean;
export interface Generacion {
    tipo: TipoMovimiento;
    cantidad: number;
    feriado: FeriadoDelDia | null;
}
/**
 * Lo que genera haber trabajado `fecha`: feriado primero (un solo compensatorio por día), si no franco.
 */
export declare function queGenera(fecha: string, feriado: FeriadoDelDia | null, contratos: ContratoDelDia[], enroque: boolean, config: ConfigGeneracion): Generacion | null;
