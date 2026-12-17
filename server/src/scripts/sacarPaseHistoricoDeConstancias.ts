import fs from "fs";
import path from "path";
import mongoose, { Types } from "mongoose";
import { Tenant } from "../models/Tenant.js";
import UserProject from "../models/UserProject.js";
import { User } from "../models/User.js";
import { Company } from "../models/Company.js";
import { Project } from "../models/Project.js";
import { ConstanciaArca } from "../models/ConstanciaArca.js";
import { getTenantDropboxConfig, deleteEntry, listFolder } from "../services/dropboxService.js";
import { resolverCarpetaPorProposito } from "../utils/estadoCarpetas.js";
import { huellaDelNombre } from "../services/arca/constanciasArca.js";
import { esDelPaseHistorico } from "../services/arca/cicloConstancia.js";
import { exigirContratosEmbebidos } from "./soloContratosEmbebidos.js";

/**
 * SACA LAS CONSTANCIAS DEL PASE HISTÓRICO DE ARCA DEL CIRCUITO DE FIRMA (13/12/2026).
 *
 * El pase del 06/12/2026 (`contratosHistoricosDesdeArca.ts`) dejó 1423 contratos con el alta «presentada», y desde el
 * 09/12 el barrido diario de constancias les bajaba la constancia y la mandaba al Outbox (Contratación › Para firmar),
 * unas 80 por día. El server ya no lo hace (ver `esDelPaseHistorico`); esto limpia lo que quedó:
 *
 *   1. Borra del Outbox de Dropbox las constancias de esos contratos. Las reconoce por la huella del nombre
 *      (CUIL | fecha de alta | CUIT de la empleadora), no por el proyecto: también las que llevan el nombre del proyecto
 *      del último contrato de la persona. Dropbox las guarda en «Archivos eliminados»: se pueden recuperar.
 *   2. Saca del contrato la constancia que iba a firma (`altaConstancia`, `altaDocumentoUrl`, `altaDocumentoNombre`,
 *      `altaEnviadaAFirmarEl`), para que nada apunte a un archivo borrado. Las archivadas en «No firmar» no se tocan.
 *   3. Corta la cola: las filas de `constancias_arca` de esos contratos que esperan descarga (presentada o pendiente)
 *      pasan a «archivada». Sirve también con el server viejo, que no vuelve a tocar una fila archivada: la descarga
 *      automática deja de pedirlas desde la próxima corrida.
 *   4. Con `--filas`: en vez del paso 3, borra TODAS las filas de esos contratos (cola, revisión, descargadas).
 *      SÓLO DESPUÉS DE PUBLICAR EL SERVER: con el viejo, la sincronización las vuelve a crear como presentadas y la
 *      descarga automática las vuelve a pedir.
 *
 * La presentación en ARCA (`altaArcaPresentada`) no se toca. Antes de escribir deja un respaldo en respaldos/.
 *
 * Uso (desde server/):
 *   TENANT_SLUG=demo-tenant npm run constancias:sacar-pase-historico                  → en seco, sólo cuenta
 *   TENANT_SLUG=demo-tenant npm run constancias:sacar-pase-historico -- --aplicar     → pasos 1, 2 y 3
 *   TENANT_SLUG=demo-tenant npm run constancias:sacar-pase-historico -- --aplicar --filas   → 1, 2 y 4 (server publicado)
 */

const APLICAR = process.argv.includes("--aplicar");
const FILAS = process.argv.includes("--filas");
const CAMPOS = ["altaDocumentoUrl", "altaDocumentoNombre", "altaConstancia", "altaEnviadaAFirmarEl"];
const dig = (v: unknown) => String(v ?? "").replace(/\D/g, "");

