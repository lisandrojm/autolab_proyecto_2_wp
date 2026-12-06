import React from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faDownload, faEdit, faTrash, faArrowUpRightFromSquare, faCircleInfo, faFilePdf, faFileSignature, faUpload, faSpinner, faChevronDown, faFileCode } from "@fortawesome/free-solid-svg-icons";
import { InfoModal } from "../ui/InfoModal";
import { Contract, type AltaArcaDelContrato } from "../../api/users";
import { dropboxAPI } from "../../api/dropbox";
import { ContratoFrameItem } from "../../api/contratosFrame";
import { plantillaDelContrato } from "@compartido/plantillaDelContrato";
import { Release } from "../../api/release";
import { releasesDelTipo } from "../../api/contratos";
import { textoCustomDeRelease, textoCustomUsable } from "@compartido/textoCustom";
import { InfoItem } from "../../api/info";
import { EstadoBadge, estadoImpositivoDe, EstadoSecundarioBadge, claveEstado } from "../EstadoSelect";
import { useEstadoCatalogStore } from "../../stores/estadoCatalogStore";
import { getImageUrl, downloadFileFromUrl } from "../../utils/imageHelpers";
import { sweetAlert } from "../../utils/sweetAlert";
import { esContratoVigente, fechaISO, hoyISO } from "../../utils/contratoVigencia";
import { LinkSiPuede } from "../LinkSiPuede";

/** Empresa vinculada al proyecto (id + razón social) para elegir con cuál descargar. */
export interface EmpresaOption {
  id: string;
  label: string;
}

/**
 * Botón de descarga que, si el proyecto tiene más de una empresa, abre un menú para elegir con cuál
 * generar el documento. Con 0 o 1 empresa descarga directo (usando esa empresa o el fallback del backend).
 */
