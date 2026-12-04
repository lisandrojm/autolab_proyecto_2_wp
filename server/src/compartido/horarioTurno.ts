/**
 * EL HORARIO DE UN TURNO DENTRO DE UN PROYECTO (04/12/2026).
 *
 * El catálogo de turnos tiene pocos turnos genéricos (Mañana, Tarde, Noche, Trasnoche, Oficina) con un
 * horario de referencia. Cada proyecto fija a qué hora va cada turno EN CADA SEDE, en
 * `metadata.horariosPorSede` ({ sedeId, shiftId, startTime, endTime }). Es un override: si para
 * (sede, turno) no hay fila, vale el horario del catálogo.
 *
 * Antes había un turno por sede y horario («Huidobro Mañana», «Tronador Mañana»…), el catálogo crecía
 * con cada proyecto y quitarle una sede a uno rompía proyectos ajenos (pasó con La Nación).
 *
 * HORARIO POR SEDE EN EL CATÁLOGO (04/12/2026): Huidobro es la sede de más de 40 proyectos y cada uno
 * tendría que fijar Mañana 08–16 a mano. El turno del catálogo trae su horario en cada sede
 * (`Shift.horariosPorSede`), así que el orden es:
 *   1. el override del proyecto para (sede, turno)      → origen «proyecto»
 *   2. el horario del turno en esa sede (catálogo)        → origen «sede»
 *   3. el horario por defecto del turno (`startTime`)     → origen «catalogo»
 *
 * REGLA: todo lo que muestra o calcula el horario de un turno con un proyecto a mano pasa por
 * `horarioDelTurno`. Sin sede explícita, la de la fila de `areasConfig` (`sedeDeLaFila`), y sin fila,
 * la principal del proyecto. Fuera de un proyecto (el ABM) se usa el catálogo tal cual.
 *
 * Puro, sin imports de modelos: lo usan el server y el front (vía `@compartido`).
 */
import { idDe, sedeDe, sedePrincipalDe } from "./areaTurno.js";

export const HORA_HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const esHoraHHMM = (v: unknown): v is string => typeof v === "string" && HORA_HHMM.test(v);

export interface HorarioPorSede {
  sedeId: number;
  shiftId: string;
  startTime: string;
  endTime: string;
}

export type OrigenHorario = "proyecto" | "sede" | "catalogo";

/** Un horario del turno en una sede, como lo guarda el catálogo (`Shift.horariosPorSede`). */
export interface HorarioDeSede {
  sedeId: number;
  startTime: string;
  endTime: string;
}

export interface HorarioResuelto {
  startTime: string;
  endTime: string;
  origen: OrigenHorario;
}

type ProyectoConHorarios = { metadata?: { horariosPorSede?: unknown; sedeIds?: unknown; sedeId?: unknown } | null } | null | undefined;
type TurnoConHorario = { _id?: unknown; startTime?: string | null; endTime?: string | null; horariosPorSede?: unknown } | string | null | undefined;

/** Las filas válidas de `Shift.horariosPorSede` (una por sede: si se repite, vale la primera). */
export function horariosDeSedeDelTurno(shift: { horariosPorSede?: unknown } | null | undefined): HorarioDeSede[] {
  const crudas = shift?.horariosPorSede;
  if (!Array.isArray(crudas)) return [];
  const vistas = new Set<number>();
  return crudas
    .map((h: any) => ({ sedeId: sedeDe(h?.sedeId), startTime: String(h?.startTime || ""), endTime: String(h?.endTime || "") }))
    .filter((h): h is HorarioDeSede => {
      if (h.sedeId == null || !esHoraHHMM(h.startTime) || !esHoraHHMM(h.endTime) || vistas.has(h.sedeId)) return false;
      vistas.add(h.sedeId);
      return true;
    });
}

