import { useCallback, useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBriefcase, faCalendarAlt, faFileContract, faIdCard, faLayerGroup } from "@fortawesome/free-solid-svg-icons";
import { LoadingSpinner } from "../../../../components/ui/LoadingSpinner";
import { contratosPorVencerAPI, type ContratoPorVencer } from "../../../../api/contratosPorVencer";
import { SugerenciaEscalera } from "../../../../components/contratos/SugerenciaEscalera";
import { UserRegistrationModal } from "./UserRegistrationModal";
import { sweetAlert } from "../utils/sweetAlert";

/**
 * APROBACIONES › VENCIMIENTOS (17/12/2026, pedido del usuario).
 *
 * Las renovaciones que pidieron los supervisores (áreas/turnos) y esperan al coordinador del proyecto. «Completar y
 * enviar» abre el formulario de la renovación ya cargado —el mismo de Vencimientos—: el coordinador lo corrige y lo
 * manda, y la solicitud guarda quién la pidió y quién la mandó (lo ve el admin). «Rechazar» pide el motivo y devuelve
 * el contrato a la lista de Vencimientos, marcado. Las reglas están en el server (`routes/contratosPorVencer.ts`).
 *
 * «NO RENOVAR» (18/12/2026): el supervisor también puede sugerir que el contrato termine. Acá se acepta («Dejar
 * vencer», sin volver a calificar: ya calificó el supervisor) o se rechaza. Los dos pedidos traen el comentario
 * opcional del supervisor.
 */
