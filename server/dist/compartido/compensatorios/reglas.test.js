import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { asignarFIFO, campaniaDe, lotesConRestante, lotesParaVencer, resumenDe, saldoDe, sePisan, usableDesde, vencimientoConCampanias, vencimientoDe } from "./reglas.js";
const lote = (id, fechaOrigen, cantidad = 1, extra = {}) => ({
    _id: id,
    tipo: "HOLIDAY_WORKED",
    cantidad,
    estado: "AVAILABLE",
    fechaOrigen,
    vencimiento: vencimientoDe(fechaOrigen),
    ...extra,
});
describe("compensatorios: vencimiento y semana siguiente", () => {
    it("vence el 31/03 del año siguiente", () => {
        assert.equal(vencimientoDe("2026-08-12"), "2027-03-31");
        assert.equal(vencimientoDe("2026-01-01"), "2027-03-31");
    });
    it("la regla del tenant ajusta el día al largo del mes", () => {
        assert.equal(vencimientoDe("2027-05-01", { dia: 31, mes: 2 }), "2028-02-29");
    });
    it("se puede usar desde el lunes siguiente", () => {
        assert.equal(usableDesde("2026-12-08"), "2026-12-14"); // martes → lunes 14
        assert.equal(usableDesde("2026-12-13"), "2026-12-14"); // domingo → lunes 14
        assert.equal(usableDesde("2026-12-14"), "2026-12-21"); // lunes → lunes siguiente
    });
});
describe("compensatorios: FIFO y saldo", () => {
    it("consume primero lo que vence antes", () => {
        const movs = [lote("b", "2027-01-10"), lote("a", "2026-05-25")];
        const { asignaciones, sinCubrir } = asignarFIFO(lotesConRestante(movs), 1, "2027-02-01", { estricto: true });
        assert.deepEqual(asignaciones, [{ movimientoId: "a", cantidad: 1 }]);
        assert.equal(sinCubrir, 0);
    });
    it("estricto no usa lo generado esta misma semana", () => {
        const movs = [lote("a", "2026-12-08")];
        const r = asignarFIFO(lotesConRestante(movs), 1, "2026-12-10", { estricto: true });
        assert.equal(r.sinCubrir, 1);
        const suelto = asignarFIFO(lotesConRestante(movs), 1, "2026-12-10");
        assert.equal(suelto.sinCubrir, 0);
    });
    it("no toma de un lote vencido a la fecha de uso", () => {
        const movs = [lote("a", "2025-05-25")]; // vence 2026-03-31
        const r = asignarFIFO(lotesConRestante(movs), 1, "2026-04-02");
        assert.equal(r.sinCubrir, 1);
    });
    it("medio día y salidas parciales", () => {
        const movs = [lote("a", "2026-05-25", 1), lote("b", "2026-06-15", 0.5), { _id: "c", tipo: "CONSUMPTION", cantidad: -1, estado: "AVAILABLE", fechaOrigen: "2026-07-01", asignaciones: [{ movimientoId: "a", cantidad: 1 }] }];
        assert.equal(saldoDe(movs, "2026-07-02"), 0.5);
    });
    it("lo que no se cubrió resta del saldo (parte sin saldo)", () => {
        const movs = [{ _id: "c", tipo: "CONSUMPTION", cantidad: -1, estado: "AVAILABLE", fechaOrigen: "2026-07-01", asignaciones: [], sinCubrir: 1 }];
        assert.equal(saldoDe(movs, "2026-07-02"), -1);
    });
    it("un consumo anulado devuelve el día", () => {
        const movs = [lote("a", "2026-05-25"), { _id: "c", tipo: "CONSUMPTION", cantidad: -1, estado: "CANCELLED", fechaOrigen: "2026-07-01", asignaciones: [{ movimientoId: "a", cantidad: 1 }] }];
        assert.equal(saldoDe(movs, "2026-07-02"), 1);
    });
    it("no cuentan lo pendiente de validar ni lo vencido", () => {
        const movs = [lote("a", "2026-05-25", 1, { estado: "PENDING_VALIDATION" }), lote("b", "2025-05-25")];
        assert.equal(saldoDe(movs, "2026-07-02"), 0);
        assert.deepEqual(lotesParaVencer(movs, "2026-07-02").map((l) => l._id), ["b"]);
    });
});
describe("compensatorios: resumen", () => {
    it("semáforo por días al vencimiento", () => {
        const movs = [lote("a", "2025-12-25")]; // vence 2026-03-31
        assert.equal(resumenDe(movs, "2026-03-10").semaforo, "rojo");
        assert.equal(resumenDe(movs, "2026-02-15").semaforo, "amarillo");
        assert.equal(resumenDe(movs, "2026-01-02").semaforo, "verde");
        assert.equal(resumenDe([], "2026-01-02").semaforo, "sin_saldo");
    });
    it("totales", () => {
        const movs = [
            lote("a", "2026-05-25"),
            lote("b", "2026-06-15"),
            lote("p", "2026-07-09", 1, { estado: "PENDING_VALIDATION" }),
            { _id: "c", tipo: "CONSUMPTION", cantidad: -1, estado: "AVAILABLE", fechaOrigen: "2026-07-01", asignaciones: [{ movimientoId: "a", cantidad: 1 }] },
        ];
        const r = resumenDe(movs, "2026-07-10");
        assert.equal(r.saldo, 1);
        assert.equal(r.generados, 2);
        assert.equal(r.porValidar, 1);
        assert.equal(r.usados, 1);
        assert.equal(r.proximoVencimiento, "2027-03-31");
    });
});
describe("compensatorios: campañas", () => {
    const c = { desde: "2026-01-01", hasta: "2026-06-30", fechaLimite: "2026-09-30" };
    it("lo ganado en el período vence en la fecha límite de la campaña", () => {
        assert.equal(vencimientoConCampanias("2026-03-10", undefined, [c]), "2026-09-30");
        assert.equal(vencimientoConCampanias("2026-01-01", undefined, [c]), "2026-09-30");
        assert.equal(vencimientoConCampanias("2026-06-30", undefined, [c]), "2026-09-30");
    });
    it("fuera del período sigue la regla del tenant", () => {
        assert.equal(vencimientoConCampanias("2026-07-01", undefined, [c]), "2027-03-31");
        assert.equal(vencimientoConCampanias("2025-12-31", { dia: 30, mes: 4 }, [c]), "2026-04-30");
        assert.equal(vencimientoConCampanias("2026-03-10", undefined, []), "2027-03-31");
    });
    it("si dos cubren el día, gana la que vence después", () => {
        const otra = { desde: "2026-03-01", hasta: "2026-03-31", fechaLimite: "2026-12-31" };
        assert.equal(campaniaDe("2026-03-10", [c, otra]), otra);
        assert.equal(campaniaDe("2026-02-10", [c, otra]), c);
    });
    it("períodos que se pisan", () => {
        assert.equal(sePisan(c, { desde: "2026-06-30", hasta: "2026-12-31" }), true);
        assert.equal(sePisan(c, { desde: "2026-07-01", hasta: "2026-12-31" }), false);
    });
});
