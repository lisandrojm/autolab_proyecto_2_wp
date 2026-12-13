import React from "react";
import { cambiosPorCbu, datosDelCbu, entidadDelCbu, errorDeCbu, type EntidadDelCatalogo } from "@compartido/cbu";
import { cbuIncompleto, contadorCbu, soloDigitosCbu } from "../../utils/cbu";

/*
  LO QUE VA DEBAJO DEL CAMPO CBU/CVU, EN LOS TRES FORMULARIOS QUE LO PIDEN (Nuevo/Editar usuario, el
  registro y los terceros). Pedido del usuario, 13/12/2026: validar el CBU y completar con él lo que se
  pueda.

  · Incompleto: el contador de siempre («15 de 22 · faltan 7»).
  · Completo y mal: en rojo, en qué bloque no cierra el verificador.
  · Completo y bien: en verde, de qué entidad es (y la sucursal). La entidad ya se eligió sola al
    escribirlo (`cambiosPorCbu`); si después se cambió a mano y no coincide, se avisa con «Usar …».
*/

interface Props {
  cbu: string;
  tipoEntidadFinanciera?: string | null;
  bancoId?: number | string | null;
  /** El ABM de entidades (forma de catálogo: `name`, `tipoEntidad`, `data.id`). */
  entidades: EntidadDelCatalogo[];
  /** «CBU» o «CVU»: para el aviso de los ceros del principio del CVU. */
  rotulo?: string;
  /** Aplica tipo y entidad del CBU cuando no coinciden con lo elegido. */
  onUsar?: (cambios: { tipoEntidadFinanciera?: string; bancoId?: number | null }) => void;
}

export const EstadoCbu: React.FC<Props> = ({ cbu, tipoEntidadFinanciera, bancoId, entidades, rotulo = "CBU", onUsar }) => {
  const limpio = soloDigitosCbu(cbu || "");
  const error = errorDeCbu(limpio);
  const datos = datosDelCbu(limpio);

  if (!datos) {
    if (error) return <p className="text-[11px] mt-1 text-red-600 dark:text-red-400">{error}</p>;
    const incompleto = cbuIncompleto(limpio);
    return (
      <p className={`text-[11px] mt-1 ${incompleto ? "text-amber-700 dark:text-amber-400" : "text-gray-400"}`}>
        {contadorCbu(limpio)}
        {incompleto && rotulo === "CVU" && " El CVU de una billetera empieza con ceros (Mercado Pago: 000000…): si lo copiaste sin ellos, se completa solo al salir del campo."}
      </p>
    );
  }

  const ent = entidadDelCbu(limpio, entidades);
  const cambios = cambiosPorCbu(limpio, { tipoEntidadFinanciera, bancoId }, entidades);
  const noCoincide = Object.keys(cambios).length > 0;
  const deQuien = datos.esCvu
    ? `CVU válido · ${ent?.nombre || "billetera virtual"}`
    : `CBU válido · ${ent?.nombre || `entidad ${String(datos.codigoEntidad).padStart(3, "0")} (no está en el ABM de entidades)`} · sucursal ${datos.sucursal}`;

  return (
    <div className="mt-1 space-y-1">
      <p className="text-[11px] text-green-700 dark:text-green-400">✓ {deQuien}</p>
      {noCoincide && (
        <p className="text-[11px] text-amber-700 dark:text-amber-400">
          {ent?.nombre ? `El ${datos.esCvu ? "CVU" : "CBU"} es de ${ent.nombre}: no coincide con la entidad elegida.` : datos.esCvu ? "Es un CVU: la cuenta es de una billetera virtual." : "Es un CBU de banco, no de una billetera."}{" "}
          {onUsar && (
            <button type="button" onClick={() => onUsar(cambios)} className="font-semibold underline hover:no-underline">
              {ent?.nombre ? `Usar ${ent.nombre}` : "Corregir el tipo"}
            </button>
          )}
        </p>
      )}
    </div>
  );
};
