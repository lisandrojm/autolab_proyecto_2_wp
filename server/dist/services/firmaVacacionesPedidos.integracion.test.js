/**
 * LO QUE ESPERA LA FIRMA Y LO QUE VUELVE FIRMADO (11/12/2026). Contra un Mongo descartable:
 *   docker run -d --name wp-mongo-prueba -p 27027:27017 mongo:7
 *   MONGO_PRUEBA_URI=mongodb://localhost:27027 npm run test:firma-vacaciones
 * Sin MONGO_PRUEBA_URI se saltea. Datos inventados.
 */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose, { Types } from "mongoose";
import { documentosEsperandoFirma, marcarFirmado } from "./firmaVacacionesPedidos.js";
import { Vacation } from "../models/Vacation.js";
import { DocumentoGenerado } from "../models/DocumentoGenerado.js";
import { UserVacationBalance } from "../models/UserVacationBalance.js";
const URI = process.env.MONGO_PRUEBA_URI || "";
const esLocal = /^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(URI);
describe("Firma de vacaciones por Dropbox Sign, con el interruptor apagado", { skip: !URI ? "sin MONGO_PRUEBA_URI" : !esLocal ? "MONGO_PRUEBA_URI no es localhost: no se corre" : false }, () => {
    const tenantId = new Types.ObjectId();
    const userId = new Types.ObjectId();
    const vacacion = (status, signatureStatus) => ({ _id: new Types.ObjectId(), tenantId, userId, vacationNumber: "X", status, signatureStatus, requiresSignature: true, startDate: new Date("2027-01-04"), endDate: new Date("2027-01-17"), daysRequested: 14, reason: "x", balance: 21, diasDeVacacionesAnuales: 21, level: "x", position: "x", userName: "Persona Prueba" });
    const enviada = vacacion("approved", "sent");
    const enOutbox = vacacion("approved", "pending");
    const firmada = vacacion("approved", "signed");
    const rechazada = vacacion("rejected", "sent");
    before(async () => {
        await mongoose.connect(URI, { dbName: `prueba_firma_${Date.now()}` });
        await Vacation.collection.insertMany([enviada, enOutbox, firmada, rechazada]);
        await DocumentoGenerado.collection.insertMany([enviada, enOutbox, firmada, rechazada].map((v, i) => ({ tenantId, codigo: `ID-00000${i + 1}`, clase: "vacacion", refId: v._id })));
        // El saldo a mano, como lo dejó la aprobación: los 14 días ya están en tomados.
        await UserVacationBalance.collection.insertOne({ tenantId, userId, year: 2027, totalAnnual: 21, taken: 14, pending: 0, available: 7 });
    });
    after(async () => {
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    });
    it("esperan la firma la enviada y la del Outbox, no la firmada ni la rechazada", async () => {
        assert.deepEqual((await documentosEsperandoFirma(tenantId)).map((d) => d.codigo).sort(), ["ID-000001", "ID-000002"]);
    });
    it("al volver firmada queda «signed», deja de esperar y no mueve el saldo otra vez", async () => {
        assert.match(await marcarFirmado({ clase: "vacacion", refId: enviada._id }), /quedó firmada/);
        assert.equal((await Vacation.findById(enviada._id).lean()).signatureStatus, "signed");
        assert.deepEqual((await documentosEsperandoFirma(tenantId)).map((d) => d.codigo), ["ID-000002"]);
        const saldo = await UserVacationBalance.findOne({ tenantId, userId }).lean();
        assert.deepEqual([saldo.taken, saldo.pending, saldo.available], [14, 0, 7]);
        assert.equal(await marcarFirmado({ clase: "vacacion", refId: enviada._id }), "", "repetirlo no hace nada");
    });
});
