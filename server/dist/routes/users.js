import { enTandasParalelas } from "../utils/enTandasParalelas.js";
import { Router } from "express";
import { claveAreaTurno, clavesDelMiembro, sedePrincipalDe } from "../compartido/areaTurno.js";
import { z } from "zod";
import { Types } from "mongoose";
import { User } from "../models/User.js";
import { Role } from "../models/Role.js";
import { Project } from "../models/Project.js";
import { Tenant } from "../models/Tenant.js";
import { getTenantAfipConfig, consultarPadron } from "../services/afipService.js";
import { usuarioExistenteConCuit } from "../services/arca/consultaCuit.js";
import { cuitEsValido, normalizarCuit } from "../utils/constanciaPdf.js";
import { detectorDePruebaEnCurso } from "../services/pruebasPorVencer.js";
import { MOBILE_ACTIVITY_LOGS, MOBILE_USERS, permisosDeRoles, permisosDeRolesIds, PROJECT_COORDINATOR, PROJECT_SUPERVISOR } from "../utils/permisosMobile.js";
import { NOVEDAD_SOLICITUD, NOVEDAD_SOLICITUD_APROBADA, NOVEDAD_SOLICITUD_CANCELADA, NOVEDAD_SOLICITUD_REABIERTA, NOVEDAD_SOLICITUD_RECHAZADA, nombreDePersona, notificar, responsablesDeProyectos } from "../services/novedadesNotificaciones.js";
import { filaSegunContratos, superponerContratos } from "../services/equipoSegunContratos.js";
import { Info } from "../models/Info.js";
import { RoleFrame } from "../models/RoleFrame.js";
import UserProject from "../models/UserProject.js"; // This registers the model
import { RenovacionContrato } from "../models/RenovacionContrato.js";
import { borrarContratoDeSolicitud, buscarContratoDeSolicitud, datosDeSolicitud } from "../services/contratoDeSolicitud.js";
import { Notification } from "../models/Notification.js";
import { olvidarContratosPorVencer } from "../services/contratosPorVencer.js";
import { quitarDelConteo, sumarAlConteo } from "../services/conteoUsuariosTenant.js";
import { decisionAltaDePersona, pedidoDesdeSolicitud, rechazoAltaArcaConContrato, superposicionesDeAlta, tramiteDelTipo } from "../services/superposicion.js";
import { avisoSinFechas } from "../compartido/altaVigente.js";
import { ultimoNoAnulado } from "../utils/anulacionContrato.js";
import { MENSAJE_SIN_VIGENTE, contratoVigenteParaAgregado, esTipoAgregado, rangoDelAgregado } from "../services/contratoAgregado.js";
import { efectosDeSolicitudEditada, efectosDeSolicitudNueva, personaDeLaSolicitudNoCoincide, prepararSolicitudNueva, rolesPorDefecto } from "../services/solicitudes.js";
import { Area } from "../models/Area.js";
import { Shift } from "../models/Shift.js";
import { Client } from "../models/Client.js";
import { Company } from "../models/Company.js";
import { ObraSocial } from "../models/ObraSocial.js";
import { CategoriaSat } from "../models/CategoriaSat.js";
import { Convenio } from "../models/Convenio.js";
import bcrypt from "bcryptjs";
// Side-effect imports to be extra sure they are registered
import "../models/User.js";
import "../models/Role.js";
import "../models/Project.js";
import "../models/Tenant.js";
import "../models/Info.js";
import "../models/RoleFrame.js";
import "../models/UserProject.js";
import "../models/Area.js";
import "../models/Client.js";
import { ImportConfig } from "../models/ImportConfig.js";
import { RequestConfig } from "../models/RequestConfig.js";
import { ImportHistory } from "../models/ImportHistory.js";
import { AuditoriaContrato } from "../models/AuditoriaContrato.js";
import { IMPORT_FRAME_DEPRECADO, IMPORT_FRAME_PAUSADO, confirmacionValida, fechaDeCorrida } from "../utils/importFramePausado.js";
import { ExternalApiService } from "../services/externalApiService.js";
import { authenticateToken } from "../middleware/auth.js";
import { requireTenant } from "../middleware/tenant.js";
import { requireAnyPermission, requirePermission, tienePermiso } from "../middleware/permissions.js";
import { toObjectIdArray } from "../utils/mongoIds.js";
import { createUserSchema, normalizarRolesFrame } from "../validators/usuarioSchemas.js";
import { createFuzzySearchRegex } from "../utils/searchHelpers.js";
import { esContratoVigente, fechaISO, getContratoActivo, hoyArgentina } from "../utils/contratoVigencia.js";
import { compararPorCumple, proximoCumple } from "../compartido/cumpleanios.js";
import { contratosQueRigenDeLasPersonas, contratosQueRigenDelProyecto, fechaISOExpr } from "../utils/contratosQueRigen.js";
import { cargarCatalogoDeTipos } from "../services/vacaciones/tiposDeContrato.js";
import { tipoDelCatalogo } from "../compartido/vacaciones/tipoDeContrato.js";
import { momentoDeCarga } from "../utils/archivoDeContrato.js";
import { claveEstado } from "../utils/estadoClave.js";
import { contarBandejasDeLaBase, noPoseeCuit } from "../utils/contadoresContratacion.js";
import { resolverEstadoPorPropositos } from "../utils/estadoCarpetas.js";
import { estadoDeRenovacion, procesoTerminadoSegunEstados } from "../utils/estadoDeRenovacion.js";
import { antiguedadArcaPorCuil } from "../services/arca/relacionesArcaStore.js";
import { nombreParaSellar } from "../services/arca/nombreArca.js";
import { etiquetaCentroCostoDe, resolverCentroCostoDeProyectos } from "../services/centroCostoDeProyectos.js";
import { constanciasPorContrato } from "../services/arca/constanciasArca.js";
import { ConstanciaArca } from "../models/ConstanciaArca.js";
import { AnulacionInvalida } from "../services/anulacionContrato.js";
import { ContratoAnulado } from "../models/ContratoAnulado.js";
import { cuitsParaConstancia, prepararCuentasDeTerceros, regexCuitParcial } from "../compartido/cuentasDeTerceros.js";
import { errorDeCbu } from "../compartido/cbu.js";
const router = Router();
/* ------------------- Filtros del equipo de un proyecto (client-side → server) -------------------
 * Estos filtros dependen del ÚLTIMO contrato del miembro en el proyecto o de su asignación de
 * área/turno, así que no se pueden expresar como query de Mongo. Se resuelven acá y se aplican al
 * listado como `_id in [...]`: de esa forma la paginación devuelve los resultados correlativos en
 * vez de filtrar solo la página ya cargada. Replican exactamente el criterio que usaba el front.
 */
/*
  La clave can\u00f3nica del estado sale de `utils/estadoClave.ts`, no de una copia local.

  Estaba escrita ac\u00e1 con sus alias (\u00abFalta pedido de AFIP\u00bb y \u00abPedido de AFIP\u00bb son el mismo estado) y
  la misma tabla viv\u00eda adem\u00e1s en el front. Con tres copias, agregar un alias en una y olvidarlo en
  otra hace que un contrato se encuentre desde una pantalla y no desde la otra \u2014 que es exactamente
  el tipo de bug que no se ve hasta que un filtro devuelve de menos.
*/
const estadoCanonico = claveEstado;
async function resolveProjectTeamFilterIds(projectId, filtros) {
    const project = await Project.findById(projectId).select("tenantId teamConfig coordinatorAssignments areasConfig metadata.sedeIds metadata.sedeId").lean();
    if (!project)
        return [];
    /*
      LOS CONTRATOS NO VIAJAN: el que rige lo elige Mongo.
  
      Esto poblaba `metadata.projects` con los contratos de cada miembro para quedarse con UNO por
      persona. En LN+ son 256 vínculos con 29 contratos de promedio: medido contra la base, el picker de
      personas tardaba 17,9 segundos en abrir — y lo mismo pagaba cada filtro de Gestionar Equipo.
  
      `contratosQueRigenDelProyecto` aplica la MISMA regla que `getContratoActivo` adentro de la base
      —está escrita para eso, y el comentario de allá avisa que si se toca una hay que tocar la otra— y
      devuelve una fila chica por persona con los cuatro campos que estos filtros miran.
    */
    const [members, contratoDe] = await Promise.all([
        User.find({ projectIds: projectId }).select("_id firstName lastName roles").populate({ path: "roles", select: "name permissions", model: Role }).lean(),
        contratosQueRigenDelProyecto(projectId, hoyArgentina(), ["nombre_contrato", "nombre_estado_empleado", "reemplazo", "contrato_id", "tipo_contrato_id", "estadoContrato"]),
    ]);
    // «En período de prueba» (Pruebas por vencer, 29/11/2026): el contrato que rige es del tipo «a prueba» y la prueba no terminó.
    const enPrueba = filtros.vigencia === "prueba" ? await detectorDePruebaEnCurso(project.tenantId) : null;
    // El área de cada miembro, del contrato que rige (12/11/2026).
    const configByUser = new Map(superponerContratos(project.teamConfig, contratoDe).map((c) => [String(c.userId), c]));
    /*
      Coordinador = tiene áreas y turnos a cargo. Se pregunta por la CAPACIDAD del rol.
  
      Pasó por dos criterios peores: la palabra "coordinador" en el nombre del rol —que dependía de cómo
      se llamara— y después «¿puede cargar novedades?», que también contesta que sí el Supervisor. La
      capacidad es lo único que distingue a uno del otro, porque miran las mismas pantallas.
  
      Se conserva el fallback por nombre de la persona —el mismo criterio laxo que el front
      (`checkIsCoordinator`)— porque hay equipos donde el puesto viene en el nombre y no hay usuario con
      rol detrás.
    */
    const esCoordinador = (m) => {
        if (permisosDeRoles(m.roles).has(PROJECT_COORDINATOR))
            return true;
        return `${m.firstName || ""} ${m.lastName || ""}`.toLowerCase().includes("coordinador");
    };
    const ids = [];
    for (const member of members) {
        // El contrato que representa su situación actual en ESTE proyecto, elegido en la base con la
        // regla de `getContratoActivo`. `undefined` = la persona no tiene ningún contrato acá.
        const contratoActivo = contratoDe.get(String(member._id));
        if (filtros.vigencia === "prueba") {
            // Con el módulo apagado no hay nadie «en período de prueba».
            if (!enPrueba || !enPrueba(contratoActivo))
                continue;
        }
        else if (filtros.vigencia) {
            // Sin contratos se considera vigente, como se venía comportando el filtro.
            const vigente = !contratoActivo || esContratoVigente(contratoActivo);
            if (filtros.vigencia === "vigente" ? !vigente : vigente)
                continue;
        }
        if (filtros.tipoContrato && String(contratoActivo?.nombre_contrato ?? "") !== String(filtros.tipoContrato))
            continue;
        if (filtros.reemplazo) {
            // Igual que la columna Reemplazo: el contrato marca que la persona reemplaza a otra.
            const esReemplazo = !!contratoActivo?.reemplazo;
            if (filtros.reemplazo === "con" ? !esReemplazo : esReemplazo)
                continue;
        }
        if (filtros.estadoContrato && estadoCanonico(String(contratoActivo?.nombre_estado_empleado ?? "")) !== estadoCanonico(String(filtros.estadoContrato)))
            continue;
        if (filtros.areaTurno) {
            // Área/turno del miembro: teamConfig + lo que coordina (si es coordinador).
            // Claves con la sede de la fila (área × turno × sede, ver `compartido/areaTurno.ts`); sin sedes por área, como siempre.
            const keys = clavesDelMiembro(configByUser.get(String(member._id))?.areaShiftAssignments || [], { areasConfig: project.areasConfig, sedePrincipal: sedePrincipalDe(project.metadata) });
            if (esCoordinador(member)) {
                for (const asm of project.coordinatorAssignments || []) {
                    if (String(asm?.userId) !== String(member._id))
                        continue;
                    if (asm?.areaId && asm?.shiftId)
                        keys.add(claveAreaTurno(asm));
                }
            }
            if (filtros.areaTurno === "__none__") {
                if (keys.size > 0)
                    continue;
            }
            else if (!keys.has(String(filtros.areaTurno))) {
                continue;
            }
        }
        ids.push(member._id);
    }
    return ids;
}
/*
  A QUIÉN REEMPLAZA CADA SOLICITUD Y POR QUÉ, por nombre (11/12/2026): la solicitud guarda sólo los ids. Las
  que no son reemplazo no están en el mapa. Dos consultas para todas.
*/
async function reemplazosDeSolicitudes(tenantId, solicitudes) {
    const conReemplazo = solicitudes.filter((s) => s.metadata?.isReplacement);
    const idsDe = (campo) => [...new Set(conReemplazo.map((s) => String(s.metadata?.[campo] || "")).filter((id) => Types.ObjectId.isValid(id)))].map((id) => new Types.ObjectId(id));
    const idsPersonas = idsDe("replacedUserId");
    const idsMotivos = idsDe("motivoReemplazoId");
    const [personas, motivos] = await Promise.all([
        idsPersonas.length ? User.find({ tenantId, _id: { $in: idsPersonas } }).select("firstName lastName email metadata.fullName").lean() : [],
        idsMotivos.length ? RequestConfig.find({ _id: { $in: idsMotivos } }).select("name").lean() : [],
    ]);
    const persona = new Map(personas.map((p) => [String(p._id), String(p.metadata?.fullName || `${p.firstName || ""} ${p.lastName || ""}`.trim() || p.email || "")]));
    const motivo = new Map(motivos.map((m) => [String(m._id), String(m.name || "")]));
    return new Map(conReemplazo.map((s) => [String(s._id), { reemplazaA: persona.get(String(s.metadata?.replacedUserId || "")) || "", motivo: motivo.get(String(s.metadata?.motivoReemplazoId || "")) || "" }]));
}
/*
  QUIÉN CARGÓ CADA SOLICITUD (`solicitudCreadaPor`), con nombre y roles: la tabla de Solicitudes lo
  muestra en su columna «Solicitó», con los roles de coordinación o supervisión debajo. Una consulta
  para toda la página. La usan la pestaña del proyecto (`GET /users?solicitudAny`) y la pantalla
  global (`GET /users/solicitudes-overview`).
*/
async function solicitantesDe(tenantId, solicitudes) {
    const solicitantes = new Map();
    const ids = [...new Set(solicitudes.map((u) => String(u.metadata?.solicitudCreadaPor || "")).filter((id) => Types.ObjectId.isValid(id)))];
    if (ids.length === 0)
        return solicitantes;
    const quienes = await User.find({ _id: { $in: ids }, tenantId }).select("firstName lastName metadata.fullName email roles").populate({ path: "roles", select: "name", model: Role }).lean();
    for (const q of quienes)
        solicitantes.set(String(q._id), { nombre: `${q.firstName || ""} ${q.lastName || ""}`.trim() || q.metadata?.fullName || q.email || "", roles: (q.roles || []).map((r) => String(r?.name || "")).filter(Boolean) });
    return solicitantes;
}
const updateUserSchema = z
    .object({
    email: z.string().email().optional(),
    firstName: z.string().optional(),
    lastName: z.string().optional(),
    roles: z.array(z.string()).optional(),
    isProjectResponsible: z.boolean().optional(),
    hireDate: z
        .string()
        .or(z.date())
        .transform((val) => new Date(val))
        .optional(),
    // Días Extra y Días Empresa ya no se editan acá (11/12/2026): son de la campaña (`PUT /vacations/dias-campania`).
    clientIds: z.array(z.string()).optional(),
    projectIds: z.array(z.string()).optional(),
    name: z.string().optional(),
    metadata: z.any().optional(),
    password: z.string().min(6).optional(),
});
const updatePasswordSchema = z.object({
    password: z.string().min(6),
});
// GET /users/count - Contar usuarios
/*
 * GET /users/cumpleanios - Los próximos cumpleaños (30/11/2026, pedido del usuario): la pestaña «Cumpleaños» de
 * Usuarios. Una fila por persona con fecha de nacimiento (`metadata.fechaNac`), ordenada por cuántos días faltan.
 * Las solicitudes de contratación no son personas y no entran. Sólo las activas, salvo `todos=true`. La cuenta es
 * pura (`compartido/cumpleanios.ts`): el día argentino entra como «hoy».
 */
