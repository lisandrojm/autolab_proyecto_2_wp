import { Router } from "express";
import { Types } from "mongoose";
import { EstadoFirma } from "../models/EstadoFirma.js";
import { Vacation } from "../models/Vacation.js";
import { VacationConfig } from "../models/VacationConfig.js";
import { OrderGeneralConfig } from "../models/OrderGeneralConfig.js";
import { ConfigCompensatorios } from "../models/ConfigCompensatorios.js";
import { buscarParaFirma, campoEstadoDeFirma, empresasDelDocumento, enviarAOutbox, firmaPorDropboxSignActiva, generarDocumento, modeloDeFirma, numeroDeFirma, paraGenerar, quitarDocumento } from "../services/firmaVacacionesPedidos.js";
import { DocumentoGenerado } from "../models/DocumentoGenerado.js";
import { CampaniaVacaciones } from "../models/CampaniaVacaciones.js";
import { DropboxSignEnvio } from "../models/DropboxSignEnvio.js";
import { leerAnclas } from "../utils/anclasNombre.js";
import { resetearVacacion } from "../services/vacaciones/resetearVacacion.js";
import { authenticateToken } from "../middleware/auth.js";
import { requireTenant } from "../middleware/tenant.js";
import { tienePermiso } from "../middleware/permissions.js";
import { etapaDeFirma, BASES_FIRMA, ENTIDADES_FIRMA, ESTADO_FIRMA_POR_DEFECTO, PASO_POR_DEFECTO, opcionesDeEstadoFirma, validarDependencias, validarEstadoFirma } from "../compartido/firmaDocumentos.js";
/**
 * ESTADOS Y DEPENDENCIAS DE LA FIRMA DE VACACIONES Y PEDIDOS (08/12/2026). Ver `compartido/firmaDocumentos.ts`.
 *   GET    /?entidad=vacacion|pedido|compensatorio  → cualquiera con sesión (los badges de la app también los dibujan).
 *   POST   /                          → un estado nuevo (atado a una etapa).
 *   PUT    /dependencias              → los pasos del flujo («Guardar flujo»).
 *   PUT    /asignar                   → el estado de una solicitud o un pedido, dentro de su etapa.
 *   PUT    /:id                       → nombre, color (y etapa y categorías, si no es de los que vienen cargados).
 *   DELETE /:id                       → sólo los que no vienen cargados.
 * Configurar pide el permiso de la configuración de esa entidad; asignar, el de la administración.
 */
