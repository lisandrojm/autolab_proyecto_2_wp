/**
 * ═══════════════════════════════════════════════════════════════════════
 * CAMPAÑA DE GOCE DE VACACIONES (15/11/2026): las reglas, puras
 * ═══════════════════════════════════════════════════════════════════════
 *
 * La empresa invita a cada persona con días disponibles a elegir sus fechas dentro de la ventana de goce,
 * con una fecha límite. Si no elige, la EMPRESA le asigna un tramo único continuo. En los dos casos hay
 * aviso por escrito con anticipación y acuse de recibo. Marco: LCT 20.744, arts. 150–157 (a confirmar con
 * el asesor):
 *   · El empleador fija las fechas; dejar elegir primero es una cortesía interna.
 *   · Aviso por escrito con al menos 30 días antes del INICIO (el CCT puede pedir más).
 *   · Fraccionar (tramos de 7 días o más) sólo por acuerdo: si asigna la empresa, UN TRAMO CONTINUO.
 *     Desde el 23/11/2026, en orden de fecha cada tramo lleva al menos el mínimo o, si quedan menos, todos los que
 *     quedan; con menos del mínimo en total no se fracciona (ver `validarPropuesta`).
 *   · Los días de la semana en que puede EMPEZAR un tramo (23/11/2026, `diasDeInicio`; vacío = cualquier día).
 *   · NUNCA se compensa en dinero con la relación vigente (art. 156): esto no existe acá como opción.
 *
 * Fechas en "YYYY-MM-DD" sin Date de por medio (como `planVacaciones/fechas`). Las comparten el server
 * (validar, sugerir) y el front (la app arma la propuesta y la valida antes de mandarla).
 */
import { diasEntre, diasHasta, esISO, fechaCorta, sePisan, sumarDias } from "../planVacaciones/fechas.js";
import { esMesDia, rangoPermitido, temporadaConVentana, textoDeVentana, type TramoDeVentana, type VentanaEfectiva } from "../ventanaGoce.js";

/* ─────────────────────────── Configuración ─────────────────────────── */

export interface ConfigCampania {
  /** La pestaña y la tarjeta de la app sólo se ofrecen con la campaña activa. */
  activa: boolean;
  /** Cuántos días tiene la persona para elegir, desde que se la invita. */
  plazoParaDefinirDias: number;
  /** Aviso por escrito antes del INICIO de las vacaciones (LCT: 30; el CCT puede pedir más). */
  avisoMinimoDias: number;
  /** El tramo más corto que se acepta al fraccionar (LCT: 7 días corridos). */
  minDiasPorTramo: number;
  /**
   * Con qué tipos de contrato (`tipo_contrato_id`) arranca tildada una campaña nueva. Vacío = todos los
   * habilitados. Cada campaña guarda su propia lista: ver «A QUIÉN SE INVITA», más abajo.
   */
  /** Los tipos del catálogo (`_id` de `tipos_contratos`), no el número de FRAME: ver `vacaciones/tipoDeContrato.ts`. */
  tiposContratoInvitar: string[];
  /**
   * En qué días de la semana puede EMPEZAR un tramo (0 = domingo … 6 = sábado). Vacío = cualquier día. Una campaña
   * nueva lo copia; en una lanzada se cambia desde «Editar».
   */
  diasDeInicio: number[];
  /**
   * ANTICIPACIÓN MÍNIMA PARA LO QUE ELIGE LA PERSONA (06/12/2026, pedido del usuario: «tienen que avisar como mínimo
   * 1 mes antes»). Prendida, cada tramo que propone la persona empieza `anticipacionPersonaDias` días después de hoy
   * o más; apagada, desde mañana (lo de siempre). Es un interruptor porque a veces la que se atrasa es la empresa
   * («en este caso nos atrasamos nosotros»). Desde el 07/12/2026 es lo que COPIA cada campaña nueva
   * (`anticipacionPersonaDias` de la campaña), y en la que corre se cambia desde «Editar».
   */
  anticipacionPersona: boolean;
  anticipacionPersonaDias: number;
  /**
   * LA VENTANA QUE PROPONE UNA CAMPAÑA NUEVA (07/12/2026, pedido del usuario: «siempre proponer desde el 1/10 al 30/04
   * del otro año»), en "MM-DD" sin año: si `inicio` > `fin`, cruza el año. Antes salía de Ventana Anual. Cada campaña
   * guarda sus fechas y se cambian desde «Editar» (`cambiarVentana`).
   */
  ventanaInicio: string;
  ventanaFin: string;
}

export const CONFIG_CAMPANIA_POR_DEFECTO: ConfigCampania = { activa: false, plazoParaDefinirDias: 14, avisoMinimoDias: 30, minDiasPorTramo: 7, tiposContratoInvitar: [], diasDeInicio: [], anticipacionPersona: false, anticipacionPersonaDias: 30, ventanaInicio: "10-01", ventanaFin: "04-30" };

/** Los días de anticipación que rigen hoy para lo que elige la persona (0 = apagado: desde mañana). */
export const anticipacionDeLaPersona = (cfg: Pick<ConfigCampania, "anticipacionPersona" | "anticipacionPersonaDias"> | null | undefined): number => (cfg?.anticipacionPersona ? Math.max(1, Number(cfg.anticipacionPersonaDias) || 0) : 0);

/** El día de la semana de una fecha YYYY-MM-DD (0 = domingo), sin depender del huso del equipo. */
const diaDeSemanaDe = (iso: string): number => new Date(`${iso}T12:00:00Z`).getUTCDay();

/** Los días de la semana, como los da `getUTCDay` (0 = domingo). */
export const DIAS_DE_LA_SEMANA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"] as const;

/**
 * Los días de inicio tal como se guardan: enteros de 0 a 6, sin repetir, en orden de lunes a domingo. Los siete
 * marcados es lo mismo que ninguno (cualquier día) y se guarda vacío.
 */
export function normalizarDiasDeInicio(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  const dias = [...new Set(v.filter((x) => x !== null && x !== undefined && x !== "").map((x) => Math.round(Number(x))).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))];
  if (dias.length === 7) return [];
  return dias.sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
}

/** «cualquier día», «los lunes», «los lunes o viernes», «los lunes, miércoles o viernes». */
export function textoDiasDeInicio(dias: number[] | null | undefined): string {
  const d = normalizarDiasDeInicio(dias);
  if (d.length === 0) return "cualquier día";
  const plural = (n: number) => (n === 6 || n === 0 ? `${DIAS_DE_LA_SEMANA[n]}s` : DIAS_DE_LA_SEMANA[n]);
  const nombres = d.map(plural);
  return `los ${nombres.length === 1 ? nombres[0] : `${nombres.slice(0, -1).join(", ")} o ${nombres[nombres.length - 1]}`}`;
}

