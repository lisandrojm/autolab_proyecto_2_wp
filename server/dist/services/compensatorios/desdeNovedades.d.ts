import { Types } from "mongoose";
import { type FeriadoDelDia } from "../../compartido/compensatorios/generacion.js";
/**
 * BANCO DE COMPENSATORIOS (15/12/2026): el parte (novedad) → el banco. Se llama al crear, editar y borrar una
 * novedad, y desde «Reprocesar partes» (feriados cargados después, o partes viejos). Es IDEMPOTENTE: compara lo que
 * el parte dice hoy con los movimientos que ya generó (por `claveOrigen`) y sólo cambia la diferencia.
 *
 *   · Generado («nov:<parte>:<persona>:gen»): nace POR VALIDAR. Si el parte deja de decir que trabajó, se anula
 *     (si ya se usó, queda marcado para revisar). Si vuelve a decirlo, se reactiva por validar.
 *   · Tomado según el parte («nov:<parte>:<persona>:consumo»): descuenta aunque no haya solicitud (decisión del
 *     usuario). Si el día ya lo cubre una solicitud aprobada, no se descuenta dos veces.
 *   · Una solicitud aprobada para ese día y el parte lo marca TRABAJANDO: se revierte el consumo de ese día.
 */
export interface AccionNovedad {
    accion: "generar" | "reactivar" | "actualizar" | "anular_generado" | "descontar" | "anular_descuento" | "revertir_solicitud";
    userId: string;
    detalle: string;
}
export declare function feriadoDelDia(tenantId: Types.ObjectId, fecha: string): Promise<FeriadoDelDia | null>;
/**
 * Un parte cambia el franco de los OTROS días de esa semana de un rotativo (el sexto día depende de los otros cinco):
 * al guardar o borrar uno se vuelven a revisar los demás partes del proyecto de esa semana. Sólo si el proyecto
 * tiene algún contrato rotativo y la configuración genera por franco.
 */
export declare function resincronizarSemana(tenantId: Types.ObjectId, projectId: unknown, fecha: string, salvoId: unknown, actorId?: string | null): Promise<number>;
export declare function sincronizarNovedad(tenantId: Types.ObjectId | string, novedadId: Types.ObjectId | string, opciones?: {
    enSeco?: boolean;
    actorId?: string | null;
}): Promise<AccionNovedad[]>;
/**
 * Para los handlers de Novedades: nunca hace fallar el parte. Después revisa los otros partes de la semana (rotativos).
 * `parte`: fecha y proyecto del parte, para cuando se borró y ya no se puede leer.
 */
export declare function sincronizarNovedadSinFallar(tenantId: unknown, novedadId: unknown, actorId?: string | null, parte?: {
    date?: unknown;
    projectId?: unknown;
} | null): void;
/**
 * UN CONTRATO DE FRANCO QUE LLEGA DESPUÉS DEL PARTE (16/12/2026). Lo normal es que el contrato «Servicios Franco»
 * se apruebe al día siguiente de cargado el parte: al aprobarlo (o anularlo) se vuelven a revisar los partes del
 * proyecto en sus días, para que el compensatorio aparezca (o se anule) sin tener que reprocesar a mano. Sólo con
 * tipos «Es franco trabajado» y hasta 62 días. Nunca hace fallar a quien lo llama.
 */
export declare function resincronizarPorContratoSinFallar(tenantId: unknown, projectId: unknown, contrato: any, actorId?: string | null): void;
