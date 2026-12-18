import { Router } from "express";
import { Types } from "mongoose";
import { authenticateToken } from "../middleware/auth.js";
import { requireTenant } from "../middleware/tenant.js";
import { User } from "../models/User.js";
import { RenovacionContrato } from "../models/RenovacionContrato.js";
import { calificarFinDeContrato, leerCalificacion, reglasDeEstrellas } from "../services/calificaciones.js";
import { DIAS_DE_AVISO, DIAS_DE_AVISO_MAX, listarContratosPorVencer, olvidarContratosPorVencer } from "../services/contratosPorVencer.js";
import { claveDeContrato } from "../services/claveDeContrato.js";
import { NOVEDAD_RENOVACION_PEDIDA, NOVEDAD_RENOVACION_PEDIDO_RESUELTO, notificar, responsablesDeProyectos } from "../services/novedadesNotificaciones.js";
/*
  «Por vencer» de Contratación (móvil). Qué contratos entran y quién los ve está en
  `services/contratosPorVencer.ts`; acá sólo se lista y se decide.

  La renovación NO pasa por acá: se pide creando la solicitud de contratación, y el alta anota la
  decisión (ver `POST /users` en `routes/users.ts`), así solicitud y decisión no pueden quedar a medias.

  CALIFICACIÓN: al decidir, se califica la actuación de la persona en ese contrato (ver
  `models/Calificacion.ts`). «Dejar vencer» la trae en el mismo pedido; «Renovar» la manda antes de abrir
  el formulario, por `/calificar`.
*/
const router = Router();
/**
 * Dónde se busca el contrato sobre el que se decide: lo que vence en la ventana más amplia y lo que ya
 * venció. Con la lista de 7 días, decidir sobre uno que se vio con el filtro de 30 —o sobre uno
 * vencido— daba 404.
 */
const listaParaDecidir = async (tenantId, userId) => {
    const [porVencer, vencidos] = await Promise.all([listarContratosPorVencer(tenantId, userId, undefined, DIAS_DE_AVISO_MAX), listarContratosPorVencer(tenantId, userId, undefined, DIAS_DE_AVISO_MAX, true)]);
    return [...porVencer, ...vencidos];
};
router.get("/", requireTenant, authenticateToken, async (req, res) => {
    try {
        // `dias`: con cuánta anticipación se quieren ver (el filtro del móvil). Fuera de rango, la de siempre.
        const pedidos = Number(req.query.dias);
        const dias = Number.isInteger(pedidos) && pedidos >= 1 && pedidos <= DIAS_DE_AVISO_MAX ? pedidos : DIAS_DE_AVISO;
        // `vencidos=1`: los que ya terminaron en los últimos `dias` días sin que nadie decidiera.
        const vencidos = req.query.vencidos === "1" || req.query.vencidos === "true";
        const contratos = await listarContratosPorVencer(req.tenantObjectId, req.user.userId, undefined, dias, vencidos);
        res.json({ contratos, dias, vencidos });
    }
    catch (error) {
        console.error("Contratos por vencer error:", error);
        res.status(500).json({ error: "No se pudieron cargar los contratos por vencer." });
    }
});
// Sólo el número: es el aviso de la tarjeta Contratación del inicio.
router.get("/count", requireTenant, authenticateToken, async (req, res) => {
    try {
        // Sólo lo urgente: con el preaviso largo, lo que recién entra a la ventana de 60 días no suma (ver el servicio).
        const contratos = await listarContratosPorVencer(req.tenantObjectId, req.user.userId);
        res.json({ count: contratos.filter((c) => c.cuentaEnElInicio).length });
    }
    catch (error) {
        console.error("Contratos por vencer (count) error:", error);
        res.status(500).json({ error: "No se pudieron contar los contratos por vencer." });
    }
});
/**
 * DE LO QUE MANDA LA PANTALLA AL CONTRATO, en la lista que esa persona puede ver.
 *
 * `indiceContrato` es la posición en `UserProject.contracts` y es lo que lo identifica: dentro de una
 * misma asignación puede haber DOS contratos que terminan el mismo día (515 pares en la base), y
 * buscando sólo por la fecha se resolvía el primero que apareciera, no el que se tocó.
 *
 * Sin `indiceContrato` se cae al criterio viejo —la fecha sola— para no romper a una app que todavía
 * no lo manda, pero SÓLO si esa fecha identifica a uno solo. Si hay dos, se pide que lo aclare: elegir
 * uno de los dos por orden de aparición es decidir sobre un contrato que nadie eligió.
 */
