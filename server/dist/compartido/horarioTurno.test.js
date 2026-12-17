/**
 *   npx tsx --test src/compartido/horarioTurno.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { horarioDelTurno, fijarGruposEnSede, errorDeFilasSuperpuestas, diaDeLaSemana, mismaSemana, conHorarioDelProyecto, textoHorarioTurno, duracionMinutos, textoDuracion, fijarHorarioEnSede, horariosPorSedeDe, proyectosQueUsanElTurno, horarioDelCatalogo, horariosDeSedeDelTurno } from "./horarioTurno.js";
/** Sólo hora y origen (los días y grupos se prueban aparte). */
const hc = (h) => ({ startTime: h.startTime, endTime: h.endTime, origen: h.origen });
const MANANA = { _id: "M", startTime: "06:00", endTime: "12:00" };
const TARDE = { _id: "T", startTime: "12:00", endTime: "18:00" };
// Proyecto con La corte (5, principal) y Huidobro (3): Mañana en Huidobro va 08–16.
const proyecto = { metadata: { sedeIds: [5, 3], sedeId: 5, horariosPorSede: [{ sedeId: 3, shiftId: "M", startTime: "08:00", endTime: "16:00" }] } };
describe("horarioDelTurno (04/12/2026)", () => {
    it("con override para (sede, turno) manda el del proyecto", () => {
        assert.deepEqual(hc(horarioDelTurno(proyecto, 3, MANANA)), { startTime: "08:00", endTime: "16:00", origen: "proyecto" });
    });
    it("en otra sede, o para otro turno, el del catálogo", () => {
        assert.deepEqual(hc(horarioDelTurno(proyecto, 5, MANANA)), { startTime: "06:00", endTime: "12:00", origen: "catalogo" });
        assert.deepEqual(hc(horarioDelTurno(proyecto, 3, TARDE)), { startTime: "12:00", endTime: "18:00", origen: "catalogo" });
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
        assert.deepEqual(hc(horarioDelTurno(proyecto, 5, "M")), { startTime: "", endTime: "", origen: "catalogo" });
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
describe("horario por sede en el catálogo (proyecto → sede → por defecto)", () => {
    const MANANA = "64b000000000000000000001";
    const manana = { _id: MANANA, startTime: "06:00", endTime: "12:00", horariosPorSede: [{ sedeId: 3, startTime: "08:00", endTime: "16:00" }, { sedeId: 4, startTime: "09:00", endTime: "15:00" }] };
    const sinOverride = { metadata: { sedeIds: [3, 1] } };
    const conOverride = { metadata: { sedeIds: [3], horariosPorSede: [{ sedeId: 3, shiftId: MANANA, startTime: "07:00", endTime: "15:00" }] } };
    it("sin override del proyecto: el de la sede del catálogo, origen «sede»", () => {
        assert.deepEqual(hc(horarioDelTurno(sinOverride, 3, manana)), { startTime: "08:00", endTime: "16:00", origen: "sede" });
        // Sin sede → la principal del proyecto (3).
        assert.deepEqual(hc(horarioDelTurno(sinOverride, null, manana)), { startTime: "08:00", endTime: "16:00", origen: "sede" });
    });
    it("la sede sin horario propio en el catálogo usa el por defecto, origen «catalogo»", () => {
        assert.deepEqual(hc(horarioDelTurno(sinOverride, 1, manana)), { startTime: "06:00", endTime: "12:00", origen: "catalogo" });
    });
    it("el override del proyecto le gana al de la sede", () => {
        assert.deepEqual(hc(horarioDelTurno(conOverride, 3, manana)), { startTime: "07:00", endTime: "15:00", origen: "proyecto" });
    });
    it("horarioDelCatalogo ignora el proyecto; filas rotas no cuentan y, repetidas sin días, vale la primera", () => {
        assert.equal(horarioDelCatalogo(manana, 4).startTime, "09:00");
        const raro = { startTime: "06:00", endTime: "12:00", horariosPorSede: [{ sedeId: 3, startTime: "8", endTime: "16:00" }, { sedeId: 4, startTime: "10:00", endTime: "14:00" }, { sedeId: 4, startTime: "11:00", endTime: "15:00" }] };
        assert.equal(horariosDeSedeDelTurno(raro).length, 2);
        assert.equal(horarioDelCatalogo(raro, 4).startTime, "10:00");
        assert.equal(horarioDelCatalogo(raro, 3).origen, "catalogo");
    });
    it("el texto dice de dónde sale", () => {
        assert.equal(textoHorarioTurno(horarioDelTurno(sinOverride, 3, manana)), "08:00–16:00 · de la sede");
        assert.equal(textoHorarioTurno(horarioDelTurno(sinOverride, 1, manana)), "06:00–12:00");
        assert.equal(textoHorarioTurno(horarioDelTurno(conOverride, 3, manana)), "07:00–15:00 · de este proyecto");
    });
    it("aviso del ABM: el horario de Huidobro alcanza a los proyectos de Huidobro sin override; el por defecto, a los que no tienen ni override ni sede", () => {
        const proyectos = [
            { _id: "p1", name: "Huidobro sin override", metadata: { sedeIds: [3] }, areasConfig: [{ shiftIds: [MANANA] }] },
            { _id: "p2", name: "Huidobro con override", ...conOverride, areasConfig: [{ shiftIds: [MANANA] }] },
            { _id: "p3", name: "La corte", metadata: { sedeIds: [1] }, areasConfig: [{ shiftIds: [MANANA] }] },
        ];
        assert.deepEqual(proyectosQueUsanElTurno(proyectos, manana, { motivo: "horarioSede", sedes: [3] }).map((u) => u.nombre), ["Huidobro sin override"]);
        assert.deepEqual(proyectosQueUsanElTurno(proyectos, manana, { motivo: "horario" }).map((u) => u.nombre), ["La corte"]);
    });
});
describe("días por sede y proyecto (divisor de turnos)", () => {
    const manana = { _id: "M", startTime: "06:00", endTime: "12:00", days: [0, 1, 2, 3, 4, 5, 6] };
    // Lu–Vi 08:00–12:40, Sá 09:00–15:00, domingo no.
    const p = {
        metadata: {
            sedeIds: [3],
            horariosPorSede: [
                { sedeId: 3, shiftId: "M", startTime: "08:00", endTime: "12:40", dias: [1, 2, 3, 4, 5] },
                { sedeId: 3, shiftId: "M", startTime: "09:00", endTime: "15:00", dias: [6] },
            ],
        },
    };
    it("cada día tiene su horario; el domingo no se trabaja", () => {
        const h = horarioDelTurno(p, 3, manana);
        assert.deepEqual(h.dias, [1, 2, 3, 4, 5, 6]);
        assert.deepEqual(h.grupos, [
            { dias: [1, 2, 3, 4, 5], startTime: "08:00", endTime: "12:40" },
            { dias: [6], startTime: "09:00", endTime: "15:00" },
        ]);
        assert.equal(h.startTime, "08:00", "sin día: el grupo con más días");
        assert.equal(horarioDelTurno(p, 3, manana, 6).startTime, "09:00");
        assert.equal(horarioDelTurno(p, 3, manana, 0).startTime, "08:00", "día que no se trabaja: el principal");
    });
    it("una fila sin días cubre los días del turno que nadie más nombra", () => {
        const q = { metadata: { sedeIds: [3], horariosPorSede: [{ sedeId: 3, shiftId: "M", startTime: "08:00", endTime: "16:00" }, { sedeId: 3, shiftId: "M", startTime: "09:00", endTime: "13:00", dias: [6] }] } };
        const h = horarioDelTurno(q, 3, { ...manana, days: [1, 2, 3, 4, 5, 6] });
        assert.deepEqual(h.dias, [1, 2, 3, 4, 5, 6]);
        assert.equal(horarioDelTurno(q, 3, manana, 6).endTime, "13:00");
    });
    it("una sola fila con días restringe el turno a esos días", () => {
        const q = { metadata: { sedeIds: [3], horariosPorSede: [{ sedeId: 3, shiftId: "M", startTime: "14:00", endTime: "22:00", dias: [1, 2, 3, 4, 5] }] } };
        assert.deepEqual(horarioDelTurno(q, 3, manana).dias, [1, 2, 3, 4, 5]);
        assert.deepEqual(conHorarioDelProyecto(manana, q, 3).days, [1, 2, 3, 4, 5]);
    });
    it("el texto lista los grupos", () => {
        assert.equal(textoHorarioTurno(horarioDelTurno(p, 3, manana)), "lun–vie 08:00–12:40 · sáb 09:00–15:00 · de este proyecto");
        assert.equal(textoHorarioTurno(conHorarioDelProyecto(manana, p, 3), " a "), "lun–vie 08:00 a 12:40 · sáb 09:00 a 15:00 · de este proyecto");
    });
    it("los días también valen en el horario por sede del catálogo", () => {
        const t = { ...manana, horariosPorSede: [{ sedeId: 4, startTime: "09:00", endTime: "15:00", dias: [1, 2, 3, 4, 5] }] };
        const h = horarioDelCatalogo(t, 4);
        assert.equal(h.origen, "sede");
        assert.deepEqual(h.dias, [1, 2, 3, 4, 5]);
    });
    it("fijarHorarioEnSede conserva los días de una fila única; fijarGruposEnSede reemplaza todas", () => {
        const una = [{ sedeId: 3, shiftId: "M", startTime: "08:00", endTime: "16:00", dias: [1, 2, 3, 4, 5] }];
        assert.deepEqual(fijarHorarioEnSede(una, 3, "M", { startTime: "07:00", endTime: "15:00" }), [{ sedeId: 3, shiftId: "M", startTime: "07:00", endTime: "15:00", dias: [1, 2, 3, 4, 5] }]);
        const dos = fijarGruposEnSede(una, 3, "M", [{ startTime: "08:00", endTime: "12:40", dias: [1, 2, 3, 4, 5] }, { startTime: "09:00", endTime: "15:00", dias: [6] }]);
        assert.equal(dos.length, 2);
        assert.deepEqual(fijarGruposEnSede(dos, 3, "M", null), []);
    });
    it("filas superpuestas del mismo (sede, turno) son error", () => {
        assert.equal(errorDeFilasSuperpuestas([{ clave: "3/M", dias: [1, 2] }, { clave: "3/M", dias: [6] }, { clave: "3/T" }]), null);
        assert.match(errorDeFilasSuperpuestas([{ clave: "3/M", dias: [1, 2] }, { clave: "3/M", dias: [2] }]), /mismo día/);
        assert.match(errorDeFilasSuperpuestas([{ clave: "3/M" }, { clave: "3/M" }]), /sin días/);
    });
    it("diaDeLaSemana y mismaSemana", () => {
        assert.equal(diaDeLaSemana("2026-11-23"), 1);
        assert.equal(diaDeLaSemana("2026-11-29T03:00:00.000Z"), 0);
        assert.equal(diaDeLaSemana("x"), null);
        const catalogo = horarioDelCatalogo(manana, 3);
        assert.equal(mismaSemana(catalogo, horarioDelTurno({ metadata: { sedeIds: [3], horariosPorSede: [{ sedeId: 3, shiftId: "M", startTime: "06:00", endTime: "12:00" }] } }, 3, manana)), true);
        assert.equal(mismaSemana(catalogo, horarioDelTurno(p, 3, manana)), false);
    });
});
describe("diasSede: los días los dicta la sede (04/12/2026)", () => {
    // Noche vale en todas las sedes: `days` derivado = la unión (todos los días). Huidobro abre sólo Lu–Vi.
    const NOCHE = { _id: "N", startTime: "18:00", endTime: "00:00", days: [0, 1, 2, 3, 4, 5, 6] };
    it("sin diasSede, lo de siempre: la unión", () => {
        assert.deepEqual(horarioDelCatalogo(NOCHE, 3).dias, [0, 1, 2, 3, 4, 5, 6]);
    });
    it("con diasSede, el catálogo se recorta a los días de la sede", () => {
        const h = horarioDelCatalogo(NOCHE, 3, null, [1, 2, 3, 4, 5]);
        assert.deepEqual(h.dias, [1, 2, 3, 4, 5]);
        assert.equal(h.origen, "catalogo");
        assert.deepEqual(h.grupos, [{ dias: [1, 2, 3, 4, 5], startTime: "18:00", endTime: "00:00" }]);
    });
    it("también recorta el horario de sede del catálogo y el override del proyecto", () => {
        const conSede = { ...NOCHE, horariosPorSede: [{ sedeId: 3, startTime: "17:00", endTime: "23:00", dias: [1, 2, 3, 4, 5, 6] }] };
        assert.deepEqual(horarioDelTurno(null, 3, conSede, null, [1, 2, 3]).dias, [1, 2, 3]);
        const p = { metadata: { sedeIds: [3], horariosPorSede: [{ sedeId: 3, shiftId: "N", startTime: "20:00", endTime: "02:00" }] } };
        const h = horarioDelTurno(p, 3, NOCHE, null, [5, 6]);
        assert.deepEqual([h.origen, h.dias, h.startTime], ["proyecto", [5, 6], "20:00"]);
    });
    it("un día que la sede no abre no tiene horario: cae al grupo más grande", () => {
        assert.equal(horarioDelTurno(null, 3, NOCHE, 0, [1, 2, 3, 4, 5]).startTime, "18:00");
        assert.deepEqual(horarioDelTurno(null, 3, NOCHE, 0, [1, 2, 3, 4, 5]).dias, [1, 2, 3, 4, 5]);
    });
    it("diasSede vacío o nulo no recorta nada", () => {
        assert.deepEqual(horarioDelCatalogo(NOCHE, 3, null, []).dias, [0, 1, 2, 3, 4, 5, 6]);
        assert.deepEqual(horarioDelCatalogo(NOCHE, 3, null, null).dias, [0, 1, 2, 3, 4, 5, 6]);
    });
    it("conHorarioDelProyecto: con diasSede, `days` son los que resultan aunque el origen sea el catálogo", () => {
        assert.deepEqual(conHorarioDelProyecto(NOCHE, null, 3, null, [1, 2, 3, 4, 5]).days, [1, 2, 3, 4, 5]);
        assert.deepEqual(conHorarioDelProyecto(NOCHE, null, 3).days, [0, 1, 2, 3, 4, 5, 6]);
    });
});
