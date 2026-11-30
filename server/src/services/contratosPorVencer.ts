import { Types } from "mongoose";
import { claveAreaTurno, clavesDelMiembro, sedePrincipalDe } from "../compartido/areaTurno.js";
import UserProject from "../models/UserProject.js";
import { Project } from "../models/Project.js";
import { User } from "../models/User.js";
import { Area } from "../models/Area.js";
import { Shift } from "../models/Shift.js";
import { RoleFrame } from "../models/RoleFrame.js";
import { RenovacionContrato } from "../models/RenovacionContrato.js";
import { alcanceDeResponsable } from "../utils/visibilidadResponsable.js";
import { fechaISO, hoyArgentina } from "../utils/contratoVigencia.js";
import { leerConfigEscalera, sugerenciasEscalera, type SugerenciaConContexto } from "./escaleraContratacion.js";
import { finDePrueba } from "../compartido/escaleraContratacion.js";

/** Con cuánta anticipación aparece un contrato, si no se pide otra cosa: una semana antes de su baja. */
export const DIAS_DE_AVISO = 7;
/** Hasta dónde se puede estirar la ventana desde el filtro del móvil. */
export const DIAS_DE_AVISO_MAX = 60;

/*
  PREAVISO LARGO (29/11/2026, pedido del usuario; interruptor propio en Configuración → Contratos → Escalera,
  `preavisoActivo`, apagado por defecto). Un plazo fijo de más de un mes no se decide en una semana: aparece 60 días
  antes y es urgente desde los 30. Los demás siguen como siempre (7 días antes, urgentes desde los 2), y los de un
  día siguen afuera (la regla de `DIAS_DE_AVISO` de abajo no cambia).

  EL NÚMERO DEL INICIO cuenta sólo lo urgente: los largos con 30 días o menos, el resto con 7 o menos. Los que recién
  entran a la ventana de 60 se ven en la lista pero no suman (`cuentaEnElInicio`).
*/
/** Más que esto (en días, alta y baja incluidas) es un contrato «largo». */
export const DURACION_LARGA_DIAS = 31;
export const PREAVISO_LARGO_DIAS = 60;
export const URGENTE_LARGO_DIAS = 30;
/** Urgente para los demás (el rojo de siempre en el móvil). */
export const URGENTE_CORTO_DIAS = 2;

/*
  TERMINA LA PRUEBA (29/11/2026, pedido del usuario; con la escalera prendida y un tipo «a prueba» elegido): los
  contratos de ese tipo cuyo período de prueba (`mesesDePrueba` desde el alta) termina en los próximos 30 días, urgentes
  desde los 7. No tienen fecha de baja —son por tiempo indeterminado—: la fecha que se muestra es el último día de la
  prueba. Las opciones son «Sigue» (no cambia nada, lo saca de la lista) o ir a la baja. A ARCA no va nada por esto.
*/
export const PRUEBA_AVISO_DIAS = 30;
export const URGENTE_PRUEBA_DIAS = 7;

