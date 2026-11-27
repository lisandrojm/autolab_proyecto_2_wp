import mongoose, { Schema, Document, Model } from "mongoose";

interface ICategoriaSat {
  /**
   * La VALORACIÓN de esta categoría DENTRO DE ESTA FUNCIÓN (Plata, Oro…).
   *
   * Vive en la asociación y no en el catálogo `categorias` porque el mismo código de ARCA puede ser
   * Oro en una función y Plata en otra: lo que cambia es lo que la productora paga por ese puesto,
   * no la categoría del convenio.
   *
   * OPCIONAL: ausente = «sin valorar», y el filtro de contratación no se aplica (modo permisivo).
   * Es lo que permite desplegar esto sin frenar la contratación mientras se cargan las valoraciones.
   */
  valoracionId?: mongoose.Types.ObjectId | null;
  /**
   * TODAS las valoraciones de esta categoría en esta función: una categoría puede valer para más de un
   * nivel (Oro y Plata a la vez). `valoracionId` es siempre la primera de esta lista, por compatibilidad
   * con lo que lee un solo valor. Leer con `compartido/valoracionesDeCategoria`.
   */
  valoracionIds?: mongoose.Types.ObjectId[];
  id: number;
  numeroCategoria: number;
  sueldoBruto: number;
  sueldoBrutoLetras: string;
  neto: number;
  sueldoNetoLetras: string;
  fechaActualizacion: string | Date;
  codigoAfip: number;
  presentismo: number;
  sueldoBasico: number;
  sueldoAdicional: number;
  nombre: string;
}

export interface IRoleFrame extends Document {
  externalId: string;
  data: {
    rol: {
      id: number;
      nombre: string;
    };
    categoriasSat: ICategoriaSat[];
    /**
     * PUESTO DESEMPEÑADO de ARCA (4 díg.) de esta función: el registro de 85 de Altas Masivas lo exige.
     * Es el primer escalón de la resolución (función → categoría → empresa → instalación, ver
     * `compartido/puestosDesempenados.ts`). Código del catálogo `arca-puestos-desempenados`. Opcional.
     */
    puestoDesempenado?: string;
  };
  name: string;
  createdAt: Date;
  updatedAt: Date;
}

const roleFrameSchema = new Schema<IRoleFrame>(
  {
    externalId: { type: String, required: true },
    data: {
      puestoDesempenado: { type: String, default: "" },
      rol: {
        id: { type: Number },
        nombre: { type: String },
      },
      categoriasSat: [
        {
          valoracionId: { type: Schema.Types.ObjectId, ref: "Valoracion", default: null },
          valoracionIds: [{ type: Schema.Types.ObjectId, ref: "Valoracion" }],
          id: { type: Number },
          numeroCategoria: { type: Number },
          sueldoBruto: { type: Number },
          sueldoBrutoLetras: { type: String },
          neto: { type: Number },
          sueldoNetoLetras: { type: String },
          fechaActualizacion: { type: Schema.Types.Mixed },
          codigoAfip: { type: Number },
          presentismo: { type: Number },
          sueldoBasico: { type: Number },
          sueldoAdicional: { type: Number },
          nombre: { type: String },
        },
      ],
    },
    name: { type: String, required: true },
  },
  {
    timestamps: true,
  },
);

roleFrameSchema.index({ externalId: 1 }, { unique: true, name: "externalId_unico" });
// Contratos por vencer y el alta lo buscan por el id de FRAME del rol.
roleFrameSchema.index({ "data.rol.id": 1 });

export const RoleFrame: Model<IRoleFrame> = mongoose.model<IRoleFrame>("RoleFrame", roleFrameSchema, "roles_frame");
