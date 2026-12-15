/**
 * DIAGNÓSTICO, SÓLO LECTURA: solicitudes aprobadas que no tienen contrato (15/12/2026).
 *
 *   ./node_modules/.bin/dotenv -e .env.production -- ./node_modules/.bin/tsx src/scripts/diagSolicitudesSinContrato.ts --cuit 20436261501
 *   ./node_modules/.bin/dotenv -e .env.production -- ./node_modules/.bin/tsx src/scripts/diagSolicitudesSinContrato.ts --user <userId>
 *   [--desde 2026-11-01]  (desde cuándo leer la auditoría; por defecto 01/11/2026)
 *
 * Caso que lo motivó: una persona con dos solicitudes APROBADAS en «Enviados» del coordinador y ningún
 * contrato de la app en ninguna pantalla. Imprime todo lo que hace falta para saber dónde quedaron:
 *  - la persona (ids, metadata.id de FRAME, metadata.projects = vínculos que ve la ficha);
 *  - sus solicitudes (estado, fechas, corrección al aprobar, superposiciones guardadas);
 *  - TODOS sus vínculos users_&_projects, por userId y por externalEmployeeId: marca dos vínculos en el
 *    mismo proyecto y los que la ficha no referencia; cada contrato con su posición, clave y origen;
 *  - sus contratos_anulados y los eventos de auditoria_contratos desde --desde;
 *  - un resumen por solicitud aprobada: contrato vivo, anulado, eventos que la nombran.
 * No escribe nada.
 */
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { fechaISO } from "../utils/contratoVigencia.js";
import { nombreParaComparar, nombresCoinciden } from "../compartido/nombresCoinciden.js";
const db = () => mongoose.connection.db;
const { ObjectId } = mongoose.Types;
const dia = (v) => (v == null || v === "" ? "—" : v instanceof Date ? v.toISOString().slice(0, 10) : fechaISO(v) || String(v));
const cuando = (v) => (v ? new Date(v).toISOString().replace("T", " ").slice(0, 19) : "—");
const s = (v) => (v == null ? "" : String(v));
const corto = (v) => {
    if (v == null)
        return "∅";
    const t = typeof v === "object" ? JSON.stringify(v) : String(v);
    return t.length > 140 ? `${t.slice(0, 137)}...` : t;
};
const arg = (nombre) => {
    const i = process.argv.indexOf(`--${nombre}`);
    return i > 0 ? process.argv[i + 1] : undefined;
};
const oid = (v) => (v && ObjectId.isValid(String(v)) ? new ObjectId(String(v)) : null);
const titulo = (t) => console.log(`\n${"═".repeat(100)}\n${t}\n${"═".repeat(100)}`);
async function main() {
    const cuit = arg("cuit")?.replace(/\D/g, "");
    const userArg = arg("user");
    const desde = new Date(`${arg("desde") || "2026-11-01"}T00:00:00Z`);
    if (!cuit && !userArg)
        throw new Error("Falta --cuit <11 dígitos> o --user <userId>");
    await mongoose.connect(env.MONGO_URI, { dbName: env.MONGO_DB_NAME });
    console.log(`Base ${env.MONGO_DB_NAME} · sólo lectura · auditoría desde ${desde.toISOString().slice(0, 10)}`);
    const users = db().collection("users");
    const cuitConGuiones = cuit ? `${cuit.slice(0, 2)}-${cuit.slice(2, 10)}-${cuit.slice(10)}` : "";
    const porCuit = cuit ? { "metadata.cuit": { $in: [cuit, cuitConGuiones, Number(cuit)] } } : null;
    // ── Persona(s) reales y solicitudes ──────────────────────────────────────────
    const candidatos = await users
        .find(userArg ? { _id: oid(userArg) } : porCuit)
        .project({ password: 0 })
        .toArray();
    const personas = candidatos.filter((u) => !u.metadata?.isSolicitud && !u.metadata?.solicitudStatus);
    const personaIds = personas.map((p) => p._id);
    const frameIds = [...new Set(personas.map((p) => p.metadata?.id).filter((v) => v != null))];
    const cuits = [...new Set([cuit, ...personas.map((p) => s(p.metadata?.cuit).replace(/\D/g, ""))].filter(Boolean))];
    const solicitudes = await users
        .find({
        $and: [
            { $or: [{ "metadata.isSolicitud": true }, { "metadata.solicitudStatus": { $exists: true } }] },
            {
                $or: [
                    ...(cuits.length ? [{ "metadata.cuit": { $in: cuits.flatMap((c) => [c, `${c.slice(0, 2)}-${c.slice(2, 10)}-${c.slice(10)}`]) } }] : []),
                    ...(personaIds.length ? [{ "metadata.solicitudUserId": { $in: personaIds } }, { _id: { $in: personaIds } }] : []),
                    ...(personas.length ? [{ email: { $in: personas.map((p) => p.email).filter(Boolean) } }] : []),
                    /*
                      POR EL NOMBRE: las solicitudes de la app no guardan CUIT, y una puede apuntar a OTRA persona
                      (bug de Enviados, 15/12/2026). Se traen por el apellido y se filtran con la regla compartida.
                    */
                    ...personas.filter((p) => p.lastName).map((p) => ({ "metadata.fullName": { $regex: String(p.lastName).trim().split(/\s+/)[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } })),
                ],
            },
        ],
    })
        .project({ password: 0 })
        .sort({ createdAt: 1 })
        .toArray()
        .then((xs) => xs.filter((x) => personaIds.some((id) => String(id) === String(x.metadata?.solicitudUserId) || String(id) === String(x._id)) || personas.some((p) => nombresCoinciden(nombreParaComparar(x), nombreParaComparar(p)))));
    const proyectos = new Map((await db().collection("projects").find({}).project({ name: 1, externalId: 1 }).toArray()).map((p) => [s(p._id), p]));
    const nombreProyecto = (id) => proyectos.get(s(id))?.name || `? (${s(id)})`;
    const nombresUsuarios = new Map();
    const nombreDe = async (id) => {
        if (!id)
            return "—";
        const k = s(id);
        if (!nombresUsuarios.has(k)) {
            const u = oid(k) ? await users.findOne({ _id: oid(k) }, { projection: { firstName: 1, lastName: 1, email: 1 } }) : null;
            nombresUsuarios.set(k, u ? `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email : `? ${k}`);
        }
        return nombresUsuarios.get(k);
    };
    titulo(`PERSONA (${personas.length})`);
    if (!personas.length)
        console.log("  Ningún usuario real con ese CUIT/id.");
    for (const p of personas) {
        console.log(`  ${p.firstName || ""} ${p.lastName || ""} · _id ${p._id} · email ${p.email} · tenant ${s(p.tenantId)}`);
        console.log(`    metadata.id (FRAME): ${s(p.metadata?.id) || "—"} · cuit ${s(p.metadata?.cuit)} · creado ${cuando(p.createdAt)} · actualizado ${cuando(p.updatedAt)}`);
        console.log(`    metadata.projects (vínculos que ve la ficha): ${(p.metadata?.projects || []).map((x) => s(x?._id ?? x)).join(", ") || "—"}`);
    }
    if (candidatos.length > personas.length)
        console.log(`  (con ese filtro también hay ${candidatos.length - personas.length} registro(s) que son solicitudes; van abajo)`);
    // ── Solicitudes ──────────────────────────────────────────────────────────────
    titulo(`SOLICITUDES (${solicitudes.length})`);
    for (const sol of solicitudes) {
        const m = sol.metadata || {};
        console.log(`\n  ▸ ${sol._id} · ${sol.firstName || ""} ${sol.lastName || ""} · estado ${m.solicitudStatus || "—"} · isSolicitud ${!!m.isSolicitud}`);
        if (m.solicitudUserId && !personaIds.some((id) => s(id) === s(m.solicitudUserId)))
            console.log(`    ⚠ APUNTA A OTRA PERSONA: ${await nombreDe(m.solicitudUserId)} (${s(m.solicitudUserId)}) → al aprobarla, el contrato fue a esa ficha`);
        console.log(`    creada ${cuando(sol.createdAt)} por ${await nombreDe(m.solicitudCreadaPor)} · actualizada ${cuando(sol.updatedAt)} · solicitudUserId ${s(m.solicitudUserId) || "—"}`);
        console.log(`    proyecto(s) pedidos: ${(m.projectIds || []).map(nombreProyecto).join(", ") || "—"}`);
        console.log(`    contrato pedido: ${m.nombre_contrato || "—"} · ${dia(m.startDate ?? m.fecha_alta_contrato)} → ${dia(m.dueDate ?? m.fecha_baja_contrato)} · ${m.schedule || `${m.hora_inicio || "?"}–${m.hora_fin || "?"}`} · área/turno ${corto(m.areaShiftAssignments)}`);
        console.log(`    empresa(s): ${corto(m.contratoEmpresas ?? m.empresaContratoId ?? m.empresa)} · reemplazo legajo ${s(m.empleado_id_reemplezado) || "—"} · reemplaza a ${s(m.replacedUserId) || "—"}`);
        if (m.solicitudRevision) {
            const r = m.solicitudRevision;
            console.log(`    REVISIÓN al aprobar: ${cuando(r.el)} por ${r.porNombre || "—"}${r.comentario ? ` · «${r.comentario}»` : ""}`);
            for (const c of r.cambios || [])
                console.log(`      - ${c.campo}: «${c.pedido}» → «${c.aprobado}»`);
        }
        if (m.solicitudReenviada)
            console.log(`    reenviada: ${corto(m.solicitudReenviada)}`);
        if (m.solicitudMotivoRechazo)
            console.log(`    motivo rechazo: ${m.solicitudMotivoRechazo}`);
        for (const a of m.avisosSuperposicion || [])
            console.log(`    SUPERPOSICIÓN guardada [${a.tipo}/${a.origen}${a.vigente ? "/vigente" : ""}]: ${a.mensaje}`);
    }
    // ── Vínculos ─────────────────────────────────────────────────────────────────
    const ups = await db()
        .collection("users_&_projects")
        .find({ $or: [...(personaIds.length ? [{ userId: { $in: personaIds } }] : []), ...(frameIds.length ? [{ externalEmployeeId: { $in: frameIds } }] : []), { "contracts.solicitudId": { $in: solicitudes.map((x) => x._id) } }] })
        .toArray();
    const enFicha = new Set(personas.flatMap((p) => (p.metadata?.projects || []).map((x) => s(x?._id ?? x))));
    const porProyecto = new Map();
    for (const up of ups)
        porProyecto.set(s(up.projectId), (porProyecto.get(s(up.projectId)) || 0) + 1);
    titulo(`VÍNCULOS users_&_projects (${ups.length})`);
    for (const up of ups) {
        const marcas = [
            (porProyecto.get(s(up.projectId)) || 0) > 1 ? "⚠ HAY OTRO VÍNCULO EN ESTE PROYECTO" : "",
            enFicha.has(s(up._id)) ? "en la ficha" : "⚠ NO ESTÁ EN metadata.projects",
            personaIds.some((id) => s(id) === s(up.userId)) ? "" : `⚠ userId ajeno ${s(up.userId)}`,
        ].filter(Boolean);
        console.log(`\n  ▸ ${up._id} · ${nombreProyecto(up.projectId)} · [${marcas.join(" · ")}]`);
        console.log(`    userId ${s(up.userId)} · externalProjectId ${s(up.externalProjectId)} · externalEmployeeId ${s(up.externalEmployeeId)} · creado ${cuando(up.createdAt ?? oid(up._id)?.getTimestamp?.())} · actualizado ${cuando(up.updatedAt)}`);
        (up.contracts || []).forEach((c, i) => {
            const lapida = c.estadoContrato === "ANULADO" ? " ✝ LÁPIDA" : "";
            console.log(`    #${String(i).padStart(2)} ${dia(c.fecha_alta_contrato)} → ${dia(c.fecha_baja_contrato)} · ${c.nombre_contrato || "—"} · estado ${c.estadoContrato || "—"}${lapida}` +
                ` · key ${s(c.contratoKey) || "—"} · origen ${c.origen || "—"} · sol ${s(c.solicitudId) || "—"} · carga ${c.fecha_carga || "—"}` +
                ` · ${c.hora_inicio || "?"}–${c.hora_fin || "?"} área ${s(c.areaId) || "—"} turno ${s(c.shiftId) || "—"}` +
                `${c.altaArcaPresentada ? ` · ARCA ${c.altaArcaPresentada.resultado || "?"}` : ""}${c.empleado_id_reemplezado ? ` · reemplaza ${c.empleado_id_reemplezado}` : ""}`);
        });
        if (!(up.contracts || []).length)
            console.log("    (sin contratos)");
    }
    // ── Anulados ─────────────────────────────────────────────────────────────────
    const upIds = ups.map((u) => u._id);
    const anulados = await db()
        .collection("contratos_anulados")
        .find({ $or: [...(personaIds.length ? [{ userId: { $in: personaIds } }] : []), { userProjectId: { $in: upIds } }, { "contrato.solicitudId": { $in: solicitudes.map((x) => x._id) } }] })
        .sort({ anuladoEl: 1 })
        .toArray();
    titulo(`CONTRATOS ANULADOS (${anulados.length})`);
    for (const a of anulados) {
        const c = a.contrato || {};
        console.log(`  ${cuando(a.anuladoEl)} · ${a.anuladoPorNombre || s(a.anuladoPor) || "—"} · origen ${a.origen} · vínculo ${a.userProjectId}${a.vinculoEliminado ? " (vínculo eliminado)" : ""} · #${a.posicion}`);
        console.log(`    ${dia(c.fecha_alta_contrato)} → ${dia(c.fecha_baja_contrato)} · ${c.nombre_contrato || "—"} · key ${s(a.contratoKey)} · sol ${s(c.solicitudId) || "—"} · motivo ${a.motivo || "—"}`);
    }
    // ── Auditoría ────────────────────────────────────────────────────────────────
    const eventos = await db()
        .collection("auditoria_contratos")
        .find({ el: { $gte: desde }, $or: [...(personaIds.length ? [{ userId: { $in: personaIds } }] : []), { userProjectId: { $in: upIds } }] })
        .sort({ el: 1 })
        .toArray();
    titulo(`AUDITORÍA desde ${desde.toISOString().slice(0, 10)} (${eventos.length})`);
    for (const e of eventos) {
        console.log(`  ${cuando(e.el)} · ${e.tipo} · vínculo ${e.userProjectId} #${e.posicion} · key ${s(e.contratoKey) || "—"} · origen ${e.origen} · ${e.operacion}` +
            ` · por ${e.por?.email || e.por?.userId || "—"} · ${e.detalle || ""}${e.motivo ? ` · motivo ${e.motivo}` : ""}`);
        if (e.resumen)
            console.log(`      resumen: ${e.resumen.nombre_contrato || "—"} ${dia(e.resumen.fecha_alta_contrato)} → ${dia(e.resumen.fecha_baja_contrato)}`);
        for (const c of e.cambios || [])
            console.log(`      ${c.campo}: ${corto(c.antes)} → ${corto(c.despues)}`);
    }
    // ── Resumen por solicitud aprobada ───────────────────────────────────────────
    titulo("RESUMEN POR SOLICITUD APROBADA");
    const aprobadas = solicitudes.filter((x) => x.metadata?.solicitudStatus === "aprobada");
    if (!aprobadas.length)
        console.log("  Ninguna aprobada.");
    for (const sol of aprobadas) {
        const id = s(sol._id);
        const vivos = ups.flatMap((up) => (up.contracts || []).map((c, i) => ({ up, c, i }))).filter(({ c }) => s(c.solicitudId) === id);
        const vivo = vivos.filter(({ c }) => c.estadoContrato !== "ANULADO");
        const lapidas = vivos.filter(({ c }) => c.estadoContrato === "ANULADO");
        const anul = anulados.filter((a) => s(a.contrato?.solicitudId) === id);
        const nombran = eventos.filter((e) => JSON.stringify(e.cambios || []).includes(id));
        const m = sol.metadata || {};
        console.log(`\n  ▸ ${id} · ${m.nombre_contrato || "—"} ${dia(m.startDate ?? m.fecha_alta_contrato)} → ${dia(m.dueDate ?? m.fecha_baja_contrato)} · aprobada ${cuando(m.solicitudRevision?.el)}`);
        console.log(`    contrato vivo: ${vivo.length ? `SÍ (${vivo.map(({ up, i }) => `${up._id} #${i} ${nombreProyecto(up.projectId)}`).join(", ")})` : "NO"}`);
        console.log(`    lápida: ${lapidas.length ? `SÍ (${lapidas.map(({ up, i }) => `${up._id} #${i}`).join(", ")})` : "NO"} · anulado: ${anul.length ? `SÍ (${anul.map((a) => cuando(a.anuladoEl)).join(", ")})` : "NO"}`);
        console.log(`    eventos de auditoría que la nombran: ${nombran.length}${nombran.map((e) => `\n      ${cuando(e.el)} ${e.tipo} ${e.operacion} vínculo ${e.userProjectId} · ${e.detalle || ""}`).join("")}`);
    }
}
main()
    .catch((e) => {
    console.error(e);
    process.exitCode = 1;
})
    .finally(() => mongoose.disconnect());
