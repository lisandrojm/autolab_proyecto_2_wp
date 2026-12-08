import { test } from "node:test";
import assert from "node:assert/strict";
import { estadoFirmaPara, validarEstadoFirma } from "./firmaDocumentos.js";
const CAT_A = "a".repeat(24);
const CAT_B = "b".repeat(24);
const ESTADOS = [
    { _id: "1", entidad: "vacacion", base: "sent", nombre: "Esperando tu firma", color: "#059669", esBase: true },
    { _id: "2", entidad: "pedido", base: "sent", nombre: "Firma enviada", color: "#059669", esBase: true },
    { _id: "3", entidad: "pedido", base: "sent", nombre: "Certificado a firmar", color: "#7c3aed", categoriaIds: [CAT_A] },
];
test("el de la categoría le gana al general; sin categoría o sin uno propio, el general", () => {
    assert.equal(estadoFirmaPara(ESTADOS, "pedido", "sent", CAT_A)?.nombre, "Certificado a firmar");
    assert.equal(estadoFirmaPara(ESTADOS, "pedido", "sent", CAT_B)?.nombre, "Firma enviada");
    assert.equal(estadoFirmaPara(ESTADOS, "pedido", "sent", null)?.nombre, "Firma enviada");
    assert.equal(estadoFirmaPara(ESTADOS, "vacacion", "sent")?.nombre, "Esperando tu firma");
    // Una vacación no toma estados de pedidos, aunque se le pase una categoría.
    assert.equal(estadoFirmaPara(ESTADOS, "vacacion", "sent", CAT_A)?.nombre, "Esperando tu firma");
    assert.equal(estadoFirmaPara(ESTADOS, "vacacion", "signed"), null, "sin catálogo para esa etapa: la pantalla usa el de siempre");
    assert.equal(estadoFirmaPara(null, "pedido", "sent"), null);
});
test("validar: limpia el nombre y el color; los generales no llevan categorías", () => {
    const r = validarEstadoFirma({ entidad: "vacacion", base: "sent", nombre: "  Esperando   tu firma ", color: "#05966A", categoriaIds: [CAT_A] }, { existentes: ESTADOS, esBase: true, editandoId: "1" });
    assert.deepEqual(r, { ok: true, estado: { entidad: "vacacion", base: "sent", nombre: "Esperando tu firma", color: "#05966a", categoriaIds: [] } });
});
test("validar: errores en palabras", () => {
    const err = (b, o = { existentes: ESTADOS }) => {
        const r = validarEstadoFirma(b, o);
        return "error" in r ? r.error : null;
    };
    assert.match(err({ entidad: "otro", base: "sent", nombre: "x", color: "#000000" }), /Entidad/);
    assert.match(err({ entidad: "pedido", base: "x", nombre: "x", color: "#000000" }), /Etapa/);
    assert.match(err({ entidad: "pedido", base: "sent", nombre: " ", color: "#000000" }), /nombre/);
    assert.match(err({ entidad: "pedido", base: "sent", nombre: "x", color: "rojo" }), /color/);
    assert.match(err({ entidad: "vacacion", base: "sent", nombre: "x", color: "#000000", categoriaIds: [CAT_A] }), /sólo están las tres etapas/);
    assert.match(err({ entidad: "pedido", base: "sent", nombre: "x", color: "#000000", categoriaIds: [] }), /al menos una categoría/);
    assert.match(err({ entidad: "pedido", base: "sent", nombre: "x", color: "#000000", categoriaIds: [CAT_A, CAT_B] }), /Certificado a firmar/);
    // Editándose a sí mismo no choca; en otra etapa, tampoco.
    assert.equal(err({ entidad: "pedido", base: "sent", nombre: "x", color: "#000000", categoriaIds: [CAT_A] }, { existentes: ESTADOS, editandoId: "3" }), null);
    assert.equal(err({ entidad: "pedido", base: "signed", nombre: "x", color: "#000000", categoriaIds: [CAT_A] }), null);
});
