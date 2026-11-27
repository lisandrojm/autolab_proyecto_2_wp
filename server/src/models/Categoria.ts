import mongoose, { Schema, Document, Model } from "mongoose";

/**
 * Categoría profesional de un Convenio Colectivo (pos. 101-106 del TXT de alta de ARCA).
 *
 * Reemplaza a `CategoriaSat`, cuyo nombre describía un caso particular como si fuera la regla: esa
 * tabla era, literalmente, las 106 categorías del convenio **0634/11 — SAT (Televisión)**. De ahí el
 * "SAT". Los demás convenios tienen las suyas, con códigos de otros rangos (0131/75 tiene 219,
 * 0322/75 tiene 4, etc.), y no había dónde cargarlas.
 *
 * La jerarquía es:
 *
 *   Convenio (catálogo `convenios`)
 *     └── ConvenioGrupo   ← acá vive la ESCALA SALARIAL
 *           └── Categoria ← acá solo el código de ARCA y el nombre
 *
 * La categoría PUEDE llevar sueldo propio: en los convenios donde ARCA no publica grupos (actores) no
 * hay de dónde heredarlo. Con grupo, la escala vive en el grupo. Ver `escalaDeCategoria`.
 */
export interface ICategoria extends Document {
  /** Código del CCT al que pertenece, formato ARCA ("0634/11"). Redundante con el grupo, pero
   *  explícito a propósito: no se depende de que el código de categoría sea único entre convenios
   *  (lo es en los 5 convenios relevados, pero eso no está garantizado en general).
   *
   *  OBLIGATORIO: una categoría sin convenio no es un dato válido en ARCA — el combo `l_CatCCT` no
   *  tiene un nivel "sin convenio", siempre viene filtrado por CCT. Las que quedaron así ("Actor",
   *  "Musico") son datos rotos heredados de FRAME, no un caso legítimo con el que se pueda convivir. */
  convenio: string;
  /**
   * Grupo salarial al que pertenece. OPCIONAL: ARCA no publica grupo en todos los convenios.
   *
   * El nomenclador nombra las categorías de TRES formas y solo una tiene grupo:
   *
   *   A · la categoría trae el grupo      0634/11   «035283 - DIRECTOR DE PROGRAMAS - GRUPO 1»
   *   B · no hay grupo en ningún lado     0322/75   «032564 - TIRA»
   *   C · la categoría ES el grupo        0131/75   «036371 - GRUPO SALARIAL 1»
   *
   * Exigirlo fue lo que obligó a inventar grupos donde ARCA no los publica: en los convenios de
   * actores se creó un grupo por categoría, y en 0131/75 el prefijo «1ª CATEGORIA» —que es la
   * categoría de la emisora, no una escala— se tomó como grupo. Quedaron 73 grupos donde hay 12.
   */
  grupoId?: mongoose.Types.ObjectId | null;
  /**
   * Escala propia de ESTA categoría, para los convenios sin grupo (modelo B).
   *
   * Cuando hay grupo la escala vive ahí y estos quedan en 0: varias categorías comparten la misma
   * paritaria y duplicarla por categoría es garantizar que se desincronicen en la próxima
   * actualización. La regla de cuál gana está en UN solo lugar: `escalaDeCategoria`.
   */
  sueldoBasico?: number;
  sueldoAdicional?: number;
  presentismo?: number;
  sueldoBruto?: number;
  sueldoBrutoLetras?: string;
  neto?: number;
  sueldoNetoLetras?: string;
  /** Fecha de VIGENCIA de la paritaria, no de carga. */
  /**
   * DESDE CUÁNDO RIGE esta escala. No es la fecha en que se la cargó.
   *
   * Se usaba como fecha de carga y eso la volvía inútil para lo único que importa: saber si el
   * importe está al día. La MISMA escala de 0634/11, con los mismos números, figuraba al 27/08 en
   * FRAME y al 06/07 en WeProdu — dos fechas distintas para un acuerdo que tiene una sola vigencia,
   * y ninguna de las dos era la del acuerdo.
   */
  fechaActualizacion?: Date | string;
  /**
   * Hasta cuándo rige. Vacío = la paritaria no declaró vencimiento.
   *
   * Las de actores siempre lo declaran —«julio–agosto 2026»— y son las que más rápido se vencen.
   * Con este campo, una escala vencida se puede AVISAR en pantalla; sin él, un importe viejo se ve
   * igual que uno vigente, que es peor que no tener ninguno.
   */
  vigenciaHasta?: Date | string;
  /**
   * Código de categoría de ARCA, SIEMPRE con 6 dígitos y ceros a la izquierda ("035283", no "35283").
   * Se guarda canónico —como lo escribe ARCA— para que comparar contra un export del organismo sea
   * directo. El TXT lo usa tal cual.
   *
   * OBLIGATORIO y validado: "0" y "" no son códigos, son la marca de una fila que FRAME inventó.
   * Un contrato con una categoría así no puede generar el alta (`categoriaProf` queda vacío y
   * `buildAltaRecord` devuelve null), así que dejar entrar el dato solo posterga el error.
   */
  codigoArca: string;
  /**
   * Código de PUESTO DESEMPEÑADO de ARCA (4 dígitos, tabla `arca-puestos-desempenados`).
   *
   * Solo lo informa el registro de 85 (Altas Masivas); el de 130 lo deja en blanco. Vive en la
   * categoría porque cada categoría de un CCT ES un puesto. Vacío = cae al default de la empleadora
   * y después al de la instalación.
   */
  puestoDesempenado?: string;
  /**
   * Alguien revisó que el NOMBRE propio corresponde al código aunque no se parezca a la descripción de
   * ARCA (estado `nombre_distinto`), y lo confirmó. Vale solo para esa descripción: si ARCA la cambia,
   * la confirmación cae sola (ver `estadoCategoria` en `compartido/catalogoArca.ts`).
   */
  confirmacionNombre?: { descripcionArca: string; por?: any; el?: Date } | null;
  /** Nombre de la categoría, sin el sufijo "- GRUPO N" que ARCA le agrega en la descripción. */
  nombre: string;
  /** Descripción completa tal como viene de ARCA, para poder cotejar contra el organismo. */
  descripcionArca?: string;
  /** `data.id` de la tabla vieja `categorias-sat`, para no romper las FK existentes (ver migración). */
  legacyId?: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const categoriaSchema = new Schema<ICategoria>(
  {
    // `required` + validadores: la regla vive acá y no solo en la ruta, así ningún camino de
    // escritura (ABM, carga masiva, script) puede dejar una categoría a medio cargar. Los documentos
    // que YA están mal (Actor / Musico) se siguen leyendo —Mongoose no valida al leer—, pero no se
    // pueden volver a guardar sin completarlos, que es exactamente lo que se busca.
    convenio: { type: String, required: [true, "La categoría tiene que pertenecer a un convenio"], trim: true },
    grupoId: { type: Schema.Types.ObjectId, ref: "ConvenioGrupo", default: null },
    sueldoBasico: { type: Number, default: 0 },
    sueldoAdicional: { type: Number, default: 0 },
    presentismo: { type: Number, default: 0 },
    sueldoBruto: { type: Number, default: 0 },
    sueldoBrutoLetras: { type: String, default: "" },
    neto: { type: Number, default: 0 },
    sueldoNetoLetras: { type: String, default: "" },
    fechaActualizacion: { type: Date },
    vigenciaHasta: { type: Date },
    codigoArca: {
      type: String,
      required: [true, "La categoría tiene que tener su código de ARCA"],
      // 6 dígitos exactos y no todo ceros: "0" y "000000" son la ausencia de código disfrazada.
      validate: { validator: (v: string) => /^\d{6}$/.test(v) && v !== "000000", message: (p: any) => `"${p.value}" no es un código de ARCA: son 6 dígitos, con ceros a la izquierda (ej. "035283")` },
    },
    puestoDesempenado: {
      type: String,
      default: "",
      validate: { validator: (v: string) => !v || /^\d{4}$/.test(v), message: (p: any) => `"${p.value}" no es un código de puesto desempeñado: son 4 dígitos (ej. "2455")` },
    },
    confirmacionNombre: { type: new Schema({ descripcionArca: String, por: { type: Schema.Types.ObjectId, ref: "User" }, el: Date }, { _id: false }), default: null },
    nombre: { type: String, required: true, trim: true },
    descripcionArca: { type: String, default: "" },
    legacyId: { type: Number },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: "categorias" }
);

/*
  EL CÓDIGO IDENTIFICA A LA CATEGORÍA DENTRO DE SU CONVENIO, y ahora la base lo garantiza.

  Era un índice común: nada impedía dos categorías activas con el mismo código, y así fue como 41
  categorías del 0634/11 terminaron con el código de otra. Único y PARCIAL: solo entre las activas con
  código —las dos heredadas rotas sin convenio ni código (Actor, Musico) y las dadas de baja no
  cuentan—. Lo crea `scripts/crearIndiceUnicoCategorias.ts`, que antes verifica que no haya duplicados.
*/
categoriaSchema.index({ convenio: 1, codigoArca: 1 }, { unique: true, name: "convenio_codigoArca_unico", partialFilterExpression: { isActive: true, codigoArca: { $gt: "" } } });
// Los contratos siguen apuntando por el id numérico viejo mientras dure la convivencia.
// `legacyId` es la FK numérica de `contracts.categoria_sat_id` y se asigna con máximo + 1 (`proximoLegacyId`).
categoriaSchema.index({ legacyId: 1 }, { unique: true, name: "legacyId_unico", partialFilterExpression: { legacyId: { $type: "number" } } });

export const Categoria: Model<ICategoria> = mongoose.model<ICategoria>("Categoria", categoriaSchema);
