import { Info } from "../models/Info.js";
import { Tenant } from "../models/Tenant.js";
import { Project } from "../models/Project.js";
import { User } from "../models/User.js";
import UserProject from "../models/UserProject.js";
import { getTenantDropboxConfig, listFolder, downloadFileContent, verifyAccount } from "./dropboxService.js";
import { cargarEstadosPorEvento, aplicarTransicion, estadoDestinoPorProposito } from "./estadoTransicionAutomaticaService.js";
import { esDocumentoDelContrato, TEXTO_NO_AVANZAR } from "../utils/circuitoContrato.js";
import { normalizarCuit, parseConstanciaPdf } from "../utils/constanciaPdf.js";
import { leerAnclas, normalizarEmail } from "../utils/anclasNombre.js";
import { esElAltaEnviada, momentoDeCarga, motivoParaDescartarArchivo, TEXTO_DESCARTE } from "../utils/archivoDeContrato.js";
import { limpiarPendbox } from "./limpiezaPendboxService.js";
import { conciliacionConfirmada, conciliarOutbox } from "./conciliacionOutboxService.js";
import { actualizarUbicaciones } from "./arca/constanciasArca.js";
import { DocumentoGenerado } from "../models/DocumentoGenerado.js";
import { fechaISO } from "../utils/contratoVigencia.js";
import { marcarReciboFirmado } from "./recibosSueldo.js";
import { resolverProposito } from "../utils/estadoCarpetas.js";
import { barrerFirmaVacacionesPedidos, liberarPerdidos } from "./firmaVacacionesPedidos.js";
import { retirarCanceladosDelOutbox } from "./outboxCanceladosService.js";
/**
 * El contrato que nombra el CÓDIGO del documento (`{{codigo}}`, «ID-000123»): el que quedó registrado en
 * `documentos_generados` al generarlo. Mismo criterio que la bandeja de Dropbox Sign
 * (`dropboxSignMailService.contratoDelCodigo`): por sus fechas (no cambian) y, si no, por la posición
 * guardada. `null` si el código no tiene registro o no es de ese vínculo.
 */
function indiceDelRegistro(up, reg) {
    if (!reg || String(reg.userProjectId) !== String(up?._id))
        return null;
    const c = reg.contrato || {};
    const contratos = up.contracts || [];
    const porFechas = contratos
        .map((x, idx) => ({ x, idx }))
        .filter(({ x }) => fechaISO(x.fecha_alta_contrato) === (c.alta || "") && fechaISO(x.fecha_baja_contrato) === (c.baja || "") && (!c.carga || String(x.fecha_carga ?? "") === c.carga));
    if (porFechas.length === 1)
        return porFechas[0].idx;
    return typeof c.indice === "number" && contratos[c.indice] && contratos[c.indice].estadoContrato !== "ANULADO" ? c.indice : null;
}
/**
 * Job periódico: revisa, para cada Estado con transición automática "dropbox_carpeta", si aparecieron
 * archivos nuevos en la carpeta de Dropbox configurada, y si matchean a un contrato que está esperando
 * ese paso, lo avanza.
 *
 * ESTE RELOJ NO ES EL ÚNICO DISPARADOR, y sigue haciendo falta igual. Dropbox avisa por webhook
 * cuando algo cambia (`dropboxWebhookService.ts`), y ese aviso baja la espera de minutos a segundos.
 * Pero la entrega es «al menos una vez» y sin reintentos eternos: una notificación que llega mientras
 * el servidor se reinicia se pierde y nadie la reclama. El polling es la red que recoge eso, y por eso
 * ninguno de los dos reemplaza al otro.
 *
 * El intervalo de escaneo es configurable POR TENANT (`tenant.integrations.dropbox.scanIntervalMinutes`,
 * default 20 min) — por eso el scheduler despierta cada TICK_MS (mucho más seguido que el intervalo
 * mínimo posible) y, en cada tick, decide para CADA tenant si ya le toca escanear de nuevo, en vez de un
 * único `setInterval` fijo para todos.
 */