/*
  CONTRATOS POR VENCER: QUÉ ENTRA Y QUIÉN LO VE.

  Es la pestaña «Por vencer» de Contratación en el móvil: una semana antes de que termine un contrato,
  quien tiene a esa persona a cargo decide si lo RENUEVA (sale una solicitud de contratación con la
  etiqueta «Renovación») o lo DEJA VENCER.

  QUÉ CONTRATO ENTRA:
   - Ya empezó y termina entre hoy y dentro de `dias` (7 por defecto; el filtro del móvil lo estira).
   - Dura MÁS de una semana. Hay muchísimos contratos de un solo día (alta = baja): avisar de todos
     llenaría la lista de cosas que nadie piensa renovar. Esta regla NO sigue a la ventana: mirar 15
     días adelante es querer ver más lejos, no empezar a ver contratos cortos que nadie renueva.
   - No fue renovado ya: si la misma asignación tiene otro contrato que arranca después de esta baja,
     la continuidad ya está resuelta. Tampoco si hay una solicitud pendiente de la persona en el mismo
     proyecto que arranca desde la baja: es la renovación, aunque no haya salido del botón «Renovar».
   - Nadie lo resolvió (`RenovacionContrato`). Una renovación pedida y después RECHAZADA o CANCELADA no
     cuenta como resuelta: el contrato vuelve, marcado, porque sigue sin renovarse.

  VENCIDOS (`vencidos: true`): la misma lista mirando hacia ATRÁS —los que terminaron entre hace
  `dias` días y ayer— con las mismas reglas. Son los que se dejaron pasar sin decidir: todavía se
  pueden renovar (la solicitud sale precargada desde el día siguiente a la baja, editable) o dejar
  vencer, que los saca de la lista. `diasRestantes` es negativo (−1 = venció ayer).

  QUIÉN LO VE:
   - El SUPERVISOR del proyecto (responsable): todos los contratos del proyecto.
   - El COORDINADOR: sólo los de las áreas y turnos que coordina.
*/

export interface ContratoPorVencer {
  userProjectId: string;
  /**
   * LA POSICIÓN DEL CONTRATO EN `UserProject.contracts`. Es su identidad.
   *
   * Los contratos son subdocumentos SIN `_id`, así que nombrarlos es nombrar su posición — lo mismo
   * que ya hacen editar, descargar y subir documentación (ver `GET /users/:id/contracts`, que manda
   * el array en el orden de la base justamente por esto).
   *
   * Antes se los nombraba por (asignación, fecha de baja), dando por sentado que dos contratos de la
   * misma asignación no terminan el mismo día. En la base hay 515 pares que lo desmienten: la
   * pantalla dibujaba dos filas con la misma clave y decidir sobre una resolvía la otra.
   */
  indice: number;
  userId: string;
  nombre: string;
  projectId: string;
  proyectoNombre: string;
  clienteNombre: string;
  areaNombre: string;
  turnoNombre: string;
  rolFrame: string;
  contrato: string;
  horario: string;
  fechaAlta: string;
  fechaBaja: string;
  diasRestantes: number;
  motivo: "supervisa" | "coordina";
  renovacionRechazada: boolean;
  /** «vencimiento»: un plazo que termina (renovar o dejar vencer). «prueba»: termina el período de prueba; `fechaBaja` es su último día. */
  tipoAviso: "vencimiento" | "prueba";
  /** Dura más de un mes y el preaviso largo está prendido: se avisa 60 días antes. */
  largo: boolean;
  /** Rojo en la lista: 30 días o menos para los largos, 2 o menos para el resto. */
  urgente: boolean;
  /** Suma al número de la tarjeta Contratación del inicio (ver arriba). */
  cuentaEnElInicio: boolean;
  /** Lo que sugiere la escalera de contratación para la renovación (`null`: apagada o el tipo no entra). */
  sugerencia: SugerenciaConContexto | null;
  /**
   * Los datos del contrato con la forma de una solicitud. Con la escalera prendida, el tipo y la fecha de fin son los
   * sugeridos; `sugerencia` va afuera de `metadata` para que no se guarde con la solicitud.
   */
  plantilla: { firstName: string; lastName: string; metadata: Record<string, any>; sugerencia?: SugerenciaConContexto | null };
}

// Fechas "YYYY-MM-DD" como días calendario: al mediodía UTC, para que ningún huso corra el día.
const sumarDias = (iso: string, dias: number): string => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};
const diasEntre = (desde: string, hasta: string): number => Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86_400_000);
const idDe = (x: any): string => (x && typeof x === "object" ? String(x._id ?? "") : x ? String(x) : "");

/**
 * Cómo puede estar escrita, en día/mes/año, una fecha de la ventana: con "/" o "-", y con o sin cero
 * adelante en el día y el mes. Son las formas que `fechaISO` acepta además de la ISO.
 */
