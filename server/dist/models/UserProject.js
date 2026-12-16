import { Schema, model, Types } from "mongoose";
import { clavesAPoner } from "../utils/identidadContrato.js";
import { instalarAuditoriaDeContratos } from "../services/auditoriaContratos.js";
import { instalarEstadoAlGuardar } from "../services/estadoContratoAlGuardar.js";
import { camposDeContratoEnLapida } from "../utils/anulacionContrato.js";
const operacionArcaSchema = new Schema({
    via: { type: String, enum: ["modificaciones"] },
    fecha: { type: Date },
    resultado: { type: String, enum: ["presentada", "indeterminado", "fallida", "presentando", "anulada"] },
    clase: { type: String },
    motivo: { type: String },
    acuse: { type: Schema.Types.Mixed },
    payload: { type: Schema.Types.Mixed },
    relacion: { type: Schema.Types.Mixed },
    que: { type: String, enum: ["alta", "baja"] },
    cambios: { type: [new Schema({ campo: String, antes: String, despues: String }, { _id: false })], default: undefined },
    logId: { type: Schema.Types.ObjectId, ref: "ArcaAltasLog" },
    porConsulta: { type: Boolean },
    usuarioId: { type: Schema.Types.ObjectId, ref: "User", default: null },
}, { _id: false });
const contractSchema = new Schema({
    proyecto_id: { type: Number },
    empleado_id: { type: Number },
    estado_id: { type: Number },
    categoria_sat_id: { type: Number },
    fecha_alta_contrato: { type: String },
    fecha_baja_contrato: { type: String },
    contratoKey: { type: Schema.Types.ObjectId },
    estadoContrato: { type: String, enum: ["VIGENTE", "FINALIZADO", "SIN_DETERMINAR", "ANULADO"] },
    estadoContratoMotivo: { type: String },
    /** De dónde salió la baja: "ARCA_SYNC" = la escribió «Sincronizar bajas» con evidencia fuerte (etapa 3, paso 2). */
    origenBaja: { type: String },
    motivoBajaArca: { type: String },
    fechaTelegramaBaja: { type: String },
    bajaArca: {
        type: new Schema({ fin: String, situacionBaja: String, empleadoraCuit: String, bajaAnterior: String, aplicadaEl: Date, tipo: String }, { _id: false }),
        default: undefined,
    },
    anulacion: {
        type: new Schema({ el: Date, por: { type: Schema.Types.ObjectId, ref: "User" }, porNombre: String, motivo: String, claveFrame: String, claveIdentidad: String }, { _id: false }),
        default: undefined,
    },
    tipo_contrato_id: { type: Number },
    contrato_id: { type: Schema.Types.ObjectId, ref: "Contrato" },
    forma_pago_id: { type: Schema.Types.ObjectId, ref: "FormaPago", default: null },
    cantidad_jornadas_laborales: { type: Number },
    dias_por_semana: { type: Number },
    dias_semana: { type: [Number], default: undefined },
    dias_rotativos: { type: Boolean, default: false },
    fechas_trabajadas: { type: [String], default: undefined },
    sueldo_jornada: { type: Number },
    sueldo_mano: { type: Number },
    sueldo_mano_texto: { type: String },
    sueldo_diario_neto: { type: Number },
    diferencia_diaria_neto: { type: Number },
    sueldo_neto: { type: Number },
    sueldo_bruto: { type: Number },
    reemplazo: { type: Boolean },
    empleado_id_reemplezado: { type: Number },
    motivoReemplazoId: { type: Schema.Types.ObjectId, ref: "RequestConfig", default: null },
    observaciones: { type: String },
    sede_id: { type: Number },
    rol_frame_id: { type: Number },
    fecha_inicio_participacion: { type: String },
    fecha_fin_participacion: { type: String },
    hora_inicio: { type: String },
    hora_fin: { type: String },
    calificacion: { type: Number },
    fecha_carga: { type: String },
    puede_renovar_contrato: { type: Boolean },
    nombre_proyecto: { type: String },
    nombre_estado_empleado: { type: String },
    nombre_categoria_sat: { type: String },
    valoracion_id: { type: Schema.Types.ObjectId, ref: "Valoracion", default: null },
    valoracion_regla_id: { type: Schema.Types.ObjectId, ref: "Valoracion", default: null },
    nombre_valoracion: { type: String },
    valoracionOverride: {
        motivo: { type: String },
        por: { type: Schema.Types.ObjectId, ref: "User" },
        at: { type: Date },
    },
    nombre_contrato: { type: String },
    nombre_sede: { type: String },
    nombre_rol_frame: { type: String },
    areaId: { type: Schema.Types.ObjectId, ref: "Area" },
    shiftId: { type: Schema.Types.ObjectId, ref: "Shift" },
    nombre_area: { type: String },
    nombre_turno: { type: String },
    modalidadId: { type: Schema.Types.ObjectId, ref: "Modalidad", default: null },
    nombre_modalidad: { type: String },
    jornadas_ajustadas: { type: Boolean, default: false },
    motivo_ajuste_jornadas: { type: String, default: "" },
    empresaContratoId: { type: Schema.Types.ObjectId, ref: "Company" },
    empresaReleaseId: { type: Schema.Types.ObjectId, ref: "Company" },
    nombre_empresa_contrato: { type: String },
    nombre_empresa_release: { type: String },
    sucursalArcaId: { type: Schema.Types.ObjectId, ref: "ArcaSucursal" },
    actividadArca: { type: String },
    puestoDesempenado: { type: String },
    // Obra social del contrato: ver el comentario del campo en `IContract`.
    obraSocialId: { type: Number, default: null },
    obraSocialOrigen: { type: String, enum: ["constatada", "manual", "heredada-usuario"] },
    obraSocialConstatadaEn: { type: String, enum: ["sss", "arca"] },
    obraSocialConstatadaEl: { type: Date, default: null },
    obraSocialNoFigura: { type: Boolean, default: false },
    obraSocialSegunLiquidaciones: { type: String },
    obraSocialBloqueada: { type: Boolean, default: false },
    obraSocialAplicadaOrigen: { type: String, enum: ["panel", "script"] },
    obraSocialAplicadaPor: { type: Schema.Types.ObjectId, ref: "User", default: null },
    altaArcaPresentada: {
        type: new Schema({
            via: { type: String, enum: ["carga_masiva", "altas_masivas", "verificacion", "externa"] },
            fecha: { type: Date },
            // `anulada`: el alta se anuló en ARCA desde WeProdu (`anulacionArcaPresentada`): ya no traba ni se vuelve a presentar sola.
            resultado: { type: String, enum: ["presentada", "indeterminado", "fallida", "presentando", "anulada"] },
            codigoNovedad: { type: String },
            nroTransaccion: { type: String },
            motivo: { type: String },
            logId: { type: Schema.Types.ObjectId, ref: "ArcaAltasLog" },
            tanda: { type: Number },
            cat: { type: String },
            porConsulta: { type: Boolean },
            intentos: { type: Number },
            primerIntentoEl: { type: Date },
            registro: { type: String },
            // ARCA no mostró la relación: el alta volvió al trámite (09/12/2026, `arca/vueltaAlTramite.ts`).
            sinConstancia: { type: Boolean },
            devueltaAlTramiteEl: { type: Date },
        }, { _id: false }),
        default: undefined,
    },
    enviosArca: { type: Number },
    // Las operaciones de Modificaciones y Bajas: ver `IContract.bajaArcaPresentada` y hermanas.
    bajaArcaPresentada: { type: operacionArcaSchema, default: undefined },
    modificacionArcaPresentada: { type: operacionArcaSchema, default: undefined },
    anulacionArcaPresentada: { type: operacionArcaSchema, default: undefined },
    // La última verificación en ARCA de un alta trabada por «ARCA ya tiene un alta de ese día»: ver `IContract.verificacionArca`.
    verificacionArca: {
        type: new Schema({
            el: { type: Date },
            resultado: { type: String, enum: ["presentada", "revision_manual", "sin_alta"] },
            motivo: { type: String },
            relacion: { type: new Schema({ inicio: String, fin: String, baja: String, modalidad: String }, { _id: false }), default: undefined },
            origen: { type: String, enum: ["consulta", "sync"] },
            esperado: { type: new Schema({ inicio: String, fin: String, modalidad: String }, { _id: false }), default: undefined },
            encontradas: { type: [new Schema({ inicio: String, fin: String, modalidad: String }, { _id: false })], default: undefined },
            automatica: { type: Boolean },
            usuarioId: { type: Schema.Types.ObjectId, ref: "User" },
            auditoriaId: { type: Schema.Types.ObjectId, ref: "ArcaVerificacionAlta" },
        }, { _id: false }),
        default: undefined,
    },
    altaDocumentoUrl: { type: String },
    altaDocumentoNombre: { type: String },
    altaConstancia: { type: new Schema({ clave: String, nroTramite: String, validadaEl: Date, vaAFirma: Boolean, archivadaEn: String, enviadaComo: String, origen: { type: String, enum: ["automatica", "descarga", "subida"] }, porUsuarioId: { type: Schema.Types.ObjectId, ref: "User" }, tipo: { type: String, enum: ["alta", "baja"] }, dropboxId: String }, { _id: false }) },
    altaEnviadaAFirmarEl: { type: Date },
    constanciaVigenciaDesde: { type: String },
    constanciaVigenciaHasta: { type: String },
    constanciaVerificador: { type: String },
    constanciaCargadaAt: { type: Date },
    constanciaAfipEstado: { type: String, enum: ["activo", "inactivo", "desconocido"] },
    constanciaAfipConsultadaAt: { type: Date },
    constanciaAfipRaw: { type: Schema.Types.Mixed },
    constanciaAfipCuits: { type: [new Schema({ cuit: String, tipo: { type: String, enum: ["personal", "tercero"] }, titular: String, estado: { type: String, enum: ["activo", "inactivo", "desconocido"] }, denominacion: String, consultadaAt: Date }, { _id: false })], default: undefined },
    constanciaAfipDropboxSubidaAt: { type: Date },
    constanciaAfipDropboxPath: { type: String },
    firmaContratoUrl: { type: String },
    firmaContratoNombre: { type: String },
    firmaReleases: [
        {
            _id: false,
            releaseId: { type: String },
            nombre: { type: String },
            url: { type: String },
        },
    ],
    firmaEmpresaContratoId: { type: Schema.Types.ObjectId, ref: "Company" },
    firmaEmpresaReleaseId: { type: Schema.Types.ObjectId, ref: "Company" },
    firmaGeneradoAt: { type: Date },
    firmaReleasesGeneradoAt: { type: Date },
    firmaEnviadaAt: { type: Date },
    circuitoReparado: { type: Schema.Types.Mixed, default: undefined },
    cierreSinFirma: { type: Schema.Types.Mixed, default: undefined },
    reciboDesvinculado: { type: Schema.Types.Mixed, default: undefined },
    contenidoCustomContrato: { type: String, default: null, maxlength: 200000 },
    contenidoCustomReleases: [
        {
            _id: false,
            releaseId: { type: String },
            content: { type: String, maxlength: 200000 },
        },
    ],
    contenidoCustomEditadoPor: { type: Schema.Types.ObjectId, ref: "User" },
    contenidoCustomEditadoEl: { type: Date },
    solicitudId: { type: Schema.Types.ObjectId, ref: "User" },
    origen: { type: String, enum: ["agregar_miembro"] },
    contratoPadreKey: { type: Schema.Types.ObjectId },
    origenContrato: {
        type: new Schema({ nombre_proyecto: { type: String }, proyecto_id: { type: Number }, fecha_alta_contrato: { type: String } }, { _id: false }),
        default: undefined,
    },
    creadoDesdeArca: {
        type: new Schema({ el: Date, empleadoraCuit: String, inicio: String, fin: String, base: { type: new Schema({ userProjectId: String, posicion: Number }, { _id: false }) }, historico: Boolean }, { _id: false }),
        default: undefined,
    },
    areaShiftAssignments: [
        {
            areaId: { type: Schema.Types.ObjectId, ref: "Area" },
            shiftIds: [{ type: Schema.Types.ObjectId, ref: "Shift" }],
            sedeId: { type: Number },
        },
    ],
    sinCuitValidacion: {
        documentos: [
            {
                _id: false,
                tipo: { type: String, enum: ["pasaporte", "dni_precario", "residencia_tramite", "cuil_provisorio", "otro"] },
                numero: { type: String },
                archivoUrl: { type: String },
                archivoNombre: { type: String },
                observaciones: { type: String },
                cargadoPor: { type: Schema.Types.ObjectId, ref: "User" },
                cargadoPorNombre: { type: String },
                cargadoAt: { type: Date },
            },
        ],
        validado: { type: Boolean },
        validadoPor: { type: Schema.Types.ObjectId, ref: "User" },
        validadoPorNombre: { type: String },
        validadoAt: { type: Date },
        fechaSeguimiento: { type: String },
    },
}, { _id: false }); // subdocument, no need for _id usually unless we want addressable contracts
const userProjectSchema = new Schema({
    projectId: { type: Schema.Types.ObjectId, ref: "Project", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    externalProjectId: { type: Number, required: false },
    externalEmployeeId: { type: Number, required: false },
    nombre_proyecto: { type: String }, // User requested convenience field
    nombre_rol_frame: { type: String }, // User requested convenience field
    contracts: [contractSchema],
    areaId: { type: Schema.Types.ObjectId, ref: "Area" },
}, {
    timestamps: true,
    collection: "users_&_projects",
});
// Index to ensure one document per project per employee (internal IDs)
userProjectSchema.index({ projectId: 1, userId: 1 }, { unique: true });
// Contratos por vencer: busca por fecha de baja en vez de leer todas las asignaciones de un proyecto.
userProjectSchema.index({ "contracts.fecha_baja_contrato": 1 });
/*
  LA CLAVE DE CADA CONTRATO (etapa 2). Índice para buscar un contrato por su clave. NO es único a propósito:
  en un índice único multiclave cada contrato SIN clave cuenta como `null`, y durante la transición dos
  vínculos con un contrato sin clave cada uno chocarían. Las claves repetidas las reporta el backfill.
*/
userProjectSchema.index({ "contracts.contratoKey": 1 }, { partialFilterExpression: { "contracts.contratoKey": { $exists: true } } });
/*
  QUE NINGÚN CONTRATO PIERDA SU CLAVE (etapa 2). Hay ~30 lugares que reemplazan un contrato entero
  (asignar un objeto nuevo en una posición del array), y para Mongoose el reemplazo es un subdocumento nuevo, sin la clave del que
  estaba. En vez de confiar en que cada uno la arrastre —y en que el próximo que se escriba también—, el
  modelo anota al cargar qué clave tenía cada posición y, antes de guardar, la devuelve al que quedó en
  ese lugar (`clavesAPoner`). En `validate` y no en `save`: corre igual en los dos, y se puede probar sin base.
*/
userProjectSchema.post("init", function () {
    this.$locals.clavesAlCargar = (this.contracts || []).map((c) => (c?.contratoKey ? String(c.contratoKey) : null));
});
userProjectSchema.pre("validate", function () {
    const contratos = this.contracts || [];
    const decisiones = clavesAPoner(this.$locals?.clavesAlCargar, contratos.map((c) => ({ clave: c?.contratoKey ? String(c.contratoKey) : null, nuevo: !!c?.isNew })));
    decisiones.forEach((d, i) => {
        if (d)
            contratos[i].contratoKey = new Types.ObjectId(d.clave);
    });
    /*
      UNA LÁPIDA NO SE VUELVE A ESCRIBIR (etapa 2b). Hay endpoints que escriben por posición sin pasar por
      `resolverIndiceContrato` (firma digital, AFIP, transiciones de estado…): si uno apunta a la posición
      de un contrato anulado, le copiaría datos encima y lo resucitaría a medias. Mejor un error que eso.
    */
    contratos.forEach((c, i) => {
        if (c?.estadoContrato !== "ANULADO")
            return;
        const campos = camposDeContratoEnLapida(typeof c.toObject === "function" ? c.toObject() : c);
        if (campos.length)
            throw new Error(`El contrato de la posición ${i} está anulado: no se puede escribir (${campos.slice(0, 5).join(", ")}).`);
    });
});
// Después de guardar, lo guardado es el nuevo punto de partida (un segundo `save` del mismo documento).
userProjectSchema.post("save", function () {
    this.$locals.clavesAlCargar = (this.contracts || []).map((c) => (c?.contratoKey ? String(c.contratoKey) : null));
});
// Formas de pago: contar los contratos que usan una antes de dejar borrarla. Sólo los que tienen una.
userProjectSchema.index({ "contracts.forma_pago_id": 1 }, { partialFilterExpression: { "contracts.forma_pago_id": { $type: "objectId" } } });
/*
  EL PAR DE FRAME (proyecto, empleado) ES ÚNICO SÓLO CUANDO LOS DOS EXISTEN.

  Era `{ unique: true, sparse: true }`, y en un índice COMPUESTO `sparse` no hace lo que parece: el
  documento se indexa igual si tiene cualquiera de los dos campos. Una persona que entra por una
  solicitud no tiene legajo en FRAME (`externalEmployeeId` null) pero el proyecto sí (705): quedaba
  indexada como (705, null), y la segunda persona sin legajo en ese proyecto chocaba con la primera
  —E11000 al guardar el contrato—. Pasaba lo mismo con el (0, 0) que usa el alta por solicitud.

  Con el filtro parcial, sólo cuentan los pares reales (> 0). Otro NOMBRE a propósito: Mongoose crea
  éste solo al arrancar, pero no borra el viejo; hasta que lo borre `scripts/indiceUserProjectFrame.ts`
  el error sigue.
*/
export const INDICE_PAR_FRAME = "frame_proyecto_empleado_unico";
userProjectSchema.index({ externalProjectId: 1, externalEmployeeId: 1 }, { unique: true, name: INDICE_PAR_FRAME, partialFilterExpression: { externalProjectId: { $gt: 0 }, externalEmployeeId: { $gt: 0 } } });
// Auditoría de contratos (etapa 3): cada escritura de `contracts[]` queda registrada por `contratoKey`.
instalarAuditoriaDeContratos(userProjectSchema);
// Estado del contrato (etapa 3): se calcula al guardar si falta o si cambiaron sus fechas o su tipo.
instalarEstadoAlGuardar(userProjectSchema);
const UserProject = model("UserProject", userProjectSchema);
export default UserProject;
