import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAuthStore } from '../stores/authStore';
import { ClientSelector } from './ClientSelector';
import { ClientContextMenu } from './ClientContextMenu';
import { EmpresaSelector } from './EmpresaSelector';
import { EmpresaContextMenu } from './EmpresaContextMenu';
import { Link, useLocation } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBolt, faPaperPlane, faXmark, faBars, faRightFromBracket, faUsers, faUserGear, faBuilding, faArrowUpRightFromSquare, faCalendar, faCog, faUser, faUserShield, faChevronDown, faChevronRight, faFileText, faShoppingCart, faFilePdf, faUsersGear, faLayerGroup, faUmbrellaBeach, faUserTag, faBriefcase, faFileContract, faClock, faListCheck, faBuildingColumns, faEarthAmericas, faBriefcaseMedical, faPiggyBank, faIdCard, faRocket, faLandmark, faPlug, faLocationDot, faSitemap, faIndustry, faShieldHeart, faTag, faPeopleGroup, faStar, faDatabase, faUserPlus, faFileSignature, faToggleOn, faRankingStar, faCalendarXmark, faFileArrowDown, faMoneyBillTransfer, faHouseLaptop, faScaleBalanced } from '@fortawesome/free-solid-svg-icons';
import { usePermisoInactivo } from '../stores/permisosInactivosStore';
import { usePuedeAbrir } from '../hooks/usePuedeAbrir';
import { faDropbox } from '@fortawesome/free-brands-svg-icons';
import { Logo } from '../components/ui/Logo';
import axios from '../api/axiosConfig';
import { SettingsModal } from './SettingsModal';
import { useClientContextStore } from '../stores/clientContextStore';
import { useEmpresaContextStore } from '../stores/empresaContextStore';
import { createNavbarEventListener } from '../utils/navbarEvents';
import { BANDEJAS, BANDEJAS_DEL_FLUJO, MODULO_CONTRATOS, RUTA_CONTRATOS_TODOS, contadorDeBandeja, sumaAccionable } from '../config/bandejasContratacion';
import { useContadoresContratacionStore } from '../stores/contadoresContratacionStore';
import { RUTAS_REGLAS_VACACIONES, SECCIONES_REGLAS_VACACIONES } from '../config/seccionesReglasVacaciones';
import { RUTAS_VACACIONES, SECCIONES_VACACIONES, RUTA_CAMPANIAS, nombreCortoDeCampania } from '../config/seccionesVacaciones';
import { campaniasVacacionesAPI } from '../api/campaniasVacaciones';
import { pasosDeFlujo, PERMISO_FLUJO, RUTA_TODAS_LAS_VACACIONES, RUTA_TODOS_LOS_PEDIDOS, TODOS_DEL_FLUJO, type EntidadFlujo } from '../config/flujoFirma';
import { useFlujoFirmaStore } from '../stores/flujoFirmaStore';
import { SECCIONES_COMPENSATORIOS } from '../config/seccionesCompensatorios';
import { compensatoriosAPI } from '../api/compensatorios';
import { ITEMS_DE_TODOS, RUTAS_DE_TODOS, numeroDeItem, useNumerosDeTodos } from './contratos/PestanasContratos';

interface AdminCounts {
  clients: number;
  tenants: number;
  roles: number;
  users: number;
  areas: number;
  projects: number;
}

/**
 * Subgrupo "Plantillas" (dentro de Configuración): agrupa las plantillas de documentos.
 *
 * EL ORDEN DE ESTE ARRAY NO ES EL DEL MENÚ: todo el menú se ordena alfabéticamente al armarse. Acá
 * el array solo dice QUÉ rutas caen en el subgrupo.
 */
// Prerrequisito de las demás plantillas. Eso lo explica su propia pantalla; en el menú entra por su
// nombre, como el resto: quien recorre una lista busca una palabra, no una dependencia.
const MEMBRETE_PATH = '/empresas-membretes';
/**
 * Cómo se llaman los archivos que salen de esas plantillas. Va en el mismo subgrupo porque es
 * transversal a todas: contratos, releases, pedidos y vacaciones.
 */
const NOMENCLATURA_PATH = '/nomenclatura-archivos';
const PLANTILLAS_PATHS = [MEMBRETE_PATH, '/pdfs', '/pdfs-vacaciones', '/contratos-frame', '/releases', NOMENCLATURA_PATH];

/**
 * Subgrupo "ARCA" (dentro de Configuración): todo lo que depende del organismo (ex AFIP).
 *
 * El orden de este array NO es el del menú —los ítems se ordenan alfabéticamente dentro de cada uno
 * de sus dos bloques—; el array dice qué rutas pertenecen al subgrupo y cuáles son nomencladores.
 *
 * Empresas NO va acá, aunque tenga datos de ARCA adentro (sucursales y obra social por defecto):
 * es una entidad transversal —de sus ~18 campos solo 3 son del organismo, y además alimenta
 * contratos, releases, membretes, pedidos y vacaciones—, y su pantalla hermana de membretes
 * ("Plantillas | Empresa/s | Membrete/s y firma") es la MISMA `Company` pero vive en el subgrupo
 * Plantillas. Meterla acá diría que es configuración del organismo y partiría la misma entidad en
 * dos grupos del menú. Para llegar desde ARCA, el ABM de Sucursales ya remite a Empresas.
 */
/*
 * Configuración → ARCA queda SOLO con lo universal.
 *
 * ARCA parte sus datos en dos: "Datos del Empleador" (por CUIT) y los nomencladores del organismo
 * (iguales para todos). Lo primero se mudó al contexto Empresa —obras sociales registradas,
 * convenios registrados, domicilios de explotación— porque son un SUBCONJUNTO por empleadora y
 * mezclarlos con el universo hacía creer que "la" lista era una sola.
 *
 * Lo que queda acá se importa una vez y casi no se toca.
 *
 * CONVENIOS Y CATEGORÍAS TAMBIÉN SON NOMENCLADORES y van arriba de la raya, con el resto. Estaban
 * abajo porque además de la tabla del organismo tienen grupos y escalas salariales —que son del
 * convenio, iguales para todas las empleadoras que lo registren—; pero eso los hace nomencladores
 * *con más cosas*, no otra categoría de pantalla, y abajo quedaban mezclados con lo que no se edita.
 *
 * Debajo de la raya queda solo lo que NO es un catálogo: las dos conexiones y las dos guías.
 *
 * Sigue sin haber ABM de Puesto Desempeñado ni Situación de Revista: no son campos del registro de
 * 130.
 *
 * "Actividades" sí está, pero es un DICCIONARIO y no un nomenclador del que se elija: lo que un
 * contrato puede declarar sale, y solo, de las actividades del domicilio. El catálogo existe para
 * autocompletar el código y normalizar la descripción al cargarlas ahí. Por eso va pegado a
 * Domicilios de Explotación y comparte su permiso.
 */
const ARCA_NOMENCLADOR_PATHS = ['/obras-sociales', '/arca/sucursales', '/arca/actividades', '/arca/tipos-servicio', '/arca/grupos-tipo-servicio', '/arca/modalidades-contratacion', '/arca/modalidades-liquidacion', '/arca/puestos-desempenados', '/arca/situaciones-revista', '/arca/situaciones-baja', '/arca/catalogo', '/arca/fuentes-paritaria', '/convenios', '/arca/categorias'];
/**
 * La Conexión va DEBAJO DE LA RAYA, con lo que no es nomenclador, y ahí entra por su nombre.
 *
 * Estuvo primera "porque es el prerrequisito de todo lo demás": cierto en el orden de lectura, pero
 * irrelevante en un menú — se configura una vez y no se vuelve a tocar. Lo que importa es que no es
 * un nomenclador y no tiene que leerse como uno más de esa lista; de eso se ocupa la raya, no la
 * posición.
 */
const ARCA_CONEXION_PATH = '/afip';
/**
 * La otra conexión: la que valida obras sociales.
 *
 * Son DOS y funcionan distinto — una habla con un webservice y trae datos del contribuyente; la otra
 * abre un navegador en el servidor y lee la obra social de un trabajador—. Estaban en una sola
 * pantalla y no se entendía cuál hacía qué. Van pegadas y con el mismo prefijo para que se lean como
 * lo que son: dos conexiones del mismo organismo, no dos módulos distintos.
 */
const ARCA_CONEXION_OS_PATH = '/arca/conexion-obras-sociales';
/** Las dos juntas, para el subgrupo «Conexión» que las agrupa adentro de ARCA. */
const ARCA_CONEXION_PATHS = [ARCA_CONEXION_PATH, ARCA_CONEXION_OS_PATH];
/**
 * "Cómo funciona" va debajo de la raya, con lo que no es nomenclador.
 *
 * No es un nomenclador ni una configuración: no se toca nada ahí. Es la explicación de la cadena
 * —qué depende de qué y en qué orden hay que cargarlo—, que no se deduce de ninguna de las pantallas
 * de arriba porque cada una muestra solo su pedazo.
 */
const ARCA_COMO_FUNCIONA_PATH = '/arca/como-funciona';
/** Guía del único trámite del módulo que sale de la app: la validación de obras sociales. */
const ARCA_GUIA_OS_PATH = '/arca/guia-obras-sociales';
/** El horario de las Altas Automáticas (a qué hora y con cuánta anticipación se presentan solas). */
const ARCA_ALTAS_AUTO_PATH = '/arca/altas-automaticas';
/** El horario de la descarga automática de constancias de alta temprana (va debajo de Altas Automáticas). */
const ARCA_CONSTANCIAS_AUTO_PATH = '/arca/descarga-constancias';
const ARCA_PATHS = [...ARCA_NOMENCLADOR_PATHS, ARCA_CONEXION_PATH, ARCA_CONEXION_OS_PATH, ARCA_COMO_FUNCIONA_PATH, ARCA_GUIA_OS_PATH];

/**
 * Subgrupo «Automatizaciones» (dentro de Configuración, 28/11/2026, pedido del usuario): todo lo que la
 * plataforma hace sola, en un lugar. Las dos de Contratación (generación y envío de documentos, validación del
 * CUIT), las dos de ARCA (altas automáticas y descarga de constancias, que estaban al final del grupo ARCA) y el
 * envío a la firma de Dropbox Sign (su pestaña «Envío»). Cada ítem lleva adelante de quién es («ARCA ·», …) y van
 * alfabéticos, así quedan juntos los del mismo módulo.
 */
const AUTOMATIZACION_DOCUMENTOS_PATH = '/automatizaciones/generacion-documentos';
const AUTOMATIZACION_CUIT_PATH = '/automatizaciones/validacion-cuit';
const ENVIO_FIRMA_PATH = '/dropbox-sign?tab=envio';
const AUTOMATIZACIONES_PATHS = [AUTOMATIZACION_DOCUMENTOS_PATH, AUTOMATIZACION_CUIT_PATH, ARCA_ALTAS_AUTO_PATH, ARCA_CONSTANCIAS_AUTO_PATH, ENVIO_FIRMA_PATH];

/** ABM de Empresas. La ficha de cada una cuelga del mismo grupo: ver `empresasGroup`. */
const EMPRESAS_PATH = '/empresas';

/**
 * USUARIOS, ÁREAS, TURNOS Y ROLES EMPRESA VIVEN EN ADMIN GENERAL. Roles se queda en Configuración.
 *
 * Estaban los cinco juntos en un subgrupo «Usuarios» dentro de Configuración, con el argumento de que
 * son catálogos con los que se clasifica a una persona. La práctica dijo otra cosa: a cuatro de los
 * cinco se entra todos los días —se da de alta gente, se le asigna un área y un turno, se le pone el
 * rol con el que figura en la empresa— y eso es trabajo, no configuración. Quedaban dos clicks abajo
 * de un grupo plegado, al lado de nomencladores que se tocan una vez por año.
 *
 * El que sí es configuración es ROLES: define qué puede ver y hacer cada perfil dentro de la app. Se
 * define una vez, se revisa cuando entra alguien nuevo, y equivocarlo abre o cierra pantallas. Ése se
 * queda donde se toca poco y con cuidado.
 *
 * La división que quedó es la misma de siempre, aplicada bien: en Admin GENERAL lo que se opera, en
 * Configuración lo que se define.
 */
const USUARIOS_PATH = '/users';
/**
 * Subgrupo «Usuarios» de Admin GENERAL. `/roles` NO está: ése tiene el suyo en Configuración.
 *
 * En ESTE orden, no alfabético (06/12/2026, pedido del usuario): Áreas y Turnos pegados —son el par con el que
 * se ubica a una persona en un proyecto—, después Roles Empresa, Colaboradores (/users) y Modalidades al final.
 * (Colaboradores cerraba la lista antes de llamarse así; el usuario pidió después Modalidades al final.)
 */
const USUARIOS_PATHS_GENERAL = ['/areas', '/shifts', '/roles-empresa', USUARIOS_PATH, '/modalidades'];

/**
 * Subgrupo «Contratación» de Admin GENERAL: las BANDEJAS del circuito y lo que lo acompaña.
 *
 * Desde el 11/11/2026 (pedido del usuario) los pasos de «Gestión de Contratos» dejaron de ser
 * pestañas adentro de una página y son ítems de acá, cada uno con su número. Tres bloques con título:
 *
 *  · FLUJO: las bandejas, en el ORDEN DEL CIRCUITO y numeradas (ver `config/bandejasContratacion.ts`).
 *    Es la excepción al alfabético del resto del menú: acá el orden es el dato.
 *  · GESTIÓN: lo que se hace sobre contratos que ya existen.
 *  · AUTOMATIZACIONES Y ARCHIVO: lo que corre solo, y dónde queda lo firmado.
 */
