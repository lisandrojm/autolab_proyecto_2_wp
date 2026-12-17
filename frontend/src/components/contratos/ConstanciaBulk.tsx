import React, { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowUpRightFromSquare, faSpinner, faCheck, faTriangleExclamation, faLandmark, faBug, faCircleInfo, faTrash } from "@fortawesome/free-solid-svg-icons";
import { ContractOverviewRow } from "../../api/users";
import { afipAPI, ResultadoConsultaPadron } from "../../api/afip";
import { sweetAlert } from "../../utils/sweetAlert";
import { Modal } from "../ui/Modal";
import { cuitEsValido } from "../../utils/cuit";
import { constanciaConTerceros, type CuitParaConstancia, type TipoCuitConstancia } from "@compartido/cuentasDeTerceros";

/*
  LOS CUIT QUE VALIDA LA CONSTANCIA DE CUIT (13/12/2026): el de la persona y/o los de los terceros
  que facturan y cobran por ella (`cuitsParaConstancia`, la misma regla que el server). Una fila de
  antes de esto, sin la lista, valida el CUIT de la persona como siempre.
*/
export const cuitsDeLaFila = (row: ContractOverviewRow): CuitParaConstancia[] =>
  row.cuitsParaConstancia && row.cuitsParaConstancia.length > 0 ? row.cuitsParaConstancia : [{ cuit: String(row.cuit || "").replace(/\D/g, ""), tipo: "personal" }];

/** ¿Se pueden consultar todos los CUIT de la fila? Uno inválido frena el contrato entero. */
export const cuitsValidosDeLaFila = (row: ContractOverviewRow): boolean => cuitsDeLaFila(row).every((c) => cuitEsValido(c.cuit));

/** El badge que dice de quién es cada CUIT: «Personal» o «Tercero». */
export const BadgeTipoCuit: React.FC<{ tipo: TipoCuitConstancia }> = ({ tipo }) => (
  <span
    className={`inline-flex items-center rounded px-1.5 py-px text-[9px] font-bold uppercase tracking-wide whitespace-nowrap ${
      tipo === "tercero" ? "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300" : "bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300"
    }`}
  >
    {tipo === "tercero" ? "Tercero" : "Personal"}
  </span>
);

/**
 * Constancia de CUIT (ARCA). El PDF se baja del portal público de ARCA, que pide un código de
 * seguridad por consulta: esa parte la hace una persona, de a una. Lo que sí se automatiza es el
 * resto — copiar el CUIT para pegarlo allá, y después soltar todos los PDFs juntos acá para que
 * cada uno se asigne solo (el server lee el CUIT de adentro del PDF).
 */
export const ARCA_CONSTANCIA_URL = "https://seti.afip.gob.ar/padron-puc-constancia-internet/ConsultaConstanciaAction.do";

/** CUIT/CUIL formateado NN-NNNNNNNN-N (vacío si no tiene 11 dígitos). Formatear NO valida: ver `cuitEsValido`. */
export const fmtCuit = (raw?: string): string => {
  const d = String(raw || "").replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : "";
};

/** Texto único para la gente sin CUIT/CUIL argentino (extranjeros): mismo cartel en toda la app. */
export const SIN_CUIT_LABEL = "No posee CUIT";

/**
 * ¿Esta persona NO tiene CUIT/CUIL argentino? Se consideran dos fuentes:
 *
 *  - `sinCuit`: la declaración explícita que se hace al dar de alta a la persona (el check "Tiene
 *    CUIT / CUIL argentino" destildado). Es la fuente de verdad para los usuarios nuevos.
 *  - El valor del CUIT en sí: vacío, o un placeholder de un solo dígito repetido (00-00000000-0 y
 *    similares) que no identifica a nadie. Cubre a los que ya estaban cargados así en la base antes
 *    de que existiera el flag.
 *
 * Un CUIT mal tipeado NO entra acá: eso es un dato a corregir, no una persona sin CUIT.
 */
export const noPoseeCuit = (raw?: string, sinCuit?: boolean): boolean => {
  if (sinCuit === true) return true;
  const d = String(raw || "").replace(/\D/g, "");
  return d.length === 0 || /^(\d)\1*$/.test(d);
};

/**
 * Cómo mostrar el CUIT en pantalla: formateado si es válido, "No posee CUIT" si la persona no tiene,
 * y un guión si hay algo cargado pero no es un CUIT reconocible (dato a revisar).
 */
export const cuitDisplay = (raw?: string, sinCuit?: boolean): string => {
  // El chequeo de "no posee" va PRIMERO: un placeholder como 00000000000 tiene 11 dígitos y
  // `fmtCuit` lo formatea igual ("00-00000000-0"), tapando el cartel que corresponde mostrar.
  if (noPoseeCuit(raw, sinCuit)) return SIN_CUIT_LABEL;
  return fmtCuit(raw) || "—";
};

// El validador de CUIT/CUIL vive en utils/cuit.ts: lo usan también el chequeo de completitud y el
// generador del TXT, que no pueden importar un módulo con React. Se reexporta para no tocar los
// imports que ya existen.
export { cuitEsValido };

/** "YYYY-MM-DD" → "DD/MM/YYYY". */
const fmtIso = (s?: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
};

/** Fecha/hora ISO completa (`constanciaAfipConsultadaAt`) → "DD/MM/YYYY HH:mm". */
const fmtFechaHora = (iso?: string): string => {
  if (!iso) return "";
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

/** Hoy en Argentina como "YYYY-MM-DD" (el navegador puede estar en otro huso). */
const hoyIso = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());

export type EstadoConstancia = "activo_afip" | "activo_sin_archivar" | "inactivo_afip" | "desconocido_afip" | "vigente" | "vencida" | "sin_fecha" | "faltante";

