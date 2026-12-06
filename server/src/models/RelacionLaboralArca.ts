import { Schema, model, Document, Types } from "mongoose";

/**
 * UNA RELACIÓN LABORAL TAL COMO LA TIENE ARCA (Simplificación Registral), por empleadora.
 *
 * Es la copia local del listado de «Consultas de Relaciones Laborales»: lo que ARCA sabe de cada
 * alta y cada baja de las empresas del tenant, desde 2010. Con esto se calcula la antigüedad de
 * cada persona (`AntiguedadArca`) sin ir a ARCA cada vez. Entra por dos caminos, los dos con el
 * mismo parser (`compartido/arca/relacionesLaboralesTxt.ts`): el seed desde los TXT que ya están
 * en Dropbox (`origen: "seed-dropbox"`) y la sincronización incremental que consulta ARCA por los
 * movimientos del mes (`origen: "sync"`).
 *
 * CLAVE NATURAL: (tenantId, empleadoraCuit, cuil, fechaInicio), con índice único. El TXT NO trae el
 * identificador de la relación (la C.A.T. sólo la muestra la pantalla por CUIL), así que la terna
 * persona + empresa + fecha de inicio es lo que identifica la relación en la práctica: una persona
 * no empieza dos veces el mismo día con la misma empleadora.
 *
 * LO QUE SE VIO EN LOS DATOS (182 TXT, 13.753 filas, 2010–2026, `scripts/diagRelacionesEnDropbox.ts`):
 * 28 ternas aparecen dos veces con contenido distinto, y en 26 la modalidad y el puesto son iguales;
 * lo que cambia es la FECHA DE FIN (30/04/2023 → 31/07/2023) o la retribución. Son VERSIONES de la
 * misma relación —un plazo fijo prorrogado, un sueldo actualizado—, no dos relaciones. Por eso la
 * clave no se extiende: la versión más nueva reemplaza a la anterior (`utils/versionRelacionArca.ts`
 * decide cuál es la más nueva), y `cantidadContratos` cuenta relaciones, no versiones.
 *
 * UNA BAJA NO ES UNA RELACIÓN NUEVA. Cuando ARCA informa la baja, la misma terna vuelve a aparecer en
 * el listado con FECHA DE FIN y SITUACION De BAJA cargadas: el upsert por clave natural ACTUALIZA la
 * relación que ya existía. Insertar sería duplicar la antigüedad.
 *
 * Los textos se guardan como los escribe ARCA, acentos incluidos; donde ARCA perdió un carácter queda
 * U+FFFD (ver el parser). `rawLinea` es la fila entera del TXT, para auditar contra la fuente.
 *
 * EXCLUIDA DE LA ANTIGÜEDAD (03/12/2026). Una relación mal cargada en ARCA —el caso que lo motivó: un alta
 * del 26/12/2025 tipeada como 26/12/2022, que le daba a la persona 1.099 días que no trabajó— sigue siendo
 * una relación de ARCA (el espejo no miente sobre lo que ARCA dice), pero se la puede marcar para que NO
 * cuente en `AntiguedadArca`: ni la primera alta, ni los días, ni `cantidadContratos`. Queda quién, cuándo y
 * por qué. El sync y el seed no tocan este campo (escriben sólo los campos de contenido), así que la marca
 * sobrevive a las sincronizaciones; si ARCA corrige la fecha, la terna cambia y la relación corregida nace
 * sin marca, como corresponde.
 */
export type OrigenRelacionArca = "seed-dropbox" | "sync";

export interface ExclusionDeAntiguedad {
  el: Date;
  por: Types.ObjectId | null;
  porNombre: string;
  motivo: string;
}

