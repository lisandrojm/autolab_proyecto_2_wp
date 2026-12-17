// Desde server, con PUERTO_MONGO_ENSAYO, sobre una réplica local descartable.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose, { Types } from "mongoose";

const puerto = process.env.PUERTO_MONGO_ENSAYO;
test("D8: responsables y supervisores de proyectos por cuenta", { skip: !puerto }, async (t) => {
  assert.match(puerto!, /^\d{1,5}$/);
  const uri = `mongodb://127.0.0.1:${puerto}/?directConnection=true`;
  const base = "weprodu_ensayo_responsables_" + new Types.ObjectId();
  const secreto = randomBytes(32).toString("hex");
  Object.assign(process.env, { NODE_ENV: "test", MONGO_URI: uri, MONGO_DB_NAME: base, JWT_SECRET: secreto, USE_HTTPS: "false" });
  const { projectRoutes } = await import("../src/routes/projects.js");
  const { userRoutes } = await import("../src/routes/users.js");
  const { vistaFichas, VISTA_FICHAS } = await import("../src/compartido/vistaFichas.js");
  const { PROJECT_SUPERVISOR } = await import("../src/utils/permisosMobile.js");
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
  const tenantId = id(), otroTenant = id(), cliente = id(), gestor = id();
  const conLegajo = id(), sinLegajo = id(), sinCuenta = id(), externo = id();
  const rolAdmin = id(), rolCoord = id(), rolSup = id();
  await db.collection("tenants").insertMany([{ _id: tenantId }, { _id: otroTenant }]);
  await db.collection("clients").insertOne({ _id: cliente, tenantId, name: "Cliente de prueba", proyectos: [] });
  await db.collection("roles").insertMany([
    { _id: rolAdmin, tenantId, name: "Admin", permissions: [] },
    { _id: rolCoord, tenantId, name: "Coordinador", permissions: [PROJECT_SUPERVISOR] },
    { _id: rolSup, tenantId, name: "Supervisor", permissions: [] },
  ]);
  await db.collection("personas").insertMany([
    { _id: conLegajo, tenantId, nombre: "Ana", apellido: "Ejemplo", activo: true, legajoFrame: 42 },
    { _id: sinLegajo, tenantId, nombre: "Berta", apellido: "Ejemplo", activo: true },
    { _id: sinCuenta, tenantId, nombre: "Clara", apellido: "Ejemplo", activo: true, legajoFrame: 77 },
    { _id: externo, tenantId: otroTenant, nombre: "Diana", activo: true, legajoFrame: 42 },
  ]);
  await Usuario.createIndexes();
  await db.collection("usuarios").insertMany([
    { _id: gestor, tenantId, personaId: null, email: "gestor@example.org", activo: true, roles: [rolAdmin] },
    { _id: conLegajo, tenantId, personaId: conLegajo, email: "ana@example.org", activo: true, roles: [rolCoord] },
    { _id: sinLegajo, tenantId, personaId: sinLegajo, email: "berta@example.org", activo: true, roles: [rolCoord] },
    { _id: externo, tenantId: otroTenant, personaId: externo, email: "diana@example.org", activo: true, roles: [] },
  ]);
  await db.createCollection(VISTA_FICHAS, { viewOn: "personas", pipeline: vistaFichas() });

  const app = express();
  app.use(express.json());
  app.use("/users", userRoutes);
  app.use(projectRoutes);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.close(); });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const url = `http://127.0.0.1:${address.port}`;
  async function pedir(method: string, ruta: string, status: number, body?: object, cuenta = gestor) {
    const token = jwt.sign({ sub: String(cuenta), tenantId: String(tenantId) }, secreto, { expiresIn: "5m" });
    const respuesta = await fetch(url + ruta, {
      method,
      headers: { "Content-Type": "application/json", "X-Tenant-Id": String(tenantId), Authorization: "Bearer " + token },
      body: JSON.stringify(body),
    });
    const datos = await respuesta.json();
    assert.equal(respuesta.status, status, `${method} ${ruta}: ${JSON.stringify(datos)}`);
    return datos;
  }

  await t.test("el selector conserva los elegibles anteriores y ofrece cuentas sin legajo", async () => {
    const elegibles = await pedir("GET", "/users/eligible-responsables", 200);
    assert.deepEqual(elegibles.map((e: any) => e._id).sort(), [String(conLegajo), String(sinLegajo)].sort());
  });

  const alta = `/clients/${cliente}/projects`;
  const nuevo = await pedir("POST", alta, 201, { name: "Sin legajo", metadata: {}, responsableUsuarioId: sinLegajo });
  const proyecto = `/projects/${nuevo._id}`;
  await t.test("alta, edición, lectura y alcance por cuenta sin FRAME", async () => {
    assert.equal(nuevo.responsableUsuarioId, String(sinLegajo));
    assert.equal(nuevo.metadata.responsableId, undefined);
    const leido = await pedir("GET", proyecto + "?team=ids", 200, undefined, sinLegajo);
    assert.equal(leido.responsableUsuarioId, String(sinLegajo));
    const mini = await pedir("GET", `/miniprojects?ids=${nuevo._id}`, 200);
    assert.equal(mini[0].responsableUsuarioId, String(sinLegajo));
    const editado = await pedir("PATCH", proyecto, 200, { name: "Editado", metadata: { sedeId: 53 } });
    assert.equal(editado.responsableUsuarioId, String(sinLegajo));
    assert.equal(editado.metadata.responsableId, undefined);
  });

  await t.test("compatibilidad con formularios por legajo y ediciones por cuenta", async () => {
    const legado = await pedir("POST", alta, 201, { name: "Legado", metadata: { responsableId: 42 } });
    assert.equal(legado.responsableUsuarioId, String(conLegajo));
    assert.equal(legado.metadata.responsableId, 42);
    const cambio = await pedir("PATCH", proyecto, 200, { responsableUsuarioId: conLegajo });
    assert.equal(cambio.responsableUsuarioId, String(conLegajo));
    assert.equal(cambio.metadata.responsableId, 42);
    const editado = await pedir("PATCH", proyecto, 200, { metadata: { sedeId: 54 } });
    assert.equal(editado.metadata.responsableId, 42);
    const cuenta = await pedir("PATCH", proyecto, 200, { responsableUsuarioId: sinLegajo, metadata: { responsableId: 42 } });
    assert.equal(cuenta.responsableUsuarioId, String(sinLegajo));
    assert.equal(cuenta.metadata.responsableId, undefined);
    const historico = id();
    await db.collection("projects").insertOne({ _id: historico, tenantId, clientId: cliente, name: "Histórico", createdBy: String(gestor), metadata: { responsableId: 123 }, responsableUsuarioId: null });
    const historicoEditado = await pedir("PATCH", `/projects/${historico}`, 200, { description: "Editado", metadata: { sedeId: 55 } });
    assert.equal(historicoEditado.responsableUsuarioId, null);
    assert.equal(historicoEditado.metadata.responsableId, 123);
  });

  await t.test("rechaza otras cuentas y no modifica el proyecto ni habilita accesos", async () => {
    for (const responsableUsuarioId of [externo, sinCuenta, id()]) {
      await pedir("PATCH", proyecto, 400, { responsableUsuarioId, name: "No modificar" });
    }
    const datos = await db.collection("projects").findOne({ _id: new Types.ObjectId(nuevo._id) });
    assert.equal(String(datos?.responsableUsuarioId), String(sinLegajo));
    assert.equal(datos?.name, "Editado");
    assert.equal(await Usuario.countDocuments({ _id: sinCuenta }), 0);
    await pedir("POST", alta, 400, { name: "Sin responsable", metadata: {} });
  });

  await t.test("el legajo de alguien sin cuenta también se rechaza, sin habilitarle el acceso", async () => {
    const proyectos = await db.collection("projects").countDocuments();
    await pedir("POST", alta, 400, { name: "Legajo sin cuenta", metadata: { responsableId: 77 } });
    await pedir("PATCH", proyecto, 400, { metadata: { responsableId: 77 } });
    assert.equal(await db.collection("projects").countDocuments(), proyectos);
    assert.equal(String((await db.collection("projects").findOne({ _id: new Types.ObjectId(nuevo._id) }))?.responsableUsuarioId), String(sinLegajo));
    assert.equal(await Usuario.countDocuments({ _id: sinCuenta }), 0);
  });

  await t.test("supervisión con cuenta, sin crear acceso por sorpresa y conservando asignaciones históricas", async () => {
    const areaId = id(), shiftId = id();
    const asignacion = (userId: Types.ObjectId) => ({ areaId, shiftId, userId });
    await pedir("PATCH", proyecto, 400, { coordinatorAssignments: [asignacion(sinCuenta)] });
    await pedir("PATCH", proyecto, 400, { coordinatorAssignments: [asignacion(externo)] });
    const editado = await pedir("PATCH", proyecto, 200, { coordinatorAssignments: [asignacion(conLegajo)] });
    assert.equal(editado.coordinatorAssignments[0].userId, String(conLegajo));
    assert.ok((await Usuario.findById(conLegajo).orFail()).roles.some((r) => r.equals(rolSup)));
    const pId = new Types.ObjectId(nuevo._id);
    await db.collection("projects").updateOne({ _id: pId }, { $set: { coordinatorAssignments: [asignacion(sinCuenta)] } });
    await pedir("PATCH", proyecto, 200, { coordinatorAssignments: [asignacion(sinCuenta)] });
    await pedir("PATCH", proyecto, 200, { coordinatorAssignments: [] });
    assert.equal(await Usuario.countDocuments({ _id: sinCuenta }), 0);
  });
});
