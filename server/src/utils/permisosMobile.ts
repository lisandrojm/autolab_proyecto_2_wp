import { Types } from "mongoose";
import { Role } from "../models/Role.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * LOS PERMISOS DE LA APP MOBILE, EN UN SOLO LUGAR
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Un permiso por tarjeta de la pantalla de inicio del móvil. Antes esto eran DOS roles cerrados
 * —Mobile-Colaborador y Mobile-Coordinador— y lo que cada uno mostraba estaba escrito en el código de
 * la app: no había manera de decir «este rol ve Pedidos pero no Vacaciones». Ahora se tildan de a uno
 * en Usuarios → Roles, igual que los de la plataforma.
 *
 * Dos reglas que reemplazan a todos los chequeos por NOMBRE de rol que había desparramados:
 *
 *   · Entra a la app quien tenga CUALQUIERA de estos permisos. No hay un permiso aparte de «acceso»:
 *     tener una tarjeta ES el acceso.
 *   · Entra a la plataforma quien tenga cualquier permiso que no sea de esta familia.
 *
 * Y una tercera, la que más se busca: «es coordinador» = puede cargar novedades. Era lo único que el
 * rol Coordinador hacía de más que valga la pena preguntar.
 */
/*
  NOVEDADES SON DOS COSAS DISTINTAS, y por eso dos permisos.

  El coordinador CARGA las novedades de su gente. El supervisor no carga nada: SIGUE cómo vienen
  cumpliendo sus coordinadores, en el calendario de cumplimiento. Con un solo tilde no había forma de
  darle a uno sin darle al otro. La clave de «cargar» es la de siempre, así los roles existentes no cambian.
*/
export const MOBILE_ACTIVITY_LOGS = "mobile_activity_logs:view"; // Cargar novedades (coordinador)
export const MOBILE_ACTIVITY_COMPLIANCE = "mobile_activity_compliance:view"; // Seguimiento de novedades (supervisor)
export const MOBILE_TEAMS = "mobile_teams:view"; // Mis equipos
export const MOBILE_ORDERS = "mobile_orders:view"; // Pedidos
export const MOBILE_VACATIONS = "mobile_vacations:view"; // Vacaciones
export const MOBILE_USERS = "mobile_users:view"; // Contratación (solicitudes de alta)
/** Plantillas de equipo: pestaña de Contratación para contratar a un equipo fijo de una vez. */
export const MOBILE_HIRING_TEMPLATES = "mobile_hiring_templates:view";
/** Registro: generar el link de registro (7 días, se renueva solo) y ver, sin editar, quiénes se registraron. */
export const MOBILE_REGISTRO = "mobile_registro:view";
/** Aprobaciones (15/11/2026): aprobar las vacaciones de su gente (supervisor → coordinador → admin); después, los pedidos. */
export const MOBILE_APPROVALS = "mobile_approvals:view";
/** Vencimientos (03/12/2026): los contratos de su gente que vencen o vencieron, para renovarlos o dejarlos vencer. Antes iba con Contratación. */
export const MOBILE_VENCIMIENTOS = "mobile_vencimientos:view";
/**
 * Pruebas por vencer (06/12/2026, permiso propio a pedido del usuario: «que esté en Permisos todo lo que existe en
 * mobile»). Antes la tarjeta la decidía sólo el server (módulo prendido y algo para mostrar, o ser Admin); ahora
 * además hace falta el permiso. Lo que cada uno ve adentro lo sigue decidiendo el server (`alcancePorVencer`).
 */
export const MOBILE_PRUEBAS = "mobile_pruebas:view";

export const ALL_MOBILE_PERMISSIONS = [MOBILE_ACTIVITY_LOGS, MOBILE_ACTIVITY_COMPLIANCE, MOBILE_TEAMS, MOBILE_ORDERS, MOBILE_VACATIONS, MOBILE_USERS, MOBILE_HIRING_TEMPLATES, MOBILE_REGISTRO, MOBILE_APPROVALS, MOBILE_VENCIMIENTOS, MOBILE_PRUEBAS];

/** Lo que veía un Colaborador: sus pedidos y sus vacaciones. Es el piso de cualquier alta. */
export const MOBILE_BASE_PERMISSIONS = [MOBILE_ORDERS, MOBILE_VACATIONS];

/**
 * ═══════════════════════════════════════════════════════════════════════
 * CAPACIDADES: PARA QUÉ SE PUEDE ELEGIR A ALGUIEN
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Los permisos de arriba dicen QUÉ PANTALLAS ve una persona. Estos dos dicen otra cosa: para qué se
 * la puede elegir. No destapan nada, y por eso van en su propio grupo en el editor de roles.
 *
 * Hacen falta porque la jerarquía del proyecto no se puede deducir de lo que cada uno ve: Supervisor
 * y Coordinador miran las mismas cuatro tarjetas de la app, y sin embargo uno aprueba lo que hace el
 * otro. Preguntar «¿puede coordinar un área?» por las tarjetas devolvía que sí para los dos, y eso
 * rompía la asignación de área y turno: cualquiera aparecía como candidato a coordinador.
 *
 *   Supervisor  — es el responsable del proyecto. Aprueba, controla y desaprueba lo de los coordinadores.
 *   Coordinador — tiene áreas y turnos a cargo, y carga las novedades de su gente.
 *   Colaborador — carga lo suyo.
 *
 * Van en el rol y no en la ficha de la persona: ser responsable de un proyecto ES lo que significa ser
 * Supervisor, no un atributo suelto que se tilda aparte.
 */
