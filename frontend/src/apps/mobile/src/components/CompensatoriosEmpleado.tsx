import type React from "react";
import { useCallback, useEffect, useState } from "react";
import Swal from "sweetalert2";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCalendarDay, faScaleBalanced, faPlus, faTimes } from "@fortawesome/free-solid-svg-icons";
import { format, addDays } from "date-fns";
import { LoadingSpinner } from "../../../../components/ui/LoadingSpinner";
import { CustomMultiDatePicker } from "./CustomMultiDatePicker";
import { sweetAlert } from "../utils/sweetAlert";
import { compensatoriosAPI, ETIQUETA_ESTADO_SOLICITUD, ETIQUETA_PASO, type BancoDePersona, type Revision, type Solicitud } from "../../../../api/compensatorios";
import { StatusBadge } from "../../../../components/ui/StatusBadge";
import type { StatusType } from "../../../../config/statusConfig";
import { BADGE_DE_BASE, etapaDeFirma } from "@compartido/firmaDocumentos";
import { fechaDM, errorDe } from "../../../../components/compensatorios/comunes";

/**
 * COMPENSATORIOS DE LA PERSONA EN LA APP (15/12/2026), dentro de «Mis Vacaciones».
 * Saldo, próximo vencimiento, pedir días (con la revisión del server antes de mandar) y sus pedidos,
 * con cancelar mientras se pueda. Las reglas las valida el server (`/solicitudes/revisar`); acá sólo se muestran.
 */

const COLOR_ESTADO: Record<Solicitud["estado"], string> = {
  pending: "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  approved: "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
  rejected: "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300",
  cancelled: "bg-gray-100 text-gray-500 dark:bg-gray-700/40 dark:text-gray-400",
};

const badgeDeFirma = (s: Solicitud): StatusType | null => {
  const base = etapaDeFirma({ requiere: s.requiresSignature, status: s.estado, signatureStatus: s.signatureStatus, enCircuito: s.firmaEnCircuito });
  return base ? (BADGE_DE_BASE[base] as StatusType) : null;
};

const FONDO_SEMAFORO: Record<string, string> = {
  rojo: "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300",
  amarillo: "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  verde: "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
  sin_saldo: "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
};