/*
  SI EL DÍA DE INICIO CAE FERIADO (06/12/2026, pedido del usuario): el tramo empieza el DÍA HÁBIL SIGUIENTE —el
  primero que no es feriado ni sábado ni domingo—. Con «sólo los lunes» y el lunes feriado se empieza el martes (o el
  miércoles, si el martes también es feriado); con «sólo los viernes» y el viernes feriado, el lunes. El feriado deja
  de ser un día de inicio y ese día hábil pasa a serlo. Los feriados son los de Configuración › Feriados del tenant.
*/
const esFinDeSemana = (iso: string): boolean => [0, 6].includes(new Date(`${iso}T12:00:00Z`).getUTCDay());
const comoSet = (feriados: Iterable<string> | null | undefined): ReadonlySet<string> => (feriados instanceof Set ? feriados : new Set(feriados || []));

/** El primer día hábil (ni feriado ni fin de semana) DESPUÉS de `desde`. */
export function siguienteDiaHabil(desde: string, feriados?: Iterable<string> | null): string {
  const fer = comoSet(feriados);
  let d = sumarDias(desde, 1);
  for (let guarda = 0; guarda < 60 && (fer.has(d) || esFinDeSemana(d)); guarda++) d = sumarDias(d, 1);
  return d;
}

/** ¿Puede empezar ese día? Sin días configurados, siempre. Con `feriados`, corre el inicio que cae feriado (ver arriba). */
export const puedeEmpezar = (desde: string, dias: number[] | null | undefined, feriados?: Iterable<string> | null): boolean => {
  const d = normalizarDiasDeInicio(dias);
  if (d.length === 0) return true;
  const fer = comoSet(feriados);
  if (fer.has(desde)) return false;
  if (d.includes(diaDeSemanaDe(desde))) return true;
  if (fer.size === 0 || esFinDeSemana(desde)) return false;
  // ¿Es el día hábil siguiente de un día de inicio feriado? Hacia atrás sólo se saltean feriados y fines de semana.
  for (let i = 1; i <= 30; i++) {
    const p = sumarDias(desde, -i);
    if (d.includes(diaDeSemanaDe(p))) return fer.has(p);
    if (!fer.has(p) && !esFinDeSemana(p)) return false;
  }
  return false;
};

/** La regla del feriado para los avisos: «Si el lunes es feriado, empiezan el día hábil siguiente (…)». Vacío sin días de inicio. */
export function textoSiCaeFeriado(dias: number[] | null | undefined): string {
  const d = normalizarDiasDeInicio(dias);
  if (d.length === 0) return "";
  if (d.length > 1) return "Si ese día es feriado, empiezan el día hábil siguiente.";
  const habil = (n: number) => (n === 5 || n === 6 ? 1 : n === 0 ? 1 : n + 1);
  const primero = habil(d[0]);
  const segundo = habil(primero);
  return `Si el ${DIAS_DE_LA_SEMANA[d[0]]} es feriado, empiezan el día hábil siguiente: el ${DIAS_DE_LA_SEMANA[primero]} (o el ${DIAS_DE_LA_SEMANA[segundo]}, si el ${DIAS_DE_LA_SEMANA[primero]} también es feriado).`;
}

/**
 * Qué pasa si la persona no elige, y cómo asigna la empresa. Son constantes y no configuración: NO hay
 * otra opción. En particular, no existe «pagar en lugar de gozar» (art. 156: sólo al egreso).
 */
export const ACCION_SI_NO_DEFINE = "empresaAsigna" as const;
export const ASIGNACION_POR_DEFECTO = "tramoUnico" as const;

const entero = (v: unknown, base: number, min: number, max: number): number => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : base;
};

/** Lee la configuración guardada tolerando lo que falte o venga mal: cada dato inválido cae al de por defecto. */
export function normalizarConfigCampania(v: any): ConfigCampania {
  const d = CONFIG_CAMPANIA_POR_DEFECTO;
  return {
    activa: v?.activa === true,
    plazoParaDefinirDias: entero(v?.plazoParaDefinirDias, d.plazoParaDefinirDias, 1, 120),
    avisoMinimoDias: entero(v?.avisoMinimoDias, d.avisoMinimoDias, 0, 180),
    minDiasPorTramo: entero(v?.minDiasPorTramo, d.minDiasPorTramo, 1, 60),
    tiposContratoInvitar: normalizarTiposContrato(v?.tiposContratoInvitar),
    diasDeInicio: normalizarDiasDeInicio(v?.diasDeInicio),
    anticipacionPersona: v?.anticipacionPersona === true,
    anticipacionPersonaDias: entero(v?.anticipacionPersonaDias, d.anticipacionPersonaDias, 1, 180),
    ventanaInicio: esMesDia(v?.ventanaInicio) ? v.ventanaInicio : d.ventanaInicio,
    ventanaFin: esMesDia(v?.ventanaFin) && v.ventanaFin !== (esMesDia(v?.ventanaInicio) ? v.ventanaInicio : d.ventanaInicio) ? v.ventanaFin : d.ventanaFin,
  };
}

/**
 * ¿Se puede poner esta ventana a una campaña? (07/12/2026, «Editar»). Fechas YYYY-MM-DD, `desde` antes que `hasta`,
 * que no haya terminado y de hasta un año. Vacío = está bien.
 */
export function errorDeVentanaDeCampania(v: { desde: string; hasta: string }, hoy: string): string {
  if (!esISO(v.desde) || !esISO(v.hasta)) return "La ventana tiene que tener fecha de inicio y de fin.";
  if (v.hasta <= v.desde) return "El fin de la ventana tiene que ser después del inicio.";
  if (v.hasta < hoy) return `La ventana no puede terminar antes de hoy (${fechaCorta(hoy)}).`;
  if (diasEntre(v.desde, v.hasta) > 366) return "La ventana no puede durar más de un año.";
  return "";
}

/* ─────────────────────────── Campañas de una temporada ─────────────────────────── */

/*
  VARIOS BORRADORES, UNA SOLA LANZADA POR TEMPORADA (07/12/2026, pedido del usuario). Antes había una sola campaña no
  cerrada por temporada; ahora se pueden armar todos los borradores que se quiera (para probar parámetros) aunque haya
  una lanzada. Lo que no puede haber: dos no cerradas de la misma temporada con el mismo nombre, ni dos lanzadas.
*/
export type EstadoCampania = "borrador" | "lanzada" | "cerrada";
export interface CampaniaDeLaTemporada {
  _id?: unknown;
  anio: number;
  nombre: string;
  estado: EstadoCampania;
  createdAt?: string | Date;
}

const mismoNombre = (a: string, b: string): boolean => a.trim().toLocaleLowerCase("es") === b.trim().toLocaleLowerCase("es");
const otraQue = (c: { _id?: unknown } | null | undefined) => (x: { _id?: unknown }) => !c?._id || String(x._id) !== String(c._id);

/** El nombre por defecto de la campaña de una temporada: «Vacaciones 2026/27». */
export const nombrePorDefecto = (anio: number): string => `Vacaciones ${anio}/${String(anio + 1).slice(2)}`;

