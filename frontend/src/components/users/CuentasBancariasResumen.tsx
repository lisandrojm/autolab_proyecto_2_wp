import React from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBuildingColumns } from "@fortawesome/free-solid-svg-icons";
import { cuentasParaMostrar, CuentaParaMostrar } from "@compartido/cuentasDeTerceros";
import { formatCuit } from "../../utils/cuit";

/*
  LAS CUENTAS BANCARIAS DE LA PERSONA, EN LA TARJETA Y EN LA TABLA DE USUARIOS (13/12/2026).

  Pedido del usuario: «si tiene una o dos cuentas bancarias cargadas, mostrarlo en la card y en la
  tabla». Qué cuentas son lo decide `cuentasParaMostrar` (compartido/cuentasDeTerceros): la propia si
  tiene CBU, alias o número y no cobra sólo por un tercero, y los terceros que cuentan para cobrar.
  Sin ninguna no se dibuja nada: los avisos de «sin banco» ya los muestra cada vista.
*/

interface Props {
  metadata: Parameters<typeof cuentasParaMostrar>[0];
  /** El nombre de la entidad por su id (la lista de bancos la tiene la página). */
  nombreDeBanco?: (id?: number) => string | undefined;
  /** `tabla`: una línea por cuenta, lo justo para una celda. `tarjeta`: titular y datos en dos renglones. */
  variante: "tarjeta" | "tabla";
}

const quien = (c: CuentaParaMostrar) => (c.tipo === "propia" ? "Su cuenta" : c.titular || "Tercero");

/** CBU, alias y número, en ese orden, sin los que falten. */
const datosDeCuenta = (c: CuentaParaMostrar) => [c.cbu && `CBU ${c.cbu}`, c.aliasBancario && `Alias ${c.aliasBancario}`, c.nroDeCuentaBancaria && `Cuenta ${c.nroDeCuentaBancaria}`].filter(Boolean) as string[];

const BadgeTercero = () => (
  <span className="inline-flex items-center rounded px-1.5 py-px text-[9px] font-bold uppercase tracking-wide bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300">Tercero</span>
);

export const CuentasBancariasResumen: React.FC<Props> = ({ metadata, nombreDeBanco, variante }) => {
  const cuentas = cuentasParaMostrar(metadata);
  if (cuentas.length === 0) return null;

  if (variante === "tabla") {
    return (
      <div className="space-y-2">
        {cuentas.map((c, i) => {
          const banco = nombreDeBanco?.(c.bancoId);
          // En la celda va el alias si hay (se lee y se dicta); si no, el final del CBU. Todo completo en el title.
          const corto = c.aliasBancario ? c.aliasBancario : c.cbu ? `CBU …${c.cbu.slice(-6)}` : c.nroDeCuentaBancaria ? `Cta ${c.nroDeCuentaBancaria}` : "";
          const titulo = [quien(c) + (c.cuit ? ` (${formatCuit(c.cuit)})` : ""), banco, c.tipoDeCuentaBancaria, ...datosDeCuenta(c)].filter(Boolean).join(" · ");
          return (
            <div key={i} title={titulo} className="max-w-[220px] text-xs leading-tight">
              {c.tipo === "tercero" && (
                <div className="flex items-center gap-1.5">
                  <BadgeTercero />
                  <span className="truncate font-semibold text-gray-800 dark:text-gray-100">{c.titular}</span>
                </div>
              )}
              {banco && <div className="truncate text-gray-700 dark:text-gray-300">{banco}</div>}
              {corto && <div className="truncate font-mono text-[11px] text-gray-500 dark:text-gray-400">{corto}</div>}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="mb-3">
      <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-1.5 mb-1.5">
        <FontAwesomeIcon icon={faBuildingColumns} className="text-gray-300" />
        {cuentas.length === 1 ? "Cuenta bancaria" : "Cuentas bancarias"}
      </label>
      <div className="space-y-1.5">
        {cuentas.map((c, i) => {
          const banco = nombreDeBanco?.(c.bancoId);
          return (
            <div key={i} className="rounded-md border border-gray-100 dark:border-gray-700/70 bg-gray-50/60 dark:bg-gray-800/40 px-2.5 py-1.5">
              <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-gray-800 dark:text-gray-100">
                {c.tipo === "tercero" && <BadgeTercero />}
                <span className="truncate">{quien(c)}</span>
                {c.cuit && <span className="font-mono text-[11px] font-normal text-gray-500 dark:text-gray-400">{formatCuit(c.cuit)}</span>}
              </div>
              <div className="text-[11.5px] text-gray-600 dark:text-gray-400 break-words">
                {[banco, c.tipoDeCuentaBancaria, ...datosDeCuenta(c)].filter(Boolean).join(" · ")}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
