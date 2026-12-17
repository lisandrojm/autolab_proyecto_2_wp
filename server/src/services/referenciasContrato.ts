import { Types } from "mongoose";
import { ArcaVerificacionAlta } from "../models/ArcaVerificacionAlta.js";
import { ConstanciaArca } from "../models/ConstanciaArca.js";
import { ArcaAltasLog } from "../models/ArcaAltasLog.js";
import { RenovacionContrato } from "../models/RenovacionContrato.js";
import { ReciboSueldoEnviado } from "../models/ReciboSueldoEnviado.js";
import { LoteRecibosSueldo } from "../models/LoteRecibosSueldo.js";
import { User } from "../models/User.js";
import { filtroDeContrato } from "../utils/identidadContrato.js";
import { claveDeContrato } from "./claveDeContrato.js";

/*
  LO QUE CUELGA DE UN CONTRATO EN OTRAS COLECCIONES (18/11/2026). Todas lo nombran por su POSICIÓN en el
  array y, desde la etapa 2c, también por su clave: cuenta lo que tiene la clave del contrato y lo
  viejo sin clave que está en su posición (`filtroDeContrato`); lo que tiene OTRA clave no es suyo. Lo usan el panel (vista previa antes de anular, y la
  anulación misma) y el script `anularContratos.ts`: la misma regla en los dos lados.

  BLOQUEANTES: lo que una persona ve o firma, o una decisión todavía abierta. Un contrato anulado no
  puede quedar debajo de un recibo de sueldo ni de una renovación: primero se mueven (los recibos, con
  `moverRecibos`) o se resuelven.
  INFORMATIVAS: registro histórico de ARCA (verificaciones, constancias, logs de corridas). Siguen
  apuntando a la posición, donde queda la lápida, y el contrato entero está en `contratos_anulados`.
  Un alta YA presentada no llega hasta acá: la anulación la frena antes.
*/

export interface ReferenciasDeContrato {
  bloqueantes: { recibos: { periodo: string; estado: string }[]; lotesDeRecibos: number; renovaciones: number; solicitudesDeRenovacion: number };
  informativas: { verificacionesArca: number; constanciasArca: number; logsDeAltas: number };
  totalBloqueantes: number;
  /** Para mostrar: «2 recibos de sueldo (2026-09 firmado, 2026-10 enviado) · 1 renovación». Vacío si no hay. */
  textoBloqueantes: string;
  textoInformativas: string;
}

export async function referenciasDeContrato(userProjectId: Types.ObjectId | string, idx: number): Promise<ReferenciasDeContrato> {
  const upId = new Types.ObjectId(String(userProjectId));
  const clave = await claveDeContrato(upId, idx);
  const deEste = filtroDeContrato(idx, clave);
  const [verificacionesArca, constanciasArca, logsDeAltas, renovaciones, recibos, lotesDeRecibos, solicitudesDeRenovacion] = await Promise.all([
    ArcaVerificacionAlta.countDocuments({ userProjectId: upId, ...deEste }),
    ConstanciaArca.countDocuments({ userProjectId: upId, ...deEste }),
    ArcaAltasLog.countDocuments({ contratos: { $elemMatch: { userProjectId: upId, ...deEste } } }),
    RenovacionContrato.countDocuments({ userProjectId: upId, ...filtroDeContrato(idx, clave, "indiceContrato") }),
    ReciboSueldoEnviado.find({ userProjectId: upId, ...deEste }).select("periodo estado").sort({ periodo: 1 }).lean(),
    LoteRecibosSueldo.countDocuments({ recibos: { $elemMatch: { userProjectId: upId, ...deEste } } }),
    User.countDocuments({ "metadata.renovacionDe.userProjectId": upId, ...filtroDeContrato(idx, clave, "indiceContrato", "metadata.renovacionDe.") }),
  ]);
  const listaRecibos = (recibos as any[]).map((r) => ({ periodo: String(r.periodo || ""), estado: String(r.estado || "") }));
  const partes = (xs: [number, string][]) => xs.filter(([n]) => n > 0).map(([n, t]) => `${n} ${t}`).join(" · ");
  const textoRecibos = listaRecibos.length ? ` (${listaRecibos.map((r) => `${r.periodo} ${r.estado}`).join(", ")})` : "";
  return {
    bloqueantes: { recibos: listaRecibos, lotesDeRecibos, renovaciones, solicitudesDeRenovacion },
    informativas: { verificacionesArca, constanciasArca, logsDeAltas },
    // Los lotes son el mismo recibo visto desde la sábana: se mueven con él y no suman aparte.
    totalBloqueantes: listaRecibos.length + (listaRecibos.length ? 0 : lotesDeRecibos) + renovaciones + solicitudesDeRenovacion,
    textoBloqueantes: partes([
      [listaRecibos.length || lotesDeRecibos, `${(listaRecibos.length || lotesDeRecibos) === 1 ? "recibo" : "recibos"} de sueldo${textoRecibos}`],
      [renovaciones, renovaciones === 1 ? "decisión de renovación" : "decisiones de renovación"],
      [solicitudesDeRenovacion, solicitudesDeRenovacion === 1 ? "solicitud de renovación" : "solicitudes de renovación"],
    ]),
    textoInformativas: partes([
      [verificacionesArca, "verificaciones en ARCA"],
      [constanciasArca, "constancias de ARCA"],
      [logsDeAltas, "registros de corridas de altas"],
    ]),
  };
}