/*
  LOS TRES MÓDULOS IGUAL (13/12/2026, pedido del usuario: «que diga otra cosa en vez de Todos, igual para todo, prolijo
  y sencillo»): Contratación, Vacaciones y Pedidos tienen el mismo bloque «Gestión» —la lista completa, «Listado», y lo
  que se consulta o se administra sobre lo que ya existe— y el mismo «Flujo» (los pasos numerados); en Contratación
  cierra «Automatizaciones y archivo». ORDEN (13/12/2026, pedido del usuario): primero «Flujo», después «Gestión». Hasta hoy la lista era «Todos» / «Todas» sin rótulo y, en Contratación, un subgrupo
  plegable. El nombre del ítem es exactamente lo que dice el título de la pantalla después de «Módulo |».
*/
const CONTRATACION_BLOQUES: { titulo: string; paths: string[] }[] = [
  { titulo: 'Flujo', paths: BANDEJAS_DEL_FLUJO.map((b) => b.ruta) },
  { titulo: 'Gestión', paths: [RUTA_CONTRATOS_TODOS] },
  { titulo: 'Automatizaciones y archivo', paths: ['/admin/validacion-obras-sociales', '/admin/presentaciones-arca', '/admin/descargas-arca', '/admin/bajas-automaticas-arca', '/documents', '/admin/plantillas-equipo', '/admin/contratos-sin-dias'] },
];
const CONTRATACION_PATHS = CONTRATACION_BLOQUES.flatMap((b) => b.paths);
/**
 * Subgrupo «Usuarios» de Configuración, con Roles adentro.
 *
 * Es un grupo de un solo hijo, y sí: por sí mismo un plegable con un ítem adentro es un click de más.
 * Se gana el lugar por SIMETRÍA — arriba hay un «Usuarios» y acá otro, así que quien busca algo de
 * personas encuentra el mismo rótulo en las dos secciones y lo que cambia es qué hay adentro: lo que
 * se opera arriba, lo que se define abajo. Sin el grupo, «Roles» quedaba suelto entre nomencladores
 * y no se leía como parte de la misma familia.
 */
// «Permisos» (qué permisos están activos para toda la plataforma) va junto a Roles. Sólo existe en el
// menú del SuperAdmin; para el resto el `filter(Boolean)` de abajo lo descarta.
// «Términos y condiciones» también: es lo que acepta una persona al registrarse, o sea parte de cómo
// se define quién entra a la plataforma.
const ROLES_PATHS = ['/roles', '/permisos', '/terminos-condiciones'];

/**
 * Subgrupo "Documentos" (dentro de Configuración): la integración con Dropbox, entera.
 *
 * Eran dos ítems sueltos y consecutivos, con el mismo ícono y nombres casi iguales —"Dropbox" y
 * "DropboxSign"—, que es la forma más fácil de entrar a la pantalla equivocada. Juntos ocupan una
 * línea y se abren cuando hacen falta.
 *
 * Se llama "Documentos" y no "Dropbox" porque nombra lo que se administra y no al proveedor: es lo
 * mismo que hace "ARCA" con sus nomencladores. El ícono de la marca queda igual, que es lo que dice
 * de un vistazo con qué servicio se hace.
 *
 * Alfabético, como todo el menú. Da igual que el circuito real vaya de la cuenta a la firma: son
 * dos ítems, y el que entra ya sabe a cuál va.
 */
const DOCUMENTOS_PATHS = ["/escaneo-dropbox", "/dropbox-sign"];

/**
 * Subgrupo "DDBB" (dentro de Configuración): la base de datos.
 *
 * Hoy tiene un solo hijo, «MongoDB», y aun así es un grupo: lo que se configura es LA BASE, y el motor
 * es un detalle de implementación que puede no ser el único para siempre. Un ítem suelto llamado
 * «MongoDB» en el menú obligaría a saber qué motor usa la plataforma para encontrar los backups.
 *
 * Las copias en sí NO están acá: viven en Documentos → DDBB, que es donde está la carpeta de Dropbox.
 * Esto es la configuración; aquello es el archivo.
 */
const DDBB_PATHS = ["/ddbb/mongodb"];

/**
 * Subgrupo «Vacaciones» (dentro de Configuración): las reglas de vacaciones, una sección por ítem.
 *
 * Eran siete pestañas en una pantalla y ya no entraban a lo ancho (15/11/2026, pedido del usuario).
 * La lista y sus rutas viven en `config/seccionesReglasVacaciones.ts`. Alfabético, como Plantillas.
 */
const VACACIONES_PATHS = RUTAS_REGLAS_VACACIONES;

/**
 * Grupo «Vacaciones» de Admin GENERAL: Solicitudes, Gestión por usuario, Plan por proyecto y Campaña.
 * Eran pestañas de `/vacations` (16/11/2026, pedido del usuario: lo mismo que Contratación). En el
 * orden de `config/seccionesVacaciones.ts`, no alfabético: de lo diario a lo de temporada.
 */
/*
  EL FLUJO DE VACACIONES Y DE PEDIDOS (08/12/2026, «el mismo flujo que Contratos»): dos bloques en Vacaciones —«Flujo»,
  las bandejas numeradas (ver `config/flujoFirma.ts`), y «Gestión», las otras secciones— y Pedidos pasa a ser un
  grupo con su «Flujo». Solicitudes (/vacations, /orders) es el paso 1.
*/
const VACACIONES_FLUJO_PATHS = pasosDeFlujo('vacacion').map((p) => p.ruta);
const VACACIONES_BLOQUES: { titulo: string; paths: string[] }[] = [
  { titulo: 'Flujo', paths: VACACIONES_FLUJO_PATHS },
  { titulo: 'Gestión', paths: [RUTA_TODAS_LAS_VACACIONES, ...RUTAS_VACACIONES.filter((r) => !VACACIONES_FLUJO_PATHS.includes(r) && r !== RUTA_TODAS_LAS_VACACIONES)] },
];
const VACACIONES_GENERAL_PATHS = VACACIONES_BLOQUES.flatMap((b) => b.paths);
const PEDIDOS_BLOQUES: { titulo: string; paths: string[] }[] = [
  { titulo: 'Flujo', paths: pasosDeFlujo('pedido').map((p) => p.ruta) },
  { titulo: 'Gestión', paths: [RUTA_TODOS_LOS_PEDIDOS] },
];
const PEDIDOS_GENERAL_PATHS = PEDIDOS_BLOQUES.flatMap((b) => b.paths);

/**
 * Subgrupos colapsables de Configuración. `storageKey` persiste el abierto/cerrado y
 * `paths` decide qué items se sacan del listado plano para meterlos adentro del grupo.
 */
const CONFIG_GROUPS = [
  { key: 'plantillas', storageKey: 'configPlantillasOpen', paths: PLANTILLAS_PATHS },
  { key: 'arca', storageKey: 'configArcaOpen', paths: ARCA_PATHS },
  { key: 'documentos', storageKey: 'configDocumentosOpen', paths: DOCUMENTOS_PATHS },
  { key: 'automatizaciones', storageKey: 'configAutomatizacionesOpen', paths: AUTOMATIZACIONES_PATHS },
  { key: 'ddbb', storageKey: 'configDdbbOpen', paths: DDBB_PATHS },
  { key: 'vacacionesReglas', storageKey: 'configVacacionesOpen', paths: VACACIONES_PATHS },
  { key: 'vacacionesGeneral', storageKey: 'generalVacacionesOpen', paths: VACACIONES_GENERAL_PATHS },
  { key: 'pedidosGeneral', storageKey: 'generalPedidosOpen', paths: PEDIDOS_GENERAL_PATHS },
  // Compensatorios (17/12/2026): sin esta fila el grupo se veía pero no se abría (no tenía estado abierto/cerrado).
  { key: 'compensatorios', storageKey: 'generalCompensatoriosOpen', paths: SECCIONES_COMPENSATORIOS.filter((s) => s.clave !== 'config').map((s) => s.ruta) },
  /*
    Los dos «Usuarios». El primero NO está en Configuración sino en Admin GENERAL — esta lista dejó de
    ser solo de esa sección y pasó a ser el registro de todos los grupos plegables del menú, que es lo
    que le da a cada uno su estado abierto/cerrado y su persistencia.
  */
  { key: 'contratacion', storageKey: 'generalContratacionOpen', paths: [...CONTRATACION_PATHS, ...RUTAS_DE_TODOS] },
  { key: 'usuariosGeneral', storageKey: 'generalUsuariosOpen', paths: USUARIOS_PATHS_GENERAL },
  { key: 'usuariosConfig', storageKey: 'configUsuariosOpen', paths: ROLES_PATHS },
  // «Empresas»: el ABM y la ficha de una empleadora. Ver `empresasGroup` para por qué van juntos.
  { key: 'empresas', storageKey: 'configEmpresasOpen', paths: [EMPRESAS_PATH] },
  /*
    ANIDADO dentro de «ARCA». Es el único grupo de dos niveles del menú, y se gana el lugar: son dos
    conexiones al mismo organismo que hacen cosas distintas, y sueltas había que ponerles el prefijo
    «Conexión | …» a las dos para que se entendiera que van juntas — con lo cual no entraban en el
    ancho del sidebar y salían cortadas («Conexión | Con…», «Conexión | Obra…»), que es peor que no
    agruparlas. Agrupadas, el padre dice «Conexión» y los hijos dicen para qué es cada una.
  */
  { key: 'arcaConexion', storageKey: 'configArcaConexionOpen', paths: ARCA_CONEXION_PATHS },
] as const;

/** El subgrupo al que pertenece una ruta (o `undefined` si no está en ninguno). */
/**
 * TODOS los subgrupos a los que pertenece una ruta, no solo el primero.
 *
 * Con «Conexión» adentro de «ARCA» una misma ruta cae en dos: si se abriera solo uno, entrar directo
 * a la conexión dejaría al padre colapsado y el ítem activo escondido adentro — el menú marcando
 * como abierta una pantalla que no se ve por ningún lado.
 */
const gruposDeRuta = (pathname: string) => CONFIG_GROUPS.filter((g) => (g.paths as readonly string[]).includes(pathname));