/** La respuesta de /cumpleanios, un minuto por tenant: cambiar de pestaña o de filtro no vuelve a Atlas (unos 5 s). */
const CACHE_CUMPLEANIOS_MS = 60_000;
const cacheCumpleanios = new Map();
router.get("/cumpleanios", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const todos = req.query.todos === "true";
        const hoy = hoyArgentina();
        const claveCache = `${String(req.tenantObjectId)}:${todos ? "todos" : "activos"}:${hoy}`;
        const guardado = cacheCumpleanios.get(claveCache);
        if (guardado && guardado.hasta > Date.now()) {
            res.json(await guardado.promesa);
            return;
        }
        const promesa = (async () => {
            const filtro = { tenantId: req.tenantObjectId, "metadata.isSolicitud": { $ne: true }, "metadata.fechaNac": { $nin: [null, ""] } };
            if (!todos)
                filtro["metadata.activo"] = true;
            const docs = await User.find(filtro).select("firstName lastName email metadata.fullName metadata.activo metadata.fechaNac").lean();
            /*
              LOS PROYECTOS Y EL TIPO DE CONTRATO DE CADA PERSONA (30/11/2026, pedido del usuario): una columna con cada
              proyecto (con su centro de costo, como el badge de la tarjeta de usuario) y el tipo del contrato que rige
              en él. El que rige lo elige MONGO, proyecto por proyecto y en paralelo (`contratosQueRigenDelProyecto`, la
              misma regla que `getContratoActivo`): traer los 8165 contratos de las 1574 personas para quedarse con uno
              por vínculo eran 1,4 MB y 16 s desde Atlas; así viaja una fila chica por persona y proyecto.
            */
            const proyectos = await Project.find({ tenantId: req.tenantObjectId }).select("name metadata.centroCostoId metadata.centroCostoEmpresaTangoId").lean();
            /*
              Y EL TIPO DEL CATÁLOGO de cada contrato (07/12/2026, pedido del usuario: filtro «Tipo de contrato»): el mismo
              de «Tipo de contrato» al contratar (`tipoDelCatalogo`), no el nombre del contrato, que trae la empresa pegada.
            */
            const [, queRigen, cat] = await Promise.all([
                resolverCentroCostoDeProyectos(proyectos),
                Promise.all(proyectos.map((p) => contratosQueRigenDelProyecto(String(p._id), hoy, ["nombre_contrato", "contrato_id", "tipo_contrato_id"]))),
                cargarCatalogoDeTipos(),
            ]);
            const nombreTipo = new Map(cat.tipos.map((t) => [t._id, t.name]));
            const proyectosDe = new Map();
            proyectos.forEach((p, i) => {
                const base = { nombre: String(p.name || ""), centroCosto: etiquetaCentroCostoDe(p) };
                for (const [userId, c] of queRigen[i]) {
                    if (!c)
                        continue;
                    const lista = proyectosDe.get(userId) || [];
                    const tipoId = tipoDelCatalogo(c, cat.tipos, cat.plantillas) || "";
                    lista.push({ ...base, contrato: String(c.nombre_contrato || ""), vigente: esContratoVigente(c, hoy), tipoId, tipo: nombreTipo.get(tipoId) || "" });
                    proyectosDe.set(userId, lista);
                }
            });
            const personas = docs
                .map((u) => {
                const proximo = proximoCumple(u.metadata?.fechaNac, hoy);
                if (!proximo)
                    return null;
                const proyectosDeLaPersona = (proyectosDe.get(String(u._id)) || []).sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }));
                return { userId: String(u._id), nombre: String(u.metadata?.fullName || `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email || ""), email: String(u.email || ""), activo: !!u.metadata?.activo, fechaNac: String(u.metadata.fechaNac).slice(0, 10), proyectos: proyectosDeLaPersona, ...proximo };
            })
                .filter((p) => !!p)
                .sort(compararPorCumple);
            return { hoy, personas };
        })();
        cacheCumpleanios.set(claveCache, { hasta: Date.now() + CACHE_CUMPLEANIOS_MS, promesa });
        promesa.catch(() => cacheCumpleanios.delete(claveCache));
        res.json(await promesa);
    }
    catch (error) {
        console.error("Cumpleaños error:", error);
        res.status(500).json({ error: "No se pudieron leer los cumpleaños." });
    }
});
router.get("/count", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const { isActive } = req.query;
        const isSuperAdmin = req.user?.roles.some((r) => r.toLowerCase() === "superadmin");
        const filter = isSuperAdmin ? {} : { tenantId: req.tenantObjectId };
        if (isActive !== undefined) {
            filter["metadata.activo"] = isActive === "true";
        }
        if (req.query.metadataActivo !== undefined) {
            filter["metadata.activo"] = req.query.metadataActivo === "true";
        }
        const count = await User.countDocuments(filter);
        res.json({ count });
    }
    catch (error) {
        console.error("Count users error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  GET /users - Listar usuarios

  También lo mira la tarjeta «Usuarios» de la app mobile (el historial de solicitudes de
  contratación), que hasta ahora pedía `admin_users:view` y por eso respondía 403 a todo el que no
  fuera Admin: la pantalla estaba rota justo para quien la tenía habilitada. Con el permiso propio
  del móvil ya no depende de tener acceso a la administración.
*/
router.get("/", requireTenant, authenticateToken, requireAnyPermission("admin_users:view", MOBILE_USERS), async (req, res) => {
    try {
        const { page = 1, limit = 50, email, isActive, areaId } = req.query;
        const isSuperAdmin = req.user?.roles.some((r) => r.toLowerCase() === "superadmin");
        const andConditions = [];
        if (!isSuperAdmin) {
            andConditions.push({ tenantId: req.tenantObjectId });
        }
        if (email) {
            const fuzzySearch = createFuzzySearchRegex(String(email));
            const searchRegex = { $regex: fuzzySearch, $options: "i" };
            andConditions.push({
                $or: [
                    { email: searchRegex },
                    { firstName: searchRegex },
                    { lastName: searchRegex },
                    { "metadata.fullName": searchRegex },
                    { "metadata.nombre": searchRegex },
                    { "metadata.apellido": searchRegex },
                    /*
                      POR CUIT, EL PROPIO O EL DE UN TERCERO (13/12/2026): el CUIT de una factura encuentra a la persona por la
                      que se factura (ver `compartido/cuentasDeTerceros.ts`). Con o sin guiones, desde 7 dígitos.
                    */
                    ...(() => {
                        const r = regexCuitParcial(String(email));
                        return r ? [{ "metadata.cuit": { $regex: r } }, { "metadata.cuentasDeTerceros.cuit": { $regex: r.replace(/-\?/g, "") } }] : [];
                    })(),
                    {
                        $expr: {
                            $regexMatch: {
                                input: {
                                    $concat: [
                                        { $ifNull: ["$firstName", ""] },
                                        " ",
                                        { $ifNull: ["$lastName", ""] }
                                    ]
                                },
                                regex: fuzzySearch,
                                options: "i"
                            }
                        }
                    },
                    {
                        $expr: {
                            $regexMatch: {
                                input: {
                                    $concat: [
                                        { $ifNull: ["$metadata.nombre", ""] },
                                        " ",
                                        { $ifNull: ["$metadata.apellido", ""] }
                                    ]
                                },
                                regex: fuzzySearch,
                                options: "i"
                            }
                        }
                    }
                ]
            });
        }
        if (isActive !== undefined) {
            andConditions.push({ "metadata.activo": isActive === "true" });
        }
        if (req.query.isSolicitud !== undefined) {
            andConditions.push({ "metadata.isSolicitud": req.query.isSolicitud === "true" });
        }
        // Trae TODA solicitud de alta sin importar su estado (pendiente/aprobada/rechazada/cancelada).
        if (req.query.solicitudAny === "true") {
            andConditions.push({ "metadata.solicitudStatus": { $exists: true, $ne: null } });
            /*
              SÓLO LAS PROPIAS. El historial de Contratación del móvil es el de QUIEN MIRA, no el del tenant:
              hasta el 22/10/2026 venían todas y un coordinador veía en su historial lo que pidieron los
              demás. Con `creadasPorMi` quedan las que cargó él (`metadata.solicitudCreadaPor`); las que no
              guardaron quién las pidió (anteriores al 16/09/2026) no se atribuyen a nadie y no entran.
              Y quien entra sólo con el permiso del móvil, sin `admin_users:view`, no puede pedir las de
              otros: para él el filtro va aunque no lo pida.
            */
            if (req.query.creadasPorMi === "true" || !(await tienePermiso(req, "admin_users:view"))) {
                andConditions.push({ "metadata.solicitudCreadaPor": new Types.ObjectId(String(req.user.userId)) });
            }
        }
        else if (req.query.isSolicitud === undefined) {
            // Listado normal de Usuarios: las solicitudes que corresponden a alguien que YA es usuario no
            // se listan aparte (se muestran dentro de la ficha de esa persona, ver `solicitudesPendientes`),
            // para no duplicar la tarjeta. Las de gente que todavía no existe sí siguen apareciendo.
            // `null` matchea tanto el campo ausente como el nulo (las solicitudes viejas y los usuarios
            // normales no lo tienen), así que solo se excluyen las que sí quedaron vinculadas.
            andConditions.push({ "metadata.solicitudUserId": null });
        }
        if (req.query.metadataActivo !== undefined) {
            andConditions.push({ "metadata.activo": req.query.metadataActivo === "true" });
        }
        if (req.query.clientId) {
            const cid = req.query.clientId;
            const clientProjectIds = await Project.find({ clientId: cid }).distinct("_id");
            andConditions.push({
                $or: [
                    { clientIds: cid },
                    { projectIds: { $in: clientProjectIds } },
                    { "metadata.projects.projectId": { $in: clientProjectIds } }
                ]
            });
        }
        if (req.query.projectId) {
            const pid = req.query.projectId;
            andConditions.push({
                $or: [
                    { projectIds: pid },
                    { "metadata.projects.projectId": pid }
                ]
            });
        }
        if (req.query.roleId) {
            andConditions.push({ roles: req.query.roleId });
        }
        // Filtro por NOMBRE de rol (ej. "Administración"). Se resuelve acá porque el cliente no puede
        // listar /roles sin el permiso admin_roles:view. El separador es flexible: "Mobile-Coordinador",
        // "Mobile Coordinador" y "mobile_coordinador" matchean igual (match exacto sobre el nombre completo).
        if (req.query.roleName) {
            const parts = String(req.query.roleName)
                .toLowerCase()
                .split(/[^a-z0-9]+/i)
                .filter(Boolean);
            if (parts.length > 0) {
                const roleFilter = { name: { $regex: `^${parts.join("[^a-z0-9]*")}$`, $options: "i" } };
                if (!isSuperAdmin)
                    roleFilter.tenantId = req.tenantObjectId;
                const roleIds = await Role.find(roleFilter).distinct("_id");
                andConditions.push({ roles: { $in: roleIds } }); // sin roles que matcheen → 0 resultados
            }
        }
        /*
          Filtro por PERMISO (ej. `permission=mobile_activity_logs:view`, «carga novedades»).
    
          Es el reemplazo del filtro por nombre de rol que usaban Contratos y Equipo de Proyecto para
          separar coordinadores de colaboradores: preguntaban por dos roles que ya no existen como tales.
          Con `notPermission` se pide el complemento —los que NO lo tienen—, que es la otra mitad de ese
          mismo filtro y no se puede expresar con `$in`.
        */
        // Varios separados por coma (15/11/2026): `notPermission=a,b` = «ni a ni b» (Colaboradores = ni supervisor ni coordinador).
        const filtroPorPermiso = async (permiso) => {
            const permisos = permiso.split(",").map((p) => p.trim()).filter(Boolean);
            const roleFilter = { permissions: { $in: permisos } };
            if (!isSuperAdmin)
                roleFilter.tenantId = req.tenantObjectId;
            return Role.find(roleFilter).distinct("_id");
        };
        if (req.query.permission) {
            andConditions.push({ roles: { $in: await filtroPorPermiso(String(req.query.permission)) } });
        }
        if (req.query.notPermission) {
            andConditions.push({ roles: { $nin: await filtroPorPermiso(String(req.query.notPermission)) } });
        }
        // Filtros del equipo que dependen del último contrato o del área/turno del miembro. Resolverlos
        // acá (y no en el front sobre la página cargada) es lo que hace que la paginación sea correlativa.
        const teamFilters = {
            vigencia: req.query.vigencia ? String(req.query.vigencia) : undefined,
            tipoContrato: req.query.tipoContrato ? String(req.query.tipoContrato) : undefined,
            estadoContrato: req.query.estadoContrato ? String(req.query.estadoContrato) : undefined,
            areaTurno: req.query.areaTurno ? String(req.query.areaTurno) : undefined,
            reemplazo: req.query.reemplazo ? String(req.query.reemplazo) : undefined,
        };
        if (req.query.projectId && Object.values(teamFilters).some(Boolean)) {
            const teamIds = await resolveProjectTeamFilterIds(String(req.query.projectId), teamFilters);
            andConditions.push({ _id: { $in: teamIds } }); // sin coincidencias → 0 resultados
        }
        /*
          `ids`: TRAER PERSONAS PUNTUALES POR SU _id.
    
          Lo necesita quien antes tenía la lista entera en memoria y resolvía un id con un `find` local:
          la solicitud que se está editando guarda a quién es (`solicitudUserId`) y a quién reemplaza,
          y con el buscador contra el server esa persona puede no estar en la página que se ve.
    
          Va por acá y no por `GET /users/:id` porque esa ficha pide `admin_users:view` —lleva datos
          bancarios— y quien usa esta pantalla en el móvil no lo tiene: tiene el permiso del móvil.
        */
        if (req.query.ids) {
            const pedidos = String(req.query.ids)
                .split(",")
                .map((id) => id.trim())
                .filter((id) => Types.ObjectId.isValid(id))
                .map((id) => new Types.ObjectId(id));
            andConditions.push({ _id: { $in: pedidos } }); // sin ids válidos → 0 resultados
        }
        /*
          `rolFrame`: FILTRO POR ROL EMPRESA (uno o varios, separados por coma).
    
          El móvil lo hacía en el teléfono sobre la lista entera. Acá se resuelve con dos consultas que
          devuelven sólo ids: el rol puede estar en el vínculo con el proyecto, en alguno de sus
          contratos, o ser un rol propio de la ficha —los tres casos que mira `externalInfo.rolFrames`—.
        */
        if (req.query.rolFrame) {
            const nombres = String(req.query.rolFrame)
                .split(",")
                .map((n) => n.trim())
                .filter(Boolean);
            if (nombres.length > 0) {
                const [porProyecto, propios] = await Promise.all([
                    UserProject.find({ $or: [{ nombre_rol_frame: { $in: nombres } }, { "contracts.nombre_rol_frame": { $in: nombres } }] }).distinct("userId"),
                    RoleFrame.find({ name: { $in: nombres } }).distinct("_id"),
                ]);
                andConditions.push({ $or: [{ _id: { $in: porProyecto } }, { "metadata.roles_frame": { $in: propios } }] });
            }
        }
        const filter = andConditions.length > 0 ? { $and: andConditions } : {};
        /*
          «SELECCIONAR TODAS LAS PÁGINAS» DE VALIDAR NOMBRES EN ARCA (`?validablesArca=true`).
    
          Con los MISMOS filtros que la tabla, sólo los ids de quienes se pueden validar: CUIT con dígito
          verificador bien, sin «sin CUIT» y sin el sello todavía (la misma regla que `puedeValidarse` de la
          pantalla y que el filtro de `POST /afip/nombres/validar`). Sin paginar y sin la ficha: traer las
          mil y pico de fichas completas para tildarlas era lo mismo que no ofrecerlo.
        */
        if (req.query.validablesArca === "true") {
            const candidatos = await User.find({
                $and: [filter, { "metadata.cuit": { $exists: true, $ne: "" } }, { "metadata.sinCuit": { $ne: true } }, { "metadata.nombreValidadoArcaAt": { $exists: false } }],
            })
                .select("_id metadata.cuit")
                .lean();
            res.json({ ids: candidatos.filter((u) => cuitEsValido(normalizarCuit(String(u.metadata?.cuit || "")))).map((u) => String(u._id)) });
            return;
        }
        const limitNum = Number(limit) || 50;
        const skip = (Number(page) - 1) * limitNum;
        // Modo liviano: para lookups (id -> nombre) que no necesitan el detalle
        // de proyectos/contratos. Evita el populate anidado pesado que de otro
        // modo escala con (usuarios x proyectos x contratos) y produce timeouts.
        const lightweight = req.query.lightweight === "true";
        // slimProjects: no trae los contratos ni el populate anidado de metadata.projects.
        // Lo usa la búsqueda de candidatos (que no muestra contratos): baja mucho la memoria.
        // El contrato se trae on-demand al abrir el wizard vía GET /users/:id.
        const slimProjects = req.query.slimProjects === "true";
        // conContrato: el contrato que rige de cada persona de la página, ENTERO (para copiarlo a otro proyecto).
        const conContrato = req.query.conContrato === "true";
        /*
          MODO TABLA DE EQUIPO (`?teamTable=true` + `projectId`): lo que Gestionar Equipo dibuja, y nada más.
    
          NO VIAJA NINGÚN ARRAY DE CONTRATOS. El modo por defecto mandaba todos los `UserProject` de cada
          persona con su historial completo: 354 contratos para pintar 25 filas, 389 KB. Y la tabla, de todo
          eso, muestra UNO: el que rige hoy. Así que el server manda ese, con los campos de sus columnas,
          más cuántos hay (`contractCount`) y en qué posición está (`lastContractIndex`).
    
          CUÁL RIGE LO ELIGE MONGO, con `contratosQueRigenDelProyecto`: la misma regla que `getContratoActivo`
          del front —vigentes; entre ellos manda el tiempo indeterminado; el más reciente por alta y, a
          igualdad, por carga; sin vigentes, el más reciente de todos—, ya verificada contra ella. Copiarla
          acá habría sido la segunda copia de una regla que decide lo que se ve en cada fila.
    
          El HISTORIAL sigue estando, en `GET /users/:id/contracts`, y lo pide el modal al abrirse.
        */
        const teamTable = req.query.teamTable === "true" && typeof req.query.projectId === "string" && !!req.query.projectId;
        /** Campos del contrato que rige que muestran las columnas (además de los que la agregación ya trae). */
        const CAMPOS_CONTRATO_TABLA = [
            "solicitudId",
            "origen",
            "origenContrato",
            "fecha_carga",
            "tipo_contrato_id",
            "nombre_estado_empleado",
            "nombre_rol_frame",
            "nombre_sede",
            "reemplazo",
            "empleado_id_reemplezado",
            "sueldo_mano",
            "cantidad_jornadas_laborales",
            "dias_por_semana",
            "dias_rotativos",
            "dias_semana",
            "hora_inicio",
            "hora_fin",
            "areaShiftAssignments",
            // Las tarjetas del modal de contratos: empresas y el documento del alta.
            "empresaContratoId",
            "nombre_empresa_contrato",
            "modalidadId",
            "nombre_modalidad",
            "empresaReleaseId",
            "nombre_empresa_release",
            "altaDocumentoUrl",
            "altaDocumentoNombre",
        ];
        const projectsPopulate = teamTable
            ? {
                path: "metadata.projects",
                model: UserProject,
                // Sólo el proyecto abierto, y SIN contratos: el que rige llega aparte, ya elegido.
                match: { projectId: String(req.query.projectId) },
                select: "projectId nombre_rol_frame",
            }
            : slimProjects
                ? {
                    path: "metadata.projects",
                    model: UserProject,
                    select: "projectId nombre_rol_frame nombre_proyecto nombre_sede",
                }
                : {
                    path: "metadata.projects",
                    model: UserProject,
                    select: "projectId areaId nombre_rol_frame nombre_proyecto contracts",
                    populate: [
                        { path: "areaId", select: "name", model: Area },
                        // NOTA: no traer teamConfig/coordinatorAssignments aquí: son arrays
                        // potencialmente enormes que no se usan en esta lista y disparan timeouts.
                        { path: "projectId", select: "name status clientId", model: Project },
                    ],
                };
        /*
          MODO SELECTOR (`?picker=true`): para buscar a una persona en una lista y elegirla.
    
          Está entre `lightweight` —que es un id → nombre y no alcanza acá— y el listado completo, que
          trae la ficha entera de cada uno: domicilio, datos bancarios, proyectos poblados, cliente,
          tenant. Un buscador necesita el nombre, el mail, el documento y con qué rol empresa figura en
          sus proyectos (que es de donde sale `externalInfo`, el filtro por rol). Nada más.
    
          Medido contra la base para 83 personas: 1280 ms y 131 KB el listado completo, 224 ms y 16 KB
          este. La diferencia crece con la cantidad de gente del tenant.
        */
        const picker = req.query.picker === "true";
        /*
          LOS PERMISOS DEL ROL VIAJAN SIEMPRE, AUNQUE LA LISTA SEA LIVIANA.
    
          Quién puede coordinar un área, quién es responsable del proyecto y qué ve cada uno en el móvil
          se responden mirando `role.permissions`, no el nombre del rol. Traer los roles con `select: "name"`
          —que alcanzaba cuando la pregunta era `name === "Mobile | Coordinador"`— deja ahora `permissions`
          en `undefined`, y entonces TODOS contestan que no: Gestionar Equipo mostraba "Asignación
          requerida" en un proyecto con doce coordinadores asignados, y la pestaña Coordinadores no
          ofrecía a nadie.
    
          Es un campo chico sobre un puñado de documentos de roles (un solo `$in`), así que no hay nada
          que ahorrar sacándolo. Si aparece otro `populate` de `roles`, va con `permissions`.
        */
        let query = lightweight
            ? User.find(filter).select("firstName lastName email metadata.id metadata.activo metadata.isSolicitud roles").populate({ path: "roles", select: "name permissions", model: Role })
            : picker
                ? User.find(filter)
                    .select("firstName lastName email metadata.id metadata.activo metadata.documento metadata.fullName metadata.projects metadata.roles_frame")
                    /*
                      SIN NINGÚN CONTRATO. Traía las fechas de todos los de cada persona para que el front
                      calculara cuál rige: 4592 contratos y 638 KB en una página de 1000 personas, 11 s contra
                      Atlas. Cuál rige lo elige ahora Mongo y viaja en `contratoQueRige` (más abajo), que son
                      dos fechas por fila. Del vínculo quedan el proyecto y el rol, que es lo que se filtra.
                    */
                    .populate({ path: "metadata.projects", model: UserProject, select: "projectId nombre_rol_frame nombre_sede" })
                    .populate({ path: "metadata.roles_frame", select: "name", model: RoleFrame })
                : User.find(filter)
                    /*
                      La tabla de equipo no muestra datos bancarios, ni el CUIT, ni la fecha de nacimiento: eso
                      es la ficha de la persona, que se pide aparte al abrirla. Acá viajaría en cada una de las
                      25 filas de cada página, para no dibujarse.
                    */
                    .select(teamTable ? "-password -metadata.cbu -metadata.nroDeCuentaBancaria -metadata.aliasBancario -metadata.tipoDeCuentaBancaria -metadata.cuit -metadata.fechaNac" : "-password")
                    .populate({ path: "roles", select: "name permissions", model: Role })
                    .populate({
                    path: "projectIds",
                    select: "name clientId",
                    model: Project,
                    populate: {
                        path: "clientId",
                        select: "name",
                        model: Client,
                    },
                })
                    .populate({ path: "clientIds", select: "name", model: Client })
                    .populate({ path: "tenantId", select: "name", model: Tenant })
                    .populate(projectsPopulate)
                    .populate({ path: "metadata.roles_frame", select: "name", model: RoleFrame });
        // Orden: por defecto _id desc (más nuevos primero). Con ?sort=<columna>&order=asc|desc se ordena
        // por la columna pedida, case- y acento-insensible (collation es). `sort=name` sin `order` sigue
        // dando el alfabético ascendente de siempre.
        // Ordenar en el server (y no sobre la página ya cargada) es lo único correcto acá: la lista está
        // paginada, así que ordenar en el cliente ordenaría 50 de 1500 filas.
        const sortKey = String(req.query.sort || "");
        const sortDir = req.query.order === "desc" ? -1 : 1;
        // Columnas que salen directo del documento del usuario.
        const CAMPOS_ORDENABLES = {
            name: ["firstName", "lastName"],
            email: ["email"],
            cuit: ["metadata.cuit"],
            documento: ["metadata.documento"],
            estado: ["metadata.activo"],
        };
        // Columnas calculadas (dependen de otra colección). Se resuelven con una agregación liviana que
        // solo devuelve los _id de la página ya ordenados; el populate pesado de arriba corre después
        // sobre esos pocos documentos, no sobre los ~1500 del tenant.
        let idsOrdenados = null;
        if (sortKey === "contratos" || sortKey === "roles") {
            const pipeline = [{ $match: filter }];
            if (sortKey === "contratos") {
                pipeline.push({
                    $lookup: {
                        // Ojo: la colección no es la pluralización por defecto, está fijada en el modelo.
                        from: UserProject.collection.name,
                        localField: "metadata.projects",
                        foreignField: "_id",
                        as: "_ups",
                        pipeline: [{ $project: { n: { $size: { $filter: { input: { $ifNull: ["$contracts", []] }, as: "c", cond: { $ne: ["$$c.estadoContrato", "ANULADO"] } } } } } }],
                    },
                }, { $addFields: { _orden: { $sum: "$_ups.n" } } });
            }
            else {
                pipeline.push({
                    $lookup: {
                        from: Role.collection.name,
                        localField: "roles",
                        foreignField: "_id",
                        as: "_roles",
                        pipeline: [{ $project: { name: 1 } }],
                    },
                }, 
                // Con varios roles ordena por el primero alfabéticamente, que es el que la tabla muestra primero.
                { $addFields: { _orden: { $min: "$_roles.name" } } });
            }
            pipeline.push({ $sort: { _orden: sortDir, _id: 1 } }, { $skip: skip }, { $limit: limitNum }, { $project: { _id: 1 } });
            const ordenados = await User.aggregate(pipeline).collation({ locale: "es", strength: 1 }).exec();
            idsOrdenados = ordenados.map((d) => d._id);
        }
        /*
          COLUMNAS DEL EQUIPO DE UN PROYECTO (Gestionar Equipo): dependen del contrato que RIGE en ese
          proyecto —el que muestra la fila—, que lo elige `contratosQueRigenDelProyecto` con la misma regla
          que la tabla. No se pueden expresar como sort de Mongo sobre `users`, así que se ordena acá a
          todo el equipo filtrado (cientos, no miles: es un proyecto) y se pagina el resultado.
    
          Los vacíos van al final en las dos direcciones, como en los DataTables de las otras pantallas:
          un «—» arriba de todo no dice nada.
        */
        const ORDENES_DE_PROYECTO = ["ultimoContrato", "contratosProyecto", "tipoContrato", "estadoContrato", "rolEmpresa", "reemplazo", "montoJornada", "jornadas", "diasPorSemana", "horario"];
        if (!idsOrdenados && req.query.projectId && ORDENES_DE_PROYECTO.includes(sortKey)) {
            const pid = String(req.query.projectId);
            const [personas, rige, vinculos] = await Promise.all([
                User.find(filter).select("_id firstName lastName").lean(),
                contratosQueRigenDelProyecto(pid, hoyArgentina(), ["nombre_rol_frame", "reemplazo", "sueldo_jornada", "cantidad_jornadas_laborales", "dias_por_semana", "hora_inicio"]),
                sortKey === "rolEmpresa" ? UserProject.find({ projectId: pid }).select("userId nombre_rol_frame").lean() : Promise.resolve([]),
            ]);
            const rolPorPersona = new Map(vinculos.map((v) => [String(v.userId), v.nombre_rol_frame]));
            const valor = (id) => {
                const c = rige.get(id);
                if (sortKey === "ultimoContrato")
                    return fechaISO(c?.fecha_alta_contrato) || null;
                if (sortKey === "contratosProyecto")
                    return c?._total ?? 0;
                if (sortKey === "tipoContrato")
                    return c?.nombre_contrato || null;
                if (sortKey === "estadoContrato")
                    return c?.nombre_estado_empleado || null;
                if (sortKey === "reemplazo")
                    return c ? (c.reemplazo ? 1 : 0) : null;
                if (sortKey === "montoJornada")
                    return Number(c?.sueldo_jornada) > 0 ? Number(c.sueldo_jornada) : null;
                if (sortKey === "jornadas")
                    return Number(c?.cantidad_jornadas_laborales) > 0 ? Number(c.cantidad_jornadas_laborales) : null;
                if (sortKey === "diasPorSemana")
                    return Number(c?.dias_por_semana) > 0 ? Number(c.dias_por_semana) : null;
                if (sortKey === "horario")
                    return c?.hora_inicio || null;
                return rolPorPersona.get(id) || c?.nombre_rol_frame || null;
            };
            const comparar = new Intl.Collator("es", { sensitivity: "base", numeric: true }).compare;
            const nombre = (u) => `${u.firstName || ""} ${u.lastName || ""}`;
            const filas = personas.map((u) => ({ id: u._id, n: nombre(u), v: valor(String(u._id)) }));
            filas.sort((a, b) => {
                const av = a.v === null || a.v === "";
                const bv = b.v === null || b.v === "";
                if (av || bv)
                    return av === bv ? comparar(a.n, b.n) : av ? 1 : -1;
                const d = typeof a.v === "number" && typeof b.v === "number" ? a.v - b.v : comparar(String(a.v), String(b.v));
                // Desempate por nombre: estable entre páginas.
                return sortDir * d || comparar(a.n, b.n);
            });
            idsOrdenados = filas.slice(skip, skip + limitNum).map((f) => f.id);
        }
        if (idsOrdenados) {
            // La agregación ya paginó: acá solo se hidratan esos _id (el orden se reaplica más abajo).
            query = query.find({ _id: { $in: idsOrdenados } });
        }
        else if (CAMPOS_ORDENABLES[sortKey]) {
            const spec = {};
            for (const campo of CAMPOS_ORDENABLES[sortKey])
                spec[campo] = sortDir;
            // Desempate estable: sin esto dos usuarios con el mismo valor pueden repetirse o saltearse
            // entre páginas, porque Mongo no garantiza un orden para los empates.
            spec._id = 1;
            query = query.collation({ locale: "es", strength: 1 }).sort(spec).skip(skip).limit(limitNum);
        }
        else {
            query = query.sort({ _id: -1 }).skip(skip).limit(limitNum);
        }
        query = query.lean();
        const [users, total] = await Promise.all([query.exec(), User.countDocuments(filter).exec()]);
        // `find({_id: {$in: [...]}})` no respeta el orden del array: hay que reaplicarlo.
        if (idsOrdenados) {
            const posicion = new Map(idsOrdenados.map((id, i) => [String(id), i]));
            users.sort((a, b) => (posicion.get(String(a._id)) ?? 0) - (posicion.get(String(b._id)) ?? 0));
        }
        // Filter out projects that no longer exist for each user
        const cleanedUsers = users.map((u) => {
            if (u.metadata?.projects && Array.isArray(u.metadata.projects)) {
                u.metadata.projects = u.metadata.projects.filter((up) => up && up.projectId);
            }
            return u;
        });
        // Fast enrichment using populated data
        const enrichedUsers = cleanedUsers.map((userObj) => {
            const userSedeNames = new Set();
            const userRolFrameNames = new Set();
            if (userObj.metadata?.projects && Array.isArray(userObj.metadata.projects)) {
                for (const up of userObj.metadata.projects) {
                    if (!up || typeof up !== "object")
                        continue;
                    // Priority 1: Top level names (Fastest)
                    if (up.nombre_rol_frame)
                        userRolFrameNames.add(up.nombre_rol_frame);
                    if (up.nombre_sede)
                        userSedeNames.add(up.nombre_sede);
                    // Priority 2: From contracts (Only if needed or to ensure we have all history)
                    // We limit this to avoid heavy processing if contracts is large
                    if (Array.isArray(up.contracts)) {
                        for (const c of up.contracts) {
                            if (c.nombre_sede)
                                userSedeNames.add(c.nombre_sede);
                            if (c.nombre_rol_frame)
                                userRolFrameNames.add(c.nombre_rol_frame);
                        }
                    }
                }
            }
            // Priority 3: Roles frame propios del usuario (metadata.roles_frame, populado desde RoleFrame)
            if (Array.isArray(userObj.metadata?.roles_frame)) {
                for (const rf of userObj.metadata.roles_frame) {
                    if (rf?.name)
                        userRolFrameNames.add(rf.name);
                }
            }
            return {
                ...userObj,
                externalInfo: {
                    sedes: Array.from(userSedeNames),
                    rolFrames: Array.from(userRolFrameNames),
                },
            };
        });
        // Solicitudes de alta pendientes de las personas de ESTA página: se adjuntan a su ficha para
        // mostrarlas ahí (con el proyecto pedido) en lugar de listarlas como una tarjeta duplicada.
        const idsPagina = enrichedUsers.map((u) => u._id).filter(Boolean);
        /*
          LO QUE NO DEPENDE ENTRE SÍ, A LA VEZ. Las solicitudes pendientes de la página, el contrato que
          rige de cada persona del proyecto y los totales de la página iban en tres `await` en fila, y
          cada uno es una ida a Atlas: Gestionar Equipo pagaba la suma. Ahora se piden juntos.
        */
        const [pendientes, contratoQueRige, rigeEnElPicker, filasTotales, estadosFlujo] = await Promise.all([
            idsPagina.length > 0
                ? User.find({
                    "metadata.isSolicitud": true,
                    "metadata.solicitudStatus": "pendiente",
                    "metadata.solicitudUserId": { $in: idsPagina },
                })
                    .select("metadata.solicitudUserId metadata.projectIds metadata.startDate metadata.dueDate metadata.esRenovacion createdAt")
                    .populate({ path: "metadata.projectIds", select: "name", model: Project })
                    .lean()
                : Promise.resolve([]),
            teamTable ? contratosQueRigenDelProyecto(String(req.query.projectId), hoyArgentina(), CAMPOS_CONTRATO_TABLA) : Promise.resolve(null),
            picker && idsPagina.length > 0 ? contratosQueRigenDeLasPersonas(idsPagina, hoyArgentina()) : Promise.resolve(null),
            teamTable && idsPagina.length > 0
                ? UserProject.aggregate([
                    { $match: { userId: { $in: idsPagina } } },
                    { $unwind: { path: "$contracts", preserveNullAndEmptyArrays: false } },
                    { $match: { "contracts.estadoContrato": { $ne: "ANULADO" } } },
                    { $group: { _id: "$userId", jornadas: { $sum: { $ifNull: ["$contracts.cantidad_jornadas_laborales", 0] } }, contratos: { $sum: 1 } } },
                ])
                : Promise.resolve([]),
            // Para decir si el contrato que rige está «En proceso» o «Renovado» (ver `estadoDeRenovacion`).
            teamTable ? Info.find({ tenantId: req.tenantObjectId, type: "estado-empleado" }).select("name data.ordenDependencia").lean() : Promise.resolve([]),
        ]);
        const procesoTerminado = procesoTerminadoSegunEstados(estadosFlujo, claveEstado);
        /*
          EL CONTRATO QUE RIGE, ENTERO (`conContrato=true`). Lo pide «Agregar miembros al equipo»: muestra
          si la persona tiene un contrato vigente en otro proyecto y, si lo tiene, lo copia a este proyecto
          sin pasar por el wizard. Misma regla que el picker (`getContratoActivo`), pero con todos los campos
          del contrato, menos los pesados y los que son de un documento puntual.
        */
        const rigeCompleto = new Map();
        if (conContrato && idsPagina.length > 0) {
            const vinculos = await UserProject.find({ userId: { $in: idsPagina } }).select("userId nombre_proyecto contracts").lean();
            const porUsuario = new Map();
            for (const v of vinculos) {
                const lista = porUsuario.get(String(v.userId)) || [];
                for (const c of v.contracts || [])
                    lista.push({ ...c, nombre_proyecto: c.nombre_proyecto || v.nombre_proyecto || "" });
                porUsuario.set(String(v.userId), lista);
            }
            const hoy = hoyArgentina();
            for (const [id, lista] of porUsuario) {
                const c = getContratoActivo(lista, hoy);
                if (!c)
                    continue;
                const { constanciaAfipRaw: _raw, contenidoCustomContrato: _cc, contenidoCustomReleases: _cr, altaConstancia: _ac, ...liviano } = c;
                rigeCompleto.set(id, liviano);
            }
        }
        /*
          SIN CONTRATO EN ESTE PROYECTO: el último de cualquier otro (modo tabla). Hay gente en el equipo
          que no tiene contrato acá —el coordinador del proyecto, alguien asignado a mano— y la columna
          Contrato quedaba en «-» aunque la persona sí tuviera contratos en otro lado. Misma regla del que
          rige (`contratosQueRigenDeLasPersonas`): vigente si hay; si no, el más reciente. Sólo para los de
          la página que no tienen contrato acá: una consulta, y nada para el resto.
        */
        const sinContratoAca = teamTable ? idsPagina.filter((id) => !contratoQueRige?.get(String(id))) : [];
        const contratoEnOtroProyecto = sinContratoAca.length > 0 ? await contratosQueRigenDeLasPersonas(sinContratoAca, hoyArgentina(), ["nombre_contrato", "nombre_proyecto", "nombre_estado_empleado", "nombre_empresa_contrato", "nombre_empresa_release", "nombre_rol_frame", "nombre_categoria_sat"]) : new Map();
        /*
          DE QUÉ PROYECTO ES EL CONTRATO (modo tabla). Un contrato que entró con «Agregar con contrato
          vigente» es una copia del que la persona tiene en otro proyecto, y la tabla lo dice con un badge
          «Contrato de: X». Los copiados desde el 17/10/2026 lo traen guardado (`origenContrato`); los
          anteriores no, así que para ellos se deduce: el mismo contrato (misma alta y mismo tipo) en otro
          proyecto, cargado antes que éste. Una consulta por página, sólo para los que tienen contrato acá
          y no traen el origen.
        */
        if (teamTable && contratoQueRige) {
            const sinOrigen = idsPagina.filter((id) => { const r = contratoQueRige.get(String(id)); return r && !r.origenContrato; });
            if (sinOrigen.length > 0) {
                const vinculos = await UserProject.find({ userId: { $in: sinOrigen }, projectId: { $ne: new Types.ObjectId(String(req.query.projectId)) } })
                    .select("userId nombre_proyecto contracts.fecha_alta_contrato contracts.nombre_contrato contracts.fecha_carga contracts.estadoContrato")
                    .lean();
                for (const v of vinculos) {
                    const rige = contratoQueRige.get(String(v.userId));
                    if (!rige || rige.origenContrato)
                        continue;
                    const alta = fechaISO(rige.fecha_alta_contrato);
                    const cargaAca = String(rige.fecha_carga || "");
                    const gemelo = (v.contracts || []).find((c) => fechaISO(c.fecha_alta_contrato) === alta && String(c.nombre_contrato || "") === String(rige.nombre_contrato || "") && (!cargaAca || String(c.fecha_carga || "") < cargaAca));
                    if (gemelo)
                        rige.origenContrato = { nombre_proyecto: v.nombre_proyecto || "", proyecto_id: null, fecha_alta_contrato: alta, inferido: true };
                }
            }
        }
        const solicitudesPorUsuario = new Map();
        if (idsPagina.length > 0) {
            pendientes.forEach((s) => {
                const dueño = String(s.metadata?.solicitudUserId || "");
                if (!dueño)
                    return;
                const lista = solicitudesPorUsuario.get(dueño) || [];
                lista.push({
                    _id: String(s._id),
                    proyectos: (s.metadata?.projectIds || []).map((p) => ({ _id: String(p?._id || p), name: p?.name || "" })).filter((p) => p.name),
                    startDate: s.metadata?.startDate || "",
                    dueDate: s.metadata?.dueDate || "",
                    createdAt: s.createdAt,
                    esRenovacion: !!s.metadata?.esRenovacion,
                });
                solicitudesPorUsuario.set(dueño, lista);
            });
        }
        /*
          LAS JORNADAS DE TODA LA CARRERA, COMO NÚMERO Y NO COMO HISTORIAL.
    
          La vista de tarjetas del equipo muestra la suma de `cantidad_jornadas_laborales` de TODOS los
          proyectos de la persona. En el modo tabla ya no viajan los otros proyectos, así que ese total se
          calcula donde están los datos: una sola agregación para toda la página, en vez de arrastrar
          cientos de contratos por fila para sumar dos números.
        */
        /*
          EL CONTRATO QUE RIGE DE CADA UNO, ya elegido por Mongo. Ver el comentario del modo tabla: es lo
          único que la tabla muestra de todo el historial, y viene con su posición y con el total.
        */
        /*
          MODO SELECTOR: el contrato que rige hoy de cada persona de ESTA página, con todos sus proyectos
          juntos. Son las dos fechas que la fila muestra («Vigente · Alta 3/2/2025 · Baja —»).
        */
        // Quién cargó cada solicitud (ver `solicitantesDe`); sólo cuando se piden solicitudes.
        const solicitantes = req.query.solicitudAny === "true" ? await solicitantesDe(req.tenantObjectId, enrichedUsers) : new Map();
        const totalesPorUsuario = new Map();
        for (const f of filasTotales)
            totalesPorUsuario.set(String(f._id), { jornadas: Number(f.jornadas) || 0, contratos: Number(f.contratos) || 0 });
        // La antigüedad según ARCA (Documentos → Antigüedad ARCA), por CUIL: la ficha la prefiere a la suma
        // de jornadas de WeProdu. En modo tabla no viaja el CUIL (ni hace falta la antigüedad).
        const antiguedadArca = teamTable ? new Map() : await antiguedadArcaPorCuil(req.tenantObjectId, enrichedUsers.map((u) => String(u.metadata?.cuit || "")));
        /*
          EL TILDE DE «NOMBRE VALIDADO EN ARCA» EN LA TABLA DEL EQUIPO (15/11/2026). En modo tabla el CUIL no
          viaja (se excluye a propósito), y sin él el tilde no puede decidir: se resuelve acá con la misma regla
          que `estadoNombreArca` del front y se manda sólo el resultado.
        */
        const nombreArcaDe = new Map();
        if (teamTable && idsPagina.length > 0) {
            const conCuit = await User.find({ _id: { $in: idsPagina } }).select("metadata.cuit metadata.sinCuit metadata.nombreValidadoArcaAt").lean();
            for (const p of conCuit) {
                const cuit = String(p.metadata?.cuit || "");
                nombreArcaDe.set(String(p._id), !cuit || p.metadata?.sinCuit || !cuitEsValido(cuit) ? "no_aplica" : p.metadata?.nombreValidadoArcaAt ? "validado" : "sin_validar");
            }
        }
        res.json({
            users: enrichedUsers.map((u) => {
                const totales = totalesPorUsuario.get(String(u._id));
                const rige = contratoQueRige?.get(String(u._id)) || null;
                return {
                    ...u,
                    antiguedadArca: antiguedadArca.get(String(u.metadata?.cuit || "").replace(/\D/g, "")) || null,
                    // Sólo en modo tabla. `lastContractIndex` es la posición en el array del UserProject: es lo
                    // que esperan editar, descargar y subir documentación.
                    ...(teamTable
                        ? {
                            nombreArca: nombreArcaDe.get(String(u._id)) || "no_aplica",
                            contractCount: rige?._total ?? 0,
                            // El que rige es el último: para un contrato viejo no hay posterior; para uno del sistema,
                            // es renovación si la persona tiene más de un contrato en el proyecto.
                            lastContract: rige
                                ? {
                                    ...rige,
                                    renovacion: estadoDeRenovacion({
                                        contrato: { ...rige, delSistema: !!(rige.solicitudId || rige.origen === "agregar_miembro") },
                                        contratos: (rige._total ?? 0) > 1 ? [{ fecha_alta_contrato: "1900-01-01", fecha_baja_contrato: "1900-01-01", delSistema: false }, { ...rige, delSistema: !!(rige.solicitudId || rige.origen === "agregar_miembro") }] : [{ ...rige, delSistema: !!(rige.solicitudId || rige.origen === "agregar_miembro") }],
                                        hoy: hoyArgentina(),
                                        procesoTerminado,
                                        renovacionPedida: (solicitudesPorUsuario.get(String(u._id)) || []).some((s) => s.esRenovacion),
                                    }),
                                }
                                : null,
                            lastContractIndex: rige?._indice ?? -1,
                            // Sólo cuando no tiene contrato en este proyecto (ver `contratoEnOtroProyecto`).
                            contratoEnOtroProyecto: rige ? null : contratoEnOtroProyecto.get(String(u._id)) || null,
                        }
                        : {}),
                    // Sólo en modo selector: las dos fechas del contrato que rige hoy, o null si no tiene ninguno.
                    ...(picker ? { contratoQueRige: rigeEnElPicker?.get(String(u._id)) ?? null } : {}),
                    // Con `conContrato`: el que rige entero (ver arriba), o null si no tiene ninguno.
                    ...(conContrato ? { contratoQueRige: rigeCompleto.get(String(u._id)) ?? null } : {}),
                    // `jornadasTotales`/`contratosTotales` sólo existen en el modo tabla; quien no los recibe
                    // sigue sumando sobre `metadata.projects` como siempre.
                    metadata: totales ? { ...u.metadata, jornadasTotales: totales.jornadas, contratosTotales: totales.contratos } : u.metadata,
                    solicitudesPendientes: solicitudesPorUsuario.get(String(u._id)) || [],
                    ...(solicitantes.size > 0 && u.metadata?.solicitudCreadaPor ? { solicitante: solicitantes.get(String(u.metadata.solicitudCreadaPor)) || null } : {}),
                };
            }),
            pagination: {
                page: Number(page),
                limit: Number(limit),
                total,
                pages: Math.ceil(total / Number(limit)),
            },
        });
    }
    catch (error) {
        console.error("Get users error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  GET /users/roles-frame-counts — cuánta gente tiene cada rol empresa.

  Lo pide el filtro por rol del buscador de personas: sin el número, es una lista de trescientas
  especialidades donde la mayoría no filtra nada, se elige una, la lista queda vacía y no hay forma
  de saber si el filtro está mal o si de verdad no hay nadie.

  Se contaba en el teléfono recorriendo la lista completa de personas. Ahora es una agregación: el
  trabajo queda en Mongo y lo que viaja son ~300 renglones de «nombre + número».

  CUENTA CON EL MISMO CRITERIO QUE DESPUÉS FILTRA (`?rolFrame=`): el rol figura en el vínculo con
  un proyecto, en alguno de sus contratos, o es un rol propio de la ficha. `$setUnion` deja una sola
  aparición por persona, así que el `$sum: 1` de abajo cuenta personas y no vínculos.
*/
router.get("/roles-frame-counts", requireTenant, authenticateToken, requireAnyPermission("admin_users:view", MOBILE_USERS), async (req, res) => {
    try {
        const filas = await User.aggregate([
            { $match: { tenantId: req.tenantObjectId, "metadata.activo": true } },
            {
                $lookup: {
                    from: UserProject.collection.name,
                    localField: "metadata.projects",
                    foreignField: "_id",
                    as: "_ups",
                    pipeline: [{ $project: { _id: 0, r: "$nombre_rol_frame", cr: { $map: { input: { $ifNull: ["$contracts", []] }, as: "c", in: "$c.nombre_rol_frame" } } } }],
                },
            },
            {
                $lookup: {
                    from: RoleFrame.collection.name,
                    localField: "metadata.roles_frame",
                    foreignField: "_id",
                    as: "_rfs",
                    pipeline: [{ $project: { _id: 0, name: 1 } }],
                },
            },
            {
                $project: {
                    roles: {
                        $setUnion: [{ $ifNull: ["$_ups.r", []] }, { $reduce: { input: { $ifNull: ["$_ups.cr", []] }, initialValue: [], in: { $concatArrays: ["$value", { $ifNull: ["$this", []] }] } } }, { $ifNull: ["$_rfs.name", []] }],
                    },
                },
            },
            { $unwind: "$roles" },
            { $match: { roles: { $nin: [null, ""] } } },
            { $group: { _id: "$roles", count: { $sum: 1 } } },
            { $sort: { count: -1 } },
        ]);
        res.json(filas.map((f) => ({ name: String(f._id), count: Number(f.count) || 0 })));
    }
    catch (error) {
        console.error("Get roles frame counts error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/**
 * Los campos del contrato que arma cada fila de `contracts-overview` (ver `fullRows`). Si la fila
 * empieza a usar otro, hay que sumarlo acá: lo que no está no viaja.
 */
const CAMPOS_FILA_CONTRATO = [
    "_id", "nombre_contrato", "nombre_estado_empleado", "nombre_sede", "areaShiftAssignments", "areaId", "shiftId", "nombre_area", "nombre_turno", "reemplazo", "empleado_id_reemplezado", "motivoReemplazoId",
    "fecha_alta_contrato", "fecha_baja_contrato", "estadoContrato", "fecha_carga", "sueldo_mano", "cantidad_jornadas_laborales", "hora_inicio", "hora_fin",
    "altaDocumentoUrl", "altaDocumentoNombre", "altaArcaPresentada",
    // Las operaciones sobre la relación en ARCA (Modificaciones y Bajas): la columna «ARCA» las muestra.
    "bajaArcaPresentada", "modificacionArcaPresentada", "anulacionArcaPresentada",
    "constanciaVigenciaDesde", "constanciaVigenciaHasta", "constanciaVerificador", "constanciaAfipEstado", "constanciaAfipConsultadaAt", "constanciaAfipDropboxSubidaAt", "constanciaAfipCuits",
    "firmaContratoUrl", "firmaContratoNombre", "firmaReleases", "firmaGeneradoAt", "firmaReleasesGeneradoAt", "firmaEnviadaAt",
    "contenidoCustomContrato", "contenidoCustomReleases",
    "empresaContratoId", "empresaReleaseId", "nombre_empresa_contrato", "nombre_empresa_release", "modalidadId", "nombre_modalidad",
    "categoria_sat_id", "rol_frame_id", "sede_id", "tipo_contrato_id", "sucursalArcaId", "actividadArca",
    "obraSocialId", "obraSocialOrigen", "obraSocialConstatadaEn", "obraSocialConstatadaEl", "obraSocialNoFigura", "obraSocialBloqueada",
    "sinCuitValidacion", "puestoDesempenado", "contrato_id",
    // «Rol empresa» del listado (16/12/2026, pedido del usuario).
    "nombre_rol_frame",
    // La solicitud que lo originó: de ella sale el comentario de quien pidió el alta y si es una renovación.
    "solicitudId",
    // La retribución pactada de ARCA sale de uno de estos según la modalidad de liquidación (`retribucionPactada.ts`).
    "sueldo_jornada", "sueldo_bruto", "sueldo_neto", "sueldo_diario_neto", "dias_semana", "dias_por_semana", "dias_rotativos", "fechas_trabajadas",
];
const PROYECCION_FILA_CONTRATO = Object.fromEntries(CAMPOS_FILA_CONTRATO.map((k) => [`c.${k}`, 1]));
/*
 * GET /users/solicitudes-pendientes - Las solicitudes que todavía no son un contrato, para el padrón de
 * Contratados (05/11/2026: «una vez hecha la solicitud ya deben aparecer»). El contrato recién se crea
 * al aprobarla, así que hasta entonces la fila sale de la solicitud. Con el permiso de Contratos, y no
 * con el de `solicitudes-overview`: quien mira Contratos no siempre puede entrar a Solicitudes.
 *
 * Una fila por solicitud, con sus proyectos juntos (como `solicitudes-overview`). El CUIT es el de la
 * PERSONA (`solicitudUserId`): una solicitud de la app no lo trae.
 */
router.get("/solicitudes-pendientes", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        const clientId = req.query.clientId ? String(req.query.clientId) : "";
        const projectId = req.query.projectId ? String(req.query.projectId) : "";
        // Sin estado también es pendiente: las solicitudes viejas no lo traen.
        const and = [{ tenantId: req.tenantObjectId }, { "metadata.isSolicitud": true }, { "metadata.solicitudStatus": { $in: ["pendiente", null] } }];
        if (projectId)
            and.push({ "metadata.projectIds": Types.ObjectId.isValid(projectId) ? new Types.ObjectId(projectId) : projectId });
        else if (clientId)
            and.push({ "metadata.projectIds": { $in: await Project.find({ tenantId: req.tenantObjectId, clientId }).distinct("_id") } });
        const docs = await User.find({ $and: and })
            .select("firstName lastName email createdAt metadata.fullName metadata.cuit metadata.solicitudUserId metadata.projectIds metadata.startDate metadata.dueDate metadata.nombre_contrato metadata.esRenovacion metadata.comentarios metadata.schedule metadata.solicitudCreadaPor metadata.areaShiftAssignments metadata.isReplacement metadata.replacedUserId metadata.motivoReemplazoId metadata.roles_frame")
            .populate({ path: "metadata.projectIds", select: "name clientId metadata.centroCostoId metadata.centroCostoEmpresaTangoId", model: Project, populate: { path: "clientId", select: "name", model: Client } })
            .sort({ createdAt: -1 })
            .lean();
        // El badge del centro de costo al lado del proyecto, como en los contratos del padrón (08/11/2026).
        await resolverCentroCostoDeProyectos(docs.flatMap((s) => (s.metadata?.projectIds || []).filter((p) => p && typeof p === "object")));
        const idsPersonas = [...new Set(docs.map((s) => String(s.metadata?.solicitudUserId || "")).filter((id) => Types.ObjectId.isValid(id)))];
        const personas = idsPersonas.length > 0 ? await User.find({ _id: { $in: idsPersonas } }).select("metadata.cuit metadata.sinCuit").lean() : [];
        const personaDe = new Map(personas.map((p) => [String(p._id), p]));
        // «Horario» y «Solicitó» del padrón (11/11/2026), como en Solicitudes.
        const solicitantes = await solicitantesDe(req.tenantObjectId, docs);
        // «Reemplazo», «Reemplaza a» y «Motivo» del padrón (11/12/2026).
        const reemplazoDeSolicitud = await reemplazosDeSolicitudes(req.tenantObjectId, docs);
        /*
          «ÁREA / TURNO» TAMBIÉN EN LA SOLICITUD (15/11/2026, pedido del usuario): se eligen al pedirla
          (`metadata.areaShiftAssignments`), así que el padrón los muestra antes de aprobar, igual que en un
          contrato (`areasTurnos` de contracts-overview). Tres consultas para todas las solicitudes.
        */
        const asignacionesDe = (s) => (s.metadata?.areaShiftAssignments || []).filter((a) => a?.areaId).map((a) => ({ areaId: String(a.areaId), shiftIds: (a.shiftIds || []).map(String), sedeId: Number(a.sedeId) > 0 ? Number(a.sedeId) : null }));
        const todasLasAsignaciones = docs.flatMap(asignacionesDe);
        const idsArea = [...new Set(todasLasAsignaciones.map((a) => a.areaId).filter((id) => Types.ObjectId.isValid(id)))];
        const idsTurno = [...new Set(todasLasAsignaciones.flatMap((a) => a.shiftIds).filter((id) => Types.ObjectId.isValid(id)))];
        const idsSede = [...new Set(todasLasAsignaciones.map((a) => a.sedeId).filter((id) => id !== null))];
        const [areasSol, turnosSol, sedesSol] = await Promise.all([
            idsArea.length ? Area.find({ _id: { $in: idsArea.map((id) => new Types.ObjectId(id)) } }).select("name").lean() : [],
            idsTurno.length ? Shift.find({ _id: { $in: idsTurno.map((id) => new Types.ObjectId(id)) } }).select("name").lean() : [],
            idsSede.length ? Info.find({ type: "sede", "data.id": { $in: idsSede } }).select("name data.id").lean() : [],
        ]);
        const nombreArea = new Map(areasSol.map((a) => [String(a._id), String(a.name || "")]));
        const nombreTurno = new Map(turnosSol.map((t) => [String(t._id), String(t.name || "")]));
        const nombreSede = new Map(sedesSol.map((sd) => [Number(sd.data?.id), String(sd.name || "")]));
        // «Rol empresa» de la solicitud: los roles que se pidieron (`metadata.roles_frame`, ids de RoleFrame).
        const idsRolesSol = [...new Set(docs.flatMap((s) => (s.metadata?.roles_frame || []).map(String)).filter((id) => Types.ObjectId.isValid(id)))];
        const rolesSol = idsRolesSol.length ? await RoleFrame.find({ _id: { $in: idsRolesSol.map((id) => new Types.ObjectId(id)) } }).select("name").lean() : [];
        const nombreRolSol = new Map(rolesSol.map((x) => [String(x._id), String(x.name || "")]));
        const areasTurnosDe = (s) => asignacionesDe(s).map((a) => ({ area: nombreArea.get(a.areaId) || "Área", turnos: a.shiftIds.map((id) => nombreTurno.get(id) || "").filter(Boolean), sede: a.sedeId !== null ? nombreSede.get(a.sedeId) || "" : "" }));
        res.json({
            solicitudes: docs.map((s) => {
                const proyectos = (s.metadata?.projectIds || []).filter((p) => p && typeof p === "object");
                const persona = personaDe.get(String(s.metadata?.solicitudUserId || ""));
                const cliente = proyectos[0]?.clientId;
                return {
                    _id: String(s._id),
                    nombre: s.metadata?.fullName || `${s.firstName || ""} ${s.lastName || ""}`.trim() || s.email || "",
                    email: s.email || "",
                    cuit: persona?.metadata?.cuit || s.metadata?.cuit || "",
                    sinCuit: persona?.metadata?.sinCuit === true,
                    clientId: cliente?._id ? String(cliente._id) : "",
                    clientName: cliente?.name || "",
                    projectId: proyectos[0]?._id ? String(proyectos[0]._id) : "",
                    projectName: proyectos.map((p) => p.name).filter(Boolean).join(", "),
                    centroCosto: proyectos[0] ? etiquetaCentroCostoDe(proyectos[0]) : "",
                    nombreContrato: s.metadata?.nombre_contrato || "",
                    rolEmpresa: (s.metadata?.roles_frame || []).map((id) => nombreRolSol.get(String(id)) || "").filter(Boolean).join(", "),
                    desde: s.metadata?.startDate || "",
                    hasta: s.metadata?.dueDate || "",
                    creadaEl: s.createdAt,
                    esRenovacion: !!s.metadata?.esRenovacion,
                    comentarios: s.metadata?.comentarios || "",
                    horario: s.metadata?.schedule || "",
                    solicitante: s.metadata?.solicitudCreadaPor ? solicitantes.get(String(s.metadata.solicitudCreadaPor)) || null : null,
                    areasTurnos: areasTurnosDe(s),
                    reemplazo: !!s.metadata?.isReplacement,
                    reemplazaA: reemplazoDeSolicitud.get(String(s._id))?.reemplazaA || "",
                    motivoReemplazo: reemplazoDeSolicitud.get(String(s._id))?.motivo || "",
                };
            }),
        });
    }
    catch (error) {
        console.error("Solicitudes pendientes error:", error);
        res.status(500).json({ error: "No se pudieron leer las solicitudes pendientes." });
    }
});
/*
 * GET /users/contracts-overview - Listado global de contratos (Contratos, la página que no está
 * atada a un proyecto). A diferencia de GET /users (que pagina por usuario), acá cada fila es un
 * (usuario × proyecto) con su contrato ACTIVO (mismo criterio que Gestionar Equipo:
 * `getContratoActivo`), con Cliente/Proyecto/Sede resueltos. Se arma consultando `UserProject`
 * directamente (tiene `userId` y `projectId` propios) en vez de pasar por `User.metadata.projects`.
 */
router.get("/contracts-overview", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        const isSuperAdmin = req.user?.roles.some((r) => r.toLowerCase() === "superadmin");
        const projectFilter = isSuperAdmin ? {} : { tenantId: req.tenantObjectId };
        if (req.query.clientId)
            projectFilter.clientId = req.query.clientId;
        if (req.query.projectId)
            projectFilter._id = req.query.projectId;
        // Se traen los proyectos con sus empresas (contrato/release) para poder ofrecer la descarga por
        // empresa en la tabla (igual que /all-contracts), no solo sus ids.
        const projectsList = await Project.find(projectFilter).select("_id name clientId contratoEmpresas releaseEmpresas").lean();
        if (projectsList.length === 0) {
            res.json({ rows: [], total: 0, page: 1, totalPages: 1 });
            return;
        }
        const projectIds = projectsList.map((p) => p._id);
        // Empresas por proyecto, con fallback a todas las del ABM cuando el proyecto no tiene ninguna
        // configurada (mismo criterio que GET /:id/all-contracts, si no no habría con qué generar el PDF).
        const companies = await Company.find({}).select("razonSocial").lean();
        const companyMap = new Map(companies.map((c) => [String(c._id), c.razonSocial]));
        const allEmpresas = companies.map((c) => ({ id: String(c._id), label: c.razonSocial || "" })).filter((e) => e.label);
        const toEmpresas = (ids = []) => {
            const fromProject = (ids || []).map((id) => ({ id: String(id), label: companyMap.get(String(id)) || "" })).filter((e) => e.label);
            return fromProject.length > 0 ? fromProject : allEmpresas;
        };
        const empresasPorProyecto = new Map();
        projectsList.forEach((p) => empresasPorProyecto.set(String(p._id), { contratoEmpresas: toEmpresas(p.contratoEmpresas), releaseEmpresas: toEmpresas(p.releaseEmpresas) }));
        /*
          LA EMPRESA DEL RELEASE, CUANDO EL PROYECTO TIENE UNA SOLA, YA VIENE ELEGIDA. No hay nada que
          decidir, y pedir que se elija fila por fila era trabajo de más. Es la misma que usa la
          generación cuando no hay ninguna guardada (`generarReleasePdf` toma la primera del proyecto),
          así que lo que se ve es lo que va a salir.
    
          Solo con UNA configurada EN EL PROYECTO: `toEmpresas` cae a todas las del tenant cuando el
          proyecto no tiene ninguna, y una sola por ese camino no es una elección del proyecto.
        */
        const releaseUnicaPorProyecto = new Map();
        const contratoPorDefectoDe = new Map(projectsList.filter((p) => (p.contratoEmpresas || []).length >= 1).map((p) => [String(p._id), String(p.contratoEmpresas[0])]));
        projectsList.forEach((p) => {
            const propias = toEmpresas(p.releaseEmpresas);
            // Con varias, la por defecto: la primera de la lista del proyecto (06/12/2026, pedido del usuario).
            const primera = (p.releaseEmpresas || []).length >= 1 ? propias.find((e) => e.id === String(p.releaseEmpresas[0])) : undefined;
            if (primera)
                releaseUnicaPorProyecto.set(String(p._id), primera);
        });
        const tFase1 = Date.now();
        // FASE 1 — barrido liviano. Hay que recorrer TODOS los contratos de todas las personas para
        // elegir el activo y aplicar los filtros, pero de cada contrato alcanzan seis campos: traer el
        // contrato entero movía ~3,6 MB por una página de 25 filas y la consulta se pasaba del
        // socketTimeout (500). Los datos completos se piden en la FASE 2, solo para la página devuelta.
        //
        // Va por aggregate con claves de UNA letra en vez de un select: con ~4000 contratos, repetir los
        // nombres largos de los campos en cada uno pesa más que los valores (medido: 1017 KB con select
        // contra 630 KB así). Se renombran a los nombres reales apenas llegan, así el resto del handler
        // no se entera.
        //
        // Las fechas van siempre (definen cuál es el contrato activo), pero el nombre del contrato, el
        // estado y el flag de reemplazo solo se traen si hay un filtro que los mire: sin filtros, pedirlos
        // es casi la mitad del payload para nada.
        // Orden por columna de la tabla (ver `components/ui/OrdenTabla` en el front). Sólo columnas que
        // salen de esta fase: ordenar la página ya recortada sería ordenar 25 filas, no el listado.
        const COLUMNAS_ORDEN = ["usuario", "cuit", "contratos", "cliente", "proyecto", "rolEmpresa", "estado", "contrato", "estadoContrato", "reemplazo", "altaBaja", "fechaCarga"];
        const ordenColumna = COLUMNAS_ORDEN.includes(String(req.query.sort || "")) ? String(req.query.sort) : "";
        const ordenSigno = req.query.dir === "desc" ? -1 : 1;
        const necesitaNombreContrato = !!req.query.tipoContrato || !!req.query.tiposContrato || !!req.query.search || ordenColumna === "contrato";
        const necesitaEstado = !!req.query.estadoContrato || !!req.query.estados || ordenColumna === "estadoContrato";
        const necesitaReemplazo = !!req.query.reemplazo || ordenColumna === "reemplazo";
        // La empleadora solo se trae si se está filtrando por ella (contexto Empresa): sin filtro, pedirla
        // sería payload de la fase 1 para nada, que es justamente lo que esta fase evita.
        const necesitaEmpresa = !!req.query.empresaContratoId;
        /*
          `origen=sistema`: sólo los contratos creados en WeProdu —aprobados desde Solicitudes (`solicitudId`)
          o desde «Agregar miembro» (`origen`)—. Lo usa Contratos: los importados de FRAME/WP confundían.
        */
        const soloDelSistema = req.query.origen === "sistema";
        /**
         * `todosLosContratos=true` (Contratados, 05/11/2026): CADA contrato, en cualquier estado, no sólo el
         * que rige. Es el padrón: una fila por contrato desde que se aprueba la solicitud.
         */
        const todosLosContratos = req.query.todosLosContratos === "true";
        /** `renovables=true` (Renovaciones): sólo los vencidos que de verdad están sin renovar. */
        const soloRenovables = req.query.renovables === "true";
        // `x`: la lápida de un contrato anulado (etapa 2b). Se manda para saltearla sin reindexar.
        const camposContrato = { a: "$$x.fecha_alta_contrato", b: "$$x.fecha_baja_contrato", g: "$$x.fecha_carga", x: "$$x.estadoContrato" };
        if (necesitaNombreContrato)
            camposContrato.n = "$$x.nombre_contrato";
        // Si vino por Solicitudes o por «Agregar miembro», siempre: distingue un contrato viejo de una renovación.
        const delSistemaExpr = { $or: [{ $gt: ["$$x.solicitudId", null] }, { $eq: ["$$x.origen", "agregar_miembro"] }] };
        camposContrato.o = delSistemaExpr;
        // El estado lo necesita la regla de renovación (ver `estadoDeRenovacion`), pero sólo de los contratos
        // del sistema: para los viejos no se mira. Mandarlo en todos era 50 KB más por pedido (0,6 s desde Atlas).
        camposContrato.e = necesitaEstado ? "$$x.nombre_estado_empleado" : { $cond: [delSistemaExpr, "$$x.nombre_estado_empleado", null] };
        if (necesitaReemplazo)
            camposContrato.m = "$$x.reemplazo";
        if (necesitaEmpresa)
            camposContrato.q = "$$x.empresaContratoId";
        // Renovaciones no lista los contratos que trajo el pase de ARCA (06/12/2026, decisión del usuario): son historia.
        if (soloRenovables)
            camposContrato.h = "$$x.creadoDesdeArca.historico";
        /*
          LAS BANDEJAS FILTRAN EN MONGO, NO EN NODE.
    
          Con `estados` (Contratos › Trámite impositivo, Generar Documentos, Para Firmar) una fila sólo
          puede salir de un vínculo que tenga algún contrato en esos estados; los demás se barrían enteros
          para descartarlos acá. Medido en el tenant demo: 867 vínculos y 7517 contratos (926 KB, 10,8 s)
          para quedarse con 64 vínculos (320 KB, 4 s). El peso es lo que tarda contra Atlas.
    
          Los estados se piden por su nombre canónico (`estadoCanonico`: alias, mayúsculas, acentos), y
          Mongo compara texto crudo. Por eso primero se piden los nombres crudos que existen (un `distinct`
          de seis valores, 70 ms) y se filtra con los que caen en lo pedido: un contrato guardado como
          «Falta pedido de AFIP» sigue entrando en «Pedido de ARCA», igual que antes.
        */
        const estadosPedidos = req.query.estados
            ? String(req.query.estados)
                .split(",")
                .map((e) => estadoCanonico(e.trim()))
                .filter(Boolean)
            : [];
        let nombresCrudosBandeja = null;
        if (estadosPedidos.length > 0) {
            const nombres = await UserProject.distinct("contracts.nombre_estado_empleado", { projectId: { $in: projectIds } });
            nombresCrudosBandeja = nombres.map((n) => String(n ?? "")).filter((n) => estadosPedidos.includes(estadoCanonico(n)));
        }
        /*
          VARIAS PERSONAS EN UN SOLO PEDIDO (13/12/2026): `busquedas=a,b,c` deja las filas cuyo nombre o email coincide con
          CUALQUIERA. Lo usan las bandejas de firma para mostrar el contrato de la persona de un recibo de sueldo: con
          `search` era un pedido por persona y cada uno recorre todos los contratos (medio minuto por persona con el server
          cargado). La respuesta lo confirma con `busquedasAplicadas`: un server anterior ignora el parámetro.
        */
        const busquedas = req.query.busquedas ? String(req.query.busquedas).split(",").map((b) => b.trim()).filter(Boolean).slice(0, 200) : [];
        /*
          Un CUIT (11 dígitos) se compara con el de la persona por dígitos (13/12/2026: las bandejas de firma piden los
          contratos de cada página por el CUIT del nombre del archivo); lo demás, contra el nombre o el email. Las personas
          que coinciden se calculan UNA vez, y las demás se descartan al principio de la vuelta, sin armar sus contratos.
        */
        const busquedasCuit = new Set(busquedas.filter((b) => /^\d{11}$/.test(b)));
        const busquedasRegex = busquedas.filter((b) => !busquedasCuit.has(b)).map((b) => new RegExp(createFuzzySearchRegex(b), "i"));
        /*
          LAS PERSONAS BUSCADAS SE FILTRAN ANTES DE LEER SUS CONTRATOS (13/12/2026): el peso de este pedido es lo que viaja desde
          Atlas (los contratos de todos los vínculos). Con `busquedas` se buscan primero las personas (una consulta liviana a
          users, sólo el _id) y se leen únicamente sus vínculos: una página de las bandejas de firma pasa de recorrer todo a
          unas decenas de personas. Lo de abajo (`usuariosBuscados`) confirma con el nombre completo.
        */
        /*
          CONTRATOS POR SU CÓDIGO (13/12/2026, «por qué en Para firmar aparece gente sin contrato como Garavano»). Las bandejas
          de firma pedían los contratos de cada página por la PERSONA de cada archivo, y eso trae su historia entera: 50
          archivos eran 2654 contratos (8 MB) y el tope de 1500 filas dejaba afuera a algunos (Garavano tiene 124). Casi todo
          archivo trae el código «ID-000123» de su contrato (en el contrato, cada release y la constancia de alta): con
          `codigos=ID-…,ID-…` vuelven sólo esos contratos. Se combina con `busquedas` (los archivos sin código, como los
          recibos), que siguen trayendo todo lo de la persona. La respuesta lo confirma con `codigosAplicados`.
        */
        const codigos = req.query.codigos
            ? [...new Set(String(req.query.codigos).split(",").map((c) => c.trim().toUpperCase()).filter((c) => /^ID-\d{6,}$/.test(c)))].slice(0, 300)
            : [];
        const codigosPedidos = new Set(codigos);
        /** Vínculo → índices de sus contratos cuya constancia de alta tiene uno de los códigos. */
        const constanciasPorCodigo = new Map();
        let vinculosPorCodigo = [];
        if (codigos.length) {
            const reCodigos = new RegExp(`(${codigos.join("|")})(?!\\d)`, "i");
            const [vinculos, constancias] = await Promise.all([
                UserProject.find({ projectId: { $in: projectIds }, $or: [{ "contracts.firmaContratoNombre": reCodigos }, { "contracts.firmaReleases.nombre": reCodigos }] })
                    .select("_id")
                    .lean(),
                ConstanciaArca.find({ tenantId: req.tenantObjectId, "documento.codigo": { $in: codigos } })
                    .select("userProjectId contractIndex")
                    .lean(),
            ]);
            for (const c of constancias) {
                const k = String(c.userProjectId);
                constanciasPorCodigo.set(k, (constanciasPorCodigo.get(k) || new Set()).add(Number(c.contractIndex) || 0));
            }
            vinculosPorCodigo = [...new Map([...vinculos.map((v) => v._id), ...constancias.map((c) => c.userProjectId)].map((id) => [String(id), id])).values()];
        }
        const idsVinculosPorCodigo = new Set(vinculosPorCodigo.map((id) => String(id)));
        /** El código del contrato, de su documento o de un release. */
        const codigosDelContrato = (c) => [c.firmaNombre, ...(Array.isArray(c.releasesNombres) ? c.releasesNombres : [])].map((n) => /ID-\d{6,}/i.exec(String(n || ""))?.[0]?.toUpperCase() || "").filter(Boolean);
        if (codigos.length) {
            camposContrato.f = "$x.firmaContratoNombre";
            camposContrato.rl = "$x.firmaReleases.nombre";
        }
        let idsBuscados = null;
        if (busquedas.length) {
            const cuitsConGuiones = [...busquedasCuit].flatMap((d) => [d, `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}`]);
            const porTexto = busquedas
                .filter((b) => !busquedasCuit.has(b))
                .map((b) => ({ $regex: createFuzzySearchRegex(b), $options: "i" }))
                .flatMap((re) => [{ firstName: re }, { lastName: re }, { email: re }, { "metadata.fullName": re }]);
            const encontrados = await User.find({ $or: [...porTexto, ...(cuitsConGuiones.length ? [{ "metadata.cuit": { $in: cuitsConGuiones } }] : [])] })
                .select("_id")
                .lean();
            idsBuscados = encontrados.map((u) => u._id);
        }
        // Por proyecto, en paralelo (17/12/2026): el padrón entero trae ~1500 vínculos con sus contratos por un solo caño a Atlas.
        const membershipsRaw = await enTandasParalelas(projectIds, Math.max(1, Math.ceil(projectIds.length / 20)), (tanda) => UserProject.aggregate([
            {
                $match: {
                    projectId: { $in: tanda },
                    // Las personas buscadas y/o los vínculos de los códigos pedidos.
                    ...(idsBuscados || codigos.length ? { $and: [{ $or: [{ userId: { $in: idsBuscados || [] } }, { _id: { $in: vinculosPorCodigo } }] }] } : {}),
                    ...(nombresCrudosBandeja ? { "contracts.nombre_estado_empleado": { $in: nombresCrudosBandeja } } : {}),
                    // El padrón sin estados barrería todos los vínculos: los que sólo tienen contratos importados no viajan.
                    // Con $elemMatch: sobre un array, «solicitudId: {$ne: null}» exigiría que NINGÚN contrato sea nulo.
                    ...(todosLosContratos && soloDelSistema ? { $or: [{ contracts: { $elemMatch: { solicitudId: { $exists: true, $ne: null } } } }, { "contracts.origen": "agregar_miembro" }] } : {}),
                },
            },
            {
                $project: {
                    p: "$projectId",
                    u: "$userId",
                    r: "$nombre_rol_frame",
                    c: { $map: { input: { $ifNull: ["$contracts", []] }, as: "x", in: camposContrato } },
                },
            },
        ]).exec());
        const memberships = membershipsRaw.map((d) => ({
            _id: d._id,
            projectId: d.p,
            userId: d.u,
            nombre_rol_frame: d.r,
            contracts: (d.c || []).map((c) => ({ estadoContrato: c.x, fecha_alta_contrato: c.a, fecha_baja_contrato: c.b, fecha_carga: c.g, nombre_contrato: c.n, nombre_estado_empleado: c.e, reemplazo: c.m, empresaContratoId: c.q, delSistema: !!c.o, historicoArca: !!c.h, firmaNombre: c.f, releasesNombres: c.rl })),
        }));
        const msFase1 = Date.now() - tFase1;
        // Usuario, roles y cliente se resuelven con tres consultas en bloque en vez de con populate por
        // membership (el populate de `metadata` completo traía 40+ campos por persona, incluido el array
        // de proyectos, para usar cuatro).
        // Hay memberships viejos sin userId: si se cuelan, el $in revienta al castear a ObjectId.
        const userIds = [...new Set(memberships.map((m) => String(m.userId || "")))].filter((id) => Types.ObjectId.isValid(id));
        const [usersList, clientsList] = await Promise.all([
            User.find({ _id: { $in: userIds } })
                // OJO: este `select` es campo por campo. Cualquier dato de `metadata` que la fila de contratos
                // necesite hay que PEDIRLO acá: si no, llega `undefined` y la pantalla lo muestra como si el
                // dato no existiera. Así estuvo `nombreValidadoArcaAt`, y el mismo nombre salía validado en
                // Usuarios y sin validar en Contratos.
                .select("firstName lastName email roles metadata.activo metadata.id metadata.cuit metadata.sinCuit metadata.nombreValidadoArcaAt metadata.cobraEn metadata.cuentasDeTerceros.cuit metadata.cuentasDeTerceros.nombre")
                // `permissions` además del nombre: el filtro por rol de esta pantalla pasó a ser por permiso.
                .populate({ path: "roles", select: "name permissions", model: Role })
                .lean(),
            Client.find({ _id: { $in: [...new Set(projectsList.map((p) => String(p.clientId?._id || p.clientId || "")))].filter((id) => Types.ObjectId.isValid(id)) } })
                .select("name")
                .lean(),
        ]);
        const userMap = new Map(usersList.map((u) => [String(u._id), u]));
        const clientNameById = new Map(clientsList.map((c) => [String(c._id), c.name]));
        const projectMap = new Map(projectsList.map((p) => [String(p._id), p]));
        const search = req.query.search ? String(req.query.search) : "";
        const fuzzySearch = search ? createFuzzySearchRegex(search) : "";
        const searchRegex = fuzzySearch ? new RegExp(fuzzySearch, "i") : null;
        const usuariosBuscados = busquedas.length
            ? new Set(usersList
                .filter((u) => {
                const cuit = String(u.metadata?.cuit || "").replace(/\D/g, "");
                if (cuit && busquedasCuit.has(cuit))
                    return true;
                const deLaPersona = [`${u.firstName || ""} ${u.lastName || ""}`.trim(), u.email];
                return busquedasRegex.some((re) => deLaPersona.some((c) => c && re.test(String(c))));
            })
                .map((u) => String(u._id)))
            : null;
        const metadataActivo = req.query.metadataActivo !== undefined ? req.query.metadataActivo === "true" : undefined;
        const vigencia = req.query.vigencia ? String(req.query.vigencia) : undefined;
        const tipoContrato = req.query.tipoContrato ? String(req.query.tipoContrato) : undefined;
        // VARIOS tipos a la vez (`?tiposContrato=A&tiposContrato=B`): lo usa Renovaciones, que los elige con checkboxes.
        const tiposContrato = new Set([].concat(req.query.tiposContrato || []).map((t) => String(t)).filter(Boolean));
        const estadoContrato = req.query.estadoContrato ? String(req.query.estadoContrato) : undefined;
        const reemplazo = req.query.reemplazo ? String(req.query.reemplazo) : undefined;
        /**
         * Empleadora del contrato (contexto Empresa). Filtra por el valor FIJADO en el contrato, no por
         * las candidatas del proyecto: para ARCA, la empleadora de un alta es la que efectivamente se
         * eligió, y las candidatas son solo las opciones que ofrece el proyecto.
         */
        const empresaContratoId = req.query.empresaContratoId ? String(req.query.empresaContratoId) : undefined;
        const roleNameParts = req.query.roleName
            ? String(req.query.roleName)
                .toLowerCase()
                .split(/[^a-z0-9]+/i)
                .filter(Boolean)
            : [];
        const roleFilterRegex = roleNameParts.length > 0 ? new RegExp(`^${roleNameParts.join("[^a-z0-9]*")}$`, "i") : null;
        // Filtro por PERMISO: reemplaza al que separaba coordinadores de colaboradores por nombre de rol.
        const permisoRequerido = req.query.permission ? String(req.query.permission) : undefined;
        const permisoExcluido = req.query.notPermission ? String(req.query.notPermission) : undefined;
        // Estados impositivos (u otros) pedidos por la pantalla de Gestión de Contratos: filtrar acá
        // evita devolverle el padrón entero al front para que descarte casi todo del lado del cliente.
        const estadosFiltro = req.query.estados
            ? String(req.query.estados)
                .split(",")
                .map((e) => estadoCanonico(e.trim()))
                .filter(Boolean)
            : [];
        /*
          LAS BANDEJAS (`estados`) LISTAN CADA CONTRATO QUE ESTÁ EN ELLAS, no sólo el que rige.
    
          El listado general muestra una fila por persona y proyecto: su contrato de hoy. Pero una bandeja
          como «Alta temprana de ARCA» es una lista de trámites pendientes, y cada contrato tiene el suyo.
          Con contratos por jornada es lo normal: la persona trabaja hoy con un contrato y ya tiene
          aprobado el de mañana, o se le aprobó uno de hace dos semanas. Mirando sólo el que rige, esos
          quedaban tapados —estaban en «Pedido de ARCA» y no aparecían en ningún lado—.
    
          Además del que rige se suma entonces todo contrato de la persona en ese proyecto que esté en la
          bandeja y haya arrancado hace poco o arranque más adelante (`DIAS_ATRAS_BANDEJA`). La ventana
          deja afuera los contratos viejos que quedaron en un estado de trámite sin que nadie lo cerrara:
          ésos no son trabajo pendiente y, sumados al TXT de ARCA, darían altas de gente que ya no está.
        */
        const DIAS_ATRAS_BANDEJA = 90;
        const desdeBandeja = (() => {
            const d = new Date(`${hoyArgentina()}T00:00:00Z`);
            d.setUTCDate(d.getUTCDate() - DIAS_ATRAS_BANDEJA);
            return d.toISOString().slice(0, 10);
        })();
        const enBandeja = (c) => estadosFiltro.includes(estadoCanonico(String(c?.nombre_estado_empleado ?? "")));
        // «Contratados» (paso 6) no es trabajo pendiente sino el padrón de contratados: van todos, sin ventana.
        const sinVentana = req.query.sinVentana === "true";
        // Filas "livianas": lo mínimo para filtrar, ordenar y paginar. El contrato completo se resuelve
        // después, ya recortado a la página.
        const rows = [];
        /*
          QUÉ DICE CADA CONTRATO SOBRE SU RENOVACIÓN (regla del 12/10/2026, ver `utils/estadoDeRenovacion`):
          «Renovar» sólo en contratos viejos vencidos sin nada después; «En proceso» / «Renovado» para lo que
          vino por Solicitudes o «Agregar miembro», según cómo vaya el circuito. Antes el botón salía en
          todo contrato no vigente y se podía renovar dos veces.
        */
        const hoyISO = hoyArgentina();
        const procesoTerminado = procesoTerminadoSegunEstados((await Info.find({ tenantId: req.tenantObjectId, type: "estado-empleado" }).select("name data.ordenDependencia").lean()), claveEstado);
        const renovacionesPedidas = new Set((await User.find({ tenantId: req.tenantObjectId, "metadata.isSolicitud": true, "metadata.esRenovacion": true, "metadata.solicitudStatus": { $in: ["pendiente", null] }, "metadata.renovacionDe.userProjectId": { $exists: true } })
            .select("metadata.renovacionDe")
            .lean()).map((s) => `${s.metadata?.renovacionDe?.userProjectId || ""}::${fechaISO(s.metadata?.renovacionDe?.fechaBajaContrato)}`));
        for (const m of memberships) {
            const user = userMap.get(String(m.userId));
            const project = projectMap.get(String(m.projectId));
            if (!user || !project)
                continue;
            // Con `busquedas` y/o `codigos`: la persona buscada trae todos sus contratos; el vínculo de un código, sólo ése.
            const porPersona = !!usuariosBuscados?.has(String(m.userId));
            const porCodigo = idsVinculosPorCodigo.has(String(m._id));
            if ((usuariosBuscados || codigos.length) && !porPersona && !porCodigo)
                continue;
            const soloLosDelCodigo = porCodigo && !porPersona;
            const contratos = m.contracts || [];
            const contratoActivo = getContratoActivo(contratos);
            if (!contratoActivo)
                continue;
            const renovacionDe = (contrato) => estadoDeRenovacion({ contrato, contratos, hoy: hoyISO, procesoTerminado, renovacionPedida: renovacionesPedidas.has(`${m._id}::${fechaISO(contrato.fecha_baja_contrato)}`) });
            // Lo que es de la PERSONA descarta la asignación entera; lo del CONTRATO, sólo ese contrato.
            if (metadataActivo !== undefined && !!user.metadata?.activo !== metadataActivo)
                continue;
            if (roleFilterRegex && !(user.roles || []).some((r) => roleFilterRegex.test(String(r?.name || ""))))
                continue;
            if (permisoRequerido || permisoExcluido) {
                const permisos = permisosDeRoles(user.roles);
                if (permisoRequerido && !permisos.has(permisoRequerido))
                    continue;
                if (permisoExcluido && permisos.has(permisoExcluido))
                    continue;
            }
            // Las lápidas (contratos anulados, etapa 2b) no son filas; `contractIndex` sale de `contratos`, así que la posición no se corre.
            const candidatosDeLaAsignacion = todosLosContratos
                ? contratos.filter((c) => c?.estadoContrato !== "ANULADO")
                : estadosFiltro.length > 0
                    ? contratos.filter((c) => c?.estadoContrato !== "ANULADO" && enBandeja(c) && (c === contratoActivo || sinVentana || fechaISO(c.fecha_alta_contrato) >= desdeBandeja))
                    : [contratoActivo];
            for (const contrato of candidatosDeLaAsignacion) {
                if (soloLosDelCodigo && !codigosDelContrato(contrato).some((c) => codigosPedidos.has(c)) && !constanciasPorCodigo.get(String(m._id))?.has(contratos.indexOf(contrato)))
                    continue;
                if (vigencia) {
                    const vigente = esContratoVigente(contrato);
                    if (vigencia === "vigente" ? !vigente : vigente)
                        continue;
                }
                if (tipoContrato && String(contrato.nombre_contrato ?? "") !== tipoContrato)
                    continue;
                if (tiposContrato.size > 0 && !tiposContrato.has(String(contrato.nombre_contrato ?? "")))
                    continue;
                if (estadoContrato && estadoCanonico(String(contrato.nombre_estado_empleado ?? "")) !== estadoCanonico(estadoContrato))
                    continue;
                if (reemplazo) {
                    const esReemplazo = !!contrato.reemplazo;
                    if (reemplazo === "con" ? !esReemplazo : esReemplazo)
                        continue;
                }
                if (empresaContratoId && String(contrato.empresaContratoId ?? "") !== empresaContratoId)
                    continue;
                if (soloDelSistema && !contrato.delSistema)
                    continue;
                if (soloRenovables && renovacionDe(contrato) !== "renovar")
                    continue;
                if (soloRenovables && contrato.historicoArca)
                    continue;
                if (searchRegex) {
                    const nombreCompleto = `${user.firstName || ""} ${user.lastName || ""}`.trim();
                    const textos = [nombreCompleto, user.email, project.name, m.nombre_rol_frame, contrato.nombre_contrato];
                    // Juntos: así las palabras pueden caer en campos distintos («sofia ln+») y en cualquier orden (16/12/2026).
                    if (!searchRegex.test(textos.filter(Boolean).map(String).join(" ")))
                        continue;
                }
                const clientId = project.clientId ? String(project.clientId?._id || project.clientId) : "";
                rows.push({
                    _id: String(m._id),
                    userId: String(user._id),
                    userName: `${user.firstName || ""} ${user.lastName || ""}`.trim() || user.email,
                    userEmail: user.email,
                    userActivo: !!user.metadata?.activo,
                    /** El nombre de esta persona es literalmente el que ARCA tiene para su CUIT. */
                    userNombreValidadoArca: !!user.metadata?.nombreValidadoArcaAt,
                    userExternalId: user.metadata?.id ?? null,
                    // Con los permisos: las pantallas que separan «carga novedades» de «no carga» los necesitan,
                    // y antes lo deducían del nombre del rol.
                    userRoles: (user.roles || []).map((r) => ({ _id: String(r._id), name: r.name, permissions: r.permissions || [] })),
                    clientId,
                    clientName: clientNameById.get(clientId) || "",
                    projectId: String(project._id),
                    projectName: project.name || "",
                    nombreRolFrame: m.nombre_rol_frame || "",
                    contractsInProject: contratos.filter((c) => c?.estadoContrato !== "ANULADO").length,
                    contractIndex: contratos.indexOf(contrato),
                    renovacion: renovacionDe(contrato),
                    // Los campos del contrato se completan en la FASE 2 (solo para la página devuelta).
                    contratoEmpresas: empresasPorProyecto.get(String(project._id))?.contratoEmpresas || [],
                    releaseEmpresas: empresasPorProyecto.get(String(project._id))?.releaseEmpresas || [],
                    // Datos para el chequeo de completitud AFIP (se resuelven contra los catálogos en el front).
                    cuit: user.metadata?.cuit || "",
                    // Declaración explícita de "no tiene CUIT/CUIL argentino" (extranjeros): la usa la
                    // pestaña "Sin CUIT" de Gestión de Contratos para separarlos de los trámites de AFIP.
                    sinCuit: user.metadata?.sinCuit === true,
                    // Los CUIT que valida la Constancia de CUIT: el suyo y/o los de terceros que facturan por la persona.
                    cuitsParaConstancia: cuitsParaConstancia(user.metadata),
                    // Sólo para ordenar: dos contratos de la misma persona quedan juntos y por fecha.
                    _alta: fechaISO(contrato.fecha_alta_contrato),
                    _contratoOrden: ordenColumna ? { n: contrato.nombre_contrato, e: contrato.nombre_estado_empleado, m: contrato.reemplazo, g: momentoDeCarga(contrato.fecha_carga) } : undefined,
                });
            }
        }
        const valorDeOrden = (r) => {
            switch (ordenColumna) {
                case "usuario": return r.userName;
                case "cuit": return String(r.cuit || "").replace(/\D/g, "");
                case "contratos": return r.contractsInProject;
                case "cliente": return r.clientName;
                case "proyecto": return r.projectName;
                case "rolEmpresa": return r.nombreRolFrame;
                case "estado": return r.userActivo ? 1 : 0;
                case "contrato": return r._contratoOrden?.n || "";
                case "estadoContrato": return r._contratoOrden?.e || "";
                case "reemplazo": return r._contratoOrden?.m ? 1 : 0;
                case "altaBaja": return r._alta || "";
                // La fecha de creación del contrato: viene ISO o «AAAA-MM-DD» según quién lo creó; se compara en ms.
                case "fechaCarga": return r._contratoOrden?.g ?? null;
                default: return null;
            }
        };
        if (ordenColumna)
            for (const r of rows)
                r._orden = valorDeOrden(r);
        const porDefecto = (a, b) => a.userName.localeCompare(b.userName, "es", { sensitivity: "base" }) || a.projectName.localeCompare(b.projectName, "es") || String(a._alta).localeCompare(String(b._alta));
        if (ordenColumna) {
            // Los vacíos al final en las dos direcciones, como en las tablas que ordenan en el navegador.
            const vacio = (v) => v === null || v === undefined || v === "";
            const colador = new Intl.Collator("es", { sensitivity: "base", numeric: true });
            rows.sort((a, b) => {
                const va = a._orden;
                const vb = b._orden;
                if (vacio(va) || vacio(vb))
                    return vacio(va) === vacio(vb) ? porDefecto(a, b) : vacio(va) ? 1 : -1;
                const c = typeof va === "number" && typeof vb === "number" ? va - vb : colador.compare(String(va), String(vb));
                return ordenSigno * c || porDefecto(a, b);
            });
        }
        else {
            rows.sort(porDefecto);
        }
        const page = Math.max(1, Number(req.query.page) || 1);
        const limit = Math.max(1, Number(req.query.limit) || 25);
        const total = rows.length;
        const totalPages = Math.max(1, Math.ceil(total / limit));
        const pageRows = rows.slice((page - 1) * limit, page * limit);
        // FASE 2 — los contratos completos, solo de las filas de esta página y solo el contrato ACTIVO
        // de cada una. Traer el array `contracts` entero movía todos los contratos de esas personas (hay
        // quien tiene 146), y de ahí se usaba uno: eran 8,6 s para 30 filas. El índice ya lo resolvió la
        // FASE 1, así que se le pide a Mongo justo ese elemento con un $switch por membership.
        const tFase2 = Date.now();
        // Cuánto tarda cada paso de la fase 2 (17/12/2026): el padrón entero tardaba ~100 s y no se sabía dónde.
        const pasos = [];
        const medir = async (nombre, fn) => {
            const t = Date.now();
            try {
                return await fn();
            }
            finally {
                pasos.push(`${nombre} ${Date.now() - t}ms`);
            }
        };
        /*
          Clave `asignación:índice`, no sólo la asignación: en las bandejas una misma asignación puede
          traer varias filas (ver `DIAS_ATRAS_BANDEJA`). El $switch de abajo resuelve UN índice por
          asignación, así que va con la primera fila de cada una; las demás —pocas: son los contratos que
          no rigen hoy— se piden aparte, enteras.
        */
        const claveFila = (id, idx) => `${id}:${idx}`;
        const contratoPorFila = new Map();
        const indicePrincipal = new Map();
        const filasExtra = [];
        for (const r of pageRows) {
            if (!indicePrincipal.has(r._id))
                indicePrincipal.set(r._id, Number(r.contractIndex) || 0);
            else
                filasExtra.push({ id: r._id, idx: Number(r.contractIndex) || 0 });
        }
        if (pageRows.length > 0) {
            const ids = [...indicePrincipal.keys()].map((id) => new Types.ObjectId(id));
            /*
             * EL $switch VA POR ÍNDICE DE CONTRATO, NO POR FILA.
             *
             * Antes era una rama por fila de la página (`$eq` contra su `_id`), y Mongo evalúa ese árbol
             * ENTERO por cada documento: con una página de 25 son 25 comparaciones y no se nota, pero la
             * pantalla de Contratos pide el conjunto completo para poder contar las pestañas y correr las
             * acciones masivas, y ahí son ~900 ramas × ~900 documentos. Cuadrático, y encima el comando
             * que viaja a Mongo lleva las 900 ramas escritas adentro: varios MB de pipeline.
             *
             * Los índices distintos, en cambio, son un puñado (la mayoría de la gente tiene 1 o 2
             * contratos en un proyecto). Agrupando por índice quedan ~5 ramas, cada una un `$in` nativo
             * contra una lista de ids: el costo deja de depender del tamaño de la página.
             *
             * El índice 0 no necesita rama: ya es el `default`.
             */
            const idsPorIndice = new Map();
            for (const [id, idx] of indicePrincipal) {
                if (idx === 0)
                    continue;
                const lista = idsPorIndice.get(idx) || [];
                lista.push(new Types.ObjectId(id));
                idsPorIndice.set(idx, lista);
            }
            const ramas = [...idsPorIndice.entries()].map(([idx, lista]) => ({ case: { $in: ["$_id", lista] }, then: idx }));
            const indiceDelContrato = ramas.length > 0 ? { $switch: { branches: ramas, default: 0 } } : 0;
            // En tandas paralelas: un solo $in con miles de ids pasa por una sola conexión a Atlas (ver `enTandasParalelas`).
            const docs = await medir("contratos", () => enTandasParalelas(ids, 150, (tanda) => UserProject.aggregate([
                { $match: { _id: { $in: tanda } } },
                {
                    $project: {
                        c: { $arrayElemAt: [{ $ifNull: ["$contracts", []] }, indiceDelContrato] },
                    },
                },
                // Sólo lo que la fila usa: el contrato entero trae textos de sueldo, observaciones y
                // valoraciones que acá no se miran (medido: 81 KB → 49 KB para 64 filas).
                { $project: PROYECCION_FILA_CONTRATO },
            ]).exec()));
            docs.forEach((d) => contratoPorFila.set(claveFila(String(d._id), indicePrincipal.get(String(d._id)) ?? 0), d.c || {}));
            if (filasExtra.length > 0) {
                /*
                  Las filas extra son los OTROS contratos en bandeja de una misma asignación. Se pedía el array
                  `contracts` entero de esas personas —y una con contratos por jornada tiene más de cien—
                  para usar dos o tres. Acá Mongo devuelve cada contrato con su posición, se queda con los
                  que están en los estados pedidos (que es lo único que puede ser fila extra) y recorta los
                  campos. Sin estados pedidos no hay filas extra, pero por las dudas no se filtra por estado.
                */
                const idsExtra = [...new Set(filasExtra.map((f) => f.id))].map((id) => new Types.ObjectId(id));
                const enumerados = { $map: { input: { $range: [0, { $size: { $ifNull: ["$contracts", []] } }] }, as: "i", in: { i: "$$i", c: { $arrayElemAt: ["$contracts", "$$i"] } } } };
                const soloBandeja = nombresCrudosBandeja ? { $filter: { input: enumerados, as: "p", cond: { $in: ["$$p.c.nombre_estado_empleado", nombresCrudosBandeja] } } } : enumerados;
                // En tandas chicas y paralelas: son las asignaciones con muchos contratos (58 s en una sola consulta, 17/12/2026).
                const extras = await medir("extras", () => enTandasParalelas(idsExtra, 15, (tanda) => UserProject.aggregate([
                    { $match: { _id: { $in: tanda } } },
                    { $project: { cs: soloBandeja } },
                    { $project: { cs: { $map: { input: "$cs", as: "p", in: { i: "$$p.i", c: Object.fromEntries(CAMPOS_FILA_CONTRATO.map((k) => [k, `$$p.c.${k}`])) } } } } },
                ]).exec()));
                const porId = new Map(extras.map((d) => [String(d._id), new Map((d.cs || []).map((p) => [Number(p.i), p.c || {}]))]));
                filasExtra.forEach((f) => contratoPorFila.set(claveFila(f.id, f.idx), porId.get(f.id)?.get(f.idx) || {}));
            }
        }
        /*
          A QUIÉN REEMPLAZA CADA CONTRATO, POR NOMBRE. El contrato guarda el id de FRAME de la persona
          reemplazada (`empleado_id_reemplezado`) y la pantalla lo buscaba entre las filas de la MISMA
          página: si esa persona estaba en otra página, o no tenía contrato en la lista, se veía «ID: 752».
          Una consulta por los ids de la página, sólo el nombre.
        */
        const idsReemplazados = [...new Set([...contratoPorFila.values()].filter((c) => c?.reemplazo && c.empleado_id_reemplezado != null && c.empleado_id_reemplezado !== "").map((c) => String(c.empleado_id_reemplezado)))];
        const nombreReemplazado = new Map();
        if (idsReemplazados.length > 0) {
            // `metadata.id` puede estar guardado como número o como texto según de dónde vino la ficha.
            const valores = [...idsReemplazados, ...idsReemplazados.map(Number).filter((n) => Number.isFinite(n))];
            const reemplazados = await User.find({ tenantId: req.tenantObjectId, "metadata.id": { $in: valores } }).select("firstName lastName email metadata.id").lean();
            for (const u of reemplazados)
                nombreReemplazado.set(String(u.metadata?.id), `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email);
        }
        // Y EL MOTIVO, por nombre (07/12/2026, columna «Reemplazo» de Trámite impositivo, como la de Solicitudes).
        const idsMotivos = [...new Set([...contratoPorFila.values()].filter((c) => c?.reemplazo && c.motivoReemplazoId).map((c) => String(c.motivoReemplazoId)))].filter((id) => Types.ObjectId.isValid(id));
        const nombreMotivo = new Map();
        if (idsMotivos.length > 0) {
            const motivos = await RequestConfig.find({ _id: { $in: idsMotivos } }).select("name").lean();
            for (const m of motivos)
                nombreMotivo.set(String(m._id), String(m.name || ""));
        }
        /*
          LA SOLICITUD DE CADA CONTRATO DE LA PÁGINA (01/11/2026): Contratos muestra al colaborador igual que
          Solicitudes —el ícono del comentario de quien pidió el alta y el badge «Renovación»—. Una consulta
          para toda la página, sólo con esos dos campos.
        */
        const idsSolicitud = [...new Set([...contratoPorFila.values()].map((c) => (c?.solicitudId ? String(c.solicitudId) : "")).filter((id) => Types.ObjectId.isValid(id)))];
        const solicitudPorId = new Map();
        /*
          Y LO DEMÁS QUE CONTRATOS MUESTRA IGUAL QUE SOLICITUDES (01/11/2026): quién pidió el alta, con sus
          roles («Solicitó»), el último contrato ANTERIOR de la persona («Último contrato») y el centro de
          costo del proyecto (el badge violeta de «Proyecto»). Una consulta por cosa para toda la página, en
          paralelo.
    
          El último contrato es el de alta más reciente ANTES del día de alta de este contrato, en cualquier
          proyecto, como en Solicitudes. Se resuelve en Mongo con una ventana por persona (`$setWindowFields`,
          rango «todo lo anterior, hasta el día antes»): viaja un contrato por fila y no el historial entero
          de cada persona, que es lo que pesa (ver `contratosQueRigen`). Esta ruta también sirve listados de
          miles de filas (Firmados), por eso no es una consulta por fila. Si falla, la columna queda vacía.
        */
        const solicitantePorSolicitud = new Map();
        // A quién reemplaza y por qué según la SOLICITUD: respaldo de un contrato que no guardó el dato (11/12/2026).
        const reemplazoPorSolicitud = new Map();
        const ultimoPorFila = new Map();
        const centroCostoPorProyecto = new Map();
        // Sólo el padrón (Contratados): la constancia de ARCA de cada contrato, para la columna «ARCA».
        let constanciaPorContrato = new Map();
        const consultasUltimo = pageRows
            .map((r) => {
            const c = contratoPorFila.get(claveFila(r._id, Number(r.contractIndex) || 0)) || {};
            return { upId: String(r._id), idx: Number(r.contractIndex) || 0, userId: String(r.userId || ""), alta: fechaISO(c.fecha_alta_contrato) };
        })
            .filter((q) => q.alta && Types.ObjectId.isValid(q.userId) && Types.ObjectId.isValid(q.upId));
        const idsProyectoPagina = [...new Set(pageRows.map((r) => String(r.projectId || "")).filter((id) => Types.ObjectId.isValid(id)))];
        await Promise.all([
            medir("solicitudes", async () => {
                if (idsSolicitud.length === 0)
                    return;
                const sols = await User.find({ tenantId: req.tenantObjectId, _id: { $in: idsSolicitud.map((id) => new Types.ObjectId(id)) } }).select("metadata.comentarios metadata.esRenovacion metadata.solicitudCreadaPor metadata.isReplacement metadata.replacedUserId metadata.motivoReemplazoId").lean();
                for (const s of sols)
                    solicitudPorId.set(String(s._id), s.metadata || {});
                const [quienes, reemplazos] = await Promise.all([solicitantesDe(req.tenantObjectId, sols), reemplazosDeSolicitudes(req.tenantObjectId, sols)]);
                for (const [id, x] of reemplazos)
                    reemplazoPorSolicitud.set(id, x);
                for (const s of sols)
                    solicitantePorSolicitud.set(String(s._id), s.metadata?.solicitudCreadaPor ? quienes.get(String(s.metadata.solicitudCreadaPor)) || null : null);
            }),
            medir("ultimo", async () => {
                if (consultasUltimo.length === 0)
                    return;
                try {
                    const previos = await UserProject.aggregate([
                        { $match: { userId: { $in: [...new Set(consultasUltimo.map((q) => q.userId))].map((id) => new Types.ObjectId(id)) } } },
                        { $unwind: { path: "$contracts", includeArrayIndex: "i" } },
                        // sin-estado: busca el contrato ANTERIOR por fecha; no decide vigencia.
                        { $project: { _id: 0, up: "$_id", i: 1, u: "$userId", alta: fechaISOExpr("$contracts.fecha_alta_contrato"), baja: fechaISOExpr("$contracts.fecha_baja_contrato"), nombre: "$contracts.nombre_contrato", proyecto: "$nombre_proyecto", estado: "$contracts.estadoContrato" } },
                        { $match: { alta: { $ne: "" } } },
                        { $set: { dia: { $dateFromString: { dateString: "$alta", format: "%Y-%m-%d", onError: null, onNull: null } } } },
                        { $match: { dia: { $ne: null } } },
                        {
                            $setWindowFields: {
                                partitionBy: "$u",
                                sortBy: { dia: 1 },
                                output: { previo: { $last: { alta: "$alta", baja: "$baja", nombre: "$nombre", proyecto: "$proyecto", estado: "$estado" }, window: { range: ["unbounded", -1], unit: "day" } } },
                            },
                        },
                        { $match: { $or: consultasUltimo.map((q) => ({ up: new Types.ObjectId(q.upId), i: q.idx })) } },
                        { $project: { up: 1, i: 1, previo: 1 } },
                    ]);
                    for (const x of previos) {
                        if (x.previo?.alta)
                            ultimoPorFila.set(claveFila(String(x.up), Number(x.i)), { alta: x.previo.alta, baja: x.previo.baja || null, nombre: String(x.previo.nombre || ""), proyecto: String(x.previo.proyecto || ""), estadoContrato: x.previo.estado || "" });
                    }
                }
                catch (e) {
                    console.error("contracts-overview: no pude calcular el último contrato:", e?.message || e);
                }
            }),
            medir("centros", async () => {
                if (idsProyectoPagina.length === 0)
                    return;
                const proyectos = await Project.find({ _id: { $in: idsProyectoPagina.map((id) => new Types.ObjectId(id)) } }).select("metadata.centroCostoId metadata.centroCostoEmpresaTangoId").lean();
                await resolverCentroCostoDeProyectos(proyectos);
                for (const p of proyectos)
                    centroCostoPorProyecto.set(String(p._id), etiquetaCentroCostoDe(p));
            }),
            medir("constancias", async () => {
                if (!todosLosContratos || pageRows.length === 0)
                    return;
                try {
                    constanciaPorContrato = await constanciasPorContrato(req.tenantObjectId, pageRows.map((r) => String(r._id)));
                }
                catch (e) {
                    console.error("contracts-overview: no pude leer las constancias de ARCA:", e?.message || e);
                }
            }),
        ]);
        /*
          ÁREA Y TURNO DE CADA CONTRATO, ya con nombre (columna «Área / Turno», 11/11/2026). Las filas de
          área+turnos del contrato (`areaShiftAssignments`); los viejos que sólo tienen `areaId`/`shiftId`
          o el nombre guardado, como una fila. Dos consultas para toda la página.
        */
        const contratosPagina = pageRows.map((r) => contratoPorFila.get(claveFila(r._id, Number(r.contractIndex) || 0)) || {});
        // La sede de la fila (proyecto con varias sedes, 12/11/2026); si la fila no la tiene, la del contrato.
        const sedeNum = (v) => (Number(v) > 0 ? Number(v) : null);
        const filasAreaTurno = (c) => {
            const asig = (c.areaShiftAssignments || []).filter((a) => a?.areaId).map((a) => ({ areaId: String(a.areaId), shiftIds: (a.shiftIds || []).map(String), sedeId: sedeNum(a.sedeId) ?? sedeNum(c.sede_id) }));
            if (asig.length)
                return asig;
            return c.areaId ? [{ areaId: String(c.areaId), shiftIds: c.shiftId ? [String(c.shiftId)] : [], sedeId: sedeNum(c.sede_id) }] : [];
        };
        const idsArea = [...new Set(contratosPagina.flatMap((c) => filasAreaTurno(c).map((a) => a.areaId)).filter((id) => Types.ObjectId.isValid(id)))];
        const idsTurno = [...new Set(contratosPagina.flatMap((c) => filasAreaTurno(c).flatMap((a) => a.shiftIds)).filter((id) => Types.ObjectId.isValid(id)))];
        const idsSede = [...new Set(contratosPagina.flatMap((c) => filasAreaTurno(c).map((a) => a.sedeId)).filter((id) => id !== null))];
        const [areasPagina, turnosPagina, sedesPagina] = await Promise.all([
            idsArea.length ? Area.find({ _id: { $in: idsArea.map((id) => new Types.ObjectId(id)) } }).select("name").lean() : [],
            idsTurno.length ? Shift.find({ _id: { $in: idsTurno.map((id) => new Types.ObjectId(id)) } }).select("name").lean() : [],
            idsSede.length ? Info.find({ type: "sede", "data.id": { $in: idsSede } }).select("name data.id").lean() : [],
        ]);
        const nombreSede = new Map(sedesPagina.map((sd) => [Number(sd.data?.id), String(sd.name || "")]));
        const nombreArea = new Map(areasPagina.map((a) => [String(a._id), String(a.name || "")]));
        const nombreTurno = new Map(turnosPagina.map((t) => [String(t._id), String(t.name || "")]));
        const sedeGuardada = (c) => (c.nombre_sede && c.nombre_sede !== "Sin sede" ? String(c.nombre_sede) : "");
        const areasTurnosDe = (c) => {
            const filas = filasAreaTurno(c).map((a) => ({
                area: nombreArea.get(a.areaId) || c.nombre_area || "Área",
                turnos: a.shiftIds.map((id) => nombreTurno.get(id) || "").filter(Boolean),
                sede: (a.sedeId !== null ? nombreSede.get(a.sedeId) : "") || sedeGuardada(c),
            }));
            if (filas.length)
                return filas;
            const area = c.nombre_area && c.nombre_area !== "Sin área" ? String(c.nombre_area) : "";
            const turno = c.nombre_turno && c.nombre_turno !== "Sin turno" ? String(c.nombre_turno) : "";
            return area || turno ? [{ area: area || "—", turnos: turno ? [turno] : [], sede: sedeGuardada(c) }] : [];
        };
        /*
          «ROL EMPRESA» (16/12/2026, pedido del usuario): el nombre que guarda el contrato; si no lo tiene, el
          del catálogo de roles por `rol_frame_id`. Una consulta para toda la página.
        */
        const idsRolSinNombre = [...new Set(pageRows.map((r) => contratoPorFila.get(claveFila(r._id, Number(r.contractIndex) || 0))).filter((c) => c && !c.nombre_rol_frame && Number(c.rol_frame_id) > 0).map((c) => Number(c.rol_frame_id)))];
        const rolesSinNombre = idsRolSinNombre.length ? await RoleFrame.find({ "data.rol.id": { $in: idsRolSinNombre } }).select("name data.rol.id").lean() : [];
        const nombreRolPorId = new Map(rolesSinNombre.map((x) => [Number(x.data?.rol?.id), String(x.name || "")]));
        const fullRows = pageRows.map(({ _alta, _orden, _contratoOrden, ...r }) => {
            const c = contratoPorFila.get(claveFila(r._id, Number(r.contractIndex) || 0)) || {};
            const sol = c.solicitudId ? solicitudPorId.get(String(c.solicitudId)) : undefined;
            return {
                ...r,
                solicitudComentarios: String(sol?.comentarios || ""),
                esRenovacion: !!sol?.esRenovacion,
                solicitante: c.solicitudId ? solicitantePorSolicitud.get(String(c.solicitudId)) || null : null,
                ultimoContrato: ultimoPorFila.get(claveFila(r._id, Number(r.contractIndex) || 0)) || null,
                centroCosto: centroCostoPorProyecto.get(String(r.projectId)) || "",
                ...(todosLosContratos ? { constanciaArca: constanciaPorContrato.get(claveFila(r._id, Number(r.contractIndex) || 0)) || null } : {}),
                nombre_contrato: c.nombre_contrato || "",
                nombre_estado_empleado: c.nombre_estado_empleado || "",
                nombre_sede: c.nombre_sede || "",
                areaShiftAssignments: c.areaShiftAssignments || [],
                areasTurnos: areasTurnosDe(c),
                reemplazo: !!c.reemplazo,
                empleado_id_reemplezado: c.empleado_id_reemplezado ?? null,
                // El contrato guarda el legajo, y una persona creada en WeProdu puede no tenerlo: sin legajo, el de su solicitud.
                nombre_reemplazado: !c.reemplazo ? "" : c.empleado_id_reemplezado ? nombreReemplazado.get(String(c.empleado_id_reemplezado)) || "" : reemplazoPorSolicitud.get(String(c.solicitudId || ""))?.reemplazaA || "",
                motivo_reemplazo: !c.reemplazo ? "" : c.motivoReemplazoId ? nombreMotivo.get(String(c.motivoReemplazoId)) || "" : reemplazoPorSolicitud.get(String(c.solicitudId || ""))?.motivo || "",
                fecha_alta_contrato: c.fecha_alta_contrato || "",
                fecha_baja_contrato: c.fecha_baja_contrato || "",
                // La vigencia sale del estado (etapa 3): sin él, el badge del panel decía «No vigente» en todo.
                estadoContrato: c.estadoContrato || "",
                // Cuándo se cargó el contrato en el sistema (columna «Fecha de creación»).
                fecha_carga: c.fecha_carga || "",
                sueldo_mano: c.sueldo_mano,
                cantidad_jornadas_laborales: c.cantidad_jornadas_laborales,
                // Los importes y los días: la retribución pactada de ARCA sale de uno de ellos según la modalidad de liquidación.
                sueldo_jornada: c.sueldo_jornada,
                sueldo_bruto: c.sueldo_bruto,
                sueldo_neto: c.sueldo_neto,
                sueldo_diario_neto: c.sueldo_diario_neto,
                dias_semana: c.dias_semana,
                dias_por_semana: c.dias_por_semana,
                dias_rotativos: c.dias_rotativos,
                fechas_trabajadas: c.fechas_trabajadas,
                hora_inicio: c.hora_inicio,
                hora_fin: c.hora_fin,
                // Documentos descargables/subibles del contrato ACTIVO (para las columnas de la tabla).
                altaDocumentoUrl: c.altaDocumentoUrl || "",
                altaDocumentoNombre: c.altaDocumentoNombre || "",
                // Lo que presentó la corrida automática de altas (Carga Masiva / Altas Masivas). No es el
                // estado del contrato: es la marca que evita presentarlo dos veces.
                altaArcaPresentada: c.altaArcaPresentada || null,
                bajaArcaPresentada: c.bajaArcaPresentada || null,
                modificacionArcaPresentada: c.modificacionArcaPresentada || null,
                anulacionArcaPresentada: c.anulacionArcaPresentada || null,
                // Datos leídos del PDF de la Constancia de CUIT (vigencia = cuándo hay que volver a pedirla).
                constanciaVigenciaDesde: c.constanciaVigenciaDesde || "",
                constanciaVigenciaHasta: c.constanciaVigenciaHasta || "",
                constanciaVerificador: c.constanciaVerificador || "",
                // Resultado de la última consulta al Padrón de AFIP (reemplaza al PDF como fuente de verdad).
                constanciaAfipEstado: c.constanciaAfipEstado || "",
                constanciaAfipConsultadaAt: c.constanciaAfipConsultadaAt || "",
                // Recién con esto el trámite se considera terminado (ver ConstanciaBulk.tsx estadoConstancia).
                constanciaAfipDropboxSubidaAt: c.constanciaAfipDropboxSubidaAt || "",
                constanciaAfipCuits: c.constanciaAfipCuits || [],
                // "Firma Digital": Contrato y Release(s) se generan con botones independientes — paso 2
                // (Enviar a firmar) marca firmaEnviadaAt recién cuando ambos están generados.
                firmaContratoUrl: c.firmaContratoUrl || "",
                firmaContratoNombre: c.firmaContratoNombre || "",
                firmaReleases: c.firmaReleases || [],
                firmaGeneradoAt: c.firmaGeneradoAt || "",
                firmaReleasesGeneradoAt: c.firmaReleasesGeneradoAt || "",
                firmaEnviadaAt: c.firmaEnviadaAt || "",
                // Texto de Contrato custom / Release custom escrito para este trámite (ver compartido/textoCustom.ts).
                contenidoCustomContrato: c.contenidoCustomContrato || "",
                contenidoCustomReleases: (c.contenidoCustomReleases || []).map((x) => ({ releaseId: String(x.releaseId), content: String(x.content || "") })),
                empresaContratoId: c.empresaContratoId ? String(c.empresaContratoId) : "",
                empresaReleaseId: c.empresaReleaseId ? String(c.empresaReleaseId) : releaseUnicaPorProyecto.get(String(r.projectId))?.id || "",
                nombre_empresa_contrato: c.nombre_empresa_contrato || "",
                nombre_empresa_release: c.nombre_empresa_release || (!c.empresaReleaseId && releaseUnicaPorProyecto.get(String(r.projectId))?.label) || "",
                // La empresa del release salió del proyecto (tiene una sola), no la eligió nadie: no hay nada que quitar.
                empresaReleaseDelProyecto: !c.empresaReleaseId && releaseUnicaPorProyecto.has(String(r.projectId)),
                // La empresa del contrato por defecto del proyecto (la primera de su lista): la usa la generación si el contrato no tiene una.
                empresaContratoPorDefecto: contratoPorDefectoDe.get(String(r.projectId)) || null,
                empresaReleasePorDefecto: releaseUnicaPorProyecto.get(String(r.projectId))?.id || null,
                // El puesto desempeñado elegido en ESTE contrato (registro de 85). Vacío = hereda el default.
                puestoDesempenado: c.puestoDesempenado || "",
                categoria_sat_id: c.categoria_sat_id ?? null,
                // La función con la que se contrató: con ella, Contratación sabe qué valoración le toca a
                // cada categoría (la valoración vive en la asociación función ↔ categoría, no en el catálogo).
                rol_frame_id: c.rol_frame_id ?? null,
                nombre_rol_frame: String(c.nombre_rol_frame || nombreRolPorId.get(Number(c.rol_frame_id)) || ""),
                sede_id: c.sede_id ?? null,
                tipo_contrato_id: c.tipo_contrato_id ?? null,
                // Sucursal del padrón de ARCA (independiente de sede_id) y, si tiene varias actividades
                // declaradas, con cuál se declara este contrato.
                sucursalArcaId: c.sucursalArcaId ? String(c.sucursalArcaId) : "",
                actividadArca: c.actividadArca || "",
                /**
                 * Obra social del CONTRATO, no de la persona.
                 *
                 * Antes salía de `user.metadata.osId`: un dato guardado al dar de alta a la persona, sin
                 * fecha ni verificación, que se propagaba a todos sus contratos. ARCA la declara por alta
                 * (pos. 40-45) y caduca sola por desregulación, así que vive acá.
                 *
                 * Vacío NO es un faltante: significa que no se constató ninguna y que se aplica la del
                 * convenio, que es el caso normal.
                 */
                osId: c.obraSocialId ?? null,
                obraSocialOrigen: c.obraSocialOrigen || "",
                // Identidad del contrato, para que el cliente NO tenga que direccionarlo por índice: la
                // posición cambia sola si alguien borra otro contrato mientras esta pantalla está abierta.
                contratoId: c._id ? String(c._id) : "",
                // El TIPO de contrato (`Contrato._id`): de ahí salen los releases que le tocan (ver `releaseIds`).
                tipoContratoId: c.contrato_id ? String(c.contrato_id) : "",
                obraSocialConstatadaEn: c.obraSocialConstatadaEn || "",
                obraSocialConstatadaEl: c.obraSocialConstatadaEl || "",
                // "No figura en el padrón" es una respuesta constatada, no un vacío: la fila va en verde.
                obraSocialNoFigura: !!c.obraSocialNoFigura,
                // Lo que devolvió ARCA queda fijo: el cliente muestra el campo en modo lectura.
                obraSocialBloqueada: !!c.obraSocialBloqueada,
                // Flujo "Sin CUIT": documentación de respaldo + OK manual (pestaña Sin CUIT de Contratos).
                sinCuitValidacion: c.sinCuitValidacion || null,
            };
        });
        // Deja a la vista dónde se va el tiempo (es la consulta más pesada de la app y depende del
        // ancho de banda contra Atlas, no del CPU): sin esto hay que adivinar si tarda por la fase 1 o la 2.
        console.log(`[contracts-overview] fase1 ${msFase1}ms (${memberships.length} memberships) · fase2 ${Date.now() - tFase2}ms (${pageRows.length} filas: ${pasos.join(", ")}) · total ${total}`);
        res.json({ rows: fullRows, total, page, totalPages, ...(busquedas.length ? { busquedasAplicadas: true } : {}), ...(codigos.length ? { codigosAplicados: true } : {}) });
    }
    catch (error) {
        console.error("Get contracts overview error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  LA BANDEJA DE TRABAJO DE CONTRATACIÓN: cuántas cosas hay esperando en cada etapa.

  El menú muestra un número al lado de Solicitudes y de Contratos, y su suma en el grupo. Son dos
  endpoints y no uno porque cada etapa tiene su permiso: quien ve Solicitudes puede no ver Contratos,
  y un endpoint único tendría que devolver la mitad en cero sin poder explicar por qué.

  SON CONSULTAS DE CONTAR, no listados recortados. Pedirle a los overviews «traeme una fila y decime
  el total» hace todo el trabajo del listado —siete populates, resolución de sede y centro de costo,
  el barrido de los ~4000 contratos— para dibujar un número, y eso corre en CADA pantalla que muestre
  el menú.
*/
router.get("/solicitudes-pendientes/count", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        // «Pendiente» es lo que espera una decisión. Aprobadas, rechazadas y canceladas ya se resolvieron.
        const count = await User.countDocuments({ tenantId: req.tenantObjectId, "metadata.solicitudStatus": "pendiente" });
        res.json({ count });
    }
    catch (error) {
        console.error("Get solicitudes pendientes count error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  CUÁNTOS CONTRATOS ESTÁN ESPERANDO EL TRÁMITE IMPOSITIVO (el paso 1 de Gestión de Contratos).

  Es el trabajo que la pantalla de Contratos tiene para hacer y que vive en la base: los contratos
  parados en un estado impositivo —alta temprana ante ARCA, constancia de CUIT—, que es de donde
  salen las tres primeras pestañas.

  LOS PASOS DE DROPBOX (para firmar, enviado, firmados) NO SE CUENTAN: viven en carpetas de Dropbox
  y contarlos significa pegarle a su API en cada carga del menú. El número dice lo que se puede
  responder desde la base, y la pantalla sigue mostrando el detalle de cada paso.

  El nombre del estado se compara por su clave canónica (`claveEstado`) y no crudo: el mismo estado
  quedó guardado con más de un nombre («Falta pedido de AFIP» y «Pedido de AFIP» son el mismo), y
  comparar textos dejaría contratos afuera del conteo.

  LAS ALTAS QUE FALTAN (01/11/2026, pedido del usuario): el número es Alta temprana de ARCA + Constancia
  de CUIT, lo mismo que suman esas dos pestañas. Con el mismo corte: quien no tiene CUIT va a «Sin CUIT»
  y no se cuenta. Antes buscaba los estados con `tenantId`, que los estados no tienen (son de todos los
  tenants, como los lee Contratos): no encontraba ninguno y el número quedaba siempre en 0.
*/
router.get("/contratos-pendientes/count", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        const estados = await Info.find({ type: "estado-empleado", "data.esImpositivo": true, "data.tipoImpositivo": { $in: ["alta_temprana_afip", "constancia_cuit"] } })
            .select("name")
            .lean();
        const claves = new Set(estados.map((e) => claveEstado(String(e?.name || ""))).filter(Boolean));
        if (claves.size === 0) {
            res.json({ count: 0 });
            return;
        }
        const projectIds = await Project.find({ tenantId: req.tenantObjectId }).distinct("_id");
        if (projectIds.length === 0) {
            res.json({ count: 0 });
            return;
        }
        // Del contrato sólo viaja el nombre del estado: es lo único que se mira para contar.
        const filas = await UserProject.aggregate([
            { $match: { projectId: { $in: projectIds } } },
            // Como Contratos (`origen=sistema`): sólo los creados en WeProdu; los importados de FRAME/WP no son trabajo de acá.
            {
                $project: {
                    userId: 1,
                    e: {
                        $map: {
                            input: { $filter: { input: { $ifNull: ["$contracts", []] }, as: "x", cond: { $or: [{ $gt: ["$$x.solicitudId", null] }, { $eq: ["$$x.origen", "agregar_miembro"] }] } } },
                            as: "c",
                            in: "$$c.nombre_estado_empleado",
                        },
                    },
                },
            },
        ]);
        const porPersona = new Map();
        for (const f of filas) {
            const n = (f?.e || []).filter((nombre) => claves.has(claveEstado(String(nombre || "")))).length;
            if (n > 0)
                porPersona.set(String(f.userId), (porPersona.get(String(f.userId)) || 0) + n);
        }
        // Sin CUIT (marcado, vacío o todo el mismo dígito, como `noPoseeCuit` de la pantalla): va a «Sin CUIT», no se cuenta.
        const usuarios = porPersona.size ? await User.find({ _id: { $in: [...porPersona.keys()] } }).select("metadata.cuit metadata.sinCuit").lean() : [];
        let count = 0;
        for (const u of usuarios) {
            const d = String(u?.metadata?.cuit || "").replace(/\D/g, "");
            const sinCuit = u?.metadata?.sinCuit === true || d.length === 0 || /^(\d)\1*$/.test(d);
            if (!sinCuit)
                count += porPersona.get(String(u._id)) || 0;
        }
        res.json({ count });
    }
    catch (error) {
        console.error("Get contratos pendientes count error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  LOS NÚMEROS DE LAS BANDEJAS DE CONTRATACIÓN QUE VIVEN EN LA BASE (11/11/2026), para el menú lateral:
  Trámite impositivo (alta / cuit / sin CUIT) y Generar documentos, con el mismo corte que la pantalla
  (ver `utils/contadoresContratacion.ts`). Las carpetas de Dropbox no se cuentan acá.

  Liviano: sólo viajan los vínculos que tienen algún contrato en esos estados, y de cada contrato lo
  justo para decidir (fechas, estado, origen, si ya se envió a firmar).
*/
router.get("/contratacion/contadores", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        const vacio = { alta: 0, cuit: 0, sinCuit: 0, generarDocumentos: 0 };
        const [estados, estadoEnvio, projectIds] = await Promise.all([
            Info.find({ type: "estado-empleado", "data.esImpositivo": true }).select("name data.tipoImpositivo").lean(),
            resolverEstadoPorPropositos(["alta_temprana", "constancia_cuit"]).catch(() => null),
            Project.find({ tenantId: req.tenantObjectId }).distinct("_id"),
        ]);
        if (projectIds.length === 0) {
            res.json(vacio);
            return;
        }
        const claves = new Set([...estados.map((e) => claveEstado(String(e?.name || ""))), ...(estadoEnvio ? [claveEstado(estadoEnvio)] : [])].filter(Boolean));
        // Mongo compara texto crudo: primero los nombres que existen, y de ésos los que caen en lo pedido.
        const nombres = await UserProject.distinct("contracts.nombre_estado_empleado", { projectId: { $in: projectIds } });
        const crudos = nombres.map((n) => String(n ?? "")).filter((n) => claves.has(claveEstado(n)));
        if (crudos.length === 0) {
            res.json(vacio);
            return;
        }
        const filas = await UserProject.aggregate([
            { $match: { projectId: { $in: projectIds }, "contracts.nombre_estado_empleado": { $in: crudos } } },
            {
                $project: {
                    u: "$userId",
                    c: {
                        $map: {
                            input: { $ifNull: ["$contracts", []] },
                            as: "x",
                            in: { x: "$$x.estadoContrato", a: "$$x.fecha_alta_contrato", b: "$$x.fecha_baja_contrato", g: "$$x.fecha_carga", e: "$$x.nombre_estado_empleado", o: { $or: [{ $gt: ["$$x.solicitudId", null] }, { $eq: ["$$x.origen", "agregar_miembro"] }] }, f: { $gt: ["$$x.firmaEnviadaAt", null] } },
                        },
                    },
                },
            },
        ]);
        const vinculos = filas.map((d) => ({
            userId: String(d.u || ""),
            contracts: (d.c || []).map((c) => ({ estadoContrato: c.x, fecha_alta_contrato: c.a, fecha_baja_contrato: c.b, fecha_carga: c.g, nombre_estado_empleado: c.e, delSistema: !!c.o, firmaEnviadaAt: c.f ? true : null })),
        }));
        const userIds = [...new Set(vinculos.map((v) => v.userId))].filter((id) => Types.ObjectId.isValid(id));
        const usuarios = userIds.length ? await User.find({ _id: { $in: userIds } }).select("metadata.cuit metadata.sinCuit").lean() : [];
        const sinCuit = new Map(usuarios.map((u) => [String(u._id), noPoseeCuit(u?.metadata?.cuit, u?.metadata?.sinCuit)]));
        // Un vínculo sin usuario no sale en la pantalla: tampoco se cuenta.
        res.json(contarBandejasDeLaBase(vinculos.filter((v) => sinCuit.has(v.userId)), { estadosImpositivos: estados.map((e) => ({ name: String(e?.name || ""), tipoImpositivo: e?.data?.tipoImpositivo })), estadoEnvio, sinCuitDe: (id) => sinCuit.get(id) === true }));
    }
    catch (error) {
        console.error("Get contadores de contratación error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
 * GET /users/solicitudes-overview - Listado GLOBAL de solicitudes de alta, el equivalente de
 * `contracts-overview` para el otro lado del ciclo: lo que todavía no es un contrato.
 *
 * Hasta acá las solicitudes solo se veían adentro de un proyecto (pestaña Solicitudes de Gestionar
 * Equipo), que obliga a saber de antemano en qué proyecto buscar. Acá se listan todas, con los
 * mismos filtros de visualización que Contratos: búsqueda, cliente, proyecto y estado.
 *
 * OJO CON EL MODELO: una solicitud NO es una colección propia, es un `User` con
 * `metadata.isSolicitud`. El filtro correcto es `metadata.solicitudStatus` y no `isSolicitud`:
 * al aprobarla, `isSolicitud` pasa a false (el documento se convierte en el usuario real) pero el
 * status queda en "aprobada", y una aprobada tiene que seguir listándose. Por eso el criterio es
 * "tiene solicitudStatus", que es lo único que sobrevive a la aprobación.
 *
 * UNA FILA POR SOLICITUD, con sus proyectos adentro: `metadata.projectIds` es un array —se puede
 * pedir a la misma persona para varios proyectos en un solo pedido— y repetirla por proyecto haría
 * ver tres solicitudes donde hay una. Filtrar por proyecto o cliente devuelve la solicitud si
 * ALGUNO de sus proyectos coincide.
 */
/**
 * GET /users/solicitudes-overview/solicitantes - Las opciones del filtro «Solicitó»: quiénes cargaron
 * alguna solicitud (en `estado`, si viene), ordenados por nombre. Sólo los que tienen solicitudes: un
 * coordinador que nunca pidió a nadie es una opción que siempre devolvería vacío.
 */
router.get("/solicitudes-overview/solicitantes", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const estado = req.query.estado ? String(req.query.estado) : "";
        const ids = await User.distinct("metadata.solicitudCreadaPor", {
            tenantId: req.tenantObjectId,
            "metadata.solicitudStatus": estado ? estado : { $exists: true, $ne: null },
            "metadata.solicitudCreadaPor": { $ne: null },
        });
        const quienes = await solicitantesDe(req.tenantObjectId, ids.map((id) => ({ metadata: { solicitudCreadaPor: id } })));
        res.json([...quienes.entries()].map(([_id, q]) => ({ _id, nombre: q.nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")));
    }
    catch (error) {
        console.error("Solicitantes de solicitudes error:", error);
        res.status(500).json({ error: "No se pudo cargar la lista de quiénes solicitaron." });
    }
});
router.get("/solicitudes-overview", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const search = req.query.search ? String(req.query.search).trim() : "";
        const estado = req.query.estado ? String(req.query.estado) : "";
        const clientId = req.query.clientId ? String(req.query.clientId) : "";
        const projectId = req.query.projectId ? String(req.query.projectId) : "";
        /** Quién cargó la solicitud (el coordinador de la columna «Solicitó»): su id de usuario. */
        const solicitadoPor = req.query.solicitadoPor ? String(req.query.solicitadoPor) : "";
        const page = Math.max(1, Number(req.query.page) || 1);
        const limit = Math.max(1, Number(req.query.limit) || 25);
        /** «recientes» (por defecto, la última cargada arriba), «antiguas» (la primera cargada arriba), «aprobadas», «desde» o «desde_desc» (ver el orden más abajo). */
        const orden = ["antiguas", "aprobadas", "desde", "desde_desc"].includes(String(req.query.orden)) ? String(req.query.orden) : "recientes";
        const and = [{ tenantId: req.tenantObjectId }, { "metadata.solicitudStatus": { $exists: true, $ne: null } }];
        if (estado)
            and.push({ "metadata.solicitudStatus": estado });
        // Un id inválido no puede haber cargado nada: 0 resultados, no «sin filtro».
        if (solicitadoPor)
            and.push({ "metadata.solicitudCreadaPor": Types.ObjectId.isValid(solicitadoPor) ? new Types.ObjectId(solicitadoPor) : null, ...(Types.ObjectId.isValid(solicitadoPor) ? {} : { _id: null }) });
        /*
         * Cliente y proyecto son el MISMO filtro sobre `metadata.projectIds`: por cliente se resuelven
         * antes sus proyectos y se pide que la solicitud tenga alguno. Un `$in` sobre el array ya
         * significa "alguno coincide", así que no hace falta nada más.
         */
        if (projectId) {
            // Ya como ObjectId: el orden va por `aggregate`, que no castea como `find`.
            and.push({ "metadata.projectIds": Types.ObjectId.isValid(projectId) ? new Types.ObjectId(projectId) : projectId });
        }
        else if (clientId) {
            const delCliente = await Project.find({ tenantId: req.tenantObjectId, clientId }).distinct("_id");
            and.push({ "metadata.projectIds": { $in: delCliente } }); // sin proyectos → 0 resultados
        }
        /*
         * La búsqueda mira `metadata.fullName` ADEMÁS de nombre/apellido/email: una solicitud de alguien
         * que todavía no es usuario trae el nombre solo ahí, así que buscar únicamente por `firstName`
         * no encontraría justamente a las que están esperando ser aprobadas.
         */
        if (search) {
            const rx = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
            and.push({ $or: [{ "metadata.fullName": rx }, { firstName: rx }, { lastName: rx }, { email: rx }] });
        }
        const filter = { $and: and };
        /*
          EL BOTÓN «ORDENAR» (31/10/2026). Con la paginación en el server, el orden tiene que ser acá: en
          el navegador sólo se ordenaría la página que se ve.
            · «aprobadas»: las aprobadas primero; dentro de cada grupo, por fecha Desde de menor a mayor.
            · «desde»: por fecha Desde (`metadata.startDate`, «YYYY-MM-DD», así que ordena como texto) de
              menor a mayor; «desde_desc», de mayor a menor (01/11/2026).
          En todos, las que no tienen fecha Desde van al final, y el empate se rompe por la más nueva.
          Se ordenan los ids con un aggregate (hace falta un campo calculado) y después se traen las filas.
        */
        const conPopulate = (q) => q.select("firstName lastName email createdAt metadata").populate({ path: "metadata.projectIds", select: "name clientId metadata.centroCostoId metadata.centroCostoEmpresaTangoId", model: Project, populate: { path: "clientId", select: "name", model: Client } }).lean();
        const traerPagina = async () => {
            if (orden === "recientes")
                return conPopulate(User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit));
            // La que más espera, arriba (01/11/2026: es el orden con el que abre la pantalla).
            if (orden === "antiguas")
                return conPopulate(User.find(filter).sort({ createdAt: 1, _id: 1 }).skip((page - 1) * limit).limit(limit));
            const ids = await User.aggregate([
                { $match: filter },
                {
                    $addFields: {
                        _noAprobada: { $cond: [{ $eq: ["$metadata.solicitudStatus", "aprobada"] }, 0, 1] },
                        _sinDesde: { $cond: [{ $gt: [{ $ifNull: ["$metadata.startDate", ""] }, ""] }, 0, 1] },
                    },
                },
                { $sort: { ...(orden === "aprobadas" ? { _noAprobada: 1 } : {}), _sinDesde: 1, "metadata.startDate": orden === "desde_desc" ? -1 : 1, createdAt: -1, _id: -1 } },
                { $skip: (page - 1) * limit },
                { $limit: limit },
                { $project: { _id: 1 } },
            ]);
            const filas = await conPopulate(User.find({ _id: { $in: ids.map((x) => x._id) } }));
            const porId = new Map(filas.map((f) => [String(f._id), f]));
            return ids.map((x) => porId.get(String(x._id))).filter(Boolean);
        };
        const [docs, total] = await Promise.all([traerPagina(), User.countDocuments(filter)]);
        // El centro de costo de cada proyecto, para su columna (01/11/2026): una consulta para toda la página.
        await resolverCentroCostoDeProyectos(docs.flatMap((u) => (u.metadata?.projectIds || []).filter((p) => p && typeof p === "object")));
        /*
          LA OBRA SOCIAL DE LAS APROBADAS, para la columna de Solicitudes.
    
          Vive en el CONTRATO, no en la solicitud: se busca el que la aprobación dejó atado con
          `solicitudId` (ver `assign-member`). El filtro por proyecto va primero para que la consulta use
          el índice de `projectId` y no recorra todos los UserProject; la proyección deja sólo lo de la
          obra social, porque un UserProject entero pesa mucho.
    
          El CUIL sale de la PERSONA del contrato, que puede no ser la solicitud (una solicitud de la app
          apunta a alguien que ya existía): es contra ese CUIL que ARCA contesta.
        */
        const idsAprobadas = docs.filter((u) => (u.metadata?.solicitudStatus || "pendiente") === "aprobada").map((u) => u._id);
        const obraSocialPorSolicitud = new Map();
        if (idsAprobadas.length > 0) {
            const projectIds = [...new Set(docs.flatMap((u) => (u.metadata?.projectIds || []).map((p) => String(p?._id || p))).filter((id) => Types.ObjectId.isValid(id)))];
            const ups = await UserProject.find({
                ...(projectIds.length ? { projectId: { $in: projectIds.map((id) => new Types.ObjectId(id)) } } : {}),
                "contracts.solicitudId": { $in: idsAprobadas },
            })
                .select("projectId userId contracts._id contracts.solicitudId contracts.empresaContratoId contracts.nombre_empresa_contrato contracts.categoria_sat_id contracts.obraSocialId contracts.obraSocialOrigen contracts.obraSocialNoFigura contracts.obraSocialConstatadaEl contracts.estadoContrato")
                .lean();
            const pedidas = new Set(idsAprobadas.map(String));
            const contratos = ups.flatMap((up) => (up.contracts || []).filter((c) => pedidas.has(String(c.solicitudId || ""))));
            /*
              LA MISMA CASCADA QUE LA GRILLA DE CONTRATOS (`afipCompleteness`), resuelta acá para que
              Solicitudes muestre el MISMO código: categoría → convenio (o la empleadora, si la categoría es
              de excluidos de convenio) → obra social por defecto. Es lo que rige cuando ARCA no devuelve
              una propia («no figura»), y es lo que la celda escribe en ese caso. Antes Solicitudes decía
              «Convenio» a secas, sin el número, y Contratos decía «120900»: el mismo contrato, dos lecturas.
            */
            const CONVENIO_EXCLUIDO = "9999/99";
            const categoriaIds = [...new Set(contratos.map((c) => c.categoria_sat_id).filter((id) => id != null).map(Number))];
            const categorias = categoriaIds.length ? await CategoriaSat.find({ "data.id": { $in: categoriaIds } }).select("data.id data.convenio").lean() : [];
            const cctDeCategoria = new Map(categorias.map((c) => [Number(c.data?.id), String(c.data?.convenio || "").trim()]));
            const ccts = [...new Set([...cctDeCategoria.values()].filter(Boolean))];
            const convenios = ccts.length ? await Convenio.find({ externalId: { $in: ccts } }).select("externalId obraSocialDefaultId obraSocialId").lean() : [];
            const convenioPorCct = new Map(convenios.map((c) => [String(c.externalId || "").trim(), c]));
            const empresaIds = [...new Set(contratos.map((c) => c.empresaContratoId).filter(Boolean).map(String))];
            const empresas = empresaIds.length ? await Company.find({ _id: { $in: empresaIds.map((id) => new Types.ObjectId(id)) } }).select("razonSocial cuit obraSocialDefaultId obraSocialId obrasSocialesIds").lean() : [];
            const empresaPorId = new Map(empresas.map((e) => [String(e._id), e]));
            const cctDe = (c) => cctDeCategoria.get(Number(c.categoria_sat_id)) || "";
            // El `data.id` de la obra social que rige por defecto para ese contrato, o null si nada la define.
            const sugeridaDe = (c) => {
                const cct = cctDe(c);
                if (!cct)
                    return null;
                const fuente = cct === CONVENIO_EXCLUIDO ? empresaPorId.get(String(c.empresaContratoId || "")) : convenioPorCct.get(cct);
                const id = fuente ? (fuente.obraSocialDefaultId ?? fuente.obraSocialId ?? null) : null;
                return id != null ? Number(id) : null;
            };
            const codigosOs = [...new Set([...contratos.map((c) => c.obraSocialId), ...contratos.map(sugeridaDe)].filter((id) => id != null).map(Number))];
            const obras = codigosOs.length ? await ObraSocial.find({ "data.id": { $in: codigosOs } }).select("_id externalId name data.id data.nombre").lean() : [];
            const obraDe = new Map(obras.map((o) => [Number(o.data?.id), o]));
            for (const up of ups) {
                for (const [i, c] of (up.contracts || []).entries()) {
                    const sid = String(c.solicitudId || "");
                    if (!pedidas.has(sid))
                        continue;
                    const os = c.obraSocialId != null ? obraDe.get(Number(c.obraSocialId)) : null;
                    const idSugerida = sugeridaDe(c);
                    const sugerida = idSugerida != null ? obraDe.get(idSugerida) : null;
                    const empresa = empresaPorId.get(String(c.empresaContratoId || ""));
                    // La que rige tiene que estar REGISTRADA por la empleadora ante ARCA; sin padrón extraído no se opina (null).
                    const registradas = (empresa?.obrasSocialesIds || []).map(String);
                    const rige = os || sugerida;
                    const registrada = !rige || registradas.length === 0 ? null : registradas.includes(String(rige._id));
                    obraSocialPorSolicitud.set(sid, {
                        projectId: String(up.projectId),
                        userId: String(up.userId),
                        // Referencia para `PATCH …/contracts/:index/obra-social`: el `_id` del subdocumento si lo
                        // tiene y, si no (los contratos viejos no lo tienen), su posición en el array.
                        contratoId: c._id ? String(c._id) : String(i),
                        cuil: "", // se completa abajo, con la ficha de la persona
                        empresaContratoId: c.empresaContratoId ? String(c.empresaContratoId) : null,
                        empresaNombre: c.nombre_empresa_contrato || "",
                        // Mismo criterio que `constatacion` de la grilla de Contratos (afipCompleteness).
                        estado: c.obraSocialNoFigura ? "no_figura" : c.obraSocialOrigen === "constatada" ? "afiliada" : "sin_constatar",
                        rnos: os?.externalId ? String(os.externalId) : "",
                        nombre: os?.data?.nombre || os?.name || "",
                        constatadaEl: c.obraSocialConstatadaEl || null,
                        // Lo que la celda compartida necesita para decir lo mismo que Contratos (ver CeldaObraSocial).
                        rnosSugerido: sugerida?.externalId ? String(sugerida.externalId) : "",
                        nombreSugerida: sugerida?.data?.nombre || sugerida?.name || "",
                        convenioCct: cctDe(c),
                        tieneCategoria: c.categoria_sat_id != null,
                        registrada,
                        empresaCuit: String(empresa?.cuit || ""),
                    });
                }
            }
        }
        /*
          LA PERSONA DE CADA SOLICITUD: a quien se valida en ARCA.
    
          Una solicitud cargada desde la app es un usuario de paso sin CUIT que apunta a la persona real
          (`solicitudUserId`), y al aprobarla el contrato va a la ficha de esa persona. El CUIT, el sello
          del nombre y el CUIL de la obra social son de ELLA: leerlos de la solicitud dejaba a todas las
          de la app sin «Validar en ARCA» (las 14 aprobadas del 28/09 no tenían CUIT en la solicitud; sus
          14 personas, sí). La del contrato manda; si no hay contrato, la que apunta la solicitud; si no
          apunta a nadie, la solicitud misma es la persona.
        */
        const personaDe = new Map(docs.map((u) => [String(u._id), obraSocialPorSolicitud.get(String(u._id))?.userId || (u.metadata?.solicitudUserId ? String(u.metadata.solicitudUserId) : String(u._id))]));
        const otrasPersonas = [...new Set([...personaDe.entries()].filter(([sid, pid]) => sid !== pid && Types.ObjectId.isValid(pid)).map(([, pid]) => pid))];
        const fichaDe = new Map(docs.map((u) => [String(u._id), u.metadata || {}]));
        if (otrasPersonas.length > 0) {
            const personas = await User.find({ _id: { $in: otrasPersonas } }).select("metadata.cuit metadata.sinCuit metadata.nombreValidadoArcaAt").lean();
            for (const p of personas)
                fichaDe.set(String(p._id), p.metadata || {});
        }
        for (const [sid, os] of obraSocialPorSolicitud)
            os.cuil = String(fichaDe.get(os.userId)?.cuit || fichaDe.get(sid)?.cuit || "");
        // Para la columna «Solicitó» (ver `solicitantesDe`).
        const solicitantes = await solicitantesDe(req.tenantObjectId, docs);
        // Para la columna «Reemplazo»: a quién reemplaza. La solicitud guarda sólo el id; una consulta por página.
        const idsReemplazados = [...new Set(docs.filter((u) => u.metadata?.isReplacement).map((u) => String(u.metadata?.replacedUserId || "")).filter((id) => Types.ObjectId.isValid(id)))];
        const nombreReemplazado = new Map();
        if (idsReemplazados.length) {
            const personas = await User.find({ _id: { $in: idsReemplazados.map((id) => new Types.ObjectId(id)) }, tenantId: req.tenantObjectId }).select("firstName lastName email metadata.fullName").lean();
            for (const p of personas)
                nombreReemplazado.set(String(p._id), p.metadata?.fullName || `${p.firstName || ""} ${p.lastName || ""}`.trim() || p.email || "");
        }
        /*
          EL ÚLTIMO CONTRATO DE LA PERSONA (27/10/2026), en cualquier proyecto: el de alta más reciente (a
          igual alta, el cargado después). Es lo que pregunta quien aprueba: si ya trabaja, hasta cuándo, o
          si viene de un contrato vencido; la pantalla avisa si el período pedido se le superpone.
          Es el último ANTERIOR a lo pedido: alta antes del inicio de la solicitud (pedido del 27/10/2026).
          Si no, una vez aprobada, su propio contrato pasaba a ser «el último» y siempre se superponía con
          lo pedido. Además nunca cuenta el que dejó la propia solicitud (`contracts.solicitudId`). Las
          solicitudes de alguien nuevo no tienen.
        */
        const personasIds = [...new Set([...personaDe.values()].filter((id) => Types.ObjectId.isValid(id)))].map((id) => new Types.ObjectId(id));
        const contratosDe = new Map();
        if (personasIds.length > 0) {
            const vinculos = await UserProject.find({ userId: { $in: personasIds } }).select("userId nombre_proyecto contracts.fecha_alta_contrato contracts.fecha_baja_contrato contracts.nombre_contrato contracts.fecha_carga contracts.solicitudId contracts.estadoContrato").lean();
            for (const v of vinculos) {
                const lista = contratosDe.get(String(v.userId)) || [];
                for (const c of v.contracts || [])
                    if (fechaISO(c?.fecha_alta_contrato))
                        lista.push({ c, proyecto: String(v.nombre_proyecto || "") });
                contratosDe.set(String(v.userId), lista);
            }
        }
        const claveContrato = (c) => `${fechaISO(c.fecha_alta_contrato) || ""}|${String(c.fecha_carga || "")}`;
        const ultimoContratoDe = (personaId, solicitudId, inicioPedido) => {
            const inicio = fechaISO(inicioPedido);
            let mejor = null;
            for (const x of contratosDe.get(personaId) || []) {
                if (String(x.c.solicitudId || "") === solicitudId)
                    continue;
                if (inicio && fechaISO(x.c.fecha_alta_contrato) >= inicio)
                    continue;
                if (!mejor || claveContrato(x.c) > claveContrato(mejor.c))
                    mejor = x;
            }
            return mejor ? { alta: fechaISO(mejor.c.fecha_alta_contrato), baja: fechaISO(mejor.c.fecha_baja_contrato) || null, nombre: String(mejor.c.nombre_contrato || ""), proyecto: mejor.proyecto, estadoContrato: String(mejor.c.estadoContrato || "") } : null;
        };
        const rows = docs.map((u) => {
            const m = u.metadata || {};
            const personaId = personaDe.get(String(u._id)) || String(u._id);
            // Si la ficha de la persona no se encontró (borrada), queda lo que trae la solicitud.
            const ficha = fichaDe.get(personaId) || m;
            const proyectos = (m.projectIds || [])
                .filter((p) => p && typeof p === "object")
                .map((p) => ({ _id: String(p._id), name: p.name || "", clienteId: p.clientId?._id ? String(p.clientId._id) : "", clienteNombre: p.clientId?.name || "", centroCosto: etiquetaCentroCostoDe(p) }));
            return {
                _id: String(u._id),
                // El alta desde mobile guarda el nombre en `metadata.fullName` y deja firstName/lastName vacíos.
                nombre: m.fullName || `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email,
                email: u.email,
                estado: m.solicitudStatus || "pendiente",
                creadaEl: u.createdAt,
                solicitante: m.solicitudCreadaPor ? solicitantes.get(String(m.solicitudCreadaPor)) || null : null,
                proyectos,
                // El resto va crudo: quién lo resuelve a nombre es la pantalla, contra los catálogos que ya
                // tiene cargados (roles frame, categorías SAT, estados), igual que la pestaña del proyecto.
                roleFrameId: m.roleFrameId ?? null,
                rolesFrameIds: m.rolesFrameIds ?? null,
                roles_frame: m.roles_frame ?? null,
                categoriaSatId: m.categoriaSatId ?? null,
                tipoImpositivo: m.tipoImpositivo ?? null,
                contratoId: m.contratoId ? String(m.contratoId) : null,
                nombreContrato: m.nombre_contrato ?? null,
                startDate: m.startDate ?? null,
                dueDate: m.dueDate ?? null,
                schedule: m.schedule ?? null,
                dailyRate: m.dailyRate ?? null,
                comentarios: m.comentarios ?? null,
                solicitudUserId: m.solicitudUserId ? String(m.solicitudUserId) : null,
                motivoRechazo: m.solicitudMotivoRechazo || null,
                // Renueva un contrato por vencer: la tabla la muestra con la etiqueta «Renovación».
                esRenovacion: !!m.esRenovacion,
                // Columna «Reemplazo» (02/12/2026): sí/no y el motivo; el nombre del motivo lo resuelve la tabla.
                esReemplazo: !!m.isReplacement,
                motivoReemplazoId: m.isReplacement && m.motivoReemplazoId ? String(m.motivoReemplazoId) : null,
                reemplazaA: m.isReplacement && m.replacedUserId ? nombreReemplazado.get(String(m.replacedUserId)) || null : null,
                // Lo que usa «Validar en ARCA» desde Solicitudes, de la PERSONA (ver `personaDe`): el nombre
                // contra el padrón (por CUIT) y la obra social de las aprobadas (por empleadora).
                personaId,
                cuit: ficha.cuit || m.cuit || null,
                sinCuit: ficha.cuit ? false : !!(ficha.sinCuit ?? m.sinCuit),
                nombreValidadoArcaAt: ficha.nombreValidadoArcaAt || null,
                empresaContratoId: m.empresaContratoId ? String(m.empresaContratoId) : null,
                // Sólo las aprobadas: la obra social del contrato que dejó su aprobación.
                obraSocial: obraSocialPorSolicitud.get(String(u._id)) || null,
                ultimoContrato: ultimoContratoDe(personaId, String(u._id), m.startDate),
                // Lo que el detalle muestra en «Se superpone con contrato que ya tiene» (la foto que sacó el server al
                // pedirla o editarla, ver `services/superposicion.ts`): la tabla lo marca en la columna Solicitud.
                superposiciones: Array.isArray(m.avisosSuperposicion) ? m.avisosSuperposicion.map((a) => ({ tipo: a?.tipo === "horario" ? "horario" : "fechas", mensaje: String(a?.mensaje || "") })) : [],
            };
        });
        res.json({ rows, total, page, totalPages: Math.max(1, Math.ceil(total / limit)) });
    }
    catch (error) {
        console.error("Get solicitudes overview error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  POST /users/:id/roles-frame — sumarle un oficio a la ficha de una persona.

  Cuando se contrata a alguien puede aparecer que además hace otra cosa —«este también es Utilero»—, y
  eso es un dato de la persona, no del contrato: la próxima vez tiene que estar ahí. Lo descubre quien
  está contratando, así que se agrega desde donde está esa persona: la solicitud del móvil y el wizard
  de Configurar Miembro.

  Endpoint propio y no un PATCH de la ficha entera, por dos razones. Una: `PATCH /users/:id` reemplaza
  `metadata` completo, así que para agregar un id habría que reenviar toda la ficha y cualquier campo
  que el cliente no conozca se perdería. Acá es un `$addToSet` sobre un solo campo. La otra: el móvil
  no tiene —ni debe tener— permiso para editar la ficha de otra persona, y esto sí puede hacerlo.

  SÓLO AGREGA. Quitar un oficio se hace desde Usuarios, con la ficha a la vista.
*/
router.post("/:id/roles-frame", requireTenant, authenticateToken, requireAnyPermission("admin_users:view", MOBILE_USERS), async (req, res) => {
    try {
        const ids = Array.isArray(req.body?.roleFrameIds) ? req.body.roleFrameIds.filter((id) => Types.ObjectId.isValid(String(id))).map((id) => new Types.ObjectId(String(id))) : [];
        if (ids.length === 0) {
            res.status(400).json({ error: "No vino ningún rol empresa válido" });
            return;
        }
        const user = await User.findOneAndUpdate({ _id: req.params.id, tenantId: req.tenantObjectId }, { $addToSet: { "metadata.roles_frame": { $each: ids } } }, { new: true })
            .select("metadata.roles_frame")
            .populate({ path: "metadata.roles_frame", select: "name", model: RoleFrame })
            .lean();
        if (!user) {
            res.status(404).json({ error: "User not found" });
            return;
        }
        res.json({ rolesFrame: user.metadata?.roles_frame || [] });
    }
    catch (error) {
        console.error("Add roles frame error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  CREAR USUARIO: administración, o una SOLICITUD desde la app.

  Pedía `admin_users:view` a secas, y con eso la «Solicitud de Contratación» del móvil sólo funcionaba
  si quien la mandaba era además administrador: para un coordinador —que es quien la usa— terminaba en
  403 al tocar Enviar. Es el mismo agujero que tenía el listado de usuarios.

  Una solicitud no es un usuario: nace inactiva, con `isSolicitud`, y no existe como persona hasta que
  alguien la aprueba desde el escritorio. Por eso el permiso del móvil alcanza SÓLO para eso; crear un
  usuario de verdad sigue pidiendo el de administración.
*/
const permisoParaCrearUsuario = (req, res, next) => {
    const esSolicitud = req.body?.metadata?.isSolicitud === true;
    const middleware = esSolicitud ? requireAnyPermission("admin_users:view", MOBILE_USERS) : requirePermission("admin_users:view");
    return middleware(req, res, next);
};
/*
  CORREGIR O CANCELAR UNA SOLICITUD PROPIA, DESDE LA APP.

  Pedir un alta desde el móvil ya funcionaba con el permiso de Contratación (ver
  `permisoParaCrearUsuario`): una solicitud no es un usuario. Lo que faltaba era lo obvio —la misma
  persona no podía corregir ni cancelar lo que acababa de pedir: el endpoint exigía permiso de
  administración y contestaba «Insufficient permissions»—, así que para dar de baja un pedido propio
  había que pedirle a administración que lo hiciera.

  SE RELAJA SÓLO PARA ESO, y con tres condiciones:
    · el documento es una solicitud PENDIENTE (aprobada ya es una persona con contrato: ahí manda el panel);
    · es SUYA (`solicitudCreadaPor`), o tan vieja que no guardó quién la pidió y no hay a quién atribuirla;
    · al cambiar el estado, sólo puede CANCELAR. Rechazar es la decisión de quien aprueba, no de quien pide.

  Cualquier otro caso sigue pidiendo `admin_users:view`, como antes.
*/
const permisoSobreSolicitudPropia = (opciones = {}) => async (req, res, next) => {
    const admin = requirePermission("admin_users:view");
    try {
        if (!Types.ObjectId.isValid(String(req.params.id)))
            return admin(req, res, next);
        const objetivo = await User.findOne({ _id: req.params.id, tenantId: req.tenantObjectId }).select("metadata.isSolicitud metadata.solicitudStatus metadata.solicitudCreadaPor").lean();
        const m = objetivo?.metadata || {};
        const estado = String(m.solicitudStatus || (m.isSolicitud ? "pendiente" : ""));
        /*
          Cancelar es sobre una PENDIENTE. Borrar (`incluirCerradas`) va sobre CUALQUIERA propia: rechazada,
          cancelada y también APROBADA. Una aprobada ya es una contratación y borrarla deshace su contrato
          (lo hace el handler), pero quien la pidió tiene que poder deshacerla desde la app: antes eso
          quedaba sólo para el panel y la lista de Contratación no se podía limpiar desde el teléfono.
          Sigue siendo sólo la PROPIA: las de otro coordinador caen en el `admin` de abajo.
    
          EDITAR (`incluirRechazadas`) alcanza además a una RECHAZADA. Un rechazo dice qué faltaba
          justamente para que se pueda arreglar: si corregirla exigiera el permiso del panel, la única
          salida desde la app sería cargar la solicitud de nuevo desde cero, perdiendo el rechazo y todo
          lo que ya estaba bien. Al guardarla, el handler la devuelve a pendiente (ver `solicitudReenviada`).
        */
        const editables = opciones.incluirRechazadas ? ["pendiente", "rechazada"] : ["pendiente"];
        const alcanzada = opciones.incluirCerradas ? !!estado : m.isSolicitud === true && editables.includes(estado);
        const propia = !m.solicitudCreadaPor || String(m.solicitudCreadaPor) === String(req.user.userId);
        const accionPermitida = !opciones.soloCancelar || String((req.body || {}).status || "") === "cancelada";
        if (alcanzada && propia && accionPermitida) {
            // Marca para el handler: con el permiso del móvil, la solicitud NO puede dejar de ser una solicitud.
            req.solicitudPropiaDelMovil = true;
            return requireAnyPermission("admin_users:view", MOBILE_USERS)(req, res, next);
        }
        return admin(req, res, next);
    }
    catch (e) {
        console.error("[SOLICITUD] No se pudo evaluar el permiso sobre la solicitud:", e);
        return admin(req, res, next);
    }
};
// POST /users - Crear usuario
/*
  ¿LO QUE SE ESTÁ PIDIENDO SE SUPERPONE CON LO QUE LA PERSONA YA TIENE?

  Lo pregunta el formulario de solicitud mientras se carga, para avisar antes de mandar: contratos en
  cualquier proyecto (también el mismo) y otras solicitudes pendientes. Regla en
  `utils/superposicionContratos.ts`. Son avisos: no frena nada.
*/
router.post("/superposiciones", requireTenant, authenticateToken, requireAnyPermission("admin_users:view", MOBILE_USERS), async (req, res) => {
    try {
        const { userId, excluirSolicitudId, pedido } = req.body || {};
        if (!userId || !pedido) {
            res.json({ superposiciones: [] });
            return;
        }
        const p = pedido;
        const lista = await superposicionesDeAlta(req.tenantObjectId, String(userId), {
            desde: String(p.desde || ""),
            hasta: String(p.hasta || ""),
            fechas: Array.isArray(p.fechas) ? p.fechas.map(String) : undefined,
            dias: Array.isArray(p.dias) ? p.dias.map(Number) : [],
            rotativos: !!p.rotativos,
            inTime: String(p.inTime || ""),
            outTime: String(p.outTime || ""),
            shiftIds: Array.isArray(p.shiftIds) ? p.shiftIds.map(String) : [],
        }, excluirSolicitudId ? String(excluirSolicitudId) : undefined);
        res.json({ superposiciones: lista });
    }
    catch (error) {
        console.error("Superposiciones error:", error);
        res.status(500).json({ error: "No se pudo revisar si se superpone con otros contratos." });
    }
});
/*
  ¿LA PERSONA YA TIENE UN CONTRATO EN ESAS FECHAS? Si tiene, sólo se la contrata por Servicios: los
  formularios de alta lo preguntan al cargar las fechas, antes de ofrecer los tipos de contrato. `hasta`
  vacío es sin fin. Regla en `compartido/altaVigente.ts` (21/11/2026): un alta MENSUAL deja sólo Servicios
  (`contrato`); una por JORNADA, sólo frena otra alta con la misma empresa (`mismaEmpleadora`, con
  `empresaId`). `aviso`: lo que va a pasar, para cuando todavía no hay fechas. El guardado la vuelve a revisar.
*/
router.post("/contrato-en-fechas", requireTenant, authenticateToken, requireAnyPermission("admin_users:view", MOBILE_USERS), async (req, res) => {
    try {
        const { userId, desde, hasta, fechas, empresaId, excluir } = req.body || {};
        // Editar Miembro: el contrato que se edita (proyecto + índice; sin índice, el último no anulado) no se frena consigo mismo.
        let excluido = null;
        if (excluir?.projectId && Types.ObjectId.isValid(String(excluir.projectId)) && userId && Types.ObjectId.isValid(String(userId))) {
            const up = await UserProject.findOne({ userId: new Types.ObjectId(String(userId)), projectId: new Types.ObjectId(String(excluir.projectId)) }).select("contracts.estadoContrato").lean();
            const indice = excluir.contractIndex !== undefined && excluir.contractIndex !== null && excluir.contractIndex !== "" ? Number(excluir.contractIndex) : ultimoNoAnulado(up?.contracts || []);
            if (up && Number.isInteger(indice) && indice >= 0)
                excluido = { userProjectId: String(up._id), contractIndex: indice };
        }
        const d = await decisionAltaDePersona(req.tenantObjectId, userId ? String(userId) : undefined, { desde: String(desde || ""), hasta: String(hasta || ""), fechas: Array.isArray(fechas) ? fechas.map(String) : undefined }, empresaId ? String(empresaId) : null, excluido);
        const resumen = (a, mensaje) => ({ proyectoNombre: a.proyectoNombre, desde: a.desde, hasta: a.hasta, liquidacion: a.liquidacion, empresaNombre: a.empresaNombre, nombreContrato: a.nombreContrato, modalidadContrato: a.modalidadContrato, liquidacionTexto: a.liquidacionTexto, mensaje });
        res.json({
            contrato: d.soloServicios ? resumen(d.soloServicios, d.mensaje) : null,
            mismaEmpleadora: !d.soloServicios && d.mismaEmpleadora ? resumen(d.mismaEmpleadora, d.mensaje) : null,
            aviso: d.altas[0] ? avisoSinFechas(d.soloServicios || d.altas[0]) : "",
        });
    }
    catch (error) {
        console.error("Contrato en fechas error:", error);
        res.status(500).json({ error: "No se pudo revisar si tiene un contrato en esas fechas." });
    }
});
router.post("/", requireTenant, authenticateToken, permisoParaCrearUsuario, async (req, res) => {
    try {
        const data = createUserSchema.parse(req.body);
        normalizarRolesFrame(data.metadata);
        const errorTerceros = prepararCuentasDeTerceros(data.metadata);
        if (errorTerceros)
            return res.status(400).json({ success: false, message: errorTerceros });
        // El CBU con los dígitos verificadores del BCRA (13/12/2026, `compartido/cbu.ts`).
        const errorCbu = errorDeCbu(data.metadata?.cbu);
        if (errorCbu)
            return res.status(400).json({ success: false, message: errorCbu });
        /*
          UNA SOLICITUD DE CONTRATACIÓN: lo que el server valida y sella antes de guardarla vive en
          `services/solicitudes.ts`, compartido con el alta masiva de plantillas de equipo.
        */
        if (data.metadata?.isSolicitud === true) {
            const m = data.metadata;
            // Sólo el alta individual: las masivas (plantillas, reemplazos) tienen su propia revisión por lote.
            const pedido = pedidoDesdeSolicitud(m);
            // El trámite del TIPO elegido (no el que dice el cliente, que puede venir de un formulario viejo); sin tipo, el del cliente.
            // Un agregado al contrato vigente (16/12/2026) no tiene trámite propio: no lo frena «sólo Servicios».
            const agregado = await esTipoAgregado(m.contratoId);
            const tramite = agregado ? null : (await tramiteDelTipo(m.contratoId)) || m.tipoImpositivo;
            const rechazo = (await personaDeLaSolicitudNoCoincide(req.tenantObjectId, m)) ||
                (await rechazoAltaArcaConContrato(req.tenantObjectId, m.solicitudUserId ? String(m.solicitudUserId) : undefined, tramite, pedido, m.empresaContratoId ? String(m.empresaContratoId) : null)) ||
                (await prepararSolicitudNueva(req.tenantObjectId, req.user.userId, m));
            if (rechazo) {
                res.status(400).json({ error: rechazo });
                return;
            }
            if (agregado) {
                // Necesita el contrato al que se suma; y superponerse con él es justamente lo que es: no se avisa.
                const rango = rangoDelAgregado(m.startDate, m.dueDate, m.fechasTrabajadas);
                const proyecto = (m.projectIds || [])[0];
                if (m.solicitudUserId && proyecto && rango && !(await contratoVigenteParaAgregado(proyecto, m.solicitudUserId, rango))) {
                    res.status(400).json({ error: MENSAJE_SIN_VIGENTE });
                    return;
                }
                m.avisosSuperposicion = [];
            }
        }
        // Verificar que no existe usuario con el mismo email en el tenant
        const existingUser = await User.findOne({
            email: data.email,
            tenantId: req.tenantObjectId,
        });
        if (existingUser) {
            res.status(409).json({ error: "Email already exists in this tenant" });
            return;
        }
        // Si no se especifican roles, asignar rol por defecto
        let rolesToAssign = data.roles;
        if (!rolesToAssign || rolesToAssign.length === 0)
            rolesToAssign = await rolesPorDefecto(req.tenantObjectId);
        // Verificar que todos los roles existen en el tenant
        if (rolesToAssign.length > 0) {
            const roleObjectIds = toObjectIdArray(rolesToAssign);
            if (roleObjectIds.length !== rolesToAssign.length) {
                res.status(400).json({ error: "Some role IDs are invalid" });
                return;
            }
            const existingRoles = await Role.find({
                _id: { $in: roleObjectIds },
                tenantId: req.tenantObjectId,
            });
            if (existingRoles.length !== rolesToAssign.length) {
                res.status(400).json({ error: "Some roles do not exist in this tenant" });
                return;
            }
            rolesToAssign = roleObjectIds.map((id) => id.toString());
        }
        /*
          EL SELLO "validado en ARCA" LO PONE EL SERVIDOR, NUNCA EL CLIENTE.
    
          El alta puede pedir `validarConArca: true` (lo hace el botón del formulario), pero el sello se
          escribe solo después de que ESTE proceso vio la respuesta del organismo. Aceptar un
          `nombreValidadoArcaAt` que viene en el body sería dejar que cualquiera marque como confirmado un
          nombre que ARCA nunca vio, y ese sello es justamente lo que evita volver a consultarlo: una vez
          puesto, nadie lo revisa de nuevo.
    
          Es una consulta más además de la del botón, y está bien que así sea: la del botón sirve para
          completar el formulario, y esta es la que respalda el sello. Dar de alta a alguien no es una
          operación frecuente.
        */
        // Mismo criterio que el registro público: el CUIT identifica a la persona, el email no.
        const cuitAlta = normalizarCuit(String(data.metadata?.cuit || ""));
        if (cuitAlta) {
            const duplicado = await usuarioExistenteConCuit(req.tenantObjectId, cuitAlta);
            if (duplicado) {
                res.status(409).json({ error: `Ese CUIT ya figura a nombre de ${duplicado.nombre}${duplicado.email ? ` (${duplicado.email})` : ""}. Buscá esa ficha en el listado, o revisá el número si esperabas otra persona.` });
                return;
            }
        }
        delete data.metadata?.nombreValidadoArcaAt;
        if (req.body?.validarConArca === true) {
            const cuit = normalizarCuit(String(data.metadata?.cuit || ""));
            const tenantDoc = await Tenant.findById(req.tenantObjectId).lean();
            const cfg = getTenantAfipConfig(tenantDoc);
            if (cuitEsValido(cuit) && cfg) {
                try {
                    const r = await consultarPadron(String(req.tenantObjectId), cfg, cuit);
                    const sellado = r.encontrado ? nombreParaSellar(r, data) : null;
                    if (sellado) {
                        data.firstName = sellado.firstName;
                        data.lastName = sellado.lastName;
                        data.metadata = { ...(data.metadata || {}), nombreValidadoArcaAt: new Date() };
                    }
                }
                catch {
                    // Sin sello: el alta sigue igual y la persona queda "sin validar", que es lo que es.
                }
            }
        }
        const user = new User({
            ...data,
            roles: rolesToAssign,
            tenantId: req.tenantObjectId,
        });
        await user.save();
        // Los efectos de una solicitud nueva (renovación, aviso a quien aprueba): `services/solicitudes.ts`.
        if (user.metadata?.isSolicitud === true)
            await efectosDeSolicitudNueva(req.tenantObjectId, req.user.userId, user);
        // Sync projects: Add this user to assignedUsers of selected projects
        if (user.projectIds && user.projectIds.length > 0) {
            await Project.updateMany({ _id: { $in: user.projectIds }, tenantId: req.tenantObjectId }, { $addToSet: { assignedUsers: user._id } });
        }
        // Cuenta como usuario del tenant. Una solicitud NO: entra al aprobarse (ver `services/conteoUsuariosTenant.ts`).
        if (user.metadata?.isSolicitud !== true)
            await sumarAlConteo(req.tenantObjectId, user._id);
        // Devolver usuario sin password y con roles poblados
        const userResponse = await User.findById(user._id)
            .select("-password")
            .populate("roles", "name description permissions")
            .populate("clientIds", "name")
            .populate("projectIds", "name")
            .populate({ path: "metadata.roles_frame", select: "name", model: RoleFrame });
        res.status(201).json(userResponse);
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            res.status(400).json({ error: "Invalid data", details: error.errors });
            return;
        }
        console.error("Create user error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// GET /users/directory - Listar usuarios del tenant para selectores (Sin permiso de admin)
// Query params: ?status=active|inactive|all (default: active)
// Caché corta en memoria de /users/directory por tenant+status: el populate anidado de
// metadata.projects (contratos de ~1500+ usuarios) mide 30+ segundos incluso ya acotado a los
// campos usados — la latencia real está en el roundtrip a Mongo, no en el volumen que viaja. Este
// directorio es de solo lectura y no cambia todo el tiempo, así que amortizar con un TTL corto es
// más efectivo que seguir exprimiendo la query. Si el proceso corre en varias instancias (PM2
// cluster), cada una cachea por su cuenta: la inconsistencia entre instancias con un TTL de este
// tamaño es aceptable acá (roster de un reporte, no un dato transaccional).
const DIRECTORY_CACHE_TTL_MS = 90_000;
/** Hasta acá una copia vencida se sirve igual, refrescando por detrás. Más vieja que esto, se espera. */
const DIRECTORY_STALE_MS = 15 * 60_000;
const directoryCache = new Map();
/**
 * La consulta del directorio, sin caché ni HTTP: lo que tarda 20-30 s cuando no hay nada cacheado.
 *
 * Está afuera del handler para poder llamarla también en segundo plano, cuando se refresca una copia
 * vencida mientras al que preguntó ya se le contestó con la anterior.
 */
const consultarDirectorio = async (tenantObjectId, status) => {
    const filter = { tenantId: tenantObjectId };
    if (status === "inactive") {
        filter["metadata.activo"] = { $ne: true };
    }
    else if (status === "all") {
        // No filter on activo - return all users
    }
    else {
        // Default: active only
        filter["metadata.activo"] = true;
    }
    // Ningún consumidor de este directory (RequestsPage.tsx, mobile ActivityLogs.tsx) lee
    // areaId POBLADO de metadata.projects (solo el areaId crudo, como id) —
    // ese sub-populate triple, multiplicado por cada proyecto de cada uno de los ~1500+ usuarios
    // del tenant, era puro costo sin uso. `/users` (el endpoint completo) sigue poblándolos para
    // quien sí los necesite.
    //
    // `contracts` también se acota a los campos que realmente se leen (vigencia + área/turno): hay
    // UserProject con hasta ~95 contratos históricos, cada uno con decenas de campos (sueldos, URLs
    // de PDFs, el JSON crudo de la consulta a AFIP, etc.) que nadie mira desde este directory — solo
    // infla el payload y fue lo que estaba causando timeouts. El historial completo sigue disponible
    // desde `/users` o `/users/:id` para quien sí lo necesite.
    /*
      `metadata` VIENE RECORTADA, y esto es lo que hacía lento al directorio.
  
      Estaba pidiendo el subdocumento ENTERO: cuarenta campos por persona —domicilio, CBU, número de
      cuenta, CUIT, fecha de nacimiento, obra social— por cada uno de los ~1400 usuarios del tenant.
      Medido contra la base: 1.4 MB de respuesta, de los cuales 1.1 MB eran esos campos que ninguna
      de las dos pantallas que consumen este endpoint llega a leer. El tiempo de este endpoint es
      proporcional a los bytes, así que era más de la mitad de la espera.
  
      Los consumidores (`RequestsPage.tsx` y la vista Novedades del móvil) leen exactamente dos cosas
      de `metadata`: `activo` y `projects`. Se agregan `id` y `fullName`, que pesan nada y son como se
      matchea a la gente que viene de FRAME y a las solicitudes sin nombre cargado.
  
      Si una pantalla necesita otro campo de la ficha, lo pide a `/users/:id`: este endpoint es un
      roster, no la ficha de nadie.
    */
    const users = await User.find(filter)
        .select("firstName lastName email projectIds roles metadata.activo metadata.id metadata.fullName metadata.projects")
        // `roles` con nombre y permisos: mobile los necesita para distinguir a los coordinadores al
        // armar el roster de novedades —hoy por permiso, antes por el nombre del rol—. Es un array chico
        // de refs con unos pocos strings, cuesta bastante menos que lo de arriba.
        .populate({ path: "roles", select: "name permissions", model: Role })
        .populate("projectIds", "name")
        .populate({
        path: "metadata.projects",
        model: UserProject,
        /*
          EL TIPO DE CONTRATO TIENE QUE VIAJAR, aunque cueste.
  
          Al recortar los contratos quedaron afuera `nombre_contrato` y `tipo_contrato_id`, y con
          ellos el filtro "Tipo de contrato" del modal de Reportes: la lista de tipos se arma
          leyendo esos dos campos de cada contrato, así que quedaba SIEMPRE vacía y la pantalla
          decía "Ningún contrato del período tiene tipo cargado" con 7.462 contratos que sí lo
          tienen. No fallaba nada: simplemente el filtro no existía.
  
          Medido contra la base: los dos campos suman 454 KB y 4,4 s sobre los 2,2 MB y 22,7 s que
          este endpoint ya costaba. Es caro y se paga igual, porque un filtro que miente es peor que
          uno lento. Lo que hay que atacar es el tamaño del directorio entero, no seguir sacándole
          campos que la pantalla necesita.
        */
        select: "projectId areaId nombre_proyecto nombre_rol_frame " +
            "contracts.fecha_alta_contrato contracts.fecha_baja_contrato contracts.fecha_carga " +
            "contracts.hora_inicio contracts.hora_fin contracts.areaId contracts.shiftId contracts.areaShiftAssignments " +
            "contracts.nombre_contrato contracts.tipo_contrato_id contracts.estadoContrato " +
            // La modalidad (Presencial/Remoto/Híbrido) para el filtro «Modalidad» de Reportes (25/11/2026); vacía = la por defecto.
            "contracts.nombre_modalidad " +
            /*
              LO QUE USA EL EXCEL «REPORTE NOVEDADES» (17/12/2026): el rol empresa del contrato de cada día, y para
              reconocer el franco trabajado (anexo del contrato vigente o tipo «Es franco trabajado») el tipo por id, el
              contrato padre y los días sueltos. Sin estos campos el Rol empresa salía «-» para todos.
            */
            "contracts.nombre_rol_frame contracts.rol_frame_id contracts.contrato_id contracts.contratoPadreKey contracts.fechas_trabajadas",
    })
        .sort({ firstName: 1, lastName: 1 })
        .lean();
    return users;
};
/**
 * Una sola consulta en vuelo por clave.
 *
 * Sin esto, cinco personas abriendo Novedades a la vez con la caché fría disparaban cinco veces la
 * misma consulta de 30 s contra Mongo: se estorban entre ellas y tardan todas más. Acá la primera la
 * dispara y las otras cuatro esperan el mismo resultado.
 */
const directorioEnVuelo = new Map();
const traerDirectorio = (cacheKey, tenantObjectId, status) => {
    const enVuelo = directorioEnVuelo.get(cacheKey);
    if (enVuelo)
        return enVuelo;
    const pedido = consultarDirectorio(tenantObjectId, status)
        .then((users) => {
        directoryCache.set(cacheKey, { at: Date.now(), data: users });
        return users;
    })
        .finally(() => directorioEnVuelo.delete(cacheKey));
    directorioEnVuelo.set(cacheKey, pedido);
    return pedido;
};
/**
 * GET /users/solicitudes-pendientes/conteo?projectId= — cuántas solicitudes de alta pendientes tiene
 * un proyecto. Es el badge de Gestionar Equipo: antes bajaba las 500 solicitudes del tenant con sus
 * contratos para contar las de un proyecto. Va antes de `/:id` para que no lo capture esa ruta.
 */
router.get("/solicitudes-pendientes/conteo", requireTenant, authenticateToken, requireAnyPermission("admin_users:view", MOBILE_USERS), async (req, res) => {
    try {
        const projectId = String(req.query.projectId || "");
        if (!Types.ObjectId.isValid(projectId)) {
            res.status(400).json({ error: "projectId inválido" });
            return;
        }
        const pendientes = await User.countDocuments({ tenantId: req.tenantObjectId, "metadata.isSolicitud": true, "metadata.solicitudStatus": "pendiente", "metadata.projectIds": new Types.ObjectId(projectId) });
        res.json({ pendientes });
    }
    catch (error) {
        console.error("Conteo de solicitudes pendientes error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
router.get("/directory", requireTenant, authenticateToken, async (req, res) => {
    try {
        const status = req.query.status;
        const cacheKey = `${req.tenantObjectId}:${status || "active"}`;
        const cached = directoryCache.get(cacheKey);
        const edad = cached ? Date.now() - cached.at : Infinity;
        // Fresca: se contesta y listo.
        if (cached && edad < DIRECTORY_CACHE_TTL_MS) {
            res.json(cached.data);
            return;
        }
        /*
          VENCIDA PERO NO VIEJA: se contesta con la que hay y se refresca por detrás.
    
          Es el caso que hacía esperar 30 segundos a quien abría el modal de un reporte. Un roster de
          hace unos minutos es una respuesta correcta —las personas de un proyecto no cambian mientras
          alguien carga un parte— y esperar por una versión más fresca que nadie pidió es el peor
          intercambio posible. Si la que hay ya es demasiado vieja, se espera: contestar con datos de
          hace media hora sí puede significar que falte gente que se acaba de dar de alta.
        */
        if (cached && edad < DIRECTORY_STALE_MS) {
            void traerDirectorio(cacheKey, req.tenantObjectId, status).catch((e) => console.error("Refresco en segundo plano del directorio falló:", e));
            res.json(cached.data);
            return;
        }
        res.json(await traerDirectorio(cacheKey, req.tenantObjectId, status));
    }
    catch (error) {
        console.error("Get user directory error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/**
 * GET /users/eligible-responsables — quiénes pueden ser «Coordinador del Proyecto» en el formulario de
 * proyectos: todas las personas activas con un rol que tenga ESA capacidad (Usuarios → Roles, sección
 * Proyectos → «Coordinador del Proyecto»).
 *
 * OJO CON LOS NOMBRES: esa capacidad es la constante `PROJECT_SUPERVISOR` (el que responde por el
 * proyecto y aprueba lo de los supervisores de área); `PROJECT_COORDINATOR` es «Supervisa áreas y
 * turnos», la del rol Supervisor. Las constantes quedaron al revés de los nombres de los roles; las
 * etiquetas de `CAPACIDAD_ITEMS` (frontend) son las que mandan.
 */
router.get("/eligible-responsables", requireTenant, authenticateToken, async (req, res) => {
    try {
        const rolesCoordinadores = await Role.find({ tenantId: req.tenantObjectId, permissions: PROJECT_SUPERVISOR }).distinct("_id");
        const users = await User.find({
            tenantId: req.tenantObjectId,
            "metadata.activo": true,
            roles: { $in: rolesCoordinadores },
            // Sin id de FRAME no hay forma de guardarlo como responsable (`metadata.responsableId`): no se ofrece.
            "metadata.id": { $exists: true, $ne: null },
        })
            .select("firstName lastName email metadata isProjectResponsible")
            .populate("roles", "name")
            .sort({ firstName: 1, lastName: 1 });
        res.json(users);
    }
    catch (error) {
        console.error("Get eligible responsables error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// GET /users/:id - Obtener usuario específico
/*
  GET /users/:id/contracts?projectId= — el historial de contratos de una persona en un proyecto.

  Existe porque el listado dejó de mandarlo: antes el modal de contratos leía el array que venía
  embebido en cada fila de la tabla, y por eso 25 filas arrastraban 354 contratos completos. Ahora la
  tabla muestra el que rige y este endpoint se pide al ABRIR el modal, para una sola persona.

  El array viaja COMPLETO y EN EL ORDEN DE LA BASE, sin filtrar ni reordenar: el modal usa la posición
  dentro del array para editar, descargar y subir la documentación de cada contrato.

  Lleva sueldos, así que pide el mismo permiso que la ficha de un usuario y comprueba que el proyecto
  sea del tenant de quien pregunta; `users_&_projects` no guarda tenant propio.
*/
router.get("/:id/contracts", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const { id } = req.params;
        const projectId = String(req.query.projectId || "");
        if (!Types.ObjectId.isValid(id) || !Types.ObjectId.isValid(projectId)) {
            res.status(400).json({ error: "Falta indicar la persona y el proyecto." });
            return;
        }
        const proyecto = await Project.findOne({ _id: projectId, tenantId: req.tenantObjectId }).select("_id").lean();
        if (!proyecto) {
            res.status(404).json({ error: "Proyecto no encontrado" });
            return;
        }
        const vinculo = await UserProject.findOne({ userId: id, projectId }).select("contracts nombre_rol_frame").lean();
        /*
          EL ALTA TEMPRANA DE ARCA DE CADA CONTRATO (03/12/2026, pedido del usuario: descargarla desde la tarjeta del
          contrato). Sale del ciclo de constancias (`constancias_arca`, una fila por alta presentada): dónde está hoy el
          PDF y en qué estado. Un contrato sin fila es un alta que el sistema no presentó ni adoptó.
        */
        const constancias = vinculo ? await constanciasPorContrato(req.tenantObjectId, [String(vinculo._id)]) : new Map();
        const altasArca = {};
        for (const k of constancias.values())
            altasArca[k.contractIndex] = { estado: k.estado, documento: k.documento, presentadaEl: k.presentadaEl };
        res.json({ contracts: vinculo?.contracts || [], nombre_rol_frame: vinculo?.nombre_rol_frame || "", altasArca });
    }
    catch (error) {
        console.error("Get user contracts error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  GET /users/:id/contrato-que-rige - El contrato de la persona en cualquier proyecto, para verlo al
  contratarla: entre los vigentes manda el de tiempo indeterminado; sin vigentes, el más reciente
  (`getContratoActivo`). `contrato: null` = nunca tuvo uno.
*/
router.get("/:id/contrato-que-rige", requireTenant, authenticateToken, requireAnyPermission("admin_users:view", MOBILE_USERS), async (req, res) => {
    try {
        const { id } = req.params;
        if (!Types.ObjectId.isValid(id) || !(await User.exists({ _id: id, tenantId: req.tenantObjectId }))) {
            res.status(404).json({ error: "Persona no encontrada." });
            return;
        }
        const vinculos = await UserProject.find({ userId: id }).select("projectId nombre_proyecto contracts.fecha_alta_contrato contracts.fecha_baja_contrato contracts.fecha_carga contracts.nombre_contrato contracts.tipo_contrato_id contracts.estadoContrato").lean();
        const contratos = vinculos.flatMap((v) => (v.contracts || []).map((c) => ({ ...c, proyecto: String(v.nombre_proyecto || ""), proyectoId: v.projectId })));
        const c = getContratoActivo(contratos);
        const proyecto = c?.proyectoId ? await Project.findById(c.proyectoId).select("metadata.centroCostoId metadata.centroCostoEmpresaTangoId").lean() : null;
        if (proyecto)
            await resolverCentroCostoDeProyectos([proyecto]);
        res.json({ contrato: c ? { alta: fechaISO(c.fecha_alta_contrato), baja: fechaISO(c.fecha_baja_contrato) || null, nombre: String(c.nombre_contrato || ""), tipoContratoId: c.tipo_contrato_id ?? null, centroCosto: proyecto ? etiquetaCentroCostoDe(proyecto) : "", proyecto: c.proyecto, vigente: esContratoVigente(c) } : null });
    }
    catch (error) {
        console.error("Contrato que rige error:", error);
        res.status(500).json({ error: "No se pudo leer el contrato de la persona." });
    }
});
router.get("/:id", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const user = await User.findOne({
            _id: req.params.id,
            tenantId: req.tenantObjectId,
        })
            .select("-password")
            .populate("roles", "name description permissions")
            .populate("clientIds", "name")
            .populate("projectIds", "name")
            .populate({
            path: "metadata.projects",
            model: UserProject,
            populate: [
                { path: "areaId", select: "name description", model: Area },
                { path: "projectId", select: "name status teamConfig coordinatorAssignments clientId", model: "Project" },
            ],
        })
            .populate({ path: "metadata.roles_frame", select: "name", model: RoleFrame })
            .lean();
        if (!user) {
            res.status(404).json({ error: "User not found" });
            return;
        }
        const userObj = user;
        if (userObj.metadata && Array.isArray(userObj.metadata.projects)) {
            userObj.metadata.projects = userObj.metadata.projects.filter((up) => up && up.projectId);
            // En cada proyecto, el área de esta persona es la de su contrato que rige ahí (12/11/2026).
            for (const up of userObj.metadata.projects) {
                const equipo = up.projectId?.teamConfig;
                if (Array.isArray(equipo))
                    up.projectId.teamConfig = equipo.map((f) => (String(f?.userId) === String(userObj._id) ? filaSegunContratos(f, up.contracts) : f));
            }
        }
        res.json(userObj);
    }
    catch (error) {
        console.error("Get user error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  GET /users/:id/contratos/:contratoKey/auditoria — EL HISTORIAL DE UN CONTRATO (etapa 3, 19/11/2026).

  Lo que registró la auditoría (`services/auditoriaContratos.ts`): cuándo se creó, cada cambio campo por
  campo, la anulación; quién (persona, script o sistema) y desde dónde. Por `contratoKey`, nunca por
  posición. Mismo permiso y mismo control de tenant que «Todos los contratos», que es donde se muestra.
*/
router.get("/:id/contratos/:contratoKey/auditoria", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const { id, contratoKey } = req.params;
        if (!Types.ObjectId.isValid(id) || !Types.ObjectId.isValid(contratoKey)) {
            res.status(400).json({ error: "Id inválido" });
            return;
        }
        const user = await User.findOne({ _id: id, tenantId: req.tenantObjectId }).select("_id").lean();
        if (!user) {
            res.status(404).json({ error: "User not found" });
            return;
        }
        const eventos = await AuditoriaContrato.find({ contratoKey: new Types.ObjectId(contratoKey), userId: new Types.ObjectId(id) }).sort({ el: -1, _id: -1 }).limit(500).lean();
        // Quién, con nombre: el evento guarda el id (y el mail); el nombre se busca al leer.
        const ids = [...new Set(eventos.map((e) => e.por?.userId).filter((x) => x && Types.ObjectId.isValid(x)))];
        const personas = ids.length ? await User.find({ _id: { $in: ids } }).select("firstName lastName email metadata.fullName").lean() : [];
        const nombre = new Map(personas.map((u) => [String(u._id), u.metadata?.fullName || `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email || ""]));
        res.json(eventos.map((e) => ({
            _id: String(e._id),
            el: e.el,
            tipo: e.tipo,
            cambios: e.cambios || [],
            resumen: e.resumen || {},
            motivo: e.motivo || "",
            nota: e.nota || "",
            origen: e.origen,
            porNombre: (e.por?.userId && nombre.get(String(e.por.userId))) || e.por?.email || "",
            detalle: e.detalle || "",
            operacion: e.operacion,
            posicion: e.posicion,
        })));
    }
    catch (error) {
        console.error("Get auditoria contrato error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// GET /users/:id/all-contracts - Todos los contratos de la persona (cross-proyecto/cliente), enriquecidos
// con proyecto, cliente y empresas de cada proyecto para poder listarlos, filtrarlos y descargarlos.
/*
  GET /users/:id/contratos-anulados — LOS CONTRATOS ANULADOS DE LA PERSONA (etapa 2b): qué era cada uno,
  quién lo anuló, cuándo y por qué. Sólo los proyectos de este tenant.
*/
router.get("/:id/contratos-anulados", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        if (!Types.ObjectId.isValid(req.params.id))
            return res.status(400).json({ error: "Id inválido" });
        const proyectos = await Project.find({ tenantId: req.tenantObjectId }).select("_id name").lean();
        const nombreProyecto = new Map(proyectos.map((p) => [String(p._id), p.name]));
        const filas = await ContratoAnulado.find({ userId: new Types.ObjectId(req.params.id), projectId: { $in: proyectos.map((p) => p._id) } }).sort({ anuladoEl: -1 }).lean();
        res.json(filas.map((f) => ({
            contratoKey: String(f.contratoKey),
            projectId: String(f.projectId),
            projectName: nombreProyecto.get(String(f.projectId)) || "",
            posicion: f.posicion,
            anuladoEl: f.anuladoEl,
            anuladoPorNombre: f.anuladoPorNombre || "",
            motivo: f.motivo || "",
            origen: f.origen,
            vinculoEliminado: !!f.vinculoEliminado,
            contrato: {
                nombre_contrato: f.contrato?.nombre_contrato || "",
                fecha_alta_contrato: f.contrato?.fecha_alta_contrato || "",
                fecha_baja_contrato: f.contrato?.fecha_baja_contrato || "",
                nombre_empresa_contrato: f.contrato?.nombre_empresa_contrato || "",
                nombre_estado_empleado: f.contrato?.nombre_estado_empleado || "",
            },
        })));
    }
    catch (error) {
        console.error("Contratos anulados error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
router.get("/:id/all-contracts", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const userId = req.params.id;
        // Validar que el usuario pertenece al tenant (UserProject no guarda tenantId; el scope viene por el usuario).
        const user = await User.findOne({ _id: userId, tenantId: req.tenantObjectId }).select("_id").lean();
        if (!user) {
            res.status(404).json({ error: "User not found" });
            return;
        }
        const ups = await UserProject.find({ userId }).lean();
        // Los anulados que se llevaron el vínculo (etapa 2b) ya no tienen UserProject: su proyecto entra por acá,
        // si no, no salen en ninguna lista (20/11/2026: «Esta persona no tiene contratos» después de anular el último).
        const todasLasAnuladas = await ContratoAnulado.find({ userId: new Types.ObjectId(String(userId)) }).lean();
        const projIds = [...new Set([...ups.map((up) => String(up.projectId)), ...todasLasAnuladas.map((a) => String(a.projectId))].filter(Boolean))];
        const projects = await Project.find({ _id: { $in: projIds }, tenantId: req.tenantObjectId })
            .select("name clientId contratoEmpresas releaseEmpresas")
            .lean();
        const projMap = new Map(projects.map((p) => [String(p._id), p]));
        const clientIds = [...new Set(projects.map((p) => p.clientId).filter(Boolean).map(String))];
        const clients = await Client.find({ _id: { $in: clientIds }, tenantId: req.tenantObjectId }).select("name").lean();
        const clientMap = new Map(clients.map((c) => [String(c._id), c.name]));
        // Todas las empresas del ABM: sirven para resolver la razón social y, además, como fallback para los
        // proyectos que no tienen empresas configuradas (si no, no habría con qué generar el documento).
        const companies = await Company.find({}).select("razonSocial").lean();
        const companyMap = new Map(companies.map((c) => [String(c._id), c.razonSocial]));
        const allEmpresas = companies.map((c) => ({ id: String(c._id), label: c.razonSocial || "" })).filter((e) => e.label);
        const toEmpresas = (ids = []) => {
            const fromProject = ids.map((id) => ({ id: String(id), label: companyMap.get(String(id)) || "" })).filter((e) => e.label);
            return fromProject.length > 0 ? fromProject : allEmpresas;
        };
        const rows = [];
        for (const up of ups) {
            const proj = projMap.get(String(up.projectId));
            const projectName = proj?.name || up.nombre_proyecto || "";
            const clientId = proj?.clientId ? String(proj.clientId) : "";
            const clientName = clientId ? clientMap.get(clientId) || "" : "";
            const contratoEmpresas = toEmpresas(proj?.contratoEmpresas);
            const releaseEmpresas = toEmpresas(proj?.releaseEmpresas);
            (up.contracts || []).forEach((c, idx) => {
                // Lápida (etapa 2b): va en su posición, como ANULADO, con lo que era (más abajo). No es un contrato operable.
                if (c?.estadoContrato === "ANULADO") {
                    rows.push({ userProjectId: String(up._id), projectId: String(up.projectId), projectName, clientId, clientName, contratoEmpresas: [], releaseEmpresas: [], contractIndex: idx, contract: c, _clave: String(c.contratoKey || "") });
                    return;
                }
                rows.push({
                    // El vínculo: lo necesita la operación en ARCA (baja, modificación, anulación) para nombrar el contrato.
                    userProjectId: String(up._id),
                    projectId: String(up.projectId),
                    projectName,
                    clientId,
                    clientName,
                    contratoEmpresas,
                    releaseEmpresas,
                    contractIndex: idx,
                    contract: c,
                });
            });
        }
        /*
          ANULADOS A LA VISTA (18/11/2026). Una anulación invisible se ve igual que el borrado que reemplazó:
          cada lápida sale con lo que era el contrato, quién lo anuló, cuándo y por qué. También los anulados
          que se llevaron el vínculo (eran el último contrato): no tienen lápida, sólo su registro, y su proyecto
          ya no está entre los vínculos (por eso entra al armar `projects`, arriba).
          Va en este endpoint —y no en uno aparte con otro permiso— para que quien ve los contratos vea también
          los anulados.
        */
        const anuladas = todasLasAnuladas.filter((a) => projMap.has(String(a.projectId)));
        const porClave = new Map(anuladas.map((a) => [String(a.contratoKey), a]));
        const resumenAnulacion = (a) => ({
            el: a.anuladoEl,
            porNombre: a.anuladoPorNombre || "",
            motivo: a.motivo || "",
            origen: a.origen,
            vinculoEliminado: !!a.vinculoEliminado,
            contrato: {
                nombre_contrato: a.contrato?.nombre_contrato || "",
                fecha_alta_contrato: a.contrato?.fecha_alta_contrato || "",
                fecha_baja_contrato: a.contrato?.fecha_baja_contrato || "",
                nombre_empresa_contrato: a.contrato?.nombre_empresa_contrato || "",
                nombre_estado_empleado: a.contrato?.nombre_estado_empleado || "",
            },
        });
        for (const r of rows) {
            if (!r._clave)
                continue;
            const a = porClave.get(r._clave);
            r.anulado = a ? resumenAnulacion(a) : { el: null, porNombre: "", motivo: "", origen: "", vinculoEliminado: false, contrato: {} };
            delete r._clave;
        }
        for (const a of anuladas.filter((x) => x.vinculoEliminado)) {
            const proj = projMap.get(String(a.projectId));
            const clientId = proj?.clientId ? String(proj.clientId) : "";
            rows.push({ projectId: String(a.projectId), projectName: proj?.name || "", clientId, clientName: clientId ? clientMap.get(clientId) || "" : "", contratoEmpresas: [], releaseEmpresas: [], contractIndex: a.posicion, contract: { contratoKey: a.contratoKey, estadoContrato: "ANULADO" }, anulado: resumenAnulacion(a) });
        }
        // Más reciente primero (por fecha de alta; la de un anulado, la del contrato que era).
        const altaDe = (r) => new Date((r.anulado ? r.anulado.contrato?.fecha_alta_contrato : r.contract?.fecha_alta_contrato) || 0).getTime();
        rows.sort((a, b) => altaDe(b) - altaDe(a));
        res.json(rows);
    }
    catch (error) {
        console.error("Get all contracts error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// PATCH /users/:id - Actualizar usuario
router.patch("/:id", requireTenant, authenticateToken, permisoSobreSolicitudPropia({ incluirRechazadas: true }), async (req, res) => {
    try {
        const data = updateUserSchema.parse(req.body);
        normalizarRolesFrame(data.metadata);
        const userId = req.params.id;
        const isSuperAdmin = req.user?.roles.some((r) => r.toLowerCase() === "superadmin");
        // 1. Fetch Target User to identify tenant
        const query = { _id: userId };
        if (!isSuperAdmin) {
            if (!req.tenantObjectId) {
                res.status(400).json({ error: "Invalid tenant ID" });
                return;
            }
            query.tenantId = req.tenantObjectId;
        }
        const currentUser = await User.findOne(query); // No "select -password" yet, we need full doc for arrays
        if (!currentUser) {
            res.status(404).json({ error: "User not found" });
            return;
        }
        // Use the user's tenant for all subsequent checks
        const targetTenantId = currentUser.tenantId;
        // Si se está cambiando el email, verificar unicidad
        if (data.email) {
            const existingUser = await User.findOne({
                email: data.email,
                tenantId: targetTenantId,
                _id: { $ne: userId },
            });
            if (existingUser) {
                res.status(409).json({ error: "Email already exists in this tenant" });
                return;
            }
        }
        // Si se están actualizando roles, verificar que existen
        if (data.roles) {
            const roleObjectIds = toObjectIdArray(data.roles);
            if (roleObjectIds.length !== data.roles.length) {
                res.status(400).json({ error: "Some role IDs are invalid" });
                return;
            }
            const existingRoles = await Role.find({
                _id: { $in: roleObjectIds },
                tenantId: targetTenantId,
            });
            if (existingRoles.length !== data.roles.length) {
                res.status(400).json({ error: "Some roles do not exist in this tenant" });
                return;
            }
            data.roles = roleObjectIds.map((id) => id.toString());
            /*
              No se puede dejar sin el permiso de Novedades a alguien que tiene turnos a cargo.
      
              La asignación vive en `Project.coordinatorAssignments`. Sin ese permiso, esa persona abre la
              app y no tiene dónde cargar las novedades de sus áreas/turnos: no las carga nadie y aparecen
              vencidas en Cumplimiento, sin nada que explique por qué. Primero se la libera desde el equipo
              del proyecto, después se le cambian los roles.
      
              Antes la pregunta era "¿le queda el rol Mobile-Coordinador?" y dependía de cómo se llamara ese
              rol. Ahora se comparan los permisos EFECTIVOS —la unión de los de sus roles— antes y después,
              que es lo que la persona realmente pierde o conserva.
      
              Va acá y no solo en el modal porque el front se puede saltear: esto es un PATCH del API.
            */
            const permisosAntes = await permisosDeRolesIds(targetTenantId, currentUser.roles);
            const permisosDespues = permisosDeRoles(existingRoles);
            if (permisosAntes.has(MOBILE_ACTIVITY_LOGS) && !permisosDespues.has(MOBILE_ACTIVITY_LOGS)) {
                const proyectos = await Project.find({ tenantId: targetTenantId, "coordinatorAssignments.userId": currentUser._id })
                    .select("name")
                    .lean();
                if (proyectos.length > 0) {
                    res.status(409).json({
                        error: `Se quedaría sin el permiso "APP MOBILE | Cargar novedades" y supervisa turnos en ${proyectos.map((p) => p.name).join(", ")}. Liberá esas supervisiones desde el equipo del proyecto y volvé a intentar.`,
                    });
                    return;
                }
            }
        }
        /*
          EL SELLO, TAMBIÉN AL EDITAR — y con la misma regla que en el alta: lo escribe el servidor.
    
          Se borra cualquier `nombreValidadoArcaAt` que venga en el body y, si el cliente pidió
          `validarConArca`, este proceso consulta el Padrón y recién entonces sella y normaliza el nombre.
          Un sello puesto desde afuera diría "confirmado contra ARCA" sobre algo que el organismo no vio.
        */
        delete data.metadata?.nombreValidadoArcaAt;
        if (req.body?.validarConArca === true) {
            const cuitEditado = normalizarCuit(String(data.metadata?.cuit ?? currentUser.metadata?.cuit ?? ""));
            const tenantDoc = await Tenant.findById(targetTenantId).lean();
            const cfgArca = getTenantAfipConfig(tenantDoc);
            if (cuitEsValido(cuitEditado) && cfgArca) {
                try {
                    const r = await consultarPadron(String(targetTenantId), cfgArca, cuitEditado);
                    const sellado = r.encontrado ? nombreParaSellar(r, { firstName: data.firstName ?? currentUser.firstName, lastName: data.lastName ?? currentUser.lastName }) : null;
                    if (sellado) {
                        data.firstName = sellado.firstName;
                        data.lastName = sellado.lastName;
                        data.metadata = { ...(data.metadata || {}), nombreValidadoArcaAt: new Date() };
                    }
                }
                catch {
                    // Sin sello: la edición sigue igual y la persona queda como estaba.
                }
            }
        }
        /*
          EDITADA DESDE LA APP: SIGUE SIENDO UNA SOLICITUD.
    
          Cuando lo que habilitó esta edición fue el permiso del móvil (ver `permisoSobreSolicitudPropia`),
          lo único que se puede tocar son los datos del pedido. Sin esto, quien puede pedir un alta podría
          editarla para dejarla con `isSolicitud: false`, su propia contraseña y el rol que quisiera: se
          habría dado de alta un usuario activo sin que nadie lo apruebe.
        */
        if (req.solicitudPropiaDelMovil) {
            delete data.roles;
            delete data.password;
            delete data.isActive;
            const meta = (data.metadata || {});
            delete meta.activo;
            // El estado, quién la pidió y el motivo de un rechazo los conserva el bloque de abajo.
            delete meta.solicitudStatus;
            delete meta.solicitudCreadaPor;
            meta.isSolicitud = true;
            data.metadata = meta;
        }
        /*
          LO QUE NO SE EDITA EN NINGÚN FORMULARIO, SE CONSERVA.
    
          Este PATCH reemplaza `metadata` ENTERO por el que manda el cliente, así que todo lo que el
          formulario no conoce se borra al guardar. Editar una solicitud desde la app le borraba el estado
          —quedaba leyéndose como pendiente—, quién la pidió y el motivo de un rechazo; editar la ficha de
          alguien desde el panel le borraba con qué link se había registrado.
    
          Son datos de gestión, los pone el servidor y sólo él los cambia (`/solicitud-status`, la
          aprobación, el registro público): se arrastran del documento actual cuando no vienen en el body.
        */
        if (data.metadata && currentUser.metadata) {
            /*
              Los roles de la ficha y los vínculos con proyectos tampoco se pierden por no venir (30/10/2026):
              un formulario que no los manda los borraba. `projects` además es del servidor (lo escriben el alta en
              el equipo y quitar del equipo): se conserva SIEMPRE el de la base, aunque el cliente mande otro.
            */
            // Las cuentas de terceros y a nombre de quién se cobra (13/12/2026): sólo las manda la ficha del panel.
            for (const campo of ["roles_frame", "rolesFrameIds", "cuentasDeTerceros", "cobraEn"]) {
                const actual = currentUser.metadata[campo];
                if (data.metadata[campo] === undefined && actual !== undefined)
                    data.metadata[campo] = actual;
            }
            if (currentUser.metadata.projects !== undefined)
                data.metadata.projects = currentUser.metadata.projects;
            const deGestion = ["isSolicitud", "solicitudStatus", "solicitudCreadaPor", "solicitudUserId", "solicitudMotivoRechazo", "solicitudRechazadaPor", "solicitudRechazadaEl", "solicitudReenviada", "solicitudRevision", "registro", "loteId", "plantillaEquipoId", "loteNombre"];
            deGestion.forEach((campo) => {
                const actual = currentUser.metadata[campo];
                if (data.metadata[campo] === undefined && actual !== undefined)
                    data.metadata[campo] = actual;
            });
            // Mientras siga siendo una solicitud, inactiva: como `metadata` se reemplaza entero, sin esto el
            // `activo: true` por defecto del modelo la volvería a activar al editarla.
            if (data.metadata.isSolicitud === true) {
                // Que no se guarde con la persona de otra solicitud (bug de Enviados en la app, 15/12/2026).
                const otraPersona = await personaDeLaSolicitudNoCoincide(req.tenantObjectId, data.metadata);
                if (otraPersona)
                    return res.status(400).json({ error: otraPersona });
                data.metadata.activo = false;
                // Editada, la foto de superposiciones se vuelve a sacar (sin contarse a sí misma).
                data.metadata.avisosSuperposicion = (await esTipoAgregado(data.metadata.contratoId)) ? [] : await superposicionesDeAlta(req.tenantObjectId, data.metadata.solicitudUserId, pedidoDesdeSolicitud(data.metadata), String(req.params.id));
            }
        }
        /*
          CORREGIR UNA RECHAZADA ES VOLVER A MANDARLA.
    
          No hay un botón aparte de «reenviar»: guardar YA ES el reenvío. Un paso más sólo serviría para
          que alguien corrija la solicitud, cierre, y la deje corregida pero rechazada sin que nadie la
          vuelva a mirar.
    
          El motivo del rechazo se borra —queda de una decisión que ya no está vigente— pero se guarda
          en `solicitudReenviada.motivoAnterior`: quien la reciba tiene que poder ver qué había objetado
          y si eso es lo que se corrigió.
        */
        const errorTerceros = prepararCuentasDeTerceros(data.metadata, (currentUser.metadata?.cuentasDeTerceros || []), data.metadata?.cuit ?? currentUser.metadata?.cuit);
        if (errorTerceros)
            return res.status(400).json({ success: false, message: errorTerceros });
        // El CBU se valida sólo si cambió: uno viejo mal cargado no frena que se edite otra cosa de la ficha.
        const cbuNuevo = data.metadata?.cbu;
        const cbuDigitos = (v) => String(v ?? "").replace(/\D/g, "");
        if (cbuNuevo !== undefined && cbuDigitos(cbuNuevo) !== cbuDigitos(currentUser.metadata?.cbu)) {
            const errorCbu = errorDeCbu(cbuNuevo);
            if (errorCbu)
                return res.status(400).json({ success: false, message: errorCbu });
        }
        const eraRechazada = String(currentUser.metadata?.solicitudStatus || "") === "rechazada";
        const seReenvia = eraRechazada && data.metadata;
        if (seReenvia) {
            const meta = data.metadata;
            const anterior = currentUser.metadata?.solicitudReenviada || {};
            meta.solicitudStatus = "pendiente";
            meta.isSolicitud = true;
            meta.solicitudMotivoRechazo = "";
            meta.solicitudRechazadaPor = null;
            meta.solicitudRechazadaEl = null;
            meta.solicitudReenviada = {
                veces: Number(anterior.veces || 0) + 1,
                el: new Date(),
                motivoAnterior: String(currentUser.metadata?.solicitudMotivoRechazo || "").slice(0, 1000),
            };
        }
        // Preparar updateData
        const updateData = { $set: {} };
        const fieldsToUnset = [];
        // Si hay password, hashear antes de update
        if (data.password) {
            const salt = await bcrypt.genSalt(12);
            data.password = await bcrypt.hash(data.password, salt);
        }
        Object.keys(data).forEach((key) => {
            const value = data[key];
            if (value === null) {
                fieldsToUnset.push(key);
            }
            else if (value !== undefined) {
                updateData.$set[key] = value;
            }
        });
        if (fieldsToUnset.length > 0) {
            updateData.$unset = {};
            fieldsToUnset.forEach((field) => {
                updateData.$unset[field] = "";
            });
        }
        if (Object.keys(updateData.$set).length === 0) {
            delete updateData.$set;
        }
        // Actualizar usuario
        const user = await User.findOneAndUpdate({ _id: userId, tenantId: targetTenantId }, updateData, { new: true, runValidators: true })
            .select("-password")
            .populate("roles", "name description permissions")
            .populate("clientIds", "name")
            .populate("projectIds", "name")
            .populate({ path: "metadata.roles_frame", select: "name", model: RoleFrame });
        // Sincronizar proyectos si hubo cambio
        if (data.projectIds) {
            const oldProjectIds = currentUser.projectIds.map((id) => id.toString());
            const newProjectIds = data.projectIds;
            const added = newProjectIds.filter((id) => !oldProjectIds.includes(id));
            const removed = oldProjectIds.filter((id) => !newProjectIds.includes(id));
            if (added.length > 0) {
                await Project.updateMany({ _id: { $in: added }, tenantId: targetTenantId }, { $addToSet: { assignedUsers: userId } });
            }
            if (removed.length > 0) {
                await Project.updateMany({ _id: { $in: removed }, tenantId: targetTenantId }, { $pull: { assignedUsers: userId } });
            }
        }
        if (!user) {
            res.status(404).json({ error: "User not found" });
            return;
        }
        if (data.metadata?.isSolicitud === true)
            efectosDeSolicitudEditada(req.tenantObjectId, user, currentUser.metadata?.fullName);
        /*
          UNA SOLICITUD CORREGIDA VUELVE A ESPERAR RESOLUCIÓN, así que hay que avisar.
    
          Va a quien tiene que aprobarla —volvió a la bandeja— y también a quien la pidió, que puede no
          ser quien la corrigió. Sin el aviso, una rechazada que se arregla se queda esperando a que
          alguien pase de casualidad por la pantalla.
        */
        if (seReenvia) {
            const m = user.metadata || {};
            const aprobadores = await responsablesDeProyectos(req.tenantObjectId, [...(m.projectIds || []), ...(user.projectIds || [])]);
            await notificar({
                tenantId: req.tenantObjectId,
                destinatarios: [m.solicitudCreadaPor, ...aprobadores],
                type: NOVEDAD_SOLICITUD_REABIERTA,
                title: "Solicitud corregida",
                refId: user._id,
                message: `${nombreDePersona(user)}: se corrigió lo que se había rechazado y volvió a quedar pendiente.`,
                excepto: req.user.userId,
            });
        }
        res.json(user);
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            res.status(400).json({ error: "Invalid data", details: error.errors });
            return;
        }
        console.error("Update user error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// PATCH /users/:id/password - Cambiar contraseña
router.patch("/:id/password", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const { password } = updatePasswordSchema.parse(req.body);
        const userId = req.params.id;
        const isSuperAdmin = req.user?.roles.some((r) => r.toLowerCase() === "superadmin");
        const query = { _id: userId };
        if (!isSuperAdmin) {
            query.tenantId = req.tenantObjectId;
        }
        const user = await User.findOne(query);
        if (!user) {
            res.status(404).json({ error: "User not found" });
            return;
        }
        user.password = password;
        await user.save();
        res.json({ message: "Password updated successfully" });
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            res.status(400).json({ error: "Invalid data", details: error.errors });
            return;
        }
        console.error("Update password error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// PATCH /users/:id/confirmar-cuenta-bancaria - Confirmar que la cuenta fue creada y los datos cargados
router.patch("/:id/confirmar-cuenta-bancaria", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const userId = req.params.id;
        const isSuperAdmin = req.user?.roles.some((r) => r.toLowerCase() === "superadmin");
        const query = { _id: userId };
        if (!isSuperAdmin) {
            if (!req.tenantObjectId) {
                res.status(400).json({ error: "Invalid tenant ID" });
                return;
            }
            query.tenantId = req.tenantObjectId;
        }
        const currentUser = await User.findOne(query);
        if (!currentUser) {
            res.status(404).json({ error: "User not found" });
            return;
        }
        // Guard: no se puede confirmar si todavía no se cargaron los datos bancarios.
        const meta = currentUser.metadata || {};
        if (!meta.bancoId && !meta.cbu) {
            res.status(400).json({ error: "Cargá primero los datos bancarios antes de confirmar." });
            return;
        }
        const user = await User.findOneAndUpdate({ _id: userId, tenantId: currentUser.tenantId }, { $set: { "metadata.cuentaBancariaConfirmada": true, "metadata.cuentaBancariaConfirmadaAt": new Date() } }, { new: true })
            .select("-password")
            .populate("roles", "name description permissions")
            .populate("clientIds", "name")
            .populate("projectIds", "name")
            .populate({ path: "metadata.roles_frame", select: "name", model: RoleFrame });
        res.json(user);
    }
    catch (error) {
        console.error("Confirm bank account error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// PATCH /users/:id/confirmar-cambio-cuenta - Confirmar que el cambio de datos bancarios fue aplicado en el banco/FRAME
router.patch("/:id/confirmar-cambio-cuenta", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const userId = req.params.id;
        const isSuperAdmin = req.user?.roles.some((r) => r.toLowerCase() === "superadmin");
        const query = { _id: userId };
        if (!isSuperAdmin) {
            if (!req.tenantObjectId) {
                res.status(400).json({ error: "Invalid tenant ID" });
                return;
            }
            query.tenantId = req.tenantObjectId;
        }
        const currentUser = await User.findOne(query);
        if (!currentUser) {
            res.status(404).json({ error: "User not found" });
            return;
        }
        // Guard: sólo se confirma si hay un cambio de datos bancarios pendiente.
        const meta = currentUser.metadata || {};
        if (!meta.solicitaCambioCuenta) {
            res.status(400).json({ error: "No hay un cambio de datos bancarios pendiente para confirmar." });
            return;
        }
        const user = await User.findOneAndUpdate({ _id: userId, tenantId: currentUser.tenantId }, { $set: { "metadata.cambioCuentaConfirmada": true, "metadata.cambioCuentaConfirmadaAt": new Date() } }, { new: true })
            .select("-password")
            .populate("roles", "name description permissions")
            .populate("clientIds", "name")
            .populate("projectIds", "name")
            .populate({ path: "metadata.roles_frame", select: "name", model: RoleFrame });
        res.json(user);
    }
    catch (error) {
        console.error("Confirm bank change error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// PATCH /users/:id/solicitud-status - Cambiar el estado de una solicitud SIN borrarla. Se permite
// volver a "pendiente" para deshacer un rechazo/cancelación hecho por error.
router.patch("/:id/solicitud-status", requireTenant, authenticateToken, permisoSobreSolicitudPropia({ soloCancelar: true }), async (req, res) => {
    try {
        const { status, motivo } = req.body || {};
        if (!["rechazada", "cancelada", "pendiente"].includes(String(status))) {
            res.status(400).json({ error: "Estado inválido. Sólo se acepta 'rechazada', 'cancelada' o 'pendiente'." });
            return;
        }
        const user = await User.findOne({ _id: req.params.id, tenantId: req.tenantObjectId });
        if (!user) {
            res.status(404).json({ error: "Solicitud no encontrada" });
            return;
        }
        // Una vez aprobada ya es un usuario real: no se puede volver atrás desde acá.
        if (!user.metadata?.isSolicitud || user.metadata?.solicitudStatus === "aprobada") {
            res.status(400).json({ error: "Esta solicitud ya fue aprobada o no es una solicitud." });
            return;
        }
        /*
          EL MOTIVO DEL RECHAZO VIAJA CON LA DECISIÓN.
    
          Sin él, quien pidió el alta tiene que averiguar por afuera qué faltaba y volver a cargarla a
          ciegas. Se guarda con quién lo decidió y cuándo, y se BORRA al volver la solicitud a pendiente:
          si no, quedaría un motivo viejo colgado de una solicitud que ya nadie objetó.
    
          Es opcional del lado del server a propósito: la app cancela sus propias solicitudes sin motivo,
          y el panel se despliega aparte —exigirlo acá rompería los rechazos hasta que el front llegue.
        */
        const cambio = { "metadata.solicitudStatus": status };
        const texto = String(motivo || "").trim();
        if (status === "pendiente") {
            cambio["metadata.solicitudMotivoRechazo"] = "";
            cambio["metadata.solicitudRechazadaPor"] = null;
            cambio["metadata.solicitudRechazadaEl"] = null;
        }
        else if (texto) {
            cambio["metadata.solicitudMotivoRechazo"] = texto.slice(0, 1000);
            cambio["metadata.solicitudRechazadaPor"] = req.user.userId;
            cambio["metadata.solicitudRechazadaEl"] = new Date();
        }
        const updated = await User.findOneAndUpdate({ _id: req.params.id, tenantId: req.tenantObjectId }, { $set: cambio }, { new: true }).select("-password");
        /*
          AVISARLE A QUIEN LA PIDIÓ, PASE LO QUE PASE CON SU SOLICITUD.
    
          Es la única forma de que se entere sin entrar a mirar, y por eso avisa cualquier cambio de
          estado y no sólo el rechazo: quien la cargó desde la app la sigue por el número de la tarjeta
          Contratación, y una solicitud que se cancela o que vuelve a quedar pendiente sin avisar cambia
          de estado a sus espaldas. En el rechazo el motivo viaja en el aviso, para no tener que abrirla
          para saber qué corregir.
    
          REABIERTA VA TAMBIÉN A QUIEN TIENE QUE APROBARLA: volver a pendiente no es sólo deshacer una
          decisión, es una solicitud que otra vez espera resolución, igual que una nueva.
    
          `notificar` saca de la lista a quien hizo el cambio: el coordinador que cancela la suya no se
          avisa a sí mismo, y el responsable que reabre una tampoco.
        */
        const avisoPorEstado = {
            rechazada: { type: NOVEDAD_SOLICITUD_RECHAZADA, title: "Solicitud rechazada", message: `${nombreDePersona(user)}${texto ? `: ${texto}` : ""}` },
            cancelada: { type: NOVEDAD_SOLICITUD_CANCELADA, title: "Solicitud cancelada", message: `${nombreDePersona(user)}${texto ? `: ${texto}` : ""}` },
            pendiente: { type: NOVEDAD_SOLICITUD_REABIERTA, title: "Solicitud reabierta", message: `${nombreDePersona(user)} volvió a quedar pendiente de aprobación.` },
        };
        const aviso = avisoPorEstado[String(status)];
        if (aviso) {
            const m = user.metadata || {};
            const aprobadores = status === "pendiente" ? await responsablesDeProyectos(req.tenantObjectId, [...(m.projectIds || []), ...(user.projectIds || [])]) : [];
            await notificar({
                tenantId: req.tenantObjectId,
                destinatarios: [m.solicitudCreadaPor, ...aprobadores],
                type: aviso.type,
                title: aviso.title,
                refId: user._id,
                message: aviso.message,
                excepto: req.user.userId,
            });
        }
        res.json(updated);
    }
    catch (error) {
        console.error("Update solicitud status error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  BORRAR UNA SOLICITUD DE CONTRATACIÓN (no una persona).

  Cancelar la deja registrada como cancelada, que es lo correcto cuando hubo un pedido real y se dio de
  baja. Pero una prueba o una solicitud cargada dos veces no aporta historial: ensucia la lista de
  Contratación para siempre y no había forma de sacarla desde la app —`DELETE /users/:id` pide permiso
  de administración, porque borra personas—.

  UNA APROBADA SE BORRA DESDE EL PANEL O POR QUIEN LA PIDIÓ, Y DESHACE LA CONTRATACIÓN. Desde la app
  sólo la propia (`permisoSobreSolicitudPropia`); las de otro piden permiso de administración.
  Se borra también el contrato que creó al aprobarse (`borrarContratoDeSolicitud`: por `solicitudId`,
  o por las fechas pedidas en las aprobadas antes de ese campo); los demás contratos de la persona no
  se tocan. Si ese contrato no aparece, la solicitud se borra igual y la respuesta lo dice, para que se
  lo busque a mano. Después, dos casos, porque al aprobar la solicitud puede haberse convertido en la
  persona misma:
    · apunta a otra persona (`solicitudUserId`) y no tiene contratos propios → es sólo el pedido: se
      borra el documento, igual que una pendiente;
    · es la persona (no apunta a nadie, o tiene asignaciones propias): borrar el documento sería borrar
      al empleado con el resto de sus contratos. Se le quitan las marcas de solicitud y nada más: sale
      de las listas de Solicitudes y sigue siendo el usuario que es.
  Una renovación aprobada que se borra vuelve a dejar el contrato viejo en «Por vencer»: la renovación
  se deshizo, así que hay que volver a decidirla.

  Se deshace además lo que la solicitud había dejado alrededor:
    · la decisión de renovación, si era una: sin eso el contrato quedaba fuera de «Por vencer» para
      siempre, esperando una solicitud que ya no existe. Borrándola, vuelve a aparecer para decidir.
    · los avisos que hablaban de ella: contarían una novedad que no lleva a ninguna parte.
    · el lugar en el cliente, el proyecto y el conteo del tenant, que es lo que después se ve como una
      fila en blanco en cualquier listado.
*/
router.delete("/:id/solicitud", requireTenant, authenticateToken, permisoSobreSolicitudPropia({ incluirCerradas: true }), async (req, res) => {
    try {
        const id = req.params.id;
        const solicitud = await User.findOne({ _id: id, tenantId: req.tenantObjectId }).select("firstName lastName email metadata.fullName metadata.isSolicitud metadata.solicitudStatus metadata.solicitudUserId metadata.projectIds metadata.startDate metadata.dueDate").lean();
        if (!solicitud) {
            res.status(404).json({ error: "Solicitud no encontrada" });
            return;
        }
        const m = solicitud.metadata || {};
        if (m.isSolicitud !== true && !m.solicitudStatus) {
            res.status(400).json({ error: "Esto no es una solicitud de contratación." });
            return;
        }
        const nombre = m.fullName || `${solicitud.firstName || ""} ${solicitud.lastName || ""}`.trim() || solicitud.email;
        /** El contrato que se borró con la solicitud aprobada (o que no se encontró). Viaja en la respuesta. */
        let contrato;
        if (m.solicitudStatus === "aprobada") {
            const apuntaAOtraPersona = !!m.solicitudUserId && String(m.solicitudUserId) !== String(id);
            // El contrato primero: si falla, la solicitud sigue ahí y se puede reintentar.
            try {
                contrato = await borrarContratoDeSolicitud(datosDeSolicitud(solicitud), { tenantId: req.tenantObjectId, por: req.user?.userId });
            }
            catch (e) {
                // P. ej. el alta ya está presentada en ARCA (etapa 2b): no se anula, y la solicitud tampoco se borra.
                if (e instanceof AnulacionInvalida) {
                    res.status(409).json({ error: `No se puede borrar la solicitud aprobada: ${e.message}` });
                    return;
                }
                throw e;
            }
            const esLaPersona = !apuntaAOtraPersona || !!(await UserProject.exists({ userId: id }));
            if (esLaPersona) {
                await Promise.all([
                    User.updateOne({ _id: id, tenantId: req.tenantObjectId }, { $unset: { "metadata.solicitudStatus": "", "metadata.solicitudCreadaPor": "", "metadata.solicitudUserId": "", "metadata.solicitudMotivoRechazo": "", "metadata.solicitudRechazadaPor": "", "metadata.solicitudRechazadaEl": "" } }),
                    RenovacionContrato.deleteMany({ tenantId: req.tenantObjectId, solicitudId: id }),
                    // Sólo los avisos de la solicitud: el resto de los que apuntan a esta persona siguen valiendo.
                    Notification.deleteMany({ tenantId: req.tenantObjectId, refId: id, type: { $in: [NOVEDAD_SOLICITUD, NOVEDAD_SOLICITUD_APROBADA, NOVEDAD_SOLICITUD_RECHAZADA, NOVEDAD_SOLICITUD_CANCELADA, NOVEDAD_SOLICITUD_REABIERTA] } }),
                ]);
                olvidarContratosPorVencer();
                console.log(`[SOLICITUD] ${req.user.userId} sacó de la lista la solicitud aprobada de ${nombre} (${id}); contrato ${contrato.borrado ? `borrado (${contrato.proyecto} ${contrato.desde} → ${contrato.hasta || "indeterminado"})` : "no encontrado"}; la persona queda`);
                res.json({ success: true, contrato });
                return;
            }
        }
        await User.deleteOne({ _id: id, tenantId: req.tenantObjectId });
        await Promise.all([
            // Sólo resta si contaba: una solicitud nunca aprobada no está en el conteo.
            quitarDelConteo(req.tenantObjectId, id),
            Project.updateMany({ tenantId: req.tenantObjectId, assignedUsers: id }, { $pull: { assignedUsers: id } }),
            Client.updateMany({ tenantId: req.tenantObjectId, "usuarios.userId": id }, { $pull: { usuarios: { userId: id } } }),
            UserProject.deleteMany({ userId: id }),
            RenovacionContrato.deleteMany({ tenantId: req.tenantObjectId, solicitudId: id }),
            Notification.deleteMany({ tenantId: req.tenantObjectId, refId: id }),
        ]);
        // El contrato que esperaba esta renovación vuelve a «Por vencer»: la lista está cacheada.
        olvidarContratosPorVencer();
        console.log(`[SOLICITUD] ${req.user.userId} borró la solicitud de ${nombre} (${id})${contrato ? `; contrato ${contrato.borrado ? `borrado (${contrato.proyecto} ${contrato.desde} → ${contrato.hasta || "indeterminado"})` : "no encontrado"}` : ""}`);
        res.json({ success: true, ...(contrato ? { contrato } : {}) });
    }
    catch (error) {
        console.error("Delete solicitud error:", error);
        res.status(500).json({ error: "No se pudo borrar la solicitud." });
    }
});
/*
  DÓNDE ESTÁ EL CONTRATO DE UNA SOLICITUD APROBADA, para editarlo desde la solicitud.

  Una aprobada ya no se corrige como pedido: lo que hay que corregir es el contrato que creó. Esto dice
  en qué proyecto, de quién y en qué posición está, y la pantalla abre ahí el mismo formulario del
  equipo. Se busca igual que al borrarla (`buscarContratoDeSolicitud`).
*/
router.get("/:id/solicitud/contrato", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const solicitud = await User.findOne({ _id: req.params.id, tenantId: req.tenantObjectId }).select("metadata.solicitudStatus metadata.solicitudUserId metadata.projectIds metadata.startDate metadata.dueDate").lean();
        if (!solicitud) {
            res.status(404).json({ error: "Solicitud no encontrada" });
            return;
        }
        if (solicitud.metadata?.solicitudStatus !== "aprobada") {
            res.status(400).json({ error: "Sólo una solicitud aprobada tiene contrato." });
            return;
        }
        const encontrado = await buscarContratoDeSolicitud(datosDeSolicitud(solicitud));
        if (!encontrado) {
            res.status(404).json({ error: "No se encontró el contrato que generó esta solicitud: puede que al aprobarla se hayan cambiado las fechas, o que ya se haya borrado. Buscalo en el equipo del proyecto." });
            return;
        }
        res.json({ projectId: String(encontrado.up.projectId), userId: String(encontrado.up.userId), contractIndex: encontrado.idx });
    }
    catch (error) {
        console.error("Get solicitud contrato error:", error);
        res.status(500).json({ error: "No se pudo buscar el contrato de la solicitud." });
    }
});
// PUT /users/:id/approve-solicitud - Aprobar solicitud de alta y convertir en miembro del equipo
router.put("/:id/approve-solicitud", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    /*
      DESACTIVADO (30/10/2026): aprobación vieja, sin llamadas. Armaba un contrato sin área ni turno, con rol
      vacío, y PISABA los vínculos con proyectos de la persona. Se aprueba con el formulario (assign-member).
    */
    if (process.env.HABILITAR_APROBACION_VIEJA !== "1")
        return res.status(410).json({ error: "Esta forma de aprobar ya no se usa: se aprueba desde el formulario de la solicitud." });
    try {
        const userId = req.params.id;
        const { email, password, sueldo_jornada = 0, sueldo_mano = 0, nombre_contrato = "Tiempo Indeterminado", nombre_sede = "", observaciones = "", } = req.body;
        if (!email || !password) {
            res.status(400).json({ error: "Email y contraseña son obligatorios." });
            return;
        }
        // Find the solicitud user
        const solicitudUser = await User.findOne({ _id: userId, tenantId: req.tenantObjectId });
        if (!solicitudUser) {
            res.status(404).json({ error: "Solicitud no encontrada." });
            return;
        }
        if (!solicitudUser.metadata?.isSolicitud) {
            res.status(400).json({ error: "Este usuario no es una solicitud pendiente." });
            return;
        }
        // Check email uniqueness (excluding current user)
        const existingEmail = await User.findOne({ email, tenantId: req.tenantObjectId, _id: { $ne: userId } });
        if (existingEmail) {
            res.status(409).json({ error: "Ya existe un usuario con ese email en este tenant." });
            return;
        }
        const meta = solicitudUser.metadata;
        const projectIds = meta?.projectIds || [];
        const [horaInicio, horaFin] = (meta?.schedule || " - ").split(" - ").map(s => s.trim());
        // Create UserProject documents + contracts for each requested project
        const userProjectRefs = [];
        for (const projId of projectIds) {
            // Fetch project name
            const proj = await Project.findById(projId).lean();
            const nombreProyecto = proj?.name || "";
            const contractData = {
                proyecto_id: 0,
                empleado_id: 0,
                estado_id: 1,
                categoria_sat_id: 0,
                fecha_alta_contrato: meta?.startDate || new Date().toISOString().split("T")[0],
                fecha_baja_contrato: meta?.dueDate || "",
                tipo_contrato_id: 0,
                cantidad_jornadas_laborales: meta?.workdaysCount || 0,
                // Los días viajan de la solicitud al contrato: si no, aprobarla perdería lo que la persona
                // acaba de cargar y el contrato quedaría con las jornadas pero sin saber cuáles.
                dias_por_semana: meta?.diasPorSemana ?? undefined,
                dias_semana: meta?.diasSemana || [],
                dias_rotativos: !!meta?.diasRotativos,
                fechas_trabajadas: Array.isArray(meta?.fechasTrabajadas) && meta.fechasTrabajadas.length ? meta.fechasTrabajadas : undefined,
                sueldo_jornada,
                sueldo_mano,
                sueldo_mano_texto: `$${sueldo_mano}`,
                reemplazo: meta?.isReplacement || false,
                empleado_id_reemplezado: null,
                observaciones,
                // La sede que se pidió en la solicitud (si la eligió).
                sede_id: Number(meta?.sedeId) > 0 ? Number(meta.sedeId) : 0,
                rol_frame_id: 0,
                fecha_inicio_participacion: meta?.startDate || null,
                fecha_fin_participacion: meta?.dueDate || null,
                hora_inicio: horaInicio || "",
                hora_fin: horaFin || "",
                calificacion: null,
                // Con hora (27/10/2026): «Fecha de creación» en Contratos muestra día y hora, como Solicitudes.
                fecha_carga: new Date().toISOString(),
                puede_renovar_contrato: true,
                nombre_proyecto: nombreProyecto,
                nombre_estado_empleado: "Activo",
                nombre_categoria_sat: "",
                nombre_contrato,
                // El tipo de contrato pedido: una plantilla puede ser de varios tipos y no alcanza para deducirlo.
                contrato_id: meta?.contratoId || undefined,
                nombre_sede,
                nombre_rol_frame: "",
            };
            // Resolve rol frame name if we have the id
            const rfId = meta?.rolesFrameIds?.[0];
            if (rfId) {
                try {
                    const rf = await RoleFrame.findById(rfId).lean();
                    if (rf) {
                        contractData.nombre_rol_frame = rf.name || "";
                    }
                }
                catch (e) { /* ignore */ }
            }
            // Check if a UserProject already exists for this combination
            let userProject = await UserProject.findOne({
                projectId: new Types.ObjectId(projId.toString()),
                userId: new Types.ObjectId(userId),
                externalEmployeeId: 0,
                externalProjectId: 0,
            });
            if (!userProject) {
                userProject = new UserProject({
                    projectId: new Types.ObjectId(projId.toString()),
                    userId: new Types.ObjectId(userId),
                    externalProjectId: 0,
                    externalEmployeeId: 0,
                    nombre_proyecto: nombreProyecto,
                    nombre_rol_frame: contractData.nombre_rol_frame,
                    contracts: [contractData],
                });
                await userProject.save();
            }
            else {
                userProject.contracts.push(contractData);
                await userProject.save();
            }
            userProjectRefs.push(userProject._id);
            // Add user to project assignedUsers
            await Project.findByIdAndUpdate(projId, { $addToSet: { assignedUsers: userId } });
        }
        // Hash the new password
        const bcryptModule = await import("bcryptjs");
        const salt = await bcryptModule.default.genSalt(12);
        const hashedPassword = await bcryptModule.default.hash(password, salt);
        // Update the user: activate, set real email/password, link projects
        const updatePayload = {
            email,
            password: hashedPassword,
            "metadata.activo": true,
            projectIds: projectIds.map((id) => new Types.ObjectId(id.toString())),
            "metadata.isSolicitud": false,
            "metadata.solicitudStatus": "aprobada",
            "metadata.projects": userProjectRefs,
        };
        // Set firstName/lastName from fullName
        if (meta?.fullName) {
            const parts = meta.fullName.split(" ");
            updatePayload.firstName = parts[0] || "Usuario";
            updatePayload.lastName = parts.slice(1).join(" ") || "";
        }
        await User.findByIdAndUpdate(userId, { $set: updatePayload });
        // La solicitud se convirtió en la persona: recién ahora cuenta como usuario del tenant.
        await sumarAlConteo(req.tenantObjectId, userId);
        // Return the updated user
        const updatedUser = await User.findById(userId)
            .select("-password")
            .populate("roles", "name description permissions")
            .populate("clientIds", "name")
            .populate("projectIds", "name")
            .populate({ path: "metadata.projects", model: UserProject })
            .populate({ path: "metadata.roles_frame", select: "name", model: RoleFrame });
        res.json(updatedUser);
    }
    catch (error) {
        console.error("Approve solicitud error:", error);
        res.status(500).json({ error: "Error al aprobar la solicitud." });
    }
});
// DELETE /users/:id - Eliminar usuario
router.delete("/:id", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const userId = req.params.id;
        const isSuperAdmin = req.user?.roles.some((r) => r.toLowerCase() === "superadmin");
        const query = { _id: userId };
        if (!isSuperAdmin) {
            query.tenantId = req.tenantObjectId;
        }
        const userToDelete = await User.findOne(query);
        if (!userToDelete) {
            res.status(404).json({ error: "User not found" });
            return;
        }
        if (userToDelete.isSystem) {
            res.status(403).json({ error: "No se puede eliminar un usuario del sistema protegido." });
            return;
        }
        const user = await User.findOneAndDelete(query);
        if (!user) {
            res.status(404).json({ error: "User not found" });
            return;
        }
        // Sale del conteo del tenant, si contaba: una solicitud nunca aprobada no estaba.
        if (user.tenantId)
            await quitarDelConteo(user.tenantId, user._id);
        res.json({ message: "User deleted successfully" });
    }
    catch (error) {
        console.error("Delete user error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
const externalApi = new ExternalApiService();
// GET /users/import/config - Obtener configuración de auto-importación
router.get("/import/config", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        let config = await ImportConfig.findOne({ tenantId: req.tenantObjectId });
        if (!config) {
            config = await ImportConfig.create({
                tenantId: req.tenantObjectId,
                isEnabled: false,
                intervalHours: 24,
                syncProjects: true
            });
        }
        res.json(config);
    }
    catch (error) {
        console.error("Get import config error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// POST /users/import/config - Guardar configuración de auto-importación
router.post("/import/config", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const { isEnabled, intervalHours, syncProjects, sinceDays } = req.body;
        let config = await ImportConfig.findOne({ tenantId: req.tenantObjectId });
        const wasEnabled = config?.isEnabled === true;
        if (!config) {
            config = new ImportConfig({
                tenantId: req.tenantObjectId
            });
        }
        // Deprecada desde noviembre de 2026: la automática no se prende más, y la configuración queda en false con la nota.
        if (IMPORT_FRAME_DEPRECADO.deprecado) {
            if (isEnabled === true) {
                res.status(410).json({ codigo: "IMPORT_FRAME_DEPRECADO", ...IMPORT_FRAME_DEPRECADO, error: `La importación de FRAME está deprecada desde ${IMPORT_FRAME_DEPRECADO.desdeTexto}: no se puede prender la automática. ${IMPORT_FRAME_DEPRECADO.nota}` });
                return;
            }
            config.isEnabled = false;
            config.nextRun = undefined;
            config.deprecadoDesde = IMPORT_FRAME_DEPRECADO.desde;
            config.nota = IMPORT_FRAME_DEPRECADO.nota;
            await config.save();
            res.json(config);
            return;
        }
        // Prender el cron es sincronizar cada N horas: pide la misma confirmación (ver `utils/importFramePausado.ts`).
        if (isEnabled === true && !wasEnabled) {
            const ultima = await ImportHistory.findOne({ tenantId: req.tenantObjectId }).sort({ createdAt: -1 }).select("createdAt").lean();
            if (!confirmacionValida(ultima?.createdAt, req.body?.confirmarUltimaSync)) {
                res.status(428).json({ codigo: "CONFIRMAR_SYNC_FRAME", ultimaSync: fechaDeCorrida(ultima?.createdAt) || null, ...IMPORT_FRAME_PAUSADO, error: "La importación de FRAME está pausada. Para prender la automática hay que escribir la fecha de la última sincronización." });
                return;
            }
        }
        config.isEnabled = isEnabled === true;
        config.intervalHours = Number(intervalHours) || 24;
        config.syncProjects = syncProjects === true;
        config.sinceDays = sinceDays !== undefined ? Number(sinceDays) : undefined;
        if (config.isEnabled && (!wasEnabled || config.isModified("intervalHours"))) {
            // Recalculate next run
            const nextRunTime = new Date();
            // Sync immediately in 1 minute on enable
            nextRunTime.setMinutes(nextRunTime.getMinutes() + 1);
            config.nextRun = nextRunTime;
        }
        else if (!config.isEnabled) {
            config.nextRun = undefined;
        }
        await config.save();
        res.json(config);
    }
    catch (error) {
        console.error("Save import config error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// GET /users/import/history - Obtener historial completo de importaciones
router.get("/import/history", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const history = await ImportHistory.find({ tenantId: req.tenantObjectId })
            .sort({ createdAt: -1 })
            .limit(100);
        res.json(history);
    }
    catch (error) {
        console.error("Get import history error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// GET /users/import/history/latest - Obtener último registro de importación
router.get("/import/history/latest", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const latest = await ImportHistory.findOne({ tenantId: req.tenantObjectId })
            .sort({ createdAt: -1 });
        res.json(latest || null);
    }
    catch (error) {
        console.error("Get latest import history error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// GET /users/import/estado - Por qué la importación está pausada, desde cuándo, y la fecha a confirmar.
router.get("/import/estado", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const [ultima, config] = await Promise.all([
            ImportHistory.findOne({ tenantId: req.tenantObjectId }).sort({ createdAt: -1 }).select("createdAt").lean(),
            ImportConfig.findOne({ tenantId: req.tenantObjectId }).select("isEnabled").lean(),
        ]);
        res.json({ ...IMPORT_FRAME_PAUSADO, cronEncendido: !!config?.isEnabled, ultimaSync: fechaDeCorrida(ultima?.createdAt) || null, deprecado: IMPORT_FRAME_DEPRECADO.deprecado ? IMPORT_FRAME_DEPRECADO : null });
    }
    catch (error) {
        console.error("Get import estado error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// GET /users/import/last-added-details - Usuarios del último import con sus proyectos,
// rol frame y contratos (desde users_&_projects), para la tabla "Nuevos Usuarios".
router.get("/import/last-added-details", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const latest = await ImportHistory.findOne({
            tenantId: req.tenantObjectId,
            status: "success",
            "addedUsers.0": { $exists: true },
        }).sort({ createdAt: -1 });
        if (!latest) {
            res.json([]);
            return;
        }
        const emails = latest.addedUsers.map((u) => u.email).filter(Boolean);
        const users = await User.find({ tenantId: req.tenantObjectId, email: { $in: emails } })
            .select("_id email name firstName lastName metadata.documento");
        const userIds = users.map((u) => u._id);
        const relations = await UserProject.find({ userId: { $in: userIds } })
            .select("userId nombre_proyecto nombre_rol_frame contracts");
        // Agrupar relaciones por usuario
        const relByUser = new Map();
        for (const r of relations) {
            const key = r.userId.toString();
            if (!relByUser.has(key))
                relByUser.set(key, []);
            relByUser.get(key).push({
                nombre_proyecto: r.nombre_proyecto || "",
                nombre_rol_frame: r.nombre_rol_frame || "",
                // Sin las lápidas de contratos anulados (etapa 2b): acá sólo se muestran, no se direccionan.
                contracts: (r.contracts || []).filter((c) => c?.estadoContrato !== "ANULADO").map((c) => ({
                    nombre_contrato: c.nombre_contrato || "",
                    nombre_rol_frame: c.nombre_rol_frame || "",
                    fecha_alta_contrato: c.fecha_alta_contrato || "",
                    fecha_baja_contrato: c.fecha_baja_contrato || "",
                })),
            });
        }
        const result = users.map((u) => ({
            name: u.name || `${u.firstName || ""} ${u.lastName || ""}`.trim(),
            email: u.email,
            dni: u.metadata?.documento || "",
            projects: relByUser.get(u._id.toString()) || [],
        }));
        res.json(result);
    }
    catch (error) {
        console.error("Get last added details error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// POST /users/import/check - Pre-chequear importación de usuarios
router.post("/import/check", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const { sinceDays } = req.body;
        if (sinceDays === undefined || isNaN(Number(sinceDays))) {
            res.status(400).json({ error: "sinceDays parameter is required and must be a number" });
            return;
        }
        const result = await externalApi.checkImportUsers(Number(sinceDays));
        res.json(result);
    }
    catch (error) {
        console.error("Check import error:", error);
        res.status(500).json({ error: "Failed to check import users" });
    }
});
// POST /users/import/trigger - Disparar importación manual de usuarios
// Con ~1900+ empleados y llamadas secuenciales por empleado contra FRAME, un ciclo completo puede
// tardar varios minutos: muy por encima de cualquier timeout razonable de un request HTTP (el
// frontend corta a los 60s). Por eso NO se espera acá: se dispara en segundo plano y se responde
// al toque; el frontend hace polling de `GET /import/history/latest` (que arranca en "running")
// hasta que termine. El propio `importUsers` deja el registro en Mongo con el resultado final.
router.post("/import/trigger", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const { syncProjects, sinceDays } = req.body;
        const limitDays = sinceDays !== undefined && !isNaN(Number(sinceDays)) ? Number(sinceDays) : undefined;
        const userId = req.user?.userId;
        if (!userId) {
            res.status(401).json({ error: "Unauthorized" });
            return;
        }
        // Deprecada desde noviembre de 2026 (ver `utils/importFramePausado.ts`): no se sincroniza más, con o sin confirmación.
        if (IMPORT_FRAME_DEPRECADO.deprecado) {
            res.status(410).json({ codigo: "IMPORT_FRAME_DEPRECADO", ...IMPORT_FRAME_DEPRECADO, error: `La importación de FRAME está deprecada desde ${IMPORT_FRAME_DEPRECADO.desdeTexto}. ${IMPORT_FRAME_DEPRECADO.nota}` });
            return;
        }
        const yaHayUnaEnCurso = await ImportHistory.exists({ tenantId: req.tenantObjectId, status: "running" });
        if (yaHayUnaEnCurso) {
            res.status(409).json({ error: "Ya hay una sincronización en curso. Esperá a que termine antes de disparar otra." });
            return;
        }
        // Pausada a propósito (ver `utils/importFramePausado.ts`): hay que escribir la fecha de la última.
        const ultima = await ImportHistory.findOne({ tenantId: req.tenantObjectId }).sort({ createdAt: -1 }).select("createdAt").lean();
        if (!confirmacionValida(ultima?.createdAt, req.body?.confirmarUltimaSync)) {
            res.status(428).json({ codigo: "CONFIRMAR_SYNC_FRAME", ultimaSync: fechaDeCorrida(ultima?.createdAt) || null, ...IMPORT_FRAME_PAUSADO, error: `La importación de FRAME está pausada. Para sincronizar hay que escribir la fecha de la última sincronización (${fechaDeCorrida(ultima?.createdAt) || "PRIMERA"}).` });
            return;
        }
        // Fire-and-forget: `importUsers` guarda su propio registro "running" → "success"/"failed" en
        // ImportHistory, así que no hace falta esperar el resultado acá ni manejarlo en el .catch (ya
        // queda reflejado en el historial; esto solo evita un "unhandled rejection" en los logs).
        externalApi
            .importUsers(req.tenantObjectId.toString(), new Types.ObjectId(userId), syncProjects === true, limitDays)
            .catch((err) => console.error("[IMPORT USERS] Background sync failed:", err));
        res.status(202).json({ message: "Sincronización iniciada en segundo plano." });
    }
    catch (error) {
        console.error("Trigger import error:", error);
        res.status(500).json({ error: error.message || "Failed to import users" });
    }
});
export { router as userRoutes };
