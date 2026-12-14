import React, { useEffect, useMemo, useRef, useState } from "react";
import { TablaConEncabezadoFijo } from "../../ui/TablaConEncabezadoFijo";
import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowLeft, faArrowRight, faCheck, faChevronDown, faChevronRight, faSpinner, faXmark } from "@fortawesome/free-solid-svg-icons";
import type { Invitacion } from "../../../api/campaniasVacaciones";
import { vacationsAPI } from "../../../api/vacations";
import { fechaCorta, mesDe, mesesDeVentana, rangoDelMes, sumarDias, diasDelMes } from "@compartido/planVacaciones/fechas";
import { mesCorto } from "../plan/estilos";
import { sweetAlert } from "../../../utils/sweetAlert";

/**
 * EL CALENDARIO DE LA CAMPAÑA (14/12/2026, pedido del usuario: «en esta campaña y en todas, un calendario donde vaya
 * viendo las personas que están en el mismo», con la forma del plan de vacaciones de Gestionar Equipo).
 *
 *  · Filas: Proyecto › Área › Turno › Rol (el proyecto, 14/12/2026: sin él no se entendía de dónde era cada área), con las personas como chips (y sus días disponibles). Quien está en dos áreas aparece en
 *    las dos: lo que importa es con quién coincide en cada una.
 *  · Columnas: los meses de la ventana de la campaña.
 *  · Un bloque por período (lo que propuso la persona o lo que asignó la empresa), con su ESTADO. Sin eliminar: se
 *    aprueba desde acá si es una solicitud que espera, y si no se ve en qué estado está. Un período que cruza de mes
 *    aparece en cada mes que toca, con «viene de» / «sigue en».
 *  · Cada bloque lleva el botón del área y turno de la persona: filtra el calendario a esa área y turno.
 *  · Debajo, la cobertura del mes: cuántos días hay alguien de la fila afuera y cuántos a la vez como máximo.
 *
 * Lee las invitaciones que ya filtró el tablero (los mismos filtros y el buscador).
 */

const SIN = "Sin área ni turno";
const SIN_ROL = "Sin rol";
const SIN_PROYECTO = "Sin proyecto";

type EstadoBloque = "propuesto" | "sugerido" | "asignado" | "pending" | "pre_approved" | "approved" | "delivered" | "rejected" | "cancelled";

const TEXTO_ESTADO: Record<EstadoBloque, string> = {
  propuesto: "Propuesto por la persona",
  sugerido: "Sugerido por la empresa",
  asignado: "Asignado por la empresa",
  pending: "En la jerarquía",
  pre_approved: "Para aprobar (admin)",
  approved: "Aprobada",
  delivered: "Entregada",
  rejected: "Rechazada",
  cancelled: "Cancelada",
};

const CLASE_ESTADO: Record<EstadoBloque, string> = {
  propuesto: "bg-gray-100 text-gray-700 border-gray-300 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600",
  sugerido: "bg-gray-50 text-gray-700 border-dashed border-gray-400 dark:bg-gray-800/60 dark:text-gray-200 dark:border-gray-500",
  asignado: "bg-blue-50 text-blue-800 border-blue-300 dark:bg-blue-900/30 dark:text-blue-200 dark:border-blue-700",
  pending: "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-700",
  pre_approved: "bg-orange-50 text-orange-800 border-orange-300 dark:bg-orange-900/30 dark:text-orange-300 dark:border-orange-700",
  approved: "bg-green-50 text-green-800 border-green-300 dark:bg-green-900/30 dark:text-green-300 dark:border-green-700",
  delivered: "bg-green-50 text-green-800 border-green-300 dark:bg-green-900/30 dark:text-green-300 dark:border-green-700",
  rejected: "bg-red-50 text-red-800 border-red-300 dark:bg-red-900/30 dark:text-red-300 dark:border-red-700",
  cancelled: "bg-gray-50 text-gray-400 border-gray-200 line-through dark:bg-gray-900 dark:text-gray-500 dark:border-gray-700",
};

/** Lo que no saca a nadie del trabajo: no cuenta para la cobertura. */
const NO_CUENTA: EstadoBloque[] = ["rejected", "cancelled"];

