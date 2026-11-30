/**
 * PRUEBAS POR VENCER (29/11/2026): los contratos del tipo «a prueba» cuyo período de prueba termina, y qué se decidió.
 *
 * Un contrato «a prueba» es por tiempo indeterminado con período de prueba: no tiene fecha de baja y a ARCA no va nada
 * por esto. Lo que vence es la PRUEBA (`mesesDePrueba` desde el alta, ver `finDePrueba` en `escaleraContratacion.ts`):
 * hasta ese día se puede extinguir sin causa ni indemnización. Por eso hay que decidir antes:
 *   · «Sigue»: no cambia nada, sale de la lista.
 *   · «No sigue»: NO da de baja nada. Crea una TAREA para los Admin del tenant con la fecha límite (notificar a la
 *     persona y hacer la baja en ARCA antes de ese día). El primero que la marca hecha la cierra para todos.
 *   · Sin decisión pasado el último día: «prueba superada sin evaluación», en una lista aparte.
 *
 * Puro, sin Mongo ni reloj: lo usan el server (la lista, el contador, las decisiones) y los tests.
 */
export type EstadoPrueba = "fuera" | "por_vencer" | "urgente" | "decidida" | "superada_sin_evaluacion";
export declare const AVISO_PRUEBA_DIAS_POR_DEFECTO = 45;
export declare const URGENTE_PRUEBA_DIAS_POR_DEFECTO = 15;
/**
 * EN QUÉ ESTÁ UNA PRUEBA HOY. `finPrueba` es el ÚLTIMO día de la prueba (ese día todavía se puede decidir: urgente).
 *   decidida                  ya hay «Sigue» o «No sigue» → no se lista entre las pendientes
 *   superada_sin_evaluacion   el último día ya pasó y nadie decidió
 *   urgente                   faltan `urgenteDias` o menos
 *   por_vencer                faltan `avisoDias` o menos
 *   fuera                     falta más: todavía no se avisa
 */
export declare function estadoDePrueba(a: {
    finPrueba: string;
    hoy: string;
    avisoDias: number;
    urgenteDias: number;
    decidida: boolean;
}): EstadoPrueba;
/** Días que faltan para el último día de la prueba (negativo: ya pasó). */
export declare const diasParaFinDePrueba: (finPrueba: string, hoy: string) => number;
export type DecisionPrueba = "sigue" | "no_sigue";
/** El motivo por el que no se puede guardar la decisión, o `null`. «No sigue» exige un comentario: es lo que lee el admin que hace la baja. */
export declare function validarDecision(d: {
    decision: unknown;
    comentario?: unknown;
}): string | null;
/**
 * LA TAREA DE BAJA de un «No sigue»: el límite es el último día de la prueba. Si se decide tarde (prueba ya superada),
 * la tarea nace ATRASADA: la baja sin causa ya no aplica igual, y el admin tiene que saberlo.
 */
export declare function tareaDeBaja(a: {
    finPrueba: string;
    hoy: string;
}): {
    estado: "abierta";
    limite: string;
    atrasada: boolean;
};
export interface TareaParaCerrar {
    estado: "abierta" | "hecha";
    cerradaPor?: string | null;
    cerradaPorNombre?: string | null;
    cerradaEl?: Date | string | null;
}
/**
 * CERRAR LA TAREA: la cierra el PRIMER admin que la marca hecha, para todos. Si ya estaba cerrada, el error dice quién
 * y cuándo (el server lo hace atómico: sólo actualiza si sigue abierta; esto decide qué contestar).
 */
export declare function cerrarTarea(tarea: TareaParaCerrar, quien: {
    id: string;
    nombre: string;
}, ahora: Date): {
    ok: true;
    tarea: TareaParaCerrar;
} | {
    ok: false;
    error: string;
};
