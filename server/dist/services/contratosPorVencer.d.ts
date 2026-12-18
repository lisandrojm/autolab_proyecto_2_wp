import { Types } from "mongoose";
import { type SugerenciaConContexto } from "./escaleraContratacion.js";
/** Con cuánta anticipación aparece un contrato, si no se pide otra cosa: una semana antes de su baja. */
export declare const DIAS_DE_AVISO = 7;
/** Hasta dónde se puede estirar la ventana desde el filtro del móvil. */
export declare const DIAS_DE_AVISO_MAX = 60;
/** Más que esto (en días, alta y baja incluidas) es un contrato «largo». */
export declare const DURACION_LARGA_DIAS = 31;
export declare const PREAVISO_LARGO_DIAS = 60;
export declare const URGENTE_LARGO_DIAS = 30;
/** Urgente para los demás (el rojo de siempre en el móvil). */
export declare const URGENTE_CORTO_DIAS = 2;
export interface ContratoPorVencer {
    userProjectId: string;
    /**
     * LA POSICIÓN DEL CONTRATO EN `UserProject.contracts`. Es su identidad.
     *
     * Los contratos son subdocumentos SIN `_id`, así que nombrarlos es nombrar su posición — lo mismo
     * que ya hacen editar, descargar y subir documentación (ver `GET /users/:id/contracts`, que manda
     * el array en el orden de la base justamente por esto).
     *
     * Antes se los nombraba por (asignación, fecha de baja), dando por sentado que dos contratos de la
     * misma asignación no terminan el mismo día. En la base hay 515 pares que lo desmienten: la
     * pantalla dibujaba dos filas con la misma clave y decidir sobre una resolvía la otra.
     */
    indice: number;
    userId: string;
    nombre: string;
    projectId: string;
    proyectoNombre: string;
    clienteNombre: string;
    areaNombre: string;
    turnoNombre: string;
    rolFrame: string;
    contrato: string;
    horario: string;
    fechaAlta: string;
    fechaBaja: string;
    diasRestantes: number;
    motivo: "supervisa" | "coordina";
    renovacionRechazada: boolean;
    /**
     * PEDIDO DEL SUPERVISOR (17/12/2026). El supervisor (áreas/turnos) no manda la renovación: la pide, y el coordinador
     * del proyecto la completa y la manda desde Aprobaciones › Vencimientos. Mientras espera, el contrato sigue en la
     * lista con esto puesto (y no suma al número del inicio). `null`: nadie la pidió.
     */
    renovacionPedida: {
        porNombre: string;
        el: string;
        pedido: "renovar" | "no_renovar";
        comentario: string;
    } | null;
    /** El coordinador rechazó el pedido del supervisor: quién y por qué. Va junto con `renovacionRechazada`. */
    pedidoRechazado: {
        porNombre: string;
        motivo: string;
        pedido: "renovar" | "no_renovar";
    } | null;
    /**
     * Siempre «vencimiento» (renovar o dejar vencer). Las pruebas que terminan tienen su propio módulo, «Pruebas por
     * vencer» (`services/pruebasPorVencer.ts`, 29/11/2026); el móvil las muestra en la misma pantalla.
     */
    tipoAviso: "vencimiento";
    /** Dura más de un mes y el preaviso largo está prendido: se avisa 60 días antes. */
    largo: boolean;
    /** Rojo en la lista: 30 días o menos para los largos, 2 o menos para el resto. */
    urgente: boolean;
    /** Suma al número de la tarjeta Contratación del inicio (ver arriba). */
    cuentaEnElInicio: boolean;
    /** Lo que sugiere la escalera de contratación para la renovación (`null`: apagada o el tipo no entra). */
    sugerencia: SugerenciaConContexto | null;
    /**
     * Los datos del contrato con la forma de una solicitud. Con la escalera prendida, el tipo y la fecha de fin son los
     * sugeridos; `sugerencia` va afuera de `metadata` para que no se guarde con la solicitud.
     */
    plantilla: {
        firstName: string;
        lastName: string;
        metadata: Record<string, any>;
        sugerencia?: SugerenciaConContexto | null;
    };
}
/**
 * Cómo puede estar escrita, en día/mes/año, una fecha de la ventana: con "/" o "-", y con o sin cero
 * adelante en el día y el mes. Son las formas que `fechaISO` acepta además de la ISO.
 */
export declare const variantesDMY: (desde: string, dias: number) => string[];
export declare function olvidarContratosPorVencer(): void;
export declare function listarContratosPorVencer(tenantId: Types.ObjectId | string, userId: string, hoy?: string, dias?: number, vencidos?: boolean): Promise<ContratoPorVencer[]>;