const escapar = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/*
  SE PIDE ACÁ, COMO LAS VACACIONES (18/12/2026, pedido del usuario: «los sacaría de pedidos y les daría un tratamiento
  especial como son las vacaciones»). Lo pedido queda pendiente y reservado hasta que lo apruebe la administración.
*/
export default function CompensatoriosEmpleado({
  sinModulo = null,
  sinTitulo = false,
}: {
  /** Lo que se muestra si el tenant no usa el banco (en la pantalla propia, para no dejarla en blanco). */
  sinModulo?: React.ReactNode;
  /** En su pantalla propia el título ya está en el encabezado: no se repite (17/12/2026). */
  sinTitulo?: boolean;
} = {}) {
  const [banco, setBanco] = useState<BancoDePersona | null>(null);
  const [solicitudes, setSolicitudes] = useState<Solicitud[]>([]);
  const [cargando, setCargando] = useState(true);
  const [pidiendo, setPidiendo] = useState(false);
  const [fechas, setFechas] = useState<string[]>([]);
  const [revision, setRevision] = useState<Revision | null>(null);
  const [enviando, setEnviando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const [b, s] = await Promise.all([compensatoriosAPI.miBanco(), compensatoriosAPI.solicitudes({ mias: true })]);
      setBanco(b);
      setSolicitudes(s);
    } catch {
      // Sin el módulo o sin permiso: la sección no se muestra.
      setBanco(null);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  // Cada cambio de días se revisa en el server: avisos (compañeros) y errores (anticipación, saldo, superposición).
  useEffect(() => {
    if (!fechas.length) {
      setRevision(null);
      return;
    }
    let vigente = true;
    compensatoriosAPI
      .revisar(fechas)
      .then((r) => vigente && setRevision(r))
      .catch((e) => vigente && setRevision({ errores: [errorDe(e)], avisos: [], fechas }));
    return () => {
      vigente = false;
    };
  }, [fechas]);

  if (cargando) return <LoadingSpinner message="Cargando datos..." />;
  if (!banco) return <>{sinModulo}</>;

  const { resumen, config, pendientes, disponibles } = banco;
  const vencimientos: { vencimiento: string; cantidad?: number }[] = resumen.porVencer.length > 0 ? resumen.porVencer : resumen.proximoVencimiento ? [{ vencimiento: resumen.proximoVencimiento }] : [];
  const minimo = format(addDays(new Date(), config.avisoMinimoDias), "yyyy-MM-dd");

  const enviar = async () => {
    if (!fechas.length || revision?.errores.length) return;
    const avisos = revision?.avisos ?? [];
    const r = await Swal.fire({
      title: `Pedir ${fechas.length} ${fechas.length === 1 ? "día" : "días"}`,
      html:
        `<p>${fechas.map((f) => fechaDM(f)).join(", ")}</p>` +
        (avisos.length ? `<ul style="text-align:left;margin-top:8px;color:#b45309;font-size:13px">${avisos.map((a) => `<li>• ${escapar(a)}</li>`).join("")}</ul>` : ""),
      input: "text",
      inputPlaceholder: "Comentario (opcional)",
      showCancelButton: true,
      confirmButtonText: "Pedir",
      cancelButtonText: "Volver",
      confirmButtonColor: "#10b981",
      reverseButtons: true,
      customClass: { popup: "mobile-swal-popup", title: "mobile-swal-title" },
    });
    if (!r.isConfirmed) return;
    setEnviando(true);
    try {
      await compensatoriosAPI.solicitar(fechas, (r.value as string) || undefined);
      sweetAlert.success("Pedido enviado", "Queda pendiente hasta que lo apruebe la administración.");
      setFechas([]);
      setPidiendo(false);
      await cargar();
    } catch (e) {
      sweetAlert.error("No se pudo pedir", errorDe(e));
    } finally {
      setEnviando(false);
    }
  };

  const cancelar = async (s: Solicitud) => {
    const r = await Swal.fire({
      title: "¿Cancelar el pedido?",
      text: `${s.numero}: ${s.fechas.map((f) => fechaDM(f)).join(", ")}`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Sí, cancelar",
      cancelButtonText: "No",
      confirmButtonColor: "#ef4444",
      reverseButtons: true,
      customClass: { popup: "mobile-swal-popup", title: "mobile-swal-title" },
    });
    if (!r.isConfirmed) return;
    try {
      await compensatoriosAPI.cancelar(s._id);
      sweetAlert.success("Pedido cancelado");
      await cargar();
    } catch (e) {
      sweetAlert.error("No se pudo cancelar", errorDe(e));
    }
  };

  // Lo que el server deja cancelar a la persona: pendiente siempre; aprobado hasta N días antes del primero.
  const sePuedeCancelar = (s: Solicitud) => {
    if (s.estado === "pending") return true;
    if (s.estado !== "approved") return false;
    const primero = [...s.fechas].sort()[0]?.slice(0, 10);
    return !!primero && primero >= format(addDays(new Date(), config.cancelacionHastaDiasAntes), "yyyy-MM-dd");
  };

  const info = () =>
    sweetAlert.alert(
      "Compensatorios",
      `Ganás días por trabajar un feriado o un franco: suman al saldo cuando tu supervisor confirma el parte. Cada día tiene su vencimiento y se usan primero los que vencen antes. Se piden con ${config.avisoMinimoDias} días de anticipación y hasta ${config.maximoContinuoDias} seguidos.\n\nLos días pedidos quedan pendientes y reservados. Pasan por tu supervisor y tu coordinador, y los aprueba la administración. Si se rechazan o los cancelás, vuelven.`,
      "info"
    );

  return (
    <div className="bg-white dark:bg-slate-900/70 rounded-xl p-4 border border-slate-200 dark:border-slate-700">
      {!sinTitulo && (
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-bold text-lg text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <FontAwesomeIcon icon={faScaleBalanced} className="w-4 h-4 text-blue-500" /> Compensatorios
        </h3>
        <button onClick={info} className="text-slate-400 p-1 text-sm" aria-label="Qué son los compensatorios">
          ⓘ
        </button>
      </div>
      )}

      <div className="flex items-baseline justify-around mb-3">
        <div className="text-center">
          <p className="text-xs text-slate-400 mb-1">Disponibles</p>
          <p className={`text-3xl font-extrabold ${disponibles < 0 ? "text-red-600" : "text-blue-500"}`}>{disponibles}</p>
        </div>
        <div className="text-center">
          <p className="text-xs text-slate-400 mb-1">Pendientes</p>
          <p className={`text-xl font-bold ${pendientes ? "text-amber-500" : "text-slate-600 dark:text-slate-300"}`}>{pendientes}</p>
        </div>
        <div className="text-center">
          <p className="text-xs text-slate-400 mb-1">Usados</p>
          <p className="text-xl font-bold text-slate-600 dark:text-slate-300">{resumen.usados}</p>
        </div>
      </div>

      {/*
        EL VENCIMIENTO (18/12/2026, pedido del usuario): sólo la fecha, en una etiqueta con el color del semáforo. Cuántos
        días son ya lo dice el número de arriba; la cantidad aparece únicamente si hay más de una fecha, que es cuando distingue.
      */}
      {vencimientos.length > 0 && (
        <div className="mb-4 flex flex-wrap justify-center gap-2">
          {vencimientos.map((v) => (
            <span key={v.vencimiento} className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium ${FONDO_SEMAFORO[resumen.semaforo] || FONDO_SEMAFORO.sin_saldo}`}>
              <FontAwesomeIcon icon={faCalendarDay} className="h-3.5 w-3.5" />
              <span>
                {vencimientos.length > 1 && v.cantidad != null ? `${v.cantidad} ${v.cantidad === 1 ? "vence" : "vencen"} el ` : "Vence el "}
                <b className="font-bold">{fechaDM(v.vencimiento)}</b>
              </span>
            </span>
          ))}
        </div>
      )}

      {!pidiendo ? (
        <button
          onClick={() => setPidiendo(true)}
          disabled={disponibles <= 0}
          className="w-full py-2.5 rounded-lg bg-blue-500 text-white font-semibold text-sm disabled:opacity-40 flex items-center justify-center gap-2"
        >
          <FontAwesomeIcon icon={faPlus} className="w-3.5 h-3.5" /> Solicitar compensatorio
        </button>
      ) : (
        <div className="space-y-3 border-t border-slate-100 dark:border-slate-700 pt-3">
          <CustomMultiDatePicker label="Días" value={fechas} onChange={(v) => setFechas((Array.isArray(v) ? v : [v]).filter(Boolean).sort())} minDate={minimo} remainingDays={disponibles} />
          {revision?.errores.map((e) => (
            <p key={e} className="text-xs text-red-600">
              {e}
            </p>
          ))}
          {revision?.avisos.map((a) => (
            <p key={a} className="text-xs text-amber-600">
              {a}
            </p>
          ))}
          <div className="flex gap-2">
            <button onClick={() => { setPidiendo(false); setFechas([]); }} className="flex-1 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-sm">
              Cancelar
            </button>
            <button onClick={enviar} disabled={!fechas.length || !!revision?.errores.length || enviando} className="flex-1 py-2 rounded-lg bg-emerald-500 text-white font-semibold text-sm disabled:opacity-40">
              {enviando ? "Enviando..." : "Pedir"}
            </button>
          </div>
        </div>
      )}

      {solicitudes.length > 0 && (
        <div className="mt-4 space-y-2">
          <h4 className="text-sm font-semibold uppercase text-slate-700 dark:text-slate-200">Mis solicitudes</h4>
          {solicitudes.map((s) => (
            <div key={s._id} className="border border-slate-200 dark:border-slate-700 rounded-lg p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 text-[12px] text-gray-400 bg-blue-50 dark:bg-gray-600/20 rounded">{s.numero}</span>
                  <span className={`px-2 py-0.5 text-[12px] rounded font-medium ${COLOR_ESTADO[s.estado]}`}>{ETIQUETA_ESTADO_SOLICITUD[s.estado]}</span>
                  {s.estado === "pending" && s.paso && <span className="text-[11px] text-slate-400">espera al {ETIQUETA_PASO[s.paso]}</span>}
                </div>
                {sePuedeCancelar(s) && (
                  <button onClick={() => cancelar(s)} className="text-slate-400 hover:text-red-500 p-1" aria-label="Cancelar pedido">
                    <FontAwesomeIcon icon={faTimes} className="w-4 h-4" />
                  </button>
                )}
              </div>
              <p className="text-sm mt-1.5 text-slate-700 dark:text-slate-300">
                {s.fechas.map((f) => fechaDM(f)).join(", ")} · {s.cantidadDias} {s.cantidadDias === 1 ? "día" : "días"}
              </p>
              {/* La firma del documento, con los mismos badges que Vacaciones; mientras espera aprobación no se muestra. */}
              {s.estado === "approved" && s.requiresSignature && (
                <div className="mt-1.5">
                  <StatusBadge type={badgeDeFirma(s)} size="sm" firma={{ entidad: "compensatorio", estadoFirmaId: s.estadoFirmaId }} />
                </div>
              )}
              {s.rechazo?.motivo && <p className="text-xs text-red-600 mt-1">Motivo: {s.rechazo.motivo}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
