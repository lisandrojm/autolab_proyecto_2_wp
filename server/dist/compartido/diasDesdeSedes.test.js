/**
 *   npx tsx --test src/compartido/diasDesdeSedes.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { sedesConDias, diasDeLaSede, diasDelTurnoSegunSedes, filasConDiasDeSede, cambiosDeDias, TODOS_LOS_DIAS } from "./diasDesdeSedes.js";
// Huidobro (3) abre Lu–Sá, Tronador (4) Lu–Vi, La Corte (5) sin días (= todos), Remoto (9) sin días.
const CATALOGO = sedesConDias([
    { data: { id: 3, nombre: "Huidobro", dias: [6, 1, 2, 3, 4, 5, 5] } },
    { data: { id: 4, nombre: "Tronador", dias: [1, 2, 3, 4, 5] } },
    { data: { id: 5, nombre: "La Corte" } },
    { data: { id: "9", nombre: "Remoto", dias: [] } },
    { data: { nombre: "rota, sin id" } },
]);
describe("sedesConDias", () => {
    it("toma id y días, normalizados; ignora las sedes sin id", () => {
        assert.deepEqual(CATALOGO, [
            { id: 3, dias: [1, 2, 3, 4, 5, 6] },
            { id: 4, dias: [1, 2, 3, 4, 5] },
            { id: 5, dias: null },
            { id: 9, dias: null },
        ]);
        assert.deepEqual(sedesConDias(null), []);
    });
    it("diasDeLaSede: los de la sede, null sin días o si no existe", () => {
        assert.deepEqual(diasDeLaSede(4, CATALOGO), [1, 2, 3, 4, 5]);
        assert.deepEqual(diasDeLaSede("3", CATALOGO), [1, 2, 3, 4, 5, 6]);
        assert.equal(diasDeLaSede(5, CATALOGO), null);
        assert.equal(diasDeLaSede(77, CATALOGO), null);
    });
});
describe("diasDelTurnoSegunSedes", () => {
    it("una sede: sus días", () => {
        assert.deepEqual(diasDelTurnoSegunSedes([4], CATALOGO), [1, 2, 3, 4, 5]);
    });
    it("varias sedes: la unión", () => {
        assert.deepEqual(diasDelTurnoSegunSedes([4, 3], CATALOGO), [1, 2, 3, 4, 5, 6]);
    });
    it("una sede sin días abre todos los días, y manda en la unión", () => {
        assert.deepEqual(diasDelTurnoSegunSedes([4, 5], CATALOGO), TODOS_LOS_DIAS);
    });
    it("sin sedes (vale en todas) es la unión de todo el catálogo", () => {
        assert.deepEqual(diasDelTurnoSegunSedes([], CATALOGO), TODOS_LOS_DIAS);
        assert.deepEqual(diasDelTurnoSegunSedes(undefined, [{ id: 3, dias: [1, 2] }, { id: 4, dias: [2, 3] }]), [1, 2, 3]);
    });
    it("catálogo vacío, o una sede que no está en el catálogo: todos (no se inventa una restricción)", () => {
        assert.deepEqual(diasDelTurnoSegunSedes([4], []), TODOS_LOS_DIAS);
        assert.deepEqual(diasDelTurnoSegunSedes([4, 77], CATALOGO), TODOS_LOS_DIAS);
    });
    it("devuelve una lista nueva cada vez", () => {
        const a = diasDelTurnoSegunSedes([], []);
        a.push(99);
        assert.deepEqual(TODOS_LOS_DIAS, [0, 1, 2, 3, 4, 5, 6]);
    });
});
describe("filasConDiasDeSede", () => {
    it("cada fila toma los días de su sede; sin días si la sede no tiene", () => {
        const filas = filasConDiasDeSede([
            { sedeId: 3, startTime: "08:00", endTime: "16:00", dias: [0] },
            { sedeId: "4", startTime: "09:00", endTime: "15:00" },
            { sedeId: 5, startTime: "10:00", endTime: "18:00", dias: [1, 2] },
        ], CATALOGO);
        assert.deepEqual(filas, [
            { sedeId: 3, startTime: "08:00", endTime: "16:00", dias: [1, 2, 3, 4, 5, 6] },
            { sedeId: 4, startTime: "09:00", endTime: "15:00", dias: [1, 2, 3, 4, 5] },
            { sedeId: 5, startTime: "10:00", endTime: "18:00" },
        ]);
    });
    it("si una sede tenía varias filas (días a mano), queda la primera; las filas sin sede se van", () => {
        const filas = filasConDiasDeSede([
            { sedeId: 3, startTime: "08:00", endTime: "16:00", dias: [1, 2, 3, 4, 5] },
            { sedeId: 3, startTime: "09:00", endTime: "13:00", dias: [6] },
            { sedeId: 0, startTime: "09:00", endTime: "13:00" },
        ], CATALOGO);
        assert.deepEqual(filas, [{ sedeId: 3, startTime: "08:00", endTime: "16:00", dias: [1, 2, 3, 4, 5, 6] }]);
    });
});
describe("cambiosDeDias", () => {
    it("null si el turno ya sigue a sus sedes", () => {
        const turno = { sedeIds: [3, 4], days: [6, 5, 4, 3, 2, 1], horariosPorSede: [{ sedeId: 4, startTime: "09:00", endTime: "15:00", dias: [1, 2, 3, 4, 5] }] };
        assert.equal(cambiosDeDias(turno, CATALOGO), null);
    });
    it("devuelve días y filas nuevos cuando difieren", () => {
        const turno = { sedeIds: [4], days: [1, 2, 3, 4, 5, 6, 0], horariosPorSede: [{ sedeId: 4, startTime: "09:00", endTime: "15:00" }] };
        assert.deepEqual(cambiosDeDias(turno, CATALOGO), {
            days: [1, 2, 3, 4, 5],
            horariosPorSede: [{ sedeId: 4, startTime: "09:00", endTime: "15:00", dias: [1, 2, 3, 4, 5] }],
        });
    });
    it("un turno sin filas y sin días cargados pasa a todos los días (sin filas)", () => {
        assert.deepEqual(cambiosDeDias({ sedeIds: [], days: [1, 2, 3, 4, 5] }, CATALOGO), { days: TODOS_LOS_DIAS, horariosPorSede: [] });
    });
    it("una sede que pierde sus días: la fila queda sin días", () => {
        const turno = { sedeIds: [5], days: [0, 1, 2, 3, 4, 5, 6], horariosPorSede: [{ sedeId: 5, startTime: "09:00", endTime: "15:00", dias: [1, 2] }] };
        assert.deepEqual(cambiosDeDias(turno, CATALOGO)?.horariosPorSede, [{ sedeId: 5, startTime: "09:00", endTime: "15:00" }]);
    });
});
