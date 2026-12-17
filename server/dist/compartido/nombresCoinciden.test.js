import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { nombresCoinciden, nombreParaComparar } from "./nombresCoinciden.js";
// Nombres inventados.
describe("nombresCoinciden", () => {
    it("mismo nombre, otro orden, tildes y mayúsculas", () => {
        assert.equal(nombresCoinciden("Peréz Gómez, Ana", "ANA PEREZ GOMEZ"), true);
    });
    it("le falta el segundo nombre o un apellido", () => {
        assert.equal(nombresCoinciden("ANA PEREZ", "ANA LUCIA PEREZ GOMEZ"), true);
    });
    it("otra persona", () => {
        assert.equal(nombresCoinciden("ANA PEREZ", "JUAN PEREZ"), false);
        assert.equal(nombresCoinciden("BRUNO DIAZ", "Carla Sosa"), false);
    });
    it("sin nombre no se puede comparar: no frena", () => {
        assert.equal(nombresCoinciden("", "ANA PEREZ"), true);
        assert.equal(nombresCoinciden(undefined, "ANA PEREZ"), true);
    });
    it("nombreParaComparar: fullName o nombre y apellido", () => {
        assert.equal(nombreParaComparar({ metadata: { fullName: " ANA PEREZ " } }), "ANA PEREZ");
        assert.equal(nombreParaComparar({ firstName: "Ana", lastName: "Perez" }), "Ana Perez");
    });
});
