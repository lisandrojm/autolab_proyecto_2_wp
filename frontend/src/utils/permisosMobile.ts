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
 * Tiene que coincidir con `server/src/utils/permisosMobile.ts`.
 *
 * Tres reglas reemplazan a todos los chequeos por NOMBRE de rol que había desparramados por acá:
 *
 *   · Entra a la app quien tenga CUALQUIERA de estos permisos. No hay un permiso aparte de «acceso»:
 *     tener una tarjeta ES el acceso.
 *   · Entra a la plataforma quien tenga cualquier permiso que no sea de esta familia.
 *   · «Es coordinador» = puede cargar novedades. Era lo único que el rol Coordinador hacía de más que
 *     valga la pena preguntar.
 */
/*
  NOVEDADES SON DOS COSAS DISTINTAS, y por eso dos permisos: el coordinador CARGA las novedades de su
  gente; el supervisor no carga nada, SIGUE cómo vienen cumpliendo sus coordinadores. La clave de
  «cargar» es la de siempre, así los roles existentes no cambian.
*/
export const MOBILE_ACTIVITY_LOGS = "mobile_activity_logs:view"; // Cargar novedades
export const MOBILE_ACTIVITY_COMPLIANCE = "mobile_activity_compliance:view"; // Seguimiento de novedades
export const MOBILE_TEAMS = "mobile_teams:view"; // Mis equipos
export const MOBILE_ORDERS = "mobile_orders:view"; // Pedidos
export const MOBILE_VACATIONS = "mobile_vacations:view"; // Vacaciones
// La CLAVE sigue diciendo `users` porque renombrarla es migrar los roles de todos los tenants; lo
// que se ve es «Contratación», que es lo que la tarjeta hace: pedir un alta, no administrar gente.
export const MOBILE_USERS = "mobile_users:view"; // Contratación (solicitudes de alta)
/** Plantillas de equipo: una pestaña más de Contratación para contratar a un equipo fijo de una vez. */
export const MOBILE_HIRING_TEMPLATES = "mobile_hiring_templates:view";
export const MOBILE_REGISTRO = "mobile_registro:view"; // Registro: link de registro y registrados
/**
 * APROBACIONES (15/11/2026): lo que la gente de su equipo pide y espera su aprobación. Arranca con las
 * vacaciones (supervisor → coordinador → admin); después entran los pedidos. «Vacaciones» es otra cosa:
 * las propias.
 */
export const MOBILE_APPROVALS = "mobile_approvals:view";
/** Vencimientos (03/12/2026): tarjeta de Contratos con los contratos de su gente que vencen o vencieron. Antes iba con Contratación. */
export const MOBILE_VENCIMIENTOS = "mobile_vencimientos:view";
/**
 * Pruebas por vencer (06/12/2026, permiso propio a pedido del usuario: «que esté en Permisos todo lo que existe en
 * mobile»). Antes la tarjeta la decidía sólo el server (módulo prendido y algo para mostrar, o ser Admin); ahora
 * además hace falta el permiso. Lo que cada uno ve adentro lo sigue decidiendo el server (`alcancePorVencer`).
 */
export const MOBILE_PRUEBAS = "mobile_pruebas:view";

/**
 * En el orden en que se muestran, tanto en el editor de roles como en la ficha del usuario.
 *
 * `grupo` es el tema de la tarjeta en el editor (una acción nueva se suma como otra línea de su grupo)
 * y `ayuda` dice para quién es, que es lo que hace falta saber al tildar.
 *
 * `dentroDe` dice que esa acción no abre una pantalla propia sino una PESTAÑA de la del permiso
 * padre. El editor la dibuja indentada debajo, para que se lea dónde va a aparecer. No la subordina:
 * se puede tildar sola —el Coordinador tiene Cumplimiento y no carga novedades— y en ese caso la
 * pantalla se abre mostrando únicamente esa pestaña.
 */
