import { conHorarioDelProyecto } from '../compartido/horarioTurno.js';
import { sedeDeLaFila, sedePrincipalDe } from '../compartido/areaTurno.js';
import { Router } from 'express';
import { differenceInDays, differenceInMonths, differenceInYears, endOfYear } from 'date-fns';
import { z } from 'zod';
import { Vacation } from '../models/Vacation.js';
import { proyectosDePersonas, vinculosDePersonas } from '../services/vinculos.js';

/** Lo que el perfil muestra de cada vínculo: proyecto y cliente, y áreas y turnos de sus contratos. */
// Los vínculos del perfil llevan sus contratos enteros, de la colección `contratos` (D3), con el esquema
// aplicado y poblados por dentro como antes (`contratos: "todos"` con `conEsquema`).
const POBLADO_DE_VINCULOS = [
  { path: 'projectId', select: 'name status clientId metadata.sedeIds metadata.sedeId metadata.horariosPorSede', populate: { path: 'clientId', select: 'name' } },
  { path: 'contracts.areaId', select: 'name' },
  { path: 'contracts.areaShiftAssignments.areaId', select: 'name' },
  { path: 'contracts.areaShiftAssignments.shiftIds', select: 'name startTime endTime days horariosPorSede' },
  { path: 'areaId', select: 'name' },
];
import { Area } from '../models/Area.js';
import { Role } from '../models/Role.js';
import { RoleFrame } from '../models/RoleFrame.js';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth.js';
import { requireTenant, TenantRequest } from '../middleware/tenant.js';
import { antiguedadArcaPorCuil } from '../services/arca/relacionesArcaStore.js';
import {
  actualizarPerfilDePersona, contextoPerfilDeCuenta, perfilParaCuentaSinPersona, perfilParaPersona,
} from '../services/perfilesDePersonas.js';
import { saldosDeVacaciones } from '../services/vacaciones/saldos.js';
import { esContratoAnulado, esContratoVigente, hoyArgentina } from '../utils/contratoVigencia.js';
import { estadoDeMiContrato, fechaDeSolicitud, fechaDelContrato, ordenarMisContratos, type MiContrato } from '../compartido/misContratos.js';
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

