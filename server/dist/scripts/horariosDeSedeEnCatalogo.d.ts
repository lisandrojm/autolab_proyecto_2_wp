import "dotenv/config";
import { type HorarioDeSede } from "../compartido/horarioTurno.js";
/**
 * HORARIO POR SEDE EN EL CATÁLOGO DE TURNOS (04/12/2026).
 *
 * Huidobro es la sede de más de 40 proyectos activos: con el horario sólo por proyecto, cada uno tenía que fijar
 * Mañana 08–16 / Tarde 14–22 a mano. Desde `Shift.horariosPorSede` el turno dice su horario en una sede, y
 * `horarioDelTurno` resuelve proyecto → sede del catálogo → por defecto. Este script carga:
 *
 *   Mañana → Huidobro 08:00–16:00, Tronador 09:00–15:00
 *   Tarde  → Huidobro 14:00–22:00, Tronador 11:00–17:00
 *
 * Sólo toca esas sedes (todas sus filas, si están separadas por días): las demás quedan como están. No toca
 * proyectos (sus overrides siguen ganando) ni contratos.
 *
 * Antes de escribir cuenta, por sede, cuántos proyectos activos pasan a cubrir todo el horario de la sede con
 * este cambio (`huecosDeCobertura`, el mismo cálculo de Configuración por Área), cuántos ya lo cubrían y
 * cuántos siguen con huecos.
 *
 * Idempotente: corrido dos veces, la segunda no encuentra nada que hacer.
 * DRY por defecto: lista los cambios y no escribe. Con `--commit` escribe.
 *
 *   npm run turnos:horarios-de-sede:dry      (base de .env.production, tenant demo-tenant o TENANT_SLUG)
 *   npm run turnos:horarios-de-sede          (con --commit)
 */
export declare const HORARIOS: {
    turno: string;
    sede: string;
    startTime: string;
    endTime: string;
}[];
/**
 * El horario por sede del turno con los `deseados` aplicados (puro). Una sede puede tener VARIAS filas
 * (separadas por días, divisor de turnos): se corrige la hora de cada una y se les dejan sus días. Una sede
 * deseada sin ninguna fila se agrega sin días. Las sedes que no están en `deseados` quedan como estaban.
 * `null` si no cambia nada.
 */
export declare function horariosConLosDeseados(actuales: HorarioDeSede[], deseados: HorarioDeSede[]): HorarioDeSede[] | null;
/**
 * ¿El proyecto cubre todo el horario de la sede con sus turnos, en todas sus filas de esa sede? `null` si no
 * tiene filas con turnos en la sede o la sede no tiene horario cargado.
 */
export declare function cubreLaSede(p: any, sedeId: number, sede: {
    horario: any;
    dias: any;
}, turnos: Map<string, any>): boolean | null;
