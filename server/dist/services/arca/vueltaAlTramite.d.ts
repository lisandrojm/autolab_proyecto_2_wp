/**
 * EL ALTA QUE ARCA NO MUESTRA VUELVE A TRÁMITE IMPOSITIVO (09/12/2026, pedido del usuario).
 *
 * Lo que pasó con Jorge García (jornada del 15/11): la corrida de altas leyó «registrada» el 19/11, el
 * contrato avanzó —y como Jornada no firma nada, saltó directo a Contratados, «Disponible»—, y después la
 * constancia no se pudo bajar en tres intentos porque ARCA no mostraba la relación. Quedó «Alta en ARCA ·
 * Requiere revisión» en Contratos, con la persona disponible, y sin forma de volver a presentarla.
 *
 * La regla (`vuelveAlTramite`, en `cicloConstancia.ts`): si la constancia fue a revisión porque ARCA NO
 * MOSTRÓ la relación, el alta no está. Entonces:
 *
 *   1. El alta del contrato pasa a `fallida` con el motivo (`sinConstancia: true`): así entra en «Alta
 *      temprana de ARCA» para presentarla de nuevo, y el padrón ya no la cuenta como alta.
 *   2. El contrato vuelve al estado impositivo de Alta temprana (paso 2): deja de ser «Disponible».
 *   3. La fila de la constancia queda en revisión con `devueltaAlTramiteEl`: no cuenta como alta en ARCA.
 *      Cuando el alta se vuelve a presentar, `sincronizarConstancias` la reabre como recién presentada.
 *
 * No se avisa a nadie. Lo registra el historial de la constancia.
 */
/** El estado impositivo de Alta temprana de ARCA (paso 2 del circuito), o null si el tenant no lo tiene. */
export declare function estadoDeAltaTemprana(): Promise<any | null>;
export declare function devolverAlTramiteImpositivo(tenantObjectId: any, clave: string, o?: {
    ahora?: Date;
}): Promise<{
    ok: boolean;
    motivo: string;
}>;
/**
 * Las que ya estaban en revisión por «ARCA no mostró la relación» antes de esta regla (como Jorge García):
 * se devuelven todas. Idempotente: las ya devueltas se saltean. Con `dry` sólo lista.
 */
export declare function devolverLasSinConstancia(tenantObjectId: any, o?: {
    dry?: boolean;
}): Promise<{
    clave: string;
    nombre: string;
    ok: boolean;
    motivo: string;
}[]>;
