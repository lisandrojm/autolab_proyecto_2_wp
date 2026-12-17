import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { bloquesDe, puedeCancelarLaPersona, revisarSolicitud } from "./solicitud.js";
const lote = (id, fechaOrigen, restante = 1, vencimiento = "2027-03-31") => ({ _id: id, tipo: "HOLIDAY_WORKED", fechaOrigen, vencimiento, cantidad: restante, restante, estado: "AVAILABLE" });
const config = { avisoMinimoDias: 7, maximoContinuoDias: 7 };
describe("compensatorios: revisar una solicitud", () => {
    it("válida", () => {
        const r = revisarSolicitud({ fechas: ["2027-01-05"], hoy: "2026-12-15", config, lotes: [lote("a", "2026-12-08")] });
        assert.deepEqual(r.errores, []);
    });
    it("aviso mínimo", () => {
        const r = revisarSolicitud({ fechas: ["2026-12-18"], hoy: "2026-12-15", config, lotes: [lote("a", "2026-12-08")] });
        assert.match(r.errores[0], /7 días de aviso/);
    });
    it("más de 7 días seguidos", () => {
        const fechas = Array.from({ length: 8 }, (_, i) => `2027-01-${String(4 + i).padStart(2, "0")}`);
        const lotes = fechas.map((_, i) => lote(`l${i}`, "2026-12-01"));
        const r = revisarSolicitud({ fechas, hoy: "2026-12-15", config, lotes });
        assert.equal(r.errores.length, 1);
        assert.match(r.errores[0], /8 días seguidos/);
        assert.deepEqual(bloquesDe(["2027-01-04", "2027-01-05", "2027-01-08"]).map((b) => b.length), [2, 1]);
    });
    it("saldo: cuenta los días de la misma solicitud y la semana siguiente", () => {
        const r = revisarSolicitud({ fechas: ["2027-01-05", "2027-01-06"], hoy: "2026-12-15", config, lotes: [lote("a", "2026-12-08")] });
        assert.match(r.errores[0], /06\/01\/2027/);
        const temprano = revisarSolicitud({ fechas: ["2026-12-30"], hoy: "2026-12-15", config, lotes: [lote("a", "2026-12-29")] });
        assert.equal(temprano.errores.length, 1);
    });
    it("superposición y compañeros", () => {
        const r = revisarSolicitud({ fechas: ["2027-01-05"], hoy: "2026-12-15", config, lotes: [lote("a", "2026-12-08")], ocupadas: { "2027-01-05": "vacaciones" }, companieros: { "2027-01-05": ["Persona Uno"] } });
        assert.match(r.errores[0], /vacaciones/);
        assert.match(r.avisos[0], /Persona Uno/);
    });
    it("cancelar hasta N días antes", () => {
        assert.equal(puedeCancelarLaPersona(["2027-01-05"], "2027-01-04", 1), true);
        assert.equal(puedeCancelarLaPersona(["2027-01-05"], "2027-01-05", 1), false);
        assert.equal(puedeCancelarLaPersona(["2027-01-05"], "2027-01-03", 3), false);
    });
});
