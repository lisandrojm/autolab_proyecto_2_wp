import { test } from "node:test";
import assert from "node:assert/strict";
import { anticipacionPara, errorDeAnticipacion, errorDeEscalones, normalizarEscalones, primerInicioPosible, resumenDeAnticipacion } from "./anticipacion.js";
// El ejemplo del usuario: hasta el 31/12 7 días, hasta el 30/1 15 días, de ahí en adelante 30.
const ESC = [
    { hasta: "2027-01-30", dias: 15 },
    { hasta: "2026-12-31", dias: 7 },
];
const BASE = 30;
test("rige el primer escalón cuya fecha alcanza el inicio; si ninguno, la base", () => {
    assert.equal(anticipacionPara("2026-12-20", ESC, BASE), 7);
    assert.equal(anticipacionPara("2026-12-31", ESC, BASE), 7, "el «hasta» incluye ese día");
    assert.equal(anticipacionPara("2027-01-01", ESC, BASE), 15);
    assert.equal(anticipacionPara("2027-01-30", ESC, BASE), 15);
    assert.equal(anticipacionPara("2027-01-31", ESC, BASE), 30);
    assert.equal(anticipacionPara("2027-03-01", ESC, undefined), 0, "sin base, después de los escalones no hay mínimo");
});
test("sin escalones es la regla de siempre", () => {
    assert.equal(anticipacionPara("2027-03-01", [], 10), 10);
    assert.equal(errorDeAnticipacion("2026-12-08", "2026-12-10", [], 10), "Las vacaciones se piden con al menos 10 días de anticipación: hoy, la primera fecha que se puede pedir es el 18/12/2026.");
    assert.equal(errorDeAnticipacion("2026-12-08", "2026-12-18", [], 10), null);
});
test("el rechazo nombra el escalón y la primera fecha posible", () => {
    const hoy = "2026-12-08";
    assert.equal(errorDeAnticipacion(hoy, "2026-12-15", ESC, BASE), null);
    assert.match(errorDeAnticipacion(hoy, "2026-12-12", ESC, BASE), /^Las vacaciones que empiezan hasta el 31\/12\/2026 se piden con al menos 7 días/);
    assert.equal(errorDeAnticipacion("2027-01-10", "2027-01-20", ESC, BASE), "Las vacaciones que empiezan hasta el 30/01/2027 se piden con al menos 15 días de anticipación: hoy, la primera fecha que se puede pedir es el 25/01/2027.");
    // El 20/1 ya no llega a nada del escalón de 15 días (vence el 30/1) y lo de después pide 30: el 19/02.
    assert.match(errorDeAnticipacion("2027-01-20", "2027-02-05", ESC, BASE), /^Las vacaciones que empiezan después del 30\/01\/2027 se piden con al menos 30 días de anticipación: hoy, la primera fecha que se puede pedir es el 19\/02\/2027\.$/);
});
test("primer inicio posible salta a un escalón más laxo si conviene", () => {
    assert.equal(primerInicioPosible("2026-12-08", ESC, BASE), "2026-12-15");
    assert.equal(primerInicioPosible("2026-12-28", ESC, BASE), "2027-01-12", "el 31/12 ya no llega a 7 días; enero pide 15");
    assert.equal(primerInicioPosible("2026-12-08", [], 0), "2026-12-08");
});
test("normalizar: ordena, descarta filas incompletas o fechas que no existen, y la fecha repetida se queda con la última", () => {
    assert.deepEqual(normalizarEscalones([{ hasta: "2027-01-30", dias: "15" }, { hasta: "2027-02-30", dias: 3 }, { hasta: "", dias: 4 }, { hasta: "2026-12-31", dias: 7.8 }, { hasta: "2026-12-31", dias: 9 }, { hasta: "2027-05-01", dias: -1 }]), [
        { hasta: "2026-12-31", dias: 9 },
        { hasta: "2027-01-30", dias: 15 },
    ]);
    assert.deepEqual(normalizarEscalones(undefined), []);
});
test("errores de la pantalla", () => {
    assert.equal(errorDeEscalones(ESC), null);
    assert.equal(errorDeEscalones(undefined), null);
    assert.match(errorDeEscalones([{ hasta: "", dias: 7 }]), /Fila 1.*fecha/);
    assert.match(errorDeEscalones([{ hasta: "2026-12-31", dias: "" }]), /Fila 1.*días/);
    assert.match(errorDeEscalones([ESC[0], { hasta: "2027-01-30", dias: 3 }]), /Fila 2.*repetida/);
});
test("resumen en palabras", () => {
    assert.deepEqual(resumenDeAnticipacion(ESC, BASE), [
        "Hasta el 31/12/2026: con 7 días de anticipación.",
        "Del 01/01/2027 al 30/01/2027: con 15 días de anticipación.",
        "Desde el 31/01/2027 en adelante: con 30 días de anticipación.",
    ]);
    assert.deepEqual(resumenDeAnticipacion([], 0), ["Sin anticipación mínima: se pueden pedir para cualquier fecha desde hoy."]);
});
