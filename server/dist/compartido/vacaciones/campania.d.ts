import { type TramoDeVentana, type VentanaEfectiva } from "../ventanaGoce.js";
export interface ConfigCampania {
    /** La pestaña y la tarjeta de la app sólo se ofrecen con la campaña activa. */
    activa: boolean;
    /** Cuántos días tiene la persona para elegir, desde que se la invita. */
    plazoParaDefinirDias: number;
    /** Aviso por escrito antes del INICIO de las vacaciones (LCT: 30; el CCT puede pedir más). */
    avisoMinimoDias: number;
    /** El tramo más corto que se acepta al fraccionar (LCT: 7 días corridos). */
    minDiasPorTramo: number;
    /**
     * Con qué tipos de contrato (`tipo_contrato_id`) arranca tildada una campaña nueva. Vacío = todos los
     * habilitados. Cada campaña guarda su propia lista: ver «A QUIÉN SE INVITA», más abajo.
     */
    /** Los tipos del catálogo (`_id` de `contratos`), no el número de FRAME: ver `vacaciones/tipoDeContrato.ts`. */
    tiposContratoInvitar: string[];
    /**
     * En qué días de la semana puede EMPEZAR un tramo (0 = domingo … 6 = sábado). Vacío = cualquier día. Una campaña
     * nueva lo copia; en una lanzada se cambia desde «Editar».
     */
    diasDeInicio: number[];
    /**
     * ANTICIPACIÓN MÍNIMA PARA LO QUE ELIGE LA PERSONA (06/12/2026, pedido del usuario: «tienen que avisar como mínimo
     * 1 mes antes»). Prendida, cada tramo que propone la persona empieza `anticipacionPersonaDias` días después de hoy
     * o más; apagada, desde mañana (lo de siempre). Es un interruptor porque a veces la que se atrasa es la empresa
     * («en este caso nos atrasamos nosotros»). Desde el 07/12/2026 es lo que COPIA cada campaña nueva
     * (`anticipacionPersonaDias` de la campaña), y en la que corre se cambia desde «Editar».
     */
    anticipacionPersona: boolean;
    anticipacionPersonaDias: number;
    /**
     * LA VENTANA QUE PROPONE UNA CAMPAÑA NUEVA (07/12/2026, pedido del usuario: «siempre proponer desde el 1/10 al 30/04
     * del otro año»), en "MM-DD" sin año: si `inicio` > `fin`, cruza el año. Antes salía de Ventana Anual. Cada campaña
     * guarda sus fechas y se cambian desde «Editar» (`cambiarVentana`).
     */
    ventanaInicio: string;
    ventanaFin: string;
}
export declare const CONFIG_CAMPANIA_POR_DEFECTO: ConfigCampania;
/** Los días de anticipación que rigen hoy para lo que elige la persona (0 = apagado: desde mañana). */
export declare const anticipacionDeLaPersona: (cfg: Pick<ConfigCampania, "anticipacionPersona" | "anticipacionPersonaDias"> | null | undefined) => number;
/** Los días de la semana, como los da `getUTCDay` (0 = domingo). */
export declare const DIAS_DE_LA_SEMANA: readonly ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
/**
 * Los días de inicio tal como se guardan: enteros de 0 a 6, sin repetir, en orden de lunes a domingo. Los siete
 * marcados es lo mismo que ninguno (cualquier día) y se guarda vacío.
 */
export declare function normalizarDiasDeInicio(v: unknown): number[];
/** «cualquier día», «los lunes», «los lunes o viernes», «los lunes, miércoles o viernes». */
export declare function textoDiasDeInicio(dias: number[] | null | undefined): string;
/** El primer día hábil (ni feriado ni fin de semana) DESPUÉS de `desde`. */
export declare function siguienteDiaHabil(desde: string, feriados?: Iterable<string> | null): string;
/** ¿Puede empezar ese día? Sin días configurados, siempre. Con `feriados`, corre el inicio que cae feriado (ver arriba). */
export declare const puedeEmpezar: (desde: string, dias: number[] | null | undefined, feriados?: Iterable<string> | null) => boolean;
/** La regla del feriado para los avisos: «Si el lunes es feriado, empiezan el día hábil siguiente (…)». Vacío sin días de inicio. */
export declare function textoSiCaeFeriado(dias: number[] | null | undefined): string;
/**
 * Qué pasa si la persona no elige, y cómo asigna la empresa. Son constantes y no configuración: NO hay
 * otra opción. En particular, no existe «pagar en lugar de gozar» (art. 156: sólo al egreso).
 */
