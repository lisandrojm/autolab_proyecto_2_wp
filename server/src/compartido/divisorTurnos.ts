/**
 * DIVISOR DE TURNOS (04/12/2026): reemplaza al sugeridor de Configuración por Área.
 *
 *   Ventana    08:00 ──────────────────────────── 22:00   (14 hs)
 *   Dividir en: [1] [2] [3] [4] turnos   ○ iguales  ○ a medida
 *    ┌──────────┬─────────────┬──────────┐
 *    │ Mañana   │ Tarde       │ Noche    │
 *    │ 08–13    │ 13–17       │ 17–22    │
 *    └──────────┴─────────────┴──────────┘
 *   Días:  Do Lu Ma Mi Ju Vi Sá     [Lu–Vi] [Todos] [Copiar a Sá]
 *
 * La ventana es el horario de la sede (24 hs = de 06:00 a 06:00, como el sugeridor). Cada GRUPO de días tiene
 * su propio reparto (Lu–Vi en 3, Sá en 1). Un reparto son `cortes`: los minutos (desde la apertura) en que
 * empieza cada turno; el primero es 0. Cada turno termina `pisada` minutos después de que empieza el
 * siguiente, y el último cierra con la sede. Arrastrar un borde mueve un corte. Cada tramo es un turno del
 * catálogo (Mañana, Tarde… o cualquier otro que valga en la sede).
 *
 * Al aplicar, cada turno queda con una fila por grupo de días en `metadata.horariosPorSede` del proyecto
 * (ver `horarioTurno.ts`), salvo que lo que resulta sea igual a lo que ya da el catálogo: ahí no se guarda
 * nada y el proyecto sigue al catálogo.
 *
 * Puro, sin imports de modelos: lo usan el server (tests) y el front.
 */
import type { HorarioSede } from "./sedeDatos.js";
import { horarioDelCatalogo, horarioDelTurno, mismaSemana, type HorarioPorSede } from "./horarioTurno.js";

const DIA = 1440;
const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;
/**
 * Paso al repartir y al arrastrar: horas en punto (pedido del usuario, 04/12/2026: «números redondos y más
 * simples»). 14 h en 3 = 08–13, 13–17, 17–22, no 08–12:40.
 */
export const PASO_MINUTOS = 60;
/** Lo mínimo que dura un turno al arrastrar. */
export const MINIMO_MINUTOS = 60;

const aMin = (h: string) => {
  const [a, b] = h.split(":").map(Number);
  return a * 60 + b;
};
export const aHora = (m: number): string => {
  const x = ((Math.round(m) % DIA) + DIA) % DIA;
  return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
};
/** Redondea `m` (minutos desde la apertura) a la hora en punto del RELOJ: con apertura 08:30, los cortes caen en 09:00, 10:00… */
const redondear = (m: number, inicio = 0) => Math.round((inicio + m) / PASO_MINUTOS) * PASO_MINUTOS - inicio;

export interface Ventana {
  /** Minutos desde las 00:00 en que abre. */
  inicio: number;
  /** Cuántos minutos está abierta (puede cruzar la medianoche). */
  largo: number;
}

/** La ventana de la sede; null sin horario cargado. 24 hs = 06:00 → 06:00. */
export function ventanaDeSede(horario: HorarioSede | null | undefined): Ventana | null {
  if (!horario) return null;
  if (horario.tipo === "24hs") return { inicio: 6 * 60, largo: DIA };
  if (!HORA.test(horario.desde) || !HORA.test(horario.hasta)) return null;
  const a = aMin(horario.desde);
  let b = aMin(horario.hasta);
  if (b <= a) b += DIA;
  return { inicio: a, largo: b - a };
}

/** Cortes de `n` turnos lo más parejos posible, en horas en punto, que se pisan `pisada` minutos. [] si la pisada no deja avanzar. */
export function cortesIguales(largo: number, n: number, pisada: number, inicio = 0): number[] {
  const cant = Math.max(1, Math.min(4, Math.trunc(n)));
  const p = cant > 1 ? Math.max(0, pisada) : 0;
  const paso = (largo + (cant - 1) * p) / cant - p;
  if (cant > 1 && paso <= 0) return [];
  return Array.from({ length: cant }, (_, i) => (i === 0 ? 0 : redondear(i * paso, inicio)));
}

export interface Tramo {
  desde: string;
  hasta: string;
}

