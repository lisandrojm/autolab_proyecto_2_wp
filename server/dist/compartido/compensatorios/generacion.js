import { diaDeLaSemana, sumarDias } from "./reglas.js";
const str = (v) => (v == null ? "" : String(v));
export const esMotivoCompensatorio = (motivo) => /compensatori/i.test(str(motivo));
export const esEnroqueOCambioDeTurno = (motivo) => /enroque|cambio(s)? de turno|intercambio/i.test(str(motivo));
const PRESENTE = new Set(["present", "late"]);
export function personasDelParte(filas) {
    const trabajaron = new Map();
    const tomaron = new Set();
    const marcar = (id, enroque) => {
        if (!id)
            return;
        const ya = trabajaron.get(id);
        // Si en alguna fila trabajó sin enroque, cuenta como trabajo normal.
        trabajaron.set(id, { enroque: ya ? ya.enroque && enroque : enroque });
    };
    for (const f of filas || []) {
        const id = str(f.employeeId);
        const enroque = esEnroqueOCambioDeTurno(f.absenceReason);
        if (PRESENTE.has(str(f.status)))
            marcar(id, enroque);
        else if (f.status === "compensatory" || (f.status === "absent" && esMotivoCompensatorio(f.absenceReason)))
            tomaron.add(id);
        if (str(f.replacementId))
            marcar(str(f.replacementId), enroque);
    }
    for (const id of trabajaron.keys())
        tomaron.delete(id);
    return { trabajaron, tomaron };
}
export function tipoPorFeriado(tipoFeriado) {
    if (tipoFeriado === "Convencional")
        return "TV_WORKER_DAY";
    if (tipoFeriado === "No laborable" || tipoFeriado === "Feriado Puente")
        return "NON_WORKING_DAY";
    return "HOLIDAY_WORKED";
}
/** Los contratos que dicen cómo trabaja (sin los de franco, que dicen que ese día es franco). */
const delEsquema = (contratos) => contratos.filter((c) => !c.esFrancoTrabajado);
/** ¿Tiene ese día un contrato de un tipo «Es franco trabajado»? Por días sueltos, sólo en los días marcados. */
export function francoPorContrato(fecha, contratos) {
    return contratos.some((c) => c.esFrancoTrabajado && (c.fechasTrabajadas.length === 0 || c.fechasTrabajadas.includes(fecha)));
}
/** ¿Es franco para esta persona? Sólo con contratos de esquema fijo y días cargados, y ninguno con ese día. */
export function esFranco(fecha, todos) {
    const contratos = delEsquema(todos);
    if (!contratos.length)
        return false;
    if (contratos.some((c) => c.rotativo || c.fechasTrabajadas.length > 0 || c.diasSemana.length === 0))
        return false;
    const dow = diaDeLaSemana(fecha);
    return contratos.every((c) => !c.diasSemana.includes(dow));
}
/** La semana (lunes a domingo) de una fecha: [lunes, domingo]. */
export function semanaDe(fecha) {
    const dow = diaDeLaSemana(fecha); // domingo = 0
    const lunes = sumarDias(fecha, dow === 0 ? -6 : 1 - dow);
    return [lunes, sumarDias(lunes, 6)];
}
/** La rotación de una persona, si se puede calcular: todos rotativos, con días cargados y «días por semana». */
export function rotacionDe(todos) {
    const contratos = delEsquema(todos);
    if (!contratos.length)
        return null;
    if (contratos.some((c) => !c.rotativo || c.fechasTrabajadas.length > 0 || c.diasSemana.length === 0 || !(Number(c.diasPorSemana) > 0)))
        return null;
    return { dias: new Set(contratos.flatMap((c) => c.diasSemana)), porSemana: Math.max(...contratos.map((c) => Number(c.diasPorSemana))) };
}
/**
 * ¿Es franco para un ROTATIVO? `trabajadosEnLaSemana`: las fechas de esa semana (lunes a domingo) en que figura
 * trabajando en los partes del proyecto, sin las de enroque; incluye `fecha`.
 */
export function esFrancoRotativo(fecha, contratos, trabajadosEnLaSemana) {
    const rot = rotacionDe(contratos);
    if (!rot)
        return false;
    if (!rot.dias.has(diaDeLaSemana(fecha)))
        return true;
    const [lunes, domingo] = semanaDe(fecha);
    const enLaRotacion = [...new Set([...trabajadosEnLaSemana, fecha])].filter((f) => f >= lunes && f <= domingo && rot.dias.has(diaDeLaSemana(f))).sort();
    return enLaRotacion.indexOf(fecha) >= rot.porSemana;
}
/**
 * Lo que genera haber trabajado `fecha`: feriado primero (un solo compensatorio por día), si no franco.
 * `trabajadosEnLaSemana` sólo hace falta para los rotativos (ver `esFrancoRotativo`).
 */
export function queGenera(fecha, feriado, contratos, enroque, config, trabajadosEnLaSemana = []) {
    if (feriado && config.tiposDeFeriadoQueGeneran.includes(feriado.tipo) && config.diasPorFeriado > 0)
        return { tipo: tipoPorFeriado(feriado.tipo), cantidad: config.diasPorFeriado, feriado };
    if (!enroque && config.generaPorFranco && config.diasPorFranco > 0 && (francoPorContrato(fecha, contratos) || esFranco(fecha, contratos) || esFrancoRotativo(fecha, contratos, trabajadosEnLaSemana)))
        return { tipo: "REST_DAY_WORKED", cantidad: config.diasPorFranco, feriado: null };
    return null;
}
