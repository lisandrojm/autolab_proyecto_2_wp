import { Types } from 'mongoose';
import { Role } from '../models/Role.js';
import { User } from '../models/User.js';
import { ALL_MOBILE_PERMISSIONS, LEGACY_MOBILE_COLLABORATOR, LEGACY_MOBILE_COORDINATOR, LEGACY_PROJECT_RESPONSIBLE, MOBILE_BASE_PERMISSIONS, MOBILE_ORDERS, PERMISOS_ROL_COORDINADOR, PERMISOS_ROL_SUPERVISOR, PROJECT_COORDINATOR, PROJECT_SUPERVISOR } from '../utils/permisosMobile.js';
/**
 * ═══════════════════════════════════════════════════════════════════════
 * PERMISOS PARA ROL USER - SISTEMA SIMPLIFICADO
 * ═══════════════════════════════════════════════════════════════════════
 *
 * El rol USER no da nada de la plataforma, pero SÍ el piso del móvil: es el rol «por defecto» del
 * tenant y, desde este cambio, es el que reciben los usuarios importados de FRAME y los que entran
 * por el link de registro. Si no trajera los permisos del móvil, esas altas quedarían sin poder
 * abrir la app —que es exactamente para lo que se las da de alta—.
 */
const USER_PERMISSIONS = [...MOBILE_BASE_PERMISSIONS];
/**
 * ═══════════════════════════════════════════════════════════════════════
 * PERMISOS PARA ROL ADMIN - ACCESO COMPLETO
 * ═══════════════════════════════════════════════════════════════════════
 *
 * El rol ADMIN tiene acceso completo a todos los módulos del sistema:
 * - Dashboard, Clientes, Calendario, Tareas, Asistente IA
 * - Roles y Usuarios del Sistema (gestión de accesos)
 * - Creative Suite, Settings
 * - Gestión completa de Campañas, Proyectos, Posts, Briefs, Assets
 * - Módulos de Recursos Humanos (RRHH)
 *
 * NOTA: Tenants es exclusivo para superadmin
 */
const ADMIN_PERMISSIONS = [
    // ──────────── Core Modules ────────────
    'dashboard:view', // Dashboard
    // ──────────── Cliente Context ────────────
    'client:view', // Ver o no Cliente y select de cliente
    // ──────────── Admin GENERAL ────────────
    'admin_clients:view', // Clientes
    'admin_projects:view', // Proyectos
    'admin_sedes:view', // Sedes
    'admin_contracts:view', // Contratos
    'admin_hiring_templates:view', // Plantillas de equipo (generales)
    'admin_orders:view', // Pedidos
    'admin_vacations:view', // Vacaciones
    'admin_compensatorios:view', // Banco de Compensatorios
    'admin_activity_logs:view', // Novedades
    'admin_hr_documents:view', // Documentos RRHH
    // ──────────── Admin USUARIOS ────────────
    'admin_roles:view', // Roles (permisos de la plataforma)
    'admin_roles_empresa:view', // Roles Empresa (los rol_frame: Actor, Animador 2D, …)
    'admin_areas:view', // Areas
    'admin_users:view', // Usuarios
    'admin_users_import:view', // Import WP
    // ──────────── Configuracion ────────────
    'config_orders:view', // Pedidos
    'config_shifts:view', // Turnos
    'config_vacations:view', // Vacaciones
    'config_compensatorios:view', // Compensatorios
    'config_activity_logs:view', // Novedades
    'config_pdf_templates:view', // Plantillas | Pedidos | Vacaciones
    'config_releases:view', // Releases
    'config_holidays:view', // Feriados
    'config_frame_functions:view', // Funciones FRAME
    'config_categorias_sat:view', // Categorías SAT
    'config_bancos:view', // Bancos
    'config_obras_sociales:view', // Obras Sociales
    'config_arca_sucursales:view', // ARCA: sucursales (domicilios de desempeño)
    'config_arca_tablas:view', // ARCA: tablas oficiales (modalidad de contratación / liquidación, tipo de servicio)
    'config_convenios:view', // Convenios de Trabajo
    'config_sindicatos:view', // Sindicatos (a los que se afilia una persona)
    'config_formas_pago:view', // Formas de pago (las que habilita cada tipo de contrato)
    'config_centros_costo:view', // Centros de Costos
    'config_contratos_frame:view', // Contratos FRAME
    'config_empresas:view', // Empresas
    'config_membretes:view', // Empresa/s | Membrete/s y firma
    'config_profile:view', // Mi Perfil
    'config_escaneo_dropbox:view', // Documentos (Dropbox) — configuración del escaneo automático
    'config_afip:view', // AFIP — conexión con el Padrón de AFIP
    /*
      ──────────── App Mobile ────────────
  
      Admin es «acceso completo», así que también entra a la app. Hacía falta decirlo: el servidor deja
      pasar a un Admin por cualquier `requirePermission` (ver `middleware/permissions.ts`), pero el
      front NO lo hace —`hasPermission` sólo bypassea a superadmin— y la app mobile lee los permisos
      crudos justamente para no heredar ese bypass. Estaba parchado a mano y de forma desprolija: el
      seed de arranque le daba `mobile_collaborator:view` al Admin y este archivo no.
    */
    ...ALL_MOBILE_PERMISSIONS,
];
/**
 * Crea un rol si no existe. Si ya existe, no lo toca (ver el comentario de `ensureRole`).
 */
