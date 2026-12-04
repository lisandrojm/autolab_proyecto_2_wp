import "dotenv/config";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { connectDB, disconnectDB } from "../config/db.js";
import { Tenant } from "../models/Tenant.js";
import { Project } from "../models/Project.js";
import { Shift } from "../models/Shift.js";
import { Info } from "../models/Info.js";
import { idDe, sedeDe, sedePrincipalDe } from "../compartido/areaTurno.js";
import { horarioDelTurno, horariosDeSedeDelTurno } from "../compartido/horarioTurno.js";
import { huecosDeCobertura, textoDeDiasCortos } from "../compartido/coberturaTurnos.js";
import { normalizarDias, normalizarHorario } from "../compartido/sedeDatos.js";
import { contextoDeScript } from "../utils/contextoAuditoria.js";
/**
 * HORARIO POR SEDE EN EL CATÁLOGO DE TURNOS (04/12/2026).
 *
 * Huidobro es la sede de más de 40 proyectos activos: con el horario sólo por proyecto, cada uno tenía que fijar
 * Mañana 08–16 / Tarde 14–22 a mano. Desde `Shift.horariosPorSede` el turno dice su horario en una sede, y
 * `horarioDelTurno` resuelve proyecto → sede del catálogo → por defecto. Este script carga:
 *
 *   Mañana → Huidobro 08:00–16:00, Tronador 09:00–15:00
 *   Tarde  → Huidobro 14:00–22:00, Tronador 11:00–17:00
 *
 * Sólo toca esas sedes (todas sus filas, si están separadas por días): las demás quedan como están. No toca
 * proyectos (sus overrides siguen ganando) ni contratos.
 *
 * Antes de escribir cuenta, por sede, cuántos proyectos activos pasan a cubrir todo el horario de la sede con
 * este cambio (`huecosDeCobertura`, el mismo cálculo de Configuración por Área), cuántos ya lo cubrían y
 * cuántos siguen con huecos.
 *
 * Idempotente: corrido dos veces, la segunda no encuentra nada que hacer.
 * DRY por defecto: lista los cambios y no escribe. Con `--commit` escribe.
 *
 *   npm run turnos:horarios-de-sede:dry      (base de .env.production, tenant demo-tenant o TENANT_SLUG)
 *   npm run turnos:horarios-de-sede          (con --commit)
 */
export const HORARIOS = [
    { turno: "Mañana", sede: "Huidobro", startTime: "08:00", endTime: "16:00" },
    { turno: "Mañana", sede: "Tronador", startTime: "09:00", endTime: "15:00" },
    { turno: "Tarde", sede: "Huidobro", startTime: "14:00", endTime: "22:00" },
    { turno: "Tarde", sede: "Tronador", startTime: "11:00", endTime: "17:00" },
];
const norm = (s) => String(s || "").normalize("NFC").trim().toLowerCase();
/**
 * El horario por sede del turno con los `deseados` aplicados (puro). Una sede puede tener VARIAS filas
 * (separadas por días, divisor de turnos): se corrige la hora de cada una y se les dejan sus días. Una sede
 * deseada sin ninguna fila se agrega sin días. Las sedes que no están en `deseados` quedan como estaban.
 * `null` si no cambia nada.
 */
export function horariosConLosDeseados(actuales, deseados) {
    let cambia = false;
    const resultado = actuales.map((h) => {
        const d = deseados.find((x) => x.sedeId === h.sedeId);
        if (!d || (d.startTime === h.startTime && d.endTime === h.endTime))
            return h;
        cambia = true;
        return { ...h, startTime: d.startTime, endTime: d.endTime };
    });
    for (const d of deseados) {
        if (resultado.some((h) => h.sedeId === d.sedeId))
            continue;
        cambia = true;
        resultado.push({ sedeId: d.sedeId, startTime: d.startTime, endTime: d.endTime });
    }
    return cambia ? resultado : null;
}
/** La sede de una fila de areasConfig (sin sede = la principal del proyecto). */
const sedeDeLaFila = (p, fila) => sedeDe(fila?.sedeId) ?? sedePrincipalDe(p.metadata);
/**
 * ¿El proyecto cubre todo el horario de la sede con sus turnos, en todas sus filas de esa sede? `null` si no
 * tiene filas con turnos en la sede o la sede no tiene horario cargado.
 */
