import { Schema, model, Document, Types } from "mongoose";
import { clavesAPoner } from "../utils/identidadContrato.js";
import { instalarAuditoriaDeContratos } from "../services/auditoriaContratos.js";
import { instalarContratosAlDia } from "../services/contratosAlDia.js";
import { instalarContratosEnLaCarga } from "../services/contratosEnLaCarga.js";
import { instalarEstadoAlGuardar } from "../services/estadoContratoAlGuardar.js";
import { instalarVinculosInactivos } from "../services/vinculosInactivos.js";
import { camposDeContratoEnLapida } from "../utils/anulacionContrato.js";

/**
 * Una operación sobre la relación ya dada de alta, hecha desde WeProdu en Modificaciones y Bajas (20/11/2026).
 * Es la forma común de `bajaArcaPresentada`, `modificacionArcaPresentada` y `anulacionArcaPresentada`; el tipo
 * que viaja al frontend es `OperacionArcaPresentada` en `compartido/arca/tiposArca.ts`.
 */
export interface OperacionArcaContrato {
  via: "modificaciones";
  fecha: Date;
  /** `fallida` = ARCA la rechazó o no la habilita (`clase: regla_arca`), o la pantalla no se pudo recorrer (`clase: navegacion`). */
  resultado: "presentada" | "indeterminado" | "fallida" | "presentando" | "anulada";
  clase?: "regla_arca" | "navegacion" | "";
  motivo?: string;
  acuse?: { cbt?: string; cat?: string; nroTransaccion?: string; texto?: string };
  payload?: Record<string, unknown>;
  relacion?: { inicio?: string; fin?: string; cat?: string; cbt?: string; sitRevista?: string };
  que?: "alta" | "baja";
  cambios?: Array<{ campo: string; antes: string; despues: string }>;
  logId?: Types.ObjectId;
  porConsulta?: boolean;
  usuarioId?: Types.ObjectId | null;
}

