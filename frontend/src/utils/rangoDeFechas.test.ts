/** npx tsx --test src/utils/rangoDeFechas.test.ts */
import { test } from "node:test";
import assert from "node:assert/strict";
import { diaDe, enRango, seCruzaConRango } from "./rangoDeFechas";

test("un momento cuenta por su día argentino; un día suelto queda donde está", () => {
  assert.equal(diaDe("2026-12-11T01:30:00.000Z"), "2026-12-10");
  assert.equal(diaDe("2026-12-11T03:00:00.000Z"), "2026-12-11");
  assert.equal(diaDe("2026-12-10"), "2026-12-10");
  assert.equal(diaDe("10/12/2026"), "2026-12-10");
  for (const v of ["", "null", null, undefined]) assert.equal(diaDe(v), "");
});

test("las dos puntas entran, cualquiera puede faltar, y sin fecha no pasa", () => {
  const r = { desde: "2026-12-01", hasta: "2026-12-10" };
  assert.equal(enRango("2026-12-01", r), true);
  assert.equal(enRango("2026-12-10", r), true);
  assert.equal(enRango("2026-12-11", r), false);
  assert.equal(enRango("2026-11-30", r), false);
  assert.equal(enRango("2030-01-01", { desde: "2026-12-01", hasta: "" }), true);
  assert.equal(enRango("2020-01-01", { desde: "", hasta: "2026-12-10" }), true);
  assert.equal(enRango("", r), false);
});

test("en curso: alcanza con un día en común, y sin baja sigue abierto", () => {
  const r = { desde: "2026-12-05", hasta: "2026-12-10" };
  assert.equal(seCruzaConRango("2026-11-01", "2026-12-05", r), true);
  assert.equal(seCruzaConRango("2026-12-10", "2027-01-01", r), true);
  assert.equal(seCruzaConRango("2026-11-01", "2026-12-04", r), false);
  assert.equal(seCruzaConRango("2026-12-11", "", r), false);
  assert.equal(seCruzaConRango("2026-01-01", "", r), true);
  assert.equal(seCruzaConRango("", "2026-12-06", r), false);
});
