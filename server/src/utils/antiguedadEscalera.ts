import { antiguedadDe, type RelacionParaAntiguedad } from "./antiguedadArca.js";
import { sumarDias, type MedidaAntiguedad } from "../compartido/escaleraContratacion.js";

/**
 * LA ANTIGÜEDAD PARA LA ESCALERA DE CONTRATACIÓN: con UNA empleadora, a la fecha de INICIO del contrato nuevo.
 *
 * SIEMPRE LAS DOS CUENTAS, Y GANA LA MAYOR (29/11/2026, pedido del usuario). La sincronización con ARCA está
 * incompleta (octubre de 2026 trajo 102 de 157), y quedarse corto es el error caro: se pasa el umbral de 24 meses
 * sin alerta. Se calcula con las relaciones de ARCA y con los contratos de WeProdu de la misma empleadora —con fecha
 * de alta, fusionando los que se solapan—, y se usa la mayor. Se dice de dónde salió y si difieren en más de 30 días.
 *
 * «A la fecha de inicio»: se calcula con «hoy» = el día anterior al inicio. Así la relación en curso (la que vence y
 * se renueva) cuenta entera hasta que empieza la renovación, y lo que arranca el día del inicio o después no cuenta.
 *
 * Puro: las relaciones y los contratos llegan ya filtrados por persona y empleadora.
 */

export interface TramoDeContrato {
  /** "YYYY-MM-DD" */
  alta: string;
  /** "YYYY-MM-DD", o `null` si no tiene fin (sigue abierto). */
  baja: string | null;
}

export interface AntiguedadAlInicio {
  /** Los días que cuentan: la mayor de las dos. */
  dias: number;
  fuente: "arca" | "weprodu" | null;
  /** Lo que da cada una; `null` si esa fuente no tiene nada. */
  arca: number | null;
  weprodu: number | null;
  /** Las dos tienen dato y difieren en más de 30 días. */
  difieren: boolean;
}

/** Más de esto entre ARCA y WeProdu se marca: algo falta de un lado. */
export const DIFERENCIA_QUE_SE_MARCA = 30;

const medir = (relaciones: RelacionParaAntiguedad[], hoy: string, medida: MedidaAntiguedad): number | null => {
  const m = antiguedadDe(relaciones, hoy);
  if (!m) return null;
  return medida === "antiguedadDesdePrimeraAlta" ? m.antiguedadDesdePrimeraAlta.dias : m.diasTrabajados;
};

export function antiguedadAlInicio(a: { relacionesArca: RelacionParaAntiguedad[]; contratos: TramoDeContrato[]; inicio: string; medida: MedidaAntiguedad }): AntiguedadAlInicio {
  const vispera = sumarDias(a.inicio, -1);
  // Lo que empieza el día del inicio o después no es antigüedad: es el contrato nuevo (o uno posterior).
  const previas = a.relacionesArca.filter((r) => r.fechaInicio <= vispera);
  const contratos = a.contratos.filter((c) => c.alta && c.alta <= vispera).map((c): RelacionParaAntiguedad => ({ empleadoraCuit: "weprodu", fechaInicio: c.alta, fechaFin: c.baja }));
  const arca = previas.length ? medir(previas, vispera, a.medida) : null;
  const weprodu = contratos.length ? medir(contratos, vispera, a.medida) : null;
  if (arca === null && weprodu === null) return { dias: 0, fuente: null, arca: null, weprodu: null, difieren: false };
  const fuente: "arca" | "weprodu" = (weprodu ?? -1) > (arca ?? -1) ? "weprodu" : "arca";
  return {
    dias: Math.max(arca ?? 0, weprodu ?? 0),
    fuente,
    arca,
    weprodu,
    difieren: arca !== null && weprodu !== null && Math.abs(arca - weprodu) > DIFERENCIA_QUE_SE_MARCA,
  };
}
