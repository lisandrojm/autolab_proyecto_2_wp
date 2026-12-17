import { test } from "node:test";
import assert from "node:assert/strict";
import type { AccesoCuenta } from "../../api/users";
import { accionAcceso, estadoAcceso } from "./AccesoPlataforma";

const persona: AccesoCuenta = { esPersona: true, propia: false, isSystem: false, tieneCuenta: false, cuenta: null };
const cuenta = { email: "prueba@example.test", activo: true, roles: [], lastLoginAt: null };
const habilitada = { ...persona, tieneCuenta: true, cuenta };

test("El estado de la ficha y el permiso para ingresar son independientes", () => {
  assert.equal(estadoAcceso({ metadata: { activo: true }, tieneCuenta: false }), "Sin cuenta");
  assert.equal(estadoAcceso({ metadata: { activo: true }, tieneCuenta: true, accesoActivo: false }), "Acceso cortado");
  assert.equal(estadoAcceso({ metadata: { activo: false }, tieneCuenta: true, accesoActivo: true }), "Acceso habilitado");
});

test("Las fichas parciales, históricas y las solicitudes no se confunden con personas sin cuenta", () => {
  assert.equal(estadoAcceso({}), undefined);
  assert.equal(estadoAcceso({ tieneCuenta: true }), undefined);
  assert.equal(estadoAcceso({ tieneCuenta: false, historica: true }), undefined);
  assert.equal(estadoAcceso({ tieneCuenta: false, metadata: { isSolicitud: true } }), undefined);
});

test("El alta pide credenciales y la rehabilitación conserva la cuenta", () => {
  assert.equal(accionAcceso(persona), "Habilitar acceso");
  assert.equal(accionAcceso(habilitada), "Cortar acceso");
  assert.equal(accionAcceso({ ...habilitada, cuenta: { ...cuenta, activo: false } }), "Rehabilitar acceso");
});

test("El panel no ofrece cambios para cuentas protegidas, sin persona o con datos incompletos", () => {
  for (const acceso of [persona, habilitada]) {
    assert.equal(accionAcceso({ ...acceso, propia: true }), undefined);
    assert.equal(accionAcceso({ ...acceso, isSystem: true }), undefined);
    assert.equal(accionAcceso({ ...acceso, esPersona: false }), undefined);
    assert.equal(accionAcceso({ ...acceso, tieneCuenta: !acceso.tieneCuenta }), undefined);
  }
});
