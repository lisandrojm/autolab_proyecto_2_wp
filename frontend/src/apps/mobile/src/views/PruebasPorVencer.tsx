import { useCallback, useEffect, useState } from "react";
import { faHourglassHalf } from "@fortawesome/free-solid-svg-icons";
import { pruebasPorVencerAPI, type ListaDePruebas, type PruebaPorVencer, type TareaDeBaja } from "../../../../api/pruebasPorVencer";
import { LoadingSpinner } from "../../../../components/ui/LoadingSpinner";
import SectionHeader from "../components/SectionHeader";
import { Modal } from "../components/Modal";
import { useRefrescoEnFoco } from "../hooks/useRefrescoEnFoco";
import { sweetAlert } from "../utils/sweetAlert";
import { ViewType } from "../types";

/*
  PRUEBAS POR VENCER (29/11/2026, pedido del usuario). Los contratos «a prueba» cuyo período de prueba termina:
    · Por vencer (las urgentes en rojo): «Sigue» (no cambia nada, sale de la lista) o «No sigue» (con comentario).
      «No sigue» NO da de baja nada: abre una tarea para los Admin con la fecha límite.
    · Superadas sin evaluación: pasó el último día y nadie decidió. Se pueden decidir igual (tarde).
    · Tareas de baja (sólo Admin): notificar a la persona y hacer la baja en ARCA antes del límite. La cierra el primer
      Admin que la marca hecha; queda quién y cuándo.
  Qué entra y quién ve qué lo decide el server (`services/pruebasPorVencer.ts`).
*/
const dma = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
const INFO =
  "Los contratos «a prueba» cuyo período de prueba termina. Hasta el último día se puede extinguir sin causa ni indemnización; después sigue por tiempo indeterminado. «Sigue» no cambia nada. «No sigue» no da de baja: le crea a los Admin una tarea para notificar a la persona y hacer la baja en ARCA antes de ese día.";

const textoFalta = (d: number) => (d < -1 ? `Terminó hace ${-d} días` : d === -1 ? "Terminó ayer" : d === 0 ? "Termina hoy" : d === 1 ? "Termina mañana" : `Termina en ${d} días`);

/** «No sigue»: pide el comentario (obligatorio), que es lo que lee el admin que hace la baja. */
function ModalNoSigue({ p, onCerrar, onListo }: { p: PruebaPorVencer | null; onCerrar: () => void; onListo: () => void }) {
  const [comentario, setComentario] = useState("");
  const [guardando, setGuardando] = useState(false);
  useEffect(() => setComentario(""), [p]);
  if (!p) return null;
  const confirmar = async () => {
    setGuardando(true);
    try {
      await pruebasPorVencerAPI.decidir(p, "no_sigue", comentario.trim());
      sweetAlert.success("Listo", "Se les avisó a los Admin: tienen que notificarle y hacer la baja en ARCA antes del " + dma(p.finPrueba) + ".");
      onListo();
    } catch (e: any) {
      sweetAlert.error("Error", e?.response?.data?.error || "No se pudo guardar.");
    } finally {
      setGuardando(false);
    }
  };
  return (
    <Modal
      isOpen
      onClose={onCerrar}
      title="No sigue"
      subtitle={`${p.nombre} · prueba hasta el ${dma(p.finPrueba)}`}
      size="sm"
      footer={
        <div className="grid w-full grid-cols-2 gap-2">
          <button type="button" onClick={onCerrar} className="rounded-lg border border-slate-200 py-2 text-sm font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300">
            Cancelar
          </button>
          <button type="button" disabled={!comentario.trim() || guardando} onClick={() => void confirmar()} className="rounded-lg bg-red-600 py-2 text-sm font-bold text-white disabled:opacity-50">
            {guardando ? "Guardando..." : "No sigue"}
          </button>
        </div>
      }
    >
      <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">No da de baja nada: les crea a los Admin una tarea para notificar a la persona y hacer la baja en ARCA antes del {dma(p.finPrueba)}.</p>
      <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">Comentario (obligatorio)</label>
      <textarea value={comentario} onChange={(e) => setComentario(e.target.value)} rows={4} autoFocus className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" placeholder="Por qué no sigue" />
    </Modal>
  );
}