/** `base` si está libre en la temporada; si no, «base (2)», «base (3)»… Las cerradas no cuentan. */
export function nombreLibre(base: string, anio: number, existentes: CampaniaDeLaTemporada[]): string {
  const ocupados = existentes.filter((x) => x.anio === anio && x.estado !== "cerrada").map((x) => x.nombre);
  if (!ocupados.some((n) => mismoNombre(n, base))) return base;
  for (let i = 2; i < 1000; i++) if (!ocupados.some((n) => mismoNombre(n, `${base} (${i})`))) return `${base} (${i})`;
  return `${base} (${Date.now()})`;
}

/** ¿Se puede usar este nombre en la temporada? Vacío = sí. */
export function errorDeNombreDeCampania(nombre: string, anio: number, existentes: CampaniaDeLaTemporada[], propia?: { _id?: unknown } | null): string {
  if (!nombre.trim()) return "La campaña tiene que tener un nombre.";
  const repetida = existentes.filter(otraQue(propia)).find((x) => x.anio === anio && x.estado !== "cerrada" && mismoNombre(x.nombre, nombre));
  return repetida ? `Ya hay una campaña «${repetida.nombre}» en la temporada ${anio}: elegí otro nombre.` : "";
}

/** La OTRA campaña lanzada de la temporada, que no deja lanzar ésta; null si no hay. */
export function lanzadaQueBloquea(c: { _id?: unknown; anio: number }, existentes: CampaniaDeLaTemporada[]): CampaniaDeLaTemporada | null {
  return existentes.filter(otraQue(c)).find((x) => x.anio === c.anio && x.estado === "lanzada") || null;
}

export const textoLanzadaQueBloquea = (anio: number, otra: { nombre: string }): string => `Ya hay una campaña lanzada para la temporada ${anio}: «${otra.nombre}». Cerrala antes de lanzar otra.`;

/**
 * ¿Se puede eliminar? Un borrador, siempre (no tiene invitaciones ni vacaciones). Una lanzada o cerrada se borra CON
 * todas sus vacaciones (06/12/2026, pedido del usuario), así que hay que confirmarlo escribiendo su nombre. Vacío = sí.
 */
export function errorAlEliminarCampania(c: { nombre: string; estado: EstadoCampania }, confirmarNombre?: string | null): string {
  if (c.estado === "borrador") return "";
  if (confirmarNombre && mismoNombre(confirmarNombre, c.nombre)) return "";
  return `«${c.nombre}» está ${c.estado}: se borra con todas las vacaciones pedidas en ella. Para confirmarlo, escribí su nombre.`;
}

/**
 * RESETEAR UNA CAMPAÑA (14/12/2026): sólo lanzada, y escribiendo su nombre (vuelve a cero lo que eligió la gente).
 * QUIÉN SE RESPETA: quien tiene una vacación de la campaña aprobada o entregada (otorgada, firmada o tomada) no se toca.
 */
export function errorAlResetearCampania(c: { nombre: string; estado: EstadoCampania }, confirmarNombre?: string | null): string {
  if (c.estado !== "lanzada") return `«${c.nombre}» está ${c.estado}: sólo se resetea una campaña lanzada.`;
  if (confirmarNombre && mismoNombre(confirmarNombre, c.nombre)) return "";
  return `Resetear «${c.nombre}» borra lo que eligió cada persona. Para confirmarlo, escribí su nombre.`;
}
export const ESTADOS_QUE_SE_RESPETAN_AL_RESETEAR = ["approved", "delivered"];
export const seRespetaAlResetear = (estadosDeSusVacaciones: string[]): boolean => estadosDeSusVacaciones.some((e) => ESTADOS_QUE_SE_RESPETAN_AL_RESETEAR.includes(e));

/** Los parámetros que se copian a un borrador nuevo «a partir de» otra campaña. Nunca invitaciones ni fecha límite. */
export function parametrosParaCopiar(origen: {
  anio: number;
  ventanaDesde: string;
  ventanaHasta: string;
  plazoParaDefinirDias: number;
  avisoMinimoDias: number;
  minDiasPorTramo: number;
  diasDeInicio?: number[] | null;
  tiposContratoInvitar?: unknown;
  anticipacionPersonaDias?: number | null;
}) {
  return {
    anio: origen.anio,
    ventanaDesde: origen.ventanaDesde,
    ventanaHasta: origen.ventanaHasta,
    plazoParaDefinirDias: origen.plazoParaDefinirDias,
    avisoMinimoDias: origen.avisoMinimoDias,
    minDiasPorTramo: origen.minDiasPorTramo,
    diasDeInicio: normalizarDiasDeInicio(origen.diasDeInicio),
    tiposContratoInvitar: normalizarTiposContrato(origen.tiposContratoInvitar),
    anticipacionPersonaDias: typeof origen.anticipacionPersonaDias === "number" ? origen.anticipacionPersonaDias : null,
  };
}

/** La lista: la lanzada primero, después los borradores y al final las cerradas; dentro de cada grupo, la más nueva primero. */
export function ordenarCampanias<T extends { estado: EstadoCampania; createdAt?: string | Date }>(lista: T[]): T[] {
  const grupo = { lanzada: 0, borrador: 1, cerrada: 2 } as const;
  const cuando = (x: T) => (x.createdAt ? new Date(x.createdAt).getTime() : 0);
  return [...lista].sort((a, b) => grupo[a.estado] - grupo[b.estado] || cuando(b) - cuando(a));
}

/* ─────────────────────────── A quién se invita ─────────────────────────── */

/**
 * A QUIÉN SE INVITA, POR TIPO DE CONTRATO (16/11/2026). La campaña puede limitarse a ciertos tipos de
 * contrato. Lo que se mira de cada persona es UN contrato: el vigente en su EMPRESA DE CÓMPUTO (la
 * empleadora de la que sale su antigüedad); si ahí tiene varios vigentes, el de alta más reciente. Lo
 * elige el server (`utils/contratoDeComputo.ts`); acá está la decisión, que comparten el lanzamiento y
 * la vista previa para que digan el mismo número:
 *  · Un tipo deshabilitado en «Visibilidad por tipo de Contrato» (`contractRules.vacationsEnabled = false`)
 *    NUNCA se invita, esté o no tildado en la campaña.
 *  · Quien no tiene contrato vigente en su empresa de cómputo (o lo tiene sin tipo) NO se invita nunca, con o sin
 *    selección (23/11/2026): al lanzar «Vacaciones 2026/27» con «todos», 889 de las 998 invitadas no tenían contrato
 *    vigente en WeProdu y 860 de ellas tampoco una relación viva en ARCA (ya no trabajan; sus días se pagan al egreso).
 *  · Sin selección (lista vacía) no se filtra por tipo: todos los tipos habilitados.
 *  · Con selección, sólo quien tiene su contrato vigente de cómputo en uno de esos tipos.
 */
export type MotivoNoInvitar = "tipo_deshabilitado" | "tipo_no_incluido" | "sin_contrato_vigente";

/**
 * La lista de tipos tal como se guarda: ids del catálogo (24 hex), sin repetir, ordenados. Lo que no es una lista
 * queda vacío. Un número es la clave vieja (el de FRAME, 23/11/2026): se descarta, no se adivina a qué tipo era.
 */
