import { diaDeLaSemana } from "./reglas.js";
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
/**
 * Lo que genera haber trabajado `fecha`: feriado primero (un solo compensatorio por día), si no franco.
 */
export function queGenera(fecha, feriado, contratos, enroque, config) {
    if (feriado && config.tiposDeFeriadoQueGeneran.includes(feriado.tipo) && config.diasPorFeriado > 0)
        return { tipo: tipoPorFeriado(feriado.tipo), cantidad: config.diasPorFeriado, feriado };
    if (!enroque && config.generaPorFranco && config.diasPorFranco > 0 && (francoPorContrato(fecha, contratos) || esFranco(fecha, contratos)))
        return { tipo: "REST_DAY_WORKED", cantidad: config.diasPorFranco, feriado: null };
    return null;
}
