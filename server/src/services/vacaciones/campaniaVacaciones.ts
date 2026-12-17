import { Types } from "mongoose";
import { CampaniaVacaciones, InvitacionVacaciones, type ICampaniaVacaciones, type IInvitacionVacaciones } from "../../models/CampaniaVacaciones.js";
import { Vacation, type IVacation } from "../../models/Vacation.js";
import { VacationConfig } from "../../models/VacationConfig.js";
import { perfilesDePersonas } from "../perfilesDePersonas.js";
import { Project } from "../../models/Project.js";
import { Client } from "../../models/Client.js";
import { RoleFrame } from "../../models/RoleFrame.js";
import { etiquetaCentroCostoDe, resolverCentroCostoDeProyectos } from "../centroCostoDeProyectos.js";
import { Notification } from "../../models/Notification.js";
import { esContratoVigente, hoyArgentina } from "../../utils/contratoVigencia.js";
import { contratosQueRigenDeLasPersonas } from "../../utils/contratosQueRigen.js";
import { diasHasta, fechaCorta, sumarDias } from "../../compartido/planVacaciones/fechas.js";
import { anticipacionPara } from "../../compartido/vacaciones/anticipacion.js";
import { quienesRevisan } from "../../compartido/vacaciones/etapaDeAprobacion.js";
import { cadenaDeAprobacion } from "./cadenaDeAprobacion.js";
import { normalizarVentana, rangoPermitido } from "../../compartido/ventanaGoce.js";
import {
  ETIQUETA_ESTADO,
  OTORGADOS,
  PUEDE_PROPONER,
  RESUELTOS,
  TEXTO_MOTIVO_NO_INVITAR,
  alertasDeInvitacion,
  alertasDeLanzamiento,
  contarDiasTramo,
  estadoVisible,
  fechaLimite as calcularFechaLimite,
  motivoDeNoInvitar,
  normalizarConfigCampania,
  anticipacionDeLaPersona,
  errorAlEliminarCampania,
  errorAlResetearCampania,
  seRespetaAlResetear,
  ESTADOS_QUE_SE_RESPETAN_AL_RESETEAR,
  errorDeNombreDeCampania,
  lanzadaQueBloquea,
  nombreLibre,
  nombrePorDefecto,
  ordenarCampanias,
  parametrosParaCopiar,
  textoLanzadaQueBloquea,
  errorDeVentanaDeCampania,
  normalizarDiasDeInicio,
  normalizarTiposContrato,
  textoDiasDeInicio,
  primerInicioPosible,
  primerInicioPropuesto,
  sugerirTramoUnico,
  validarOtorgamiento,
  validarPropuesta,
  ventanaDeLaTemporada,
  type MotivoNoInvitar,
  type PoblacionPorTipo,
  type Tramo,
} from "../../compartido/vacaciones/campania.js";
import { NOVEDAD_CAMPANIA_INVITACION, NOVEDAD_CAMPANIA_RECORDATORIO, NOVEDAD_VACACION_OTORGADA, notificar } from "../novedadesNotificaciones.js";
import { saldosDeVacaciones } from "./saldos.js";
import { equipoDeLasPersonas } from "./equipoDeLasPersonas.js";
import { cargarCatalogoDeTipos, lectorDeTiposDeContrato, tiposSinVacacionesDe } from "./tiposDeContrato.js";
import { ErrorVacacion, adjustBalanceOnRequestChange, configsEfectivasEnLote, crearVacacionParaPersona, preAprobarVacacion } from "./crearVacacion.js";
import { aprobarComoAdmin, iniciarAprobacion } from "./aprobacionPorEtapas.js";
import { fechasBloqueadas } from "./solapamiento.js";
import { Holiday } from "../../models/Holiday.js";
import { DiasPorCampania } from "../../models/DiasPorCampania.js";
import { DocumentoGenerado } from "../../models/DocumentoGenerado.js";
import { DropboxSignEnvio } from "../../models/DropboxSignEnvio.js";
import fs from "node:fs";
import path from "node:path";
import { User } from "../../models/User.js";

/**
 * LA ANTICIPACIÓN PARA LO QUE ELIGE LA PERSONA, la de ESTA campaña (07/12/2026: se edita en la campaña). Una campaña
 * de antes del campo usa la de la configuración.
 */
async function anticipacionDeLaCampania(tid: Types.ObjectId, c: { anticipacionPersonaDias?: number | null }): Promise<number> {
  if (typeof c.anticipacionPersonaDias === "number") return Math.max(0, c.anticipacionPersonaDias);
  const config: any = await VacationConfig.findOne({ tenantId: tid }).select("campania").lean();
  return anticipacionDeLaPersona(normalizarConfigCampania(config?.campania));
}

/**
 * LA QUE RIGE HOY PARA LO QUE ELIGE LA PERSONA (08/12/2026, decisión del usuario: «misma regla + aviso»): la mayor
 * entre la de la campaña y la anticipación general de Configuración › Vacaciones (con sus escalones según el día del
 * pedido, `compartido/vacaciones/anticipacion.ts`). Una sola regla para la campaña y para los pedidos sueltos.
 */
async function anticipacionQueRige(tid: Types.ObjectId, c: { anticipacionPersonaDias?: number | null }): Promise<number> {
  const [propia, config] = await Promise.all([anticipacionDeLaCampania(tid, c), VacationConfig.findOne({ tenantId: tid }).select("anticipacionMinimaDias anticipacionEscalones").lean() as Promise<any>]);
  return Math.max(propia, anticipacionPara(hoyArgentina(), config?.anticipacionEscalones, config?.anticipacionMinimaDias));
}

/**
 * LOS FERIADOS DE LA VENTANA DE LA CAMPAÑA (YYYY-MM-DD), de Configuración › Feriados. Con días de inicio fijados, un
 * inicio que cae feriado se corre al día hábil siguiente (06/12/2026, ver `puedeEmpezar`). Un mes de más al final:
 * el día hábil siguiente de un feriado del último día puede caer después.
 */

async function feriadosDeLaCampania(tid: Types.ObjectId, c: { ventanaDesde: string; ventanaHasta: string }): Promise<string[]> {
  const filas: any[] = await Holiday.find({ tenantId: tid, date: { $gte: new Date(`${c.ventanaDesde}T00:00:00Z`), $lte: new Date(`${sumarDias(c.ventanaHasta, 31)}T23:59:59Z`) } })
    .select("date")
    .lean();
  return [...new Set(filas.map((h) => new Date(h.date).toISOString().slice(0, 10)))].sort();
}
import { estadoDelTurnoDe, recalcularTurnos } from "./turnosDeEleccion.js";
import { habilitarAccesoPorInvitacion } from "../cuentas.js";
import { proyectosDePersonas } from "../vinculos.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * CAMPAÑA DE GOCE DE VACACIONES (15/11/2026): el circuito
 * ═══════════════════════════════════════════════════════════════════════
 *
 *  1. El admin crea la campaña (borrador), elige a qué tipos de contrato invita y ve las alertas de
 *     plazo; al lanzarla se invita a cada persona activa con días disponibles (y con su contrato vigente
 *     en la empresa de cómputo de uno de esos tipos), con fecha límite (hoy + plazo).
 *  2. La persona acusa recibo y propone uno o más tramos desde la app: cada tramo es una `Vacation`
 *     (`origen: "campania"`) que sube por la jerarquía Supervisor → Coordinador → Admin.
 *  3. Al aprobar el admin el último tramo, queda el aviso por escrito (los PDF) y la persona acusa recibo.
 *  4. Si no eligió a tiempo, el barrido la marca vencida y el sistema le sugiere UN TRAMO ÚNICO; el admin
 *     lo mueve si quiere y lo confirma: se otorga y se notifica igual. NUNCA se paga en lugar de gozar.
 *
 * Las reglas puras están en `compartido/vacaciones/campania.ts`.
 */

const iso = (d: Date | string) => new Date(d).toISOString().slice(0, 10);
const oid = (x: unknown) => new Types.ObjectId(String(x));
const paso = (accion: string, porUserId?: string | null, detalle?: string) => ({ accion, porUserId: porUserId && Types.ObjectId.isValid(porUserId) ? oid(porUserId) : null, at: new Date(), detalle });
const ventanaDe = (c: Pick<ICampaniaVacaciones, "ventanaDesde" | "ventanaHasta">) => ({ desde: c.ventanaDesde, hasta: c.ventanaHasta });
const periodoTexto = (t: Tramo) => `del ${fechaCorta(t.desde)} al ${fechaCorta(t.hasta)}`;

/** El texto del aviso por escrito del otorgamiento (queda guardado en la invitación, junto con los PDF). */
function textoDeOtorgamiento(c: ICampaniaVacaciones, nombre: string, tramos: (Tramo & { dias: number })[], asignadaPorEmpresa: boolean): string {
  const detalle = tramos.map((t) => `${periodoTexto(t)} (${t.dias} días)`).join("; ");
  return (
    `${nombre}: se le comunica el otorgamiento de sus vacaciones anuales del período ${c.anio}, ${detalle}.` +
    (asignadaPorEmpresa ? " No habiendo elegido fechas dentro del plazo de la campaña, la empresa las fija en un tramo único." : " Corresponden a las fechas que usted propuso.") +
    ` Esta comunicación se cursa por escrito con al menos ${c.avisoMinimoDias} días de anticipación al inicio (LCT, art. 154).`
  );
}

/* ─────────────────────────── Carga ─────────────────────────── */

export async function cargarCampania(tid: Types.ObjectId, id: string) {
  if (!Types.ObjectId.isValid(id)) throw new ErrorVacacion("Campaña inválida", 400);
  const c = await CampaniaVacaciones.findOne({ _id: id, tenantId: tid });
  if (!c) throw new ErrorVacacion("Campaña no encontrada", 404);
  return c;
}

/**
 * LAS REGLAS DE ELECCIÓN QUE RIGEN PARA UNA PERSONA (10/12/2026): las de la campaña, salvo que el administrador le
 * haya prendido «Elige libre» (`eleccionLibre`): entonces empieza cualquier día de la semana. El tramo mínimo y
 * los módulos de la campaña le siguen rigiendo (10/12/2026, pedido del usuario), también en el calendario de la app.
 * Todo lo que valida o arma tramos de la persona pasa por acá.
 */
export function reglasDeEleccion(c: { minDiasPorTramo: number; diasDeInicio?: number[] | null }, inv: { eleccionLibre?: boolean | null }): { minDiasPorTramo: number; diasDeInicio: number[] } {
  return { minDiasPorTramo: c.minDiasPorTramo, diasDeInicio: inv?.eleccionLibre ? [] : normalizarDiasDeInicio(c.diasDeInicio) };
}

async function cargarInvitacion(tid: Types.ObjectId, campaniaId: string, invId: string) {
  if (!Types.ObjectId.isValid(invId)) throw new ErrorVacacion("Invitación inválida", 400);
  const inv = await InvitacionVacaciones.findOne({ _id: invId, tenantId: tid, campaniaId });
  if (!inv) throw new ErrorVacacion("Invitación no encontrada", 404);
  return inv;
}

/** Los días que le quedan HOY del año de la campaña (cambian si pidió vacaciones por otra vía). */
async function diasAhora(tid: Types.ObjectId, userId: string, anio: number): Promise<number> {
  const [f] = await saldosDeVacaciones(String(tid), tid, anio, { userIds: [userId] });
  return Math.max(0, Number(f?.display?.available ?? 0));
}

/* ─────────────────────────── Admin ─────────────────────────── */

/**
 * UN BORRADOR NUEVO. Desde el 07/12/2026 se pueden crear todos los que se quiera en una temporada, aunque haya una
 * lanzada (sólo no se repite el nombre entre las no cerradas: sin nombre, «Vacaciones 2026/27», «… (2)», …). Con
 * `copiarDe`, los parámetros (ventana, plazos, anticipación, días de inicio, tipos) salen de esa campaña y no de
 * Configuración; nunca se copian invitaciones ni la fecha límite (se calcula al lanzar). No avisa a nadie.
 */
export async function crearCampania(tid: Types.ObjectId, actorId: string, body: { nombre?: string; copiarDe?: string | null }) {
  const config: any = await VacationConfig.findOne({ tenantId: tid }).lean();
  const cfg = normalizarConfigCampania(config?.campania);
  if (!cfg.activa) throw new ErrorVacacion("La campaña de goce está desactivada: activala en Configuración › Vacaciones › Campaña de goce.");
  const hoy = hoyArgentina();
  let parametros: ReturnType<typeof parametrosParaCopiar>;
  if (body.copiarDe) {
    parametros = parametrosParaCopiar(await cargarCampania(tid, String(body.copiarDe)));
  } else {
    // La ventana de la configuración de la campaña (por defecto, del 1/10 al 30/4 del año siguiente), no la de Ventana Anual.
    const ventana = ventanaDeLaTemporada(hoy, { inicio: cfg.ventanaInicio, fin: cfg.ventanaFin });
    parametros = { anio: Number(ventana.desde.slice(0, 4)), ventanaDesde: ventana.desde, ventanaHasta: ventana.hasta, plazoParaDefinirDias: cfg.plazoParaDefinirDias, avisoMinimoDias: cfg.avisoMinimoDias, minDiasPorTramo: cfg.minDiasPorTramo, diasDeInicio: cfg.diasDeInicio, tiposContratoInvitar: cfg.tiposContratoInvitar, anticipacionPersonaDias: anticipacionDeLaPersona(cfg) };
  }
  const { anio } = parametros;
  const existentes: any[] = await CampaniaVacaciones.find({ tenantId: tid, anio }).select("anio nombre estado").lean();
  const pedido = String(body.nombre || "").trim();
  const nombre = pedido || nombreLibre(nombrePorDefecto(anio), anio, existentes);
  const errorNombre = errorDeNombreDeCampania(nombre, anio, existentes);
  if (errorNombre) throw new ErrorVacacion(errorNombre);
  const campania = await CampaniaVacaciones.create({ tenantId: tid, ...parametros, nombre, estado: "borrador", creadaPor: oid(actorId) });
  return { campania, alertas: alertasDeLanzamiento({ hoy, plazoDias: parametros.plazoParaDefinirDias, avisoDias: parametros.avisoMinimoDias, ventana: { desde: parametros.ventanaDesde, hasta: parametros.ventanaHasta } }) };
}