export function normalizarTiposContrato(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const ids = v.filter((x) => typeof x === "string" || (x && typeof x === "object")).map((x) => String(x).trim().toLowerCase()).filter((s) => /^[0-9a-f]{24}$/.test(s));
  return [...new Set(ids)].sort();
}

/** Por qué NO se invita a alguien, o `null` si se la invita. `tipoContratoId` null = sin contrato vigente de cómputo. */
export function motivoDeNoInvitar(o: { tipoContratoId: string | null; seleccion: string[]; deshabilitados: string[] }): MotivoNoInvitar | null {
  if (o.tipoContratoId === null) return "sin_contrato_vigente";
  if (o.deshabilitados.includes(o.tipoContratoId)) return "tipo_deshabilitado";
  if (o.seleccion.length === 0) return null;
  return o.seleccion.includes(o.tipoContratoId) ? null : "tipo_no_incluido";
}

/** Por qué alguien queda fuera de la campaña, para el historial y la pantalla. */
export const TEXTO_MOTIVO_NO_INVITAR: Record<MotivoNoInvitar, string> = {
  tipo_deshabilitado: "su tipo de contrato no tiene vacaciones (Visibilidad por tipo de Contrato)",
  tipo_no_incluido: "su tipo de contrato no está entre los que invita la campaña",
  sin_contrato_vigente: "no tiene contrato vigente en WeProdu",
};

/** Cuánta gente con días hay en cada tipo de contrato (por su contrato vigente de cómputo), y cuánta sin contrato. */
export interface PoblacionPorTipo {
  porTipo: { id: string; nombre: string; personas: number }[];
  sinContrato: number;
}

export interface ResumenDeInvitables {
  invitar: number;
  tipoDeshabilitado: number;
  tipoNoIncluido: number;
  sinContrato: number;
}

/**
 * LA VISTA PREVIA: cuántas personas se invitarían con esa selección, y cuántas quedan afuera por cada
 * motivo. Es `motivoDeNoInvitar` aplicado grupo por grupo, así que coincide con lo que hace el lanzamiento.
 */
export function resumenDeInvitables(p: PoblacionPorTipo, seleccion: string[], deshabilitados: string[]): ResumenDeInvitables {
  const r: ResumenDeInvitables = { invitar: 0, tipoDeshabilitado: 0, tipoNoIncluido: 0, sinContrato: 0 };
  const sumar = (tipoContratoId: string | null, personas: number) => {
    const motivo = motivoDeNoInvitar({ tipoContratoId, seleccion, deshabilitados });
    if (!motivo) r.invitar += personas;
    else if (motivo === "tipo_deshabilitado") r.tipoDeshabilitado += personas;
    else if (motivo === "tipo_no_incluido") r.tipoNoIncluido += personas;
    else r.sinContrato += personas;
  };
  for (const t of p.porTipo) sumar(t.id, t.personas);
  sumar(null, p.sinContrato);
  return r;
}

/* ─────────────────────────── Fechas ─────────────────────────── */

export interface Tramo {
  desde: string;
  hasta: string;
}

/** La ventana de una campaña, con año: «del 1/11/2026 al 30/4/2027». */
export type VentanaDeCampania = Tramo;

const diaDeSemana = (iso: string): number => diaDeSemanaDe(iso);

/**
 * Cuántos días cuenta un tramo: corridos, o de lunes a viernes cuando la configuración no usa días
 * corridos. Es la misma cuenta que `contarDias` del server (sin descontar feriados), para que la suma
 * de la propuesta dé lo mismo que van a descontar las vacaciones que se crean.
 */
export function contarDiasTramo(t: Tramo, diasCorridos: boolean): number {
  const total = diasEntre(t.desde, t.hasta);
  if (diasCorridos || total <= 0) return total;
  let n = 0;
  for (let i = 0; i < total; i++) {
    const d = diaDeSemana(sumarDias(t.desde, i));
    if (d !== 0 && d !== 6) n++;
  }
  return n;
}

/** El último día de un tramo que empieza en `desde` y tiene `dias` días (corridos o hábiles). */
export function hastaParaDias(desde: string, dias: number, diasCorridos: boolean): string {
  if (dias <= 0) return desde;
  if (diasCorridos) return sumarDias(desde, dias - 1);
  let cuenta = 0;
  let d = desde;
  for (let guarda = 0; guarda < 800; guarda++) {
    const dow = diaDeSemana(d);
    if (dow !== 0 && dow !== 6) cuenta++;
    if (cuenta >= dias) return d;
    d = sumarDias(d, 1);
  }
  return d;
}

/**
 * LA VENTANA DE LA TEMPORADA, CON AÑO: la que está en curso o, si ya terminó, la próxima. La ventana
 * anual es «MM-DD» sin año (1/11 → 30/4); una campaña lanzada el 15/9/2026 es para la del 1/11/2026 al
 * 30/4/2027, y una lanzada el 15/1/2027, para la que ya empezó (termina el 30/4/2027).
 */
export function ventanaDeLaTemporada(hoy: string, tramo: TramoDeVentana): VentanaDeCampania {
  const anio = Number(hoy.slice(0, 4));
  for (const a of [anio - 1, anio, anio + 1]) {
    const t = temporadaConVentana(`${a}-01-01`, tramo);
    if (t.hasta >= hoy) return t;
  }
  return temporadaConVentana(`${anio + 1}-01-01`, tramo);
}

/** Hasta cuándo puede elegir: `hoy` + el plazo. */
export const fechaLimite = (hoy: string, plazoDias: number): string => sumarDias(hoy, plazoDias);

/** El primer día en que pueden empezar unas vacaciones avisadas hoy (lo que ASIGNA la empresa). */
export const primerInicioPosible = (hoy: string, avisoDias: number): string => sumarDias(hoy, avisoDias);

/**
 * EL PRIMER DÍA QUE PUEDE PROPONER LA PERSONA (23/11/2026, regla del usuario): mañana. El aviso de `avisoMinimoDias`
 * no corre para lo que elige ella —«la aprobación no tiene que ser 30 días antes»—: corre sólo cuando vence el plazo
 * y la empresa le asigna las fechas (`validarOtorgamiento` con `porLaEmpresa`).
 * Con la anticipación de la persona prendida (06/12/2026, `anticipacionDeLaPersona`), `hoy` + esos días.
 */
export const primerInicioPropuesto = (hoy: string, anticipacionDias = 0): string => sumarDias(hoy, Math.max(1, Math.round(Number(anticipacionDias) || 0)));

/* ─────────────────────────── Alertas de plazo ─────────────────────────── */

export interface Alerta {
  nivel: "error" | "aviso";
  codigo: string;
  mensaje: string;
}

/**
 * LO QUE CONVIENE SABER ANTES DE LANZAR. La cuenta que importa es la del peor caso: alguien que no elige
 * hasta la fecha límite, la empresa le asigna ese día y recién ahí corre el aviso. Si ese inicio (más los
 * días a otorgar) se pasa del fin de la ventana, la campaña no llega a otorgar en término.
 *
 * `diasMasLargo`: los días del que más tiene para gozar (si se sabe), para medir también el fin del tramo.
 */
