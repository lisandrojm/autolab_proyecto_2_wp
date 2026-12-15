import { tipoDelCatalogo, type PlantillaConTipo, type TipoDelCatalogo } from "./vacaciones/tipoDeContrato.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * UN CONTRATO DEL ARRAY COMO DOCUMENTO DE `contratos` (D3, §3.2 de la propuesta)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * La misma transformación para el migrador (`herramientas-bd/extraer-contratos.mts`) y para la
 * sincronización de la app durante la transición (`services/contratosAlDia.ts`): los dos tienen que
 * producir exactamente el mismo documento.
 *
 *  - `_id` es la `contratoKey`; `tenantId` (del proyecto) y `userProjectId` (el vínculo); `posicion`, el
 *    lugar en el array, para las referencias viejas por posición.
 *  - El resto del contrato se copia tal cual, salvo las fechas de alta y baja, que quedan «AAAA-MM-DD»
 *    con la regla de la app (`diaDeContrato`), y `tipoContratoId`: el tipo que resuelve la app, o `null`.
 *  - Un anulado se arma con el contrato entero de `contratos_anulados`, `estadoContrato: "ANULADO"` y
 *    `anulacion`; si su vínculo se borró, `vinculoEliminado: true`.
 *  - Todos los contratos de un vínculo inactivo (D3, paso 4) llevan `vinculoInactivo: true`: el modelo
 *    `Contrato` los deja fuera de las lecturas que enumeran, como el de vínculos (`vinculosInactivos.ts`).
 *
 * Puro: recibe el catálogo, las plantillas y la forma de crear un ObjectId (cada uno usa el de su driver).
 */

type ObjectIdLike = unknown;
export type Documento = Record<string, unknown>;

/** El día que usa la app (`fechaISO`): los diez primeros caracteres de «AAAA-MM-DD…», o «DD/MM/AAAA». */
export function diaDeContrato(v: unknown): string | null {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const t = String(v ?? "").trim();
  if (!t || ["null", "undefined", "-", "—"].includes(t.toLowerCase())) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  const p = t.split(/[-/]/);
  return p.length === 3 && p[2].length === 4 ? `${p[2]}-${p[1].padStart(2, "0")}-${p[0].padStart(2, "0")}` : null;
}

export interface Anulado {
  contratoKey: ObjectIdLike;
  userProjectId: ObjectIdLike;
  projectId?: ObjectIdLike;
  tenantId?: ObjectIdLike;
  posicion?: number | null;
  contrato?: Documento;
  anuladoEl?: unknown;
  anuladoPor?: unknown;
  anuladoPorNombre?: string;
  motivo?: string;
  origen?: string | null;
  vinculoEliminado?: boolean;
}

export interface Contexto {
  catalogo: TipoDelCatalogo[];
  plantillas: PlantillaConTipo[];
  aObjectId: (id: string) => ObjectIdLike;
}

/** Un contrato como documento. `anulado`: el archivo de `contratos_anulados`, si es un anulado. */
export function contratoComoDocumento(c: Documento, base: { clave: ObjectIdLike; tenantId: unknown; userProjectId: ObjectIdLike; posicion: number | null }, ctx: Contexto, anulado?: Partial<Anulado>): Documento {
  const { contratoKey: _clave, ...resto } = c;
  const tipo = tipoDelCatalogo(resto as any, ctx.catalogo, ctx.plantillas);
  const doc: Documento = {
    _id: base.clave,
    tenantId: base.tenantId ?? null,
    userProjectId: base.userProjectId,
    posicion: base.posicion,
    ...resto,
    fecha_alta_contrato: diaDeContrato(resto.fecha_alta_contrato),
    fecha_baja_contrato: diaDeContrato(resto.fecha_baja_contrato),
    tipoContratoId: tipo ? ctx.aObjectId(tipo) : null,
  };
  if (anulado) {
    doc.estadoContrato = "ANULADO";
    doc.anulacion = { el: anulado.anuladoEl ?? null, por: anulado.anuladoPor ?? null, porNombre: anulado.anuladoPorNombre ?? "", motivo: anulado.motivo ?? "", origen: anulado.origen ?? null };
    if (anulado.vinculoEliminado) doc.vinculoEliminado = true;
  }
  return doc;
}

/**
 * Los documentos de los contratos de un vínculo: los de su array (los anulados, con su archivo) y los
 * anulados archivados de ese vínculo que no tienen lápida (porque el vínculo se borró). `vinculo` es
 * `null` si el vínculo ya no existe. Las claves que no son ObjectId o están repetidas no se extraen.
 */
export function contratosDelVinculo(
  userProjectId: ObjectIdLike,
  vinculo: { projectId?: unknown; contracts?: Documento[]; inactivoDesde?: unknown } | null,
  archivados: Anulado[],
  tenantDelProyecto: (projectId: unknown) => unknown,
  ctx: Contexto,
  esObjectId: (v: unknown) => boolean,
): Map<string, Documento> {
  const docs = new Map<string, Documento>();
  const archivo = new Map(archivados.map((a) => [String(a.contratoKey), a]));
  (vinculo?.contracts ?? []).forEach((c, posicion) => {
    const clave = c?.contratoKey;
    if (!esObjectId(clave) || docs.has(String(clave))) return;
    const base = { clave, tenantId: tenantDelProyecto(vinculo?.projectId), userProjectId, posicion };
    if (c.estadoContrato === "ANULADO") {
      const a = archivo.get(String(clave));
      docs.set(String(clave), a ? contratoComoDocumento(a.contrato ?? {}, base, ctx, a) : contratoComoDocumento(c, base, ctx, { origen: null }));
    } else docs.set(String(clave), contratoComoDocumento(c, base, ctx));
  });
  for (const a of archivados) {
    if (docs.has(String(a.contratoKey))) continue;
    // Sin lápida: su vínculo se borró al anularlo (o la lápida ya no está).
    docs.set(String(a.contratoKey), contratoComoDocumento(a.contrato ?? {}, { clave: a.contratoKey, tenantId: a.tenantId ?? tenantDelProyecto(a.projectId), userProjectId: a.userProjectId, posicion: a.posicion ?? null }, ctx, a));
  }
  if (vinculo?.inactivoDesde) for (const d of docs.values()) d.vinculoInactivo = true;
  return docs;
}
