import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SearchAndFilters } from '../ui/SearchAndFilters';
import { LoadingSpinner } from '../ui/LoadingSpinner';
import { EmptyState } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';
import { InfoModal } from '../ui/InfoModal';
import { sweetAlert } from '../../utils/sweetAlert';
import { BloqueEstado } from '../ui/BloqueEstado';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faEdit, faTrash, faCopy, faFileContract, faGrip, faTable, faFileInvoiceDollar, faInfinity, faFileSignature, faCircleInfo, faFilePdf, faArrowUpRightFromSquare, faTriangleExclamation, faUserShield, faRocket, faIdCard } from '@fortawesome/free-solid-svg-icons';
import { contratosAPI, ContratoItem } from '../../api/contratos';
import { contratoFrameAPI, ContratoFrameItem, contratosDePlantilla, plantillaEsDeContrato } from '../../api/contratosFrame';
import { releasesAPI, Release } from '../../api/release';
import { BadgeCustom } from '../contratacion/PlantillaCustom';
import { infoAPI, InfoItem } from '../../api/info';
import { createSimpleCatalogApi, SimpleCatalogItem } from '../../api/simpleCatalog';
import { formasPagoAPI, FormaPagoItem } from '../../api/formasPago';
import { CODIGO_POR_DEFECTO, formaActiva, formasDelTipo, normalizarFormasDelTipo, ordenarFormas } from '@compartido/formasPago';
import { esEstadoDeFirma, tipoEnviaAFirmar } from '@compartido/estadosFirma';
import { SelectorCodigoArca } from '../arca/SelectorCodigoArca';
import { MODALIDADES_OFRECIDAS } from './afipCompleteness';
import { EstadoBadge, EstadoSecundarioBadge } from '../EstadoSelect';
import { estadoImpositivoElegido, estadoGeneraAltaTemprana, estadoPideConstanciaCuit, conImpositivoGarantizado } from './altaTemprana';
import { usePuedeAbrir } from '../../hooks/usePuedeAbrir';
import { faGripVertical, faCheck, faMultiply } from '@fortawesome/free-solid-svg-icons';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { modalidadesLiqOfrecidas } from '@compartido/arca/retribucionPactada';
import { TablaConEncabezadoFijo } from '../ui/TablaConEncabezadoFijo';

// Nomencladores de ARCA de los que salen los tres códigos. Se leen enteros (153 / 293 / 8 / 2): son
// chicos y se cargan una vez al abrir la pestaña.
const modalidadesContratoApi = createSimpleCatalogApi('/arca/modalidades-contratacion');
const tiposServicioApi = createSimpleCatalogApi('/arca/tipos-servicio');
const modalidadesLiqApi = createSimpleCatalogApi('/arca/modalidades-liquidacion');
const gruposTipoServicioApi = createSimpleCatalogApi('/arca/grupos-tipo-servicio');

/** Los códigos van con ceros a la izquierda: es lo que espera el TXT. */
const padN = (n: number) => (raw: string): string => {
  const d = String(raw || '').replace(/\D/g, '');
  return d ? d.padStart(n, '0').slice(-n) : '';
};
const pad3 = padN(3);
const pad1 = padN(1);

const normalizar = (s: string): string =>
  (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

interface FormState {
  name: string;
  /** En qué casos se usa este tipo de contrato (ayudamemoria para quien lo elige). */
  descripcion: string;
  /** Cambio de franco: todos los importes del contrato en cero. */
  importesEnCero: boolean;
  /** Formas de pago del tipo (`FormaPago._id`): una o varias. Por defecto, Transferencia bancaria. */
  formasPagoIds: string[];
  cantidadJornadas: string;
  multiplicadorDiario: string;
  /** Límites de la jornada: vacío = sin límite. */
  horasPorJornada: string;
  diasPorSemana: string;
  esTiempoIndeterminado: boolean;
  modoFechas: 'periodo' | 'dias';
  requiereFirma: boolean;
  requiereFirmaRelease: boolean;
  requiereFirmaAlta: boolean;
  /** «Valida el CUIT en ARCA antes de Contratos»: sólo se muestra con un estado de constancia de CUIT. */
  validaCuit: boolean;
  /** «Es franco trabajado» (16/12/2026): el día de este contrato es un franco y genera compensatorio. */
  esFrancoTrabajado: boolean;
  /** «Se suma a un contrato vigente» (16/12/2026): agregado al contrato que ya tiene; sin firmas ni alta propia. */
  seSumaAVigente: boolean;
  isActive: boolean;
  /** Estados (no globales) que van a quedar vinculados a TODAS las Plantillas de este Contrato. */
  estadoIds: string[];
  /** Códigos ARCA para el TXT de Alta masiva (específicos de convenio/modalidad de este contrato). */
  afipModalidadContrato: string;
  afipTipoServicio: string;
  afipModalidadLiquidacion: string;
  generaAlta: boolean;
}

const FORM_VACIO: FormState = { name: '', descripcion: '', importesEnCero: false, formasPagoIds: [], cantidadJornadas: '', multiplicadorDiario: '', horasPorJornada: '', diasPorSemana: '', esTiempoIndeterminado: false, modoFechas: 'periodo', requiereFirma: true, requiereFirmaRelease: true, requiereFirmaAlta: true, validaCuit: true, esFrancoTrabajado: false, seSumaAVigente: false, isActive: true, estadoIds: [], afipModalidadContrato: '', afipTipoServicio: '', afipModalidadLiquidacion: '', generaAlta: true };

const BadgeTiempoIndeterminado: React.FC = () => (
  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 border border-blue-100 dark:border-blue-800">
    <FontAwesomeIcon icon={faInfinity} className="h-2.5 w-2.5" />
    Tiempo indeterminado
  </span>
);

const BadgeFirma: React.FC<{ activo: boolean; que?: string }> = ({ activo, que = 'el contrato' }) => (
  <span
    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
      activo
        ? 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300 border-green-100 dark:border-green-800'
        : 'bg-gray-50 text-gray-500 dark:bg-gray-700/30 dark:text-gray-400 border-gray-200 dark:border-gray-700'
    }`}
  >
    <FontAwesomeIcon icon={faFileSignature} className="h-2.5 w-2.5" />
    {activo ? `Se envía a firmar ${que}` : `No se envía a firmar ${que}`}
  </span>
);

/** Sólo cuando está apagado: lo normal es validar, y un badge en cada fila diciendo lo normal no aporta. */
const BadgeFranco: React.FC = () => (
  <span className="inline-flex w-fit items-center px-1.5 py-0.5 rounded text-[10px] uppercase font-bold bg-teal-100 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300" title="Es franco trabajado: genera compensatorio si figura presente">Franco</span>
);

const BadgeAgregado: React.FC = () => (
  <span className="inline-flex w-fit items-center px-1.5 py-0.5 rounded text-[10px] uppercase font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300" title="Se suma a un contrato vigente: se liquida con él, sin firmas ni alta propia">Se suma al vigente</span>
);

const BadgeSinValidarCuit: React.FC = () => (
  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300 border-amber-100 dark:border-amber-800">
    <FontAwesomeIcon icon={faIdCard} className="h-2.5 w-2.5" />
    No valida el CUIT
  </span>
);

/**
 * Ir a «Plantillas | Contratos». UN botón, no dos.
 *
 * Las dos secciones del tab Sistema —Plantillas asignadas y Estados— dicen lo mismo cuando el
 * contrato no tiene plantilla, y cada una traía su propio enlace al mismo lugar: dos invitaciones
 * a hacer exactamente el mismo click, una debajo de la otra. Ahora el botón se dibuja una sola vez,
 * en la sección que lo origina, y la de Estados solo explica por qué está vacía.
 *
 * Botón y no enlace de texto: es la única acción de esa pantalla vacía, y un enlace embebido en un
 * párrafo de 11px no se lee como algo que se puede tocar.
 */
/*
  ASIGNAR PLANTILLAS DESDE EL CONTRATO (16/10/2026): «Plantillas | Contratos» y «Plantillas | Releases»
  con un botón «Asignar» que abre esta ventana. La asignación vive en la plantilla y en el release
  (`contratoIds`); se escribe ahí al guardar el contrato (ver `aplicarAsignaciones`).
*/
const VentanaAsignar: React.FC<{
  abierta: boolean;
  onCerrar: () => void;
  titulo: string;
  opciones: { id: string; nombre: string; nota?: string }[];
  valor: string[];
  onChange: (ids: string[]) => void;
  aviso?: React.ReactNode;
  /** Elección única (releases: un contrato lleva UNO): elegir uno reemplaza al anterior. */
  unico?: boolean;
}> = ({ abierta, onCerrar, titulo, opciones, valor, onChange, aviso, unico = false }) => {
  const [busqueda, setBusqueda] = useState('');
  const q = busqueda.trim().toLowerCase();
  const visibles = opciones.filter((o) => !q || o.nombre.toLowerCase().includes(q));
  const alternar = (id: string) => onChange(valor.includes(id) ? valor.filter((x) => x !== id) : unico ? [id] : [...valor, id]);
  return (
    <Modal isOpen={abierta} onClose={onCerrar} title={titulo} subtitle={unico ? 'Elegí el que lleva este contrato' : 'Marcá las que lleva este contrato'} size="md" zIndex={95}>
      <div className="space-y-3">
        <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar…" className="input-field w-full" autoFocus />
        {aviso}
        {visibles.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">No hay nada para elegir.</p>
        ) : (
          <ul className="max-h-[50vh] space-y-1 overflow-y-auto">
            {visibles.map((o) => (
              <li key={o.id}>
                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-2 hover:bg-gray-50 dark:hover:bg-gray-800">
                  {/* Con `unico` es un radio que se puede destildar (tocar el elegido lo quita). */}
                  <input type={unico ? 'radio' : 'checkbox'} checked={valor.includes(o.id)} onChange={() => alternar(o.id)} onClick={unico && valor.includes(o.id) ? () => alternar(o.id) : undefined} className={`mt-0.5 border-gray-300 text-violet-600 focus:ring-violet-500 ${unico ? '' : 'rounded'}`} />
                  <span className="min-w-0">
                    <span className="block text-sm text-gray-800 dark:text-gray-100">{o.nombre}</span>
                    {o.nota && <span className="block text-[11px] text-gray-500 dark:text-gray-400">{o.nota}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-end">
          <button type="button" onClick={onCerrar} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
            Listo
          </button>
        </div>
      </div>
    </Modal>
  );
};

/**
 * Chip con link a una Plantilla ("Plantillas | Contratos"): abre su editor en una pestaña nueva. Sin
 * permiso para esa pantalla queda el chip con el nombre, sin link.
 */
const PlantillaChip: React.FC<{ plantilla: ContratoFrameItem; className?: string }> = ({ plantilla, className = '' }) => {
  const puedeAbrir = usePuedeAbrir();
  const base = `inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-violet-50 dark:bg-violet-900/20 text-violet-700 dark:text-violet-400 border border-violet-100 dark:border-violet-800/50 ${className}`;
  if (!puedeAbrir('/contratos-frame')) {
    return (
      <span className={base}>
        <FontAwesomeIcon icon={faFilePdf} className="h-2.5 w-2.5" />
        {plantilla.name}
      </span>
    );
  }
  return (
    <Link to={`/contratos-frame?edit=${plantilla._id}`} target="_blank" className={`${base} hover:bg-violet-100 dark:hover:bg-violet-900/40 transition-colors`} title="Abrir la plantilla en Plantillas | Contratos">
      <FontAwesomeIcon icon={faFilePdf} className="h-2.5 w-2.5" />
      {plantilla.name}
    </Link>
  );
};

/**
 * Chip de un release («Plantillas | Releases»), en el color de la sección de releases. `general` =
 * no está asignado a ningún contrato y lo lleva este tipo porque no eligió uno propio.
 */
const ReleaseChip: React.FC<{ release: Release; general?: boolean }> = ({ release, general = false }) => {
  const puedeAbrir = usePuedeAbrir();
  const base = 'inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-50 dark:bg-sky-900/20 text-sky-700 dark:text-sky-400 border border-sky-100 dark:border-sky-800/50';
  const titulo = `${release.esCustom ? 'Release custom: va sólo en los trámites que le escriben el texto. ' : ''}${general ? 'Este tipo no tiene un release propio: lleva el general, el que va con todos los contratos sin release elegido.' : 'Release asignado a este tipo de contrato.'}`;
  const contenido = (
    <>
      <FontAwesomeIcon icon={faRocket} className="h-2.5 w-2.5" />
      {release.name}
      {general && <span className="font-normal opacity-70">· general</span>}
      {release.esCustom && <span className="font-normal opacity-70">· opcional</span>}
    </>
  );
  if (!puedeAbrir('/releases')) return <span className={base} title={titulo}>{contenido}</span>;
  return (
    <Link to="/releases" target="_blank" className={`${base} hover:bg-sky-100 dark:hover:bg-sky-900/40 transition-colors`} title={`${titulo} Abrir Plantillas | Releases.`}>
      {contenido}
    </Link>
  );
};

/** Botón de acción del footer de una tarjeta: mismo color/hover/tooltip que usa Clientes (Card.tsx, variant "default"). */
const CardFooterAction: React.FC<{ icon: typeof faEdit; title: string; onClick: () => void }> = ({ icon, title, onClick }) => (
  <div className="relative group/action flex items-center">
    <button onClick={onClick} className="p-1 rounded transition-colors hover:text-gray-800 dark:hover:text-gray-300 text-gray-600 dark:text-gray-400">
      <FontAwesomeIcon icon={icon} className="h-4 w-4" />
    </button>
    <span className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-gray-900 px-2 py-1 text-[11px] font-medium text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover/action:opacity-100 dark:bg-gray-700">
      {title}
    </span>
  </div>
);

/** Lo que la página puede pedirle a esta pestaña: el [+] de «Nuevo contrato» vive en el encabezado. */
export type ContractTypesTabHandle = { abrirCrear: () => void };

/** Una fila del modo ordenar: la manija, la posición, el nombre y si está activo. */
const FilaOrdenable: React.FC<{ contrato: ContratoItem; index: number }> = ({ contrato, index }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: contrato._id });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1, zIndex: isDragging ? 1 : 0 };
  return (
    <tr ref={setNodeRef} style={style} {...attributes} {...listeners} className="bg-blue-50/40 dark:bg-blue-900/10 cursor-grab active:cursor-grabbing">
      <td className="px-4 py-3 text-center text-blue-600 dark:text-blue-400">
        <FontAwesomeIcon icon={faGripVertical} className="h-4 w-4" />
      </td>
      <td className="px-4 py-3 text-center font-bold text-blue-600 dark:text-blue-400">{index + 1}</td>
      <td className="px-4 py-3 text-sm font-semibold text-gray-900 dark:text-gray-100">
        {contrato.name}
        {contrato.delSistema && <span className="ml-2 text-[9px] uppercase font-bold text-gray-400">sistema</span>}
      </td>
      <td className="px-4 py-3">
        <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] uppercase font-bold ${contrato.isActive === false ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400' : 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'}`}>{contrato.isActive === false ? 'Inactivo' : 'Activo'}</span>
      </td>
    </tr>
  );
};

