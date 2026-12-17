import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cambiosPorCbu, cbuValido, datosDelCbu, entidadDelCbu, errorDeCbu } from "./cbu.js";
// Números inventados que cierran los verificadores (no son cuentas de nadie).
const NACION = "0110123800000123456784";
const GALICIA = "0070999020000012345678";
const SIN_BANCO_EN_ABM = "9990001800000000000017";
const CVU_MP = "0000003100091372603261";
const CVU_OTRO = "0000007900000000000017";
const catalogo = [
    { name: "BANCO DE LA NACION ARGENTINA", tipoEntidad: "banco", data: { id: 11 } },
    { name: "BANCO DE GALICIA Y BUENOS AIRES S.A.U.", data: { id: 7 } },
    { name: "MERCADO PAGO", tipoEntidad: "billetera_virtual", data: { id: 2 } },
    // Una compañía financiera con id 11 no se confunde con el banco: sólo cuentan los bancos.
    { name: "OTRA", tipoEntidad: "compania_financiera", data: { id: 11 } },
];
describe("validar un CBU", () => {
    it("cierran los dos verificadores", () => {
        assert.equal(cbuValido(NACION), true);
        assert.equal(cbuValido("0110-1238-0000-0123-4567-84"), true);
        assert.equal(cbuValido(CVU_MP), true);
        assert.equal(cbuValido("0110123800000123456785"), false);
        assert.equal(cbuValido("011012380000012345678"), false);
    });
    it("dice en qué bloque está el error", () => {
        assert.equal(errorDeCbu(NACION), null);
        assert.equal(errorDeCbu(""), null);
        assert.equal(errorDeCbu("0110"), null);
        assert.match(errorDeCbu("0110123900000123456784") || "", /primeros 8/);
        assert.match(errorDeCbu("0110123800000123456785") || "", /últimos 14/);
        assert.match(errorDeCbu("0110123900000123456785") || "", /dos bloques/);
        assert.match(errorDeCbu("0".repeat(22)) || "", /todo ceros/);
    });
});
describe("la entidad sale del CBU", () => {
    it("lee entidad y sucursal de un CBU, proveedor de un CVU", () => {
        assert.deepEqual(datosDelCbu(NACION), { esCvu: false, codigoEntidad: 11, sucursal: "0123" });
        assert.deepEqual(datosDelCbu(CVU_MP), { esCvu: true, codigoProveedor: "0003" });
        assert.equal(datosDelCbu("0110123800000123456785"), null);
    });
    it("elige el banco del ABM por su código BCRA", () => {
        assert.deepEqual(entidadDelCbu(NACION, catalogo), { tipoEntidadFinanciera: "banco", bancoId: 11, nombre: "BANCO DE LA NACION ARGENTINA", esCvu: false });
        // Sin `tipoEntidad` cargado vale banco.
        assert.equal(entidadDelCbu(GALICIA, catalogo)?.bancoId, 7);
        assert.deepEqual(entidadDelCbu(SIN_BANCO_EN_ABM, catalogo), { tipoEntidadFinanciera: "banco", esCvu: false });
    });
    it("un CVU es billetera; Mercado Pago se reconoce", () => {
        assert.deepEqual(entidadDelCbu(CVU_MP, catalogo), { tipoEntidadFinanciera: "billetera_virtual", esCvu: true, bancoId: 2, nombre: "MERCADO PAGO" });
        assert.deepEqual(entidadDelCbu(CVU_OTRO, catalogo), { tipoEntidadFinanciera: "billetera_virtual", esCvu: true });
    });
    it("un CBU que no valida no elige nada", () => {
        assert.equal(entidadDelCbu("0110123800000123456785", catalogo), null);
    });
});
describe("cambiosPorCbu", () => {
    it("elige tipo y banco del ABM", () => {
        assert.deepEqual(cambiosPorCbu(NACION, {}, catalogo), { tipoEntidadFinanciera: "banco", bancoId: 11 });
        assert.deepEqual(cambiosPorCbu(NACION, { tipoEntidadFinanciera: "banco", bancoId: "7" }, catalogo), { bancoId: 11 });
        assert.deepEqual(cambiosPorCbu(NACION, { tipoEntidadFinanciera: "banco", bancoId: 11 }, catalogo), {});
    });
    it("un CVU pasa a billetera", () => {
        assert.deepEqual(cambiosPorCbu(CVU_MP, { tipoEntidadFinanciera: "banco", bancoId: 11 }, catalogo), { tipoEntidadFinanciera: "billetera_virtual", bancoId: 2 });
        assert.deepEqual(cambiosPorCbu(CVU_OTRO, { tipoEntidadFinanciera: "banco", bancoId: 11 }, catalogo), { tipoEntidadFinanciera: "billetera_virtual", bancoId: null });
        assert.deepEqual(cambiosPorCbu(CVU_OTRO, { tipoEntidadFinanciera: "billetera_virtual", bancoId: 5 }, catalogo), {});
    });
    it("un código que no está en el ABM respeta lo elegido, salvo billetera", () => {
        assert.deepEqual(cambiosPorCbu(SIN_BANCO_EN_ABM, { tipoEntidadFinanciera: "compania_financiera", bancoId: 44077 }, catalogo), {});
        assert.deepEqual(cambiosPorCbu(SIN_BANCO_EN_ABM, { tipoEntidadFinanciera: "billetera_virtual", bancoId: 2 }, catalogo), { tipoEntidadFinanciera: "banco", bancoId: null });
    });
    it("un CBU inválido no cambia nada", () => {
        assert.deepEqual(cambiosPorCbu("0110123800000123456785", {}, catalogo), {});
    });
});
