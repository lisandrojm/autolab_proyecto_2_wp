import { Types } from "mongoose";
import { type ICampaniaVacaciones, type IInvitacionVacaciones } from "../../models/CampaniaVacaciones.js";
import { type IVacation } from "../../models/Vacation.js";
import { type MotivoNoInvitar, type Tramo } from "../../compartido/vacaciones/campania.js";
export declare function cargarCampania(tid: Types.ObjectId, id: string): Promise<import("mongoose").Document<unknown, {}, ICampaniaVacaciones, {}, {}> & ICampaniaVacaciones & Required<{
    _id: Types.ObjectId;
}> & {
    __v: number;
}>;
/**
 * LAS REGLAS DE ELECCIÓN QUE RIGEN PARA UNA PERSONA (10/12/2026): las de la campaña, salvo que el administrador le
 * haya prendido «Elige libre» (`eleccionLibre`): entonces empieza cualquier día de la semana. El tramo mínimo y
 * los módulos de la campaña le siguen rigiendo (10/12/2026, pedido del usuario), también en el calendario de la app.
 * Todo lo que valida o arma tramos de la persona pasa por acá.
 */
export declare function reglasDeEleccion(c: {
    minDiasPorTramo: number;
    diasDeInicio?: number[] | null;
}, inv: {
    eleccionLibre?: boolean | null;
}): {
    minDiasPorTramo: number;
    diasDeInicio: number[];
};
/**
 * UN BORRADOR NUEVO. Desde el 07/12/2026 se pueden crear todos los que se quiera en una temporada, aunque haya una
 * lanzada (sólo no se repite el nombre entre las no cerradas: sin nombre, «Vacaciones 2026/27», «… (2)», …). Con
 * `copiarDe`, los parámetros (ventana, plazos, anticipación, días de inicio, tipos) salen de esa campaña y no de
 * Configuración; nunca se copian invitaciones ni la fecha límite (se calcula al lanzar). No avisa a nadie.
 */
export declare function crearCampania(tid: Types.ObjectId, actorId: string, body: {
    nombre?: string;
    copiarDe?: string | null;
}): Promise<{
    campania: import("mongoose").Document<unknown, {}, ICampaniaVacaciones, {}, {}> & ICampaniaVacaciones & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    };
    alertas: import("../../compartido/vacaciones/campania.js").Alerta[];
}>;
export declare function listarCampanias(tid: Types.ObjectId): Promise<any[]>;
/** El tablero: la campaña, cada invitación con su estado visible y sus alertas, y cuántas hay en cada estado. */
export declare function tablero(tid: Types.ObjectId, id: string): Promise<{
    campania: any;
    invitaciones: any[];
    conteos: Record<string, number>;
    alertas: any[];
    hoy: string;
    otraLanzada: {
        _id: string;
        nombre: string;
    } | null;
}>;
/**
 * DE QUÉ SE COMPONEN SUS DÍAS, HOY (29/11/2026, pedido del usuario): los de ley y de qué empresa, los Días Extra de la
 * campaña, el beneficio y el arrastre; lo tomado y lo pendiente; y si el saldo tiene un ajuste manual. Sale del mismo
 * saldo que el tipo de contrato, así que viaja con él.
 */
export interface ComposicionDeDias {
    ley: number;
    empresa: string;
    extra: number;
    beneficio: number;
    arrastre: number;
    total: number;
    tomados: number;
    pendientes: number;
    disponibles: number;
    ajusteManual: boolean;
}
type TiposYDias = {
    tipos: Record<string, {
        id: string;
        nombre: string;
        empresa: string;
    } | null>;
    dias: Record<string, ComposicionDeDias>;
};
/** Cambiaron los Días Extra o el Días Empresa: la próxima lectura del tablero los calcula de nuevo. */
export declare function olvidarDiasDeLasCampanias(tid: string): void;
export declare function tiposDeContratoDeLaCampania(tid: Types.ObjectId, id: string, refrescar?: boolean): Promise<TiposYDias>;
/**
 * ÁREA, TURNO, SUPERVISOR Y COORDINADOR DE CADA INVITADA (29/11/2026, pedido del usuario), aparte del tablero como
 * el tipo de contrato: el tablero no espera por esto. `{ userId: [{ proyecto, area, turno, supervisores, coordinador }] }`.
 */
export declare function equipoDeLaCampania(tid: Types.ObjectId, id: string): Promise<{
    equipo: {
        [k: string]: import("./equipoDeLasPersonas.js").EquipoDeLaPersona[];
    };
}>;
/**
 * LA VISTA PREVIA DEL BORRADOR: cuánta gente con días hay por tipo de contrato y qué tipos están
 * deshabilitados. La pantalla hace la cuenta con `resumenDeInvitables` cada vez que cambia la selección,
 * sin volver a pedir nada: la misma regla (`motivoDeNoInvitar`) que usa el lanzamiento.
 */
