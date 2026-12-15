import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { esFranco, personasDelParte, queGenera } from "./generacion.js";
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