export function alertasDeLanzamiento(o: { hoy: string; plazoDias: number; avisoDias: number; ventana: VentanaDeCampania; diasMasLargo?: number }): Alerta[] {
  const alertas: Alerta[] = [];
  const { hoy, plazoDias, avisoDias, ventana } = o;
  if (!esISO(ventana.desde) || !esISO(ventana.hasta) || ventana.hasta < ventana.desde) {
    return [{ nivel: "error", codigo: "ventana_invalida", mensaje: "La ventana de goce no es válida: revisá Configuración › Vacaciones › Ventana anual." }];
  }
  if (ventana.hasta < hoy) {
    return [{ nivel: "error", codigo: "ventana_terminada", mensaje: `La ventana de goce terminó el ${fechaCorta(ventana.hasta)}.` }];
  }
  const limite = fechaLimite(hoy, plazoDias);
  const dias = Math.max(1, o.diasMasLargo || 1);
  const inicioTardio = primerInicioPosible(limite, avisoDias) > ventana.desde ? primerInicioPosible(limite, avisoDias) : ventana.desde;
  const finTardio = sumarDias(inicioTardio, dias - 1);
  // El último día para lanzar y que el peor caso (asignar al vencer + aviso + los días) termine dentro de la ventana.
  const ultimoLanzamiento = sumarDias(ventana.hasta, -(dias - 1) - avisoDias - plazoDias);

  if (inicioTardio > ventana.hasta || finTardio > ventana.hasta) {
    alertas.push({
      nivel: "error",
      codigo: "no_llega",
      mensaje:
        `Quien no elija hasta el ${fechaCorta(limite)} recibiría el aviso ese día y no podría empezar antes del ${fechaCorta(inicioTardio)}` +
        (finTardio > ventana.hasta && inicioTardio <= ventana.hasta ? ` (con ${dias} días terminaría el ${fechaCorta(finTardio)})` : "") +
        `: la ventana cierra el ${fechaCorta(ventana.hasta)}. ` +
        (ultimoLanzamiento >= hoy ? `Lanzala a más tardar el ${fechaCorta(ultimoLanzamiento)} o acortá el plazo para elegir.` : "Acortá el plazo para elegir o el aviso no alcanza: ya es tarde para esta ventana."),
    });
  } else if (diasHasta(hoy, ultimoLanzamiento) <= 7) {
    alertas.push({ nivel: "aviso", codigo: "justo", mensaje: `Queda poco margen: el último día para lanzarla y otorgar en término es el ${fechaCorta(ultimoLanzamiento)}.` });
  }

  // Lo que elige la persona no espera el aviso (23/11/2026): ya no hay un «primer inicio» recortado para todos.
  return alertas;
}

/* ─────────────────────────── Validaciones ─────────────────────────── */

/**
 * LA PROPUESTA DE LA PERSONA: uno o más tramos.
 *  · Cada tramo dentro de la ventana de la campaña (y de la suya, si su área o proyecto tiene otra).
 *  · Ninguno empieza antes de mañana. El aviso de `avisoDias` NO rige acá (23/11/2026): lo eligió la persona, y la
 *    aprobación no tiene que llegar con esa anticipación. El aviso es para lo que asigna la empresa.
 *  · Cada tramo empieza en uno de los días de inicio de la campaña (`diasDeInicio`; vacío = cualquier día).
 *  · Los tramos no se pisan. Al fraccionar (fraccionar es un acuerdo: proponerlo la persona y aprobarlo la
 *    empresa es ese acuerdo), EN ORDEN DE FECHA cada tramo lleva al menos `minPorTramo` días o, si quedan menos,
 *    todos los que quedan: sólo el último puede ser más corto. Con menos de `minPorTramo` días en total no se
 *    fracciona: van seguidos, en un solo tramo (23/11/2026).
 *  · NO HACE FALTA ELEGIR TODOS LOS DÍAS (28/11/2026, pedido del usuario: «no es una obligación»): se pueden
 *    proponer algunos y el resto queda en el saldo. Lo que no se puede es pasarse (`sobran`). Como lo elegido
 *    puede ser una parte, el mínimo por tramo rige también con un solo tramo (es fraccionar igual).
 * `erroresDePropuesta` los devuelve con código y tramo; `validarPropuesta`, sólo los mensajes (vacío = está bien).
 */
export type CodigoErrorPropuesta = "sin_tramos" | "fechas" | "ventana" | "ventana_persona" | "ya_empezo" | "anticipacion" | "dia_inicio" | "no_fraccionar" | "minimo" | "resto_junto" | "modulo" | "se_pisan" | "faltan" | "sobran";

/**
 * Un error de la propuesta, con a qué tramo apunta (24/11/2026): el calendario de la app muestra, mientras se
 * elige un tramo, sólo los errores de ese tramo. Los de la propuesta entera (`faltan`, `sobran`, `sin_tramos`)
 * no traen tramo.
 */
export interface ErrorPropuesta {
  codigo: CodigoErrorPropuesta;
  /** Índice (en `tramos`) del tramo al que apunta. */
  tramo?: number;
  /** Varios tramos: los dos que se pisan, o todos cuando no se puede fraccionar. */
  tramos?: number[];
  mensaje: string;
}

export interface PropuestaAValidar {
  tramos: Tramo[];
  diasDisponibles: number;
  ventana: VentanaDeCampania;
  ventanaPersona?: VentanaEfectiva | null;
  hoy: string;
  /** Ya no se usa para la propuesta (ver arriba); queda para no romper a quien lo manda. */
  avisoDias?: number;
  minPorTramo: number;
  diasCorridos: boolean;
  diasDeInicio?: number[] | null;
  /** Los feriados (YYYY-MM-DD): un día de inicio feriado corre el inicio al día hábil siguiente (`puedeEmpezar`). */
  feriados?: Iterable<string> | null;
  /** Días de anticipación para lo que elige la persona (0 o nada = desde mañana): ver `anticipacionDeLaPersona`. */
  anticipacionDias?: number;
}

