import { test } from "node:test";
import assert from "node:assert/strict";
import { correoDeRelleno, cuentaDesdeFicha, declaraSinCuit, documentoDeFicha, documentoIdentifica, personaDesdeFicha } from "./identidadDeFicha.js";

const ficha = {
  _id: "f1",
  tenantId: "t1",
  email: "ana@correo.com",
  password: "$2a$12$hash",
  roles: ["r1", "r2"],
  clientIds: [],
  firstName: "Ana",
  lastName: "Pérez",
  lastLoginAt: new Date("2026-12-01T10:00:00Z"),
  hireDate: new Date("2020-01-01T00:00:00Z"),
  createdAt: new Date("2020-01-01T00:00:00Z"),
  updatedAt: new Date("2026-12-01T10:00:00Z"),
  metadata: {
    id: 135,
    nombre: "ANA",
    apellido: "PÉREZ",
    cuit: "27-12345678-0",
    documento: "12345678",
    cbu: "123",
    activo: true,
    sinCuit: false,
    osId: 7, // deprecado: no pasa
    isSolicitud: false, // de la solicitud: no pasa
    registro: { linkId: "l1", registradoAt: new Date("2026-11-01T00:00:00Z"), invitadoPor: "u9" },
  },
};

test("la persona toma los datos personales y deja afuera los de cuenta y los deprecados", () => {
  const p = personaDesdeFicha(ficha);
  assert.equal(p._id, "f1");
  assert.equal(p.cuit, "27123456780");
  // El nombre que muestra la app (firstName/lastName), no el que vino de FRAME.
  assert.equal(p.nombre, "Ana");
  assert.equal(p.apellido, "Pérez");
  assert.equal(p.emailContacto, "ana@correo.com");
  assert.equal(p.legajoFrame, 135);
  assert.equal(p.activo, true);
  assert.deepEqual(p.origenIds, ["f1"]);
  assert.equal(p.perfil.cbu, "123");
  assert.equal(p.perfil.sinCuit, false);
  assert.equal("osId" in p.perfil, false);
  assert.equal("isSolicitud" in p.perfil, false);
  assert.equal("password" in p, false);
  assert.equal("roles" in p, false);
});

test("un correo inventado no se guarda como contacto", () => {
  assert.equal(correoDeRelleno("x@sin-email.invalid"), true);
  assert.equal(correoDeRelleno("solicitud_1@pending.com"), true);
  assert.equal(correoDeRelleno("ana@correo.com"), false);
  const p = personaDesdeFicha({ ...ficha, email: "123@sin-email.invalid", metadata: { ...ficha.metadata, email: undefined } });
  assert.equal(p.emailContacto, null);
});

test("sin nombre en la ficha usa el de metadata", () => {
  const p = personaDesdeFicha({ ...ficha, firstName: undefined, lastName: "" });
  assert.equal(p.nombre, "ANA");
  assert.equal(p.apellido, "PÉREZ");
});

test("el correo de contacto es el de la ficha; el de metadata sólo si falta", () => {
  assert.equal(personaDesdeFicha({ ...ficha, metadata: { ...ficha.metadata, email: "otro@correo.com" } }).emailContacto, "ana@correo.com");
  assert.equal(personaDesdeFicha({ ...ficha, email: "1@sin-email.invalid", metadata: { ...ficha.metadata, email: "otro@correo.com" } }).emailContacto, "otro@correo.com");
});

test("la cuenta con persona no repite el nombre y conserva el hash", () => {
  const c = cuentaDesdeFicha(ficha, "f1") as Record<string, unknown>;
  assert.equal(c.personaId, "f1");
  assert.equal(c.password, "$2a$12$hash");
  assert.deepEqual(c.roles, ["r1", "r2"]);
  assert.equal(c.activo, true);
  assert.equal(c.isSystem, false);
  assert.equal("firstName" in c, false);
  assert.deepEqual(c.registro, { linkId: "l1", registradoAt: ficha.metadata.registro.registradoAt });
  assert.equal("isProjectResponsible" in c, false);
});

test("la cuenta sin persona guarda su nombre visible", () => {
  const c = cuentaDesdeFicha({ ...ficha, isSystem: true, isProjectResponsible: true, metadata: { activo: false } }, null) as Record<string, unknown>;
  assert.equal(c.personaId, null);
  assert.equal(c.firstName, "Ana");
  assert.equal(c.isSystem, true);
  assert.equal(c.activo, false);
  assert.equal(c.isProjectResponsible, true);
  assert.equal("registro" in c, false);
});

test("quien declara no tener CUIT se identifica por su documento", () => {
  const extranjera = { ...ficha, metadata: { ...ficha.metadata, sinCuit: true, cuit: "00000000000", tipoDocumentoId: 5, documento: "aa 123.456-7" } };
  const p = personaDesdeFicha(extranjera) as Record<string, any>;
  assert.equal(p.cuit, null);
  assert.equal(p.sinCuit, true);
  assert.deepEqual(p.documento, { tipoId: 5, numero: "AA1234567" });
  assert.equal(declaraSinCuit(extranjera), true);
  assert.equal(documentoIdentifica(documentoDeFicha(extranjera)), true);
});

test("con CUIT no se agregan los campos de identidad por documento", () => {
  const p = personaDesdeFicha(ficha) as Record<string, any>;
  assert.equal("sinCuit" in p, false);
  assert.equal("documento" in p, false);
});

test("un documento sin tipo o demasiado corto no identifica", () => {
  assert.equal(documentoIdentifica({ tipoId: null, numero: "12345678" }), false);
  assert.equal(documentoIdentifica({ tipoId: 5, numero: "1234" }), false);
  assert.equal(documentoIdentifica(documentoDeFicha({ metadata: { tipoDocumentoId: "5", documento: " 98 76 " } })), false);
  assert.equal(documentoIdentifica(documentoDeFicha({ metadata: { tipoDocumentoId: "5", documento: " 98 765 " } })), true);
  assert.deepEqual(documentoDeFicha({ metadata: { tipoDocumentoId: "1", documento: "12.345.678" } }), { tipoId: 1, numero: "12345678" });
});
