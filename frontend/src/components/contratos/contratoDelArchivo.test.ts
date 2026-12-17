import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { anclasDelArchivo, indiceDeContratos, type FilaBuscable } from "./contratoDelArchivo";

const fila = (x: Partial<FilaBuscable> & { id: string }): FilaBuscable & { id: string } => ({ userName: x.id, ...x });

const filas = [
  fila({ id: "costabile-2025", cuit: "20-11111111-1", userEmail: "augustocostabile30@gmail.com", fecha_alta_contrato: "2025-03-01", fecha_baja_contrato: "2025-03-31", fecha_carga: "2025-02-20" }),
  fila({ id: "costabile-2026", cuit: "20111111111", userEmail: "augustocostabile30@gmail.com", fecha_alta_contrato: "2026-12-10", fecha_baja_contrato: "2026-12-20", fecha_carga: "2026-12-01", firmaContratoNombre: "729_CDI3_Contrato_COSTABILE_AUGUSTO-CESAR_ID-000700.pdf" }),
  fila({ id: "desantis", userEmail: "franciscodesantis@hotmail.com", fecha_alta_contrato: "2026-12-10", fecha_carga: "2026-12-02", firmaReleases: [{ nombre: "724_ARGENTINA-1989-RODAJE_Release_Servicios_DE-SANTIS" }] }),
  fila({ id: "pendiente", cuit: "20111111111", solicitudPendienteId: "s1", firmaContratoNombre: "nada_ID-000999.pdf" }),
];
const buscar = indiceDeContratos(filas);

describe("contratoDelArchivo", () => {
  it("lee el código, el CUIT (no el de la empleadora), el email y las fechas", () => {
    const a = anclasDelArchivo("729_CDI3_Contrato_PEREZ_JUAN-juanp-ARROBA-gmail.com_20-11111111-1_Empresa-30712345678_D-20261210_H-20261220_ID-000123.pdf");
    assert.equal(a.codigo, "ID-000123");
    assert.equal(a.cuit, "20111111111");
    assert.equal(a.email, "juanjuanpgmailcom");
    assert.deepEqual(a.fechas, ["20261210", "20261220"]);
  });

  it("el código manda, aunque el resto del nombre diga otra cosa", () => {
    const r = buscar("Firmado_otro-nombre_ID-000700.pdf");
    assert.equal((r.contrato as any)?.id, "costabile-2026");
    assert.equal(r.por, "codigo");
  });

  it("sin código, el nombre entero del documento generado", () => {
    const r = buscar("724_ARGENTINA-1989-RODAJE_Release_Servicios_DE-SANTIS.pdf");
    assert.equal((r.contrato as any)?.id, "desantis");
    assert.equal(r.por, "nombre");
  });

  it("sin código ni nombre: la persona y la fecha de alta", () => {
    const r = buscar("729_Contrato_COSTABILE_AUGUSTO-CESAR-augustocostabile30-ARROBA-gmail.com_D-20250301_H-20250331.pdf");
    assert.equal((r.contrato as any)?.id, "costabile-2025");
    assert.equal(r.por, "anclas");
    // Por email, pegado al nombre de la persona.
    const d = buscar("724_Contrato_DE-SANTIS_FRANCISCO-franciscodesantis-ARROBA-hotmail.com_D-20261210_H-20261231.pdf");
    assert.equal((d.contrato as any)?.id, "desantis");
  });

  it("sin contrato que coincida: la persona, si se la reconoce; las solicitudes no cuentan", () => {
    const r = buscar("426_LN+_REC_SUELDO_2026_PERIODO_11_COSTABILE_20111111111.pdf");
    assert.equal(r.contrato, null);
    assert.equal((r.persona as any)?.id, "costabile-2026");
    assert.equal(buscar("nada_ID-000999.pdf").contrato, null);
    assert.deepEqual(buscar("cualquier_cosa.pdf"), { contrato: null, persona: null, por: null });
  });
});

