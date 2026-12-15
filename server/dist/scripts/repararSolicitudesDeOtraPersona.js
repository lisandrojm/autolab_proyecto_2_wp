/**
 * SOLICITUDES QUE APUNTAN A OTRA PERSONA (15/12/2026).
 *
 *   ./node_modules/.bin/dotenv -e .env.production -- ./node_modules/.bin/tsx src/scripts/repararSolicitudesDeOtraPersona.ts            (sólo lectura)
 *   APLICAR=1 ./node_modules/.bin/dotenv -e .env.production -- ./node_modules/.bin/tsx src/scripts/repararSolicitudesDeOtraPersona.ts  (escribe)
 *   [--persona <solicitudId>=<userId>]  (repetible: fija a mano la persona correcta cuando el nombre no alcanza)
 *   [--solo <solicitudId>]              (repetible: tocar sólo esas)
 *
 * El bug: al editar solicitudes seguidas desde «Enviados» de la app, `UserRegistrationModal` no limpiaba la
 * persona elegida y la segunda se guardaba con el `solicitudUserId` de la primera. El nombre de la
 * solicitud seguía siendo el correcto (OCTAVIO MARMOL), pero al aprobarla el contrato se escribió en el
 * vínculo de OTRA persona (Matías Zamorano). Nada se borró: los contratos están, en la ficha equivocada.
 *
 * Detecta: solicitud pendiente o aprobada cuyo nombre NO coincide con el de la persona a la que apunta.
 * La persona correcta sale del NOMBRE de la solicitud: tiene que haber UNA SOLA persona real del tenant
 * con ese nombre; si hay cero o varias, no se toca y se pide `--persona`.
 *
 * Con APLICAR=1, por cada una:
 *  - pendiente: corrige `metadata.solicitudUserId` (y deja el anterior en `metadata.solicitudPersonaCorregida`);
 *  - aprobada: además MUEVE su contrato. Lo agrega al vínculo de la persona correcta en el MISMO proyecto
 *    (con clave nueva y su `empleado_id`) y ANULA el de la persona equivocada con `anularContrato`
 *    (archivo + lápida, origen script, motivo que nombra el destino). Todo pasa por la auditoría.
 * Se niega a mover si el contrato tiene alta presentada en ARCA, recibos o renovaciones (bloqueantes de
 * la anulación), si la persona correcta no tiene vínculo en ese proyecto o tiene más de uno.
 * Respaldo JSON en migraciones-respaldo/.
 */