export declare function vistaPreviaDeInvitacion(tid: Types.ObjectId, id: string): Promise<{
    deshabilitados: string[];
    tiposContratoInvitar: string[];
    porTipo: {
        id: string;
        nombre: string;
        personas: number;
    }[];
    sinContrato: number;
}>;
/** A qué tipos de contrato invita la campaña (vacío = todos los habilitados). Sólo en borrador: lanzada, ya se usó. */
export declare function guardarTiposContrato(tid: Types.ObjectId, id: string, tipos: unknown): Promise<{
    tiposContratoInvitar: string[];
}>;
/**
 * LANZAR: una invitación por cada persona con días (`personasConDias`) cuyo contrato vigente en la empresa
 * de cómputo sea de un tipo que la campaña invita (`motivoDeNoInvitar`; sin tipos elegidos, todos los
 * habilitados). Fecha límite = hoy + plazo. Avisa a cada una por la campanita y deja escrito en la
 * campaña qué tipos se usaron y cuántas quedaron afuera.
 *
 * `tipos`: la selección que tiene la pantalla en ese momento (si viene, se guarda antes de invitar, para
 * que no se lance con una lista distinta de la que se está viendo).
 */
export declare function lanzarCampania(tid: Types.ObjectId, id: string, actorId: string, tipos?: unknown): Promise<{
    invitadas: number;
    excluidas: {
        tipoDeshabilitado: number;
        tipoNoIncluido: number;
        sinContrato: number;
    };
    alertas: import("../../compartido/vacaciones/campania.js").Alerta[];
}>;
/**
 * CAMBIAR LOS TIPOS DE CONTRATO DE UNA CAMPAÑA (23/11/2026). En borrador sólo se guarda la selección. Lanzada, se
 * aplica a la gente:
 *  · A quien todavía puede elegir (invitada, acusó recibo, rechazada) y queda fuera de la selección, se le retira la
 *    invitación («Fuera de la campaña»): no elige acá ni se le asigna. Queda en su historial por qué.
 *  · A quien ya propuso, tiene otorgadas o venció, no se la toca aunque su tipo quede afuera: está en camino.
 *  · Una retirada que vuelve a entrar vuelve a estar invitada; quien tiene días y nunca se invitó, se invita (con la
 *    fecha límite de la campaña y su aviso en la app).
 * `usarGlobal`: toma la selección de Configuración › Campaña de goce. `enSeco`: sólo cuenta. Las retiradas no reciben
 * ningún aviso.
 */
export declare function cambiarTiposContrato(tid: Types.ObjectId, id: string, body: {
    tiposContratoInvitar?: unknown;
    usarGlobal?: boolean;
    enSeco?: boolean;
}, actorId: string | null): Promise<{
    tiposContratoInvitar: string[];
    aplicado: boolean;
} | {
    aplicado: boolean;
    tiposContratoInvitar: string[];
    tipos: string[];
    retirar: number;
    retirarPorMotivo: Partial<Record<MotivoNoInvitar, number>>;
    vuelven: number;
    invitar: number;
    conservan: number;
    quedan: number;
}>;
/** Recordatorio a quienes todavía pueden elegir (no propusieron). `automatico`: lo manda el barrido. */
export declare function recordar(tid: Types.ObjectId, c: ICampaniaVacaciones, actorId: string | null, filtro?: Record<string, unknown>): Promise<{
    recordadas: number;
}>;
/**
 * EL TRAMO ÚNICO SUGERIDO para quien venció sin elegir: con los días que le quedan HOY, desde hoy +
 * aviso, dentro de la ventana (la de la campaña y la suya), sin tocar días bloqueados por los topes de
 * solapamiento ni sus otras vacaciones. Si ya no le quedan días, queda «sin días pendientes».
 */
