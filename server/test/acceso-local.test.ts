// Desde server: PUERTO_MONGO_ENSAYO=37217 node --import tsx --test test/acceso-local.test.ts
// Sólo la ruta de usuarios, con su autenticación y permisos reales. No arranca la app ni sus tareas.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose, { Types } from "mongoose";

const puerto = process.env.PUERTO_MONGO_ENSAYO;
test("D8: acceso a la app desde el panel de usuarios", { skip: !puerto }, async (t) => {
  assert.match(puerto!, /^\d{1,5}$/);
  const uri = `mongodb://127.0.0.1:${puerto}/?directConnection=true`;
  const base = "weprodu_ensayo_acceso_" + new Types.ObjectId();
  const secreto = randomBytes(32).toString("hex");
  Object.assign(process.env, { NODE_ENV: "test", MONGO_URI: uri, MONGO_DB_NAME: base, JWT_SECRET: secreto, USE_HTTPS: "false" });
  const { userRoutes } = await import("../src/routes/users.js");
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
  const tenantId = new Types.ObjectId(), otroTenant = new Types.ObjectId();
  const gestor = new Types.ObjectId(), sistema = new Types.ObjectId(), persona = new Types.ObjectId(), ajena = new Types.ObjectId();
  const rolGestor = new Types.ObjectId(), rolBase = new Types.ObjectId();
  await db.collection("tenants").insertMany([{ _id: tenantId }, { _id: otroTenant }]);
  await db.collection("roles").insertMany([
    { _id: rolGestor, tenantId, name: "Gestor", permissions: ["admin_users:view"] },
    { _id: rolBase, tenantId, name: "Colaborador", permissions: [], isDefault: true },
  ]);
  await Usuario.createIndexes();
  await db.collection("usuarios").insertMany([
    { _id: gestor, tenantId, email: "gestor@example.org", activo: true, roles: [rolGestor] },
    { _id: sistema, tenantId, email: "sistema@example.org", activo: true, roles: [], isSystem: true },
    { _id: ajena, tenantId: otroTenant, personaId: ajena, email: "otra@example.org", activo: true, roles: [] },
  ]);
  const ficha = { _id: persona, tenantId, nombre: "Ana", apellido: "Ejemplo", activo: true };
  await db.collection("personas").insertMany([ficha, { _id: ajena, tenantId: otroTenant }]);

  const app = express();
  app.use(express.json());
  app.use("/users", userRoutes);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.close(); });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const url = `http://127.0.0.1:${address.port}/users`;
  function token(id: Types.ObjectId) {
    return jwt.sign({ sub: String(id), tenantId: String(tenantId) }, secreto, { expiresIn: "5m" });
  }
  const admin = token(gestor);
  async function acceso(id: Types.ObjectId | string, method: string, status: number, body?: object, credencial = admin) {
    const respuesta = await fetch(`${url}/${id}/acceso`, {
      method,
      headers: { "Content-Type": "application/json", "X-Tenant-Id": String(tenantId), Authorization: "Bearer " + credencial },
      body: JSON.stringify(body),
    });
    const datos = await respuesta.json();
    assert.equal(respuesta.status, status, `${method} acceso: ${JSON.stringify(datos)}`);
    return datos;
  }

  await t.test("sin cuenta, valida los datos y habilita sólo una vez", async () => {
    assert.deepEqual(await acceso(persona, "GET", 200), { esPersona: true, tieneCuenta: false, isSystem: false, propia: false, cuenta: null });
    assert.equal((await acceso(persona, "DELETE", 404)).codigo, "sin_cuenta");
    assert.equal((await acceso(persona, "POST", 422, {})).codigo, "correo_requerido");
    assert.equal((await acceso(persona, "POST", 422, { email: "ana@example.org" })).codigo, "password_requerida");
    const datos = { email: "Ana@example.org", password: "clave-del-ensayo" };
    assert.equal((await acceso(persona, "POST", 409, { ...datos, email: "gestor@example.org" })).codigo, "correo_en_uso");
    assert.deepEqual(await acceso(persona, "POST", 201, datos), { creada: true, usuarioId: String(persona) });
    assert.equal((await acceso(persona, "POST", 409, datos)).codigo, "ya_tiene_cuenta");
    const estado = await acceso(persona, "GET", 200);
    assert.equal(estado.tieneCuenta, true);
    assert.deepEqual(estado.cuenta, { email: "ana@example.org", activo: true, lastLoginAt: null, roles: ["Colaborador"] });
    assert.ok(await (await Usuario.findById(persona).orFail()).comparePassword(datos.password));
  });

  await t.test("el corte revoca la sesión y rehabilitar conserva ficha, cuenta, contraseña y roles", async () => {
    const sesion = token(persona);
    for (const metodo of ["GET", "POST", "DELETE"]) await acceso(persona, metodo, 403, undefined, sesion);
    const antes = await Usuario.findById(persona).lean().orFail();
    assert.deepEqual(await acceso(persona, "DELETE", 200), { activo: false });
    await acceso(persona, "GET", 401, undefined, sesion);
    assert.equal((await acceso(persona, "GET", 200)).cuenta.activo, false);
    assert.deepEqual(await acceso(persona, "POST", 200, {}), { creada: false, usuarioId: String(persona) });
    const despues = await Usuario.findById(persona).lean().orFail();
    assert.deepEqual({ ...despues, updatedAt: antes.updatedAt }, antes);
    assert.deepEqual(await db.collection("personas").findOne({ _id: persona }), ficha);
  });

  await t.test("protege la propia cuenta, las de sistema y los datos de otro tenant", async () => {
    assert.equal((await acceso(gestor, "GET", 200)).propia, true);
    assert.equal((await acceso(String(gestor).toUpperCase(), "DELETE", 409)).codigo, "propia_cuenta");
    assert.equal((await acceso(sistema, "GET", 200)).isSystem, true);
    for (const metodo of ["POST", "DELETE"]) assert.equal((await acceso(sistema, metodo, 409)).codigo, "cuenta_sistema");
    assert.equal((await acceso(ajena, "GET", 200)).cuenta, null);
    await acceso(ajena, "POST", 404, {});
    await acceso(ajena, "DELETE", 404);
    assert.equal(await Usuario.countDocuments({ activo: true }), 4);
  });

  await t.test("con correo y documento se puede habilitar sin ingresar otra contraseña", async () => {
    const _id = new Types.ObjectId();
    const documento = "12345678";
    await db.collection("personas").insertOne({ _id, tenantId, emailContacto: "prueba@example.org", perfil: { documento } });
    await acceso(_id, "POST", 201, {});
    const cuenta = await Usuario.findById(_id).orFail();
    assert.equal(cuenta.email, "prueba@example.org");
    assert.ok(await cuenta.comparePassword(documento));
  });
});
