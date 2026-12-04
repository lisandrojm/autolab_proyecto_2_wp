import React, { useEffect, useMemo, useState } from "react";
import { DndContext, DragEndEvent, DragOverlay, DragStartEvent, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faUserShield, faUserTie, faUsers, faLayerGroup, faCircleInfo, faChevronDown, faChevronRight } from "@fortawesome/free-solid-svg-icons";
import { AreaShiftMember, Project, projectsAPI } from "../../api/projects";
import { EstadoBadge } from "../EstadoSelect";
import { User } from "../../api/users";
import { Area } from "../../api/areas";
import { Shift } from "../../api/shifts";
import { sweetAlert } from "../../utils/sweetAlert";
import { coordinaAreas } from "../../utils/permisosMobile";
import { claveOrdenTurno, etiquetaDeTurno, textoDeDias } from "../../utils/jerarquiaTurnos";
import { conHorarioDelProyecto, textoHorarioTurno } from "@compartido/horarioTurno";
import { claveAreaTurno, claveFilaArea, clavesDelMiembro, partirClaveAreaTurno, sedeDe, sedeDeLaFila, sedeParaGuardar, sedePrincipalDe, turnoValeEnSede } from "@compartido/areaTurno";
import { cachedFetch } from "../../utils/refCache";
import { infoAPI } from "../../api/info";
import { sedesDelForm } from "../../utils/sedesProyecto";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * LA JERARQUÍA DEL PROYECTO, ARMABLE ARRASTRANDO
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Quién depende de quién estaba repartido en tres lugares: el responsable en la ficha del proyecto,
 * los coordinadores en su propia pestaña con selects, y el área de cada persona adentro del wizard de
 * cada miembro. Entender cómo estaba armado un equipo exigía abrir las tres y reconstruirlo de cabeza.
 *
 *   Supervisor   — responsable del proyecto. Aprueba y controla lo que cargan los coordinadores.
 *   Coordinador  — tiene un área y un turno a cargo.
 *   Colaborador  — trabaja en un área.
 *
 * Se lee de lo que ya existe: `project.metadata.responsableId`, `project.coordinatorAssignments` y
 * `project.teamConfig[].areaShiftAssignments`. No hay un modelo nuevo de jerarquía: la jerarquía ES
 * eso, sólo que hasta ahora no se veía junta.
 *
 * ARRASTRAR ESCRIBE DE VERDAD, pero sólo sobre el equipo del proyecto: nunca sobre contratos. El
 * wizard lee el área de `teamConfig` primero y del contrato sólo como respaldo, así que soltar a
 * alguien donde no va no altera un alta de ARCA ni un sueldo — se arrastra de vuelta y listo.
 */

interface Props {
  project: Project;
  /** El equipo ya cargado por la página: esta pantalla no vuelve a pedirlo. */
  teamMembers: User[];
  allAreas: Area[];
  allShifts: Shift[];
  /** Para releer el proyecto después de escribir. */
  onRefresh: () => void;
}

/** Una columna: un turno de un área (en una sede, si la fila la tiene). Es la unidad que coordina una persona. */
interface Columna {
  /** `claveAreaTurno`: "areaId::shiftId", o "areaId::shiftId::s<sede>" en una fila con sede. */
  clave: string;
  areaId: string;
  shiftId: string;
  sedeId: number | null;
  turnoNombre: string;
  horario: string;
  /**
   * El turno ya no vale en la sede de la fila (le sacaron la sede en Turnos, 03/12/2026). La columna sigue
   * con su gente, marcada, pero no acepta a nadie nuevo: sería una asignación nueva a un turno que no va ahí.
   */
  yaNoVale: boolean;
  /** Los días del turno, ya en texto. Se muestran en el área cuando todos sus turnos coinciden. */
  dias: string;
  orden: string;
  coordinador: User | null;
  colaboradores: User[];
}

/** Un área con sus turnos: así se agrupa la pantalla. */
interface Bloque {
  areaId: string;
  /** La fila de `areasConfig` (área + sede): la misma área puede aparecer una vez por sede. */
  filaClave: string;
  sedeId: number | null;
  areaNombre: string;
  sedeNombre: string;
  /** Vacío cuando los turnos del área no trabajan los mismos días: ahí cada uno los dice por su cuenta. */
  diasComunes: string;
  turnos: Columna[];
}


