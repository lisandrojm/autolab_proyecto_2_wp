import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cobraEnDe, faltasDeCuentaDeTercero, hayTerceroConCuenta, normalizarCuentaDeTercero, regexCuitParcial, tercerosParaCobrar, tieneCuentaPropia } from "./cuentasDeTerceros.js";
const completa = { nombre: "Productora Sur SRL", cuit: "30-71706837-4", bancoId: 11, cbu: "0110599530000044626315" };
describe("cuentas de terceros", () => {
    it("normaliza: CUIT y CBU sólo dígitos, sin campos vacíos", () => {
        assert.deepEqual(normalizarCuentaDeTercero({ ...completa, vinculo: "  ", aliasBancario: "" }), { nombre: "Productora Sur SRL", cuit: "30717068374", bancoId: 11, cbu: "0110599530000044626315" });
    });
    it("pide nombre, CUIT válido, entidad y CBU o alias", () => {
        assert.deepEqual(faltasDeCuentaDeTercero(completa), []);
        assert.deepEqual(faltasDeCuentaDeTercero({ nombre: "", cuit: "30717068375" }), ["nombre o razón social", "un CUIT válido", "entidad financiera", "CBU o alias"]);
        assert.deepEqual(faltasDeCuentaDeTercero({ ...completa, cbu: "123" }), ["CBU de 22 dígitos"]);
        assert.deepEqual(faltasDeCuentaDeTercero({ ...completa, cbu: "", aliasBancario: "SUR.PRODUCTORA" }), []);
    });
    it("sin elegir, se cobra en la propia y los terceros no cuentan", () => {
        assert.equal(cobraEnDe({}), "propia");
        assert.deepEqual(tercerosParaCobrar({ cuentasDeTerceros: [completa] }), []);
        assert.equal(hayTerceroConCuenta({ cobraEn: "tercero", cuentasDeTerceros: [completa] }), true);
        assert.equal(hayTerceroConCuenta({ cobraEn: "ambas", cuentasDeTerceros: [{ nombre: "X", cuit: "20111111112" }] }), false);
    });
    it("cuenta propia: cualquier dato de cuenta", () => {
        assert.equal(tieneCuentaPropia({}), false);
        assert.equal(tieneCuentaPropia({ aliasBancario: "ALBITO" }), true);
        assert.equal(tieneCuentaPropia({ bancoId: 0 }), true);
    });
    it("busca un CUIT con o sin guiones", () => {
        const r = new RegExp(regexCuitParcial("30717068"));
        assert.ok(r.test("30-71706837-4"));
        assert.ok(r.test("30717068374"));
        assert.equal(regexCuitParcial("perez"), null);
        assert.equal(regexCuitParcial("123"), null);
    });
});
