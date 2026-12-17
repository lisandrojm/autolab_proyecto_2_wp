import { antiguedadDe } from "./antiguedadArca.js";
import { sumarDias } from "../compartido/escaleraContratacion.js";
/** Más de esto entre ARCA y WeProdu se marca: algo falta de un lado. */
export const DIFERENCIA_QUE_SE_MARCA = 30;
const medir = (relaciones, hoy, medida) => {
    const m = antiguedadDe(relaciones, hoy);
    if (!m)
        return null;
    return medida === "antiguedadDesdePrimeraAlta" ? m.antiguedadDesdePrimeraAlta.dias : m.diasTrabajados;
};
export function antiguedadAlInicio(a) {
    const vispera = sumarDias(a.inicio, -1);
    // Lo que empieza el día del inicio o después no es antigüedad: es el contrato nuevo (o uno posterior).
    const previas = a.relacionesArca.filter((r) => r.fechaInicio <= vispera);
    const contratos = a.contratos.filter((c) => c.alta && c.alta <= vispera).map((c) => ({ empleadoraCuit: "weprodu", fechaInicio: c.alta, fechaFin: c.baja }));
    const arca = previas.length ? medir(previas, vispera, a.medida) : null;
    const weprodu = contratos.length ? medir(contratos, vispera, a.medida) : null;
    if (arca === null && weprodu === null)
        return { dias: 0, fuente: null, arca: null, weprodu: null, difieren: false };
    const fuente = (weprodu ?? -1) > (arca ?? -1) ? "weprodu" : "arca";
    return {
        dias: Math.max(arca ?? 0, weprodu ?? 0),
        fuente,
        arca,
        weprodu,
        difieren: arca !== null && weprodu !== null && Math.abs(arca - weprodu) > DIFERENCIA_QUE_SE_MARCA,
    };
}