export declare function sugerirAsignacion(tid: Types.ObjectId, c: ICampaniaVacaciones, inv: IInvitacionVacaciones): Promise<IInvitacionVacaciones>;
/** Sugiere a todos los vencidos que todavía no tienen la asignación confirmada. */
export declare function sugerirAsignaciones(tid: Types.ObjectId, id: string): Promise<{
    sugeridas: number;
}>;
/** El admin mueve el tramo sugerido: tiene que seguir siendo UNO, con todos los días, y llegar con el aviso. */
export declare function editarAsignacion(tid: Types.ObjectId, id: string, invId: string, t: Tramo, actorId: string): Promise<import("mongoose").Document<unknown, {}, IInvitacionVacaciones, {}, {}> & IInvitacionVacaciones & Required<{
    _id: Types.ObjectId;
}> & {
    __v: number;
}>;
export declare function confirmarAsignaciones(tid: Types.ObjectId, id: string, invIds: string[] | undefined, actorId: string): Promise<{
    confirmadas: number;
    fallas: {
        invitacionId: string;
        nombre: string;
        error: string;
    }[];
}>;
/**
 * CAMBIAR LA FECHA LÍMITE PARA ELEGIR de una campaña lanzada (23/11/2026): la de la campaña y la de cada invitación a
 * la que todavía le corre el plazo (las otorgadas, vencidas o resueltas no se tocan). Cada una deja el cambio en su
 * historial. No avisa a nadie: mandar el aviso es otra decisión.
 *
 * Tiene que ser de hoy en adelante, y dejar lugar para que la empresa asigne con el aviso por escrito dentro de la
 * ventana (fecha + aviso ≤ fin de la ventana), que es lo que pasa con quien no elige. `enSeco`: sólo cuenta.
 */
export declare function cambiarFechaLimite(tid: Types.ObjectId, id: string, nueva: unknown, actorId: string | null, opciones?: {
    enSeco?: boolean;
}): Promise<{
    aplicado: boolean;
    campania: string;
    anterior: string;
    nueva: string;
    invitaciones: number;
    primeraAsignacion: string;
}>;
/**
 * LA ANTICIPACIÓN DE ESTA CAMPAÑA (07/12/2026): con cuántos días pide la persona; 0 = desde mañana. Borrador o
 * lanzada; vale para lo que se proponga desde ahora (lo ya propuesto no se toca). No avisa a nadie.
 */
export declare function cambiarAnticipacion(tid: Types.ObjectId, id: string, dias: unknown, actorId: string | null): Promise<{
    anticipacionDias: number;
    aplicado: boolean;
}>;
/**
 * LA VENTANA DE LA CAMPAÑA (07/12/2026, pedido del usuario: «necesito editar la ventana de campaña»), en borrador o
 * lanzada. Rige para lo que se proponga y se asigne desde ahora. En una lanzada no se puede dejar afuera nada ya
 * propuesto, asignado u otorgado (se dice de quién), y el plazo para elegir más el aviso tienen que entrar. No avisa
 * a nadie. La ventana de goce de cada persona (la de su área o proyecto, si tiene) sigue rigiendo aparte.
 */
export declare function cambiarVentana(tid: Types.ObjectId, id: string, body: {
    desde?: unknown;
    hasta?: unknown;
}, actorId: string | null): Promise<{
    ventana: {
        desde: string;
        hasta: string;
    };
    aplicado: boolean;
}>;
/**
 * LOS DÍAS DE LA SEMANA EN QUE PUEDE EMPEZAR UN TRAMO (23/11/2026), en borrador o lanzada. Vale para lo que se
 * proponga y se sugiera desde ahora: lo ya propuesto u otorgado no se toca. Vacío = cualquier día.
 */
