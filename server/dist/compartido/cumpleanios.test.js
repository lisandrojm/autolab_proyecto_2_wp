import { test } from "node:test";
import assert from "node:assert/strict";
import { compararPorCumple, diaYMesDeNacimiento, proximoCumple, textoDeDias, tituloDelMes } from "./cumpleanios.js";
test("lee la fecha guardada como «YYYY-MM-DD» o ISO con hora; lo ilegible no entra", () => {
    assert.deepEqual(diaYMesDeNacimiento("1979-12-30"), { anio: 1979, mes: 12, dia: 30 });
    assert.deepEqual(diaYMesDeNacimiento("1979-12-30T03:00:00.000Z"), { anio: 1979, mes: 12, dia: 30 });
    assert.deepEqual(diaYMesDeNacimiento(new Date(Date.UTC(1990, 4, 7))), { anio: 1990, mes: 5, dia: 7 });
    assert.equal(diaYMesDeNacimiento(""), null);
    assert.equal(diaYMesDeNacimiento(null), null);
    assert.equal(diaYMesDeNacimiento("30/12/1979"), null);
    assert.equal(diaYMesDeNacimiento("1979-13-01"), null);
});
test("el próximo cumpleaños: este año si no pasó (hoy cuenta), si no el que viene", () => {
    assert.deepEqual(proximoCumple("1979-12-30", "2026-11-30"), { fecha: "2026-12-30", dias: 30, edad: 47, mes: 12, dia: 30 });
    assert.deepEqual(proximoCumple("1990-11-30", "2026-11-30"), { fecha: "2026-11-30", dias: 0, edad: 36, mes: 11, dia: 30 });
    assert.deepEqual(proximoCumple("1990-11-29", "2026-11-30"), { fecha: "2027-11-29", dias: 364, edad: 37, mes: 11, dia: 29 });
    assert.equal(proximoCumple("1979-12-30", "hoy"), null);
    assert.equal(proximoCumple(undefined, "2026-11-30"), null);
});
test("un 29 de febrero se cumple el 28 en los años que no son bisiestos", () => {
    assert.equal(proximoCumple("2000-02-29", "2026-11-30")?.fecha, "2027-02-28");
    assert.equal(proximoCumple("2000-02-29", "2028-01-10")?.fecha, "2028-02-29");
    assert.equal(proximoCumple("2000-02-29", "2027-02-28")?.dias, 0, "ese día es su cumpleaños");
});
test("orden: primero el que cumple antes, a igual día por nombre; textos", () => {
    const lista = [{ dias: 5, nombre: "Zoe" }, { dias: 0, nombre: "Bruno" }, { dias: 5, nombre: "Ana" }].sort(compararPorCumple);
    assert.deepEqual(lista.map((x) => x.nombre), ["Bruno", "Ana", "Zoe"]);
    assert.equal(textoDeDias(0), "Hoy");
    assert.equal(textoDeDias(1), "Mañana");
    assert.equal(textoDeDias(12), "En 12 días");
    assert.equal(tituloDelMes("2026-12-30"), "Diciembre 2026");
});
