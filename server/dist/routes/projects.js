import { datosArcaCambiados } from "../utils/datosArcaDelContrato.js";
import { Router } from "express";
import { llevarVentanaALosPlanes, ventanaDelProyecto } from "../services/vacaciones/ventanaYPlanes.js";
import { sumarAlConteo } from "../services/conteoUsuariosTenant.js";
import { faltaDefinirDias } from "../compartido/diasDeTrabajo.js";
import { alcanceDeResponsable } from "../utils/visibilidadResponsable.js";
import { z } from "zod";
import { esMesDia } from "../compartido/ventanaGoce.js";
import multer from "multer";
import path from "path";
import fs from "fs";
import mongoose from "mongoose";
import { fileURLToPath } from "url";
import { dirname } from "path";
import { Project } from "../models/Project.js";
import { Client } from "../models/Client.js";
import { Valoracion } from "../models/Valoracion.js";
import { RoleFrame } from "../models/RoleFrame.js";
import { Role } from "../models/Role.js";
import { valoracionParaMargen } from "../services/valoracionDelTenant.js";
import { excepcionDelRol, idDeValoracion, normalizarValoracionesPorRol } from "../compartido/valoracionPorRol.js";
import { ContratoFrame } from "../models/ContratoFrame.js";
import { User } from "../models/User.js";
import { Info } from "../models/Info.js";
import { estadoDirectoAContratado } from "../services/contratadoDirecto.js";
import { CentroCosto } from "../models/CentroCosto.js";
import { resolverCentroCostoDeProyectos } from "../services/centroCostoDeProyectos.js";
import { agruparContratosPorDocumento, partirClaveDocumento } from "../utils/agruparContratos.js";
import { arrancarCorrida, corridaColgada, corridaDe, destrabarCorridaColgada, detenerCorrida } from "../services/arca/corridaServidor.js";
import { arrancarCorridaAltas, corridaAltasDe, detenerCorridaAltas, enSecoForzado } from "../services/arca/corridaAltas.js";
import { valoracionesDeCategoria } from "../compartido/valoracionesDeCategoria.js";
import { candidatosDeAlta, presentarCandidatos, forzadoAltasDe, registrarForzadoAltas } from "../services/arca/presentacionAutomatica.js";
import { claveDe as claveVerificacion, itemDe, verificacionEnCursoDe, verificarAltasEnArca } from "../services/arca/verificacionAltas.js";
import { ArcaVerificacionAlta } from "../models/ArcaVerificacionAlta.js";
import { MAX_POR_EMPLEADORA, forzarDescargaConstancias, forzadoDe, proximaDescarga } from "../services/arca/descargaConstanciasAutomatica.js";
import { bajaAlPresentar, encadenadasEnFila } from "../services/arca/descargaEncadenada.js";
import { ArcaDescargaLog } from "../models/ArcaDescargaLog.js";
import { pendientesDeConstanciaTodas } from "../services/arca/constanciasAltas.js";
import { constanciasDeLaPantalla, retomarElCircuito, volverABajar } from "../services/arca/constanciasArca.js";
import { buscarArchivos, getTenantDropboxConfig } from "../services/dropboxService.js";
/** Lo que la pantalla de Descargas muestra del ciclo de una pendiente: si es nueva, cuándo se reintenta, por qué está en revisión. */
const cicloDe = (k) => (k ? { clave: k.clave, estado: k.estado, intentos: k.intentos, proximoIntentoEl: k.proximoIntentoEl, motivoRevision: k.motivoRevision, redescarga: k.redescarga } : null);
import { claveAreaTurnoDelMiembro } from "../utils/areaTurno.js";
import { partirClaveAreaTurno, sedeDe, sedePrincipalDe, pendientesDeSede, idDe as idDeArea } from "../compartido/areaTurno.js";
import { HORA_HHMM, diasDeFila, errorDeFilasSuperpuestas } from "../compartido/horarioTurno.js";
import { ponerSedeEnArea } from "../services/sedeDeArea.js";
import { llevarAreasAlContratoQueRige } from "../services/areasDelContratoQueRige.js";
import { asignarAreasDeMiembro } from "../services/areasDeMiembro.js";
import { equipoSegunContratos, superponerContratos, turnosPorContrato } from "../services/equipoSegunContratos.js";
import { FRECUENCIAS_MINUTOS, MAX_INTENTOS_AUTOMATICOS, configDe, proximaDeLaCola, validarConfig, yaPasoLaHora } from "../services/arca/horarioAltasAutomaticas.js";
import { Tenant } from "../models/Tenant.js";
import { LoteAltasError, bloqueadasPorVigencia } from "../services/arca/validarLoteAltas.js";
import { CandadoArcaOcupado, quienTiene } from "../services/arca/candadoArca.js";
import { enCola, encolarSiCorresponde, validacionAutomaticaActiva } from "../services/arca/colaObrasSociales.js";
import { INACTIVIDAD_COLGADA_MS, barrerTenant, contratosSinValidar, esperaReintento, esperandoReintento, fichasDePersonas, validacionAutomaticaActivaEn } from "../services/arca/barridoObrasSociales.js";
import { proximoBarridoDe } from "../services/barridoObrasSocialesCronService.js";
import { ArcaObrasSocialesLog } from "../models/ArcaObrasSocialesLog.js";
import { credencialesDe } from "../services/arca/navegador.js";
import { puestoParaGuardar } from "../services/arca/puestosDesempenados.js";
import { actividadesDeSucursalParaEmpresa, codigoDeSucursalParaEmpresa } from "../compartido/sucursalesDeEmpresa.js";
import { requirePermission } from "../middleware/permissions.js";
import { buscarCategoriaCompatPorLegacyId } from "../utils/categoriaCompat.js";
import { CAMPOS_DEL_TIPO_PARA_IMPORTES, jornadasQueFijaElTipo, sueldosConEscala } from "../services/importesDelContrato.js";
import UserProject from "../models/UserProject.js";
import { authenticateToken } from "../middleware/auth.js";
import { requireTenant } from "../middleware/tenant.js";
import { requireAnyRole } from "../middleware/requireAnyRole.js";
import { Types } from "mongoose";
import { ArcaAltasLog } from "../models/ArcaAltasLog.js";
import { aplicarLoteObrasSociales, pendientesObraSocial, LoteObrasSocialesError } from "../services/obrasSocialesLoteService.js";
import { confirmarNombresConElPadron, usuariosDeCuils, mismoNombre } from "../services/arca/nombreArca.js";
import { Area } from "../models/Area.js";
import { Shift } from "../models/Shift.js";
import { Company } from "../models/Company.js";
import { getArcaDefaults } from "../models/ArcaDefault.js";
import { ObraSocial } from "../models/ObraSocial.js";
import { ArcaSucursal } from "../models/ArcaSucursal.js";
import { createFuzzySearchRegex } from "../utils/searchHelpers.js";
/**
 * El filtro del buscador de proyectos: por NOMBRE o por CENTRO DE COSTO, en el mismo campo.
 *
 * El centro de costo se identifica por un número («720») y es lo que la gente tiene a mano cuando
 * busca un proyecto — pero vive en otra colección, así que hay que resolverlo primero: se buscan
 * los centros cuyo nombre matchee y después los proyectos que apunten a alguno de ellos.
 *
 * Se agrega el número CRUDO como id además del nombre: `metadata.centroCostoId` guarda el id del
 * catálogo, y en algunos casos ese id ES el número que la gente escribe. Buscar por las dos vías
 * cuesta una query y evita que «no aparece» dependa de cuál de los dos números conozca quien busca.
 */
async function filtroBusquedaProyecto(q) {
    const regex = { $regex: createFuzzySearchRegex(String(q)), $options: "i" };
    // Por código, por descripción y por los derivados: quien busca escribe «682» o «PEGSA», y las dos
    // cosas están en el mismo registro desde que el catálogo viene de FRAME.
    const centros = await CentroCosto.find({ $or: [{ codAuxiliar: regex }, { descAuxiliar: regex }, { name: regex }, { "data.nombre": regex }] })
        .select("idAuxiliar data.id")
        .lean();
    const ids = centros.map((c) => Number(c?.idAuxiliar ?? c?.data?.id)).filter((n) => Number.isFinite(n));
    const comoNumero = Number(String(q).trim());
    if (Number.isFinite(comoNumero) && !ids.includes(comoNumero))
        ids.push(comoNumero);
    const o = [{ name: regex }];
    if (ids.length > 0)
        o.push({ "metadata.centroCostoId": { $in: ids } });
    return { $or: o };
}
/**
 * Suma una condición al filtro sin pisar un `$or` que ya esté puesto.
 *
 * El listado por cliente YA usa `$or` para matchear por `clientId` o por `metadata.clienteId`.
 * Asignarle otro `$or` encima lo reemplazaría en silencio y el listado pasaría a devolver los
 * proyectos de todos los clientes.
 */
function sumarAlFiltro(filter, condicion) {
    if (filter.$or) {
        filter.$and = [...(filter.$and || []), { $or: filter.$or }, condicion];
        delete filter.$or;
        return;
    }
    Object.assign(filter, condicion);
}
import { ActivityLogGeneralConfig } from "../models/ActivityLogGeneralConfig.js";
import { NOVEDAD_SOLICITUD_APROBADA, nombreDePersona, notificar } from "../services/novedadesNotificaciones.js";
import { esContratoVigente, fechaISO, hoyArgentina } from "../utils/contratoVigencia.js";
import { ArcaSituacionBaja } from "../models/ArcaSituacionBaja.js";
import { motivoDeBajaParaGuardar } from "../compartido/arca/motivoBaja.js";
import { MENSAJE_SIN_VIGENTE, contratoVigenteParaAgregado, esTipoAgregado, rangoDelAgregado } from "../services/contratoAgregado.js";
import { resincronizarPorContratoSinFallar } from "../services/compensatorios/desdeNovedades.js";
import { nombreParaComparar, nombresCoinciden } from "../compartido/nombresCoinciden.js";
import { rechazoAltaArcaConContrato } from "../services/superposicion.js";
import { filaDelEquipoTrasGuardar, firmaDeAreas, rolDelEquipoTrasGuardar, tieneRol } from "../compartido/configDelEquipo.js";
import { cambiosDeAreas, fotoDeAreas, registrarCambiosDelEquipo } from "../services/historialEquipo.js";
import { contratosQueRigenDelProyecto } from "../utils/contratosQueRigen.js";
import { resolverIndiceContrato } from "../utils/identidadContrato.js";
import { anularContrato, AnulacionInvalida } from "../services/anulacionContrato.js";
import { moverRecibos, referenciasDeContrato } from "../services/referenciasContrato.js";
import { cerrarSinFirma, CierreInvalido } from "../services/cierreSinFirma.js";
import { esLapida, ultimoNoAnulado } from "../utils/anulacionContrato.js";
import { contratoQueYaTieneLaSolicitud } from "../utils/unaSolicitudUnContrato.js";
import { modalidadParaGuardar } from "../services/modalidades.js";
import { Contrato } from "../models/Contrato.js";
import { FormaPago } from "../models/FormaPago.js";
import { formasDelTipo, rechazoPorDatosBancarios } from "../compartido/formasPago.js";
import { registrarAltaDeContrato } from "../services/altaTempranaService.js";
import { arrancarDescargaConstancias, descargaConstanciasDe, pendientesDeConstancia } from "../services/arca/constanciasAltas.js";
import { cambiosAlAprobar, solicitudSegunElContrato } from "../services/revisionDeSolicitud.js";
import { validarDias } from "../compartido/diasPermitidos.js";
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
async function ensureDir(dir) {
    try {
        await fs.promises.mkdir(dir, { recursive: true });
    }
    catch (err) {
        console.error("Error creating directory:", dir, err);
        throw err;
    }
}
// Documento de "Alta" (AFIP/Servicios) de un contrato puntual: solo PDF, guardado bajo la carpeta
// del EMPLEADO dueño del contrato (req.params.userId), no del admin que sube el archivo.
const altaDocumentoStorage = multer.diskStorage({
    destination: async (req, _file, cb) => {
        try {
            const tenantId = req.tenantId || "unknown_tenant";
            const employeeUserId = req.params?.userId || "unknown_user";
            const dir = path.join(__dirname, "../../storage", tenantId, employeeUserId, "contratos");
            await ensureDir(dir);
            cb(null, dir);
        }
        catch (err) {
            console.error("Error in multer destination:", err);
            cb(err, "");
        }
    },
    filename: (_req, _file, cb) => {
        const docId = new mongoose.Types.ObjectId();
        cb(null, `alta_${docId}.pdf`);
    },
});
const uploadAltaDocumento = multer({
    storage: altaDocumentoStorage,
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
        const isPdfExt = path.extname(file.originalname).toLowerCase() === ".pdf";
        const isPdfMime = file.mimetype === "application/pdf";
        if (isPdfExt && isPdfMime)
            return cb(null, true);
        cb(new Error("Solo se permiten archivos PDF"));
    },
}).single("document");
async function resolveProjectGlobalConfig(project, tenantId) {
    if (!project)
        return;
    if (!project.activityLogConfig) {
        project.activityLogConfig = { useGlobalConfig: true };
    }
    if (project.activityLogConfig.useGlobalConfig !== false) {
        const generalConfig = await ActivityLogGeneralConfig.getOrCreateDefault(tenantId);
        project.activityLogConfig.allowedPastDays = generalConfig.allowedPastDays;
        project.activityLogConfig.allowedEditPastDays = generalConfig.allowedEditPastDays;
    }
}
async function resolveProjectsGlobalConfig(projects, tenantId) {
    if (!projects || projects.length === 0)
        return;
    const generalConfig = await ActivityLogGeneralConfig.getOrCreateDefault(tenantId);
    for (const project of projects) {
        if (!project.activityLogConfig) {
            project.activityLogConfig = { useGlobalConfig: true };
        }
        if (project.activityLogConfig.useGlobalConfig !== false) {
            project.activityLogConfig.allowedPastDays = generalConfig.allowedPastDays;
            project.activityLogConfig.allowedEditPastDays = generalConfig.allowedEditPastDays;
        }
    }
}
/**
 * EL COORDINADOR DEL PROYECTO, A NOMBRE: `metadata.responsableId` (el id de FRAME de la persona) →
 * `metadataResolutions.responsable`. En bloque, una sola consulta para toda la página.
 *
 * Lo usan el listado general Y el de un cliente: el del cliente no lo resolvía y su columna
 * «Coordinador» mostraba «ID: 27» donde el general mostraba el nombre.
 */
async function resolverResponsables(projects, tenantObjectId) {
    const ids = new Set();
    for (const p of projects)
        if (p.metadata?.responsableId)
            ids.add(Number(p.metadata.responsableId));
    if (ids.size === 0)
        return;
    const responsables = await User.find({
        tenantId: tenantObjectId,
        // Número y texto: el `metadata.id` de algunos usuarios importados quedó guardado como "27".
        "metadata.id": { $in: [...ids, ...[...ids].map(String)] },
    })
        .select("firstName lastName email metadata")
        .lean();
    const porId = new Map();
    for (const r of responsables)
        porId.set(String(r.metadata?.id), r);
    for (const p of projects) {
        const resp = p.metadata?.responsableId ? porId.get(String(p.metadata.responsableId)) : null;
        if (!resp)
            continue;
        if (!p.metadataResolutions)
            p.metadataResolutions = {};
        p.metadataResolutions.responsable = {
            _id: resp._id,
            name: `${resp.firstName || ""} ${resp.lastName || ""}`.trim() || resp.email,
            firstName: resp.firstName,
            lastName: resp.lastName,
        };
    }
}
const router = Router();
/**
 * Las sedes de un proyecto: `sedeIds` si las tiene; si no, la única de antes (`sedeId`).
 * Ver `metadata.sedeIds` en `models/Project.ts`.
 */
const sedesDelProyecto = (meta) => {
    const varias = Array.isArray(meta?.sedeIds) ? meta.sedeIds.map(Number).filter((n) => Number.isFinite(n) && n > 0) : [];
    if (varias.length > 0)
        return [...new Set(varias)];
    return Number(meta?.sedeId) > 0 ? [Number(meta.sedeId)] : [];
};
/** Lo que pide el formulario: la lista (sin repetidos) y la principal. `undefined` = no tocar. */
/**
 * `metadata.horariosPorSede` validado (04/12/2026): cada sede tiene que ser del proyecto y cada turno del
 * tenant; las filas de un mismo (sede, turno) no pueden pisarse de día. Devuelve el error para un 400, o la lista.
 */
