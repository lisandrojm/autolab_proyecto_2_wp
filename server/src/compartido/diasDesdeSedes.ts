/**
 * LOS DÍAS DE UN TURNO SALEN DE SUS SEDES (04/12/2026, pedido del usuario).
 *
 * Antes los días vivían en tres lugares: la sede (`data.dias`, los días en que abre), el turno
 * (`Shift.days`, «Días Laborales») y cada fila del horario por sede del catálogo
 * (`Shift.horariosPorSede[].dias`). Si la sede ya dice qué días abre, eso solo tiene que limitar
 * los turnos: no tiene sentido cargarlos dos veces y que se contradigan.
 *
 * Desde ahora la ÚNICA fuente son los días de la sede. `Shift.days` y los `dias` de las filas por sede
 * siguen existiendo en el modelo porque los leen unos veinte lugares (cumplimiento, superposición,
 * reemplazos, mobile…) que no hace falta tocar, pero ya NO son un dato que se carga: se derivan acá y
 * el server los escribe al guardar el turno y cada vez que cambia una sede (`services/diasDeTurnos.ts`).
 *
 *   - `Shift.days`   = la unión de los días de las sedes donde vale el turno (`sedeIds`; vacío = todas).
 *                      Una sede sin días cargados abre todos los días. Sin sedes con días → todos.
 *   - cada fila de `horariosPorSede` lleva los días de SU sede (o ninguno si la sede no tiene días),
 *                      así «Mañana en Tronador» vale sólo Lu–Vi aunque Huidobro abra Lu–Sá.
 *
 * Los días por proyecto (el divisor de turnos: «lun–vie 3 turnos, sáb 1») no se tocan: viven en
 * `Project.metadata.horariosPorSede[].dias` y el divisor ya los limita a los días de la sede.
 *
 * Puro, sin imports de modelos: lo usan el server, el script de backfill y el front (vía `@compartido`).
 */
import { normalizarDias } from "./sedeDatos.js";
import { sedeDe } from "./areaTurno.js";

export const TODOS_LOS_DIAS = [0, 1, 2, 3, 4, 5, 6];

/** Lo que hace falta de una sede del catálogo (Info «sede»): su `data.id` y sus `data.dias`. */
export interface SedeConDias {
  id: number;
  /** Días en que abre (0 = domingo … 6). `null` = sin días cargados = abre todos los días. */
  dias: number[] | null;
}

/** El catálogo de sedes como lo devuelve `/info?type=sede`, reducido a id y días. Las rotas se ignoran. */
export function sedesConDias(infos: unknown): SedeConDias[] {
  if (!Array.isArray(infos)) return [];
  return infos
    .map((x: any) => ({ id: sedeDe(x?.data?.id), dias: normalizarDias(x?.data?.dias) }))
    .filter((s): s is SedeConDias => s.id != null);
}

/** Los días en que abre `sedeId`; `null` si no tiene días cargados (= todos) o si la sede no está en el catálogo. */
export function diasDeLaSede(sedeId: unknown, catalogo: SedeConDias[]): number[] | null {
  const id = sedeDe(sedeId);
  return (id != null && catalogo.find((s) => s.id === id)?.dias) || null;
}

/**
 * Los días del turno según sus sedes: la unión de los días de cada sede donde vale (`sedeIds`; vacío = todas
 * las del catálogo). Una sede sin días cuenta como todos los días. Siempre devuelve al menos un día: con un
 * catálogo vacío, o sin ninguna sede con días, son todos.
 */
export function diasDelTurnoSegunSedes(sedeIds: unknown, catalogo: SedeConDias[]): number[] {
  const ids = Array.isArray(sedeIds) ? sedeIds.map(sedeDe).filter((n): n is number => n != null) : [];
  const sedes = ids.length ? catalogo.filter((s) => ids.includes(s.id)) : catalogo;
  // Una sede que figura en `sedeIds` pero no está en el catálogo no dice nada: no restringe.
  if (ids.length && sedes.length < ids.length) return [...TODOS_LOS_DIAS];
  if (!sedes.length) return [...TODOS_LOS_DIAS];
  const union = new Set<number>();
  for (const s of sedes) for (const d of s.dias ?? TODOS_LOS_DIAS) union.add(d);
  return [...union].sort((a, b) => a - b);
}

/**
 * Las filas del horario por sede con los días de su sede (y sin `dias` si la sede no tiene). Si una sede
 * tenía varias filas (de cuando los días se cargaban a mano), queda la primera: con los días en la sede ya
 * no hay por qué separar una sede en varias filas.
 */
export function filasConDiasDeSede<T extends { sedeId: unknown; startTime: string; endTime: string; dias?: unknown }>(filas: T[], catalogo: SedeConDias[]): (Omit<T, "dias"> & { sedeId: number; dias?: number[] })[] {
  const vistas = new Set<number>();
  const out: (Omit<T, "dias"> & { sedeId: number; dias?: number[] })[] = [];
  for (const f of filas) {
    const sedeId = sedeDe(f.sedeId);
    if (sedeId == null || vistas.has(sedeId)) continue;
    vistas.add(sedeId);
    const { dias: _ignorados, ...resto } = f as any;
    const dias = diasDeLaSede(sedeId, catalogo);
    out.push({ ...resto, sedeId, ...(dias ? { dias } : {}) });
  }
  return out;
}

/** ¿Dos listas de días son la misma? (orden y repetidos aparte) */
export const mismosDias = (a: unknown, b: unknown): boolean => {
  const na = normalizarDias(a) ?? [];
  const nb = normalizarDias(b) ?? [];
  return na.length === nb.length && na.every((d, i) => d === nb[i]);
};

/**
 * Lo que habría que escribir en un turno para que sus días sigan a sus sedes, o `null` si ya está así.
 * `days` y `horariosPorSede` son los que tiene hoy; se devuelven los nuevos.
 */
export function cambiosDeDias(
  turno: { sedeIds?: unknown; days?: unknown; horariosPorSede?: { sedeId: unknown; startTime: string; endTime: string; dias?: unknown }[] | null },
  catalogo: SedeConDias[],
): { days: number[]; horariosPorSede: { sedeId: number; startTime: string; endTime: string; dias?: number[] }[] } | null {
  const days = diasDelTurnoSegunSedes(turno.sedeIds, catalogo);
  const actuales = Array.isArray(turno.horariosPorSede) ? turno.horariosPorSede : [];
  const horariosPorSede = filasConDiasDeSede(actuales, catalogo).map((h) => ({ sedeId: h.sedeId, startTime: h.startTime, endTime: h.endTime, ...(h.dias ? { dias: h.dias } : {}) }));
  const mismasFilas =
    actuales.length === horariosPorSede.length &&
    actuales.every((a, i) => sedeDe(a.sedeId) === horariosPorSede[i].sedeId && a.startTime === horariosPorSede[i].startTime && a.endTime === horariosPorSede[i].endTime && mismosDias(a.dias, horariosPorSede[i].dias));
  if (mismosDias(turno.days, days) && mismasFilas) return null;
  return { days, horariosPorSede };
}
