import React, { useMemo, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPlus, faLayerGroup, faEdit, faTrash, faTable, faLocationDot, faTriangleExclamation, faXmark, faRotateLeft, faCircleCheck, faWandMagicSparkles } from "@fortawesome/free-solid-svg-icons";
import { sedeDe, sedeDeLaFila, turnoValeEnSede } from "@compartido/areaTurno";
import { horarioDelTurno, horarioDelCatalogo, fijarHorarioEnSede, textoDuracion, type HorarioPorSede } from "@compartido/horarioTurno";
import { huecosDeCobertura, sugerirReparto, type HuecoDeCobertura } from "@compartido/coberturaTurnos";
import { normalizarHorario, normalizarDias, textoHorario, type HorarioSede } from "@compartido/sedeDatos";

/*
  CONFIGURACIÓN POR ÁREA DEL PROYECTO: qué áreas trabajan, en qué turnos y en qué SEDES (pedido del
  18/10/2026). Cada área es UNA tarjeta con sus sedes como etiquetas:

      Edición   [Huidobro · principal ✕] [La Corte ✕] [+ Sede]

  Cada etiqueta es su propio equipo con su propio supervisor (Supervisores, Jerarquía y la app las
  separan). Por debajo cada etiqueta es una fila de `areasConfig`:

    · La de la sede PRINCIPAL es la fila SIN `sedeId`, la de siempre. Así un proyecto que nunca tocó
      esto no cambia nada, y los supervisores ya cargados (sin sede) siguen en su lugar. Esa fila
      también toma a quien esté en una sede que no tenga etiqueta propia en el área.
    · Cada sede agregada es una fila con su `sedeId`.

  Se puede quitar la principal y dejar sólo otra sede, o tener las dos. No se repite área + sede.
  Era la misma pantalla copiada en tres lugares (detalle del proyecto, Proyectos y Proyectos del
  cliente); ahora es ésta.

  TURNOS POR ETIQUETA DE SEDE (03/12/2026, pedido del usuario). Hasta acá los turnos eran del área: se
  elegían una vez y valían para todas sus sedes. Ahora cada turno del catálogo dice en qué sedes vale
  (`Shift.sedeIds`, vacío = todas), así que se eligen POR ETIQUETA: la ventana del área tiene una
  pestaña por sede y cada una ofrece sólo los turnos que valen ahí (`turnoValeEnSede`). El dato no
  cambió: cada etiqueta ya era una fila de `areasConfig` con sus propios `shiftIds`.
    · La sede de la etiqueta principal (fila sin `sedeId`) es la principal del proyecto (`sedes[0]`);
      si el proyecto no tiene sedes no se filtra nada (`sedeDeLaFila`).
    · Un turno ya elegido que dejó de valer en esa sede (le sacaron la sede en el ABM de Turnos) NO se
      borra ni se esconde: sigue tildado, marcado «ya no vale en esta sede», y se puede destildar. El
      ABM de turnos nunca rompe un proyecto por sí solo.

  SUGERIR TURNOS (04/12/2026): en cada etiqueta de sede con horario de apertura cargado, «Sugerir turnos»
  pide cuántos turnos y cuánto se pisan, muestra el reparto (`sugerirReparto`) con los genéricos en orden
  (Mañana, Tarde, Noche, Trasnoche) y al aplicar los deja tildados con su horario: sólo escribe override
  donde el propuesto no coincide con el catálogo. Los demás turnos de la etiqueta se destildan, salvo los
  de sistema (Oficina queda como estaba).

  HORARIO DE CADA TURNO EN CADA SEDE (04/12/2026). El catálogo tiene pocos turnos genéricos; el
  proyecto fija a qué hora va cada uno en cada sede (`metadata.horariosPorSede`, override del catálogo,
  ver `compartido/horarioTurno.ts`). Junto a cada turno tildado hay inicio y fin precargados con el
  horario resuelto: editarlo escribe el override de (esa sede, ese turno), que vale para TODAS las áreas
  del proyecto en esa sede (por eso cambiarlo en un área se ve en las demás etiquetas de la misma sede).
  Debajo, la COBERTURA: si los turnos tildados cubren todo el horario de apertura de la sede
  (`compartido/coberturaTurnos.ts`). Superponerse está bien; los huecos se muestran en ámbar y, al
  guardar el proyecto, se avisan (no se bloquea: ver `huecosDelProyecto`).
*/

export interface FilaArea {
  areaId: string;
  shiftIds: string[];
  /** La sede de la fila (`data.id` del Info «sede»); sin sede = la principal (y las que no tengan fila propia). */
  sedeId?: number | null;
}

type TurnoDelCatalogo = { _id: string; name: string; startTime?: string; endTime?: string; days?: number[]; sedeIds?: number[]; isSystem?: boolean; horariosPorSede?: { sedeId: number; startTime: string; endTime: string }[] };
/** Una sede del proyecto con su horario de apertura (sin horario cargado = no se controla la cobertura). */
export type SedeDelProyecto = { id: number; nombre: string; horario?: HorarioSede | null; dias?: number[] | null };