export declare const ACCION_SI_NO_DEFINE: "empresaAsigna";
export declare const ASIGNACION_POR_DEFECTO: "tramoUnico";
/** Lee la configuración guardada tolerando lo que falte o venga mal: cada dato inválido cae al de por defecto. */
export declare function normalizarConfigCampania(v: any): ConfigCampania;
/**
 * ¿Se puede poner esta ventana a una campaña? (07/12/2026, «Editar»). Fechas YYYY-MM-DD, `desde` antes que `hasta`,
 * que no haya terminado y de hasta un año. Vacío = está bien.
 */
export declare function errorDeVentanaDeCampania(v: {
    desde: string;
    hasta: string;
}, hoy: string): string;
export type EstadoCampania = "borrador" | "lanzada" | "cerrada";
export interface CampaniaDeLaTemporada {
    _id?: unknown;
    anio: number;
    nombre: string;
    estado: EstadoCampania;
    createdAt?: string | Date;
}
/** El nombre por defecto de la campaña de una temporada: «Vacaciones 2026/27». */
export declare const nombrePorDefecto: (anio: number) => string;
/** `base` si está libre en la temporada; si no, «base (2)», «base (3)»… Las cerradas no cuentan. */
export declare function nombreLibre(base: string, anio: number, existentes: CampaniaDeLaTemporada[]): string;
/** ¿Se puede usar este nombre en la temporada? Vacío = sí. */
export declare function errorDeNombreDeCampania(nombre: string, anio: number, existentes: CampaniaDeLaTemporada[], propia?: {
    _id?: unknown;
} | null): string;
/** La OTRA campaña lanzada de la temporada, que no deja lanzar ésta; null si no hay. */
export declare function lanzadaQueBloquea(c: {
    _id?: unknown;
    anio: number;
}, existentes: CampaniaDeLaTemporada[]): CampaniaDeLaTemporada | null;
export declare const textoLanzadaQueBloquea: (anio: number, otra: {
    nombre: string;
}) => string;
/**
 * ¿Se puede eliminar? Un borrador, siempre (no tiene invitaciones ni vacaciones). Una lanzada o cerrada se borra CON
 * todas sus vacaciones (06/12/2026, pedido del usuario), así que hay que confirmarlo escribiendo su nombre. Vacío = sí.
 */
export declare function errorAlEliminarCampania(c: {
    nombre: string;
    estado: EstadoCampania;
}, confirmarNombre?: string | null): string;
/**
 * RESETEAR UNA CAMPAÑA (14/12/2026): sólo lanzada, y escribiendo su nombre (vuelve a cero lo que eligió la gente).
 * QUIÉN SE RESPETA: quien tiene una vacación de la campaña aprobada o entregada (otorgada, firmada o tomada) no se toca.
 */
export declare function errorAlResetearCampania(c: {
    nombre: string;
    estado: EstadoCampania;
}, confirmarNombre?: string | null): string;
export declare const ESTADOS_QUE_SE_RESPETAN_AL_RESETEAR: string[];
export declare const seRespetaAlResetear: (estadosDeSusVacaciones: string[]) => boolean;
/** Los parámetros que se copian a un borrador nuevo «a partir de» otra campaña. Nunca invitaciones ni fecha límite. */
export declare function parametrosParaCopiar(origen: {
    anio: number;
    ventanaDesde: string;
    ventanaHasta: string;
    plazoParaDefinirDias: number;
    avisoMinimoDias: number;
    minDiasPorTramo: number;
    diasDeInicio?: number[] | null;
    tiposContratoInvitar?: unknown;
    anticipacionPersonaDias?: number | null;
}): {
    anio: number;
    ventanaDesde: string;
    ventanaHasta: string;
    plazoParaDefinirDias: number;
    avisoMinimoDias: number;
    minDiasPorTramo: number;
    diasDeInicio: number[];
    tiposContratoInvitar: string[];
    anticipacionPersonaDias: number;
};
/** La lista: la lanzada primero, después los borradores y al final las cerradas; dentro de cada grupo, la más nueva primero. */
export declare function ordenarCampanias<T extends {
    estado: EstadoCampania;
    createdAt?: string | Date;
}>(lista: T[]): T[];
/**
 * A QUIÉN SE INVITA, POR TIPO DE CONTRATO (16/11/2026). La campaña puede limitarse a ciertos tipos de
 * contrato. Lo que se mira de cada persona es UN contrato: el vigente en su EMPRESA DE CÓMPUTO (la
 * empleadora de la que sale su antigüedad); si ahí tiene varios vigentes, el de alta más reciente. Lo
 * elige el server (`utils/contratoDeComputo.ts`); acá está la decisión, que comparten el lanzamiento y
 * la vista previa para que digan el mismo número:
 *  · Un tipo deshabilitado en «Visibilidad por tipo de Contrato» (`contractRules.vacationsEnabled = false`)
 *    NUNCA se invita, esté o no tildado en la campaña.
 *  · Quien no tiene contrato vigente en su empresa de cómputo (o lo tiene sin tipo) NO se invita nunca, con o sin
 *    selección (23/11/2026): al lanzar «Vacaciones 2026/27» con «todos», 889 de las 998 invitadas no tenían contrato
 *    vigente en WeProdu y 860 de ellas tampoco una relación viva en ARCA (ya no trabajan; sus días se pagan al egreso).
 *  · Sin selección (lista vacía) no se filtra por tipo: todos los tipos habilitados.
 *  · Con selección, sólo quien tiene su contrato vigente de cómputo en uno de esos tipos.
 */
