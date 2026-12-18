import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowUpRightFromSquare, faCircleInfo, faDownload, faFilePdf, faFileZipper, faFolderOpen, faPen, faRotateRight, faSpinner, faTrash, faTriangleExclamation, faPaperPlane, faListCheck, faEdit, faBullhorn } from "@fortawesome/free-solid-svg-icons";
import { dropboxAPI, DropboxEntry } from "../../api/dropbox";
import { dropboxSignBotAPI } from "../../api/dropboxSign";
import { firmaDigitalAPI } from "../../api/firmaDigital";
import { estadosFirmaAPI } from "../../api/estadosFirma";
import type { EntidadFlujo } from "../../config/flujoFirma";
import { useBotFirma, PanelBotFirma, BadgeFirma, InstructivoParaFirmar, ordenDeFirma } from "./FirmaBotParaFirmar";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { EmptyState } from "../ui/EmptyState";
import { Modal } from "../ui/Modal";
import { sweetAlert } from "../../utils/sweetAlert";
import { CLASE_SALIENDO, estiloDeSalida, useSalidaDeFilas } from "../ui/salidaDeFilas";
import { BotonOrden, useOrdenTabla } from "../ui/OrdenTabla";
import { TablaConEncabezadoFijo } from "../ui/TablaConEncabezadoFijo";
import { CLASE_BARRA_FIJA, ENCIMA_DE_LA_BARRA, useBarraFija } from "../ui/BarraFija";
import { Paginador, usePaginado } from "../ui/PaginadoDeTabla";
import { SearchAndFilters, type RadioFilter } from "../ui/SearchAndFilters";
import type { Orden } from "../ui/OrdenTabla";
import type { InfoItem } from "../../api/info";
import type { ContratoFrameItem } from "../../api/contratosFrame";
import type { Release } from "../../api/release";
import { isContractVigente } from "../team/ContractCard";
import { usersAPI } from "../../api/users";
import { CeldaColaborador, CeldasDelPadron, EncabezadosDelPadron, accesoresDelPadron, traerContratosDelPadron, useDatosDelPadron, useTiposDeContrato, type FilaPadron } from "./ContractBulkTabs";
import { busquedaDePersona, busquedasDelArchivo, clavesDelArchivo, esCodigoDeContrato, contratoDelPeriodo, esDeLaPersona, indiceDeContratos, indiceDePersonas, periodoDelArchivo, type ContratoDelArchivo } from "./contratoDelArchivo";
import { cachedFetch } from "../../utils/refCache";
import { esClicDeLaFila, useEditarContratoEnModal, useVerContratoEnModal } from "./editarContratoEnModal";

/*
  ENVIADO A LA FIRMA Y FIRMADOS NO TARDAN EN APARECER (13/12/2026, pedido del usuario: «paginar firmados y enviado a la
  firma para que no tarde tanto en la carga»). Eran dos esperas:

  1. La de Dropbox: la carpeta se lee entera cada vez que se abre la bandeja (Requested signatures pasa los 2000
     archivos). Pero el menú ya la lee para poner los números (`contarCarpetasDropbox`), así que esa lectura se guarda
     acá y la bandeja la muestra al instante mientras vuelve a leer Dropbox por detrás (el botón de recargar gira).
     Lo guardado vive mientras la pestaña del navegador esté abierta; al recargar la página se lee de nuevo.
  2. La del navegador: se dibujaban todas las filas juntas. Ahora van de a `FILAS_POR_PAGINA_DROPBOX`, con el mismo
     paginado que Contratación | Todos. El buscador, el orden, «seleccionar todos», el ZIP, el borrado masivo y el
     Excel siguen trabajando sobre la carpeta entera, no sobre la página.
*/
const FILAS_POR_PAGINA_DROPBOX = 50;
/*
  LAS COLUMNAS DE CONTRATOS EN LAS BANDEJAS DE FIRMA (13/12/2026, pedido del usuario: «que Para firmar, Enviado a la firma
  y Firmados tengan las mismas columnas que Contratos, pero que las acciones sean Editar, Descargar, Eliminar. Para que
  todo tenga la misma UX/UI»). Cada fila sigue siendo un archivo de la carpeta, pero se dibuja con las columnas de
  Contratación | Todos (`CeldasDelPadron`) del contrato al que pertenece (`contratoDelArchivo`); en «Documentos» va el
  archivo mismo, con su fecha en la carpeta y su peso. El buscador y el orden van como en Todos, con el orden adentro
  de «Filtros». Tocar la fila abre el resumen del contrato.

  Acciones: «Editar» es el lápiz de Todos (edita el contrato); en un archivo sin contrato (recibos de sueldo, documentos
  que no se pudieron relacionar) renombra el archivo. «Descargar» y «Eliminar», sobre el archivo, como antes.

  Sólo en Contratación (`padron`): Vacaciones y Pedidos usan esta misma bandeja con sus archivos, que no tienen contrato,
  y siguen con la tabla de archivos.
*/
export interface DatosDelPadronParaBandeja {
  allEstados: InfoItem[];
  contratoFrames: ContratoFrameItem[];
  releases?: Release[];
}
const SIN_ESTADOS: InfoItem[] = [];
const SIN_PLANTILLAS: ContratoFrameItem[] = [];
const SIN_CONTRATOS: FilaPadron[] = [];
const SIN_BUSQUEDAS: string[] = [];
/** El orden de siempre: lo último que entró a la carpeta, arriba. */
const ORDEN_DE_LA_CARPETA: Orden = { columna: "fecha", direccion: "desc" };
const OPCIONES_ORDEN_CARPETA: { valor: string; texto: string; orden: Orden }[] = [
  { valor: "", texto: "Llegada a la carpeta, lo último primero", orden: ORDEN_DE_LA_CARPETA },
  { valor: "fecha_asc", texto: "Llegada a la carpeta, lo primero primero", orden: { columna: "fecha", direccion: "asc" } },
  { valor: "solicitud_desc", texto: "Fecha Solicitud de mayor a menor", orden: { columna: "fechaCarga", direccion: "desc" } },
  { valor: "alta_desc", texto: "Fecha Alta de mayor a menor", orden: { columna: "altaBaja", direccion: "desc" } },
];
function filtroOrdenCarpeta(orden: Orden | null, setOrden: (o: Orden) => void): RadioFilter {
  const elegida = OPCIONES_ORDEN_CARPETA.find((o) => orden && o.orden.columna === orden.columna && o.orden.direccion === orden.direccion)?.valor;
  const value = elegida ?? "columna";
  return {
    label: "Ordenar",
    value,
    onChange: (v) => {
      if (v === "") setOrden({ ...ORDEN_DE_LA_CARPETA, porDefecto: true });
      else if (v !== "columna") setOrden(OPCIONES_ORDEN_CARPETA.find((o) => o.valor === v)!.orden);
    },
    options: [...OPCIONES_ORDEN_CARPETA.map((o) => ({ value: o.valor, label: o.texto })), ...(value === "columna" ? [{ value: "columna", label: "Ordenado desde la tabla" }] : [])],
  };
}
const OPCIONES_VER: { value: string; label: string }[] = [
  { value: "", label: "Todo" },
  { value: "solicitudes", label: "De solicitudes" },
  { value: "recibos", label: "Recibos de sueldo" },
];

/**
 * LOS CONTRATOS DE LAS PERSONAS DE LOS ARCHIVOS QUE NO SON DE UN CONTRATO (recibos de sueldo, vacaciones). La lista de
 * Todos tiene sólo los creados en WeProdu; la completa son casi 10.000 contratos (demasiados bytes). Así que se suman,
 * una sola vez, los VIGENTES de todos los orígenes (unos 135: quien cobra sueldo trabaja con uno), y sólo para quien
 * no aparece en ninguna de las dos se pide su lista por persona (ver `busquedaDePersona`): una vez por sesión, de a dos
 * a la vez y sólo para la página a la vista, porque cada búsqueda recorre todos los contratos en el server.
 */
const traerVigentesDeTodosLosOrigenes = (): Promise<FilaPadron[]> =>
  cachedFetch("contracts-overview:vigentes-todos-los-origenes", () => usersAPI.listContractsOverview({ limit: 2000, todosLosContratos: true, vigencia: "vigente" })).then((r) => r.rows as FilaPadron[]);
const contratosPorBusqueda = new Map<string, Promise<FilaPadron[]>>();
/**
 * Varias personas en UN pedido (`busquedas`, server del 13/12/2026). Devuelve `null` si el server todavía no lo entiende:
 * ahí se sigue con un pedido por persona.
 */
let servidorEntiendeBusquedas: boolean | null = null;
/** El server entiende `codigos` (13/12/2026): `null` mientras no se sabe. */
let servidorEntiendeCodigos: boolean | null = null;
/**
 * Un pedido con todas sus páginas: el tope es de 1500 filas y lo que pasaba de ahí se perdía (así quedaban «Sin
 * contrato» archivos cuya persona sí lo tenía). Hasta 4 páginas: más que eso es pedir la historia de medio padrón.
 */
const conTodasLasPaginas = async (params: Parameters<typeof usersAPI.listContractsOverview>[0]) => {
  const r = await usersAPI.listContractsOverview({ ...params, limit: 1500, todosLosContratos: true });
  let rows = r.rows;
  for (let pagina = 2; pagina <= Math.min(r.totalPages, 4); pagina++) rows = rows.concat((await usersAPI.listContractsOverview({ ...params, limit: 1500, todosLosContratos: true, page: pagina })).rows);
  return { ...r, rows };
};
/**
 * `claves`: los códigos «ID-…» de los archivos que lo traen y las búsquedas por persona de los que no (`clavesDelArchivo`).
 * `personasDeLosCodigos`: las búsquedas por persona de los archivos con código, para un server que todavía no entiende
 * `codigos` (ahí se piden por persona, como antes). Sin búsquedas por persona va una que no encuentra a nadie: sin ninguna,
 * un server anterior devolvería el padrón entero.
 */
