import { Router } from "express";
import { z } from "zod";
import mongoose from "mongoose";
import { Request } from "../models/Request.js";
import { Notification } from "../models/Notification.js";
import { authenticateToken } from "../middleware/auth.js";
import { requireTenant } from "../middleware/tenant.js";
import { computeCompliance } from "../services/complianceService.js";
import { resolverFiltrosDeNovedades } from "../services/filtrosDeNovedades.js";
import { Role } from "../models/Role.js";
import { alcanceDeResponsable } from "../utils/visibilidadResponsable.js";
import { MOBILE_ACTIVITY_COMPLIANCE } from "../utils/permisosMobile.js";
import { createFuzzySearchRegex } from "../utils/searchHelpers.js";
import { Project } from "../models/Project.js";
import { User } from "../models/User.js";
import { Area } from "../models/Area.js";
import { Shift } from "../models/Shift.js";
import { sedeDeLaFila, sedePrincipalDe } from "../compartido/areaTurno.js";
import { conHorarioDelProyecto, diaDeLaSemana } from "../compartido/horarioTurno.js";
import { Holiday } from "../models/Holiday.js";
import { armarConsolidado } from "../services/consolidadoNovedades.js";
import { xlsxDesdeHojas } from "../utils/xlsxDesdeHojas.js";
import { sincronizarNovedadSinFallar } from "../services/compensatorios/desdeNovedades.js";
const router = Router();
/** Los nombres que la pantalla muestra de cada parte. `populate` sobre objetos planos: la agregación no los trae sola. */
const POPULADOS = [
    { path: "userId", select: "firstName lastName" },
    { path: "projectId", select: "name clientId", populate: { path: "clientId", select: "name" } },
    { path: "areaId", select: "name" },
    { path: "shiftId", select: "name" },
];
router.use(requireTenant, authenticateToken);
const isAdminReq = (req) => {
    const roles = (req.user?.roles || []).map((r) => r.toString().toLowerCase());
    const primary = req.user?.primaryRole?.toLowerCase();
    return roles.includes("admin") || roles.includes("superadmin") || primary === "admin" || primary === "superadmin";
};
const escaparRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/**
 * QUÉ CUMPLIMIENTO PUEDE VER QUIEN PREGUNTA.
 *
 *   · Admin: todo, como hasta ahora (el modal del panel web).
 *   · Con «Seguimiento de novedades» (el supervisor en el móvil): SÓLO los proyectos que supervisa, es
 *     decir aquellos cuyo responsable es él. Un supervisor no ve los coordinadores de otro.
 *   · Cualquier otro: nada (`null` → 403).
 *
 * `{}` significa sin recorte; `{ projectIds }` es la lista a la que se acota (puede venir vacía).
 */
