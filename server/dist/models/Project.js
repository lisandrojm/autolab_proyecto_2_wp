import mongoose, { Schema } from "mongoose";
const projectSchema = new Schema({
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    clientId: { type: Schema.Types.ObjectId, ref: "Client", index: true },
    contratoEmpresas: [{ type: Schema.Types.ObjectId, ref: "Company" }],
    convenioIds: [{ type: Schema.Types.ObjectId, ref: "Convenio" }],
    releaseEmpresas: [{ type: Schema.Types.ObjectId, ref: "Company" }],
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    status: {
        type: String,
        enum: ["active", "completed", "on_hold", "archived"],
        default: "active",
        index: true,
    },
    startDate: { type: Date },
    endDate: { type: Date },
    objectives: { type: [String], required: true, default: [] },
    targetAudience: { type: String, trim: true },
    presupuesto: { type: Number, default: null },
    presupuestoMoneda: { type: String, default: "ARS" },
    margen: { type: Number, default: null },
    valoracionId: { type: Schema.Types.ObjectId, ref: "Valoracion", default: null },
    valoracionManual: { type: Boolean, default: false },
    valoracionesPorRol: [
        {
            _id: false,
            rolFrameId: { type: Number, required: true },
            contratoId: { type: Schema.Types.ObjectId, ref: "Contrato", default: null },
            valoracionId: { type: Schema.Types.ObjectId, ref: "Valoracion", required: true },
        },
    ],
    createdBy: { type: String, required: true },
    assignedUsers: [{ type: Schema.Types.ObjectId, ref: "User", index: true }],
    // Configuración específica de miembros para Novedades
    teamConfig: [
        {
            userId: { type: Schema.Types.ObjectId, ref: "User" },
            canRegister: { type: Boolean, default: true }, // Puede registrar novedades
            // Individual work schedule
            useProjectSchedule: { type: Boolean, default: true }, // Use project's schedule by default
            startTime: { type: String }, // "HH:mm" format
            endTime: { type: String }, // "HH:mm" format
            areaId: { type: Schema.Types.ObjectId, ref: "Area" },
            shiftId: { type: Schema.Types.ObjectId, ref: "Shift" },
            areaShiftAssignments: [
                {
                    areaId: { type: Schema.Types.ObjectId, ref: "Area" },
                    shiftIds: [{ type: Schema.Types.ObjectId, ref: "Shift" }],
                    sedeId: { type: Number },
                },
            ],
            updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
            updatedAt: { type: Date },
        },
    ],
    favorite: { type: Boolean, default: false, index: true },
    vacationConfig: {
        useGlobalConfig: { type: Boolean, default: true },
        permiteFraccionadas: { type: Boolean, default: true },
        minDiasFraccion: { type: Number },
        diasCorridos: { type: Boolean },
        ventanaGoceEnabled: { type: Boolean },
        ventanaGoceInicio: { type: String },
        ventanaGoceFin: { type: String },
    },
    activityLogConfig: {
        useGlobalConfig: { type: Boolean, default: true },
        enableFastEntry: { type: Boolean },
        allowsAdditionalStaff: { type: Boolean },
        allowedPastDays: { type: Number },
        allowedEditPastDays: { type: Number },
        schedule: {
            type: { type: String, enum: ["daily", "workdays", "custom"] },
            days: [{ type: Number }],
        },
    },
    workSchedule: {
        mode: { type: String, enum: ["weekdays", "all_week", "per_day"], default: "weekdays" },
        weekdays: {
            startTime: { type: String },
            endTime: { type: String },
            isWorkDay: { type: Boolean, default: true },
        },
        weekend: {
            startTime: { type: String },
            endTime: { type: String },
            isWorkDay: { type: Boolean, default: false },
        },
        days: {
            monday: { startTime: String, endTime: String, isWorkDay: { type: Boolean, default: true } },
            tuesday: { startTime: String, endTime: String, isWorkDay: { type: Boolean, default: true } },
            wednesday: { startTime: String, endTime: String, isWorkDay: { type: Boolean, default: true } },
            thursday: { startTime: String, endTime: String, isWorkDay: { type: Boolean, default: true } },
            friday: { startTime: String, endTime: String, isWorkDay: { type: Boolean, default: true } },
            saturday: { startTime: String, endTime: String, isWorkDay: { type: Boolean, default: false } },
            sunday: { startTime: String, endTime: String, isWorkDay: { type: Boolean, default: false } },
        },
    },
    externalId: { type: Number, index: true },
    metadata: {
        id: { type: Number },
        nombre: { type: String },
        descripcion: { type: String },
        responsableId: { type: Number, required: true },
        clienteId: { type: Number },
        fechaInicio: { type: String },
        fechaFin: { type: String },
        fechaAlta: { type: String },
        sedeId: { type: Number },
        sedeIds: { type: [Number], default: undefined },
        horariosPorSede: {
            type: [
                new Schema({
                    sedeId: { type: Number, required: true },
                    shiftId: { type: Schema.Types.ObjectId, ref: "Shift", required: true },
                    startTime: { type: String, required: true },
                    endTime: { type: String, required: true },
                    // Días en que vale (0 = domingo … 6). Sin días = los del turno que ninguna otra fila nombra.
                    dias: { type: [Number], default: undefined },
                }, { _id: false }),
            ],
            default: undefined,
        },
        activo: { type: Boolean },
        centroCostoId: { type: Number },
        centroCostoEmpresaTangoId: { type: Number },
        centroCostoOrigen: { type: String },
    },
    turnos: [{ type: Schema.Types.ObjectId, ref: "Shift", index: true }],
    areasConfig: [
        {
            areaId: { type: Schema.Types.ObjectId, ref: "Area", required: true },
            shiftIds: [{ type: Schema.Types.ObjectId, ref: "Shift", required: true }],
            // La sede de esta fila (`data.id` del Info «sede»). Sin sede = todas las sedes (ver `compartido/areaTurno.ts`).
            sedeId: { type: Number },
        },
    ],
    coordinatorAssignments: [
        {
            areaId: { type: Schema.Types.ObjectId, ref: "Area", required: true },
            shiftId: { type: Schema.Types.ObjectId, ref: "Shift", required: true },
            userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
            // La sede de esta fila (`data.id` del Info «sede»). Sin sede = todas las sedes (ver `compartido/areaTurno.ts`).
            sedeId: { type: Number },
        },
    ],
}, { timestamps: true });
projectSchema.index({ tenantId: 1, clientId: 1, name: 1 }, { unique: true });
projectSchema.index({ tenantId: 1, clientId: 1, createdAt: -1 });
// `alcanceDeResponsable` corre en CADA request de alguien que no es admin (proyectos y clientes)
// y busca por este campo; sin el índice, cada una escanea todos los proyectos del tenant.
projectSchema.index({ tenantId: 1, "metadata.responsableId": 1 });
// Los proyectos que alguien COORDINA (Contratos por vencer, alcance del coordinador en Usuarios). Sin
// esto la consulta recorre la colección entera, y los proyectos son documentos pesados.
projectSchema.index({ tenantId: 1, "coordinatorAssignments.userId": 1 });
export const Project = mongoose.model("Project", projectSchema);
