import { test } from "node:test";
import assert from "node:assert/strict";
import { computeOpenWindow, expandExpectedDates } from "./scheduleDates.js";
import { SIN_LIMITE } from "../compartido/diasPermitidos.js";
// 2026-11-30 es lunes.
test("ventana de carga: los últimos N días esperados, hoy incluido", () => {
    const v = computeOpenWindow({ scheduleType: "daily", allowedPastDays: 3, today: "2026-11-30" });
    assert.equal(v.ilimitada, false);
    assert.equal(v.has("2026-11-30"), true);
    assert.equal(v.has("2026-11-28"), true);
    assert.equal(v.has("2026-11-27"), false);
    assert.equal(v.has("2026-12-01"), false, "mañana no");
});
test("ventana Libre: cualquier día esperado hasta hoy, nunca el futuro ni un día fuera del schedule", () => {
    const v = computeOpenWindow({ scheduleType: "workdays", allowedPastDays: SIN_LIMITE, today: "2026-11-30" });
    assert.equal(v.ilimitada, true);
    assert.equal(v.has("2026-11-30"), true);
    assert.equal(v.has("2025-01-06"), true, "un lunes de hace casi dos años");
    assert.equal(v.has("2026-11-29"), false, "domingo: no es día esperado");
    assert.equal(v.has("2026-12-01"), false, "mañana");
});
test("sin schedule no hay ventana, ni con Libre", () => {
    assert.equal(computeOpenWindow({ scheduleType: "custom", scheduleDays: [], allowedPastDays: SIN_LIMITE, today: "2026-11-30" }).has("2026-11-30"), false);
    assert.equal(computeOpenWindow({ scheduleType: "daily", allowedPastDays: 0, today: "2026-11-30" }).has("2026-11-30"), false);
});
test("un feriado es día esperado como cualquier otro (Cumplimiento de supervisores lo muestra)", () => {
    // 23/11/2026, lunes: Día de la Soberanía Nacional.
    const dias = expandExpectedDates({ from: "2026-11-22", to: "2026-11-24", scheduleType: "daily", holidays: new Set(["2026-11-23"]), today: "2026-11-30" });
    assert.deepEqual(dias, ["2026-11-22", "2026-11-23", "2026-11-24"]);
});