export const MOBILE_ITEMS = [
  { permiso: MOBILE_ACTIVITY_LOGS, label: "Novedades", grupo: "Novedades", ayuda: "La tarjeta Novedades, en la pestaña Historial: carga la asistencia de las personas de sus áreas y turnos. Es del supervisor." },
  // Ya no es una tarjeta propia del móvil: es la otra pestaña de Novedades, por eso va `dentroDe`.
  { permiso: MOBILE_ACTIVITY_COMPLIANCE, label: "Cumplimiento", grupo: "Novedades", dentroDe: MOBILE_ACTIVITY_LOGS, ayuda: "Agrega a Novedades la pestaña Cumplimiento: quién envió las suyas y a quién le falta. Es del coordinador. Se puede dar solo: quien no carga novedades entra y ve únicamente esta pestaña." },
  { permiso: MOBILE_TEAMS, label: "Equipos", grupo: "Equipos", ayuda: "Agrega «Equipos» a la app (en la barra de abajo y como tarjeta del inicio): las áreas y turnos que tiene a cargo, con su gente. Lo llevan las dos plantillas que trabajan con equipo, Supervisor y Coordinador." },
  { permiso: MOBILE_USERS, label: "Solicitud de contratación", grupo: "Contratos", ayuda: "La tarjeta Solicitud de contratación de Contratos: pedir altas de personal. «Mis contratos» no lleva permiso: la ven todos." },
  // No es una tarjeta propia: es otra pestaña de Contratación, por eso va `dentroDe`.
  { permiso: MOBILE_HIRING_TEMPLATES, label: "Equipos (plantillas)", grupo: "Contratos", dentroDe: MOBILE_USERS, ayuda: "Agrega a Solicitud de contratación la pestaña Equipos (plantillas de equipo): equipos fijos de personas con sus valores, que se contratan todos juntos (una solicitud por persona, iguales a las del alta individual)." },
  { permiso: MOBILE_VENCIMIENTOS, label: "Renovaciones", grupo: "Contratos", ayuda: "La tarjeta Renovaciones de Contratos: los contratos de su gente que vencen o ya vencieron, para renovarlos o dejarlos vencer. El coordinador renueva directo (arma una solicitud: hace falta también Solicitud de contratación); el supervisor le pide la renovación al coordinador, que la completa desde Aprobaciones." },
  { permiso: MOBILE_REGISTRO, label: "Registro", grupo: "Registro", ayuda: "La tarjeta Registro del inicio: compartir el link para que la gente se registre (vence según lo configurado en Usuarios → Link y se renueva solo) y ver, sin editar, quiénes se registraron." },
  { permiso: MOBILE_ORDERS, label: "Pedidos", grupo: "Personal", ayuda: "Sus propios pedidos." },
  { permiso: MOBILE_VACATIONS, label: "Vacaciones", grupo: "Personal", ayuda: "Sus propias vacaciones." },
  { permiso: MOBILE_PRUEBAS, label: "Pruebas por vencer", grupo: "Contratos", ayuda: "La tarjeta Pruebas por vencer del inicio: los contratos a prueba de su gente que terminan la prueba, para decir si sigue o no sigue. El supervisor ve todo su proyecto; el coordinador, sus áreas y turnos; el Admin, además, las tareas de baja. Sólo aparece con el módulo prendido y algo para mostrar." },
  { permiso: MOBILE_APPROVALS, label: "Aprobaciones", grupo: "Aprobaciones", ayuda: "Aprobar las vacaciones de su gente. El supervisor aprueba lo de su área y turno; el coordinador, lo que ya aprobó el supervisor (y ve lo que el supervisor todavía no aprobó, para pedírselo). Después la aprueba el admin." },
];

export const MOBILE_GRUPOS = [...new Set(MOBILE_ITEMS.map((i) => i.grupo))];

export const MOBILE_PERMISSIONS = MOBILE_ITEMS.map((i) => i.permiso);

/**
 * CAPACIDADES: para qué se puede elegir a alguien, no qué pantallas ve.
 *
 * La jerarquía del proyecto no se puede deducir de lo que cada uno ve: Supervisor y Coordinador miran
 * las mismas cuatro tarjetas de la app y sin embargo uno aprueba lo que hace el otro. Preguntar
 * «¿puede coordinar un área?» por las tarjetas devolvía que sí para los dos.
 *
 * Tiene que coincidir con `server/src/utils/permisosMobile.ts`.
 */
export const PROJECT_SUPERVISOR = "project_supervisor:eligible";
export const PROJECT_COORDINATOR = "project_coordinator:eligible";

export const CAPACIDAD_ITEMS = [
  { permiso: PROJECT_SUPERVISOR, label: "Coordinador del Proyecto" },
  { permiso: PROJECT_COORDINATOR, label: "Supervisa áreas y turnos" },
];

export const CAPACIDAD_PERMISSIONS = CAPACIDAD_ITEMS.map((i) => i.permiso);

/**
 * PLANTILLAS DEL EDITOR DE ROLES: un punto de partida, no un rol cerrado.
 *
 * Aplicar una reemplaza lo de App Mobile y Proyectos por lo recomendado y deja intacto lo de
 * Plataforma; después se ajusta tildando. Son los mismos permisos con que nacen los roles de sistema
 * (`server/src/utils/permisosMobile.ts`): si se cambia uno, se cambia el otro.
 */
