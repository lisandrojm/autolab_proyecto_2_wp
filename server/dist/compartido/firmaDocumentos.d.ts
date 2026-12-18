/**
 * ═══════════════════════════════════════════════════════════════════════
 * ESTADOS DE FIRMA DE VACACIONES Y PEDIDOS (08/12/2026, pedido del usuario)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * «Esta firma también tiene que tener estados como los contratos» (y Pedidos también), y después: «son estados y
 * dependencias, que sea igual que en contratos». Plan aprobado en dos partes:
 *
 *   A) ESTADOS Y DEPENDENCIAS (esto): estados propios con nombre y color, pasos configurables (Dependencias) y cada
 *      solicitud/pedido guarda su estado (`estadoFirmaId`) y se puede mover. La firma sigue siendo la de siempre
 *      —manual: al aprobar queda «enviada», la persona avisa, el admin marca «Firmado»— y su estado interno
 *      (`signatureStatus`) sigue mandando, porque de él dependen el saldo, el cambio de turno y las cancelaciones.
 *      Por eso CADA ESTADO ESTÁ ATADO A UNA ETAPA (`base`): pendiente, enviada o firmada. Las tres que vienen
 *      cargadas (`esBase`) no se borran ni salen del flujo.
 *   B) Después: transiciones automáticas por carpetas de Dropbox, como contratos.
 *
 * No es el catálogo de estados de contratos (`infos` type «estado-empleado»): ése es global de la base, sin tenant,
 * y lo leen ~37 partes del circuito de contratación. Éste es aparte y por tenant (`estados_firma`).
 *
 * Reglas puras, compartidas por el server (que valida) y las pantallas (que dibujan los badges y los selectores).
 */
/** `compensatorio` (18/12/2026): la solicitud de días del banco, con su propio documento y plantilla, como Vacaciones. */
export type EntidadFirma = "vacacion" | "pedido" | "compensatorio";
/**
 * Las etapas, en el orden del flujo (09/12/2026: las mismas cinco que la firma de contratos). `solicitud` y
 * `envio_documentacion` salen del estado de la solicitud/pedido y de si su documento ya entró a Dropbox Sign; las otras
 * tres, de `signatureStatus` (ver `etapaDeFirma`).
 */
export type BaseFirma = "solicitud" | "envio_documentacion" | "pending" | "sent" | "signed";
export declare const ENTIDADES_FIRMA: EntidadFirma[];
export declare const BASES_FIRMA: BaseFirma[];
/** Cómo se llama y se ve cada etapa si nadie la cambió (lo mismo que se veía antes: «Firma Pendiente», etc.). */
export declare const ESTADO_FIRMA_POR_DEFECTO: Record<BaseFirma, {
    nombre: string;
    color: string;
    queEs: string;
}>;
export declare const ETIQUETA_ENTIDAD: Record<EntidadFirma, string>;
export interface EstadoFirma {
    _id?: string;
    entidad: EntidadFirma;
    base: BaseFirma;
    nombre: string;
    /** "#rrggbb" */
    color: string;
    /** Sólo pedidos: las categorías (OrderConfig) en las que se ofrece. Vacío = todas. */
    categoriaIds?: string[];
    /** Las tres etapas que vienen cargadas: no se borran, no cambian de etapa y no salen del flujo. */
    esBase?: boolean;
    /**
     * PASO DEL FLUJO (Dependencias, como `ordenDependencia` de los estados de contratos). Los del mismo paso son
     * alternativas. null/ausente = fuera del flujo («Sin asignar»).
     */
    paso?: number | null;
}
/** El tipo de badge que ya usan las pantallas → la etapa interna. */
export declare const BASE_DE_BADGE: Record<string, BaseFirma>;
/** Al revés: la etapa → el tipo de badge que dibujan las pantallas. */
export declare const BADGE_DE_BASE: Record<BaseFirma, string>;
/**
 * EN QUÉ ETAPA DE LA FIRMA ESTÁ una solicitud o un pedido (09/12/2026). null si no requiere firma o ya no sigue
 * (rechazada, cancelada).
 *   · por aprobar (pending / pre_approved)                 → solicitud
 *   · firmada                                              → signed
 *   · aprobada y su documento todavía no entró a Dropbox Sign → envio_documentacion (está en Generar documentos)
 *   · en Dropbox Sign: enviada (Pendbox) → sent; si no, en el Outbox → pending
 */
export declare function etapaDeFirma(r: {
    status?: string | null;
    requiere?: boolean | null;
    signatureStatus?: string | null;
    enCircuito?: boolean | null;
}): BaseFirma | null;
export declare const esColor: (v: unknown) => v is string;
/** ¿Se ofrece ese estado para un registro de esa categoría? (vacaciones: siempre; pedidos: sin categorías = todas). */
export declare const aplicaA: (e: EstadoFirma, categoriaId?: string | null) => boolean;
/** Los estados que se pueden elegir para un registro que está en esa etapa (el selector del detalle), por paso. */
export declare function opcionesDeEstadoFirma(estados: readonly EstadoFirma[] | null | undefined, entidad: EntidadFirma, base: BaseFirma, categoriaId?: string | null): EstadoFirma[];
/**
 * EL ESTADO QUE SE MUESTRA para un registro en esa etapa:
 *   1. el que tiene guardado (`estadoFirmaId`), si es de esa etapa y se ofrece para su categoría;
 *   2. si no, uno propio de su categoría (pedidos);
 *   3. si no, el de la etapa que viene cargado (`esBase`).
 * Así, cuando el circuito cambia la etapa (aprobar → enviada, marcar firmado), el guardado de la etapa vieja deja de
 * valer solo, sin tocar las rutas que la cambian. null si el catálogo todavía no lo tiene.
 */
export declare function estadoFirmaPara(estados: readonly EstadoFirma[] | null | undefined, entidad: EntidadFirma, base: BaseFirma, categoriaId?: string | null, estadoFirmaId?: string | null): EstadoFirma | null;
/** Lo que mandó la pantalla al crear o editar, ya limpio; o el error en palabras. */
export declare function validarEstadoFirma(body: {
    entidad?: unknown;
    base?: unknown;
    nombre?: unknown;
    color?: unknown;
    categoriaIds?: unknown;
}, o: {
    esBase?: boolean;
    baseActual?: BaseFirma;
}): {
    ok: true;
    estado: Omit<EstadoFirma, "_id" | "esBase" | "paso">;
} | {
    ok: false;
    error: string;
};
/** El paso por defecto de cada etapa (los tres que vienen cargados): 1, 2, 3. */
export declare const PASO_POR_DEFECTO: Record<BaseFirma, number>;
/**
 * VALIDAR LAS DEPENDENCIAS (el «Guardar flujo» de la pestaña Dependencias). `pasos`: los ids de cada paso, en orden;
 * lo que no aparece queda «Sin asignar». Reglas, porque cada estado sigue atado a una etapa del circuito:
 *   · un paso agrupa estados de UNA sola etapa (las alternativas son de la misma etapa);
 *   · los pasos respetan el orden de las etapas (solicitud → envío de documentación → pendiente → enviada → firmada);
 *   · las tres etapas que vienen cargadas no salen del flujo.
 * Devuelve el paso de cada estado (1, 2, …; null = fuera del flujo) o el error en palabras.
 */
export declare function validarDependencias(estados: readonly EstadoFirma[], pasos: unknown): {
    ok: true;
    pasoDe: Map<string, number | null>;
} | {
    ok: false;
    error: string;
};
