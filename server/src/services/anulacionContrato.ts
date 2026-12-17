import { Types, type ClientSession } from "mongoose";
import { ContratoAnulado } from "../models/ContratoAnulado.js";
import { Project } from "../models/Project.js";
import { User } from "../models/User.js";
import { esLapida, lapidaDe, quedanContratosSiSeAnula } from "../utils/anulacionContrato.js";
import { sacarDelEquipo } from "./contratoDeSolicitud.js";
import { referenciasDeContrato, type ReferenciasDeContrato } from "./referenciasContrato.js";
import { conElVinculoEnLaSesion, enTransaccionUnica } from "./escrituraContratos.js";
import { sincronizarContratosDeVinculos } from "./contratosAlDia.js";
import { resincronizarPorContratoSinFallar } from "./compensatorios/desdeNovedades.js";

/*
  ANULAR UN CONTRATO (etapa 2b, 18/11/2026). Reemplaza al borrado físico: ver `utils/anulacionContrato.ts`.

  Todo en UNA transacción (servicio de escritura, D4): el ARCHIVO (el contrato entero en
  `contratos_anulados`), la lápida o el borrado del vínculo, la auditoría y la colección `contratos`. Si
  algo falla, no queda nada: ni un archivo de un contrato que sigue vivo, ni una lápida sin archivo. El
  índice único por `contratoKey` impide archivar dos veces el mismo contrato.

  Si no queda ningún contrato de verdad en el vínculo, la persona sale del equipo (su configuración y su
  coordinación) y el vínculo queda INACTIVO con su lápida, en vez de borrarse (D3, paso 4; ver
  `vinculosInactivos.ts`): conserva su `_id`, así lo que apunta a él lo sigue encontrando, y si la
  persona vuelve al proyecto se reactiva. El archivo lo dice con `vinculoInactivado`. Hasta el
  15/12/2026 el vínculo se borraba (`vinculoEliminado`).
*/

export interface QuienAnula {
  tenantId?: Types.ObjectId | string | null;
  por?: Types.ObjectId | string | null;
  porNombre?: string;
}

export class AnulacionInvalida extends Error {}

