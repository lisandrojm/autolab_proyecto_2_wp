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
export declare function resumenDePersona(tenantId: Types.ObjectId | string, userId: Types.ObjectId | string, hoy?: string): Promise<{
    resumen: import("../../compartido/compensatorios/reglas.js").ResumenBanco;
    movimientos: any[];
}>;
/**
 * ¿Puede `quien` ver el banco de `userId`? La propia persona, el admin del módulo, o quien está en su cadena de
 * aprobación (su supervisor de área/turno o el coordinador del proyecto).
 */
export declare function puedeVerPersona(tenantId: Types.ObjectId | string, quien: string, userId: string, esAdmin: boolean): Promise<boolean>;
