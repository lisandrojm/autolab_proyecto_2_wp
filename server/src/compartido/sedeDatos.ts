/*
  DIRECCIÓN Y HORARIO DE UNA SEDE (pedido del 02/12/2026).

  Las sedes son `Info` type "sede" (catálogo global, sin tenantId) y estos datos van en
  `data.direccion` y `data.horario`. Los dos son opcionales: «Remoto» o «Exteriores» no tienen lugar
  físico, y un horario sin cargar queda en null (nunca se asume 24 hs).

  `data.dias` (02/12/2026): los días de la semana en que abre, con los índices de `Date.getDay()`
  (0 = domingo), igual que los días de los contratos. Opcional: sin días cargados no se dice nada.

  La usan el server (normaliza y valida lo que llega a POST/PATCH /info/sede) y el modal de
  Admin › Sedes (muestra los errores debajo de cada campo), así validan igual.
*/

export interface DireccionSede {
  calle?: string;
  numero?: string;
  pisoDepto?: string;
  localidad?: string;
  provincia?: string;
  codigoPostal?: string;
  referencia?: string;
}

export type HorarioSede = { tipo: "24hs" } | { tipo: "rango"; desde: string; hasta: string };

export const CAMPOS_DIRECCION: (keyof DireccionSede)[] = ["calle", "numero", "pisoDepto", "localidad", "provincia", "codigoPostal", "referencia"];

const LARGO_MAXIMO = 200;

/** Sólo los campos de la dirección, recortados y sin vacíos; null si no queda ninguno. */
export function normalizarDireccion(raw: unknown): DireccionSede | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const out: DireccionSede = {};
  for (const campo of CAMPOS_DIRECCION) {
    const v = r[campo];
    if (v == null) continue;
    const texto = String(v).trim().slice(0, LARGO_MAXIMO);
    if (texto) out[campo] = texto;
  }
  return Object.keys(out).length ? out : null;
}

const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const esHora = (v: unknown): v is string => typeof v === "string" && HORA.test(v.trim());

export interface ErroresHorario {
  desde?: string;
  hasta?: string;
  tipo?: string;
}

/** Errores por campo, para mostrarlos debajo de cada uno. Vacío = se puede guardar. */
export function erroresDeHorario(raw: unknown): ErroresHorario {
  if (raw == null) return {};
  if (typeof raw !== "object") return { tipo: "El horario no se entiende." };
  const r = raw as Record<string, unknown>;
  if (r.tipo === "24hs") return {};
  if (r.tipo !== "rango") return { tipo: "Elegí «Abierto las 24 hs» o un rango desde–hasta." };
  const errores: ErroresHorario = {};
  const desde = typeof r.desde === "string" ? r.desde.trim() : "";
  const hasta = typeof r.hasta === "string" ? r.hasta.trim() : "";
  if (!desde) errores.desde = "Falta la hora de apertura.";
  else if (!esHora(desde)) errores.desde = "La hora tiene que ser HH:mm (por ejemplo 08:00).";
  if (!hasta) errores.hasta = "Falta la hora de cierre.";
  else if (!esHora(hasta)) errores.hasta = "La hora tiene que ser HH:mm (por ejemplo 20:00).";
  if (!errores.desde && !errores.hasta && desde === hasta) {
    errores.hasta = "Desde y hasta son la misma hora. Si abre todo el día, marcá «Abierto las 24 hs».";
  }
  return errores;
}

/** El primer error en texto, o null: el 400 del server. */
export function errorDeHorario(raw: unknown): string | null {
  const e = erroresDeHorario(raw);
  return e.tipo || e.desde || e.hasta || null;
}

/** El horario limpio, o null si no está cargado o no es válido (validar antes con `errorDeHorario`). */
export function normalizarHorario(raw: unknown): HorarioSede | null {
  if (!raw || typeof raw !== "object") return null;
  if (errorDeHorario(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.tipo === "24hs") return { tipo: "24hs" };
  return { tipo: "rango", desde: String(r.desde).trim(), hasta: String(r.hasta).trim() };
}

/** Un rango que cierra al día siguiente (18:00 a 02:00). */
export const cruzaMedianoche = (h: HorarioSede | null | undefined): boolean => !!h && h.tipo === "rango" && esHora(h.desde) && esHora(h.hasta) && h.hasta < h.desde;

/** «Abierto 24 hs», «08:00–20:00» o «18:00–02:00 (cierra al día siguiente)»; "" sin horario. */
export function textoHorario(h: HorarioSede | null | undefined): string {
  if (!h) return "";
  if (h.tipo === "24hs") return "Abierto 24 hs";
  if (h.tipo !== "rango" || !h.desde || !h.hasta) return "";
  return `${h.desde}–${h.hasta}${cruzaMedianoche(h) ? " (cierra al día siguiente)" : ""}`;
}

/** «Huidobro 1234, CABA»: calle y número, y la localidad (o la provincia si no hay); "" sin datos. */
export function textoDireccionCorta(d: DireccionSede | null | undefined): string {
  if (!d) return "";
  const calle = [d.calle, d.numero].map((x) => (x || "").trim()).filter(Boolean).join(" ");
  const lugar = (d.localidad || "").trim() || (d.provincia || "").trim();
  return [calle, lugar].filter(Boolean).join(", ");
}

/** Todo el texto de la dirección junto, para buscar. */
export const textoDireccionCompleta = (d: DireccionSede | null | undefined): string => (d ? CAMPOS_DIRECCION.map((c) => d[c] || "").filter(Boolean).join(" ") : "");

/* ------------------------------- Días en que abre ------------------------------- */

const CORTO = ["Do", "Lu", "Ma", "Mi", "Ju", "Vi", "Sá"];

/** Días válidos (0 a 6), sin repetir y ordenados; null si no queda ninguno. */
export function normalizarDias(raw: unknown): number[] | null {
  if (!Array.isArray(raw)) return null;
  const dias = [...new Set(raw.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort((a, b) => a - b);
  return dias.length ? dias : null;
}

/**
 * «Lu a Vi», «Lun a Dom» o «Lu, Mi, Vi»: misma forma que los días de los turnos
 * (`frontend/src/utils/jerarquiaTurnos.ts`, `textoDeDias`). "" sin días.
 */
export function textoDias(raw: unknown): string {
  const d = normalizarDias(raw);
  if (!d) return "";
  if (d.length === 7) return "Lun a Dom";
  // Los índices arrancan el domingo: un rango corrido se busca sin domingo; con domingo se enumera.
  const esRango = !d.includes(0) && d.length > 1 && d[d.length - 1] - d[0] === d.length - 1;
  if (esRango) return `${CORTO[d[0]]} a ${CORTO[d[d.length - 1]]}`;
  return d.map((i) => CORTO[i]).join(", ");
}

/** El horario con los días: «08:00–22:00 · Lu a Vi», sólo una de las dos partes, o "". */
export const textoHorarioYDias = (h: HorarioSede | null | undefined, dias: unknown): string => [textoHorario(h), textoDias(dias)].filter(Boolean).join(" · ");