/** La otra campaña lanzada de la temporada, si hay (una sola lanzada por temporada, 07/12/2026). */
async function otraLanzadaDe(tid: Types.ObjectId, c: { _id: unknown; anio: number }) {
  const existentes: any[] = await CampaniaVacaciones.find({ tenantId: tid, anio: c.anio, estado: "lanzada" }).select("anio nombre estado").lean();
  return lanzadaQueBloquea(c, existentes);
}

export async function listarCampanias(tid: Types.ObjectId): Promise<any[]> {
  const [campanias, conteos] = await Promise.all([
    CampaniaVacaciones.find({ tenantId: tid }).sort({ createdAt: -1 }).lean(),
    InvitacionVacaciones.aggregate([{ $match: { tenantId: tid } }, { $group: { _id: { c: "$campaniaId", e: "$estado" }, n: { $sum: 1 } } }]),
  ]);
  const porCampania = new Map<string, { total: number; resueltas: number }>();
  for (const r of conteos) {
    const k = String(r._id.c);
    if (r._id.e === "retirada") continue;
    const acc = porCampania.get(k) || { total: 0, resueltas: 0 };
    acc.total += r.n;
    if (RESUELTOS.includes(r._id.e)) acc.resueltas += r.n;
    porCampania.set(k, acc);
  }
  // La lanzada primero, después los borradores (el más nuevo primero) y al final las cerradas (07/12/2026).
  return ordenarCampanias(campanias.map((c) => ({ ...c, invitaciones: porCampania.get(String(c._id)) || { total: 0, resueltas: 0 } })));
}

/** Las fechas otorgadas (o en camino) de una invitación: lo propuesto, o lo asignado por la empresa. */
const fechasDe = (inv: Pick<IInvitacionVacaciones, "tramos" | "asignacion">): Tramo[] => (inv.asignacion?.vacationId && inv.asignacion.desde ? [{ desde: inv.asignacion.desde, hasta: inv.asignacion.hasta }] : (inv.tramos || []).map((t) => ({ desde: t.desde, hasta: t.hasta })));

/** El tablero: la campaña, cada invitación con su estado visible y sus alertas, y cuántas hay en cada estado. */
export async function tablero(tid: Types.ObjectId, id: string): Promise<{ campania: any; invitaciones: any[]; conteos: Record<string, number>; alertas: any[]; hoy: string; otraLanzada: { _id: string; nombre: string } | null }> {
  const c = await cargarCampania(tid, id);
  const hoy = hoyArgentina();
  const invitaciones = await InvitacionVacaciones.find({ tenantId: tid, campaniaId: c._id }).sort({ nombre: 1 }).lean();
  // El estado de cada tramo propuesto (pendiente en la jerarquía, aprobado, rechazado), para la tabla.
  const idsVac = invitaciones.flatMap((i) => [...(i.tramos || []).map((t) => t.vacationId), i.asignacion?.vacationId]).filter(Boolean);
  const vacaciones = idsVac.length ? await Vacation.find({ _id: { $in: idsVac } }).select("status startDate endDate daysRequested pdfPreAprobacionUrl signatureStatus").lean() : [];
  const vacPorId = new Map(vacaciones.map((v: any) => [String(v._id), v]));
  const userIds = invitaciones.map((i) => String(i.userId));
  /*
    EL TIPO DE CONTRATO DE CADA PERSONA NO VA ACÁ (28/11/2026): sale del saldo de vacaciones de cada una, y con 1.000
    personas eran ~36 s de los ~47 que tardaba el tablero; desde el server publicado pasaba el minuto y la pantalla
    decía «No se pudo cargar la campaña». Va aparte (`tiposDeContratoDeLaCampania`, con caché) y el front lo suma.
  */
  const [contratoDeUsuario, proyectosDeUsuario] = await Promise.all([contratosParaMostrar(userIds, hoy), proyectosYClientesDe(tid, userIds)]);
  const conteos: Record<string, number> = {};
  const filas = invitaciones.map((i) => {
    const visible = estadoVisible(i.estado, fechasDe(i), hoy);
    conteos[visible] = (conteos[visible] || 0) + 1;
    return {
      ...i,
      estadoVisible: visible,
      etiquetaEstado: ETIQUETA_ESTADO[visible],
      contrato: contratoDeUsuario.get(String(i.userId)) ?? null,
      proyectos: proyectosDeUsuario.get(String(i.userId))?.proyectos ?? [],
      clientes: proyectosDeUsuario.get(String(i.userId))?.clientes ?? [],
      roles: proyectosDeUsuario.get(String(i.userId))?.roles ?? [],
      cuit: proyectosDeUsuario.get(String(i.userId))?.cuit ?? "",
      alertas: alertasDeInvitacion({ estado: i.estado, fechaLimite: i.fechaLimite, acuseInvitacionAt: i.acuseInvitacionAt, invitadoAt: i.invitadoAt, tramos: i.tramos, hoy, avisoDias: c.avisoMinimoDias }),
      tramos: (i.tramos || []).map((t) => ({ ...t, vacacion: t.vacationId ? vacPorId.get(String(t.vacationId)) || null : null })),
      vacacionAsignada: i.asignacion?.vacationId ? vacPorId.get(String(i.asignacion.vacationId)) || null : null,
    };
  });
  const alertas = c.estado === "borrador" ? alertasDeLanzamiento({ hoy, plazoDias: c.plazoParaDefinirDias, avisoDias: c.avisoMinimoDias, ventana: ventanaDe(c) }) : [];
  // Turnos por antigüedad que no entran antes de la fecha límite: el grupo es largo para el plazo.
  const recortadas = invitaciones.filter((i: any) => (i.turnos || []).some((t: any) => t.recortado) && PUEDE_PROPONER.includes(i.estado));
  if (c.estado === "lanzada" && recortadas.length) {
    alertas.push({
      nivel: "aviso",
      codigo: "turnos_recortados",
      mensaje: `A ${recortadas.length} persona(s) el turno por antigüedad no les llega antes de la fecha límite: arrancan el último día (${fechaCorta(c.fechaLimite || "")}). Acortá los días de turno de la regla o mové la fecha límite.`,
    });
  }
  // Los nombres de los tipos que invita la campaña (vacío = todos los habilitados), para el encabezado.
  const cat = await cargarCatalogoDeTipos();
  const nombreTipo = new Map(cat.tipos.map((t) => [String(t._id), t.name]));
  const tiposInvitados = (c.tiposContratoInvitar || []).map((t: any) => nombreTipo.get(String(t)) || String(t));
  // Un borrador no se puede lanzar mientras haya otra lanzada en la temporada: el botón lo dice (07/12/2026).
  const otraLanzada = c.estado === "borrador" ? await otraLanzadaDe(tid, c) : null;
  return { campania: { ...c.toObject(), tiposInvitados }, invitaciones: filas, conteos, alertas, hoy, otraLanzada: otraLanzada ? { _id: String(otraLanzada._id), nombre: otraLanzada.nombre } : null };
}

/**
 * LOS PROYECTOS Y CLIENTES DE CADA PERSONA (23/11/2026, pedido del usuario): los proyectos a los que está asignada
 * (`projectIds`, como la lista de Usuarios), cada uno con su centro de costo, y los clientes de esos proyectos.
 * En bloque: una consulta de personas, una de proyectos, una de clientes y la del centro de costo.
 * Y sus ROLES EMPRESA (24/11/2026, pedido del usuario): los de la ficha (`metadata.roles_frame`), como en Usuarios.
 * Y su CUIT (07/12/2026, pedido del usuario): el de la ficha (`metadata.cuit`), para la columna después de Días.
 */
