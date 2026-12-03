import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { datosArcaCambiados } from "./datosArcaDelContrato.js";
const PREVIO = {
    contrato_id: "6900000000000000000000a1",
    fecha_alta_contrato: "2026-12-01",
    fecha_baja_contrato: "2026-12-31",
    rol_frame_id: 12,
    empresaContratoId: "6900000000000000000000e1",
    empresaReleaseId: "6900000000000000000000e2",
};
describe("datos de ARCA al editar un contrato", () => {
    it("guardar sin tocarlos pasa, aunque cambien el formato", () => {
        assert.deepEqual(datosArcaCambiados(PREVIO, { ...PREVIO, fecha_alta_contrato: "01/12/2026", fecha_baja_contrato: new Date("2026-12-31T00:00:00Z"), rol_frame_id: "12" }), []);
    });
    it("frena cada uno que cambia", () => {
        assert.deepEqual(datosArcaCambiados(PREVIO, { ...PREVIO, contrato_id: "6900000000000000000000a2", fecha_baja_contrato: "2027-01-31", empresaReleaseId: null }), ["tipo de contrato", "fecha de baja", "empresa del release"]);
    });
    it("borrar la baja también es cambiarla", () => {
        assert.deepEqual(datosArcaCambiados(PREVIO, { ...PREVIO, fecha_baja_contrato: "" }), ["fecha de baja"]);
    });
    it("lo que el contrato guardado no tiene se puede completar", () => {
        assert.deepEqual(datosArcaCambiados({ fecha_alta_contrato: "2024-01-01", rol_frame_id: 0, empresaContratoId: null }, { fecha_alta_contrato: "2024-01-01", rol_frame_id: 7, empresaContratoId: "x", contrato_id: "y" }), []);
    });
    it("los días de un contrato por día, sin importar el orden", () => {
        const previo = { fechas_trabajadas: ["2026-12-03", "2026-12-01"] };
        assert.deepEqual(datosArcaCambiados(previo, { fechas_trabajadas: ["2026-12-01", "2026-12-03"] }), []);
        assert.deepEqual(datosArcaCambiados(previo, { fechas_trabajadas: ["2026-12-01"] }), ["días que trabaja"]);
    });
});
