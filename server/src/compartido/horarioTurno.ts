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
 * DÍAS POR SEDE Y PROYECTO (04/12/2026, divisor de turnos): una fila puede llevar `dias` (0 = domingo … 6),
 * y para un mismo (sede, turno) puede haber varias filas con días distintos: Lu–Vi 08:00–12:40 y
 * Sá 09:00–15:00. Si un nivel (proyecto, o sede del catálogo) tiene alguna fila para (sede, turno), ESE
 * nivel define la semana entera del turno ahí:
 *   - un día que figura en los `dias` de una fila → ese horario (si dos filas lo nombran, la primera);
 *   - un día sin fila que lo nombre → la fila sin `dias`, si hay y si es un día del turno (`Shift.days`);
 *   - si no, ese día el turno no se trabaja en esa sede.
 * Así un proyecto puede decir «Tarde en Huidobro sólo Lu–Vi» aunque el turno genérico sea de todos los días.
 * `horarioDelTurno` devuelve los días que resultan (`dias`) y los grupos de días con el mismo horario
 * (`grupos`); `startTime`/`endTime` son los del día pedido, o los del grupo con más días.
 *
 * LOS DÍAS LOS DICTA LA SEDE (04/12/2026, pedido del usuario): un turno es sólo horario. `Shift.days` y los `dias`
 * de las filas del catálogo los deriva el server de las sedes (`diasDesdeSedes.ts`), pero un turno sin fila para
 * una sede trae la UNIÓN de los días de todas sus sedes. Por eso `horarioDelCatalogo`, `horarioDelTurno` y
 * `conHorarioDelProyecto` aceptan `diasSede` (los días en que abre la sede en cuestión): si viene, la semana
 * resuelta se recorta a esos días, venga de donde venga el horario. Quien tiene el catálogo de sedes a mano lo
 * pasa; quien no, obtiene lo de siempre.
 *
 * Puro, sin imports de modelos: lo usan el server y el front (vía `@compartido`).
 */
import { idDe, sedeDe, sedePrincipalDe } from "./areaTurno.js";
import { textoDeDiasCortos } from "./coberturaTurnos.js";

export const HORA_HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const esHoraHHMM = (v: unknown): v is string => typeof v === "string" && HORA_HHMM.test(v);

export interface HorarioPorSede {
  sedeId: number;
  shiftId: string;
  startTime: string;
  endTime: string;
  /** Días en que vale esta fila (0 = domingo … 6). Ausente = los días del turno que ninguna otra fila nombra. */
  dias?: number[];
}

export type OrigenHorario = "proyecto" | "sede" | "catalogo";

/** Un horario del turno en una sede, como lo guarda el catálogo (`Shift.horariosPorSede`). */
export interface HorarioDeSede {
  sedeId: number;
  startTime: string;
  endTime: string;
  dias?: number[];
}

/** Días con el mismo horario. */
export interface GrupoHorario {
  dias: number[];
  startTime: string;
  endTime: string;
}

export interface HorarioResuelto {
  startTime: string;
  endTime: string;
  origen: OrigenHorario;
  /** Los días (0–6, ordenados) en que el turno se trabaja en esa sede. */
  dias: number[];
  /** Los días agrupados por horario, de lunes a domingo. Uno solo si todos los días tienen el mismo. */
  grupos: GrupoHorario[];
}

type ProyectoConHorarios = { metadata?: { horariosPorSede?: unknown; sedeIds?: unknown; sedeId?: unknown } | null } | null | undefined;
type TurnoConHorario = { _id?: unknown; startTime?: string | null; endTime?: string | null; days?: unknown; horariosPorSede?: unknown } | string | null | undefined;

const TODOS = [0, 1, 2, 3, 4, 5, 6];
/** Lunes primero, domingo al final (orden de lectura de los grupos). */
const ORDEN_LECTURA = [1, 2, 3, 4, 5, 6, 0];

