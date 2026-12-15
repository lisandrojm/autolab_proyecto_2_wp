import { Types } from "mongoose";
import UserProject from "../models/UserProject.js";
import { actualizarContratos } from "./escrituraContratos.js";
import { Area } from "../models/Area.js";
import { Shift } from "../models/Shift.js";
import { contratosQueRigenDelProyecto } from "../utils/contratosQueRigen.js";
import { hoyArgentina } from "../utils/contratoVigencia.js";
import { firmaDeAreas } from "../compartido/configDelEquipo.js";
import { areasDelContrato, filasDeArea, repartirAreas, vigentesALaVez } from "./equipoSegunContratos.js";

/**
 * EL ÁREA Y EL TURNO DEL EQUIPO, TAMBIÉN EN EL CONTRATO QUE RIGE (12/11/2026).
 *
 * Pedido: «el equipo debe tener exactamente los turnos del contrato»; que el equipo diga «Tarde» y el
 * contrato «Mañana» confunde. Guardar un contrato ya deja al equipo igual (`queActualizarDelEquipo`); esto
 * cubre el otro sentido: cuando el área se cambia desde el equipo (Jerarquía, tabla del equipo, «Pasar
 * todos a…»), se escribe la misma área, turnos y sede en el contrato que rige de cada persona.
 *
 * Toca SÓLO el área/turno del contrato (`areaShiftAssignments`, `areaId`, `shiftId`, `nombre_area`,
 * `nombre_turno`): ni fechas, ni horario, ni sueldos, ni `sede_id` (de la sede del contrato sale el
 * domicilio de ARCA). Se escribe por el servicio de escritura (D4), por la `contratoKey` del contrato: si
 * alguien lo anuló en el medio, no se escribe (antes, por posición y con la misma clave en esa posición;
 * y antes todavía comparando alta y baja, que el lector ahora devuelve normalizadas).
 *
 * VARIOS CONTRATOS VIGENTES A LA VEZ (14/11/2026): el equipo muestra la suma de todos, así que lo que llega
 * de ahí se reparte entre ellos con `repartirAreas` —cada uno conserva lo suyo, lo nuevo va al que rige— en
 * vez de copiarle la suma entera al que rige (un contrato de la Tarde terminaría diciendo Mañana y Tarde).
 *
 * Devuelve cuántos contratos cambió.
 */
export async function llevarAreasAlContratoQueRige(projectId: string | Types.ObjectId, asignacionesPorUsuario: Map<string, any[]>): Promise<number> {
  if (asignacionesPorUsuario.size === 0) return 0;
  const contratoDe = await contratosQueRigenDelProyecto(String(projectId), hoyArgentina());
  const pendientes = [...asignacionesPorUsuario.entries()]
    .map(([userId, asignaciones]) => ({ userId, asignaciones: asignaciones || [], contrato: contratoDe.get(userId) }))
    .filter((p) => p.contrato && Number.isInteger(p.contrato._indice))
    // Qué contrato recibe qué. Con uno solo, el que rige recibe todo (como siempre); con varios vigentes, cada uno lo suyo.
    .map((p) => {
      const varios = vigentesALaVez(p.contrato);
      if (!varios) return { ...p, escrituras: firmaDeAreas(p.contrato.areaShiftAssignments) !== firmaDeAreas(p.asignaciones) ? [{ contrato: p.contrato, asignaciones: p.asignaciones }] : [] };
      if (firmaDeAreas(areasDelContrato(p.contrato) || []) === firmaDeAreas(p.asignaciones)) return { ...p, escrituras: [] };
      const repartidas = repartirAreas(p.asignaciones, varios.map(filasDeArea), 0);
      return { ...p, escrituras: varios.map((contrato, i) => ({ contrato, asignaciones: repartidas[i] })).filter((e) => firmaDeAreas(filasDeArea(e.contrato)) !== firmaDeAreas(e.asignaciones)) };
    })
    .filter((p) => p.escrituras.length > 0);
  if (!pendientes.length) return 0;

  const ids = (sel: (a: any) => any[]) => [...new Set(pendientes.flatMap((p) => p.asignaciones.flatMap(sel)).map(String))].filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
  const [areas, turnos] = await Promise.all([
    Area.find({ _id: { $in: ids((a) => [a.areaId]) } }).select("name").lean(),
    Shift.find({ _id: { $in: ids((a) => a.shiftIds || []) } }).select("name").lean(),
  ]);
  const nombreArea = new Map((areas as any[]).map((a) => [String(a._id), String(a.name || "")]));
  const nombreTurno = new Map((turnos as any[]).map((t) => [String(t._id), String(t.name || "")]));

  // El vínculo de cada persona en el proyecto (uno por persona y proyecto): el servicio escribe por vínculo.
  const vinculoDe = new Map(
    ((await UserProject.find({ projectId: new Types.ObjectId(String(projectId)), userId: { $in: pendientes.map((p) => new Types.ObjectId(p.userId)) } }).select("_id userId").lean()) as any[]).map((v) => [String(v.userId), v._id]),
  );

  let cambiados = 0;
  for (const p of pendientes) {
    const vinculo = vinculoDe.get(String(p.userId));
    if (!vinculo) continue;
    for (const e of p.escrituras) {
      const primera = e.asignaciones[0];
      const areaId = primera?.areaId ?? null;
      const shiftId = primera?.shiftIds?.[0] ?? null;
      // Por el servicio de escritura (D4): por su clave (la posición, si no tiene), nunca una lápida, uno por uno.
      const r = await actualizarContratos(vinculo, [
        {
          ...(e.contrato.contratoKey ? { contratoKey: e.contrato.contratoKey } : { posicion: e.contrato._indice }),
          set: {
            areaShiftAssignments: e.asignaciones,
            areaId,
            shiftId,
            nombre_area: (areaId && nombreArea.get(String(areaId))) || "Sin área",
            nombre_turno: (shiftId && nombreTurno.get(String(shiftId))) || "Sin turno",
          },
        },
      ]);
      if (r.cambio) cambiados++;
    }
  }
  return cambiados;
}
