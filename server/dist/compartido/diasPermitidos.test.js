import { test } from "node:test";
import assert from "node:assert/strict";
import { SIN_LIMITE, dentroDeLaVentana, descripcionDeCarga, descripcionDeEdicion, diasDeCarga, diasDeEdicion, esSinLimite, normalizarDias, textoDias, validarDias } from "./diasPermitidos.js";
test("validar: Libre (-1) o un entero de 1 a 365", () => {
    assert.equal(validarDias(-1), null);
    assert.equal(validarDias(1), null);
    assert.equal(validarDias(365), null);
    assert.match(validarDias(0) || "", /entre 1 y 365/);
    assert.match(validarDias(366) || "", /entre 1 y 365/);
    assert.match(validarDias(2.5) || "", /entero/);
    assert.match(validarDias("3") || "", /número/);
    assert.match(validarDias(-2) || "", /Libre/);
});
test("normalizar: Libre queda Libre, lo inválido cae al default, lo grande se recorta", () => {
    assert.equal(normalizarDias(-1, 3), SIN_LIMITE);
    assert.equal(normalizarDias("abc", 3), 3);
    assert.equal(normalizarDias(0, 3), 3);
    assert.equal(normalizarDias(7.9, 3), 7);
    assert.equal(normalizarDias(1000, 3), 365);
});
test("qué rige en el proyecto: hereda la global salvo que tenga la suya", () => {
    assert.equal(diasDeCarga(undefined, 25), 25);
    assert.equal(diasDeCarga({ useGlobalConfig: true, allowedPastDays: 7 }, 25), 25);
    assert.equal(diasDeCarga({ useGlobalConfig: false, allowedPastDays: 7 }, 25), 7);
    assert.equal(diasDeCarga({ useGlobalConfig: false }, 25), 25, "sin valor propio, la global");
    assert.equal(diasDeCarga({ useGlobalConfig: false, allowedPastDays: -1 }, 25), SIN_LIMITE);
    assert.equal(diasDeCarga({ useGlobalConfig: true }, -1), SIN_LIMITE, "la global Libre se hereda");
    assert.equal(diasDeEdicion({ useGlobalConfig: false, allowedEditPastDays: -1 }, 4), SIN_LIMITE);
    assert.equal(diasDeEdicion({ useGlobalConfig: false, allowedPastDays: -1 }, 4), 4, "la edición no toma el valor de carga");
});
test("ventana: con Libre siempre; con N, hoy y los N-1 anteriores", () => {
    assert.equal(dentroDeLaVentana(0, 1), true);
    assert.equal(dentroDeLaVentana(1, 1), false);
    assert.equal(dentroDeLaVentana(3, 4), true);
    assert.equal(dentroDeLaVentana(4, 4), false);
    assert.equal(dentroDeLaVentana(400, SIN_LIMITE), true);
    assert.equal(esSinLimite(-1), true);
    assert.equal(esSinLimite(4), false);
});
test("textos", () => {
    assert.equal(textoDias(-1), "Libre");
    assert.equal(textoDias(1), "1 día");
    assert.equal(textoDias(25), "25 días");
    assert.equal(descripcionDeCarga(-1), "Permite reportar cualquier fecha");
    assert.equal(descripcionDeCarga(25), "Permite reportar hoy y hasta los 24 días anteriores");
    assert.equal(descripcionDeCarga(1), "Permite reportar sólo hoy");
    assert.equal(descripcionDeEdicion(-1), "Se puede modificar una novedad de cualquier fecha");
    assert.equal(descripcionDeEdicion(4), "Se puede modificar una novedad de hoy y de los 3 días anteriores");
});