async function proyectosYClientesDe(tid: Types.ObjectId, userIds: string[]): Promise<Map<string, { proyectos: { nombre: string; centroCosto: string; cliente: string }[]; clientes: string[]; roles: string[]; cuit: string }>> {
  const out = new Map<string, { proyectos: { nombre: string; centroCosto: string; cliente: string }[]; clientes: string[]; roles: string[]; cuit: string }>();
  if (userIds.length === 0) return out;
  // Los proyectos de cada persona, por sus vínculos (D1); los roles empresa y el CUIT, de la ficha.
  const [proyectosDe, fichas] = await Promise.all([
    proyectosDePersonas(userIds),
    User.find({ _id: { $in: userIds }, tenantId: tid }).select("metadata.roles_frame metadata.cuit").lean() as Promise<any[]>,
  ]);
  const fichaDe = new Map(fichas.map((f) => [String(f._id), f]));
  const usuarios: any[] = userIds.map((id) => ({ _id: id, projectIds: proyectosDe.get(String(id)) ?? [], metadata: fichaDe.get(String(id))?.metadata ?? {} }));
  const idsRoles = [...new Set(usuarios.flatMap((u) => (u.metadata?.roles_frame || []).map(String)))].filter((id) => Types.ObjectId.isValid(id));
  const roles: any[] = idsRoles.length ? await RoleFrame.find({ _id: { $in: idsRoles } }).select("name").lean() : [];
  const nombreRol = new Map(roles.map((r) => [String(r._id), String(r.name || "")]));
  const idsProyectos = [...new Set(usuarios.flatMap((u) => (u.projectIds || []).map(String)))];
  const proyectos: any[] = idsProyectos.length ? await Project.find({ _id: { $in: idsProyectos } }).select("name clientId metadata.centroCostoId metadata.centroCostoEmpresaTangoId").lean() : [];
  await resolverCentroCostoDeProyectos(proyectos);
  const idsClientes = [...new Set(proyectos.map((p) => String(p.clientId || "")).filter((id) => Types.ObjectId.isValid(id)))];
  const clientes: any[] = idsClientes.length ? await Client.find({ _id: { $in: idsClientes } }).select("name").lean() : [];
  const nombreCliente = new Map(clientes.map((c) => [String(c._id), String(c.name || "")]));
  const proyectoPorId = new Map(proyectos.map((p) => [String(p._id), { nombre: String(p.name || ""), centroCosto: etiquetaCentroCostoDe(p), cliente: nombreCliente.get(String(p.clientId || "")) || "" }]));
  for (const u of usuarios) {
    const ps = (u.projectIds || []).map((id: any) => proyectoPorId.get(String(id))).filter(Boolean) as { nombre: string; centroCosto: string; cliente: string }[];
    ps.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    const rs = [...new Set((u.metadata?.roles_frame || []).map((id: any) => nombreRol.get(String(id)) || "").filter(Boolean))] as string[];
    out.set(String(u._id), { proyectos: ps, clientes: [...new Set(ps.map((p) => p.cliente).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es")), roles: rs.sort((a, b) => a.localeCompare(b, "es")), cuit: String(u.metadata?.cuit || "") });
  }
  return out;
}

/**
 * EL CONTRATO QUE SE VE DE CADA PERSONA (23/11/2026, pedido del usuario: «que muestre el contrato y que diga no
 * vigente»). El que rige, en cualquier proyecto (`contratosQueRigenDeLasPersonas`): entre los vigentes manda el
 * indeterminado; sin vigentes, el último. Es lo que la ficha muestra. La campaña igual decide con `tipoContrato`
 * (el vigente de la empresa de cómputo): esto es para ver, no para decidir.
 */
async function contratosParaMostrar(userIds: string[], hoy: string): Promise<Map<string, { nombre: string; proyecto: string; empresa: string; alta: string; baja: string; vigente: boolean } | null>> {
  const out = new Map<string, any>();
  if (userIds.length === 0) return out;
  const [rigen, tipoDe, cat] = await Promise.all([
    contratosQueRigenDeLasPersonas(userIds, hoy, ["nombre_contrato", "nombre_proyecto", "nombre_empresa_contrato", "contrato_id", "tipo_contrato_id"]),
    lectorDeTiposDeContrato(),
    cargarCatalogoDeTipos(),
  ]);
  const nombreTipo = new Map(cat.tipos.map((t) => [String(t._id), t.name]));
  for (const id of userIds) {
    const r = rigen.get(id);
    if (!r) {
      out.set(id, null);
      continue;
    }
    const tipoId = tipoDe(r);
    out.set(id, {
      nombre: (tipoId && nombreTipo.get(tipoId)) || r.nombre_contrato || "Sin tipo",
      proyecto: r.nombre_proyecto || "",
      empresa: r.nombre_empresa_contrato || "",
      alta: r.fecha_alta_contrato || "",
      baja: r.fecha_baja_contrato || "",
      vigente: esContratoVigente(r, hoy),
    });
  }
  return out;
}

/**
 * LAS PERSONAS CON DÍAS: cada persona ACTIVA con días disponibles del año de la campaña (la misma cuenta
 * que Gestión por Usuario, que ya descuenta lo pendiente: un bloque del plan por proyecto no se invita
 * dos veces) que todavía no tiene invitación. Es la base del lanzamiento Y de la vista previa: salen de
 * acá las dos para que el número que se muestra sea el que después se invita.
 *
 * De cada una viaja su contrato vigente en la empresa de cómputo (`antiguedad.contratoVigenteComputo`),
 * que es lo que se compara contra los tipos de la campaña.
 */
async function personasConDias(tid: Types.ObjectId, c: ICampaniaVacaciones) {
  const saldos = await saldosDeVacaciones(String(tid), tid, c.anio);
  const candidatos = saldos.filter((f: any) => f.metadata?.activo === true && Number(f.display?.available) > 0);
  const ya = new Set((await InvitacionVacaciones.find({ tenantId: tid, campaniaId: c._id }).select("userId").lean()).map((i) => String(i.userId)));
  return candidatos.filter((f: any) => !ya.has(String(f.userId)));
}

const tipoDe = (f: any): string | null => f.antiguedad?.contratoVigenteComputo?.tipoContratoId ?? null;

/**
 * EL TIPO DE CONTRATO DE CADA PERSONA, HOY (23/11/2026): el de su contrato vigente en la empresa de cómputo, con el
 * nombre del catálogo, o null si no tiene contrato vigente en WeProdu. Es lo mismo que mira la invitación.
 */
/**
 * EL TIPO DE CONTRATO QUE CUENTA PARA LA CAMPAÑA DE CADA INVITADA, aparte del tablero (28/11/2026): sale del saldo
 * de vacaciones de cada persona, que es lo caro (~36 s con 1.000). Queda en memoria 10 minutos por campaña —el
 * tablero se recarga después de cada acción, y el tipo de contrato no cambia por eso— y dos pedidos juntos
 * comparten el mismo cálculo. `{ userId: { id, nombre, empresa } | null }`.
 */
const CACHE_TIPOS_MS = 10 * 60 * 1000;
/**
 * DE QUÉ SE COMPONEN SUS DÍAS, HOY (29/11/2026, pedido del usuario): los de ley y de qué empresa, los Días Extra de la
 * campaña, el beneficio y el arrastre; lo tomado y lo pendiente; y si el saldo tiene un ajuste manual. Sale del mismo
 * saldo que el tipo de contrato, así que viaja con él.
 */
export interface ComposicionDeDias {
  ley: number;
  empresa: string;
  extra: number;
  beneficio: number;
  arrastre: number;
  total: number;
  tomados: number;
  pendientes: number;
  disponibles: number;
  ajusteManual: boolean;
}
type TiposYDias = { tipos: Record<string, { id: string; nombre: string; empresa: string } | null>; dias: Record<string, ComposicionDeDias> };
const cacheTipos = new Map<string, { at: number; datos: Promise<TiposYDias> }>();
/** Cambiaron los Días Extra o el Días Empresa: la próxima lectura del tablero los calcula de nuevo. */
export function olvidarDiasDeLasCampanias(tid: string): void {
  for (const clave of [...cacheTipos.keys()]) if (clave.startsWith(`${tid}:`)) cacheTipos.delete(clave);
}
export async function tiposDeContratoDeLaCampania(tid: Types.ObjectId, id: string, refrescar = false) {
  const c = await cargarCampania(tid, id);
  const clave = `${String(tid)}:${String(c._id)}`;
  const previo = cacheTipos.get(clave);
  if (previo && !refrescar && Date.now() - previo.at < CACHE_TIPOS_MS) return previo.datos;
  const datos = (async (): Promise<TiposYDias> => {
    const invitaciones = await InvitacionVacaciones.find({ tenantId: tid, campaniaId: c._id }).select("userId").lean();
    const { tipos, dias } = await tiposDeContratoDe(tid, c.anio, invitaciones.map((i) => String(i.userId)));
    return { tipos: Object.fromEntries(tipos), dias: Object.fromEntries(dias) };
  })();
  cacheTipos.set(clave, { at: Date.now(), datos });
  // Si falla, no queda en la caché un error.
  datos.catch(() => cacheTipos.delete(clave));
  return datos;
}

async function tiposDeContratoDe(tid: Types.ObjectId, anio: number, userIds: string[]): Promise<{ tipos: Map<string, { id: string; nombre: string; empresa: string } | null>; dias: Map<string, ComposicionDeDias> }> {
  const out = new Map<string, { id: string; nombre: string; empresa: string } | null>();
  const dias = new Map<string, ComposicionDeDias>();
  if (userIds.length === 0) return { tipos: out, dias };
  const [saldos, cat] = await Promise.all([saldosDeVacaciones(String(tid), tid, anio, { userIds }), cargarCatalogoDeTipos()]);
  const nombre = new Map(cat.tipos.map((t) => [String(t._id), t.name]));
  for (const f of saldos as any[]) {
    const ct = f.antiguedad?.contratoVigenteComputo;
    out.set(String(f.userId), ct?.tipoContratoId ? { id: ct.tipoContratoId, nombre: nombre.get(ct.tipoContratoId) || ct.nombre || "", empresa: ct.empresa || "" } : null);
    const k = f.composicion || {};
    dias.set(String(f.userId), {
      ley: Number(k.ley) || 0,
      empresa: String(k.empresa || ""),
      extra: Number(k.extra) || 0,
      beneficio: Number(k.beneficio) || 0,
      arrastre: Number(k.arrastre) || 0,
      total: Number(f.display?.totalAnnual) || 0,
      tomados: Number(f.display?.taken) || 0,
      pendientes: Number(f.display?.pending) || 0,
      disponibles: Number(f.display?.available) || 0,
      ajusteManual: !!f.override,
    });
  }
  return { tipos: out, dias };
}

/**
 * ÁREA, TURNO, SUPERVISOR Y COORDINADOR DE CADA INVITADA (29/11/2026, pedido del usuario), aparte del tablero como
 * el tipo de contrato: el tablero no espera por esto. `{ userId: [{ proyecto, area, turno, supervisores, coordinador }] }`.
 */
export async function equipoDeLaCampania(tid: Types.ObjectId, id: string) {
  const c = await cargarCampania(tid, id);
  const invitaciones = await InvitacionVacaciones.find({ tenantId: tid, campaniaId: c._id }).select("userId").lean();
  const mapa = await equipoDeLasPersonas(tid, invitaciones.map((i) => String(i.userId)));
  return { equipo: Object.fromEntries(mapa) };
}

/** Cuánta gente con días hay en cada tipo de contrato del catálogo (con su nombre del catálogo). */
function agruparPorTipo(personas: any[], nombreDe: Map<string, string> = new Map()): PoblacionPorTipo {
  const porTipo = new Map<string, { id: string; nombre: string; personas: number }>();
  let sinContrato = 0;
  for (const f of personas) {
    const id = tipoDe(f);
    if (id === null) {
      sinContrato++;
      continue;
    }
    const g = porTipo.get(id) || { id, nombre: nombreDe.get(id) || "", personas: 0 };
    g.personas++;
    if (!g.nombre) g.nombre = String(f.antiguedad?.contratoVigenteComputo?.nombre || "");
    porTipo.set(id, g);
  }
  return { porTipo: [...porTipo.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")), sinContrato };
}

/**
 * LA VISTA PREVIA DEL BORRADOR: cuánta gente con días hay por tipo de contrato y qué tipos están
 * deshabilitados. La pantalla hace la cuenta con `resumenDeInvitables` cada vez que cambia la selección,
 * sin volver a pedir nada: la misma regla (`motivoDeNoInvitar`) que usa el lanzamiento.
 */
export async function vistaPreviaDeInvitacion(tid: Types.ObjectId, id: string) {
  const c = await cargarCampania(tid, id);
  if (c.estado !== "borrador") throw new ErrorVacacion("La campaña ya se lanzó.");
  const [config, personas, cat] = await Promise.all([VacationConfig.findOne({ tenantId: tid }).select("contractRules").lean(), personasConDias(tid, c), cargarCatalogoDeTipos()]);
  return { ...agruparPorTipo(personas, new Map(cat.tipos.map((t) => [t._id, t.name]))), deshabilitados: await tiposSinVacacionesDe((config as any)?.contractRules, cat), tiposContratoInvitar: normalizarTiposContrato(c.tiposContratoInvitar) };
}

/** A qué tipos de contrato invita la campaña (vacío = todos los habilitados). Sólo en borrador: lanzada, ya se usó. */
export async function guardarTiposContrato(tid: Types.ObjectId, id: string, tipos: unknown) {
  const c = await cargarCampania(tid, id);
  if (c.estado !== "borrador") throw new ErrorVacacion("La campaña ya se lanzó: los tipos de contrato no se pueden cambiar.");
  if (tipos !== undefined && tipos !== null && !Array.isArray(tipos)) throw new ErrorVacacion("Los tipos de contrato tienen que ser una lista.");
  c.tiposContratoInvitar = normalizarTiposContrato(tipos);
  await c.save();
  return { tiposContratoInvitar: c.tiposContratoInvitar };
}

/**
 * LANZAR: una invitación por cada persona con días (`personasConDias`) cuyo contrato vigente en la empresa
 * de cómputo sea de un tipo que la campaña invita (`motivoDeNoInvitar`; sin tipos elegidos, todos los
 * habilitados). Fecha límite = hoy + plazo. Avisa a cada una por la campanita y deja escrito en la
 * campaña qué tipos se usaron y cuántas quedaron afuera.
 *
 * `tipos`: la selección que tiene la pantalla en ese momento (si viene, se guarda antes de invitar, para
 * que no se lance con una lista distinta de la que se está viendo).
 */
export async function lanzarCampania(tid: Types.ObjectId, id: string, actorId: string, tipos?: unknown) {
  const c = await cargarCampania(tid, id);
  if (c.estado !== "borrador") throw new ErrorVacacion("La campaña ya se lanzó.");
  // Una sola lanzada por temporada (07/12/2026).
  const otra = await otraLanzadaDe(tid, c);
  if (otra) throw new ErrorVacacion(textoLanzadaQueBloquea(c.anio, otra));
  if (Array.isArray(tipos)) c.tiposContratoInvitar = normalizarTiposContrato(tipos);
  const hoy = hoyArgentina();
  const limite = calcularFechaLimite(hoy, c.plazoParaDefinirDias);
  const config: any = await VacationConfig.findOne({ tenantId: tid }).lean();

  const seleccion = normalizarTiposContrato(c.tiposContratoInvitar);
  const cat = await cargarCatalogoDeTipos();
  const deshabilitados = await tiposSinVacacionesDe(config?.contractRules, cat);
  const conDias = await personasConDias(tid, c);
  const excluidas = { tipoDeshabilitado: 0, tipoNoIncluido: 0, sinContrato: 0 };
  const nuevos = conDias.filter((f: any) => {
    const motivo = motivoDeNoInvitar({ tipoContratoId: tipoDe(f), seleccion, deshabilitados });
    if (motivo === "tipo_deshabilitado") excluidas.tipoDeshabilitado++;
    else if (motivo === "tipo_no_incluido") excluidas.tipoNoIncluido++;
    else if (motivo === "sin_contrato_vigente") excluidas.sinContrato++;
    return !motivo;
  });
  if (seleccion.length > 0 && nuevos.length === 0 && conDias.length > 0) throw new ErrorVacacion("Con los tipos de contrato elegidos no se invitaría a nadie: revisá la selección antes de lanzar.");

  const docs = await invitar(tid, c, nuevos, config, actorId, limite);
  const accesos = await habilitarAccesoPorInvitacion(tid, docs.map((d) => d.userId));
  if (accesos.habilitadas || accesos.sinAccesoIds.length) console.log(`[CAMPANIA] ${String(c._id)} accesos al lanzar:`, { ...accesos, sinAccesoIds: accesos.sinAccesoIds.length });

  c.estado = "lanzada";
  c.lanzamiento = { todosLosTipos: seleccion.length === 0, tipos: agruparPorTipo(nuevos, new Map(cat.tipos.map((t) => [t._id, t.name]))).porTipo.map((t) => ({ id: t.id, nombre: t.nombre, invitadas: t.personas })), excluidas };
  c.fechaLimite = limite;
  c.lanzadaPor = oid(actorId);
  c.lanzadaAt = new Date();
  await c.save();
  // Quién elige primero, por antigüedad, en las reglas de solapamiento que lo piden.
  await recalcularTurnos(tid, c).catch((e) => console.error("[CAMPANIA] turnos al lanzar:", e?.message || e));
  await avisarInvitacion(tid, c, docs, limite);

  const diasMasLargo = docs.reduce((m, d) => Math.max(m, d.diasDisponibles), 0);
  return { invitadas: docs.length, excluidas, accesos, alertas: alertasDeLanzamiento({ hoy, plazoDias: c.plazoParaDefinirDias, avisoDias: c.avisoMinimoDias, ventana: ventanaDe(c), diasMasLargo }) };
}

/** Crea las invitaciones de esas personas (con sus días, cómo se cuentan y su ventana), con fecha límite `limite`. */
async function invitar(tid: Types.ObjectId, c: ICampaniaVacaciones, nuevos: any[], config: any, actorId: string, limite: string) {
  const perfiles = await perfilesDePersonas(tid, nuevos.map((f: any) => String(f.userId)));
  const configs = await configsEfectivasEnLote(tid, nuevos.map((f: any) => ({ userId: String(f.userId), projectIds: f.projectIds || [], areaNombre: perfiles.get(String(f.userId))?.department })), config || {});

  const docs = nuevos.map((f: any) => {
    const ef = configs.get(String(f.userId));
    const dias = Math.round(Number(f.display.available));
    return {
      tenantId: tid,
      campaniaId: c._id,
      userId: oid(f.userId),
      nombre: `${f.firstName || ""} ${f.lastName || ""}`.trim() || f.email || "",
      diasDisponibles: dias,
      diasCorridos: ef ? ef.diasCorridos : !!config?.diasCorridos,
      ventanaPersona: ef?.ventanaGoce?.enabled ? ef.ventanaGoce : { enabled: false, tramos: [] },
      fechaLimite: limite,
      estado: "invitado",
      invitadoAt: new Date(),
      historial: [paso("invitado", actorId, `Invitado a elegir ${dias} días entre el ${fechaCorta(c.ventanaDesde)} y el ${fechaCorta(c.ventanaHasta)}, hasta el ${fechaCorta(limite)}.`)],
    };
  });
  if (docs.length) await InvitacionVacaciones.insertMany(docs, { ordered: false });
  return docs;
}

/** El aviso de la invitación, uno por persona (cada uno dice sus días): un solo insertMany, no 1.500 viajes a la base. */
async function avisarInvitacion(tid: Types.ObjectId, c: ICampaniaVacaciones, docs: { userId: Types.ObjectId; diasDisponibles: number }[], limite: string, opciones: { reseteada?: boolean } = {}) {
  if (docs.length) {
    await Notification.insertMany(
      docs.map((d) => ({
        tenantId: tid,
        userId: d.userId,
        type: NOVEDAD_CAMPANIA_INVITACION,
        // RESETEADA (14/12/2026, pedido del usuario): el aviso dice que su campaña se reseteó, no sólo «elegí».
        title: opciones.reseteada ? "Tu campaña de vacaciones fue reseteada" : "Elegí tus vacaciones",
        message: `${opciones.reseteada ? `Tu campaña «${c.nombre}» fue reseteada: lo que habías elegido se borró y empezás de nuevo. ` : ""}Tenés ${d.diasDisponibles} días de vacaciones para gozar entre el ${fechaCorta(c.ventanaDesde)} y el ${fechaCorta(c.ventanaHasta)}. Elegí tus fechas desde la app hasta el ${fechaCorta(limite)}; si no, la empresa te las asigna.`,
        refId: c._id,
        isRead: false,
      })),
      { ordered: false },
    ).catch((e) => console.error("[CAMPANIA] avisos de invitación:", e?.message || e));
  }
}

/**
 * CAMBIAR LOS TIPOS DE CONTRATO DE UNA CAMPAÑA (23/11/2026). En borrador sólo se guarda la selección. Lanzada, se
 * aplica a la gente:
 *  · A quien todavía puede elegir (invitada, acusó recibo, rechazada) y queda fuera de la selección, se le retira la
 *    invitación («Fuera de la campaña»): no elige acá ni se le asigna. Queda en su historial por qué.
 *  · A quien ya propuso, tiene otorgadas o venció, no se la toca aunque su tipo quede afuera: está en camino.
 *  · Una retirada que vuelve a entrar vuelve a estar invitada; quien tiene días y nunca se invitó, se invita (con la
 *    fecha límite de la campaña y su aviso en la app).
 * `usarGlobal`: toma la selección de Configuración › Campaña de goce. `enSeco`: sólo cuenta. Las retiradas no reciben
 * ningún aviso.
 */
export async function cambiarTiposContrato(tid: Types.ObjectId, id: string, body: { tiposContratoInvitar?: unknown; usarGlobal?: boolean; enSeco?: boolean }, actorId: string | null) {
  const c = await cargarCampania(tid, id);
  if (c.estado === "cerrada") throw new ErrorVacacion("La campaña está cerrada.");
  const config: any = await VacationConfig.findOne({ tenantId: tid }).lean();
  if (body.tiposContratoInvitar !== undefined && body.tiposContratoInvitar !== null && !Array.isArray(body.tiposContratoInvitar)) throw new ErrorVacacion("Los tipos de contrato tienen que ser una lista.");
  const seleccion = body.usarGlobal ? normalizarConfigCampania(config?.campania).tiposContratoInvitar : normalizarTiposContrato(body.tiposContratoInvitar);
  if (c.estado === "borrador") {
    if (body.enSeco) return { tiposContratoInvitar: seleccion, aplicado: false };
    c.tiposContratoInvitar = seleccion;
    await c.save();
    return { tiposContratoInvitar: seleccion, aplicado: true };
  }

  const cat = await cargarCatalogoDeTipos();
  const nombreTipo = new Map(cat.tipos.map((t) => [String(t._id), t.name]));
  const deshabilitados = await tiposSinVacacionesDe(config?.contractRules, cat);
  const saldos: any[] = await saldosDeVacaciones(String(tid), tid, c.anio);
  const fila = new Map(saldos.map((f) => [String(f.userId), f]));
  const motivoDe = (userId: string): MotivoNoInvitar | null => {
    const f = fila.get(userId);
    return motivoDeNoInvitar({ tipoContratoId: f ? tipoDe(f) : null, seleccion, deshabilitados });
  };
  const invitaciones = await InvitacionVacaciones.find({ tenantId: tid, campaniaId: c._id }).select("_id userId estado acuseInvitacionAt nombre").lean();
  const ya = new Set(invitaciones.map((i) => String(i.userId)));

  const retirar = new Map<MotivoNoInvitar, any[]>();
  const volver: any[] = [];
  let conservan = 0;
  for (const i of invitaciones as any[]) {
    const motivo = motivoDe(String(i.userId));
    if (PUEDE_PROPONER.includes(i.estado)) {
      if (motivo) retirar.set(motivo, [...(retirar.get(motivo) || []), i]);
    } else if (i.estado === "retirada") {
      const f = fila.get(String(i.userId));
      if (!motivo && f?.metadata?.activo === true && Number(f.display?.available) > 0) volver.push(i);
    } else if (motivo) conservan++;
  }
  const nuevos = saldos.filter((f) => f.metadata?.activo === true && Number(f.display?.available) > 0 && !ya.has(String(f.userId)) && !motivoDe(String(f.userId)));
  const nRetirar = [...retirar.values()].reduce((s, l) => s + l.length, 0);
  const quedan = invitaciones.filter((i: any) => i.estado !== "retirada").length - nRetirar + volver.length + nuevos.length;
  const previa = {
    tiposContratoInvitar: seleccion,
    tipos: seleccion.length ? seleccion.map((t) => nombreTipo.get(t) || t) : ["todos los habilitados"],
    retirar: nRetirar,
    retirarPorMotivo: Object.fromEntries([...retirar.entries()].map(([m, l]) => [m, l.length])) as Partial<Record<MotivoNoInvitar, number>>,
    vuelven: volver.length,
    invitar: nuevos.length,
    conservan,
    quedan,
  };
  if (body.enSeco) return { ...previa, aplicado: false };

  const hoy = hoyArgentina();
  const limite = c.fechaLimite && c.fechaLimite >= hoy ? c.fechaLimite : calcularFechaLimite(hoy, c.plazoParaDefinirDias);
  for (const [motivo, lista] of retirar) {
    await InvitacionVacaciones.updateMany({ _id: { $in: lista.map((i) => i._id) } }, { $set: { estado: "retirada" }, $push: { historial: paso("retirada", actorId, `Fuera de la campaña: ${TEXTO_MOTIVO_NO_INVITAR[motivo]}.`) } } as any);
  }
  const conAcuse = volver.filter((i) => i.acuseInvitacionAt).map((i) => i._id);
  const sinAcuse = volver.filter((i) => !i.acuseInvitacionAt).map((i) => i._id);
  const vuelve = paso("reinvitada", actorId, `Vuelve a la campaña: su tipo de contrato entra en la selección. Elige hasta el ${fechaCorta(limite)}.`);
  if (conAcuse.length) await InvitacionVacaciones.updateMany({ _id: { $in: conAcuse } }, { $set: { estado: "acuso_recibo", fechaLimite: limite }, $push: { historial: vuelve } } as any);
  if (sinAcuse.length) await InvitacionVacaciones.updateMany({ _id: { $in: sinAcuse } }, { $set: { estado: "invitado", fechaLimite: limite }, $push: { historial: vuelve } } as any);
  const docs = await invitar(tid, c, nuevos, config, actorId || String(c.lanzadaPor || ""), limite);
  // Las nuevas y las que vuelven tienen que poder responder desde la app.
  const accesos = await habilitarAccesoPorInvitacion(tid, [...docs.map((d) => d.userId), ...volver.map((i) => i.userId)]);

  const detalle = `Tipos: ${previa.tipos.join(", ")}. Fuera de la campaña ${nRetirar}, vuelven ${volver.length}, invitadas nuevas ${docs.length}; ${conservan} fuera de la selección siguen porque ya eligieron o vencieron.`;
  c.tiposContratoInvitar = seleccion;
  c.cambiosDeTipos = [...(c.cambiosDeTipos || []), { at: new Date(), porUserId: actorId && Types.ObjectId.isValid(actorId) ? oid(actorId) : null, tipos: seleccion, detalle }];
  await c.save();
  await recalcularTurnos(tid, c).catch((e) => console.error("[CAMPANIA] turnos al cambiar tipos:", e?.message || e));
  await avisarInvitacion(tid, c, docs, limite);
  console.log(`[campania-vacaciones] ${String(c._id)}: ${detalle}`);
  return { ...previa, invitar: docs.length, accesos, aplicado: true };
}

/** Recordatorio a quienes todavía pueden elegir (no propusieron). `automatico`: lo manda el barrido. */
export async function recordar(tid: Types.ObjectId, c: ICampaniaVacaciones, actorId: string | null, filtro: Record<string, unknown> = {}) {
  const invs = await InvitacionVacaciones.find({ tenantId: tid, campaniaId: c._id, estado: { $in: PUEDE_PROPONER }, ...filtro }).select("userId fechaLimite diasDisponibles").lean();
  if (invs.length === 0) return { recordadas: 0 };
  await Notification.insertMany(
    invs.map((i) => ({
      tenantId: tid,
      userId: i.userId,
      type: NOVEDAD_CAMPANIA_RECORDATORIO,
      title: "Todavía no elegiste tus vacaciones",
      message: `Tenés hasta el ${fechaCorta(i.fechaLimite)} para elegir tus ${i.diasDisponibles} días. Si no, la empresa te asigna las fechas.`,
      refId: c._id,
      isRead: false,
    })),
    { ordered: false },
  ).catch((e) => console.error("[CAMPANIA] recordatorio:", e?.message || e));
  await InvitacionVacaciones.updateMany({ _id: { $in: invs.map((i) => i._id) } }, { $push: { recordatorios: { at: new Date(), porUserId: actorId && Types.ObjectId.isValid(actorId) ? oid(actorId) : null, automatico: !actorId }, historial: paso(actorId ? "recordatorio" : "recordatorio_automatico", actorId) } } as any);
  return { recordadas: invs.length };
}

/**
 * EL TRAMO ÚNICO SUGERIDO para quien venció sin elegir: con los días que le quedan HOY, desde hoy +
 * aviso, dentro de la ventana (la de la campaña y la suya), sin tocar días bloqueados por los topes de
 * solapamiento ni sus otras vacaciones. Si ya no le quedan días, queda «sin días pendientes».
 */
export async function sugerirAsignacion(tid: Types.ObjectId, c: ICampaniaVacaciones, inv: IInvitacionVacaciones) {
  const hoy = hoyArgentina();
  const dias = await diasAhora(tid, String(inv.userId), c.anio);
  if (dias <= 0) {
    inv.estado = "sin_dias_pendientes";
    inv.asignacion = null;
    inv.historial.push(paso("sin_dias_pendientes", null, "No le quedan días de este período: no hay nada que asignar."));
    await inv.save();
    return inv;
  }
  const [bloqueos, propias, feriados] = await Promise.all([
    fechasBloqueadas(tid, String(inv.userId)).catch(() => [] as { date: string }[]),
    Vacation.find({ tenantId: tid, userId: inv.userId, status: { $nin: ["rejected", "cancelled"] } }).select("startDate endDate").lean(),
    feriadosDeLaCampania(tid, c),
  ]);
  const bloqueadas = new Set(bloqueos.map((b) => b.date));
  for (const v of propias) for (let d = iso(v.startDate), guarda = 0; d <= iso(v.endDate) && guarda < 400; d = sumarDias(d, 1), guarda++) bloqueadas.add(d);
  const t = sugerirTramoUnico({ dias, ventana: ventanaDe(c), desdeMinimo: primerInicioPosible(hoy, c.avisoMinimoDias), diasCorridos: inv.diasCorridos, ventanaPersona: inv.ventanaPersona?.enabled ? (inv.ventanaPersona as any) : null, bloqueadas, diasDeInicio: reglasDeEleccion(c, inv).diasDeInicio, feriados });
  inv.asignacion = t
    ? { desde: t.desde, hasta: t.hasta, dias, sugeridaAt: new Date(), problema: null }
    : { desde: "", hasta: "", dias, sugeridaAt: new Date(), problema: `No entra un tramo continuo de ${dias} días antes del cierre de la ventana (${fechaCorta(c.ventanaHasta)}) respetando el aviso y los topes del área. Elegí las fechas a mano.` };
  inv.historial.push(paso("sugerida", null, t ? `Sugerido ${periodoTexto(t)} (${dias} días).` : inv.asignacion.problema || ""));
  await inv.save();
  return inv;
}

/** Sugiere a todos los vencidos que todavía no tienen la asignación confirmada. */
export async function sugerirAsignaciones(tid: Types.ObjectId, id: string) {
  const c = await cargarCampania(tid, id);
  const invs = await InvitacionVacaciones.find({ tenantId: tid, campaniaId: c._id, estado: "vencido_sin_definir" });
  let sugeridas = 0;
  for (const inv of invs) {
    if (inv.asignacion?.vacationId) continue;
    await sugerirAsignacion(tid, c, inv);
    sugeridas++;
  }
  return { sugeridas };
}

/** El admin mueve el tramo sugerido: tiene que seguir siendo UNO, con todos los días, y llegar con el aviso. */
export async function editarAsignacion(tid: Types.ObjectId, id: string, invId: string, t: Tramo, actorId: string) {
  const c = await cargarCampania(tid, id);
  const inv = await cargarInvitacion(tid, id, invId);
  if (inv.estado !== "vencido_sin_definir") throw new ErrorVacacion("Sólo se asigna a quien venció sin elegir.");
  const dias = inv.asignacion?.dias || (await diasAhora(tid, String(inv.userId), c.anio));
  const tiene = contarDiasTramo(t, inv.diasCorridos);
  if (tiene !== dias) throw new ErrorVacacion(`El tramo tiene ${tiene} días y tiene que tener ${dias}: la empresa asigna un tramo único con todos los días (no puede fraccionar sin acuerdo).`);
  const errores = validarOtorgamiento({ hoy: hoyArgentina(), desde: t.desde, hasta: t.hasta, avisoDias: c.avisoMinimoDias, ventana: ventanaDe(c), porLaEmpresa: true });
  if (inv.ventanaPersona?.enabled && !rangoPermitido(t.desde, t.hasta, inv.ventanaPersona as any)) errores.push("Se sale de la ventana de goce de su área o proyecto.");
  if (errores.length) throw new ErrorVacacion(errores.join(" "));
  inv.asignacion = { desde: t.desde, hasta: t.hasta, dias, sugeridaAt: inv.asignacion?.sugeridaAt, editadaPor: oid(actorId), problema: null };
  inv.historial.push(paso("asignacion_editada", actorId, `${periodoTexto(t)} (${dias} días).`));
  await inv.save();
  return inv;
}

/**
 * CONFIRMAR LO QUE ASIGNA LA EMPRESA: crea la vacación (tramo único), la pre-aprueba (sale el PDF, que es
 * el aviso por escrito) y la aprueba; queda la notificación en la invitación y se avisa a la persona.
 */
async function confirmarUna(tid: Types.ObjectId, c: ICampaniaVacaciones, inv: IInvitacionVacaciones, actorId: string) {
  if (inv.estado !== "vencido_sin_definir") throw new ErrorVacacion("Sólo se confirma la asignación de quien venció sin elegir.");
  const a = inv.asignacion;
  if (!a?.desde || !a?.hasta) throw new ErrorVacacion("Todavía no tiene fechas asignadas: sugerilas o cargalas a mano.");
  const errores = validarOtorgamiento({ hoy: hoyArgentina(), desde: a.desde, hasta: a.hasta, avisoDias: c.avisoMinimoDias, ventana: ventanaDe(c), porLaEmpresa: true });
  if (errores.length) throw new ErrorVacacion(errores.join(" "));
  const v = await crearVacacionParaPersona({
    tenantId: tid,
    userId: String(inv.userId),
    startDate: `${a.desde}T00:00:00.000Z`,
    endDate: `${a.hasta}T00:00:00.000Z`,
    reason: "Vacaciones asignadas por la empresa (campaña de goce)",
    origen: "campania",
    campaniaId: c._id as any,
    asignadaPorEmpresa: true,
    periodoSaldo: c.anio,
  });
  await preAprobarVacacion(v, actorId, tid);
  await aprobarComoAdmin(v, actorId);
  const texto = textoDeOtorgamiento(c, inv.nombre, [{ desde: a.desde, hasta: a.hasta, dias: v.daysRequested }], true);
  inv.asignacion = { ...(a as any).toObject?.() ?? a, confirmadaPor: oid(actorId), confirmadaAt: new Date(), vacationId: v._id as any };
  inv.estado = "asignado_por_empresa_notificado";
  inv.notificacion = { enviadaAt: new Date(), texto, pdfUrls: v.pdfPreAprobacionUrl ? [v.pdfPreAprobacionUrl] : [] };
  inv.historial.push(paso("asignacion_confirmada", actorId, `Otorgadas ${periodoTexto(a)} y notificadas por escrito.`));
  await inv.save();
  await notificar({ tenantId: tid, destinatarios: [String(inv.userId)], type: NOVEDAD_VACACION_OTORGADA, title: "Tus vacaciones fueron asignadas", message: `${texto} Entrá a «Elegí tus vacaciones» para acusar recibo.`, refId: c._id as any });
  return inv;
}

export async function confirmarAsignaciones(tid: Types.ObjectId, id: string, invIds: string[] | undefined, actorId: string) {
  const c = await cargarCampania(tid, id);
  const filtro: any = { tenantId: tid, campaniaId: c._id, estado: "vencido_sin_definir", "asignacion.desde": { $nin: [null, ""] } };
  if (invIds?.length) filtro._id = { $in: invIds.filter((x) => Types.ObjectId.isValid(x)).map(oid) };
  const invs = await InvitacionVacaciones.find(filtro);
  const fallas: { invitacionId: string; nombre: string; error: string }[] = [];
  let confirmadas = 0;
  for (const inv of invs) {
    try {
      await confirmarUna(tid, c, inv, actorId);
      confirmadas++;
    } catch (e: any) {
      fallas.push({ invitacionId: String(inv._id), nombre: inv.nombre, error: e?.message || "No se pudo confirmar" });
    }
  }
  return { confirmadas, fallas };
}

/** No se cierra «perdiendo» días: todos otorgados con aviso, o sin días que otorgar (art. 157). */
/** Las invitaciones a las que les corre el plazo: todavía pueden elegir, o ya propusieron y nadie aprobó. */
const CORRE_EL_PLAZO = [...PUEDE_PROPONER, "propuso_fechas"];

/**
 * CAMBIAR LA FECHA LÍMITE PARA ELEGIR de una campaña lanzada (23/11/2026): la de la campaña y la de cada invitación a
 * la que todavía le corre el plazo (las otorgadas, vencidas o resueltas no se tocan). Cada una deja el cambio en su
 * historial. No avisa a nadie: mandar el aviso es otra decisión.
 *
 * Tiene que ser de hoy en adelante, y dejar lugar para que la empresa asigne con el aviso por escrito dentro de la
 * ventana (fecha + aviso ≤ fin de la ventana), que es lo que pasa con quien no elige. `enSeco`: sólo cuenta.
 */
export async function cambiarFechaLimite(tid: Types.ObjectId, id: string, nueva: unknown, actorId: string | null, opciones: { enSeco?: boolean } = {}) {
  const c = await cargarCampania(tid, id);
  if (c.estado !== "lanzada") throw new ErrorVacacion(c.estado === "borrador" ? "La campaña todavía no se lanzó: el plazo corre desde el lanzamiento." : "La campaña está cerrada.");
  const fecha = String(nueva ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(Date.parse(`${fecha}T00:00:00Z`))) throw new ErrorVacacion("La fecha límite tiene que ser una fecha (aaaa-mm-dd).");
  const hoy = hoyArgentina();
  if (fecha < hoy) throw new ErrorVacacion(`La fecha límite no puede ser anterior a hoy (${fechaCorta(hoy)}).`);
  const primeraAsignacion = sumarDias(fecha, c.avisoMinimoDias);
  if (primeraAsignacion > c.ventanaHasta) throw new ErrorVacacion(`Con el aviso de ${c.avisoMinimoDias} días, a quien no elija la empresa le asignaría desde el ${fechaCorta(primeraAsignacion)}, después del fin de la ventana (${fechaCorta(c.ventanaHasta)}).`);
  const anterior = c.fechaLimite || "";
  const filtro = { tenantId: tid, campaniaId: c._id, estado: { $in: CORRE_EL_PLAZO } };
  const afectadas = await InvitacionVacaciones.countDocuments(filtro);
  const resumen = { campania: c.nombre, anterior, nueva: fecha, invitaciones: afectadas, primeraAsignacion };
  if (opciones.enSeco || anterior === fecha) return { ...resumen, aplicado: false };
  const detalle = `La fecha límite para elegir pasó ${anterior ? `del ${fechaCorta(anterior)} ` : ""}al ${fechaCorta(fecha)}.`;
  await InvitacionVacaciones.updateMany(filtro, { $set: { fechaLimite: fecha }, $push: { historial: paso("plazo_cambiado", actorId, detalle) } });
  c.fechaLimite = fecha;
  await c.save();
  console.log(`[campania-vacaciones] ${String(c._id)}: ${detalle} (${afectadas} invitaciones)`);
  return { ...resumen, aplicado: true };
}

/**
 * LA ANTICIPACIÓN DE ESTA CAMPAÑA (07/12/2026): con cuántos días pide la persona; 0 = desde mañana. Borrador o
 * lanzada; vale para lo que se proponga desde ahora (lo ya propuesto no se toca). No avisa a nadie.
 */
export async function cambiarAnticipacion(tid: Types.ObjectId, id: string, dias: unknown, actorId: string | null) {
  const c = await cargarCampania(tid, id);
  if (c.estado === "cerrada") throw new ErrorVacacion("La campaña está cerrada.");
  const n = Number(dias);
  if (!Number.isInteger(n) || n < 0 || n > 180) throw new ErrorVacacion("La anticipación tiene que ser un número de días entre 0 y 180 (0 = desde mañana).");
  const anterior = await anticipacionDeLaCampania(tid, c);
  c.anticipacionPersonaDias = n;
  await c.save();
  console.log(`[campania-vacaciones] ${String(c._id)}: anticipación de ${anterior} a ${n} días (por ${actorId || "—"})`);
  return { anticipacionDias: n, aplicado: anterior !== n };
}

/**
 * LA VENTANA DE LA CAMPAÑA (07/12/2026, pedido del usuario: «necesito editar la ventana de campaña»), en borrador o
 * lanzada. Rige para lo que se proponga y se asigne desde ahora. En una lanzada no se puede dejar afuera nada ya
 * propuesto, asignado u otorgado (se dice de quién), y el plazo para elegir más el aviso tienen que entrar. No avisa
 * a nadie. La ventana de goce de cada persona (la de su área o proyecto, si tiene) sigue rigiendo aparte.
 */
export async function cambiarVentana(tid: Types.ObjectId, id: string, body: { desde?: unknown; hasta?: unknown }, actorId: string | null) {
  const c = await cargarCampania(tid, id);
  if (c.estado === "cerrada") throw new ErrorVacacion("La campaña está cerrada.");
  const nueva = { desde: String(body?.desde ?? "").trim().slice(0, 10), hasta: String(body?.hasta ?? "").trim().slice(0, 10) };
  const hoy = hoyArgentina();
  const error = errorDeVentanaDeCampania(nueva, hoy);
  if (error) throw new ErrorVacacion(error);
  const anterior = { desde: c.ventanaDesde, hasta: c.ventanaHasta };
  if (anterior.desde === nueva.desde && anterior.hasta === nueva.hasta) return { ventana: nueva, aplicado: false };
  if (c.estado === "lanzada") {
    if (c.fechaLimite && sumarDias(c.fechaLimite, c.avisoMinimoDias) > nueva.hasta) throw new ErrorVacacion(`Con la fecha límite del ${fechaCorta(c.fechaLimite)} y el aviso de ${c.avisoMinimoDias} días, a quien no elija la empresa le asignaría desde el ${fechaCorta(sumarDias(c.fechaLimite, c.avisoMinimoDias))}: la ventana tiene que llegar por lo menos hasta ahí.`);
    const invs: any[] = await InvitacionVacaciones.find({ tenantId: tid, campaniaId: c._id, estado: { $ne: "retirada" } }).select("nombre tramos asignacion").lean();
    const afuera = invs.filter((i) => [...(i.tramos || []), ...(i.asignacion?.desde ? [i.asignacion] : [])].some((t: any) => t?.desde && t?.hasta && (t.desde < nueva.desde || t.hasta > nueva.hasta)));
    if (afuera.length) throw new ErrorVacacion(`Quedarían fuera de la ventana fechas ya elegidas o asignadas de ${afuera.length} persona(s): ${afuera.slice(0, 5).map((i) => i.nombre || "—").join(", ")}${afuera.length > 5 ? "…" : ""}. Ampliá la ventana o cambiá esas fechas primero.`);
  }
  c.ventanaDesde = nueva.desde;
  c.ventanaHasta = nueva.hasta;
  await c.save();
  console.log(`[campania-vacaciones] ${String(c._id)}: ventana del ${anterior.desde} al ${anterior.hasta} → del ${nueva.desde} al ${nueva.hasta} (por ${actorId || "—"})`);
  return { ventana: nueva, aplicado: true };
}

/**
 * LOS DÍAS DE LA SEMANA EN QUE PUEDE EMPEZAR UN TRAMO (23/11/2026), en borrador o lanzada. Vale para lo que se
 * proponga y se sugiera desde ahora: lo ya propuesto u otorgado no se toca. Vacío = cualquier día.
 */
export async function cambiarDiasDeInicio(tid: Types.ObjectId, id: string, dias: unknown, actorId: string | null) {
  const c = await cargarCampania(tid, id);
  if (c.estado === "cerrada") throw new ErrorVacacion("La campaña está cerrada.");
  if (dias !== undefined && dias !== null && !Array.isArray(dias)) throw new ErrorVacacion("Los días de inicio tienen que ser una lista.");
  const anterior = normalizarDiasDeInicio(c.diasDeInicio);
  const nuevos = normalizarDiasDeInicio(dias);
  if (anterior.join(",") === nuevos.join(",")) return { diasDeInicio: nuevos, aplicado: false };
  c.diasDeInicio = nuevos;
  await c.save();
  console.log(`[campania-vacaciones] ${String(c._id)}: días de inicio de ${textoDiasDeInicio(anterior)} a ${textoDiasDeInicio(nuevos)} (por ${actorId || "—"})`);
  return { diasDeInicio: nuevos, aplicado: true };
}

/** Rearma los turnos por antigüedad de una campaña lanzada (también se rearman solos al cambiar una regla). */
export async function rearmarTurnos(tid: Types.ObjectId, id: string) {
  const c = await cargarCampania(tid, id);
  if (c.estado !== "lanzada") throw new ErrorVacacion("Los turnos se arman en una campaña lanzada.");
  return recalcularTurnos(tid, c);
}

export async function cerrarCampania(tid: Types.ObjectId, id: string, actorId: string) {
  const c = await cargarCampania(tid, id);
  if (c.estado === "cerrada") return c;
  const pendientes = await InvitacionVacaciones.countDocuments({ tenantId: tid, campaniaId: c._id, estado: { $nin: RESUELTOS } });
  if (pendientes > 0) throw new ErrorVacacion(`Quedan ${pendientes} persona(s) sin el otorgamiento notificado. La obligación de otorgar las vacaciones es de la empresa: asignales las fechas antes de cerrar.`);
  c.estado = "cerrada";
  c.cerradaPor = oid(actorId);
  c.cerradaAt = new Date();
  await c.save();
  return c;
}

/** El reporte del período: quién tiene días sin gozar, cuántos, y cómo está la notificación. CSV con «;» (Excel en castellano). */
export async function reporteCsv(tid: Types.ObjectId, id: string): Promise<{ nombre: string; csv: string }> {
  const { campania, invitaciones } = await tablero(tid, id);
  const f = (d?: Date | string | null) => (d ? new Date(d).toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" }) : "");
  const celda = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const filas = [
    ["Colaborador", "Días a otorgar", "Estado", "Fecha límite", "Invitado", "Acusó recibo de la invitación", "Fechas", "Asignadas por la empresa", "Aviso escrito enviado", "Acusó recibo del aviso"],
    ...invitaciones.map((i: any) => [
      i.nombre,
      i.asignacion?.dias || i.diasDisponibles,
      i.etiquetaEstado,
      fechaCorta(i.fechaLimite),
      f(i.invitadoAt),
      f(i.acuseInvitacionAt),
      fechasDe(i).map(periodoTexto).join(" · "),
      i.estado === "asignado_por_empresa_notificado" ? "Sí" : "",
      f(i.notificacion?.enviadaAt),
      f(i.acuseOtorgamientoAt),
    ]),
  ];
  return { nombre: `campania-vacaciones-${campania.anio}.csv`, csv: "﻿" + filas.map((r) => r.map(celda).join(";")).join("\r\n") };
}

/* ─────────────────────────── La persona ─────────────────────────── */

/** Su invitación de la campaña lanzada (la más nueva), o null. */
async function invitacionActivaDe(tid: Types.ObjectId, userId: string) {
  const lanzadas = await CampaniaVacaciones.find({ tenantId: tid, estado: "lanzada" }).select("_id").lean();
  if (lanzadas.length === 0) return null;
  return InvitacionVacaciones.findOne({ tenantId: tid, userId: oid(userId), campaniaId: { $in: lanzadas.map((c) => c._id) }, estado: { $ne: "retirada" } }).sort({ createdAt: -1 });
}

/** Lo que muestra «Elegí tus vacaciones» en la app. `pendienteDeAccion`: si la tarjeta tiene que estar a la vista. */
export async function miInvitacion(tid: Types.ObjectId, userId: string) {
  const inv = await invitacionActivaDe(tid, userId);
  if (!inv) return null;
  const c = await CampaniaVacaciones.findById(inv.campaniaId).lean();
  if (!c) return null;
  const hoy = hoyArgentina();
  const idsVac = [...(inv.tramos || []).map((t) => t.vacationId), inv.asignacion?.vacationId].filter(Boolean);
  const vacaciones = idsVac.length ? await Vacation.find({ _id: { $in: idsVac } }).select("status startDate endDate daysRequested pdfPreAprobacionUrl requiresSignature signatureStatus").lean() : [];
  // En plazo, pero puede tener que esperar su turno (eligen primero las más antiguas de su rol).
  const enPlazo = PUEDE_PROPONER.includes(inv.estado) && hoy <= inv.fechaLimite;
  const turno = inv.turnos?.length ? await estadoDelTurnoDe(inv, hoy) : null;
  /*
    OTRO TRAMO CON LA PROPUESTA YA ENVIADA (09/12/2026, pedido del usuario): si le quedan días y no venció el plazo,
    vuelve a «Solicitar» con la misma pantalla y las mismas reglas; lo nuevo se suma a lo ya propuesto
    (`proponerFechas` conserva los tramos anteriores). `diasDisponibles` es entonces lo que queda por elegir.
  */
  const otroTramo = inv.estado === "propuso_fechas" && hoy <= inv.fechaLimite;
  const diasDisponibles = enPlazo || otroTramo ? await diasAhora(tid, userId, c.anio) : inv.diasDisponibles;
  const puedeProponer = (enPlazo && (turno?.abierto ?? true)) || (otroTramo && diasDisponibles > 0);
  const otorgada = OTORGADOS.includes(inv.estado);
  // Quiénes van a revisar lo que proponga (08/12/2026): la misma cadena que se arma al crear la solicitud. Sólo si puede proponer.
  const [feriados, anticipacionDias, revisan] = await Promise.all([
    feriadosDeLaCampania(tid, c),
    anticipacionQueRige(tid, c),
    puedeProponer ? cadenaDeAprobacion(tid, userId).then(quienesRevisan).catch(() => null) : Promise.resolve(null),
  ]);
  const { historial: _h, ...resto } = inv.toObject();
  return {
    invitacion: resto,
    campania: { _id: c._id, nombre: c.nombre, anio: c.anio, ventanaDesde: c.ventanaDesde, ventanaHasta: c.ventanaHasta, avisoMinimoDias: c.avisoMinimoDias, ...reglasDeEleccion(c, inv), eleccionLibre: !!inv.eleccionLibre, feriados, anticipacionDias, fechaLimite: inv.fechaLimite },
    estadoVisible: estadoVisible(inv.estado, fechasDe(inv), hoy),
    diasDisponibles,
    diasParaLaFechaLimite: diasHasta(hoy, inv.fechaLimite),
    puedeProponer,
    /** Su turno para elegir por antigüedad, si tiene: si ya se abrió, desde cuándo y cuántas espera. */
    turno: turno && enPlazo ? turno : null,
    // Lo que elige la persona no espera el aviso (23/11/2026): desde mañana.
    primerInicioPosible: primerInicioPropuesto(hoy, anticipacionDias),
    /** Los niveles que revisan su propuesta antes de RR.HH. («supervisor», «coordinador»); null si no se pudo saber. */
    revisan,
    vacaciones,
    pendienteDeAccion: enPlazo || inv.estado === "propuso_fechas" || inv.estado === "vencido_sin_definir" || (otorgada && !inv.acuseOtorgamientoAt),
    hoy,
  };
}

async function invitacionParaAccion(tid: Types.ObjectId, userId: string) {
  const inv = await invitacionActivaDe(tid, userId);
  if (!inv) throw new ErrorVacacion("No tenés una invitación activa para elegir vacaciones.", 404);
  return inv;
}

/** El acuse de recibo de la invitación: fecha y hora, una sola vez. */
export async function acusarInvitacion(tid: Types.ObjectId, userId: string) {
  const inv = await invitacionParaAccion(tid, userId);
  if (!inv.acuseInvitacionAt) {
    inv.acuseInvitacionAt = new Date();
    if (inv.estado === "invitado") inv.estado = "acuso_recibo";
    inv.historial.push(paso("acuse_invitacion", userId, "Acusó recibo de la invitación."));
    await inv.save();
  }
  return miInvitacion(tid, userId);
}

/**
 * LA PROPUESTA: valida con las reglas de la campaña (ventana, aviso, tramo mínimo, que no se pase de los
 * días; desde el 28/11/2026 no hace falta elegirlos todos) y crea una vacación por tramo, que sube por la jerarquía. Si una no se puede
 * crear (solapamiento con su equipo), no queda ninguna: se propone todo junto o nada.
 */
export async function proponerFechas(tid: Types.ObjectId, userId: string, tramos: Tramo[]) {
  const inv = await invitacionParaAccion(tid, userId);
  const c = await CampaniaVacaciones.findById(inv.campaniaId);
  if (!c) throw new ErrorVacacion("La campaña ya no existe.", 404);
  const hoy = hoyArgentina();
  // Con la propuesta enviada se puede sumar otro tramo con los días que quedan (09/12/2026); ver `miInvitacion`.
  const otroTramo = inv.estado === "propuso_fechas";
  if (!PUEDE_PROPONER.includes(inv.estado) && !otroTramo) throw new ErrorVacacion("Ya no se pueden proponer fechas en esta campaña.");
  if (hoy > inv.fechaLimite) throw new ErrorVacacion(`El plazo para elegir venció el ${fechaCorta(inv.fechaLimite)}: la empresa te asigna las fechas.`);
  if (inv.turnos?.length && !otroTramo) {
    const turno = await estadoDelTurnoDe(inv, hoy);
    if (!turno.abierto) throw new ErrorVacacion(`Todavía no es tu turno: en tu rol eligen primero las personas con más antigüedad (${turno.regla}). Podés elegir desde el ${fechaCorta(turno.desde || "")}, o antes si ya eligieron las ${turno.esperando} que tenés adelante.`);
  }
  const limpios = (Array.isArray(tramos) ? tramos : []).map((t) => ({ desde: String(t?.desde || "").slice(0, 10), hasta: String(t?.hasta || "").slice(0, 10) }));
  const dias = await diasAhora(tid, userId, c.anio);
  if (otroTramo && dias <= 0) throw new ErrorVacacion("Ya propusiste todos tus días: esperá la aprobación.");
  const errores = validarPropuesta({ tramos: limpios, diasDisponibles: dias, ventana: ventanaDe(c), ventanaPersona: inv.ventanaPersona?.enabled ? (inv.ventanaPersona as any) : null, hoy, avisoDias: c.avisoMinimoDias, minPorTramo: reglasDeEleccion(c, inv).minDiasPorTramo, diasCorridos: inv.diasCorridos, diasDeInicio: reglasDeEleccion(c, inv).diasDeInicio, feriados: await feriadosDeLaCampania(tid, c), anticipacionDias: await anticipacionQueRige(tid, c) });
  if (errores.length) throw new ErrorVacacion(errores.join(" "));

  const creadas: IVacation[] = [];
  try {
    for (const t of limpios) {
      creadas.push(
        await crearVacacionParaPersona({ tenantId: tid, userId, startDate: `${t.desde}T00:00:00.000Z`, endDate: `${t.hasta}T00:00:00.000Z`, reason: "Vacaciones elegidas en la campaña de goce", origen: "campania", campaniaId: c._id as any, periodoSaldo: c.anio }),
      );
    }
  } catch (e) {
    // Todo o nada: se deshacen las que alcanzaron a crearse (y su movimiento de saldo).
    for (const v of creadas) {
      await Vacation.deleteOne({ _id: v._id }).catch(() => undefined);
      await adjustBalanceOnRequestChange(v.tenantId, v.userId, v.startDate.getFullYear(), v.daysRequested, "cancel").catch(() => undefined);
    }
    throw e;
  }
  for (const v of creadas) await iniciarAprobacion(v, tid).catch((e) => console.error("[CAMPANIA] iniciar aprobación:", e?.message || e));

  // Lo que siga en juego de una propuesta anterior (tramos aprobados) se conserva; se suman los nuevos.
  const anteriores = (inv.tramos || []).filter((t) => t.vacationId);
  inv.tramos = [...anteriores, ...creadas.map((v) => ({ desde: iso(v.startDate), hasta: iso(v.endDate), dias: v.daysRequested, vacationId: v._id as any }))] as any;
  inv.estado = "propuso_fechas";
  inv.propuestaAt = new Date();
  inv.rechazo = null;
  if (!inv.acuseInvitacionAt) {
    inv.acuseInvitacionAt = new Date();
    inv.historial.push(paso("acuse_invitacion", userId, "Acuse implícito: propuso fechas."));
  }
  inv.historial.push(paso("propuso", userId, limpios.map(periodoTexto).join("; ")));
  await inv.save();
  return miInvitacion(tid, userId);
}

/**
 * LA PERSONA CANCELA SU PROPUESTA (16/11/2026): mientras no esté aprobada (ningún tramo aprobado ni
 * entregado) se cancelan todos sus tramos en juego, se devuelven los días y vuelve a poder elegir. No se
 * edita: para cambiar las fechas, se cancela y se propone de nuevo.
 */
export async function cancelarPropuesta(tid: Types.ObjectId, userId: string) {
  const inv = await invitacionParaAccion(tid, userId);
  const ids = (inv.tramos || []).map((t) => t.vacationId).filter(Boolean);
  const vacs = ids.length ? await Vacation.find({ _id: { $in: ids }, tenantId: tid }) : [];
  const enJuego = vacs.filter((v) => !["rejected", "cancelled"].includes(v.status));
  if (enJuego.length === 0) throw new ErrorVacacion("No tenés una propuesta para cancelar.");
  if (enJuego.some((v) => ["approved", "delivered"].includes(v.status))) throw new ErrorVacacion("Tu propuesta ya fue aprobada: no se puede cancelar desde acá. Si necesitás cambiarla, hablá con RR.HH.");
  for (const v of enJuego) {
    v.status = "cancelled";
    v.cancelledAt = new Date();
    await v.save();
    await adjustBalanceOnRequestChange(v.tenantId, v.userId, v.startDate.getFullYear(), v.daysRequested, "cancel").catch((e) => console.error("[CAMPANIA] saldo al cancelar:", e?.message || e));
  }
  inv.tramos = [] as any;
  inv.estado = inv.acuseInvitacionAt ? "acuso_recibo" : "invitado";
  inv.rechazo = null;
  inv.notificacion = null;
  inv.historial.push(paso("propuesta_cancelada", userId, `Canceló su propuesta: ${enJuego.map((v) => periodoTexto({ desde: iso(v.startDate), hasta: iso(v.endDate) })).join("; ")}.`));
  await inv.save();
  return miInvitacion(tid, userId);
}

/** El acuse de recibo del aviso por escrito del otorgamiento. */
export async function acusarOtorgamiento(tid: Types.ObjectId, userId: string) {
  const inv = await invitacionParaAccion(tid, userId);
  if (!OTORGADOS.includes(inv.estado)) throw new ErrorVacacion("Todavía no hay vacaciones otorgadas para acusar recibo.");
  if (!inv.acuseOtorgamientoAt) {
    inv.acuseOtorgamientoAt = new Date();
    inv.historial.push(paso("acuse_otorgamiento", userId, "Acusó recibo del aviso por escrito del otorgamiento."));
    await inv.save();
  }
  return miInvitacion(tid, userId);
}

/* ─────────────────────────── Enganches con aprobar / rechazar / cancelar ─────────────────────────── */

/** Antes de que el admin apruebe una vacación de la campaña: dentro de la ventana; el aviso, sólo si la asignó la empresa. */
export async function erroresDeOtorgamiento(v: IVacation): Promise<string[]> {
  if (!v.campaniaId) return [];
  const c = await CampaniaVacaciones.findById(v.campaniaId).lean();
  if (!c) return [];
  return validarOtorgamiento({ hoy: hoyArgentina(), desde: iso(v.startDate), hasta: iso(v.endDate), avisoDias: c.avisoMinimoDias, ventana: ventanaDe(c), porLaEmpresa: !!v.asignadaPorEmpresa });
}

/** Aprobada una vacación de la campaña: si ya están aprobados todos los tramos de la propuesta, queda otorgada y notificada. */
export async function alAprobarseEnLaCampania(v: IVacation) {
  if (!v.campaniaId || v.asignadaPorEmpresa) return;
  const inv = await InvitacionVacaciones.findOne({ campaniaId: v.campaniaId, userId: v.userId });
  const c = await CampaniaVacaciones.findById(v.campaniaId);
  if (!inv || !c || inv.estado !== "propuso_fechas") return;
  inv.historial.push(paso("tramo_aprobado", v.approvedBy ? String(v.approvedBy) : null, `${periodoTexto({ desde: iso(v.startDate), hasta: iso(v.endDate) })}.`));
  const ids = (inv.tramos || []).map((t) => t.vacationId).filter(Boolean);
  const vacs = await Vacation.find({ _id: { $in: ids } }).select("status startDate endDate daysRequested pdfPreAprobacionUrl").lean();
  const enJuego = vacs.filter((x: any) => !["rejected", "cancelled"].includes(x.status));
  if (enJuego.length > 0 && enJuego.every((x: any) => ["approved", "delivered"].includes(x.status))) {
    const tramos = enJuego.map((x: any) => ({ desde: iso(x.startDate), hasta: iso(x.endDate), dias: x.daysRequested }));
    const texto = textoDeOtorgamiento(c, inv.nombre, tramos, false);
    inv.estado = "aprobado_notificado";
    inv.notificacion = { enviadaAt: new Date(), texto, pdfUrls: enJuego.map((x: any) => x.pdfPreAprobacionUrl).filter(Boolean) };
    inv.historial.push(paso("otorgado", v.approvedBy ? String(v.approvedBy) : null, "Otorgadas y notificadas por escrito."));
    await inv.save();
    await notificar({ tenantId: inv.tenantId, destinatarios: [String(inv.userId)], type: NOVEDAD_VACACION_OTORGADA, title: "Tus vacaciones fueron otorgadas", message: `${texto} Entrá a «Elegí tus vacaciones» para acusar recibo.`, refId: c._id as any });
    return;
  }
  await inv.save();
}

/**
 * Rechazada o cancelada una vacación de la campaña: si la había propuesto la persona, vuelve a elegir esos
 * días (los demás tramos siguen); si la había asignado la empresa, vuelve a quedar para asignar.
 */
export async function alSalirDeLaCampania(v: IVacation, motivo: string, porLaPersona = false, opciones: { eliminadaPor?: string | null; porAdmin?: boolean } = {}) {
  if (!v.campaniaId) return;
  const inv = await InvitacionVacaciones.findOne({ campaniaId: v.campaniaId, userId: v.userId });
  if (!inv) return;
  const periodo = periodoTexto({ desde: iso(v.startDate), hasta: iso(v.endDate) });
  /*
    LA ELIMINÓ EL ADMINISTRADOR (24/11/2026, pedido del usuario): se borra TODO el registro de la persona en la
    campaña —invitación, acuse de recibo, propuesta, aviso, historial—, no sólo el tramo. Antes quedaba en «Acusó
    recibo» con el acuse y la fecha a la vista, como si nada hubiera pasado. Si le queda OTRA solicitud de la
    campaña (otro tramo o una asignación), no se borra: se saca este tramo y se anota, porque esas solicitudes
    siguen colgando de la invitación.

    SIGUE EN LA CAMPAÑA (08/12/2026, pedido del usuario): borrar la invitación lo dejaba fuera de la campaña y sin
    la tarjeta «Vacaciones» en la app («es como que lo eliminó de la campaña»). Ahora la invitación vuelve a cero
    —sin acuse, propuesta, asignación ni aviso: nada queda a la vista como si no hubiera pasado— y se le avisa
    que vuelva a elegir. Sacarlo de la campaña es otra cosa: el tacho del tablero (`eliminarInvitacion`).
  */
  if (opciones.eliminadaPor !== undefined && opciones.porAdmin) {
    const otrosTramos = (inv.tramos || []).filter((t) => t.vacationId && String(t.vacationId) !== String(v._id));
    const otraAsignacion = inv.asignacion?.vacationId && String(inv.asignacion.vacationId) !== String(v._id);
    if (otrosTramos.length === 0 && !otraAsignacion) {
      await reiniciarInvitacion(inv, opciones.eliminadaPor, `El administrador eliminó la solicitud ${periodo}: vuelve a elegir desde cero.`);
      return;
    }
    inv.tramos = otrosTramos as any;
    if (inv.asignacion?.vacationId && String(inv.asignacion.vacationId) === String(v._id)) inv.asignacion = null;
    inv.historial.push(paso("solicitud_eliminada", opciones.eliminadaPor, `El administrador eliminó la solicitud ${periodo}. Le quedan ${otrosTramos.length} tramo(s)${otraAsignacion ? " y la asignación" : ""} en la campaña.`));
    await inv.save();
    return;
  }
  /*
    LA SOLICITUD SE ELIMINÓ (23/11/2026, Xiara Soria Rebora): antes el borrado no avisaba a la campaña y la
    invitación quedaba en «Propuso fechas» apuntando a una solicitud que ya no existe. Se saca el tramo y, si no le
    queda nada propuesto, vuelve a elegir (invitado o acusó recibo), sin figurar como rechazada. Si las fechas las
    había asignado la empresa, vale lo de siempre: queda para volver a asignar.
  */
  if (opciones.eliminadaPor !== undefined && !v.asignadaPorEmpresa) {
    inv.tramos = (inv.tramos || []).filter((t) => String(t.vacationId) !== String(v._id)) as any;
    if (inv.tramos.length === 0 && inv.estado === "propuso_fechas") {
      inv.estado = inv.acuseInvitacionAt ? "acuso_recibo" : "invitado";
      inv.rechazo = null;
      inv.notificacion = null;
    }
    inv.historial.push(paso("solicitud_eliminada", opciones.eliminadaPor, `Se eliminó la solicitud ${periodo}${inv.tramos.length ? "" : ": vuelve a elegir"}.`));
    await inv.save();
    return;
  }
  if (v.asignadaPorEmpresa) {
    inv.estado = "vencido_sin_definir";
    inv.asignacion = null;
    inv.notificacion = null;
    inv.historial.push(paso("asignacion_anulada", null, `${motivo}: ${periodo}. Hay que volver a asignarle las fechas.`));
  } else {
    inv.tramos = (inv.tramos || []).filter((t) => String(t.vacationId) !== String(v._id)) as any;
    // La cancela la persona y no le queda nada propuesto: vuelve a elegir, sin que figure como rechazada.
    if (porLaPersona && inv.tramos.length === 0 && inv.estado === "propuso_fechas") {
      inv.estado = inv.acuseInvitacionAt ? "acuso_recibo" : "invitado";
      inv.rechazo = null;
      inv.notificacion = null;
      inv.historial.push(paso("propuesta_cancelada", String(v.userId), `Canceló su propuesta: ${periodo}.`));
      await inv.save();
      return;
    }
    inv.estado = "rechazada";
    inv.rechazo = { motivo, at: new Date() };
    inv.notificacion = null;
    inv.historial.push(paso("tramo_rechazado", null, `${motivo}: ${periodo}. Vuelve a elegir esos días.`));
  }
  await inv.save();
}

/**
 * BORRA EL REGISTRO ENTERO de una persona en la campaña: la invitación con su acuse, propuesta, aviso, historial y
 * recordatorios. Queda fuera de la campaña (no «retirada»: desaparece). Si la campaña está lanzada se rearman los
 * turnos por antigüedad, que dependen de quiénes están. Se anota en la consola, porque el registro ya no existe.
 */
async function reiniciarInvitacion(inv: IInvitacionVacaciones, actorId: string | null, detalle: string) {
  const c = await CampaniaVacaciones.findById(inv.campaniaId);
  const hoy = hoyArgentina();
  inv.estado = "invitado";
  inv.acuseInvitacionAt = null;
  inv.propuestaAt = null;
  inv.tramos = [] as any;
  inv.rechazo = null;
  inv.asignacion = null;
  inv.notificacion = null;
  inv.acuseOtorgamientoAt = null;
  // Si el plazo de la campaña ya pasó, uno nuevo desde hoy (como al volver a invitar).
  if (c) inv.fechaLimite = c.fechaLimite && c.fechaLimite >= hoy ? c.fechaLimite : calcularFechaLimite(hoy, c.plazoParaDefinirDias);
  inv.historial.push(paso("reiniciada", actorId, detalle));
  await inv.save();
  if (c && c.estado === "lanzada") {
    await recalcularTurnos(c.tenantId as Types.ObjectId, c).catch((e) => console.error("[CAMPANIA] turnos al reiniciar:", e?.message || e));
    await avisarInvitacion(c.tenantId as Types.ObjectId, c, [{ userId: inv.userId as Types.ObjectId, diasDisponibles: inv.diasDisponibles }], inv.fechaLimite).catch((e) => console.error("[CAMPANIA] aviso al reiniciar:", e?.message || e));
  }
}

async function borrarInvitacion(inv: IInvitacionVacaciones, porque: string) {
  const c = await CampaniaVacaciones.findById(inv.campaniaId);
  await InvitacionVacaciones.deleteOne({ _id: inv._id });
  console.log(`[campania-vacaciones] ${String(inv.campaniaId)}: se borró el registro de ${inv.nombre || String(inv.userId)} (${inv.estado}) porque ${porque}.`);
  if (c && c.estado === "lanzada") await recalcularTurnos(c.tenantId as Types.ObjectId, c).catch((e) => console.error("[CAMPANIA] turnos al borrar:", e?.message || e));
}

/**
 * Borrar el registro de una persona desde la campaña (24/11/2026). Sólo si no le queda ninguna solicitud de
 * vacaciones de la campaña: las solicitudes cuelgan de la invitación, y borrarla con solicitudes vivas las dejaría
 * sin dueño. Primero se eliminan (o rechazan) esas solicitudes; al eliminar la última desde el admin, el registro
 * se borra solo (ver `alSalirDeLaCampania`).
 */
/**
 * ELIMINAR UNA CAMPAÑA ENTERA (07/12/2026, pedido del usuario: «que a todos se les borren las vacaciones que habían
 * pedido en esta campaña inmediatamente»). En cualquier estado. Borra:
 *  · TODAS las solicitudes de vacaciones de la campaña (pendientes, preaprobadas, aprobadas u otorgadas), y los días
 *    que tenían reservados o tomados vuelven al saldo, igual que el tacho de Vacaciones;
 *  · las invitaciones (acuses, propuestas, historial), así a nadie le queda la tarjeta en la app;
 *  · la campaña.
 * No avisa a nadie. Antes de borrar deja una copia de todo en `migraciones-respaldo/` del server, para poder
 * reconstruirlo si fue un error. `enSeco`: sólo cuenta qué se borraría.
 */
export async function eliminarCampania(tid: Types.ObjectId, id: string, actorId: string | null, opciones: { enSeco?: boolean; confirmarNombre?: string | null } = {}) {
  const c = await cargarCampania(tid, id);
  // Un borrador se borra con una confirmación; una lanzada o cerrada, escribiendo su nombre (07/12/2026).
  const noSePuede = opciones.enSeco ? "" : errorAlEliminarCampania(c, opciones.confirmarNombre);
  if (noSePuede) throw new ErrorVacacion(noSePuede);
  const invs: any[] = await InvitacionVacaciones.find({ tenantId: tid, campaniaId: c._id }).lean();
  // Las de la campaña, y por las dudas también las que las invitaciones nombran.
  const idsDeInvitaciones = invs.flatMap((i) => [...(i.tramos || []).map((t: any) => t.vacationId), i.asignacion?.vacationId]).filter(Boolean);
  const vacs: any[] = await Vacation.find({ tenantId: tid, $or: [{ campaniaId: c._id }, ...(idsDeInvitaciones.length ? [{ _id: { $in: idsDeInvitaciones } }] : [])] }).lean();
  const porEstado: Record<string, number> = {};
  for (const v of vacs) porEstado[v.status] = (porEstado[v.status] || 0) + 1;
  const resumen = { campania: c.nombre, estado: c.estado, invitaciones: invs.length, vacaciones: vacs.length, personasConVacaciones: new Set(vacs.map((v) => String(v.userId))).size, porEstado };
  if (opciones.enSeco) return { ...resumen, eliminada: false };

  let respaldo = "";
  try {
    const carpeta = path.resolve(process.cwd(), "migraciones-respaldo");
    fs.mkdirSync(carpeta, { recursive: true });
    respaldo = path.join(carpeta, `campania-eliminada-${String(c._id)}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
    fs.writeFileSync(respaldo, JSON.stringify({ eliminadaPor: actorId, eliminadaAt: new Date(), campania: c.toObject(), invitaciones: invs, vacaciones: vacs }, null, 1));
  } catch (e: any) {
    // Sin respaldo no se borra: es lo único que permitiría deshacerlo.
    throw new ErrorVacacion(`No se pudo guardar la copia de respaldo, así que no se borró nada: ${e?.message || e}`, 500);
  }

  for (const v of vacs) {
    await Vacation.deleteOne({ _id: v._id, tenantId: tid });
    if (["pending", "pre_approved", "approved", "delivered"].includes(v.status)) {
      await adjustBalanceOnRequestChange(tid, v.userId, new Date(v.startDate).getFullYear(), v.daysRequested, "cancel").catch((e) => console.error("[CAMPANIA] saldo al eliminar la campaña:", e?.message || e));
    }
  }
  await InvitacionVacaciones.deleteMany({ tenantId: tid, campaniaId: c._id });
  await CampaniaVacaciones.deleteOne({ _id: c._id, tenantId: tid });
  console.log(`[campania-vacaciones] ELIMINADA «${c.nombre}» (${String(c._id)}) por ${actorId || "—"}: ${vacs.length} vacaciones de ${resumen.personasConVacaciones} personas, ${invs.length} invitaciones. Respaldo: ${respaldo}`);
  return { ...resumen, eliminada: true };
}

/**
 * VUELVE A CERO A ESAS PERSONAS (lo comparten el reseteo de la campaña y el de una persona, 14/12/2026): borra esas
 * solicitudes (las reservadas vuelven al saldo), la invitación queda en «Invitado» sin acuse, propuesta, asignación,
 * aviso, recordatorios ni historial (sólo el paso «reseteada»), Elige libre apagado, Días extra de la campaña en 0, y
 * le llega el aviso de que su campaña fue reseteada. Quién se puede resetear lo decide quien llama.
 */
async function reiniciarDesdeCero(tid: Types.ObjectId, c: ICampaniaVacaciones, aResetear: IInvitacionVacaciones[], vacsABorrar: any[], actorId: string | null, quien: string) {
  for (const v of vacsABorrar) {
    await Vacation.deleteOne({ _id: v._id, tenantId: tid });
    // Aprobadas o entregadas sólo llegan acá desde el reseteo de una persona, confirmándolas aparte: sus días vuelven igual.
    if (["pending", "pre_approved", "approved", "delivered"].includes(v.status)) {
      await adjustBalanceOnRequestChange(tid, v.userId, new Date(v.startDate).getFullYear(), v.daysRequested, "cancel").catch((e) => console.error("[CAMPANIA] saldo al resetear:", e?.message || e));
    }
  }
  // Sus documentos salen del circuito de Dropbox Sign, como al eliminar una solicitud (`resetearVacacion`).
  if (vacsABorrar.length) {
    const docs = await DocumentoGenerado.find({ tenantId: tid, clase: "vacacion", refId: { $in: vacsABorrar.map((v) => v._id) } }).select("_id codigo").lean();
    if (docs.length) {
      await DropboxSignEnvio.deleteMany({ tenantId: tid, codigo: { $in: docs.map((d: any) => d.codigo) }, estado: "en_cola" });
      await DocumentoGenerado.updateMany({ _id: { $in: docs.map((d: any) => d._id) } }, { $unset: { clase: "", refId: "" } });
    }
  }
  const hoy = hoyArgentina();
  const limite = c.fechaLimite && c.fechaLimite >= hoy ? c.fechaLimite : calcularFechaLimite(hoy, c.plazoParaDefinirDias);
  const avisos: { userId: Types.ObjectId; diasDisponibles: number }[] = [];
  for (const inv of aResetear) {
    inv.estado = "invitado";
    inv.invitadoAt = new Date();
    inv.acuseInvitacionAt = null;
    inv.propuestaAt = null;
    inv.tramos = [] as any;
    inv.rechazo = null;
    inv.asignacion = null;
    inv.notificacion = null;
    inv.acuseOtorgamientoAt = null;
    inv.eleccionLibre = false;
    inv.recordatorios = [] as any;
    inv.fechaLimite = limite;
    inv.diasDisponibles = Math.round(await diasAhora(tid, String(inv.userId), c.anio).catch(() => inv.diasDisponibles));
    inv.historial = [paso("reseteada", actorId, `${quien}: vuelve a elegir ${inv.diasDisponibles} días entre el ${fechaCorta(c.ventanaDesde)} y el ${fechaCorta(c.ventanaHasta)}, hasta el ${fechaCorta(limite)}.`)] as any;
    await inv.save();
    avisos.push({ userId: inv.userId as Types.ObjectId, diasDisponibles: inv.diasDisponibles });
  }
  if (aResetear.length) {
    await DiasPorCampania.bulkWrite(
      aResetear.map((inv) => ({
        updateOne: {
          filter: { _id: `${String(tid)}:${String(inv.userId)}:${c.anio}` },
          update: { $set: { tenantId: tid, userId: inv.userId, anio: c.anio, diasExtra: 0, ...(actorId && Types.ObjectId.isValid(actorId) ? { actualizadoPor: oid(actorId) } : {}) } },
          upsert: true,
        },
      })),
    );
  }
  olvidarDiasDeLasCampanias(String(tid));
  await recalcularTurnos(tid, c).catch((e) => console.error("[CAMPANIA] turnos al resetear:", e?.message || e));
  await avisarInvitacion(tid, c, avisos, limite, { reseteada: true }).catch((e) => console.error("[CAMPANIA] avisos al resetear:", e?.message || e));
}

/**
 * RESETEAR UNA PERSONA (14/12/2026, pedido del usuario: «un botón de reset por persona»): lo mismo que el reseteo de
 * la campaña, para una sola invitación. Misma regla: con vacaciones de la campaña aprobadas o entregadas no se
 * resetea (primero se eliminan desde Vacaciones). Deja copia en `migraciones-respaldo/`. `enSeco`: sólo la cuenta.
 */
export async function resetearInvitacion(tid: Types.ObjectId, campaniaId: string, invId: string, actorId: string | null, opciones: { enSeco?: boolean; incluirOtorgadas?: boolean } = {}) {
  const c = await cargarCampania(tid, campaniaId);
  if (c.estado !== "lanzada") throw new ErrorVacacion(`«${c.nombre}» está ${c.estado}: sólo se resetea en una campaña lanzada.`);
  const inv = await cargarInvitacion(tid, campaniaId, invId);
  if (inv.estado === "retirada") throw new ErrorVacacion(`${inv.nombre || "La persona"} está fuera de la campaña: no hay nada que resetear.`);
  const ids = [...(inv.tramos || []).map((t) => t.vacationId), inv.asignacion?.vacationId].filter(Boolean);
  const vacs: any[] = await Vacation.find({ tenantId: tid, userId: inv.userId, $or: [{ campaniaId: c._id }, ...(ids.length ? [{ _id: { $in: ids } }] : [])] }).lean();
  const otorgadas = vacs.filter((v) => ESTADOS_QUE_SE_RESPETAN_AL_RESETEAR.includes(v.status));
  const nombre = inv.nombre || String(inv.userId);
  /*
    OTORGADAS (14/12/2026, pedido del usuario: «ya la eliminé y todavía no me deja»): borrar el documento firmado desde
    «Firmados» no elimina la vacación firmada, así que quedaba trabada. En el reseteo de UNA persona se pueden incluir,
    confirmándolas aparte (`incluirOtorgadas`): se eliminan y sus días vuelven al saldo. El de la campaña las respeta.
  */
  const textoOtorgadas = otorgadas.map((v) => `${periodoTexto({ desde: iso(v.startDate), hasta: iso(v.endDate) })} · ${v.status === "delivered" ? "entregada" : "aprobada"}${v.signatureStatus === "signed" ? " y firmada" : ""}`);
  if (opciones.enSeco) return { nombre, solicitudesQueSeBorran: vacs.length, otorgadas: textoOtorgadas, reseteada: false };
  if (otorgadas.length && !opciones.incluirOtorgadas) {
    throw new ErrorVacacion(`${nombre} tiene ${otorgadas.length} vacación(es) de la campaña ya otorgada(s) (${textoOtorgadas.join("; ")}). Para resetearla hay que confirmar que se eliminan también.`);
  }
  try {
    const carpeta = path.resolve(process.cwd(), "migraciones-respaldo");
    fs.mkdirSync(carpeta, { recursive: true });
    const dias = await DiasPorCampania.findById(`${String(tid)}:${String(inv.userId)}:${c.anio}`).lean();
    fs.writeFileSync(path.join(carpeta, `invitacion-reseteada-${String(inv._id)}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`), JSON.stringify({ reseteadaPor: actorId, reseteadaAt: new Date(), campaniaId: String(c._id), invitacion: inv.toObject(), vacaciones: vacs, diasPorCampania: dias }, null, 1));
  } catch (e: any) {
    throw new ErrorVacacion(`No se pudo guardar la copia de respaldo, así que no se reseteó: ${e?.message || e}`, 500);
  }
  await reiniciarDesdeCero(tid, c, [inv], vacs, actorId, "El administrador le reseteó la campaña");
  console.log(`[campania-vacaciones] «${c.nombre}»: se reseteó a ${nombre} (${vacs.length} solicitudes borradas) por ${actorId || "—"}.`);
  return { nombre, solicitudesQueSeBorran: vacs.length, otorgadas: textoOtorgadas, reseteada: true };
}

/**
 * RESETEAR LA CAMPAÑA A COMO ESTABA RECIÉN LANZADA (14/12/2026, pedido del usuario: «resetear una campaña a valores
 * predeterminados»; eligió «todo lo de las personas» y que se respeten las aprobadas). La configuración (ventana,
 * aviso, tramo, días de inicio, tipos, fecha límite) NO se toca. A cada persona invitada:
 *  · se le borran las solicitudes de la campaña que no están otorgadas (pendientes, preaprobadas, rechazadas,
 *    canceladas) y lo que tenían reservado vuelve al saldo, como al eliminar la campaña;
 *  · la invitación vuelve a «Invitado»: sin acuse, propuesta, asignación, aviso, recordatorios ni historial (queda
 *    sólo el paso «reseteada»), con sus días recalculados;
 *  · «Elige libre» apagado y Días extra de la campaña en 0 (en 0 y no vacío: vacío hereda el de la ficha);
 *  · le vuelve a llegar el aviso de la invitación.
 * QUIEN TIENE ALGO APROBADO O ENTREGADO de la campaña no se toca (ver `seRespetaAlResetear`), y se cuenta aparte.
 * Las retiradas no se tocan. Antes deja una copia en `migraciones-respaldo/`. `enSeco`: sólo la cuenta.
 */
export async function resetearCampania(tid: Types.ObjectId, id: string, actorId: string | null, opciones: { enSeco?: boolean; confirmarNombre?: string | null } = {}) {
  const c = await cargarCampania(tid, id);
  const noSePuede = errorAlResetearCampania(c, opciones.enSeco ? c.nombre : opciones.confirmarNombre);
  if (noSePuede) throw new ErrorVacacion(noSePuede);
  const invs = await InvitacionVacaciones.find({ tenantId: tid, campaniaId: c._id, estado: { $ne: "retirada" } });
  const idsDeInvitaciones = invs.flatMap((i) => [...(i.tramos || []).map((t) => t.vacationId), i.asignacion?.vacationId]).filter(Boolean);
  const vacs: any[] = await Vacation.find({ tenantId: tid, $or: [{ campaniaId: c._id }, ...(idsDeInvitaciones.length ? [{ _id: { $in: idsDeInvitaciones } }] : [])] }).lean();
  const vacsDe = new Map<string, any[]>();
  for (const v of vacs) vacsDe.set(String(v.userId), [...(vacsDe.get(String(v.userId)) || []), v]);
  const respetadas = invs.filter((i) => seRespetaAlResetear((vacsDe.get(String(i.userId)) || []).map((v) => v.status)));
  const aResetear = invs.filter((i) => !respetadas.includes(i));
  const vacsABorrar = aResetear.flatMap((i) => vacsDe.get(String(i.userId)) || []);
  const resumen = {
    campania: c.nombre,
    personas: invs.length,
    seResetean: aResetear.length,
    seRespetan: respetadas.length,
    respetadas: respetadas.map((i) => i.nombre || String(i.userId)).sort((a, b) => a.localeCompare(b, "es")),
    solicitudesQueSeBorran: vacsABorrar.length,
  };
  if (opciones.enSeco) return { ...resumen, reseteada: false };

  let respaldo = "";
  try {
    const carpeta = path.resolve(process.cwd(), "migraciones-respaldo");
    fs.mkdirSync(carpeta, { recursive: true });
    respaldo = path.join(carpeta, `campania-reseteada-${String(c._id)}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
    const diasGuardados = await DiasPorCampania.find({ tenantId: tid, anio: c.anio, userId: { $in: aResetear.map((i) => i.userId) } }).lean();
    fs.writeFileSync(respaldo, JSON.stringify({ reseteadaPor: actorId, reseteadaAt: new Date(), campania: c.toObject(), invitaciones: aResetear.map((i) => i.toObject()), vacaciones: vacsABorrar, diasPorCampania: diasGuardados }, null, 1));
  } catch (e: any) {
    // Sin respaldo no se toca nada: es lo único que permitiría deshacerlo.
    throw new ErrorVacacion(`No se pudo guardar la copia de respaldo, así que no se reseteó nada: ${e?.message || e}`, 500);
  }

  await reiniciarDesdeCero(tid, c, aResetear, vacsABorrar, actorId, "El administrador reseteó la campaña");
  console.log(`[campania-vacaciones] RESETEADA «${c.nombre}» (${String(c._id)}) por ${actorId || "—"}: ${aResetear.length} personas, ${vacsABorrar.length} solicitudes borradas, ${respetadas.length} respetadas. Respaldo: ${respaldo}`);
  return { ...resumen, reseteada: true };
}

export async function eliminarInvitacion(tid: Types.ObjectId, campaniaId: string, invId: string, actorId: string | null) {
  const c = await cargarCampania(tid, campaniaId);
  const inv = await cargarInvitacion(tid, campaniaId, invId);
  const ids = [...(inv.tramos || []).map((t) => t.vacationId), inv.asignacion?.vacationId].filter(Boolean);
  const vivas = ids.length ? await Vacation.find({ _id: { $in: ids }, tenantId: tid }).select("startDate endDate status").lean() : [];
  if (vivas.length > 0) {
    throw new ErrorVacacion(`${inv.nombre || "La persona"} tiene ${vivas.length} solicitud(es) de vacaciones de esta campaña (${vivas.map((v: any) => `${periodoTexto({ desde: iso(v.startDate), hasta: iso(v.endDate) })} · ${v.status}`).join("; ")}). Eliminalas desde Vacaciones y el registro se borra solo.`);
  }
  const nombre = inv.nombre || String(inv.userId);
  await borrarInvitacion(inv, `lo pidió el administrador${actorId ? ` (${actorId})` : ""}`);
  return { eliminada: true, nombre, campania: c.nombre, estado: inv.estado };
}

/**
 * RESETEAR EL RECIBO (28/11/2026, pedido del usuario): lo mismo que `scripts/deshacerAcuseInvitacion.ts`, desde el
 * tablero. Mientras la persona todavía puede elegir («Invitado», «Acusó recibo», «Propuesta rechazada») se le borra
 * el acuse —«Acusó recibo» vuelve a «Invitado»— y se le manda de nuevo el aviso de la invitación, así le vuelve la
 * notificación. Con una propuesta hecha u otorgadas no: el acuse ya es parte de eso. Queda en el historial.
 */
export async function resetearAcuse(tid: Types.ObjectId, campaniaId: string, invId: string, actorId: string | null) {
  const c = await cargarCampania(tid, campaniaId);
  if (c.estado !== "lanzada") throw new ErrorVacacion("Sólo en una campaña lanzada.");
  const inv = await cargarInvitacion(tid, campaniaId, invId);
  if (!inv.acuseInvitacionAt) throw new ErrorVacacion(`${inv.nombre || "La persona"} no acusó recibo: no hay nada que resetear.`);
  if (!["invitado", "acuso_recibo", "rechazada"].includes(inv.estado)) throw new ErrorVacacion(`${inv.nombre || "La persona"} está «${inv.estado}»: el acuse ya es parte de su propuesta y no se resetea. Si hace falta, primero se cancela la propuesta.`);
  const antes = inv.acuseInvitacionAt;
  inv.acuseInvitacionAt = null;
  if (inv.estado === "acuso_recibo") inv.estado = "invitado";
  inv.historial.push(paso("acuse_deshecho", actorId, `El administrador reseteó el acuse de recibo del ${antes.toISOString()} desde el tablero: vuelve a recibir la invitación.`));
  await inv.save();
  await avisarInvitacion(tid, c, [{ userId: inv.userId as Types.ObjectId, diasDisponibles: inv.diasDisponibles }], inv.fechaLimite);
  return { reseteado: true, nombre: inv.nombre || String(inv.userId) };
}

/*
  ELIGE LIBRE (10/12/2026, pedido del usuario): el switch de la fila prende o apaga la excepción para esa persona.
  Rige para lo que proponga desde ahora; lo ya propuesto o aprobado no se toca.
*/
export async function cambiarEleccionLibre(tid: Types.ObjectId, campaniaId: string, invId: string, valor: unknown, actorId: string | null) {
  const c = await cargarCampania(tid, campaniaId);
  if (c.estado === "cerrada") throw new ErrorVacacion("La campaña está cerrada.");
  const inv = await cargarInvitacion(tid, campaniaId, invId);
  const nuevo = valor === true;
  if (!!inv.eleccionLibre === nuevo) return { eleccionLibre: nuevo, aplicado: false };
  inv.eleccionLibre = nuevo;
  inv.historial.push(paso("eleccion_libre", actorId, nuevo ? "El administrador le habilitó elegir libre: cualquier día de inicio (lunes a domingo); los tramos siguen en módulos de la campaña." : "El administrador le sacó la elección libre: vuelven las reglas de la campaña."));
  await inv.save();
  return { eleccionLibre: nuevo, aplicado: true };
}

/* ─────────────────────────── El barrido ─────────────────────────── */

/**
 * Lo que hace el reloj en cada campaña lanzada: la fecha límite vencida pasa a «venció sin elegir» y se
 * le sugiere el tramo único; 2 días antes del vencimiento, un recordatorio automático (uno solo).
 */
export async function barrerCampania(c: ICampaniaVacaciones) {
  const tid = c.tenantId as Types.ObjectId;
  const hoy = hoyArgentina();
  const vencidas = await InvitacionVacaciones.find({ tenantId: tid, campaniaId: c._id, estado: { $in: PUEDE_PROPONER }, fechaLimite: { $lt: hoy } });
  for (const inv of vencidas) {
    inv.estado = "vencido_sin_definir";
    inv.historial.push(paso("vencido", null, `No eligió fechas hasta el ${fechaCorta(inv.fechaLimite)}: la empresa le asigna un tramo único.`));
    await inv.save();
    await sugerirAsignacion(tid, c, inv).catch((e) => console.error("[CAMPANIA] sugerir:", e?.message || e));
  }
  const enDosDias = sumarDias(hoy, 2);
  const r = await recordar(tid, c, null, { fechaLimite: { $gte: hoy, $lte: enDosDias }, "recordatorios.automatico": { $ne: true } });
  return { vencidas: vencidas.length, recordadas: r.recordadas };
}
