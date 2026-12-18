import { ImapFlow } from "imapflow";
import { Tenant } from "../models/Tenant.js";
import { decryptSecret } from "../utils/secretCrypto.js";
import { candidatosPorNombre, elMasLargo } from "../utils/coincidenciaDeNombre.js";
import { leerAnclas, mismoDocumento } from "../utils/anclasNombre.js";
import { resolverCarpetaPorProposito, resolverProposito } from "../utils/estadoCarpetas.js";
import { getTenantDropboxConfig, listFolder, moveEntry, uploadFileEstricto } from "./dropboxService.js";
import { adjuntosPdf, extraerAvisoFirmado, fechaDelAviso, rescatarFirmados, REMITENTE_FIRMADO, TERMINOS_BUSQUEDA_FIRMADO } from "./rescateFirmados.js";
import { FirmadoRescatado } from "../models/FirmadoRescatado.js";
import { User } from "../models/User.js";
import UserProject from "../models/UserProject.js";
import { Info } from "../models/Info.js";
import { fechaISO } from "../utils/contratoVigencia.js";
import { aplicarTransicion } from "./estadoTransicionAutomaticaService.js";
import { DocumentoGenerado } from "../models/DocumentoGenerado.js";
import { ReciboSueldoEnviado } from "../models/ReciboSueldoEnviado.js";
import { DropboxSignEnvio } from "../models/DropboxSignEnvio.js";
import { esDocumentoDelContrato, TEXTO_NO_AVANZAR } from "../utils/circuitoContrato.js";
import { marcarEnviado } from "./firmaVacacionesPedidos.js";
/**
 * Detección de "documento enviado a firmar" leyendo la casilla de correo.
 *
 * Dropbox Sign (en el plan actual) no avisa por API qué contratos ya se mandaron a firmar, pero sí
 * copia por mail a quien se ponga en CC. Por eso el instructivo de "Para Firmar" pide agregar la
 * casilla configurada acá en CC: ese mail es la ÚNICA señal de que el envío ocurrió.
 *
 * La casilla la usan personas, así que el job es de solo lectura sobre el correo: no marca nada como
 * leído ni mueve mensajes. Busca por asunto dentro de una ventana de días y lo que evita reprocesar
 * es que el PDF ya salió de Outbox.
 *
 * Qué hace por cada aviso encontrado:
 *  1. Lee del ASUNTO el nombre del documento ("Se inició el proceso de firma de <archivo>").
 *  2. De ese nombre saca quién es (CUIL o email) y de qué período habla (ver `leerAnclas`).
 *  3. Busca en "Outbox" EL archivo del aviso: el de nombre completo igual al título, aunque el
 *     título traiga algo agregado al final (ver `documentosDelAvisoEnOutbox`). Si no está, no hace
 *     nada: sin respaldo en Outbox el aviso no se puede atribuir a un documento propio.
 *  4. Si el documento ya no está en Outbox, no hace nada: ya se movió en una lectura anterior. Los
 *     avisos se repiten (cada lectura revisa 30 días), y Pendbox no se lista: ver `leerCasillaAhora`.
 *  5. Mueve ese PDF de Outbox a Pendbox —no se genera ningún archivo extra— y pasa el contrato al
 *     estado de Pendbox («Enviado a la firma») en el momento, sin esperar al escaneo de carpetas.
 *
 * El resto del circuito no pasa por acá: cuando Dropbox Sign deja el firmado en «Requested
 * signatures» («Firmados»), el escaneo de carpetas (`estadoDropboxCronService`) le pone el código
 * al firmado si no lo trae y saca el original de Pendbox, así «Enviado a la firma» muestra solo lo
 * que de verdad sigue esperando la firma (ver `utils/limpiezaPendbox.ts`).
 *
 * RESCATE DE FIRMADOS (23/10/2026): esa integración nativa se corta a veces. En la misma pasada se
 * leen también los avisos de «documento firmado» y, si el PDF no está en la carpeta de firmados, se
 * baja del adjunto del email y se sube (ver `rescateFirmados.ts`). Después se dispara el escaneo de
 * carpetas para que los estados avancen por el camino de siempre.
 */
/**
 * Términos con los que se le pide la búsqueda al servidor IMAP. Van sin acentos a propósito: el
 * SEARCH de IMAP es sensible al charset y "inició" puede fallar según el servidor. El filtro fino
 * lo hace igual `extraerArchivoDeAsunto` sobre cada asunto encontrado.
 */
