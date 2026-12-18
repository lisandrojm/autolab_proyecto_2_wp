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

export const ENTIDADES_FIRMA: EntidadFirma[] = ["vacacion", "pedido", "compensatorio"];
export const BASES_FIRMA: BaseFirma[] = ["solicitud", "envio_documentacion", "pending", "sent", "signed"];

/** Cómo se llama y se ve cada etapa si nadie la cambió (lo mismo que se veía antes: «Firma Pendiente», etc.). */
export const ESTADO_FIRMA_POR_DEFECTO: Record<BaseFirma, { nombre: string; color: string; queEs: string }> = {
  // Los mismos nombres y colores que los estados de firma de contratos (Outbox, Pendbox, Requested signatures en Dropbox Sign).
  solicitud: { nombre: "Solicitud pendiente", color: "#d97706", queEs: "Espera aprobación (supervisor → coordinador → RR.HH., según quién pide)." },
  envio_documentacion: { nombre: "Envio de documentacion", color: "#1d4ed8", queEs: "Aprobada: falta generar el documento y mandarlo a Dropbox Sign (Generar documentos)." },
  pending: { nombre: "Firma pendiente", color: "#db2777", queEs: "Requiere firma y todavía no se mandó a firmar (en Dropbox Sign, el Outbox)." },
  sent: { nombre: "Firma enviada", color: "#0ea5e9", queEs: "Se mandó a firmar y se espera la firma de la persona (en Dropbox Sign, el Pendbox)." },
  signed: { nombre: "Disponible", color: "#16a34a", queEs: "Volvió firmada (en Dropbox Sign, Requested signatures)." },
};

export const ETIQUETA_ENTIDAD: Record<EntidadFirma, string> = { vacacion: "Vacaciones", pedido: "Pedidos", compensatorio: "Compensatorios" };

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
export const BASE_DE_BADGE: Record<string, BaseFirma> = { firma_solicitud: "solicitud", firma_envio_documentacion: "envio_documentacion", firma_pendiente: "pending", firma_enviado_a_firmar: "sent", firma_firmado: "signed" };
/** Al revés: la etapa → el tipo de badge que dibujan las pantallas. */
export const BADGE_DE_BASE: Record<BaseFirma, string> = { solicitud: "firma_solicitud", envio_documentacion: "firma_envio_documentacion", pending: "firma_pendiente", sent: "firma_enviado_a_firmar", signed: "firma_firmado" };

/**
 * EN QUÉ ETAPA DE LA FIRMA ESTÁ una solicitud o un pedido (09/12/2026). null si no requiere firma o ya no sigue
 * (rechazada, cancelada).
 *   · por aprobar (pending / pre_approved)                 → solicitud
 *   · firmada                                              → signed
 *   · aprobada y su documento todavía no entró a Dropbox Sign → envio_documentacion (está en Generar documentos)
 *   · en Dropbox Sign: enviada (Pendbox) → sent; si no, en el Outbox → pending
 */
export function etapaDeFirma(r: { status?: string | null; requiere?: boolean | null; signatureStatus?: string | null; enCircuito?: boolean | null }): BaseFirma | null {
  if (!r.requiere) return null;
  if (r.signatureStatus === "signed") return "signed";
  const st = String(r.status || "");
  if (st === "pending" || st === "pre_approved") return "solicitud";
  if (st === "rejected" || st === "cancelled") return null;
  if (!r.enCircuito) return "envio_documentacion";
  return r.signatureStatus === "sent" ? "sent" : "pending";
}

export const esColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);

/** ¿Se ofrece ese estado para un registro de esa categoría? (vacaciones: siempre; pedidos: sin categorías = todas). */
export const aplicaA = (e: EstadoFirma, categoriaId?: string | null): boolean => e.entidad !== "pedido" || (e.categoriaIds || []).length === 0 || (!!categoriaId && (e.categoriaIds || []).map(String).includes(String(categoriaId)));

const porPaso = (a: EstadoFirma, b: EstadoFirma) => (a.paso ?? 999) - (b.paso ?? 999) || Number(!!b.esBase) - Number(!!a.esBase) || a.nombre.localeCompare(b.nombre);

/** Los estados que se pueden elegir para un registro que está en esa etapa (el selector del detalle), por paso. */
export function opcionesDeEstadoFirma(estados: readonly EstadoFirma[] | null | undefined, entidad: EntidadFirma, base: BaseFirma, categoriaId?: string | null): EstadoFirma[] {
  return (estados || []).filter((e) => e.entidad === entidad && e.base === base && aplicaA(e, categoriaId)).sort(porPaso);
}

/**
 * EL ESTADO QUE SE MUESTRA para un registro en esa etapa:
 *   1. el que tiene guardado (`estadoFirmaId`), si es de esa etapa y se ofrece para su categoría;
 *   2. si no, uno propio de su categoría (pedidos);
 *   3. si no, el de la etapa que viene cargado (`esBase`).
 * Así, cuando el circuito cambia la etapa (aprobar → enviada, marcar firmado), el guardado de la etapa vieja deja de
 * valer solo, sin tocar las rutas que la cambian. null si el catálogo todavía no lo tiene.
 */
