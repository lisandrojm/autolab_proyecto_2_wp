import { test } from "node:test";
import assert from "node:assert/strict";
import { contratoAnuladoDelRegistro, registroNoVigente } from "./outboxCancelados.js";
const reg = { contrato: { indice: 1, alta: "2026-10-28", baja: "2026-11-16" } };
test("contrato: anulado sólo si la posición guardada es una lápida y ninguna fila coincide por fechas", () => {
    const vivo = [{ fecha_alta_contrato: "2023-06-01" }, { fecha_alta_contrato: "2026-10-28", fecha_baja_contrato: "2026-11-16", estadoContrato: "VIGENTE" }];
    assert.equal(contratoAnuladoDelRegistro(reg, vivo), false);
    const anulado = [{ fecha_alta_contrato: "2023-06-01" }, { estadoContrato: "ANULADO" }];
    assert.equal(contratoAnuladoDelRegistro(reg, anulado), true);
    // Se corrió de lugar pero sigue vivo (coincide por fechas en otra posición): no se toca.
    const corrido = [{ estadoContrato: "ANULADO" }, { estadoContrato: "ANULADO" }, { fecha_alta_contrato: "2026-10-28", fecha_baja_contrato: "2026-11-16" }];
    assert.equal(contratoAnuladoDelRegistro(reg, corrido), false);
    // Sin datos para identificarlo: no se toca.
    assert.equal(contratoAnuladoDelRegistro({ contrato: { alta: "2026-10-28" } }, anulado), false);
    assert.equal(contratoAnuladoDelRegistro(reg, []), false);
    assert.equal(contratoAnuladoDelRegistro(null, anulado), false);
});
test("vacación / pedido: no vigente si está rechazado, cancelado o ya no existe", () => {
    assert.equal(registroNoVigente(null), true);
    assert.equal(registroNoVigente({ status: "rejected" }), true);
    assert.equal(registroNoVigente({ status: "cancelled" }), true);
    assert.equal(registroNoVigente({ status: "approved" }), false);
    assert.equal(registroNoVigente({ status: "pre_approved" }), false);
});
