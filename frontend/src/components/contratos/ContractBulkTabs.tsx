import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fuzzyMatch } from "../../utils/searchHelpers";
import { useNavigate } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCommentDots, faStethoscope, faFileInvoiceDollar, faFileSignature, faCheck, faTriangleExclamation, faXmark, faFileLines, faGrip, faTable, faUser, faFilePdf, faPaperPlane, faSpinner, faDownload, faCircleInfo, faTrash, faUpload, faBolt, faRotateRight, faPenToSquare, faPlus, faLocationDot } from '@fortawesome/free-solid-svg-icons';
import { BotonOrden, useOrdenTabla, type Orden } from '../ui/OrdenTabla';
import { type OpcionOrden } from '../ui/MenuOrdenar';
import { fechaISO } from '../../utils/contratoVigencia';
import { RANGO_VACIO, diaDe, enRango, hayRango, type Rango } from '../../utils/rangoDeFechas';
import { usersAPI, ContractOverviewRow, Contract, SinCuitValidacion, SolicitudPendienteDeContrato } from '../../api/users';
import { MOBILE_ACTIVITY_LOGS as PERMISO_NOVEDADES_MOBILE } from '../../utils/permisosMobile';
import { projectsAPI } from '../../api/projects';
import { CLAVE_CACHE_EMPRESAS, companiesAPI, Company } from '../../api/companies';
import { infoAPI, InfoItem } from '../../api/info';
import { ContratoFrameItem, contratoVariables } from '../../api/contratosFrame';
import { CLAVE_CACHE_TIPOS_CONTRATO, contratosAPI, ContratoItem, releasesDelTipo } from '../../api/contratos';
import { categoriaSatAPI, CategoriaSatItem } from '../../api/categoriasSat';
import { claveCacheCatalogo, createSimpleCatalogApi, SimpleCatalogItem } from '../../api/simpleCatalog';
import { arcaSucursalesAPI, ArcaSucursal, CLAVE_CACHE_SUCURSALES } from '../../api/arcaSucursales';
import { DatosArcaDetalle, BadgeArca as BadgeArcaBase, ProgresoArca } from './DatosArcaDetalle';
import { Release, releaseVariables } from '../../api/release';
import { TextoCustomModal } from './TextoCustomModal';
import { PLACEHOLDER_CONTRATO_CUSTOM, PLACEHOLDER_RELEASE_CUSTOM, textoCustomDeRelease, textoCustomUsable } from '@compartido/textoCustom';
import { firmaDigitalAPI, FirmaDigitalConfig } from '../../api/firmaDigital';
import { afipAPI } from '../../api/afip';
import { SinCuitValidacionModal, TIPO_DOC_SIN_CUIT_LABEL } from './SinCuitValidacionModal';
import { claveEstado, EstadoBadge, EstadoSecundarioBadge, estadoLabel } from '../EstadoSelect';
import { FechaHoraCelda } from '../ui/FechaHoraCelda';
import { BadgeCentroCosto } from '../ui/BadgeCentroCosto';
import { CLASE_BARRA_FIJA, useBarraFija } from '../ui/BarraFija';
import { CeldaArca, CeldaDocumentosGenerados, type DocumentosQueLleva } from './ArcaDelContrato';
import { OPCIONES_FILTRO_ARCA, ORDEN_GRUPO_ARCA, situacionArca, type FilaConArca, type SituacionArca } from './situacionArca';
import { isContractVigente, formatDate, estadoImpositivoDelContrato, findTemplate, templateHasContent, EmpresaOption } from '../team/ContractCard';
import { getImageUrl, downloadFileFromUrl } from '../../utils/imageHelpers';
import { SearchAndFilters, type RadioFilter } from '../ui/SearchAndFilters';
import { LoadingSpinner } from '../ui/LoadingSpinner';
import { EmptyState } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';
import { ContractDocsColumns as ContractDocsColumnsBase, ContractDocsHeaders, ContractActionsButtons, ContractActionsCell as ContractActionsCellBase, ContractActionsHeader, downloadContractRow, downloadReleaseRow, uploadAltaRow } from './ContractRowDocs';
import { resolveAfip, resolveAfip85, resolveAfipValues, esResuelto, problemasDeSucursalParaTxt, mensajeDeSucursalParaTxt, AfipRowResult, AfipValues } from './afipCompleteness';
import { CLAVE_CACHE_FUNCIONES, roleFrameAPI, RoleFrameItem } from '../../api/roleFrames';
import { buildAltaRecord, buildAltaTxt, downloadTxt } from './afipTxt';
import { buildAltaRecord85, buildAltasMasivasTexto } from './afipTxt85';
import { MAX_ALTAS_MASIVAS } from '@compartido/layoutAltaArca';
import { CorridaAltasArca, LoteParaPresentar } from './CorridaAltasArca';
import { HistorialAltasArca } from './HistorialAltasArca';
import { EstadoValidacionAutomaticaOS } from './EstadoValidacionAutomaticaOS';
import { arcaCatalogoAPI, DIAS_CATALOGO_VIEJO } from '../../api/arcaCatalogo';
import { PantallaValidarObrasSociales, FilaConstatacion } from './PantallaValidarObrasSociales';
import { EstadoObraSocial } from './CeldaObraSocial';
import { ConstanciaBadge, ArcaBadge, CuitsDeLaConstancia, DropboxBadge, BotonArca, BotonConsultarAfipBulk, BotonValidarCuit, constanciaPendiente, cuitEsValido, fmtCuit, cuitDisplay, noPoseeCuit } from './ConstanciaBulk';
import { NombreArca, estadoNombreArca } from '../arca/NombreArca';
import { sweetAlert } from '../../utils/sweetAlert';
import { AutomatizacionCard } from './AutomatizacionCard';
import { altaVaAFirma as altaVaAFirmaCompartido, contratoGenerado as contratoGeneradoCompartido, contratoRequiereFirma as contratoRequiereFirmaCompartido, contratoRequiereFirmaRelease as contratoRequiereFirmaReleaseCompartido, contratoRequiereFirmaAlta as contratoRequiereFirmaAltaCompartido, pendienteDeFirma, PendienteDeFirma, releaseRequiereFirma as releaseRequiereFirmaCompartido, releasesDeLaFila as releasesDeLaFilaCompartido, releasesGenerados as releasesGeneradosCompartido, tipoDeLaFila as tipoDeLaFilaCompartido } from '@compartido/pendienteDeFirma';
import { cachedFetch, invalidateRefCache, updateRefCache } from '../../utils/refCache';
import { CLASE_SALIENDO, estiloDeSalida, useSalidaDeFilas } from '../ui/salidaDeFilas';
import { arcaDefaultsAPI, ArcaDefaults, CLAVE_CACHE_DEFAULTS_ARCA } from "../../api/arcaDefaults";
import { LinkSiPuede } from '../LinkSiPuede';
import { TablaConEncabezadoFijo } from '../ui/TablaConEncabezadoFijo';
import { Paginador, usePaginado } from '../ui/PaginadoDeTabla';
import { seSuperpone, ROL_QUE_SOLICITA } from '../solicitudes/SolicitudesTable';
import { useAnchoAcciones } from '../ui/useAnchoAcciones';
import { avisoForzarAlta, libreDesdeTrasAlta } from '@compartido/arca/vigenciaAltaPresentada';
import { esClicDeLaFila, useAprobarSolicitudEnModal, useVerContratoEnModal } from './editarContratoEnModal';
import { eliminarSolicitudConfirmando, rechazarSolicitudConMotivo } from '../solicitudes/accionesSolicitud';

const obrasSocialesApi = createSimpleCatalogApi('/obras-sociales');
const CLAVE_CACHE_OBRAS_SOCIALES = claveCacheCatalogo('/obras-sociales');

// Solo para traducir los convenioIds de la empresa a códigos de CCT y validar la Categoría.
const conveniosApi = createSimpleCatalogApi('/convenios');
const CLAVE_CACHE_CONVENIOS = claveCacheCatalogo('/convenios');

/**
 * Prefijo de caché del listado de contratos que comparten las pestañas de Gestión. Cada una monta y
 * desmonta su propio componente al cambiar de tab, así que sin esto cada click repite una consulta
 * de varios segundos. Al invalidar por prefijo, cualquier acción que modifique datos refresca las
 * tres pestañas de una.
 */
const CONTRACTS_OVERVIEW_CACHE = 'contracts-overview:';
/** Cuántos contratos (los más recientes) muestra el padrón apenas entra, mientras baja la lista completa. Dos páginas de la tabla. */
const PRIMEROS_DEL_PADRON = 50;
/** Clave de los contratos en el estado de envío de documentación (pestaña Generar Documentos). */
/*
  EL ÁMBITO ES PARTE DE LA CLAVE.

  Estas pantallas ya no piden «todos los contratos del tenant» para descartarlos en el navegador:
  le pasan al server el cliente y el proyecto elegidos. Dos ámbitos distintos son dos respuestas
  distintas, así que si compartieran clave, elegir un proyecto mostraría lo que se guardó del
  anterior.
*/
const ambito = (clientId: string, projectId: string) => `c=${clientId || "*"}:p=${projectId || "*"}`;
const claveCacheEnvio = (estado: string, clientId = "", projectId = "") => `${CONTRACTS_OVERVIEW_CACHE}envio:${estado}:${ambito(clientId, projectId)}`;

export { Paginador };

/*
  Mismas opciones que el filtro de la pestaña Contratos: se separa por lo que la persona puede hacer
  en la app —cargar o no las novedades del equipo— y no por cómo se llama su rol, que antes hacía que
  renombrar un rol vaciara el filtro sin decir por qué.
*/
const MOBILE_ROLE_OPTIONS = [
  { value: 'con', label: 'Carga novedades' },
  { value: 'sin', label: 'No carga novedades' },
];

const OPCIONES_ESTADO_USUARIOS = [
  { label: 'Usuarios Activos', value: 'active' },
  { label: 'Usuarios Inactivos', value: 'inactive' },
  { label: 'Todos los usuarios', value: '' },
];
const OPCIONES_VIGENCIA = [
  { label: 'Vigentes', value: 'vigente' },
  { label: 'No Vigentes', value: 'novigente' },
  { label: 'Todos los contratos', value: '' },
];
const OPCIONES_REEMPLAZO = [
  { value: 'con', label: 'Con reemplazo' },
  { value: 'sin', label: 'Sin reemplazo' },
];

/** Los filtros del contrato y de la persona que comparten Trámite impositivo y Generar Documentos. */
interface FiltrosDeContrato {
  usuarios: string;
  vigencia: string;
  novedades: string;
  /** Tipo y estado: varios a la vez (07/11/2026): vacío = todos. */
  tipoContrato: string[];
  estadoContrato: string[];
  reemplazo: string;
}

/*
  UNA SOLA REGLA PARA LAS DOS PESTAÑAS. Generar Documentos ofrece los mismos filtros que Trámite
  impositivo: si cada una filtrara por su cuenta, «Vigentes» podría traer filas distintas en cada paso
  del mismo circuito.
*/
const pasaFiltrosDeContrato = (r: ContractOverviewRow, f: FiltrosDeContrato): boolean => {
  if (f.usuarios && r.userActivo !== (f.usuarios === 'active')) return false;
  if (f.vigencia) {
    const vig = isContractVigente(r.fecha_alta_contrato, r.fecha_baja_contrato, r.estadoContrato);
    if (f.vigencia === 'vigente' ? !vig : vig) return false;
  }
  if (f.novedades) {
    const cargaNovedades = (r.userRoles || []).some((rol) => (rol.permissions || []).includes(PERMISO_NOVEDADES_MOBILE));
    if (f.novedades === 'con' ? !cargaNovedades : cargaNovedades) return false;
  }
  if (f.tipoContrato.length > 0 && !f.tipoContrato.includes(r.nombre_contrato || '')) return false;
  if (f.estadoContrato.length > 0 && !f.estadoContrato.includes(estadoLabel(r.nombre_estado_empleado || ''))) return false;
  if (f.reemplazo && (f.reemplazo === 'con' ? !r.reemplazo : r.reemplazo)) return false;
  return true;
};

/*
  LAS OPCIONES DEL FILTRO DE TIPO DE CONTRATO: las que aparecen en las filas, en el orden manual de
  Configuración → Contratos (07/11/2026, pedido del usuario; `contratosAPI.list` ya viene en ese orden).
  Un tipo que no está en el catálogo (renombrado o borrado) va al final, alfabético.
*/
const opcionesDeTipoContrato = (rows: ContractOverviewRow[], tipos: ContratoItem[]) => {
  const pos = new Map(tipos.map((t, i) => [claveEstado(t.name), i]));
  const posDe = (v: string) => pos.get(claveEstado(v)) ?? Infinity;
  return [...new Set(rows.map((r) => r.nombre_contrato).filter(Boolean) as string[])]
    .sort((a, b) => posDe(a) - posDe(b) || a.localeCompare(b, 'es'))
    .map((v) => ({ value: v, label: v }));
};
/*
  LAS OPCIONES DEL FILTRO DE ESTADO (07/11/2026, pedido del usuario): en el orden del flujo de
  dependencias (`ordenDependencia` del ABM de estados; sin paso, al final en el orden del ABM), con el
  badge y su color, y SIN los estados impositivos («AFIP», «Servicios»): esos son el trámite del tipo de
  contrato, no un estado del contrato. `nombre` es el del ABM, para pintar el badge (`value` es la etiqueta,
  que es lo que compara el filtro).
*/
const opcionesDeEstadoContrato = (rows: ContractOverviewRow[], estados: InfoItem[]): Array<{ value: string; label: string; nombre: string }> => {
  const porClave = new Map(estados.map((e, i) => [claveEstado(e.name), { e, i }]));
  const vistos = new Map<string, { label: string; nombre: string; paso: number; pos: number }>();
  for (const r of rows) {
    const nombre = r.nombre_estado_empleado;
    if (!nombre) continue;
    const cat = porClave.get(claveEstado(nombre));
    if (cat?.e.data?.esImpositivo) continue;
    const label = estadoLabel(nombre);
    if (vistos.has(label)) continue;
    const paso = cat?.e.data?.ordenDependencia;
    vistos.set(label, { label, nombre: cat?.e.name || nombre, paso: typeof paso === 'number' ? paso : Infinity, pos: cat ? cat.i : Infinity });
  }
  // Infinity - Infinity da NaN, que cuenta como empate y pasa al criterio siguiente.
  return [...vistos.values()].sort((a, b) => a.paso - b.paso || a.pos - b.pos || a.label.localeCompare(b.label, 'es')).map((x) => ({ value: x.label, label: x.label, nombre: x.nombre }));
};
/** El badge del estado, con su color, para el modal del filtro. */
const renderOpcionEstado = (o: { value: string; label: string }) => <EstadoBadge name={(o as { nombre?: string }).nombre || o.value} className="text-[10px]" />;

/** YYYYMMDD de hoy para el nombre del archivo. */
const hoyStamp = (): string => {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
};

/** Mismo estilo que las pestañas principales (ContractsPage.tsx) — para el filtro de Empresa como tabs. */
/** Valor de la pestaña "Sin asignar": no es un id de empresa, es la ausencia de una. */
const SIN_EMPRESA = '__sin_asignar__';

const empresaTabClass = (active: boolean): string => `px-4 py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${active ? 'border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400' : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300'}`;

type TipoImpositivo = 'alta_temprana_afip' | 'constancia_cuit';
const TIPO_LABEL: Record<TipoImpositivo, string> = {
  alta_temprana_afip: 'Alta temprana de ARCA',
  constancia_cuit: 'Constancia de CUIT',
};

/**
 * Pestañas de la tabla. "sin_cuit" NO es un trámite impositivo como los otros dos: es un corte
 * transversal por la persona (no tiene CUIT/CUIL argentino), que puede estar en cualquiera de los
 * dos trámites. Esa gente se saca de las pestañas de ARCA —esos trámites no le aplican— y se
 * agrupa acá, donde en vez de "Generar TXT"/"Validar ARCA" se la manda a generar documentos.
 */
type TabTramite = TipoImpositivo | 'sin_cuit';

/*
  EL BOTÓN «ORDENAR», COMO EN SOLICITUDES (01/11/2026). No es otro orden: elige el MISMO que los
  encabezados (`useOrdenTabla`), así que el botón y la flecha de la columna dicen siempre lo mismo.
  «Fecha Solicitud» es la columna `fechaCarga`; «Fecha Alta», la de las fechas del contrato de cada
  tabla (`columnaAlta`).
*/
type OrdenContratos = 'solicitud_asc' | 'solicitud_desc' | 'alta_asc' | 'alta_desc';
const OPCIONES_ORDEN_CONTRATOS: OpcionOrden<OrdenContratos>[] = [
  { valor: 'solicitud_asc', texto: 'Fecha Solicitud de menor a mayor' },
  { valor: 'solicitud_desc', texto: 'Fecha Solicitud de mayor a menor' },
  { valor: 'alta_asc', texto: 'Fecha Alta de menor a mayor' },
  { valor: 'alta_desc', texto: 'Fecha Alta de mayor a menor' },
];
/*
  EL ORDEN VA ADENTRO DE «FILTROS» (13/12/2026, pedido del usuario), y en las tres tablas de Contratación abre con
  «Fecha Solicitud de mayor a menor» (antes Trámite impositivo y Generar documentos abrían por Fecha Alta de menor a
  mayor). Es un filtro de opción única más: su chip se ve en la fila de los aplicados y «Limpiar todo» lo vuelve al
  de siempre. El de siempre vale "" para el panel (así «Limpiar» lo repone); si la tabla se ordenó desde un
  encabezado, el chip lo dice.
*/
const ORDEN_POR_DEFECTO_CONTRATOS: Orden = { columna: 'fechaCarga', direccion: 'desc' };
function filtroOrdenContratos(orden: Orden | null, setOrden: (o: Orden) => void, columnaAlta: string): RadioFilter {
  const aOrden = (v: OrdenContratos): Orden => ({ columna: v.startsWith('solicitud') ? 'fechaCarga' : columnaAlta, direccion: v.endsWith('asc') ? 'asc' : 'desc' });
  const elegida = OPCIONES_ORDEN_CONTRATOS.find((o) => orden && aOrden(o.valor).columna === orden.columna && aOrden(o.valor).direccion === orden.direccion)?.valor;
  const value = elegida === 'solicitud_desc' ? '' : (elegida ?? 'columna');
  return {
    label: 'Ordenar',
    value,
    onChange: (v) => {
      if (v === '') setOrden({ ...ORDEN_POR_DEFECTO_CONTRATOS, porDefecto: true });
      else if (v !== 'columna') setOrden(aOrden(v as OrdenContratos));
    },
    options: [
      ...OPCIONES_ORDEN_CONTRATOS.map((o) => ({ value: o.valor === 'solicitud_desc' ? '' : o.valor, label: o.texto })).sort((a, b) => Number(a.value !== '') - Number(b.value !== '')),
      ...(value === 'columna' ? [{ value: 'columna', label: 'Ordenado desde la tabla' }] : []),
    ],
  };
}

/** Fila de contrato enriquecida con el trámite impositivo de su estado actual. */
type ImpositivoRow = ContractOverviewRow & { _tipo?: TipoImpositivo; _estadoName: string; /** El estado admite gente sin CUIT: a esa gente el badge le dice "Sin CUIT". */ _aceptaSinCuit?: boolean };

/**
 * Columna "Estado Impositivo": el Estado impositivo (Alta ARCA / Alta Servicios) vinculado al TIPO de
 * contrato — no al estado actual, por eso sigue mostrándose igual en las tres pestañas aunque el
 * contrato ya haya avanzado (p. ej. a "Envío de documentación" o "Firma pendiente"). Mismo criterio
 * que la columna "Estado impositivo" de Gestionar Equipo (ProjectTeamPage.tsx).
 */
/**
 * Celda "Validación" de la pestaña "Sin CUIT": estado de la documentación de respaldo + switch.
 *
 * El switch queda deshabilitado hasta que haya al menos un documento cargado (regla del flujo: la
 * excepción tiene que estar respaldada). El link de abajo abre el modal donde se carga.
 */
const CeldaValidacionSinCuit: React.FC<{ row: ContractOverviewRow; onAbrir: () => void; onCambio: (v: SinCuitValidacion) => void }> = ({ row, onAbrir, onCambio }) => {
  const [guardando, setGuardando] = useState(false);
  const validacion = row.sinCuitValidacion;
  const docs = validacion?.documentos?.length || 0;
  const validado = !!validacion?.validado;

  const toggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (docs === 0) {
      // Sin respaldo no se puede validar: en vez de un switch muerto, se abre dónde cargarlo.
      onAbrir();
      return;
    }
    setGuardando(true);
    try {
      const r = await afipAPI.sinCuitSetValidado({ projectId: row.projectId, userId: row.userId, contractIndex: row.contractIndex, validado: !validado });
      onCambio(r.sinCuitValidacion);
    } catch (err: any) {
      sweetAlert.error('No se pudo validar', err?.response?.data?.error || 'No se pudo guardar la validación.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="whitespace-nowrap">
      <button
        type="button"
        role="switch"
        aria-checked={validado}
        onClick={toggle}
        disabled={guardando}
        title={docs === 0 ? 'Cargá la documentación de respaldo (columna Documentación) para poder validar' : validado ? 'Quitar la validación' : 'Marcar como validado'}
        className="inline-flex items-center gap-2"
      >
        <span className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${validado ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-gray-600'} ${docs === 0 ? 'opacity-50' : ''}`}>
          <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${validado ? 'translate-x-[1.15rem]' : 'translate-x-0.5'}`} />
        </span>
        <span className={`text-[11px] font-semibold ${validado ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-400'}`}>{guardando ? 'Guardando...' : validado ? 'Validado' : 'Sin validar'}</span>
      </button>
    </div>
  );
};

/**
 * Celda "Documentación" de la pestaña "Sin CUIT": una fila por documento de respaldo, con el mismo
 * juego de íconos que usa la columna Contrato del resto del módulo (ver / descargar / eliminar).
 * Todos los adjuntos se guardan como PDF y con la nomenclatura estándar de documentos del contrato.
 */
const CeldaDocumentacionSinCuit: React.FC<{ row: ContractOverviewRow; onAbrir: () => void; onCambio: (v: SinCuitValidacion) => void }> = ({ row, onAbrir, onCambio }) => {
  const [borrando, setBorrando] = useState<number | null>(null);
  const documentos = row.sinCuitValidacion?.documentos || [];

  const borrar = async (e: React.MouseEvent, docIndex: number) => {
    e.stopPropagation();
    const conf = await sweetAlert.confirm('¿Eliminar el documento?', 'Se va a quitar este respaldo. Si es el último, la validación vuelve a quedar pendiente.', 'Sí, eliminar');
    if (!conf.isConfirmed) return;
    setBorrando(docIndex);
    try {
      const r = await afipAPI.sinCuitBorrarDocumento({ projectId: row.projectId, userId: row.userId, contractIndex: row.contractIndex, docIndex });
      onCambio(r.sinCuitValidacion);
    } catch (err: any) {
      sweetAlert.error('Error', err?.response?.data?.error || 'No se pudo eliminar el documento.');
    } finally {
      setBorrando(null);
    }
  };

  if (documentos.length === 0) {
    return (
      <button type="button" onClick={(e) => { e.stopPropagation(); onAbrir(); }} className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap">
        <FontAwesomeIcon icon={faUpload} className="h-3 w-3" />
        Cargar
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      {documentos.map((d, i) => (
        <div key={i} className="flex items-center gap-1.5 whitespace-nowrap">
          <span className="text-[11px] text-gray-600 dark:text-gray-300 truncate max-w-[150px]" title={`${TIPO_DOC_SIN_CUIT_LABEL[d.tipo] || d.tipo} ${d.numero}`}>
            {TIPO_DOC_SIN_CUIT_LABEL[d.tipo] || d.tipo}
          </span>
          {d.archivoUrl ? (
            <>
              <a href={getImageUrl(d.archivoUrl)} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} title={d.archivoNombre || 'Ver PDF'} className="p-1 rounded text-violet-600 hover:bg-violet-100 dark:hover:bg-violet-900/40 transition-colors">
                <FontAwesomeIcon icon={faFilePdf} className="h-4 w-4" />
              </a>
              <a href={getImageUrl(d.archivoUrl)} download={d.archivoNombre || undefined} onClick={(e) => e.stopPropagation()} title="Descargar" className="p-1 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors">
                <FontAwesomeIcon icon={faDownload} className="h-4 w-4" />
              </a>
            </>
          ) : (
            <span className="text-[10px] text-gray-400 italic">sin archivo</span>
          )}
          <button type="button" onClick={(e) => borrar(e, i)} disabled={borrando === i} title="Eliminar" className="p-1 rounded text-gray-600 dark:text-gray-300 hover:bg-red-100 dark:hover:bg-red-900/40 hover:text-red-600 transition-colors disabled:opacity-50">
            <FontAwesomeIcon icon={borrando === i ? faSpinner : faTrash} spin={borrando === i} className="h-4 w-4" />
          </button>
        </div>
      ))}
      <button type="button" onClick={(e) => { e.stopPropagation(); onAbrir(); }} className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline w-fit">
        <FontAwesomeIcon icon={faUpload} className="h-3 w-3" />
        Agregar
      </button>
    </div>
  );
};

/**
 * Acción de la pestaña "Sin CUIT": "Enviar a Generar Documentos".
 *
 * Reemplaza a "Generar TXT" / "Validar ARCA" para la gente que todavía NO tiene CUIT/CUIL argentino:
 * su trámite de ARCA/ANSES queda PENDIENTE hasta que cuente con la documentación migratoria, y sin
 * esto quedaría trabada antes de poder firmar. En su lugar se archiva un comprobante JSON en la carpeta
 * "WEPRODU/ARCA/Sin cuit" de Dropbox, el contrato avanza a Generar Documentos y desde ahí se le generan el
 * Contrato y el Release.
 *
 * Se habilita solo con el switch de la columna Validación en ON.
 */
const BotonHabilitarFirma: React.FC<{
  row: ContractOverviewRow;
  /** Trámite en el que venía el contrato (queda registrado en el comprobante). */
  tramite: TipoImpositivo;
  validado: boolean;
  onHabilitado: () => void;
}> = ({ row, tramite, validado, onHabilitado }) => {
  const [enviando, setEnviando] = useState(false);

  const handleClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const confirm = await sweetAlert.confirm(
      '¿Enviar a Generar Documentos?',
      `${row.userName} todavía no posee CUIT/CUIL. El trámite de ARCA queda PENDIENTE hasta que cuente con la documentación migratoria necesaria. Se va a archivar un comprobante en "WEPRODU/ARCA/Sin cuit" con la documentación de respaldo, y el contrato avanzará a Generar Documentos de forma excepcional.`,
      'Sí, enviar',
    );
    if (!confirm.isConfirmed) return;
    setEnviando(true);
    try {
      const res = await afipAPI.habilitarFirma([{ projectId: row.projectId, userId: row.userId, contractIndex: row.contractIndex }], tramite);
      if (res.habilitados.length > 0) {
        // Si la carpeta "Sin cuit" todavía no está vigilada, el archivo se guardó igual pero el
        // contrato NO va a avanzar solo: hay que decirlo, si no parece que quedó todo listo.
        if (res.aviso) sweetAlert.error('Archivado, pero falta un paso', res.aviso);
        else sweetAlert.success('Enviado', `Se archivó el comprobante de ${row.userName}. En el próximo escaneo de Dropbox el contrato pasa a Generar Documentos.`);
        onHabilitado();
      } else {
        sweetAlert.error('No se pudo enviar', res.omitidos[0]?.motivo || 'No se pudo archivar el comprobante.');
      }
    } catch (err: any) {
      sweetAlert.error('Error', err?.response?.data?.error || 'No se pudo enviar a Generar Documentos.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={enviando || !validado}
      title={validado ? 'Archivar el comprobante y pasar a Generar Documentos' : 'Marcá la validación para poder enviar'}
      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
        validado ? 'bg-violet-600 text-white hover:bg-violet-700' : 'bg-gray-200 dark:bg-gray-700 text-gray-400 dark:text-gray-500 cursor-not-allowed'
      } disabled:opacity-60`}
    >
      <FontAwesomeIcon icon={enviando ? faSpinner : faFileSignature} spin={enviando} className="h-3 w-3" />
      Enviar a Generar Documentos
    </button>
  );
};

/*
  LA COLUMNA «TIPO DE CONTRATO» LLEVA EL TRÁMITE DEL TIPO, NO EL ESTADO (07/11/2026, pedido del usuario).
  Arriba del nombre del tipo va sólo el badge de ARCA o Servicios —el mismo que muestra el selector de
  Tipo de contrato del wizard—. «Firma pendiente», «Solicitud pendiente» o «Envío de documentación» son
  el ESTADO del contrato y van en su columna. Sin trámite vinculado al tipo, no se dibuja nada.
*/
const BadgeTramiteDelTipo: React.FC<{ record: ContractOverviewRow; contratoFrames: ContratoFrameItem[]; allEstados: InfoItem[] }> = ({ record, contratoFrames, allEstados }) => {
  // Con su NOMBRE y su color principal («Pedido de ARCA», «Servicios»), no la etiqueta secundaria gris (AFIP / SERVICIOS).
  const e = estadoImpositivoDelContrato(record as unknown as Contract, contratoFrames, allEstados);
  return e ? <EstadoBadge name={e.name} className="text-[10px] whitespace-nowrap" /> : null;
};

const EstadoImpositivoCellBase: React.FC<{ record: ContractOverviewRow; contratoFrames: ContratoFrameItem[]; allEstados: InfoItem[] }> = ({ record, contratoFrames, allEstados }) => {
  const estadoImpositivo = estadoImpositivoDelContrato(record as unknown as Contract, contratoFrames, allEstados);
  if (!estadoImpositivo) return <span className="text-xs text-gray-400">—</span>;
  // Un alta hecha a mano en ARCA y adoptada al sincronizar: se dice eso en vez del «Alta ARCA» genérico.
  if (record.altaArcaPresentada?.via === 'externa' && record.altaArcaPresentada.resultado === 'presentada') {
    return (
      <span
        title="El alta se detectó ya presentada en ARCA (hecha a mano, fuera de la plataforma) y se adoptó como propia: no se vuelve a presentar y sigue el circuito."
        className="inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-900/20 dark:text-teal-300 dark:border-teal-800"
      >
        Alta externa adoptada
      </span>
    );
  }
  return estadoImpositivo.data?.etiquetaSecundaria?.trim() ? <EstadoSecundarioBadge estado={estadoImpositivo} className="text-[10px] whitespace-nowrap" /> : <EstadoBadge name={estadoImpositivo.name} className="text-[10px] whitespace-nowrap" />;
};

/**
 * Celda "Empresa Contrato" / "Empresa Release" de la pestaña Alta temprana de ARCA: elegir (o
 * cambiar) la empresa directo desde la tabla, sin abrir el wizard completo de "Configurar Miembro".
 * La de Contrato es obligatoria para poder generar el TXT (un mismo archivo se sube a la sesión de
 * ARCA de UNA sola empresa, así que cada contrato tiene que tener la suya definida antes de poder
 * incluirse); la de Release es opcional.
 */
/** Campos de la fila que cambian al elegir (o quitar) la empresa de un documento. */
/**
 * Parche de fila al cambiar una empresa.
 *
 * Quitar la Empresa CONTRATO arrastra los tres datos que salen del padrón de ESE CUIT: sucursal,
 * actividad y la validación de la obra social. Sin empleadora ninguno tiene sujeto. El server los
 * borra; acá se refleja, o la fila queda mostrando valores que ya no existen en la base — y al
 * recargar aparecerían vacíos sin que nadie entienda por qué.
 *
 * La Empresa RELEASE no toca nada: no interviene en el alta.
 */
export const parcheEmpresa = (campo: 'contrato' | 'release', empresaId: string, label: string): Partial<ContractOverviewRow> =>
  campo === 'contrato'
    ? {
        empresaContratoId: empresaId,
        nombre_empresa_contrato: label,
        ...(empresaId
          ? {}
          : {
              sucursalArcaId: null,
              actividadArca: '',
              osId: null,
              obraSocialOrigen: '' as const,
              obraSocialConstatadaEn: '' as const,
              obraSocialConstatadaEl: '',
              obraSocialNoFigura: false,
              obraSocialBloqueada: false,
            }),
      }
    : { empresaReleaseId: empresaId, nombre_empresa_release: label };





/**
 * «Renovar» un contrato vencido: abre el wizard del equipo con ESE contrato precargado tal cual y las
 * fechas vacías. Guarda un contrato NUEVO al lado del vencido, que queda en el historial (ver
 * `renovando` en `ProjectTeamPage`).
 */
/**
 * Al lado de «NO VIGENTE»: el botón de renovar, o por qué no hace falta. Un contrato con otro posterior
 * ya está renovado; uno que todavía no empezó no se renueva; uno con renovación pedida ya está en
 * Solicitudes. Antes el botón salía siempre y se podía renovar dos veces.
 */
export const EstadoRenovacion: React.FC<{ record: ContractOverviewRow; grande?: boolean }> = ({ record, grande }) => {
  const tag = (texto: string, title: string, clase: string) => <span title={title} className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] uppercase font-bold whitespace-nowrap ${clase}`}>{texto}</span>;
  switch (record.renovacion) {
    case "renovar":
      return <BotonRenovar record={record} grande={grande} />;
    case "en_proceso":
      return tag("En proceso", "La renovación ya está en marcha (por Solicitudes o «Agregar miembro») y recorre el circuito de contratación.", "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300");
    case "renovado":
      return tag("Renovado", "La renovación terminó el circuito y todavía no venció. Cuando venza, se edita; no se renueva.", "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300");
    default:
      return null;
  }
};

export const BotonRenovar: React.FC<{ record: ContractOverviewRow; grande?: boolean }> = ({ record, grande = false }) => {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        navigate(`/projects/${record.projectId}/team`, { state: { openWizardFor: { userId: record.userId, contractIndex: record.contractIndex, renovar: true } } });
      }}
      title="Crear un contrato nuevo con los mismos datos de éste, para cargarle las fechas"
      className={`inline-flex items-center rounded font-bold bg-green-600 text-white hover:bg-green-700 transition-colors whitespace-nowrap ${grande ? "gap-1.5 px-3 py-1.5 text-xs" : "gap-1 px-1.5 py-0.5 text-[10px] uppercase"}`}
    >
      <FontAwesomeIcon icon={faRotateRight} className={grande ? "h-3 w-3" : "h-2.5 w-2.5"} />
      Renovar
    </button>
  );
};

