import { Types } from "mongoose";
import { claveAreaTurno, clavesDelMiembro, sedePrincipalDe } from "../compartido/areaTurno.js";
import { Project } from "../models/Project.js";
import { alcanceDeResponsable } from "../utils/visibilidadResponsable.js";
/*
  A QUIÉN VE QUIEN MIRA, en «Por vencer» y en «Pruebas por vencer» (29/11/2026: salió de `contratosPorVencer.ts` para
  compartirlo, sin cambiar la regla):
   - El SUPERVISOR del proyecto (responsable): todos los contratos del proyecto.
   - El COORDINADOR: sólo los de las áreas y turnos que coordina, con la sede de cada fila (el de «Edición · Libertador»
     no ve los de «Edición · Huidobro»).
  Las áreas de la persona salen de su fila del equipo —el equipo es la verdad (30/10/2026)— y las del contrato sólo
  si no tiene fila.
*/
const idDe = (x) => (x && typeof x === "object" ? String(x._id ?? "") : x ? String(x) : "");
/** Las combinaciones área/turno de un contrato. */
export const combosDeContrato = (c) => {
    const desdeAsignaciones = (c.areaShiftAssignments || [])
        .map((a) => ({ areaId: idDe(a.areaId), shiftIds: (a.shiftIds || []).map(idDe).filter(Boolean), sedeId: a.sedeId }))
        .filter((a) => a.areaId && a.shiftIds.length > 0);
    if (desdeAsignaciones.length > 0)
        return desdeAsignaciones;
    return idDe(c.areaId) && idDe(c.shiftId) ? [{ areaId: idDe(c.areaId), shiftIds: [idDe(c.shiftId)] }] : [];
};
/** Las combinaciones área/turno de la PERSONA en el proyecto: su fila del equipo, o el contrato si no tiene fila. */
export const combosDelMiembro = (fila, c) => fila ? combosDeContrato({ areaShiftAssignments: fila.areaShiftAssignments || [] }) : combosDeContrato(c);
export async function alcanceDeQuienMira(tenantId, userId) {
    const tenant = new Types.ObjectId(String(tenantId));
    const yo = new Types.ObjectId(String(userId));
    const [{ proyectos: supervisados }, conCoordinacion] = await Promise.all([
        alcanceDeResponsable(tenant, String(userId)),
        Project.find({ tenantId: tenant, "coordinatorAssignments.userId": yo }).select("_id coordinatorAssignments areasConfig metadata.sedeIds metadata.sedeId").lean(),
    ]);
    const supervisa = new Set(supervisados.map(String));
    const coordina = new Map();
    const areasDe = new Map();
    const principalDe = new Map();
    for (const p of conCoordinacion) {
        const combos = new Set();
        for (const a of p.coordinatorAssignments || [])
            if (String(a.userId) === String(userId))
                combos.add(claveAreaTurno(a));
        coordina.set(String(p._id), combos);
        areasDe.set(String(p._id), p.areasConfig || []);
        principalDe.set(String(p._id), sedePrincipalDe(p.metadata));
    }
    const projectIds = [...new Set([...supervisa, ...coordina.keys()])];
    const filaDelEquipo = new Map();
    if (projectIds.length > 0)
        for (const p of (await Project.find({ _id: { $in: projectIds.map((id) => new Types.ObjectId(id)) } }).select("teamConfig.userId teamConfig.areaShiftAssignments").lean()))
            for (const f of p.teamConfig || [])
                filaDelEquipo.set(`${p._id}:${f.userId}`, f);
    const loVe = (pid, up, c) => {
        if (supervisa.has(pid))
            return true;
        const mios = coordina.get(pid);
        const suyos = [...clavesDelMiembro(combosDelMiembro(filaDelEquipo.get(`${pid}:${up.userId}`), c), { areasConfig: areasDe.get(pid), sedePrincipal: principalDe.get(pid) })];
        return !!mios && suyos.some((k) => mios.has(k));
    };
    return { projectIds, supervisa, filaDelEquipo, loVe };
}
