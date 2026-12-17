/**
 * ═══════════════════════════════════════════════════════════════════════
 * LA CONSULTA AL PADRÓN DE ARCA DE LOS CONTRATOS DE CONSTANCIA DE CUIT (Trámite impositivo › Constancia de CUIT)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Un solo click consulta el CUIT de cada contrato (deduplicado por persona), guarda el resultado en el
 * contrato, archiva el JSON en la carpeta «Constancia de cuit» de Dropbox cuando ARCA dice «activo»
 * —es lo que da por terminado el trámite— y pasa el contrato al estado siguiente («Envío de
 * documentación») en el momento, sin esperar al escaneo de carpetas.
 *
 * Vivía adentro de `routes/afip.ts` (POST /afip/consulta-padron/bulk). Pasó a servicio el 27/11/2026
 * para que la VALIDACIÓN AUTOMÁTICA (`services/automatizacionesContratacion`) haga exactamente lo mismo
 * que el botón «Validar Masivo»: la ruta valida el pedido y llama acá; el reloj llama acá directo.
 */
import { Types } from "mongoose";
import { Tenant } from "../../models/Tenant.js";
import { Project } from "../../models/Project.js";
import { User } from "../../models/User.js";
import UserProject from "../../models/UserProject.js";
import { guardarVinculo } from "../escrituraContratos.js";
import { aplicarNombreDeArca } from "../arca/nombreArca.js";
import { normalizarCuit, cuitEsValido } from "../../utils/constanciaPdf.js";
import { nombreArchivoDocumento } from "../nomenclaturaService.js";
import { resolverCarpetaPorProposito } from "../../utils/estadoCarpetas.js";
import { getTenantAfipConfig, consultarPadron } from "../afipService.js";
import { getTenantDropboxConfig, uploadFile } from "../dropboxService.js";
import { aplicarTransicion, estadoDestinoPorProposito } from "../estadoTransicionAutomaticaService.js";
import { cuitsParaConstancia, estadoCombinado, type CuitParaConstancia } from "../../compartido/cuentasDeTerceros.js";

export interface TargetPadron {
  projectId: string;
  userId: string;
  contractIndex: number;
}

/** Un error que es de la configuración o del pedido, no del server: la ruta lo devuelve con su status. */
export class ErrorConsultaPadron extends Error {
  status: number;
  constructor(status: number, mensaje: string) {
    super(mensaje);
    this.status = status;
  }
}

export interface ResultadoPorCuit {
  cuit: string;
  /** De quién es el CUIT: la persona o un tercero que factura por ella (13/12/2026). */
  tipo?: "personal" | "tercero";
  titular?: string;
  /** El estado del contrato con TODOS sus CUIT: activo sólo si todos lo están. */
  estadoDelContrato?: "activo" | "inactivo" | "desconocido";
  estado?: string;
  encontrado?: boolean;
  denominacion?: string;
  error?: string;
  contratosActualizados: number;
  dropboxSubido?: boolean;
  dropboxError?: string;
  cuitRepresentada?: string;
  ambiente?: string;
  raw?: any;
  faultCode?: string;
  faultString?: string;
  /** Presente SOLO si el nombre guardado no coincidía con el de ARCA y se reemplazó. */
  renombrado?: { antes: string; ahora: string };
  /** El estado al que pasó el contrato al quedar archivada la constancia («Envío de documentación»). */
  estadoNuevo?: string;
  /** El contrato no fue a Generar Documentos sino a Contratos, porque su tipo no manda nada a firmar. */
  directoAContratos?: boolean;
  /** El contrato ya estaba más adelante en el circuito (validado desde Contratos): su estado no cambia. */
  estadoSinCambio?: boolean;
}

export interface ResultadoConsultaPadronBulk {
  resultados: ResultadoPorCuit[];
  consultados: number;
  sinCuit: number;
  contratosActualizados: number;
  avanzados: number;
}

/** La carpeta «Constancia de cuit» de Dropbox (misma resolución que la ruta: por propósito). */
export async function resolverCarpetaConstanciaCuit(): Promise<string | null> {
  return resolverCarpetaPorProposito("constancia_cuit");
}