export declare function cambiarDiasDeInicio(tid: Types.ObjectId, id: string, dias: unknown, actorId: string | null): Promise<{
    diasDeInicio: number[];
    aplicado: boolean;
}>;
/** Rearma los turnos por antigüedad de una campaña lanzada (también se rearman solos al cambiar una regla). */
export declare function rearmarTurnos(tid: Types.ObjectId, id: string): Promise<{
    grupos: number;
    conTurno: number;
    recortados: number;
    cambiadas: number;
}>;
export declare function cerrarCampania(tid: Types.ObjectId, id: string, actorId: string): Promise<import("mongoose").Document<unknown, {}, ICampaniaVacaciones, {}, {}> & ICampaniaVacaciones & Required<{
    _id: Types.ObjectId;
}> & {
    __v: number;
}>;
/** El reporte del período: quién tiene días sin gozar, cuántos, y cómo está la notificación. CSV con «;» (Excel en castellano). */
export declare function reporteCsv(tid: Types.ObjectId, id: string): Promise<{
    nombre: string;
    csv: string;
}>;
/** Lo que muestra «Elegí tus vacaciones» en la app. `pendienteDeAccion`: si la tarjeta tiene que estar a la vista. */
export declare function miInvitacion(tid: Types.ObjectId, userId: string): Promise<{
    invitacion: {
        tenantId: Types.ObjectId;
        campaniaId: Types.ObjectId;
        userId: Types.ObjectId;
        nombre: string;
        diasDisponibles: number;
        diasCorridos: boolean;
        ventanaPersona?: {
            enabled: boolean;
            tramos: {
                inicio: string;
                fin: string;
            }[];
        };
        eleccionLibre?: boolean;
        fechaLimite: string;
        estado: import("../../compartido/vacaciones/campania.js").EstadoInvitacion;
        invitadoAt?: Date;
        acuseInvitacionAt?: Date | null;
        propuestaAt?: Date | null;
        tramos: import("../../models/CampaniaVacaciones.js").ITramoInvitacion[];
        rechazo?: {
            motivo?: string;
            at: Date;
        } | null;
        asignacion?: {
            desde: string;
            hasta: string;
            dias: number;
            sugeridaAt?: Date;
            editadaPor?: Types.ObjectId;
            confirmadaPor?: Types.ObjectId;
            confirmadaAt?: Date;
            vacationId?: Types.ObjectId;
            problema?: string | null;
        } | null;
        notificacion?: {
            enviadaAt: Date;
            texto: string;
            pdfUrls: string[];
        } | null;
        acuseOtorgamientoAt?: Date | null;
        recordatorios: {
            at: Date;
            porUserId?: Types.ObjectId | null;
            automatico: boolean;
        }[];
        turnos: import("../../compartido/vacaciones/campania.js").TurnoDeEleccion[];
        createdAt: Date;
        updatedAt: Date;
        _id: Types.ObjectId;
        $locals: Record<string, unknown>;
        $op: "save" | "validate" | "remove" | null;
        $where: Record<string, unknown>;
        baseModelName?: string;
        collection: import("mongoose").Collection;
        db: import("mongoose").Connection;
        errors?: import("mongoose").Error.ValidationError;
        id?: any;
        isNew: boolean;
        schema: import("mongoose").Schema;
        __v: number;
    };
    campania: {
        eleccionLibre: boolean;
        feriados: string[];
        anticipacionDias: number;
        fechaLimite: string;
        minDiasPorTramo: number;
        diasDeInicio: number[];
        _id: Types.ObjectId;
        nombre: string;
        anio: number;
        ventanaDesde: string;
        ventanaHasta: string;
        avisoMinimoDias: number;
    };
    estadoVisible: import("../../compartido/vacaciones/campania.js").EstadoVisible;
    diasDisponibles: number;
    diasParaLaFechaLimite: number;
    puedeProponer: boolean;
    /** Su turno para elegir por antigüedad, si tiene: si ya se abrió, desde cuándo y cuántas espera. */
    turno: import("../../compartido/vacaciones/campania.js").EstadoDelTurno;
    primerInicioPosible: string;
    /** Los niveles que revisan su propuesta antes de RR.HH. («supervisor», «coordinador»); null si no se pudo saber. */
    revisan: any;
    vacaciones: (import("mongoose").FlattenMaps<IVacation> & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    })[];
    pendienteDeAccion: boolean;
    hoy: string;
}>;
/** El acuse de recibo de la invitación: fecha y hora, una sola vez. */
export declare function acusarInvitacion(tid: Types.ObjectId, userId: string): Promise<{
    invitacion: {
        tenantId: Types.ObjectId;
        campaniaId: Types.ObjectId;
        userId: Types.ObjectId;
        nombre: string;
        diasDisponibles: number;
        diasCorridos: boolean;
        ventanaPersona?: {
            enabled: boolean;
            tramos: {
                inicio: string;
                fin: string;
            }[];
        };
        eleccionLibre?: boolean;
        fechaLimite: string;
        estado: import("../../compartido/vacaciones/campania.js").EstadoInvitacion;
        invitadoAt?: Date;
        acuseInvitacionAt?: Date | null;
        propuestaAt?: Date | null;
        tramos: import("../../models/CampaniaVacaciones.js").ITramoInvitacion[];
        rechazo?: {
            motivo?: string;
            at: Date;
        } | null;
        asignacion?: {
            desde: string;
            hasta: string;
            dias: number;
            sugeridaAt?: Date;
            editadaPor?: Types.ObjectId;
            confirmadaPor?: Types.ObjectId;
            confirmadaAt?: Date;
            vacationId?: Types.ObjectId;
            problema?: string | null;
        } | null;
        notificacion?: {
            enviadaAt: Date;
            texto: string;
            pdfUrls: string[];
        } | null;
        acuseOtorgamientoAt?: Date | null;
        recordatorios: {
            at: Date;
            porUserId?: Types.ObjectId | null;
            automatico: boolean;
        }[];
        turnos: import("../../compartido/vacaciones/campania.js").TurnoDeEleccion[];
        createdAt: Date;
        updatedAt: Date;
        _id: Types.ObjectId;
        $locals: Record<string, unknown>;
        $op: "save" | "validate" | "remove" | null;
        $where: Record<string, unknown>;
        baseModelName?: string;
        collection: import("mongoose").Collection;
        db: import("mongoose").Connection;
        errors?: import("mongoose").Error.ValidationError;
        id?: any;
        isNew: boolean;
        schema: import("mongoose").Schema;
        __v: number;
    };
    campania: {
        eleccionLibre: boolean;
        feriados: string[];
        anticipacionDias: number;
        fechaLimite: string;
        minDiasPorTramo: number;
        diasDeInicio: number[];
        _id: Types.ObjectId;
        nombre: string;
        anio: number;
        ventanaDesde: string;
        ventanaHasta: string;
        avisoMinimoDias: number;
    };
    estadoVisible: import("../../compartido/vacaciones/campania.js").EstadoVisible;
    diasDisponibles: number;
    diasParaLaFechaLimite: number;
    puedeProponer: boolean;
    /** Su turno para elegir por antigüedad, si tiene: si ya se abrió, desde cuándo y cuántas espera. */
    turno: import("../../compartido/vacaciones/campania.js").EstadoDelTurno;
    primerInicioPosible: string;
    /** Los niveles que revisan su propuesta antes de RR.HH. («supervisor», «coordinador»); null si no se pudo saber. */
    revisan: any;
    vacaciones: (import("mongoose").FlattenMaps<IVacation> & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    })[];
    pendienteDeAccion: boolean;
    hoy: string;
}>;
/**
 * LA PROPUESTA: valida con las reglas de la campaña (ventana, aviso, tramo mínimo, que no se pase de los
 * días; desde el 28/11/2026 no hace falta elegirlos todos) y crea una vacación por tramo, que sube por la jerarquía. Si una no se puede
 * crear (solapamiento con su equipo), no queda ninguna: se propone todo junto o nada.
 */
