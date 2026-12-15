import fs from "fs";
import { createHash } from "crypto";
import path from "path";
import { Types } from "mongoose";
import { PDFDocument } from "pdf-lib";
import { PDFParse } from "pdf-parse";
import { LoteRecibosSueldo, type ILoteRecibosSueldo, type IReciboDelLote } from "../models/LoteRecibosSueldo.js";
import { fichaDePersona, fichasDelTenant } from "./personas.js";
import { datosDeCuentas } from "./cuentas.js";
import UserProject from "../models/UserProject.js";
import { conContratos } from "./contratosDeVinculos.js";
import { Project } from "../models/Project.js";
import { Tenant } from "../models/Tenant.js";
import { DocumentoGenerado } from "../models/DocumentoGenerado.js";
import { ReciboSueldoEnviado } from "../models/ReciboSueldoEnviado.js";
import { agruparPaginas, leerRecibo, normalizarNombre } from "../utils/reciboDeSueldo.js";
import { normalizarCuit } from "../utils/constanciaPdf.js";
import { Company } from "../models/Company.js";
import { fechaISO, hoyArgentina } from "../utils/contratoVigencia.js";
import { claveEnPosicion, indiceDeReferencia } from "../utils/identidadContrato.js";
import { centroDeCostoDelProyecto, nombreArchivoDocumento } from "./nomenclaturaService.js";
import { centroDeCostoDeSabana, elegirContratoDelRecibo, type VinculoDelRecibo } from "../utils/contratoDelRecibo.js";
import { getTenantDropboxConfig, uploadFile } from "./dropboxService.js";
import { resolverCarpetaPorProposito } from "../utils/estadoCarpetas.js";
import { leerAnclas } from "../utils/anclasNombre.js";
import { abrirOcr, ocrDePagina } from "../utils/ocrPaginas.js";
import { bloquesDelTxt, decodificarTxt, leerTxtDeRecibos } from "../utils/reciboTxtMemosoft.js";
import { emparejarSabanas } from "../utils/emparejarSabanas.js";

/**
 * RECIBOS DE SUELDO (Contratación › Recibos de sueldo, 20/10/2026).
 *
 * Se sube la sábana (un PDF con todos los recibos del mes, de a dos páginas por persona) y, si se tiene,
 * el TXT que MEMOSOFT exporta con ella: con el TXT los datos salen de ahí, sin OCR y sin errores de
 * lectura (el bloque N del TXT es la página N del PDF, que sólo se parte). Sin TXT, el lote nace
 * en el acto, «leyendo», y la lectura sigue en segundo plano: se saca el texto de cada página y, si no
 * trae el CUIL (los recibos de MEMOSOFT dibujan los datos como trazos), se la renderiza y se le hace
 * OCR. Con el texto de cada página se parte la sábana en un recibo por persona (`agruparPaginas`),
 * cada recibo se guarda como PDF propio y se asocia a la persona por su CUIL y a su contrato que rige.
 * Después, el mismo circuito que los contratos: el PDF va al Outbox de Dropbox con la nomenclatura
 * «Recibos de sueldo» y vuelve firmado, reconocido por su código.
 *
 * Los archivos viven en `storage/<tenant>/recibos-sueldo/<lote>/` (fuera del repo), servidos como el
 * resto de `/storage`. Multi-tenant: todo filtra por `tenantId`.
 */

export class ErrorRecibos extends Error {
  constructor(
    msg: string,
    public status = 400,
  ) {
    super(msg);
  }
}

const RAIZ_STORAGE = path.join(process.cwd(), "storage");
const nombreDe = (u: any) => `${u?.firstName || ""} ${u?.lastName || ""}`.trim() || u?.email || "";
const dirDelLote = (lote: ILoteRecibosSueldo) => path.join(RAIZ_STORAGE, String(lote.tenantId), "recibos-sueldo", String(lote._id));

/** El texto de cada página, en orden. Lanza si el archivo no es un PDF legible. */
async function textosPorPagina(parser: PDFParse): Promise<string[]> {
  const res = await parser.getText();
  const paginas = [...(res.pages || [])].sort((a, b) => a.num - b.num);
  return paginas.map((p) => p.text || "");
}

/** Un PDF nuevo con sólo esas páginas (base 0) de la sábana. */
async function extraerPaginas(sabana: PDFDocument, indices: number[]): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const copiadas = await doc.copyPages(sabana, indices);
  for (const p of copiadas) doc.addPage(p);
  return Buffer.from(await doc.save());
}

/**
 * La persona y su contrato, para un recibo de una sábana. La regla vive en `utils/contratoDelRecibo.ts`
 * (24/11/2026): primero el contrato en el proyecto del CENTRO DE COSTO con que viene nombrada la sábana
 * («99_PRODUCTORA_…» → el contrato en PRODUCTORA); entre candidatos, el vigente de alta más reciente; sin
 * vigente, el último. `aviso` cuenta cuando no es el caso ideal (sin contrato en ese centro, o sin vigente).
 */
type ContratoDelRecibo = Pick<IReciboDelLote, "userProjectId" | "projectId" | "contractIndex" | "contratoKey" | "nombreProyecto"> & {
  /** Vacío si el contrato está vigente y es del centro de costo de la sábana; si no, por qué va con otro (o por qué no va). */
  aviso: string;
};
/** Lo que la sábana sabe de sí misma para elegir el contrato. `centros` cachea el código de cada proyecto durante un armado. */
type SabanaDelRecibo = { centroDeCosto: string; centros: Map<string, string> };
const sabanaDe = (lote: Pick<ILoteRecibosSueldo, "nombreArchivo">): SabanaDelRecibo => ({ centroDeCosto: centroDeCostoDeSabana(lote.nombreArchivo), centros: new Map() });
const SIN_CONTRATO = "Sin ningún contrato en ningún proyecto: se envía igual, pero el archivo sale sin proyecto ni fechas de contrato.";
const fechaCorta = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);

