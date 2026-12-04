import { Router } from "express";
import { z } from "zod";
import { Shift } from "../models/Shift.js";
import { Project } from "../models/Project.js";
import { proyectosQueUsanElTurno } from "../compartido/horarioTurno.js";
import { User } from "../models/User.js";
import { errorDeFilasSuperpuestas } from "../compartido/horarioTurno.js";
import { Info } from "../models/Info.js";
import { diasSegunSedes } from "../services/diasDeTurnos.js";
import { authenticateToken } from "../middleware/auth.js";
import { requireTenant } from "../middleware/tenant.js";
import { requirePermission } from "../middleware/permissions.js";
import { toObjectIdOrNull } from "../utils/mongoIds.js";
import { createFuzzySearchRegex } from "../utils/searchHelpers.js";
const router = Router();
const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;
/*
  LOS DÍAS NO SE CARGAN EN EL TURNO (04/12/2026): salen de las sedes (`compartido/diasDesdeSedes.ts`).
  `days` y `horariosPorSede[].dias` se aceptan en el body para no romper clientes viejos, pero se ignoran:
  lo que se guarda lo deriva `diasSegunSedes` de los días en que abre cada sede.
*/
const createShiftSchema = z.object({
    name: z.string().min(1).max(100),
    days: z.array(z.number().min(0).max(6)).optional(),
    startTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Formato de hora de entrada inválido (HH:mm)"),
    endTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Formato de hora de salida inválido (HH:mm)"),
    description: z.string().optional(),
    order: z.number().optional(),
    // En qué sedes vale (03/12/2026). Vacío = en todas. Sin repetir.
    sedeIds: z
        .array(z.number().int().positive("Cada sede tiene que ser un número mayor a 0"))
        .optional()
        .transform((v) => (v ? [...new Set(v)] : v)),
    // El horario del turno en cada sede (04/12/2026): entre el override del proyecto y el por defecto.
    horariosPorSede: z
        .array(z.object({
        sedeId: z.number().int().positive("Cada sede tiene que ser un número mayor a 0"),
        startTime: z.string().regex(HORA, "Formato de hora de inicio inválido (HH:mm)"),
        endTime: z.string().regex(HORA, "Formato de hora de fin inválido (HH:mm)"),
        // Se ignora: los días de la fila son los de su sede.
        dias: z.array(z.number().int().min(0).max(6)).optional(),
    }))
        .optional()
        // Una fila por sede: los días ya no separan filas, los pone la sede.
        .refine((v) => !v || !errorDeFilasSuperpuestas(v.map((h) => ({ clave: String(h.sedeId) }))), "Una sede tiene dos horarios en el horario por sede"),
});
/** Las sedes de `horariosPorSede` que no existen en el catálogo de sedes (global, Info «sede»). */
async function sedesQueNoExisten(horarios) {
    if (!horarios?.length)
        return [];
    const ids = horarios.map((h) => Number(h.sedeId));
    const existen = new Set((await Info.find({ type: "sede", "data.id": { $in: ids } }).select("data.id").lean()).map((x) => Number(x.data?.id)));
    return ids.filter((id) => !existen.has(id));
}
const updateShiftSchema = createShiftSchema.partial();
// GET /shifts/count - Contar turnos
// Lectura abierta a cualquier usuario autenticado del tenant (igual que el resto de los catálogos
// de referencia): mobile la necesita para coordinadores sin admin_users:view. Solo crear/editar/
// eliminar/reordenar sigue exigiendo el permiso admin.
router.get("/count", requireTenant, authenticateToken, async (req, res) => {
    try {
        const isSuperAdmin = req.user?.roles.some((r) => r.toLowerCase() === "superadmin");
        let filter = {};
        if (!isSuperAdmin) {
            const tenantId = toObjectIdOrNull(req.tenantObjectId);
            if (!tenantId) {
                res.status(400).json({ error: "Invalid tenant ID" });
                return;
            }
            filter.tenantId = tenantId;
        }
        const count = await Shift.countDocuments(filter);
        res.json({ count });
    }
    catch (error) {
        console.error("Count shifts error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// GET /shifts - Listar turnos (lectura abierta, ver nota en /count)
router.get("/", requireTenant, authenticateToken, async (req, res) => {
    try {
        const { page = 1, limit = 100, name } = req.query;
        const isSuperAdmin = req.user?.roles.some((r) => r.toLowerCase() === "superadmin");
        let filter = {};
        if (!isSuperAdmin) {
            const tenantId = toObjectIdOrNull(req.tenantObjectId);
            if (!tenantId) {
                res.status(400).json({ error: "Invalid tenant ID" });
                return;
            }
            filter.tenantId = tenantId;
        }
        if (name) {
            filter.name = createFuzzySearchRegex(name);
        }
        const skip = (Number(page) - 1) * Number(limit);
        const [shifts, total] = await Promise.all([
            Shift.find(filter).sort({ order: 1, name: 1 }).skip(skip).limit(Number(limit)),
            Shift.countDocuments(filter),
        ]);
        res.json({
            shifts,
            pagination: {
                page: Number(page),
                limit: Number(limit),
                total,
                pages: Math.ceil(total / Number(limit)),
            },
        });
    }
    catch (error) {
        console.error("Get shifts error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// POST /shifts - Crear turno
router.post("/", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const data = createShiftSchema.parse(req.body);
        const faltan = await sedesQueNoExisten(data.horariosPorSede);
        if (faltan.length) {
            res.status(400).json({ error: `No existe la sede ${faltan.join(", ")} (horario por sede)` });
            return;
        }
        const existingShift = await Shift.findOne({
            name: data.name,
            tenantId: req.tenantObjectId,
        });
        if (existingShift) {
            res.status(409).json({ error: "Ya existe un turno con este nombre en esta organización" });
            return;
        }
        let newOrder = data.order;
        if (newOrder === undefined) {
            const lastItem = await Shift.findOne({ tenantId: req.tenantObjectId }).sort({ order: -1 });
            newOrder = (lastItem?.order || 0) + 1;
        }
        const shift = new Shift({
            ...data,
            ...(await diasSegunSedes({ sedeIds: data.sedeIds, horariosPorSede: data.horariosPorSede })),
            order: newOrder,
            tenantId: req.tenantObjectId,
        });
        await shift.save();
        res.status(201).json(shift);
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            res.status(400).json({ error: "Datos inválidos", details: error.errors });
            return;
        }
        if (error.code === 11000) {
            res.status(409).json({ error: "Ya existe un turno con este nombre en esta organización" });
            return;
        }
        console.error("Create shift error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  GET /shifts/:id/uso?motivo=horario | motivo=horarioSede&sedes=3,4 | motivo=sedes&quedan=3,5 (04/12/2026)
  Qué proyectos ACTIVOS alcanza un cambio en el ABM, para avisar antes de guardar (no frena nada). Ver
  `proyectosQueUsanElTurno`: el horario mueve a quien sigue al catálogo en esa sede; quitar sedes, a quien
  usa el turno en una que ya no queda.
*/
router.get("/:id/uso", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const shiftId = toObjectIdOrNull(req.params.id);
        const tenantId = toObjectIdOrNull(req.tenantObjectId);
        if (!shiftId || !tenantId) {
            res.status(400).json({ error: "Invalid shift or tenant ID" });
            return;
        }
        const motivo = String(req.query.motivo || "");
        if (motivo !== "horario" && motivo !== "horarioSede" && motivo !== "sedes") {
            res.status(400).json({ error: "motivo debe ser horario, horarioSede o sedes" });
            return;
        }
        const lista = (v) => String(v || "")
            .split(",")
            .map(Number)
            .filter((n) => Number.isInteger(n) && n > 0);
        const quedan = lista(req.query.quedan);
        // El horario por defecto sólo mueve a las sedes sin horario propio en el catálogo: hace falta el turno guardado.
        const turno = await Shift.findOne({ _id: shiftId, tenantId }).select("days horariosPorSede").lean();
        if (!turno) {
            res.status(404).json({ error: "Turno no encontrado" });
            return;
        }
        const proyectos = await Project.find({ tenantId, status: "active", "areasConfig.shiftIds": shiftId })
            .select("name areasConfig.shiftIds areasConfig.sedeId metadata.sedeIds metadata.sedeId metadata.horariosPorSede")
            .lean();
        const usos = proyectosQueUsanElTurno(proyectos, turno, motivo === "horario" ? { motivo } : motivo === "horarioSede" ? { motivo, sedes: lista(req.query.sedes) } : { motivo, quedan });
        res.json({ total: usos.length, proyectos: usos });
    }
    catch (error) {
        console.error("Get shift usage error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// GET /shifts/:id - Obtener turno específico (lectura abierta, ver nota en /count)
router.get("/:id", requireTenant, authenticateToken, async (req, res) => {
    try {
        const shiftId = toObjectIdOrNull(req.params.id);
        const isSuperAdmin = req.user?.roles.some((r) => r.toLowerCase() === "superadmin");
        const tenantId = toObjectIdOrNull(req.tenantObjectId);
        if (!shiftId) {
            res.status(400).json({ error: "Invalid shift ID" });
            return;
        }
        const query = { _id: shiftId };
        if (!isSuperAdmin) {
            if (!tenantId) {
                res.status(400).json({ error: "Invalid tenant ID" });
                return;
            }
            query.tenantId = tenantId;
        }
        const shift = await Shift.findOne(query);
        if (!shift) {
            res.status(404).json({ error: "Turno no encontrado" });
            return;
        }
        res.json(shift);
    }
    catch (error) {
        console.error("Get shift error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// PATCH /shifts/reorder - Actualizar orden
router.patch("/reorder", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const { items } = req.body;
        if (!Array.isArray(items)) {
            return res.status(400).json({ error: "Se requiere un array de items" });
        }
        const ops = items.map((item) => ({
            updateOne: {
                filter: { _id: item.id, tenantId: req.tenantObjectId },
                update: { $set: { order: item.order } },
            },
        }));
        await Shift.bulkWrite(ops);
        res.json({ message: "Orden actualizado correctamente" });
    }
    catch (error) {
        console.error("Reorder shifts error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// PATCH /shifts/:id - Actualizar turno
router.patch("/:id", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const data = updateShiftSchema.parse(req.body);
        const faltan = await sedesQueNoExisten(data.horariosPorSede);
        if (faltan.length) {
            res.status(400).json({ error: `No existe la sede ${faltan.join(", ")} (horario por sede)` });
            return;
        }
        const shiftId = toObjectIdOrNull(req.params.id);
        if (!shiftId) {
            res.status(400).json({ error: "Invalid shift ID" });
            return;
        }
        const currentShift = await Shift.findOne({ _id: shiftId, tenantId: req.tenantObjectId });
        if (!currentShift) {
            res.status(404).json({ error: "Turno no encontrado" });
            return;
        }
        if (data.name) {
            const existingShift = await Shift.findOne({
                name: data.name,
                tenantId: req.tenantObjectId,
                _id: { $ne: shiftId },
            });
            if (existingShift) {
                res.status(409).json({ error: "Ya existe un turno con este nombre en esta organización" });
                return;
            }
        }
        // Los días siguen a las sedes: se derivan de las sedes y filas que quedan después del cambio.
        const sedeIds = data.sedeIds ?? currentShift.sedeIds;
        const horariosPorSede = data.horariosPorSede ?? currentShift.horariosPorSede;
        const derivados = await diasSegunSedes({ sedeIds, horariosPorSede });
        const shift = await Shift.findOneAndUpdate({ _id: shiftId, tenantId: req.tenantObjectId }, { ...data, ...derivados }, { new: true, runValidators: true });
        if (!shift) {
            res.status(404).json({ error: "Turno no encontrado" });
            return;
        }
        res.json(shift);
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            res.status(400).json({ error: "Datos inválidos", details: error.errors });
            return;
        }
        if (error.code === 11000) {
            res.status(409).json({ error: "Ya existe un turno con este nombre en esta organización" });
            return;
        }
        console.error("Update shift error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// DELETE /shifts/:id - Eliminar turno
router.delete("/:id", requireTenant, authenticateToken, requirePermission("admin_users:view"), async (req, res) => {
    try {
        const shiftId = toObjectIdOrNull(req.params.id);
        if (!shiftId) {
            res.status(400).json({ error: "Invalid shift ID" });
            return;
        }
        const shift = await Shift.findOne({ _id: shiftId, tenantId: req.tenantObjectId });
        if (!shift) {
            res.status(404).json({ error: "Turno no encontrado" });
            return;
        }
        if (shift.isSystem) {
            res.status(403).json({ error: "No se puede eliminar un turno generado por el sistema" });
            return;
        }
        // Opcional: Verificar si el turno está asignado a usuarios (si agregamos shiftId al User)
        const usersWithShift = await User.countDocuments({
            turnos: shiftId,
            tenantId: req.tenantObjectId,
        });
        if (usersWithShift > 0) {
            res.status(409).json({
                error: `No se puede eliminar este turno porque está asignado a ${usersWithShift} usuario(s)`,
                usersCount: usersWithShift,
            });
            return;
        }
        await Shift.deleteOne({ _id: shiftId, tenantId: req.tenantObjectId });
        if (!shift) {
            res.status(404).json({ error: "Turno no encontrado" });
            return;
        }
        res.json({ message: "Turno eliminado correctamente" });
    }
    catch (error) {
        console.error("Delete shift error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
export { router as shiftRoutes };