export declare function proponerFechas(tid: Types.ObjectId, userId: string, tramos: Tramo[]): Promise<{
    invitacion: {
        tenantId: Types.ObjectId;
        campaniaId: Types.ObjectId;
        userId: Types.ObjectId;
        nombre: string;
        diasDisponibles: number;
        diasCorridos: boolean;
        ventanaPersona?: {
            enabled: boolean;
            tramos: {
                inicio: string;
                fin: string;
            }[];
        };
        eleccionLibre?: boolean;
        fechaLimite: string;
        estado: import("../../compartido/vacaciones/campania.js").EstadoInvitacion;
        invitadoAt?: Date;
        acuseInvitacionAt?: Date | null;
        propuestaAt?: Date | null;
        tramos: import("../../models/CampaniaVacaciones.js").ITramoInvitacion[];
        rechazo?: {
            motivo?: string;
            at: Date;
        } | null;
        asignacion?: {
            desde: string;
            hasta: string;
            dias: number;
            sugeridaAt?: Date;
            editadaPor?: Types.ObjectId;
            confirmadaPor?: Types.ObjectId;
            confirmadaAt?: Date;
            vacationId?: Types.ObjectId;
            problema?: string | null;
        } | null;
        notificacion?: {
            enviadaAt: Date;
            texto: string;
            pdfUrls: string[];
        } | null;
        acuseOtorgamientoAt?: Date | null;
        recordatorios: {
            at: Date;
            porUserId?: Types.ObjectId | null;
            automatico: boolean;
        }[];
        turnos: import("../../compartido/vacaciones/campania.js").TurnoDeEleccion[];
        createdAt: Date;
        updatedAt: Date;
        _id: Types.ObjectId;
        $locals: Record<string, unknown>;
        $op: "save" | "validate" | "remove" | null;
        $where: Record<string, unknown>;
        baseModelName?: string;
        collection: import("mongoose").Collection;
        db: import("mongoose").Connection;
        errors?: import("mongoose").Error.ValidationError;
        id?: any;
        isNew: boolean;
        schema: import("mongoose").Schema;
        __v: number;
    };
    campania: {
        eleccionLibre: boolean;
        feriados: string[];
        anticipacionDias: number;
        fechaLimite: string;
        minDiasPorTramo: number;
        diasDeInicio: number[];
        _id: Types.ObjectId;
        nombre: string;
        anio: number;
        ventanaDesde: string;
        ventanaHasta: string;
        avisoMinimoDias: number;
    };
    estadoVisible: import("../../compartido/vacaciones/campania.js").EstadoVisible;
    diasDisponibles: number;
    diasParaLaFechaLimite: number;
    puedeProponer: boolean;
    /** Su turno para elegir por antigüedad, si tiene: si ya se abrió, desde cuándo y cuántas espera. */
    turno: import("../../compartido/vacaciones/campania.js").EstadoDelTurno;
    primerInicioPosible: string;
    /** Los niveles que revisan su propuesta antes de RR.HH. («supervisor», «coordinador»); null si no se pudo saber. */
    revisan: any;
    vacaciones: (import("mongoose").FlattenMaps<IVacation> & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    })[];
    pendienteDeAccion: boolean;
    hoy: string;
}>;
/**
 * LA PERSONA CANCELA SU PROPUESTA (16/11/2026): mientras no esté aprobada (ningún tramo aprobado ni
 * entregado) se cancelan todos sus tramos en juego, se devuelven los días y vuelve a poder elegir. No se
 * edita: para cambiar las fechas, se cancela y se propone de nuevo.
 */