const ESTADO_TYPE = "estado-empleado";
const TICK_MS = 60 * 1000; // cada cuánto se FIJA si a algún tenant ya le toca (no es el intervalo real de escaneo)
const LOCK_STALE_MS = 5 * 60 * 1000; // si el candado de un tenant lleva más de esto tomado, se considera trabado
export const DEFAULT_INTERVAL_MINUTES = 20;
export const MIN_INTERVAL_MINUTES = 5;
export const MAX_INTERVAL_MINUTES = 24 * 60; // 1 día
// Candado POR TENANT (no global): un tenant lento no debe bloquear el escaneo/botón manual de otro.
// Guarda CUÁNDO se tomó (no solo un booleano) para poder auto-liberarlo si algo lo deja trabado — p. ej.
// una llamada a Dropbox que se cuelga sin timeout.
const runningSince = new Map();
function tomarCandado(tenantId) {
    const since = runningSince.get(tenantId);
    if (since !== undefined && Date.now() - since < LOCK_STALE_MS)
        return false;
    runningSince.set(tenantId, Date.now());
    return true;
}
function liberarCandado(tenantId) {
    runningSince.delete(tenantId);
}
// Último escaneo (manual o automático) INICIADO por tenant — en memoria, se resetea si el server
// reinicia (aceptable: en el peor caso, el tenant escanea de nuevo apenas arranca el server).
const lastScanAt = new Map();
function intervalMinutesDe(tenant) {
    const raw = Number(tenant?.integrations?.dropbox?.scanIntervalMinutes);
    if (!Number.isFinite(raw) || raw <= 0)
        return DEFAULT_INTERVAL_MINUTES;
    return Math.min(MAX_INTERVAL_MINUTES, Math.max(MIN_INTERVAL_MINUTES, Math.round(raw)));
}
function leTocaEscanear(tenant) {
    const ultimo = lastScanAt.get(String(tenant._id));
    if (ultimo === undefined)
        return true;
    return Date.now() - ultimo >= intervalMinutesDe(tenant) * 60_000;
}
// De-dupe de warnings: no repetir el mismo log en cada corrida mientras el archivo siga sin poder
// asignarse (se resetea si el server reinicia — aceptable para un log de diagnóstico).
const lastWarned = new Map();
/** El CUIT leído del CONTENIDO de cada PDF, por archivo y fecha de modificación (ver `scanEstadoParaTenant`). */
const cuitPorContenido = new Map();
const REINTENTO_CONTENIDO_MS = 6 * 60 * 60 * 1000;
const DESCARGAS_EN_PARALELO = 2;
/** Tope de lo recordado: si se pasa, se olvidan los más viejos (un Map conserva el orden de inserción). */
const MAX_RECORDADOS = 20000;
function recordarContenido(clave, cuit) {
    cuitPorContenido.delete(clave);
    cuitPorContenido.set(clave, { cuit, at: Date.now() });
    while (cuitPorContenido.size > MAX_RECORDADOS)
        cuitPorContenido.delete(cuitPorContenido.keys().next().value);
}
export const initEstadoDropboxScheduler = () => {
    console.log("[ESTADO-DROPBOX-CRON] Initializing scheduler...");
    setTimeout(() => {
        tick().catch((err) => console.error("[ESTADO-DROPBOX-CRON] Initial tick error:", err));
    }, 10 * 1000);
    setInterval(() => {
        tick().catch((err) => console.error("[ESTADO-DROPBOX-CRON] Interval tick error:", err));
    }, TICK_MS);
};
/** minúsculas, sin acentos, solo alfanumérico/espacios — para comparar nombres sin depender del formato exacto. */
function normalizarTexto(s) {
    return (s || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}
function logSiCambio(key, estadoLog, mensaje) {
    if (lastWarned.get(key) === estadoLog)
        return;
    lastWarned.set(key, estadoLog);
    console.warn(mensaje);
}
/** "YYYY-MM-DD" → "YYYYMMDD". "" si no matchea ese formato (mismo criterio que `employeeDocData.ts`). */
function fechaCompacta(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || "").trim());
    return m ? `${m[1]}${m[2]}${m[3]}` : "";
}
/**
 * El CUIT y las fechas que trae el nombre del archivo — los campos que la nomenclatura marca como
 * obligatorios justamente para esto.
 *
 * Las expresiones viven en `utils/anclasNombre.ts`, compartidas con el circuito de correo de Dropbox
 * Sign. Antes cada servicio tenía su copia, y eso hacía que un cambio en el patrón por defecto
 * arreglara un lado y dejara al otro leyendo un formato que ya no se emite.
 */
function extraerCuitDeNombre(nombreArchivo) {
    return leerAnclas(nombreArchivo).cuit;
}
function extraerFechasDeNombre(nombreArchivo) {
    return leerAnclas(nombreArchivo).fechas;
}
/** El tick del scheduler: por cada tenant conectado a Dropbox, escanea SOLO si ya le toca según su
 *  propio intervalo configurado. */
