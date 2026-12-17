/**
 * CUMPLIMIENTO DE SUPERVISORES CON DÍAS DISTINTOS POR SEDE (04/12/2026, divisor de turnos). Integración:
 * `computeCompliance` contra una Mongo DESCARTABLE (nunca la real: se niega si la URI no es localhost).
 *
 *   docker run -d --name wp-mongo-prueba -p 27027:27017 mongo:7
 *   MONGO_PRUEBA_URI=mongodb://localhost:27027 npm run test:cumplimiento-integracion
 *
 * Sin MONGO_PRUEBA_URI el test se saltea. Huidobro con el reparto del divisor:
 *   Mañana Lu–Vi 08:00–13:40 y Sá 08:00–22:00; Tarde y Noche sólo Lu–Vi; domingo sin turnos.
 * Un coordinador por turno (el cumplimiento es por coordinador, proyecto y día).
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose, { Types } from "mongoose";
import { computeCompliance } from "./complianceService.js";
const URI = process.env.MONGO_PRUEBA_URI || "";
const esLocal = /^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(URI);
const DB = `wp_prueba_cumplimiento_${Date.now()}`;
describe("Cumplimiento con días por sede (Huidobro)", { skip: !URI ? "sin MONGO_PRUEBA_URI" : !esLocal ? "MONGO_PRUEBA_URI no es localhost: no se corre" : false }, () => {
    const T = new Types.ObjectId();
    const P = new Types.ObjectId();
    const A = new Types.ObjectId();
    const [M, TA, N] = [new Types.ObjectId(), new Types.ObjectId(), new Types.ObjectId()];
    const [cM, cT, cN] = [new Types.ObjectId(), new Types.ObjectId(), new Types.ObjectId()];
    const TODOS = [0, 1, 2, 3, 4, 5, 6];
    const LV = [1, 2, 3, 4, 5];
    before(async () => {
        await mongoose.connect(URI, { dbName: DB });
        const db = mongoose.connection.db;
        const ahora = new Date();
        await db.collection("tenants").insertOne({ _id: T, name: "Prueba", slug: "prueba", status: "active", isActive: true });
        await db.collection("areas").insertOne({ _id: A, tenantId: T, name: "Edición" });
        await db.collection("shifts").insertMany([
            { _id: M, tenantId: T, name: "Mañana", startTime: "06:00", endTime: "12:00", days: TODOS, horariosPorSede: [] },
            { _id: TA, tenantId: T, name: "Tarde", startTime: "12:00", endTime: "18:00", days: TODOS, horariosPorSede: [] },
            { _id: N, tenantId: T, name: "Noche", startTime: "18:00", endTime: "00:00", days: TODOS, horariosPorSede: [] },
        ]);
        const coordinadores = [
            [cM, "Mañana"],
            [cT, "Tarde"],
            [cN, "Noche"],
        ];
        await db.collection("users").insertMany(coordinadores.map(([_id, lastName]) => ({ _id, tenantId: T, firstName: "Coord", lastName, email: `${lastName.toLowerCase()}@prueba.local` })));
        await db.collection("projects").insertOne({
            _id: P,
            tenantId: T,
            name: "HUIDOBRO DIVISOR",
            status: "active",
            activityLogConfig: { schedule: { type: "daily" } },
            metadata: {
                sedeIds: [3],
                sedeId: 3,
                horariosPorSede: [
                    { sedeId: 3, shiftId: M, startTime: "08:00", endTime: "13:40", dias: LV },
                    { sedeId: 3, shiftId: M, startTime: "08:00", endTime: "22:00", dias: [6] },
                    { sedeId: 3, shiftId: TA, startTime: "13:40", endTime: "17:20", dias: LV },
                    { sedeId: 3, shiftId: N, startTime: "17:20", endTime: "22:00", dias: LV },
                ],
            },
            areasConfig: [{ areaId: A, shiftIds: [M, TA, N] }],
            coordinatorAssignments: [
                { areaId: A, shiftId: M, userId: cM, sedeId: 3 },
                { areaId: A, shiftId: TA, userId: cT, sedeId: 3 },
                { areaId: A, shiftId: N, userId: cN, sedeId: 3 },
            ],
            createdAt: ahora,
            updatedAt: ahora,
        });
    });
    after(async () => {
        if (mongoose.connection.readyState === 1) {
            await mongoose.connection.db.dropDatabase();
            await mongoose.disconnect();
        }
    });
    // 2026-11-23 es lunes; 28 sábado, 29 domingo.
    const desde = "2026-11-23";
    const hasta = "2026-11-29";
    it("Mañana espera el sábado; Tarde y Noche no; nadie el domingo", async () => {
        const r = await computeCompliance(T, { from: desde, to: hasta });
        const esperadas = (u) => r.coordinators.find((c) => c.userId === String(u))?.projects[0]?.expectedDates || [];
        assert.deepEqual(esperadas(cM), ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28"]);
        assert.deepEqual(esperadas(cT), ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27"]);
        assert.deepEqual(esperadas(cN), ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27"]);
        const dia = (d) => r.calendar.find((x) => x.date === d);
        assert.equal(dia("2026-11-28").expected, 1, "sábado: sólo la de Mañana");
        assert.deepEqual(dia("2026-11-28").missingCells.map((c) => c.userId), [String(cM)]);
        assert.equal(dia("2026-11-29").expected, 0, "domingo: ninguna");
        assert.equal(dia("2026-11-29").status, "none");
        assert.equal(dia("2026-11-24").expected, 3);
    });
    it("turnosInfo lleva los días de cada turno en el proyecto, no los del catálogo", async () => {
        const r = await computeCompliance(T, { from: desde, to: hasta });
        const info = (u) => r.coordinators.find((c) => c.userId === String(u))?.projects[0]?.turnosInfo;
        assert.deepEqual(info(cM), [{ name: "Mañana", days: [1, 2, 3, 4, 5, 6] }]);
        assert.deepEqual(info(cT), [{ name: "Tarde", days: LV }]);
    });
});
