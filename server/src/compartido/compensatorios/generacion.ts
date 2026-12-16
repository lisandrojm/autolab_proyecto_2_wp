import { diaDeLaSemana, sumarDias, type TipoMovimiento } from "./reglas.js";

/**
 * BANCO DE COMPENSATORIOS (15/12/2026): qué dice un parte (novedad) sobre el banco de cada persona.
 *
 * GENERA (un lote «por validar») quien TRABAJÓ ese día —presente, tarde, o reemplazando a otro— si:
 *   · el día es feriado de un tipo que genera (Configuración › Feriados + configuración del banco). El 12/08 se
 *     carga como «Convencional»; «No laborable» y «Feriado Puente» cuentan como no laborable trabajado; o
 *   · es su FRANCO: decisión del usuario (15/12), franco = un día que NO está en los días de la semana de su
 *     contrato de esquema FIJO. Contratos por días sueltos o sin días cargados no generan solos: alta manual.
 *   · ROTATIVOS (15/12/2026, decisión del usuario: «por cantidad semanal»): la semana va de lunes a domingo. Si
 *     trabajó más días que sus «días por semana» entre los días de su rotación, los de más (los últimos de la
 *     semana) son franco. Trabajar un día FUERA de la rotación es franco siempre (y no cuenta para el tope).
 *     Los días por enroque o cambio de turno no cuentan. Sin «días por semana» o sin días cargados: alta manual.
 *   · CONTRATO DE FRANCO (16/12/2026, decisión del usuario): con rotativos no se sabe de antemano qué día es
 *     franco, así que el coordinador lo dice al contratar: un contrato de un TIPO marcado «Es franco
 *     trabajado» (p. ej. «Servicios Franco», que además paga ese día con sus propios valores). Si ese día
 *     tiene uno y figura presente, es franco, sin mirar los días de los otros contratos. Esos días no
 *     cuentan para el tope semanal de los rotativos (si no, el mismo día de más daría dos).
 *   Enroques y cambios de turno NO generan por franco (sí si el día es feriado), pedido del usuario.
 *
 * DESCUENTA (decisión del usuario, 15/12) quien figura ausente con motivo «Compensatorio(s)», haya o no solicitud.
 */
export interface FilaDelParte {
  employeeId?: unknown;
  status?: string;
  absenceReason?: string | null;
  replacementId?: unknown;
}

export interface FeriadoDelDia {
  nombre: string;
  tipo: string;
}

export interface ContratoDelDia {
  diasSemana: number[];
  /** Cuántos días de la semana trabaja (1 a 7). Con rotativo, entre los de `diasSemana`. */
  diasPorSemana?: number | null;
  rotativo: boolean;
  fechasTrabajadas: string[];
  /** El tipo de contrato está marcado «Es franco trabajado» (16/12/2026). */
  esFrancoTrabajado?: boolean;
}

export interface ConfigGeneracion {
  tiposDeFeriadoQueGeneran: string[];
  generaPorFranco: boolean;
  diasPorFeriado: number;
  diasPorFranco: number;
}

const str = (v: unknown) => (v == null ? "" : String(v));
export const esMotivoCompensatorio = (motivo: unknown) => /compensatori/i.test(str(motivo));
export const esEnroqueOCambioDeTurno = (motivo: unknown) => /enroque|cambio(s)? de turno|intercambio/i.test(str(motivo));

const PRESENTE = new Set(["present", "late"]);

export interface PersonasDelParte {
  /** Quien trabajó: userId → ¿estaba por un enroque / cambio de turno? */
  trabajaron: Map<string, { enroque: boolean }>;
  /** Quien figura ausente por compensatorio (y no trabajó en ninguna otra fila del mismo parte). */
  tomaron: Set<string>;
}

export function personasDelParte(filas: FilaDelParte[] | null | undefined): PersonasDelParte {
  const trabajaron = new Map<string, { enroque: boolean }>();
  const tomaron = new Set<string>();
  const marcar = (id: string, enroque: boolean) => {
    if (!id) return;
    const ya = trabajaron.get(id);
    // Si en alguna fila trabajó sin enroque, cuenta como trabajo normal.
    trabajaron.set(id, { enroque: ya ? ya.enroque && enroque : enroque });
  };
  for (const f of filas || []) {
    const id = str(f.employeeId);
    const enroque = esEnroqueOCambioDeTurno(f.absenceReason);
    if (PRESENTE.has(str(f.status))) marcar(id, enroque);
    else if (f.status === "compensatory" || (f.status === "absent" && esMotivoCompensatorio(f.absenceReason))) tomaron.add(id);
    if (str(f.replacementId)) marcar(str(f.replacementId), enroque);
  }
  for (const id of trabajaron.keys()) tomaron.delete(id);
  return { trabajaron, tomaron };
}

