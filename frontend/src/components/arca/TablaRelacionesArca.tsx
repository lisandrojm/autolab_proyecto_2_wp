import React from "react";
import type { RelacionLaboral } from "../../api/arcaRelaciones";
import { TablaConEncabezadoFijo } from "../ui/TablaConEncabezadoFijo";

/*
  EL DETALLE DE LAS RELACIONES LABORALES DE UNA PERSONA SEGÚN ARCA, de la más nueva a la más vieja (así
  las devuelve el server). Lo usan Documentos → «Antigüedad ARCA» (al desplegar una persona) y la
  columna «Contratos en ARCA» de Contratación → Contratos (al abrir el detalle).
*/

export const fechaCortaArca = (iso: string | null | undefined) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");
const importe = (n: number | null) => (n === null || n === undefined ? "—" : n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const MS_DIA = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const hoyIso = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

/*
  LOS DÍAS DE CADA RELACIÓN Y LOS QUE SUMA (03/12/2026, pedido del usuario: «agregar columna de días para entenderlo»).
  «Días» = fin − inicio + 1; abierta o con fin futuro, hasta hoy (lo que falta no se trabajó). «Suma» = los días que
  agrega a «Trabajados»: los que no estaban ya cubiertos por otra relación anterior de la misma empleadora (el cálculo
  fusiona las que se pisan, igual que antiguedadArca.ts del server).
*/
function diasPorRelacion(relaciones: RelacionLaboral[]): Map<string, { dias: number; suma: number }> {
  const hoy = hoyIso();
  const out = new Map<string, { dias: number; suma: number }>();
  const cubierto = new Map<string, number>(); // empleadora → último día cubierto (ms)
  const orden = [...relaciones].filter((r) => r.fechaInicio).sort((a, b) => (a.fechaInicio < b.fechaInicio ? -1 : a.fechaInicio > b.fechaInicio ? 1 : 0));
  for (const r of orden) {
    const ini = utc(r.fechaInicio);
    const finIso = !r.fechaFin || r.fechaFin.slice(0, 10) > hoy ? hoy : r.fechaFin.slice(0, 10);
    const fin = utc(finIso);
    if (r.fechaInicio.slice(0, 10) > hoy || fin < ini) {
      out.set(r._id, { dias: 0, suma: 0 });
      continue;
    }
    const dias = Math.round((fin - ini) / MS_DIA) + 1;
    const hasta = cubierto.get(r.empleadoraCuit) ?? -Infinity;
    const desde = Math.max(ini, hasta + MS_DIA);
    const suma = fin >= desde ? Math.round((fin - desde) / MS_DIA) + 1 : 0;
    cubierto.set(r.empleadoraCuit, Math.max(hasta, fin));
    out.set(r._id, { dias, suma });
  }
  return out;
}

const th = "px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900 text-left";

/* Sólo muestra lo que dice ARCA. Las bajas se dan desde Gestión › Bajas ARCA, el único lugar (22/11/2026). */
export const TablaRelacionesArca: React.FC<{ relaciones: RelacionLaboral[]; razonSocialDe: (cuit: string) => string }> = ({ relaciones, razonSocialDe }) => {
  const diasDe = diasPorRelacion(relaciones);
  return (
  <TablaConEncabezadoFijo tabla="min-w-full text-xs">
    <thead>
      <tr>
        <th className={th}>Empleadora</th>
        <th className={th}>Inicio</th>
        <th className={th}>Fin</th>
        <th className={`${th} text-right`} title="Días de la relación (abierta o con fin futuro: hasta hoy). Abajo, los que suma a «Trabajados»: sin los ya cubiertos por otra relación que se pisa.">Días</th>
        <th className={th}>Modalidad</th>
        <th className={th}>Puesto / Categoría</th>
        <th className={th}>Obra social</th>
        <th className={th}>Retribución</th>
        <th className={th}>Baja</th>
      </tr>
    </thead>
    <tbody>
      {relaciones.map((r) => (
        <tr key={r._id} className="border-t border-gray-100 dark:border-gray-800 align-top">
          <td className="px-4 py-2 whitespace-nowrap">{razonSocialDe(r.empleadoraCuit)}</td>
          <td className="px-4 py-2 whitespace-nowrap">{fechaCortaArca(r.fechaInicio)}</td>
          <td className="px-4 py-2 whitespace-nowrap">{r.fechaFin ? fechaCortaArca(r.fechaFin) : <span className="text-green-600 font-semibold">abierta</span>}</td>
          <td className="px-4 py-2 whitespace-nowrap text-right">
            {(() => {
              const d = diasDe.get(r._id);
              if (!d) return "—";
              return (
                <>
                  <span className="font-semibold">{d.dias.toLocaleString("es-AR")}</span>
                  {d.suma !== d.dias && <span className={`block text-[11px] ${d.suma === 0 ? "text-amber-600 dark:text-amber-400" : "text-gray-400"}`}>{d.suma === 0 ? "ya contados" : `suma ${d.suma.toLocaleString("es-AR")}`}</span>}
                </>
              );
            })()}
          </td>
          <td className="px-4 py-2 max-w-[220px]">{r.modalidadContrato}</td>
          <td className="px-4 py-2 max-w-[260px]">
            {r.puestoDesempenado}
            {r.categoria && <span className="block text-gray-500">{r.categoria}</span>}
          </td>
          <td className="px-4 py-2 max-w-[220px]">{r.obraSocial}</td>
          <td className="px-4 py-2 whitespace-nowrap text-right">
            {importe(r.retribucionPactada)} <span className="text-gray-400">{r.modLiquidacion}</span>
          </td>
          <td className="px-4 py-2 max-w-[220px]">{r.situacionBaja}</td>
        </tr>
      ))}
    </tbody>
  </TablaConEncabezadoFijo>
  );
};
