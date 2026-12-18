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
import { sincronizarNovedad, resincronizarPorContratoSinFallar } from "./desdeNovedades.js";
import { Contrato } from "../../models/Contrato.js";
import { absorberFeriadosDelSaldoInicial } from "./saldoInicial.js";
import { validarEnLote, altaManual, deLaNovedad } from "./validacion.js";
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
    it("feriado trabajado genera disponible (sin validar, 17/12/2026), para todos los presentes", async () => {
        const id = await parte("2026-12-08", [
            { employeeId: ana, status: "present" },
            { employeeId: beto, status: "present" },
        ]);
        const acciones = await sincronizarNovedad(tid, id);
        assert.equal(acciones.filter((a) => a.accion === "generar").length, 2);
        const [m] = await movsDe(ana);
        assert.deepEqual([m.tipo, m.estado, m.vencimiento], ["HOLIDAY_WORKED", "AVAILABLE", "2027-03-31"]);
        assert.deepEqual((m.validadores || []).map(String), [String(supervisor)]);
        // Idempotente: reprocesar no duplica.
        assert.equal((await sincronizarNovedad(tid, id)).length, 0);
        assert.equal((await movsDe(ana)).length, 1);
        // El detalle de la novedad: lo ve quien la cargó (ya no hay nada que validar); un tercero, nada.
        const delParte = await deLaNovedad(tid, String(id), String(supervisor), false);
        assert.equal(delParte.length, 2);
        assert.ok(delParte.every((x) => !x.puedoValidar));
        assert.equal((await deLaNovedad(tid, String(id), String(new Types.ObjectId()), false)).length, 0);
    });
    it("rotativo: trabajar de más en la semana no genera solo (16/12/2026)", async () => {
        // Carla: 5 días por semana rotando de lunes a sábado; trabaja los 6 de la semana del 14/12/2026.
        const carla = new Types.ObjectId();
        await UserProject.collection.insertOne({ projectId: proyecto, userId: carla, contracts: [{ fecha_alta_contrato: "2026-01-01", fecha_baja_contrato: "2026-12-31", estadoContrato: "VIGENTE", dias_semana: [1, 2, 3, 4, 5, 6], dias_por_semana: 5, dias_rotativos: true }] });
        for (const d of ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"])
            await sincronizarNovedad(tid, await parte(d, [{ employeeId: carla, status: "present" }]));
        assert.equal((await movsDe(carla)).length, 0);
    });
    it("contrato de franco: ese día es franco, los otros días de más del rotativo no", async () => {
        // Dani: 5 por semana rotando lunes a sábado; trabaja los 6 días de la semana del 30/11, el miércoles con «Servicios Franco».
        const tipo = await Contrato.collection.insertOne({ name: "Servicios Franco (prueba)", data: { esFrancoTrabajado: true } });
        const dani = new Types.ObjectId();
        await UserProject.collection.insertOne({
            projectId: proyecto,
            userId: dani,
            contracts: [
                { fecha_alta_contrato: "2026-01-01", fecha_baja_contrato: "2026-12-31", estadoContrato: "VIGENTE", dias_semana: [1, 2, 3, 4, 5, 6], dias_por_semana: 5, dias_rotativos: true },
                { fecha_alta_contrato: "2026-12-02", fecha_baja_contrato: "2026-12-02", estadoContrato: "VIGENTE", contrato_id: tipo.insertedId, nombre_contrato: "Servicios Franco (prueba)" },
            ],
        });
        for (const d of ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"])
            await sincronizarNovedad(tid, await parte(d, [{ employeeId: dani, status: "present" }]));
        const gen = (await movsDe(dani)).filter((m) => m.estado !== "CANCELLED").map((m) => [m.tipo, m.fechaOrigen]);
        // Uno solo, el del contrato.
        assert.deepEqual(gen, [["REST_DAY_WORKED", "2026-12-02"]]);
    });
    it("contrato de franco aprobado después del parte: aparece solo; anulado, se anula", async () => {
        const eva = new Types.ObjectId();
        await UserProject.collection.insertOne({ projectId: proyecto, userId: eva, contracts: [{ fecha_alta_contrato: "2026-01-01", fecha_baja_contrato: "2026-12-31", estadoContrato: "VIGENTE", dias_semana: [1, 2, 3, 4, 5], dias_rotativos: false }] });
        await sincronizarNovedad(tid, await parte("2026-11-24", [{ employeeId: eva, status: "present" }]));
        assert.equal((await movsDe(eva)).length, 0); // martes de su contrato fijo: nada
        const franco = { fecha_alta_contrato: "2026-11-24", fecha_baja_contrato: "2026-11-24", estadoContrato: "VIGENTE", nombre_contrato: "Servicios Franco (prueba)" };
        await UserProject.collection.updateOne({ userId: eva }, { $push: { contracts: franco } });
        const esperar = async (cond) => {
            for (let i = 0; i < 40; i++) {
                if (cond(await movsDe(eva)))
                    return true;
                await new Promise((r) => setTimeout(r, 50));
            }
            return false;
        };
        resincronizarPorContratoSinFallar(tid, proyecto, franco);
        assert.ok(await esperar((ms) => ms.some((m) => m.tipo === "REST_DAY_WORKED" && m.estado === "AVAILABLE")), "no apareció el compensatorio");
        await UserProject.collection.updateOne({ userId: eva }, { $set: { "contracts.1.estadoContrato": "ANULADO" } });
        resincronizarPorContratoSinFallar(tid, proyecto, franco);
        assert.ok(await esperar((ms) => ms.every((m) => m.estado === "CANCELLED")), "no se anuló");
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
    it("lo generado ya suma al saldo; el parte con «Compensatorios» descuenta aunque no haya solicitud", async () => {
        assert.equal((await resumenDePersona(tid, ana, "2026-12-21")).resumen.saldo, 2);
        const id = await parte("2026-12-22", [{ employeeId: ana, status: "absent", absenceReason: "Compensatorios" }]);
        await sincronizarNovedad(tid, id);
        assert.equal((await resumenDePersona(tid, ana, "2026-12-22")).resumen.saldo, 1);
        // Borrado el parte, vuelve el día.
        await Request.collection.deleteOne({ _id: id });
        await sincronizarNovedad(tid, id);
        assert.equal((await resumenDePersona(tid, ana, "2026-12-22")).resumen.saldo, 2);
    });
    it("sin saldo queda en negativo y se cubre solo con un feriado trabajado", async () => {
        const fede = new Types.ObjectId();
        await UserProject.collection.insertOne({ projectId: proyecto, userId: fede, contracts: [{ fecha_alta_contrato: "2026-01-01", fecha_baja_contrato: "2026-12-31", estadoContrato: "VIGENTE", dias_semana: [1, 2, 3, 4, 5] }] });
        await sincronizarNovedad(tid, await parte("2026-12-23", [{ employeeId: fede, status: "absent", absenceReason: "Compensatorio" }]));
        assert.equal((await resumenDePersona(tid, fede, "2026-12-23")).resumen.saldo, -1);
        await sincronizarNovedad(tid, await parte("2026-12-08", [{ employeeId: fede, status: "present" }]));
        const r = (await resumenDePersona(tid, fede, "2026-12-23")).resumen;
        assert.equal(r.saldo, 0);
        assert.equal((await movsDe(fede)).find((m) => m.tipo === "CONSUMPTION").sinCubrir, 0);
    });
    it("saldo de planilla que ya contaba el feriado: no se duplica, lo tomado pasa al saldo inicial y editar el parte no lo revive", async () => {
        const [fede, gina] = [new Types.ObjectId(), new Types.ObjectId()]; // fede con planilla, gina sin
        const id = await parte("2026-12-08", [{ employeeId: fede, status: "present" }, { employeeId: gina, status: "present" }]);
        await sincronizarNovedad(tid, id);
        await sincronizarNovedad(tid, await parte("2026-12-17", [{ employeeId: fede, status: "absent", absenceReason: "Compensatorios" }]));
        const inicial = await altaManual(tid, { userId: String(fede), cantidad: 4, fecha: "2026-12-17", comentario: "Planilla" }, String(supervisor));
        const gen = async (u) => (await movsDe(u)).find((m) => String(m.claveOrigen).endsWith(":gen"));
        assert.deepEqual([(await gen(fede)).estado, (await resumenDePersona(tid, fede, "2026-12-18")).resumen.saldo], ["USED", 4]);
        assert.equal((await absorberFeriadosDelSaldoInicial(tid, fede, "2026-12-08", { enSeco: true, motivo: "planilla" })).length, 1);
        assert.equal((await gen(fede)).estado, "USED"); // en seco no escribe
        await MovimientoCompensatorio.updateOne({ _id: inicial._id }, { $set: { cubreFeriadosHasta: "2026-12-08" } });
        await absorberFeriadosDelSaldoInicial(tid, fede, "2026-12-08", { enSeco: false, motivo: "planilla" });
        assert.equal((await gen(fede)).estado, "CANCELLED");
        const consumo = (await movsDe(fede)).find((m) => m.tipo === "CONSUMPTION");
        assert.deepEqual([consumo.sinCubrir, consumo.asignaciones.map((a) => String(a.movimientoId))], [0, [String(inicial._id)]]);
        assert.equal((await resumenDePersona(tid, fede, "2026-12-18")).resumen.saldo, 3);
        // Reprocesar no lo revive, y a quien no tiene planilla no le cambia nada.
        assert.equal((await sincronizarNovedad(tid, id)).length, 0);
        assert.equal((await gen(fede)).estado, "CANCELLED");
        assert.equal((await gen(gina)).estado, "AVAILABLE");
        assert.equal((await absorberFeriadosDelSaldoInicial(tid, fede, "2026-12-08", { enSeco: false, motivo: "planilla" })).length, 0);
        // Un feriado posterior a la planilla sí suma.
        await Holiday.collection.insertOne({ tenantId: tid, date: new Date("2026-12-25T03:00:00Z"), name: "Navidad", type: "Nacional" });
        await sincronizarNovedad(tid, await parte("2026-12-25", [{ employeeId: fede, status: "present" }]));
        assert.equal((await resumenDePersona(tid, fede, "2026-12-26")).resumen.saldo, 4);
    });
    it("uno «por validar» de antes del 17/12 pasa a disponible al reprocesar el parte", async () => {
        const gus = new Types.ObjectId();
        const id = await parte("2026-12-08", [{ employeeId: gus, status: "present" }]);
        await sincronizarNovedad(tid, id);
        await MovimientoCompensatorio.collection.updateOne({ userId: gus }, { $set: { estado: "PENDING_VALIDATION", validadoEn: null } });
        // Mientras tanto, quien no está en la lista no lo valida.
        const pend = (await movsDe(gus)).map((m) => String(m._id));
        assert.equal((await validarEnLote(tid, pend, "confirmar", String(new Types.ObjectId()), false)).hechos, 0);
        await sincronizarNovedad(tid, id);
        assert.deepEqual((await movsDe(gus)).map((m) => m.estado), ["AVAILABLE"]);
    });
    it("el alta manual exige comentario y no la valida quien no está en la lista", async () => {
        await assert.rejects(altaManual(tid, { userId: String(ana), cantidad: 1, fecha: "2026-12-01", comentario: " " }, String(supervisor)));
        await altaManual(tid, { userId: String(ana), cantidad: 0.5, fecha: "2026-12-01", comentario: "Saldo de planilla" }, String(supervisor));
        assert.equal((await resumenDePersona(tid, ana, "2026-12-23")).resumen.saldo, 2.5);
    });
});
describe("Banco de Compensatorios: solicitud → aprobación → parte", { skip: !URI ? "sin MONGO_PRUEBA_URI" : !esLocal ? "MONGO_PRUEBA_URI no es localhost: no se corre" : false }, () => {
    const tid = new Types.ObjectId();
    const proyecto = new Types.ObjectId();
    const coordinador = new Types.ObjectId();
    const admin = new Types.ObjectId();
    const carla = new Types.ObjectId();
    let solicitudes;
    const sumar = (d) => new Date(Date.now() + d * 86400_000).toISOString().slice(0, 10);
    before(async () => {
        solicitudes = await import("./solicitudes.js");
        if (mongoose.connection.readyState !== 1)
            await mongoose.connect(URI, { dbName: `prueba_compensatorios_sol_${Date.now()}` });
        const { User } = await import("../../models/User.js");
        const { Project } = await import("../../models/Project.js");
        const { Tenant } = await import("../../models/Tenant.js");
        await Tenant.collection.insertOne({ _id: tid, slug: "prueba", name: "Prueba" });
        await User.collection.insertMany([
            { _id: coordinador, tenantId: tid, firstName: "Coordi", lastName: "Prueba", email: "coordi@example.com", roles: [], metadata: { id: 9001 } },
            { _id: carla, tenantId: tid, firstName: "Carla", lastName: "Prueba", email: "carla@example.com", roles: [], projectIds: [proyecto], metadata: { id: 9002 } },
        ]);
        await Project.collection.insertOne({ _id: proyecto, tenantId: tid, name: "Proyecto Prueba", status: "active", metadata: { responsableId: 9001 }, teamConfig: [], coordinatorAssignments: [] });
        await UserProject.collection.insertOne({ projectId: proyecto, userId: carla, contracts: [{ fecha_alta_contrato: "2026-01-01", fecha_baja_contrato: "2027-12-31", estadoContrato: "VIGENTE", dias_semana: [1, 2, 3, 4, 5] }] });
        await altaManual(tid, { userId: String(carla), cantidad: 2, fecha: "2026-12-01", comentario: "Saldo inicial" }, String(coordinador));
    });
    after(async () => {
        await (await import("node:fs/promises")).rm(`storage/${tid}`, { recursive: true, force: true }); // el PDF de prueba
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    });
    it("valida aviso y saldo antes de crear", async () => {
        await assert.rejects(solicitudes.crearSolicitud(tid, String(carla), { fechas: [sumar(2)] }, String(carla)), /aviso/);
        await assert.rejects(solicitudes.crearSolicitud(tid, String(carla), { fechas: [sumar(20), sumar(21), sumar(22)] }, String(carla)), /alcanzan/);
    });
    it("el coordinador da su paso y la final es del admin: ahí descuenta y marca el parte; si el parte la marca trabajando, se revierte", async () => {
        const dia = sumar(20);
        const parteId = (await Request.collection.insertOne({ tenantId: tid, userId: coordinador, projectId: proyecto, date: dia, reportNumber: `PRU-REG-SOL-${dia}`, attendance: [{ _id: new Types.ObjectId(), employeeId: carla, status: "present" }] })).insertedId;
        const s = await solicitudes.crearSolicitud(tid, String(carla), { fechas: [dia] }, String(carla));
        assert.equal(solicitudes.pasoDe(s), "coordinador");
        await assert.rejects(solicitudes.aprobarEtapa(tid, String(s._id), String(new Types.ObjectId())), /no espera/);
        // Pendiente: los días están reservados, no descontados. No se puede pedir más que lo que queda.
        let banco = await resumenDePersona(tid, carla);
        assert.deepEqual([banco.resumen.saldo, banco.pendientes, banco.disponibles], [2, 1, 1]);
        assert.equal((await solicitudes.revisar(tid, String(carla), [sumar(24)])).errores.length, 0);
        assert.match((await solicitudes.revisar(tid, String(carla), [sumar(24), sumar(25)])).errores.join(" "), /alcanzan.*1 día\(s\) pendientes/);
        const conCoordinador = await solicitudes.aprobarEtapa(tid, String(s._id), String(coordinador));
        assert.deepEqual([conCoordinador.estado, solicitudes.pasoDe(conCoordinador)], ["pending", "admin"]);
        assert.equal((await resumenDePersona(tid, carla)).resumen.saldo, 2);
        await assert.rejects(solicitudes.aprobarEtapa(tid, String(s._id), String(coordinador)), /no espera/);
        const ok = await solicitudes.aprobarComoAdmin(tid, String(s._id), String(admin));
        assert.deepEqual([ok.estado, ok.requiresSignature, ok.signatureStatus, String(ok.approvedBy)], ["approved", true, "pending", String(admin)]);
        banco = await resumenDePersona(tid, carla);
        assert.deepEqual([banco.pendientes, banco.disponibles], [0, 1]);
        assert.equal((await resumenDePersona(tid, carla)).resumen.saldo, 1);
        const parte = await Request.collection.findOne({ _id: parteId });
        assert.deepEqual([parte.attendance[0].status, parte.attendance[0].absenceReason], ["absent", "Compensatorios"]);
        // No descuenta dos veces por el parte.
        assert.equal((await MovimientoCompensatorio.find({ tenantId: tid, userId: carla, tipo: "CONSUMPTION", estado: { $ne: "CANCELLED" } }).lean()).length, 1);
        assert.deepEqual(await solicitudes.aprobadosDelDia(tid, dia, String(proyecto)), [String(carla)]);
        await Request.collection.updateOne({ _id: parteId }, { $set: { "attendance.0.status": "present", "attendance.0.absenceReason": "" } });
        await sincronizarNovedad(tid, parteId);
        assert.equal((await resumenDePersona(tid, carla)).resumen.saldo, 2);
        const conAviso = await (await import("../../models/SolicitudCompensatorio.js")).SolicitudCompensatorio.findById(s._id).lean();
        assert.match(conAviso.avisos.join(" "), /trabajando/);
    });
    it("cancelar una aprobada devuelve los días", async () => {
        const s = await solicitudes.crearSolicitud(tid, String(carla), { fechas: [sumar(30)] }, String(carla));
        await solicitudes.aprobarComoAdmin(tid, String(s._id), String(admin));
        assert.equal((await resumenDePersona(tid, carla)).resumen.saldo, 1);
        await solicitudes.cancelar(tid, String(s._id), String(carla), false);
        assert.equal((await resumenDePersona(tid, carla)).resumen.saldo, 2);
    });
    it("rechazada o cancelada sin aprobar: lo reservado vuelve", async () => {
        const s = await solicitudes.crearSolicitud(tid, String(carla), { fechas: [sumar(33), sumar(34)] }, String(carla));
        assert.equal((await resumenDePersona(tid, carla)).disponibles, 0);
        await solicitudes.rechazar(tid, String(s._id), String(admin), true, "Prueba");
        assert.equal((await resumenDePersona(tid, carla)).disponibles, 2);
    });
    it("el documento: plantilla propia, PDF, Firma enviada y Disponible por el circuito de Dropbox Sign", async () => {
        const firma = await import("../firmaVacacionesPedidos.js");
        const { DocumentoGenerado } = await import("../../models/DocumentoGenerado.js");
        const { Pdf } = await import("../../models/Pdf.js");
        const { SolicitudCompensatorio } = await import("../../models/SolicitudCompensatorio.js");
        const { leerAnclas } = await import("../../utils/anclasNombre.js");
        const { esDocumentoDelContrato } = await import("../../utils/circuitoContrato.js");
        const s = await solicitudes.crearSolicitud(tid, String(carla), { fechas: [sumar(40)] }, String(carla));
        await solicitudes.aprobarComoAdmin(tid, String(s._id), String(admin));
        const esperaGenerar = async () => (await firma.paraGenerar(tid, "compensatorio")).some((x) => x.numero === s.numero);
        assert.equal(await esperaGenerar(), true);
        const url = await firma.generarDocumento("compensatorio", await firma.buscarParaFirma("compensatorio", s._id, tid));
        assert.match(url, /\/compensatorios\/pdfs\/.*-COMP-\d{6}.*ID-\d{6}\.pdf$/);
        assert.equal(await Pdf.countDocuments({ tenantId: tid, code: "compensatorio" }), 1);
        const codigo = leerAnclas(url.split("/").pop()).codigo;
        const reg = await DocumentoGenerado.findOne({ tenantId: tid, codigo }).lean();
        assert.equal(esDocumentoDelContrato(reg, url), false);
        // Como lo deja el envío al Outbox, sin Dropbox.
        await DocumentoGenerado.updateOne({ _id: reg._id }, { $set: { clase: "compensatorio", refId: s._id } });
        assert.equal(await esperaGenerar(), false);
        assert.deepEqual((await firma.documentosEsperandoFirma(tid)).map((d) => d.codigo), [codigo]);
        await assert.rejects(solicitudes.marcarFirmada(tid, String(s._id), String(admin)), /Dropbox Sign/);
        const doc = { clase: "compensatorio", refId: s._id };
        assert.match(await firma.marcarEnviado(doc), /Firma enviada/);
        assert.match(await firma.marcarFirmado(doc), /quedó firmado/);
        assert.equal((await SolicitudCompensatorio.findById(s._id).lean()).signatureStatus, "signed");
        assert.equal((await firma.documentosEsperandoFirma(tid)).length, 0);
        assert.equal((await resumenDePersona(tid, carla)).resumen.saldo, 1, "la firma no vuelve a descontar");
    });
});
describe("Banco de Compensatorios: vencimiento, avisos e importación", { skip: !URI ? "sin MONGO_PRUEBA_URI" : !esLocal ? "MONGO_PRUEBA_URI no es localhost: no se corre" : false }, () => {
    const tid = new Types.ObjectId();
    const dani = new Types.ObjectId();
    before(async () => {
        if (mongoose.connection.readyState !== 1)
            await mongoose.connect(URI, { dbName: `prueba_compensatorios_venc_${Date.now()}` });
        const { User } = await import("../../models/User.js");
        await User.collection.insertOne({ _id: dani, tenantId: tid, firstName: "Dani", lastName: "Prueba", email: "dani@example.com", cuit: "20123456786", roles: [] });
    });
    after(async () => {
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    });
    it("vence lo restante, una sola vez", async () => {
        const { tareaDiaria } = await import("./vencimientos.js");
        await altaManual(tid, { userId: String(dani), cantidad: 1, fecha: "2025-06-01", comentario: "Viejo" }, String(dani)); // vence 2026-03-31
        const r = await tareaDiaria(tid, "2026-04-01");
        assert.equal(r.vencidos, 1);
        assert.equal((await resumenDePersona(tid, dani, "2026-04-01")).resumen.vencidos, 1);
        assert.equal((await tareaDiaria(tid, "2026-04-02")).vencidos, 0);
    });
    it("avisa a los 60 y a los 30 días, sin repetir", async () => {
        const { tareaDiaria } = await import("./vencimientos.js");
        const { Notification } = await import("../../models/Notification.js");
        await altaManual(tid, { userId: String(dani), cantidad: 1, fecha: "2026-06-01", comentario: "Nuevo" }, String(dani)); // vence 2027-03-31
        await tareaDiaria(tid, "2027-01-30"); // faltan 60
        await tareaDiaria(tid, "2027-01-31");
        await tareaDiaria(tid, "2027-03-01"); // faltan 30
        const avisos = await Notification.countDocuments({ tenantId: tid, userId: dani, type: "compensatorio_por_vencer" });
        assert.equal(avisos, 2);
    });
    it("campaña: lo ganado en el período vence en la fecha límite; eliminarla lo devuelve al 31/03", async () => {
        const { crearCampania, lanzarCampania, actualizarCampania, eliminarCampania, detalleDeCampania } = await import("./campanias.js");
        const { Notification } = await import("../../models/Notification.js");
        const lote = async (fecha) => (await MovimientoCompensatorio.findOne({ tenantId: tid, userId: dani, fechaOrigen: fecha }).lean());
        await altaManual(tid, { userId: String(dani), cantidad: 2, fecha: "2026-08-10", comentario: "En el período" }, String(dani));
        await altaManual(tid, { userId: String(dani), cantidad: 1, fecha: "2026-10-10", comentario: "Fuera del período" }, String(dani));
        const c = await crearCampania(tid, { nombre: "Invierno", desde: "2026-07-01", hasta: "2026-09-30", fechaLimite: "2026-12-31" }, String(dani));
        assert.equal((await lote("2026-08-10")).vencimiento, "2027-03-31"); // en borrador no toca nada
        await assert.rejects(crearCampania(tid, { nombre: "Mal", desde: "2026-07-01", hasta: "2026-09-30", fechaLimite: "2026-09-01" }, String(dani)));
        const r = await lanzarCampania(tid, String(c._id), String(dani), "2026-12-17");
        assert.deepEqual([r.lotesMovidos, r.avisadas], [1, 1]);
        assert.equal((await lote("2026-08-10")).vencimiento, "2026-12-31");
        assert.equal((await lote("2026-10-10")).vencimiento, "2027-03-31");
        assert.equal(await Notification.countDocuments({ tenantId: tid, userId: dani, type: "compensatorio_campania" }), 1);
        // Lo nuevo del período nace con la fecha de la campaña.
        await altaManual(tid, { userId: String(dani), cantidad: 1, fecha: "2026-09-15", comentario: "Tarde" }, String(dani));
        assert.equal((await lote("2026-09-15")).vencimiento, "2026-12-31");
        // Otra lanzada que se pisa: no.
        const otra = await crearCampania(tid, { nombre: "Pisada", desde: "2026-09-01", hasta: "2026-10-31", fechaLimite: "2027-01-31" }, String(dani));
        await assert.rejects(lanzarCampania(tid, String(otra._id), String(dani), "2026-12-17"), /se pisa/);
        // Mover la fecha límite mueve los lotes.
        await actualizarCampania(tid, String(c._id), { nombre: "Invierno", desde: "2026-07-01", hasta: "2026-09-30", fechaLimite: "2027-01-15" }, "2026-12-17");
        assert.equal((await lote("2026-08-10")).vencimiento, "2027-01-15");
        const d = await detalleDeCampania(tid, String(c._id), "2026-12-17");
        assert.deepEqual([d.filas[0].ganados, d.filas[0].disponibles, d.filas[0].vence], [3, 3, "2027-01-15"]);
        // Eliminarla devuelve el vencimiento de la configuración.
        await eliminarCampania(tid, String(c._id), "2026-12-17");
        assert.equal((await lote("2026-08-10")).vencimiento, "2027-03-31");
        assert.equal((await lote("2026-09-15")).vencimiento, "2027-03-31");
    });
    it("campaña: lo que no se tomó para la fecha límite se pierde", async () => {
        const { crearCampania, lanzarCampania, detalleDeCampania } = await import("./campanias.js");
        const { tareaDiaria } = await import("./vencimientos.js");
        await altaManual(tid, { userId: String(dani), cantidad: 1, fecha: "2026-11-02", comentario: "Noviembre" }, String(dani));
        const c = await crearCampania(tid, { nombre: "Noviembre", desde: "2026-11-01", hasta: "2026-11-30", fechaLimite: "2026-12-20" }, String(dani));
        await lanzarCampania(tid, String(c._id), String(dani), "2026-12-17");
        assert.equal((await tareaDiaria(tid, "2026-12-21")).vencidos, 1);
        const d = await detalleDeCampania(tid, String(c._id), "2026-12-21");
        assert.deepEqual([d.campania.estado, d.filas[0].vencidos, d.filas[0].disponibles], ["cerrada", 1, 0]);
    });
    it("campaña anual por configuración: lo del año que no cubre otra campaña, y el saldo global en el detalle", async () => {
        const { listarCampanias, detalleDeCampania, eliminarCampania } = await import("./campanias.js");
        const lista = await listarCampanias(tid, "2026-12-17");
        const anual = lista.find((c) => c._id === "anual-2026");
        assert.ok(anual);
        assert.deepEqual([anual.fechaLimite, anual.estado, anual.porConfiguracion], ["2027-03-31", "lanzada", true]);
        // Lo de noviembre es de la campaña «Noviembre», no de la anual.
        const d = await detalleDeCampania(tid, "anual-2026", "2026-12-17");
        const nov = await MovimientoCompensatorio.findOne({ tenantId: tid, userId: dani, fechaOrigen: "2026-11-02" }).lean();
        assert.ok(nov);
        assert.equal(d.filas.length, 1);
        assert.equal(typeof d.filas[0].saldoGlobal, "number");
        assert.equal(d.filas[0].ganados, 5); // 06-01 (1) + 08-10 (2) + 09-15 (1) + 10-10 (1); sin el de noviembre (otra campaña) ni el de 2025
        await assert.rejects(eliminarCampania(tid, "anual-2026", "2026-12-17"), /configuración/);
    });
    it("importa en seco, después de verdad, y no duplica el mismo archivo", async () => {
        const xlsx = (await import("xlsx")).default;
        const { importarSaldos } = await import("./importacion.js");
        const hoja = xlsx.utils.aoa_to_sheet([
            ["CUIL", "DNI", "Email", "Apellido y nombre", "Días", "Fecha", "Comentario"],
            ["20-12345678-6", "", "", "", 3, "01/12/2026", "Planilla"],
            ["", "", "nadie@example.com", "", 1, "", ""],
        ]);
        const libro = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(libro, hoja, "H");
        const archivo = xlsx.write(libro, { type: "buffer", bookType: "xlsx" });
        const seco = await importarSaldos(tid, archivo, { enSeco: true, actorId: String(dani) });
        assert.deepEqual([seco.validas, seco.conError, seco.dias], [1, 1, 3]);
        assert.equal(seco.filas[0].vencimiento, "2027-03-31");
        await importarSaldos(tid, archivo, { enSeco: false, actorId: String(dani) });
        const otra = await importarSaldos(tid, archivo, { enSeco: false, actorId: String(dani) });
        assert.equal(otra.yaImportadas, 1);
        assert.equal((await MovimientoCompensatorio.countDocuments({ tenantId: tid, importacionId: seco.importacionId })), 1);
    });
});