/** Días válidos (0–6), sin repetir y ordenados. `undefined` si no hay ninguno (= «sin restricción»). */
export function diasDeFila(v: unknown): number[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const d = [...new Set(v.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort((a, b) => a - b);
  return d.length ? d : undefined;
}

/** Los días del turno en el catálogo (`Shift.days`); sin días cargados = todos. */
const diasDelTurno = (shift: TurnoConHorario): number[] => (shift && typeof shift === "object" ? diasDeFila(shift.days) : undefined) ?? TODOS;

/** Las filas válidas de `Shift.horariosPorSede` (las rotas se ignoran). */
export function horariosDeSedeDelTurno(shift: { horariosPorSede?: unknown } | null | undefined): HorarioDeSede[] {
  const crudas = shift?.horariosPorSede;
  if (!Array.isArray(crudas)) return [];
  return crudas
    .map((h: any) => {
      const dias = diasDeFila(h?.dias);
      return { sedeId: sedeDe(h?.sedeId), startTime: String(h?.startTime || ""), endTime: String(h?.endTime || ""), ...(dias ? { dias } : {}) };
    })
    .filter((h): h is HorarioDeSede => h.sedeId != null && esHoraHHMM(h.startTime) && esHoraHHMM(h.endTime));
}

/** Las filas válidas de `metadata.horariosPorSede` (las rotas se ignoran: nunca tiran abajo una pantalla). */
export function horariosPorSedeDe(project: ProyectoConHorarios): HorarioPorSede[] {
  const crudas = project?.metadata?.horariosPorSede;
  if (!Array.isArray(crudas)) return [];
  return crudas
    .map((h: any) => {
      const dias = diasDeFila(h?.dias);
      return { sedeId: sedeDe(h?.sedeId), shiftId: idDe(h?.shiftId), startTime: String(h?.startTime || ""), endTime: String(h?.endTime || ""), ...(dias ? { dias } : {}) };
    })
    .filter((h): h is HorarioPorSede => h.sedeId != null && !!h.shiftId && esHoraHHMM(h.startTime) && esHoraHHMM(h.endTime));
}

type Horario = { startTime: string; endTime: string } | null;

/** La semana (índice = día 0–6) que definen las filas de UN nivel para (sede, turno). */
function semanaDeFilas(filas: { startTime: string; endTime: string; dias?: number[] }[], diasTurno: number[]): Horario[] {
  const sinDias = filas.find((f) => !f.dias);
  return TODOS.map((d) => {
    const f = filas.find((x) => x.dias?.includes(d)) ?? (diasTurno.includes(d) ? sinDias : undefined);
    return f ? { startTime: f.startTime, endTime: f.endTime } : null;
  });
}

/** La semana recortada a los días en que abre la sede (`diasSede`); sin `diasSede` válido, la misma semana. */
function recortarASede(semana: Horario[], diasSede?: number[] | null): Horario[] {
  const abre = diasDeFila(diasSede);
  return abre ? semana.map((h, d) => (abre.includes(d) ? h : null)) : semana;
}

/** El resultado a partir de la semana: días, grupos y el horario del día pedido (o el del grupo más grande). */
function resolverSemana(semana: Horario[], origen: OrigenHorario, dia?: number | null): HorarioResuelto {
  const grupos: GrupoHorario[] = [];
  for (const d of ORDEN_LECTURA) {
    const h = semana[d];
    if (!h) continue;
    const g = grupos.find((x) => x.startTime === h.startTime && x.endTime === h.endTime);
    if (g) g.dias.push(d);
    else grupos.push({ dias: [d], startTime: h.startTime, endTime: h.endTime });
  }
  grupos.forEach((g) => g.dias.sort((a, b) => a - b));
  const dias = TODOS.filter((d) => semana[d]);
  const delDia = dia != null && Number.isInteger(dia) ? semana[((dia % 7) + 7) % 7] : null;
  const principal = grupos.reduce<GrupoHorario | null>((m, g) => (!m || g.dias.length > m.dias.length ? g : m), null);
  const h = delDia ?? principal;
  return { startTime: h?.startTime || "", endTime: h?.endTime || "", origen, dias, grupos };
}

/**
 * El horario del turno en `sedeId` SIN mirar ningún proyecto: el de esa sede en el catálogo, o el por defecto.
 * `diasSede`: los días en que abre esa sede; si viene, la semana se recorta a ellos.
 */
export function horarioDelCatalogo(shift: TurnoConHorario, sedeId: unknown, dia?: number | null, diasSede?: number[] | null): HorarioResuelto {
  const t = shift && typeof shift === "object" ? shift : null;
  const sede = sedeDe(sedeId);
  const diasTurno = diasDelTurno(shift);
  const deLaSede = sede != null ? horariosDeSedeDelTurno(t).filter((h) => h.sedeId === sede) : [];
  if (deLaSede.length) return resolverSemana(recortarASede(semanaDeFilas(deLaSede, diasTurno), diasSede), "sede", dia);
  const start = String(t?.startTime || ""), end = String(t?.endTime || "");
  if (!esHoraHHMM(start) || !esHoraHHMM(end)) return { startTime: start, endTime: end, origen: "catalogo", dias: [], grupos: [] };
  return resolverSemana(recortarASede(semanaDeFilas([{ startTime: start, endTime: end }], diasTurno), diasSede), "catalogo", dia);
}

/**
 * El horario de `shift` en `sedeId` dentro de `project`. Sin sede (null), la principal del proyecto.
 * Si el proyecto no lo fija, el del turno en esa sede (`origen: "sede"`) y si no, el por defecto
 * (`origen: "catalogo"`). Si el turno vino como id pelado y no hay override, horario vacío.
 * `dia` (0–6): el horario de ese día de la semana, si ese día se trabaja; si no, el del grupo más grande.
 * `diasSede`: los días en que abre la sede; si viene, la semana se recorta a ellos (también la del proyecto).
 */
export function horarioDelTurno(project: ProyectoConHorarios, sedeId: unknown, shift: TurnoConHorario, dia?: number | null, diasSede?: number[] | null): HorarioResuelto {
  const shiftId = typeof shift === "string" ? shift : idDe(shift);
  const sede = sedeDe(sedeId) ?? sedePrincipalDe(project?.metadata);
  if (shiftId && sede != null) {
    const propias = horariosPorSedeDe(project).filter((h) => h.sedeId === sede && h.shiftId === shiftId);
    if (propias.length) return resolverSemana(recortarASede(semanaDeFilas(propias, diasDelTurno(shift)), diasSede), "proyecto", dia);
  }
  return horarioDelCatalogo(shift, sede, dia, diasSede);
}

/** Día de la semana (0 = domingo) de una fecha «AAAA-MM-DD» o Date, en UTC; null si no se entiende. */
export function diaDeLaSemana(fecha: unknown): number | null {
  const s = fecha instanceof Date ? fecha.toISOString().slice(0, 10) : String(fecha || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T12:00:00Z`).getUTCDay();
  return Number.isInteger(d) ? d : null;
}

/**
 * El turno con su horario resuelto en lugar del de catálogo (y `horarioOrigen`, `horarioGrupos`), para pasarlo a
 * quien ya dibuja `startTime`/`endTime`. `days` pasa a ser los días en que se trabaja en esa sede.
 */
export function conHorarioDelProyecto<T extends { _id?: unknown; startTime?: string | null; endTime?: string | null }>(
  shift: T,
  project: ProyectoConHorarios,
  sedeId: unknown,
  dia?: number | null,
  diasSede?: number[] | null,
): T & { startTime: string; endTime: string; horarioOrigen: OrigenHorario; horarioGrupos: GrupoHorario[]; days: number[] } {
  const h = horarioDelTurno(project, sedeId, shift, dia, diasSede);
  // Con los días de la sede a mano, los días son los que resultan; si no, los del catálogo salvo que el proyecto los fije.
  const days = h.grupos.length && (diasDeFila(diasSede) || h.origen !== "catalogo") ? h.dias : (shift as any).days;
  return { ...shift, startTime: h.startTime, endTime: h.endTime, horarioOrigen: h.origen, horarioGrupos: h.grupos, days };
}

/**
 * «08:00–16:00», con « · de este proyecto» o « · de la sede» según de dónde sale. Con horarios distintos según
 * el día: «lun–vie 08:00–12:40 · sáb 09:00–15:00 · de este proyecto». Vacío si no hay horario.
 */
export function textoHorarioTurno(
  h: { startTime?: string | null; endTime?: string | null; origen?: OrigenHorario; horarioOrigen?: OrigenHorario; grupos?: GrupoHorario[]; horarioGrupos?: GrupoHorario[] } | null | undefined,
  separador = "–",
): string {
  if (!h?.startTime || !h?.endTime) return "";
  const grupos = h.grupos ?? h.horarioGrupos;
  const base =
    grupos && grupos.length > 1
      ? grupos.map((g) => `${textoDeDiasCortos(g.dias)} ${g.startTime}${separador}${g.endTime}`).join(" · ")
      : `${h.startTime}${separador}${h.endTime}`;
  const origen = h.origen ?? h.horarioOrigen;
  return origen === "proyecto" ? `${base} · de este proyecto` : origen === "sede" ? `${base} · de la sede` : base;
}

/** ¿Dos semanas resueltas son iguales día por día? */
export function mismaSemana(a: Pick<HorarioResuelto, "grupos">, b: Pick<HorarioResuelto, "grupos">): boolean {
  const firma = (h: Pick<HorarioResuelto, "grupos">) =>
    TODOS.map((d) => {
      const g = h.grupos.find((x) => x.dias.includes(d));
      return g ? `${g.startTime}-${g.endTime}` : "";
    }).join("|");
  return firma(a) === firma(b);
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
 * Si (sede, turno) tenía UNA sola fila con días, se le cambia la hora y se le dejan los días.
 */
export function fijarHorarioEnSede(
  lista: unknown,
  sedeId: number,
  shiftId: string,
  horario: { startTime: string; endTime: string } | null,
): HorarioPorSede[] {
  const todas = horariosPorSedeDe({ metadata: { horariosPorSede: lista } });
  const propias = todas.filter((h) => h.sedeId === sedeId && h.shiftId === shiftId);
  const dias = propias.length === 1 ? propias[0].dias : undefined;
  return fijarGruposEnSede(todas, sedeId, shiftId, horario ? [{ ...horario, ...(dias ? { dias } : {}) }] : null);
}

/**
 * Reemplaza TODAS las filas de (sede, turno) por `grupos` (cada uno con sus días; sin días = los del turno),
 * o las borra con `null` (vuelve a seguir al catálogo). Devuelve una lista nueva.
 */
export function fijarGruposEnSede(
  lista: unknown,
  sedeId: number,
  shiftId: string,
  grupos: { startTime: string; endTime: string; dias?: number[] }[] | null,
): HorarioPorSede[] {
  const resto = horariosPorSedeDe({ metadata: { horariosPorSede: lista } }).filter((h) => !(h.sedeId === sedeId && h.shiftId === shiftId));
  const nuevas = (grupos || [])
    .filter((g) => esHoraHHMM(g.startTime) && esHoraHHMM(g.endTime))
    .map((g) => {
      const dias = diasDeFila(g.dias);
      return { sedeId, shiftId, startTime: g.startTime, endTime: g.endTime, ...(dias ? { dias } : {}) };
    });
  return [...resto, ...nuevas];
}

/**
 * ¿Las filas de un mismo (sede, turno) se pisan? Dos filas que nombran el mismo día, o dos filas sin días.
 * Devuelve el texto del error para un 400, o null.
 */
export function errorDeFilasSuperpuestas(filas: { clave: string; dias?: number[] }[]): string | null {
  const porClave = new Map<string, { dias?: number[] }[]>();
  for (const f of filas) porClave.set(f.clave, [...(porClave.get(f.clave) || []), f]);
  for (const grupo of porClave.values()) {
    if (grupo.filter((f) => !diasDeFila(f.dias)).length > 1) return "Hay dos horarios para el mismo turno y sede sin días que los separen.";
    const vistos = new Set<number>();
    for (const f of grupo) for (const d of diasDeFila(f.dias) || []) {
      if (vistos.has(d)) return "Hay dos horarios para el mismo turno y sede en el mismo día.";
      vistos.add(d);
    }
  }
  return null;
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