/*
  SIN CONTRATO VIGENTE SE ENVÍA IGUAL (13/11/2026). El recibo de un mes llega cuando el contrato de esa
  persona ya terminó (jornaleros, contratos de un mes): antes quedaba «Sin persona» y no se podía enviar.
  Ahora va con su ÚLTIMO contrato, que es el que da la nomenclatura del archivo, y la fila lo avisa.
  Quien no tiene NINGÚN contrato también se envía: basta con que el recibo tenga su persona (el nombre
  del archivo sale sin proyecto ni fechas, y la empresa se toma del CUIT del empleador que trae el
  recibo). «Sin persona» queda sólo para eso: sin persona.

  LA SÁBANA MANDA (24/11/2026). Una persona con contratos en varios proyectos salía con el proyecto
  equivocado en el nombre del archivo (la sábana «99_PRODUCTORA_…» salió como «726_RAMON-DESARROLLO_…»
  dos meses seguidos): entre cinco contratos de la misma fecha decidía el formato del string de la fecha
  y el orden de Mongo, y un contrato terminado con alta más nueva le ganaba a uno vigente. Ahora el centro
  de costo del nombre de la sábana elige el proyecto, y el desempate es por fecha ISO y vigencia real.
*/
async function personaYContrato(tenantId: Types.ObjectId, userId: Types.ObjectId, sabana: SabanaDelRecibo): Promise<ContratoDelRecibo> {
  // Los vínculos con sus contratos enteros, de la colección `contratos` (D3), en el orden del array.
  const vinculos: any[] = await conContratos(await UserProject.find({ userId }).select("-contracts").lean(), "todos");
  const cc = sabana.centroDeCosto;
  const conCentro: VinculoDelRecibo[] = [];
  for (const up of vinculos) {
    let centro = "";
    if (cc) {
      const clave = String(up.projectId || up.externalProjectId || up._id);
      if (!sabana.centros.has(clave)) sabana.centros.set(clave, await centroDeCostoDelProyecto({ projectId: up.projectId, externalProjectId: up.externalProjectId }));
      centro = sabana.centros.get(clave) || "";
    }
    conCentro.push({ up, centroDeCosto: centro });
  }
  const e = elegirContratoDelRecibo(conCentro, { hoy: hoyArgentina(), centroDeCosto: cc });
  if (!e) return { userProjectId: null, projectId: null, contractIndex: null, contratoKey: null, nombreProyecto: "", aviso: SIN_CONTRATO };
  const proyecto: any = await Project.findOne({ _id: e.up.projectId, tenantId }).select("name").lean();
  const nombreProyecto = proyecto?.name || e.up.nombre_proyecto || "";
  const baja = e.vigente ? "" : fechaISO(e.contrato?.fecha_baja_contrato);
  const fin = baja ? ` (terminó el ${fechaCorta(baja)})` : "";
  const aviso =
    cc && !e.enElCentro
      ? `No tiene contrato en el centro de costo ${cc} de la sábana: va con su ${e.vigente ? "contrato vigente" : "último contrato"} en ${nombreProyecto || "otro proyecto"}${fin}.`
      : !e.vigente
        ? `Sin contrato vigente${cc ? ` en ${nombreProyecto}` : ""}: va con su último contrato${fin}.`
        : "";
  return { userProjectId: e.up._id as Types.ObjectId, projectId: e.up.projectId as Types.ObjectId, contractIndex: e.idx, contratoKey: claveEnPosicion(e.up.contracts, e.idx), nombreProyecto, aviso };
}

/**
 * Los recibos que quedaron «Sin persona» sólo porque la persona no tenía contrato vigente (lotes subidos
 * antes del 13/11/2026): se les busca el último contrato y pasan a «Listo», lo encuentren o no. Se llama al ver el lote.
 */
export async function completarContratos(lote: ILoteRecibosSueldo): Promise<boolean> {
  const pendientes: any[] = (lote.recibos as any[]).filter((r) => r.estado === "sin_persona" && r.userId);
  if (pendientes.length === 0 || lote.estadoLote === "leyendo") return false;
  let cambio = false;
  const sabana = sabanaDe(lote);
  for (const r of pendientes) {
    const { aviso, ...contrato } = await personaYContrato(lote.tenantId, r.userId, sabana);
    // Posicional y condicionado al estado: no pisa un recibo que entre tanto cambió.
    await LoteRecibosSueldo.updateOne(
      { _id: lote._id, recibos: { $elemMatch: { _id: r._id, estado: "sin_persona" } } },
      { $set: { "recibos.$.userProjectId": contrato.userProjectId, "recibos.$.projectId": contrato.projectId, "recibos.$.contractIndex": contrato.contractIndex, "recibos.$.contratoKey": contrato.contratoKey, "recibos.$.nombreProyecto": contrato.nombreProyecto, "recibos.$.estado": "listo", "recibos.$.error": aviso } },
    );
    cambio = true;
  }
  return cambio;
}

/** Las personas del tenant por CUIL normalizado (el guardado puede traer guiones). */
async function usuariosPorCuil(tenantId: Types.ObjectId, cuils: string[]): Promise<Map<string, any>> {
  if (cuils.length === 0) return new Map();
  const usuarios: any[] = await fichasDelTenant(tenantId, { cuits: cuils });
  const m = new Map<string, any>();
  for (const u of usuarios) {
    const c = normalizarCuit(u.metadata?.cuit);
    if (c && cuils.includes(c) && !m.has(c)) m.set(c, u);
  }
  return m;
}

/**
 * Cuando el OCR no leyó el CUIL pero sí «APELLIDO, Nombres»: la persona cuyo apellido y primer nombre
 * coinciden, si es UNA sola. Se marca aparte (`asociadoPorNombre`) para que se revise antes de enviar:
 * es un respaldo, no la regla. Las tildes no cuentan (el OCR las pierde).
 */
async function usuarioPorNombre(tenantId: Types.ObjectId, nombreLeido: string): Promise<any | null> {
  const m = /^([^,]+),\s*(.+)$/.exec(normalizarNombre(nombreLeido));
  if (!m) return null;
  const apellido = m[1].trim();
  const primerNombre = m[2].trim().split(" ")[0];
  if (!apellido || !primerNombre) return null;
  const candidatos: any[] = await fichasDelTenant(tenantId);
  const mismoNombre = (u: any) => normalizarNombre(u.firstName).split(" ")[0] === primerNombre;
  const iguales = candidatos.filter((u) => normalizarNombre(u.lastName) === apellido && mismoNombre(u));
  if (iguales.length === 1) return iguales[0];
  if (iguales.length > 1) return null;
  // El OCR cambia una letra del apellido («VORIO» por «YORIO»): se admite UNA de diferencia, con el mismo primer nombre.
  if (apellido.length < 5) return null;
  const parecidos = candidatos.filter((u) => mismoNombre(u) && distancia1(normalizarNombre(u.lastName), apellido));
  return parecidos.length === 1 ? parecidos[0] : null;
}

