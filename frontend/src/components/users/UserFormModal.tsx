import { esPersonaJuridica, mismasPalabras, nombreSinPartir, sugerirParticion } from "@compartido/nombreEntero";
import React, { useEffect, useRef, useState } from "react";
import { usersAPI, User } from "../../api/users";
import { rolesAPI, Role } from "../../api/roles";
import { roleFrameAPI, RoleFrameItem } from "../../api/roleFrames";
import { infoAPI, InfoItem } from "../../api/info";
import { createSimpleCatalogApi, SimpleCatalogItem } from "../../api/simpleCatalog";
import { InfoModal } from "../ui/InfoModal";
import { CuitInput, isValidCuit } from "../ui/CuitInput";
import { Modal } from "../ui/Modal";
import { BloqueEstado } from "../ui/BloqueEstado";
import { sweetAlert } from "../../utils/sweetAlert";
import { CBU_DIGITOS, soloDigitosCbu, cbuIncompleto as esCbuIncompleto, completarCvu, cambiosPorCbu, entidadDelCbu, errorDeCbu } from "../../utils/cbu";
import { EstadoCbu } from "./EstadoCbu";
import { opcionesTipoEntidad, camposDe, labelTipo, declaraSinBanco, resumenSinBanco } from "../../utils/bancarios";
import { tiposEntidadAPI, TipoEntidadFinanciera } from "../../api/tiposEntidadFinanciera";
import { afipAPI } from "../../api/afip";
import { cuitEsValido } from "../../utils/cuit";
import { CuentasDeTerceros, lineaDeCuenta, PestanasCuentas, SelectorCobraEn, TarjetaCuenta, type PestanaCuentas } from "./CuentasDeTerceros";
import { formatCuit } from "../ui/CuitInput";
import { cobraEnDe, mensajeCuitPropioEnTercero, terceroConCuitPropio, tieneCuentaPropia, type CobraEn, type CuentaDeTercero } from "@compartido/cuentasDeTerceros";
import { generarPassword } from "../../utils/password";
import { mensajeErrorArca } from "../../utils/errorArca";
import { fuzzyMatch } from "../../utils/searchHelpers";
// Las tarjetas de la app no se eligen acá: salen de los roles. Ver ese módulo.
import { CAPACIDAD_ITEMS, MOBILE_ACTIVITY_LOGS, MOBILE_ITEMS, esCapacidad, esPermisoMobile, esPermisoPlataforma } from "../../utils/permisosMobile";
import { esNacionalidadArgentina, tiposDocumentoParaNacionalidad, tipoDocumentoSigueValido, opcionArgentina, esCuilObligatorio, opcionesDeNacionalidad, valorDeNacionalidad, leerNacionalidadElegida, tipoDocumentoDeArca } from "../../utils/nacionalidadDocumento";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faUser, faUserShield, faEye, faEyeSlash, faMapMarkerAlt, faUniversity, faSearch, faTimes, faMobileAlt, faKey, faCheck, faXmark, faCircleInfo, faSpinner, faLandmark, faCircleCheck, faWandMagicSparkles, faPlus } from "@fortawesome/free-solid-svg-icons";

type ModalTab = "general" | "domicilio" | "bancarios" | "sistema";

/**
 * Una sección de roles con su interruptor: el mismo dibujo que `SeccionPermisos` del editor de roles
 * (Usuarios → Roles), para que las dos pantallas se lean igual. Apagada se pliega y dice «apagado».
 */
