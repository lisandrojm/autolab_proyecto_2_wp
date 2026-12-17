/**
 * CAMPAÑAS DE UNA TEMPORADA (07/12/2026): varios borradores, una sola lanzada, borrar borradores y copiar parámetros.
 * Integración contra una Mongo DESCARTABLE (nunca la real: se niega si la URI no es localhost).
 *
 *   docker run -d --name wp-mongo-prueba -p 27027:27017 mongo:7
 *   MONGO_PRUEBA_URI=mongodb://localhost:27027 ./node_modules/.bin/tsx --test src/services/vacaciones/campaniaVacaciones.integracion.test.ts
 *
 * Sin MONGO_PRUEBA_URI el test se saltea. Las reglas puras están en `compartido/vacaciones/campania.test.ts`.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import mongoose, { Types } from "mongoose";
import { CampaniaVacaciones, InvitacionVacaciones } from "../../models/CampaniaVacaciones.js";
import { VacationConfig } from "../../models/VacationConfig.js";
import { crearCampania, eliminarCampania, lanzarCampania, resetearCampania, resetearInvitacion } from "./campaniaVacaciones.js";
import { Notification } from "../../models/Notification.js";
import { Vacation } from "../../models/Vacation.js";
import { DiasPorCampania } from "../../models/DiasPorCampania.js";
import { ErrorVacacion } from "./crearVacacion.js";
const URI = process.env.MONGO_PRUEBA_URI || "";
const esLocal = /^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(URI);
const DB = `wp_prueba_campanias_${Date.now()}`;
describe("Campañas: varios borradores, una sola lanzada por temporada", { skip: !URI ? "sin MONGO_PRUEBA_URI" : !esLocal ? "MONGO_PRUEBA_URI no es localhost: no se corre" : false }, () => {
    const T = new Types.ObjectId();
    const ADMIN = String(new Types.ObjectId());
    let lanzada;
    const cwd = process.cwd();
    before(async () => {
        // El respaldo de lo que se borra va a `migraciones-respaldo/` del directorio actual: acá, a uno temporal.
        process.chdir(os.tmpdir());
        await mongoose.connect(URI, { dbName: DB });
        await VacationConfig.collection.insertOne({ tenantId: T, campania: { activa: true, plazoParaDefinirDias: 14, avisoMinimoDias: 30, minDiasPorTramo: 7, diasDeInicio: [], tiposContratoInvitar: [], ventanaInicio: "10-01", ventanaFin: "04-30" } });
        // La lanzada de la temporada, como «Vacaciones 2026/27» en los datos reales, con una invitación.
        lanzada = await CampaniaVacaciones.create({ tenantId: T, anio: 2026, nombre: "Vacaciones 2026/27", ventanaDesde: "2026-10-01", ventanaHasta: "2027-04-30", plazoParaDefinirDias: 14, avisoMinimoDias: 30, minDiasPorTramo: 7, diasDeInicio: [1], anticipacionPersonaDias: 0, tiposContratoInvitar: [], fechaLimite: "2026-12-18", estado: "lanzada", creadaPor: new Types.ObjectId() });
        await InvitacionVacaciones.collection.insertOne({ tenantId: T, campaniaId: lanzada._id, userId: new Types.ObjectId(), nombre: "Persona", diasDisponibles: 14, estado: "invitado", fechaLimite: "2026-12-18", historial: [] });
    });
    after(async () => {
        await mongoose.connection.db?.dropDatabase().catch(() => undefined);
        await mongoose.disconnect();
        process.chdir(cwd);
    });
    it("crea dos borradores de la misma temporada aunque haya una lanzada", async () => {
        const a = await crearCampania(T, ADMIN, { copiarDe: String(lanzada._id) });
        const b = await crearCampania(T, ADMIN, { copiarDe: String(lanzada._id) });
        assert.equal(a.campania.estado, "borrador");
        assert.equal(a.campania.nombre, "Vacaciones 2026/27 (2)");
        assert.equal(b.campania.nombre, "Vacaciones 2026/27 (3)");
        await assert.rejects(crearCampania(T, ADMIN, { nombre: "vacaciones 2026/27 (2)", copiarDe: String(lanzada._id) }), /Ya hay una campaña/);
    });
    it("copiarDe copia los parámetros y no las invitaciones ni la fecha límite", async () => {
        const { campania } = await crearCampania(T, ADMIN, { nombre: "Vacaciones 2026/27 (prueba)", copiarDe: String(lanzada._id) });
        assert.equal(campania.anticipacionPersonaDias, 0);
        assert.deepEqual([...campania.diasDeInicio], [1]);
        assert.equal(campania.ventanaDesde, "2026-10-01");
        assert.equal(campania.fechaLimite ?? null, null);
        assert.equal(await InvitacionVacaciones.countDocuments({ campaniaId: campania._id }), 0);
    });
    it("no deja lanzar un borrador con otra lanzada en la temporada", async () => {
        const { campania } = await crearCampania(T, ADMIN, { nombre: "Para lanzar", copiarDe: String(lanzada._id) });
        await assert.rejects(lanzarCampania(T, String(campania._id), ADMIN), (e) => e instanceof ErrorVacacion && /Ya hay una campaña lanzada para la temporada 2026: «Vacaciones 2026\/27»/.test(e.message));
    });
    it("borra un borrador; una lanzada no se borra sin confirmar su nombre", async () => {
        const { campania } = await crearCampania(T, ADMIN, { nombre: "Para borrar", copiarDe: String(lanzada._id) });
        const r = await eliminarCampania(T, String(campania._id), ADMIN);
        assert.equal(r.eliminada, true);
        assert.equal(await CampaniaVacaciones.countDocuments({ _id: campania._id }), 0);
        await assert.rejects(eliminarCampania(T, String(lanzada._id), ADMIN), /escribí su nombre/);
        assert.equal(await CampaniaVacaciones.countDocuments({ _id: lanzada._id }), 1);
        assert.equal(await InvitacionVacaciones.countDocuments({ campaniaId: lanzada._id }), 1);
    });
});
describe("Resetear una campaña lanzada (14/12/2026)", { skip: !URI ? "sin MONGO_PRUEBA_URI" : !esLocal ? "MONGO_PRUEBA_URI no es localhost: no se corre" : false }, () => {
    const T = new Types.ObjectId();
    const ADMIN = String(new Types.ObjectId());
    const [ANA, BETO, CARLA] = [new Types.ObjectId(), new Types.ObjectId(), new Types.ObjectId()];
    let c;
    let vAna;
    const cwd = process.cwd();
    before(async () => {
        process.chdir(os.tmpdir());
        await mongoose.connect(URI, { dbName: `${DB}_reset` });
        await VacationConfig.collection.insertOne({ tenantId: T, campania: { activa: true, plazoParaDefinirDias: 14, avisoMinimoDias: 30, minDiasPorTramo: 7 } });
        c = await CampaniaVacaciones.create({ tenantId: T, anio: 2026, nombre: "Campaña de prueba", ventanaDesde: "2026-10-01", ventanaHasta: "2027-04-30", plazoParaDefinirDias: 14, avisoMinimoDias: 30, minDiasPorTramo: 7, diasDeInicio: [1], tiposContratoInvitar: [], fechaLimite: "2099-12-31", estado: "lanzada" });
        const vac = (userId, status) => ({ tenantId: T, userId, campaniaId: c._id, startDate: new Date("2027-01-04"), endDate: new Date("2027-01-10"), daysRequested: 7, status, type: "vacation" });
        // Ana propuso (pendiente) y acusó; Beto tiene una aprobada; Carla sólo acusó y tiene Elige libre.
        vAna = (await Vacation.collection.insertOne(vac(ANA, "pending"))).insertedId;
        const vBeto = (await Vacation.collection.insertOne(vac(BETO, "approved"))).insertedId;
        const base = { tenantId: T, campaniaId: c._id, diasDisponibles: 14, fechaLimite: "2099-12-31", recordatorios: [{ at: new Date(), automatico: true }] };
        await InvitacionVacaciones.collection.insertMany([
            { ...base, userId: ANA, nombre: "Ana Prueba", estado: "propuso_fechas", acuseInvitacionAt: new Date(), propuestaAt: new Date(), tramos: [{ desde: "2027-01-04", hasta: "2027-01-10", dias: 7, vacationId: vAna }], historial: [{ accion: "propuso", at: new Date() }] },
            { ...base, userId: BETO, nombre: "Beto Prueba", estado: "aprobado_notificado", acuseInvitacionAt: new Date(), tramos: [{ desde: "2027-01-04", hasta: "2027-01-10", dias: 7, vacationId: vBeto }], eleccionLibre: true, historial: [{ accion: "aprobado", at: new Date() }] },
            { ...base, userId: CARLA, nombre: "Carla Prueba", estado: "acuso_recibo", acuseInvitacionAt: new Date(), eleccionLibre: true, historial: [{ accion: "acuse", at: new Date() }] },
        ]);
        await DiasPorCampania.collection.insertOne({ _id: `${T}:${CARLA}:2026`, tenantId: T, userId: CARLA, anio: 2026, diasExtra: 3 });
    });
    after(async () => {
        await mongoose.connection.db?.dropDatabase().catch(() => undefined);
        await mongoose.disconnect();
        process.chdir(cwd);
    });
    it("en seco cuenta y no toca nada; sin el nombre no resetea", async () => {
        const r = await resetearCampania(T, String(c._id), ADMIN, { enSeco: true });
        assert.deepEqual([r.personas, r.seResetean, r.seRespetan, r.solicitudesQueSeBorran, r.reseteada], [3, 2, 1, 1, false]);
        assert.deepEqual(r.respetadas, ["Beto Prueba"]);
        assert.equal(await Vacation.countDocuments({ _id: vAna }), 1);
        await assert.rejects(resetearCampania(T, String(c._id), ADMIN), /escribí su nombre/);
    });
    it("con el nombre: vuelven a Invitado, se borra lo no otorgado y se respeta lo aprobado", async () => {
        const r = await resetearCampania(T, String(c._id), ADMIN, { confirmarNombre: "campaña de prueba" });
        assert.equal(r.reseteada, true);
        assert.equal(await Vacation.countDocuments({ _id: vAna }), 0);
        const ana = await InvitacionVacaciones.findOne({ campaniaId: c._id, userId: ANA }).lean();
        assert.deepEqual([ana.estado, ana.acuseInvitacionAt, ana.propuestaAt, ana.tramos.length, ana.recordatorios.length, ana.eleccionLibre], ["invitado", null, null, 0, 0, false]);
        assert.deepEqual(ana.historial.map((h) => h.accion), ["reseteada"]);
        const carla = await InvitacionVacaciones.findOne({ campaniaId: c._id, userId: CARLA }).lean();
        assert.deepEqual([carla.estado, carla.eleccionLibre], ["invitado", false]);
        assert.equal((await DiasPorCampania.findById(`${T}:${CARLA}:2026`).lean()).diasExtra, 0);
        const beto = await InvitacionVacaciones.findOne({ campaniaId: c._id, userId: BETO }).lean();
        assert.deepEqual([beto.estado, beto.eleccionLibre, beto.historial.length], ["aprobado_notificado", true, 1]);
        assert.equal(await Vacation.countDocuments({ userId: BETO, status: "approved" }), 1);
        // El aviso dice que su campaña fue reseteada.
        const aviso = await Notification.findOne({ userId: ANA }).lean();
        assert.equal(aviso.title, "Tu campaña de vacaciones fue reseteada");
        assert.match(aviso.message, /^Tu campaña «Campaña de prueba» fue reseteada/);
        // La configuración de la campaña no cambia.
        const despues = await CampaniaVacaciones.findById(c._id).lean();
        assert.deepEqual([despues.estado, despues.fechaLimite, despues.minDiasPorTramo], ["lanzada", "2099-12-31", 7]);
    });
    it("por persona: resetea a una y no a quien tiene algo otorgado", async () => {
        const carla = await InvitacionVacaciones.findOne({ campaniaId: c._id, userId: CARLA });
        carla.estado = "acuso_recibo";
        carla.acuseInvitacionAt = new Date();
        carla.eleccionLibre = true;
        await carla.save();
        const r = await resetearInvitacion(T, String(c._id), String(carla._id), ADMIN);
        assert.deepEqual([r.nombre, r.reseteada], ["Carla Prueba", true]);
        const despues = await InvitacionVacaciones.findById(carla._id).lean();
        assert.deepEqual([despues.estado, despues.acuseInvitacionAt, despues.eleccionLibre], ["invitado", null, false]);
        assert.equal(await Notification.countDocuments({ userId: CARLA, title: "Tu campaña de vacaciones fue reseteada" }), 2);
        const beto = await InvitacionVacaciones.findOne({ campaniaId: c._id, userId: BETO }).lean();
        const previa = await resetearInvitacion(T, String(c._id), String(beto._id), ADMIN, { enSeco: true });
        assert.equal(previa.otorgadas.length, 1);
        await assert.rejects(resetearInvitacion(T, String(c._id), String(beto._id), ADMIN), /confirmar que se eliminan/);
        // Confirmando las otorgadas, se resetea y la aprobada se elimina.
        await resetearInvitacion(T, String(c._id), String(beto._id), ADMIN, { incluirOtorgadas: true });
        assert.equal(await Vacation.countDocuments({ userId: BETO }), 0);
        assert.equal((await InvitacionVacaciones.findById(beto._id).lean()).estado, "invitado");
    });
});
