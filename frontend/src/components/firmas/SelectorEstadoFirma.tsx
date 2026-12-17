import React, { useEffect, useState } from "react";
import { estadosFirmaAPI } from "../../api/estadosFirma";
import { useEstadoFirmaStore } from "../../stores/estadoFirmaStore";
import { sweetAlert } from "../../utils/sweetAlert";
import { estadoFirmaPara, opcionesDeEstadoFirma, type BaseFirma, type EntidadFirma } from "@compartido/firmaDocumentos";

/**
 * MOVER EL ESTADO DE FIRMA de una solicitud o un pedido (08/12/2026, como el estado del contrato en el detalle): sólo
 * entre los estados de la etapa en la que está (la etapa la mueve el circuito: aprobar, enviar, marcar firmado). Si la
 * etapa tiene un solo estado, no se muestra nada.
 */
export const SelectorEstadoFirma: React.FC<{ entidad: EntidadFirma; id: string; base: BaseFirma | null | undefined; categoriaId?: string | null; estadoFirmaId?: string | null; onCambio?: (estadoFirmaId: string | null) => void }> = ({ entidad, id, base, categoriaId, estadoFirmaId, onCambio }) => {
  const estados = useEstadoFirmaStore((s) => s.estados);
  const ensureLoaded = useEstadoFirmaStore((s) => s.ensureLoaded);
  const [guardando, setGuardando] = useState(false);
  useEffect(() => ensureLoaded(), [ensureLoaded]);
  if (!base) return null;
  const opciones = opcionesDeEstadoFirma(estados, entidad, base, categoriaId);
  if (opciones.length < 2) return null;
  const actual = estadoFirmaPara(estados, entidad, base, categoriaId, estadoFirmaId);

  const cambiar = async (nuevo: string) => {
    setGuardando(true);
    try {
      await estadosFirmaAPI.asignar(entidad, id, nuevo || null);
      onCambio?.(nuevo || null);
    } catch (e: any) {
      sweetAlert.error("No se cambió el estado", e?.response?.data?.error || "");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <select value={actual?._id || ""} disabled={guardando} onChange={(e) => cambiar(e.target.value)} title="Estado de firma (dentro de su etapa)" aria-label="Estado de firma" className="px-2 py-1 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 disabled:opacity-60">
      {opciones.map((o) => (
        <option key={o._id} value={o._id}>
          {o.nombre}
        </option>
      ))}
    </select>
  );
};

export default SelectorEstadoFirma;
