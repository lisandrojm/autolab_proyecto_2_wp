import { Types } from "mongoose";
import { Persona } from "../models/Persona.js";
import { Usuario } from "../models/Usuario.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * EL RESPONSABLE DEL PROYECTO ES UNA CUENTA (D8, §3.3 de la propuesta)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * `projects.responsableUsuarioId` apunta a la cuenta de `usuarios` que responde por el proyecto (el
 * «Coordinador del Proyecto» del formulario). Antes se guardaba sólo `metadata.responsableId`, el
 * legajo de FRAME, y cada lector tenía que pasar por la ficha para saber de quién era.
 *
 * El formulario elige la cuenta. La importación de FRAME y los clientes anteriores todavía pueden
 * enviar el legajo; de ahí se resuelve la persona del tenant y su cuenta.
 */

export class ErrorDeResponsable extends Error {}

const SIN_CUENTA = "El coordinador elegido no tiene cuenta en este tenant. Habilitá su acceso desde Usuarios antes de asignarlo.";

const legajoValido = (legajo: unknown) => {
  const n = Number(legajo);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** La persona del tenant con ese legajo de FRAME y su cuenta, si la tiene. Sin persona única, nada. */
export async function cuentaDeLegajo(tenantId: unknown, legajo: unknown): Promise<{ personaId: Types.ObjectId | null; cuentaId: Types.ObjectId | null }> {
  const n = legajoValido(legajo);
  if (!n || !tenantId) return { personaId: null, cuentaId: null };
  const tid = new Types.ObjectId(String(tenantId));
  const personas = await Persona.find({ tenantId: tid, legajoFrame: n }).select("_id").limit(2).lean();
  if (personas.length !== 1) return { personaId: null, cuentaId: null };
  const personaId = personas[0]._id as Types.ObjectId;
  const cuenta = await Usuario.findOne({ tenantId: tid, personaId }).select("_id").lean();
  return { personaId, cuentaId: (cuenta?._id as Types.ObjectId) ?? null };
}

/**
 * La cuenta que se guarda como responsable cuando el pedido trae el legajo de FRAME en lugar de la
 * cuenta (pantallas anteriores al selector por cuenta).
 *
 * Coordinar exige una cuenta previa (decisión del 17/12/2026): si la persona no la tiene, se rechaza
 * igual que al elegir por cuenta, y el acceso se habilita a propósito desde Usuarios. Antes se
 * habilitaba solo, con la regla de las invitaciones.
 */
export async function responsableParaGuardar(tenantId: Types.ObjectId, legajo: unknown): Promise<Types.ObjectId> {
  const { personaId, cuentaId } = await cuentaDeLegajo(tenantId, legajo);
  if (cuentaId) return cuentaId;
  if (!personaId) throw new ErrorDeResponsable("El coordinador elegido no existe en el sistema.");
  throw new ErrorDeResponsable(SIN_CUENTA);
}

/** Valida la cuenta elegida y carga su legajo, sólo si existe, para los consumidores de FRAME. */
export async function responsableDesdeCuenta(tenantId: Types.ObjectId, usuarioId: string) {
  if (!Types.ObjectId.isValid(usuarioId)) throw new ErrorDeResponsable("La cuenta elegida no es válida.");
  const cuenta = await Usuario.findOne({ tenantId, _id: usuarioId }).select("personaId").lean();
  if (!cuenta) throw new ErrorDeResponsable(SIN_CUENTA);
  const persona = cuenta.personaId
    ? await Persona.findOne({ tenantId, _id: cuenta.personaId }).select("legajoFrame").lean()
    : null;
  return { usuarioId: cuenta._id as Types.ObjectId, legajo: legajoValido(persona?.legajoFrame) ?? undefined };
}

/**
 * Los supervisores de área y turno se eligen entre cuentas. Una asignación histórica puede
 * conservarse o quitarse aunque ya no tenga cuenta; las nuevas requieren una cuenta del tenant.
 */
export async function validarNuevosSupervisores(
  tenantId: Types.ObjectId,
  nuevas: { userId?: unknown }[],
  anteriores: { userId?: unknown }[] = [],
) {
  const existentes = new Set(anteriores.map((a) => String(a.userId)));
  const ids = [...new Set(nuevas.map((a) => String(a.userId)))].filter((id) => !existentes.has(id));
  if (!ids.length) return;
  if (ids.some((id) => !Types.ObjectId.isValid(id))) throw new ErrorDeResponsable("Hay un supervisor de área o turno inválido.");
  const cuentas = await Usuario.countDocuments({ tenantId, _id: { $in: ids } });
  if (cuentas !== ids.length) {
    throw new ErrorDeResponsable("Cada nuevo supervisor de área o turno debe tener una cuenta en este tenant. Revisá su acceso desde Usuarios.");
  }
}