export async function consultarPadronDeContratos(tenantObjectId: Types.ObjectId, targets: TargetPadron[]): Promise<ResultadoConsultaPadronBulk> {
  const tenant = await Tenant.findById(tenantObjectId).lean();
  const cfg = getTenantAfipConfig(tenant);
  if (!cfg) throw new ErrorConsultaPadron(400, "AFIP no está conectado para esta organización.");
  if (targets.length === 0) throw new ErrorConsultaPadron(400, "No se seleccionó ningún contrato.");
  // El archivado en Dropbox es best-effort: si no está conectado o no hay carpeta configurada, la
  // consulta a AFIP sigue funcionando igual — solo que el contrato queda "activo pero sin archivar"
  // en vez de completo, hasta que se resuelva esa configuración.
  const dropboxCfg = getTenantDropboxConfig(tenant);
  // "Best-effort" de verdad: si resolver la carpeta falla (Mongo lento, Dropbox caído), la consulta
  // a AFIP tiene que seguir igual.
  let carpetaConstancia: string | null = null;
  if (dropboxCfg) {
    try {
      carpetaConstancia = await resolverCarpetaConstanciaCuit();
    } catch (e: any) {
      console.error("AFIP: no se pudo resolver la carpeta de Constancia de CUIT (se sigue sin archivar):", e?.message || e);
    }
  }

  const projectIds = [...new Set(targets.map((t) => t.projectId))].filter((id) => Types.ObjectId.isValid(id));
  const userIds = [...new Set(targets.map((t) => t.userId))].filter((id) => Types.ObjectId.isValid(id));
  const [projects, users] = await Promise.all([
    Project.find({ _id: { $in: projectIds }, tenantId: tenantObjectId }).select("_id").lean(),
    User.find({ _id: { $in: userIds }, tenantId: tenantObjectId }).select("_id firstName lastName email metadata.cuit metadata.cobraEn metadata.cuentasDeTerceros").lean(),
  ]);
  const projectIdsValidos = new Set(projects.map((p: any) => String(p._id)));
  const userById = new Map(users.map((u: any) => [String(u._id), u]));

  /*
    QUÉ CUIT SE VALIDAN POR CONTRATO (13/12/2026): los que dice `cuitsParaConstancia` — el de la persona
    y/o los de los terceros que facturan y cobran por ella. Cada CUIT se consulta UNA vez aunque esté en
    varios contratos (o sea el personal de uno y el tercero de otro).

    Si alguno no es un CUIT válido (típico: 00000000000), el contrato no se consulta: ARCA sólo devuelve
    error, que quedaría como un fallo del webservice cuando es un dato mal cargado. Cuenta como «sin
    CUIT» para que la pantalla lo muestre como pendiente de corregir.
  */
  const contratos: Array<{ t: TargetPadron; cuits: CuitParaConstancia[] }> = [];
  const sinCuit: TargetPadron[] = [];
  const datosDeCuit = new Map<string, { tipo: CuitParaConstancia["tipo"]; titular?: string }>();
  // CUIT → personas para las que ese es SU CUIT: sólo a ellas se les corrige el nombre con el de ARCA.
  // A nadie se le pone el nombre de su tercero.
  const personalDe = new Map<string, Set<string>>();
  for (const t of targets) {
    const user = userById.get(t.userId);
    if (!user || !projectIdsValidos.has(t.projectId)) continue;
    const cuits = cuitsParaConstancia((user as any).metadata).map((c) => ({ ...c, cuit: normalizarCuit(c.cuit) }));
    if (cuits.length === 0 || cuits.some((c) => !c.cuit || !cuitEsValido(c.cuit))) {
      sinCuit.push(t);
      continue;
    }
    contratos.push({ t, cuits });
    for (const c of cuits) {
      if (!datosDeCuit.has(c.cuit) || c.tipo === "personal") datosDeCuit.set(c.cuit, { tipo: c.tipo, titular: c.titular });
      if (c.tipo === "personal") personalDe.set(c.cuit, new Set([...(personalDe.get(c.cuit) || []), t.userId]));
    }
  }

  const tenantId = String(tenantObjectId);
  // 1) LA CONSULTA, una por CUIT, con concurrencia acotada: no golpear el webservice con todo el lote.
  const respuestas = new Map<string, { resultado?: Awaited<ReturnType<typeof consultarPadron>>; error?: string; renombrado?: { antes: string; ahora: string } }>();
  const CONCURRENCIA = 3;
  const cuits = [...datosDeCuit.keys()];
  for (let i = 0; i < cuits.length; i += CONCURRENCIA) {
    await Promise.all(
      cuits.slice(i, i + CONCURRENCIA).map(async (cuit) => {
        try {
          const resultado = await consultarPadron(tenantId, cfg, cuit);
          // "desconocido" es sospechoso: se deja el raw completo en el log para poder ajustar el mapeo sin volver a consultar.
          if (resultado.estado === "desconocido") {
            console.warn(`AFIP: estado desconocido para CUIT ${cuit} (encontrado=${resultado.encontrado}, faultCode=${resultado.faultCode || "-"}, faultString=${resultado.faultString || "-"})`, JSON.stringify(resultado.raw));
          }
          // El nombre de ARCA manda, PERO sólo sobre la persona dueña de ese CUIT. La regla vive en
          // `services/arca/nombreArca.ts`, compartida con la validación de obras sociales.
          let renombrado: { antes: string; ahora: string } | undefined;
          if (resultado.encontrado) {
            for (const uid of personalDe.get(cuit) || []) {
              const u = userById.get(uid);
              if (!u) continue;
              const cambio = await aplicarNombreDeArca({
                tenantObjectId,
                userId: uid,
                cuil: cuit,
                actual: { firstName: (u as any).firstName, lastName: (u as any).lastName },
                arca: { nombre: resultado.nombre, apellido: resultado.apellido },
              });
              if (cambio) {
                // El cache local se actualiza para que el JSON que se archiva lleve el nombre nuevo.
                (u as any).firstName = resultado.nombre;
                (u as any).lastName = resultado.apellido;
                renombrado = { antes: cambio.antes, ahora: cambio.ahora };
              }
            }
          }
          respuestas.set(cuit, { resultado, renombrado });
        } catch (e: any) {
          respuestas.set(cuit, { error: e?.message || "Error al consultar AFIP" });
        }
      }),
    );
  }

  // Un resultado por CUIT, como antes; con varios CUIT por contrato, además, de quién es cada uno.
  const resultadoDe = new Map<string, ResultadoPorCuit>();
  for (const cuit of cuits) {
    const r = respuestas.get(cuit)!;
    const d = datosDeCuit.get(cuit)!;
    resultadoDe.set(
      cuit,
      r.error
        ? { cuit, tipo: d.tipo, titular: d.titular, error: r.error, contratosActualizados: 0 }
        : { cuit, tipo: d.tipo, titular: d.titular, estado: r.resultado!.estado, encontrado: r.resultado!.encontrado, denominacion: r.resultado!.denominacion, contratosActualizados: 0, cuitRepresentada: cfg.cuitRepresentada, ambiente: cfg.ambiente, raw: r.resultado!.raw, faultCode: r.resultado!.faultCode, faultString: r.resultado!.faultString, renombrado: r.renombrado },
    );
  }

  // 2) CADA CONTRATO, con lo que dieron SUS CUIT.
  const docsCache = new Map<string, any>(); // `${projectId}|${userId}` → documento UserProject
  // Los contratos cuya constancia quedó archivada en esta corrida: avanzan de estado al final.
  const archivados: Array<{ up: any; idx: number; cuits: string[] }> = [];
  for (const { t, cuits: suyos } of contratos) {
    // Si la consulta de alguno de sus CUIT falló, el contrato queda como estaba: no hay con qué decidir.
    if (suyos.some((c) => !respuestas.get(c.cuit)?.resultado)) continue;
    const key = `${t.projectId}|${t.userId}`;
    let up = docsCache.get(key);
    if (!up) {
      up = await UserProject.findOne({ projectId: t.projectId, userId: t.userId });
      if (!up) continue;
      docsCache.set(key, up);
    }
    if (t.contractIndex < 0 || t.contractIndex >= up.contracts.length) continue;

    const ahora = new Date();
    const detalle = suyos.map((c) => {
      const r = respuestas.get(c.cuit)!.resultado!;
      return { cuit: c.cuit, tipo: c.tipo, ...(c.titular ? { titular: c.titular } : {}), estado: r.estado, ...(r.denominacion ? { denominacion: r.denominacion } : {}), consultadaAt: ahora };
    });
    // Validado recién cuando TODOS sus CUIT dan activo.
    const estado = estadoCombinado(detalle.map((d) => d.estado));
    const principal = respuestas.get((suyos.find((c) => c.tipo === "personal") || suyos[0]).cuit)!.resultado!;

    // El JSON solo se archiva cuando AFIP confirma "activo": es justo lo que dispara el avance
    // automático de estado (estadoDropboxCronService.ts vigila esa misma carpeta). Es UN archivo por
    // contrato aunque tenga varios CUIT: un archivo de un tercero solo destrabaría el paso a medias.
    let subidaAt: Date | undefined;
    let dropboxPath: string | undefined;
    let dropboxSubido: boolean | undefined;
    let dropboxError: string | undefined;
    if (estado === "activo") {
      if (!dropboxCfg) {
        dropboxSubido = false;
        dropboxError = "Dropbox no está conectado para esta organización.";
      } else if (!carpetaConstancia) {
        dropboxSubido = false;
        dropboxError = 'No se encontró ninguna carpeta de Dropbox configurada como "Constancia de cuit" en Documentos → Configurar transición automática.';
      } else if (!up.contracts[t.contractIndex]?.empresaContratoId) {
        /*
          SIN EMPLEADORA NO SE ARCHIVA. La nomenclatura incluye `{{empresaCuit}}`, que sale de la
          empresa del contrato: sin ella el comprobante quedaría en Dropbox con un hueco donde va el
          CUIT de la empleadora, y ahí ya no se corrige. La consulta a ARCA sí se hizo y su resultado
          se devuelve; lo único que se frena es el archivado.
        */
        dropboxSubido = false;
        dropboxError = "El contrato no tiene Empresa del Contrato asignada, y su CUIT va en el nombre del comprobante. Elegí la empleadora y volvé a validar.";
      } else {
        try {
          const user = userById.get(t.userId);
          const contract = up.contracts[t.contractIndex];
          const nombreArchivo = await nombreArchivoDocumento({ tenantId: tenantObjectId, tipo: "ConstanciaCUIT", user, up, contract, docName: "ValidacionAFIP" });
          const cuitPrincipal = (suyos.find((c) => c.tipo === "personal") || suyos[0]).cuit;
          const contenido = Buffer.from(
            JSON.stringify(
              {
                cuit: cuitPrincipal,
                estado,
                encontrado: principal.encontrado,
                denominacion: principal.denominacion,
                consultadoEn: ahora.toISOString(),
                persona: { userId: t.userId, nombre: (user as any)?.firstName, apellido: (user as any)?.lastName },
                proyecto: { id: t.projectId, nombre: up.nombre_proyecto },
                contrato: { index: t.contractIndex, fechaAlta: contract?.fecha_alta_contrato, fechaBaja: contract?.fecha_baja_contrato },
                // Cada CUIT validado, marcado como personal o de tercero, con su respuesta de ARCA.
                cuits: suyos.map((c) => {
                  const r = respuestas.get(c.cuit)!.resultado!;
                  return { cuit: c.cuit, tipo: c.tipo, titular: c.titular, estado: r.estado, encontrado: r.encontrado, denominacion: r.denominacion, raw: r.raw };
                }),
                raw: principal.raw,
              },
              null,
              2,
            ),
          );
          const subida = await uploadFile(tenantId, dropboxCfg, `${carpetaConstancia.replace(/\/$/, "")}/${nombreArchivo}.json`, contenido);
          // `uploadFile` sube con autorename: se guarda el path que realmente devolvió Dropbox.
          dropboxPath = subida.path;
          subidaAt = new Date();
          dropboxSubido = true;
          archivados.push({ up, idx: t.contractIndex, cuits: suyos.map((c) => c.cuit) });
        } catch (e: any) {
          const det = e?.response?.data ? JSON.stringify(e.response.data) : e?.message || String(e);
          console.error(`AFIP: no se pudo archivar la constancia en Dropbox (CUIT ${suyos.map((c) => c.cuit).join(", ")}, carpeta "${carpetaConstancia}"):`, det);
          dropboxSubido = false;
          dropboxError = `No se pudo subir a Dropbox (carpeta "${carpetaConstancia}"): ${det}`;
        }
      }
    }

    up.contracts[t.contractIndex] = {
      ...(up.contracts[t.contractIndex] as any).toObject(),
      constanciaAfipEstado: estado,
      constanciaAfipConsultadaAt: ahora,
      constanciaAfipRaw: principal.raw,
      constanciaAfipCuits: detalle,
      ...(subidaAt ? { constanciaAfipDropboxSubidaAt: subidaAt, constanciaAfipDropboxPath: dropboxPath } : {}),
    } as any;
    up.markModified("contracts");
    for (const c of suyos) {
      const res_ = resultadoDe.get(c.cuit)!;
      res_.contratosActualizados++;
      res_.estadoDelContrato = estado;
      if (dropboxSubido !== undefined) res_.dropboxSubido = dropboxSubido;
      if (dropboxError) res_.dropboxError = dropboxError;
    }
  }
  const resultados = cuits.map((c) => resultadoDe.get(c)!);

  // Cada vínculo, por el servicio de escritura (D4): los contratos van a la colección `contratos`, en una transacción.
  await Promise.all([...docsCache.values()].map((up) => guardarVinculo(up)));

  /*
    CON LA CONSTANCIA ARCHIVADA EL TRÁMITE TERMINÓ: el contrato pasa YA al estado siguiente («Envío de
    documentación», la bandeja Generar Documentos). El escaneo de carpetas sigue existiendo para lo que
    se suba a mano; acá se le gana de mano con lo que ya se sabe.
  */
  let avanzados = 0;
  if (archivados.length > 0) {
    try {
      const destino = await estadoDestinoPorProposito("constancia_cuit");
      if (destino) {
        for (const a of archivados) {
          const r = await aplicarTransicion(a.up, a.idx, destino);
          if (r.aplicada) avanzados++;
          for (const cuit of a.cuits) {
            const res_ = resultadoDe.get(cuit);
            if (!res_) continue;
            // A dónde fue de verdad: lo que no se firma va a Contratos, y lo que ya estaba más adelante no se mueve.
            if (r.aplicada) {
              res_.estadoNuevo = r.estadoNuevo?.nombre || destino.name;
              if (r.estadoNuevo && r.estadoNuevo.nombre !== destino.name) res_.directoAContratos = true;
            } else if (r.motivo === "no_es_hacia_adelante") res_.estadoSinCambio = true;
            else res_.estadoNuevo = destino.name;
          }
        }
      }
    } catch (e: any) {
      console.error("AFIP: la constancia se archivó pero no se pudo avanzar el estado (lo hará el escaneo):", e?.message || e);
    }
  }

  return {
    resultados,
    consultados: cuits.length,
    sinCuit: sinCuit.length,
    contratosActualizados: resultados.reduce((acc, r) => acc + r.contratosActualizados, 0),
    avanzados,
  };
}

