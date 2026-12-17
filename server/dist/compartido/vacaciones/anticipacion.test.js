import { test } from "node:test";
import assert from "node:assert/strict";
import { diasHasta, sumarDias } from "../planVacaciones/fechas.js";
import { anticipacionPara, avisoDeAnticipacion, errorDeAnticipacion, errorDeEscalones, normalizarEscalones, primerInicioPosible, resumenDeAnticipacion } from "./anticipacion.js";
// El ejemplo del usuario: pedidos hasta el 31/12 7 días, hasta el 30/1 15 días, de ahí en adelante 30.
const ESC = [
    { hasta: "2027-01-30", dias: 15 },
    { hasta: "2026-12-31", dias: 7 },
];
const BASE = 30;
test("rige el escalón del día del pedido; si ya pasaron todos, la base", () => {
    assert.equal(anticipacionPara("2026-12-08", ESC, BASE), 7);
    assert.equal(anticipacionPara("2026-12-31", ESC, BASE), 7, "el «hasta» incluye ese día");
    assert.equal(anticipacionPara("2027-01-01", ESC, BASE), 15);
    assert.equal(anticipacionPara("2027-01-30", ESC, BASE), 15);
    assert.equal(anticipacionPara("2027-01-31", ESC, BASE), 30);
    assert.equal(anticipacionPara("2027-03-01", ESC, undefined), 0, "sin base, después de los escalones no hay mínimo");
});
test("NUNCA hay huecos: cada día, todo inicio a esa distancia o más se puede pedir", () => {
    for (let i = 0; i < 90; i++) {
        const hoy = sumarDias("2026-12-01", i);
        const primero = primerInicioPosible(hoy, ESC, BASE);
        for (let j = 0; j < 120; j++) {
            const inicio = sumarDias(hoy, j);
            assert.equal(errorDeAnticipacion(hoy, inicio, ESC, BASE) === null, inicio >= primero, `pedido el ${hoy} para el ${inicio}`);
        }
    }
});
test("con el ejemplo, el 1/1 se puede pedir hasta el 25/12", () => {
    assert.equal(errorDeAnticipacion("2026-12-25", "2027-01-01", ESC, BASE), null);
    assert.equal(diasHasta("2026-12-25", primerInicioPosible("2026-12-25", ESC, BASE)), 7);
    assert.equal(errorDeAnticipacion("2026-12-26", "2027-01-01", ESC, BASE), "Hasta el Ju 31/12/2026 las vacaciones se piden con al menos 7 días de anticipación: hoy, la primera fecha que se puede pedir es el Sá 02/01/2027.");
});
test("sin escalones es la regla de siempre", () => {
    assert.equal(anticipacionPara("2027-03-01", [], 10), 10);
    assert.equal(errorDeAnticipacion("2026-12-08", "2026-12-10", [], 10), "Las vacaciones se piden con al menos 10 días de anticipación: hoy, la primera fecha que se puede pedir es el Vi 18/12/2026.");
    assert.equal(errorDeAnticipacion("2026-12-08", "2026-12-18", [], 10), null);
    assert.equal(primerInicioPosible("2026-12-08", [], 0), "2026-12-08");
});
test("después del último escalón el rechazo no nombra fecha", () => {
    assert.equal(errorDeAnticipacion("2027-02-01", "2027-02-20", ESC, BASE), "Las vacaciones se piden con al menos 30 días de anticipación: hoy, la primera fecha que se puede pedir es el Mi 03/03/2027.");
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
test("aviso para la persona: lo de hoy y lo que viene", () => {
    assert.deepEqual(avisoDeAnticipacion("2026-12-08", ESC, BASE), {
        dias: 7,
        primera: "2026-12-15",
        proximos: [
            { desde: "2027-01-01", dias: 15 },
            { desde: "2027-01-31", dias: 30 },
        ],
        firma: "7|2027-01-01:15,2027-01-31:30",
    });
    assert.deepEqual(avisoDeAnticipacion("2027-01-10", ESC, BASE)?.proximos, [{ desde: "2027-01-31", dias: 30 }]);
    assert.deepEqual(avisoDeAnticipacion("2027-02-10", ESC, BASE), { dias: 30, primera: "2027-03-12", proximos: [], firma: "30|" });
    assert.equal(avisoDeAnticipacion("2026-12-08", [], 0), null);
    // Un escalón con el mismo número que el siguiente no es un cambio.
    assert.deepEqual(avisoDeAnticipacion("2026-12-08", [{ hasta: "2026-12-31", dias: 30 }], 30)?.proximos, []);
});
test("resumen en palabras", () => {
    assert.deepEqual(resumenDeAnticipacion(ESC, BASE), [
        "Pedidos hechos hasta el Ju 31/12/2026: 7 días de anticipación.",
        "Pedidos hechos del Vi 01/01/2027 al Sá 30/01/2027: 15 días de anticipación.",
        "Pedidos hechos desde el Do 31/01/2027: 30 días de anticipación.",
    ]);
    assert.deepEqual(resumenDeAnticipacion([], 0), ["Sin anticipación mínima: se pueden pedir para cualquier fecha desde hoy."]);
});
