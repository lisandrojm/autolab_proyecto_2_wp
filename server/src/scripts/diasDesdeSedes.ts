import "dotenv/config";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { connectDB, disconnectDB } from "../config/db.js";
import { Tenant } from "../models/Tenant.js";
import { Shift } from "../models/Shift.js";
import { recalcularDiasDeTurnos } from "../services/diasDeTurnos.js";
import { textoDeDiasCortos } from "../compartido/coberturaTurnos.js";
import { contextoDeScript } from "../utils/contextoAuditoria.js";

/**
 * LOS DÍAS DE LOS TURNOS PASAN A SALIR DE LAS SEDES (04/12/2026).
 *
 * Hasta ahora los días se cargaban en el turno («Días Laborales») y en cada fila del horario por sede, además
 * de en la sede. Desde `compartido/diasDesdeSedes.ts` la única fuente es la sede: `Shift.days` es la unión de los
 * días de las sedes donde vale el turno y cada fila por sede lleva los días de su sede. El server lo mantiene al
 * guardar turnos y sedes; este script deja consistente lo que ya está cargado.
 *
 * Toca TODOS los tenants (las sedes son un catálogo global). No toca proyectos: los días por proyecto (divisor
 * de turnos) son un override aparte y siguen valiendo.
 *
 * Idempotente: corrido dos veces, la segunda no encuentra nada que hacer.
 * DRY por defecto: lista los cambios y no escribe. Con `--commit` escribe.
 *
 *   npm run turnos:dias-desde-sedes:dry
 *   npm run turnos:dias-desde-sedes          (con --commit)
 */
async function main() {
  const COMMIT = process.argv.includes("--commit");
  contextoDeScript("diasDesdeSedes", { motivo: "los días de los turnos salen de las sedes" });
  await connectDB();
  mongoose.set("debug", false);
  console.log(`\n${COMMIT ? "APLICANDO CAMBIOS (--commit)" : "DRY RUN: no escribe nada (agregá --commit para aplicar)"}`);

  // Foto de cómo están ANTES (en --commit el recálculo los pisa).
  const porTurno = new Map<string, any>(((await Shift.find().select("tenantId days horariosPorSede").lean()) as any[]).map((t) => [String(t._id), t]));
  const tenants = new Map<string, string>(((await Tenant.find().select("_id name slug").lean()) as any[]).map((t) => [String(t._id), String(t.slug || t.name)]));
  const { revisados, cambiados } = await recalcularDiasDeTurnos({ dry: !COMMIT });

  console.log(`\n${revisados} turno(s) revisados, ${cambiados.length} con días que no siguen a sus sedes:`);
  for (const c of cambiados) {
    const antes = porTurno.get(c._id);
    const filas = (l: any[]) => (l?.length ? l.map((h) => `${h.sedeId}${h.dias?.length ? ` ${textoDeDiasCortos(h.dias)}` : ""} ${h.startTime}–${h.endTime}`).join(", ") : "sin filas");
    console.log(`  · [${tenants.get(String(antes?.tenantId)) || "?"}] «${c.name}»: días ${textoDeDiasCortos(antes?.days || [])} → ${textoDeDiasCortos(c.days)} · por sede: ${filas(antes?.horariosPorSede)} → ${filas(c.horariosPorSede)}`);
  }
  console.log(COMMIT ? `\n${cambiados.length} turno(s) actualizados.` : cambiados.length ? `\nDRY RUN: ${cambiados.length} turno(s) por actualizar. Corré con --commit para aplicar.` : "\nNada que hacer.");
  await disconnectDB();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(async (e) => {
    console.error(e);
    await disconnectDB().catch(() => {});
    process.exit(1);
  });
}