export const PLANTILLAS_ROL = [
  { nombre: "Colaborador", descripcion: "Carga lo suyo: pedidos y vacaciones.", permisos: [MOBILE_ORDERS, MOBILE_VACATIONS] },
  { nombre: "Supervisor", descripcion: "Supervisa áreas y turnos, carga las novedades de su gente y aprueba sus vacaciones.", permisos: [MOBILE_ACTIVITY_LOGS, MOBILE_TEAMS, MOBILE_USERS, MOBILE_VENCIMIENTOS, MOBILE_PRUEBAS, MOBILE_HIRING_TEMPLATES, MOBILE_REGISTRO, MOBILE_ORDERS, MOBILE_VACATIONS, MOBILE_APPROVALS, PROJECT_COORDINATOR] },
  { nombre: "Coordinador", descripcion: "Coordina a los supervisores: sigue su cumplimiento, pide altas y aprueba lo que ellos aprobaron.", permisos: [MOBILE_ACTIVITY_COMPLIANCE, MOBILE_TEAMS, MOBILE_USERS, MOBILE_VENCIMIENTOS, MOBILE_PRUEBAS, MOBILE_HIRING_TEMPLATES, MOBILE_REGISTRO, MOBILE_APPROVALS, PROJECT_SUPERVISOR] },
];

/**
 * Combinaciones que se pueden guardar pero no van a funcionar como uno espera. Se AVISAN, no se
 * bloquean: puede haber un motivo (un rol a medio armar, alguien que todavía no tiene equipo).
 */
export const avisosDeRol = (permisos: string[]): string[] => {
  const p = new Set(permisos);
  const avisos: string[] = [];
  if (p.has(MOBILE_ACTIVITY_LOGS) && !p.has(PROJECT_COORDINATOR)) avisos.push("«Novedades» sin «Supervisa áreas y turnos»: no va a tener áreas ni turnos donde cargarlas.");
  if (p.has(PROJECT_COORDINATOR) && !p.has(MOBILE_ACTIVITY_LOGS)) avisos.push("«Supervisa áreas y turnos» sin «Novedades»: puede quedar a cargo de turnos pero no va a poder cargar sus novedades, y aparecerán vencidas.");
  if (p.has(MOBILE_ACTIVITY_COMPLIANCE) && !p.has(PROJECT_SUPERVISOR)) avisos.push("«Cumplimiento» sin «Coordinador del Proyecto»: no va a tener supervisores que seguir.");
  if (p.has(MOBILE_TEAMS) && !p.has(PROJECT_COORDINATOR) && !p.has(PROJECT_SUPERVISOR)) avisos.push("«Equipos» sin «Supervisa áreas y turnos» ni «Coordinador del Proyecto»: la pantalla va a estar vacía.");
  return avisos;
};


export const esPermisoMobile = (permiso: string): boolean => permiso.startsWith("mobile_");

/** Supervisor del Proyecto y Coordina áreas y turnos: el poder dentro del equipo, no una pantalla. */
export const esCapacidad = (permiso: string): boolean => permiso.endsWith(":eligible");

/**
 * Lo que abre la plataforma: todo lo que no es del móvil NI una capacidad (incluye el comodín y los
 * de SuperAdmin).
 *
 * Las capacidades no dan acceso a ningún lado: dicen si alguien supervisa coordinadores o coordina
 * colaboradores. Contarlas como plataforma hacía que un rol de campo con «Supervisor del Proyecto»
 * sumara «1 permiso» de Plataforma y que el login le ofreciera entrar a la web.
 */
export const esPermisoPlataforma = (permiso: string): boolean => !esPermisoMobile(permiso) && !esCapacidad(permiso);

/** Los permisos de una persona son la UNIÓN de los de sus roles. Mismo criterio que el login. */
export const permisosDeRoles = (roles: Array<{ permissions?: string[] }> | undefined | null): Set<string> => new Set((roles || []).flatMap((r) => r?.permissions || []));

/** Atajo del caso que más se pregunta: ¿carga las novedades de su equipo? */
export const cargaNovedades = (roles: Array<{ permissions?: string[] }> | undefined | null): boolean => permisosDeRoles(roles).has(MOBILE_ACTIVITY_LOGS);

/**
 * Quién puede recibir un área y un turno a cargo.
 *
 * Reemplaza al viejo «¿carga novedades?»: esa pregunta también la contestaba que sí el Supervisor, y
 * por eso cualquiera aparecía como candidato a coordinador.
 */
export const coordinaAreas = (roles: Array<{ permissions?: string[] }> | undefined | null): boolean => permisosDeRoles(roles).has(PROJECT_COORDINATOR);
