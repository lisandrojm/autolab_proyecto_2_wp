import { Router } from "express";
import { Contrato } from "../models/Contrato.js";
import { ContratoFrame } from "../models/ContratoFrame.js";
import { FormaPago } from "../models/FormaPago.js";
import { CODIGO_POR_DEFECTO, normalizarFormasDelTipo } from "../compartido/formasPago.js";
import { Types } from "mongoose";
import { authenticateToken } from "../middleware/auth.js";
import { asegurarPlantillasCustomSinRomper, MENSAJE_DEL_SISTEMA } from "../services/plantillasCustomSistema.js";
const router = Router();
const parseNum = (val) => {
    if (val === undefined || val === null || val === "")
        return 0;
    const n = Number(val);
    return isNaN(n) ? 0 : n;
};
/**
 * LAS FORMAS DE PAGO DEL TIPO, del body: habilitadas que existen y predeterminada entre ellas (ver
 * `compartido/formasPago.ts`). Una inactiva que ya estaba se conserva: desactivarla no le cambia el tipo.
 * Sin `valor` = no vino en el body (no se toca).
 */
async function leerFormasDePago(body) {
    if (body?.formasPagoIds === undefined && body?.formaPagoDefaultId === undefined)
        return {};
    const crudas = Array.isArray(body?.formasPagoIds) ? body.formasPagoIds.map(String) : [];
    if (crudas.some((id) => !Types.ObjectId.isValid(id)))
        return { error: "Hay una forma de pago con un id inválido." };
    const existentes = await FormaPago.find({ _id: { $in: crudas } }).select("_id").lean();
    if (existentes.length !== new Set(crudas).size)
        return { error: "Una de las formas de pago elegidas ya no existe." };
    const n = normalizarFormasDelTipo(crudas, body?.formaPagoDefaultId || null);
    return { valor: { formasPagoIds: n.formasPagoIds.map((id) => new Types.ObjectId(id)), formaPagoDefaultId: n.formaPagoDefaultId ? new Types.ObjectId(n.formaPagoDefaultId) : null } };
}
/**
 * Busca el Contrato por nombre o lo crea, de forma atómica (findOneAndUpdate + upsert): dos
 * requests concurrentes disparando el backfill al mismo tiempo NO deben poder crear dos Contrato
 * con el mismo nombre. El índice único en `name` es el respaldo final: si por lo que sea las dos
 * llegan a intentar el insert a la vez, MongoDB solo deja pasar una y la otra recibe E11000, que
 * se resuelve leyendo la que ganó.
 */
async function buscarOCrearContrato(nombre, plantilla) {
    try {
        return await Contrato.findOneAndUpdate({ name: nombre }, {
            $setOnInsert: {
                name: nombre,
                data: {
                    cantidadJornadas: plantilla.data?.cantidadJornadas || 0,
                    multiplicadorDiario: plantilla.data?.multiplicadorDiario || 0,
                    esTiempoIndeterminado: !!plantilla.data?.esTiempoIndeterminado,
                    requiereFirma: true,
                },
                isActive: plantilla.isActive !== false,
            },
        }, { upsert: true, new: true, setDefaultsOnInsert: true });
    }
    catch (error) {
        if (error?.code === 11000) {
            const existente = await Contrato.findOne({ name: nombre });
            if (existente)
                return existente;
        }
        throw error;
    }
}
/**
 * Backfill idempotente: antes de esta feature, el "tipo de contrato" y la "plantilla" (contenido +
 * membrete) vivían juntos en `ContratoFrame`. Para toda Plantilla que todavía no tenga `contratoId`,
 * se busca o crea un Contrato con su mismo nombre/jornadas/multiplicador/tiempo indeterminado y se
 * vincula. Se corre solo (no hace falta un script manual): al no haber pendientes, es un no-op rápido.
 */
async function ensureContratosBackfilled() {
    const sinContrato = await ContratoFrame.find({ contratoId: { $exists: false } });
    for (const plantilla of sinContrato) {
        const nombre = String(plantilla.name || plantilla.data?.nombre || "").trim();
        if (!nombre)
            continue;
        const contrato = await buscarOCrearContrato(nombre, plantilla);
        if (!contrato)
            continue;
        plantilla.contratoId = contrato._id;
        plantilla.contratoIds = [contrato._id];
        await plantilla.save();
    }
    await ensureContratoIdsBackfilled();
}
/**
 * LAS PLANTILLAS DE ANTES DE `contratoIds` (una plantilla, varios tipos): la lista arranca con su único
 * `contratoId`. Corre junto al backfill de arriba; sin pendientes es un no-op rápido.
 */
