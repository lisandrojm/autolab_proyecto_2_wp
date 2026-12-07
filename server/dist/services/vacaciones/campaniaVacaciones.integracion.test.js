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
import { crearCampania, eliminarCampania, lanzarCampania } from "./campaniaVacaciones.js";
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