const idDe = (x: any): string => (x && typeof x === "object" ? String(x._id || x.id || "") : String(x || ""));
const nombreDe = (u: User | null): string => (u ? `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email : "");

/** Fecha de contrato ("YYYY-MM-DD...") a d/m/yyyy, sin pasar por `Date` para no correrla de día por la zona horaria. */
const fechaContrato = (d?: string): string => {
  const [y, m, dia] = String(d || "")
    .substring(0, 10)
    .split("-");
  return y && m && dia ? `${Number(dia)}/${Number(m)}/${y}` : "—";
};

const chip = (ok: boolean) =>
  `inline-flex items-center rounded px-1 py-0.5 text-[9px] font-bold uppercase ${ok ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"}`;

/**
 * `estado` es la fila de esa persona en `area-shift-members`: el mismo criterio que el número de la
 * columna Área/Turno Coordinada. Sin él (todavía cargando) la tarjeta se muestra sin detalle.
 */
const TarjetaPersona: React.FC<{
  user: User;
  arrastrable: boolean;
  tono?: "coordinador" | "colaborador";
  estado?: AreaShiftMember;
  /** Para mostrar a la misma persona dos veces (coordinador que además trabaja en el turno): dnd-kit exige ids únicos. */
  idArrastre?: string;
  /** Un rótulo al lado del nombre, p. ej. «Coordinador». */
  etiqueta?: string;
}> = ({ user, arrastrable, tono = "colaborador", estado, idArrastre, etiqueta }) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: idArrastre || user._id,
    disabled: !arrastrable,
    data: { user },
  });

  const colores =
    tono === "coordinador"
      ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200"
      : "border-gray-200 bg-white text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200";

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-sm ${
        estado && !estado.cuenta
          ? "border-red-300 bg-red-50 text-gray-800 dark:border-red-900/70 dark:bg-red-950/20 dark:text-gray-200"
          : estado && tono === "colaborador"
            ? "border-green-300 bg-green-50 text-gray-800 dark:border-green-800/70 dark:bg-green-950/20 dark:text-gray-200"
            : colores
      } ${arrastrable ? "cursor-grab active:cursor-grabbing" : ""} ${isDragging ? "opacity-30" : ""}`}
    >
      <div className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-medium">{nombreDe(user)}</span>
          {etiqueta && (
            <span className="shrink-0 rounded border border-amber-300 bg-amber-100 px-1 py-0.5 text-[9px] font-bold uppercase text-amber-700 dark:border-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
              {etiqueta}
            </span>
          )}
        </span>
        {estado && (
          <span className="block truncate text-[10px] text-gray-500 dark:text-gray-400">
            Alta: {fechaContrato(estado.fechaAlta)} · Baja: {estado.fechaBaja ? fechaContrato(estado.fechaBaja) : "—"}
          </span>
        )}
      </div>
      {estado && (
        <div className="flex shrink-0 flex-col items-end gap-1">
          <div className="flex items-center gap-1">
            <span className={chip(estado.activo)}>{estado.activo ? "Activo" : "Inactivo"}</span>
            <span className={chip(estado.vigente)}>{estado.vigente ? "Vigente" : "No vigente"}</span>
          </div>
          {estado.estadoContrato ? <EstadoBadge name={estado.estadoContrato} className="whitespace-nowrap text-[9px]" /> : <span className="text-[9px] text-gray-400">Sin contrato</span>}
        </div>
      )}
    </div>
  );
};

/** Una zona donde se puede soltar. `aceptaCoordinador` distingue el lugar del jefe del de la gente. */
const ZonaSoltar: React.FC<{
  id: string;
  children: React.ReactNode;
  className?: string;
  activa: boolean;
}> = ({ id, children, className = "", activa }) => {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div
      ref={setNodeRef}
      className={`${className} rounded-lg transition-colors ${isOver && activa ? "ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-gray-900" : ""} ${!activa ? "opacity-50" : ""}`}
    >
      {children}
    </div>
  );
};

export const TeamJerarquiaTab: React.FC<Props> = ({ project, teamMembers, allAreas, allShifts, onRefresh }) => {
  const [arrastrando, setArrastrando] = useState<User | null>(null);
  const [guardando, setGuardando] = useState(false);

  /**
   * Qué áreas («area::<id>») y turnos (su `clave`) están abiertos. Todo arranca colapsado: un
   * proyecto grande son decenas de tarjetas y se abre sólo lo que se quiere ver. Se recuerda por
   * proyecto en este navegador; si el storage no está disponible, simplemente arranca cerrado.
   */
  const claveAbiertos = `jerarquia-abiertos:${project._id}`;
  const [abiertos, setAbiertos] = useState<Set<string>>(() => {
    try {
      return new Set<string>(JSON.parse(localStorage.getItem(claveAbiertos) || "[]"));
    } catch {
      return new Set<string>();
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(claveAbiertos, JSON.stringify([...abiertos]));
    } catch {
      /* sin storage: no se recuerda, nada más */
    }
  }, [claveAbiertos, abiertos]);
  const alternar = (clave: string) =>
    setAbiertos((prev) => {
      const next = new Set(prev);
      if (next.has(clave)) next.delete(clave);
      else next.add(clave);
      return next;
    });

  // Un umbral de movimiento para que un click siga siendo un click y no empiece a arrastrar.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const porId = useMemo(() => new Map(teamMembers.map((u) => [String(u._id), u])), [teamMembers]);

  /** El nombre de cada sede, para el título «Edición · Libertador» de las filas con sede. */
  const [sedesCatalogo, setSedesCatalogo] = useState<Array<{ name?: string; data?: any }>>([]);
  useEffect(() => {
    cachedFetch("info:sede", () => infoAPI.listByType("sede"))
      .then((l) => setSedesCatalogo(l as any[]))
      .catch(() => {
        /* sin catálogo: la fila dice «Sede N» */
      });
  }, []);

  /*
    El estado de TODO el equipo (ver más abajo cómo se usa). Se pide acá, antes de armar los bloques,
    porque trae la sede del contrato de cada uno: con ella se decide en qué fila área + sede cae.
  */
  const [estadoGeneral, setEstadoGeneral] = useState<Map<string, AreaShiftMember> | null>(null);
  useEffect(() => {
    let cancelado = false;
    projectsAPI
      .getProjectMembersStatus(project._id)
      .then((members) => {
        if (!cancelado) setEstadoGeneral(new Map(members.map((m) => [String(m._id), m])));
      })
      .catch(() => {
        /* sin detalle: las tarjetas se muestran sin estado, como antes */
      });
    return () => {
      cancelado = true;
    };
  }, [project._id, project.areasConfig, project.teamConfig, project.coordinatorAssignments]);

  /**
   * El supervisor del proyecto.
   *
   * `metadata.responsableId` NO es un ObjectId: es el id numérico que viene de FRAME, y se corresponde
   * con `User.metadata.id`. Es el mismo vínculo que resuelve `alcanceDeResponsable` en el server; un
   * match contra `_id` no encontraría nunca nada.
   */
  const supervisor = useMemo(() => {
    const idFrame = (project.metadata as any)?.responsableId;
    if (idFrame == null) return null;
    return teamMembers.find((u) => String((u.metadata as any)?.id ?? "") === String(idFrame)) || null;
  }, [project.metadata, teamMembers]);

  /**
   * La pantalla, agrupada por área.
   *
   * Antes era una grilla plana de combinaciones área+turno, y cada tarjeta repetía el nombre del área
   * y los días: "TÉCNICA · Tarde 12 a 18 - Lun a Dom", tres veces seguidas para la misma área. Lo que
   * cambia entre una columna y la otra es SOLO el turno, así que es lo único que conviene repetir.
   *
   * Los turnos van en orden de horario —mañana, tarde, noche— y no en el que estén cargados en el
   * proyecto: es el orden en que transcurre el día, el único con el que se lee un área de un vistazo.
   */
  const bloques: Bloque[] = useMemo(() => {
    const nombreArea = new Map(allAreas.map((a) => [String(a._id), a.name]));
    const turnoPorId = new Map(allShifts.map((s) => [String(s._id), s]));

    const asignacionesDe = (userId: string) => (project.teamConfig || []).find((c: any) => idDe(c.userId) === userId)?.areaShiftAssignments || [];
    // Las claves de cada persona con su sede (la de su asignación, o la de su contrato si el área está en esa sede).
    const clavesDe = new Map<string, Set<string>>(
      teamMembers.map((u) => [
        String(u._id),
        clavesDelMiembro(asignacionesDe(String(u._id)) as any[], { areasConfig: (project.areasConfig || []) as any[], sedePrincipal: sedePrincipalDe(project.metadata) }),
      ]),
    );
    const nombreSede = (id: number | null) => {
      if (!id) return "";
      const sd = sedesCatalogo.find((x) => Number(x.data?.id) === id);
      return String(sd?.data?.nombre || sd?.name || `Sede ${id}`);
    };

    const res: Bloque[] = [];
    for (const ac of project.areasConfig || []) {
      const areaId = idDe(ac.areaId);
      const sedeId = sedeDe((ac as any).sedeId);
      const turnos: Columna[] = [];

      for (const s of ac.shiftIds || []) {
        const shiftId = idDe(s);
        // El horario es el de este proyecto en la sede de la fila (04/12/2026), no el del catálogo.
        const turnoCatalogo = turnoPorId.get(shiftId);
        const turno = turnoCatalogo ? conHorarioDelProyecto(turnoCatalogo, project as any, sedeDeLaFila(ac as any, sedePrincipalDe(project.metadata))) : undefined;
        const nombreCrudo = turno?.name || (typeof s === "object" ? (s as any)?.name : "") || "Turno";
        const clave = claveAreaTurno({ areaId, shiftId, sedeId });
        const coordAsig = (project.coordinatorAssignments || []).find((a: any) => claveAreaTurno(a) === clave);

        turnos.push({
          clave,
          areaId,
          shiftId,
          sedeId,
          turnoNombre: etiquetaDeTurno(nombreCrudo),
          horario: textoHorarioTurno(turno, " a "),
          yaNoVale: !!turno && !turnoValeEnSede(turno, sedeDeLaFila(ac as any, sedePrincipalDe(project.metadata))),
          dias: textoDeDias(turno?.days),
          // Un turno sin horario cargado se va al final en vez de colarse primero como "".
          orden: claveOrdenTurno(turno),
          coordinador: coordAsig ? porId.get(idDe(coordAsig.userId)) || null : null,
          colaboradores: teamMembers.filter((u) => {
            if (coordAsig && idDe(coordAsig.userId) === String(u._id)) return false;
            return clavesDe.get(String(u._id))?.has(clave) || false;
          }),
        });
      }

      if (turnos.length === 0) continue;
      turnos.sort((a, b) => a.orden.localeCompare(b.orden));

      // Los días suben al encabezado del área sólo si TODOS sus turnos coinciden. Si no, mentiría:
      // ahí cada turno los dice por su cuenta.
      const distintos = new Set(turnos.map((t) => t.dias));
      res.push({
        areaId,
        filaClave: claveFilaArea({ areaId, sedeId }),
        sedeId,
        // La fila sin sede es la de la sede principal: se aclara cuando el área también está en otras sedes.
        sedeNombre: sedeId
          ? nombreSede(sedeId)
          : (project.areasConfig || []).some((x: any) => idDe(x.areaId) === areaId && sedeDe(x.sedeId)) && sedesDelForm(project.metadata)[0]
            ? `${nombreSede(sedesDelForm(project.metadata)[0])} (principal)`
            : "",
        areaNombre: nombreArea.get(areaId) || (typeof ac.areaId === "object" ? (ac.areaId as any)?.name : "") || "Área",
        diasComunes: distintos.size === 1 ? turnos[0].dias : "",
        turnos,
      });
    }

    return res.sort((a, b) => a.areaNombre.localeCompare(b.areaNombre) || a.sedeNombre.localeCompare(b.sedeNombre));
  }, [project, allAreas, allShifts, teamMembers, porId, estadoGeneral, sedesCatalogo]);

  /**
   * El estado de TODO el equipo, en una sola llamada: quién suma y quién no (activo y con contrato
   * vigente, el mismo criterio que el número de la columna Área/Turno Coordinada), y en qué turnos
   * trabaja cada uno (`claves`). Alcanza para repartirlos en las columnas y para explicar a «Sin área
   * asignada».
   *
   * Antes era una llamada por área, y cada una bajaba los contratos de todo el equipo: con diez áreas
   * eran ~10 MB para mostrar unos colores. Se vuelve a pedir después de cada movimiento. `null`
   * mientras no llegó: ahí las tarjetas se muestran sin estado.
   */

  /** Las personas de cada turno ("areaId::shiftId[::s<sede>]"), armado una vez por respuesta y no por columna. */
  const personasPorTurno = useMemo(() => {
    if (!estadoGeneral) return null;
    const m = new Map<string, AreaShiftMember[]>();
    for (const persona of estadoGeneral.values()) {
      for (const clave of persona.claves || []) {
        const lista = m.get(clave) || [];
        lista.push(persona);
        m.set(clave, lista);
      }
    }
    return m;
  }, [estadoGeneral]);

  /** El detalle de un turno, o null mientras no llegó: ahí las tarjetas se muestran sin estado. */
  const detalleDeTurno = (c: Columna) => {
    if (!personasPorTurno) return null;
    const enTurno = personasPorTurno.get(c.clave) || [];
    return {
      estadoDe: new Map(enTurno.map((m) => [String(m._id), m])),
      cuentan: enTurno.filter((m) => m.cuenta).length,
      total: enTurno.length,
    };
  };

  /** Todas las combinaciones, planas: lo que necesitan «sin asignar» y el guardado. */
  const columnas: Columna[] = useMemo(() => bloques.flatMap((b) => b.turnos), [bloques]);

  /**
   * Los que no están en ninguna columna.
   *
   * Es la razón principal de esta pantalla: hoy no se ven en ningún lado —el wizard sólo los muestra
   * de a uno— y son justamente los que hay que acomodar.
   */
  const sinAsignar = useMemo(() => {
    const ubicados = new Set<string>();
    for (const c of columnas) {
      if (c.coordinador) ubicados.add(String(c.coordinador._id));
      for (const u of c.colaboradores) ubicados.add(String(u._id));
    }
    if (supervisor) ubicados.add(String(supervisor._id));
    // Quien tiene área pero le falta la sede va en su propio bloque (abajo), no acá.
    return teamMembers.filter((u) => !ubicados.has(String(u._id)) && !(estadoGeneral?.get(String(u._id))?.pendientesSede || []).length);
  }, [columnas, teamMembers, supervisor, estadoGeneral]);

  /*
    FALTA ELEGIR SEDE (área × sede explícita, 18/10/2026): gente asignada a un área que está en varias
    sedes, sin una sede elegida. No se la ubica sola en ninguna: se la arrastra a la columna de su sede
    o se pasa a todos juntos con «Pasar todos a…».
  */
  const faltaSede = useMemo(() => {
    if (!estadoGeneral) return [];
    const porArea = new Map<string, User[]>();
    for (const u of teamMembers) {
      for (const areaId of estadoGeneral.get(String(u._id))?.pendientesSede || []) porArea.set(areaId, [...(porArea.get(areaId) || []), u]);
    }
    return [...porArea.entries()].map(([areaId, personas]) => {
      const sedePrincipal = sedePrincipalDe(project.metadata);
      // Las sedes de esa área, con la sede que se guarda para cada una (la principal para la fila sin sede).
      const opciones = bloques
        .filter((b) => b.areaId === areaId)
        .map((b) => ({ guardar: sedeParaGuardar(project.areasConfig as any, areaId, b.sedeId, sedePrincipal), nombre: b.sedeNombre || "Principal" }))
        .filter((o): o is { guardar: number; nombre: string } => !!o.guardar);
      return { areaId, areaNombre: bloques.find((b) => b.areaId === areaId)?.areaNombre || allAreas.find((a) => String(a._id) === areaId)?.name || "Área", personas, opciones };
    });
  }, [estadoGeneral, teamMembers, bloques, project, allAreas]);

  const pasarTodos = async (areaId: string, sedeId: number, personas: User[], nombreSede: string) => {
    const r = await sweetAlert.confirm(`¿Pasar ${personas.length} persona${personas.length === 1 ? "" : "s"} a ${nombreSede}?`, "Se les guarda esa sede en el área. No toca contratos.", "Sí, pasarlas");
    if (!r.isConfirmed) return;
    try {
      setGuardando(true);
      await projectsAPI.ponerSedeEnArea(project._id, { areaId, sedeId, userIds: personas.map((u) => String(u._id)) });
      onRefresh();
    } catch (error: any) {
      sweetAlert.error("No se pudo", error?.response?.data?.error || "Probá de nuevo en un momento.");
    } finally {
      setGuardando(false);
    }
  };

  /** Una zona sólo acepta lo que corresponde: soltar donde no va se marca antes, no se revierte después. */
  const zonaAcepta = (zonaId: string): boolean => {
    if (!arrastrando) return true;
    if (zonaId.startsWith("coord::")) return coordinaAreas(arrastrando.roles);
    // Un turno que ya no vale en esa sede no recibe gente nueva (la que ya está, sigue).
    const columna = bloques.flatMap((b) => b.turnos).find((c) => c.clave === zonaId);
    if (columna?.yaNoVale && !columna.colaboradores.some((u) => String(u._id) === String(arrastrando._id))) return false;
    return true;
  };

  const alSoltar = async (e: DragEndEvent) => {
    const persona = arrastrando;
    setArrastrando(null);
    if (!e.over || !persona) return;

    const zona = String(e.over.id);
    if (!zonaAcepta(zona)) {
      /*
        EXPLÍCITO (04/12/2026): si la zona no acepta por un turno que ya no vale en esa sede, se dice. Si no,
        «no me deja asignar» parece un bug, cuando en realidad alguien le sacó la sede al turno en Turnos.
      */
      const columna = bloques.flatMap((b) => b.turnos.map((c) => ({ b, c }))).find(({ c }) => c.clave === zona);
      if (columna?.c.yaNoVale) {
        sweetAlert.mensaje(
          "Este turno ya no vale en esta sede",
          `«${columna.c.turnoNombre}» dejó de valer en ${columna.b.sedeNombre || "la sede principal"}: alguien le sacó esa sede en Admin General › Turnos. ` +
            "Quien ya estaba sigue, pero no se puede sumar gente nueva. Para volver a asignar: en Turnos agregale la sede al turno, o en el proyecto elegí otro turno para esta área.",
        );
      }
      return;
    }

    /*
      SACAR A ALGUIEN DE COORDINAR ES UNA DECISIÓN, NO UN EFECTO COLATERAL.

      Arrastrar a un coordinador a una lista de colaboradores —o a «Sin asignar»— sólo cambiaría su
      área si no tocáramos `coordinatorAssignments`: seguiría figurando a cargo, y la pantalla lo
      mostraría arriba de la columna de la que se lo acaba de sacar. Un movimiento que no se ve es
      peor que uno que no se puede hacer.

      Suelta las áreas que tenía a cargo, entonces, pero preguntando: es lo único de esta pantalla
      que le quita algo a alguien en vez de moverlo.
    */
    const areasQueCoordina = (project.coordinatorAssignments || []).filter((a: any) => idDe(a.userId) === String(persona._id));
    if (!zona.startsWith("coord::") && areasQueCoordina.length > 0) {
      const r = await sweetAlert.confirm(
        `${nombreDe(persona)} supervisa ${areasQueCoordina.length === 1 ? "un área" : `${areasQueCoordina.length} áreas`}`,
        "Al moverlo deja de tenerlas a cargo. Se puede volver a asignar arrastrándolo al lugar del supervisor.",
        "Sí, moverlo",
      );
      if (!r.isConfirmed) return;
    }

    try {
      setGuardando(true);

      if (!zona.startsWith("coord::") && areasQueCoordina.length > 0) {
        await projectsAPI.updateProject(project._id, {
          coordinatorAssignments: (project.coordinatorAssignments || [])
            .filter((a: any) => idDe(a.userId) !== String(persona._id))
            .map((a: any) => ({
              areaId: idDe(a.areaId),
              shiftId: idDe(a.shiftId),
              userId: idDe(a.userId),
              ...(sedeDe(a.sedeId) ? { sedeId: sedeDe(a.sedeId)! } : {}),
            })),
        });
      }

      if (zona.startsWith("coord::")) {
        // A cargo de un área: se reemplaza al coordinador de esa combinación área + turno (+ sede).
        const clave = zona.slice("coord::".length);
        const { areaId, shiftId, sedeId } = partirClaveAreaTurno(clave);
        const otras = (project.coordinatorAssignments || []).filter((a: any) => claveAreaTurno(a) !== clave);
        await projectsAPI.updateProject(project._id, {
          coordinatorAssignments: [
            ...otras.map((a: any) => ({
              areaId: idDe(a.areaId),
              shiftId: idDe(a.shiftId),
              userId: idDe(a.userId),
              ...(sedeDe(a.sedeId) ? { sedeId: sedeDe(a.sedeId)! } : {}),
            })),
            { areaId, shiftId, userId: String(persona._id), ...(sedeId ? { sedeId } : {}) },
          ],
        });
      } else if (zona === "sin-asignar") {
        await projectsAPI.asignarAreasDeMiembro(project._id, String(persona._id), []);
      } else {
        // La zona es la clave de la columna: en una fila con sede, la asignación se lleva esa sede.
        const { areaId, shiftId, sedeId } = partirClaveAreaTurno(zona);
        const guardar = sedeParaGuardar(project.areasConfig as any, areaId, sedeId, sedePrincipalDe(project.metadata));
        await projectsAPI.asignarAreasDeMiembro(project._id, String(persona._id), [{ areaId, shiftIds: [shiftId], ...(guardar ? { sedeId: guardar } : {}) }]);
      }

      onRefresh();
    } catch (error: any) {
      sweetAlert.error("No se pudo mover", error?.response?.data?.error || "Probá de nuevo en un momento.");
    } finally {
      setGuardando(false);
    }
  };

  if (columnas.length === 0) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
        <p className="flex items-center gap-2 font-bold">
          <FontAwesomeIcon icon={faCircleInfo} />
          Este proyecto todavía no tiene áreas y turnos configurados
        </p>
        <p className="mt-1 text-xs">La jerarquía se arma sobre ellos: sin áreas no hay dónde ubicar a nadie. Se configuran en la ficha del proyecto.</p>
      </div>
    );
  }

  return (
    <DndContext sensors={sensors} onDragStart={(e: DragStartEvent) => setArrastrando((e.active.data.current as any)?.user || null)} onDragEnd={alSoltar} onDragCancel={() => setArrastrando(null)}>
      <div className={`space-y-4 ${guardando ? "pointer-events-none opacity-60" : ""}`}>
        {/* El supervisor, arriba de todo: es de quien cuelga el resto. */}
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-800 dark:bg-emerald-900/20">
          <p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
            <FontAwesomeIcon icon={faUserShield} />
            Coordinador del proyecto
          </p>
          <p className="mt-1 text-sm font-bold text-emerald-900 dark:text-emerald-200">
            {supervisor ? nombreDe(supervisor) : <span className="font-normal italic text-emerald-700/70 dark:text-emerald-400/70">Sin responsable asignado. Se elige en la ficha del proyecto.</span>}
          </p>
        </div>

        {/* Abrir o cerrar todo de una vez. */}
        <div className="flex items-center justify-end gap-2 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setAbiertos(new Set([...bloques.map((b) => "area::" + b.filaClave), ...columnas.map((c) => c.clave), "sin-asignar"]))}
            className="text-blue-600 hover:underline dark:text-blue-400"
          >
            Expandir todo
          </button>
          <span className="text-gray-300 dark:text-gray-600">|</span>
          <button type="button" onClick={() => setAbiertos(new Set())} className="text-blue-600 hover:underline dark:text-blue-400">
            Colapsar todo
          </button>
        </div>

        {/* Un bloque por área. Dentro, sus turnos en orden de horario. */}
        {bloques.map((b) => {
          const areaAbierta = abiertos.has("area::" + b.filaClave);
          return (
            <div key={b.filaClave} className="rounded-xl border border-gray-200 bg-gray-50/50 p-3 dark:border-gray-700 dark:bg-gray-900/30">
              <button
                type="button"
                onClick={() => alternar("area::" + b.filaClave)}
                aria-expanded={areaAbierta}
                className={`flex w-full flex-wrap items-center gap-2 text-left ${areaAbierta ? "mb-3 border-b border-gray-200 pb-2 dark:border-gray-700" : ""}`}
              >
                <FontAwesomeIcon icon={areaAbierta ? faChevronDown : faChevronRight} className="h-3 w-3 text-gray-400" />
                <FontAwesomeIcon icon={faLayerGroup} className="h-3.5 w-3.5 text-blue-500" />
                <span className="text-sm font-bold uppercase tracking-wide text-gray-800 dark:text-gray-100">
                  {b.areaNombre}
                  {/* La sede de la fila: la misma área puede estar una vez por sede, con su propio supervisor. */}
                  {b.sedeNombre && <span className="ml-1.5 normal-case text-orange-500">· {b.sedeNombre}</span>}
                </span>
                {b.diasComunes && <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">{b.diasComunes}</span>}
                <span className="text-[10px] font-semibold uppercase tracking-widest text-gray-400">
                  {b.turnos.length} {b.turnos.length === 1 ? "turno" : "turnos"}
                </span>
                {/* Cerrada, el área igual dice cuántos suman en cada turno: alcanza para decidir cuál abrir. */}
                {!areaAbierta && (
                  <span className="ml-auto flex flex-wrap gap-1.5">
                    {b.turnos.map((c) => {
                      const d = detalleDeTurno(c);
                      return (
                        <span
                          key={c.clave}
                          className="rounded border border-gray-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                        >
                          {c.turnoNombre}
                          {d && (
                            <>
                              {" · "}
                              <span className="text-green-600 dark:text-green-400">{d.cuentan}</span>
                              {d.total !== d.cuentan && <span className="text-gray-400">/{d.total}</span>}
                            </>
                          )}
                        </span>
                      );
                    })}
                  </span>
                )}
              </button>

              {areaAbierta && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {b.turnos.map((c) => {
                    const detalle = detalleDeTurno(c);
                    // Quien no figura en el detalle (todavía cargando) queda arriba, sin estado: no se lo
                    // manda a «no suman» sin saberlo.
                    const suman = c.colaboradores.filter((u) => detalle?.estadoDe.get(String(u._id))?.cuenta !== false);
                    const noSuman = c.colaboradores.filter((u) => detalle?.estadoDe.get(String(u._id))?.cuenta === false);
                    // El coordinador que ADEMÁS trabaja en su turno cuenta en el número, así que se lo
                    // muestra también en la lista: si no, «2 personas» con una sola tarjeta no se entiende.
                    const estadoCoord = c.coordinador ? detalle?.estadoDe.get(String(c.coordinador._id)) : undefined;
                    const tarjetaCoordEnTurno =
                      c.coordinador && estadoCoord ? (
                        <TarjetaPersona
                          key={`coord-en-turno-${c.coordinador._id}`}
                          user={c.coordinador}
                          arrastrable={false}
                          idArrastre={`${c.coordinador._id}::en-turno::${c.clave}`}
                          etiqueta="Supervisor"
                          estado={estadoCoord}
                        />
                      ) : null;
                    const turnoAbierto = abiertos.has(c.clave);

                    const encabezado = (
                      <button type="button" onClick={() => alternar(c.clave)} aria-expanded={turnoAbierto} className="flex w-full items-start gap-2 text-left">
                        <FontAwesomeIcon icon={turnoAbierto ? faChevronDown : faChevronRight} className="mt-1 h-3 w-3 shrink-0 text-gray-400" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-2">
                            <span className="text-sm font-bold text-gray-800 dark:text-gray-100">{c.turnoNombre}</span>
                            {c.yaNoVale && (
                              <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700 dark:bg-red-900/30 dark:text-red-300" title="Este turno ya no vale en esta sede (se cambió en Turnos). Quien ya está sigue; no se puede sumar gente nueva.">
                                Ya no vale en esta sede
                              </span>
                            )}
                            {/* Los días sólo acá cuando los turnos del área no coinciden: si no, ya están arriba. */}
                            {!b.diasComunes && c.dias && (
                              <span className="rounded bg-gray-200 px-1.5 py-0.5 text-[10px] font-semibold text-gray-600 dark:bg-gray-700 dark:text-gray-300">{c.dias}</span>
                            )}
                          </div>
                          {c.horario && <p className="text-[11px] text-gray-500 dark:text-gray-400">{c.horario}</p>}
                        </div>
                      </button>
                    );

                    // Cerrado muestra el resumen del turno, y sigue aceptando que le suelten a alguien:
                    // cae como colaborador, igual que en la lista abierta.
                    if (!turnoAbierto) {
                      return (
                        <ZonaSoltar key={c.clave} id={c.clave} activa>
                          <div className="flex flex-col gap-2 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-900/40">
                            {encabezado}
                            <div className="flex flex-wrap items-center gap-1.5 pl-5 text-[10px] font-semibold">
                              <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-amber-700 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
                                <FontAwesomeIcon icon={faUserTie} className="h-2.5 w-2.5" />
                                {c.coordinador ? nombreDe(c.coordinador) : "Sin supervisor"}
                              </span>
                              {detalle ? (
                                <>
                                  <span className="rounded border border-green-200 bg-green-50 px-1.5 py-0.5 text-green-700 dark:border-green-800 dark:bg-green-900/20 dark:text-green-300">
                                    {detalle.cuentan} suman
                                  </span>
                                  {detalle.total > detalle.cuentan && (
                                    <span className="rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-red-700 dark:border-red-900/70 dark:bg-red-950/20 dark:text-red-300">
                                      {detalle.total - detalle.cuentan} no suman
                                    </span>
                                  )}
                                </>
                              ) : (
                                <span className="text-gray-500 dark:text-gray-400">{c.colaboradores.length} colaboradores</span>
                              )}
                            </div>
                          </div>
                        </ZonaSoltar>
                      );
                    }

                    return (
                      <div key={c.clave} className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-900/40">
                        {encabezado}

                        {/* El lugar del coordinador. Sólo acepta a quien puede tener un área a cargo. */}
                        <ZonaSoltar id={`coord::${c.clave}`} activa={zonaAcepta(`coord::${c.clave}`)}>
                          <p className="mb-1 flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-amber-600 dark:text-amber-400">
                            <FontAwesomeIcon icon={faUserTie} />
                            Supervisor
                          </p>
                          {c.coordinador ? (
                            <>
                              <TarjetaPersona user={c.coordinador} arrastrable tono="coordinador" estado={estadoCoord} />
                              {estadoCoord && <p className="mt-1 text-[10px] font-semibold text-amber-600 dark:text-amber-400">También trabaja en este turno: figura abajo y suma en el total.</p>}
                            </>
                          ) : (
                            <p className="rounded-lg border border-dashed border-amber-300 px-2.5 py-2 text-xs italic text-amber-600 dark:border-amber-800 dark:text-amber-500">
                              Arrastrá acá a alguien con un rol que incluya «Supervisa áreas y turnos»
                            </p>
                          )}
                        </ZonaSoltar>

                        {/* Y su gente. */}
                        <ZonaSoltar id={c.clave} activa={zonaAcepta(c.clave)} className="flex-1">
                          <p className="mb-1 flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-gray-500 dark:text-gray-400">
                            <FontAwesomeIcon icon={faUsers} />
                            Colaboradores ({c.colaboradores.length}){tarjetaCoordEnTurno && " + supervisor"}
                          </p>
                          {c.yaNoVale && (
                            <p className="mb-2 rounded-lg border border-red-200 bg-red-50 px-2 py-1.5 text-[11px] text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
                              <strong>No acepta gente nueva.</strong> Este turno dejó de valer en {b.sedeNombre || "la sede principal"} (se le sacó la sede en Admin General › Turnos). Quien ya está, sigue. Para volver a asignar acá: agregale la sede al turno en Turnos, o elegí otro turno para esta área en el proyecto.
                            </p>
                          )}
                          {detalle && detalle.total > 0 && (
                            <p
                              className="mb-2 rounded-lg border border-green-200 bg-green-50 px-2 py-1.5 text-[11px] text-green-800 dark:border-green-800 dark:bg-green-900/20 dark:text-green-300"
                              title="El número de la columna Área/Turno Supervisada es el primero."
                            >
                              <strong>{detalle.cuentan}</strong> persona
                              {detalle.cuentan === 1 ? "" : "s"} activa
                              {detalle.cuentan === 1 ? "" : "s"} con contrato vigente
                              {detalle.total !== detalle.cuentan && (
                                <>
                                  {" "}
                                  · <strong>{detalle.total}</strong> asignada
                                  {detalle.total === 1 ? "" : "s"} en total
                                </>
                              )}
                            </p>
                          )}
                          <div className="min-h-[3rem] space-y-1.5">
                            {estadoCoord?.cuenta && tarjetaCoordEnTurno}
                            {suman.map((u) => (
                              <TarjetaPersona key={u._id} user={u} arrastrable estado={detalle?.estadoDe.get(String(u._id))} />
                            ))}
                            {(noSuman.length > 0 || (estadoCoord && !estadoCoord.cuenta)) && (
                              <>
                                <p className="pt-2 text-[10px] font-black uppercase tracking-widest text-red-600 dark:text-red-400">
                                  No suman al total ({noSuman.length + (estadoCoord && !estadoCoord.cuenta ? 1 : 0)})
                                </p>
                                {estadoCoord && !estadoCoord.cuenta && tarjetaCoordEnTurno}
                                {noSuman.map((u) => (
                                  <TarjetaPersona key={u._id} user={u} arrastrable estado={detalle?.estadoDe.get(String(u._id))} />
                                ))}
                              </>
                            )}
                          </div>
                        </ZonaSoltar>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {faltaSede.map((g) => (
          <div key={`falta-sede-${g.areaId}`} className="rounded-xl border border-dashed border-red-300 bg-red-50/40 p-3 dark:border-red-900/70 dark:bg-red-950/10">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-widest text-red-600 dark:text-red-400">
                {g.areaNombre} · falta elegir sede ({g.personas.length})
              </span>
              {g.opciones.length > 0 && (
                <select
                  value=""
                  disabled={guardando}
                  onChange={(e) => {
                    const o = g.opciones.find((x) => String(x.guardar) === e.target.value);
                    if (o) pasarTodos(g.areaId, o.guardar, g.personas, o.nombre);
                  }}
                  className="ml-auto rounded-full border border-blue-300 bg-blue-600 px-3 py-1 text-[11px] font-semibold text-white"
                  title="Guardarles a todos esta sede en el área"
                >
                  <option value="">Pasar todos a…</option>
                  {g.opciones.map((o) => (
                    <option key={o.guardar} value={o.guardar}>
                      {o.nombre}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <p className="mt-1 text-[11px] text-red-700/80 dark:text-red-300/80">El área está en varias sedes y estas personas no tienen una elegida. Arrastralas a la columna de su sede o pasalas todas juntas.</p>
            <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2 xl:grid-cols-4">
              {g.personas.map((u) => (
                <TarjetaPersona key={u._id} user={u} arrastrable idArrastre={`${u._id}::falta-sede::${g.areaId}`} estado={estadoGeneral?.get(String(u._id))} />
              ))}
            </div>
          </div>
        ))}

        <ZonaSoltar id="sin-asignar" activa>
          {/* Cerrado sigue aceptando que le suelten a alguien: le saca el área, como abierto. */}
          <div className="rounded-xl border border-dashed border-gray-300 p-3 dark:border-gray-600">
            <button type="button" onClick={() => alternar("sin-asignar")} aria-expanded={abiertos.has("sin-asignar")} className="flex w-full items-center gap-2 text-left">
              <FontAwesomeIcon icon={abiertos.has("sin-asignar") ? faChevronDown : faChevronRight} className="h-3 w-3 text-gray-400" />
              <span className="text-[10px] font-black uppercase tracking-widest text-gray-500 dark:text-gray-400">Sin área asignada ({sinAsignar.length})</span>
            </button>
            {abiertos.has("sin-asignar") &&
              (sinAsignar.length === 0 ? (
                <p className="mt-2 text-xs italic text-gray-400">Todo el equipo está ubicado.</p>
              ) : (
                <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2 xl:grid-cols-4">
                  {sinAsignar.map((u) => (
                    <TarjetaPersona key={u._id} user={u} arrastrable estado={estadoGeneral?.get(String(u._id))} />
                  ))}
                </div>
              ))}
          </div>
        </ZonaSoltar>
      </div>

      {/* Lo que se ve mientras se arrastra: sin esto, la tarjeta parece quedarse quieta. */}
      <DragOverlay>{arrastrando ? <TarjetaPersona user={arrastrando} arrastrable={false} /> : null}</DragOverlay>
    </DndContext>
  );
};
