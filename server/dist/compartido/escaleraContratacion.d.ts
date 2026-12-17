/**
 * ESCALERA DE CONTRATACIÓN (29/11/2026): QUÉ PLAZO SUGERIR PARA EL PRÓXIMO CONTRATO SEGÚN LA ANTIGÜEDAD.
 *
 * La empresa renovaba los plazos fijos mes a mes (18 vigentes en LN+): mucha carga operativa por nada. La escalera
 * SUGIERE plazos crecientes a medida que la persona suma antigüedad —1, 3, 3, 5, 6 y 6 meses con los hitos de
 * fábrica— hasta el umbral (24 meses), donde lo que corresponde es el tiempo indeterminado. Es una SUGERENCIA: se
 * precarga o se ofrece, se puede cambiar, nunca se aplica sola y nunca frena a nadie.
 *
 * Puro, sin Mongo ni reloj: todo entra por parámetro. Lo usan el server (Por vencer, la sugerencia del alta, la
 * ficha) y la vista previa de Configuración → Contratos → Escalera, con el mismo cálculo.
 *
 * CÓMO SE CALCULA (reglas del brief del 29/11/2026, con las correcciones del usuario del mismo día):
 *   · Antigüedad en meses = días / 30,44, a la fecha de INICIO del contrato nuevo.
 *   · Sin antigüedad (nunca estuvo): 1 mes, y el tipo «a prueba» como alternativa.
 *   · En el umbral o más (el último hito, 24): tiempo indeterminado, con alerta. Nunca más plazo fijo.
 *   · Si no: falta = próximo hito − antigüedad. Si falta menos de un mes se apunta al hito siguiente; si no hay
 *     siguiente, tiempo indeterminado con alerta. Plazo = `falta` redondeado, entre 1 y `topeMeses`.
 *   · «No bajar»: nunca menos que el último plazo (aunque pase el tope de 6), salvo que eso haga pasar el umbral.
 *   · Tope de salto (opcional): no más de N meses sobre el último.
 *   · TOPE DURO de 11 meses: ningún plazo sugerido llega a 12, ni por «no bajar». Un contrato de un año o más ya
 *     no es una renovación: es otra conversación.
 *   · Nunca se pasa el umbral: se recorta para llegar justo.
 *   · Nunca se pasa el fin del proyecto. Salvo que ese fin ya haya pasado (LN+ figura con fin 22/02/2025): ahí el
 *     dato está viejo, no se recorta y se avisa.
 *   · Si el contrato anterior NO SE CUMPLIÓ (terminó antes de su fin pactado), no se avanza: mismo plazo que ese.
 */