const router = Router();
router.use(requireTenant, authenticateToken);
const PERMISO_CONFIG = { vacacion: "config_vacations:view", pedido: "config_orders:view", compensatorio: "config_compensatorios:view" };
const PERMISO_ADMIN = { vacacion: "admin_vacations:view", pedido: "admin_orders:view", compensatorio: "admin_compensatorios:view" };
const tenantDe = (req) => new Types.ObjectId(String(req.tenantObjectId || req.tenantId));
const plano = (e) => ({ _id: String(e._id), entidad: e.entidad, base: e.base, nombre: e.nombre, color: e.color, categoriaIds: (e.categoriaIds || []).map(String), esBase: !!e.esBase, paso: typeof e.paso === "number" ? e.paso : null });
/** Las tres etapas de cada entidad, si faltan (la primera vez que alguien mira), y su paso si no lo tienen. */
async function asegurarBases(tid) {
    const hay = await EstadoFirma.find({ tenantId: tid, esBase: true }).select("entidad base paso").lean();
    /*
      LAS DOS ETAPAS NUEVAS (09/12/2026: Solicitud pendiente y Envío de documentación, como contratos): una entidad que ya
      tenía las tres de antes las recibe en los pasos 1 y 2, y sus pasos se corren dos lugares, para que el flujo siga
      válido (solicitud → envío → pendiente → enviada → firmada).
    */
    for (const entidad of ENTIDADES_FIRMA) {
        const tieneViejas = hay.some((h) => h.entidad === entidad && h.base === "pending");
        const tieneNuevas = hay.some((h) => h.entidad === entidad && (h.base === "solicitud" || h.base === "envio_documentacion"));
        if (tieneViejas && !tieneNuevas)
            await EstadoFirma.updateMany({ tenantId: tid, entidad, paso: { $type: "number" } }, { $inc: { paso: 2 } });
    }
    const falta = ENTIDADES_FIRMA.flatMap((entidad) => BASES_FIRMA.filter((base) => !hay.some((h) => h.entidad === entidad && h.base === base)).map((base) => ({ tenantId: tid, entidad, base, nombre: ESTADO_FIRMA_POR_DEFECTO[base].nombre, color: ESTADO_FIRMA_POR_DEFECTO[base].color, categoriaIds: [], esBase: true, paso: PASO_POR_DEFECTO[base] })));
    if (falta.length)
        await EstadoFirma.insertMany(falta);
    // Las cargadas antes de las Dependencias no tenían paso: van al de su etapa (nunca quedan fuera del flujo).
    for (const h of hay.filter((x) => typeof x.paso !== "number"))
        await EstadoFirma.updateOne({ _id: h._id }, { $set: { paso: PASO_POR_DEFECTO[h.base] } });
}
const listar = async (tid, entidad) => (await EstadoFirma.find({ tenantId: tid, ...(entidad ? { entidad } : {}) }).lean()).map(plano);
router.get("/", async (req, res) => {
    try {
        const tid = tenantDe(req);
        await asegurarBases(tid);
        res.json(await listar(tid, ENTIDADES_FIRMA.includes(req.query.entidad) ? req.query.entidad : null));
    }
    catch (e) {
        console.error("[ESTADOS-FIRMA] listar:", e?.message || e);
        res.status(500).json({ error: "No se pudieron cargar los estados de firma" });
    }
});
router.post("/", async (req, res) => {
    try {
        const tid = tenantDe(req);
        const entidad = req.body?.entidad;
        if (!ENTIDADES_FIRMA.includes(entidad))
            return res.status(400).json({ error: "Entidad desconocida." });
        if (!(await tienePermiso(req, PERMISO_CONFIG[entidad])))
            return res.status(403).json({ error: "No tenés permiso para configurar esta sección." });
        const r = validarEstadoFirma(req.body, {});
        if ("error" in r)
            return res.status(400).json({ error: r.error });
        if (r.estado.categoriaIds.some((c) => !Types.ObjectId.isValid(c)))
            return res.status(400).json({ error: "Alguna categoría no existe." });
        // Un estado nuevo nace fuera del flujo («Sin asignar»), como en Contratos: se ubica desde Dependencias.
        const creado = await EstadoFirma.create({ ...r.estado, tenantId: tid, esBase: false, paso: null });
        res.status(201).json(plano(creado));
    }
    catch (e) {
        console.error("[ESTADOS-FIRMA] crear:", e?.message || e);
        res.status(500).json({ error: "No se pudo crear el estado" });
    }
});
/** El interruptor de la firma por Dropbox Sign de esa entidad (parte B, apagado por defecto). */
router.get("/config", async (req, res) => {
    try {
        const entidad = req.query.entidad;
        if (!ENTIDADES_FIRMA.includes(entidad))
            return res.status(400).json({ error: "Entidad desconocida." });
        res.json({ entidad, firmaPorDropboxSign: await firmaPorDropboxSignActiva(tenantDe(req), entidad) });
    }
    catch (e) {
        res.status(500).json({ error: "No se pudo leer la configuración" });
    }
});
router.put("/config", async (req, res) => {
    try {
        const tid = tenantDe(req);
        const entidad = req.body?.entidad;
        if (!ENTIDADES_FIRMA.includes(entidad))
            return res.status(400).json({ error: "Entidad desconocida." });
        if (!(await tienePermiso(req, PERMISO_CONFIG[entidad])))
            return res.status(403).json({ error: "No tenés permiso para configurar esta sección." });
        const valor = req.body?.firmaPorDropboxSign === true;
        if (entidad === "vacacion") {
            const r = await VacationConfig.updateOne({ tenantId: tid }, { $set: { firmaPorDropboxSign: valor } });
            if (!r.matchedCount)
                return res.status(400).json({ error: "Primero guardá la Configuración Global de vacaciones." });
        }
        else if (entidad === "compensatorio") {
            await ConfigCompensatorios.getOrCreateDefault(tid);
            await ConfigCompensatorios.updateOne({ tenantId: tid }, { $set: { firmaPorDropboxSign: valor } });
        }
        else
            await OrderGeneralConfig.updateOne({ tenantId: tid }, { $set: { firmaPorDropboxSign: valor } }, { upsert: true });
        res.json({ entidad, firmaPorDropboxSign: valor });
    }
    catch (e) {
        console.error("[ESTADOS-FIRMA] config:", e?.message || e);
        res.status(500).json({ error: "No se pudo guardar la configuración" });
    }
});
/*
  EL FLUJO DE VACACIONES Y PEDIDOS (08/12/2026, «que tengan el mismo flujo que Contratos»): Solicitudes → Generar
  documentos → Para Firmar → Enviado a la firma → Firmados. Los tres últimos son las carpetas de Dropbox Sign (las
  lee la bandeja del front); acá van los números de los dos primeros y «Generar documentos»: lo aprobado que requiere
  firma y todavía no está en Dropbox Sign, con la acción de mandarlo al Outbox.
*/
const POR_APROBAR = { $in: ["pending", "pre_approved"] };
const persona = (u) => `${u?.firstName || ""} ${u?.lastName || ""}`.trim() || "—";
router.get("/flujo/contadores", async (req, res) => {
    try {
        const tid = tenantDe(req);
        const entidad = req.query.entidad;
        if (!ENTIDADES_FIRMA.includes(entidad))
            return res.status(400).json({ error: "Entidad desconocida." });
        if (!(await tienePermiso(req, PERMISO_ADMIN[entidad])))
            return res.json({ solicitudes: null, generar: null });
        const [solicitudes, generar] = await Promise.all([modeloDeFirma(entidad).countDocuments({ tenantId: tid, [campoEstadoDeFirma(entidad)]: POR_APROBAR }), paraGenerar(tid, entidad).then((l) => l.length)]);
        res.json({ solicitudes, generar });
    }
    catch (e) {
        console.error("[FLUJO-FIRMA] contadores:", e?.message || e);
        res.status(500).json({ error: "No se pudieron contar" });
    }
});
router.get("/flujo/generar", async (req, res) => {
    try {
        const tid = tenantDe(req);
        const entidad = req.query.entidad;
        if (!ENTIDADES_FIRMA.includes(entidad))
            return res.status(400).json({ error: "Entidad desconocida." });
        if (!(await tienePermiso(req, PERMISO_ADMIN[entidad])))
            return res.status(403).json({ error: "No tenés permiso." });
        const lista = await paraGenerar(tid, entidad);
        const campIds = [...new Set(lista.map((r) => r.campaniaId).filter(Boolean).map(String))];
        const camps = campIds.length ? await CampaniaVacaciones.find({ _id: { $in: campIds.map((i) => new Types.ObjectId(i)) } }).select("nombre").lean() : [];
        const nombreCamp = new Map(camps.map((c) => [String(c._id), c.nombre]));
        // La empresa del documento: por defecto la del contrato, a elegir entre las del proyecto.
        const empresas = new Map(await Promise.all(lista.map(async (r) => [String(r._id), await empresasDelDocumento(r.userId?._id || r.userId)])));
        res.json(lista.map((r) => ({
            _id: String(r._id),
            numero: numeroDeFirma(entidad, r),
            persona: persona(r.userId),
            detalle: entidad === "vacacion" ? { desde: r.startDate, hasta: r.endDate, dias: r.daysRequested } : entidad === "compensatorio" ? { fechas: r.fechas, dias: r.cantidadDias } : { categoria: r.categoryId?.name || r.category || "" },
            signatureStatus: r.signatureStatus,
            pdfUrl: r.pdfPreAprobacionUrl || null,
            aprobadaAt: r.approvedAt || null,
            campania: r.campaniaId ? { _id: String(r.campaniaId), nombre: nombreCamp.get(String(r.campaniaId)) || "Campaña" } : null,
            empresa: empresas.get(String(r._id)) || { porDefecto: null, opciones: [] },
        })));
    }
    catch (e) {
        console.error("[FLUJO-FIRMA] generar:", e?.message || e);
        res.status(500).json({ error: "No se pudo cargar la bandeja" });
    }
});
/** GENERA (o vuelve a generar) el PDF de lo elegido, con la empresa elegida; sin elegir, la del contrato. */
router.post("/flujo/generar", async (req, res) => {
    try {
        const tid = tenantDe(req);
        const entidad = req.body?.entidad;
        const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String).filter((i) => Types.ObjectId.isValid(i)) : [];
        const empresaId = req.body?.empresaId && Types.ObjectId.isValid(String(req.body.empresaId)) ? String(req.body.empresaId) : null;
        if (!ENTIDADES_FIRMA.includes(entidad) || !ids.length)
            return res.status(400).json({ error: "Datos incompletos." });
        if (!(await tienePermiso(req, PERMISO_ADMIN[entidad])))
            return res.status(403).json({ error: "No tenés permiso." });
        const resultados = [];
        for (const id of ids) {
            const r = await buscarParaFirma(entidad, id, tid);
            const numero = r ? numeroDeFirma(entidad, r) : id;
            if (!r) {
                resultados.push({ id, numero, ok: false, error: "no existe" });
                continue;
            }
            try {
                resultados.push({ id, numero, ok: true, pdfUrl: await generarDocumento(entidad, r, empresaId) });
            }
            catch (e) {
                resultados.push({ id, numero, ok: false, error: e?.message || String(e) });
            }
        }
        res.json({ generados: resultados.filter((x) => x.ok).length, resultados });
    }
    catch (e) {
        console.error("[FLUJO-FIRMA] generar documento:", e?.message || e);
        res.status(500).json({ error: "No se pudo generar el documento" });
    }
});
/** «Eliminar y volver a generar» (como en contratos): borra el PDF generado para generarlo de nuevo, p. ej. con otra empresa. */
router.post("/flujo/quitar-documento", async (req, res) => {
    try {
        const tid = tenantDe(req);
        const entidad = req.body?.entidad;
        const id = String(req.body?.id || "");
        if (!ENTIDADES_FIRMA.includes(entidad) || !Types.ObjectId.isValid(id))
            return res.status(400).json({ error: "Datos incompletos." });
        if (!(await tienePermiso(req, PERMISO_ADMIN[entidad])))
            return res.status(403).json({ error: "No tenés permiso." });
        const r = await modeloDeFirma(entidad).findOne({ _id: id, tenantId: tid });
        if (!r)
            return res.status(404).json({ error: "No existe." });
        await quitarDocumento(entidad, r);
        res.json({ ok: true });
    }
    catch (e) {
        res.status(400).json({ error: e?.message || "No se pudo eliminar el documento" });
    }
});
/**
 * LA CAMPAÑA DE CADA ARCHIVO (13/12/2026, «cómo identifico a qué campaña pertenece»): para la columna «Campaña» de
 * Para firmar / Enviado a la firma / Firmados de Vacaciones. Por cada archivo, la solicitud se busca por su código
 * (DocumentoGenerado) y, si no, por el número de la solicitud (…-VAC-000123) que va en el nombre. Devuelve sólo los
 * archivos de una solicitud de la campaña: { [nombre]: { _id, nombre } }.
 */