export interface IRelacionLaboralArca extends Document {
  tenantId: Types.ObjectId;
  /** 11 dígitos, sin guiones. */
  empleadoraCuit: string;
  /** La `Company` con ese CUIT, si existe. Informativo: la clave es el CUIT. */
  empleadoraCompanyId?: Types.ObjectId | null;
  /** 11 dígitos. */
  cuil: string;
  apellidoNombre: string;
  obraSocial: string;
  modalidadContrato: string;
  actividadLaboral: string;
  puestoDesempenado: string;
  retribucionPactada: number | null;
  modLiquidacion: string;
  trabajadorAgropecuario: boolean;
  /** Medianoche UTC del día de inicio (el TXT trae sólo la fecha). */
  fechaInicio: Date;
  /** `null` = la relación sigue abierta. */
  fechaFin: Date | null;
  situacionBaja: string;
  convenioColectivo: string;
  categoria: string;
  tipoServicio: string;
  origen: OrigenRelacionArca;
  /** Cuándo se leyó por última vez de ARCA (o del TXT) esta fila. */
  sincronizadoEl: Date;
  /**
   * EN QUÉ MESES ARCA INFORMÓ UN MOVIMIENTO DE ESTA RELACIÓN ("YYYY-MM", 06/12/2026). La sincronización consulta por
   * «fecha de ingreso de movimientos, mes determinado»: si la relación vino en la consulta de un mes, su alta (o su baja)
   * se registró en ARCA ese mes. El TXT no trae el día del registro; esto es lo más cerca que da. Se completa desde la
   * primera sincronización con este campo, para los meses que esa corrida mira (por defecto, 12 hacia atrás).
   */
  mesesIngreso?: string[];
  rawLinea: string;
  /** `null` = cuenta para la antigüedad (lo normal). Ver arriba. */
  excluidaDeAntiguedad: ExclusionDeAntiguedad | null;
  createdAt: Date;
  updatedAt: Date;
}

const relacionLaboralArcaSchema = new Schema<IRelacionLaboralArca>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    empleadoraCuit: { type: String, required: true, match: /^\d{11}$/ },
    empleadoraCompanyId: { type: Schema.Types.ObjectId, ref: "Company", default: null },
    cuil: { type: String, required: true, match: /^\d{11}$/ },
    apellidoNombre: { type: String, default: "" },
    obraSocial: { type: String, default: "" },
    modalidadContrato: { type: String, default: "" },
    actividadLaboral: { type: String, default: "" },
    puestoDesempenado: { type: String, default: "" },
    retribucionPactada: { type: Number, default: null },
    modLiquidacion: { type: String, default: "" },
    trabajadorAgropecuario: { type: Boolean, default: false },
    fechaInicio: { type: Date, required: true },
    fechaFin: { type: Date, default: null },
    situacionBaja: { type: String, default: "" },
    convenioColectivo: { type: String, default: "" },
    categoria: { type: String, default: "" },
    tipoServicio: { type: String, default: "" },
    origen: { type: String, enum: ["seed-dropbox", "sync"], required: true },
    sincronizadoEl: { type: Date, required: true },
    mesesIngreso: { type: [String], default: undefined },
    rawLinea: { type: String, default: "" },
    excluidaDeAntiguedad: {
      type: new Schema<ExclusionDeAntiguedad>(
        {
          el: { type: Date, required: true },
          por: { type: Schema.Types.ObjectId, ref: "User", default: null },
          porNombre: { type: String, default: "" },
          motivo: { type: String, required: true },
        },
        { _id: false },
      ),
      default: null,
    },
  },
  { timestamps: true, collection: "relaciones_laborales_arca" },
);

// La clave natural (ver arriba). Único: el upsert del seed y del sync escribe siempre sobre esta clave.
relacionLaboralArcaSchema.index({ tenantId: 1, empleadoraCuit: 1, cuil: 1, fechaInicio: 1 }, { unique: true });
// La antigüedad se recalcula por persona: todas las relaciones de un CUIL, de todas las empleadoras.
relacionLaboralArcaSchema.index({ tenantId: 1, cuil: 1 });

export const RelacionLaboralArca = model<IRelacionLaboralArca>("RelacionLaboralArca", relacionLaboralArcaSchema);
export default RelacionLaboralArca;
