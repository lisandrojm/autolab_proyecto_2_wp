import { test } from "node:test";
import assert from "node:assert/strict";
import { ubicacionEnElFlujo, ubicacionesDelFlujo } from "./flujoFirma";

const donde = (r: Parameters<typeof ubicacionEnElFlujo>[1]) => ubicacionEnElFlujo("pedido", r).clave;

test("por aprobar está en Solicitudes, firme o no", () => {
  assert.equal(donde({ status: "pending", requiere: true }), "solicitudes");
  assert.equal(donde({ status: "pre_approved", requiere: false }), "solicitudes");
  assert.equal(ubicacionEnElFlujo("pedido", { status: "pending" }).numero, 1);
});

test("aprobado con firma recorre los pasos 2 a 5", () => {
  assert.equal(donde({ status: "approved", requiere: true }), "generar-documentos");
  assert.equal(donde({ status: "approved", requiere: true, enCircuito: true }), "para-firmar");
  assert.equal(donde({ status: "approved", requiere: true, enCircuito: true, signatureStatus: "sent" }), "enviado-a-la-firma");
  assert.equal(donde({ status: "approved", requiere: true, signatureStatus: "signed" }), "firmados");
  assert.equal(donde({ status: "delivered", requiere: true, signatureStatus: "firmado" }), "firmados");
});

test("lo que no está en ningún paso va aparte, sin número", () => {
  assert.equal(donde({ status: "approved", requiere: false }), "sin-firma");
  assert.equal(donde({ status: "delivered", requiere: false }), "entregado");
  assert.equal(donde({ status: "rejected", requiere: true }), "rechazado");
  assert.equal(donde({ status: "cancelled", requiere: true }), "cancelado");
  assert.equal(ubicacionEnElFlujo("pedido", { status: "rejected" }).numero, undefined);
});

test("las ubicaciones: los cinco pasos numerados y después las cuatro de afuera", () => {
  const u = ubicacionesDelFlujo("pedido");
  assert.deepEqual(u.map((x) => x.numero ?? null), [1, 2, 3, 4, 5, null, null, null, null]);
  assert.equal(u[2].ruta, "/orders/flujo/para-firmar");
});