/*
  El nombre se ESCAPA antes de meterlo en el regex.

  Los nombres los escribe una persona desde la pantalla de Roles, y cualquier metacarácter —un punto,
  un paréntesis, una barra vertical— convertiría la búsqueda en otra cosa. Pasó con «Mobile |
  Colaborador»: en una expresión regular esa barra significa "o", así que `^Mobile | Colaborador$` se
  leía como "empieza con Mobile " O "termina con Colaborador", y los tres roles se pisaban entre sí.
*/
const escaparRegex = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/**
 * Crea el rol con `permissions`, `isDefault` e `isSystem` si todavía no existe. Si ya existe, lo deja
 * exactamente como está.
 *
 * Hubo un parámetro `sincronizarPermisos` que le sumaba a Admin, en cada arranque, los permisos que le
 * faltaran, para que recibiera solo los módulos nuevos de la plataforma. Se sacó a propósito: esa misma
 * unión reinyectaba lo que alguien le hubiera destildado a mano, y el cambio se deshacía en el próximo
 * deploy sin avisar. Para los roles de la app ya estaba apagado por ese motivo; ahora vale para todos.
 *
 * El costo es explícito: un permiso nuevo del código NO le llega solo a un Admin que ya existe. Hay que
 * dárselo con un script aditivo, con dry run, como `scripts/otorgarPermisoRolesEmpresa.ts`.
 */
async function ensureRole(tenantId, name, permissions = [], description = '', isDefault = false, isSystem = false) {
    let role = await Role.findOne({ tenantId, name: { $regex: new RegExp(`^${escaparRegex(name)}$`, 'i') } });
    if (!role) {
        console.log(`[RoleInit] Creating ${name} role for tenant: ${tenantId}`);
        role = await Role.create({
            tenantId,
            name,
            description: description || `${name} role`,
            permissions,
            isDefault,
            isSystem,
        });
        console.log(`[RoleInit] ✅ ${name} role created: ${role._id}`);
    }
    /*
      UN ROL QUE YA EXISTE NO SE TOCA: ni sus permisos, ni si es el rol por defecto, ni si es de sistema.
  
      Esto corre en CADA arranque del server, así que cualquier "sincronización" acá es una reversión
      silenciosa de lo que alguien configuró a mano en Usuarios → Roles. Antes pasaba en tres lugares:
      Admin recuperaba los permisos que se le hubieran sacado (la unión), el rol por defecto volvía a
      ser Colaborador aunque se hubiera elegido otro, y la marca de sistema se re-forzaba. Destildar algo
      y verlo volver después de un deploy es exactamente lo que no tiene que pasar.
  
      Los valores de acá son el punto de PARTIDA de un rol nuevo (un tenant recién creado), no un estado
      que se mantiene. Si un permiso NUEVO del código tiene que llegar a roles que ya existen, no se hace
      desde el arranque: se hace con un script aditivo y explícito, como `scripts/otorgarPermisoRolesEmpresa.ts`.
    */
    return role;
}
/**
 * Asegura que un tenant tenga los roles de sistema configurados correctamente
 */
