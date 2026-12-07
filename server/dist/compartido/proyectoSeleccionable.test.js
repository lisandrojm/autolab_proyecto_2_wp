import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { esProyectoSeleccionable, soloSeleccionables } from "./proyectoSeleccionable.js";
describe("Proyectos que se pueden elegir (07/12/2026)", () => {
    it("sólo los activos; sin estado cuenta como activo", () => {
        assert.equal(esProyectoSeleccionable({ status: "active" }), true);
        assert.equal(esProyectoSeleccionable({}), true);
        for (const s of ["on_hold", "completed", "archived"])
            assert.equal(esProyectoSeleccionable({ status: s }), false);
        assert.equal(esProyectoSeleccionable(null), false);
    });
    it("deja el ya elegido aunque esté inactivo", () => {
        const ps = [{ _id: "a", status: "active" }, { _id: "b", status: "on_hold" }, { _id: "c", status: "archived" }];
        assert.deepEqual(soloSeleccionables(ps).map((p) => p._id), ["a"]);
        assert.deepEqual(soloSeleccionables(ps, ["c", "", null]).map((p) => p._id), ["a", "c"]);
        assert.deepEqual(soloSeleccionables(undefined), []);
    });
});
