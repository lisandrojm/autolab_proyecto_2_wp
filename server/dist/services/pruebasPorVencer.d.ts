import { Types } from "mongoose";
import { type EstadoPrueba } from "../compartido/pruebasPorVencer.js";
export declare const NOVEDAD_PRUEBA_NO_SIGUE = "prueba_no_sigue";
export declare class ErrorPrueba extends Error {
    status: number;
    constructor(message: string, status?: number);
}
export interface PruebaPorVencer {
    userProjectId: string;
    /** Posición del contrato en `UserProject.contracts`: su identidad (con `userProjectId`). */
    indice: number;
    userId: string;
    nombre: string;
    projectId: string;
    proyectoNombre: string;
    clienteNombre: string;
    empresa: string;
    contrato: string;
    /** "YYYY-MM-DD" */
    fechaAlta: string;
    /** "YYYY-MM-DD": el último día de la prueba. */
    finPrueba: string;
    /** Negativo: la prueba ya terminó (superada sin evaluación). */
    diasRestantes: number;
    estado: Extract<EstadoPrueba, "por_vencer" | "urgente" | "superada_sin_evaluacion">;
}
export interface TareaDeBaja {
    id: string;
    userId: string;
    nombre: string;
    projectId: string;
    proyectoNombre: string;
    /** "YYYY-MM-DD": hasta cuándo notificar y hacer la baja en ARCA. */
    limite: string;
    atrasada: boolean;
    comentario: string;
    decididoPorNombre: string;
    decididoEl: string;
    estado: "abierta" | "hecha";
    cerradaPorNombre: string | null;
    cerradaEl: string | null;
}
export interface ListaDePruebas {
    activo: boolean;
    esAdmin: boolean;
    /** Por vencer (las urgentes primero). */
    porVencer: PruebaPorVencer[];
    /** Pasó el último día y nadie decidió: «prueba superada sin evaluación». */
    sinEvaluacion: PruebaPorVencer[];
    /** Sólo para Admin: las abiertas, y las cerradas en los últimos 30 días (con quién y cuándo). */
    tareas: TareaDeBaja[];
    avisoPruebaDias: number;
    urgentePruebaDias: number;
}
/** ¿Es Admin (o SuperAdmin) del tenant? Por su rol principal o por alguno de sus roles. */
export declare function esAdminDelTenant(tenantId: Types.ObjectId, userId: string, primaryRole?: string | null): Promise<boolean>;
/** Los Admin del tenant: a quienes les llega la tarea de baja. */
export declare function adminsDelTenant(tenantId: Types.ObjectId): Promise<string[]>;
/**
 * ¿ESTE CONTRATO ESTÁ EN PERÍODO DE PRUEBA HOY? Para el filtro «En período de prueba» de Gestionar Equipo (29/11/2026):
 * del tipo «a prueba» (también los de FRAME, por `tipoDelCatalogo`), sin baja, no anulado, con la prueba sin terminar.
 * `null` con el módulo apagado.
 */
export declare function detectorDePruebaEnCurso(tenantId: Types.ObjectId | string, hoy?: string): Promise<((c: any) => boolean) | null>;
export declare const olvidarPruebasPorVencer: () => void;
export declare function listarPruebasPorVencer(tenantId: Types.ObjectId, userId: string, primaryRole?: string | null, hoy?: string, sinCache?: boolean): Promise<ListaDePruebas>;
/**
 * La tarjeta del inicio: el número (las urgentes que ve y, si es Admin, las tareas de baja abiertas) y si se muestra
 * (módulo prendido, y algo que ver o ser Admin: un supervisor sin pruebas no tiene por qué ver una tarjeta vacía).
 */
export declare function contarPruebasPorVencer(tenantId: Types.ObjectId, userId: string, primaryRole?: string | null): Promise<{
    count: number;
    visible: boolean;
}>;
/**
 * «SIGUE» O «NO SIGUE». El permiso ES la lista: sólo se decide sobre una prueba que hoy le aparece a quien decide (por
 * vencer o superada sin evaluación). «No sigue» abre la tarea de baja y les avisa a los Admin.
 */
export declare function decidirPrueba(tenantId: Types.ObjectId, quienId: string, primaryRole: string | null | undefined, body: any): Promise<{
    ok: true;
}>;
/**
 * «HECHA»: la cierra el primer Admin que la marca, para todos. Atómico: sólo se actualiza si sigue abierta; si otro
 * llegó antes, se contesta quién y cuándo (la regla del mensaje está en `cerrarTarea`).
 */
export declare function cerrarTareaDeBaja(tenantId: Types.ObjectId, tareaId: string, quienId: string, primaryRole: string | null | undefined): Promise<{
    ok: true;
}>;