/**
 * Mueve los recibos de sueldo de un contrato a otro DEL MISMO vínculo (p. ej. quedaron atados al
 * contrato duplicado y hay que anularlo). Filtra por la posición vieja: si algo cambió en el medio, no
 * toca nada que no deba. Devuelve qué movió, para el respaldo/auditoría.
 */
export async function moverRecibos(userProjectId: Types.ObjectId | string, deIdx: number, aIdx: number): Promise<{ recibos: string[]; lotes: string[]; movidos: number; lotesMovidos: number }> {
  const upId = new Types.ObjectId(String(userProjectId));
  // Etapa 2c: se eligen por la clave del contrato de origen (o su posición, en lo viejo sin clave) y
  // quedan con la posición Y la clave del destino.
  const [deClave, aClave] = await Promise.all([claveDeContrato(upId, deIdx), claveDeContrato(upId, aIdx)]);
  const deEste = filtroDeContrato(deIdx, deClave);
  const recibos: any[] = await ReciboSueldoEnviado.find({ userProjectId: upId, ...deEste }).select("_id").lean();
  const lotes: any[] = await LoteRecibosSueldo.find({ recibos: { $elemMatch: { userProjectId: upId, ...deEste } } }).select("_id").lean();
  const r1 = recibos.length ? await ReciboSueldoEnviado.updateMany({ _id: { $in: recibos.map((r) => r._id) }, ...deEste }, { $set: { contractIndex: aIdx, contratoKey: aClave } }) : { modifiedCount: 0 };
  const r2 = lotes.length
    ? await LoteRecibosSueldo.updateMany(
        { _id: { $in: lotes.map((l) => l._id) } },
        { $set: { "recibos.$[r].contractIndex": aIdx, "recibos.$[r].contratoKey": aClave } },
        { arrayFilters: [{ "r.userProjectId": upId, ...filtroDeContrato(deIdx, deClave, "contractIndex", "r.") }] },
      )
    : { modifiedCount: 0 };
  return { recibos: recibos.map((r) => String(r._id)), lotes: lotes.map((l) => String(l._id)), movidos: r1.modifiedCount, lotesMovidos: r2.modifiedCount };
}

/**
 * LOS RECIBOS DE UNA COPIA, AL CONTRATO ORIGINAL (02/12/2026). Una copia hecha con «Agregar con contrato
 * vigente» vive en OTRO vínculo (otro proyecto), y el armado de recibos a veces le asignó a ella los de la
 * persona (Quinteiro: la sábana de PRODUCTORA quedó en RAMON DESARROLLO). `moverRecibos` sólo mueve dentro
 * del mismo vínculo; esto los pasa al vínculo del original, con su proyecto, posición y clave. Quien llama
 * comprueba que el destino sea el MISMO contrato (misma persona, empleadora, alta y tipo).
 */
export async function moverRecibosAOtroVinculo(
  de: { userProjectId: Types.ObjectId | string; idx: number },
  a: { userProjectId: Types.ObjectId | string; idx: number; projectId: Types.ObjectId | string; nombreProyecto: string },
): Promise<{ recibos: string[]; lotes: string[]; movidos: number; lotesMovidos: number }> {
  const deUp = new Types.ObjectId(String(de.userProjectId));
  const aUp = new Types.ObjectId(String(a.userProjectId));
  const aProyecto = new Types.ObjectId(String(a.projectId));
  const [deClave, aClave] = await Promise.all([claveDeContrato(deUp, de.idx), claveDeContrato(aUp, a.idx)]);
  const deEste = filtroDeContrato(de.idx, deClave);
  const recibos: any[] = await ReciboSueldoEnviado.find({ userProjectId: deUp, ...deEste }).select("_id").lean();
  const lotes: any[] = await LoteRecibosSueldo.find({ recibos: { $elemMatch: { userProjectId: deUp, ...deEste } } }).select("_id").lean();
  const r1 = recibos.length
    ? await ReciboSueldoEnviado.updateMany({ _id: { $in: recibos.map((r) => r._id) }, userProjectId: deUp, ...deEste }, { $set: { userProjectId: aUp, projectId: aProyecto, nombreProyecto: a.nombreProyecto, contractIndex: a.idx, contratoKey: aClave } })
    : { modifiedCount: 0 };
  /*
    Con el driver y la clave directa: Mongoose castea los `arrayFilters` contra el esquema del lote y un
    `$or` adentro (el de `filtroDeContrato`) lo rompe («Expected a single top-level field name»). Una
    copia de «Agregar con contrato vigente» siempre tiene clave; sin clave, por posición.
  */
  const filtroLote = deClave ? { "r.userProjectId": deUp, "r.contratoKey": deClave } : { "r.userProjectId": deUp, "r.contractIndex": de.idx };
  const r2 = lotes.length
    ? await LoteRecibosSueldo.collection.updateMany(
        { _id: { $in: lotes.map((l) => l._id) } },
        { $set: { "recibos.$[r].userProjectId": aUp, "recibos.$[r].projectId": aProyecto, "recibos.$[r].nombreProyecto": a.nombreProyecto, "recibos.$[r].contractIndex": a.idx, "recibos.$[r].contratoKey": aClave } },
        { arrayFilters: [filtroLote] },
      )
    : { modifiedCount: 0 };
  return { recibos: recibos.map((r) => String(r._id)), lotes: lotes.map((l) => String(l._id)), movidos: r1.modifiedCount, lotesMovidos: r2.modifiedCount };
}