async function tick() {
    const estadosConTrigger = await cargarEstadosPorEvento("dropbox_carpeta");
    if (estadosConTrigger.length === 0)
        return;
    const tenants = await Tenant.find({ "integrations.dropbox.refreshTokenEnc": { $exists: true } });
    for (const tenant of tenants) {
        const tenantId = String(tenant._id);
        if (!leTocaEscanear(tenant))
            continue;
        if (!tomarCandado(tenantId))
            continue; // ya hay un escaneo (manual o de este mismo tick) en curso
        lastScanAt.set(tenantId, Date.now());
        try {
            await scanTenant(tenant, estadosConTrigger);
        }
        catch (err) {
            console.error(`[ESTADO-DROPBOX-CRON] Falló el escaneo del tenant ${tenantId}:`, err);
        }
        finally {
            liberarCandado(tenantId);
        }
    }
}
/**
 * Dispara un escaneo inmediato de UN tenant (botón "Forzar escaneo ahora" de la UI), sin esperar a que
 * le toque el turno según su intervalo configurado. Actualiza `lastScanAt` igual que un escaneo
 * automático, así el conteo regresivo del próximo escaneo se reinicia desde acá.
 */
export async function escanearTenantAhora(tenantId) {
    if (!tomarCandado(tenantId))
        return { enCurso: true };
    try {
        const tenant = await Tenant.findById(tenantId);
        const cfg = tenant ? getTenantDropboxConfig(tenant) : null;
        if (!cfg)
            return { error: "dropbox_no_conectado" };
        const estadosConTrigger = await cargarEstadosPorEvento("dropbox_carpeta");
        if (estadosConTrigger.length === 0)
            return { error: "sin_transiciones_configuradas" };
        lastScanAt.set(tenantId, Date.now());
        const transicionesAplicadas = await scanTenant(tenant, estadosConTrigger);
        return { estadosEscaneados: estadosConTrigger.length, transicionesAplicadas };
    }
    finally {
        liberarCandado(tenantId);
    }
}
/** Config + estado actual del escaneo automático de un tenant, para mostrar en la UI (intervalo, cuenta
 *  regresiva al próximo escaneo). */