export type MotivoNoInvitar = "tipo_deshabilitado" | "tipo_no_incluido" | "sin_contrato_vigente";
/**
 * La lista de tipos tal como se guarda: ids del catálogo (24 hex), sin repetir, ordenados. Lo que no es una lista
 * queda vacío. Un número es la clave vieja (el de FRAME, 23/11/2026): se descarta, no se adivina a qué tipo era.
 */
export declare function normalizarTiposContrato(v: unknown): string[];
/** Por qué NO se invita a alguien, o `null` si se la invita. `tipoContratoId` null = sin contrato vigente de cómputo. */
export declare function motivoDeNoInvitar(o: {
    tipoContratoId: string | null;
    seleccion: string[];
    deshabilitados: string[];
}): MotivoNoInvitar | null;
/** Por qué alguien queda fuera de la campaña, para el historial y la pantalla. */
export declare const TEXTO_MOTIVO_NO_INVITAR: Record<MotivoNoInvitar, string>;
/** Cuánta gente con días hay en cada tipo de contrato (por su contrato vigente de cómputo), y cuánta sin contrato. */
export interface PoblacionPorTipo {
    porTipo: {
        id: string;
        nombre: string;
        personas: number;
    }[];
    sinContrato: number;
}
export interface ResumenDeInvitables {
    invitar: number;
    tipoDeshabilitado: number;
    tipoNoIncluido: number;
    sinContrato: number;
}
/**
 * LA VISTA PREVIA: cuántas personas se invitarían con esa selección, y cuántas quedan afuera por cada
 * motivo. Es `motivoDeNoInvitar` aplicado grupo por grupo, así que coincide con lo que hace el lanzamiento.
 */
export declare function resumenDeInvitables(p: PoblacionPorTipo, seleccion: string[], deshabilitados: string[]): ResumenDeInvitables;
export interface Tramo {
    desde: string;
    hasta: string;
}
/** La ventana de una campaña, con año: «del 1/11/2026 al 30/4/2027». */
export type VentanaDeCampania = Tramo;
/**
 * Cuántos días cuenta un tramo: corridos, o de lunes a viernes cuando la configuración no usa días
 * corridos. Es la misma cuenta que `contarDias` del server (sin descontar feriados), para que la suma
 * de la propuesta dé lo mismo que van a descontar las vacaciones que se crean.
 */
export declare function contarDiasTramo(t: Tramo, diasCorridos: boolean): number;
/** El último día de un tramo que empieza en `desde` y tiene `dias` días (corridos o hábiles). */
export declare function hastaParaDias(desde: string, dias: number, diasCorridos: boolean): string;
/**
 * LA VENTANA DE LA TEMPORADA, CON AÑO: la que está en curso o, si ya terminó, la próxima. La ventana
 * anual es «MM-DD» sin año (1/11 → 30/4); una campaña lanzada el 15/9/2026 es para la del 1/11/2026 al
 * 30/4/2027, y una lanzada el 15/1/2027, para la que ya empezó (termina el 30/4/2027).
 */