async function main() {
  const uri = process.env.MONGO_URI;
  const dbName = process.env.MONGO_DB_NAME;
  const slug = process.env.TENANT_SLUG?.trim();
  if (!uri || !dbName) throw new Error("Faltan MONGO_URI / MONGO_DB_NAME (usar dotenv -e .env.production)");
  if (!slug) throw new Error("Falta TENANT_SLUG=<slug>.");
  await mongoose.connect(uri, { dbName });
  // Lee y escribe el array de contratos y `users`: después de la migración (D3, D8) quedan congelados.
  await exigirContratosEmbebidos();
  console.log(`${APLICAR ? "" : "[EN SECO] "}Base: ${dbName} · tenant ${slug}${FILAS ? " · con --filas" : ""}`);

  const tenant: any = await Tenant.findOne({ slug }).lean();
  if (!tenant) throw new Error(`No existe el tenant ${slug}.`);
  const cfg = getTenantDropboxConfig(tenant);
  if (!cfg) throw new Error("El tenant no tiene Dropbox conectado.");

  // Los contratos del pase histórico, con su huella.
  const [proyectos, empresas] = await Promise.all([Project.find({ tenantId: tenant._id }).select("_id").lean(), Company.find({}).select("cuit").lean()]);
  const cuitDe = new Map((empresas as any[]).map((e) => [String(e._id), dig(e.cuit)]));
  const ups: any[] = await UserProject.find({ projectId: { $in: proyectos.map((p: any) => p._id) }, "contracts.creadoDesdeArca.historico": { $exists: true } }).lean();
  const usuarios: any[] = await User.find({ _id: { $in: ups.map((u) => u.userId) } }).select("metadata.cuit").lean();
  const cuilDe = new Map(usuarios.map((u) => [String(u._id), dig(u.metadata?.cuit)]));
  const delPase = new Map<string, { up: any; i: number; c: any }>(); // huella → contrato
  const posiciones = new Set<string>(); // userProjectId#índice
  for (const up of ups) {
    (up.contracts || []).forEach((c: any, i: number) => {
      if (!esDelPaseHistorico(c)) return;
      posiciones.add(`${up._id}#${i}`);
      const fecha = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(c.fecha_alta_contrato || ""));
      const cuil = cuilDe.get(String(up.userId)) || "";
      const cuit = cuitDe.get(String(c.empresaContratoId || "")) || "";
      if (fecha && cuil.length === 11 && cuit.length === 11) delPase.set(`${cuil}|${fecha[1]}${fecha[2]}${fecha[3]}|${cuit}`, { up, i, c });
    });
  }
  console.log(`\nContratos del pase histórico: ${posiciones.size} (${delPase.size} con huella completa)`);

  // 1. El Outbox.
  const outbox = await resolverCarpetaPorProposito("outbox");
  if (!outbox) throw new Error("No hay carpeta de Outbox configurada.");
  const { entries } = await listFolder(String(tenant._id), cfg, outbox);
  const archivos = entries.filter((e) => e.tag === "file");
  const aBorrar = archivos.filter((e) => delPase.has(huellaDelNombre(e.name)));
  const conHistorico = aBorrar.filter((e) => /Hist[oó]rico-ARCA/i.test(e.name)).length;
  console.log(`\n1. Outbox (${outbox}): ${archivos.length} archivos · ${aBorrar.length} son constancias del pase histórico (${conHistorico} con «Histórico-ARCA» en el nombre, ${aBorrar.length - conHistorico} con el proyecto del último contrato)`);
  aBorrar.slice(0, 10).forEach((e) => console.log(`   - ${e.name}`));
  if (aBorrar.length > 10) console.log(`   … y ${aBorrar.length - 10} más`);

  // 2. Los contratos con la constancia que iba a firma.
  const aLimpiar = [...delPase.values()].filter(({ c }) => c.altaConstancia?.validadaEl && c.altaConstancia.vaAFirma !== false && !/\/No firmar\//i.test(String(c.altaConstancia.archivadaEn || "")));
  console.log(`\n2. Contratos con la constancia que iba a firma: ${aLimpiar.length}`);

  // 3. Las filas de constancias_arca.
  const filas: any[] = await ConstanciaArca.find({ tenantId: tenant._id }).select("estado userProjectId contractIndex").lean();
  const filasDelPase = filas.filter((f) => posiciones.has(`${f.userProjectId}#${f.contractIndex}`));
  const porEstado: Record<string, number> = {};
  filasDelPase.forEach((f) => (porEstado[f.estado] = (porEstado[f.estado] || 0) + 1));
  const enCola = filasDelPase.filter((f) => f.estado === "presentada" || f.estado === "constancia_pendiente");
  console.log(`\n3. Filas de constancias_arca de esos contratos: ${filasDelPase.length} ${JSON.stringify(porEstado)}`);
  console.log(FILAS ? `   → se borran las ${filasDelPase.length} (--filas)` : `   → ${enCola.length} en cola pasan a «archivada» (las demás se borran con --filas, después de publicar el server)`);

  if (!APLICAR) {
    console.log("\nEn seco: no se escribió nada. Para aplicar: -- --aplicar (y --filas después de publicar el server).");
    await mongoose.disconnect();
    return;
  }

  const dir = path.join(process.cwd(), "respaldos");
  await fs.promises.mkdir(dir, { recursive: true });
  const archivo = path.join(dir, `sacar-pase-historico-${dbName}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  const filasCompletas = await ConstanciaArca.find({ _id: { $in: (FILAS ? filasDelPase : enCola).map((f) => f._id) } }).lean();
  await fs.promises.writeFile(
    archivo,
    JSON.stringify({ outbox: aBorrar.map((e) => ({ path: e.path, id: e.id })), contratos: aLimpiar.map(({ up, i, c }) => ({ userProjectId: String(up._id), contractIndex: i, campos: Object.fromEntries(CAMPOS.map((f) => [f, c[f]])) })), filas: filasCompletas }, null, 2),
  );
  console.log(`\nRespaldo: ${archivo}`);

  let borrados = 0, yaNoEstaban = 0;
  for (const e of aBorrar) {
    try {
      await deleteEntry(String(tenant._id), cfg, e.path);
      borrados++;
    } catch (err: any) {
      const msg = JSON.stringify(err?.response?.data || err?.message || err);
      if (/not_found/.test(msg)) yaNoEstaban++;
      else throw new Error(`No se pudo borrar ${e.name} (${msg}); se frena acá.`);
    }
  }
  console.log(`✔ Outbox: ${borrados} borrados${yaNoEstaban ? `, ${yaNoEstaban} ya no estaban` : ""}`);

  let limpios = 0;
  for (const { up, i, c } of aLimpiar) {
    // Por posición y con la fecha de validación como guarda, como en deshacerAltasOutbox.
    const r = await UserProject.updateOne({ _id: up._id, [`contracts.${i}.altaConstancia.validadaEl`]: c.altaConstancia.validadaEl }, { $unset: Object.fromEntries(CAMPOS.map((f) => [`contracts.${i}.${f}`, ""])) });
    limpios += r.modifiedCount;
  }
  console.log(`✔ Contratos: ${limpios} de ${aLimpiar.length} sin la constancia`);

  if (FILAS) {
    const r = await ConstanciaArca.deleteMany({ _id: { $in: filasDelPase.map((f) => new Types.ObjectId(String(f._id))) } });
    console.log(`✔ constancias_arca: ${r.deletedCount} filas borradas`);
  } else if (enCola.length > 0) {
    const r = await ConstanciaArca.updateMany(
      { _id: { $in: enCola.map((f) => new Types.ObjectId(String(f._id))) }, estado: { $in: ["presentada", "constancia_pendiente"] } },
      { $set: { estado: "archivada", proximoIntentoEl: null }, $push: { historial: { estado: "archivada", fecha: new Date(), motivo: "Pase histórico de ARCA: no lleva constancia (no se baja)" } } } as any,
    );
    console.log(`✔ constancias_arca: ${r.modifiedCount} de ${enCola.length} sacadas de la cola (archivada)`);
  }
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error(e?.message || e);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
