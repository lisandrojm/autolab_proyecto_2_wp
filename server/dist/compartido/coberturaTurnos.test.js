/**
 *   npx tsx --test src/compartido/coberturaTurnos.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { huecosDeCobertura, sugerirReparto, textoDeDiasCortos } from "./coberturaTurnos.js";
const LV = [1, 2, 3, 4, 5];
const TODOS = [0, 1, 2, 3, 4, 5, 6];
const rango = (desde, hasta) => ({ tipo: "rango", desde, hasta });
const t = (startTime, endTime, days = TODOS) => ({ startTime, endTime, days });
const textos = (h) => (h || []).map((x) => x.texto);
describe("huecosDeCobertura (04/12/2026)", () => {
    it("Huidobro 08–22 con Mañana 08–16 y Tarde 14–22: sin huecos (superponerse está bien)", () => {
        assert.deepEqual(huecosDeCobertura(rango("08:00", "22:00"), TODOS, [t("08:00", "16:00"), t("14:00", "22:00")]), []);
    });
    it("Tronador 09–17 con 09–15 y 11–17: sin huecos", () => {
        assert.deepEqual(huecosDeCobertura(rango("09:00", "17:00"), LV, [t("09:00", "15:00", LV), t("11:00", "17:00", LV)]), []);
    });
    it("Huidobro con sólo Mañana: hueco 16–22 todos los días", () => {
        assert.deepEqual(textos(huecosDeCobertura(rango("08:00", "22:00"), TODOS, [t("08:00", "16:00")])), ["lun–dom 16:00–22:00"]);
    });
    it("La corte 24 hs con 06–12, 12–18, 18–00 y 00–06: sin huecos", () => {
        assert.deepEqual(huecosDeCobertura({ tipo: "24hs" }, TODOS, [t("06:00", "12:00"), t("12:00", "18:00"), t("18:00", "00:00"), t("00:00", "06:00")]), []);
    });
    it("turno sin domingo en una sede que abre el domingo: el domingo entero", () => {
        const h = huecosDeCobertura(rango("08:00", "22:00"), TODOS, [t("08:00", "22:00", [1, 2, 3, 4, 5, 6])]);
        assert.deepEqual(textos(h), ["dom sin turnos"]);
        assert.equal(h[0].sinTurnos, true);
    });
    it("sede sin horario cargado: no se controla (null), nunca 24 hs", () => {
        assert.equal(huecosDeCobertura(null, TODOS, []), null);
        assert.equal(huecosDeCobertura(undefined, TODOS, [t("08:00", "16:00")]), null);
    });
    it("cruces de medianoche: sede 18–02 cubierta por 18–23 y 22–02; el turno del sábado cubre la madrugada del domingo", () => {
        assert.deepEqual(huecosDeCobertura(rango("18:00", "02:00"), TODOS, [t("18:00", "23:00"), t("22:00", "02:00")]), []);
        // Sede 24 hs sólo sábado y domingo; un turno 22–06 el sábado y otro 06–22 los dos días: falta domingo 22–24.
        const h = huecosDeCobertura({ tipo: "24hs" }, [6, 0], [t("22:00", "06:00", [6]), t("06:00", "22:00", [6, 0])]);
        assert.deepEqual(textos(h), ["sáb 00:00–06:00", "dom 22:00–00:00"]);
    });
    it("lun–vie con un hueco y el fin de semana sin turnos, agrupados", () => {
        const h = huecosDeCobertura(rango("08:00", "17:00"), TODOS, [t("08:00", "16:00", LV)]);
        assert.deepEqual(textos(h), ["lun–vie 16:00–17:00", "sáb y dom sin turnos"]);
    });
    it("sin turnos elegidos: todo el horario", () => {
        assert.deepEqual(textos(huecosDeCobertura(rango("08:00", "22:00"), LV, [])), ["lun–vie sin turnos"]);
    });
    it("sede con horario pero sin días: abre todos los días; turno sin días cubre todos", () => {
        assert.deepEqual(huecosDeCobertura(rango("08:00", "16:00"), null, [{ startTime: "08:00", endTime: "16:00", days: [] }]), []);
    });
    it("un turno con horario roto no cubre nada (y no rompe)", () => {
        assert.deepEqual(textos(huecosDeCobertura(rango("08:00", "16:00"), [1], [t("8", "16:00")])), ["lun sin turnos"]);
    });
});
describe("textoDeDiasCortos", () => {
    it("rangos, pares y sueltos, con el domingo al final", () => {
        assert.equal(textoDeDiasCortos([1, 2, 3, 4, 5]), "lun–vie");
        assert.equal(textoDeDiasCortos([6, 0]), "sáb y dom");
        assert.equal(textoDeDiasCortos([1, 3, 5]), "lun, mié, vie");
        assert.equal(textoDeDiasCortos([0]), "dom");
    });
});
describe("sugerirReparto", () => {
    const rango = (desde, hasta) => ({ tipo: "rango", desde, hasta });
    const h24 = { tipo: "24hs" };
    const pares = (r) => (r || []).map((t) => `${t.desde}-${t.hasta}`);
    it("Huidobro 08–22, 2 turnos pisándose 2 h → 08–16 y 14–22", () => {
        assert.deepEqual(pares(sugerirReparto(rango("08:00", "22:00"), 2, 120)), ["08:00-16:00", "14:00-22:00"]);
    });
    it("Tronador 09–17, 2 turnos pisándose 4 h → 09–15 y 11–17", () => {
        assert.deepEqual(pares(sugerirReparto(rango("09:00", "17:00"), 2, 240)), ["09:00-15:00", "11:00-17:00"]);
    });
    it("24 hs, 4 turnos sin pisada → los cuatro de 6 h desde las 06", () => {
        assert.deepEqual(pares(sugerirReparto(h24, 4, 0)), ["06:00-12:00", "12:00-18:00", "18:00-00:00", "00:00-06:00"]);
    });
    it("24 hs, 3 turnos sin pisada → 06–14, 14–22, 22–06", () => {
        assert.deepEqual(pares(sugerirReparto(h24, 3, 0)), ["06:00-14:00", "14:00-22:00", "22:00-06:00"]);
    });
    it("1 turno: toda la apertura (24 hs = 06 a 06)", () => {
        assert.deepEqual(pares(sugerirReparto(rango("08:00", "22:00"), 1, 120)), ["08:00-22:00"]);
        assert.deepEqual(pares(sugerirReparto(h24, 1, 0)), ["06:00-06:00"]);
    });
    it("el redondeo a 15 min se corrige estirando el último hasta el cierre", () => {
        // 08:00–21:10 en 3 sin pisada: 263,33 min → 255 (múltiplo de 15); el último se estira a 21:10.
        const r = sugerirReparto(rango("08:00", "21:10"), 3, 0);
        assert.equal(r[0].desde, "08:00");
        assert.equal(r[r.length - 1].hasta, "21:10");
    });
    it("sede sin horario → null; pisada que no deja avanzar → []", () => {
        assert.equal(sugerirReparto(null, 2, 0), null);
        assert.deepEqual(sugerirReparto(rango("09:00", "11:00"), 2, 240), []);
    });
    it("cualquier reparto sugerido cubre la sede sin huecos", () => {
        const sedes = [rango("08:00", "22:00"), rango("09:00", "17:00"), rango("18:00", "02:00"), rango("07:30", "19:45"), h24];
        for (const s of sedes)
            for (const n of [1, 2, 3, 4])
                for (const p of [0, 60, 120, 180, 240]) {
                    const r = sugerirReparto(s, n, p);
                    if (!r || r.length === 0)
                        continue;
                    const huecos = huecosDeCobertura(s, null, r.map((t) => ({ startTime: t.desde, endTime: t.hasta })));
                    assert.deepEqual(huecos, [], `${JSON.stringify(s)} n=${n} p=${p} → ${pares(r).join(", ")}`);
                }
    });
});