/**
 * Para un contrato que YA tiene el CUIT validado y la constancia archivada pero sigue en Constancia de
 * CUIT (validado antes de que el archivado avanzara el estado, o el escaneo todavía no pasó): lo pasa al
 * estado siguiente ahora. No consulta a ARCA ni vuelve a subir nada.
 */
export async function avanzarConstanciasArchivadas(tenantObjectId: Types.ObjectId, targets: TargetPadron[]): Promise<{ resultados: Array<TargetPadron & { ok: boolean; aplicada?: boolean; estado?: string; motivo?: string }>; avanzados: number }> {
  const projectIds = [...new Set(targets.map((t) => t.projectId))].filter((id) => Types.ObjectId.isValid(id));
  const proyectosDelTenant = new Set((await Project.find({ _id: { $in: projectIds }, tenantId: tenantObjectId }).select("_id").lean()).map((p: any) => String(p._id)));
  const destino = await estadoDestinoPorProposito("constancia_cuit");
  const resultados: Array<TargetPadron & { ok: boolean; aplicada?: boolean; estado?: string; motivo?: string }> = [];
  for (const t of targets) {
    if (!proyectosDelTenant.has(t.projectId) || !Types.ObjectId.isValid(t.userId)) {
      resultados.push({ ...t, ok: false, motivo: "El contrato no existe en esta cuenta." });
      continue;
    }
    const up: any = await UserProject.findOne({ projectId: t.projectId, userId: t.userId });
    const c: any = up?.contracts?.[t.contractIndex];
    if (!c) {
      resultados.push({ ...t, ok: false, motivo: "El contrato ya no existe." });
      continue;
    }
    if (c.constanciaAfipEstado !== "activo" || !c.constanciaAfipDropboxSubidaAt) {
      resultados.push({ ...t, ok: false, motivo: "El CUIT no está validado y archivado: hay que validarlo primero." });
      continue;
    }
    if (!destino) {
      resultados.push({ ...t, ok: false, motivo: "No hay un estado con la carpeta «Constancia de cuit» configurada (Documentos → Configurar transición automática)." });
      continue;
    }
    const r = await aplicarTransicion(up, t.contractIndex, destino);
    resultados.push({ ...t, ok: true, aplicada: r.aplicada, estado: destino.name });
  }
  return { resultados, avanzados: resultados.filter((r) => r.aplicada).length };
}