router.get('/', async (req: AuthenticatedRequest & TenantRequest, res) => {
  try {
    const tenantId = req.tenantObjectId!;
    const contexto = await contextoPerfilDeCuenta(tenantId, req.user!.userId);
    if (!contexto) {
      res.status(404).json({ error: 'Profile not found' });
      return;
    }
    const { cuenta, persona } = contexto;
    const profile = persona ? perfilParaPersona(persona, cuenta._id, cuenta.email) : perfilParaCuentaSinPersona(cuenta);
    const [vinculosPropios, proyectos, rolesFrame] = await Promise.all([
      persona ? vinculosDePersonas([persona._id], { populate: POBLADO_DE_VINCULOS, conEsquema: true, contratos: "todos" }) : null,
      persona ? proyectosDePersonas([persona._id]) : null,
      persona?.perfil?.roles_frame?.length ? RoleFrame.find({ _id: { $in: persona.perfil.roles_frame } }).select('name').lean() : [],
    ]);
    const hoy = hoyArgentina();
    const vinculos = (vinculosPropios?.get(String(persona?._id)) ?? []).filter(
      (vinculo) => vinculo?.projectId && (!vinculo.contracts?.length || vinculo.contracts.some((contrato: any) => esContratoVigente(contrato, hoy))),
    );
    const projectIds = (proyectos?.get(String(persona?._id)) ?? []).map(String);
    // Los nombres de los roles de la cuenta, en el orden del catálogo (como antes).
    const roleNames = (await Role.find({ _id: { $in: cuenta.roles ?? [] } }).select('name').lean()).map((r) => r.name);
    const areaName = persona?.detallePerfil?.department || '';
    const positionName = persona?.detallePerfil?.position || '';
    // Los Días Extra son de la campaña del año (11/12/2026): salen del saldo, más abajo.
    let extraVacationDays = 0;
    const carryOverVacationDays = persona?.perfil?.carryOverVacationDays || 0;

    // ENRICHMENT LOGIC: Extract Sede and Rol/es Empresa names from populated metadata.projects
    const userSedeNames = new Set<string>();
    const userRolFrameNames = new Set<string>();
    const userContractNames = new Set<string>();
    const userSchedules = new Set<string>();
    const userProjectDates = new Set<string>();

    if (vinculos.length) {
      for (const up of vinculos) {
        if (!up || typeof up !== 'object') continue;

        // Priority 1: Top level names
        if (up.nombre_rol_frame) userRolFrameNames.add(up.nombre_rol_frame);
        if (up.nombre_sede) userSedeNames.add(up.nombre_sede);

        // Priority 2: From contracts
        if (Array.isArray(up.contracts)) {
          for (const c of up.contracts) {
            if (c.nombre_sede) userSedeNames.add(c.nombre_sede);
            if (c.nombre_rol_frame) userRolFrameNames.add(c.nombre_rol_frame);
            if (c.nombre_contrato) userContractNames.add(c.nombre_contrato);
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

    for (const rol of rolesFrame) if (rol.name) userRolFrameNames.add(rol.name);

    const externalInfo = {
      sedes: Array.from(userSedeNames),
      rolFrames: Array.from(userRolFrameNames),
      contracts: Array.from(userContractNames),
      schedules: Array.from(userSchedules),
      projectDates: Array.from(userProjectDates),
    };

    const metadata = persona ? {
      ...persona.perfil, cuit: persona.cuit, ...((persona.sinCuit === true) ? { sinCuit: true } : {}),
      id: persona.legajoFrame, activo: persona.activo, nombre: persona.nombre, apellido: persona.apellido,
      fullName: [persona.nombre, persona.apellido].filter(Boolean).join(' '),
      email: persona.emailContacto, roles_frame: rolesFrame, projects: vinculos,
    } : undefined;
    // El horario de cada turno de sus contratos es el de ESE proyecto en la sede de la asignación (04/12/2026).
    for (const up of (metadata?.projects || []) as any[]) {
      const proyecto = up?.projectId && typeof up.projectId === 'object' ? up.projectId : null;
      if (!proyecto) continue;
      for (const c of up.contracts || []) {
        for (const asa of c?.areaShiftAssignments || []) {
          if (!Array.isArray(asa?.shiftIds)) continue;
          asa.shiftIds = asa.shiftIds.map((t: any) => (t && typeof t === 'object' && t._id ? conHorarioDelProyecto(t, proyecto, sedeDeLaFila(asa, sedePrincipalDe(proyecto.metadata))) : t));
        }
      }
    }
    if (metadata && metadata.projects && Array.isArray(metadata.projects)) {
      metadata.projects.forEach((up: any) => {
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
          up.contracts.forEach((c: any) => {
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
      const contratos = (vinculos as any[]).filter((up) => up && typeof up === 'object').flatMap((up) => (Array.isArray(up.contracts) ? up.contracts : []));
      const hoyVac = hoyArgentina();
      const vigentes = contratos.filter((c: any) => esContratoVigente(c, hoyVac));
      if (vigentes.length > 0) {
        const VacationConfig = (await import('../models/VacationConfig.js')).VacationConfig;
        const config: any = await VacationConfig.findOne({ tenantId: req.tenantObjectId }).select('contractRules').lean();
        if (config?.contractRules?.length) {
          const cat = await cargarCatalogoDeTipos();
          const [sinVacaciones, tipoDe] = await Promise.all([tiposSinVacacionesDe(config.contractRules, cat), lectorDeTiposDeContrato(cat)]);
          if (sinVacaciones.length) vacationsEnabled = !vigentes.some((c: any) => sinVacaciones.includes(tipoDe(c) || ''));
        }
      }
    } catch (e) {
      console.error('Error evaluating contract rules for user:', e);
    }

    // La antigüedad según ARCA, si la persona está en Simplificación Registral: la app la muestra en
    // vez de sumar sus contratos de WeProdu (que cuentan dos veces los días solapados).
    const cuil = persona?.cuit ?? '';
    const antiguedadArca = cuil ? (await antiguedadArcaPorCuil(tenantId, [cuil])).get(cuil) ?? null : null;

    /*
      EL SALDO DE VACACIONES DEL AÑO, YA CALCULADO (15/11/2026): la app lo mostraba sumando por su cuenta
      la antigüedad de todas las empleadoras. Ahora usa la misma cuenta que «Gestión por Usuario» y que
      la solicitud (`saldosDeVacaciones`): antigüedad de la empresa de cómputo, días por ley, extras,
      beneficio y arrastre, con el override de la grilla si lo hay.
    */
    let saldoVacaciones: unknown = null;
    try {
      const anio = Number(hoyArgentina().slice(0, 4));
      const [s]: any[] = persona ? await saldosDeVacaciones(req.tenantId, tenantId, anio, { userIds: [persona._id] }) : [];
      extraVacationDays = s?.extraVacationDays || 0;
      if (s) saldoVacaciones = { anio, totalAnnual: s.display.totalAnnual, disponibles: s.display.available, usaDiasEmpresa: !!(s.usarDiasEmpresa && s.diasEmpresa), calculado: s.calculated.totalAnnual, diasLey: s.antiguedad.diasLey, antiguedad: s.seniority, empresaComputo: s.antiguedad.empresaComputo, sumaEntreEmpresas: s.antiguedad.sumaEntreEmpresas };
    } catch (e: any) {
      console.error("[PERFIL] No se pudo calcular el saldo de vacaciones:", e?.message || e);
    }

    res.json({ ...profile, areaName, areaMembers: 0, positionName, levelName: '', roleNames, extraVacationDays, carryOverVacationDays, projectIds, externalInfo, metadata, vacationsEnabled, antiguedadArca, saldoVacaciones });
  } catch (error) {
    console.error('Get profile error:', error);
    if (error instanceof Error) {
      console.error('Stack:', error.stack);
    }
    res.status(500).json({ error: 'Internal server error', details: error instanceof Error ? error.message : 'Unknown error' });
  }
});

router.put('/', async (req: AuthenticatedRequest & TenantRequest, res) => {
  try {
    const tenantId = req.tenantObjectId!;
    const data = updateProfileSchema.parse(req.body);
    const contexto = await contextoPerfilDeCuenta(tenantId, req.user!.userId);
    const persona = contexto?.persona ? await actualizarPerfilDePersona(tenantId, contexto.persona._id, data) : null;

    if (!persona || !contexto) {
      res.status(404).json({ error: 'Profile not found' });
      return;
    }

    res.json(perfilParaPersona(persona, contexto.cuenta._id, contexto.cuenta.email));
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid data', details: error.errors });
      return;
    }
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/photo', async (req: AuthenticatedRequest & TenantRequest, res) => {
  try {
    const tenantId = req.tenantObjectId!;
    const { profilePhotoUrl } = updatePhotoSchema.parse(req.body);
    const contexto = await contextoPerfilDeCuenta(tenantId, req.user!.userId);
    const persona = contexto?.persona ? await actualizarPerfilDePersona(tenantId, contexto.persona._id, { profilePhotoUrl }) : null;

    if (!persona) {
      res.status(404).json({ error: 'Profile not found' });
      return;
    }

    res.json({ profilePhotoUrl: persona.detallePerfil?.profilePhotoUrl });
  } catch (error) {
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
router.get('/contratos', async (req: AuthenticatedRequest & TenantRequest, res) => {
  try {
    // Los vínculos de la persona de la cuenta (D1, D8), con sus contratos de la colección `contratos` (D3).
    const contexto = await contextoPerfilDeCuenta(req.tenantObjectId!, req.user!.userId);
    const persona = contexto?.persona;
    const vinculos = persona
      ? (await vinculosDePersonas([persona._id], {
          populate: [
            { path: 'projectId', select: 'name clientId tenantId', populate: { path: 'clientId', select: 'name' } },
            { path: 'contracts.areaId', select: 'name' },
            { path: 'contracts.empresaContratoId', select: 'razonSocial' },
          ],
          conEsquema: true,
          contratos: "todos",
        })).get(String(persona._id)) ?? []
      : [];
    const hoy = hoyArgentina();
    const cat = await cargarCatalogoDeTipos();
    const tipoDe = await lectorDeTiposDeContrato(cat);
    const nombreDelTipo = new Map(cat.tipos.map((t) => [t._id, t.name]));
    const tenant = String(req.tenantObjectId || '');
    const contratos: MiContrato[] = [];
    for (const up of vinculos as any[]) {
      if (!up || typeof up !== 'object' || !up.projectId) continue;
      if (up.projectId.tenantId && tenant && String(up.projectId.tenantId) !== tenant) continue;
      for (const c of (Array.isArray(up.contracts) ? up.contracts : []) as any[]) {
        if (!c || esContratoAnulado(c)) continue;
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
          diasSemana: Array.isArray(c.dias_semana) ? c.dias_semana.map(Number).filter((d: number) => d >= 0 && d <= 6) : [],
          diasRotativos: !!c.dias_rotativos,
          jornadas: Number(c.cantidad_jornadas_laborales) > 0 ? Number(c.cantidad_jornadas_laborales) : null,
          reemplazo: !!c.reemplazo,
          cargado: fechaDelContrato(c.fecha_carga),
          solicitado: fechaDeSolicitud(c.solicitudId),
        });
      }
    }
    res.json({ contratos: ordenarMisContratos(contratos) });
  } catch (e) {
    console.error('Error en /profile/contratos:', e);
    res.status(500).json({ error: 'No se pudieron cargar tus contratos' });
  }
});

router.get('/stats', async (req: AuthenticatedRequest & TenantRequest, res) => {
  try {
    const tenantId = req.tenantObjectId!;
    const contexto = await contextoPerfilDeCuenta(tenantId, req.user!.userId);
    if (!contexto) {
      res.status(404).json({ error: 'Profile not found' });
      return;
    }
    const { persona } = contexto;
    const userId = persona?._id;
    let positionName = '';
    let areaName = '';
    const vinculos = userId
      ? (await vinculosDePersonas([userId], { populate: POBLADO_DE_VINCULOS, conEsquema: true, contratos: "todos" })).get(String(userId)) ?? []
      : [];
    const profile = persona?.detallePerfil;
    const hireDate = persona?.hireDate;
    const daysWorked = hireDate ? Math.floor((Date.now() - new Date(hireDate).getTime()) / (1000 * 60 * 60 * 24)) : 0;

    // --- SENIORITY CALCULATION FIX ---
    // Calculate REAL seniority based on contracts sum, matching Frontend Profile logic
    let calculatedTotalDays = 0;
    if (vinculos.length) {
      calculatedTotalDays = vinculos.reduce((acc: number, p: any) => {
        if (!p || !p.projectId || !p.contracts || !Array.isArray(p.contracts)) return acc;
        return (
          acc +
          p.contracts.reduce((cAcc: number, c: any) => {
            if (!c.fecha_alta_contrato) return cAcc;
            const start = new Date(c.fecha_alta_contrato);
            const end = c.fecha_baja_contrato ? new Date(c.fecha_baja_contrato) : new Date();
            // Include end day full
            end.setHours(23, 59, 59, 999);
            const diffTime = end.getTime() - start.getTime();
            const days = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
            // In case of single day or starts > ends (shouldn't happen but clamp 0)
            return cAcc + Math.max(0, days);
          }, 0)
        );
      }, 0);
    }

    // Determine Law Days based on Calculated Seniority (Projected to End of Year per Law or just current?)
    // Law usually projects to Dec 31.
    // Let's project it: calculatedTotalDays is "up to now".
    // We should add days from NOW to Dec 31 to project entitlement if user continues working.
    // However, for "Current Availability", usually it's based on "Antigüedad al 31 de Diciembre".
    // Let's add the remaining days of year to the calculation IF the user is currently active.
    let projectedTotalDays = calculatedTotalDays;
    if (persona?.activo) {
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
    } else if (seniorityYears < 10) {
      lawDays = 21;
    } else if (seniorityYears < 20) {
      lawDays = 28;
    } else {
      lawDays = 35;
    }

    const finDeAnio = endOfYear(new Date());
    const aniosDesdeIngreso = hireDate ? differenceInYears(finDeAnio, hireDate) : 0;
    const diasPorIngreso = hireDate && differenceInMonths(finDeAnio, hireDate) < 6
      ? Math.floor(differenceInDays(finDeAnio, hireDate) / 20)
      : aniosDesdeIngreso < 5 ? 14 : aniosDesdeIngreso < 10 ? 21 : aniosDesdeIngreso < 20 ? 28 : 35;
    const baseLawDays = persona ? (calculatedTotalDays > 0 ? lawDays : diasPorIngreso || 14) : 0;
    // Los Días Extra son de la campaña del año (11/12/2026), no de la persona.
    const { lectorDeDiasPorCampania } = await import('../services/vacaciones/diasPorCampania.js');
    const extraDays = persona
      ? (await lectorDeDiasPorCampania(tenantId, new Date().getFullYear(), [persona._id])).de({ _id: persona._id, extraVacationDays: persona.perfil?.extraVacationDays, usarDiasEmpresa: persona.perfil?.usarDiasEmpresa }).diasExtra
      : 0;
    const carryOverDays = persona?.perfil?.carryOverVacationDays || 0;
    const annualDays = baseLawDays + extraDays + carryOverDays;

    // 3. Calculate Used and Pending from Vacation model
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

    const activeVacations = userId ? await Vacation.find({
      tenantId,
      userId,
      status: { $nin: ['rejected', 'cancelled'] },
    }).lean() : [];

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
      } else {
        daysPending += v.daysRequested;
      }
    }

    // Available = Base - (Used + Pending)
    // Because Pending also reserves days (F3: "restarse inmediatamente").
    const daysAvailable = Math.max(0, annualDays - daysUsed - daysPending);

    // 4. Resolve Vacation Config (Position > Area > Project > Global)
    // 4. Resolve Vacation Config (Position > Area > Project > Global)
    let projectName = 'Sin Proyecto';
    let effectiveVacationConfig: any = undefined;
    let vacationConfigSource = 'Global';

    // A. Check Position (Legacy field removed, using profile.position as name only)
    if (profile?.position) {
      positionName = profile.position;
    }

    // B. Check Area (Legacy field removed, using profile.department to resolve)
    if (!effectiveVacationConfig && profile?.department) {
      try {
        const area = await Area.findOne({ tenantId, name: profile.department }).select('name vacationConfig').lean();
        if (area) {
          areaName = area.name;
          if (area.vacationConfig && !area.vacationConfig.useGlobalConfig) {
            effectiveVacationConfig = area.vacationConfig;
            vacationConfigSource = 'Área';
          }
        }
      } catch (err) {
        console.error('Error fetching area for stats:', err);
      }
    }

    // C. Check Projects (Lowest Priority before Global)
    let minDiasSource = vacationConfigSource; // Default to current source (Global/Cargo/Area)
    let diasCorridosSource = vacationConfigSource; // Default to current source
    let fractionationSource = vacationConfigSource;

    const proyectosPropios = userId ? (await proyectosDePersonas([userId])).get(String(userId)) ?? [] : [];
    if (!effectiveVacationConfig && proyectosPropios.length > 0) {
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
          _id: { $in: proyectosPropios },
          tenantId,
        })
          .select('name vacationConfig clientId')
          .populate('clientId', 'name')
          .lean();

        if (projects.length > 0) {
          projectName = projects
            .map((p: any) => {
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
              permiteFraccionadas: usesCustom ? p.vacationConfig!.permiteFraccionadas : defaultGlobal.permiteFraccionadas,
              minDiasFraccion: usesCustom ? (p.vacationConfig!.minDiasFraccion ?? defaultGlobal.minDiasFraccion) : defaultGlobal.minDiasFraccion,
              diasCorridos: usesCustom ? (p.vacationConfig!.diasCorridos ?? defaultGlobal.diasCorridos) : defaultGlobal.diasCorridos,
              isCustom: usesCustom,
            };
          });

          // 1. Fraccionamiento: True if ANY allows it
          const anyAllowsFractionation = projectConfigs.some((c) => c.permiteFraccionadas);
          const resolvedPermiteFraccionadas = anyAllowsFractionation;

          if (anyAllowsFractionation) {
            const allowing = projectConfigs.filter((c) => c.permiteFraccionadas);
            fractionationSource = allowing.length === 1 ? allowing[0].name : 'Múltiples Proyectos';
          } else {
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
          } else {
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
      } catch (err) {
        console.error('Error fetching projects for stats:', err);
      }
    } else {
      // If not projects, sources remain as "Global" or "Cargo" or "Area"
      if (vacationConfigSource === 'Global') {
        minDiasSource = 'Global';
        diasCorridosSource = 'Global';
        fractionationSource = 'Global';
      } else if (vacationConfigSource === 'Cargo') {
        minDiasSource = positionName || 'Cargo';
        diasCorridosSource = positionName || 'Cargo';
        fractionationSource = positionName || 'Cargo';
      } else if (vacationConfigSource === 'Área') {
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
    let ventanaGoce: { enabled: boolean; tramos: { inicio: string; fin: string }[]; texto: string } = { enabled: false, tramos: [], texto: '' };
    try {
      const { VacationConfig } = await import('../models/VacationConfig.js');
      const { configEfectivaDe } = await import('../services/vacaciones/crearVacacion.js');
      const { textoDeVentana } = await import('../compartido/ventanaGoce.js');
      const configGlobal = await VacationConfig.findOne({ tenantId });
      if (configGlobal && persona) {
        const efectiva = await configEfectivaDe(tenantId, persona, configGlobal, { areaNombre: profile?.department });
        ventanaGoce = { ...efectiva.ventanaGoce, texto: textoDeVentana(efectiva.ventanaGoce) };
      }
    } catch (err) {
      console.error('Error resolving vacation window for stats:', err);
    }

    const { UserVacationBalance } = await import('../models/UserVacationBalance.js');
    const override = userId ? await UserVacationBalance.findOne({ tenantId, userId, year: currentYear }).lean() : null;

    let displayTotal = annualDays;
    let displayUsed = daysUsed;
    let displayPending = daysPending;
    let displayAvailable = daysAvailable;

    if (override) {
      if (override.totalAnnual !== undefined) displayTotal = override.totalAnnual;
      if (override.taken !== undefined) displayUsed = override.taken;
      if (override.pending !== undefined) displayPending = override.pending;
      if (override.available !== undefined) displayAvailable = override.available;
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
  } catch (error) {
    console.error('Get stats error:', error);
    res.status(500).json({ error: 'Internal server error', details: error instanceof Error ? error.message : 'Unknown error' });
  }
});

export { router as profileRoutes };
