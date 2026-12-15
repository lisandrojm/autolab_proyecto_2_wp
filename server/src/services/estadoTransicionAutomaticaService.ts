import { Info, IInfo } from "../models/Info.js";
import { IUserProject } from "../models/UserProject.js";
import { guardarVinculo } from "./escrituraContratos.js";
import { destinoSiNoSeFirma, copiarConstanciaAContratados, tipoGeneraDocumentos } from "./contratadoDirecto.js";
import { motivoParaNoAvanzar, sigueElCircuito, tieneDocumentosGenerados } from "../utils/circuitoContrato.js";

/** Único evento que puede disparar una transición automática hacia un Estado. */
export type EventoTransicionAutomatica = "dropbox_carpeta";

export interface ResultadoTransicion {
  aplicada: boolean;
  /** Solo si NO se aplicó, para logs. */
  motivo?: string;
  estadoAnteriorId?: number;
  estadoNuevo?: { id: number; nombre: string };
}

const ESTADO_TYPE = "estado-empleado";

/** Estados (catálogo global) configurados con este evento. Ya validado al guardar: todos tienen `ordenDependencia`. */
export async function cargarEstadosPorEvento(evento: EventoTransicionAutomatica): Promise<IInfo[]> {
  // Sin «Solicitud pendiente»: su carpeta guarda registros, no mueve contratos (ninguno está en ese estado).
  return Info.find({ type: ESTADO_TYPE, "data.transicionAutomatica.evento": evento, "data.esSolicitud": { $ne: true } });
}

/** Paso del flujo de dependencias de un Estado por su `estado_id` numérico. Sin estado = "paso 0" (antes del flujo). */
async function ordenDependenciaDelEstado(estadoId: number | undefined | null): Promise<number> {
  if (estadoId === undefined || estadoId === null) return 0;
  const estado = await Info.findOne({ type: ESTADO_TYPE, "data.id": estadoId }).select("data.ordenDependencia").lean();
  const orden = (estado as any)?.data?.ordenDependencia;
  return typeof orden === "number" ? orden : 0;
}

/**
 * Muta `up.contracts[contractIndex]` (estado_id + nombre_estado_empleado) y persiste. Re-valida
 * "hacia adelante" tomando el estado actual DEL DOCUMENTO en este instante (defensivo: `up` pudo
 * cargarse hace rato), así que es seguro invocarla especulativamente. Idempotente: si el contrato ya
 * está en ese estado o más adelante, no hace nada. No hace falta que el destino sea el paso inmediato
 * siguiente: alcanza con que esté más adelante que el actual (el evento certifica que ya llegó ahí).
 */
export async function aplicarTransicion(up: IUserProject, contractIndex: number, estadoPedido: IInfo): Promise<ResultadoTransicion> {
  const contrato = up.contracts[contractIndex] as any;
  // Una lápida (contrato anulado, etapa 2b) no avanza de estado: sería escribirle encima.
  if (!contrato || (contrato as any).estadoContrato === "ANULADO") return { aplicada: false, motivo: "contrato_inexistente" };
  // Un tipo que no manda nada a firmar no pasa por Generar Documentos: va a Contratados (ver `destinoSiNoSeFirma`).
  const estadoDestino = await destinoSiNoSeFirma(contrato, estadoPedido);

  const destinoId = estadoDestino.data?.id;
  const destinoOrden = estadoDestino.data?.ordenDependencia;
  if (typeof destinoId !== "number" || typeof destinoOrden !== "number") return { aplicada: false, motivo: "estado_destino_invalido" };

  const estadoAnteriorId = contrato.estado_id as number | undefined;
  if (estadoAnteriorId === destinoId) return { aplicada: false, motivo: "ya_estaba" };

  const ordenActual = await ordenDependenciaDelEstado(estadoAnteriorId);
  if (destinoOrden <= ordenActual) return { aplicada: false, motivo: "no_es_hacia_adelante" };

  /*
    EL CIRCUITO EN ORDEN (07/11/2026, ver `utils/circuitoContrato.ts`): más allá de Generar Documentos se
    llega desde Generar Documentos y con algo generado. Esto lo cumple cualquier evento —carpeta, mail de
    Dropbox Sign, script—, no sólo el que se acordó revisar. La excepción es la de siempre: lo que no se
    firma va directo a Contratados (el destino cambiado por `destinoSiNoSeFirma`), y un tipo al que no se
    le genera nada no espera documentos.
  */
  if (estadoDestino === estadoPedido && sigueElCircuito(contrato)) {
    const generar = await estadoDestinoPorProposito("alta_temprana");
    const ordenGenerar = typeof generar?.data?.ordenDependencia === "number" ? generar.data.ordenDependencia : null;
    const motivo = motivoParaNoAvanzar({ ordenActual, ordenDestino: destinoOrden, ordenGenerar, documentosGenerados: tieneDocumentosGenerados(contrato) });
    if (motivo && (await tipoGeneraDocumentos(contrato))) return { aplicada: false, motivo };
  }

  up.contracts[contractIndex] = { ...contrato.toObject(), estado_id: destinoId, nombre_estado_empleado: estadoDestino.name } as any;
  up.markModified("contracts");
  // Por el servicio de escritura (D4), sobre el mismo documento: quien llama lo sigue usando.
  await guardarVinculo(up);
  // Si se salteó Generar Documentos por no firmarse, la constancia va también a «Contratados sin firma».
  if (estadoDestino !== estadoPedido) await copiarConstanciaAContratados(up.projectId, contrato);

  return { aplicada: true, estadoAnteriorId, estadoNuevo: { id: destinoId, nombre: estadoDestino.name } };
}

/**
 * EL ESTADO AL QUE LLEVA UN TRÁMITE: el que tiene configurada una carpeta de Dropbox con ese
 * propósito («alta_temprana», «constancia_cuit»). Es el mismo estado al que mueve el escaneo de
 * carpetas cuando ve el archivo; lo usan los caminos que ya saben que el trámite terminó (el alta
 * registrada, la constancia archivada) para avanzar en el momento y no esperar la próxima pasada.
 */
export async function estadoDestinoPorProposito(proposito: string): Promise<IInfo | null> {
  const estados = await cargarEstadosPorEvento("dropbox_carpeta");
  return estados.find((e: any) => (e.data?.transicionAutomatica?.carpetas || []).some((c: any) => ([] as string[]).concat(c.proposito || []).includes(proposito))) || null;
}