/**
 * Estado de la constancia de una fila. La consulta al Padrón de ARCA es la fuente de verdad UNA VEZ
 * que se hizo al menos una (activo/activo_sin_archivar/inactivo/desconocido) — recién si nunca se
 * consultó (`constanciaAfipEstado` vacío) cae al criterio viejo basado en el PDF cargado a mano
 * (`vigente`/`vencida`/`sin_fecha`/`faltante`), para no perder el historial de antes de tener esta
 * consulta. Importante: "desconocido" NO debe caer a ese criterio viejo (antes lo hacía, y mostraba
 * "Vigente hasta ..." con una fecha de un PDF viejo aunque la consulta a ARCA no haya podido leer el
 * estado — parecía validado sin estarlo).
 *
 * "Activo en ARCA" solo no alcanza: el trámite se da por terminado recién cuando ese resultado quedó
 * archivado en Dropbox (constanciaAfipDropboxSubidaAt) — es lo que dispara, del otro lado, el avance
 * automático de estado a "Envío de documentación" (estadoDropboxCronService.ts vigila esa carpeta).
 */
export const estadoConstancia = (row: ContractOverviewRow, hoy: string = hoyIso()): EstadoConstancia => {
  if (row.constanciaAfipEstado === "activo") return row.constanciaAfipDropboxSubidaAt ? "activo_afip" : "activo_sin_archivar";
  if (row.constanciaAfipEstado === "inactivo") return "inactivo_afip";
  if (row.constanciaAfipEstado === "desconocido") return "desconocido_afip";
  if (!row.altaDocumentoUrl) return "faltante";
  if (!row.constanciaVigenciaHasta) return "sin_fecha";
  return row.constanciaVigenciaHasta >= hoy ? "vigente" : "vencida";
};

/** Una constancia hay que (re)pedirla cuando falta, ya venció, ARCA la dio como inactiva o como
 *  desconocida, o quedó activa pero sin poder archivarse en Dropbox (hay que reintentar "Validar CUIT"). */
export const constanciaPendiente = (row: ContractOverviewRow, hoy: string = hoyIso()): boolean => {
  const e = estadoConstancia(row, hoy);
  return e === "faltante" || e === "vencida" || e === "inactivo_afip" || e === "activo_sin_archivar" || e === "desconocido_afip";
};

const BADGE: Record<EstadoConstancia, { texto: (row: ContractOverviewRow) => string; clase: string; icono: typeof faCheck }> = {
  activo_afip: {
    texto: (r) => `Activo en ARCA${r.constanciaAfipConsultadaAt ? ` (${fmtFechaHora(r.constanciaAfipConsultadaAt)})` : ""}`,
    clase: "bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400 border-green-200 dark:border-green-800",
    icono: faCheck,
  },
  activo_sin_archivar: {
    texto: () => "Activo en ARCA — falta archivar en Dropbox",
    clase: "bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400 border-amber-200 dark:border-amber-800",
    icono: faTriangleExclamation,
  },
  inactivo_afip: {
    texto: () => "Inactivo en ARCA",
    clase: "bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400 border-red-200 dark:border-red-800",
    icono: faTriangleExclamation,
  },
  desconocido_afip: {
    texto: () => "ARCA no devolvió un estado reconocible",
    clase: "bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400 border-amber-200 dark:border-amber-800",
    icono: faTriangleExclamation,
  },
  vigente: {
    texto: (r) => `Vigente hasta ${fmtIso(r.constanciaVigenciaHasta)}`,
    clase: "bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400 border-green-200 dark:border-green-800",
    icono: faCheck,
  },
  vencida: {
    texto: (r) => `Vencida el ${fmtIso(r.constanciaVigenciaHasta)}`,
    clase: "bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400 border-red-200 dark:border-red-800",
    icono: faTriangleExclamation,
  },
  sin_fecha: {
    texto: () => "Cargada (sin vigencia)",
    clase: "bg-gray-50 text-gray-600 dark:bg-gray-800 dark:text-gray-400 border-gray-200 dark:border-gray-700",
    icono: faCheck,
  },
  faltante: {
    texto: () => "Sin constancia",
    clase: "bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400 border-amber-200 dark:border-amber-800",
    icono: faTriangleExclamation,
  },
};

/** Badge de vigencia de la constancia de una fila. */
export const ConstanciaBadge: React.FC<{ row: ContractOverviewRow }> = ({ row }) => {
  const estado = estadoConstancia(row);
  const cfg = BADGE[estado];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold border whitespace-nowrap ${cfg.clase}`} title={row.constanciaVerificador ? `Verificador ${row.constanciaVerificador}` : undefined}>
      <FontAwesomeIcon icon={cfg.icono} className="h-2.5 w-2.5" />
      {cfg.texto(row)}
    </span>
  );
};

/** Badge SOLO del estado en el Padrón de ARCA (Activo/Inactivo/Desconocido/Sin consultar) —
 *  independiente de si ya quedó archivado en Dropbox (ver `DropboxBadge`). */
export const ArcaBadge: React.FC<{ row: ContractOverviewRow }> = ({ row }) => {
  if (constanciaConTerceros(row.cuitsParaConstancia)) return (
    <div className="flex flex-col items-start gap-1.5">
      <ArcaBadgeCombinado row={row} />
      <CuitsDeLaConstancia row={row} />
    </div>
  );
  return <ArcaBadgeCombinado row={row} />;
};

const ArcaBadgeCombinado: React.FC<{ row: ContractOverviewRow }> = ({ row }) => {
  const estado = row.constanciaAfipEstado;
  const cfg =
    estado === "activo"
      ? { clase: "bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400 border-green-200 dark:border-green-800", icono: faCheck, texto: "Activo" }
      : estado === "inactivo"
        ? { clase: "bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400 border-red-200 dark:border-red-800", icono: faTriangleExclamation, texto: "Inactivo" }
        : estado === "desconocido"
          ? { clase: "bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400 border-amber-200 dark:border-amber-800", icono: faTriangleExclamation, texto: "Desconocido" }
          : { clase: "bg-gray-50 text-gray-500 dark:bg-gray-800 dark:text-gray-400 border-gray-200 dark:border-gray-700", icono: faTriangleExclamation, texto: "Sin consultar" };
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold border whitespace-nowrap ${cfg.clase}`} title={row.constanciaAfipConsultadaAt ? `Consultado ${fmtFechaHora(row.constanciaAfipConsultadaAt)}` : "Todavía no se consultó al Padrón de ARCA"}>
      <FontAwesomeIcon icon={cfg.icono} className="h-2.5 w-2.5" />
      {cfg.texto}
    </span>
  );
};