/** ¿Difieren en una sola letra (cambiada, de más o de menos)? */
function distancia1(a: string, b: string): boolean {
  if (a === b) return false;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

/**
 * Crea el lote y guarda la sábana. Con el TXT de MEMOSOFT lee los datos de ahí en el acto y devuelve el
 * lote «listo»; sin TXT dispara la lectura por OCR en segundo plano y lo devuelve «leyendo».
 */
/** Los armados desde TXT, de a uno: separar PDFs es CPU pura y varios a la vez traban al server entero. */
let colaDeArmado: Promise<void> = Promise.resolve();

export async function procesarSabana(
  tenantId: Types.ObjectId,
  subidoPor: string | undefined,
  nombreArchivo: string,
  buffer: Buffer,
  paginasPorRecibo = 2,
  txt?: { nombre: string; buffer: Buffer },
): Promise<ILoteRecibosSueldo> {
  let total = 0;
  try {
    const doc = await PDFDocument.load(buffer, { ignoreEncryption: true });
    total = doc.getPageCount();
  } catch (e: any) {
    throw new ErrorRecibos(`No se pudo leer el PDF: ${e?.message || e}`);
  }
  if (total === 0) throw new ErrorRecibos("El PDF no tiene páginas.");

  // El TXT se valida antes de crear nada: tiene que traer una hoja por cada página del PDF.
  const deTxt = txt ? leerTxtDeRecibos(decodificarTxt(txt.buffer)) : null;
  if (deTxt) {
    if (deTxt.recibos.length === 0) throw new ErrorRecibos("El TXT no tiene recibos de MEMOSOFT (no se encontró ninguna hoja «ORIGINAL … APELLIDO Y NOMBRES»).");
    if (deTxt.bloques.length !== total)
      throw new ErrorRecibos(`El TXT trae ${deTxt.bloques.length} hojas (${deTxt.recibos.length} recibos) y el PDF ${total} páginas: no parecen de la misma liquidación. Subí el TXT y el PDF que exportó MEMOSOFT juntos.`);
  }

  const lote = new LoteRecibosSueldo({
    tenantId,
    nombreArchivo,
    subidoPor: subidoPor && Types.ObjectId.isValid(subidoPor) ? new Types.ObjectId(subidoPor) : null,
    paginas: total,
    paginasPorRecibo,
    estadoLote: "leyendo",
    progreso: { leidas: 0, total },
    fuente: deTxt ? "txt" : "ocr",
    nombreTxt: txt?.nombre || "",
  });
  const dir = dirDelLote(lote);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "sabana.pdf"), buffer);
  lote.sabanaUrl = `/storage/${tenantId}/recibos-sueldo/${lote._id}/sabana.pdf`;
  if (txt) {
    fs.writeFileSync(path.join(dir, "recibos.txt"), txt.buffer);
    lote.txtUrl = `/storage/${tenantId}/recibos-sueldo/${lote._id}/recibos.txt`;
  }
  await lote.save();

  if (deTxt) {
    /*
      Sin OCR, pero TAMPOCO SE ESPERA (13/11/2026): separar el PDF de cada recibo y buscar a su persona
      lleva su tiempo con sábanas de cientos de recibos, y con varias sábanas en una misma subida el
      pedido pasaba el minuto que espera el navegador: la pantalla decía «No se pudieron subir» mientras
      el server seguía armando los lotes. Ahora la respuesta vuelve apenas quedan guardados los archivos
      y el armado sigue en segundo plano, una sábana por vez; la pantalla sigue el avance por `progreso`.
    */
    lote.$locals.recibosPorArmar = deTxt.recibos.length;
    const leidos = deTxt.recibos.map((r) => ({ paginas: r.hojas, texto: r.texto, datos: r.datos }));
    colaDeArmado = colaDeArmado
      .then(async () => armarRecibos(lote, await PDFDocument.load(buffer, { ignoreEncryption: true }), leidos))
      .catch(async (e: any) => {
        console.error(`[RECIBOS-SUELDO] Falló el armado del lote ${lote._id}:`, e);
        await LoteRecibosSueldo.updateOne({ _id: lote._id }, { $set: { estadoLote: "error", error: e?.message || String(e) } }).catch(() => {});
      });
    return lote;
  }

  // Sin `await`: la respuesta vuelve ya; la pantalla sigue el avance por `progreso`.
  void leerLote(lote, buffer).catch(async (e: any) => {
    console.error(`[RECIBOS-SUELDO] Falló la lectura del lote ${lote._id}:`, e);
    await LoteRecibosSueldo.updateOne({ _id: lote._id }, { $set: { estadoLote: "error", error: e?.message || String(e) } }).catch(() => {});
  });
  return lote;
}

export interface ResultadoMasivo {
  lotes: Array<{ loteId: string; pdf: string; txt: string; recibos: number; por: string }>;
  /** Archivos que no se subieron, con el motivo. */
  omitidos: Array<{ archivo: string; motivo: string }>;
}

/**
 * SUBIDA MASIVA: todas las sábanas PDF y sus TXT de una vez. Cada TXT se empareja con su PDF (por nombre
 * y, si no, por cantidad de páginas: ver `utils/emparejarSabanas.ts`) y cada par es un lote, como si se
 * hubiera subido solo. Lo que no tiene pareja no se sube y se informa: un PDF solo se lee por OCR, que es
 * lento y menos preciso, así que se sube aparte a propósito.
 */