router.post("/flujo/campanias-por-archivo", async (req, res) => {
    try {
        const tid = tenantDe(req);
        if (!(await tienePermiso(req, PERMISO_ADMIN.vacacion)))
            return res.status(403).json({ error: "No tenés permiso." });
        const archivos = (Array.isArray(req.body?.archivos) ? req.body.archivos.map(String) : []).slice(0, 3000);
        if (!archivos.length)
            return res.json({ campanias: {} });
        const codigoDe = new Map(archivos.map((a) => [a, leerAnclas(a).codigo || ""]));
        const numeroDe = new Map(archivos.map((a) => [a, (/([A-Z0-9]+-VAC-\d{6})/i.exec(a)?.[1] || "").toUpperCase()]));
        const codigos = [...new Set([...codigoDe.values()].filter(Boolean))];
        const docs = codigos.length ? await DocumentoGenerado.find({ tenantId: tid, codigo: { $in: codigos }, clase: "vacacion" }).select("codigo refId").lean() : [];
        const refPorCodigo = new Map(docs.filter((d) => d.refId).map((d) => [d.codigo, String(d.refId)]));
        const numeros = [...new Set([...numeroDe.values()].filter(Boolean))];
        const vacs = await Vacation.find({
            tenantId: tid,
            campaniaId: { $ne: null },
            $or: [{ _id: { $in: [...new Set(refPorCodigo.values())].map((id) => new Types.ObjectId(id)) } }, { vacationNumber: { $in: numeros } }],
        })
            .select("_id vacationNumber campaniaId")
            .lean();
        const camps = vacs.length ? await CampaniaVacaciones.find({ tenantId: tid, _id: { $in: [...new Set(vacs.map((v) => String(v.campaniaId)))].map((id) => new Types.ObjectId(id)) } }).select("nombre").lean() : [];
        const nombreCamp = new Map(camps.map((c) => [String(c._id), c.nombre || ""]));
        const porId = new Map(vacs.map((v) => [String(v._id), v]));
        const porNumero = new Map(vacs.map((v) => [String(v.vacationNumber).toUpperCase(), v]));
        const campanias = {};
        for (const a of archivos) {
            const ref = refPorCodigo.get(codigoDe.get(a) || "");
            const v = (ref && porId.get(ref)) || porNumero.get(numeroDe.get(a) || "");
            if (v?.campaniaId)
                campanias[a] = { _id: String(v.campaniaId), nombre: nombreCamp.get(String(v.campaniaId)) || "Campaña" };
        }
        res.json({ campanias });
    }
    catch (e) {
        console.error("[FLUJO-FIRMA] campañas por archivo:", e?.message || e);
        res.status(500).json({ error: "No se pudieron leer las campañas" });
    }
});
/**
 * BORRÉ SU DOCUMENTO DE DROPBOX SIGN → SE RESETEA (09/12/2026, «la eliminé, debe resetear todo»). Lo llaman las
 * bandejas de Dropbox (Para Firmar, Enviado, Firmados) después de borrar archivos: por el código de cada archivo, la
 * solicitud de vacaciones se resetea como con el tacho de Solicitudes (`resetearVacacion`) y el pedido vuelve a
 * «Generar documentos» (fuera de la cola, para generarlo de nuevo). Los demás archivos (contratos, recibos) no se tocan.
 */