const TERMINOS_BUSQUEDA = ["proceso de firma", "signature request"];
/** Ventana hacia atrás que se revisa en cada corrida. */
const DIAS_ATRAS = 30;
/** Tope de mensajes por corrida, para no barrer una bandeja enorme si la ventana trae de más. */
const MAX_MENSAJES = 300;
/** Tope de avisos de FIRMADO por corrida: los más nuevos primero, que son los que pueden faltar. */
const MAX_FIRMADOS = 400;
/** UIDs de avisos de firmado ya resueltos en esta vida del proceso, por tenant (la verdad sigue siendo la carpeta). */
const firmadosVerificados = new Map();
const verificadosDe = (tenantId) => {
    let s = firmadosVerificados.get(tenantId);
    if (!s)
        firmadosVerificados.set(tenantId, (s = new Set()));
    return s;
};
/** Asuntos que manda Dropbox Sign al iniciar el circuito de firma (ES/EN). */
const ASUNTO_ENVIO = [/se inici[oó] el proceso de firma de\s+(.+)$/i, /you (?:were|have been) added to a signature request[:\s]+(.+)$/i, /signature request(?:ed)? (?:from|for)[:\s]+(.+)$/i];
/** Nombre del documento tal como aparece en el asunto del aviso. "" si el asunto no es de envío. */
export function extraerArchivoDeAsunto(asunto) {
    const limpio = String(asunto || "")
        .replace(/^(re|rv|fwd?)\s*:\s*/gi, "")
        .trim();
    for (const re of ASUNTO_ENVIO) {
        const m = re.exec(limpio);
        if (m?.[1])
            return m[1].trim().replace(/\.pdf$/i, "");
    }
    return "";
}
/**
 * Los campos obligatorios de la nomenclatura que están dentro del nombre del archivo: CUIT, email,
 * documento y las fechas del período (ver `leerAnclas`). Dropbox Sign reemplaza algunos caracteres
 * del nombre original, así que se buscan esos datos sueltos en lugar de intentar reconstruir el
 * nombre completo. Por eso el "@" viaja escrito como `-ARROBA-`: es una palabra, y las letras
 * atraviesan esa transformación intactas.
 *
 * Se mantiene el nombre viejo de la función porque es como se la conoce en los comentarios de todo
 * el circuito; lo que cambió es que ahora lee también el email y las fechas, y que las expresiones
 * son las mismas que usa el escaneo de carpetas en vez de una copia.
 */
export const extraerIdentidadDeArchivo = leerAnclas;
/** Solo alfanumérico y en minúsculas: el asunto trae el nombre con caracteres ya transformados. */
const normalizarNombre = (v) => String(v || "")
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[^a-z0-9]/g, "");
/**
 * Ubica en Outbox el PDF al que se refiere el aviso. El nombre del asunto NO se puede comparar
 * carácter a carácter: Dropbox Sign reemplaza símbolos del original. Por eso se matchea por los
 * campos obligatorios de la nomenclatura —quién (CUIT o email) y de qué período—, que atraviesan esa
 * transformación intactos, y recién después por el nombre normalizado a solo alfanumérico. Si queda
 * más de un candidato, devuelve null: nunca adivina.
 *
 * EL CUIT SOLO NO ALCANZA, y era lo que se comparaba antes. Una persona con dos documentos en Outbox
 * —un contrato y su renovación, dos períodos distintos— daba dos candidatos con el mismo CUIT, y el
 * aviso se descartaba entero: el contrato se quedaba para siempre en "Para Firmar" pese a haberse
 * enviado. Las fechas son obligatorias en la nomenclatura justamente para desempatar esto.
 */
export function buscarEnOutbox(entries, archivo, ident) {
    // No se exige extensión: los documentos generados por el sistema quedan en Outbox SIN ".pdf"
    // (solo se descartan los JSON, que son los archivos de control del propio circuito).
    const pdfs = entries.filter((e) => e.tag === "file" && !/\.json$/i.test(e.name));
    const objetivo = normalizarNombre(archivo);
    // Alcanza con UNO de los dos identificadores. El email es el que siempre está: hay personas sin
    // CUIL, y sus archivos quedaban sin nada con que reconocerse.
    if (ident.cuit || ident.email) {
        const porAnclas = pdfs.filter((e) => mismoDocumento(ident, leerAnclas(e.name)));
        if (porAnclas.length === 1)
            return porAnclas[0];
        if (porAnclas.length > 1) {
            // Mismo CUIT y mismo período: es un contrato y su release, o dos copias del mismo documento.
            // Los campos obligatorios no los distinguen —el `{{tipo}}` no es obligatorio— así que decide
            // el nombre completo, que sí lo trae. Si tampoco alcanza, se prefiere no mover nada.
            const exacto = porAnclas.filter((e) => normalizarNombre(e.name) === objetivo);
            return exacto.length === 1 ? exacto[0] : null;
        }
        // Cero por anclas: puede ser un archivo viejo, de antes de que el período fuera obligatorio.
        // Se sigue al nombre en vez de rendirse acá.
    }
    const porNombre = pdfs.filter((e) => normalizarNombre(e.name) === objetivo);
    return porNombre.length === 1 ? porNombre[0] : null;
}
/**
 * EL documento del aviso en Outbox: el archivo cuyo nombre completo (sin la extensión) es el título.
 *
 * Coinciden TODOS los campos —proyecto, persona, tipo, contrato, período, CUIT, email y empresa—, no
 * solo la persona y el período: un alta, su contrato y su release comparten persona y período, y
 * mover «lo de esa persona» se llevó a Pendbox los tres por un aviso que nombraba solo el alta.
 *
 * Lo que el título tenga DESPUÉS del nombre no importa («…_Empresa-30717068374-Frame Firma
 * Digital»): el título de la solicitud es editable y Dropbox Sign o quien envía le agregan cosas.
 * Para que eso no confunda un nombre con otro más largo que lo contiene, después del nombre tiene que
 * venir un separador, no una letra o un número; y si igual quedan dos, gana el más largo.
 *
 * Primero se compara el texto tal cual. Solo si no aparece nada, normalizado a letras y números (por
 * si Dropbox Sign cambió algún símbolo), con la misma regla de «el título empieza con el nombre».
 */