export function cubreLaSede(p, sedeId, sede, turnos) {
    const filas = (p.areasConfig || []).filter((f) => sedeDeLaFila(p, f) === sedeId && (f.shiftIds || []).length > 0);
    if (filas.length === 0)
        return null;
    for (const f of filas) {
        const deLaFila = (f.shiftIds || [])
            .map((id) => turnos.get(idDe(id)))
            .filter(Boolean)
            .flatMap((t) => horarioDelTurno(p, sedeId, t).grupos.map((g) => ({ startTime: g.startTime, endTime: g.endTime, days: g.dias })));
        const huecos = huecosDeCobertura(sede.horario, sede.dias, deLaFila);
        if (huecos === null)
            return null;
        if (huecos.length > 0)
            return false;
    }
    return true;
}
async function main() {
    const COMMIT = process.argv.includes("--commit");
    const slug = process.env.TENANT_SLUG?.trim() || "demo-tenant";
    contextoDeScript("horariosDeSedeEnCatalogo", { motivo: "horario por sede en el catálogo de turnos" });
    await connectDB();
    mongoose.set("debug", false);
    console.log(`\n${COMMIT ? "APLICANDO CAMBIOS (--commit)" : "DRY RUN: no escribe nada (agregá --commit para aplicar)"}  · tenant ${slug}`);
    const tenant = await Tenant.findOne({ slug }).select("_id name").lean();
    if (!tenant)
        throw new Error(`No existe el tenant ${slug}`);
    const tid = tenant._id;
    // Sedes: catálogo global (Info «sede», sin tenant). Se buscan por nombre.
    const infos = await Info.find({ type: "sede" }).select("name data").lean();
    const sedePorNombre = (n) => {
        const hallada = infos.filter((x) => norm(x.data?.nombre || x.name) === norm(n));
        if (hallada.length !== 1)
            throw new Error(hallada.length ? `Hay ${hallada.length} sedes «${n}»` : `No existe la sede «${n}»`);
        return hallada[0];
    };
    const sedes = new Map();
    for (const nombre of [...new Set(HORARIOS.map((h) => h.sede))]) {
        const s = sedePorNombre(nombre);
        sedes.set(Number(s.data.id), { nombre, horario: normalizarHorario(s.data?.horario), dias: normalizarDias(s.data?.dias) });
    }
    const idDeSede = (nombre) => [...sedes].find(([, s]) => s.nombre === nombre)[0];
    // Turnos: por nombre exacto (sin repetidos).
    const catalogo = await Shift.find({ tenantId: tid }).select("name startTime endTime days sedeIds horariosPorSede").lean();
    const turnoPorNombre = (n) => {
        const hallado = catalogo.filter((t) => norm(t.name) === norm(n));
        if (hallado.length !== 1)
            throw new Error(hallado.length ? `Hay ${hallado.length} turnos «${n}» en ${slug}` : `No existe el turno «${n}» en ${slug}`);
        return hallado[0];
    };
    // 1. El cambio en el catálogo.
    console.log("\n1. Horario por sede en el catálogo:");
    const cambios = [];
    for (const nombre of [...new Set(HORARIOS.map((h) => h.turno))]) {
        const t = turnoPorNombre(nombre);
        const deseados = HORARIOS.filter((h) => h.turno === nombre).map((h) => ({ sedeId: idDeSede(h.sede), startTime: h.startTime, endTime: h.endTime }));
        const actuales = horariosDeSedeDelTurno(t);
        const nuevos = horariosConLosDeseados(actuales, deseados);
        const texto = (l) => (l.length ? l.map((h) => `${sedes.get(h.sedeId)?.nombre || `sede ${h.sedeId}`}${h.dias?.length ? ` ${textoDeDiasCortos(h.dias)}` : ""} ${h.startTime}–${h.endTime}`).join(", ") : "ninguno");
        if (!nuevos) {
            console.log(`  · «${t.name}» ya tiene ${texto(actuales)}: nada que hacer`);
            continue;
        }
        console.log(`  · «${t.name}» (por defecto ${t.startTime}–${t.endTime}): ${texto(actuales)} → ${texto(nuevos)}`);
        cambios.push({ turno: t, nuevos });
    }
    // 2. Cobertura de los proyectos activos de cada sede, antes y después.
    const turnosAntes = new Map(catalogo.map((t) => [String(t._id), t]));
    const turnosDespues = new Map(turnosAntes);
    for (const c of cambios)
        turnosDespues.set(String(c.turno._id), { ...c.turno, horariosPorSede: c.nuevos });
    const activos = await Project.find({ tenantId: tid, status: "active" }).select("name areasConfig metadata.sedeIds metadata.sedeId metadata.horariosPorSede").lean();
    console.log(`\n2. Cobertura del horario de la sede (proyectos activos con turnos en esa sede):`);
    for (const [sedeId, sede] of sedes) {
        if (!sede.horario) {
            console.log(`  · ${sede.nombre}: sin horario cargado, no se controla`);
            continue;
        }
        const pasan = [];
        const yaCubrian = [];
        const siguen = [];
        const dejan = [];
        for (const p of activos) {
            const antes = cubreLaSede(p, sedeId, sede, turnosAntes);
            if (antes === null)
                continue;
            const despues = cubreLaSede(p, sedeId, sede, turnosDespues);
            if (!antes && despues)
                pasan.push(p.name);
            else if (antes && despues)
                yaCubrian.push(p.name);
            else if (antes && !despues)
                dejan.push(p.name);
            else
                siguen.push(p.name);
        }
        const total = pasan.length + yaCubrian.length + siguen.length + dejan.length;
        console.log(`  · ${sede.nombre} (${total} proyectos): pasan a cubrir todo ${pasan.length} · ya cubrían ${yaCubrian.length} · siguen con huecos ${siguen.length}${dejan.length ? ` · DEJAN de cubrir ${dejan.length}` : ""}`);
        if (pasan.length)
            console.log(`      pasan: ${pasan.join("; ")}`);
        if (siguen.length)
            console.log(`      siguen con huecos: ${siguen.join("; ")}`);
        if (dejan.length)
            console.log(`      ⚠ dejan de cubrir: ${dejan.join("; ")}`);
    }
    if (COMMIT) {
        for (const c of cambios)
            await Shift.updateOne({ _id: c.turno._id, tenantId: tid }, { $set: { horariosPorSede: c.nuevos } });
        console.log(`\n${cambios.length} turno(s) actualizados.`);
    }
    else if (cambios.length) {
        console.log(`\nDRY RUN: ${cambios.length} turno(s) por actualizar. Corré con --commit para aplicar.`);
    }
    await disconnectDB();
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    main().catch(async (e) => {
        console.error(e);
        await disconnectDB().catch(() => { });
        process.exit(1);
    });
}