export const PROJECT_SUPERVISOR = "project_supervisor:eligible"; // Responsable de Proyecto
export const PROJECT_COORDINATOR = "project_coordinator:eligible"; // Coordina áreas y turnos

export const ALL_CAPACIDADES = [PROJECT_SUPERVISOR, PROJECT_COORDINATOR];

/**
 * Con qué nacen los roles de sistema. Son los mismos que ofrecen las plantillas del editor de roles
 * (`frontend/src/utils/permisosMobile.ts`): si se cambia uno, se cambia el otro.
 *
 * LOS NOMBRES DE LAS CAPACIDADES QUEDARON AL REVÉS DE LOS ROLES, y conviene tenerlo presente:
 *   rol «Supervisor»  → carga las novedades de su gente y tiene áreas y turnos a cargo:
 *                       capacidad «Supervisa áreas y turnos» = `PROJECT_COORDINATOR`.
 *   rol «Coordinador» → responde por el proyecto y sigue a los supervisores:
 *                       capacidad «Coordinador del Proyecto» = `PROJECT_SUPERVISOR`.
 * Las etiquetas de `CAPACIDAD_ITEMS` (frontend) son las que ve la gente y las que mandan.
 */
export const PERMISOS_ROL_SUPERVISOR = [MOBILE_ACTIVITY_LOGS, MOBILE_TEAMS, MOBILE_USERS, MOBILE_VENCIMIENTOS, MOBILE_PRUEBAS, MOBILE_HIRING_TEMPLATES, MOBILE_REGISTRO, MOBILE_ORDERS, MOBILE_VACATIONS, MOBILE_APPROVALS, PROJECT_COORDINATOR];
export const PERMISOS_ROL_COORDINADOR = [MOBILE_ACTIVITY_COMPLIANCE, MOBILE_TEAMS, MOBILE_USERS, MOBILE_VENCIMIENTOS, MOBILE_PRUEBAS, MOBILE_HIRING_TEMPLATES, MOBILE_REGISTRO, MOBILE_APPROVALS, PROJECT_SUPERVISOR];

export const esCapacidad = (permiso: string): boolean => permiso.endsWith(":eligible");

/** Permisos que este cambio retira. Se traducen en `migrateMobileYResponsable`. */
export const LEGACY_MOBILE_COLLABORATOR = "mobile_collaborator:view";
export const LEGACY_MOBILE_COORDINATOR = "mobile_coordinator:view";
/*
  El responsable de proyecto pasó por tres formas: este permiso, después un tilde en la ficha de la
  persona (`User.isProjectResponsible`), y ahora `PROJECT_SUPERVISOR`. Las dos primeras se traducen a
  la tercera en la migración; se conservan acá sólo para poder reconocerlas.
*/
export const LEGACY_PROJECT_RESPONSIBLE = "project_responsible:eligible";

export const esPermisoMobile = (permiso: string): boolean => permiso.startsWith("mobile_");

/**
 * Lo que abre la plataforma: todo lo que no es del móvil NI una capacidad.
 *
 * Las capacidades no dan acceso a ningún lado —dicen si alguien supervisa coordinadores o coordina
 * colaboradores—. Contarlas como plataforma hacía que un rol de campo con «Supervisor del Proyecto»
 * entrara por el selector de portal y se le ofreciera la web.
 */
export const esPermisoPlataforma = (permiso: string): boolean => !esPermisoMobile(permiso) && !esCapacidad(permiso);

/** Los permisos de una persona son la UNIÓN de los de sus roles. Mismo criterio que el login. */
export function permisosDeRoles(roles: Array<{ permissions?: string[] }> | undefined | null): Set<string> {
  return new Set((roles || []).flatMap((r) => r?.permissions || []));
}

/**
 * Resuelve los permisos efectivos a partir de una lista de IDs de rol. Se usa donde sólo se tienen
 * los ids —por ejemplo al validar el PATCH de un usuario contra los roles que vienen en el body—.
 */
export async function permisosDeRolesIds(tenantId: Types.ObjectId | string, roleIds: Array<Types.ObjectId | string>): Promise<Set<string>> {
  if (roleIds.length === 0) return new Set();
  const roles = await Role.find({ tenantId, _id: { $in: roleIds } }).select("permissions").lean();
  return permisosDeRoles(roles as Array<{ permissions?: string[] }>);
}

/** Los ids de los roles del tenant que otorgan un permiso dado. Para filtrar usuarios por permiso. */
export async function rolesConPermiso(tenantId: Types.ObjectId | string, permiso: string): Promise<Types.ObjectId[]> {
  const roles = await Role.find({ tenantId, permissions: permiso }).select("_id").lean();
  return roles.map((r) => r._id as Types.ObjectId);
}
