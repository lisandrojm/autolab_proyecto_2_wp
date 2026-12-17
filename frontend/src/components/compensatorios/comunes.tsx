import React from "react";
import type { ResumenBanco } from "../../api/compensatorios";

export const fechaDM = (iso?: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");

export const errorDe = (e: any): string => e?.response?.data?.error || e?.message || "Error";

const COLOR_SEMAFORO: Record<ResumenBanco["semaforo"], string> = {
  rojo: "bg-red-500",
  amarillo: "bg-amber-400",
  verde: "bg-emerald-500",
  sin_saldo: "bg-gray-300 dark:bg-gray-600",
};

export const Semaforo: React.FC<{ resumen: ResumenBanco }> = ({ resumen }) => (
  <span className="inline-flex items-center gap-1.5" title={resumen.proximoVencimiento ? `Próximo vencimiento: ${fechaDM(resumen.proximoVencimiento)}` : "Sin días por vencer"}>
    <span className={`inline-block h-2.5 w-2.5 rounded-full ${COLOR_SEMAFORO[resumen.semaforo]}`} />
    {resumen.proximoVencimiento ? (
      <span className="whitespace-nowrap">
        {fechaDM(resumen.proximoVencimiento)} <span className="text-xs text-gray-500">({resumen.diasAlProximoVencimiento} d)</span>
      </span>
    ) : (
      <span className="text-gray-400">—</span>
    )}
  </span>
);

const Tarjeta: React.FC<{ titulo: string; valor: React.ReactNode; tono?: string }> = ({ titulo, valor, tono = "text-gray-900 dark:text-gray-100" }) => (
  <div className="rounded-lg border border-gray-200 bg-white px-4 py-2 dark:border-gray-700 dark:bg-gray-800">
    <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{titulo}</div>
    <div className={`text-xl font-bold ${tono}`}>{valor}</div>
  </div>
);

export const ResumenTarjetas: React.FC<{ resumen: ResumenBanco }> = ({ resumen }) => (
  <div className="flex flex-wrap gap-2">
    <Tarjeta titulo="Saldo" valor={resumen.saldo} tono={resumen.saldo < 0 ? "text-red-600" : "text-emerald-600 dark:text-emerald-400"} />
    <Tarjeta titulo="Generados" valor={resumen.generados} />
    <Tarjeta titulo="Usados" valor={resumen.usados} />
    <Tarjeta titulo="Vencidos" valor={resumen.vencidos} />
    <Tarjeta titulo="Por validar" valor={resumen.porValidar} tono="text-amber-600" />
    <Tarjeta titulo="Próximo vencimiento" valor={<Semaforo resumen={resumen} />} />
  </div>
);
