/**
 * ÁREA × TURNO × SEDE, en un solo lugar (pedido del 18/10/2026).
 *
 * Un proyecto puede tener la misma área en más de una sede, con un supervisor por sede:
 *
 *     Edición | Huidobro   | Mañana → Supervisor A
 *     Edición | Libertador | Mañana → Supervisor B
 *
 * Cada fila de `areasConfig` (y cada `coordinatorAssignments`, cada asignación de un miembro) puede
 * llevar un `sedeId` OPCIONAL: el `data.id` numérico de la sede, el mismo que usan
 * `Project.metadata.sedeIds`, `contracts[].sede_id` y la solicitud (`metadata.sedeId`). Sin `sedeId`
 * la fila vale para todas las sedes, que es exactamente lo que había antes.
 *
 * La CLAVE de una combinación era "areaId::shiftId", escrita a mano en muchos lados. Sigue siendo esa
 * cuando no hay sede (no cambia nada de lo existente) y suma "::s<sedeId>" cuando la hay; la «s» la
 * distingue del rol que el plan de vacaciones agrega como tercera parte.
 *
 * Puro, sin imports: lo usan el server y el front (vía `@compartido`).
 */

export type IdLike = string | number | { _id?: unknown; toString(): string } | null | undefined;

/** El id como texto, venga poblado (`{_id}`), como ObjectId o como string. */
export const idDe = (x: unknown): string => {
  if (x == null) return "";
  if (typeof x === "object" && (x as any)._id != null) return String((x as any)._id);
  return String(x);
};

