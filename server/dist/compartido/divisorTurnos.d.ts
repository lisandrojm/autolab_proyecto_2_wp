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
/**
 * Paso al repartir y al arrastrar: horas en punto (pedido del usuario, 04/12/2026: «números redondos y más
 * simples»). 14 h en 3 = 08–13, 13–17, 17–22, no 08–12:40.
 */
export declare const PASO_MINUTOS = 60;
/** Lo mínimo que dura un turno al arrastrar. */
export declare const MINIMO_MINUTOS = 60;
export declare const aHora: (m: number) => string;
export interface Ventana {
    /** Minutos desde las 00:00 en que abre. */
    inicio: number;
    /** Cuántos minutos está abierta (puede cruzar la medianoche). */
    largo: number;
}
/** La ventana de la sede; null sin horario cargado. 24 hs = 06:00 → 06:00. */
export declare function ventanaDeSede(horario: HorarioSede | null | undefined): Ventana | null;
/** Cortes de `n` turnos lo más parejos posible, en horas en punto, que se pisan `pisada` minutos. [] si la pisada no deja avanzar. */
export declare function cortesIguales(largo: number, n: number, pisada: number, inicio?: number): number[];
export interface Tramo {
    desde: string;
    hasta: string;
}
/** Los tramos (HH:mm) de unos cortes en la ventana. */
export declare function tramosDeCortes(v: Ventana, cortes: number[], pisada: number): Tramo[];
/** Mueve el corte `i` (≥ 1) a `minuto`, redondeado y sin dejar un turno de menos de MINIMO_MINUTOS. */
export declare function moverCorte(cortes: number[], i: number, minuto: number, largo: number, inicio?: number): number[];
export interface GrupoDelDivisor {
    /** Días (0 = domingo … 6) de este reparto. */
    dias: number[];
    /** El turno de cada tramo (id del catálogo), en orden. */
    shiftIds: string[];
    cortes: number[];
    pisada: number;
    modo: "iguales" | "medida";
}
type Turno = {
    _id: string;
    name?: string;
    startTime?: string;
    endTime?: string;
    days?: number[];
    horariosPorSede?: unknown;
};
/**
 * El estado inicial a partir de lo que el proyecto ya tiene en esa sede: por cada día, los turnos tildados
 * que se trabajan ese día con su horario; los días con lo mismo forman un grupo. Sin turnos (o con turnos que
 * no entran en la ventana), un grupo con los días de la sede repartido en `porDefecto` turnos iguales.
 */
export declare function estadoInicial(v: Ventana, diasSede: number[], turnosTildados: Turno[], proyecto: {
    metadata?: {
        horariosPorSede?: unknown;
        sedeIds?: unknown;
        sedeId?: unknown;
    } | null;
}, sedeId: number, genericos: string[], porDefecto?: number): GrupoDelDivisor[];
/** Pone `dias` en el grupo `i` y los saca de los demás (un día está en un solo grupo). Borra los grupos vacíos. */
export declare function asignarDias(grupos: GrupoDelDivisor[], i: number, dias: number[]): {
    grupos: GrupoDelDivisor[];
    activo: number;
};
/** Copia el reparto del grupo `i` a `dia` como un grupo nuevo (sacando ese día de donde estaba). */
export declare function copiarADia(grupos: GrupoDelDivisor[], i: number, dia: number): {
    grupos: GrupoDelDivisor[];
    activo: number;
};
/** Problemas que impiden aplicar (textos para mostrar). */
export declare function erroresDelReparto(grupos: GrupoDelDivisor[]): string[];
export interface ResultadoDelReparto {
    /** Los turnos que quedan tildados en la etiqueta (sin los de sistema: eso lo resuelve quien llama). */
    shiftIds: string[];
    /** Las filas de cada turno para `fijarGruposEnSede` (null = sigue al catálogo, sin override). */
    filasPorTurno: Map<string, {
        startTime: string;
        endTime: string;
        dias?: number[];
    }[] | null>;
}
/**
 * Lo que se guarda: por turno, una fila por grupo en que aparece, con sus días. Si la semana que resulta es
 * igual a la del catálogo en esa sede, null (no se guarda override). Si el turno está en un solo grupo cuyos
 * días son los mismos que los del turno en el catálogo, la fila va sin días.
 */
export declare function resultadoDelReparto(v: Ventana, grupos: GrupoDelDivisor[], turnos: Turno[], sedeId: number): ResultadoDelReparto;
export {};
