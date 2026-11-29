import { Types } from "mongoose";
/** Una combinación área × turno de la persona en un proyecto, con quién la supervisa y quién coordina el proyecto. */
export interface EquipoDeLaPersona {
    proyecto: string;
    area: string;
    /**
     * La sede de la fila del área («La corte»), como en el equipo del proyecto: la fila sin sede se nombra con la sede
     * principal del proyecto. "" si no hay sede que nombrar.
     */
    sede: string;
    /** El área tiene varias sedes y la persona no está en ninguna (en el equipo: «falta sede»). */
    faltaSede?: boolean;
    turno: string;
    /** «06:00 - 12:00», o "" si el turno no tiene horario. */
    horario: string;
    supervisores: string[];
    coordinador: string;
}
/**
 * ÁREA, TURNO, SUPERVISOR Y COORDINADOR DE CADA PERSONA (29/11/2026, pedido del usuario para el tablero de la
 * campaña de goce). Es la misma regla que `cadenaDeAprobacion` (quién aprueba sus vacaciones), en bloque:
 *   · Por cada proyecto donde tiene un contrato VIGENTE HOY, su área/turno sale de sus contratos vigentes
 *     (`filaSegunContratos`, como Equipos y contratos por vencer).
 *   · Supervisores: los de `coordinatorAssignments` del proyecto con la misma combinación área × turno × sede.
 *   · Coordinador: el responsable del proyecto (`metadata.responsableId`, el id de FRAME = `User.metadata.id`).
 * A diferencia de la cadena, acá se muestra también a la persona si es la supervisora de su propia área: es para
 * ver quién está a cargo, no para decidir quién aprueba.
 *
 * Por el peso (la latencia contra Atlas es de bytes): de `users_&_projects` viajan sólo los contratos vigentes y
 * sólo los campos de área (se filtran en la base, por el índice proyecto + persona); de los proyectos, sólo las
 * filas del equipo de estas personas.
 */
export declare function equipoDeLasPersonas(tid: Types.ObjectId, userIds: string[], hoy?: string): Promise<Map<string, EquipoDeLaPersona[]>>;