const SIN_PERSONAS = "sinpersonasbuscadas";
const pedirContratosDeVariasPersonas = async (claves: string[], personasDeLosCodigos: string[] = []): Promise<FilaPadron[] | null> => {
  if (servidorEntiendeBusquedas === false) return null;
  const codigos = claves.filter(esCodigoDeContrato);
  const busquedas = claves.filter((c) => !esCodigoDeContrato(c));
  let filas: FilaPadron[] = [];
  let faltanPersonas = busquedas;
  if (codigos.length && servidorEntiendeCodigos !== false) {
    const r = await conTodasLasPaginas({ codigos, busquedas: busquedas.length ? busquedas : [SIN_PERSONAS] });
    if (!r.busquedasAplicadas) return (servidorEntiendeBusquedas = false), null;
    servidorEntiendeBusquedas = true;
    filas = r.rows as FilaPadron[];
    if (r.codigosAplicados) return (servidorEntiendeCodigos = true), filas;
    // Un server anterior ignoró los códigos: las personas de esos archivos se piden aparte, como antes.
    servidorEntiendeCodigos = false;
    faltanPersonas = [];
  }
  const personas = [...new Set([...faltanPersonas, ...(servidorEntiendeCodigos === false ? personasDeLosCodigos : [])])];
  if (!personas.length) return filas;
  const r = await conTodasLasPaginas({ busquedas: personas });
  servidorEntiendeBusquedas = !!r.busquedasAplicadas;
  return r.busquedasAplicadas ? [...filas, ...(r.rows as FilaPadron[])] : null;
};
const pedirContratosDePersona = (busqueda: string): Promise<FilaPadron[]> => {
  let p = contratosPorBusqueda.get(busqueda);
  if (!p) {
    p = usersAPI.listContractsOverview({ search: busqueda, limit: 200, todosLosContratos: true }).then((r) => r.rows as FilaPadron[]);
    p.catch(() => contratosPorBusqueda.delete(busqueda));
    contratosPorBusqueda.set(busqueda, p);
  }
  return p;
};

/**
 * Lo pedido página por página (ver `modo` en el componente): las búsquedas ya pedidas (y las que están en camino) y las
 * filas que volvieron. Se comparten entre las tres bandejas y entre visitas: volver a una página no vuelve a pedirla.
 */
const busquedasPedidas = new Set<string>();
const busquedasEnCamino = new Set<string>();
/** Código «ID-…» → las búsquedas por persona de su archivo (para un server que no entiende `codigos`). */
const personasPorCodigo = new Map<string, string[]>();
let filasDeLasPaginas: FilaPadron[] = [];
const agregarFilasDeLasPaginas = (filas: FilaPadron[]) => {
  const vistos = new Set(filasDeLasPaginas.map((f) => `${f._id}-${f.contractIndex}`));
  const nuevas = filas.filter((f) => !vistos.has(`${f._id}-${f.contractIndex}`));
  if (nuevas.length) filasDeLasPaginas = [...filasDeLasPaginas, ...nuevas];
};
/** Para «↻»: lo pedido se vuelve a pedir (puede haber cambiado un contrato). */
const olvidarLoPedido = () => {
  busquedasPedidas.clear();
  filasDeLasPaginas = [];
};

/** La última lectura de cada carpeta: sólo archivos, sin filtrar por circuito. */
const ultimaLectura = new Map<TipoBandejaDropbox, { carpeta: string | null; archivos: DropboxEntry[] }>();
const soloArchivos = (entries: DropboxEntry[] | undefined) => (entries || []).filter((e) => e.tag === "file");

/** Dropbox Sign (ex HelloSign): donde se firman los contratos que se mandan desde acá. */
const DROPBOX_SIGN_URL = "https://www.dropbox.com/sign";

/** Nombre de la carpeta de Dropbox que alimenta cada bandeja (para el mensaje de "no se encontró"). */
const CARPETA_ESPERADA: Record<TipoBandejaDropbox, string> = {
  para_firmar: "Outbox",
  enviado_firma: "Pendbox",
  firmados: "Requested signatures",
};

/*
  Tope de la descarga masiva, en BYTES y no en cantidad de archivos: el ZIP se arma entero en memoria
  del server y Dropbox corta las descargas que se pasan de este tamaño. Tiene que coincidir con
  ZIP_MAX_TOTAL_BYTES del backend; se chequea igual acá para decirlo mientras se tilda, y no a los 40
  segundos de espera cuando el server rechaza la tanda entera.
*/
const ZIP_MAX_BYTES = 200 * 1024 * 1024;

const fmtTamanio = (bytes?: number): string => {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

/** Fecha y hora del archivo en Dropbox, en horario argentino fijo (no el del navegador de quien mira). */
const fmtFecha = (iso?: string): string => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  const zona = { timeZone: "America/Argentina/Buenos_Aires" };
  return `${d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", ...zona })} ${d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false, ...zona })} h`;
};

export type TipoBandejaDropbox = "para_firmar" | "enviado_firma" | "firmados";

/*
  LOS RECIBOS DE SUELDO NO SALEN DE UNA SOLICITUD. Pasan por las mismas carpetas (Outbox, Pendbox,
  Requested signatures) y el bot los envía igual, pero no son parte del flujo de contratación. Se
  reconocen por la nomenclatura «Recibos de sueldo» (`REC_SUELDO_`).

  SE MUESTRAN, MARCADOS (13/11/2026, pedido del usuario). Desde el 08/11 estas bandejas los escondían y
  sólo se veían en Contratación › Recibos de sueldo; ahora aparecen en la lista con su marca «Recibo de
  sueldo» (hasta el 15/11 decía también «· no es solicitud»; se sacó a pedido del usuario), y arriba se puede elegir ver todo, sólo lo de solicitudes o sólo los recibos.
  El número de la bandeja (en el menú y en el título) sigue contando sólo lo que sale de una Solicitud:
  es lo que hay para resolver en el flujo.

  El nombre puede EMPEZAR con «REC_SUELDO_»: el patrón es «{{centroDeCosto}}_{{proyecto}}_REC_SUELDO_…» y
  un recibo sin centro de costo ni proyecto queda sin nada adelante. Con el «_» obligatorio esos recibos
  no se reconocían y aparecían mezclados entre los contratos, sin marca.
*/
export const esReciboDeSueldo = (nombre: string): boolean => /(?:^|_)REC_SUELDO_/i.test(nombre);

/** Qué se ve en la bandeja: todo, sólo lo que sale de una Solicitud, o sólo los recibos de sueldo. */
type VerEnBandeja = "todo" | "solicitudes" | "recibos";
/**
 * VACACIONES Y PEDIDOS POR DROPBOX SIGN (08/12/2026): usan las mismas carpetas que contratos. Se reconocen por su número
 * (-VAC-000123 / -ORD-000123) y, como los recibos, no cuentan en el número de la bandeja ni se ven como solicitudes.
 */
export const esVacacionDelCircuito = (nombre: string): boolean => /-VAC-\d{6}/i.test(nombre);
export const esPedidoDelCircuito = (nombre: string): boolean => /-ORD-\d{6}/i.test(nombre);
/** Compensatorios (18/12/2026): -COMP-000123. */
export const esCompensatorioDelCircuito = (nombre: string): boolean => /-COMP-\d{6}/i.test(nombre);
const esDeOtroCircuito = (nombre: string): boolean => esVacacionDelCircuito(nombre) || esPedidoDelCircuito(nombre) || esCompensatorioDelCircuito(nombre);
const etiquetaDelCircuito = (nombre: string): string => (esVacacionDelCircuito(nombre) ? "Vacaciones" : esPedidoDelCircuito(nombre) ? "Pedido" : "Compensatorio");
const FILTRO_CIRCUITO: Record<EntidadFlujo, (nombre: string) => boolean> = { vacacion: esVacacionDelCircuito, pedido: esPedidoDelCircuito, compensatorio: esCompensatorioDelCircuito };
const esDeContratos = (e: DropboxEntry): boolean => e.tag === "file" && !esReciboDeSueldo(e.name) && !esDeOtroCircuito(e.name);

/**
 * Cuenta los archivos de las 3 carpetas de Dropbox para el número del menú, sin esperar a que se abra
 * cada bandeja. Cada carpeta avisa su número apenas lo tiene (`alContar`): Requested signatures es
 * mucho más grande que Outbox y no tiene por qué demorar a las otras. Una carpeta sin configurar o que
 * no se pudo leer no avisa nada (sin número, que no es lo mismo que «0»).
 */
export const contarCarpetasDropbox = async (alContar: (tipo: TipoBandejaDropbox, cantidad: number) => void): Promise<void> => {
  const cfg = await firmaDigitalAPI.config();
  const carpetas: Record<TipoBandejaDropbox, string | null | undefined> = {
    para_firmar: cfg?.outboxCarpeta,
    enviado_firma: cfg?.pendienteFirmaCarpeta,
    firmados: cfg?.firmadosCarpeta,
  };
  await Promise.all(
    (Object.keys(carpetas) as TipoBandejaDropbox[]).map(async (tipo) => {
      const path = carpetas[tipo];
      if (!path) return;
      try {
        const res = await dropboxAPI.list(path, true);
        const archivos = soloArchivos(res.entries);
        ultimaLectura.set(tipo, { carpeta: path, archivos });
        alContar(tipo, archivos.filter(esDeContratos).length);
      } catch {
        /* sin número */
      }
    }),
  );
};

const TH_COLUMNAS = "px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900";
/** Cuántas columnas del padrón hay entre «Colaborador» y «Fecha Solicitud» (ver `EncabezadosDelPadron`). */
const COLUMNAS_DEL_PADRON = 16;

/**
 * La fila de un archivo sin contrato (un recibo de sueldo, un documento viejo que no se pudo relacionar): la persona,
 * si se la reconoce por el CUIT o el email del nombre, y el archivo en «Documentos», con el resto vacío.
 */
