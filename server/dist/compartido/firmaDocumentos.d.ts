/**
 * ═══════════════════════════════════════════════════════════════════════
 * ESTADOS DE FIRMA DE VACACIONES Y PEDIDOS (08/12/2026, pedido del usuario)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * «Esta firma también tiene que tener estados como los contratos» (y Pedidos también). Decisión del usuario: paso 1,
 * NOMBRES Y COLORES. La firma de vacaciones y pedidos sigue siendo la de siempre —manual: al aprobar queda «enviada»,
 * la persona avisa «ya firmé», el admin marca «Firmado»— y su estado interno (`signatureStatus`) NO cambia, porque de
 * él dependen el saldo de días, el cambio de turno y las reglas de cancelación. Lo configurable es cómo se ve:
 *
 *   · Cada entidad (vacación, pedido) tiene un estado por cada etapa interna (`base`): pendiente, enviada, firmada.
 *     Esos tres vienen cargados (`esBase`) y no se borran: se les cambia el nombre y el color.
 *   · En pedidos, además, un estado puede ser sólo para algunas categorías (como los estados de contratos son para
 *     algunos tipos de contrato): para esas categorías le gana al general de su etapa.
 *
 * No es el catálogo de estados de contratos (`infos` type «estado-empleado»): ése es global de la base, sin tenant,
 * y lo leen ~37 partes del circuito de contratación. Éste es aparte y por tenant (`estados_firma`).
 *
 * Reglas puras, compartidas por el server (que valida) y las pantallas (que dibujan los badges).
 */
export type EntidadFirma = "vacacion" | "pedido";
export type BaseFirma = "pending" | "sent" | "signed";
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
    /** Sólo pedidos: las categorías (OrderConfig) para las que rige. Vacío = todas (el general de la etapa). */
    categoriaIds?: string[];
    /** Los tres generales que vienen cargados: no se borran ni se les cambian las categorías. */
    esBase?: boolean;
}
/** El tipo de badge que ya usan las pantallas → la etapa interna. */
export declare const BASE_DE_BADGE: Record<string, BaseFirma>;
export declare const esColor: (v: unknown) => v is string;
/**
 * El estado que se muestra: para un pedido, el de su categoría si hay uno; si no, el general de la etapa. null si el
 * catálogo todavía no lo tiene (la pantalla usa el de siempre).
 */
export declare function estadoFirmaPara(estados: readonly EstadoFirma[] | null | undefined, entidad: EntidadFirma, base: BaseFirma, categoriaId?: string | null): EstadoFirma | null;
/** Lo que mandó la pantalla al crear o editar, ya limpio; o el error en palabras. */
export declare function validarEstadoFirma(body: {
    entidad?: unknown;
    base?: unknown;
    nombre?: unknown;
    color?: unknown;
    categoriaIds?: unknown;
}, o: {
    existentes: readonly EstadoFirma[];
    editandoId?: string | null;
    esBase?: boolean;
}): {
    ok: true;
    estado: Omit<EstadoFirma, "_id" | "esBase">;
} | {
    ok: false;
    error: string;
};
