import "dotenv/config";
/**
 * DEL «UN TURNO POR SEDE Y HORARIO» A TURNOS GENÉRICOS CON HORARIO POR PROYECTO (04/12/2026).
 *
 * El catálogo de Demo tenía «Huidobro Mañana» (08–16), «Huidobro Tarde» (14–22), «Tronador Mañana» (09–15)
 * y «Tronador Tarde» (11–17): un turno por sede y horario. Desde `compartido/horarioTurno.ts` cada proyecto
 * fija a qué hora va cada turno en cada sede, así que alcanza con Mañana/Tarde/Noche/Trasnoche. Este script:
 *
 *   1. En cada proyecto que usa uno de los cuatro, lo cambia por el genérico (Mañana / Tarde) en
 *      `areasConfig`, `teamConfig` (asignaciones y el `shiftId` viejo), `coordinatorAssignments` y `turnos`,
 *      y escribe en `metadata.horariosPorSede` el horario del viejo PARA LA SEDE DE ESA FILA. Si el proyecto
 *      ya fija otro horario para (sede, turno), se deja el suyo y se avisa.
 *   2. Borra los cuatro turnos, pero SÓLO si nada más los referencia: contratos (`users_&_projects`), el
 *      espejo en `users`, partes (`requests`), planes de vacaciones, plantillas de equipo, links de registro
 *      y pedidos. Esas referencias no se reescriben acá (los contratos no se tocan; ver decisión 1 del plan:
 *      hora_inicio/hora_fin quedan como están). Si hay alguna, el turno se deja y se lista.
 *   3. Mañana, Tarde, Noche y Trasnoche quedan sin sedes (`sedeIds: []` = valen en todas): el horario de
 *      cada sede lo pone el proyecto.
 *
 * Al final verifica, proyecto activo por proyecto activo, que ninguna fila quede con un turno que ya no vale
 * en su sede (antes / después), y lista aparte los proyectos del cliente La Nación.
 *
 * Idempotente: corrido dos veces, la segunda no encuentra nada que hacer.
 * DRY por defecto: lista los cambios y no escribe. Con `--commit` escribe.
 *
 *   TENANT_SLUG=demo-tenant ./node_modules/.bin/dotenv -e .env.production -- ./node_modules/.bin/tsx src/scripts/turnosGenericosPorSede.ts
 *   ... y con --commit al final para aplicar.
 */
export declare const REEMPLAZOS: {
    viejo: string;
    nuevo: string;
}[];
export declare const GENERICOS: string[];
export interface TurnoViejo {
    id: string;
    nombre: string;
    nuevoId: string;
    nuevoNombre: string;
    startTime: string;
    endTime: string;
}
export interface PlanDelProyecto {
    cambios: string[];
    avisos: string[];
    set: Record<string, unknown> | null;
}
/**
 * Lo que cambia en UN proyecto (puro: recibe el proyecto crudo y devuelve el `$set` y lo que hay que contar).
 * `viejos` por id. Devuelve `set: null` si no hay nada que cambiar.
 */
export declare function planDelProyecto(p: any, viejos: Map<string, TurnoViejo>, nombreArea?: (id: string) => string): PlanDelProyecto;
/** Filas de `areasConfig` con un turno que no vale en su sede, con un catálogo dado (para el antes / después). */
export declare function filasQueNoValen(p: any, turnoPorId: Map<string, {
    name?: string;
    sedeIds?: unknown[];
}>): string[];