const SinContrato: React.FC<{ persona: FilaPadron | null; buscando: boolean; archivo: React.ReactNode }> = ({ persona, buscando, archivo }) => {
  const vacia = <td className="px-4 py-3 text-sm text-gray-300 dark:text-gray-600">—</td>;
  return (
    <>
      <td className="sticky left-10 z-[5] w-[220px] min-w-[220px] max-w-[220px] px-4 py-3 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-[#1c2634]">
        {persona ? <CeldaColaborador r={persona} /> : null}
        <p className="text-[11px] text-gray-400" title={buscando ? "" : "No se encontró el contrato de este archivo: ni por su código, ni por su nombre, ni por la persona y las fechas."}>
          {buscando ? "Buscando el contrato…" : "Sin contrato"}
        </p>
      </td>
      {/* Alta/Baja y Contrato: vacías; «Documentos» con el archivo (detrás de Contrato, como en las filas con contrato);
          Horario … ARCA: vacías; CUIT de la persona si se la conoce; Cliente, Proyecto y Fecha Solicitud: vacías. */}
      {vacia}
      {vacia}
      <td className="px-4 py-3">{archivo}</td>
      {Array.from({ length: COLUMNAS_DEL_PADRON - 8 }, (_, i) => <React.Fragment key={i}>{vacia}</React.Fragment>)}
      <td className="px-4 py-3 text-xs text-gray-600 dark:text-gray-400 whitespace-nowrap font-mono">{persona?.cuit || "—"}</td>
      {vacia}
      {vacia}
      {vacia}
    </>
  );
};

/**
 * Instructivo de cómo enviar a firmar en Dropbox Sign. Se muestra en dos lugares (el ⓘ del paso
 * "Para firmar" del stepper y el ⓘ de la propia pestaña), así que vive acá para no duplicarlo.
 */
export { InstructivoParaFirmar } from "./FirmaBotParaFirmar";

/**
 * Pestañas que muestran contratos que no viven en la base sino en carpetas de Dropbox. Son las tres
 * etapas del circuito de firma, en orden:
 *
 * 1. `para_firmar` — carpeta "Outbox": contratos generados, listos para IMPORTAR en Dropbox Sign y
 *    enviarlos a firmar desde ahí. Todavía no se envió nada.
 * 2. `enviado_firma` — carpeta "Pendbox": la solicitud YA se envió desde Dropbox Sign (se detecta
 *    por el mail de aviso, que es la única forma de saberlo) y ahora se espera la firma. El archivo
 *    llega acá moviéndose desde Outbox, así Outbox queda solo con lo no enviado y no se puede
 *    mandar dos veces por error.
 * 3. `firmados` — carpeta "Requested signatures": Dropbox Sign deja acá lo que ya volvió firmado.
 *    Cuando aparece, el escaneo de carpetas del server saca el original de Pendbox (y le pone el
 *    código al firmado si volvió sin él), así «Enviado a la firma» queda solo con lo pendiente.
 *
 * En "para_firmar" y "firmados" el archivo todavía no está en manos de Dropbox Sign (el primero) o ya
 * volvió (el último), así que se puede descargar, renombrar o eliminar directo desde acá — misma
 * lógica que el explorador de "Dropbox | Documentos" (selección, ZIP masivo, editar, eliminar). En
 * "enviado_firma" la solicitud ya está en curso en Dropbox Sign: no se ofrece ninguna acción para no
 * pisar lo que está pasando ahí.
 */
/**
 * `circuito` (08/12/2026, flujos de Vacaciones y Pedidos): la misma bandeja, pero sólo con los archivos de ese circuito
 * (-VAC- / -ORD-). Sin él, la de Contratación de siempre (todo, con los recibos y lo de vacaciones/pedidos marcados).
 */
