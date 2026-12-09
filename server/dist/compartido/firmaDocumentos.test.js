import { test } from "node:test";
import assert from "node:assert/strict";
import { estadoFirmaPara, opcionesDeEstadoFirma, validarDependencias, validarEstadoFirma } from "./firmaDocumentos.js";
const CAT_A = "a".repeat(24);
const CAT_B = "b".repeat(24);
const ESTADOS = [
    { _id: "1", entidad: "vacacion", base: "sent", nombre: "Firma pendiente", color: "#db2777", esBase: true, paso: 2 },
    { _id: "1b", entidad: "vacacion", base: "sent", nombre: "Recordado por mail", color: "#7c3aed", paso: 3 },
    { _id: "2", entidad: "pedido", base: "sent", nombre: "Firma pendiente", color: "#db2777", esBase: true, paso: 2 },
    { _id: "3", entidad: "pedido", base: "sent", nombre: "Certificado a firmar", color: "#7c3aed", categoriaIds: [CAT_A], paso: 2 },
    { _id: "4", entidad: "pedido", base: "sent", nombre: "En revisión", color: "#0d9488", paso: 3 },
];
test("se muestra el guardado si es de la etapa y su categoría; si no, el propio de la categoría; si no, el cargado", () => {
    assert.equal(estadoFirmaPara(ESTADOS, "vacacion", "sent", null, "1b")?.nombre, "Recordado por mail");
    assert.equal(estadoFirmaPara(ESTADOS, "vacacion", "sent")?.nombre, "Firma pendiente");
    assert.equal(estadoFirmaPara(ESTADOS, "vacacion", "signed", null, "1b"), null, "un guardado de otra etapa no vale; sin catálogo de esa etapa, null");
    assert.equal(estadoFirmaPara(ESTADOS, "pedido", "sent", CAT_A)?.nombre, "Certificado a firmar");
    assert.equal(estadoFirmaPara(ESTADOS, "pedido", "sent", CAT_B)?.nombre, "Firma pendiente");
    assert.equal(estadoFirmaPara(ESTADOS, "pedido", "sent", CAT_B, "3")?.nombre, "Firma pendiente", "el guardado no se ofrece para esa categoría");
    assert.equal(estadoFirmaPara(ESTADOS, "pedido", "sent", CAT_B, "4")?.nombre, "En revisión");
});
test("opciones del selector: los de la etapa que se ofrecen para la categoría, por paso", () => {
    assert.deepEqual(opcionesDeEstadoFirma(ESTADOS, "pedido", "sent", CAT_A).map((e) => e._id), ["2", "3", "4"]);
    assert.deepEqual(opcionesDeEstadoFirma(ESTADOS, "pedido", "sent", CAT_B).map((e) => e._id), ["2", "4"]);
});
test("validar un estado: limpia; los cargados no cambian de etapa ni llevan categorías; vacaciones no llevan categorías", () => {
    assert.deepEqual(validarEstadoFirma({ entidad: "vacacion", base: "signed", nombre: "  Esperando   tu firma ", color: "#05966A", categoriaIds: [CAT_A] }, { esBase: true, baseActual: "sent" }), {
        ok: true,
        estado: { entidad: "vacacion", base: "sent", nombre: "Esperando tu firma", color: "#05966a", categoriaIds: [] },
    });
    const r = validarEstadoFirma({ entidad: "pedido", base: "pending", nombre: "x", color: "#000000", categoriaIds: [CAT_A, CAT_A] }, {});
    assert.deepEqual("estado" in r && r.estado.categoriaIds, [CAT_A]);
    const err = (b) => {
        const x = validarEstadoFirma(b, {});
        return "error" in x ? x.error : null;
    };
    assert.match(err({ entidad: "otro", base: "sent", nombre: "x", color: "#000000" }), /Entidad/);
    assert.match(err({ entidad: "pedido", base: "x", nombre: "x", color: "#000000" }), /Etapa/);
    assert.match(err({ entidad: "pedido", base: "sent", nombre: " ", color: "#000000" }), /nombre/);
    assert.match(err({ entidad: "pedido", base: "sent", nombre: "x", color: "rojo" }), /color/);
});
test("dependencias: un paso es de una sola etapa, los pasos respetan el orden y las etapas cargadas no salen", () => {
    const vac = [
        { _id: "p", entidad: "vacacion", base: "pending", nombre: "Pendiente", color: "#000000", esBase: true },
        { _id: "s", entidad: "vacacion", base: "sent", nombre: "Enviada", color: "#000000", esBase: true },
        { _id: "s2", entidad: "vacacion", base: "sent", nombre: "Recordada", color: "#000000" },
        { _id: "f", entidad: "vacacion", base: "signed", nombre: "Firmada", color: "#000000", esBase: true },
        { _id: "x", entidad: "vacacion", base: "sent", nombre: "Suelto", color: "#000000" },
    ];
    const ok = validarDependencias(vac, [["p"], ["s"], ["s2"], ["f"]]);
    assert.ok("pasoDe" in ok);
    assert.deepEqual([...ok.pasoDe.entries()], [["p", 1], ["s", 2], ["s2", 3], ["f", 4], ["x", null]]);
    const err = (p) => {
        const r = validarDependencias(vac, p);
        return "error" in r ? r.error : null;
    };
    assert.match(err([["p", "s"], ["f"]]), /mezcla etapas/);
    assert.match(err([["s"], ["p"], ["f"]]), /orden es solicitud/);
    assert.match(err([["p"], ["s", "s2"], ["f"], ["s"]]), /orden|dos pasos/);
    assert.match(err([["p"], ["f"]]), /«Enviada» es una etapa del circuito/);
    assert.match(err([["p"], ["s"], ["zz"], ["f"]]), /no existe/);
    assert.equal(err([[], ["p"], ["s", "s2", "x"], ["f"]]), null, "los pasos vacíos se descartan; alternativas de la misma etapa, sí");
});
test("etapa de la firma: las cinco, como contratos", async () => {
    const { etapaDeFirma } = await import("./firmaDocumentos.js");
    assert.equal(etapaDeFirma({ requiere: false, status: "approved" }), null);
    assert.equal(etapaDeFirma({ requiere: true, status: "pending", signatureStatus: "pending" }), "solicitud", "un pedido nace con signatureStatus pending: sigue siendo solicitud");
    assert.equal(etapaDeFirma({ requiere: true, status: "pre_approved" }), "solicitud");
    assert.equal(etapaDeFirma({ requiere: true, status: "approved", signatureStatus: "sent", enCircuito: false }), "envio_documentacion", "aprobada a mano y fuera de Dropbox Sign: está en Generar documentos");
    assert.equal(etapaDeFirma({ requiere: true, status: "approved", signatureStatus: "pending", enCircuito: true }), "pending");
    assert.equal(etapaDeFirma({ requiere: true, status: "approved", signatureStatus: "sent", enCircuito: true }), "sent");
    assert.equal(etapaDeFirma({ requiere: true, status: "approved", signatureStatus: "signed" }), "signed");
    assert.equal(etapaDeFirma({ requiere: true, status: "rejected" }), null);
});
