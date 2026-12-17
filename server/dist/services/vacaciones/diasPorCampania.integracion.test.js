/**
 * Los Días Extra y Días Empresa por campaña, guardados y leídos en el saldo. Contra un Mongo descartable:
 *   MONGO_PRUEBA_URI=mongodb://localhost:27027 npm run test:dias-por-campania
 * Sin MONGO_PRUEBA_URI se saltea. Datos inventados.
 */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose, { Types } from "mongoose";
import { ErrorDiasPorCampania, guardarDiasPorCampania } from "./diasPorCampania.js";
import { saldosDeVacaciones } from "./saldos.js";
import { User } from "../../models/User.js";
import { CampaniaVacaciones } from "../../models/CampaniaVacaciones.js";
const URI = process.env.MONGO_PRUEBA_URI || "";
const esLocal = /^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(URI);
describe("Días por campaña en el saldo", { skip: !URI ? "sin MONGO_PRUEBA_URI" : !esLocal ? "MONGO_PRUEBA_URI no es localhost: no se corre" : false }, () => {
    const tid = new Types.ObjectId();
    const persona = new Types.ObjectId();
    const admin = String(new Types.ObjectId());
    const saldo = async (anio) => (await saldosDeVacaciones(String(tid), tid, anio, { userIds: [persona] }))[0];
    before(async () => {
        await mongoose.connect(URI, { dbName: `prueba_dias_${Date.now()}` });
        await User.collection.insertOne({ _id: persona, tenantId: tid, firstName: "Persona", lastName: "Prueba", email: "prueba@example.com", hireDate: new Date("2020-01-01"), extraVacationDays: 7, usarDiasEmpresa: true, metadata: { activo: true } });
        await CampaniaVacaciones.collection.insertMany([
            { tenantId: tid, anio: 2026, nombre: "Campaña 2026", estado: "lanzada", createdAt: new Date("2026-11-20") },
            { tenantId: tid, anio: 2028, nombre: "Campaña 2028", estado: "borrador", createdAt: new Date("2028-09-01") },
        ]);
    });
    after(async () => {
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    });
    it("sin tocar nada, la campaña que ya existía muestra lo de la ficha y la nueva arranca en cero", async () => {
        const vieja = await saldo(2026);
        assert.deepEqual([vieja.campania, vieja.extraVacationDays, vieja.usarDiasEmpresa], ["Campaña 2026", 7, true]);
        const nueva = await saldo(2028);
        assert.deepEqual([nueva.campania, nueva.extraVacationDays, nueva.usarDiasEmpresa], ["Campaña 2028", 0, false]);
    });
    it("editar una campaña cambia su total y no la otra; el switch no pisa los días extra", async () => {
        const antes = (await saldo(2028)).calculated.totalAnnual;
        await guardarDiasPorCampania(tid, 2028, [{ userId: String(persona), diasExtra: 3 }], admin);
        await guardarDiasPorCampania(tid, 2028, [{ userId: String(persona), usarDiasEmpresa: true }], admin);
        const nueva = await saldo(2028);
        assert.deepEqual([nueva.extraVacationDays, nueva.usarDiasEmpresa, nueva.calculated.totalAnnual], [3, true, antes + 3]);
        assert.equal((await saldo(2026)).extraVacationDays, 7);
        // Con el tenant entero (la grilla) se lee igual que por persona.
        assert.equal((await saldosDeVacaciones(String(tid), tid, 2028))[0].extraVacationDays, 3);
    });
    it("un año sin campaña no se puede cargar", async () => {
        assert.equal((await saldo(2027)).campania, null);
        await assert.rejects(guardarDiasPorCampania(tid, 2027, [{ userId: String(persona), diasExtra: 1 }], admin), ErrorDiasPorCampania);
    });
});
