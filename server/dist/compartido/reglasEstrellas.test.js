import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import { REGLAS_POR_DEFECTO, estrellasAGuardar, estrellasElegibles, normalizarReglas, textoRegla, validarReglas } from "./reglasEstrellas.js";
test("por defecto: las cinco normales", () => {
    deepStrictEqual(estrellasElegibles(REGLAS_POR_DEFECTO), [1, 2, 3, 4, 5]);
    strictEqual(estrellasAGuardar(REGLAS_POR_DEFECTO, 3), 3);
    strictEqual(estrellasAGuardar(normalizarReglas({ 1: 1, 2: 2, 3: null, 4: 4, 5: 5 }), 3), null);
    strictEqual(estrellasAGuardar(REGLAS_POR_DEFECTO, 4), 4);
    deepStrictEqual(normalizarReglas(undefined), REGLAS_POR_DEFECTO);
});
test("el 3 se guarda como 2", () => {
    const r = normalizarReglas({ 1: 1, 2: 2, 3: 2, 4: 4, 5: 5 });
    deepStrictEqual(estrellasElegibles(r), [1, 2, 3, 4, 5]);
    strictEqual(estrellasAGuardar(r, 3), 2);
    strictEqual(textoRegla(r, 3), "Se guarda como 2");
    strictEqual(textoRegla(r, 2), "Normal");
});
test("validar: valores fuera de rango, faltantes y todas anuladas", () => {
    strictEqual(validarReglas({ 1: 1, 2: 2, 3: 2, 4: 4, 5: 5 }), null);
    strictEqual(validarReglas({ 1: 1, 2: 2, 3: null, 4: 4, 5: 5 }), null);
    strictEqual(typeof validarReglas({ 1: 1, 2: 2, 3: 7, 4: 4, 5: 5 }), "string");
    strictEqual(typeof validarReglas({ 1: 1, 2: 2, 4: 4, 5: 5 }), "string");
    strictEqual(typeof validarReglas({ 1: null, 2: null, 3: null, 4: null, 5: null }), "string");
    strictEqual(estrellasAGuardar(REGLAS_POR_DEFECTO, 9), null);
});