interface Bloque {
  clave: string;
  userId: string;
  nombre: string;
  desde: string;
  hasta: string;
  dias: number;
  estado: EstadoBloque;
  vacationId?: string;
  origen: "persona" | "empresa";
}

interface AreaTurno {
  proyecto: string;
  area: string;
  turno: string;
  horario: string;
}

const claveAT = (a: AreaTurno) => `${a.proyecto}|${a.area}|${a.turno}`;
const textoAT = (a: AreaTurno) => `${a.proyecto === SIN_PROYECTO ? "" : `${a.proyecto} · `}${a.area === SIN ? SIN : `${a.area}${a.turno ? ` · ${a.turno}` : ""}`}`;

/** El proyecto, el área y el turno de la persona (de su equipo en los proyectos con contrato vigente), sin repetir. */
const areasTurnos = (i: Invitacion): AreaTurno[] => {
  const m = new Map<string, AreaTurno>();
  for (const e of i.equipo || []) {
    if (!e.area && !e.turno) continue;
    const at = { proyecto: e.proyecto || SIN_PROYECTO, area: e.area || "Sin área", turno: e.turno || "", horario: e.horario || "" };
    if (!m.has(claveAT(at))) m.set(claveAT(at), at);
  }
  return [...m.values()];
};

/** Los períodos de la persona en la campaña: los tramos que propuso y lo que asignó la empresa. */
const bloquesDe = (i: Invitacion): Bloque[] => {
  const out: Bloque[] = [];
  i.tramos.forEach((t, k) => {
    if (!t.desde || !t.hasta) return;
    const estado = (t.vacacion?.status as EstadoBloque) || "propuesto";
    out.push({ clave: `${i._id}:t${k}`, userId: String(i.userId), nombre: i.nombre, desde: t.desde.slice(0, 10), hasta: t.hasta.slice(0, 10), dias: t.dias, estado: TEXTO_ESTADO[estado] ? estado : "propuesto", vacationId: t.vacacion?._id || t.vacationId, origen: "persona" });
  });
  const a = i.asignacion;
  if (a?.desde && a.hasta) {
    const estado = (i.vacacionAsignada?.status as EstadoBloque) || (a.vacationId ? "asignado" : "sugerido");
    out.push({ clave: `${i._id}:a`, userId: String(i.userId), nombre: i.nombre, desde: a.desde.slice(0, 10), hasta: a.hasta.slice(0, 10), dias: a.dias, estado: TEXTO_ESTADO[estado] ? estado : "asignado", vacationId: i.vacacionAsignada?._id || a.vacationId, origen: "empresa" });
  }
  return out;
};

interface Fila {
  clave: string;
  at: AreaTurno;
  rol: string;
  personas: Invitacion[];
}

