import { horarioDelTurno, textoHorarioTurno } from "../../compartido/horarioTurno.js";
import { Types } from "mongoose";
import UserProject from "../../models/UserProject.js";
import { Project } from "../../models/Project.js";
import { User } from "../../models/User.js";
import { Area } from "../../models/Area.js";
import { Shift } from "../../models/Shift.js";
import { Info } from "../../models/Info.js";
import { etiquetaDeTurno } from "../../compartido/etiquetaTurno.js";
import { claveAreaTurno, idDe, sedeDe, sedeEnArea, sedePrincipalDe } from "../../compartido/areaTurno.js";
import { condicionVigenteExpr, fechaISOExpr } from "../../utils/contratosQueRigen.js";
import { hoyArgentina } from "../../utils/contratoVigencia.js";
import { filaSegunContratos } from "../equipoSegunContratos.js";
import { nombreDePersona } from "../novedadesNotificaciones.js";
import { proyectosDePersonas } from "../vinculos.js";
import { contratosComoArray } from "../contratosDeVinculos.js";
import { datosDeCuentas } from "../cuentas.js";

/** Una combinación área × turno de la persona en un proyecto, con quién la supervisa y quién coordina el proyecto. */
export interface EquipoDeLaPersona {
  proyecto: string;
  area: string;
  /**
   * La sede de la fila del área («La corte»), como en el equipo del proyecto: la fila sin sede se nombra con la sede
   * principal del proyecto. "" si no hay sede que nombrar.
   */
  sede: string;
  /** El área tiene varias sedes y la persona no está en ninguna (en el equipo: «falta sede»). */
  faltaSede?: boolean;
  turno: string;
  /** «06:00 - 12:00», o "" si el turno no tiene horario. */
  horario: string;
  supervisores: string[];
  coordinador: string;
}

/**
 * ÁREA, TURNO, SUPERVISOR Y COORDINADOR DE CADA PERSONA (29/11/2026, pedido del usuario para el tablero de la
 * campaña de goce). Es la misma regla que `cadenaDeAprobacion` (quién aprueba sus vacaciones), en bloque:
 *   · Por cada proyecto donde tiene un contrato VIGENTE HOY, su área/turno sale de sus contratos vigentes
 *     (`filaSegunContratos`, como Equipos y contratos por vencer).
 *   · Supervisores: los de `coordinatorAssignments` del proyecto con la misma combinación área × turno × sede.
 *   · Coordinador: el responsable del proyecto (`responsableUsuarioId`, su cuenta, D8).
 * A diferencia de la cadena, acá se muestra también a la persona si es la supervisora de su propia área: es para
 * ver quién está a cargo, no para decidir quién aprueba.
 *
 * Por el peso (la latencia contra Atlas es de bytes): de `users_&_projects` viajan sólo los contratos vigentes y
 * sólo los campos de área (se filtran en la base, por el índice proyecto + persona); de los proyectos, sólo las
 * filas del equipo de estas personas.
 */
