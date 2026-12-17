import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBan, faPlus, faTriangleExclamation } from "@fortawesome/free-solid-svg-icons";
import { Modal } from "../ui/Modal";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { TablaConEncabezadoFijo } from "../ui/TablaConEncabezadoFijo";
import { sweetAlert } from "../../utils/sweetAlert";
import { compensatoriosAPI, type BancoDePersona } from "../../api/compensatorios";
import { ETIQUETA_ESTADO, ETIQUETA_TIPO } from "@compartido/compensatorios/reglas";
import { ResumenTarjetas, fechaDM, errorDe } from "./comunes";

/**
 * EL DETALLE DE UNA PERSONA EN EL BANCO (15/12/2026): sus movimientos (origen con link al parte, vencimiento,
 * estado, lo que queda de cada lote) y, para quien puede, el alta manual y la anulación.
 */
export const DetallePersonaModal: React.FC<{ userId: string; persona: string; onClose: () => void; puedeAnular?: boolean; onCambio?: () => void }> = ({ userId, persona, onClose, puedeAnular, onCambio }) => {
  const [datos, setDatos] = useState<BancoDePersona | null>(null);
  const cargar = useCallback(() => {
    compensatoriosAPI
      .persona(userId)
      .then(setDatos)
      .catch((e) => {
        sweetAlert.error("No se pudo cargar", errorDe(e));
        onClose();
      });
  }, [userId, onClose]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const altaManual = async () => {
    const r = await sweetAlert.prompt("Alta manual de días", {
      html: "Días a sumar (o restar con «-»), en enteros o medios: <b>1</b>, <b>0,5</b>, <b>-1</b>.",
      placeholder: "1",
      confirmText: "Siguiente",
      mensajeVacio: "Escribí la cantidad.",
      validar: (v) => (Number.isFinite(Number(v.replace(",", "."))) && Number(v.replace(",", ".")) !== 0 ? null : "Cantidad inválida"),
    });
    if (!r.isConfirmed) return;
    const cantidad = Number(String(r.value).replace(",", "."));
    const c = await sweetAlert.prompt("¿Por qué?", { text: "El comentario es obligatorio: queda en el historial.", multilinea: true, confirmText: "Cargar", mensajeVacio: "Escribí el motivo." });
    if (!c.isConfirmed) return;
    try {
      await compensatoriosAPI.altaManual({ userId, cantidad, fecha: new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }), comentario: String(c.value) });
      sweetAlert.successBreve("Cargado");
      cargar();
      onCambio?.();
    } catch (e) {
      sweetAlert.error("No se pudo cargar", errorDe(e));
    }
  };

  const anular = async (id: string) => {
    const r = await sweetAlert.prompt("Anular movimiento", { text: "Motivo de la anulación (queda en el historial).", multilinea: true, confirmText: "Anular", mensajeVacio: "Escribí el motivo." });
    if (!r.isConfirmed) return;
    try {
      await compensatoriosAPI.anular(id, String(r.value));
      cargar();
      onCambio?.();
    } catch (e) {
      sweetAlert.error("No se pudo anular", errorDe(e));
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={persona} subtitle="Banco de compensatorios" size="90">
      {!datos ? (
        <LoadingSpinner message="Cargando datos..." />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <ResumenTarjetas resumen={datos.resumen} />
            <button type="button" onClick={altaManual} className="btn-primary text-sm">
              <FontAwesomeIcon icon={faPlus} className="mr-1.5" />
              Alta manual
            </button>
          </div>
          <TablaConEncabezadoFijo className="rounded border dark:border-slate-700" tabla="w-full text-sm" exportar={`compensatorios-${persona}`}>
            <thead>
              <tr className="text-left text-xs uppercase text-gray-500 dark:text-gray-400">
                <th className="px-3 py-2">Fecha</th>
                <th className="px-3 py-2">Origen</th>
                <th className="px-3 py-2 text-right">Días</th>
                <th className="px-3 py-2 text-right">Quedan</th>
                <th className="px-3 py-2">Vence</th>
                <th className="px-3 py-2">Estado</th>
                <th className="px-3 py-2">Detalle</th>
                {puedeAnular && <th className="col-acciones px-3 py-2">Acciones</th>}
              </tr>
            </thead>
            <tbody>
              {datos.movimientos.map((m) => (
                <tr key={m._id} className={`border-t border-gray-100 dark:border-gray-700 ${m.estado === "CANCELLED" ? "opacity-50" : ""}`}>
                  <td className="px-3 py-2 whitespace-nowrap">{fechaDM(m.fechaOrigen)}</td>
                  <td className="px-3 py-2">
                    <div className="font-medium text-gray-900 dark:text-gray-100">{ETIQUETA_TIPO[m.tipo]}</div>
                    {m.feriado && <div className="text-xs text-gray-500">{m.feriado.nombre}</div>}
                    {m.novedadId?._id && (
                      <Link to={`/requests?report=${m.novedadId._id}`} className="text-xs text-blue-600 hover:underline dark:text-blue-400">
                        Parte {m.novedadId.reportNumber || ""}
                      </Link>
                    )}
                    {m.solicitudId?.numero && <div className="text-xs text-gray-500">Solicitud {m.solicitudId.numero}</div>}
                  </td>
                  <td className={`px-3 py-2 text-right font-semibold ${m.cantidad > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}>{m.cantidad > 0 ? `+${m.cantidad}` : m.cantidad}</td>
                  <td className="px-3 py-2 text-right">{m.cantidad > 0 && m.restante != null ? m.restante : ""}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{m.vencimiento ? fechaDM(m.vencimiento) : ""}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{m.cantidad < 0 && m.estado !== "CANCELLED" ? "Descontado" : ETIQUETA_ESTADO[m.estado]}</td>
                  <td className="px-3 py-2 text-xs text-gray-600 dark:text-gray-300">
                    {m.comentario && <div>{m.comentario}</div>}
                    {!!m.sinCubrir && <div className="text-red-600">Sin saldo: {m.sinCubrir} día(s)</div>}
                    {m.aRevisar && (
                      <div className="text-amber-600">
                        <FontAwesomeIcon icon={faTriangleExclamation} className="mr-1" />
                        {m.aRevisar}
                      </div>
                    )}
                    {m.anulacion && <div>Anulado: {m.anulacion.motivo}</div>}
                    {m.validadoPor && (
                      <div className="text-gray-400">
                        Validó {[m.validadoPor.firstName, m.validadoPor.lastName].filter(Boolean).join(" ")}
                      </div>
                    )}
                  </td>
                  {puedeAnular && (
                    <td className="px-3 py-2">
                      {m.estado !== "CANCELLED" && m.tipo !== "EXPIRATION" && (
                        <button type="button" title="Anular" onClick={() => anular(m._id)} className="text-red-500 hover:text-red-700">
                          <FontAwesomeIcon icon={faBan} />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {datos.movimientos.length === 0 && (
                <tr>
                  <td colSpan={puedeAnular ? 8 : 7} className="px-3 py-6 text-center text-gray-500">
                    Sin movimientos.
                  </td>
                </tr>
              )}
            </tbody>
          </TablaConEncabezadoFijo>
        </div>
      )}
    </Modal>
  );
};
