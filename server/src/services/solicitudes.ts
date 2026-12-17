import { ClientSession, Types } from "mongoose";
import { cuitEsValido } from "../compartido/cuit.js";
import { Persona } from "../models/Persona.js";
import { Project } from "../models/Project.js";
import { Solicitud } from "../models/Solicitud.js";
import { datosDeCuentas } from "./cuentas.js";
import { Role } from "../models/Role.js";
import UserProject from "../models/UserProject.js";
import { conContratos } from "./contratosDeVinculos.js";
import { fechaISO } from "../utils/contratoVigencia.js";
import { RenovacionContrato } from "../models/RenovacionContrato.js";
import { claveEnPosicion } from "../utils/identidadContrato.js";
import { olvidarContratosPorVencer } from "./contratosPorVencer.js";
import { guardarSolicitudEnDropbox } from "./espejoDropboxSolicitudes.js";
import { NOVEDAD_SOLICITUD, nombreDePersona, notificar, responsablesDeProyectos } from "./novedadesNotificaciones.js";
import { pedidoDesdeSolicitud, superposicionesDeAlta } from "./superposicion.js";
import { fichaDeSolicitud, proyectoDeSolicitud, solicitudDesdeFicha } from "./solicitudesDeContratacion.js";

export { etapasFichaDeSolicitud } from "../compartido/fichaDeSolicitud.js";
export { cambiosDeSolicitud, fichaDeSolicitud, proyectoDeSolicitud, solicitudDesdeFicha } from "./solicitudesDeContratacion.js";
export type { FichaDeSolicitud } from "./solicitudesDeContratacion.js";
import { nombreParaComparar, nombresCoinciden } from "../compartido/nombresCoinciden.js";
import { User } from "../models/User.js";

/*
  CREAR UNA SOLICITUD DE CONTRATACIÓN: lo que hace el server además de guardar el documento.

  Lo usan `POST /users` (una solicitud desde el formulario del móvil) y el alta masiva de una plantilla
  de equipo (`services/plantillasEquipo.ts`). Tiene que ser LO MISMO en los dos caminos —mismo estado
  inicial, mismos sellos del server, mismos avisos—, así que vive una sola vez, acá. Está partido en
  «antes de guardar» y «después de guardar» porque el alta masiva guarda todo en una transacción y los
  efectos (avisos a otros, renovaciones) van recién cuando todo quedó guardado.
*/

/**
 * ANTES DE GUARDAR: valida lo que el server exige y pone lo que sólo el server pone. Modifica
 * `metadata`. Devuelve el motivo del rechazo, o `null` si se puede guardar.
 */
export async function prepararSolicitudNueva(tenantId: Types.ObjectId, creadorId: string, metadata: any): Promise<string | null> {
  /*
    UNA SOLICITUD DE ALTA NUEVA TRAE ÁREA Y TURNO.

    Es lo que precarga el wizard de aprobación: sin eso llega vacía y quien aprueba tiene que elegir
    el área sabiendo menos que quien pidió el alta. La pantalla ya lo exige; esto es para que no se
    pueda saltear llamando al API. Sólo al CREAR: editar una solicitud vieja o aprobarla no se frena.
  */
  const asignaciones = metadata.areaShiftAssignments;
  const tieneAreaYTurno = Array.isArray(asignaciones) && asignaciones.some((a: any) => a?.areaId && Array.isArray(a.shiftIds) && a.shiftIds.length > 0);
  if (!tieneAreaYTurno) return "La solicitud tiene que traer el área y el turno de la persona.";

  // Toda solicitud de alta nace "pendiente" (ciclo de vida tipo Pedido).
  metadata.solicitudStatus = "pendiente";

  // Quién la pidió, puesto por el servidor: es a quien se le avisa cómo terminó. Nunca del body.
  // La solicitud tiene estado propio, independiente del estado de la persona.
  metadata.solicitudCreadaPor = new Types.ObjectId(String(creadorId));
  metadata.activo = false;
  /*
    LA FOTO DE LOS AVISOS DE SUPERPOSICIÓN, para quien la aprueba: si al pedirla la persona ya tenía
    algo en esas fechas u horario, el que aprueba lo ve en el detalle sin tener que buscarlo. La pone
    el server (nunca del body) y sirve igual para el alta individual y la masiva.
  */
  metadata.avisosSuperposicion = await superposicionesDeAlta(tenantId, metadata.solicitudUserId ? String(metadata.solicitudUserId) : undefined, pedidoDesdeSolicitud(metadata));
  return null;
}

export class ErrorSolicitud extends Error {
  readonly status = 400;
}