const EmpresaSelectCellBase: React.FC<{ record: ContractOverviewRow; campo: 'contrato' | 'release'; requerido: boolean; onGuardado: (patch?: Partial<ContractOverviewRow>) => void }> = ({ record, campo, requerido, onGuardado }) => {
  const [guardando, setGuardando] = useState(false);
  const empresas = (campo === 'contrato' ? record.contratoEmpresas : record.releaseEmpresas) || [];
  const empresaIdActual = campo === 'contrato' ? record.empresaContratoId : record.empresaReleaseId;

  const guardar = async (empresaId: string) => {
    setGuardando(true);
    try {
      if (campo === 'contrato') await projectsAPI.updateContratoEmpresa(record.projectId, record.userId, record.contractIndex, empresaId);
      else await projectsAPI.updateReleaseEmpresa(record.projectId, record.userId, record.contractIndex, empresaId);
      // Se sabe exactamente qué cambió: se avisa el parche para actualizar SOLO esta fila, en vez de
      // recargar el listado entero por elegir una empresa.
      onGuardado(parcheEmpresa(campo, empresaId, empresas.find((e) => e.id === empresaId)?.label || ''));
    } catch (e: any) {
      sweetAlert.error('Error', e?.response?.data?.error || 'No se pudo guardar la empresa.');
    } finally {
      setGuardando(false);
    }
  };

  if (empresas.length === 0) {
    return (
      <span className="text-xs text-gray-400" title={`El proyecto no tiene empresas configuradas para ${campo === 'contrato' ? 'Contrato' : 'Release'}`}>
        Sin empresas
      </span>
    );
  }

  // El proyecto tiene una sola empresa de release y ya viene puesta: no hay nada que elegir.
  if (campo === 'release' && record.empresaReleaseDelProyecto && empresaIdActual) {
    return (
      <span className="text-xs font-medium text-gray-700 dark:text-gray-200" title="Es la única empresa de release del proyecto">
        {record.nombre_empresa_release || empresas.find((e) => e.id === empresaIdActual)?.label}
      </span>
    );
  }

  const faltaYEsRequerido = requerido && !empresaIdActual;

  // Un <select> nativo no puede tener un ícono adentro del control: el spinner se superpone
  // encima del select (con padding-left de más para no tapar el texto) para que se vea "dentro".
  return (
    <div className="relative inline-block">
      <select
        value={empresaIdActual || ''}
        disabled={guardando}
        onChange={(e) => guardar(e.target.value)}
        onClick={(e) => e.stopPropagation()}
        title={empresaIdActual ? 'Cambiar la empresa' : requerido ? 'Elegí la empresa — es obligatoria para generar el TXT' : 'Elegí la empresa (opcional)'}
        className={`text-xs rounded-md border py-1.5 bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500/40 disabled:opacity-50 disabled:cursor-wait ${guardando ? 'pl-6 pr-2' : 'px-2'} ${faltaYEsRequerido ? 'border-amber-400 dark:border-amber-600 text-amber-700 dark:text-amber-400 font-semibold' : 'border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200'}`}
      >
        <option value="">{empresaIdActual ? 'Sin empresa' : 'Elegir empresa...'}</option>
        {empresas.map((e) => (
          <option key={e.id} value={e.id}>
            {e.label}
          </option>
        ))}
      </select>
      {guardando && <FontAwesomeIcon icon={faSpinner} spin className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-blue-500 pointer-events-none" title="Guardando..." />}
    </div>
  );
};

/**
 * Estado de la obra social de un contrato. Son TRES, no dos.
 *
 * La distinción que faltaba es la del medio: se consultó ARCA y el organismo **no devolvió ninguna**.
 * Eso no es un pendiente, es una respuesta —esa persona no tiene afiliación registrada, así que la
 * del convenio es la correcta y quedó confirmada—, pero al colapsarlo con "constatada" o dejarlo en
 * "sin constatar" se perdía. Y es el caso MÁS COMÚN: la mayoría no tiene obra social propia. Sin este
 * estado, esas personas quedaban en ámbar para siempre aunque el trabajo ya estuviera hecho.
 *
 *  - `sin_validar`       nadie consultó. Rige la del convenio y el TXT sale igual.
 *  - `validada_default`  se consultó, ARCA no devolvió ninguna → sigue la del convenio, confirmada.
 *  - `validada_arca`     se consultó y ARCA devolvió una → esa reemplaza a la del convenio, y queda fija.
 *  - `no_registrada`     la que rige no está entre las que la empleadora declaró: ARCA rechaza el alta.
 *
 * Vive fuera de la celda porque lo usan CUATRO lugares que tienen que coincidir: la celda, el filtro,
 * el orden y el contador del botón de lote. Con la clasificación repetida en cada uno, el botón decía
 * 26 y el filtro traía 24 — que es exactamente lo que pasaba antes.
 */
export type { EstadoObraSocial };

export const estadoObraSocial = (_row: ContractOverviewRow, v: AfipValues): EstadoObraSocial => {
  // El error va primero: una obra social que la empleadora no registró hace que ARCA rechace el alta,
  // y eso importa más que si además está constatada.
  if (v.rnos && v.obraSocialRegistrada === false) return 'no_registrada';
  if (v.constatacion === 'no_figura') return 'validada_default';
  if (v.constatacion === 'afiliada') return 'validada_arca';
  return 'sin_validar';
};

/** Para ordenar: primero lo que hay que resolver. */
export const ORDEN_ESTADO_OS: Record<EstadoObraSocial, number> = { no_registrada: 0, sin_validar: 1, validada_default: 2, validada_arca: 3 };

export const FILTROS_OBRA_SOCIAL: Array<{ value: EstadoObraSocial; label: string }> = [
  { value: 'sin_validar', label: 'Sin validar en ARCA' },
  { value: 'validada_arca', label: 'Validadas — con obra social propia' },
  { value: 'validada_default', label: 'Validadas — sin afiliación (rige el convenio)' },
  { value: 'no_registrada', label: 'No registradas por la empleadora' },
];

/**
 * Celda "Obra social": qué RNOS (pos. 40-45) lleva este contrato y si está validado contra ARCA.
 *
 * Sin validar, la celda va VACÍA. La cascada del convenio se conoce —está en `rnosSugerido`— pero
 * mostrarla acá haría creer que ese código está confirmado, y es justo lo contrario: nadie lo miró.
 * El valor aparece recién cuando ARCA contesta. La referencia de qué va a quedar se muestra en el
 * modal, junto al botón de validar, donde sirve para anticipar y no para confundir.
 *
 * Solo el código de 6 dígitos: el nombre de la obra social mide hasta 40 caracteres y en una grilla
 * de 16 columnas empujaría todo lo demás fuera de la pantalla. El nombre completo, de dónde sale y
 * cuándo se validó van en el tooltip.
 *
 * NO es editable: validada = fija (el server rechaza sobrescribirla con un 409). Se cambia por
 * Re-constatar, desde el modal, no tipeando en la grilla.
 */
/*
  EL ENCUADRE, COMO UN GRUPO.

  Empresa → Convenio → Categoría → Obra social son una CADENA: cada una define el conjunto de la
  siguiente, y la última no se puede validar sin las tres de arriba. Sueltas entre las demás columnas
  se leen como cuatro datos independientes, y ahí «¿por qué no me deja validar?» no tiene respuesta a
  la vista.

  El grupo se marca con un borde a los costados y un fondo tenue —el mismo azul del rail de
  dependencias del modal, para que sea el mismo idioma en las dos pantallas— y las cabeceras llevan
  una flecha que dice la dirección. Sin la flecha, el borde agrupa pero no dice cuál manda.
/** La flecha que va al final de cada cabecera del grupo menos la última. */
/**
 * EL ANCHO DE LA COLUMNA DEL CHECK: 3rem EXACTAS, EN LAS DOS CELDAS.
 *
 * Es donde `left-12` ancla a «Datos ARCA», y ese 12 es un número escrito a mano. El ancho estaba
 * declarado solo en el `<th>` y como `w-12` pelado: bajo `table-layout: auto` eso es una sugerencia,
 * así que la columna podía resolver unos píxeles más angosta que 3rem. La celda de al lado, en
 * cambio, se ancla en 3rem fijas —no en «donde termine la anterior»—, y esa diferencia queda como
 * una ranura entre las dos por la que se ve pasar el contenido scrolleado.
 *
 * Con `min-w` y `max-w` iguales el ancho deja de negociarse y las dos celdas quedan pegadas. Mismo
 * criterio que `anchoColFija`, y por el mismo motivo.
 */
const ANCHO_COL_CHECK = 'w-12 min-w-[3rem] max-w-[3rem]';
/**
 * LAS FIJAS DE «GENERAR DOCUMENTOS»: check, Acciones, Fecha de creación y Usuario.
 *
 * Mismo criterio que las de Trámite impositivo (`anchoColFija`): `sticky` pide un `left` exacto, así
 * que cada fija tiene ancho cerrado (`min-w` = `max-w`) y la siguiente arranca donde termina esa.
 * Acciones mide 10rem porque es el botón «Enviar a firmar»; Fecha, 8rem.
 *
 *   check 0 → 3rem · Acciones 3 → 13rem · Fecha 13 → 21rem · Usuario desde 21rem
 *
 * Usuario es la última: no necesita ancho fijo, y lleva el borde y la sombra que marcan el corte.
 */
const FIRMA_ANCHO_ACCIONES = 'w-40 min-w-[10rem] max-w-[10rem]';
const FIRMA_IZQ_FECHA = 'left-[13rem]';
const FIRMA_ANCHO_FECHA = 'w-32 min-w-[8rem] max-w-[8rem]';
const FIRMA_IZQ_USUARIO = 'left-[21rem]';
const FIRMA_FIN_DE_FIJAS = ''; // 13/12/2026: las fijas se notan por el fondo más claro (index.css), ya no por un borde.
/** Ancho fijo de Colaborador y Tipo de Contrato en Contratados (07/11/2026): lo que no entra se corta con «…» y el título lo muestra entero. */
const ANCHO_COLABORADOR = 'w-[220px] min-w-[220px] max-w-[220px]';
const ANCHO_TIPO_CONTRATO = 'w-[150px] min-w-[150px] max-w-[150px]';

/**
 * EL COLABORADOR, IGUAL QUE EN SOLICITUDES (01/11/2026): arriba el badge «Renovación» si el contrato
 * salió de una solicitud de renovación; el nombre con el check de ARCA (el rótulo en el hover) y, si
 * quien pidió el alta dejó un comentario, su ícono —el hover lo muestra y el click lo abre—. Sin el
 * email debajo: ocupaba un renglón por fila y está en la ficha.
 */
/** «Solicitó»: los roles de coordinación o supervisión ARRIBA del nombre, como en Solicitudes. */
/** «Área / Turno» de un contrato: un renglón por área, con sus turnos al lado. */
/** Con la sede debajo, si la tiene (proyecto con varias sedes: la misma área puede estar en dos). */
const CeldaAreaTurno: React.FC<{ filas?: { area: string; turnos: string[]; sede?: string }[] }> = ({ filas }) =>
  filas && filas.length > 0 ? (
    <div className="flex flex-col gap-1 text-sm whitespace-nowrap">
      {filas.map((f, i) => (
        <span key={i} className="flex flex-col">
          <span>
            <span className="font-medium text-gray-900 dark:text-white">{f.area}</span>
            {f.turnos.length > 0 && <span className="text-gray-500 dark:text-gray-400"> · {f.turnos.join(', ')}</span>}
          </span>
          {f.sede && (
            <span className="mt-0.5 inline-flex w-fit items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-700 dark:border-orange-800 dark:bg-orange-900/20 dark:text-orange-300" title="Sede">
              <FontAwesomeIcon icon={faLocationDot} className="h-2.5 w-2.5" />
              {f.sede}
            </span>
          )}
        </span>
      ))}
    </div>
  ) : (
    <span className="text-sm text-gray-400">—</span>
  );

/** Valor del filtro «Solicitud» para los contratos que no salieron de una solicitud. */
const SIN_SOLICITUD = '__sin_solicitud__';

/** A quién reemplaza: el nombre o, si no se encontró a la persona, su legajo. */
const reemplazaA = (r: ContractOverviewRow): string => (!r.reemplazo ? '' : r.nombre_reemplazado || (r.empleado_id_reemplezado ? `Legajo ${r.empleado_id_reemplezado}` : ''));

/** Reemplazo, como la columna de Solicitudes: «Sí», a quién (si se encontró) y el motivo; si no, «No». */
const CeldaReemplazo: React.FC<{ r: ContractOverviewRow }> = ({ r }) =>
  r.reemplazo ? (
    <div className="min-w-[7rem]">
      <span className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">Sí</span>
      {r.nombre_reemplazado ? (
        <p className="mt-1 text-xs font-semibold text-gray-800 dark:text-gray-200 whitespace-nowrap">A {r.nombre_reemplazado}</p>
      ) : r.empleado_id_reemplezado ? (
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">Legajo {r.empleado_id_reemplezado}</p>
      ) : null}
      <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">{r.motivo_reemplazo || 'Sin motivo'}</p>
    </div>
  ) : (
    <span className="text-gray-400 dark:text-gray-500">No</span>
  );

const CeldaSolicito: React.FC<{ solicitante?: { nombre: string; roles: string[] } | null }> = ({ solicitante }) => (
  <div className="min-w-0">
    {solicitante?.nombre && solicitante.roles.some((x) => ROL_QUE_SOLICITA.test(x)) && (
      <div className="mb-1 flex flex-wrap gap-1">
        {solicitante.roles
          .filter((x) => ROL_QUE_SOLICITA.test(x))
          .map((x) => (
            <span key={x} className="inline-flex items-center rounded-full bg-blue-50 dark:bg-blue-900/30 px-2 py-0.5 text-[10px] font-medium text-blue-700 dark:text-blue-300">
              {x}
            </span>
          ))}
      </div>
    )}
    {solicitante?.nombre ? <p className="text-sm text-gray-900 dark:text-white truncate">{solicitante.nombre}</p> : <span className="text-sm text-gray-400">—</span>}
  </div>
);

export const CeldaColaborador: React.FC<{ r: ContractOverviewRow }> = ({ r }) => (
  <div className="min-w-0">
    {r.esRenovacion && (
      <div className="mb-1">
        <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">Renovación</span>
      </div>
    )}
    <p className="text-sm font-semibold whitespace-nowrap flex items-center gap-1.5 min-w-0 text-gray-900 dark:text-white">
      <span className="truncate" title={r.userName}>{r.userName}</span>
      <NombreArca estado={estadoNombreArca({ cuit: r.cuit, sinCuit: r.sinCuit, validado: r.userNombreValidadoArca })} rotuloEnTooltip />
      {r.solicitudComentarios && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void sweetAlert.mensaje(`Comentario de la solicitud · ${r.userName}`, r.solicitudComentarios || '');
          }}
          title={r.solicitudComentarios}
          aria-label="Ver el comentario de la solicitud"
          className="shrink-0 text-amber-500 hover:text-amber-600 dark:text-amber-400 dark:hover:text-amber-300"
        >
          <FontAwesomeIcon icon={faCommentDots} className="h-3.5 w-3.5" />
        </button>
      )}
    </p>
  </div>
);



/**
 * Sub-pestaña "Altas de ARCA | Constancia de CUIT": lista SOLO lectura de los contratos cuyo estado
 * actual es un estado impositivo, con su trámite (Alta temprana de ARCA / Constancia de CUIT),
 * filtros y exportación a CSV.
 */
/*
  LAS CELDAS PESADAS DE CADA FILA, MEMORIZADAS (pedido del 16/10/2026: «tarda mucho en seleccionar»).

  Tildar una fila cambia `selected`, y con él se volvía a dibujar la tabla entera: 25 filas con
  desplegables de empresa, convenio, categoría, actividad, sucursal y obra social, cada uno con cientos
  de opciones. Con esto, al tildar sólo se redibujan la casilla y el fondo de la fila; las celdas se
  dibujan de nuevo cuando cambian SUS datos.

  La comparación ignora las FUNCIONES: los callbacks se arman en línea (`(patch) => aplicarCambio(r,
  patch)`) y cambian de identidad en cada render, pero hacen lo mismo — `aplicarCambio` y `load` son
  `useCallback` y actualizan con `setRows(prev => …)`. Los objetos planos se comparan un nivel adentro:
  `resolveAfipValues(r, cat)` arma uno nuevo en cada render con los mismos valores.
*/
const igualesSinFunciones = (a: Record<string, unknown>, b: Record<string, unknown>): boolean => {
  const mismo = (x: unknown, y: unknown, profundo: boolean): boolean => {
    if (Object.is(x, y)) return true;
    if (typeof x === 'function' && typeof y === 'function') return true;
    if (!profundo || !x || !y || typeof x !== 'object' || typeof y !== 'object' || Array.isArray(x) !== Array.isArray(y)) return false;
    if (!Array.isArray(x) && (Object.getPrototypeOf(x) !== Object.prototype || Object.getPrototypeOf(y) !== Object.prototype)) return false;
    const kx = Object.keys(x as object);
    const ky = Object.keys(y as object);
    return kx.length === ky.length && kx.every((k) => mismo((x as any)[k], (y as any)[k], false));
  };
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => mismo(a[k], b[k], true));
};
function memoSinFunciones<P extends object>(C: React.ComponentType<P>): React.FC<P> {
  return React.memo(C, (a, b) => igualesSinFunciones(a as Record<string, unknown>, b as Record<string, unknown>)) as unknown as React.FC<P>;
}
const EmpresaSelectCell = memoSinFunciones(EmpresaSelectCellBase);
const ContractDocsColumns = memoSinFunciones(ContractDocsColumnsBase);
const ContractActionsCell = memoSinFunciones(ContractActionsCellBase);
const BadgeArca = memoSinFunciones(BadgeArcaBase);
export const EstadoImpositivoCell = memoSinFunciones(EstadoImpositivoCellBase);

/**
 * LOS CATÁLOGOS CON LOS QUE SE RESUELVEN LOS DATOS ARCA DE UNA FILA (`resolveAfipValues`): categorías,
 * tipos de contrato, obras sociales, sedes, empresas, sucursales, convenios y los defaults de la
 * instalación. Los usan Trámite impositivo y Generar Documentos (para el filtro de obra social): una
 * sola carga, para que las dos pestañas clasifiquen igual.
 *
 * Todos van por `cachedFetch` (5 min): cambiar de pestaña desmonta este componente y volvía a pedir
 * los nueve catálogos —el de convenios son 2669 filas, 841 KB— cada vez que se abría Contratos. Las
 * pantallas de Configuración invalidan la clave al escribir, así que lo que se edita se ve al instante.
 */
