import { test } from "node:test";
import { deepStrictEqual, strictEqual, ok } from "node:assert";
import { normalizarDias, textoDias, textoHorarioYDias, cruzaMedianoche, errorDeHorario, erroresDeHorario, normalizarDireccion, normalizarHorario, textoDireccionCorta, textoHorario } from "./sedeDatos.js";
test("24 hs", () => {
    deepStrictEqual(erroresDeHorario({ tipo: "24hs" }), {});
    deepStrictEqual(normalizarHorario({ tipo: "24hs", desde: "08:00" }), { tipo: "24hs" });
    strictEqual(textoHorario({ tipo: "24hs" }), "Abierto 24 hs");
    strictEqual(cruzaMedianoche({ tipo: "24hs" }), false);
});
test("sin horario queda null, nunca 24 hs", () => {
    strictEqual(normalizarHorario(null), null);
    strictEqual(normalizarHorario(undefined), null);
    strictEqual(normalizarHorario({}), null);
    strictEqual(errorDeHorario(null), null);
    strictEqual(textoHorario(null), "");
});
test("rango normal", () => {
    const h = normalizarHorario({ tipo: "rango", desde: " 08:00 ", hasta: "20:00" });
    deepStrictEqual(h, { tipo: "rango", desde: "08:00", hasta: "20:00" });
    strictEqual(cruzaMedianoche(h), false);
    strictEqual(textoHorario(h), "08:00–20:00");
});
test("rango que cruza la medianoche es válido", () => {
    const h = normalizarHorario({ tipo: "rango", desde: "18:00", hasta: "02:00" });
    deepStrictEqual(h, { tipo: "rango", desde: "18:00", hasta: "02:00" });
    strictEqual(cruzaMedianoche(h), true);
    strictEqual(textoHorario(h), "18:00–02:00 (cierra al día siguiente)");
});
test("rango incompleto: el error va en el campo que falta", () => {
    const sinHasta = erroresDeHorario({ tipo: "rango", desde: "08:00" });
    strictEqual(sinHasta.desde, undefined);
    ok(sinHasta.hasta);
    const sinDesde = erroresDeHorario({ tipo: "rango", desde: "", hasta: "20:00" });
    ok(sinDesde.desde);
    strictEqual(sinDesde.hasta, undefined);
    strictEqual(normalizarHorario({ tipo: "rango", desde: "08:00" }), null);
});
test("hora mal formada", () => {
    ok(erroresDeHorario({ tipo: "rango", desde: "8:00", hasta: "20:00" }).desde);
    ok(erroresDeHorario({ tipo: "rango", desde: "08:00", hasta: "24:00" }).hasta);
    ok(erroresDeHorario({ tipo: "rango", desde: "08:60", hasta: "20:00" }).desde);
    ok(errorDeHorario({ tipo: "otro" }));
});
test("desde = hasta es error y sugiere 24 hs", () => {
    const e = erroresDeHorario({ tipo: "rango", desde: "09:00", hasta: "09:00" });
    strictEqual(e.desde, undefined);
    ok(e.hasta && e.hasta.includes("24 hs"));
    ok(errorDeHorario({ tipo: "rango", desde: "09:00", hasta: "09:00" })?.includes("24 hs"));
});
test("dirección vacía devuelve null", () => {
    strictEqual(normalizarDireccion(null), null);
    strictEqual(normalizarDireccion({}), null);
    strictEqual(normalizarDireccion({ calle: "  ", numero: "", localidad: null }), null);
});
test("se descartan los campos que no son de la dirección", () => {
    deepStrictEqual(normalizarDireccion({ calle: " Huidobro ", numero: 1234, otra: "x", $set: { a: 1 } }), { calle: "Huidobro", numero: "1234" });
});
test("línea corta", () => {
    strictEqual(textoDireccionCorta({ calle: "Huidobro", numero: "1234", localidad: "CABA", provincia: "Buenos Aires", pisoDepto: "3B", codigoPostal: "1429" }), "Huidobro 1234, CABA");
    strictEqual(textoDireccionCorta({ calle: "Huidobro", provincia: "Córdoba" }), "Huidobro, Córdoba");
    strictEqual(textoDireccionCorta({ localidad: "Tigre" }), "Tigre");
    strictEqual(textoDireccionCorta({ calle: "Huidobro", numero: "1234" }), "Huidobro 1234");
    strictEqual(textoDireccionCorta({ referencia: "Portón verde" }), "");
    strictEqual(textoDireccionCorta(null), "");
});
test("días en que abre", () => {
    deepStrictEqual(normalizarDias([5, 1, 3, 3, 9, -1, "2", 1.5]), [1, 2, 3, 5]);
    strictEqual(normalizarDias([]), null);
    strictEqual(normalizarDias(null), null);
    strictEqual(normalizarDias("1,2"), null);
    strictEqual(textoDias([1, 2, 3, 4, 5]), "Lu a Vi");
    strictEqual(textoDias([1, 2, 3, 4, 5, 6]), "Lu a Sá");
    strictEqual(textoDias([0, 1, 2, 3, 4, 5, 6]), "Lun a Dom");
    strictEqual(textoDias([1, 3, 5]), "Lu, Mi, Vi");
    strictEqual(textoDias([0, 6]), "Do, Sá");
    strictEqual(textoDias([]), "");
});
test("horario con días", () => {
    strictEqual(textoHorarioYDias({ tipo: "rango", desde: "08:00", hasta: "22:00" }, [1, 2, 3, 4, 5]), "08:00–22:00 · Lu a Vi");
    strictEqual(textoHorarioYDias({ tipo: "24hs" }, null), "Abierto 24 hs");
    strictEqual(textoHorarioYDias(null, [6, 0]), "Do, Sá");
    strictEqual(textoHorarioYDias(null, null), "");
});