export async function ensureDefaultRoles(tenantId) {
    const tid = new Types.ObjectId(tenantId);
    // ════════ SKIP FOR SUPERADMIN TENANT ════════
    const { Tenant } = await import('../models/Tenant.js');
    const tenant = await Tenant.findById(tid);
    if (tenant?.isSystem || tenant?.slug === 'superadmin') {
        console.log(`[RoleInit] Skipping default roles creation for system tenant: ${tenant?.slug}`);
        // Aún así necesitamos devolver los roles si existen para evitar errores en los callers
        const adminRole = await Role.findOne({ tenantId: tid, name: { $regex: /^Admin$/i } });
        const userRole = await Role.findOne({ tenantId: tid, name: { $regex: /^User$/i } });
        return { adminRole, userRole };
    }
    // 1. Admin (Sistema). Igual que los demás: `ADMIN_PERMISSIONS` es con lo que NACE, no algo que se le
    // vuelva a sumar en cada arranque. Un permiso nuevo para Admins existentes va por script (ver `ensureRole`).
    const adminRole = await ensureRole(tid, 'Admin', ADMIN_PERMISSIONS, 'Administrador - Acceso completo a todos los módulos del sistema', false, true);
    /*
      2, 3 y 4. LOS TRES ROLES DEL MÓVIL, que son los que sí tiene sentido que sean de sistema.
  
      Son los que reciben las altas y los que la gente reconoce por nombre, así que conviene que existan
      siempre y que nadie los borre sin querer. Lo que ven SÍ se edita: son permisos como cualquier otro.
  
      Nacen con lo de las plantillas del editor: el Supervisor tiene áreas y turnos a cargo y CARGA las
      novedades de su gente; el Coordinador responde por el proyecto y SIGUE el cumplimiento de sus
      supervisores. Los permisos se ponen sólo al CREARLOS: después son de quien los edita, y destildar
      algo no se revierte en el próximo arranque (ver `ensureRole`). La única excepción son las dos
      capacidades de Proyectos, que van una por rol (ver `alinearCapacidadesDeRolesDeSistema`).
    */
    await ensureRole(tid, 'Supervisor', PERMISOS_ROL_SUPERVISOR, 'Supervisa áreas y turnos y carga las novedades de su gente', false, true);
    await ensureRole(tid, 'Coordinador', PERMISOS_ROL_COORDINADOR, 'Coordina a los supervisores: sigue su cumplimiento y pide altas', false, true);
    await ensureRole(tid, 'Colaborador', MOBILE_BASE_PERMISSIONS, 'Sus pedidos y sus vacaciones desde la app', true, true);
    /*
      EL ROL «RESPONSABLE DE PROYECTO» YA NO SE CREA, y la migración lo borra.
  
      Existía para marcar quién podía quedar a cargo de un proyecto, y eso pasó a ser un tilde en la
      ficha de la persona: el rol quedó nombrando algo que ya no decide. Ser responsable de un proyecto
      no es un rol —no destapa pantallas—, es un atributo de la persona, y con el tilde alcanza.
    */
    /*
      EL ROL «USER» YA NO SE CREA, y la migración lo borra.
  
      Nombraba una categoría, no un trabajo: todo el mundo es un usuario. El rol POR DEFECTO —el que
      reciben las altas importadas de FRAME y las del link de registro— pasa a ser «Colaborador», que
      dice qué hace esa persona y da exactamente lo mismo que daba User: sus pedidos y sus vacaciones.
  
      `ensureDefaultRoles` devuelve el rol por defecto como `userRole` porque así lo esperan sus
      llamadores; lo que cambió es cuál es, no el contrato de la función.
    */
    const userRole = await Role.findOne({ tenantId: tid, isDefault: true });
    return { adminRole, userRole };
}
/**
 * Actualiza permisos de roles existentes que usan el sistema antiguo (:read) al nuevo (:view)
 */
