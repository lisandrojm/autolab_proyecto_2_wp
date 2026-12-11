import { test } from "node:test";
import assert from "node:assert/strict";
import { diasDeCampania, heredaDeLaFicha } from "./diasPorCampania.js";
const ficha = { extraVacationDays: 7, usarDiasEmpresa: true };
const VIEJA = { createdAt: "2026-12-01T12:00:00.000Z" };
const NUEVA = { createdAt: "2027-09-01T12:00:00.000Z" };
test("lo que ya existía hereda lo de la ficha: años hasta 2026 y campañas creadas antes del cambio", () => {
    assert.equal(heredaDeLaFicha(2025, []), true);
    assert.equal(heredaDeLaFicha(2026, [NUEVA]), true, "borrar y volver a crear la de 2026 no pierde lo cargado");
    assert.equal(heredaDeLaFicha(2027, [VIEJA]), true);
    assert.deepEqual(diasDeCampania(null, ficha, true), { diasExtra: 7, usarDiasEmpresa: true });
});
test("una campaña nueva, o un año sin campaña, arranca en cero", () => {
    assert.equal(heredaDeLaFicha(2027, []), false);
    assert.equal(heredaDeLaFicha(2027, [NUEVA]), false);
    assert.deepEqual(diasDeCampania(null, ficha, false), { diasExtra: 0, usarDiasEmpresa: false });
});
test("lo cargado en la campaña manda, también el cero, y campo por campo", () => {
    assert.deepEqual(diasDeCampania({ diasExtra: 0 }, ficha, true), { diasExtra: 0, usarDiasEmpresa: true });
    assert.deepEqual(diasDeCampania({ usarDiasEmpresa: false }, ficha, true), { diasExtra: 7, usarDiasEmpresa: false });
    assert.deepEqual(diasDeCampania({ diasExtra: 3, usarDiasEmpresa: true }, ficha, false), { diasExtra: 3, usarDiasEmpresa: true });
});
