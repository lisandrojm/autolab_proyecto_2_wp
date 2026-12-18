import { Types } from "mongoose";
import { type MovimientoBase } from "../../compartido/compensatorios/reglas.js";
/**
 * BANCO DE COMPENSATORIOS (15/12/2026): lectura del ledger. El saldo se calcula siempre desde los movimientos
 * (`compartido/compensatorios/reglas.ts`); acá sólo se traen y se arma el resumen.
 */
export declare const PERMISO_ADMIN_COMPENSATORIOS = "admin_compensatorios:view";
export declare const PERMISO_CONFIG_COMPENSATORIOS = "config_compensatorios:view";
export declare class ErrorCompensatorio extends Error {
    status: number;
    codigo?: string;
    constructor(message: string, status?: number, codigo?: string);
}
export declare const oid: (v: unknown) => Types.ObjectId;
/** Los movimientos como los quieren las reglas (ids en string). */
export declare function aBase(m: any): MovimientoBase;
export declare function movimientosDe(tenantId: Types.ObjectId | string, userId: Types.ObjectId | string): Promise<any[]>;
/** Los días pedidos que esperan aprobación, por persona: están reservados, todavía no descontados (18/12/2026). */
export declare function pendientesPorPersona(tenantId: Types.ObjectId | string, userIds: unknown[]): Promise<Map<string, number>>;
export declare function resumenDePersona(tenantId: Types.ObjectId | string, userId: Types.ObjectId | string, hoy?: string): Promise<{
    resumen: import("../../compartido/compensatorios/reglas.js").ResumenBanco;
    pendientes: number;
    disponibles: number;
    movimientos: any[];
    config: {
        alertasVencimientoDias: number[];
        avisoMinimoDias: number;
        maximoContinuoDias: number;
        cancelacionHastaDiasAntes: number;
    };
}>;
/**
 * ¿Puede `quien` ver el banco de `userId`? La propia persona, el admin del módulo, o quien está en su cadena de
 * aprobación (su supervisor de área/turno o el coordinador del proyecto).
 */
export declare function puedeVerPersona(tenantId: Types.ObjectId | string, quien: string, userId: string, esAdmin: boolean): Promise<boolean>;
/**
 * LA TABLA DEL BANCO: una fila por persona con movimientos, con su resumen. El admin ve a todos; supervisores y
 * coordinadores, a la gente de los proyectos que tienen a cargo (o de la que validan algo).
 */
export declare function tablaDelBanco(tenantId: Types.ObjectId, quien: string, esAdmin: boolean, hoy?: string): Promise<{
    filas: {
        userId: string;
        persona: any;
        cuil: any;
        proyectoIds: string[];
        pendientes: number;
        resumen: import("../../compartido/compensatorios/reglas.js").ResumenBanco;
    }[];
    proyectos: {
        _id: string;
        name: any;
        clientId: string;
    }[];
    clientes: {
        _id: string;
        name: any;
    }[];
}>;