export declare function ventanaDeLaTemporada(hoy: string, tramo: TramoDeVentana): VentanaDeCampania;
/** Hasta cuándo puede elegir: `hoy` + el plazo. */
export declare const fechaLimite: (hoy: string, plazoDias: number) => string;
/** El primer día en que pueden empezar unas vacaciones avisadas hoy (lo que ASIGNA la empresa). */
export declare const primerInicioPosible: (hoy: string, avisoDias: number) => string;
/**
 * EL PRIMER DÍA QUE PUEDE PROPONER LA PERSONA (23/11/2026, regla del usuario): mañana. El aviso de `avisoMinimoDias`
 * no corre para lo que elige ella —«la aprobación no tiene que ser 30 días antes»—: corre sólo cuando vence el plazo
 * y la empresa le asigna las fechas (`validarOtorgamiento` con `porLaEmpresa`).
 * Con la anticipación de la persona prendida (06/12/2026, `anticipacionDeLaPersona`), `hoy` + esos días.
 */
export declare const primerInicioPropuesto: (hoy: string, anticipacionDias?: number) => string;
export interface Alerta {
    nivel: "error" | "aviso";
    codigo: string;
    mensaje: string;
}
/**
 * LO QUE CONVIENE SABER ANTES DE LANZAR. La cuenta que importa es la del peor caso: alguien que no elige
 * hasta la fecha límite, la empresa le asigna ese día y recién ahí corre el aviso. Si ese inicio (más los
 * días a otorgar) se pasa del fin de la ventana, la campaña no llega a otorgar en término.
 *
 * `diasMasLargo`: los días del que más tiene para gozar (si se sabe), para medir también el fin del tramo.
 */
export declare function alertasDeLanzamiento(o: {
    hoy: string;
    plazoDias: number;
    avisoDias: number;
    ventana: VentanaDeCampania;
    diasMasLargo?: number;
}): Alerta[];
/**
 * LA PROPUESTA DE LA PERSONA: uno o más tramos.
 *  · Cada tramo dentro de la ventana de la campaña (y de la suya, si su área o proyecto tiene otra).
 *  · Ninguno empieza antes de mañana. El aviso de `avisoDias` NO rige acá (23/11/2026): lo eligió la persona, y la
 *    aprobación no tiene que llegar con esa anticipación. El aviso es para lo que asigna la empresa.
 *  · Cada tramo empieza en uno de los días de inicio de la campaña (`diasDeInicio`; vacío = cualquier día).
 *  · Los tramos no se pisan. Al fraccionar (fraccionar es un acuerdo: proponerlo la persona y aprobarlo la
 *    empresa es ese acuerdo), EN ORDEN DE FECHA cada tramo lleva al menos `minPorTramo` días o, si quedan menos,
 *    todos los que quedan: sólo el último puede ser más corto. Con menos de `minPorTramo` días en total no se
 *    fracciona: van seguidos, en un solo tramo (23/11/2026).
 *  · NO HACE FALTA ELEGIR TODOS LOS DÍAS (28/11/2026, pedido del usuario: «no es una obligación»): se pueden
 *    proponer algunos y el resto queda en el saldo. Lo que no se puede es pasarse (`sobran`). Como lo elegido
 *    puede ser una parte, el mínimo por tramo rige también con un solo tramo (es fraccionar igual).
 * `erroresDePropuesta` los devuelve con código y tramo; `validarPropuesta`, sólo los mensajes (vacío = está bien).
 */
export type CodigoErrorPropuesta = "sin_tramos" | "fechas" | "ventana" | "ventana_persona" | "ya_empezo" | "anticipacion" | "dia_inicio" | "no_fraccionar" | "minimo" | "resto_junto" | "modulo" | "se_pisan" | "faltan" | "sobran";
/**
 * Un error de la propuesta, con a qué tramo apunta (24/11/2026): el calendario de la app muestra, mientras se
 * elige un tramo, sólo los errores de ese tramo. Los de la propuesta entera (`faltan`, `sobran`, `sin_tramos`)
 * no traen tramo.
 */