export const variantesDMY = (desde: string, dias: number): string[] => {
  const formas = new Set<string>();
  for (let i = 0; i <= dias; i++) {
    const [y, m, d] = sumarDias(desde, i).split("-");
    for (const sep of ["/", "-"]) for (const mm of [m, String(Number(m))]) for (const dd of [d, String(Number(d))]) formas.add(`${dd}${sep}${mm}${sep}${y}`);
  }
  return [...formas];
};

/** Las combinaciones área/turno de un contrato. */
const combosDeContrato = (c: any): { areaId: string; shiftIds: string[]; sedeId?: number }[] => {
  const desdeAsignaciones = (c.areaShiftAssignments || [])
    .map((a: any) => ({ areaId: idDe(a.areaId), shiftIds: (a.shiftIds || []).map(idDe).filter(Boolean), sedeId: a.sedeId }))
    .filter((a: any) => a.areaId && a.shiftIds.length > 0);
  if (desdeAsignaciones.length > 0) return desdeAsignaciones;
  return idDe(c.areaId) && idDe(c.shiftId) ? [{ areaId: idDe(c.areaId), shiftIds: [idDe(c.shiftId)] }] : [];
};

/**
 * Las combinaciones área/turno de la PERSONA en el proyecto: las de su fila del equipo —el equipo es la
 * verdad (30/10/2026)— y las del contrato sólo si no tiene fila. Antes eran siempre las del contrato que
 * vence: a quien se había movido de área lo seguía viendo el coordinador del área vieja, y la renovación
 * le proponía esa área.
 */
const combosDelMiembro = (fila: any, c: any): { areaId: string; shiftIds: string[]; sedeId?: number }[] =>
  fila ? combosDeContrato({ areaShiftAssignments: fila.areaShiftAssignments || [] }) : combosDeContrato(c);

// Lo que se lee de cada contrato. Los contratos cargan documentación y firmas: traerlos enteros pesa.
const CAMPOS_CONTRATO = ["fecha_alta_contrato", "fecha_baja_contrato", "estadoContrato", "contrato_id", "tipo_contrato_id", "nombre_contrato", "nombre_rol_frame", "rol_frame_id", "nombre_area", "nombre_turno", "modalidadId", "nombre_modalidad", "areaId", "shiftId", "areaShiftAssignments", "hora_inicio", "hora_fin", "sueldo_jornada", "dias_por_semana", "dias_semana", "dias_rotativos", "empresaContratoId", "sede_id"];

/*
  CACHÉ CORTA, POR PERSONA.

  El inicio pide el número y Contratación la lista, casi siempre uno detrás del otro: sin esto el mismo
  cálculo corría dos veces seguidas. Se guarda la PROMESA y no el resultado, así un pedido que llega
  mientras el otro todavía calcula se suma a ese en vez de largar otro igual.

  Un minuto alcanza para ese ir y venir. Decidir sobre un contrato la vacía entera
  (`olvidarContratosPorVencer`): la decisión cambia la lista del supervisor Y la de los coordinadores.
*/
const CACHE_MS = 60_000;
const cache = new Map<string, { hasta: number; promesa: Promise<ContratoPorVencer[]> }>();

export function olvidarContratosPorVencer(): void {
  cache.clear();
}