export declare function cancelarPropuesta(tid: Types.ObjectId, userId: string): Promise<{
    invitacion: {
        tenantId: Types.ObjectId;
        campaniaId: Types.ObjectId;
        userId: Types.ObjectId;
        nombre: string;
        diasDisponibles: number;
        diasCorridos: boolean;
        ventanaPersona?: {
            enabled: boolean;
            tramos: {
                inicio: string;
                fin: string;
            }[];
        };
        eleccionLibre?: boolean;
        fechaLimite: string;
        estado: import("../../compartido/vacaciones/campania.js").EstadoInvitacion;
        invitadoAt?: Date;
        acuseInvitacionAt?: Date | null;
        propuestaAt?: Date | null;
        tramos: import("../../models/CampaniaVacaciones.js").ITramoInvitacion[];
        rechazo?: {
            motivo?: string;
            at: Date;
        } | null;
        asignacion?: {
            desde: string;
            hasta: string;
            dias: number;
            sugeridaAt?: Date;
            editadaPor?: Types.ObjectId;
            confirmadaPor?: Types.ObjectId;
            confirmadaAt?: Date;
            vacationId?: Types.ObjectId;
            problema?: string | null;
        } | null;
        notificacion?: {
            enviadaAt: Date;
            texto: string;
            pdfUrls: string[];
        } | null;
        acuseOtorgamientoAt?: Date | null;
        recordatorios: {
            at: Date;
            porUserId?: Types.ObjectId | null;
            automatico: boolean;
        }[];
        turnos: import("../../compartido/vacaciones/campania.js").TurnoDeEleccion[];
        createdAt: Date;
        updatedAt: Date;
        _id: Types.ObjectId;
        $locals: Record<string, unknown>;
        $op: "save" | "validate" | "remove" | null;
        $where: Record<string, unknown>;
        baseModelName?: string;
        collection: import("mongoose").Collection;
        db: import("mongoose").Connection;
        errors?: import("mongoose").Error.ValidationError;
        id?: any;
        isNew: boolean;
        schema: import("mongoose").Schema;
        __v: number;
    };
    campania: {
        eleccionLibre: boolean;
        feriados: string[];
        anticipacionDias: number;
        fechaLimite: string;
        minDiasPorTramo: number;
        diasDeInicio: number[];
        _id: Types.ObjectId;
        nombre: string;
        anio: number;
        ventanaDesde: string;
        ventanaHasta: string;
        avisoMinimoDias: number;
    };
    estadoVisible: import("../../compartido/vacaciones/campania.js").EstadoVisible;
    diasDisponibles: number;
    diasParaLaFechaLimite: number;
    puedeProponer: boolean;
    /** Su turno para elegir por antigüedad, si tiene: si ya se abrió, desde cuándo y cuántas espera. */
    turno: import("../../compartido/vacaciones/campania.js").EstadoDelTurno;
    primerInicioPosible: string;
    /** Los niveles que revisan su propuesta antes de RR.HH. («supervisor», «coordinador»); null si no se pudo saber. */
    revisan: any;
    vacaciones: (import("mongoose").FlattenMaps<IVacation> & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    })[];
    pendienteDeAccion: boolean;
    hoy: string;
}>;
/** El acuse de recibo del aviso por escrito del otorgamiento. */
export declare function acusarOtorgamiento(tid: Types.ObjectId, userId: string): Promise<{
    invitacion: {
        tenantId: Types.ObjectId;
        campaniaId: Types.ObjectId;
        userId: Types.ObjectId;
        nombre: string;
        diasDisponibles: number;
        diasCorridos: boolean;
        ventanaPersona?: {
            enabled: boolean;
            tramos: {
                inicio: string;
                fin: string;
            }[];
        };
        eleccionLibre?: boolean;
        fechaLimite: string;
        estado: import("../../compartido/vacaciones/campania.js").EstadoInvitacion;
        invitadoAt?: Date;
        acuseInvitacionAt?: Date | null;
        propuestaAt?: Date | null;
        tramos: import("../../models/CampaniaVacaciones.js").ITramoInvitacion[];
        rechazo?: {
            motivo?: string;
            at: Date;
        } | null;
        asignacion?: {
            desde: string;
            hasta: string;
            dias: number;
            sugeridaAt?: Date;
            editadaPor?: Types.ObjectId;
            confirmadaPor?: Types.ObjectId;
            confirmadaAt?: Date;
            vacationId?: Types.ObjectId;
            problema?: string | null;
        } | null;
        notificacion?: {
            enviadaAt: Date;
            texto: string;
            pdfUrls: string[];
        } | null;
        acuseOtorgamientoAt?: Date | null;
        recordatorios: {
            at: Date;
            porUserId?: Types.ObjectId | null;
            automatico: boolean;
        }[];
        turnos: import("../../compartido/vacaciones/campania.js").TurnoDeEleccion[];
        createdAt: Date;
        updatedAt: Date;
        _id: Types.ObjectId;
        $locals: Record<string, unknown>;
        $op: "save" | "validate" | "remove" | null;
        $where: Record<string, unknown>;
        baseModelName?: string;
        collection: import("mongoose").Collection;
        db: import("mongoose").Connection;
        errors?: import("mongoose").Error.ValidationError;
        id?: any;
        isNew: boolean;
        schema: import("mongoose").Schema;
        __v: number;
    };
    campania: {
        eleccionLibre: boolean;
        feriados: string[];
        anticipacionDias: number;
        fechaLimite: string;
        minDiasPorTramo: number;
        diasDeInicio: number[];
        _id: Types.ObjectId;
        nombre: string;
        anio: number;
        ventanaDesde: string;
        ventanaHasta: string;
        avisoMinimoDias: number;
    };
    estadoVisible: import("../../compartido/vacaciones/campania.js").EstadoVisible;
    diasDisponibles: number;
    diasParaLaFechaLimite: number;
    puedeProponer: boolean;
    /** Su turno para elegir por antigüedad, si tiene: si ya se abrió, desde cuándo y cuántas espera. */
    turno: import("../../compartido/vacaciones/campania.js").EstadoDelTurno;
    primerInicioPosible: string;
    /** Los niveles que revisan su propuesta antes de RR.HH. («supervisor», «coordinador»); null si no se pudo saber. */
    revisan: any;
    vacaciones: (import("mongoose").FlattenMaps<IVacation> & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    })[];
    pendienteDeAccion: boolean;
    hoy: string;
}>;
/** Antes de que el admin apruebe una vacación de la campaña: dentro de la ventana; el aviso, sólo si la asignó la empresa. */
export declare function erroresDeOtorgamiento(v: IVacation): Promise<string[]>;
/** Aprobada una vacación de la campaña: si ya están aprobados todos los tramos de la propuesta, queda otorgada y notificada. */
export declare function alAprobarseEnLaCampania(v: IVacation): Promise<void>;
/**
 * Rechazada o cancelada una vacación de la campaña: si la había propuesto la persona, vuelve a elegir esos
 * días (los demás tramos siguen); si la había asignado la empresa, vuelve a quedar para asignar.
 */