export async function migrateRolePermissions(tenantId) {
    const tid = new Types.ObjectId(tenantId);
    const PERMISSION_MAPPING = {
        'campaigns:read': 'campaigns:view',
        'posts:read': 'posts:view',
        'projects:read': 'projects:view',
        'assets:read': 'assets:view',
        'clients:read': 'clients:view',
        'roles:view': 'admin_roles:view',
        'areas:view': 'admin_areas:view',
        'users:view': 'admin_users:view',
        'mobile:access': MOBILE_ORDERS,
    };
    const roles = await Role.find({ tenantId: tid });
    for (const role of roles) {
        let needsUpdate = false;
        // 1) Mapear permisos antiguos a nuevos
        let updatedPermissions = role.permissions.map((perm) => {
            if (PERMISSION_MAPPING[perm]) {
                needsUpdate = true;
                return PERMISSION_MAPPING[perm];
            }
            return perm;
        });
        /*
          2) Filtrar: sólo `:view`, `:eligible`, los del móvil y el comodín `*`.
    
          Elimina permisos granulares (:edit, :delete, :create) que ya no se usan. `:eligible` estuvo un
          rato fuera de esta lista —cuando el responsable de proyecto era un tilde en la ficha— y hay que
          tenerlo presente: mientras estuvo afuera, este filtro BORRABA las capacidades en cada arranque,
          justo después de que `ensureDefaultRoles` las agregara. El síntoma era un rol que se "actualiza"
          todas las veces y nunca queda como debe.
        */
        const filteredPermissions = updatedPermissions.filter((perm) => perm === '*' || perm.endsWith(':view') || perm.endsWith(':eligible') || perm.startsWith('mobile_'));
        if (filteredPermissions.length !== updatedPermissions.length) {
            needsUpdate = true;
            updatedPermissions = filteredPermissions;
        }
        // 3) Eliminar duplicados
        const finalPermissions = [...new Set(updatedPermissions)];
        if (finalPermissions.length !== updatedPermissions.length) {
            needsUpdate = true;
        }
        if (needsUpdate) {
            role.permissions = finalPermissions;
            await role.save();
            console.log(`[RoleInit] ♻️ Migrated role ${role.name} permissions for tenant ${tid}`);
        }
    }
}
/**
 * ═══════════════════════════════════════════════════════════════════════
 * MIGRACIÓN: los dos roles Mobile se vuelven permisos, y «responsable» se vuelve del usuario
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Es idempotente y corre en cada arranque, como el resto de las migraciones de este archivo. Hace
 * cuatro cosas, y el orden importa:
 *
 *   1. Marca `isProjectResponsible` en las personas que HOY son elegibles como responsables. Va
 *      primero porque esa elegibilidad se lee de los roles y el paso 2 la borra. El criterio es el
 *      mismo que usaba `GET /users/eligible-responsables`: el permiso, o un rol que diga «responsable».
 *   2. Traduce los permisos cerrados del móvil a los granulares y saca el de elegibilidad.
 *   3. Baja `isSystem` de los dos roles Mobile: dejan de ser intocables y pasan a editarse, renombrarse
 *      o borrarse desde Usuarios → Roles como cualquier otro. NO se borran acá: los permisos viven en
 *      el rol, así que borrarlos dejaría sin app a todos los usuarios importados.
 *   4. Se asegura de que el rol POR DEFECTO del tenant abra la app. Es el que reciben las altas
 *      —import de FRAME y link de registro—, que antes recibían Mobile-Colaborador buscándolo por
 *      nombre con tres expresiones regulares distintas entre sí.
 */