export type MedidaAntiguedad = "diasTrabajados" | "antiguedadDesdePrimeraAlta";
export interface ConfigEscalera {
    /** La sugerencia en Por vencer, en la renovación, en el alta y en la ficha. Apagada por defecto. */
    activo: boolean;
    /**
     * PREAVISO LARGO (interruptor propio, 29/11/2026, pedido del usuario: «poder prender el preaviso sin prender la
     * escalera»): los contratos de más de un mes aparecen en Por vencer 60 días antes y son urgentes desde los 30.
     * Apagado por defecto.
     */
    preavisoActivo: boolean;
    /** Hitos de antigüedad en meses, crecientes. El ÚLTIMO es el umbral del tiempo indeterminado. */
    hitosMeses: number[];
    /** El plazo más largo que sale de los hitos. «No bajar» puede pasarlo; el tope duro (11) no. */
    topeMeses: number;
    /** Cuánto puede subir el plazo sobre el último, como mucho. `null` = sin tope. */
    topeSaltoMeses: number | null;
    medida: MedidaAntiguedad;
    /** Tipo de contrato (`contratos._id`) «a prueba»: indeterminado con período de prueba. Se elige por id. */
    tipoAPruebaId: string | null;
    /** Tipo de contrato (`contratos._id`) por tiempo indeterminado. Se elige por id. */
    tipoIndeterminadoId: string | null;
    /**
     * LOS TIPOS A LOS QUE APLICA (revisión del usuario, 29/11/2026): explícito, con tilde. Un tipo entra sólo si está
     * acá —y sigue siendo elegible: alta temprana, no indeterminado—; de fábrica, ninguno. Antes entraba todo tipo
     * elegible, Jornada incluida. La antigüedad NO mira esta lista: cuenta todos los contratos con la empleadora.
     */
    tiposIncluidosIds: string[];
    /**
     * TERMINAR A FIN DE MES (29/11/2026, pedido del usuario; prendido de fábrica): el vencimiento sugerido va al fin de
     * mes MÁS CERCANO (30/11/2026: antes iba siempre al del mes en que caía): del 1 al 15, el último día del mes anterior;
     * del 16 en adelante, el de ese mes. Ver `finDeMesMasCercano`. Nunca si eso pasa el umbral; el fin del proyecto se
     * aplica después, igual que siempre.
     */
    terminarAFinDeMes: boolean;
    /**
     * PERÍODO DE PRUEBA del tipo «a prueba», en meses (6 de fábrica; un convenio puede llevarlo a 8 o 12). Sólo para
     * avisar cuándo termina: el contrato no lleva fecha de baja y a ARCA no se manda nada por esto.
     */
    mesesDePrueba: number;
    /**
     * PRUEBAS POR VENCER (29/11/2026, módulo propio, apagado de fábrica): avisa de los contratos «a prueba» cuya prueba
     * termina, pide «Sigue» / «No sigue» y arma la tarea de baja para los Admin. Independiente de `activo`: sólo
     * necesita el tipo «a prueba» elegido. Ver `compartido/pruebasPorVencer.ts`.
     */
    pruebasActivo: boolean;
    /** Con cuántos días de anticipación aparece una prueba que termina (45 de fábrica). */
    avisoPruebaDias: number;
    /** Desde cuántos días antes es urgente (15 de fábrica): sólo las urgentes suman al número del inicio. */
    urgentePruebaDias: number;
}
export declare const CONFIG_ESCALERA_POR_DEFECTO: ConfigEscalera;
/** Días de un mes para medir antigüedad (365,25 / 12). */
export declare const DIAS_POR_MES = 30.44;
/** Ningún plazo sugerido llega a 12 meses (corrección del usuario, 29/11/2026). */
export declare const TOPE_DURO_MESES = 11;
/**
 * ¿ESTE TIPO PUEDE ENTRAR EN LA ESCALERA? (es lo que se ofrece para tildar). Sólo los que hacen alta temprana en ARCA
 * y NO son por tiempo indeterminado. Nunca Servicios (constancia de CUIT): no es relación laboral.
 */
export declare const entraEnLaEscalera: (tipo: {
    esTiempoIndeterminado?: boolean | null;
} | null | undefined, tramite: string | null | undefined) => boolean;
/** ¿Está prendido el módulo «Pruebas por vencer»? Sólo necesita el tipo «a prueba», no la escalera. */
export declare const pruebasPrendidas: (c: Pick<ConfigEscalera, "pruebasActivo" | "tipoAPruebaId">) => boolean;
/** ¿Se informa el período de prueba (la caja del alta, la ficha)? Con la escalera o con «Pruebas por vencer» prendidas. */
export declare const infoDePruebaVisible: (c: Pick<ConfigEscalera, "pruebasActivo" | "activo" | "tipoAPruebaId">) => boolean;
/** ¿Este tipo entra? Tiene que estar tildado en la configuración Y seguir siendo elegible. */
export declare const tipoEnLaEscalera: (config: Pick<ConfigEscalera, "tiposIncluidosIds">, tipoId: string | null | undefined, elegible: boolean) => boolean;
/** Lo guardado (o lo que manda la pantalla) con los valores de fábrica donde falte. No valida: ver `validarConfigEscalera`. */
export declare function normalizarConfigEscalera(raw: any): ConfigEscalera;
/** El primer problema de la configuración, o `null` si se puede guardar. */
export declare function validarConfigEscalera(c: ConfigEscalera): string | null;
export declare const diasEntre: (a: string, b: string) => number;
export declare const sumarDias: (iso: string, dias: number) => string;
/**
 * EL ÚLTIMO DÍA DE UN PLAZO DE N MESES CALENDARIO: el día anterior al mismo día del mes, N meses después. Del 01/12
 * por 2 meses, hasta el 31/01. Si ese día no existe (del 31/01 por 1 mes no hay 31/02), se toma el 1 del mes
 * siguiente, así que termina el último día del mes: 28/02.
 */
