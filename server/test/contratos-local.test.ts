// Desde server: PUERTO_MONGO_ENSAYO=37195 node --import tsx --test test/contratos-local.test.ts
// Sólo contra una réplica local. Crea y retira una base sintética de nombre aleatorio.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { test } from "node:test";
import mongoose, { Types } from "mongoose";
import UserProject from "../src/models/UserProject.js";
import { AuditoriaContrato } from "../src/models/AuditoriaContrato.js";
import { agregarContratos, actualizarContratos, guardarVinculo } from "../src/services/escrituraContratos.js";
import { escribirContratosAuditado } from "../src/services/auditoriaContratos.js";
import { anularContrato } from "../src/services/anulacionContrato.js";

const puerto = process.env.PUERTO_MONGO_ENSAYO;
test("D3: extracción, corte y escrituras concurrentes", { skip: !puerto }, async (t) => {
  assert.match(puerto!, /^\d{1,5}$/);
  const uri = `mongodb://127.0.0.1:${puerto}/?directConnection=true`;
  const base = "weprodu_ensayo_d3_" + new Types.ObjectId();
  await mongoose.connect(uri, { dbName: base, autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 4000 });
  let creada = false;
  t.after(async () => {
    try {
      if (creada) await mongoose.connection.db!.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });
  const db = mongoose.connection.db!;
  assert.equal((await db.listCollections().toArray()).length, 0);
  creada = true;
  const vinculos = db.collection("users_&_projects");
  const contratos = db.collection("contratos");
  const _id = new Types.ObjectId(), projectId = new Types.ObjectId(), contratoKey = new Types.ObjectId();
  const original = { contratoKey, nombre_contrato: "Ensayo", fecha_alta_contrato: "2025-01-01", fecha_baja_contrato: "2025-01-31", estadoContrato: "FINALIZADO" };
  await db.createCollection("contratos_anulados");
  await db.createCollection("auditoria_contratos");
  await db.collection("projects").insertOne({ _id: projectId, tenantId: new Types.ObjectId() });
  await vinculos.insertOne({ _id, projectId, userId: new Types.ObjectId(), contracts: [original] });

  const ejecutar = (codigo: number, aplicar = true, script = "extraer-contratos") => {
    const ruta = fileURLToPath(new URL(`../../herramientas-bd/${script}.mts`, import.meta.url));
    const r = spawnSync(process.execPath, ["--import", "tsx", ruta, ...(aplicar ? ["--aplicar"] : [])], {
      cwd: fileURLToPath(new URL("../", import.meta.url)), encoding: "utf8", env: { ...process.env, MONGO_URI: uri, DB: base },
    });
    assert.equal(r.status, codigo, r.stderr || r.stdout);
    if (codigo === 2) assert.match(r.stderr, /Extracción bloqueada/);
    if (codigo === 1) assert.match(r.stderr, /Etapa bloqueada/);
  };
  const huella = async () => (await db.command({ dbHash: 1 })).md5;
  const bloqueado = async () => {
    const antes = await huella();
    ejecutar(2);
    assert.equal(await huella(), antes);
  };

  await t.test("el renombre inicial del catálogo conserva el tipo", async () => {
    const tipo = new Types.ObjectId();
    await contratos.insertOne({ _id: tipo, name: "Tipo de ensayo" });
    ejecutar(0, true, "migrar-tipos-contratos");
    assert.equal((await db.collection("tipos_contratos").findOne({ _id: tipo }))?.name, "Tipo de ensayo");
  });
  await t.test("un destino anterior sin marca queda protegido si contiene un alta propia", async () => {
    const extra = new Types.ObjectId();
    await contratos.insertOne({ _id: extra, userProjectId: _id, posicion: 1 });
    await bloqueado();
    const antes = await huella();
    ejecutar(1, true, "migrar-tipos-contratos");
    ejecutar(1, false, "aplicar-tipos-contratos");
    assert.equal(await huella(), antes);
    assert.equal(await contratos.countDocuments(), 1);
    await contratos.deleteOne({ _id: extra });
  });
  await t.test("una clave duplicada en el mismo vínculo bloquea la extracción", async () => {
    await vinculos.updateOne({ _id }, { $set: { contracts: [original, original] } });
    await bloqueado();
    await vinculos.updateOne({ _id }, { $set: { contracts: [original] } });
  });
  await t.test("simulación, primera aplicación y repetición sin cambios", async () => {
    ejecutar(0, false);
    assert.equal(await contratos.countDocuments(), 0);
    ejecutar(0);
    assert.equal(await contratos.countDocuments(), 1);
    const antes = await huella();
    ejecutar(0);
    assert.equal(await huella(), antes);
  });
  await t.test("la etapa cerrada no reimporta una clave que sólo existe en el array", async () => {
    await vinculos.updateOne({ _id }, { $set: { contracts: [original, { ...original, contratoKey: new Types.ObjectId() }] } });
    await bloqueado();
    await vinculos.updateOne({ _id }, { $set: { contracts: [original] } });
  });
  await t.test("si falla la auditoría se revierte el guardado completo", async (prueba) => {
    const doc = await UserProject.findById(_id).orFail();
    doc.contracts[0].puestoDesempenado = "No se guarda";
    const antes = await huella();
    prueba.mock.method(AuditoriaContrato, "insertMany", async () => { throw new Error("Falla de auditoría"); });
    await assert.rejects(guardarVinculo(doc), /Falla de auditoría/);
    assert.equal(await huella(), antes);
  });
  await t.test("una edición posterior no se revierte aunque las claves coincidan", async () => {
    await actualizarContratos(_id, [{ contratoKey, set: { puestoDesempenado: "Actual" } }]);
    await bloqueado();
    assert.equal((await contratos.findOne({ _id: contratoKey }))?.puestoDesempenado, "Actual");
  });
  await t.test("altas simultáneas conservan posiciones distintas y un guardado viejo se rechaza", async () => {
    const viejo = await UserProject.findById(_id).orFail();
    const altas = [new Types.ObjectId(), new Types.ObjectId()];
    await Promise.all(altas.map((clave) => agregarContratos(_id, [{ ...original, contratoKey: clave }])));
    viejo.contracts[0].puestoDesempenado = "Obsoleto";
    await assert.rejects(guardarVinculo(viejo), { status: 409 });
    assert.deepEqual((await contratos.find({ userProjectId: _id }).sort({ posicion: 1 }).toArray()).map(c => c.posicion), [0, 1, 2]);
    assert.equal(await contratos.countDocuments({ _id: { $in: altas } }), 2);
    assert.deepEqual((await vinculos.findOne({ _id }))?.contracts, [original]);
    await bloqueado();
  });
  await t.test("sin array, una escritura cruda respeta el tipo BSON y el filtro de claves", async () => {
    await vinculos.updateOne({ _id }, { $unset: { contracts: "" } });
    const texto = String(new Types.ObjectId());
    await escribirContratosAuditado(vinculos as any, { _id }, { $set: { "contracts.$[c].empresaContratoId": texto } }, { arrayFilters: [{ "c.contratoKey": { $in: [contratoKey] } }] });
    assert.equal(await contratos.countDocuments({ empresaContratoId: texto }), 1);
    assert.equal((await contratos.findOne({ _id: contratoKey }))?.empresaContratoId, texto);
    await bloqueado();
  });
  await t.test("una edición anterior a la anulación no puede reactivar el contrato", async () => {
    const viejo = await UserProject.findById(_id).orFail();
    await anularContrato({ up: await UserProject.findById(_id).orFail(), idx: 0, motivo: "ensayo", origen: "script" }, {
      referencias: async () => ({ totalBloqueantes: 0, textoBloqueantes: "" }),
    });
    viejo.contracts[0].puestoDesempenado = "Obsoleto";
    await assert.rejects(guardarVinculo(viejo), { status: 409 });
    assert.equal((await contratos.findOne({ _id: contratoKey }))?.estadoContrato, "ANULADO");
    assert.equal(await vinculos.countDocuments({ contracts: { $exists: true } }), 0);
    await bloqueado();
  });
});