export interface ErrorPropuesta {
    codigo: CodigoErrorPropuesta;
    /** Índice (en `tramos`) del tramo al que apunta. */
    tramo?: number;
    /** Varios tramos: los dos que se pisan, o todos cuando no se puede fraccionar. */
    tramos?: number[];
    mensaje: string;
}
export interface PropuestaAValidar {
    tramos: Tramo[];
    diasDisponibles: number;
    ventana: VentanaDeCampania;
    ventanaPersona?: VentanaEfectiva | null;
    hoy: string;
    /** Ya no se usa para la propuesta (ver arriba); queda para no romper a quien lo manda. */
    avisoDias?: number;
    minPorTramo: number;
    diasCorridos: boolean;
    diasDeInicio?: number[] | null;
    /** Los feriados (YYYY-MM-DD): un día de inicio feriado corre el inicio al día hábil siguiente (`puedeEmpezar`). */
    feriados?: Iterable<string> | null;
    /** Días de anticipación para lo que elige la persona (0 o nada = desde mañana): ver `anticipacionDeLaPersona`. */
    anticipacionDias?: number;
}
export declare function erroresDePropuesta(o: PropuestaAValidar): ErrorPropuesta[];
/** Los mensajes de `erroresDePropuesta`, en castellano; vacío = está bien. Es lo que valida el server. */
export declare function validarPropuesta(o: PropuestaAValidar): string[];
/** Los errores que apuntan a un tramo: para mostrarlos donde se está eligiendo ese tramo. */
export declare const erroresDelTramo: (errores: ErrorPropuesta[], i: number) => ErrorPropuesta[];
/**
 * CUÁNTOS DÍAS TIENE QUE TENER, COMO MÍNIMO, EL TRAMO QUE EMPIEZA EN `desde`, dados los otros tramos ya elegidos
 * (la misma cuenta que `erroresDePropuesta`, para avisarlo en el calendario antes de confirmar): en orden de
 * fecha, el mínimo configurado o, si antes de él ya se repartió casi todo, los que quedan. También para el
 * PRIMER tramo, aunque todavía no haya otro (pedido del usuario, 24/11/2026: con 21 días no se elige uno solo):
 * con el mínimo tomado, el resto se divide o va junto. 0 sólo sin fecha de inicio.
 */
export declare function minimoDelTramo(o: {
    desde: string;
    otros: Tramo[];
    diasDisponibles: number;
    minPorTramo: number;
    diasCorridos: boolean;
}): number;
/**
 * AL OTORGAR: el goce tiene que estar dentro de la ventana. El aviso de `avisoDias` sólo cuando las fechas las
 * ASIGNA la empresa (`porLaEmpresa`: venció el plazo para elegir): el aviso por escrito sale hoy y tiene que
 * llegar. Lo que propuso la persona se aprueba aunque falten menos días (regla del usuario, 23/11/2026); sólo no
 * puede haber empezado. Devuelve los errores; vacío = se puede otorgar.
 */
export declare function validarOtorgamiento(o: {
    hoy: string;
    desde: string;
    hasta: string;
    avisoDias: number;
    ventana: VentanaDeCampania;
    porLaEmpresa: boolean;
}): string[];
/**
 * EL TRAMO ÚNICO QUE SUGIERE EL SISTEMA para quien no eligió: el primero, desde `desdeMinimo` (hoy +
 * aviso), que entra entero en la ventana (la de la campaña y la de la persona) y no toca ningún día
 * bloqueado (topes de solapamiento del área, otras vacaciones). Continuo siempre: la empresa no
 * fracciona sin acuerdo. `null` si no entra en ningún lado.
 */
export declare function sugerirTramoUnico(o: {
    dias: number;
    ventana: VentanaDeCampania;
    desdeMinimo: string;
    diasCorridos: boolean;
    ventanaPersona?: VentanaEfectiva | null;
    bloqueadas?: Iterable<string>;
    diasDeInicio?: number[] | null;
    feriados?: Iterable<string> | null;
}): Tramo | null;
export type EstadoInvitacion = "pendiente_de_invitar" | "invitado" | "acuso_recibo" | "propuso_fechas" | "rechazada" | "aprobado_notificado" | "vencido_sin_definir" | "asignado_por_empresa_notificado"
/** Ya no le quedan días de ese año (los tomó por otra vía): no hay nada que otorgar. */
 | "sin_dias_pendientes"
/** Se la sacó de la campaña al cambiar los tipos de contrato (23/11/2026): no elige acá ni se le asigna. */
 | "retirada";