export const CalendarioCampania: React.FC<{
  invitaciones: Invitacion[];
  ventanaDesde: string;
  ventanaHasta: string;
  /** Después de aprobar: el tablero se vuelve a leer. */
  onCambio: () => void;
}> = ({ invitaciones, ventanaDesde, ventanaHasta, onCambio }) => {
  const [filtroAT, setFiltroAT] = useState<string>("");
  const [aprobando, setAprobando] = useState<string | null>(null);
  /** Los proyectos plegados (14/12/2026, pedido del usuario): se ve sólo su título, con cuántos son. */
  const [plegados, setPlegados] = useState<Set<string>>(new Set());
  const alternarProyecto = (proyecto: string) =>
    setPlegados((s) => {
      const n = new Set(s);
      if (n.has(proyecto)) n.delete(proyecto);
      else n.add(proyecto);
      return n;
    });
  const meses = useMemo(() => mesesDeVentana(ventanaDesde.slice(0, 10), ventanaHasta.slice(0, 10)), [ventanaDesde, ventanaHasta]);
  const equipoCargado = invitaciones.every((i) => i.equipo !== undefined);

  const bloquesPorPersona = useMemo(() => new Map(invitaciones.map((i) => [String(i.userId), bloquesDe(i)])), [invitaciones]);

  // Proyecto › Área › Turno › Rol. El rol es el primero de la ficha (los otros se ven en el chip).
  const filas = useMemo(() => {
    const m = new Map<string, Fila>();
    for (const i of invitaciones) {
      const ats = areasTurnos(i);
      const lista = ats.length ? ats : [{ proyecto: SIN_PROYECTO, area: SIN, turno: "", horario: "" }];
      const rol = i.roles?.[0] || SIN_ROL;
      for (const at of lista) {
        if (filtroAT && claveAT(at) !== filtroAT) continue;
        const clave = `${claveAT(at)}|${rol}`;
        if (!m.has(clave)) m.set(clave, { clave, at, rol, personas: [] });
        const f = m.get(clave)!;
        if (!f.personas.some((p) => p._id === i._id)) f.personas.push(i);
      }
    }
    const orden = (s: string, sin: string) => (s === sin ? "￿" : s);
    return [...m.values()]
      .sort((a, b) => orden(a.at.proyecto, SIN_PROYECTO).localeCompare(orden(b.at.proyecto, SIN_PROYECTO), "es") || orden(a.at.area, SIN).localeCompare(orden(b.at.area, SIN), "es") || a.at.turno.localeCompare(b.at.turno, "es") || orden(a.rol, SIN_ROL).localeCompare(orden(b.rol, SIN_ROL), "es"))
      .map((f) => ({ ...f, personas: [...f.personas].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")) }));
  }, [invitaciones, filtroAT]);

  const proyectos = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const f of filas) {
      if (!m.has(f.at.proyecto)) m.set(f.at.proyecto, new Set());
      f.personas.forEach((p) => m.get(f.at.proyecto)!.add(String(p.userId)));
    }
    return m;
  }, [filas]);
  /*
    EL PROYECTO Y LOS MESES QUEDAN FIJOS AL SCROLLEAR (14/12/2026, pedido del usuario). Los meses son el encabezado
    de `TablaConEncabezadoFijo`; el proyecto, una segunda fila de ese encabezado que dice el proyecto que se está
    mirando: el último cuya franja ya pasó por debajo del encabezado (al principio, el primero). Por eso el primer
    proyecto no lleva franja propia en el cuerpo: es la del encabezado.
  */
  const cajaRef = useRef<HTMLDivElement>(null);
  const primerProyecto = filas[0]?.at.proyecto ?? "";
  const [proyectoActual, setProyectoActual] = useState("");
  useEffect(() => {
    const caja = cajaRef.current;
    if (!caja) return;
    let cuadro = 0;
    const calcular = () => {
      cuadro = 0;
      // El encabezado está dos veces (el invisible de la tabla y la copia fija): manda el que está más abajo.
      const limite = Math.max(...Array.from(caja.querySelectorAll("[data-proyecto-actual]")).map((el) => el.getBoundingClientRect().bottom), -Infinity);
      let actual = "";
      for (const tr of Array.from(caja.querySelectorAll<HTMLElement>("tbody tr[data-proyecto]"))) {
        if (tr.getBoundingClientRect().top < limite - 1) actual = tr.dataset.proyecto || "";
        else break;
      }
      setProyectoActual(actual);
    };
    const pedir = () => {
      if (!cuadro) cuadro = requestAnimationFrame(calcular);
    };
    calcular();
    window.addEventListener("scroll", pedir, true);
    window.addEventListener("resize", pedir);
    return () => {
      window.removeEventListener("scroll", pedir, true);
      window.removeEventListener("resize", pedir);
      if (cuadro) cancelAnimationFrame(cuadro);
    };
  }, [filas, plegados]);
  const proyectoArriba = proyectoActual && proyectos.has(proyectoActual) ? proyectoActual : primerProyecto;

  /** La franja de un proyecto: se toca para plegarlo o desplegarlo. */
  const franjaDe = (proyecto: string, enCuerpo: boolean) => {
    const plegado = plegados.has(proyecto);
    const n = proyectos.get(proyecto)?.size || 0;
    return (
      <tr
        {...(enCuerpo ? { "data-proyecto": proyecto } : { "data-proyecto-actual": "" })}
        className="border-y border-blue-300 dark:border-blue-700 bg-blue-100 dark:bg-[#1c2c4d] hover:bg-blue-200 dark:hover:bg-[#223563] cursor-pointer"
        onClick={() => alternarProyecto(proyecto)}
        title={plegado ? "Desplegar el proyecto" : "Plegar el proyecto"}
      >
        <td colSpan={meses.length + 1} className="px-4 py-2.5 text-left">
          <span className="sticky left-4 inline-flex items-center gap-2.5 text-sm font-bold uppercase tracking-wider text-blue-800 dark:text-blue-200">
            <FontAwesomeIcon icon={plegado ? faChevronRight : faChevronDown} className="h-3.5 w-3.5" />
            {proyecto}
            <span className="rounded-full border border-blue-300 dark:border-blue-700 bg-white/60 dark:bg-blue-900/40 px-2 py-0.5 text-[11px] font-semibold normal-case tracking-normal">
              {n} {n === 1 ? "persona" : "personas"}
            </span>
          </span>
        </td>
      </tr>
    );
  };

  const todosPlegados = proyectos.size > 0 && [...proyectos.keys()].every((p) => plegados.has(p));

  const aprobar = async (b: Bloque) => {
    if (!b.vacationId) return;
    const enJerarquia = b.estado === "pending";
    const r = await sweetAlert.confirm(
      `Aprobar las vacaciones de ${b.nombre}`,
      `${fechaCorta(b.desde)} al ${fechaCorta(b.hasta)} (${b.dias} días).${enJerarquia ? " Está en la jerarquía: se aprueba la etapa que te toca (supervisor o coordinador)." : " Es la aprobación final: se le avisa a la persona."}`,
      "Sí, aprobar",
    );
    if (!r.isConfirmed) return;
    setAprobando(b.clave);
    try {
      if (enJerarquia) await vacationsAPI.aprobarEtapa(b.vacationId);
      else await vacationsAPI.approve(b.vacationId);
      sweetAlert.success("Listo", `Se aprobaron las vacaciones de ${b.nombre}.`);
      onCambio();
    } catch (e: any) {
      sweetAlert.error("No se pudo aprobar", e?.response?.data?.error || e?.message || "");
    } finally {
      setAprobando(null);
    }
  };

  const filtroActivo = filtroAT ? textoAT({ proyecto: filtroAT.split("|")[0], area: filtroAT.split("|")[1] || "", turno: filtroAT.split("|")[2] || "", horario: "" }) : "";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {filtroAT && (
          <button type="button" onClick={() => setFiltroAT("")} className="inline-flex items-center gap-1.5 rounded border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-900/30 px-2 py-1 font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100" title="Ver todas las áreas">
            Sólo {filtroActivo} <FontAwesomeIcon icon={faXmark} />
          </button>
        )}
        {proyectos.size > 1 && (
          <button type="button" onClick={() => setPlegados(todosPlegados ? new Set() : new Set(proyectos.keys()))} className="inline-flex items-center gap-1.5 rounded border border-gray-300 dark:border-gray-600 px-2 py-1 font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800">
            <FontAwesomeIcon icon={todosPlegados ? faChevronRight : faChevronDown} className="h-3 w-3" />
            {todosPlegados ? "Desplegar todos los proyectos" : "Plegar todos los proyectos"}
          </button>
        )}
        {!equipoCargado && (
          <span className="inline-flex items-center gap-1.5 text-gray-500">
            <FontAwesomeIcon icon={faSpinner} spin /> Cargando áreas y turnos…
          </span>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-1.5 text-[11px] text-gray-500 dark:text-gray-400">
          {(["propuesto", "sugerido", "pending", "pre_approved", "approved", "rejected"] as EstadoBloque[]).map((e) => (
            <span key={e} className={`rounded border px-1.5 py-0.5 ${CLASE_ESTADO[e]}`}>
              {TEXTO_ESTADO[e]}
            </span>
          ))}
        </span>
      </div>
      <div ref={cajaRef}>
      <TablaConEncabezadoFijo sinExportar className="rounded border border-gray-200 dark:border-slate-800" tabla="w-full border-collapse text-left">
          <thead>
            <tr className="bg-gray-50 dark:bg-gray-900">
              <th className="sticky left-0 z-[6] bg-gray-50 dark:bg-gray-900 px-4 py-3 text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300 min-w-[22rem] w-[22rem]">Proyecto › Área › Turno › Rol</th>
              {meses.map((m) => (
                <th key={m} className="px-3 py-3 text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300 min-w-[17rem] border-l border-gray-100 dark:border-gray-700">
                  {mesCorto(m)}
                </th>
              ))}
            </tr>
            {primerProyecto && franjaDe(proyectoArriba, false)}
          </thead>
          <tbody>
            {filas.length === 0 && (
              <tr>
                <td colSpan={meses.length + 1} className="px-4 py-8 text-center text-sm text-gray-500">
                  Nadie coincide con los filtros.
                </td>
              </tr>
            )}
            {filas.map((f, k) => {
              const anterior = filas[k - 1];
              const mostrarProyecto = !anterior || anterior.at.proyecto !== f.at.proyecto;
              const plegado = plegados.has(f.at.proyecto);
              const mostrarArea = mostrarProyecto || anterior.at.area !== f.at.area;
              const mostrarTurno = mostrarArea || anterior.at.turno !== f.at.turno;
              const bloquesFila = f.personas.flatMap((p) => bloquesPorPersona.get(String(p.userId)) || []);
              return (
                <React.Fragment key={f.clave}>
                {/* El proyecto, como un título que cruza toda la fila: separa un proyecto del siguiente. */}
                {mostrarProyecto && f.at.proyecto !== primerProyecto && franjaDe(f.at.proyecto, true)}
                {!plegado && (
                <tr className="align-top border-t border-gray-100 dark:border-gray-700">
                  <td className="sticky left-0 z-[5] bg-white dark:bg-[#1b2637] px-4 py-2 min-w-[22rem] w-[22rem]">
                    {mostrarArea && <p className="pl-1 text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300">{f.at.area}</p>}
                    {mostrarTurno && f.at.turno && (
                      <p className="text-xs font-bold uppercase tracking-wide text-orange-600 dark:text-orange-400 pl-2">
                        {f.at.turno}
                        {f.at.horario && <span className="ml-1.5 font-medium normal-case tracking-normal text-slate-500 dark:text-slate-400">{f.at.horario}</span>}
                      </p>
                    )}
                    <div className="pl-4 mt-1">
                      <p className="text-sm font-semibold text-gray-900 dark:text-white leading-tight">
                        {f.rol} <span className="text-xs font-normal text-gray-500">({f.personas.length})</span>
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {f.personas.map((p) => {
                          const tiene = (bloquesPorPersona.get(String(p.userId)) || []).some((b) => !NO_CUENTA.includes(b.estado));
                          const disp = p.dias?.disponibles ?? p.diasDisponibles;
                          return (
                            <span
                              key={p._id}
                              title={`${p.nombre}${p.roles && p.roles.length > 1 ? ` · ${p.roles.join(", ")}` : ""} · ${disp} días disponibles${tiene ? " · ya tiene fechas" : ""}`}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] whitespace-nowrap ${tiene ? "border-gray-200 dark:border-gray-700 text-gray-400 dark:text-gray-500 bg-gray-50 dark:bg-gray-900" : "border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200 bg-blue-50 dark:bg-blue-900/20"}`}
                            >
                              {p.nombre}
                              <span className={`font-mono ${disp <= 0 ? "text-red-500" : ""}`}>{disp}d</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </td>
                  {meses.map((m) => (
                    <CeldaMes key={m} mes={m} bloques={bloquesFila} personas={f.personas} cantidad={f.personas.length} aprobando={aprobando} onAprobar={aprobar} onFiltrar={setFiltroAT} filtroAT={filtroAT} />
                  ))}
                </tr>
                )}
                </React.Fragment>
              );
            })}
          </tbody>
      </TablaConEncabezadoFijo>
      </div>
    </div>
  );
};

const CeldaMes: React.FC<{
  mes: string;
  bloques: Bloque[];
  personas: Invitacion[];
  cantidad: number;
  aprobando: string | null;
  onAprobar: (b: Bloque) => void;
  onFiltrar: (clave: string) => void;
  filtroAT: string;
}> = ({ mes, bloques, personas, cantidad, aprobando, onAprobar, onFiltrar, filtroAT }) => {
  const r = rangoDelMes(mes);
  const delMes = bloques.filter((b) => b.desde <= r.hasta && b.hasta >= r.desde).sort((a, b) => a.desde.localeCompare(b.desde));
  // La cobertura: cuántos de la fila están afuera cada día del mes.
  const dias = diasDelMes(mes);
  const porDia = Array.from({ length: dias }, (_, k) => {
    const d = sumarDias(r.desde, k);
    return new Set(delMes.filter((b) => !NO_CUENTA.includes(b.estado) && b.desde <= d && b.hasta >= d).map((b) => b.userId)).size;
  });
  const conAlguien = porDia.filter((n) => n > 0).length;
  const maximo = Math.max(0, ...porDia);
  const personaDe = new Map(personas.map((p) => [String(p.userId), p]));
  return (
    <td className="align-top px-2 py-2 border-l border-gray-100 dark:border-gray-700 min-w-[17rem]">
      <div className="space-y-1.5 min-h-[56px]">
        {delMes.map((b) => (
          <BloqueDelMes key={b.clave} b={b} mes={mes} persona={personaDe.get(b.userId)} aprobando={aprobando === b.clave} onAprobar={onAprobar} onFiltrar={onFiltrar} filtroAT={filtroAT} />
        ))}
        {conAlguien > 0 && (
          <div className="pt-1">
            <div className="flex gap-px" title={`${conAlguien} de ${dias} días con alguien de la fila afuera · hasta ${maximo} a la vez`}>
              {porDia.map((n, k) => (
                <span key={k} title={`${fechaCorta(sumarDias(r.desde, k))}: ${n} afuera`} className={`h-1.5 flex-1 rounded-sm ${n === 0 ? "bg-green-300 dark:bg-green-800" : n >= cantidad ? "bg-red-500" : "bg-amber-400"}`} />
              ))}
            </div>
            <p className="mt-1 text-[10px] text-gray-500">
              {conAlguien} de {dias} días con alguien afuera{maximo > 1 && <span className={maximo >= cantidad ? "text-red-600 font-semibold" : "text-amber-600 font-semibold"}> · {maximo} a la vez</span>}
            </p>
          </div>
        )}
      </div>
    </td>
  );
};

const BloqueDelMes: React.FC<{ b: Bloque; mes: string; persona?: Invitacion; aprobando: boolean; onAprobar: (b: Bloque) => void; onFiltrar: (clave: string) => void; filtroAT: string }> = ({ b, mes, persona, aprobando, onAprobar, onFiltrar, filtroAT }) => {
  const r = rangoDelMes(mes);
  const vieneDe = b.desde < r.desde ? mesDe(b.desde) : null;
  const sigueEn = b.hasta > r.hasta ? mesDe(sumarDias(r.hasta, 1)) : null;
  const sePuedeAprobar = !!b.vacationId && (b.estado === "pending" || b.estado === "pre_approved");
  const ats = persona ? areasTurnos(persona) : [];
  /*
    DÓNDE CAE EN EL MES (14/12/2026, pedido del usuario: un período que pisa dos meses no se entendía). El recuadro se
    corre hacia los días que ocupa en ESTE mes (aproximado: nunca queda más angosto que el 60% de la celda, para que
    se lea), y abajo una barrita del mes con esos días marcados y cuántos son.
  */
  const total = diasDelMes(mes);
  const iniMes = b.desde < r.desde ? r.desde : b.desde;
  const finMes = b.hasta > r.hasta ? r.hasta : b.hasta;
  const ini = Number(iniMes.slice(8, 10));
  const fin = Number(finMes.slice(8, 10));
  let izq = (ini - 1) / total;
  let der = 1 - fin / total;
  const falta = 0.6 - (1 - izq - der);
  if (falta > 0) {
    izq -= falta / 2;
    der -= falta / 2;
    if (izq < 0) [der, izq] = [der + izq, 0];
    if (der < 0) [izq, der] = [izq + der, 0];
  }
  const diasEnElMes = fin - ini + 1;
  return (
    <div className={`rounded-md border px-2 py-1 text-xs ${CLASE_ESTADO[b.estado]}`} style={{ marginLeft: `${izq * 100}%`, marginRight: `${der * 100}%` }}>
      <div className="flex items-start justify-between gap-1">
        <div className="min-w-0">
          <p className="font-semibold truncate" title={b.nombre}>
            {b.nombre}
          </p>
          <p className="font-mono text-[11px]">
            {fechaCorta(b.desde)} – {fechaCorta(b.hasta)} · {b.dias}d
          </p>
          <p className="text-[10px] opacity-75 inline-flex flex-wrap items-center gap-1">
            {TEXTO_ESTADO[b.estado]}
            {b.origen === "empresa" && b.estado !== "sugerido" && b.estado !== "asignado" && <span>· asignada por la empresa</span>}
            {b.vacationId && (
              <Link to={`/vacations?id=${b.vacationId}`} className="underline" title="Ver la solicitud de vacaciones">
                · solicitud
              </Link>
            )}
          </p>
          {(vieneDe || sigueEn) && (
            <p className="text-[10px] font-semibold opacity-80 flex flex-wrap items-center gap-x-2">
              {vieneDe && (
                <span title="Empezó el mes anterior">
                  <FontAwesomeIcon icon={faArrowLeft} className="h-2.5 w-2.5" /> viene de {mesCorto(vieneDe)}
                </span>
              )}
              {sigueEn && (
                <span title="Sigue en el mes siguiente">
                  sigue en {mesCorto(sigueEn)} <FontAwesomeIcon icon={faArrowRight} className="h-2.5 w-2.5" />
                </span>
              )}
            </p>
          )}
          {/* Los días de este mes, marcados sobre el mes entero. */}
          <div className="mt-1" title={`En ${mesCorto(mes)}: del ${iniMes.slice(8, 10)}/${iniMes.slice(5, 7)} al ${finMes.slice(8, 10)}/${finMes.slice(5, 7)} (${diasEnElMes} ${diasEnElMes === 1 ? "día" : "días"})`}>
            <div className="flex gap-px">
              {Array.from({ length: total }, (_, k) => (
                <span key={k} className={`h-1.5 flex-1 rounded-[1px] ${k + 1 >= ini && k + 1 <= fin ? "bg-current" : "bg-current opacity-15"}`} />
              ))}
            </div>
            <p className="mt-0.5 text-[10px] font-semibold">
              {(vieneDe || sigueEn) ? "En este mes: " : ""}
              {iniMes.slice(8, 10)}/{iniMes.slice(5, 7)} al {finMes.slice(8, 10)}/{finMes.slice(5, 7)} · {diasEnElMes}d
            </p>
          </div>
          {/* El área y el turno de la persona: un clic deja el calendario sólo con esa área y turno. */}
          {ats.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {ats.map((at) => (
                <button
                  key={claveAT(at)}
                  type="button"
                  onClick={() => onFiltrar(filtroAT === claveAT(at) ? "" : claveAT(at))}
                  title={filtroAT === claveAT(at) ? "Ver todas las áreas" : `Ver sólo ${textoAT(at)}`}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold border ${filtroAT === claveAT(at) ? "bg-blue-600 text-white border-blue-600" : "bg-white/60 dark:bg-black/20 border-gray-300 dark:border-gray-600 hover:bg-white dark:hover:bg-black/40"}`}
                >
                  {textoAT(at)}
                </button>
              ))}
            </div>
          )}
        </div>
        {sePuedeAprobar && (
          <button type="button" disabled={aprobando} onClick={() => onAprobar(b)} title={b.estado === "pending" ? "Aprobar tu etapa (supervisor o coordinador)" : "Aprobar (admin)"} className="shrink-0 h-7 w-7 rounded flex items-center justify-center bg-green-100 text-green-700 hover:bg-green-200 dark:bg-green-900/40 dark:text-green-300 dark:hover:bg-green-900/60 disabled:opacity-50">
            <FontAwesomeIcon icon={aprobando ? faSpinner : faCheck} spin={aprobando} className="h-3 w-3" />
          </button>
        )}
      </div>
    </div>
  );
};
