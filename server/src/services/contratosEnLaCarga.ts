import type { Schema } from "mongoose";
import { contratosPorVinculo, type CamposDeContrato } from "./contratosDeVinculos.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * LOS CONTRATOS DE UN VÍNCULO, AL LEERLO (D3, paso 5)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Los contratos viven en la colección `contratos`; el array `users_&_projects.contracts[]` deja de ser
 * la fuente. Pero hay decenas de lugares que cargan un vínculo y recorren `vinculo.contracts` (por
 * posición, para escribirlo después con el servicio de `escrituraContratos.ts`), y cambiar cada uno por
 * un `conContratos(...)` aparte —y acordarse en el próximo que se escriba— es la clase de cosa que
 * falla en silencio en un camino que nadie probó (una tarea programada, una corrida de ARCA).
 *
 * Por eso el modelo lo hace al leer: toda lectura de `UserProject` (`find`, `findOne`, `findById`) que
 * pida los contratos —sin proyección, con `contracts`, o con `contracts.<campo>`— los recibe de la
 * colección, con la forma que tenían en el array (ver `contratosDeVinculos.ts`):
 *  - en un documento de Mongoose, como si hubieran venido en el crudo (`init`): subdocumentos no
 *    nuevos, sin nada marcado como modificado, y con la clave y los contratos «al cargar» que usan los
 *    ganchos del modelo (la clave de cada posición, la auditoría);
 *  - en un objeto plano (`lean`), en `contracts`.
 * Una lectura que no los pide (`select("userId projectId")`, `select("-contracts")`) no paga nada.
 *
 * NO CUBRE lo que no pasa por `find`: una agregación (`$unwind: "$contracts"`), un filtro sobre
 * `contracts.<campo>` ni una escritura con rutas de `contracts`. Esos usan la colección directamente
 * (`contratosComoArray`, `vinculosConContrato`).
 *
 * Una lectura interna que necesite el array tal como está guardado la marca con `contratosCrudos`.
 */

const crudas = new WeakSet<object>();

/** Que esta consulta de vínculos NO traiga los contratos de la colección (lee el array tal cual está). */
export function contratosCrudos<T extends object>(consulta: T): T {
  crudas.add(consulta);
  return consulta;
}

const esFalso = (v: unknown) => v === 0 || v === false;

/**
 * Qué contratos pide una proyección de `UserProject`: `null` (ninguno), `"todos"` o los campos de primer
 * nivel (`contracts.altaConstancia.por` pide `altaConstancia` entero). Puro.
 *
 * Una proyección con `$slice` o `$elemMatch` sobre `contracts` no se soporta: hay que leer la colección.
 */
export function contratosPedidos(proyeccion: Record<string, unknown> | null | undefined): CamposDeContrato | null {
  const entradas = Object.entries(proyeccion ?? {}).filter(([k]) => k !== "_id");
  if (!entradas.length && proyeccion?._id) return null;
  const subcampos = entradas.filter(([k]) => k.startsWith("contracts."));
  if (subcampos.some(([k, v]) => esFalso(v) || k.includes(".$") || typeof v === "object")) {
    throw new Error("Proyección de contracts no admitida. Consultar la colección contratos directamente.");
  }
  const entero = entradas.find(([k]) => k === "contracts");
  if (entero && entero[1] && typeof entero[1] === "object") throw new Error("Una proyección de `contracts` con `$slice` o `$elemMatch` no se soporta: leer la colección `contratos` (ver `contratosEnLaCarga.ts`).");
  const exclusion = entradas.every(([, v]) => esFalso(v));
  if (entero ? esFalso(entero[1]) : !exclusion && !subcampos.length) return null;
  if (esFalso(proyeccion?._id)) throw new Error("Para cargar contracts se necesita el _id del vínculo.");
  if (entero || exclusion) return "todos";
  return [...new Set(subcampos.map(([k]) => k.slice("contracts.".length).split(".")[0]))];
}

/** Pone los contratos en un documento de Mongoose como si hubieran venido en el crudo de la base. */
function enElDocumento(doc: any, contratos: Record<string, unknown>[], pedido: CamposDeContrato): void {
  doc.init({ contracts: contratos });
  // Si trajo TODOS los contratos, se puede escribir el vínculo (ver `instalarContratosAlDia`); con algunos campos, no.
  doc.$locals.contratosCargados = pedido === "todos" ? "todos" : "parcial";
}

export function instalarContratosEnLaCarga(schema: Schema): void {
  schema.post(["find", "findOne"] as any, { document: false, query: true }, async function (this: any, res: any) {
    if (!res || crudas.has(this)) return;
    const pedido = contratosPedidos(typeof this.projection === "function" ? this.projection() : null);
    if (!pedido) return;
    const lista: any[] = Array.isArray(res) ? res : [res];
    if (!lista.length) return;
    const porVinculo = await contratosPorVinculo(
      lista.map((v) => v._id),
      pedido,
      { session: this.getOptions?.()?.session ?? null },
    );
    for (const v of lista) {
      const contratos = porVinculo.get(String(v._id)) ?? [];
      if (typeof v.init === "function") enElDocumento(v, contratos, pedido);
      else v.contracts = contratos;
    }
  });
}