/** Los tramos (HH:mm) de unos cortes en la ventana. */
export function tramosDeCortes(v: Ventana, cortes: number[], pisada: number): Tramo[] {
  return cortes.map((c, i) => {
    const fin = i === cortes.length - 1 ? v.largo : Math.min(v.largo, cortes[i + 1] + pisada);
    return { desde: aHora(v.inicio + c), hasta: aHora(v.inicio + fin) };
  });
}

/** Mueve el corte `i` (≥ 1) a `minuto`, redondeado y sin dejar un turno de menos de MINIMO_MINUTOS. */
export function moverCorte(cortes: number[], i: number, minuto: number, largo: number, inicio = 0): number[] {
  if (i <= 0 || i >= cortes.length) return cortes;
  const min = cortes[i - 1] + MINIMO_MINUTOS;
  const max = (i + 1 < cortes.length ? cortes[i + 1] : largo) - MINIMO_MINUTOS;
  if (min > max) return cortes;
  const nuevo = Math.max(min, Math.min(max, redondear(minuto, inicio)));
  return cortes.map((c, j) => (j === i ? nuevo : c));
}

export interface GrupoDelDivisor {
  /** Días (0 = domingo … 6) de este reparto. */
  dias: number[];
  /** El turno de cada tramo (id del catálogo), en orden. */
  shiftIds: string[];
  cortes: number[];
  pisada: number;
  modo: "iguales" | "medida";
}

type Turno = { _id: string; name?: string; startTime?: string; endTime?: string; days?: number[]; horariosPorSede?: unknown };

/**
 * El estado inicial a partir de lo que el proyecto ya tiene en esa sede: por cada día, los turnos tildados
 * que se trabajan ese día con su horario; los días con lo mismo forman un grupo. Sin turnos (o con turnos que
 * no entran en la ventana), un grupo con los días de la sede repartido en `porDefecto` turnos iguales.
 */
export function estadoInicial(
  v: Ventana,
  diasSede: number[],
  turnosTildados: Turno[],
  proyecto: { metadata?: { horariosPorSede?: unknown; sedeIds?: unknown; sedeId?: unknown } | null },
  sedeId: number,
  genericos: string[],
  porDefecto = 3,
): GrupoDelDivisor[] {
  const offset = (h: string) => (((aMin(h) - v.inicio) % DIA) + DIA) % DIA;
  const porFirma = new Map<string, { dias: number[]; tramos: { id: string; a: number; b: number }[] }>();
  // Sólo los días en que abre la sede: un turno heredado que se trabaja el sábado en una sede de Lu–Vi no arma grupo.
  const abiertos = diasSede.length ? diasSede : [0, 1, 2, 3, 4, 5, 6];
  for (const d of [...abiertos].sort((a, b) => a - b)) {
    const tramos = turnosTildados
      .map((t) => ({ t, h: horarioDelTurno(proyecto, sedeId, t, d) }))
      .filter(({ h }) => h.dias.includes(d) && h.startTime && h.endTime)
      .map(({ t, h }) => {
        // Recortado a la ventana: un turno que arranca antes de que abra la sede (06–12 en una de 08–22) entra desde la apertura.
        const dur = ((aMin(h.endTime) - aMin(h.startTime) + DIA - 1) % DIA) + 1;
        let a = offset(h.startTime);
        if (a >= v.largo && a + dur > DIA) a -= DIA;
        return { id: t._id, a: Math.max(0, a), b: Math.min(a + dur, v.largo) };
      })
      .filter((x) => x.a < v.largo && x.b > x.a)
      .sort((x, y) => x.a - y.a);
    if (!tramos.length) continue;
    const firma = tramos.map((x) => `${x.id}@${x.a}-${x.b}`).join(",");
    const g = porFirma.get(firma);
    if (g) g.dias.push(d);
    else porFirma.set(firma, { dias: [d], tramos });
  }
  const grupos: GrupoDelDivisor[] = [...porFirma.values()].map(({ dias, tramos }) => {
    // En horas enteras: un horario viejo no redondo (13:25) no deja una pisada de 95 min colgada.
    const pisada = tramos.length > 1 ? Math.max(0, Math.round((tramos[0].b - tramos[1].a) / PASO_MINUTOS) * PASO_MINUTOS) : 0;
    return { dias, shiftIds: tramos.map((x) => x.id), cortes: [0, ...tramos.slice(1).map((x) => x.a)], pisada, modo: "medida" };
  });
  if (grupos.length) return grupos;
  const ids = genericos.slice(0, porDefecto);
  return [{ dias: [...abiertos], shiftIds: ids, cortes: cortesIguales(v.largo, ids.length || porDefecto, 0, v.inicio), pisada: 0, modo: "iguales" }];
}

