import { Types } from "mongoose";
/** ¿El tipo de contrato (`Contrato._id`) es «Se suma a un contrato vigente»? */
export declare function esTipoAgregado(contratoId: unknown): Promise<boolean>;
/** Los `_id` de los tipos «Se suma a un contrato vigente». */
export declare function idsDeTiposAgregados(): Promise<Set<string>>;
/** El rango que pide el agregado: de su alta a su baja, o de la primera a la última de sus fechas sueltas. */
export declare function rangoDelAgregado(desde: unknown, hasta: unknown, fechas?: unknown[]): {
    desde: string;
    hasta: string;
} | null;
/**
 * El contrato vigente al que se suma: de la persona en el proyecto, no anulado, que no sea otro agregado y que
 * cubra todo el rango. Si hay varios, el de alta más reciente. `null` si no tiene.
 */
export declare function contratoVigenteParaAgregado(projectId: unknown, userId: unknown, rango: {
    desde: string;
    hasta: string;
}): Promise<{
    upId: Types.ObjectId;
    idx: number;
    contrato: any;
} | null>;
export declare const MENSAJE_SIN_VIGENTE = "Este tipo de contrato se suma a un contrato vigente, y la persona no tiene uno en este proyecto que cubra esas fechas.";