/**
 * Lleva el rol viejo al nombre nuevo, sin dejar a su gente por el camino.
 *
 * Los roles del móvil pasaron de «Mobile-Colaborador» a «Colaborador». Renombrar es lo
 * correcto y no mover usuarios de un rol a otro: apuntan al rol por id, así que el rol con los 1371
 * usuarios adentro sigue siendo el mismo, sólo que ahora se llama distinto.
 *
 * El caso feo es que el nombre nuevo YA exista —porque el seed lo creó antes, o porque alguien lo armó
 * a mano—: ahí no se puede renombrar (el índice único de tenant + nombre lo rechaza) y quedarían dos
 * roles que significan lo mismo, con la gente en el que nadie mira. Entonces se fusionan: los permisos
 * del viejo se suman al nuevo, sus usuarios pasan al nuevo, y el viejo se borra.
 */
async function renombrar(tid, patron, nombreNuevo) {
    const viejo = await Role.findOne({ tenantId: tid, name: { $regex: patron }, $expr: { $ne: ['$name', nombreNuevo] } });
    if (!viejo)
        return;
    const destino = await Role.findOne({ tenantId: tid, name: nombreNuevo });
    if (!destino) {
        const anterior = viejo.name;
        viejo.name = nombreNuevo;
        viejo.isSystem = true;
        await viejo.save();
        console.log(`[RoleInit] ♻️ Rol "${anterior}" renombrado a "${nombreNuevo}" (tenant ${tid})`);
        return;
    }
    // Fusión. Los permisos se UNEN: si alguien le había agregado algo al viejo, no se pierde.
    const faltantes = viejo.permissions.filter((p) => !destino.permissions.includes(p));
    if (faltantes.length > 0) {
        destino.permissions = [...destino.permissions, ...faltantes];
        await destino.save();
    }
    const movidos = await User.updateMany({ tenantId: tid, roles: viejo._id }, { $addToSet: { roles: destino._id } });
    await User.updateMany({ tenantId: tid, roles: viejo._id }, { $pull: { roles: viejo._id } });
    await Role.deleteOne({ _id: viejo._id });
    console.log(`[RoleInit] ♻️ Rol "${viejo.name}" fusionado en "${nombreNuevo}": ${movidos.modifiedCount} usuario/s movido/s (tenant ${tid})`);
}
/**
 * La descripción con la que una versión anterior de esta migración creó el rol puente «Proyectos».
 * Se usa para reconocerlo y borrarlo sin tocar un rol que el tenant haya armado con ese mismo nombre.
 */
const DESCRIPCION_ROL_PUENTE = 'Acceso de escritorio de quien lleva proyectos (reemplaza al viejo rol Responsable de Proyecto)';
/**
 * Borra el rol «Responsable de Proyecto».
 *
 * Marcaba quién podía quedar a cargo de un proyecto, y eso dejó de ser un rol: es un tilde en la ficha
 * de la persona (`isProjectResponsible`), que es lo único que hace falta para que aparezca en el
 * selector de responsable. El paso 1 de esta migración ya se lo puso a todos los que lo tenían, así
 * que para cuando llega acá no queda nada que rescatar del rol.
 *
 * Lo que el rol traía ADEMÁS eran cinco permisos de escritorio, y quien los siga necesitando va a
 * quedarse sin ellos: es a propósito. Eran de un rol que nombraba otra cosa, y si esas personas tienen
 * que ver Clientes o Pedidos, eso se les da con un rol que diga eso.
 */
async function retirarRolResponsable(tid) {
    const aBorrar = await Role.find({
        tenantId: tid,
        $or: [
            { name: { $regex: /^responsable de proyecto$/i } },
            // El rol puente que creó una versión anterior de esta migración, antes de que quedara claro que
            // el tilde del usuario alcanza. Se reconoce por su descripción, no sólo por el nombre.
            { name: 'Proyectos', description: DESCRIPCION_ROL_PUENTE },
        ],
    });
    for (const rol of aBorrar) {
        const { modifiedCount } = await User.updateMany({ tenantId: tid, roles: rol._id }, { $pull: { roles: rol._id } });
        await Role.deleteOne({ _id: rol._id });
        console.log(`[RoleInit] 🗑️ Rol "${rol.name}" eliminado, desasignado de ${modifiedCount} usuario/s (tenant ${tid})`);
    }
}
/**
 * Retira el rol «User»: su gente pasa a «Colaborador», que queda como rol por defecto.
 *
 * «User» nombraba una categoría, no un trabajo —todo el mundo es un usuario— y daba exactamente lo
 * mismo que Colaborador: los pedidos y las vacaciones propias. El rol por defecto importa: es el que
 * reciben las altas importadas de FRAME y las del link de registro.
 *
 * El orden NO es negociable, y por dos motivos. Uno: el índice `{tenantId, isDefault}` es único y
 * parcial, así que hay que sacarle la marca a «User» antes de ponérsela a Colaborador. El otro: esto
 * tiene que correr ANTES de `ensureDefaultRoles`, que es quien marca a Colaborador como por defecto —
 * si «User» todavía la tiene, ese `save()` muere con un duplicate key.
 */