async function ensureContratoIdsBackfilled() {
    await ContratoFrame.updateMany({ contratoId: { $exists: true, $ne: null }, contratoIds: { $exists: false } }, [{ $set: { contratoIds: ["$contratoId"] } }]);
}
// GET / - listar
router.get("/", authenticateToken, async (req, res) => {
    try {
        await asegurarPlantillasCustomSinRomper(req.tenantObjectId);
        await ensureContratosBackfilled();
        /*
          EL ORDEN ES EL MANUAL (Configuración → Contratos → Ordenar), y es el que se ve en TODOS los
          selectores: el wizard, las plantillas, los releases, la app. Los que todavía no se ordenaron
          (orden 0) van al final, por nombre. Ningún consumidor debe volver a ordenar por nombre.
        */
        const items = await Contrato.find().sort({ orden: 1, name: 1 }).lean();
        const ordenados = items.filter((c) => Number(c.orden) > 0);
        const sinOrdenar = items.filter((c) => !(Number(c.orden) > 0));
        res.json([...ordenados, ...sinOrdenar]);
    }
    catch (error) {
        console.error("Get contratos error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/** PATCH /contratos/reorder { items: [{ id, orden }] } — el orden manual, de una vez (como Turnos y Estados). */
router.patch("/reorder", authenticateToken, async (req, res) => {
    try {
        const { items } = req.body;
        if (!Array.isArray(items) || items.some((i) => !i?.id || !Number.isFinite(Number(i?.orden)))) {
            res.status(400).json({ error: "Se requiere un array de items { id, orden }" });
            return;
        }
        await Contrato.bulkWrite(items.map((i) => ({ updateOne: { filter: { _id: i.id }, update: { $set: { orden: Number(i.orden) } } } })));
        res.json({ message: "Orden actualizado correctamente" });
    }
    catch (error) {
        console.error("Reorder contratos error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
/*
  LÍMITES DE LA JORNADA DEL TIPO DE CONTRATO: horas por jornada y días por semana.

  Opcionales —vacío es «sin límite»—, y son la base para acotar la solicitud de contratación: un tipo
  «5x7» no debería poder pedirse con 6 días. Se validan acá para que no entre un 30 horas o un 9 días.
  Las horas admiten decimales (7,5); los días, no.
*/
const leerLimitesDeJornada = (horas, dias) => {
    const vacio = (v) => v === undefined || v === null || String(v).trim() === "";
    const h = vacio(horas) ? null : Number(String(horas).replace(",", "."));
    const d = vacio(dias) ? null : Number(dias);
    if (h !== null && (!Number.isFinite(h) || h < 1 || h > 24))
        return { horasPorJornada: null, diasPorSemana: null, error: "Las horas por jornada tienen que estar entre 1 y 24." };
    if (d !== null && (!Number.isInteger(d) || d < 1 || d > 7))
        return { horasPorJornada: null, diasPorSemana: null, error: "Los días por semana tienen que ser un número entero entre 1 y 7." };
    return { horasPorJornada: h, diasPorSemana: d };
};
// POST / - crear
router.post("/", authenticateToken, async (req, res) => {
    try {
        const { nombre, descripcion, importesEnCero, cantidadJornadas, multiplicadorDiario, horasPorJornada, diasPorSemana, esTiempoIndeterminado, modoFechas, requiereFirma, requiereFirmaRelease, requiereFirmaAlta, validaCuit, esFrancoTrabajado, seSumaAVigente, isActive, afipModalidadContrato, afipTipoServicio, afipActividad, afipModalidadLiquidacion, generaAlta } = req.body;
        const limites = leerLimitesDeJornada(horasPorJornada, diasPorSemana);
        if (limites.error) {
            res.status(400).json({ error: limites.error });
            return;
        }
        const name = String(nombre ?? "").trim();
        if (!name) {
            res.status(400).json({ error: "El nombre es obligatorio" });
            return;
        }
        const formas = await leerFormasDePago(req.body);
        if (formas.error) {
            res.status(400).json({ error: formas.error });
            return;
        }
        const existente = await Contrato.findOne({ name }).lean();
        if (existente) {
            res.status(409).json({ error: "Ya existe un contrato con ese nombre" });
            return;
        }
        // Un tipo nuevo entra al final del orden manual, no entre medio.
        const ultimo = await Contrato.findOne().sort({ orden: -1 }).select("orden").lean();
        const created = await Contrato.create({
            name,
            orden: (Number(ultimo?.orden) || 0) + 1,
            data: {
                descripcion: String(descripcion ?? "").trim().slice(0, 2000),
                importesEnCero: importesEnCero === "true" || importesEnCero === true,
                // Sin formas en el pedido: Transferencia bancaria, la forma por defecto (28/10/2026).
                formasPagoIds: formas.valor?.formasPagoIds ?? (await FormaPago.find({ externalId: CODIGO_POR_DEFECTO }).select("_id").lean()).map((f) => f._id),
                formaPagoDefaultId: formas.valor?.formaPagoDefaultId ?? null,
                cantidadJornadas: parseNum(cantidadJornadas),
                multiplicadorDiario: parseNum(multiplicadorDiario),
                horasPorJornada: limites.horasPorJornada,
                diasPorSemana: limites.diasPorSemana,
                esTiempoIndeterminado: esTiempoIndeterminado === "true" || esTiempoIndeterminado === true,
                modoFechas: modoFechas === "dias" ? "dias" : "periodo",
                requiereFirma: requiereFirma === undefined ? true : requiereFirma === "true" || requiereFirma === true,
                requiereFirmaRelease: requiereFirmaRelease === undefined ? true : requiereFirmaRelease === "true" || requiereFirmaRelease === true,
                requiereFirmaAlta: requiereFirmaAlta === undefined ? true : requiereFirmaAlta === "true" || requiereFirmaAlta === true,
                validaCuit: validaCuit === undefined ? true : validaCuit === "true" || validaCuit === true,
                esFrancoTrabajado: esFrancoTrabajado === "true" || esFrancoTrabajado === true,
                seSumaAVigente: seSumaAVigente === "true" || seSumaAVigente === true,
                // Un agregado al contrato vigente no manda nada a firmar (16/12/2026).
                ...(seSumaAVigente === "true" || seSumaAVigente === true ? { requiereFirma: false, requiereFirmaRelease: false, requiereFirmaAlta: false } : {}),
                afipModalidadContrato: afipModalidadContrato != null ? String(afipModalidadContrato).trim() : undefined,
                afipTipoServicio: afipTipoServicio != null ? String(afipTipoServicio).trim() : undefined,
                afipActividad: afipActividad != null ? String(afipActividad).trim() : undefined,
                afipModalidadLiquidacion: afipModalidadLiquidacion != null ? String(afipModalidadLiquidacion).trim() : undefined,
                generaAlta: generaAlta === undefined ? true : generaAlta === "true" || generaAlta === true,
            },
            isActive: isActive === undefined ? true : isActive === "true" || isActive === true,
        });
        res.status(201).json(created);
    }
    catch (error) {
        // Respaldo del chequeo de arriba: dos creaciones a la vez con el mismo nombre.
        if (error?.code === 11000) {
            res.status(409).json({ error: "Ya existe un contrato con ese nombre" });
            return;
        }
        console.error("Create contrato error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// PUT /:id - actualizar
router.put("/:id", authenticateToken, async (req, res) => {
    try {
        const { nombre, descripcion, importesEnCero, cantidadJornadas, multiplicadorDiario, horasPorJornada, diasPorSemana, esTiempoIndeterminado, modoFechas, requiereFirma, requiereFirmaRelease, requiereFirmaAlta, validaCuit, esFrancoTrabajado, seSumaAVigente, isActive, afipModalidadContrato, afipTipoServicio, afipActividad, afipModalidadLiquidacion, generaAlta } = req.body;
        const limites = leerLimitesDeJornada(horasPorJornada, diasPorSemana);
        if (limites.error) {
            res.status(400).json({ error: limites.error });
            return;
        }
        const item = await Contrato.findById(req.params.id);
        if (!item) {
            res.status(404).json({ error: "Contrato no encontrado" });
            return;
        }
        const formas = await leerFormasDePago(req.body);
        if (formas.error) {
            res.status(400).json({ error: formas.error });
            return;
        }
        if (nombre !== undefined) {
            const name = String(nombre).trim();
            if (!name) {
                res.status(400).json({ error: "El nombre es obligatorio" });
                return;
            }
            const duplicado = await Contrato.findOne({ name, _id: { $ne: item._id } }).lean();
            if (duplicado) {
                res.status(409).json({ error: "Ya existe un contrato con ese nombre" });
                return;
            }
            item.name = name;
        }
        if (descripcion !== undefined)
            item.data.descripcion = String(descripcion ?? "").trim().slice(0, 2000);
        if (importesEnCero !== undefined)
            item.data.importesEnCero = importesEnCero === "true" || importesEnCero === true;
        if (formas.valor) {
            item.data.formasPagoIds = formas.valor.formasPagoIds;
            item.data.formaPagoDefaultId = formas.valor.formaPagoDefaultId;
        }
        if (cantidadJornadas !== undefined)
            item.data.cantidadJornadas = parseNum(cantidadJornadas);
        if (multiplicadorDiario !== undefined)
            item.data.multiplicadorDiario = parseNum(multiplicadorDiario);
        if (horasPorJornada !== undefined)
            item.data.horasPorJornada = limites.horasPorJornada;
        if (diasPorSemana !== undefined)
            item.data.diasPorSemana = limites.diasPorSemana;
        if (esTiempoIndeterminado !== undefined)
            item.data.esTiempoIndeterminado = esTiempoIndeterminado === "true" || esTiempoIndeterminado === true;
        if (modoFechas !== undefined)
            item.data.modoFechas = modoFechas === "dias" ? "dias" : "periodo";
        if (requiereFirma !== undefined)
            item.data.requiereFirma = requiereFirma === "true" || requiereFirma === true;
        if (requiereFirmaRelease !== undefined)
            item.data.requiereFirmaRelease = requiereFirmaRelease === "true" || requiereFirmaRelease === true;
        if (requiereFirmaAlta !== undefined)
            item.data.requiereFirmaAlta = requiereFirmaAlta === "true" || requiereFirmaAlta === true;
        if (validaCuit !== undefined)
            item.data.validaCuit = validaCuit === "true" || validaCuit === true;
        if (esFrancoTrabajado !== undefined)
            item.data.esFrancoTrabajado = esFrancoTrabajado === "true" || esFrancoTrabajado === true;
        if (seSumaAVigente !== undefined)
            item.data.seSumaAVigente = seSumaAVigente === "true" || seSumaAVigente === true;
        if (generaAlta !== undefined)
            item.data.generaAlta = generaAlta === "true" || generaAlta === true;
        if (afipModalidadContrato !== undefined)
            item.data.afipModalidadContrato = String(afipModalidadContrato).trim();
        if (afipTipoServicio !== undefined)
            item.data.afipTipoServicio = String(afipTipoServicio).trim();
        if (afipActividad !== undefined)
            item.data.afipActividad = String(afipActividad).trim();
        if (afipModalidadLiquidacion !== undefined)
            item.data.afipModalidadLiquidacion = String(afipModalidadLiquidacion).trim();
        if (isActive !== undefined)
            item.isActive = isActive === "true" || isActive === true;
        // Un agregado al contrato vigente no manda nada a firmar (16/12/2026).
        if (item.data.seSumaAVigente)
            Object.assign(item.data, { requiereFirma: false, requiereFirmaRelease: false, requiereFirmaAlta: false });
        item.markModified("data");
        await item.save();
        // Las Plantillas de este Contrato mantienen sus campos sincronizados (son las que consume
        // el resto de la app: PDF, wizard, filtros).
        await ContratoFrame.updateMany({ contratoId: item._id }, {
            $set: {
                "data.cantidadJornadas": item.data.cantidadJornadas,
                "data.multiplicadorDiario": item.data.multiplicadorDiario,
                "data.esTiempoIndeterminado": item.data.esTiempoIndeterminado,
            },
        });
        res.json(item);
    }
    catch (error) {
        if (error?.code === 11000) {
            res.status(409).json({ error: "Ya existe un contrato con ese nombre" });
            return;
        }
        console.error("Update contrato error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
// DELETE /:id - eliminar
router.delete("/:id", authenticateToken, async (req, res) => {
    try {
        if (await Contrato.exists({ _id: req.params.id, delSistema: true })) {
            res.status(409).json({ error: MENSAJE_DEL_SISTEMA });
            return;
        }
        // Cualquier plantilla que lo use, sea su tipo principal o uno más de su lista.
        const enUso = await ContratoFrame.countDocuments({ $or: [{ contratoId: req.params.id }, { contratoIds: req.params.id }] });
        if (enUso > 0) {
            res.status(409).json({ error: `No se puede eliminar: ${enUso} plantilla${enUso === 1 ? "" : "s"} lo tiene${enUso === 1 ? "" : "n"} asignado. Reasigná o eliminá esa${enUso === 1 ? "" : "s"} plantilla${enUso === 1 ? "" : "s"} primero.` });
            return;
        }
        const item = await Contrato.findByIdAndDelete(req.params.id);
        if (!item) {
            res.status(404).json({ error: "Contrato no encontrado" });
            return;
        }
        res.json({ message: "Contrato eliminado correctamente" });
    }
    catch (error) {
        console.error("Delete contrato error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});
export { router as contratoRoutes, ensureContratosBackfilled };