export function erroresDePropuesta(o: PropuestaAValidar): ErrorPropuesta[] {
  const errores: ErrorPropuesta[] = [];
  const tramos = o.tramos || [];
  if (tramos.length === 0) return [{ codigo: "sin_tramos", mensaje: "Elegí al menos un tramo." }];
  const anticipacion = Math.max(0, Math.round(Number(o.anticipacionDias) || 0));
  const desdeMinimo = primerInicioPropuesto(o.hoy, anticipacion);
  const diasDeInicio = normalizarDiasDeInicio(o.diasDeInicio);
  const feriados = comoSet(o.feriados);

  tramos.forEach((t, i) => {
    const n = tramos.length > 1 ? ` ${i + 1}` : "";
    if (!esISO(t.desde) || !esISO(t.hasta) || t.hasta < t.desde) {
      errores.push({ codigo: "fechas", tramo: i, mensaje: `El tramo${n} no tiene fechas válidas.` });
      return;
    }
    if (t.desde < o.ventana.desde || t.hasta > o.ventana.hasta) errores.push({ codigo: "ventana", tramo: i, mensaje: `El tramo${n} se sale de la ventana (${fechaCorta(o.ventana.desde)} al ${fechaCorta(o.ventana.hasta)}).` });
    else if (o.ventanaPersona && !rangoPermitido(t.desde, t.hasta, o.ventanaPersona)) errores.push({ codigo: "ventana_persona", tramo: i, mensaje: `El tramo${n} se sale de tu ventana de goce (${textoDeVentana(o.ventanaPersona)}).` });
    if (t.desde < desdeMinimo)
      errores.push(
        anticipacion > 1 && t.desde > o.hoy
          ? { codigo: "anticipacion", tramo: i, mensaje: `El tramo${n} empieza el ${fechaCorta(t.desde)}: las vacaciones se piden con al menos ${anticipacion} días de anticipación, así que puede empezar desde el ${fechaCorta(desdeMinimo)}.` }
          : { codigo: "ya_empezo", tramo: i, mensaje: `El tramo${n} ya empezó o empieza hoy: puede empezar desde el ${fechaCorta(desdeMinimo)}.` },
      );
    if (!puedeEmpezar(t.desde, diasDeInicio, feriados))
      errores.push({
        codigo: "dia_inicio",
        tramo: i,
        mensaje:
          feriados.has(t.desde) && diasDeInicio.includes(diaDeSemana(t.desde))
            ? `El tramo${n} empieza el ${fechaCorta(t.desde)}, que es feriado: tiene que empezar el día hábil siguiente, el ${fechaCorta(siguienteDiaHabil(t.desde, feriados))}.`
            : `El tramo${n} empieza un ${DIAS_DE_LA_SEMANA[diaDeSemana(t.desde)]}: las vacaciones pueden empezar sólo ${textoDiasDeInicio(diasDeInicio)}.${feriados.size ? ` ${textoSiCaeFeriado(diasDeInicio)}` : ""}`,
      });
  });

  // Fraccionar: en orden de fecha, cada tramo con el mínimo (en módulos de ese largo, desde el 09/12/2026) o, si quedan menos, con todos los que quedan. Rige
  // también con un solo tramo, porque no hace falta elegir todos los días (28/11/2026).
  const unoSolo = tramos.length === 1;
  if (tramos.length >= 1) {
    if (!unoSolo && o.diasDisponibles < o.minPorTramo) {
      errores.push({ codigo: "no_fraccionar", tramos: tramos.map((_, i) => i), mensaje: `Con ${o.diasDisponibles} día(s) no se puede fraccionar: van todos seguidos, en un solo tramo (cada tramo tiene que tener al menos ${o.minPorTramo}).` });
    } else {
      const enOrden = tramos.map((t, i) => ({ t, i })).filter(({ t }) => esISO(t.desde) && esISO(t.hasta) && t.hasta >= t.desde).sort((a, b) => a.t.desde.localeCompare(b.t.desde));
      let quedan = o.diasDisponibles;
      for (const { t, i } of enOrden) {
        const dias = contarDiasTramo(t, o.diasCorridos);
        const minimo = Math.min(o.minPorTramo, Math.max(0, quedan));
        if (dias < minimo) {
          errores.push(
            minimo === o.minPorTramo
              ? { codigo: "minimo", tramo: i, mensaje: unoSolo ? `Tus vacaciones tienen ${dias} día(s): cada tramo tiene que tener al menos ${o.minPorTramo}.` : `El tramo ${i + 1} tiene menos de ${o.minPorTramo} días: al fraccionar, cada parte tiene que tener al menos ${o.minPorTramo} (sólo la última puede ser más corta, si quedan menos).` }
              : { codigo: "resto_junto", tramo: i, mensaje: unoSolo ? `Tus vacaciones tienen ${dias} día(s) y tenés ${quedan}: con menos de ${o.minPorTramo} van todos juntos.` : `El tramo ${i + 1} tiene ${dias} día(s) y quedan ${quedan}: con menos de ${o.minPorTramo} van todos juntos, en el último tramo.` },
          );
        } else if (o.minPorTramo > 0 && dias < quedan && dias % o.minPorTramo !== 0) {
          // EN MÓDULOS (09/12/2026, pedido del usuario): cada tramo es de `minPorTramo` días justos (o varios módulos
          // seguidos), salvo que lleve todos los que quedan. 9 de 14 no: deja 5 sueltos.
          const n = tramos.length > 1 ? ` ${i + 1}` : "";
          errores.push({ codigo: "modulo", tramo: i, mensaje: `El tramo${n} tiene ${dias} días: los tramos van de a ${o.minPorTramo} días (${o.minPorTramo}, ${o.minPorTramo * 2}, …) o con todos los que quedan (${quedan}).` });
        }
        quedan -= dias;
      }
    }
  }

  for (let i = 0; i < tramos.length; i++) for (let j = i + 1; j < tramos.length; j++) if (sePisan(tramos[i], tramos[j])) errores.push({ codigo: "se_pisan", tramos: [i, j], mensaje: `Los tramos ${i + 1} y ${j + 1} se pisan.` });

  const suma = tramos.reduce((s, t) => s + (esISO(t.desde) && esISO(t.hasta) ? contarDiasTramo(t, o.diasCorridos) : 0), 0);
  // Menos que los disponibles está bien (28/11/2026): el resto queda en el saldo. «faltan» ya no se devuelve.
  if (suma > o.diasDisponibles) errores.push({ codigo: "sobran", mensaje: `Te pasaste por ${suma - o.diasDisponibles} día(s): tenés ${o.diasDisponibles}.` });
  return errores;
}

/** Los mensajes de `erroresDePropuesta`, en castellano; vacío = está bien. Es lo que valida el server. */
export function validarPropuesta(o: PropuestaAValidar): string[] {
  return erroresDePropuesta(o).map((e) => e.mensaje);
}

/** Los errores que apuntan a un tramo: para mostrarlos donde se está eligiendo ese tramo. */
export const erroresDelTramo = (errores: ErrorPropuesta[], i: number): ErrorPropuesta[] => errores.filter((e) => e.tramo === i || !!e.tramos?.includes(i));

/**
 * CUÁNTOS DÍAS TIENE QUE TENER, COMO MÍNIMO, EL TRAMO QUE EMPIEZA EN `desde`, dados los otros tramos ya elegidos
 * (la misma cuenta que `erroresDePropuesta`, para avisarlo en el calendario antes de confirmar): en orden de
 * fecha, el mínimo configurado o, si antes de él ya se repartió casi todo, los que quedan. También para el
 * PRIMER tramo, aunque todavía no haya otro (pedido del usuario, 24/11/2026: con 21 días no se elige uno solo):
 * con el mínimo tomado, el resto se divide o va junto. 0 sólo sin fecha de inicio.
 */
