import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { esFranco, francoPorContrato, personasDelParte, queGenera } from "./generacion.js";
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
describe("compensatorios: rotativos no generan solos (16/12/2026)", () => {
    const rot5 = { diasSemana: [1, 2, 3, 4, 5, 6], diasPorSemana: 5, rotativo: true, fechasTrabajadas: [] };
    it("ni el sexto día de la semana ni un día fuera de la rotación", () => {
        assert.equal(queGenera("2026-12-12", null, [rot5], false, config), null);
        assert.equal(queGenera("2026-12-13", null, [rot5], false, config), null);
    });
    it("el feriado sí", () => {
        assert.equal(queGenera("2026-12-08", { nombre: "X", tipo: "Nacional" }, [rot5], false, config)?.tipo, "HOLIDAY_WORKED");
    });
});
describe("compensatorios: contrato de franco (tipo «Es franco trabajado»)", () => {
    const rotativo5 = { diasSemana: [0, 1, 2, 3, 4, 5, 6], diasPorSemana: 5, rotativo: true, fechasTrabajadas: [] };
    const franco = { diasSemana: [], rotativo: false, fechasTrabajadas: [], esFrancoTrabajado: true };
    it("un día con contrato de franco es franco aunque esté dentro de la rotación", () => {
        // Miércoles 2026-12-16: el rotativo trabaja todos los días posibles, y sólo lleva 3 en la semana.
        const g = queGenera("2026-12-16", null, [rotativo5, franco], false, config);
        assert.equal(g?.tipo, "REST_DAY_WORKED");
    });
    it("por días sueltos, sólo en los días marcados", () => {
        const sueltos = { ...franco, fechasTrabajadas: ["2026-12-20"] };
        assert.equal(francoPorContrato("2026-12-20", [sueltos]), true);
        assert.equal(francoPorContrato("2026-12-19", [sueltos]), false);
    });
    it("el contrato de franco no apaga la regla de los otros contratos", () => {
        // Fijo lunes a viernes + un contrato de franco que no es de ese día: el sábado sigue siendo franco.
        assert.equal(esFranco("2026-12-19", [fijoLunAVie, { ...franco, fechasTrabajadas: ["2026-12-20"] }]), true);
    });
    it("sin contrato de franco, feriado primero y un solo compensatorio por día", () => {
        const g = queGenera("2026-12-16", { nombre: "X", tipo: "Nacional" }, [rotativo5, franco], false, config);
        assert.equal(g?.tipo, "HOLIDAY_WORKED");
    });
    it("enroque no genera por franco, ni con contrato de franco", () => {
        assert.equal(queGenera("2026-12-16", null, [franco], true, config), null);
    });
});