/** El último día del mes de una fecha: 28/01/2027 → 31/01/2027. */
export declare function ultimoDiaDelMes(iso: string): string;
/** Con el fin de mes, el contrato no puede quedar con menos que esto en el mes del alta. */
export declare const DIAS_MINIMOS_EN_EL_MES_DEL_ALTA = 15;
/**
 * EL FIN DE MES MÁS CERCANO A UN VENCIMIENTO (30/11/2026, pedido del usuario después de probarlo). Si el vencimiento
 * calendario cae del 1 al 15, el último día del mes anterior; del 16 en adelante, el último día de ese mes. Nunca
 * antes del alta, ni en el mismo mes del alta si eso deja menos de 15 días: en ese caso, el fin del mes siguiente.
 *   alta 10/12 + 1 mes (vence 09/01) → 31/12 · alta 29/11 + 2 (28/01) → 31/01 · alta 20/12 + 1 (19/01) → 31/01
 *   alta 01/12 + 1 (31/12) → 31/12 · alta 16/02 + 1 (15/03 → 28/02, 13 días en febrero) → 31/03
 */
export declare function finDeMesMasCercano(alta: string, vencimiento: string): string;
/**
 * EL ÚLTIMO DÍA DEL PERÍODO DE PRUEBA: N meses calendario desde el alta (alta 01/12 con 6 meses → 31/05). No se corre
 * a fin de mes: es un plazo legal, no un vencimiento que se elige.
 */
export declare const finDePrueba: (alta: string, meses: number) => string;
export declare function finDePlazo(inicio: string, meses: number): string;
/** Cuántos meses dura un contrato (alta y baja incluidas), redondeado y 1 como mínimo: uno de 28 a 31 días es de 1 mes. */
export declare const plazoEnMeses: (alta: string, baja: string) => number;
export type CodigoAlertaEscalera = "umbral" | "sin_hito_siguiente" | "llega_al_umbral" | "recorte_umbral" | "tope_duro" | "recorte_fin_proyecto" | "fin_proyecto_vencido" | "anterior_no_cumplido" | "sin_tipo_indeterminado" | "sin_datos" | "fuentes_difieren" | "decision_no_sigue" | "decision_sigue";
export interface AlertaEscalera {
    codigo: CodigoAlertaEscalera;
    texto: string;
}
export interface EntradaEscalera {
    config: ConfigEscalera;
    /** Días de antigüedad con la empleadora del contrato, al inicio. `null` = no se puede saber (sin CUIL). */
    antiguedadDias: number | null;
    /** Cuánto duró el contrato anterior con esa empleadora, en meses (`plazoEnMeses`). `null` = no hubo. */
    ultimoPlazoMeses: number | null;
    /** ¿El anterior llegó a su fin pactado? Ausente = sí. */
    anteriorCumplido?: boolean;
    /** "YYYY-MM-DD": inicio del contrato nuevo. */
    inicio: string;
    /** "YYYY-MM-DD" del fin del proyecto, si tiene. */
    finProyecto?: string | null;
    /** El tipo del contrato (el que vence, o el elegido en el alta): es el que se sugiere mientras sea plazo fijo. */
    tipoActualId: string | null;
}
export interface SugerenciaEscalera {
    resultado: "plazo_fijo" | "indeterminado" | "sin_datos";
    /** El tipo sugerido (`contratos._id`): el mismo del contrato, o el de tiempo indeterminado. */
    tipoId: string | null;
    plazoMeses: number | null;
    /** "YYYY-MM-DD", o `null` si es indeterminado. */
    fin: string | null;
    /** El hito de antigüedad al que apunta este contrato. */
    hito: number | null;
    antiguedadMeses: number | null;
    alertas: AlertaEscalera[];
    /** Para mostrar: por qué ese plazo, en una o dos oraciones. */
    motivo: string;
    /** Otra opción válida: el tipo «a prueba» para quien nunca estuvo. */
    alternativa: {
        tipoId: string;
        motivo: string;
    } | null;
}
export declare function sugerirPlazo(e: EntradaEscalera): SugerenciaEscalera;
