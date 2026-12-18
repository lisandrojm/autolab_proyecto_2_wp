import { useCallback, useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCheck, faClock, faScaleBalanced, faXmark } from "@fortawesome/free-solid-svg-icons";
import { LoadingSpinner } from "../../../../components/ui/LoadingSpinner";
import { compensatoriosAPI, ETIQUETA_PASO, type PorValidar, type Solicitud } from "../../../../api/compensatorios";
import { ETIQUETA_TIPO } from "@compartido/compensatorios/reglas";
import { fechaDM, errorDe } from "../../../../components/compensatorios/comunes";
import { sweetAlert } from "../utils/sweetAlert";

/**
 * APROBACIONES DE COMPENSATORIOS EN LA APP (15/12/2026).
 * `parte = "pedidos"`: los pedidos que esperan MI aprobación (Colaborador → Supervisor → Coordinador →
 * administrador, que da la final desde el panel). `parte = "validar"`: los días que generaron los partes de mi gente
 * (feriado o franco trabajado) y esperan que alguien confirme que se trabajó.
 * La regla de quién resuelve qué está en el server: acá se muestra `puedoResolver` y la bandeja.
 */

const botonRechazar =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-100 py-2 text-xs font-bold text-red-700 active:bg-red-200 disabled:opacity-50 dark:border-red-900/60 dark:bg-red-900/30 dark:text-red-400";
const botonAprobar =
  "col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg border border-green-200 bg-green-100 py-2 text-xs font-bold text-green-700 active:bg-green-200 disabled:opacity-50 dark:border-green-900/60 dark:bg-green-900/30 dark:text-green-400";

const Vacio = ({ texto }: { texto: string }) => (
  <div className="flex flex-col items-center justify-center rounded-xl border bg-slate-50 p-10 text-center dark:bg-slate-800/50">
    <FontAwesomeIcon icon={faScaleBalanced} className="mb-3 h-10 w-10 text-slate-300" />
    <p className="text-sm text-slate-500 dark:text-slate-400">{texto}</p>
  </div>
);

