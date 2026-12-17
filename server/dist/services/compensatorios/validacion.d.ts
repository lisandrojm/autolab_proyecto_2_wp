import { Types } from "mongoose";
import { type AccionNovedad } from "./desdeNovedades.js";
export declare function bandejaDeValidacion(tenantId: Types.ObjectId, quien: string, esAdmin: boolean): Promise<any[]>;
/**
 * Lo que movió un parte en el banco (generados y descuentos, sin los anulados), para el detalle de la novedad
 * en el escritorio. Lo ve el admin del módulo, quien cargó el parte o quien valida lo que generó.
 */
export declare function deLaNovedad(tenantId: Types.ObjectId, novedadId: string, quien: string, esAdmin: boolean): Promise<any[]>;
export declare function contarPorValidar(tenantId: Types.ObjectId, quien: string, esAdmin: boolean): Promise<number>;
export declare function validarEnLote(tenantId: Types.ObjectId, ids: string[], accion: "confirmar" | "rechazar", quien: string, esAdmin: boolean, motivo?: string): Promise<{
    hechos: number;
    saltados: string[];
}>;
export interface AltaManual {
    userId: string;
    cantidad: number;
    fecha: string;
    comentario: string;
    projectId?: string | null;
}
/** Alta manual (+ suma un lote ya validado; − descuenta FIFO). Comentario obligatorio: el ledger es la auditoría. */
export declare function altaManual(tenantId: Types.ObjectId, a: AltaManual, quien: string): Promise<any>;
/** Vuelve a pasar los partes de un período por el banco (feriados cargados después, partes viejos). En seco por defecto. */
export declare function reprocesarPartes(tenantId: Types.ObjectId, desde: string, hasta: string, opciones: {
    enSeco: boolean;
    actorId: string;
}): Promise<{
    partes: number;
    porAccion: Record<string, number>;
    acciones: (AccionNovedad & {
        novedadId: string;
    })[];
    enSeco: boolean;
}>;