/**
 * CADA CUIT DE LA CONSTANCIA, MARCADO COMO PERSONAL O DE TERCERO, con lo que dio el Padrón.
 *
 * Sólo cuando hay un tercero en juego (factura sólo con el de un tercero, o con el suyo y el de un
 * tercero): con el CUIT de la persona solo, la fila queda como siempre. El contrato está validado
 * recién cuando todos dan activo.
 */
export const CuitsDeLaConstancia: React.FC<{ row: ContractOverviewRow }> = ({ row }) => {
  if (!constanciaConTerceros(row.cuitsParaConstancia)) return null;
  return (
    <div className="flex flex-col gap-1">
      {cuitsDeLaFila(row).map((c) => {
        const dio = (row.constanciaAfipCuits || []).find((x) => x.cuit === c.cuit);
        const est = dio?.estado;
        const chip =
          est === "activo"
            ? { t: "Activo", cls: "text-green-700 dark:text-green-400" }
            : est === "inactivo"
              ? { t: "Inactivo", cls: "text-red-600 dark:text-red-400" }
              : est === "desconocido"
                ? { t: "Desconocido", cls: "text-amber-700 dark:text-amber-400" }
                : { t: "Sin consultar", cls: "text-gray-400" };
        return (
          <div key={c.cuit} className="flex items-center gap-1.5 text-[11px] whitespace-nowrap" title={c.tipo === "tercero" ? `${c.titular || "Tercero"}${dio?.denominacion ? ` · ARCA: ${dio.denominacion}` : ""}` : dio?.denominacion ? `ARCA: ${dio.denominacion}` : undefined}>
            <BadgeTipoCuit tipo={c.tipo} />
            <span className="font-mono text-gray-700 dark:text-gray-300">{fmtCuit(c.cuit) || c.cuit || "—"}</span>
            {c.tipo === "tercero" && c.titular && <span className="max-w-[140px] truncate text-gray-500 dark:text-gray-400">{c.titular}</span>}
            <span className={`font-semibold ${chip.cls}`}>· {chip.t}</span>
          </div>
        );
      })}
    </div>
  );
};

/** Badge SOLO de si la constancia quedó archivada en Dropbox — independiente del estado en ARCA
 *  (ver `ArcaBadge`). Recién con esto el trámite se considera terminado.
 *
 *  Es solo el estado: el ⓘ y el tacho viven en `AccionesConstanciaArchivada`, al lado del archivo. */
