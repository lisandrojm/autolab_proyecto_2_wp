import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { rangoDelAgregado } from "./contratoAgregado.js";
describe("rangoDelAgregado", () => {
    it("alta y baja", () => assert.deepEqual(rangoDelAgregado("2026-12-05", "2026-12-06"), { desde: "2026-12-05", hasta: "2026-12-06" }));
    it("sin baja: un solo día", () => assert.deepEqual(rangoDelAgregado("2026-12-05", ""), { desde: "2026-12-05", hasta: "2026-12-05" }));
    it("por días sueltos: de la primera a la última", () => assert.deepEqual(rangoDelAgregado("", "", ["2026-12-20", "2026-12-07"]), { desde: "2026-12-07", hasta: "2026-12-20" }));
    it("sin fechas: null", () => assert.equal(rangoDelAgregado("", ""), null));
});
