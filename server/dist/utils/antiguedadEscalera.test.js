/**
 *   npm run test:escalera
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { antiguedadAlInicio } from "./antiguedadEscalera.js";
const CUIT = "30711111111";
const rel = (fechaInicio, fechaFin) => ({ empleadoraCuit: CUIT, fechaInicio, fechaFin });
describe("antigüedad al inicio del contrato nuevo", () => {
    it("cuenta hasta la víspera del inicio: la relación en curso entra entera", () => {
        // Abierta desde el 01/01 y el nuevo arranca el 01/03: 31 + 28 = 59 días.
        const a = antiguedadAlInicio({ relacionesArca: [rel("2026-01-01", null)], contratos: [], inicio: "2026-03-01", medida: "diasTrabajados" });
        assert.equal(a.dias, 59);
        assert.equal(a.fuente, "arca");
    });
    it("lo que empieza el día del inicio o después no cuenta", () => {
        const a = antiguedadAlInicio({ relacionesArca: [rel("2026-03-01", null)], contratos: [{ alta: "2026-03-01", baja: "2026-03-31" }], inicio: "2026-03-01", medida: "diasTrabajados" });
        assert.deepEqual(a, { dias: 0, fuente: null, arca: null, weprodu: null, difieren: false });
    });
    it("gana la mayor: ARCA incompleta, WeProdu tiene más", () => {
        const a = antiguedadAlInicio({
            relacionesArca: [rel("2026-01-01", "2026-01-31")],
            contratos: [
                { alta: "2026-01-01", baja: "2026-01-31" },
                { alta: "2026-02-01", baja: "2026-02-28" },
            ],
            inicio: "2026-03-01",
            medida: "diasTrabajados",
        });
        assert.equal(a.arca, 31);
        assert.equal(a.weprodu, 59);
        assert.equal(a.dias, 59);
        assert.equal(a.fuente, "weprodu");
        assert.equal(a.difieren, false);
    });
    it("marca cuando difieren en más de 30 días", () => {
        const a = antiguedadAlInicio({
            relacionesArca: [rel("2025-01-01", "2025-12-31")],
            contratos: [{ alta: "2025-06-01", baja: "2025-12-31" }],
            inicio: "2026-01-01",
            medida: "diasTrabajados",
        });
        assert.equal(a.arca, 365);
        assert.equal(a.weprodu, 214);
        assert.equal(a.fuente, "arca");
        assert.equal(a.difieren, true);
    });
    it("los contratos de WeProdu que se solapan no cuentan dos veces", () => {
        const a = antiguedadAlInicio({
            relacionesArca: [],
            contratos: [
                { alta: "2026-01-01", baja: "2026-01-31" },
                { alta: "2026-01-15", baja: "2026-02-10" },
            ],
            inicio: "2026-03-01",
            medida: "diasTrabajados",
        });
        assert.equal(a.weprodu, 41);
        assert.equal(a.arca, null);
    });
    it("con la otra medida, cuenta desde la primera alta con los huecos", () => {
        const relaciones = [rel("2026-01-01", "2026-01-10"), rel("2026-02-01", "2026-02-10")];
        const efectiva = antiguedadAlInicio({ relacionesArca: relaciones, contratos: [], inicio: "2026-03-01", medida: "diasTrabajados" });
        const corrida = antiguedadAlInicio({ relacionesArca: relaciones, contratos: [], inicio: "2026-03-01", medida: "antiguedadDesdePrimeraAlta" });
        assert.equal(efectiva.dias, 20);
        assert.equal(corrida.dias, 58);
    });
});