export async function getEscaneoConfig(tenantId) {
    const tenant = await Tenant.findById(tenantId).select("integrations.dropbox.scanIntervalMinutes").lean();
    const intervalMinutos = intervalMinutesDe(tenant);
    const ultimoEscaneoAt = lastScanAt.get(tenantId) ?? null;
    const proximoEscaneoAt = ultimoEscaneoAt !== null ? ultimoEscaneoAt + intervalMinutos * 60_000 : null;
    return { intervalMinutos, ultimoEscaneoAt, proximoEscaneoAt };
}
/** Cambia el intervalo de escaneo de un tenant (minutos, acotado a [MIN_INTERVAL_MINUTES, MAX_INTERVAL_MINUTES]). */
export async function setEscaneoIntervalo(tenantId, minutos) {
    const clamped = Math.min(MAX_INTERVAL_MINUTES, Math.max(MIN_INTERVAL_MINUTES, Math.round(minutos)));
    await Tenant.updateOne({ _id: tenantId }, { $set: { "integrations.dropbox.scanIntervalMinutes": clamped } });
    return getEscaneoConfig(tenantId);
}
async function scanTenant(tenant, estadosConTrigger) {
    const cfg = getTenantDropboxConfig(tenant);
    if (!cfg)
        return 0;
    /*
      RELLENO DEL `accountId`, para los tenants que ya estaban conectados.
  
      El id de cuenta de Dropbox se guarda al conectar, pero los que conectaron antes de que el webhook
      existiera no lo tienen — y sin él, sus notificaciones no se pueden atribuir a nadie y se descartan
      en silencio. Se completa acá, en el primer escaneo que corran, en lugar de pedirles que
      desconecten y vuelvan a conectar para arreglar algo que el sistema puede resolver solo.
  
      VA EN `scanTenant` Y NO EN LOS QUE LLAMAN: el escaneo entra por dos puertas —el tick del reloj y
      el botón de forzar— y ésta es la única que las dos atraviesan. Puesto en una sola, la mitad de los
      tenants se quedaba sin completar según por dónde hubieran entrado.
  
      Cuesta una llamada, UNA vez: con el id guardado esta rama no se vuelve a entrar. Y si falla no
      rompe nada — el escaneo sigue igual y se reintenta en la pasada siguiente.
    */
    if (!tenant?.integrations?.dropbox?.accountId) {
        try {
            const { accountId } = await verifyAccount(String(tenant._id), cfg);
            if (accountId)
                await Tenant.updateOne({ _id: tenant._id }, { $set: { "integrations.dropbox.accountId": accountId } });
        }
        catch (e) {
            console.warn("[Dropbox] no se pudo completar el accountId del tenant (se reintenta):", e?.message || e);
        }
    }
    /*
      EL ORIGINAL SALE DE PENDBOX CUANDO VUELVE EL FIRMADO (ver `utils/limpiezaPendbox.ts`). Va acá por
      la misma razón que el relleno de arriba: es la única puerta que atraviesan el tick y «Forzar
      escaneo ahora». Y va ANTES de las transiciones de esta pasada: si el firmado volvió sin código, el
      renombre se lo pone, y `esElAltaEnviada` —que compara el nombre contra `altaConstancia.enviadaComo`—
      lo reconoce ya en este escaneo y no recién en el siguiente.
  
      Es solo limpieza de archivos: no mueve ningún estado. Si falta una carpeta no hace nada, y si
      falla no rompe el escaneo. Lo que no se pudo emparejar se loguea una vez por archivo y motivo.
    */
    try {
        const r = await limpiarPendbox(String(tenant._id), cfg, { enSeco: false });
        for (const o of r.plan.omitidos) {
            logSiCambio(`${tenant._id}:pendbox:${o.firmado.path}`, o.motivo, `[Pendbox] ${o.firmado.name}: ${o.motivo}${o.candidatos?.length ? ` (${o.candidatos.join(" | ")})` : ""}`);
        }
        for (const f of r.fallas)
            console.warn(`[Pendbox] falló ${f.paso} de ${f.firmado}: ${f.error}`);
        if (r.renombrados || r.borrados)
            console.log(`[Pendbox] tenant ${tenant._id}: ${r.renombrados} firmado(s) renombrado(s), ${r.borrados} original(es) borrado(s) de Pendbox`);
    }
    catch (e) {
        console.warn("[Pendbox] no se pudo limpiar Pendbox (se reintenta en la próxima pasada):", e?.message || e);
    }
    /*
      LO QUE YA SE ENVIÓ SALE DEL OUTBOX (ver `utils/conciliacionOutbox.ts`): si el código de un archivo del
      Outbox ya está en Pendbox o en Firmados, la copia se mueve a `Outbox_ya_enviados` y su registro de la
      cola se cierra. No depende del aviso por mail. Va DESPUÉS de la limpieza de Pendbox (que le pone el
      código al firmado que volvió sin él). En seco hasta que una pasada real del script la confirme: sólo
      se loguea cuántos se moverían, una vez por cambio.
    */
    try {
        const enSeco = !(await conciliacionConfirmada(String(tenant._id)));
        const r = await conciliarOutbox(String(tenant._id), cfg, { enSeco });
        if (enSeco && r.plan.mover.length)
            logSiCambio(`${tenant._id}:conciliacion-outbox`, String(r.plan.mover.length), `[Outbox] tenant ${tenant._id}: ${r.plan.mover.length} archivo(s) del Outbox ya están en Pendbox o Firmados. Revisalos con «npm run outbox:conciliar:dry» y movelos con «npm run outbox:conciliar».`);
        for (const f of r.fallas)
            console.warn(`[Outbox] no se pudo mover ${f.archivo}: ${f.error}`);
        if (r.movidos || r.registrosCerrados)
            console.log(`[Outbox] tenant ${tenant._id}: ${r.movidos} ya enviado(s) movido(s) a ${r.destino}, ${r.registrosCerrados} registro(s) de la cola cerrados`);
    }
    catch (e) {
        console.warn("[Outbox] no se pudo conciliar el Outbox (se reintenta en la próxima pasada):", e?.message || e);
    }
    /*
      LO CANCELADO SALE DEL OUTBOX (08/12/2026, ver `outboxCanceladosService.ts`): contratos anulados, vacaciones y pedidos
      rechazados/cancelados/borrados cuyo documento todavía no se mandó salen de la cola del bot y van a «Outbox_cancelados».
    */
    try {
        const r = await retirarCanceladosDelOutbox(String(tenant._id), cfg);
        if (r.some((x) => x.movido))
            console.log(`[OUTBOX-CANCELADOS] tenant ${tenant._id}: ${r.filter((x) => x.movido).length} documento(s) a Outbox_cancelados`);
    }
    catch (e) {
        console.warn("[OUTBOX-CANCELADOS] no se pudo revisar el Outbox (se reintenta en la próxima pasada):", e?.message || e);
    }
    /*
      VACACIONES Y PEDIDOS POR DROPBOX SIGN (08/12/2026, ver `firmaVacacionesPedidos.ts`): por el código de cada archivo de
      Pendbox y Requested signatures, «Firma enviada» y «Disponible». Aparte del escaneo de contratos, que sólo mira
      archivos con un contrato candidato. Si ningún documento de este circuito espera la firma, no lista nada.
    */
    try {
        const r = await barrerFirmaVacacionesPedidos(String(tenant._id), cfg);
        if (r.enviados || r.firmados)
            console.log(`[FIRMA-VAC-PED] tenant ${tenant._id}: ${r.enviados} pasaron a Firma enviada, ${r.firmados} quedaron firmados`);
        // Lo que se perdió de las carpetas (se borró a mano) vuelve a Generar documentos y sale de la cola del bot.
        const perdidos = await liberarPerdidos(String(tenant._id), cfg);
        if (perdidos)
            console.log(`[FIRMA-VAC-PED] tenant ${tenant._id}: ${perdidos} documento(s) perdidos vuelven a Generar documentos`);
    }
    catch (e) {
        console.warn("[FIRMA-VAC-PED] no se pudo barrer (se reintenta en la próxima pasada):", e?.message || e);
    }
    /*
      DÓNDE ESTÁ CADA CONSTANCIA DE ARCA (ver `arca/constanciasArca.ts`): Outbox → Pendbox → firmada →
      archivada en «Alta temprana de Arca/Firmadas». Va después de la limpieza y la conciliación, que son
      las que mueven y renombran. Así el estado que muestran las pantallas se recalcula en cada escaneo,
      también los que dispara el webhook de Dropbox, y nunca queda congelado en lo que pasó al bajarla.
    */
    try {
        const r = await actualizarUbicaciones(String(tenant._id), cfg, { log: (l) => console.log(l) });
        if (r.cambiadas || r.archivadas || r.noUbicadas)
            console.log(`[constancias] tenant ${tenant._id}: ${r.cambiadas} cambiaron de estado, ${r.archivadas} archivada(s), ${r.noUbicadas} sin ubicar (de ${r.revisadas})`);
    }
    catch (e) {
        console.warn("[constancias] no se pudieron ubicar los documentos (se reintenta en la próxima pasada):", e?.message || e);
    }
    let transicionesAplicadas = 0;
    for (const estadoDestino of estadosConTrigger) {
        try {
            transicionesAplicadas += await scanEstadoParaTenant(tenant, cfg, estadoDestino);
        }
        catch (err) {
            console.error(`[ESTADO-DROPBOX-CRON] Falló el escaneo de "${estadoDestino.name}" para el tenant ${tenant._id}:`, err);
        }
    }
    return transicionesAplicadas;
}
async function scanEstadoParaTenant(tenant, cfg, estadoDestino) {
    const carpetas = estadoDestino.data?.transicionAutomatica?.carpetas || [];
    const ordenDestino = estadoDestino.data?.ordenDependencia;
    if (carpetas.length === 0 || typeof ordenDestino !== "number")
        return 0;
    // Candidatos elegibles: contratos de ESTE tenant cuyo estado actual ocupa CUALQUIER paso anterior a
    // este (no hace falta que sea el inmediato) — si el contrato se saltó pasos intermedios (p. ej. nunca
    // se detectó el evento de un paso anterior), este evento igual certifica que ya llegó hasta acá. Los
    // contratos SIN estado asignado ("paso 0") también cuentan — es lo que permite que un evento apunte
    // directo a un estado del Paso 1 (p. ej. un impositivo detectado por carpeta de Dropbox).
    const estadosAnteriores = await Info.find({ type: ESTADO_TYPE, "data.ordenDependencia": { $lt: ordenDestino } })
        .select("data.id")
        .lean();
    const idsAnteriores = estadosAnteriores.map((e) => e.data?.id).filter((id) => typeof id === "number");
    const projects = await Project.find({ tenantId: tenant._id }).select("_id").lean();
    const projectIds = projects.map((p) => p._id);
    if (projectIds.length === 0)
        return 0;
    const userProjects = await UserProject.find({
        projectId: { $in: projectIds },
        $or: [{ "contracts.estado_id": { $in: idsAnteriores } }, { "contracts.estado_id": null }],
    });
    const candidatosBase = [];
    const userIdsSet = new Set();
    for (const up of userProjects) {
        up.contracts.forEach((c, idx) => {
            if (c?.estadoContrato === "ANULADO")
                return; // lápida: no espera ningún archivo (etapa 2b)
            const sinEstado = c.estado_id === null || c.estado_id === undefined;
            if (sinEstado || idsAnteriores.includes(c.estado_id)) {
                userIdsSet.add(String(up.userId));
                candidatosBase.push({
                    up,
                    idx,
                    userId: String(up.userId),
                    palabras: [],
                    cuit: "",
                    email: "",
                    fechaAlta: fechaCompacta(c.fecha_alta_contrato),
                    fechaBaja: fechaCompacta(c.fecha_baja_contrato),
                    creadoEl: momentoDeCarga(c.fecha_carga),
                });
            }
        });
    }
    if (candidatosBase.length === 0)
        return 0;
    const users = await User.find({ _id: { $in: [...userIdsSet] } })
        .select("firstName lastName email metadata.cuit")
        .lean();
    const nombrePorUserId = new Map(users.map((u) => [String(u._id), normalizarTexto(`${u.firstName || ""} ${u.lastName || ""}`)]));
    const cuitPorUserId = new Map(users.map((u) => [String(u._id), normalizarCuit(u.metadata?.cuit)]));
    const emailPorUserId = new Map(users.map((u) => [String(u._id), normalizarEmail(u.email)]));
    for (const c of candidatosBase) {
        c.palabras = (nombrePorUserId.get(c.userId) || "").split(" ").filter(Boolean);
        c.cuit = cuitPorUserId.get(c.userId) || "";
        c.email = emailPorUserId.get(c.userId) || "";
    }
    // Compartido entre TODAS las carpetas de este estado: un candidato ya avanzado en una carpeta no
    // hace falta seguir buscándolo en las demás.
    let disponibles = candidatosBase.filter((c) => c.palabras.length > 0 || c.cuit || c.email);
    if (disponibles.length === 0)
        return 0;
    // Más allá de Generar Documentos (Outbox, Pendbox, Firmados) sólo mueve el contrato SU contrato o SU release.
    const generar = await estadoDestinoPorProposito("alta_temprana").catch(() => null);
    const masAllaDeGenerar = typeof generar?.data?.ordenDependencia === "number" && ordenDestino > generar.data.ordenDependencia;
    let transicionesAplicadas = 0;
    for (const { dropboxCarpeta: carpeta, proposito } of carpetas) {
        if (disponibles.length === 0)
            break;
        const esCarpetaDeAlta = [].concat(proposito || []).includes("alta_temprana");
        const ruta = carpeta.startsWith("/") ? carpeta : `/${carpeta}`;
        let entries;
        try {
            ({ entries } = await listFolder(String(tenant._id), cfg, ruta));
        }
        catch (err) {
            console.error(`[ESTADO-DROPBOX-CRON] No se pudo listar "${ruta}" para "${estadoDestino.name}":`, err);
            continue;
        }
        const archivos = entries.filter((e) => e.tag === "file");
        /*
          EL CUIT DE CADA ARCHIVO: del nombre siempre; del CONTENIDO del PDF solo si hace falta y sirve.
    
          Leer el contenido es descargar el PDF entero y parsearlo, y parsear es trabajo SÍNCRONO: mientras
          corre, Node no atiende nada. Se hacía con TODOS los archivos sin CUIT en el nombre, todos a la
          vez y en cada escaneo —y hay un escaneo por cada aviso de Dropbox—. El 06/10/2026 eso dejó al
          servidor al 85 % de CPU con 1,6 GB de RAM y bloqueos de 20–55 s: los PDFs viejos de
          «Requested signatures» se bajaban una y otra vez, las descargas vencían por el mismo bloqueo, y
          como nada quedaba guardado, el escaneo siguiente volvía a empezar. Ahora:
    
            · NO se lee el contenido de un archivo ANTERIOR al contrato más viejo que se busca: se iba a
              descartar igual (`anterior_al_contrato`), así que bajarlo no servía para nada;
            · lo leído se RECUERDA por archivo y fecha de modificación (`cuitPorContenido`): un PDF se
              parsea una vez, no en cada escaneo. Si falló, se reintenta recién a las 6 horas;
            · de a DOS descargas por vez, devolviéndole el hilo a Node entre una y otra.
        */
        const creados = disponibles.map((c) => c.creadoEl);
        const cotaMinima = creados.some((c) => c === null) ? null : Math.min(...creados);
        const identidadPorArchivo = new Map();
        const porContenido = [];
        for (const file of archivos) {
            const cuit = extraerCuitDeNombre(file.name);
            const email = normalizarEmail(leerAnclas(file.name).email);
            identidadPorArchivo.set(file.path, { cuit, email, via: cuit ? "nombre" : null });
            if (cuit || email || !/\.pdf$/i.test(file.name))
                continue;
            const modificado = Date.parse(String(file.serverModified || ""));
            if (cotaMinima !== null && Number.isFinite(modificado) && modificado < cotaMinima)
                continue;
            porContenido.push(file);
        }
        const leerContenido = async (file) => {
            const clave = `${tenant._id}:${file.path}:${file.serverModified || ""}`;
            const previo = cuitPorContenido.get(clave);
            if (previo && (previo.cuit || Date.now() - previo.at < REINTENTO_CONTENIDO_MS)) {
                if (previo.cuit)
                    identidadPorArchivo.set(file.path, { cuit: previo.cuit, email: "", via: "contenido" });
                return;
            }
            let cuit = "";
            try {
                const buffer = await downloadFileContent(String(tenant._id), cfg, file.path);
                cuit = (await parseConstanciaPdf(buffer)).cuit || "";
            }
            catch (err) {
                console.warn(`[ESTADO-DROPBOX-CRON] No se pudo leer el CUIT del contenido de "${file.path}":`, err?.message || err);
            }
            recordarContenido(clave, cuit);
            if (cuit)
                identidadPorArchivo.set(file.path, { cuit, email: "", via: "contenido" });
        };
        for (let i = 0; i < porContenido.length; i += DESCARGAS_EN_PARALELO) {
            await Promise.all(porContenido.slice(i, i + DESCARGAS_EN_PARALELO).map(leerContenido));
            await new Promise((r) => setImmediate(r));
        }
        // El registro de cada código, una vez por corrida (ver `indiceDelRegistro`).
        const registroPorCodigo = new Map();
        // La carpeta de firmados: ahí un recibo de sueldo que vuelve se marca como firmado.
        const carpetaDeFirmados = ((await resolverProposito("firmados").catch(() => null))?.carpeta || "").replace(/\/$/, "");
        for (const file of archivos) {
            const key = `${tenant._id}:${estadoDestino._id}:${file.path}`;
            const { cuit: cuitEncontrado, email: emailEncontrado, via: viaCuit } = identidadPorArchivo.get(file.path) || { cuit: "", email: "", via: null };
            /*
             * QUIÉN es, por los dos identificadores obligatorios de la nomenclatura.
             *
             * El CUIT primero, que es el fuerte. Si el archivo no lo trae —o lo trae y no hay ningún
             * candidato con ese CUIT, que es el caso de las 39 personas del padrón sin CUIL válido: su
             * archivo sale con el CUIT de nadie o sin CUIT— decide el EMAIL. Es el único dato que siempre
             * está, porque es obligatorio al registrarse.
             */
            let matches = [];
            let viaIdentidad = "nombre";
            if (cuitEncontrado) {
                matches = disponibles.filter((c) => c.cuit === cuitEncontrado);
                if (matches.length > 0)
                    viaIdentidad = "cuit";
            }
            if (matches.length === 0 && emailEncontrado) {
                matches = disponibles.filter((c) => c.email === emailEncontrado);
                if (matches.length > 0)
                    viaIdentidad = "email";
            }
            if (matches.length === 0 && !cuitEncontrado && !emailEncontrado) {
                // Ningún identificador (ni nombre ni contenido) → fallback al matching difuso de siempre.
                const nombreArchivoNormalizado = normalizarTexto(file.name.replace(/\.[^.]+$/, ""));
                matches = disponibles.filter((c) => c.palabras.length > 0 && c.palabras.every((p) => nombreArchivoNormalizado.includes(p)));
            }
            /*
              CUÁL de sus contratos, primero por el CÓDIGO del documento (20/10/2026). Un recibo de sueldo no
              trae fechas en el nombre; lo que lo ata a un contrato es su «ID-000123», registrado al generarlo.
              Con código y registro manda eso, aunque haya un solo candidato: un recibo viejo de otro contrato
              de la misma persona no puede mover el contrato nuevo. Sin registro (documentos de antes del
              código), se sigue como siempre, por las fechas.
            */
            const codigoArchivo = leerAnclas(file.name).codigo;
            if (codigoArchivo && matches.length > 0) {
                if (!registroPorCodigo.has(codigoArchivo))
                    registroPorCodigo.set(codigoArchivo, await DocumentoGenerado.findOne({ tenantId: tenant._id, codigo: codigoArchivo }).select("userProjectId contrato clase tipo archivo").lean());
                const reg = registroPorCodigo.get(codigoArchivo);
                /*
                  UN RECIBO DE SUELDO NO MUEVE EL CONTRATO (módulo Recibos de sueldo, 20/10/2026). Pasa por Outbox,
                  Pendbox y Firmados como el contrato, pero es otro trámite: si cayera acá, un recibo firmado
                  «avanzaría» el contrato al estado de esta carpeta. En la carpeta de firmados se marca el recibo.
                */
                if (reg?.clase === "recibo_sueldo") {
                    if (carpetaDeFirmados && ruta.replace(/\/$/, "") === carpetaDeFirmados && (await marcarReciboFirmado(tenant._id, codigoArchivo)))
                        console.log(`[ESTADO-DROPBOX-CRON] ${file.path}: recibo de sueldo ${codigoArchivo} firmado`);
                    logSiCambio(key, "recibo_sueldo", `[ESTADO-DROPBOX-CRON] ${file.path}: es un recibo de sueldo (${codigoArchivo}), no mueve el estado del contrato — se omite (destino: ${estadoDestino.name})`);
                    continue;
                }
                if (reg)
                    matches = matches.filter((m) => indiceDelRegistro(m.up, reg) === m.idx);
            }
            /*
              NI LA CONSTANCIA DE ARCA NI UN RECIBO MUEVEN EL CONTRATO (07/11/2026). Pasan por las mismas carpetas,
              pero son otro trámite: un recibo registrado como «Contrato» entre el 20 y el 24/10 llevó contratos a
              «Firma enviada» y «Disponible» sin que nadie les generara el contrato (ver `utils/circuitoContrato.ts`).
            */
            if (masAllaDeGenerar && !esDocumentoDelContrato(codigoArchivo ? registroPorCodigo.get(codigoArchivo) ?? null : null, file.name)) {
                logSiCambio(key, "no_es_el_contrato", `[ESTADO-DROPBOX-CRON] ${file.path}: no es el contrato ni el release (constancia o recibo), no mueve el estado — se omite (destino: ${estadoDestino.name})`);
                continue;
            }
            // Si no, una misma persona puede tener dos superpuestos, y ahí desempatan las fechas del nombre.
            if (matches.length > 1) {
                const fechasArchivo = extraerFechasDeNombre(file.name);
                if (fechasArchivo.length > 0) {
                    const porFecha = matches.filter((c) => (c.fechaAlta && fechasArchivo.includes(c.fechaAlta)) || (c.fechaBaja && fechasArchivo.includes(c.fechaBaja)));
                    if (porFecha.length > 0)
                        matches = porFecha;
                }
            }
            if (matches.length !== 1) {
                const identificado = cuitEncontrado ? `CUIT ${cuitEncontrado} vía ${viaCuit}` : emailEncontrado ? `email ${emailEncontrado}` : "";
                logSiCambio(key, matches.length === 0 ? "sin_candidato" : `ambiguo_${matches.length}`, `[ESTADO-DROPBOX-CRON] ${file.path}: ${matches.length === 0 ? "sin candidato" : `ambiguo (${matches.length} candidatos)`}${identificado ? ` (${identificado})` : ""} — se omite (destino: ${estadoDestino.name})`);
                continue;
            }
            const candidato = matches[0];
            // EL ALTA NO ES EL CONTRATO. La constancia de alta que este contrato mandó a firmar pasa por
            // Outbox, Pendbox y Firmados igual que el contrato, pero no lo mueve por esos pasos: los mueve
            // el contrato. (En la carpeta de altas sí cuenta: ahí es justamente lo que se espera.)
            if (!esCarpetaDeAlta && esElAltaEnviada(file.name, candidato.up.contracts[candidato.idx]?.altaConstancia?.enviadaComo)) {
                logSiCambio(key, "es_el_alta", `[ESTADO-DROPBOX-CRON] ${file.path}: es el alta temprana del contrato, no mueve su estado (${candidato.userId} [${candidato.idx}]) — se omite (destino: ${estadoDestino.name})`);
                continue;
            }
            /*
              ES LA PERSONA, PERO ¿ES ESTE CONTRATO? Identificar a la persona no alcanza: en las carpetas quedan
              para siempre archivos viejos que la nombran (contratos firmados de antes, recibos de sueldo) y,
              con un solo contrato suyo en estado anterior —el recién creado—, cualquiera de ellos lo
              "avanzaba". Así un recibo de julio pasó a «Disponible» un contrato aprobado el 1/10, que se fue de
              la bandeja de ARCA sin alta. El archivo tiene que ser posterior al contrato y, si trae fechas,
              tienen que ser las suyas (`archivoDeContrato`). El archivo descartado no se "consume": queda
              para el contrato que sí le corresponda, si lo hay.
            */
            const descarte = motivoParaDescartarArchivo({ modificadoEl: file.serverModified }, candidato, extraerFechasDeNombre(file.name));
            if (descarte) {
                logSiCambio(key, descarte, `[ESTADO-DROPBOX-CRON] ${file.path}: ${TEXTO_DESCARTE[descarte]} (${candidato.userId} [${candidato.idx}]) — se omite (destino: ${estadoDestino.name})`);
                continue;
            }
            disponibles = disponibles.filter((c) => c !== candidato);
            const resultado = await aplicarTransicion(candidato.up, candidato.idx, estadoDestino);
            if (!resultado.aplicada && resultado.motivo && resultado.motivo in TEXTO_NO_AVANZAR) {
                logSiCambio(key, resultado.motivo, `[ESTADO-DROPBOX-CRON] ${file.path}: el contrato ${TEXTO_NO_AVANZAR[resultado.motivo]}, no pasa a ${estadoDestino.name} (${candidato.userId} [${candidato.idx}])`);
            }
            if (resultado.aplicada) {
                lastWarned.delete(key);
                transicionesAplicadas++;
                console.log(`[ESTADO-DROPBOX-CRON] ${candidato.userId}: ${resultado.estadoAnteriorId} → ${estadoDestino.name} (archivo: ${file.name}, carpeta: ${ruta}, identificado por ${viaIdentidad === "cuit" ? `CUIT vía ${viaCuit}` : viaIdentidad})`);
            }
        }
    }
    return transicionesAplicadas;
}