import mongoose, { Types } from "mongoose";
import fs from "node:fs";
import path from "node:path";
import { env } from "../config/env.js";
import UserProject from "../models/UserProject.js";
import { escribirContratosAuditado } from "../services/auditoriaContratos.js";
import { anularContrato } from "../services/anulacionContrato.js";
import { referenciasDeContrato } from "../services/referenciasContrato.js";
import { contextoDeScript } from "../utils/contextoAuditoria.js";
import { esLapida } from "../utils/anulacionContrato.js";
import { fechaISO } from "../utils/contratoVigencia.js";
import { nombreParaComparar, nombresCoinciden } from "../compartido/nombresCoinciden.js";
const APLICAR = process.env.APLICAR === "1";
const db = () => mongoose.connection.db;
const s = (v) => (v == null ? "" : String(v));
const dia = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : fechaISO(v) || s(v));
const args = (n) => process.argv.flatMap((a, i) => (a === n && process.argv[i + 1] ? [process.argv[i + 1]] : []));
const coinciden = nombresCoinciden;
const nombreDe = nombreParaComparar;
const esPersonaReal = (u) => !u?.metadata?.isSolicitud && !u?.metadata?.solicitudStatus;
async function main() {
    await mongoose.connect(env.MONGO_URI, { dbName: env.MONGO_DB_NAME });
    const motivoBase = "Solicitud guardada con la persona de otra (bug de Enviados en la app, 15/12/2026)";
    contextoDeScript("repararSolicitudesDeOtraPersona", { motivo: motivoBase });
    console.log(`Base ${env.MONGO_DB_NAME} · ${APLICAR ? "APLICANDO" : "solo lectura"}\n`);
    const manual = new Map(args("--persona").map((p) => p.split("=")));
    const solo = new Set(args("--solo"));
    const users = db().collection("users");
    const solicitudes = await users
        .find({ "metadata.solicitudUserId": { $exists: true, $ne: null }, "metadata.solicitudStatus": { $in: ["pendiente", "aprobada"] } })
        .project({ firstName: 1, lastName: 1, tenantId: 1, createdAt: 1, "metadata.fullName": 1, "metadata.solicitudUserId": 1, "metadata.solicitudStatus": 1, "metadata.projectIds": 1, "metadata.startDate": 1, "metadata.dueDate": 1, "metadata.nombre_contrato": 1 })
        .toArray();
    const idsApuntadas = [...new Set(solicitudes.map((x) => s(x.metadata.solicitudUserId)))].filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
    const apuntadas = new Map((await users.find({ _id: { $in: idsApuntadas } }).project({ firstName: 1, lastName: 1, "metadata.fullName": 1 }).toArray()).map((u) => [s(u._id), u]));
    const proyectos = new Map((await db().collection("projects").find({}).project({ name: 1 }).toArray()).map((p) => [s(p._id), p.name]));
    const malas = solicitudes.filter((x) => {
        if (solo.size && !solo.has(s(x._id)))
            return false;
        const persona = apuntadas.get(s(x.metadata.solicitudUserId));
        return persona && !coinciden(nombreDe(x), nombreDe(persona));
    });
    console.log(`Solicitudes con persona: ${solicitudes.length} · el nombre no coincide con la persona: ${malas.length}\n`);
    if (!malas.length)
        return;
    // Personas reales del tenant, para buscar la correcta por el nombre.
    const tenants = [...new Set(malas.map((x) => s(x.tenantId)))].filter(Boolean).map((t) => new Types.ObjectId(t));
    const reales = (await users.find({ tenantId: { $in: tenants } }).project({ firstName: 1, lastName: 1, tenantId: 1, "metadata.fullName": 1, "metadata.isSolicitud": 1, "metadata.solicitudStatus": 1, "metadata.id": 1 }).toArray()).filter(esPersonaReal);
    const respaldo = [];
    let movidas = 0;
    let corregidas = 0;
    let sinResolver = 0;
    for (const sol of malas) {
        const m = sol.metadata;
        const id = s(sol._id);
        const equivocada = apuntadas.get(s(m.solicitudUserId));
        console.log(`▸ ${id} · «${nombreDe(sol)}» · ${m.solicitudStatus} · ${m.nombre_contrato || "—"} ${dia(m.startDate)} → ${dia(m.dueDate)} · creada ${dia(sol.createdAt)}`);
        console.log(`    apunta a: ${nombreDe(equivocada)} (${s(m.solicitudUserId)})`);
        let correcta = null;
        if (manual.has(id)) {
            correcta = reales.find((u) => s(u._id) === manual.get(id)) || null;
            if (!correcta) {
                console.log(`    ✖ --persona ${manual.get(id)} no es una persona real\n`);
                sinResolver++;
                continue;
            }
        }
        else {
            const candidatas = reales.filter((u) => s(u.tenantId) === s(sol.tenantId) && coinciden(nombreDe(sol), nombreDe(u)));
            if (candidatas.length !== 1) {
                console.log(`    ✖ ${candidatas.length ? `${candidatas.length} personas con ese nombre: ${candidatas.map((u) => `${nombreDe(u)} ${u._id}`).join(" | ")}` : "ninguna persona con ese nombre"} → --persona ${id}=<userId>\n`);
                sinResolver++;
                continue;
            }
            correcta = candidatas[0];
        }
        console.log(`    debería ser: ${nombreDe(correcta)} (${correcta._id}) · FRAME ${s(correcta.metadata?.id) || "—"}`);
        const fila = { solicitudId: id, nombre: nombreDe(sol), estado: m.solicitudStatus, antes: s(m.solicitudUserId), despues: s(correcta._id) };
        if (m.solicitudStatus === "aprobada") {
            const origen = await UserProject.findOne({ userId: m.solicitudUserId, "contracts.solicitudId": sol._id });
            const idx = origen ? origen.contracts.findIndex((c) => s(c.solicitudId) === id && !esLapida(c)) : -1;
            if (!origen || idx < 0) {
                console.log("    · sin contrato vivo en la persona equivocada (sólo se corrige la solicitud)");
            }
            else {
                const c = origen.contracts[idx].toObject();
                const proyecto = s(origen.projectId);
                console.log(`    contrato: vínculo ${origen._id} #${idx} · ${proyectos.get(proyecto) || proyecto} · ${c.nombre_contrato} ${dia(c.fecha_alta_contrato)} → ${dia(c.fecha_baja_contrato)} · clave ${s(c.contratoKey)}`);
                const arca = s(c.altaArcaPresentada?.resultado);
                const refs = await referenciasDeContrato(origen._id, idx);
                const destinos = await db().collection("users_&_projects").find({ userId: correcta._id, projectId: origen.projectId }).project({ _id: 1, "contracts.solicitudId": 1 }).toArray();
                const bloqueo = ["presentada", "indeterminado", "presentando"].includes(arca)
                    ? `alta en ARCA «${arca}»`
                    : refs.totalBloqueantes
                        ? refs.textoBloqueantes
                        : destinos.length !== 1
                            ? `${nombreDe(correcta)} tiene ${destinos.length} vínculos en ese proyecto`
                            : (destinos[0].contracts || []).some((x) => s(x?.solicitudId) === id)
                                ? "el destino ya tiene un contrato de esta solicitud"
                                : "";
                if (bloqueo) {
                    console.log(`    ✖ no se mueve: ${bloqueo}\n`);
                    sinResolver++;
                    continue;
                }
                const destino = destinos[0];
                const nuevaClave = new Types.ObjectId();
                const idFrame = Number(correcta.metadata?.id) > 0 ? Number(correcta.metadata.id) : undefined;
                const { _id: _sub, ...resto } = c;
                const copia = { ...resto, contratoKey: nuevaClave, ...(idFrame ? { empleado_id: idFrame } : {}) };
                if (!idFrame)
                    delete copia.empleado_id;
                console.log(`    → al vínculo ${destino._id} de ${nombreDe(correcta)} con clave ${nuevaClave}; en ${nombreDe(equivocada)} queda anulado${refs.textoInformativas ? ` · (informativo: ${refs.textoInformativas})` : ""}`);
                Object.assign(fila, { proyecto, de: { userProjectId: s(origen._id), posicion: idx, contratoKey: s(c.contratoKey) }, a: { userProjectId: s(destino._id), contratoKey: s(nuevaClave) }, contrato: c });
                if (APLICAR) {
                    const motivo = `${motivoBase}: el contrato de la solicitud ${id} («${nombreDe(sol)}») es de ${nombreDe(correcta)}; pasó al vínculo ${destino._id} con la clave ${nuevaClave}`;
                    contextoDeScript("repararSolicitudesDeOtraPersona", { motivo });
                    const r = await escribirContratosAuditado(db().collection("users_&_projects"), { _id: destino._id, "contracts.solicitudId": { $ne: sol._id } }, { $push: { contracts: copia } });
                    if (!r?.modifiedCount) {
                        console.log("    ✖ no se pudo agregar al destino (¿cambió en el medio?): no se anula nada\n");
                        sinResolver++;
                        continue;
                    }
                    try {
                        await anularContrato({ up: origen, idx, tenantId: sol.tenantId, porNombre: "script repararSolicitudesDeOtraPersona", motivo, origen: "script" });
                    }
                    catch (e) {
                        // Sin anular el original, la copia sería un duplicado: se saca y se sigue con la próxima.
                        await escribirContratosAuditado(db().collection("users_&_projects"), { _id: destino._id }, { $pull: { contracts: { contratoKey: nuevaClave } } });
                        console.log(`    ✖ no se pudo anular el original (${e?.message || e}); se deshizo la copia\n`);
                        sinResolver++;
                        continue;
                    }
                    await db().collection("projects").updateOne({ _id: origen.projectId }, { $addToSet: { assignedUsers: correcta._id } });
                    movidas++;
                }
            }
        }
        if (APLICAR) {
            await users.updateOne({ _id: sol._id, "metadata.solicitudUserId": m.solicitudUserId }, { $set: { "metadata.solicitudUserId": correcta._id, "metadata.solicitudPersonaCorregida": { antes: m.solicitudUserId, el: new Date(), motivo: motivoBase } } });
            corregidas++;
        }
        respaldo.push(fila);
        console.log("");
    }
    console.log(`Resueltas: ${malas.length - sinResolver} · sin resolver: ${sinResolver}`);
    if (APLICAR) {
        const carpeta = path.resolve(process.cwd(), "migraciones-respaldo");
        fs.mkdirSync(carpeta, { recursive: true });
        const archivo = path.join(carpeta, `solicitudes-de-otra-persona-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
        fs.writeFileSync(archivo, JSON.stringify(respaldo, null, 1));
        console.log(`Solicitudes corregidas: ${corregidas} · contratos movidos: ${movidas} · respaldo ${archivo}`);
    }
    else
        console.log("Nada escrito. Para aplicar: APLICAR=1");
}
main()
    .catch((e) => {
    console.error(e);
    process.exitCode = 1;
})
    .finally(() => mongoose.disconnect());