export async function listarContratosPorVencer(tenantId: Types.ObjectId | string, userId: string, hoy: string = hoyArgentina(), dias: number = DIAS_DE_AVISO, vencidos = false): Promise<ContratoPorVencer[]> {
  const ventana = Number.isInteger(dias) && dias >= 1 && dias <= DIAS_DE_AVISO_MAX ? dias : DIAS_DE_AVISO;
  // La configuración de la escalera (con su propia caché corta): el preaviso cambia qué entra y la escalera, la precarga.
  const config = await leerConfigEscalera(tenantId);
  const ahora = Date.now();
  for (const [k, v] of cache) if (v.hasta <= ahora) cache.delete(k);
  // La ventana, el sentido y los dos interruptores van en la clave: son listas distintas.
  // El fin de la prueba sólo mira adelante, con la escalera prendida y un tipo «a prueba» elegido.
  const prueba = config.activo && config.tipoAPruebaId && !vencidos ? { tipoId: config.tipoAPruebaId, meses: config.mesesDePrueba } : null;
  const clave = `${tenantId}:${userId}:${hoy}:${ventana}:${vencidos ? "v" : "p"}:${config.preavisoActivo ? 1 : 0}${config.activo ? 1 : 0}:${prueba ? `${prueba.tipoId}/${prueba.meses}` : ""}`;
  const guardado = cache.get(clave);
  if (guardado) return guardado.promesa;
  const promesa = calcular(tenantId, userId, hoy, ventana, vencidos, config.preavisoActivo, config.activo, prueba);
  cache.set(clave, { hasta: ahora + CACHE_MS, promesa });
  // Un error no se guarda: el próximo pedido vuelve a intentar.
  promesa.catch(() => cache.delete(clave));
  return promesa;
}

