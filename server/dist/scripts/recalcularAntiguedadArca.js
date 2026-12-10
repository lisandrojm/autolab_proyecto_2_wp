/**
 * RECALCULA LA ANTIGÜEDAD DE ARCA DE TODAS LAS PERSONAS (10/12/2026), para aplicar el corte por contrato
 * indeterminado terminado (ver `aplicarCorte` en utils/antiguedadArca.ts). El sync diario sólo recalcula a
 * quien tiene una relación abierta o le llegó algo nuevo; esto pasa por todos una vez.
 *
 *   npm run arca:recalcular-antiguedad:dry   # dice a cuántos les cambia y muestra algunos, sin escribir
 *   npm run arca:recalcular-antiguedad       # escribe
 *
 * Sólo toca `antiguedad_arca` (la cuenta), nunca las relaciones.
 */
import mongoose from "mongoose";
import { RelacionLaboralArca } from "../models/RelacionLaboralArca.js";
import { AntiguedadArca } from "../models/AntiguedadArca.js";
import { antiguedadesDe } from "../utils/antiguedadArca.js";
import { isoDe, recalcularAntiguedad } from "../services/arca/relacionesArcaStore.js";
import { textoAntiguedad } from "../compartido/antiguedadTexto.js";
import { hoyArgentina } from "../utils/contratoVigencia.js";
async function main() {
    const commit = process.argv.includes("--commit");
    await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME });
    const hoy = hoyArgentina();
    console.log(`${commit ? "MODO COMMIT" : "DRY-RUN"} · hoy ${hoy}`);
    const tenants = await RelacionLaboralArca.distinct("tenantId");
    for (const tenantId of tenants) {
        const docs = await RelacionLaboralArca.find({ tenantId, excluidaDeAntiguedad: null }).select("cuil empleadoraCuit fechaInicio fechaFin apellidoNombre modalidadContrato situacionBaja").lean();
        const porCuil = new Map();
        for (const d of docs) {
            if (!porCuil.has(d.cuil))
                porCuil.set(d.cuil, []);
            porCuil.get(d.cuil).push({ empleadoraCuit: d.empleadoraCuit, fechaInicio: isoDe(d.fechaInicio), fechaFin: isoDe(d.fechaFin), apellidoNombre: d.apellidoNombre, modalidadContrato: d.modalidadContrato || "", situacionBaja: d.situacionBaja || "" });
        }
        const actuales = await AntiguedadArca.find({ tenantId, empleadoraCuit: { $ne: null } }).select("cuil empleadoraCuit diasTrabajados").lean();
        const antes = new Map(actuales.map((a) => [`${a.cuil}|${a.empleadoraCuit}`, Number(a.diasTrabajados) || 0]));
        let conCorte = 0, cambian = 0;
        const ejemplos = [];
        for (const [cuil, rels] of porCuil) {
            const filas = antiguedadesDe(rels, hoy).filter((f) => f.empleadoraCuit !== null);
            if (filas.some((f) => f.corte))
                conCorte++;
            const distintas = filas.filter((f) => antes.get(`${cuil}|${f.empleadoraCuit}`) !== f.metricas.diasTrabajados);
            if (distintas.length) {
                cambian++;
                if (ejemplos.length < 25)
                    ejemplos.push(`  ${cuil} ${rels[0].apellidoNombre || ""}: ` + distintas.map((f) => `${f.empleadoraCuit} ${textoAntiguedad(antes.get(`${cuil}|${f.empleadoraCuit}`) ?? 0)} → ${textoAntiguedad(f.metricas.diasTrabajados)}${f.corte ? ` (corte ${f.corte.fecha}: ${f.corte.motivo || "sin motivo"})` : ""}`).join("; "));
            }
        }
        console.log(`tenant ${tenantId}: ${porCuil.size} personas · ${conCorte} con corte por indeterminado terminado · ${cambian} cambian`);
        ejemplos.forEach((e) => console.log(e));
        if (commit) {
            const escritas = await recalcularAntiguedad(tenantId, porCuil.keys(), hoy);
            console.log(`  escritas ${escritas} filas de antigüedad`);
        }
    }
    if (!commit)
        console.log("Sin --commit no se escribió nada.");
    await mongoose.disconnect();
}
main().catch(async (e) => {
    console.error(e?.message || e);
    await mongoose.disconnect().catch(() => { });
    process.exit(1);
});