export function PedidosDeCompensatorios({ coincide, onCambio }: { coincide: (nombre: string) => boolean; onCambio?: () => void }) {
  const [lista, setLista] = useState<Solicitud[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [procesando, setProcesando] = useState<string | null>(null);

  const cargar = useCallback(() => {
    compensatoriosAPI
      .solicitudes({ estado: "pending", jerarquia: true })
      .then((s) => {
        setLista(s.filter((x) => x.puedoResolver));
        setError(null);
      })
      .catch((e) => setError(errorDe(e)));
  }, []);
  useEffect(() => cargar(), [cargar]);

  const terminar = (id: string) => {
    setLista((l) => (l ? l.filter((x) => x._id !== id) : l));
    onCambio?.();
  };

  const aprobar = async (s: Solicitud) => {
    const r = await sweetAlert.confirm(
      "¿Aprobar el compensatorio?",
      `${s.persona} · ${s.fechas.map((f) => fechaDM(f)).join(", ")}.${s.paso === "supervisor" ? " Después lo aprueba el coordinador y al final el administrador." : " Después lo aprueba el administrador."}`,
      "Aprobar",
    );
    if (!r.isConfirmed) return;
    setProcesando(s._id);
    try {
      await compensatoriosAPI.aprobar(s._id);
      terminar(s._id);
      sweetAlert.success("Aprobado");
    } catch (e) {
      sweetAlert.error("No se pudo aprobar", errorDe(e));
      cargar();
    } finally {
      setProcesando(null);
    }
  };

  const rechazar = async (s: Solicitud) => {
    const r = await sweetAlert.motivo("¿Rechazar el compensatorio?", `Contale a ${s.persona} por qué no se aprueba.`, { confirmText: "Rechazar", mensajeVacio: "Escribí el motivo del rechazo." });
    if (!r.isConfirmed) return;
    setProcesando(s._id);
    try {
      await compensatoriosAPI.rechazar(s._id, String(r.value || "").trim());
      terminar(s._id);
      sweetAlert.success("Rechazado", `Le avisamos a ${s.persona}.`);
    } catch (e) {
      sweetAlert.error("No se pudo rechazar", errorDe(e));
      cargar();
    } finally {
      setProcesando(null);
    }
  };

  if (error) return <p className="rounded-xl border p-6 text-center text-sm text-red-600 dark:border-slate-700">{error}</p>;
  if (!lista) return <LoadingSpinner message="Cargando datos..." />;
  const visibles = lista.filter((s) => coincide(s.persona));
  if (!visibles.length) return <Vacio texto="No hay compensatorios esperando tu aprobación" />;
  return (
    <div className="space-y-3">
      {visibles.map((s) => (
        <div key={s._id} className="rounded-xl border bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900/70">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h4 className="truncate font-bold text-slate-900 dark:text-slate-100">{s.persona}</h4>
              <p className="truncate text-[11px] text-slate-500">
                {s.numero} · {s.proyecto || "Sin proyecto"}
              </p>
            </div>
            <span className="shrink-0 rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
              {s.cantidadDias} {s.cantidadDias === 1 ? "día" : "días"}
            </span>
          </div>
          <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">{s.fechas.map((f) => fechaDM(f)).join(", ")}</p>
          {s.paso && <p className="text-[11px] text-slate-400">Aprobás como {ETIQUETA_PASO[s.paso]}</p>}
          {s.comentario && <p className="mt-1 text-[11px] italic text-slate-500">«{s.comentario}»</p>}
          {s.avisos?.map((a) => (
            <p key={a} className="mt-1 text-[11px] text-amber-600">
              {a}
            </p>
          ))}
          <div className="mt-3 grid grid-cols-3 gap-2">
            <button type="button" onClick={() => rechazar(s)} disabled={procesando === s._id} className={botonRechazar}>
              <FontAwesomeIcon icon={faXmark} /> Rechazar
            </button>
            <button type="button" onClick={() => aprobar(s)} disabled={procesando === s._id} className={botonAprobar}>
              <FontAwesomeIcon icon={procesando === s._id ? faClock : faCheck} /> {procesando === s._id ? "Guardando..." : "Aprobar"}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

export function DiasPorValidar({ coincide, onCambio }: { coincide: (nombre: string) => boolean; onCambio?: () => void }) {
  const [lista, setLista] = useState<PorValidar[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [procesando, setProcesando] = useState<string | null>(null);

  const cargar = useCallback(() => {
    compensatoriosAPI
      .porValidar()
      .then((l) => {
        setLista(l);
        setError(null);
      })
      .catch((e) => setError(errorDe(e)));
  }, []);
  useEffect(() => cargar(), [cargar]);

  const resolver = async (m: PorValidar, accion: "confirmar" | "rechazar") => {
    let motivo: string | undefined;
    if (accion === "rechazar") {
      const r = await sweetAlert.motivo("¿No corresponde el día?", `${m.persona} · ${fechaDM(m.fechaOrigen)}. Contá por qué.`, { confirmText: "Rechazar", mensajeVacio: "Escribí el motivo." });
      if (!r.isConfirmed) return;
      motivo = String(r.value || "").trim();
    }
    setProcesando(m._id);
    try {
      const { saltados } = await compensatoriosAPI.validar([m._id], accion, motivo);
      if (saltados.length) sweetAlert.error("No se pudo", saltados.join("\n"));
      else {
        setLista((l) => (l ? l.filter((x) => x._id !== m._id) : l));
        onCambio?.();
        sweetAlert.success(accion === "confirmar" ? "Día confirmado" : "Día rechazado");
      }
    } catch (e) {
      sweetAlert.error("No se pudo", errorDe(e));
      cargar();
    } finally {
      setProcesando(null);
    }
  };

  if (error) return <p className="rounded-xl border p-6 text-center text-sm text-red-600 dark:border-slate-700">{error}</p>;
  if (!lista) return <LoadingSpinner message="Cargando datos..." />;
  const visibles = lista.filter((m) => coincide(m.persona));
  if (!visibles.length) return <Vacio texto="No hay días por validar" />;
  return (
    <div className="space-y-3">
      {visibles.map((m) => (
        <div key={m._id} className="rounded-xl border bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900/70">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h4 className="truncate font-bold text-slate-900 dark:text-slate-100">{m.persona}</h4>
              <p className="truncate text-[11px] text-slate-500">
                {m.novedad ? `Parte ${m.novedad}` : "Carga manual"} · {m.proyecto || "Sin proyecto"}
              </p>
            </div>
            <span className="shrink-0 rounded bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">+{m.cantidad}</span>
          </div>
          <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">
            {fechaDM(m.fechaOrigen)} · {m.feriado ? `${m.feriado.nombre} (${m.feriado.tipo})` : ETIQUETA_TIPO[m.tipo] || m.tipo}
          </p>
          {m.vencimiento && <p className="text-[11px] text-slate-400">Vence el {fechaDM(m.vencimiento)}</p>}
          {m.aRevisar && <p className="mt-1 text-[11px] text-amber-600">{m.aRevisar}</p>}
          <div className="mt-3 grid grid-cols-3 gap-2">
            <button type="button" onClick={() => resolver(m, "rechazar")} disabled={procesando === m._id} className={botonRechazar}>
              <FontAwesomeIcon icon={faXmark} /> Rechazar
            </button>
            <button type="button" onClick={() => resolver(m, "confirmar")} disabled={procesando === m._id} className={botonAprobar}>
              <FontAwesomeIcon icon={procesando === m._id ? faClock : faCheck} /> {procesando === m._id ? "Guardando..." : "Confirmar"}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
