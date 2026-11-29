import { test } from "node:test";
import assert from "node:assert/strict";
import { estadoDeMiContrato, fechaDelContrato, ordenarMisContratos } from "./misContratos.js";
const HOY = "2026-11-29";
test("fechas: ISO con hora, fecha sola, Date y basura", () => {
    assert.equal(fechaDelContrato("2026-03-01T03:00:00.000Z"), "2026-03-01");
    assert.equal(fechaDelContrato("2026-03-01"), "2026-03-01");
    assert.equal(fechaDelContrato(new Date("2026-03-01T12:00:00Z")), "2026-03-01");
    assert.equal(fechaDelContrato(""), "");
    assert.equal(fechaDelContrato("sin fecha"), "");
});
test("vigente: estado VIGENTE, ya empezó y no terminó (el último día cuenta)", () => {
    assert.deepEqual(estadoDeMiContrato({ estadoContrato: "VIGENTE", alta: "2026-03-01", baja: "" }, HOY), { vigente: true, detalle: "Desde el 01/03/2026" });
    assert.deepEqual(estadoDeMiContrato({ estadoContrato: "VIGENTE", alta: "2026-03-01", baja: HOY }, HOY), { vigente: true, detalle: "Del 01/03/2026 al 29/11/2026" });
});
test("no vigente: terminó, empieza más adelante o el estado no es VIGENTE", () => {
    assert.deepEqual(estadoDeMiContrato({ estadoContrato: "VIGENTE", alta: "2026-01-01", baja: "2026-06-30" }, HOY), { vigente: false, detalle: "Terminó el 30/06/2026" });
    assert.deepEqual(estadoDeMiContrato({ estadoContrato: "VIGENTE", alta: "2026-12-01", baja: "" }, HOY), { vigente: false, detalle: "Empieza el 01/12/2026" });
    assert.equal(estadoDeMiContrato({ estadoContrato: "BORRADOR", alta: "2026-03-01", baja: "" }, HOY).vigente, false);
    assert.equal(estadoDeMiContrato({ alta: "", baja: "" }, HOY).vigente, false);
});
test("orden: vigentes primero, después el más reciente", () => {
    const l = ordenarMisContratos([
        { id: "a", vigente: false, alta: "2026-05-01" },
        { id: "b", vigente: true, alta: "2025-01-01" },
        { id: "c", vigente: false, alta: "2026-08-01" },
        { id: "d", vigente: true, alta: "2026-02-01" },
    ]);
    assert.deepEqual(l.map((x) => x.id), ["d", "b", "c", "a"]);
});
