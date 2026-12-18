import path from "node:path";
import { Types } from "mongoose";
import { DocumentoGenerado } from "../models/DocumentoGenerado.js";
import { Vacation } from "../models/Vacation.js";
import { Order } from "../models/Order.js";
import { SolicitudCompensatorio } from "../models/SolicitudCompensatorio.js";
import UserProject from "../models/UserProject.js";
import { createFolder, getTenantDropboxConfig, listFolder, moveEntry } from "./dropboxService.js";
import { desencolar } from "./dropboxSignBot/corridaEnvio.js";
import { resolverCarpetaPorProposito } from "../utils/estadoCarpetas.js";
import { leerAnclas } from "../utils/anclasNombre.js";
import { esDocumentoDelContrato } from "../utils/circuitoContrato.js";
import { contratoAnuladoDelRegistro, registroNoVigente, type MotivoCancelado } from "../utils/outboxCancelados.js";

type TenantDropboxConfig = NonNullable<ReturnType<typeof getTenantDropboxConfig>>;

export const CARPETA_CANCELADOS = "Outbox_cancelados";

/**
 * LO CANCELADO SALE DEL OUTBOX (08/12/2026): contratos, vacaciones y pedidos —todo lo que se manda a firmar—. Qué es
 * «cancelado»: `utils/outboxCancelados.ts`. Cada documento cancelado que sigue en el Outbox sale de la cola del bot y
 * se mueve a «Outbox_cancelados», al lado del Outbox (se crea si no está). Corre en cada escaneo de Dropbox del tenant
 * (`estadoDropboxCronService.scanTenant`). `enSeco`: sólo dice qué movería.
 */
export async function retirarCanceladosDelOutbox(tenantId: string, cfg: TenantDropboxConfig, opciones: { enSeco?: boolean } = {}): Promise<{ archivo: string; codigo: string; motivo: MotivoCancelado; movido: boolean; error?: string }[]> {
  const outbox = await resolverCarpetaPorProposito("outbox");
  if (!outbox) return [];
  const { entries } = await listFolder(tenantId, cfg, outbox);
  const porCodigo = new Map<string, any>();
  for (const e of entries) {
    if (e.tag !== "file") continue;
    const c = leerAnclas(e.name).codigo;
    if (c) porCodigo.set(c, e);
  }
  if (!porCodigo.size) return [];
  const docs: any[] = await DocumentoGenerado.find({ tenantId: new Types.ObjectId(tenantId), codigo: { $in: [...porCodigo.keys()] } })
    .select("codigo tipo clase archivo refId userProjectId contrato")
    .lean();

  // Los vínculos de los contratos, de una vez.
  const upIds = [...new Set(docs.filter((d) => d.userProjectId && !d.clase).map((d) => String(d.userProjectId)))];
  const ups = upIds.length ? await UserProject.find({ _id: { $in: upIds.map((i) => new Types.ObjectId(i)) } }).select("contracts.fecha_alta_contrato contracts.fecha_baja_contrato contracts.fecha_carga contracts.estadoContrato").lean() : [];
  const upPorId = new Map((ups as any[]).map((u) => [String(u._id), u]));

  const resultado: { archivo: string; codigo: string; motivo: MotivoCancelado; movido: boolean; error?: string }[] = [];
  const destino = `${path.posix.dirname(outbox)}/${CARPETA_CANCELADOS}`;
  let carpetaLista = false;
  for (const d of docs) {
    const archivo = porCodigo.get(d.codigo);
    let motivo: MotivoCancelado | null = null;
    if (d.clase === "vacacion" || d.clase === "pedido") {
      const r = d.refId ? await (d.clase === "vacacion" ? Vacation.findById(d.refId).select("status").lean() : Order.findById(d.refId).select("status").lean()) : null;
      if (registroNoVigente(r as any)) motivo = d.clase === "vacacion" ? "vacacion_no_vigente" : "pedido_no_vigente";
    } else if (d.clase === "compensatorio") {
      const r: any = d.refId ? await SolicitudCompensatorio.findById(d.refId).select("estado").lean() : null;
      if (registroNoVigente(r ? { status: r.estado } : null)) motivo = "compensatorio_no_vigente";
    } else if (!d.clase && esDocumentoDelContrato(d, archivo.name) && d.userProjectId) {
      const up: any = upPorId.get(String(d.userProjectId));
      // Sin el vínculo no se sabe qué pasó (se pudo recrear): no se toca.
      if (up && contratoAnuladoDelRegistro(d, up.contracts)) motivo = "contrato_anulado";
    }
    if (!motivo) continue;
    const fila: { archivo: string; codigo: string; motivo: MotivoCancelado; movido: boolean; error?: string } = { archivo: archivo.name, codigo: d.codigo, motivo, movido: false };
    if (!opciones.enSeco) {
      try {
        await desencolar(tenantId, [d.codigo]);
        if (!carpetaLista) {
          await createFolder(tenantId, cfg, destino).catch(() => undefined); // ya existe: sigue
          carpetaLista = true;
        }
        await moveEntry(tenantId, cfg, archivo.path, `${destino}/${archivo.name}`);
        fila.movido = true;
        console.log(`[OUTBOX-CANCELADOS] ${archivo.name} (${motivo}) → ${destino}`);
      } catch (e: any) {
        fila.error = e?.message || String(e);
        console.warn(`[OUTBOX-CANCELADOS] ${archivo.name}: no se pudo mover (${fila.error}).`);
      }
    }
    resultado.push(fila);
  }
  return resultado;
}