const operacionArcaSchema = new Schema(
  {
    via: { type: String, enum: ["modificaciones"] },
    fecha: { type: Date },
    resultado: { type: String, enum: ["presentada", "indeterminado", "fallida", "presentando", "anulada"] },
    clase: { type: String },
    motivo: { type: String },
    acuse: { type: Schema.Types.Mixed },
    payload: { type: Schema.Types.Mixed },
    relacion: { type: Schema.Types.Mixed },
    que: { type: String, enum: ["alta", "baja"] },
    cambios: { type: [new Schema({ campo: String, antes: String, despues: String }, { _id: false })], default: undefined },
    logId: { type: Schema.Types.ObjectId, ref: "ArcaAltasLog" },
    porConsulta: { type: Boolean },
    usuarioId: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { _id: false },
);

// Define interface for a single contract within the project history
interface IContract {
  /**
   * LA IDENTIDAD DEL CONTRATO (etapa 2, 18/11/2026; ver `utils/identidadContrato.ts`). Sin valor por
   * defecto a propósito: un contrato sin clave todavía se nombra por su posición, como siempre. La ponen
   * el modelo (contratos nuevos y reemplazos, al validar) y el backfill (los viejos, con huella).
   */
  contratoKey?: Types.ObjectId | null;
  /**
   * El estado del contrato como relación laboral (NO el del circuito de firma: ése es `estado_id` /
   * `nombre_estado_empleado`). En la etapa 2b sólo se escribe ANULADO, que marca una LÁPIDA: el contrato
   * se anuló y está entero en `contratos_anulados`; acá queda sólo su clave (ver `utils/anulacionContrato.ts`).
   * VIGENTE y FINALIZADO los completa la etapa 3.
   */
  /** Etapa 3: ver `utils/estadoDeContrato.ts`. SIN_DETERMINAR = los datos no alcanzan (motivo en `estadoContratoMotivo`). */
  estadoContrato?: "VIGENTE" | "FINALIZADO" | "SIN_DETERMINAR" | "ANULADO";
  estadoContratoMotivo?: string;
  origenBaja?: string;
  /**
   * EL MOTIVO DE LA BAJA PARA ARCA (22/11/2026): el código de la situación de baja (tabla de ARCA) y, sólo si es
   * renuncia, la fecha del telegrama. Los carga una persona; nunca hay un motivo por defecto. Ver
   * `compartido/arca/motivoBaja.ts`. NO confundir con `bajaArca.situacionBaja`, que es lo que ARCA informó.
   */
  motivoBajaArca?: string;
  fechaTelegramaBaja?: string;
  bajaArca?: { fin?: string; situacionBaja?: string; empleadoraCuit?: string; bajaAnterior?: string | null; aplicadaEl?: Date; tipo?: string };
  anulacion?: { el: Date; por?: Types.ObjectId | null; porNombre?: string; motivo?: string; claveFrame?: string; claveIdentidad?: string };
  proyecto_id: number;
  empleado_id: number;
  estado_id: number;
  categoria_sat_id: number;
  fecha_alta_contrato: string;
  fecha_baja_contrato: string;
  tipo_contrato_id: number;
  /**
   * EL TIPO DE CONTRATO (`Contrato._id`) con el que se cargó. Antes se deducía de la plantilla, pero
   * una plantilla puede servir a varios tipos (`ContratoFrame.contratoIds`): sin guardarlo, un «6x6»
   * que comparte plantilla con un «5x7» se volvía a abrir como «5x7». Los contratos de antes no lo
   * tienen y se siguen deduciendo de la plantilla.
   */
  contrato_id?: Types.ObjectId | null;
  /** La forma de pago (`FormaPago._id`), acotada por las que habilita el tipo de contrato. Opcional. */
  forma_pago_id?: Types.ObjectId | null;
  cantidad_jornadas_laborales: number;
  /**
   * Los días de la semana del contrato (0 = domingo … 6 = sábado).
   *
   * Qué significan depende de `dias_rotativos`: con esquema FIJO son los días que trabaja; con
   * ROTATIVO son los días ENTRE los que rota, y pueden ser más que las jornadas. Sin el flag,
   * «trabaja 3 días rotando entre 6» se leería como «trabaja 6 días».
   */
  /**
   * Cuántos días de la SEMANA trabaja (1 a 7).
   *
   * NO confundir con `cantidad_jornadas_laborales`, que son las jornadas TOTALES del contrato (22,
   * 30…) y es lo que multiplica al sueldo por jornada. Son dos números distintos y por un rato
   * compartieron campo: la pantalla llegó a mostrar «días por semana: 22».
   */
  dias_por_semana?: number;
  dias_semana?: number[];
  dias_rotativos?: boolean;
  /**
   * LOS DÍAS EXACTOS que se trabajan ("YYYY-MM-DD"), cuando el tipo de contrato se elige por días
   * sueltos (`Contrato.data.modoFechas === "dias"`). Vacío en los contratos por período.
   *
   * Con días sueltos, alta y baja son el primero y el último de la lista y `dias_semana` los días de
   * la semana que tocan; ninguno de los dos distingue «los martes de septiembre» de «el 2 y el 23».
   * Es el mismo dato que `fechasTrabajadas` de la solicitud (ver `User.metadata`).
   */
  fechas_trabajadas?: string[];
  sueldo_jornada: number;
  sueldo_mano: number;
  sueldo_mano_texto: string;
  sueldo_diario_neto: number;
  diferencia_diaria_neto: number;
  sueldo_neto: number;
  sueldo_bruto: number;
  reemplazo: boolean | null;
  empleado_id_reemplezado: number | null;
  /** El motivo del reemplazo (catálogo de Novedades, `RequestConfig`), si `reemplazo`. */
  motivoReemplazoId?: Types.ObjectId | null;
  observaciones: string;
  sede_id: number;
  rol_frame_id: number;
  fecha_inicio_participacion: string | null;
  fecha_fin_participacion: string | null;
  hora_inicio: string;
  hora_fin: string;
  calificacion: number | null;
  fecha_carga: string;
  puede_renovar_contrato: boolean;
  nombre_proyecto: string;
  nombre_estado_empleado: string;
  nombre_categoria_sat: string;
  /**
   * La valoración con la que se contrató, y su nombre COPIADO al momento del alta.
   *
   * Misma convención que `nombre_categoria_sat`: el nombre se congela porque el contrato tiene que
   * poder explicarse a sí mismo años después, aunque la valoración se haya renombrado o apagado.
   * El id queda para cruzar contra la del proyecto y detectar desalineados.
   */
  valoracion_id?: Types.ObjectId | string | null;
  /**
   * La valoración con la que NACIÓ este contrato, cuando salió de una excepción del proyecto por rol
   * empresa + tipo de contrato («Camarógrafo con Jornada, siempre Oro»). Vacío = nació con la del
   * proyecto. Las excepciones valen para los contratos NUEVOS: con esto, editar este contrato después
   * (o revisar los desalineados) sigue midiéndolo contra la regla con la que se creó, y crear o quitar
   * una excepción no reevalúa nada de lo que ya existía.
   */
  valoracion_regla_id?: Types.ObjectId | string | null;
  nombre_valoracion?: string;
  /**
   * Por qué se eligió una categoría de OTRA valoración que la del proyecto.
   *
   * El filtro del front es comodidad; la regla la hace cumplir el server, que rechaza con 422 salvo
   * que venga esto. Se guarda quién y cuándo además del motivo: un salteo sin autor es un dato que
   * no se le puede reclamar a nadie, y es exactamente la clase de decisión que después se discute.
   */
  valoracionOverride?: {
    motivo: string;
    por: Types.ObjectId | string;
    at: Date;
  };
  nombre_contrato: string;
  nombre_sede: string;
  nombre_rol_frame: string;
  areaId: Types.ObjectId | string | null;
  shiftId: Types.ObjectId | string | null;
  nombre_area: string;
  nombre_turno: string;
  /** Modalidad de trabajo (Presencial, Remoto…; catálogo `modalidades`). Sin dato = la por defecto del tenant. */
  modalidadId?: Types.ObjectId | string | null;
  nombre_modalidad?: string;
  /** Jornadas cargadas a mano en el alta: no se pisan con las que fija el tipo de contrato. */
  jornadas_ajustadas?: boolean;
  motivo_ajuste_jornadas?: string;
  // Empresa (razón social) elegida para el contrato / release de ESTE miembro.
  // Debe ser una de las empresas activadas en el proyecto (project.contratoEmpresas / releaseEmpresas).
  empresaContratoId?: Types.ObjectId | string | null;
  empresaReleaseId?: Types.ObjectId | string | null;
  nombre_empresa_contrato?: string;
  nombre_empresa_release?: string;
  /**
   * Sucursal del padrón de ARCA con la que se declara este contrato (pos. 74-78 del TXT de alta).
   *
   * Es independiente de `sede_id`: la Sede es el lugar de trabajo con el que opera el sistema y la
   * Sucursal es una entidad del padrón de ARCA. Se elige entre las sucursales asignadas a la empresa
   * empleadora del contrato (`companies.sucursalIds`).
   */
  sucursalArcaId?: Types.ObjectId | string | null;
  /**
   * Actividad del domicilio de desempeño (pos. 79-84 del TXT de alta de ARCA).
   *
   * Las actividades se declaran por sucursal en el catálogo de Sucursales. Cuando la sucursal tiene
   * UNA sola, el contrato la hereda y esto queda vacío. Cuando tiene varias — ARCA lo permite — hay
   * que elegir cuál declara este contrato, y esa elección va acá.
   */
  actividadArca?: string;
  /**
   * PUESTO DESEMPEÑADO elegido para ESTE contrato (4 díg., registro de 85). Vacío es lo normal: el
   * contrato hereda el que le toca (rol → categoría → convenio → empleadora → instalación, ver
   * `compartido/puestosDesempenados.ts`). Sólo se guarda cuando alguien lo cambió en el formulario.
   */
  puestoDesempenado?: string;
  /**
   * Obra social de ESTE contrato (RNOS, pos. 40-45 del TXT de alta). Guarda el `data.id` del catálogo.
   *
   * Vive en el contrato y no en la persona porque es un dato de la RELACIÓN LABORAL: ARCA lo declara
   * por alta, no por CUIL. Si la misma persona tiene dos contratos en dos empleadoras, salen dos
   * registros y cada uno lleva el suyo. Además caduca solo —por desregulación alguien cambia de obra
   * social sin que la empleadora se entere—, así que un valor guardado en la ficha de la persona se
   * propaga en silencio a todos sus contratos futuros.
   *
   * Vacío es lo normal: significa que no se constató ninguna y que se aplica la del convenio.
   */
  obraSocialId?: number | null;
  /**
   * De dónde salió `obraSocialId`. Es lo que decide si el dato se puede creer:
   *
   *  - `constatada`        la devolvió el organismo (ver `obraSocialConstatadaEn`). Gana siempre.
   *  - `manual`            la cargó alguien a mano como excepción.
   *  - `heredada-usuario`  viene del campo viejo de la persona, sin fecha ni verificación. Es el
   *                        origen que deja la migración, y el que hay que ir limpiando.
   *
   * Cuando está vacío, la obra social no está fijada en el contrato y se resuelve por la cascada
   * (convenio → excepción de la empresa → excluidos de convenio). Esos orígenes NO se persisten:
   * son el resultado de una configuración que puede cambiar, y congelarlos sería volver a tener dos
   * fuentes para el mismo dato.
   */
  obraSocialOrigen?: "constatada" | "manual" | "heredada-usuario";
  /**
   * Dónde se constató.
   *
   *  - `arca`  Simplificación Registral → Relaciones Laborales → Registrar Nuevas Altas: se pone el
   *            CUIL y el organismo precompleta la obra social que tiene registrada. Es la FUENTE
   *            actual, y su respuesta es INMUTABLE (ver el candado en el PATCH de obra-social): ARCA
   *            es quien después valida el alta, así que su valor no se corrige a mano.
   *  - `sss`   Padrón de Beneficiarios de la Superintendencia de Servicios de Salud. Fue la fuente
   *            original y quedó DEPRECADA: obligaba a salir a otro organismo, con otro captcha, para
   *            preguntar lo mismo que ARCA contesta en la pantalla donde el operador igual tiene que
   *            entrar a subir el TXT. Los contratos ya constatados con este valor NO se reescriben —
   *            decían la verdad cuando se guardaron— y se siguen mostrando con su fuente.
   *
   * El trade-off asumido: lo que ARCA precompleta sale de relaciones laborales anteriores y puede
   * estar atrasado frente a una opción de cambio reciente, que la SSS sí reflejaría. Se acepta a
   * cambio de que el trámite sea uno y no dos.
   */
  obraSocialConstatadaEn?: "sss" | "arca";
  /** Cuándo se constató. Con `obraSocialOrigen: "constatada"` o con `obraSocialNoFigura`. */
  obraSocialConstatadaEl?: Date | null;
  /**
   * El valor está FIJO: lo devolvió ARCA y no se edita a mano.
   *
   * Se persiste en vez de derivarse de `obraSocialConstatadaEn === "arca"` porque es una regla de
   * negocio, no una consecuencia: el server lo lee para rechazar cualquier sobrescritura (409) y el
   * cliente lo lee para mostrar el campo en modo lectura. Un flag explícito hace que los dos hablen
   * del mismo dato — derivarlo en cada lado es cómo terminan discrepando.
   *
   * El único camino para cambiar un valor bloqueado es re-constatar en ARCA, que manda `forzar: true`
   * después de una confirmación explícita.
   */
  obraSocialBloqueada?: boolean;
  /**
   * Se consultó y NO hay obra social registrada para esa persona.
   *
   * Es una RESPUESTA, no un vacío: el operador hizo el trabajo —copió el CUIL, lo puso en Registrar
   * Nuevas Altas, miró el resultado— y lo que obtuvo fue nada. Sin poder guardarlo, ese contrato
   * quedaba en ámbar para siempre y se volvía a consultar una y otra vez.
   *
   * Convive con `obraSocialId: null` a propósito: no figurar significa que corresponde la del
   * CONVENIO, así que el id se deja vacío para que la cascada la resuelva y siga siguiendo al
   * convenio si la categoría cambia. Lo que se sella es que la consulta se hizo.
   */
  obraSocialNoFigura?: boolean;
  /**
   * RNOS que usa LIQUIDACIONES para este contrato, según su planilla (NOVEDADES_LICHA, cargado por script el
   * 20/11/2026 por CUIL y empresa). NO es la obra social del contrato ni decide nada: es la referencia para que
   * el Consolidado Empresas avise «Obra social discrepa con liquidaciones» con los dos valores, y lo decida
   * laboral. Cuando ARCA constata una y liquidaciones tiene otra, ninguna gana sola.
   */
  obraSocialSegunLiquidaciones?: string;
  /**
   * Por dónde entró la constatación: el panel de pegado o el script que opera ARCA.
   *
   * Se guarda junto con quién y cuándo porque el dato queda BLOQUEADO: si alguien lo discute meses
   * después —"esta persona no tiene esta obra social"— la única forma de reconstruir qué pasó es
   * saber de dónde salió. Con el pegado manual bastaba el `El`, porque siempre había alguien
   * mirando; desde que hay un script que aplica por API, no.
   */
  obraSocialAplicadaOrigen?: "panel" | "script";
  /** Quién la aplicó. En el camino automático es el dueño del token que corrió el script. */
  obraSocialAplicadaPor?: Types.ObjectId | null;
  /**
   * La PRESENTACIÓN del alta en ARCA hecha por la corrida automática (Carga Masiva o Altas Masivas).
   *
   * Con `presentada`, el contrato pasa a «Generar Documentos» en ese momento (01/11/2026, ver
   * `avanzarPresentada` en `arca/corridaAltas.ts`), sin esperar la constancia. Esto es la constancia de
   * NUESTRO lado —qué se presentó, cuándo y con qué número— y la traba para no presentar dos veces la
   * misma alta.
   *
   * `resultado`: `presentada` (ARCA lo confirmó), `indeterminado` (se apretó y no se pudo leer el
   * resultado: hay que mirarlo en ARCA, NO volver a presentar) o `fallida` (rechazada: se puede
   * volver a intentar).
   */
  altaArcaPresentada?: {
    /**
     * `verificacion`: no se presentó desde WeProdu; se encontró ya hecha en ARCA consultándola (ver `verificacionAltas.ts`).
     * `externa`: alguien la hizo a mano en ARCA y apareció idéntica en la sincronización de Relaciones
     * Laborales; se adoptó como propia (ver `adopcionAltasExternas.ts`).
     */
    via: "carga_masiva" | "altas_masivas" | "verificacion" | "externa";
    fecha: Date;
    /**
     * `presentando`: se escribió justo ANTES de apretar «Aceptar» en ARCA y todavía no hay resultado.
     * Si queda así, la corrida se cortó en el medio: no se vuelve a presentar, se consulta en ARCA.
     */
    resultado: "presentada" | "indeterminado" | "fallida" | "presentando";
    codigoNovedad?: string;
    nroTransaccion?: string;
    motivo?: string;
    logId?: Types.ObjectId;
    /** Altas Masivas por tandas: en qué tanda de la corrida fue. */
    tanda?: number;
    /**
     * `fallida` porque ARCA no mostró la relación al bajar la constancia (09/12/2026, ver
     * `arca/vueltaAlTramite.ts`): el contrato volvió a Trámite impositivo para presentarla de nuevo.
     */
    sinConstancia?: boolean;
    devueltaAlTramiteEl?: Date;
    /** Clave de alta temprana, si ARCA la mostró. */
    cat?: string;
    /** El alta se confirmó leyendo Relaciones Laborales → Consultas, no por el resultado de la presentación. */
    porConsulta?: boolean;
    /** Rechazos de corridas AUTOMÁTICAS acumulados. Sólo se muestra: no corta nada. */
    intentos?: number;
    /** Cuándo fue el primero de esos rechazos. */
    primerIntentoEl?: Date;
    /**
     * El registro que ARCA rechazó (sólo en `fallida`). Un rechazo por alta activa no se reintenta hasta
     * que cambien sus fechas o llegue una sincronización de Relaciones Laborales (ver `secuenciaPorPersona.ts`).
     */
    registro?: string;
  };
  /**
   * Cuántas veces se mandó el alta a ARCA (pedido del 20/10/2026): automática o forzada, aceptada,
   * rechazada o sin respuesta. Va fuera de `altaArcaPresentada` porque ese se reescribe o se borra en
   * cada resultado; este no se borra nunca.
   */
  enviosArca?: number;
  /**
   * LAS OPERACIONES SOBRE LA RELACIÓN YA DADA DE ALTA, hechas desde WeProdu en Relaciones Laborales →
   * Modificaciones y Bajas (20/11/2026, ver `services/arca/corridaOperacionRelacion.ts`). Tres marcas
   * separadas porque son tres trámites distintos, con reglas y plazos distintos: la baja (fecha de fin y
   * motivo), la modificación de datos ya informados y la anulación del alta o de la baja.
   *
   * Misma lógica que `altaArcaPresentada`: se escribe `presentando` justo ANTES de «Confirmar», el resultado
   * apenas se lee, y una marca `presentada` / `presentando` / `indeterminado` traba volver a mandar lo mismo.
   * `clase` separa el rechazo de ARCA (`regla_arca`, con su texto en `motivo`) del fallo de navegación.
   * NO confundir con `bajaArca`, que es la baja que ARCA informó y la sincronización copió al contrato.
   */
  bajaArcaPresentada?: OperacionArcaContrato;
  modificacionArcaPresentada?: OperacionArcaContrato;
  anulacionArcaPresentada?: OperacionArcaContrato;
  /**
   * LA ÚLTIMA VERIFICACIÓN EN ARCA de un alta trabada por «ARCA ya tiene un alta de ese día» (pedido del
   * 02/11/2026, ver `services/arca/verificacionAltas.ts`). `presentada`: el alta ya estaba en ARCA y el
   * contrato quedó presentado (con `altaArcaPresentada.via = "verificacion"`). `revision_manual`: lo que
   * se vio no alcanza para decidir solo; `motivo` dice qué mirar. El detalle crudo (la pantalla de ARCA)
   * queda en `ArcaVerificacionAlta` (`auditoriaId`).
   */
  verificacionArca?: {
    el: Date;
    /** `sin_alta`: se pidió «Verificar en ARCA» de un alta que espera una baja, y ARCA todavía no la tiene. */
    resultado: "presentada" | "revision_manual" | "sin_alta";
    motivo: string;
    relacion?: { inicio: string; fin: string; baja?: string; modalidad?: string };
    /** `consulta`: se miró ARCA en vivo. `sync`: salió de las Relaciones Laborales sincronizadas (alta externa). */
    origen?: "consulta" | "sync";
    /** Alta externa que no coincide: lo esperado y lo encontrado en ARCA, lado a lado. */
    esperado?: { inicio: string; fin: string; modalidad: string };
    encontradas?: Array<{ inicio: string; fin: string; modalidad: string }>;
    automatica?: boolean;
    usuarioId?: Types.ObjectId;
    auditoriaId?: Types.ObjectId;
  };
  // Documento de "Alta" (AFIP o Servicios, según el Estado impositivo vinculado a la Plantilla).
  altaDocumentoUrl?: string;
  altaDocumentoNombre?: string;
  /**
   * Lo que se leyó de la «Constancia del trabajador» de ARCA al cargar el PDF del alta temprana, y
   * por dónde siguió: `archivadaEn` es el path de Dropbox donde quedó —el Outbox si `vaAFirma`, o
   * «Alta temprana de Arca/No firmar»—. Solo existe si la constancia pasó la validación contra el contrato.
   */
  altaConstancia?: {
    clave?: string;
    nroTramite?: string;
    validadaEl?: Date;
    vaAFirma?: boolean;
    archivadaEn?: string;
    /** El nombre con el que se subió a Dropbox. */
    enviadaComo?: string;
    /** Cómo llegó (18/10/2026): la bajó la descarga automática, la bajó alguien desde ARCA, o alguien subió el PDF a mano. */
    origen?: "automatica" | "descarga" | "subida";
    porUsuarioId?: Types.ObjectId;
    /** «baja»: la constancia de una relación que ya terminó, aceptada porque su cese es la baja del contrato (07/11/2026). */
    tipo?: "alta" | "baja";
    /** El id de Dropbox del archivo subido: sigue al archivo aunque se mueva o se renombre. */
    dropboxId?: string;
  };
  /** Cuándo salió el alta a firmar. Con esto puesto ningún envío la vuelve a mandar. */
  altaEnviadaAFirmarEl?: Date;
  // Datos leídos del PDF de la Constancia de CUIT de ARCA al subirlo (el PDF en sí va en
  // altaDocumentoUrl). La constancia vale un mes, así que la vigencia es la que marca cuándo
  // hay que volver a pedirla.
  constanciaVigenciaDesde?: string; // "YYYY-MM-DD"
  constanciaVigenciaHasta?: string; // "YYYY-MM-DD"
  constanciaVerificador?: string;
  constanciaCargadaAt?: Date;
  // Resultado de consultar el CUIT directo contra el Padrón de AFIP (Consulta Padrón A13) — reemplaza
  // a la constancia en PDF como fuente de verdad de "Constancia de CUIT": si figura activo, alcanza.
  constanciaAfipEstado?: "activo" | "inactivo" | "desconocido";
  constanciaAfipConsultadaAt?: Date;
  constanciaAfipRaw?: any;
  // Con cuentas de terceros (13/12/2026) se valida más de un CUIT: lo que dio cada uno, marcado como
  // personal o de tercero. `constanciaAfipEstado` es el COMBINADO (activo sólo si todos lo están).
  constanciaAfipCuits?: Array<{ cuit: string; tipo: "personal" | "tercero"; titular?: string; estado?: "activo" | "inactivo" | "desconocido"; denominacion?: string; consultadaAt?: Date }>;
  // Recién cuando el resultado de la consulta queda archivado en Dropbox (carpeta "Constancia de
  // cuit") se considera terminado el trámite: es lo que dispara la transición automática de estado
  // (estadoDropboxCronService.ts). constanciaAfipEstado "activo" sin esto todavía no alcanza.
  constanciaAfipDropboxSubidaAt?: Date;
  // Path exacto donde quedó el JSON en Dropbox — para poder armar un link temporal de vista bajo
  // demanda (GET /afip/constancia-link) sin tener que guardar una URL que puede vencer.
  constanciaAfipDropboxPath?: string;
  // Firma Digital: Contrato/Release generados (paso 1, "Generar") — se guardan en disco local hasta
  // que "Enviar a firmar" (paso 2) los sube a la carpeta Outbox de Dropbox. Separado a propósito de
  // "generar" vs "enviar": la empresa se elige al generar, y el usuario quiere poder revisar el PDF
  // (ícono de ojito) antes de mandarlo a firmar. Contrato y Release(s) se generan con botones
  // INDEPENDIENTES (`firmaGeneradoAt` / `firmaReleasesGeneradoAt` por separado) — recién cuando ambos
  // están listos se puede seleccionar la fila para "Enviar a firmar".
  firmaContratoUrl?: string;
  firmaContratoNombre?: string;
  firmaReleases?: { releaseId: string; nombre: string; url: string }[];
  firmaEmpresaContratoId?: Types.ObjectId | string | null;
  firmaEmpresaReleaseId?: Types.ObjectId | string | null;
  firmaGeneradoAt?: Date;
  firmaReleasesGeneradoAt?: Date;
  firmaEnviadaAt?: Date;
  /** Volvió a Generar Documentos porque había salteado el circuito (07/11/2026): cuándo, de qué estado y lo que tenía de firma. */
  circuitoReparado?: { el: Date; estadoAnterior: { id: number | null; nombre: string }; firmaAnterior: Record<string, unknown>; motivo: string } | null;
  /**
   * TERMINÓ EL CIRCUITO SIN FIRMA (18/11/2026, `services/cierreSinFirma.ts`): sus documentos no se mandan
   * a firmar y quedan como están; el contrato pasó al estado final a mano. Quién, cuándo, por qué y
   * desde qué estado: para poder explicarlo (y volverlo atrás) después.
   */
  cierreSinFirma?: { el: Date; por: Types.ObjectId | null; porNombre: string; motivo: string; estadoAnterior: { id: number | null; nombre: string } } | null;
  /** Tenía un recibo de sueldo guardado como su contrato (20–24/10/2026); se le quitó (07/11/2026). Lo que tenía. */
  reciboDesvinculado?: { el: Date; firmaAnterior: Record<string, unknown> } | null;
  // CONTRATO / RELEASE CUSTOM: el cuerpo que se escribió en Firma digital para ESTE trámite, cuando la
  // plantilla es `esCustom` (ver `compartido/textoCustom.ts`). No es una plantilla reutilizable. Borrar
  // el PDF (eliminar-contrato / eliminar-release) no lo toca: queda como borrador para re-editar.
  contenidoCustomContrato?: string | null;
  contenidoCustomReleases?: { releaseId: string; content: string }[];
  contenidoCustomEditadoPor?: Types.ObjectId | string | null;
  contenidoCustomEditadoEl?: Date | null;
  areaShiftAssignments?: {
    areaId: Types.ObjectId | string;
    shiftIds: (Types.ObjectId | string)[];
    /** La sede de esa fila del proyecto, si la tiene (ver `compartido/areaTurno.ts`). */
    sedeId?: number;
  }[];
  /**
   * Flujo "Sin CUIT" (personas extranjeras que todavía no tienen CUIT/CUIL argentino). El trámite de
   * AFIP/ANSES no está descartado: queda PENDIENTE hasta que la persona cuente con la documentación
   * migratoria necesaria (DNI precario, residencia en trámite, etc.). Mientras tanto se avanza con el
   * contrato de forma excepcional, respaldado por la documentación que se carga acá.
   *
   * Es exclusivo de esa pestaña: no toca "Alta temprana de ARCA" ni "Constancia de CUIT".
   */
  /**
   * La solicitud de contratación cuya aprobación creó este contrato. Es lo que permite que borrar la
   * solicitud aprobada borre ESTE contrato y no otro de la misma persona en el mismo proyecto. Los
   * contratos aprobados antes de que existiera el campo no lo tienen (ver `contratoDeSolicitud.ts`).
   */
  solicitudId?: Types.ObjectId;
  /**
   * De dónde salió el contrato, para los que se crean en WeProdu. `agregar_miembro`: desde «Agregar
   * miembro» del proyecto. Se empezó a guardar el 10/10/2026: los anteriores (importados de FRAME/WP y
   * los agregados a mano antes de esa fecha) no lo tienen. Los de Solicitudes se reconocen por `solicitudId`.
   */
  origen?: "agregar_miembro";
  /**
   * AGREGADO A UN CONTRATO VIGENTE (16/12/2026): si el tipo es «Se suma a un contrato vigente» (p. ej. el franco
   * trabajado), la clave del contrato vigente al que se suma y con el que se liquida. Ver `services/contratoAgregado.ts`.
   */
  contratoPadreKey?: Types.ObjectId | null;
  /**
   * De qué proyecto vino, cuando la persona entró con «Agregar con contrato vigente»: el contrato es una
   * copia del que tiene en ese otro proyecto. La tabla de equipo lo muestra como «Contrato de: X».
   */
  origenContrato?: { nombre_proyecto?: string; proyecto_id?: number | null; fecha_alta_contrato?: string } | null;
  /**
   * El contrato se creó para una relación VIVA de ARCA que no tenía contrato en WeProdu (script
   * `contratosDesdeArca`, 23/11/2026): copia del último contrato con esa empleadora (`base`) y las fechas de ARCA.
   */
  /** `historico` (06/12/2026): lo creó el pase de contratos de ARCA (`arca:contratos-historicos`); terminado, no va a Renovaciones. */
  creadoDesdeArca?: { el?: Date; empleadoraCuit?: string; inicio?: string; fin?: string | null; base?: { userProjectId?: string; posicion?: number }; historico?: boolean } | null;
  sinCuitValidacion?: {
    /** Documentación de respaldo cargada. Hace falta al menos una para poder marcar `validado`. */
    documentos: {
      tipo: "pasaporte" | "dni_precario" | "residencia_tramite" | "cuil_provisorio" | "otro";
      numero: string;
      archivoUrl?: string;
      archivoNombre?: string;
      observaciones?: string;
      /** Quién cargó el respaldo (se completa en el server, no llega del cliente). */
      cargadoPor?: Types.ObjectId | string;
      cargadoPorNombre?: string;
      cargadoAt?: Date;
    }[];
    /** OK manual de quien revisa: habilita "Enviar a Generar Documentos". */
    validado?: boolean;
    validadoPor?: Types.ObjectId | string;
    validadoPorNombre?: string;
    validadoAt?: Date;
    /** Cuándo volver a revisar si ya obtuvo CUIL y puede pasar al flujo normal de AFIP ("YYYY-MM-DD"). */
    fechaSeguimiento?: string;
  };
}

export interface IUserProject extends Document {
  projectId: Types.ObjectId; // Reference to the internal Project document
  userId: Types.ObjectId; // Reference to the internal User document
  externalProjectId: number;
  externalEmployeeId: number;
  nombre_proyecto: string;
  nombre_rol_frame: string;
  contracts: IContract[];
  areaId?: Types.ObjectId;
  /** Vínculo inactivo (D3, paso 4): desde cuándo no tiene contratos vivos. Sin el campo, activo. Ver `services/vinculosInactivos.ts`. */
  inactivoDesde?: Date | null;
  /** Por qué quedó inactivo (la anulación de su último contrato, o la recuperación de un vínculo borrado). */
  inactivoMotivo?: string;
}

const contractSchema = new Schema<IContract>(
  {
    proyecto_id: { type: Number },
    empleado_id: { type: Number },
    estado_id: { type: Number },
    categoria_sat_id: { type: Number },
    fecha_alta_contrato: { type: String },
    fecha_baja_contrato: { type: String },
    contratoKey: { type: Schema.Types.ObjectId },
    estadoContrato: { type: String, enum: ["VIGENTE", "FINALIZADO", "SIN_DETERMINAR", "ANULADO"] },
    estadoContratoMotivo: { type: String },
    /** De dónde salió la baja: "ARCA_SYNC" = la escribió «Sincronizar bajas» con evidencia fuerte (etapa 3, paso 2). */
    origenBaja: { type: String },
    motivoBajaArca: { type: String },
    fechaTelegramaBaja: { type: String },
    bajaArca: {
      type: new Schema({ fin: String, situacionBaja: String, empleadoraCuit: String, bajaAnterior: String, aplicadaEl: Date, tipo: String }, { _id: false }),
      default: undefined,
    },
    anulacion: {
      type: new Schema({ el: Date, por: { type: Schema.Types.ObjectId, ref: "User" }, porNombre: String, motivo: String, claveFrame: String, claveIdentidad: String }, { _id: false }),
      default: undefined,
    },
    tipo_contrato_id: { type: Number },
    contrato_id: { type: Schema.Types.ObjectId, ref: "TipoContrato" },
    forma_pago_id: { type: Schema.Types.ObjectId, ref: "FormaPago", default: null },
    cantidad_jornadas_laborales: { type: Number },
    dias_por_semana: { type: Number },
    dias_semana: { type: [Number], default: undefined },
    dias_rotativos: { type: Boolean, default: false },
    fechas_trabajadas: { type: [String], default: undefined },
    sueldo_jornada: { type: Number },
    sueldo_mano: { type: Number },
    sueldo_mano_texto: { type: String },
    sueldo_diario_neto: { type: Number },
    diferencia_diaria_neto: { type: Number },
    sueldo_neto: { type: Number },
    sueldo_bruto: { type: Number },
    reemplazo: { type: Boolean },
    empleado_id_reemplezado: { type: Number },
    motivoReemplazoId: { type: Schema.Types.ObjectId, ref: "RequestConfig", default: null },
    observaciones: { type: String },
    sede_id: { type: Number },
    rol_frame_id: { type: Number },
    fecha_inicio_participacion: { type: String },
    fecha_fin_participacion: { type: String },
    hora_inicio: { type: String },
    hora_fin: { type: String },
    calificacion: { type: Number },
    fecha_carga: { type: String },
    puede_renovar_contrato: { type: Boolean },
    nombre_proyecto: { type: String },
    nombre_estado_empleado: { type: String },
    nombre_categoria_sat: { type: String },
    valoracion_id: { type: Schema.Types.ObjectId, ref: "Valoracion", default: null },
    valoracion_regla_id: { type: Schema.Types.ObjectId, ref: "Valoracion", default: null },
    nombre_valoracion: { type: String },
    valoracionOverride: {
      motivo: { type: String },
      por: { type: Schema.Types.ObjectId, ref: "User" },
      at: { type: Date },
    },
    nombre_contrato: { type: String },
    nombre_sede: { type: String },
    nombre_rol_frame: { type: String },
    areaId: { type: Schema.Types.ObjectId, ref: "Area" },
    shiftId: { type: Schema.Types.ObjectId, ref: "Shift" },
    nombre_area: { type: String },
    nombre_turno: { type: String },
    modalidadId: { type: Schema.Types.ObjectId, ref: "Modalidad", default: null },
    nombre_modalidad: { type: String },
    jornadas_ajustadas: { type: Boolean, default: false },
    motivo_ajuste_jornadas: { type: String, default: "" },
    empresaContratoId: { type: Schema.Types.ObjectId, ref: "Company" },
    empresaReleaseId: { type: Schema.Types.ObjectId, ref: "Company" },
    nombre_empresa_contrato: { type: String },
    nombre_empresa_release: { type: String },
    sucursalArcaId: { type: Schema.Types.ObjectId, ref: "ArcaSucursal" },
    actividadArca: { type: String },
    puestoDesempenado: { type: String },
    // Obra social del contrato: ver el comentario del campo en `IContract`.
    obraSocialId: { type: Number, default: null },
    obraSocialOrigen: { type: String, enum: ["constatada", "manual", "heredada-usuario"] },
    obraSocialConstatadaEn: { type: String, enum: ["sss", "arca"] },
    obraSocialConstatadaEl: { type: Date, default: null },
    obraSocialNoFigura: { type: Boolean, default: false },
    obraSocialSegunLiquidaciones: { type: String },
    obraSocialBloqueada: { type: Boolean, default: false },
    obraSocialAplicadaOrigen: { type: String, enum: ["panel", "script"] },
    obraSocialAplicadaPor: { type: Schema.Types.ObjectId, ref: "User", default: null },
    altaArcaPresentada: {
      type: new Schema(
        {
          via: { type: String, enum: ["carga_masiva", "altas_masivas", "verificacion", "externa"] },
          fecha: { type: Date },
          // `anulada`: el alta se anuló en ARCA desde WeProdu (`anulacionArcaPresentada`): ya no traba ni se vuelve a presentar sola.
          resultado: { type: String, enum: ["presentada", "indeterminado", "fallida", "presentando", "anulada"] },
          codigoNovedad: { type: String },
          nroTransaccion: { type: String },
          motivo: { type: String },
          logId: { type: Schema.Types.ObjectId, ref: "ArcaAltasLog" },
          tanda: { type: Number },
          cat: { type: String },
          porConsulta: { type: Boolean },
          intentos: { type: Number },
          primerIntentoEl: { type: Date },
          registro: { type: String },
          // ARCA no mostró la relación: el alta volvió al trámite (09/12/2026, `arca/vueltaAlTramite.ts`).
          sinConstancia: { type: Boolean },
          devueltaAlTramiteEl: { type: Date },
        },
        { _id: false },
      ),
      default: undefined,
    },
    enviosArca: { type: Number },
    // Las operaciones de Modificaciones y Bajas: ver `IContract.bajaArcaPresentada` y hermanas.
    bajaArcaPresentada: { type: operacionArcaSchema, default: undefined },
    modificacionArcaPresentada: { type: operacionArcaSchema, default: undefined },
    anulacionArcaPresentada: { type: operacionArcaSchema, default: undefined },
    // La última verificación en ARCA de un alta trabada por «ARCA ya tiene un alta de ese día»: ver `IContract.verificacionArca`.
    verificacionArca: {
      type: new Schema(
        {
          el: { type: Date },
          resultado: { type: String, enum: ["presentada", "revision_manual", "sin_alta"] },
          motivo: { type: String },
          relacion: { type: new Schema({ inicio: String, fin: String, baja: String, modalidad: String }, { _id: false }), default: undefined },
          origen: { type: String, enum: ["consulta", "sync"] },
          esperado: { type: new Schema({ inicio: String, fin: String, modalidad: String }, { _id: false }), default: undefined },
          encontradas: { type: [new Schema({ inicio: String, fin: String, modalidad: String }, { _id: false })], default: undefined },
          automatica: { type: Boolean },
          usuarioId: { type: Schema.Types.ObjectId, ref: "User" },
          auditoriaId: { type: Schema.Types.ObjectId, ref: "ArcaVerificacionAlta" },
        },
        { _id: false },
      ),
      default: undefined,
    },
    altaDocumentoUrl: { type: String },
    altaDocumentoNombre: { type: String },
    altaConstancia: { type: new Schema({ clave: String, nroTramite: String, validadaEl: Date, vaAFirma: Boolean, archivadaEn: String, enviadaComo: String, origen: { type: String, enum: ["automatica", "descarga", "subida"] }, porUsuarioId: { type: Schema.Types.ObjectId, ref: "User" }, tipo: { type: String, enum: ["alta", "baja"] }, dropboxId: String }, { _id: false }) },
    altaEnviadaAFirmarEl: { type: Date },
    constanciaVigenciaDesde: { type: String },
    constanciaVigenciaHasta: { type: String },
    constanciaVerificador: { type: String },
    constanciaCargadaAt: { type: Date },
    constanciaAfipEstado: { type: String, enum: ["activo", "inactivo", "desconocido"] },
    constanciaAfipConsultadaAt: { type: Date },
    constanciaAfipRaw: { type: Schema.Types.Mixed },
    constanciaAfipCuits: { type: [new Schema({ cuit: String, tipo: { type: String, enum: ["personal", "tercero"] }, titular: String, estado: { type: String, enum: ["activo", "inactivo", "desconocido"] }, denominacion: String, consultadaAt: Date }, { _id: false })], default: undefined },
    constanciaAfipDropboxSubidaAt: { type: Date },
    constanciaAfipDropboxPath: { type: String },
    firmaContratoUrl: { type: String },
    firmaContratoNombre: { type: String },
    firmaReleases: [
      {
        _id: false,
        releaseId: { type: String },
        nombre: { type: String },
        url: { type: String },
      },
    ],
    firmaEmpresaContratoId: { type: Schema.Types.ObjectId, ref: "Company" },
    firmaEmpresaReleaseId: { type: Schema.Types.ObjectId, ref: "Company" },
    firmaGeneradoAt: { type: Date },
    firmaReleasesGeneradoAt: { type: Date },
    firmaEnviadaAt: { type: Date },
    circuitoReparado: { type: Schema.Types.Mixed, default: undefined },
    cierreSinFirma: { type: Schema.Types.Mixed, default: undefined },
    reciboDesvinculado: { type: Schema.Types.Mixed, default: undefined },
    contenidoCustomContrato: { type: String, default: null, maxlength: 200000 },
    contenidoCustomReleases: [
      {
        _id: false,
        releaseId: { type: String },
        content: { type: String, maxlength: 200000 },
      },
    ],
    contenidoCustomEditadoPor: { type: Schema.Types.ObjectId, ref: "User" },
    contenidoCustomEditadoEl: { type: Date },
    solicitudId: { type: Schema.Types.ObjectId, ref: "User" },
    origen: { type: String, enum: ["agregar_miembro"] },
    contratoPadreKey: { type: Schema.Types.ObjectId },
    origenContrato: {
      type: new Schema({ nombre_proyecto: { type: String }, proyecto_id: { type: Number }, fecha_alta_contrato: { type: String } }, { _id: false }),
      default: undefined,
    },
    creadoDesdeArca: {
      type: new Schema({ el: Date, empleadoraCuit: String, inicio: String, fin: String, base: { type: new Schema({ userProjectId: String, posicion: Number }, { _id: false }) }, historico: Boolean }, { _id: false }),
      default: undefined,
    },
    areaShiftAssignments: [
      {
        areaId: { type: Schema.Types.ObjectId, ref: "Area" },
        shiftIds: [{ type: Schema.Types.ObjectId, ref: "Shift" }],
        sedeId: { type: Number },
      },
    ],
    sinCuitValidacion: {
      documentos: [
        {
          _id: false,
          tipo: { type: String, enum: ["pasaporte", "dni_precario", "residencia_tramite", "cuil_provisorio", "otro"] },
          numero: { type: String },
          archivoUrl: { type: String },
          archivoNombre: { type: String },
          observaciones: { type: String },
          cargadoPor: { type: Schema.Types.ObjectId, ref: "User" },
          cargadoPorNombre: { type: String },
          cargadoAt: { type: Date },
        },
      ],
      validado: { type: Boolean },
      validadoPor: { type: Schema.Types.ObjectId, ref: "User" },
      validadoPorNombre: { type: String },
      validadoAt: { type: Date },
      fechaSeguimiento: { type: String },
    },
  },
  { _id: false },
); // subdocument, no need for _id usually unless we want addressable contracts

const userProjectSchema = new Schema<IUserProject>(
  {
  projectId: { type: Schema.Types.ObjectId, ref: "Project", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    externalProjectId: { type: Number, required: false },
    externalEmployeeId: { type: Number, required: false },
    nombre_proyecto: { type: String }, // User requested convenience field
    nombre_rol_frame: { type: String }, // User requested convenience field
    contracts: [contractSchema],
    areaId: { type: Schema.Types.ObjectId, ref: "Area" },
    inactivoDesde: { type: Date },
    inactivoMotivo: { type: String },
  },
  {
    timestamps: true,
    collection: "users_&_projects",
  },
);

// Index to ensure one document per project per employee (internal IDs)
userProjectSchema.index({ projectId: 1, userId: 1 }, { unique: true });
// Ese arranca por `projectId`: no sirve para «los proyectos de esta persona» (perfil, móvil).
userProjectSchema.index({ userId: 1 });

/*
  QUE NINGÚN CONTRATO PIERDA SU CLAVE (etapa 2). Hay ~30 lugares que reemplazan un contrato entero
  (asignar un objeto nuevo en una posición del array), y para Mongoose el reemplazo es un subdocumento nuevo, sin la clave del que
  estaba. En vez de confiar en que cada uno la arrastre —y en que el próximo que se escriba también—, el
  modelo anota al cargar qué clave tenía cada posición y, antes de guardar, la devuelve al que quedó en
  ese lugar (`clavesAPoner`). En `validate` y no en `save`: corre igual en los dos, y se puede probar sin base.
*/
userProjectSchema.post("init", function (this: any) {
  this.$locals.clavesAlCargar = (this.contracts || []).map((c: any) => (c?.contratoKey ? String(c.contratoKey) : null));
});
userProjectSchema.pre("validate", function (this: any) {
  const contratos: any[] = this.contracts || [];
  const decisiones = clavesAPoner(
    this.$locals?.clavesAlCargar,
    contratos.map((c: any) => ({ clave: c?.contratoKey ? String(c.contratoKey) : null, nuevo: !!c?.isNew })),
  );
  decisiones.forEach((d, i) => {
    if (d) contratos[i].contratoKey = new Types.ObjectId(d.clave);
  });
  /*
    UNA LÁPIDA NO SE VUELVE A ESCRIBIR (etapa 2b). Hay endpoints que escriben por posición sin pasar por
    `resolverIndiceContrato` (firma digital, AFIP, transiciones de estado…): si uno apunta a la posición
    de un contrato anulado, le copiaría datos encima y lo resucitaría a medias. Mejor un error que eso.
  */
  contratos.forEach((c: any, i: number) => {
    if (c?.estadoContrato !== "ANULADO") return;
    const campos = camposDeContratoEnLapida(typeof c.toObject === "function" ? c.toObject() : c);
    if (campos.length) throw new Error(`El contrato de la posición ${i} está anulado: no se puede escribir (${campos.slice(0, 5).join(", ")}).`);
  });
});
// Después de guardar, lo guardado es el nuevo punto de partida (un segundo `save` del mismo documento).
userProjectSchema.post("save", function (this: any) {
  this.$locals.clavesAlCargar = (this.$locals.contratosSubdocumentos ?? this.contracts ?? []).map((c: any) => (c?.contratoKey ? String(c.contratoKey) : null));
});

/*
  EL PAR DE FRAME (proyecto, empleado) ES ÚNICO SÓLO CUANDO LOS DOS EXISTEN.

  Era `{ unique: true, sparse: true }`, y en un índice COMPUESTO `sparse` no hace lo que parece: el
  documento se indexa igual si tiene cualquiera de los dos campos. Una persona que entra por una
  solicitud no tiene legajo en FRAME (`externalEmployeeId` null) pero el proyecto sí (705): quedaba
  indexada como (705, null), y la segunda persona sin legajo en ese proyecto chocaba con la primera
  —E11000 al guardar el contrato—. Pasaba lo mismo con el (0, 0) que usa el alta por solicitud.

  Con el filtro parcial, sólo cuentan los pares reales (> 0). Otro NOMBRE a propósito: Mongoose crea
  éste solo al arrancar, pero no borra el viejo; hasta que lo borre `scripts/indiceUserProjectFrame.ts`
  el error sigue.
*/
export const INDICE_PAR_FRAME = "frame_proyecto_empleado_unico";
userProjectSchema.index(
  { externalProjectId: 1, externalEmployeeId: 1 },
  { unique: true, name: INDICE_PAR_FRAME, partialFilterExpression: { externalProjectId: { $gt: 0 }, externalEmployeeId: { $gt: 0 } } },
);

// Auditoría de contratos (etapa 3): cada escritura de `contracts[]` queda registrada por `contratoKey`.
instalarAuditoriaDeContratos(userProjectSchema);
// D3: las escrituras van sólo a la colección `contratos` (ver `services/contratosAlDia.ts`).
instalarContratosAlDia(userProjectSchema);
// D3, paso 5: al leer un vínculo, sus contratos vienen de la colección `contratos` (ver `services/contratosEnLaCarga.ts`).
instalarContratosEnLaCarga(userProjectSchema);
// Estado del contrato (etapa 3): se calcula al guardar si falta o si cambiaron sus fechas o su tipo.
instalarEstadoAlGuardar(userProjectSchema);
// Vínculos inactivos (D3, paso 4): las lecturas que enumeran vínculos ven sólo los activos (ver `services/vinculosInactivos.ts`).
instalarVinculosInactivos(userProjectSchema);

const UserProject = model<IUserProject>("UserProject", userProjectSchema);

export default UserProject;
