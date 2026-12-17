/**
 * CARGAR LOS DÍAS QUE TRABAJA UN CONTRATO (02/12/2026), por su `contratoKey`, sin pasar por el wizard.
 * Escribe SÓLO `dias_por_semana`, `dias_semana` y `dias_rotativos`.
 *
 * Para los contratos viejos (FRAME, copias) que no tienen los días: «Agregar con su contrato» los
 * rechaza (`faltaDefinirDias` en assign-member) y no hay otra forma de completarlos.
 *
 *   ./node_modules/.bin/dotenv -e .env.production -- ./node_modules/.bin/tsx src/scripts/corregirDiasContrato.ts \
 *       --clave <contratoKey> --dias 1,2,3,4,5 --motivo "..."                 # dry-run
 *   ... --commit
 *   ... --revertir migraciones-respaldo/dias-contrato-<fecha>.json
 *   En el VPS: NODE_ENV=production node dist/scripts/corregirDiasContrato.js ...
 *
 *   --dias: índices de `Date.getDay()` (0 = domingo, 1 = lunes … 6 = sábado).
 *   --por-semana: cuántos días por semana; por defecto, la cantidad de días de --dias.
 *   --rotativos: los días de --dias son entre los que rota (por defecto, fijos).
 *
 * Se niega si el contrato no existe o está anulado, si los días no pasan la regla compartida
 * (`faltaDefinirDias`, la misma del server) o si falta el motivo. La escritura filtra por la clave Y
 * por los días que tenía; respaldo con antes y después; `--revertir` vuelve sólo si sigue como la dejó.
 */
import mongoose, { Types } from "mongoose";
import fs from "node:fs";
import path from "node:path";
import { env } from "../config/env.js";
import { escribirContratosAuditado } from "../services/auditoriaContratos.js";
import { contextoDeScript } from "../utils/contextoAuditoria.js";
import { fechaISO } from "../utils/contratoVigencia.js";
import { faltaDefinirDias } from "../compartido/diasDeTrabajo.js";
import { exigirContratosEmbebidos } from "./soloContratosEmbebidos.js";

const CARPETA_RESPALDOS = path.resolve(process.cwd(), "migraciones-respaldo");
const arg = (n: string) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : undefined; };
const db = () => mongoose.connection.db!;
const NOMBRES = ["Do", "Lu", "Ma", "Mi", "Ju", "Vi", "Sá"];
const texto = (d: any) => (Array.isArray(d) && d.length ? d.map((i: number) => NOMBRES[i] ?? i).join(", ") : "—");