export function estadoFirmaPara(estados: readonly EstadoFirma[] | null | undefined, entidad: EntidadFirma, base: BaseFirma, categoriaId?: string | null, estadoFirmaId?: string | null): EstadoFirma | null {
  const opciones = opcionesDeEstadoFirma(estados, entidad, base, categoriaId);
  if (estadoFirmaId) {
    const guardado = opciones.find((e) => String(e._id) === String(estadoFirmaId));
    if (guardado) return guardado;
  }
  if (entidad === "pedido" && categoriaId) {
    const propio = opciones.find((e) => (e.categoriaIds || []).map(String).includes(String(categoriaId)));
    if (propio) return propio;
  }
  return opciones.find((e) => e.esBase) || opciones[0] || null;
}

/** Lo que mandó la pantalla al crear o editar, ya limpio; o el error en palabras. */
export function validarEstadoFirma(
  body: { entidad?: unknown; base?: unknown; nombre?: unknown; color?: unknown; categoriaIds?: unknown },
  o: { esBase?: boolean; baseActual?: BaseFirma },
): { ok: true; estado: Omit<EstadoFirma, "_id" | "esBase" | "paso"> } | { ok: false; error: string } {
  const entidad = body.entidad as EntidadFirma;
  const base = (o.esBase && o.baseActual ? o.baseActual : body.base) as BaseFirma;
  if (!ENTIDADES_FIRMA.includes(entidad)) return { ok: false, error: "Entidad desconocida: tiene que ser vacación, pedido o compensatorio." };
  if (!BASES_FIRMA.includes(base)) return { ok: false, error: "Etapa desconocida: tiene que ser pendiente, enviada o firmada." };
  const nombre = typeof body.nombre === "string" ? body.nombre.trim().replace(/\s+/g, " ") : "";
  if (!nombre) return { ok: false, error: "Poné un nombre al estado." };
  if (nombre.length > 40) return { ok: false, error: "El nombre puede tener hasta 40 letras." };
  if (!esColor(body.color)) return { ok: false, error: "El color no es válido." };
  const categoriaIds = o.esBase || entidad !== "pedido" ? [] : [...new Set(Array.isArray(body.categoriaIds) ? (body.categoriaIds as unknown[]).map(String).filter(Boolean) : [])];
  return { ok: true, estado: { entidad, base, nombre, color: body.color.toLowerCase(), categoriaIds } };
}

/** El paso por defecto de cada etapa (los tres que vienen cargados): 1, 2, 3. */
export const PASO_POR_DEFECTO: Record<BaseFirma, number> = { solicitud: 1, envio_documentacion: 2, pending: 3, sent: 4, signed: 5 };

/**
 * VALIDAR LAS DEPENDENCIAS (el «Guardar flujo» de la pestaña Dependencias). `pasos`: los ids de cada paso, en orden;
 * lo que no aparece queda «Sin asignar». Reglas, porque cada estado sigue atado a una etapa del circuito:
 *   · un paso agrupa estados de UNA sola etapa (las alternativas son de la misma etapa);
 *   · los pasos respetan el orden de las etapas (solicitud → envío de documentación → pendiente → enviada → firmada);
 *   · las tres etapas que vienen cargadas no salen del flujo.
 * Devuelve el paso de cada estado (1, 2, …; null = fuera del flujo) o el error en palabras.
 */
export function validarDependencias(estados: readonly EstadoFirma[], pasos: unknown): { ok: true; pasoDe: Map<string, number | null> } | { ok: false; error: string } {
  if (!Array.isArray(pasos)) return { ok: false, error: "El flujo tiene que ser una lista de pasos." };
  const porId = new Map(estados.map((e) => [String(e._id), e]));
  const pasoDe = new Map<string, number | null>(estados.map((e) => [String(e._id), null]));
  const limpios = (pasos as unknown[]).map((p) => (Array.isArray(p) ? (p as unknown[]).map(String) : [])).filter((p) => p.length > 0);
  let ultima = -1;
  for (const [i, ids] of limpios.entries()) {
    const delPaso = ids.map((id) => porId.get(id));
    if (delPaso.some((e) => !e)) return { ok: false, error: `El paso ${i + 1} tiene un estado que no existe.` };
    const bases = new Set(delPaso.map((e) => e!.base));
    if (bases.size > 1) return { ok: false, error: `El paso ${i + 1} mezcla etapas distintas: los estados de un mismo paso son alternativas de la misma etapa.` };
    const etapa = BASES_FIRMA.indexOf(delPaso[0]!.base);
    if (etapa < ultima) return { ok: false, error: `El paso ${i + 1} va antes en el circuito que el anterior: el orden es solicitud → envío de documentación → pendiente → enviada → firmada.` };
    ultima = etapa;
    for (const id of ids) {
      if (pasoDe.get(id) !== null) return { ok: false, error: `«${porId.get(id)!.nombre}» está en dos pasos.` };
      pasoDe.set(id, i + 1);
    }
  }
  const afuera = estados.find((e) => e.esBase && pasoDe.get(String(e._id)) === null);
  if (afuera) return { ok: false, error: `«${afuera.nombre}» es una etapa del circuito: no puede quedar fuera del flujo.` };
  return { ok: true, pasoDe };
}
