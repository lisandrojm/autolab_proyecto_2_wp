/**
 * ¿LOS TURNOS ELEGIDOS CUBREN TODO EL HORARIO DE APERTURA DE LA SEDE? (04/12/2026)
 *
 * Cada proyecto elige los turnos de cada sede y les fija el horario (`horarioTurno.ts`). El control es
 * que entre todos cubran el horario de la sede: superponerse está bien, dejar huecos no. No bloquea
 * nada; se muestra en Configuración por Área y se avisa al guardar el proyecto.
 *
 * Se trabaja en minutos sobre la semana entera (7 × 1440, domingo = 0 como `Shift.days` y
 * `data.dias` de la sede) para que los cruces de medianoche —una sede que abre 18:00–02:00, un turno
 * 22:00–06:00, el sábado a la noche que sigue el domingo— no necesiten casos especiales.
 *
 * - Sede «24hs»: 00:00–24:00 cada uno de sus días.
 * - Sede SIN HORARIO CARGADO: no se controla (null). Nunca se asume 24 hs.
 * - Sede con horario pero sin días cargados: abre todos los días (el horario es lo que se cargó).
 * - Un turno cubre sólo sus `days`; un turno sin días cargados cubre todos (es lo que muestra la
 *   pantalla de turnos: sin días no hay restricción).
 * - Inicio = fin es un turno (o una sede) de 24 h.
 *
 * Puro, sin imports de modelos: lo usan el server y el front (vía `@compartido`).
 */
import type { HorarioSede } from "./sedeDatos.js";

const DIA = 1440;
const SEMANA = 7 * DIA;
const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;

export interface TurnoParaCobertura {
  startTime: string;
  endTime: string;
  /** 0 = domingo … 6 = sábado. Vacío o ausente = todos los días. */
  days?: number[] | null;
}

export interface Franja {
  desde: string;
  hasta: string;
}

export interface HuecoDeCobertura {
  /** Días de apertura (0–6) con exactamente estos huecos. */
  dias: number[];
  /** Las franjas sin turno, dentro del horario de apertura de esos días (pueden cruzar medianoche). */
  franjas: Franja[];
  /** El día entero de apertura sin ningún turno. */
  sinTurnos: boolean;
  /** «lun–vie 16:00–17:00», «dom sin turnos». */
  texto: string;
}

const aMin = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
const aHora = (min: number): string => {
  const m = ((min % DIA) + DIA) % DIA;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
const diasValidos = (raw: unknown): number[] => {
  const d = Array.isArray(raw) ? [...new Set(raw.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))] : [];
  return d.length ? d.sort((a, b) => a - b) : [0, 1, 2, 3, 4, 5, 6];
};

/** [inicio, fin) en minutos desde el domingo 00:00, para el día `dia`; fin puede pasar de la semana (se envuelve al marcar). */
function intervalo(dia: number, desde: string, hasta: string): [number, number] {
  const a = aMin(desde);
  let b = aMin(hasta);
  if (b <= a) b += DIA;
  return [dia * DIA + a, dia * DIA + b];
}

function marcar(semana: Uint8Array, [a, b]: [number, number]): void {
  for (let m = a; m < b; m++) semana[m % SEMANA] = 1;
}

const NOMBRES = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
/** Orden de lectura: lunes primero, domingo al final. */
const ORDEN = [1, 2, 3, 4, 5, 6, 0];

/** «lun–vie», «sáb y dom», «lun, mié, vie», «dom». */
export function textoDeDiasCortos(dias: number[]): string {
  const enOrden = ORDEN.filter((d) => dias.includes(d));
  const tramos: number[][] = [];
  for (const d of enOrden) {
    const ultimo = tramos[tramos.length - 1];
    if (ultimo && ORDEN.indexOf(d) === ORDEN.indexOf(ultimo[ultimo.length - 1]) + 1) ultimo.push(d);
    else tramos.push([d]);
  }
  const partes = tramos.map((t) => (t.length >= 3 ? `${NOMBRES[t[0]]}–${NOMBRES[t[t.length - 1]]}` : t.map((d) => NOMBRES[d]).join(", ")));
  if (partes.length === 1 && tramos[0].length === 2) return `${NOMBRES[tramos[0][0]]} y ${NOMBRES[tramos[0][1]]}`;
  return partes.join(", ");
}

/**
 * Los huecos de cobertura, agrupados por días con los mismos huecos. `null` = no se controla (la sede no
 * tiene horario cargado). `[]` = cubre todo.
 */
