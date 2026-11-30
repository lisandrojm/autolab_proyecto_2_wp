import { type RelacionParaAntiguedad } from "./antiguedadArca.js";
import { type MedidaAntiguedad } from "../compartido/escaleraContratacion.js";
/**
 * LA ANTIGÜEDAD PARA LA ESCALERA DE CONTRATACIÓN: con UNA empleadora, a la fecha de INICIO del contrato nuevo.
 *
 * SIEMPRE LAS DOS CUENTAS, Y GANA LA MAYOR (29/11/2026, pedido del usuario). La sincronización con ARCA está
 * incompleta (octubre de 2026 trajo 102 de 157), y quedarse corto es el error caro: se pasa el umbral de 24 meses
 * sin alerta. Se calcula con las relaciones de ARCA y con los contratos de WeProdu de la misma empleadora —con fecha
 * de alta, fusionando los que se solapan—, y se usa la mayor. Se dice de dónde salió y si difieren en más de 30 días.
 *
 * «A la fecha de inicio»: se calcula con «hoy» = el día anterior al inicio. Así la relación en curso (la que vence y
 * se renueva) cuenta entera hasta que empieza la renovación, y lo que arranca el día del inicio o después no cuenta.
 *
 * Puro: las relaciones y los contratos llegan ya filtrados por persona y empleadora.
 */
export interface TramoDeContrato {
    /** "YYYY-MM-DD" */
    alta: string;
    /** "YYYY-MM-DD", o `null` si no tiene fin (sigue abierto). */
    baja: string | null;
}
export interface AntiguedadAlInicio {
    /** Los días que cuentan: la mayor de las dos. */
    dias: number;
    fuente: "arca" | "weprodu" | null;
    /** Lo que da cada una; `null` si esa fuente no tiene nada. */
    arca: number | null;
    weprodu: number | null;
    /** Las dos tienen dato y difieren en más de 30 días. */
    difieren: boolean;
}
/** Más de esto entre ARCA y WeProdu se marca: algo falta de un lado. */
export declare const DIFERENCIA_QUE_SE_MARCA = 30;
export declare function antiguedadAlInicio(a: {
    relacionesArca: RelacionParaAntiguedad[];
    contratos: TramoDeContrato[];
    inicio: string;
    medida: MedidaAntiguedad;
}): AntiguedadAlInicio;