async function alcanceCumplimiento(req) {
    if (isAdminReq(req))
        return {};
    const roleNames = req.user?.roles || [];
    if (roleNames.length === 0)
        return null;
    const roles = await Role.find({ tenantId: req.tenantObjectId, name: { $in: roleNames.map((n) => new RegExp(`^${escaparRegex(String(n))}$`, "i")) } })
        .select("permissions")
        .lean();
    if (!roles.some((r) => (r.permissions || []).includes(MOBILE_ACTIVITY_COMPLIANCE)))
        return null;
    const { proyectos } = await alcanceDeResponsable(req.tenantObjectId, req.user.userId);
    return { projectIds: proyectos.map(String) };
}
const MAX_RANGE_DAYS = 92;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Ids de un filtro que puede traer varios («a,b,c»): los válidos, sin repetir. Uno solo o vacío también. */
export const listaIds = (v) => [...new Set(String(v ?? "").split(",").map((s) => s.trim()).filter((s) => mongoose.Types.ObjectId.isValid(s)))];
const attendanceSchema = z.object({
    employeeId: z.string(),
    status: z.string().optional(),
    absenceReason: z.string().optional(),
    replacementId: z.string().optional().or(z.literal("")),
    overtimeHours: z.number().optional(),
    replacementOvertimeHours: z.number().optional(),
    overtimeHours50: z.number().optional(),
    overtimeHours100: z.number().optional(),
    replacementOvertimeHours50: z.number().optional(),
    replacementOvertimeHours100: z.number().optional(),
    replacementInTime: z.string().optional(),
    replacementOutTime: z.string().optional(),
    notes: z.string().optional(),
    inTime: z.string().optional(),
    outTime: z.string().optional(),
    scheduleInTime: z.string().optional(),
    scheduleOutTime: z.string().optional(),
    // De qué área y turno es la fila: sólo cuando la persona va más de una vez en el parte (ver el modelo).
    areaId: z.string().refine((v) => mongoose.Types.ObjectId.isValid(v)).optional(),
    shiftId: z.string().refine((v) => mongoose.Types.ObjectId.isValid(v)).optional(),
});
const createReportSchema = z.object({
    date: z.string(),
    hasActivity: z.boolean(),
    comments: z.string().optional(),
    attendance: z.array(attendanceSchema).optional(),
    projectId: z.string().optional(),
    areaId: z.string().optional(),
    shiftId: z.string().optional(),
    // La sede de la fila (área + sede) del parte; null = la fila sin sede. Ver el modelo.
    sedeId: z.number().int().positive().nullable().optional(),
});
router.get("/", async (req, res) => {
    try {
        const userId = req.user.userId;
        const userRoles = (req.user?.roles || []).map((r) => r.toString().toLowerCase());
        const primaryRole = req.user?.primaryRole?.toLowerCase();
        const isAdmin = userRoles.includes("admin") || userRoles.includes("superadmin") || primaryRole === "admin" || primaryRole === "superadmin";
        const filter = {
            tenantId: req.tenantObjectId,
        };
        // "Mis Novedades" en mobile siempre pide las propias con ?mine=1, sea admin o no — evita que un
        // coordinador con rol Admin dispare un fetch (con populate de attendance) de TODO el historial
        // del tenant solo para filtrarlo a "las mías" en el cliente. El panel de admin en desktop
        // (RequestsPage) sigue pidiendo sin este parámetro y ve todo, como siempre.
        const forceOwn = req.query.mine === "1" || req.query.mine === "true";
        /*
          `?alcance=supervisadas`: las novedades de los proyectos que la persona tiene A CARGO, sin
          importar quién las cargó.
    
          Es lo que pide el conmutador «Mías / Las que superviso» de la app. Un coordinador que revisa a
          diez supervisores no carga novedades él, así que «Mis novedades» le daba siempre vacío y el
          historial de su equipo no estaba en ninguna pantalla — el tab Cumplimiento muestra si se
          enviaron, no QUÉ se envió.
    
          Se apoya en el MISMO permiso y el mismo alcance que Cumplimiento (`alcanceCumplimiento`): quien
          puede ver si su equipo cumplió puede ver lo que mandó. Sin ese permiso es 403, no una lista
          recortada en silencio.
        */
        const pideSupervisadas = req.query.alcance === "supervisadas";
        if (pideSupervisadas) {
            const alcance = await alcanceCumplimiento(req);
            if (!alcance) {
                res.status(403).json({ error: "No autorizado" });
                return;
            }
            // `{}` es el admin: ve todo el tenant. Con `projectIds`, se acota — y un array vacío (nadie a
            // cargo) devuelve cero, que es la respuesta correcta y no «todas».
            if (alcance.projectIds) {
                filter.projectId = { $in: alcance.projectIds.map((id) => new mongoose.Types.ObjectId(id)) };
            }
        }
        else if (!isAdmin || forceOwn) {
            /*
              ObjectId, NO el string del token. Este `filter` termina en un `aggregate`, y `$match` NO
              castea: se lo pasa crudo a Mongo, donde `"696..."` (string) nunca es igual a
              ObjectId("696..."). Medido contra la base: el mismo `$match` con string devuelve 0 y con
              ObjectId devuelve los 111 partes de la persona.
      
              Antes esto era un `find()`, que sí castea por el tipo del schema, y por eso funcionaba. Al
              pasar la consulta a agregación —para contar ausentes y horas extra del lado del server— el
              casteo dejó de ocurrir y «Mis novedades» quedó vacío para TODOS: no falla, contesta cero, que
              se lee como «no cargaste ninguna».
      
              El resto de los ids del filtro ya venían casteados (`tenantId`, y `soloId()` para
              proyecto/área/turno); éste era el único que quedaba como texto.
            */
            filter.userId = new mongoose.Types.ObjectId(userId);
        }
        /*
          LOS FILTROS Y LA BÚSQUEDA, DEL LADO DEL SERVER.
    
          La pantalla los aplicaba sobre la lista completa que tenía en memoria, y por eso necesitaba
          bajarla completa antes de poder mostrar nada. Resueltos acá, una página es una página.
    
          La búsqueda mira las mismas tres cosas que miraba la pantalla: el número del parte, el nombre
          del proyecto y quién lo cargó. El número está en el parte; los otros dos viven en otras
          colecciones, así que primero se resuelven a ids y el parte se busca por esos ids.
    
          `createFuzzySearchRegex` es el mismo criterio que usan Usuarios y Contratos: ignora tildes y
          espacios, y exige todas las palabras. Es el que ya usaba el buscador de esta pantalla del lado
          del cliente, así que buscar lo mismo sigue trayendo lo mismo.
        */
        /*
          VARIOS PROYECTOS, ÁREAS Y TURNOS (25/10/2026): cada filtro llega como una lista separada por
          comas (uno solo sigue llegando igual). Los proyectos pedidos se cruzan con el alcance de quien
          pregunta: antes el proyecto pedido PISABA ese alcance.
        */
        const ids = (v) => listaIds(v).map((id) => new mongoose.Types.ObjectId(id));
        const unoOVarios = (lista) => (lista.length === 1 ? lista[0] : { $in: lista });
        const proyectosPedidos = ids(req.query.projectId);
        const areasPedidas = ids(req.query.areaId);
        const turnosPedidos = ids(req.query.shiftId);
        if (proyectosPedidos.length) {
            const permitidos = filter.projectId?.$in || null;
            const cruce = permitidos ? proyectosPedidos.filter((p) => permitidos.some((x) => x.equals(p))) : proyectosPedidos;
            filter.projectId = cruce.length ? unoOVarios(cruce) : { $in: [] };
        }
        if (areasPedidas.length)
            filter.areaId = unoOVarios(areasPedidas);
        if (turnosPedidos.length)
            filter.shiftId = unoOVarios(turnosPedidos);
        // Fecha de la novedad desde / hasta (16/12/2026): `date` es «AAAA-MM-DD», así que se compara como texto.
        const desde = DATE_RE.test(String(req.query.desde || "")) ? String(req.query.desde) : "";
        const hasta = DATE_RE.test(String(req.query.hasta || "")) ? String(req.query.hasta) : "";
        if (desde || hasta)
            filter.date = { ...(desde ? { $gte: desde } : {}), ...(hasta ? { $lte: hasta } : {}) };
        const busqueda = String(req.query.search || "").trim();
        if (busqueda) {
            const patron = createFuzzySearchRegex(busqueda);
            const regex = { $regex: patron, $options: "i" };
            const [proyectos, personas] = await Promise.all([
                Project.find({ tenantId: req.tenantObjectId, name: regex }).distinct("_id"),
                User.find({
                    tenantId: req.tenantObjectId,
                    $or: [
                        { firstName: regex },
                        { lastName: regex },
                        { "metadata.fullName": regex },
                        // Nombre y apellido juntos: «Javier Martin» no matchea ninguno de los dos por separado.
                        { $expr: { $regexMatch: { input: { $concat: [{ $ifNull: ["$firstName", ""] }, " ", { $ifNull: ["$lastName", ""] }] }, regex: patron, options: "i" } } },
                    ],
                }).distinct("_id"),
            ]);
            filter.$or = [{ reportNumber: regex }, { projectId: { $in: proyectos } }, { userId: { $in: personas } }];
        }
        /*
          EL LISTADO NO MANDA EL DETALLE DE ASISTENCIA: MANDA SUS NÚMEROS.
    
          Cada parte trae una fila por persona del turno —quince o veinte— con su estado, su reemplazo,
          sus horarios y sus horas extra. La tabla de Novedades, de todo eso, muestra CINCO NÚMEROS por
          fila. Traer el detalle entero para contarlos en el navegador costaba 27 segundos y 4,5 MB:
          720 partes, 7.920 renglones de asistencia, cada uno con su empleado y su reemplazante
          poblados. El 92% de ese peso era `attendance`.
    
          Ahora los cuenta Mongo (2,9 s y 342 KB medidos, sobre los mismos 720 partes) y el detalle se
          pide al abrir un parte, con `GET /activity-reports/:id`.
    
          LOS CRITERIOS SON LOS DE LA PANTALLA, no otros: ausente es todo lo que no sea `present` ni
          `late`; «otros presentes» son los que tienen «adicional» en el motivo; y horas extra CUENTA
          renglones, no suma horas —la suma va aparte, para el total de arriba—. Si cambian allá
          (`esAusente`, `esOtroPresente`, `tieneHorasExtras` en `RequestsPage`), cambian acá.
    
          `empleados` son los ids, sin repetir, de la gente que figura en el parte: es lo único que la
          pantalla usa del detalle para armar la columna «Área | Turno» (busca a cada uno en el
          directorio y mira su área y turno en ese proyecto). Van los ids pelados, no las fichas.
        */
        const noVino = (campo) => ({ $not: [{ $in: [`$$a.${campo}`, ["present", "late"]] }] });
        const tieneReemplazo = { $ne: [{ $ifNull: ["$$a.replacementId", null] }, null] };
        const horasExtraDeLaFila = { $ifNull: ["$$a.overtimeHours", 0] };
        const contar = (cond) => ({ $size: { $filter: { input: { $ifNull: ["$attendance", []] }, as: "a", cond } } });
        /** Los cinco números de la fila más los ids de su gente, listos para meter en un `$addFields`. */
        const numeros = {
            $addFields: {
                registros: { $size: { $ifNull: ["$attendance", []] } },
                ausentes: contar(noVino("status")),
                reemplazos: contar({ $and: [noVino("status"), tieneReemplazo] }),
                otrosPresentes: contar({ $regexMatch: { input: { $ifNull: ["$$a.absenceReason", ""] }, regex: "adicional", options: "i" } }),
                /*
                  Los que se tomaron un compensatorio. Es uno de los estados del parte, así que estas personas
                  TAMBIÉN cuentan en «ausentes» —ausente es todo lo que no sea presente ni tarde— y eso no
                  cambia: la columna nueva dice cuántas de esas ausencias fueron por compensatorio.
        
                  15/12/2026: daba siempre 0. Leía `$a` (un campo del parte que no existe) en vez de `$$a` (la fila), y el
                  estado `compensatory` no lo escribe nadie: el parte guarda «ausente» con el motivo «Compensatorio(s)». Ahora
                  cuenta las dos formas, con la misma regla que el Banco de Compensatorios (`esMotivoCompensatorio`).
                  `otrosPresentes` tenía el mismo `$a`.
                */
                compensatorios: contar({ $or: [{ $eq: ["$$a.status", "compensatory"] }, { $and: [{ $eq: ["$$a.status", "absent"] }, { $regexMatch: { input: { $ifNull: ["$$a.absenceReason", ""] }, regex: "compensatori", options: "i" } }] }] }),
                conHorasExtra: contar({ $gt: [horasExtraDeLaFila, 0] }),
                // El total de horas de la cabecera, que suma horas y no renglones.
                sumaHorasExtra: { $sum: { $map: { input: { $ifNull: ["$attendance", []] }, as: "a", in: horasExtraDeLaFila } } },
                empleados: { $setUnion: [{ $map: { input: { $ifNull: ["$attendance", []] }, as: "a", in: "$$a.employeeId" } }, []] },
            },
        };
        /*
          MODO PAGINADO (`?page=`): una página, el total y los totales de la cabecera.
    
          Sin `page` contesta el array de siempre, que es lo que espera «Mis novedades» del móvil
          (`?mine=1`: son las propias de una persona y no hay nada que paginar).
    
          Un solo `$facet`: las dos respuestas salen del mismo `$match` y del mismo `$sort`, así que la
          base recorre los partes una vez. La página cuenta sus cinco números DESPUÉS de recortar —25
          documentos— y los totales se suman sin traer ningún detalle.
        */
        /*
          «NOVEDADES CON…» (16/12/2026): sólo los partes que tienen al menos uno de esos renglones. Se cuenta
          antes de paginar, con los mismos números de la tabla.
        */
        const CONES = ["ausentes", "reemplazos", "otrosPresentes", "compensatorios", "conHorasExtra"];
        const con = CONES.includes(String(req.query.con || "")) ? String(req.query.con) : "";
        const filtroCon = con ? [numeros, { $match: { [con]: { $gt: 0 } } }] : [];
        const paginado = req.query.page !== undefined;
        const page = Math.max(1, Number(req.query.page) || 1);
        const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 25));
        if (paginado) {
            const [salida] = await Request.aggregate([
                { $match: filter },
                ...filtroCon,
                { $sort: { date: -1, createdAt: -1 } },
                {
                    $facet: {
                        filas: [{ $skip: (page - 1) * limit }, { $limit: limit }, numeros, { $project: { attendance: 0 } }],
                        // Los de la cabecera, sobre TODO lo filtrado y no sobre la página: es lo que decían antes.
                        totales: [
                            {
                                $group: {
                                    _id: null,
                                    partes: { $sum: 1 },
                                    ausentes: { $sum: contar(noVino("status")) },
                                    horasExtra: { $sum: { $sum: { $map: { input: { $ifNull: ["$attendance", []] }, as: "a", in: horasExtraDeLaFila } } } },
                                },
                            },
                        ],
                    },
                },
            ]);
            const filas = salida?.filas || [];
            const totales = salida?.totales?.[0] || { partes: 0, ausentes: 0, horasExtra: 0 };
            await Request.populate(filas, POPULADOS);
            res.json({
                rows: filas,
                pagination: { page, limit, total: totales.partes, totalPages: Math.max(1, Math.ceil(totales.partes / limit)) },
                totales: { partes: totales.partes, ausentes: totales.ausentes, horasExtra: totales.horasExtra },
            });
            return;
        }
        /*
          El historial supervisado se corta en 200.
    
          Las propias de una persona son decenas y no hay nada que acotar, pero las de un coordinador con
          diez supervisores a cargo son cientos y esta rama no pagina. Doscientas cubren varios meses de
          «lo último que mandó el equipo», que es para lo que se mira; el análisis del período entero va
          por el reporte de Novedades del panel.
        */
        const reports = await Request.aggregate([
            { $match: filter },
            { $sort: { date: -1, createdAt: -1 } },
            ...(pideSupervisadas ? [{ $limit: 200 }] : []),
            numeros,
            { $project: { attendance: 0 } },
        ]);
        await Request.populate(reports, POPULADOS);
        res.json(reports);
    }
    catch (error) {
        console.error("Get activity reports error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  UN REPORTE POR PERSONA, PROYECTO Y DÍA (07/12/2026, pedido del usuario: «No debería dejarme hacer el mismo reporte si
  ya lo hice. Me debería avisar y poder rehacer el que ya hice, que sería lo mismo que editar el que tengo»). Es la
  misma regla que ya usaba el calendario de la app (día verde = reportado, no se elige), ahora también acá: el parte
  repetido llegaba igual si la fecha venía elegida de antes. Es por quien lo carga: dos supervisores del mismo
  proyecto mandan cada uno el suyo. Se contesta 409 con el id del que ya está, para que la app ofrezca editarlo.
*/
async function reporteYaHecho(tenantId, duenio, data, excepto) {
    if (!data.projectId || !mongoose.Types.ObjectId.isValid(data.projectId) || !data.date)
        return null;
    const filtro = { tenantId, userId: duenio, projectId: data.projectId, date: String(data.date).slice(0, 10) };
    if (excepto)
        filtro._id = { $ne: excepto };
    return Request.findOne(filtro).select("_id date").lean();
}
const respuestaDeYaHecho = (r) => ({ error: `Ya hiciste el reporte de este proyecto para el ${String(r.date).slice(8, 10)}/${String(r.date).slice(5, 7)}/${String(r.date).slice(0, 4)}.`, codigo: "reporte_existente", reportId: String(r._id) });
router.post("/", async (req, res) => {
    try {
        const userId = req.user.userId;
        const body = req.body;
        // Clean up empty strings for replacementId which might cause ObjectId casting issues
        if (body.attendance) {
            body.attendance = body.attendance.map((att) => {
                if (att.replacementId === "")
                    delete att.replacementId;
                return att;
            });
        }
        const data = createReportSchema.parse(body);
        const yaHecho = await reporteYaHecho(req.tenantObjectId, userId, data);
        if (yaHecho) {
            res.status(409).json(respuestaDeYaHecho(yaHecho));
            return;
        }
        const report = await Request.create({
            tenantId: req.tenantObjectId,
            userId,
            ...data,
            submittedAt: new Date(),
        });
        // Banco de Compensatorios (15/12/2026): feriado/franco trabajado y compensatorios tomados. Nunca hace fallar el parte.
        sincronizarNovedadSinFallar(req.tenantObjectId, report._id, userId);
        res.status(201).json(report);
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            res.status(400).json({ error: "Invalid data", details: error.errors });
            return;
        }
        console.error("Create activity report error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// GET /compliance - Control de cumplimiento de novedades por coordinador (admin, o supervisor sobre sus proyectos)
router.get("/compliance", async (req, res) => {
    try {
        /*
          `propio=1` (18/12/2026, pedido del usuario): el supervisor (áreas/turnos) ve en Cumplimiento SÓLO su calendario.
          No pide el permiso de Cumplimiento: son sus propias novedades. Se acota a él y a los proyectos donde tiene
          áreas y turnos asignados.
        */
        if (req.query.propio === "1" || req.query.propio === "true") {
            const from = String(req.query.from || "");
            const to = String(req.query.to || "");
            if (!DATE_RE.test(from) || !DATE_RE.test(to) || from > to) {
                res.status(400).json({ error: "Parámetros 'from'/'to' inválidos (YYYY-MM-DD, from<=to)" });
                return;
            }
            const yo = req.user.userId;
            const misProyectos = (await Project.find({ tenantId: req.tenantObjectId, "coordinatorAssignments.userId": new mongoose.Types.ObjectId(yo) }).distinct("_id")).map(String);
            const pedidos = listaIds(req.query.projectId).filter((p) => misProyectos.includes(p));
            res.json(await computeCompliance(req.tenantObjectId, { from, to, projectIds: pedidos.length ? pedidos : misProyectos, coordinatorId: yo }));
            return;
        }
        const alcance = await alcanceCumplimiento(req);
        // Uno o varios proyectos (lista separada por comas); todos tienen que estar en el alcance.
        const proyectosPedidos = listaIds(req.query.projectId);
        if (!alcance || (alcance.projectIds && proyectosPedidos.some((p) => !alcance.projectIds.includes(p)))) {
            res.status(403).json({ error: "No autorizado" });
            return;
        }
        const from = String(req.query.from || "");
        const to = String(req.query.to || "");
        if (!DATE_RE.test(from) || !DATE_RE.test(to) || from > to) {
            res.status(400).json({ error: "Parámetros 'from'/'to' inválidos (YYYY-MM-DD, from<=to)" });
            return;
        }
        // Cap de rango para evitar cómputos gigantes.
        const rangeDays = (new Date(to + "T00:00:00Z").getTime() - new Date(from + "T00:00:00Z").getTime()) / 86400000;
        if (rangeDays > MAX_RANGE_DAYS) {
            res.status(400).json({ error: `Rango demasiado grande (máx ${MAX_RANGE_DAYS} días)` });
            return;
        }
        const data = await computeCompliance(req.tenantObjectId, {
            from,
            to,
            projectIds: proyectosPedidos.length ? proyectosPedidos : alcance.projectIds,
            coordinatorId: req.query.coordinatorId ? String(req.query.coordinatorId) : undefined,
            areaIds: listaIds(req.query.areaId),
            shiftIds: listaIds(req.query.shiftId),
        });
        res.json(data);
    }
    catch (error) {
        console.error("Compliance error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// POST /compliance/remind - Notifica a los coordinadores con novedades faltantes (admin, o supervisor sobre sus proyectos)
router.post("/compliance/remind", async (req, res) => {
    try {
        const { from, to, projectId, coordinatorIds, message } = req.body || {};
        const alcance = await alcanceCumplimiento(req);
        // Uno o varios proyectos (string, lista separada por comas o array); todos dentro del alcance.
        const proyectosPedidos = listaIds(Array.isArray(projectId) ? projectId.join(",") : projectId);
        if (!alcance || (alcance.projectIds && proyectosPedidos.some((p) => !alcance.projectIds.includes(p)))) {
            res.status(403).json({ error: "No autorizado" });
            return;
        }
        if (!DATE_RE.test(String(from)) || !DATE_RE.test(String(to)) || String(from) > String(to)) {
            res.status(400).json({ error: "Parámetros 'from'/'to' inválidos" });
            return;
        }
        // Recalcular server-side (nunca confiar en una lista del cliente).
        // Con el mismo alcance que la consulta: un supervisor sólo puede recordarle a los de sus proyectos.
        const data = await computeCompliance(req.tenantObjectId, { from, to, projectIds: proyectosPedidos.length ? proyectosPedidos : alcance.projectIds });
        const idSet = Array.isArray(coordinatorIds) && coordinatorIds.length ? new Set(coordinatorIds.map(String)) : null;
        const behind = data.coordinators.filter((c) => c.missingCount > 0 && (!idSet || idSet.has(c.userId)));
        // Dedupe: no crear un segundo recordatorio no-leído del mismo tipo el mismo día.
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);
        const notified = [];
        for (const c of behind) {
            if (!mongoose.Types.ObjectId.isValid(c.userId))
                continue;
            const exists = await Notification.findOne({
                tenantId: req.tenantObjectId,
                userId: c.userId,
                type: "novedad_compliance_reminder",
                isRead: false,
                createdAt: { $gte: startOfToday },
            }).select("_id");
            if (exists)
                continue;
            await Notification.create({
                tenantId: req.tenantObjectId,
                userId: c.userId,
                type: "novedad_compliance_reminder",
                title: "Novedades pendientes",
                message: message
                    ? String(message)
                    : `Tenés ${c.missingCount} novedad(es) sin enviar. Por favor cargalas para completar los registros.`,
                linkUrl: "/mobile",
            });
            notified.push({ userId: c.userId, name: c.name, missingCount: c.missingCount });
        }
        res.json({ notified, count: notified.length });
    }
    catch (error) {
        console.error("Compliance remind error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  ══════════════════════════════════════════════════════════════════════════════════════════════
  LAS RUTAS CON NOMBRE VAN ANTES QUE `/:id`. NO ES ESTILO: SI VAN DESPUÉS, NO EXISTEN.
  ══════════════════════════════════════════════════════════════════════════════════════════════

  Express prueba en orden de registro, así que `/:id` matchea CUALQUIER segmento: pedir
  `/activity-reports/asistencias-del-periodo` entraba al handler del detalle con
  id = "asistencias-del-periodo", Mongoose reventaba al castearlo a ObjectId y salía un 500.

  Pasó con las dos rutas de este archivo y costó caro, porque desde el navegador se ve igual que
  "el server no tiene el endpoint": el reporte mostraba todo en cero y los filtros no recortaban.
*/
/**
 * LOS MISMOS FILTROS DE GESTIONAR EQUIPO, SOBRE EL PERÍODO.
 *
 * Devuelve quiénes pasan y qué poner en cada desplegable. Ver `services/filtrosDeNovedades.ts`:
 * se resuelve en el server porque vigencia, tipo, estado impositivo y reemplazo dependen del
 * contrato que rige, y calcularlos en el navegador obligaba a bajarse los contratos de las 1.577
 * personas del tenant.
 */
router.get("/filtros-de-personas", async (req, res) => {
    try {
        const desde = String(req.query.desde || "");
        const hasta = String(req.query.hasta || "");
        if (!DATE_RE.test(desde) || !DATE_RE.test(hasta) || desde > hasta) {
            res.status(400).json({ error: "Parámetros 'desde'/'hasta' inválidos (AAAA-MM-DD, desde<=hasta)" });
            return;
        }
        const resultado = await resolverFiltrosDeNovedades(req.tenantObjectId, {
            desde,
            hasta,
            estadoUsuario: req.query.estadoUsuario || "",
            vigencia: req.query.vigencia || "",
            tipoContrato: req.query.tipoContrato ? String(req.query.tipoContrato) : "",
            estadoContrato: req.query.estadoContrato ? String(req.query.estadoContrato) : "",
            areaTurno: req.query.areaTurno ? String(req.query.areaTurno) : "",
            reemplazo: req.query.reemplazo || "",
            rol: req.query.rol ? String(req.query.rol) : "",
            // El interruptor de la tabla: cambia qué contrato rige en cada fila, así que tiene que viajar.
            soloContratoActivo: req.query.soloContratoActivo !== "0",
        });
        res.json(resultado);
    }
    catch (error) {
        console.error("Filtros de personas error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/**
 * LA ASISTENCIA DE TODO EL PERÍODO, para el reporte de Novedades.
 *
 * ── Por qué existe ──
 *
 * El modal armaba sus números recorriendo el prop `reports`, que es LA PÁGINA del listado: 25
 * partes, y encima sin `attendance` —el listado lo saca a propósito (ver el `$project` de arriba:
 * traía 4,5 MB para dibujar cinco números por fila)—. O sea que el bucle que cuenta presentes,
 * ausentes y horas extra no iteraba NADA: todas las columnas de asistencia daban 0. Ángel Eduardo
 * Bustos figuraba con 0 asistencias en septiembre teniendo el parte del 18 cargado y presente.
 *
 * Arreglarlo devolviéndole `attendance` al listado sería pagar esos 4,5 MB en la pantalla de
 * Novedades, que no los usa. Esto es lo contrario: un endpoint que trae SÓLO la asistencia, de
 * TODOS los partes del período —no de una página— y sólo los ocho campos que el reporte cuenta.
 *
 * Los nombres de la gente no viajan: el reporte ya los tiene del padrón, y poblarlos sería repetir
 * 1.500 veces los mismos cincuenta nombres.
 */
router.get("/asistencias-del-periodo", async (req, res) => {
    try {
        const desde = String(req.query.desde || "");
        const hasta = String(req.query.hasta || "");
        if (!DATE_RE.test(desde) || !DATE_RE.test(hasta) || desde > hasta) {
            res.status(400).json({ error: "Parámetros 'desde'/'hasta' inválidos (AAAA-MM-DD, desde<=hasta)" });
            return;
        }
        const partes = await Request.find({ tenantId: req.tenantObjectId, date: { $gte: desde, $lte: hasta } })
            .select(
        // El área y el turno son DEL PARTE, no de la ficha: es dónde y en qué turno se trabajó ese
        // día. El mismo criterio que usa el filtro «Área / Turno» (ver `filtrosDeNovedades`).
        "date projectId areaId shiftId sedeId userId " +
            // Los dos textos libres que el reporte exporta, que son cosas distintas: `comments` es UNO
            // por novedad (el del supervisor, el que cuenta la columna «Comentarios» del listado) y
            // `attendance.notes` es la observación de ESA persona ese día, que carga el móvil.
            "comments " +
            "attendance.employeeId attendance.status attendance.absenceReason attendance.notes " +
            "attendance.overtimeHours attendance.overtimeHours50 attendance.overtimeHours100 " +
            "attendance.inTime attendance.outTime attendance.scheduleInTime attendance.scheduleOutTime attendance.shiftId " +
            // Quién cubrió al ausente: lo muestra el detalle del parte y lo pide el Excel «Novedades».
            "attendance.replacementId")
            .lean();
        /*
          Los nombres se resuelven con un `find` aparte y no con un `populate`: son unas pocas decenas de
          proyectos, áreas y turnos repetidos en centenares de partes, y poblarlos manda el mismo nombre
          una vez por parte.
        */
        const ids = [...new Set(partes.map((p) => String(p.projectId || "")).filter(Boolean))];
        // Quién cargó cada parte (el coordinador de esa área y turno), sólo el nombre.
        const idsCoordinadores = [...new Set(partes.map((p) => String(p.userId || "")).filter(Boolean))];
        const idsReemplazos = [...new Set(partes.flatMap((p) => (p.attendance || []).map((a) => String(a.replacementId || ""))).filter(Boolean))];
        const [proyectos, areas, turnos, coordinadores, reemplazos] = await Promise.all([
            Project.find({ _id: { $in: ids }, tenantId: req.tenantObjectId }).select("name coordinatorAssignments areasConfig metadata.sedeIds metadata.sedeId metadata.horariosPorSede").lean(),
            Area.find({ tenantId: req.tenantObjectId }).select("name").lean(),
            Shift.find({ tenantId: req.tenantObjectId }).select("name startTime endTime days horariosPorSede").lean(),
            User.find({ _id: { $in: idsCoordinadores }, tenantId: req.tenantObjectId }).select("firstName lastName email").lean(),
            idsReemplazos.length ? User.find({ _id: { $in: idsReemplazos }, tenantId: req.tenantObjectId }).select("firstName lastName").lean() : Promise.resolve([]),
        ]);
        const nombreDeReemplazo = new Map(reemplazos.map((u) => [String(u._id), `${u.firstName || ""} ${u.lastName || ""}`.trim()]));
        const nombreDeCoordinador = new Map(coordinadores.map((u) => [String(u._id), `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email || ""]));
        const nombreDeProyecto = new Map(proyectos.map((p) => [String(p._id), p.name]));
        const nombreDeArea = new Map(areas.map((a) => [String(a._id), a.name]));
        const turnoPorId = new Map(turnos.map((t) => [String(t._id), t]));
        /*
          EL TURNO DE CADA PERSONA CUANDO EL PARTE NO LO TIENE.
    
          Un coordinador con varios turnos en un área (Libertador: mañana, tarde, noche y trasnoche)
          carga UN parte por proyecto y día, y ese parte queda con el área y sin turno. Lo que sí guarda
          es el horario de cada persona (`scheduleInTime`/`scheduleOutTime`), y casi siempre es el de un
          turno: 12:00–18:00 es Tarde. Se busca primero entre los turnos de ESE coordinador en ESA área
          del proyecto y, si ahí no está, entre todos. Sólo vale una coincidencia única; si no hay (un
          11:00–17:00), viaja el horario solo y el reporte lo muestra así.
        */
        /*
          HORARIOS POR PROYECTO Y SEDE (04/12/2026): el horario de un turno es el que fija el proyecto en esa
          sede (`horarioDelTurno`), no el del catálogo. Los candidatos se comparan con ESE horario: si no,
          un parte de 08:00–16:00 en Huidobro no encuentra «Mañana» (06:00–12:00 en el catálogo). La sede
          es la del parte, o la de la asignación del coordinador; sin ninguna, la principal del proyecto.
        */
        const proyectoPorId = new Map(proyectos.map((p) => [String(p._id), p]));
        const turnosDelCoordinador = new Map();
        const turnosDelProyecto = new Map();
        const sumar = (m, clave, t) => {
            const lista = m.get(clave) || [];
            if (!lista.some((x) => String(x._id) === String(t._id) && x.startTime === t.startTime && x.endTime === t.endTime))
                lista.push(t);
            m.set(clave, lista);
        };
        for (const pr of proyectos) {
            const principal = sedePrincipalDe(pr.metadata);
            for (const ca of pr.coordinatorAssignments || []) {
                const t = turnoPorId.get(String(ca.shiftId || ""));
                if (!t)
                    continue;
                sumar(turnosDelCoordinador, `${String(pr._id)}|${String(ca.userId || "")}|${String(ca.areaId || "")}`, conHorarioDelProyecto(t, pr, sedeDeLaFila(ca, principal)));
            }
            for (const fila of pr.areasConfig || []) {
                for (const s of fila.shiftIds || []) {
                    const t = turnoPorId.get(String(s || ""));
                    if (t)
                        sumar(turnosDelProyecto, String(pr._id), conHorarioDelProyecto(t, pr, sedeDeLaFila(fila, principal)));
                }
            }
        }
        // Un mismo turno puede aparecer con su horario en dos sedes: cuenta como uno si coincide en uno solo.
        const unicoPorHorario = (candidatos, entrada, salida) => {
            const coinciden = candidatos.filter((t) => t.startTime === entrada && t.endTime === salida);
            return new Set(coinciden.map((t) => String(t._id))).size === 1 ? coinciden[0] : null;
        };
        const turnoPorHorario = (parte, a) => {
            if (parte.shiftId || !a.scheduleInTime || !a.scheduleOutTime)
                return null;
            const delCoordinador = turnosDelCoordinador.get(`${String(parte.projectId || "")}|${String(parte.userId || "")}|${String(parte.areaId || "")}`) || [];
            return (unicoPorHorario(delCoordinador, a.scheduleInTime, a.scheduleOutTime) ||
                unicoPorHorario(turnosDelProyecto.get(String(parte.projectId || "")) || [], a.scheduleInTime, a.scheduleOutTime) ||
                unicoPorHorario(turnos, a.scheduleInTime, a.scheduleOutTime));
        };
        /** El turno del parte (o de la fila) con el horario de su proyecto y sede. */
        const resuelto = (parte, t) => (t ? conHorarioDelProyecto(t, proyectoPorId.get(String(parte.projectId || "")), parte.sedeId, diaDeLaSemana(parte.date)) : t);
        res.json(partes.map((p) => {
            const turno = resuelto(p, turnoPorId.get(String(p.shiftId || "")));
            return {
                date: p.date,
                projectIdRaw: String(p.projectId || ""),
                projectName: nombreDeProyecto.get(String(p.projectId || "")) || "Sin Proyecto",
                coordinador: nombreDeCoordinador.get(String(p.userId || "")) || "",
                areaName: nombreDeArea.get(String(p.areaId || "")) || "",
                shiftName: turno?.name || "",
                // El horario viaja aparte del nombre para que la etiqueta se arme igual que en el listado
                // de Novedades: «Noche (18:00 - 00:00)».
                shiftStartTime: turno?.startTime || "",
                shiftEndTime: turno?.endTime || "",
                comments: p.comments || "",
                attendance: (p.attendance || []).map((a) => ({
                    employeeId: String(a.employeeId || ""),
                    status: a.status,
                    absenceReason: a.absenceReason || "",
                    notes: a.notes || "",
                    overtimeHours: a.overtimeHours || 0,
                    overtimeHours50: a.overtimeHours50 || 0,
                    overtimeHours100: a.overtimeHours100 || 0,
                    // El reporte los llama «entrada/salida de las extras»; en el parte son `inTime`/`outTime`.
                    overtimeEntryTime: a.inTime || undefined,
                    overtimeExitTime: a.outTime || undefined,
                    // El horario de ESE día según el parte: contra él se reparten las extras entre 50% y 100%.
                    scheduleInTime: a.scheduleInTime || undefined,
                    scheduleOutTime: a.scheduleOutTime || undefined,
                    replacementName: (a.replacementId && nombreDeReemplazo.get(String(a.replacementId))) || undefined,
                    // Sólo cuando el parte no tiene turno (ver `turnoPorHorario`).
                    ...(() => {
                        if (p.shiftId)
                            return {};
                        // La fila que dice su turno (quien va dos veces en el parte) no necesita deducirlo del horario.
                        const t = (a.shiftId && resuelto(p, turnoPorId.get(String(a.shiftId)))) || turnoPorHorario(p, a);
                        if (t)
                            return { turnoPorHorario: { name: t.name, startTime: t.startTime || "", endTime: t.endTime || "" } };
                        return a.scheduleInTime && a.scheduleOutTime ? { horario: `${a.scheduleInTime} - ${a.scheduleOutTime}` } : {};
                    })(),
                })),
            };
        }));
    }
    catch (error) {
        console.error("Asistencias del período error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/**
 * EL CONSOLIDADO DE NOVEDADES (20/11/2026): los datos de las cinco hojas que sirven para liquidar.
 *
 * Reemplaza al «Exportar Detalle Diario» del reporte (una fila por persona y día, 5.301 filas para LN+
 * en noviembre). Las reglas están en `utils/consolidadoNovedades.ts`; la carga en el servicio. Es por
 * proyecto: sin uno, «sin ningún parte en el mes» serían todas las personas del tenant. El reparto de las
 * extras entre 50% y 100% y los importes NO salen de acá: el glosario vive en el navegador de quien
 * exporta, que reparte con la misma función de siempre y después pide el archivo a `/consolidado/xlsx`.
 */
const consolidadoQuery = z.object({
    desde: z.string().regex(DATE_RE),
    hasta: z.string().regex(DATE_RE),
    /** Ids de proyecto separados por coma. */
    proyectos: z.string().min(1),
});
router.get("/consolidado", async (req, res) => {
    try {
        const q = consolidadoQuery.safeParse(req.query);
        if (!q.success || q.data.desde > q.data.hasta) {
            res.status(400).json({ error: "Parámetros 'desde'/'hasta' (AAAA-MM-DD, desde<=hasta) y 'proyectos' (ids separados por coma) son obligatorios" });
            return;
        }
        const proyectoIds = [...new Set(q.data.proyectos.split(",").map((s) => s.trim()).filter((s) => mongoose.Types.ObjectId.isValid(s)))];
        if (!proyectoIds.length) {
            res.status(400).json({ error: "Elegí al menos un proyecto" });
            return;
        }
        const [consolidado, quien] = await Promise.all([
            armarConsolidado(req.tenantObjectId, { desde: q.data.desde, hasta: q.data.hasta, proyectoIds }),
            User.findOne({ _id: req.user?.userId, tenantId: req.tenantObjectId }).select("firstName lastName email").lean(),
        ]);
        res.json({ ...consolidado, exportadoPor: quien ? `${quien.firstName || ""} ${quien.lastName || ""}`.trim() || quien.email || "" : "" });
    }
    catch (error) {
        console.error("Consolidado de novedades error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/**
 * EL ARCHIVO: las hojas ya armadas por el navegador (con su glosario), escritas como tabla con exceljs
 * (fila 1 de encabezados, autofiltro, primera fila congelada, fechas y horas reales). Ver
 * `utils/xlsxDesdeHojas.ts`. El cuerpo puede pasar de 1 MB (el detalle de un mes): `server.ts` le da el
 * límite de carga masiva.
 */
const columnaSchema = z.object({ titulo: z.string().max(200), tipo: z.enum(["texto", "fecha", "hora", "numero", "entero"]).optional(), ancho: z.number().min(1).max(200).optional() });
const hojaSchema = z.object({ nombre: z.string().min(1).max(60), columnas: z.array(columnaSchema).min(1).max(200), filas: z.array(z.array(z.union([z.string().max(5000), z.number(), z.null()]))).max(100000), tabla: z.boolean().optional(), vacioDice: z.string().max(500).optional(), filasResaltadas: z.array(z.number().int().nonnegative()).max(100000).optional() });
// Hasta 40 hojas: una por empresa del contrato más las fijas (Información, Novedades por persona, Compensatorios ×3, Feriados ×2, Resumen, Detalle, Partes, A revisar, Glosario).
const xlsxBody = z.object({ hojas: z.array(hojaSchema).min(1).max(40), nombreArchivo: z.string().min(1).max(200) });
router.post("/consolidado/xlsx", async (req, res) => {
    try {
        const b = xlsxBody.safeParse(req.body);
        if (!b.success) {
            res.status(400).json({ error: "Hojas inválidas", detalle: b.error.issues.slice(0, 3) });
            return;
        }
        const buffer = await xlsxDesdeHojas(b.data.hojas);
        const nombre = b.data.nombreArchivo.replace(/[^\w.\-+]+/g, "_").replace(/\.xlsx$/i, "") + ".xlsx";
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename=${nombre}`);
        res.send(buffer);
    }
    catch (error) {
        console.error("Consolidado xlsx error:", error);
        res.status(500).json({ error: "No se pudo generar el archivo" });
    }
});
/**
 * LOS FERIADOS DEL PERÍODO, para el reparto de las horas extra (25/10/2026).
 *
 * El glosario dice que en domingos Y FERIADOS todas las extras van al 100%, y el cálculo sólo miraba el
 * domingo. Los feriados son la tabla de Configuración › Feriados del tenant. Va acá y no en `/holidays`
 * porque ésa pide el permiso de configurar feriados, y quien carga novedades o mira el reporte no lo
 * tiene: el dato le hace falta igual para que las horas salgan bien.
 *
 * La fecha se devuelve como «AAAA-MM-DD» leyendo la parte UTC: los feriados se guardan como la
 * medianoche LOCAL de quien los cargó (04:00 o 05:00 UTC en la base), y cualquier medianoche al oeste
 * de Greenwich cae en el mismo día UTC. Convertirla a hora argentina la correría un día si alguna vez
 * se guardara a las 00:00 UTC.
 */
router.get("/feriados-del-periodo", async (req, res) => {
    try {
        const desde = String(req.query.desde || "");
        const hasta = String(req.query.hasta || "");
        if (!DATE_RE.test(desde) || !DATE_RE.test(hasta) || desde > hasta) {
            res.status(400).json({ error: "Parámetros 'desde'/'hasta' inválidos (AAAA-MM-DD, desde<=hasta)" });
            return;
        }
        // Un día de margen a cada lado: el filtro es por instante y la fecha guardada no es medianoche UTC.
        const ini = new Date(`${desde}T00:00:00Z`);
        ini.setUTCDate(ini.getUTCDate() - 1);
        const fin = new Date(`${hasta}T23:59:59Z`);
        fin.setUTCDate(fin.getUTCDate() + 1);
        const filas = await Holiday.find({ tenantId: req.tenantObjectId, date: { $gte: ini, $lte: fin } }).select("date name").sort({ date: 1 }).lean();
        const feriados = filas
            .map((h) => ({ fecha: new Date(h.date).toISOString().slice(0, 10), nombre: String(h.name || "") }))
            .filter((h) => h.fecha >= desde && h.fecha <= hasta);
        res.json({ feriados });
    }
    catch (error) {
        console.error("Feriados del período error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  UN PARTE, CON SU DETALLE DE ASISTENCIA.

  QUIÉN PUEDE ABRIRLO ES LO MISMO QUE DECIDE QUIÉN LO VE EN LA LISTA: el admin, cualquiera del
  tenant; los demás, los suyos. Estaba atado a `userId` SIEMPRE, porque nació para «mi novedad» del
  móvil, donde uno abre las propias. Cuando el listado del panel dejó de mandar la asistencia y el
  detalle pasó a pedirse acá, eso se volvió un 404 para el admin en cada parte que no hubiera
  cargado él —o sea casi todos—: la pantalla se quedaba sin renglones y caía en su camino viejo,
  que arma una lista figurada con TODO el personal del proyecto y los da a todos por presentes.

  El recorte por `userId` se conserva para quien no es admin: es el mismo que aplica el listado.
*/
router.get("/:id", async (req, res) => {
    try {
        const userId = req.user.userId;
        const filtro = { _id: req.params.id, tenantId: req.tenantObjectId };
        if (!isAdminReq(req))
            filtro.userId = userId;
        const report = await Request.findOne(filtro)
            .populate("projectId", "name")
            .populate("areaId", "name")
            .populate("shiftId", "name")
            .populate("attendance.employeeId", "firstName lastName")
            .populate("attendance.replacementId", "firstName lastName");
        if (!report) {
            res.status(404).json({ error: "Reporte no encontrado" });
            return;
        }
        res.json(report);
    }
    catch (error) {
        console.error("Get report detail error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
router.delete("/:id", async (req, res) => {
    try {
        const userId = req.user.userId;
        const userRoles = (req.user?.roles || []).map((r) => r.toString().toLowerCase());
        const primaryRole = req.user?.primaryRole?.toLowerCase();
        const isAdmin = userRoles.includes("admin") || userRoles.includes("superadmin") || primaryRole === "admin" || primaryRole === "superadmin";
        const filter = {
            _id: req.params.id,
            tenantId: req.tenantObjectId,
        };
        // If not admin, restrict to own reports
        if (!isAdmin) {
            filter.userId = userId;
        }
        const report = await Request.findOneAndDelete(filter);
        if (!report) {
            res.status(404).json({ error: "Reporte no encontrado o no autorizado" });
            return;
        }
        sincronizarNovedadSinFallar(req.tenantObjectId, report._id, userId);
        res.json({ message: "Reporte eliminado correctamente" });
    }
    catch (error) {
        console.error("Delete report error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  EDITAR UNA FILA DEL PARTE DESDE EL PANEL (16/12/2026, pedido del usuario): horario (entrada/salida del
  turno), entrada/salida reales y las horas extras, desde el detalle de la novedad (lista de Novedades o
  calendario de Cumplimiento). Toca sólo esos campos de ESA fila: el PUT de arriba reescribe el parte
  entero con lo que manda el cliente, y lo que no viaja se pierde. Mismos permisos que el PUT.
  Un horario vacío borra el campo.
*/
const HORA_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;
const filaEditableSchema = z.object({
    scheduleInTime: z.string().refine((v) => v === "" || HORA_RE.test(v)).optional(),
    scheduleOutTime: z.string().refine((v) => v === "" || HORA_RE.test(v)).optional(),
    inTime: z.string().refine((v) => v === "" || HORA_RE.test(v)).optional(),
    outTime: z.string().refine((v) => v === "" || HORA_RE.test(v)).optional(),
    overtimeHours: z.number().min(0).max(24).optional(),
    overtimeHours50: z.number().min(0).max(24).optional(),
    overtimeHours100: z.number().min(0).max(24).optional(),
});
router.patch("/:id/asistencia/:filaId", async (req, res) => {
    try {
        const userId = req.user.userId;
        const userRoles = (req.user?.roles || []).map((r) => r.toString().toLowerCase());
        const primaryRole = req.user?.primaryRole?.toLowerCase();
        const isAdmin = userRoles.includes("admin") || userRoles.includes("superadmin") || primaryRole === "admin" || primaryRole === "superadmin";
        if (!mongoose.Types.ObjectId.isValid(req.params.id) || !mongoose.Types.ObjectId.isValid(req.params.filaId)) {
            res.status(400).json({ error: "Id inválido" });
            return;
        }
        const data = filaEditableSchema.parse(req.body || {});
        const set = {};
        const unset = {};
        for (const [k, v] of Object.entries(data)) {
            if (v === undefined)
                continue;
            if (v === "")
                unset[`attendance.$.${k}`] = "";
            else
                set[`attendance.$.${k}`] = v;
        }
        if (Object.keys(set).length === 0 && Object.keys(unset).length === 0) {
            res.status(400).json({ error: "No hay nada para cambiar" });
            return;
        }
        const filaId = new mongoose.Types.ObjectId(req.params.filaId);
        const filter = { _id: req.params.id, tenantId: req.tenantObjectId, "attendance._id": filaId };
        if (!isAdmin)
            filter.userId = userId;
        // Quién lo editó, para mostrarlo en el detalle (16/12/2026, pedido del usuario).
        const previo = await Request.findOne(filter).select({ attendance: { $elemMatch: { _id: filaId } } }).lean();
        const editor = await User.findById(userId).select("firstName lastName email").lean();
        const nombreEditor = `${editor?.firstName || ""} ${editor?.lastName || ""}`.trim() || editor?.email || "Usuario";
        const update = {
            $push: { edicionesPanel: { filaId, employeeId: previo?.attendance?.[0]?.employeeId, por: new mongoose.Types.ObjectId(String(userId)), nombre: nombreEditor, at: new Date(), cambios: data } },
        };
        if (Object.keys(set).length)
            update.$set = set;
        if (Object.keys(unset).length)
            update.$unset = unset;
        const report = await Request.findOneAndUpdate(filter, update, { new: true });
        if (!report) {
            res.status(404).json({ error: "Novedad o fila no encontrada, o sin permiso para editarla" });
            return;
        }
        sincronizarNovedadSinFallar(req.tenantObjectId, report._id, userId);
        res.json({ ok: true });
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            res.status(400).json({ error: "Datos inválidos: los horarios van como HH:mm y las horas entre 0 y 24.", details: error.errors });
            return;
        }
        console.error("Editar fila de novedad error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
router.put("/:id", async (req, res) => {
    try {
        const userId = req.user.userId;
        const userRoles = (req.user?.roles || []).map((r) => r.toString().toLowerCase());
        const primaryRole = req.user?.primaryRole?.toLowerCase();
        const isAdmin = userRoles.includes("admin") || userRoles.includes("superadmin") || primaryRole === "admin" || primaryRole === "superadmin";
        const filter = {
            _id: req.params.id,
            tenantId: req.tenantObjectId,
        };
        // If not admin, restrict to own reports
        if (!isAdmin) {
            filter.userId = userId;
        }
        const body = req.body;
        // Clean up empty strings for replacementId which might cause ObjectId casting issues
        if (body.attendance) {
            body.attendance = body.attendance.map((att) => {
                if (att.replacementId === "")
                    delete att.replacementId;
                return att;
            });
        }
        const data = createReportSchema.parse(body);
        // Al editar, que no choque con OTRO reporte del mismo dueño, proyecto y día (cambiar la fecha o el proyecto).
        const actual = await Request.findOne(filter).select("userId").lean();
        const yaHecho = actual ? await reporteYaHecho(req.tenantObjectId, String(actual.userId), data, String(actual._id)) : null;
        if (yaHecho) {
            res.status(409).json(respuestaDeYaHecho(yaHecho));
            return;
        }
        const report = await Request.findOneAndUpdate(filter, data, { new: true });
        if (!report) {
            res.status(404).json({ error: "Reporte no encontrado o no autorizado para editar" });
            return;
        }
        sincronizarNovedadSinFallar(req.tenantObjectId, report._id, userId);
        res.json(report);
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            res.status(400).json({ error: "Invalid data", details: error.errors });
            return;
        }
        console.error("Update report error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
export { router as RequestRoutes };
