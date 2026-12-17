import mongoose, { Schema, Document, Model } from "mongoose";

/**
 * Contrato: el tipo de contrato real (Jornada, Plazo fijo 5x7, Tiempo Indeterminado, ...), con su
 * configuración de jornadas/multiplicador/vigencia. Es la unidad que se elige en el wizard de
 * Agregar/Configurar miembro.
 *
 * Distinto de `ContratoFrame` (la Plantilla): la Plantilla es el documento PDF en sí (contenido +
 * membrete) y apunta a un Contrato vía `contratoId`. Un Contrato puede tener varias Plantillas
 * (por ejemplo variantes con/sin membrete, o por empresa); el wizard resuelve cuál usar.
 */
export interface ITipoContrato extends Document {
  name: string;
  data: {
    /**
     * DESCRIPCIÓN (27/10/2026): en qué casos se usa este tipo de contrato. Un ayudamemoria para quien
     * lo elige al dar de alta a alguien; se muestra al lado del selector. Texto libre, opcional.
     */
    descripcion?: string;
    /**
     * IMPORTES EN 0 (27/10/2026): para quien CAMBIA un día de franco por uno de trabajo (trabaja de lunes a
     * sábado y en vez del sábado va el domingo). Ese día no se paga: todos los importes del contrato van
     * en cero y no se pueden editar.
     */
    importesEnCero?: boolean;
    /**
     * FORMAS DE PAGO (27/10/2026): las que se ofrecen al contratar con este tipo (`FormaPago._id`) y la
     * que se precarga. Sin ninguna habilitada se ofrecen todas las activas. La predeterminada siempre es
     * una de las habilitadas (ver `compartido/formasPago.ts`).
     */
    formasPagoIds?: mongoose.Types.ObjectId[];
    formaPagoDefaultId?: mongoose.Types.ObjectId | null;
    cantidadJornadas: number;
    multiplicadorDiario: number;
    esTiempoIndeterminado: boolean;
    /**
     * CÓMO SE ELIGEN LAS FECHAS DE ESTE TIPO DE CONTRATO.
     *
     *   periodo  desde y hasta, y la persona trabaja los días de la semana que se marquen adentro.
     *            Es lo de siempre y el valor por defecto.
     *   dias     se pintan los días uno por uno en un calendario, como en Vacaciones. Cada día
     *            marcado es UNA jornada: sirve para lo que se contrata por día suelto —una cobertura,
     *            tres días de rodaje salteados— donde un período miente sobre lo que se trabaja.
     *
     * Es del TIPO DE CONTRATO y no de cada solicitud: cómo se contrata un «Jornada» no lo decide
     * quien carga el alta.
     */
    modoFechas?: "periodo" | "dias";
    /**
     * Límites de la jornada de este tipo de contrato (un «6x6»: 6 días por semana, 6 horas por jornada).
     * Opcionales: `null` = sin límite. Son la base para acotar la solicitud de contratación.
     */
    horasPorJornada?: number | null;
    diasPorSemana?: number | null;
    /** «Se envía a firmar el contrato»: el PDF del contrato de este tipo va a firma (Dropbox Sign). */
    requiereFirma: boolean;
    /**
     * «Se envía a firmar el release». Además del tipo de release (que tiene su propio «Se envía a
     * firmar»): el release va a firma sólo si lo piden los dos. Sin el campo (tipos de antes) = sí.
     */
    requiereFirmaRelease?: boolean;
    /**
     * «Se envía a firmar el alta de ARCA»: sólo cuenta si el estado impositivo del tipo es de alta
     * temprana (Pedido de ARCA). El documento del alta ya cargado se suma al envío. Sin el campo = sí.
     */
    requiereFirmaAlta?: boolean;
    /**
     * «Valida el CUIT en ARCA antes de Contratos»: sólo cuenta si el estado impositivo del tipo es de
     * constancia de CUIT (Servicios). Apagado, el contrato que no firma nada nace en Contratos sin pasar
     * por el Paso 2 (ver `compartido/estadosFirma.ts`). Sin el campo = sí.
     */
    validaCuit?: boolean;
    /**
     * «Es franco trabajado» (16/12/2026): un contrato de este tipo dice que ese día la persona trabaja su franco
     * (p. ej. «Servicios Franco» para los rotativos, donde no se sabe de antemano qué día es franco). Si figura
     * presente en el parte, genera un compensatorio por franco (ver `compartido/compensatorios/generacion.ts`).
     */
    esFrancoTrabajado?: boolean;
    /**
     * «Se suma a un contrato vigente» (16/12/2026): no es una relación nueva sino un agregado al contrato que la
     * persona ya tiene en el proyecto (p. ej. el franco trabajado de un Plazo fijo), y se liquida con él. No se
     * firma nada, no genera alta en ARCA ni pasa por la regla «sólo Servicios»: nace en Contratos, vinculado al
     * vigente (`contratoPadreKey`), y sin uno vigente no se puede crear. Ver `services/contratoAgregado.ts`.
     */
    seSumaAVigente?: boolean;
    /**
     * Códigos AFIP para la generación del TXT de Alta masiva. Son específicos del convenio/modalidad,
     * por eso se cargan por Tipo de Contrato. Se guardan como string para conservar ceros a la izquierda.
     */
    afipModalidadContrato?: string; // pos. 17-19 (3 díg.)
    afipTipoServicio?: string; // pos. 107-109 (3 díg.)
    /**
     * @deprecated NO se usa más para generar el TXT y ya no se edita desde el ABM.
     *
     * La actividad (pos. 79-84) es la del DOMICILIO de desempeño, no la del tipo de contrato: en el
     * padrón de ARCA cuelga de cada sucursal de cada CUIT. Mientras vivió acá, dos personas del mismo
     * tipo de contrato en sedes distintas salían con la misma actividad — un alta válida para ARCA
     * pero mal declarada, y sin ningún control que lo frenara. Ahora sale de la sucursal elegida en
     * el contrato: `companies.sucursalIds` → `ArcaSucursal.actividades[]` (con una sola actividad el
     * contrato la hereda; con varias, elige cuál declara en `contracts.actividadArca`).
     *
     * El campo se conserva para no perder lo ya cargado; se puede borrar en una limpieza posterior.
     */
    afipActividad?: string;
    afipModalidadLiquidacion?: string; // pos. 73 (1 díg.) — 1 = mensual, etc.
    /**
     * Si este tipo de contrato genera alta temprana ante ARCA.
     *
     * VACÍO NO ES LO MISMO QUE «NO CORRESPONDE», Y HOY SE VEN IGUAL. «Servicios» es una locación de
     * servicios: no es relación laboral, no lleva modalidad de contrato y no se declara. Sin este
     * campo queda con los tres códigos en blanco, indistinguible de un tipo al que le falta
     * cargarlos — así que figura como incompleto para siempre y alguien, tarde o temprano, va a
     * «completarlo» declarando ante el organismo una relación que no existe.
     *
     * `true` por defecto: la enorme mayoría de los tipos sí generan alta, y un default en `false`
     * haría desaparecer de la pestaña de altas a cualquier tipo nuevo sin que nadie lo note.
     */
    generaAlta?: boolean;
  };
  isActive: boolean;
  /**
   * DEL SISTEMA: «Contrato custom» / «Release custom» (y sus tipos). Los crea el server solo (ver
   * `services/plantillasCustomSistema.ts`) y no se pueden eliminar.
   */
  delSistema?: boolean;
  /** Orden manual (Configuración → Contratos → Ordenar). Es el orden en que se ofrecen en todos los selectores. */
  orden?: number;
  createdAt: Date;
  updatedAt: Date;
}