export declare function alSalirDeLaCampania(v: IVacation, motivo: string, porLaPersona?: boolean, opciones?: {
    eliminadaPor?: string | null;
    porAdmin?: boolean;
}): Promise<void>;
/**
 * Borrar el registro de una persona desde la campaña (24/11/2026). Sólo si no le queda ninguna solicitud de
 * vacaciones de la campaña: las solicitudes cuelgan de la invitación, y borrarla con solicitudes vivas las dejaría
 * sin dueño. Primero se eliminan (o rechazan) esas solicitudes; al eliminar la última desde el admin, el registro
 * se borra solo (ver `alSalirDeLaCampania`).
 */
/**
 * ELIMINAR UNA CAMPAÑA ENTERA (07/12/2026, pedido del usuario: «que a todos se les borren las vacaciones que habían
 * pedido en esta campaña inmediatamente»). En cualquier estado. Borra:
 *  · TODAS las solicitudes de vacaciones de la campaña (pendientes, preaprobadas, aprobadas u otorgadas), y los días
 *    que tenían reservados o tomados vuelven al saldo, igual que el tacho de Vacaciones;
 *  · las invitaciones (acuses, propuestas, historial), así a nadie le queda la tarjeta en la app;
 *  · la campaña.
 * No avisa a nadie. Antes de borrar deja una copia de todo en `migraciones-respaldo/` del server, para poder
 * reconstruirlo si fue un error. `enSeco`: sólo cuenta qué se borraría.
 */
