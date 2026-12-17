export declare const CBU_LARGO = 22;
/** ¿Los dos dígitos verificadores cierran? Sólo con los 22 dígitos. Puro. */
export declare function cbuValido(valor: unknown): boolean;
/**
 * Qué está mal en un CBU completo, en palabras para quien lo cargó. `null` si está bien, vacío o
 * todavía incompleto (el largo lo avisa el contador). Puro.
 */
export declare function errorDeCbu(valor: unknown): string | null;
export interface DatosDelCbu {
    /** CVU = billetera virtual (empieza con 000). */
    esCvu: boolean;
    /** Código BCRA de la entidad (los 3 primeros dígitos), en un CBU. */
    codigoEntidad?: number;
    /** Los 4 dígitos de la sucursal, en un CBU. */
    sucursal?: string;
    /** Código del proveedor de la billetera (4 dígitos), en un CVU. */
    codigoProveedor?: string;
}
/** Lo que dice el número por sí solo. `null` si no es un CBU/CVU válido. Puro. */
export declare function datosDelCbu(valor: unknown): DatosDelCbu | null;
/** Una entidad del ABM, con lo mínimo para elegirla. */
export interface EntidadDelCatalogo {
    name?: string;
    tipoEntidad?: string;
    activo?: boolean;
    data?: {
        id?: number | string | null;
    } | null;
}
export interface EntidadDeducida {
    /** Tipo de entidad financiera a elegir (`banco`, `billetera_virtual`…). */
    tipoEntidadFinanciera: string;
    /** El `data.id` de la entidad en el ABM, si se encontró. */
    bancoId?: number;
    /** Su nombre, para mostrarlo. */
    nombre?: string;
    esCvu: boolean;
}
/**
 * La entidad que corresponde al CBU según el ABM. Un CBU: el banco cuyo `data.id` es el código BCRA
 * (sólo los de tipo banco, que son los que tienen ese código como id). Un CVU: billetera virtual, y la
 * billetera si es un proveedor conocido. `null` si el CBU no es válido. Puro.
 */
export declare function entidadDelCbu(valor: unknown, catalogo: EntidadDelCatalogo[] | null | undefined): EntidadDeducida | null;
/**
 * Qué cambiar en el formulario para que tipo y entidad coincidan con el CBU. Vacío = ya coinciden (o el
 * CBU no dice nada). Se aplica solo al terminar de escribir el CBU, y como sugerencia («Usar …») si
 * después se cambia la entidad a mano.
 *
 * · CBU de un banco del ABM → tipo banco y ese banco.
 * · CBU de un código que no está en el ABM → no se toca nada, salvo que diga billetera (un CBU no es de
 *   una billetera: pasa a banco y se vacía la entidad). Las compañías financieras y cajas de crédito
 *   tienen otros códigos: si se eligió una, se respeta.
 * · CVU → billetera virtual, y la billetera si se la reconoce. Puro.
 */
export declare function cambiosPorCbu(valor: unknown, actual: {
    tipoEntidadFinanciera?: string | null;
    bancoId?: number | string | null;
}, catalogo: EntidadDelCatalogo[] | null | undefined): {
    tipoEntidadFinanciera?: string;
    bancoId?: number | null;
};