const tipoContratoSchema = new Schema<ITipoContrato>(
  {
    // `unique` evita duplicados aunque dos requests concurrentes disparen el backfill al mismo
    // tiempo (ver `ensureContratosBackfilled` en routes/contratos.ts).
    name: { type: String, required: true, unique: true },
    data: {
      descripcion: { type: String, default: "" },
      importesEnCero: { type: Boolean, default: false },
      formasPagoIds: { type: [Schema.Types.ObjectId], ref: "FormaPago", default: [] },
      formaPagoDefaultId: { type: Schema.Types.ObjectId, ref: "FormaPago", default: null },
      cantidadJornadas: { type: Number, default: 0 },
      multiplicadorDiario: { type: Number, default: 0 },
      esTiempoIndeterminado: { type: Boolean, default: false },
      modoFechas: { type: String, enum: ["periodo", "dias"], default: "periodo" },
      horasPorJornada: { type: Number, default: null },
      diasPorSemana: { type: Number, default: null },
      requiereFirma: { type: Boolean, default: true },
      requiereFirmaRelease: { type: Boolean, default: true },
      requiereFirmaAlta: { type: Boolean, default: true },
      validaCuit: { type: Boolean, default: true },
      esFrancoTrabajado: { type: Boolean, default: false },
      seSumaAVigente: { type: Boolean, default: false },
      afipModalidadContrato: { type: String },
      afipTipoServicio: { type: String },
      afipActividad: { type: String },
      afipModalidadLiquidacion: { type: String },
      generaAlta: { type: Boolean, default: true },
    },
    isActive: { type: Boolean, default: true },
    delSistema: { type: Boolean, default: false },
    // 0 = sin ordenar todavía: va después de los ordenados, por nombre (ver el GET).
    orden: { type: Number, default: 0 },
  },
  {
    timestamps: true,
    collection: "tipos_contratos",
  },
);

/*
  EL CATÁLOGO DE TIPOS DE CONTRATO (D3). Antes el modelo se llamaba `Contrato` y la colección `contratos`;
  se renombraron a `TipoContrato` y `tipos_contratos` con los mismos `_id` (ver
  `herramientas-bd/migrar-tipos-contratos.mts`), para dejar libre el nombre `contratos` para los contratos
  de las personas. Las referencias a un tipo (`contrato_id`, `contratoId`) guardan el mismo `_id`.
*/
export const TipoContrato: Model<ITipoContrato> = mongoose.model<ITipoContrato>("TipoContrato", tipoContratoSchema);
