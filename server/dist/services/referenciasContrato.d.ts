import { Types } from "mongoose";
export interface ReferenciasDeContrato {
    bloqueantes: {
        recibos: {
            periodo: string;
            estado: string;
        }[];
        lotesDeRecibos: number;
        renovaciones: number;
        solicitudesDeRenovacion: number;
    };
    informativas: {
        verificacionesArca: number;
        constanciasArca: number;
        logsDeAltas: number;
    };
    totalBloqueantes: number;
    /** Para mostrar: «2 recibos de sueldo (2026-09 firmado, 2026-10 enviado) · 1 renovación». Vacío si no hay. */
    textoBloqueantes: string;
    textoInformativas: string;
}
export declare function referenciasDeContrato(userProjectId: Types.ObjectId | string, idx: number): Promise<ReferenciasDeContrato>;
/**
 * Mueve los recibos de sueldo de un contrato a otro DEL MISMO vínculo (p. ej. quedaron atados al
 * contrato duplicado y hay que anularlo). Filtra por la posición vieja: si algo cambió en el medio, no
 * toca nada que no deba. Devuelve qué movió, para el respaldo/auditoría.
 */
export declare function moverRecibos(userProjectId: Types.ObjectId | string, deIdx: number, aIdx: number): Promise<{
    recibos: string[];
    lotes: string[];
    movidos: number;
    lotesMovidos: number;
}>;
/**
 * LOS RECIBOS DE UNA COPIA, AL CONTRATO ORIGINAL (02/12/2026). Una copia hecha con «Agregar con contrato
 * vigente» vive en OTRO vínculo (otro proyecto), y el armado de recibos a veces le asignó a ella los de la
 * persona (Quinteiro: la sábana de PRODUCTORA quedó en RAMON DESARROLLO). `moverRecibos` sólo mueve dentro
 * del mismo vínculo; esto los pasa al vínculo del original, con su proyecto, posición y clave. Quien llama
 * comprueba que el destino sea el MISMO contrato (misma persona, empleadora, alta y tipo).
 */
export declare function moverRecibosAOtroVinculo(de: {
    userProjectId: Types.ObjectId | string;
    idx: number;
}, a: {
    userProjectId: Types.ObjectId | string;
    idx: number;
    projectId: Types.ObjectId | string;
    nombreProyecto: string;
}): Promise<{
    recibos: string[];
    lotes: string[];
    movidos: number;
    lotesMovidos: number;
}>;
