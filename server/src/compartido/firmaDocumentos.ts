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

export const ENTIDADES_FIRMA: EntidadFirma[] = ["vacacion", "pedido"];
export const BASES_FIRMA: BaseFirma[] = ["pending", "sent", "signed"];

/** Cómo se llama y se ve cada etapa si nadie la cambió (lo mismo que se veía antes: «Firma Pendiente», etc.). */
export const ESTADO_FIRMA_POR_DEFECTO: Record<BaseFirma, { nombre: string; color: string; queEs: string }> = {
  pending: { nombre: "Firma pendiente", color: "#d97706", queEs: "Requiere firma y todavía no se mandó (antes de aprobar)." },
  sent: { nombre: "Firma enviada", color: "#059669", queEs: "Aprobada: el documento está listo para que la persona lo firme." },
  signed: { nombre: "Firmado", color: "#2563eb", queEs: "El admin verificó la firma y la marcó como firmada." },
};

export const ETIQUETA_ENTIDAD: Record<EntidadFirma, string> = { vacacion: "Vacaciones", pedido: "Pedidos" };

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
export const BASE_DE_BADGE: Record<string, BaseFirma> = { firma_pendiente: "pending", firma_enviado_a_firmar: "sent", firma_firmado: "signed" };

export const esColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);

/**
 * El estado que se muestra: para un pedido, el de su categoría si hay uno; si no, el general de la etapa. null si el
 * catálogo todavía no lo tiene (la pantalla usa el de siempre).
 */
export function estadoFirmaPara(estados: readonly EstadoFirma[] | null | undefined, entidad: EntidadFirma, base: BaseFirma, categoriaId?: string | null): EstadoFirma | null {
  const deLaEtapa = (estados || []).filter((e) => e.entidad === entidad && e.base === base);
  if (entidad === "pedido" && categoriaId) {
    const propio = deLaEtapa.find((e) => (e.categoriaIds || []).map(String).includes(String(categoriaId)));
    if (propio) return propio;
  }
  return deLaEtapa.find((e) => (e.categoriaIds || []).length === 0) || null;
}

/** Lo que mandó la pantalla al crear o editar, ya limpio; o el error en palabras. */
export function validarEstadoFirma(
  body: { entidad?: unknown; base?: unknown; nombre?: unknown; color?: unknown; categoriaIds?: unknown },
  o: { existentes: readonly EstadoFirma[]; editandoId?: string | null; esBase?: boolean },
): { ok: true; estado: Omit<EstadoFirma, "_id" | "esBase"> } | { ok: false; error: string } {
  const entidad = body.entidad as EntidadFirma;
  const base = body.base as BaseFirma;
  if (!ENTIDADES_FIRMA.includes(entidad)) return { ok: false, error: "Entidad desconocida: tiene que ser vacación o pedido." };
  if (!BASES_FIRMA.includes(base)) return { ok: false, error: "Etapa desconocida: tiene que ser pendiente, enviada o firmada." };
  const nombre = typeof body.nombre === "string" ? body.nombre.trim().replace(/\s+/g, " ") : "";
  if (!nombre) return { ok: false, error: "Poné un nombre al estado." };
  if (nombre.length > 40) return { ok: false, error: "El nombre puede tener hasta 40 letras." };
  if (!esColor(body.color)) return { ok: false, error: "El color no es válido." };
  const categoriaIds = o.esBase ? [] : [...new Set(Array.isArray(body.categoriaIds) ? (body.categoriaIds as unknown[]).map(String).filter(Boolean) : [])];
  if (!o.esBase) {
    if (entidad !== "pedido") return { ok: false, error: "En vacaciones sólo están las tres etapas: cambiales el nombre y el color." };
    if (categoriaIds.length === 0) return { ok: false, error: "Elegí al menos una categoría: el estado general de la etapa ya existe." };
    const choca = o.existentes.find((e) => String(e._id) !== String(o.editandoId || "") && e.entidad === entidad && e.base === base && (e.categoriaIds || []).some((c) => categoriaIds.includes(String(c))));
    if (choca) return { ok: false, error: `Alguna de esas categorías ya tiene su estado para esta etapa («${choca.nombre}»).` };
  }
  return { ok: true, estado: { entidad, base, nombre, color: body.color.toLowerCase(), categoriaIds } };
}