/** Lo que se muestra: el estado guardado, o «en curso» / «gozado» cuando las vacaciones otorgadas ya empezaron. */
export type EstadoVisible = EstadoInvitacion | "en_curso" | "gozado";
export declare const ETIQUETA_ESTADO: Record<EstadoVisible, string>;
/** Los estados en que la persona todavía puede elegir (y en que la tarjeta de la app está viva). */
export declare const PUEDE_PROPONER: EstadoInvitacion[];
/** Los estados ya otorgados: hubo aviso por escrito. */
export declare const OTORGADOS: EstadoInvitacion[];
/** Los que ya no deben nada: otorgados con aviso, o sin días que otorgar. La campaña cierra sólo si todos están acá. */
export declare const RESUELTOS: EstadoInvitacion[];
/** «En curso» o «gozado» según las fechas otorgadas; si no, el estado guardado. */
export declare function estadoVisible(estado: EstadoInvitacion, otorgados: Tramo[], hoy: string): EstadoVisible;
/**
 * LAS ALERTAS DE SEGUIMIENTO DE UNA PERSONA: no acusó recibo, la fecha límite está por vencer, o lo que
 * propuso empieza pronto y todavía no se aprobó. El aviso de `avisoDias` no se mide acá: lo propuesto por la
 * persona no lo necesita (23/11/2026).
 */
export declare function alertasDeInvitacion(o: {
    estado: EstadoInvitacion;
    fechaLimite: string;
    acuseInvitacionAt?: string | Date | null;
    invitadoAt?: string | Date | null;
    tramos?: Tramo[];
    hoy: string;
    avisoDias: number;
}): Alerta[];
/**
 * QUIÉN ELIGE PRIMERO (23/11/2026). Una regla de solapamiento puede ordenar la elección de las personas que alcanza
 * (las del mismo rol, en su ámbito) por ANTIGÜEDAD: la más antigua elige primero, pero con un turno de
 * `diasPorTurno` días para no frenar a las demás.
 *  · El turno de la persona en el lugar k (desde 0) empieza en `base + k × diasPorTurno`. `base` es el día en que
 *    se armaron los turnos (el lanzamiento, o el día en que se prendió el orden en una campaña que ya corría).
 *  · Se le abre antes si todas las que tiene adelante ya eligieron (o ya no pueden elegir).
 *  · Si no elige en su turno no pierde nada salvo la prioridad: puede elegir hasta la fecha límite, como todas.
 *  · Si el turno empezaría después de la fecha límite, se recorta a la fecha límite (`recortado`) y el tablero
 *    lo avisa: el grupo es largo para el plazo.
 */
export interface TurnoDeEleccion {
    /** La regla de solapamiento y su ámbito (proyecto × área): un grupo. */
    grupo: string;
    reglaId: string;
    regla: string;
    /** Su lugar en el grupo (desde 1) y cuántas son. */
    orden: number;
    de: number;
    base: string;
    diasPorTurno: number;
    /** Desde qué día puede elegir aunque las de adelante no hayan elegido. */
    desde: string;
    /** Las invitaciones que tiene adelante. */
    delante: string[];
    recortado: boolean;
}
export interface MiembroDelTurno {
    invitacionId: string;
    nombre: string;
    /** Días de antigüedad (más = más antigua). */
    antiguedadDias: number;
    /** Fecha de ingreso, para desempatar (la más vieja primero). */
    ingreso?: string | null;
}
/** De la más antigua a la más nueva; a igual antigüedad, la de ingreso más viejo y después por nombre. */
export declare function ordenarPorAntiguedad<T extends MiembroDelTurno>(miembros: T[]): T[];
/** Los turnos de un grupo: uno por persona, en orden de antigüedad. Un grupo de una sola persona no tiene turnos. */
export declare function armarTurnos(o: {
    grupo: string;
    reglaId: string;
    regla: string;
    miembros: MiembroDelTurno[];
    base: string;
    diasPorTurno: number;
    fechaLimite: string;
}): Map<string, TurnoDeEleccion>;
export interface EstadoDelTurno {
    abierto: boolean;
    /** Desde cuándo puede elegir sin esperar (el más tardío de sus turnos); null si no tiene turnos. */
    desde: string | null;
    /** Cuántas de las que tiene adelante todavía no eligieron. */
    esperando: number;
    orden: number | null;
    de: number | null;
    regla: string | null;
}
/**
 * ¿Ya puede elegir? Con varios grupos (varias reglas), tiene que estar abierto en todos. `yaEligio`: si la
 * invitación de adelante ya no está esperando para elegir (propuso, se le otorgó, venció…).
 */
export declare function estadoDelTurno(turnos: TurnoDeEleccion[] | null | undefined, hoy: string, yaEligio: (invitacionId: string) => boolean): EstadoDelTurno;