export function documentosDelAvisoEnOutbox(entries, archivo, _ident) {
    const pdfs = entries.filter((e) => e.tag === "file" && !/\.json$/i.test(e.name));
    /*
      CON CÓDIGO («ID-000123»), EL CÓDIGO Y NADA MÁS. Es único por documento: no hace falta comparar el
      resto del nombre, y no se cae a la comparación por nombre si no aparece — un código que no está
      en la carpeta es un documento que no está, no uno que haya que adivinar por parecido.
    */
    const codigo = leerAnclas(archivo).codigo;
    if (codigo)
        return pdfs.filter((e) => leerAnclas(e.name).codigo === codigo).slice(0, 1);
    // Un título SIN código contra un archivo que ya lo tiene (se renombró con `codigosEnOutbox` después de
    // mandarlo a firmar): se compara el archivo sin su código, que es el nombre con el que se envió.
    // La regla vive en `utils/coincidenciaDeNombre.ts`, compartida con la limpieza de Pendbox.
    return elMasLargo(candidatosPorNombre(pdfs, archivo));
}
/**
 * El contrato del aviso: la persona (CUIL, si no email) y el período del nombre.
 *
 * Solo si queda UNO. Con dos contratos de la misma persona en el mismo período no se adivina: el
 * escaneo de carpetas lo va a resolver después con el nombre de cada archivo.
 */
