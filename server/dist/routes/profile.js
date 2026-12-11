import { conHorarioDelProyecto } from '../compartido/horarioTurno.js';
import { sedeDeLaFila, sedePrincipalDe } from '../compartido/areaTurno.js';
import { Router } from 'express';
import { z } from 'zod';
import { UserProfile } from '../models/UserProfile.js';
import { User } from '../models/User.js';
import { RoleFrame } from '../models/RoleFrame.js';
import { authenticateToken } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import { antiguedadArcaPorCuil } from '../services/arca/relacionesArcaStore.js';
import { saldosDeVacaciones } from '../services/vacaciones/saldos.js';
import { esContratoAnulado, esContratoVigente, hoyArgentina } from '../utils/contratoVigencia.js';
import { estadoDeMiContrato, fechaDeSolicitud, fechaDelContrato, ordenarMisContratos } from '../compartido/misContratos.js';
import { cargarCatalogoDeTipos, lectorDeTiposDeContrato, tiposSinVacacionesDe } from '../services/vacaciones/tiposDeContrato.js';
const router = Router();
router.use(requireTenant, authenticateToken);
const updateProfileSchema = z.object({
    phone: z.string().optional(),
    address: z
        .object({
        street: z.string().optional(),
        city: z.string().optional(),
        state: z.string().optional(),
        country: z.string().optional(),
        zip: z.string().optional(),
    })
        .optional(),
});
const updatePhotoSchema = z.object({
    profilePhotoUrl: z.string().url(),
});
router.get('/', async (req, res) => {
    try {
        const userId = req.user.userId;
        // Fetch user first to get details for profile creation if needed
        let user;
        try {
            user = await User.findById(userId)
                .populate({
                path: 'metadata.projects',
                populate: [
                    {
                        path: 'projectId',
                        select: 'name status clientId metadata.sedeIds metadata.sedeId metadata.horariosPorSede',
                        populate: { path: 'clientId', select: 'name' },
                    },
                    {
                        path: 'contracts.areaId',
                        select: 'name',
                    },
                    {
                        path: 'contracts.areaShiftAssignments.areaId',
                        select: 'name',
                    },
                    {
                        path: 'contracts.areaShiftAssignments.shiftIds',
                        select: 'name startTime endTime days horariosPorSede',
                    },
                    {
                        path: 'areaId',
                        select: 'name',
                    },
                ],
            })
                .populate({ path: 'metadata.roles_frame', select: 'name', model: RoleFrame });
            // FILTER: Only show projects that exist and have active contracts
            if (user?.metadata?.projects && Array.isArray(user.metadata.projects)) {
                const hoy = hoyArgentina();
                user.metadata.projects = user.metadata.projects.filter((up) => {
                    // 1. Project must exist
                    if (!up || !up.projectId)
                        return false;
                    // 2. Al menos un contrato que rige hoy (estado VIGENTE y por fechas, etapa 3: antes era «sin
                    //    baja o baja futura», y un contrato sin estado contaba como activo).
                    const hasActiveContract = !up.contracts || up.contracts.length === 0 || up.contracts.some((c) => esContratoVigente(c, hoy));
                    return hasActiveContract;
                });
            }
        }
        catch (e) {
            console.error(`Error fetching user ${userId}:`, e);
        }
        let profile = await UserProfile.findOne({
            tenantId: req.tenantObjectId,
            userId,
        }).lean();
        if (!profile) {
            // Use user data if available, otherwise fallback to email parsing
            const firstName = user?.firstName || req.user.email.split('@')[0];
            // lastName is required, so we need a fallback if user doesn't have one
            const lastName = user?.lastName || '-';
            const newProfile = new UserProfile({
                tenantId: req.tenantObjectId,
                userId,
                firstName,
                lastName,
                email: user?.email || req.user.email,
                hireDate: user?.hireDate,
                vacationPolicy: {
                    annualDays: 20,
                    carryOverDays: 0,
                },
            });
            profile = (await newProfile.save()).toObject();
        }
        let areaName = profile.department || '';
        let areaMembers = 0;
        let positionName = profile.position || '';
        let levelName = '';
        // Ensure hireDate is present (fallback to user's hireDate if profile doesn't have it)
        // Ensure hireDate is present (fallback to user's hireDate if profile doesn't have it)
        if (!profile.hireDate && user?.hireDate) {
            profile.hireDate = user.hireDate;
        }
        // Populate roles
        let roleNames = [];
        if (user && user.roles && user.roles.length > 0) {
            try {
                const Role = (await import('../models/Role.js')).Role;
                const roles = await Role.find({ _id: { $in: user.roles } }).select('name');
                roleNames = roles.map((r) => r.name);
            }
            catch (roleError) {
                console.error('Error fetching roles:', roleError);
            }
        }
        // Los Días Extra son de la campaña del año (11/12/2026): salen del saldo, más abajo.
        let extraVacationDays = 0;
        const carryOverVacationDays = user?.carryOverVacationDays || 0;
        // Explicitly send projectIds for frontend selectors
        const projectIds = user?.projectIds?.map((id) => id.toString()) || [];
        // ENRICHMENT LOGIC: Extract Sede and Rol/es Empresa names from populated metadata.projects
        const userSedeNames = new Set();
        const userRolFrameNames = new Set();
        const userContractNames = new Set();
        const userSchedules = new Set();
        const userProjectDates = new Set();
        if (user?.metadata?.projects && Array.isArray(user.metadata.projects)) {
            for (const up of user.metadata.projects) {
                if (!up || typeof up !== 'object')
                    continue;
                // Priority 1: Top level names
                if (up.nombre_rol_frame)
                    userRolFrameNames.add(up.nombre_rol_frame);
                if (up.nombre_sede)
                    userSedeNames.add(up.nombre_sede);
                // Priority 2: From contracts
                if (Array.isArray(up.contracts)) {
                    for (const c of up.contracts) {
                        if (c.nombre_sede)
                            userSedeNames.add(c.nombre_sede);
                        if (c.nombre_rol_frame)
                            userRolFrameNames.add(c.nombre_rol_frame);
                        if (c.nombre_contrato)
                            userContractNames.add(c.nombre_contrato);
                        if (c.hora_inicio && c.hora_fin) {
                            userSchedules.add(`${c.hora_inicio} - ${c.hora_fin}`);
                        }
                        if (c.fecha_alta_contrato) {
                            const start = c.fecha_alta_contrato; // Assuming "YYYY-MM-DD" or similar
                            const end = c.fecha_baja_contrato || 'Actualidad';
                            userProjectDates.add(`${start} - ${end}`);
                        }
                    }
                }
            }
        }
        // Roles frame propios del usuario (metadata.roles_frame, populado desde RoleFrame)
        if (Array.isArray(user?.metadata?.roles_frame)) {
            for (const rf of user.metadata.roles_frame) {
                if (rf?.name)
                    userRolFrameNames.add(rf.name);
            }
        }
        const externalInfo = {
            sedes: Array.from(userSedeNames),
            rolFrames: Array.from(userRolFrameNames),
            contracts: Array.from(userContractNames),
            schedules: Array.from(userSchedules),
            projectDates: Array.from(userProjectDates),
        };
        const metadata = user?.metadata ? user.metadata.toObject() : undefined;
        // El horario de cada turno de sus contratos es el de ESE proyecto en la sede de la asignación (04/12/2026).
        for (const up of (metadata?.projects || [])) {
            const proyecto = up?.projectId && typeof up.projectId === 'object' ? up.projectId : null;
            if (!proyecto)
                continue;
            for (const c of up.contracts || []) {
                for (const asa of c?.areaShiftAssignments || []) {
                    if (!Array.isArray(asa?.shiftIds))
                        continue;
                    asa.shiftIds = asa.shiftIds.map((t) => (t && typeof t === 'object' && t._id ? conHorarioDelProyecto(t, proyecto, sedeDeLaFila(asa, sedePrincipalDe(proyecto.metadata))) : t));
                }
            }
        }
        if (metadata && metadata.projects && Array.isArray(metadata.projects)) {
            metadata.projects.forEach((up) => {
                // Enrich Project Name if missing
                if (!up.nombre_proyecto && up.projectId?.name) {
                    up.nombre_proyecto = up.projectId.name;
                }
                // Enrich Client Name if missing (from populated projectId.clientId)
                if (!up.nombre_cliente && up.projectId?.clientId?.name) {
                    up.nombre_cliente = up.projectId.clientId.name;
                }
                // Enrich Area Name if missing (from populated areaId)
                if (!up.nombre_area && up.areaId?.name) {
                    up.nombre_area = up.areaId.name;
                }
                // Enrich Areas in contracts if missing (from populated contracts.areaId)
                if (up.contracts && Array.isArray(up.contracts)) {
                    up.contracts.forEach((c) => {
                        if (!c.nombre_area && c.areaId?.name) {
                            c.nombre_area = c.areaId.name;
                        }
                    });
                }
            });
        }
        // -------------------------------------------------------------------------
        // Contract Check Logic: Disable Vacations button if contract type is blacklist
        // -------------------------------------------------------------------------
        /*
          ¿TIENE VACACIONES? (23/11/2026) Si alguno de sus contratos vigentes es de un tipo que «Visibilidad por tipo de
          Contrato» deja sin vacaciones, no. Antes se miraba `tipo_contrato_id` (el número de FRAME), que en lo creado en
          WeProdu es 0: una Jornada cargada en WeProdu tenía vacaciones aunque la regla de Jornada dijera que no. Ahora el
          tipo es el del catálogo (`services/vacaciones/tiposDeContrato.ts`), y vigente es vigente de verdad
          (`esContratoVigente`: estado, alta y baja), no sólo «sin fecha de baja pasada».
        */
        let vacationsEnabled = true;
        try {
            const contratos = (user?.metadata?.projects || []).filter((up) => up && typeof up === 'object').flatMap((up) => (Array.isArray(up.contracts) ? up.contracts : []));
            const hoyVac = hoyArgentina();
            const vigentes = contratos.filter((c) => esContratoVigente(c, hoyVac));
            if (vigentes.length > 0) {
                const VacationConfig = (await import('../models/VacationConfig.js')).VacationConfig;
                const config = await VacationConfig.findOne({ tenantId: req.tenantObjectId }).select('contractRules').lean();
                if (config?.contractRules?.length) {
                    const cat = await cargarCatalogoDeTipos();
                    const [sinVacaciones, tipoDe] = await Promise.all([tiposSinVacacionesDe(config.contractRules, cat), lectorDeTiposDeContrato(cat)]);
                    if (sinVacaciones.length)
                        vacationsEnabled = !vigentes.some((c) => sinVacaciones.includes(tipoDe(c) || ''));
                }
            }
        }
        catch (e) {
            console.error('Error evaluating contract rules for user:', e);
        }
        // La antigüedad según ARCA, si la persona está en Simplificación Registral: la app la muestra en
        // vez de sumar sus contratos de WeProdu (que cuentan dos veces los días solapados).
        const antiguedadArca = (await antiguedadArcaPorCuil(req.tenantObjectId, [String(user?.metadata?.cuit || "")])).get(String(user?.metadata?.cuit || "").replace(/\D/g, "")) || null;
        /*
          EL SALDO DE VACACIONES DEL AÑO, YA CALCULADO (15/11/2026): la app lo mostraba sumando por su cuenta
          la antigüedad de todas las empleadoras. Ahora usa la misma cuenta que «Gestión por Usuario» y que
          la solicitud (`saldosDeVacaciones`): antigüedad de la empresa de cómputo, días por ley, extras,
          beneficio y arrastre, con el override de la grilla si lo hay.
        */
        let saldoVacaciones = null;
        try {
            const anio = Number(hoyArgentina().slice(0, 4));
            const [s] = await saldosDeVacaciones(req.tenantId, req.tenantObjectId, anio, { userIds: [String(user._id)] });
            extraVacationDays = s?.extraVacationDays || 0;
            if (s)
                saldoVacaciones = { anio, totalAnnual: s.display.totalAnnual, disponibles: s.display.available, usaDiasEmpresa: !!(s.usarDiasEmpresa && s.diasEmpresa), calculado: s.calculated.totalAnnual, diasLey: s.antiguedad.diasLey, antiguedad: s.seniority, empresaComputo: s.antiguedad.empresaComputo, sumaEntreEmpresas: s.antiguedad.sumaEntreEmpresas };
        }
        catch (e) {
            console.error("[PERFIL] No se pudo calcular el saldo de vacaciones:", e?.message || e);
        }
        res.json({ ...profile, areaName, areaMembers, positionName, levelName, roleNames, extraVacationDays, carryOverVacationDays, projectIds, externalInfo, metadata, vacationsEnabled, antiguedadArca, saldoVacaciones });
    }
    catch (error) {
        console.error('Get profile error:', error);
        if (error instanceof Error) {
            console.error('Stack:', error.stack);
        }
        res.status(500).json({ error: 'Internal server error', details: error instanceof Error ? error.message : 'Unknown error' });
    }
});
router.put('/', async (req, res) => {
    try {
        const userId = req.user.userId;
        const data = updateProfileSchema.parse(req.body);
        const profile = await UserProfile.findOneAndUpdate({ tenantId: req.tenantObjectId, userId }, { $set: data }, { new: true, upsert: false });
        if (!profile) {
            res.status(404).json({ error: 'Profile not found' });
            return;
        }
        res.json(profile);
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            res.status(400).json({ error: 'Invalid data', details: error.errors });
            return;
        }
        console.error('Update profile error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});
router.put('/photo', async (req, res) => {
    try {
        const userId = req.user.userId;
        const { profilePhotoUrl } = updatePhotoSchema.parse(req.body);
        const profile = await UserProfile.findOneAndUpdate({ tenantId: req.tenantObjectId, userId }, { $set: { profilePhotoUrl } }, { new: true });
        if (!profile) {
            res.status(404).json({ error: 'Profile not found' });
            return;
        }
        res.json({ profilePhotoUrl: profile.profilePhotoUrl });
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            res.status(400).json({ error: 'Invalid data', details: error.errors });
            return;
        }
        console.error('Update photo error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});
/*
  «MIS CONTRATOS» (29/11/2026, pedido del usuario): todos los contratos de la persona logueada, en todos sus proyectos
  del tenant —también los que ya no rigen, que `GET /profile` filtra—, con el tipo del catálogo y si está vigente.
  La regla de vigente y el orden están en `compartido/misContratos.ts`.
*/
router.get('/contratos', async (req, res) => {
    try {
        const user = await User.findById(req.user.userId)
            .select('metadata.projects')
            .populate({
            path: 'metadata.projects',
            populate: [
                { path: 'projectId', select: 'name clientId tenantId', populate: { path: 'clientId', select: 'name' } },
                { path: 'contracts.areaId', select: 'name' },
                { path: 'contracts.empresaContratoId', select: 'razonSocial' },
            ],
        })
            .lean();
        const hoy = hoyArgentina();
        const cat = await cargarCatalogoDeTipos();
        const tipoDe = await lectorDeTiposDeContrato(cat);
        const nombreDelTipo = new Map(cat.tipos.map((t) => [t._id, t.name]));
        const tenant = String(req.tenantObjectId || '');
        const contratos = [];
        for (const up of (user?.metadata?.projects || [])) {
            if (!up || typeof up !== 'object' || !up.projectId)
                continue;
            if (up.projectId.tenantId && tenant && String(up.projectId.tenantId) !== tenant)
                continue;
            for (const c of (Array.isArray(up.contracts) ? up.contracts : [])) {
                if (!c || esContratoAnulado(c))
                    continue;
                const alta = fechaDelContrato(c.fecha_alta_contrato);
                const baja = fechaDelContrato(c.fecha_baja_contrato);
                const idTipo = tipoDe(c);
                contratos.push({
                    id: String(c._id || `${up._id}-${alta}`),
                    proyecto: String(up.nombre_proyecto || up.projectId.name || ''),
                    cliente: String(up.nombre_cliente || up.projectId.clientId?.name || ''),
                    tipo: String((idTipo && nombreDelTipo.get(idTipo)) || c.nombre_contrato || ''),
                    empresa: String(c.empresaContratoId?.razonSocial || c.nombre_empresa_contrato || ''),
                    rol: String(c.nombre_rol_frame || up.nombre_rol_frame || ''),
                    area: String(c.nombre_area || c.areaId?.name || ''),
                    alta,
                    baja,
                    ...estadoDeMiContrato({ estadoContrato: c.estadoContrato, alta, baja }, hoy),
                    // El detalle del modal (sin sueldos ni valoración).
                    turno: String(c.nombre_turno || ''),
                    horario: c.hora_inicio && c.hora_fin ? `${c.hora_inicio} a ${c.hora_fin}` : '',
                    sede: String(c.nombre_sede || up.nombre_sede || ''),
                    modalidad: String(c.nombre_modalidad || ''),
                    diasSemana: Array.isArray(c.dias_semana) ? c.dias_semana.map(Number).filter((d) => d >= 0 && d <= 6) : [],
                    diasRotativos: !!c.dias_rotativos,
                    jornadas: Number(c.cantidad_jornadas_laborales) > 0 ? Number(c.cantidad_jornadas_laborales) : null,
                    reemplazo: !!c.reemplazo,
                    cargado: fechaDelContrato(c.fecha_carga),
                    solicitado: fechaDeSolicitud(c.solicitudId),
                });
            }
        }
        res.json({ contratos: ordenarMisContratos(contratos) });
    }
    catch (e) {
        console.error('Error en /profile/contratos:', e);
        res.status(500).json({ error: 'No se pudieron cargar tus contratos' });
    }
});
router.get('/stats', async (req, res) => {
    try {
        const userId = req.user.userId;
        const tenantId = req.tenantObjectId;
        let positionName = '';
        let areaName = '';
        // 1. Get User for Vacation Days (calculated virtual) & Hire Date
        const User = (await import('../models/User.js')).User;
        const user = await User.findById(userId).populate({
            path: 'metadata.projects',
            populate: [
                {
                    path: 'projectId',
                    select: 'name status clientId',
                    populate: { path: 'clientId', select: 'name' },
                },
                {
                    path: 'contracts.areaId',
                    select: 'name',
                },
                {
                    path: 'contracts.areaShiftAssignments.areaId',
                    select: 'name',
                },
                {
                    path: 'contracts.areaShiftAssignments.shiftIds',
                    select: 'name startTime endTime days horariosPorSede',
                },
                {
                    path: 'areaId',
                    select: 'name',
                },
            ],
        });
        // 2. Get Profile for other stats (daysWorked) if needed
        const profile = await UserProfile.findOne({
            tenantId,
            userId,
        }).lean();
        const hireDate = profile?.hireDate || user?.hireDate;
        const daysWorked = hireDate ? Math.floor((Date.now() - new Date(hireDate).getTime()) / (1000 * 60 * 60 * 24)) : 0;
        // --- SENIORITY CALCULATION FIX ---
        // Calculate REAL seniority based on contracts sum, matching Frontend Profile logic
        let calculatedTotalDays = 0;
        if (user?.metadata?.projects && Array.isArray(user.metadata.projects)) {
            calculatedTotalDays = user.metadata.projects.reduce((acc, p) => {
                if (!p || !p.projectId || !p.contracts || !Array.isArray(p.contracts))
                    return acc;
                return (acc +
                    p.contracts.reduce((cAcc, c) => {
                        if (!c.fecha_alta_contrato)
                            return cAcc;
                        const start = new Date(c.fecha_alta_contrato);
                        const end = c.fecha_baja_contrato ? new Date(c.fecha_baja_contrato) : new Date();
                        // Include end day full
                        end.setHours(23, 59, 59, 999);
                        const diffTime = end.getTime() - start.getTime();
                        const days = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                        // In case of single day or starts > ends (shouldn't happen but clamp 0)
                        return cAcc + Math.max(0, days);
                    }, 0));
            }, 0);
        }
        // Determine Law Days based on Calculated Seniority (Projected to End of Year per Law or just current?)
        // Law usually projects to Dec 31.
        // Let's project it: calculatedTotalDays is "up to now".
        // We should add days from NOW to Dec 31 to project entitlement if user continues working.
        // However, for "Current Availability", usually it's based on "Antigüedad al 31 de Diciembre".
        // Let's add the remaining days of year to the calculation IF the user is currently active.
        let projectedTotalDays = calculatedTotalDays;
        if (user.metadata?.activo) {
            const now = new Date();
            const endOfCurrentYear = new Date(now.getFullYear(), 11, 31);
            const daysToYearEnd = Math.max(0, Math.ceil((endOfCurrentYear.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));
            projectedTotalDays += daysToYearEnd;
        }
        const seniorityYears = projectedTotalDays / 365;
        let lawDays = 0;
        if (seniorityYears < 5) {
            lawDays = 14;
            // Note: < 6 months logic skipped here as it's edge case and usually 1 day / 20.
            // If needed: if (projectedTotalDays < 180) lawDays = Math.floor(projectedTotalDays / 20);
        }
        else if (seniorityYears < 10) {
            lawDays = 21;
        }
        else if (seniorityYears < 20) {
            lawDays = 28;
        }
        else {
            lawDays = 35;
        }
        // Override annualDays with calculated value
        // If no contracts found (calculatedTotalDays === 0), fallback to User virtual (hireDate based)
        const baseLawDays = calculatedTotalDays > 0 ? lawDays : user?.vacationDays?.lawDays || 14;
        // Add Extras and CarryOver
        const { lectorDeDiasPorCampania } = await import('../services/vacaciones/diasPorCampania.js');
        const extraDays = user ? (await lectorDeDiasPorCampania(tenantId, new Date().getFullYear(), [user._id])).de(user).diasExtra : 0;
        const carryOverDays = user?.carryOverVacationDays || 0;
        const annualDays = baseLawDays + extraDays + carryOverDays;
        console.log(`Stats for user ${user.email}: Seniority Days (Calc): ${calculatedTotalDays}, Projected: ${projectedTotalDays}, LawDays: ${baseLawDays}, Annual: ${annualDays}`);
        // 3. Calculate Used and Pending from Vacation model
        const Vacation = (await import('../models/Vacation.js')).Vacation;
        const currentYear = new Date().getFullYear();
        // We consider all vacations that subtract from balance.
        // Usually strict logic filters by year. For MVP, we might simplify or assume all active requests count against current balance (simplification mentioned in prompt B1/F1).
        // Prompt says: "El saldo 'Acumulados' y 'Beneficio Extra' debe ser cero ... simplificando a Días Corridos = Base."
        // So Available = Base - AllActiveRequestsDays.
        // Find all active requests for this user (not rejected, not cancelled)
        // We might want to filter by year if "Base" refreshes yearly, but let's stick to simple "Active" for now or current year start.
        // Assuming policies reset or we just look at current year's allocation.
        // Let's filter by start date in current year or just take all for MVP simplicity if no year logic defined.
        // Actually B1 says "Base de Días Anuales".
        const activeVacations = await Vacation.find({
            tenantId,
            userId,
            status: { $nin: ['rejected', 'cancelled'] },
        }).lean();
        let daysUsed = 0; // Gozados (Delivered / Signed)
        let daysPending = 0; // Pendientes (Requested / Approved but not Signed)
        for (const v of activeVacations) {
            // Logic for "Gozados" vs "Pendientes"
            // Gozados: delivered OR (approved AND (signed OR not_required))
            // Actually prompt says: "Firma Enviada: ... Pendientes". "Firma Firmado: ... Gozados".
            const isSigned = v.signatureStatus === 'signed';
            const isDelivered = v.status === 'delivered';
            // If requiresSignature is true, it shouldn't be "Used" until Signed or Delivered.
            // If requiresSignature is false, Approved is enough to be "Used" (Gozado/Ready to take).
            if (isDelivered || isSigned || (v.status === 'approved' && !v.requiresSignature)) {
                daysUsed += v.daysRequested;
            }
            else {
                daysPending += v.daysRequested;
            }
        }
        // Available = Base - (Used + Pending)
        // Because Pending also reserves days (F3: "restarse inmediatamente").
        const daysAvailable = Math.max(0, annualDays - daysUsed - daysPending);
        // 4. Resolve Vacation Config (Position > Area > Project > Global)
        // 4. Resolve Vacation Config (Position > Area > Project > Global)
        let projectName = 'Sin Proyecto';
        let effectiveVacationConfig = undefined;
        let vacationConfigSource = 'Global';
        // A. Check Position (Legacy field removed, using profile.position as name only)
        if (profile.position) {
            positionName = profile.position;
        }
        // B. Check Area (Legacy field removed, using profile.department to resolve)
        if (!effectiveVacationConfig && profile.department) {
            try {
                const Area = (await import('../models/Area.js')).Area;
                const area = await Area.findOne({ tenantId, name: profile.department }).select('name vacationConfig').lean();
                if (area) {
                    areaName = area.name;
                    if (area.vacationConfig && !area.vacationConfig.useGlobalConfig) {
                        effectiveVacationConfig = area.vacationConfig;
                        vacationConfigSource = 'Área';
                    }
                }
            }
            catch (err) {
                console.error('Error fetching area for stats:', err);
            }
        }
        // C. Check Projects (Lowest Priority before Global)
        let minDiasSource = vacationConfigSource; // Default to current source (Global/Cargo/Area)
        let diasCorridosSource = vacationConfigSource; // Default to current source
        let fractionationSource = vacationConfigSource;
        if (!effectiveVacationConfig && user && user.projectIds && user.projectIds.length > 0) {
            try {
                const Project = (await import('../models/Project.js')).Project;
                const VacationConfig = (await import('../models/VacationConfig.js')).VacationConfig;
                const globalConfig = await VacationConfig.findOne({ tenantId });
                const defaultGlobal = {
                    permiteFraccionadas: globalConfig?.permiteFraccionadas ?? true,
                    minDiasFraccion: globalConfig?.minDiasFraccion ?? 7,
                    diasCorridos: globalConfig?.diasCorridos ?? false,
                };
                const projects = await Project.find({
                    _id: { $in: user.projectIds },
                    tenantId,
                })
                    .select('name vacationConfig clientId')
                    .populate('clientId', 'name')
                    .lean();
                if (projects.length > 0) {
                    projectName = projects
                        .map((p) => {
                        const c = p.clientId;
                        return c?.name ? `${c.name} | ${p.name}` : p.name;
                    })
                        .join(', '); // List all projects
                    // Resolution Logic
                    // Map projects to their effective config (or global if they use global)
                    const projectConfigs = projects.map((p) => {
                        const usesCustom = p.vacationConfig && !p.vacationConfig.useGlobalConfig;
                        return {
                            name: p.name,
                            permiteFraccionadas: usesCustom ? p.vacationConfig.permiteFraccionadas : defaultGlobal.permiteFraccionadas,
                            minDiasFraccion: usesCustom ? (p.vacationConfig.minDiasFraccion ?? defaultGlobal.minDiasFraccion) : defaultGlobal.minDiasFraccion,
                            diasCorridos: usesCustom ? (p.vacationConfig.diasCorridos ?? defaultGlobal.diasCorridos) : defaultGlobal.diasCorridos,
                            isCustom: usesCustom,
                        };
                    });
                    // 1. Fraccionamiento: True if ANY allows it
                    const anyAllowsFractionation = projectConfigs.some((c) => c.permiteFraccionadas);
                    const resolvedPermiteFraccionadas = anyAllowsFractionation;
                    if (anyAllowsFractionation) {
                        const allowing = projectConfigs.filter((c) => c.permiteFraccionadas);
                        fractionationSource = allowing.length === 1 ? allowing[0].name : 'Múltiples Proyectos';
                    }
                    else {
                        fractionationSource = projects.length === 1 ? projects[0].name : 'Todos los Proyectos';
                    }
                    // 2. Min Dias: Minimum of those that allow it
                    let resolvedMinDias = defaultGlobal.minDiasFraccion;
                    if (resolvedPermiteFraccionadas) {
                        const allowingConfigs = projectConfigs.filter((c) => c.permiteFraccionadas);
                        if (allowingConfigs.length > 0) {
                            const sortedByMin = allowingConfigs.sort((a, b) => (a.minDiasFraccion || 0) - (b.minDiasFraccion || 0));
                            resolvedMinDias = sortedByMin[0].minDiasFraccion || 7;
                            minDiasSource = sortedByMin[0].name;
                        }
                    }
                    // 3. Dias Corridos vs Hábiles (False vs True). Prioritize Hábiles (False).
                    // If ANY is False (Hábiles), result is False.
                    const anyHabiles = projectConfigs.some((c) => c.diasCorridos === false);
                    const resolvedDiasCorridos = !anyHabiles; // If any is Hábiles (false), result is Hábiles (false). Only Corridos (true) if ALL are true? No, wait.
                    // Logic from user: "Si existe una discrepancia, prioridad a Días Hábiles".
                    // Días Hábiles means diasCorridos = false.
                    // So if Project A = Hábiles (false), Project B = Corridos (true) -> Result = Hábiles (false).
                    // So if ANY is false, result is false.
                    if (anyHabiles) {
                        const habilesProjects = projectConfigs.filter((c) => c.diasCorridos === false);
                        diasCorridosSource = habilesProjects.length === 1 ? habilesProjects[0].name : 'Múltiples Proyectos (Hábiles)';
                    }
                    else {
                        // All are Corridos
                        diasCorridosSource = projects.length === 1 ? projects[0].name : 'Todos los Proyectos';
                    }
                    effectiveVacationConfig = {
                        useGlobalConfig: false, // It's a resolved config
                        permiteFraccionadas: resolvedPermiteFraccionadas,
                        minDiasFraccion: resolvedMinDias,
                        diasCorridos: resolvedDiasCorridos,
                    };
                    vacationConfigSource = 'Proyectos'; // Generic override, detailed sources in meta
                }
            }
            catch (err) {
                console.error('Error fetching projects for stats:', err);
            }
        }
        else {
            // If not projects, sources remain as "Global" or "Cargo" or "Area"
            if (vacationConfigSource === 'Global') {
                minDiasSource = 'Global';
                diasCorridosSource = 'Global';
                fractionationSource = 'Global';
            }
            else if (vacationConfigSource === 'Cargo') {
                minDiasSource = positionName || 'Cargo';
                diasCorridosSource = positionName || 'Cargo';
                fractionationSource = positionName || 'Cargo';
            }
            else if (vacationConfigSource === 'Área') {
                minDiasSource = areaName || 'Área';
                diasCorridosSource = areaName || 'Área';
                fractionationSource = areaName || 'Área';
            }
        }
        /*
          LA VENTANA ANUAL DE GOCE que rige para la persona (10/11/2026). Sale de la MISMA función que usa
          el alta de la vacación (`configEfectivaDe`), no de la resolución de arriba: lo que la app muestra
          y deshabilita en el calendario tiene que ser exactamente lo que el server después acepta.
        */
        let ventanaGoce = { enabled: false, tramos: [], texto: '' };
        try {
            const { VacationConfig } = await import('../models/VacationConfig.js');
            const { configEfectivaDe } = await import('../services/vacaciones/crearVacacion.js');
            const { textoDeVentana } = await import('../compartido/ventanaGoce.js');
            const configGlobal = await VacationConfig.findOne({ tenantId });
            if (configGlobal && user) {
                const efectiva = await configEfectivaDe(tenantId, user, configGlobal, { areaNombre: profile.department });
                ventanaGoce = { ...efectiva.ventanaGoce, texto: textoDeVentana(efectiva.ventanaGoce) };
            }
        }
        catch (err) {
            console.error('Error resolving vacation window for stats:', err);
        }
        const { UserVacationBalance } = await import('../models/UserVacationBalance.js');
        const override = await UserVacationBalance.findOne({ tenantId, userId, year: currentYear }).lean();
        let displayTotal = annualDays;
        let displayUsed = daysUsed;
        let displayPending = daysPending;
        let displayAvailable = daysAvailable;
        if (override) {
            if (override.totalAnnual !== undefined)
                displayTotal = override.totalAnnual;
            if (override.taken !== undefined)
                displayUsed = override.taken;
            if (override.pending !== undefined)
                displayPending = override.pending;
            if (override.available !== undefined)
                displayAvailable = override.available;
        }
        res.json({
            daysWorked,
            vacations: {
                total: displayTotal,
                used: displayUsed, // Gozados
                pending: displayPending, // Pendientes
                available: displayAvailable,
            },
            project: projectName,
            projectVacationConfig: effectiveVacationConfig,
            ventanaGoce,
            vacationConfigSource,
            // New metadata fields
            vacationRulesMeta: {
                minDiasSource,
                diasCorridosSource,
                fractionationSource,
            },
        });
    }
    catch (error) {
        console.error('Get stats error:', error);
        res.status(500).json({ error: 'Internal server error', details: error instanceof Error ? error.message : 'Unknown error' });
    }
});
export { router as profileRoutes };
