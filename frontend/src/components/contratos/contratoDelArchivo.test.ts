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