export async function equipoDeLasPersonas(tid: Types.ObjectId, userIds: string[], hoy: string = hoyArgentina()): Promise<Map<string, EquipoDeLaPersona[]>> {
  const out = new Map<string, EquipoDeLaPersona[]>();
  const ids = [...new Set(userIds.filter((id) => Types.ObjectId.isValid(id)))].map((id) => new Types.ObjectId(id));
  if (ids.length === 0) return out;

  // Sus proyectos, por sus vínculos (D1).
  const proyectosDe = await proyectosDePersonas(ids);
  const idsProyectos = [...new Set([...proyectosDe.values()].flat().map(String))].filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
  if (idsProyectos.length === 0) return out;

  const vinculos: any[] = await UserProject.aggregate([
    { $match: { projectId: { $in: idsProyectos }, userId: { $in: ids } } },
    // Los contratos, de la colección `contratos` (D3), en el orden del array.
    { $project: { projectId: 1, userId: 1 } },
    ...contratosComoArray(["estadoContrato", "fecha_alta_contrato", "fecha_baja_contrato", "fecha_carga", "areaShiftAssignments", "areaId", "shiftId"]),
    {
      $project: {
        _id: 0,
        projectId: 1,
        userId: 1,
        vigentes: {
          $filter: {
            input: {
              $map: {
                input: { $ifNull: ["$contracts", []] },
                as: "c",
                in: {
                  estado: { $ifNull: ["$$c.estadoContrato", null] },
                  alta: fechaISOExpr("$$c.fecha_alta_contrato"),
                  baja: fechaISOExpr("$$c.fecha_baja_contrato"),
                  contrato: {
                    estadoContrato: "$$c.estadoContrato",
                    fecha_alta_contrato: "$$c.fecha_alta_contrato",
                    fecha_baja_contrato: "$$c.fecha_baja_contrato",
                    fecha_carga: "$$c.fecha_carga",
                    areaShiftAssignments: "$$c.areaShiftAssignments",
                    areaId: "$$c.areaId",
                    shiftId: "$$c.shiftId",
                  },
                },
              },
            },
            as: "k",
            cond: condicionVigenteExpr(hoy),
          },
        },
      },
    },
    { $match: { "vigentes.0": { $exists: true } } },
  ]);
  if (vinculos.length === 0) return out;

  const proyectos: any[] = await Project.aggregate([
    { $match: { _id: { $in: [...new Set(vinculos.map((v) => String(v.projectId)))].map((id) => new Types.ObjectId(id)) }, tenantId: tid } },
    {
      $project: {
        name: 1,
        coordinatorAssignments: 1,
        areasConfig: 1,
        "metadata.sedeIds": 1,
        "metadata.sedeId": 1,
        "metadata.horariosPorSede": 1,
        responsableUsuarioId: 1,
        teamConfig: { $filter: { input: { $ifNull: ["$teamConfig", []] }, as: "f", cond: { $in: ["$$f.userId", ids] } } },
      },
    },
  ]);
  const proyectoPorId = new Map(proyectos.map((p) => [String(p._id), p]));

  // Los nombres de una vez: áreas, turnos, supervisores y responsables (por id de FRAME).
  const valido = (lista: string[]) => [...new Set(lista)].filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
  const idsSupervisores = proyectos.flatMap((p) => ((p.coordinatorAssignments || []) as any[]).map((a) => idDe(a?.userId)));
  const idsResponsables = proyectos.map((p) => idDe(p?.responsableUsuarioId)).filter(Boolean);
  const [supervisores, responsables] = await Promise.all([
    idsSupervisores.length ? User.find({ _id: { $in: valido(idsSupervisores) } }).select("firstName lastName email metadata.fullName").lean() : [],
    // El responsable es una cuenta (D8): su nombre, de `usuarios` o de su persona.
    idsResponsables.length ? datosDeCuentas(valido(idsResponsables)).then((m) => [...m.values()]) : [],
  ]);
  const nombreDeUsuario = new Map((supervisores as any[]).map((u) => [String(u._id), nombreDePersona(u)]));
  const nombreDeResponsable = new Map((responsables as any[]).map((u) => [String(u._id), nombreDePersona(u)]));

  // Las filas de área de cada persona en cada proyecto (contrato vigente, o la fila del equipo si el contrato no dice).
  const filas = vinculos
    .map((v) => {
      const p = proyectoPorId.get(String(v.projectId));
      if (!p) return null;
      const yo = String(v.userId);
      const filaEquipo = ((p.teamConfig || []) as any[]).find((f) => String(f?.userId) === yo) || { userId: yo };
      const fila = filaSegunContratos(filaEquipo, (v.vigentes || []).map((k: any) => k.contrato), hoy);
      return { yo, p, asignaciones: ((fila?.areaShiftAssignments || []) as any[]).filter((a) => idDe(a?.areaId)) };
    })
    .filter(Boolean) as { yo: string; p: any; asignaciones: any[] }[];
  const sedeDeLaFila = (p: any, a: any) => sedeEnArea(p.areasConfig || [], idDe(a.areaId), a.sedeId, sedePrincipalDe(p.metadata));
  /*
    LA SEDE QUE SE NOMBRA, como la columna del equipo del proyecto (`ProjectTeamPage`, 12/11/2026): la de la fila; la
    fila sin sede es la de la sede PRINCIPAL y se nombra también («Técnica · La corte»). Sin fila (falta elegir), nada.
  */
  const sedeANombrar = (p: any, a: any): number | null => {
    const fila = sedeDeLaFila(p, a);
    return fila === undefined ? null : (fila ?? sedeDe(a.sedeId) ?? sedePrincipalDe(p.metadata) ?? null);
  };
  const idsSedes = [...new Set(filas.flatMap((f) => f.asignaciones.map((a) => sedeANombrar(f.p, a)).filter((x): x is number => typeof x === "number")))];
  const [areas, turnos, sedes] = await Promise.all([
    Area.find({ _id: { $in: valido(filas.flatMap((f) => f.asignaciones.map((a) => idDe(a.areaId)))) } }).select("name").lean(),
    Shift.find({ _id: { $in: valido(filas.flatMap((f) => f.asignaciones.flatMap((a) => (a.shiftIds || []).map(idDe)))) } }).select("name startTime endTime days horariosPorSede").lean(),
    idsSedes.length ? Info.find({ type: "sede", "data.id": { $in: idsSedes } }).select("name data.id data.nombre").lean() : [],
  ]);
  const nombreArea = new Map((areas as any[]).map((a) => [String(a._id), String(a.name || "")]));
  const turnoPorId = new Map((turnos as any[]).map((t) => [String(t._id), t]));
  // El horario del turno es el de ESE proyecto en la sede de la fila (04/12/2026), no el del catálogo.
  const turnoEn = (p: any, sede: number | null | undefined, t: any) => {
    const h = horarioDelTurno(p, sede ?? null, t);
    return { nombre: etiquetaDeTurno(String(t.name || "")), horario: textoHorarioTurno(h, " - ") };
  };
  // El nombre de la sede como en el equipo del proyecto (el de la lista de sedes).
  const nombreSede = new Map((sedes as any[]).map((x) => [Number(x.data?.id), String(x.name || x.data?.nombre || "")]));

  for (const { yo, p, asignaciones } of filas) {
    const coordinador = nombreDeResponsable.get(idDe(p?.responsableUsuarioId)) || "";
    const lista = out.get(yo) || [];
    if (asignaciones.length === 0) lista.push({ proyecto: String(p.name || ""), area: "", sede: "", turno: "", horario: "", supervisores: [], coordinador });
    for (const a of asignaciones) {
      const areaId = idDe(a.areaId);
      const sede = sedeDeLaFila(p, a);
      const turnosDeLaFila: unknown[] = (a.shiftIds || []).length ? a.shiftIds : [null];
      for (const t of turnosDeLaFila) {
        const shiftId = t == null ? "" : idDe(t);
        const clave = shiftId && sede !== undefined ? claveAreaTurno({ areaId, shiftId, sedeId: sede }) : null;
        const sups = clave ? [...new Set(((p.coordinatorAssignments || []) as any[]).filter((x) => x?.userId && claveAreaTurno(x) === clave).map((x) => nombreDeUsuario.get(idDe(x.userId)) || "").filter(Boolean))] : [];
        const aNombrar = sedeANombrar(p, a);
        const turno = shiftId && turnoPorId.get(shiftId) ? turnoEn(p, aNombrar, turnoPorId.get(shiftId)) : undefined;
        const nombreDeSede = aNombrar ? nombreSede.get(aNombrar) || `Sede ${aNombrar}` : "";
        lista.push({ proyecto: String(p.name || ""), area: nombreArea.get(areaId) || "", sede: nombreDeSede, ...(sede === undefined ? { faltaSede: true } : {}), turno: turno?.nombre || "", horario: turno?.horario || "", supervisores: sups.sort((x, y) => x.localeCompare(y, "es")), coordinador });
      }
    }
    out.set(yo, lista);
  }
  for (const [id, lista] of out) out.set(id, lista.sort((a, b) => a.proyecto.localeCompare(b.proyecto, "es") || a.area.localeCompare(b.area, "es") || a.turno.localeCompare(b.turno, "es")));
  return out;
}