async function calcular(tenantId: Types.ObjectId | string, userId: string, hoy: string, dias: number, vencidos = false, preaviso = false, escalera = false, prueba: { tipoId: string; meses: number } | null = null): Promise<ContratoPorVencer[]> {
  const t0 = Date.now();
  const tenant = new Types.ObjectId(String(tenantId));
  const yo = new Types.ObjectId(String(userId));

  // 1. De qué proyectos: los que supervisa (enteros) y los que coordina (sus áreas/turnos). En paralelo.
  const [{ proyectos: supervisados }, conCoordinacion] = await Promise.all([
    alcanceDeResponsable(tenant, String(userId)),
    Project.find({ tenantId: tenant, "coordinatorAssignments.userId": yo }).select("_id coordinatorAssignments areasConfig metadata.sedeIds metadata.sedeId").lean() as Promise<any[]>,
  ]);
  const supervisa = new Set(supervisados.map(String));
  // Lo que coordina, con la sede de cada fila: el supervisor de «Edición · Libertador» no ve los contratos de «Edición · Huidobro».
  const coordina = new Map<string, Set<string>>();
  const areasDe = new Map<string, any[]>();
  const principalDe = new Map<string, number | null>();
  for (const p of conCoordinacion) {
    const combos = new Set<string>();
    for (const a of p.coordinatorAssignments || []) if (String(a.userId) === String(userId)) combos.add(claveAreaTurno(a));
    coordina.set(String(p._id), combos);
    areasDe.set(String(p._id), p.areasConfig || []);
    principalDe.set(String(p._id), sedePrincipalDe(p.metadata));
  }
  const projectIds = [...new Set([...supervisa, ...coordina.keys()])];
  if (projectIds.length === 0) return [];
  // La fila del equipo de cada persona en cada proyecto (sólo área/turno: es lo que se lee).
  const filaDelEquipo = new Map<string, any>();
  for (const p of (await Project.find({ _id: { $in: projectIds.map((id) => new Types.ObjectId(id)) } }).select("teamConfig.userId teamConfig.areaShiftAssignments").lean()) as any[])
    for (const f of p.teamConfig || []) filaDelEquipo.set(`${p._id}:${f.userId}`, f);
  const t1 = Date.now();

  /*
    2. Las asignaciones con algún contrato que termina en la ventana, FILTRADAS EN LA BASE.

    Antes se traían todas las de los proyectos a cargo y se filtraba acá: miles de asignaciones para
    quedarse con un puñado. Ahora la base sólo devuelve las que tienen una baja en la ventana, escrita
    como ISO (rango de texto: "2026-09-20" y "2026-09-20T03:00" caen adentro) o como día/mes/año (la
    lista de formas posibles). Lo usa el índice de `contracts.fecha_baja_contrato`. El filtro exacto
    sigue acá abajo: la base puede dejar pasar de más, nunca de menos.
  */
  // La ventana de bajas: [hoy, hoy+dias] por vencer; [hoy−dias, ayer] vencidos.
  const desde = vencidos ? sumarDias(hoy, -dias) : hoy;
  // Con el preaviso largo, la base trae hasta 60 días adelante; los cortos se vuelven a acotar a `dias` abajo.
  const limiteCortos = vencidos ? sumarDias(hoy, -1) : sumarDias(hoy, dias);
  const limite = vencidos || !preaviso ? limiteCortos : sumarDias(hoy, Math.max(dias, PREAVISO_LARGO_DIAS));
  const seleccion = ["projectId", "userId", ...CAMPOS_CONTRATO.map((c) => `contracts.${c}`)].join(" ");
  const asignaciones: any[] = await UserProject.find({
    projectId: { $in: projectIds.map((id) => new Types.ObjectId(id)) },
    $or: [{ "contracts.fecha_baja_contrato": { $gte: desde, $lt: sumarDias(limite, 1) } }, { "contracts.fecha_baja_contrato": { $in: variantesDMY(desde, diasEntre(desde, limite)) } }],
  })
    .select(seleccion)
    .lean();
  const t2 = Date.now();

  // ¿Quien mira ve a esta persona en este proyecto? El supervisor, todo; el coordinador, sus áreas y turnos.
  const loVe = (pid: string, up: any, c: any): boolean => {
    if (supervisa.has(pid)) return true;
    const mios = coordina.get(pid);
    const suyos = [...clavesDelMiembro(combosDelMiembro(filaDelEquipo.get(`${pid}:${up.userId}`), c), { areasConfig: areasDe.get(pid), sedePrincipal: principalDe.get(pid) })];
    return !!mios && suyos.some((k) => mios.has(k));
  };
  const candidatos: { up: any; c: any; alta: string; baja: string; pid: string; indice: number; largo: boolean; prueba?: boolean }[] = [];
  for (const up of asignaciones) {
    const contratos: any[] = up.contracts || [];
    const pid = String(up.projectId);
    for (const [indice, c] of contratos.entries()) {
      const alta = fechaISO(c.fecha_alta_contrato);
      const baja = fechaISO(c.fecha_baja_contrato);
      // Sin alta no se sabe cuánto dura; sin baja es por tiempo indeterminado y no vence.
      if (!alta || !baja) continue;
      if (alta > hoy || baja < desde || baja > limite) continue;
      if (diasEntre(alta, baja) + 1 <= DIAS_DE_AVISO) continue;
      const largo = preaviso && diasEntre(alta, baja) + 1 > DURACION_LARGA_DIAS;
      if (!largo && baja > limiteCortos) continue;
      if (contratos.some((o) => o !== c && fechaISO(o.fecha_alta_contrato) > baja)) continue;
      if (!loVe(pid, up, c)) continue;
      candidatos.push({ up, c, alta, baja, pid, indice, largo });
    }
  }
  // Los «a prueba» cuya prueba termina en los próximos 30 días (no tienen baja: se buscan por el tipo).
  if (prueba && Types.ObjectId.isValid(prueba.tipoId)) {
    const hasta = sumarDias(hoy, PRUEBA_AVISO_DIAS);
    const conPrueba: any[] = await UserProject.find({ projectId: { $in: projectIds.map((id) => new Types.ObjectId(id)) }, "contracts.contrato_id": new Types.ObjectId(prueba.tipoId) })
      .select(seleccion)
      .lean();
    for (const up of conPrueba) {
      const pid = String(up.projectId);
      for (const [indice, c] of ((up.contracts || []) as any[]).entries()) {
        if (String(c.contrato_id || "") !== prueba.tipoId || c.estadoContrato === "ANULADO") continue;
        const alta = fechaISO(c.fecha_alta_contrato);
        // Con fecha de baja ya no es un período de prueba abierto: se decidió otra cosa.
        if (!alta || alta > hoy || fechaISO(c.fecha_baja_contrato)) continue;
        const finP = finDePrueba(alta, prueba.meses);
        if (finP < hoy || finP > hasta || !loVe(pid, up, c)) continue;
        candidatos.push({ up, c, alta, baja: finP, pid, indice, largo: false, prueba: true });
      }
    }
  }
  if (candidatos.length === 0) {
    avisarSiTardo(t0, t1, t2, Date.now(), asignaciones.length, 0);
    return [];
  }

  // 3. Lo ya resuelto y los nombres, todo junto: son consultas independientes.
  const combos = candidatos.map((x) => combosDelMiembro(filaDelEquipo.get(`${x.pid}:${x.up.userId}`), x.c)[0]);
  const idsPersonas = [...new Set(candidatos.map((x) => String(x.up.userId)))];
  const [decisiones, personas, proyectos, areas, turnos, roles, solicitudesPendientes] = await Promise.all([
    RenovacionContrato.find({ tenantId: tenant, userProjectId: { $in: candidatos.map((x) => x.up._id) } }).lean() as Promise<any[]>,
    User.find({ _id: { $in: candidatos.map((x) => x.up.userId) } }).select("firstName lastName metadata.fullName metadata.roles_frame").lean(),
    Project.find({ _id: { $in: candidatos.map((x) => x.up.projectId) } }).select("name clientId").populate("clientId", "name").lean(),
    Area.find({ _id: { $in: combos.filter(Boolean).map((a) => a!.areaId) } }).select("name").lean(),
    Shift.find({ _id: { $in: combos.filter(Boolean).map((a) => a!.shiftIds[0]) } }).select("name").lean(),
    RoleFrame.find({ "data.rol.id": { $in: candidatos.map((x) => Number(x.c.rol_frame_id)).filter((n) => Number.isFinite(n) && n > 0) } }).select("name data.rol.id").lean(),
    // Solicitudes pendientes de estas personas, también las que no salieron del botón «Renovar».
    User.find({
      "metadata.isSolicitud": true,
      "metadata.solicitudStatus": "pendiente",
      "metadata.solicitudUserId": { $in: [...idsPersonas, ...idsPersonas.map((id) => new Types.ObjectId(id))] },
    })
      .select("metadata.solicitudUserId metadata.projectIds metadata.startDate")
      .lean() as Promise<any[]>,
  ]);

  // Una renovación rechazada, cancelada o borrada no resuelve nada.
  // La clave lleva el índice: dos contratos de la misma asignación pueden terminar el mismo día, y
  // sin él la decisión sobre uno sacaba de la lista a los dos.
  const decisionDe = new Map(decisiones.map((d) => [`${d.userProjectId}::${d.fechaBajaContrato}::${d.indiceContrato ?? 0}`, d]));
  const solicitudIds = decisiones.filter((d) => d.decision === "renovar" && d.solicitudId).map((d) => d.solicitudId);
  const solicitudes: any[] = solicitudIds.length > 0 ? await User.find({ _id: { $in: solicitudIds } }).select("metadata.solicitudStatus").lean() : [];
  const estadoDe = new Map(solicitudes.map((u) => [String(u._id), u.metadata?.solicitudStatus]));

  /*
    YA PEDIDA POR OTRO LADO (04/11/2026). Quien renueva con el + en vez de con «Renovar» manda una
    solicitud común: no anota decisión y el contrato seguía en la lista como si nadie lo hubiera
    renovado. Una solicitud pendiente de la misma persona, en el mismo proyecto, que arranca el día de
    la baja o después, ES la renovación. Aprobada ya es un contrato posterior: lo cubre la regla de arriba.
  */
  const pedidaDespuesDe = new Map<string, string[]>();
  for (const sol of solicitudesPendientes) {
    const inicio = fechaISO(sol.metadata?.startDate);
    if (!inicio) continue;
    for (const pid of sol.metadata?.projectIds || []) {
      const k = `${sol.metadata.solicitudUserId}:${idDe(pid)}`;
      pedidaDespuesDe.set(k, [...(pedidaDespuesDe.get(k) || []), inicio]);
    }
  }

  const personaDe = new Map((personas as any[]).map((u) => [String(u._id), u]));
  const proyectoDe = new Map((proyectos as any[]).map((p) => [String(p._id), p]));
  const areaDe = new Map((areas as any[]).map((a) => [String(a._id), a.name]));
  const turnoDe = new Map((turnos as any[]).map((s) => [String(s._id), s.name]));
  const rolDe = new Map((roles as any[]).map((r) => [Number(r.data?.rol?.id), r]));

  const resultado: ContratoPorVencer[] = [];
  // El contrato de cada fila, para pedir la sugerencia de la escalera.
  const contratoDeLaFila = new Map<ContratoPorVencer, any>();
  candidatos.forEach((x, i) => {
    const { up, c, alta, baja, pid, indice, largo } = x;
    const esPrueba = !!x.prueba;
    /*
      Las renovaciones pedidas antes del 04/11/2026 se guardaron con posición 0 aunque el contrato fuera
      otro (ver `efectosDeSolicitudNueva`). Si el contrato 0 de la asignación no termina ese día, esa
      decisión no puede ser suya: es de este.
    */
    const d =
      decisionDe.get(`${up._id}::${baja}::${indice}`) ??
      (indice !== 0 && fechaISO(up.contracts?.[0]?.fecha_baja_contrato) !== baja ? decisionDe.get(`${up._id}::${baja}::0`) : undefined);
    if (d?.decision === "dejar_vencer" || d?.decision === "sigue_prueba") return;
    const estado = d ? estadoDe.get(String(d.solicitudId)) : undefined;
    if (d && (estado === "pendiente" || estado === "aprobada")) return;
    if (!esPrueba && (pedidaDespuesDe.get(`${up.userId}:${pid}`) || []).some((inicio) => inicio >= baja)) return;

    const persona: any = personaDe.get(String(up.userId)) || {};
    const proyecto: any = proyectoDe.get(pid) || {};
    const nombre = persona.metadata?.fullName || `${persona.firstName || ""} ${persona.lastName || ""}`.trim() || "Sin nombre";
    const combo = combos[i];
    const rol: any = rolDe.get(Number(c.rol_frame_id));
    const horario = c.hora_inicio && c.hora_fin ? `${c.hora_inicio} - ${c.hora_fin}` : "";
    // La renovación arranca al día siguiente de la baja y dura lo mismo. Son sólo la precarga: se editan.
    const inicio = sumarDias(baja, 1);
    const rolesDeLaPersona = (persona.metadata?.roles_frame || []).map(String);
    const diasRestantes = diasEntre(hoy, baja);

    const fila: ContratoPorVencer = {
      userProjectId: String(up._id),
      indice,
      userId: String(up.userId),
      nombre,
      projectId: pid,
      proyectoNombre: proyecto.name || "",
      clienteNombre: proyecto.clientId?.name || "",
      areaNombre: (combo && areaDe.get(combo.areaId)) || c.nombre_area || "",
      turnoNombre: (combo && turnoDe.get(combo.shiftIds[0])) || c.nombre_turno || "",
      rolFrame: c.nombre_rol_frame || rol?.name || "",
      contrato: c.nombre_contrato || "",
      horario,
      fechaAlta: alta,
      fechaBaja: baja,
      diasRestantes,
      motivo: supervisa.has(pid) ? "supervisa" : "coordina",
      renovacionRechazada: !!d,
      tipoAviso: esPrueba ? "prueba" : "vencimiento",
      largo,
      urgente: diasRestantes <= (esPrueba ? URGENTE_PRUEBA_DIAS : largo ? URGENTE_LARGO_DIAS : URGENTE_CORTO_DIAS),
      cuentaEnElInicio: diasRestantes <= (esPrueba ? URGENTE_PRUEBA_DIAS : largo ? URGENTE_LARGO_DIAS : DIAS_DE_AVISO),
      sugerencia: null,
      plantilla: {
        firstName: persona.firstName || "",
        lastName: persona.lastName || "",
        metadata: {
          fullName: nombre,
          projectIds: [pid],
          solicitudUserId: String(up.userId),
          // El rol del contrato si se puede resolver; si no, el primero de la persona.
          roles_frame: rol ? [String(rol._id)] : rolesDeLaPersona.slice(0, 1),
          startDate: inicio,
          dueDate: sumarDias(inicio, diasEntre(alta, baja)),
          diasPorSemana: c.dias_por_semana ?? undefined,
          diasSemana: Array.isArray(c.dias_semana) ? c.dias_semana : [],
          diasRotativos: !!c.dias_rotativos,
          schedule: horario || undefined,
          dailyRate: c.sueldo_jornada || undefined,
          empresaContratoId: c.empresaContratoId ? String(c.empresaContratoId) : undefined,
          areaShiftAssignments: combosDelMiembro(filaDelEquipo.get(`${pid}:${up.userId}`), c),
        },
      },
    };
    resultado.push(fila);
    contratoDeLaFila.set(fila, c);
  });

  /*
    LA ESCALERA DE CONTRATACIÓN (29/11/2026, apagada por defecto): la sugerencia de cada contrato, con su motivo, y la
    renovación precargada con el tipo y la fecha de fin sugeridos —se pueden cambiar en el formulario—. La duración
    del contrato que vence es el «último plazo». Un «dejar vencer» ya no está en la lista: no lleva sugerencia.
  */
  const aRenovar = resultado.filter((f) => f.tipoAviso === "vencimiento");
  if (escalera && aRenovar.length > 0) {
    try {
      const clave = (f: ContratoPorVencer) => `${f.userProjectId}::${f.indice}`;
      const sugerencias = await sugerenciasEscalera(
        tenant,
        aRenovar.map((f) => {
          const c = contratoDeLaFila.get(f);
          return { clave: clave(f), userId: f.userId, empresaId: c?.empresaContratoId ? String(c.empresaContratoId) : null, contrato: c, inicio: String(f.plantilla.metadata.startDate), projectId: f.projectId, anterior: { alta: f.fechaAlta, baja: f.fechaBaja, estadoContrato: c?.estadoContrato } };
        }),
        hoy,
      );
      for (const f of aRenovar) {
        const s = sugerencias.get(clave(f)) ?? null;
        f.sugerencia = s;
        f.plantilla.sugerencia = s;
        if (s && s.resultado !== "sin_datos") {
          if (s.tipoId) f.plantilla.metadata.contratoId = s.tipoId;
          f.plantilla.metadata.dueDate = s.fin || "";
        }
      }
    } catch (e) {
      // Una falla de la sugerencia no puede dejar sin lista a nadie: sale como antes, sin sugerencia.
      console.error("[POR-VENCER] No se pudo calcular la escalera:", e);
    }
  }

  avisarSiTardo(t0, t1, t2, Date.now(), asignaciones.length, resultado.length);
  return resultado.sort((a, b) => a.fechaBaja.localeCompare(b.fechaBaja) || a.nombre.localeCompare(b.nombre));
}

/** Deja en el log cuánto tardó cada parte, sólo si el total pasó un segundo: es para saber DÓNDE, no cuánto siempre. */
function avisarSiTardo(t0: number, t1: number, t2: number, t3: number, asignaciones: number, porVencer: number): void {
  if (t3 - t0 < 1000) return;
  console.log(`[POR-VENCER] ${t3 - t0} ms · proyectos a cargo ${t1 - t0} ms · asignaciones ${t2 - t1} ms (${asignaciones}) · decisiones y nombres ${t3 - t2} ms · ${porVencer} por vencer`);
}
