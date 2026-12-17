/**
 *   npm run test:escalera
 *   (= npx tsx --test src/compartido/escaleraContratacion.test.ts src/utils/antiguedadEscalera.test.ts)
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CONFIG_ESCALERA_POR_DEFECTO, DIAS_POR_MES, entraEnLaEscalera, finDePlazo, finDePrueba, finDeMesMasCercano, ultimoDiaDelMes, normalizarConfigEscalera, tipoEnLaEscalera, plazoEnMeses, sugerirPlazo, validarConfigEscalera, } from "./escaleraContratacion.js";
const TIPO = "aaaaaaaaaaaaaaaaaaaaaaaa";
const INDETERMINADO = "bbbbbbbbbbbbbbbbbbbbbbbb";
const A_PRUEBA = "cccccccccccccccccccccccc";
const CONFIG = { ...CONFIG_ESCALERA_POR_DEFECTO, activo: true, tipoIndeterminadoId: INDETERMINADO, tipoAPruebaId: A_PRUEBA, tiposIncluidosIds: [TIPO] };
const INICIO = "2026-12-01";
const sugerir = (antiguedadDias, ultimoPlazoMeses, extra = {}) => sugerirPlazo({ config: CONFIG, antiguedadDias, ultimoPlazoMeses, inicio: INICIO, tipoActualId: TIPO, ...extra });
const codigos = (s) => s.alertas.map((a) => a.codigo);
/** Días de N meses «justos», como los cuenta ARCA (días enteros). */
const mesesJustos = (n) => Math.round(n * DIAS_POR_MES);
/*
  LOS 15 CASOS REALES DEL BRIEF (días de antigüedad al inicio / último plazo → plazo sugerido). Van uno por uno y con
  nombre para compararlos contra «Por vencer» cuando se prenda la escalera.
*/
describe("casos reales del brief (hitos de fábrica, tope 6)", () => {
    const casos = [
        [156, 1, 2],
        [353, 1, 6],
        [416, 1, 4],
        [105, 1, 4],
        [399, 1, 5],
        [203, 1, 5],
        [296, 1, 2],
        [192, 1, 6],
        [310, 1, 2],
        [393, 1, 5],
        [302, 3, 3],
        [464, 3, 3],
        [413, 3, 4],
        [398, 3, 5],
        [478, 3, 3],
    ];
    for (const [dias, ultimo, esperado] of casos) {
        it(`${dias} días / último ${ultimo} → ${esperado}`, () => {
            const s = sugerir(dias, ultimo);
            assert.equal(s.resultado, "plazo_fijo");
            assert.equal(s.tipoId, TIPO);
            assert.equal(s.plazoMeses, esperado, s.motivo);
            assert.equal(s.fin, finDePlazo(INICIO, esperado));
        });
    }
});
/*
  REVISIÓN DEL USUARIO (29/11/2026): antes del primer hito no se salta al siguiente, y «falta menos de un mes» usa la
  misma tolerancia de un día que el umbral.
*/
describe("antes del primer hito", () => {
    for (const dias of [1, 15, 29]) {
        it(`${dias} días → 1 mes, al primer hito, sin alternativa «a prueba»`, () => {
            const s = sugerir(dias, null);
            assert.equal(s.resultado, "plazo_fijo");
            assert.equal(s.plazoMeses, 1, s.motivo);
            assert.equal(s.hito, 1);
            assert.equal(s.alternativa, null);
            assert.equal(s.fin, "2026-12-31");
        });
    }
    it("31 días → 3 meses (ya pasó el primer hito: al de 4)", () => {
        const s = sugerir(31, 1);
        assert.equal(s.plazoMeses, 3, s.motivo);
        assert.equal(s.hito, 4);
    });
    it("30 días, a menos de un día del primer hito, cuenta como alcanzado → 3", () => {
        assert.equal(sugerir(30, 1).plazoMeses, 3);
    });
});
describe("«falta menos de un mes» con la tolerancia de un día", () => {
    it("11 meses justos y hito 12 → 1 mes, sin saltar a 18", () => {
        const s = sugerir(mesesJustos(11), 1);
        assert.equal(s.plazoMeses, 1, s.motivo);
        assert.equal(s.hito, 12);
    });
    it("con dos días menos de lo que falta para un mes, sí salta", () => {
        // Al hito de 12 le faltan 28,3 días: menos de un mes → al de 18.
        const s = sugerir(Math.round(12 * DIAS_POR_MES) - 28, 1);
        assert.equal(s.hito, 18);
        assert.equal(s.plazoMeses, 6);
    });
});
describe("bordes de los hitos", () => {
    it("16 meses justos → 2 (al hito de 18)", () => {
        const s = sugerir(mesesJustos(16), 1);
        assert.equal(s.plazoMeses, 2);
        assert.equal(s.hito, 18);
    });
    it("18 meses justos → 6 (al de 24; el redondeo no cuenta como pasarse)", () => {
        const s = sugerir(mesesJustos(18), 1);
        assert.equal(s.plazoMeses, 6);
        assert.equal(s.hito, 24);
        assert.ok(!codigos(s).includes("recorte_umbral"));
        assert.ok(codigos(s).includes("llega_al_umbral"));
    });
    it("también con un día menos de 18 meses: el hito de 18 queda a menos de un mes", () => {
        assert.equal(sugerir(mesesJustos(18) - 1, 1).plazoMeses, 6);
    });
});
describe("sin antigüedad", () => {
    it("0 días → plazo fijo de 1 mes, con el «a prueba» como alternativa", () => {
        const s = sugerir(0, null);
        assert.equal(s.resultado, "plazo_fijo");
        assert.equal(s.plazoMeses, 1);
        assert.equal(s.tipoId, TIPO);
        assert.equal(s.fin, "2026-12-31");
        assert.equal(s.alternativa?.tipoId, A_PRUEBA);
    });
    it("sin tipo «a prueba» configurado, no hay alternativa", () => {
        const s = sugerirPlazo({ config: { ...CONFIG, tipoAPruebaId: null }, antiguedadDias: 0, ultimoPlazoMeses: null, inicio: INICIO, tipoActualId: TIPO });
        assert.equal(s.alternativa, null);
    });
    it("sin datos (sin CUIL) → no hay sugerencia", () => {
        const s = sugerir(null, null);
        assert.equal(s.resultado, "sin_datos");
        assert.equal(s.plazoMeses, null);
        assert.deepEqual(codigos(s), ["sin_datos"]);
    });
});
describe("el umbral de 24 meses", () => {
    it(">= 24 meses → indeterminado con alerta", () => {
        for (const dias of [mesesJustos(24), 800, 2000]) {
            const s = sugerir(dias, 3);
            assert.equal(s.resultado, "indeterminado");
            assert.equal(s.tipoId, INDETERMINADO);
            assert.equal(s.plazoMeses, null);
            assert.equal(s.fin, null);
            assert.ok(codigos(s).includes("umbral"));
        }
    });
    it("23,5 meses → indeterminado con alerta (al último hito le falta menos de un mes)", () => {
        const s = sugerir(Math.round(23.5 * DIAS_POR_MES), 3);
        assert.equal(s.resultado, "indeterminado");
        assert.equal(s.tipoId, INDETERMINADO);
        assert.ok(codigos(s).includes("sin_hito_siguiente"));
    });
    it("sin tipo indeterminado configurado, avisa", () => {
        const s = sugerirPlazo({ config: { ...CONFIG, tipoIndeterminadoId: null }, antiguedadDias: 800, ultimoPlazoMeses: 3, inicio: INICIO, tipoActualId: TIPO });
        assert.equal(s.tipoId, null);
        assert.ok(codigos(s).includes("sin_tipo_indeterminado"));
    });
    it("último plazo 5 con antigüedad 22 → se recorta a 2 (no pasa de 24)", () => {
        const s = sugerir(mesesJustos(22), 5);
        assert.equal(s.plazoMeses, 2);
        assert.ok(codigos(s).includes("recorte_umbral"));
        assert.ok(codigos(s).includes("llega_al_umbral"));
    });
    it("el redondeo tampoco pasa el umbral: 18,5 meses → 5, no 6", () => {
        assert.equal(sugerir(Math.round(18.5 * DIAS_POR_MES), 1).plazoMeses, 5);
    });
});
describe("no bajar, topes", () => {
    it("no baja del último plazo aunque pase el tope de 6", () => {
        // 5,1 meses: al hito de 7 faltan 1,9 → 2; el último fue de 8 → 8.
        assert.equal(sugerir(156, 8).plazoMeses, 8);
    });
    it("tope duro de 11: con un anterior de 12 o más se sugieren 11, con alerta", () => {
        for (const ultimo of [12, 14]) {
            const s = sugerir(100, ultimo);
            assert.equal(s.plazoMeses, 11);
            assert.ok(codigos(s).includes("tope_duro"));
        }
    });
    it("tope de salto: no sube más de N sobre el último", () => {
        const s = sugerirPlazo({ config: { ...CONFIG, topeSaltoMeses: 2 }, antiguedadDias: 353, ultimoPlazoMeses: 1, inicio: INICIO, tipoActualId: TIPO });
        assert.equal(s.plazoMeses, 3);
    });
    it("sin tope de salto, salta lo que diga el hito", () => {
        assert.equal(sugerir(353, 1).plazoMeses, 6);
    });
});
describe("fin del proyecto", () => {
    it("fin de proyecto anterior al vencimiento sugerido → se recorta al fin de proyecto", () => {
        const s = sugerir(353, 1, { finProyecto: "2027-02-15" });
        assert.equal(s.fin, "2027-02-15");
        assert.equal(s.plazoMeses, 3);
        assert.ok(codigos(s).includes("recorte_fin_proyecto"));
    });
    it("fin de proyecto vencido (anterior al inicio, como LN+ con 22/02/2025) → no se recorta y se avisa", () => {
        const s = sugerir(353, 1, { finProyecto: "2025-02-22" });
        assert.equal(s.plazoMeses, 6);
        assert.equal(s.fin, finDePlazo(INICIO, 6));
        assert.ok(codigos(s).includes("fin_proyecto_vencido"));
        assert.ok(!codigos(s).includes("recorte_fin_proyecto"));
    });
    it("fin de proyecto después del vencimiento: no cambia nada", () => {
        const s = sugerir(353, 1, { finProyecto: "2030-01-01" });
        assert.equal(s.plazoMeses, 6);
        assert.deepEqual(codigos(s), []);
    });
});
describe("contrato anterior que no se cumplió", () => {
    it("mismo plazo que el anterior, sin avanzar, y el motivo lo dice", () => {
        const s = sugerir(353, 3, { anteriorCumplido: false });
        assert.equal(s.plazoMeses, 3);
        assert.ok(codigos(s).includes("anterior_no_cumplido"));
        assert.match(s.motivo, /no se avanza/);
    });
    it("igual nunca pasa el umbral", () => {
        assert.equal(sugerir(mesesJustos(22), 5, { anteriorCumplido: false }).plazoMeses, 2);
    });
});
/* FIN DE MES (29/11/2026, prendido de fábrica): el vencimiento sugerido se corre al último día del mes en que cae. */
describe("terminar a fin de mes", () => {
    const con = (finDeMes, extra) => sugerirPlazo({ config: { ...CONFIG, terminarAFinDeMes: finDeMes }, antiguedadDias: 156, ultimoPlazoMeses: 1, inicio: "2026-11-29", tipoActualId: TIPO, ...extra });
    it("alta 29/11 y 2 meses → 31/01 en vez de 28/01", () => {
        const s = con(true, {});
        assert.equal(s.plazoMeses, 2);
        assert.equal(s.fin, "2027-01-31");
        assert.match(s.motivo, /fin de mes/);
    });
    it("apagado, queda el día anterior al mismo día: 28/01", () => {
        assert.equal(con(false, {}).fin, "2027-01-28");
    });
    it("prendido de fábrica", () => {
        assert.equal(CONFIG_ESCALERA_POR_DEFECTO.terminarAFinDeMes, true);
        assert.equal(normalizarConfigEscalera({}).terminarAFinDeMes, true);
        assert.equal(normalizarConfigEscalera({ terminarAFinDeMes: false }).terminarAFinDeMes, false);
    });
    it("con alta un día 1 no cambia nada (ya termina a fin de mes)", () => {
        assert.equal(sugerir(353, 1).fin, "2027-05-31");
    });
    it("el fin del proyecto se respeta igual", () => {
        const s = con(true, { finProyecto: "2027-01-20" });
        assert.equal(s.fin, "2027-01-20");
        assert.ok(s.alertas.some((a) => a.codigo === "recorte_fin_proyecto"));
    });
    it("un fin de proyecto entre el plazo y el fin de mes también recorta", () => {
        assert.equal(con(true, { finProyecto: "2027-01-30" }).fin, "2027-01-30");
    });
    it("no se lleva a fin de mes si eso pasa los 24 meses", () => {
        // 22 meses justos y último plazo 5 → 2 meses; desde el 20/11 vence el 19/01 y llevarlo al 31/01 pasaría los 24.
        const s = sugerirPlazo({ config: CONFIG, antiguedadDias: mesesJustos(22), ultimoPlazoMeses: 5, inicio: "2026-11-20", tipoActualId: TIPO });
        assert.equal(s.plazoMeses, 2);
        assert.equal(s.fin, "2027-01-19");
        assert.match(s.motivo, /No se lleva a fin de mes/);
    });
    it("redondear para abajo nunca pasa los 24 meses: desde el 15/11 vence el 14/01 y queda el 31/12", () => {
        const s = sugerirPlazo({ config: CONFIG, antiguedadDias: mesesJustos(22), ultimoPlazoMeses: 5, inicio: "2026-11-15", tipoActualId: TIPO });
        assert.equal(s.fin, "2026-12-31");
    });
});
/* FIN DE MES MÁS CERCANO (30/11/2026): del 1 al 15 al mes anterior, del 16 en adelante a ese mes. */
describe("fin de mes más cercano", () => {
    const con = (inicio, plazo) => sugerirPlazo({ config: CONFIG, antiguedadDias: 0, ultimoPlazoMeses: null, inicio, tipoActualId: TIPO, ...(plazo > 1 ? { antiguedadDias: 156, ultimoPlazoMeses: plazo } : {}) });
    it("alta 10/12 + 1 mes → 31/12 (vence el 09/01: al mes anterior)", () => {
        assert.equal(finDeMesMasCercano("2026-12-10", "2027-01-09"), "2026-12-31");
        assert.equal(con("2026-12-10", 1).fin, "2026-12-31");
    });
    it("alta 29/11 + 2 meses → 31/01 (vence el 28/01)", () => {
        assert.equal(finDeMesMasCercano("2026-11-29", "2027-01-28"), "2027-01-31");
        assert.equal(con("2026-11-29", 2).fin, "2027-01-31");
    });
    it("alta 20/12 + 1 mes → 31/01 (vence el 19/01)", () => {
        assert.equal(finDeMesMasCercano("2026-12-20", "2027-01-19"), "2027-01-31");
        assert.equal(con("2026-12-20", 1).fin, "2027-01-31");
    });
    it("alta 01/12 + 1 mes → 31/12 (ya vence a fin de mes)", () => {
        assert.equal(finDeMesMasCercano("2026-12-01", "2026-12-31"), "2026-12-31");
        assert.equal(con("2026-12-01", 1).fin, "2026-12-31");
    });
    it("el día 15 va para abajo, el 16 para arriba", () => {
        assert.equal(finDeMesMasCercano("2026-11-16", "2026-12-15"), "2026-11-30");
        assert.equal(finDeMesMasCercano("2026-11-17", "2026-12-16"), "2026-12-31");
    });
    it("nunca en el mes del alta con menos de 15 días: alta 16/02 + 1 mes → 31/03, no 28/02", () => {
        assert.equal(finDeMesMasCercano("2027-02-16", "2027-03-15"), "2027-03-31");
        // Con 15 días o más en el mes del alta, sí: alta 14/02 → 28/02 son 15 días.
        assert.equal(finDeMesMasCercano("2027-02-14", "2027-03-13"), "2027-02-28");
    });
    it("nunca antes del alta", () => {
        assert.ok(finDeMesMasCercano("2026-12-31", "2027-01-05") >= "2026-12-31");
        assert.equal(finDeMesMasCercano("2026-12-31", "2027-01-05"), "2027-01-31");
    });
});
describe("período de prueba", () => {
    it("termina N meses calendario después del alta, sin correrse a fin de mes", () => {
        assert.equal(finDePrueba("2026-12-01", 6), "2027-05-31");
        assert.equal(finDePrueba("2026-11-15", 6), "2027-05-14");
        assert.equal(finDePrueba("2026-11-15", 12), "2027-11-14");
    });
    it("6 meses de fábrica; de 1 a 12", () => {
        assert.equal(normalizarConfigEscalera({}).mesesDePrueba, 6);
        assert.equal(normalizarConfigEscalera({ mesesDePrueba: 8 }).mesesDePrueba, 8);
        assert.match(validarConfigEscalera({ ...CONFIG, mesesDePrueba: 13 }), /1 a 12/);
        assert.match(validarConfigEscalera({ ...CONFIG, mesesDePrueba: 0 }), /1 a 12/);
    });
    it("el último día del mes", () => {
        assert.equal(ultimoDiaDelMes("2027-01-28"), "2027-01-31");
        assert.equal(ultimoDiaDelMes("2028-02-03"), "2028-02-29");
    });
});
describe("fechas", () => {
    it("meses calendario: el día anterior al mismo día N meses después", () => {
        assert.equal(finDePlazo("2026-12-01", 2), "2027-01-31");
        assert.equal(finDePlazo("2026-12-15", 1), "2027-01-14");
        assert.equal(finDePlazo("2026-06-01", 6), "2026-11-30");
    });
    it("si ese día no existe, termina el último día del mes", () => {
        assert.equal(finDePlazo("2027-01-31", 1), "2027-02-28");
        assert.equal(finDePlazo("2028-01-30", 1), "2028-02-29");
    });
    it("el plazo de un contrato en meses, redondeado y 1 como mínimo", () => {
        assert.equal(plazoEnMeses("2026-10-01", "2026-10-31"), 1);
        assert.equal(plazoEnMeses("2026-02-01", "2026-02-28"), 1);
        assert.equal(plazoEnMeses("2026-01-01", "2026-03-31"), 3);
        assert.equal(plazoEnMeses("2026-01-01", "2026-01-05"), 1);
    });
});
describe("alcance y configuración", () => {
    it("un tipo entra sólo si está tildado y sigue siendo elegible; de fábrica, ninguno", () => {
        assert.deepEqual(CONFIG_ESCALERA_POR_DEFECTO.tiposIncluidosIds, []);
        assert.equal(tipoEnLaEscalera(CONFIG_ESCALERA_POR_DEFECTO, TIPO, true), false);
        assert.equal(tipoEnLaEscalera(CONFIG, TIPO, true), true);
        assert.equal(tipoEnLaEscalera(CONFIG, TIPO, false), false);
        assert.equal(tipoEnLaEscalera(CONFIG, A_PRUEBA, true), false);
        assert.equal(tipoEnLaEscalera(CONFIG, null, true), false);
    });
    it("la lista de tipos se normaliza: ids válidos, sin repetir", () => {
        assert.deepEqual(normalizarConfigEscalera({ tiposIncluidosIds: [TIPO, TIPO, "x", null, A_PRUEBA] }).tiposIncluidosIds, [TIPO, A_PRUEBA]);
    });
    it("para prender hay que tildar al menos un tipo", () => {
        assert.match(validarConfigEscalera({ ...CONFIG, tiposIncluidosIds: [] }), /al menos un tipo/);
        assert.equal(validarConfigEscalera({ ...CONFIG, activo: false, tiposIncluidosIds: [] }), null);
    });
    it("sólo alta temprana que no es tiempo indeterminado", () => {
        assert.equal(entraEnLaEscalera({ esTiempoIndeterminado: false }, "alta_temprana_afip"), true);
        assert.equal(entraEnLaEscalera({ esTiempoIndeterminado: true }, "alta_temprana_afip"), false);
        assert.equal(entraEnLaEscalera({ esTiempoIndeterminado: false }, "constancia_cuit"), false);
        assert.equal(entraEnLaEscalera({ esTiempoIndeterminado: false }, null), false);
        assert.equal(entraEnLaEscalera(null, "alta_temprana_afip"), false);
    });
    it("lo que falta se completa con los valores de fábrica, todo apagado", () => {
        const c = normalizarConfigEscalera({});
        assert.deepEqual(c, CONFIG_ESCALERA_POR_DEFECTO);
        assert.equal(c.activo, false);
        assert.equal(c.preavisoActivo, false);
    });
    it("el preaviso se prende sin la escalera", () => {
        const c = normalizarConfigEscalera({ preavisoActivo: true });
        assert.equal(c.preavisoActivo, true);
        assert.equal(c.activo, false);
        assert.equal(validarConfigEscalera(c), null);
    });
    it("valida hitos, topes y tipos", () => {
        assert.match(validarConfigEscalera({ ...CONFIG, hitosMeses: [1, 4, 4] }), /menor a mayor/);
        assert.match(validarConfigEscalera({ ...CONFIG, topeMeses: 12 }), /1 a 11/);
        assert.match(validarConfigEscalera({ ...CONFIG, tipoIndeterminadoId: null }), /tiempo indeterminado/);
        assert.match(validarConfigEscalera({ ...CONFIG, tipoAPruebaId: INDETERMINADO }), /distintos/);
        assert.equal(validarConfigEscalera(CONFIG), null);
    });
});