/** El `sedeId` como número positivo, o null («todas las sedes»). */
export const sedeDe = (x: unknown): number | null => {
  const n = Number(x);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** "areaId::shiftId" sin sede (idéntico a lo de siempre), "areaId::shiftId::s12" con sede. */
export function claveAreaTurno(c: { areaId: unknown; shiftId: unknown; sedeId?: unknown }): string {
  const base = `${idDe(c.areaId)}::${idDe(c.shiftId)}`;
  const sede = sedeDe(c.sedeId);
  return sede ? `${base}::s${sede}` : base;
}

/** Separa una clave de `claveAreaTurno`. Tolera claves viejas de dos partes. */
export function partirClaveAreaTurno(clave: string): { areaId: string; shiftId: string; sedeId: number | null } {
  const [areaId = "", shiftId = "", sede = ""] = String(clave || "").split("::");
  return { areaId, shiftId, sedeId: sede.startsWith("s") ? sedeDe(sede.slice(1)) : null };
}

/** La clave de una FILA de área (área + sede, sin turno): para agrupar, dar `key` en React o indexar. */
export const claveFilaArea = (c: { areaId: unknown; sedeId?: unknown }): string => {
  const sede = sedeDe(c.sedeId);
  return sede ? `${idDe(c.areaId)}::s${sede}` : idDe(c.areaId);
};

/** Separa una clave de `claveFilaArea`: "areaId" → sin sede (null), "areaId::s12" → sede 12. */
export function partirClaveFilaArea(clave: string): { areaId: string; sedeId: number | null } {
  const [areaId = "", sede = ""] = String(clave || "").split("::");
  return { areaId, sedeId: sede.startsWith("s") ? sedeDe(sede.slice(1)) : null };
}

export interface FilaAreaConfig {
  areaId: unknown;
  shiftIds?: unknown[];
  sedeId?: unknown;
}

/**
 * EN QUÉ FILA (SEDE) DE ESTA ÁREA ESTÁ UNA PERSONA. Explícito, sin adivinar (pedido del 18/10/2026):
 * antes se deducía de la sede del contrato, y la gente terminaba en la principal sin que nadie lo
 * decidiera. Devuelve:
 *   · número  → la fila con esa sede;
 *   · null    → la fila sin sede (la de la sede principal, la de siempre);
 *   · undefined → NO ESTÁ EN NINGUNA: el área tiene varias sedes y la persona no tiene una que exista
 *                 ahí. Se muestra como «falta elegir sede» para ubicarla a mano.
 *
 *   1. El área no está en `areasConfig`: la sede de la asignación, o sin sede (como siempre).
 *   2. El área tiene UNA sola fila: esa, tenga o no sede la asignación. Un proyecto que no usa sedes
 *      por área no cambia nada.
 *   3. Varias filas: la de la sede de la asignación; la sede principal cae en la fila sin sede; sin
 *      sede, o con una sede que el área no tiene → undefined.
 */
export function sedeEnArea(areasConfig: FilaAreaConfig[] | undefined, areaId: unknown, sedeAsignada: unknown, sedePrincipal?: unknown): number | null | undefined {
  const propia = sedeDe(sedeAsignada);
  const filas = (areasConfig || []).filter((f) => idDe(f.areaId) === idDe(areaId));
  if (filas.length === 0) return propia;
  if (filas.length === 1) return sedeDe(filas[0].sedeId);
  if (propia && filas.some((f) => sedeDe(f.sedeId) === propia)) return propia;
  if (propia && propia === sedeDe(sedePrincipal) && filas.some((f) => !sedeDe(f.sedeId))) return null;
  return undefined;
}

export interface ContextoDeSede {
  areasConfig?: FilaAreaConfig[];
  /** La sede principal del proyecto (`metadata.sedeIds[0]` o `metadata.sedeId`): la de la fila sin sede. */
  sedePrincipal?: unknown;
}

/**
 * Las claves de un miembro (una por combinación, sin repetir). Con `ctx` cada combinación lleva la
 * fila donde está (`sedeEnArea`); las que no están en ninguna (falta elegir sede) no dan clave: ver
 * `pendientesDeSede`. Sin `ctx`, la sede de la asignación tal cual.
 */
export function clavesDelMiembro(assignments: any[] | undefined, ctx?: ContextoDeSede): Set<string> {
  const keys = new Set<string>();
  for (const asa of assignments || []) {
    const areaId = idDe(asa?.areaId);
    if (!areaId) continue;
    const sede = ctx ? sedeEnArea(ctx.areasConfig, areaId, asa?.sedeId, ctx.sedePrincipal) : sedeDe(asa?.sedeId);
    if (sede === undefined) continue;
    for (const sid of asa?.shiftIds || []) {
      const shiftId = idDe(sid);
      if (shiftId) keys.add(claveAreaTurno({ areaId, shiftId, sedeId: sede }));
    }
  }
  return keys;
}

/** Las áreas (ids) donde el miembro tiene asignación pero FALTA ELEGIR SEDE (el área tiene varias y no está en ninguna). */
export function pendientesDeSede(assignments: any[] | undefined, ctx: ContextoDeSede): string[] {
  const res = new Set<string>();
  for (const asa of assignments || []) {
    const areaId = idDe(asa?.areaId);
    if (areaId && (asa?.shiftIds || []).length > 0 && sedeEnArea(ctx.areasConfig, areaId, asa?.sedeId, ctx.sedePrincipal) === undefined) res.add(areaId);
  }
  return [...res];
}

/** La sede principal de un proyecto a partir de su `metadata` (la primera de `sedeIds`, o la única `sedeId`). */
export function sedePrincipalDe(metadata: any): number | null {
  const varias = Array.isArray(metadata?.sedeIds) ? metadata.sedeIds.map(sedeDe).filter((x: number | null): x is number => x != null) : [];
  return varias[0] ?? sedeDe(metadata?.sedeId);
}

/**
 * Las filas de un área: cuántas sedes tiene en el proyecto. Con más de una, quien elige la fila sin
 * sede tiene que guardar la principal explícita (si no, quedaría «falta elegir sede»).
 */
export const filasDelArea = (areasConfig: FilaAreaConfig[] | undefined, areaId: unknown): number => (areasConfig || []).filter((f) => idDe(f.areaId) === idDe(areaId)).length;

/**
 * La `sedeId` que hay que GUARDAR en una asignación a la fila `sedeFila` de un área: la de la fila;
 * para la fila sin sede de un área con varias sedes, la principal; si el área tiene una sola fila, nada.
 */
export function sedeParaGuardar(areasConfig: FilaAreaConfig[] | undefined, areaId: unknown, sedeFila: unknown, sedePrincipal: unknown): number | undefined {
  const sede = sedeDe(sedeFila);
  if (sede) return sede;
  if (filasDelArea(areasConfig, areaId) > 1) return sedeDe(sedePrincipal) ?? undefined;
  return undefined;
}

/*
  TURNOS POR SEDE (03/12/2026, pedido del usuario). Un turno del catálogo puede valer sólo en algunas
  sedes (`Shift.sedeIds`); vacío = en TODAS, que es lo que eran todos los turnos hasta hoy, así que
  ninguno cambió de comportamiento y no hizo falta migrar. Esta es LA regla: la usan Configuración por
  Área (qué turnos ofrece cada etiqueta de sede), el equipo (qué turnos ofrece una fila), la app y el
  pedido de cambio de turno. Un turno que ya estaba elegido y dejó de valer NO se borra ni se esconde en
  silencio: se muestra marcado para que alguien lo saque. El ABM de turnos nunca rompe proyectos solo.
*/

/** El turno vale en esa sede: no tiene sedes (vale en todas) o la incluye. Sin sede (null) → vale siempre. */
export function turnoValeEnSede(shift: { sedeIds?: unknown[] | null } | null | undefined, sedeId: unknown): boolean {
  const sede = sedeDe(sedeId);
  if (sede == null) return true;
  const propias = (Array.isArray(shift?.sedeIds) ? shift!.sedeIds : []).map(sedeDe).filter((x): x is number => x != null);
  return propias.length === 0 || propias.includes(sede);
}

/**
 * La sede de una FILA de `areasConfig`: la suya, o la principal del proyecto si es la fila sin sede.
 * null = el proyecto no tiene sedes (entonces no se filtra ningún turno).
 */
export const sedeDeLaFila = (fila: { sedeId?: unknown } | null | undefined, sedePrincipal: unknown): number | null => sedeDe(fila?.sedeId) ?? sedeDe(sedePrincipal);

/** «Edición · Libertador» (o sólo «Edición» sin sede). */
export const etiquetaArea = (areaNombre: string, sedeNombre?: string | null): string => (sedeNombre ? `${areaNombre} · ${sedeNombre}` : areaNombre);

export interface CambioDeTurno {
  areaId: unknown;
  /** La fila (sede) del área en la que está la persona: null = la fila sin sede. */
  sedeId: number | null;
  deShiftId: unknown;
  aShiftId: unknown;
}

/**
 * MOVER A UNA PERSONA DE UN TURNO A OTRO DENTRO DE LA MISMA FILA DE ÁREA (Equipos en la app, 26/11/2026).
 *
 * Toca sólo la fila donde está: le saca `deShiftId` y le pone `aShiftId` (sin repetir); las demás áreas
 * de la persona quedan como estaban. Con más de un turno en la fila (Mañana y Tarde → sacar Mañana) se
 * queda con el resto más el nuevo. La fila se reconoce con la misma regla que las claves (`sedeEnArea`):
 * una asignación sin sede en un área de una sola fila ES esa fila.
 *
 * La sede guardada en la fila movida: la que ya tenía; si no tenía, la que corresponde a esa fila
 * (`sedeParaGuardar`), para que en un área con varias sedes no quede «falta elegir sede».
 *
 * Devuelve null si la persona NO está en ese turno de esa fila (la lista que miraba quedó vieja): ahí
 * no hay nada que mover y conviene decirlo, no inventar una asignación.
 */
export function cambiarTurnoEnFila(assignments: any[] | undefined, cambio: CambioDeTurno, ctx: ContextoDeSede): Array<{ areaId: string; shiftIds: string[]; sedeId?: number }> | null {
  const areaId = idDe(cambio.areaId);
  const de = idDe(cambio.deShiftId);
  const a = idDe(cambio.aShiftId);
  if (!areaId || !de || !a) return null;
  let movida = false;
  const nuevas = (assignments || [])
    .map((asa) => {
      const propia = idDe(asa?.areaId);
      const shiftIds: string[] = [...new Set((asa?.shiftIds || []).map(idDe).filter(Boolean))] as string[];
      const sede = sedeDe(asa?.sedeId);
      const base = { areaId: propia, shiftIds, ...(sede ? { sedeId: sede } : {}) };
      if (movida || propia !== areaId || !shiftIds.includes(de)) return base;
      if (sedeEnArea(ctx.areasConfig, propia, asa?.sedeId, ctx.sedePrincipal) !== cambio.sedeId) return base;
      movida = true;
      const guardar = sede ?? sedeParaGuardar(ctx.areasConfig, propia, cambio.sedeId, ctx.sedePrincipal);
      return { areaId: propia, shiftIds: [...new Set([...shiftIds.filter((s) => s !== de), a])], ...(guardar ? { sedeId: guardar } : {}) };
    })
    .filter((asa) => asa.areaId);
  return movida ? nuevas : null;
}