/** Una prueba por decidir: la persona, el proyecto, hasta cuándo, y «Sigue» / «No sigue». */
function TarjetaPrueba({ p, procesando, onSigue, onNoSigue }: { p: PruebaPorVencer; procesando: boolean; onSigue: () => void; onNoSigue: () => void }) {
  const rojo = p.estado === "urgente" || p.estado === "superada_sin_evaluacion";
  return (
    <div className="rounded-xl border bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900/70">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="truncate font-bold text-slate-900 dark:text-slate-100">{p.nombre}</h4>
          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{p.clienteNombre ? `${p.clienteNombre} | ${p.proyectoNombre}` : p.proyectoNombre}</p>
        </div>
        <span className={`shrink-0 whitespace-nowrap rounded px-2 py-0.5 text-[10px] font-bold uppercase ${rojo ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"}`}>
          {p.estado === "superada_sin_evaluacion" ? "Superada sin evaluación" : `Termina la prueba · ${textoFalta(p.diasRestantes).replace("Termina ", "")}`}
        </span>
      </div>
      <p className="mt-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
        {[p.contrato, p.empresa].filter(Boolean).join(" · ")}
        {p.contrato || p.empresa ? " · " : ""}Alta {dma(p.fechaAlta)} · prueba hasta el {dma(p.finPrueba)}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={onNoSigue} disabled={procesando} className="rounded-lg border border-red-200 py-2 text-xs font-bold text-red-600 active:bg-red-50 disabled:opacity-50 dark:border-red-900/60 dark:text-red-400">
          No sigue
        </button>
        <button type="button" onClick={onSigue} disabled={procesando} className="rounded-lg bg-emerald-600 py-2 text-xs font-bold text-white active:bg-emerald-700 disabled:opacity-50">
          {procesando ? "Guardando..." : "Sigue"}
        </button>
      </div>
    </div>
  );
}

/** La tarea de baja (Admin): qué hay que hacer, hasta cuándo, quién decidió y por qué; «Marcar como hecha». */
function TarjetaTarea({ t, procesando, onHecha }: { t: TareaDeBaja; procesando: boolean; onHecha: () => void }) {
  const abierta = t.estado === "abierta";
  return (
    <div className={`rounded-xl border bg-white p-4 shadow-sm dark:bg-slate-900/70 ${abierta ? "dark:border-slate-700" : "opacity-70 dark:border-slate-800"}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="truncate font-bold text-slate-900 dark:text-slate-100">Baja de {t.nombre}</h4>
          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{t.proyectoNombre}</p>
        </div>
        {abierta ? (
          <span className={`shrink-0 whitespace-nowrap rounded px-2 py-0.5 text-[10px] font-bold uppercase ${t.atrasada ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"}`}>{t.atrasada ? `Atrasada · era el ${dma(t.limite)}` : `Antes del ${dma(t.limite)}`}</span>
        ) : (
          <span className="shrink-0 whitespace-nowrap rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">Hecha</span>
        )}
      </div>
      <p className="mt-2 text-xs text-slate-700 dark:text-slate-300">Notificar a la persona y hacer la baja en ARCA antes del {dma(t.limite)}.</p>
      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
        «{t.comentario}» — {t.decididoPorNombre}, {dma(t.decididoEl.slice(0, 10))}
      </p>
      {!abierta && t.cerradaPorNombre && (
        <p className="mt-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
          Hecha por {t.cerradaPorNombre}
          {t.cerradaEl ? ` el ${dma(t.cerradaEl.slice(0, 10))}` : ""}.
        </p>
      )}
      <div className={`mt-3 grid gap-2 ${abierta ? "grid-cols-2" : "grid-cols-1"}`}>
        <button type="button" onClick={() => window.location.assign(`/projects/${t.projectId}/team`)} className="rounded-lg border border-slate-200 py-2 text-xs font-bold text-slate-600 active:bg-slate-50 dark:border-slate-700 dark:text-slate-300">
          Abrir Gestionar Equipo
        </button>
        {abierta && (
          <button type="button" onClick={onHecha} disabled={procesando} className="rounded-lg bg-emerald-600 py-2 text-xs font-bold text-white active:bg-emerald-700 disabled:opacity-50">
            {procesando ? "Guardando..." : "Marcar como hecha"}
          </button>
        )}
      </div>
    </div>
  );
}