export const MobileNavbar: React.FC = () => {
  const { user, logout, hasPermission } = useAuthStore();
  const { selectedClient } = useClientContextStore();
  const { selectedEmpresa } = useEmpresaContextStore();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // No renderizar el Navbar en rutas públicas
  const publicRoutes = ['/login', '/register', '/register-client'];
  if (publicRoutes.includes(location.pathname)) {
    return null;
  }

  // Estado del acordeón persistente: "general" | "config" | null.
  // Un valor guardado de "users" (la sección que se eliminó) ya no matchea ninguna sección y dejaría
  // las dos colapsadas al entrar: se traduce a "general", que es el default.
  const [openAdminSection, setOpenAdminSection] = useState<string | null>(() => {
    const guardado = localStorage.getItem('adminOpenSection');
    return guardado === 'config' ? 'config' : 'general';
  });

  /*
    AL ENTRAR A UNA PANTALLA SE ABRE SU SECCIÓN (13/12/2026, «saber dónde estoy parado»): si la ruta es de
    Configuración y estaba abierta Admin GENERAL (o al revés), se abre la de la ruta. Una vez por ruta: si después
    la persona la cierra a mano, no se vuelve a abrir hasta que cambie de pantalla. La sección de la ruta la calcula
    el render (es donde están los ítems con permisos) y la deja en `seccionDeLaRuta`.
  */
  const seccionDeLaRuta = useRef<'general' | 'config' | null>(null);
  const rutaYaAbierta = useRef<string | null>(null);
  useEffect(() => {
    const seccion = seccionDeLaRuta.current;
    if (!seccion || rutaYaAbierta.current === location.pathname) return;
    rutaYaAbierta.current = location.pathname;
    if (openAdminSection !== seccion) {
      setOpenAdminSection(seccion);
      localStorage.setItem('adminOpenSection', seccion);
    }
  });

  const toggleAdminSection = (section: 'general' | 'config') => {
    const newVal = openAdminSection === section ? null : section;
    setOpenAdminSection(newVal);
    if (newVal) localStorage.setItem('adminOpenSection', newVal);
    else localStorage.removeItem('adminOpenSection');
  };

  // Subgrupos colapsables dentro de Configuración ("Plantillas", "ARCA", "Usuarios", "Documentos"). Su estado vive acá
  // (y no en NavMenu) porque NavMenu se redefine en cada render del padre y perdería el estado interno.
  // Cada uno arranca abierto si lo dejaste abierto, o si entrás directo a una de sus páginas.
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => Object.fromEntries(CONFIG_GROUPS.map((g) => [g.key, localStorage.getItem(g.storageKey) === 'true' || gruposDeRuta(location.pathname).some((x) => x.key === g.key)])));
  const toggleGroup = (key: string) => {
    const group = CONFIG_GROUPS.find((g) => g.key === key);
    if (!group) return;
    setOpenGroups((prev) => {
      const newVal = !prev[key];
      localStorage.setItem(group.storageKey, String(newVal));
      return { ...prev, [key]: newVal };
    });
  };
  // Al NAVEGAR hacia una de sus páginas se abre solo. Se ignora el primer render para no pisar
  // el estado inicial: si no, estando parado en una de esas rutas nunca se podría colapsar.
  const groupsMounted = React.useRef(false);
  useEffect(() => {
    if (!groupsMounted.current) {
      groupsMounted.current = true;
      return;
    }
    const grupos = gruposDeRuta(location.pathname);
    if (grupos.length > 0) setOpenGroups((prev) => ({ ...prev, ...Object.fromEntries(grupos.map((g) => [g.key, true])) }));
  }, [location.pathname]);
  /*
    LAS CAMPAÑAS EN EL MENÚ (14/12/2026, pedido del usuario: «que Campañas tire un submenú con cada campaña y entre yo
    a esa campaña»). Se leen con permiso de vacaciones y se releen al pasar por Campañas (una nueva aparece sola).
    Sin permiso el server contesta 403 y el grupo queda sólo con «Todas las campañas».
  */
  // Campañas se pliega (15/12/2026, pedido del usuario); arranca abierta y se acuerda en este navegador.
  const [campaniasAbiertas, setCampaniasAbiertas] = useState(() => localStorage.getItem('menu:campanias-plegadas') !== '1');
  const alternarCampanias = () =>
    setCampaniasAbiertas((v) => {
      localStorage.setItem('menu:campanias-plegadas', v ? '1' : '0');
      return !v;
    });
  const [campaniasDelMenu, setCampaniasDelMenu] = useState<{ _id: string; nombre: string; anio: number; estado: string; createdAt: string }[]>([]);
  const enCampanias = location.pathname === RUTA_CAMPANIAS;
  useEffect(() => {
    if (!user || !hasPermission('admin_vacations:view')) return;
    let vivo = true;
    campaniasVacacionesAPI
      .listar()
      .then((cs) => vivo && setCampaniasDelMenu([...cs].sort((a, b) => b.anio - a.anio || String(b.createdAt).localeCompare(String(a.createdAt)))))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.tenantSlug, enCampanias, location.search]);
  const [adminCounts, setAdminCounts] = useState<AdminCounts>({ clients: 0, tenants: 0, roles: 0, users: 0, areas: 0, projects: 0 });
  const SHOW_MENU_COUNTS = false;

  /*
    LA BANDEJA DE TRABAJO DE CONTRATACIÓN: lo que está esperando que alguien lo resuelva.

    Es OTRA COSA que los `adminCounts` de arriba —esos cuentan cuántos hay (47 clientes, 800
    proyectos) y por eso están apagados—: acá el número es una cola de trabajo, y por eso se ve y
    pinta naranja. Solicitudes cuenta las que esperan decisión; Contratos, los que esperan su trámite
    impositivo; el grupo «Contratación» suma los dos, que es lo que hay para hacer ahí adentro.

    Cada pedido con su `catch`: sin permiso el server contesta 403 y esa parte queda en cero, sin
    llevarse puesto el resto del menú.
  */
  const contadores = useContadoresContratacionStore((st) => st.contadores);
  const permisosDeConteo = useMemo(() => ({ solicitudes: hasPermission('admin_users:view'), contratos: hasPermission('admin_contracts:view') }), [hasPermission, user]);
  // Otro usuario u otro tenant: los números del anterior no sirven.
  const sesion = `${(user as any)?._id || (user as any)?.id || ''}:${user?.tenantSlug || ''}`;
  useEffect(() => {
    useContadoresContratacionStore.getState().reiniciar();
    // Dropbox y el padrón: una vez por sesión, no por ítem ni por render (ver el almacén).
    if (user) useContadoresContratacionStore.getState().asegurarCaros(permisosDeConteo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sesion]);
  // Lo de la base se recuenta al navegar (con tope de frecuencia)…
  useEffect(() => {
    if (user) useContadoresContratacionStore.getState().recontarBase(permisosDeConteo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sesion, location.pathname]);
  // …y ya mismo cuando una pantalla avisa que algo cambió (aprobar desde Solicitudes no cambia de ruta).
  useEffect(() => createNavbarEventListener('pendientesChanged', () => useContadoresContratacionStore.getState().recontarBase(permisosDeConteo, true)), [permisosDeConteo]);
  // Los números del flujo de vacaciones y de pedidos (a lo sumo una vez por minuto: ver el almacén).
  const numerosFlujo = useFlujoFirmaStore((st) => st.numeros);
  useEffect(() => {
    if (user && (hasPermission('admin_vacations:view') || hasPermission('admin_orders:view'))) useFlujoFirmaStore.getState().cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sesion, location.pathname]);
  // Banco de Compensatorios (15/12/2026): lo que espera validación y las solicitudes que me tocan resolver.
  const [numerosCompensatorios, setNumerosCompensatorios] = useState<{ validacion?: number; solicitudes?: number }>({});
  useEffect(() => {
    if (!user || !hasPermission('admin_compensatorios:view')) return;
    const contar = () =>
      Promise.all([compensatoriosAPI.contarPorValidar().catch(() => undefined), compensatoriosAPI.contarSolicitudes().catch(() => undefined)]).then(([validacion, solicitudes]) => setNumerosCompensatorios({ validacion, solicitudes }));
    contar();
    window.addEventListener('compensatorios:contadores', contar);
    return () => window.removeEventListener('compensatorios:contadores', contar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sesion, location.pathname]);

  useEffect(() => {
    const fetchAdminCounts = async () => {
      try {
        const promises: Array<Promise<any>> = [];

        if (hasPermission('admin_clients:view')) promises.push(axios.get('/clients/count').catch(() => ({ data: { count: 0 } })));
        else promises.push(Promise.resolve({ data: { count: 0 } }));

        if (hasPermission('tenants:view')) promises.push(axios.get('/tenants/count').catch(() => ({ data: { count: 0 } })));
        else promises.push(Promise.resolve({ data: { count: 0 } }));

        if (hasPermission('admin_roles:view')) promises.push(axios.get('/roles/count').catch(() => ({ data: { count: 0 } })));
        else promises.push(Promise.resolve({ data: { count: 0 } }));

        if (hasPermission('admin_areas:view')) promises.push(axios.get('/areas/count').catch(() => ({ data: { count: 0 } })));
        else promises.push(Promise.resolve({ data: { count: 0 } }));

        if (hasPermission('admin_users:view')) promises.push(axios.get('/users/count').catch(() => ({ data: { count: 0 } })));
        else promises.push(Promise.resolve({ data: { count: 0 } }));

        if (hasPermission('admin_projects:view')) promises.push(axios.get('/projects/count').catch(() => ({ data: { count: 0 } })));
        else promises.push(Promise.resolve({ data: { count: 0 } }));

        const [clientsRes, tenantsRes, rolesRes, areasRes, usersRes, projectsRes] = await Promise.all(promises);

        setAdminCounts({
          clients: clientsRes?.data?.count || 0,
          tenants: tenantsRes?.data?.count || 0,
          roles: rolesRes?.data?.count || 0,
          areas: areasRes?.data?.count || 0,
          projects: projectsRes?.data?.count || 0,
          users: usersRes?.data?.count || 0,
        });
      } catch (error) {
        console.error('Error fetching admin counts:', error);
      }
    };
    fetchAdminCounts();
  }, [hasPermission, user]);

  const userRoleNames = useMemo(() => {
    if (Array.isArray(user?.roles) && user.roles.length > 0) {
      if (typeof user.roles[0] === 'string') return [...new Set(user.roles)];
      if (typeof user.roles[0] === 'object' && user.roles[0] !== null) {
        const names = user.roles.map((r: any) => r.name || r).filter((n): n is string => typeof n === 'string');
        return [...new Set(names)];
      }
    }
    return user?.primaryRole ? [user.primaryRole] : [];
  }, [user?.roles, user?.primaryRole]);

  /*
    FUNCIONES EN DESARROLLO: si el permiso de un ítem está inactivo (Configuración → Permisos), el ítem
    sigue en el menú de quien lo tiene asignado, pero gris, con «En desarrollo» y sin poder entrar. Se
    decide al dibujar (`renderMenuItem`), así vale para cualquier ítem que traiga `permiso`. Al SuperAdmin
    no le aplica: es quien lo prueba.
  */
  const inactivo = usePermisoInactivo();

  /*
    UN ÍTEM SE MUESTRA SI SU RUTA SE PUEDE ABRIR, con la misma tabla que usa la guarda de rutas
    (`config/accesoRutas.ts`). Así el menú y la URL no pueden contradecirse: lo que no aparece acá
    tampoco se abre escribiendo la dirección. Un ítem nuevo necesita su regla en esa tabla.
  */
  const puedeAbrir = usePuedeAbrir();
  // Los números de Auditoría ARCA y de Bajas ARCA se fueron con ellas a las pestañas de «Contratos» (06/12/2026, ver PestanasContratos).

  const menuItems = useMemo(() => {
    const isSuperAdminTenant = user?.tenantSlug === 'superadmin';

    const base: Array<{
      path: string;
      icon: any;
      label: string;
      external?: boolean;
      scope?: 'global' | 'client';
      count?: number;
      /** El número de la bandeja (ver `contadoresContratacionStore`). */
      pendientes?: number;
      /** Paso del circuito de Contratación: se dibuja el número en vez del ícono. */
      paso?: number;
      /** El número es trabajo para hacer (y no sólo un recuento). */
      accionable?: boolean;
      title?: string;
      dividerTop?: boolean;
      badge?: string;
      badgeColor?: string;
      disabled?: boolean;
      /** El permiso que lo habilita: si está inactivo (en desarrollo), el ítem se ve apagado. */
      permiso?: string;
    }> = [];

    if (isSuperAdminTenant) {
      base.push({ path: '/tenants', icon: faBuilding, label: 'Tenants', scope: 'global', count: adminCounts.tenants }, { path: '/users', icon: faUserGear, label: 'Usuarios', scope: 'global', count: adminCounts.users }, { path: '/shifts', icon: faClock, label: 'Turnos', scope: 'global' }, { path: '/roles', icon: faUserShield, label: 'Roles', scope: 'global', count: adminCounts.roles }, { path: '/permisos', icon: faToggleOn, label: 'Permisos', scope: 'global' }, { path: '/areas', icon: faLayerGroup, label: 'Áreas', scope: 'global', count: adminCounts.areas }, { path: '/clients', icon: faUsers, label: 'Clientes', scope: 'global', count: adminCounts.clients }, { path: '/arca/categorias', icon: faListCheck, label: 'Categorías', scope: 'global' });
    } else {
      if (puedeAbrir('/roles')) base.push({ permiso: 'admin_roles:view', path: '/roles', icon: faUserShield, label: 'Roles', scope: 'global', count: adminCounts.roles });
      // «Permisos» es del SuperAdmin aunque esté parado en un tenant común: se decide por su rol, no por
      // el tenant. Sin distinguir mayúsculas, como el resto de la app (el rol llega como «SuperAdmin»).
      if (puedeAbrir('/permisos')) base.push({ path: '/permisos', icon: faToggleOn, label: 'Permisos', scope: 'global' });
      // `config_terminos:view` es nuevo: hasta que se tilde en los roles, entra quien administra usuarios,
      // que es quien maneja los registros y sus links.
      if (puedeAbrir('/terminos-condiciones')) base.push({ path: '/terminos-condiciones', icon: faFileSignature, label: 'Términos y condiciones', scope: 'global' });
      if (puedeAbrir('/roles-empresa')) base.push({ permiso: 'admin_roles_empresa:view', path: '/roles-empresa', icon: faUserTag, label: 'Roles Empresa', scope: 'global' });
      if (puedeAbrir('/areas')) base.push({ permiso: 'admin_areas:view', path: '/areas', icon: faLayerGroup, label: 'Áreas', scope: 'global', count: adminCounts.areas });
      // Presencial, Remoto, Híbrido: se elige en cada contrato. Mismo permiso que Áreas (los roles están congelados en la base).
      if (puedeAbrir('/modalidades')) base.push({ permiso: 'admin_areas:view', path: '/modalidades', icon: faHouseLaptop, label: 'Modalidades', scope: 'global' });
      if (puedeAbrir('/users')) base.push({ permiso: 'admin_users:view', path: '/users', icon: faUserGear, label: 'Colaboradores', scope: 'global', count: adminCounts.users });
      if (puedeAbrir('/users/import-wp')) base.push({ permiso: 'admin_users_import:view', path: '/users/import-wp', icon: faArrowUpRightFromSquare, label: 'Import WP', scope: 'global' });

      // Admin GENERAL Items
      if (puedeAbrir('/clients')) base.push({ permiso: 'admin_clients:view', path: '/clients', icon: faUsers, label: 'Clientes', scope: 'global', count: adminCounts.clients });
      // Sin sufijo "| Global": el grupo ya se llama Admin GENERAL, así que dentro de él el calificador
      // repetía lo que dice el título. Las versiones acotadas se distinguen por dónde están —cuelgan
      // de la ficha de un cliente o de una empresa, con el nombre a la vista— y no por su etiqueta.
      if (puedeAbrir('/admin/projects')) base.push({ permiso: 'admin_projects:view', path: '/admin/projects', icon: faBriefcase, label: 'Proyectos', scope: 'global', count: adminCounts.projects });
      /*
        VALORACIONES EN ADMIN GENERAL, no en Configuración.

        No es un nomenclador que se carga una vez: es la política comercial —qué margen es Oro y qué
        categoría se ofrece por cada nivel— y se mira junto a Proyectos, que es donde se aplica.

        `config_valoraciones:view` es nuevo y los roles están congelados en la base: hasta que se
        tilde, se muestra a quien ya administra Roles Empresa, que es donde se valora cada categoría.
      */
      if (puedeAbrir('/valoraciones')) base.push({ path: '/valoraciones', icon: faRankingStar, label: 'Valoraciones', scope: 'global' });
      if (puedeAbrir('/admin/sedes')) base.push({ permiso: 'admin_sedes:view', path: '/admin/sedes', icon: faBuilding, label: 'Sedes', scope: 'global' });
      // Las bandejas del circuito de Contratación, cada una con su número (el permiso, el de la pestaña que reemplaza).
      for (const b of BANDEJAS) {
        if (!puedeAbrir(b.ruta)) continue;
        base.push({ permiso: b.permisos[0], path: b.ruta, icon: b.clave === 'solicitudes' ? faUserPlus : faFileContract, label: b.label, scope: 'global', paso: b.todos ? undefined : b.numero, accionable: b.accionable, title: `${b.label}: ${b.descripcion}`, pendientes: contadorDeBandeja(contadores, b.clave) ?? undefined });
      }
      // Recibos de sueldo, Renovaciones y Bajas ARCA ya no son ítems del menú: son pestañas de «Contratos» (06/12/2026, ver PestanasContratos).
      // Las altas que se presentan solas a las 14 h del día de alta, con su cuenta regresiva.
      if (puedeAbrir('/admin/presentaciones-arca')) base.push({ permiso: 'admin_contracts:view', path: '/admin/presentaciones-arca', icon: faClock, label: 'A.R.C.A Altas Automáticas', scope: 'global' });
      if (puedeAbrir('/admin/descargas-arca')) base.push({ permiso: 'admin_contracts:view', path: '/admin/descargas-arca', icon: faFileArrowDown, label: 'A.R.C.A Descargas Automáticas', scope: 'global' });
      // Presenta en ARCA lo que se cerró en WeProdu (el sentido contrario de «Bajas de ARCA a contratos»). Apagada por defecto.
      if (puedeAbrir('/admin/bajas-automaticas-arca')) base.push({ permiso: 'admin_contracts:view', path: '/admin/bajas-automaticas-arca', icon: faLandmark, label: 'A.R.C.A Bajas Automáticas', scope: 'global', title: 'A.R.C.A Bajas Automáticas (presenta en ARCA lo que se cerró en WeProdu)' });
      // Las obras sociales que esperan validarse solas, con el estado de cada una.
      if (puedeAbrir('/admin/validacion-obras-sociales')) base.push({ permiso: 'admin_contracts:view', path: '/admin/validacion-obras-sociales', icon: faShieldHeart, label: 'O.S Validación Automática', scope: 'global' });
      // Las plantillas GENERALES de equipo (puestos por rol): cada supervisor las copia en el móvil.
      if (puedeAbrir('/admin/plantillas-equipo')) base.push({ permiso: 'admin_hiring_templates:view', path: '/admin/plantillas-equipo', icon: faPeopleGroup, label: 'Plantillas de equipo', scope: 'global' });
      // Los vigentes que no dicen qué días se trabaja (casi todos vienen de FRAME): se completan ahí.
      if (puedeAbrir('/admin/contratos-sin-dias')) base.push({ permiso: 'admin_contracts:view', path: '/admin/contratos-sin-dias', icon: faCalendarXmark, label: 'Sin días', scope: 'global' });
      if (puedeAbrir('/requests')) base.push({ permiso: 'admin_activity_logs:view', path: '/requests', icon: faFileText, label: 'Novedades', scope: 'global', dividerTop: true });
      // El flujo de pedidos y el de vacaciones: cada paso con su número y su contador (ver `config/flujoFirma.ts`).
      for (const entidad of ['pedido', 'vacacion'] as EntidadFlujo[]) {
        for (const p of pasosDeFlujo(entidad)) {
          if (!puedeAbrir(p.ruta)) continue;
          const n = numerosFlujo[entidad][p.clave];
          base.push({ permiso: PERMISO_FLUJO[entidad], path: p.ruta, icon: entidad === 'pedido' ? faShoppingCart : faUmbrellaBeach, label: p.label, scope: 'global', paso: p.numero, accionable: p.accionable, title: `${p.label}: ${p.descripcion}`, pendientes: typeof n === 'number' ? n : undefined });
        }
      }
      // Banco de Compensatorios (15/12/2026): cada sección es un ítem; «Configuración» va en Configuración como «Compensatorios».
      for (const sec of SECCIONES_COMPENSATORIOS) {
        if (!puedeAbrir(sec.ruta)) continue;
        const n = sec.clave === 'validacion' ? numerosCompensatorios.validacion : sec.clave === 'solicitudes' ? numerosCompensatorios.solicitudes : undefined;
        base.push({ permiso: sec.permiso, path: sec.ruta, icon: faScaleBalanced, label: sec.clave === 'config' ? 'Compensatorios' : sec.label, scope: 'global', accionable: n !== undefined, pendientes: typeof n === 'number' ? n : undefined });
      }
      // «Pedidos | Todos»: la lista completa, arriba del flujo (12/12/2026). La de vacaciones es una de sus secciones.
      if (puedeAbrir(RUTA_TODOS_LOS_PEDIDOS)) base.push({ permiso: PERMISO_FLUJO.pedido, path: RUTA_TODOS_LOS_PEDIDOS, icon: faShoppingCart, label: TODOS_DEL_FLUJO.pedido.label, scope: 'global', title: `${TODOS_DEL_FLUJO.pedido.label}: ${TODOS_DEL_FLUJO.pedido.descripcion}` });
      // Las secciones de Vacaciones: cada una es un ítem del grupo «Vacaciones» (ver VACACIONES_GENERAL_PATHS).
      for (const s of SECCIONES_VACACIONES) {
        // Solicitudes ya entró como paso 1 del flujo.
        if (VACACIONES_FLUJO_PATHS.includes(s.ruta)) continue;
        if (puedeAbrir(s.ruta)) base.push({ permiso: 'admin_vacations:view', path: s.ruta, icon: faUmbrellaBeach, label: s.label, scope: 'global' });
      }
      // El ícono de Dropbox dice de dónde salen los documentos, así que el nombre no tiene que
      // repetirlo: la marca queda en la imagen y la etiqueta nombra la pantalla.
      // El número de Auditoría ARCA se fue con ella a las pestañas de «Contratos» (06/12/2026).
      if (puedeAbrir('/documents')) base.push({ permiso: 'admin_hr_documents:view', path: '/documents', icon: faDropbox, label: 'Documentos', scope: 'global' });

      // CONFIGURACION Items
      if (puedeAbrir('/requests/config')) base.push({ permiso: 'config_activity_logs:view', path: '/requests/config', icon: faFileText, label: 'Novedades', scope: 'global' });

      if (puedeAbrir('/order-types')) base.push({ permiso: 'config_orders:view', path: '/order-types', icon: faShoppingCart, label: 'Pedidos', scope: 'global' });
      if (puedeAbrir('/shifts')) base.push({ permiso: 'config_shifts:view', path: '/shifts', icon: faClock, label: 'Turnos', scope: 'global' });
      // Las secciones de Vacaciones: cada una es un ítem del subgrupo «Vacaciones» (ver VACACIONES_PATHS).
      for (const s of SECCIONES_REGLAS_VACACIONES) {
        if (puedeAbrir(s.ruta)) base.push({ permiso: 'config_vacations:view', path: s.ruta, icon: faUmbrellaBeach, label: s.label, scope: 'global' });
      }
      if (puedeAbrir('/holidays')) base.push({ permiso: 'config_holidays:view', path: '/holidays', icon: faCalendar, label: 'Feriados', scope: 'global' });
      // Junto a Feriados por el orden alfabético. Las usan los tipos de contrato (cuáles habilita cada uno).
      if (puedeAbrir('/formas-de-pago')) base.push({ path: '/formas-de-pago', icon: faMoneyBillTransfer, label: 'Formas de pago', scope: 'global' });
      if (puedeAbrir('/pdfs')) base.push({ permiso: 'config_pdf_templates:view', path: '/pdfs', icon: faFilePdf, label: 'Pedidos', scope: 'global' });
      if (puedeAbrir('/pdfs-vacaciones')) base.push({ permiso: 'config_pdf_templates:view', path: '/pdfs-vacaciones', icon: faFilePdf, label: 'Vacaciones', scope: 'global' });
      if (puedeAbrir('/releases')) base.push({ permiso: 'config_releases:view', path: '/releases', icon: faFilePdf, label: 'Releases', scope: 'global' });
      // Cómo se llaman los archivos que salen de todas esas plantillas. Comparte permiso con ellas:
      // quien puede definir el contenido de un documento puede definir su nombre.
      if (puedeAbrir(NOMENCLATURA_PATH)) base.push({ path: NOMENCLATURA_PATH, icon: faTag, label: 'Nomenclatura de archivos', scope: 'global' });
      if (puedeAbrir('/releases-tipos')) base.push({ permiso: 'config_releases:view', path: '/releases-tipos', icon: faRocket, label: 'Releases', scope: 'global' });
      if (puedeAbrir('/arca/categorias')) base.push({ path: '/arca/categorias', icon: faListCheck, label: 'Categorías', scope: 'global' });
      if (puedeAbrir('/bancos')) base.push({ permiso: 'config_bancos:view', path: '/bancos', icon: faBuildingColumns, label: 'Entidades Financieras', scope: 'global' });
      // Tipos de entidad: ítem propio desde el 14/12/2026 (antes, pestaña de Entidades Financieras).
      if (puedeAbrir('/tipos-entidad')) base.push({ permiso: 'config_bancos:view', path: '/tipos-entidad', icon: faTag, label: 'Tipos de entidad', scope: 'global' });
      if (puedeAbrir('/obras-sociales')) base.push({ permiso: 'config_obras_sociales:view', path: '/obras-sociales', icon: faBriefcaseMedical, label: 'Obras Sociales', scope: 'global' });
      if (puedeAbrir('/convenios')) base.push({ permiso: 'config_convenios:view', path: '/convenios', icon: faFileContract, label: 'Convenios', scope: 'global' });
      // `config_sindicatos:view` es nuevo: hasta que se tilde en los roles se muestra a quien ya
      // administra Convenios, que es la configuración más cercana (misma familia de relación laboral).
      // Queda SUELTO en Configuración, no adentro del subgrupo ARCA: Convenios está ahí por ser un
      // nomenclador del organismo, y este catálogo es propio de la plataforma. Ver `configPaths`.
      if (puedeAbrir('/sindicatos')) base.push({ path: '/sindicatos', icon: faPeopleGroup, label: 'Sindicatos', scope: 'global' });
      // Qué hace cada estrella al calificar (01/12/2026): antes se configuraba desde el modal de calificar.
      if (puedeAbrir('/calificaciones-config')) base.push({ path: '/calificaciones-config', icon: faStar, label: 'Calificaciones', scope: 'global' });
      // `config_paises_residencia:view` es nuevo y los roles están congelados en la base: hasta que se
      // tilde, se muestra a quien ya administra Entidades Financieras, el otro catálogo propio que
      // alimenta los datos de la persona (registro y ficha). Suelto en Configuración, como Sindicatos.
      if (puedeAbrir('/paises-residencia')) base.push({ path: '/paises-residencia', icon: faEarthAmericas, label: 'Países de residencia', scope: 'global' });
      if (puedeAbrir('/centros-costo')) base.push({ permiso: 'config_centros_costo:view', path: '/centros-costo', icon: faPiggyBank, label: 'Centros de Costos', scope: 'global' });
      if (puedeAbrir('/contratos-frame')) base.push({ permiso: 'config_contratos_frame:view', path: '/contratos-frame', icon: faFilePdf, label: 'Contratos', scope: 'global' });
      // `config_contratos:view` y `config_estados:view` son nuevos: hasta que se tilden en los roles,
      // se muestran a quien ya administra los tipos de contrato (Contratos FRAME).
      // Contratos y Estados viven en un solo ítem con dos tabs: alcanza con cualquiera de los tres permisos.
      if (puedeAbrir('/contratos')) base.push({ path: '/contratos', icon: faFileContract, label: 'Contratos', scope: 'global' });
      if (puedeAbrir('/empresas')) base.push({ permiso: 'config_empresas:view', path: '/empresas', icon: faBuilding, label: 'Empresas', scope: 'global' });
      if (puedeAbrir('/empresas-membretes')) base.push({ permiso: 'config_membretes:view', path: '/empresas-membretes', icon: faFilePdf, label: 'Empresa/s | Membrete/s y firma', scope: 'global' });
      // Las dos viven adentro del subgrupo "Documentos" (ver DOCUMENTOS_PATHS) y ahí es el grupo el
      // que dice de qué se trata. Cada una se sigue nombrando por el SERVICIO, a secas: qué configura
      // —la cuenta y el escaneo de carpetas acá, la casilla de avisos de firma en la de abajo— lo
      // dice el subtítulo de su pantalla, que es donde hay lugar para explicarlo.
      // «MongoDB», dentro del subgrupo DDBB. Comparte permiso con la configuración de Dropbox porque el
      // backup se guarda justamente ahí; además, la API de backups exige rol admin por su cuenta.
      if (puedeAbrir('/ddbb/mongodb')) base.push({ permiso: 'config_escaneo_dropbox:view', path: '/ddbb/mongodb', icon: faDatabase, label: 'MongoDB', scope: 'global' });
      if (puedeAbrir('/escaneo-dropbox')) base.push({ permiso: 'config_escaneo_dropbox:view', path: '/escaneo-dropbox', icon: faDropbox, label: 'Dropbox', scope: 'global' });
      // Comparte permiso con el escaneo de Dropbox: las dos configuran la misma integración.
      if (puedeAbrir('/dropbox-sign')) base.push({ permiso: 'config_escaneo_dropbox:view', path: '/dropbox-sign', icon: faDropbox, label: 'DropboxSign', scope: 'global' });
      // Dentro del subgrupo "ARCA" se muestra como "Conexión" (el organismo ya lo nombra el grupo).
      // El ícono es el de conexión y NO el del organismo: `faLandmark` ya lo lleva el encabezado del
      // grupo, así que repetirlo dejaba dos íconos idénticos uno debajo del otro y no distinguía la
      // pantalla. Es el mismo `faPlug` que la conexión de Dropbox: misma clase de cosa, mismo ícono.
      if (puedeAbrir('/afip')) base.push({ permiso: 'config_afip:view', path: '/afip', icon: faPlug, label: 'Constancia de CUIT', scope: 'global' });
      // Misma familia, mismo ícono de conexión: lo que cambia es para qué sirve, y eso lo dice el
      // rótulo. Comparte permiso porque es la misma decisión de quién configura la integración.
      // El rótulo nombra las TRES cosas que salen de esta conexión, no solo la primera que resolvió:
      // la obra social y el nombre real vienen del mismo renglón de la pantalla de altas, y el
      // documento se calcula del CUIT. Decía «Obras sociales» y por eso los nombres se buscaban en la
      // conexión de al lado, que es la del certificado y no los tiene.
      if (puedeAbrir(ARCA_CONEXION_OS_PATH)) base.push({ permiso: 'config_afip:view', path: ARCA_CONEXION_OS_PATH, icon: faPlug, label: 'Obras sociales y nombres', scope: 'global' });
      // Comparte permiso con la Conexión: quien puede ver cómo se conecta el módulo puede leer cómo
      // funciona. No expone ningún dato — es la explicación del circuito.
      if (puedeAbrir(ARCA_COMO_FUNCIONA_PATH)) base.push({ permiso: 'config_afip:view', path: ARCA_COMO_FUNCIONA_PATH, icon: faSitemap, label: 'Cómo funciona', scope: 'global' });
      if (puedeAbrir(ARCA_GUIA_OS_PATH)) base.push({ permiso: 'config_afip:view', path: ARCA_GUIA_OS_PATH, icon: faShieldHeart, label: 'Validar obras sociales', scope: 'global' });
      // Mismo permiso que la conexión: configura cuándo el servidor presenta solo, con esa conexión.
      // Las dos de ARCA viven en el subgrupo «Automatizaciones» (ver AUTOMATIZACIONES_PATHS): llevan «ARCA ·» adelante.
      if (puedeAbrir(ARCA_ALTAS_AUTO_PATH)) base.push({ permiso: 'config_afip:view', path: ARCA_ALTAS_AUTO_PATH, icon: faClock, label: 'ARCA · Altas automáticas', scope: 'global' });
      if (puedeAbrir(ARCA_CONSTANCIAS_AUTO_PATH)) base.push({ permiso: 'config_afip:view', path: ARCA_CONSTANCIAS_AUTO_PATH, icon: faFileArrowDown, label: 'ARCA · Descarga de constancias', scope: 'global' });
      // Las de Contratación (28/11/2026): su página explica qué hacen; desde la bandeja se llega con «Configuración».
      if (puedeAbrir(AUTOMATIZACION_DOCUMENTOS_PATH)) base.push({ permiso: 'admin_contracts:view', path: AUTOMATIZACION_DOCUMENTOS_PATH, icon: faBolt, label: 'Contratación · Generación y envío de documentos', scope: 'global' });
      if (puedeAbrir(AUTOMATIZACION_CUIT_PATH)) base.push({ permiso: 'admin_contracts:view', path: AUTOMATIZACION_CUIT_PATH, icon: faBolt, label: 'Contratación · Validación del CUIT', scope: 'global' });
      // El envío a la firma (el bot de Dropbox Sign): su pestaña «Envío» de la configuración de DropboxSign.
      if (puedeAbrir('/dropbox-sign')) base.push({ permiso: 'config_escaneo_dropbox:view', path: ENVIO_FIRMA_PATH, icon: faPaperPlane, label: 'Dropbox Sign · Envío a la firma', scope: 'global' });
      // Tablas oficiales del organismo: comparten un solo permiso porque son el mismo tipo de
      // nomenclador (se siembran desde ARCA y casi no se editan), no tres módulos distintos.
      if (puedeAbrir('/arca/sucursales')) base.push({ permiso: 'config_arca_sucursales:view', path: '/arca/sucursales', icon: faLocationDot, label: 'Domicilios de Explotación', scope: 'global' });
      // Va PEGADO a Domicilios y comparte su permiso: es su diccionario, no un catálogo autónomo. Lo
      // que un contrato puede declarar sigue saliendo del domicilio; acá solo viven código y texto.
      if (puedeAbrir('/arca/actividades')) base.push({ permiso: 'config_arca_sucursales:view', path: '/arca/actividades', icon: faIndustry, label: 'Actividades', scope: 'global' });
      // "Modalidad de Contrato" es como lo llama ARCA. Era "Modalidades de Contratación" acá y
      // "Modalidad de contrato" en el formulario del tipo de contrato: dos nombres para el MISMO
      // catálogo (153 registros, mismos códigos) hacían dudar de si eran dos cosas.
      if (puedeAbrir('/arca/modalidades-contratacion')) base.push({ permiso: 'config_arca_tablas:view', path: '/arca/modalidades-contratacion', icon: faFileContract, label: 'Modalidades de Contrato', scope: 'global' });
      if (puedeAbrir('/arca/tipos-servicio')) base.push({ permiso: 'config_arca_tablas:view', path: '/arca/tipos-servicio', icon: faListCheck, label: 'Tipos de Servicio', scope: 'global' });
      // Va PEGADO a Tipos de Servicio y comparte su permiso, igual que Actividades con Domicilios:
      // son 2 registros que nadie navega, existen para filtrar el de arriba.
      if (puedeAbrir('/arca/grupos-tipo-servicio')) base.push({ permiso: 'config_arca_tablas:view', path: '/arca/grupos-tipo-servicio', icon: faLayerGroup, label: 'Grupos de Tipo de Servicio', scope: 'global' });
      if (puedeAbrir('/arca/fuentes-paritaria')) base.push({ permiso: 'config_arca_tablas:view', path: '/arca/fuentes-paritaria', icon: faListCheck, label: 'Fuentes de Paritarias', scope: 'global' });
      if (puedeAbrir('/arca/modalidades-liquidacion')) base.push({ permiso: 'config_arca_tablas:view', path: '/arca/modalidades-liquidacion', icon: faClock, label: 'Modalidades de Liquidación', scope: 'global' });
      // Las dos que solo pide el alta URGENTE (Altas Masivas, registro de 85).
      if (puedeAbrir('/arca/puestos-desempenados')) base.push({ permiso: 'config_arca_tablas:view', path: '/arca/puestos-desempenados', icon: faListCheck, label: 'Puestos Desempeñados', scope: 'global' });
      if (puedeAbrir('/arca/situaciones-revista')) base.push({ permiso: 'config_arca_tablas:view', path: '/arca/situaciones-revista', icon: faListCheck, label: 'Situaciones de Revista', scope: 'global' });
      // El motivo de una baja (Relaciones Laborales → Modificaciones y Bajas → Registrar baja).
      if (puedeAbrir('/arca/situaciones-baja')) base.push({ permiso: 'config_arca_tablas:view', path: '/arca/situaciones-baja', icon: faListCheck, label: 'Situaciones de Baja', scope: 'global' });
      // El espejo de lo que ARCA publica: contra él se validan los códigos. Se lee de ARCA desde acá.
      if (puedeAbrir('/arca/catalogo')) base.push({ permiso: 'config_arca_tablas:view', path: '/arca/catalogo', icon: faDatabase, label: 'Catálogo de ARCA', scope: 'global' });
    }

    return base;
  }, [puedeAbrir, adminCounts, user?.tenantSlug, contadores, numerosFlujo, numerosCompensatorios]);

  const handleMenuClick = () => {};

  // Renovaciones, Bajas, Recibos, Gestión colaboradores y Auditoría ARCA tienen su propio ítem en el submenú de «Todos»
  // (13/12/2026): ya no marcan «Contratos» como cuando eran sus pestañas.
  /*
    Un ítem con query (una campaña: `/vacations/campania?campaniaId=…`) está activo si la ruta y sus parámetros
    coinciden; «Todas las campañas» deja de estarlo cuando hay una campaña abierta.
  */
  const isActive = (path: string) => {
    const [ruta, query] = path.split('?');
    if (location.pathname !== ruta) return false;
    const actual = new URLSearchParams(location.search);
    if (!query) return !(ruta === RUTA_CAMPANIAS && actual.has('campaniaId'));
    return [...new URLSearchParams(query).entries()].every(([k, v]) => actual.get(k) === v);
  };
  const numerosDeTodos = useNumerosDeTodos();

  const RoleChips: React.FC<{ className?: string }> = ({ className = 'text-[9px]' }) =>
    userRoleNames.length ? (
      <div className="flex flex-wrap gap-1">
        {userRoleNames.map((label) => {
          const isCoord = label.toLowerCase().includes('coordinador');
          return (
            <div key={label} className={`flex text-transform: capitalize font-semibold items-center justify-center px-3 py-1 rounded ${className} text-xs ${isCoord ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300' : 'bg-primary-100 text-primary-800 dark:bg-blue-900/30 dark:text-primary-300'}`}>
              <FontAwesomeIcon icon={faUserShield} className="h-3 w-3 mr-1.5" />
              {label}
            </div>
          );
        })}
      </div>
    ) : (
      <div className="mt-2">
        <span className={`inline-flex items-center px-2 py-0.5 rounded ${className} font-medium bg-primary-100 text-primary-800 dark:bg-primary-900 dark:text-primary-300 uppercase`}>{user?.primaryRole ?? 'user'}</span>
      </div>
    );

  const UserCard: React.FC = () => {
    const displayName = user?.firstName && user?.lastName ? `${user.firstName} ${user.lastName}` : user?.firstName || user?.lastName || user?.email || 'Usuario';
    return (
      <div>
        {user?.tenantSlug && (
          <div className="flex flex-col lg:flex-row gap-2 w-full lg:justify-between items-center lg:items-start lg:px-2">
            <div className="hidden lg:flex text-transform: capitalize font-semibold items-center justify-center px-3 py-1 rounded text-xs bg-primary-100 text-primary-800 dark:bg-blue-900/30 dark:text-primary-300" title={user.tenantSlug}>
              <FontAwesomeIcon icon={faBuilding} className="h-3 w-3 mr-1.5" />
              {user.tenantSlug}
            </div>
            <div className="flex text-transform: capitalize font-semibold items-center justify-center px-3 py-1 rounded text-xs bg-primary-100 text-primary-800 dark:bg-blue-900/30 dark:text-primary-300" title={displayName}>
              <FontAwesomeIcon icon={faUser} className="h-3 w-3 mr-1.5" /> {displayName}
            </div>
            <div className="hidden lg:block">
              <RoleChips />
            </div>
          </div>
        )}
      </div>
    );
  };

  const NavMenu: React.FC<{ onItemClick?: () => void }> = ({ onItemClick }) => {
    const adminItems = menuItems;
    const isSuperAdminTenant = user?.tenantSlug === 'superadmin';

    // Orden alfabético (respeta español: ignora acentos y mayúsculas)
    const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' });

    // Partición de items: Admin General y Configuración. Usuarios, Áreas, Turnos y Roles Empresa
    // están arriba porque se operan; Roles queda abajo porque se define (ver USUARIOS_PATHS_GENERAL).
    /*
      Los cuatro que se mudaron van en las DOS ramas, y eso no es una repetición al descuido.

      En el tenant superadmin, Admin GENERAL era solo «Tenants» y Usuarios, Áreas y Turnos llegaban a
      la pantalla por el subgrupo de Configuración. Al disolverlo se quedaban sin ningún lugar: no
      están en `configPaths` y ya no hay grupo que los recoja, así que habrían desaparecido del menú
      sin que nada avisara. Se suman acá para que la mudanza no le saque pantallas a nadie.
    */
    // Subgrupo «Usuarios» de Admin GENERAL, en el orden de USUARIOS_PATHS_GENERAL.
    const usuariosGeneralChildren = USUARIOS_PATHS_GENERAL.map((p) => adminItems.find((item) => item.path === p)).filter(Boolean) as typeof adminItems;
    const usuariosGeneralGroup = { path: '#usuarios-general', groupKey: 'usuariosGeneral', icon: faUserGear, label: 'Usuarios', scope: 'global' as const, children: usuariosGeneralChildren };

    /*
      Subgrupo «Contratación». A diferencia de «Usuarios», sus hijos NO se ordenan alfabético: van en
      el orden del ciclo (ver `CONTRATACION_PATHS`), porque ahí el orden dice qué etapa va antes.
    */
    const contratacionItems = CONTRATACION_PATHS.map((p) => adminItems.find((item) => item.path === p)).filter(Boolean) as typeof adminItems;
    // Cada bloque con su título; un bloque sin nada que mostrar no deja el título solo.
    const contratacionChildren = CONTRATACION_BLOQUES.flatMap((bloque) => {
      const items = contratacionItems.filter((item) => bloque.paths.includes(item.path));
      if (items.length === 0) return [];
      /*
        «GESTIÓN» (13/12/2026): Listado (el padrón), Renovaciones, Bajas, Recibos de sueldo, Gestión colaboradores y
        Auditoría ARCA, sueltos bajo el rótulo como los pasos de «Flujo» (ver PestanasContratos). Listado trae su número.
      */
      const conTodos = items.flatMap((item: any) => {
        if (item.path !== RUTA_CONTRATOS_TODOS) return [item];
        return ITEMS_DE_TODOS.filter((p) => p.ruta === RUTA_CONTRATOS_TODOS || puedeAbrir(p.ruta)).map((p) => {
          if (p.ruta === RUTA_CONTRATOS_TODOS) return item;
          const { numero, titulo } = numeroDeItem(p, numerosDeTodos);
          return { path: p.ruta, icon: p.icono, label: p.label, scope: 'global' as const, title: titulo || p.label, pendientes: numero, accionable: false, entero: true };
        });
      });
      return bloque.titulo ? [{ path: `#contratacion-${bloque.titulo}`, section: bloque.titulo } as any, ...conTodos] : conTodos;
    });
    /*
      El número del grupo es LO ACCIONABLE de adentro: lo que espera que alguien haga algo
      (Solicitudes, Trámite impositivo, Generar documentos, Para firmar). Sumar también enviados,
      firmados y el padrón daba un «99+» que no decía nada.
    */
    const contratacionGroup = {
      path: '#contratacion',
      groupKey: 'contratacion',
      icon: faFileSignature,
      // El nombre del módulo, el mismo de los títulos («Contratación | Todos»): sale de MODULO_CONTRATOS (13/12/2026).
      label: MODULO_CONTRATOS,
      scope: 'global' as const,
      children: contratacionChildren,
      accionable: true,
      pendientes: sumaAccionable(
        contadores,
        BANDEJAS.filter((b) => contratacionItems.some((item) => item.path === b.ruta)).map((b) => b.clave),
      ),
    };

    // Los sueltos de la sección. Los grupos entran aparte y ordenan por su propio rótulo.
    // Solicitudes, Contratos y Documentos ya NO están acá: se fueron adentro de «Contratación», y
    // dejarlos también sueltos los duplicaría en el menú.
    const generalSueltos = isSuperAdminTenant ? ['/tenants'] : ['/admin/projects', '/requests', '/valoraciones', '/centros-costo', '/clients'];
    // Grupo «Vacaciones»: sus secciones en el orden de la config (ver VACACIONES_GENERAL_PATHS).
    // Cada bloque con su título (Flujo / Gestión), como Contratación; un bloque vacío no deja el título solo.
    const conBloques = (bloques: { titulo: string; paths: string[] }[], clave: string) =>
      bloques.flatMap((bloque) => {
        const items = bloque.paths.map((p) => adminItems.find((item) => item.path === p)).filter(Boolean) as typeof adminItems;
        if (items.length === 0) return [];
        return bloque.titulo ? [{ path: `#${clave}-${bloque.titulo}`, section: bloque.titulo } as any, ...items] : items;
      });
    // El número del grupo: lo accionable del flujo (Solicitudes, Generar documentos, Para firmar).
    const accionableDe = (entidad: EntidadFlujo) => pasosDeFlujo(entidad).filter((p) => p.accionable).reduce((acc, p) => acc + (numerosFlujo[entidad][p.clave] || 0), 0);
    /*
      CADA CAMPAÑA SIEMPRE A LA VISTA (14/12/2026, pedido del usuario: «no quiero tener que hacer click en Campañas para
      que aparezca 2026/27»). Antes era un subgrupo plegable; ahora «Campañas» es un ítem (todas) y cada campaña va
      debajo, sangrada, sin nada que desplegar.
    */
    const vacacionesGeneralChildren = conBloques(VACACIONES_BLOQUES, 'vacaciones').flatMap((item: any) =>
      item.path !== RUTA_CAMPANIAS
        ? [item]
        : [
            // «Campañas» es el rótulo del submenú (15/12/2026, pedido del usuario): abajo, «Listado» y cada campaña.
            { path: '#vacaciones-campanias', encabezado: true, icon: item.icon, label: 'Campañas', abierto: campaniasAbiertas, onAlternar: alternarCampanias },
            ...(!campaniasAbiertas ? [] : [{ ...item, subItem: true, label: 'Listado', title: 'Todas las campañas: crear una nueva o abrir una' }]),
            ...(!campaniasAbiertas ? [] : campaniasDelMenu).map((c) => ({ ...item, subItem: true, path: `${RUTA_CAMPANIAS}?campaniaId=${c._id}`, label: nombreCortoDeCampania(c.nombre), title: `${c.nombre} · ${c.estado === 'lanzada' ? 'lanzada' : c.estado === 'cerrada' ? 'cerrada' : 'borrador'}` })),
          ],
    );
    const vacacionesGeneralGroup = { path: '#vacaciones-general', groupKey: 'vacacionesGeneral', icon: faUmbrellaBeach, label: 'Vacaciones', scope: 'global' as const, children: vacacionesGeneralChildren, accionable: true, pendientes: accionableDe('vacacion') || undefined };
    const pedidosGeneralChildren = conBloques(PEDIDOS_BLOQUES, 'pedidos');
    const compensatoriosChildren = SECCIONES_COMPENSATORIOS.filter((sec) => sec.clave !== 'config').map((sec) => adminItems.find((item) => item.path === sec.ruta)).filter(Boolean) as typeof adminItems;
    const compensatoriosGroup = { path: '#compensatorios', groupKey: 'compensatorios', icon: faScaleBalanced, label: 'Compensatorios', scope: 'global' as const, children: compensatoriosChildren, accionable: true, pendientes: (numerosCompensatorios.validacion || 0) + (numerosCompensatorios.solicitudes || 0) || undefined };
    const pedidosGeneralGroup = { path: '#pedidos-general', groupKey: 'pedidosGeneral', icon: faShoppingCart, label: 'Pedidos', scope: 'global' as const, children: pedidosGeneralChildren, accionable: true, pendientes: accionableDe('pedido') || undefined };
    /*
      ADMIN GENERAL EN DOS BLOQUES, EN ESTE ORDEN (13/12/2026, pedido del usuario), no alfabético:
       · «Operación»: Novedades, Pedidos, Contratación, Vacaciones — lo que se trabaja todos los días.
       · «Datos»: Clientes, Centros de Costos, Proyectos, Usuarios y Valoraciones — sobre qué y con quién se trabaja.
      Valoraciones no estaba en la lista del usuario: va al final de «Datos» (es un catálogo de precios; decisión mía).
      Un bloque sin nada que mostrar no deja el rótulo solo. El tenant SuperAdmin sigue con «Tenants» suelto.
    */
    const itemGeneral = (ruta: string): any => {
      if (ruta === '#pedidos') return pedidosGeneralChildren.length > 0 ? pedidosGeneralGroup : null;
      if (ruta === '#contratacion') return contratacionChildren.length > 0 ? contratacionGroup : null;
      if (ruta === '#vacaciones') return vacacionesGeneralChildren.length > 0 ? vacacionesGeneralGroup : null;
      if (ruta === '#compensatorios') return compensatoriosChildren.length > 0 ? compensatoriosGroup : null;
      if (ruta === '#usuarios') return usuariosGeneralChildren.length > 0 ? usuariosGeneralGroup : null;
      return generalSueltos.includes(ruta) ? adminItems.find((item) => item.path === ruta) ?? null : null;
    };
    const BLOQUES_GENERAL: { titulo: string; rutas: string[] }[] = isSuperAdminTenant
      ? [{ titulo: '', rutas: ['/tenants'] }]
      : [
          { titulo: 'Operación', rutas: ['/requests', '#pedidos', '#contratacion', '#vacaciones', '#compensatorios'] },
          { titulo: 'Datos', rutas: ['/clients', '/centros-costo', '/admin/projects', '#usuarios', '/valoraciones'] },
        ];
    const generalAdminItems = BLOQUES_GENERAL.flatMap((bloque) => {
      const items = bloque.rutas.map(itemGeneral).filter(Boolean);
      if (items.length === 0) return [];
      return bloque.titulo ? [{ path: `#general-${bloque.titulo}`, section: bloque.titulo }, ...items] : items;
    }) as any[];

    // Ojo: los paths de los grupos (Plantillas, ARCA, Documentos, Usuarios) NO van acá: se sacan
    // del listado plano para meterlos adentro de su subgrupo, y dejarlos también acá los duplicaría.
    // «/clients» y «/centros-costo» ya NO están acá: se mudaron a Admin GENERAL (ver `BLOQUES_GENERAL`).
    const configPaths = ['/compensatorios/config', '/requests/config', '/order-types', '/holidays', '/formas-de-pago', '/bancos', '/tipos-entidad', '/sindicatos', '/calificaciones-config', '/paises-residencia', '/contratos', '/releases-tipos', '/admin/sedes'];
    // "Mi Perfil" está en los DOS lados a propósito: como atajo en la barra de arriba (junto al
    // usuario) y acá, para quien lo busca recorriendo el menú. Entra en el orden alfabético.
    const profileItem = { path: '/mi-perfil', icon: faIdCard, label: 'Mi Perfil', scope: 'global' as const, permiso: 'config_profile:view' };

    // Subgrupo "Plantillas", alfabético. El membrete iba primero por ser prerrequisito de las demás;
    // esa relación la explica la propia pantalla, y en el menú lo que se busca es un nombre.
    const plantillasChildren = (PLANTILLAS_PATHS.map((p) => adminItems.find((item) => item.path === p)).filter(Boolean) as typeof adminItems).sort(byLabel);
    const plantillasGroup = { path: '#plantillas', groupKey: 'plantillas', icon: faFilePdf, label: 'Plantillas', scope: 'global' as const, children: plantillasChildren };

    /*
      Subgrupo "ARCA": alfabético DENTRO de cada bloque.

      Los dos bloques se conservan —los nomencladores universales bajo su encabezado, y debajo de la
      raya lo que no lo es— porque esa separación es la distinción que el menú venía escondiendo: qué
      se importa una vez y vale para todos los CUIT, y qué no. Ordenar los trece ítems en una sola
      lista dejaría «Cómo funciona» entre dos nomencladores y borraría el encabezado que lo explica.
    */
    const itemArca = (ruta: string) => adminItems.find((i) => i.path === ruta);
    const arcaNomencladores = (ARCA_NOMENCLADOR_PATHS.map(itemArca).filter(Boolean) as any[]).sort(byLabel);
    const conexionChildren = (ARCA_CONEXION_PATHS.map(itemArca).filter(Boolean) as any[]).sort(byLabel);
    /*
      Lo que no es ni nomenclador ni conexión, DERIVADO de `ARCA_PATHS` en vez de escrito de nuevo:
      una cuarta lista a mano se desincroniza en cuanto alguien agregue una pantalla al módulo, y el
      síntoma sería un ítem que desaparece del menú sin que nada avise.
    */
    const arcaOtros = ARCA_PATHS.filter((ruta) => !ARCA_NOMENCLADOR_PATHS.includes(ruta) && !ARCA_CONEXION_PATHS.includes(ruta))
      .map(itemArca)
      .filter(Boolean) as any[];
    // El subgrupo «Conexión» entra en el orden por su propio rótulo, como un hermano más.
    const arcaResto = [
      ...arcaOtros,
      ...(conexionChildren.length > 0 ? [{ path: '#arca-conexion', groupKey: 'arcaConexion', icon: faPlug, label: 'Conexión', scope: 'global' as const, children: conexionChildren }] : []),
    ].sort(byLabel);
    // «Altas Automáticas» y «Descarga de constancias» se mudaron al subgrupo «Automatizaciones» (28/11/2026).
    const arcaChildren: any[] = [
      ...(arcaNomencladores.length > 0 ? [{ path: '#arca-nomencladores', sectionKey: 'nomencladores', section: 'Nomencladores de ARCA', hint: 'Universales: se importan una vez y valen para todos los CUIT.' }] : []),
      ...arcaNomencladores,
      // La raya, solo si hay algo de los dos lados: al principio o al final no separaría nada.
      ...(arcaNomencladores.length > 0 && arcaResto.length > 0 ? [{ path: '#arca-separador', separador: true }] : []),
      ...arcaResto,
    ];
    const arcaGroup = { path: '#arca', groupKey: 'arca', icon: faLandmark, label: 'ARCA', scope: 'global' as const, children: arcaChildren };

    // Subgrupo «Vacaciones»: las secciones de las reglas, alfabético (ver VACACIONES_PATHS).
    const vacacionesChildren = (VACACIONES_PATHS.map((p) => adminItems.find((item) => item.path === p)).filter(Boolean) as typeof adminItems).sort(byLabel);
    const vacacionesGroup = { path: '#vacaciones-reglas', groupKey: 'vacacionesReglas', icon: faUmbrellaBeach, label: 'Vacaciones', scope: 'global' as const, children: vacacionesChildren };

    // Subgrupo «Automatizaciones»: lo que la plataforma hace sola, alfabético (ver AUTOMATIZACIONES_PATHS).
    const automatizacionesChildren = (AUTOMATIZACIONES_PATHS.map((p) => adminItems.find((item) => item.path === p)).filter(Boolean) as typeof adminItems).sort(byLabel);
    const automatizacionesGroup = { path: '#automatizaciones', groupKey: 'automatizaciones', icon: faBolt, label: 'Automatizaciones', scope: 'global' as const, children: automatizacionesChildren };

    // Subgrupo «DDBB»: la configuración de la base (ver DDBB_PATHS).
    const ddbbChildren = (DDBB_PATHS.map((p) => adminItems.find((item) => item.path === p)).filter(Boolean) as typeof adminItems).sort(byLabel);
    const ddbbGroup = { path: '#ddbb', groupKey: 'ddbb', icon: faDatabase, label: 'DDBB', scope: 'global' as const, children: ddbbChildren };

    // Subgrupo "Documentos", alfabético.
    const documentosChildren = (DOCUMENTOS_PATHS.map((p) => adminItems.find((item) => item.path === p)).filter(Boolean) as typeof adminItems).sort(byLabel);
    const documentosGroup = { path: '#documentos', groupKey: 'documentos', icon: faDropbox, label: 'Documentos', scope: 'global' as const, children: documentosChildren };

    // Subgrupo «Usuarios» de Configuración: Roles, Permisos y Términos y condiciones (ver ROLES_PATHS).
    const usuariosConfigChildren = ROLES_PATHS.map((p) => adminItems.find((item) => item.path === p)).filter(Boolean) as typeof adminItems;
    const usuariosConfigGroup = { path: '#usuarios-config', groupKey: 'usuariosConfig', icon: faUserGear, label: 'Usuarios', scope: 'global' as const, children: usuariosConfigChildren };

    /**
     * SUBGRUPO «EMPRESAS»: el listado y la ficha de una, juntos.
     *
     * Estaban en las dos puntas del menú —el ABM abajo, en Configuración, y el selector de ficha
     * arriba de todo bajo el rótulo «Fichas»— y son la misma entidad: la lista de empleadoras y la
     * configuración de una de ellas. Para pasar de una a otra había que cruzar el sidebar entero, y
     * el rótulo de arriba no decía que ahí adentro se configuraba nada.
     *
     * El selector no es un link, así que entra como ítem `custom`: el grupo dibuja el componente en
     * el lugar donde iría un hijo. Con una empresa elegida, sus secciones (Información, ARCA,
     * Contratos) cuelgan de ahí, que es donde se las va a buscar.
     */
    const empresasItem = adminItems.find((item) => item.path === EMPRESAS_PATH);
    const fichaEmpresaItem = showEmpresaContext
      ? {
          path: '#ficha-empresa',
          custom: (
            <div key="ficha-empresa" className="pt-1">
              <EmpresaSelector />
              {selectedEmpresa && <EmpresaContextMenu />}
            </div>
          ),
        }
      : null;
    // El rótulo del hijo: sin él, el selector aparecía suelto debajo de «Empresas» y no se leía
    // como la segunda opción del grupo. Usa el tipo `section`, que el renderer ya dibuja.
    const fichaEmpresaLabel = { path: "#ficha-empresa-label", section: "Ficha de empresa", hint: "Abrí la ficha de una empleadora para configurar sus obras sociales, convenios, domicilios y contratos." };
    // LA FICHA VA PRIMERO: es lo que se abre todos los días —de ella cuelgan ARCA y los contratos—
    // mientras que el listado se toca cuando se da de alta una empleadora nueva, que es cada tanto.
    const empresasChildren = [...(fichaEmpresaItem ? [fichaEmpresaLabel, fichaEmpresaItem] : []), ...(empresasItem ? [empresasItem] : [])] as any[];
    const empresasGroup = { path: '#empresas', groupKey: 'empresas', icon: faBuilding, label: 'Empresas', scope: 'global' as const, children: empresasChildren };

    const configTodos = [
      ...adminItems.filter((item) => configPaths.includes(item.path)),
      ...(puedeAbrir('/mi-perfil') ? [profileItem] : []),
      ...(plantillasChildren.length > 0 ? [plantillasGroup] : []),
      ...(arcaChildren.length > 0 ? [arcaGroup] : []),
      ...(automatizacionesChildren.length > 0 ? [automatizacionesGroup] : []),
      ...(ddbbChildren.length > 0 ? [ddbbGroup] : []),
      ...(vacacionesChildren.length > 0 ? [vacacionesGroup] : []),
      ...(documentosChildren.length > 0 ? [documentosGroup] : []),
      ...(usuariosConfigChildren.length > 0 ? [usuariosConfigGroup] : []),
      ...(empresasChildren.length > 0 ? [empresasGroup] : []),
      ...(adminItems.filter((item) => item.path === '/users/import-wp')),
    ] as any[];
    /*
      CONFIGURACIÓN EN BLOQUES CON TÍTULO (13/12/2026, pedido del usuario: «como Admin GENERAL»):
       · «Operación»: las reglas de los módulos de Admin GENERAL, en el MISMO orden que allá (Novedades, Pedidos,
         Contratos, Vacaciones), así quien busca la configuración de un módulo la encuentra en el mismo lugar.
       · «Organización»: quién es la empresa y quién entra (Empresas, Sedes, Usuarios, Mi Perfil).
       · «Catálogos»: las listas que se eligen en los formularios.
       · «Sistema»: integraciones, documentos y la base.
      Adentro de Organización, Catálogos y Sistema, alfabético. Lo que no esté en ninguna lista cae en «Sistema»,
      para que una pantalla nueva no desaparezca del menú sin que nada avise.
    */
    const BLOQUES_CONFIG: { titulo: string; rutas: string[]; alfabetico?: boolean }[] = [
      { titulo: 'Operación', rutas: ['/requests/config', '/order-types', '/contratos', '#vacaciones-reglas', '/compensatorios/config'] },
      { titulo: 'Organización', rutas: ['#empresas', '/admin/sedes', '#usuarios-config', '/mi-perfil'], alfabetico: true },
      { titulo: 'Catálogos', rutas: ['/calificaciones-config', '/bancos', '/tipos-entidad', '/holidays', '/formas-de-pago', '/paises-residencia', '/sindicatos'], alfabetico: true },
      { titulo: 'Sistema', rutas: ['#arca', '#automatizaciones', '#ddbb', '#documentos', '/users/import-wp', '#plantillas', '/releases-tipos'], alfabetico: true },
    ];
    const rutasConBloque = BLOQUES_CONFIG.flatMap((bloque) => bloque.rutas);
    const configSueltos = configTodos.filter((item) => !rutasConBloque.includes(item.path));
    const configItems = BLOQUES_CONFIG.flatMap((bloque, i) => {
      const items = [
        ...bloque.rutas.map((ruta) => configTodos.find((item) => item.path === ruta)).filter(Boolean),
        ...(i === BLOQUES_CONFIG.length - 1 ? configSueltos : []),
      ] as any[];
      if (bloque.alfabetico) items.sort(byLabel);
      if (items.length === 0) return [];
      return [{ path: `#config-${bloque.titulo}`, section: bloque.titulo }, ...items];
    }) as any[];

    /*
      EL COLOR DE CADA SECCIÓN (13/12/2026, pedido del usuario: «saber dónde estoy parado», «sólo el fondo de los
      íconos, transparente, y el hover o la selección; no los textos»): Admin GENERAL en celeste y Configuración en
      amarillo. Se pinta la cajita del ícono (un tinte transparente), el hover de la fila y la fila elegida. Los textos
      quedan como estaban. Tonos SUAVES (pedido del usuario): tintes bajos y el ícono apagado, no saturado.
      Sin tono (otros menús) se ve como antes.
    */
    const TONOS = {
      general: {
        caja: 'bg-sky-50 text-sky-600/80 dark:bg-sky-400/10 dark:text-sky-200/70 group-hover:bg-sky-100 dark:group-hover:bg-sky-400/15',
        cajaActiva: 'bg-sky-200/70 text-sky-800 dark:bg-sky-400/25 dark:text-sky-100',
        hover: 'hover:bg-sky-50/70 dark:hover:bg-sky-400/5',
        filaActiva: 'bg-sky-50 dark:bg-sky-400/10 border-sky-200 dark:border-sky-400/20',
        hijoActivo: 'bg-sky-50/70 dark:bg-sky-400/5',
        paso: 'bg-sky-500/70',
      },
      config: {
        caja: 'bg-yellow-50 text-yellow-600/80 dark:bg-yellow-400/10 dark:text-yellow-200/70 group-hover:bg-yellow-100 dark:group-hover:bg-yellow-400/15',
        cajaActiva: 'bg-yellow-200/70 text-yellow-800 dark:bg-yellow-400/25 dark:text-yellow-100',
        hover: 'hover:bg-yellow-50/70 dark:hover:bg-yellow-400/5',
        filaActiva: 'bg-yellow-50 dark:bg-yellow-400/10 border-yellow-200 dark:border-yellow-400/20',
        hijoActivo: 'bg-yellow-50/70 dark:bg-yellow-400/5',
        paso: 'bg-yellow-500/70',
      },
    } as const;
    const renderMenuItem = (item: any, isChild = false, tono?: keyof typeof TONOS) => {
      const t = tono ? TONOS[tono] : null;
      const hoverFila = t ? t.hover : 'hover:bg-gray-100 dark:hover:bg-blue-900/50';
      /*
        Hijo que NO es un link: un componente propio (hoy, el selector de ficha de empresa).

        Se dibuja tal cual, sin la fila de ícono + texto que arma el resto: ese componente ya trae su
        propio chip y su submenú, y envolverlo en la plantilla de un ítem lo dejaría con dos marcos.
      */
      if (item.custom) return <React.Fragment key={item.path}>{item.custom}</React.Fragment>;

      // Raya divisoria dentro de un subgrupo. No es navegable ni tiene texto.
      if (item.separador) {
        return <div key={item.path} className="my-2 border-t border-gray-200 dark:border-gray-700" role="separator" />;
      }

      /*
        EL NÚMERO DE LA BANDEJA: entre paréntesis, al lado del nombre.

        Es el mismo gesto que el título de cada pantalla («Solicitudes (1)»), así que el menú y lo
        que se abre dicen el número igual. Con un globo naranja el menú parecía una app de mensajes:
        cinco rótulos tranquilos y una mancha de color que se llevaba toda la atención, todo el
        tiempo, por algo que no es urgente sino pendiente.

        LAS BANDEJAS DEL FLUJO DICEN «(0)» (14/11/2026, pedido del usuario): sin número no se sabía si
        estaba vacía o si todavía no se había contado, y confundía. Sin número = todavía no se contó.
        El grupo cerrado («Contratación») sigue sin dibujar el cero.
      */
      const bandeja = (item as any).pendientes as number | undefined;
      const esBandejaDelFlujo = (item as any).paso !== undefined;
      const pill =
        bandeja !== undefined && (bandeja > 0 || esBandejaDelFlujo) ? (
          <span title={(item as any).accionable === false ? `${bandeja} en esta bandeja` : `${bandeja} ${bandeja === 1 ? 'cosa' : 'cosas'} para resolver`} className="!ml-1.5 shrink-0 text-xs lg:text-[11px] font-semibold text-gray-500 dark:text-gray-400">
            ({bandeja})
          </span>
        ) : null;

      // Encabezado de sección dentro de un subgrupo (ej: "Nomencladores de ARCA"). No es navegable:
      // separa lo universal de lo que no lo es, que es la distinción que el menú venía escondiendo.
      if (item.section) {
        return (
          <div key={item.path} className="px-2 pt-3 pb-1 select-none" title={item.hint}>
            <span className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">{item.section}</span>
          </div>
        );
      }

      // Subgrupo colapsable (ej: "Plantillas", "ARCA"). No es un link navegable.
      if (item.children) {
        const isOpen = !!openGroups[item.groupKey];
        return (
          <div key={item.path}>
            <button
              type="button"
              onClick={() => toggleGroup(item.groupKey)}
              className={`w-full group flex items-center justify-between px-2 py-2 rounded transition-all text-gray-700 dark:text-gray-300 ${hoverFila}`}
            >
              <div className="flex items-center space-x-3 lg:space-x-2 flex-1 min-w-0">
                {/*
                  Un subgrupo ANIDADO se dibuja como sus hermanos, con el ícono plano.

                  La caja gris es lo que distingue un grupo de primer nivel de los ítems que cuelgan
                  de él. Repetirla un nivel más abajo hacía que «Conexión» pesara más que los
                  nomencladores que tiene al lado, y el menú se leyera como tres jerarquías en vez de
                  dos. Lo que dice que es un grupo es la flecha de la derecha, que ya está.
                */}
                {isChild ? (
                  <span className="h-8 w-8 flex items-center justify-center shrink-0 text-gray-500 dark:text-gray-400">
                    <FontAwesomeIcon icon={item.icon} className="h-4 w-4" />
                  </span>
                ) : (
                  <div className={`h-8 w-8 flex items-center justify-center rounded-md transition-colors ${t ? t.caja : 'bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-300 group-hover:bg-gray-300 dark:group-hover:bg-blue-800'}`}>
                    <FontAwesomeIcon icon={item.icon} className="h-4 w-4" />
                  </div>
                )}
                <span className="font-medium truncate">{item.label}</span>
                {/* Cerrado, el número es lo único que dice que adentro hay trabajo. */}
                {pill}
              </div>
              <FontAwesomeIcon icon={isOpen ? faChevronDown : faChevronRight} className="ml-2 h-3 w-3 shrink-0" />
            </button>

            {isOpen && <nav className="space-y-1 mt-1 ml-5 lg:ml-4 pl-2 border-l-2 border-gray-200 dark:border-gray-700">{item.children.map((child: any) => renderMenuItem(child, true, tono))}</nav>}
          </div>
        );
      }

      if (item.external) {
        return (
          <a
            key={item.path}
            href={item.path}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              handleMenuClick();
              onItemClick?.();
            }}
            className="group flex items-center justify-between px-2 py-2 transition-colors text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
          >
            <div className="flex items-center space-x-3 lg:space-x-2">
              <FontAwesomeIcon icon={item.icon} className="h-5 w-5" />
              <span className="font-medium">{item.label}</span>
            </div>
            <FontAwesomeIcon icon={faArrowUpRightFromSquare} className="h-3 w-3 opacity-50 group-hover:opacity-100 transition-opacity" />
          </a>
        );
      }

      if (item.path === '#') {
        return (
          <button
            key={item.label}
            onClick={() => {
              setIsSettingsOpen(true);
              onItemClick?.();
            }}
            className="group relative flex items-center justify-between px-2 py-2 rounded transition-all w-full text-left text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-blue-900/50"
          >
            <div className="flex items-center space-x-3 lg:space-x-2 flex-1 min-w-0">
              <FontAwesomeIcon icon={item.icon} className="h-5 w-5 flex-shrink-0" />
              <span className="font-medium truncate">{item.label}</span>
            </div>
            {SHOW_MENU_COUNTS && item.count !== undefined && <span className={`ml-2 flex-shrink-0 inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${item.count > 0 ? 'bg-slate-500/20 text-slate-500 dark:bg-white/20 dark:text-white' : 'bg-red-500/20 text-red-700 dark:bg-red-500/20 dark:text-red-400'}`}>{item.count}</span>}
          </button>
        );
      }

      // Rótulo de un submenú siempre abierto (Vacaciones › Campañas): no navega, sólo agrupa lo que va debajo.
      if (item.encabezado) {
        return (
          <button key={item.path} type="button" onClick={item.onAlternar} aria-expanded={!!item.abierto} className="w-full flex items-center justify-between px-2 py-2 rounded border border-transparent text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700/50 transition-all select-none">
            <span className="flex items-center space-x-3 lg:space-x-2 min-w-0">
              <span className="h-8 w-8 flex items-center justify-center shrink-0 text-gray-500 dark:text-gray-400">
                <FontAwesomeIcon icon={item.icon} className="h-4 w-4" />
              </span>
              <span className="font-medium truncate">{item.label}</span>
            </span>
            <FontAwesomeIcon icon={item.abierto ? faChevronDown : faChevronRight} className="ml-2 h-3 w-3 shrink-0" />
          </button>
        );
      }

      // Disabled state (también las funciones en desarrollo: ver `usePermisoInactivo`)
      /*
        EN DESARROLLO APAGA EL USO, NO LA CONFIGURACIÓN (08/12/2026, pedido del usuario: «que esté desactivado en Admin
        pero no en Configuración»). Un permiso `config_…` marcado en desarrollo no apaga su ítem: la configuración es
        justamente lo que se deja listo mientras la función se termina (p. ej. Configuración › Pedidos con Pedidos en
        desarrollo). El ítem de uso (`admin_…`) sí se apaga.
      */
      const enDesarrollo = !String(item.permiso || '').startsWith('config_') && inactivo(item.permiso);
      if (item.disabled || enDesarrollo) {
        const rotulo = enDesarrollo ? 'En desarrollo' : item.badge;
        return (
          <div key={item.path} title={rotulo ? `${item.label}: ${String(rotulo).toLowerCase()}` : undefined} className="group relative flex items-center justify-between px-2 py-2 rounded transition-all cursor-not-allowed opacity-60 bg-gray-100 dark:bg-gray-700 select-none">
            <div className="flex items-center space-x-3 lg:space-x-2 flex-1 min-w-0">
              <div className="h-8 w-8 flex items-center justify-center rounded-md bg-gray-200 dark:bg-gray-600">
                <FontAwesomeIcon icon={item.icon} className="h-4 w-4" />
              </div>
              <span className="font-medium truncate">{item.label}</span>
              {rotulo && <span className={`ml-1 shrink-0 px-2 py-0.5 rounded text-[8px] font-bold ${enDesarrollo ? 'bg-amber-500' : item.badgeColor || 'bg-green-500'} text-white uppercase`}>{rotulo}</span>}
            </div>
          </div>
        );
      }
      return (
        <Link key={item.path} to={item.path} onClick={onItemClick} title={item.title || item.label} aria-current={isActive(item.path) ? 'page' : undefined} className={`${item.subItem ? 'ml-6 ' : ''}group relative flex items-center justify-between px-2 py-2 rounded border transition-all ${isActive(item.path) ? (isChild ? `border-transparent text-primary-700 dark:text-primary-300 font-semibold ${t ? t.hijoActivo : ''} ${hoverFila}` : `text-primary-700 dark:text-primary-300 ${t ? t.filaActiva : 'bg-primary-100 dark:bg-primary-900/30 border-blue-300 dark:border-blue-800'}`) : `border-transparent text-gray-700 dark:text-gray-300 ${hoverFila}`}`}>
          <div className="flex items-center space-x-3 lg:space-x-2 flex-1 min-w-0">
            {item.paso ? (
              // Paso del circuito: el número dice el orden, que es el dato.
              <span className="h-8 w-8 flex items-center justify-center shrink-0">
                <span className={`flex items-center justify-center h-5 w-5 rounded-full text-[11px] font-bold ${isActive(item.path) ? `${t ? t.paso : 'bg-blue-600'} text-white` : 'bg-gray-200 text-gray-500 dark:bg-gray-700 dark:text-gray-400'}`}>{item.paso}</span>
              </span>
            ) : isChild ? (
              <span className="h-8 w-8 flex items-center justify-center shrink-0 text-gray-500 dark:text-gray-400">
                <FontAwesomeIcon icon={item.icon} className="h-4 w-4" />
              </span>
            ) : (
              <div className={`h-8 w-8 flex items-center justify-center rounded-md transition-colors ${isActive(item.path) ? (t ? t.cajaActiva : 'bg-primary-600 text-white dark:bg-primary-700/30') : (t ? t.caja : 'bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-300 group-hover:bg-gray-300 dark:group-hover:bg-blue-800')}`}>
                <FontAwesomeIcon icon={item.icon} className="h-4 w-4" />
              </div>
            )}
            {/* El nombre de un paso entra entero (en dos renglones si hace falta): cortado con «…» no se distinguía uno de otro. */}
            <span className={`font-medium ${item.paso || item.entero ? 'leading-tight' : 'truncate'}`}>{item.label}</span>
            {item.badge && <span className={`ml-1 px-2 py-0.5 rounded text-[8px] font-bold ${item.badgeColor || 'bg-green-500'} text-white uppercase`}>{item.badge}</span>}
            {pill}
          </div>

          {SHOW_MENU_COUNTS && item.count !== undefined && <span className={`ml-2 flex-shrink-0 inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${item.count > 0 ? 'bg-slate-500/20 text-slate-500 dark:bg-white/20 dark:text-white' : 'bg-red-500/20 text-red-700 dark:bg-red-500/20 dark:text-red-400'}`}>{item.count}</span>}
        </Link>
      );
    };

    /*
      CADA SECCIÓN CON SU COLOR (13/12/2026, pedido del usuario: «saber dónde estoy parado»): el ícono de Admin GENERAL
      va en celeste y el de Configuración en amarillo, siempre (el texto del rótulo, no: ver TONOS).
    */
    const contieneLaRuta = (items: any[]): boolean => items.some((item) => item.path === location.pathname || (Array.isArray(item.children) && contieneLaRuta(item.children)));
    const enGeneral = contieneLaRuta(generalAdminItems);
    const enConfig = !enGeneral && contieneLaRuta(configItems);
    seccionDeLaRuta.current = enGeneral ? 'general' : enConfig ? 'config' : null;

    return (
      <div className="lg:text-[13px]">
        {/* ADMIN GENERAL (RRHH) */}
        {generalAdminItems.length > 0 && (
          <div className="px-2 mb-2">
            <button onClick={() => toggleAdminSection('general')} className="w-full flex items-center justify-between text-sm lg:text-xs font-medium text-gray-500 dark:text-gray-400 tracking-wider hover:text-gray-700 dark:hover:text-gray-300 transition-colors pb-2 pt-2">
              <span>
                <FontAwesomeIcon icon={faUsersGear} className="mr-2 h-4 w-4 text-sky-500/80 dark:text-sky-300/70" />
                Admin <span className="uppercase">General</span>
              </span>
              <FontAwesomeIcon icon={openAdminSection === 'general' ? faChevronDown : faChevronRight} className="h-3 w-3" />
            </button>

            {openAdminSection === 'general' && <nav className="space-y-1 pb-2">{generalAdminItems.map((item) => renderMenuItem(item, false, 'general'))}</nav>}
          </div>
        )}

        {/* "Admin USUARIOS" ya no es una sección de primer nivel: Áreas, Cargos, Niveles, Roles y
            Usuarios son catálogos, no un módulo de trabajo, y viven en Configuración → Usuarios. */}

        {/* CONFIGURACIÓN */}
        {configItems.length > 0 && (
          <div className="px-2 mb-2">
            <button onClick={() => toggleAdminSection('config')} className="w-full flex items-center justify-between text-sm lg:text-xs font-medium text-gray-500 dark:text-gray-400 tracking-wider hover:text-gray-700 dark:hover:text-gray-300 transition-colors pb-2 pt-2">
              <span>
                <FontAwesomeIcon icon={faCog} className="mr-2 h-4 w-4 text-yellow-500/80 dark:text-yellow-200/70" />
                Configuración
              </span>
              <FontAwesomeIcon icon={openAdminSection === 'config' ? faChevronDown : faChevronRight} className="h-3 w-3" />
            </button>

            {openAdminSection === 'config' && <nav className="space-y-1 pb-2">{configItems.map((item) => renderMenuItem(item, false, 'config'))}</nav>}
          </div>
        )}
      </div>
    );
  };

  const showClientContext = useMemo(() => {
    const isSuperAdminTenant = user?.tenantSlug === 'superadmin';
    const hasClientsPermission = hasPermission('client:view');
    return !isSuperAdminTenant && hasClientsPermission;
  }, [user?.tenantSlug, hasPermission]);

  /** Empresa comparte permiso con su ABM: es la misma entidad, vista como eje de trabajo. */
  const showEmpresaContext = useMemo(() => {
    const isSuperAdminTenant = user?.tenantSlug === 'superadmin';
    return !isSuperAdminTenant && hasPermission('config_empresas:view');
  }, [user?.tenantSlug, hasPermission]);

  /**
   * Arriba del menú queda SOLO el cliente, y sin rótulo.
   *
   * Decía «FICHAS» y agrupaba dos cosas que no son lo mismo. La palabra no aclaraba: nombraba una
   * categoría inventada para el menú, que no aparece en ninguna otra parte de la app ni en cómo se
   * habla del trabajo. Quien buscaba la configuración de una empresa no la buscaba bajo «Fichas».
   *
   * La ficha de empresa se mudó a Configuración → Empresas, junto al ABM: son la misma entidad
   * —el listado y la ficha de una— y estaban en dos puntas opuestas del menú.
   *
   * Es un VALOR JSX, no un componente definido acá adentro. Un `const X: React.FC` dentro del cuerpo
   * es un tipo de componente nuevo en cada render del padre, así que React desmonta y vuelve a montar
   * el subárbol y el selector perdería su estado (el desplegable se cerraría solo). Es el mismo
   * motivo por el que el estado de los subgrupos de `NavMenu` vive en el padre.
   */
  const contextBlocks = showClientContext && (
    <div>
      <ClientSelector />
      {selectedClient && <ClientContextMenu />}
    </div>
  );

  const LogoutButton: React.FC<{ onClick?: () => void; className?: string }> = ({ onClick, className = '' }) => (
    <button
      onClick={() => {
        logout();
        onClick?.();
      }}
      className={`flex items-center space-x-3 w-full  py-3 rounded text-red-500 dark:text-red-500 hover:text-red-500/70 dark:hover:text-red-500/80 transition-colors ${className}`}
    >
      <FontAwesomeIcon icon={faRightFromBracket} className="h-5 w-5" />
      <span className="font-medium lg:hidden"></span>
    </button>
  );

  return (
    <>
      <nav className="bg-white dark:bg-gray-800 shadow-sm border-b border-gray-200 dark:border-gray-700 sticky top-0 z-40">
        <div className="px-4 sm:px-6">
          <div className="flex justify-between items-center h-16">
            <div className="lg:hidden">
              <button onClick={() => setOpen((v) => !v)} className="p-2 rounded hover:bg-gray-1 flex-1 overflow-y-auto space-y-4 mb-4000 dark:hover:bg-gray-700 transition-colors">
                {open ? <FontAwesomeIcon icon={faXmark} className="h-6 w-6 text-gray-600 dark:text-gray-300" /> : <FontAwesomeIcon icon={faBars} className="h-6 w-6 text-gray-600 dark:text-gray-300" />}
              </button>
            </div>
            <div>
              <Logo sizeClass="text-3xl" wrapperClassName="flex items-center select-none" />
            </div>
            <div className="flex items-center justify-center space-x-2">
              <div className="hidden lg:block">
                <UserCard />
              </div>
              {/*               {isDeployButtonVisible() && (
                <button onClick={handleRedeploy} onMouseEnter={loadDeployMeta} disabled={isDeploying} className="relative p-2 rounded hover:bg-blue-100 dark:hover:bg-blue-900/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed group">
                  <FontAwesomeIcon icon={faRocket} className={`h-5 w-5 text-blue-600 dark:text-blue-400}`} />
                  <div className="absolute top-full left-1/2 mt-2 -translate-x-1/2 flex flex-col items-center opacity-0 group-hover:opacity-100 transition-opacity duration-200 z-50">
                    <div className="w-0 h-0 border-l-4 border-r-4 border-b-4 border-transparent border-b-gray-800 dark:border-b-gray-700"></div>
                    <span className="rounded-md bg-gray-800 dark:bg-gray-700 text-white text-xs px-2 py-1 shadow-md whitespace-nowrap">
                      <div className="font-semibold flex flex-col">Vercel Deploy</div>
                      {deployMetaLoading ? (
                        <span className="ml-2 opacity-80">cargando…</span>
                      ) : deployMetaError ? (
                        <span className="ml-2 opacity-80">sin datos</span>
                      ) : deployMeta?.shortSha ? (
                        <>
                          <span className="ml-2">•</span>
                          {deployMeta.url ? (
                            <a href={`https://${deployMeta.url}`} target="_blank" rel="noopener noreferrer" className="ml-2 underline underline-offset-2" title={deployMeta.commitMessage || deployMeta.sha}>
                              {deployMeta.shortSha}
                            </a>
                          ) : (
                            <span className="ml-2" title={deployMeta.commitMessage || deployMeta.sha}>
                              {deployMeta.shortSha}
                            </span>
                          )}
                          {deployMeta.branch ? <span className="ml-2 opacity-80">({deployMeta.branch})</span> : null}
                          {deployMeta.createdAt ? (
                            <>
                              <span className="ml-2">•</span>
                              <span className="ml-2 opacity-80">{formatDateTime(deployMeta.createdAt)}</span>
                            </>
                          ) : null}
                        </>
                      ) : (
                        <span className="ml-2 opacity-80">sin datos</span>
                      )}
                    </span>
                  </div>
                </button>
              )} */}

              {/* Acceso rápido a "Mi Perfil". Lleva el texto al lado porque la credencial sola no se
                  entendía: en una fila de íconos sueltos no hay nada que diga qué abre. También está
                  en Configuración, para quien lo busca por el menú. */}
              {puedeAbrir('/mi-perfil') && (
                <Link to="/mi-perfil" title="Mi Perfil" className={`inline-flex items-center gap-2 px-2.5 py-2 rounded text-sm font-medium transition-colors ${isActive('/mi-perfil') ? 'bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300' : 'hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300'}`}>
                  <FontAwesomeIcon icon={faIdCard} className="h-5 w-5" />
                  <span className="hidden sm:inline">Mi Perfil</span>
                </Link>
              )}
              <div className="sticky bottom-0 left-0 right-0 bg-white dark:bg-gray-800 py-2 border-t border-gray-200 lg:border-hidden dark:border-gray-700 px-4 hidden lg:block">
                <LogoutButton onClick={() => setOpen(false)} />
              </div>
            </div>
          </div>
        </div>

        {open && <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px]" onClick={() => setOpen(false)} />}
        <div className={`fixed top-0 left-0 z-50 h-svh w-80 bg-white dark:bg-gray-800 transform transition-transform duration-300 ease-in-out ${open ? 'translate-x-0' : '-translate-x-full'}`} aria-hidden={!open}>
          <div className="p-4 pb-0">
            <div className="flex items-start justify-between border-b border-gray-700 mb-2">
              <div>
                <Logo sizeClass="text-2xl" />
              </div>
              <button onClick={() => setOpen(false)} className="p-3 rounded hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors">
                <FontAwesomeIcon icon={faXmark} className="h-5 w-5 text-gray-600 dark:text-gray-300" />
              </button>
            </div>
          </div>

          <div className="flex flex-col h-full">
            <div className="flex-1 overflow-y-auto p-4 pt-1 space-y-3">
              {contextBlocks && <div className="bg-white dark:bg-gray-800 mb-4">{contextBlocks}</div>}
              <div>
                <NavMenu onItemClick={() => setOpen(false)} />
              </div>
            </div>
          </div>

          <div className="lg:hidden sticky bottom-0 left-0 right-0 bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 p-4 flex justify-between items-center">
            <div>
              <UserCard />
            </div>
            <div>
              <LogoutButton onClick={() => setOpen(false)} />
            </div>
          </div>
        </div>
      </nav>

      {/* `lg:w-sidebar` es un token de Tailwind: el contenido usa `lg:pl-sidebar` y los dos tienen
          que moverse juntos (ver `tailwind.config.js`). */}
      <aside className="hidden lg:flex lg:flex-col lg:w-sidebar lg:fixed lg:inset-y-0 lg:bg-white lg:dark:bg-gray-800 lg:border-r lg:border-gray-200 lg:dark:border-gray-700">
        <div className="flex flex-col flex-1 min-h-0">
          <div className="flex flex-col pt-5 pb-4 overflow-y-auto mt-12">
            {contextBlocks && (
              <div className="px-3">
                <div className="bg-white dark:bg-gray-800 dark:border-gray-700 pt-4">{contextBlocks}</div>
              </div>
            )}
            <div className="px-3 mb-4">
              <div className={`bg-white dark:bg-gray-800 py-2`}>
                <NavMenu onItemClick={() => setOpen(false)} />
              </div>
            </div>
          </div>
          <div className="px-3 pb-4 lg:hidden">
            <LogoutButton />
          </div>
        </div>
      </aside>
      <SettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
    </>
  );
};
