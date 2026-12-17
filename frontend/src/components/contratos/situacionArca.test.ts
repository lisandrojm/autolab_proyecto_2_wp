/**
 * Tests de la columna «ARCA» del padrón de Contratados: qué está dado de alta y qué no.
 *
 * Run with:
 *   npx tsx --test src/components/contratos/situacionArca.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { situacionArca, type FilaConArca } from "./situacionArca";

const fila = (x: Partial<FilaConArca>): FilaConArca => x as FilaConArca;
const AFIP = "alta_temprana_afip";

describe("situacionArca: contratos de ARCA (alta temprana)", () => {
  it("con la fila del ciclo de la constancia, tiene alta (la fila nace al presentarse)", () => {
    const s = situacionArca(fila({ constanciaArca: { presentadaEl: "2026-10-24T13:00:00.000Z" } as any }), AFIP);
    assert.equal(s.grupo, "con_alta");
    assert.equal(s.fecha, "2026-10-24T13:00:00.000Z");
  });
  it("presentada por la corrida o adoptada al sincronizar, tiene alta", () => {
    assert.equal(situacionArca(fila({ altaArcaPresentada: { via: "altas_masivas", fecha: "2026-11-01", resultado: "presentada" } }), AFIP).grupo, "con_alta");
    assert.match(situacionArca(fila({ altaArcaPresentada: { via: "externa", fecha: "2026-11-01", resultado: "presentada" } }), AFIP).titulo, /a mano/);
  });
  it("con la constancia subida a mano y sin marca de la corrida, también tiene alta", () => {
    assert.equal(situacionArca(fila({ altaDocumentoUrl: "/uploads/x.pdf" }), AFIP).grupo, "con_alta");
  });
  it("una presentación sin resultado leído queda «sin confirmar», no como alta", () => {
    assert.equal(situacionArca(fila({ altaArcaPresentada: { via: "carga_masiva", fecha: "2026-11-01", resultado: "indeterminado" } }), AFIP).grupo, "sin_confirmar");
    assert.equal(situacionArca(fila({ altaArcaPresentada: { via: "carga_masiva", fecha: "2026-11-01", resultado: "presentando" } }), AFIP).grupo, "sin_confirmar");
  });
  it("anulada en ARCA desde WeProdu, ya no tiene alta; con la baja registrada desde WeProdu lo dice junto al alta (20/11/2026)", () => {
    const an = situacionArca(fila({ altaArcaPresentada: { via: "altas_masivas", fecha: "2026-11-01", resultado: "anulada", motivo: "Alta anulada en ARCA desde WeProdu el 20/11/2026." } }), AFIP);
    assert.deepEqual([an.grupo, an.texto], ["sin_alta", "Alta anulada en ARCA"]);
    assert.match(an.titulo, /anulada en ARCA/);
    const conBaja = situacionArca(fila({ altaArcaPresentada: { via: "altas_masivas", fecha: "2026-11-01", resultado: "presentada" }, bajaArcaPresentada: { via: "modificaciones", fecha: "2026-11-20", resultado: "presentada", payload: { fechaFin: "30/11/2026" }, acuse: { cbt: "1".repeat(20) } } }), AFIP);
    assert.deepEqual([conBaja.grupo, conBaja.texto], ["con_alta", "Alta y baja en ARCA"]);
    assert.match(conBaja.titulo, /30\/11\/2026.*C\.B\.T\./);
    // Una baja rechazada o sin confirmar no cambia la situación del alta.
    assert.equal(situacionArca(fila({ altaArcaPresentada: { via: "altas_masivas", fecha: "2026-11-01", resultado: "presentada" }, bajaArcaPresentada: { via: "modificaciones", fecha: "2026-11-20", resultado: "fallida", clase: "regla_arca" } }), AFIP).texto, "Alta en ARCA");
  });
  it("rechazada o sin nada, no tiene alta", () => {
    const r = situacionArca(fila({ altaArcaPresentada: { via: "carga_masiva", fecha: "2026-11-01", resultado: "fallida", motivo: "CUIL inválido" } }), AFIP);
    assert.deepEqual([r.grupo, r.texto, r.titulo], ["sin_alta", "Rechazada por ARCA", "CUIL inválido"]);
    assert.equal(situacionArca(fila({}), AFIP).texto, "Sin alta en ARCA");
  });
});

describe("situacionArca: Servicios, Sin CUIT y solicitudes", () => {
  it("Servicios no lleva alta: dice cómo está el CUIT", () => {
    assert.deepEqual([situacionArca(fila({ constanciaAfipDropboxSubidaAt: "2026-11-02" }), "constancia_cuit").grupo, situacionArca(fila({ constanciaAfipDropboxSubidaAt: "2026-11-02" }), "constancia_cuit").texto], ["servicios", "CUIT validado"]);
    assert.equal(situacionArca(fila({ constanciaAfipEstado: "inactivo" }), "constancia_cuit").texto, "CUIT inactivo");
    assert.equal(situacionArca(fila({}), "constancia_cuit").texto, "CUIT sin validar");
    // El tipo no valida el CUIT: no es una falta (09/12/2026); si igual se validó, lo dice.
    assert.equal(situacionArca(fila({}), "constancia_cuit", { noValidaCuit: true }).grupo, "no_corresponde");
    assert.equal(situacionArca(fila({}), "constancia_cuit", { noValidaCuit: true }).texto, "No valida CUIT");
    // Lo que falta validar va en su propio grupo, para filtrarlo: a ésos no se les puede facturar (14/11/2026).
    assert.equal(situacionArca(fila({}), "constancia_cuit").grupo, "servicios_sin_validar");
    assert.equal(situacionArca(fila({ constanciaAfipEstado: "inactivo" }), "constancia_cuit").grupo, "servicios_sin_validar");
  });
  it("sin CUIT no va por ARCA, aunque el tipo sea de alta temprana", () => {
    assert.equal(situacionArca(fila({ sinCuit: true }), AFIP).grupo, "no_corresponde");
  });
  it("una solicitud sin aprobar no cuenta ni como alta ni como falta", () => {
    const s = situacionArca(fila({}), AFIP, { pendiente: true });
    assert.deepEqual([s.grupo, s.texto, s.detalle], ["no_corresponde", "Es solicitud", "Alta en ARCA: no dada aún"]);
    assert.equal(situacionArca(fila({}), "constancia_cuit", { pendiente: true }).detalle, "CUIT: sin validar aún");
  });
  it("un tipo sin trámite impositivo no aparece", () => {
    assert.equal(situacionArca(fila({}), undefined).grupo, "no_corresponde");
  });
});
