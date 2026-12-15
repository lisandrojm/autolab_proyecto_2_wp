import { Types } from "mongoose";
import UserProject from "../models/UserProject.js";
import { Contrato } from "../models/Contrato.js";
import { conContratos } from "./contratosDeVinculos.js";

/** Lo que la tabla de contratos desalineados lee de cada contrato. */
const CAMPOS_DE_LA_TABLA = [
  "valoracion_id",
  "nombre_valoracion",
  "valoracionOverride",
  "nombre_categoria_sat",
  "nombre_rol_frame",
  "rol_frame_id",
  "valoracion_regla_id",
  "fecha_alta_contrato",
  "fecha_baja_contrato",
  "estadoContrato",
];

/**
 * LOS VÍNCULOS DEL PROYECTO QUE PUEDEN TENER UN CONTRATO DESALINEADO (`GET /projects/:projectId/contratos-desalineados`),
 * con TODOS sus contratos (en el orden del array, con los campos de la tabla): la ruta los recorre por
 * posición y hace el filtro fino, contrato por contrato.
 *
 * Un vínculo entra si tiene un contrato de OTRA valoración que la del proyecto, o uno que nació con una
 * excepción por rol (`valoracion_regla_id`), que puede estar desalineado aunque coincida con la del
 * proyecto. Los contratos salen de la colección `contratos` (D3) y el filtro es por contrato, sin los
 * anulados.
 *
 * Sobre el array, la condición de la excepción era `"contracts.valoracion_regla_id": { $ne: null }`, que
 * en un array pide que NINGÚN contrato la tenga vacía: un vínculo con un contrato con excepción y otro
 * sin ella quedaba afuera, aunque el de la excepción estuviera desalineado.
 */
export async function vinculosConContratosDesalineables(projectId: string | Types.ObjectId, delProyecto: string): Promise<any[]> {
  const vinculos: any[] = await UserProject.find({ projectId: new Types.ObjectId(String(projectId)) })
    .select("userId")
    .lean();
  if (!vinculos.length) return [];
  const conAlguno = new Set(
    (
      await Contrato.distinct("userProjectId", {
        userProjectId: { $in: vinculos.map((v) => v._id) },
        estadoContrato: { $ne: "ANULADO" },
        $or: [{ valoracion_id: delProyecto ? { $nin: [null, new Types.ObjectId(delProyecto)] } : { $ne: null } }, { valoracion_regla_id: { $ne: null } }],
      })
    ).map(String),
  );
  return conContratos(
    vinculos.filter((v) => conAlguno.has(String(v._id))),
    CAMPOS_DE_LA_TABLA,
  );
}
