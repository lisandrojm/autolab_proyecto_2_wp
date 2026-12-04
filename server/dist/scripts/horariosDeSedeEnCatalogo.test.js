/**
 *   npx tsx --test src/scripts/horariosDeSedeEnCatalogo.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cubreLaSede, horariosConLosDeseados } from "./horariosDeSedeEnCatalogo.js";
describe("horariosConLosDeseados", () => {
    const deseados = [
        { sedeId: 3, startTime: "08:00", endTime: "16:00" },
        { sedeId: 4, startTime: "09:00", endTime: "15:00" },
    ];
    it("agrega las sedes que faltan", () => {
        assert.deepEqual(horariosConLosDeseados([], deseados), deseados);
    });
    it("idempotente: ya cargado devuelve null", () => {
        assert.equal(horariosConLosDeseados(deseados, deseados), null);
    });
    it("corrige el horario de una sede y deja las demás como estaban", () => {
        const actuales = [{ sedeId: 3, startTime: "07:00", endTime: "15:00" }, { sedeId: 9, startTime: "10:00", endTime: "12:00" }];
        assert.deepEqual(horariosConLosDeseados(actuales, deseados), [
            { sedeId: 3, startTime: "08:00", endTime: "16:00" },
            { sedeId: 9, startTime: "10:00", endTime: "12:00" },
            { sedeId: 4, startTime: "09:00", endTime: "15:00" },
        ]);
    });
});
describe("horariosConLosDeseados con varias filas por sede (días)", () => {
    const deseados = [{ sedeId: 3, startTime: "08:00", endTime: "16:00" }];
    it("corrige TODAS las filas de la sede y les deja sus días", () => {
        const actuales = [
            { sedeId: 3, startTime: "07:00", endTime: "15:00", dias: [1, 2, 3, 4, 5] },
            { sedeId: 3, startTime: "09:00", endTime: "13:00", dias: [6] },
            { sedeId: 4, startTime: "09:00", endTime: "15:00" },
        ];
        assert.deepEqual(horariosConLosDeseados(actuales, deseados), [
            { sedeId: 3, startTime: "08:00", endTime: "16:00", dias: [1, 2, 3, 4, 5] },
            { sedeId: 3, startTime: "08:00", endTime: "16:00", dias: [6] },
            { sedeId: 4, startTime: "09:00", endTime: "15:00" },
        ]);
    });
    it("idempotente con dos filas ya corregidas; corrige la segunda aunque la primera esté bien", () => {
        const bien = [
            { sedeId: 3, startTime: "08:00", endTime: "16:00", dias: [1, 2, 3, 4, 5] },
            { sedeId: 3, startTime: "08:00", endTime: "16:00", dias: [6] },
        ];
        assert.equal(horariosConLosDeseados(bien, deseados), null);
        const segundaMal = [bien[0], { ...bien[1], startTime: "09:00" }];
        assert.deepEqual(horariosConLosDeseados(segundaMal, deseados), bien);
    });
});
describe("cubreLaSede", () => {
    const huidobro = { horario: { tipo: "rango", desde: "08:00", hasta: "22:00" }, dias: null };
    const manana = { _id: "m", name: "Mañana", startTime: "06:00", endTime: "12:00", days: [] };
    const tarde = { _id: "t", name: "Tarde", startTime: "12:00", endTime: "18:00", days: [] };
    const conSede = (t, startTime, endTime) => ({ ...t, horariosPorSede: [{ sedeId: 3, startTime, endTime }] });
    const proyecto = (extra = {}) => ({ areasConfig: [{ areaId: "a", shiftIds: ["m", "t"] }], metadata: { sedeIds: [3], ...extra } });
    it("sin horario por sede queda el hueco 18–22; con el de la sede cubre", () => {
        const antes = new Map([["m", manana], ["t", tarde]]);
        const despues = new Map([["m", conSede(manana, "08:00", "16:00")], ["t", conSede(tarde, "14:00", "22:00")]]);
        assert.equal(cubreLaSede(proyecto(), 3, huidobro, antes), false);
        assert.equal(cubreLaSede(proyecto(), 3, huidobro, despues), true);
    });
    it("el override del proyecto le gana al de la sede", () => {
        const despues = new Map([["m", conSede(manana, "08:00", "16:00")], ["t", conSede(tarde, "14:00", "22:00")]]);
        const p = proyecto({ horariosPorSede: [{ sedeId: 3, shiftId: "t", startTime: "14:00", endTime: "20:00" }] });
        assert.equal(cubreLaSede(p, 3, huidobro, despues), false);
    });
    it("sin filas en la sede: null", () => {
        assert.equal(cubreLaSede(proyecto(), 4, huidobro, new Map([["m", manana]])), null);
    });
});
