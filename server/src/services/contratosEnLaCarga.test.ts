import assert from "node:assert/strict";
import { test } from "node:test";
import { Types } from "mongoose";
import { Contrato } from "../models/Contrato.js";
import UserProject from "../models/UserProject.js";
import { contratosCrudos, contratosPedidos } from "./contratosEnLaCarga.js";

test("carga todos los contratos cuando la proyección los incluye enteros", () => {
  assert.equal(contratosPedidos(undefined), "todos");
  assert.equal(contratosPedidos({}), "todos");
  assert.equal(contratosPedidos({ userId: false }), "todos");
  assert.equal(contratosPedidos({ userId: 1, contracts: 1 }), "todos");
});

test("omite la carga cuando la proyección no pide contratos", () => {
  assert.equal(contratosPedidos({ userId: 1, projectId: 1 }), null);
  assert.equal(contratosPedidos({ _id: 1 }), null);
  assert.equal(contratosPedidos({ userId: 0, contracts: 0 }), null);
  assert.equal(contratosPedidos({ _id: 0, userId: 1 }), null);
});

test("unifica las rutas anidadas por campo de primer nivel", () => {
  const campos = contratosPedidos({
    userId: 1,
    "contracts.contratoKey": 1,
    "contracts.altaConstancia.porUsuarioId": 1,
    "contracts.altaConstancia.archivadaEn": 1,
  });
  assert.deepEqual(campos, ["contratoKey", "altaConstancia"]);
});

test("rechaza operadores de proyección que requieren consultar la colección directamente", () => {
  assert.throws(() => contratosPedidos({ contracts: { $slice: 1 } }), /colección/);
  assert.throws(() => contratosPedidos({ contracts: { $elemMatch: { contrato_id: 1 } } }), /colección/);
});

test("rechaza proyecciones de contratos que no se pueden reconstruir por vínculo", () => {
  assert.throws(() => contratosPedidos({ _id: 0, contracts: 1 }), /_id/);
  assert.throws(() => contratosPedidos({ _id: 0 }), /_id/);
  assert.throws(() => contratosPedidos({ "contracts.sueldo_bruto": 0 }), /contracts/);
  assert.throws(() => contratosPedidos({ "contracts.$": 1 }), /contracts/);
});

test("la consulta hidrata los contratos de la colección y conserva su estado de carga", async (t) => {
  const vinculoId = new Types.ObjectId();
  const viejoId = new Types.ObjectId();
  const nuevoId = new Types.ObjectId();
  const soloEnElArray = { contratoKey: viejoId, nombre_contrato: "Histórico" };
  const enColeccion = { _id: nuevoId, userProjectId: vinculoId, posicion: 0, nombre_contrato: "Jornada" };

  t.mock.method(UserProject.collection, "findOne", async () => ({ _id: vinculoId, contracts: [soloEnElArray] }));
  t.mock.method(UserProject.collection, "find", async () => ({ toArray: async () => [{ _id: vinculoId }] }));
  const leerContratos = t.mock.method(Contrato.collection, "find", async () => ({ toArray: async () => [enColeccion] }));

  const doc = await UserProject.findById(vinculoId).orFail();
  assert.equal(doc.contracts.length, 1);
  assert.equal(String(doc.contracts[0].contratoKey), String(nuevoId));
  assert.equal(doc.contracts[0].nombre_contrato, "Jornada");
  assert.equal(doc.get("contracts.0").isNew, false);
  assert.equal(doc.isModified("contracts"), false);
  assert.equal(doc.$locals.contratosCargados, "todos");
  assert.deepEqual(doc.$locals.clavesAlCargar, [String(nuevoId)]);
  assert.equal(String(doc.$locals.contratosAlCargar[0].contratoKey), String(nuevoId));

  const [plano] = await UserProject.find({ _id: vinculoId }).select("contracts.contratoKey").lean();
  assert.deepEqual(plano.contracts, [{ contratoKey: nuevoId }]);

  const [soloId] = await UserProject.find({ _id: vinculoId }).select("_id").lean();
  assert.deepEqual(soloId, { _id: vinculoId });

  const crudo = await contratosCrudos(UserProject.findById(vinculoId).lean()).orFail();
  assert.deepEqual(crudo.contracts, [soloEnElArray]);
  assert.equal(leerContratos.mock.callCount(), 2);
});