export function tipoPorFeriado(tipoFeriado: string): TipoMovimiento {
  if (tipoFeriado === "Convencional") return "TV_WORKER_DAY";
  if (tipoFeriado === "No laborable" || tipoFeriado === "Feriado Puente") return "NON_WORKING_DAY";
  return "HOLIDAY_WORKED";
}

/** Los contratos que dicen cómo trabaja (sin los de franco, que dicen que ese día es franco). */
const delEsquema = (contratos: ContratoDelDia[]) => contratos.filter((c) => !c.esFrancoTrabajado);

/** ¿Tiene ese día un contrato de un tipo «Es franco trabajado»? Por días sueltos, sólo en los días marcados. */
export function francoPorContrato(fecha: string, contratos: ContratoDelDia[]): boolean {
  return contratos.some((c) => c.esFrancoTrabajado && (c.fechasTrabajadas.length === 0 || c.fechasTrabajadas.includes(fecha)));
}

/** ¿Es franco para esta persona? Sólo con contratos de esquema fijo y días cargados, y ninguno con ese día. */
export function esFranco(fecha: string, todos: ContratoDelDia[]): boolean {
  const contratos = delEsquema(todos);
  if (!contratos.length) return false;
  if (contratos.some((c) => c.rotativo || c.fechasTrabajadas.length > 0 || c.diasSemana.length === 0)) return false;
  const dow = diaDeLaSemana(fecha);
  return contratos.every((c) => !c.diasSemana.includes(dow));
}

/** La semana (lunes a domingo) de una fecha: [lunes, domingo]. */
export function semanaDe(fecha: string): [string, string] {
  const dow = diaDeLaSemana(fecha); // domingo = 0
  const lunes = sumarDias(fecha, dow === 0 ? -6 : 1 - dow);
  return [lunes, sumarDias(lunes, 6)];
}

/** La rotación de una persona, si se puede calcular: todos rotativos, con días cargados y «días por semana». */
export function rotacionDe(todos: ContratoDelDia[]): { dias: Set<number>; porSemana: number } | null {
  const contratos = delEsquema(todos);
  if (!contratos.length) return null;
  if (contratos.some((c) => !c.rotativo || c.fechasTrabajadas.length > 0 || c.diasSemana.length === 0 || !(Number(c.diasPorSemana) > 0))) return null;
  return { dias: new Set(contratos.flatMap((c) => c.diasSemana)), porSemana: Math.max(...contratos.map((c) => Number(c.diasPorSemana))) };
}

/**
 * ¿Es franco para un ROTATIVO? `trabajadosEnLaSemana`: las fechas de esa semana (lunes a domingo) en que figura
 * trabajando en los partes del proyecto, sin las de enroque; incluye `fecha`.
 */
export function esFrancoRotativo(fecha: string, contratos: ContratoDelDia[], trabajadosEnLaSemana: string[]): boolean {
  const rot = rotacionDe(contratos);
  if (!rot) return false;
  if (!rot.dias.has(diaDeLaSemana(fecha))) return true;
  const [lunes, domingo] = semanaDe(fecha);
  const enLaRotacion = [...new Set([...trabajadosEnLaSemana, fecha])].filter((f) => f >= lunes && f <= domingo && rot.dias.has(diaDeLaSemana(f))).sort();
  return enLaRotacion.indexOf(fecha) >= rot.porSemana;
}

export interface Generacion {
  tipo: TipoMovimiento;
  cantidad: number;
  feriado: FeriadoDelDia | null;
}

/**
 * Lo que genera haber trabajado `fecha`: feriado primero (un solo compensatorio por día), si no franco.
 * `trabajadosEnLaSemana` sólo hace falta para los rotativos (ver `esFrancoRotativo`).
 */
export function queGenera(fecha: string, feriado: FeriadoDelDia | null, contratos: ContratoDelDia[], enroque: boolean, config: ConfigGeneracion, trabajadosEnLaSemana: string[] = []): Generacion | null {
  if (feriado && config.tiposDeFeriadoQueGeneran.includes(feriado.tipo) && config.diasPorFeriado > 0) return { tipo: tipoPorFeriado(feriado.tipo), cantidad: config.diasPorFeriado, feriado };
  if (!enroque && config.generaPorFranco && config.diasPorFranco > 0 && (francoPorContrato(fecha, contratos) || esFranco(fecha, contratos) || esFrancoRotativo(fecha, contratos, trabajadosEnLaSemana))) return { tipo: "REST_DAY_WORKED", cantidad: config.diasPorFranco, feriado: null };
  return null;
}