router.post("/flujo/resetear-por-archivo", async (req, res) => {
    try {
        const tid = tenantDe(req);
        const archivos = Array.isArray(req.body?.archivos) ? req.body.archivos.map(String) : [];
        const codigos = [...new Set(archivos.map((a) => leerAnclas(a).codigo).filter(Boolean))];
        // El número de la solicitud en el nombre (…-VAC-000123): de respaldo, si el archivo no trae el código del documento.
        const numerosVac = [...new Set(archivos.map((a) => (/([A-Z0-9]+-VAC-\d{6})/i.exec(a)?.[1] || "").toUpperCase()).filter(Boolean))];
        if (!codigos.length && !numerosVac.length)
            return res.json({ reseteadas: 0, liberados: 0 });
        const docs = codigos.length ? await DocumentoGenerado.find({ tenantId: tid, codigo: { $in: codigos }, clase: { $in: ENTIDADES_FIRMA } }).select("codigo clase refId").lean() : [];
        let reseteadas = 0;
        let liberados = 0;
        /*
          LA FIRMADA TAMBIÉN (14/12/2026, pedido del usuario): borrar el documento desde «Firmados» no eliminaba una vacación
          ya firmada y la persona quedaba trabada (el reseteo de la campaña la veía otorgada). Ahora se resetea igual que
          las demás: se borra y sus días vuelven al saldo. La confirmación de la bandeja ya lo avisa.
        */
        const vacacionIds = new Set();
        if (await tienePermiso(req, PERMISO_ADMIN.vacacion)) {
            for (const d of docs)
                if (d.clase === "vacacion" && d.refId)
                    vacacionIds.add(String(d.refId));
            if (numerosVac.length)
                for (const v of (await Vacation.find({ tenantId: tid, vacationNumber: { $in: numerosVac } }).select("_id").lean()))
                    vacacionIds.add(String(v._id));
        }
        for (const id of vacacionIds) {
            const v = await Vacation.findOne({ _id: id, tenantId: tid });
            if (v) {
                await resetearVacacion(v, { actorId: req.user?.userId || null, porAdmin: true });
                reseteadas++;
            }
        }
        for (const d of docs) {
            const entidad = d.clase;
            if (entidad === "vacacion")
                continue;
            if (!(await tienePermiso(req, PERMISO_ADMIN[entidad])))
                continue;
            {
                await DropboxSignEnvio.deleteMany({ tenantId: tid, codigo: d.codigo, estado: "en_cola" });
                await DocumentoGenerado.updateOne({ _id: d._id }, { $unset: { clase: "", refId: "" } });
                await modeloDeFirma(entidad).updateOne({ _id: d.refId, tenantId: tid, signatureStatus: { $ne: "signed" } }, { $set: { firmaEnCircuito: false, estadoFirmaId: null } });
                liberados++;
            }
        }
        res.json({ reseteadas, liberados });
    }
    catch (e) {
        console.error("[FLUJO-FIRMA] resetear por archivo:", e?.message || e);
        res.status(500).json({ error: "No se pudo resetear" });
    }
});
/** Manda al Outbox de Dropbox Sign lo elegido de «Generar documentos» (no depende del interruptor: lo pide el admin). */
router.post("/flujo/enviar-outbox", async (req, res) => {
    try {
        const tid = tenantDe(req);
        const entidad = req.body?.entidad;
        const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String).filter((i) => Types.ObjectId.isValid(i)) : [];
        if (!ENTIDADES_FIRMA.includes(entidad) || !ids.length)
            return res.status(400).json({ error: "Datos incompletos." });
        if (!(await tienePermiso(req, PERMISO_ADMIN[entidad])))
            return res.status(403).json({ error: "No tenés permiso." });
        const resultados = [];
        for (const id of ids) {
            const r = await modeloDeFirma(entidad).findOne({ _id: id, tenantId: tid });
            const numero = r ? numeroDeFirma(entidad, r) : id;
            if (!r) {
                resultados.push({ id, numero, ok: false, error: "no existe" });
                continue;
            }
            try {
                await enviarAOutbox(entidad, r);
                resultados.push({ id, numero, ok: true });
            }
            catch (e) {
                resultados.push({ id, numero, ok: false, error: e?.message || String(e) });
            }
        }
        res.json({ enviados: resultados.filter((x) => x.ok).length, resultados });
    }
    catch (e) {
        console.error("[FLUJO-FIRMA] enviar-outbox:", e?.message || e);
        res.status(500).json({ error: "No se pudo enviar al Outbox" });
    }
});
router.put("/dependencias", async (req, res) => {
    try {
        const tid = tenantDe(req);
        const entidad = req.body?.entidad;
        if (!ENTIDADES_FIRMA.includes(entidad))
            return res.status(400).json({ error: "Entidad desconocida." });
        if (!(await tienePermiso(req, PERMISO_CONFIG[entidad])))
            return res.status(403).json({ error: "No tenés permiso para configurar esta sección." });
        const estados = await listar(tid, entidad);
        const r = validarDependencias(estados, req.body?.pasos);
        if ("error" in r)
            return res.status(400).json({ error: r.error });
        await EstadoFirma.bulkWrite([...r.pasoDe.entries()].map(([id, paso]) => ({ updateOne: { filter: { _id: new Types.ObjectId(id), tenantId: tid }, update: { $set: { paso } } } })));
        res.json(await listar(tid, entidad));
    }
    catch (e) {
        console.error("[ESTADOS-FIRMA] dependencias:", e?.message || e);
        res.status(500).json({ error: "No se pudo guardar el flujo" });
    }
});
/** La etapa interna de un registro (la misma cuenta que los badges): sin firma requerida, null. */
// La etapa: la misma regla que los badges (`etapaDeFirma`).
router.put("/asignar", async (req, res) => {
    try {
        const tid = tenantDe(req);
        const entidad = req.body?.entidad;
        const id = String(req.body?.id || "");
        const estadoFirmaId = req.body?.estadoFirmaId ? String(req.body.estadoFirmaId) : null;
        if (!ENTIDADES_FIRMA.includes(entidad) || !Types.ObjectId.isValid(id))
            return res.status(400).json({ error: "Datos incompletos." });
        if (!(await tienePermiso(req, PERMISO_ADMIN[entidad])))
            return res.status(403).json({ error: "No tenés permiso para cambiar este estado." });
        const registro = await buscarParaFirma(entidad, id, tid);
        if (!registro)
            return res.status(404).json({ error: entidad === "pedido" ? "Pedido no encontrado." : "Solicitud no encontrada." });
        const requiere = entidad === "vacacion" ? !!(registro.requiresSignature || registro.rules?.requiereFirma) : entidad === "compensatorio" ? !!registro.requiresSignature : !!registro.categoryId?.requiresSignature;
        const etapa = etapaDeFirma({ requiere, status: registro[campoEstadoDeFirma(entidad)], signatureStatus: registro.signatureStatus, enCircuito: !!registro.firmaEnCircuito });
        if (!etapa)
            return res.status(400).json({ error: "No requiere firma: no tiene estado de firma." });
        const categoriaId = entidad === "pedido" ? String(registro.categoryId?._id || registro.categoryId || "") : null;
        if (estadoFirmaId) {
            const opciones = opcionesDeEstadoFirma(await listar(tid, entidad), entidad, etapa, categoriaId);
            if (!opciones.some((e) => e._id === estadoFirmaId))
                return res.status(400).json({ error: "Ese estado no es de la etapa en la que está (o no se ofrece para su categoría)." });
        }
        registro.estadoFirmaId = estadoFirmaId ? new Types.ObjectId(estadoFirmaId) : null;
        await registro.save();
        res.json({ _id: String(registro._id), estadoFirmaId: estadoFirmaId });
    }
    catch (e) {
        console.error("[ESTADOS-FIRMA] asignar:", e?.message || e);
        res.status(500).json({ error: "No se pudo cambiar el estado" });
    }
});
router.put("/:id", async (req, res) => {
    try {
        const tid = tenantDe(req);
        if (!Types.ObjectId.isValid(req.params.id))
            return res.status(404).json({ error: "Estado no encontrado" });
        const actual = await EstadoFirma.findOne({ _id: req.params.id, tenantId: tid });
        if (!actual)
            return res.status(404).json({ error: "Estado no encontrado" });
        if (!(await tienePermiso(req, PERMISO_CONFIG[actual.entidad])))
            return res.status(403).json({ error: "No tenés permiso para configurar esta sección." });
        const r = validarEstadoFirma({ ...req.body, entidad: actual.entidad }, { esBase: actual.esBase, baseActual: actual.base });
        if ("error" in r)
            return res.status(400).json({ error: r.error });
        // Cambiar de etapa lo saca del flujo: su paso agrupaba estados de la etapa vieja.
        if (r.estado.base !== actual.base)
            actual.paso = null;
        actual.nombre = r.estado.nombre;
        actual.color = r.estado.color;
        actual.base = r.estado.base;
        actual.categoriaIds = (r.estado.categoriaIds || []).filter((c) => Types.ObjectId.isValid(c)).map((c) => new Types.ObjectId(c));
        await actual.save();
        res.json(plano(actual));
    }
    catch (e) {
        console.error("[ESTADOS-FIRMA] editar:", e?.message || e);
        res.status(500).json({ error: "No se pudo guardar el estado" });
    }
});
router.delete("/:id", async (req, res) => {
    try {
        const tid = tenantDe(req);
        if (!Types.ObjectId.isValid(req.params.id))
            return res.status(404).json({ error: "Estado no encontrado" });
        const actual = await EstadoFirma.findOne({ _id: req.params.id, tenantId: tid });
        if (!actual)
            return res.status(404).json({ error: "Estado no encontrado" });
        if (actual.esBase)
            return res.status(400).json({ error: "Las tres etapas del circuito no se eliminan: se les cambia el nombre y el color." });
        if (!(await tienePermiso(req, PERMISO_CONFIG[actual.entidad])))
            return res.status(403).json({ error: "No tenés permiso para configurar esta sección." });
        await actual.deleteOne();
        // Quien lo tenía vuelve a mostrar el de su etapa (el guardado que no existe no vale; se limpia igual).
        await modeloDeFirma(actual.entidad).updateMany({ tenantId: tid, estadoFirmaId: actual._id }, { $set: { estadoFirmaId: null } });
        res.json({ eliminado: true });
    }
    catch (e) {
        console.error("[ESTADOS-FIRMA] borrar:", e?.message || e);
        res.status(500).json({ error: "No se pudo borrar el estado" });
    }
});
export default router;