async function main() {
  await mongoose.connect(env.MONGO_URI, { dbName: env.MONGO_DB_NAME });
  // Lee y escribe el array de contratos y `users`: después de la migración (D3, D8) quedan congelados.
  await exigirContratosEmbebidos();
  if (arg("--revertir")) return revertir(arg("--revertir")!);
  const commit = process.argv.includes("--commit");
  const [clave, diasTxt, motivo] = [arg("--clave"), arg("--dias"), (arg("--motivo") || "").trim()];
  if (!clave || !Types.ObjectId.isValid(clave) || !diasTxt) throw new Error("Faltan --clave (ObjectId) y --dias (por ejemplo 1,2,3,4,5).");
  if (!motivo) throw new Error("Falta --motivo.");
  const dias = [...new Set(diasTxt.split(",").map((s) => Number(s.trim())))].sort((a, b) => a - b);
  if (dias.some((n) => !Number.isInteger(n) || n < 0 || n > 6)) throw new Error("--dias: números de 0 (domingo) a 6 (sábado), separados por coma.");
  const rotativos = process.argv.includes("--rotativos");
  const porSemana = arg("--por-semana") ? Number(arg("--por-semana")) : dias.length;
  const falta = faltaDefinirDias(porSemana, rotativos, dias);
  if (falta) throw new Error(`Los días no cierran: ${falta}.`);
  contextoDeScript(path.basename(process.argv[1] || "", path.extname(process.argv[1] || "")), { motivo, ...(arg("--por") ? { por: { userId: arg("--por") } } : {}) });
  console.log(commit ? "MODO COMMIT: escribe.\n" : "DRY-RUN: no escribe nada (con --commit escribe).\n");

  const k = new Types.ObjectId(clave);
  const up: any = await db().collection("users_&_projects").findOne({ "contracts.contratoKey": k });
  if (!up) throw new Error(`No hay ningún contrato con la clave ${clave}.`);
  const idx = up.contracts.findIndex((c: any) => String(c?.contratoKey) === clave);
  const c = up.contracts[idx];
  const u: any = await db().collection("users").findOne({ _id: up.userId }, { projection: { firstName: 1, lastName: 1 } });
  console.log(`${u?.firstName} ${u?.lastName} · vínculo ${up._id} · contrato #${idx} (${clave})`);
  console.log(`  ${c.nombre_contrato} · ${c.nombre_proyecto || ""} · alta ${fechaISO(c.fecha_alta_contrato)} · baja ${c.fecha_baja_contrato ? fechaISO(c.fecha_baja_contrato) : "—"} · estado ${c.estadoContrato || "—"}`);
  if (c.estadoContrato === "ANULADO") throw new Error("Ese contrato está anulado.");

  const antes = { dias_por_semana: c.dias_por_semana ?? null, dias_semana: c.dias_semana ?? null, dias_rotativos: c.dias_rotativos ?? null };
  const despues = { dias_por_semana: porSemana, dias_semana: dias, dias_rotativos: rotativos };
  console.log(`  antes:   ${antes.dias_por_semana ?? "—"} por semana · ${texto(antes.dias_semana)} · ${antes.dias_rotativos ? "rotativos" : "fijos"}`);
  console.log(`  después: ${porSemana} por semana · ${texto(dias)} · ${rotativos ? "rotativos" : "fijos"}`);
  console.log(`  Motivo: ${motivo}`);
  if (!commit) return;

  const respaldo = { coleccion: "users_&_projects", userProjectId: String(up._id), contratoKey: clave, posicion: idx, antes, despues, motivo, por: arg("--por") || "script corregirDiasContrato", el: new Date().toISOString() };
  fs.mkdirSync(CARPETA_RESPALDOS, { recursive: true });
  const archivo = path.join(CARPETA_RESPALDOS, `dias-contrato-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(archivo, JSON.stringify(respaldo, null, 1));
  const res = await escribirContratosAuditado(
    db().collection("users_&_projects") as any,
    { _id: up._id },
    { $set: { "contracts.$[c].dias_por_semana": porSemana, "contracts.$[c].dias_semana": dias, "contracts.$[c].dias_rotativos": rotativos } },
    { arrayFilters: [{ "c.contratoKey": k, "c.dias_semana": c.dias_semana ?? null }] },
  );
  console.log(res.modifiedCount === 1 ? `  ✔ Días cargados. Respaldo: ${archivo}` : "  = No se modificó (cambió entre la lectura y la escritura).");
}

async function revertir(archivo: string) {
  const r: any = JSON.parse(fs.readFileSync(archivo, "utf8"));
  const k = new Types.ObjectId(r.contratoKey);
  const set: any = {};
  const unset: any = {};
  for (const campo of ["dias_por_semana", "dias_semana", "dias_rotativos"]) {
    if (r.antes[campo] == null) unset[`contracts.$[c].${campo}`] = "";
    else set[`contracts.$[c].${campo}`] = r.antes[campo];
  }
  const res = await escribirContratosAuditado(
    db().collection("users_&_projects") as any,
    { _id: new Types.ObjectId(r.userProjectId) },
    { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) },
    { arrayFilters: [{ "c.contratoKey": k, "c.dias_semana": r.despues.dias_semana }] },
  );
  console.log(res.modifiedCount === 1 ? "Revertido." : "No se revirtió: el contrato ya no está como lo dejó la corrección.");
}

main()
  .catch((e) => { console.error(`✖ ${e?.message || e}`); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