export declare function eliminarCampania(tid: Types.ObjectId, id: string, actorId: string | null, opciones?: {
    enSeco?: boolean;
    confirmarNombre?: string | null;
}): Promise<{
    eliminada: boolean;
    campania: string;
    estado: import("../../models/CampaniaVacaciones.js").EstadoCampania;
    invitaciones: number;
    vacaciones: number;
    personasConVacaciones: number;
    porEstado: Record<string, number>;
}>;
/**
 * RESETEAR UNA PERSONA (14/12/2026, pedido del usuario: «un botón de reset por persona»): lo mismo que el reseteo de
 * la campaña, para una sola invitación. Misma regla: con vacaciones de la campaña aprobadas o entregadas no se
 * resetea (primero se eliminan desde Vacaciones). Deja copia en `migraciones-respaldo/`. `enSeco`: sólo la cuenta.
 */
export declare function resetearInvitacion(tid: Types.ObjectId, campaniaId: string, invId: string, actorId: string | null, opciones?: {
    enSeco?: boolean;
    incluirOtorgadas?: boolean;
}): Promise<{
    nombre: string;
    solicitudesQueSeBorran: number;
    otorgadas: string[];
    reseteada: boolean;
}>;
/**
 * RESETEAR LA CAMPAÑA A COMO ESTABA RECIÉN LANZADA (14/12/2026, pedido del usuario: «resetear una campaña a valores
 * predeterminados»; eligió «todo lo de las personas» y que se respeten las aprobadas). La configuración (ventana,
 * aviso, tramo, días de inicio, tipos, fecha límite) NO se toca. A cada persona invitada:
 *  · se le borran las solicitudes de la campaña que no están otorgadas (pendientes, preaprobadas, rechazadas,
 *    canceladas) y lo que tenían reservado vuelve al saldo, como al eliminar la campaña;
 *  · la invitación vuelve a «Invitado»: sin acuse, propuesta, asignación, aviso, recordatorios ni historial (queda
 *    sólo el paso «reseteada»), con sus días recalculados;
 *  · «Elige libre» apagado y Días extra de la campaña en 0 (en 0 y no vacío: vacío hereda el de la ficha);
 *  · le vuelve a llegar el aviso de la invitación.
 * QUIEN TIENE ALGO APROBADO O ENTREGADO de la campaña no se toca (ver `seRespetaAlResetear`), y se cuenta aparte.
 * Las retiradas no se tocan. Antes deja una copia en `migraciones-respaldo/`. `enSeco`: sólo la cuenta.
 */
export declare function resetearCampania(tid: Types.ObjectId, id: string, actorId: string | null, opciones?: {
    enSeco?: boolean;
    confirmarNombre?: string | null;
}): Promise<{
    reseteada: boolean;
    campania: string;
    personas: number;
    seResetean: number;
    seRespetan: number;
    respetadas: string[];
    solicitudesQueSeBorran: number;
}>;
export declare function eliminarInvitacion(tid: Types.ObjectId, campaniaId: string, invId: string, actorId: string | null): Promise<{
    eliminada: boolean;
    nombre: string;
    campania: string;
    estado: import("../../compartido/vacaciones/campania.js").EstadoInvitacion;
}>;
/**
 * RESETEAR EL RECIBO (28/11/2026, pedido del usuario): lo mismo que `scripts/deshacerAcuseInvitacion.ts`, desde el
 * tablero. Mientras la persona todavía puede elegir («Invitado», «Acusó recibo», «Propuesta rechazada») se le borra
 * el acuse —«Acusó recibo» vuelve a «Invitado»— y se le manda de nuevo el aviso de la invitación, así le vuelve la
 * notificación. Con una propuesta hecha u otorgadas no: el acuse ya es parte de eso. Queda en el historial.
 */
export declare function resetearAcuse(tid: Types.ObjectId, campaniaId: string, invId: string, actorId: string | null): Promise<{
    reseteado: boolean;
    nombre: string;
}>;
export declare function cambiarEleccionLibre(tid: Types.ObjectId, campaniaId: string, invId: string, valor: unknown, actorId: string | null): Promise<{
    eleccionLibre: boolean;
    aplicado: boolean;
}>;
/**
 * Lo que hace el reloj en cada campaña lanzada: la fecha límite vencida pasa a «venció sin elegir» y se
 * le sugiere el tramo único; 2 días antes del vencimiento, un recordatorio automático (uno solo).
 */
export declare function barrerCampania(c: ICampaniaVacaciones): Promise<{
    vencidas: number;
    recordadas: number;
}>;
export {};