export const DropboxBadge: React.FC<{ row: ContractOverviewRow }> = ({ row }) => {
  const guardado = !!row.constanciaAfipDropboxSubidaAt;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold border whitespace-nowrap ${
        guardado
          ? "bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400 border-green-200 dark:border-green-800"
          : "bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400 border-amber-200 dark:border-amber-800"
      }`}
      title={guardado ? `Archivado ${fmtFechaHora(row.constanciaAfipDropboxSubidaAt)}` : "Todavía no se archivó en Dropbox"}
    >
      <FontAwesomeIcon icon={guardado ? faCheck : faTriangleExclamation} className="h-2.5 w-2.5" />
      {guardado ? "Guardado" : "Sin guardar"}
    </span>
  );
};

/**
 * El ⓘ y el tacho del archivo de la constancia.
 *
 * VAN AL LADO DE «Archivado en Dropbox», no del badge «Guardado». Las dos columnas informan el mismo
 * hecho, pero estas acciones son sobre EL ARCHIVO —abrir su explicación, borrarlo— y el archivo es lo
 * que se nombra en la otra columna. Pegado al badge, el tacho se leía como si borrara el estado.
 *
 * Se renderiza vacío si no hay nada archivado: no hay archivo del que hablar ni que borrar.
 */
export const AccionesConstanciaArchivada: React.FC<{ row: ContractOverviewRow; onEliminado?: () => void }> = ({ row, onEliminado }) => {
  const [borrando, setBorrando] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  const eliminar = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const res = await sweetAlert.confirm(
      "¿Eliminar el archivo de Dropbox?",
      "Se borra el JSON de la validación y el contrato deja de estar listo para avanzar en la próxima sincronización. La consulta a ARCA no se pierde: se puede volver a validar.",
      "Sí, eliminar",
    );
    if (!res.isConfirmed) return;
    setBorrando(true);
    try {
      const r = await afipAPI.eliminarConstanciaArchivada({ projectId: row.projectId, userId: row.userId, contractIndex: row.contractIndex });
      if (r.aviso) sweetAlert.warning("Se quitó la marca", r.aviso);
      else sweetAlert.success("Eliminado", "El archivo se borró de Dropbox.");
      onEliminado?.();
    } catch (err: any) {
      sweetAlert.error("Error", err?.response?.data?.error || "No se pudo eliminar el archivo.");
    } finally {
      setBorrando(false);
    }
  };

  if (!row.constanciaAfipDropboxSubidaAt) return null;

  return (
    <span className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
      {/* El archivo en Dropbox es lo que dispara el avance de bandeja: conviene decir qué va a pasar,
          porque no ocurre al instante sino en la próxima sincronización. */}
      <button type="button" onClick={() => setInfoOpen(true)} title="Qué pasa al sincronizar" className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 shrink-0">
        <FontAwesomeIcon icon={faCircleInfo} className="h-3 w-3" />
      </button>
      {onEliminado && (
        <button
          type="button"
          onClick={eliminar}
          disabled={borrando}
          title="Eliminar el archivo de Dropbox para que NO avance de bandeja"
          className="p-1 rounded text-gray-600 dark:text-gray-300 hover:bg-red-50 dark:hover:bg-red-900/30 hover:text-red-600 dark:hover:text-red-400 transition-colors disabled:opacity-50 shrink-0"
        >
          <FontAwesomeIcon icon={borrando ? faSpinner : faTrash} spin={borrando} className="h-3 w-3" />
        </button>
      )}

      {infoOpen && (
        <Modal isOpen={infoOpen} onClose={() => setInfoOpen(false)} title="Qué pasa en la próxima sincronización" size="sm" zIndex={80}>
          <div className="space-y-3 text-sm text-gray-600 dark:text-gray-300">
            <p>
              El CUIT dio <strong>Activo en ARCA</strong> y el resultado quedó <strong>archivado en Dropbox</strong>. Eso es exactamente lo que vigila el escaneo automático.
            </p>
            <p>
              En la próxima sincronización el contrato va a avanzar solo a <strong>Envío de documentación</strong> y va a pasar a verse en la bandeja <strong>Firma digital</strong>. No es inmediato:
              depende del intervalo configurado en <span className="font-mono text-xs">Configuración → Dropbox | Documentos</span> (por defecto, cada 20 minutos).
            </p>
            <p className="flex items-start gap-1.5 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300">
              <FontAwesomeIcon icon={faTriangleExclamation} className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>Si no querés que avance (se validó por error, o hay que rehacerlo), eliminá el archivo con el tacho de al lado antes de que sincronice.</span>
            </p>
          </div>
        </Modal>
      )}
    </span>
  );
};

/** Los toasts de estado duran ~2 s y SweetAlert muestra uno por vez: sin esta pausa, un modal
 *  abierto enseguida se come el toast antes de que se llegue a leer. */
const esperaCorta = () => new Promise((r) => setTimeout(r, 2100));

/** Copia el texto al portapapeles; devuelve false si el navegador no lo permitió. */
const copiar = async (texto: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
};

/**
 * Copia el CUIT y abre el formulario de ARCA en otra pestaña. Ese formulario tiene captcha y no
 * acepta el CUIT por querystring, así que lo más rápido que se puede hacer es dejarlo listo para
 * pegar.
 *
 * Tenía una variante `compacto` que se rotulaba «Verificar ARCA» y ocupaba una columna entera de la
 * tabla de contratos. Se sacó: al lado de «Validar», que consulta el Padrón sola y archiva el
 * resultado, ofrecer además el mismo trámite a mano solo hacía dudar de cuál era el bueno. Queda un
 * único uso, en el detalle de la constancia, donde abrir ARCA es justamente lo que se fue a buscar.
 */
export const BotonArca: React.FC<{ cuit?: string }> = ({ cuit }) => {
  const formateado = fmtCuit(cuit);
  const digitos = String(cuit || "").replace(/\D/g, "");

  const handleClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const copiado = await copiar(digitos);
    window.open(ARCA_CONSTANCIA_URL, "_blank", "noopener,noreferrer");
    if (copiado) sweetAlert.success("CUIT copiado", `${formateado} — pegalo en ARCA y resolvé el código de seguridad.`);
  };

  if (!formateado) return null;
  return (
    <button
      type="button"
      onClick={handleClick}
      title={`Copiar ${formateado} y abrir la constancia en ARCA`}
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold border whitespace-nowrap transition-colors bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700"
    >
      <FontAwesomeIcon icon={faArrowUpRightFromSquare} className="h-2.5 w-2.5" />
      Abrir en ARCA
    </button>
  );
};

/**
 * Consulta masiva al Padrón de ARCA: reemplaza al flujo de "entrar a ARCA persona por persona". Un
 * solo click consulta el CUIT de cada contrato pendiente (deduplicado por persona) y actualiza el
 * estado de la constancia directo, sin descargar ni subir ningún PDF.
 */
export const BotonConsultarAfipBulk: React.FC<{
  /** Contratos TILDADOS a considerar: se filtran acá mismo a los pendientes (con CUIT válido). */
  rows: ContractOverviewRow[];
  onConsultado: () => void;
}> = ({ rows, onConsultado }) => {
  const [consultando, setConsultando] = useState(false);
  /*
    LA EMPLEADORA ES UN REQUISITO, igual que el CUIT válido. Mismo motivo que en el botón de la fila:
    el comprobante que se archiva lleva el CUIT de la empleadora en el nombre, y sin ella el archivo
    queda con ese lugar vacío en Dropbox — donde ya no se corrige salvo volviéndolo a subir.
  */
  const elegibles = rows.filter((r) => constanciaPendiente(r) && cuitsValidosDeLaFila(r));
  const sinEmpresa = elegibles.filter((r) => !r.empresaContratoId);
  const pendientes = elegibles.filter((r) => r.empresaContratoId);
  // Los tildados que YA están validados y archivados: no se consultan de nuevo, pero se les asegura
  // el pase a Generar Documentos y se avisa (pedido del 11/10/2026).
  const yaValidados = rows.filter((r) => estadoConstancia(r) === "activo_afip");
  const avanzarYaValidados = async (): Promise<{ avanzados: number; yaEstaban: number }> => {
    if (yaValidados.length === 0) return { avanzados: 0, yaEstaban: 0 };
    const r = await afipAPI.avanzarConstanciaArchivada(yaValidados.map((x) => ({ projectId: x.projectId, userId: x.userId, contractIndex: x.contractIndex })));
    return { avanzados: r.avanzados, yaEstaban: r.resultados.filter((x) => x.ok && !x.aplicada).length };
  };

  const handleClick = async () => {
    if (pendientes.length === 0 && yaValidados.length > 0 && sinEmpresa.length === 0) {
      setConsultando(true);
      try {
        const { avanzados, yaEstaban } = await avanzarYaValidados();
        const n = yaValidados.length;
        await sweetAlert.successAlert(
          n === 1 ? "Este CUIT ya está validado" : `Los ${n} CUIT tildados ya están validados`,
          `${n === 1 ? "Ya figura activo" : "Ya figuran activos"} en el Padrón de ARCA y ${n === 1 ? "su comprobante ya está archivado" : "sus comprobantes ya están archivados"} en Dropbox (ARCA → Constancia de cuit).${avanzados > 0 ? ` ${avanzados === 1 ? "El contrato pasó" : `${avanzados} contratos pasaron`} a Generar Documentos.` : ""}${yaEstaban > 0 ? ` ${yaEstaban === 1 ? "1 ya estaba" : `${yaEstaban} ya estaban`} en Generar Documentos.` : ""}`,
        );
        onConsultado();
      } catch (e: any) {
        sweetAlert.error("Error", e?.response?.data?.error || "No se pudo avanzar los contratos.");
      } finally {
        setConsultando(false);
      }
      return;
    }
    if (pendientes.length === 0) {
      // Se distingue «no hay nada» de «hay, pero les falta la empresa»: son dos acciones distintas.
      if (sinEmpresa.length > 0) {
        sweetAlert.error(
          "Falta la Empresa del Contrato",
          `${sinEmpresa.length === 1 ? "El contrato tildado no tiene" : `Los ${sinEmpresa.length} contratos tildados no tienen`} empleadora asignada.\n\nElegila en la columna «Empresa Contrato» —o asignala en masa con el selector de arriba— y volvé a intentar. Su CUIT va en el nombre del comprobante que se archiva en Dropbox: sin ella, el archivo sale con ese lugar vacío.`,
        );
        return;
      }
      sweetAlert.info("Nada pendiente", "No hay contratos pendientes con CUIT cargado para consultar.");
      return;
    }
    if (sinEmpresa.length > 0) {
      const r = await sweetAlert.confirm(
        `${sinEmpresa.length} sin Empresa del Contrato`,
        `Se van a consultar ${pendientes.length}. Los otros ${sinEmpresa.length} quedan afuera porque no tienen empleadora asignada, y su comprobante saldría con el CUIT de la empresa vacío en el nombre.\n\n¿Seguimos con los ${pendientes.length}?`,
        "Sí, consultar",
      );
      if (!r.isConfirmed) return;
    }
    setConsultando(true);
    try {
      const targets = pendientes.map((r) => ({ projectId: r.projectId, userId: r.userId, contractIndex: r.contractIndex }));
      const resp = await afipAPI.consultarPadronBulk(targets);
      const activos = resp.resultados.filter((r) => r.estado === "activo");
      const conError = resp.resultados.filter((r) => r.error).length;
      const sinArchivar = activos.filter((r) => !r.dropboxSubido).length;
      const renombrados = resp.resultados.filter((r) => r.renombrado);
      // Los tildados que ya estaban validados también se aseguran en Generar Documentos.
      let deYaValidados = { avanzados: 0, yaEstaban: 0 };
      try {
        deYaValidados = await avanzarYaValidados();
      } catch {
        /* se informa igual lo consultado */
      }
      const archivados = activos.filter((r) => r.dropboxSubido).length;
      const pasaron = (resp.avanzados || 0) + deYaValidados.avanzados;
      await sweetAlert.successAlert(
        "Validación completa",
        `${resp.consultados} CUIT(s) consultado(s) en el Padrón de ARCA — ${activos.length} activo(s), ${archivados} comprobante(s) archivado(s) en Dropbox (ARCA → Constancia de cuit).${pasaron > 0 ? ` ${pasaron === 1 ? "1 contrato pasó" : `${pasaron} contratos pasaron`} a Generar Documentos.` : ""}${yaValidados.length > 0 ? ` ${yaValidados.length} ya estaba(n) validado(s) y archivado(s).` : ""}${conError > 0 ? ` ${conError} con error.` : ""}${sinArchivar > 0 ? ` ${sinArchivar} activo(s) no se pudieron archivar en Dropbox — tocá "Validar" en cada fila para ver el motivo.` : ""}`,
      );
      /*
        Los renombres se listan uno por uno, no se resumen en un número.

        «Se corrigieron 7 nombres» no permite revisar ninguno: son datos de personas que cambiaron sin
        que nadie los escribiera, y quien corrió la tanda tiene que poder ver cuáles fueron. La lista
        se corta en 20 para que el modal siga siendo legible.
      */
      if (renombrados.length > 0) {
        await esperaCorta();
        const lista = renombrados
          .slice(0, 20)
          .map((r) => `• ${r.renombrado!.antes}  →  ${r.renombrado!.ahora}`)
          .join("\n");
        await sweetAlert.warningAlert(
          `Se corrigieron ${renombrados.length} nombre${renombrados.length === 1 ? "" : "s"} con los de ARCA`,
          `El Padrón tenía registrado otro nombre para est${renombrados.length === 1 ? "e CUIT" : "os CUIT"}, y ese es el que vale para el trámite. Quedaron tal cual los devuelve ARCA, en mayúsculas.\n\n${lista}` +
            (renombrados.length > 20 ? `\n\n…y ${renombrados.length - 20} más.` : ""),
        );
      }
      onConsultado();
    } catch (e: any) {
      sweetAlert.error("Error", e?.response?.data?.error || "No se pudo consultar ARCA.");
    } finally {
      setConsultando(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={consultando || (pendientes.length === 0 && yaValidados.length === 0)}
      title={
        pendientes.length === 0 && yaValidados.length === 0
          ? "Tildá contratos con CUIT pendiente de validar"
          : pendientes.length === 0
            ? `Los ${yaValidados.length} tildados ya están validados y archivados: se los pasa a Generar Documentos`
            : "Valida contra el Padrón de ARCA el CUIT de cada contrato tildado, sin ir uno por uno"
      }
      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-semibold border transition-colors bg-blue-600 text-white border-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
    >
      <FontAwesomeIcon icon={consultando ? faSpinner : faLandmark} spin={consultando} className="h-3 w-3" />
      {consultando ? "Validando..." : `Validar ARCA Masivo (${pendientes.length || yaValidados.length})`}
    </button>
  );
};

/**
 * Consulta el Padrón de ARCA para el CUIT de esta persona puntual — misma consulta que
 * BotonConsultarAfipBulk pero de a una, para validar un CUIT en el momento sin esperar al lote.
 */
export const BotonValidarCuit: React.FC<{ row: ContractOverviewRow; onConsultado: () => void; compacto?: boolean }> = ({ row, onConsultado, compacto }) => {
  const [consultando, setConsultando] = useState(false);
  // Último resultado crudo de esta fila (se guarda pase lo que pase, incluso si dio error o
  // "desconocido") para poder abrir el detalle técnico sin tener que ir a los logs del server.
  const [ultimoResultado, setUltimoResultado] = useState<ResultadoConsultaPadron | null>(null);
  const [verDetalle, setVerDetalle] = useState(false);
  const lista = cuitsDeLaFila(row);
  const conTerceros = constanciaConTerceros(row.cuitsParaConstancia);
  // Con terceros, el texto nombra todos los CUIT; si no, el de la persona, como siempre.
  const cuit = conTerceros ? lista.map((c) => fmtCuit(c.cuit) || c.cuit).join(" y ") : fmtCuit(row.cuit);
  /**
   * POR QUÉ está apagado el botón, en una sola frase. `null` = se puede validar.
   *
   * Vive acá y no adentro del `title` para que la condición del `disabled` y el texto del tooltip
   * salgan del MISMO lugar: si se escriben aparte, un día el botón se apaga por un motivo que el
   * cartel no nombra, y desde afuera eso se ve como que la pantalla está rota.
   */
  const motivoDeshabilitado = !cuit
    ? "Falta el CUIT/CUIL de esta persona."
    : !row.empresaContratoId
      ? "Para validar en ARCA hay que elegir primero la Empresa del Contrato: su CUIT va en el nombre del comprobante que se archiva en Dropbox."
      : null;

  const handleClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    /*
      YA VALIDADO Y ARCHIVADO: no se vuelve a consultar a ARCA ni a subir el comprobante (Dropbox lo
      duplicaría con autorename). Se avisa qué pasó y, si el contrato seguía en Constancia de CUIT, se
      lo pasa a Generar Documentos ahora, sin esperar al escaneo de carpetas.
    */
    if (estadoConstancia(row) === "activo_afip") {
      setConsultando(true);
      try {
        const r = await afipAPI.avanzarConstanciaArchivada([{ projectId: row.projectId, userId: row.userId, contractIndex: row.contractIndex }]);
        const x = r.resultados[0];
        const validadoEl = row.constanciaAfipConsultadaAt ? new Date(row.constanciaAfipConsultadaAt).toLocaleDateString("es-AR") : "";
        if (x?.ok) {
          await sweetAlert.successAlert(
            "Este CUIT ya está validado",
            `${cuit} ya figura activo en el Padrón de ARCA${validadoEl ? ` (validado el ${validadoEl})` : ""}, el comprobante ya está archivado en Dropbox (ARCA → Constancia de cuit) y el contrato ${x.aplicada ? "pasó a" : "ya está en"} Generar Documentos.`,
          );
        } else {
          await sweetAlert.warningAlert("Validado, pero no avanzó", x?.motivo || "No se pudo pasar el contrato a Generar Documentos.");
        }
        onConsultado();
      } catch (err: any) {
        sweetAlert.error("Error", err?.response?.data?.error || "No se pudo avanzar el contrato.");
      } finally {
        setConsultando(false);
      }
      return;
    }
    if (!cuit) {
      sweetAlert.error("Sin CUIT", "Esta persona no tiene un CUIT/CUIL cargado.");
      return;
    }
    // Consultar un CUIT que no es un CUIT solo devuelve un error de ARCA y ensucia los logs.
    const invalido = lista.find((c) => !cuitEsValido(c.cuit));
    if (invalido) {
      sweetAlert.error(
        "CUIT inválido",
        invalido.tipo === "tercero"
          ? `El CUIT de ${invalido.titular || "su tercero"} (${fmtCuit(invalido.cuit) || invalido.cuit || "vacío"}) no es válido. Corregilo en Usuarios › Bancarios antes de consultar a ARCA.`
          : `${fmtCuit(invalido.cuit) || "El CUIT"} no es un CUIT/CUIL válido (no pasa el dígito verificador). Corregilo en los datos personales de la persona antes de consultar a ARCA.`,
      );
      return;
    }
    /*
      SIN EMPLEADORA NO SE VALIDA, porque el archivo saldría con el nombre incompleto.

      Validar no es solo preguntarle a ARCA: cuando el CUIT da activo se archiva el comprobante en
      Dropbox, y su nombre lo arma la nomenclatura. Ahí va `{{empresaCuit}}`, que sale de la empresa
      del contrato — sin empresa, `datosEmpresa` devuelve cadena vacía y el archivo queda nombrado con
      un hueco donde va el CUIT de la empleadora.

      Eso después no se arregla solo: el archivo ya está en Dropbox con ese nombre, el escaneo lo lee
      de ahí, y corregirlo es volver a subirlo a mano. Más barato es no dejar empezar — es el mismo
      criterio con el que se corta arriba por un CUIT inválido, y por el mismo motivo: lo que falta se
      sabe ANTES de llamar al organismo.
    */
    if (!row.empresaContratoId) {
      sweetAlert.error(
        "Falta la Empresa del Contrato",
        "Elegí con qué empleadora se hace este trámite antes de validar.\n\nNo es un dato de forma: el comprobante que se archiva en Dropbox lleva el CUIT de la empleadora en el nombre del archivo, y sin ella saldría con ese lugar vacío. Corregirlo después obliga a volver a subirlo a mano.",
      );
      return;
    }
    setConsultando(true);
    try {
      const resp = await afipAPI.consultarPadronBulk([{ projectId: row.projectId, userId: row.userId, contractIndex: row.contractIndex }]);
      const resultado = resp.resultados.find((x) => x.tipo === "personal") || resp.resultados[0];
      setUltimoResultado(resultado || null);
      if (conTerceros || resp.resultados.length > 1) {
        const etiqueta = (x: ResultadoConsultaPadron) => `${x.tipo === "tercero" ? `Tercero${x.titular ? ` (${x.titular})` : ""}` : "Personal"} ${fmtCuit(x.cuit) || x.cuit}`;
        const lineas = resp.resultados.map((x) => `• ${etiqueta(x)}: ${x.error ? `error — ${x.error}` : x.estado === "activo" ? "activo" : x.estado === "inactivo" ? "INACTIVO" : "sin un estado reconocible"}`).join("\n");
        const combinado = resp.resultados.find((x) => x.estadoDelContrato)?.estadoDelContrato;
        const archivado = resp.resultados.some((x) => x.dropboxSubido);
        const motivoDropbox = resp.resultados.find((x) => x.dropboxError)?.dropboxError;
        if (combinado === "activo" && archivado) await sweetAlert.successAlert("CUIT validados y archivados", `Todos los CUIT con los que factura figuran activos en el Padrón de ARCA, y el comprobante quedó archivado en Dropbox (ARCA → Constancia de cuit).\n\n${lineas}`);
        else if (combinado === "activo") await sweetAlert.warningAlert("Activos, pero falta archivar", `Todos figuran activos, pero no se pudo archivar el resultado en Dropbox. El trámite sigue pendiente.\n\n${lineas}\n\nMotivo: ${motivoDropbox || "no se informó (revisá los Logs de ARCA)."}`);
        else await sweetAlert.warningAlert("Falta validar un CUIT", `El contrato se da por validado recién cuando TODOS los CUIT con los que factura figuran activos.\n\n${lineas}`);
      } else if (resultado?.error) {
        sweetAlert.error("No se pudo validar", resultado.error);
      } else if (resultado?.estado === "activo" && resultado.dropboxSubido) {
        await sweetAlert.successAlert(
          "CUIT validado y archivado",
          `${cuit} figura activo en el Padrón de ARCA y el comprobante quedó archivado en Dropbox (ARCA → Constancia de cuit).${resultado.estadoSinCambio ? " El contrato ya estaba más adelante en el circuito: su estado no cambia." : resultado.directoAContratos ? " Como este tipo de contrato no manda nada a firmar, el contrato pasó a Contratos." : resultado.estadoNuevo ? " El contrato pasó a Generar Documentos." : " El contrato pasa a Generar Documentos en la próxima pasada del escaneo de carpetas."}`,
        );
      } else if (resultado?.estado === "activo") {
        sweetAlert.warningAlert("Activo, pero falta archivar", `${cuit} figura activo en el Padrón de ARCA, pero no se pudo archivar el resultado en Dropbox. El trámite sigue pendiente.\n\nMotivo: ${resultado.dropboxError || "no se informó (revisá los Logs de ARCA)."}`);
      } else if (resultado?.estado === "inactivo") {
        sweetAlert.warning("CUIT inactivo", `${cuit} figura inactivo en el Padrón de ARCA.`);
      } else {
        // "desconocido": ARCA no devolvió (o no se pudo leer) el estadoClave — no es lo mismo que
        // "inactivo". `encontrado: false` con un fault de "no existe persona" puede ser: el CUIT
        // realmente no existe, o el servicio Consulta Padrón A13 no está autorizado para este
        // certificado en ARCA (una sola consulta a un tercero no permite distinguirlas — para eso
        // existe la autoconsulta de "Revalidar servicio" en la página de ARCA, que si este CUIT es el
        // de la propia organización, contesta esa pregunta con certeza).
        const explicacion =
          resultado?.encontrado === false
            ? `ARCA dice que no existe una persona con el CUIT ${cuit} (o el servicio no está autorizado para consultarla — con una sola consulta no se puede distinguir). Si este CUIT es el de la propia organización, andá a la página de ARCA y usá "Revalidar servicio" para confirmarlo. Si es de un tercero, revisá que el CUIT esté bien cargado.`
            : `ARCA encontró a la persona pero no devolvió un estado de CUIT reconocible (ni activo ni inactivo explícito) para ${cuit}. Es probable que sea un problema de mapeo de la respuesta, no del CUIT.`;
        const faultTxt = resultado?.faultCode || resultado?.faultString ? `\n\nfaultCode: ${resultado?.faultCode || "—"}\nfaultString: ${resultado?.faultString || "—"}` : "";
        const rawTxt = resultado?.raw ? `\n\n--- Respuesta cruda de ARCA ---\ncuitRepresentada: ${resultado.cuitRepresentada || "?"} · ambiente: ${resultado.ambiente || "?"}\n${JSON.stringify(resultado.raw, null, 2)}` : "";
        sweetAlert.warningAlert("Estado no reconocido", explicacion + faultTxt + rawTxt);
      }
      /*
        El renombre se avisa DESPUÉS del estado, y con un modal, no con un toast.

        Se le cambió el nombre a una persona: eso no puede desaparecer solo a los dos segundos
        mientras alguien mira otra fila. Va segundo porque el estado del CUIT es lo que se fue a
        buscar al apretar el botón; y va con `await` porque SweetAlert muestra uno por vez, así que
        sin esperar al primero el segundo lo pisaría y el estado nunca se leería.
      */
      if (resultado?.renombrado) {
        await esperaCorta();
        await sweetAlert.warningAlert(
          "Se corrigió el nombre con el de ARCA",
          `El Padrón tiene registrado otro nombre para el CUIT ${fmtCuit(resultado.cuit) || cuit}, y ese es el que vale para el trámite.\n\n` +
            `Estaba: ${resultado.renombrado.antes}\nQuedó: ${resultado.renombrado.ahora}\n\n` +
            `Se actualizó en la persona, así que el cambio se ve también en sus otros contratos. Queda tal cual lo devuelve ARCA, en mayúsculas.`,
        );
      }
      onConsultado();
    } catch (e: any) {
      sweetAlert.error("Error", e?.response?.data?.error || "No se pudo consultar ARCA.");
    } finally {
      setConsultando(false);
    }
  };

  return (
    <>
      {/*
        EL `title` VA EN UN SPAN QUE ENVUELVE, no en el botón.

        Un botón `disabled` no recibe eventos de mouse, así que el navegador nunca muestra su tooltip:
        el motivo estaba escrito y no se veía nunca — que es igual a no haberlo escrito. El span sí lo
        recibe, y como el botón apagado no lo tapa, el hover cae en el envoltorio.

        `inline-flex` para que el span no altere la fila: sin eso pasa a ser una caja de bloque y el
        botón se despega del ícono de detalle que tiene al lado.
      */}
      <span className="inline-flex" title={motivoDeshabilitado || `Validar ${cuit} en el Padrón de ARCA`}>
        <button
          type="button"
          onClick={handleClick}
          disabled={consultando || !!motivoDeshabilitado}
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
        >
          <FontAwesomeIcon icon={consultando ? faSpinner : faLandmark} spin={consultando} className="h-3 w-3" />
          {consultando ? "Validando..." : compacto ? "Validar ARCA" : "Validar CUIT"}
        </button>
      </span>
      {ultimoResultado && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setVerDetalle(true);
          }}
          title="Ver el CUIT enviado y la respuesta cruda de ARCA de la última consulta"
          className="p-1 rounded text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors shrink-0"
        >
          <FontAwesomeIcon icon={faBug} className="h-3 w-3" />
        </button>
      )}
      {verDetalle && ultimoResultado && (
        <Modal isOpen={verDetalle} onClose={() => setVerDetalle(false)} title="Detalle técnico — Consulta Padrón ARCA" subtitle={`CUIT consultado: ${ultimoResultado.cuit}`} size="lg" zIndex={80}>
          <div className="space-y-3" onClick={(e) => e.stopPropagation()}>
            <ul className="grid grid-cols-2 gap-2 text-xs">
              <li className="bg-gray-50 dark:bg-gray-900/40 rounded-lg px-3 py-2">
                <span className="block text-[9px] font-bold text-gray-400 uppercase tracking-widest">CUIT enviado (idPersona)</span>
                <span className="font-mono text-gray-700 dark:text-gray-200">{ultimoResultado.cuit}</span>
              </li>
              <li className="bg-gray-50 dark:bg-gray-900/40 rounded-lg px-3 py-2">
                <span className="block text-[9px] font-bold text-gray-400 uppercase tracking-widest">CUIT representada</span>
                <span className="font-mono text-gray-700 dark:text-gray-200">{ultimoResultado.cuitRepresentada || "—"}</span>
              </li>
              <li className="bg-gray-50 dark:bg-gray-900/40 rounded-lg px-3 py-2">
                <span className="block text-[9px] font-bold text-gray-400 uppercase tracking-widest">Ambiente</span>
                <span className="font-mono text-gray-700 dark:text-gray-200">{ultimoResultado.ambiente || "—"}</span>
              </li>
              <li className="bg-gray-50 dark:bg-gray-900/40 rounded-lg px-3 py-2">
                <span className="block text-[9px] font-bold text-gray-400 uppercase tracking-widest">encontrado / estado</span>
                <span className="font-mono text-gray-700 dark:text-gray-200">{String(ultimoResultado.encontrado)} / {ultimoResultado.estado || "—"}</span>
              </li>
              {(ultimoResultado.faultCode || ultimoResultado.faultString) && (
                <li className="bg-gray-50 dark:bg-gray-900/40 rounded-lg px-3 py-2 col-span-2">
                  <span className="block text-[9px] font-bold text-gray-400 uppercase tracking-widest">faultCode / faultString (SOAP Fault de ARCA)</span>
                  <span className="font-mono text-gray-700 dark:text-gray-200 break-words">{ultimoResultado.faultCode || "—"} — {ultimoResultado.faultString || "—"}</span>
                </li>
              )}
            </ul>
            <div>
              <span className="block text-[9px] font-bold text-gray-400 uppercase tracking-widest mb-1">Respuesta cruda de ARCA (raw / Fault)</span>
              <pre className="text-[11px] bg-gray-900 text-gray-300 rounded-lg p-3 overflow-auto max-h-[50vh] whitespace-pre-wrap break-words">
                {ultimoResultado.error ? ultimoResultado.error : JSON.stringify(ultimoResultado.raw, null, 2) || "(vacío)"}
              </pre>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};