/** Las acciones sobre una lista: decidir y cerrar tareas, y volver a pedirla. */
function usePruebas() {
  const [lista, setLista] = useState<ListaDePruebas | null>(null);
  const [error, setError] = useState(false);
  const [procesando, setProcesando] = useState<string | null>(null);
  const [noSigue, setNoSigue] = useState<PruebaPorVencer | null>(null);
  const cargar = useCallback(() => {
    setError(false);
    pruebasPorVencerAPI
      .listar()
      .then(setLista)
      .catch(() => setError(true));
  }, []);
  useEffect(() => cargar(), [cargar]);
  useRefrescoEnFoco(cargar);
  const sigue = async (p: PruebaPorVencer) => {
    setProcesando(`${p.userProjectId}:${p.indice}`);
    try {
      await pruebasPorVencerAPI.decidir(p, "sigue");
      sweetAlert.success("Listo", "Sigue por tiempo indeterminado.");
      cargar();
    } catch (e: any) {
      sweetAlert.error("Error", e?.response?.data?.error || "No se pudo guardar.");
    } finally {
      setProcesando(null);
    }
  };
  const hecha = async (t: TareaDeBaja) => {
    setProcesando(t.id);
    try {
      await pruebasPorVencerAPI.tareaHecha(t.id);
      cargar();
    } catch (e: any) {
      // Otro Admin la cerró antes: el server dice quién y cuándo.
      sweetAlert.error("No se pudo", e?.response?.data?.error || "No se pudo guardar.");
      cargar();
    } finally {
      setProcesando(null);
    }
  };
  const tarjeta = (p: PruebaPorVencer) => <TarjetaPrueba key={`${p.userProjectId}:${p.indice}`} p={p} procesando={procesando === `${p.userProjectId}:${p.indice}`} onSigue={() => void sigue(p)} onNoSigue={() => setNoSigue(p)} />;
  const modal = (
    <ModalNoSigue
      p={noSigue}
      onCerrar={() => setNoSigue(null)}
      onListo={() => {
        setNoSigue(null);
        cargar();
      }}
    />
  );
  return { lista, error, cargar, tarjeta, modal, hecha, procesando };
}

/**
 * LA SECCIÓN «TERMINA LA PRUEBA» DENTRO DE «POR VENCER» (Contratación): las mismas pruebas por vencer, arriba de los
 * vencimientos, con las mismas acciones. Con el módulo apagado (o nada por vencer) no se dibuja.
 */
export function PruebasQueTerminan() {
  const { lista, tarjeta, modal } = usePruebas();
  if (!lista?.activo || lista.porVencer.length === 0) return null;
  return (
    <div className="mb-4 space-y-3">
      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Termina la prueba</p>
      {lista.porVencer.map(tarjeta)}
      {modal}
    </div>
  );
}

export default function PruebasPorVencer({ onNavigate }: { onNavigate: (v: ViewType) => void }) {
  const { lista, error, cargar, tarjeta, modal, hecha, procesando } = usePruebas();
  const abiertas = (lista?.tareas || []).filter((t) => t.estado === "abierta");
  const cerradas = (lista?.tareas || []).filter((t) => t.estado === "hecha");
  const titulo = (t: string, n?: number) => (
    <p className="mt-5 mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
      {t}
      {n !== undefined ? ` (${n})` : ""}
    </p>
  );
  return (
    <div className="flex-1 pb-24">
      <SectionHeader icon={faHourglassHalf} titulo="Pruebas por vencer" onBack={() => onNavigate("home")} info={INFO} />
      <div className="px-4 pt-2">
        {!lista && !error && (
          <div className="flex justify-center py-10">
            <LoadingSpinner />
          </div>
        )}
        {error && (
          <div className="rounded-xl border bg-white p-4 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-400">
            No se pudieron cargar las pruebas.{" "}
            <button type="button" onClick={cargar} className="font-bold text-blue-500">
              Reintentar
            </button>
          </div>
        )}
        {lista && !lista.activo && <p className="py-10 text-center text-sm text-slate-500">«Pruebas por vencer» está apagado.</p>}
        {lista?.activo && (
          <>
            {lista.esAdmin && (
              <>
                {titulo("Tareas de baja", abiertas.length)}
                <div className="space-y-3">
                  {abiertas.length === 0 && <p className="text-xs text-slate-500 dark:text-slate-400">No hay tareas de baja abiertas.</p>}
                  {abiertas.map((t) => (
                    <TarjetaTarea key={t.id} t={t} procesando={procesando === t.id} onHecha={() => void hecha(t)} />
                  ))}
                </div>
              </>
            )}
            {titulo("Por vencer", lista.porVencer.length)}
            <div className="space-y-3">
              {lista.porVencer.length === 0 && <p className="text-xs text-slate-500 dark:text-slate-400">Ninguna prueba termina en los próximos {lista.avisoPruebaDias} días.</p>}
              {lista.porVencer.map(tarjeta)}
            </div>
            {lista.sinEvaluacion.length > 0 && (
              <>
                {titulo("Superadas sin evaluación", lista.sinEvaluacion.length)}
                <p className="mb-2 text-[11px] text-slate-500 dark:text-slate-400">Pasó el último día de la prueba y nadie decidió: ya siguen por tiempo indeterminado. Se puede dejar registrado igual.</p>
                <div className="space-y-3">{lista.sinEvaluacion.map(tarjeta)}</div>
              </>
            )}
            {lista.esAdmin && cerradas.length > 0 && (
              <>
                {titulo("Tareas hechas (últimos 30 días)", cerradas.length)}
                <div className="space-y-3">
                  {cerradas.map((t) => (
                    <TarjetaTarea key={t.id} t={t} procesando={false} onHecha={() => undefined} />
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </div>
      {modal}
    </div>
  );
}
