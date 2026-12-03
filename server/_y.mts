import mongoose, { Types } from "mongoose"; import { env } from "./src/config/env.js";
import { sugerenciasEscalera } from "./src/services/escaleraContratacion.js";
await mongoose.connect(env.MONGO_URI, { dbName: env.MONGO_DB_NAME });
const db = mongoose.connection.db!;
const tenantId = new Types.ObjectId("696e0afdee864e3d5ceec539");
const CUIL = "23473498634";
const r: any = await db.collection("relaciones_laborales_arca").findOne({ _id: new Types.ObjectId("6acd8721a5d628682daf41df") });
console.log("relación:", JSON.stringify(r.excluidaDeAntiguedad), "| sincronizadoEl:", r.sincronizadoEl?.toISOString?.());
const a = await db.collection("antiguedad_arca").find({ tenantId, cuil: CUIL }).project({ _id: 0, empleadoraCuit: 1, primeraAlta: 1, diasTrabajados: 1, cantidadContratos: 1, antiguedadDesdePrimeraAlta: 1, calculadoEl: 1 }).toArray();
for (const x of a) console.log(x.empleadoraCuit ?? "GLOBAL", "| primera", x.primeraAlta?.toISOString?.().slice(0, 10) ?? x.primeraAlta, "| contratos", x.cantidadContratos, "| trabajados", x.diasTrabajados, "| desde 1ra alta", x.antiguedadDesdePrimeraAlta?.dias);
const u = await db.collection("users").findOne({ "metadata.cuit": { $in: [CUIL, "23-47349863-4"] } }, { projection: { _id: 1 } });
const emps = await db.collection("companies").find({}).project({ cuit: 1 }).toArray();
const emp = emps.find((e: any) => String(e.cuit || "").replace(/\D/g, "") === "30717068374");
if (u && emp) {
  const m = await sugerenciasEscalera(String(tenantId), [{ clave: "x", userId: String(u._id), empresaId: String(emp._id), tipoId: null, inicio: "2026-12-31", projectId: null, tipoPorDefecto: true } as any]);
  const s: any = m.get("x");
  console.log("escalera:", s?.resultado, "|", s?.tipoNombre, "|", s?.textoAntiguedad);
} else console.log("escalera: sin usuario o empresa", !!u, !!emp);
await mongoose.disconnect();