const contratoPedido = (lista, body) => {
    const userProjectId = String(body?.userProjectId || "");
    const fechaBaja = String(body?.fechaBajaContrato || "");
    const suyos = lista.filter((c) => c.userProjectId === userProjectId && c.fechaBaja === fechaBaja);
    if (suyos.length === 0)
        return { error: "Ese contrato ya no está por vencer o no está a tu cargo.", codigo: 404 };
    const indice = Number(body?.indiceContrato);
    if (Number.isInteger(indice)) {
        const exacto = suyos.find((c) => c.indice === indice);
        return exacto ? { contrato: exacto } : { error: "Ese contrato ya no está por vencer o no está a tu cargo.", codigo: 404 };
    }
    if (suyos.length > 1)
        return { error: "Hay más de un contrato que termina ese día en esta asignación. Actualizá la app para poder elegir cuál.", codigo: 409 };
    return { contrato: suyos[0] };
};
// No se renueva: el contrato termina en su fecha y sale de la lista.
router.post("/dejar-vencer", requireTenant, authenticateToken, async (req, res) => {
    try {
        const { userProjectId, fechaBajaContrato } = req.body || {};
        if (!userProjectId || !Types.ObjectId.isValid(String(userProjectId)) || !fechaBajaContrato) {
            res.status(400).json({ error: "Falta indicar qué contrato." });
            return;
        }
        // La calificación es obligatoria: se decide Y se califica.
        const calificacion = leerCalificacion(req.body, await reglasDeEstrellas(req.tenantObjectId));
        if ("error" in calificacion) {
            res.status(400).json({ error: calificacion.error });
            return;
        }
        // El permiso ES la lista: sólo se decide sobre un contrato que hoy le aparece a quien decide.
        const lista = await listaParaDecidir(req.tenantObjectId, req.user.userId);
        const elegido = contratoPedido(lista, req.body);
        if ("error" in elegido) {
            res.status(elegido.codigo).json({ error: elegido.error });
            return;
        }
        const contrato = elegido.contrato;
        const quien = await User.findById(req.user.userId).select("firstName lastName").lean();
        await RenovacionContrato.updateOne({ tenantId: req.tenantObjectId, userProjectId: new Types.ObjectId(contrato.userProjectId), fechaBajaContrato: contrato.fechaBaja, indiceContrato: contrato.indice }, {
            $set: {
                userId: new Types.ObjectId(contrato.userId),
                projectId: new Types.ObjectId(contrato.projectId),
                decision: "dejar_vencer",
                // Etapa 2c: la clave del contrato, al lado de la posición.
                contratoKey: await claveDeContrato(contrato.userProjectId, contrato.indice),
                decididoPor: new Types.ObjectId(req.user.userId),
                decididoPorNombre: `${quien?.firstName || ""} ${quien?.lastName || ""}`.trim(),
                decididoEl: new Date(),
            },
            $unset: { solicitudId: "" },
        }, { upsert: true });
        await calificarFinDeContrato({ tenantId: req.tenantObjectId, contrato, ...calificacion, decision: "dejar_vencer", calificadoPor: req.user.userId });
        // La decisión cambia la lista de todos los que ven ese contrato, no sólo la de quien decidió.
        olvidarContratosPorVencer();
        res.json({ ok: true });
    }
    catch (error) {
        console.error("Dejar vencer contrato error:", error);
        res.status(500).json({ error: "No se pudo guardar la decisión." });
    }
});
/*
  Calificar al RENOVAR. Va antes de abrir el formulario de renovación, que es otro pedido (`POST /users`).
  Si el formulario se cierra sin mandar, el contrato sigue en la lista y la próxima vez se corrige esta
  misma calificación en lugar de sumar otra (una por contrato).
*/
router.post("/calificar", requireTenant, authenticateToken, async (req, res) => {
    try {
        const { userProjectId, fechaBajaContrato } = req.body || {};
        const calificacion = leerCalificacion(req.body, await reglasDeEstrellas(req.tenantObjectId));
        if ("error" in calificacion) {
            res.status(400).json({ error: calificacion.error });
            return;
        }
        // Mismo control que al dejar vencer: sólo sobre un contrato que hoy le aparece a quien califica.
        const lista = await listaParaDecidir(req.tenantObjectId, req.user.userId);
        const elegido = contratoPedido(lista, req.body);
        if ("error" in elegido) {
            res.status(elegido.codigo).json({ error: elegido.error });
            return;
        }
        const contrato = elegido.contrato;
        await calificarFinDeContrato({ tenantId: req.tenantObjectId, contrato, ...calificacion, decision: "renovar", calificadoPor: req.user.userId });
        res.json({ ok: true });
    }
    catch (error) {
        console.error("Calificar contrato por vencer error:", error);
        res.status(500).json({ error: "No se pudo guardar la calificación." });
    }
});
/*
  RENOVACIÓN PEDIDA POR EL SUPERVISOR (17/12/2026, pedido del usuario).

  El supervisor (áreas/turnos, `motivo: "coordina"` en el código) no manda la renovación: la PIDE. Califica igual que
  al renovar, y el contrato queda `pedida` hasta que el coordinador del proyecto la completa y la manda (el
  formulario de siempre, `POST /users`, que pasa la decisión a `renovar` y guarda en la solicitud quién la pidió) o
  la rechaza. Ver `services/contratosPorVencer.ts`.
*/
const nombreDe = async (userId) => {
    const u = await User.findById(userId).select("firstName lastName metadata.fullName").lean();
    return u?.metadata?.fullName || `${u?.firstName || ""} ${u?.lastName || ""}`.trim();
};
router.post("/pedir-renovacion", requireTenant, authenticateToken, async (req, res) => {
    try {
        const calificacion = leerCalificacion(req.body, await reglasDeEstrellas(req.tenantObjectId));
        if ("error" in calificacion) {
            res.status(400).json({ error: calificacion.error });
            return;
        }
        const lista = await listaParaDecidir(req.tenantObjectId, req.user.userId);
        const elegido = contratoPedido(lista, req.body);
        if ("error" in elegido) {
            res.status(elegido.codigo).json({ error: elegido.error });
            return;
        }
        const contrato = elegido.contrato;
        // El coordinador del proyecto no pide: renueva directo.
        if (contrato.motivo !== "coordina") {
            res.status(409).json({ error: "Sos coordinador de este proyecto: renovalo directamente." });
            return;
        }
        if (contrato.renovacionPedida) {
            res.status(409).json({ error: "Ya hay una solicitud que espera al coordinador." });
            return;
        }
        // 18/12/2026: el supervisor también puede sugerir NO renovar, y dejarle un comentario al coordinador.
        const pedido = req.body?.pedido === "no_renovar" ? "no_renovar" : "renovar";
        const comentarioPedido = String(req.body?.comentarioPedido || "").trim().slice(0, 1000);
        const nombre = await nombreDe(req.user.userId);
        await RenovacionContrato.updateOne({ tenantId: req.tenantObjectId, userProjectId: new Types.ObjectId(contrato.userProjectId), fechaBajaContrato: contrato.fechaBaja, indiceContrato: contrato.indice }, {
            $set: {
                userId: new Types.ObjectId(contrato.userId),
                projectId: new Types.ObjectId(contrato.projectId),
                decision: "pedida",
                pedido,
                comentarioPedido,
                contratoKey: await claveDeContrato(contrato.userProjectId, contrato.indice),
                pedidaPor: new Types.ObjectId(req.user.userId),
                pedidaPorNombre: nombre,
                pedidaEl: new Date(),
                decididoPor: new Types.ObjectId(req.user.userId),
                decididoPorNombre: nombre,
                decididoEl: new Date(),
            },
            $unset: { solicitudId: "", rechazadaPor: "", rechazadaPorNombre: "", rechazadaEl: "", motivoRechazo: "" },
        }, { upsert: true });
        await calificarFinDeContrato({ tenantId: req.tenantObjectId, contrato, ...calificacion, decision: pedido === "no_renovar" ? "dejar_vencer" : "renovar", calificadoPor: req.user.userId });
        olvidarContratosPorVencer();
        await notificar({
            tenantId: req.tenantObjectId,
            destinatarios: await responsablesDeProyectos(req.tenantObjectId, [contrato.projectId]),
            type: NOVEDAD_RENOVACION_PEDIDA,
            title: pedido === "no_renovar" ? "Sugieren no renovar" : "Renovación para aprobar",
            message: `${contrato.nombre} · ${contrato.proyectoNombre} · ${pedido === "no_renovar" ? "sugerido" : "pedida"} por ${nombre}${comentarioPedido ? `: ${comentarioPedido}` : ""}`,
            excepto: req.user.userId,
        });
        res.json({ ok: true });
    }
    catch (error) {
        console.error("Pedir renovación error:", error);
        res.status(500).json({ error: "No se pudo pedir la renovación." });
    }
});
// El supervisor se arrepiente (17/12/2026): el pedido se borra y el contrato vuelve a su bandeja como estaba.
router.post("/cancelar-pedido", requireTenant, authenticateToken, async (req, res) => {
    try {
        const lista = await listaParaDecidir(req.tenantObjectId, req.user.userId);
        const elegido = contratoPedido(lista.filter((c) => c.renovacionPedida), req.body);
        if ("error" in elegido) {
            res.status(elegido.codigo).json({ error: "Esa solicitud ya no está esperando al coordinador." });
            return;
        }
        const contrato = elegido.contrato;
        // Sólo si sigue «pedida»: si el coordinador ya la mandó o la rechazó, no se toca.
        await RenovacionContrato.deleteOne({ tenantId: req.tenantObjectId, userProjectId: new Types.ObjectId(contrato.userProjectId), fechaBajaContrato: contrato.fechaBaja, indiceContrato: contrato.indice, decision: "pedida" });
        olvidarContratosPorVencer();
        res.json({ ok: true });
    }
    catch (error) {
        console.error("Cancelar pedido de renovación error:", error);
        res.status(500).json({ error: "No se pudo cancelar el pedido." });
    }
});
/** Los pedidos de renovación que esperan a quien mira: los de los proyectos donde es coordinador (responsable). */
const pedidosParaMi = async (tenantId, userId) => (await listaParaDecidir(tenantId, userId)).filter((c) => c.renovacionPedida && c.motivo === "supervisa");
router.get("/pedidos", requireTenant, authenticateToken, async (req, res) => {
    try {
        const pedidos = await pedidosParaMi(req.tenantObjectId, req.user.userId);
        pedidos.sort((a, b) => a.diasRestantes - b.diasRestantes);
        res.json({ contratos: pedidos });
    }
    catch (error) {
        console.error("Pedidos de renovación error:", error);
        res.status(500).json({ error: "No se pudieron cargar los pedidos de renovación." });
    }
});
router.get("/pedidos/count", requireTenant, authenticateToken, async (req, res) => {
    try {
        res.json({ count: (await pedidosParaMi(req.tenantObjectId, req.user.userId)).length });
    }
    catch (error) {
        console.error("Pedidos de renovación (count) error:", error);
        res.status(500).json({ error: "No se pudieron contar los pedidos de renovación." });
    }
});
// El coordinador no acepta el pedido: el contrato vuelve a la lista, marcado, para los dos.
router.post("/rechazar-pedido", requireTenant, authenticateToken, async (req, res) => {
    try {
        const motivo = String(req.body?.motivo || "").trim().slice(0, 500);
        const pedidos = await pedidosParaMi(req.tenantObjectId, req.user.userId);
        const elegido = contratoPedido(pedidos, req.body);
        if ("error" in elegido) {
            res.status(elegido.codigo).json({ error: "Ese pedido ya no está esperando tu aprobación." });
            return;
        }
        const contrato = elegido.contrato;
        const filtro = { tenantId: req.tenantObjectId, userProjectId: new Types.ObjectId(contrato.userProjectId), fechaBajaContrato: contrato.fechaBaja, indiceContrato: contrato.indice };
        const previo = await RenovacionContrato.findOne(filtro).select("pedidaPor").lean();
        const nombre = await nombreDe(req.user.userId);
        await RenovacionContrato.updateOne(filtro, {
            $set: { decision: "pedido_rechazado", contratoKey: await claveDeContrato(contrato.userProjectId, contrato.indice), rechazadaPor: new Types.ObjectId(req.user.userId), rechazadaPorNombre: nombre, rechazadaEl: new Date(), motivoRechazo: motivo, decididoPor: new Types.ObjectId(req.user.userId), decididoPorNombre: nombre, decididoEl: new Date() },
        });
        olvidarContratosPorVencer();
        await notificar({
            tenantId: req.tenantObjectId,
            destinatarios: [previo?.pedidaPor],
            type: NOVEDAD_RENOVACION_PEDIDO_RESUELTO,
            title: contrato.renovacionPedida?.pedido === "no_renovar" ? "Rechazaron no renovar" : "Renovación rechazada",
            message: `${contrato.nombre} · ${contrato.proyectoNombre} · ${nombre}${motivo ? `: ${motivo}` : ""}`,
            excepto: req.user.userId,
        });
        res.json({ ok: true });
    }
    catch (error) {
        console.error("Rechazar pedido de renovación error:", error);
        res.status(500).json({ error: "No se pudo rechazar el pedido." });
    }
});
/*
  EL COORDINADOR ACEPTA EL «NO RENOVAR» DEL SUPERVISOR (18/12/2026): el contrato termina en su fecha, como «Dejar vencer».
  La calificación ya la puso el supervisor al sugerirlo; la decisión conserva quién lo sugirió.
*/
router.post("/aceptar-no-renovar", requireTenant, authenticateToken, async (req, res) => {
    try {
        const pedidos = (await pedidosParaMi(req.tenantObjectId, req.user.userId)).filter((c) => c.renovacionPedida?.pedido === "no_renovar");
        const elegido = contratoPedido(pedidos, req.body);
        if ("error" in elegido) {
            res.status(elegido.codigo).json({ error: "Esa sugerencia ya no está esperando tu aprobación." });
            return;
        }
        const contrato = elegido.contrato;
        const filtro = { tenantId: req.tenantObjectId, userProjectId: new Types.ObjectId(contrato.userProjectId), fechaBajaContrato: contrato.fechaBaja, indiceContrato: contrato.indice };
        const previo = await RenovacionContrato.findOne(filtro).select("pedidaPor").lean();
        const nombre = await nombreDe(req.user.userId);
        await RenovacionContrato.updateOne(filtro, {
            $set: { decision: "dejar_vencer", contratoKey: await claveDeContrato(contrato.userProjectId, contrato.indice), decididoPor: new Types.ObjectId(req.user.userId), decididoPorNombre: nombre, decididoEl: new Date() },
            $unset: { solicitudId: "" },
        });
        olvidarContratosPorVencer();
        await notificar({
            tenantId: req.tenantObjectId,
            destinatarios: [previo?.pedidaPor],
            type: NOVEDAD_RENOVACION_PEDIDO_RESUELTO,
            title: "No se renueva",
            message: `${contrato.nombre} · ${contrato.proyectoNombre} · ${nombre} aceptó no renovar`,
            excepto: req.user.userId,
        });
        res.json({ ok: true });
    }
    catch (error) {
        console.error("Aceptar no renovar error:", error);
        res.status(500).json({ error: "No se pudo guardar la decisión." });
    }
});
export { router as contratosPorVencerRoutes };
