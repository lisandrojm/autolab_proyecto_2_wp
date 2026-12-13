export type CobraEn = "propia" | "tercero" | "ambas";
export interface CuentaDeTercero {
    /** Nombre y apellido o razón social del titular: quien factura. */
    nombre: string;
    /** CUIT/CUIL del titular, 11 dígitos sin guiones. Es lo que trae la factura. */
    cuit: string;
    /** Qué es de la persona: «Productora propia», «Cónyuge»… Texto libre, opcional. */
    vinculo?: string;
    email?: string;
    tipoEntidadFinanciera?: string;
    bancoId?: number | null;
    tipoDeCuentaBancaria?: string;
    cbu?: string;
    aliasBancario?: string;
    nroDeCuentaBancaria?: string;
    creadaEl?: string | Date;
}
/** La cuenta como se guarda: CUIT y CBU sólo dígitos, textos sin espacios de más, sin campos vacíos. Puro. */
export declare function normalizarCuentaDeTercero(c: Partial<CuentaDeTercero> | null | undefined): CuentaDeTercero;
/** Lo que le falta a una cuenta de tercero para guardarse. Vacío = está bien. Puro. */
export declare function faltasDeCuentaDeTercero(c: Partial<CuentaDeTercero>): string[];
/** ¿La persona tiene cargada una cuenta a su nombre? Basta con algún dato de cuenta. Puro. */
export declare function tieneCuentaPropia(m: {
    cbu?: unknown;
    aliasBancario?: unknown;
    bancoId?: unknown;
    nroDeCuentaBancaria?: unknown;
} | null | undefined): boolean;
/** A nombre de quién se cobra; sin elegir, la propia. Puro. */
export declare const cobraEnDe: (m: {
    cobraEn?: unknown;
} | null | undefined) => CobraEn;
/** Las cuentas de terceros que cuentan para cobrar: con `cobraEn` propia no cuenta ninguna. Puro. */
export declare function tercerosParaCobrar(m: {
    cobraEn?: unknown;
    cuentasDeTerceros?: unknown;
} | null | undefined): CuentaDeTercero[];
/** ¿Hay al menos un tercero completo (entidad + CBU o alias) para pagarle? Puro. */
export declare const hayTerceroConCuenta: (m: Parameters<typeof tercerosParaCobrar>[0]) => boolean;
/** La expresión para buscar un CUIT tipeado con o sin guiones («20-12345678-9» o «20123456789»). `null` si no son dígitos suficientes. Puro. */
export declare function regexCuitParcial(texto: string, minimo?: number): string | null;
