import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { esFranco, esFrancoRotativo, personasDelParte, queGenera, semanaDe } from "./generacion.js";
const config = { tiposDeFeriadoQueGeneran: ["Nacional", "Feriado Puente", "No laborable", "Convencional"], generaPorFranco: true, diasPorFeriado: 1, diasPorFranco: 1 };
const fijoLunAVie = { diasSemana: [1, 2, 3, 4, 5], rotativo: false, fechasTrabajadas: [] };
describe("compensatorios: quién trabajó y quién tomó según el parte", () => {
    it("presentes, reemplazos y ausentes por compensatorio", () => {
        const r = personasDelParte([
            { employeeId: "a", status: "present" },
            { employeeId: "b", status: "absent", absenceReason: "Enfermedad", replacementId: "c" },
            { employeeId: "d", status: "absent", absenceReason: "Compensatorios" },
            { employeeId: "e", status: "absent", absenceReason: "Cambios de Turno", replacementId: "f" },
        ]);
        assert.deepEqual([...r.trabajaron.keys()].sort(), ["a", "c", "f"]);
        assert.equal(r.trabajaron.get("f").enroque, true);
        assert.deepEqual([...r.tomaron], ["d"]);
    });
    it("quien trabajó en otra fila del mismo parte no toma compensatorio", () => {
        const r = personasDelParte([
            { employeeId: "a", status: "absent", absenceReason: "Compensatorio" },
            { employeeId: "a", status: "present" },
        ]);
        assert.equal(r.tomaron.size, 0);
    });
});
describe("compensatorios: qué genera", () => {
    it("feriado nacional trabajado", () => {
        assert.deepEqual(queGenera("2026-12-08", { nombre: "Inmaculada", tipo: "Nacional" }, [fijoLunAVie], false, config), { tipo: "HOLIDAY_WORKED", cantidad: 1, feriado: { nombre: "Inmaculada", tipo: "Nacional" } });
    });
    it("12 de agosto y no laborable", () => {
        assert.equal(queGenera("2026-08-12", { nombre: "Día de la TV", tipo: "Convencional" }, [], false, config).tipo, "TV_WORKER_DAY");
        assert.equal(queGenera("2027-03-25", { nombre: "Jueves Santo", tipo: "No laborable" }, [], false, config).tipo, "NON_WORKING_DAY");
    });
    it("un tipo de feriado que no genera", () => {
        assert.equal(queGenera("2026-12-09", { nombre: "Provincial", tipo: "Provincial" }, [fijoLunAVie], false, config), null);
    });
    it("franco: sábado de quien trabaja de lunes a viernes", () => {
        assert.equal(queGenera("2026-12-12", null, [fijoLunAVie], false, config).tipo, "REST_DAY_WORKED");
        assert.equal(queGenera("2026-12-11", null, [fijoLunAVie], false, config), null);
    });
    it("enroque no genera por franco, pero sí por feriado", () => {
        assert.equal(queGenera("2026-12-12", null, [fijoLunAVie], true, config), null);
        assert.equal(queGenera("2026-12-08", { nombre: "Inmaculada", tipo: "Nacional" }, [fijoLunAVie], true, config).tipo, "HOLIDAY_WORKED");
    });
    it("rotativos, días sueltos y sin días no generan por franco", () => {
        assert.equal(esFranco("2026-12-12", [{ diasSemana: [1, 2, 3, 4, 5, 6], rotativo: true, fechasTrabajadas: [] }]), false);
        assert.equal(esFranco("2026-12-12", [{ diasSemana: [5], rotativo: false, fechasTrabajadas: ["2026-12-11"] }]), false);
        assert.equal(esFranco("2026-12-12", [{ diasSemana: [], rotativo: false, fechasTrabajadas: [] }]), false);
        assert.equal(esFranco("2026-12-12", []), false);
    });
    it("con dos contratos, es franco sólo si ninguno trabaja ese día", () => {
        assert.equal(esFranco("2026-12-12", [fijoLunAVie, { diasSemana: [6], rotativo: false, fechasTrabajadas: [] }]), false);
    });
    it("sin franco en la configuración", () => {
        assert.equal(queGenera("2026-12-12", null, [fijoLunAVie], false, { ...config, generaPorFranco: false }), null);
    });
});
describe("compensatorios: franco de un rotativo (por cantidad semanal)", () => {
    // 5 días por semana, rotando de lunes a sábado. La semana del 07/12/2026 (lunes) al 13/12 (domingo).
    const rot5 = { diasSemana: [1, 2, 3, 4, 5, 6], diasPorSemana: 5, rotativo: true, fechasTrabajadas: [] };
    const semana = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"];
    it("la semana va de lunes a domingo", () => {
        assert.deepEqual(semanaDe("2026-12-13"), ["2026-12-07", "2026-12-13"]);
        assert.deepEqual(semanaDe("2026-12-07"), ["2026-12-07", "2026-12-13"]);
    });
    it("hasta sus días por semana no hay franco; el sexto (el último) sí", () => {
        assert.equal(esFrancoRotativo("2026-12-11", [rot5], semana), false);
        assert.equal(esFrancoRotativo("2026-12-12", [rot5], semana), true);
        assert.equal(esFrancoRotativo("2026-12-12", [rot5], semana.slice(1)), false);
    });
    it("un día fuera de la rotación es franco siempre y no cuenta para el tope", () => {
        assert.equal(esFrancoRotativo("2026-12-13", [rot5], ["2026-12-07", "2026-12-13"]), true);
        assert.equal(esFrancoRotativo("2026-12-11", [rot5], [...semana.slice(1, 5), "2026-12-13"]), false);
    });
    it("lo de otra semana no cuenta", () => {
        assert.equal(esFrancoRotativo("2026-12-07", [rot5], ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]), false);
    });
    it("sin días por semana, por días sueltos o mezclado con un fijo: no se calcula", () => {
        assert.equal(esFrancoRotativo("2026-12-12", [{ ...rot5, diasPorSemana: null }], semana), false);
        assert.equal(esFrancoRotativo("2026-12-12", [{ ...rot5, fechasTrabajadas: ["2026-12-12"] }], semana), false);
        assert.equal(esFrancoRotativo("2026-12-12", [rot5, fijoLunAVie], semana), false);
    });
    it("queGenera: el sexto día genera franco; con enroque, no", () => {
        assert.equal(queGenera("2026-12-12", null, [rot5], false, config, semana)?.tipo, "REST_DAY_WORKED");
        assert.equal(queGenera("2026-12-12", null, [rot5], true, config, semana), null);
        assert.equal(queGenera("2026-12-11", null, [rot5], false, config, semana), null);
    });
});