async function retirarRolUser(tid) {
    const colaborador = await Role.findOne({ tenantId: tid, name: { $regex: /^colaborador$/i } });
    if (!colaborador)
        return; // Sin a dónde mover a la gente, no se toca nada.
    const viejo = await Role.findOne({ tenantId: tid, name: { $regex: /^user$/i } });
    if (viejo) {
        const { modifiedCount } = await User.updateMany({ tenantId: tid, roles: viejo._id }, { $addToSet: { roles: colaborador._id } });
        await User.updateMany({ tenantId: tid, roles: viejo._id }, { $pull: { roles: viejo._id } });
        await Role.deleteOne({ _id: viejo._id });
        console.log(`[RoleInit] 🗑️ Rol "User" eliminado; ${modifiedCount} usuario/s pasaron a "Colaborador" (tenant ${tid})`);
    }
    /*
      Colaborador pasa a ser el por defecto SOLO si el tenant no tiene ninguno —que es el caso de la
      migración: al borrar «User» se va con él la marca—.
  
      Antes lo forzaba en cada arranque aunque desde Usuarios → Roles se hubiera elegido otro rol por
      defecto, así que esa elección no sobrevivía a un deploy.
    */
    const hayPorDefecto = await Role.exists({ tenantId: tid, isDefault: true });
    if (!hayPorDefecto) {
        colaborador.isDefault = true;
        await colaborador.save();
        console.log(`[RoleInit] ♻️ "Colaborador" es ahora el rol por defecto: el tenant no tenía ninguno (tenant ${tid})`);
    }
}
export async function migrateMobileYResponsable(tenantId) {
    const tid = new Types.ObjectId(tenantId);
    // El tenant de administración de plataforma sólo tiene el rol Superadmin: no tiene app, ni rol por
    // defecto, ni nada que migrar. Sin esto avisaría en cada arranque de algo que está bien así.
    const { Tenant } = await import('../models/Tenant.js');
    const tenant = await Tenant.findById(tid);
    if (tenant?.isSystem || tenant?.slug === 'superadmin')
        return;
    const roles = await Role.find({ tenantId: tid });
    // ── 1) La elegibilidad de responsable pasa del rol a la persona ──
    const idsElegibles = roles.filter((r) => r.permissions.includes(LEGACY_PROJECT_RESPONSIBLE) || /responsable/i.test(r.name)).map((r) => r._id);
    if (idsElegibles.length > 0) {
        const { modifiedCount } = await User.updateMany({ tenantId: tid, roles: { $in: idsElegibles }, isProjectResponsible: { $ne: true } }, { $set: { isProjectResponsible: true } });
        if (modifiedCount > 0) {
            console.log(`[RoleInit] ♻️ ${modifiedCount} usuario/s marcado/s como Responsable de Proyecto (tenant ${tid})`);
        }
    }
    // ── 2 y 3) Permisos cerrados → granulares; los roles Mobile dejan de ser de sistema ──
    const esRolMobile = /^mobile[ _-]*(colaborador|coordinador)$/i;
    for (const role of roles) {
        const permisos = new Set(role.permissions);
        if (permisos.delete(LEGACY_MOBILE_COLLABORATOR)) {
            MOBILE_BASE_PERMISSIONS.forEach((p) => permisos.add(p));
        }
        if (permisos.delete(LEGACY_MOBILE_COORDINATOR)) {
            // Lo que hace un coordinador, no todo el móvil: el seguimiento de novedades es del supervisor.
            // El viejo «Mobile Coordinador» cargaba novedades: es lo que hoy hace el rol Supervisor.
            PERMISOS_ROL_SUPERVISOR.filter((p) => p !== PROJECT_COORDINATOR).forEach((p) => permisos.add(p));
        }
        permisos.delete(LEGACY_PROJECT_RESPONSIBLE);
        const finales = [...permisos];
        const cambioPermisos = finales.length !== role.permissions.length || finales.some((p) => !role.permissions.includes(p));
        const dejaDeSerSistema = role.isSystem && esRolMobile.test(role.name.trim());
        if (cambioPermisos || dejaDeSerSistema) {
            role.permissions = finales;
            if (dejaDeSerSistema)
                role.isSystem = false;
            await role.save();
            console.log(`[RoleInit] ♻️ Rol "${role.name}" migrado a los permisos nuevos (tenant ${tid})`);
        }
    }
    /*
      ── 4) Los roles del móvil se llaman por el oficio, sin prefijo ──
  
      Pasaron por «Mobile-Colaborador» y por «Mobile | Colaborador» antes de quedar en «Colaborador». El
      prefijo sobra: el rol se elige desde una pantalla que ya dice de qué se trata, y lo que hace lo
      dicen sus permisos —que son de App Mobile— no su nombre. El patrón acepta las tres formas para que
      cualquier base, sin importar en qué paso quedó, termine en el mismo lugar.
    */
    await renombrar(tid, /^mobile[ |_-]*colaborador$/i, 'Colaborador');
    await renombrar(tid, /^mobile[ |_-]*coordinador$/i, 'Coordinador');
    await renombrar(tid, /^mobile[ |_-]*supervisor$/i, 'Supervisor');
    // ── 5) «Responsable de Proyecto» se retira, sin dejar a nadie sin escritorio ──
    await retirarRolResponsable(tid);
    // ── 6) El rol «User» se retira: el por defecto pasa a ser «Colaborador» ──
    await retirarRolUser(tid);
    // ── 6b) Las dos capacidades de Proyectos, una por rol de sistema ──
    await alinearCapacidadesDeRolesDeSistema(tid);
    /*
      ── 7) El rol por defecto debería abrir la app: se AVISA, no se corrige ──
  
      Antes le volvía a sumar Pedidos y Vacaciones en cada arranque, así que sacárselos desde Roles no
      duraba hasta el próximo deploy. Si falta algo puede ser un error o una decisión, y eso lo decide
      quien administra los roles, no el arranque del server.
    */
    const rolPorDefecto = await Role.findOne({ tenantId: tid, isDefault: true });
    if (rolPorDefecto) {
        const faltantes = MOBILE_BASE_PERMISSIONS.filter((p) => !rolPorDefecto.permissions.includes(p));
        if (faltantes.length > 0) {
            console.warn(`[RoleInit] ⚠️ El rol por defecto "${rolPorDefecto.name}" no tiene ${faltantes.join(', ')}: las altas nuevas no van a ver esas pantallas en la app (tenant ${tid}).`);
        }
    }
    else if (roles.length > 0) {
        // Un tenant sin NINGÚN rol es uno recién creado: `ensureDefaultRoles`, que corre a continuación,
        // le va a armar el rol por defecto. Avisar ahí sería una alarma por algo que se resuelve solo.
        console.warn(`[RoleInit] ⚠️ El tenant ${tid} no tiene rol por defecto: las altas van a quedar sin acceso a la app.`);
    }
}
/**
 * LAS CAPACIDADES DE PROYECTOS VAN UNA POR ROL DE SISTEMA: «Supervisa áreas y turnos» es del rol
 * Supervisor y «Coordinador del Proyecto» es del rol Coordinador. Es la única configuración de roles que
 * el arranque SÍ corrige, y a propósito: las etiquetas de la ficha de cada persona («Supervisa áreas y
 * turnos») salen de las capacidades de sus roles, y con las dos tildadas en «Coordinador» todo
 * coordinador figuraba como supervisor aunque le sacaran el rol Supervisor. Desde que asignar a alguien
 * a un área/turno le pone solo el rol Supervisor (ver `PUT /projects/:id`), un coordinador que
 * supervisa tiene los dos roles, y cada etiqueta vuelve a decir la verdad.
 *
 * Idempotente: sólo escribe si hay algo que corregir, y sólo en los dos roles de sistema por nombre.
 */
