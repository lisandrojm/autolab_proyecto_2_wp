import { Types } from "mongoose";
import { Project } from "../models/Project.js";

/**
 * QUÉ VE UN «RESPONSABLE DE PROYECTO».
 *
 * La regla general de la plataforma es "ves aquello a lo que estás asignado": todo lo que no sea
 * admin lleva `assignedUsers: <userId>` pegado al filtro. Con eso solo, un Responsable de Proyecto
 * abría el escritorio y no veía NADA —ni un cliente, ni un proyecto— porque nadie lo había agregado
 * a mano a esas listas, y como toda la navegación arranca eligiendo un cliente, lo de abajo quedaba
 * vacío también.
 *
 * Acá se agrega la otra fuente de acceso, la que se mantiene sola: los proyectos que la persona tiene
 * A CARGO. Ponerla como responsable de un proyecto le da acceso a ese proyecto y a su cliente;
 * sacarla se lo quita. No hay una segunda lista que alguien tenga que acordarse de actualizar.
 *
 * El responsable es una CUENTA: `Project.responsableUsuarioId` (D8, `services/responsables.ts`). Antes
 * era sólo el legajo de FRAME (`metadata.responsableId`) y había que pasar por la ficha para saber de
 * quién era; ahora se busca por el id de la cuenta que hace el pedido.
 *
 * Es SOLO para lectura. Editar o borrar un proyecto pide un vínculo o coordinarlo
 * (`proyectosEditables` en `services/vinculos.ts`): tener un proyecto a cargo explica por qué alguien
 * necesita verlo, no por qué podría eliminarlo.
 */
export interface AlcanceResponsable {
  proyectos: Types.ObjectId[];
  clientes: Types.ObjectId[];
}

const VACIO: AlcanceResponsable = { proyectos: [], clientes: [] };

export async function alcanceDeResponsable(tenantId: Types.ObjectId | string | undefined, userId: string | undefined): Promise<AlcanceResponsable> {
  if (!tenantId || !userId || !Types.ObjectId.isValid(String(userId))) return VACIO;

  const proyectos: any[] = await Project.find({ tenantId, responsableUsuarioId: new Types.ObjectId(String(userId)) }).select("_id clientId").lean();
  if (proyectos.length === 0) return VACIO;

  const clientes = [...new Set(proyectos.map((p) => (p.clientId ? String(p.clientId) : "")).filter(Boolean))].map((id) => new Types.ObjectId(id));
  return { proyectos: proyectos.map((p) => p._id as Types.ObjectId), clientes };
}