async function contratoDelAviso(tenantId, ident) {
    if (ident.fechas.length === 0)
        return null;
    const cuit = String(ident.cuit || "").replace(/\D/g, "");
    const filtroPersona = cuit.length === 11 ? { "metadata.cuit": { $in: [cuit, `${cuit.slice(0, 2)}-${cuit.slice(2, 10)}-${cuit.slice(10)}`] } } : ident.email ? { email: new RegExp(`^${ident.email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") } : null;
    if (!filtroPersona)
        return null;
    const personas = await User.find({ tenantId, ...filtroPersona }).select("_id").lean();
    if (personas.length === 0)
        return null;
    const ups = await UserProject.find({ userId: { $in: personas.map((p) => p._id) } });
    const compacta = (v) => fechaISO(v).replace(/-/g, "");
    const candidatos = [];
    for (const up of ups) {
        (up.contracts || []).forEach((c, idx) => {
            const alta = compacta(c.fecha_alta_contrato);
            const baja = compacta(c.fecha_baja_contrato);
            if (alta && ident.fechas.includes(alta) && (!baja || ident.fechas.includes(baja)))
                candidatos.push({ up, idx });
        });
    }
    return candidatos.length === 1 ? candidatos[0] : null;
}
/**
 * El contrato de un documento con código: el que quedó registrado en `documentos_generados` al
 * generarlo. Se lo busca por sus fechas (no cambian) y, si no aparece, por la posición guardada.
 */
async function contratoDelCodigo(tenantId, codigo) {
    const doc = await DocumentoGenerado.findOne({ tenantId, codigo }).lean();
    if (!doc?.userProjectId)
        return null;
    const up = await UserProject.findById(doc.userProjectId);
    if (!up)
        return null;
    const c = doc.contrato || {};
    const contratos = up.contracts || [];
    const porFechas = contratos
        .map((x, idx) => ({ x, idx }))
        .filter(({ x }) => fechaISO(x.fecha_alta_contrato) === (c.alta || "") && fechaISO(x.fecha_baja_contrato) === (c.baja || "") && (!c.carga || String(x.fecha_carga ?? "") === c.carga));
    if (porFechas.length === 1)
        return { up, idx: porFechas[0].idx };
    if (typeof c.indice === "number" && contratos[c.indice] && contratos[c.indice].estadoContrato !== "ANULADO")
        return { up, idx: c.indice };
    return null;
}
/**
 * Pasa el contrato al estado de Pendbox («Enviado a la firma») EN EL MOMENTO.
 *
 * El estado destino es el que tiene configurada la carpeta Pendbox (Configuración → Documentos →
 * Dropbox): no se escribe el nombre a mano. `aplicarTransicion` solo avanza, nunca retrocede, así que
 * es seguro repetirlo en cada lectura. Devuelve el texto para el log.
 */
async function avanzarContratoDelAviso(tenantId, ident, archivo) {
    try {
        /*
          SÓLO EL CONTRATO O EL RELEASE (07/11/2026). El aviso de la constancia de ARCA traía el código del alta,
          que es un documento del contrato, y lo pasaba a «Firma enviada» sin que le hubieran generado nada.
          El archivo sí se mueve a Pendbox (es lo que se envió); el contrato no cambia.
        */
        const registro = ident.codigo ? await DocumentoGenerado.findOne({ tenantId, codigo: ident.codigo }).select("tipo clase archivo refId").lean() : null;
        // Una solicitud de vacaciones o un pedido (08/12/2026): pasa a «Firma enviada»; ningún contrato cambia.
        if (registro?.clase === "vacacion" || registro?.clase === "pedido" || registro?.clase === "compensatorio")
            return (await marcarEnviado(registro)) || " Es una vacación, un pedido o un compensatorio: el estado del contrato no cambia.";
        if (!esDocumentoDelContrato(registro, archivo))
            return " No es el contrato ni el release (es una constancia o un recibo): el estado del contrato no cambia.";
        const { estado } = await resolverProposito("pendbox");
        const destino = estado ? await Info.findOne({ type: "estado-empleado", name: estado }) : null;
        if (!destino)
            return " No hay un estado con la carpeta Pendbox configurada: el estado no cambió.";
        // Con código, el contrato es el que quedó registrado al generar el documento; sin código, se deduce.
        const contrato = ident.codigo ? await contratoDelCodigo(tenantId, ident.codigo) : await contratoDelAviso(tenantId, ident);
        if (ident.codigo && !contrato)
            return ` El código ${ident.codigo} no tiene un contrato registrado: el estado no cambió.`;
        if (!contrato)
            return " No se pudo identificar un único contrato de esa persona y período: el estado no cambió.";
        const r = await aplicarTransicion(contrato.up, contrato.idx, destino);
        if (r.motivo && r.motivo in TEXTO_NO_AVANZAR)
            return ` El contrato ${TEXTO_NO_AVANZAR[r.motivo]}: no pasa a «${destino.name}».`;
        return r.aplicada ? ` El contrato pasó a «${destino.name}».` : r.motivo === "ya_estaba" ? ` El contrato ya estaba en «${destino.name}».` : "";
    }
    catch (e) {
        return ` No se pudo cambiar el estado: ${e?.message || e}`;
    }
}
/**
 * ¿Ese documento ya está en Pendbox? Se compara por nombre normalizado y, si no, por los campos
 * obligatorios de la nomenclatura: el archivo real suele tener un nombre distinto al del asunto
 * (Dropbox Sign transforma símbolos y el título de la solicitud es editable), así que el nombre solo
 * no alcanza para reconocerlo.
 *
 * ACÁ EL CUIT SOLO ERA UN FALSO POSITIVO. La condición era "hay algún archivo en Pendbox cuyo nombre
 * contenga este CUIT", y con eso el SEGUNDO documento de una persona nunca se movía: el aviso de la
 * renovación se daba por duplicado porque el contrato anterior ya estaba ahí. Se descartaba en
 * silencio y quedaba registrado como "ya estaba" — la peor forma de perder un envío, porque el log
 * dice que todo salió bien.
 */
export function yaEstaEnPendbox(entries, archivo, _ident) {
    // La MISMA regla que para encontrarlo en Outbox: el nombre completo. Por persona y período, el
    // contrato ya enviado hacía pasar por «duplicado» el aviso de su alta, que nunca se movía.
    return documentosDelAvisoEnOutbox(entries.map((e) => ({ ...e, path: "" })), archivo).length > 0;
}
/**
 * Por qué falló el IMAP, en palabras que sirvan para arreglarlo.
 *
 * `imapflow` tira SIEMPRE «Command failed» cuando el servidor contesta NO/BAD: el motivo real viene
 * aparte, en `responseText` (lo que dijo el servidor) y `authenticationFailed`. Mostrando solo el
 * `message`, la pantalla decía «Command failed» igual para una contraseña rechazada que para
 * cualquier otra cosa, y no había por dónde empezar.
 *
 * El caso que más pasa tiene nombre propio: Gmail no acepta la contraseña de la cuenta por IMAP,
 * pide una «contraseña de aplicación». No se manda nunca `executedCommand`: en un LOGIN lleva la
 * contraseña.
 */
export function motivoFalloImap(e) {
    const texto = String(e?.responseText || "").trim();
    const codigo = String(e?.serverResponseCode || "").trim();
    const credenciales = e?.authenticationFailed === true || /AUTHENTICATIONFAILED|Invalid credentials|Web login required|Application-specific password/i.test(`${codigo} ${texto}`);
    if (credenciales) {
        return `El servidor rechazó el usuario o la contraseña${texto ? ` («${texto}»)` : ""}. Con Gmail no sirve la contraseña de la cuenta: hay que crear una «contraseña de aplicación» (Cuenta de Google → Seguridad → Verificación en 2 pasos → Contraseñas de aplicaciones) y pegar esa, de 16 letras, en «Contraseña de la casilla». También tiene que estar habilitado IMAP en la configuración de Gmail.`;
    }
    const base = String(e?.message || e || "error desconocido");
    return texto ? `${base}: ${codigo ? `[${codigo}] ` : ""}${texto}` : base;
}
/**
 * Lee la casilla del tenant y archiva en Pendbox un JSON por cada aviso de envío a firmar.
 * `soloPrueba` conecta y cuenta los avisos sin escribir nada (para el botón "Probar" de la config).
 */
/**
 * UNA LECTURA A LA VEZ POR TENANT. Hay dos disparadores —el sondeo y el botón «Leer ahora»— y dos
 * lecturas en paralelo listarían
 * Outbox al mismo tiempo e intentarían mover el mismo PDF dos veces. Se encolan: cada una espera a
 * que termine la anterior.
 */
const lecturasEnCurso = new Map();
export function leerCasillaDropboxSign(tenantId, soloPrueba = false) {
    const anterior = lecturasEnCurso.get(tenantId) || Promise.resolve();
    const esta = anterior.catch(() => { }).then(() => leerCasillaAhora(tenantId, soloPrueba));
    lecturasEnCurso.set(tenantId, esta);
    esta.finally(() => {
        if (lecturasEnCurso.get(tenantId) === esta)
            lecturasEnCurso.delete(tenantId);
    }).catch(() => { });
    return esta;
}
/**
 * El documento generado del tenant cuyo nombre empieza con `prefijo`, si es UNO solo (si no, null).
 * Para el aviso de firmado con el código cortado en el asunto (ver `rescatarFirmados`).
 *
 * DOS CASOS REALES DEL 31/10/2026 (recibos de sueldo de setiembre, «…_ID-0.pdf»):
 *  · el generado empezaba distinto que el título del envío («426_426-LN+_…» contra «426_LN+_…»): si
 *    por el comienzo no hay ninguno, se busca el resto del título sin su primer tramo (lleva el CUIL y
 *    el período, así que no se confunde con otro);
 *  · el recibo se había generado dos veces con el mismo nombre (ID-000450 e ID-000512) y sólo uno salió
 *    a la firma: entre varios, gana el único que figura como enviado (recibo enviado o envío del bot).
 */
export const documentoPorPrefijo = (tenantId) => async (prefijo) => {
    const p = String(prefijo || "").trim();
    if (p.length < 20)
        return null;
    const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const buscar = (re) => DocumentoGenerado.find({ tenantId, archivo: re }).select("codigo archivo").limit(10).lean();
    let docs = await buscar(new RegExp(`^${escapar(p)}`));
    const cuerpo = p.replace(/^[^_]+_/, "");
    if (docs.length === 0 && cuerpo !== p && cuerpo.length >= 20)
        docs = await buscar(new RegExp(escapar(cuerpo)));
    if (docs.length > 1) {
        const codigos = docs.map((d) => String(d.codigo));
        const [recibos, envios] = await Promise.all([
            ReciboSueldoEnviado.find({ tenantId, codigo: { $in: codigos } }).select("codigo").lean(),
            DropboxSignEnvio.find({ tenantId, codigo: { $in: codigos }, estado: "enviado" }).select("codigo").lean(),
        ]);
        const enviados = new Set([...recibos, ...envios].map((x) => String(x.codigo)));
        docs = docs.filter((d) => enviados.has(String(d.codigo)));
    }
    return docs.length === 1 ? { codigo: String(docs[0].codigo), archivo: String(docs[0].archivo) } : null;
};
/** Arma el cliente IMAP de la casilla configurada. */
export function clienteImap(cfg, extra = {}) {
    return new ImapFlow({
        host: String(cfg.imapHost),
        port: Number(cfg.imapPort) || 993,
        secure: cfg.imapSecure !== false,
        auth: { user: String(cfg.imapUser || cfg.email), pass: decryptSecret(cfg.imapPasswordEnc) },
        logger: false,
        ...extra,
    });
}
async function leerCasillaAhora(tenantId, soloPrueba = false) {
    // Sin el historial de lecturas: es lo que más pesa del tenant y acá no se usa.
    const tenant = await Tenant.findById(tenantId).select("-integrations.dropboxSign.lastCheckHistorial").lean();
    const cfg = tenant?.integrations?.dropboxSign || {};
    const vacio = { avisos: 0, movidos: 0, duplicados: 0, sinArchivoEnOutbox: 0, avisosFirmado: 0, firmadosYaEstaban: 0, rescatados: 0, sinAdjunto: 0, faltanRescatar: 0, logs: [] };
    if (!cfg.email || !cfg.imapHost || !cfg.imapPasswordEnc) {
        return { ok: false, detalle: "La casilla no está configurada (faltan correo, servidor o contraseña).", ...vacio };
    }
    if (!soloPrueba && !cfg.enabled) {
        return { ok: false, detalle: "La lectura automática está desactivada.", ...vacio };
    }
    const dropboxCfg = getTenantDropboxConfig(tenant);
    const pendbox = await resolverCarpetaPorProposito("pendbox");
    const outbox = await resolverCarpetaPorProposito("outbox");
    const client = clienteImap(cfg);
    // Sin este listener, un corte de la conexión (Gmail cierra sockets ociosos) emite un `error` que
    // nadie escucha, y en Node eso es una excepción no manejada que tumba el proceso entero.
    client.on("error", (e) => console.warn("[DROPBOX-SIGN-MAIL] Error de la conexión IMAP:", motivoFalloImap(e)));
    let avisos = 0;
    let movidos = 0;
    let duplicados = 0;
    let sinArchivoEnOutbox = 0;
    const errores = [];
    const logs = [];
    /** Lo que dio el rescate de firmados de esta pasada (null si está apagado). */
    let rescate = null;
    const rescatar = cfg.rescatarFirmados !== false;
    /*
      SOLO SE LISTA OUTBOX, NO PENDBOX.
  
      Pendbox acumula todo lo enviado (cientos de archivos) y se listaba ENTERO en cada lectura para
      preguntar, por cada aviso de los últimos 30 días, si ya estaba ahí: un recorrido síncrono de
      avisos × archivos que dejaba al servidor sin atender requests (un /health tardó 27 s). No hace
      falta: si el documento está en Outbox se mueve; si no está, ya se movió antes o no es de la
      plataforma, y en los dos casos no hay nada que hacer. Un aviso repetido en la misma corrida cae
      en el segundo caso porque el PDF ya salió de `enOutbox`.
    */
    let enOutbox = [];
    if (!soloPrueba && dropboxCfg) {
        try {
            if (outbox)
                enOutbox = ((await listFolder(tenantId, dropboxCfg, outbox, true)).entries || []);
        }
        catch (e) {
            return { ok: false, detalle: `No se pudieron leer las carpetas de Dropbox: ${e?.message || e}`, ...vacio };
        }
    }
    try {
        await client.connect();
        const lock = await client.getMailboxLock("INBOX");
        try {
            // La búsqueda es por ASUNTO dentro de una ventana de días, NO por "no leído": esta casilla la
            // usan personas, y si alguien abre el aviso antes que el job, el flag \Seen lo haría invisible
            // para siempre. Lo que evita reprocesar es que el PDF ya salió de Outbox, y por eso tampoco
            // se tocan los flags del mensaje: la bandeja queda tal como la dejó su dueño.
            const desde = new Date(Date.now() - DIAS_ATRAS * 24 * 60 * 60 * 1000);
            const encontrados = new Set();
            for (const termino of TERMINOS_BUSQUEDA) {
                const r = await client.search({ subject: termino, since: desde }, { uid: true });
                for (const u of r || [])
                    encontrados.add(u);
            }
            // El tope se queda con los MÁS NUEVOS (son los que todavía tienen el PDF en Outbox); después se
            // recorren de más viejo a más nuevo: si un documento tiene varios avisos, gana el primero. Hasta
            // el 25/10/2026 el tope cortaba por el otro lado y con 356 avisos en 30 días los 56 más nuevos
            // (los envíos del día) nunca se leían: «300 leídos · 0 movidos» con Outbox lleno.
            const uids = [...encontrados].sort((a, b) => b - a).slice(0, MAX_MENSAJES).sort((a, b) => a - b);
            // Los asuntos de TODOS los mensajes en un solo FETCH, no uno por mensaje: eran cientos de idas y
            // vueltas a Gmail por lectura, y ahora hay una lectura por cada mail que entra.
            const asuntos = new Map();
            if (uids.length > 0) {
                for await (const m of client.fetch(uids.join(","), { envelope: true }, { uid: true }))
                    asuntos.set(Number(m.uid), m?.envelope?.subject || "");
            }
            for (const [n, uid] of uids.entries()) {
                // Cada 20 avisos se le devuelve el hilo a Node: mientras esto corre, el servidor sigue
                // atendiendo requests en vez de esperar a que termine la lectura entera.
                if (n > 0 && n % 20 === 0)
                    await new Promise((r) => setImmediate(r));
                const asunto = asuntos.get(uid) || "";
                const archivo = extraerArchivoDeAsunto(asunto);
                if (!archivo) {
                    // Vino del SEARCH pero no es un aviso de envío (p. ej. "Fulano firmó...", resumen diario).
                    logs.push({ resultado: "ignorado", asunto, detalle: "El asunto no es un aviso de envío a firmar." });
                    continue;
                }
                avisos++;
                if (soloPrueba)
                    continue;
                if (!dropboxCfg || !pendbox) {
                    errores.push("Dropbox no está conectado o falta la carpeta Pendbox");
                    logs.push({ resultado: "error", asunto, archivo, detalle: "Dropbox no está conectado o falta la carpeta Pendbox." });
                    continue;
                }
                // Fuera del try para que el log de error también pueda informar de qué persona se trataba.
                const ident = extraerIdentidadDeArchivo(archivo);
                try {
                    // No está en Outbox: ya se movió en una lectura anterior (o en esta, por un aviso repetido),
                    // o no es de un documento de la plataforma. No se hace nada, ni se carga ningún contrato: es
                    // la situación de casi todos los avisos de la ventana de 30 días, en CADA lectura.
                    const sobre = documentosDelAvisoEnOutbox(enOutbox, archivo, ident);
                    if (sobre.length === 0) {
                        sinArchivoEnOutbox++;
                        logs.push({ resultado: "sin-archivo", asunto, archivo, cuit: ident.cuit, documento: ident.documento, detalle: `No está en Outbox: ya se movió a Pendbox antes, o no es de un documento de la plataforma.` });
                        continue;
                    }
                    // El archivo del aviso pasa de Outbox a Pendbox. Los listados en memoria se actualizan para
                    // que un aviso repetido de esta misma corrida caiga en el chequeo de duplicado sin volver a
                    // pedirle las carpetas a Dropbox.
                    for (const pdf of sobre) {
                        const destinoPdf = `${pendbox.replace(/\/$/, "")}/${pdf.name}`;
                        await moveEntry(tenantId, dropboxCfg, pdf.path, destinoPdf);
                        movidos++;
                        enOutbox = enOutbox.filter((e) => e.path !== pdf.path);
                    }
                    const estado = await avanzarContratoDelAviso(tenantId, ident, archivo);
                    logs.push({
                        resultado: "archivado",
                        asunto,
                        archivo: sobre.map((p) => p.name).join(" · "),
                        cuit: ident.cuit,
                        documento: ident.documento,
                        detalle: `${sobre.length === 1 ? "El PDF se movió" : `Se movieron ${sobre.length} PDF`} de Outbox a Pendbox.${estado}`,
                    });
                }
                catch (e) {
                    errores.push(`${archivo}: ${e?.message || e}`);
                    logs.push({ resultado: "error", asunto, archivo, cuit: ident?.cuit, documento: ident?.documento, detalle: String(e?.message || e) });
                }
            }
            /*
              LOS FIRMADOS: misma conexión y mismo lock. Se buscan por remitente (Dropbox Sign) y asunto, los
              más nuevos primero, con la estructura del mensaje para saber si traen el PDF adjunto. La carpeta
              de firmados se lista UNA vez y sólo si hay avisos; los adjuntos se bajan sólo para los que faltan.
            */
            if (rescatar) {
                const uidsFirmado = new Set();
                for (const termino of TERMINOS_BUSQUEDA_FIRMADO) {
                    const r = await client.search({ from: REMITENTE_FIRMADO, subject: termino, since: desde }, { uid: true });
                    for (const u of r || [])
                        uidsFirmado.add(u);
                }
                const lista = [...uidsFirmado].sort((a, b) => b - a).slice(0, MAX_FIRMADOS);
                const avisosFirmado = [];
                if (lista.length > 0) {
                    for await (const m of client.fetch(lista.join(","), { envelope: true, bodyStructure: true, internalDate: true }, { uid: true })) {
                        const asunto = String(m?.envelope?.subject || "");
                        const aviso = extraerAvisoFirmado(asunto);
                        if (!aviso)
                            continue;
                        avisosFirmado.push({ uid: Number(m.uid), asunto, titulo: aviso.archivo, quien: aviso.quien, adjuntos: adjuntosPdf(m.bodyStructure), fecha: fechaDelAviso(m) });
                    }
                }
                if (avisosFirmado.length > 0) {
                    const carpetaFirmados = await resolverCarpetaPorProposito("firmados");
                    if (!dropboxCfg || !carpetaFirmados) {
                        if (!soloPrueba) {
                            errores.push("Dropbox no está conectado o falta la carpeta de firmados");
                            logs.push({ resultado: "error", detalle: `Hay ${avisosFirmado.length} aviso(s) de documento firmado, pero Dropbox no está conectado o no hay carpeta con propósito «firmados»: no se puede verificar ni rescatar.` });
                        }
                    }
                    else {
                        let enFirmados = [];
                        try {
                            enFirmados = ((await listFolder(tenantId, dropboxCfg, carpetaFirmados, true)).entries || []).filter((e) => e.tag === "file").map((e) => ({ name: e.name, path: e.path }));
                        }
                        catch (e) {
                            errores.push(`No se pudo listar la carpeta de firmados: ${e?.message || e}`);
                            logs.push({ resultado: "error", detalle: `No se pudo listar la carpeta de firmados: ${e?.message || e}` });
                            enFirmados = [];
                        }
                        if (errores.length === 0 || enFirmados.length > 0) {
                            rescate = await rescatarFirmados(avisosFirmado, {
                                carpetaFirmados,
                                carpetaSinCodigo: pendbox || undefined,
                                enFirmados,
                                soloPrueba,
                                existeDocumento: async (codigo) => !!(await DocumentoGenerado.exists({ tenantId, codigo })),
                                documentoPorPrefijo: documentoPorPrefijo(tenantId),
                                descargar: async (uid, adjunto) => {
                                    const r = await client.downloadMany(String(uid), [adjunto.part], { uid: true });
                                    const contenido = r?.[adjunto.part]?.content;
                                    if (!contenido)
                                        throw new Error("No se pudo bajar el adjunto del mensaje.");
                                    return Buffer.from(contenido);
                                },
                                subir: async (path, buffer) => {
                                    await uploadFileEstricto(tenantId, dropboxCfg, path, buffer);
                                },
                                verificados: verificadosDe(tenantId),
                                cederHilo: () => new Promise((r) => setImmediate(r)),
                            });
                            for (const l of rescate.logs)
                                logs.push(l);
                            for (const e of rescate.errores)
                                errores.push(e);
                            // EL REGISTRO PERMANENTE: una fila por PDF que entró por este camino (ver `models/FirmadoRescatado.ts`).
                            for (const l of rescate.logs) {
                                if (l.resultado !== "firmado-rescatado" || !l.rescate)
                                    continue;
                                const d = l.rescate;
                                await FirmadoRescatado.updateOne({ tenantId, archivo: l.archivo }, { $set: { codigo: d.codigo, path: d.path, carpeta: d.carpeta, titulo: d.titulo, asunto: l.asunto, firmante: d.quien, cuit: l.cuit || "", uid: d.uid, bytes: d.bytes, rescatadoEl: new Date() }, $inc: { veces: 1 }, $setOnInsert: { tenantId } }, { upsert: true }).catch((e) => console.warn("[DROPBOX-SIGN-MAIL] No se pudo registrar el rescate:", e?.message || e));
                            }
                        }
                    }
                }
            }
        }
        finally {
            lock.release();
        }
    }
    catch (e) {
        console.warn("[DROPBOX-SIGN-MAIL] Falló la casilla:", motivoFalloImap(e));
        return { ok: false, detalle: `No se pudo leer la casilla: ${motivoFalloImap(e)}`, avisos, movidos, duplicados, sinArchivoEnOutbox, avisosFirmado: rescate?.avisos || 0, firmadosYaEstaban: rescate?.yaEstaban || 0, rescatados: rescate?.rescatados || 0, sinAdjunto: rescate?.sinAdjunto || 0, faltanRescatar: rescate?.faltan || 0, logs };
    }
    finally {
        // SIEMPRE se cierra, también si la lectura falló a mitad de camino: antes el error salteaba el
        // `logout` y la conexión con Gmail quedaba abierta, acumulándose de a una por lectura fallida.
        await client.logout().catch(() => client.close());
    }
    const avisosFirmado = rescate?.avisos || 0;
    const firmadosYaEstaban = rescate?.yaEstaban || 0;
    const rescatados = rescate?.rescatados || 0;
    const sinAdjunto = rescate?.sinAdjunto || 0;
    const faltanRescatar = rescate?.faltan || 0;
    const detalle = soloPrueba
        ? `Conexión OK. ${avisos} aviso(s) de envío y ${avisosFirmado} de documento firmado en los últimos ${DIAS_ATRAS} días${rescatar ? ` (${firmadosYaEstaban} ya están en la carpeta de firmados${faltanRescatar ? `, ${faltanRescatar} faltan y se rescatarían` : ""})` : " (rescate de firmados apagado)"}.`
        : [
            `${avisos} aviso(s) leídos`,
            `${movidos} PDF movido(s) de Outbox a Pendbox`,
            duplicados ? `${duplicados} ya estaban en Pendbox` : "",
            sinArchivoEnOutbox ? `${sinArchivoEnOutbox} sin PDF en Outbox` : "",
            rescatar ? `${avisosFirmado} aviso(s) de firmado (${firmadosYaEstaban} ya en la carpeta)` : "",
            rescatados ? `${rescatados} firmado(s) rescatado(s) del email` : "",
            sinAdjunto ? `${sinAdjunto} firmado(s) sin adjunto` : "",
            rescate?.sinCodigo ? `${rescate.sinCodigo} firmado(s) sin código subido(s) igual a Pendbox` : "",
        ]
            .filter(Boolean)
            .join(" · ") + (errores.length ? ` · ${errores.length} con error: ${errores.slice(0, 3).join(" | ")}` : "");
    // Tras un rescate, el escaneo de carpetas avanza los contratos a Firmados y limpia Pendbox por el camino de siempre.
    if (rescatados > 0) {
        import("./estadoDropboxCronService.js")
            .then(({ escanearTenantAhora }) => escanearTenantAhora(tenantId))
            .catch((e) => console.warn("[DROPBOX-SIGN-MAIL] No se pudo disparar el escaneo tras el rescate:", e?.message || e));
    }
    return { ok: errores.length === 0, detalle, avisos, movidos, duplicados, sinArchivoEnOutbox, avisosFirmado, firmadosYaEstaban, rescatados, sinAdjunto, faltanRescatar, logs };
}
/**
 * Update de Mongo que deja registrada una lectura. La corrida se suma al historial solo si encontró
 * algo o si falló: hay una lectura cada 2 minutos, y guardar las vacías llenaría el documento
 * del tenant sin aportar nada. Se conservan las últimas 50, de la más reciente a la más vieja.
 */
/** Lo que vale guardar de una lectura: lo que se movió y lo que falló. Lo demás se repite en cada una. */
const LINEAS_QUE_SE_GUARDAN = new Set(["archivado", "error", "firmado-rescatado", "firmado-sin-adjunto", "firmado-sin-codigo"]);
export function registrarLectura(r) {
    const update = {
        $set: {
            "integrations.dropboxSign.lastCheckAt": new Date(),
            "integrations.dropboxSign.lastCheckOk": r.ok,
            "integrations.dropboxSign.lastCheckDetalle": r.detalle,
            ...(r.rescatados > 0 ? { "integrations.dropboxSign.ultimoRescate": { at: new Date(), archivos: r.rescatados } } : {}),
        },
    };
    /*
      SOLO LECTURAS CON NOVEDADES. Antes se guardaba cada lectura con un log de TODOS los avisos de la
      ventana de 30 días —los mismos, repetidos—, y con una lectura por cada mail que entra eso inflaba
      el documento del tenant, que se lee en muchas pantallas. Ahora: una lectura entra al historial si
      movió algo o falló, y solo con esas líneas.
    */
    const lineas = r.logs.filter((l) => LINEAS_QUE_SE_GUARDAN.has(l.resultado));
    if (lineas.length > 0 || !r.ok) {
        update.$push = {
            "integrations.dropboxSign.lastCheckHistorial": {
                $each: [{ at: new Date(), ok: r.ok, detalle: r.detalle, logs: lineas }],
                $position: 0,
                $slice: 30,
            },
        };
    }
    return update;
}
/** Lee la casilla de un tenant y deja registrado el resultado. */
async function leerYRegistrar(tenantId) {
    try {
        const r = await leerCasillaDropboxSign(tenantId);
        await Tenant.updateOne({ _id: tenantId }, registrarLectura(r));
    }
    catch (e) {
        console.error(`[DROPBOX-SIGN-MAIL] tenant ${tenantId}:`, e?.message || e);
    }
}
/*
  SONDEO PERIÓDICO, SIN VIGILANCIA POR IDLE.

  Del 06/10/2026 10:41 al de la tarde hubo una vigilancia por IDLE: una conexión fija con Gmail que
  disparaba una lectura completa por CADA mail que entraba a la casilla. Con ella el servidor se
  bloqueaba de a 20–55 segundos (un /health tardaba eso en abrir el TLS) y con la lectura apagada
  volvía a responder. Se sacó: se lee cada `TICK_MS`, una lectura a la vez, y si la anterior no
  terminó la siguiente se saltea en vez de encolarse.
*/
let sondeoEnCurso = false;
/** Corre la lectura para todos los tenants que la tengan activada. */
export async function leerCasillasDeTodosLosTenants() {
    if (sondeoEnCurso) {
        console.warn("[DROPBOX-SIGN-MAIL] La lectura anterior todavía no terminó: se saltea esta vuelta.");
        return;
    }
    sondeoEnCurso = true;
    try {
        const tenants = await Tenant.find({ "integrations.dropboxSign.enabled": true }).select("_id").lean();
        for (const t of tenants)
            await leerYRegistrar(String(t._id));
    }
    finally {
        sondeoEnCurso = false;
    }
}
/** Cada cuánto se revisa la casilla: lo que tarda, como mucho, un envío en pasar a «Enviado a la firma». */
const TICK_MS = 2 * 60 * 1000;
/** Arranca la lectura periódica de la casilla (lo llama server.ts al levantar). */
export const initDropboxSignMailScheduler = () => {
    console.log("[DROPBOX-SIGN-MAIL] Initializing scheduler...");
    setTimeout(() => {
        leerCasillasDeTodosLosTenants().catch((err) => console.error("[DROPBOX-SIGN-MAIL] Initial tick error:", err));
    }, 60 * 1000);
    setInterval(() => {
        leerCasillasDeTodosLosTenants().catch((err) => console.error("[DROPBOX-SIGN-MAIL] Interval tick error:", err));
    }, TICK_MS);
};