const fechaCorta = (f: string) => {
  const [y, m, d] = String(f || "").slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y.slice(2)}` : f || "—";
};
const textoVence = (dias: number) => (dias < -1 ? `Venció hace ${-dias} días` : dias === -1 ? "Venció ayer" : dias === 0 ? "Vence hoy" : dias === 1 ? "Vence mañana" : `Vence en ${dias} días`);

export function PedidosDeRenovacion({ coincide, onCambio }: { coincide: (nombre: string) => boolean; onCambio: () => void }) {
  const [pedidos, setPedidos] = useState<ContratoPorVencer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [procesando, setProcesando] = useState<string | null>(null);
  const [renovacion, setRenovacion] = useState<{ plantilla: any; userProjectId: string; fechaBajaContrato: string; indiceContrato: number } | null>(null);

  const cargar = useCallback(() => {
    contratosPorVencerAPI
      .pedidos()
      .then((l) => {
        setPedidos(l);
        setError(null);
      })
      .catch((e) => setError(e?.response?.data?.error || "No se pudieron cargar los pedidos de renovación."));
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const claveDe = (c: ContratoPorVencer) => `${c.userProjectId}::${c.fechaBaja}::${c.indice}`;

  const aceptarNoRenovar = async (c: ContratoPorVencer) => {
    const r = await sweetAlert.confirm("No renovar", `El contrato de ${c.nombre} en ${c.proyectoNombre} termina el ${fechaCorta(c.fechaBaja)} y sale de Renovaciones.`, "Dejar vencer", "Volver");
    if (!r.isConfirmed) return;
    setProcesando(claveDe(c));
    try {
      await contratosPorVencerAPI.aceptarNoRenovar(c);
      setPedidos((prev) => (prev || []).filter((x) => claveDe(x) !== claveDe(c)));
      onCambio();
    } catch (e: any) {
      sweetAlert.error("No se pudo guardar", e?.response?.data?.error || "Probá de nuevo en un momento.");
    } finally {
      setProcesando(null);
    }
  };

  const rechazar = async (c: ContratoPorVencer) => {
    const noRenovar = c.renovacionPedida?.pedido === "no_renovar";
    const r = await sweetAlert.motivo(noRenovar ? "Rechazar no renovar" : "Rechazar la renovación", `${c.nombre} · ${c.proyectoNombre}. El contrato vuelve a Renovaciones y ${c.renovacionPedida?.porNombre || "el supervisor"} ve el motivo.`, { placeholder: noRenovar ? "Por qué conviene renovarlo…" : "Por qué no se renueva…", confirmText: "Rechazar" });
    if (!r.isConfirmed) return;
    setProcesando(claveDe(c));
    try {
      await contratosPorVencerAPI.rechazarPedido(c, String(r.value || ""));
      setPedidos((prev) => (prev || []).filter((x) => claveDe(x) !== claveDe(c)));
      onCambio();
    } catch (e: any) {
      sweetAlert.error("No se pudo rechazar", e?.response?.data?.error || "Probá de nuevo en un momento.");
    } finally {
      setProcesando(null);
    }
  };

  if (error) return <p className="rounded-xl border p-3 text-center text-sm text-red-600 dark:border-slate-700 dark:text-red-400">{error}</p>;
  if (pedidos === null) return <LoadingSpinner message="Cargando datos..." />;
  const visibles = pedidos.filter((c) => coincide(c.nombre));
  if (pedidos.length === 0)
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border bg-slate-50 p-10 text-center dark:border-slate-700 dark:bg-slate-800/50">
        <FontAwesomeIcon icon={faFileContract} className="mb-3 h-10 w-10 text-slate-300" />
        <p className="text-sm text-slate-500 dark:text-slate-400">No hay renovaciones pedidas para aprobar.</p>
      </div>
    );

  return (
    <>
      {visibles.length === 0 && <p className="rounded-xl border p-6 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">Nadie con ese nombre en esta lista.</p>}
      {visibles.map((c) => {
        const clave = claveDe(c);
        const urgente = c.urgente ?? c.diasRestantes <= 2;
        const noRenovar = c.renovacionPedida?.pedido === "no_renovar";
        return (
          <div key={clave} className="rounded-xl border bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900/70">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h4 className="truncate font-bold text-slate-900 dark:text-slate-100">{c.nombre}</h4>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{c.clienteNombre ? `${c.clienteNombre} | ${c.proyectoNombre}` : c.proyectoNombre}</p>
              </div>
              <span className={`shrink-0 whitespace-nowrap rounded px-2 py-0.5 text-[10px] font-bold uppercase ${urgente ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"}`}>{textoVence(c.diasRestantes)}</span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <div className="flex min-w-0 items-center gap-1.5">
                <FontAwesomeIcon icon={faLayerGroup} className="h-3 w-3 text-primary opacity-70" />
                <span className="truncate">{[c.areaNombre, c.turnoNombre].filter(Boolean).join(" · ") || "Sin área"}</span>
              </div>
              <div className="flex min-w-0 items-center gap-1.5">
                <FontAwesomeIcon icon={faIdCard} className="h-3 w-3 text-primary opacity-70" />
                <span className="truncate">{c.rolFrame || "Sin rol"}</span>
              </div>
              <div className="flex min-w-0 items-center gap-1.5">
                <FontAwesomeIcon icon={faBriefcase} className="h-3 w-3 text-primary opacity-70" />
                <span className="truncate">{c.contrato || "Sin contrato"}</span>
              </div>
              <div className="flex min-w-0 items-center gap-1.5">
                <FontAwesomeIcon icon={faCalendarAlt} className="h-3 w-3 text-primary opacity-70" />
                <span className="truncate">
                  {fechaCorta(c.fechaAlta)} → {fechaCorta(c.fechaBaja)}
                </span>
              </div>
            </div>

            <p className={`mt-2 rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${noRenovar ? "bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400" : "bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400"}`}>
              {noRenovar ? `${c.renovacionPedida?.porNombre || "El supervisor"} sugiere no renovar` : `Pedida por ${c.renovacionPedida?.porNombre || "el supervisor"}`}
              {c.renovacionPedida?.el ? ` el ${fechaCorta(c.renovacionPedida.el)}` : ""}
              {c.renovacionPedida?.comentario && <span className="mt-0.5 block font-normal italic">«{c.renovacionPedida.comentario}»</span>}
            </p>
            {c.sugerencia && !noRenovar && <SugerenciaEscalera s={c.sugerencia} className="mt-3" />}

            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => void rechazar(c)} disabled={procesando === clave} className="rounded-lg border border-red-200 py-2 text-xs font-bold text-red-600 active:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-400 dark:active:bg-red-950/30">
                {procesando === clave ? "Guardando..." : "Rechazar"}
              </button>
              {noRenovar ? (
                <button type="button" onClick={() => void aceptarNoRenovar(c)} disabled={procesando === clave} className="rounded-lg bg-red-600 py-2 text-xs font-bold text-white active:bg-red-700 disabled:opacity-50">
                  Dejar vencer
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setRenovacion({ plantilla: c.plantilla, userProjectId: c.userProjectId, fechaBajaContrato: c.fechaBaja, indiceContrato: c.indice })}
                  disabled={procesando === clave}
                  className="rounded-lg bg-emerald-600 py-2 text-xs font-bold text-white active:bg-emerald-700 disabled:opacity-50"
                >
                  Completar y enviar
                </button>
              )}
            </div>
          </div>
        );
      })}

      <UserRegistrationModal
        isOpen={!!renovacion}
        onClose={() => setRenovacion(null)}
        editingUser={null}
        renovacion={renovacion}
        onSuccess={() => {
          setRenovacion(null);
          cargar();
          onCambio();
        }}
      />
    </>
  );
}