export async function alinearCapacidadesDeRolesDeSistema(tenantId) {
    const tid = new Types.ObjectId(tenantId);
    const reglas = [
        { nombre: /^supervisor$/i, propia: PROJECT_COORDINATOR, ajena: PROJECT_SUPERVISOR },
        { nombre: /^coordinador$/i, propia: PROJECT_SUPERVISOR, ajena: PROJECT_COORDINATOR },
    ];
    for (const regla of reglas) {
        const rol = await Role.findOne({ tenantId: tid, isSystem: true, name: regla.nombre });
        if (!rol)
            continue;
        const tieneAjena = rol.permissions.includes(regla.ajena);
        const faltaPropia = !rol.permissions.includes(regla.propia);
        if (!tieneAjena && !faltaPropia)
            continue;
        rol.permissions = [...rol.permissions.filter((p) => p !== regla.ajena), ...(faltaPropia ? [regla.propia] : [])];
        await rol.save();
        console.log(`[RoleInit] ♻️ Rol "${rol.name}": ${tieneAjena ? `se le quitó «${regla.ajena}»` : ''}${tieneAjena && faltaPropia ? ' y ' : ''}${faltaPropia ? `se le puso «${regla.propia}»` : ''} (tenant ${tid})`);
    }
}
/**
 * Deprecated: Use ensureDefaultRoles which now handles mobile roles as system roles
 */
