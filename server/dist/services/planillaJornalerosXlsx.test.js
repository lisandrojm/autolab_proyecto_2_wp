import { test } from "node:test";
import assert from "node:assert/strict";
import { correrRefs } from "./planillaJornalerosXlsx.js";
test("correrRefs: corre lo de abajo, estira la tabla 1 y deja las otras hojas, las de arriba y los textos", () => {
    assert.equal(correrRefs("SUM(E14:E22)", 23, 2), "SUM(E14:E24)");
    assert.equal(correrRefs("IFERROR(G14/$G$23,0)", 23, 2), "IFERROR(G14/$G$25,0)");
    assert.equal(correrRefs("SUMIFS(Reporte!$J$2:$J$1000,Reporte!$G$2:$G$1000,$C40)", 23, 2), "SUMIFS(Reporte!$J$2:$J$1000,Reporte!$G$2:$G$1000,$C42)");
    assert.equal(correrRefs("'Resumen Ejecutivo'!$Q$40:$Q$70", 23, 2), "'Resumen Ejecutivo'!$Q$42:$Q$72");
    assert.equal(correrRefs("IF(F23<>D7,\"E30\",ATAN2(1,2))", 23, 2), "IF(F25<>D7,\"E30\",ATAN2(1,2))");
});