export const ContractTypesTab = forwardRef<ContractTypesTabHandle>((_props, ref) => {
  /** El tipo que la URL pide abrir. Lo manda el modal de Datos ARCA. Ver el efecto de mas abajo. */
  const [searchParamsTipos] = useSearchParams();
  const tipoPedido = searchParamsTipos.get('tipo');
  const puedeAbrir = usePuedeAbrir();
  const [contratos, setContratos] = useState<ContratoItem[]>([]);
  const [plantillas, setPlantillas] = useState<ContratoFrameItem[]>([]);
  const [estados, setEstados] = useState<InfoItem[]>([]);
  // Configuración → Formas de pago, todas (las inactivas hacen falta para mostrar las que un tipo ya tenía).
  const [formasPago, setFormasPago] = useState<FormaPagoItem[]>([]);
  // Transferencia bancaria: la forma con la que arranca un tipo nuevo o uno que no tenía ninguna.
  const idsPorDefecto = formasPago.filter((f) => f.externalId === CODIGO_POR_DEFECTO && formaActiva(f)).map((f) => String(f._id));
  /** Los releases, para «Plantilla de Release asignada». Si no llegan, el bloque lo dice y no se toca. */
  const [releases, setReleases] = useState<Release[]>([]);
  useEffect(() => {
    releasesAPI
      .getAll()
      .then(setReleases)
      .catch(() => setReleases([]));
  }, []);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [showFirmaInfo, setShowFirmaInfo] = useState(false);
  const [showImportesInfo, setShowImportesInfo] = useState(false);
  /** Para enfocar el nombre cuando falta: sin pestañas, el error se resuelve en la misma vista. */
  const nombreRef = React.useRef<HTMLInputElement | null>(null);
  const [showTiempoIndetInfo, setShowTiempoIndetInfo] = useState(false);
  const [showModoFechasInfo, setShowModoFechasInfo] = useState(false);
  const [editando, setEditando] = useState<ContratoItem | null>(null);
  const [form, setForm] = useState<FormState>(FORM_VACIO);
  // Selección de Estados al abrir el modal: para diffear contra `form.estadoIds` al guardar.
  const [estadoIdsOriginal, setEstadoIdsOriginal] = useState<string[]>([]);
  // Plantillas de contrato y releases asignados a este contrato (y cómo estaban al abrir, para el diff).
  const [plantillasAsignadas, setPlantillasAsignadas] = useState<string[]>([]);
  const [plantillasOriginal, setPlantillasOriginal] = useState<string[]>([]);
  const [releasesAsignados, setReleasesAsignados] = useState<string[]>([]);
  const [releasesOriginal, setReleasesOriginal] = useState<string[]>([]);
  const [ventanaAsignar, setVentanaAsignar] = useState<'contratos' | 'releases' | null>(null);
  const [ventanaFormas, setVentanaFormas] = useState(false);

  // Vista tarjetas/tabla, como el resto de los ABM: la tabla solo en pantallas grandes.
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('cards');
  const [isLarge, setIsLarge] = useState(window.innerWidth >= 1024);

  useEffect(() => {
    const handleResize = () => {
      const isNowLarge = window.innerWidth >= 1024;
      setIsLarge(isNowLarge);
      if (!isNowLarge) setViewMode('cards');
    };
    if (window.innerWidth >= 1024) {
      const saved = localStorage.getItem('contratosAbmViewMode');
      if (saved === 'table' || saved === 'cards') setViewMode(saved);
    }
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (isLarge) localStorage.setItem('contratosAbmViewMode', viewMode);
  }, [viewMode, isLarge]);

  const cargar = async () => {
    try {
      setLoading(true);
      const [tiposDeContrato, listaPlantillas, listaEstados] = await Promise.all([contratosAPI.list(), contratoFrameAPI.list(), infoAPI.listEstados()]);
      setContratos(tiposDeContrato);
      setPlantillas(listaPlantillas);
      setEstados(listaEstados);
      // Aparte: sin el catálogo de formas de pago el ABM de tipos sigue funcionando (la sección queda vacía).
      formasPagoAPI
        .list()
        .then((l) => setFormasPago(ordenarFormas(l as FormaPagoItem[])))
        .catch(() => setFormasPago([]));
    } catch (e) {
      console.error('Error cargando contratos:', e);
      sweetAlert.error('Error', 'No se pudieron cargar los contratos.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cargar();
  }, []);

  /*
    ORDENAR (misma UX que Turnos y Estados): un botón «Ordenar» pasa la lista a una tabla simple que se
    arrastra con dnd-kit, y «Guardar Orden» manda `orden = posición` de TODOS los tipos de una vez. Es
    el orden en que los tipos se ofrecen en todos los selectores (el server los devuelve así). Se opera
    siempre sobre la lista completa, nunca sobre la filtrada por la búsqueda: si no, los ocultos
    quedarían con posiciones pisadas.
  */
  const [isReorderMode, setIsReorderMode] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const handleStartReorder = () => {
    setSearchTerm('');
    setIsReorderMode(true);
  };
  const handleCancelReorder = () => {
    setIsReorderMode(false);
    cargar();
  };
  const handleSaveReorder = async () => {
    try {
      await contratosAPI.reorder(contratos.map((ct, i) => ({ id: ct._id, orden: i + 1 })));
      setIsReorderMode(false);
      sweetAlert.success('Orden guardado', 'Los tipos de contrato se ofrecen en este orden en todos los selectores.');
      await cargar();
    } catch (e: any) {
      sweetAlert.error('Error', e?.response?.data?.error || 'No se pudo guardar el orden.');
      await cargar();
    }
  };
  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setContratos((items) => arrayMove(items, items.findIndex((x) => x._id === active.id), items.findIndex((x) => x._id === over.id)));
  };

  /*
   * Los nomencladores de ARCA, para los tres selectores de códigos. Van aparte de `cargar()` a
   * propósito: si ARCA está sin sembrar, la pestaña de Tipos de Contrato tiene que abrir igual. El
   * selector se encarga de decir que su catálogo está vacío y dónde se llena.
   */
  const [modalidadesContrato, setModalidadesContrato] = useState<SimpleCatalogItem[]>([]);

  /*
    ONCE DE 153. Ver `MODALIDADES_OFRECIDAS` para qué queda afuera y por qué.

    Lo ya cargado se sigue ofreciendo aunque no esté en la lista: si un tipo tiene guardada una
    modalidad que hoy no se ofrece, sacarla del desplegable la borraría al primer guardado del
    formulario, en silencio. Se acota lo que se PROPONE, no lo que se puede conservar.
  */
  const modalidadesOfrecidas = useMemo(() => {
    const permitidas = new Set(MODALIDADES_OFRECIDAS);
    const actual = pad3(form.afipModalidadContrato || '');
    return modalidadesContrato.filter((m) => permitidas.has(pad3(String(m.externalId || ''))) || (actual && pad3(String(m.externalId || '')) === actual));
  }, [modalidadesContrato, form.afipModalidadContrato]);
  const [tiposServicio, setTiposServicio] = useState<SimpleCatalogItem[]>([]);
  const [modalidadesLiq, setModalidadesLiq] = useState<SimpleCatalogItem[]>([]);
  const [gruposTipoServicio, setGruposTipoServicio] = useState<SimpleCatalogItem[]>([]);
  const [cargandoArca, setCargandoArca] = useState(true);

  useEffect(() => {
    const vacio = () => [] as SimpleCatalogItem[];
    Promise.all([modalidadesContratoApi.list().catch(vacio), tiposServicioApi.list().catch(vacio), modalidadesLiqApi.list().catch(vacio), gruposTipoServicioApi.list().catch(vacio)])
      .then(([mc, ts, ml, gts]) => {
        setModalidadesContrato(mc);
        setTiposServicio(ts);
        setModalidadesLiq(ml);
        setGruposTipoServicio(gts);
      })
      .finally(() => setCargandoArca(false));
  }, []);

  /**
   * Grupo de tipo de servicio: filtra el selector de abajo y NO se guarda.
   *
   * No es un campo del tipo de contrato — no viaja en el TXT y no aporta nada que el tipo de servicio
   * no diga ya. Al reabrir el formulario se DEDUCE del tipo de servicio guardado, que es de dónde
   * salió. Guardarlo sería inventar un dato que puede quedar contradiciendo al código.
   */
  const [grupoTipoServicio, setGrupoTipoServicio] = useState('');

  /**
   * EL VALOR DERIVADO QUE REEMPLAZÓ AL SWITCH.
   *
   * Antes esto era `form.generaAlta`, editable, y podía contradecir al estado impositivo elegido.
   * Ahora sale de una sola expresión compartida (`altaTemprana.ts`), la misma que usa el TXT.
   */
  const estadoImpositivo = useMemo(() => estadoImpositivoElegido(estados, form.estadoIds), [estados, form.estadoIds]);
  const generaAlta = estadoGeneraAltaTemprana(estadoImpositivo);
  const pideConstanciaCuit = estadoPideConstanciaCuit(estadoImpositivo);
  /** Hay algo cargado en los códigos: decide si vale la pena avisar que se conservan. */
  const hayCodigosCargados = !!(form.afipModalidadContrato || form.afipTipoServicio || form.afipModalidadLiquidacion);
  /**
   * Cuáles de los TRES códigos faltan. Vacío = se puede guardar.
   *
   * Eran cuatro: el grupo de tipo de servicio se exigía como los demás. No correspondía —el grupo no
   * se guarda en el contrato ni viaja al TXT, solo recorta la lista de tipos de servicio— así que
   * bloquear el guardado por él era pedir que se llene un filtro. Ahora vive adentro del selector de
   * Tipo de servicio, y el que importa es el tipo elegido: ese sí se guarda.
   */
  /*
    SIN PLANTILLA NO SE EXIGEN. Los estados (y con ellos el alta temprana) se vinculan a la plantilla:
    un tipo sin ninguna no muestra la sección de Estados ni este bloque, y el estado que trae el
    formulario por defecto no se guarda en ningún lado. Exigir los códigos ahí dejaba «Actualizar»
    deshabilitado por campos que no se ven. Se piden cuando se le asigne una plantilla y se edite.
  */
  const tienePlantillas = !!editando && plantillas.some((p) => plantillaEsDeContrato(p, editando._id));
  const codigosFaltantes = useMemo(() => {
    if (!generaAlta || !tienePlantillas) return [] as string[];
    const faltan: string[] = [];
    if (!form.afipModalidadContrato) faltan.push('afipModalidadContrato');
    if (!form.afipTipoServicio) faltan.push('afipTipoServicio');
    if (!form.afipModalidadLiquidacion) faltan.push('afipModalidadLiquidacion');
    return faltan;
  }, [generaAlta, tienePlantillas, form.afipModalidadContrato, form.afipTipoServicio, form.afipModalidadLiquidacion]);
  /**
   * Los errores recién se muestran después del primer intento de guardar.
   *
   * Un formulario que se abre ya en rojo culpa a la persona por no haber empezado. El botón sí
   * queda deshabilitado desde el principio: eso informa sin acusar.
   */
  const [intentoGuardar, setIntentoGuardar] = useState(false);
  /**
   * El error de UN campo, debajo de ese campo.
   *
   * Debajo del campo y no en un toast: un toast dice «faltan códigos» y deja a la persona
   * buscando cuál. Y solo después de intentar guardar, para no abrir el formulario en rojo.
   */
  const errorCodigo = (campo: string) =>
    intentoGuardar && codigosFaltantes.includes(campo) ? (
      <p className="text-[11px] text-red-600 dark:text-red-400 ml-1 mt-1 flex items-start gap-1.5">
        <FontAwesomeIcon icon={faTriangleExclamation} className="h-2.5 w-2.5 mt-0.5 shrink-0" />
        Falta este código: sin él no se puede generar el TXT del alta.
      </p>
    ) : null;
  /** Para llevar la vista al bloque cuando aparece, y para enfocar el primer campo que falta. */
  const bloqueArcaRef = React.useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (generaAlta) bloqueArcaRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [generaAlta]);

  /*
    ESTADOS DE FIRMA ↔ «ENVÍO A FIRMAR» (28/10/2026). Un estado vinculado a firma (FIRMA PENDIENTE,
    FIRMA ENVIADA…) no tiene sentido en un tipo que no manda nada a firmar: se deshabilita y, si estaba
    tildado, se destilda solo y se avisa cuáles. Volver a tildar un check de firma no los repone: se
    eligen de nuevo. Al guardar, `sincronizarEstados` los desvincula de las plantillas del tipo.
  */
  const enviaAFirmar = tipoEnviaAFirmar({ requiereFirma: form.requiereFirma, requiereFirmaRelease: form.requiereFirmaRelease, requiereFirmaAlta: form.requiereFirmaAlta, generaAlta });
  const [estadosQuitadosPorFirma, setEstadosQuitadosPorFirma] = useState<string[]>([]);
  useEffect(() => {
    if (!showModal || enviaAFirmar) {
      setEstadosQuitadosPorFirma([]);
      return;
    }
    const quitar = estados.filter((e) => esEstadoDeFirma(e) && (e.data?.contratoFrameIds || []).length > 0 && form.estadoIds.includes(e._id));
    if (quitar.length === 0) return;
    const ids = new Set(quitar.map((e) => e._id));
    setEstadosQuitadosPorFirma((prev) => [...new Set([...prev, ...quitar.map((e) => e.name)])]);
    setForm((p) => ({ ...p, estadoIds: p.estadoIds.filter((id) => !ids.has(id)) }));
  }, [showModal, enviaAFirmar, estados, form.estadoIds]);

  useEffect(() => {
    if (!showModal) return;
    const ts = tiposServicio.find((t) => pad3(String(t.externalId || '')) === pad3(form.afipTipoServicio));
    setGrupoTipoServicio(String(ts?.grupo || ''));
    // Solo al abrir el modal o al llegar el catálogo: si dependiera del tipo de servicio elegido,
    // cambiar de tipo reescribiría el grupo que el operador acaba de elegir para filtrar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showModal, tiposServicio]);

  /**
   * Sin ningún tipo de servicio clasificado, filtrar por grupo deja la lista en cero y parece que el
   * catálogo está roto. Mientras eso pase, el grupo no filtra: solo se avisa.
   */
  const hayGruposCargados = useMemo(() => tiposServicio.some((t) => String(t.grupo || '').trim()), [tiposServicio]);
  const tiposServicioFiltrados = useMemo(() => {
    if (!hayGruposCargados || !grupoTipoServicio) return tiposServicio;
    return tiposServicio.filter((t) => String(t.grupo || '') === grupoTipoServicio);
  }, [tiposServicio, grupoTipoServicio, hayGruposCargados]);

  /*
    FILTRO POR ESTADO (27/10/2026): por defecto sólo los ACTIVOS —los inactivos son tipos que ya no se
    eligen y llenaban la grilla—. Se ve como badge con X arriba, como en el resto de la plataforma;
    sacarlo muestra todos.
  */
  const [filtroActivo, setFiltroActivo] = useState<'' | 'activo' | 'inactivo'>('activo');
  const filtrados = useMemo(() => {
    const q = normalizar(searchTerm);
    return contratos.filter((c) => (!q || normalizar(c.name).includes(q)) && (!filtroActivo || (filtroActivo === 'activo') === (c.isActive !== false)));
  }, [contratos, searchTerm, filtroActivo]);

  // Cuántas Plantillas ("Plantillas | Contratos") tiene asignadas cada Contrato.
  const plantillasPorContrato = useMemo(() => {
    const conteo = new Map<string, number>();
    // Una plantilla puede ser de varios tipos (`contratoIds`): cuenta para cada uno.
    plantillas.forEach((p) => {
      for (const id of contratosDePlantilla(p)) conteo.set(id, (conteo.get(id) || 0) + 1);
    });
    return conteo;
  }, [plantillas]);

  /**
   * Estados (Configuración → Estados) que aplican a cada Contrato: los Estados no se vinculan al
   * Contrato directamente sino a sus Plantillas, así que se resuelve por ahí. Un Estado sin ningún
   * tipo de contrato marcado se ofrece para todos, así que aplica igual.
   */
  const estadosPorContrato = useMemo(() => {
    const plantillaIdsPorContrato = new Map<string, Set<string>>();
    plantillas.forEach((p) => {
      for (const contratoId of contratosDePlantilla(p)) {
        if (!plantillaIdsPorContrato.has(contratoId)) plantillaIdsPorContrato.set(contratoId, new Set());
        plantillaIdsPorContrato.get(contratoId)!.add(p._id);
      }
    });

    const mapa = new Map<string, InfoItem[]>();
    contratos.forEach((c) => {
      const misPlantillas = plantillaIdsPorContrato.get(c._id) || new Set<string>();
      const aplican = estados.filter((e) => {
        const vinculados: string[] = e.data?.contratoFrameIds || [];
        if (vinculados.length === 0) return true; // sin ninguno marcado = aplica a todos
        return vinculados.some((id) => misPlantillas.has(String(id)));
      });
      mapa.set(c._id, aplican);
    });
    return mapa;
  }, [contratos, plantillas, estados]);

  // Tipos de contrato que no tienen ningún Estado aplicable (ni propio ni global): hay que avisarlo.
  const contratosSinEstado = useMemo(() => contratos.filter((c) => (estadosPorContrato.get(c._id) || []).length === 0), [contratos, estadosPorContrato]);

  /** Plantillas ("Plantillas | Contratos") que ya tiene asignadas un Contrato (vacío si todavía no tiene ninguna). */
  const plantillasDe = (contratoId: string): ContratoFrameItem[] => plantillas.filter((p) => plantillaEsDeContrato(p, contratoId));
  /**
   * EL RELEASE QUE LLEVA UN TIPO: los activos asignados a él (`Release.contratoIds`) o, si no tiene
   * ninguno, los generales (los que no están asignados a nadie). Misma regla que el formulario.
   */
  const releasesDe = (contratoId: string): { lista: Release[]; generales: boolean } => {
    const activos = releases.filter((r) => r.isActive !== false);
    const propios = activos.filter((r) => (r.contratoIds || []).map(String).includes(contratoId));
    return propios.length > 0 ? { lista: propios, generales: false } : { lista: activos.filter((r) => !(r.contratoIds || []).length), generales: true };
  };
  /** El tipo tiene una plantilla custom: el texto de sus contratos se escribe en Firma digital. */
  const tienePlantillaCustom = (contratoId: string) => plantillasDe(contratoId).some((p) => p.esCustom);

  /**
   * Los códigos ARCA que tiene cargados un tipo de contrato, resueltos contra sus catálogos.
   *
   * Se compara con `pad3` porque el código se guarda como lo dejó el formulario ("2" o "002") y en el
   * catálogo vive con ceros a la izquierda: sin normalizar, un código perfectamente cargado aparecería
   * sin nombre. Es la misma normalización que ya usan los pickers del modal.
   *
   * Un código cargado que no resuelve a ningún nombre SE MUESTRA IGUAL, con su etiqueta: significa
   * que el catálogo no lo tiene —cambió o no se sembró— y esconderlo dejaría al TXT llevando un
   * código que en pantalla no existe.
   */
  const codigosArcaDe = (contrato: ContratoItem): Array<{ campo: string; etiqueta: string; codigo: string; nombre: string }> => {
    const buscar = (catalogo: SimpleCatalogItem[], crudo: unknown) => {
      const codigo = String(crudo ?? '').trim();
      if (!codigo) return null;
      return { codigo: pad3(codigo), nombre: catalogo.find((c) => pad3(String(c.externalId || '')) === pad3(codigo))?.name || '' };
    };
    return [
      { campo: 'modalidadContrato', etiqueta: 'Modalidad de contrato', ...buscar(modalidadesContrato, contrato.data?.afipModalidadContrato) },
      { campo: 'tipoServicio', etiqueta: 'Tipo de servicio', ...buscar(tiposServicio, contrato.data?.afipTipoServicio) },
      { campo: 'modalidadLiquidacion', etiqueta: 'Modalidad de liquidación', ...buscar(modalidadesLiq, contrato.data?.afipModalidadLiquidacion) },
    ].filter((c): c is { campo: string; etiqueta: string; codigo: string; nombre: string } => 'codigo' in c);
  };

  /** Ids de las Plantillas que ya tiene asignadas un Contrato (vacío si todavía no tiene ninguna). */
  const plantillaIdsDe = (contratoId: string): string[] => plantillasDe(contratoId).map((p) => String(p._id));

  /** Estados (no globales) que ya aplican a alguna de las Plantillas de ese Contrato. */
  const estadoIdsDe = (contratoId: string): string[] => {
    const misPlantillas = plantillaIdsDe(contratoId);
    return estados.filter((e) => (e.data?.contratoFrameIds || []).some((id: string) => misPlantillas.includes(String(id)))).map((e) => e._id);
  };

  /*
    DUPLICAR: el formulario de alta, precargado con todo lo de ese tipo y «(copia)» en el nombre.

    Es un tipo NUEVO: no se lleva sus plantillas —se le asignan desde Plantillas | Contratos— y por eso los
    estados, que se vinculan a través de las plantillas, se aplican recién al asignarle una (igual que
    a cualquier tipo nuevo). Sale activo aunque el original no lo esté: se duplica para usarlo.
  */
  const [duplicando, setDuplicando] = useState<ContratoItem | null>(null);
  const abrirDuplicar = (contrato: ContratoItem) => {
    abrirEditar(contrato);
    setEditando(null);
    setDuplicando(contrato);
    setForm((f) => ({ ...f, name: `${contrato.name} (copia)`, isActive: true }));
    setEstadoIdsOriginal([]);
    // La copia arranca sin plantillas: asignarlas a las dos sería cambiar las del contrato original.
    setPlantillasAsignadas([]);
    setPlantillasOriginal([]);
    setReleasesAsignados([]);
    setReleasesOriginal([]);
  };

  const abrirCrear = () => {
    setEditando(null);
    setDuplicando(null);
    // Un contrato nuevo arranca declarando alta temprana: es el caso que pide códigos, y arrancar
    // por el que no pide nada dejaría pasar sin fricción justo al que sí la necesita.
    setForm({ ...FORM_VACIO, formasPagoIds: idsPorDefecto, estadoIds: conImpositivoGarantizado(estados, []) });
    setEstadoIdsOriginal([]);
    setPlantillasAsignadas([]);
    setPlantillasOriginal([]);
    setReleasesAsignados([]);
    setReleasesOriginal([]);
    setShowModal(true);
  };

  /*
    Declarado después de `abrirCrear` a propósito: adentro del callback sería una referencia en TDZ.

    Las deps NO pueden quedar vacías: con `[]` el handle congela la versión de `abrirCrear` del primer
    render, cuando `estados` todavía está vacío — y el estado impositivo por defecto no se
    preseleccionaría nunca al crear desde el [+] del encabezado.
  */
  useImperativeHandle(ref, () => ({ abrirCrear }), [estados]);

  /*
    ABRIR UN TIPO DIRECTO POR URL: /contratos?tab=types&tipo=<id>

    Lo usa el bloque «Del tipo de contrato» del modal de Datos ARCA, que dejó de editar los códigos y
    ahora manda a editarlos acá. Sin esto el link caía en el listado y había que buscar el tipo entre
    todos — justo cuando el nombre que se busca quedó en la otra pestaña, ya cerrada.

    Espera a que la lista esté cargada: al montar, `contratos` está vacío y el `find` no encontraría
    nada. Y se abre UNA sola vez por id (`yaAbierto`): sin eso, cerrar el modal con el query param
    todavía en la URL lo vuelve a abrir en el próximo render y no hay forma de salir.

    Un id que no existe no hace nada. Es lo correcto: el tipo pudo haberse borrado entre que se copió
    el link y se abrió, y un modal vacío o un error sería peor que caer en el listado.
  */
  const yaAbierto = useRef<string | null>(null);
  /**
   * Bajar hasta los codigos ARCA cuando se llego por el link de Datos ARCA.
   *
   * El modal es largo y los codigos estan al final: abrirlo arriba deja al que vino a cargarlos
   * buscando la seccion. No se scrollea en una apertura normal — ahi el punto de partida correcto
   * es el nombre.
   */
  const [bajarAArca, setBajarAArca] = useState(false);
  useEffect(() => {
    if (!bajarAArca || !showModal) return;
    // Un frame de gracia: el bloque solo existe si el estado impositivo lo pide, y se monta con el modal.
    const t = setTimeout(() => {
      bloqueArcaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setBajarAArca(false);
    }, 120);
    return () => clearTimeout(t);
  }, [bajarAArca, showModal]);
  useEffect(() => {
    if (!tipoPedido || contratos.length === 0 || yaAbierto.current === tipoPedido) return;
    const c = contratos.find((x) => x._id === tipoPedido);
    if (!c) return;
    yaAbierto.current = tipoPedido;
    abrirEditar(c);
    setBajarAArca(true);
  }, [tipoPedido, contratos]);

  const abrirEditar = (contrato: ContratoItem) => {
    const seleccionActual = estadoIdsDe(contrato._id);
    setDuplicando(null);
    setEditando(contrato);
    setForm({
      name: contrato.name,
      descripcion: contrato.data?.descripcion || '',
      importesEnCero: !!contrato.data?.importesEnCero,
      // Las del tipo (con la vieja predeterminada, si quedó); sin ninguna, Transferencia bancaria por defecto.
      formasPagoIds: (() => {
        const delTipo = formasDelTipo(formasPago, contrato.data).map((f) => String(f._id));
        return delTipo.length ? delTipo : idsPorDefecto;
      })(),
      cantidadJornadas: String(contrato.data?.cantidadJornadas ?? ''),
      multiplicadorDiario: String(contrato.data?.multiplicadorDiario ?? ''),
      horasPorJornada: contrato.data?.horasPorJornada != null ? String(contrato.data.horasPorJornada) : '',
      diasPorSemana: contrato.data?.diasPorSemana != null ? String(contrato.data.diasPorSemana) : '',
      esTiempoIndeterminado: !!contrato.data?.esTiempoIndeterminado,
      modoFechas: contrato.data?.modoFechas === 'dias' ? 'dias' : 'periodo',
      requiereFirma: contrato.data?.requiereFirma !== false,
      requiereFirmaRelease: contrato.data?.requiereFirmaRelease !== false,
      requiereFirmaAlta: contrato.data?.requiereFirmaAlta !== false,
      validaCuit: contrato.data?.validaCuit !== false,
      esFrancoTrabajado: !!contrato.data?.esFrancoTrabajado,
      seSumaAVigente: !!contrato.data?.seSumaAVigente,
      isActive: contrato.isActive !== false,
      // Si el contrato no tenía ninguno —quedaron así los de antes de esta regla— se muestra el
      // default elegido, a la vista y editable, en vez de dejar el formulario a medio llenar.
      estadoIds: conImpositivoGarantizado(estados, seleccionActual),
      afipModalidadContrato: contrato.data?.afipModalidadContrato || '',
      afipTipoServicio: contrato.data?.afipTipoServicio || '',
      afipModalidadLiquidacion: contrato.data?.afipModalidadLiquidacion || '',
      generaAlta: contrato.data?.generaAlta !== false,
    });
    setEstadoIdsOriginal(seleccionActual);
    const misPlantillasIds = plantillas.filter((p) => plantillaEsDeContrato(p, contrato._id)).map((p) => String(p._id));
    setPlantillasAsignadas(misPlantillasIds);
    setPlantillasOriginal(misPlantillasIds);
    // Sólo los asignados EXPLÍCITAMENTE: los que no eligieron ningún contrato valen para todos y se muestran aparte.
    const misReleases = releases.filter((r) => (r.contratoIds || []).map(String).includes(contrato._id)).map((r) => r._id);
    setReleasesAsignados(misReleases);
    setReleasesOriginal(misReleases);
    setShowModal(true);
  };

  const toggleEstado = (id: string) => {
    setForm((prev) => ({
      ...prev,
      estadoIds: prev.estadoIds.includes(id) ? prev.estadoIds.filter((x) => x !== id) : [...prev.estadoIds, id],
    }));
  };

  /** Los Estados impositivos son mutuamente excluyentes: tildar uno destilda cualquier otro. */
  /**
   * Elegir el estado impositivo. SIEMPRE hay uno: es un radio, no una tilde.
   *
   * Antes se podía destildar y quedarse sin ninguno, y eso no es un estado válido del mundo: todo
   * tipo de contrato declara uno de los dos —si no es un alta temprana, es una locación de
   * servicios—. Sin ninguno, el TXT no sabía si ese contrato se declara, y la pantalla lo mostraba
   * igual que a uno recién creado.
   *
   * Volver a hacer click en el que ya está elegido no lo apaga: cambiar de trámite es elegir EL OTRO.
   */
  const elegirEstadoImpositivo = (id: string) => {
    setForm((prev) => {
      const impositivoIds = new Set(estados.filter((e) => e.data?.esImpositivo).map((e) => e._id));
      const sinImpositivos = prev.estadoIds.filter((x) => !impositivoIds.has(x));
      return { ...prev, estadoIds: [...sinImpositivos, id] };
    });
  };

  /**
   * Aplica la selección de Estados del modal a TODAS las Plantillas del Contrato: tildar un Estado
   * lo vincula a todas, destildarlo lo desvincula de todas (así lo pidió el usuario). Los Estados
   * globales (sin ningún tipo marcado) no se tocan: no hay forma de "restringirlos" desde acá.
   */
  const sincronizarEstados = async (contratoId: string, plantillasFinales?: string[]) => {
    const misPlantillas = plantillasFinales ?? plantillaIdsDe(contratoId);
    if (misPlantillas.length === 0) return;

    const antes = new Set(estadoIdsOriginal);
    const despues = new Set(form.estadoIds);
    /* Los que cambiaron de tilde, y los tildados a los que les falta alguna plantilla recién asignada:
       una plantilla nueva tiene que quedar con los mismos estados que las demás del contrato. */
    const cambiaron = estados.filter((e) => {
      const ids = (e.data?.contratoFrameIds || []).map(String);
      if (ids.length === 0) return false;
      if (antes.has(e._id) !== despues.has(e._id)) return true;
      return despues.has(e._id) && misPlantillas.some((id) => !ids.includes(id));
    });

    for (const estado of cambiaron) {
      const nuevosIds = new Set((estado.data?.contratoFrameIds || []).map(String));
      if (despues.has(estado._id)) {
        misPlantillas.forEach((id) => nuevosIds.add(id));
      } else {
        misPlantillas.forEach((id) => nuevosIds.delete(id));
      }
      try {
        /*
          SE REENVÍA EL ESTADO COMPLETO, cambiando SOLO `contratoFrameIds`.

          Antes se armaba a mano una lista corta de campos y faltaba `tipoImpositivo`. El PATCH valida
          que todo estado impositivo declare su trámite, así que devolvía 400 y NINGÚN estado
          impositivo se podía vincular desde acá — los no impositivos sí, porque no pasan por esa
          validación. El síntoma era exactamente «no se guardan los estados impositivos».

          Cherry-pickear campos obliga a acordarse de cada requisito que el backend agregue. Copiar lo
          que el estado YA tiene y tocar solo lo que se está cambiando no tiene esa deuda.
        */
        await infoAPI.updateEstado(estado._id, {
          name: estado.name,
          color: estado.data?.color,
          esImpositivo: estado.data?.esImpositivo,
          etiquetaSecundaria: estado.data?.etiquetaSecundaria,
          colorEtiquetaSecundaria: estado.data?.colorEtiquetaSecundaria,
          tipoImpositivo: estado.data?.tipoImpositivo,
          aceptaSinCuit: estado.data?.aceptaSinCuit,
          // `transicionAutomatica` NO se manda: omitirla es lo que le dice al backend que la preserve.
          // Mandarla reconstruida desde acá arriesgaría pisar las carpetas vigiladas del estado.
          contratoFrameIds: Array.from(nuevosIds),
        });
      } catch (e: any) {
        sweetAlert.error(`No se pudo vincular "${estado.name}"`, e?.response?.data?.error || 'Intentá editarlo desde la pestaña Estados de Contratos.');
      }
    }
  };


  /*
    ESCRIBE LAS ASIGNACIONES donde viven: en cada plantilla y en cada release (`contratoIds`), sumando o
    sacando este contrato. Una plantilla no puede quedar sin contrato: si este era el único, no se le
    saca (se avisa). Un release sí: sin contratos vuelve a valer para todos.
  */
  const aplicarAsignaciones = async (contratoId: string): Promise<string[]> => {
    const errores: string[] = [];
    const tocadas = new Set([...plantillasAsignadas, ...plantillasOriginal]);
    for (const id of tocadas) {
      const p = plantillas.find((x) => String(x._id) === id);
      if (!p) continue;
      const actuales = contratosDePlantilla(p);
      const quiere = plantillasAsignadas.includes(id);
      if (quiere === actuales.includes(contratoId)) continue;
      const nuevos = quiere ? [...actuales, contratoId] : actuales.filter((c) => c !== contratoId);
      if (nuevos.length === 0) {
        errores.push(`«${p.name}» no se le sacó: es su único contrato (una plantilla tiene que tener al menos uno).`);
        continue;
      }
      try {
        await contratoFrameAPI.update(id, { contratoIds: nuevos } as any);
      } catch (e: any) {
        errores.push(`«${p.name}»: ${e?.response?.data?.error || 'no se pudo asignar'}`);
      }
    }
    const tocados = new Set([...releasesAsignados, ...releasesOriginal]);
    for (const id of tocados) {
      const r = releases.find((x) => x._id === id);
      if (!r) continue;
      const actuales = (r.contratoIds || []).map(String);
      const quiere = releasesAsignados.includes(id);
      if (quiere === actuales.includes(contratoId)) continue;
      const nuevos = quiere ? [...actuales, contratoId] : actuales.filter((c) => c !== contratoId);
      try {
        await releasesAPI.update(id, { name: r.name, version: r.version, contratoIds: nuevos });
      } catch (e: any) {
        errores.push(`«${r.name}»: ${e?.response?.data?.error || 'no se pudo asignar'}`);
      }
    }
    try {
      setReleases(await releasesAPI.getAll());
    } catch {
      /* se ve al recargar */
    }
    return errores;
  };

  const guardar = async () => {
    setIntentoGuardar(true);
    /*
      Los códigos bloquean SOLO cuando el estado los exige.

      Con un estado que no es de alta temprana, un código a medias no impide nada: no viaja a
      ningún lado. Bloquear ahí sería exigir datos para un trámite que no se va a hacer.
    */
    if (codigosFaltantes.length > 0) {
      // Llevar a la pestaña no alcanza: el bloque puede estar fuera de la vista dentro de su scroll.
      setTimeout(() => bloqueArcaRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 0);
      return;
    }
    const name = form.name.trim();
    if (!name) {
      // El campo está en la misma vista: alcanza con el aviso y con el foco.
      nombreRef.current?.focus();
      sweetAlert.error('Falta el nombre', 'El contrato necesita un nombre.');
      return;
    }

    if (Number(form.multiplicadorDiario) < 0) {
      sweetAlert.error('Multiplicador negativo', 'El multiplicador diario no puede ser negativo. Para pagar la mitad de la escala, poné 0,5.');
      return;
    }

    const payload = {
      nombre: name,
      descripcion: form.descripcion,
      importesEnCero: form.importesEnCero,
      // La predeterminada sólo si sigue habilitada (el server aplica la misma regla).
      // Una o varias formas; ya no hay predeterminada (se limpia la que hubiera quedado).
      formasPagoIds: normalizarFormasDelTipo(form.formasPagoIds, null).formasPagoIds,
      formaPagoDefaultId: null,
      cantidadJornadas: form.cantidadJornadas,
      multiplicadorDiario: form.multiplicadorDiario,
      horasPorJornada: form.horasPorJornada,
      diasPorSemana: form.diasPorSemana,
      esTiempoIndeterminado: form.esTiempoIndeterminado,
      modoFechas: form.modoFechas,
      requiereFirma: form.requiereFirma,
      requiereFirmaRelease: form.requiereFirmaRelease,
      requiereFirmaAlta: form.requiereFirmaAlta,
      validaCuit: form.validaCuit,
      esFrancoTrabajado: form.esFrancoTrabajado,
      seSumaAVigente: form.seSumaAVigente,
      isActive: form.isActive,
      afipModalidadContrato: form.afipModalidadContrato.trim(),
      afipTipoServicio: form.afipTipoServicio.trim(),
      afipModalidadLiquidacion: form.afipModalidadLiquidacion.trim(),
      /*
        `generaAlta` YA NO SE MANDA desde el formulario.

        Era el switch, y era la segunda fuente de verdad. El valor se deriva del estado impositivo
        elegido (`altaTemprana.ts`), que es lo que ya decide el resto del circuito. El campo sigue
        existiendo en el modelo para los tipos que nunca se vuelvan a editar; el TXT lo lee derivado.
      */
    };

    try {
      setSaving(true);
      const plantillasFinales = plantillasAsignadas;
      let errores: string[] = [];
      if (editando) {
        await contratosAPI.update(editando._id, payload);
        errores = await aplicarAsignaciones(editando._id);
        await sincronizarEstados(editando._id, plantillasFinales);
      } else {
        const creado = await contratosAPI.create(payload);
        errores = await aplicarAsignaciones(creado._id);
        await sincronizarEstados(creado._id, plantillasFinales);
      }
      if (errores.length > 0) sweetAlert.error('Se guardó el contrato, con avisos', errores.join('\n'));
      else sweetAlert.success(editando ? 'Contrato actualizado' : duplicando ? 'Contrato duplicado' : 'Contrato creado', 'Los cambios se guardaron con éxito.');
      setShowModal(false);
      await cargar();
    } catch (e: any) {
      sweetAlert.error('Error', e?.response?.data?.error || 'No se pudo guardar el contrato.');
    } finally {
      setSaving(false);
    }
  };

  const eliminar = async (contrato: ContratoItem) => {
    const enUso = plantillasPorContrato.get(contrato._id) || 0;
    if (enUso > 0) {
      sweetAlert.error('No se puede eliminar', `Hay ${enUso} plantilla${enUso === 1 ? '' : 's'} asignada${enUso === 1 ? '' : 's'} a este contrato. Reasignalas o eliminalas primero desde Plantillas | Contratos.`);
      return;
    }
    const result = await sweetAlert.confirm('¿Eliminar contrato?', `Se va a eliminar "${contrato.name}".`);
    if (!result.isConfirmed) return;
    try {
      await contratosAPI.remove(contrato._id);
      sweetAlert.success('Eliminado', 'El contrato fue eliminado.');
      await cargar();
    } catch (e: any) {
      sweetAlert.error('Error', e?.response?.data?.error || 'No se pudo eliminar el contrato.');
    }
  };

  /*
    QUÉ VA A FIRMA, en tres tildes: el contrato, el release y —sólo si el estado impositivo es de alta
    temprana (Pedido de ARCA)— el alta de ARCA. Van entre los estados impositivos (y sus códigos de
    ARCA) y los no impositivos: dependen del trámite elegido arriba, y el del alta sólo existe con él.
  */
  /*
    IMPORTES (27/10/2026), entre los estados impositivos y el envío a firmar: «Importes en 0» es para quien
    CAMBIA un día de franco por uno de trabajo —trabaja de lunes a sábado y en vez del sábado va el
    domingo—. Ese día no se paga: al elegir este tipo, todos los importes del contrato quedan en cero y
    bloqueados (y el server los guarda en cero aunque llegue otra cosa).
  */
  /*
    «ES FRANCO TRABAJADO» (16/12/2026). Con rotativos no se sabe de antemano qué día es franco: el coordinador
    lo dice al contratar con un tipo marcado así (p. ej. «Servicios Franco», con sus propias jornadas y
    multiplicador para pagar ese día). Si la persona figura presente en el parte, genera un compensatorio.
  */
  const bloqueFranco = (
    <div className="space-y-1.5 rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2.5">
      <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-widest">Compensatorios</span>
      <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300 cursor-pointer">
        <input type="checkbox" checked={form.esFrancoTrabajado} onChange={(e) => setForm((p) => ({ ...p, esFrancoTrabajado: e.target.checked }))} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer" />
        Es franco trabajado
      </label>
      <p className="text-[11px] text-gray-500 dark:text-gray-400">Los días de este contrato son francos que la persona trabaja: si figura presente en la novedad, se le genera un compensatorio (por validar).</p>
    </div>
  );

  const bloqueImportes = (
    <div className="space-y-1.5 rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2.5">
      <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-widest">Importes</span>
      {/* La explicación va en el (i), como en «Envío a firmar»: debajo del tilde ocupaba tres renglones. */}
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300 cursor-pointer">
          <input type="checkbox" checked={form.importesEnCero} onChange={(e) => setForm((p) => ({ ...p, importesEnCero: e.target.checked }))} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer" />
          Importes en 0
        </label>
        <button type="button" onClick={() => setShowImportesInfo(true)} className="text-gray-400 hover:text-blue-500 transition-colors" title="¿Qué significa?" aria-label="Información sobre Importes en 0">
          <FontAwesomeIcon icon={faCircleInfo} className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );

  /*
    FORMAS DE PAGO (28/10/2026): con qué se le paga a quien se contrata con este tipo, una o varias, elegidas
    en una ventana con casillas. Son del tipo, no se eligen por persona. Por defecto, Transferencia
    bancaria. Una que el tipo ya tenía y después se desactivó se sigue mostrando, marcada, para no perderla.
  */
  const formasElegidas = formasPago.filter((f) => form.formasPagoIds.includes(String(f._id)));
  const bloqueFormasPago = (
    <div className="space-y-1.5 rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2.5">
      {/* Mismo «+ Asignar» que Plantilla | Contrato y Plantilla | Release. */}
      <div className="flex items-center gap-2">
        <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-widest">
          Formas de pago{formasElegidas.length ? ` (${formasElegidas.length})` : ''}
        </span>
        {formasPago.length > 0 && (
          <button type="button" onClick={() => setVentanaFormas(true)} className="inline-flex items-center gap-1 rounded-md border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-blue-600 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-400 dark:hover:bg-blue-900/30">
            + Asignar
          </button>
        )}
      </div>
      {formasPago.length === 0 ? (
        <p className="text-[11px] text-gray-500 dark:text-gray-400">
          No hay formas de pago cargadas. Se administran en{' '}
          <Link to="/formas-de-pago" className="text-blue-600 hover:underline dark:text-blue-400">
            Configuración → Formas de pago
          </Link>
          .
        </p>
      ) : formasElegidas.length === 0 ? (
        <p className="text-[11px] text-amber-700 dark:text-amber-300">Sin forma de pago. Tocá «+ Asignar» para marcar una o varias.</p>
      ) : (
        <div className="flex flex-wrap gap-1">
          {formasElegidas.map((f) => (
            <span key={String(f._id)} className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${formaActiva(f) ? 'bg-emerald-50 text-emerald-700 border border-emerald-100 dark:bg-emerald-900/20 dark:text-emerald-300 dark:border-emerald-800/50' : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'}`} title={formaActiva(f) ? f.name : 'Inactiva en Formas de pago: se conserva hasta que la saques.'}>
              {!formaActiva(f) && <FontAwesomeIcon icon={faTriangleExclamation} className="h-2.5 w-2.5" />}
              {f.name}
              {!formaActiva(f) ? ' (inactiva)' : ''}
            </span>
          ))}
        </div>
      )}
      <p className="text-[11px] text-gray-500 dark:text-gray-400">Con qué se le paga a quien se contrata con este tipo. Si todas piden datos bancarios, el alta exige CBU o alias y entidad financiera de la persona.</p>
      <VentanaAsignar
        abierta={ventanaFormas}
        onCerrar={() => setVentanaFormas(false)}
        titulo="Formas de pago"
        opciones={formasPago.filter((f) => formaActiva(f) || form.formasPagoIds.includes(String(f._id))).map((f) => ({ id: String(f._id), nombre: `${f.name}${formaActiva(f) ? '' : ' (inactiva)'}`, nota: [f.requiereDatosBancarios ? 'Requiere datos bancarios' : '', f.requiereComprobante ? 'Requiere comprobante' : ''].filter(Boolean).join(' · ') || undefined }))}
        valor={form.formasPagoIds}
        onChange={(ids) => setForm((p) => ({ ...p, formasPagoIds: ids }))}
      />
    </div>
  );

  const bloqueFirma = (
    <div className="space-y-1.5 rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2.5">
      <div className="flex items-center gap-2">
        <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-widest">Envío a firmar</span>
        <button type="button" onClick={() => setShowFirmaInfo(true)} className="text-gray-400 hover:text-blue-500 transition-colors" title="¿Qué significa?" aria-label="Información sobre envío a firmar">
          <FontAwesomeIcon icon={faCircleInfo} className="h-3.5 w-3.5" />
        </button>
      </div>
      {/*
        «SE SUMA A UN CONTRATO VIGENTE» (16/12/2026). Un agregado al contrato que la persona ya tiene (el franco
        trabajado de un Plazo fijo): se liquida con él, así que no se firma nada ni se da otra alta en ARCA.
        Marcarlo apaga y bloquea los tres envíos; el server hace lo mismo.
      */}
      <label className="flex items-start gap-2 text-sm cursor-pointer pb-1.5 mb-0.5 border-b border-gray-200 dark:border-gray-700">
        <input
          type="checkbox"
          checked={form.seSumaAVigente}
          onChange={(e) => {
            const si = e.target.checked;
            setForm((p) => ({ ...p, seSumaAVigente: si, ...(si ? { requiereFirma: false, requiereFirmaRelease: false, requiereFirmaAlta: false } : {}) }));
          }}
          className="mt-0.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
        />
        <span>
          <span className="text-gray-700 dark:text-gray-300 font-medium">Se suma a un contrato vigente</span>
          <span className="block text-[11px] text-gray-500 dark:text-gray-400">Se liquida con el contrato que la persona ya tiene en el proyecto: no se firma nada ni se da otra alta en ARCA, y sin uno vigente no se puede contratar.</span>
        </span>
      </label>
      {(
        [
          { campo: 'requiereFirma', texto: 'Se envía a firmar el contrato', ver: true },
          { campo: 'requiereFirmaRelease', texto: 'Se envía a firmar el release', ver: true },
          { campo: 'requiereFirmaAlta', texto: 'Se envía a firmar el alta de ARCA', ver: generaAlta },
        ] as const
      )
        .filter((x) => x.ver)
        .map((x) => (
          <label key={x.campo} className={`flex items-center gap-2 text-sm ${form.seSumaAVigente ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>
            <input type="checkbox" disabled={form.seSumaAVigente} checked={form[x.campo]} onChange={(e) => setForm((p) => ({ ...p, [x.campo]: e.target.checked }))} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:cursor-not-allowed" />
            <span className="text-gray-700 dark:text-gray-300">{x.texto}</span>
          </label>
        ))}
      {/*
        «VALIDA EL CUIT EN ARCA ANTES DE CONTRATOS» (25/11/2026). Sólo con un estado de constancia de CUIT
        (Servicios). Prendido, el contrato pasa por Trámite impositivo › Constancia de CUIT y no llega a
        Contratos hasta que el padrón diga activo (regla del 14/11). Apagado —Servicios Adicional e
        Intercambio, donde la persona ya tiene una Jornada vigente y nadie factura—, el que no firma nada
        nace en Contratos: un CUIT trabado en ARCA no lo deja clavado en el Paso 2.
      */}
      {pideConstanciaCuit && (
        <label className="flex items-center gap-2 text-sm cursor-pointer mt-1.5 pt-1.5 border-t border-gray-200 dark:border-gray-700">
          <input type="checkbox" checked={form.validaCuit} onChange={(e) => setForm((p) => ({ ...p, validaCuit: e.target.checked }))} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer" />
          <span className="text-gray-700 dark:text-gray-300">Valida el CUIT en ARCA antes de Contratos</span>
        </label>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Arriba, no al centro: con el badge del filtro debajo del buscador, centrar dejaba los botones a media altura. */}
      <div className="flex flex-col md:flex-row gap-4 items-center md:items-start justify-between w-full">
        <div className="flex-1 w-full">
          <SearchAndFilters
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            searchPlaceholder="Buscar contrato..."
            selectFilters={[
              {
                label: 'Estado',
                value: filtroActivo,
                onChange: (v) => setFiltroActivo(v as '' | 'activo' | 'inactivo'),
                placeholder: 'Activos e inactivos',
                options: [
                  { value: 'activo', label: 'Activos' },
                  { value: 'inactivo', label: 'Inactivos' },
                ],
              },
            ]}
          />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isReorderMode ? (
            <div className="flex items-center gap-2">
              <button onClick={handleCancelReorder} className="px-3 py-2 rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-all text-sm flex items-center gap-2">
                <FontAwesomeIcon icon={faMultiply} />
                Cancelar
              </button>
              <button onClick={handleSaveReorder} className="px-3 py-2 rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-all text-sm flex items-center gap-2">
                <FontAwesomeIcon icon={faCheck} />
                Guardar Orden
              </button>
            </div>
          ) : (
            <button onClick={handleStartReorder} disabled={loading || contratos.length < 2} title="Ordenar: el orden en que se ofrecen en todos los selectores" className="px-3 py-2 rounded-md border border-blue-600 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-all text-sm flex items-center gap-2 shadow-sm disabled:opacity-50">
              <FontAwesomeIcon icon={faGripVertical} />
              <span>Ordenar</span>
            </button>
          )}
          {isLarge && !isReorderMode && (
            <div className="flex items-center gap-2">
              <button onClick={() => setViewMode('cards')} title="Vista de tarjetas" className={`px-4 py-2 rounded-md transition-all border dark:border-gray-700 ${viewMode === 'cards' ? 'bg-blue-500 text-white border-blue-500' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'}`}>
                <FontAwesomeIcon icon={faGrip} className="h-4 w-4" />
              </button>
              <button onClick={() => setViewMode('table')} title="Vista de tabla" className={`px-4 py-2 rounded-md transition-all border dark:border-gray-700 ${viewMode === 'table' ? 'bg-blue-500 text-white border-blue-500' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'}`}>
                <FontAwesomeIcon icon={faTable} className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {!loading && contratos.length > 0 && contratosSinEstado.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-900/20 px-4 py-3">
          <FontAwesomeIcon icon={faTriangleExclamation} className="h-4 w-4 text-amber-500 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
              {contratosSinEstado.length === 1 ? 'Hay 1 tipo de contrato sin ningún estado asignado.' : `Hay ${contratosSinEstado.length} tipos de contrato sin ningún estado asignado.`}
            </p>
            <p className="text-[12px] text-amber-700 dark:text-amber-400/90 truncate">{contratosSinEstado.map((c) => c.name).join(', ')}</p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center items-center py-20">
          <LoadingSpinner message="Cargando contratos..." />
        </div>
      ) : isReorderMode ? (
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-clip">
          <p className="px-4 py-2 text-[11px] text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/20 border-b border-blue-100 dark:border-blue-900/40">Arrastrá las filas. Este es el orden en que los tipos aparecen al elegir un contrato en toda la plataforma.</p>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={contratos.map((ct) => ct._id)} strategy={verticalListSortingStrategy}>
              <TablaConEncabezadoFijo tabla="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-700 text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                    <th className="px-4 py-3 w-12 text-left">Ordenar</th>
                    <th className="px-4 py-3 w-16 text-left">Orden</th>
                    <th className="px-4 py-3">Nombre</th>
                    <th className="px-4 py-3">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                  {contratos.map((ct, i) => (
                    <FilaOrdenable key={ct._id} contrato={ct} index={i} />
                  ))}
                </tbody>
              </TablaConEncabezadoFijo>
            </SortableContext>
          </DndContext>
        </div>
      ) : filtrados.length === 0 ? (
        <EmptyState icon={faFileContract} title={searchTerm ? 'Sin resultados' : 'Todavía no hay contratos'} description={searchTerm ? 'Probá con otra búsqueda.' : 'Creá el primer contrato para poder asignarle una Plantilla.'} />
      ) : viewMode === 'table' ? (
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-clip">
          <TablaConEncabezadoFijo tabla="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-700 text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                <th className="px-4 py-3 font-semibold">Nombre</th>
                <th className="px-4 py-3 font-semibold">Jornadas</th>
                <th className="px-4 py-3 font-semibold">Mult. Diario</th>
                <th className="px-4 py-3 font-semibold">Horas</th>
                <th className="px-4 py-3 font-semibold">Días/sem.</th>
                <th className="px-4 py-3 font-semibold">Tiempo Indet.</th>
                <th className="px-4 py-3 font-semibold">Firma</th>
                <th className="px-4 py-3 font-semibold">Estado</th>
                <th className="px-4 py-3 font-semibold">Plantilla Contrato</th>
                <th className="px-4 py-3 font-semibold">Plantilla Release</th>
                <th className="px-4 py-3 font-semibold">Estados</th>
                <th className="col-acciones px-4 py-3 font-semibold text-left">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {filtrados.map((contrato) => {
                const cantPlantillas = plantillasPorContrato.get(contrato._id) || 0;
                const misEstados = estadosPorContrato.get(contrato._id) || [];
                return (
                  <tr key={contrato._id} className="hover:bg-gray-50 dark:hover:bg-gray-800/40 transition-colors">
                    <td className="px-4 py-3 text-sm font-bold text-gray-900 dark:text-gray-100">
                      <span className="inline-flex items-center gap-2">
                        {contrato.name}
                        {tienePlantillaCustom(contrato._id) && <BadgeCustom />}
                        {contrato.data?.esFrancoTrabajado && <BadgeFranco />}
                  {contrato.data?.seSumaAVigente && <BadgeAgregado />}
                        {contrato.data?.seSumaAVigente && <BadgeAgregado />}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">{contrato.data?.cantidadJornadas ?? '—'}</td>
                    <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">{contrato.data?.multiplicadorDiario ?? '—'}</td>
                    <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">{contrato.data?.horasPorJornada ?? '—'}</td>
                    <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">{contrato.data?.diasPorSemana ?? '—'}</td>
                    <td className="px-4 py-3">{contrato.data?.esTiempoIndeterminado ? <BadgeTiempoIndeterminado /> : <span className="text-xs text-gray-400">—</span>}</td>
                    <td className="px-4 py-3">
                      <BadgeFirma activo={contrato.data?.requiereFirma !== false} />
                      <BadgeFirma activo={contrato.data?.requiereFirmaRelease !== false} que="el release" />
                      {contrato.data?.validaCuit === false && <BadgeSinValidarCuit />}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] uppercase font-bold ${contrato.isActive === false ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400' : 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'}`}>
                        {contrato.isActive === false ? 'Inactivo' : 'Activo'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {cantPlantillas === 0 ? (
                        <span className="text-xs text-gray-400">—</span>
                      ) : (
                        <div className="flex flex-wrap gap-1 max-w-xs">
                          {plantillasDe(contrato._id).map((p) => (
                            <PlantillaChip key={p._id} plantilla={p} />
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {(() => {
                        const { lista, generales } = releasesDe(contrato._id);
                        return lista.length === 0 ? (
                          <span className="text-xs text-gray-400">—</span>
                        ) : (
                          <div className="flex flex-wrap gap-1 max-w-xs">
                            {lista.map((rl) => (
                              <ReleaseChip key={rl._id} release={rl} general={generales} />
                            ))}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-3">
                      {misEstados.length === 0 ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300 border border-amber-200 dark:border-amber-800 whitespace-nowrap" title="Este tipo de contrato no tiene ningún estado asignado">
                          <FontAwesomeIcon icon={faTriangleExclamation} className="h-2.5 w-2.5" />
                          Sin estados
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1 max-w-xs">
                          {misEstados.map((e) => (
                            <React.Fragment key={e._id}>
                              <EstadoBadge name={e.name} className="text-[10px]" />
                              {e.data?.esImpositivo && <EstadoSecundarioBadge estado={e} className="text-[10px]" />}
                            </React.Fragment>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <CardFooterAction icon={faCopy} title="Duplicar contrato" onClick={() => abrirDuplicar(contrato)} />
                        <CardFooterAction icon={faEdit} title="Editar contrato" onClick={() => abrirEditar(contrato)} />
                        {!contrato.delSistema && <CardFooterAction icon={faTrash} title="Eliminar contrato" onClick={() => eliminar(contrato)} />}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TablaConEncabezadoFijo>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtrados.map((contrato) => {
            const cantPlantillas = plantillasPorContrato.get(contrato._id) || 0;
            const codigosArca = codigosArcaDe(contrato);
            const misEstados = estadosPorContrato.get(contrato._id) || [];
            return (
              <div key={contrato._id} className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4 flex flex-col gap-3">
                <div className="flex flex-col gap-1.5 min-w-0">
                  <span className={`inline-flex items-center w-fit px-1.5 py-0.5 rounded text-[10px] uppercase font-bold ${contrato.isActive === false ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400' : 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'}`}>
                    {contrato.isActive === false ? 'Inactivo' : 'Activo'}
                  </span>
                  <span className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate">{contrato.name}</span>
                  {contrato.data?.esFrancoTrabajado && <BadgeFranco />}
                  {contrato.data?.importesEnCero && <span className="inline-flex w-fit items-center px-1.5 py-0.5 rounded text-[10px] uppercase font-bold bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300" title="Cambio de franco: todos los importes en cero">Importes en 0</span>}
                  {contrato.data?.descripcion && <span className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2 whitespace-pre-line" title={contrato.data.descripcion}>{contrato.data.descripcion}</span>}
                  {/* Las formas de pago del tipo (Configuración → Formas de pago). */}
                  {formasDelTipo(formasPago, contrato.data).length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {formasDelTipo(formasPago, contrato.data).map((f) => (
                        <span key={String(f._id)} className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold ${formaActiva(f) ? 'bg-emerald-50 text-emerald-700 border border-emerald-100 dark:bg-emerald-900/20 dark:text-emerald-300 dark:border-emerald-800/50' : 'bg-gray-100 text-gray-500 line-through dark:bg-gray-700 dark:text-gray-400'}`} title={formaActiva(f) ? 'Forma de pago' : 'Forma de pago inactiva'}>
                          {f.name}
                        </span>
                      ))}
                    </div>
                  )}
                  {tienePlantillaCustom(contrato._id) && <BadgeCustom className="w-fit" />}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600 dark:text-gray-400 pt-1 border-t border-gray-100 dark:border-gray-700/60">
                  <span>
                    <strong>{contrato.data?.cantidadJornadas ?? 0}</strong> jornadas
                  </span>
                  <span>
                    Multiplicador <strong>{contrato.data?.multiplicadorDiario ?? 0}</strong>
                  </span>
                  {contrato.data?.horasPorJornada != null && (
                    <span>
                      <strong>{contrato.data.horasPorJornada}</strong> h por jornada
                    </span>
                  )}
                  {contrato.data?.diasPorSemana != null && (
                    <span>
                      <strong>{contrato.data.diasPorSemana}</strong> días por semana
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {contrato.data?.esTiempoIndeterminado && <BadgeTiempoIndeterminado />}
                  <BadgeFirma activo={contrato.data?.requiereFirma !== false} />
                  <BadgeFirma activo={contrato.data?.requiereFirmaRelease !== false} que="el release" />
                  {contrato.data?.validaCuit === false && <BadgeSinValidarCuit />}
                </div>

                {cantPlantillas > 0 && (
                  <div className="flex flex-col gap-1 pt-1 border-t border-gray-100 dark:border-gray-700/60">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Plantilla Contrato</label>
                    <div className="flex flex-wrap gap-1">
                      {plantillasDe(contrato._id).map((p) => (
                        <PlantillaChip key={p._id} plantilla={p} />
                      ))}
                    </div>
                  </div>
                )}

                {(() => {
                  const { lista, generales } = releasesDe(contrato._id);
                  if (lista.length === 0) return null;
                  return (
                    <div className="flex flex-col gap-1 pt-1 border-t border-gray-100 dark:border-gray-700/60">
                      <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Plantilla Release</label>
                      <div className="flex flex-wrap gap-1">
                        {lista.map((rl) => (
                          <ReleaseChip key={rl._id} release={rl} general={generales} />
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {misEstados.length > 0 ? (
                  <div className="flex flex-col gap-1 pt-1 border-t border-gray-100 dark:border-gray-700/60">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Estados</label>
                    <div className="flex flex-wrap gap-1">
                      {misEstados.map((e) => (
                        <React.Fragment key={e._id}>
                          <EstadoBadge name={e.name} className="text-[10px]" />
                          {e.data?.esImpositivo && <EstadoSecundarioBadge estado={e} className="text-[10px]" />}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-2 pt-1 border-t border-gray-100 dark:border-gray-700/60">
                    <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/60 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                      <FontAwesomeIcon icon={faTriangleExclamation} className="h-3 w-3 shrink-0" />
                      Sin estados asignados
                    </div>
                  </div>
                )}

                {/*
                  LOS CÓDIGOS ARCA, como badges y con el mismo peso visual que los estados.

                  Son lo que decide si el TXT de alta temprana se puede generar, y hasta acá no se
                  veían en ninguna parte de la tarjeta: había que abrir el modal de cada tipo para
                  saber si estaban cargados. Se muestran el CÓDIGO y el nombre porque el código es
                  lo que viaja al TXT y el nombre es lo único que alguien reconoce.

                  Si no hay ninguno cargado, no se dibuja la sección: un tipo que no genera alta
                  no los necesita, y una fila vacía se leería como algo que falta.
                */}
                {codigosArca.length > 0 && (
                  <div className="flex flex-col gap-1 pt-1 border-t border-gray-100 dark:border-gray-700/60">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Códigos ARCA</label>
                    <div className="flex flex-wrap gap-1">
                      {codigosArca.map((c) => (
                        <span
                          key={c.campo}
                          title={`${c.etiqueta}: ${c.codigo}${c.nombre ? ` — ${c.nombre}` : ""}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide whitespace-nowrap bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-300 dark:border-indigo-800"
                        >
                          <span className="font-mono">{c.codigo}</span>
                          {/* El nombre se corta, el código no: el código es el dato, el nombre es la ayuda. */}
                          <span className="normal-case font-semibold truncate max-w-[9rem]">{c.nombre || c.etiqueta}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}


                {/* Sin «N plantillas asignadas»: contaba sólo las de contrato, y con el release al lado se leía como el total. */}
                <div className="flex items-center justify-end gap-2 pt-2 mt-auto border-t border-gray-100 dark:border-gray-700/60">
                  <div className="flex items-center gap-1">
                    <CardFooterAction icon={faCopy} title="Duplicar contrato" onClick={() => abrirDuplicar(contrato)} />
                    <CardFooterAction icon={faEdit} title="Editar contrato" onClick={() => abrirEditar(contrato)} />
                    {!contrato.delSistema && <CardFooterAction icon={faTrash} title="Eliminar contrato" onClick={() => eliminar(contrato)} />}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={editando ? 'Editar Contrato' : duplicando ? 'Duplicar Contrato' : 'Nuevo Contrato'}
        subtitle={editando ? editando.name : duplicando ? `Copia de «${duplicando.name}». Las plantillas no se copian: asignale una desde Plantillas | Contratos.` : 'Se va a poder asignar a una o varias Plantillas'}
        size="lg"
        footer={
          <div className="flex items-center justify-end gap-3 w-full">
            <button onClick={() => setShowModal(false)} className="btn-secondary" disabled={saving}>
              Cancelar
            </button>
              <button
                onClick={guardar}
                className="btn-primary"
                /* Deshabilitado desde el principio, sin esperar a que intente guardar: informa sin acusar. */
                disabled={saving || codigosFaltantes.length > 0}
                title={codigosFaltantes.length > 0 ? `Faltan ${codigosFaltantes.length} código(s) de ARCA: el estado impositivo elegido requiere alta temprana.` : undefined}
              >
                {saving ? 'Guardando...' : editando ? 'Actualizar' : 'Crear'}
              </button>
          </div>
        }
      >
        {/*
          Alto fijo y scroll adentro, aunque ya no haya pestañas.

          El formulario cambia de largo con lo que se elige —el bloque de códigos ARCA aparece y
          desaparece según el estado impositivo—, y sin alto fijo el modal saltaría de tamaño y los
          botones del pie se moverían bajo el cursor.
        */}
        <div className="flex flex-col h-[min(560px,calc(100svh-16rem))]">

          <div className="flex-1 overflow-y-auto pt-5 pr-1">
          <p className="text-xs font-bold text-gray-400 uppercase tracking-widest ml-1 mb-4 flex items-center gap-2">
            <FontAwesomeIcon icon={faFileContract} className="h-3 w-3" />
            General
          </p>
          <div className="space-y-5">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Nombre *</label>
              <input ref={nombreRef} className="input-field w-full" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="Ej: Plazo fijo 5x7" />
            </div>

            {/* DESCRIPCIÓN (27/10/2026): en qué casos se usa. Se le muestra a quien elige el tipo al dar de alta. */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Descripción</label>
              <textarea className="input-field w-full min-h-[72px]" rows={3} maxLength={2000} value={form.descripcion} onChange={(e) => setForm((p) => ({ ...p, descripcion: e.target.value }))} placeholder="Ej: para coberturas de un solo día en rodaje; no usar para quien trabaja toda la temporada." />
              <p className="text-[11px] text-gray-500 dark:text-gray-400 ml-1">En qué casos se usa este tipo de contrato. Es un ayudamemoria: se ve al elegirlo en Agregar / Configurar miembro.</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Cantidad de Jornadas</label>
                <input type="number" className="input-field w-full" value={form.cantidadJornadas} onChange={(e) => setForm((p) => ({ ...p, cantidadJornadas: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Multiplicador Diario</label>
                {/*
                  Multiplica el importe por jornada de la escala: 1,5 paga una vez y media; 0,5 paga la mitad
                  (no hace falta un «divisor»). Vacío o 0 es 1. Un número negativo no tiene sentido y el
                  cálculo lo tomaba como 1 sin avisar: no se deja cargar (pedido del 21/10/2026).
                */}
                <input type="number" min={0} step="0.01" className={`input-field w-full ${Number(form.multiplicadorDiario) < 0 ? 'border-red-500' : ''}`} value={form.multiplicadorDiario} onChange={(e) => setForm((p) => ({ ...p, multiplicadorDiario: e.target.value }))} placeholder="1" />
                {Number(form.multiplicadorDiario) < 0 ? (
                  <p className="text-[11px] text-red-500 ml-1">No puede ser negativo. Para pagar la mitad, poné 0,5.</p>
                ) : (
                  <p className="text-[11px] text-gray-400 ml-1">
                    {Number(form.multiplicadorDiario) > 0 && Number(form.multiplicadorDiario) !== 1
                      ? `Paga el ${Math.round(Number(form.multiplicadorDiario) * 100)}% de la escala por jornada.`
                      : '1,5 = una vez y media · 0,5 = la mitad. Vacío o 0 = la escala tal cual.'}
                  </p>
                )}
              </div>
            </div>

            {/*
              LÍMITES DE LA JORNADA: cuántos días por semana y cuántas horas por jornada admite este tipo
              (un «6x6»). Opcionales —vacío es «sin límite»— y son la base para acotar la solicitud de
              contratación. El server valida los rangos.

              LOS DÍAS VAN PRIMERO porque así se lee el nombre del tipo: un «5x7» son 5 días de 7 horas.
              Al revés, los dos campos quedaban cruzados respecto del título que está arriba.
            */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Días por semana</label>
                <input type="number" min={1} max={7} step={1} className="input-field w-full" value={form.diasPorSemana} onChange={(e) => setForm((p) => ({ ...p, diasPorSemana: e.target.value }))} placeholder="Sin límite" />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Horas por jornada</label>
                <input type="number" min={1} max={24} step="0.5" className="input-field w-full" value={form.horasPorJornada} onChange={(e) => setForm((p) => ({ ...p, horasPorJornada: e.target.value }))} placeholder="Sin límite" />
              </div>
            </div>
            <p className="-mt-2 ml-1 text-[11px] text-gray-500 dark:text-gray-400">Vacío = sin límite. Sirven para acotar la solicitud de contratación de este tipo de contrato.</p>

            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={form.esTiempoIndeterminado} onChange={(e) => setForm((p) => ({ ...p, esTiempoIndeterminado: e.target.checked }))} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer" />
                <span className="text-gray-700 dark:text-gray-300">Es tiempo indeterminado</span>
              </label>
              <button type="button" onClick={() => setShowTiempoIndetInfo(true)} className="text-gray-400 hover:text-blue-500 transition-colors" title="¿Qué significa?" aria-label="Información sobre tiempo indeterminado">
                <FontAwesomeIcon icon={faCircleInfo} className="h-3.5 w-3.5" />
              </button>
            </div>

            {/*
              CÓMO SE ELIGEN LAS FECHAS: un período, o días sueltos en un calendario.

              Es una decisión del TIPO de contrato, no de cada solicitud: cómo se contrata un
              «Jornada» no lo decide quien carga el alta. Y no es lo mismo que «tiempo
              indeterminado», que habla de cuánto dura, no de cómo se eligen los días.
            */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Cómo se eligen las fechas</label>
                <button type="button" onClick={() => setShowModoFechasInfo(true)} className="text-gray-400 hover:text-blue-500 transition-colors" title="¿Qué significa?" aria-label="Información sobre cómo se eligen las fechas">
                  <FontAwesomeIcon icon={faCircleInfo} className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {([
                  { valor: 'periodo' as const, titulo: 'Período', ayuda: 'Desde y hasta, con los días de la semana que trabaja.' },
                  { valor: 'dias' as const, titulo: 'Días sueltos', ayuda: 'Se pintan los días en un calendario. Cada día es una jornada.' },
                ]).map((op) => (
                  <button
                    key={op.valor}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, modoFechas: op.valor }))}
                    aria-pressed={form.modoFechas === op.valor}
                    className={`rounded-lg border p-2.5 text-left transition-all ${form.modoFechas === op.valor ? 'border-blue-500 bg-blue-50 dark:border-blue-600 dark:bg-blue-900/20' : 'border-gray-200 bg-white hover:border-blue-300 dark:border-gray-700 dark:bg-gray-900/40'}`}
                  >
                    <span className={`block text-sm font-semibold ${form.modoFechas === op.valor ? 'text-blue-700 dark:text-blue-300' : 'text-gray-700 dark:text-gray-200'}`}>{op.titulo}</span>
                    <span className="mt-0.5 block text-[11px] text-gray-500 dark:text-gray-400">{op.ayuda}</span>
                  </button>
                ))}
              </div>
            </div>


            {/* Códigos ARCA para el TXT de Alta masiva: específicos del convenio/modalidad de este tipo de contrato. */}
          </div>


          {/*
            UN SOLO FORMULARIO, sin pestañas.

            Eran dos pasos para seis campos: obligaban a un click extra para ver la mitad del
            contenido, y a volver atrás para corregir. El separador y el título de sección alcanzan
            para que no se lea como una lista corrida.
          */}
          <div className="pt-5 mt-5 border-t border-gray-200 dark:border-gray-700">
            <p className="text-xs font-bold text-gray-400 uppercase tracking-widest ml-1 mb-4 flex items-center gap-2">
              <FontAwesomeIcon icon={faUserShield} className="h-3 w-3" />
              Sistema
            </p>
          </div>
          <div className="space-y-5">
            {/*
              PLANTILLAS | CONTRATOS y PLANTILLAS | RELEASES (16/10/2026): cada una con «Asignar», que abre
              una ventana para elegir. Debajo, las asignadas como links. Se escriben al guardar el contrato
              (ver `aplicarAsignaciones`).
            */}
            {(() => {
              const chip = (key: string, nombre: string, href: string, general = false) => {
                const clase = `inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium border ${general ? 'bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700' : 'bg-violet-50 dark:bg-violet-900/20 text-violet-700 dark:text-violet-400 border-violet-100 dark:border-violet-800/50'}`;
                const contenido = (
                  <>
                    <FontAwesomeIcon icon={faFilePdf} className="h-3 w-3" />
                    {nombre}
                    {general && <span className="text-[10px] font-normal opacity-70">· sin contrato asignado</span>}
                  </>
                );
                return puedeAbrir(href.split('?')[0]) ? (
                  <Link key={key} to={href} target="_blank" className={`${clase} hover:bg-violet-100 dark:hover:bg-violet-900/40 transition-colors`} title="Abrir en una pestaña nueva">
                    {contenido}
                    <FontAwesomeIcon icon={faArrowUpRightFromSquare} className="h-2.5 w-2.5" />
                  </Link>
                ) : (
                  <span key={key} className={clase}>
                    {contenido}
                  </span>
                );
              };
              const encabezado = (titulo: string, cantidad: number, abrir: () => void) => (
                <div className="flex items-center gap-2 ml-1">
                  <label className="text-xs font-bold text-gray-400 uppercase tracking-widest">
                    {titulo}
                    {cantidad > 0 ? <span className="ml-1.5 normal-case tracking-normal text-gray-500 dark:text-gray-400">({cantidad})</span> : null}
                  </label>
                  <button type="button" onClick={abrir} className="inline-flex items-center gap-1 rounded-md border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-blue-600 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-400 dark:hover:bg-blue-900/30">
                    + Asignar
                  </button>
                </div>
              );
              const plantillasElegidas = plantillasAsignadas.map((id) => plantillas.find((p) => String(p._id) === id)).filter((p): p is ContratoFrameItem => !!p);
              const releasesActivos = releases.filter((r) => r.isActive !== false);
              const releasesElegidos = releasesAsignados.map((id) => releases.find((r) => r._id === id)).filter((r): r is Release => !!r);
              // Los generales (sin contratos) sólo le tocan si no eligió ninguno: con uno elegido, va sólo ése.
              const releasesGenerales = releasesAsignados.length > 0 ? [] : releasesActivos.filter((r) => !(r.contratoIds || []).length);
              return (
                <>
                  <div className="space-y-1.5">
                    {encabezado('Plantilla | Contrato', plantillasElegidas.length, () => setVentanaAsignar('contratos'))}
                    {plantillasElegidas.length === 0 ? (
                      <p className="text-[11px] text-gray-500 dark:text-gray-400 ml-1">Todavía no tiene plantilla de contrato. Asigná una con «Asignar».</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">{plantillasElegidas.map((p) => chip(String(p._id), p.name, `/contratos-frame?edit=${p._id}`))}</div>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {encabezado('Plantilla | Release', releasesElegidos.length + releasesGenerales.length, () => setVentanaAsignar('releases'))}
                    {releasesElegidos.length + releasesGenerales.length === 0 ? (
                      <p className="text-[11px] text-gray-500 dark:text-gray-400 ml-1">Ningún release le toca a este contrato.</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {releasesElegidos.map((r) => chip(r._id, r.name, `/releases?edit=${r._id}`))}
                        {releasesGenerales.map((r) => chip(r._id, r.name, `/releases?edit=${r._id}`, true))}
                      </div>
                    )}
                    <p className="text-[11px] text-gray-500 dark:text-gray-400 ml-1">
                      {releasesElegidos.length > 0 ? 'Este contrato lleva sólo el release asignado.' : 'Sin releases asignados, lleva los que no están asignados a ningún contrato (en gris).'}
                    </p>
                  </div>
                  <VentanaAsignar
                    abierta={ventanaAsignar === 'contratos'}
                    onCerrar={() => setVentanaAsignar(null)}
                    titulo="Plantilla | Contrato"
                    opciones={plantillas
                      .filter((p) => p.isActive !== false || plantillasAsignadas.includes(String(p._id)))
                      .map((p) => {
                        const otros = contratosDePlantilla(p).filter((c) => c !== editando?._id);
                        const nombresOtros = otros.map((c) => contratos.find((x) => x._id === c)?.name).filter(Boolean);
                        return { id: String(p._id), nombre: p.name, nota: nombresOtros.length ? `También en: ${nombresOtros.join(', ')}` : undefined };
                      })
                      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }))}
                    valor={plantillasAsignadas}
                    onChange={setPlantillasAsignadas}
                    unico
                  />
                  <VentanaAsignar
                    abierta={ventanaAsignar === 'releases'}
                    onCerrar={() => setVentanaAsignar(null)}
                    titulo="Plantilla | Release"
                    opciones={releasesActivos
                      .concat(releases.filter((r) => r.isActive === false && releasesAsignados.includes(r._id)))
                      .map((r) => {
                        const otros = (r.contratoIds || []).map(String).filter((c) => c !== editando?._id);
                        const nombresOtros = otros.map((c) => contratos.find((x) => x._id === c)?.name).filter(Boolean);
                        const nota = !(r.contratoIds || []).length ? 'Sin contratos asignados: lo llevan los contratos que no eligieron ningún release. Si lo marcás, pasa a ir sólo con los contratos elegidos.' : nombresOtros.length ? `También en: ${nombresOtros.join(', ')}` : undefined;
                        return { id: r._id, nombre: r.name, nota };
                      })
                      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }))}
                    valor={releasesAsignados}
                    onChange={setReleasesAsignados}
                    unico
                  />
                </>
              );
            })()}

            {(() => {
              const misPlantillaIds = editando ? plantillaIdsDe(editando._id) : [];
              const estadosImpositivos = estados.filter((e) => e.data?.esImpositivo);
              const estadosRegulares = estados.filter((e) => !e.data?.esImpositivo && (e.data?.contratoFrameIds || []).length > 0);
              const estadosGlobales = estados.filter((e) => !e.data?.esSolicitud && (e.data?.contratoFrameIds || []).length === 0);
              /** Los estados de firma no se pueden elegir en un tipo que no manda nada a firmar. */
              const bloqueadoPorFirma = (e: InfoItem) => !enviaAFirmar && esEstadoDeFirma(e);
              const regularesElegibles = estadosRegulares.filter((e) => !bloqueadoPorFirma(e));
              const globalesDeFirma = estadosGlobales.filter(bloqueadoPorFirma);
              const estadosNoGlobales = estadosImpositivos.length + estadosRegulares.length;
              /*
                LAS PLANTILLAS COMPARTIDAS. Los estados se vinculan a la plantilla, no al tipo: si una
                plantilla de este tipo la usa otro tipo más, cambiar los estados acá los cambia para los
                dos. Se dice cuáles, para que no sea una sorpresa.
              */
              const otrosTipos = editando
                ? [...new Set(plantillasDe(editando._id).flatMap((p) => contratosDePlantilla(p)).filter((id) => id !== editando._id))].map((id) => contratos.find((c) => c._id === id)?.name || 'otro tipo')
                : [];
              return (
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">
                    Estados
                    {misPlantillaIds.length > 0 ? <span className="ml-1.5 normal-case tracking-normal text-gray-500 dark:text-gray-400">({form.estadoIds.length} de {estadosNoGlobales})</span> : null}
                  </label>
                  {misPlantillaIds.length === 0 ? (
                    /* Sin botón propio: el de arriba ya lleva al mismo lugar. Acá solo se explica */
                    /* por qué esta sección está vacía y qué la va a llenar. */
                    <div className="space-y-3">
                      <p className="text-[11px] text-gray-500 dark:text-gray-400 ml-1">Vas a poder elegir sus Estados una vez que le asignes una Plantilla.</p>
                      {bloqueImportes}
                      {bloqueFranco}
                      {bloqueFormasPago}
                      {bloqueFirma}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {otrosTipos.length > 0 && (
                        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
                          Su plantilla también la usa{otrosTipos.length === 1 ? '' : 'n'} <strong>{otrosTipos.join(', ')}</strong>. Los estados van con la plantilla: lo que cambies acá cambia también para {otrosTipos.length === 1 ? 'ese tipo' : 'esos tipos'}.
                        </p>
                      )}
                      {estadosImpositivos.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-semibold text-purple-700 dark:text-purple-300 ml-1 flex items-center gap-1.5">
                            <FontAwesomeIcon icon={faFileInvoiceDollar} className="h-2.5 w-2.5" />
                            Estados impositivos — uno de los dos, siempre
                          </p>
                          <p className="text-[11px] text-gray-500 dark:text-gray-400 ml-1">
                            Todo tipo de contrato declara uno: si no es un alta temprana ante ARCA, es una locación de servicios.
                          </p>
                          <div className="rounded-lg border border-purple-200 dark:border-purple-800/60 divide-y divide-purple-100 dark:divide-purple-800/40 overflow-hidden">
                            {estadosImpositivos.map((estado) => {
                              const checked = form.estadoIds.includes(estado._id);
                              return (
                                <label key={estado._id} className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-purple-50 dark:hover:bg-purple-900/10 transition-colors">
                                  <input type="radio" name="estado-impositivo" checked={checked} onChange={() => elegirEstadoImpositivo(estado._id)} className="rounded-full border-gray-300 text-purple-600 focus:ring-purple-500 cursor-pointer" />
                                  <EstadoBadge name={estado.name} className="text-[10px]" />
                                  <EstadoSecundarioBadge estado={estado} className="text-[10px]" />
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/*
                        LOS CÓDIGOS ARCA, revelados por el estado que se acaba de elegir.

                        Estaban en una pestaña ANTERIOR a esta, así que se pedían antes de que nadie
                        hubiera decidido si hacían falta. Acá se leen como lo que son: la consecuencia
                        de haber elegido un estado de alta temprana.
                      */}
                      {generaAlta ? (
                        <div ref={bloqueArcaRef} className="animate-fadeIn">
                          <p className="text-[11px] text-indigo-700 dark:text-indigo-300 ml-1 mb-1.5">
                            El estado «{estadoImpositivo?.name}» requiere alta temprana ante ARCA — completá los códigos para la generación del TXT.
                          </p>
                  <div className="space-y-3 p-3 rounded-lg border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/40 dark:bg-indigo-900/10">
                    <div className="flex items-center gap-1.5">
                      <FontAwesomeIcon icon={faFileInvoiceDollar} className="h-3.5 w-3.5 text-indigo-500" />
                      <p className="text-xs font-bold text-indigo-700 dark:text-indigo-300 uppercase tracking-widest">Códigos ARCA (Alta masiva)</p>
                      {/*
                        La explicación del bloque, detrás del ⓘ de SU título.

                        Decía «dejalos en blanco si no aplican», y eso dejó de ser cierto: si el estado
                        impositivo es de alta temprana, los tres son obligatorios y sin ellos el TXT no
                        se genera. Vacíos, el modal de Datos ARCA de cada persona los muestra en ámbar
                        con «sin cargar en el tipo de contrato» y el botón de descargar queda gris.

                        Se nombran las POSICIONES porque es lo que permite cruzarlas con la vista previa
                        del registro, y porque un código en la posición equivocada lo rechaza ARCA sin
                        decir cuál.
                      */}
                      <span
                        title={
                          'Los tres códigos que este tipo de contrato aporta al TXT de «Alta masiva» de ARCA: modalidad de contrato (posiciones 17-19), tipo de servicio (107-109) y modalidad de liquidación (73).\n\n' +
                          'Son específicos del convenio y la modalidad de este tipo, y valen para TODOS los contratos que lo usan: cargarlos una vez acá evita tipearlos por persona. Por eso mismo, cambiarlos alcanza a todas.\n\n' +
                          'Si el estado impositivo de este tipo es de alta temprana, los tres son obligatorios: sin ellos no se puede generar el TXT de ninguna de esas personas.\n\n' +
                          'La actividad del domicilio NO va acá: depende del domicilio de explotación y de la empleadora, y se carga en la ficha de la empresa, en ARCA → Domicilios de Explotación.'
                        }
                        className="text-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 cursor-help">
                        <FontAwesomeIcon icon={faCircleInfo} className="h-3 w-3" />
                      </span>
                    </div>

                    <div className="space-y-3">
                      <SelectorCodigoArca
                        label="Modalidad de contrato"
                        sufijoLabel="(3 díg.)"
                        items={modalidadesOfrecidas}
                        cargando={cargandoArca}
                        value={form.afipModalidadContrato}
                        onChange={(c) => setForm((p) => ({ ...p, afipModalidadContrato: c }))}
                        formatCodigo={pad3}
                        placeholder="Sin elegir — ej. 008 tiempo completo indeterminado"
                        vacioHint="El catálogo de Modalidades de Contrato está vacío. Se siembra en Configuración → ARCA → Modalidades de Contrato."
                      />
                {errorCodigo('afipModalidadContrato')}

                      {/*
                        EL GRUPO ES EL FILTRO DE LA LISTA DE ABAJO, y por eso vive ADENTRO de ella.

                        Era un campo par de los otros tres: mismo recuadro, misma etiqueta, y un sufijo
                        «(no va al TXT)» aclarando que no era como ellos. Esa aclaración es la prueba de
                        que estaba en el lugar equivocado — un control que solo recorta una lista
                        pertenece a esa lista. Afuera se leía como un cuarto código del alta, y el
                        formulario incluso lo exigía para guardar, como si se guardara.

                        Sigue haciendo exactamente lo mismo: filtra por `t.grupo`, arranca en lo que
                        hubiera, se puede volver a «todos», y no se persiste ni viaja al TXT.
                      */}
                      <SelectorCodigoArca
                        label="Tipo de servicio"
                        sufijoLabel={grupoTipoServicio && hayGruposCargados ? `(3 díg. · ${tiposServicioFiltrados.length} del grupo)` : '(3 díg.)'}
                        items={tiposServicioFiltrados}
                        cargando={cargandoArca}
                        value={form.afipTipoServicio}
                        onChange={(c) => setForm((p) => ({ ...p, afipTipoServicio: c }))}
                        formatCodigo={pad3}
                        placeholder="Sin elegir — ej. 000 servicios comunes continuos"
                        vacioHint="El catálogo de Tipos de Servicio está vacío. Se siembra en Configuración → ARCA → Tipos de Servicio."
                        filtro={
                          <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white/70 dark:bg-gray-900/40 px-2.5 py-2 space-y-1.5">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">Filtrar por grupo</span>
                              {/*
                                El ⓘ del grupo, que se había quedado sin explicación al mudarse acá adentro.

                                Contesta las dos cosas que se preguntan: para qué sirve —hay nombres
                                repetidos entre grupos y el grupo es lo que los separa— y por qué no
                                aparece entre los códigos que se guardan, que es lo que uno se pregunta
                                al no encontrarlo donde estaba.
                              */}
                              <span
                                title={
                                  `Acota la lista de tipos de servicio a los de un grupo. Hoy hay ${tiposServicio.length} en total y 49 nombres se repiten entre grupos: el mismo texto con dos códigos distintos, y el grupo es lo único que los separa.\n\n` +
                                  'NO se guarda ni viaja al TXT. Es solo una ayuda para encontrar el tipo de servicio de esta lista; lo que queda guardado en el contrato es el tipo que elijas, no el grupo.\n\n' +
                                  'Antes era un campo aparte, arriba de los códigos, y el formulario lo exigía para guardar. Se movió acá porque es lo que hace: filtrar esta lista.'
                                }
                                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 cursor-help"
                              >
                                <FontAwesomeIcon icon={faCircleInfo} className="h-3 w-3" />
                              </span>
                            </div>
                            <label className="flex items-center gap-2 min-w-0">
                              <span className="sr-only">Grupo de tipo de servicio</span>
                              <select
                                value={grupoTipoServicio}
                                onChange={(e) => setGrupoTipoServicio(e.target.value)}
                                className="min-w-0 flex-1 text-[12px] rounded-lg bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 px-2 py-1.5 outline-none focus:ring-2 focus:ring-blue-500/30"
                              >
                                <option value="">Todos los tipos de servicio</option>
                                {gruposTipoServicio.map((g) => {
                                  const codigo = String(g.externalId || '').trim();
                                  return (
                                    <option key={codigo} value={codigo}>
                                      {codigo} · {g.name}
                                    </option>
                                  );
                                })}
                              </select>
                              <span className="text-[10.5px] text-gray-400 dark:text-gray-500 shrink-0 hidden sm:inline">no va al TXT</span>
                            </label>
                            {/* El aviso SÍ queda a la vista: no es una explicación, es algo que hay que ir
                                a arreglar para que el filtro sirva. */}
                            {!hayGruposCargados && (
                              <p className="text-[11px] text-amber-700 dark:text-amber-400 flex items-start gap-1.5">
                                <FontAwesomeIcon icon={faTriangleExclamation} className="h-2.5 w-2.5 mt-1 shrink-0" />
                                Todavía ningún tipo de servicio tiene grupo cargado, así que el filtro no se aplica. Clasificalos en Configuración → ARCA → Tipos de Servicio.
                              </p>
                            )}
                          </div>
                        }
                      />
                {errorCodigo('afipTipoServicio')}

                      <SelectorCodigoArca
                        label="Modalidad de liquidación"
                        sufijoLabel="(1 díg.)"
                        items={modalidadesLiqOfrecidas(modalidadesLiq, form.afipModalidadLiquidacion)}
                        cargando={cargandoArca}
                        value={form.afipModalidadLiquidacion}
                        onChange={(c) => setForm((p) => ({ ...p, afipModalidadLiquidacion: c }))}
                        formatCodigo={pad1}
                        placeholder="Sin elegir — ej. 1 por mes"
                        vacioHint="Ninguna modalidad de liquidación tiene definida su retribución pactada. Se define en Configuración → ARCA → Modalidades de Liquidación."
                      />
                {errorCodigo('afipModalidadLiquidacion')}
                    </div>
                  </div>
                        </div>
                      ) : (
                        /*
                          Los códigos NO se borran al cambiar de estado.

                          Borrarlos sería perder trabajo por haber probado otra opción, y volver atrás
                          obligaría a cargarlos de nuevo. Se conservan, se guardan, y simplemente no
                          viajan al TXT — que es lo que decide el estado, no la presencia del dato.
                        */
                        hayCodigosCargados && (
                          <p className="text-[11px] text-gray-500 dark:text-gray-400 ml-1 flex items-start gap-1.5 animate-fadeIn">
                            <FontAwesomeIcon icon={faCircleInfo} className="h-2.5 w-2.5 mt-1 shrink-0" />
                            Los códigos ARCA cargados se conservan, pero no se usan con este estado.
                          </p>
                        )
                      )}

                      {bloqueImportes}
                      {bloqueFranco}
                      {bloqueFormasPago}
                      {bloqueFirma}

                      <div>
                        <div className="flex items-center justify-between gap-2 ml-1">
                          <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-widest">Estados no impositivos</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setForm((p) => ({ ...p, estadoIds: [...p.estadoIds.filter((id) => !estadosRegulares.some((e) => e._id === id)), ...regularesElegibles.map((e) => e._id)] }))}
                              disabled={regularesElegibles.length === 0 || regularesElegibles.every((e) => form.estadoIds.includes(e._id))}
                              className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-40 disabled:no-underline disabled:cursor-not-allowed"
                            >
                              Seleccionar todos
                            </button>
                            <span className="text-gray-300 dark:text-gray-600">·</span>
                            <button
                              type="button"
                              onClick={() => setForm((p) => ({ ...p, estadoIds: p.estadoIds.filter((id) => !estadosRegulares.some((e) => e._id === id)) }))}
                              disabled={!estadosRegulares.some((e) => form.estadoIds.includes(e._id))}
                              className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 hover:underline disabled:opacity-40 disabled:no-underline disabled:cursor-not-allowed"
                            >
                              Limpiar
                            </button>
                          </div>
                        </div>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 ml-1 mb-1.5 mt-0.5">
                          Se aplica a todas las Plantillas de este Contrato. Los Estados sin ningún tipo marcado se ofrecen siempre y no se pueden restringir acá.
                        </p>
                        {!enviaAFirmar && (estadosQuitadosPorFirma.length > 0 || globalesDeFirma.length > 0 || estadosRegulares.some(bloqueadoPorFirma)) && (
                          <div className="flex items-start gap-1.5 ml-1 mb-1.5 text-[11px] text-amber-600 dark:text-amber-400">
                            <FontAwesomeIcon icon={faTriangleExclamation} className="h-3 w-3 mt-0.5 shrink-0" />
                            <span>
                              Este tipo no manda nada a firmar: los estados vinculados a firma no se pueden elegir.
                              {estadosQuitadosPorFirma.length > 0 && <> Se quitaron {estadosQuitadosPorFirma.join(', ')}{otrosTipos.length > 0 ? ` (también para ${otrosTipos.join(', ')}, que comparte${otrosTipos.length === 1 ? '' : 'n'} la plantilla)` : ''}.</>}
                              {globalesDeFirma.length > 0 && <> {globalesDeFirma.map((e) => e.name).join(', ')} se {globalesDeFirma.length === 1 ? 'ofrece' : 'ofrecen'} en todos los tipos: asignale tipos de contrato en Estados para poder excluirlo de éste.</>}
                            </span>
                          </div>
                        )}
                        <div className="max-h-52 overflow-auto rounded-lg border border-gray-200 dark:border-gray-700 divide-y divide-gray-100 dark:divide-gray-700/60">
                          {estadosRegulares.length === 0 && estadosGlobales.length === 0 ? (
                            <p className="px-3 py-3 text-sm text-gray-500">No hay más estados cargados.</p>
                          ) : (
                            <>
                              {estadosRegulares.map((estado) => {
                                const checked = form.estadoIds.includes(estado._id);
                                const bloqueado = bloqueadoPorFirma(estado);
                                return (
                                  <label
                                    key={estado._id}
                                    title={bloqueado ? 'Vinculado a firma: requiere que se envíe a firmar algo (Envío a firmar)' : undefined}
                                    className={`flex items-center gap-3 px-3 py-2 transition-colors ${bloqueado ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/40'}`}
                                  >
                                    <input type="checkbox" checked={checked && !bloqueado} disabled={bloqueado} onChange={() => toggleEstado(estado._id)} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:cursor-not-allowed" />
                                    <EstadoBadge name={estado.name} className="text-[10px]" />
                                    {bloqueado && <span className="ml-auto text-[10px] text-gray-500 dark:text-gray-400 whitespace-nowrap">requiere firma</span>}
                                  </label>
                                );
                              })}
                              {estadosGlobales.map((estado) => (
                                <label key={estado._id} className="flex items-center gap-3 px-3 py-2 opacity-60 cursor-not-allowed" title="Se aplica a todos los tipos de contrato">
                                  <input type="checkbox" checked disabled className="rounded border-gray-300 text-blue-600 cursor-not-allowed" />
                                  <EstadoBadge name={estado.name} className="text-[10px]" />
                                  <span className="ml-auto text-[10px] text-gray-500 dark:text-gray-400 whitespace-nowrap">todos</span>
                                </label>
                              ))}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* El mismo bloque que Proyecto y Usuario, y al final: ver `components/ui/BloqueEstado`. */}
            <BloqueEstado activo={form.isActive} onChange={(activo) => setForm((p) => ({ ...p, isActive: activo }))} />
          </div>
          </div>
        </div>
      </Modal>

      <InfoModal
        isOpen={showImportesInfo}
        onClose={() => setShowImportesInfo(false)}
        title="Importes en 0"
        size="sm"
        zIndex={120}
        actions={[{ label: 'Entendido', onClick: () => setShowImportesInfo(false), variant: 'primary' }]}
      >
        <div className="space-y-3 text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
          <p>Para quien cambia un día de franco por uno de trabajo (por ejemplo, trabaja de lunes a sábado y en vez del sábado va el domingo): ese día no se paga. Todos los importes del contrato van en cero y no se pueden editar.</p>
        </div>
      </InfoModal>
      <InfoModal
        isOpen={showTiempoIndetInfo}
        onClose={() => setShowTiempoIndetInfo(false)}
        title="Es tiempo indeterminado"
        size="sm"
        zIndex={120}
        actions={[{ label: 'Entendido', onClick: () => setShowTiempoIndetInfo(false), variant: 'primary' }]}
      >
        <div className="space-y-3 text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
          <p>
            Indica que este tipo de contrato <strong>no tiene una fecha de fin fija</strong>: es un contrato por tiempo indeterminado, no uno a plazo.
          </p>
          <p>
            Al elegir este Contrato en <strong>Agregar/Configurar miembro</strong>, el campo <strong>Fecha de baja</strong> se deja vacío y el contrato queda <strong>vigente</strong> hasta que se le cargue una baja manualmente.
          </p>
        </div>
      </InfoModal>

      <InfoModal
        isOpen={showModoFechasInfo}
        onClose={() => setShowModoFechasInfo(false)}
        title="Cómo se eligen las fechas"
        size="sm"
        zIndex={120}
        actions={[{ label: 'Entendido', onClick: () => setShowModoFechasInfo(false), variant: 'primary' }]}
      >
        <div className="space-y-3 text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
          <p>
            Decide qué calendario se usa al pedir el alta con este tipo de contrato, en la <strong>Solicitud de Contratación</strong>.
          </p>
          <p>
            <strong>Período</strong>: «Desde» y «Hasta», y adentro se marcan los días de la semana que trabaja. Es lo habitual, para alguien que entra por un tiempo.
          </p>
          <p>
            <strong>Días sueltos</strong>: un calendario donde se pintan los días uno por uno, como en Vacaciones. Se pueden marcar de a uno —un solo día también— y <strong>cada día marcado es una jornada</strong>. Es para lo que se contrata por día: una cobertura, tres días de rodaje salteados. Un período ahí mentiría, porque diría que trabaja todo el tramo.
          </p>
        </div>
      </InfoModal>

      <InfoModal
        isOpen={showFirmaInfo}
        onClose={() => setShowFirmaInfo(false)}
        title="Envío a firmar"
        size="sm"
        zIndex={120}
        actions={[{ label: 'Entendido', onClick: () => setShowFirmaInfo(false), variant: 'primary' }]}
      >
        <div className="space-y-3 text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
          <p>
            <strong>Se envía a firmar el contrato:</strong> activado, en Contratos del proyecto y en Generar Documentos se puede generar y descargar el contrato de este tipo para enviarlo a firmar. Desactivado, en su lugar se muestra <strong>"No se envía a firmar"</strong>.
          </p>
          <p>
            <strong>Se envía a firmar el release:</strong> lo mismo para el release. El tipo de release tiene su propio «Se envía a firmar»: el release va a firma sólo si lo piden <strong>los dos</strong>.
          </p>
          <p>
            <strong>Se envía a firmar el alta de ARCA:</strong> aparece sólo si el estado impositivo es de alta temprana (Pedido de ARCA). Activado, el documento del alta ya cargado se suma al envío a firmar; desactivado, el alta no se manda.
          </p>
          <p>
            <strong>Valida el CUIT en ARCA antes de Contratos:</strong> aparece sólo si el estado impositivo es de constancia de CUIT (Servicios). Activado, el contrato pasa por Trámite impositivo y no llega a Contratos hasta que el Padrón de ARCA diga que el CUIT está activo. Desactivado, el contrato que no se firma nace directamente en Contratos: es para Servicios Adicional e Intercambio, donde la persona ya tiene una Jornada vigente y nadie factura.
          </p>
        </div>
      </InfoModal>
    </div>
  );
});
ContractTypesTab.displayName = 'ContractTypesTab';

export default ContractTypesTab;