export function minimoDelTramo(o: { desde: string; otros: Tramo[]; diasDisponibles: number; minPorTramo: number; diasCorridos: boolean }): number {
  const otros = (o.otros || []).filter((t) => esISO(t.desde) && esISO(t.hasta) && t.hasta >= t.desde);
  if (!esISO(o.desde)) return 0;
  if (o.diasDisponibles < o.minPorTramo) return Math.max(0, o.diasDisponibles);
  const antes = otros.filter((t) => t.desde < o.desde).reduce((s, t) => s + contarDiasTramo(t, o.diasCorridos), 0);
  return Math.min(o.minPorTramo, Math.max(0, o.diasDisponibles - antes));
}

/**
 * AL OTORGAR: el goce tiene que estar dentro de la ventana. El aviso de `avisoDias` sólo cuando las fechas las
 * ASIGNA la empresa (`porLaEmpresa`: venció el plazo para elegir): el aviso por escrito sale hoy y tiene que
 * llegar. Lo que propuso la persona se aprueba aunque falten menos días (regla del usuario, 23/11/2026); sólo no
 * puede haber empezado. Devuelve los errores; vacío = se puede otorgar.
 */
export function validarOtorgamiento(o: { hoy: string; desde: string; hasta: string; avisoDias: number; ventana: VentanaDeCampania; porLaEmpresa: boolean }): string[] {
  const errores: string[] = [];
  const faltan = diasHasta(o.hoy, o.desde);
  if (!o.porLaEmpresa && !(faltan >= 0)) errores.push(`Empezaba el ${fechaCorta(o.desde)} y ya pasó: hay que proponer otras fechas.`);
  if (o.porLaEmpresa && !(faltan >= o.avisoDias)) errores.push(`El aviso no llega: empieza el ${fechaCorta(o.desde)} y hay que avisar con ${o.avisoDias} días (hoy faltan ${Math.max(0, faltan || 0)}). Mové el inicio al ${fechaCorta(primerInicioPosible(o.hoy, o.avisoDias))} o después.`);
  if (o.hasta > o.ventana.hasta) errores.push(`Termina el ${fechaCorta(o.hasta)}, después del cierre de la ventana (${fechaCorta(o.ventana.hasta)}).`);
  if (o.desde < o.ventana.desde) errores.push(`Empieza el ${fechaCorta(o.desde)}, antes de que abra la ventana (${fechaCorta(o.ventana.desde)}).`);
  return errores;
}

/* ─────────────────────────── Lo que asigna la empresa ─────────────────────────── */

/**
 * EL TRAMO ÚNICO QUE SUGIERE EL SISTEMA para quien no eligió: el primero, desde `desdeMinimo` (hoy +
 * aviso), que entra entero en la ventana (la de la campaña y la de la persona) y no toca ningún día
 * bloqueado (topes de solapamiento del área, otras vacaciones). Continuo siempre: la empresa no
 * fracciona sin acuerdo. `null` si no entra en ningún lado.
 */
export function sugerirTramoUnico(o: { dias: number; ventana: VentanaDeCampania; desdeMinimo: string; diasCorridos: boolean; ventanaPersona?: VentanaEfectiva | null; bloqueadas?: Iterable<string>; diasDeInicio?: number[] | null; feriados?: Iterable<string> | null }): Tramo | null {
  if (!(o.dias > 0)) return null;
  const bloqueadas = new Set(o.bloqueadas || []);
  const feriados = comoSet(o.feriados);
  let desde = o.desdeMinimo > o.ventana.desde ? o.desdeMinimo : o.ventana.desde;
  for (let guarda = 0; guarda < 400 && desde <= o.ventana.hasta; guarda++, desde = sumarDias(desde, 1)) {
    // Con días hábiles, el tramo arranca un día hábil: empezar un sábado «regala» el fin de semana.
    if (!o.diasCorridos && [0, 6].includes(diaDeSemana(desde))) continue;
    // Empieza en uno de los días de inicio de la campaña, como lo que elige la persona.
    if (!puedeEmpezar(desde, o.diasDeInicio, feriados)) continue;
    const hasta = hastaParaDias(desde, o.dias, o.diasCorridos);
    if (hasta > o.ventana.hasta) return null;
    if (o.ventanaPersona && !rangoPermitido(desde, hasta, o.ventanaPersona)) continue;
    let libre = true;
    for (let i = 0, total = diasEntre(desde, hasta); i < total; i++) {
      if (bloqueadas.has(sumarDias(desde, i))) {
        libre = false;
        break;
      }
    }
    if (libre) return { desde, hasta };
  }
  return null;
}

/* ─────────────────────────── Estados ─────────────────────────── */

export type EstadoInvitacion =
  | "pendiente_de_invitar"
  | "invitado"
  | "acuso_recibo"
  | "propuso_fechas"
  | "rechazada"
  | "aprobado_notificado"
  | "vencido_sin_definir"
  | "asignado_por_empresa_notificado"
  /** Ya no le quedan días de ese año (los tomó por otra vía): no hay nada que otorgar. */
  | "sin_dias_pendientes"
  /** Se la sacó de la campaña al cambiar los tipos de contrato (23/11/2026): no elige acá ni se le asigna. */
  | "retirada";

/** Lo que se muestra: el estado guardado, o «en curso» / «gozado» cuando las vacaciones otorgadas ya empezaron. */
export type EstadoVisible = EstadoInvitacion | "en_curso" | "gozado";

export const ETIQUETA_ESTADO: Record<EstadoVisible, string> = {
  pendiente_de_invitar: "Sin invitar",
  invitado: "Invitado",
  acuso_recibo: "Acusó recibo",
  propuso_fechas: "Propuso fechas",
  rechazada: "Propuesta rechazada",
  aprobado_notificado: "Otorgadas y notificadas",
  vencido_sin_definir: "Venció sin elegir",
  asignado_por_empresa_notificado: "Asignadas por la empresa",
  sin_dias_pendientes: "Sin días pendientes",
  retirada: "Fuera de la campaña",
  en_curso: "De vacaciones",
  gozado: "Gozadas",
};

/** Los estados en que la persona todavía puede elegir (y en que la tarjeta de la app está viva). */
export const PUEDE_PROPONER: EstadoInvitacion[] = ["invitado", "acuso_recibo", "rechazada"];
/** Los estados ya otorgados: hubo aviso por escrito. */
export const OTORGADOS: EstadoInvitacion[] = ["aprobado_notificado", "asignado_por_empresa_notificado"];
/** Los que ya no deben nada: otorgados con aviso, o sin días que otorgar. La campaña cierra sólo si todos están acá. */
export const RESUELTOS: EstadoInvitacion[] = [...OTORGADOS, "sin_dias_pendientes", "retirada"];

/** «En curso» o «gozado» según las fechas otorgadas; si no, el estado guardado. */
export function estadoVisible(estado: EstadoInvitacion, otorgados: Tramo[], hoy: string): EstadoVisible {
  if (!OTORGADOS.includes(estado) || otorgados.length === 0) return estado;
  const inicio = otorgados.reduce((m, t) => (t.desde < m ? t.desde : m), otorgados[0].desde);
  const fin = otorgados.reduce((m, t) => (t.hasta > m ? t.hasta : m), otorgados[0].hasta);
  if (hoy > fin) return "gozado";
  if (hoy >= inicio) return "en_curso";
  return estado;
}

