import { Types } from "mongoose";
import UserProject from "../../models/UserProject.js";
import { Info } from "../../models/Info.js";
import { ConstanciaArca } from "../../models/ConstanciaArca.js";
import { ESTADO_TYPE } from "../../utils/estadosImpositivosSistema.js";
import { MOTIVO_VUELTA_AL_TRAMITE } from "./cicloConstancia.js";
import { actualizarContratos } from "../escrituraContratos.js";

/**
 * EL ALTA QUE ARCA NO MUESTRA VUELVE A TRÁMITE IMPOSITIVO (09/12/2026, pedido del usuario).
 *
 * Lo que pasó con Jorge García (jornada del 15/11): la corrida de altas leyó «registrada» el 19/11, el
 * contrato avanzó —y como Jornada no firma nada, saltó directo a Contratados, «Disponible»—, y después la
 * constancia no se pudo bajar en tres intentos porque ARCA no mostraba la relación. Quedó «Alta en ARCA ·
 * Requiere revisión» en Contratos, con la persona disponible, y sin forma de volver a presentarla.
 *
 * La regla (`vuelveAlTramite`, en `cicloConstancia.ts`): si la constancia fue a revisión porque ARCA NO
 * MOSTRÓ la relación, el alta no está. Entonces:
 *
 *   1. El alta del contrato pasa a `fallida` con el motivo (`sinConstancia: true`): así entra en «Alta
 *      temprana de ARCA» para presentarla de nuevo, y el padrón ya no la cuenta como alta.
 *   2. El contrato vuelve al estado impositivo de Alta temprana (paso 2): deja de ser «Disponible».
 *   3. La fila de la constancia queda en revisión con `devueltaAlTramiteEl`: no cuenta como alta en ARCA.
 *      Cuando el alta se vuelve a presentar, `sincronizarConstancias` la reabre como recién presentada.
 *
 * No se avisa a nadie. Lo registra el historial de la constancia.
 */

/** El estado impositivo de Alta temprana de ARCA (paso 2 del circuito), o null si el tenant no lo tiene. */
export async function estadoDeAltaTemprana(): Promise<any | null> {
  return Info.findOne({ type: ESTADO_TYPE, "data.esImpositivo": true, "data.tipoImpositivo": "alta_temprana_afip" }).lean();
}

export async function devolverAlTramiteImpositivo(tenantObjectId: any, clave: string, o: { ahora?: Date } = {}): Promise<{ ok: boolean; motivo: string }> {
  const ahora = o.ahora || new Date();
  const fila: any = await ConstanciaArca.findOne({ tenantId: tenantObjectId, clave }).select("userProjectId contractIndex contratoKey fechaAlta estado devueltaAlTramiteEl").lean();
  if (!fila) return { ok: false, motivo: "No hay fila de constancia para esa clave." };
  if (fila.devueltaAlTramiteEl) return { ok: false, motivo: "Ya se había devuelto al trámite." };

  const up: any = await UserProject.findById(fila.userProjectId);
  if (!up) return { ok: false, motivo: "El vínculo ya no existe." };
  // Por `contratoKey` si la fila la tiene (la posición puede haber cambiado); si no, por posición, cotejando la fecha de alta.
  let idx = fila.contratoKey ? up.contracts.findIndex((c: any) => String(c?.contratoKey || "") === String(fila.contratoKey)) : -1;
  if (idx < 0) idx = Number(fila.contractIndex);
  const c: any = up.contracts[idx];
  if (!c || String(c.fecha_alta_contrato || "").slice(0, 10) !== fila.fechaAlta) return { ok: false, motivo: "El contrato ya no es el de esta constancia (se borró o cambió su fecha de alta)." };
  if (c.estadoContrato === "ANULADO") return { ok: false, motivo: "El contrato está anulado." };
  if (c.altaArcaPresentada?.resultado !== "presentada") return { ok: false, motivo: `El alta del contrato no figura como presentada (${c.altaArcaPresentada?.resultado || "sin alta"}).` };
  if (c.altaConstancia?.validadaEl) return { ok: false, motivo: "El contrato ya tiene una constancia validada." };

  const destino: any = await estadoDeAltaTemprana();
  if (!destino?.data?.id) return { ok: false, motivo: "No está configurado el estado impositivo de Alta temprana de ARCA." };

  // Por el servicio de escritura (D4): la colección `contratos`, con auditoría, en una transacción.
  await actualizarContratos(up._id, [
    {
      ...(c.contratoKey ? { contratoKey: c.contratoKey } : { posicion: idx }),
      set: {
        "altaArcaPresentada.resultado": "fallida",
        "altaArcaPresentada.motivo": MOTIVO_VUELTA_AL_TRAMITE,
        "altaArcaPresentada.sinConstancia": true,
        "altaArcaPresentada.devueltaAlTramiteEl": ahora,
        estado_id: destino.data.id,
        nombre_estado_empleado: destino.name,
      },
    },
  ]);
  await ConstanciaArca.updateOne(
    { tenantId: tenantObjectId, clave },
    { $set: { devueltaAlTramiteEl: ahora, motivoRevision: MOTIVO_VUELTA_AL_TRAMITE }, $push: { historial: { estado: "requiere_revision", fecha: ahora, motivo: MOTIVO_VUELTA_AL_TRAMITE } } },
  );
  return { ok: true, motivo: `Volvió a «${destino.name}».` };
}

/**
 * Las que ya estaban en revisión por «ARCA no mostró la relación» antes de esta regla (como Jorge García):
 * se devuelven todas. Idempotente: las ya devueltas se saltean. Con `dry` sólo lista.
 */
export async function devolverLasSinConstancia(tenantObjectId: any, o: { dry?: boolean } = {}): Promise<{ clave: string; nombre: string; ok: boolean; motivo: string }[]> {
  const filas: any[] = await ConstanciaArca.find({ tenantId: tenantObjectId, estado: "requiere_revision", devueltaAlTramiteEl: null, documento: null }).select("clave nombre intentos").lean();
  const out: { clave: string; nombre: string; ok: boolean; motivo: string }[] = [];
  for (const f of filas) {
    const ultimo = (f.intentos || []).filter((i: any) => i.resultado !== "descargada").slice(-1)[0];
    if (ultimo?.resultado !== "sin_constancia") continue;
    if (o.dry) {
      out.push({ clave: f.clave, nombre: f.nombre, ok: true, motivo: "(dry) se devolvería al trámite" });
      continue;
    }
    const r = await devolverAlTramiteImpositivo(tenantObjectId, f.clave).catch((e: any) => ({ ok: false, motivo: e?.message || String(e) }));
    out.push({ clave: f.clave, nombre: f.nombre, ...r });
  }
  return out;
}