export const ContractDropboxTab: React.FC<{ tipo: TipoBandejaDropbox; onCount?: (n: number) => void; circuito?: EntidadFlujo; padron?: DatosDelPadronParaBandeja }> = ({ tipo, onCount, circuito, padron }) => {
  /** Con las columnas de Contratación | Todos (ver arriba). */
  const conColumnas = !!padron && !circuito;
  const delCircuito = useCallback((archivos: DropboxEntry[]) => (circuito ? archivos.filter((e) => FILTRO_CIRCUITO[circuito](e.name)) : archivos), [circuito]);
  const guardada = ultimaLectura.get(tipo);
  const [entries, setEntries] = useState<DropboxEntry[]>(() => (guardada ? delCircuito(guardada.archivos) : []));
  /** Qué se muestra: todo (por defecto), sólo lo de solicitudes o sólo los recibos de sueldo (ver `esReciboDeSueldo`). */
  const [ver, setVer] = useState<VerEnBandeja>("todo");
  const [carpeta, setCarpeta] = useState<string | null>(() => guardada?.carpeta ?? null);
  /** `loading`: no hay nada para mostrar todavía. `refrescando`: se ve lo guardado y se vuelve a leer Dropbox por detrás. */
  const [loading, setLoading] = useState(!guardada);
  const [refrescando, setRefrescando] = useState(false);
  const [error, setError] = useState("");
  const [descargando, setDescargando] = useState<string | null>(null);
  const [eliminando, setEliminando] = useState<string | null>(null);
  /** Borrado masivo en curso: cuántos van de cuántos (se borran de a uno, no hay endpoint en lote). */
  const [eliminandoMasivo, setEliminandoMasivo] = useState<{ hechos: number; total: number } | null>(null);
  const [descargandoZip, setDescargandoZip] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filtro, setFiltro] = useState("");
  /** Explicación de cómo se importan los contratos desde Outbox (modal del ⓘ). */
  const [infoOpen, setInfoOpen] = useState(false);
  // El bot de envío a la firma: estado por archivo, corrida en vivo y acciones (sólo en «Para firmar»).
  const nombresDeArchivos = useMemo(() => entries.map((e) => e.name), [entries]);
  // El hash de cada archivo: con eso, una verificación de un PDF que después cambió sale como desactualizada.
  const hashesDeArchivos = useMemo(() => Object.fromEntries(entries.filter((e) => e.contentHash).map((e) => [e.name, e.contentHash as string])), [entries]);
  const bot = useBotFirma(nombresDeArchivos, tipo === "para_firmar", hashesDeArchivos);
  /** El archivo que se está volviendo a encolar desde su fila. */
  const [reencolando, setReencolando] = useState<string | null>(null);
  const reencolar = async (nombre: string) => {
    setReencolando(nombre);
    try {
      const r = await dropboxSignBotAPI.encolar({ archivos: [nombre] });
      if (r.encolados > 0) sweetAlert.success("De vuelta en la cola", nombre);
      else sweetAlert.warning("No se pudo encolar", r.rechazados[0]?.motivo || "");
      await bot.refrescar();
    } catch (err: any) {
      sweetAlert.error("No se pudo encolar", err?.response?.data?.error || err?.message || "");
    } finally {
      setReencolando(null);
    }
  };
  const enColaTotal = useMemo(() => [...bot.estados.values()].filter((e) => e.estado === "en_cola" || e.estado === "seco" || e.estado === "limite").length, [bot.estados]);
  const seleccionadosNombres = useMemo(() => entries.filter((e) => selected.has(e.path)).map((e) => e.name), [entries, selected]);

  /**
   * Lee la carpeta. Si ya hay algo en pantalla (lo guardado o la lectura anterior) no se tapa con el spinner: se
   * reemplaza al llegar, y la selección se queda con lo tildado que sigue en la carpeta.
   */
  const load = useCallback(async () => {
    const hayAlgo = ultimaLectura.has(tipo);
    if (hayAlgo) setRefrescando(true);
    else setLoading(true);
    setError("");
    try {
      const cfg = await firmaDigitalAPI.config();
      const path = tipo === "para_firmar" ? cfg?.outboxCarpeta : tipo === "enviado_firma" ? cfg?.pendienteFirmaCarpeta : cfg?.firmadosCarpeta;
      setCarpeta(path || null);
      if (!path) {
        ultimaLectura.delete(tipo);
        setEntries([]);
        setSelected(new Set());
        return;
      }
      const res = await dropboxAPI.list(path, true);
      // Solo archivos: las subcarpetas que arma Dropbox Sign no son contratos. Los recibos de sueldo entran, marcados.
      const archivos = soloArchivos(res.entries);
      ultimaLectura.set(tipo, { carpeta: path, archivos });
      const nuevas = delCircuito(archivos);
      const siguen = new Set(nuevas.map((e) => e.path));
      setEntries(nuevas);
      setSelected((prev) => (prev.size === 0 ? prev : new Set([...prev].filter((p) => siguen.has(p)))));
    } catch (e: any) {
      // Con lo guardado a la vista, un error al refrescar no borra la lista: se avisa y se sigue viendo lo último leído.
      if (hayAlgo) sweetAlert.error("No se pudo volver a leer la carpeta", e?.response?.data?.error || e?.message || "");
      else {
        setEntries([]);
        setError(e?.response?.data?.error || e?.message || "No se pudo leer la carpeta de Dropbox.");
      }
    } finally {
      setLoading(false);
      setRefrescando(false);
    }
  }, [tipo, delCircuito]);

  useEffect(() => {
    load();
  }, [load]);

  // Cuántos hay de cada cosa en la carpeta (sin el filtro de texto): los números de «Todo / De solicitudes / Recibos».
  const cantidadDeSolicitudes = useMemo(() => entries.filter(esDeContratos).length, [entries]);
  const cantidadDeRecibos = entries.length - cantidadDeSolicitudes;
  // Sin recibos en la carpeta no hay nada que elegir: se ve todo.
  const verEfectivo: VerEnBandeja = cantidadDeRecibos > 0 && !circuito ? ver : "todo";

  /*
    EL CONTRATO DE CADA ARCHIVO SE PIDE PÁGINA POR PÁGINA (13/12/2026, pedido del usuario: «que en los paginados cargue
    por página, no todo junto»). Antes había que bajar los 2302 contratos de Todos (unos 2 MB) y los vigentes de todos
    los orígenes antes de mostrar nada. Ahora cada página pide, en UN pedido, los contratos de las personas de sus 50
    archivos (`busquedasDelArchivo`: CUIT, email o nombre; server del 13/12/2026).

    `modo`: «pagina» cuando el server entiende `busquedas`; «todo» con un server anterior (se vuelve a lo de antes: el
    padrón, los vigentes y un pedido por persona); `null` mientras no se sabe (la primera página lo averigua). El padrón
    entero se baja igual si se ordena por una columna del contrato: sin él, el orden miraría sólo las páginas ya vistas.
  */
  const [modo, setModo] = useState<"pagina" | "todo" | null>(() => (servidorEntiendeBusquedas === true ? "pagina" : servidorEntiendeBusquedas === false ? "todo" : null));
  const [conocidas, setConocidas] = useState<FilaPadron[]>(() => filasDeLasPaginas);
  const [versionPedidas, setVersionPedidas] = useState(0);
  const [contratos, setContratos] = useState<FilaPadron[] | null>(null);
  // Los archivos que no son de un contrato: el contrato de su persona que regía en el período (ver `traerVigentesDeTodosLosOrigenes`).
  const [vigentes, setVigentes] = useState<FilaPadron[] | null>(null);
  useEffect(() => {
    if (!conColumnas || modo !== "todo") return;
    let vigente = true;
    traerVigentesDeTodosLosOrigenes()
      .then((filas) => vigente && setVigentes(filas))
      .catch(() => vigente && setVigentes([]));
    return () => {
      vigente = false;
    };
  }, [conColumnas, modo]);
  const filasConocidas = useMemo(() => {
    const vistos = new Set<string>();
    const juntas: FilaPadron[] = [];
    for (const f of [...(contratos || []), ...(modo === "todo" ? vigentes || [] : []), ...conocidas]) {
      const k = `${f._id}-${f.contractIndex}`;
      if (!vistos.has(k)) vistos.add(k), juntas.push(f);
    }
    return juntas;
  }, [contratos, vigentes, conocidas, modo]);
  const delArchivo = useMemo(() => {
    const m = new Map<string, ContratoDelArchivo<FilaPadron>>();
    if (!conColumnas) return m;
    const buscar = indiceDeContratos(filasConocidas);
    for (const e of entries) m.set(e.path, buscar(e.name));
    return m;
  }, [conColumnas, filasConocidas, entries]);
  const personasDe = useMemo(() => {
    // Con la lista de Todos ya alcanza para resolver a quien está ahí: no se espera a los vigentes (el pedido más lento).
    if (modo === "todo" && !contratos) return null;
    return indiceDePersonas(filasConocidas);
  }, [filasConocidas, modo, contratos, vigentes]);
  const [dePersona, setDePersona] = useState<Map<string, FilaPadron[]>>(() => new Map());
  /** `sinPersona`: los archivos sin contrato propio cuya persona no está en ninguna lista (path → búsqueda): hay que pedir sus contratos. */
  const { resuelto, sinPersona } = useMemo(() => {
    if (!personasDe) return { resuelto: delArchivo, sinPersona: new Map<string, string>() };
    const m = new Map(delArchivo);
    const faltan = new Map<string, string>();
    for (const e of entries) {
      const d = delArchivo.get(e.path);
      if (!d || d.contrato) continue;
      let suyos = personasDe(e.name);
      // Con un server anterior (modo «todo»), la persona que no está en ninguna lista se pide aparte, de a una.
      // Sólo cuando ya llegaron los vigentes: si no, se pediría de a una a gente que viene en esa lista.
      if (suyos.length === 0 && modo === "todo" && vigentes) {
        const b = busquedaDePersona(e.name);
        if (b) {
          faltan.set(e.path, b);
          suyos = (dePersona.get(b) || []).filter((f) => esDeLaPersona(e.name, f));
        }
      }
      const c = contratoDelPeriodo(suyos, periodoDelArchivo(e.name, e.serverModified));
      if (c) m.set(e.path, { contrato: c, persona: null, por: "persona" });
    }
    return { resuelto: m, sinPersona: faltan };
  }, [delArchivo, personasDe, dePersona, entries, modo, vigentes]);
  const contratoDe = useCallback((e: DropboxEntry) => resuelto.get(e.path)?.contrato ?? null, [resuelto]);
  const contratosALaVista = useMemo(() => {
    const s = new Set<FilaPadron>();
    resuelto.forEach((d) => d.contrato && s.add(d.contrato));
    return s.size ? [...s] : SIN_CONTRATOS;
  }, [resuelto]);
  const tiposContrato = useTiposDeContrato();
  const { situacionDe, llevaDe } = useDatosDelPadron(contratosALaVista, { allEstados: padron?.allEstados ?? SIN_ESTADOS, contratoFrames: padron?.contratoFrames ?? SIN_PLANTILLAS, releases: padron?.releases, tiposContrato });

  const filtradas = useMemo(() => {
    const q = filtro.trim().toLowerCase();
    const delTipo = verEfectivo === "todo" ? entries : verEfectivo === "recibos" ? entries.filter((e) => esReciboDeSueldo(e.name)) : entries.filter(esDeContratos);
    if (!q) return delTipo;
    // Con columnas se busca también por el contrato (colaborador, CUIT, cliente, proyecto, tipo), como en Todos.
    return delTipo.filter((e) => {
      if (e.name.toLowerCase().includes(q)) return true;
      const d = resuelto.get(e.path);
      const r = d?.contrato || d?.persona;
      return !!r && [r.userName, r.userEmail, r.cuit, r.clientName, r.projectName, d?.contrato ? r.nombre_contrato : ""].some((v) => String(v || "").toLowerCase().includes(q));
    });
  }, [entries, filtro, verEfectivo, resuelto]);

  /**
   * Peso de lo tildado, sumado a medida que se selecciona. Sobre `entries` y no sobre lo filtrado: el
   * filtro esconde filas pero no las destilda, y sumar solo lo visible daría de menos.
   */
  /**
   * Bytes del ZIP ya recibidos, o `null` si no arrancó. `0` no es lo mismo que `null`: 0 es "el
   * server está armando el ZIP y todavía no mandó nada", que es la etapa larga.
   */
  const [zipRecibidos, setZipRecibidos] = useState<number | null>(null);
  const [zipTotal, setZipTotal] = useState<number | undefined>(undefined);

  // Una copia nueva cuando llegan los estados de la firma: si se ordena por «Firma», se reordena solo.
  // (y cuando llegan los contratos: se puede estar ordenando por una columna del contrato).
  const filasParaOrdenar = useMemo(() => filtradas.slice(), [filtradas, bot.estados, resuelto]);
  const porContrato = useMemo(() => {
    const acc = accesoresDelPadron(situacionDe) as Record<string, (r: FilaPadron) => string | number | undefined>;
    return Object.fromEntries(Object.entries(acc).map(([k, f]) => [k, (e: DropboxEntry) => { const c = contratoDe(e); return c ? f(c) : undefined; }]));
  }, [situacionDe, contratoDe]);
  const { ordenados, orden, setOrden, alternar } = useOrdenTabla(
    filasParaOrdenar,
    { ...porContrato, fecha: (e) => e.serverModified || "", contrato: (e) => e.name, tamanio: (e) => e.size || 0, firma: (e) => ordenDeFirma(bot.estados.get(e.name)) },
    ORDEN_DE_LA_CARPETA,
  );
  // Sólo se dibuja una página; todo lo demás (contadores, selección, ZIP, Excel) sigue sobre la carpeta entera.
  const pag = usePaginado(ordenados, FILAS_POR_PAGINA_DROPBOX);

  // El padrón entero, sólo con un server anterior o si se ordena por una columna del contrato (ver `modo`).
  const ordenaPorContrato = !!orden && !orden.porDefecto && orden.columna in porContrato;
  const cargarPadron = conColumnas && (modo === "todo" || ordenaPorContrato);
  useEffect(() => {
    if (!cargarPadron || contratos) return;
    let vigente = true;
    traerContratosDelPadron()
      .then((filas) => vigente && setContratos(filas))
      .catch(() => vigente && setContratos([]));
    return () => {
      vigente = false;
    };
  }, [cargarPadron, contratos]);

  // Lo que falta pedir para los archivos de ESTA página que todavía no tienen contrato.
  const busquedasDeLaPagina = useMemo(() => {
    if (!conColumnas || modo === "todo") return SIN_BUSQUEDAS;
    const bs = new Set<string>();
    for (const e of pag.visibles) {
      if (resuelto.get(e.path)?.contrato) continue;
      // Por código si lo trae (sólo ese contrato); si ya se pidió y no apareció, por la persona (para mostrar al menos de quién es).
      let claves = clavesDelArchivo(e.name);
      const codigo = claves.find(esCodigoDeContrato);
      if (codigo) {
        personasPorCodigo.set(codigo, busquedasDelArchivo(e.name));
        if (busquedasPedidas.has(codigo) && !busquedasEnCamino.has(codigo)) claves = busquedasDelArchivo(e.name);
      }
      for (const b of claves) if (!busquedasPedidas.has(b)) bs.add(b);
    }
    return bs.size ? [...bs] : SIN_BUSQUEDAS;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conColumnas, modo, pag.visibles, resuelto, versionPedidas]);
  useEffect(() => {
    if (busquedasDeLaPagina.length === 0) return;
    // Se marcan antes de pedir: al cambiar de página no se vuelven a pedir las que están en camino.
    busquedasDeLaPagina.forEach((b) => (busquedasPedidas.add(b), busquedasEnCamino.add(b)));
    const personasDeLosCodigos = busquedasDeLaPagina.filter(esCodigoDeContrato).flatMap((c) => personasPorCodigo.get(c) || []);
    pedirContratosDeVariasPersonas(busquedasDeLaPagina, personasDeLosCodigos)
      .then((filas) => {
        if (filas === null) {
          busquedasDeLaPagina.forEach((b) => busquedasPedidas.delete(b));
          setModo("todo");
          return;
        }
        agregarFilasDeLasPaginas(filas);
        setModo("pagina");
        setConocidas(filasDeLasPaginas);
      })
      .catch(() => {
        // Si nunca respondió bien (un server anterior que tarda hasta cortarse), se vuelve a lo de antes: el padrón.
        // Si ya andaba, esos archivos quedan «Sin contrato» hasta recargar (↻): no se reintenta solo, en vuelta.
        if (servidorEntiendeBusquedas !== true) {
          busquedasDeLaPagina.forEach((b) => busquedasPedidas.delete(b));
          servidorEntiendeBusquedas = false;
          setModo("todo");
        }
      })
      .finally(() => {
        busquedasDeLaPagina.forEach((b) => busquedasEnCamino.delete(b));
        setVersionPedidas((v) => v + 1);
      });
  }, [busquedasDeLaPagina]);
  /** ¿Todavía se está pidiendo el contrato de este archivo? */
  const buscandoElContrato = (e: DropboxEntry) => {
    if (resuelto.get(e.path)?.contrato) return false;
    if (modo === "todo") return !personasDe || !vigentes || (sinPersona.has(e.path) && !dePersona.has(sinPersona.get(e.path)!));
    const claves = clavesDelArchivo(e.name);
    if (claves.some((b) => !busquedasPedidas.has(b) || busquedasEnCamino.has(b))) return true;
    // El código ya se pidió y no apareció: se está buscando por la persona.
    return claves.some(esCodigoDeContrato) && busquedasDelArchivo(e.name).some((b) => !busquedasPedidas.has(b) || busquedasEnCamino.has(b));
  };

  // Con un server anterior: los archivos de la página cuya persona no está en ninguna lista, de a una persona (dos a la vez).
  const busquedasPendientes = useMemo(() => {
    if (modo !== "todo") return SIN_BUSQUEDAS;
    const bs = pag.visibles.map((e) => sinPersona.get(e.path) || "").filter((b) => b && !dePersona.has(b));
    return bs.length ? [...new Set(bs)] : SIN_BUSQUEDAS;
  }, [pag.visibles, sinPersona, dePersona, modo]);
  useEffect(() => {
    if (busquedasPendientes.length === 0) return;
    let vigente = true;
    let i = 0;
    const trabajar = async () => {
      while (vigente && i < busquedasPendientes.length) {
        const b = busquedasPendientes[i++];
        const filas = await pedirContratosDePersona(b).catch(() => SIN_CONTRATOS);
        if (vigente) setDePersona((prev) => new Map(prev).set(b, filas));
      }
    };
    // Primero toda la página en un pedido; con un server anterior, de a una persona (dos a la vez).
    void (async () => {
      const juntas = await pedirContratosDeVariasPersonas(busquedasPendientes).catch(() => null);
      if (!vigente) return;
      if (juntas) {
        setDePersona((prev) => {
          const m = new Map(prev);
          for (const b of busquedasPendientes) m.set(b, juntas);
          return m;
        });
        return;
      }
      await Promise.all([trabajar(), trabajar()]);
    })();
    return () => {
      vigente = false;
    };
  }, [busquedasPendientes]);

  // Al buscar o cambiar «Todo / De solicitudes / Recibos», lo encontrado empieza en la primera página.
  const irAPagina = pag.setPagina;
  useEffect(() => irAPagina(1), [filtro, verEfectivo, irAPagina]);

  const bytesSeleccionados = useMemo(() => entries.reduce((acc, e) => (selected.has(e.path) ? acc + (e.size || 0) : acc), 0), [entries, selected]);
  const excedePeso = bytesSeleccionados > ZIP_MAX_BYTES;

  /*
    LO ENVIADO SE VA DE «PARA FIRMAR» (11/12/2026, pedido del usuario): cuando el bot termina de mandar un
    documento (estado «enviado»), Dropbox Sign ya lo movió a la carpeta de pendientes. La fila se despide
    como en las demás bandejas (aviso «pasa a Enviado a la firma» y se desliza a la izquierda) y sale de la
    lista sin esperar a que alguien recargue.
  */
  const salida = useSalidaDeFilas();
  const despedidos = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (tipo !== "para_firmar") return;
    const seVan = entries.filter((e) => bot.estados.get(e.name)?.estado === "enviado" && !despedidos.current.has(e.path));
    if (seVan.length === 0) return;
    for (const e of seVan) despedidos.current.add(e.path);
    const claves = new Set(seVan.map((e) => e.path));
    void salida.despedir(
      [...claves],
      seVan.map((e) => ({ nombre: e.name.replace(/\.pdf$/i, ""), destino: "Enviado a la firma" })),
      () => {
        setEntries((prev) => prev.filter((e) => !claves.has(e.path)));
        setSelected((prev) => new Set([...prev].filter((k) => !claves.has(k))));
      },
      "Enviado a la firma",
    );
  }, [tipo, entries, bot.estados, salida]);

  /*
    LA CAMPAÑA DE CADA DOCUMENTO DE VACACIONES (13/12/2026, «cómo identifico a qué campaña pertenece»): en el circuito
    de vacaciones, la columna «Campaña». La pide al server por los nombres de los archivos; null = el server publicado
    todavía no la sabe dar, y la columna no se dibuja.
  */
  const [campaniaDe, setCampaniaDe] = useState<Record<string, { _id: string; nombre: string }> | null>(null);
  const nombresDelCircuito = useMemo(() => (circuito === "vacacion" ? entries.map((e) => e.name).sort().join("\n") : ""), [circuito, entries]);
  useEffect(() => {
    if (!nombresDelCircuito) return;
    let vivo = true;
    estadosFirmaAPI
      .campaniasPorArchivo(nombresDelCircuito.split("\n"))
      .then((m) => vivo && setCampaniaDe(m))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [nombresDelCircuito]);
  const conCampania = circuito === "vacacion" && !!campaniaDe;

  // El padre muestra la cantidad en la pestaña: lo que sale de una Solicitud, sin los recibos (igual que `contarCarpetasDropbox`).
  useEffect(() => {
    onCount?.(circuito ? entries.length : cantidadDeSolicitudes);
  }, [cantidadDeSolicitudes, onCount, circuito, entries.length]);

  const verContrato = useVerContratoEnModal();
  const editarContrato = useEditarContratoEnModal();
  const recargarTodo = () => {
    // Los contratos de las páginas se vuelven a pedir: el que se acaba de editar pudo cambiar.
    olvidarLoPedido();
    setConocidas(filasDeLasPaginas);
    setVersionPedidas((v) => v + 1);
    void load();
  };

  const descargar = async (entry: DropboxEntry) => {
    setDescargando(entry.path);
    try {
      const url = await dropboxAPI.tempLink(entry.path, true, entry.id);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e: any) {
      sweetAlert.error("Error", e?.response?.data?.error || "No se pudo abrir el archivo.");
    } finally {
      setDescargando(null);
    }
  };

  const toggleSelected = (path: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const allSelected = filtradas.length > 0 && filtradas.every((e) => selected.has(e.path));

  const toggleSelectAll = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allSelected) filtradas.forEach((e) => next.delete(e.path));
      else filtradas.forEach((e) => next.add(e.path));
      return next;
    });
  };

  const handleBulkDownload = async () => {
    // Path + id de cada tildado: el server valida con el path y baja con el id, que es lo único que
    // no depende de cómo se llame el archivo (ver `dropboxAPI.downloadZip`).
    const items = entries.filter((e) => selected.has(e.path)).map((e) => ({ path: e.path, id: e.id }));
    if (items.length === 0) return;
    if (excedePeso) {
      sweetAlert.error(
        "La selección pesa demasiado",
        `Son ${fmtTamanio(bytesSeleccionados)} y el máximo por descarga es ${fmtTamanio(ZIP_MAX_BYTES)} — más que eso lo corta Dropbox. Deseleccioná algunos y bajalos en dos tandas.`,
      );
      return;
    }
    setDescargandoZip(true);
    setZipRecibidos(0);
    setZipTotal(undefined);
    try {
      const blob = await dropboxAPI.downloadZip(items, true, (recibidos, total) => {
        setZipRecibidos(recibidos);
        if (total) setZipTotal(total);
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `contratos_${tipo}_${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setSelected(new Set());
    } catch (e: any) {
      /*
        Con responseType "blob" el error del server también llega como Blob: hay que leerlo para
        mostrar el mensaje. Y si no hay respuesta —timeout, red caída— el mensaje útil es el del
        propio error: quedarse con el genérico ahí escondía la única pista que había.
      */
      let msg = e?.message || "No se pudo generar el ZIP.";
      try {
        const txt = await e?.response?.data?.text?.();
        if (txt) msg = JSON.parse(txt).error || msg;
      } catch {
        /* nos quedamos con el mensaje del error */
      }
      sweetAlert.error("Error", msg);
    } finally {
      setDescargandoZip(false);
      setZipRecibidos(null);
    }
  };

  const handleRename = async (entry: DropboxEntry) => {
    const res = await sweetAlert.prompt("Renombrar", {
      text: `Se va a renombrar "${entry.name}" en Dropbox.`,
      valorInicial: entry.name,
      confirmText: "Renombrar",
      // El nombre viaja a Dropbox tal cual: la barra separa carpetas y rompería la ruta.
      validar: (v) => (v === entry.name ? "El nombre es el mismo." : v.includes("/") ? "El nombre no puede tener barras." : null),
    });
    if (!res.isConfirmed) return;
    const newName = String(res.value || "").trim();
    const parent = entry.path.substring(0, entry.path.lastIndexOf("/"));
    try {
      await dropboxAPI.move(entry.path, `${parent}/${newName}`, true);
      await load();
    } catch (e: any) {
      sweetAlert.error("Error", e?.response?.data?.error || "No se pudo renombrar.");
    }
  };

  /*
    BORRAR EL DOCUMENTO DE UNA VACACIÓN O UN PEDIDO RESETEA (09/12/2026, «la eliminé, debe resetear todo»): después de
    borrarlo de Dropbox, la solicitud de vacaciones se resetea como con el tacho de Solicitudes (la persona vuelve a
    pedir; en la campaña, a elegir) y el pedido vuelve a Generar documentos. Ver `/estados-firma/flujo/resetear-por-archivo`.
  */
  const avisoReseteo = (nombres: string[]) => {
    const v = nombres.filter(esVacacionDelCircuito).length;
    const p = nombres.filter(esPedidoDelCircuito).length;
    const vac = v ? (v === 1 ? "Es el documento de una solicitud de vacaciones: la solicitud se resetea (se borra, los días vuelven al saldo y la persona la puede pedir de nuevo; si es de la campaña, vuelve a elegir)." : `${v} son de solicitudes de vacaciones: se resetean (la persona las puede pedir de nuevo).`) : "";
    const ped = p ? (p === 1 ? "Es el documento de un pedido: vuelve a Generar documentos." : `${p} son de pedidos: vuelven a Generar documentos.`) : "";
    const c = nombres.filter(esCompensatorioDelCircuito).length;
    const comp = c ? (c === 1 ? "Es el documento de un compensatorio: la solicitud sigue aprobada y vuelve a Generar documentos." : `${c} son de compensatorios: vuelven a Generar documentos.`) : "";
    return [vac, ped, comp].filter(Boolean).map((t) => `\n\n${t}`).join("");
  };
  const resetearLosDelCircuito = async (nombres: string[]) => {
    const delCircuito = nombres.filter(esDeOtroCircuito);
    if (delCircuito.length) await estadosFirmaAPI.resetearPorArchivo(delCircuito).catch(() => {});
  };

  const handleDelete = async (entry: DropboxEntry) => {
    const res = await sweetAlert.confirm("¿Eliminar el archivo?", `Se va a eliminar "${entry.name}" de Dropbox. Esta acción no se puede deshacer.${avisoReseteo([entry.name])}`, "Sí, eliminar");
    if (!res.isConfirmed) return;
    setEliminando(entry.path);
    try {
      await dropboxAPI.remove(entry.path, true);
      await resetearLosDelCircuito([entry.name]);
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(entry.path);
        return next;
      });
      await load();
    } catch (e: any) {
      sweetAlert.error("Error", e?.response?.data?.error || "No se pudo eliminar.");
    } finally {
      setEliminando(null);
    }
  };

  /**
   * ELIMINAR LOS TILDADOS. Se borran de a uno con el mismo endpoint que el tacho de cada fila (no hay
   * borrado en lote en Dropbox desde acá) y se informa cuántos salieron y cuáles no. En «Para firmar»,
   * los que estaban en la cola del bot se sacan de la cola: si quedaran, el planificador los marcaría
   * «requiere revisión» por no estar más en Outbox, que es ruido para algo que se borró a propósito.
   */
  const handleBulkDelete = async () => {
    const elegidos = entries.filter((e) => selected.has(e.path));
    if (elegidos.length === 0) return;
    const muestra = elegidos.slice(0, 5).map((e) => `• ${e.name}`).join("\n");
    const resto = elegidos.length > 5 ? `\n… y ${elegidos.length - 5} más` : "";
    const enCola = tipo === "para_firmar" ? elegidos.filter((e) => ["en_cola", "seco", "limite"].includes(bot.estados.get(e.name)?.estado || "")) : [];
    const avisoCola = enCola.length ? `\n\n${enCola.length} de ellos está${enCola.length === 1 ? "" : "n"} en la cola de envío a la firma: también sale${enCola.length === 1 ? "" : "n"} de la cola.` : "";
    const res = await sweetAlert.confirm(
      `¿Eliminar ${elegidos.length} archivo${elegidos.length === 1 ? "" : "s"}?`,
      `Se van a eliminar de Dropbox. Esta acción no se puede deshacer.\n\n${muestra}${resto}${avisoCola}${avisoReseteo(elegidos.map((e) => e.name))}`,
      `Sí, eliminar ${elegidos.length}`,
    );
    if (!res.isConfirmed) return;
    setEliminandoMasivo({ hechos: 0, total: elegidos.length });
    const fallidos: string[] = [];
    const borrados: DropboxEntry[] = [];
    for (const e of elegidos) {
      try {
        await dropboxAPI.remove(e.path, true);
        borrados.push(e);
      } catch {
        fallidos.push(e.name);
      }
      setEliminandoMasivo({ hechos: borrados.length + fallidos.length, total: elegidos.length });
    }
    if (tipo === "para_firmar") {
      const codigos = borrados.map((e) => bot.estados.get(e.name)).filter((x) => x && ["en_cola", "seco", "limite"].includes(x.estado)).map((x) => x!.codigo);
      if (codigos.length) await dropboxSignBotAPI.desencolar(codigos).catch(() => {});
      await bot.refrescar().catch(() => {});
    }
    await resetearLosDelCircuito(borrados.map((e) => e.name));
    setEliminandoMasivo(null);
    setSelected(new Set(fallidos.length ? entries.filter((e) => fallidos.includes(e.name)).map((e) => e.path) : []));
    await load();
    if (fallidos.length === 0) sweetAlert.success("Eliminados", `Se eliminaron ${borrados.length} archivo${borrados.length === 1 ? "" : "s"}.`);
    else sweetAlert.warning("Eliminación parcial", `Se eliminaron ${borrados.length} y fallaron ${fallidos.length} (quedan tildados para reintentar):\n${fallidos.slice(0, 8).join("\n")}${fallidos.length > 8 ? "\n…" : ""}`);
  };

  // Buscador y filtros fijos debajo del encabezado; la tabla pega el suyo debajo de ellos (ver `BarraFija`).
  const barra = useBarraFija();
  return (
    <div className="space-y-4" style={barra.raiz}>
      {tipo === "para_firmar" && (
        <>
          {/* La cola de envío va encima de la barra: su tabla se pega debajo del encabezado de la página. */}
          <div style={ENCIMA_DE_LA_BARRA}>
            <PanelBotFirma bot={bot} enCola={enColaTotal} />
          </div>
          <div className="flex items-center justify-end gap-2 -mt-2">
            <a href={DROPBOX_SIGN_URL} target="_blank" rel="noopener noreferrer" title="Abrir Dropbox Sign (para mirar; el envío lo hace el sistema)" className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300">
              <FontAwesomeIcon icon={faArrowUpRightFromSquare} className="h-3 w-3" />
              Dropbox Sign
            </a>
            <button type="button" onClick={() => setInfoOpen(true)} title="Cómo se envían a firmar" className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 shrink-0">
              <FontAwesomeIcon icon={faCircleInfo} className="h-4 w-4" />
            </button>
          </div>
        </>
      )}

      {infoOpen && (
        <Modal isOpen={infoOpen} onClose={() => setInfoOpen(false)} title="Cómo enviarlos a firmar en Dropbox Sign" size="md" zIndex={80}>
          <InstructivoParaFirmar />
        </Modal>
      )}

      {conColumnas ? (
        <div ref={barra.ref} className={`flex flex-col lg:flex-row gap-3 lg:items-start justify-between ${CLASE_BARRA_FIJA}`}>
          <div className="flex-1 w-full">
            <SearchAndFilters
              searchTerm={filtro}
              onSearchChange={setFiltro}
              searchPlaceholder="Buscar por colaborador, CUIT, proyecto, contrato o archivo..."
              radioFilters={[
                filtroOrdenCarpeta(orden, setOrden),
                // Qué se ve: lo que sale de una Solicitud, los recibos de sueldo o todo (sólo si hay recibos en la carpeta).
                ...(cantidadDeRecibos > 0 ? [{ label: "Mostrar", value: verEfectivo === "todo" ? "" : verEfectivo, onChange: (v: string) => setVer((v || "todo") as VerEnBandeja), options: OPCIONES_VER.map((o) => ({ ...o, label: `${o.label} (${o.value === "" ? entries.length : o.value === "recibos" ? cantidadDeRecibos : cantidadDeSolicitudes})` })) }] : []),
              ]}
            />
          </div>
          <button type="button" onClick={() => load()} disabled={loading || refrescando} title={refrescando ? "Leyendo la carpeta de Dropbox… (se ve la última lectura)" : "Volver a leer la carpeta"} className="inline-flex items-center justify-center h-10 w-10 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800 shrink-0 disabled:opacity-60">
            <FontAwesomeIcon icon={faRotateRight} className={`h-4 w-4 ${loading || refrescando ? "animate-spin" : ""}`} />
          </button>
        </div>
      ) : (
      <div ref={barra.ref} className={`flex items-center gap-3 ${CLASE_BARRA_FIJA}`}>
        <input
          type="text"
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
          placeholder="Filtrar por nombre de archivo..."
          className="flex-1 px-4 py-2.5 rounded-lg text-sm bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 outline-none focus:ring-2 focus:ring-blue-500/30"
        />
        <button type="button" onClick={() => load()} disabled={loading || refrescando} title={refrescando ? "Leyendo la carpeta de Dropbox… (se ve la última lectura)" : "Volver a leer la carpeta"} className="px-3 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50">
          <FontAwesomeIcon icon={loading || refrescando ? faSpinner : faRotateRight} spin={loading || refrescando} className="h-4 w-4" />
        </button>
      </div>
      )}

      {/* Barra de selección masiva — igual que en "Dropbox | Documentos" */}
      {selected.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-blue-200 dark:border-blue-900/50 bg-blue-50 dark:bg-blue-900/20 px-4 py-2.5">
          {/* El peso al lado de la cantidad: es lo único que puede frenar la descarga. */}
          <span className="text-sm font-medium text-blue-700 dark:text-blue-300">
            {selected.size} archivo{selected.size === 1 ? "" : "s"} seleccionado{selected.size === 1 ? "" : "s"}
            {bytesSeleccionados > 0 && (
              <span className={excedePeso ? "text-red-600 dark:text-red-400 font-semibold" : "text-blue-600/70 dark:text-blue-300/70"}> · {fmtTamanio(bytesSeleccionados)}</span>
            )}
            {excedePeso && <span className="text-red-600 dark:text-red-400 font-semibold"> — máximo {fmtTamanio(ZIP_MAX_BYTES)}</span>}
          </span>
          <div className="flex items-center gap-2">
            <button onClick={() => setSelected(new Set())} className="text-xs text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 whitespace-nowrap">
              Deseleccionar
            </button>
            {tipo === "para_firmar" && (
              <>
                <button
                  type="button"
                  onClick={() => bot.enviarALaFirma(seleccionadosNombres)}
                  disabled={!!bot.ocupado || !bot.cfg}
                  title="Encola los tildados y, si el bot está libre y hay cupo, arranca el envío"
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold bg-green-600 text-white hover:bg-green-700 transition-colors disabled:opacity-60"
                >
                  <FontAwesomeIcon icon={bot.ocupado === "encolando" ? faSpinner : faPaperPlane} spin={bot.ocupado === "encolando"} /> Enviar a la firma ({selected.size})
                </button>
                <button type="button" onClick={() => bot.quitarDeLaCola(seleccionadosNombres)} disabled={!!bot.ocupado} title="Saca de la cola los tildados que estén en cola" className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-60">
                  <FontAwesomeIcon icon={faListCheck} /> Quitar de la cola ({seleccionadosNombres.filter((n) => ["en_cola", "seco"].includes(bot.estados.get(n)?.estado || "")).length})
                </button>
              </>
            )}
            <button
              onClick={handleBulkDownload}
              disabled={descargandoZip || excedePeso}
              title={
                excedePeso
                  ? `La selección pesa ${fmtTamanio(bytesSeleccionados)} y el máximo es ${fmtTamanio(ZIP_MAX_BYTES)}: más que eso lo corta Dropbox. Deseleccioná algunos.`
                  : `Bajar los ${selected.size} tildados en un ZIP (${fmtTamanio(bytesSeleccionados)})`
              }
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <FontAwesomeIcon icon={descargandoZip ? faSpinner : faFileZipper} spin={descargandoZip} />{" "}
              {/* Primero "Preparando" —el server bajando de Dropbox—, después los MB que van llegando:
                  un spinner sin números no distingue "tardando" de "colgado". */}
              {descargandoZip
                ? zipRecibidos
                  ? `Bajando ${fmtTamanio(zipRecibidos)}${zipTotal ? ` de ${fmtTamanio(zipTotal)}` : ""}`
                  : `Preparando ${selected.size} archivos…`
                : `Descargar ${selected.size} (ZIP)`}
            </button>
            <button
              type="button"
              onClick={handleBulkDelete}
              disabled={!!eliminandoMasivo || descargandoZip || !!bot.ocupado}
              title={`Eliminar de Dropbox los ${selected.size} tildados`}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-600 text-white hover:bg-red-700 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <FontAwesomeIcon icon={eliminandoMasivo ? faSpinner : faTrash} spin={!!eliminandoMasivo} />{" "}
              {eliminandoMasivo ? `Eliminando ${eliminandoMasivo.hechos} de ${eliminandoMasivo.total}…` : `Eliminar (${selected.size})`}
            </button>
          </div>
        </div>
      )}

      {!loading && cantidadDeRecibos > 0 && !circuito && !conColumnas && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-gray-500 dark:text-gray-400">
          <div className="inline-flex rounded-lg border border-gray-300 dark:border-gray-600 overflow-hidden" role="group" aria-label="Qué mostrar">
            {(
              [
                ["todo", "Todo", entries.length],
                ["solicitudes", "De solicitudes", cantidadDeSolicitudes],
                ["recibos", "Recibos de sueldo", cantidadDeRecibos],
              ] as Array<[VerEnBandeja, string, number]>
            ).map(([clave, rotulo, cantidad]) => (
              <button
                key={clave}
                type="button"
                onClick={() => setVer(clave)}
                aria-pressed={verEfectivo === clave}
                className={`px-3 py-1.5 font-semibold transition-colors border-l first:border-l-0 border-gray-300 dark:border-gray-600 ${verEfectivo === clave ? "bg-blue-600 text-white" : "bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"}`}
              >
                {rotulo} ({cantidad})
              </button>
            ))}
          </div>
          <span>
            Los recibos de sueldo no salen de una Solicitud: van marcados y no cuentan en el número de la bandeja.{" "}
            <Link to="/admin/recibos-sueldo" className="font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400">
              Ir a Recibos de sueldo
            </Link>
          </span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <LoadingSpinner message="Leyendo la carpeta de Dropbox..." />
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center gap-3 py-16 px-4 text-center">
          <FontAwesomeIcon icon={faTriangleExclamation} className="h-8 w-8 text-red-500" />
          <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">No se pudo leer la carpeta</p>
          <p className="text-xs text-gray-500 dark:text-gray-400 max-w-md">{error}</p>
          <button type="button" onClick={() => load()} className="px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-colors">
            Reintentar
          </button>
        </div>
      ) : !carpeta ? (
        <EmptyState
          icon={faFolderOpen}
          title={`No se encontró la carpeta "${CARPETA_ESPERADA[tipo]}"`}
          description={
            tipo === "enviado_firma"
              ? 'Esta carpeta hay que crearla a mano en Dropbox, con el nombre exacto "Pendbox", como hermana de "Outbox" dentro de la misma estructura de Dropbox Sign. Hasta que exista, esta bandeja queda vacía.'
              : "Revisá que la cuenta de Dropbox esté conectada y que la carpeta de Dropbox Sign exista con ese nombre (Documentos → Dropbox)."
          }
        />
      ) : filtradas.length === 0 ? (
        <EmptyState icon={faFilePdf} title={entries.length === 0 ? "No hay contratos en esta carpeta" : "Sin resultados"} description={entries.length === 0 ? carpeta : "Probá con otro texto en el filtro."} />
      ) : conColumnas ? (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700 shadow-sm overflow-clip">
          {pag.visibles.some(buscandoElContrato) && (
            <p className="flex items-center gap-2 px-4 pt-3 text-xs text-blue-700 dark:text-blue-300">
              <FontAwesomeIcon icon={faSpinner} spin className="h-3.5 w-3.5" />
              Buscando el contrato de los archivos de esta página…
            </p>
          )}
          <TablaConEncabezadoFijo todasLasFilas={pag.todas} tabla="w-full text-left border-separate border-spacing-0 min-w-[2500px]">
            <thead className="bg-gray-50 dark:bg-gray-900 shadow-sm">
              <tr>
                <th className={`${TH_COLUMNAS} sticky left-0 z-[15] w-10 min-w-10 max-w-10`}>
                  <input
                    type="checkbox"
                    className="cursor-pointer accent-blue-600"
                    checked={allSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = !allSelected && filtradas.some((e) => selected.has(e.path));
                    }}
                    onChange={toggleSelectAll}
                    title={`Seleccionar los ${filtradas.length} archivos (todas las páginas, no sólo la que se ve)`}
                  />
                </th>
                <EncabezadosDelPadron th={TH_COLUMNAS} ordenProps={{ orden, onAlternar: alternar }} izquierda="left-10" documentosAdelante />
                {tipo === "para_firmar" && (
                  <th className={TH_COLUMNAS}>
                    <BotonOrden columna="firma" orden={orden} onAlternar={alternar} title="Ordenar por cuándo sale a la firma: lo más cercano primero">
                      Firma
                    </BotonOrden>
                  </th>
                )}
                <th className={`${TH_COLUMNAS} col-acciones`}>Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {pag.enTabla.map((e) => {
                const d = resuelto.get(e.path);
                const r = d?.contrato || null;
                const marcado = selected.has(e.path);
                const alTocar = (ev: React.MouseEvent<HTMLElement>) => {
                  if (r && esClicDeLaFila(ev)) verContrato?.(r, recargarTodo);
                };
                const archivo = (
                  <div className="flex flex-col items-start gap-1 min-w-0">
                    <button type="button" onClick={() => descargar(e)} title={`Descargar ${e.name}`} className="inline-flex items-center gap-1.5 text-[11px] text-gray-700 dark:text-gray-200 hover:underline max-w-[360px]">
                      <FontAwesomeIcon icon={faFilePdf} className={`h-3.5 w-3.5 shrink-0 ${esReciboDeSueldo(e.name) ? "text-amber-500" : "text-violet-600"}`} />
                      <span className="truncate">{e.name}</span>
                    </button>
                    {esReciboDeSueldo(e.name) && <span title="Es un recibo de sueldo: no sale de una Solicitud de contratación ni cuenta en el número de la bandeja. Se gestiona en Contratación › Recibos de sueldo." className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-tight whitespace-nowrap border bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800">Recibo de sueldo</span>}
                    {esDeOtroCircuito(e.name) && <span className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-tight whitespace-nowrap border bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-900/30 dark:text-sky-300 dark:border-sky-800">{etiquetaDelCircuito(e.name)}</span>}
                    <span className="text-[11px] text-gray-400 whitespace-nowrap" title="Cuándo entró a la carpeta y cuánto pesa">{fmtFecha(e.serverModified)} · {fmtTamanio(e.size)}</span>
                  </div>
                );
                return (
                  <tr key={e.path} onClick={alTocar} style={estiloDeSalida(salida.saliendo.has(e.path))} className={`group ${salida.saliendo.has(e.path) ? CLASE_SALIENDO : ""} hover:bg-gray-50 dark:hover:bg-gray-900/20 ${r && verContrato ? "cursor-pointer" : ""} ${marcado ? "bg-blue-50/60 dark:bg-blue-900/10" : ""}`}>
                    <td className="sticky left-0 z-[5] w-10 min-w-10 max-w-10 px-4 py-3 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-[#1c2634]">
                      <input type="checkbox" className="cursor-pointer accent-blue-600" checked={marcado} onChange={() => toggleSelected(e.path)} />
                    </td>
                    {r ? (
                      <CeldasDelPadron r={r} pendiente={false} vigente={isContractVigente(r.fecha_alta_contrato, r.fecha_baja_contrato, r.estadoContrato)} contratoFrames={padron!.contratoFrames} allEstados={padron!.allEstados} situacion={situacionDe.get(r)} lleva={llevaDe.get(r)} onCambio={recargarTodo} documentos={archivo} izquierda="left-10" documentosAdelante />
                    ) : (
                      <SinContrato persona={d?.persona || null} buscando={buscandoElContrato(e)} archivo={archivo} />
                    )}
                    {tipo === "para_firmar" && (
                      <td className="px-4 py-3">
                        <BadgeFirma e={bot.estados.get(e.name)} ahora={bot.ahora} />
                      </td>
                    )}
                    <td className="px-4 py-3" onClick={(ev) => ev.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1">
                        {tipo === "para_firmar" && ["error", "requiere_revision"].includes(bot.estados.get(e.name)?.estado || "") && (
                          <button type="button" onClick={() => void reencolar(e.name)} disabled={reencolando === e.name} title="Volver a encolar (lo valida otra vez: tipo, firmante, que siga en Outbox)" className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-green-100 dark:hover:bg-green-900/40 hover:text-green-700 dark:hover:text-green-400 transition-colors disabled:opacity-50">
                            <FontAwesomeIcon icon={reencolando === e.name ? faSpinner : faRotateRight} spin={reencolando === e.name} className="h-4 w-4" />
                          </button>
                        )}
                        {r ? (
                          <button type="button" onClick={() => editarContrato?.({ projectId: r.projectId, userId: r.userId, contractIndex: r.contractIndex }, recargarTodo)} disabled={!editarContrato} title="Editar este contrato" className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors disabled:opacity-50">
                            <FontAwesomeIcon icon={faEdit} className="h-4 w-4" />
                          </button>
                        ) : (
                          <button type="button" onClick={() => handleRename(e)} title="Este archivo no tiene contrato: renombrar el archivo" className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors">
                            <FontAwesomeIcon icon={faPen} className="h-4 w-4" />
                          </button>
                        )}
                        <button type="button" onClick={() => descargar(e)} disabled={descargando === e.path} title="Descargar el archivo" className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors disabled:opacity-50">
                          <FontAwesomeIcon icon={descargando === e.path ? faSpinner : faDownload} spin={descargando === e.path} className="h-4 w-4" />
                        </button>
                        <button type="button" onClick={() => handleDelete(e)} disabled={eliminando === e.path} title="Eliminar el archivo de Dropbox" className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-red-100 dark:hover:bg-red-900/40 hover:text-red-600 dark:hover:text-red-400 transition-colors disabled:opacity-50">
                          <FontAwesomeIcon icon={eliminando === e.path ? faSpinner : faTrash} spin={eliminando === e.path} className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TablaConEncabezadoFijo>
          <div className="px-3 pb-3">
            <Paginador pagina={pag.pagina} totalPaginas={pag.totalPaginas} total={pag.total} desde={pag.desde} mostrados={pag.visibles.length} onPagina={pag.setPagina} />
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700 shadow-sm overflow-clip">
          <TablaConEncabezadoFijo todasLasFilas={pag.todas} tabla="w-full text-left border-collapse">
            <thead className="bg-gray-50 dark:bg-gray-900 shadow-sm">
              <tr className="border-b border-gray-100 dark:border-gray-800">
                <th className="px-4 py-3 w-10 bg-gray-50 dark:bg-gray-900">
                  <input
                    type="checkbox"
                    className="cursor-pointer accent-blue-600"
                    checked={allSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = !allSelected && filtradas.some((e) => selected.has(e.path));
                    }}
                    onChange={toggleSelectAll}
                    title={`Seleccionar los ${filtradas.length} archivos (todas las páginas, no sólo la que se ve)`}
                  />
                </th>
                {/* La fecha primero: es por lo que se ordena y lo primero que se mira. */}
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900">
                  <BotonOrden columna="fecha" orden={orden} onAlternar={alternar}>
                    Fecha
                  </BotonOrden>
                </th>
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider bg-gray-50 dark:bg-gray-900">
                  <BotonOrden columna="contrato" orden={orden} onAlternar={alternar}>
                    Contrato
                  </BotonOrden>
                </th>
                {conCampania && <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900">Campaña</th>}
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900">
                  <BotonOrden columna="tamanio" orden={orden} onAlternar={alternar}>
                    Tamaño
                  </BotonOrden>
                </th>
                {tipo === "para_firmar" && (
                  <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900">
                    <BotonOrden columna="firma" orden={orden} onAlternar={alternar} title={orden?.columna === "firma" && !orden.porDefecto ? (orden.direccion === "asc" ? "De lo que sale antes a lo que sale después. Click: al revés." : "De lo que sale después a lo que sale antes. Click: quitar el orden.") : "Ordenar por cuándo sale a la firma: lo más cercano primero"}>
                      Firma
                    </BotonOrden>
                  </th>
                )}
                <th className="col-acciones px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider text-left bg-gray-50 dark:bg-gray-900">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {pag.enTabla.map((e) => (
                <tr key={e.path} style={estiloDeSalida(salida.saliendo.has(e.path))} className={`${salida.saliendo.has(e.path) ? CLASE_SALIENDO : ""} hover:bg-gray-50 dark:hover:bg-gray-900/20 ${selected.has(e.path) ? "bg-blue-50/60 dark:bg-blue-900/10" : ""}`}>
                  <td className="px-4 py-3">
                    <input type="checkbox" className="cursor-pointer accent-blue-600" checked={selected.has(e.path)} onChange={() => toggleSelected(e.path)} />
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">{fmtFecha(e.serverModified)}</td>
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
                      <FontAwesomeIcon icon={faFilePdf} className={`h-4 w-4 shrink-0 ${esReciboDeSueldo(e.name) ? "text-amber-500" : "text-violet-600"}`} />
                      <span className="truncate max-w-[520px]" title={e.name}>
                        {e.name}
                      </span>
                      {/* No sale de una Solicitud: se dice en la fila, para no confundirlo con un contrato del flujo. */}
                      {esReciboDeSueldo(e.name) && (
                        <span
                          title="Es un recibo de sueldo: no sale de una Solicitud de contratación ni cuenta en el número de la bandeja. Se gestiona en Contratación › Recibos de sueldo."
                          className="shrink-0 inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-tight whitespace-nowrap border bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800"
                        >
                          Recibo de sueldo
                        </span>
                      )}
                      {esDeOtroCircuito(e.name) && (
                        <span
                          title="Es el documento de una solicitud de vacaciones, de un pedido o de un compensatorio: firma por Dropbox Sign, no sale de una Solicitud de contratación ni cuenta en el número de la bandeja."
                          className="shrink-0 inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-tight whitespace-nowrap border bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-900/30 dark:text-sky-300 dark:border-sky-800"
                        >
                          {etiquetaDelCircuito(e.name)}
                        </span>
                      )}
                    </span>
                  </td>
                  {conCampania && (
                    <td className="px-4 py-3">
                      {campaniaDe?.[e.name] ? (
                        <Link to={`/vacations/campania?campaniaId=${encodeURIComponent(campaniaDe[e.name]._id)}`} title={`Elegida en la campaña «${campaniaDe[e.name].nombre}»: ver la campaña`} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold border bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:border-amber-800 hover:underline whitespace-nowrap">
                          <FontAwesomeIcon icon={faBullhorn} className="h-2.5 w-2.5" /> {campaniaDe[e.name].nombre}
                        </Link>
                      ) : (
                        <span className="text-xs text-gray-400">—</span>
                      )}
                    </td>
                  )}
                  <td className="px-4 py-3 text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">{fmtTamanio(e.size)}</td>
                  {tipo === "para_firmar" && (
                    <td className="px-4 py-3">
                      <BadgeFirma e={bot.estados.get(e.name)} ahora={bot.ahora} />
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      {/*
                        También en «Enviado a la firma» (antes era de solo lectura): borrar o renombrar
                        acá no toca la solicitud en Dropbox Sign, que ya tiene su copia; sirve para
                        sacar un archivo que se mandó mal.
                      */}
                      <>
                          {/* VOLVER A ENCOLAR (26/10/2026): un documento en «Error» o «Requiere revisión» vuelve a la cola desde su fila. */}
                          {tipo === "para_firmar" && ["error", "requiere_revision"].includes(bot.estados.get(e.name)?.estado || "") && (
                            <button type="button" onClick={() => void reencolar(e.name)} disabled={reencolando === e.name} title="Volver a encolar (lo valida otra vez: tipo, firmante, que siga en Outbox)" className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-green-100 dark:hover:bg-green-900/40 hover:text-green-700 dark:hover:text-green-400 transition-colors disabled:opacity-50">
                              <FontAwesomeIcon icon={reencolando === e.name ? faSpinner : faRotateRight} spin={reencolando === e.name} className="h-4 w-4" />
                            </button>
                          )}
                          <button type="button" onClick={() => descargar(e)} disabled={descargando === e.path} title="Descargar" className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors disabled:opacity-50">
                            <FontAwesomeIcon icon={descargando === e.path ? faSpinner : faDownload} spin={descargando === e.path} className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => handleRename(e)} title="Renombrar" className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors">
                            <FontAwesomeIcon icon={faPen} className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => handleDelete(e)} disabled={eliminando === e.path} title="Eliminar" className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-red-100 dark:hover:bg-red-900/40 hover:text-red-600 dark:hover:text-red-400 transition-colors disabled:opacity-50">
                            <FontAwesomeIcon icon={eliminando === e.path ? faSpinner : faTrash} spin={eliminando === e.path} className="h-4 w-4" />
                          </button>
                      </>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </TablaConEncabezadoFijo>
          <div className="px-3 pb-3">
            <Paginador pagina={pag.pagina} totalPaginas={pag.totalPaginas} total={pag.total} desde={pag.desde} mostrados={pag.visibles.length} onPagina={pag.setPagina} />
          </div>
        </div>
      )}
    </div>
  );
};
