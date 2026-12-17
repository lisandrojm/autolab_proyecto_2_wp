import { Types } from "mongoose";
import { TipoContrato } from "../models/TipoContrato.js";
import UserProject from "../models/UserProject.js";
import { esContratoAnulado, fechaISO } from "../utils/contratoVigencia.js";

/*
  AGREGADO A UN CONTRATO VIGENTE (16/12/2026, pedido del usuario).

  Un tipo de contrato marcado «Se suma a un contrato vigente» (p. ej. el franco trabajado de alguien con un
  Plazo fijo) no es una relación nueva: es un agregado al contrato que la persona ya tiene en el proyecto, y
  se liquida con él (sale en el export de Novedades, en la fila de la persona). Por eso:
    · no se firma nada y no tiene trámite propio: ni alta en ARCA ni constancia (`estadosFirma.ts`,
      `lectorDeTramites`); nace en Contratos;
    · no lo frena la regla «sólo Servicios» ni avisa superposición con el contrato al que se suma;
    · sin un contrato vigente en el proyecto que cubra sus fechas, no se puede crear.
*/

const valido = (id: unknown) => !!id && Types.ObjectId.isValid(String(id));

/** ¿El tipo de contrato (`Contrato._id`) es «Se suma a un contrato vigente»? */
export async function esTipoAgregado(contratoId: unknown): Promise<boolean> {
  if (!valido(contratoId)) return false;
  return !!(await TipoContrato.exists({ _id: new Types.ObjectId(String(contratoId)), "data.seSumaAVigente": true }));
}

/** Los `_id` de los tipos «Se suma a un contrato vigente». */
export async function idsDeTiposAgregados(): Promise<Set<string>> {
  return new Set((await TipoContrato.find({ "data.seSumaAVigente": true }).select("_id").lean()).map((t: any) => String(t._id)));
}

/** El rango que pide el agregado: de su alta a su baja, o de la primera a la última de sus fechas sueltas. */
export function rangoDelAgregado(desde: unknown, hasta: unknown, fechas?: unknown[]): { desde: string; hasta: string } | null {
  const sueltas = (fechas || []).map((f) => fechaISO(String(f))).filter(Boolean).sort();
  const d = sueltas[0] || fechaISO(String(desde || ""));
  const h = sueltas[sueltas.length - 1] || fechaISO(String(hasta || "")) || d;
  return d ? { desde: d, hasta: h } : null;
}

/**
 * El contrato vigente al que se suma: de la persona en el proyecto, no anulado, que no sea otro agregado y que
 * cubra todo el rango. Si hay varios, el de alta más reciente. `null` si no tiene.
 */
export async function contratoVigenteParaAgregado(projectId: unknown, userId: unknown, rango: { desde: string; hasta: string }): Promise<{ upId: Types.ObjectId; idx: number; contrato: any } | null> {
  if (!valido(projectId) || !valido(userId)) return null;
  const [up, agregados]: [any, Set<string>] = await Promise.all([
    UserProject.findOne({ projectId: new Types.ObjectId(String(projectId)), userId: new Types.ObjectId(String(userId)) }).lean(),
    idsDeTiposAgregados(),
  ]);
  if (!up) return null;
  const candidatos = ((up.contracts || []) as any[])
    .map((c, idx) => ({ c, idx }))
    .filter(({ c }) => {
      if (esContratoAnulado(c) || agregados.has(String(c.contrato_id || ""))) return false;
      const alta = fechaISO(c.fecha_alta_contrato);
      const baja = fechaISO(c.fecha_baja_contrato);
      return !!alta && alta <= rango.desde && (!baja || baja >= rango.hasta);
    })
    .sort((a, b) => fechaISO(b.c.fecha_alta_contrato).localeCompare(fechaISO(a.c.fecha_alta_contrato)));
  return candidatos[0] ? { upId: up._id, idx: candidatos[0].idx, contrato: candidatos[0].c } : null;
}

export const MENSAJE_SIN_VIGENTE = "Este tipo de contrato se suma a un contrato vigente, y la persona no tiene uno en este proyecto que cubra esas fechas.";
