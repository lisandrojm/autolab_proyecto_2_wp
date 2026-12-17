import axios from "./axiosConfig";
import type { ConfigEscalera, SugerenciaEscalera } from "@compartido/escaleraContratacion";

/**
 * ESCALERA DE CONTRATACIÓN (29/11/2026): qué plazo sugerir para el próximo contrato según la antigüedad. La regla
 * está en `@compartido/escaleraContratacion` (la misma en el server y en la vista previa); acá sólo se habla con
 * `/escalera-contratacion`.
 */

export interface TipoParaLaEscalera {
  id: string;
  nombre: string;
  activo: boolean;
  esTiempoIndeterminado: boolean;
  tramite: string | null;
  /** Es un plazo fijo con alta temprana: se puede tildar. Aplica sólo si además está tildado. */
  elegible: boolean;
}

/** La sugerencia con lo que la explica: la antigüedad (de ARCA o de WeProdu) y el último plazo. */
export interface SugerenciaConContexto extends SugerenciaEscalera {
  antiguedad: { dias: number; fuente: "arca" | "weprodu" | null; arca: number | null; weprodu: number | null; difieren: boolean; empresa: string; meses: number | null };
  ultimoPlazoMeses: number | null;
  textoAntiguedad: string;
  /** Los nombres del tipo sugerido y de la alternativa. */
  tipoNombre: string;
  alternativaNombre: string;
}

export interface AntiguedadEnLaFicha {
  empresaId: string;
  empresa: string;
  meses: number;
  fuente: "arca" | "weprodu" | null;
  arca: number | null;
  weprodu: number | null;
  difieren: boolean;
  plazoFijoVigente: boolean;
  alerta: string | null;
}

export const escaleraContratacionAPI = {
  async config(): Promise<{ config: ConfigEscalera; tipos: TipoParaLaEscalera[] }> {
    const { data } = await axios.get("/escalera-contratacion/config");
    return data;
  },
  async guardar(config: ConfigEscalera): Promise<ConfigEscalera> {
    const { data } = await axios.put("/escalera-contratacion/config", config);
    return data.config;
  },
  /** `null` si la escalera está apagada o el tipo no entra. */
  async sugerencia(p: { userId: string; empresaId?: string; /** Sin tipo, el server usa el último de la escalera de la persona. */ contratoId?: string; inicio: string; projectId?: string }): Promise<SugerenciaConContexto | null> {
    const { data } = await axios.get("/escalera-contratacion/sugerencia", { params: p });
    return data?.sugerencia ?? null;
  },
  /** ¿Ya trabajó para esta empleadora? (la alerta del tipo «a prueba»). `visible: false` con todo apagado. */
  async antiguedad(p: { userId: string; empresaId: string; inicio: string }): Promise<{ visible: boolean; yaTrabajo: boolean; dias: number; fuente: "arca" | "weprodu" | null; empresa: string }> {
    const { data } = await axios.get("/escalera-contratacion/antiguedad", { params: p });
    return data;
  },
  /** `pruebas`: los contratos «a prueba» con la prueba en curso, hasta qué día (falta en un server viejo). */
  async persona(userId: string): Promise<{ activo: boolean; umbral: number; empresas: AntiguedadEnLaFicha[]; pruebas?: { empresa: string; alta: string; finPrueba: string }[] }> {
    const { data } = await axios.get(`/escalera-contratacion/persona/${userId}`);
    return data;
  },
};