function useCatalogosArca(allEstados: InfoItem[]) {
  const [categorias, setCategorias] = useState<CategoriaSatItem[]>([]);
  const [roleFramesCat, setRoleFramesCat] = useState<RoleFrameItem[]>([]);
  const [tipos, setTipos] = useState<ContratoItem[]>([]);
  const [obrasSociales, setObrasSociales] = useState<SimpleCatalogItem[]>([]);
  const [sedes, setSedes] = useState<InfoItem[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  // Catálogo de Sucursales de ARCA: de acá salen el código de sucursal y las actividades del alta.
  const [arcaSucursales, setArcaSucursales] = useState<ArcaSucursal[]>([]);
  /*
    Los defaults de la INSTALACIÓN: el último escalón de la cascada de ARCA.

    Se traen una vez y viajan en el catálogo, igual que los nomencladores: la resolución de cada fila
    es una función pura y no puede ir a buscarlos por su cuenta. Si la request falla se sigue con {},
    que es exactamente el comportamiento anterior (contrato → empresa) — un default global que no
    llegó no puede bloquear la pantalla.
  */
  const [defaultsArcaGlobales, setDefaultsArcaGlobales] = useState<ArcaDefaults>({});
  useEffect(() => {
    cachedFetch(CLAVE_CACHE_DEFAULTS_ARCA, () => arcaDefaultsAPI.get())
      .then(setDefaultsArcaGlobales)
      .catch(() => setDefaultsArcaGlobales({}));
  }, []);
  const [convenios, setConvenios] = useState<SimpleCatalogItem[]>([]);
  // Qué importe del contrato declara cada modalidad de liquidación como retribución pactada.
  const [modalidadesLiquidacion, setModalidadesLiquidacion] = useState<Array<{ externalId?: string; retribucionPactada?: string }>>([]);

  useEffect(() => {
    cachedFetch(claveCacheCatalogo('/arca/modalidades-liquidacion'), () => createSimpleCatalogApi('/arca/modalidades-liquidacion').list())
      .then((l) => setModalidadesLiquidacion(l as any))
      .catch(() => setModalidadesLiquidacion([]));
    // Las claves son las mismas que usa Gestionar Equipo: lo que ya trajo una pantalla le sirve a la otra.
    cachedFetch('categoriaSat:all', () => categoriaSatAPI.list())
      .then(setCategorias)
      .catch(() => setCategorias([]));
    cachedFetch(CLAVE_CACHE_TIPOS_CONTRATO, () => contratosAPI.list())
      .then(setTipos)
      .catch(() => setTipos([]));
    cachedFetch(CLAVE_CACHE_OBRAS_SOCIALES, () => obrasSocialesApi.list())
      .then(setObrasSociales)
      .catch(() => setObrasSociales([]));
    cachedFetch('info:sede', () => infoAPI.listSedes())
      .then(setSedes)
      .catch(() => setSedes([]));
    cachedFetch(CLAVE_CACHE_EMPRESAS, () => companiesAPI.list())
      .then(setCompanies)
      .catch(() => setCompanies([]));
    cachedFetch(CLAVE_CACHE_SUCURSALES, () => arcaSucursalesAPI.list())
      .then(setArcaSucursales)
      .catch(() => setArcaSucursales([]));
    cachedFetch(CLAVE_CACHE_CONVENIOS, () => conveniosApi.list())
      .then(setConvenios)
      .catch(() => setConvenios([]));
    // De la función del contrato sale primero el puesto desempeñado del registro de 85.
    cachedFetch(CLAVE_CACHE_FUNCIONES, () => roleFrameAPI.list())
      .then(setRoleFramesCat)
      .catch(() => setRoleFramesCat([]));
  }, []);

  // Las empresas entran al catálogo por su obra social por defecto (ver la cascada en resolveAfipValues).
  // `estados` entra al catálogo para que el TXT derive el alta temprana del estado del contrato y no
  // del switch que se eliminó. `allEstados` ya estaba en scope: es la misma lista que arma las bandejas.
  const afipCat = useMemo(() => ({ categorias, tipos, obrasSociales, sedes, empresas: companies, sucursales: arcaSucursales, convenios, estados: allEstados, defaultsArcaGlobales, roleFrames: roleFramesCat, modalidadesLiquidacion }), [categorias, tipos, obrasSociales, sedes, companies, arcaSucursales, convenios, allEstados, defaultsArcaGlobales, roleFramesCat, modalidadesLiquidacion]);
  return { afipCat, companies };
}

export const ContractBulkAfipTab: React.FC<{
  allEstados: InfoItem[];
  contratoFrames: ContratoFrameItem[];
  releases: Release[];
  initialProjectId?: string;
  tipo: TabTramite;
  /** Informa al padre la cantidad de contratos de cada trámite, para mostrarla en sus propias pestañas. */
  onCounts?: (counts: { alta: number; cuit: number; firma: number; sinCuit: number }) => void;
}> = ({ allEstados, contratoFrames, releases, initialProjectId = '', tipo: filterTipo, onCounts }) => {
  // Tocar la fila abre el resumen del contrato (en Contratos; fuera de ahí no hay proveedor y no hace nada).
  const verContrato = useVerContratoEnModal();
  const [rows, setRows] = useState<ContractOverviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  /** Motivo por el que falló la carga (vacío = sin error). Ver `load()`. */
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [soloIncompletos, setSoloIncompletos] = useState(false);
  /** Sub-pestaña Constancia de CUIT: mostrar solo las que faltan o ya vencieron (el worklist). */
  const [soloPendientes, setSoloPendientes] = useState(false);

  // Mismo set de filtros que la pestaña Contratos (se aplican del lado del cliente sobre lo ya cargado).
  const [filterUserStatus, setFilterUserStatus] = useState('');
  const [filterVigencia, setFilterVigencia] = useState('');
  const [filterRolMobile, setFilterRolMobile] = useState('');
  const [filterTipoContrato, setFilterTipoContrato] = useState<string[]>([]);
  const [filterEstadoContrato, setFilterEstadoContrato] = useState<string[]>([]);
  /** Filtro por estado de la obra social: convierte la grilla en la cola de trabajo del trámite. */
  const [filterObraSocial, setFilterObraSocial] = useState<EstadoObraSocial | ''>('');
  const [filterReemplazo, setFilterReemplazo] = useState('');
  const [filterClientId, setFilterClientId] = useState('');
  // Preseleccionado cuando se entra desde el proyecto (Gestionar Equipo → Gestión masiva de Contratos).
  const [filterProjectId, setFilterProjectId] = useState(initialProjectId);
  // Empresa (ABM "Empresas"): agrupa/filtra las altas por la empleadora que las va a presentar en ARCA.
  const [filterEmpresaId, setFilterEmpresaId] = useState('');

  // Vista tabla / tarjetas (como Contratos): la tabla solo en pantallas grandes.
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [isLarge, setIsLarge] = useState(window.innerWidth >= 1024);
  useEffect(() => {
    const onResize = () => setIsLarge(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const effectiveViewMode = isLarge ? viewMode : 'cards';

  // Catálogos para resolver los datos ARCA (completitud). Ver `useCatalogosArca`.
  const { afipCat, companies } = useCatalogosArca(allEstados);
  // Detalle de completitud de una fila (modal).
  /**
   * Detalle de "Datos ARCA" abierto. Se guarda la IDENTIDAD de la fila, no la fila.
   *
   * Guardar `{ row, result }` congelaba una copia del momento en que se abrió el modal: al elegir la
   * empresa (o la obra social) desde adentro, el patch actualizaba la grilla pero el modal seguía
   * mostrando los datos viejos. Con la identidad, `detalle` se recalcula solo de `impositivoRows`.
   */
  const [detalleRef, setDetalleRef] = useState<{ _id: string; contractIndex: number } | null>(null);
  // Detalle de los datos para la Constancia de CUIT/CUIL (único requisito: el CUIT/CUIL).
  const [constancia, setConstancia] = useState<{ row: ImpositivoRow; cuil: string } | null>(null);
  /** El registro de lo ya presentado por Altas Masivas. */
  const [historialAltasOpen, setHistorialAltasOpen] = useState(false);
  /** Fila cuyo ⓘ de Obra Social se tocó: no se puede validar porque todavía no tiene empleadora. */
  const [obraSocialSinEmpresa, setObraSocialSinEmpresa] = useState<ContractOverviewRow | null>(null);
  // Explicación de qué son y de dónde salen los datos que exige la columna "Datos ARCA".
  const [datosAfipInfoOpen, setDatosAfipInfoOpen] = useState(false);
  /** El ⓘ de una pestaña de empleadora: de cuál se está mirando el resumen ('' = Todas). */
  /** El ⓘ de «Forzar Masivo A.R.C.A»: qué hace falta para poder presentar. */
  const [presentarInfoOpen, setPresentarInfoOpen] = useState(false);
  const [resumenEmpresa, setResumenEmpresa] = useState<{ id: string; nombre: string } | null>(null);
  // Explicación de qué es la columna "Datos CUIT/CUIL" y por qué gatea Validar / Validar ARCA Masivo.
  const [datosCuitInfoOpen, setDatosCuitInfoOpen] = useState(false);
  // Explicación de por qué "Empresa Contrato" es obligatoria (modal informativo).
  const [empresaContratoInfoOpen, setEmpresaContratoInfoOpen] = useState(false);

  /*
    EL NIVEL (Oro, Plata…) DE CADA CATEGORÍA, PARA VERLO AL ELEGIRLA.

    La valoración no es de la categoría sino de la ASOCIACIÓN función ↔ categoría: la misma categoría
    de ARCA puede ser Oro en una función y Plata en otra. Por eso hacen falta las dos cosas —las
    funciones y los niveles— y por eso el nivel se resuelve con el `rol_frame_id` del contrato de cada
    fila, no con la categoría sola.
  */
  const [rolesFrame, setRolesFrame] = useState<RoleFrameItem[]>([]);
  useEffect(() => {
    void roleFrameAPI
      .list()
      .then(setRolesFrame)
      .catch(() => setRolesFrame([]));
  }, []);

  const activeReleases = useMemo(() => releases.filter((r) => r.isActive), [releases]);

  // clave-estado (normalizada) → trámite impositivo, para los estados marcados como impositivos.
  const impositivoPorClave = useMemo(() => {
    const m = new Map<string, { tipo?: TipoImpositivo; name: string; aceptaSinCuit?: boolean }>();
    allEstados.filter((e) => e.data?.esImpositivo).forEach((e) => m.set(claveEstado(e.name), { tipo: e.data?.tipoImpositivo as TipoImpositivo | undefined, name: e.name, aceptaSinCuit: !!e.data?.aceptaSinCuit }));
    return m;
  }, [allEstados]);

  /** Nombres de los estados marcados como impositivos: son los únicos contratos que muestra esta pantalla. */
  const estadosImpositivos = useMemo(() => allEstados.filter((e) => e.data?.esImpositivo && e.name).map((e) => e.name), [allEstados]);

  // Se le piden al server SOLO los contratos con estado impositivo (unas decenas) en vez del padrón
  // entero: traerlo completo para descartarlo acá movía megas al pedo y el endpoint se pasaba del
  // timeout. Y si falla hay que decirlo — quedarse callado dejaba la pantalla igual que cuando no
  // hay contratos impositivos, así que un error de red se leía como "no hay nada que hacer acá".
  //
  // Va por `cachedFetch` porque cambiar de sub-pestaña desmonta el componente: sin caché, volver a
  // "Alta temprana" después de pasar por "Firma digital" repetía una consulta de varios segundos
  // para mostrar exactamente lo mismo. `load(true)` fuerza el refresco y es lo que usan las acciones
  // que modifican datos.
  // Estado que alimenta la bandeja de "Firma digital". Se pide acá —aunque esa pestaña sea otro
  // componente— porque esta es la única que está montada al abrir la página: es lo que permite
  // mostrar su contador sin haber entrado. `null` = todavía resolviéndose.
  const [estadoEnvioDoc, setEstadoEnvioDoc] = useState<string | null>(null);
  useEffect(() => {
    cachedFetch(`${CONTRACTS_OVERVIEW_CACHE}firma-config`, () => firmaDigitalAPI.config())
      .then((cfg) => setEstadoEnvioDoc(cfg?.estadoEnvioDocNombre || ''))
      .catch(() => setEstadoEnvioDoc(''));
  }, []);

  // Los contratos en "Envío de documentación" viajan en la misma consulta que los impositivos: son
  // los que necesita la pestaña de Firma y, de paso, evitan una segunda consulta solo para contarlos.
  const estadosPedidos = useMemo(() => (estadoEnvioDoc ? [...estadosImpositivos, estadoEnvioDoc] : estadosImpositivos), [estadosImpositivos, estadoEnvioDoc]);

  const load = useCallback(
    (force = false) => {
      // Sin la config todavía no se sabe qué estados pedir: esperar evita disparar la consulta
      // pesada dos veces (una sin el estado de envío y otra con él).
      if (estadoEnvioDoc === null) return Promise.resolve();
      if (estadosImpositivos.length === 0) {
        setRows([]);
        setLoading(false);
        return Promise.resolve();
      }
      /*
        EL CLIENTE Y EL PROYECTO VAN AL SERVER, no al filtro de abajo.

        Se pedían los contratos impositivos de TODO el tenant (`limit: 5000`) y el proyecto se
        descartaba acá, en `matchesCommonFilters`. Entrando desde Gestionar Equipo con un proyecto de
        65 personas eso eran 12,6 s y 1,1 MB —865 vínculos, 7462 contratos barridos— para quedarse con
        65: acotando la consulta, 661 ms y 55 KB.

        Los filtros siguen aplicándose abajo igual que siempre (son un no-op para estos dos): lo que
        cambia es que lo que no se va a mostrar tampoco se pide.
      */
      const key = `${CONTRACTS_OVERVIEW_CACHE}impositivos:${estadosPedidos.join(',')}:${ambito(filterClientId, filterProjectId)}`;
      if (force) invalidateRefCache(CONTRACTS_OVERVIEW_CACHE);
      setLoading(true);
      setLoadError('');
      return cachedFetch(key, () => usersAPI.listContractsOverview({ limit: 5000, origen: 'sistema', estados: estadosPedidos, clientId: filterClientId || undefined, projectId: filterProjectId || undefined }))
        .then((res) => setRows(res.rows))
        .catch((e: any) => {
          setRows([]);
          setLoadError(e?.response?.data?.error || e?.message || 'No se pudieron cargar los contratos.');
        })
        .finally(() => setLoading(false));
    },
    [estadosImpositivos, estadosPedidos, estadoEnvioDoc, filterClientId, filterProjectId],
  );

  useEffect(() => {
    load();
  }, [load]);

  /**
   * Aplica el cambio de UNA fila sin recargar el listado: con ~800 contratos, releer todo por haber
   * elegido una empresa son varios segundos de espera por cada click. El caché compartido se parchea
   * igual, así las otras pestañas ven el mismo dato sin volver a consultar.
   *
   * Si el que llama no sabe qué cambió (no manda parche), se recarga como antes.
   */
  const aplicarCambio = useCallback(
    (record: ContractOverviewRow, patch?: Partial<ContractOverviewRow>) => {
      if (!patch) return load(true);
      const esLaFila = (r: ContractOverviewRow) => r._id === record._id && r.contractIndex === record.contractIndex;
      setRows((prev) => prev.map((r) => (esLaFila(r) ? { ...r, ...patch } : r)));
      updateRefCache<{ rows: ContractOverviewRow[] }>(`${CONTRACTS_OVERVIEW_CACHE}impositivos:${estadosPedidos.join(',')}:${ambito(filterClientId, filterProjectId)}`, (data) => ({
        ...data,
        rows: (data.rows || []).map((r) => (esLaFila(r) ? { ...r, ...patch } : r)),
      }));
      return Promise.resolve();
    },
    [load, estadosPedidos, filterClientId, filterProjectId],
  );

  const handleDownloadContract = (record: ContractOverviewRow, empresaId?: string) => downloadContractRow(record, contratoFrames, empresaId);
  const handleDownloadRelease = (record: ContractOverviewRow, release: Release, empresaId?: string) => downloadReleaseRow(record, release, empresaId);
  const handleUploadAlta = async (record: ContractOverviewRow, file: File) => {
    await uploadAltaRow(record, file);
    void recargarDespidiendo();
  };

  // Genera el TXT de Alta masiva de ARCA para los contratos con datos completos del conjunto dado;
  // omite los incompletos (no se puede armar una línea válida) e informa cuántos quedaron afuera.
  // `max`: tope de altas del archivo (TXT URGENTE). Si se pasa, no se baja nada: recortar en
  // silencio dejaría afuera altas sin que nadie se entere de cuáles.
  /**
   * FRENA los dos TXT si algún contrato lleva una sucursal que no es de su empresa o una actividad
   * que esa empresa no tiene habilitada ahí (ver `problemasDeSucursalParaTxt`). Devuelve true si frenó.
   */
  const frenaPorSucursal = (items: { row: ImpositivoRow }[]): boolean => {
    const problemas = problemasDeSucursalParaTxt(items.map((x) => x.row), afipCat);
    if (problemas.length === 0) return false;
    sweetAlert.error('Sucursal o actividad que la empresa no tiene', mensajeDeSucursalParaTxt(problemas, empresaDeLaPestana?.razonSocial || ''));
    return true;
  };

  const generarTxt = (items: { row: ImpositivoRow; result: AfipRowResult }[], filenameBase: string, max?: number): boolean => {
    if (frenaPorSucursal(items)) return false;
    // Un TXT es de UNA empleadora: se sube logueado con su CUIT. Mezclar produce un archivo
    // rechazado o, peor, altas cargadas bajo la empresa equivocada — que ARCA acepta sin chistar y
    // recién se descubre después. Se corta ANTES de bajar el archivo.
    //
    // Se miran solo las filas que realmente entran: `buildAltaRecord` ya descarta las que no tienen
    // empleadora fija, así que contar las candidatas de un contrato sin decidir daría un falso error.
    const incluidas = items.filter((x) => buildAltaRecord(x.row, afipCat) !== null);
    const empresasDelLote = [...new Set(incluidas.map((x) => String(x.row.empresaContratoId)))];
    if (empresasDelLote.length > 1) {
      const nombres = empresasDelLote.map((id) => companies.find((c) => c._id === id)?.razonSocial || id);
      sweetAlert.error('El TXT sería de más de una empleadora', `El conjunto mezcla altas de ${nombres.join(' y ')}. El archivo se sube logueado con un solo CUIT: elegí una empresa en «Empresa Contrato» —o entrá desde el contexto de esa empresa— y generá un TXT por cada una.`);
      return false;
    }

    /**
     * ÚLTIMA BARRERA: solo entran los contratos sin errores de completitud.
     *
     * `buildAltaRecord` arma la línea con lo que hay: le alcanza con que los campos tengan valor. No
     * sabe, por ejemplo, que la obra social resuelta no está entre las registradas por esa empleadora
     * —una validación sobre el PAR (obra social, empresa) que puede romperse después de haber
     * guardado las dos cosas, sacando la obra social de la ficha de la empresa—. Un alta así se
     * genera perfecta y ARCA la rechaza.
     *
     * Por eso se filtra por `result.completo`, que sí mira los errores cruzados, en vez de confiar en
     * que la línea se haya podido armar.
     */
    const conProblemas = items.filter((x) => !x.result.completo);
    const registros = items
      .filter((x) => x.result.completo)
      .map((x) => buildAltaRecord(x.row, afipCat))
      .filter((r): r is string => r !== null);
    if (registros.length === 0) {
      sweetAlert.error('Sin datos completos', 'Ningún contrato del conjunto tiene todos los datos ARCA cargados. Completá los faltantes (columna «Datos ARCA») antes de generar el TXT.');
      return false;
    }
    if (max !== undefined && registros.length > max) {
      sweetAlert.error(`Más de ${max} altas`, `El TXT URGENTE admite hasta ${max} altas y el conjunto tiene ${registros.length} completas. Tildá como máximo ${max} contratos completos.`);
      return false;
    }
    const omitidos = items.length - registros.length;
    // Se nombra el motivo del primero: "se omitieron 3" sin decir por qué manda a abrir tres modales.
    const primerProblema = conProblemas[0]?.result.checks.find((c) => c.estado === 'error' || c.estado === 'falta');
    const detalleOmitidos = primerProblema ? ` El primero es ${conProblemas[0].row.userName}: ${primerProblema.detalle || primerProblema.label}.` : '';
    // El nombre lleva el CUIT de la empleadora, no su razón social: el archivo se sube logueado con
    // ese CUIT y es el dato con el que se coteja. Además dos razones sociales parecidas dan nombres
    // parecidos, y un TXT subido a la sesión equivocada ARCA lo acepta sin chistar.
    const cuitLote = String(companies.find((c) => c._id === empresasDelLote[0])?.cuit ?? '').replace(/\D/g, '');
    downloadTxt(buildAltaTxt(registros), `${filenameBase}${cuitLote ? `_${cuitLote}` : ''}_${hoyStamp()}.txt`);
    if (omitidos > 0) {
      sweetAlert.info('TXT generado', `Se incluyeron ${registros.length} alta(s). Se omitieron ${omitidos} contrato(s) por datos ARCA incompletos o mal cargados.${detalleOmitidos}`);
    } else {
      sweetAlert.success('TXT generado', `Se incluyeron ${registros.length} alta(s) en el archivo.`);
    }
    return true;
  };

  // Solo los contratos cuyo estado actual es impositivo, con su chequeo de completitud ARCA.
  const impositivoRows = useMemo<{ row: ImpositivoRow; result: AfipRowResult }[]>(() => {
    const out: { row: ImpositivoRow; result: AfipRowResult }[] = [];
    for (const r of rows) {
      const imp = impositivoPorClave.get(claveEstado(r.nombre_estado_empleado || ''));
      if (imp) {
        const row: ImpositivoRow = { ...r, _tipo: imp.tipo, _estadoName: imp.name, _aceptaSinCuit: imp.aceptaSinCuit };
        out.push({ row, result: resolveAfip(row, afipCat) });
      }
    }
    return out;
  }, [rows, impositivoPorClave, afipCat]);

  // Si la fila deja de ser impositiva (le cambiaron el estado), el modal se cierra solo: mostrar el
  // detalle ARCA de un contrato que ya no está en el listado sería peor que cerrarlo.
  const detalle = useMemo(() => (detalleRef ? impositivoRows.find((x) => x.row._id === detalleRef._id && x.row.contractIndex === detalleRef.contractIndex) || null : null), [impositivoRows, detalleRef]);

  /**
   * Constatación de obras sociales EN LOTE.
   *
   * Vive acá y no en una pantalla aparte porque el corte que importa —qué empleadora— ya está hecho
   * por las pestañas de arriba: el padrón se consulta por CUIL, pero el RNOS se declara por contrato
   * y es de la empleadora que presenta el alta.
   */
  /**
   * A QUÉ contratos apunta la corrida de validación. `null` = cerrado.
   *
   * Es un conjunto de claves y no un booleano porque hay tres formas de arrancar el mismo proceso —el
   * botón del contador (todos los pendientes del filtro), la selección de la grilla, y el botón de
   * una fila suelta— y las tres tienen que terminar en el MISMO motor. Un flujo aparte "para una
   * sola" es lo que se viene sacando a propósito: dos caminos por los que un RNOS entra al sistema
   * son dos formas de que diverjan.
   */
  const [loteObrasSociales, setLoteObrasSociales] = useState<Set<string> | null>(null);
  /** Progreso de la corrida automática, para no dejar la pantalla muda mientras guarda. */

  // Filtros de la barra superior (búsqueda + filtro avanzado), sin el trámite ni los toggles propios
  // de cada pestaña: se usa tanto para la tabla como para los contadores de las pestañas, que deben
  // reflejar los filtros activos (p. ej. "Contratos: Vigentes") aunque pertenezcan al otro trámite.
  const matchesCommonFilters = useCallback(
    (r: ImpositivoRow): boolean => {
      const q = search.trim().toLowerCase();
      if (!pasaFiltrosDeContrato(r, { usuarios: filterUserStatus, vigencia: filterVigencia, novedades: filterRolMobile, tipoContrato: filterTipoContrato, estadoContrato: filterEstadoContrato, reemplazo: filterReemplazo })) return false;
      if (filterClientId && r.clientId !== filterClientId) return false;
      if (filterProjectId && r.projectId !== filterProjectId) return false;
      if (q) {
        const hay = [r.userName, r.userEmail, r.clientName, r.projectName, r.nombre_contrato].some((v) => (v || '').toLowerCase().includes(q));
        if (!hay) return false;
      }
      return true;
    },
    [search, filterUserStatus, filterVigencia, filterRolMobile, filterTipoContrato, filterEstadoContrato, filterReemplazo, filterClientId, filterProjectId],
  );

  /**
   * La pestaña de empresa muestra SOLO lo de esa empleadora.
   *
   * Antes matcheaba contra las empresas CANDIDATAS del proyecto, así que la pestaña "FZERO" mostraba
   * 24 contratos sin asignar que no eran de FZERO: el número de la pestaña no significaba nada y el
   * TXT "de FZERO" salía vacío. Los que todavía no eligieron empleadora tienen su propia pestaña,
   * que es donde se asignan.
   */
  const matchesEmpresa = useCallback(
    (r: ImpositivoRow) => {
      if (!filterEmpresaId) return true;
      if (filterEmpresaId === SIN_EMPRESA) return !r.empresaContratoId;
      return String(r.empresaContratoId || '') === filterEmpresaId;
    },
    [filterEmpresaId],
  );

  const rowsPorFiltrosComunes = useMemo(() => impositivoRows.filter((x) => matchesCommonFilters(x.row) && matchesEmpresa(x.row)), [impositivoRows, matchesCommonFilters, matchesEmpresa]);

  // Filas del lote de obras sociales: las mismas que se están mirando (filtros + empleadora), con sus
  // valores ya resueltos. Solo se calculan con el lote abierto: son ~500 resoluciones completas de la
  // cascada y no hacen falta para pintar la tabla.
  const filasConstatacion = useMemo<FilaConstatacion[]>(
    () =>
      loteObrasSociales
        ? rowsPorFiltrosComunes
            .filter((x) => x.row._tipo === 'alta_temprana_afip' && loteObrasSociales.has(`${x.row._id}-${x.row.contractIndex}`))
            .map((x) => ({ row: x.row, valores: resolveAfipValues(x.row, afipCat) }))
        : [],
    [loteObrasSociales, rowsPorFiltrosComunes, afipCat],
  );

  /**
   * La empleadora de la tanda sale de las FILAS, no de la pestaña.
   *
   * La validación de "esta obra social está entre las registradas" es por CUIT, así que mezclar dos
   * empleadoras haría que el mismo RNOS sea válido para unas filas e inválido para otras dentro del
   * mismo lote. Si el conjunto no comparte una sola empleadora, el lote no se puede aplicar y la
   * pantalla lo dice — antes eso dependía de estar parado en la pestaña correcta, y desde "Todas" el
   * panel simplemente no aparecía, sin explicar por qué.
   */
  const empresaDelLote = useMemo(() => {
    const ids = new Set(filasConstatacion.map((f) => String(f.row.empresaContratoId || '')));
    return ids.size === 1 ? [...ids][0] : '';
  }, [filasConstatacion]);

  /*
    Acá vivía el disparo de la validación automática por extensión de navegador (Tampermonkey): se
    sembraba una cola en el almacén de la extensión, se abría ARCA y el script iba devolviendo los
    RNOS. Se sacó entero.

    No falló el problema: falló el mecanismo. El sandbox de la extensión, el permiso de Chrome que
    viene apagado, los eventos que no cruzaban, las versiones que había que reinstalar a mano, las
    copias duplicadas peleándose la misma cola, el contenido mixto al traer la lógica. Cada arreglo
    destapaba el siguiente y ninguno tenía que ver con leer una obra social.

    Lo reemplaza `frontend/tools/validar-obras-sociales.mjs`, que se cuelga por CDP del Chrome que el
    operador ya tiene abierto y logueado. Desde esta pantalla, el botón abre el panel de pegado
    —`ConstatarObrasSocialesLote`—, que es donde se pega el `CUIL,RNOS` que devuelve ese script y que
    ya tenía previsualización y validación contra las obras sociales registradas por la empleadora.
  */

  /**
   * Pendientes que NO se pueden validar todavía porque les falta la empleadora.
   *
   * Se cuentan aparte y se dicen: si entraran en el número del botón, este abriría una tanda que no
   * puede aplicar ninguna. Y si no se mencionaran, el contador diría 0 con 20 contratos pendientes a
   * la vista, que se lee como que el sistema no los ve.
   */
  const countSinEmpleadora = useMemo(
    () => rowsPorFiltrosComunes.filter((x) => x.row._tipo === 'alta_temprana_afip' && !x.row.empresaContratoId && estadoObraSocial(x.row, resolveAfipValues(x.row, afipCat)) === 'sin_validar').length,
    [rowsPorFiltrosComunes, afipCat],
  );

  // Los contadores siguen el mismo corte que la tabla: la gente sin CUIT se cuenta aparte y no
  // infla los trámites de ARCA, que no le aplican.
  const countAlta = rowsPorFiltrosComunes.filter((x) => x.row._tipo === 'alta_temprana_afip' && !noPoseeCuit(x.row.cuit, x.row.sinCuit)).length;
  const countCuit = rowsPorFiltrosComunes.filter((x) => x.row._tipo === 'constancia_cuit' && !noPoseeCuit(x.row.cuit, x.row.sinCuit)).length;
  const countSinCuit = rowsPorFiltrosComunes.filter((x) => noPoseeCuit(x.row.cuit, x.row.sinCuit)).length;

  // Contador de "Firma digital": los contratos en el estado de envío de documentación, con los mismos
  // filtros de la barra que aplican los otros dos, para que los tres números sean comparables.
  const claveEnvioDoc = estadoEnvioDoc ? claveEstado(estadoEnvioDoc) : '';
  const countFirma = useMemo(
    // Lo ya enviado a firmar no cuenta: salió de la bandeja (ver `rowsEnEnvio` en la pestaña de Firma).
    () => (claveEnvioDoc ? rows.filter((r) => claveEstado(r.nombre_estado_empleado || '') === claveEnvioDoc && !r.firmaEnviadaAt && matchesCommonFilters(r as ImpositivoRow)).length : 0),
    [rows, claveEnvioDoc, matchesCommonFilters],
  );

  // Ref para no re-disparar el aviso al padre por un `onCounts` con identidad nueva en cada render.
  const onCountsRef = useRef(onCounts);
  onCountsRef.current = onCounts;
  useEffect(() => {
    onCountsRef.current?.({ alta: countAlta, cuit: countCuit, firma: countFirma, sinCuit: countSinCuit });
  }, [countAlta, countCuit, countFirma, countSinCuit]);

  // Constancias de CUIT: vigentes vs. pendientes (las que faltan o ya vencieron, que son las que hay
  // que volver a pedirle a ARCA). Se cuentan sobre todas las de ese trámite, como countAlta/countCuit.
  const constanciaRows = useMemo(() => impositivoRows.filter((x) => x.row._tipo === 'constancia_cuit'), [impositivoRows]);
  const countConstPendientes = constanciaRows.filter((x) => constanciaPendiente(x.row)).length;
  const countConstVigentes = constanciaRows.length - countConstPendientes;

  /** Filtro de la pestaña de trámite. Separado para poder contar las pestañas de empresa con él. */
  const pasaFiltroTramite = useCallback(
    ({ row: r, result }: { row: ImpositivoRow; result: AfipRowResult }) => {
      // "Sin CUIT" agrupa a la gente sin CUIT/CUIL de CUALQUIERA de los dos trámites; las pestañas
      // de ARCA, al revés, la excluyen (esos trámites no le aplican y quedaría trabada ahí).
      if (filterTipo === 'sin_cuit') {
        if (!noPoseeCuit(r.cuit, r.sinCuit)) return false;
      } else {
        if (noPoseeCuit(r.cuit, r.sinCuit)) return false;
        if (filterTipo && r._tipo !== filterTipo) return false;
      }
      if (soloIncompletos && result.completo) return false;
      if (soloPendientes && filterTipo === 'constancia_cuit' && !constanciaPendiente(r)) return false;
      return true;
    },
    [filterTipo, soloIncompletos, soloPendientes],
  );

  const filtered = useMemo(() => {
    const base = rowsPorFiltrosComunes.filter(pasaFiltroTramite);
    // El filtro y el orden se resuelven con `estadoObraSocial`, la MISMA función que pinta la celda:
    // si cada uno clasificara por su cuenta, filtrar "sin constatar" podría traer filas que la celda
    // muestra en verde.
    return filterObraSocial ? base.filter((x) => estadoObraSocial(x.row, resolveAfipValues(x.row, afipCat)) === filterObraSocial) : base;
  }, [rowsPorFiltrosComunes, pasaFiltroTramite, filterObraSocial, afipCat]);

  /**
   * Cuántos contratos hay detrás de cada pestaña de empresa.
   *
   * Se cuenta SIN el filtro de empresa —si no, cada pestaña mostraría el total de la que está
   * seleccionada— pero CON el resto: el número tiene que coincidir con lo que se ve al entrar.
   */
  const conteoPorEmpresa = useMemo(() => {
    const base = impositivoRows.filter((x) => matchesCommonFilters(x.row) && pasaFiltroTramite(x));
    const porId = new Map<string, number>();
    let sinAsignar = 0;
    for (const { row: r } of base) {
      if (!r.empresaContratoId) sinAsignar++;
      else porId.set(String(r.empresaContratoId), (porId.get(String(r.empresaContratoId)) || 0) + 1);
    }
    return { porId, sinAsignar, total: base.length };
  }, [impositivoRows, matchesCommonFilters, pasaFiltroTramite]);

  /**
   * EL RESUMEN DE CADA PESTAÑA DE EMPLEADORA (el ⓘ de al lado): completos e incompletos para el TXT,
   * y obras sociales validadas y sin validar. Mismo corte que el número de la pestaña (`conteoPorEmpresa`):
   * los filtros de la barra sí, el de empresa no. Antes eran badges fijos arriba de la tabla que
   * contaban lo que se estaba mirando; acá cada empleadora tiene el suyo, y «Todas» el total.
   */
  const resumenPorEmpresa = useMemo(() => {
    const vacio = () => ({ total: 0, completos: 0, incompletos: 0, osTotal: 0, osValidadas: 0, osSinValidar: 0, osSinEmpleadora: 0 });
    const porId = new Map<string, ReturnType<typeof vacio>>([['', vacio()]]);
    const base = impositivoRows.filter((x) => matchesCommonFilters(x.row) && pasaFiltroTramite(x));
    for (const x of base) {
      const r = x.row;
      const claves = ['', r.empresaContratoId ? String(r.empresaContratoId) : null].filter((k): k is string => k !== null);
      for (const k of claves) {
        if (!porId.has(k)) porId.set(k, vacio());
        const t = porId.get(k)!;
        t.total++;
        if (x.result.completo) t.completos++;
        else t.incompletos++;
        if (r._tipo === 'alta_temprana_afip') {
          t.osTotal++;
          const estado = estadoObraSocial(r, resolveAfipValues(r, afipCat));
          if (estado === 'validada_arca' || estado === 'validada_default') t.osValidadas++;
          else if (estado === 'sin_validar') {
            t.osSinValidar++;
            if (!r.empresaContratoId) t.osSinEmpleadora++;
          }
        }
      }
    }
    return porId;
  }, [impositivoRows, matchesCommonFilters, pasaFiltroTramite, afipCat]);

  // Opciones de los selects del filtro avanzado. Salen de `impositivoRows` y no de `rows` porque en
  // la consulta también vienen los contratos en "Envío de documentación" (para el contador de Firma):
  // ofrecer un cliente o proyecto que solo tiene contratos de esos daría siempre cero resultados acá.
  const clientOptions = useMemo(() => {
    const m = new Map<string, string>();
    impositivoRows.forEach(({ row: r }) => r.clientId && m.set(r.clientId, r.clientName || r.clientId));
    return [...m].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [impositivoRows]);
  const projectOptions = useMemo(() => {
    const m = new Map<string, string>();
    impositivoRows
      .map(({ row }) => row)
      .filter((r) => !filterClientId || r.clientId === filterClientId)
      .forEach((r) => r.projectId && m.set(r.projectId, r.projectName || r.projectId));
    return [...m].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [impositivoRows, filterClientId]);
  const tipoContratoOptions = useMemo(() => opcionesDeTipoContrato(impositivoRows.map((x) => x.row), afipCat.tipos), [impositivoRows, afipCat.tipos]);
  const estadoContratoOptions = useMemo(() => opcionesDeEstadoContrato(impositivoRows.map((x) => x.row), allEstados), [impositivoRows, allEstados]);
  // Las empresas del filtro son las creadas en el ABM (no solo las ya usadas en algún contrato), para
  // poder elegir de antemano por cuál empresa se va a presentar el alta.
  const empresaOptions = useMemo(() => companies.map((c) => ({ value: c._id, label: c.razonSocial })).sort((a, b) => a.label.localeCompare(b.label)), [companies]);

  // Selección de filas para armar el TXT. Solo se pueden marcar los contratos con datos ARCA completos.
  const rowKey = (r: ContractOverviewRow) => `${r._id}-${r.contractIndex}`;
  const [selected, setSelected] = useState<Set<string>>(new Set());

  /*
    LO QUE SE VA DE LA BANDEJA, SE VE IRSE (15/11/2026, pedido del usuario), como en Solicitudes al aprobar.

    Después de una acción que puede mover contratos (validar CUIT, la corrida de altas de ARCA, enviar a
    Generar documentos) se vuelve a leer SIN el spinner y se compara con lo que había: los que estaban en
    esta variante y ya no, se despiden con el aviso de a dónde pasaron y se deslizan a la izquierda. La
    consulta trae también los de «Envío de documentación», así que se sabe el destino: si siguen y son de
    ese estado, pasaron a Generar documentos; si no vinieron, a Contratos (un tipo que no manda nada a
    firmar). Sólo para acciones que mueven: borrar un contrato también lo saca, y no «pasa» a ningún lado.
  */
  const salida = useSalidaDeFilas();
  const enEstaVariante = (r: ContractOverviewRow): boolean => {
    const imp = impositivoPorClave.get(claveEstado(r.nombre_estado_empleado || ''));
    if (!imp) return false;
    if (filterTipo === 'sin_cuit') return noPoseeCuit(r.cuit, r.sinCuit);
    return !noPoseeCuit(r.cuit, r.sinCuit) && (!filterTipo || imp.tipo === filterTipo);
  };
  const destinoDe = (n: ContractOverviewRow | undefined): string => {
    if (!n) return 'Contratos';
    if (claveEnvioDoc && claveEstado(n.nombre_estado_empleado || '') === claveEnvioDoc) return 'Generar documentos';
    const imp = impositivoPorClave.get(claveEstado(n.nombre_estado_empleado || ''));
    if (!imp) return 'Contratos';
    return `Trámite impositivo › ${noPoseeCuit(n.cuit, n.sinCuit) ? 'Sin CUIT' : imp.tipo === 'alta_temprana_afip' ? 'Alta temprana de ARCA' : 'Constancia de CUIT'}`;
  };
  const recargarDespidiendo = async () => {
    if (estadoEnvioDoc === null || estadosImpositivos.length === 0) return load(true);
    const antes = rows.filter(enEstaVariante);
    invalidateRefCache(CONTRACTS_OVERVIEW_CACHE);
    const key = `${CONTRACTS_OVERVIEW_CACHE}impositivos:${estadosPedidos.join(',')}:${ambito(filterClientId, filterProjectId)}`;
    let nuevas: ContractOverviewRow[];
    try {
      nuevas = (await cachedFetch(key, () => usersAPI.listContractsOverview({ limit: 5000, origen: 'sistema', estados: estadosPedidos, clientId: filterClientId || undefined, projectId: filterProjectId || undefined }))).rows;
    } catch {
      return load(true);
    }
    const porClave = new Map(nuevas.map((n) => [rowKey(n), n]));
    const seVan = antes.filter((r) => {
      const n = porClave.get(rowKey(r));
      return !n || !enEstaVariante(n);
    });
    if (seVan.length === 0) {
      setRows(nuevas);
      return;
    }
    const claves = seVan.map(rowKey);
    await salida.despedir(
      claves,
      seVan.map((r) => ({ nombre: r.userName, destino: destinoDe(porClave.get(rowKey(r))) })),
      () => {
        setRows(nuevas);
        setSelected((prev) => new Set([...prev].filter((k) => !claves.includes(k))));
      },
    );
  };
  /** Pestaña "Sin CUIT": fila cuyo modal de documentación de respaldo está abierto. */
  const [validacionRow, setValidacionRow] = useState<ContractOverviewRow | null>(null);
  /** Refresca la validación de UNA fila (y del modal abierto) sin recargar toda la tabla. */
  const aplicarValidacionSinCuit = useCallback((row: ContractOverviewRow, sinCuitValidacion: SinCuitValidacion) => {
    setRows((prev) => prev.map((x) => (x._id === row._id && x.contractIndex === row.contractIndex ? { ...x, sinCuitValidacion } : x)));
    setValidacionRow((prev) => (prev && prev._id === row._id && prev.contractIndex === row.contractIndex ? { ...prev, sinCuitValidacion } : prev));
  }, []);
  const toggleSel = (k: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  // Qué hace falta para poder tildar una fila depende del trámite: en Alta temprana de ARCA son los
  // datos completos para el TXT; en Constancia de CUIT alcanza con tener el CUIT/CUIL cargado (es lo
  // único que necesita "Validar ARCA Masivo").
  /** "Sin CUIT" usa el MISMO layout de columnas que "Constancia de CUIT" (Datos CUIT/CUIL, ARCA,
   *  Dropbox...). Lo que cambia es el contenido de la acción, no la tabla. */
  const layoutConstancia = filterTipo === 'constancia_cuit' || filterTipo === 'sin_cuit';

  /**
   * EL ENCUADRE —convenio, categoría y obra social— SOLO EXISTE EN LA RELACIÓN LABORAL.
   *
   * Los tres son atributos de un empleado en relación de dependencia: el CCT que lo encuadra, la
   * categoría dentro de ese CCT y la obra social que le corresponde. Una Constancia de CUIT es un
   * contrato con un MONOTRIBUTISTA — locación de servicios, no relación laboral—, así que ahí no hay
   * convenio que lo encuadre, ni categoría, ni obra social que declarar. No es que falten: no existen.
   *
   * Pedirlos igual tenía dos costos, y el segundo es el grave:
   *
   *   - tres columnas por fila diciendo «Elegí la empleadora» sobre datos que nunca van a ir;
   *   - y la invitación a completarlos. Cargarle un convenio y una categoría a un monotributista es
   *     declarar un encuadre que no corresponde, y el sueldo de esa categoría empieza a arrastrarse
   *     por cálculos que no son los suyos.
   *
   * Para el alta lo único que hace falta es la EMPRESA —con qué empleadora se firma— y de ahí ya sale
   * a firmar. El chequeo de completitud ya lo sabía: `resolveAfip` no reporta faltantes cuando el
   * contrato no genera alta temprana. Lo que faltaba era que la tabla dijera lo mismo.
   *
   * `sin_cuit` ya lo tenía resuelto por otro camino, y por eso la condición estaba escrita como
   * «distinto de sin_cuit» en siete lugares. Queda un solo nombre para la regla real.
   */
  const hayEncuadre = filterTipo === 'alta_temprana_afip';

  /**
   * LAS COLUMNAS QUE VIAJAN FIJAS, Y POR QUÉ ACÁ HAY NÚMEROS.
   *
   * «Usuario» está pegada a «Datos ARCA» y las dos quedan fijas al scrollear a lo ancho. Son
   * diecinueve columnas: sin eso, para cuando se llega a Convenio o a Estado Impositivo ya no se
   * sabe de quién es la fila, y había que volver al principio para leer el nombre.
   *
   * `position: sticky` pide un `left` concreto, así que el ancho de la columna del medio NO puede
   * quedar librado a su contenido: si crece, el `left` de «Usuario» deja de coincidir y las dos se
   * pisan o dejan un hueco. Por eso el ancho se fija acá y el offset se calcula a partir de él —los
   * dos salen de la misma línea justamente para que no puedan desincronizarse.
   *
   * Cambia por pestaña porque el contenido de esa columna cambia: en Alta temprana es un badge corto
   * («Completo», «12/13»), en Sin CUIT es un botón que dice «Enviar a Generar Documentos».
   */
  const anchoColFija = filterTipo === 'sin_cuit' ? 'w-60 min-w-[15rem] max-w-[15rem]' : 'w-44 min-w-[11rem] max-w-[11rem]';
  /**
   * LAS FIJAS (01/11/2026): a la izquierda el check y «Colaborador» (de quién es la fila); a la DERECHA,
   * pegada a las acciones, «Datos ARCA» (o «Acciones» en las otras pestañas). Esa se pega a la distancia
   * que mide la columna de acciones (--ancho-acciones, ver `useAnchoAcciones`), y la primera que scrollea
   * después de «Colaborador» es «Solicitud».
   */
  const cajaAccionesRef = useAnchoAcciones<HTMLDivElement>();
  /** El borde que abre el bloque fijo de la derecha, como el que cierra el de la izquierda. */
  const bordeInicioFijasDerecha = ''; // 13/12/2026: las fijas se notan por el fondo más claro (index.css), ya no por un borde.
  /** El borde marcado y la sombra van en la ÚLTIMA fija de la izquierda, que es «Colaborador». */
  const bordeFinDeFijas = ''; // 13/12/2026: las fijas se notan por el fondo más claro (index.css), ya no por un borde.

  /**
   * El check es de selección GENERAL: se puede marcar cualquier fila. Cada acción masiva aplica
   * después su propio criterio (el TXT arma solo los completos y avisa cuántos omitió; Validar ARCA
   * solo consulta los que tienen CUIT válido). Antes solo se podían marcar los contratos ya
   * completos, lo que dejaba fuera justo a los que había que corregir — no se podían tildar para
   * asignarles la Empresa en masa porque les faltaba, precisamente, la Empresa.
   */
  /**
   * Modo de la tanda: lo PRIMERO que se tilda decide para qué es la selección.
   *
   *  - una fila CON Empresa Contrato → la tanda es para validar obras sociales;
   *  - una fila SIN empresa → la tanda es para asignarles una.
   *
   * Mezclarlas era el problema: se tildaban 2 y «Validar obras sociales» decía (1), porque las que
   * no tienen empleadora no se pueden validar contra ARCA. Ahora, elegido el modo, el otro grupo
   * queda deshabilitado hasta destildar. Para cambiar la empresa a filas que YA la tienen, están
   * las pestañas de empresa de arriba (o «Sin asignar»), que ya dejan el listado homogéneo.
   */
  const modoSeleccion = useMemo<'con_empresa' | 'sin_empresa' | null>(() => {
    const primera = filtered.find((x) => selected.has(rowKey(x.row)));
    if (!primera) return null;
    return primera.row.empresaContratoId ? 'con_empresa' : 'sin_empresa';
  }, [filtered, selected]);
  const esSeleccionable = useCallback(
    (row: ImpositivoRow, _result: AfipRowResult): boolean => {
      if (filterTipo !== 'alta_temprana_afip' || !modoSeleccion) return true;
      return modoSeleccion === 'con_empresa' ? !!row.empresaContratoId : !row.empresaContratoId;
    },
    [filterTipo, modoSeleccion],
  );
  /**
   * Tildada PERO sin empleadora: «Validar obras sociales» la va a omitir.
   *
   * Se marca —check en ámbar y aviso en la fila— en vez de bloquear el check: tildar filas sin
   * empresa es justamente cómo se les asigna una en masa. Sin la marca, tildar 2 y ver «Validar
   * obras sociales (1)» se leía como que el botón contaba mal.
   */
  const omitidaEnValidacion = (r: ContractOverviewRow) => selected.has(rowKey(r)) && !r.empresaContratoId;
  const tituloCheck = (r: ContractOverviewRow) => {
    if (filterTipo === 'alta_temprana_afip' && modoSeleccion === 'con_empresa' && !r.empresaContratoId)
      return 'No se puede sumar a esta tanda: ya hay tildados contratos CON Empresa Contrato (para validar obras sociales) y este no tiene empresa, así que no se puede validar. Destildá los otros si querés asignarle una empresa.';
    if (filterTipo === 'alta_temprana_afip' && modoSeleccion === 'sin_empresa' && r.empresaContratoId)
      return 'No se puede sumar a esta tanda: ya hay tildados contratos SIN Empresa Contrato (para asignarles una). Destildá los otros si querés validar obras sociales.';
    if (omitidaEnValidacion(r)) return 'Tildada para asignarle una Empresa Contrato. Sin empresa no entra en «Validar obras sociales»: la obra social se valida contra el CUIT de la empleadora.';
    return 'Seleccionar para las acciones masivas (asignar Empresa, generar TXT, validar en ARCA)';
  };
  /**
   * Lo que toma el check de la cabecera. Sin nada tildado todavía no hay modo, así que «todos»
   * tiene que elegir uno: toma los que YA tienen empresa —los que se pueden validar— y solo si no
   * hay ninguno cae en los que no la tienen. Si tomara literalmente todos, el primer clic dejaría
   * la selección mezclada, que es justo lo que el modo evita.
   */
  const selectableFiltered = useMemo(() => {
    const base = filtered.filter((x) => esSeleccionable(x.row, x.result));
    if (filterTipo !== 'alta_temprana_afip' || modoSeleccion) return base;
    const conEmpresa = base.filter((x) => !!x.row.empresaContratoId);
    return conEmpresa.length > 0 ? conEmpresa : base;
  }, [filtered, esSeleccionable, filterTipo, modoSeleccion]);
  const allSel = selectableFiltered.length > 0 && selectableFiltered.every((x) => selected.has(rowKey(x.row)));
  const toggleAll = () =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (allSel) selectableFiltered.forEach((x) => n.delete(rowKey(x.row)));
      else selectableFiltered.forEach((x) => n.add(rowKey(x.row)));
      return n;
    });
  const seleccionados = useMemo(() => filtered.filter((x) => selected.has(rowKey(x.row))), [filtered, selected]);

  /*
    ORDEN POR COLUMNA, COMO UN DATATABLE (ver `components/ui/OrdenTabla`).

    Ordena TODO lo filtrado y después se pagina: ordenar sólo las 25 visibles sería mentir. Cada
    columna se ordena por lo que muestra —la razón social, no el id; el estado de la obra social en
    el orden de «primero lo que hay que resolver»—. Las de selectores leen el mismo valor resuelto
    que dibuja la celda (`resolveAfipValues`).
  */
  const { ordenados, orden, setOrden, alternar } = useOrdenTabla(filtered, {
    datosArca: ({ result }) => (result.completo ? 0 : result.faltantes),
    fechaCarga: ({ row }) => row.fecha_carga || '', // ISO o YYYY-MM-DD: los dos ordenan bien como texto
    usuario: ({ row }) => row.userName,
    ultimoContrato: ({ row }) => fechaISO(row.fecha_alta_contrato),
    cuit: ({ row }) => row.cuit,
    empresaContrato: ({ row }) => row.nombre_empresa_contrato,
    convenio: ({ row }) => resolveAfipValues(row, afipCat).convenioCategoria,
    categoria: ({ row }) => {
      const codigo = resolveAfipValues(row, afipCat).categoriaProf;
      return codigo ? String(afipCat.categorias.find((c: any) => String(c.data?.codigoAfip ?? '') === codigo)?.name || codigo) : '';
    },
    obraSocial: ({ row }) => ORDEN_ESTADO_OS[estadoObraSocial(row, resolveAfipValues(row, afipCat))],
    sucursal: ({ row }) => resolveAfipValues(row, afipCat).nombreSucursal,
    actividad: ({ row }) => resolveAfipValues(row, afipCat).actividad,
    empresaRelease: ({ row }) => row.nombre_empresa_release,
    cliente: ({ row }) => row.clientName,
    proyecto: ({ row }) => row.projectName,
    contrato: ({ row }) => row.nombre_contrato,
    estado: ({ row }) => row._estadoName,
    // Por defecto, el alta más próxima arriba, como Solicitudes (01/11/2026; antes, lo último cargado).
  }, ORDEN_POR_DEFECTO_CONTRATOS);
  const ordenProps = { orden, onAlternar: alternar };

  // Ojo: esto NO acota `filtered`. Solo dice qué filas se dibujan. Ver `usePaginado`.
  const pag = usePaginado(ordenados);
  /**
   * De lo tildado, lo que efectivamente se puede validar.
   *
   * La obra social se valida contra el CUIT de la empleadora: sin ella no hay contra qué. Se filtra
   * acá en vez de bloquear el check porque el check es de selección GENERAL — tildar filas SIN
   * empresa es justamente cómo se les asigna una en masa, que es el paso anterior a poder validarlas.
   */
  /**
   * Lo tildado que SE PUEDE validar: con empleadora asignada y TODAVÍA SIN VALIDAR.
   *
   * El segundo corte es nuevo y es el que evita gastar consultas al pedo: tildar una fila que ya
   * tiene su obra social no la vuelve a mandar a ARCA. Tildarla sigue sirviendo igual, porque es
   * como se la quita en masa (ver `objetivoBorrado`) — lo que no hace es entrar en la corrida.
   */
  const seleccionadosValidables = useMemo(
    () => seleccionados.filter((x) => !!x.row.empresaContratoId && estadoObraSocial(x.row, resolveAfipValues(x.row, afipCat)) === 'sin_validar'),
    [seleccionados, afipCat],
  );

  /**
   * TODO lo que se puede validar de lo que se está mirando, sin haber tildado nada.
   *
   * Es el mismo corte que `countSinConstatar` —misma función, mismos filtros— pero devolviendo las
   * filas y no el número: el contador y el botón no pueden discrepar.
   */
  const pendientesValidables = useMemo(
    () => rowsPorFiltrosComunes.filter((x) => x.row._tipo === 'alta_temprana_afip' && !!x.row.empresaContratoId && estadoObraSocial(x.row, resolveAfipValues(x.row, afipCat)) === 'sin_validar'),
    [rowsPorFiltrosComunes, afipCat],
  );

  /**
   * A quiénes agarra el botón: SOLO LO TILDADO.
   *
   * Esto REVIERTE lo que hacía antes —sin tildar nada agarraba a todos los pendientes del filtro— por
   * pedido explícito. La corrida no es gratis ni instantánea: abre el navegador del servidor y
   * consulta a ARCA de a una persona, minutos. Arrancarla sobre un conjunto que nadie eligió deja la
   * duda de qué se está por mandar, y esa duda aparece justo cuando ya empezó.
   *
   * `pendientesValidables` sigue vivo, pero ahora es solo para el hover del botón apagado: sirve para
   * decir cuántas hay para tildar, que es la pregunta que queda cuando el botón está en cero.
   */
  const objetivoValidacion = seleccionadosValidables;
  /**
   * Lo tildado que ya tiene la obra social validada. Hubo un botón para quitarlas en masa (se sacó el
   * 10/10/2026); queda porque la ayuda de «Validar» lo usa para explicar por qué está en cero.
   *
   * Los dos botones trabajan sobre lo tildado, pero este además exige que ya estén validadas: borrar
   * tira trabajo hecho contra ARCA — cada una de esas obras sociales costó una consulta real al
   * organismo, y recuperarlas es volver a correr la tanda entera. Un botón que sin tildar nada
   * borrara las 843 sería una sola pulsación entre el trabajo de una semana y cero.
   */
  const objetivoBorrado = useMemo(
    () => seleccionados.filter((x) => ['validada_arca', 'validada_default', 'no_registrada'].includes(estadoObraSocial(x.row, resolveAfipValues(x.row, afipCat)))),
    [seleccionados, afipCat],
  );


  // Se presenta SÓLO lo tildado (10/10/2026): antes, sin selección, tomaba todo lo filtrado, y un clic
  // de más mandaba a ARCA la bandeja entera. Para todo, el check de la cabecera (toma todas las páginas).
  const fuenteTxt = seleccionados;
  /*
    LA CORRIDA AUTOMÁTICA DE ALTA EN ARCA: «URGENTE» arma registros de 85 —informa puesto, convenio y
    situación de revista— y los pega en Altas Masivas, por tandas de 9. Corre en el SERVIDOR (ver
    `CorridaAltasArca` y `server/src/services/arca/corridaAltas.ts`), que vuelve a cotejar cada
    registro contra la base antes de mandarlo.

    El botón de Carga Masiva (archivo de 130) se sacó el 10/10/2026: el URGENTE es inmediato y queda
    como único camino. El motor de Carga Masiva sigue en el servidor por si hiciera falta volver.

    SOLO DESDE LA PESTAÑA DE UNA EMPRESA. Un TXT es de UNA empleadora y se presenta logueado con su
    CUIT: desde «Todas» o «Sin asignar» no hay a nombre de quién presentarlo.
  */
  const empresaDeLaPestana = filterEmpresaId && filterEmpresaId !== SIN_EMPRESA ? companies.find((c) => c._id === filterEmpresaId) : undefined;
  const motivoSinEmpresa = !empresaDeLaPestana ? 'Elegí la pestaña de UNA empresa (arriba, en «Empresa Contrato»): un TXT es de una sola empleadora y se presenta logueado con su CUIT.' : '';
  const completosTxt = fuenteTxt.filter((x) => x.result.completo).length;
  // URGENTE: completos para el de 130 Y con puesto y situación de revista (lo que agrega el de 85).
  const completos85 = useMemo(() => fuenteTxt.filter((x) => resolveAfip85(x.row, afipCat, x.result).completo), [fuenteTxt, afipCat]);
  const faltan85 = completosTxt - completos85.length;
  const [loteAltas, setLoteAltas] = useState<LoteParaPresentar | null>(null);
  const [corridaAltasOpen, setCorridaAltasOpen] = useState(false);

  /*
    ¿HACE CUÁNTO SE LEYÓ EL CATÁLOGO DE ARCA CON ESTA EMPLEADORA? Los códigos de las altas se validan
    contra ese espejo: si es viejo, ARCA pudo haber cambiado algo que todavía no vemos. Solo avisa (a los
    `DIAS_CATALOGO_VIEJO` días o si nunca se leyó): la barrera real es el estado de cada categoría.
  */
  const [lecturaCatalogo, setLecturaCatalogo] = useState<{ cuit: string; ultima: string | null } | null>(null);
  useEffect(() => {
    if (!empresaDeLaPestana) return setLecturaCatalogo(null);
    const cuit = String(empresaDeLaPestana.cuit || '').replace(/\D/g, '');
    arcaCatalogoAPI
      .empleadoras()
      .then((lista) => setLecturaCatalogo({ cuit, ultima: lista.find((x) => x.cuit === cuit)?.ultimaLectura ?? null }))
      .catch(() => setLecturaCatalogo(null));
  }, [empresaDeLaPestana?._id]);
  const diasCatalogo = lecturaCatalogo?.ultima ? Math.floor((Date.now() - new Date(lecturaCatalogo.ultima).getTime()) / 86_400_000) : null;
  const catalogoViejo = !!lecturaCatalogo && (diasCatalogo === null || diasCatalogo > DIAS_CATALOGO_VIEJO);

  // Si hay una corrida de altas en curso (se cerró el modal, se recargó la página), se reengancha.
  useEffect(() => {
    projectsAPI
      .estadoAltasArca()
      .then((r) => {
        if (r.corriendo) {
          setLoteAltas(null);
          setCorridaAltasOpen(true);
        }
      })
      .catch(() => {});
  }, []);

  // Con el período y el tipo de contrato: una misma persona puede ir varias veces (un alta por
  // período), y sin las fechas la lista parecía tener repetidos.
  const personaDe = (row: ImpositivoRow) => ({
    nombre: row.userName || '',
    cuil: String(row.cuit || '').replace(/\D/g, ''),
    alta: row.fecha_alta_contrato ? formatDate(row.fecha_alta_contrato) : '',
    altaISO: fechaISO(row.fecha_alta_contrato),
    baja: row.fecha_baja_contrato ? formatDate(row.fecha_baja_contrato) : '',
    contrato: row.nombre_contrato || '',
    proyecto: row.projectName || '',
  });


  /** URGENTE: registros de 85, al portapapeles, y la corrida que los pega en Altas Masivas. */
  /*
    Recibe QUÉ presentar y A NOMBRE DE QUIÉN: el botón general manda lo tildado con la empresa de la
    pestaña; el botón de cada fila manda esa sola fila con su propia Empresa Contrato, así se reusa el
    mismo modal para presentar a una persona sin tener que tildarla ni cambiar de pestaña.
  */
  const presentarAltasMasivas = async (fuente: typeof fuenteTxt = fuenteTxt, empresa: typeof empresaDeLaPestana = empresaDeLaPestana) => {
    if (!empresa) return;
    const completosDeLaFuente = fuente.filter((x) => resolveAfip85(x.row, afipCat, x.result).completo);
    // Antes que nada: una sucursal o actividad que la empresa no tiene frena también el URGENTE.
    if (frenaPorSucursal(fuente)) return;
    /*
      SIN PUESTO NO HAY REGISTRO DE 85, y se dice acá en vez de dejar el botón apagado: un botón gris
      no explica nada. Lo que falta es configuración (rol, categoría, convenio o default de la empleadora), no un
      dato de la persona, así que se nombra el lugar.
    */
    const sinPuesto = fuente.filter((x) => x.result.completo && !completosDeLaFuente.includes(x));
    if (sinPuesto.length > 0) {
      const nombres = sinPuesto.slice(0, 5).map((x) => x.row.userName).join(', ');
      // Lo más útil es decir QUÉ ROLES no lo tienen: con cargarlo en el rol se resuelven todos sus contratos.
      const porRol = new Map<string, number>();
      for (const x of sinPuesto) {
        const rol = rolesFrame.find((r) => Number(r.data?.rol?.id) === Number(x.row.rol_frame_id))?.name || 'sin Rol Empresa';
        porRol.set(rol, (porRol.get(rol) || 0) + 1);
      }
      const roles = [...porRol.entries()].map(([r, n]) => `${r} (${n})`).join(', ');
      sweetAlert.error(
        'Falta el puesto desempeñado',
        `Altas Masivas (registro de 85) exige el código de puesto desempeñado, y ${sinPuesto.length === 1 ? 'este contrato no lo tiene' : `${sinPuesto.length} contratos no lo tienen`}: ${nombres}${sinPuesto.length > 5 ? '…' : ''}. Roles sin puesto: ${roles}. Cargalo en el Rol Empresa (Usuarios → Roles Empresa), en la categoría (Configuración → ARCA → Categorías), como puesto por defecto del convenio (Convenios → editar el convenio: resuelve de una vez a todos los que trabajan bajo él) o como default de ${empresa.razonSocial} (ficha de la empresa → ARCA → Puesto Desempeñado). La Carga Masiva no lo necesita.`,
      );
      return;
    }
    const items = completosDeLaFuente.map((x) => ({ x, registro: buildAltaRecord85(x.row, afipCat) })).filter((y): y is { x: (typeof fuenteTxt)[number]; registro: string } => !!y.registro);
    // Sin tope: el servidor las presenta en tandas de a lo sumo MAX_ALTAS_MASIVAS (ver `tandasAltas.ts`).
    if (items.length === 0) return;
    const texto = buildAltasMasivasTexto(items.map((y) => y.registro));
    try {
      await navigator.clipboard.writeText(texto);
    } catch {
      sweetAlert.info('No se pudo copiar', 'El navegador no dejó copiar al portapapeles. El texto queda en el panel para copiarlo a mano.');
    }
    setLoteAltas({
      modo: 'altas_masivas',
      empresa: { _id: empresa._id, razonSocial: empresa.razonSocial, cuit: String(empresa.cuit || '').replace(/\D/g, '') },
      personas: items.map((y) => personaDe(y.x.row)),
      items: items.map((y) => ({ userProjectId: y.x.row._id, contractIndex: y.x.row.contractIndex, registro: y.registro })),
      texto,
    });
    setCorridaAltasOpen(true);
  };

  /*
    PRESENTAR UNA SOLA PERSONA: el mismo modal de «Forzar Masivo A.R.C.A» con esta fila sola.
    La empresa es la de la pestaña o, desde «Todas», la Empresa Contrato de la fila: el alta va a nombre
    de su empleadora igual. Sin empresa asignada no hay a nombre de quién presentarla.
  */
  /*
    FORZAR ES INMEDIATO Y TRABA A LA PERSONA (pedido del 02/11/2026: «que no se superpongan los días»).
    Antes de abrir la corrida se avisa hasta cuándo no se va a poder presentar otra alta de esa persona
    con esa empleadora y cuáles de sus otras altas pendientes quedan trabadas. La regla es la del servidor
    (`compartido/arca/vigenciaAltaPresentada.ts`).
  */
  const hoyArgentina = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
  const forzarFila = async (row: ImpositivoRow, result: AfipRowResult, empresa: typeof empresaDeLaPestana) => {
    const digitos = (v: unknown) => String(v ?? '').replace(/\D/g, '');
    const otras = impositivoRows
      .map((x) => x.row)
      .filter((x) => digitos(x.cuit) === digitos(row.cuit) && String(x.empresaContratoId || '') === String(row.empresaContratoId || '') && !(x._id === row._id && x.contractIndex === row.contractIndex))
      .filter((x) => !x.altaArcaPresentada || x.altaArcaPresentada.resultado === 'fallida')
      .map((x) => ({ alta: fechaISO(x.fecha_alta_contrato), baja: fechaISO(x.fecha_baja_contrato), tipoContrato: x.nombre_contrato }));
    const aviso = avisoForzarAlta({ nombre: row.userName, empresa: empresa?.razonSocial || '', hoy: hoyArgentina(), alta: { alta: fechaISO(row.fecha_alta_contrato), baja: fechaISO(row.fecha_baja_contrato), tipoContrato: row.nombre_contrato }, otras });
    const r = await sweetAlert.confirmParrafos(aviso.titulo, aviso.parrafos, 'Sí, forzar el alta', 'Cancelar');
    if (!r.isConfirmed) return;
    presentarAltasMasivas([{ row, result }] as typeof fuenteTxt, empresa);
  };
  /** El texto del botón «Forzar Alta A.R.C.A»: qué hace y hasta cuándo traba a la persona. */
  const tituloForzar = (row: ImpositivoRow, empresa: typeof empresaDeLaPestana) => {
    const libre = libreDesdeTrasAlta(fechaISO(row.fecha_baja_contrato), hoyArgentina());
    const f = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
    return `Forzar: se presenta YA en ARCA a nombre de ${empresa?.razonSocial}, sin esperar su día. Traba otras altas de ${row.userName} con esta empleadora hasta ${libre ? `el ${f(libre)} a las 00:00` : 'que se informe su baja'}.`;
  };
  const empresaParaPresentar = (row: ImpositivoRow) => empresaDeLaPestana || companies.find((c) => c._id === String(row.empresaContratoId || ''));
  const BotonPresentarFila = ({ row, result }: { row: ImpositivoRow; result: AfipRowResult }) => {
    const empresa = empresaParaPresentar(row);
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void forzarFila(row, result, empresa);
        }}
        disabled={!empresa}
        title={empresa ? tituloForzar(row, empresa) : 'Elegí la Empresa Contrato de este contrato para poder presentarlo'}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
      >
        <FontAwesomeIcon icon={faBolt} className="h-2.5 w-2.5" />
        Forzar Alta A.R.C.A
      </button>
    );
  };

  /**
   * Asignación masiva de Empresa (Contrato/Release). Es el mismo bloque en las tres pestañas del
   * trámite impositivo: la empresa hay que cargarla igual en todas, no solo en Alta temprana.
   */
  /*
    Ya no hace falta bloquear las acciones masivas mientras se valida: la validación dejó de correr
    adentro de esta pantalla. Ahora la hace un script aparte contra el Chrome del operador, y lo que
    vuelve es un pegado de `CUIL,RNOS` — no hay corrida en curso con la que competir.
  */
  const bloqueoPorValidacion = undefined;

  /*
    El resumen del contrato, desde esta pestaña: en Alta temprana lleva además el estado de los datos
    ARCA y, si está completo, «Forzar Alta A.R.C.A» (lo mismo que la columna Acciones de la fila).
  */
  const abrirResumen = (row: ImpositivoRow, result: AfipRowResult) => {
    if (!verContrato) return;
    if (filterTipo !== 'alta_temprana_afip') return verContrato(row, () => load(true));
    const empresa = empresaParaPresentar(row);
    verContrato(row, () => load(true), {
      result,
      onVerDatos: () => setDetalleRef({ _id: row._id, contractIndex: row.contractIndex }),
      onPresentar: result.completo ? () => void forzarFila(row, result, empresa) : undefined,
      presentarDeshabilitado: empresa ? undefined : 'Elegí la Empresa Contrato de este contrato para poder presentarlo',
    });
  };

  // Buscador y filtros fijos debajo del encabezado; la tabla pega el suyo debajo de ellos (ver `BarraFija`).
  const barra = useBarraFija();
  return (
    <div className="space-y-4" style={barra.raiz}>
      {/* Buscador + filtro avanzado (mismo que Contratos) + vista + acciones */}
      <div ref={barra.ref} className={`flex flex-col lg:flex-row gap-3 lg:items-start justify-between ${CLASE_BARRA_FIJA}`}>
        <div className="flex-1 w-full">
          <SearchAndFilters
            searchTerm={search}
            onSearchChange={setSearch}
            searchPlaceholder="Buscar por usuario, proyecto o contrato..."
            radioFilters={[
              filtroOrdenContratos(orden, setOrden, 'ultimoContrato'),
              {
                label: 'Estado de usuarios',
                value: filterUserStatus,
                onChange: setFilterUserStatus,
                options: OPCIONES_ESTADO_USUARIOS,
              },
              {
                label: 'Contratos',
                value: filterVigencia,
                onChange: setFilterVigencia,
                options: OPCIONES_VIGENCIA,
              },
            ]}
            // Tipo y estado de contrato: varios a la vez, en el modal de casillas (07/11/2026, pedido del usuario).
            multiSelectFilters={[
              { label: 'Tipo de contrato', values: filterTipoContrato, onChange: setFilterTipoContrato, placeholder: 'Todos los tipos', options: tipoContratoOptions },
              ...(estadoContratoOptions.length > 0 ? [{ label: 'Estado de contrato', values: filterEstadoContrato, onChange: setFilterEstadoContrato, placeholder: 'Todos los estados', options: estadoContratoOptions, renderOption: renderOpcionEstado }] : []),
            ]}
            selectFilters={[
              { label: 'Cliente', value: filterClientId, onChange: setFilterClientId, placeholder: 'Todos los clientes', options: clientOptions },
              { label: 'Proyecto', value: filterProjectId, onChange: setFilterProjectId, placeholder: 'Todos los proyectos', options: projectOptions },
              // El filtro de Empresa se hace con la columna "Empresa Contrato" de cada fila, no con un select general.
              { label: 'Novedades', value: filterRolMobile, onChange: setFilterRolMobile, placeholder: 'Todos', options: MOBILE_ROLE_OPTIONS },
              // Solo en Alta temprana: en Constancia de CUIT la obra social no participa del trámite.
              ...(filterTipo === 'alta_temprana_afip'
                ? [{ label: 'Obra social', value: filterObraSocial, onChange: (v: string) => setFilterObraSocial(v as EstadoObraSocial | ''), placeholder: 'Todas', options: FILTROS_OBRA_SOCIAL }]
                : []),
              {
                label: 'Reemplazo',
                value: filterReemplazo,
                onChange: setFilterReemplazo,
                placeholder: 'Con y sin reemplazo',
                options: OPCIONES_REEMPLAZO,
              },
            ]}
          />
        </div>
        {isLarge && (
          <div className="flex items-center gap-2 shrink-0">
            <button onClick={() => setViewMode('cards')} className={`px-4 py-2 rounded-md transition-all border dark:border-gray-700 ${viewMode === 'cards' ? 'bg-blue-500 text-white border-blue-500' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'}`} title="Vista de tarjetas">
              <FontAwesomeIcon icon={faGrip} className="h-4 w-4" />
            </button>
            <button onClick={() => setViewMode('table')} className={`px-4 py-2 rounded-md transition-all border dark:border-gray-700 ${viewMode === 'table' ? 'bg-blue-500 text-white border-blue-500' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'}`} title="Vista de tabla">
              <FontAwesomeIcon icon={faTable} className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Filtro de Empresa Contrato como tabs — solo en Alta temprana de ARCA (en Constancia de CUIT
          no aplica). Es el corte que decide de qué empleadora sale el TXT: el archivo se sube
          logueado con UN CUIT, así que "Todas" sirve para mirar, no para generar (ver `generarTxt`). */}
      {filterTipo === 'alta_temprana_afip' && empresaOptions.length > 0 && (
        <div className="flex items-center border-b border-gray-200 dark:border-gray-700 overflow-x-auto">
          <button onClick={() => setFilterEmpresaId('')} className={empresaTabClass(filterEmpresaId === '')}>
            Todas ({conteoPorEmpresa.total})
          </button>
          <button type="button" onClick={() => setResumenEmpresa({ id: '', nombre: 'Todas las empleadoras' })} title="Completos, incompletos y obras sociales de todas las empleadoras" className="mr-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 shrink-0">
            <FontAwesomeIcon icon={faCircleInfo} className="h-3.5 w-3.5" />
          </button>
          {/* Sin pestaña «Sin asignar» (10/10/2026): los contratos sin empleadora se ven en «Todas», y la
              empleadora se elige fila por fila. El valor `SIN_EMPRESA` sigue existiendo por el filtro. */}
          {empresaOptions.map((e) => (
            <React.Fragment key={e.value}>
              <button onClick={() => setFilterEmpresaId(e.value)} className={empresaTabClass(filterEmpresaId === e.value)}>
                {e.label} ({conteoPorEmpresa.porId.get(e.value) || 0})
              </button>
              {/* El ⓘ de la pestaña: completos, incompletos y obras sociales de ESA empleadora. */}
              <button type="button" onClick={() => setResumenEmpresa({ id: e.value, nombre: e.label })} title={`Completos, incompletos y obras sociales de ${e.label}`} className="mr-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 shrink-0">
                <FontAwesomeIcon icon={faCircleInfo} className="h-3.5 w-3.5" />
              </button>
            </React.Fragment>
          ))}
        </div>
      )}

      {/*
        * Barra de acciones masivas, en DOS líneas por familia de trabajo:
        *
        *   1) contadores del listado (qué falta) — solo informan;
        *   2) asignación masiva de Empresa Contrato / Empresa Release;
        *   3) el circuito ARCA: validar obras sociales,
        *      generar el TXT y subirlo a ARCA.
        *
        * Estaban todas en un mismo renglón que envolvía solo: la línea de corte caía donde entrara,
        * y los selectores de empresa terminaban pegados a «Validar obras sociales» como si fueran
        * del mismo trámite. Separadas, cada línea es una decisión.
        */}
      {filterTipo === 'alta_temprana_afip' && (
        <div className="space-y-2">
          {catalogoViejo && empresaDeLaPestana && (
            <div className="flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
              <FontAwesomeIcon icon={faTriangleExclamation} className="h-3.5 w-3.5 shrink-0" />
              {diasCatalogo === null ? (
                <span>
                  El catálogo de ARCA nunca se leyó con <strong>{empresaDeLaPestana.razonSocial}</strong>: los códigos se validan contra la copia del repo.
                </span>
              ) : (
                <span>
                  El catálogo de ARCA de <strong>{empresaDeLaPestana.razonSocial}</strong> se leyó hace {diasCatalogo} días: ARCA pudo haber cambiado algún código.
                </span>
              )}
              <LinkSiPuede to="/arca/catalogo" className="ml-1 font-semibold underline">
                Leer de ARCA
              </LinkSiPuede>
            </div>
          )}
          {/* El circuito ARCA, en el orden en que se hace: validar → TXT. La asignación masiva de
              Empresa, Convenio y Categoría y los ⓘ de cada botón se sacaron: cargaban la pantalla. */}
          {/* Toda la fila va SOLO con una empleadora elegida (25/10/2026): desde «Todas» no se puede
              presentar (un TXT es de UN CUIT) ni tiene sentido validar o mirar el registro sin saber de
              quién. Antes se veían los botones apagados y confundían; en «Todas» no hay nada acá. */}
          {empresaDeLaPestana && (
          <div className="flex flex-wrap items-center justify-end gap-3">
            {/* Lo que pasa solo, dicho al lado del botón manual: hasta acá la automática era invisible. */}
            <EstadoValidacionAutomaticaOS />

            <button
              type="button"
              /* Deshabilitado SOLO si no hay a quién validar. Y ahí el hover dice por qué es cero, que
                 casi siempre es «les falta la empleadora» — un dato accionable, no una instrucción. */
              disabled={objetivoValidacion.length === 0}
              onClick={() => setLoteObrasSociales(new Set(objetivoValidacion.map((x) => rowKey(x.row))))}
              title={
                objetivoValidacion.length > 0
                  ? `Valida la obra social de los ${objetivoValidacion.length} contratos tildados que están sin validar.`
                  : seleccionados.length === 0
                    ? pendientesValidables.length > 0
                      ? `Tildá los contratos que querés validar. Hay ${pendientesValidables.length} sin validar en lo que se está mirando.`
                      : countSinEmpleadora > 0
                        ? `Los ${countSinEmpleadora} contratos sin validar no tienen Empresa Contrato asignada. La obra social se valida contra el CUIT de la empleadora.`
                        : 'No hay obras sociales pendientes de validar en lo que se está mirando.'
                    : /* Hay filas tildadas y aun así el botón está en cero: los dos motivos son
                         distintos y llevan a acciones distintas, así que se dicen por separado. */
                      objetivoBorrado.length === seleccionados.length
                      ? `Los ${seleccionados.length} contratos tildados ya tienen la obra social validada: no se vuelven a consultar en ARCA.`
                      : 'Ninguno de los contratos tildados se puede validar: sin Empresa Contrato no hay CUIT de empleadora contra el cual consultar.'
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shrink-0"
            >
              <FontAwesomeIcon icon={faStethoscope} className="h-3.5 w-3.5" />
              {/* El número va ADENTRO de la etiqueta: «Validar obras sociales» a secas no deja saber si
                  son estas 20 o alguna otra cosa, y ese es justamente el dato que decide si apretarlo. */}
              {objetivoValidacion.length > 0 ? `Validar Masivo Obras Sociales (${objetivoValidacion.length})` : 'Validar Masivo Obras Sociales'}
            </button>

            <button
              onClick={() => presentarAltasMasivas()}
              disabled={!empresaDeLaPestana || completos85.length === 0}
              title={
                bloqueoPorValidacion ||
                motivoSinEmpresa ||
                (seleccionados.length === 0
                  ? 'Tildá los contratos a presentar (el check de la cabecera toma todos, de todas las páginas)'
                  : completosTxt === 0
                  ? 'Ninguno de los contratos tildados está completo para Altas Masivas'
                  : faltan85 > 0
                      ? `A ${faltan85} de los ${completosTxt} contrato(s) les falta el puesto desempeñado, que Altas Masivas exige. Apretá para ver dónde se carga`
                      : `Copia ${completosTxt} registro(s) de 85 al portapapeles y los presenta en ARCA por Altas Masivas${completosTxt > MAX_ALTAS_MASIVAS ? `, en ${Math.ceil(completosTxt / MAX_ALTAS_MASIVAS)} tandas de hasta ${MAX_ALTAS_MASIVAS}` : ''}`)
              }
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shrink-0"
            >
              <FontAwesomeIcon icon={faBolt} className="h-4 w-4" />
              {/* El número es lo que va a ARCA: los tildados completos, no todos los tildados. */}
              Forzar Masivo A.R.C.A{completos85.length > 0 ? ` (${completos85.length})` : ''}
            </button>
            <button type="button" onClick={() => setPresentarInfoOpen(true)} title="Qué hace falta para presentar en ARCA" aria-label="Qué hace falta para presentar en ARCA" className="-ml-1 text-amber-600 hover:text-amber-700 dark:text-amber-400 dark:hover:text-amber-300 shrink-0">
              <FontAwesomeIcon icon={faCircleInfo} className="h-4 w-4" />
            </button>
            {/* Lo que ya se presentó por URGENTE: una fila por persona, con lo que contestó ARCA. */}
            <button type="button" onClick={() => setHistorialAltasOpen(true)} title="Registro de lo ya presentado por Altas Masivas" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold border border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-900/20 transition-colors shrink-0">
              <FontAwesomeIcon icon={faFileLines} className="h-3.5 w-3.5" />
              Alta Temprana A.R.C.A
            </button>
          </div>
          )}
        </div>
      )}

      {/* Constancia de CUIT: worklist (qué falta pedirle a ARCA). */}

      {/* La automatización de esta variante (27/11/2026): valida el CUIT en ARCA sola. */}
      {filterTipo === 'constancia_cuit' && !loading && <AutomatizacionCard clave="validacionCuit" onCorrida={() => void recargarDespidiendo()} />}
      {filterTipo === 'constancia_cuit' && !loading && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400 border border-green-200/60 dark:border-green-800/60" title="Constancias cargadas y todavía vigentes">
              <FontAwesomeIcon icon={faCheck} className="h-3 w-3" />
              {countConstVigentes} vigentes
            </span>
            <button onClick={() => setSoloPendientes((v) => !v)} className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold border transition-colors ${soloPendientes ? 'bg-amber-500 text-white border-amber-500' : 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400 border-amber-200/60 dark:border-amber-800/60 hover:bg-amber-100 dark:hover:bg-amber-900/30'}`} title="Mostrar solo las constancias que faltan o ya vencieron">
              <FontAwesomeIcon icon={faTriangleExclamation} className="h-3 w-3" />
              {countConstPendientes} pendientes
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <BotonConsultarAfipBulk rows={seleccionados.map((x) => x.row)} onConsultado={() => void recargarDespidiendo()} />
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <LoadingSpinner message="Cargando contratos..." />
        </div>
      ) : loadError ? (
        <div className="flex flex-col items-center justify-center gap-3 py-16 px-4 text-center">
          <FontAwesomeIcon icon={faTriangleExclamation} className="h-8 w-8 text-red-500" />
          <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">No se pudieron cargar los contratos</p>
          <p className="text-xs text-gray-500 dark:text-gray-400 max-w-md">{loadError}</p>
          <button type="button" onClick={() => load(true)} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-colors">
            Reintentar
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={faFileInvoiceDollar} title="Sin contratos impositivos" description={impositivoRows.length === 0 ? 'Ningún contrato tiene hoy un estado impositivo (Alta temprana de ARCA o Constancia de CUIT). Asigná uno de esos estados en el contrato del miembro.' : 'No hay resultados con los filtros aplicados.'} />
      ) : effectiveViewMode === 'cards' ? (
        <>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {pag.visibles.map(({ row: r, result }) => {
            const cuil = cuitEsValido(r.cuit) ? fmtCuit(r.cuit) : '';
            return (
              <div key={`${r._id}-${r.contractIndex}`} onClick={(e) => esClicDeLaFila(e) && abrirResumen(r, result)} style={estiloDeSalida(salida.saliendo.has(rowKey(r)))} className={`${salida.saliendo.has(rowKey(r)) ? CLASE_SALIENDO : "bg-white"} dark:bg-gray-800 dark:bg-gray-800 rounded-xl border p-4 flex flex-col gap-3 ${verContrato ? 'cursor-pointer' : ''} ${selected.has(rowKey(r)) ? 'border-emerald-400 dark:border-emerald-700' : 'border-gray-200 dark:border-gray-700'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <input type="checkbox" checked={selected.has(rowKey(r))} disabled={!esSeleccionable(r, result)} onChange={() => toggleSel(rowKey(r))} title={tituloCheck(r)} className={`rounded border-gray-300 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0 ${omitidaEnValidacion(r) ? 'text-amber-500 focus:ring-amber-500' : 'text-emerald-600 focus:ring-emerald-500'}`} />
                    <FontAwesomeIcon icon={faUser} className="h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate inline-flex items-center gap-1.5 text-gray-900 dark:text-gray-100">
                        <span className="truncate">{r.userName}</span>
                        <NombreArca estado={estadoNombreArca({ cuit: r.cuit, sinCuit: r.sinCuit, validado: r.userNombreValidadoArca })} rotuloEnTooltip />
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{r.userEmail}</p>
                      {fmtCuit(r.cuit) && <p className="text-[10px] text-gray-400 font-mono truncate">CUIT {fmtCuit(r.cuit)}</p>}
                    </div>
                  </div>
                  {r.nombre_estado_empleado && <EstadoBadge name={r.nombre_estado_empleado} className="shrink-0 text-[10px]" />}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-gray-100 dark:border-gray-700/60">
                  <div className="min-w-0">
                    <span className="block text-[9px] font-bold text-gray-400 uppercase tracking-widest">Cliente</span>
                    <span className="text-gray-700 dark:text-gray-300 truncate block">{r.clientName || '—'}</span>
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[9px] font-bold text-gray-400 uppercase tracking-widest">Proyecto</span>
                    <span className="text-gray-700 dark:text-gray-300 truncate block">{r.projectName || '—'}</span>
                  </div>
                  <div className="min-w-0 col-span-2">
                    <span className="block text-[9px] font-bold text-gray-400 uppercase tracking-widest">Contrato</span>
                    <span className="text-gray-700 dark:text-gray-300 truncate block">{r.nombre_contrato || '—'}</span>
                  </div>
                </div>

                {r._tipo &&
                  (() => {
                    // Mismo criterio que TramiteImpositivoBadge: si el estado acepta gente sin CUIT y
                    // esta persona no lo tiene, el badge dice "Sin CUIT" (su trámite queda pendiente).
                    const sinCuitBadge = !!r._aceptaSinCuit && noPoseeCuit(r.cuit, r.sinCuit);
                    const cls = sinCuitBadge
                      ? 'bg-violet-100 text-violet-800 border-violet-500 border-dashed dark:bg-violet-500/25 dark:text-violet-200 dark:border-violet-400'
                      : r._tipo === 'alta_temprana_afip'
                        ? 'bg-purple-600 text-white border-purple-600 dark:bg-purple-500 dark:border-purple-500'
                        : 'bg-purple-50 text-purple-700 border-purple-300 dark:bg-purple-900/20 dark:text-purple-300 dark:border-purple-700';
                    return (
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border whitespace-nowrap w-fit ${cls}`}>
                        <FontAwesomeIcon icon={faFileInvoiceDollar} className="h-2.5 w-2.5" />
                        {sinCuitBadge ? 'Sin CUIT' : TIPO_LABEL[r._tipo]}
                      </span>
                    );
                  })()}

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100 dark:border-gray-700/60">
                  {layoutConstancia && (
                    <>
                      {filterTipo !== 'sin_cuit' && (
                        <button onClick={() => setConstancia({ row: r, cuil })} className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold border transition-colors ${cuil ? 'bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400 border-green-200 dark:border-green-800 hover:bg-green-100' : 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400 border-amber-200 dark:border-amber-800 hover:bg-amber-100'}`}>
                          <FontAwesomeIcon icon={cuil ? faCheck : faTriangleExclamation} className="h-2.5 w-2.5" />
                          CUIT/CUIL: {cuil ? 'OK' : 'Falta 1'}
                        </button>
                      )}
                      <ConstanciaBadge row={r} />
                      <CuitsDeLaConstancia row={r} />
                      <BotonValidarCuit row={r} onConsultado={() => void recargarDespidiendo()} compacto />
                    </>
                  )}
                  {filterTipo === 'alta_temprana_afip' && (
                    <>
                      <BadgeArca result={result} onClick={() => setDetalleRef({ _id: r._id, contractIndex: r.contractIndex })} prefijo="ARCA: " />
                      {result.completo && <BotonPresentarFila row={r} result={result} />}
                    </>
                  )}
                  <span className="ml-auto">
                    <ContractActionsButtons record={r} onDeleted={() => load(true)} />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
        <Paginador pagina={pag.pagina} totalPaginas={pag.totalPaginas} total={pag.total} desde={pag.desde} mostrados={pag.visibles.length} onPagina={pag.setPagina} />
        </>
      ) : (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700 shadow-sm overflow-clip">
          {/*
            UNA SOLA BARRA DE SCROLL: la de la página.

            Antes este div tenía un alto máximo (el que quedaba de pantalla) y scrolleaba solo. Con
            el scroll del documento encima quedaban DOS barras verticales anidadas: se scrolleaba la
            página, se llegaba a la tabla y la rueda pasaba a moverla a ella. Ahora el contenedor
            crece con su contenido y el único scroll vertical es el de la página.

            EL ENCABEZADO FIJO lo pone `TablaConEncabezadoFijo` (una copia sticky contra la página).
            Por eso esta caja va con `overflow-clip` y NO `overflow-hidden` (31/10/2026): un
            `overflow-hidden` es un contenedor de scroll, la copia se pegaba a ÉL y no a la página, y
            bajaba lo que mide el header de la pantalla sin scrollear — tapaba la primera fila y dejaba
            un hueco arriba. `overflow-clip` recorta las esquinas redondeadas sin ser contenedor.

            Lo que lo hace aceptable es el paginado (ver `usePaginado`): el recorrido es de 25 filas,
            no de 860, así que el encabezado nunca queda muy lejos.

            El eje X SIGUE siendo de este contenedor, y eso no cambió: las tres primeras columnas se
            quedan fijas con `sticky left-*`, que necesita justamente este scrollport horizontal.
          */}
          {/* Cuántos hay tildados y cómo soltarlos, como en Solicitudes (pedido del 16/10/2026). */}
          {selected.size > 0 && (
            <div className="flex flex-wrap items-center gap-3 border-b border-blue-200 bg-blue-50 px-4 py-2.5 text-sm dark:border-blue-900 dark:bg-blue-950/40">
              <span className="font-semibold text-blue-900 dark:text-blue-100">
                {selected.size} {selected.size === 1 ? "seleccionado" : "seleccionados"}
              </span>
              <button type="button" onClick={() => setSelected(new Set())} className="font-semibold text-gray-600 hover:underline dark:text-gray-300">
                Quitar selección
              </button>
            </div>
          )}
          <div ref={cajaAccionesRef} className="contents">
          <TablaConEncabezadoFijo todasLasFilas={pag.todas} tabla="w-full text-left border-separate border-spacing-0 min-w-[1650px]">
            <thead className="bg-gray-50 dark:bg-gray-900 shadow-sm">
              <tr className="border-b border-gray-100 dark:border-gray-800">
                <th className={`sticky left-0 z-[15] px-4 py-3 bg-gray-50 dark:bg-gray-900 ${ANCHO_COL_CHECK}`}>
                  <input type="checkbox" checked={allSel} onChange={toggleAll} disabled={selectableFiltered.length === 0} title={`Seleccionar los ${selectableFiltered.length} del listado (todas las páginas, no sólo la que se ve)`} className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed" />
                </th>
                {/*
                  * La columna fija, la que queda a la vista mientras se scrollea a lo ancho:
                  *
                  *  - en Alta temprana, «Datos ARCA»: es el semáforo de la fila —qué falta para
                  *    que esta persona entre en el TXT— y es lo que se está mirando todo el
                  *    tiempo. Acá «Acciones» ocupaba ese lugar con un «Generar TXT» por fila que
                  *    dependía, justamente, de lo que este badge dice (y que se hace en masa);
                  *  - en Constancia de CUIT y Sin CUIT se mantiene «Acciones», porque ahí sí
                  *    lleva la única forma de hacer el trámite de esa fila.
                  */}
                {/* «COLABORADOR», FIJA Y PRIMERA DESPUÉS DEL CHECK: de quién es la fila. */}
                <th className={`sticky left-12 z-[15] px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider bg-gray-50 dark:bg-gray-900 ${bordeFinDeFijas}`}>
                  <BotonOrden columna="usuario" {...ordenProps}>
                    Colaborador
                  </BotonOrden>
                </th>
                {/*
                  «Último Contrato», y no «Alta / Baja».

                  Una persona puede tener varios contratos en el proyecto, así que un par de fechas
                  sueltas no decía de CUÁL eran. Estas son las del último, que es el que manda para
                  el alta. El detalle no se pierde: la celda sigue rotulando sus dos líneas con
                  «Alta:» y «Baja:», y arriba lleva el badge de vigencia. Es la primera después de las
                  fijas (01/11/2026): en Alta temprana es la solicitud, lo primero que se mira.
                */}
                {/*
                  LAS COLUMNAS DE SOLICITUDES, EN EL MISMO ORDEN (01/11/2026, pedido del usuario): Colaborador, Último
                  contrato, Solicitud, Contrato, Horario, Solicitó, Rol/es Empresa, Cliente, Proyecto y Fecha de
                  creación. «Último contrato» es el ANTERIOR a éste de la persona (lo trae el server).
                */}
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider bg-gray-50 dark:bg-gray-900" title="El último contrato de la persona ANTERIOR a éste, en cualquier proyecto">
                  Último
                  <br />
                  contrato
                </th>
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900">
                  {/* EN ALTA TEMPRANA ES LA SOLICITUD APROBADA (01/11/2026): todavía no se presentó en ARCA, así
                      que «Último contrato» confundía —se leía como uno anterior y ya vigente—. Son las fechas
                      que se aprobaron y que van a ir al alta. En las otras pestañas sigue «Último contrato». */}
                  <BotonOrden columna="ultimoContrato" {...ordenProps} title={hayEncuadre ? "Ordenar por la fecha de alta de la solicitud aprobada" : "Ordenar por la fecha de alta del último contrato"}>
                    {/* «Alta / Baja» en todas las bandejas (11/11/2026, pedido del usuario): era «Solicitud» acá y en Solicitudes. */}
                    Alta / Baja
                  </BotonOrden>
                </th>
                {/* «Contrato» (con el estado arriba) pegada a «Solicitud» (01/11/2026). */}
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider bg-gray-50 dark:bg-gray-900">
                  <BotonOrden columna="contrato" {...ordenProps}>
                    Contrato
                  </BotonOrden>
                </th>
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider bg-gray-50 dark:bg-gray-900 whitespace-nowrap">Horario</th>
                {/* «Reemplazo» (07/12/2026, pedido del usuario): como en Solicitudes, si entra en reemplazo, de quién y el motivo. */}
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider bg-gray-50 dark:bg-gray-900 whitespace-nowrap" title="Si la persona entra en reemplazo de otra, y el motivo">Reemplazo</th>
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider bg-gray-50 dark:bg-gray-900 whitespace-nowrap" title="Quién cargó la solicitud que originó el contrato">Solicitó</th>
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider bg-gray-50 dark:bg-gray-900 whitespace-nowrap">Rol/es Empresa</th>
                {/* Acá vivía «Verificar (Opc)», una columna entera para un botón que copiaba el CUIT
                    y abría el portal de ARCA a mano. Se sacó: al lado de «Validar», que consulta el
                    Padrón sola y deja el resultado archivado, un segundo botón que manda a hacer lo
                    mismo a mano solo hacía dudar de cuál era el que valía. La columna sobrevive solo
                    para «Sin CUIT», donde el contenido es otro. */}
                {filterTipo === 'sin_cuit' && <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900">Validación</th>}
                {filterTipo === 'sin_cuit' && <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900">Documentación</th>}
                {layoutConstancia && (
                  <>
                    {filterTipo !== 'sin_cuit' && (
                      <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900">
                        <span className="inline-flex items-center gap-1.5">
                          Datos CUIT/CUIL
                          <button type="button" onClick={() => setDatosCuitInfoOpen(true)} title="Por qué a veces no se puede validar" className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 normal-case tracking-normal font-normal shrink-0">
                            <FontAwesomeIcon icon={faCircleInfo} className="h-3 w-3" />
                          </button>
                        </span>
                      </th>
                    )}
                    {filterTipo !== 'sin_cuit' && (
                      <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900" title="Estado en el Padrón de ARCA">
                        ARCA
                      </th>
                    )}
                    <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900" title="Si la constancia quedó archivada en Dropbox">
                      DROPBOX
                    </th>
                  </>
                )}
                {/* Sin «Alta ARCA» en Alta temprana (01/11/2026): una vez presentado en ARCA el contrato pasa a
                    Generar documentos, así que acá esa columna nunca tiene nada. */}
                {filterTipo !== 'sin_cuit' && filterTipo !== 'alta_temprana_afip' && <ContractDocsHeaders showContrato={false} showRelease={false} altaLabel="Alta Servicios" />}
                {/* Sin columna «CUIT» (01/11/2026): lo pidió el usuario; el CUIT se ve en el detalle de la fila. */}
                {/*
                  SIN EMPRESAS NI DATOS DEL ALTA (01/11/2026, pedido del usuario): fuera «Empresa Contrato», «Empresa
                  Release», «Convenio», «Categoría», «Obra Social», «Sucursal» y «Actividad». Todo eso se ve y se
                  edita en el modal de «Datos ARCA» (el badge «Completo» / «Falta…» de cada fila). Si a una fila le
                  falta la Empresa Contrato, el selector aparece debajo del contrato.
                */}
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider bg-gray-50 dark:bg-gray-900">
                  <BotonOrden columna="cliente" {...ordenProps}>
                    Cliente
                  </BotonOrden>
                </th>
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider bg-gray-50 dark:bg-gray-900">
                  <BotonOrden columna="proyecto" {...ordenProps}>
                    Proyecto
                  </BotonOrden>
                </th>
                {/* «Fecha de creación»: cuándo se cargó el contrato. Es el orden con el que abre la tabla.
                    La última de las que scrollean, pegada a las fijas de la derecha (01/11/2026). */}
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900" title="Cuándo se cargó el contrato en WeProdu">
                  <BotonOrden columna="fechaCarga" {...ordenProps}>
                    Fecha Solicitud
                  </BotonOrden>
                </th>
                {/* Sin «Estado» (va como badge arriba del contrato) ni «Estado Impositivo» (repetía la pestaña), 01/11/2026. */}
                {filterTipo === 'alta_temprana_afip' ? (
                  <th className={`sticky right-[var(--ancho-acciones,100px)] z-[15] px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900 ${anchoColFija} ${bordeInicioFijasDerecha}`}>
                    <span className="inline-flex items-center gap-1.5">
                      <BotonOrden columna="datosArca" {...ordenProps} title="Ordenar por lo que falta para el TXT">
                        Datos ARCA
                      </BotonOrden>
                      <button type="button" onClick={() => setDatosAfipInfoOpen(true)} title="Por qué a veces no se puede generar el TXT" className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 normal-case tracking-normal font-normal shrink-0">
                        <FontAwesomeIcon icon={faCircleInfo} className="h-3 w-3" />
                      </button>
                    </span>
                  </th>
                ) : (
                  <th className={`sticky right-[var(--ancho-acciones,100px)] z-[15] px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900 ${anchoColFija} ${bordeInicioFijasDerecha}`}>Acciones</th>
                )}
                <ContractActionsHeader />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {pag.enTabla.map(({ row: r, result }) => (
                <tr key={`${r._id}-${r.contractIndex}`} onClick={(e) => esClicDeLaFila(e) && abrirResumen(r, result)} style={estiloDeSalida(salida.saliendo.has(rowKey(r)))} className={`group ${salida.saliendo.has(rowKey(r)) ? CLASE_SALIENDO : ""} hover:bg-gray-50 dark:hover:bg-gray-900/20 ${verContrato ? 'cursor-pointer' : ''} ${selected.has(rowKey(r)) ? 'bg-emerald-50/50 dark:bg-emerald-900/10' : ''}`}>
                  <td className={`sticky left-0 z-[5] px-4 py-3 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-[#1c2634] ${ANCHO_COL_CHECK} ${selected.has(rowKey(r)) ? '!bg-[#f6fefa] dark:!bg-[#1d2d37]' : ''}`}>
                    <input type="checkbox" checked={selected.has(rowKey(r))} disabled={!esSeleccionable(r, result)} onChange={() => toggleSel(rowKey(r))} title={tituloCheck(r)} className={`rounded border-gray-300 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${omitidaEnValidacion(r) ? 'text-amber-500 focus:ring-amber-500' : 'text-emerald-600 focus:ring-emerald-500'}`} />
                  </td>
                  {/* «Colaborador», fija y primera después del check. */}
                  <td className={`sticky left-12 z-[5] px-4 py-3 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-[#1c2634] ${bordeFinDeFijas} ${selected.has(rowKey(r)) ? '!bg-[#f6fefa] dark:!bg-[#1d2d37]' : ''}`}>
                    <CeldaColaborador r={r} />
                  </td>
                  {/* Último contrato: el anterior de la persona, como en Solicitudes. */}
                  <td className="px-4 py-3 text-sm text-gray-500 whitespace-nowrap" title={r.ultimoContrato ? [r.ultimoContrato.nombre, r.ultimoContrato.proyecto].filter(Boolean).join(' · ') : 'Sin contratos anteriores a éste'}>
                    {r.ultimoContrato ? (
                      (() => {
                        const vigenteAnterior = isContractVigente(r.ultimoContrato.alta, r.ultimoContrato.baja || undefined, r.ultimoContrato.estadoContrato);
                        return (
                          <div className="flex flex-col gap-1">
                            <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] uppercase font-bold w-fit ${vigenteAnterior ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'}`}>{vigenteAnterior ? 'VIGENTE' : 'NO VIGENTE'}</span>
                            <div className="flex flex-col gap-0.5 text-xs">
                              <span><span className="text-gray-400">Alta:</span> {formatDate(r.ultimoContrato.alta)}</span>
                              <span><span className="text-gray-400">Baja:</span> {r.ultimoContrato.baja ? formatDate(r.ultimoContrato.baja) : '—'}</span>
                            </div>
                          </div>
                        );
                      })()
                    ) : (
                      <span className="text-gray-300 dark:text-gray-600">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-500 dark:text-gray-500 whitespace-nowrap">
                    {(() => {
                      const vigente = isContractVigente(r.fecha_alta_contrato, r.fecha_baja_contrato, r.estadoContrato);
                      return (
                        <div className="flex flex-col gap-1">
                          {/* En Alta temprana todavía no se presentó: no es un contrato vigente o vencido sino la
                              solicitud aprobada, con el tag verde de Solicitudes (01/11/2026). Sin renovar al lado. */}
                          {hayEncuadre ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] uppercase font-bold w-fit bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400">
                              <FontAwesomeIcon icon={faCheck} className="text-[8px]" />
                              Solicitud aprobada
                            </span>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] uppercase font-bold w-fit ${vigente ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'}`}>{vigente ? 'VIGENTE' : 'NO VIGENTE'}</span>
                              <EstadoRenovacion record={r} />
                            </div>
                          )}
                          <div className="flex flex-col gap-0.5 text-xs">
                            <span>
                              <span className="text-gray-400">Alta:</span> {formatDate(r.fecha_alta_contrato)}
                            </span>
                            <span>
                              <span className="text-gray-400">Baja:</span> {r.fecha_baja_contrato ? formatDate(r.fecha_baja_contrato) : '—'}
                            </span>
                          </div>
                          {/* Como en Solicitudes: si se pisa con el último contrato de la persona. */}
                          {r.ultimoContrato && seSuperpone(r.fecha_alta_contrato, r.fecha_baja_contrato || null, r.ultimoContrato.alta, r.ultimoContrato.baja) && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] uppercase font-bold w-fit bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400" title="Las fechas se superponen con el último contrato de la persona">
                              <FontAwesomeIcon icon={faTriangleExclamation} /> Superpone
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                  {/* El estado, arriba del contrato como en Solicitudes (01/11/2026): sin columna propia. */}
                  <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300 whitespace-nowrap">
                    <div className="flex flex-col items-start gap-1">
                      <EstadoBadge name={r._estadoName} />
                      <span>{r.nombre_contrato || '—'}</span>
                      {/* Sin columna de empresa: si falta la Empresa Contrato, se elige acá. */}
                      {!r.empresaContratoId && (
                        <div onClick={(e) => e.stopPropagation()}>
                          <EmpresaSelectCell record={r} campo="contrato" requerido={filterTipo === 'alta_temprana_afip'} onGuardado={(patch) => aplicarCambio(r, patch)} />
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400 whitespace-nowrap">{r.hora_inicio && r.hora_fin ? `${r.hora_inicio} - ${r.hora_fin}` : '-'}</td>
                  <td className="px-4 py-3 text-sm">
                    <CeldaReemplazo r={r} />
                  </td>
                  <td className="px-4 py-3">
                    <CeldaSolicito solicitante={r.solicitante} />
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400 whitespace-nowrap">{r.nombreRolFrame || 'Sin rol'}</td>
                  {filterTipo === 'sin_cuit' && (
                    <td className="px-4 py-3">
                      <CeldaValidacionSinCuit row={r} onAbrir={() => setValidacionRow(r)} onCambio={(v) => aplicarValidacionSinCuit(r, v)} />
                    </td>
                  )}
                  {filterTipo === 'sin_cuit' && (
                    <td className="px-4 py-3">
                      <CeldaDocumentacionSinCuit row={r} onAbrir={() => setValidacionRow(r)} onCambio={(v) => aplicarValidacionSinCuit(r, v)} />
                    </td>
                  )}
                  {layoutConstancia && (
                    <>
                      {filterTipo !== 'sin_cuit' && (
                        <td className="px-4 py-3">
                          {(() => {
                            const cuil = cuitEsValido(r.cuit) ? fmtCuit(r.cuit) : '';
                            return (
                              <button onClick={() => setConstancia({ row: r, cuil })} title="Ver los datos necesarios para buscar la Constancia de CUIT/CUIL en ARCA" className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold border whitespace-nowrap transition-colors ${cuil ? 'bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400 border-green-200 dark:border-green-800 hover:bg-green-100' : 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400 border-amber-200 dark:border-amber-800 hover:bg-amber-100'}`}>
                                <FontAwesomeIcon icon={cuil ? faCheck : faTriangleExclamation} className="h-2.5 w-2.5" />
                                {cuil ? 'Completo' : 'Falta 1'}
                              </button>
                            );
                          })()}
                        </td>
                      )}
                      {/* Estado en ARCA y archivado en Dropbox, por separado (acciones — Validar/ARCA — viven en la columna sticky "Acciones"). */}
                      {filterTipo !== 'sin_cuit' && (
                        <td className="px-4 py-3">
                          <ArcaBadge row={r} />
                        </td>
                      )}
                      <td className="px-4 py-3">
                        <DropboxBadge row={r} />
                      </td>
                    </>
                  )}
                  {filterTipo !== 'sin_cuit' && filterTipo !== 'alta_temprana_afip' && <ContractDocsColumns record={r} contratoFrames={contratoFrames} allEstados={allEstados} activeReleases={activeReleases} onDownloadContract={handleDownloadContract} onDownloadRelease={handleDownloadRelease} onUploadAlta={handleUploadAlta} showContrato={false} showRelease={false} hideAltaLabel onConstanciaEliminada={() => load(true)} />}
                  <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300 whitespace-nowrap">{r.clientName || '—'}</td>
                  {/* El centro de costo ADELANTE del nombre, con el badge violeta, como en Solicitudes. */}
                  <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      {r.centroCosto && <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold leading-none bg-purple-50 dark:bg-purple-900/20 text-purple-700 dark:text-purple-400 border border-purple-100 dark:border-purple-800/50" title="Centro de costo">{r.centroCosto}</span>}
                      {r.projectName || '—'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">
                    <FechaHoraCelda valor={r.fecha_carga} vacio={<span className="text-gray-300 dark:text-gray-600" title="Contrato importado sin fecha de carga">—</span>} />
                  </td>
                  <td className={`sticky right-[var(--ancho-acciones,100px)] z-[5] px-4 py-3 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-[#1c2634] ${anchoColFija} ${bordeInicioFijasDerecha} ${selected.has(rowKey(r)) ? '!bg-[#f6fefa] dark:!bg-[#1d2d37]' : ''}`}>
                    {filterTipo === 'alta_temprana_afip' ? (
                      <div className="flex flex-col items-start gap-1.5">
                        <BadgeArca result={result} onClick={() => setDetalleRef({ _id: r._id, contractIndex: r.contractIndex })} />
                        {result.completo && <BotonPresentarFila row={r} result={result} />}
                      </div>
                    ) : noPoseeCuit(r.cuit, r.sinCuit) ? (
                      // Sin CUIT los trámites de ARCA no aplican: la salida es generar los documentos.
                      <BotonHabilitarFirma row={r} tramite={r._tipo || 'constancia_cuit'} validado={!!r.sinCuitValidacion?.validado} onHabilitado={() => void recargarDespidiendo()} />
                    ) : (
                      <div className="flex items-center gap-1.5 whitespace-nowrap">
                        <BotonValidarCuit row={r} onConsultado={() => void recargarDespidiendo()} compacto />
                      </div>
                    )}
                  </td>
                  <ContractActionsCell record={r} onDeleted={() => load(true)} />
                </tr>
              ))}
            </tbody>
          </TablaConEncabezadoFijo>
          </div>
          <Paginador pagina={pag.pagina} totalPaginas={pag.totalPaginas} total={pag.total} desde={pag.desde} mostrados={pag.visibles.length} onPagina={pag.setPagina} />
        </div>
      )}

      {detalle && (
        <Modal
          isOpen={!!detalle}
          onClose={() => setDetalleRef(null)}
          title={`Datos ARCA — ${detalle.row.userName}`}
          subtitle={`${detalle.row.projectName} · ${detalle.row.nombre_contrato}`}
          size="lg"
          zIndex={70}
          footer={
            <div className="flex items-center justify-between gap-4 w-full">
              {/*
               * El avance vive acá, no arriba: el pie es lo único que queda fijo mientras se scrollea
               * el formulario, y la barra dice exactamente cuánto falta para que el botón de al lado
               * se habilite. Arriba se comía dos renglones y empujaba los campos fuera de la vista.
               */}
              <ProgresoArca result={detalle.result} />
              {/*
                POR QUÉ ESTÁ GRIS, AL ALCANCE DEL PUNTERO.

                La razón ya está a la vista en el pie —el título dice qué pasa y el segundo renglón
                nombra dónde falta—, pero un botón deshabilitado se mira ANTES que el texto de al lado.
                El `title` contesta ahí mismo, con los campos concretos, y no reemplaza a lo escrito:
                un tooltip solo no serviría para quien navega con teclado ni en una tablet.
              */}
              <button
                onClick={() => generarTxt([detalle], `alta_${detalle.row.userName.replace(/\s+/g, '_')}`)}
                disabled={!detalle.result.completo}
                title={detalle.result.completo ? 'Genera el TXT de alta masiva de esta persona' : `Faltan datos para generar el TXT: ${detalle.result.checks.filter((c) => !esResuelto(c)).map((c) => c.label).join(', ')}.`}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-md text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shrink-0"
              >
                <FontAwesomeIcon icon={faFileLines} />
                Descargar TXT de esta persona
              </button>
            </div>
          }
        >
          <DatosArcaDetalle row={detalle.row} result={detalle.result} cat={afipCat} empresas={companies} onGuardado={(patch) => aplicarCambio(detalle.row, patch)} onCambioNivel={() => load(true)} onValidarObraSocial={() => setLoteObrasSociales(new Set([`${detalle.row._id}-${detalle.row.contractIndex}`]))} />
        </Modal>
      )}

      {loteObrasSociales && (
        <Modal
          isOpen={!!loteObrasSociales}
          onClose={() => setLoteObrasSociales(null)}
          title={filasConstatacion.length === 1 ? `Validar obra social — ${filasConstatacion[0].row.userName}` : `Validar obras sociales (${filasConstatacion.length})`}
          subtitle={empresaDelLote ? empresaOptions.find((e) => e.value === empresaDelLote)?.label || '' : 'Los contratos elegidos son de más de una empleadora (o no tienen una asignada)'}
          size="95"
          zIndex={70}
        >
          <PantallaValidarObrasSociales
            filas={filasConstatacion}
            empleadora={empresaOptions.find((e) => e.value === empresaDelLote)?.label}
            // El CUIT sale del catálogo de empresas y es el mismo dato con el que ARCA identifica a
            // la empleadora en su selector: con eso el Asistente la elige solo.
            empleadoraCuit={companies.find((c) => c._id === empresaDelLote)?.cuit || ''}
            empresaId={empresaDelLote || undefined}
            onRefrescar={() => load(true)}
            onLoteAplicado={() => load(true)}
          />
        </Modal>
      )}

      {constancia && (
        <Modal
          isOpen={!!constancia}
          onClose={() => setConstancia(null)}
          title={`Constancia de CUIT/CUIL — ${constancia.row.userName}`}
          subtitle={`${constancia.row.projectName} · ${constancia.row.nombre_contrato}`}
          size="sm"
          zIndex={70}
          footer={
            <div className="flex items-center justify-between gap-3 w-full">
              <ConstanciaBadge row={constancia.row} />
              <BotonArca cuit={constancia.row.cuit} />
            </div>
          }
        >
          {(() => {
            // Tres estados distintos, no dos: puede faltar, puede estar cargado pero no ser un CUIT
            // real (ej. 00000000000), o estar bien. El del medio antes se mostraba como "Listo".
            const cargado = fmtCuit(constancia.row.cuit);
            const valido = cuitEsValido(constancia.row.cuit);
            const cfg = valido
              ? { clase: 'bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400', icono: faCheck, texto: 'Listo para buscar la constancia en ARCA.' }
              : cargado
                ? { clase: 'bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400', icono: faTriangleExclamation, texto: 'El CUIT/CUIL cargado no es válido: hay que corregirlo.' }
                : { clase: 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400', icono: faTriangleExclamation, texto: 'Falta 1 dato para buscar la constancia.' };
            return (
              <div className="space-y-3">
                <div className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold ${cfg.clase}`}>
                  <FontAwesomeIcon icon={cfg.icono} />
                  {cfg.texto}
                </div>
                <ul className="divide-y divide-gray-100 dark:divide-gray-700/60 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
                  <li className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200 min-w-0">
                      <FontAwesomeIcon icon={valido ? faCheck : faXmark} className={`h-3.5 w-3.5 shrink-0 ${valido ? 'text-green-500' : 'text-red-500'}`} />
                      <span className="truncate">CUIT / CUIL</span>
                    </span>
                    {cargado ? (
                      <span className={`text-sm font-mono shrink-0 ${valido ? 'text-gray-600 dark:text-gray-300' : 'text-red-600 dark:text-red-400 line-through'}`}>{cargado}</span>
                    ) : (
                      <span className="text-[11px] font-semibold text-red-600 dark:text-red-400 shrink-0">Falta</span>
                    )}
                  </li>
                </ul>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">
                  {valido || !cargado ? (
                    <>
                      Para obtener la <strong>Constancia de Inscripción / CUIT</strong> en ARCA se ingresa el <strong>CUIT/CUIL</strong> de la persona (es el único dato requerido). Si falta, cargalo en los
                      datos personales del usuario.
                    </>
                  ) : (
                    <>
                      Ese número tiene 11 dígitos pero no es un CUIT/CUIL real: no pasa el dígito verificador. Consultarlo en ARCA solo devuelve error. Corregilo en los datos personales de la persona.
                    </>
                  )}
                </p>
              </div>
            );
          })()}
        </Modal>
      )}

      {/* Documentación de respaldo del flujo "Sin CUIT" (trámite de ARCA pendiente). */}
      {validacionRow && (
        <SinCuitValidacionModal
          row={validacionRow}
          isOpen={!!validacionRow}
          onClose={() => setValidacionRow(null)}
          onChange={(v) => aplicarValidacionSinCuit(validacionRow, v)}
        />
      )}

      {obraSocialSinEmpresa && (
        <Modal isOpen={!!obraSocialSinEmpresa} onClose={() => setObraSocialSinEmpresa(null)} title="Todavía no se puede validar la obra social" size="sm" zIndex={80}>
          <div className="space-y-3">
            <p className="text-sm text-gray-700 dark:text-gray-200">
              <strong>{obraSocialSinEmpresa.userName}</strong> no tiene asignada una <strong>Empresa Contrato</strong>, y la obra social se consulta en ARCA con el CUIL de la persona <strong>contra el CUIT de la empleadora</strong>: sin empresa no hay contra qué validar.
            </p>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              Elegí la empresa en el selector que aparece debajo del contrato, en la columna <strong>Contrato</strong> de esta misma fila. Apenas la tenga, este ⓘ se convierte en el botón <strong>Validar</strong>.
            </p>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">Hasta validarse, la obra social queda vacía y el contrato no entra en el TXT de Alta temprana.</p>
          </div>
        </Modal>
      )}

      {corridaAltasOpen && <CorridaAltasArca isOpen={corridaAltasOpen} onClose={() => setCorridaAltasOpen(false)} lote={loteAltas} onTerminado={() => void recargarDespidiendo()} />}

      {historialAltasOpen && <HistorialAltasArca isOpen={historialAltasOpen} onClose={() => setHistorialAltasOpen(false)} empresaId={empresaDeLaPestana?._id} />}

      {presentarInfoOpen && (
        <Modal isOpen onClose={() => setPresentarInfoOpen(false)} title="Presentar en A.R.C.A" size="sm" zIndex={80}>
          <div className="space-y-3 text-sm text-gray-700 dark:text-gray-200">
            <p>
              Para presentar en ARCA hay que <strong>elegir una empresa en las pestañas</strong> de arriba (no «Todas»): cada presentación se hace logueado con el CUIT de UNA empleadora.
            </p>
            <ol className="list-decimal list-inside space-y-1 text-gray-600 dark:text-gray-300">
              <li>Elegí la pestaña de la empresa.</li>
              <li>Tildá los contratos a presentar (el check de la cabecera toma todos, de todas las páginas).</li>
              <li>Tocá «Forzar Masivo A.R.C.A»: el número entre paréntesis es lo que va a ARCA, los tildados que están completos.</li>
            </ol>
          </div>
        </Modal>
      )}

      {resumenEmpresa && (() => {
        const r = resumenPorEmpresa.get(resumenEmpresa.id) || { total: 0, completos: 0, incompletos: 0, osTotal: 0, osValidadas: 0, osSinValidar: 0, osSinEmpleadora: 0 };
        const fila = (icono: typeof faCheck, clase: string, numero: number, texto: string, nota?: string) => (
          <li className="flex items-start gap-3 py-2">
            <span className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${clase}`}>
              <FontAwesomeIcon icon={icono} className="h-3.5 w-3.5" />
            </span>
            <div>
              <p className="text-sm text-gray-800 dark:text-gray-100">
                <span className="text-xl font-bold mr-1.5">{numero}</span>
                {texto}
              </p>
              {nota && <p className="text-xs text-gray-500 dark:text-gray-400">{nota}</p>}
            </div>
          </li>
        );
        return (
          <Modal isOpen onClose={() => setResumenEmpresa(null)} title={resumenEmpresa.nombre} size="sm" zIndex={80}>
            <div className="space-y-3">
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {r.total} contrato(s) en la bandeja de Alta temprana de ARCA{resumenEmpresa.id ? ' de esta empleadora' : ''}, con los filtros de la barra aplicados.
              </p>
              <ul className="divide-y divide-gray-100 dark:divide-gray-700">
                {fila(faCheck, 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400', r.completos, 'completos', 'Tienen todos los datos para el TXT.')}
                {fila(faTriangleExclamation, 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400', r.incompletos, 'incompletos', 'Les falta algún dato ARCA; el badge de cada fila dice cuál.')}
                {fila(faStethoscope, 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400', r.osValidadas, 'obras sociales validadas', 'Constatadas contra ARCA, o la del convenio cuando ARCA dijo que no figura.')}
                {fila(
                  faStethoscope,
                  r.osSinValidar > 0 ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400' : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400',
                  r.osSinValidar,
                  'obras sociales sin validar',
                  r.osSinEmpleadora > 0 ? `${r.osSinEmpleadora} de ellas esperan que se les elija la empleadora. «Validar obras sociales» toma sólo las filas que tildes.` : '«Validar obras sociales» toma sólo las filas que tildes; las validadas no se vuelven a consultar.',
                )}
              </ul>
              {r.incompletos > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterEmpresaId(resumenEmpresa.id);
                    setSoloIncompletos(true);
                    setResumenEmpresa(null);
                  }}
                  className="w-full px-3 py-2 rounded-lg text-sm font-semibold border border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-300 dark:hover:bg-amber-900/20"
                >
                  Ver sólo los {r.incompletos} incompletos
                </button>
              )}
              {soloIncompletos && (
                <button type="button" onClick={() => { setSoloIncompletos(false); setResumenEmpresa(null); }} className="w-full px-3 py-2 rounded-lg text-sm font-semibold border border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800">
                  Volver a ver todos
                </button>
              )}
            </div>
          </Modal>
        );
      })()}

      {datosAfipInfoOpen && (
        <Modal isOpen={datosAfipInfoOpen} onClose={() => setDatosAfipInfoOpen(false)} title="Datos ARCA" size="sm" zIndex={80}>
          <div className="space-y-3">
            <p className="text-sm text-gray-700 dark:text-gray-200">El TXT de Alta temprana necesita un conjunto fijo de códigos por persona. Si a alguno le "Faltan N", significa que esos códigos no se pudieron armar todavía — y por eso ese contrato queda afuera del TXT hasta completarlos.</p>
            <p className="text-sm text-gray-600 dark:text-gray-300">La N cuenta CONFIGURACIONES, no campos: un tipo de contrato sin códigos es una sola cosa que ir a cargar, aunque deje tres campos vacíos.</p>
            <p className="text-sm text-gray-600 dark:text-gray-300">Los códigos salen de:</p>
            <ul className="text-sm text-gray-600 dark:text-gray-300 space-y-1.5 list-disc list-inside">
              <li>
                <strong>Tipo de Contrato</strong>: modalidad, tipo de servicio y modalidad de liquidación.
              </li>
              <li>
                <strong>Categoría</strong>: categoría profesional y sueldo bruto — y de su convenio sale la obra social.
              </li>
              <li>
                <strong>Contrato</strong>: código RNOS de la obra social, constatado en el padrón de la SSS. Se carga desde este mismo detalle.
              </li>
              <li>
                <strong>Domicilios de Explotación de la empresa</strong>: código de sucursal y actividad. No sale de la Sede: son cosas distintas.
              </li>
              <li>
                <strong>Datos personales</strong>: CUIL.
              </li>
            </ul>
            {/* Ni la empresa ni la sucursal son configuración: son opciones que ya están en
                pantalla. Contarlas en el badge duplicaba el pedido y mandaba a "configurar" algo
                que solo hay que elegir. */}
            <p className="text-sm text-gray-600 dark:text-gray-300">
              <strong>La Empresa del Contrato y la Sucursal no entran en esa cuenta</strong>: no hay nada que configurar, solo elegirlas — la empresa en su columna de la grilla, y la sucursal con su actividad acá mismo, en este detalle. Frenan el TXT igual, y el detalle las muestra aparte.
            </p>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">Tocá el badge de una fila para ver exactamente qué falta.</p>
          </div>
        </Modal>
      )}

      {datosCuitInfoOpen && (
        <Modal isOpen={datosCuitInfoOpen} onClose={() => setDatosCuitInfoOpen(false)} title="Datos CUIT/CUIL" size="sm" zIndex={80}>
          <div className="space-y-3">
            <p className="text-sm text-gray-700 dark:text-gray-200">Es el CUIT/CUIL de la persona, cargado en sus datos personales — el único dato que hace falta para buscar la Constancia de Inscripción en ARCA.</p>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              Si dice <strong>"Falta 1"</strong> es porque ese usuario todavía no tiene el CUIT/CUIL cargado. Hasta que se cargue, esa fila no se puede tildar y los botones <strong>"Validar"</strong> y <strong>"Validar ARCA Masivo"</strong> quedan deshabilitados para esa persona (no hay CUIT que consultar en el Padrón de ARCA).
            </p>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">Cargá el CUIT/CUIL en los datos personales del usuario para poder validarlo.</p>
          </div>
        </Modal>
      )}

      {empresaContratoInfoOpen && (
        <Modal isOpen={empresaContratoInfoOpen} onClose={() => setEmpresaContratoInfoOpen(false)} title="Empresa Contrato" size="sm" zIndex={80}>
          <div className="space-y-3">
            <p className="text-sm text-gray-700 dark:text-gray-200">
              Es obligatoria porque un mismo TXT se sube a la sesión de ARCA de <strong>una sola empresa</strong>: sin saber a cuál corresponde cada contrato, no se puede armar el archivo (por eso las filas sin Empresa Contrato quedan afuera del TXT hasta que se elija una).
            </p>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              La Alta temprana de ARCA se genera con la <strong>misma empresa</strong> que la elegida acá como Empresa del Contrato — no hace falta volver a elegirla en otro lado.
            </p>
          </div>
        </Modal>
      )}
    </div>
  );
};

/** Mismo dropdown que `DownloadMenu` (ContractCard.tsx) pero para la acción "Generar" (paso 1): no
 *  descarga nada, solo dispara `onGenerar(empresaId)` — el PDF queda guardado en el server. */
/**
 * Deshace la elección de empresa de un contrato: la borra y la celda vuelve a mostrar "Elegir
 * empresa...". Solo tiene sentido antes de generar el PDF; una vez generado, el documento ya salió
 * con esa empresa y lo que corresponde es eliminarlo.
 */
const QuitarEmpresaBtn: React.FC<{ record: ContractOverviewRow; campo: 'contrato' | 'release'; onQuitado: (patch?: Partial<ContractOverviewRow>) => void }> = ({ record, campo, onQuitado }) => {
  const [quitando, setQuitando] = useState(false);

  const quitar = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setQuitando(true);
    try {
      if (campo === 'contrato') await projectsAPI.updateContratoEmpresa(record.projectId, record.userId, record.contractIndex, '');
      else await projectsAPI.updateReleaseEmpresa(record.projectId, record.userId, record.contractIndex, '');
      onQuitado(parcheEmpresa(campo, '', ''));
    } catch (err: any) {
      sweetAlert.error('Error', err?.response?.data?.error || 'No se pudo quitar la empresa.');
    } finally {
      setQuitando(false);
    }
  };

  return (
    <button type="button" onClick={quitar} disabled={quitando} title="Quitar la empresa elegida" className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-red-50 dark:hover:bg-red-900/30 hover:text-red-600 dark:hover:text-red-400 transition-colors disabled:opacity-50 shrink-0">
      <FontAwesomeIcon icon={quitando ? faSpinner : faTrash} spin={quitando} className="h-3.5 w-3.5" />
    </button>
  );
};

export const GenerarMenu: React.FC<{ empresas: EmpresaOption[]; onGenerar: (empresaId?: string) => void; generando: boolean; label?: string }> = ({ empresas, onGenerar, generando, label = 'Generar' }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const btnClass = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-wait transition-colors shrink-0 whitespace-nowrap';

  if (empresas.length <= 1) {
    return (
      <button type="button" onClick={() => onGenerar(empresas[0]?.id)} disabled={generando} title={label} className={btnClass}>
        <FontAwesomeIcon icon={generando ? faSpinner : faFileSignature} spin={generando} className="h-3 w-3" />
        {label}
      </button>
    );
  }

  return (
    <div className="relative shrink-0" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} disabled={generando} title="Elegir empresa para generar" className={btnClass}>
        <FontAwesomeIcon icon={generando ? faSpinner : faFileSignature} spin={generando} className="h-3 w-3" />
        {label}
      </button>
      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 w-56 max-h-60 overflow-auto rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-lg py-1">
          <p className="px-3 py-1.5 text-xs font-semibold text-gray-400 uppercase tracking-wider">Generar con:</p>
          {empresas.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => {
                setOpen(false);
                onGenerar(e.id);
              }}
              className="w-full text-left px-3 py-1.5 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
            >
              {e.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/*
  LA REGLA DE QUÉ LE FALTA A UNA FILA PARA IR A LA FIRMA vive en `@compartido/pendienteDeFirma` desde el
  27/11/2026: la comparte con la GENERACIÓN AUTOMÁTICA del server (`services/automatizacionesContratacion`),
  para que los botones de esta bandeja y el reloj decidan exactamente lo mismo. Acá quedan los nombres de
  siempre, delegando; `tipos` ya no hace falta (el tipo de la fila sale del contrato o de su plantilla).
*/
const contratoGenerado = (r: ContractOverviewRow): boolean => contratoGeneradoCompartido(r);
const releasesGenerados = (r: ContractOverviewRow, releasesAplicables: Release[]): boolean => releasesGeneradosCompartido(r, releasesAplicables);
/** «Se envía a firmar» del Tipo de Contrato de la plantilla. Sin el dato populado, sí (como antes de existir el campo). */
const contratoRequiereFirma = (template: ContratoFrameItem | null): boolean => contratoRequiereFirmaCompartido(template);
/** «Se envía a firmar el release» del Tipo de Contrato. Sin el dato, sí. */
const contratoRequiereFirmaRelease = (template: ContratoFrameItem | null): boolean => contratoRequiereFirmaReleaseCompartido(template);
/** «Se envía a firmar el alta de ARCA» del Tipo de Contrato. Sin el dato, sí. */
const contratoRequiereFirmaAlta = (template: ContratoFrameItem | null): boolean => contratoRequiereFirmaAltaCompartido(template);
/** El tipo de contrato de la fila: el que guarda el contrato y, si no, el principal de su plantilla. */
const tipoDeLaFila = (record: ContractOverviewRow, template: ContratoFrameItem | null, _tipos?: ContratoItem[]): { _id?: string } | null => tipoDeLaFilaCompartido(record, template);
/** Los releases que van a firma para esta fila (los que su tipo manda a firmar y el Tipo de Contrato pide; el custom sólo con texto). */
const releasesDeLaFila = (template: ContratoFrameItem | null, releasesQueFirman: Release[], record: ContractOverviewRow, _tipos?: ContratoItem[], todosLosReleases?: Release[]): Release[] =>
  releasesDeLaFilaCompartido(template, releasesQueFirman, record, todosLosReleases);
/**
 * LOS RELEASES CUSTOM QUE ESTA FILA PODRÍA LLEVAR (decisión del 13/10/2026): no se exigen. Un release
 * custom va a firma sólo en el trámite que tenga su texto escrito (`releasesDeLaFila`); acá están todos,
 * con texto o sin, para ofrecer escribirlo.
 */
const releasesCustomDeLaFila = (template: ContratoFrameItem | null, releasesQueFirman: Release[], record?: ContractOverviewRow, _tipos?: ContratoItem[], todosLosReleases?: Release[]): Release[] =>
  contratoRequiereFirmaRelease(template) ? releasesDelTipo(releasesQueFirman, record ? tipoDeLaFila(record, template) : null, todosLosReleases).filter((r) => r.esCustom) : [];
/** El alta de ARCA va a firma: trámite de alta temprana, documento cargado y el tipo lo pide. */
const altaVaAFirma = (record: ContractOverviewRow, template: ContratoFrameItem | null, tipo?: TipoImpositivo): boolean => altaVaAFirmaCompartido(record, template, tipo);
/** Mismo criterio que `contratoRequiereFirma`, para el Tipo de Release (`release.releaseTipoId`). */
const releaseRequiereFirma = (release: Release): boolean => releaseRequiereFirmaCompartido(release);
/** Si la fila tiene algo para enviar y ya está listo (generado lo que aplica y todavía no enviado). */
const calcularEnviable = (record: ContractOverviewRow, contratoFrames: ContratoFrameItem[], releasesQueFirman: Release[], tipo?: TipoImpositivo, _tipos?: ContratoItem[], todosLosReleases?: Release[]): boolean =>
  pendienteDeFirma(record, contratoFrames, releasesQueFirman, tipo, todosLosReleases).enviable;

/** Lo que le falta a una fila para poder enviarse, y si se puede generar sin preguntar nada (ver `pendienteDeFirma`). */
type PendienteDeFila = PendienteDeFirma<ContratoFrameItem, Release>;
const pendienteDeFila = (record: ContractOverviewRow, contratoFrames: ContratoFrameItem[], releasesQueFirman: Release[], tipo?: TipoImpositivo, _tipos?: ContratoItem[], todosLosReleases?: Release[]): PendienteDeFila =>
  pendienteDeFirma(record, contratoFrames, releasesQueFirman, tipo, todosLosReleases);

/**
 * Celda "Contrato" de la pestaña Firma digital: botón "Generar" independiente (con menú de empresa si
 * el proyecto tiene más de una) → una vez generado, ícono de PDF (ver) + descargar para revisar el PDF
 * antes de mandarlo a firmar (el envío en sí es la acción bulk "Enviar a firmar", habilitada recién
 * cuando también se generó el/los release(s) — ver `FirmaReleaseCell`). El estado "Enviado" se
 * muestra acá.
 */
const FirmaContratoCell: React.FC<{
  record: ContractOverviewRow;
  contratoFrames: ContratoFrameItem[];
  allEstados: InfoItem[];
  onGenerado: (patch?: Partial<ContractOverviewRow>) => void;
}> = ({ record, contratoFrames, allEstados, onGenerado }) => {
  const [generando, setGenerando] = useState(false);
  const [descargando, setDescargando] = useState(false);
  const [eliminando, setEliminando] = useState(false);
  // Contrato custom: el modal del texto, con la empresa con la que se va a generar.
  const [modalTexto, setModalTexto] = useState<{ empresaId?: string } | null>(null);
  const template = findTemplate(record as unknown as Contract, contratoFrames);
  const esCustom = !!template?.esCustom;
  // Una plantilla custom no tiene contenido propio (sólo el placeholder): se genera desde el modal.
  const puedeGenerar = esCustom || templateHasContent(template);
  const requiereFirma = contratoRequiereFirma(template);
  const enviado = !!record.firmaEnviadaAt;
  const tramite = estadoImpositivoDelContrato(record as unknown as Contract, contratoFrames, allEstados)?.data?.tipoImpositivo as TipoImpositivo | undefined;
  const tramiteFirma = { projectId: record.projectId, userId: record.userId, contractIndex: record.contractIndex };

  // Sin una guardada, la por defecto del proyecto (la primera de su lista, 06/12/2026): no hay que elegirla fila por fila.
  const savedContratoEmpresaId = record.empresaContratoId || record.empresaContratoPorDefecto || '';
  const contratoEmpresas = record.contratoEmpresas || [];
  const empresasParaGenerar: EmpresaOption[] = savedContratoEmpresaId ? [{ id: savedContratoEmpresaId, label: record.nombre_empresa_contrato || contratoEmpresas.find((e) => e.id === savedContratoEmpresaId)?.label || savedContratoEmpresaId }] : contratoEmpresas;

  const generarPdf = async (empresaId?: string) => {
    if (!template) return;
    const res = await firmaDigitalAPI.generarContrato({ ...tramiteFirma, contratoTemplateId: template._id, empresaContratoId: empresaId, tramite });
    // La respuesta ya trae los campos que cambian: se parchea la fila en vez de releer el listado.
    onGenerado({ firmaContratoUrl: res.firmaContratoUrl, firmaContratoNombre: res.firmaContratoNombre, firmaGeneradoAt: res.firmaGeneradoAt });
  };

  const generar = async (empresaId?: string) => {
    if (!template) return;
    // Custom: primero el texto. El modal guarda y genera.
    if (esCustom) {
      setModalTexto({ empresaId });
      return;
    }
    setGenerando(true);
    try {
      await generarPdf(empresaId);
    } catch (e: any) {
      sweetAlert.error('Error', e?.response?.data?.error || 'No se pudo generar el contrato.');
    } finally {
      setGenerando(false);
    }
  };

  const guardarTexto = async (texto: string) => {
    const res = await firmaDigitalAPI.guardarContenidoCustomContrato({ ...tramiteFirma, content: texto });
    onGenerado({ contenidoCustomContrato: res.contenidoCustomContrato });
  };

  /** «Guardar y generar» / «Guardar y regenerar»: si ya había un PDF, se borra y se arma de nuevo. */
  const guardarYGenerar = async (texto: string) => {
    await guardarTexto(texto);
    if (contratoGenerado(record)) {
      await firmaDigitalAPI.eliminarContrato(tramiteFirma);
      onGenerado({ firmaContratoUrl: '', firmaContratoNombre: '', firmaGeneradoAt: '' });
    }
    await generarPdf(modalTexto?.empresaId);
    sweetAlert.success('Contrato generado', 'Revisalo en el PDF antes de enviarlo a firmar.');
  };

  const descargar = async () => {
    if (!record.firmaContratoUrl) return;
    setDescargando(true);
    try {
      await downloadFileFromUrl(record.firmaContratoUrl, record.firmaContratoNombre || 'Contrato.pdf');
    } catch {
      sweetAlert.error('Error', 'No se pudo descargar el contrato.');
    } finally {
      setDescargando(false);
    }
  };

  const eliminar = async () => {
    const confirm = await sweetAlert.confirm('Eliminar contrato generado', esCustom ? 'Se borra el PDF generado y se puede volver a generar. El texto escrito queda guardado como borrador.' : 'Se borra el PDF generado y se puede volver a generar (por ejemplo, para elegir otra empresa).', 'Sí, eliminar', 'Cancelar');
    if (!confirm.isConfirmed) return;
    setEliminando(true);
    try {
      await firmaDigitalAPI.eliminarContrato(tramiteFirma);
      onGenerado({ firmaContratoUrl: '', firmaContratoNombre: '', firmaGeneradoAt: '' });
    } catch (e: any) {
      sweetAlert.error('Error', e?.response?.data?.error || 'No se pudo eliminar el contrato.');
    } finally {
      setEliminando(false);
    }
  };

  const modal = esCustom && template && (
    <TextoCustomModal
      isOpen={!!modalTexto}
      onClose={() => setModalTexto(null)}
      titulo={enviado ? 'Texto del contrato enviado' : 'Texto del contrato'}
      subtitulo={`${record.userName || ''} · ${template.name}`}
      textoGuardado={record.contenidoCustomContrato || ''}
      placeholder={PLACEHOLDER_CONTRATO_CUSTOM}
      variables={contratoVariables}
      soloLectura={enviado}
      rotuloGenerar={contratoGenerado(record) ? 'Guardar y regenerar' : 'Guardar y generar'}
      permitirBorrador={!contratoGenerado(record)}
      onGuardar={guardarTexto}
      onVistaPrevia={(texto) => firmaDigitalAPI.previewContratoCustom({ ...tramiteFirma, content: texto, contratoTemplateId: template._id, empresaId: modalTexto?.empresaId || savedContratoEmpresaId || undefined })}
      onGenerar={guardarYGenerar}
    />
  );

  if (!contratoGenerado(record)) {
    const hayBorrador = textoCustomUsable(record.contenidoCustomContrato);
    return (
      <div className="flex flex-col items-center justify-center gap-1 min-w-[120px]" onClick={(e) => e.stopPropagation()}>
        {!requiereFirma ? (
          <span className="text-xs text-gray-400 whitespace-nowrap" title='Este Tipo de Contrato no tiene tildado "Se envía a firmar"'>
            No se Firma
          </span>
        ) : puedeGenerar ? (
          // Sin empresa elegida no se ofrece generar: primero hay que elegirla (en ámbar, como
          // requerida), y recién ahí aparece el botón con el nombre de la empresa a la vista, para
          // que no se genere el PDF con una empresa que no se sabe cuál es.
          !savedContratoEmpresaId && contratoEmpresas.length > 0 ? (
            <EmpresaSelectCell record={record} campo="contrato" requerido onGuardado={onGenerado} />
          ) : (
            <div className="flex items-center gap-1">
              <GenerarMenu empresas={empresasParaGenerar} onGenerar={generar} generando={generando} label={savedContratoEmpresaId ? `Generar Contrato · ${empresasParaGenerar[0]?.label || ''}` : 'Generar Contrato'} />
              {record.empresaContratoId && <QuitarEmpresaBtn record={record} campo="contrato" onQuitado={onGenerado} />}
            </div>
          )
        ) : (
          <span className="text-xs text-gray-400" title="La plantilla de este tipo de contrato no tiene contenido redactado">
            Sin plantilla
          </span>
        )}
        {requiereFirma && esCustom && (
          <span className={`text-[10px] ${hayBorrador ? 'text-violet-600 dark:text-violet-400' : 'text-gray-400'}`} title="Contrato custom: el texto se escribe al generar">
            Custom · {hayBorrador ? 'borrador guardado' : 'falta el texto'}
          </span>
        )}
        {modal}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-1 min-w-[120px]" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-center gap-3">
        <a href={getImageUrl(record.firmaContratoUrl)} target="_blank" rel="noopener noreferrer" title={record.firmaContratoNombre || 'Ver Contrato'} className="p-1 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors">
          <FontAwesomeIcon icon={faFilePdf} className="h-6 w-6 text-violet-600" />
        </a>
        <button type="button" onClick={descargar} disabled={descargando} title="Descargar contrato" className="p-1 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
          <FontAwesomeIcon icon={descargando ? faSpinner : faDownload} spin={descargando} className="h-4 w-4" />
        </button>
        {esCustom && (
          <button type="button" onClick={() => setModalTexto({ empresaId: savedContratoEmpresaId || undefined })} title={enviado ? 'Ver el texto enviado' : 'Editar el texto y regenerar'} className="p-1 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors">
            <FontAwesomeIcon icon={enviado ? faFileLines : faPenToSquare} className="h-4 w-4" />
          </button>
        )}
        {/* Ya enviado = solo lectura: borrar dejaba volver a generar y mandar otro documento del mismo trámite. */}
        {!enviado && (
          <button type="button" onClick={eliminar} disabled={eliminando} title="Eliminar y volver a generar" className="p-1 rounded text-gray-600 dark:text-gray-300 hover:bg-red-100 dark:hover:bg-red-900/40 hover:text-red-600 dark:hover:text-red-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
            <FontAwesomeIcon icon={eliminando ? faSpinner : faTrash} spin={eliminando} className="h-4 w-4" />
          </button>
        )}
      </div>
      {enviado && (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 whitespace-nowrap w-fit">
          <FontAwesomeIcon icon={faCheck} className="h-2.5 w-2.5" />
          Enviado
        </span>
      )}
      {modal}
    </div>
  );
};

/**
 * Celda "Release" de la pestaña Firma digital: botón "Generar" independiente (mismo patrón que
 * Contrato, con menú de empresa si aplica) → una vez generados, ícono de PDF (ver) + descargar por
 * cada release activo.
 *
 * RELEASES CUSTOM: no se exigen en ninguna fila. Cada uno aparece como un botón para escribirle el
 * texto; con texto, entra en el grupo que se genera y se envía (ver `releasesDeLaFila`).
 */
const FirmaReleaseCell: React.FC<{
  record: ContractOverviewRow;
  contratoFrames: ContratoFrameItem[];
  allEstados: InfoItem[];
  /** Todos los releases activos del proyecto (para saber si hay alguno, más allá de si aplican). */
  activeReleases: Release[];
  /** Los que van a firma en esta fila: los normales y los custom que tienen texto. */
  releasesAplicables: Release[];
  /** Los releases custom que esta fila podría llevar (tengan texto o no). */
  releasesCustom: Release[];
  onGenerado: (patch?: Partial<ContractOverviewRow>) => void;
}> = ({ record, contratoFrames, allEstados, activeReleases, releasesAplicables, releasesCustom, onGenerado }) => {
  const [generando, setGenerando] = useState(false);
  const [descargando, setDescargando] = useState<string | null>(null);
  const [eliminando, setEliminando] = useState(false);
  // Release custom: el modal del texto de ese release.
  const [modalRelease, setModalRelease] = useState<Release | null>(null);
  const firmaReleases = record.firmaReleases || [];
  const enviado = !!record.firmaEnviadaAt;
  const tramite = estadoImpositivoDelContrato(record as unknown as Contract, contratoFrames, allEstados)?.data?.tipoImpositivo as TipoImpositivo | undefined;
  const tramiteFirma = { projectId: record.projectId, userId: record.userId, contractIndex: record.contractIndex };

  const savedReleaseEmpresaId = record.empresaReleaseId || '';
  const releaseEmpresas = record.releaseEmpresas || [];
  const empresasParaGenerar: EmpresaOption[] = savedReleaseEmpresaId ? [{ id: savedReleaseEmpresaId, label: record.nombre_empresa_release || releaseEmpresas.find((e) => e.id === savedReleaseEmpresaId)?.label || savedReleaseEmpresaId }] : releaseEmpresas;
  const faltaEmpresa = !savedReleaseEmpresaId && releaseEmpresas.length > 0;
  const textoDe = (releaseId: string) => textoCustomDeRelease(record.contenidoCustomReleases, releaseId) || '';
  const tienePdf = (releaseId: string) => firmaReleases.some((f) => f.releaseId === releaseId);

  /**
   * Genera el grupo de releases. Si ya había PDFs se borran antes: el grupo cambia cuando se agrega o
   * se quita un release custom, y los que sobran no tienen que quedar para el envío.
   */
  const generarGrupo = async (releaseIds: string[], empresaId?: string) => {
    if (firmaReleases.length > 0) {
      await firmaDigitalAPI.eliminarRelease(tramiteFirma);
      onGenerado({ firmaReleases: [], firmaReleasesGeneradoAt: '' });
    }
    if (releaseIds.length === 0) return;
    const res = await firmaDigitalAPI.generarRelease({ ...tramiteFirma, releaseIds, empresaReleaseId: empresaId, tramite });
    onGenerado({ firmaReleases: res.firmaReleases, firmaReleasesGeneradoAt: res.firmaReleasesGeneradoAt });
  };

  const generar = async (empresaId?: string) => {
    setGenerando(true);
    try {
      await generarGrupo(
        releasesAplicables.map((r) => r._id),
        empresaId,
      );
    } catch (e: any) {
      sweetAlert.error('Error', e?.response?.data?.error || 'No se pudieron generar los release(s).');
    } finally {
      setGenerando(false);
    }
  };

  /** Guarda el texto de un release custom y devuelve los textos del trámite como quedaron. */
  const guardarTexto = async (release: Release, texto: string) => {
    const res = await firmaDigitalAPI.guardarContenidoCustomRelease({ ...tramiteFirma, releaseId: release._id, content: texto });
    onGenerado({ contenidoCustomReleases: res.contenidoCustomReleases });
    return res.contenidoCustomReleases;
  };

  /** Los ids del grupo con los textos custom recién guardados (la fila todavía no se re-renderizó). */
  const idsDelGrupo = (contenidos: { releaseId: string; content: string }[]) =>
    releasesAplicables
      .filter((r) => !r.esCustom)
      .concat(releasesCustom.filter((r) => textoCustomUsable(textoCustomDeRelease(contenidos, r._id))))
      .map((r) => r._id);

  const guardarYGenerar = async (release: Release, texto: string) => {
    const contenidos = await guardarTexto(release, texto);
    await generarGrupo(idsDelGrupo(contenidos), savedReleaseEmpresaId || undefined);
    sweetAlert.success('Release(s) generados', 'Revisalos en el PDF antes de enviarlos a firmar.');
  };

  const quitar = async (release: Release) => {
    const contenidos = await guardarTexto(release, '');
    // Si estaba generado, se regenera el grupo sin él (o se borra, si era el único).
    if (tienePdf(release._id)) await generarGrupo(idsDelGrupo(contenidos), savedReleaseEmpresaId || undefined);
  };

  const descargar = async (url: string, nombre: string) => {
    setDescargando(url);
    try {
      await downloadFileFromUrl(url, nombre);
    } catch {
      sweetAlert.error('Error', 'No se pudo descargar el release.');
    } finally {
      setDescargando(null);
    }
  };

  const eliminar = async () => {
    const confirm = await sweetAlert.confirm('Eliminar release(s) generados', 'Se borran los PDFs generados (todos juntos, se generan como grupo) y se puede volver a generar. Los textos de los releases custom quedan guardados.', 'Sí, eliminar', 'Cancelar');
    if (!confirm.isConfirmed) return;
    setEliminando(true);
    try {
      await firmaDigitalAPI.eliminarRelease(tramiteFirma);
      onGenerado({ firmaReleases: [], firmaReleasesGeneradoAt: '' });
    } catch (e: any) {
      sweetAlert.error('Error', e?.response?.data?.error || 'No se pudieron eliminar los release(s).');
    } finally {
      setEliminando(false);
    }
  };

  const modal = modalRelease && (
    <TextoCustomModal
      isOpen={!!modalRelease}
      onClose={() => setModalRelease(null)}
      titulo={enviado ? `Texto enviado · ${modalRelease.name}` : `Texto del release · ${modalRelease.name}`}
      subtitulo={record.userName || ''}
      textoGuardado={textoDe(modalRelease._id)}
      placeholder={PLACEHOLDER_RELEASE_CUSTOM}
      variables={releaseVariables}
      soloLectura={enviado}
      rotuloGenerar={firmaReleases.length > 0 ? 'Guardar y regenerar releases' : 'Guardar y generar releases'}
      motivoSinGenerar={faltaEmpresa ? 'Para generar, elegí primero la empresa del release en la celda. El texto se puede guardar igual.' : undefined}
      permitirBorrador={!tienePdf(modalRelease._id)}
      onGuardar={async (texto) => {
        await guardarTexto(modalRelease, texto);
      }}
      onVistaPrevia={(texto) => firmaDigitalAPI.previewReleaseCustom({ ...tramiteFirma, content: texto, releaseId: modalRelease._id, empresaId: savedReleaseEmpresaId || undefined })}
      onGenerar={(texto) => guardarYGenerar(modalRelease, texto)}
      onQuitar={textoDe(modalRelease._id) || tienePdf(modalRelease._id) ? () => quitar(modalRelease) : undefined}
    />
  );

  /** Un botón por release custom que todavía no tiene PDF: con texto (borrador) o para escribirlo. */
  const botonesCustom = !enviado && releasesCustom.filter((r) => !tienePdf(r._id)).length > 0 && (
    <div className="flex flex-wrap justify-center gap-1">
      {releasesCustom
        .filter((r) => !tienePdf(r._id))
        .map((r) => {
          const conTexto = textoCustomUsable(textoDe(r._id));
          return (
            <button
              key={r._id}
              type="button"
              onClick={() => setModalRelease(r)}
              title={conTexto ? `${r.name}: borrador guardado, entra en el próximo «Generar»` : `${r.name}: opcional. Escribí el texto para sumarlo a este trámite`}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border whitespace-nowrap transition-colors ${conTexto ? 'bg-violet-50 text-violet-700 border-violet-200 hover:bg-violet-100 dark:bg-violet-900/30 dark:text-violet-300 dark:border-violet-800' : 'border-dashed border-gray-300 text-gray-500 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-800'}`}
            >
              <FontAwesomeIcon icon={conTexto ? faPenToSquare : faPlus} className="h-2.5 w-2.5" />
              {r.name}
            </button>
          );
        })}
    </div>
  );

  if (activeReleases.length === 0) {
    return <span className="text-xs text-gray-400">—</span>;
  }

  if (releasesAplicables.length === 0 && releasesCustom.length === 0) {
    return (
      <span className="text-xs text-gray-400 whitespace-nowrap" title='Ni el Tipo de Contrato («Se envía a firmar el release») ni ningún Tipo de Release de este proyecto lo mandan a firmar'>
        No se Firma
      </span>
    );
  }

  // Sólo hay releases custom y ninguno tiene texto: no se exige nada; se ofrece escribirlos.
  if (releasesAplicables.length === 0 && firmaReleases.length === 0) {
    return (
      <div className="flex flex-col items-center gap-1 min-w-[120px]" onClick={(e) => e.stopPropagation()}>
        {enviado ? <span className="text-xs text-gray-400">Sin release</span> : botonesCustom}
        {modal}
      </div>
    );
  }

  if (!releasesGenerados(record, releasesAplicables)) {
    return (
      <div className="flex flex-col items-center justify-center gap-1 min-w-[120px]" onClick={(e) => e.stopPropagation()}>
        {/* Mismo criterio que el Contrato: la empresa se elige antes de generar, no en el momento. */}
        {faltaEmpresa ? (
          <EmpresaSelectCell record={record} campo="release" requerido onGuardado={onGenerado} />
        ) : (
          <div className="flex items-center gap-1">
            <GenerarMenu empresas={empresasParaGenerar} onGenerar={generar} generando={generando} label={savedReleaseEmpresaId ? `Generar Release · ${empresasParaGenerar[0]?.label || ''}` : 'Generar Release'} />
            {savedReleaseEmpresaId && !record.empresaReleaseDelProyecto && <QuitarEmpresaBtn record={record} campo="release" onQuitado={onGenerado} />}
          </div>
        )}
        {botonesCustom}
        {modal}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-1 min-w-[150px]" onClick={(e) => e.stopPropagation()}>
      {firmaReleases.map((r) => {
        const release = activeReleases.find((ar) => ar._id === r.releaseId);
        const label = release?.name || 'Release';
        return (
          <div key={r.releaseId} className="flex items-center justify-center gap-3">
            <a href={getImageUrl(r.url)} target="_blank" rel="noopener noreferrer" title={r.nombre} className="p-1 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors">
              <FontAwesomeIcon icon={faFilePdf} className="h-6 w-6 text-violet-600" />
            </a>
            <button type="button" onClick={() => descargar(r.url, r.nombre)} disabled={descargando === r.url} title={`Descargar ${label}`} className="p-1 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
              <FontAwesomeIcon icon={descargando === r.url ? faSpinner : faDownload} spin={descargando === r.url} className="h-4 w-4" />
            </button>
            {release?.esCustom && (
              <button type="button" onClick={() => setModalRelease(release)} title={enviado ? `Ver el texto enviado de ${label}` : `Editar el texto de ${label} y regenerar`} className="p-1 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors">
                <FontAwesomeIcon icon={enviado ? faFileLines : faPenToSquare} className="h-4 w-4" />
              </button>
            )}
            {/* Ya enviado = solo lectura (ver FirmaContratoCell). */}
            {!enviado && (
              <button type="button" onClick={eliminar} disabled={eliminando} title="Eliminar y volver a generar" className="p-1 rounded text-gray-600 dark:text-gray-300 hover:bg-red-100 dark:hover:bg-red-900/40 hover:text-red-600 dark:hover:text-red-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
                <FontAwesomeIcon icon={eliminando ? faSpinner : faTrash} spin={eliminando} className="h-4 w-4" />
              </button>
            )}
          </div>
        );
      })}
      {botonesCustom}
      {modal}
    </div>
  );
};

/**
 * Celda "Acciones" de la pestaña Firma digital: "Enviar a firmar" individual, por fila — mismo
 * criterio de habilitación que la selección para el envío masivo (lo que efectivamente aplique según
 * "Se envía a firmar" — Contrato y/o Release(s) — generado, todavía no enviado). Una vez enviado,
 * muestra el mismo badge "Enviado" que ya se ve en la celda de Contrato.
 */
const FirmaEnviarCell: React.FC<{
  record: ContractOverviewRow;
  contratoAplica: boolean;
  releasesAplicables: Release[];
  /** El alta de ARCA va a firma (ver `altaVaAFirma`). */
  altaAplica: boolean;
  tipoImpositivo?: TipoImpositivo;
  onEnviado: (patch?: Partial<ContractOverviewRow>) => void;
}> = ({ record, contratoAplica, releasesAplicables, altaAplica, tipoImpositivo, onEnviado }) => {
  const [enviando, setEnviando] = useState(false);
  const contratoOk = !contratoAplica || contratoGenerado(record);
  const releaseOk = releasesAplicables.length === 0 || releasesGenerados(record, releasesAplicables);
  const puedeEnviar = (contratoAplica || releasesAplicables.length > 0 || altaAplica) && contratoOk && releaseOk && !record.firmaEnviadaAt;

  const enviar = async () => {
    const confirm = await sweetAlert.confirm('Enviar a firmar', 'Se van a subir el Contrato y el/los Release(s) de esta persona a la carpeta "Outbox" de Dropbox para que Dropbox Sign los importe. ¿Continuar?', 'Sí, enviar', 'Cancelar');
    if (!confirm.isConfirmed) return;
    setEnviando(true);
    try {
      const res = await firmaDigitalAPI.enviar([{ projectId: record.projectId, userId: record.userId, contractIndex: record.contractIndex, tipoImpositivo, incluirContrato: contratoAplica, incluirReleases: releasesAplicables.length > 0, incluirAlta: altaAplica }]);
      const resultado = res.resultados[0];
      if (resultado && !resultado.ok) {
        sweetAlert.error('No se pudo enviar', resultado.error || 'Error desconocido.');
        onEnviado();
      } else {
        // Se marca acá mismo: con `firmaEnviadaAt` la fila sale de la bandeja sin esperar la relectura.
        onEnviado({ firmaEnviadaAt: new Date().toISOString() });
      }
    } catch (e: any) {
      sweetAlert.error('Error', e?.response?.data?.error || 'No se pudo enviar a firmar.');
    } finally {
      setEnviando(false);
    }
  };

  if (record.firmaEnviadaAt) {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 whitespace-nowrap">
        <FontAwesomeIcon icon={faCheck} className="h-2.5 w-2.5" />
        Enviado
      </span>
    );
  }

  return (
    <button type="button" onClick={enviar} disabled={!puedeEnviar || enviando} title={puedeEnviar ? 'Enviar a firmar esta persona' : 'Generá primero el Contrato y el/los Release(s)'} className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap">
      <FontAwesomeIcon icon={enviando ? faSpinner : faPaperPlane} spin={enviando} className="h-3 w-3" />
      Enviar a firmar
    </button>
  );
};

/**
 * Sub-pestaña "Firma digital": lista los contratos que ya terminaron su trámite impositivo (Alta
 * temprana de ARCA archivada, o Constancia de CUIT archivada — el cron de Dropbox ya los movió solo
 * al estado "Envío de documentación", ver `estadoDropboxCronService.ts`). Flujo en dos pasos:
 * 1) "Generar" arma el Contrato + Release(s) y los deja para revisar (ojito) — no envía nada.
 * 2) "Enviar a firmar" (bulk, o individual desde la columna "Acciones") sube los ya generados a la
 *    carpeta Dropbox "Outbox" que vigila Dropbox Sign (+ el Alta temprana de ARCA ya cargada, si ese
 *    fue el trámite de origen). La Constancia de CUIT nunca se sube: ya cumplió su función al mover
 *    al contrato a este estado.
 */
export const ContractBulkFirmaTab: React.FC<{
  allEstados: InfoItem[];
  contratoFrames: ContratoFrameItem[];
  releases: Release[];
  /** Cuántos se acaban de enviar a firmar: el contador de la pestaña lo calcula otra pestaña, desmontada ahora. */
  onEnviados?: (cantidad: number) => void;
  /** Cuántos hay en la bandeja (sin los filtros de la barra): el número de la bandeja «Generar documentos». */
  onCount?: (cantidad: number) => void;
}> = ({ allEstados, contratoFrames, releases, onEnviados, onCount }) => {
  // Tocar la fila abre el resumen del contrato (en Contratos; fuera de ahí no hay proveedor y no hace nada).
  const verContrato = useVerContratoEnModal();
  const [rows, setRows] = useState<ContractOverviewRow[]>([]);
  const [config, setConfig] = useState<FirmaDigitalConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterClientId, setFilterClientId] = useState('');
  const [filterProjectId, setFilterProjectId] = useState('');
  const [filterEmpresaId, setFilterEmpresaId] = useState('');
  // Los mismos filtros que Trámite impositivo (ver `pasaFiltrosDeContrato`).
  const [filterUserStatus, setFilterUserStatus] = useState('');
  const [filterVigencia, setFilterVigencia] = useState('');
  const [filterRolMobile, setFilterRolMobile] = useState('');
  const [filterTipoContrato, setFilterTipoContrato] = useState<string[]>([]);
  const [filterEstadoContrato, setFilterEstadoContrato] = useState<string[]>([]);
  const [filterReemplazo, setFilterReemplazo] = useState('');
  /** «Solicitud»: quién la cargó (el nombre de la columna «Solicitó»), o `SIN_SOLICITUD`. */
  const [filterSolicito, setFilterSolicito] = useState('');
  /** Estado de la obra social: el mismo filtro y la misma clasificación que Trámite impositivo. */
  const [filterObraSocial, setFilterObraSocial] = useState<EstadoObraSocial | ''>('');
  // Las empresas y los catálogos de ARCA: los mismos que Trámite impositivo (ver `useCatalogosArca`).
  const { afipCat, companies } = useCatalogosArca(allEstados);
  const [enviando, setEnviando] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const activeReleases = useMemo(() => releases.filter((r) => r.isActive), [releases]);
  // Solo los releases activos cuyo Tipo tiene tildado "Se envía a firmar" — los demás no se generan
  // ni se mandan a firmar acá, aunque sigan existiendo como release del proyecto.
  const releasesQueFirman = useMemo(() => activeReleases.filter(releaseRequiereFirma), [activeReleases]);
  // Los tipos de contrato: de cada uno salen los releases que le tocan («Plantilla de Release asignada»).
  const [tiposContrato, setTiposContrato] = useState<ContratoItem[]>([]);
  useEffect(() => {
    cachedFetch(CLAVE_CACHE_TIPOS_CONTRATO, () => contratosAPI.list())
      .then(setTiposContrato)
      .catch(() => setTiposContrato([]));
  }, []);

  // Mismo caché compartido que las otras pestañas de Gestión (ver CONTRACTS_OVERVIEW_CACHE):
  // volver acá desde otra sub-pestaña no repite la consulta. `load(true)` fuerza el refresco.
  /*
    SE PIDEN LOS CONTRATOS DEL ESTADO DE ENVÍO, no el padrón entero.

    Traía todos (una fila por persona y proyecto, con el contrato que rige hoy) y filtraba acá. Así un
    contrato que no es el de hoy —el de la jornada de mañana, uno aprobado tarde— salía de la bandeja
    de ARCA y no llegaba nunca a esta: pedidos por estado, el server trae cada contrato que esté en él
    (ver `DIAS_ATRAS_BANDEJA` en `contracts-overview`). Es además la misma consulta que usa el
    contador de esta pestaña, así que el número y la lista no pueden discrepar.
  */
  const load = useCallback((force = false) => {
    if (force) invalidateRefCache(CONTRACTS_OVERVIEW_CACHE);
    setLoading(true);
    return cachedFetch(`${CONTRACTS_OVERVIEW_CACHE}firma-config`, () => firmaDigitalAPI.config())
      .then(async (cfg) => {
        const estado = cfg?.estadoEnvioDocNombre || '';
        // El cliente y el proyecto elegidos van al server (ver `ambito`): sin eso, elegir un proyecto
        // de 65 personas igual barría los 7462 contratos del tenant para descartarlos acá.
        const res = estado
          ? await cachedFetch(claveCacheEnvio(estado, filterClientId, filterProjectId), () => usersAPI.listContractsOverview({ limit: 5000, origen: 'sistema', estados: [estado], clientId: filterClientId || undefined, projectId: filterProjectId || undefined }))
          : { rows: [] as ContractOverviewRow[] };
        setRows(res.rows);
        setConfig(cfg);
      })
      .catch(() => {
        /* noop */
      })
      .finally(() => setLoading(false));
  }, [filterClientId, filterProjectId]);

  useEffect(() => {
    load();
  }, [load]);

  /** Igual que en la otra pestaña: se parchea solo la fila tocada en vez de releer todo. */
  const aplicarCambio = useCallback(
    (record: ContractOverviewRow, patch?: Partial<ContractOverviewRow>) => {
      if (!patch) return load(true);
      const esLaFila = (r: ContractOverviewRow) => r._id === record._id && r.contractIndex === record.contractIndex;
      setRows((prev) => prev.map((r) => (esLaFila(r) ? { ...r, ...patch } : r)));
      if (patch.firmaEnviadaAt && !record.firmaEnviadaAt) onEnviados?.(1);
      if (config?.estadoEnvioDocNombre) updateRefCache<{ rows: ContractOverviewRow[] }>(claveCacheEnvio(config.estadoEnvioDocNombre, filterClientId, filterProjectId), (data) => ({
        ...data,
        rows: (data.rows || []).map((r) => (esLaFila(r) ? { ...r, ...patch } : r)),
      }));
      return Promise.resolve();
    },
    [load, config, filterClientId, filterProjectId, onEnviados],
  );

  // Trámite impositivo de ORIGEN del contrato (por su tipo/plantilla, no por el estado actual —
  // sigue siendo válido aunque el contrato ya haya avanzado a "Envío de documentación").
  const tipoDelRow = useCallback(
    (r: ContractOverviewRow): TipoImpositivo | undefined => {
      const estado = estadoImpositivoDelContrato(r as unknown as Contract, contratoFrames, allEstados);
      return estado?.data?.tipoImpositivo as TipoImpositivo | undefined;
    },
    [contratoFrames, allEstados],
  );

  const claveEnvio = config?.estadoEnvioDocNombre ? claveEstado(config.estadoEnvioDocNombre) : null;
  /*
    LO ENVIADO A FIRMAR SALE DE LA BANDEJA en el momento (28/10/2026). El estado sigue siendo «Envío de
    documentación» hasta que Dropbox Sign lo importa y el cron lo mueve, pero para esta bandeja ya está
    hecho: se sigue en «Para firmar» (Outbox). Antes quedaba con «Enviado» hasta recargar la página.
  */
  const rowsEnEnvio = useMemo(() => (claveEnvio ? rows.filter((r) => claveEstado(r.nombre_estado_empleado || '') === claveEnvio && !r.firmaEnviadaAt) : []), [rows, claveEnvio]);
  // Con cliente o proyecto elegidos el server ya trae una parte: ese número no es el de la bandeja.
  const onCountRef = useRef(onCount);
  onCountRef.current = onCount;
  useEffect(() => {
    if (!loading && config && !filterClientId && !filterProjectId) onCountRef.current?.(rowsEnEnvio.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowsEnEnvio.length, loading, config]);

  const empresasDelContrato = (r: ContractOverviewRow): string[] => (r.empresaContratoId ? [r.empresaContratoId] : (r.contratoEmpresas || []).map((e) => e.id));

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rowsEnEnvio.filter((r) => {
      if (!pasaFiltrosDeContrato(r, { usuarios: filterUserStatus, vigencia: filterVigencia, novedades: filterRolMobile, tipoContrato: filterTipoContrato, estadoContrato: filterEstadoContrato, reemplazo: filterReemplazo })) return false;
      if (filterClientId && r.clientId !== filterClientId) return false;
      if (filterProjectId && r.projectId !== filterProjectId) return false;
      if (filterEmpresaId && !empresasDelContrato(r).includes(filterEmpresaId)) return false;
      if (filterObraSocial && estadoObraSocial(r, resolveAfipValues(r, afipCat)) !== filterObraSocial) return false;
      if (filterSolicito && (r.solicitante?.nombre || SIN_SOLICITUD) !== filterSolicito) return false;
      if (q) {
        const hay = [r.userName, r.userEmail, r.clientName, r.projectName, r.nombre_contrato].some((v) => (v || '').toLowerCase().includes(q));
        if (!hay) return false;
      }
      return true;
    });
  }, [rowsEnEnvio, search, filterClientId, filterProjectId, filterEmpresaId, filterUserStatus, filterVigencia, filterRolMobile, filterTipoContrato, filterEstadoContrato, filterReemplazo, filterObraSocial, filterSolicito, afipCat]);
  /** Opciones de «Solicitud»: quienes cargaron alguna de estas filas, por nombre, y al final las que no vienen de una solicitud. */
  const solicitoOptions = useMemo(() => {
    const nombres = [...new Set(rowsEnEnvio.map((r) => r.solicitante?.nombre || '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
    const haySin = rowsEnEnvio.some((r) => !r.solicitante?.nombre);
    return [...nombres.map((n) => ({ value: n, label: n })), ...(haySin ? [{ value: SIN_SOLICITUD, label: 'Sin solicitud' }] : [])];
  }, [rowsEnEnvio]);
  const tipoContratoOptions = useMemo(() => opcionesDeTipoContrato(rowsEnEnvio, tiposContrato), [rowsEnEnvio, tiposContrato]);
  const estadoContratoOptions = useMemo(() => opcionesDeEstadoContrato(rowsEnEnvio, allEstados), [rowsEnEnvio, allEstados]);

  const clientOptions = useMemo(() => {
    const m = new Map<string, string>();
    rowsEnEnvio.forEach((r) => r.clientId && m.set(r.clientId, r.clientName || r.clientId));
    return [...m].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [rowsEnEnvio]);
  const projectOptions = useMemo(() => {
    const m = new Map<string, string>();
    rowsEnEnvio.filter((r) => !filterClientId || r.clientId === filterClientId).forEach((r) => r.projectId && m.set(r.projectId, r.projectName || r.projectId));
    return [...m].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [rowsEnEnvio, filterClientId]);
  const empresaOptions = useMemo(() => companies.map((c) => ({ value: c._id, label: c.razonSocial })).sort((a, b) => a.label.localeCompare(b.label)), [companies]);

  const rowKey = (r: ContractOverviewRow) => `${r._id}-${r.contractIndex}`;
  /** Las filas que se envían a firmar se despiden antes de salir (ver `sacarEnviadas`). */
  const salida = useSalidaDeFilas();
  const toggleSel = (k: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  // Solo se pueden marcar (y enviar) los contratos con Contrato Y Release(s) ya generados (botones
  // independientes) y todavía no enviados.
  const enviables = useMemo(() => filtered.filter((r) => calcularEnviable(r, contratoFrames, releasesQueFirman, tipoDelRow(r), tiposContrato, activeReleases)), [filtered, contratoFrames, releasesQueFirman, tipoDelRow, tiposContrato, activeReleases]);

  // Igual que en la otra pestaña: acota el render, no el conjunto. Ver `usePaginado`.
  // Mismo orden por columna que Trámite impositivo: se ordena todo lo filtrado y después se pagina.
  const { ordenados: ordenadosFirma, orden, setOrden, alternar } = useOrdenTabla(filtered, {
    fechaCarga: (r) => r.fecha_carga || '', // ISO o YYYY-MM-DD: los dos ordenan bien como texto
    altaBaja: (r) => fechaISO(r.fecha_alta_contrato),
    tramite: (r) => (tipoDelRow(r) ? TIPO_LABEL[tipoDelRow(r)!] : ''),
    usuario: (r) => r.userName,
    cuit: (r) => r.cuit,
    cliente: (r) => r.clientName,
    proyecto: (r) => r.projectName,
    tipoContrato: (r) => r.nombre_contrato,
    estado: (r) => estadoLabel(r.nombre_estado_empleado || ''),
    // Igual que en el trámite impositivo: por defecto, el alta más próxima arriba.
  }, ORDEN_POR_DEFECTO_CONTRATOS);
  const ordenProps = { orden, onAlternar: alternar };
  const pag = usePaginado(ordenadosFirma);
  /*
    SE PUEDEN MARCAR TODAS LAS FILAS SIN ENVIAR que tengan algo que mandar, estén generadas o no: lo que
    falte se genera al enviar (ver `pendienteDeFila`). Las listas siguen siendo `enviables`.
  */
  const pendientePorFila = useMemo(() => new Map(filtered.map((r) => [rowKey(r), pendienteDeFila(r, contratoFrames, releasesQueFirman, tipoDelRow(r), tiposContrato, activeReleases)])), [filtered, contratoFrames, releasesQueFirman, tipoDelRow, tiposContrato, activeReleases]);
  const seleccionables = useMemo(() => filtered.filter((r) => !r.firmaEnviadaAt && pendientePorFila.get(rowKey(r))?.algoAplica), [filtered, pendientePorFila]);
  const allSel = seleccionables.length > 0 && seleccionables.every((r) => selected.has(rowKey(r)));
  const toggleAll = () =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (allSel) seleccionables.forEach((r) => n.delete(rowKey(r)));
      else seleccionables.forEach((r) => n.add(rowKey(r)));
      return n;
    });
  const seleccionados = useMemo(() => seleccionables.filter((r) => selected.has(rowKey(r))), [seleccionables, selected]);
  /*
    LAS TRES ACCIONES EN LOTE: «Generar contratos», «Generar releases» y «Enviar a firmar». Las tres
    trabajan sobre lo seleccionado —de TODAS las páginas— o, sin selección, sobre todo lo filtrado
    (mismo criterio que «Generar TXT (ARCA)»). Cada una toma de eso lo que le corresponde: los
    contratos sin generar, los releases sin generar, las filas con todo generado.
  */
  const base = seleccionados.length > 0 ? seleccionados : seleccionables;
  const enviablesSet = useMemo(() => new Set(enviables.map(rowKey)), [enviables]);
  const fuenteEnvio = base.filter((r) => enviablesSet.has(rowKey(r)));
  const penDe = (r: ContractOverviewRow) => pendientePorFila.get(rowKey(r))!;
  // Lo que cada botón puede hacer de verdad: sin lo que necesita una decisión (ver `pendienteDeFila`).
  const contratosPorGenerar = base.filter((r) => penDe(r)?.faltaContrato && !penDe(r).motivoContrato);
  const releasesPorGenerar = base.filter((r) => penDe(r)?.faltaRelease && !penDe(r).motivoRelease);
  // Para «Generar todo y enviar»: las que no están listas, y de ésas las que se pueden completar solas.
  const porCompletar = base.filter((r) => !enviablesSet.has(rowKey(r)));
  const completables = porCompletar.filter((r) => !penDe(r)?.motivo);
  const [generandoLote, setGenerandoLote] = useState<null | 'contratos' | 'releases'>(null);

  const listaDeMotivos = (filas: { nombre: string; motivo: string }[]) => `${filas.slice(0, 3).map((o) => `${o.nombre} (${o.motivo})`).join(' · ')}${filas.length > 3 ? ` y ${filas.length - 3} más` : ''}`;

  /** Genera el contrato y/o el release de UNA fila, con la empresa que ya tiene (o la única del proyecto). */
  const generarFila = async (r: ContractOverviewRow, partes: { contrato: boolean; release: boolean }) => {
    const pen = penDe(r);
    const tramite = { projectId: r.projectId, userId: r.userId, contractIndex: r.contractIndex };
    if (partes.contrato && pen.faltaContrato) {
      await firmaDigitalAPI.generarContrato({ ...tramite, contratoTemplateId: pen.template!._id, empresaContratoId: pen.empresaContrato, tramite: tipoDelRow(r) });
    }
    if (partes.release && pen.faltaRelease) {
      // Un grupo generado a medias (se le sumó un release después) se rehace entero.
      if ((r.firmaReleases || []).length > 0) await firmaDigitalAPI.eliminarRelease(tramite);
      await firmaDigitalAPI.generarRelease({ ...tramite, releaseIds: pen.releasesAplicables.map((x) => x._id), empresaReleaseId: pen.empresaRelease, tramite: tipoDelRow(r) });
    }
  };

  /**
   * Corre `generarFila` sobre muchas filas, de a tres a la vez (cada PDF lo arma un navegador en el
   * server: de a una serían minutos), con un contador. Una que falla no corta a las demás.
   */
  const generarVarias = async (filas: ContractOverviewRow[], partes: { contrato: boolean; release: boolean }, titulo: string) => {
    const ok: ContractOverviewRow[] = [];
    const errores: { nombre: string; motivo: string }[] = [];
    let hechas = 0;
    sweetAlert.loading(titulo, `0 de ${filas.length}`);
    const cola = [...filas];
    await Promise.all(
      Array.from({ length: Math.min(3, cola.length) }, async () => {
        while (cola.length) {
          const r = cola.shift()!;
          try {
            await generarFila(r, partes);
            ok.push(r);
          } catch (e: any) {
            errores.push({ nombre: r.userName, motivo: e?.response?.data?.error || 'No se pudo generar' });
          } finally {
            hechas += 1;
            sweetAlert.loading(titulo, `${hechas} de ${filas.length}`);
          }
        }
      }),
    );
    return { ok, errores };
  };

  const alcance = () => (seleccionados.length > 0 ? 'de las filas seleccionadas' : 'de todo el listado filtrado');

  /** «Generar contratos» / «Generar releases». */
  const generarEnLote = async (que: 'contratos' | 'releases') => {
    // Todas las que no tienen ese documento, incluidas las que necesitan una decisión: ésas se informan.
    const candidatas = base.filter((r) => (que === 'contratos' ? penDe(r)?.faltaContrato : penDe(r)?.faltaRelease));
    const motivoDe = (r: ContractOverviewRow) => (que === 'contratos' ? penDe(r).motivoContrato : penDe(r).motivoRelease);
    const aGenerar = candidatas.filter((r) => !motivoDe(r));
    const afuera = candidatas.filter((r) => motivoDe(r)).map((r) => ({ nombre: r.userName, motivo: motivoDe(r) }));
    const nombre = que === 'contratos' ? 'contrato' : 'release';
    const confirm = await sweetAlert.confirm(`Generar ${nombre}s`, `Se van a generar ${aGenerar.length} ${nombre}(s) ${alcance()}.${afuera.length ? ` ${afuera.length} quedan afuera: ${listaDeMotivos(afuera)}.` : ''} ¿Continuar?`, 'Sí, generar', 'Cancelar');
    if (!confirm.isConfirmed) return;
    setGenerandoLote(que);
    try {
      const { ok, errores } = await generarVarias(aGenerar, { contrato: que === 'contratos', release: que === 'releases' }, `Generando ${nombre}s…`);
      const noSalieron = [...afuera, ...errores];
      if (noSalieron.length) sweetAlert.error(`${ok.length} ${nombre}(s) generado(s)`, `${errores.length ? `${errores.length} fallaron. ` : ''}No se generaron: ${listaDeMotivos(noSalieron)}.`);
      else sweetAlert.success('Listo', `${ok.length} ${nombre}(s) generado(s). Revisalos en el PDF antes de enviar a firmar.`);
    } finally {
      setGenerandoLote(null);
      load(true);
    }
  };

  /*
    Marca como enviadas las filas que el server confirmó: salen de la bandeja sin esperar la relectura.
    Antes, SE DESPIDEN (15/11/2026, pedido del usuario): el aviso «pasa a Para firmar» y la fila a la
    izquierda, como en Solicitudes al aprobar (ver `useSalidaDeFilas`).
  */
  const sacarEnviadas = async (res: { resultados: { projectId: string; userId: string; contractIndex: number; ok: boolean }[] }) => {
    const ok = new Set(res.resultados.filter((x) => x.ok).map((x) => `${x.projectId}:${x.userId}:${x.contractIndex}`));
    if (ok.size === 0) return;
    const esEnviada = (r: ContractOverviewRow) => ok.has(`${r.projectId}:${r.userId}:${r.contractIndex}`);
    const seVan = rows.filter(esEnviada);
    await salida.despedir(
      seVan.map(rowKey),
      seVan.map((r) => ({ nombre: r.userName, destino: 'Para firmar' })),
      () => {
        onEnviados?.(ok.size);
        const ahora = new Date().toISOString();
        const marcar = (r: ContractOverviewRow) => (esEnviada(r) ? { ...r, firmaEnviadaAt: ahora } : r);
        setRows((prev) => prev.map(marcar));
        if (config?.estadoEnvioDocNombre) updateRefCache<{ rows: ContractOverviewRow[] }>(claveCacheEnvio(config.estadoEnvioDocNombre, filterClientId, filterProjectId), (data) => ({ ...data, rows: (data.rows || []).map(marcar) }));
      },
      'Enviado a firmar',
    );
  };

  /** Sube a Outbox las filas que tienen todo generado. Devuelve el resultado del server. */
  const enviarFilas = async (filas: ContractOverviewRow[]) => {
    const targets = filas.map((r) => {
      const template = findTemplate(r as unknown as Contract, contratoFrames);
      return {
        projectId: r.projectId,
        userId: r.userId,
        contractIndex: r.contractIndex,
        tipoImpositivo: tipoDelRow(r),
        incluirContrato: contratoRequiereFirma(template),
        incluirReleases: releasesDeLaFila(template, releasesQueFirman, r, tiposContrato, activeReleases).length > 0,
        incluirAlta: altaVaAFirma(r, template, tipoDelRow(r)),
      };
    });
    return firmaDigitalAPI.enviar(targets);
  };

  /**
   * Lo que no salió bien se dice primero (y se espera que lo cierren: el aviso de la despedida lo taparía);
   * lo que salió, se despide (`sacarEnviadas`), que ya dice a dónde pasa.
   */
  const avisarEnvio = async (res: { enviados: number; resultados: { projectId: string; userId: string; contractIndex: number; ok: boolean; error?: string }[] }, afuera: { nombre: string; motivo: string }[]) => {
    const fallidos = res.resultados.filter((x) => !x.ok);
    const extra = afuera.length ? ` No se enviaron ${afuera.length}: ${listaDeMotivos(afuera)}.` : '';
    if (fallidos.length > 0) await sweetAlert.error('Algunos envíos fallaron', `${res.enviados} enviado(s) correctamente. ${fallidos.length} fallaron: ${fallidos.map((f) => f.error).slice(0, 3).join(' · ')}.${extra}`);
    else if (afuera.length > 0) await sweetAlert.error('Enviado, con filas afuera', `${res.enviados} contrato(s) enviado(s) a firmar.${extra}`);
    else if (!res.resultados.some((x) => x.ok)) sweetAlert.success('Enviado', `${res.enviados} contrato(s) enviado(s) a firmar.`);
    await sacarEnviadas(res);
  };

  /** «Enviar a firmar»: sólo las filas con todo generado. */
  const handleEnviar = async () => {
    if (fuenteEnvio.length === 0) return;
    const sinGenerar = base.length - fuenteEnvio.length;
    const confirm = await sweetAlert.confirm('Enviar a firmar', `Se van a subir los documentos de ${fuenteEnvio.length} contrato(s) a la carpeta "Outbox" de Dropbox para que Dropbox Sign los importe.${sinGenerar > 0 ? ` ${sinGenerar} no se envían: todavía les falta generar el contrato o el release.` : ''} ¿Continuar?`, 'Sí, enviar', 'Cancelar');
    if (!confirm.isConfirmed) return;
    setEnviando(true);
    try {
      sweetAlert.loading('Enviando a firmar…', `${fuenteEnvio.length} contrato(s)`);
      const res = await enviarFilas(fuenteEnvio);
      await avisarEnvio(res, []);
      setSelected(new Set());
      load(true);
    } catch (e: any) {
      sweetAlert.error('Error', e?.response?.data?.error || 'No se pudo enviar a firmar.');
    } finally {
      setEnviando(false);
    }
  };

  /** «Generar todo y enviar a firmar»: completa lo que falte de cada fila y envía todo lo que quede listo. */
  const handleGenerarYEnviar = async () => {
    const afuera = completables.length < porCompletar.length ? porCompletar.filter((r) => penDe(r).motivo).map((r) => ({ nombre: r.userName, motivo: penDe(r).motivo })) : [];
    const confirm = await sweetAlert.confirm(
      'Generar todo y enviar a firmar',
      `${completables.length ? `A ${completables.length} fila(s) se les genera ahora el contrato y/o el release que falten. ` : ''}${fuenteEnvio.length ? `${fuenteEnvio.length} ya tienen todo generado. ` : ''}Después se suben ${alcance()} a la carpeta "Outbox" de Dropbox.${afuera.length ? ` ${afuera.length} quedan afuera: ${listaDeMotivos(afuera)}.` : ''} ¿Continuar?`,
      'Sí, generar y enviar',
      'Cancelar',
    );
    if (!confirm.isConfirmed) return;
    setEnviando(true);
    try {
      const { ok, errores } = completables.length ? await generarVarias(completables, { contrato: true, release: true }, 'Generando documentos…') : { ok: [], errores: [] };
      const aEnviar = [...fuenteEnvio, ...ok];
      if (aEnviar.length === 0) {
        sweetAlert.error('No se envió nada', `No se pudo generar ninguno: ${listaDeMotivos([...afuera, ...errores])}.`);
        return;
      }
      sweetAlert.loading('Enviando a firmar…', `${aEnviar.length} contrato(s)`);
      const res = await enviarFilas(aEnviar);
      await avisarEnvio(res, [...afuera, ...errores]);
      setSelected(new Set());
    } catch (e: any) {
      sweetAlert.error('Error', e?.response?.data?.error || 'No se pudo enviar a firmar.');
    } finally {
      setEnviando(false);
      load(true);
    }
  };

  // Buscador y filtros fijos debajo del encabezado; la tabla pega el suyo debajo de ellos (ver `BarraFija`).
  const barra = useBarraFija();
  return (
    <div className="space-y-4" style={barra.raiz}>
      <div ref={barra.ref} className={`flex flex-col lg:flex-row gap-3 lg:items-start justify-between ${CLASE_BARRA_FIJA}`}>
        <div className="flex-1 w-full">
          <SearchAndFilters
            searchTerm={search}
            onSearchChange={setSearch}
            searchPlaceholder="Buscar por usuario, proyecto o contrato..."
            radioFilters={[
              filtroOrdenContratos(orden, setOrden, 'altaBaja'),
              { label: 'Estado de usuarios', value: filterUserStatus, onChange: setFilterUserStatus, options: OPCIONES_ESTADO_USUARIOS },
              { label: 'Contratos', value: filterVigencia, onChange: setFilterVigencia, options: OPCIONES_VIGENCIA },
            ]}
            // Tipo y estado de contrato: varios a la vez, en el modal de casillas (07/11/2026, pedido del usuario).
            multiSelectFilters={[
              { label: 'Tipo de contrato', values: filterTipoContrato, onChange: setFilterTipoContrato, placeholder: 'Todos los tipos', options: tipoContratoOptions },
              ...(estadoContratoOptions.length > 0 ? [{ label: 'Estado de contrato', values: filterEstadoContrato, onChange: setFilterEstadoContrato, placeholder: 'Todos los estados', options: estadoContratoOptions, renderOption: renderOpcionEstado }] : []),
            ]}
            selectFilters={[
              { label: 'Cliente', value: filterClientId, onChange: setFilterClientId, placeholder: 'Todos los clientes', options: clientOptions },
              { label: 'Proyecto', value: filterProjectId, onChange: setFilterProjectId, placeholder: 'Todos los proyectos', options: projectOptions },
              { label: 'Empresa', value: filterEmpresaId, onChange: setFilterEmpresaId, placeholder: 'Todas las empresas', options: empresaOptions },
              { label: 'Novedades', value: filterRolMobile, onChange: setFilterRolMobile, placeholder: 'Todos', options: MOBILE_ROLE_OPTIONS },
              { label: 'Obra social', value: filterObraSocial, onChange: (v: string) => setFilterObraSocial(v as EstadoObraSocial | ''), placeholder: 'Todas', options: FILTROS_OBRA_SOCIAL },
              { label: 'Reemplazo', value: filterReemplazo, onChange: setFilterReemplazo, placeholder: 'Con y sin reemplazo', options: OPCIONES_REEMPLAZO },
              { label: 'Solicitud', value: filterSolicito, onChange: setFilterSolicito, placeholder: 'Todos los que solicitaron', options: solicitoOptions },
            ]}
          />
        </div>
      </div>

      {/* La automatización de esta bandeja (27/11/2026): genera y envía sola lo que llega acá. */}
      {!loading && <AutomatizacionCard clave="generacionDocumentos" onCorrida={() => load(true)} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {!loading && config && !config.outboxCarpeta && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400 border border-amber-200/60 dark:border-amber-800/60">
              <FontAwesomeIcon icon={faTriangleExclamation} className="h-3 w-3" />
              No se encontró la carpeta "Outbox" configurada (Documentos → Configurar transición automática)
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {seleccionados.length > 0 && <span className="text-xs text-gray-500 dark:text-gray-400">{seleccionados.length} seleccionado(s)</span>}
          {/* Generar en lote: de lo seleccionado (todas las páginas) o, sin selección, de todo lo filtrado. */}
          <button onClick={() => generarEnLote('contratos')} disabled={!!generandoLote || enviando || contratosPorGenerar.length === 0} title={seleccionados.length > 0 ? 'Generar el contrato de las filas seleccionadas que no lo tienen' : 'Generar el contrato de todas las filas del listado que no lo tienen (o marcá algunas con el check)'} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold border border-blue-600 text-blue-600 hover:bg-blue-50 dark:border-blue-400 dark:text-blue-300 dark:hover:bg-blue-900/30 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shrink-0">
            <FontAwesomeIcon icon={generandoLote === 'contratos' ? faSpinner : faFileSignature} spin={generandoLote === 'contratos'} className="h-4 w-4" />
            Generar contratos{contratosPorGenerar.length > 0 ? ` (${contratosPorGenerar.length})` : ''}
          </button>
          <button onClick={() => generarEnLote('releases')} disabled={!!generandoLote || enviando || releasesPorGenerar.length === 0} title={seleccionados.length > 0 ? 'Generar los releases de las filas seleccionadas que no los tienen' : 'Generar los releases de todas las filas del listado que no los tienen (o marcá algunas con el check)'} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold border border-blue-600 text-blue-600 hover:bg-blue-50 dark:border-blue-400 dark:text-blue-300 dark:hover:bg-blue-900/30 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shrink-0">
            <FontAwesomeIcon icon={generandoLote === 'releases' ? faSpinner : faFileSignature} spin={generandoLote === 'releases'} className="h-4 w-4" />
            Generar releases{releasesPorGenerar.length > 0 ? ` (${releasesPorGenerar.length})` : ''}
          </button>
          <button onClick={handleGenerarYEnviar} disabled={!!generandoLote || enviando || completables.length === 0 || !config?.outboxCarpeta} title={completables.length === 0 ? 'No hay nada que generar: las filas ya tienen todo generado (usá «Enviar a firmar») o necesitan una decisión (empresa, texto custom)' : 'Genera el contrato y/o el release que falten y envía a firmar todo lo que quede listo'} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shrink-0">
            <FontAwesomeIcon icon={faBolt} className="h-4 w-4" />
            Generar todo y enviar a firmar{completables.length + fuenteEnvio.length > 0 && completables.length > 0 ? ` (${completables.length + fuenteEnvio.length})` : ''}
          </button>
          <button onClick={handleEnviar} disabled={!!generandoLote || enviando || fuenteEnvio.length === 0 || !config?.outboxCarpeta} title={fuenteEnvio.length === 0 ? (base.length > 0 ? 'Todavía no hay filas con el contrato y el release generados: generalos primero' : 'No hay filas para enviar') : seleccionados.length > 0 ? 'Enviar a firmar las filas seleccionadas que tienen todo generado' : 'Enviar a firmar todas las filas del listado que tienen todo generado (o marcá algunas con el check)'} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shrink-0">
            <FontAwesomeIcon icon={enviando ? faSpinner : faPaperPlane} spin={enviando} className="h-4 w-4" />
            Enviar a firmar{fuenteEnvio.length > 0 ? ` (${fuenteEnvio.length})` : ''}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <LoadingSpinner message="Cargando contratos..." />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={faFileSignature} title="Sin contratos para firmar" description={rowsEnEnvio.length === 0 ? 'Ningún contrato está hoy en el estado de "Envío de documentación" (se llega ahí automáticamente al archivar el Alta temprana de ARCA o la Constancia de CUIT).' : 'No hay resultados con los filtros aplicados.'} />
      ) : (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700 shadow-sm overflow-clip">
          {/*
            UNA SOLA BARRA DE SCROLL: la de la página.

            Antes este div tenía un alto máximo (el que quedaba de pantalla) y scrolleaba solo. Con
            el scroll del documento encima quedaban DOS barras verticales anidadas: se scrolleaba la
            página, se llegaba a la tabla y la rueda pasaba a moverla a ella. Ahora el contenedor
            crece con su contenido y el único scroll vertical es el de la página.

            EL ENCABEZADO FIJO lo pone `TablaConEncabezadoFijo` (una copia sticky contra la página).
            Por eso esta caja va con `overflow-clip` y NO `overflow-hidden` (31/10/2026): un
            `overflow-hidden` es un contenedor de scroll, la copia se pegaba a ÉL y no a la página, y
            bajaba lo que mide el header de la pantalla sin scrollear — tapaba la primera fila y dejaba
            un hueco arriba. `overflow-clip` recorta las esquinas redondeadas sin ser contenedor.

            Lo que lo hace aceptable es el paginado (ver `usePaginado`): el recorrido es de 25 filas,
            no de 860, así que el encabezado nunca queda muy lejos.

            El eje X SIGUE siendo de este contenedor, y eso no cambió: las tres primeras columnas se
            quedan fijas con `sticky left-*`, que necesita justamente este scrollport horizontal.
          */}
          {/* Cuántos hay tildados y cómo soltarlos, como en Solicitudes (pedido del 16/10/2026). */}
          {selected.size > 0 && (
            <div className="flex flex-wrap items-center gap-3 border-b border-blue-200 bg-blue-50 px-4 py-2.5 text-sm dark:border-blue-900 dark:bg-blue-950/40">
              <span className="font-semibold text-blue-900 dark:text-blue-100">
                {selected.size} {selected.size === 1 ? "seleccionado" : "seleccionados"}
              </span>
              <button type="button" onClick={() => setSelected(new Set())} className="font-semibold text-gray-600 hover:underline dark:text-gray-300">
                Quitar selección
              </button>
            </div>
          )}
          <TablaConEncabezadoFijo todasLasFilas={pag.todas} tabla="w-full text-left border-separate border-spacing-0 min-w-[1850px]">
            <thead className="bg-gray-50 dark:bg-gray-900 shadow-sm">
              <tr className="border-b border-gray-100 dark:border-gray-800">
                <th className={`sticky left-0 z-[15] px-4 py-3 bg-gray-50 dark:bg-gray-900 ${ANCHO_COL_CHECK}`}>
                  <input type="checkbox" checked={allSel} onChange={toggleAll} disabled={seleccionables.length === 0} title="Seleccionar todas las filas sin enviar, de todas las páginas" className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed" />
                </th>
                <th className={`sticky left-12 z-[15] px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900 ${FIRMA_ANCHO_ACCIONES}`}>Acciones</th>
                {/* «Fecha de creación» y «Usuario», fijas con Acciones: ver `FIRMA_ANCHO_ACCIONES`. */}
                <th className={`sticky ${FIRMA_IZQ_FECHA} z-[15] px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider bg-gray-50 dark:bg-gray-900 ${FIRMA_ANCHO_FECHA}`}>
                  <BotonOrden columna="fechaCarga" {...ordenProps}>
                    Fecha Solicitud
                  </BotonOrden>
                </th>
                <th className={`sticky ${FIRMA_IZQ_USUARIO} z-[15] px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider bg-gray-50 dark:bg-gray-900 ${FIRMA_FIN_DE_FIJAS}`}>
                  <BotonOrden columna="usuario" {...ordenProps}>
                    Colaborador
                  </BotonOrden>
                </th>
                {/* ESTADO A LA VISTA (09/12/2026, pedido del usuario): primera columna después de Colaborador, sin tener que correr la tabla. */}
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900">Estado</th>
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900">
                  <BotonOrden columna="altaBaja" {...ordenProps}>
                    Alta / Baja
                  </BotonOrden>
                </th>
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900">
                  <BotonOrden columna="tramite" {...ordenProps}>
                    Trámite
                  </BotonOrden>
                </th>
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider bg-gray-50 dark:bg-gray-900">
                  <BotonOrden columna="tipoContrato" {...ordenProps}>
                    Contrato
                  </BotonOrden>
                </th>
                {/* «Horario» y «Solicitó», después de «Contrato» como en Contratados y Solicitudes (11/11/2026, pedido del usuario). */}
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900">Horario</th>
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900" title="Quién cargó la solicitud que originó el contrato">Solicitó</th>
                {/* «Estado» es el estado del contrato, al lado del tipo (07/11/2026); el trámite (ARCA / Servicios) va arriba del tipo. */}
                {/* «Doc. Contrato»: el documento a generar. Se llamaba «Contrato», y con el tipo renombrado a «Contrato» había dos columnas iguales. */}
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900">Doc. Contrato</th>
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900">Release</th>
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900">
                  <BotonOrden columna="cuit" {...ordenProps}>
                    CUIT
                  </BotonOrden>
                </th>
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider bg-gray-50 dark:bg-gray-900">
                  <BotonOrden columna="cliente" {...ordenProps}>
                    Cliente
                  </BotonOrden>
                </th>
                <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider bg-gray-50 dark:bg-gray-900">
                  <BotonOrden columna="proyecto" {...ordenProps}>
                    Proyecto
                  </BotonOrden>
                </th>
                <ContractActionsHeader />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {pag.enTabla.map((r) => {
                const tipo = tipoDelRow(r);
                const template = findTemplate(r as unknown as Contract, contratoFrames);
                const contratoAplica = contratoRequiereFirma(template);
                const releasesFila = releasesDeLaFila(template, releasesQueFirman, r, tiposContrato, activeReleases);
                const enviable = calcularEnviable(r, contratoFrames, releasesQueFirman, tipo, tiposContrato, activeReleases);
                return (
                  <tr key={rowKey(r)} onClick={(e) => verContrato && esClicDeLaFila(e) && verContrato(r, () => load(true))} style={estiloDeSalida(salida.saliendo.has(rowKey(r)))} className={`group ${salida.saliendo.has(rowKey(r)) ? CLASE_SALIENDO : ""} hover:bg-gray-50 dark:hover:bg-gray-900/20 ${verContrato ? 'cursor-pointer' : ''} ${selected.has(rowKey(r)) ? 'bg-blue-50/50 dark:bg-blue-900/10' : ''}`}>
                    <td className={`sticky left-0 z-[5] px-4 py-3 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-[#1c2634] ${ANCHO_COL_CHECK} ${selected.has(rowKey(r)) ? '!bg-[#f7faff] dark:!bg-[#1f2b3f]' : ''}`}>
                      <input type="checkbox" checked={selected.has(rowKey(r))} disabled={r.firmaEnviadaAt ? true : !pendientePorFila.get(rowKey(r))?.algoAplica} onChange={() => toggleSel(rowKey(r))} title={r.firmaEnviadaAt ? 'Ya se envió a firmar' : enviable ? 'Incluir en el envío a firmar' : pendientePorFila.get(rowKey(r))?.motivo ? `No se puede generar solo: ${pendientePorFila.get(rowKey(r))!.motivo}` : 'Seleccionar: el contrato y/o el release que falten se generan con «Generar contratos» / «Generar releases»'} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed" />
                    </td>
                    <td className={`sticky left-12 z-[5] px-4 py-3 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-[#1c2634] ${FIRMA_ANCHO_ACCIONES} ${selected.has(rowKey(r)) ? '!bg-[#f7faff] dark:!bg-[#1f2b3f]' : ''}`}>
                      <FirmaEnviarCell record={r} contratoAplica={contratoAplica} releasesAplicables={releasesFila} altaAplica={altaVaAFirma(r, template, tipo)} tipoImpositivo={tipo} onEnviado={(patch) => (patch?.firmaEnviadaAt ? void salida.despedir([rowKey(r)], [{ nombre: r.userName, destino: 'Para firmar' }], () => aplicarCambio(r, patch), 'Enviado a firmar') : aplicarCambio(r, patch))} />
                    </td>
                    <td className={`sticky ${FIRMA_IZQ_FECHA} z-[5] px-4 py-3 text-sm text-gray-500 dark:text-gray-400 whitespace-nowrap bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-[#1c2634] ${FIRMA_ANCHO_FECHA} ${selected.has(rowKey(r)) ? '!bg-[#f7faff] dark:!bg-[#1f2b3f]' : ''}`}>
                      <FechaHoraCelda valor={r.fecha_carga} vacio={<span className="text-gray-300 dark:text-gray-600" title="Contrato importado sin fecha de carga">—</span>} />
                    </td>
                    <td className={`sticky ${FIRMA_IZQ_USUARIO} z-[5] px-4 py-3 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-[#1c2634] ${FIRMA_FIN_DE_FIJAS} ${selected.has(rowKey(r)) ? '!bg-[#f7faff] dark:!bg-[#1f2b3f]' : ''}`}>
                      <CeldaColaborador r={r} />
                    </td>
                    <td className="px-4 py-3">
                      {r.nombre_estado_empleado ? <EstadoBadge name={r.nombre_estado_empleado} className="text-[10px] whitespace-nowrap" /> : <span className="text-xs text-gray-400">—</span>}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-500 dark:text-gray-500 whitespace-nowrap">
                      {(() => {
                        const vigente = isContractVigente(r.fecha_alta_contrato, r.fecha_baja_contrato, r.estadoContrato);
                        return (
                          <div className="flex flex-col gap-1">
                            <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] uppercase font-bold w-fit ${vigente ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'}`}>{vigente ? 'VIGENTE' : 'NO VIGENTE'}</span>
                            <div className="flex flex-col gap-0.5 text-xs">
                              <span>
                                <span className="text-gray-400">Alta:</span> {formatDate(r.fecha_alta_contrato)}
                              </span>
                              <span>
                                <span className="text-gray-400">Baja:</span> {r.fecha_baja_contrato ? formatDate(r.fecha_baja_contrato) : '—'}
                              </span>
                            </div>
                          </div>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-3">
                      {tipo ? (
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border whitespace-nowrap ${tipo === 'alta_temprana_afip' ? 'bg-purple-600 text-white border-purple-600 dark:bg-purple-500 dark:border-purple-500' : 'bg-purple-50 text-purple-700 border-purple-300 dark:bg-purple-900/20 dark:text-purple-300 dark:border-purple-700'}`}>
                          <FontAwesomeIcon icon={faFileInvoiceDollar} className="h-2.5 w-2.5" />
                          {TIPO_LABEL[tipo]}
                        </span>
                      ) : (
                        <span className="text-[11px] text-gray-400 italic">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300 whitespace-nowrap">
                      <div className="flex flex-col items-start gap-1">
                        <BadgeTramiteDelTipo record={r} contratoFrames={contratoFrames} allEstados={allEstados} />
                        <span>{r.nombre_contrato || '—'}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400 whitespace-nowrap">{r.hora_inicio && r.hora_fin ? `${r.hora_inicio} - ${r.hora_fin}` : '-'}</td>
                    <td className="px-4 py-3">
                      <CeldaSolicito solicitante={r.solicitante} />
                    </td>
                    <td className="px-4 py-3">
                      <FirmaContratoCell record={r} contratoFrames={contratoFrames} allEstados={allEstados} onGenerado={(patch) => aplicarCambio(r, patch)} />
                    </td>
                    <td className="px-4 py-3">
                      <FirmaReleaseCell record={r} contratoFrames={contratoFrames} allEstados={allEstados} activeReleases={activeReleases} releasesAplicables={releasesFila} releasesCustom={releasesCustomDeLaFila(template, releasesQueFirman, r, tiposContrato, activeReleases)} onGenerado={(patch) => aplicarCambio(r, patch)} />
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600 dark:text-gray-400 whitespace-nowrap font-mono">{cuitDisplay(r.cuit, r.sinCuit)}</td>
                    <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300 whitespace-nowrap">{r.clientName || '—'}</td>
                    <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300 whitespace-nowrap">{r.projectName || '—'}</td>
                    <ContractActionsCell record={r} onDeleted={() => load(true)} />
                  </tr>
                );
              })}
            </tbody>
          </TablaConEncabezadoFijo>
          <Paginador pagina={pag.pagina} totalPaginas={pag.totalPaginas} total={pag.total} desde={pag.desde} mostrados={pag.visibles.length} onPagina={pag.setPagina} />
        </div>
      )}
    </div>
  );
};

export default ContractBulkAfipTab;

/** Clave del padrón (la bandeja «Contratos»): el ámbito, como `claveCacheEnvio`. */
const claveCacheContratados = (clientId = '', projectId = '') => `${CONTRACTS_OVERVIEW_CACHE}contratados:${ambito(clientId, projectId)}`;

/** Cuántos hay en el padrón, para el número de la bandeja «Contratos» sin haber entrado. */
export const contarContratados = async (): Promise<number | null> => {
  const [res, pendientes] = await Promise.all([
    cachedFetch(`${claveCacheContratados()}:total`, () => usersAPI.listContractsOverview({ limit: 1, origen: 'sistema', todosLosContratos: true })),
    cachedFetch(`${claveCacheContratados()}:pendientes`, () => usersAPI.listSolicitudesPendientes()),
  ]);
  return res.total + pendientes.length;
};

/** Una fila del padrón: un contrato, o una solicitud que todavía no lo es (`solicitudPendienteId`). */
type FilaPadron = FilaConArca & { solicitudPendienteId?: string; /** El horario pedido en la solicitud, ya como texto. */ horarioSolicitud?: string };

/*
  LOS FILTROS DE FECHAS DEL PADRÓN (11/12/2026, pedido del usuario: sólo alta, baja y solicitud). Cada uno es
  un rango desde/hasta, se combinan entre sí, y una fila sin esa fecha queda afuera cuando el rango está
  puesto: un contrato sin baja no aparece filtrando por fecha de baja.
*/
const FECHAS_DEL_PADRON: { clave: string; label: string; valor: (r: FilaPadron) => string | undefined }[] = [
  { clave: 'alta', label: 'Fecha de alta', valor: (r) => r.fecha_alta_contrato },
  { clave: 'baja', label: 'Fecha de baja', valor: (r) => r.fecha_baja_contrato },
  { clave: 'solicitud', label: 'Fecha de solicitud', valor: (r) => r.fecha_carga },
];

/** La solicitud con la forma de una fila: lo que el padrón muestra, filtra y ordena. No tiene contrato atrás. */
const filaDeSolicitud = (s: SolicitudPendienteDeContrato, estado: string): FilaPadron =>
  ({
    _id: `solicitud-${s._id}`,
    solicitudPendienteId: s._id,
    contractIndex: -1,
    userName: s.nombre,
    userEmail: s.email,
    cuit: s.cuit,
    sinCuit: s.sinCuit,
    clientId: s.clientId,
    clientName: s.clientName,
    projectId: s.projectId,
    projectName: s.projectName,
    centroCosto: s.centroCosto,
    nombre_contrato: s.nombreContrato,
    nombre_rol_frame: s.rolEmpresa || '',
    // El estado del Paso 1, como cualquier otro: su nombre sale del ABM.
    nombre_estado_empleado: estado,
    fecha_alta_contrato: s.desde,
    fecha_baja_contrato: s.hasta,
    fecha_carga: s.creadaEl,
    esRenovacion: s.esRenovacion,
    solicitudComentarios: s.comentarios,
    horarioSolicitud: s.horario || '',
    solicitante: s.solicitante || null,
    // Se eligen al pedirla: el padrón los muestra antes de aprobar (15/11/2026, pedido del usuario).
    areasTurnos: s.areasTurnos || [],
    reemplazo: !!s.reemplazo,
    nombre_reemplazado: s.reemplazaA || '',
    motivo_reemplazo: s.motivoReemplazo || '',
  }) as unknown as FilaPadron;

/**
 * LAS ACCIONES DE UNA SOLICITUD PENDIENTE EN EL PADRÓN (15/11/2026, pedido del usuario): los mismos botones
 * que la columna Acciones de Solicitudes —aprobar (tilde verde), rechazar (cruz roja) y eliminar—, para
 * gestionarla desde acá. Aprobar abre «Editar y Aprobar» encima (lo dibuja `ContractsPage`); sin ese
 * proveedor el tilde lleva a Solicitudes con la persona buscada, como tocar la fila.
 */
const AccionesSolicitudPendiente: React.FC<{ r: FilaPadron; onCambio: () => void }> = ({ r, onCambio }) => {
  const aprobarEnModal = useAprobarSolicitudEnModal();
  const navigate = useNavigate();
  const id = r.solicitudPendienteId!;
  const aprobar = () => {
    if (aprobarEnModal && r.projectId) aprobarEnModal({ solicitudId: id, projectId: r.projectId, nombre: r.userName }, onCambio);
    else navigate(`/admin/solicitudes?buscar=${encodeURIComponent(r.userName)}`);
  };
  return (
    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-center gap-2">
        <div className="flex flex-col items-stretch gap-2">
          <button type="button" onClick={aprobar} className="h-8 w-8 rounded transition-colors flex items-center justify-center bg-green-100 text-green-700 hover:bg-green-200 dark:bg-green-900/30 dark:text-green-400 dark:hover:bg-green-900/50" title="Editar y aprobar" aria-label="Editar y aprobar">
            <FontAwesomeIcon icon={faCheck} className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={async () => (await rechazarSolicitudConMotivo({ _id: id, nombre: r.userName })) && onCambio()} className="h-8 w-8 rounded transition-colors flex items-center justify-center bg-red-100 text-red-700 hover:bg-red-200 dark:bg-red-900/30 dark:text-red-400 dark:hover:bg-red-900/50" title="Rechazar" aria-label="Rechazar">
            <FontAwesomeIcon icon={faXmark} className="h-3.5 w-3.5" />
          </button>
        </div>
        <button type="button" onClick={async () => (await eliminarSolicitudConfirmando({ _id: id, nombre: r.userName, estado: 'pendiente' })) && onCambio()} className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-red-50 dark:hover:bg-red-900/30 hover:text-red-600 dark:hover:text-red-400 transition-colors" title="Eliminar" aria-label="Eliminar">
          <FontAwesomeIcon icon={faTrash} className="h-4 w-4" />
        </button>
      </div>
    </td>
  );
};

/*
  LAS COLUMNAS DEL PADRÓN, PARA COMPARTIR (13/12/2026): Contratación | Todos y las bandejas de las carpetas de firma
  (Para firmar, Enviado a la firma, Firmados) muestran las mismas columnas de cada contrato —pedido del usuario: «que
  todo tenga la misma UX/UI»—. Viven acá una sola vez para que las dos tablas no se separen con el tiempo.
*/
export interface DatosParaElPadron {
  allEstados: InfoItem[];
  contratoFrames: ContratoFrameItem[];
  releases?: Release[];
  tiposContrato: ContratoItem[];
}

/** Lo que cada fila necesita calculado: el estado impositivo, la situación ante ARCA y qué documentos lleva. */
export function useDatosDelPadron(rows: FilaPadron[], { allEstados, contratoFrames, releases = [], tiposContrato }: DatosParaElPadron) {
  // La situación ante ARCA de cada fila (columna, filtro y orden «ARCA»), calculada una vez.
  // El estado impositivo del tipo de cada fila (AFIP / Servicios): filtro «Estado impositivo» y columna «ARCA».
  const impositivoDe = useMemo(() => {
    const m = new Map<FilaPadron, InfoItem | null>();
    for (const r of rows) m.set(r, estadoImpositivoDelContrato(r as unknown as Contract, contratoFrames, allEstados) || null);
    return m;
  }, [rows, contratoFrames, allEstados]);
  const situacionDe = useMemo(() => {
    const m = new Map<FilaPadron, SituacionArca>();
    // Los tipos de contrato con «Valida el CUIT» apagado (09/12/2026): esas filas no dicen «CUIT sin validar».
    const noValidan = new Set(tiposContrato.filter((t) => t.data?.validaCuit === false).map((t) => String(t._id)));
    for (const r of rows) {
      const tipo = noValidan.size ? tipoDeLaFila(r, findTemplate(r as unknown as Contract, contratoFrames)) : null;
      m.set(r, situacionArca(r, impositivoDe.get(r)?.data?.tipoImpositivo, { pendiente: !!r.solicitudPendienteId, noValidaCuit: !!tipo?._id && noValidan.has(String(tipo._id)) }));
    }
    return m;
  }, [rows, impositivoDe, tiposContrato, contratoFrames]);

  // Qué lleva cada contrato según su tipo, con el criterio de Generar Documentos: «No lleva» no es «Sin generar».
  const activeReleases = useMemo(() => releases.filter((r) => r.isActive), [releases]);
  const llevaDe = useMemo(() => {
    const releasesQueFirman = activeReleases.filter(releaseRequiereFirma);
    const m = new Map<FilaPadron, DocumentosQueLleva>();
    for (const r of rows) {
      const template = findTemplate(r as unknown as Contract, contratoFrames);
      m.set(r, { contrato: contratoRequiereFirma(template), release: releasesDeLaFila(template, releasesQueFirman, r, tiposContrato, activeReleases).length > 0, firmaAlta: contratoRequiereFirmaAlta(template) });
    }
    return m;
  }, [rows, contratoFrames, activeReleases, tiposContrato]);
  return { impositivoDe, situacionDe, llevaDe };
}

/** Los tipos de contrato del catálogo (para «Valida el CUIT» y los releases de cada tipo). */
export function useTiposDeContrato(): ContratoItem[] {
  const [tiposContrato, setTiposContrato] = useState<ContratoItem[]>([]);
  useEffect(() => {
    cachedFetch(CLAVE_CACHE_TIPOS_CONTRATO, () => contratosAPI.list())
      .then(setTiposContrato)
      .catch(() => setTiposContrato([]));
  }, []);
  return tiposContrato;
}

/** Cómo se ordena por cada encabezado del padrón (las claves de `BotonOrden` en `EncabezadosDelPadron`). */
export const accesoresDelPadron = (situacionDe: Map<FilaPadron, SituacionArca>) => ({
  fechaCarga: (r: FilaPadron) => r.fecha_carga || '',
  altaBaja: (r: FilaPadron) => fechaISO(r.fecha_alta_contrato),
  usuario: (r: FilaPadron) => r.userName,
  cuit: (r: FilaPadron) => r.cuit,
  cliente: (r: FilaPadron) => r.clientName,
  proyecto: (r: FilaPadron) => r.projectName,
  tipoContrato: (r: FilaPadron) => r.nombre_contrato,
  rolEmpresa: (r: FilaPadron) => r.nombre_rol_frame || '',
  arca: (r: FilaPadron) => ORDEN_GRUPO_ARCA[situacionDe.get(r)?.grupo || 'no_corresponde'],
  reemplazo: (r: FilaPadron) => (r.reemplazo ? 0 : 1),
  reemplazaA: (r: FilaPadron) => reemplazaA(r),
  motivoReemplazo: (r: FilaPadron) => (r.reemplazo && r.motivo_reemplazo) || '',
});

/** Los encabezados de las columnas del padrón, de «Colaborador» a «Fecha Solicitud» (sin Acciones). */
export const EncabezadosDelPadron: React.FC<{
  th: string;
  ordenProps: { orden: Orden | null; onAlternar: (columna: string) => void };
  izquierda?: string;
  /** «Documentos» detrás de «Contrato» (las bandejas de firma, 13/12/2026, pedido del usuario), no después de ARCA. */
  documentosAdelante?: boolean;
}> = ({ th, ordenProps, izquierda = 'left-0', documentosAdelante = false }) => (
  <>
      <th className={`${th} sticky ${izquierda} z-[15] ${ANCHO_COLABORADOR} ${FIRMA_FIN_DE_FIJAS}`}>
        <BotonOrden columna="usuario" {...ordenProps}>Colaborador</BotonOrden>
      </th>
      <th className={th}>
        <BotonOrden columna="altaBaja" {...ordenProps}>Alta / Baja</BotonOrden>
      </th>
      <th className={`${th} ${ANCHO_TIPO_CONTRATO}`}>
        {/* «Contrato», como en Trámite impositivo (08/11/2026). */}
        <BotonOrden columna="tipoContrato" {...ordenProps}>Contrato</BotonOrden>
      </th>
      {/* «Rol empresa» (16/12/2026, pedido del usuario): el rol del contrato; en una solicitud, los pedidos. */}
      <th className={th}>
        <BotonOrden columna="rolEmpresa" {...ordenProps}>Rol empresa</BotonOrden>
      </th>
      {documentosAdelante && <th className={th}>Documentos</th>}
      {/* «Horario» y «Solicitó», después de «Contrato» como en Solicitudes (11/11/2026, pedido del usuario). */}
      <th className={th}>Horario</th>
      <th className={th}>Área / Turno</th>
      {/* TRES COLUMNAS (11/12/2026, pedido del usuario): en las otras bandejas es una sola, «Reemplazo». */}
      <th className={th} title="Si la persona entra en reemplazo de otra">
        <BotonOrden columna="reemplazo" {...ordenProps} title="Ordenar por reemplazo">Reemplazo</BotonOrden>
      </th>
      <th className={th} title="La persona a la que reemplaza">
        <BotonOrden columna="reemplazaA" {...ordenProps}>Reemplaza a</BotonOrden>
      </th>
      <th className={th} title="El motivo del reemplazo">
        <BotonOrden columna="motivoReemplazo" {...ordenProps}>Motivo</BotonOrden>
      </th>
      <th className={th} title="Quién cargó la solicitud que originó el contrato">Solicitó</th>
      {/* Sin columna «Estado» (08/11/2026): el estado del contrato va arriba de Alta / Baja. El trámite (ARCA / Servicios), arriba del tipo. */}
      {/* «ARCA» y «Documentos» (09/11/2026): qué está dado de alta y con qué se prueba; el contrato y el release generados. */}
      <th className={th} title="ARCA: el alta presentada y su constancia. Servicios: el JSON del Padrón que confirma el CUIT.">
        <BotonOrden columna="arca" {...ordenProps} title="Ordenar por la situación en ARCA (primero lo que falta)">ARCA</BotonOrden>
      </th>
      {!documentosAdelante && <th className={th}>Documentos</th>}
      <th className={th}>
        <BotonOrden columna="cuit" {...ordenProps}>CUIT</BotonOrden>
      </th>
      <th className={th}>
        <BotonOrden columna="cliente" {...ordenProps}>Cliente</BotonOrden>
      </th>
      <th className={th}>
        <BotonOrden columna="proyecto" {...ordenProps}>Proyecto</BotonOrden>
      </th>
      <th className={th}>
        <BotonOrden columna="fechaCarga" {...ordenProps}>Fecha Solicitud</BotonOrden>
      </th>
  </>
);

/**
 * Las celdas de una fila del padrón, de «Colaborador» a «Fecha Solicitud» (sin Acciones). `documentos` reemplaza
 * el contenido de la columna «Documentos» (las bandejas de firma muestran ahí el archivo de la carpeta).
 */
export const CeldasDelPadron: React.FC<{
  r: FilaPadron;
  pendiente: boolean;
  vigente: boolean;
  contratoFrames: ContratoFrameItem[];
  allEstados: InfoItem[];
  situacion?: SituacionArca;
  lleva?: DocumentosQueLleva;
  onCambio: () => void;
  documentos?: React.ReactNode;
  /** Dónde se fija «Colaborador» al scrollear a lo ancho: más a la derecha si la tabla tiene una columna de casillas. */
  izquierda?: string;
  /** «Documentos» detrás de «Contrato» (ver `EncabezadosDelPadron`). */
  documentosAdelante?: boolean;
}> = ({ r, pendiente, vigente, contratoFrames, allEstados, situacion, lleva, onCambio, documentos, izquierda = 'left-0', documentosAdelante = false }) => {
  const celdaDocumentos = <td className="px-4 py-3">{documentos ?? <CeldaDocumentosGenerados r={r} lleva={lleva} esSolicitud={pendiente} />}</td>;
  return (
  <>
      <td className={`sticky ${izquierda} z-[5] px-4 py-3 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-[#1c2634] ${ANCHO_COLABORADOR} ${FIRMA_FIN_DE_FIJAS}`}>
        <CeldaColaborador r={r} />
      </td>
      <td className="px-4 py-3 text-sm text-gray-500 whitespace-nowrap">
        <div className="flex flex-col gap-1">
          {/* EL ESTADO ARRIBA DE LAS FECHAS, como la solicitud en Trámite impositivo (08/11/2026, pedido del
              usuario): era una columna aparte. La vigencia, a su lado. */}
          <div className="flex items-center gap-1.5">
            {r.nombre_estado_empleado && <EstadoBadge name={r.nombre_estado_empleado} className="text-[10px] whitespace-nowrap" />}
            {!pendiente && <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] uppercase font-bold w-fit ${vigente ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'}`}>{vigente ? 'VIGENTE' : 'NO VIGENTE'}</span>}
          </div>
          <div className="flex flex-col gap-0.5 text-xs">
            <span>
              <span className="text-gray-400">Alta:</span> {formatDate(r.fecha_alta_contrato)}
            </span>
            <span>
              <span className="text-gray-400">Baja:</span> {r.fecha_baja_contrato ? formatDate(r.fecha_baja_contrato) : '—'}
            </span>
          </div>
        </div>
      </td>
      <td className={`px-4 py-3 text-sm text-gray-700 dark:text-gray-300 whitespace-nowrap ${ANCHO_TIPO_CONTRATO}`}>
        <div className="flex flex-col items-start gap-1 min-w-0">
          <BadgeTramiteDelTipo record={r} contratoFrames={contratoFrames} allEstados={allEstados} />
          <span className="block max-w-full truncate" title={r.nombre_contrato || undefined}>{r.nombre_contrato || "—"}</span>
        </div>
      </td>
      <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300 whitespace-nowrap">{r.nombre_rol_frame || <span className="text-gray-400">—</span>}</td>
      {documentosAdelante && celdaDocumentos}
      <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400 whitespace-nowrap">{r.hora_inicio && r.hora_fin ? `${r.hora_inicio} - ${r.hora_fin}` : r.horarioSolicitud || '-'}</td>
      <td className="px-4 py-3">
        <CeldaAreaTurno filas={r.areasTurnos} />
      </td>
      <td className="px-4 py-3 text-sm">
        {r.reemplazo ? <span className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">Sí</span> : <span className="text-gray-400 dark:text-gray-500">No</span>}
      </td>
      <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300 whitespace-nowrap">{reemplazaA(r) || <span className="text-gray-400">{r.reemplazo ? 'Sin dato' : '—'}</span>}</td>
      <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300 whitespace-nowrap">{(r.reemplazo && r.motivo_reemplazo) || <span className="text-gray-400">{r.reemplazo ? 'Sin motivo' : '—'}</span>}</td>
      <td className="px-4 py-3">
        <CeldaSolicito solicitante={r.solicitante} />
      </td>
      <td className="px-4 py-3">
        {situacion && (
          <CeldaArca
            r={r}
            s={situacion}
            lleva={lleva}
            /*
              UN SERVICIOS SIN EL CUIT VALIDADO SE VALIDA DESDE ACÁ (14/11/2026, pedido del usuario). Desde hoy
              los contratos nuevos no llegan a Contratos sin validar, pero los que ya llegaron (nacían
              contratados) no tienen otra pantalla donde hacerlo. Es el mismo botón de Constancia de CUIT.
            */
            accion={
              !pendiente && situacion.grupo === 'servicios_sin_validar' ? (
                <span className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                  <BotonValidarCuit row={r} onConsultado={() => onCambio()} compacto />
                </span>
              ) : undefined
            }
          />
        )}
      </td>
      {!documentosAdelante && celdaDocumentos}
      <td className="px-4 py-3 text-xs text-gray-600 dark:text-gray-400 whitespace-nowrap font-mono">{cuitDisplay(r.cuit, r.sinCuit)}</td>
      <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300 whitespace-nowrap">{r.clientName || '—'}</td>
      {/* El centro de costo ADELANTE del nombre, con el badge violeta, como en Trámite impositivo (08/11/2026). */}
      <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300 whitespace-nowrap">
        <span className="inline-flex items-center gap-1.5">
          <BadgeCentroCosto codigo={r.centroCosto} />
          {r.projectName || '—'}
        </span>
      </td>
      <td className="px-4 py-3 text-sm text-gray-500 dark:text-gray-400 whitespace-nowrap">
        <FechaHoraCelda valor={r.fecha_carga} vacio={<span className="text-gray-300 dark:text-gray-600" title="Contrato sin fecha de carga">—</span>} />
      </td>
  </>
  );
};

/** La fila del padrón que tiene contrato atrás (no una solicitud sin aprobar). */
export type { FilaPadron };

/** Los contratos del padrón, del mismo caché que Contratación | Todos (sin las solicitudes pendientes). */
export const traerContratosDelPadron = (): Promise<FilaPadron[]> =>
  cachedFetch(claveCacheContratados(), () => usersAPI.listContractsOverview({ limit: 10000, origen: 'sistema', todosLosContratos: true })).then((res) => res.rows as FilaPadron[]);
export const invalidarContratosDelPadron = () => invalidateRefCache(CONTRACTS_OVERVIEW_CACHE);

/**
 * La bandeja «Contratos» (antes el paso «Contratados»): EL PADRÓN. Desde el 11/11/2026 reemplaza también al
 * viejo listado «Contratos», que mostraba estos mismos contratos (sólo el que rige de cada persona): por eso
 * suma sus filtros —estado de usuarios, novedades, reemplazo— y acepta el proyecto con el que se llega.
 * Desde el 05/11/2026 (pedido del usuario) lista todos los contratos de
 * WeProdu (Solicitudes o «Agregar miembro») en CUALQUIER estado, una fila por contrato, y las solicitudes
 * pendientes, que todavía no tienen contrato: se ven desde que se envían. Antes eran sólo los que habían
 * llegado al estado final. Sin la ventana de 90 días de las bandejas. Lo último creado arriba.
 */
export const ContractBulkContratadosTab: React.FC<{
  allEstados: InfoItem[];
  contratoFrames: ContratoFrameItem[];
  /** Los releases, para saber si el tipo de cada contrato lleva release (columna «Documentos»). */
  releases?: Release[];
  onCount?: (cantidad: number) => void;
  /** `?projectId=…`: se abre filtrado por ese proyecto. */
  initialProjectId?: string;
}> = ({ allEstados, contratoFrames, releases = [], onCount, initialProjectId = '' }) => {
  // Tocar la fila abre el resumen del contrato (en Contratos; fuera de ahí no hay proveedor y no hace nada).
  const verContrato = useVerContratoEnModal();
  const navigate = useNavigate();
  const [rows, setRows] = useState<FilaPadron[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterClientId, setFilterClientId] = useState('');
  /*
    VARIOS PROYECTOS A LA VEZ (11/12/2026, pedido del usuario). Se filtran acá y no en el pedido: con el
    proyecto en el pedido llegaban sólo sus filas, y la lista de proyectos para sumar otro quedaba con uno solo.
  */
  const [filterProjectIds, setFilterProjectIds] = useState<string[]>(initialProjectId ? [initialProjectId] : []);
  const [filterTipoContrato, setFilterTipoContrato] = useState<string[]>([]);
  const [filterVigencia, setFilterVigencia] = useState('');
  const [filterEstado, setFilterEstado] = useState<string[]>([]);
  // Los del listado «Contratos» que el padrón no tenía (11/11/2026): son de la persona o del contrato.
  const [filterUserStatus, setFilterUserStatus] = useState('');
  const [filterRolMobile, setFilterRolMobile] = useState('');
  const [filterReemplazo, setFilterReemplazo] = useState('');
  const [filterArca, setFilterArca] = useState('');
  const [filterFechas, setFilterFechas] = useState<Record<string, Rango>>({});
  const cambiarFecha = (clave: string, punta: keyof Rango, valor: string) => setFilterFechas((f) => ({ ...f, [clave]: { ...(f[clave] || RANGO_VACIO), [punta]: valor } }));
  const [filterImpositivo, setFilterImpositivo] = useState<string[]>([]);
  // Sólo para ordenar el filtro de Tipo de contrato como en Configuración → Contratos.
  const [tiposContrato, setTiposContrato] = useState<ContratoItem[]>([]);
  useEffect(() => {
    cachedFetch(CLAVE_CACHE_TIPOS_CONTRATO, () => contratosAPI.list())
      .then(setTiposContrato)
      .catch(() => setTiposContrato([]));
  }, []);

  /*
    LO MÁS RECIENTE PRIMERO, EL RESTO POR DETRÁS (14/11/2026: «la carga de contratos está muy lenta»).
    El padrón baja TODOS los contratos de una vez —522 filas enteras, casi 2 MB medidos— porque los filtros,
    el orden y los contadores se resuelven acá, sobre la lista completa. Eso no cambia; lo que cambia es que
    ya no hay que esperarlo para ver algo: al entrar se piden aparte los `PRIMEROS_DEL_PADRON` contratos más
    recientes (el orden por defecto, un pedido diez veces más chico) y se muestran apenas llegan, con las
    solicitudes pendientes arriba. Cuando llega la lista completa los reemplaza. Mientras tanto se avisa:
    hasta entonces los filtros y el orden miran sólo esas filas.

    Sólo al entrar (o al cambiar de cliente/proyecto). «Volver a leer» y las recargas después de una acción
    esperan la lista completa como siempre: mostrar un rato una lista recortada sacaría de la vista la fila
    que se acaba de tocar. Si la lista completa ya está en el caché, llega en el momento y lo parcial ni se pide.
  */
  const [completando, setCompletando] = useState(false);
  /*
    LA LISTA COMPLETA NO LLEGÓ (17/12/2026, «si son 2327 sólo muestra dos páginas»): quedaban a la vista los primeros 50
    sin ningún aviso, y la paginación decía «2 / 2». Ahora se dice y se puede volver a pedir.
  */
  const [faltaElResto, setFaltaElResto] = useState(false);
  const turnoDeCarga = useRef(0);
  const load = useCallback((force = false) => {
    if (force) invalidateRefCache(CONTRACTS_OVERVIEW_CACHE);
    const turno = ++turnoDeCarga.current;
    const vigente = () => turno === turnoDeCarga.current;
    setLoading(true);
    setCompletando(false);
    setFaltaElResto(false);
    const ambitoPedido = { clientId: filterClientId || undefined, };
    const base = { origen: 'sistema' as const, todosLosContratos: true, ...ambitoPedido };
    const estadoSolicitud = allEstados.find((e) => e.data?.esSolicitud)?.name || 'Solicitud pendiente';
    const armar = (contratos: ContractOverviewRow[], pendientes: SolicitudPendienteDeContrato[]): FilaPadron[] => [...contratos, ...pendientes.map((s) => filaDeSolicitud(s, estadoSolicitud))];
    const pendientesP = cachedFetch(`${claveCacheContratados(filterClientId)}:pendientes`, () => usersAPI.listSolicitudesPendientes(ambitoPedido));
    const todoP = cachedFetch(claveCacheContratados(filterClientId), () => usersAPI.listContractsOverview({ limit: 10000, ...base }));
    let llegoTodo = false;
    if (!force) {
      // En el próximo turno del reloj: si la lista completa estaba en el caché, para entonces ya llegó.
      setTimeout(() => {
        if (llegoTodo || !vigente()) return;
        // Por el caché, como la lista completa: esta carga se dispara más de una vez al entrar (llegan los estados, los filtros) y así comparten un solo pedido.
        Promise.all([cachedFetch(`${claveCacheContratados(filterClientId)}:primeros`, () => usersAPI.listContractsOverview({ page: 1, limit: PRIMEROS_DEL_PADRON, sort: 'fechaCarga', dir: 'desc', ...base })), pendientesP])
          .then(([primeros, pendientes]) => {
            if (llegoTodo || !vigente()) return;
            setRows(armar(primeros.rows, pendientes));
            setLoading(false);
            // El número del menú («Listado (2327)») no espera la lista completa: el server ya dijo cuántos son (17/12/2026).
            if (!filterClientId) onCount?.(primeros.total + pendientes.length);
            // Si entraron todos en el primer pedido no hay «resto» que esperar a la vista.
            setCompletando(primeros.total > primeros.rows.length);
          })
          .catch(() => {
            /* Si falla, se sigue esperando la lista completa como antes. */
          });
      }, 0);
    }
    return Promise.all([todoP, pendientesP])
      .then(([res, pendientes]) => {
        llegoTodo = true;
        if (!vigente()) return;
        const filas = armar(res.rows, pendientes);
        setRows(filas);
        if (!filterClientId) onCount?.(filas.length);
      })
      .catch(() => {
        llegoTodo = true;
        if (vigente()) setFaltaElResto(true);
      })
      .finally(() => {
        if (!vigente()) return;
        setLoading(false);
        setCompletando(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterClientId, allEstados]);

  useEffect(() => {
    load();
  }, [load]);

  const { impositivoDe, situacionDe, llevaDe } = useDatosDelPadron(rows, { allEstados, contratoFrames, releases, tiposContrato });
  // Los estados impositivos del ABM, en su orden (09/11/2026, pedido del usuario: filtrar por AFIP o Servicios).
  const impositivoOptions = useMemo(() => allEstados.filter((e) => e.data?.esImpositivo).map((e) => ({ value: e.name, label: e.name, nombre: e.name })), [allEstados]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fechasPuestas = FECHAS_DEL_PADRON.filter((f) => hayRango(filterFechas[f.clave]));
    const proyectos = new Set(filterProjectIds);
    return rows.filter((r) => {
      if (proyectos.size > 0 && !proyectos.has(r.projectId)) return false;
      if (!fechasPuestas.every((f) => enRango(diaDe(f.valor(r)), filterFechas[f.clave]))) return false;
      // Una solicitud todavía no es un contrato: ni vigente ni no vigente, ni tiene usuario activo o roles.
      if ((filterVigencia || filterUserStatus || filterRolMobile) && r.solicitudPendienteId) return false;
      if (filterArca && situacionDe.get(r)?.grupo !== filterArca) return false;
      if (filterImpositivo.length > 0 && !filterImpositivo.includes(impositivoDe.get(r)?.name || '')) return false;
      if (!pasaFiltrosDeContrato(r, { usuarios: filterUserStatus, vigencia: filterVigencia, novedades: filterRolMobile, tipoContrato: filterTipoContrato, estadoContrato: filterEstado, reemplazo: filterReemplazo })) return false;
      // Las palabras en cualquier orden y repartidas entre los campos, sin acentos (16/12/2026, pedido del usuario): «puelles sofia», «sofia ln+».
      if (q && !fuzzyMatch([r.userName, r.userEmail, r.clientName, r.projectName, r.nombre_contrato, r.nombre_rol_frame, r.cuit, String(r.cuit || '').replace(/\D/g, '')].filter(Boolean).join(' '), q)) return false;
      return true;
    });
  }, [rows, search, filterVigencia, filterUserStatus, filterRolMobile, filterReemplazo, filterTipoContrato, filterEstado, filterArca, filterFechas, filterProjectIds, situacionDe, filterImpositivo, impositivoDe]);

  const clientOptions = useMemo(() => {
    const m = new Map<string, string>();
    rows.forEach((r) => r.clientId && m.set(r.clientId, r.clientName || r.clientId));
    return [...m].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [rows]);
  const projectOptions = useMemo(() => {
    const m = new Map<string, string>();
    rows.filter((r) => !filterClientId || r.clientId === filterClientId).forEach((r) => r.projectId && m.set(r.projectId, r.projectName || r.projectId));
    return [...m].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [rows, filterClientId]);
  // Al cambiar de cliente quedan elegidos sólo los proyectos de ese cliente.
  const cambiarCliente = (clientId: string) => {
    setFilterClientId(clientId);
    if (clientId) setFilterProjectIds((ids) => ids.filter((id) => rows.some((r) => r.projectId === id && r.clientId === clientId)));
  };
  const tipoContratoOptions = useMemo(() => opcionesDeTipoContrato(rows, tiposContrato), [rows, tiposContrato]);
  const estadoOptions = useMemo(() => opcionesDeEstadoContrato(rows, allEstados), [rows, allEstados]);

  const { ordenados, orden, setOrden, alternar } = useOrdenTabla(
    filtered,
    accesoresDelPadron(situacionDe),
    // Lo último creado arriba (pedido del 28/10/2026).
    { columna: 'fechaCarga', direccion: 'desc' },
  );
  const ordenProps = { orden, onAlternar: alternar };
  /*
    LAS SOLICITUDES SIN APROBAR, ARRIBA DE TODO con «lo último creado arriba» (05/11/2026: «no veo las
    solicitudes»). Mezcladas por fecha quedaban debajo de cada contrato creado después, fuera de la vista.
    Con cualquier otro orden elegido manda ese orden.
  */
  const filasEnOrden = useMemo(() => {
    if (orden?.columna !== 'fechaCarga' || orden.direccion !== 'desc') return ordenados;
    return [...ordenados.filter((r) => r.solicitudPendienteId), ...ordenados.filter((r) => !r.solicitudPendienteId)];
  }, [ordenados, orden]);
  const pag = usePaginado(filasEnOrden, undefined, completando);
  const rowKey = (r: ContractOverviewRow) => `${r._id}-${r.contractIndex}`;
  const th = 'px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900';

  // Buscador y filtros fijos debajo del encabezado; la tabla pega el suyo debajo de ellos (ver `BarraFija`).
  const barra = useBarraFija();
  return (
    <div className="space-y-4" style={barra.raiz}>
      <div ref={barra.ref} className={`flex flex-col lg:flex-row gap-3 lg:items-start justify-between ${CLASE_BARRA_FIJA}`}>
        <div className="flex-1 w-full">
          <SearchAndFilters
            searchTerm={search}
            onSearchChange={setSearch}
            searchPlaceholder="Buscar por colaborador, CUIT, proyecto o contrato..."
            radioFilters={[
              filtroOrdenContratos(orden, setOrden, 'altaBaja'),
              { label: 'Estado de usuarios', value: filterUserStatus, onChange: setFilterUserStatus, options: OPCIONES_ESTADO_USUARIOS },
              { label: 'Contratos', value: filterVigencia, onChange: setFilterVigencia, options: OPCIONES_VIGENCIA },
              // Qué está dado de alta en ARCA y qué no (09/11/2026, pedido del usuario).
              { label: 'ARCA', value: filterArca, onChange: setFilterArca, options: OPCIONES_FILTRO_ARCA },
            ]}
            dateFilters={FECHAS_DEL_PADRON.map((f) => ({
              label: f.label,
              startDate: filterFechas[f.clave]?.desde || '',
              endDate: filterFechas[f.clave]?.hasta || '',
              onStartDateChange: (v: string) => cambiarFecha(f.clave, 'desde', v),
              onEndDateChange: (v: string) => cambiarFecha(f.clave, 'hasta', v),
            }))}
            // Tipo de contrato y estado: varios a la vez, en el modal de casillas (07/11/2026, pedido del usuario).
            multiSelectFilters={[
              { label: 'Proyecto', values: filterProjectIds, onChange: setFilterProjectIds, placeholder: 'Todos los proyectos', options: projectOptions },
              { label: 'Tipo de contrato', values: filterTipoContrato, onChange: setFilterTipoContrato, placeholder: 'Todos los tipos', options: tipoContratoOptions },
              { label: 'Estado', values: filterEstado, onChange: setFilterEstado, placeholder: 'Todos los estados', options: estadoOptions, renderOption: renderOpcionEstado },
              { label: 'Estado impositivo', values: filterImpositivo, onChange: setFilterImpositivo, placeholder: 'Todos (AFIP y Servicios)', options: impositivoOptions, renderOption: renderOpcionEstado },
            ]}
            selectFilters={[
              { label: 'Cliente', value: filterClientId, onChange: cambiarCliente, placeholder: 'Todos los clientes', options: clientOptions },
              { label: 'Novedades', value: filterRolMobile, onChange: setFilterRolMobile, placeholder: 'Todos', options: MOBILE_ROLE_OPTIONS },
              { label: 'Reemplazo', value: filterReemplazo, onChange: setFilterReemplazo, placeholder: 'Con y sin reemplazo', options: OPCIONES_REEMPLAZO },
            ]}
          />
        </div>
        <button type="button" onClick={() => load(true)} title="Volver a leer" className="inline-flex items-center justify-center h-10 w-10 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800 shrink-0">
          <FontAwesomeIcon icon={faRotateRight} className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <LoadingSpinner message="Cargando contratos..." />
        </div>
      ) : filtered.length === 0 ? (
        completando ? (
          <div className="flex items-center justify-center py-20">
            <LoadingSpinner message="Buscando en el resto de los contratos..." />
          </div>
        ) : (
          <EmptyState icon={faUser} title="Sin contratos" description={rows.length === 0 ? 'Todavía no hay contratos ni solicitudes pendientes.' : 'No hay resultados con los filtros aplicados.'} />
        )
      ) : (
        <>
        {faltaElResto && (
          <p className="flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900 dark:bg-red-900/20 dark:text-red-300">
            No se pudo cargar la lista completa: se ven sólo los contratos más recientes, y los filtros, el orden y las cantidades miran sólo estas filas.
            <button type="button" onClick={() => void load(true)} className="rounded-md border border-red-300 px-2 py-0.5 font-bold hover:bg-red-100 dark:border-red-800 dark:hover:bg-red-900/40">
              Volver a intentar
            </button>
          </p>
        )}
        {completando && (
          <p className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800 dark:border-blue-900 dark:bg-blue-900/20 dark:text-blue-300">
            <FontAwesomeIcon icon={faSpinner} spin className="h-3.5 w-3.5" />
            Se ven los contratos más recientes. Cargando el resto: hasta que termine, los filtros, el orden y las cantidades miran sólo estas filas.
          </p>
        )}
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700 shadow-sm overflow-clip">
          <TablaConEncabezadoFijo todasLasFilas={pag.todas} tabla="w-full text-left border-separate border-spacing-0 min-w-[2500px]">
            <thead className="bg-gray-50 dark:bg-gray-900 shadow-sm">
              <tr>
                {/*
                  EL MISMO ORDEN QUE EN CONTRATOS (08/11/2026, pedido del usuario): «Colaborador» primera y fija a
                  la izquierda al scrollear a lo ancho; «Fecha Solicitud», la última antes de las acciones.
                  Colaborador y Tipo de Contrato con ANCHO FIJO y texto cortado con «…» (07/11/2026).
                */}
                <EncabezadosDelPadron th={th} ordenProps={ordenProps} />
                <ContractActionsHeader />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {pag.enTabla.map((r) => {
                const vigente = isContractVigente(r.fecha_alta_contrato, r.fecha_baja_contrato, r.estadoContrato);
                const pendiente = !!r.solicitudPendienteId;
                // La solicitud todavía no tiene contrato que abrir: lleva a Solicitudes, ya buscada.
                const alTocar = (e: React.MouseEvent<HTMLElement>) => {
                  if (!esClicDeLaFila(e)) return;
                  if (pendiente) navigate(`/admin/solicitudes?buscar=${encodeURIComponent(r.userName)}`);
                  else verContrato?.(r, () => load(true));
                };
                return (
                  <tr key={rowKey(r)} onClick={alTocar} title={pendiente ? 'Solicitud sin aprobar: todavía no tiene contrato. Tocá para abrirla en Solicitudes.' : undefined} className={`group hover:bg-gray-50 dark:hover:bg-gray-900/20 ${verContrato || pendiente ? 'cursor-pointer' : ''}`}>
                    <CeldasDelPadron r={r} pendiente={pendiente} vigente={vigente} contratoFrames={contratoFrames} allEstados={allEstados} situacion={situacionDe.get(r)} lleva={llevaDe.get(r)} onCambio={() => load(true)} />
                    {pendiente ? <AccionesSolicitudPendiente r={r} onCambio={() => load(true)} /> : <ContractActionsCell record={r} onDeleted={() => load(true)} />}
                  </tr>
                );
              })}
            </tbody>
          </TablaConEncabezadoFijo>
          <Paginador pagina={pag.pagina} totalPaginas={pag.totalPaginas} total={pag.total} desde={pag.desde} mostrados={pag.visibles.length} onPagina={pag.setPagina} />
        </div>
        </>
      )}
    </div>
  );
};
