import { test } from "node:test";
import assert from "node:assert/strict";
import { enTandasParalelas } from "./enTandasParalelas.js";
test("parte en tandas del tamaño pedido y junta todo en orden", async () => {
    const vistas = [];
    const r = await enTandasParalelas([1, 2, 3, 4, 5], 2, async (t) => {
        vistas.push(t);
        return t.map((x) => x * 10);
    });
    assert.deepEqual(vistas, [[1, 2], [3, 4], [5]]);
    assert.deepEqual(r, [10, 20, 30, 40, 50]);
});
test("sin nada no consulta", async () => {
    let llamadas = 0;
    assert.deepEqual(await enTandasParalelas([], 10, async () => (llamadas++, [])), []);
    assert.equal(llamadas, 0);
});