interface Props {
  areasConfig: FilaArea[];
  onChange: (next: FilaArea[]) => void;
  areas: Array<{ _id: string; name: string; isSystem?: boolean }>;
  shifts: TurnoDelCatalogo[];
  /** Las sedes del proyecto (las elegidas arriba, en «Sede»); la primera es la principal. */
  sedes: SedeDelProyecto[];
  /** `metadata.horariosPorSede` del formulario. Sin `onHorariosChange` los horarios se muestran pero no se editan. */
  horariosPorSede?: HorarioPorSede[] | null;
  onHorariosChange?: (next: HorarioPorSede[]) => void;
}

const DIAS = ["Do", "Lu", "Ma", "Mi", "Ju", "Vi", "Sa"];

/** Las sedes del proyecto, con su nombre, desde el catálogo de sedes y la `metadata` del formulario. */
export function sedesDelProyectoConNombre(catalogo: Array<{ name?: string; data?: any }>, sedeIds: number[]): SedeDelProyecto[] {
  return sedeIds
    .map((id) => {
      const s = catalogo.find((x) => Number(x.data?.id) === Number(id));
      return { id: Number(id), nombre: String(s?.data?.nombre || s?.name || `Sede ${id}`), horario: normalizarHorario(s?.data?.horario), dias: normalizarDias(s?.data?.dias) };
    })
    .filter((s) => s.id > 0);
}

/** Los turnos tildados de una fila con su horario en esa sede, para medir la cobertura. */
function turnosDeLaFila(fila: FilaArea, sede: number | null, shifts: TurnoDelCatalogo[], horarios: HorarioPorSede[] | null | undefined) {
  const proyecto = { metadata: { horariosPorSede: horarios || [] } };
  return fila.shiftIds
    .map((id) => shifts.find((t) => t._id === id))
    .filter((t): t is TurnoDelCatalogo => !!t)
    .map((t) => ({ ...horarioDelTurno(proyecto, sede, t), days: t.days }));
}

/**
 * Los huecos de cobertura de todo el proyecto, una entrada por área × sede con huecos, para avisar al
 * guardar («Edición · Huidobro: lun–dom 16:00–22:00»). Las sedes sin horario cargado no se controlan.
 */
export function huecosDelProyecto(
  areasConfig: FilaArea[],
  areas: Array<{ _id: string; name: string }>,
  shifts: TurnoDelCatalogo[],
  sedes: SedeDelProyecto[],
  horarios: HorarioPorSede[] | null | undefined,
): Array<{ area: string; sede: string; huecos: HuecoDeCobertura[] }> {
  const principal = sedes[0]?.id ?? null;
  return areasConfig.flatMap((fila) => {
    const sedeId = sedeDeLaFila(fila, principal);
    const sede = sedes.find((x) => x.id === sedeId);
    if (!sede) return [];
    const huecos = huecosDeCobertura(sede.horario, sede.dias, turnosDeLaFila(fila, sedeId, shifts, horarios));
    if (!huecos || huecos.length === 0) return [];
    return [{ area: areas.find((a) => a._id === fila.areaId)?.name || "Área", sede: sede.nombre, huecos }];
  });
}

/** El aviso de huecos para el confirm de guardar (`sweetAlert.confirmParrafos`, que escapa); [] si no hay. */
export function parrafosDeHuecos(lista: ReturnType<typeof huecosDelProyecto>): string[] {
  if (lista.length === 0) return [];
  return ["Los turnos elegidos no cubren todo el horario de apertura de estas sedes:", ...lista.map((x) => `${x.area} · ${x.sede}: ${x.huecos.map((h) => h.texto).join("; ")}`), "Se puede guardar igual."];
}

/** Lo que se manda al guardar: sólo los horarios de sedes que siguen siendo del proyecto (el server rechaza las ajenas). */
export const horariosParaGuardar = (horarios: HorarioPorSede[] | null | undefined, sedeIds: number[]): HorarioPorSede[] => (horarios || []).filter((h) => sedeIds.includes(Number(h.sedeId)));

/** El nombre de una sede del catálogo, para mostrar «Edición · Libertador» en las vistas de lectura. Vacío si la fila no tiene sede. */
export const nombreDeSede = (catalogo: Array<{ name?: string; data?: any }>, sedeId: unknown): string => {
  const id = sedeDe(sedeId);
  if (!id) return "";
  const s = catalogo.find((x) => Number(x.data?.id) === id);
  return String(s?.data?.nombre || s?.name || `Sede ${id}`);
};

/** Los turnos genéricos en el orden en que los reparte el sugeridor. */
const GENERICOS = ["Mañana", "Tarde", "Noche", "Trasnoche"];
const PISADAS = [0, 60, 120, 180, 240];