/** El horario del turno en `sedeId` SIN mirar ningún proyecto: el de esa sede en el catálogo, o el por defecto. */
export function horarioDelCatalogo(shift: TurnoConHorario, sedeId: unknown): HorarioResuelto {
  const t = shift && typeof shift === "object" ? shift : null;
  const sede = sedeDe(sedeId);
  const deLaSede = sede != null ? horariosDeSedeDelTurno(t).find((h) => h.sedeId === sede) : undefined;
  if (deLaSede) return { startTime: deLaSede.startTime, endTime: deLaSede.endTime, origen: "sede" };
  return { startTime: String(t?.startTime || ""), endTime: String(t?.endTime || ""), origen: "catalogo" };
}

/** Las filas válidas de `metadata.horariosPorSede` (las rotas se ignoran: nunca tiran abajo una pantalla). */
export function horariosPorSedeDe(project: ProyectoConHorarios): HorarioPorSede[] {
  const crudas = project?.metadata?.horariosPorSede;
  if (!Array.isArray(crudas)) return [];
  return crudas
    .map((h: any) => ({ sedeId: sedeDe(h?.sedeId), shiftId: idDe(h?.shiftId), startTime: String(h?.startTime || ""), endTime: String(h?.endTime || "") }))
    .filter((h): h is HorarioPorSede => h.sedeId != null && !!h.shiftId && esHoraHHMM(h.startTime) && esHoraHHMM(h.endTime));
}

/**
 * El horario de `shift` en `sedeId` dentro de `project`. Sin sede (null), la principal del proyecto.
 * Si el proyecto no lo fija, el del turno en esa sede (`origen: "sede"`) y si no, el por defecto
 * (`origen: "catalogo"`). Si el turno vino como id pelado y no hay override, horario vacío.
 */
export function horarioDelTurno(project: ProyectoConHorarios, sedeId: unknown, shift: TurnoConHorario): HorarioResuelto {
  const shiftId = typeof shift === "string" ? shift : idDe(shift);
  const sede = sedeDe(sedeId) ?? sedePrincipalDe(project?.metadata);
  if (shiftId && sede != null) {
    const propio = horariosPorSedeDe(project).find((h) => h.sedeId === sede && h.shiftId === shiftId);
    if (propio) return { startTime: propio.startTime, endTime: propio.endTime, origen: "proyecto" };
  }
  return horarioDelCatalogo(shift, sede);
}

/** El turno con su horario resuelto en lugar del de catálogo (y `horarioOrigen`), para pasarlo a quien ya dibuja `startTime`/`endTime`. */
export function conHorarioDelProyecto<T extends { _id?: unknown; startTime?: string | null; endTime?: string | null }>(
  shift: T,
  project: ProyectoConHorarios,
  sedeId: unknown,
): T & { startTime: string; endTime: string; horarioOrigen: OrigenHorario } {
  const h = horarioDelTurno(project, sedeId, shift);
  return { ...shift, startTime: h.startTime, endTime: h.endTime, horarioOrigen: h.origen };
}

/** «08:00–16:00», con « · de este proyecto» o « · de la sede» según de dónde sale. Vacío si no hay horario. */
export function textoHorarioTurno(h: { startTime?: string | null; endTime?: string | null; origen?: OrigenHorario; horarioOrigen?: OrigenHorario } | null | undefined, separador = "–"): string {
  if (!h?.startTime || !h?.endTime) return "";
  const base = `${h.startTime}${separador}${h.endTime}`;
  const origen = h.origen ?? h.horarioOrigen;
  return origen === "proyecto" ? `${base} · de este proyecto` : origen === "sede" ? `${base} · de la sede` : base;
}

const aMinutos = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Minutos que dura (cruza medianoche si fin ≤ inicio; inicio = fin son 24 h). */
export function duracionMinutos(startTime: string, endTime: string): number {
  if (!esHoraHHMM(startTime) || !esHoraHHMM(endTime)) return 0;
  const d = aMinutos(endTime) - aMinutos(startTime);
  return d > 0 ? d : d + 1440;
}

/** «8 h», «7 h 30 min». */
export function textoDuracion(startTime: string, endTime: string): string {
  const min = duracionMinutos(startTime, endTime);
  if (!min) return "";
  const h = Math.floor(min / 60), m = min % 60;
  return m ? (h ? `${h} h ${m} min` : `${m} min`) : `${h} h`;
}

