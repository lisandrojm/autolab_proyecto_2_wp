import { strict as assert } from "node:assert";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SelectorResponsable } from "../components/proyectos/SelectorResponsable";
import { CONSERVAR_LEGAJO, esResponsable, esResponsableEnSesion, seleccionResponsable } from "./responsableProyecto";

const cuenta = "67f00a7f13fc5f68faa12345";
const otra = "67f00a7f13fc5f68faa12346";
const historico = { metadata: { responsableId: 42 } };
const migrado = { ...historico, responsableUsuarioId: cuenta };

test("la cuenta prima sobre el legajo, también si la ficha no tiene legajo", () => {
  assert.equal(esResponsable(migrado, cuenta, undefined), true);
  assert.equal(esResponsable(migrado, otra, 42), false);
  assert.equal(esResponsable(migrado, undefined, 42), false);
  assert.equal(esResponsable({ responsableUsuarioId: cuenta }, cuenta, undefined), true);
});

test("el móvil reconoce al usuario de sesión antes de que llegue el perfil y descarta perfiles ajenos", () => {
  assert.equal(esResponsableEnSesion(migrado, { id: cuenta }, null), true);
  assert.equal(esResponsableEnSesion(migrado, { _id: cuenta }, null), true);
  assert.equal(esResponsableEnSesion(migrado, null, { userId: cuenta }), true);
  assert.equal(esResponsableEnSesion(migrado, { id: otra }, { userId: cuenta, metadata: { id: 42 } }), false);
  assert.equal(esResponsableEnSesion(historico, { id: otra }, { userId: cuenta, metadata: { id: 42 } }), false);
});

test("sólo los proyectos sin migrar usan el legajo y dos valores vacíos no coinciden", () => {
  assert.equal(esResponsable(historico, otra, "42"), true);
  assert.equal(esResponsableEnSesion(historico, { id: otra }, { metadata: { id: 42 } }), true);
  assert.equal(esResponsable({}, undefined, undefined), false);
  assert.equal(esResponsable({ metadata: { responsableId: null } }, otra, null), false);
  assert.equal(esResponsable(null, cuenta, 42), false);
});

test("editar un dato ajeno conserva al responsable histórico sin enviar un id inventado", () => {
  const { valor, responsableUsuarioId } = seleccionResponsable(historico);
  assert.equal(valor, CONSERVAR_LEGAJO);
  assert.equal(JSON.stringify({ responsableUsuarioId }), "{}");
  assert.equal(seleccionResponsable(historico, otra).responsableUsuarioId, otra);
  assert.equal(seleccionResponsable(migrado).responsableUsuarioId, cuenta);
  assert.equal(seleccionResponsable(migrado, otra).responsableUsuarioId, otra);
  assert.equal(seleccionResponsable(null).valor, "");
  assert.equal(seleccionResponsable(null, cuenta).responsableUsuarioId, cuenta);
});

test("el selector conserva al actual fuera de la lista y ofrece cuentas sin legajo", () => {
  for (const proyecto of [historico, migrado]) {
    const { valor } = seleccionResponsable(proyecto);
    const html = renderToStaticMarkup(createElement(SelectorResponsable, {
      proyecto, valor, elegibles: [{ _id: otra, firstName: "Ana" }], onCambio() {},
    }));
    assert.match(html, /required/);
    assert.ok(html.includes(`value="${valor}" selected`));
    assert.ok(html.includes(`value="${otra}"`));
    assert.ok(!html.includes('value="42"'));
  }
});

test("el listado móvil y el detalle conservan la cuenta al normalizar la respuesta de proyectos", async (t) => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => null } });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });
  const { projectsAPI } = await import("../api/projects");
  const { default: axios } = await import("../api/axiosConfig");
  t.mock.method(axios, "get", async (url: string) => ({
    data: url.startsWith("/projects?") ? [migrado, historico] : { responsableUsuarioId: { _id: cuenta } },
  }));
  const [actual, anterior] = await projectsAPI.listAll({ slim: true });
  assert.equal(actual.responsableUsuarioId, cuenta);
  assert.equal(esResponsable(anterior, otra, 42), true);
  assert.equal((await projectsAPI.getProject("p")).responsableUsuarioId, cuenta);
});
