import mongoose, { Schema, Document, Model, Types } from "mongoose";

/**
 * ContratoFrame = la Plantilla: el documento PDF (contenido + membrete) de un Contrato.
 * `contratoId` apunta al Contrato (colección `tipos_contratos`) que define el tipo real (jornadas,
 * multiplicador, tiempo indeterminado). Los campos de `data` se mantienen sincronizados con los
 * del Contrato elegido (se copian al guardar) para que el resto del código, que ya lee
 * `data.cantidadJornadas` / `data.esTiempoIndeterminado` de la Plantilla, siga funcionando igual.
 */
export interface IContratoFrame extends Document {
  externalId: string;
  name: string;
  /** Contenido del contrato redactado en la plataforma (HTML del editor, con variables `{{variable}}`). */
  content: string;
  /**
   * LOS TIPOS DE CONTRATO QUE USAN ESTA PLANTILLA. Una plantilla puede servir a varios («Plazo fijo
   * 5x7» y «Plazo fijo 6x6» con el mismo texto). Para saber si una plantilla es de un tipo se pregunta
   * por esta lista (ver `contratosDePlantilla` en el front).
   */
  contratoIds?: Types.ObjectId[];
  /**
   * El PRINCIPAL: siempre el primero de `contratoIds`. Se mantiene para todo lo que lee uno solo (el
   * `populate` que trae `requiereFirma`, la copia de `data`, el backfill, los scripts). Mismo patrón
   * que `sedeId` / `sedeIds` del proyecto.
   */
  contratoId?: Types.ObjectId;
  data: {
    id: number;
    nombre: string;
    cantidadJornadas: number;
    multiplicadorDiario: number;
    esTiempoIndeterminado: boolean;
  };
  /** Si el contrato lleva membrete (logo + encabezado de empresa) y firma al generar el PDF. */
  usaMembrete: boolean;
  /** Contrato activo/inactivo (para habilitarlo o no en el catálogo). */
  isActive: boolean;
  /**
   * PLANTILLA CUSTOM: el cuerpo se escribe al generar el documento (Firma digital) y vive en el trámite
   * (`UserProject.contracts[i].contenidoCustom…`). `content` guarda sólo el placeholder. Ver
   * `compartido/textoCustom.ts`.
   */
  esCustom: boolean;
  /**
   * DEL SISTEMA: «Contrato custom» / «Release custom» (y sus tipos). Los crea el server solo (ver
   * `services/plantillasCustomSistema.ts`) y no se pueden eliminar.
   */
  delSistema?: boolean;
  /** Sube con cada cambio de contenido: la posición de la firma guardada con cada documento dice con qué versión se generó. */
  versionContenido?: number;
  createdAt: Date;
  updatedAt: Date;
}

const contratoFrameSchema = new Schema<IContratoFrame>(
  {
    externalId: { type: String },
    name: { type: String, required: true },
    content: {
      type: String,
      default: "",
      maxlength: 200000,
    },
    contratoIds: { type: [{ type: Schema.Types.ObjectId, ref: "TipoContrato" }], default: undefined },
    contratoId: { type: Schema.Types.ObjectId, ref: "TipoContrato" },
    data: {
      id: { type: Number },
      nombre: { type: String },
      cantidadJornadas: { type: Number },
      multiplicadorDiario: { type: Number },
      esTiempoIndeterminado: { type: Boolean, default: false },
    },
    usaMembrete: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    esCustom: { type: Boolean, default: false },
    delSistema: { type: Boolean, default: false },
    versionContenido: { type: Number, default: 1 },
  },
  {
    timestamps: true,
    collection: "contratos-frame",
  }
);

/** Cada cambio de contenido sube la versión (la posición de la firma guardada con cada documento dice con cuál se generó). */
contratoFrameSchema.pre("save", function (this: any) {
  if (!this.isNew && this.isModified("content")) this.versionContenido = (Number(this.versionContenido) || 1) + 1;
});

export const ContratoFrame: Model<IContratoFrame> = mongoose.model<IContratoFrame>("ContratoFrame", contratoFrameSchema);