const SeccionRoles: React.FC<{ titulo: string; icono: any; prendida: boolean; cantidad: number; onToggle: () => void; extra?: React.ReactNode; children: React.ReactNode }> = ({ titulo, icono, prendida, cantidad, onToggle, extra, children }) => (
  <div className={`rounded-lg border transition-colors ${prendida ? "border-gray-200 dark:border-gray-700" : "border-dashed border-gray-200 dark:border-gray-700"}`}>
    {/* La fila NO es un botón: adentro puede haber otros. Lo clickeable es el interruptor con su etiqueta. */}
    <div className="flex w-full items-center gap-3 px-4 py-3">
      <button type="button" onClick={onToggle} aria-pressed={prendida} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <span className={`relative inline-flex h-5 w-9 flex-shrink-0 items-center rounded-full transition-colors ${prendida ? "bg-blue-600" : "bg-gray-300 dark:bg-gray-600"}`}>
          <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${prendida ? "translate-x-4" : "translate-x-0.5"}`} />
        </span>
        <FontAwesomeIcon icon={icono} className={prendida ? "text-blue-600 dark:text-blue-400" : "text-gray-400"} />
        <span className={`text-xs font-bold uppercase tracking-wider ${prendida ? "text-gray-700 dark:text-gray-200" : "text-gray-400"}`}>{titulo}</span>
        <span className="truncate text-xs text-gray-500 dark:text-gray-400">{cantidad > 0 ? `${cantidad} rol${cantidad > 1 ? "es" : ""}` : prendida ? "sin roles todavía" : "apagado"}</span>
      </button>
      {extra}
    </div>
    {prendida && <div className="px-4 pb-4">{children}</div>}
  </div>
);

/**
 * El orden de las pestañas, en un solo lugar.
 *
 * Lo usa el «Siguiente» del alta para saber a cuál ir. Antes era un ternario encadenado
 * (`general ? domicilio : bancarios`), que con una pestaña más habría que anidar otra vez y ya no
 * diría cuál es el orden de un vistazo.
 */
const ORDEN_TABS: ModalTab[] = ["general", "domicilio", "bancarios", "sistema"];

const sindicatosApi = createSimpleCatalogApi("/sindicatos");
/**
 * LAS ENTIDADES FINANCIERAS SALEN DEL ABM, no de «infos?type=banco».
 *
 * Hay DOS catálogos con lo mismo y no son iguales: la colección `infos` es de donde salía este
 * select, y la colección `bancos` es la que administra Configuración → Entidades Financieras, con su
 * alta, su import de Excel y —lo que importa acá— el campo `tipoEntidad`.
 *
 * Mientras se pidió solo el nombre la diferencia no se veía. Al filtrar por tipo sí: los de `infos`
 * no tienen `tipoEntidad`, así que elegir «Billetera Virtual» dejaba la lista VACÍA. El registro
 * público ya leía del ABM (ver `routes/auth.ts`), y por eso allá funcionaba y acá no.
 *
 * Es el mismo problema que tenían los centros de costo: la pantalla que administra un catálogo y la
 * que lo usa mirando lugares distintos.
 */
const bancosApi = createSimpleCatalogApi("/bancos");
// País del DOMICILIO: ABM propio, distinto de los países de FRAME que usan nacimiento y nacionalidad.
const paisesResidenciaApi = createSimpleCatalogApi("/paises-residencia");

/**
 * El [+] que abre el selector de un campo de elección múltiple.
 *
 * Mismo estilo que el «nuevo» del encabezado de Usuarios —azul, cuadrado, solo el ícono— para que
 * «agregar» se vea igual en toda la pantalla. Vive en la CABECERA del bloque y no entre los badges:
 * ahí no se mueve de lugar a medida que se eligen cosas, así que se puede volver a apretar sin
 * buscarlo.
 */
const BotonAgregar: React.FC<{ onClick: () => void; title: string }> = ({ onClick, title }) => (
  <button
    type="button"
    onClick={onClick}
    /*
      SIN `title`, a propósito: el tooltip nativo se dibuja arriba y a la izquierda del cursor, y acá
      eso cae justo sobre el nombre del campo y su ⓘ, tapándolos. No hay forma de reposicionarlo.
      El `aria-label` queda para los lectores de pantalla, que es lo que el `title` aportaba de más:
      un [+] pegado al nombre del bloque ya dice qué agrega.
    */
    aria-label={title}
    className="inline-flex items-center justify-center px-1.5 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors normal-case tracking-normal font-normal"
  >
    <FontAwesomeIcon icon={faPlus} className="h-3 w-3" />
  </button>
);

/**
 * Cómo se muestra un sindicato en la lista: "SIGLA — Nombre".
 *
 * La sigla adelante porque es como se los nombra en la práctica (nadie dice "Sindicato Argentino de
 * Televisión"), pero sin tapar el nombre: dos gremios distintos pueden tener siglas parecidas y la
 * sigla sola no alcanza para elegir bien. Si el registro no tiene sigla, queda solo el nombre.
 */
const nombreSindicato = (s: SimpleCatalogItem): string => {
  const sigla = typeof s.sigla === "string" ? s.sigla.trim() : "";
  return sigla ? `${sigla} — ${s.name}` : s.name;
};

interface UserFormData {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  isActive: boolean;
  roles: string[];
  /** Puede quedar a cargo de un proyecto. No sale de los roles: es un atributo de la persona. */
  isProjectResponsible: boolean;
  hireDate: string;
  clientIds: string[];
  isSolicitud?: boolean;
  // Metadata fields
  generoId?: number;
  tipoDocumentoId?: number;
  documento?: string;
  cuit?: string;
  estadoCivil?: string;
  calle?: string;
  altura?: string;
  pisoDepto?: string;
  codigoPostal?: string;
  localidad?: string;
  paisId?: number;
  nacionalidadId?: number;
  /** Argentino/a por naturalización: ver `esCuilObligatorio`. Solo aplica si nacionalidadId es Argentina. */
  nacionalizado?: boolean;
  /** Solo si `nacionalizado`: un nativo nació acá, no hace falta preguntarlo. */
  paisNacimientoId?: number;
  nivelEstudioId?: number;
  fechaNac?: string;
  telefono?: string;
  bancoId?: number;
  /** Qué clase de entidad es: decide qué campos se piden y si el número se llama CBU o CVU. */
  tipoEntidadFinanciera?: string;
  cbu?: string;
  tipoDeCuentaBancaria?: string;
  nroDeCuentaBancaria?: string;
  aliasBancario?: string;
  /** A nombre de quién se cobra: la propia, un tercero o ambas (ver `compartido/cuentasDeTerceros.ts`). */
  cobraEn?: CobraEn;
  cuentasDeTerceros?: CuentaDeTercero[];
  numeroLegajoTango?: string;
  afiliadoAlSindicato?: boolean;
  /** A qué sindicato/s. Solo con `afiliadoAlSindicato`; se vacía al apagarlo. */
  sindicatoIds?: string[];
  rolesFrameIds?: string[];
}

/** Largo mínimo de contraseña (el mismo que exigía el `minLength` del input). */
const PASSWORD_MIN = 6;

const emptyForm = (): UserFormData => ({
  email: "",
  password: "",
  firstName: "",
  lastName: "",
  isActive: true,
  roles: [],
  isProjectResponsible: false,
  hireDate: new Date().toISOString().split("T")[0],
  clientIds: [],
  nacionalizado: false,
  afiliadoAlSindicato: false,
  sindicatoIds: [],
  rolesFrameIds: [],
});

export interface UserFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Usuario a editar / cambiar contraseña; null para alta */
  user: User | null;
  /** "edit" cubre alta y edición (distinguidas por `user`); "password" para cambio de contraseña */
  mode?: "edit" | "password";
  /** Se llama tras guardar con éxito (refrescar lista, cerrar, etc.) */
  onSaved?: () => void;
  /** z-index opcional para superponer sobre el navbar (host global) */
  zIndex?: number;
}

/**
 * Proyectos donde esta persona figura como coordinadora de algún área/turno.
 *
 * La asignación vive en `Project.coordinatorAssignments`, que llega poblado dentro de
 * `metadata.projects[].projectId`. Es la fuente real: el permiso APP MOBILE | Novedades es lo que le
 * permite cargarlas, pero lo que lo hace obligatorio es tener turnos a cargo.
 */
const proyectosQueCoordina = (u: User | null): string[] => {
  const nombres = new Set<string>();
  for (const up of ((u as any)?.metadata?.projects || []) as any[]) {
    const proj = typeof up?.projectId === "object" ? up.projectId : null;
    if (!proj?.coordinatorAssignments) continue;
    const suyo = proj.coordinatorAssignments.some((asm: any) => String(typeof asm.userId === "object" ? asm.userId?._id : asm.userId) === String(u?._id));
    if (suyo) nombres.add(proj.name || up.nombre_proyecto || "Proyecto sin nombre");
  }
  return [...nombres];
};

export const UserFormModal: React.FC<UserFormModalProps> = ({ isOpen, onClose, user, mode = "edit", onSaved, zIndex }) => {
  /*
    Si coordina turnos, no se la puede dejar sin el permiso de Novedades.

    Dejarla sin él la deja con áreas y turnos a cargo pero sin dónde cargar las novedades: no las carga
    nadie y aparecen como vencidas en Cumplimiento, sin ninguna señal de por qué. Para poder sacárselo
    hay que liberarla antes desde el equipo del proyecto. Ver `sinNovedadesCoordinando`.
  */
  /*
    Traer de ARCA nombre, apellido y DNI a partir del CUIT.

    Escribir a mano el nombre de alguien que después hay que confirmar contra el organismo es hacer
    dos veces el mismo trabajo, y el 90% de los renombres masivos son tipeos de esta pantalla. El DNI
    ni siquiera se consulta: en una persona física el CUIT ES el DNI con prefijo y verificador.
  */
  const [consultandoPadron, setConsultandoPadron] = useState(false);
  const [validadoEnArca, setValidadoEnArca] = useState(false);
  /** El nombre entero cuando ARCA no lo mandó partido: nombre y apellido quedan editables, con las mismas palabras. */
  const [nombreAPartir, setNombreAPartir] = useState<string | null>(null);
  /**
   * Se consulto el padron y contesto que el CUIT esta INACTIVO.
   *
   * Es distinto de validado —no hay sello, ARCA no devolvio ningun dato— y distinto de no haber
   * consultado: se consulto, contesto, y lo que contesto no frena el alta. Sin este tercer estado,
   * el unico camino era bloquear para siempre o dar por validado algo que nadie confirmo.
   */
  const [inactivoEnArca, setInactivoEnArca] = useState(false);

  const traerDeArca = async () => {
    const cuit = String(formData.cuit || "").replace(/\D/g, "");
    if (!cuitEsValido(cuit)) {
      sweetAlert.error("CUIT inválido", "Revisá los dígitos: con un CUIT que no pasa el verificador, ARCA solo devuelve error.");
      return;
    }
    setConsultandoPadron(true);
    try {
      const r = await afipAPI.consultarPadron(cuit);
      /*
        Si ese CUIT ya tiene ficha, no se sigue.

        Se corta acá y no al guardar: para cuando el servidor rechaza el alta por duplicado, quien la
        estaba cargando ya completó tres pestañas. Y el mensaje dice a nombre de quién está, que es lo
        que hace falta para ir a buscarlo en vez de insistir.
      */
      if (r.yaExiste && !user) {
        sweetAlert.error("CUIT ya registrado", `Ese CUIT ya figura a nombre de ${r.yaExiste.nombre}${r.yaExiste.email ? ` (${r.yaExiste.email})` : ""}.\n\nBuscá esa ficha en el listado, o revisá el número si esperabas otra persona.`);
        return;
      }
      const tipoDni = tiposDocumentoDisponibles.find((it: any) => /dni/i.test(it.name));
      /*
        CUIT INACTIVO: se avisa y se sigue. No es un CUIT equivocado.

        ARCA contesta el inactivo con un fault que NO trae nombre, apellido ni documento, así que no
        hay nada que traer y el alta no queda sellada. Lo que no corresponde es frenarla: la persona
        existe y puede tener que firmar igual; que su CUIT esté dado de baja es un trámite suyo ante
        el organismo, no algo que se arregle en esta pantalla.

        Se completa SOLO el documento, y no porque lo haya dicho ARCA: son los ocho dígitos del medio
        del propio CUIT. El nombre y el apellido los carga quien está dando el alta.
      */
      if (r.estado === "inactivo") {
        setInactivoEnArca(true);
        setFormData((prev) => ({
          ...prev,
          documento: r.documento || prev.documento,
          tipoDocumentoId: tipoDni ? tipoDni.data.id : prev.tipoDocumentoId,
        }));
        sweetAlert.warningAlert("El CUIT existe, pero figura INACTIVO en ARCA", "El número está bien: lo que pasa es que ese CUIT está dado de baja en el organismo, y el Padrón —que es lo que consulta este botón— no devuelve el nombre de un CUIT inactivo.\n\nEl alta se puede hacer igual: cargá nombre y apellido a mano por ahora. La ficha queda SIN el sello de validada, y el nombre se corrige solo la primera vez que esta persona pase por «Validar obras sociales»: esa pantalla de ARCA sí lo muestra, aunque el CUIT esté de baja.");
        return;
      }
      if (esPersonaJuridica(r)) {
        sweetAlert.warningAlert("Es una persona jurídica", `ARCA devolvió «${r.denominacion}». Este formulario es para personas: no hay nombre y apellido para separar.`);
        return;
      }
      // Persona física con el nombre entero en una sola parte: se prellena partido y queda editable.
      const entero = nombreSinPartir(r);
      const partido = entero ? sugerirParticion(entero) : { nombre: r.nombre, apellido: r.apellido };
      setNombreAPartir(entero);
      /*
        LO QUE SE SELLA Y LO QUE SE PRELLENA SON DOS COSAS DISTINTAS.

        Nombre y apellido llevan el sello y se pisan siempre: son lo que ARCA tiene registrado y por
        eso el formulario los bloquea después. Fecha de nacimiento y tipo de documento vienen en la
        MISMA respuesta y se ofrecen completados, pero SOLO sobre campos vacíos y sin bloquear nada:
        editando una ficha, pisar lo cargado sería borrar el trabajo de alguien por apretar un botón.

        EL DOMICILIO NO SE TRAE. El del padrón es el declarado ante el organismo —muchas veces viejo, o el
        fiscal y no donde vive— y aparecía completado como si fuera el real: confundía más de lo que ahorraba.
      */
      const tipoDeArca = tipoDocumentoDeArca(tiposDocumentoDisponibles as any[], r.tipoDocumento);
      setFormData((prev) => ({
        ...prev,
        firstName: partido.nombre,
        lastName: partido.apellido,
        documento: r.documento || prev.documento,
        // El tipo que dice ARCA; si su sigla no existe en el catálogo (TRAM, ACTA, CERT…), lo que ya estaba.
        tipoDocumentoId: tipoDeArca ? (tipoDeArca as any).data.id : (prev.tipoDocumentoId ?? tipoDni?.data.id),
        fechaNac: prev.fechaNac || r.fechaNacimiento || "",
      }));
      setValidadoEnArca(true);
      if (entero) sweetAlert.warningAlert("Revisá nombre y apellido", `ARCA mandó el nombre completo en un solo campo: «${entero}». Lo separamos como apellido + nombre, que es como lo arma ARCA; revisá dónde termina el apellido y corregilo si hace falta. Tienen que quedar las mismas palabras.`);
      else sweetAlert.success("Datos traídos de ARCA", `${r.nombre} ${r.apellido}${r.documento ? ` · ${r.tipoDocumento || "DNI"} ${r.documento}` : ""}`);
      // Figura fallecida en el padrón: se avisa y la decisión queda de este lado. No frena el alta.
      if (r.fechaFallecimiento) {
        sweetAlert.warningAlert("ARCA la registra como fallecida", `El padrón devuelve fecha de fallecimiento ${r.fechaFallecimiento} para este CUIT.\n\nRevisá que sea la persona que estás dando de alta antes de seguir.`);
      }
    } catch (e: any) {
      const m = mensajeErrorArca(e?.response?.status, e?.response?.data);
      sweetAlert.error(m.titulo, m.detalle);
    } finally {
      setConsultandoPadron(false);
    }
  };

  const coordinaEn = proyectosQueCoordina(user);
  const coordinacionBloqueada = coordinaEn.length > 0;
  const [infoMobile, setInfoMobile] = useState(false);

  /**
   * Los permisos EFECTIVOS: la unión de los de todos los roles tildados. Es el mismo cálculo que
   * hace el login, y se recalcula mientras se tildan roles para que lo de abajo no quede viejo.
   */
  const permisosEfectivos = (): Set<string> => new Set(roles.filter((r) => formData.roles.includes(r._id)).flatMap((r) => r.permissions || []));

  /** Para qué se la puede elegir dentro de un proyecto. Sale de los roles, como todo lo demás. */
  const capacidadesEfectivas = (): string[] => {
    const permisos = permisosEfectivos();
    return CAPACIDAD_ITEMS.filter((c) => permisos.has(c.permiso)).map((c) => c.label);
  };

  /** Las tarjetas de la app que la persona ve, deducidas de sus roles. Se muestran, no se eligen. */
  const itemsMobileEfectivos = (): string[] => {
    const permisos = permisosEfectivos();
    return MOBILE_ITEMS.filter((i) => permisos.has(i.permiso)).map((i) => i.label);
  };

  /** Coordina turnos y los roles elegidos la dejarían sin dónde cargar novedades. El server también lo rechaza. */
  const sinNovedadesCoordinando = coordinacionBloqueada && !permisosEfectivos().has(MOBILE_ACTIVITY_LOGS);


  // Catálogos propios del modal
  const [roles, setRoles] = useState<Role[]>([]);

  /*
    LOS ROLES, EN DOS SECCIONES CON SU INTERRUPTOR: APP MOBILE Y PLATAFORMA (24/11/2026), igual que el
    editor de roles. Un rol va a la sección de lo que abre: a App Mobile si tiene alguna tarjeta de la
    app (o sólo capacidades de proyecto, que son cosa del equipo de campo); a Plataforma si tiene algún
    permiso de la web (o ninguno). Un rol con las dos cosas va sólo a Plataforma, con el aviso de que
    también abre la app (desde 04/12/2026; antes aparecía en las dos listas).

    Lo que se guarda NO cambia: sigue siendo la lista de roles tildados (`formData.roles`). Las
    secciones son una forma de verla y de apagar de una vez todo lo de un lado. Por eso cada sección
    arranca prendida si la persona ya tiene algún rol de ella (y la de un usuario nuevo, con el rol por
    defecto), y apagarla destilda sus roles después de avisar.
  */
  const esRolMobile = (r: Role) => (r.permissions || []).some(esPermisoMobile) || (!(r.permissions || []).some(esPermisoPlataforma) && (r.permissions || []).some(esCapacidad));
  const esRolPlataforma = (r: Role) => (r.permissions || []).some(esPermisoPlataforma) || (r.permissions || []).length === 0;
  const rolesVisibles = roles.filter((r) => r.name.toLowerCase() !== "superadmin");
  // Un rol con permisos de la web va sólo a Plataforma (04/12/2026): Admin y Admin RRHH son de la
  // Plataforma aunque también abran la app, y listarlos en App Mobile confundía. Lo que ve en la app
  // sigue saliendo de todos los roles tildados, también de esos.
  const rolesMobile = rolesVisibles.filter((r) => esRolMobile(r) && !esRolPlataforma(r));
  const rolesPlataforma = rolesVisibles.filter(esRolPlataforma);
  /** Prendida a mano (true/false) o, si nadie la tocó, según tenga roles tildados. Se olvida al abrir el modal. */
  const [seccionForzada, setSeccionForzada] = useState<{ mobile?: boolean; plataforma?: boolean }>({});
  // Estado del formulario. Va ANTES de las secciones: `tildadosDe` lo lee al renderizar y, declarado más abajo,
  // tiraba «Cannot access 'formData' before initialization» y dejaba la pantalla en negro al editar (30/11/2026).
  const [formData, setFormData] = useState<UserFormData>(emptyForm());
  const tildadosDe = (lista: Role[]) => lista.filter((r) => formData.roles.includes(r._id));
  const seccionMobile = seccionForzada.mobile ?? tildadosDe(rolesMobile).length > 0;
  const seccionPlataforma = seccionForzada.plataforma ?? tildadosDe(rolesPlataforma).length > 0;

  const toggleSeccionRoles = async (sec: "mobile" | "plataforma") => {
    const prendida = sec === "mobile" ? seccionMobile : seccionPlataforma;
    const nombre = sec === "mobile" ? "App Mobile" : "Plataforma";
    if (!prendida) {
      setSeccionForzada((prev) => ({ ...prev, [sec]: true }));
      return;
    }
    // Apagar una sección destilda SUS roles, también los que además abren la otra: sin ellos no entra a este lado.
    const tildados = tildadosDe(sec === "mobile" ? rolesMobile : rolesPlataforma);
    if (tildados.length > 0) {
      const result = await sweetAlert.confirm(`Apagar ${nombre}`, `Se va a destildar ${tildados.length === 1 ? "el rol" : `los ${tildados.length} roles`} de ${nombre} que tiene la persona (${tildados.map((r) => r.name).join(", ")}). ¿Continuar?`, "Sí, apagar");
      if (!result.isConfirmed) return;
      const ids = new Set(tildados.map((r) => r._id));
      setFormData((prev) => ({ ...prev, roles: prev.roles.filter((id) => !ids.has(id)) }));
    }
    setSeccionForzada((prev) => ({ ...prev, [sec]: false }));
  };

  /** Tildar o destildar un rol, con la exclusión admin ↔ user de siempre. Tocar una casilla deja la sección prendida. */
  const toggleRol = (r: Role, checked: boolean, sec: "mobile" | "plataforma") => {
    let newRoles = checked ? [...formData.roles, r._id] : formData.roles.filter((id) => id !== r._id);
    const name = r.name.toLowerCase();
    if (checked) {
      if (name === "admin") newRoles = newRoles.filter((id) => roles.find((ro) => ro._id === id)?.name.toLowerCase() !== "user");
      else if (name === "user") newRoles = newRoles.filter((id) => roles.find((ro) => ro._id === id)?.name.toLowerCase() !== "admin");
    }
    setFormData((prev) => ({ ...prev, roles: newRoles }));
    setSeccionForzada((prev) => ({ ...prev, [sec]: true }));
  };

  /** La tarjeta de un rol en una sección. `tambien` avisa que el mismo rol abre también el otro lado. */
  const tarjetaRol = (r: Role, sec: "mobile" | "plataforma") => {
    const tildado = formData.roles.includes(r._id);
    const tambien = sec === "mobile" ? esRolPlataforma(r) : esRolMobile(r);
    return (
      <label key={`${sec}-${r._id}`} className={`flex items-start space-x-3 p-3 rounded-lg border transition-all cursor-pointer ${tildado ? "bg-blue-50 border-blue-200 dark:bg-blue-900/20 dark:border-blue-800 ring-2 ring-blue-500/20" : "bg-white border-gray-100 dark:bg-gray-800 dark:border-gray-700 hover:border-gray-200"}`}>
        <input type="checkbox" checked={tildado} onChange={(e) => toggleRol(r, e.target.checked, sec)} className="mt-0.5 rounded text-blue-500 focus:ring-blue-500" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-gray-700 dark:text-gray-300">{r.name}</span>
          {tambien && <span className="block text-[10px] text-gray-400 dark:text-gray-500">También abre la App Mobile</span>}
          {(r.permissions || []).length === 0 && <span className="block text-[10px] text-amber-600 dark:text-amber-400">Sin permisos: no abre nada</span>}
        </span>
      </label>
    );
  };
  useEffect(() => {
    if (isOpen) setSeccionForzada({});
  }, [isOpen, user?._id]);
  const [allRoleFrames, setAllRoleFrames] = useState<RoleFrameItem[]>([]);
  const [genders, setGenders] = useState<InfoItem[]>([]);
  const [documentTypes, setDocumentTypes] = useState<InfoItem[]>([]);
  const [countries, setCountries] = useState<InfoItem[]>([]);
  const [paisesResidencia, setPaisesResidencia] = useState<SimpleCatalogItem[]>([]);
  const [nationalities, setNationalities] = useState<InfoItem[]>([]);
  const [educationLevels, setEducationLevels] = useState<InfoItem[]>([]);
  const [banks, setBanks] = useState<SimpleCatalogItem[]>([]);
  // Cuentas de terceros: si hay una a medio cargar (no se guarda así) y si el alta se abre sola al elegir «Agregar un tercero».
  const [terceroEnEdicion, setTerceroEnEdicion] = useState(false);
  // Mientras viaja el guardado: el botón muestra el spinner y no se puede volver a apretar.
  const [guardando, setGuardando] = useState(false);
  const [abrirAltaTercero, setAbrirAltaTercero] = useState(false);
  // Con «Ambas»: qué pestaña se mira. Y si la cuenta propia se está editando (si no, se ve como tarjeta).
  const [pestanaCuentas, setPestanaCuentas] = useState<PestanaCuentas>("propia");
  const [editandoPropia, setEditandoPropia] = useState(false);
  const [sindicatos, setSindicatos] = useState<SimpleCatalogItem[]>([]);
  // El catálogo de obras sociales ya no se carga acá: el campo se mudó al contrato.
  const [catalogsLoaded, setCatalogsLoaded] = useState(false);

  /** Un CBU argentino tiene exactamente 22 dígitos. */
  // La regla del CBU —22 dígitos, sin guiones— vive en `utils/cbu.ts` y tiene tests: la comparten
  // este modal («Nuevo Usuario» y «Editar Usuario») y el link de registro público.

  const [modalActiveTab, setModalActiveTab] = useState<ModalTab>("general");
  /** Solo para extranjeros: si declaró tener CUIL. Los argentinos siempre lo llevan. */
  const [tieneCuil, setTieneCuil] = useState(true);
  /** Explicación del circuito "Sin CUIT" de Contratos (modal del ⓘ al lado del CUIT/CUIL). */
  const [sinCuitInfoOpen, setSinCuitInfoOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Password mode
  const [newPassword, setNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [repetirPassword, setRepetirPassword] = useState("");
  // Validación en vivo: el botón Actualizar queda deshabilitado hasta que las dos condiciones se
  // cumplan, así el error se ve mientras se escribe y no después de mandar.
  const largoOk = newPassword.length >= PASSWORD_MIN;
  const passwordsCoinciden = !!newPassword && newPassword === repetirPassword;
  const passwordValida = largoOk && passwordsCoinciden;

  // Rol/es Empresa search
  const [roleFrameSearch, setRoleFrameSearch] = useState("");
  const [rolesEmpresaInfoOpen, setRolesEmpresaInfoOpen] = useState(false);
  const [rolesEmpresaOpen, setRolesEmpresaOpen] = useState(false);
  const [sindicatoOpen, setSindicatoOpen] = useState(false);
  const [sindicatoSearch, setSindicatoSearch] = useState("");

  // Para inicializar el form una sola vez por apertura
  const initializedRef = useRef(false);

  // ─────────── Carga lazy de catálogos (una vez, al abrir) ───────────
  useEffect(() => {
    if (!isOpen || catalogsLoaded) return;
    let cancelled = false;
    (async () => {
      try {
        /*
          Sindicatos va con su propio catch y no seco como los demás: `Promise.all` es todo o nada, y
          este catálogo es el único que puede no existir del otro lado —es nuevo, y el VPS corre el
          dist commiteado—. Sin el catch, un 404 suyo dejaría el formulario entero sin nacionalidades,
          sin bancos y sin tipos de documento. Que falte la lista de gremios vacía un solo select.
        */
        const [rolesRes, rf, g, dt, c, n, el, b, sind, pr] = await Promise.all([rolesAPI.list({ limit: 100 }), roleFrameAPI.list(), infoAPI.listByType("genero"), infoAPI.listByType("tipo-documento"), infoAPI.listByType("pais"), infoAPI.listByType("nacionalidad"), infoAPI.listByType("nivel-estudio"), bancosApi.list(), sindicatosApi.list().catch(() => [] as SimpleCatalogItem[]), paisesResidenciaApi.list().catch(() => [] as SimpleCatalogItem[])]);
        if (cancelled) return;
        setRoles(rolesRes.roles);
        const rfArray = Array.isArray(rf) ? rf : rf && Array.isArray((rf as any).data) ? (rf as any).data : [];
        setAllRoleFrames(rfArray);
        setGenders(g);
        setDocumentTypes(dt);
        setCountries(c);
        setNationalities(n);
        setEducationLevels(el);
        setSindicatos(Array.isArray(sind) ? sind : []);
        // Mismo criterio que los gremios: el catálogo es nuevo, y si no responde se cae a los países de FRAME.
        setPaisesResidencia(Array.isArray(pr) ? pr : []);
        setBanks(b);
        setCatalogsLoaded(true);
      } catch (error) {
        console.error("Error cargando catálogos del formulario de usuario:", error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, catalogsLoaded]);

  /*
    Los tipos de entidad del ABM (Entidades Financieras → Tipos): qué se ofrece y qué datos pide cada
    uno. Aparte del `Promise.all` de arriba, con su propio catch: si el server todavía no tiene la ruta,
    el formulario sigue con los tipos de siempre en vez de quedarse sin catálogos.
  */
  const [tiposEntidad, setTiposEntidad] = useState<TipoEntidadFinanciera[] | null>(null);
  useEffect(() => {
    if (!isOpen || tiposEntidad) return;
    tiposEntidadAPI
      .list()
      .then(setTiposEntidad)
      .catch(() => setTiposEntidad(null));
  }, [isOpen, tiposEntidad]);

  /*
    EL CVU GUARDADO SIN LOS CEROS DEL PRINCIPIO, YA COMPLETO AL ABRIR. Completarlo sólo al salir del
    campo dejaba la ficha de alguien ya cargado con «16 de 22» hasta que alguien entrara y saliera del
    CVU. Se revisa una vez por apertura, cuando ya está el tipo de entidad (ver `completarCvu`).
  */
  const cvuRevisado = useRef<string | null>(null);
  useEffect(() => {
    if (!isOpen) {
      cvuRevisado.current = null;
      return;
    }
    const clave = String(user?._id || "nuevo");
    // Recién con el formulario cargado con ESTA persona (si no, se revisarían los datos de la anterior).
    if (!initializedRef.current || cvuRevisado.current === clave || !formData.tipoEntidadFinanciera) return;
    cvuRevisado.current = clave;
    if (camposDe(formData.tipoEntidadFinanciera, tiposEntidad).cbuLabel !== "CVU") return;
    const completo = completarCvu(formData.cbu || "");
    if (completo !== (formData.cbu || "")) setFormData((prev) => ({ ...prev, cbu: completo }));
  }, [isOpen, user?._id, formData.tipoEntidadFinanciera, formData.cbu, tiposEntidad]);

  // ─────────── Inicialización del formulario al abrir ───────────
  useEffect(() => {
    if (!isOpen) {
      initializedRef.current = false;
      setRoleFrameSearch("");
      /*
        El sello de ARCA también se limpia al cerrar.

        El componente no se desmonta entre aperturas: `formData` se re-inicializa acá, pero
        `validadoEnArca` es estado aparte y sobrevivía. Al reabrir en blanco quedaba el cartel verde
        "los datos son los de ARCA" sobre campos vacíos, y peor: seguían bloqueados, así que no se
        podía cargar a nadie hasta recargar la página.
      */
      setValidadoEnArca(false);
      setNombreAPartir(null);
      setInactivoEnArca(false);
      setConsultandoPadron(false);
      return;
    }
    if (initializedRef.current) return;

    if (mode === "password") {
      initializedRef.current = true;
      setNewPassword("");
      setRepetirPassword("");
      setShowNewPassword(false);
      return;
    }

    // edit/create necesitan los catálogos (allRoleFrames para resolver rolesFrameIds, roles para defaults)
    if (!catalogsLoaded) return;
    initializedRef.current = true;
    setModalActiveTab("general");
    setShowPassword(false);
    // El sello ya existente manda: si la ficha dice validado, el formulario abre en ese estado, con los
    // campos de ARCA bloqueados igual que en el alta. Sin esto, editar a alguien confirmado permitía
    // pisarle el nombre a mano y dejar el sello mintiendo.
    setValidadoEnArca(!!user?.metadata?.nombreValidadoArcaAt);

    if (user) {
      // ── Edición ──
      const isSolicitud = user.metadata?.isSolicitud;
      let hireDate = user.hireDate ? new Date(user.hireDate).toISOString().split("T")[0] : new Date().toISOString().split("T")[0];

      if (isSolicitud && user.metadata?.fullName && user.metadata.startDate) {
        hireDate = user.metadata.startDate;
      }

      setFormData({
        email: user.email.startsWith("solicitud_") ? "" : user.email,
        password: "",
        firstName: user.firstName || "",
        lastName: user.lastName || "",
        isActive: user.metadata?.activo ?? true,
        roles: user.roles.map((r) => r._id),
        isProjectResponsible: !!(user as any).isProjectResponsible,
        hireDate,
        clientIds: user.clientIds ? user.clientIds.map((c) => c._id) : [],
        isSolicitud,
        generoId: user.metadata?.generoId,
        tipoDocumentoId: user.metadata?.tipoDocumentoId,
        documento: user.metadata?.documento,
        cuit: user.metadata?.cuit,
        estadoCivil: user.metadata?.estadoCivil || "",
        calle: user.metadata?.calle,
        altura: user.metadata?.altura,
        pisoDepto: user.metadata?.pisoDepto || "",
        codigoPostal: user.metadata?.codigoPostal || "",
        localidad: user.metadata?.localidad || "",
        paisId: user.metadata?.paisId,
        nacionalidadId: user.metadata?.nacionalidadId || user.metadata?.paisId,
        nacionalizado: user.metadata?.nacionalizado || false,
        paisNacimientoId: user.metadata?.paisNacimientoId,
        nivelEstudioId: user.metadata?.nivelEstudioId,
        fechaNac: user.metadata?.fechaNac ? new Date(user.metadata.fechaNac).toISOString().split("T")[0] : "",
        telefono: user.metadata?.telefono,
        bancoId: user.metadata?.bancoId,
        tipoEntidadFinanciera: user.metadata?.tipoEntidadFinanciera || "",
        cbu: user.metadata?.cbu || "",
        tipoDeCuentaBancaria: user.metadata?.tipoDeCuentaBancaria || "",
        nroDeCuentaBancaria: user.metadata?.nroDeCuentaBancaria || "",
        aliasBancario: user.metadata?.aliasBancario || "",
        cobraEn: cobraEnDe(user.metadata),
        cuentasDeTerceros: (user.metadata?.cuentasDeTerceros || []) as CuentaDeTercero[],
        numeroLegajoTango: user.metadata?.numeroLegajoTango || "",
        afiliadoAlSindicato: user.metadata?.afiliadoAlSindicato || false,
        sindicatoIds: user.metadata?.sindicatoIds || [],
        rolesFrameIds: (() => {
          const rawRf = user.metadata?.rolesFrameIds || (user.metadata as any)?.roles_frame || [];
          const rfArray = Array.isArray(rawRf) ? rawRf : [rawRf];

          const resolvedIds = new Set<string>();
          rfArray.forEach((rf: any) => {
            if (!rf) return;
            const id = typeof rf === "string" ? rf : rf._id;
            const name = typeof rf === "object" ? rf.name : null;

            let match = allRoleFrames.find((item) => item._id === id);
            if (!match && id) {
              match = allRoleFrames.find((item) => item.externalId === String(id) || String(item.data?.rol?.id) === String(id));
            }
            if (!match && name) {
              match = allRoleFrames.find((item) => item.name === name);
            }
            if (match) {
              resolvedIds.add(match._id);
            } else if (typeof id === "string" && id.length === 24) {
              resolvedIds.add(id);
            }
          });
          return Array.from(resolvedIds);
        })(),
      });
      // Al editar, el checkbox arranca reflejando lo que la persona ya tiene cargado: si no hay
      // CUIL, queda destildado (y el campo oculto) en vez de aparecer vacío como si faltara.
      setTieneCuil(!!user.metadata?.cuit);
    } else {
      // ── Alta ──
      /*
        El alta arranca con el ROL POR DEFECTO del tenant, y con ese solo.

        Antes también se preseleccionaba el rol llamado "Mobile-Colaborador", buscándolo por nombre,
        porque era el que abría la app. Ese rol dejó de ser especial: lo que abre la app son permisos,
        y el rol por defecto ya los trae. Preseleccionar dos roles porque uno se llamaba de cierta
        manera hacía que renombrarlo cambiara en silencio con qué permisos nacía cada alta.
      */
      const defaultRole = roles.find((role) => role.isDefault);
      const defaultRolesSet = new Set<string>();
      if (defaultRole) defaultRolesSet.add(defaultRole._id);

      // Argentina viene preseleccionada en el ALTA: es la nacionalidad de casi todas, y hasta que se
      // elegía una, documento y CUIL quedaban apagados. En la edición no se toca: manda lo cargado.
      const argentina = opcionArgentina(nationalityOptions);
      setFormData({
        ...emptyForm(),
        roles: Array.from(defaultRolesSet),
        nacionalidadId: argentina ? Number(argentina.data?.id) : undefined,
      });
    }
    setTerceroEnEdicion(false);
    setAbrirAltaTercero(false);
    setPestanaCuentas(cobraEnDe(user?.metadata) === "tercero" ? "terceros" : "propia");
    setEditandoPropia(!tieneCuentaPropia(user?.metadata));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, user, mode, catalogsLoaded]);

  // ─────────── Submit ───────────
  /**
   * Un CBU argentino tiene 22 dígitos. Los CVU también, pero acá el campo es el CBU: llamarlo
   * «CBU / CVU» daba a entender que acepta dos cosas distintas cuando el formato es uno solo.
   */
  const cbuIncompleto = esCbuIncompleto(formData.cbu || "");
  /*
    EL CBU ELIGE TIPO Y ENTIDAD (13/12/2026): completo y válido, los 3 primeros dígitos son el código
    BCRA del banco —que es el `data.id` del ABM— y un CVU es de una billetera (ver `compartido/cbu.ts`).
  */
  const aplicarCambiosDeCbu = (prev: typeof formData, c: { tipoEntidadFinanciera?: string; bancoId?: number | null }): typeof formData => ({
    ...prev,
    ...(c.tipoEntidadFinanciera ? { tipoEntidadFinanciera: c.tipoEntidadFinanciera } : {}),
    ...("bancoId" in c ? { bancoId: c.bancoId ?? undefined } : {}),
  });
  const conCbu = (prev: typeof formData, cbu: string): typeof formData => aplicarCambiosDeCbu({ ...prev, cbu }, cambiosPorCbu(cbu, prev, banks as never));
  // Un CBU mal copiado no se guarda; uno viejo que ya estaba así se marca en rojo pero no frena el resto de la ficha.
  const errorCbuNuevo = soloDigitosCbu(formData.cbu || "") !== soloDigitosCbu(String(user?.metadata?.cbu || "")) ? errorDeCbu(formData.cbu || "") : null;

  /**
   * DATOS BANCARIOS: LA CASCADA MUESTRA, PERO NUNCA ESCONDE LO QUE YA ESTÁ CARGADO.
   *
   * El registro va destapando los pasos —tipo, entidad, cuenta— porque del otro lado se carga de
   * cero. Acá se abre gente que YA tiene datos, y muchas fichas viejas no tienen
   * `tipoEntidadFinanciera` (el campo es nuevo). Si se copiara la cascada tal cual, esa gente
   * abriría la pestaña vacía, con su CBU guardado y ninguna manera de verlo ni corregirlo.
   *
   * Por eso todo paso condicionado lleva un «…o ya hay algo cargado».
   */
  // Sólo las activas (ver Entidades Financieras → Estado), salvo la que la persona YA tiene: apagar una
  // entidad no puede dejar una ficha con su banco invisible y el select mostrando «Seleccionar...».
  const bancariosFiltrados = banks.filter((it) => (!formData.tipoEntidadFinanciera || String((it as { tipoEntidad?: string }).tipoEntidad || "banco") === formData.tipoEntidadFinanciera) && ((it as { activo?: boolean }).activo !== false || it.data?.id === formData.bancoId));
  const hayDatosDeCuenta = !!(formData.cbu || formData.bancoId || formData.nroDeCuentaBancaria || formData.tipoDeCuentaBancaria || formData.aliasBancario);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (guardando) return;
    if (validadoEnArca && nombreAPartir && !mismasPalabras(nombreAPartir, `${formData.lastName} ${formData.firstName}`)) {
      sweetAlert.error("Nombre y apellido no coinciden con ARCA", `Tienen que tener las mismas palabras que «${nombreAPartir}». Solo se puede cambiar dónde se separan.`);
      setModalActiveTab("general");
      return;
    }
    // El CUIT/CUIL se valida con el algoritmo de ARCA (módulo 11), no solo por largo: un número mal
    // tipeado se detecta acá y no viaja a la base ni al TXT de ARCA.
    /*
      Un CBU a medias no se guarda.

      Vacío SÍ: no todo el mundo tiene los datos bancarios cargados, y exigirlo bloquearía editar
      cualquier otra cosa de la ficha. Lo que no puede pasar es guardar 12 dígitos y que después
      una transferencia falle contra un número que nunca fue un CBU.
    */
    if (cbuIncompleto) {
      sweetAlert.error("CBU incompleto", `Un CBU tiene ${CBU_DIGITOS} dígitos y cargaste ${(formData.cbu || "").length}. Completalo o dejalo vacío.`);
      setModalActiveTab("bancarios");
      return;
    }
    if (errorCbuNuevo) {
      sweetAlert.error("CBU no válido", errorCbuNuevo);
      setModalActiveTab("bancarios");
      return;
    }

    /*
      No se puede dejar sin Novedades a quien coordina turnos.

      El servidor devuelve 409 igual, pero enterarse recién al guardar —con toda la ficha llena— es
      perder el trabajo por algo que se sabía desde que se destildó el rol.
    */
    if (sinNovedadesCoordinando) {
      sweetAlert.error("Se queda sin Novedades", `Supervisa turnos en ${coordinaEn.join(", ")} y con estos roles no tiene el permiso "APP MOBILE | Novedades": no va a tener dónde cargarlas. Dale un rol que lo incluya, o liberá la supervisión desde el equipo del proyecto.`);
      setModalActiveTab("sistema");
      return;
    }
    if (cuilVisible && formData.cuit && !isValidCuit(formData.cuit)) {
      sweetAlert.error("CUIT/CUIL inválido", "El CUIT/CUIL no es válido. Revisá los 11 dígitos.");
      setModalActiveTab("general");
      return;
    }
    // Se exige cuando la persona DICE TENERLO, no según la nacionalidad: el switch prendido es la
    // declaración de que tiene CUIL, y entonces hay que cargarlo. Si no lo tiene, se destilda y el
    // alta sigue por el circuito "Sin CUIT" — lo que no sirve es un CUIL a medias.
    if (cuilVisible && !formData.cuit) {
      sweetAlert.error("Falta el CUIT/CUIL", cuilObligatorio ? "Para una persona argentina nativa el CUIT/CUIL es obligatorio." : 'Está tildado "Tiene CUIT / CUIL argentino": cargalo, o destildá el switch para seguir sin CUIT.');
      setModalActiveTab("general");
      return;
    }
    /*
      Afiliado/a pero sin gremio elegido no es un estado que se pueda guardar.

      Guardado así sería indistinguible de "no afiliado/a" para cualquiera que lea la ficha —el dato
      no dice a qué sindicato, que es lo único que lo hace servir para algo—, con la diferencia de
      que además afirma una afiliación. O se elige el gremio, o se apaga el switch.
    */
    if (formData.afiliadoAlSindicato && (formData.sindicatoIds || []).length === 0) {
      sweetAlert.error("Falta el sindicato", 'Está encendido "Afiliado a un sindicato": elegí al menos uno, o apagá el switch para registrar a la persona como no afiliada.');
      setModalActiveTab("general");
      return;
    }
    /*
      El rol empresa es obligatorio: es el oficio con el que la persona trabaja en una producción.

      Sin él la ficha no sirve para lo que existe —armar equipos, buscar por especialidad, encuadrar
      un contrato—, y como no bloqueaba nada al guardar, se completaba «después» y ese después no
      llegaba. Se pide acá, igual que en el link de registro.
    */
    if ((formData.rolesFrameIds || []).length === 0) {
      sweetAlert.error("Falta el rol empresa", "Elegí al menos un rol empresa: es el oficio con el que la persona trabaja en una producción.");
      setModalActiveTab("general");
      return;
    }
    // Cuentas de terceros (13/12/2026): no se guarda con un tercero a medio cargar, ni «de un tercero» sin ninguno.
    if (terceroEnEdicion) {
      sweetAlert.error("Hay un tercero sin terminar", "En Bancarios: tocá «Agregar tercero» (o «Guardar cambios») para cargarlo, o «Cancelar» para descartarlo.");
      setModalActiveTab("bancarios");
      return;
    }
    if ((formData.cobraEn === "tercero" || formData.cobraEn === "ambas") && (formData.cuentasDeTerceros || []).length === 0) {
      sweetAlert.error("Falta el tercero", "En Bancarios se eligió que cobra un tercero: agregalo con su CUIT y su cuenta, o elegí «Su cuenta».");
      setModalActiveTab("bancarios");
      return;
    }
    // Ningún tercero con el CUIT de Personales, guardado o recién cargado: ese es el de su cuenta.
    const conCuitPropio = (formData.cobraEn || "propia") !== "propia" ? terceroConCuitPropio(formData.cuentasDeTerceros, formData.cuit) : undefined;
    if (conCuitPropio) {
      sweetAlert.error("Un tercero tiene el CUIT de la persona", mensajeCuitPropioEnTercero(conCuitPropio));
      setModalActiveTab("bancarios");
      return;
    }
    if (bloqueadoHastaValidar) {
      sweetAlert.error("Falta validar el CUIT", "Apretá «Validar CUIT»: nombre, apellido y documento los trae ARCA, y así el alta queda confirmada contra el organismo.");
      setModalActiveTab("general");
      return;
    }
    setGuardando(true);
    try {
      const submitData: any = {
        email: formData.email,
        firstName: formData.firstName,
        lastName: formData.lastName,
        roles: formData.roles,
        hireDate: formData.hireDate,
        clientIds: formData.clientIds,
        metadata: {
          ...(user?.metadata || {}),
          activo: formData.isActive,
          generoId: formData.generoId,
          tipoDocumentoId: formData.tipoDocumentoId,
          documento: formData.documento,
          cuit: formData.cuit,
          // Se persiste la declaración de "no tiene CUIT/CUIL argentino" para poder listarlos
          // después (pestaña "Sin CUIT"): no alcanza con inferirlo de un campo vacío.
          sinCuit: !cuilVisible,
          // Ver `esCuilObligatorio`: solo importa cuando nacionalidadId es Argentina.
          nacionalizado: !!formData.nacionalizado,
          paisNacimientoId: formData.paisNacimientoId,
          estadoCivil: formData.estadoCivil,
          calle: formData.calle,
          altura: formData.altura,
          pisoDepto: formData.pisoDepto,
          codigoPostal: formData.codigoPostal,
          localidad: formData.localidad,
          paisId: formData.paisId,
          nacionalidadId: formData.nacionalidadId,
          nivelEstudioId: formData.nivelEstudioId,
          fechaNac: formData.fechaNac,
          telefono: formData.telefono,
          bancoId: formData.bancoId,
          tipoEntidadFinanciera: formData.tipoEntidadFinanciera,
          cbu: formData.cbu,
          tipoDeCuentaBancaria: formData.tipoDeCuentaBancaria,
          nroDeCuentaBancaria: formData.nroDeCuentaBancaria,
          aliasBancario: formData.aliasBancario,
          cobraEn: formData.cobraEn || "propia",
          cuentasDeTerceros: formData.cuentasDeTerceros || [],
          numeroLegajoTango: formData.numeroLegajoTango,
          afiliadoAlSindicato: formData.afiliadoAlSindicato,
          // Sin el switch no hay sindicatos que guardar: mandarlos igual dejaría en la base gremios
          // colgados de alguien que declaró no estar afiliado.
          sindicatoIds: formData.afiliadoAlSindicato ? formData.sindicatoIds || [] : [],
          roles_frame: formData.rolesFrameIds,
          rolesFrameIds: formData.rolesFrameIds,
        },
      };

      if (!user || formData.isSolicitud) {
        submitData.password = formData.password;
      }

      if (formData.isSolicitud) {
        submitData.metadata.isSolicitud = false;
        submitData.metadata.activo = formData.isActive;
      }

      if (user) {
        delete submitData.password;
        // Mismo criterio que el alta: el sello lo pone el servidor tras ver la respuesta de ARCA.
        await usersAPI.update(user._id, { ...submitData, validarConArca: validadoEnArca });
        sweetAlert.success(formData.isSolicitud ? "Solicitud Aprobada" : "Usuario actualizado", formData.isSolicitud ? "El usuario ha sido dado de alta correctamente" : "Los cambios se han guardado correctamente");
      } else {
        // `validarConArca`: el sello lo escribe el SERVIDOR después de ver la respuesta del organismo.
        // Mandar el `nombreValidadoArcaAt` desde acá sería marcar como confirmado algo que ARCA no vio.
        await usersAPI.create({ ...submitData, validarConArca: validadoEnArca });
        sweetAlert.success("Usuario creado", "El usuario se ha creado correctamente");
      }
      onSaved?.();
      onClose();
    } catch (error: any) {
      const message = error.response?.data?.error || "Error al guardar el usuario";
      sweetAlert.error("Error", message);
    } finally {
      setGuardando(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    // Doble chequeo: el botón ya está deshabilitado, pero el form también se puede mandar con Enter.
    if (!passwordValida) {
      sweetAlert.error("Revisá la contraseña", `Tiene que tener al menos ${PASSWORD_MIN} caracteres y coincidir en los dos campos.`);
      return;
    }
    try {
      await usersAPI.updatePassword(user._id, newPassword);
      sweetAlert.success("Contraseña actualizada", "La contraseña se ha actualizado correctamente");
      onSaved?.();
      onClose();
    } catch (error: any) {
      const message = error.response?.data?.error || "Error al actualizar la contraseña";
      sweetAlert.error("Error", message);
    }
  };

  const title =
    mode === "password" ? (
      <span className="flex items-center gap-2">
        <FontAwesomeIcon icon={faKey} className="h-4 w-4 text-blue-500" />
        Cambiar contraseña
      </span>
    ) : formData.isSolicitud ? (
      "Aprobar Solicitud de Contratación"
    ) : user ? (
      `Editar Usuario: ${user.firstName || ""} ${user.lastName || ""}`.trim() || user.email
    ) : (
      "Nuevo Usuario"
    );

  // En "Cambiar contraseña" el subtítulo dice de QUIÉN es: el modal se abre desde la tarjeta de una
  // persona y antes no había forma de confirmar que era la correcta.
  const subtitle =
    mode === "password" ? (
      user ? (
        `${`${user.firstName || ""} ${user.lastName || ""}`.trim() || user.email}${user.firstName || user.lastName ? ` · ${user.email}` : ""}`
      ) : undefined
    ) : (
      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        {formData.isSolicitud && <span>Completa los datos para dar de alta al usuario</span>}
        <span className="text-gray-400 dark:text-gray-500 text-sm">
          Los campos marcados con <span className="text-red-500">*</span> son obligatorios
        </span>
      </span>
    );

  // --- Nacionalidad → Tipo de documento / CUIL (ver utils/nacionalidadDocumento.ts) ---
  // El catálogo de nacionalidades es el de países (no existe un `nacionalidad` propio).
  const nationalityOptions = nationalities.length > 0 ? nationalities : countries;

  /*
    PAÍS DEL DOMICILIO: las opciones del ABM de Países de residencia, sólo las activas, más la que la
    persona ya tiene aunque se haya apagado —si no, abrir la ficha y guardarla le borraría el país—.
    Si el catálogo no respondió, se ofrecen los de FRAME: comparten ids, así que lo elegido vale igual.
  */
  const paisesDomicilio: Array<{ _id: string; name: string; id?: number }> =
    paisesResidencia.length > 0
      ? paisesResidencia.filter((p) => p.activo !== false || p.data?.id === formData.paisId).map((p) => ({ _id: p._id, name: p.name, id: p.data?.id }))
      : countries.map((c) => ({ _id: c._id, name: c.name, id: c.data.id }));
  const opcionesNacionalidad = nationalityOptions.map((it) => ({ id: it.data.id, name: it.name }));
  // Para dibujar el desplegable. Las reglas siguen mirando el catálogo crudo, sin la sintética.
  const opcionesNacionalidadSelect = opcionesDeNacionalidad(opcionesNacionalidad);
  const nacionalidadElegida = !!formData.nacionalidadId;
  /**
   * Los sindicatos elegidos, resueltos contra el catálogo.
   *
   * Un id puede no encontrarse: si alguien borra el registro del catálogo, el usuario queda apuntando
   * a algo que ya no existe. Ese id se omite en vez de dibujar un badge con un nombre inventado.
   */
  const sindicatosElegidos = (formData.sindicatoIds || []).map((id) => sindicatos.find((sind) => sind._id === id)).filter((sind): sind is SimpleCatalogItem => !!sind);
  /** Agregar o quitar uno, sin duplicarlo. */
  const toggleSindicato = (id: string, elegido: boolean) => {
    setFormData((prev) => {
      const actuales = prev.sindicatoIds || [];
      return { ...prev, sindicatoIds: elegido ? [...actuales.filter((x) => x !== id), id] : actuales.filter((x) => x !== id) };
    });
  };
  // `nombreSindicato` y no `.name`: así el buscador encuentra también por sigla ("SATSAID").
  const sindicatosFiltrados = sindicatos.filter((sind) => fuzzyMatch(nombreSindicato(sind), sindicatoSearch));
  const esArgentino = esNacionalidadArgentina(opcionesNacionalidad, formData.nacionalidadId);
  // Argentino/a (nativo/a o nacionalizado/a): sin Pasaporte. Otra nacionalidad: con Pasaporte.
  const tiposDocumentoDisponibles = tiposDocumentoParaNacionalidad(documentTypes, esArgentino);
  /**
   * El CUIL se pide cuando la persona DICE TENERLO, salvo en el único caso donde no hay nada que
   * decir: argentino/a nativo/a (`cuilObligatorio`, ver utils/nacionalidadDocumento.ts). Ahí el
   * switch ni se muestra y `tieneCuil` queda en true. En los otros dos casos —nacionalizado/a o de
   * otra nacionalidad— declararlo con el switch es lo mismo que hacerlo obligatorio: o va completo y
   * válido, o se destilda y el alta sigue por el circuito "Sin CUIT". Un CUIL a medias pasa los
   * controles de la pantalla y falla recién contra ARCA.
   */
  const cuilObligatorio = esCuilObligatorio(esArgentino, !!formData.nacionalizado);
  const cuilVisible = cuilObligatorio || tieneCuil;

  /*
    CON CUIT, PRIMERO SE VALIDA. Después se llena el resto.

    Nombre, apellido, tipo y número de documento salen del Padrón: dejarlos escribir antes es invitar
    a tipear algo que el organismo va a contradecir, y el alta queda con un nombre que no es el de
    ARCA. Los renombres masivos que corregimos venían casi todos de acá.

    Solo aplica al ALTA y solo si la persona declara tener CUIT/CUIL: quien va por el circuito «Sin
    CUIT» no tiene nada que validar, y una ficha ya creada se corrige desde la columna ARCA de Usuarios.
  */
  const bloqueadoHastaValidar = !user && cuilVisible && !validadoEnArca && !inactivoEnArca;

  /*
    LO QUE VINO DE ARCA NO SE EDITA.

    Nombre, apellido, tipo y número de documento son literalmente lo que el organismo tiene para ese
    CUIT, y el alta se guarda marcada como validada. Dejar retocarlos después convertiría ese sello en
    una mentira: diría "confirmado contra ARCA" sobre un dato que alguien cambió a mano.

    Si están mal, lo que está mal es el CUIT. Cambiarlo apaga el sello (ver el onChange del campo) y
    todo vuelve a quedar en blanco para validar de nuevo.
  */
  const camposDeArcaBloqueados = validadoEnArca;
  const tituloArca = camposDeArcaBloqueados ? "Lo trae ARCA para este CUIT. Para cambiarlo, corregí el CUIT y validá de nuevo." : undefined;
  /*
    Bloqueado, pero con el texto en el color normal.

    El gris de `:disabled` está pensado para un campo VACÍO que todavía no se puede usar. Acá el campo
    tiene un dato real y correcto —el que devolvió ARCA—, y pintarlo gris lo hacía leer como un
    placeholder: parecía que no se había completado nada. El fondo hundido sigue diciendo que no se
    edita; el texto en blanco dice que ahí hay contenido.
  */
  const claseArca = camposDeArcaBloqueados ? "input-field disabled:text-gray-900 dark:disabled:text-white" : "input-field";

  const actions =
    mode === "password"
      ? [
          { label: "Actualizar", onClick: () => document.querySelector<HTMLFormElement>("#password-form")?.requestSubmit(), variant: "primary" as const, disabled: !passwordValida },
          { label: "Cancelar", onClick: onClose, variant: "ghost" as const },
        ]
      : [
          /*
            EN EL ALTA SE AVANZA POR PASOS: General → Domicilio → Datos Bancarios → Crear.

            Con «Crear» disponible desde la primera pestaña, quien no conocía el formulario lo apretaba
            ahí y se llevaba el rebote por un campo obligatorio que ni había visto —está dos pestañas
            más adelante—. Los pasos hacen que el recorrido sea el orden natural, y el botón final
            aparece recién cuando ya se pasó por todo.

            En la EDICIÓN no: ahí se entra a corregir un dato puntual, casi siempre de una sola
            pestaña, y obligar a recorrer las tres para guardarlo sería puro trámite.
          */
          /*
            «Anterior» a partir del segundo paso, solo en el ALTA.

            Sin él, revisar algo que quedó atrás obligaba a tocar la pestaña en el encabezado, que no
            se lee como parte del recorrido: los pasos avanzaban con un botón y se volvía por otro
            lado. Editando no hace falta, porque ahí no hay recorrido.
          */
          ...(!user && ORDEN_TABS.indexOf(modalActiveTab) > 0 ? [{ label: "Anterior", onClick: () => setModalActiveTab(ORDEN_TABS[ORDEN_TABS.indexOf(modalActiveTab) - 1]), variant: "secondary" as const }] : []),
          ...(user ? [{ label: guardando ? "Guardando…" : formData.isSolicitud ? "Aprobar y Crear" : "Actualizar", onClick: () => document.querySelector<HTMLFormElement>("#user-form")?.requestSubmit(), variant: "primary" as const, loading: guardando }] : modalActiveTab !== ORDEN_TABS[ORDEN_TABS.length - 1] ? [{ label: "Siguiente", onClick: () => setModalActiveTab(ORDEN_TABS[ORDEN_TABS.indexOf(modalActiveTab) + 1]), variant: "primary" as const, disabled: bloqueadoHastaValidar }] : [{ label: guardando ? "Creando…" : "Crear", onClick: () => document.querySelector<HTMLFormElement>("#user-form")?.requestSubmit(), variant: "primary" as const, loading: guardando }]),
          { label: "Cancelar", onClick: onClose, variant: "ghost" as const },
        ];

  /*
    Los datos que trajo ARCA se descartan si cambia aquello de lo que dependían.

    Valen para UN CUIT concreto. Si se cambia la nacionalidad o se declara que la persona no tiene
    CUIL, ese CUIT deja de estar en juego y lo que quedó en pantalla —nombre, apellido y documento del
    organismo, más el sello de validado— ya no corresponde a nadie. Peor todavía: el alta se guardaría
    marcada como confirmada contra ARCA con los datos de otra persona.

    Solo en el ALTA: editando a alguien existente, cambiarle la nacionalidad no tiene por qué borrarle
    el nombre.
  */
  /**
   * El switch de afiliación. Al apagarlo se vacían los sindicatos elegidos.
   *
   * Si no se vaciaran, apagar y volver a prender devolvería gremios que la persona ya había
   * desmarcado, y en el medio el formulario tendría "no afiliado" con sindicatos cargados al
   * lado — dos campos que se contradicen.
   */
  const handleAfiliadoChange = (afiliado: boolean) => {
    setFormData((prev) => ({ ...prev, afiliadoAlSindicato: afiliado, sindicatoIds: afiliado ? prev.sindicatoIds : [] }));
  };

  const limpiarDatosDeArca = () => {
    // El sello cae siempre: dejó de corresponder al CUIT que tiene el formulario.
    setValidadoEnArca(false);
    setInactivoEnArca(false);
    setNombreAPartir(null);
    // Vaciar los campos, solo en el alta. Editando a alguien existente sería borrarle datos guardados
    // por tocar un select; lo que hace falta ahí es destrabarlos para poder corregirlos.
    if (user) return;
    setFormData((prev) => ({ ...prev, firstName: "", lastName: "", documento: "", tipoDocumentoId: undefined }));
  };

  /**
   * Al cambiar la nacionalidad hay que revisar lo que dependía de ella para no dejar datos inválidos.
   *
   * Recibe el value crudo del <select> porque una de las opciones es sintética: "Argentino/a
   * nacionalizado/a" no es una entrada del catálogo, se traduce a Argentina + `nacionalizado`.
   *
   * `paisNacimientoId` se resetea siempre: solo tiene sentido para un nacionalizado/a, y dejarlo
   * pegado de una elección anterior es el mismo problema que el CUIT arrastrado que ya se resolvía.
   *
   * `tieneCuil` se fija explícito en los dos sentidos (antes solo se forzaba a `true` al entrar a
   * Argentina, y quedaba en lo que fuera al salir): un extranjero recién elegido tiene que arrancar
   * en "no tiene CUIL" por default, no en lo último que haya quedado prendido.
   */
  const handleNacionalidadChange = (value: string) => {
    const { nacionalidadId, nacionalizado } = leerNacionalidadElegida(opcionesNacionalidad, value);
    const nuevoId = parseInt(nacionalidadId) || undefined;
    const ahoraEsArgentino = esNacionalidadArgentina(opcionesNacionalidad, nuevoId);
    const tiposValidos = tiposDocumentoParaNacionalidad(documentTypes, ahoraEsArgentino).map((t) => ({ id: t.data.id, name: t.name }));
    setFormData((prev) => ({
      ...prev,
      nacionalidadId: nuevoId,
      // Si el tipo elegido ya no está disponible (tenía Pasaporte y pasó a argentino/a), se limpia.
      tipoDocumentoId: tipoDocumentoSigueValido(tiposValidos, prev.tipoDocumentoId) ? prev.tipoDocumentoId : undefined,
      nacionalizado,
      paisNacimientoId: undefined,
      // El CUIT también: quedó atado a la nacionalidad anterior.
      cuit: "",
    }));
    // Nativo/a argentino/a → obligatorio (el switch ni se muestra). Cualquier otro caso —incluido el
    // nacionalizado/a— arranca en "no tiene", que es lo más común y evita darlo por hecho.
    setTieneCuil(esCuilObligatorio(ahoraEsArgentino, nacionalizado));
    limpiarDatosDeArca();
  };

  return (
    <InfoModal isOpen={isOpen} onClose={onClose} title={title} subtitle={subtitle} size={mode === "password" ? "sm" : "lg"} actions={actions} zIndex={zIndex}>
      {mode === "password" ? (
        <form id="password-form" onSubmit={handlePasswordSubmit}>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Nueva contraseña <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input type={showNewPassword ? "text" : "password"} required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="input-field pr-10" placeholder="••••••••" minLength={PASSWORD_MIN} autoComplete="new-password" autoFocus />
                <button type="button" onClick={() => setShowNewPassword((v) => !v)} title={showNewPassword ? "Ocultar" : "Mostrar"} className="absolute inset-y-0 right-0 pr-3 flex items-center">
                  <FontAwesomeIcon icon={showNewPassword ? faEyeSlash : faEye} className="h-4 w-4 text-gray-400" />
                </button>
              </div>
            </div>

            {/* Repetirla evita el error más caro de esta pantalla: dejar a alguien afuera por un
                typo, porque no hay forma de verificar la contraseña anterior. */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Repetir contraseña <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input type={showNewPassword ? "text" : "password"} required value={repetirPassword} onChange={(e) => setRepetirPassword(e.target.value)} className={`input-field pr-10 ${repetirPassword && !passwordsCoinciden ? "border-red-400 dark:border-red-600" : ""}`} placeholder="••••••••" autoComplete="new-password" />
              </div>
            </div>

            <ul className="space-y-1 text-xs">
              <li className={`flex items-center gap-1.5 ${largoOk ? "text-green-600 dark:text-green-400" : "text-gray-500 dark:text-gray-400"}`}>
                <FontAwesomeIcon icon={largoOk ? faCheck : faXmark} className="h-3 w-3" />
                Al menos {PASSWORD_MIN} caracteres
              </li>
              <li className={`flex items-center gap-1.5 ${repetirPassword ? (passwordsCoinciden ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400") : "text-gray-500 dark:text-gray-400"}`}>
                <FontAwesomeIcon icon={repetirPassword && passwordsCoinciden ? faCheck : faXmark} className="h-3 w-3" />
                Las dos contraseñas coinciden
              </li>
            </ul>

            <p className="text-[11px] text-gray-500 dark:text-gray-400">La persona va a poder entrar con esta contraseña de inmediato. No se le avisa por mail desde acá.</p>
          </div>
        </form>
      ) : (
        <form id="user-form" onSubmit={handleSubmit} className="flex flex-col h-[550px] -mx-6 -mb-6">
          {/* Tabs Header Sticky Container */}
          <div className="z-20 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-sm shrink-0">
            <div className="flex">
              <button type="button" onClick={() => setModalActiveTab("general")} className={`flex-1 py-3 text-sm font-bold transition-all border-b-2 flex items-center justify-center gap-2 ${modalActiveTab === "general" ? "border-blue-500 text-blue-500 bg-blue-50/30 dark:bg-blue-500/10" : "border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800"}`}>
                <FontAwesomeIcon icon={faUser} className="text-xs" />
                Personales
              </button>
              <button type="button" onClick={() => setModalActiveTab("domicilio")} disabled={bloqueadoHastaValidar} title={bloqueadoHastaValidar ? "Validá el CUIT primero" : undefined} className={`flex-1 py-3 text-sm font-bold transition-all border-b-2 flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed ${modalActiveTab === "domicilio" ? "border-blue-500 text-blue-500 bg-blue-50/30 dark:bg-blue-500/10" : "border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800"}`}>
                <FontAwesomeIcon icon={faMapMarkerAlt} className="text-xs" />
                Domicilio
              </button>
              <button type="button" onClick={() => setModalActiveTab("bancarios")} disabled={bloqueadoHastaValidar} title={bloqueadoHastaValidar ? "Validá el CUIT primero" : undefined} className={`flex-1 py-3 text-sm font-bold transition-all border-b-2 flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed ${modalActiveTab === "bancarios" ? "border-blue-500 text-blue-500 bg-blue-50/30 dark:bg-blue-500/10" : "border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800"}`}>
                <FontAwesomeIcon icon={faUniversity} className="text-xs" />
                Bancarios
              </button>
              <button type="button" onClick={() => setModalActiveTab("sistema")} disabled={bloqueadoHastaValidar} title={bloqueadoHastaValidar ? "Validá el CUIT primero" : undefined} className={`flex-1 py-3 text-sm font-bold transition-all border-b-2 flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed ${modalActiveTab === "sistema" ? "border-blue-500 text-blue-500 bg-blue-50/30 dark:bg-blue-500/10" : "border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800"}`}>
                <FontAwesomeIcon icon={faUserShield} className="text-xs" />
                Sistema
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* Tab Content */}
            {modalActiveTab === "general" && (
              <div className="space-y-6 animate-fadeIn">
                {/*
                  ORDEN DEL FORMULARIO: nacionalidad → CUIT → lo que ARCA completa.

                  La nacionalidad decide si hay CUIL y qué tipos de documento existen; el CUIT es lo
                  único que hay que tipear, y de él salen nombre, apellido, tipo y número de documento.
                  Tenerlos en el orden inverso —escribir a mano un nombre que dos campos más abajo se
                  iba a pisar con el de ARCA— era hacer dos veces el mismo trabajo.
                */}
                {/* La nacionalidad va PRIMERO: de ella dependen el tipo de documento y el CUIL. */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                      Nacionalidad <span className="text-red-500">*</span>
                    </label>
                    {/* "Argentino/a nacionalizado/a" es una opción más acá adentro, debajo de
                        Argentina: es la misma pregunta, no una segunda. Ver `opcionesDeNacionalidad`. */}
                    <select required value={valorDeNacionalidad(formData.nacionalidadId, !!formData.nacionalizado)} onChange={(e) => handleNacionalidadChange(e.target.value)} className="input-field">
                      <option value="">Seleccionar...</option>
                      {opcionesNacionalidadSelect.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.name}
                        </option>
                      ))}
                    </select>
                    {!nacionalidadElegida && <p className="text-[11px] text-gray-400 mt-1">Elegí la nacionalidad para completar documento y CUIL.</p>}
                  </div>
                  {/* Solo se abre cuando corresponde: un nacionalizado/a nació en otro país, y a un
                      nativo/a o a un extranjero no hay por qué preguntárselo. */}
                  {formData.nacionalizado && (
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                        País de nacimiento <span className="text-red-500">*</span>
                      </label>
                      <select required value={formData.paisNacimientoId || ""} onChange={(e) => setFormData((prev) => ({ ...prev, paisNacimientoId: parseInt(e.target.value) || undefined }))} className="input-field">
                        <option value="">Seleccionar...</option>
                        {countries.map((it) => (
                          <option key={it._id} value={it.data.id}>
                            {it.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/*
                 * ORDEN: nacionalidad → CUIT/CUIL → tipo y número de documento. El CUIL va pegado a
                 * la nacionalidad porque es lo que depende de ella; el documento, después.
                 *
                 * Ninguno de los dos se monta y desmonta: siempre están, y cuando no aplican quedan
                 * DESHABILITADOS. Un campo que aparece y desaparece hace saltar el formulario entero
                 * y deja la duda de si se perdió lo cargado.
                 */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    {/* Mismo motivo que en Rol/es Empresa: el ⓘ adentro de un <label> `block` deja
                        toda la fila como área activa de ese botón. Ver el comentario de allá. */}
                    <div className="flex items-center gap-1.5 mb-2 text-xs font-bold text-gray-500 uppercase tracking-wider">
                      <span className="inline-flex items-center gap-1.5">
                        {/* El asterisco sigue al switch: si dice tenerlo, hay que cargarlo. */}
                        CUIT / CUIL {cuilVisible && <span className="text-red-500">*</span>}
                        {/* Solo para extranjeros: un argentino siempre tiene CUIL, así que la pregunta que
                            contesta este ⓘ —«¿y si no tiene?»— ahí no existe. */}
                        {/* Antes solo para "no argentino": un nacionalizado/a también puede no tenerlo
                            todavía, así que la pregunta le cabe igual. */}
                        {!cuilObligatorio && (
                          <button type="button" onClick={() => setSinCuitInfoOpen(true)} title="¿Qué pasa si no tiene CUIT/CUIL?" className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 normal-case tracking-normal font-normal shrink-0">
                            <FontAwesomeIcon icon={faCircleInfo} className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </span>
                    </div>
                    {/* El switch tiene sentido salvo para el nativo/a argentino/a: nacionalizado/a o
                        de otra nacionalidad comparten el mismo "puede tenerlo o no". */}
                    {nacionalidadElegida && !cuilObligatorio && (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={tieneCuil}
                        onClick={() => {
                          const nuevo = !tieneCuil;
                          setTieneCuil(nuevo);
                          if (!nuevo) setFormData((prev) => ({ ...prev, cuit: "" }));
                          // Con o sin CUIT, lo traído del Padrón deja de aplicar.
                          limpiarDatosDeArca();
                        }}
                        className="flex items-center gap-2 mb-2 text-xs text-gray-600 dark:text-gray-300"
                      >
                        <span className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${tieneCuil ? "bg-blue-600" : "bg-gray-300 dark:bg-gray-600"}`}>
                          <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${tieneCuil ? "translate-x-[1.15rem]" : "translate-x-0.5"}`} />
                        </span>
                        Tiene CUIT / CUIL argentino
                      </button>
                    )}
                    {/* Input y botón en la misma línea: el botón es lo que hace ese campo, no un paso aparte. */}
                    <div className="flex items-start gap-2">
                      <div className="flex-1 min-w-0">
                        <CuitInput
                          value={cuilVisible ? formData.cuit || "" : ""}
                          onChange={(v) => {
                            setFormData((prev) => ({ ...prev, cuit: v }));
                            // Tocar el CUIT invalida lo traído: si no, se valida uno y se guarda otro.
                            setValidadoEnArca(false);
                            setNombreAPartir(null);
                            setInactivoEnArca(false);
                          }}
                          className={`input-field ${cuilVisible ? "" : "opacity-50 cursor-not-allowed"}`}
                          placeholder="XX-XXXXXXXX-X"
                          disabled={!cuilVisible}
                        />
                      </div>
                      {/*
                        El botón ES el indicador de estado: validado le cambia el ícono y el color, en vez
                        de sumar un cartel aparte que ocupa dos renglones para lo mismo.

                        Vale igual en alta y en edición: la ficha de alguien confirmado abre mostrando
                        «Validado» y con los campos de ARCA bloqueados, y la de alguien sin confirmar
                        permite hacerlo desde acá, sin ir hasta la columna ARCA del listado.
                      */}
                      {cuilVisible && (
                        <button type="button" onClick={traerDeArca} disabled={consultandoPadron || validadoEnArca || !cuitEsValido(String(formData.cuit || "").replace(/\D/g, ""))} title={validadoEnArca ? "Nombre, apellido y documento son los de ARCA. Se guarda marcado como validado." : "Consulta el Padrón de ARCA: confirma que el CUIT existe y completa nombre, apellido y documento con lo que tiene el organismo"} className={`shrink-0 inline-flex items-center gap-2 px-3 h-[42px] rounded-lg text-xs font-semibold border transition-colors disabled:cursor-not-allowed whitespace-nowrap ${validadoEnArca ? "border-green-300 dark:border-green-700 text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-900/20 disabled:opacity-100" : "border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/30 disabled:opacity-50"}`}>
                          <FontAwesomeIcon icon={consultandoPadron ? faSpinner : validadoEnArca ? faCircleCheck : faLandmark} spin={consultandoPadron} className="h-3 w-3" />
                          {consultandoPadron ? "Validando…" : validadoEnArca ? "Validado" : "Validar CUIT"}
                        </button>
                      )}
                    </div>
                    {!nacionalidadElegida && <p className="text-[11px] text-gray-400 mt-1">Elegí la nacionalidad para completarlo.</p>}
                    {nacionalidadElegida && !cuilVisible && <p className="text-[11px] text-gray-400 mt-1">Se registra sin CUIT/CUIL. Se puede cargar más adelante.</p>}
                  </div>
                </div>

                {/*
                  TODO LO QUE VIENE DESPUÉS DEL CUIT, DESHABILITADO HASTA VALIDARLO.

                  Se hace con un <fieldset disabled>, que el navegador propaga a TODOS los controles
                  de adentro: no hay que acordarse de poner `disabled` campo por campo, ni queda
                  ninguno suelto cuando mañana se agregue otro.

                  Lleva su propio `space-y-6` porque el del contenedor padre solo separa a sus hijos
                  directos, y ahora el fieldset ES un único hijo: sin esto los bloques de adentro
                  quedaban pegados uno contra otro.
                */}
                <fieldset disabled={bloqueadoHastaValidar} className={`space-y-6 ${bloqueadoHastaValidar ? "opacity-60" : ""}`}>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                        Nombre <span className="text-red-500">*</span>
                      </label>
                      <input type="text" required value={formData.firstName} onChange={(e) => setFormData((prev) => ({ ...prev, firstName: e.target.value }))} className={nombreAPartir ? "input-field" : claseArca} placeholder="Ej: Juan" disabled={camposDeArcaBloqueados && !nombreAPartir} title={nombreAPartir ? `ARCA: «${nombreAPartir}». Podés mover dónde se separan nombre y apellido.` : tituloArca} />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                        Apellido <span className="text-red-500">*</span>
                      </label>
                      <input type="text" required value={formData.lastName} onChange={(e) => setFormData((prev) => ({ ...prev, lastName: e.target.value }))} className={nombreAPartir ? "input-field" : claseArca} placeholder="Ej: Pérez" disabled={camposDeArcaBloqueados && !nombreAPartir} title={nombreAPartir ? `ARCA: «${nombreAPartir}». Podés mover dónde se separan nombre y apellido.` : tituloArca} />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Tipo de Documento</label>
                      <select value={formData.tipoDocumentoId || ""} onChange={(e) => setFormData((prev) => ({ ...prev, tipoDocumentoId: parseInt(e.target.value) || undefined }))} className={claseArca} disabled={!nacionalidadElegida || camposDeArcaBloqueados} title={tituloArca}>
                        <option value="">Seleccionar...</option>
                        {tiposDocumentoDisponibles.map((it) => (
                          <option key={it._id} value={it.data.id}>
                            {it.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                        Documento <span className="text-red-500">*</span>
                      </label>
                      <input type="text" required value={formData.documento || ""} onChange={(e) => setFormData((prev) => ({ ...prev, documento: e.target.value }))} className={claseArca} placeholder={esArgentino ? "Nº de documento" : "DNI / Pasaporte"} disabled={!nacionalidadElegida || camposDeArcaBloqueados} title={tituloArca} />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                        Email <span className="text-red-500">*</span>
                      </label>
                      <input type="email" required value={formData.email} onChange={(e) => setFormData((prev) => ({ ...prev, email: e.target.value }))} className="input-field" placeholder="usuario@ejemplo.com" />
                    </div>
                    {/*
                      El teléfono, al lado del email: los dos son cómo se contacta a la persona, y
                      estaba en Domicilio, que es dónde vive.

                      Va al final de esta grilla y no en una fila propia: editando, la celda de la
                      derecha está libre —la contraseña solo aparece en el alta— así que cae
                      exactamente al lado; en el alta pasa al renglón siguiente por su cuenta.
                    */}
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Teléfono</label>
                      <input type="text" value={formData.telefono || ""} onChange={(e) => setFormData((prev) => ({ ...prev, telefono: e.target.value }))} className="input-field" placeholder="Ej: 11 1234-5678" />
                    </div>
                    {(!user || formData.isSolicitud) && (
                      <div>
                        <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                          {formData.isSolicitud ? "Asignar Contraseña" : "Contraseña"} <span className="text-red-500">*</span>
                        </label>
                        {/* Mismo patrón que el CUIT: campo + acción a la derecha, en la misma línea. */}
                        <div className="flex items-start gap-2">
                          <div className="relative flex-1 min-w-0">
                            <input type={showPassword ? "text" : "password"} required value={formData.password} onChange={(e) => setFormData((prev) => ({ ...prev, password: e.target.value }))} className="input-field pr-10" placeholder="••••••••" minLength={6} />
                            <button type="button" onClick={() => setShowPassword((v) => !v)} title={showPassword ? "Ocultar" : "Mostrar"} className="absolute inset-y-0 right-0 pr-3 flex items-center">
                              <FontAwesomeIcon icon={showPassword ? faEyeSlash : faEye} className="h-4 w-4 text-gray-400" />
                            </button>
                          </div>
                          {/* Generar la revela y la copia: una contraseña que no se puede ver ni pegar hay
                            que volver a escribirla a mano, que es justo lo que se quiere evitar. */}
                          <button
                            type="button"
                            onClick={async () => {
                              const nueva = generarPassword();
                              setFormData((prev) => ({ ...prev, password: nueva }));
                              setShowPassword(true);
                              try {
                                await navigator.clipboard.writeText(nueva);
                                sweetAlert.success("Contraseña generada", "Ya está copiada al portapapeles.");
                              } catch {
                                // Sin permiso de portapapeles (o sin HTTPS): igual queda visible en el campo.
                                sweetAlert.success("Contraseña generada", "Copiala del campo antes de guardar.");
                              }
                            }}
                            title="Generar una contraseña segura al azar y copiarla al portapapeles"
                            className="shrink-0 inline-flex items-center gap-2 px-3 h-[42px] rounded-lg text-xs font-semibold border border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                          >
                            <FontAwesomeIcon icon={faWandMagicSparkles} className="h-3 w-3" />
                            Generar
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Fecha de Nacimiento</label>
                      <input type="date" value={formData.fechaNac || ""} onChange={(e) => setFormData((prev) => ({ ...prev, fechaNac: e.target.value }))} className="input-field" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Nivel de Estudio</label>
                      <select value={formData.nivelEstudioId || ""} onChange={(e) => setFormData((prev) => ({ ...prev, nivelEstudioId: parseInt(e.target.value) || undefined }))} className="input-field">
                        <option value="">Seleccionar...</option>
                        {educationLevels.map((it) => (
                          <option key={it._id} value={it.data.id}>
                            {it.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* CUIT/CUIL y Nacionalidad se movieron arriba (la nacionalidad decide el resto). */}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Género</label>
                      <select value={formData.generoId || ""} onChange={(e) => setFormData((prev) => ({ ...prev, generoId: parseInt(e.target.value) || undefined }))} className="input-field">
                        <option value="">Seleccionar...</option>
                        {genders.map((it) => (
                          <option key={it._id} value={it.data.id}>
                            {it.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Estado civil</label>
                      <select value={formData.estadoCivil || ""} onChange={(e) => setFormData((prev) => ({ ...prev, estadoCivil: e.target.value }))} className="input-field">
                        <option value="">Seleccionar...</option>
                        <option value="Soltero">Soltero/a</option>
                        <option value="Casado">Casado/a</option>
                        <option value="Divorciado">Divorciado/a</option>
                        <option value="Viudo">Viudo/a</option>
                        <option value="Concuvino">Concubino/a</option>
                      </select>
                    </div>
                  </div>

                  {/*
                   * Acá había un selector de Obra Social y los toggles OS Prepaga / In House.
                   *
                   * La obra social se fue porque es un dato de la RELACIÓN LABORAL, no de la persona:
                   * ARCA la declara en cada alta (pos. 40-45 del TXT), dos contratos de la misma
                   * persona en dos empleadoras llevan cada uno el suyo, y caduca sola —por
                   * desregulación alguien cambia de obra social sin que su empleadora se entere—.
                   * Guardarla acá la propagaba, sin fecha ni verificación, a todos los contratos
                   * futuros. Ahora vive en el contrato y se constata contra el padrón de la SSS.
                   *
                   * Los dos toggles se fueron con ella: describían la cobertura de salud de la persona
                   * y ya no se decide nada con eso acá. Los campos siguen existiendo porque los MANDA
                   * FRAME en la sincronización (`utils/additiveSync.ts`), y se ven en Mi Perfil — pero
                   * son un dato que llega, no uno que se carga a mano.
                   */}

                  {/*
                    UN CAMPO QUE ABRE UN MODAL, no una grilla incrustada.

                    El listado tiene cientos de especialidades: metido en el formulario ocupaba 300px con
                    scroll propio dentro del scroll del modal —dos barras anidadas—, empujaba todo lo de
                    abajo fuera de la vista y obligaba a recorrerlo entero para saber qué había marcado.

                    Ahora el formulario muestra solo lo elegido y la elección pasa a una ventana dedicada,
                    donde hay lugar para buscar y ver la lista completa.
                  */}
                <div>
                  {/*
                    Los botones van FUERA del <label>, en una fila propia.

                    Un <label> que contiene un control se asocia a él, y este es `block`: con el ⓘ
                    adentro, TODA la fila —los 100% de ancho, incluido el vacío a la derecha—
                    quedaba como área activa de ese botón. Un <span> nombra el campo sin capturar
                    clicks; el campo real de acá abajo es un botón que abre una ventana, no un input
                    al que un label pueda dar foco.
                  */}
                  <div className="flex items-center gap-1.5 mb-2">
                    <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                      Rol/es Empresa <span className="text-red-500">*</span>
                    </span>
                    <button type="button" onClick={() => setRolesEmpresaInfoOpen(true)} title="¿Qué son los roles empresa?" className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                      <FontAwesomeIcon icon={faCircleInfo} className="h-3.5 w-3.5" />
                    </button>
                    {/* Solo con algo elegido: sin nada, abajo está el buscador ancho y este [+]
                        sería un segundo camino a lo mismo. */}
                    {(formData.rolesFrameIds || []).length > 0 && <BotonAgregar onClick={() => setRolesEmpresaOpen(true)} title="Agregar otro rol" />}
                  </div>
                  <div>
                    {(formData.rolesFrameIds || []).length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        {(formData.rolesFrameIds || []).map((id) => {
                          const rf = allRoleFrames.find((x) => x._id === id);
                          return (
                            <span key={id} className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800">
                              {rf?.name || "Rol"}
                              <button type="button" onClick={() => setFormData((prev) => ({ ...prev, rolesFrameIds: (prev.rolesFrameIds || []).filter((x) => x !== id) }))} title={`Quitar ${rf?.name || "rol"}`} className="rounded-full hover:bg-blue-200 dark:hover:bg-blue-800/60 p-0.5">
                                <FontAwesomeIcon icon={faXmark} className="h-2.5 w-2.5" />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}
                    {/*
                    El buscador ancho SOLO cuando no hay nada elegido.

                    Con roles ya puestos, ese campo repetía la invitación a elegir debajo de lo que
                    ya estaba elegido y se llevaba el alto de una fila entera para eso. Con algo
                    seleccionado alcanza un «+ Más» al lado de los badges, que abre la misma
                    ventana. Lo elegido va ARRIBA y no adentro del input: badges dentro de un campo
                    lo hacen crecer y se leen como texto escrito en el buscador.
                  */}
                    {(formData.rolesFrameIds || []).length === 0 && (
                      <button type="button" onClick={() => setRolesEmpresaOpen(true)} className="input-field text-left flex items-center gap-2 hover:border-blue-400 dark:hover:border-blue-600 transition-colors">
                        <span className="text-gray-400 dark:text-gray-500">Elegí uno o más roles…</span>
                        <FontAwesomeIcon icon={faSearch} className="h-3 w-3 text-gray-400 ml-auto shrink-0" />
                      </button>
                    )}
                  </div>
                </div>
                </fieldset>
              </div>
            )}

            {modalActiveTab === "domicilio" && (
              <div className="space-y-6 animate-fadeIn">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">País</label>
                    <select value={formData.paisId || ""} onChange={(e) => setFormData((prev) => ({ ...prev, paisId: parseInt(e.target.value) || undefined }))} className="input-field">
                      <option value="">Seleccionar...</option>
                      {paisesDomicilio.map((it) => (
                        <option key={it._id} value={it.id}>
                          {it.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Localidad</label>
                    <input type="text" value={formData.localidad || ""} onChange={(e) => setFormData((prev) => ({ ...prev, localidad: e.target.value }))} className="input-field" placeholder="Ej: CABA" />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Calle</label>
                    <input type="text" value={formData.calle || ""} onChange={(e) => setFormData((prev) => ({ ...prev, calle: e.target.value }))} className="input-field" placeholder="Ej: Av. Libertador" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Altura</label>
                      <input type="text" value={formData.altura || ""} onChange={(e) => setFormData((prev) => ({ ...prev, altura: e.target.value }))} className="input-field" placeholder="Ej: 1234" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Piso/Depto</label>
                      <input type="text" value={formData.pisoDepto || ""} onChange={(e) => setFormData((prev) => ({ ...prev, pisoDepto: e.target.value }))} className="input-field" placeholder="Ej: 4B" />
                    </div>
                  </div>
                </div>

                {/* El teléfono se fue a General, al lado del email: es un dato de contacto de la
                    persona, no de dónde vive. */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Código Postal</label>
                    <input type="text" value={formData.codigoPostal || ""} onChange={(e) => setFormData((prev) => ({ ...prev, codigoPostal: e.target.value }))} className="input-field" placeholder="Ej: 1425" />
                  </div>
                </div>
              </div>
            )}

            {modalActiveTab === "bancarios" && (
              <div className="space-y-6 animate-fadeIn">
                {/*
                  LA MISMA CASCADA QUE EL REGISTRO. Vive en `utils/bancarios.ts`.

                  Acá se pedían siempre los cuatro campos, para todo el mundo. Con una billetera
                  virtual eso son dos que no existen —no hay tipo ni número de cuenta— y un rótulo que
                  miente: lo que tiene es un CVU. La misma persona quedaba cargada distinto según si
                  entró por el link de registro o por esta pantalla.

                  Lo que NO se replica es el check de «autorizo que se cree una cuenta a mi nombre»:
                  ahí la persona se autoriza a sí misma, y un administrativo no puede hacerlo por
                  otro. Ese caso se ve como aviso en la ficha, para que alguien vaya a hacer el trámite.
                */}
                {/*
                  PRIMERO, A NOMBRE DE QUIÉN SE COBRA (13/12/2026): su cuenta, la de un tercero o las dos. Lo que sigue
                  depende de eso. Ver `CuentasDeTerceros.tsx`.
                */}
                <SelectorCobraEn
                  value={(formData.cobraEn || "propia")}
                  onChange={(v) => {
                    setFormData((prev) => ({ ...prev, cobraEn: v }));
                    setPestanaCuentas(v === "tercero" ? "terceros" : "propia");
                  }}
                />

                {/*
                  CON «AMBAS», PESTAÑAS (13/12/2026, pedido del usuario): Su cuenta | Terceros. Con una sola opción no
                  hace falta elegir pestaña: se ve la que corresponde.
                */}
                {(formData.cobraEn || "propia") === "ambas" && <PestanasCuentas value={pestanaCuentas} onChange={setPestanaCuentas} cantidadTerceros={(formData.cuentasDeTerceros || []).length} />}

                {(formData.cobraEn || "propia") === "tercero" && tieneCuentaPropia(formData) && (
                  /* Cobra un tercero: la cuenta propia no se pide. Si ya había una cargada, se conserva y se dice. */
                  <p className="rounded-lg border border-gray-200 dark:border-gray-700 px-4 py-3 text-[12.5px] text-gray-500 dark:text-gray-400">
                    Tiene una cuenta propia cargada{formData.cbu ? ` (CBU ${formData.cbu})` : ""}: se conserva. Para verla o cambiarla, elegí «Su cuenta» o «Ambas».
                  </p>
                )}

                {/* SU CUENTA COMO TARJETA (13/12/2026): con datos, se ve resumida con Editar y Eliminar, como los terceros. */}
                {(formData.cobraEn || "propia") !== "tercero" && ((formData.cobraEn || "propia") === "propia" || pestanaCuentas === "propia") && !editandoPropia && (
                  <TarjetaCuenta
                    titulo={<>{`${formData.firstName || ""} ${formData.lastName || ""}`.trim() || "Su cuenta"} {formData.cuit && <span className="ml-1 font-mono text-[12px] font-normal text-gray-500 dark:text-gray-400">{formatCuit(formData.cuit)}</span>}</>}
                    detalle="Cuenta a nombre de la persona"
                    cuenta={lineaDeCuenta(formData, banks, tiposEntidad)}
                    onEditar={() => setEditandoPropia(true)}
                    onEliminar={() => {
                      setFormData((prev) => ({ ...prev, tipoEntidadFinanciera: "", bancoId: undefined, cbu: "", tipoDeCuentaBancaria: "", nroDeCuentaBancaria: "", aliasBancario: "" }));
                      setEditandoPropia(true);
                    }}
                  />
                )}

                {(formData.cobraEn || "propia") !== "tercero" && ((formData.cobraEn || "propia") === "propia" || pestanaCuentas === "propia") && editandoPropia && (
                <div className="rounded-lg border border-blue-300 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-900/10 p-4 space-y-4">
                {/*
                  EL CBU PRIMERO (13/12/2026, pedido del usuario): con los 22 dígitos se eligen solos el tipo
                  de entidad y la entidad (`compartido/cbu.ts`). Con «No tengo Banco» no va, salvo que ya
                  haya un dato de cuenta cargado (para poder verlo y borrarlo).
                */}
                {(!declaraSinBanco(formData.tipoEntidadFinanciera || "") || hayDatosDeCuenta) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                      {/* CBU o CVU según la entidad: son los dos 22 dígitos, pero no se llaman igual y
                          rotularlos mal hace dudar de si se está cargando lo correcto. */}
                      {formData.tipoEntidadFinanciera ? camposDe(formData.tipoEntidadFinanciera, tiposEntidad).cbuLabel : "CBU/CVU"} <span className="normal-case tracking-normal font-medium text-gray-400">(sin guiones)</span>
                    </label>
                    {/*
                      SOLO DÍGITOS, Y EXACTAMENTE 22. La regla vive en `utils/cbu.ts`, con tests.

                      Era un campo de texto libre con `minLength`/`maxLength`: `maxLength` frena el
                      largo pero no el contenido —entraba cualquier cosa tipeada— y `minLength` solo
                      actúa en una validación nativa de formulario que este modal no dispara, así que
                      un CBU de 12 caracteres se guardaba igual.

                      Se filtra al escribir en vez de avisar después: pegar «0170 0999 2000 0012 3456
                      78» del homebanking entra limpio y del tirón, que es como se carga en la vida
                      real. Y el «(sin guiones)» del rótulo explica por qué desaparecen al pegarlos.
                    */}
                    {/* CVU de billetera: si lo copiaron sin los ceros del principio, se completa al salir (ver `completarCvu`). */}
                    <input type="text" inputMode="numeric" value={formData.cbu || ""} onChange={(e) => setFormData((prev) => conCbu(prev, soloDigitosCbu(e.target.value)))} onBlur={() => camposDe(formData.tipoEntidadFinanciera || "", tiposEntidad).cbuLabel === "CVU" && setFormData((prev) => conCbu(prev, completarCvu(prev.cbu || "")))} className="input-field" placeholder={`${CBU_DIGITOS} dígitos, sin guiones`} />
                    {/* El contador va SIEMPRE, no solo cuando falta: contar 22 dígitos a ojo es lo que
                        nadie hace, y es cuando se cuela uno de 21. */}
                    <EstadoCbu
                      cbu={formData.cbu || ""}
                      tipoEntidadFinanciera={formData.tipoEntidadFinanciera}
                      bancoId={formData.bancoId}
                      entidades={banks as never}
                      rotulo={camposDe(formData.tipoEntidadFinanciera || "", tiposEntidad).cbuLabel}
                      onUsar={(c) => setFormData((prev) => aplicarCambiosDeCbu(prev, c))}
                    />
                  </div>
                  {!formData.cbu && <p className="self-center text-[12px] text-gray-500 dark:text-gray-400">Pegá el CBU o CVU: el banco o la billetera se completan solos.</p>}
                </div>
                )}
                {/* Tipo y entidad lado a lado en escritorio, uno debajo del otro en el celular (13/12/2026); los dos salen del CBU. */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Tipo de entidad financiera</label>
                  <select
                    value={formData.tipoEntidadFinanciera || ""}
                    onChange={(e) => {
                      /*
                        Cambiar de tipo LIMPIA lo cargado, igual que en el registro.

                        Los campos que quedan visibles no son los mismos, así que conservar los valores
                        deja un CBU de banco pegado a una billetera, o un número de cuenta que ya no se
                        muestra pero se guarda igual. Se limpia para que lo que está en pantalla y lo
                        que se manda sean lo mismo.
                      */
                      const tipo = e.target.value;
                      // Desde que el CBU va primero (13/12/2026) no se borra al cambiar el tipo: es lo que eligió la
                      // entidad. Sólo con «No tengo Banco». La entidad se vuelve a sacar del CBU si es de ese tipo.
                      setFormData((prev) => {
                        const ent = entidadDelCbu(prev.cbu || "", banks as never);
                        const sinBanco = declaraSinBanco(tipo);
                        return { ...prev, tipoEntidadFinanciera: tipo, bancoId: !sinBanco && ent?.tipoEntidadFinanciera === tipo ? ent.bancoId : undefined, tipoDeCuentaBancaria: "", nroDeCuentaBancaria: "", cbu: sinBanco ? "" : prev.cbu, aliasBancario: prev.aliasBancario };
                      });
                    }}
                    className="input-field"
                  >
                    <option value="">Seleccionar...</option>
                    {opcionesTipoEntidad(tiposEntidad, formData.tipoEntidadFinanciera).map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                {/* La entidad. El rótulo lo pone el tipo elegido —«Billetera Virtual», no «Banco»—, igual que en el
                    registro. Con «No tengo Banco» no va, salvo que ya haya datos de cuenta cargados. */}
                {!(declaraSinBanco(formData.tipoEntidadFinanciera || "") && !hayDatosDeCuenta) && (
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">{labelTipo(formData.tipoEntidadFinanciera || "", tiposEntidad)}</label>
                    {/* Solo las entidades de ESE tipo: ofrecer los bancos cuando se eligió billetera
                        virtual es ofrecer un error, y el listado es largo.

                        Sin `tipoEntidad` cargado se asume banco: es el default del ABM y lo que ya
                        asume el registro, así que las entidades viejas siguen apareciendo. */}
                    <select value={formData.bancoId || ""} onChange={(e) => setFormData((prev) => ({ ...prev, bancoId: parseInt(e.target.value) || undefined }))} className="input-field" disabled={!formData.tipoEntidadFinanciera}>
                      <option value="">{formData.tipoEntidadFinanciera ? "Seleccionar..." : "Elegí primero el tipo de entidad"}</option>
                      {bancariosFiltrados.map((it) => (
                        <option key={it._id} value={it.data?.id}>
                          {it.name}
                          {(it as { activo?: boolean }).activo === false ? " (inactiva)" : ""}
                        </option>
                      ))}
                    </select>
                    {/* El mismo aviso que el registro: la lista vacía no es un error de esta pantalla
                        sino un ABM sin cargar, y sin decirlo se busca el problema donde no está. */}
                    {formData.tipoEntidadFinanciera && bancariosFiltrados.length === 0 && <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">No hay entidades cargadas de este tipo. Cargalas en el ABM de Entidades Financieras.</p>}
                  </div>
                )}
                </div>

                {/* El mismo aviso que ve quien se registra: la cuenta tiene que ser de la persona,
                    no de un familiar ni de la productora. Acá lo carga otro, así que corresponde
                    igual —o más—, porque quien tipea el CBU no es el titular. */}
                {formData.tipoEntidadFinanciera && !declaraSinBanco(formData.tipoEntidadFinanciera) && (
                  <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20 px-4 py-3 text-[12.5px] text-blue-800 dark:text-blue-300">
                    <span className="font-semibold">IMPORTANTE:</span> La cuenta debe estar a nombre de la persona.
                  </div>
                )}

                {/*
                  Con «No tengo Banco» no hay dato de cuenta que cargar y la cascada entera se apaga…
                  salvo que YA tenga algo cargado. Ese caso existe —alguien declaró no tener banco y
                  después le cargaron la cuenta— y esconderlo dejaría un CBU guardado que no se puede
                  ni ver ni corregir desde la única pantalla que lo edita.
                */}
                {declaraSinBanco(formData.tipoEntidadFinanciera || "") && !hayDatosDeCuenta ? (
                  <p className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20 px-3 py-2.5 text-[12.5px] text-blue-800 dark:text-blue-300">
                    Declarado <strong>sin banco</strong>: no hay datos de cuenta para cargar.{" "}
                    {resumenSinBanco(user?.metadata) || "Si la persona autorizó que se le abra una, el pedido se ve en su ficha del listado."}
                  </p>
                ) : (
                  <>
                {/*
                  Paso 3: los datos de la cuenta, cuando ya hay entidad elegida —como en el registro—,
                  O cuando la ficha ya trae algo cargado. Esa segunda mitad es lo que diferencia esta
                  pantalla del alta: acá se abre gente que ya existe, y esconderle el CBU por no tener
                  la entidad puesta lo volvería invisible e incorregible.

                  El orden también es el del registro: Tipo de cuenta / CBU arriba, Alias / Nro. de
                  cuenta abajo.
                */}
                {/* Desde el 13/12/2026 aparece con el tipo elegido, sin esperar la entidad: el CBU la elige solo. */}
                {(formData.tipoEntidadFinanciera || formData.bancoId || hayDatosDeCuenta) && (
                <>

                {/*
                  SE OCULTA UN CAMPO VACÍO, NUNCA UNO CON DATO.

                  El número de cuenta no existe en una billetera virtual, así que la cascada lo
                  esconde. Pero las fichas viejas no tienen `tipoEntidadFinanciera` cargado: con la
                  cascada sola, un usuario con su número de cuenta puesto abriría este modal sin verlo
                  —y ese dato seguiría guardándose igual, invisible e incorregible—.

                  Por eso la condición es «la cascada lo pide O ya tiene algo». Un campo con contenido
                  se muestra siempre, aunque el tipo elegido diga que no corresponde: si sobra, que se
                  vea y se borre a mano; esconderlo no lo hace desaparecer de la base.
                */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(camposDe(formData.tipoEntidadFinanciera || "", tiposEntidad).tipoCuenta || !!formData.tipoDeCuentaBancaria) && (
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Tipo de cuenta</label>
                      <select value={formData.tipoDeCuentaBancaria || ""} onChange={(e) => setFormData((prev) => ({ ...prev, tipoDeCuentaBancaria: e.target.value }))} className="input-field">
                        <option value="">Seleccionar...</option>
                        <option value="Caja de ahorro $">Caja de ahorro $</option>
                        <option value="Cuenta Corriente $">Cuenta Corriente $</option>
                        <option value="Caja de ahorro u$s">Caja de ahorro u$s</option>
                      </select>
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Alias</label>
                    <input type="text" value={formData.aliasBancario || ""} onChange={(e) => setFormData((prev) => ({ ...prev, aliasBancario: e.target.value }))} className="input-field" placeholder="Ej: LUNES.MALETA.CUNA" />
                  </div>
                  {(camposDe(formData.tipoEntidadFinanciera || "", tiposEntidad).nroCuenta || !!formData.nroDeCuentaBancaria) && (
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Nro. de cuenta</label>
                      <input type="text" value={formData.nroDeCuentaBancaria || ""} onChange={(e) => setFormData((prev) => ({ ...prev, nroDeCuentaBancaria: e.target.value }))} className="input-field" placeholder="Ej: 347-333020/7" />
                    </div>
                  )}
                </div>
                </>
                )}
                  </>
                )}
                {/* «Listo» guarda en la ficha (se manda con Actualizar) y la vuelve tarjeta. Sin datos no hay tarjeta que mostrar. */}
                {tieneCuentaPropia(formData) && (
                  <div className="flex justify-end">
                    <button type="button" onClick={() => setEditandoPropia(false)} className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-sm font-semibold text-white">
                      Listo
                    </button>
                  </div>
                )}
                </div>
                )}

                {/*
                  «AGREGAR UN TERCERO» AL FINAL DE LOS DATOS PROPIOS (13/12/2026, pedido del usuario).

                  Antes era un cartel ámbar ARRIBA de la cuenta propia, y se leía como un error antes de
                  empezar a cargar. Ahora es el paso que sigue, cuando la persona cobra en su cuenta: si
                  ya tiene la suya pasa a «Ambas» y abre la pestaña Terceros; si no, «De un tercero».
                  Lo mismo se logra eligiendo esas opciones arriba.
                */}
                {(formData.cobraEn || "propia") === "propia" && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-gray-200 dark:border-gray-700 pt-4">
                    <p className="text-[12.5px] text-gray-500 dark:text-gray-400">¿Factura y cobra otra persona o empresa por ella? Agregala con su CUIT y su cuenta.</p>
                    <button
                      type="button"
                      onClick={() => {
                        const conPropia = tieneCuentaPropia(formData);
                        setAbrirAltaTercero(true);
                        if (conPropia) setPestanaCuentas("terceros");
                        setFormData((prev) => ({ ...prev, cobraEn: conPropia ? "ambas" : "tercero" }));
                      }}
                      className="shrink-0 inline-flex items-center gap-2 rounded-lg border border-blue-300 dark:border-blue-700 px-3 py-2 text-sm font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/30"
                    >
                      <FontAwesomeIcon icon={faPlus} className="h-3 w-3" />
                      Agregar un tercero
                    </button>
                  </div>
                )}

                {/* Los terceros quedan montados aunque se mire la otra pestaña: así no se pierde uno a medio cargar. */}
                {(formData.cobraEn || "propia") !== "propia" && (
                  <div className={(formData.cobraEn || "propia") === "ambas" && pestanaCuentas !== "terceros" ? "hidden" : ""}>
                    <CuentasDeTerceros cuentas={formData.cuentasDeTerceros || []} onChange={(c) => setFormData((prev) => ({ ...prev, cuentasDeTerceros: c }))} banks={banks} tiposEntidad={tiposEntidad} onEditando={setTerceroEnEdicion} abrirAlta={abrirAltaTercero} cuitPropio={formData.cuit} />
                  </div>
                )}
              </div>
            )}

            {modalActiveTab === "sistema" && (
              <div className="space-y-6 animate-fadeIn">
                {/*
                  DATOS SISTEMA: lo que la plataforma necesita saber de la persona, no la persona.

                  Roles, legajo, afiliación y estado de la cuenta se decidían en «General», que es
                  donde van nombre, documento y contacto. Son dos cosas distintas —quién es y cómo
                  opera dentro del sistema— y juntas hacían de General una pestaña que había que
                  scrollear entera para llegar a lo último.

                  Sin <fieldset disabled>: el bloqueo hasta validar el CUIT protege los datos que
                  ARCA completa, y acá no hay ninguno. Igual la pestaña no se puede abrir sin validar,
                  como las otras dos.
                */}
                {/* El legajo va primero (15/12/2026, pedido del usuario). */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Legajo Memo</label>
                    <input type="text" value={formData.numeroLegajoTango || ""} onChange={(e) => setFormData((prev) => ({ ...prev, numeroLegajoTango: e.target.value }))} className="input-field" placeholder="Ej: 01505" />
                  </div>
                </div>

                {/* La fecha de ingreso es del VÍNCULO con la empresa, no de la persona: por eso viaja con los
                    roles y el estado de la cuenta. Los días extra se fueron a la campaña de vacaciones (11/12/2026). */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                      Fecha de Ingreso <span className="text-red-500">*</span>
                    </label>
                    <input type="date" required value={formData.hireDate} onChange={(e) => setFormData((prev) => ({ ...prev, hireDate: e.target.value }))} className="input-field" />
                  </div>
                </div>

                {/*
                  AFILIACIÓN SINDICAL — bloque propio, con el mismo marco que "Roles de Sistema".

                  Antes era un checkbox suelto al lado del legajo, y ahí no se entendía: la
                  afiliación es un dato con su propia pregunta de seguimiento (a QUÉ gremio), y un
                  tilde perdido en la fila de otro campo no deja lugar para hacerla.
                */}
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Afiliación sindical</label>
                  {/*
                    El switch va FUERA del recuadro, y el recuadro solo aparece cuando hay algo
                    adentro.

                    Encerrarlo junto a los sindicatos daba a entender que el marco agrupaba las dos
                    cosas, cuando el switch es la pregunta y el recuadro es la respuesta. Y con el
                    switch apagado el marco quedaba dibujado alrededor de una sola línea.
                  */}
                  <div className="flex items-center gap-3">
                    <label className="flex items-center space-x-3 cursor-pointer group w-fit">
                      <div className={`w-10 h-6 flex items-center rounded-full p-1 duration-300 ease-in-out ${formData.afiliadoAlSindicato ? "bg-blue-500 dark:bg-blue-600" : "bg-gray-300 dark:bg-gray-700"}`}>
                        <div className={`bg-white w-4 h-4 rounded-full shadow-md transform duration-300 ease-in-out ${formData.afiliadoAlSindicato ? "translate-x-4" : ""}`}></div>
                      </div>
                      <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Afiliado a un sindicato</span>
                      <input type="checkbox" className="hidden" checked={!!formData.afiliadoAlSindicato} onChange={(e) => handleAfiliadoChange(e.target.checked)} />
                    </label>
                    {/* Al lado del switch, y solo con algo elegido: sin nada, abajo está el
                        buscador ancho. Va FUERA del <label> del switch — adentro, apretarlo
                        también lo tildaría, porque un label propaga el click a su control. */}
                    {formData.afiliadoAlSindicato && sindicatosElegidos.length > 0 && (
                      <BotonAgregar
                        onClick={() => {
                          setSindicatoSearch("");
                          setSindicatoOpen(true);
                        }}
                        title="Agregar otro sindicato"
                      />
                    )}
                  </div>

                  {/*
                      La pregunta de seguimiento: solo existe si la respuesta anterior fue que sí.

                      Mismo patrón que Rol/es Empresa —badge arriba, campo que abre una ventana con
                      buscador— y no un <select>: son dos elecciones de catálogo en la misma pantalla,
                      y que se vieran distinto era la única razón para tener que mirarlas dos veces.
                    */}
                  {formData.afiliadoAlSindicato && (
                    <div className="mt-2">
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                        Sindicato <span className="text-red-500">*</span>
                      </label>
                      {sindicatosElegidos.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mb-2">
                          {sindicatosElegidos.map((sind) => (
                            <span key={sind._id} className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800">
                              {nombreSindicato(sind)}
                              <button type="button" onClick={() => toggleSindicato(sind._id, false)} title={`Quitar ${nombreSindicato(sind)}`} className="rounded-full hover:bg-blue-200 dark:hover:bg-blue-800/60 p-0.5">
                                <FontAwesomeIcon icon={faXmark} className="h-2.5 w-2.5" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                      {/*
                          El buscador ancho SOLO cuando no hay nada elegido: con sindicatos ya
                          puestos repetía la invitación a elegir debajo de lo elegido y se llevaba
                          el alto de una fila para eso. Lo elegido va ARRIBA y no adentro del input:
                          un badge dentro de un campo lo hace crecer y se lee como texto escrito.
                        */}
                      {sindicatosElegidos.length === 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSindicatoSearch("");
                            setSindicatoOpen(true);
                          }}
                          className="input-field text-left flex items-center gap-2 hover:border-blue-400 dark:hover:border-blue-600 transition-colors"
                        >
                          <span className="text-gray-400 dark:text-gray-500">Elegí uno o más sindicatos…</span>
                          <FontAwesomeIcon icon={faSearch} className="h-3 w-3 text-gray-400 ml-auto shrink-0" />
                        </button>
                      )}
                      {/* Un catálogo vacío sin explicación se lee como un error de la pantalla. */}
                      {sindicatos.length === 0 && <p className="text-[11px] text-gray-400 mt-1">Todavía no hay sindicatos cargados. Se cargan en Configuración → Sindicatos.</p>}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Roles de Sistema</label>
                  <div className="space-y-3">
                    {/*
                      Se listan TODOS los roles del tenant (menos superadmin), repartidos en las dos secciones
                      del editor de roles. Antes se escondían los que tuvieran "mobile" en el nombre; ya no hay
                      roles de móvil: hay roles, y cada uno abre lo que abre —la app, la plataforma o las dos—.
                    */}
                    <SeccionRoles
                      titulo="App Mobile"
                      icono={faMobileAlt}
                      prendida={seccionMobile}
                      cantidad={tildadosDe(rolesMobile).length}
                      onToggle={() => toggleSeccionRoles("mobile")}
                      extra={
                        <button type="button" onClick={() => setInfoMobile(true)} title="De dónde sale lo que ve en la app" className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300">
                          <FontAwesomeIcon icon={faCircleInfo} className="h-3 w-3" />
                        </button>
                      }
                    >
                      {rolesMobile.length === 0 ? (
                        <p className="text-sm text-gray-500 dark:text-gray-400 italic">Ningún rol tiene permisos de App Mobile. Se arman en Usuarios → Roles, sección App Mobile.</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{rolesMobile.map((r) => tarjetaRol(r, "mobile"))}</div>
                      )}
                      {/*
                        QUÉ VE EN LA APP: SE MUESTRA, NO SE ELIGE.

                        Sale de los roles tildados acá arriba, que son los que llevan los permisos. Un
                        segundo juego de casillas para lo mismo daría dos formas de contestar la misma
                        pregunta, y la de esta pantalla no sería la que manda: al cambiarle los permisos
                        al rol desde Usuarios → Roles, lo tildado acá quedaría pisado sin aviso.
                      */}
                      <p className="mt-3 text-[10px] font-black text-indigo-400 uppercase tracking-widest">Lo que ve en la app</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {itemsMobileEfectivos().length > 0 ? (
                          itemsMobileEfectivos().map((label) => (
                            <span key={label} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-900/20 dark:text-indigo-300 dark:border-indigo-800">
                              <FontAwesomeIcon icon={faMobileAlt} className="h-3 w-3" />
                              {label}
                            </span>
                          ))
                        ) : (
                          <span className="text-sm text-gray-500 dark:text-gray-400 italic">No entra a la app: ningún rol tildado tiene permisos de App Mobile</span>
                        )}
                      </div>
                      {!coordinacionBloqueada && <p className="mt-2 text-[11px] text-gray-500 dark:text-gray-400">Lo que ve en la app lo deciden los roles tildados en esta sección. Se arma en Usuarios → Roles, sección App Mobile.</p>}
                    </SeccionRoles>

                    {/*
                      El aviso de coordinación va FUERA de la sección, para que se vea también con App Mobile
                      apagada: dejar sin Novedades a alguien con turnos a cargo lo deja con equipo a cargo y
                      sin dónde cargar sus novedades, y aparecen vencidas en Cumplimiento sin que nada
                      explique por qué. El servidor devuelve 409 igual (ver `routes/users.ts`); esto es para
                      no enterarse recién al guardar.
                    */}
                    {coordinacionBloqueada && (
                      <p className={`text-[11px] ${sinNovedadesCoordinando ? "text-red-600 dark:text-red-400 font-medium" : "text-gray-500 dark:text-gray-400"}`}>
                        {sinNovedadesCoordinando ? (
                          <>
                            Supervisa turnos en <strong>{coordinaEn.join(", ")}</strong> y así no le queda <strong>Novedades</strong>: no va a tener dónde cargarlas. Dale un rol de App Mobile que incluya ese permiso, o liberá la supervisión desde el equipo del proyecto.
                          </>
                        ) : (
                          <>
                            Supervisa turnos en <strong>{coordinaEn.join(", ")}</strong>, así que necesita conservar <strong>Novedades</strong>.
                          </>
                        )}
                      </p>
                    )}

                    <SeccionRoles titulo="Plataforma" icono={faUserShield} prendida={seccionPlataforma} cantidad={tildadosDe(rolesPlataforma).length} onToggle={() => toggleSeccionRoles("plataforma")}>
                      {rolesPlataforma.length === 0 ? (
                        <p className="text-sm text-gray-500 dark:text-gray-400 italic">Ningún rol tiene permisos de Plataforma.</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{rolesPlataforma.map((r) => tarjetaRol(r, "plataforma"))}</div>
                      )}
                    </SeccionRoles>
                  </div>
                </div>
                {/*
                  «Responsable de Proyecto» NO se tilda acá: es una capacidad del rol Supervisor.

                  Estuvo un rato como un tilde suelto en esta ficha y era una contradicción: alguien
                  podía ser Supervisor y no ser elegible, o al revés, sin que nada lo explicara. Ser
                  responsable de un proyecto ES lo que significa ser Supervisor, así que se declara
                  donde se declara todo lo demás del rol — Usuarios → Roles, grupo Proyectos.

                  Lo que sigue mostrándose es el efecto: los roles tildados arriba dicen si esta
                  persona puede quedar a cargo de un proyecto y si puede coordinar áreas.
                */}
                {capacidadesEfectivas().length > 0 && (
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Proyectos</label>
                    <div className="flex flex-wrap items-center gap-2">
                      {capacidadesEfectivas().map((label) => (
                        <span key={label} className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-700 dark:border-emerald-800 dark:bg-emerald-900/20 dark:text-emerald-300">
                          {label}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {/* El mismo bloque que Proyecto y Contrato: ver `components/ui/BloqueEstado`. */}
                <BloqueEstado activo={!!formData.isActive} onChange={(activo) => setFormData((prev) => ({ ...prev, isActive: activo }))} />
              </div>
            )}
          </div>
        </form>
      )}
      {/* El selector, en su propia ventana: acá el listado tiene lugar para respirar. */}
      {rolesEmpresaOpen && (
        <Modal
          isOpen={rolesEmpresaOpen}
          onClose={() => setRolesEmpresaOpen(false)}
          title="Rol/es Empresa"
          subtitle={`${(formData.rolesFrameIds || []).length} seleccionado(s) · el oficio con el que la persona trabaja en una producción`}
          size="lg"
          zIndex={90}
          footer={
            <>
              <button type="button" onClick={() => setFormData((prev) => ({ ...prev, rolesFrameIds: [] }))} className="btn-secondary" disabled={(formData.rolesFrameIds || []).length === 0}>
                Limpiar
              </button>
              <button type="button" onClick={() => setRolesEmpresaOpen(false)} className="btn-primary">
                Listo
              </button>
            </>
          }
        >
          {/* Alto fijo: con la altura atada al contenido, filtrar encogía el modal y el botón «Listo»
              se movía debajo del cursor. Lo que scrollea es la grilla, no la ventana. */}
          <div className="h-[60vh] flex flex-col">
            {(formData.rolesFrameIds || []).length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-3 shrink-0">
                {(formData.rolesFrameIds || []).map((id) => {
                  const rf = allRoleFrames.find((x) => x._id === id);
                  return (
                    <span key={id} className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800">
                      {rf?.name || "Rol"}
                      <button type="button" onClick={() => setFormData((prev) => ({ ...prev, rolesFrameIds: (prev.rolesFrameIds || []).filter((x) => x !== id) }))} title={`Quitar ${rf?.name || "rol"}`} className="rounded-full hover:bg-blue-200 dark:hover:bg-blue-800/60 p-0.5">
                        <FontAwesomeIcon icon={faXmark} className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            <div className="relative mb-3 shrink-0">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <FontAwesomeIcon icon={faSearch} className="h-3.5 w-3.5 text-gray-400" />
              </div>
              <input type="text" autoFocus value={roleFrameSearch} onChange={(e) => setRoleFrameSearch(e.target.value)} placeholder="Buscar especialidad..." className="input-field pl-9 pr-8" />
              {roleFrameSearch && (
                <button type="button" onClick={() => setRoleFrameSearch("")} className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
                  <FontAwesomeIcon icon={faTimes} className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 flex-1 overflow-y-auto content-start pr-1">
              {allRoleFrames
                .filter((rf) => fuzzyMatch(rf.name, roleFrameSearch))
                .map((rf) => (
                  <label key={rf._id} className={`flex items-center gap-3 p-2.5 rounded-lg border transition-all cursor-pointer ${formData.rolesFrameIds?.includes(rf._id) ? "bg-blue-50 border-blue-200 dark:bg-blue-900/20 dark:border-blue-800 ring-2 ring-blue-500/20" : "bg-white border-gray-100 dark:bg-gray-800 dark:border-gray-700 hover:border-gray-300"}`}>
                    <input
                      type="checkbox"
                      checked={formData.rolesFrameIds?.includes(rf._id)}
                      onChange={(e) => {
                        const nuevos = e.target.checked ? [...(formData.rolesFrameIds || []), rf._id] : (formData.rolesFrameIds || []).filter((id) => id !== rf._id);
                        setFormData((prev) => ({ ...prev, rolesFrameIds: nuevos }));
                      }}
                      className="rounded text-blue-500 focus:ring-blue-500 h-4 w-4 shrink-0"
                    />
                    <span className="text-xs font-medium text-gray-700 dark:text-gray-300 truncate">{rf.name}</span>
                  </label>
                ))}
              {allRoleFrames.filter((rf) => fuzzyMatch(rf.name, roleFrameSearch)).length === 0 && <div className="col-span-full py-8 text-center text-xs text-gray-500 italic">No se encontraron especialidades que coincidan con "{roleFrameSearch}"</div>}
            </div>
          </div>
        </Modal>
      )}

      {sindicatoOpen && (
        <Modal
          isOpen={sindicatoOpen}
          onClose={() => setSindicatoOpen(false)}
          title="Sindicato"
          subtitle={`${(formData.sindicatoIds || []).length} seleccionado(s) · el o los gremios a los que está afiliada la persona`}
          size="lg"
          zIndex={90}
          footer={
            <>
              <button type="button" onClick={() => setFormData((prev) => ({ ...prev, sindicatoIds: [] }))} className="btn-secondary" disabled={(formData.sindicatoIds || []).length === 0}>
                Limpiar
              </button>
              <button type="button" onClick={() => setSindicatoOpen(false)} className="btn-primary">
                Listo
              </button>
            </>
          }
        >
          {/* Alto fijo: con la altura atada al contenido, filtrar encogía el modal y el botón «Listo»
              se movía debajo del cursor. Lo que scrollea es la grilla, no la ventana. */}
          <div className="h-[60vh] flex flex-col">
            {sindicatosElegidos.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-3 shrink-0">
                {sindicatosElegidos.map((sind) => (
                  <span key={sind._id} className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800">
                    {nombreSindicato(sind)}
                    <button type="button" onClick={() => toggleSindicato(sind._id, false)} title={`Quitar ${nombreSindicato(sind)}`} className="rounded-full hover:bg-blue-200 dark:hover:bg-blue-800/60 p-0.5">
                      <FontAwesomeIcon icon={faXmark} className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="relative mb-3 shrink-0">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <FontAwesomeIcon icon={faSearch} className="h-3.5 w-3.5 text-gray-400" />
              </div>
              <input type="text" autoFocus value={sindicatoSearch} onChange={(e) => setSindicatoSearch(e.target.value)} placeholder="Buscar sindicato..." className="input-field pl-9 pr-8" />
              {sindicatoSearch && (
                <button type="button" onClick={() => setSindicatoSearch("")} className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
                  <FontAwesomeIcon icon={faTimes} className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 flex-1 overflow-y-auto content-start pr-1">
              {sindicatosFiltrados.map((sind) => (
                <label key={sind._id} className={`flex items-center gap-3 p-2.5 rounded-lg border transition-all cursor-pointer ${(formData.sindicatoIds || []).includes(sind._id) ? "bg-blue-50 border-blue-200 dark:bg-blue-900/20 dark:border-blue-800 ring-2 ring-blue-500/20" : "bg-white border-gray-100 dark:bg-gray-800 dark:border-gray-700 hover:border-gray-300"}`}>
                  <input type="checkbox" checked={(formData.sindicatoIds || []).includes(sind._id)} onChange={(e) => toggleSindicato(sind._id, e.target.checked)} className="rounded text-blue-500 focus:ring-blue-500 h-4 w-4 shrink-0" />
                  <span className="text-xs font-medium text-gray-700 dark:text-gray-300 truncate" title={nombreSindicato(sind)}>
                    {nombreSindicato(sind)}
                  </span>
                </label>
              ))}
              {sindicatosFiltrados.length === 0 && <div className="col-span-full py-8 text-center text-xs text-gray-500 italic">{sindicatos.length === 0 ? "Todavía no hay sindicatos cargados. Se cargan en Configuración → Sindicatos." : `No se encontraron sindicatos que coincidan con "${sindicatoSearch}"`}</div>}
            </div>
          </div>
        </Modal>
      )}

      {rolesEmpresaInfoOpen && (
        <Modal isOpen={rolesEmpresaInfoOpen} onClose={() => setRolesEmpresaInfoOpen(false)} title="Rol/es Empresa" size="md" zIndex={90}>
          <div className="space-y-3 text-sm text-gray-600 dark:text-gray-300">
            <p>Es el oficio con el que la persona trabaja en una producción: Actor, Animador 2D, Asistente de Cámara, Sonidista.</p>
            <p>
              <strong>Se puede elegir más de uno.</strong> Es lo normal: alguien puede ser Asistente de Cámara en un proyecto y Foquista en otro. Marcá todos los que correspondan.
            </p>
            <p className="text-[11px] text-gray-500">No tiene que ver con los permisos del sistema: eso se define en Usuarios → Roles.</p>
          </div>
        </Modal>
      )}

      {sinCuitInfoOpen && (
        <Modal isOpen={sinCuitInfoOpen} onClose={() => setSinCuitInfoOpen(false)} title="Si la persona todavía no tiene CUIT/CUIL" size="md" zIndex={90}>
          <div className="space-y-3 text-sm text-gray-600 dark:text-gray-300">
            <p>
              Se puede dar de alta igual: destildá <strong>&quot;Tiene CUIT / CUIL argentino&quot;</strong> y seguí con el resto de los datos.
            </p>
            <p>
              Su trámite de ARCA/ANSES <strong>no se descarta</strong>: queda <strong>pendiente</strong> hasta que cuente con la documentación migratoria necesaria (DNI precario, residencia en trámite, etc.).
            </p>
            <div>
              <p className="font-semibold text-gray-800 dark:text-gray-100 mb-1">Mientras tanto, con sus contratos:</p>
              <ul className="space-y-1.5 list-disc list-inside">
                <li>
                  Aparecen en la pestaña <strong>Sin CUIT</strong> de Contratos, y no en Alta temprana de ARCA ni en Constancia de CUIT.
                </li>
                <li>Hay que cargarles documentación de respaldo (pasaporte, DNI precario, constancia de residencia en trámite o CUIL provisorio) y marcar la validación.</li>
                <li>
                  Recién ahí se los puede enviar a <strong>Generar Documentos</strong>, donde se generan el Contrato y el Release como siempre.
                </li>
                <li>Queda una fecha de seguimiento (90 días por defecto) para revisar si ya obtuvo el CUIL y pasarlo al circuito normal.</li>
              </ul>
            </div>
          </div>
        </Modal>
      )}
      <InfoModal isOpen={infoMobile} onClose={() => setInfoMobile(false)} title="App Mobile" subtitle="De dónde sale lo que ve" size="sm" zIndex={(zIndex || 50) + 10}>
        <div className="space-y-3 text-sm text-gray-700 dark:text-gray-300">
          <p>
            Acá no se elige: lo que la persona ve en la app <strong>sale de los roles tildados arriba</strong>. Cada rol lleva sus permisos, y los de la app son cuatro, uno por tarjeta
            de la pantalla de inicio.
          </p>
          <ul className="space-y-1 list-disc pl-5">
            <li>
              <strong>Novedades</strong>: carga las novedades de sus áreas y turnos. Es lo que antes hacía el rol Supervisor.
            </li>
            <li>
              <strong>Pedidos</strong> y <strong>Vacaciones</strong>: los suyos. Es lo que traen las altas por defecto.
            </li>
            <li>
              <strong>Contratación</strong>: pedir el alta de alguien y ver el historial de solicitudes.
            </li>
          </ul>
          <p>
            Se combinan como se quiera, y se arman en <strong>Usuarios → Roles</strong>, sección App Mobile. Antes eran dos roles cerrados —Colaborador y Supervisor— y lo que cada uno
            mostraba estaba escrito en el código: no había manera de dar Pedidos sin dar Vacaciones.
          </p>
          <p className="text-xs text-gray-500">
            Quien tiene turnos a cargo no puede quedarse sin <strong>Novedades</strong>: no las cargaría nadie y aparecerían vencidas en Cumplimiento sin ninguna señal de por qué. Para
            eso hay que liberarle la supervisión desde el equipo del proyecto.
          </p>
        </div>
      </InfoModal>
    </InfoModal>
  );
};