export const ConfiguracionPorArea: React.FC<Props> = ({ areasConfig, onChange, areas, shifts, sedes, horariosPorSede, onHorariosChange }) => {
  const [agregando, setAgregando] = useState(false);
  /** El área cuyos turnos se están eligiendo, y en qué etiqueta (fila de `areasConfig`) de esa área. */
  const [configurando, setConfigurando] = useState<string | null>(null);
  const [filaElegida, setFilaElegida] = useState<number | null>(null);
  /** El sugeridor abierto para una etiqueta (índice de la fila), con lo elegido. */
  const [sugeridor, setSugeridor] = useState<{ indice: number; cantidad: 1 | 2 | 3 | 4; pisada: number } | null>(null);
  const principal = sedes[0] || null;
  /** La sede contra la que se miran los turnos de una fila: la suya o la principal; null = sin filtro. */
  const sedeParaTurnos = (fila: FilaArea) => sedeDeLaFila(fila, principal?.id);
  const turnoPorId = useMemo(() => new Map(shifts.map((t) => [t._id, t])), [shifts]);
  /** El formulario como «proyecto» para `horarioDelTurno`: los overrides que se están editando. */
  const proyectoForm = useMemo(() => ({ metadata: { horariosPorSede: horariosPorSede || [] } }), [horariosPorSede]);
  /** Turnos tildados en la fila que ya no valen en su sede (alguien le sacó la sede al turno). */
  const turnosQueNoValen = (fila: FilaArea) => fila.shiftIds.filter((id) => {
    const t = turnoPorId.get(id);
    return !!t && !turnoValeEnSede(t, sedeParaTurnos(fila));
  });
  const abrirTurnos = (areaId: string, indice: number | null = null) => {
    setConfigurando(areaId);
    setFilaElegida(indice);
  };
  const hayVariasSedes = sedes.length > 1;

  /** Las áreas en el orden en que aparecen, cada una con sus filas (una por sede). */
  const tarjetas = useMemo(() => {
    const orden: string[] = [];
    const filas = new Map<string, Array<{ fila: FilaArea; indice: number }>>();
    areasConfig.forEach((fila, indice) => {
      if (!filas.has(fila.areaId)) {
        filas.set(fila.areaId, []);
        orden.push(fila.areaId);
      }
      filas.get(fila.areaId)!.push({ fila, indice });
    });
    return orden.map((areaId) => ({ areaId, filas: filas.get(areaId)! }));
  }, [areasConfig]);

  const etiquetaSede = (sedeId: number | null) => {
    if (sedeId == null) return principal ? `${principal.nombre} · principal` : "Todas las sedes";
    return sedes.find((s) => s.id === sedeId)?.nombre || `Sede ${sedeId}`;
  };

  /**
   * Las sedes que se le pueden sumar a un área: la principal (fila sin sede) si no la tiene, y las
   * demás sedes del proyecto que todavía no tengan etiqueta. La principal no se ofrece con su número:
   * es la fila sin sede, para no tener dos filas que digan lo mismo.
   */
  const sedesParaSumar = (areaId: string): Array<number | null> => {
    const usadas = new Set(areasConfig.filter((f) => f.areaId === areaId).map((f) => sedeDe(f.sedeId)));
    const tienePrincipal = usadas.has(null) || (principal != null && usadas.has(principal.id));
    return [...(tienePrincipal ? [] : [null]), ...sedes.filter((s) => s.id !== principal?.id && !usadas.has(s.id)).map((s) => s.id)];
  };

  const sumarSede = (areaId: string, sedeId: number | null) => {
    // La sede nueva arranca con los turnos que ya tiene el área, los que valen en esa sede.
    const sedeNueva = sedeDeLaFila({ sedeId }, principal?.id);
    const turnos = (areasConfig.find((f) => f.areaId === areaId)?.shiftIds || []).filter((id) => turnoValeEnSede(turnoPorId.get(id), sedeNueva));
    const ultimo = areasConfig.map((f) => f.areaId).lastIndexOf(areaId);
    const next = [...areasConfig];
    next.splice(ultimo + 1, 0, { areaId, shiftIds: [...turnos], ...(sedeId != null ? { sedeId } : { sedeId: null }) });
    onChange(next);
  };

  const quitarFila = (indice: number) => onChange(areasConfig.filter((_, j) => j !== indice));
  const quitarArea = (areaId: string) => onChange(areasConfig.filter((f) => f.areaId !== areaId));

  const agregarArea = (areaId: string) => {
    // Un área nueva va en la sede principal (la fila sin sede, como siempre).
    onChange([...areasConfig, { areaId, shiftIds: [], sedeId: null }]);
    setAgregando(false);
    abrirTurnos(areaId);
  };
  const areasParaAgregar = areas.filter((a) => !areasConfig.some((f) => f.areaId === a._id));

  /** Prende o apaga un turno en UNA etiqueta (fila) del área. */
  const alternarTurno = (indice: number, shiftId: string, prender: boolean) =>
    onChange(areasConfig.map((f, j) => (j !== indice ? f : { ...f, shiftIds: prender ? (f.shiftIds.includes(shiftId) ? f.shiftIds : [...f.shiftIds, shiftId]) : f.shiftIds.filter((id) => id !== shiftId) })));

  const filasConfigurando = configurando ? areasConfig.map((fila, indice) => ({ fila, indice })).filter(({ fila }) => fila.areaId === configurando) : [];
  // La pestaña abierta: la elegida si sigue siendo de esta área; si no, la primera.
  const pestania = filasConfigurando.find(({ indice }) => indice === filaElegida) || filasConfigurando[0] || null;

  return (
    <div className="border-t border-gray-200 dark:border-gray-700 pt-6 mt-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <label className="block text-sm font-bold text-gray-900 dark:text-white uppercase tracking-wider">Configuración por Área</label>
          {hayVariasSedes && <p className="text-[11px] text-gray-500 mt-1">Cada sede de un área es su propio equipo, con su supervisor. Por defecto va la principal; sumá otras sedes con «+ Sede».</p>}
        </div>
        <button type="button" onClick={() => setAgregando(true)} className="flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold bg-blue-50 text-blue-600 hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400 dark:hover:bg-blue-900/50 border border-blue-100 dark:border-blue-800 transition-all shadow-sm">
          <FontAwesomeIcon icon={faPlus} className="h-3 w-3" />
          Agregar Área
        </button>
      </div>

      <div className="space-y-2">
        {tarjetas.length === 0 ? (
          <div className="text-center py-10 bg-gray-50/30 dark:bg-gray-900/10 border-2 border-dashed border-gray-100 dark:border-gray-800 rounded-2xl">
            <FontAwesomeIcon icon={faLayerGroup} className="h-8 w-8 text-gray-200 dark:text-gray-700 mb-3" />
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Sin Áreas Integradas</p>
          </div>
        ) : (
          tarjetas.map(({ areaId, filas }) => {
            const area = areas.find((a) => a._id === areaId);
            if (!area) return null;
            const turnos = new Set(filas.flatMap(({ fila }) => fila.shiftIds));
            const paraSumar = sedesParaSumar(areaId);
            const conSedes = hayVariasSedes || filas.some(({ fila }) => sedeDe(fila.sedeId) != null);
            return (
              <div key={areaId} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-gray-50/50 dark:bg-gray-900/30 border border-gray-100 dark:border-gray-800 hover:border-gray-200 dark:hover:border-gray-700 transition-all group">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 flex items-center justify-center text-gray-400 group-hover:text-blue-500 transition-colors shrink-0">
                    <FontAwesomeIcon icon={faLayerGroup} className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-gray-900 dark:text-white uppercase tracking-tight flex items-center gap-2">
                      {area.name}
                      {area.isSystem && <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-orange-500/10 text-orange-500 border border-orange-500/50 uppercase tracking-wider">Sistema</span>}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      {!conSedes && filas.some(({ fila }) => turnosQueNoValen(fila).length > 0) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300" title="Tiene turnos que ya no valen en la sede del proyecto">
                          <FontAwesomeIcon icon={faTriangleExclamation} className="h-2.5 w-2.5" />
                          Turno que ya no vale
                        </span>
                      )}
                      <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider ${turnos.size > 0 ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400" : "bg-gray-100 text-gray-400 dark:bg-gray-800 dark:text-gray-500"}`}>
                        {turnos.size} {turnos.size === 1 ? "Turno" : "Turnos"}
                      </span>
                      {/* Las sedes del área: cada una es un equipo con su supervisor. */}
                      {conSedes &&
                        filas.map(({ fila, indice }) => {
                          const sede = sedeDe(fila.sedeId);
                          const fuera = sede != null && !sedes.some((s) => s.id === sede);
                          const noValen = turnosQueNoValen(fila).length;
                          return (
                            <span
                              key={`${sede ?? "principal"}-${indice}`}
                              className={`inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full text-[10px] font-semibold border ${fuera ? "border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300" : "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-800 dark:bg-orange-900/20 dark:text-orange-300"}`}
                              title={sede == null ? "La sede principal. También toma a quien esté en una sede sin etiqueta propia en esta área." : fuera ? "Esta sede ya no es del proyecto" : undefined}
                            >
                              <button type="button" onClick={() => abrirTurnos(areaId, indice)} className="inline-flex items-center gap-1 hover:underline" title={`Turnos de ${area.name} en ${etiquetaSede(sede)}: ${fila.shiftIds.length}`}>
                                <FontAwesomeIcon icon={fuera ? faTriangleExclamation : faLocationDot} className="h-2.5 w-2.5" />
                                {etiquetaSede(sede)}
                                <span className="opacity-70">· {fila.shiftIds.length}</span>
                                {noValen > 0 && (
                                  <span className="text-red-600 dark:text-red-400" title={`${noValen} turno(s) ya no valen en esta sede`}>
                                    <FontAwesomeIcon icon={faTriangleExclamation} className="h-2.5 w-2.5" />
                                  </span>
                                )}
                              </button>
                              {/* La última sede no se quita: para sacar el área está el tacho. */}
                              {filas.length > 1 && (
                                <button type="button" onClick={() => quitarFila(indice)} className="ml-0.5 rounded-full p-0.5 hover:bg-orange-200 dark:hover:bg-orange-800/60" title={`Quitar ${etiquetaSede(sede)} de ${area.name}`}>
                                  <FontAwesomeIcon icon={faXmark} className="h-2.5 w-2.5" />
                                </button>
                              )}
                            </span>
                          );
                        })}
                      {conSedes && paraSumar.length > 0 && (
                        <select
                          value=""
                          onChange={(e) => {
                            if (e.target.value === "") return;
                            sumarSede(areaId, e.target.value === "principal" ? null : sedeDe(e.target.value));
                          }}
                          className="text-[10px] font-semibold rounded-full border border-dashed border-orange-300 dark:border-orange-700 px-2 py-0.5 bg-transparent text-orange-600 dark:text-orange-400 cursor-pointer"
                          title="Sumar otra sede a esta área: tendrá su propio equipo y su supervisor"
                        >
                          <option value="">+ Sede</option>
                          {paraSumar.map((s) => (
                            <option key={s ?? "principal"} value={s ?? "principal"}>
                              {etiquetaSede(s)}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => abrirTurnos(areaId)} className="p-2 text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-xl transition-all" title="Configurar Turnos">
                    <FontAwesomeIcon icon={faEdit} className="h-4 w-4" />
                  </button>
                  {!area.isSystem && (
                    <button type="button" onClick={() => quitarArea(areaId)} className="p-2 text-rose-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20 rounded-xl transition-all" title={filas.length > 1 ? "Quitar el área (en todas sus sedes)" : "Quitar"}>
                      <FontAwesomeIcon icon={faTrash} className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {agregando && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white dark:bg-gray-900 w-full max-w-md rounded-3xl shadow-2xl border border-gray-100 dark:border-gray-800 overflow-hidden">
            <div className="p-6 bg-gray-50/50 dark:bg-gray-800/50 border-b border-gray-100 dark:border-gray-800 flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-blue-500 text-white flex items-center justify-center shadow-lg shadow-blue-500/20">
                <FontAwesomeIcon icon={faLayerGroup} className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-gray-900 dark:text-white uppercase tracking-tight">Agregar Nueva Área</h3>
                <p className="text-[10px] text-gray-500 uppercase font-medium">{hayVariasSedes ? "Entra en la sede principal; después le podés sumar otras" : "Selecciona el área para integrarla"}</p>
              </div>
            </div>
            <div className="p-6 space-y-6">
              <div>
                <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest mb-2">Áreas Disponibles</label>
                <select
                  className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-100 dark:border-gray-700 rounded-2xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500/20 outline-none transition-all cursor-pointer"
                  value=""
                  autoFocus
                  onChange={(e) => e.target.value && agregarArea(e.target.value)}
                >
                  <option value="">Seleccionar del sistema...</option>
                  {areasParaAgregar.map((a) => (
                    <option key={a._id} value={a._id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end pt-2">
                <button type="button" onClick={() => setAgregando(false)} className="px-6 py-2.5 text-xs font-bold text-gray-500 hover:text-gray-700 transition-colors uppercase tracking-widest border border-gray-100 dark:border-gray-800 rounded-2xl hover:bg-gray-50 dark:hover:bg-gray-800">
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {configurando && pestania && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white dark:bg-gray-900 w-full max-w-lg rounded-3xl shadow-2xl border border-gray-100 dark:border-gray-800 overflow-hidden flex flex-col max-h-[80vh]">
            <div className="p-6 bg-gray-50/50 dark:bg-gray-800/50 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-500 text-white flex items-center justify-center shadow-lg shadow-blue-500/20">
                  <FontAwesomeIcon icon={faTable} className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white uppercase tracking-tight">{areas.find((a) => a._id === configurando)?.name}</h3>
                  <p className="text-[10px] text-gray-500 uppercase font-medium">{filasConfigurando.length > 1 ? "Turnos de cada sede del área" : "Habilitar turnos para esta área"}</p>
                </div>
              </div>
              <button type="button" onClick={() => setConfigurando(null)} className="w-8 h-8 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-400 transition-all flex items-center justify-center">
                <FontAwesomeIcon icon={faPlus} className="h-4 w-4 rotate-45" />
              </button>
            </div>
            {/* Una pestaña por etiqueta de sede: cada una tiene sus turnos. */}
            {(filasConfigurando.length > 1 || sedes.length > 0) && (
              <div className="px-4 pt-3 flex flex-wrap gap-1.5">
                {filasConfigurando.map(({ fila, indice }) => {
                  const activa = indice === pestania.indice;
                  const noValen = turnosQueNoValen(fila).length;
                  return (
                    <button
                      key={indice}
                      type="button"
                      onClick={() => setFilaElegida(indice)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold border transition-all ${activa ? "border-orange-400 bg-orange-100 text-orange-800 dark:border-orange-600 dark:bg-orange-900/40 dark:text-orange-200" : "border-gray-200 text-gray-500 hover:border-orange-300 dark:border-gray-700 dark:text-gray-400"}`}
                    >
                      <FontAwesomeIcon icon={faLocationDot} className="h-2.5 w-2.5" />
                      {etiquetaSede(sedeDe(fila.sedeId))}
                      <span className="opacity-70">· {fila.shiftIds.length}</span>
                      {noValen > 0 && <FontAwesomeIcon icon={faTriangleExclamation} className="h-2.5 w-2.5 text-red-500" />}
                    </button>
                  );
                })}
              </div>
            )}
            {(() => {
              const sedeId = sedeParaTurnos(pestania.fila);
              const sede = sedes.find((x) => x.id === sedeId);
              if (!sede?.horario || !onHorariosChange) return null;
              return (
                <div className="px-4 pt-3 flex justify-end">
                  <button type="button" onClick={() => setSugeridor({ indice: pestania.indice, cantidad: 2, pisada: 0 })} className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-900/30 dark:text-blue-300" title={`Repartir el horario de ${sede.nombre} (${textoHorario(sede.horario)}) en turnos`}>
                    <FontAwesomeIcon icon={faWandMagicSparkles} className="h-3 w-3" />
                    Sugerir turnos
                  </button>
                </div>
              );
            })()}
            <div className="p-4 overflow-y-auto space-y-3">
              {(() => {
                const { fila, indice } = pestania;
                const sede = sedeParaTurnos(fila);
                // Los que valen en esta sede, más los ya tildados que dejaron de valer (para poder sacarlos).
                const visibles = shifts.filter((t) => turnoValeEnSede(t, sede) || fila.shiftIds.includes(t._id));
                if (visibles.length === 0) return <p className="text-xs text-gray-500 text-center py-6">Ningún turno vale en esta sede. Se configuran en Admin General → Turnos.</p>;
                return visibles.map((shift) => {
                  const elegido = fila.shiftIds.includes(shift._id);
                  const yaNoVale = !turnoValeEnSede(shift, sede);
                  return (
                    <div
                      key={shift._id}
                      onClick={() => alternarTurno(indice, shift._id, !elegido)}
                      className={`p-4 rounded-2xl border cursor-pointer transition-all flex items-center justify-between ${yaNoVale ? "bg-red-50/50 border-red-300 dark:bg-red-900/10 dark:border-red-800" : elegido ? "bg-emerald-50/50 border-emerald-500/30 dark:bg-emerald-900/10" : "bg-white dark:bg-gray-800 border-gray-100 dark:border-gray-700 hover:border-gray-200 dark:hover:border-gray-600"}`}
                      title={yaNoVale ? "Este turno ya no vale en esta sede (se cambió en Turnos). Destildalo para sacarlo." : undefined}
                    >
                      <div>
                        <div className="text-xs font-bold text-gray-900 dark:text-white uppercase tracking-tight">{shift.name}</div>
                        {yaNoVale && (
                          <div className="inline-flex items-center gap-1 mt-1 text-[10px] font-bold text-red-600 dark:text-red-400">
                            <FontAwesomeIcon icon={faTriangleExclamation} className="h-2.5 w-2.5" />
                            Ya no vale en esta sede
                          </div>
                        )}
                        {(() => {
                          const h = horarioDelTurno(proyectoForm, sede, shift);
                          if (!h.startTime && !h.endTime) return null;
                          // Tildado y con sede: se edita el horario de este turno en esta sede (para todas las áreas del proyecto).
                          if (elegido && sede != null && onHorariosChange) {
                            const cambiar = (campo: "startTime" | "endTime", valor: string) => {
                              if (!valor) return;
                              onHorariosChange(fijarHorarioEnSede(horariosPorSede || [], sede, shift._id, { startTime: h.startTime, endTime: h.endTime, [campo]: valor }));
                            };
                            return (
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]" onClick={(e) => e.stopPropagation()}>
                                <input type="time" value={h.startTime} onChange={(e) => cambiar("startTime", e.target.value)} className="rounded-md border border-gray-200 bg-white px-1.5 py-0.5 font-bold text-gray-700 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200" aria-label={`Inicio de ${shift.name} en esta sede`} />
                                <span className="text-gray-400">a</span>
                                <input type="time" value={h.endTime} onChange={(e) => cambiar("endTime", e.target.value)} className="rounded-md border border-gray-200 bg-white px-1.5 py-0.5 font-bold text-gray-700 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200" aria-label={`Fin de ${shift.name} en esta sede`} />
                                <span className="font-semibold text-gray-500">{textoDuracion(h.startTime, h.endTime)}</span>
                                {h.origen === "proyecto" ? (() => {
                                  // Sin el override vuelve al horario de la sede en el catálogo, si el turno tiene; si no, al por defecto.
                                  const catalogo = horarioDelCatalogo(shift, sede);
                                  return (
                                    <>
                                      <span className="text-blue-600 dark:text-blue-400">· de este proyecto</span>
                                      <button type="button" onClick={() => onHorariosChange(fijarHorarioEnSede(horariosPorSede || [], sede, shift._id, null))} className="inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-700" title={`Volver al horario ${catalogo.origen === "sede" ? "de la sede en el catálogo" : "del catálogo"} (${catalogo.startTime}–${catalogo.endTime})`}>
                                        <FontAwesomeIcon icon={faRotateLeft} className="h-2.5 w-2.5" />
                                        Volver al catálogo ({catalogo.startTime}–{catalogo.endTime})
                                      </button>
                                    </>
                                  );
                                })() : (
                                  <span className="text-gray-400">{h.origen === "sede" ? "· de la sede" : "· del catálogo"}</span>
                                )}
                              </div>
                            );
                          }
                          return (
                            <div className="text-[10px] text-gray-500 font-bold uppercase mt-1 tracking-wider">
                              {h.startTime} — {h.endTime} hs{h.origen === "proyecto" && <span className="ml-1 normal-case font-semibold text-blue-600 dark:text-blue-400">· de este proyecto</span>}{h.origen === "sede" && <span className="ml-1 normal-case font-semibold text-gray-400">· de la sede</span>}
                            </div>
                          );
                        })()}
                        {shift.days && shift.days.length > 0 && (
                          <div className="flex gap-0.5 mt-1.5">
                            {DIAS.map((d, k) => (
                              <span key={k} className={`text-[8px] font-bold px-1.5 py-0.5 rounded-md ${shift.days!.includes(k) ? (elegido ? "bg-emerald-200 text-emerald-800 dark:bg-emerald-800 dark:text-emerald-200" : "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300") : "bg-gray-100 text-gray-300 dark:bg-gray-800 dark:text-gray-600"}`}>
                                {d}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${elegido ? (yaNoVale ? "bg-red-500 border-red-500" : "bg-emerald-500 border-emerald-500") : "border-gray-200 dark:border-gray-600"}`}>{elegido && <span className="text-white text-xs">✓</span>}</div>
                    </div>
                  );
                });
              })()}
            </div>
            {/* COBERTURA: ¿los turnos tildados cubren todo el horario de apertura de esta sede? En vivo. */}
            {(() => {
              const { fila } = pestania;
              const sedeId = sedeParaTurnos(fila);
              const sede = sedes.find((x) => x.id === sedeId);
              if (!sede) return null;
              const huecos = huecosDeCobertura(sede.horario, sede.dias, turnosDeLaFila(fila, sedeId, shifts, horariosPorSede));
              if (huecos === null) return <p className="mx-4 mb-3 rounded-xl border border-gray-200 px-3 py-2 text-[11px] text-gray-500 dark:border-gray-700">{sede.nombre} no tiene horario de apertura cargado: no se controla si los turnos lo cubren (se carga en Admin General › Sedes).</p>;
              if (huecos.length === 0)
                return (
                  <p className="mx-4 mb-3 flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-900/20 dark:text-emerald-300">
                    <FontAwesomeIcon icon={faCircleCheck} className="h-3 w-3" />
                    Cubre todo el horario de la sede ({sede.horario?.tipo === "rango" ? `${sede.horario.desde}–${sede.horario.hasta}` : textoHorario(sede.horario)})
                  </p>
                );
              return (
                <div className="mx-4 mb-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-200">
                  <p className="flex items-center gap-1.5 font-bold">
                    <FontAwesomeIcon icon={faTriangleExclamation} className="h-3 w-3" />
                    No cubre todo el horario de {sede.nombre} ({textoHorario(sede.horario)}). Sin turno:
                  </p>
                  <ul className="mt-1 list-disc pl-5">
                    {huecos.map((h) => (
                      <li key={h.texto}>{h.texto}</li>
                    ))}
                  </ul>
                </div>
              );
            })()}
            <div className="p-4 border-t border-gray-100 dark:border-gray-800 flex justify-end">
              <button type="button" onClick={() => setConfigurando(null)} className="px-6 py-2.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-2xl uppercase tracking-widest">
                Listo
              </button>
            </div>
          </div>
        </div>
      )}

      {sugeridor && areasConfig[sugeridor.indice] && onHorariosChange && (() => {
        const fila = areasConfig[sugeridor.indice];
        const sedeId = sedeParaTurnos(fila);
        const sede = sedes.find((x) => x.id === sedeId);
        if (sedeId == null || !sede) return null;
        const reparto = sugerirReparto(sede.horario, sugeridor.cantidad, sugeridor.pisada);
        // Los genéricos por nombre exacto, entre los que valen en esta sede.
        const nombres = GENERICOS.slice(0, sugeridor.cantidad);
        const genericos = nombres.map((n) => shifts.find((t) => t.name === n && turnoValeEnSede(t, sedeId)) || null);
        const faltan = nombres.filter((_, i) => !genericos[i]);
        const propuesta = (reparto || []).map((tramo, i) => {
          const turno = genericos[i];
          // Coincide con lo que ya da el catálogo para esta sede (horario de la sede o por defecto): no hace falta override.
          const catalogo = turno ? horarioDelCatalogo(turno, sedeId) : null;
          const delCatalogo = !!catalogo && catalogo.startTime === tramo.desde && catalogo.endTime === tramo.hasta;
          return { nombre: nombres[i], turno, tramo, delCatalogo, deLaSede: catalogo?.origen === "sede" };
        });
        const tieneAlgo = fila.shiftIds.some((id) => !turnoPorId.get(id)?.isSystem) || (horariosPorSede || []).some((h) => h.sedeId === sedeId);
        const sePuede = !!reparto && reparto.length > 0 && faltan.length === 0;
        const aplicar = () => {
          if (!sePuede) return;
          const elegidos = propuesta.map((p) => p.turno!._id);
          // Quedan los de sistema que ya estaban (Oficina) y los sugeridos; el resto de la etiqueta se destilda.
          const quedan = [...fila.shiftIds.filter((id) => turnoPorId.get(id)?.isSystem && !elegidos.includes(id)), ...elegidos];
          const quitados = fila.shiftIds.filter((id) => !quedan.includes(id));
          let horarios: HorarioPorSede[] = horariosPorSede || [];
          for (const p of propuesta) horarios = fijarHorarioEnSede(horarios, sedeId, p.turno!._id, p.delCatalogo ? null : { startTime: p.tramo.desde, endTime: p.tramo.hasta });
          // El horario de un turno destildado se borra sólo si ninguna otra etiqueta de esta sede lo usa.
          const otrasDeLaSede = areasConfig.filter((f, j) => j !== sugeridor.indice && sedeParaTurnos(f) === sedeId);
          for (const id of quitados) if (!otrasDeLaSede.some((f) => f.shiftIds.includes(id))) horarios = fijarHorarioEnSede(horarios, sedeId, id, null);
          onChange(areasConfig.map((f, j) => (j === sugeridor.indice ? { ...f, shiftIds: quedan } : f)));
          onHorariosChange(horarios);
          setSugeridor(null);
        };
        const boton = (activo: boolean) => `px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${activo ? "border-blue-500 bg-blue-600 text-white" : "border-gray-200 text-gray-600 hover:border-blue-300 dark:border-gray-700 dark:text-gray-300"}`;
        return (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
            <div role="dialog" aria-label="Sugerir turnos" className="bg-white dark:bg-gray-900 w-full max-w-sm rounded-3xl shadow-2xl border border-gray-100 dark:border-gray-800 overflow-hidden">
              <div className="p-5 border-b border-gray-100 dark:border-gray-800">
                <h3 className="text-sm font-bold text-gray-900 dark:text-white uppercase tracking-tight">Sugerir turnos</h3>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  {sede.nombre}: {textoHorario(sede.horario)}
                </p>
              </div>
              <div className="p-5 space-y-4">
                <div>
                  <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">Cuántos turnos</p>
                  <div className="flex gap-1.5">
                    {([1, 2, 3, 4] as const).map((n) => (
                      <button key={n} type="button" onClick={() => setSugeridor({ ...sugeridor, cantidad: n })} className={boton(sugeridor.cantidad === n)}>
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">Cuánto se pisan</p>
                  <div className="flex flex-wrap gap-1.5">
                    {PISADAS.map((m) => (
                      <button key={m} type="button" onClick={() => setSugeridor({ ...sugeridor, pisada: m })} className={boton(sugeridor.pisada === m)} disabled={sugeridor.cantidad === 1 && m > 0}>
                        {m === 0 ? "Nada" : `${m / 60} h`}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="rounded-2xl border border-gray-100 dark:border-gray-800 divide-y divide-gray-100 dark:divide-gray-800">
                  {reparto && reparto.length === 0 && <p className="px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300">Con esa pisada los turnos no avanzan: probá con menos pisada o menos turnos.</p>}
                  {propuesta.map((p) => (
                    <div key={p.nombre} className="px-3 py-2 flex items-center justify-between text-xs">
                      <span className="font-bold text-gray-900 dark:text-white">{p.nombre}</span>
                      <span className="text-gray-600 dark:text-gray-300">
                        {p.tramo.desde}–{p.tramo.hasta} <span className="text-gray-400">· {textoDuracion(p.tramo.desde, p.tramo.hasta)}</span>
                        {p.delCatalogo && <span className="text-gray-400">{p.deLaSede ? " · de la sede" : " · del catálogo"}</span>}
                      </span>
                    </div>
                  ))}
                </div>
                {faltan.map((n) => (
                  <p key={n} className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                    No existe el turno {n}
                    {shifts.some((t) => t.name === n) ? ` en ${sede.nombre}` : ""}; crealo en Admin General › Turnos.
                  </p>
                ))}
                {sePuede && tieneAlgo && (
                  <p className="flex items-start gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-200">
                    <FontAwesomeIcon icon={faTriangleExclamation} className="h-3 w-3 mt-0.5" />
                    Se reemplazan los turnos y horarios de esta sede en el proyecto (los de sistema, como Oficina, quedan como están). Los horarios valen para todas las áreas del proyecto en {sede.nombre}.
                  </p>
                )}
              </div>
              <div className="p-4 border-t border-gray-100 dark:border-gray-800 flex justify-end gap-2">
                <button type="button" onClick={() => setSugeridor(null)} className="px-4 py-2 text-xs font-bold text-gray-500 hover:text-gray-700 uppercase tracking-widest border border-gray-100 dark:border-gray-800 rounded-2xl">
                  Cancelar
                </button>
                <button type="button" onClick={aplicar} disabled={!sePuede} className="px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-2xl uppercase tracking-widest">
                  Aplicar
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
