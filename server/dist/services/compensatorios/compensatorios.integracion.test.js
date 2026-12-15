/**
 * Banco de Compensatorios: parte → movimiento → validación → saldo. Contra un Mongo descartable:
 *   MONGO_PRUEBA_URI=mongodb://localhost:27027 npm run test:compensatorios-integracion
 * Sin MONGO_PRUEBA_URI se saltea. Datos inventados.
 */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose, { Types } from "mongoose";
import { Request } from "../../models/Request.js";
import { Holiday } from "../../models/Holiday.js";
import { MovimientoCompensatorio } from "../../models/MovimientoCompensatorio.js";
import UserProject from "../../models/UserProject.js";
import { sincronizarNovedad } from "./desdeNovedades.js";
import { validarEnLote, altaManual } from "./validacion.js";
import { resumenDePersona } from "./banco.js";
const URI = process.env.MONGO_PRUEBA_URI || "";
const esLocal = /^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(URI);
describe("Banco de Compensatorios: desde los partes", { skip: !URI ? "sin MONGO_PRUEBA_URI" : !esLocal ? "MONGO_PRUEBA_URI no es localhost: no se corre" : false }, () => {
    const tid = new Types.ObjectId();
    const proyecto = new Types.ObjectId();
    const supervisor = new Types.ObjectId();
    const ana = new Types.ObjectId(); // lunes a viernes
    const beto = new Types.ObjectId(); // rotativo
    const movsDe = (u) => MovimientoCompensatorio.find({ tenantId: tid, userId: u }).lean();
    const parte = async (date, attendance) => (await Request.collection.insertOne({ tenantId: tid, userId: supervisor, projectId: proyecto, date, reportNumber: `PRU-REG-${date}-${new Types.ObjectId()}`, attendance: attendance.map((a) => ({ _id: new Types.ObjectId(), ...a })) })).insertedId;
    before(async () => {
        await mongoose.connect(URI, { dbName: `prueba_compensatorios_${Date.now()}` });
        await Holiday.collection.insertOne({ tenantId: tid, date: new Date("2026-12-08T03:00:00Z"), name: "Inmaculada Concepción", type: "Nacional" });
        const contrato = (extra) => ({ fecha_alta_contrato: "2026-01-01", fecha_baja_contrato: "2026-12-31", estadoContrato: "VIGENTE", ...extra });
        await UserProject.collection.insertMany([
            { projectId: proyecto, userId: ana, contracts: [contrato({ dias_semana: [1, 2, 3, 4, 5], dias_rotativos: false })] },
            { projectId: proyecto, userId: beto, contracts: [contrato({ dias_semana: [0, 1, 2, 3, 4, 5, 6], dias_rotativos: true })] },
        ]);
    });
    after(async () => {
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    });
    it("feriado trabajado genera por validar, para todos los presentes", async () => {
        const id = await parte("2026-12-08", [
            { employeeId: ana, status: "present" },
            { employeeId: beto, status: "present" },
        ]);
        const acciones = await sincronizarNovedad(tid, id);
        assert.equal(acciones.filter((a) => a.accion === "generar").length, 2);
        const [m] = await movsDe(ana);
        assert.deepEqual([m.tipo, m.estado, m.vencimiento], ["HOLIDAY_WORKED", "PENDING_VALIDATION", "2027-03-31"]);
        assert.deepEqual((m.validadores || []).map(String), [String(supervisor)]);
        // Idempotente: reprocesar no duplica.
        assert.equal((await sincronizarNovedad(tid, id)).length, 0);
        assert.equal((await movsDe(ana)).length, 1);
    });
    it("franco: el sábado genera para el fijo, no para el rotativo", async () => {
        const id = await parte("2026-12-12", [
            { employeeId: ana, status: "present" },
            { employeeId: beto, status: "present" },
        ]);
        await sincronizarNovedad(tid, id);
        assert.equal((await movsDe(ana)).filter((m) => m.tipo === "REST_DAY_WORKED").length, 1);
        assert.equal((await movsDe(beto)).filter((m) => m.tipo === "REST_DAY_WORKED").length, 0);
    });
    it("editar el parte y sacarlo de presente anula lo generado", async () => {
        const id = await parte("2026-12-19", [{ employeeId: ana, status: "present" }]);
        await sincronizarNovedad(tid, id);
        await Request.collection.updateOne({ _id: id }, { $set: { attendance: [{ _id: new Types.ObjectId(), employeeId: ana, status: "absent", absenceReason: "Enfermedad" }] } });
        await sincronizarNovedad(tid, id);
        const m = (await movsDe(ana)).find((x) => x.fechaOrigen === "2026-12-19");
        assert.equal(m.estado, "CANCELLED");
    });
    it("validar suma al saldo; el parte con «Compensatorios» descuenta aunque no haya solicitud", async () => {
        const pendientes = (await movsDe(ana)).filter((m) => m.estado === "PENDING_VALIDATION").map((m) => String(m._id));
        const r = await validarEnLote(tid, pendientes, "confirmar", String(supervisor), false);
        assert.equal(r.hechos, 2);
        assert.equal((await resumenDePersona(tid, ana, "2026-12-21")).resumen.saldo, 2);
        const id = await parte("2026-12-22", [{ employeeId: ana, status: "absent", absenceReason: "Compensatorios" }]);
        await sincronizarNovedad(tid, id);
        assert.equal((await resumenDePersona(tid, ana, "2026-12-22")).resumen.saldo, 1);
        // Borrado el parte, vuelve el día.
        await Request.collection.deleteOne({ _id: id });
        await sincronizarNovedad(tid, id);
        assert.equal((await resumenDePersona(tid, ana, "2026-12-22")).resumen.saldo, 2);
    });
    it("sin saldo queda en negativo y se cubre al validar uno nuevo", async () => {
        const id = await parte("2026-12-23", [{ employeeId: beto, status: "absent", absenceReason: "Compensatorio" }]);
        await sincronizarNovedad(tid, id);
        assert.equal((await resumenDePersona(tid, beto, "2026-12-23")).resumen.saldo, -1);
        const pendiente = (await movsDe(beto)).find((m) => m.estado === "PENDING_VALIDATION");
        await validarEnLote(tid, [String(pendiente._id)], "confirmar", String(supervisor), false);
        const r = (await resumenDePersona(tid, beto, "2026-12-23")).resumen;
        assert.equal(r.saldo, 0);
        assert.equal((await movsDe(beto)).find((m) => m.tipo === "CONSUMPTION").sinCubrir, 0);
    });
    it("el alta manual exige comentario y no la valida quien no está en la lista", async () => {
        await assert.rejects(altaManual(tid, { userId: String(ana), cantidad: 1, fecha: "2026-12-01", comentario: " " }, String(supervisor)));
        await altaManual(tid, { userId: String(ana), cantidad: 0.5, fecha: "2026-12-01", comentario: "Saldo de planilla" }, String(supervisor));
        assert.equal((await resumenDePersona(tid, ana, "2026-12-23")).resumen.saldo, 2.5);
        const id = await parte("2026-12-08", [{ employeeId: beto, status: "present" }]);
        await sincronizarNovedad(tid, id);
        const otro = (await movsDe(beto)).filter((m) => m.estado === "PENDING_VALIDATION").map((m) => String(m._id));
        const r = await validarEnLote(tid, otro, "confirmar", String(new Types.ObjectId()), false);
        assert.equal(r.hechos, 0);
    });
});