export async function procesarVarios(tenantId: Types.ObjectId, subidoPor: string | undefined, archivos: Array<{ nombre: string; buffer: Buffer }>, paginasPorRecibo = 2): Promise<ResultadoMasivo> {
  const omitidos: ResultadoMasivo["omitidos"] = [];
  const pdfs: Array<{ nombre: string; paginas: number }> = [];
  const txts: Array<{ nombre: string; hojas: number }> = [];
  const porNombre = new Map<string, Buffer>();
  // El mismo archivo bajado dos veces («… (1).pdf»): se sube una sola vez.
  const vistos = new Map<string, string>();
  for (const a of archivos) {
    const huella = createHash("sha1").update(a.buffer).digest("hex");
    if (porNombre.has(a.nombre) || vistos.has(huella)) {
      omitidos.push({ archivo: a.nombre, motivo: `Repetido: es el mismo archivo que «${vistos.get(huella) || a.nombre}».` });
      continue;
    }
    vistos.set(huella, a.nombre);
    porNombre.set(a.nombre, a.buffer);
    if (/\.pdf$/i.test(a.nombre)) {
      try {
        pdfs.push({ nombre: a.nombre, paginas: (await PDFDocument.load(a.buffer, { ignoreEncryption: true })).getPageCount() });
      } catch (e: any) {
        omitidos.push({ archivo: a.nombre, motivo: `No se pudo leer el PDF: ${e?.message || e}` });
      }
    } else if (/\.txt$/i.test(a.nombre)) txts.push({ nombre: a.nombre, hojas: bloquesDelTxt(decodificarTxt(a.buffer)).length });
    else omitidos.push({ archivo: a.nombre, motivo: "No es un PDF ni un TXT." });
  }

  const e = emparejarSabanas(pdfs, txts);
  for (const p of e.pdfsSinTxt) omitidos.push({ archivo: p, motivo: "No vino su TXT. Para leerlo por OCR, subilo solo." });
  for (const t of e.txtsSinPdf) omitidos.push({ archivo: t.nombre, motivo: t.motivo });

  const lotes: ResultadoMasivo["lotes"] = [];
  for (const par of e.pares) {
    try {
      const lote = await procesarSabana(tenantId, subidoPor, par.pdf, porNombre.get(par.pdf)!, paginasPorRecibo, { nombre: par.txt, buffer: porNombre.get(par.txt)! });
      lotes.push({ loteId: String(lote._id), pdf: par.pdf, txt: par.txt, recibos: Number(lote.$locals.recibosPorArmar) || (lote.recibos || []).length, por: par.por });
    } catch (err: any) {
      omitidos.push({ archivo: `${par.pdf} + ${par.txt}`, motivo: err?.message || String(err) });
    }
  }
  return { lotes, omitidos };
}

/**
 * La lectura en sí. Texto de cada página y, si no trae un CUIL de persona, OCR de su imagen. El
 * avance se guarda página a página para que se vea desde la pantalla.
 */
async function leerLote(lote: ILoteRecibosSueldo, buffer: Buffer): Promise<void> {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  let ocr: Awaited<ReturnType<typeof abrirOcr>> | null = null;
  const textos: string[] = [];
  try {
    const capa = await textosPorPagina(parser);
    for (let i = 0; i < capa.length; i++) {
      let texto = capa[i];
      if (!leerRecibo(texto).cuil) {
        if (!ocr) ocr = await abrirOcr();
        const { texto: leido, pasadas } = await ocrDePagina(ocr, parser, i + 1, (t) => !leerRecibo(t).cuil);
        // El OCR va primero (es lo que trae los datos); la capa de texto, después (trae los rótulos).
        texto = `${leido}\n\n[OCR: ${pasadas.join(" + ")}. Texto del PDF:]\n${texto}`;
      }
      textos.push(texto);
      await LoteRecibosSueldo.updateOne({ _id: lote._id }, { $set: { "progreso.leidas": i + 1 } });
    }
  } finally {
    await parser.destroy().catch(() => {});
    if (ocr) await ocr.terminate().catch(() => {});
  }

  const sabana = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const grupos = agruparPaginas(textos, lote.paginasPorRecibo);
  const leidos = grupos.map((paginas) => ({ paginas, texto: paginas.map((i) => textos[i]).join("\n\n----- página siguiente -----\n\n") })).map((g) => ({ ...g, datos: leerRecibo(g.texto) }));
  await armarRecibos(lote, sabana, leidos);
}

/**
 * Con lo leído de cada recibo (por OCR o del TXT): guarda su PDF con sus páginas, busca a la persona por
 * CUIL (o por nombre, si no hay CUIL) y su contrato que rige, y deja el lote «listo».
 */
