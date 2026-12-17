// Desde server, con PUERTO_MONGO_ENSAYO, sobre una réplica local descartable. FRAME se simula.
import assert from "node:assert/strict";
import { test } from "node:test";
import mongoose, { Types } from "mongoose";

const puerto = process.env.PUERTO_MONGO_ENSAYO;
test("D8: la importación de FRAME crea proyectos sólo con un coordinador con cuenta", { skip: !puerto }, async (t) => {
  assert.match(puerto!, /^\d{1,5}$/);
  const uri = `mongodb://127.0.0.1:${puerto}/?directConnection=true`;
  const base = "weprodu_ensayo_frame_" + new Types.ObjectId();
  Object.assign(process.env, { NODE_ENV: "test", MONGO_URI: uri, MONGO_DB_NAME: base, FRAME_API_URL: "http://127.0.0.1:9/no-usar" });
  const { ExternalApiService } = await import("../src/services/externalApiService.js");
  const { ImportHistory } = await import("../src/models/ImportHistory.js");
  const { Usuario } = await import("../src/models/Usuario.js");

  await mongoose.connect(uri, { dbName: base, autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 4000 });
  const db = mongoose.connection.db!;
  let creada = false;
  t.after(async () => {
    try {
      if (creada) await db.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });
  assert.equal(db.databaseName, base);
  assert.equal((await db.listCollections().toArray()).length, 0);
  creada = true;

  const id = () => new Types.ObjectId();
  const tenantId = id(), cliente = id(), conCuenta = id(), sinCuenta = id();
  await db.collection("tenants").insertOne({ _id: tenantId });
  await db.collection("clients").insertOne({ _id: cliente, tenantId, name: "Cliente de prueba", externalId: "7", proyectos: [] });
  await db.collection("personas").insertMany([
    { _id: conCuenta, tenantId, nombre: "Ana", activo: true, legajoFrame: 42 },
    { _id: sinCuenta, tenantId, nombre: "Clara", activo: true, legajoFrame: 77 },
  ]);
  await db.collection("usuarios").insertOne({ _id: conCuenta, tenantId, personaId: conCuenta, email: "ana@example.org", activo: true, roles: [] });

  const delFrame = (id: number, responsableId: number) => ({ id, nombre: `Proyecto ${id}`, responsableId, clienteId: 7, activo: true });
  let proyectosDeFrame = [delFrame(501, 42), delFrame(502, 77), delFrame(503, 999)];
  const servicio = new ExternalApiService() as any;
  servicio.getEmployees = async () => [];
  servicio.getAllProjects = async () => proyectosDeFrame;
  const importar = async () => {
    await servicio.importUsers(String(tenantId), "system", true);
    return ImportHistory.findOne({ tenantId }).sort({ createdAt: -1 }).lean().orFail();
  };

  await t.test("con cuenta se crea con su cuenta; sin cuenta o sin persona queda pendiente", async () => {
    const corrida = await importar();
    assert.equal(corrida.status, "success");
    assert.deepEqual(corrida.addedProjects.map((p) => p.externalId), [501]);
    assert.deepEqual(corrida.proyectosPendientes, [
      { externalId: 502, name: "Proyecto 502", legajoResponsable: 77, motivo: "sin_cuenta" },
      { externalId: 503, name: "Proyecto 503", legajoResponsable: 999, motivo: "sin_persona" },
    ]);
    const proyectos = await db.collection("projects").find({}).toArray();
    assert.equal(proyectos.length, 1);
    assert.equal(String(proyectos[0].responsableUsuarioId), String(conCuenta));
    assert.equal(proyectos[0].metadata.responsableId, 42);
    assert.equal(await Usuario.countDocuments({ _id: sinCuenta }), 0, "no habilita el acceso por su cuenta");
  });

  await t.test("con el acceso habilitado, la próxima corrida lo crea", async () => {
    await db.collection("usuarios").insertOne({ _id: sinCuenta, tenantId, personaId: sinCuenta, email: "clara@example.org", activo: true, roles: [] });
    proyectosDeFrame = proyectosDeFrame.filter((p) => p.id !== 503);
    const corrida = await importar();
    assert.deepEqual(corrida.addedProjects.map((p) => p.externalId), [502]);
    assert.deepEqual(corrida.proyectosPendientes, []);
    const nuevo = await db.collection("projects").findOne({ externalId: 502 });
    assert.equal(String(nuevo?.responsableUsuarioId), String(sinCuenta));
    assert.equal(await db.collection("projects").countDocuments(), 2);
  });
});