export function huecosDeCobertura(horarioSede: HorarioSede | null | undefined, diasSede: unknown, turnos: TurnoParaCobertura[]): HuecoDeCobertura[] | null {
  if (!horarioSede) return null;
  if (horarioSede.tipo === "rango" && (!HORA.test(horarioSede.desde) || !HORA.test(horarioSede.hasta))) return null;
  const dias = diasValidos(diasSede);

  const cubierto = new Uint8Array(SEMANA);
  for (const t of turnos) {
    if (!HORA.test(t.startTime || "") || !HORA.test(t.endTime || "")) continue;
    for (const d of diasValidos(t.days)) marcar(cubierto, intervalo(d, t.startTime, t.endTime));
  }

  // Por cada día de apertura, sus franjas sin cubrir (dentro de SU ventana, que puede seguir al día siguiente).
  const porDia = new Map<number, { franjas: Franja[]; sinTurnos: boolean }>();
  for (const d of dias) {
    const [a, b] = horarioSede.tipo === "24hs" ? [d * DIA, d * DIA + DIA] : intervalo(d, horarioSede.desde, horarioSede.hasta);
    const franjas: Franja[] = [];
    let inicio: number | null = null;
    let libres = 0;
    for (let m = a; m <= b; m++) {
      const hueco = m < b && !cubierto[m % SEMANA];
      if (hueco) libres++;
      if (hueco && inicio == null) inicio = m;
      if (!hueco && inicio != null) {
        franjas.push({ desde: aHora(inicio), hasta: aHora(m) });
        inicio = null;
      }
    }
    if (franjas.length) porDia.set(d, { franjas, sinTurnos: libres === b - a });
  }

  // Días con los mismos huecos, juntos.
  const grupos = new Map<string, HuecoDeCobertura>();
  for (const d of ORDEN) {
    const h = porDia.get(d);
    if (!h) continue;
    const firma = h.sinTurnos ? "sin" : h.franjas.map((f) => `${f.desde}-${f.hasta}`).join(",");
    const g = grupos.get(firma);
    if (g) g.dias.push(d);
    else grupos.set(firma, { dias: [d], franjas: h.franjas, sinTurnos: h.sinTurnos, texto: "" });
  }
  return [...grupos.values()].map((g) => ({
    ...g,
    texto: `${textoDeDiasCortos(g.dias)} ${g.sinTurnos ? "sin turnos" : g.franjas.map((f) => `${f.desde}–${f.hasta}`).join(", ")}`,
  }));
}

export interface TramoSugerido {
  desde: string;
  hasta: string;
}

/**
 * SUGERIDOR DE TURNOS (04/12/2026): reparte el horario de apertura de la sede en `cantidad` turnos de la
 * misma duración, cada uno empezando `pisadaMinutos` antes de que termine el anterior.
 *
 * - Cubre exactamente la apertura: el primero arranca a la apertura y el último cierra al cierre.
 * - Duración = (apertura + (n − 1) × pisada) / n, redondeada a 15 min. Si por el redondeo el último no
 *   llega (o se pasa), se lo estira (o acorta) hasta el cierre.
 * - Sede 24 hs: se reparte desde las 06:00 hasta las 06:00 del día siguiente (4 × 6 h = 06–12, 12–18,
 *   18–00, 00–06, como los turnos de siempre).
 * - Sede sin horario cargado → null (no se sugiere).
 * - [] si la pisada no deja avanzar (cada turno empezaría donde empezó el anterior o antes).
 */
export function sugerirReparto(horarioSede: HorarioSede | null | undefined, cantidad: 1 | 2 | 3 | 4, pisadaMinutos: number): TramoSugerido[] | null {
  if (!horarioSede) return null;
  let inicio: number;
  let largo: number;
  if (horarioSede.tipo === "24hs") {
    inicio = 6 * 60;
    largo = DIA;
  } else {
    if (!HORA.test(horarioSede.desde) || !HORA.test(horarioSede.hasta)) return null;
    const [a, b] = intervalo(0, horarioSede.desde, horarioSede.hasta);
    inicio = a;
    largo = b - a;
  }
  const n = Math.max(1, Math.min(4, Math.trunc(cantidad)));
  const pisada = n > 1 ? Math.max(0, Math.round(pisadaMinutos / 15) * 15) : 0;
  const duracion = Math.max(15, Math.round((largo + (n - 1) * pisada) / n / 15) * 15);
  const paso = duracion - pisada;
  if (n > 1 && paso <= 0) return [];
  const tramos: TramoSugerido[] = [];
  for (let i = 0; i < n; i++) {
    const desde = inicio + i * paso;
    const hasta = i === n - 1 ? inicio + largo : desde + duracion;
    tramos.push({ desde: aHora(desde), hasta: aHora(hasta) });
  }
  return tramos;
}