export async function ensureMobileRoles(tenantId) {
    await ensureDefaultRoles(tenantId);
}
/**
 * Verifica que todos los tenants existentes tengan los roles correctos
 */
export async function ensureAllTenantsHaveDefaultRoles() {
    try {
        const { Tenant } = await import('../models/Tenant.js');
        const tenants = await Tenant.find({});
        console.log(`[RoleInit] Verifying ${tenants.length} tenants have default roles...`);
        let tenantsProcessed = 0;
        let rolesCreated = 0;
        let rolesUpdated = 0;
        for (const tenant of tenants) {
            const tenantId = new Types.ObjectId(tenant._id);
            const rolesBefore = await Role.countDocuments({ tenantId });
            /*
              LA MIGRACIÓN VA PRIMERO, y el orden no es casual.
      
              `ensureDefaultRoles` crea los roles «Mobile | …» si no existen. Si corriera antes, encontraría
              el nombre libre y crearía tres roles vacíos; después la migración querría renombrar
              «Mobile-Colaborador» a un nombre ya ocupado y no podría, dejando los 1371 usuarios en el rol
              viejo y tres roles nuevos sin nadie adentro. Migrar primero deja que el renombre agarre el rol
              que tiene a la gente, y recién ahí `ensureDefaultRoles` completa lo que falte.
      
              (Acá también corría un dedupe automático de los roles Mobile, `cleanupDuplicateMobileRoles`.
              Se retiró: renombraba al ganador como "Mobile - Coordinador" —con espacios—, un nombre que
              ningún seed creaba y que ninguna de las búsquedas del resto del código encontraba.)
            */
            await migrateMobileYResponsable(tenantId);
            await ensureDefaultRoles(tenantId);
            await migrateRolePermissions(tenantId);
            const rolesAfter = await Role.countDocuments({ tenantId });
            if (rolesAfter > rolesBefore) {
                rolesCreated += rolesAfter - rolesBefore;
            }
            tenantsProcessed++;
        }
        console.log(`[RoleInit] Verification complete:`);
        console.log(`  - Tenants processed: ${tenantsProcessed}`);
        console.log(`  - New roles created: ${rolesCreated}`);
        console.log(`  - Roles updated: ${rolesUpdated}`);
    }
    catch (error) {
        console.error('[RoleInit] Error ensuring roles for all tenants:', error);
        throw error;
    }
}