/**
 * Escribe (o borra, con `horario` null) el override de (sede, turno). Devuelve una lista nueva.
 * Un override igual al catálogo SE GUARDA igual: quien lo escribió fijó ese horario para el proyecto, y
 * si mañana alguien cambia el turno en el ABM, este proyecto no se tiene que mover. Para volver a seguir
 * al catálogo está «volver al horario del catálogo» (`horario` null).
 */
export function fijarHorarioEnSede(
  lista: unknown,
  sedeId: number,
  shiftId: string,
  horario: { startTime: string; endTime: string } | null,
): HorarioPorSede[] {
  const resto = horariosPorSedeDe({ metadata: { horariosPorSede: lista } }).filter((h) => !(h.sedeId === sedeId && h.shiftId === shiftId));
  if (!horario || !esHoraHHMM(horario.startTime) || !esHoraHHMM(horario.endTime)) return resto;
  return [...resto, { sedeId, shiftId, startTime: horario.startTime, endTime: horario.endTime }];
}

export interface UsoDelTurno {
  projectId: string;
  nombre: string;
  /** Las sedes de ese proyecto donde el cambio lo alcanza (null = fila de un proyecto sin sedes). */
  sedes: (number | null)[];
}

/**
 * ¿QUÉ PROYECTOS TOCA UN CAMBIO EN EL ABM DE TURNOS? (04/12/2026) Para avisar antes de guardar, sin frenar.
 *
 * - `motivo: "horario"`: cambiar el horario por defecto mueve sólo a quien lo sigue. Cuenta las filas de
 *   `areasConfig` con el turno en una sede donde ni el proyecto ni el horario por sede del catálogo lo fijan.
 * - `motivo: "horarioSede"`: cambiar (o poner, o quitar) el horario de `sedes` en el catálogo. Cuenta las
 *   filas con el turno en esas sedes donde el proyecto NO fija su propio horario.
 * - `motivo: "sedes"`: quitarle sedes. `quitadas` son las sedes que deja de cubrir; `quedan` es la lista nueva
 *   (vacía = todas, no toca a nadie). Cuenta las filas con el turno en una sede que ya no queda.
 *
 * La sede de cada fila es la de `sedeDeLaFila`: sin sede, la principal. Puro: el server le pasa los proyectos.
 */
export function proyectosQueUsanElTurno(
  proyectos: { _id: unknown; name?: string; areasConfig?: { shiftIds?: unknown[]; sedeId?: unknown }[]; metadata?: any }[],
  turno: string | { _id: unknown; horariosPorSede?: unknown },
  cambio: { motivo: "horario" } | { motivo: "horarioSede"; sedes: number[] } | { motivo: "sedes"; quedan: number[] },
): UsoDelTurno[] {
  const shiftId = typeof turno === "string" ? turno : idDe(turno._id);
  const out: UsoDelTurno[] = [];
  for (const p of proyectos) {
    const principal = sedePrincipalDe(p.metadata);
    const sedes = new Set<number | null>();
    for (const fila of p.areasConfig || []) {
      if (!(fila?.shiftIds || []).some((s) => idDe(s) === shiftId)) continue;
      const sede = sedeDe(fila?.sedeId) ?? sedeDe(principal);
      if (cambio.motivo === "horario") {
        // El horario por defecto mueve a quien no tiene override del proyecto NI horario de su sede en el catálogo.
        if (horarioDelTurno(p, sede, typeof turno === "string" ? shiftId : turno).origen === "catalogo") sedes.add(sede);
      } else if (cambio.motivo === "horarioSede") {
        // El horario de una sede del catálogo mueve a quien usa el turno ahí sin override del proyecto.
        if (sede != null && cambio.sedes.includes(sede) && horarioDelTurno(p, sede, shiftId).origen !== "proyecto") sedes.add(sede);
      } else if (cambio.quedan.length > 0 && sede != null && !cambio.quedan.includes(sede)) {
        sedes.add(sede);
      }
    }
    if (sedes.size) out.push({ projectId: String(idDe(p._id)), nombre: String(p.name || ""), sedes: [...sedes] });
  }
  return out.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}