describe("archivos de una persona (recibos de sueldo)", async () => {
  const { busquedaDePersona, busquedasDelArchivo, esDeLaPersona, periodoDelArchivo, contratoDelPeriodo } = await import("./contratoDelArchivo");
  const recibo = "426_LN+_REC_SUELDO_2026_PERIODO_11_ZUCCARELLO_GERMAN-EDGARDO_german-zuccarello-ARROBA-hotmail.com_23393409479_ID-002950.pdf";

  it("busca por el final del email y reconoce a la persona por CUIT o email", () => {
    assert.equal(busquedaDePersona(recibo), "zuccarello");
    assert.equal(busquedaDePersona("426_Contrato_RAMIREZ_LUCAS-GABRIEL-lucasgabrielramirez-ARROBA-gmail.com_D-20261206.pdf"), "lucasgabrielramirez");
    assert.equal(busquedaDePersona("x_PALOMO_ROBERTO-HORACIO_titoow.p-ARROBA-gmail.com_20378703388.pdf"), "titoow");
    assert.equal(busquedaDePersona("x_MAEDA_LUCAS-TAKESHI_lucas.maeda-ARROBA-gmail.com_20341200000.pdf"), "maeda");
    assert.equal(esDeLaPersona(recibo, { userName: "x", cuit: "23-39340947-9" }), true);
    assert.equal(esDeLaPersona(recibo, { userName: "x", cuit: "20111111111" }), false);
    assert.equal(esDeLaPersona(recibo.replace("_23393409479", ""), { userName: "x", userEmail: "german-zuccarello@hotmail.com" }), true);
  });

  it("sin CUIT ni email, por las palabras del nombre (y sin elegir si hay empate)", async () => {
    const { indiceDePersonas } = await import("./contratoDelArchivo");
    const personas = indiceDePersonas([
      { userName: "MICAELA SOL STOLTZING", userId: "m", fecha_alta_contrato: "2021-11-01" },
      { userName: "MARIA MICAELA DI PIERRO", userId: "d", fecha_alta_contrato: "2025-01-01" },
      { userName: "JUAN PEREZ", userId: "j1" },
      { userName: "JUAN PEREZ", userId: "j2" },
    ]);
    assert.equal(personas("99_PRODUCTORA_REC_SUELDO_2026_PERIODO_08_STOLTZING_Micaela_Sol Mon, 07 Sep 2026 20h51m52s.pdf")[0]?.userId, "m");
    assert.equal(personas("719_H1_REELSHORT_RELEASE_STMP_STOLTZING-MICAELA Thu, 23 Jul 2026.pdf")[0]?.userId, "m");
    assert.equal(personas("719_REELSHORT_REC_SUELDO_2026_PERIODO_07_DI_PIERRO_Maria_Micaela Thu, 13 Aug 2026.pdf")[0]?.userId, "d");
    assert.deepEqual(personas("x_REC_SUELDO_2026_PERIODO_07_PEREZ_Juan.pdf"), []);
    assert.deepEqual(personas("x_REC_SUELDO_2026_PERIODO_07_MICAELA.pdf"), []);
  });

  it("el período del recibo es su mes; si no, las fechas del nombre o la llegada", () => {
    assert.deepEqual(periodoDelArchivo(recibo), { desde: "2026-11-01", hasta: "2026-11-30" });
    assert.deepEqual(periodoDelArchivo("x_D-20261205_H-20261207.pdf"), { desde: "2026-12-05", hasta: "2026-12-07" });
    assert.deepEqual(periodoDelArchivo("sin_fechas.pdf", "2026-12-13T07:24:00Z"), { desde: "2026-12-13", hasta: "2026-12-13" });
  });

  it("elige el contrato que regía en el período", () => {
    const filas = [
      { userName: "a", fecha_alta_contrato: "2023-09-01T00:00:00.000Z", fecha_baja_contrato: "" },
      { userName: "b", fecha_alta_contrato: "2025-10-26", fecha_baja_contrato: "2025-10-26" },
      { userName: "c", fecha_alta_contrato: "2027-01-01", fecha_baja_contrato: "" },
    ];
    assert.equal(contratoDelPeriodo(filas, { desde: "2026-11-01", hasta: "2026-11-30" })?.userName, "a");
    assert.equal(contratoDelPeriodo(filas, { desde: "2025-10-26", hasta: "2025-10-26" })?.userName, "b");
    assert.equal(contratoDelPeriodo(filas.slice(1), { desde: "2026-11-01", hasta: "2026-11-30" })?.userName, "b");
    assert.equal(contratoDelPeriodo([], null), null);
  });

  it("pide al server sólo lo de cada archivo: CUIT, el pedazo del email o las palabras del nombre", () => {
    assert.deepEqual(busquedasDelArchivo("99_PRODUCTORA_REC_SUELDO_2026_PERIODO_11_CUIL-20111111111_PEREZ_JUAN.pdf"), ["20111111111"]);
    assert.deepEqual(busquedasDelArchivo(recibo), ["23393409479", "zuccarello"]);
    assert.deepEqual(busquedasDelArchivo("Contrato_LUCAS-GABRIEL-lucas.maeda-ARROBA-gmail.com.pdf"), ["maeda"]);
    assert.deepEqual(busquedasDelArchivo("719_REELSHORT_REC_SUELDO_2026_PERIODO_07_DI_PIERRO_Maria_Micaela.pdf"), ["micaela", "pierro"]);
  });
});