/** Guarda una solicitud pendiente para una persona ya registrada en el padrón del tenant. */
export async function crearSolicitud(tenantId: Types.ObjectId, creadorId: string, metadata: Record<string, any>, session?: ClientSession) {
  const { personaId, projectId } = solicitudDesdeFicha(tenantId, metadata);
  if (!personaId) throw new ErrorSolicitud("Elegí una persona ya registrada en el padrón.");
  if (!projectId || !await Project.exists({ _id: projectId, tenantId }).session(session ?? null)) {
    throw new ErrorSolicitud("Elegí un proyecto de este espacio para la solicitud.");
  }
  const persona = await Persona.findOne({ tenantId, $or: [{ _id: personaId }, { origenIds: personaId }] }).session(session ?? null).lean();
  if (!persona) throw new ErrorSolicitud("Elegí una persona ya registrada en el padrón.");
  if (!persona.cuit || !cuitEsValido(persona.cuit)) throw new ErrorSolicitud("La persona tiene que tener un CUIT válido para solicitar el alta.");

  const nombre = String(persona.perfil?.fullName || [persona.nombre, persona.apellido].filter(Boolean).join(" ")).trim();
  const meta = { ...metadata, fullName: nombre, projectIds: [projectId], solicitudUserId: persona._id, solicitudCreadaPor: undefined };
  const rechazo = await prepararSolicitudNueva(tenantId, creadorId, meta);
  if (rechazo) throw new ErrorSolicitud(rechazo);

  const datos = solicitudDesdeFicha(tenantId, meta);
  datos.historial = { creadaPor: new Types.ObjectId(creadorId) };
  const [solicitud] = await Solicitud.create([datos], { session });
  return fichaDeSolicitud(solicitud.toObject(), persona);
}

/**
 * EL NOMBRE DE LA SOLICITUD TIENE QUE SER EL DE LA PERSONA A LA QUE APUNTA (15/12/2026).
 *
 * Al aprobar, el contrato va a la ficha de `solicitudUserId`, pero todas las pantallas muestran el nombre.
 * Si no coinciden, el contrato termina en otra persona sin que nadie lo vea (13 casos en noviembre, ver
 * `compartido/nombresCoinciden.ts`). Devuelve el motivo del rechazo, o `null`.
 */
export async function personaDeLaSolicitudNoCoincide(tenantId: Types.ObjectId, metadata: any): Promise<string | null> {
  const id = metadata?.solicitudUserId;
  if (!id || !Types.ObjectId.isValid(String(id))) return null;
  const persona: any = await User.findOne({ _id: id, tenantId }).select("firstName lastName metadata.fullName").lean();
  if (!persona) return "La persona elegida en la solicitud no existe.";
  const enLaSolicitud = String(metadata?.fullName || "").trim();
  if (nombresCoinciden(enLaSolicitud, nombreParaComparar(persona))) return null;
  return `La solicitud dice «${enLaSolicitud}» pero está vinculada a ${nombreParaComparar(persona)}. Volvé a elegir la persona antes de guardar.`;
}

/** El rol por defecto del tenant, que es con el que nace un alta que no pide otro. */
export async function rolesPorDefecto(tenantId: Types.ObjectId, session?: ClientSession): Promise<string[]> {
  const defaultRole = await Role.findOne({ tenantId, isDefault: true }).session(session || null);
  if (!defaultRole) {
    console.warn(`[User Creation] No default role found for tenant: ${tenantId}`);
    return [];
  }
  console.log(`[User Creation] Assigning default role: ${defaultRole.name} (${defaultRole._id})`);
  return [(defaultRole._id as any).toString()];
}

/** Editada una solicitud, su registro en Dropbox se reescribe: si no, seguiría diciendo lo pedido al principio. */
export function efectosDeSolicitudEditada(tenantId: Types.ObjectId, user: any, nombreAnterior?: string): void {
  const creadorId = user?.metadata?.solicitudCreadaPor;
  void ((creadorId ? datosDeCuentas([creadorId], tenantId).then((m) => m.get(String(creadorId)) ?? null) : Promise.resolve(null)) as Promise<any>)
    .catch(() => null)
    .then((c) =>
      guardarSolicitudEnDropbox({ tenantId: String(tenantId), solicitud: user, creador: creadorId ? { id: String(creadorId), nombre: `${c?.firstName || ""} ${c?.lastName || ""}`.trim() } : null, nombreAnterior }),
    );
}

/**
 * DESPUÉS DE GUARDAR: lo que la solicitud dispara afuera. Cada efecto con su propio catch donde hace
 * falta: la solicitud ya existe, y eso es lo que no se puede perder.
 */