export async function anularContrato(
  o: QuienAnula & {
    up: any;
    idx: number;
    motivo: string;
    origen: "panel" | "borrar_solicitud" | "delete_deprecado" | "script";
    session?: ClientSession | null;
    /** Si era el último contrato: el vínculo queda inactivo pero la persona sigue en el equipo (copias de coordinadores). */
    conservarEnElEquipo?: boolean;
  },
  /** Inyectable para probar sin base. */
  deps: {
    referencias?: (upId: any, idx: number) => Promise<Pick<ReferenciasDeContrato, "totalBloqueantes" | "textoBloqueantes">>;
    transaccion?: <T>(session: ClientSession | null | undefined, fn: (session: ClientSession | null) => Promise<T>) => Promise<T>;
    sincronizar?: (ids: unknown[], session: ClientSession | null) => Promise<unknown>;
  } = {},
): Promise<{ contratoKey: string; vinculoEliminado: boolean; vinculoInactivado: boolean }> {
  const { up, idx } = o;
  const contratos: any[] = up.contracts || [];
  if (!Number.isInteger(idx) || idx < 0 || idx >= contratos.length) throw new AnulacionInvalida("Contrato no encontrado");
  const actual = contratos[idx];
  if (esLapida(actual)) throw new AnulacionInvalida("Este contrato ya está anulado.");
  /*
    UN ALTA YA PRESENTADA EN ARCA NO SE ANULA ACÁ. Su marca (`altaArcaPresentada`) es lo que impide dar
    otra alta de la misma persona con la misma empleadora (`altasVigentes.ts`) y lo que espera su
    constancia. Anularla la borraría de esos controles mientras ARCA la sigue teniendo. Primero la baja en
    ARCA (etapa 3).
  */
  const resultadoArca = String(actual?.altaArcaPresentada?.resultado || "");
  if (["presentada", "indeterminado", "presentando"].includes(resultadoArca)) {
    throw new AnulacionInvalida(resultadoArca === "presentando" ? "Este contrato se está presentando en ARCA ahora mismo: no se puede anular." : "Este contrato ya tiene el alta presentada en ARCA: no se puede anular. Hay que darle la baja.");
  }
  const motivo = String(o.motivo || "").trim();
  if (!motivo) throw new AnulacionInvalida("Falta el motivo de la anulación.");
  // Un recibo de sueldo o una renovación no pueden quedar colgados de un contrato anulado (ver `referenciasContrato.ts`).
  const refs = await (deps.referencias || referenciasDeContrato)(up._id, idx);
  if (refs.totalBloqueantes > 0) throw new AnulacionInvalida(`Antes de anularlo hay que mover o resolver lo que depende de este contrato: ${refs.textoBloqueantes}.`);

  const contrato: Record<string, any> = typeof actual?.toObject === "function" ? actual.toObject() : { ...actual };
  // Un contrato todavía sin clave (antes del backfill) recibe una acá: la lápida y el archivo tienen que compartirla.
  const contratoKey = contrato.contratoKey ? new Types.ObjectId(String(contrato.contratoKey)) : new Types.ObjectId();
  const anuladoEl = new Date();
  const por = o.por && Types.ObjectId.isValid(String(o.por)) ? new Types.ObjectId(String(o.por)) : null;
  const vinculoInactivado = !quedanContratosSiSeAnula(contratos, idx);
  // Quién, con nombre: el token sólo trae el id, y el archivo tiene que poder leerse sin cruzar tablas.
  let porNombre = o.porNombre || "";
  if (!porNombre && por) {
    const u: any = await User.findById(por).select("firstName lastName email metadata.fullName").lean().catch(() => null);
    porNombre = u ? u.metadata?.fullName || `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email || "" : "";
  }

  const transaccion = deps.transaccion ?? enTransaccionUnica;
  const sincronizar = deps.sincronizar ?? ((ids: unknown[], session: ClientSession | null) => sincronizarContratosDeVinculos(ids, { session }));
  await transaccion(o.session ?? null, (session) =>
    conElVinculoEnLaSesion(up, session, async () => {
      await ContratoAnulado.create(
        [
          {
            tenantId: o.tenantId && Types.ObjectId.isValid(String(o.tenantId)) ? new Types.ObjectId(String(o.tenantId)) : null,
            userProjectId: up._id,
            userId: up.userId,
            projectId: up.projectId,
            contratoKey,
            posicion: idx,
            contrato: { ...contrato, contratoKey },
            anuladoEl,
            anuladoPor: por,
            anuladoPorNombre: porNombre,
            motivo,
            origen: o.origen,
            vinculoInactivado,
          },
        ],
        session ? { session } : {},
      );
      up.contracts[idx] = lapidaDe(contrato, contratoKey, { el: anuladoEl, por, porNombre, motivo });
      up.markModified("contracts");
      if (vinculoInactivado) {
        up.inactivoDesde = anuladoEl;
        up.inactivoMotivo = "Se anuló su último contrato.";
      }
      await up.save(session ? { session } : {});
      if (vinculoInactivado && !o.conservarEnElEquipo) await sacarDelEquipo(up.projectId, up.userId, session);
      // Un coordinador sigue en el equipo sin vínculo, con su contrato de otro proyecto (`miembrosSinVinculo`).
      if (vinculoInactivado && o.conservarEnElEquipo) await Project.updateOne({ _id: up.projectId }, { $addToSet: { miembrosSinVinculo: up.userId } }, session ? { session } : {});
      await sincronizar([up._id], session);
    }),
  );
  // Si era un contrato de franco, el compensatorio de esos días deja de corresponder (16/12/2026).
  resincronizarPorContratoSinFallar(o.tenantId, up.projectId, contrato, o.por ? String(o.por) : null);
  console.log(`[anular-contrato] ${up._id}#${idx} (clave ${contratoKey}) anulado por ${porNombre || o.por || "?"} desde ${o.origen}${vinculoInactivado ? "; era el último: el vínculo quedó inactivo" : ""}. Motivo: ${motivo}`);
  // `vinculoEliminado` queda en la respuesta por compatibilidad: ya no se borra ninguno.
  return { contratoKey: String(contratoKey), vinculoEliminado: false, vinculoInactivado };
}
