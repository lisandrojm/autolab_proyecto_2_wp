import { Types } from "mongoose";
import { type ConfigEscalera, type SugerenciaEscalera } from "../compartido/escaleraContratacion.js";
import { type AntiguedadAlInicio } from "../utils/antiguedadEscalera.js";
/** La configuración del tenant; sin documento guardado, la de fábrica (todo apagado). */
export declare function leerConfigEscalera(tenantId: Types.ObjectId | string): Promise<ConfigEscalera>;
export declare class ErrorEscalera extends Error {
    status: number;
    constructor(message: string, status?: number);
}
/**
 * Guarda lo que manda la pantalla. Además de la regla pura, lo que sólo se sabe con el catálogo (revisión del
 * 29/11/2026): los tipos «indeterminado» y «a prueba» tienen que ser de tiempo indeterminado y estar activos, y los
 * tildados, elegibles (alta temprana, no indeterminados) y activos — lo mismo que ofrecen los selectores.
 */
export declare function guardarConfigEscalera(tenantId: Types.ObjectId, body: any, userId: string): Promise<ConfigEscalera>;
/** Los tipos de contrato para elegir en la pantalla, con su trámite y si se pueden tildar (`elegible`). */
export declare function tiposParaLaEscalera(): Promise<{
    id: string;
    nombre: string;
    activo: boolean;
    esTiempoIndeterminado: boolean;
    tramite: string | null;
    elegible: boolean;
}[]>;
export interface PedidoDeSugerencia {
    /** Para encontrar la respuesta. */
    clave: string;
    userId?: string | null;
    /** Si no hay usuario (o no tiene CUIL cargado): el de la solicitud. */
    cuil?: string | null;
    /** La empleadora del contrato (`companies._id`). */
    empresaId?: string | null;
    /** El tipo de contrato del catálogo (`contratos._id`). */
    tipoId?: string | null;
    /** O el contrato tal como está guardado: el tipo se resuelve con `tipoDelCatalogo` (los de FRAME no tienen `contrato_id`). */
    contrato?: {
        contrato_id?: unknown;
        nombre_contrato?: string | null;
        tipo_contrato_id?: unknown;
    } | null;
    /** "YYYY-MM-DD": inicio del contrato nuevo. */
    inicio: string;
    projectId?: string | null;
    /** El contrato que se renueva (Por vencer): su duración es el último plazo, y se mira si se cumplió. */
    anterior?: {
        alta: string;
        baja: string;
        estadoContrato?: string | null;
    } | null;
    /**
     * Un alta que todavía no tiene tipo (03/12/2026): se calcula con el último tipo de la escalera que la persona tuvo
     * con esa empleadora, o con el primero de la escalera. La respuesta dice qué tipo poner (`tipoId`).
     */
    tipoPorDefecto?: boolean;
}
export interface SugerenciaConContexto extends SugerenciaEscalera {
    antiguedad: AntiguedadAlInicio & {
        empresa: string;
        meses: number | null;
    };
    ultimoPlazoMeses: number | null;
    /** Para mostrar: «Antigüedad con 2030 S.R.L.: 11,6 meses según ARCA (WeProdu: 10,2)». */
    textoAntiguedad: string;
    /** Los nombres del tipo sugerido y de la alternativa, para mostrar sin otro pedido. */
    tipoNombre: string;
    alternativaNombre: string;
}
/**
 * LAS SUGERENCIAS DE UN BLOQUE DE CONTRATOS. `null` para cada uno que no entra (escalera apagada, o el tipo no es
 * un plazo fijo con alta temprana). Las que entran pero no tienen con qué calcular salen «sin_datos» con el motivo.
 */
export declare function sugerenciasEscalera(tenantId: Types.ObjectId | string, pedidos: PedidoDeSugerencia[], hoy?: string): Promise<Map<string, SugerenciaConContexto | null>>;
export interface AntiguedadEnLaFicha {
    empresaId: string;
    empresa: string;
    meses: number;
    fuente: "arca" | "weprodu" | null;
    arca: number | null;
    weprodu: number | null;
    difieren: boolean;
    /** Tiene un plazo fijo de la escalera vigente con esa empleadora. */
    plazoFijoVigente: boolean;
    /** Pasó el umbral con un plazo fijo vigente: corresponde tiempo indeterminado. */
    alerta: string | null;
}
/** Un contrato «a prueba» con la prueba en curso: hasta qué día (`finPrueba`, inclusive). */
export interface PruebaEnLaFicha {
    empresa: string;
    alta: string;
    finPrueba: string;
}
/**
 * LA ANTIGÜEDAD DE UNA PERSONA CON CADA EMPLEADORA, HOY, para la ficha. La alerta del umbral (24 meses) sale sólo si
 * sigue con un plazo fijo vigente con esa empleadora: a quien ya es indeterminado no hay nada que avisarle.
 */
export declare function antiguedadParaLaFicha(tenantId: Types.ObjectId, userId: string, hoy?: string): Promise<{
    activo: boolean;
    umbral: number;
    empresas: AntiguedadEnLaFicha[];
    pruebas: PruebaEnLaFicha[];
}>;
/**
 * ¿YA TRABAJÓ PARA ESTA EMPLEADORA? (29/11/2026, «Pruebas por vencer», punto e). Al elegir el tipo «a prueba» para
 * alguien con antigüedad con esa empleadora, el período de prueba no aplica: el alta lo avisa en rojo (no bloquea).
 * Es la misma antigüedad que la escalera —la mayor entre ARCA y los contratos de WeProdu, a la víspera del inicio—,
 * en días trabajados: lo que importa es si estuvo, no cuánto. `visible: false` con el módulo y la escalera apagados.
 */
export declare function antiguedadConEmpleadora(tenantId: Types.ObjectId, userId: string, empresaId: string, inicio: string): Promise<{
    visible: boolean;
    yaTrabajo: boolean;
    dias: number;
    fuente: "arca" | "weprodu" | null;
    empresa: string;
}>;