export async function efectosDeSolicitudNueva(tenantId: Types.ObjectId, creadorId: string, user: any): Promise<void> {
  // El registro en Dropbox: en segundo plano, una falla ahí no toca la solicitud.
  void (datosDeCuentas([creadorId], tenantId).then((m) => m.get(String(creadorId)) ?? null) as Promise<any>)
    .catch(() => null)
    .then((c) => guardarSolicitudEnDropbox({ tenantId: String(tenantId), solicitud: user, creador: { id: String(creadorId), nombre: `${c?.firstName || ""} ${c?.lastName || ""}`.trim() } }));

  /*
    RENOVACIÓN DE UN CONTRATO POR VENCER: se anota la decisión, y con eso el contrato sale de «Por
    vencer» (ver `services/contratosPorVencer.ts`). Va DESPUÉS de guardar la solicitud: anotada antes,
    un guardado fallido sacaría el contrato de la lista sin que nadie lo haya renovado.
  */
  const renovacionDe: any = user.metadata?.esRenovacion ? user.metadata?.renovacionDe : null;
  if (renovacionDe?.userProjectId && renovacionDe?.fechaBajaContrato) {
    try {
      const personaId = user.metadata?.solicitudUserId;
      const projectId = proyectoDeSolicitud(user.metadata?.projectIds);
      const vinculo = personaId && projectId
        ? await UserProject.findOne({ _id: renovacionDe.userProjectId, userId: personaId, projectId }).select("userId projectId").lean()
        : null;
      // Sus contratos, de la colección `contratos` (D3).
      const up: any = vinculo ? (await conContratos([vinculo], ["fecha_baja_contrato", "estadoContrato", "contratoKey"]))[0] : null;
      if (up) {
        const quien = (await datosDeCuentas([creadorId], tenantId)).get(String(creadorId)) ?? null;
        /*
          QUÉ CONTRATO (04/11/2026). La decisión se guardaba sin `indiceContrato`, o sea en 0, y la lista
          la busca por la posición real: renovar un contrato que no era el primero de la asignación no lo
          sacaba de «Renovaciones». La app nueva manda la posición; la vieja no, y entonces se busca el
          único contrato de la asignación que termina ese día.
        */
        const fecha = String(renovacionDe.fechaBajaContrato);
        let indiceContrato = Number(renovacionDe.indiceContrato);
        if (!Number.isInteger(indiceContrato) || indiceContrato < 0) {
          const conEsaBaja = ((up.contracts || []) as any[]).flatMap((c, i) => (fechaISO(c.fecha_baja_contrato) === fecha ? [i] : []));
          indiceContrato = conEsaBaja.length === 1 ? conEsaBaja[0] : 0;
        }
        await RenovacionContrato.updateOne(
          { tenantId, userProjectId: up._id, fechaBajaContrato: fecha, indiceContrato },
          {
            $set: {
              userId: up.userId,
              projectId: up.projectId,
              decision: "renovar",
              // Etapa 2c: la clave del contrato que se renueva, en la decisión y en la solicitud.
              contratoKey: claveEnPosicion(up.contracts, indiceContrato),
              solicitudId: user._id,
              decididoPor: new Types.ObjectId(creadorId),
              decididoPorNombre: `${quien?.firstName || ""} ${quien?.lastName || ""}`.trim(),
              decididoEl: new Date(),
            },
          },
          { upsert: true },
        );
        const clave = claveEnPosicion(up.contracts, indiceContrato);
        if (clave) {
          await Solicitud.updateOne(
            { _id: user._id, tenantId, "renovacionDe.userProjectId": renovacionDe.userProjectId, "renovacionDe.fechaBajaContrato": renovacionDe.fechaBajaContrato },
            { $set: { "renovacionDe.indiceContrato": indiceContrato, "renovacionDe.contratoKey": clave } },
          );
        }
        olvidarContratosPorVencer();
      }
    } catch (e) {
      console.error("[RENOVACION] No se pudo anotar la renovación del contrato:", e);
    }
  }

  /*
    AVISAR QUE ENTRÓ UNA SOLICITUD, a quien la tiene que aprobar.

    Va al coordinador del proyecto (el responsable): es quien la aprueba desde el escritorio. No se
    avisa a quien la acaba de cargar: ya sabe.
  */
  // Los proyectos de una solicitud vienen en `metadata`; los de un alta normal, en la raíz.
  const proyectos = [...((user.metadata?.projectIds || []) as any[]), ...((user.projectIds || []) as any[])];
  await notificar({
    tenantId,
    destinatarios: await responsablesDeProyectos(tenantId, proyectos),
    type: NOVEDAD_SOLICITUD,
    title: user.metadata?.esRenovacion ? "Renovación de contrato pedida" : "Nueva solicitud de contratación",
    refId: user._id as Types.ObjectId,
    message: `${nombreDePersona(user)} · pedida por ${nombreDePersona((await datosDeCuentas([creadorId], tenantId)).get(String(creadorId)))}`,
    excepto: creadorId,
  });
}
