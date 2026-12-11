import { Types } from "mongoose";
import { Persona } from "../models/Persona.js";
import { Usuario } from "../models/Usuario.js";
import { habilitarAccesoPorInvitacion } from "./cuentas.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * EL RESPONSABLE DEL PROYECTO ES UNA CUENTA (D8, §3.3 de la propuesta)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * `projects.responsableUsuarioId` apunta a la cuenta de `usuarios` que responde por el proyecto (el
 * «Coordinador del Proyecto» del formulario). Antes se guardaba sólo `metadata.responsableId`, el
 * legajo de FRAME, y cada lector tenía que pasar por la ficha para saber de quién era.
 *
 * El formulario y la importación de FRAME siguen mandando el legajo, y el proyecto lo sigue guardando.
 * De ahí se resuelve la cuenta: la persona del tenant con ese legajo, si hay una sola, y su cuenta.
 */

export class ErrorDeResponsable extends Error {}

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
 * La cuenta que se guarda como responsable al crear o editar un proyecto, a partir del legajo que manda
 * el formulario.
 *
 * Si la persona todavía no tiene cuenta, se le habilita: es quien aprueba y sigue el proyecto desde la
 * app, como en cualquier invitación a algo que se responde ahí (decisión del 10/12/2026). Un acceso
 * cortado a propósito no se reabre: queda como responsable con el acceso cortado.
 */
export async function responsableParaGuardar(tenantId: Types.ObjectId, legajo: unknown): Promise<Types.ObjectId> {
  const { personaId, cuentaId } = await cuentaDeLegajo(tenantId, legajo);
  if (cuentaId) return cuentaId;
  if (!personaId) throw new ErrorDeResponsable("El coordinador elegido no existe en el sistema.");
  const resumen = await habilitarAccesoPorInvitacion(tenantId, [personaId]);
  if (resumen.sinAccesoIds.length) {
    throw new ErrorDeResponsable(`El coordinador elegido no puede tener cuenta (${Object.keys(resumen.sinAcceso).join(", ")}): revisá su ficha antes de asignarlo.`);
  }
  const creada = await Usuario.findOne({ tenantId, personaId }).select("_id").lean();
  if (!creada) throw new ErrorDeResponsable("No se pudo habilitar la cuenta del coordinador elegido.");
  return creada._id as Types.ObjectId;
}