/** Pone `dias` en el grupo `i` y los saca de los demás (un día está en un solo grupo). Borra los grupos vacíos. */
export function asignarDias(grupos: GrupoDelDivisor[], i: number, dias: number[]): { grupos: GrupoDelDivisor[]; activo: number } {
  const set = new Set(dias);
  const nuevos = grupos.map((g, j) => (j === i ? { ...g, dias: [...set].sort((a, b) => a - b) } : { ...g, dias: g.dias.filter((d) => !set.has(d)) }));
  const activo = nuevos.filter((g, j) => j < i && g.dias.length > 0).length;
  const quedan = nuevos.filter((g, j) => j === i || g.dias.length > 0);
  return { grupos: quedan, activo: Math.min(activo, quedan.length - 1) };
}

/** Copia el reparto del grupo `i` a `dia` como un grupo nuevo (sacando ese día de donde estaba). */
export function copiarADia(grupos: GrupoDelDivisor[], i: number, dia: number): { grupos: GrupoDelDivisor[]; activo: number } {
  const base = grupos[i];
  if (!base) return { grupos, activo: 0 };
  const sinElDia = grupos.map((g) => ({ ...g, dias: g.dias.filter((d) => d !== dia) })).filter((g) => g.dias.length > 0);
  const nuevo: GrupoDelDivisor = { ...base, dias: [dia], shiftIds: [...base.shiftIds], cortes: [...base.cortes] };
  return { grupos: [...sinElDia, nuevo], activo: sinElDia.length };
}

/** Problemas que impiden aplicar (textos para mostrar). */
export function erroresDelReparto(grupos: GrupoDelDivisor[]): string[] {
  const errores: string[] = [];
  for (const g of grupos) {
    if (!g.cortes.length) errores.push("Con esa pisada los turnos no avanzan: probá con menos pisada o menos turnos.");
    if (g.shiftIds.some((id) => !id)) errores.push("Falta elegir el turno de algún tramo.");
    if (new Set(g.shiftIds).size !== g.shiftIds.length) errores.push("Un mismo turno aparece dos veces en el mismo reparto.");
  }
  return [...new Set(errores)];
}

export interface ResultadoDelReparto {
  /** Los turnos que quedan tildados en la etiqueta (sin los de sistema: eso lo resuelve quien llama). */
  shiftIds: string[];
  /** Las filas de cada turno para `fijarGruposEnSede` (null = sigue al catálogo, sin override). */
  filasPorTurno: Map<string, { startTime: string; endTime: string; dias?: number[] }[] | null>;
}

/**
 * Lo que se guarda: por turno, una fila por grupo en que aparece, con sus días. Si la semana que resulta es
 * igual a la del catálogo en esa sede, null (no se guarda override). Si el turno está en un solo grupo cuyos
 * días son los mismos que los del turno en el catálogo, la fila va sin días.
 */
export function resultadoDelReparto(v: Ventana, grupos: GrupoDelDivisor[], turnos: Turno[], sedeId: number): ResultadoDelReparto {
  const porTurno = new Map<string, { startTime: string; endTime: string; dias: number[] }[]>();
  for (const g of grupos) {
    const tramos = tramosDeCortes(v, g.cortes, g.pisada);
    g.shiftIds.forEach((id, i) => {
      const t = tramos[i];
      if (!id || !t) return;
      porTurno.set(id, [...(porTurno.get(id) || []), { startTime: t.desde, endTime: t.hasta, dias: [...g.dias] }]);
    });
  }
  const filasPorTurno = new Map<string, { startTime: string; endTime: string; dias?: number[] }[] | null>();
  for (const [id, filas] of porTurno) {
    const turno = turnos.find((t) => t._id === id) || { _id: id };
    const catalogo = horarioDelCatalogo(turno, sedeId);
    const comoOverride: HorarioPorSede[] = filas.map((f) => ({ sedeId, shiftId: id, ...f }));
    const resultado = horarioDelTurno({ metadata: { horariosPorSede: comoOverride } }, sedeId, turno);
    if (mismaSemana(resultado, catalogo)) {
      filasPorTurno.set(id, null);
      continue;
    }
    const diasCatalogo = horarioDelCatalogo({ ...turno, horariosPorSede: [] }, null).dias;
    const unaSola = filas.length === 1 && filas[0].dias.length === diasCatalogo.length && filas[0].dias.every((d) => diasCatalogo.includes(d));
    filasPorTurno.set(id, unaSola ? [{ startTime: filas[0].startTime, endTime: filas[0].endTime }] : filas);
  }
  return { shiftIds: [...porTurno.keys()], filasPorTurno };
}
