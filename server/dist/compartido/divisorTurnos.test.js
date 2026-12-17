/**
 *   npx tsx --test src/compartido/divisorTurnos.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ventanaDeSede, cortesIguales, tramosDeCortes, moverCorte, estadoInicial, asignarDias, copiarADia, erroresDelReparto, resultadoDelReparto } from "./divisorTurnos.js";
const HUIDOBRO = { tipo: "rango", desde: "08:00", hasta: "22:00" };
const v = ventanaDeSede(HUIDOBRO);
const TODOS = [0, 1, 2, 3, 4, 5, 6];
const M = { _id: "M", name: "Mañana", startTime: "06:00", endTime: "12:00", days: TODOS };
const T = { _id: "T", name: "Tarde", startTime: "12:00", endTime: "18:00", days: TODOS };
const N = { _id: "N", name: "Noche", startTime: "18:00", endTime: "00:00", days: TODOS };
describe("ventana y cortes", () => {
    it("14 h en 3, en horas en punto: 08–13, 13–17, 17–22", () => {
        assert.deepEqual(v, { inicio: 480, largo: 840 });
        const c = cortesIguales(v.largo, 3, 0, v.inicio);
        assert.deepEqual(tramosDeCortes(v, c, 0), [
            { desde: "08:00", hasta: "13:00" },
            { desde: "13:00", hasta: "17:00" },
            { desde: "17:00", hasta: "22:00" },
        ]);
    });
    it("apertura en media hora: los cortes caen en la hora del reloj", () => {
        const w = ventanaDeSede({ tipo: "rango", desde: "08:30", hasta: "20:30" });
        assert.deepEqual(tramosDeCortes(w, cortesIguales(w.largo, 2, 0, w.inicio), 0), [
            { desde: "08:30", hasta: "15:00" },
            { desde: "15:00", hasta: "20:30" },
        ]);
    });
    it("con pisada de 2 h en 2: 08–16 y 14–22", () => {
        assert.deepEqual(tramosDeCortes(v, cortesIguales(v.largo, 2, 120, v.inicio), 120), [
            { desde: "08:00", hasta: "16:00" },
            { desde: "14:00", hasta: "22:00" },
        ]);
    });
    it("24 hs: de 06:00 a 06:00; sin horario, null", () => {
        assert.deepEqual(tramosDeCortes(ventanaDeSede({ tipo: "24hs" }), cortesIguales(1440, 4, 0), 0).map((t) => t.desde), ["06:00", "12:00", "18:00", "00:00"]);
        assert.equal(ventanaDeSede(null), null);
    });
    it("pisada que no deja avanzar: []", () => {
        assert.deepEqual(cortesIguales(120, 4, 120), []);
    });
    it("mover un borde redondea a la hora y respeta el mínimo de 1 h", () => {
        const c = cortesIguales(v.largo, 3, 0, v.inicio);
        assert.deepEqual(c, [0, 300, 540]);
        assert.deepEqual(moverCorte(c, 1, 262, v.largo, v.inicio), [0, 240, 540]);
        assert.deepEqual(moverCorte(c, 1, 5, v.largo, v.inicio), [0, 60, 540]);
        assert.deepEqual(moverCorte(c, 2, 9999, v.largo, v.inicio), [0, 300, 780]);
        assert.deepEqual(moverCorte(c, 0, 100, v.largo), c, "el primero no se mueve");
    });
});
describe("grupos de días", () => {
    it("estado inicial sin turnos: los días de la sede en 3 iguales con los genéricos", () => {
        const g = estadoInicial(v, [1, 2, 3, 4, 5], [], { metadata: { sedeIds: [3] } }, 3, ["M", "T", "N"]);
        assert.equal(g.length, 1);
        assert.deepEqual(g[0].dias, [1, 2, 3, 4, 5]);
        assert.deepEqual(g[0].shiftIds, ["M", "T", "N"]);
        assert.equal(g[0].modo, "iguales");
    });
    it("estado inicial desde lo que ya tiene: Lu–Vi Mañana+Tarde pisadas, Sá sólo Mañana", () => {
        const p = {
            metadata: {
                sedeIds: [3],
                horariosPorSede: [
                    { sedeId: 3, shiftId: "M", startTime: "08:00", endTime: "16:00", dias: [1, 2, 3, 4, 5] },
                    { sedeId: 3, shiftId: "M", startTime: "09:00", endTime: "15:00", dias: [6] },
                    { sedeId: 3, shiftId: "T", startTime: "14:00", endTime: "22:00", dias: [1, 2, 3, 4, 5] },
                ],
            },
        };
        const g = estadoInicial(v, TODOS, [M, T], p, 3, []);
        assert.deepEqual(g.map((x) => [x.dias, x.shiftIds, x.cortes, x.pisada]), [
            [[1, 2, 3, 4, 5], ["M", "T"], [0, 360], 120],
            [[6], ["M"], [0], 0],
        ]);
    });
    it("estado inicial recorta a la ventana: Mañana 06–12 y Tarde 12–18 en 08–22", () => {
        const g = estadoInicial(v, TODOS, [M, T], { metadata: { sedeIds: [3] } }, 3, []);
        assert.deepEqual(g.map((x) => [x.dias, x.shiftIds, x.cortes]), [[TODOS, ["M", "T"], [0, 240]]]);
    });
    it("estado inicial sólo con los días de la sede: Mañana todos los días en una sede Lu–Vi arma Lu–Vi", () => {
        const g = estadoInicial(v, [1, 2, 3, 4, 5], [M, T], { metadata: { sedeIds: [3] } }, 3, []);
        assert.deepEqual(g.map((x) => x.dias), [[1, 2, 3, 4, 5]]);
    });
    it("estado inicial con horarios no redondos: la pisada queda en horas enteras", () => {
        const p = { metadata: { sedeIds: [3], horariosPorSede: [{ sedeId: 3, shiftId: "M", startTime: "08:00", endTime: "14:00" }, { sedeId: 3, shiftId: "T", startTime: "12:25", endTime: "22:00" }] } };
        assert.equal(estadoInicial(v, TODOS, [M, T], p, 3, [])[0].pisada, 120);
    });
    it("un día está en un solo grupo; copiar a sábado crea un grupo nuevo", () => {
        const base = estadoInicial(v, TODOS, [], { metadata: {} }, 3, ["M", "T", "N"]);
        const lv = asignarDias(base, 0, [1, 2, 3, 4, 5]);
        assert.deepEqual(lv.grupos.map((g) => g.dias), [[1, 2, 3, 4, 5]]);
        const sa = copiarADia(lv.grupos, 0, 6);
        assert.deepEqual(sa.grupos.map((g) => g.dias), [[1, 2, 3, 4, 5], [6]]);
        assert.equal(sa.activo, 1);
        const todos = asignarDias(sa.grupos, 1, TODOS);
        assert.deepEqual(todos.grupos.map((g) => g.dias), [TODOS]);
        assert.equal(todos.activo, 0);
    });
    it("errores: turno repetido, tramo sin turno, pisada imposible", () => {
        assert.equal(erroresDelReparto([{ dias: [1], shiftIds: ["M", "M"], cortes: [0, 300], pisada: 0, modo: "medida" }]).length, 1);
        assert.equal(erroresDelReparto([{ dias: [1], shiftIds: ["M", ""], cortes: [0, 300], pisada: 0, modo: "medida" }]).length, 1);
        assert.equal(erroresDelReparto([{ dias: [1], shiftIds: [], cortes: [], pisada: 0, modo: "iguales" }]).length, 1);
    });
});
describe("resultado del reparto", () => {
    it("Lu–Vi en 3 y Sá en 1: filas con días; la Tarde y la Noche sólo Lu–Vi", () => {
        const grupos = [
            { dias: [1, 2, 3, 4, 5], shiftIds: ["M", "T", "N"], cortes: cortesIguales(v.largo, 3, 0, v.inicio), pisada: 0, modo: "iguales" },
            { dias: [6], shiftIds: ["M"], cortes: [0], pisada: 0, modo: "iguales" },
        ];
        const r = resultadoDelReparto(v, grupos, [M, T, N], 3);
        assert.deepEqual(r.shiftIds, ["M", "T", "N"]);
        assert.deepEqual(r.filasPorTurno.get("M"), [
            { startTime: "08:00", endTime: "13:00", dias: [1, 2, 3, 4, 5] },
            { startTime: "08:00", endTime: "22:00", dias: [6] },
        ]);
        assert.deepEqual(r.filasPorTurno.get("T"), [{ startTime: "13:00", endTime: "17:00", dias: [1, 2, 3, 4, 5] }]);
    });
    it("todos los días con un mismo horario: fila sin días", () => {
        const r = resultadoDelReparto(v, [{ dias: TODOS, shiftIds: ["M", "T"], cortes: cortesIguales(v.largo, 2, 120), pisada: 120, modo: "iguales" }], [M, T], 3);
        assert.deepEqual(r.filasPorTurno.get("M"), [{ startTime: "08:00", endTime: "16:00" }]);
    });
    it("igual a lo que ya da el catálogo (horario de la sede): null, sin override", () => {
        const mSede = { ...M, horariosPorSede: [{ sedeId: 3, startTime: "08:00", endTime: "16:00" }] };
        const r = resultadoDelReparto(v, [{ dias: TODOS, shiftIds: ["M", "T"], cortes: cortesIguales(v.largo, 2, 120), pisada: 120, modo: "iguales" }], [mSede, T], 3);
        assert.equal(r.filasPorTurno.get("M"), null);
        assert.notEqual(r.filasPorTurno.get("T"), null);
    });
});