async function armarRecibos(lote: ILoteRecibosSueldo, sabana: PDFDocument, leidos: Array<{ paginas: number[]; texto: string; datos: any }>): Promise<void> {
  const fuente = lote.fuente === "txt" ? "El TXT" : "El OCR";

  const porCuil = await usuariosPorCuil(lote.tenantId, [...new Set(leidos.map((g) => g.datos.cuil).filter(Boolean))]);
  const contratoDe = new Map<string, ContratoDelRecibo>();
  const deLaSabana = sabanaDe(lote);
  const contratoDeUsuario = async (u: any) => {
    if (!contratoDe.has(String(u._id))) contratoDe.set(String(u._id), await personaYContrato(lote.tenantId, u._id, deLaSabana));
    return contratoDe.get(String(u._id))!;
  };

  const dir = dirDelLote(lote);
  const periodos = new Map<string, number>();
  const recibos: any[] = [];
  for (const [n, g] of leidos.entries()) {
    const archivo = `${String(n + 1).padStart(3, "0")}.pdf`;
    fs.writeFileSync(path.join(dir, archivo), await extraerPaginas(sabana, g.paginas));
    let u = g.datos.cuil ? porCuil.get(g.datos.cuil) : null;
    let porNombre = false;
    if (!u && !g.datos.cuil && g.datos.nombre) {
      u = await usuarioPorNombre(lote.tenantId, g.datos.nombre);
      porNombre = !!u;
    }
    const contrato = u ? await contratoDeUsuario(u) : null;
    // El avance, cada tanto (con TXT son cientos de recibos en pocos segundos: no hace falta uno por uno).
    if (lote.fuente === "txt" && n % 10 === 9) await LoteRecibosSueldo.updateOne({ _id: lote._id, estadoLote: "leyendo" }, { $set: { "progreso.leidas": Math.min(lote.paginas, (g.paginas[g.paginas.length - 1] ?? 0) + 1) } }).catch(() => {});
    if (g.datos.periodo) periodos.set(g.datos.periodo, (periodos.get(g.datos.periodo) || 0) + 1);
    recibos.push({
      paginas: g.paginas.map((i) => i + 1),
      datos: g.datos,
      textoCrudo: g.texto,
      archivoUrl: `/storage/${lote.tenantId}/recibos-sueldo/${lote._id}/${archivo}`,
      userId: u?._id || null,
      nombreUsuario: u ? nombreDe(u) : "",
      userProjectId: contrato?.userProjectId || null,
      projectId: contrato?.projectId || null,
      contractIndex: contrato?.contractIndex ?? null,
      contratoKey: contrato?.contratoKey ?? null,
      nombreProyecto: contrato?.nombreProyecto || "",
      asociadoPorNombre: porNombre,
      estado: u ? "listo" : "sin_persona",
      error: porNombre ? `${fuente} no trajo el CUIL: se asoció por apellido y nombre. Revisá que sea la persona antes de enviar.${contrato?.aviso ? ` ${contrato.aviso}` : ""}` : u && contrato?.aviso ? contrato.aviso : !g.datos.cuil ? "No se encontró un CUIL en el texto del recibo." : !u ? "No hay ninguna persona con ese CUIL en la plataforma." : "",
    });
  }
  const periodo = [...periodos.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
  const set = { recibos, periodo, estadoLote: "listo", "progreso.leidas": lote.paginas };
  await LoteRecibosSueldo.updateOne({ _id: lote._id }, { $set: set });
  // También en memoria: quien llamó (la subida masiva) cuenta los recibos del lote que tiene en la mano.
  lote.set({ recibos, periodo, estadoLote: "listo" });
}

/**
 * VOLVER A LEER UN RECIBO: su PDF (las páginas ya separadas) pasa otra vez por OCR, a más resolución
 * que la lectura del lote (4× la página entera, y el encabezado a 4× si falta el CUIL), se releen los
 * datos y se vuelve a buscar a la persona por CUIL o por nombre. La persona elegida a mano se respeta.
 */
export async function releerRecibo(lote: ILoteRecibosSueldo, reciboId: string): Promise<void> {
  const r: any = lote.recibos.id(reciboId);
  if (!r) throw new ErrorRecibos("Recibo no encontrado.", 404);
  if (r.estado === "enviando" || r.estado === "enviado" || r.estado === "firmado") throw new ErrorRecibos("Ese recibo ya se envió a firmar: no se vuelve a leer.", 409);
  if (lote.fuente === "txt") throw new ErrorRecibos("Los datos de este lote salen del TXT de MEMOSOFT: no hace falta volver a leerlos.", 409);
  const archivo = path.join(RAIZ_STORAGE, String(r.archivoUrl || "").replace(/^\/storage\//, ""));
  if (!r.archivoUrl || !fs.existsSync(archivo)) throw new ErrorRecibos("El PDF de ese recibo ya no está en el servidor.", 404);

  const parser = new PDFParse({ data: new Uint8Array(fs.readFileSync(archivo)) });
  const ocr = await abrirOcr();
  const textos: string[] = [];
  try {
    const capa = await textosPorPagina(parser);
    for (let i = 0; i < capa.length; i++) {
      const { texto, pasadas } = await ocrDePagina(ocr, parser, i + 1, (t) => !leerRecibo(t).cuil, true);
      textos.push(`${texto}\n\n[Relectura — OCR: ${pasadas.join(" + ")}. Texto del PDF:]\n${capa[i]}`);
    }
  } finally {
    await parser.destroy().catch(() => {});
    await ocr.terminate().catch(() => {});
  }

  const texto = textos.join("\n\n----- página siguiente -----\n\n");
  const datos = leerRecibo(texto);
  r.textoCrudo = texto;
  r.datos = datos;
  if (!r.asignadoAMano) {
    let u: any = datos.cuil ? (await usuariosPorCuil(lote.tenantId, [datos.cuil])).get(datos.cuil) : null;
    let porNombre = false;
    if (!u && !datos.cuil && datos.nombre) {
      u = await usuarioPorNombre(lote.tenantId, datos.nombre);
      porNombre = !!u;
    }
    const contrato = u ? await personaYContrato(lote.tenantId, u._id, sabanaDe(lote)) : null;
    r.userId = u?._id || null;
    r.nombreUsuario = u ? nombreDe(u) : "";
    r.userProjectId = contrato?.userProjectId || null;
    r.projectId = contrato?.projectId || null;
    r.contractIndex = contrato?.contractIndex ?? null;
    r.contratoKey = contrato?.contratoKey ?? null;
    r.nombreProyecto = contrato?.nombreProyecto || "";
    r.asociadoPorNombre = porNombre;
    r.estado = u ? "listo" : "sin_persona";
    r.error = porNombre ? `El OCR no leyó el CUIL: se asoció por apellido y nombre. Revisá que sea la persona antes de enviar.${contrato?.aviso ? ` ${contrato.aviso}` : ""}` : u && contrato?.aviso ? contrato.aviso : !datos.cuil ? "No se encontró un CUIL en el texto del recibo." : !u ? "No hay ninguna persona con ese CUIL en la plataforma." : "";
  }
  lote.markModified("recibos");
  await lote.save();
}

/** Asigna a mano la persona de un recibo (y su contrato que rige). */
export async function asignarPersona(lote: ILoteRecibosSueldo, reciboId: string, userId: string): Promise<void> {
  const r: any = lote.recibos.id(reciboId);
  if (!r) throw new ErrorRecibos("Recibo no encontrado.", 404);
  if (r.estado === "enviando" || r.estado === "enviado" || r.estado === "firmado") throw new ErrorRecibos("Ese recibo ya se envió a firmar: no se cambia la persona.", 409);
  if (!Types.ObjectId.isValid(userId)) throw new ErrorRecibos("Persona inválida.");
  const u: any = await fichaDePersona(userId, { tenantId: lote.tenantId });
  if (!u) throw new ErrorRecibos("Persona no encontrada.", 404);
  const contrato = await personaYContrato(lote.tenantId, u._id, sabanaDe(lote));
  r.userId = u._id;
  r.nombreUsuario = nombreDe(u);
  r.userProjectId = contrato.userProjectId;
  r.projectId = contrato.projectId;
  r.contractIndex = contrato.contractIndex;
  r.contratoKey = contrato.contratoKey;
  r.nombreProyecto = contrato.nombreProyecto;
  r.asignadoAMano = true;
  r.estado = "listo";
  r.error = contrato.aviso;
  lote.markModified("recibos");
  await lote.save();
}

/*
  EL ENVÍO CORRE EN SEGUNDO PLANO (21/10/2026). Antes la llamada mandaba todos los recibos uno detrás del
  otro y respondía al final: con 60 recibos pasaba el minuto de espera del navegador y la pantalla decía
  «tardó demasiado» mientras el server seguía mandando. Ahora la llamada valida, marca los elegidos
  «enviando» y responde en el acto; el envío sigue solo y guarda cada recibo apenas sale, con el avance
  en `lote.envio`. Un recibo «enviando» no se puede volver a elegir: nada sale dos veces.
*/

/** Si el envío no avanza hace este tiempo, se dio por cortado (el server se reinició en el medio). */
const ENVIO_TRABADO_MS = 10 * 60 * 1000;

/**
 * Arranca el envío al Outbox de Dropbox de los recibos listos (los tildados, o todos), con la
 * nomenclatura «Recibos de sueldo» (tipo "ReciboSueldo") del contrato que rige. Devuelve cuántos van.
 */
export async function enviarAFirmar(lote: ILoteRecibosSueldo, reciboIds?: string[], enviadoPor?: string): Promise<{ enEnvio: number }> {
  if ((lote as any).envio?.estado === "enviando") throw new ErrorRecibos("Este lote ya se está enviando: esperá a que termine.", 409);
  const tenant = await Tenant.findById(lote.tenantId).lean();
  const cfg = getTenantDropboxConfig(tenant);
  if (!cfg) throw new ErrorRecibos("Dropbox no está conectado para esta organización.");
  const outbox = await resolverCarpetaPorProposito("outbox");
  if (!outbox) throw new ErrorRecibos('No hay ninguna carpeta de Dropbox configurada como "Outbox" en Documentos → Configurar transición automática.');
  const carpeta = outbox.replace(/\/$/, "");

  const elegidos: any[] = (lote.recibos as any[]).filter((r) => (!reciboIds || reciboIds.includes(String(r._id))) && r.estado === "listo" && !reciboSinImportes(lote, r));
  if (elegidos.length === 0) throw new ErrorRecibos("No hay recibos listos para enviar entre los elegidos (los que vienen con el bruto o el neto en cero no se envían).");
  // Quien envía actúa con su cuenta (D8).
  const quien: any = enviadoPor && Types.ObjectId.isValid(enviadoPor) ? (await datosDeCuentas([enviadoPor])).get(String(enviadoPor)) ?? null : null;

  // Marcar todo de una, condicionado a que siga «listo»: si otra pestaña los tomó, no salen dos veces.
  const ids = elegidos.map((r) => r._id);
  const ahora = new Date();
  const marcado = await LoteRecibosSueldo.updateOne(
    { _id: lote._id, "envio.estado": { $ne: "enviando" } },
    {
      $set: { "recibos.$[r].estado": "enviando", "recibos.$[r].error": "", envio: { estado: "enviando", total: ids.length, hechos: 0, fallidos: 0, iniciadoEl: ahora, ultimoAvance: ahora, terminadoEl: null, porNombre: quien ? nombreDe(quien) : "" } },
    },
    { arrayFilters: [{ "r._id": { $in: ids }, "r.estado": "listo" }] },
  );
  if (!marcado.modifiedCount) throw new ErrorRecibos("Este lote ya se está enviando: esperá a que termine.", 409);

  void enviarEnSegundoPlano(lote, elegidos, cfg, carpeta, quien).catch(async (e: any) => {
    console.error(`[RECIBOS-SUELDO] Falló el envío del lote ${lote._id}:`, e);
    await LoteRecibosSueldo.updateOne({ _id: lote._id }, { $set: { "envio.estado": "error", "envio.error": e?.message || String(e), "envio.terminadoEl": new Date() } }).catch(() => {});
  });
  return { enEnvio: ids.length };
}

/** La empresa empleadora por el CUIT que trae el recibo, para nombrar el archivo de quien no tiene contrato. */
async function empresaDelRecibo(cuit: unknown): Promise<any | null> {
  const d = String(cuit || "").replace(/\D/g, "");
  if (d.length !== 11) return null;
  try {
    return await Company.findOne({ cuit: { $in: [d, `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}`] } }).lean();
  } catch {
    return null;
  }
}

async function enviarEnSegundoPlano(lote: ILoteRecibosSueldo, elegidos: any[], cfg: any, carpeta: string, quien: any): Promise<void> {
  for (const r of elegidos) {
    const set: Record<string, any> = {};
    let ok = false;
    try {
      // Quien no tiene un correo real va sin correo en el nombre del archivo (decisión del 10/12/2026).
      const [user, up] = await Promise.all([fichaDePersona(r.userId, { tenantId: lote.tenantId }), r.userProjectId ? UserProject.findById(r.userProjectId).lean() : null]);
      // Sin contrato también sale (ver `personaYContrato`): el nombre queda sin proyecto ni fechas.
      // Etapa 2c: por la clave si el recibo la tiene (la posición, para lo viejo sin backfill).
      const contract: any = (up as any)?.contracts?.[indiceDeReferencia((up as any)?.contracts, { contratoKey: r.contratoKey, indice: r.contractIndex })] || null;
      if (contract?.estadoContrato === "ANULADO") throw new Error("El contrato de este recibo se anuló: elegí de nuevo la persona del recibo.");
      if (!user) throw new Error("La persona ya no está.");
      if (r.userProjectId && !contract) throw new Error("El contrato de la persona ya no está: elegí de nuevo la persona del recibo.");
      const empresa = contract ? undefined : await empresaDelRecibo(r.datos?.empleadorCuit);
      const nombre = `${await nombreArchivoDocumento({ tenantId: lote.tenantId, tipo: "ReciboSueldo", user, up, contract, periodo: r.datos?.periodo || lote.periodo || undefined, ...(empresa ? { empresa } : {}) })}.pdf`;
      const buffer = fs.readFileSync(path.join(RAIZ_STORAGE, r.archivoUrl.replace(/^\/storage\//, "")));
      await uploadFile(String(lote.tenantId), cfg, `${carpeta}/${nombre}`, buffer);
      const codigo = leerAnclas(nombre).codigo;
      // El registro del código sabe que es un recibo: al volver firmado no mueve el contrato.
      if (codigo) await DocumentoGenerado.updateOne({ tenantId: lote.tenantId, codigo }, { $set: { clase: "recibo_sueldo", loteRecibosId: lote._id, reciboId: r._id } });
      r.estado = "enviado";
      r.enviadoEl = new Date();
      r.nombreEnviado = nombre;
      r.codigo = codigo;
      r.error = "";
      Object.assign(set, { "recibos.$.estado": "enviado", "recibos.$.enviadoEl": r.enviadoEl, "recibos.$.nombreEnviado": nombre, "recibos.$.codigo": codigo, "recibos.$.error": "" });
      ok = true;
    } catch (e: any) {
      const motivo = e?.response?.data ? JSON.stringify(e.response.data) : e?.message || String(e);
      // Vuelve a «listo» con el motivo: se puede reintentar.
      Object.assign(set, { "recibos.$.estado": "listo", "recibos.$.error": motivo });
    }
    // Cada recibo se guarda apenas sale: si algo se corta, lo enviado ya quedó marcado.
    await LoteRecibosSueldo.updateOne({ _id: lote._id, "recibos._id": r._id }, { $set: { ...set, "envio.ultimoAvance": new Date() }, $inc: ok ? { "envio.hechos": 1 } : { "envio.fallidos": 1 } });
    // El registro permanente de lo enviado. Si falla, el historial lo completa desde el lote (`completarHistorial`).
    if (ok) await registrarEnviado(lote, r, quien).catch((e) => console.error(`[RECIBOS-SUELDO] No se registró el envío del recibo ${r._id}:`, e));
  }
  await LoteRecibosSueldo.updateOne({ _id: lote._id }, { $set: { "envio.estado": "listo", "envio.terminadoEl": new Date() } });
}

/**
 * Un envío que dejó de avanzar (el server se reinició a mitad de camino): sus recibos «enviando» vuelven
 * a «listo» con un aviso, para no dejarlos trabados. Puede que alguno haya llegado a Dropbox sin quedar
 * marcado: el aviso pide revisar el Outbox antes de reenviar. Se llama al ver el lote.
 */
export async function destrabarEnvio(lote: ILoteRecibosSueldo): Promise<boolean> {
  const envio: any = (lote as any).envio;
  if (envio?.estado !== "enviando" || Date.now() - new Date(envio.ultimoAvance || envio.iniciadoEl || 0).getTime() < ENVIO_TRABADO_MS) return false;
  await LoteRecibosSueldo.updateOne(
    { _id: lote._id },
    { $set: { "recibos.$[r].estado": "listo", "recibos.$[r].error": "El envío se cortó a mitad de camino. Revisá en el Outbox de Dropbox que este recibo no haya salido antes de reenviarlo.", "envio.estado": "error", "envio.error": "El envío se cortó (el servidor se reinició).", "envio.terminadoEl": new Date() } },
    { arrayFilters: [{ "r.estado": "enviando" }] },
  );
  return true;
}

/**
 * RECIBO SIN IMPORTES (13/11/2026): el TXT de MEMOSOFT lo trae con el bruto o el neto a cobrar en cero. No se manda a firmar. Sólo vale con TXT: el OCR nunca trae importes.
 */
const numeroDe = (s: unknown) => (s ? Number(String(s).replace(/\./g, "").replace(",", ".")) || 0 : 0);
export const reciboSinImportes = (lote: { fuente?: string }, r: any): boolean => lote.fuente === "txt" && (numeroDe(r?.datos?.sueldoBruto) === 0 || numeroDe(r?.datos?.neto) === 0);

/**
 * Borra recibos sueltos del lote (su PDF separado y lo leído): los que no van. Sólo los que todavía no
 * salieron a firmar; la sábana original y los demás recibos no se tocan.
 */
export async function eliminarRecibos(lote: ILoteRecibosSueldo, reciboIds: string[]): Promise<number> {
  if ((lote as any).envio?.estado === "enviando") throw new ErrorRecibos("Este lote se está enviando: esperá a que termine.", 409);
  const elegidos: any[] = (lote.recibos as any[]).filter((r) => reciboIds.includes(String(r._id)));
  if (elegidos.length === 0) throw new ErrorRecibos("No se encontró ninguno de los recibos elegidos.");
  const yaSalieron = elegidos.filter((r) => !["sin_persona", "listo", "error"].includes(r.estado));
  if (yaSalieron.length > 0) throw new ErrorRecibos(`${yaSalieron.length === 1 ? "Un recibo ya salió" : `${yaSalieron.length} recibos ya salieron`} a firmar: no se borra${yaSalieron.length === 1 ? "" : "n"}.`, 409);
  const ids = elegidos.map((r) => r._id);
  // Condicionado al estado: si entre tanto otro lo mandó a firmar, ese no se borra.
  await LoteRecibosSueldo.updateOne({ _id: lote._id }, { $pull: { recibos: { _id: { $in: ids }, estado: { $in: ["sin_persona", "listo", "error"] } } } });
  const quedaron = new Set(((await LoteRecibosSueldo.findById(lote._id).select("recibos._id").lean()) as any)?.recibos?.map((r: any) => String(r._id)) || []);
  const dir = dirDelLote(lote);
  let borrados = 0;
  for (const r of elegidos) {
    if (quedaron.has(String(r._id))) continue;
    borrados++;
    const archivo = path.basename(String(r.archivoUrl || ""));
    if (/^\d+\.pdf$/.test(archivo)) fs.rmSync(path.join(dir, archivo), { force: true });
  }
  return borrados;
}

/** Borra el lote y sus PDFs. Sólo si ningún recibo salió a firmar. */
export async function eliminarLote(lote: ILoteRecibosSueldo): Promise<void> {
  if ((lote.recibos as any[]).some((r) => r.estado === "enviando" || r.estado === "enviado" || r.estado === "firmado")) throw new ErrorRecibos("Este lote tiene recibos ya enviados a firmar: no se borra.", 409);
  fs.rmSync(dirDelLote(lote), { recursive: true, force: true });
  await lote.deleteOne();
}

/** Marca como firmado el recibo cuyo código volvió a la carpeta de firmados. Lo llama el escaneo de Dropbox. */
export async function marcarReciboFirmado(tenantId: unknown, codigo: string): Promise<boolean> {
  const ahora = new Date();
  const r = await LoteRecibosSueldo.updateOne({ tenantId, "recibos.codigo": codigo, "recibos.estado": "enviado" }, { $set: { "recibos.$.estado": "firmado", "recibos.$.firmadoEl": ahora } });
  const h = await ReciboSueldoEnviado.updateOne({ tenantId, codigo, estado: "enviado" }, { $set: { estado: "firmado", firmadoEl: ahora } });
  return r.modifiedCount > 0 || h.modifiedCount > 0;
}

/** La foto de un recibo enviado, para el registro permanente (`ReciboSueldoEnviado`). */
function filaDelHistorial(lote: ILoteRecibosSueldo, r: any, quien?: any) {
  const datos = JSON.parse(JSON.stringify(r.datos || {}));
  return {
    tenantId: lote.tenantId,
    loteId: lote._id,
    reciboId: r._id,
    nombreSabana: lote.nombreArchivo || "",
    nombreTxt: lote.nombreTxt || "",
    fuente: lote.fuente || "ocr",
    paginas: [...(r.paginas || [])],
    periodo: datos.periodo || lote.periodo || "",
    userId: r.userId || null,
    nombreUsuario: r.nombreUsuario || "",
    userProjectId: r.userProjectId || null,
    projectId: r.projectId || null,
    contractIndex: r.contractIndex ?? null,
    contratoKey: r.contratoKey ?? null,
    nombreProyecto: r.nombreProyecto || "",
    asignadoAMano: !!r.asignadoAMano,
    datos,
    archivoUrl: r.archivoUrl || "",
    nombreEnviado: r.nombreEnviado || "",
    codigo: r.codigo || "",
    enviadoEl: r.enviadoEl || new Date(),
    ...(quien ? { enviadoPor: quien._id, nombreEnviadoPor: nombreDe(quien) } : {}),
    estado: r.estado === "firmado" ? "firmado" : "enviado",
    firmadoEl: r.firmadoEl || null,
  };
}

/** Guarda (o actualiza, si se reenvió) la fila del recibo en el registro de enviados. */
async function registrarEnviado(lote: ILoteRecibosSueldo, r: any, quien?: any): Promise<void> {
  await ReciboSueldoEnviado.updateOne({ loteId: lote._id, reciboId: r._id }, { $set: filaDelHistorial(lote, r, quien) }, { upsert: true });
}

/**
 * Completa el registro con los recibos enviados que todavía no están: los que salieron antes de que
 * existiera el registro, o aquéllos cuyo registro falló al enviar. Sólo agrega lo que falta y pone al día
 * el «firmado»; no pisa lo que ya está.
 */
export async function completarHistorial(tenantId: Types.ObjectId): Promise<number> {
  const lotes = await LoteRecibosSueldo.find({ tenantId, "recibos.estado": { $in: ["enviado", "firmado"] } }).select("-recibos.textoCrudo");
  let agregados = 0;
  for (const lote of lotes) {
    for (const r of lote.recibos as any[]) {
      if (r.estado !== "enviado" && r.estado !== "firmado") continue;
      const fila = filaDelHistorial(lote, r);
      const res = await ReciboSueldoEnviado.updateOne({ loteId: lote._id, reciboId: r._id }, { $setOnInsert: fila }, { upsert: true });
      if (res.upsertedCount) agregados++;
      else if (r.estado === "firmado") await ReciboSueldoEnviado.updateOne({ loteId: lote._id, reciboId: r._id, estado: "enviado" }, { $set: { estado: "firmado", firmadoEl: r.firmadoEl || new Date() } });
    }
  }
  return agregados;
}

/** El registro de enviados, más nuevos primero, con filtros por período, estado y texto. */
export async function listarEnviados(tenantId: Types.ObjectId, f: { periodo?: string; estado?: string; q?: string; pagina?: number; porPagina?: number }) {
  const filtro: any = { tenantId };
  if (f.periodo && /^\d{4}-\d{2}$/.test(f.periodo)) filtro.periodo = f.periodo;
  if (f.estado === "enviado" || f.estado === "firmado") filtro.estado = f.estado;
  const q = String(f.q || "").trim();
  if (q) {
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const digitos = q.replace(/\D/g, "");
    filtro.$or = [{ nombreUsuario: re }, { "datos.nombre": re }, { "datos.legajo": re }, { nombreProyecto: re }, { codigo: re }, { "datos.tarea": re }, { "datos.categoria": re }, ...(digitos.length >= 3 ? [{ "datos.cuil": new RegExp(digitos) }] : [])];
  }
  const porPagina = Math.min(500, Math.max(1, f.porPagina || 100));
  const pagina = Math.max(1, f.pagina || 1);
  const [items, total, periodos] = await Promise.all([
    ReciboSueldoEnviado.find(filtro).select("-datos.conceptos").sort({ enviadoEl: -1, _id: -1 }).skip((pagina - 1) * porPagina).limit(porPagina).lean(),
    ReciboSueldoEnviado.countDocuments(filtro),
    ReciboSueldoEnviado.distinct("periodo", { tenantId }),
  ]);
  return { items, total, pagina, porPagina, periodos: (periodos as string[]).filter(Boolean).sort().reverse() };
}

/** Todo lo que se leyó del PDF, para descargar como JSON y revisar qué entendió el lector. */
export function exportacionDelLote(lote: ILoteRecibosSueldo) {
  return {
    lote: { id: String(lote._id), archivo: lote.nombreArchivo, fuente: lote.fuente, txt: lote.nombreTxt || undefined, paginas: lote.paginas, paginasPorRecibo: lote.paginasPorRecibo, periodo: lote.periodo, estado: lote.estadoLote, subido: lote.createdAt },
    recibos: (lote.recibos as any[]).map((r) => ({
      paginas: r.paginas,
      datos: r.datos,
      persona: r.userId ? { id: String(r.userId), nombre: r.nombreUsuario, proyecto: r.nombreProyecto, asignadoAMano: !!r.asignadoAMano } : null,
      estado: r.estado,
      error: r.error || undefined,
      enviado: r.nombreEnviado ? { nombre: r.nombreEnviado, codigo: r.codigo, el: r.enviadoEl } : undefined,
      textoCrudo: r.textoCrudo,
    })),
  };
}
