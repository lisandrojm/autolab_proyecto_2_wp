import mongoose, { Schema } from "mongoose";
const tenantSchema = new Schema({
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, lowercase: true, trim: true },
    domain: { type: String, trim: true },
    userIds: { type: [Schema.Types.ObjectId], ref: "User", default: [] },
    isSystem: { type: Boolean, default: false, index: true },
    company: {
        legalName: { type: String, required: true, trim: true },
        taxId: { type: String, trim: true },
        industry: { type: String, trim: true },
        address: {
            street: { type: String, trim: true },
            city: { type: String, trim: true },
            state: { type: String, trim: true },
            postalCode: { type: String, trim: true },
            country: { type: String, trim: true },
        },
        website: { type: String, trim: true },
        description: { type: String, trim: true },
        logoUrl: { type: String, trim: true },
        firmaRRHHUrl: { type: String, trim: true },
    },
    contact: {
        firstName: { type: String, required: true, trim: true },
        lastName: { type: String, required: true, trim: true },
        email: { type: String, required: true, lowercase: true, trim: true },
        phone: { type: String, trim: true },
        position: { type: String, trim: true },
        department: { type: String, trim: true },
    },
    settings: {
        timezone: { type: String, default: "UTC" },
        currency: { type: String, default: "USD" },
        language: { type: String, default: "en" },
        features: [{ type: String }],
        registroDiasLinkMovil: { type: Number, default: 7, min: 1, max: 365 },
        calificacionesEstrellas: { type: Schema.Types.Mixed, default: undefined },
    },
    integrations: {
        dropbox: {
            appKey: { type: String },
            appSecretEnc: { type: String },
            refreshTokenEnc: { type: String },
            rootPath: { type: String, default: "/HelloSign" },
            accountEmail: { type: String },
            // Índice: el webhook llega con el account_id y hay que resolver el tenant en cada notificación.
            accountId: { type: String, index: true },
            connectedAt: { type: Date },
            scanIntervalMinutes: { type: Number, default: 20 },
            conciliacionOutboxConfirmadaAt: { type: Date },
        },
        afip: {
            cuitRepresentada: { type: String },
            certificadoPem: { type: String },
            clavePrivadaEnc: { type: String },
            ambiente: { type: String, enum: ["homologacion", "produccion"], default: "homologacion" },
            connectedAt: { type: Date },
            servicioPadronOk: { type: Boolean },
            servicioPadronEstado: { type: String, enum: ["ok", "no_autorizado", "error"] },
            servicioPadronDetalle: { type: String },
            servicioPadronFaultCode: { type: String },
            servicioPadronFaultString: { type: String },
            servicioPadronVerificadoAt: { type: Date },
        },
        // Backup automático de la base a Dropbox. Ver el comentario en la interfaz, arriba.
        backup: {
            intervaloHoras: { type: Number, default: 12 },
            retener: { type: Number, default: 14 },
            ultimoBackupAt: { type: Date },
            ultimoError: { type: String },
            ultimaBaseCopia: { type: String },
            ultimoSlotOk: { type: String, enum: ["A", "B"] },
        },
        // Usuario DELEGADO de clave fiscal para operar Simplificación Registral. Ver el comentario
        // largo en la interfaz, arriba: no puede ser el del apoderado.
        arcaSimplificacion: {
            cuitUsuario: { type: String },
            claveEnc: { type: String },
            sesionEnc: { type: String },
            sesionGuardadaAt: { type: Date },
            ultimoLoginAt: { type: Date },
            ultimoError: { type: String },
            validacionAutomaticaObrasSociales: {
                activa: { type: Boolean, default: true },
            },
            descargaConstancias: {
                activa: { type: Boolean, default: false },
                alPresentar: { type: Boolean },
                hora: { type: Number },
                minuto: { type: Number },
                ultimoDia: { type: String },
                ultimaCorrida: { type: Schema.Types.Mixed },
            },
            presentacionBajas: {
                modo: { type: String },
                cambios: { type: [Schema.Types.Mixed], default: undefined },
                corridas: { type: [Schema.Types.Mixed], default: undefined },
            },
            presentacionAutomatica: {
                activa: { type: Boolean, default: false },
                // Declarados a propósito: el esquema es `strict`, y un `$set` sobre un camino que no está
                // acá Mongoose lo descarta en silencio (la hora configurada no se guardaba).
                hora: { type: Number },
                minuto: { type: Number },
                diasAntes: { type: Number },
                modo: { type: String },
                cadaMinutos: { type: Number },
                ultimoDia: { type: String },
                ultimaCorrida: { type: Schema.Types.Mixed },
                ultimaCola: { type: String },
                ultimaCorridaCola: { type: Schema.Types.Mixed },
            },
            sincronizacionRelaciones: {
                activa: { type: Boolean, default: false },
                hora: { type: String },
                meses: { type: Number },
                ultimoDia: { type: String },
                ultimaSync: { type: Schema.Types.Mixed },
                // Declarado a propósito (el esquema es `strict`): el reintento de la automática del día.
                reintento: { dia: { type: String }, numero: { type: Number }, desde: { type: Date } },
                // Los totales de la auditoría ARCA (etapa 5), para el contador.
                auditoria: { el: { type: Date }, totales: { type: Schema.Types.Mixed } },
                // Bajas ARCA: conteos por situación, la foto de la corrida de las 06:00 y los movimientos entre corridas.
                bajasArca: { actual: { type: Schema.Types.Mixed }, corrida: { type: Schema.Types.Mixed }, movimientos: { type: [Schema.Types.Mixed], default: undefined } },
            },
        },
        // Declarados a propósito (el esquema es `strict`): las automatizaciones de contratación (27/11/2026).
        automatizacionesContratacion: {
            generacionDocumentos: {
                activa: { type: Boolean, default: false },
                cadaMinutos: { type: Number },
                ultimaCorridaAt: { type: Date, default: null },
                ultimaCorrida: { type: Schema.Types.Mixed },
                ultimoError: { type: String },
            },
            validacionCuit: {
                activa: { type: Boolean, default: false },
                cadaMinutos: { type: Number },
                ultimaCorridaAt: { type: Date, default: null },
                ultimaCorrida: { type: Schema.Types.Mixed },
                ultimoError: { type: String },
            },
        },
        dropboxSign: {
            email: { type: String },
            // Declarados a propósito (el esquema es `strict`): el bot de envío a la firma.
            bot: {
                loginEmail: { type: String },
                loginPasswordEnc: { type: String },
                sesionEnc: { type: String },
                sesionGuardadaAt: { type: Date },
                envio: {
                    activo: { type: Boolean, default: false },
                    tamanoTanda: { type: Number, default: 10 },
                    intervaloHoras: { type: Number, default: 4 },
                    topeDiario: { type: Number, default: 40 },
                    enfriamientoHoras: { type: Number, default: 6 },
                    horaDesde: { type: Number, default: 8 },
                    horaHasta: { type: Number, default: 22 },
                },
                contadorDia: { fecha: { type: String }, enviados: { type: Number, default: 0 } },
                enfriadoHasta: { type: Date, default: null },
                ultimoLoginAt: { type: Date, default: null },
                limpiezaBorradoresVerificadaAt: { type: Date, default: null },
                ultimaCorridaAt: { type: Date, default: null },
                ultimoError: { type: String, default: null },
                ultimaCorrida: { type: Schema.Types.Mixed },
                reglasColocacion: { type: Schema.Types.Mixed },
                reglasColocacionAt: { type: Date, default: null },
                reglasCambiadasAt: { type: Date, default: null },
                // La cola se reordenó a mano (25/10/2026): la pantalla lo dice y ofrece volver al orden automático.
                ordenManual: { type: Boolean, default: false },
                conexion: { type: Schema.Types.Mixed, default: null },
            },
            imapHost: { type: String },
            imapPort: { type: Number, default: 993 },
            imapSecure: { type: Boolean, default: true },
            imapUser: { type: String },
            imapPasswordEnc: { type: String },
            enabled: { type: Boolean, default: false },
            configuredAt: { type: Date },
            lastCheckAt: { type: Date },
            lastCheckOk: { type: Boolean },
            lastCheckDetalle: { type: String },
            conexionAt: { type: Date, default: null },
            conexionOk: { type: Boolean, default: null },
            conexionDetalle: { type: String, default: "" },
            rescatarFirmados: { type: Boolean, default: true },
            ultimoRescate: { at: { type: Date }, archivos: { type: Number } },
            lastCheckHistorial: [
                {
                    _id: false,
                    at: { type: Date },
                    ok: { type: Boolean },
                    detalle: { type: String },
                    logs: [
                        {
                            _id: false,
                            resultado: { type: String },
                            asunto: { type: String },
                            archivo: { type: String },
                            cuit: { type: String },
                            documento: { type: String },
                            detalle: { type: String },
                        },
                    ],
                },
            ],
        },
    },
    subscription: {
        plan: { type: String, enum: ["free", "basic", "pro", "enterprise"], default: "free" },
        status: { type: String, enum: ["active", "suspended", "cancelled"], default: "active" },
        expiresAt: Date,
    },
    usage: {
        users: {
            current: { type: Number, default: 0, min: 0 },
            limit: { type: Number, default: 10, min: 1 },
        },
        clients: {
            current: { type: Number, default: 0, min: 0 },
            limit: { type: Number, default: 50, min: 1 },
        },
        storage: {
            usedMB: { type: Number, default: 0, min: 0 },
            limitMB: { type: Number, default: 1024, min: 100 }, // 1GB default
        },
        apiCalls: {
            current: { type: Number, default: 0, min: 0 },
            limit: { type: Number, default: 10000, min: 100 },
            resetDate: { type: Date, default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) }, // 30 días
        },
        lastUpdated: { type: Date, default: Date.now },
    },
    billing: {
        currentPeriod: {
            startDate: { type: Date, required: true },
            endDate: { type: Date, required: true },
            amount: { type: Number, required: true, min: 0 },
            currency: { type: String, default: "USD" },
        },
        paymentMethod: {
            type: { type: String, enum: ["card", "bank", "paypal"] },
            last4: { type: String, maxlength: 4 },
            expiryDate: { type: String }, // MM/YY format
        },
        invoices: [
            {
                id: { type: String, required: true },
                date: { type: Date, required: true },
                amount: { type: Number, required: true, min: 0 },
                status: { type: String, enum: ["paid", "pending", "overdue", "cancelled"], default: "pending" },
                downloadUrl: { type: String },
            },
        ],
        nextBillingDate: Date,
        autoRenew: { type: Boolean, default: true },
    },
    isActive: { type: Boolean, default: true },
}, { timestamps: true });
// Índices para optimizar consultas
tenantSchema.index({ slug: 1 }, { unique: true });
tenantSchema.index({ domain: 1 });
tenantSchema.index({ "contact.email": 1 });
tenantSchema.index({ "subscription.status": 1 });
tenantSchema.index({ isActive: 1 });
tenantSchema.post("save", async function (doc) {
    if (this.isNew) {
        try {
            const { ensureDefaultRoles } = await import("../services/roleInitService.js");
            const { Types } = await import("mongoose");
            const tenantId = new Types.ObjectId(doc._id);
            await ensureDefaultRoles(tenantId);
        }
        catch (error) {
            console.error(`[Tenant Post-Save Hook] Failed to create default roles for tenant ${doc._id}:`, error);
        }
    }
});
export const Tenant = mongoose.model("Tenant", tenantSchema);