async function horariosPorSedeValidados(tenantId, pedidos, sedes) {
    if (!pedidos || pedidos.length === 0)
        return { lista: [] };
    const ajena = pedidos.find((h) => !sedes.includes(Number(h.sedeId)));
    if (ajena)
        return { error: `El horario de un turno es de una sede que no es de este proyecto (sede ${ajena.sedeId}).` };
    const ids = [...new Set(pedidos.map((h) => String(h.shiftId)))];
    const existentes = new Set((await Shift.find({ tenantId, _id: { $in: ids } }).select("_id").lean()).map((t) => String(t._id)));
    const faltante = ids.find((id) => !existentes.has(id));
    if (faltante)
        return { error: "El horario de un turno es de un turno que no existe en este tenant." };
    // Varias filas por (sede, turno) con días distintos (divisor de turnos); no pueden nombrar el mismo día.
    const superpuestas = errorDeFilasSuperpuestas(pedidos.map((h) => ({ clave: `${h.sedeId}::${h.shiftId}`, dias: h.dias ?? undefined })));
    if (superpuestas)
        return { error: superpuestas };
    const lista = pedidos.map((h) => {
        const dias = diasDeFila(h.dias);
        return { sedeId: Number(h.sedeId), shiftId: new Types.ObjectId(String(h.shiftId)), startTime: h.startTime, endTime: h.endTime, ...(dias ? { dias } : {}) };
    });
    return { lista };
}
const sedesPedidas = (meta) => {
    if (Array.isArray(meta?.sedeIds)) {
        const ids = sedesDelProyecto({ sedeIds: meta.sedeIds });
        return { sedeIds: ids, sedeId: ids[0] };
    }
    if (meta?.sedeId !== undefined)
        return { sedeIds: meta.sedeId ? [Number(meta.sedeId)] : [], sedeId: meta.sedeId || undefined };
    return undefined;
};
/** Resuelve a nombre las sedes de varios proyectos de una: `metadataResolutions.sedes` (y `.sede`, la principal). */
async function resolverSedes(projects) {
    const todas = [...new Set(projects.flatMap((p) => sedesDelProyecto(p.metadata)))];
    if (todas.length === 0)
        return;
    const sedes = await Info.find({ type: "sede", "data.id": { $in: todas } }).lean();
    const sedeMap = new Map(sedes.map((s) => [Number(s.data.id), s]));
    for (const p of projects) {
        const resueltas = sedesDelProyecto(p.metadata).map((id) => sedeMap.get(id)).filter(Boolean);
        if (resueltas.length === 0)
            continue;
        if (!p.metadataResolutions)
            p.metadataResolutions = {};
        p.metadataResolutions.sede = resueltas[0];
        p.metadataResolutions.sedes = resueltas;
    }
}
/** La sede de una fila de área / supervisor / asignación: número positivo, o nada (= todas las sedes). */
const zSedeId = z.coerce.number().int().positive().optional().nullable().transform((v) => v ?? undefined);
const createProjectSchema = z.object({
    name: z.string().min(1),
    description: z.string().optional().nullable(),
    status: z.enum(["active", "completed", "on_hold", "archived"]).optional(),
    startDate: z
        .string()
        .optional()
        .nullable()
        .transform((s) => {
        if (!s)
            return undefined;
        const d = new Date(s);
        return isNaN(d.getTime()) ? undefined : d;
    }),
    endDate: z
        .string()
        .optional()
        .nullable()
        .transform((s) => {
        if (!s)
            return undefined;
        const d = new Date(s);
        return isNaN(d.getTime()) ? undefined : d;
    }),
    objectives: z.array(z.string()).default([]),
    targetAudience: z.string().optional().nullable(),
    /*
      El presupuesto y su valoración. `null` es un valor que se GUARDA —«le borré el presupuesto»— y es
      distinto de no mandar la clave, que es «no lo toques»: sin esa diferencia no habría forma de
      dejar un proyecto sin presupuesto una vez cargado.
    */
    presupuesto: z.number().nullable().optional(),
    presupuestoMoneda: z.string().optional(),
    margen: z.number().nullable().optional(),
    valoracionId: z.string().nullable().optional(),
    valoracionManual: z.boolean().optional(),
    /** Excepciones por rol empresa + tipo de contrato: «a este rol, con este contrato, siempre Oro». Reemplaza la lista. */
    valoracionesPorRol: z
        .array(z.object({ rolFrameId: z.coerce.number(), contratoId: z.string().nullable().optional(), valoracionId: z.string() }))
        .optional()
        .transform((v) => v === undefined ? undefined : normalizarValoracionesPorRol(v).filter((x) => Types.ObjectId.isValid(x.valoracionId) && (!x.contratoId || Types.ObjectId.isValid(x.contratoId)))),
    assignedUsers: z.array(z.string()).optional(),
    vacationConfig: z
        .object({
        useGlobalConfig: z.boolean(),
        permiteFraccionadas: z.boolean(),
        minDiasFraccion: z.number().min(1).nullable().optional(),
        diasCorridos: z.boolean().optional(),
        // Ventana anual de goce propia ("MM-DD"); sólo rige con `useGlobalConfig: false` (ver `compartido/ventanaGoce.ts`).
        ventanaGoceEnabled: z.boolean().nullable().optional(),
        ventanaGoceInicio: z.string().refine(esMesDia, "Día y mes inválidos (MM-DD)").nullable().optional(),
        ventanaGoceFin: z.string().refine(esMesDia, "Día y mes inválidos (MM-DD)").nullable().optional(),
    })
        .optional()
        .nullable(),
    externalId: z.number().optional(),
    metadata: z.object({
        responsableId: z.number({ required_error: "El responsable del proyecto es obligatorio" }),
        sedeId: z.number().optional().nullable(),
        // Varias sedes; la primera es la principal y se copia a `sedeId`.
        sedeIds: z.array(z.number()).optional().nullable(),
        // Horario de cada turno en cada sede de ESTE proyecto (override del catálogo; ver `compartido/horarioTurno.ts`).
        horariosPorSede: z
            .array(z.object({
            sedeId: z.number().int().positive(),
            shiftId: z.string().refine((v) => Types.ObjectId.isValid(v), "Turno inválido."),
            startTime: z.string().regex(HORA_HHMM, "Hora de inicio inválida (HH:mm)."),
            endTime: z.string().regex(HORA_HHMM, "Hora de fin inválida (HH:mm)."),
            dias: z.array(z.number().int().min(0).max(6)).optional().nullable(),
        }))
            .optional()
            .nullable(),
        centroCostoId: z.number().optional().nullable(),
        centroCostoEmpresaTangoId: z.number().optional().nullable(),
        clienteId: z.number().optional().nullable(),
        nombre: z.string().optional().nullable(),
        descripcion: z.string().optional().nullable(),
        fechaAlta: z.string().optional().nullable(),
        fechaInicio: z.string().optional().nullable(),
        fechaFin: z.string().optional().nullable(),
        activo: z.boolean().optional().nullable(),
    }),
    workSchedule: z.any().optional(),
    activityLogConfig: z
        .object({
        useGlobalConfig: z.boolean(),
        enableFastEntry: z.boolean().optional(),
        allowsAdditionalStaff: z.boolean().optional(),
        // Ventanas de carga y de edición: «Libre» (-1) o un entero de 1 a 365 (`compartido/diasPermitidos.ts`).
        allowedPastDays: z.number().refine((v) => validarDias(v) === null, { message: "allowedPastDays: Libre (-1) o un entero entre 1 y 365" }).optional(),
        allowedEditPastDays: z.number().refine((v) => validarDias(v) === null, { message: "allowedEditPastDays: Libre (-1) o un entero entre 1 y 365" }).optional(),
        schedule: z
            .object({
            type: z.enum(["daily", "workdays", "custom"]),
            days: z.array(z.number()),
        })
            .optional(),
    })
        .optional()
        .nullable(),
    turnos: z.array(z.string()).optional(),
    // `sedeId` opcional (área × turno × sede, ver `compartido/areaTurno.ts`). Sin declararlo acá, zod lo descartaba al guardar.
    areasConfig: z
        .array(z.object({
        areaId: z.string(),
        shiftIds: z.array(z.string()),
        sedeId: zSedeId,
    }))
        .optional(),
    coordinatorAssignments: z
        .array(z.object({
        areaId: z.string(),
        shiftId: z.string(),
        userId: z.string(),
        sedeId: zSedeId,
    }))
        .optional(),
    clientId: z.string().optional(),
    contratoEmpresas: z
        .array(z.string())
        .optional()
        .nullable()
        .transform((v) => v ?? undefined),
    releaseEmpresas: z
        .array(z.string())
        .optional()
        .nullable()
        .transform((v) => v ?? undefined),
    /* Los convenios bajo los que contrata este proyecto. Ver `models/Project.ts`. */
    convenioIds: z
        .array(z.string())
        .optional()
        .nullable()
        .transform((v) => v ?? undefined),
});
/*
  El esquema ACEPTA el área y los turnos, y no es un agregado cosmético.

  Este endpoint reemplaza `teamConfig` entero con lo que recibe, y el esquema no listaba `areaId` ni
  `areaShiftAssignments` —que el modelo sí tiene—, así que zod los descartaba en silencio: guardar la
  configuración del equipo borraba a quién estaba asignado a qué área. El wizard después leía el área
  del contrato (su respaldo) y por eso no se notaba enseguida.
*/
const updateTeamConfigSchema = z.object({
    config: z.array(z.object({
        userId: z.string(),
        canRegister: z.boolean(),
        useProjectSchedule: z.boolean().optional(),
        startTime: z.string().optional(),
        endTime: z.string().optional(),
        areaId: z.string().optional(),
        shiftId: z.string().optional(),
        areaShiftAssignments: z.array(z.object({ areaId: z.string(), shiftIds: z.array(z.string()), sedeId: zSedeId })).optional(),
    })),
});
/** Las áreas y turnos de UN miembro. Ver el endpoint de más abajo. */
const asignarAreasSchema = z.object({
    areaShiftAssignments: z.array(z.object({ areaId: z.string(), shiftIds: z.array(z.string()), sedeId: zSedeId })),
});
// GET /projects
router.get("/projects", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const { q } = req.query;
        const page = Number(req.query.page ?? 1);
        let limit = Number(req.query.limit ?? 50);
        if (limit > 100)
            limit = 100; // Cap limit to 100 to prevent OOM/Timeouts
        const filter = {
            tenantId: req.tenantObjectId,
        };
        if (q) {
            sumarAlFiltro(filter, await filtroBusquedaProyecto(String(q)));
        }
        const userRoles = (req.user?.roles || []).map((r) => r.toString().toLowerCase());
        const primaryRole = req.user?.primaryRole?.toLowerCase();
        const isAdmin = userRoles.includes("admin") || userRoles.includes("superadmin") || primaryRole === "admin" || primaryRole === "superadmin";
        if (!isAdmin) {
            // Lo asignado MÁS los proyectos que la persona tiene a cargo como Responsable de Proyecto
            // (ver `alcanceDeResponsable`). `sumarAlFiltro` se encarga de no pisar un `$or` que ya venga
            // de la búsqueda por texto.
            const { proyectos } = await alcanceDeResponsable(req.tenantObjectId, req.user.userId);
            if (proyectos.length > 0)
                sumarAlFiltro(filter, { $or: [{ assignedUsers: new Types.ObjectId(req.user.userId) }, { _id: { $in: proyectos } }] });
            else
                filter.assignedUsers = new Types.ObjectId(req.user.userId);
        }
        console.log(`[PROJECTS] List for tenant ${req.tenantId}, isAdmin=${isAdmin}, limit=${limit}`);
        /*
          MODO SELECTOR (`?slim=true`): sólo lo que hace falta para elegir un proyecto de una lista.
    
          El listado normal trae siete populate anidados —áreas, turnos, coordinadores— y después resuelve
          sede, centro de costo y responsable en bloque. Todo eso lo necesita la grilla de Proyectos; una
          lista para elegir uno no necesita nada de eso, y pagarlo igual es lo que hacía que el selector
          del móvil tardara. Medido contra la base: 1451 ms y 84 KB el listado completo, 142 ms y 5 KB este.
    
          Devuelve la misma forma (`{ projects, pagination }`) y respeta el mismo filtro de visibilidad,
          así que quien pida `slim` ve exactamente los mismos proyectos que vería sin pedirlo.
        */
        if (req.query.slim === "true") {
            const proyectos = await Project.find(filter)
                // `metadata.responsableId`: la solicitud del móvil deja elegir TODAS las áreas y turnos al coordinador del proyecto.
                // `valoracionId`/`valoracionManual`: la solicitud del móvil FILTRA las categorías por la valoración del
                // proyecto y muestra su tag. Sin estos dos campos ese filtro no se aplicaba nunca —se ofrecían todas las
                // categorías, de cualquier nivel— y el tag decía «sin valorar» en un proyecto que sí lo estaba.
                // `metadata.centroCosto*`: la solicitud muestra el centro de costo de cada proyecto al elegirlo (19/10/2026).
                .select("name status clientId contratoEmpresas convenioIds coordinatorAssignments metadata.responsableId metadata.sedeId metadata.sedeIds metadata.horariosPorSede metadata.centroCostoId metadata.centroCostoEmpresaTangoId valoracionId valoracionManual valoracionesPorRol")
                .populate("clientId", "name")
                .populate("coordinatorAssignments.areaId", "name")
                .populate("coordinatorAssignments.shiftId", "name startTime endTime order days sedeIds horariosPorSede")
                .sort({ name: 1 })
                .lean();
            /*
              De `coordinatorAssignments` van SÓLO las de quien pregunta.
      
              El que usa esto es la solicitud de contratación del móvil, que necesita saber qué área y turno
              coordina la persona en ese proyecto para dejarlos puestos en el alta. Las de los demás no las
              necesita, y mandarlas sería contarle a cualquier coordinador cómo está repartido el proyecto
              entero. La lista completa sigue viniendo en el listado normal, que es el que usa el escritorio.
            */
            const yo = String(req.user.userId);
            for (const p of proyectos) {
                p.coordinatorAssignments = (p.coordinatorAssignments || []).filter((a) => String(typeof a.userId === "object" ? a.userId?._id : a.userId) === yo);
            }
            // El centro de costo, resuelto como en el listado normal: una consulta para todos.
            await resolverCentroCostoDeProyectos(proyectos);
            res.json({
                projects: proyectos,
                pagination: { page: 1, limit: proyectos.length, total: proyectos.length, pages: 1 },
            });
            return;
        }
        const skip = (page - 1) * limit;
        const [projects, total] = await Promise.all([
            Project.find(filter)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .populate("clientId", "name")
                .populate("turnos", "name")
                .populate("areasConfig.areaId", "name")
                .populate("areasConfig.shiftIds", "name order startTime endTime days sedeIds horariosPorSede")
                .populate("coordinatorAssignments.areaId", "name")
                .populate("coordinatorAssignments.shiftId", "name order startTime endTime days sedeIds horariosPorSede")
                .populate("coordinatorAssignments.userId", "firstName lastName email")
                .select("-objectives -workSchedule -teamConfig") // Exclude heavy/unused fields in list
                .lean(),
            Project.countDocuments(filter),
        ]);
        // 2. Resolver clientes para proyectos que no tienen clientId pero sí metadata.clienteId
        const projectsToResolve = projects.filter((p) => !p.clientId && p.metadata?.clienteId);
        if (projectsToResolve.length > 0) {
            const externalIds = [...new Set(projectsToResolve.map((p) => String(p.metadata.clienteId)))];
            const clients = await Client.find({
                tenantId: req.tenantObjectId,
                externalId: { $in: externalIds },
            })
                .select("name externalId")
                .lean();
            const clientMap = new Map();
            clients.forEach((c) => clientMap.set(String(c.externalId), c));
            projects.forEach((p) => {
                if (!p.clientId && p.metadata?.clienteId) {
                    const client = clientMap.get(String(p.metadata.clienteId));
                    if (client) {
                        p.clientId = {
                            _id: client._id,
                            name: client.name,
                        };
                    }
                }
            });
        }
        // 3. BULK METADATA RESOLUTION (Sedes)
        await resolverSedes(projects);
        await resolverCentroCostoDeProyectos(projects);
        // 4. El coordinador del proyecto, a nombre (ver `resolverResponsables`).
        await resolverResponsables(projects, req.tenantObjectId);
        // 5. BULK PEOPLE COUNT (cantidad de personas asignadas al proyecto)
        // Se cuenta desde la colección users_&_projects (UserProject), fuente autoritativa.
        const projectIdsForCount = projects.map((p) => p._id);
        if (projectIdsForCount.length > 0) {
            const counts = await UserProject.aggregate([
                { $match: { projectId: { $in: projectIdsForCount } } },
                { $group: { _id: "$projectId", count: { $sum: 1 } } },
            ]);
            const countMap = new Map();
            counts.forEach((c) => countMap.set(String(c._id), c.count));
            projects.forEach((p) => {
                p.metadataUserCount = countMap.get(String(p._id)) || 0;
            });
        }
        console.log(`[PROJECTS] Found ${projects.length} projects for filter`);
        await resolveProjectsGlobalConfig(projects, req.tenantObjectId);
        res.json({
            projects,
            pagination: {
                page,
                limit,
                total,
                pages: Math.ceil(total / limit),
            },
        });
    }
    catch (error) {
        console.error("Get all projects error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// GET /miniprojects - Get minimal project info by IDs (for mobile/dropdowns)
router.get("/miniprojects", requireTenant, authenticateToken, async (req, res) => {
    try {
        const { ids } = req.query;
        if (!ids)
            return res.json([]);
        const idList = String(ids)
            .split(",")
            .filter((id) => Types.ObjectId.isValid(id));
        if (idList.length === 0)
            return res.json([]);
        const projects = await Project.find({
            _id: { $in: idList },
            tenantId: req.tenantObjectId,
        })
            .select("name status clientId metadata")
            .populate("clientId", "name")
            .lean();
        // Resolver clientes por metadata si es necesario
        const projectsWithMetadata = projects.filter((p) => !p.clientId && p.metadata?.clienteId);
        if (projectsWithMetadata.length > 0) {
            const externalIds = [...new Set(projectsWithMetadata.map((p) => String(p.metadata.clienteId)))];
            const clients = await Client.find({
                tenantId: req.tenantObjectId,
                externalId: { $in: externalIds },
            })
                .select("name externalId")
                .lean();
            const clientMap = new Map();
            clients.forEach((c) => clientMap.set(String(c.externalId), c));
            projects.forEach((p) => {
                if (!p.clientId && p.metadata?.clienteId) {
                    const client = clientMap.get(String(p.metadata.clienteId));
                    if (client) {
                        p.clientId = {
                            _id: client._id,
                            name: client.name,
                        };
                    }
                }
            });
        }
        await resolveProjectsGlobalConfig(projects, req.tenantObjectId);
        res.json(projects);
    }
    catch (error) {
        console.error("Get miniprojects error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// GET /clients/:clientId/projects/count
router.get("/clients/:clientId/projects/count", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const { clientId } = req.params;
        console.log(`[PROJECTS] Count for clientId: ${clientId}, tenant: ${req.tenantId}`);
        // Cast explícito a ObjectId
        let clientObjectId;
        try {
            clientObjectId = new Types.ObjectId(clientId);
        }
        catch (err) {
            console.error(`[PROJECTS] Invalid clientId: ${clientId}`);
            return res.status(400).json({ error: "clientId inválido" });
        }
        // Get the client to find its externalId
        const client = await Client.findOne({
            _id: clientObjectId,
            tenantId: req.tenantObjectId,
        });
        if (!client) {
            console.warn(`[PROJECTS] Client not found: ${clientId}`);
            return res.status(404).json({ error: "Client not found" });
        }
        const externalId = client.externalId;
        const externalIdNum = externalId ? Number(externalId) : null;
        // Build filter to search by clientId OR by metadata.clienteId (using externalId)
        const filter = {
            tenantId: req.tenantObjectId,
        };
        if (externalIdNum !== null && !isNaN(externalIdNum)) {
            filter.$or = [{ clientId: clientObjectId }, { "metadata.clienteId": externalIdNum }];
        }
        else {
            filter.clientId = clientObjectId;
        }
        console.log(`[PROJECTS] Count filter: ${JSON.stringify(filter)}`);
        const count = await Project.countDocuments(filter);
        console.log(`[PROJECTS] Count result: ${count}`);
        res.json({ count });
    }
    catch (error) {
        console.error("Get projects count error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// GET /clients/:clientId/projects
router.get("/clients/:clientId/projects", requireTenant, authenticateToken, requireAnyRole, // ⬅️ única restricción: debe tener algún rol (sin importar el nombre)
async (req, res) => {
    try {
        const { q } = req.query;
        const page = Number(req.query.page ?? 1);
        let limit = Number(req.query.limit ?? 50);
        if (limit > 100)
            limit = 100; // Cap limit to 100 to prevent server colapse
        const { clientId } = req.params;
        // Cast explícito a ObjectId
        let clientObjectId;
        try {
            clientObjectId = new Types.ObjectId(clientId);
        }
        catch {
            return res.status(400).json({ error: "clientId inválido" });
        }
        // 1. Obtener el cliente para conocer su externalId
        const client = await Client.findOne({
            _id: clientObjectId,
            tenantId: req.tenantObjectId,
        });
        if (!client) {
            return res.status(404).json({ error: "Client not found" });
        }
        const externalId = client.externalId;
        const externalIdNum = externalId ? Number(externalId) : null;
        const filter = {
            tenantId: req.tenantObjectId,
        };
        // Si tiene externalId, buscamos por _id O por externalId en metadata
        if (externalIdNum !== null && !isNaN(externalIdNum)) {
            filter.$or = [{ clientId: clientObjectId }, { "metadata.clienteId": externalIdNum }];
        }
        else {
            filter.clientId = clientObjectId;
        }
        if (q) {
            sumarAlFiltro(filter, await filtroBusquedaProyecto(String(q)));
        }
        const userRoles = (req.user?.roles || []).map((r) => r.toString().toLowerCase());
        const primaryRole = req.user?.primaryRole?.toLowerCase();
        const isAdmin = userRoles.includes("admin") || userRoles.includes("superadmin") || primaryRole === "admin" || primaryRole === "superadmin";
        if (!isAdmin) {
            const { proyectos } = await alcanceDeResponsable(req.tenantObjectId, req.user.userId);
            if (proyectos.length > 0)
                sumarAlFiltro(filter, { $or: [{ assignedUsers: new Types.ObjectId(req.user.userId) }, { _id: { $in: proyectos } }] });
            else
                filter.assignedUsers = new Types.ObjectId(req.user.userId);
        }
        console.log(`[PROJECTS] List for client ${clientId} (externalId: ${externalId}), tenant ${req.tenantId}, isAdmin=${isAdmin}, limit=${limit}`);
        const skip = (page - 1) * limit;
        const [projects, total] = await Promise.all([
            Project.find(filter)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .populate("clientId", "name")
                .populate("turnos", "name")
                .populate("areasConfig.areaId", "name")
                .populate("areasConfig.shiftIds", "name order startTime endTime days sedeIds horariosPorSede")
                .select("-objectives -workSchedule -teamConfig")
                .lean(),
            Project.countDocuments(filter),
        ]);
        // Sedes a nombre (todas, y la principal)
        await resolverSedes(projects);
        // El centro de costo, con el mismo criterio que el listado general (ver el helper).
        await resolverCentroCostoDeProyectos(projects);
        // El coordinador a nombre, como en el listado general.
        await resolverResponsables(projects, req.tenantObjectId);
        // Bulk People Count (cantidad de personas asignadas al proyecto)
        const projectIdsForCount = projects.map((p) => p._id);
        if (projectIdsForCount.length > 0) {
            const counts = await UserProject.aggregate([
                { $match: { projectId: { $in: projectIdsForCount } } },
                { $group: { _id: "$projectId", count: { $sum: 1 } } },
            ]);
            const countMap = new Map();
            counts.forEach((c) => countMap.set(String(c._id), c.count));
            projects.forEach((p) => {
                p.metadataUserCount = countMap.get(String(p._id)) || 0;
            });
        }
        await resolveProjectsGlobalConfig(projects, req.tenantObjectId);
        res.json({
            projects,
            pagination: {
                page,
                limit,
                total,
                pages: Math.ceil(total / limit),
            },
        });
    }
    catch (error) {
        console.error("Get client projects error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// POST /clients/:clientId/projects
router.post("/clients/:clientId/projects", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const data = createProjectSchema.parse(req.body);
        const { clientId } = req.params;
        // Cast explícito a ObjectId para la búsqueda
        let clientObjectId;
        try {
            clientObjectId = new Types.ObjectId(clientId);
        }
        catch {
            return res.status(400).json({ error: "clientId inválido" });
        }
        // Verificar que el cliente existe
        const client = await Client.findOne({
            _id: clientObjectId,
            tenantId: req.tenantObjectId,
        });
        if (!client) {
            res.status(404).json({ error: "Client not found" });
            return;
        }
        /*
          EL PRIMER MIEMBRO ES EL COORDINADOR DEL PROYECTO, no quien está creando el proyecto. Antes se
          agregaba al usuario de la sesión (un admin cargando proyectos quedaba como miembro de todos) y el
          coordinador elegido en el formulario quedaba afuera del equipo. `metadata.responsableId` es su id
          de FRAME (`metadata.id` del usuario): se busca y pasa a ser el único miembro inicial.
        */
        const coordinador = await User.findOne({ tenantId: req.tenantObjectId, "metadata.id": Number(data.metadata?.responsableId) }).select("_id").lean();
        if (!coordinador) {
            res.status(400).json({ error: "El coordinador elegido no existe en el sistema." });
            return;
        }
        const project = new Project({
            ...data,
            tenantId: req.tenantObjectId,
            clientId: clientObjectId,
            createdBy: req.user.userId,
            assignedUsers: [coordinador._id],
        });
        /*
          LA VALORACIÓN CON LA QUE NACE.
    
          Elegida en el formulario → queda FIJADA a mano: es alguien diciendo cuál quiere, y un margen
          cargado después no la tiene que mover. Si no, automática: la del margen y, sin margen —lo normal
          en un alta—, la POR DEFECTO del tenant, que es para lo que existe esa marca.
        */
        if (data.valoracionId) {
            project.valoracionManual = true;
        }
        else {
            project.valoracionId = (await valoracionParaMargen(req.tenantObjectId, data.margen));
            project.valoracionManual = false;
        }
        // Ensure metadata is populated correctly as requested
        const now = new Date();
        project.metadata = {
            ...(data.metadata || {}),
            id: data.externalId || project.externalId,
            nombre: project.name,
            descripcion: project.description || "",
            clienteId: client.externalId ? Number(client.externalId) : undefined,
            fechaAlta: project.metadata?.fechaAlta || now.toISOString(),
            fechaInicio: project.startDate ? project.startDate.toISOString() : "",
            fechaFin: project.endDate ? project.endDate.toISOString() : "",
            activo: project.status === "active",
            responsableId: data.metadata?.responsableId,
            // Varias sedes; la principal (la primera) también en `sedeId`.
            sedeId: sedesPedidas(data.metadata)?.sedeId,
            sedeIds: sedesPedidas(data.metadata)?.sedeIds,
            centroCostoId: data.metadata?.centroCostoId,
            horariosPorSede: undefined,
        };
        {
            const r = await horariosPorSedeValidados(req.tenantObjectId, data.metadata?.horariosPorSede, sedesPedidas(data.metadata)?.sedeIds || []);
            if ("error" in r)
                return res.status(400).json({ error: r.error });
            if (r.lista.length)
                project.metadata.horariosPorSede = r.lista;
        }
        await project.save();
        // Actualizar el cliente para incluir el proyecto
        await Client.findByIdAndUpdate(clientObjectId, { $push: { proyectos: project._id } });
        // El coordinador (único miembro inicial) pasa a tener el proyecto entre los suyos.
        await User.updateOne({ _id: coordinador._id }, { $addToSet: { projectIds: project._id } });
        const projectObj = project.toObject();
        await resolveProjectGlobalConfig(projectObj, req.tenantObjectId);
        res.status(201).json(projectObj);
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            return res.status(400).json({ error: "Invalid data", details: error.errors });
        }
        if (error.code === 11000) {
            return res.status(409).json({ error: "Ya existe un proyecto con este nombre para este cliente" });
        }
        console.error("Create project error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// GET /projects/count - Contar proyectos
/*
  GET /projects/mis-areas-turnos — ¿tengo dónde cargar novedades?

  «Cargar novedades» es un permiso; TENER ÁREAS Y TURNOS A CARGO es otra cosa, y sin eso la pantalla
  de novedades no tiene de quién hablar: se abre vacía, con un «+» que no lleva a ningún lado. La app
  usa esto para no ofrecer esa pestaña a quien no tiene nada que reportar.

  SE CUENTAN LAS COMBINACIONES ÁREA × TURNO, no los proyectos, con el mismo criterio que «Mis
  equipos»: quien SUPERVISA un proyecto (`metadata.responsableId`) responde por todas las del
  proyecto; quien COORDINA responde por las suyas (`coordinatorAssignments`).

  Devuelve un número y nada más. La pregunta se podría contestar bajando los proyectos con sus
  asignaciones —es lo que hace «Mis equipos»— pero eso es el listado pesado entero para decidir si se
  dibuja una pestaña. Las dos consultas de abajo van por índices que ya existen.
*/
router.get("/projects/mis-areas-turnos", requireTenant, authenticateToken, async (req, res) => {
    try {
        const yo = await User.findById(req.user.userId).select("metadata.id").lean();
        const idFrame = Number(yo?.metadata?.id);
        const condiciones = [{ "coordinatorAssignments.userId": new Types.ObjectId(req.user.userId) }];
        // Sin id de FRAME no hay con qué matchear `responsableId`: se pregunta sólo por lo que coordina.
        if (Number.isFinite(idFrame))
            condiciones.push({ "metadata.responsableId": idFrame });
        const proyectos = await Project.find({ tenantId: req.tenantObjectId, $or: condiciones })
            .select("name metadata.responsableId areasConfig coordinatorAssignments")
            .lean();
        let combinaciones = 0;
        // 18/12/2026: ¿es responsable («Coordinador del proyecto» en pantalla) de alguno? Si no, en Novedades es supervisor:
        // ve «Mis novedades» y su propio Cumplimiento, sin «Las que superviso».
        let responsable = false;
        const proyectosConAlgo = [];
        for (const p of proyectos) {
            const supervisa = Number.isFinite(idFrame) && p.metadata?.responsableId != null && Number(p.metadata.responsableId) === idFrame;
            if (supervisa)
                responsable = true;
            const propias = supervisa
                ? (p.areasConfig || []).reduce((n, ac) => n + (ac.shiftIds || []).length, 0)
                : (p.coordinatorAssignments || []).filter((a) => String(a?.userId?._id || a?.userId || "") === String(req.user.userId) && a?.areaId && a?.shiftId).length;
            if (propias > 0) {
                combinaciones += propias;
                proyectosConAlgo.push({ _id: String(p._id), name: p.name || "" });
            }
        }
        res.json({ combinaciones, proyectos: proyectosConAlgo, responsable });
    }
    catch (error) {
        console.error("Get mis areas y turnos error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
router.get("/projects/count", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const filter = { tenantId: req.tenantObjectId };
        const userRoles = (req.user?.roles || []).map((r) => r.toLowerCase());
        const isAdmin = userRoles.includes("admin") || userRoles.includes("superadmin");
        if (!isAdmin) {
            const { proyectos } = await alcanceDeResponsable(req.tenantObjectId, req.user.userId);
            if (proyectos.length > 0)
                filter.$or = [{ assignedUsers: req.user.userId }, { _id: { $in: proyectos } }];
            else
                filter.assignedUsers = req.user.userId;
        }
        const count = await Project.countDocuments(filter);
        res.json({ count });
    }
    catch (error) {
        console.error("Count projects error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// GET /projects/:projectId
/*
  GET /projects/asignaciones-de-equipo?projectIds=a,b,c
  EL ÁREA Y TURNO DE CADA MIEMBRO SEGÚN EL EQUIPO (`teamConfig`), y nada más.

  Es lo que muestra Gestionar Equipo —y lo que se edita en «Configurar miembro»—. El reporte de
  Novedades lo leía de los contratos y de los partes, y no coincidía: AXEL ANDRES EANDI figuraba en
  Libertador cuando el equipo lo tiene en Técnica (16/10/2026). El listado de proyectos excluye
  `teamConfig` por pesado; acá viaja sólo `userId` y `areaShiftAssignments`.

  Respuesta: { [projectId]: { [userId]: [{ areaId, shiftIds }] } }.
*/
router.get("/projects/asignaciones-de-equipo", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const ids = String(req.query.projectIds || "")
            .split(",")
            .map((x) => x.trim())
            .filter((x) => Types.ObjectId.isValid(x));
        if (ids.length === 0) {
            res.json({});
            return;
        }
        const proyectos = await Project.find({ tenantId: req.tenantObjectId, _id: { $in: ids.map((x) => new Types.ObjectId(x)) } })
            .select("teamConfig.userId teamConfig.areaShiftAssignments")
            .lean();
        // El área de cada uno, del contrato que rige (12/11/2026).
        const equipos = await Promise.all(proyectos.map((p) => equipoSegunContratos(String(p._id), p.teamConfig)));
        const out = {};
        for (const [i, p] of proyectos.entries()) {
            const porUsuario = {};
            for (const c of equipos[i]) {
                const asignaciones = (c.areaShiftAssignments || [])
                    .map((a) => ({ areaId: String(a?.areaId?._id || a?.areaId || ""), shiftIds: (a?.shiftIds || []).map((sh) => String(sh?._id || sh)).filter(Boolean) }))
                    .filter((a) => a.areaId);
                if (c.userId && asignaciones.length > 0)
                    porUsuario[String(c.userId)] = asignaciones;
            }
            out[String(p._id)] = porUsuario;
        }
        res.json(out);
    }
    catch (error) {
        console.error("Get asignaciones de equipo error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
router.get("/projects/:projectId", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        // Si además querés pertenencia/ACL finas, podrías mantener canViewDocument aquí.
        // Como pediste eliminar filtros por nombre de rol, lo saco.
        const { projectId } = req.params;
        const filter = {
            _id: projectId,
            tenantId: req.tenantObjectId,
        };
        const userRoles = (req.user?.roles || []).map((r) => r.toLowerCase());
        const isAdmin = userRoles.includes("admin") || userRoles.includes("superadmin");
        if (!isAdmin) {
            const { proyectos } = await alcanceDeResponsable(req.tenantObjectId, req.user.userId);
            if (proyectos.length > 0)
                filter.$or = [{ assignedUsers: req.user.userId }, { _id: { $in: proyectos } }];
            else
                filter.assignedUsers = req.user.userId;
        }
        /**
         * `?team=ids` devuelve `assignedUsers` como ids pelados, sin poblar.
         *
         * Poblar el equipo es lo caro de este endpoint y la mayoría de las pantallas no lo necesita:
         * el panel web solo muestra el CONTADOR de personas (Detalle) o mapea la lista a `_id` para
         * saber a quién no ofrecer al agregar (Equipo, que además carga el equipo real por su endpoint
         * paginado). El móvil sí necesita los datos —usa `assignedUsers` como fallback cuando el
         * coordinador recibe 403 en `/users`— así que el default sigue siendo poblado.
         */
        const soloIdsDeEquipo = String(req.query.team || "") === "ids";
        const query = Project.findOne(filter)
            .populate("clientId", "name email")
            .populate("turnos")
            .populate("areasConfig.areaId")
            .populate("areasConfig.shiftIds")
            .populate("coordinatorAssignments.areaId")
            .populate("coordinatorAssignments.shiftId")
            // Los campos que el móvil usa para matchear al coordinador (`_id`, `metadata.id`, email o
            // nombre). Antes venía el usuario ENTERO, con todo su `metadata`, por cada asignación.
            .populate("coordinatorAssignments.userId", "firstName lastName name email metadata.id");
        if (!soloIdsDeEquipo) {
            query.populate({
                path: "assignedUsers",
                select: "firstName lastName email metadata roles",
                populate: [{ path: "roles", select: "name permissions" }],
            });
        }
        const project = await query.lean();
        if (!project) {
            res.status(404).json({ error: "Project not found" });
            return;
        }
        /**
         * EL VÍNCULO DE CADA MIEMBRO, SOLO EL DE ESTE PROYECTO.
         *
         * `user.metadata.projects` son refs a UserProject: UNO POR CADA PROYECTO en el que la persona
         * estuvo alguna vez, con todo su historial de contratos adentro. Poblarlo anidado bajo
         * `assignedUsers` traía, para un proyecto de N personas, N × (proyectos de cada una) documentos
         * completos — decenas de MB y timeouts de más de 60 s en proyectos grandes.
         *
         * Acá se reemplaza por una sola consulta indexada (`{projectId, userId}`) que trae exactamente
         * un documento por miembro: el de ESTE proyecto. Es lo único que los consumidores buscan
         * (siempre hacen `projects.find(p => p.projectId === projectId)`).
         */
        if (!soloIdsDeEquipo) {
            const miembros = (project.assignedUsers || []).filter((u) => u && typeof u === "object");
            if (miembros.length > 0) {
                // Sólo los campos de contrato que lee el móvil (vigencia, horario y área/turno), los mismos que
                // manda `/users/directory`: el vínculo entero de 254 personas eran 5,5 MB y ~56 s, y la
                // llamada se cortaba por timeout. El historial completo sigue en `/users/:id`.
                const vinculos = await UserProject.find({
                    projectId: project._id,
                    userId: { $in: miembros.map((u) => u._id) },
                })
                    .select("projectId userId areaId nombre_proyecto nombre_rol_frame contracts.fecha_alta_contrato contracts.fecha_baja_contrato contracts.fecha_carga contracts.hora_inicio contracts.hora_fin contracts.areaId contracts.shiftId contracts.areaShiftAssignments contracts.estadoContrato")
                    .lean();
                const porUsuario = new Map(vinculos.map((v) => [String(v.userId), v]));
                for (const miembro of miembros) {
                    const vinculo = porUsuario.get(String(miembro._id));
                    miembro.metadata = { ...(miembro.metadata || {}), projects: vinculo ? [vinculo] : [] };
                }
            }
        }
        // --- Resolución de Metadata ---
        // Son búsquedas independientes entre sí: van en paralelo, no encadenadas.
        if (project.metadata) {
            const { responsableId, clienteId, centroCostoId } = project.metadata;
            const externalProjId = project.metadata.id || project.externalId;
            const [responsable, cliente, sedes, centroCosto, userCount] = await Promise.all([
                responsableId
                    ? User.findOne({ tenantId: req.tenantObjectId, "metadata.id": { $in: [Number(responsableId), String(responsableId)] } })
                        .select("firstName lastName email")
                        .lean()
                    : null,
                clienteId
                    ? Client.findOne({
                        tenantId: req.tenantObjectId,
                        $or: [{ externalId: String(clienteId) }, { "metadata.clienteId": clienteId }],
                    })
                        .select("name email externalId")
                        .lean()
                    : null,
                sedesDelProyecto(project.metadata).length > 0 ? Info.find({ type: "sede", "data.id": { $in: sedesDelProyecto(project.metadata) } }).lean() : [],
                // Sólo el catálogo del ABM, por la misma razón que el listado: ver el comentario de arriba.
                /*
                  Primero la fila de la empresa que guardó el proyecto: el mismo id es otro código en cada
                  empresa de Tango (ver `metadata.centroCostoEmpresaTangoId`). Sin empresa, el primero que haya.
                */
                centroCostoId
                    ? (async () => {
                        const porEmpresa = project.metadata.centroCostoEmpresaTangoId
                            ? await CentroCosto.findOne({ empresaTangoId: project.metadata.centroCostoEmpresaTangoId, $or: [{ idAuxiliar: centroCostoId }, { "data.id": centroCostoId }] }).lean()
                            : null;
                        return porEmpresa || (await CentroCosto.findOne({ $or: [{ idAuxiliar: centroCostoId }, { "data.id": centroCostoId }] }).lean());
                    })()
                    : null,
                // Contar personas desde la colección users_&_projects
                externalProjId ? UserProject.countDocuments({ externalProjectId: externalProjId }) : null,
            ]);
            const resolutions = {};
            if (responsable)
                resolutions.responsable = responsable;
            if (cliente)
                resolutions.cliente = cliente;
            // En el orden del proyecto: la primera es la principal.
            const sedesResueltas = sedesDelProyecto(project.metadata)
                .map((id) => sedes.find((s) => Number(s.data?.id) === id))
                .filter(Boolean);
            if (sedesResueltas.length > 0) {
                resolutions.sede = sedesResueltas[0];
                resolutions.sedes = sedesResueltas;
            }
            if (centroCosto)
                resolutions.centroCosto = centroCosto;
            project.metadataResolutions = resolutions;
            // Fallback para clientId si no existe en el nivel superior
            if (!project.clientId && resolutions.cliente) {
                project.clientId = resolutions.cliente;
            }
            if (userCount !== null)
                project.metadataUserCount = userCount;
        }
        await resolveProjectGlobalConfig(project, req.tenantObjectId);
        // El área y turno de cada miembro, del contrato que rige (ver `services/equipoSegunContratos.ts`).
        project.teamConfig = await equipoSegunContratos(String(project._id), project.teamConfig);
        res.json(project);
    }
    catch (error) {
        console.error("Get project error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// Área/turno de un miembro en el proyecto: ver `utils/areaTurno.ts` (la comparte el plan de vacaciones).
// GET /projects/:projectId/area-shift-counts
// Cuántas personas del equipo pertenecen a cada combinación exacta de área + turno.
// Solo cuentan los miembros ACTIVOS con su último contrato VIGENTE (sin fecha de baja o con
// baja de hoy en adelante). Se calcula en el server porque el listado del equipo está paginado:
// el front solo tiene la página cargada y contaría de menos. Misma precedencia que usa la UI
// para el área/turno de cada miembro: `project.teamConfig` y, si ahí no está, su último contrato.
router.get("/projects/:projectId/area-shift-counts", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const { projectId } = req.params;
        const project = await Project.findOne({ _id: projectId, tenantId: req.tenantObjectId }).select("teamConfig areasConfig metadata.sedeIds metadata.sedeId").lean();
        if (!project) {
            res.status(404).json({ error: "Project not found" });
            return;
        }
        const hoy = hoyArgentina();
        // Con `tenantId` el filtro usa el índice {tenantId, projectIds}; sin él recorría todos los usuarios.
        // Los contratos no se traen: la base devuelve sólo el que rige de cada uno.
        const [members, contratoDe] = await Promise.all([User.find({ tenantId: req.tenantObjectId, projectIds: projectId }).select("_id metadata.activo").lean(), contratosQueRigenDelProyecto(projectId, hoy)]);
        const configByUser = new Map(superponerContratos(project.teamConfig, contratoDe).map((c) => [String(c.userId), c]));
        const counts = {};
        // Ids por combinación: el front los usa para el total del área sin contar dos veces a quien
        // está en más de un turno de esa misma área.
        const userIds = {};
        for (const member of members) {
            if (member.metadata?.activo !== true)
                continue;
            // Contrato que representa su situación actual (ver `contratosQueRigenDelProyecto`).
            const contratoActivo = contratoDe.get(String(member._id));
            if (!contratoActivo || !esContratoVigente(contratoActivo, hoy))
                continue;
            // El equipo es la verdad (30/10/2026): una fila vacía es «sin área». El contrato sólo para quien no tiene fila.
            const fila = configByUser.get(String(member._id));
            const assignments = fila ? fila.areaShiftAssignments || [] : contratoActivo.areaShiftAssignments || [];
            // Un miembro cuenta UNA vez por combinación, aunque la tenga repetida en sus asignaciones. Con la fila
            // (sede) donde está, explícita: quien «falta elegir sede» no suma en ninguna (ver `sedeEnArea`).
            for (const key of claveAreaTurnoDelMiembro(assignments, { areasConfig: project.areasConfig, sedePrincipal: sedePrincipalDe(project.metadata) })) {
                counts[key] = (counts[key] || 0) + 1;
                (userIds[key] = userIds[key] || []).push(String(member._id));
            }
        }
        res.json({ counts, userIds });
    }
    catch (error) {
        console.error("Get area/shift counts error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// GET /projects/:projectId/area-shift-members?areaId=&shiftId=
// Detalle de las personas asignadas a un área + turno: estado del usuario, estado y fechas del
// contrato. Sin `shiftId` devuelve TODA el área, sumando sus horarios (cada persona una sola vez,
// con la lista de turnos que tiene ahí). `cuenta` marca a los que suman en el número de la columna
// Área/Turno Coordinada (activos con contrato vigente); los demás se devuelven igual para poder
// mostrarlos aparte y explicar la diferencia.
router.get("/projects/:projectId/area-shift-members", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const { projectId } = req.params;
        const { areaId, shiftId, shiftIds } = req.query;
        // La sede de la fila (área × turno × sede, ver `compartido/areaTurno.ts`). Sin sede = la fila sin sede.
        const sedePedida = sedeDe(req.query.sedeId);
        // `todos=true`: el estado de TODO el equipo, tenga área o no. Lo usa la Jerarquía para explicar
        // por qué alguien figura «sin área asignada» (sin contrato vigente, inactivo...).
        const todos = req.query.todos === "true";
        if (!areaId && !todos) {
            res.status(400).json({ error: "areaId es obligatorio" });
            return;
        }
        // Turnos a incluir: uno puntual (`shiftId`), varios (`shiftIds`, los que coordina esa persona)
        // o, si no viene ninguno, todos los del área.
        const turnosPedidos = shiftIds
            ? String(shiftIds)
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)
            : shiftId
                ? [String(shiftId)]
                : [];
        const project = await Project.findOne({ _id: projectId, tenantId: req.tenantObjectId }).select("teamConfig areasConfig metadata.sedeIds metadata.sedeId").lean();
        if (!project) {
            res.status(404).json({ error: "Project not found" });
            return;
        }
        const hoy = hoyArgentina();
        // Igual que `area-shift-counts`: usuarios por índice y sólo el contrato que rige de cada uno.
        const [members, contratoDe] = await Promise.all([
            User.find({ tenantId: req.tenantObjectId, projectIds: projectId }).select("_id firstName lastName email metadata.activo").lean(),
            // El horario y los días los muestra Equipos en cada persona: sin pedirlos acá llegaban vacíos y la app decía «Sin horario en el contrato» (03/12/2026).
            contratosQueRigenDelProyecto(String(projectId), hoy, ["hora_inicio", "hora_fin", "dias_semana"]),
        ]);
        const configByUser = new Map(superponerContratos(project.teamConfig, contratoDe).map((c) => [String(c.userId), c]));
        const rows = [];
        for (const member of members) {
            const contratoActivo = contratoDe.get(String(member._id)) || null;
            // El equipo es la verdad (30/10/2026): una fila vacía es «sin área». El contrato sólo para quien no tiene fila.
            const fila = configByUser.get(String(member._id));
            const assignments = fila ? fila.areaShiftAssignments || [] : contratoActivo?.areaShiftAssignments || [];
            const ctxSede = { areasConfig: project.areasConfig, sedePrincipal: sedePrincipalDe(project.metadata) };
            const keys = claveAreaTurnoDelMiembro(assignments, ctxSede);
            // Turnos que la persona tiene en esta fila (área + sede), acotados a los pedidos (los que coordina quien abre el detalle).
            const turnosDelMiembro = [...keys].map(partirClaveAreaTurno).filter((k) => k.areaId === String(areaId) && k.sedeId === sedePedida).map((k) => k.shiftId);
            const shiftIdsDelMiembro = turnosPedidos.length > 0 ? turnosDelMiembro.filter((s) => turnosPedidos.includes(String(s))) : turnosDelMiembro;
            if (!todos && shiftIdsDelMiembro.length === 0)
                continue;
            const activo = member.metadata?.activo === true;
            const vigente = esContratoVigente(contratoActivo, hoy);
            rows.push({
                _id: member._id,
                firstName: member.firstName || "",
                lastName: member.lastName || "",
                email: member.email || "",
                activo,
                vigente,
                cuenta: activo && vigente,
                shiftIds: shiftIdsDelMiembro,
                // Todas sus combinaciones "areaId::shiftId" del proyecto: con `todos=true` alcanza una sola
                // llamada para repartir a cada uno en sus turnos, en vez de una por área.
                claves: [...keys],
                nombreContrato: contratoActivo?.nombre_contrato || "",
                estadoContrato: contratoActivo?.nombre_estado_empleado || "",
                fechaAlta: contratoActivo?.fecha_alta_contrato || "",
                fechaBaja: contratoActivo?.fecha_baja_contrato || "",
                // El horario y los días del contrato que rige (Equipos lo muestra en cada persona, 17/11/2026).
                horaInicio: contratoActivo?.hora_inicio || "",
                horaFin: contratoActivo?.hora_fin || "",
                diasSemana: Array.isArray(contratoActivo?.dias_semana) ? contratoActivo.dias_semana : [],
                // La sede del contrato que rige (sólo informativa: la fila sale de la asignación, ver `sedeEnArea`).
                sedeContrato: sedeDe(contratoActivo?.sede_id),
                // Áreas donde la persona está asignada pero FALTA ELEGIR SEDE (el área tiene varias): la Jerarquía las muestra aparte.
                pendientesSede: pendientesDeSede(assignments, ctxSede),
                // Sólo quien tiene varios contratos vigentes en turnos distintos: qué turnos pone cada uno (14/11/2026).
                ...(() => {
                    const porContrato = turnosPorContrato(contratoActivo, (filas) => claveAreaTurnoDelMiembro(filas, ctxSede));
                    return porContrato ? { porContrato } : {};
                })(),
            });
        }
        rows.sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, "es", { sensitivity: "base" }));
        res.json({ members: rows, total: rows.length, cuentan: rows.filter((r) => r.cuenta).length });
    }
    catch (error) {
        console.error("Get area/shift members error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// PATCH /projects/:projectId
router.patch("/projects/:projectId", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const updateData = createProjectSchema.partial().parse(req.body);
        // No permitir cambiar creator
        delete updateData.createdBy;
        const { projectId } = req.params;
        const filter = { _id: projectId, tenantId: req.tenantObjectId };
        const userRoles = (req.user?.roles || []).map((r) => r.toString().toLowerCase());
        const isAdmin = userRoles.includes("admin") || userRoles.includes("superadmin");
        if (!isAdmin) {
            // A propósito NO se suma el alcance de Responsable de Proyecto: acá se EDITA. Tener un proyecto
            // a cargo explica por qué alguien necesita verlo, no por qué podría modificarlo.
            filter.assignedUsers = req.user.userId;
        }
        // 1. Fetch current project state explicitly to manage User.projectIds sync
        const currentProject = await Project.findOne(filter);
        const nombreAntes = currentProject?.name;
        if (!currentProject) {
            res.status(404).json({ error: "Project not found" });
            return;
        }
        // 2. Handle assignedUsers sync if present
        if (updateData.assignedUsers) {
            const oldAssigned = currentProject.assignedUsers.map((id) => id.toString());
            const newAssigned = updateData.assignedUsers;
            const added = newAssigned.filter((id) => !oldAssigned.includes(id));
            const removed = oldAssigned.filter((id) => !newAssigned.includes(id));
            if (added.length > 0) {
                await User.updateMany({ _id: { $in: added }, tenantId: req.tenantObjectId }, { $addToSet: { projectIds: currentProject._id } });
            }
            if (removed.length > 0) {
                await User.updateMany({ _id: { $in: removed }, tenantId: req.tenantObjectId }, { $pull: { projectIds: currentProject._id } });
            }
        }
        /*
          SI CAMBIA EL COORDINADOR, ENTRA AL EQUIPO. El coordinador del proyecto tiene que ser miembro
          (es quien lo ve y lo gestiona desde la app); al elegir otro en el formulario se lo suma a
          `assignedUsers` si no estaba. El anterior no se saca: puede seguir trabajando en el proyecto.
        */
        const nuevoResponsableId = Number(updateData.metadata?.responsableId);
        if (Number.isFinite(nuevoResponsableId) && nuevoResponsableId !== Number(currentProject.metadata?.responsableId)) {
            const coordinador = await User.findOne({ tenantId: req.tenantObjectId, "metadata.id": nuevoResponsableId }).select("_id").lean();
            if (coordinador && !currentProject.assignedUsers.some((id) => String(id) === String(coordinador._id))) {
                currentProject.assignedUsers.push(coordinador._id);
                if (updateData.assignedUsers && !updateData.assignedUsers.includes(String(coordinador._id)))
                    updateData.assignedUsers.push(String(coordinador._id));
                await User.updateOne({ _id: coordinador._id }, { $addToSet: { projectIds: currentProject._id } });
            }
        }
        // El margen de antes: si cambia, la valoración vuelve al cálculo automático (ver abajo).
        const margenAntes = currentProject.margen ?? null;
        // Las filas de áreas de antes: para ver qué áreas pasan de una sede a varias (ver más abajo).
        const areasAntes = JSON.parse(JSON.stringify(currentProject.areasConfig || []));
        // La ventana anual de antes: si cambia, se mueven los planes de vacaciones en borrador (ver `ventanaYPlanes.ts`).
        const ventanaAntes = updateData.vacationConfig !== undefined ? await ventanaDelProyecto(req.tenantObjectId, currentProject.toObject().vacationConfig) : null;
        // Apply updates to currentProject
        Object.assign(currentProject, updateData);
        /*
          QUIEN QUEDA COMO SUPERVISOR DE UN ÁREA/TURNO PASA A TENER EL ROL SUPERVISOR. Elegirlo acá es
          ponerlo a supervisar: no tiene sentido que después haya que ir a su ficha a tildar el rol. Un
          coordinador que se pone a supervisar queda con los dos roles. Sólo se agrega, nunca se saca: si se
          lo desasigna de un turno puede seguir supervisando otro proyecto.
        */
        if (Array.isArray(updateData.coordinatorAssignments)) {
            const ids = [...new Set(updateData.coordinatorAssignments.map((a) => String(a?.userId || "")).filter((id) => Types.ObjectId.isValid(id)))];
            if (ids.length > 0) {
                const rolSupervisor = await Role.findOne({ tenantId: req.tenantObjectId, name: /^supervisor$/i }).select("_id").lean();
                if (rolSupervisor)
                    await User.updateMany({ _id: { $in: ids }, tenantId: req.tenantObjectId }, { $addToSet: { roles: rolSupervisor._id } });
            }
        }
        // Sync metadata
        if (!currentProject.metadata) {
            currentProject.metadata = {};
        }
        if (updateData.externalId !== undefined)
            currentProject.metadata.id = updateData.externalId;
        if (updateData.name)
            currentProject.metadata.nombre = updateData.name;
        if (updateData.description !== undefined)
            currentProject.metadata.descripcion = updateData.description || "";
        if (updateData.startDate !== undefined)
            currentProject.metadata.fechaInicio = updateData.startDate ? updateData.startDate.toISOString() : "";
        if (updateData.endDate !== undefined)
            currentProject.metadata.fechaFin = updateData.endDate ? updateData.endDate.toISOString() : "";
        if (updateData.status)
            currentProject.metadata.activo = updateData.status === "active";
        if (updateData.metadata) {
            if (updateData.metadata.responsableId !== undefined)
                currentProject.metadata.responsableId = updateData.metadata.responsableId;
            const pedidas = sedesPedidas(updateData.metadata);
            if (pedidas) {
                currentProject.metadata.sedeId = pedidas.sedeId;
                currentProject.metadata.sedeIds = pedidas.sedeIds;
            }
            if (updateData.metadata.centroCostoId !== undefined)
                currentProject.metadata.centroCostoId = updateData.metadata.centroCostoId;
            if (updateData.metadata.horariosPorSede !== undefined) {
                const r = await horariosPorSedeValidados(req.tenantObjectId, updateData.metadata.horariosPorSede, sedesDelProyecto(currentProject.metadata));
                if ("error" in r)
                    return res.status(400).json({ error: r.error });
                currentProject.metadata.horariosPorSede = r.lista;
                currentProject.markModified("metadata.horariosPorSede");
            }
        }
        /*
          UN ÁREA QUE PASA DE UNA SEDE A VARIAS NO DEJA A NADIE COLGADO (área × sede explícita, 18/10/2026).
          Con una sola fila, todos los del área están ahí aunque su asignación no diga sede. Al sumarle otra
          sede, quien no tenga sede elegida quedaría «falta elegir sede». Se le estampa la sede de la fila
          que ya existía (la principal, si era la fila sin sede): es dejarlo donde estaba, no adivinar.
        */
        if (Array.isArray(updateData.areasConfig)) {
            const filasPorArea = (filas) => {
                const m = new Map();
                for (const f of filas || []) {
                    const k = idDeArea(f.areaId);
                    m.set(k, [...(m.get(k) || []), f]);
                }
                return m;
            };
            const antes = filasPorArea(areasAntes);
            const despues = filasPorArea(currentProject.areasConfig || []);
            const principal = sedePrincipalDe(currentProject.metadata);
            for (const [areaId, filas] of despues) {
                const previas = antes.get(areaId) || [];
                if (previas.length !== 1 || filas.length < 2)
                    continue;
                const sedeQueTenian = sedeDe(previas[0].sedeId) ?? principal;
                if (!sedeQueTenian)
                    continue;
                await ponerSedeEnArea(req.tenantObjectId, currentProject, areaId, sedeQueTenian, { soloSinSede: true });
            }
        }
        /*
          LA VALORACIÓN SE RECALCULA, SALVO QUE ALGUIEN LA HAYA FIJADO… Y EL MARGEN NO HAYA CAMBIADO.
    
          Corre después de aplicar el resto del update para leer el MARGEN ya actualizado, y sólo cuando
          el proyecto no está en manual: un proyecto puede ser Oro por acuerdo comercial aunque su margen
          diga Plata, y que eso se revierta solo al editar el nombre sería peor que no tener cálculo
          automático.
    
          CAMBIAR EL MARGEN SÍ LA DESFIJA (pedido del usuario, 2026-09-25, confirmado el 2026-09-30): lo
          forzado vale para el margen de ese momento; con un margen nuevo, el nivel vuelve a salir del
          margen, y quien lo quiera distinto lo tiene que volver a forzar. Salvo que en el mismo pedido se
          fuerce una valoración: eso es alguien eligiéndola con el margen nuevo a la vista.
    
          Es el margen y no el presupuesto: un proyecto grande con margen flaco no puede pagar las
          categorías caras.
    
          Mandar `valoracionId` explícitamente ES fijarla a mano: el cliente está diciendo cuál quiere.
          Mandar `valoracionManual: false` es lo contrario —volver al automático— y por eso se recalcula
          en el acto, sin esperar a la próxima edición del margen.
        */
        const pidieronValoracion = req.body.valoracionId !== undefined;
        if (pidieronValoracion) {
            currentProject.valoracionManual = true;
        }
        const cambioElMargen = updateData.margen !== undefined && (updateData.margen ?? null) !== margenAntes;
        const vuelveAlAutomatico = updateData.valoracionManual === false || (cambioElMargen && !pidieronValoracion);
        if (!currentProject.valoracionManual || vuelveAlAutomatico) {
            currentProject.valoracionId = (await valoracionParaMargen(req.tenantObjectId, currentProject.margen));
            currentProject.valoracionManual = false;
        }
        /*
          CAMBIAR EL CLIENTE DEL PROYECTO (06/12/2026, pedido del usuario: «tengo que poder cambiar el cliente»). Antes no se
          podía: el esquema de edición no tiene `clientId` y lo descartaba. El cliente sólo vive en el proyecto (los vínculos
          y los contratos no lo copian), así que alcanza con cambiarlo acá; tiene que ser un cliente de este tenant. Se copia
          también su id de FRAME (`metadata.clienteId`), como al crearlo.
        */
        const clienteNuevo = typeof req.body?.clientId === "string" && Types.ObjectId.isValid(req.body.clientId) ? req.body.clientId : null;
        if (clienteNuevo && String(currentProject.clientId || "") !== clienteNuevo) {
            const cliente = await Client.findOne({ _id: clienteNuevo, tenantId: req.tenantObjectId }).select("externalId").lean();
            if (!cliente) {
                res.status(400).json({ error: "El cliente elegido no existe." });
                return;
            }
            currentProject.clientId = new Types.ObjectId(clienteNuevo);
            if (cliente.externalId)
                currentProject.metadata.clienteId = Number(cliente.externalId);
        }
        await currentProject.save();
        if (ventanaAntes) {
            const ventana = await ventanaDelProyecto(req.tenantObjectId, currentProject.toObject().vacationConfig);
            if (ventana.inicio !== ventanaAntes.inicio || ventana.fin !== ventanaAntes.fin) {
                await llevarVentanaALosPlanes(req.tenantObjectId, currentProject._id, ventana).catch((e) => console.error("[PLAN-VACACIONES] No se pudo mover la temporada de los planes:", e?.message || e));
            }
        }
        /*
          EL NOMBRE EN LOS VÍNCULOS (27/10/2026). Cada vínculo persona-proyecto (`users_&_projects`) guarda
          una copia del nombre (`nombre_proyecto`, y otra en cada contrato), que es lo que muestran el
          reporte de Novedades, sus filtros y los documentos. Nadie la actualizaba al renombrar: seguían
          los nombres de FRAME con el centro de costo («705_TOB_NOVELA_GRAFICA»). Ahora se copia el nombre nuevo.
        */
        if (nombreAntes !== undefined && currentProject.name && currentProject.name !== nombreAntes) {
            await UserProject.updateMany({ projectId: currentProject._id }, { $set: { nombre_proyecto: currentProject.name, "contracts.$[].nombre_proyecto": currentProject.name } }).catch((e) => console.warn("[PROJECTS] No se pudo copiar el nombre nuevo a los vínculos:", e?.message || e));
        }
        const projectObj = currentProject.toObject();
        await resolveProjectGlobalConfig(projectObj, req.tenantObjectId);
        res.json(projectObj);
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            res.status(400).json({ error: "Invalid data", details: error.errors });
            return;
        }
        // El nombre es único por cliente: al cambiar de cliente puede chocar con un proyecto que ya tiene ese nombre.
        if (error?.code === 11000) {
            res.status(409).json({ error: "Ese cliente ya tiene un proyecto con este nombre. Cambiá el nombre o elegí otro cliente." });
            return;
        }
        console.error("Update project error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// DELETE /projects/:projectId
router.delete("/projects/:projectId", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const { projectId } = req.params;
        const filter = {
            _id: projectId,
            tenantId: req.tenantObjectId,
        };
        const userRoles = (req.user?.roles || []).map((r) => r.toLowerCase());
        const isAdmin = userRoles.includes("admin") || userRoles.includes("superadmin");
        if (!isAdmin) {
            // Igual que en la edición: el alcance de Responsable de Proyecto es de LECTURA. Borrar sigue
            // pidiendo estar asignado.
            filter.assignedUsers = req.user.userId;
        }
        const project = await Project.findOneAndDelete(filter);
        if (!project) {
            res.status(404).json({ error: "Project not found" });
            return;
        }
        // Remover el proyecto del cliente
        await Client.findByIdAndUpdate(project.clientId, {
            $pull: { proyectos: project._id },
        });
        // --- CLEANUP ASSOCIATED DATA ---
        // 1. Get all UserProject documents associated with this project
        const userProjects = await UserProject.find({ projectId: project._id }).select("_id");
        const userProjectIds = userProjects.map((up) => up._id);
        // 2. Remove UserProject references from all users metadata and projectIds
        await User.updateMany({ tenantId: req.tenantObjectId }, {
            $pull: {
                "metadata.projects": { $in: userProjectIds },
                projectIds: project._id,
            },
        });
        // 3. Delete the UserProject documents themselves
        await UserProject.deleteMany({ projectId: project._id });
        res.json({ message: "Project deleted successfully" });
    }
    catch (error) {
        console.error("Delete project error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  PATCH /projects/:projectId/team-config/:userId/areas — el área y turno de UNA persona.

  Existe aparte del endpoint de abajo por dos razones. La primera es que ese reemplaza el array entero:
  con dos personas acomodando el mismo equipo a la vez, la última pisa a la otra sin que nadie se
  entere. Acá se toca un elemento y el resto ni se lee.

  La segunda es de alcance: esto lo usa el tab de jerarquía, donde se arrastra a alguien de un área a
  otra. Cambiar el área de un miembro no debería poder alterar de paso su horario ni si puede
  registrar novedades, y con un endpoint que manda todo junto eso depende de que el cliente reenvíe
  bien lo que no quiso tocar.

  SÍ TOCA EL CONTRATO QUE RIGE, pero sólo su área y turno (12/11/2026, ver
  `services/areasDelContratoQueRige.ts`): el equipo y el contrato tienen que decir lo mismo. No altera
  fechas, horario, sueldos ni nada de ARCA.
*/
router.patch("/projects/:projectId/team-config/:userId/areas", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const { projectId, userId } = req.params;
        const { areaShiftAssignments } = asignarAreasSchema.parse(req.body);
        const project = await Project.findOne({ _id: projectId, tenantId: req.tenantObjectId });
        if (!project)
            return res.status(404).json({ error: "Project not found" });
        // Lo que escribe (fila por persona, historial, contrato que rige) vive en `services/areasDeMiembro.ts`: lo comparte con la app.
        await asignarAreasDeMiembro({ tenantId: req.tenantObjectId, project, userId, asignaciones: areaShiftAssignments, porUserId: req.user?.userId, origen: "jerarquia", payload: { areaShiftAssignments } });
        const actualizado = await Project.findById(project._id).select("teamConfig").lean();
        res.json({ teamConfig: await equipoSegunContratos(String(project._id), actualizado?.teamConfig) });
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            res.status(400).json({ error: "Invalid data", details: error.errors });
            return;
        }
        console.error("Assign areas error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  PATCH /projects/:projectId/team-config/sede-de-area — UBICAR EN UNA SEDE, en lote, a la gente de un
  área (área × sede explícita, 18/10/2026). Lo usa «Pasar todos a…» de la Jerarquía para los que les
  falta elegir sede. Escribe `teamConfig` (ver `services/sedeDeArea.ts`) y lleva la sede a la fila de
  área del contrato que rige de cada uno (12/11/2026).
*/
const sedeDeAreaSchema = z.object({
    areaId: z.string().refine((v) => Types.ObjectId.isValid(v)),
    sedeId: z.coerce.number().int().positive(),
    userIds: z.array(z.string()).min(1).max(2000),
});
router.patch("/projects/:projectId/team-config/sede-de-area", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const { areaId, sedeId, userIds } = sedeDeAreaSchema.parse(req.body);
        const project = await Project.findOne({ _id: req.params.projectId, tenantId: req.tenantObjectId });
        if (!project)
            return res.status(404).json({ error: "Project not found" });
        const antes = fotoDeAreas(project.teamConfig);
        const cambiadas = await ponerSedeEnArea(req.tenantObjectId, project, areaId, sedeId, { userIds });
        if (cambiadas > 0) {
            const cambios = cambiosDeAreas(antes, fotoDeAreas(project.teamConfig));
            const quienes = new Set(cambios.map((c) => String(c.userId)));
            for (const c of (project.teamConfig || []))
                if (quienes.has(String(c.userId)))
                    Object.assign(c, { updatedBy: req.user?.userId && Types.ObjectId.isValid(req.user.userId) ? new Types.ObjectId(req.user.userId) : undefined, updatedAt: new Date() });
            await project.save();
            await registrarCambiosDelEquipo({ tenantId: req.tenantObjectId, projectId: project._id, porUserId: req.user?.userId, origen: "sede-de-area", payload: { areaId, sedeId, userIds: userIds.length }, cambios });
            // La sede nueva de la fila, también en el contrato que rige de cada uno.
            await llevarAreasAlContratoQueRige(project._id, new Map((project.teamConfig || []).filter((c) => quienes.has(String(c.userId))).map((c) => [String(c.userId), (c.areaShiftAssignments || []).map((a) => ({ areaId: a.areaId, shiftIds: a.shiftIds || [], ...(Number(a.sedeId) > 0 ? { sedeId: Number(a.sedeId) } : {}) }))])));
        }
        res.json({ cambiadas });
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            res.status(400).json({ error: "Invalid data", details: error.errors });
            return;
        }
        console.error("Sede de área error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// PATCH /projects/:projectId/team-config
router.patch("/projects/:projectId/team-config", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    /*
      DESACTIVADO (30/10/2026). Reemplazaba `teamConfig` ENTERO con lo que mandara el cliente: con una copia
      vieja o un tipo sin áreas, borraba el área de todo el equipo. Nadie lo llamaba. El área de un miembro
      se cambia con PATCH .../team-config/:userId/areas o desde el wizard (assign-member).
    */
    if (process.env.HABILITAR_TEAM_CONFIG_ENTERO !== "1")
        return res.status(410).json({ error: "Este guardado del equipo entero ya no se usa: el área de cada miembro se cambia por separado." });
    try {
        const { projectId } = req.params;
        const { config } = updateTeamConfigSchema.parse(req.body);
        const previo = await Project.findOne({ _id: projectId, tenantId: req.tenantObjectId }).select("teamConfig").lean();
        if (!previo)
            return res.status(404).json({ error: "Project not found" });
        // Reemplaza `teamConfig` entero: se conserva la marca de quién tocó cada fila, y se renueva en las que cambiaron de área.
        const cambios = cambiosDeAreas(previo.teamConfig, config);
        const cambiaron = new Set(cambios.map((c) => String(c.userId)));
        const filaPrevia = new Map((previo.teamConfig || []).map((c) => [String(c.userId), c]));
        const porQuien = req.user?.userId && Types.ObjectId.isValid(req.user.userId) ? new Types.ObjectId(req.user.userId) : undefined;
        const conMarca = config.map((c) => (cambiaron.has(String(c.userId)) ? { ...c, updatedBy: porQuien, updatedAt: new Date() } : { ...c, updatedBy: filaPrevia.get(String(c.userId))?.updatedBy, updatedAt: filaPrevia.get(String(c.userId))?.updatedAt }));
        const project = await Project.findOneAndUpdate({ _id: projectId, tenantId: req.tenantObjectId }, { teamConfig: conMarca }, { new: true, runValidators: true });
        if (!project) {
            return res.status(404).json({ error: "Project not found" });
        }
        await registrarCambiosDelEquipo({ tenantId: req.tenantObjectId, projectId: project._id, porUserId: req.user?.userId, origen: "team-config", payload: { filas: config.length }, cambios });
        res.json(project);
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            return res.status(400).json({ error: "Invalid data", details: error.errors });
        }
        console.error("Update team config error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// POST /projects/:projectId/cleanup-team - Remove orphaned user IDs from assignedUsers
router.post("/projects/:projectId/cleanup-team", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const { projectId } = req.params;
        /*
          `lean` + `select`: de acá sólo se leen los ids de `assignedUsers`. Hidratar el proyecto entero
          —`teamConfig`, `coordinatorAssignments` y todo lo demás— para después escribir con
          `findByIdAndUpdate` es traer cientos de kilobytes que no se miran.
        */
        const project = await Project.findOne({
            _id: projectId,
            tenantId: req.tenantObjectId,
        })
            .select("assignedUsers")
            .lean();
        if (!project) {
            return res.status(404).json({ error: "Project not found" });
        }
        const originalCount = project.assignedUsers?.length || 0;
        if (originalCount === 0) {
            return res.json({
                message: "No users to clean up",
                removedCount: 0,
                newCount: 0,
            });
        }
        // Find which assigned user IDs actually exist in the database
        // `lean`: se usan sólo los `_id`, no hace falta hidratar un documento de Mongoose por persona.
        const existingUsers = await User.find({
            _id: { $in: project.assignedUsers },
            tenantId: req.tenantObjectId,
        })
            .select("_id")
            .lean();
        const existingIds = new Set(existingUsers.map((u) => u._id.toString()));
        const validAssignedUsers = project.assignedUsers.filter((id) => existingIds.has(id.toString()));
        const removedCount = originalCount - validAssignedUsers.length;
        if (removedCount === 0) {
            return res.json({
                message: "All assigned users are valid",
                removedCount: 0,
                newCount: originalCount,
            });
        }
        // El tenant va también en el update: la verificación de arriba y la escritura tienen que mirar
        // lo mismo, si no el filtro de tenant es una sugerencia.
        await Project.updateOne({ _id: projectId, tenantId: req.tenantObjectId }, { $set: { assignedUsers: validAssignedUsers } });
        console.log(`[CLEANUP] Project ${projectId}: removed ${removedCount} orphaned user IDs (${originalCount} -> ${validAssignedUsers.length})`);
        res.json({
            message: `Cleaned up ${removedCount} orphaned user IDs`,
            removedCount,
            newCount: validAssignedUsers.length,
        });
    }
    catch (error) {
        console.error("Cleanup team error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/**
 * ¿LA CATEGORÍA CORRESPONDE A LA VALORACIÓN DEL PROYECTO?
 *
 * La usan las DOS rutas que escriben la categoría de un contrato: el alta del wizard
 * (`assign-member`) y la corrección puntual (`.../categoria-sat`). Estaba sólo en la primera, y esa
 * segunda ruta era un camino completo para saltear la regla sin que nada lo notara: se daba de alta
 * con la categoría correcta y después se la cambiaba por otra desde «Datos ARCA».
 *
 * El filtro del front es COMODIDAD. La regla vive acá porque es el único lugar donde se puede hacer
 * cumplir: un POST a mano, un cliente viejo o una pestaña abierta desde antes se saltean cualquier
 * filtro de pantalla.
 *
 * Se rechaza con 422 y no con 400: el cuerpo está bien formado, lo que no se puede es aceptar esa
 * combinación. La excepción es el escape manual, que tiene que venir con MOTIVO — un salteo sin
 * explicación es exactamente lo que después nadie puede reconstruir.
 *
 * Sólo aplica con las dos puntas: proyecto valorado Y la función valoró esa categoría. Si falta
 * cualquiera, no hay nada que contrastar y pasa como siempre (el modo permisivo del despliegue).
 */
/**
 * EL TIPO DE CONTRATO (`Contrato._id`) DE UN CONTRATO, para las excepciones de valoración por rol.
 *
 * El contrato guardado no tiene el `_id` del Contrato: tiene la PLANTILLA (`nombre_contrato`, y su
 * `data.id` en `tipo_contrato_id`), y la plantilla apunta al Contrato (`ContratoFrame.contratoId`).
 * En el alta el wizard lo manda directo (`contrato_id`), y se usa ese. `""` = no se pudo saber: rige
 * la excepción sin tipo, o la del proyecto.
 */
const contratoIdDeContrato = async (c) => {
    if (c?.contrato_id && Types.ObjectId.isValid(String(c.contrato_id)))
        return String(c.contrato_id);
    const porNombre = c?.nombre_contrato ? await ContratoFrame.findOne({ name: c.nombre_contrato }).select("contratoId").lean() : null;
    const plantilla = porNombre || (c?.tipo_contrato_id != null && c.tipo_contrato_id !== "" ? await ContratoFrame.findOne({ "data.id": Number(c.tipo_contrato_id) }).select("contratoId").lean() : null);
    return plantilla?.contratoId ? String(plantilla.contratoId) : "";
};
/**
 * LOS SUELDOS DE UN CONTRATO a partir de su importe por jornada (bruto), sus jornadas y la escala de
 * su categoría: la cuenta de `sueldosDelContrato`, la misma del móvil y del formulario. Sin categoría
 * (un servicio) neto = bruto. Devuelve los cinco campos más el sueldo en mano en letras.
 */
// Los importes de un tipo «importes en 0» y los sueldos con la escala: ver `services/importesDelContrato`.
/**
 * CONTRA QUÉ VALORACIÓN SE MIDE UN CONTRATO.
 *
 *   - NUEVO (alta desde «Agregar miembro», aprobar una solicitud): la excepción del proyecto para su
 *     rol empresa + tipo de contrato, si la hay; si no, la del proyecto.
 *   - EXISTENTE (editarlo, cambiarle la categoría): la regla con la que NACIÓ (`valoracion_regla_id`)
 *     o, si nació con la del proyecto, la del proyecto. Las excepciones son para contratos nuevos:
 *     crear o quitar una no reevalúa lo que ya existía.
 *
 * `porExcepcion` dice si la regla sale de una excepción: es lo que se guarda en el contrato.
 */
/*
  QUÉ VALORACIONES SE ACEPTAN SIN MOTIVO (`aceptadas`), además de la principal (`id`).

  Una categoría de CUALQUIERA de estas no pide motivo: la del proyecto, la de la excepción configurada
  para ese rol empresa + tipo de contrato y, al editar, la regla con la que nació el contrato. Antes se
  aceptaba UNA sola, y pasaba esto: con la excepción «Director de Programas + Plazo fijo → Oro», elegir
  la categoría Plata del propio proyecto pedía motivo; y al editar (Configurar Miembro) la excepción no
  se miraba nunca. El motivo es para lo que no está contemplado por ninguna regla.
*/
const reglaDeValoracion = async (args) => {
    const delProyecto = idDeValoracion(args.proyecto?.valoracionId);
    const excepcion = excepcionDelRol(args.proyecto, args.contrato?.rol_frame_id, await contratoIdDeContrato(args.contrato));
    const deLaExcepcion = excepcion ? idDeValoracion(excepcion.valoracionId) : "";
    const nacio = args.esNuevo ? "" : idDeValoracion(args.contrato?.valoracion_regla_id);
    const aceptadas = [...new Set([nacio, deLaExcepcion, delProyecto].filter(Boolean))];
    // La principal —la que filtra, la que se nombra en el error y la que se guarda como regla— no cambia:
    // al crear, la excepción; al editar, la regla con la que nació; si no, la del proyecto.
    if (args.esNuevo)
        return deLaExcepcion ? { id: deLaExcepcion, porExcepcion: true, aceptadas } : { id: delProyecto, porExcepcion: false, aceptadas };
    return nacio ? { id: nacio, porExcepcion: true, aceptadas } : { id: delProyecto, porExcepcion: false, aceptadas };
};
const revisarValoracion = async (args) => {
    const motivo = String(args.motivo || "").trim();
    const delProyectoId = args.regla.id;
    const esExcepcionDelRol = args.regla.porExcepcion;
    const rolId = Number(args.rolFrameId);
    const catId = Number(args.categoriaSatId);
    // Una categoría puede tener VARIAS valoraciones en la función (Oro y Plata a la vez).
    let nivelesDeLaCategoria = [];
    if (Number.isFinite(rolId) && Number.isFinite(catId)) {
        const rol = await RoleFrame.findOne({ "data.rol.id": rolId }).select("data.categoriasSat").lean();
        const asociada = (rol?.data?.categoriasSat || []).find((c) => Number(c?.id) === catId);
        nivelesDeLaCategoria = valoracionesDeCategoria(asociada);
    }
    // Al contrato va la valoración que rige si la categoría la tiene (ver `reglaDeValoracion`); si no, la primera.
    const aceptadas = args.regla.aceptadas?.length ? args.regla.aceptadas : [delProyectoId].filter(Boolean);
    const deLaCategoriaId = nivelesDeLaCategoria.find((id) => aceptadas.includes(id)) || nivelesDeLaCategoria[0] || "";
    // El nombre se busca acá, donde se puede esperar: `aGuardar` es sincrónico a propósito, para que
    // el que llama no tenga que acordarse de un `await` más en medio del armado del contrato.
    const nombreDeLaCategoria = deLaCategoriaId ? String((await Valoracion.findById(deLaCategoriaId).select("name").lean())?.name || "") : "";
    /*
      SIN MOTIVO OBLIGATORIO (15/11/2026, pedido del usuario). Una categoría de otra valoración que la que
      rige se respondía con 422 si no traía motivo; ya no se pide. El contrato igual guarda de qué
      valoración es la categoría, así que el informe de desalineados de la valoración del proyecto la sigue
      mostrando. Si viene un motivo (el de un contrato viejo al editarlo), se guarda como antes.
    */
    /* Lo que se escribe EN EL CONTRATO: el id para cruzarlo después, y el nombre CONGELADO al momento
       del alta — misma convención que `nombre_categoria_sat`, para que el contrato pueda explicarse a
       sí mismo aunque la valoración se renombre o se apague. */
    return {
        rechazo: null,
        aGuardar: (porUserId) => {
            const campos = {};
            if (deLaCategoriaId) {
                campos.valoracion_id = deLaCategoriaId;
                campos.nombre_valoracion = nombreDeLaCategoria;
            }
            if (motivo)
                campos.valoracionOverride = { motivo: motivo.slice(0, 500), por: porUserId, at: new Date() };
            // La regla con la que nace (o nació) el contrato, si salió de una excepción: ver `reglaDeValoracion`.
            campos.valoracion_regla_id = esExcepcionDelRol && delProyectoId ? delProyectoId : null;
            return campos;
        },
    };
};
/**
 * GET /projects/:projectId/contratos-desalineados
 *
 * Los contratos cuya valoración NO coincide con la del proyecto.
 *
 * CAMBIAR EL MARGEN NO REESCRIBE CONTRATOS, y esta ruta existe justamente porque no lo hace: un
 * contrato ya generado tiene una categoría, una escala y un sueldo que alguien pactó. Recalcularlo
 * en silencio le cambiaría el sueldo a gente ya contratada, que es el peor resultado posible de una
 * corrección de presupuesto.
 *
 * Así que se LISTAN, con lo necesario para decidir uno por uno: quién, qué contrato, con qué
 * valoración quedó y cuál tiene ahora el proyecto. Los que se saltearon a propósito —con override—
 * vienen marcados y con su motivo: no son un problema a resolver, son una decisión ya tomada.
 */
router.get("/projects/:projectId/contratos-desalineados", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const { projectId } = req.params;
        const project = await Project.findOne({ _id: projectId, tenantId: req.tenantObjectId }).select("name valoracionId valoracionesPorRol").lean();
        if (!project) {
            res.status(404).json({ error: "Project not found" });
            return;
        }
        const delProyecto = project.valoracionId ? String(project.valoracionId) : "";
        /** Cada contrato se compara con la regla con la que NACIÓ (`valoracion_regla_id`) o, si no tiene, con la del proyecto. */
        const conExcepciones = (project.valoracionesPorRol || []).length > 0;
        // Sin valoración en el proyecto (ni por rol) no hay contra qué comparar: no es que esté todo
        // alineado, es que la pregunta no aplica. Se dice explícitamente en vez de contestar una lista vacía.
        if (!delProyecto && !conExcepciones) {
            res.json({ proyecto: project.name, valoracionProyecto: null, sinValorar: true, contratos: [] });
            return;
        }
        /*
          EL FILTRO VA EN LA CONSULTA, no en el `for` de abajo: traer todos los vínculos del proyecto con
          sus contratos enteros eran 2,8 MB para 426_LN+ (hay vínculos de 120 KB) y la ruta tardaba ~30 s
          contra Atlas, para quedarse con dos filas. Ahora viajan sólo los vínculos con algún contrato de
          OTRA valoración, y de cada contrato sólo lo que la tabla muestra.
    
          `$elemMatch` y no `"contracts.valoracion_id": { $nin: … }`: sobre un array, `$nin` pide que
          NINGÚN contrato tenga la valoración del proyecto, y dejaba afuera a quien tiene uno alineado y
          otro no — justo el caso de una renovación.
        */
        const [ups, valoraciones] = await Promise.all([
            /*
              Con excepciones por rol, un contrato de la valoración del PROYECTO también puede estar
              desalineado (su rol va con otra), así que el filtro fino se hace abajo, por rol. La consulta
              sigue trayendo solo las columnas de la tabla.
            */
            UserProject.find({
                projectId,
                $or: [
                    { contracts: { $elemMatch: { valoracion_id: delProyecto ? { $nin: [null, new Types.ObjectId(delProyecto)] } : { $ne: null } } } },
                    // Los que nacieron con una excepción pueden estar desalineados aunque coincidan con la del proyecto.
                    { "contracts.valoracion_regla_id": { $ne: null } },
                ],
            })
                .select("userId contracts.valoracion_id contracts.nombre_valoracion contracts.valoracionOverride contracts.nombre_categoria_sat contracts.nombre_rol_frame contracts.rol_frame_id contracts.valoracion_regla_id contracts.fecha_alta_contrato contracts.fecha_baja_contrato contracts.estadoContrato")
                .lean(),
            Valoracion.find({ tenantId: req.tenantObjectId }).select("name color").lean(),
        ]);
        const nombreValoracion = new Map(valoraciones.map((v) => [String(v._id), String(v.name)]));
        // Primero se arma la lista y DESPUÉS se buscan los nombres, sólo de los que quedaron en ella: ver
        // el comentario de la búsqueda al revés, más abajo.
        const desalineados = [];
        for (const up of ups) {
            (up.contracts || []).forEach((c, indice) => {
                const delContrato = c?.valoracion_id ? String(c.valoracion_id) : "";
                // Un contrato SIN valoración no está desalineado: es anterior a la feature, o su función no
                // estaba valorada. Marcarlo como problema sería inventar trabajo sobre datos que nunca se
                // pidieron.
                const delRol = idDeValoracion(c?.valoracion_regla_id) || delProyecto;
                if (!delContrato || !delRol || delContrato === delRol)
                    return;
                desalineados.push({ up, contrato: c, indice, delContrato, delRol });
            });
        }
        /*
          Sólo ids VÁLIDOS. Hay vínculos persona↔proyecto sin `userId` (huérfanos de FRAME), y
          `String(undefined)` da el texto "undefined", que `filter(Boolean)` deja pasar y el `$in` convierte
          en un CastError: la ruta entera contestaba 500 por un solo documento roto entre cientos. Se vio
          recién contra 426_LN+, con 214 personas; en un proyecto chico no aparecía.
        */
        const vinculos = [...new Set(desalineados.map((d) => d.up))];
        const userIds = [...new Set(vinculos.map((up) => (up.userId ? String(up.userId) : "")).filter((id) => mongoose.Types.ObjectId.isValid(id)))];
        const usuarios = userIds.length > 0 ? await User.find({ _id: { $in: userIds } }).select("firstName lastName email").lean() : [];
        const nombrePersona = new Map(usuarios.map((u) => [String(u._id), `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email]));
        /*
          EL VÍNCULO TAMBIÉN VA AL REVÉS: `User.metadata.projects` apunta al `_id` del UserProject.
    
          Hay vínculos con `userId` vacío (en la base de desarrollo, los 214 de 426_LN+) y la persona se
          encuentra por el otro lado. Sin este respaldo la columna «Persona» salía en blanco, que es
          justo el dato que hace falta para ir a revisar el contrato.
    
          Se busca SÓLO por los desalineados, no por todos los vínculos del proyecto: `metadata.projects`
          no tiene índice, y con los 214 la consulta recorría la colección de usuarios entera y la ruta
          tardaba ~30 s. Los desalineados son un puñado; la mayoría de las veces, ninguno.
        */
        const upSinUsuario = vinculos.filter((up) => !up.userId).map((up) => up._id);
        const nombrePorUp = new Map();
        if (upSinUsuario.length > 0) {
            const porElOtroLado = await User.find({ tenantId: req.tenantObjectId, "metadata.projects": { $in: upSinUsuario } })
                .select("firstName lastName email metadata.projects")
                .lean();
            for (const u of porElOtroLado) {
                const nombre = `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email;
                for (const ref of u.metadata?.projects || [])
                    nombrePorUp.set(String(ref), nombre);
            }
        }
        const contratos = desalineados.map(({ up, contrato: c, indice, delContrato, delRol }) => ({
            // El UserProject siempre existe; el `userId`, no (ver arriba). Es lo que identifica la fila.
            userProjectId: String(up._id),
            userId: up.userId ? String(up.userId) : null,
            persona: (up.userId ? nombrePersona.get(String(up.userId)) : nombrePorUp.get(String(up._id))) || "",
            contratoIndex: indice,
            categoria: c.nombre_categoria_sat || "",
            funcion: c.nombre_rol_frame || "",
            desde: c.fecha_alta_contrato || "",
            hasta: c.fecha_baja_contrato || "",
            // El nombre GUARDADO en el contrato primero: es el que regía cuando se firmó, y puede
            // diferir del actual si la valoración se renombró.
            valoracionContrato: c.nombre_valoracion || nombreValoracion.get(delContrato) || "",
            // La que rige para SU rol en este proyecto (la del proyecto, o la excepción del rol).
            valoracionProyecto: nombreValoracion.get(delRol) || "",
            conOverride: !!c.valoracionOverride?.motivo,
            motivoOverride: c.valoracionOverride?.motivo || null,
        }));
        res.json({
            proyecto: project.name,
            valoracionProyecto: nombreValoracion.get(delProyecto) || null,
            sinValorar: false,
            total: contratos.length,
            /* Los que se saltearon a propósito, aparte: mezclar una decisión auditada con un desalineado
               sin explicar obligaría a revisar de nuevo lo que ya se revisó. */
            conOverride: contratos.filter((c) => c.conOverride).length,
            contratos: contratos.sort((a, b) => Number(a.conOverride) - Number(b.conOverride) || a.persona.localeCompare(b.persona)),
        });
    }
    catch (error) {
        console.error("Get contratos desalineados error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/** Lo que `assign-member` arrastra del contrato anterior al editarlo (el wizard no lo manda). */
const CAMPOS_FIRMA_DIGITAL = [
    "firmaContratoUrl", "firmaContratoNombre", "firmaReleases", "firmaEmpresaContratoId", "firmaEmpresaReleaseId",
    "firmaGeneradoAt", "firmaReleasesGeneradoAt", "firmaEnviadaAt",
    "contenidoCustomContrato", "contenidoCustomReleases", "contenidoCustomEditadoPor", "contenidoCustomEditadoEl",
    // De qué proyecto vino el contrato (si entró con «Agregar con contrato vigente»): editarlo no lo borra.
    "origenContrato",
];
/** "2026-03-16" (o un Date) → "16/03/2026", sin pasar por el huso. */
const fechaDDMMAAAA = (v) => {
    const iso = v instanceof Date ? v.toISOString().slice(0, 10) : String(v || "").slice(0, 10);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v || "");
};
// POST /projects/:projectId/assign-member - Specialized endpoint for the wizard
router.post("/projects/:projectId/assign-member", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const { projectId } = req.params;
        const { userId, contract, isUpdate, contractIndex, approveSolicitud, comentarioRevision } = req.body;
        // Qué de lo del EQUIPO (área/turno, rol de la tabla) pide escribir el wizard. Sin esto, sólo se completa
        // lo que falte: ver `compartido/configDelEquipo.ts`.
        const actualizarEquipo = req.body?.actualizarEquipo && typeof req.body.actualizarEquipo === "object" ? req.body.actualizarEquipo : {};
        if (!userId || !contract) {
            return res.status(400).json({ error: "userId and contract data are required" });
        }
        const project = await Project.findOne({ _id: projectId, tenantId: req.tenantObjectId });
        if (!project)
            return res.status(404).json({ error: "Project not found" });
        const user = await User.findOne({ _id: userId, tenantId: req.tenantObjectId });
        if (!user)
            return res.status(404).json({ error: "User not found" });
        /*
          UN COORDINADOR NO SE COPIA EL CONTRATO (02/12/2026, pedido del usuario). Su contrato es del proyecto
          para el que se hizo: ahí le llegan los recibos, ahí cuenta para ARCA. Una copia en cada proyecto que
          coordina hacía que el recibo de PRODUCTORA cayera en RAMON DESARROLLO (Quinteiro), que la baja de
          ARCA quedara trabada por «varios proyectos» y que la antigüedad se sumara N veces. «Agregar con
          contrato vigente» (`origenContrato`) para alguien que es coordinador de algún proyecto lo suma al
          equipo SIN vínculo, como al crear el proyecto: la tabla muestra su contrato de otro proyecto (el que
          rige: el último vigente). Coordinador = responsable (`metadata.responsableId` = su id de FRAME).
        */
        if (contract.origenContrato && !isUpdate) {
            const idFrame = Number(user.metadata?.id);
            const esCoordinador = Number.isFinite(idFrame) && idFrame > 0 && !!(await Project.exists({ tenantId: req.tenantObjectId, "metadata.responsableId": idFrame }));
            if (esCoordinador) {
                const yaTieneVinculo = await UserProject.exists({ projectId: project._id, userId: user._id });
                if (!yaTieneVinculo) {
                    await Project.updateOne({ _id: project._id }, { $addToSet: { assignedUsers: user._id } });
                    await User.updateOne({ _id: user._id }, { $addToSet: { projectIds: project._id } });
                    return res.status(200).json({ sinContratoPropio: true, mensaje: "Es coordinador: queda en el equipo con su contrato de origen, sin copiarlo a este proyecto." });
                }
            }
        }
        // 1. Resolve names for the contract from Info collection and other collections
        const isValidId = (id) => id && Types.ObjectId.isValid(id);
        /*
          ÁREA × TURNO × SEDE (ver `compartido/areaTurno.ts`): si la asignación elegida es de una fila con sede
          y el contrato no trae sede, el contrato toma la de la fila; así la persona cae en «Edición · Libertador»
          y no en otra sede. Si el contrato ya trae sede, se respeta (la pantalla las mantiene coherentes).
        */
        if (!sedeDe(contract.sede_id)) {
            const sedeDeLaFila = (Array.isArray(contract.areaShiftAssignments) ? contract.areaShiftAssignments : []).map((a) => sedeDe(a?.sedeId)).find(Boolean);
            if (sedeDeLaFila)
                contract.sede_id = sedeDeLaFila;
        }
        /*
          DIRECTO A CONTRATADOS (28/10/2026): un contrato NUEVO de un tipo que no manda nada a firmar ni
          lleva trámite impositivo no pasa por los pasos 1 a 5 de Gestión de Contratos. Se guarda ya en el
          estado final. Editar uno existente no le cambia el estado. Los de Servicios NO (14/11/2026): se
          quedan en Constancia de CUIT hasta que se valide el CUIT, salvo que el tipo tenga apagado «Valida el
          CUIT en ARCA antes de Contratos» (25/11/2026, Servicios Adicional e Intercambio).
        */
        {
            const esNuevo = (contractIndex === undefined || contractIndex === null || contractIndex === "") && !isUpdate;
            const directo = esNuevo ? await estadoDirectoAContratado(contract.contrato_id, contract.estado_id) : null;
            if (directo?.data?.id != null)
                contract.estado_id = directo.data.id;
        }
        const [sede, cat, estado, tipo, area, shift] = await Promise.all([
            Info.findOne({ type: "sede", "data.id": Number(contract.sede_id) }).lean(),
            // La categoría NO vive en `Info`: nunca hubo un solo documento de tipo "categoria-sat" ahí, así
            // que este lookup siempre devolvía null y todo contrato creado desde el wizard quedaba guardado
            // con `nombre_categoria_sat: "Sin categoria"`. Va contra el catálogo real.
            buscarCategoriaCompatPorLegacyId(Number(contract.categoria_sat_id)),
            Info.findOne({ type: "estado-empleado", "data.id": Number(contract.estado_id) }).lean(),
            Info.findOne({ type: "contrato", "data.id": Number(contract.tipo_contrato_id) }).lean(),
            isValidId(contract.areaId) ? Area.findById(contract.areaId).lean() : Promise.resolve(null),
            isValidId(contract.shiftId) ? Shift.findById(contract.shiftId).lean() : Promise.resolve(null),
        ]);
        /*
          ── LA VALORACIÓN, REVALIDADA ACÁ ──
    
          El filtro del front es COMODIDAD: recorta la lista para que no haya que pensar. La regla vive
          acá porque es el único lugar donde se puede hacer cumplir — un POST a mano, un cliente viejo o
          una pestaña abierta desde antes se saltean cualquier filtro de pantalla.
    
          Se rechaza con 422 y no con 400: el cuerpo está bien formado, lo que no se puede es aceptar esa
          combinación. La excepción es el escape manual, que tiene que venir con MOTIVO — un salteo sin
          explicación es exactamente la clase de decisión que después nadie puede reconstruir.
    
          Sólo aplica cuando hay las dos puntas: proyecto valorado Y la función valoró esa categoría. Si
          falta cualquiera de las dos, no hay nada que contrastar y el alta pasa como siempre (es el modo
          permisivo con el que esto se despliega).
        */
        /*
          ¿Contrato NUEVO o edición de uno existente? Mismo criterio que el guardado de abajo: con índice o
          `isUpdate` se reemplaza un contrato que ya estaba; si no, se agrega uno. Aprobar una solicitud
          manda los dos vacíos: siempre es un contrato nuevo.
        */
        const hayIndice = contractIndex !== undefined && contractIndex !== null && contractIndex !== "";
        const esContratoNuevo = !hayIndice && !isUpdate;
        let contratoPrevio = null;
        let refPrevio = null;
        if (!esContratoNuevo) {
            const up = await UserProject.findOne({ userId, projectId: project._id }).select("contracts.valoracion_regla_id contracts.modalidadId contracts.estadoContrato contracts.contrato_id contracts.tipo_contrato_id contracts.fecha_alta_contrato contracts.fecha_baja_contrato contracts.fechas_trabajadas contracts.empresaContratoId contracts.empresaReleaseId contracts.rol_frame_id").lean();
            const lista = up?.contracts || [];
            // Sin índice, el último de verdad: una lápida no tiene regla de valoración (etapa 2b).
            const indicePrevio = hayIndice ? Number(contractIndex) : ultimoNoAnulado(lista);
            contratoPrevio = lista[indicePrevio];
            if (up && contratoPrevio)
                refPrevio = { userProjectId: String(up._id), contractIndex: indicePrevio };
            // Lo que va a ARCA no se cambia editando (03/12/2026, ver `utils/datosArcaDelContrato.ts`).
            const cambiados = contratoPrevio ? datosArcaCambiados(contratoPrevio, contract) : [];
            if (cambiados.length) {
                return res.status(409).json({
                    error: `Editando un contrato no se cambian los datos que van a ARCA (${cambiados.join(", ")}). Para otro tipo, otras fechas u otra empresa, hacé una renovación o un contrato nuevo.`,
                    codigo: "DATOS_ARCA_BLOQUEADOS",
                    campos: cambiados,
                });
            }
        }
        const regla = await reglaDeValoracion({ proyecto: project, contrato: esContratoNuevo ? contract : { ...contract, valoracion_regla_id: contratoPrevio?.valoracion_regla_id }, esNuevo: esContratoNuevo });
        const veredicto = await revisarValoracion({ regla, rolFrameId: contract.rol_frame_id, categoriaSatId: contract.categoria_sat_id, motivo: contract.valoracionOverride?.motivo });
        if (veredicto.rechazo)
            return res.status(422).json(veredicto.rechazo);
        Object.assign(contract, veredicto.aGuardar(req.user.userId));
        /*
          ── UN CONTRATO DICE QUÉ DÍAS TRABAJA ──
    
          El wizard ya no deja guardar sin los días (`faltaDefinirDias`); esto es para que tampoco se pueda
          saltear llamando al API. Sin los días no se puede saber si un contrato se superpone con otro (ver
          `utils/superposicionContratos.ts`) ni si un feriado le cae en día laborable. Misma regla que el
          front, desde `compartido/diasDeTrabajo.ts`. Los contratos que llegan de FRAME no pasan por acá.
        */
        /*
          DÍAS SUELTOS: la lista de días manda sobre todo lo demás.
    
          Si el tipo de contrato se elige por días sueltos, el wizard manda los días marcados. De ahí salen
          —acá, y no confiando en el cliente— el alta y la baja (primero y último), los días de la semana
          que tocan y las jornadas: una por día, igual que en la solicitud de la app.
        */
        const fechasSueltas = Array.isArray(contract.fechas_trabajadas) ? [...new Set(contract.fechas_trabajadas.map((f) => String(f).slice(0, 10)).filter((f) => /^\d{4}-\d{2}-\d{2}$/.test(f)))].sort() : [];
        if (fechasSueltas.length > 0) {
            const diasSemana = [...new Set(fechasSueltas.map((f) => new Date(`${f}T00:00:00Z`).getUTCDay()))].sort((a, b) => a - b);
            Object.assign(contract, {
                fechas_trabajadas: fechasSueltas,
                fecha_alta_contrato: fechasSueltas[0],
                fecha_baja_contrato: fechasSueltas[fechasSueltas.length - 1],
                dias_semana: diasSemana,
                dias_por_semana: diasSemana.length,
                dias_rotativos: false,
                cantidad_jornadas_laborales: fechasSueltas.length,
            });
        }
        else {
            contract.fechas_trabajadas = undefined;
        }
        const faltanDias = faltaDefinirDias(Number(contract.dias_por_semana) || 0, !!contract.dias_rotativos, Array.isArray(contract.dias_semana) ? contract.dias_semana.map(Number) : []);
        if (faltanDias)
            return res.status(422).json({ error: `Faltan los días que trabaja: ${faltanDias}.` });
        /*
          ── CON UN CONTRATO EN ESAS FECHAS, SÓLO SERVICIOS (05/11/2026) ──
    
          El wizard ya no ofrece los tipos de ARCA en ese caso; esto es lo que lo hace cumplir. Sólo en un
          contrato NUEVO (agregar, aprobar, renovar): editar uno que ya existe no se frena con él mismo, y
          «Agregar con contrato vigente» (`origenContrato`) es una copia del que ya tiene, no un alta.
        */
        /*
          EDITAR MIEMBRO (21/11/2026): también se revisa al editar un contrato si cambió lo que decide la regla
          —el tipo, las fechas o la empresa—, sin contarlo a él mismo. Un cambio de horario o de categoría en un
          contrato viejo no se frena con altas que llegaron después.
        */
        const dia = (v) => fechaISO(String(v || ""));
        const cambioLoQueDecide = !esContratoNuevo &&
            !!contratoPrevio &&
            (String(contratoPrevio.contrato_id || "") !== String(contract.contrato_id || "") ||
                String(contratoPrevio.tipo_contrato_id ?? "") !== String(contract.tipo_contrato_id ?? "") ||
                dia(contratoPrevio.fecha_alta_contrato) !== dia(contract.fecha_alta_contrato) ||
                dia(contratoPrevio.fecha_baja_contrato) !== dia(contract.fecha_baja_contrato) ||
                String(contratoPrevio.empresaContratoId || "") !== String(contract.empresaContratoId || "") ||
                JSON.stringify([...(contratoPrevio.fechas_trabajadas || [])].map(dia).sort()) !== JSON.stringify(fechasSueltas.map(dia)));
        if ((esContratoNuevo && !contract.origenContrato) || cambioLoQueDecide) {
            const rechazoArca = await rechazoAltaArcaConContrato(project.tenantId, String(userId), estado?.data?.tipoImpositivo, {
                desde: String(contract.fecha_alta_contrato || "").slice(0, 10),
                hasta: String(contract.fecha_baja_contrato || "").slice(0, 10),
                fechas: fechasSueltas.length > 0 ? fechasSueltas : undefined,
            }, contract.empresaContratoId ? String(contract.empresaContratoId) : null, esContratoNuevo ? null : refPrevio);
            if (rechazoArca)
                return res.status(422).json({ error: rechazoArca });
        }
        /*
          AGREGADO A UN CONTRATO VIGENTE (16/12/2026): un tipo «Se suma a un contrato vigente» (el franco trabajado)
          necesita el contrato al que se suma, en este proyecto y cubriendo sus fechas. Queda atado a él
          (`contratoPadreKey`) y, si no trae empleadora, toma la suya: se liquida con ese contrato.
        */
        if (esContratoNuevo && (await esTipoAgregado(contract.contrato_id))) {
            const rango = rangoDelAgregado(contract.fecha_alta_contrato, contract.fecha_baja_contrato, fechasSueltas);
            const padre = rango ? await contratoVigenteParaAgregado(project._id, userId, rango) : null;
            if (!padre)
                return res.status(409).json({ code: "AGREGADO_SIN_CONTRATO_VIGENTE", error: MENSAJE_SIN_VIGENTE });
            contract.contratoPadreKey = padre.contrato.contratoKey || null;
            if (!contract.empresaContratoId && padre.contrato.empresaContratoId)
                contract.empresaContratoId = padre.contrato.empresaContratoId;
        }
        // --- Validation: Check for overlapping shifts in OTHER projects only ---
        // Sanitize optional reference IDs (empty string -> null) to avoid BSON casting errors
        const sanitizeId = (id) => (id === "" || id === undefined) ? null : id;
        contract.areaId = sanitizeId(contract.areaId);
        // El tipo de contrato elegido (ver `contrato_id` en UserProject): vacío o inválido no se guarda.
        contract.contrato_id = isValidId(contract.contrato_id) ? new Types.ObjectId(String(contract.contrato_id)) : undefined;
        /*
          LAS FORMAS DE PAGO SON DEL TIPO DE CONTRATO (28/10/2026), no se eligen por persona. Si todas las del
          tipo piden datos bancarios, un contrato NUEVO exige CBU/alias y entidad financiera de la persona (el
          formulario avisa lo mismo antes de guardar). Editar uno existente no se frena por esto.
        */
        delete contract.forma_pago_id;
        if (esContratoNuevo && contract.contrato_id) {
            const tipoDePago = await Contrato.findById(contract.contrato_id).select("data.formasPagoIds data.formaPagoDefaultId").lean();
            const formas = tipoDePago?.data?.formaPagoDefaultId || tipoDePago?.data?.formasPagoIds?.length ? await FormaPago.find({ _id: { $in: [tipoDePago.data.formaPagoDefaultId, ...(tipoDePago.data.formasPagoIds || [])].filter(Boolean) } }).lean() : [];
            const delTipo = formasDelTipo(formas.map((f) => ({ ...f, _id: String(f._id) })), tipoDePago?.data);
            const rechazo = rechazoPorDatosBancarios(delTipo, user.metadata);
            if (rechazo)
                return res.status(422).json({ error: rechazo });
        }
        contract.shiftId = sanitizeId(contract.shiftId);
        if (contract.shiftId && contract.fecha_alta_contrato) {
            const newStart = new Date(contract.fecha_alta_contrato);
            const newEnd = contract.fecha_baja_contrato ? new Date(contract.fecha_baja_contrato) : new Date("2100-01-01");
            // Only check OTHER projects, never block same-project saves
            const existingUserAssignments = await UserProject.find({
                userId,
                projectId: { $ne: new Types.ObjectId(projectId) },
            }).lean();
            for (const assignment of existingUserAssignments) {
                for (const c of assignment.contracts) {
                    if (c.shiftId && String(c.shiftId) === String(contract.shiftId)) {
                        const exStart = new Date(c.fecha_alta_contrato);
                        const exEnd = c.fecha_baja_contrato ? new Date(c.fecha_baja_contrato) : new Date("2100-01-01");
                        // Overlap condition: (StartA <= EndB) and (EndA >= StartB)
                        if (newStart <= exEnd && newEnd >= exStart) {
                            return res.status(409).json({
                                // Con el período del contrato que choca y el turno: sin eso no se sabe qué fechas mover.
                                error: `Esta persona ya tiene el mismo turno en el proyecto "${assignment.nombre_proyecto || 'otro proyecto'}" del ${fechaDDMMAAAA(c.fecha_alta_contrato)} al ${c.fecha_baja_contrato ? fechaDDMMAAAA(c.fecha_baja_contrato) : "(sin fecha de baja)"}, y las fechas elegidas se superponen. Cambiá las fechas o el turno.`,
                                details: {
                                    projectName: assignment.nombre_proyecto,
                                    startDate: c.fecha_alta_contrato,
                                    endDate: c.fecha_baja_contrato
                                }
                            });
                        }
                    }
                }
            }
        }
        // Resolve role frame name. El wizard toma los roles frame de la colección `roles_frame`, pero acá
        // el catálogo `infos` (type: "role-frame") puede no tenerlos → se honra el nombre que manda el
        // cliente, con fallback al lookup en `infos` (para flujos viejos / sync FRAME).
        let rolFrameName = "";
        if (contract.rol_frame_id) {
            const rfInfo = await Info.findOne({ type: "role-frame", "data.rol.id": Number(contract.rol_frame_id) }).lean();
            if (rfInfo)
                rolFrameName = rfInfo.name;
        }
        if (!rolFrameName && contract.nombre_rol_frame)
            rolFrameName = String(contract.nombre_rol_frame);
        // Sanitize areaShiftAssignments to ensure valid ObjectIds
        let sanitizedAssignments = [];
        if (contract.areaShiftAssignments && Array.isArray(contract.areaShiftAssignments)) {
            sanitizedAssignments = contract.areaShiftAssignments
                .map((asa) => ({
                areaId: isValidId(asa.areaId) ? new Types.ObjectId(asa.areaId) : null,
                shiftIds: (asa.shiftIds || []).filter(isValidId).map((id) => new Types.ObjectId(id)),
                // La sede de la fila, si la tiene (se conserva en el contrato y en `teamConfig`).
                ...(sedeDe(asa.sedeId) ? { sedeId: sedeDe(asa.sedeId) } : {}),
            }))
                .filter((asa) => asa.areaId !== null);
        }
        // Empresas (contrato / release) elegidas para este miembro: resolvemos la razón social
        // para guardarla junto al id (parity con los otros nombre_*; útil para el detalle y el PDF).
        const empresaContratoDoc = contract.empresaContratoId ? await Company.findById(contract.empresaContratoId).select("razonSocial").lean() : null;
        const empresaReleaseDoc = contract.empresaReleaseId ? await Company.findById(contract.empresaReleaseId).select("razonSocial").lean() : null;
        /*
          LAS JORNADAS QUE FIJA EL TIPO DE CONTRATO SE RESPETAN SIEMPRE («Cantidad de jornadas» de su ABM;
          un plazo fijo, 30). El formulario ya las usa, pero arma sus cuentas con catálogos que llegan de a
          uno: una aprobación se guardó con las 27 del calendario de octubre en vez de las 30 del tipo, y
          con el importe recalculado para abajo. Acá se corrige a la fuerza, y el sueldo en mano se rehace con
          el importe por jornada (que es lo que se pidió). No aplica a los tipos por días sueltos.
    
          Con la MISMA cuenta que el formulario (`jornadasFijadasPorElTipo`, regla del 19/10/2026): un mes
          completo vale lo que dice el tipo; un tramo de mes, los días que trabaja en él. Antes se ponían
          las del tipo enteras: un Servicios del 1 al 9 de octubre (7 jornadas, total $510.000) se guardaba
          con 22 y el sueldo en mano pasaba a ser el mensual ($1.602.857); al reabrirlo, el formulario
          mostraba eso hasta que se tocaba algo (30/10/2026).
        */
        /*
          EL PUESTO DESEMPEÑADO ELEGIDO EN EL FORMULARIO. Vacío = el contrato hereda el que le toca, que
          es lo normal. Si viene uno, tiene que existir y estar activo en el catálogo (misma regla que el
          Rol Empresa y el convenio): un código inventado terminaría en un registro que ARCA rechaza.
        */
        if (contract.puestoDesempenado !== undefined) {
            const puesto = await puestoParaGuardar(contract.puestoDesempenado);
            if (puesto.error) {
                res.status(400).json({ error: puesto.error });
                return;
            }
            contract.puestoDesempenado = puesto.valor || "";
        }
        const tipoContrato = isValidId(contract.contrato_id) ? await Contrato.findById(contract.contrato_id).select(CAMPOS_DEL_TIPO_PARA_IMPORTES).lean() : null;
        const fijas = jornadasQueFijaElTipo(contract, tipoContrato);
        // Salvo que se hayan ajustado a mano en el alta, con motivo (12/11/2026): ésas se respetan.
        contract.jornadas_ajustadas = !!contract.jornadas_ajustadas && Number(contract.cantidad_jornadas_laborales) > 0;
        if (!contract.jornadas_ajustadas)
            contract.motivo_ajuste_jornadas = "";
        if (fijas !== null && !contract.jornadas_ajustadas && Number(contract.cantidad_jornadas_laborales) !== fijas)
            contract.cantidad_jornadas_laborales = fijas;
        // Los sueldos, con la misma cuenta que la solicitud del móvil y el formulario (ver `sueldosConEscala`).
        if (Number(contract.sueldo_jornada) > 0 || tipoContrato?.data?.importesEnCero)
            Object.assign(contract, await sueldosConEscala(contract, tipoContrato));
        /*
          LA MODALIDAD (Presencial, Remoto…). Vacía = la por defecto del tenant: la regla es «por defecto,
          presencial», y así queda escrita en el contrato en vez de depender de cómo se lea después. Una
          apagada se acepta sólo si es la que el contrato ya tenía.
        */
        const modalidad = await modalidadParaGuardar(project.tenantId, contract.modalidadId, contratoPrevio?.modalidadId);
        if ("error" in modalidad) {
            res.status(400).json({ error: modalidad.error });
            return;
        }
        Object.assign(contract, modalidad);
        // El motivo de baja para ARCA y la fecha de telegrama (sólo con renuncia): `compartido/arca/motivoBaja.ts`.
        if (contract.motivoBajaArca !== undefined || contract.fechaTelegramaBaja !== undefined) {
            try {
                const codigos = new Set((await ArcaSituacionBaja.find().select("externalId").lean()).map((d) => String(d.externalId || "").trim()).filter(Boolean));
                Object.assign(contract, motivoDeBajaParaGuardar({ motivo: contract.motivoBajaArca, fechaTelegrama: contract.fechaTelegramaBaja }, codigos));
            }
            catch (e) {
                res.status(400).json({ error: String(e?.message || e) });
                return;
            }
        }
        const enrichedContract = {
            ...contract,
            /*
              La clave del contrato NO viene del cliente (etapa 2): un contrato copiado de otro proyecto la
              traería repetida. Al editar, el modelo le devuelve la del contrato que reemplaza; uno nuevo recibe
              una nueva (ver `clavesAPoner`).
            */
            contratoKey: undefined,
            empresaContratoId: contract.empresaContratoId || null,
            empresaReleaseId: contract.empresaReleaseId || null,
            nombre_empresa_contrato: empresaContratoDoc?.razonSocial || "",
            nombre_empresa_release: empresaReleaseDoc?.razonSocial || "",
            areaShiftAssignments: sanitizedAssignments,
            nombre_sede: sede?.name || "Sin sede",
            nombre_categoria_sat: cat?.name || "Sin categoria",
            nombre_estado_empleado: estado?.name || "Activo",
            nombre_contrato: contract.nombre_contrato || tipo?.name || "Sin tipo",
            nombre_area: area?.name || "Sin área",
            nombre_turno: shift?.name || "Sin turno",
            nombre_rol_frame: rolFrameName || "Sin rol frame",
            fecha_carga: new Date().toISOString(),
            nombre_proyecto: project.name,
            proyecto_id: project.metadata?.id || project.externalId,
            empleado_id: user.metadata?.id,
        };
        /*
          APROBAR UNA SOLICITUD: la solicitud y quien recibe el contrato pueden ser DOS documentos.
    
          Una solicitud cargada desde la app es un usuario de paso (`solicitud_…@pending.com`) que apunta a
          la persona real en `metadata.solicitudUserId`; el contrato va en la ficha de ESA persona. Por eso
          `approveSolicitud` llega como el id de la solicitud: dando por sentado que era el mismo usuario,
          el contrato terminaba en el usuario de paso y la persona seguía sin contrato.
    
          Se sigue aceptando `true` para las solicitudes que no apuntan a nadie —el alta crea a la persona,
          así que solicitud y usuario son el mismo documento— y para un front que todavía no se actualizó.
        */
        const idSolicitud = typeof approveSolicitud === "string" && Types.ObjectId.isValid(approveSolicitud) ? String(approveSolicitud) : approveSolicitud ? String(userId) : "";
        /*
          El contrato de una aprobación queda atado a su solicitud: así, borrar la solicitud aprobada borra
          ESTE contrato y no otro de la misma persona (ver `borrarContratoDeSolicitud`). No se toma del
          cliente: lo pone la aprobación, y al editar el contrato se arrastra del anterior (más abajo).
        */
        /*
          LA SOLICITUD TIENE QUE SER DE ESTA PERSONA (15/12/2026). Un bug de la app guardó solicitudes con el
          nombre de una persona y el `solicitudUserId` de otra; al aprobarlas, el contrato se escribió en la
          ficha equivocada (13 casos en noviembre). Si la solicitud es otro documento, tiene que apuntar a
          quien recibe el contrato y llevar su nombre.
        */
        if (idSolicitud && idSolicitud !== String(userId)) {
            const sol = await User.findOne({ _id: idSolicitud, tenantId: req.tenantObjectId }).select("firstName lastName metadata.fullName metadata.solicitudUserId").lean();
            const apuntaA = String(sol?.metadata?.solicitudUserId || "");
            if (sol && ((apuntaA && apuntaA !== String(userId)) || !nombresCoinciden(nombreParaComparar(sol), nombreParaComparar(user)))) {
                return res.status(409).json({
                    code: "SOLICITUD_DE_OTRA_PERSONA",
                    error: `La solicitud es de «${nombreParaComparar(sol)}» y el contrato iría a ${nombreParaComparar(user)}. Corregí la persona de la solicitud antes de aprobarla.`,
                });
            }
        }
        delete enrichedContract.solicitudId;
        if (idSolicitud)
            enrichedContract.solicitudId = new Types.ObjectId(idSolicitud);
        // 2. Find or Create UserProject (assignment)
        // Search by internal IDs first, then also by external IDs to prevent duplicate key errors.
        // Sólo ids REALES de FRAME (> 0): quien entra por una solicitud no tiene legajo, y guardar un null
        // o un 0 lo hacía parecer un par de FRAME (ver el índice en models/UserProject.ts).
        const idFrame = (v) => (Number(v) > 0 ? Number(v) : undefined);
        const extProjId = idFrame(enrichedContract.proyecto_id);
        const extEmpId = idFrame(enrichedContract.empleado_id);
        // Lo que cambie del equipo (área/turno, rol), para el historial (`registrarCambiosDelEquipo`).
        const cambiosDelEquipo = [];
        let userProject = await UserProject.findOne({
            $or: [
                { projectId, userId },
                ...(extProjId && extEmpId ? [{ externalProjectId: extProjId, externalEmployeeId: extEmpId }] : []),
            ],
        });
        if (!userProject) {
            if (tieneRol(rolFrameName))
                cambiosDelEquipo.push({ userId: user._id, campo: "rol", antes: "", despues: rolFrameName });
            userProject = new UserProject({
                projectId: project._id,
                userId: user._id,
                ...(extProjId ? { externalProjectId: extProjId } : {}),
                ...(extEmpId ? { externalEmployeeId: extEmpId } : {}),
                nombre_proyecto: project.name,
                nombre_rol_frame: rolFrameName,
                contracts: [enrichedContract.solicitudId ? enrichedContract : { ...enrichedContract, origen: "agregar_miembro" }],
            });
        }
        else {
            // Índice explícito (editar una tarjeta puntual del modal de contratos) → actualizar ESE contrato.
            const idxNum = Number(contractIndex);
            const hasExplicitIndex = contractIndex !== undefined && contractIndex !== null && Number.isInteger(idxNum) && idxNum >= 0 && idxNum < userProject.contracts.length;
            // El wizard no conoce altaDocumentoUrl/altaDocumentoNombre (no hay campo para eso en el form),
            // así que `enrichedContract` nunca los trae. Como acá se reemplaza el subdocumento ENTERO, hay
            // que arrastrar el valor previo o el upload de "Alta AFIP/Servicios" desaparece en cuanto se
            // edite cualquier otra cosa del contrato.
            // Una lápida (contrato anulado) no se edita: guardar encima la «resucitaría» (etapa 2b).
            if (hasExplicitIndex && esLapida(userProject.contracts[idxNum])) {
                res.status(409).json({ error: "Ese contrato está anulado: no se puede editar." });
                return;
            }
            // «isUpdate» sin índice reemplaza el ÚLTIMO contrato: el último de verdad, no una lápida.
            const ultimoReal = ultimoNoAnulado(userProject.contracts);
            /*
              UNA SOLICITUD, UN CONTRATO (19/11/2026). Aprobar de nuevo una solicitud que ya tiene su contrato
              en este vínculo agregaba otro (Bifulco el 11/11, un mes después; Paccoret el 08/10, a 4 s): el
              mismo `solicitudId` en dos contratos, cada uno con recibos o ARCA propios. Ningún flujo legítimo
              reusa el `solicitudId` —la renovación pide una solicitud nueva y la copia de contratos lo
              descarta (`NO_SE_COPIAN`)—, así que se frena: sólo se puede guardar sobre ESE contrato. El 409
              dice cuál es, para que el formulario ofrezca abrirlo y editarlo. Una lápida no cuenta (el
              contrato anulado ya no es el de la solicitud). Es por vínculo: la misma solicitud aprobada en
              otro proyecto es otro contrato.
            */
            if (idSolicitud) {
                const destino = hasExplicitIndex ? idxNum : isUpdate && ultimoReal >= 0 ? ultimoReal : -1;
                const yaTiene = contratoQueYaTieneLaSolicitud(userProject.contracts, idSolicitud, destino);
                if (yaTiene >= 0) {
                    const c = userProject.contracts[yaTiene];
                    const dia = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : fechaISO(v));
                    res.status(409).json({
                        error: `Esta solicitud ya tiene su contrato (${c.nombre_contrato || "contrato"}, alta ${dia(c.fecha_alta_contrato) || "—"}). Aprobarla de nuevo crearía un segundo contrato: si hay que cambiar algo, se edita ése.`,
                        codigo: "SOLICITUD_YA_TIENE_CONTRATO",
                        contrato: { projectId: String(project._id), userId: String(user._id), contractIndex: yaTiene, contratoKey: c.contratoKey ? String(c.contratoKey) : null, nombre_contrato: c.nombre_contrato || "", fecha_alta_contrato: dia(c.fecha_alta_contrato) || "", fecha_baja_contrato: dia(c.fecha_baja_contrato) || "" },
                    });
                    return;
                }
            }
            const prevContract = hasExplicitIndex ? userProject.contracts[idxNum] : isUpdate && ultimoReal >= 0 ? userProject.contracts[ultimoReal] : null;
            if (prevContract) {
                if (enrichedContract.altaDocumentoUrl === undefined)
                    enrichedContract.altaDocumentoUrl = prevContract.altaDocumentoUrl;
                if (enrichedContract.altaDocumentoNombre === undefined)
                    enrichedContract.altaDocumentoNombre = prevContract.altaDocumentoNombre;
                if (enrichedContract.solicitudId === undefined && prevContract.solicitudId)
                    enrichedContract.solicitudId = prevContract.solicitudId;
                // Editar no le cambia el origen al contrato.
                if (prevContract.origen)
                    enrichedContract.origen = prevContract.origen;
                // La baja que trajo ARCA (etapa 3, paso 2) conserva de dónde salió mientras la baja siga siendo ésa.
                if (prevContract.origenBaja && fechaISO(String(enrichedContract.fecha_baja_contrato || "")) === fechaISO(String(prevContract.fecha_baja_contrato || ""))) {
                    enrichedContract.origenBaja = prevContract.origenBaja;
                    enrichedContract.bajaArca = prevContract.bajaArca;
                }
                // El motivo de baja se puede cargar desde Bajas ARCA: un guardado que no lo manda no lo borra.
                for (const campo of ["motivoBajaArca", "fechaTelegramaBaja"]) {
                    if (enrichedContract[campo] === undefined && prevContract[campo] !== undefined)
                        enrichedContract[campo] = prevContract[campo];
                }
                // Lo de Firma digital tampoco lo conoce el wizard: los PDFs generados, si ya se envió a firmar y
                // el texto de Contrato/Release custom. Sin arrastrarlos, editar el contrato borraba el texto
                // escrito y dejaba un trámite ya enviado como si nunca se hubiera enviado.
                for (const campo of CAMPOS_FIRMA_DIGITAL) {
                    if (enrichedContract[campo] === undefined && prevContract[campo] !== undefined)
                        enrichedContract[campo] = prevContract[campo];
                }
            }
            if (hasExplicitIndex) {
                userProject.contracts[idxNum] = enrichedContract;
            }
            else if (isUpdate && ultimoReal >= 0) {
                userProject.contracts[ultimoReal] = enrichedContract;
            }
            else {
                // Contrato NUEVO desde «Agregar miembro»: se marca, porque Contratos lista sólo los creados en
                // WeProdu (Solicitudes o esto) y no los importados de FRAME/WP. Los de Solicitudes ya traen `solicitudId`.
                if (!enrichedContract.solicitudId)
                    enrichedContract.origen = "agregar_miembro";
                userProject.contracts.push(enrichedContract);
            }
            userProject.markModified("contracts");
            userProject.projectId = project._id;
            userProject.userId = user._id;
            if (extProjId)
                userProject.externalProjectId = extProjId;
            if (extEmpId)
                userProject.externalEmployeeId = extEmpId;
            // El rol del equipo no sigue al último contrato guardado (una jornada con otro rol, una tarjeta vieja
            // o una aprobación lo pisaban): se completa si no tiene, o se cambia si el wizard lo pide.
            const rolNuevo = rolDelEquipoTrasGuardar(userProject.nombre_rol_frame, rolFrameName, actualizarEquipo.rol);
            if (rolNuevo !== null) {
                cambiosDelEquipo.push({ userId: user._id, campo: "rol", antes: userProject.nombre_rol_frame || "", despues: rolNuevo });
                userProject.nombre_rol_frame = rolNuevo;
            }
        }
        await userProject.save();
        // Un contrato de franco aprobado después del parte: se revisan los partes de sus días (compensatorios, 16/12/2026).
        resincronizarPorContratoSinFallar(req.tenantObjectId, project._id, enrichedContract, req.user?.userId);
        /*
          La obra social se valida contra ARCA EN SEGUNDO PLANO, ahora que el contrato existe (ver
          `colaObrasSociales.ts`): cuando alguien abra Contratos, el dato ya está. No espera ni tira —la
          cola junta lo que llegue en los próximos segundos en una sola corrida—, así que crear el contrato
          tarda lo mismo que antes. El botón «Validar obra social» queda como reintento.
        */
        encolarSiCorresponde({ tenantObjectId: req.tenantObjectId, usuarioId: req.user?.userId, cuit: user.metadata?.cuit, contrato: enrichedContract });
        // 3. Sync internal arrays in Project and User
        // Update assignedUsers
        if (!project.assignedUsers.some(id => id.toString() === user._id.toString())) {
            project.assignedUsers.push(user._id);
        }
        /*
          EL ÁREA/TURNO DEL EQUIPO, SÓLO SI CORRESPONDE (ver `compartido/configDelEquipo.ts`). Antes se
          reemplazaba la fila entera en cada guardado: abrir el wizard para tocar otra cosa, editar una
          tarjeta vieja o aprobar una solicitud le cambiaba el área al miembro, y de paso perdía su horario
          propio y volvía `canRegister`/`useProjectSchedule` a true.
        */
        const filaDelDoc = (project.teamConfig || []).find((c) => c.userId.toString() === user._id.toString());
        const filaPrevia = filaDelDoc ? filaDelDoc.toObject?.() ?? filaDelDoc : null;
        const filaNueva = filaDelEquipoTrasGuardar(filaPrevia, {
            areaId: isValidId(contract.areaId) ? new Types.ObjectId(contract.areaId) : undefined,
            shiftId: isValidId(contract.shiftId) ? new Types.ObjectId(contract.shiftId) : undefined,
            areaShiftAssignments: sanitizedAssignments,
        }, actualizarEquipo.areas);
        await project.save();
        /*
          LA FILA SE ESCRIBE POR PERSONA, NO POR POSICIÓN (30/10/2026). Reemplazar `teamConfig[N]` en el
          documento cargado pisaba la fila de OTRO miembro si en el medio alguien sacaba a una persona del
          equipo (el array se corre). Ahora es un update a la base que busca la fila por `userId`.
        */
        if (filaNueva) {
            const marca = { updatedBy: req.user?.userId && Types.ObjectId.isValid(req.user.userId) ? new Types.ObjectId(req.user.userId) : undefined, updatedAt: new Date() };
            const campos = { areaId: filaNueva.areaId, shiftId: filaNueva.shiftId, areaShiftAssignments: sanitizedAssignments, ...marca };
            const ponerEnLaFila = () => Project.updateOne({ _id: project._id }, { $set: Object.fromEntries(Object.entries(campos).map(([k, v]) => [`teamConfig.$[f].${k}`, v])) }, { arrayFilters: [{ "f.userId": user._id }] });
            if (filaPrevia)
                await ponerEnLaFila();
            else {
                const r = await Project.updateOne({ _id: project._id, "teamConfig.userId": { $ne: user._id } }, { $push: { teamConfig: { userId: user._id, canRegister: true, useProjectSchedule: true, ...campos } } });
                // Otro pedido le creó la fila mientras tanto: se completa ésa.
                if (!r.modifiedCount)
                    await ponerEnLaFila();
            }
            cambiosDelEquipo.push({ userId: user._id, campo: "areas", antes: JSON.parse(firmaDeAreas(filaPrevia?.areaShiftAssignments)), despues: JSON.parse(firmaDeAreas(sanitizedAssignments)) });
        }
        await registrarCambiosDelEquipo({
            tenantId: req.tenantObjectId,
            projectId: project._id,
            porUserId: req.user?.userId,
            origen: idSolicitud ? "assign-member:aprobar" : isUpdate || (contractIndex !== undefined && contractIndex !== null && contractIndex !== "") ? "assign-member:editar" : "assign-member:nuevo",
            payload: { contractIndex, isUpdate: !!isUpdate, approveSolicitud: approveSolicitud || null, actualizarEquipo, rol_frame_id: contract.rol_frame_id ?? null, nombre_rol_frame: rolFrameName, areaShiftAssignments: contract.areaShiftAssignments ?? null },
            cambios: cambiosDelEquipo,
        });
        // Update User metadata and projectIds
        const userUpdate = {
            $addToSet: {
                projectIds: project._id,
                "metadata.projects": userProject._id,
            },
        };
        // Marcar la solicitud aprobada (`idSolicitud` se resolvió arriba, al armar el contrato).
        let solicitudAprobada = null;
        if (idSolicitud) {
            // Quien recibe el contrato queda activo: ya está contratado y tiene que poder entrar.
            userUpdate.$set = { "metadata.activo": true };
            if (idSolicitud === String(userId)) {
                userUpdate.$set["metadata.isSolicitud"] = false;
                userUpdate.$set["metadata.solicitudStatus"] = "aprobada";
                solicitudAprobada = user;
            }
            else {
                solicitudAprobada = await User.findOneAndUpdate({ _id: idSolicitud, tenantId: req.tenantObjectId }, { $set: { "metadata.isSolicitud": false, "metadata.solicitudStatus": "aprobada" } });
            }
        }
        await User.findByIdAndUpdate(userId, userUpdate);
        // Quien recibe el contrato cuenta como usuario del tenant. Si era la solicitud misma (persona nueva),
        // entra recién ahora; si ya existía, ya contaba y esto no hace nada (ver `services/conteoUsuariosTenant.ts`).
        if (idSolicitud)
            await sumarAlConteo(req.tenantObjectId, userId);
        // Editar después un contrato que vino de una solicitud también la alinea (al aprobar se hace más abajo).
        const solicitudDelContrato = enrichedContract.solicitudId;
        if (!idSolicitud && solicitudDelContrato) {
            const alineada = await solicitudSegunElContrato(enrichedContract);
            if (Object.keys(alineada).length)
                await User.updateOne({ _id: solicitudDelContrato, tenantId: req.tenantObjectId }, { $set: alineada });
        }
        /*
          AVISARLE A QUIEN PIDIÓ EL ALTA que se aprobó.
    
          Cierra el circuito que abre la solicitud: quien la cargó desde la app se enteraba sólo si volvía
          a mirar la pantalla. Va después de guardar todo, porque lo que se avisa es un contrato que ya está.
        */
        if (solicitudAprobada) {
            /*
              QUÉ SE LE CORRIGIÓ AL APROBARLA, guardado en la solicitud.
      
              Aprobar rara vez es sólo decir que sí: quien aprueba abre el alta y arregla lo que venga mal.
              Esa corrección se perdía —la solicitud quedaba «APROBADA» a secas— y quien la cargó seguía
              creyendo que se contrató lo que pidió, así que la próxima la cargaba igual. Acá queda, junto
              con lo que quien aprueba le quiera explicar, para que se lea desde la app.
      
              `solicitudAprobada` se leyó ANTES de marcarla aprobada (el `findOneAndUpdate` de arriba
              devuelve el documento previo), así que su `metadata` todavía es lo que se pidió.
            */
            const cambios = await cambiosAlAprobar(solicitudAprobada.metadata, enrichedContract, project);
            const comentario = typeof comentarioRevision === "string" ? comentarioRevision.trim().slice(0, 2000) : "";
            if (cambios.length > 0 || comentario) {
                const quienAprueba = await User.findById(req.user.userId).select("firstName lastName metadata.fullName").lean();
                await User.updateOne({ _id: solicitudAprobada._id }, { $set: { "metadata.solicitudRevision": { cambios, comentario, porNombre: nombreDePersona(quienAprueba), el: new Date() } } });
            }
            // Lo pedido ya quedó en la revisión: la solicitud pasa a decir lo que se contrató (ver `solicitudSegunElContrato`).
            const alineada = await solicitudSegunElContrato(enrichedContract);
            if (Object.keys(alineada).length)
                await User.updateOne({ _id: solicitudAprobada._id }, { $set: alineada });
            /*
              AVISARLE A QUIEN PIDIÓ EL ALTA.
      
              El aviso dice si además hay algo para leer: «aprobada» y «aprobada con tres cambios» piden
              cosas distintas de quien la cargó, y sin decirlo nadie vuelve a abrir una solicitud que ya
              salió bien.
            */
            const hayQueLeer = cambios.length > 0 ? ` Se le ${cambios.length === 1 ? "cambió 1 dato" : `cambiaron ${cambios.length} datos`} al aprobarla${comentario ? ", con un comentario" : ""}.` : comentario ? " Te dejaron un comentario." : "";
            await notificar({
                tenantId: req.tenantObjectId,
                destinatarios: [solicitudAprobada.metadata?.solicitudCreadaPor],
                type: NOVEDAD_SOLICITUD_APROBADA,
                title: "Solicitud aprobada",
                refId: solicitudAprobada._id,
                message: `${nombreDePersona(solicitudAprobada)} ya tiene contrato en ${project.name}.${hayQueLeer}`,
                excepto: req.user.userId,
            });
        }
        res.json({ message: isUpdate ? "Member updated successfully" : "Member assigned successfully", userProject });
    }
    catch (error) {
        // Handle duplicate key error by finding the existing document and updating it
        if (error.code === 11000) {
            try {
                console.log("[AssignMember] E11000 duplicate key, attempting findOneAndUpdate fallback...");
                const { projectId } = req.params;
                const { userId, contract, isUpdate: isUpd } = req.body;
                /*
                  El documento con el que chocó. Buscaba además por `contract.externalProjectId/EmployeeId`,
                  campos que el contrato NO tiene (son `proyecto_id`/`empleado_id`): los dos llegaban undefined
                  y esa rama podía encontrar la asignación de OTRA persona —cualquiera sin ids de FRAME— y
                  reescribirle el proyecto y la persona. Ahora el par de FRAME entra sólo si es real.
                */
                const extP = Number(contract?.proyecto_id) > 0 ? Number(contract.proyecto_id) : null;
                const extE = Number(contract?.empleado_id) > 0 ? Number(contract.empleado_id) : null;
                const existing = await UserProject.findOne({
                    $or: [{ projectId, userId }, ...(extP && extE ? [{ externalProjectId: extP, externalEmployeeId: extE }] : [])],
                });
                if (existing) {
                    // Update the existing document's internal IDs to match
                    existing.projectId = new Types.ObjectId(projectId);
                    existing.userId = new Types.ObjectId(userId);
                    await existing.save();
                    return res.json({ message: "Member updated successfully (resolved conflict)", userProject: existing });
                }
            }
            catch (retryError) {
                console.error("Assign member retry also failed:", retryError);
            }
        }
        console.error("Assign member error CRASH:", error);
        res.status(500).json({
            error: "Internal server error during assignment",
            details: error.message
        });
    }
});
/*
  ANULAR UN CONTRATO (etapa 2b, 18/11/2026; ver `services/anulacionContrato.ts`). Reemplaza al borrado
  físico: el contrato queda entero en `contratos_anulados` y en su posición una lápida, así no se corren
  los demás. Si era el último contrato de verdad de la persona en el proyecto, el vínculo se borra como
  antes. Motivo obligatorio.
*/
async function anularDesdeRuta(req, res, origen, motivo) {
    const { projectId, userId, index } = req.params;
    const project = await Project.findOne({ _id: projectId, tenantId: req.tenantObjectId }).select("_id").lean();
    if (!project)
        return res.status(404).json({ error: "Project not found" });
    const up = await UserProject.findOne({ projectId, userId });
    if (!up)
        return res.status(404).json({ error: "No hay contratos para esta persona en el proyecto" });
    // Por clave cuando el cliente la manda: el índice es una posición. Una lápida no se encuentra (ya está anulado).
    const idx = resolverIndiceContrato(up, index);
    if (idx < 0)
        return res.status(400).json({ error: "Contrato no encontrado (o ya anulado)" });
    // Una presentación de altas en curso marca cada contrato por su POSICIÓN. La lápida no corre a nadie,
    // pero el contrato que se está presentando no puede desaparecer a mitad: se espera igual.
    const corrida = quienTiene(String(req.tenantObjectId));
    if (corrida && (corrida.tipo === "altas_masivas" || corrida.tipo === "carga_masiva")) {
        return res.status(409).json({ error: "Hay una presentación de altas en ARCA en curso. Esperá a que termine para anular contratos." });
    }
    if (up.contracts?.[idx]?.altaArcaPresentada?.resultado === "presentando") {
        return res.status(409).json({ error: "Este contrato se está presentando en ARCA ahora mismo: no se puede anular." });
    }
    try {
        const r = await anularContrato({ up, idx, tenantId: req.tenantObjectId, por: req.user?.userId, motivo, origen });
        return res.json({ message: origen === "delete_deprecado" ? "Contrato eliminado" : "Contrato anulado", anulado: true, ...r });
    }
    catch (e) {
        if (e instanceof AnulacionInvalida)
            return res.status(400).json({ error: e.message });
        throw e;
    }
}
// POST /projects/:projectId/members/:userId/contracts/:index/anular  { motivo }
router.post("/projects/:projectId/members/:userId/contracts/:index/anular", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        await anularDesdeRuta(req, res, "panel", String(req.body?.motivo || ""));
    }
    catch (error) {
        console.error("Anular contrato error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/** Lo justo para reconocer un contrato en pantalla. */
const resumenDeContrato = (c) => ({
    contratoKey: c?.contratoKey ? String(c.contratoKey) : null,
    nombre_contrato: c?.nombre_contrato || "",
    fecha_alta_contrato: c?.fecha_alta_contrato || "",
    fecha_baja_contrato: c?.fecha_baja_contrato || "",
    nombre_empresa_contrato: c?.nombre_empresa_contrato || "",
    nombre_estado_empleado: c?.nombre_estado_empleado || "",
});
/** El vínculo y la posición de un contrato del panel (por clave o por posición). Responde el error si no está. */
async function contratoDelPanel(req, res) {
    const { projectId, userId, index } = req.params;
    const project = await Project.findOne({ _id: projectId, tenantId: req.tenantObjectId }).select("_id").lean();
    if (!project) {
        res.status(404).json({ error: "Project not found" });
        return null;
    }
    const up = await UserProject.findOne({ projectId, userId });
    if (!up) {
        res.status(404).json({ error: "No hay contratos para esta persona en el proyecto" });
        return null;
    }
    const idx = resolverIndiceContrato(up, index);
    if (idx < 0) {
        res.status(400).json({ error: "Contrato no encontrado (o ya anulado)" });
        return null;
    }
    return { up, idx };
}
/*
  GET .../contracts/:index/referencias — LO QUE HAY QUE SABER ANTES DE ANULAR (la vista previa del panel,
  el equivalente del dry-run de `anularContratos.ts`): si ARCA lo frena, qué cuelga de su posición, si es
  el último contrato de la persona en el proyecto, y a qué otros contratos se le pueden mover los recibos.
*/
router.get("/projects/:projectId/members/:userId/contracts/:index/referencias", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        const encontrado = await contratoDelPanel(req, res);
        if (!encontrado)
            return;
        const { up, idx } = encontrado;
        const c = up.contracts[idx];
        const resultadoArca = String(c?.altaArcaPresentada?.resultado || "");
        const referencias = await referenciasDeContrato(up._id, idx);
        res.json({
            posicion: idx,
            contrato: resumenDeContrato(c),
            arca: { resultado: resultadoArca, bloquea: ["presentada", "indeterminado", "presentando"].includes(resultadoArca) },
            referencias,
            esUltimoContrato: !up.contracts.some((x, i) => i !== idx && !esLapida(x)),
            // Adónde se pueden mover sus recibos: los otros contratos de verdad del MISMO vínculo.
            destinosParaRecibos: up.contracts.map((x, i) => ({ index: i, ...resumenDeContrato(x), anulado: esLapida(x) })).filter((x) => x.index !== idx && !x.anulado),
        });
    }
    catch (error) {
        console.error("Referencias de contrato error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  POST .../contracts/:index/mover-recibos  { destino: <posición o contratoKey> } — mueve los recibos de
  sueldo de este contrato a otro de la MISMA persona en el MISMO proyecto (p. ej. quedaron atados al
  contrato duplicado que hay que anular). Queda en el log con quién y qué.
*/
router.post("/projects/:projectId/members/:userId/contracts/:index/mover-recibos", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        const encontrado = await contratoDelPanel(req, res);
        if (!encontrado)
            return;
        const { up, idx } = encontrado;
        const destino = resolverIndiceContrato(up, String(req.body?.destino ?? ""));
        if (destino < 0)
            return res.status(400).json({ error: "El contrato de destino no existe (o está anulado)." });
        if (destino === idx)
            return res.status(400).json({ error: "El destino es el mismo contrato." });
        const r = await moverRecibos(up._id, idx, destino);
        console.log(`[mover-recibos] ${up._id}: ${r.movidos} recibos y ${r.lotesMovidos} lotes de #${idx} (${up.contracts[idx]?.contratoKey}) a #${destino} (${up.contracts[destino]?.contratoKey}) por ${req.user?.userId}. Recibos: ${r.recibos.join(",") || "—"}`);
        res.json({ ok: true, movidos: r.movidos, lotesMovidos: r.lotesMovidos });
    }
    catch (error) {
        console.error("Mover recibos error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  POST .../contracts/:index/cerrar-sin-firma  { motivo } — TERMINA EL CIRCUITO SIN FIRMA: los documentos
  no se mandan a firmar y el contrato pasa al estado final así como está (ver `services/cierreSinFirma.ts`).
*/
router.post("/projects/:projectId/members/:userId/contracts/:index/cerrar-sin-firma", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        const encontrado = await contratoDelPanel(req, res);
        if (!encontrado)
            return;
        try {
            const r = await cerrarSinFirma({ up: encontrado.up, idx: encontrado.idx, motivo: String(req.body?.motivo || ""), por: req.user?.userId });
            res.json({ ok: true, ...r });
        }
        catch (e) {
            if (e instanceof CierreInvalido)
                return res.status(409).json({ error: e.message });
            throw e;
        }
    }
    catch (error) {
        console.error("Cerrar sin firma error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  DELETE /projects/:projectId/members/:userId/contracts/:index — DEPRECADO (etapa 2b). Sigue respondiendo
  igual para no romper a los clientes que lo usan, pero ya NO borra: anula (lápida + archivo), porque el
  borrado físico corría las posiciones. Usar POST .../anular, que pide motivo.
  Mismo permiso que POST .../anular: una puerta sin llave al lado de la restringida, haciendo lo mismo,
  era peor que cualquiera de las dos. Si aparece un 403 inesperado, el aviso de deprecación dice quién llamó.
*/
/** El aviso va ANTES del permiso: así también queda registrado quién recibe un 403 (un cliente que quedó afuera). */
const avisoDeleteDeprecado = (req, res, next) => {
    res.setHeader("Deprecation", "true");
    res.setHeader("Link", `</api/v1/projects/${req.params.projectId}/members/${req.params.userId}/contracts/${req.params.index}/anular>; rel="successor-version"`);
    console.warn(`[DEPRECADO] DELETE de contrato ${req.params.projectId}/${req.params.userId}#${req.params.index} por ${req.user?.userId} (${req.get("user-agent") || "sin user-agent"}): se anula si tiene permiso (usar POST .../anular).`);
    next();
};
router.delete("/projects/:projectId/members/:userId/contracts/:index", requireTenant, authenticateToken, avisoDeleteDeprecado, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        await anularDesdeRuta(req, res, "delete_deprecado", String(req.body?.motivo || req.query?.motivo || "Eliminado desde el panel (DELETE deprecado, sin motivo)"));
    }
    catch (error) {
        console.error("Delete member contract error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// PATCH /projects/:projectId/members/:userId/contracts/:index/empresa-contrato - Actualiza SOLO la
// Empresa del Contrato de un contrato puntual (por índice), sin tocar el resto de sus campos — para
// poder elegirla desde la tabla (p. ej. "Alta temprana de ARCA") sin abrir el wizard de "Configurar
// Miembro" completo. `nombre_empresa_contrato` se deriva acá mismo, igual que en /assign-member.
router.patch("/projects/:projectId/members/:userId/contracts/:index/empresa-contrato", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const { projectId, userId, index } = req.params;
        const empresaContratoId = req.body?.empresaContratoId ? String(req.body.empresaContratoId) : "";
        const project = await Project.findOne({ _id: projectId, tenantId: req.tenantObjectId }).select("_id").lean();
        if (!project) {
            res.status(404).json({ error: "Project not found" });
            return;
        }
        const up = await UserProject.findOne({ projectId, userId });
        // Por `_id` cuando el cliente lo manda: el índice es una posición y puede haber cambiado.
        const idx = up ? resolverIndiceContrato(up, index) : -1;
        if (!up || idx < 0) {
            res.status(404).json({ error: "Contrato no encontrado" });
            return;
        }
        let nombreEmpresaContrato = "";
        /**
         * Aviso, no bloqueo: la obra social ya cargada puede no estar registrada por la empresa NUEVA.
         *
         * La regla "el RNOS tiene que estar entre las registradas por esa empleadora" es sobre el PAR
         * (obra social, empresa), así que también hay que mirarla cuando cambia la empresa — si no, se
         * evade cargando la obra social primero y eligiendo la empleadora después.
         *
         * Acá se avisa en vez de rechazar: el operador está eligiendo la EMPRESA, y negarle esa acción
         * por un dato cargado antes lo deja sin salida obvia. El bloqueo real está donde duele y no se
         * puede saltear: al generar el TXT.
         */
        let avisoObraSocial = "";
        if (empresaContratoId) {
            const empresa = await Company.findById(empresaContratoId).select("razonSocial obrasSocialesIds").lean();
            if (!empresa) {
                res.status(400).json({ error: "La empresa elegida no existe" });
                return;
            }
            nombreEmpresaContrato = empresa.razonSocial || "";
            const osIdContrato = up.contracts[idx].obraSocialId;
            const registradas = (empresa.obrasSocialesIds || []).map((id) => String(id));
            // Lista vacía = no se extrajo el padrón de esa empleadora. No se afirma nada sobre algo que no se sabe.
            if (osIdContrato && registradas.length > 0) {
                const os = await ObraSocial.findOne({ "data.id": Number(osIdContrato) }).select("_id name").lean();
                if (os && !registradas.includes(String(os._id))) {
                    avisoObraSocial = `La obra social de este contrato (${os.name}) no está entre las que ${nombreEmpresaContrato} tiene registradas ante ARCA. El alta se va a rechazar: registrala en la ficha de la empresa o constatá otra para este contrato.`;
                }
            }
        }
        /**
         * Quitar la empleadora BORRA todo lo que dependía de ella.
         *
         * Los tres datos que salen del padrón de ESE CUIT —sucursal, actividad y la validación de la obra
         * social— dejan de tener sujeto sin empleadora. El contrato quedaba mostrando una sucursal
         * elegida y una obra social en verde, fija y con fecha, mientras arriba decía "Falta elegir la
         * empleadora": datos que ya no se podían sostener y que nadie iba a revisar, justamente porque se
         * veían resueltos.
         *
         * NO se toca lo que es del contrato o de la persona: categoría, convenio, fechas y retribución no
         * dependen de quién emplea.
         *
         * Al CAMBIAR de empleadora, en cambio, no se borra nada acá: la sucursal nueva se valida en su
         * propio endpoint y el RNOS es de la PERSONA, así que sigue siendo el mismo. Lo que cambia es si
         * la empleadora nueva lo tiene registrado, y eso ya se avisa (`avisoObraSocial`) y lo marca el
         * checklist en rojo. Borrarlo obligaría a rehacer una tanda entera por corregir la empresa, que
         * es castigar a alguien por arreglar un error.
         */
        const quitandoEmpleadora = !empresaContratoId;
        const contratoPrevio = up.contracts[idx].toObject();
        up.contracts[idx] = {
            ...contratoPrevio,
            empresaContratoId: empresaContratoId || null,
            nombre_empresa_contrato: nombreEmpresaContrato,
            ...(quitandoEmpleadora
                ? {
                    sucursalArcaId: null,
                    actividadArca: "",
                    obraSocialId: null,
                    obraSocialOrigen: undefined,
                    obraSocialConstatadaEn: undefined,
                    obraSocialConstatadaEl: null,
                    obraSocialNoFigura: false,
                    obraSocialBloqueada: false,
                }
                : {}),
        };
        up.markModified("contracts");
        await up.save();
        // Con empleadora recién asignada, la obra social se valida en segundo plano (ver `colaObrasSociales.ts`).
        // El CUIL es de la persona y esta ruta no la tenía cargada: se busca sin frenar la respuesta.
        if (!quitandoEmpleadora) {
            const contratoGuardado = { ...contratoPrevio, empresaContratoId };
            void User.findOne({ _id: userId, tenantId: req.tenantObjectId })
                .select("metadata.cuit")
                .lean()
                .then((persona) => encolarSiCorresponde({ tenantObjectId: req.tenantObjectId, usuarioId: req.user?.userId, cuit: persona?.metadata?.cuit, contrato: contratoGuardado }))
                .catch(() => { });
        }
        // Se informa que se borró: es un efecto sobre OTRO campo, y en silencio se lee como que la
        // validación se perdió sola.
        const obraSocialLimpiada = quitandoEmpleadora && (contratoPrevio.obraSocialBloqueada === true || contratoPrevio.obraSocialId != null || contratoPrevio.obraSocialNoFigura === true);
        res.json({ empresaContratoId: empresaContratoId || null, nombre_empresa_contrato: nombreEmpresaContrato, avisoObraSocial, obraSocialLimpiada });
    }
    catch (error) {
        console.error("Update contract empresa-contrato error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/**
 * PATCH /projects/:projectId/members/:userId/contracts/:index/obra-social
 *
 * Fija la obra social de ESTE contrato (RNOS, pos. 40-45 del TXT). Body:
 *   { obraSocialId: number|null, origen: "constatada"|"manual", constatadaEn?: "sss"|"arca" }
 *   { noFigura: true, constatadaEn: "arca" }  ← se consultó y ARCA no devolvió obra social
 *   { ..., forzar: true }                     ← sobrescribir un valor ya sellado en ARCA
 *
 * Vive en el contrato y no en la persona: ARCA declara el RNOS en cada alta, y el dato caduca solo
 * por desregulación. Mandar `obraSocialId: null` la desfija y vuelve a resolver por la cascada
 * (convenio → excepción de la empresa → excluidos), que es el caso normal.
 *
 * VALIDACIÓN que no puede faltar: el RNOS tiene que estar entre las obras sociales que esa
 * empleadora tiene registradas ante ARCA. Sigue haciendo falta aunque el dato venga de ARCA: lo que
 * la pantalla de altas precompleta sale de la afiliación de la PERSONA (relaciones laborales
 * anteriores, con cualquier empleador), y no tiene por qué estar entre las que esta empleadora
 * declaró. Se avisa con 400 y el motivo, en vez de dejar pasar un dato que falla recién en la carga.
 */
router.patch("/projects/:projectId/members/:userId/contracts/:index/obra-social", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const { projectId, userId, index } = req.params;
        const obraSocialId = req.body?.obraSocialId === null || req.body?.obraSocialId === "" ? null : Number(req.body?.obraSocialId);
        const origen = String(req.body?.origen || "manual");
        const constatadaEn = req.body?.constatadaEn ? String(req.body.constatadaEn) : undefined;
        /**
         * "No figura en el padrón" es un RESULTADO de la consulta, no la ausencia de uno. Se guarda con
         * `obraSocialId: null` —porque no figurar significa que corresponde la del convenio— pero
         * sellando la fecha, así el contrato deja de pedir que se vuelva a consultar.
         */
        const noFigura = req.body?.noFigura === true;
        if (obraSocialId !== null && !Number.isFinite(obraSocialId)) {
            res.status(400).json({ error: "Obra social inválida" });
            return;
        }
        if (noFigura && (!constatadaEn || !["sss", "arca"].includes(constatadaEn))) {
            res.status(400).json({ error: "Falta indicar dónde se consultó: arca (Registrar Nuevas Altas) o sss (padrón de beneficiarios)" });
            return;
        }
        if (!noFigura && !["constatada", "manual"].includes(origen)) {
            res.status(400).json({ error: "Origen inválido" });
            return;
        }
        // El enum se valida en el SERVER y no solo en el cliente: un `origen: "constatada"` mandado a
        // mano pintaría de verde algo que nadie constató, y el verde es lo que hace que no se vuelva a
        // mirar. Lo mismo con la fuente: "sss" y "arca" no son etiquetas libres, significan cosas
        // distintas sobre cuánto se le puede creer al dato.
        if (origen === "constatada" && (!constatadaEn || !["sss", "arca"].includes(constatadaEn))) {
            res.status(400).json({ error: "Falta indicar dónde se constató: arca (Registrar Nuevas Altas) o sss (padrón de beneficiarios)" });
            return;
        }
        const project = await Project.findOne({ _id: projectId, tenantId: req.tenantObjectId }).select("_id").lean();
        if (!project) {
            res.status(404).json({ error: "Project not found" });
            return;
        }
        const up = await UserProject.findOne({ projectId, userId });
        // Por `_id` cuando el cliente lo manda: el índice puede haber cambiado mientras se constataba.
        const idx = up ? resolverIndiceContrato(up, index) : -1;
        if (!up || idx < 0) {
            res.status(404).json({ error: "Contrato no encontrado" });
            return;
        }
        const contrato = up.contracts[idx];
        /**
         * Lo que devolvió ARCA queda FIJO.
         *
         * Es la regla que pidió el negocio y tiene que vivir acá, no en la UI: ARCA es la autoridad que
         * después recibe el alta, así que su respuesta no se "mejora" con una elección a mano. Si el
         * campo quedara editable, un cambio posterior produciría un TXT que contradice al organismo que
         * lo va a validar — y el error aparecería recién en la carga, sin rastro de quién lo cambió.
         *
         * `forzar: true` es la única puerta, y existe por una razón concreta: el paso es manual y un
         * dígito mal tipeado quedaría clavado para siempre, sin más salida que editar la base a mano. El
         * cliente lo manda solo después de una confirmación explícita.
         */
        // Se lee el flag persistido. El fallback por `constatadaEn` cubre los contratos que se sellaron
        // antes de que el flag existiera: sin él, un valor viejo de ARCA quedaría editable.
        const selladaEnArca = contrato.obraSocialBloqueada === true || (contrato.obraSocialConstatadaEn === "arca" && (contrato.obraSocialId != null || contrato.obraSocialNoFigura === true));
        if (selladaEnArca && req.body?.forzar !== true) {
            const cuando = contrato.obraSocialConstatadaEl ? new Date(contrato.obraSocialConstatadaEl).toLocaleDateString("es-AR") : "";
            res.status(409).json({
                error: `La obra social de este contrato ya se constató en ARCA${cuando ? ` el ${cuando}` : ""} y queda fija. Si el dato está mal, desbloqueala y volvé a constatarla.`,
                selladaEnArca: true,
            });
            return;
        }
        if (obraSocialId !== null) {
            const os = await ObraSocial.findOne({ "data.id": obraSocialId }).select("_id name externalId").lean();
            if (!os) {
                res.status(400).json({ error: "Esa obra social no está en el catálogo. Cargala en Configuración → ARCA → Obras Sociales." });
                return;
            }
            // Solo se puede verificar si el contrato ya tiene empleadora. Sin ella no se sabe contra qué
            // padrón comparar, y no se inventa: se guarda igual y el checklist lo marca cuando se elija.
            if (contrato.empresaContratoId) {
                const empresa = await Company.findById(contrato.empresaContratoId).select("obrasSocialesIds razonSocial").lean();
                const registradas = (empresa?.obrasSocialesIds || []).map((id) => String(id));
                // Vacío = todavía no se extrajo el padrón de esa empleadora. No se bloquea por algo que no se sabe.
                if (registradas.length > 0 && !registradas.includes(String(os._id))) {
                    res.status(400).json({
                        error: `${os.name} no está entre las obras sociales que ${empresa?.razonSocial || "esta empleadora"} tiene registradas ante ARCA, así que el organismo va a rechazar el alta. Registrala en la ficha de la empresa (ARCA → Obras Sociales) y volvé a intentar.`,
                    });
                    return;
                }
            }
        }
        // "No figura" sella la consulta sin fijar obra social: el valor lo sigue poniendo el convenio.
        const sellaConstatacion = noFigura || (obraSocialId !== null && origen === "constatada");
        up.contracts[idx] = {
            ...contrato.toObject(),
            obraSocialId: noFigura ? null : obraSocialId,
            // Desfijarla borra también el rastro: dejar el origen de un valor que ya no está solo confunde.
            obraSocialOrigen: noFigura || obraSocialId === null ? undefined : origen,
            obraSocialConstatadaEn: sellaConstatacion ? constatadaEn : undefined,
            obraSocialConstatadaEl: sellaConstatacion ? new Date() : null,
            obraSocialNoFigura: noFigura,
            // Fijo solo si la respuesta vino de ARCA. "Cargar a mano" sigue siendo editable: no es lo que
            // dice el organismo, y bloquear una excepción cargada a mano dejaría clavado un dato sin fuente.
            obraSocialBloqueada: sellaConstatacion && constatadaEn === "arca",
        };
        up.markModified("contracts");
        await up.save();
        const guardado = up.contracts[idx];
        res.json({
            obraSocialId: guardado.obraSocialId ?? null,
            obraSocialOrigen: guardado.obraSocialOrigen || "",
            obraSocialConstatadaEn: guardado.obraSocialConstatadaEn || "",
            obraSocialConstatadaEl: guardado.obraSocialConstatadaEl || "",
            obraSocialNoFigura: !!guardado.obraSocialNoFigura,
            obraSocialBloqueada: !!guardado.obraSocialBloqueada,
        });
    }
    catch (error) {
        console.error("Update contract obra-social error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/**
 * POST /projects/obras-sociales/quitar-lote
 *
 * Saca la obra social de varios contratos de una vez. Body:
 *   { contratos: [{ projectId, userId, contratoId }] }
 *
 * Cada contrato vuelve a quedar SIN VALIDAR: el valor lo resuelve otra vez la cascada del convenio y
 * el TXT no se puede generar hasta validarlo de nuevo en ARCA.
 *
 * POR QUÉ ES UN ENDPOINT Y NO UN BUCLE EN EL CLIENTE
 *
 * Es el mismo argumento que ya justifica `aplicar-lote`, y acá pesa más: veinte requests desde el
 * navegador dejan el resultado a mitad de camino ante cualquier corte, y sin forma de saber cuáles
 * entraron. En una operación que BORRA, quedarse sin saber qué se borró es el peor final posible.
 *
 * SIEMPRE FUERZA, y por eso el pedido tiene que llegar confirmado desde la UI. Lo que ARCA devolvió
 * queda fijo (ver el PATCH de más arriba, que contesta 409); quitar es justamente la puerta de salida
 * cuando el dato quedó mal, así que exigir `forzar` acá sería pedir dos veces lo mismo. Lo que no se
 * pierde es información de ARCA: el valor lo devuelve el organismo, no se carga a mano, y volver a
 * validar lo recupera.
 *
 * Devuelve `quitados` y el detalle de los que no se pudieron tocar, para que la pantalla pueda decir
 * exactamente qué pasó con cada uno en vez de un "listo" que puede ser mentira.
 */
router.post("/projects/obras-sociales/quitar-lote", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const pedidos = Array.isArray(req.body?.contratos) ? req.body.contratos : [];
        if (pedidos.length === 0) {
            res.status(400).json({ error: "No vino ningún contrato." });
            return;
        }
        const quitados = [];
        const fallidos = [];
        // Ver `agruparContratosPorDocumento`: agrupar no es una optimización, es lo que evita que una
        // operación masiva pierda cambios en silencio. Está aparte para poder probarlo sin base de datos.
        const { porDocumento, invalidos } = agruparContratosPorDocumento(pedidos);
        for (const it of invalidos)
            fallidos.push({ ...it, motivo: "Faltan datos del contrato." });
        for (const [clave, items] of porDocumento) {
            const { projectId, userId } = partirClaveDocumento(clave);
            const project = await Project.findOne({ _id: projectId, tenantId: req.tenantObjectId }).select("_id").lean();
            if (!project) {
                for (const it of items)
                    fallidos.push({ ...it, motivo: "El proyecto no existe o es de otro tenant." });
                continue;
            }
            const up = await UserProject.findOne({ projectId, userId });
            if (!up) {
                for (const it of items)
                    fallidos.push({ ...it, motivo: "La persona no está en ese proyecto." });
                continue;
            }
            let toco = false;
            for (const it of items) {
                const idx = resolverIndiceContrato(up, it.contratoId);
                if (idx < 0) {
                    fallidos.push({ ...it, motivo: "Contrato no encontrado." });
                    continue;
                }
                const contrato = up.contracts[idx].toObject ? up.contracts[idx].toObject() : up.contracts[idx];
                up.contracts[idx] = {
                    ...contrato,
                    obraSocialId: null,
                    // Se borra también el rastro: dejar el origen y la fecha de un valor que ya no está solo
                    // confunde. Es lo mismo que hace el PATCH de a uno al desfijarla.
                    obraSocialOrigen: undefined,
                    obraSocialConstatadaEn: undefined,
                    obraSocialConstatadaEl: null,
                    obraSocialNoFigura: false,
                    obraSocialBloqueada: false,
                };
                quitados.push(it);
                toco = true;
            }
            if (toco) {
                up.markModified("contracts");
                await up.save();
            }
        }
        res.json({ quitados: quitados.length, fallidos });
    }
    catch (error) {
        console.error("Quitar lote obras sociales error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/**
 * POST /projects/obras-sociales/aplicar-lote
 *
 * Aplica de una vez lo que ARCA devolvió para una tanda de CUIL. Body:
 *   { empresaId: string, filas: [{ cuil: string, rnos: string }] }
 *
 * `rnos` vacío significa que ARCA no devolvió obra social para ese CUIL: se registra como consultado
 * —igual que el "No devolvió ninguna" del modal— y rige la del convenio.
 *
 * Con `previsualizar: true` calcula exactamente lo mismo y NO escribe nada. La previsualización usa
 * este mismo código a propósito: una que recorra otro camino puede prometer un resultado distinto al
 * que después ocurre, y entonces no sirve para decidir.
 *
 * Existe porque la constatación es de a una PANTALLA pero de a muchas PERSONAS: el operador entra a
 * ARCA una vez y sale con 26 respuestas. Aplicarlas con 26 requests desde el cliente dejaba el
 * resultado a mitad de camino ante cualquier corte, y sin forma de saber cuáles entraron.
 *
 * Se direcciona por CUIL y no por contrato porque eso es lo único que ARCA conoce. La traducción
 * CUIL → contratos la hace el server, y NO es 1 a 1: una persona puede tener varios contratos en la
 * misma empleadora. Todos reciben la misma obra social —el RNOS es de la persona, aunque se declare
 * por alta— y la respuesta dice a cuántos alcanzó cada fila.
 *
 * Se acota a UNA empleadora a propósito: la validación de "está entre las registradas ante ARCA" es
 * por CUIT, y mezclar empleadoras en una tanda haría que el mismo RNOS sea válido para unas filas e
 * inválido para otras dentro del mismo lote.
 */
router.post("/projects/obras-sociales/aplicar-lote", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const resultado = await aplicarLoteObrasSociales({
            tenantObjectId: req.tenantObjectId,
            empresaId: String(req.body?.empresaId || ""),
            filas: Array.isArray(req.body?.filas) ? req.body.filas : [],
            previsualizar: req.body?.previsualizar === true,
            origen: "panel",
            usuarioId: req.user?.userId,
        });
        /*
          El mismo chequeo de nombre que hace la corrida del servidor, para que los dos caminos dejen a
          la persona igual: por acá entra el Asistente, que lee las obras sociales desde el Chrome de
          alguien y después manda las filas.
    
          No en la previsualización: previsualizar no escribe nada, y confirmar un nombre escribe.
          Se espera el resultado (el cliente refresca enseguida y con `void` vería el nombre viejo), pero
          cualquier fallo se traga: corregir un nombre no puede hacer fallar la aplicación del lote.
        */
        let renombrados = [];
        if (req.body?.previsualizar !== true) {
            try {
                /*
                  Se compara con el nombre que ARCA mostró en la pantalla y que viene en cada fila, y SOLO se
                  consulta el padrón por los que difieren — igual que la corrida del servidor.
        
                  Sin `nombreArca` no se consulta nada: preguntarle al padrón por las veinte personas «por las
                  dudas» es el doble de trabajo contra el mismo organismo para confirmar lo que la pantalla
                  que se acaba de leer ya decía.
                */
                const filas = (Array.isArray(req.body?.filas) ? req.body.filas : []).filter((f) => f?.nombreArca);
                if (filas.length > 0) {
                    const users = await usuariosDeCuils(req.tenantObjectId, filas.map((f) => String(f.cuil || "")));
                    const difieren = filas
                        .map((f) => ({ f, u: users.get(String(f.cuil || "").replace(/\D/g, "")) }))
                        // Quien ya tiene el sello no se vuelve a consultar: ARCA ya confirmó ese nombre.
                        .filter(({ f, u }) => u && !u?.metadata?.nombreValidadoArcaAt && !mismoNombre(String(f.nombreArca), `${u.firstName || ""} ${u.lastName || ""}`))
                        .map(({ u }) => String(u._id));
                    if (difieren.length > 0) {
                        renombrados = (await confirmarNombresConElPadron({ tenantObjectId: req.tenantObjectId, tenantId: String(req.tenantObjectId), userIds: difieren })).renombrados;
                    }
                }
            }
            catch {
                /* best-effort */
            }
        }
        res.json({ ...resultado, renombrados });
    }
    catch (error) {
        if (error instanceof LoteObrasSocialesError) {
            res.status(error.status).json({ error: error.message });
            return;
        }
        console.error("Aplicar lote obras sociales error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/**
 * GET /contratos/obras-sociales/pendientes?empresa=<id>
 *
 * Los CUIL que le faltan constatar a una empleadora. Existe para que el script que opera ARCA no
 * tenga que replicar el criterio de "sin validar": replicarlo es cómo se termina consultando gente
 * que ya estaba resuelta, o salteando gente que faltaba.
 */
/**
 * POST /contratos/obras-sociales/validar-servidor
 *   { grupos: [{ empresaId, cuils? }] }      ← varias empleadoras en UNA corrida (Solicitudes)
 *   { empresaId, cuils? }                    ← una sola (Contratos); es un grupo de uno
 *
 * Dispara la validación contra ARCA desde el SERVIDOR, con el usuario delegado de clave fiscal.
 * Vuelve enseguida: la corrida dura minutos y se sigue por el GET de abajo.
 *
 * Todas las empleadoras van en la MISMA sesión de ARCA: antes Solicitudes disparaba una corrida por
 * empleadora, cada una con su Chromium y su login.
 *
 * Los CUIL salen de `pendientesObraSocial`, la MISMA función que alimenta el contador de la grilla:
 * pedirle al cliente que mande la lista permitiría validar a alguien que la pantalla no mostró.
 */
router.post("/contratos/obras-sociales/validar-servidor", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const pedidosGrupos = Array.isArray(req.body?.grupos)
            ? req.body.grupos
            : [{ empresaId: req.body?.empresaId, cuils: req.body?.cuils }];
        // Un grupo por empleadora aunque el cliente mande dos con la misma: se unen sus CUIL.
        const porEmpresa = new Map();
        for (const g of pedidosGrupos) {
            const empresaId = String(g?.empresaId || "");
            const lista = (Array.isArray(g?.cuils) ? g.cuils : []).map((c) => String(c || "").replace(/\D/g, "")).filter((c) => c.length === 11);
            const previo = porEmpresa.get(empresaId) || { todos: false, cuils: new Set() };
            if (lista.length === 0)
                previo.todos = true;
            for (const c of lista)
                previo.cuils.add(c);
            porEmpresa.set(empresaId, previo);
        }
        const grupos = [];
        for (const [empresaId, pedido] of porEmpresa) {
            const todosLosPendientes = await pendientesObraSocial(req.tenantObjectId, empresaId);
            /*
              LA SELECCIÓN DEL CLIENTE ACOTA, NUNCA AMPLÍA.
      
              Los CUIL siguen saliendo de `pendientesObraSocial` —el server decide quién está pendiente, y
              nadie que la pantalla no haya mostrado puede colarse—, pero si el cliente manda una lista, se
              INTERSECTA con ella.
      
              Sin esto, validar la obra social de UNA persona desde su modal abría ARCA y procesaba a las
              veinte pendientes de la empleadora: veinte bloques cargados y borrados en el navegador del
              servidor, minutos, para un dato de una sola. El contador lo mostraba sin disimulo — «20 de 1».
            */
            const pendientes = pedido.todos ? todosLosPendientes : todosLosPendientes.filter((p) => pedido.cuils.has(String(p.cuil || "").replace(/\D/g, "")));
            const cuils = pendientes.map((p) => String(p.cuil || "").replace(/\D/g, "")).filter((c) => c.length === 11);
            if (cuils.length > 0)
                grupos.push({ empresaId, cuils });
        }
        // Nadie pendiente no es un error: se contesta sin arrancar nada, y la pantalla lo dice por fila.
        if (grupos.length === 0) {
            res.json({ arrancada: false, total: 0, grupos: [] });
            return;
        }
        /*
          SOLO OBRA SOCIAL. Ni nombres, ni padrón, ni documento: los nombres se validan desde Usuarios
          («Validar nombres en ARCA»), y `arrancarCorrida` ya no los compara ni los escribe.
        */
        const r = await arrancarCorrida({
            tenantId: String(req.tenantObjectId),
            tenantObjectId: req.tenantObjectId,
            grupos,
            usuarioId: req.user?.userId,
        });
        res.json({ arrancada: true, ...r });
    }
    catch (error) {
        if (error instanceof LoteObrasSocialesError) {
            res.status(error.status).json({ error: error.message });
            return;
        }
        // ARCA ocupada: 409 y QUIÉN la tiene. Si es otra validación de obras sociales (casi siempre la
        // automática, que arranca sola al crear el contrato), la pantalla se engancha a esa en vez de
        // mostrar un error por algo que ya se está haciendo.
        if (error instanceof CandadoArcaOcupado) {
            res.status(409).json({ error: error.message, ocupadaPor: error.tipo });
            return;
        }
        // Los errores de esta ruta son casi todos «falta configurar algo» y su texto ES la instrucción:
        // 400 con el mensaje, no un 500 que obliga a ir a los logs del VPS.
        res.status(400).json({ error: String(error?.message || "No se pudo arrancar la validación.") });
    }
});
/**
 * GET /contratos/obras-sociales/validar-servidor
 *
 * El estado de la corrida en curso (o de la última). Se consulta por polling y no por SSE a
 * propósito: son minutos y unos pocos eventos, y un stream abierto contra la API agrega una conexión
 * viva por pestaña para ahorrar un request cada dos segundos.
 *
 * Devuelve TODOS los eventos, no solo los nuevos: así una pantalla que se abre a mitad de camino ve
 * lo que ya pasó en vez de arrancar en blanco.
 */
router.get("/contratos/obras-sociales/validar-servidor", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    const c = corridaDe(String(req.tenantObjectId));
    if (!c) {
        res.json({ hay: false, corriendo: false, eventos: [] });
        return;
    }
    res.json({ hay: true, corriendo: !c.terminada, empresaId: c.empresaId, empresaIds: c.empresaIds, total: c.total, arrancadaEl: c.arrancadaEl, eventos: c.eventos, automatica: !!c.automatica });
});
/**
 * GET /contratos/obras-sociales/automatica — cómo viene la validación automática: si está prendida,
 * qué hay en cola, cuántos esperan reintento, la última corrida automática y cuándo vuelve el barrido.
 * Es la línea de estado junto al botón «Validar Masivo Obras Sociales» de Contratos.
 */
router.get("/contratos/obras-sociales/automatica", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const tenantId = String(req.tenantObjectId);
        const [activa, cred, ultimas, sinValidar] = await Promise.all([
            validacionAutomaticaActivaEn(req.tenantObjectId),
            credencialesDe(tenantId).catch(() => null),
            ArcaObrasSocialesLog.find({ tenantId: req.tenantObjectId, automatica: true }).sort({ createdAt: -1 }).limit(10).select("createdAt empresaId empresaRazonSocial total validadas guardadas sinDeclarar errores faltaron motivo error detalle").lean(),
            contratosSinValidar(req.tenantObjectId),
        ]);
        const c = corridaDe(tenantId);
        const encolados = new Set(enCola(tenantId).flatMap((g) => g.cuils));
        // El estado de cada persona en la corrida en curso: por sus eventos.
        const enCorrida = new Map();
        if (c && !c.terminada) {
            for (const e of c.eventos) {
                if (e.tipo === "consultando")
                    enCorrida.set(e.cuil, "consultando");
                if (e.tipo === "resultado")
                    enCorrida.set(e.cuil, `ARCA contestó ${e.rnos || "sin obra social"}; guardando…`);
                if (e.tipo === "error")
                    enCorrida.set(e.cuil, `error: ${e.motivo || "sin detalle"}`);
            }
        }
        // Quién es cada CUIL de las corridas, y qué contrato se validaba: las corridas guardan sólo el CUIL.
        const cuilsDeCorridas = [...new Set(ultimas.flatMap((l) => (l.detalle || []).map((d) => String(d.cuil || ""))))];
        const fichas = await fichasDePersonas(req.tenantObjectId, cuilsDeCorridas);
        const idsEmpresa = new Set([...sinValidar.map((x) => x.empresaId), ...ultimas.map((l) => String(l.empresaId || "")).filter(Boolean)]);
        for (const f of fichas.values())
            for (const e of f.porEmpresa.keys())
                idsEmpresa.add(e);
        const empresas = await Company.find({ _id: { $in: [...idsEmpresa].filter((id) => Types.ObjectId.isValid(id)) } }).select("razonSocial").lean();
        const nombreEmpresa = new Map(empresas.map((e) => [String(e._id), String(e.razonSocial || "")]));
        // El nombre de la obra social, por código RNOS (lo que contesta ARCA) y por id del catálogo (lo que tiene el contrato).
        const rnosVistos = [...new Set(ultimas.flatMap((l) => (l.detalle || []).map((d) => String(d.rnos || "").replace(/\D/g, ""))).filter(Boolean))];
        const idsOs = [...new Set([...sinValidar.map((p) => p.obraSocialId), ...[...fichas.values()].flatMap((f) => [...f.porEmpresa.values()].map((c) => c.obraSocialId))].filter((x) => x != null))];
        const catalogoOs = rnosVistos.length || idsOs.length ? await ObraSocial.find({ $or: [{ externalId: { $in: rnosVistos } }, { "data.id": { $in: idsOs } }] }).select("externalId name data.id").lean() : [];
        const osPorRnos = new Map(catalogoOs.map((o) => [String(o.externalId || "").replace(/\D/g, ""), String(o.name || "")]));
        const osPorId = new Map(catalogoOs.map((o) => [Number(o.data?.id), String(o.name || "")]));
        const contratoParaPantalla = (c) => c ? { tipo: c.tipoContrato, alta: c.fechaAlta, baja: c.fechaBaja, estado: c.estadoContrato, proyecto: c.proyecto, obraSocialActual: c.noFigura ? "No figura (rige la del convenio)" : c.obraSocialId != null ? osPorId.get(Number(c.obraSocialId)) || String(c.obraSocialId) : "" } : null;
        const pendientes = sinValidar.map((p) => {
            const d = enCorrida.get(p.cuil);
            const estado = d ? "en_corrida" : encolados.has(p.cuil) ? "en_cola" : esperaReintento(tenantId, p.cuil) ? "esperando_reintento" : "pendiente";
            return { cuil: p.cuil, nombre: p.nombre, empresaId: p.empresaId, empresa: nombreEmpresa.get(p.empresaId) || p.empresaId, proyecto: p.proyecto, fechaCarga: p.fechaCarga, estado, detalle: d === "consultando" ? undefined : d, contrato: contratoParaPantalla(p) };
        });
        const hechas = c ? c.eventos.filter((e) => e.tipo === "resultado" || e.tipo === "error").length : 0;
        const u = ultimas[0];
        res.json({
            activa: activa && validacionAutomaticaActiva(),
            apagadaPorEntorno: !validacionAutomaticaActiva(),
            conCredenciales: !!cred,
            enCola: encolados.size,
            esperandoReintento: esperandoReintento(tenantId),
            corriendo: !!c && !c.terminada && !!c.automatica,
            proximoBarrido: proximoBarridoDe(tenantId).toISOString(),
            ultimaCorrida: u ? { fecha: u.createdAt, total: u.total, validadas: u.validadas, guardadas: u.guardadas, errores: u.errores, faltaron: u.faltaron, motivo: u.error || u.motivo || "" } : null,
            corrida: c ? { corriendo: !c.terminada, automatica: !!c.automatica, arrancadaEl: c.arrancadaEl, ultimoEventoEl: c.ultimoEventoEl, total: c.total, hechas, colgada: corridaColgada(tenantId, INACTIVIDAD_COLGADA_MS) } : null,
            pendientes,
            ultimas: ultimas.map((l) => ({
                _id: String(l._id),
                fecha: l.createdAt,
                empresaRazonSocial: l.empresaRazonSocial || "",
                total: l.total,
                validadas: l.validadas,
                guardadas: l.guardadas,
                sinDeclarar: l.sinDeclarar,
                errores: l.errores,
                faltaron: l.faltaron,
                motivo: l.motivo || "",
                error: l.error || "",
                detalle: (l.detalle || []).map((d) => {
                    const cuil = String(d.cuil || "").replace(/\D/g, "");
                    const ficha = fichas.get(cuil);
                    const contrato = ficha ? ficha.porEmpresa.get(String(l.empresaId || "")) || ficha.ultimo : null;
                    const rnos = String(d.rnos || "").replace(/\D/g, "");
                    return { cuil, nombre: ficha?.nombre || "", rnos: d.rnos || "", obraSocial: rnos ? osPorRnos.get(rnos) || "" : "", error: d.error || "", empresa: contrato ? nombreEmpresa.get(contrato.empresaId) || "" : "", contrato: contratoParaPantalla(contrato) };
                }),
            })),
        });
    }
    catch (error) {
        console.error("Estado validación automática OS error:", error);
        res.status(500).json({ error: String(error?.message || "Internal server error") });
    }
});
/** POST /contratos/obras-sociales/automatica/validar-ahora — manda YA a todos los pendientes, sin esperar la cola ni el reintento. */
router.post("/contratos/obras-sociales/automatica/validar-ahora", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        const r = await barrerTenant(String(req.tenantObjectId), req.tenantObjectId, (l) => console.log(`[barrido-obras-sociales] ${req.tenantObjectId}: ${l}`), { ignorarReintentos: true });
        res.json(r);
    }
    catch (error) {
        res.status(400).json({ error: String(error?.message || error) });
    }
});
/** POST /contratos/obras-sociales/automatica/destrabar — da por terminada una corrida colgada y libera ARCA. */
router.post("/contratos/obras-sociales/automatica/destrabar", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    // A mano alcanza con 5 minutos sin novedades: quien aprieta ya vio que no avanza.
    res.json({ destrabada: destrabarCorridaColgada(String(req.tenantObjectId), 5 * 60_000) });
});
/** PUT /contratos/obras-sociales/automatica — prende o apaga la validación automática del tenant. */
router.put("/contratos/obras-sociales/automatica", requireTenant, authenticateToken, requirePermission(["config_afip:view", "admin_contracts:view"]), async (req, res) => {
    try {
        const activa = req.body?.activa !== false;
        await Tenant.updateOne({ _id: req.tenantObjectId }, { $set: { "integrations.arcaSimplificacion.validacionAutomaticaObrasSociales.activa": activa } });
        res.json({ activa });
    }
    catch (error) {
        console.error("Put validación automática OS error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/** POST /contratos/obras-sociales/validar-servidor/detener — lo ya guardado queda guardado. */
router.post("/contratos/obras-sociales/validar-servidor/detener", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    res.json({ detenida: detenerCorrida(String(req.tenantObjectId)) });
});
/**
 * ═══════════════════════════════════════════════════════════════════════
 * ALTAS EN ARCA DESDE EL SERVIDOR (Carga Masiva / Altas Masivas)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * POST /contratos/altas-arca/corrida
 *   { modo: "carga_masiva" | "altas_masivas", empresaId, items: [{ userProjectId, contractIndex, registro }], enSeco?, forzar? }
 *
 * Mismo patrón que la validación de obras sociales: arranca y vuelve enseguida; el estado se sigue por
 * el GET. El lote se coteja contra la base ANTES de abrir ARCA (`validarLoteAltas.ts`): si una línea
 * no coincide, 400 con el detalle y no se manda nada. Si hay otra corrida de ARCA en el tenant
 * (incluida la de obras sociales), 409.
 *
 * Permiso: el de la pantalla de Contratos. Presentar altas es lo más delicado que hace esa pantalla.
 */
router.post("/contratos/altas-arca/corrida", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        const r = await arrancarCorridaAltas({
            tenantId: String(req.tenantObjectId),
            tenantObjectId: req.tenantObjectId,
            usuarioId: req.user?.userId,
            modo: req.body?.modo,
            empresaId: String(req.body?.empresaId || ""),
            items: Array.isArray(req.body?.items) ? req.body.items : [],
            enSeco: req.body?.enSeco === true,
            forzar: req.body?.forzar === true,
        });
        res.json({ arrancada: true, ...r });
    }
    catch (error) {
        if (error instanceof LoteAltasError) {
            res.status(error.status).json({ error: error.message, detalle: error.detalle, conProblema: error.conProblema });
            return;
        }
        if (error instanceof CandadoArcaOcupado) {
            res.status(409).json({ error: error.message, ocupadaPor: error.tipo });
            return;
        }
        // Los demás son instrucciones de configuración (credenciales, CUIT): se devuelven tal cual.
        res.status(400).json({ error: String(error?.message || error) });
    }
});
/**
 * POST /contratos/altas-arca/bloqueadas — { empresaId, items: [{ userProjectId, contractIndex }] }
 *
 * El prechequeo del modal de Presentación Masiva (01/11/2026): qué contratos de la selección no se pueden
 * presentar todavía porque la persona tiene algo activo con esa empleadora, con el motivo. Sólo lee; la
 * corrida igual los rechaza (`validarLoteAltas`), esto es para sacarlos antes y avisar.
 */
router.post("/contratos/altas-arca/bloqueadas", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        const bloqueadas = await bloqueadasPorVigencia(req.tenantObjectId, String(req.body?.empresaId || ""), Array.isArray(req.body?.items) ? req.body.items : []);
        /*
          ALTAS YA HECHAS A MANO EN ARCA (04/11/2026): de las bloqueadas, las que son esta alta idéntica se
          adoptan como alta externa al correr (no se presentan); las parecidas van a revisión manual. Se dice
          acá, en seco, para que el modal (y su «Probar en seco») lo informe. Ver `adopcionAltasExternas.ts`.
        */
        if (bloqueadas.length > 0) {
            const { adoptarAltasExternas } = await import("../services/arca/adopcionAltasExternas.js");
            const r = await adoptarAltasExternas({ tenantObjectId: req.tenantObjectId, detectadaPor: "presentacion_masiva", enSeco: true, soloContratos: bloqueadas });
            const porClave = new Map(r.map((x) => [`${x.userProjectId}:${x.contractIndex}`, x]));
            for (const b of bloqueadas) {
                const x = porClave.get(`${b.userProjectId}:${b.contractIndex}`);
                if (!x)
                    continue;
                b.externa = x.decision;
                b.motivo = x.decision === "adoptar" ? `Ya está hecha a mano en ARCA, idéntica a este contrato: se adopta como alta externa (queda presentada sin volver a presentarla). ${x.motivo}` : x.motivo;
            }
        }
        res.json({ bloqueadas });
    }
    catch (error) {
        res.status(500).json({ error: String(error?.message || error) });
    }
});
/*
  PRESENTACIONES AUTOMÁTICAS (ver `services/arca/presentacionAutomatica.ts`): la pantalla que muestra qué
  altas se van a presentar solas a las 14 h del día de alta, con su cuenta regresiva, y deja forzar una.
*/
/** GET /contratos/altas-arca/automatica — estado de la automática y TODAS las altas pendientes (sin límite de fecha). */
router.get("/contratos/altas-arca/automatica", requireTenant, authenticateToken, requirePermission(["admin_contracts:view", "config_afip:view"]), async (req, res) => {
    try {
        const hoy = hoyArgentina();
        const t = await Tenant.findById(req.tenantObjectId).select("integrations.arcaSimplificacion.presentacionAutomatica").lean();
        const pa = t?.integrations?.arcaSimplificacion?.presentacionAutomatica || {};
        const cfg = configDe(pa);
        // La pantalla de configuración sólo quiere el horario: armar los candidatos (catálogos, registros) sobra.
        const candidatos = req.query.soloConfig === "true" ? [] : await candidatosDeAlta(req.tenantObjectId, { cfg, ultimaCola: pa.ultimaCola });
        res.json({
            activa: !!pa.activa,
            config: cfg,
            frecuencias: FRECUENCIAS_MINUTOS,
            ahora: new Date().toISOString(),
            hoy,
            ultimaCorrida: pa.ultimaCorrida || null,
            ultimaCorridaCola: cfg.modo === "frecuente" ? pa.ultimaCorridaCola || null : null,
            proximaCola: cfg.modo === "frecuente" && pa.activa ? proximaDeLaCola(cfg, pa.ultimaCola, new Date()).toISOString() : null,
            enSeco: enSecoForzado(),
            // Ya no corta nada: todas siguen en la cola. Queda para servidores/pantallas que lo leían.
            maxIntentos: MAX_INTENTOS_AUTOMATICOS,
            // El forzado en masa («Forzar presentación de N»), si lo hubo: cómo va o cómo terminó cada corrida.
            forzado: forzadoAltasDe(String(req.tenantObjectId)) || null,
            // «Reverificar en ARCA» en curso (o la última): qué filas esperan resultado.
            verificacion: verificacionEnCursoDe(String(req.tenantObjectId)),
            // El registro no viaja: la pantalla no lo necesita y el servidor lo vuelve a armar al presentar.
            contratos: candidatos.map(({ registro: _registro, ...c }) => c),
        });
    }
    catch (error) {
        console.error("Get presentacion automatica error:", error);
        res.status(500).json({ error: String(error?.message || "Internal server error") });
    }
});
/**
 * PUT /contratos/altas-arca/automatica — prende o apaga la automática y/o cambia su horario
 * (`hora`, `minuto`, `diasAntes`, `modo`, `cadaMinutos`). Cada campo es opcional: se toca sólo lo que viene. Lo usan la página
 * de Altas Automáticas (el interruptor) y Configuración → ARCA → Altas Automáticas (el horario).
 */
router.put("/contratos/altas-arca/automatica", requireTenant, authenticateToken, requirePermission(["admin_contracts:view", "config_afip:view"]), async (req, res) => {
    try {
        const v = validarConfig(req.body);
        if (v.ok === false) {
            res.status(400).json({ error: v.error });
            return;
        }
        const base = "integrations.arcaSimplificacion.presentacionAutomatica";
        const set = {};
        for (const [k, val] of Object.entries(v.cambios))
            set[`${base}.${k}`] = val;
        if (req.body?.activa !== undefined)
            set[`${base}.activa`] = req.body.activa === true;
        const t = await Tenant.findById(req.tenantObjectId).select(base).lean();
        const pa = t?.integrations?.arcaSimplificacion?.presentacionAutomatica || {};
        const cfg = configDe({ ...pa, ...v.cambios });
        /*
          Prendida DESPUÉS de la hora, arranca mañana: si no, el próximo minuto presentaría solas las altas
          de hoy, y prender un interruptor no debería mandar nada a ARCA en el acto. Las de hoy se fuerzan a mano.
        */
        if (req.body?.activa === true && !pa.activa && yaPasoLaHora(cfg))
            set[`${base}.ultimoDia`] = hoyArgentina();
        // Lo mismo con la cola: al prender (o al pasar a frecuente) la primera pasada es dentro de `cadaMinutos`, no ya.
        if ((req.body?.activa === true && !pa.activa) || (v.cambios.modo === "frecuente" && pa.modo !== "frecuente"))
            set[`${base}.ultimaCola`] = new Date().toISOString();
        if (Object.keys(set).length > 0)
            await Tenant.updateOne({ _id: req.tenantObjectId }, { $set: set });
        res.json({ activa: req.body?.activa !== undefined ? req.body.activa === true : !!pa.activa, config: cfg });
    }
    catch (error) {
        console.error("Put presentacion automatica error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/**
 * POST /contratos/altas-arca/automatica/verificar { items: [{ userProjectId, contractIndex }] } —
 * «Reverificar en ARCA» (pedido del 02/11/2026): consulta ARCA por las altas trabadas porque ARCA ya
 * tiene un alta de ese día y aplica lo que se decida (ver `verificacionAltas.ts`). SOLO LEE en ARCA.
 * En segundo plano: vuelve enseguida y la pantalla sigue `verificacion` del GET /automatica.
 */
router.post("/contratos/altas-arca/automatica/verificar", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        const tenantId = String(req.tenantObjectId);
        const pedidas = (Array.isArray(req.body?.items) ? req.body.items : [])
            .map((i) => ({ userProjectId: String(i?.userProjectId || ""), contractIndex: Number(i?.contractIndex) }))
            .filter((i) => Types.ObjectId.isValid(i.userProjectId) && Number.isInteger(i.contractIndex) && i.contractIndex >= 0);
        if (pedidas.length === 0) {
            res.status(400).json({ error: "No hay altas para verificar." });
            return;
        }
        const previa = verificacionEnCursoDe(tenantId);
        if (previa && !previa.terminada) {
            res.status(409).json({ error: "Ya hay una verificación en curso: esperá a que termine." });
            return;
        }
        const todos = await candidatosDeAlta(req.tenantObjectId);
        const claves = new Set(pedidas.map(claveVerificacion));
        // También las que esperan la baja de una relación activa: por si el alta ya se hizo a mano en ARCA (04/11/2026).
        const elegidos = todos.filter((c) => claves.has(claveVerificacion(c)) && (c.verificable || c.otroContratoMismoDia || c.verificableActiva));
        if (elegidos.length === 0) {
            res.status(400).json({ error: "Ninguna de las pedidas está trabada por algo que se pueda verificar en ARCA." });
            return;
        }
        void verificarAltasEnArca({ tenantId, tenantObjectId: req.tenantObjectId, items: elegidos.map(itemDe), automatica: false, usuarioId: req.user?.userId }).catch((e) => console.error("[verificacion-altas] reverificar:", e?.message || e));
        res.json({ arrancada: true, total: elegidos.length });
    }
    catch (error) {
        console.error("Verificar altas error:", error);
        res.status(500).json({ error: String(error?.message || "Internal server error") });
    }
});
/** GET /contratos/altas-arca/verificaciones/:id — una verificación auditada (lo que se vio en ARCA y qué se hizo), sin la pantalla. */
router.get("/contratos/altas-arca/verificaciones/:id", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    if (!Types.ObjectId.isValid(req.params.id)) {
        res.status(400).json({ error: "Id inválido." });
        return;
    }
    const v = await ArcaVerificacionAlta.findOne({ _id: req.params.id, tenantId: req.tenantObjectId }).select("-html").populate("usuarioId", "firstName lastName").lean();
    if (!v) {
        res.status(404).json({ error: "No se encontró esa verificación." });
        return;
    }
    const conPantalla = await ArcaVerificacionAlta.exists({ _id: v._id, html: { $exists: true, $ne: "" } });
    res.json({ ...v, usuario: v.usuarioId ? `${v.usuarioId.firstName || ""} ${v.usuarioId.lastName || ""}`.trim() : "", usuarioId: undefined, conPantalla: !!conPantalla });
});
/** GET /contratos/altas-arca/verificaciones/:id/html — la pantalla de Consultas de ARCA tal como quedó (anonimizada). */
router.get("/contratos/altas-arca/verificaciones/:id/html", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    if (!Types.ObjectId.isValid(req.params.id)) {
        res.status(400).json({ error: "Id inválido." });
        return;
    }
    const v = await ArcaVerificacionAlta.findOne({ _id: req.params.id, tenantId: req.tenantObjectId }).select("html").lean();
    if (!v?.html) {
        res.status(404).json({ error: "Esa verificación no guardó la pantalla de ARCA." });
        return;
    }
    res.type("text/plain").send(v.html);
});
/**
 * POST /contratos/altas-arca/automatica/forzar — presenta YA, sin esperar su día: una sola alta
 * (`userProjectId` + `contractIndex`) o varias (`items: [{userProjectId, contractIndex}]`, pedido del
 * 18/10/2026: tildar y forzar en masa). Con varias, se arma una corrida por empleadora y van en fila
 * (`presentarCandidatos`, el mismo camino que la automática), en segundo plano: la respuesta vuelve
 * enseguida y la pantalla sigue la corrida como siempre. Las que no se pueden presentar se devuelven
 * en `omitidas` con su motivo; las demás salen igual.
 */
router.post("/contratos/altas-arca/automatica/forzar", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        if (Array.isArray(req.body?.items)) {
            const pedidas = req.body.items
                .map((i) => ({ userProjectId: String(i?.userProjectId || ""), contractIndex: Number(i?.contractIndex) }))
                .filter((i) => Types.ObjectId.isValid(i.userProjectId) && Number.isInteger(i.contractIndex) && i.contractIndex >= 0);
            if (pedidas.length === 0) {
                res.status(400).json({ error: "No hay contratos para presentar." });
                return;
            }
            if (quienTiene(String(req.tenantObjectId))) {
                res.status(409).json({ error: "Hay otra corrida de ARCA en curso: esperá a que termine." });
                return;
            }
            // Los mismos candidatos que ve la pantalla (misma ventana): de ahí se toman los pedidos.
            const todos = await candidatosDeAlta(req.tenantObjectId);
            const porClave = new Map(todos.map((c) => [`${c.userProjectId}:${c.contractIndex}`, c]));
            const elegidos = pedidas.map((p) => porClave.get(`${p.userProjectId}:${p.contractIndex}`)).filter((c) => !!c);
            const presentables = elegidos.filter((c) => c.presentable && !!c.registro && !!c.empresa);
            const omitidas = [
                ...pedidas.filter((p) => !porClave.has(`${p.userProjectId}:${p.contractIndex}`)).map((p) => ({ nombre: p.userProjectId, motivo: "No es un alta temprana pendiente de este cliente." })),
                ...elegidos.filter((c) => !(c.presentable && !!c.registro && !!c.empresa)).map((c) => ({ nombre: c.nombre, motivo: c.motivo || "No se puede presentar." })),
            ];
            if (presentables.length === 0) {
                res.status(400).json({ error: "Ninguna de las seleccionadas se puede presentar.", omitidas });
                return;
            }
            const empresas = [...new Set(presentables.map((c) => c.empresa.razonSocial))];
            const previo = forzadoAltasDe(String(req.tenantObjectId));
            if (previo && !previo.terminado) {
                res.status(409).json({ error: "Ya hay un forzado en masa en curso: esperá a que termine." });
                return;
            }
            /*
              EN SEGUNDO PLANO, PERO NO A CIEGAS: una corrida por empleadora (y por vuelta, si una persona tiene
              dos contratos), en fila. La respuesta espera a que la PRIMERA arranque —si no, la pantalla abría
              el modal antes de que existiera la corrida y quedaba en blanco— y el resto se sigue en
              `forzado` del GET /automatica (corrida por corrida, con sus errores).
            */
            const estado = registrarForzadoAltas(String(req.tenantObjectId), { arrancadoEl: new Date(), total: presentables.length, empresas, resultados: [], omitidas, terminado: false });
            const arranque = new Promise((resolver) => {
                const t = setTimeout(() => resolver({ arranco: false, error: "La corrida no arrancó en 90 segundos (¿ARCA ocupada?). Se sigue intentando en segundo plano." }), 90_000);
                presentarCandidatos({
                    tenantId: String(req.tenantObjectId),
                    tenantObjectId: req.tenantObjectId,
                    usuarioId: req.user?.userId,
                    candidatos: presentables,
                    automatica: false,
                    onArranque: (r) => {
                        clearTimeout(t);
                        resolver(r);
                    },
                    acumular: (r) => estado.resultados.push(r),
                })
                    .catch((e) => {
                    console.error("[altas-arca] forzar masivo:", e);
                    estado.resultados.push({ empresa: "—", enviados: 0, error: String(e?.message || e) });
                })
                    .finally(() => {
                    estado.terminado = true;
                });
            });
            const primera = await arranque;
            res.json({ arrancada: primera.arranco, error: primera.arranco ? undefined : primera.error, total: presentables.length, empresas, omitidas, enSeco: enSecoForzado() });
            return;
        }
        const userProjectId = String(req.body?.userProjectId || "");
        const contractIndex = Number(req.body?.contractIndex);
        if (!Types.ObjectId.isValid(userProjectId) || !Number.isInteger(contractIndex) || contractIndex < 0) {
            res.status(400).json({ error: "Contrato mal identificado." });
            return;
        }
        const [c] = await candidatosDeAlta(req.tenantObjectId, { soloContrato: { userProjectId, contractIndex } });
        if (!c) {
            res.status(404).json({ error: "No es un alta temprana pendiente de este cliente." });
            return;
        }
        if (!c.presentable || !c.registro || !c.empresa) {
            res.status(400).json({ error: c.motivo || "No se puede presentar." });
            return;
        }
        const r = await arrancarCorridaAltas({
            tenantId: String(req.tenantObjectId),
            tenantObjectId: req.tenantObjectId,
            usuarioId: req.user?.userId,
            modo: "altas_masivas",
            empresaId: c.empresa._id,
            items: [{ userProjectId: c.userProjectId, contractIndex: c.contractIndex, registro: c.registro }],
        });
        res.json({ arrancada: true, ...r });
    }
    catch (error) {
        if (error instanceof LoteAltasError) {
            res.status(error.status).json({ error: error.message, detalle: error.detalle, conProblema: error.conProblema });
            return;
        }
        if (error instanceof CandadoArcaOcupado) {
            res.status(409).json({ error: error.message, ocupadaPor: error.tipo });
            return;
        }
        res.status(400).json({ error: String(error?.message || error) });
    }
});
/** GET /contratos/altas-arca/corrida — estado y TODOS los eventos de la corrida en curso (o la última). */
router.get("/contratos/altas-arca/corrida", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    const tenantId = String(req.tenantObjectId);
    const c = corridaAltasDe(tenantId);
    const ocupada = quienTiene(tenantId);
    const enSecoPorDefecto = enSecoForzado();
    if (!c) {
        res.json({ hay: false, corriendo: false, eventos: [], enSecoForzado: enSecoPorDefecto, ocupadaPor: ocupada?.tipo || null });
        return;
    }
    res.json({
        hay: true,
        corriendo: !c.terminada,
        tipo: c.tipo,
        empresaId: c.empresaId,
        empresaRazonSocial: c.empresaRazonSocial,
        empresaCuit: c.empresaCuit,
        personas: c.personas,
        total: c.total,
        enSeco: c.enSeco,
        irreversible: c.irreversible,
        porTandas: c.porTandas,
        detenerPedido: c.detenerPedido,
        descartadas: c.descartadas,
        externas: c.externas || [],
        arrancadaEl: c.arrancadaEl,
        eventos: c.eventos,
        enSecoForzado: enSecoPorDefecto,
        ocupadaPor: ocupada?.tipo || null,
    });
});
/**
 * POST /contratos/altas-arca/corrida/detener — 409 si ya se apretó el botón que presenta. En Altas
 * Masivas por tandas siempre se acepta: corta al terminar la tanda en curso.
 */
router.post("/contratos/altas-arca/corrida/detener", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    const r = detenerCorridaAltas(String(req.tenantObjectId));
    res.status(r.detenida ? 200 : 409).json(r);
});
/**
 * GET /contratos/altas-arca/historial?empresaId=… — el registro de lo presentado por Altas Masivas:
 * las últimas 200 corridas del tenant (de una empleadora, si se pide), con el resultado de cada
 * contrato y el registro que se mandó. Solo lee `arca_altas_logs`; el HTML de ARCA no viaja.
 */
router.get("/contratos/altas-arca/historial", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        const empresaId = String(req.query?.empresaId || "");
        // Con las de la verificación en ARCA: no presentaron nada, pero son altas que quedaron presentadas (ver `verificacionAltas.ts`).
        // Y las altas externas: hechas a mano en ARCA y adoptadas al sincronizar (ver `adopcionAltasExternas.ts`).
        const filtro = { tenantId: req.tenantObjectId, tipo: { $in: ["altas_masivas", "verificacion", "externa"] } };
        if (Types.ObjectId.isValid(empresaId))
            filtro.empresaId = new Types.ObjectId(empresaId);
        const logs = await ArcaAltasLog.find(filtro)
            .sort({ createdAt: -1 })
            .limit(200)
            // De `tandas`, los subcampos y NO `tandas.html`: pesa hasta 200 KB por tanda y se baja aparte (ver más abajo).
            .select("tipo createdAt usuarioId automatica empresaId empresaCuit empresaRazonSocial enSeco resultado motivoCorte error contratos duracionMs tandas.n tandas.resultado tandas.error tandas.textoArca tandas.dialogos tandas.duracionMs tandas.cuils tandas.textoNuevo tandas.enRojo")
            .populate("usuarioId", "firstName lastName")
            .lean();
        /*
          DÓNDE QUEDÓ LA CONSTANCIA DE CADA ALTA. No está en el log —la corrida presenta, la constancia
          se baja después—: se lee del contrato (`altaConstancia`), que es donde queda al validarla.
          Se piden solo esos dos campos; el orden de `contracts` se conserva, así el índice sigue valiendo.
        */
        const idsUp = [...new Set(logs.flatMap((l) => (l.contratos || []).map((c) => String(c.userProjectId || ""))).filter((id) => Types.ObjectId.isValid(id)))];
        const ups = idsUp.length > 0 ? await UserProject.find({ _id: { $in: idsUp } }).select("contracts.altaConstancia contracts.altaEnviadaAFirmarEl contracts.altaArcaPresentada contracts.fecha_alta_contrato contracts.fecha_baja_contrato contracts.estadoContrato").lean() : [];
        const upPorId = new Map(ups.map((u) => [String(u._id), u]));
        /*
          «PRESENTADA DESPUÉS» (pedido del 18/10/2026). Una fila rechazada de una corrida vieja queda rechazada
          para siempre en el registro, aunque el contrato haya salido después: forzado a mano o en la corrida
          automática del día siguiente. La marca actual del contrato (`altaArcaPresentada`) dice si hoy está
          presentado y en qué corrida (`logId`); si esa corrida no es ésta, la fila lo informa. Quién la
          presentó se busca entre las corridas ya cargadas y, si quedó fuera de las 200, se lee aparte.
        */
        const estaPresentada = (a) => !!a && (a.resultado === "presentada" || (a.resultado === "indeterminado" && a.porConsulta === true));
        const logPorId = new Map(logs.map((l) => [String(l._id), l]));
        const idsLogsFaltantes = new Set();
        for (const l of logs) {
            for (const c of l.contratos || []) {
                if (c.resultado === "presentada")
                    continue;
                const a = upPorId.get(String(c.userProjectId || ""))?.contracts?.[c.contractIndex]?.altaArcaPresentada;
                if (estaPresentada(a) && a.logId && String(a.logId) !== String(l._id) && !logPorId.has(String(a.logId)))
                    idsLogsFaltantes.add(String(a.logId));
            }
        }
        if (idsLogsFaltantes.size > 0) {
            const otros = await ArcaAltasLog.find({ _id: { $in: [...idsLogsFaltantes] }, tenantId: req.tenantObjectId }).select("automatica usuarioId createdAt").populate("usuarioId", "firstName lastName").lean();
            for (const o of otros)
                logPorId.set(String(o._id), o);
        }
        /*
          EL CICLO DE LA CONSTANCIA de cada alta (07/11/2026, `constancias_arca`): en qué estado está HOY
          (bajada, en firma, firmada, en revisión…), dónde está el documento y cada intento. Reemplaza al
          texto que quedaba grabado al bajarla («En el Outbox…»), que nunca se actualizaba.
        */
        const cicloPorContrato = new Map((await constanciasDeLaPantalla(req.tenantObjectId, { empresaId })).map((k) => [`${k.userProjectId}:${k.contractIndex}`, k]));
        const quienDe = (l) => (l?.automatica ? "Automática" : l?.usuarioId ? `${l.usuarioId.firstName || ""} ${l.usuarioId.lastName || ""}`.trim() : "");
        const presentadaDespuesDe = (c, logId) => {
            if (c.resultado === "presentada")
                return null;
            const a = upPorId.get(String(c.userProjectId || ""))?.contracts?.[c.contractIndex]?.altaArcaPresentada;
            if (!estaPresentada(a) || String(a.logId || "") === logId)
                return null;
            const otro = a.logId ? logPorId.get(String(a.logId)) : null;
            // Sin `logId` (carga masiva vieja) se informa igual que se presentó, sin decir quién.
            return { fecha: a.fecha, logId: a.logId ? String(a.logId) : "", automatica: !!otro?.automatica, usuario: quienDe(otro), via: a.via || "" };
        };
        // ¿Qué tandas tienen HTML guardado? Se pregunta sin traerlo: sólo si existe, por log y número de tanda.
        const conHtml = logs.length > 0 ? await ArcaAltasLog.aggregate([
            { $match: { _id: { $in: logs.map((l) => l._id) } } },
            { $project: { tandas: { $filter: { input: { $ifNull: ["$tandas", []] }, as: "t", cond: { $gt: [{ $strLenCP: { $ifNull: ["$$t.html", ""] } }, 0] } } } } },
            { $project: { ns: "$tandas.n" } },
        ]) : [];
        const htmlPorTanda = new Map();
        for (const d of conHtml)
            for (const n of d.ns || [])
                htmlPorTanda.set(`${String(d._id)}:${n}`, true);
        // Quién trajo cada constancia (bajada desde ARCA o subida a mano): los nombres, una sola consulta.
        const idsPor = [...new Set(ups.flatMap((u) => (u.contracts || []).map((c) => String(c?.altaConstancia?.porUsuarioId || ""))).filter((id) => Types.ObjectId.isValid(id)))];
        const porUsuarios = idsPor.length > 0 ? await User.find({ _id: { $in: idsPor } }).select("firstName lastName").lean() : [];
        const nombrePor = new Map(porUsuarios.map((u) => [String(u._id), `${u.firstName || ""} ${u.lastName || ""}`.trim()]));
        const constanciaDe = (c) => {
            const k = upPorId.get(String(c.userProjectId || ""))?.contracts?.[c.contractIndex]?.altaConstancia;
            // `null` (y no ausente) = se miró y todavía no está: la pantalla distingue eso de un servidor viejo que no lo informa.
            if (!k?.validadaEl)
                return undefined;
            // `origen`/`por`: cómo llegó (automática, bajada desde ARCA, subida a mano) y quién; las anteriores al 18/10/2026 no lo tienen.
            return { destino: !k.archivadaEn ? "sin_subir" : k.vaAFirma ? "outbox" : "no_firmar", archivadaEn: k.archivadaEn, validadaEl: k.validadaEl, clave: k.clave, origen: k.origen || "", por: k.porUsuarioId ? nombrePor.get(String(k.porUsuarioId)) || "" : "" };
        };
        res.json(logs.map((l) => ({
            _id: String(l._id),
            createdAt: l.createdAt,
            // La de las 14 h no tiene persona detrás: se dice que fue la automática.
            usuario: l.tipo === "externa"
                ? `Alta externa adoptada${l.automatica ? " (automática)" : l.usuarioId ? ` · ${`${l.usuarioId.firstName || ""} ${l.usuarioId.lastName || ""}`.trim()}` : ""}`
                : l.tipo === "verificacion"
                    ? `Verificación en ARCA${l.automatica ? " (automática)" : l.usuarioId ? ` · ${`${l.usuarioId.firstName || ""} ${l.usuarioId.lastName || ""}`.trim()}` : ""}`
                    : l.automatica
                        ? "Automática"
                        : l.usuarioId
                            ? `${l.usuarioId.firstName || ""} ${l.usuarioId.lastName || ""}`.trim()
                            : "",
            tipo: l.tipo,
            // Como dato aparte, para filtrar sin depender del texto: la pestaña «Presentadas» muestra por defecto sólo estas.
            automatica: !!l.automatica,
            empresaId: l.empresaId ? String(l.empresaId) : "",
            empresaCuit: l.empresaCuit || "",
            empresaRazonSocial: l.empresaRazonSocial || "",
            enSeco: !!l.enSeco,
            resultado: l.resultado,
            motivoCorte: l.motivoCorte,
            error: l.error,
            duracionMs: l.duracionMs,
            tandas: (l.tandas || []).length,
            // Qué devolvió ARCA en cada tanda. `conHtml`: hay una pantalla guardada para bajar (no viaja acá).
            tandasDetalle: (l.tandas || []).map((t) => ({ n: t.n, resultado: t.resultado, error: t.error, textoArca: t.textoArca, dialogos: t.dialogos || [], textoNuevo: t.textoNuevo, enRojo: t.enRojo || [], duracionMs: t.duracionMs, conHtml: !!htmlPorTanda.get(`${String(l._id)}:${t.n}`) })),
            contratos: (l.contratos || []).map((c) => {
                // El desde/hasta del contrato: una misma persona puede tener varias altas con la misma empleadora y es lo que las distingue.
                const k = upPorId.get(String(c.userProjectId || ""))?.contracts?.[c.contractIndex];
                const iso = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : "");
                return { cuil: c.cuil, nombre: c.nombre, resultado: c.resultado, motivo: c.motivo, tanda: c.tanda, cat: c.cat, porConsulta: c.porConsulta, registro: c.registro, constancia: constanciaDe(c) ?? null, presentadaDespues: presentadaDespuesDe(c, String(l._id)), contrato: k ? { alta: iso(k.fecha_alta_contrato), baja: iso(k.fecha_baja_contrato) } : null, ciclo: cicloPorContrato.get(`${String(c.userProjectId || "")}:${c.contractIndex}`) || null };
            }),
        })));
    }
    catch (error) {
        console.error("Historial de altas ARCA error:", error);
        res.status(500).json({ error: "No se pudo leer el registro de altas." });
    }
});
/**
 * GET /contratos/altas-arca/historial/:logId/tandas/:n/html — la pantalla de ARCA (HTML anonimizado:
 * sin CUIL/CUIT ni VIEWSTATE) tal como quedó en esa tanda. Aparte del listado porque pesa.
 */
router.get("/contratos/altas-arca/historial/:logId/tandas/:n/html", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        const { logId, n } = req.params;
        if (!Types.ObjectId.isValid(logId) || !Number.isInteger(Number(n))) {
            res.status(400).json({ error: "Pedido inválido." });
            return;
        }
        const log = await ArcaAltasLog.findOne({ _id: logId, tenantId: req.tenantObjectId }).select("tandas.n tandas.html").lean();
        const tanda = (log?.tandas || []).find((t) => Number(t.n) === Number(n));
        if (!tanda?.html) {
            res.status(404).json({ error: "Esa tanda no tiene la pantalla de ARCA guardada." });
            return;
        }
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.setHeader("Content-Disposition", `inline; filename="arca-tanda-${n}.html"`);
        res.send(tanda.html);
    }
    catch (error) {
        console.error("HTML de tanda error:", error);
        res.status(500).json({ error: "No se pudo leer la pantalla de esa tanda." });
    }
});
/**
 * POST /contratos/altas-arca/constancias { empresaId } — baja de ARCA las constancias de las altas ya
 * presentadas de esa empleadora y las manda a donde va cada una (Outbox o «No firmar»). Arranca y
 * vuelve; se sigue por el GET. 409 si otra corrida de ARCA tiene la sesión.
 */
router.post("/contratos/altas-arca/constancias", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        const r = await arrancarDescargaConstancias({ tenantId: String(req.tenantObjectId), tenantObjectId: req.tenantObjectId, tenantCarpeta: req.tenantId || "unknown_tenant", empresaId: String(req.body?.empresaId || ""), usuarioId: req.user?.userId });
        res.json({ arrancada: true, ...r });
    }
    catch (error) {
        if (error instanceof CandadoArcaOcupado) {
            res.status(409).json({ error: error.message, ocupadaPor: error.tipo });
            return;
        }
        res.status(400).json({ error: String(error?.message || error) });
    }
});
/** GET /contratos/altas-arca/constancias?empresaId=… — cuántas esperan su constancia y el avance de la descarga. */
/*
  DESCARGA AUTOMÁTICA DE CONSTANCIAS (ver `services/arca/descargaConstanciasAutomatica.ts`): el interruptor y
  el horario, por tenant, como los de la presentación automática. Mismo permiso que la conexión de ARCA.
*/
/**
 * GET /contratos/altas-arca/constancias/pendientes — la pantalla «A.R.C.A Descargas Automáticas»: todas las
 * altas presentadas que esperan su constancia (todas las empleadoras), cuándo es la próxima descarga
 * automática, la última corrida y lo que se está forzando ahora.
 */
router.get("/contratos/altas-arca/constancias/pendientes", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        const t = await Tenant.findById(req.tenantObjectId).select("integrations.arcaSimplificacion.descargaConstancias").lean();
        const dc = t?.integrations?.arcaSimplificacion?.descargaConstancias || {};
        const cfg = configDe({ hora: dc.hora ?? 15, minuto: dc.minuto ?? 0 });
        const hoy = hoyArgentina();
        const ahora = new Date();
        const [pendientes, constancias, corridas] = await Promise.all([
            pendientesDeConstanciaTodas(req.tenantObjectId),
            constanciasDeLaPantalla(req.tenantObjectId),
            // El historial: las últimas corridas de descarga, sea cual sea su origen (encadenada, barrido o a mano).
            ArcaDescargaLog.find({ tenantId: req.tenantObjectId }).sort({ arrancadaEl: -1 }).limit(20).select("-tenantId -__v").lean(),
        ]);
        // El estado de cada una sale de `constancias_arca` (07/11/2026): nueva, esperando su reintento o en revisión, con sus intentos.
        const cicloPorContrato = new Map(constancias.map((k) => [`${k.userProjectId}:${k.contractIndex}`, k]));
        const d = descargaConstanciasDe(String(req.tenantObjectId));
        const f = forzadoDe(String(req.tenantObjectId));
        res.json({
            activa: !!dc.activa,
            // «Bajar constancias al presentar» (11/11/2026): la descarga encadenada a cada presentación; el horario es el del barrido.
            alPresentar: bajaAlPresentar(dc),
            // Las tandas recién presentadas que esperan su turno en ARCA o se están bajando.
            encadenadas: encadenadasEnFila(String(req.tenantObjectId)).map((t) => ({ empresaId: t.empresaId, empresaRazonSocial: t.empresaRazonSocial, estado: t.estado, presentadaEl: t.terminadaEl, items: t.items })),
            corridas,
            config: { hora: cfg.hora, minuto: cfg.minuto },
            ahora: ahora.toISOString(),
            hoy,
            proximaCorrida: proximaDescarga(cfg, !!dc.activa, dc.ultimoDia, ahora, hoy),
            ultimaCorrida: dc.ultimaCorrida || null,
            maxPorEmpleadora: MAX_POR_EMPLEADORA,
            pendientes: pendientes.map((p) => ({ userProjectId: p.userProjectId, contractIndex: p.contractIndex, userId: p.userId, nombre: p.nombre, cuil: p.cuil, fechaAlta: p.fechaAlta, presentadaEl: p.presentadaEl, empresa: { _id: p.empresaId, razonSocial: p.empresaRazonSocial }, ciclo: cicloDe(cicloPorContrato.get(`${p.userProjectId}:${p.contractIndex}`)) })),
            // Las que se validaron pero cuyo documento se perdió (borrado: «Volver a bajar») o se movió fuera del circuito («Retomar el circuito»).
            noUbicadas: constancias.filter((k) => k.noUbicado || k.fueraDelCircuito),
            // La descarga de UNA empleadora que corre ahora (forzada o automática), con sus eventos; y el forzado en masa, si lo hay.
            descarga: d ? { empresaId: d.empresaId, empresaRazonSocial: d.empresaRazonSocial, total: d.total, corriendo: !d.terminada, arrancadaEl: d.arrancadaEl, eventos: d.eventos, origen: d.origen, presentacionTerminadaEl: d.presentacionTerminadaEl || null } : null,
            forzado: f ? { ...f } : null,
        });
    }
    catch (error) {
        console.error("Pendientes de constancia error:", error);
        res.status(500).json({ error: String(error?.message || "Internal server error") });
    }
});
/**
 * GET /contratos/altas-arca/constancias/buscar?q=… — LA BÚSQUEDA GLOBAL del Registro (07/11/2026): por
 * persona, CUIL o código de archivo («ID-000663»), en las constancias (todas las empleadoras) Y en los
 * documentos de TODAS las carpetas de Dropbox —no sólo la que se está mirando, como en Documentos—.
 * Dropbox busca palabras enteras del nombre (el apellido, el CUIL, el código), no cualquier pedazo.
 */
router.get("/contratos/altas-arca/constancias/buscar", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        const q = String(req.query?.q || "").trim();
        if (q.length < 3) {
            res.json({ registros: [], documentos: [] });
            return;
        }
        const sinAcentos = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
        const palabras = sinAcentos(q).split(/\s+/).filter(Boolean);
        const digitos = q.replace(/\D/g, "");
        const codigo = /ID-?\d{3,}/i.exec(q)?.[0]?.toUpperCase().replace(/^ID-?/, "ID-") || "";
        const registros = (await constanciasDeLaPantalla(req.tenantObjectId)).filter((k) => {
            if (codigo && k.documento?.codigo?.includes(codigo))
                return true;
            if (digitos.length >= 5 && digitos.length === q.replace(/[\s-]/g, "").length && k.cuil.includes(digitos))
                return true;
            return palabras.every((p) => sinAcentos(k.nombre).includes(p));
        });
        let documentos = [];
        const tenant = await Tenant.findById(req.tenantObjectId).lean();
        const cfg = getTenantDropboxConfig(tenant);
        if (cfg) {
            // Toda la cuenta, no sólo la raíz de HelloSign: las constancias archivadas viven en /WEPRODU/ARCA.
            const hallados = await buscarArchivos(String(req.tenantObjectId), cfg, q, { max: 50 }).catch(() => []);
            documentos = hallados.filter((e) => e.tag === "file").map((e) => ({ nombre: e.name, path: e.path, carpeta: e.path.replace(/\/[^/]+$/, "") }));
        }
        res.json({ registros, documentos });
    }
    catch (error) {
        console.error("Buscar constancias error:", error);
        res.status(500).json({ error: String(error?.message || "Internal server error") });
    }
});
/**
 * POST /contratos/altas-arca/constancias/redescargar { claves[] } — «VOLVER A BAJAR» las constancias cuyo
 * documento no se ubica (07/11/2026): se mira antes en Dropbox (si reapareció, no se toca), se limpia la
 * validación del contrato y vuelven a la cola como nuevas. Idempotente: lo ya pedido no se repite.
 * No abre ARCA: sale en la próxima descarga, o con «Forzar descarga».
 */
router.post("/contratos/altas-arca/constancias/redescargar", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        const claves = (Array.isArray(req.body?.claves) ? req.body.claves : []).map((c) => String(c || "")).filter((c) => /^\d{11}\|\d{11}\|\d{4}-\d{2}-\d{2}$/.test(c));
        if (claves.length === 0) {
            res.status(400).json({ error: "No hay constancias para volver a bajar." });
            return;
        }
        const tenant = await Tenant.findById(req.tenantObjectId).lean();
        const resultados = await volverABajar(req.tenantObjectId, claves, { cfg: getTenantDropboxConfig(tenant), porUsuarioId: req.user?.userId || null });
        res.json({ resultados });
    }
    catch (error) {
        console.error("Redescargar constancias error:", error);
        res.status(500).json({ error: String(error?.message || "Internal server error") });
    }
});
/**
 * POST /contratos/altas-arca/constancias/retomar { claves[] } — «RETOMAR EL CIRCUITO» (07/11/2026): el
 * documento apareció fuera de las carpetas del circuito. Se valida el PDF contra el contrato y se copia de
 * vuelta al Outbox (o a «No firmar»); si no es la constancia, se vuelve a bajar de ARCA. Idempotente.
 */
router.post("/contratos/altas-arca/constancias/retomar", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        const claves = (Array.isArray(req.body?.claves) ? req.body.claves : []).map((c) => String(c || "")).filter((c) => /^\d{11}\|\d{11}\|\d{4}-\d{2}-\d{2}$/.test(c));
        if (claves.length === 0) {
            res.status(400).json({ error: "No hay constancias para retomar." });
            return;
        }
        const tenant = await Tenant.findById(req.tenantObjectId).lean();
        const resultados = await retomarElCircuito(req.tenantObjectId, claves, { cfg: getTenantDropboxConfig(tenant), porUsuarioId: req.user?.userId || null });
        res.json({ resultados });
    }
    catch (error) {
        console.error("Retomar circuito de constancias error:", error);
        res.status(400).json({ error: String(error?.message || error) });
    }
});
/** POST /contratos/altas-arca/constancias/forzar — baja YA las constancias pedidas (`items[]`), una corrida por empleadora, en fila. */
router.post("/contratos/altas-arca/constancias/forzar", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        const items = (Array.isArray(req.body?.items) ? req.body.items : [])
            .map((i) => ({ userProjectId: String(i?.userProjectId || ""), contractIndex: Number(i?.contractIndex) }))
            .filter((i) => Types.ObjectId.isValid(i.userProjectId) && Number.isInteger(i.contractIndex) && i.contractIndex >= 0);
        if (items.length === 0) {
            res.status(400).json({ error: "No hay constancias para bajar." });
            return;
        }
        const r = await forzarDescargaConstancias(String(req.tenantObjectId), req.tenantObjectId, req.tenantId || "unknown_tenant", items, req.user?.userId);
        res.json({ arrancada: true, ...r });
    }
    catch (error) {
        if (error instanceof CandadoArcaOcupado) {
            res.status(409).json({ error: error.message, ocupadaPor: error.tipo });
            return;
        }
        res.status(400).json({ error: String(error?.message || error) });
    }
});
router.get("/contratos/altas-arca/constancias/automatica", requireTenant, authenticateToken, requirePermission(["admin_contracts:view", "config_afip:view"]), async (req, res) => {
    try {
        const t = await Tenant.findById(req.tenantObjectId).select("integrations.arcaSimplificacion.descargaConstancias").lean();
        const dc = t?.integrations?.arcaSimplificacion?.descargaConstancias || {};
        const cfg = configDe({ hora: dc.hora ?? 15, minuto: dc.minuto ?? 0 });
        res.json({ activa: !!dc.activa, alPresentar: bajaAlPresentar(dc), config: { hora: cfg.hora, minuto: cfg.minuto }, ahora: new Date().toISOString(), hoy: hoyArgentina(), ultimaCorrida: dc.ultimaCorrida || null, maxPorEmpleadora: MAX_POR_EMPLEADORA });
    }
    catch (error) {
        console.error("Get descarga constancias automatica error:", error);
        res.status(500).json({ error: String(error?.message || "Internal server error") });
    }
});
router.put("/contratos/altas-arca/constancias/automatica", requireTenant, authenticateToken, requirePermission(["admin_contracts:view", "config_afip:view"]), async (req, res) => {
    try {
        const v = validarConfig({ hora: req.body?.hora, minuto: req.body?.minuto });
        if (v.ok === false) {
            res.status(400).json({ error: v.error });
            return;
        }
        const base = "integrations.arcaSimplificacion.descargaConstancias";
        const set = {};
        for (const [k, val] of Object.entries(v.cambios))
            set[`${base}.${k}`] = val;
        if (req.body?.activa !== undefined)
            set[`${base}.activa`] = req.body.activa === true;
        // «Bajar constancias al presentar»: independiente del barrido (se puede tener una sin la otra).
        if (req.body?.alPresentar !== undefined)
            set[`${base}.alPresentar`] = req.body.alPresentar === true;
        const t = await Tenant.findById(req.tenantObjectId).select(base).lean();
        const dc = t?.integrations?.arcaSimplificacion?.descargaConstancias || {};
        const cfg = configDe({ hora: dc.hora ?? 15, minuto: dc.minuto ?? 0, ...v.cambios });
        // Prendida DESPUÉS de la hora, arranca mañana: prender un interruptor no tiene que entrar a ARCA en el acto.
        if (req.body?.activa === true && !dc.activa && yaPasoLaHora(cfg))
            set[`${base}.ultimoDia`] = hoyArgentina();
        if (Object.keys(set).length > 0)
            await Tenant.updateOne({ _id: req.tenantObjectId }, { $set: set });
        res.json({ activa: req.body?.activa !== undefined ? req.body.activa === true : !!dc.activa, alPresentar: req.body?.alPresentar !== undefined ? req.body.alPresentar === true : bajaAlPresentar(dc), config: { hora: cfg.hora, minuto: cfg.minuto } });
    }
    catch (error) {
        console.error("Put descarga constancias automatica error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
router.get("/contratos/altas-arca/constancias", requireTenant, authenticateToken, requirePermission("admin_contracts:view"), async (req, res) => {
    try {
        const d = descargaConstanciasDe(String(req.tenantObjectId));
        const empresaId = String(req.query?.empresaId || "");
        const pendientes = empresaId ? (await pendientesDeConstancia(req.tenantObjectId, empresaId)).length : 0;
        res.json({ pendientes, hay: !!d, corriendo: !!d && !d.terminada, empresaId: d?.empresaId, total: d?.total || 0, eventos: d?.eventos || [] });
    }
    catch (error) {
        console.error("Constancias de alta error:", error);
        res.status(500).json({ error: "No se pudo leer el estado de la descarga." });
    }
});
router.get("/contratos/obras-sociales/pendientes", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const empresa = String(req.query?.empresa || "");
        const pendientes = await pendientesObraSocial(req.tenantObjectId, empresa);
        res.json(pendientes);
    }
    catch (error) {
        if (error instanceof LoteObrasSocialesError) {
            res.status(error.status).json({ error: error.message });
            return;
        }
        console.error("Pendientes obras sociales error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/**
 * POST /contratos/obras-sociales/constatar
 *
 * La punta de escritura del camino automático. Body:
 *   { empresa, origen: "script", items: [{ cuil, rnos }], dryRun?, forzar? }
 *
 * Corre EXACTAMENTE la misma validación que el panel de pegado —mismo servicio— porque escribir por
 * API saltea la previsualización humana que hasta ahora era la última red. La regla de catálogo
 * ("este RNOS existe y la empleadora lo tiene registrado ante ARCA") vivía en el navegador; acá está
 * del lado del server, donde no se puede saltear.
 *
 * Es idempotente por contrato: lo ya constatado queda bloqueado y no se pisa, así que el mismo lote
 * dos veces no cambia nada la segunda vez.
 */
router.post("/contratos/obras-sociales/constatar", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const r = await aplicarLoteObrasSociales({
            tenantObjectId: req.tenantObjectId,
            empresaId: String(req.body?.empresa || req.body?.empresaId || ""),
            filas: Array.isArray(req.body?.items) ? req.body.items : [],
            previsualizar: req.body?.dryRun === true,
            forzar: req.body?.forzar === true,
            origen: req.body?.origen === "panel" ? "panel" : "script",
            usuarioId: req.user?.userId,
        });
        // Se traduce a la forma que el script entiende: cuántas entraron y, de las que no, POR QUÉ. Un
        // "rechazadas: 3" sin motivo obliga a adivinar entre catálogo, empleadora y ya-constatada, que se
        // arreglan de tres formas distintas.
        const rechazadas = [
            ...r.rnosDesconocido.map((x) => ({ ...x, motivo: "El código no está en el catálogo de Obras Sociales." })),
            ...r.noRegistrada.map((x) => ({ cuil: x.cuil, rnos: x.rnos, motivo: `«${x.nombre}» no está entre las obras sociales que la empleadora tiene registradas ante ARCA.` })),
            ...r.yaBloqueados.map((cuil) => ({ cuil, rnos: "", motivo: "Ya estaba constatada: no se pisa (usá forzar para reemplazarla)." })),
            ...r.sinContrato.map((cuil) => ({ cuil, rnos: "", motivo: "No tiene ningún contrato con esa empleadora." })),
        ];
        res.json({ aplicadas: r.aplicados, contratosAlcanzados: r.contratosAlcanzados, sinObraSocial: r.noFigura, rechazadas, dryRun: r.previsualizacion });
    }
    catch (error) {
        if (error instanceof LoteObrasSocialesError) {
            res.status(error.status).json({ error: error.message });
            return;
        }
        console.error("Constatar obras sociales error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// PATCH /projects/:projectId/members/:userId/contracts/:index/sucursal-arca - Elige la sucursal del
// padrón de ARCA (domicilio de desempeño) de un contrato puntual, igual que empresa-contrato.
//
// Solo se admiten sucursales asignadas a la empresa empleadora del contrato: el código sale del
// padrón de ESE CUIT, así que una sucursal de otra empresa daría un alta válida para ARCA pero mal
// declarada. Al cambiar de sucursal se limpia `actividadArca`, porque las actividades son de la
// sucursal y la elegida antes puede no existir en la nueva.
router.patch("/projects/:projectId/members/:userId/contracts/:index/sucursal-arca", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const { projectId, userId, index } = req.params;
        const sucursalArcaId = req.body?.sucursalArcaId ? String(req.body.sucursalArcaId) : "";
        const project = await Project.findOne({ _id: projectId, tenantId: req.tenantObjectId }).select("_id").lean();
        if (!project) {
            res.status(404).json({ error: "Project not found" });
            return;
        }
        const up = await UserProject.findOne({ projectId, userId });
        // Por `_id` cuando el cliente lo manda: el índice es una posición y puede haber cambiado.
        const idx = up ? resolverIndiceContrato(up, index) : -1;
        if (!up || idx < 0) {
            res.status(404).json({ error: "Contrato no encontrado" });
            return;
        }
        const contrato = up.contracts[idx];
        if (sucursalArcaId) {
            if (!contrato.empresaContratoId) {
                res.status(400).json({ error: "Primero hay que elegir la Empresa del Contrato: la sucursal sale de su padrón de ARCA" });
                return;
            }
            const empresa = await Company.findById(contrato.empresaContratoId).select("sucursalIds razonSocial").lean();
            const asignada = (empresa?.sucursalIds || []).some((id) => String(id) === sucursalArcaId);
            if (!asignada) {
                res.status(400).json({ error: "Esa sucursal no está asignada a la empresa del contrato. Asignásela en Configuración → Empresas." });
                return;
            }
        }
        const cambioDeSucursal = String(contrato.sucursalArcaId || "") !== sucursalArcaId;
        up.contracts[idx] = {
            ...contrato.toObject(),
            sucursalArcaId: sucursalArcaId || null,
            actividadArca: cambioDeSucursal ? "" : contrato.actividadArca || "",
        };
        up.markModified("contracts");
        await up.save();
        res.json({ sucursalArcaId: sucursalArcaId || null, actividadArca: cambioDeSucursal ? "" : contrato.actividadArca || "" });
    }
    catch (error) {
        console.error("Update contract sucursal-arca error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// PATCH /projects/:projectId/members/:userId/contracts/:index/actividad-arca - Elige la actividad
// del domicilio de desempeño de un contrato puntual.
//
// Solo hace falta cuando la sucursal del contrato tiene MÁS DE UNA actividad declarada (ARCA lo
// permite). Con una sola, el contrato la hereda y este campo queda vacío. Se valida contra las
// actividades realmente declaradas para esa sucursal: sin esto se podría guardar un código de otro
// domicilio, que es exactamente el bug que este cambio vino a arreglar.
router.patch("/projects/:projectId/members/:userId/contracts/:index/actividad-arca", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const { projectId, userId, index } = req.params;
        const actividadArca = req.body?.actividadArca ? String(req.body.actividadArca).replace(/\D/g, "") : "";
        const project = await Project.findOne({ _id: projectId, tenantId: req.tenantObjectId }).select("_id").lean();
        if (!project) {
            res.status(404).json({ error: "Project not found" });
            return;
        }
        const up = await UserProject.findOne({ projectId, userId });
        // Por `_id` cuando el cliente lo manda: el índice es una posición y puede haber cambiado.
        const idx = up ? resolverIndiceContrato(up, index) : -1;
        if (!up || idx < 0) {
            res.status(404).json({ error: "Contrato no encontrado" });
            return;
        }
        const contrato = up.contracts[idx];
        if (actividadArca) {
            /*
              LA SUCURSAL SE RESUELVE COMO LA LEE EL FRONT: la del contrato, y si no eligió ninguna, la que
              la empleadora dejó marcada con ★.
      
              Preguntar solo por `contrato.sucursalArcaId` rechazaba con «Primero hay que elegir la
              Sucursal» a alguien que la está viendo puesta en pantalla: el default se RESUELVE al leer y no
              se escribe, así que el contrato no lo tiene aunque el domicilio esté decidido. La regla de
              resolución tiene que ser la misma de los dos lados o el formulario ofrece algo que la ruta
              niega.
            */
            /*
              Los TRES escalones, en el mismo orden que el front: contrato → empleadora → instalación.
      
              El global se toma solo si esta empleadora tiene ese domicilio declarado: el código de
              domicilio es POR CUIT, así que uno global puede no existir para este CUIT y ARCA rechazaría el
              alta. Mejor pedir que se elija a mandar un código que el organismo no reconoce.
            */
            const empresaDelContrato = contrato.empresaContratoId ? await Company.findById(contrato.empresaContratoId).select("defaultsArca.sucursalId sucursalIds sucursalActividades").lean() : null;
            const globalDefaults = await getArcaDefaults();
            const sucursalGlobal = globalDefaults.sucursalId ? String(globalDefaults.sucursalId) : "";
            const sucursalesDeLaEmpresa = (empresaDelContrato?.sucursalIds || []).map(String);
            const globalAplica = sucursalGlobal && sucursalesDeLaEmpresa.includes(sucursalGlobal);
            const sucursalId = contrato.sucursalArcaId || empresaDelContrato?.defaultsArca?.sucursalId || (globalAplica ? sucursalGlobal : null);
            if (!sucursalId) {
                res.status(400).json({ error: "Primero hay que elegir la Sucursal: las actividades son del domicilio de desempeño" });
                return;
            }
            const sucursal = await ArcaSucursal.findById(sucursalId).select("actividades codigo").lean();
            if (!sucursal) {
                res.status(400).json({ error: "La sucursal del contrato ya no existe en el catálogo" });
                return;
            }
            /*
              CONTRA LAS ACTIVIDADES DE ESTA EMPRESA en esa sucursal, no contra las del catálogo. Las
              actividades son por CUIT (`compartido/sucursalesDeEmpresa.ts`): validando contra el domicilio,
              2030 no podía elegir 602900 —que ARCA sí le tiene habilitada en Ruiz Huidobro— porque el
              catálogo sólo conocía la de otra empresa. Es la misma lista que ofrece el selector del front.
            */
            const asociaciones = empresaDelContrato?.sucursalActividades;
            const declarada = actividadesDeSucursalParaEmpresa(asociaciones, sucursalId).some((a) => String(a.codigo).replace(/\D/g, "") === actividadArca);
            if (!declarada) {
                res.status(400).json({ error: `Esa actividad no está habilitada para la empresa en la sucursal ${codigoDeSucursalParaEmpresa(asociaciones, sucursalId, sucursal.codigo).codigo}` });
                return;
            }
        }
        up.contracts[idx] = { ...contrato.toObject(), actividadArca };
        up.markModified("contracts");
        await up.save();
        res.json({ actividadArca });
    }
    catch (error) {
        console.error("Update contract actividad-arca error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/**
 * PATCH /projects/:projectId/members/:userId/contracts/:index/puesto-desempenado
 *   { puestoDesempenado: "4132" }  → este contrato declara ese puesto
 *   { puestoDesempenado: "" }      → vuelve a heredar el que le toca por defecto
 *
 * El puesto desempeñado (registro de 85) elegido para UN contrato, desde «Datos ARCA». Tiene que
 * existir y estar activo en el catálogo. No toca nada más del contrato.
 */
router.patch("/projects/:projectId/members/:userId/contracts/:index/puesto-desempenado", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const { projectId, userId, index } = req.params;
        const project = await Project.findOne({ _id: projectId, tenantId: req.tenantObjectId }).select("_id").lean();
        if (!project) {
            res.status(404).json({ error: "Project not found" });
            return;
        }
        const up = await UserProject.findOne({ projectId, userId });
        // Por `_id` cuando el cliente lo manda: el índice es una posición y puede haber cambiado.
        const idx = up ? resolverIndiceContrato(up, index) : -1;
        if (!up || idx < 0) {
            res.status(404).json({ error: "Contrato no encontrado" });
            return;
        }
        const puesto = await puestoParaGuardar(req.body?.puestoDesempenado ?? "");
        if (puesto.error) {
            res.status(400).json({ error: puesto.error });
            return;
        }
        const contrato = up.contracts[idx];
        up.contracts[idx] = { ...contrato.toObject(), puestoDesempenado: puesto.valor || "" };
        up.markModified("contracts");
        await up.save();
        res.json({ puestoDesempenado: puesto.valor || "" });
    }
    catch (error) {
        console.error("Update contract puesto-desempenado error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/**
 * PATCH .../contracts/:index/categoria-sat — cambia la categoría profesional de UN contrato.
 *
 * POR QUÉ ES UNA RUTA Y NO UN CAMPO MÁS DEL GUARDADO DEL WIZARD
 *
 * La categoría es lo ÚNICO del encuadre convencional que viaja a ARCA (pos. 101-106): el convenio va
 * en blanco y el organismo lo deduce de ella. Hasta ahora solo se podía cambiar desde el wizard del
 * miembro, así que desde «Datos ARCA» —que es donde se está mirando el alta— había que salir, abrir
 * otra pantalla y volver.
 *
 * LOS SUELDOS SE RECALCULAN ACÁ, y esa es la razón de que esto no sea un `$set` de un campo.
 *
 * El contrato guarda `sueldo_neto`, `sueldo_bruto`, `sueldo_diario_neto` y `diferencia_diaria_neto`
 * DERIVADOS de la categoría. El wizard los recalcula en un efecto; una ruta que escribiera solo
 * `categoria_sat_id` dejaría el contrato con la categoría de un convenio y el sueldo de otro, sin que
 * nada avisara. Las fórmulas son las mismas que las del wizard, a propósito: si alguna vez cambian,
 * tienen que cambiar en los dos lados.
 *
 * `sueldo_mano` y su versión en letras NO se tocan: salen de `sueldo_jornada × jornadas`, que es lo
 * que se pactó con la persona y no depende de la categoría.
 */
router.patch("/projects/:projectId/members/:userId/contracts/:index/categoria-sat", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const { projectId, userId, index } = req.params;
        /*
          `null` LIMPIA la categoría, no es un error de entrada.
    
          Cambiar de convenio con una categoría de otro deja al contrato en un estado que ARCA rechaza:
          la categoría manda al archivo y el convenio que el organismo deduce de ella no es el que se
          eligió. Dejarla ahí «hasta que alguien la corrija» es lo que produce altas rechazadas, así que
          se limpia y el checklist la marca como faltante — que es lo que de verdad es.
        */
        const limpiar = req.body?.categoriaSatId === null;
        const categoriaSatId = Number(req.body?.categoriaSatId);
        if (!limpiar && (!Number.isFinite(categoriaSatId) || categoriaSatId <= 0)) {
            res.status(400).json({ error: "Falta la categoría." });
            return;
        }
        const project = await Project.findOne({ _id: projectId, tenantId: req.tenantObjectId }).select("_id").lean();
        if (!project) {
            res.status(404).json({ error: "Project not found" });
            return;
        }
        const up = await UserProject.findOne({ projectId, userId });
        const idx = up ? resolverIndiceContrato(up, index) : -1;
        if (!up || idx < 0) {
            res.status(404).json({ error: "Contrato no encontrado" });
            return;
        }
        /*
          SE RESUELVE POR LA MISMA VISTA QUE LEE EL FRONT, no por la colección `categorias-sat`.
    
          Acá había un bug de verdad: consultar `CategoriaSat` directo. El catálogo real ya no es esa
          colección —es `convenio → grupo (escala) → categoría`, y `categorias-sat` quedó como tabla
          vieja—; lo que el front lista viene aplanado por `listarCategoriasCompat`. El `findOne` no
          encontraba nada y la ruta contestaba «esa categoría no existe en el catálogo» para categorías
          que el usuario estaba viendo en pantalla.
    
          `buscarCategoriaCompatPorLegacyId` busca en el modelo nuevo y cae a la tabla vieja si la
          migración todavía no corrió en esa base — que es la misma regla que usa la lectura.
        */
        if (limpiar) {
            const contrato = up.contracts[idx];
            // Los sueldos derivados vuelven a 0 con ella: son de la escala de ESA categoría, y dejarlos
            // sería mostrar el sueldo de un encuadre que ya no está.
            up.contracts[idx] = { ...contrato.toObject(), categoria_sat_id: null, nombre_categoria_sat: "", sueldo_neto: 0, sueldo_bruto: 0, sueldo_diario_neto: 0, diferencia_diaria_neto: 0 };
            up.markModified("contracts");
            await up.save();
            res.json({ categoria_sat_id: null, nombre_categoria_sat: "", sueldo_neto: 0, sueldo_bruto: 0, sueldo_diario_neto: 0, diferencia_diaria_neto: 0 });
            return;
        }
        const cat = await buscarCategoriaCompatPorLegacyId(categoriaSatId);
        if (!cat) {
            res.status(400).json({ error: "Esa categoría no existe en el catálogo." });
            return;
        }
        // Las no elegibles son alias que existen solo para resolver contratos históricos: sirven para
        // LEER uno ya cargado, no para elegir. Guardarla acá sería cargar a mano lo que el catálogo marcó
        // como no ofrecible.
        if (cat.isActive === false) {
            res.status(400).json({ error: "Esa categoría no se puede elegir: quedó como alias de una anterior." });
            return;
        }
        const contrato = up.contracts[idx];
        /*
          LA MISMA REGLA QUE EL ALTA. Esta ruta era el camino para saltearla: se daba de alta con la
          categoría correcta y después se la cambiaba desde «Datos ARCA», sin pasar por ningún control.
    
          El motivo viaja en el body igual que en el wizard; sin él, 422.
        */
        const proyectoConValoracion = await Project.findById(projectId).select("valoracionId valoracionesPorRol").lean();
        const veredicto = await revisarValoracion({
            // Un contrato que ya existe: se mide contra la regla con la que nació (ver `reglaDeValoracion`).
            regla: await reglaDeValoracion({ proyecto: proyectoConValoracion, contrato, esNuevo: false }),
            rolFrameId: contrato.rol_frame_id,
            categoriaSatId: categoriaSatId,
            motivo: req.body?.valoracionOverride?.motivo,
        });
        if (veredicto.rechazo) {
            res.status(422).json(veredicto.rechazo);
            return;
        }
        const camposDeValoracion = veredicto.aGuardar(req.user.userId);
        // Los sueldos con la escala de la categoría NUEVA y el importe por jornada que ya tenía el contrato.
        const tipoDelContrato = Types.ObjectId.isValid(String(contrato.contrato_id || "")) ? await Contrato.findById(contrato.contrato_id).select("data.cantidadJornadas data.multiplicadorDiario data.importesEnCero").lean() : null;
        const sueldos = await sueldosConEscala({ ...contrato.toObject(), categoria_sat_id: categoriaSatId }, tipoDelContrato);
        const { sueldo_neto, sueldo_bruto, sueldo_diario_neto, diferencia_diaria_neto } = sueldos;
        up.contracts[idx] = {
            ...contrato.toObject(),
            ...camposDeValoracion,
            categoria_sat_id: categoriaSatId,
            nombre_categoria_sat: cat.name || "",
            ...sueldos,
        };
        up.markModified("contracts");
        await up.save();
        res.json({ categoria_sat_id: categoriaSatId, nombre_categoria_sat: cat.name || "", sueldo_neto, sueldo_bruto, sueldo_diario_neto, diferencia_diaria_neto, sueldo_mano: sueldos.sueldo_mano, sueldo_mano_texto: sueldos.sueldo_mano_texto });
    }
    catch (error) {
        console.error("Update contract categoria-sat error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// PATCH /projects/:projectId/members/:userId/contracts/:index/empresa-release - Igual que
// empresa-contrato de arriba, pero para la Empresa del Release (no es obligatoria).
router.patch("/projects/:projectId/members/:userId/contracts/:index/empresa-release", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const { projectId, userId, index } = req.params;
        const empresaReleaseId = req.body?.empresaReleaseId ? String(req.body.empresaReleaseId) : "";
        const project = await Project.findOne({ _id: projectId, tenantId: req.tenantObjectId }).select("_id").lean();
        if (!project) {
            res.status(404).json({ error: "Project not found" });
            return;
        }
        const up = await UserProject.findOne({ projectId, userId });
        // Por `_id` cuando el cliente lo manda: el índice es una posición y puede haber cambiado.
        const idx = up ? resolverIndiceContrato(up, index) : -1;
        if (!up || idx < 0) {
            res.status(404).json({ error: "Contrato no encontrado" });
            return;
        }
        let nombreEmpresaRelease = "";
        if (empresaReleaseId) {
            const empresa = await Company.findById(empresaReleaseId).select("razonSocial").lean();
            if (!empresa) {
                res.status(400).json({ error: "La empresa elegida no existe" });
                return;
            }
            nombreEmpresaRelease = empresa.razonSocial || "";
        }
        up.contracts[idx] = {
            ...up.contracts[idx].toObject(),
            empresaReleaseId: empresaReleaseId || null,
            nombre_empresa_release: nombreEmpresaRelease,
        };
        up.markModified("contracts");
        await up.save();
        res.json({ empresaReleaseId: empresaReleaseId || null, nombre_empresa_release: nombreEmpresaRelease });
    }
    catch (error) {
        console.error("Update contract empresa-release error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// PATCH /projects/:projectId/members/:userId/contracts/:index/alta-documento - Sube (o reemplaza) el
// PDF de "Alta" (AFIP/Servicios) de UN contrato puntual (por índice).
router.patch("/projects/:projectId/members/:userId/contracts/:index/alta-documento", requireTenant, authenticateToken, requireAnyRole, uploadAltaDocumento, async (req, res) => {
    try {
        const { projectId, userId, index } = req.params;
        if (!req.file) {
            res.status(400).json({ error: "No se recibió ningún archivo" });
            return;
        }
        const project = await Project.findOne({ _id: projectId, tenantId: req.tenantObjectId }).select("_id").lean();
        if (!project) {
            res.status(404).json({ error: "Project not found" });
            return;
        }
        const up = await UserProject.findOne({ projectId, userId });
        if (!up) {
            res.status(404).json({ error: "No hay contratos para esta persona en el proyecto" });
            return;
        }
        // Por `_id` cuando el cliente lo manda: el índice es una posición y puede haber cambiado.
        const idx = resolverIndiceContrato(up, index);
        if (idx < 0) {
            res.status(400).json({ error: "Contrato no encontrado" });
            return;
        }
        // Validar, guardar y rutear: el mismo camino que la descarga desde ARCA (`altaTempranaService.ts`).
        const tenantId = req.tenantId || "unknown_tenant";
        const r = await registrarAltaDeContrato({
            tenantObjectId: req.tenantObjectId,
            up,
            idx,
            userId,
            buffer: await fs.promises.readFile(req.file.path),
            altaDocumentoUrl: `/storage/${tenantId}/${userId}/contratos/${req.file.filename}`,
            altaDocumentoNombre: req.file.originalname,
            // Subida a mano: queda quién la subió (en el registro se distingue de la bajada desde ARCA y de la automática).
            origen: { modo: "subida", usuarioId: req.user?.userId },
        });
        if ("problemas" in r) {
            fs.promises.unlink(req.file.path).catch(() => { });
            res.status(422).json({ error: "El PDF no es la constancia de alta de este contrato. No se guardó, no se archivó y no se envió a firmar.", problemas: r.problemas });
            return;
        }
        res.json({ altaDocumentoUrl: r.altaDocumentoUrl, altaDocumentoNombre: r.altaDocumentoNombre, ruteo: r.ruteo });
    }
    catch (error) {
        console.error("Upload alta-documento error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// DELETE /projects/:projectId/members/:userId - Complete removal of a member from a project
router.delete("/projects/:projectId/members/:userId", requireTenant, authenticateToken, requireAnyRole, async (req, res) => {
    try {
        const { projectId, userId } = req.params;
        if (!Types.ObjectId.isValid(projectId) || !Types.ObjectId.isValid(userId))
            return res.status(400).json({ error: "Invalid id" });
        // Del tenant de quien pide: antes se filtraba sólo por id (30/10/2026).
        const project = await Project.findOne({ _id: projectId, tenantId: req.tenantObjectId }).select("teamConfig").lean();
        if (!project)
            return res.status(404).json({ error: "Project not found" });
        const filaPrevia = (project.teamConfig || []).find((c) => String(c.userId) === String(userId));
        // 1. Update Project: remove from assignedUsers, teamConfig, and coordinatorAssignments
        await Project.updateOne({ _id: projectId, tenantId: req.tenantObjectId }, {
            $pull: {
                assignedUsers: new Types.ObjectId(userId),
                teamConfig: { userId: new Types.ObjectId(userId) },
                coordinatorAssignments: { userId: new Types.ObjectId(userId) },
            },
        });
        // 2. Remove the UserProject document (it holds history and creates shift conflicts)
        const vinculos = await UserProject.find({ projectId, userId }).select("_id").lean();
        await UserProject.deleteMany({ projectId, userId });
        /*
          3. La ficha: `metadata.projects` guarda los ids de los UserProject (no del proyecto). Antes se sacaba
          `{ projectId }`, que no coincide con nada: quedaban referencias a vínculos borrados.
        */
        await User.updateOne({ _id: userId, tenantId: req.tenantObjectId }, {
            $pull: {
                projectIds: new Types.ObjectId(projectId),
                "metadata.projects": { $in: vinculos.map((v) => v._id) },
            },
        });
        if (filaPrevia?.areaShiftAssignments?.length) {
            await registrarCambiosDelEquipo({ tenantId: req.tenantObjectId, projectId, porUserId: req.user?.userId, origen: "quitar-del-equipo", cambios: [{ userId, campo: "areas", antes: JSON.parse(firmaDeAreas(filaPrevia.areaShiftAssignments)), despues: [] }] });
        }
        res.json({ message: "Member removed and data cleaned up successfully" });
    }
    catch (error) {
        console.error("Remove member error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
export { router as projectRoutes };
