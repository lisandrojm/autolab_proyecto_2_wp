/**
 *   npx tsx --test src/compartido/horarioTurno.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { horarioDelTurno, conHorarioDelProyecto, textoHorarioTurno, duracionMinutos, textoDuracion, fijarHorarioEnSede, horariosPorSedeDe, proyectosQueUsanElTurno } from "./horarioTurno.js";
const MANANA = { _id: "M", startTime: "06:00", endTime: "12:00" };
const TARDE = { _id: "T", startTime: "12:00", endTime: "18:00" };
// Proyecto con La corte (5, principal) y Huidobro (3): Mañana en Huidobro va 08–16.
const proyecto = { metadata: { sedeIds: [5, 3], sedeId: 5, horariosPorSede: [{ sedeId: 3, shiftId: "M", startTime: "08:00", endTime: "16:00" }] } };
describe("horarioDelTurno (04/12/2026)", () => {
    it("con override para (sede, turno) manda el del proyecto", () => {
        assert.deepEqual(horarioDelTurno(proyecto, 3, MANANA), { startTime: "08:00", endTime: "16:00", origen: "proyecto" });
    });
    it("en otra sede, o para otro turno, el del catálogo", () => {
        assert.deepEqual(horarioDelTurno(proyecto, 5, MANANA), { startTime: "06:00", endTime: "12:00", origen: "catalogo" });
        assert.deepEqual(horarioDelTurno(proyecto, 3, TARDE), { startTime: "12:00", endTime: "18:00", origen: "catalogo" });
    });
    it("sin sede usa la principal del proyecto", () => {
        const p = { metadata: { sedeIds: [3, 5], horariosPorSede: proyecto.metadata.horariosPorSede } };
        assert.equal(horarioDelTurno(p, null, MANANA).startTime, "08:00");
        assert.equal(horarioDelTurno(proyecto, null, MANANA).startTime, "06:00");
    });
    it("el shiftId del override puede venir como ObjectId/objeto y la sede como texto", () => {
        const p = { metadata: { sedeIds: [3], horariosPorSede: [{ sedeId: "3", shiftId: { _id: "M" }, startTime: "07:00", endTime: "15:00" }] } };
        assert.equal(horarioDelTurno(p, "3", MANANA).startTime, "07:00");
    });
    it("turno como id pelado: override si hay, vacío si no", () => {
        assert.equal(horarioDelTurno(proyecto, 3, "M").endTime, "16:00");
        assert.deepEqual(horarioDelTurno(proyecto, 5, "M"), { startTime: "", endTime: "", origen: "catalogo" });
    });
    it("sin proyecto o sin metadata, el catálogo; las filas rotas se ignoran", () => {
        assert.equal(horarioDelTurno(null, 3, MANANA).origen, "catalogo");
        const roto = { metadata: { sedeIds: [3], horariosPorSede: [{ sedeId: 3, shiftId: "M", startTime: "8", endTime: "16:00" }, { sedeId: 0, shiftId: "M", startTime: "08:00", endTime: "16:00" }] } };
        assert.equal(horarioDelTurno(roto, 3, MANANA).origen, "catalogo");
        assert.equal(horariosPorSedeDe(roto).length, 0);
    });
    it("conHorarioDelProyecto reemplaza el horario y deja el resto", () => {
        const t = conHorarioDelProyecto({ ...MANANA, name: "Mañana" }, proyecto, 3);
        assert.equal(t.name, "Mañana");
        assert.equal(t.startTime, "08:00");
        assert.equal(t.horarioOrigen, "proyecto");
    });
});
describe("textos y duración", () => {
    it("marca sutil cuando viene del proyecto", () => {
        assert.equal(textoHorarioTurno(horarioDelTurno(proyecto, 3, MANANA)), "08:00–16:00 · de este proyecto");
        assert.equal(textoHorarioTurno(horarioDelTurno(proyecto, 5, MANANA)), "06:00–12:00");
        assert.equal(textoHorarioTurno({ startTime: "", endTime: "" }), "");
    });
    it("duración, cruzando medianoche", () => {
        assert.equal(duracionMinutos("08:00", "16:00"), 480);
        assert.equal(duracionMinutos("22:00", "06:00"), 480);
        assert.equal(duracionMinutos("18:00", "00:00"), 360);
        assert.equal(duracionMinutos("00:00", "00:00"), 1440);
        assert.equal(textoDuracion("08:00", "16:00"), "8 h");
        assert.equal(textoDuracion("08:00", "15:30"), "7 h 30 min");
    });
});
describe("fijarHorarioEnSede", () => {
    it("agrega, reemplaza y borra sin tocar las otras filas", () => {
        let l = fijarHorarioEnSede([], 3, "T", { startTime: "14:00", endTime: "22:00" });
        l = fijarHorarioEnSede(l, 3, "M", { startTime: "08:00", endTime: "16:00" });
        l = fijarHorarioEnSede(l, 3, "M", { startTime: "09:00", endTime: "17:00" });
        assert.deepEqual(l.map((h) => `${h.sedeId}/${h.shiftId}/${h.startTime}`).sort(), ["3/M/09:00", "3/T/14:00"]);
        l = fijarHorarioEnSede(l, 3, "M", null);
        assert.deepEqual(l.map((h) => h.shiftId), ["T"]);
    });
    it("un horario inválido no se escribe", () => {
        assert.equal(fijarHorarioEnSede([], 3, "M", { startTime: "8:00", endTime: "16:00" }).length, 0);
    });
});
describe("proyectosQueUsanElTurno (aviso del ABM)", () => {
    const MANANA = "64b000000000000000000001";
    const TARDE = "64b000000000000000000002";
    const proyectos = [
        // Huidobro (3) principal, La corte (5): Mañana en las dos, con horario propio sólo en Huidobro.
        { _id: "p1", name: "Uno", metadata: { sedeIds: [3, 5], horariosPorSede: [{ sedeId: 3, shiftId: MANANA, startTime: "08:00", endTime: "16:00" }] }, areasConfig: [{ shiftIds: [MANANA] }, { shiftIds: [MANANA, TARDE], sedeId: 5 }] },
        // Sólo La corte, sin horarios propios.
        { _id: "p2", name: "Dos", metadata: { sedeIds: [5] }, areasConfig: [{ shiftIds: [MANANA] }] },
        { _id: "p3", name: "Tres", metadata: { sedeIds: [3] }, areasConfig: [{ shiftIds: [TARDE] }] },
    ];
    it("horario: sólo las sedes que siguen al catálogo (el horario propio no se mueve)", () => {
        assert.deepEqual(proyectosQueUsanElTurno(proyectos, MANANA, { motivo: "horario" }).map((u) => [u.nombre, u.sedes]), [
            ["Dos", [5]],
            ["Uno", [5]],
        ]);
    });
    it("sedes: las filas en una sede que deja de cubrir; lista vacía = todas, no toca a nadie", () => {
        assert.deepEqual(proyectosQueUsanElTurno(proyectos, MANANA, { motivo: "sedes", quedan: [3] }).map((u) => [u.nombre, u.sedes]), [
            ["Dos", [5]],
            ["Uno", [5]],
        ]);
        assert.deepEqual(proyectosQueUsanElTurno(proyectos, MANANA, { motivo: "sedes", quedan: [] }), []);
        assert.deepEqual(proyectosQueUsanElTurno(proyectos, TARDE, { motivo: "sedes", quedan: [5] }).map((u) => u.nombre), ["Tres"]);
    });
});
