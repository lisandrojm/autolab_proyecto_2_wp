import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cobraEnDe, constanciaConTerceros, cuentasParaMostrar, cuitsParaConstancia, estadoCombinado, faltasDeCuentaDeTercero, hayTerceroConCuenta, normalizarCuentaDeTercero, prepararCuentasDeTerceros, regexCuitParcial, terceroConCuitPropio, tercerosParaCobrar, tieneCuentaPropia } from "./cuentasDeTerceros.js";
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
    it("cuentas para mostrar: la propia con datos de cuenta y los terceros que cuentan", () => {
        const propia = { bancoId: 11, cbu: "0110599530000044626315", aliasBancario: "ALBITO" };
        assert.deepEqual(cuentasParaMostrar({ ...propia }).map((c) => c.tipo), ["propia"]);
        assert.deepEqual(cuentasParaMostrar({ ...propia, cobraEn: "ambas", cuentasDeTerceros: [completa] }).map((c) => c.tipo), ["propia", "tercero"]);
        assert.deepEqual(cuentasParaMostrar({ ...propia, cobraEn: "tercero", cuentasDeTerceros: [completa] }).map((c) => c.titular), ["Productora Sur SRL"]);
        assert.deepEqual(cuentasParaMostrar({ bancoId: 11 }), []);
        assert.deepEqual(cuentasParaMostrar({ ...propia, cuentasDeTerceros: [completa] }).length, 1);
        assert.equal(cuentasParaMostrar({ cobraEn: "ambas", cuentasDeTerceros: [completa] })[0].cuit, "30717068374");
    });
    it("constancia de CUIT: los CUIT con los que se factura", () => {
        const persona = { cuit: "20-27602575-9" };
        assert.deepEqual(cuitsParaConstancia({ ...persona }), [{ cuit: "20276025759", tipo: "personal" }]);
        assert.deepEqual(cuitsParaConstancia({ ...persona, cobraEn: "ambas", cuentasDeTerceros: [completa] }).map((c) => c.tipo), ["personal", "tercero"]);
        assert.deepEqual(cuitsParaConstancia({ ...persona, cobraEn: "tercero", cuentasDeTerceros: [completa] }), [{ cuit: "30717068374", tipo: "tercero", titular: "Productora Sur SRL" }]);
        // Terceros cargados pero cobra en su cuenta: no cuentan.
        assert.deepEqual(cuitsParaConstancia({ ...persona, cuentasDeTerceros: [completa] }).length, 1);
        // «Tercero» sin terceros: la de la persona antes que nada.
        assert.deepEqual(cuitsParaConstancia({ ...persona, cobraEn: "tercero" }).map((c) => c.tipo), ["personal"]);
        // El tercero con el mismo CUIT que la persona no se repite.
        assert.equal(cuitsParaConstancia({ cuit: "30717068374", cobraEn: "ambas", cuentasDeTerceros: [completa] }).length, 1);
        assert.equal(constanciaConTerceros(cuitsParaConstancia({ ...persona, cobraEn: "ambas", cuentasDeTerceros: [completa] })), true);
        assert.equal(constanciaConTerceros(cuitsParaConstancia(persona)), false);
    });
    it("estado combinado: activo sólo si todos lo están", () => {
        assert.equal(estadoCombinado(["activo", "activo"]), "activo");
        assert.equal(estadoCombinado(["activo", "inactivo"]), "inactivo");
        assert.equal(estadoCombinado(["activo", "desconocido"]), "desconocido");
        assert.equal(estadoCombinado([]), "desconocido");
    });
    it("busca un CUIT con o sin guiones", () => {
        const r = new RegExp(regexCuitParcial("30717068"));
        assert.ok(r.test("30-71706837-4"));
        assert.ok(r.test("30717068374"));
        assert.equal(regexCuitParcial("perez"), null);
        assert.equal(regexCuitParcial("123"), null);
    });
    it("un tercero no puede tener el CUIT de la persona", () => {
        assert.equal(terceroConCuitPropio([completa], "30717068374")?.nombre, "Productora Sur SRL");
        assert.equal(terceroConCuitPropio([completa], "20-22856847-4"), undefined);
        assert.equal(terceroConCuitPropio([completa], ""), undefined);
        const m = { cuit: "30-71706837-4", cobraEn: "tercero", cuentasDeTerceros: [completa] };
        assert.match(prepararCuentasDeTerceros(m) || "", /mismo de la persona/);
        // El CUIT propio explícito le gana al de metadata (PATCH sin cuit en el body).
        assert.equal(prepararCuentasDeTerceros({ cobraEn: "tercero", cuentasDeTerceros: [completa] }, [], "20228568474"), null);
        assert.match(prepararCuentasDeTerceros({ cobraEn: "tercero", cuentasDeTerceros: [completa] }, [], "30717068374") || "", /mismo de la persona/);
    });
});