/**
 * LAS ALERTAS DE SEGUIMIENTO DE UNA PERSONA: no acusó recibo, la fecha límite está por vencer, o lo que
 * propuso empieza pronto y todavía no se aprobó. El aviso de `avisoDias` no se mide acá: lo propuesto por la
 * persona no lo necesita (23/11/2026).
 */
export function alertasDeInvitacion(o: { estado: EstadoInvitacion; fechaLimite: string; acuseInvitacionAt?: string | Date | null; invitadoAt?: string | Date | null; tramos?: Tramo[]; hoy: string; avisoDias: number }): Alerta[] {
  const alertas: Alerta[] = [];
  const faltan = diasHasta(o.hoy, o.fechaLimite);
  if (PUEDE_PROPONER.includes(o.estado)) {
    if (!o.acuseInvitacionAt && o.invitadoAt) alertas.push({ nivel: "aviso", codigo: "sin_acuse", mensaje: "No acusó recibo de la invitación." });
    if (faltan >= 0 && faltan <= 2) alertas.push({ nivel: "aviso", codigo: "limite_por_vencer", mensaje: faltan === 0 ? "La fecha límite vence hoy." : `La fecha límite vence en ${faltan} día(s).` });
  }
  if (o.estado === "propuso_fechas" && o.tramos?.length) {
    const inicio = o.tramos.reduce((m, t) => (t.desde < m ? t.desde : m), o.tramos[0].desde);
    const faltan = diasHasta(o.hoy, inicio);
    if (faltan < 0) alertas.push({ nivel: "error", codigo: "empezo_sin_aprobar", mensaje: `Lo propuesto empezaba el ${fechaCorta(inicio)} y no se aprobó: tiene que proponer otras fechas.` });
    else if (faltan <= 7) alertas.push({ nivel: "aviso", codigo: "empieza_pronto", mensaje: `Lo propuesto empieza el ${fechaCorta(inicio)} (${faltan === 0 ? "hoy" : `en ${faltan} día(s)`}) y todavía no está aprobado.` });
  }
  return alertas;
}

/* ─────────────────────────── Turnos para elegir, por antigüedad ─────────────────────────── */

/**
 * QUIÉN ELIGE PRIMERO (23/11/2026). Una regla de solapamiento puede ordenar la elección de las personas que alcanza
 * (las del mismo rol, en su ámbito) por ANTIGÜEDAD: la más antigua elige primero, pero con un turno de
 * `diasPorTurno` días para no frenar a las demás.
 *  · El turno de la persona en el lugar k (desde 0) empieza en `base + k × diasPorTurno`. `base` es el día en que
 *    se armaron los turnos (el lanzamiento, o el día en que se prendió el orden en una campaña que ya corría).
 *  · Se le abre antes si todas las que tiene adelante ya eligieron (o ya no pueden elegir).
 *  · Si no elige en su turno no pierde nada salvo la prioridad: puede elegir hasta la fecha límite, como todas.
 *  · Si el turno empezaría después de la fecha límite, se recorta a la fecha límite (`recortado`) y el tablero
 *    lo avisa: el grupo es largo para el plazo.
 */
export interface TurnoDeEleccion {
  /** La regla de solapamiento y su ámbito (proyecto × área): un grupo. */
  grupo: string;
  reglaId: string;
  regla: string;
  /** Su lugar en el grupo (desde 1) y cuántas son. */
  orden: number;
  de: number;
  base: string;
  diasPorTurno: number;
  /** Desde qué día puede elegir aunque las de adelante no hayan elegido. */
  desde: string;
  /** Las invitaciones que tiene adelante. */
  delante: string[];
  recortado: boolean;
}

export interface MiembroDelTurno {
  invitacionId: string;
  nombre: string;
  /** Días de antigüedad (más = más antigua). */
  antiguedadDias: number;
  /** Fecha de ingreso, para desempatar (la más vieja primero). */
  ingreso?: string | null;
}

/** De la más antigua a la más nueva; a igual antigüedad, la de ingreso más viejo y después por nombre. */
export function ordenarPorAntiguedad<T extends MiembroDelTurno>(miembros: T[]): T[] {
  return [...miembros].sort((a, b) => b.antiguedadDias - a.antiguedadDias || String(a.ingreso || "9999").localeCompare(String(b.ingreso || "9999")) || a.nombre.localeCompare(b.nombre, "es"));
}

/** Los turnos de un grupo: uno por persona, en orden de antigüedad. Un grupo de una sola persona no tiene turnos. */
export function armarTurnos(o: { grupo: string; reglaId: string; regla: string; miembros: MiembroDelTurno[]; base: string; diasPorTurno: number; fechaLimite: string }): Map<string, TurnoDeEleccion> {
  const out = new Map<string, TurnoDeEleccion>();
  if (o.miembros.length < 2) return out;
  const orden = ordenarPorAntiguedad(o.miembros);
  const paso = Math.max(1, Math.round(o.diasPorTurno || 1));
  orden.forEach((m, k) => {
    const calculado = sumarDias(o.base, k * paso);
    const recortado = !!o.fechaLimite && calculado > o.fechaLimite;
    out.set(m.invitacionId, {
      grupo: o.grupo,
      reglaId: o.reglaId,
      regla: o.regla,
      orden: k + 1,
      de: orden.length,
      base: o.base,
      diasPorTurno: paso,
      desde: recortado ? o.fechaLimite : calculado,
      delante: orden.slice(0, k).map((x) => x.invitacionId),
      recortado,
    });
  });
  return out;
}

export interface EstadoDelTurno {
  abierto: boolean;
  /** Desde cuándo puede elegir sin esperar (el más tardío de sus turnos); null si no tiene turnos. */
  desde: string | null;
  /** Cuántas de las que tiene adelante todavía no eligieron. */
  esperando: number;
  orden: number | null;
  de: number | null;
  regla: string | null;
}

/**
 * ¿Ya puede elegir? Con varios grupos (varias reglas), tiene que estar abierto en todos. `yaEligio`: si la
 * invitación de adelante ya no está esperando para elegir (propuso, se le otorgó, venció…).
 */
export function estadoDelTurno(turnos: TurnoDeEleccion[] | null | undefined, hoy: string, yaEligio: (invitacionId: string) => boolean): EstadoDelTurno {
  const lista = turnos || [];
  if (lista.length === 0) return { abierto: true, desde: null, esperando: 0, orden: null, de: null, regla: null };
  let abierto = true;
  let esperando = 0;
  let peor: TurnoDeEleccion = lista[0];
  for (const t of lista) {
    const faltan = t.delante.filter((id) => !yaEligio(id)).length;
    const abiertoAca = hoy >= t.desde || faltan === 0;
    if (!abiertoAca) abierto = false;
    esperando = Math.max(esperando, abiertoAca ? 0 : faltan);
    if (t.desde > peor.desde) peor = t;
  }
  return { abierto, desde: peor.desde, esperando, orden: peor.orden, de: peor.de, regla: peor.regla };
}
