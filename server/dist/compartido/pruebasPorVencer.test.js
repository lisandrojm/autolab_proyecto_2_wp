/**
 *   npm run test:escalera
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cerrarTarea, estadoDePrueba, tareaDeBaja, validarDecision } from "./pruebasPorVencer.js";
import { CONFIG_ESCALERA_POR_DEFECTO, infoDePruebaVisible, normalizarConfigEscalera, pruebasPrendidas, validarConfigEscalera } from "./escaleraContratacion.js";
const HOY = "2026-11-29";
const estado = (finPrueba, ventanas = { avisoDias: 45, urgenteDias: 15 }, decidida = false) => estadoDePrueba({ finPrueba, hoy: HOY, ...ventanas, decidida });
describe("ventanas de aviso (configurables)", () => {
    it("con los de fábrica (45 / 15)", () => {
        assert.equal(estado("2027-01-14"), "fuera"); // faltan 46 → todavía no
        assert.equal(estado("2027-01-15"), "fuera"); // 47
        assert.equal(estado("2027-01-13"), "por_vencer"); // 45
        assert.equal(estado("2026-12-15"), "por_vencer"); // 16
        assert.equal(estado("2026-12-14"), "urgente"); // 15
        assert.equal(estado(HOY), "urgente"); // el último día todavía se decide
    });
    it("faltan 46 días: fuera con 45, adentro con 60", () => {
        assert.equal(estado("2027-01-14", { avisoDias: 45, urgenteDias: 15 }), "fuera");
        assert.equal(estado("2027-01-14", { avisoDias: 60, urgenteDias: 15 }), "por_vencer");
    });
    it("otras ventanas: 30 / 7", () => {
        const v = { avisoDias: 30, urgenteDias: 7 };
        assert.equal(estado("2026-12-30", v), "fuera"); // 31
        assert.equal(estado("2026-12-29", v), "por_vencer"); // 30
        assert.equal(estado("2026-12-07", v), "por_vencer"); // 8
        assert.equal(estado("2026-12-06", v), "urgente"); // 7
    });
});
describe("sin decisión pasado el límite", () => {
    it("al día siguiente del último día queda «superada sin evaluación»", () => {
        assert.equal(estado("2026-11-28"), "superada_sin_evaluacion");
        assert.equal(estado("2026-06-01"), "superada_sin_evaluacion");
    });
    it("con decisión ya no aparece entre las pendientes, ni antes ni después del límite", () => {
        assert.equal(estado("2026-12-10", undefined, true), "decidida");
        assert.equal(estado("2026-11-01", undefined, true), "decidida");
    });
});
describe("la decisión", () => {
    it("«Sigue» no pide comentario", () => {
        assert.equal(validarDecision({ decision: "sigue" }), null);
    });
    it("«No sigue» exige comentario", () => {
        assert.match(validarDecision({ decision: "no_sigue" }), /obligatorio/);
        assert.match(validarDecision({ decision: "no_sigue", comentario: "   " }), /obligatorio/);
        assert.equal(validarDecision({ decision: "no_sigue", comentario: "No cumplió los horarios" }), null);
    });
    it("otra cosa no es una decisión", () => {
        assert.match(validarDecision({ decision: "dar_de_baja" }), /Sigue/);
    });
    it("«No sigue» crea la tarea con el límite en el último día de la prueba", () => {
        assert.deepEqual(tareaDeBaja({ finPrueba: "2026-12-10", hoy: HOY }), { estado: "abierta", limite: "2026-12-10", atrasada: false });
        assert.deepEqual(tareaDeBaja({ finPrueba: HOY, hoy: HOY }), { estado: "abierta", limite: HOY, atrasada: false });
    });
    it("decidida tarde (prueba ya superada), la tarea nace atrasada", () => {
        assert.equal(tareaDeBaja({ finPrueba: "2026-11-20", hoy: HOY }).atrasada, true);
    });
});
describe("cerrar la tarea", () => {
    const ahora = new Date("2026-11-30T15:00:00Z");
    it("el primer admin la cierra para todos, y queda quién y cuándo", () => {
        const r = cerrarTarea({ estado: "abierta" }, { id: "a1", nombre: "Micaela" }, ahora);
        assert.equal(r.ok, true);
        if (r.ok) {
            assert.equal(r.tarea.estado, "hecha");
            assert.equal(r.tarea.cerradaPor, "a1");
            assert.equal(r.tarea.cerradaPorNombre, "Micaela");
            assert.equal(r.tarea.cerradaEl, ahora);
        }
    });
    it("el segundo recibe quién y cuándo la cerró, y no la vuelve a cerrar", () => {
        const r = cerrarTarea({ estado: "hecha", cerradaPor: "a1", cerradaPorNombre: "Micaela", cerradaEl: ahora }, { id: "a2", nombre: "Lisandro" }, new Date());
        assert.equal(r.ok, false);
        if (!r.ok)
            assert.equal(r.error, "Ya la cerró Micaela el 30/11/2026.");
    });
});
describe("configuración del módulo", () => {
    const TIPO = "cccccccccccccccccccccccc";
    it("apagado de fábrica, 45 / 15", () => {
        assert.equal(CONFIG_ESCALERA_POR_DEFECTO.pruebasActivo, false);
        const c = normalizarConfigEscalera({});
        assert.equal(c.pruebasActivo, false);
        assert.equal(c.avisoPruebaDias, 45);
        assert.equal(c.urgentePruebaDias, 15);
    });
    it("independiente de la escalera: sólo necesita el tipo «a prueba»", () => {
        const c = normalizarConfigEscalera({ pruebasActivo: true, tipoAPruebaId: TIPO });
        assert.equal(c.activo, false);
        assert.equal(validarConfigEscalera(c), null);
        assert.equal(pruebasPrendidas(c), true);
        assert.match(validarConfigEscalera(normalizarConfigEscalera({ pruebasActivo: true })), /tipo «a prueba»/);
        assert.equal(pruebasPrendidas(normalizarConfigEscalera({ pruebasActivo: true })), false);
    });
    it("valida las ventanas", () => {
        assert.match(validarConfigEscalera(normalizarConfigEscalera({ avisoPruebaDias: 10, urgentePruebaDias: 15 })), /urgentes/);
        assert.match(validarConfigEscalera(normalizarConfigEscalera({ avisoPruebaDias: 0 })), /1 a 120/);
        assert.equal(validarConfigEscalera(normalizarConfigEscalera({ avisoPruebaDias: 60, urgentePruebaDias: 20 })), null);
    });
    it("la información del período de prueba se ve con cualquiera de los dos prendidos", () => {
        assert.equal(infoDePruebaVisible({ tipoAPruebaId: TIPO, pruebasActivo: true, activo: false }), true);
        assert.equal(infoDePruebaVisible({ tipoAPruebaId: TIPO, pruebasActivo: false, activo: true }), true);
        assert.equal(infoDePruebaVisible({ tipoAPruebaId: TIPO, pruebasActivo: false, activo: false }), false);
        assert.equal(infoDePruebaVisible({ tipoAPruebaId: null, pruebasActivo: true, activo: true }), false);
    });
});