export const DownloadMenu: React.FC<{ empresas: EmpresaOption[]; onDownload: (empresaId?: string) => void; title: string }> = ({ empresas, onDownload, title }) => {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  if (empresas.length <= 1) {
    return (
      <button
        type="button"
        onClick={() => onDownload(empresas[0]?.id)}
        title={title}
        className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors shrink-0"
      >
        <FontAwesomeIcon icon={faDownload} className="h-4 w-4" />
      </button>
    );
  }

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title="Elegir empresa para descargar"
        className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors"
      >
        <FontAwesomeIcon icon={faDownload} className="h-4 w-4" />
      </button>
      {open && (
        // Se abre hacia arriba: las tarjetas suelen quedar al pie del modal y el menú se cortaba.
        <div className="absolute right-0 bottom-full z-50 mb-1 w-56 max-h-60 overflow-auto rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-lg py-1">
          <p className="px-3 py-1.5 text-xs font-semibold text-gray-400 uppercase tracking-wider">Descargar con:</p>
          {empresas.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => {
                setOpen(false);
                onDownload(e.id);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
            >
              <FontAwesomeIcon icon={faDownload} className="h-3.5 w-3.5 text-gray-400 shrink-0" />
              <span className="truncate">{e.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/** Badge "No se envía a firmar": reemplaza el botón de descarga cuando el Contrato/ReleaseTipo lo tiene destildado. */
const NoSeEnviaAFirmar: React.FC = () => (
  <span
    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-gray-50 text-gray-500 dark:bg-gray-700/30 dark:text-gray-400 border border-gray-200 dark:border-gray-700 shrink-0 whitespace-nowrap"
    title="Este documento no se envía a firmar"
  >
    <FontAwesomeIcon icon={faFileSignature} className="h-2.5 w-2.5" />
    No se envía a firmar
  </span>
);

export const formatMoney = (n?: number): string => (n != null && !isNaN(n) ? `$${Number(n).toLocaleString("es-AR")}` : "-");

export const formatDate = (s?: string): string => {
  if (!s) return "";
  if (/^\d{2}\/\d{2}\/\d{4}/.test(s)) return s.slice(0, 10);
  // Fechas "YYYY-MM-DD" (o ISO): armar DD/MM/YYYY con la parte de fecha tal cual, sin new Date().
  // new Date("2026-03-17") se interpreta como UTC medianoche y en AR (UTC-3) retrocede al día anterior.
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(s);
  if (isNaN(d.getTime())) return s;
  return d.toLocaleDateString("es-AR");
};

/**
 * Un contrato está vigente si ya arrancó (Alta <= hoy) y no terminó (sin Baja, o Baja >= hoy).
 * Delega en el criterio único de la plataforma (`utils/contratoVigencia.ts`) para no duplicarlo.
 */
/**
 * Vigencia para filas que traen el contrato desarmado (alta, baja y estado sueltos).
 *
 * Antes recibía sólo las fechas y armaba un contrato SIN `estadoContrato`: desde que la vigencia sale
 * del estado (19/11/2026) eso daba «No vigente» en todo el panel de Contratos (lo vio el usuario el
 * 30/11 con un contrato del 12/10 al 18/12). Ahora se pasa el estado. Si no llega —un server que todavía
 * no lo manda—, se decide por las fechas como antes del 19/11, en vez de marcar todo como no vigente.
 */
export const isContractVigente = (alta?: string, baja?: string, estado?: string | null): boolean => {
  if (estado) return esContratoVigente({ fecha_alta_contrato: alta, fecha_baja_contrato: baja, estadoContrato: estado });
  const hoy = hoyISO();
  const a = fechaISO(alta);
  const b = fechaISO(baja);
  return !!a && a <= hoy && (!b || b >= hoy);
};

/** Ver `plantillaDelContrato`: la misma búsqueda que usa el server para saber el trámite de un contrato. */
export const findTemplate = (contract: Contract, contratoFrames: ContratoFrameItem[]): ContratoFrameItem | null => plantillaDelContrato(contract, contratoFrames);

/**
 * Estado impositivo (ARCA/Servicios) vinculado al Tipo de Contrato de este contrato, si tiene uno
 * (a través de su Plantilla). Se usa tanto para el badge de la tarjeta como para la columna "Estado
 * impositivo" de las tablas de Gestionar Equipo y Contratos.
 */
export const estadoImpositivoDelContrato = (contract: Contract, contratoFrames: ContratoFrameItem[], estados: InfoItem[]): InfoItem | null => {
  const template = findTemplate(contract, contratoFrames);
  if (!template) return null;
  const vinculados = estados.filter((e) => ((e.data as any)?.contratoFrameIds || []).includes(template._id));
  return estadoImpositivoDe(vinculados);
};

/**
 * El contrato se puede generar si la plantilla tiene contenido REAL redactado. El editor devuelve
 * "<p></p>" cuando está vacío (truthy como string), así que se mira el texto sin etiquetas.
 *
 * Una plantilla CUSTOM no tiene contenido propio (sólo el placeholder): el texto es del trámite. Se
 * deja generar, y si el trámite todavía no tiene texto, el server lo dice (ver `@compartido/textoCustom`).
 */
export const templateHasContent = (cf: ContratoFrameItem | null): boolean =>
  !!cf?.esCustom ||
  !!cf?.content && cf.content.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim().length > 0;


type CategoriaAltaDocumento = "afip" | "servicios" | null;

/**
 * Categoría (ARCA/Servicios) del Estado impositivo, para el título por defecto del bloque de alta.
 * Se ancla al `tipoImpositivo` (el trámite: Alta temprana de ARCA / Constancia de CUIT), que es el
 * identificador estable. Para estados viejos sin `tipoImpositivo` cae al nombre canónico como respaldo.
 * Devuelve null solo si NO hay estado impositivo: cualquier estado impositivo ofrece la subida del PDF.
 */
const categoriaAltaDocumentoDe = (estadoImpositivo: { name: string; data?: { tipoImpositivo?: string } } | null): CategoriaAltaDocumento => {
  if (!estadoImpositivo) return null;
  const tipo = estadoImpositivo.data?.tipoImpositivo;
  if (tipo === "alta_temprana_afip") return "afip";
  if (tipo === "constancia_cuit") return "servicios";
  // Respaldo para estados impositivos previos a `tipoImpositivo`: por clave canónica del nombre.
  const clave = claveEstado(estadoImpositivo.name);
  if (clave === "afip") return "afip";
  return "servicios"; // impositivo sin trámite ni nombre reconocido: igual se ofrece la subida.
};

export interface ContractCardProps {
  contract: Contract;
  contratoFrames: ContratoFrameItem[];
  /** Releases ACTIVOS a ofrecer para descargar en la tarjeta. */
  activeReleases: Release[];
  /** Empresas del proyecto; si el contrato tiene una empresa fija guardada, esa tiene prioridad. */
  contratoEmpresas?: EmpresaOption[];
  releaseEmpresas?: EmpresaOption[];
  /** Resalta la tarjeta en azul y muestra el badge "Último contrato". */
  isLatest?: boolean;
  /**
   * Arranca plegada: se ve el encabezado (cargo, tipo, fechas y badges) y el resto —importe,
   * acciones y los bloques de documentos— aparece al abrirla.
   *
   * Es para las listas donde el que importa es UNO y los demás son historia: con cuatro o cinco
   * contratos desplegados hay que scrollear la ficha entera para llegar al que rige. Plegada la
   * tarjeta sigue diciendo de qué contrato se trata, que es lo que hace falta para decidir si vale
   * la pena abrirla.
   */
  colapsable?: boolean;
  /** Badges extra antes de vigencia/estado (p. ej. cliente y proyecto en la vista cross-proyecto). */
  extraBadges?: React.ReactNode;
  /** Abre el editor del miembro precargado con ESTE contrato. También lo usa "Contrato inexistente". */
  onEdit?: () => void;
  onDelete?: () => void;
  editTitle?: string;
  deleteTitle?: string;
  onDownloadContract: (empresaId?: string) => void;
  onDownloadRelease: (release: Release, empresaId?: string) => void;
  /** Sube (o reemplaza) el PDF de "Alta ARCA"/"Alta Servicios" de este contrato. */
  onUploadAltaDocumento?: (file: File) => Promise<void>;
  /**
   * Abre el JSON del Padrón de ARCA con la constancia de CUIT de este contrato (03/12/2026). Sólo se muestra el
   * bloque si el tipo de contrato pide validar el CUIT (trámite Constancia de CUIT y «Valida el CUIT» prendido).
   */
  onVerConstanciaCuit?: () => Promise<void>;
  /**
   * El alta temprana de ARCA del contrato (03/12/2026): `undefined` = no se sabe (no se pidió), `null` = el sistema no
   * la presentó ni la adoptó. Con documento, se descarga desde la tarjeta.
   */
  altaArca?: AltaArcaDelContrato | null | "cargando";
}

/**
 * Tarjeta de contrato compartida por el modal de contratos del proyecto (Gestionar equipo) y el de
 * gestión de contratos cross-proyecto: mismo layout, badges, bloques Contrato|Empresa y Release|Empresa.
 */
export const ContractCard: React.FC<ContractCardProps> = ({
  contract,
  contratoFrames,
  activeReleases,
  contratoEmpresas = [],
  releaseEmpresas = [],
  isLatest = false,
  colapsable = false,
  extraBadges,
  onEdit,
  onDelete,
  editTitle = "Editar contrato",
  deleteTitle = "Eliminar",
  onDownloadContract,
  onDownloadRelease,
  onUploadAltaDocumento,
  onVerConstanciaCuit,
  altaArca,
}) => {
  const [showInexistenteInfo, setShowInexistenteInfo] = React.useState(false);
  /** Solo aplica si la tarjeta es `colapsable`; si no lo es, está siempre desplegada. */
  const [desplegada, setDesplegada] = React.useState(false);
  const abierta = !colapsable || desplegada;
  const [uploadingAltaDocumento, setUploadingAltaDocumento] = React.useState(false);
  const [downloadingAltaDocumento, setDownloadingAltaDocumento] = React.useState(false);
  const altaDocumentoInputRef = React.useRef<HTMLInputElement>(null);

  // Catálogo de Estados (Configuración → Estados): ya se carga una sola vez por sesión (lo dispara
  // también EstadoBadge), acá se usa para saber qué Estado impositivo (ARCA/Servicios) tiene la plantilla.
  const estadosCatalog = useEstadoCatalogStore((s) => s.estados);
  const ensureEstadosLoaded = useEstadoCatalogStore((s) => s.ensureLoaded);
  React.useEffect(() => {
    ensureEstadosLoaded();
  }, [ensureEstadosLoaded]);

  const cargo = contract.nombre_rol_frame || (contract as any).nombre_cargo || "Contrato";
  const template = findTemplate(contract, contratoFrames);
  const existeTemplate = !!template; // la plantilla existe en contratos-frame (aunque esté vacía)
  const canDownloadContract = templateHasContent(template);
  // Estado impositivo vinculado a ESTA plantilla → de ahí sale el badge secundario ("Servicios"/"Alta de ARCA").
  const estadoImpositivo = estadoImpositivoDelContrato(contract, contratoFrames, estadosCatalog);
  const categoriaAltaDocumento = categoriaAltaDocumentoDe(estadoImpositivo);
  const tituloAltaDocumento = estadoImpositivo?.data?.etiquetaSecundaria?.trim() || (categoriaAltaDocumento === "afip" ? "Alta ARCA" : "Documento de Servicios");
  const tipoContrato = contract.nombre_contrato || template?.data?.nombre || template?.name || "Contrato";
  /*
    LA CONSTANCIA DE CUIT (03/12/2026, pedido del usuario: «un link al json de la persona con la constancia de cuit
    de afip, siempre y cuando se le requiera al tipo de contrato»). Se requiere cuando el trámite del tipo es la
    Constancia de CUIT y el tipo no tiene apagado «Valida el CUIT» (ver `quedaContratadoAlCrearse` en el server).
  */
  const pideConstanciaCuit = estadoImpositivo?.data?.tipoImpositivo === "constancia_cuit" && (typeof template?.contratoId === "object" ? (template.contratoId?.data as any)?.validaCuit !== false : true);
  const [abriendoConstancia, setAbriendoConstancia] = React.useState(false);
  const [bajandoAltaArca, setBajandoAltaArca] = React.useState(false);
  /* El PDF vive en Dropbox (en la carpeta del circuito donde esté hoy): el link vence, se pide al tocar. */
  /** `altaArca` sin el «cargando»: lo que se sabe del alta, o null. */
  const alta = altaArca && altaArca !== "cargando" ? altaArca : null;
  const descargarAltaArca = async () => {
    const doc = alta?.documento;
    if (!doc?.path) return;
    setBajandoAltaArca(true);
    try {
      const link = await dropboxAPI.tempLink(doc.path, true);
      await downloadFileFromUrl(link, doc.nombre || doc.path.split("/").pop() || "alta-temprana-arca.pdf");
    } catch (e: any) {
      sweetAlert.error("Error", e?.response?.data?.error || "No se pudo descargar el alta temprana de Dropbox.");
    } finally {
      setBajandoAltaArca(false);
    }
  };
  const verConstanciaCuit = async () => {
    if (!onVerConstanciaCuit) return;
    setAbriendoConstancia(true);
    try {
      await onVerConstanciaCuit();
    } finally {
      setAbriendoConstancia(false);
    }
  };
  // Sin Contrato vinculado (aún no populado) se asume que sí se envía, para no ocultar la descarga de golpe.
  const contratoRequiereFirma = typeof template?.contratoId === "object" ? template.contratoId?.data?.requiereFirma !== false : true;
  // «Se envía a firmar el release» del Tipo de Contrato: el release se descarga para firma sólo si lo piden su tipo de release Y este.
  const tipoPideFirmaRelease = typeof template?.contratoId === "object" ? template.contratoId?.data?.requiereFirmaRelease !== false : true;

  /*
    LOS RELEASES DE ESTE CONTRATO, NO TODOS LOS DEL TENANT (15/11/2026). Misma regla que Generar Documentos:
    si su tipo de contrato tiene releases asignados, sólo esos (`releasesDelTipo`); y un release custom
    sólo si este contrato tiene su texto escrito. El texto se mira cuando el contrato lo trae: la tabla
    del equipo no lo manda (pesa), y ahí el custom del tipo se deja, como antes.
  */
  const tipoDelContrato: { _id?: string } | null = (contract as any).contrato_id
    ? { _id: String((contract as any).contrato_id) }
    : typeof template?.contratoId === "object" && template?.contratoId
      ? { _id: String((template.contratoId as { _id?: string })._id || "") }
      : typeof template?.contratoId === "string"
        ? { _id: template.contratoId }
        : null;
  const textosCustom = (contract as any).contenidoCustomReleases as { releaseId: string; content: string }[] | undefined;
  const releasesDelContrato = releasesDelTipo(activeReleases, tipoDelContrato).filter((r) => !r.esCustom || !Array.isArray(textosCustom) || textoCustomUsable(textoCustomDeRelease(textosCustom, r._id)));

  // Empresa efectiva por-contrato: si el contrato tiene una empresa guardada, se usa SOLO esa
  // (descarga directa con ella); si no, se ofrecen todas las empresas del proyecto para elegir.
  const savedContratoEmpresaId = contract.empresaContratoId ? String(contract.empresaContratoId) : "";
  const savedContratoEmpresaLabel = contract.nombre_empresa_contrato || contratoEmpresas.find((e) => e.id === savedContratoEmpresaId)?.label || savedContratoEmpresaId;
  const effectiveContratoEmpresas: EmpresaOption[] = savedContratoEmpresaId ? [{ id: savedContratoEmpresaId, label: savedContratoEmpresaLabel }] : contratoEmpresas;

  const savedReleaseEmpresaId = contract.empresaReleaseId ? String(contract.empresaReleaseId) : "";
  const savedReleaseEmpresaLabel = contract.nombre_empresa_release || releaseEmpresas.find((e) => e.id === savedReleaseEmpresaId)?.label || savedReleaseEmpresaId;
  const effectiveReleaseEmpresas: EmpresaOption[] = savedReleaseEmpresaId ? [{ id: savedReleaseEmpresaId, label: savedReleaseEmpresaLabel }] : releaseEmpresas;

  const contratoEmpresa = effectiveContratoEmpresas.map((e) => e.label).join(" | ");
  const dateRange = `${formatDate(contract.fecha_alta_contrato)}${contract.fecha_baja_contrato ? ` - ${formatDate(contract.fecha_baja_contrato)}` : ""}`;
  const vigente = esContratoVigente(contract);
  const cardClass = isLatest
    ? "border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20"
    : "border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/40";
  const dividerClass = isLatest ? "border-blue-200/70 dark:border-blue-800/70" : "border-gray-200/70 dark:border-gray-700/70";

  const handleAltaDocumentoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // permite volver a elegir el mismo archivo si hay que reintentar
    if (!file || !onUploadAltaDocumento) return;
    if (file.type !== "application/pdf") {
      sweetAlert.error("Formato no válido", "Solo se permiten archivos PDF.");
      return;
    }
    if (contract.altaDocumentoUrl) {
      const confirm = await sweetAlert.confirm("Reemplazar documento", `Ya hay un documento cargado (${contract.altaDocumentoNombre || tituloAltaDocumento}). Si continuás, se reemplazará por el nuevo archivo.`, "Sí, reemplazar", "Cancelar");
      if (!confirm.isConfirmed) return;
    }
    try {
      setUploadingAltaDocumento(true);
      await onUploadAltaDocumento(file);
    } catch {
      sweetAlert.error("Error", "No se pudo subir el documento.");
    } finally {
      setUploadingAltaDocumento(false);
    }
  };

  const handleDownloadAltaDocumento = async () => {
    if (!contract.altaDocumentoUrl) return;
    try {
      setDownloadingAltaDocumento(true);
      await downloadFileFromUrl(contract.altaDocumentoUrl, contract.altaDocumentoNombre || `${tituloAltaDocumento}.pdf`);
    } catch {
      sweetAlert.error("Error", "No se pudo descargar el documento.");
    } finally {
      setDownloadingAltaDocumento(false);
    }
  };

  return (
    <>
      <div className={`rounded-xl border ${cardClass} p-4`}>
        {/* Plegable: el encabezado entero es el botón, no una flechita de 16px al costado. */}
        <div
          className={`flex items-start justify-between gap-3 ${colapsable ? "cursor-pointer select-none" : ""}`}
          onClick={colapsable ? () => setDesplegada((v) => !v) : undefined}
          role={colapsable ? "button" : undefined}
          tabIndex={colapsable ? 0 : undefined}
          aria-expanded={colapsable ? abierta : undefined}
          onKeyDown={
            colapsable
              ? (e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setDesplegada((v) => !v);
                  }
                }
              : undefined
          }
        >
          <div className="min-w-0 flex items-start gap-2">
            {colapsable && <FontAwesomeIcon icon={faChevronDown} className={`h-3 w-3 mt-2 shrink-0 text-gray-400 transition-transform ${abierta ? "rotate-180" : ""}`} />}
            <div className="min-w-0">
              <h4 className="text-lg font-bold text-gray-900 dark:text-white truncate">{cargo}</h4>
              {contract.nombre_contrato && <p className="text-sm text-gray-600 dark:text-gray-300">{contract.nombre_contrato}</p>}
            </div>
          </div>
          {dateRange.trim() && <span className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap shrink-0">{dateRange}</span>}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          {extraBadges}
          {isLatest && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold uppercase bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
              Último contrato
            </span>
          )}
          <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold uppercase ${vigente ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"}`}>
            {vigente ? "Vigente" : "No vigente"}
          </span>
          {!existeTemplate ? (
            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold uppercase bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 border border-red-200 dark:border-red-800">
              Contrato inexistente
            </span>
          ) : (
            <EstadoSecundarioBadge estado={estadoImpositivo} />
          )}
          {contract.nombre_estado_empleado && <EstadoBadge name={contract.nombre_estado_empleado} />}
        </div>

        {/* De acá para abajo es lo que se pliega: importe, acciones y los bloques de documentos.
            El encabezado y los badges quedan siempre a la vista para poder identificar el contrato
            sin tener que abrirlo. */}
        {abierta && (
          <>
            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-base font-semibold text-gray-900 dark:text-white">{formatMoney(contract.sueldo_mano)}</span>
              <div className="flex items-center gap-1">
                {onEdit && (
                  <button type="button" onClick={onEdit} title={editTitle} className="p-2 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors">
                    <FontAwesomeIcon icon={faEdit} className="h-4 w-4" />
                  </button>
                )}
                {onDelete && (
                  <button type="button" onClick={onDelete} title={deleteTitle} className="p-2 rounded text-gray-600 dark:text-gray-300 hover:bg-red-50 dark:hover:bg-red-900/30 hover:text-red-600 dark:hover:text-red-400 transition-colors">
                    <FontAwesomeIcon icon={faTrash} className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Documento de "Alta" (ARCA/Servicios): para CUALQUIER estado impositivo, sin importar el
                estado actual del contrato. El título sale del badge secundario o de la categoría. */}
            {/* Las altas de ARCA ya no se suben a mano (03/12/2026, pedido del usuario: «eso es viejo»): se descargan abajo. */}
            {estadoImpositivo && (categoriaAltaDocumento !== "afip" || altaArca === undefined) && (
              <div className={`mt-3 pt-3 border-t ${dividerClass}`}>
                <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">{tituloAltaDocumento}</p>
                <div className="flex items-center justify-between gap-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-2.5 py-1.5">
                  {contract.altaDocumentoUrl ? (
                    <a
                      href={getImageUrl(contract.altaDocumentoUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-gray-700 dark:text-gray-200 flex items-center gap-1.5 min-w-0 hover:underline"
                      title={contract.altaDocumentoNombre || tituloAltaDocumento}
                    >
                      <FontAwesomeIcon icon={faFilePdf} className="h-4 w-4 text-violet-600 shrink-0" />
                      <span className="truncate">{contract.altaDocumentoNombre || "Ver documento"}</span>
                    </a>
                  ) : (
                    <span className="text-sm text-gray-400 dark:text-gray-500 flex items-center gap-1.5 min-w-0">
                      <FontAwesomeIcon icon={faFilePdf} className="h-4 w-4 shrink-0" />
                      <span className="truncate">Sin documento cargado</span>
                    </span>
                  )}
                  {contract.altaDocumentoUrl && (
                    <button
                      type="button"
                      onClick={handleDownloadAltaDocumento}
                      disabled={downloadingAltaDocumento}
                      title="Descargar documento"
                      className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <FontAwesomeIcon icon={downloadingAltaDocumento ? faSpinner : faDownload} spin={downloadingAltaDocumento} className="h-4 w-4" />
                    </button>
                  )}
                  {onUploadAltaDocumento && (
                    <>
                      <button
                        type="button"
                        onClick={() => altaDocumentoInputRef.current?.click()}
                        disabled={uploadingAltaDocumento}
                        title={contract.altaDocumentoUrl ? "Reemplazar documento" : "Subir PDF"}
                        className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <FontAwesomeIcon icon={uploadingAltaDocumento ? faSpinner : faUpload} spin={uploadingAltaDocumento} className="h-4 w-4" />
                      </button>
                      <input ref={altaDocumentoInputRef} type="file" accept="application/pdf" className="hidden" onChange={handleAltaDocumentoSelected} />
                    </>
                  )}
                </div>
              </div>
            )}

            {categoriaAltaDocumento === "afip" && altaArca !== undefined && (
              <div className={`mt-3 pt-3 border-t ${dividerClass}`}>
                <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Alta temprana de ARCA</p>
                <div className="flex items-center justify-between gap-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-2.5 py-1.5">
                  {altaArca === "cargando" && !contract.altaDocumentoUrl ? (
                    <span className="text-sm text-gray-400 flex items-center gap-1.5"><FontAwesomeIcon icon={faSpinner} spin className="h-3.5 w-3.5" /> Buscando el alta…</span>
                  ) : !alta?.documento?.path && contract.altaDocumentoUrl ? (
                    <>
                      {/* Un PDF subido a mano antes (lo viejo): se sigue pudiendo bajar. */}
                      <span className="text-sm text-gray-700 dark:text-gray-200 flex items-center gap-1.5 min-w-0" title={contract.altaDocumentoNombre || "Alta temprana"}>
                        <FontAwesomeIcon icon={faFilePdf} className="h-4 w-4 text-violet-600 shrink-0" />
                        <span className="truncate">{contract.altaDocumentoNombre || "Alta temprana"}</span>
                      </span>
                      <button type="button" onClick={handleDownloadAltaDocumento} disabled={downloadingAltaDocumento} title="Descargar el alta temprana de ARCA" className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors shrink-0 disabled:opacity-50 disabled:cursor-wait">
                        <FontAwesomeIcon icon={downloadingAltaDocumento ? faSpinner : faDownload} spin={downloadingAltaDocumento} className="h-4 w-4" />
                      </button>
                    </>
                  ) : alta?.documento?.path ? (
                    <>
                      <span className="text-sm text-gray-700 dark:text-gray-200 flex items-center gap-1.5 min-w-0" title={alta!.documento.path}>
                        <FontAwesomeIcon icon={faFilePdf} className="h-4 w-4 text-violet-600 shrink-0" />
                        <span className="truncate">{alta!.documento.nombre || "Alta temprana"}</span>
                        {alta!.documento.etiquetaCarpeta && <span className="text-[11px] text-gray-400 whitespace-nowrap">{alta!.documento.etiquetaCarpeta}</span>}
                      </span>
                      <button type="button" onClick={descargarAltaArca} disabled={bajandoAltaArca} title="Descargar el alta temprana de ARCA" className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors shrink-0 disabled:opacity-50 disabled:cursor-wait">
                        <FontAwesomeIcon icon={bajandoAltaArca ? faSpinner : faDownload} spin={bajandoAltaArca} className="h-4 w-4" />
                      </button>
                    </>
                  ) : (
                    <span className="text-sm text-gray-400 dark:text-gray-500 flex items-center gap-1.5 min-w-0">
                      <FontAwesomeIcon icon={faFilePdf} className="h-4 w-4 shrink-0" />
                      <span className="truncate">
                        {alta ? (alta.estado === "presentada" || alta.estado === "constancia_pendiente" ? "Presentada: la constancia todavía no se bajó de ARCA" : "La constancia no está en ninguna carpeta del circuito") : "El sistema no presentó esta alta (anterior o hecha a mano en ARCA)"}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            )}

            {pideConstanciaCuit && (
              <div className={`mt-3 pt-3 border-t ${dividerClass}`}>
                <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Constancia de CUIT</p>
                <div className="flex items-center justify-between gap-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-2.5 py-1.5">
                  {(contract as any).constanciaAfipDropboxSubidaAt ? (
                    <button
                      type="button"
                      onClick={verConstanciaCuit}
                      disabled={abriendoConstancia || !onVerConstanciaCuit}
                      title="Abrir en Dropbox el JSON del Padrón de ARCA que confirma el CUIT"
                      className="text-sm text-gray-700 dark:text-gray-200 flex items-center gap-1.5 min-w-0 hover:underline disabled:opacity-50 disabled:cursor-wait"
                    >
                      <FontAwesomeIcon icon={abriendoConstancia ? faSpinner : faFileCode} spin={abriendoConstancia} className="h-4 w-4 text-violet-600 shrink-0" />
                      <span className="truncate">JSON del Padrón</span>
                      <span className="text-xs text-gray-400 whitespace-nowrap">{new Date((contract as any).constanciaAfipDropboxSubidaAt).toLocaleDateString("es-AR")}</span>
                    </button>
                  ) : (
                    <span className="text-sm text-gray-400 dark:text-gray-500 flex items-center gap-1.5 min-w-0">
                      <FontAwesomeIcon icon={faFileCode} className="h-4 w-4 shrink-0" />
                      <span className="truncate">
                        {(contract as any).constanciaAfipEstado ? `Sin constancia: ARCA dijo «${(contract as any).constanciaAfipEstado}»` : "CUIT sin validar todavía"}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Contrato: descarga con el nombre del tipo de contrato */}
            <div className={`mt-3 pt-3 border-t ${dividerClass}`}>
              <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Contrato | Empresa</p>
              <div className="flex items-center justify-between gap-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-2.5 py-1.5">
                <span className="text-sm text-gray-700 dark:text-gray-200 flex items-center gap-1.5 flex-wrap min-w-0" title={contratoEmpresa ? `${tipoContrato} | ${contratoEmpresa}` : tipoContrato}>
                  <FontAwesomeIcon icon={faFilePdf} className="h-4 w-4 text-violet-600 shrink-0" />
                  <span className="truncate">{tipoContrato}</span>
                  {effectiveContratoEmpresas.map((emp) => (
                    <span key={emp.id} className="inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-bold bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-800/50 shrink-0" title={savedContratoEmpresaId ? "Empresa fija del contrato" : "Empresa del proyecto"}>
                      {emp.label}
                    </span>
                  ))}
                </span>
                {!contratoRequiereFirma ? (
                  <NoSeEnviaAFirmar />
                ) : canDownloadContract ? (
                  <DownloadMenu empresas={effectiveContratoEmpresas} onDownload={onDownloadContract} title="Descargar contrato" />
                ) : existeTemplate ? (
                  // La plantilla existe pero está vacía → redactarla en /contratos-frame.
                  <div className="flex items-center gap-2 shrink-0">
                    <LinkSiPuede
                      sinPermiso="texto"
                      to={`/contratos-frame?edit=${template!._id}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400 hover:underline"
                      title="Redactar el contenido de esta plantilla de contrato"
                    >
                      Sin contenido
                      <FontAwesomeIcon icon={faArrowUpRightFromSquare} className="h-3 w-3" />
                    </LinkSiPuede>
                    <span className="p-1.5 text-gray-400 dark:text-gray-500 opacity-40 cursor-not-allowed" title="La plantilla de este tipo de contrato no tiene contenido redactado">
                      <FontAwesomeIcon icon={faDownload} className="h-4 w-4" />
                    </span>
                  </div>
                ) : (
                  // El tipo de contrato no existe como plantilla → info (qué hacer) + link a editar el miembro.
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowInexistenteInfo(true)}
                      className="text-red-500 hover:text-red-600 transition-colors"
                      title="Qué significa 'Contrato inexistente'"
                      aria-label="Información: contrato inexistente"
                    >
                      <FontAwesomeIcon icon={faCircleInfo} className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={onEdit}
                      disabled={!onEdit}
                      className="inline-flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400 hover:underline disabled:no-underline disabled:cursor-default"
                      title="Editar el miembro para asignar un contrato existente"
                    >
                      Contrato inexistente
                      <FontAwesomeIcon icon={faArrowUpRightFromSquare} className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Releases: lista con descarga directa */}
            <div className={`mt-3 pt-3 border-t ${dividerClass}`}>
              <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Release | Empresa</p>
              {releasesDelContrato.length === 0 ? (
                <p className="text-xs text-gray-500">No hay releases disponibles.</p>
              ) : (
                <div className="space-y-1.5">
                  {releasesDelContrato.map((r) => {
                    const releaseEmpresa = effectiveReleaseEmpresas.map((e) => e.label).join(" | ");
                    // Sin ReleaseTipo vinculado (aún no populado) se asume que sí se envía, para no ocultar la descarga de golpe.
                    const releaseRequiereFirma = tipoPideFirmaRelease && (typeof r.releaseTipoId === "object" ? r.releaseTipoId?.requiereFirma !== false : true);
                    return (
                      <div key={r._id} className="flex items-center justify-between gap-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-2.5 py-1.5">
                        <span className="text-sm text-gray-700 dark:text-gray-200 flex items-center gap-1.5 flex-wrap min-w-0" title={releaseEmpresa ? `${r.name} | ${releaseEmpresa}` : r.name}>
                          <FontAwesomeIcon icon={faFilePdf} className="h-4 w-4 text-violet-600 shrink-0" />
                          <span className="truncate">{r.name}</span>
                          {effectiveReleaseEmpresas.map((emp) => (
                            <span key={emp.id} className="inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-bold bg-teal-50 dark:bg-teal-900/20 text-teal-700 dark:text-teal-400 border border-teal-100 dark:border-teal-800/50 shrink-0" title={savedReleaseEmpresaId ? "Empresa fija del release" : "Empresa del proyecto"}>
                              {emp.label}
                            </span>
                          ))}
                        </span>
                        {releaseRequiereFirma ? (
                          <DownloadMenu empresas={effectiveReleaseEmpresas} onDownload={(empresaId) => onDownloadRelease(r, empresaId)} title="Descargar release" />
                        ) : (
                          <NoSeEnviaAFirmar />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <InfoModal
        isOpen={showInexistenteInfo}
        onClose={() => setShowInexistenteInfo(false)}
        title="Contrato inexistente"
        subtitle="Qué significa y cómo resolverlo"
        size="sm"
        zIndex={100}
        actions={[{ label: "Entendido", onClick: () => setShowInexistenteInfo(false), variant: "primary" }]}
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
            El tipo de contrato de esta persona <strong>no existe como plantilla</strong> en Plantillas | Contratos,
            así que no se puede generar el PDF para enviar a firmar.
          </p>
          <ul className="space-y-3">
            <li className="flex items-start gap-3">
              <div className="mt-1.5 w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
              <span className="text-sm text-gray-700 dark:text-gray-300">
                Editá el miembro (el link <strong>"Contrato inexistente"</strong> abre <strong>Configurar Miembro</strong>) y
                elegí un <strong>tipo de contrato existente</strong> en el selector.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <div className="mt-1.5 w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
              <span className="text-sm text-gray-700 dark:text-gray-300">
                Si el tipo que necesitás no está en la lista, creá su plantilla en <strong>Plantillas | Contratos</strong> y volvé a asignarla.
              </span>
            </li>
          </ul>
        </div>
      </InfoModal>
    </>
  );
};

export default ContractCard;
