import React, { useMemo } from "react";
import { BotonOrden, useOrdenTabla } from "../ui/OrdenTabla";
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
  fusiona las que se pisan, igual que antiguedadArca.ts del server). Una relación EXCLUIDA (ver abajo) no suma nada
  y no cubre días: es como si no estuviera, igual que en el server.
*/
/**
 * LA ANTIGÜEDAD POR EMPRESA, SACADA DE LAS RELACIONES (06/12/2026). Los días trabajados en cada empleadora —sin contar
 * dos veces los que se pisan, ni las excluidas; una abierta o con fin futuro cuenta hasta hoy—, la misma cuenta que
 * hace el server en `AntiguedadArca` por empleadora. La usa el detalle de una persona cuando el server no la mandó.
 */
export function antiguedadPorEmpresa(relaciones: RelacionLaboral[]): Array<{ cuit: string; dias: number; anios: number; primeraAlta: string | null; ultimaFecha: string | null; abierta: boolean }> {
  const diasDe = diasPorRelacion(relaciones);
  const hoy = hoyIso();
  const porCuit = new Map<string, { cuit: string; dias: number; anios: number; primeraAlta: string | null; ultimaFecha: string | null; abierta: boolean }>();
  for (const r of relaciones) {
    if (r.excluidaDeAntiguedad || !r.fechaInicio) continue;
    const e = porCuit.get(r.empleadoraCuit) || { cuit: r.empleadoraCuit, dias: 0, anios: 0, primeraAlta: null, ultimaFecha: null, abierta: false };
    e.dias += diasDe.get(r._id)?.suma || 0;
    const inicio = r.fechaInicio.slice(0, 10);
    const fin = r.fechaFin ? r.fechaFin.slice(0, 10) : hoy;
    if (!e.primeraAlta || inicio < e.primeraAlta) e.primeraAlta = inicio;
    if (!e.ultimaFecha || fin > e.ultimaFecha) e.ultimaFecha = fin;
    if (!r.fechaFin) e.abierta = true;
    porCuit.set(r.empleadoraCuit, e);
  }
  return [...porCuit.values()].map((e) => ({ ...e, anios: Math.round((e.dias / 365.25) * 100) / 100 })).sort((a, b) => ((b.ultimaFecha || "") > (a.ultimaFecha || "") ? 1 : -1));
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
/** "2026-02" → "feb 2026". */
const mesCorto = (ym: string) => (/^\d{4}-\d{2}$/.test(ym) ? `${MESES[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}` : ym);

function diasPorRelacion(relaciones: RelacionLaboral[]): Map<string, { dias: number; suma: number }> {
  const hoy = hoyIso();
  const out = new Map<string, { dias: number; suma: number }>();
  const cubierto = new Map<string, number>(); // empleadora → último día cubierto (ms)
  const orden = [...relaciones].filter((r) => r.fechaInicio && !r.excluidaDeAntiguedad).sort((a, b) => (a.fechaInicio < b.fechaInicio ? -1 : a.fechaInicio > b.fechaInicio ? 1 : 0));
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
const fechaHora = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? "" : d.toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }); };

/*
  EXCLUIR DE LA ANTIGÜEDAD (03/12/2026, pedido del usuario: «este contrato necesito que no sea contabilizado»). Una
  relación mal cargada en ARCA (el caso: un alta del 26/12/2025 tipeada 26/12/2022, 1.099 días de nada) se marca y deja
  de contar; sigue en la tabla, atenuada y con el motivo, porque ARCA la sigue teniendo. Sólo hay botón cuando quien
  usa la tabla pasa `onExcluir` (Documentos → Antigüedad ARCA); en Contratación la tabla es de lectura.
*/
/* Sólo muestra lo que dice ARCA. Las bajas se dan desde Gestión › Bajas ARCA, el único lugar (22/11/2026). */
export const TablaRelacionesArca: React.FC<{ relaciones: RelacionLaboral[]; razonSocialDe: (cuit: string) => string; onExcluir?: (r: RelacionLaboral, excluir: boolean) => void | Promise<void> }> = ({ relaciones, razonSocialDe, onExcluir }) => {
  const diasDe = diasPorRelacion(relaciones);
  /*
    SE ORDENA DESDE LOS TÍTULOS (06/12/2026, pedido del usuario), en memoria: son las relaciones de una persona. Por
    defecto, por inicio, la más nueva primero (como vienen).
  */
  const { ordenados, orden, alternar } = useOrdenTabla(
    relaciones,
    useMemo(() => ({
      cuenta: (r: RelacionLaboral) => (r.excluidaDeAntiguedad ? 0 : 1),
      empleadora: (r: RelacionLaboral) => razonSocialDe(r.empleadoraCuit),
      inicio: (r: RelacionLaboral) => r.fechaInicio,
      fin: (r: RelacionLaboral) => r.fechaFin || "9999-12-31",
      dias: (r: RelacionLaboral) => diasDe.get(r._id)?.dias ?? 0,
      modalidad: (r: RelacionLaboral) => r.modalidadContrato,
      puesto: (r: RelacionLaboral) => r.puestoDesempenado,
      obraSocial: (r: RelacionLaboral) => r.obraSocial,
      retribucion: (r: RelacionLaboral) => r.retribucionPactada ?? -1,
      baja: (r: RelacionLaboral) => r.situacionBaja,
    }), [razonSocialDe, diasDe]),
    { columna: "inicio", direccion: "desc", porDefecto: true },
  );
  const o = (columna: string, texto: string) => <BotonOrden columna={columna} orden={orden} onAlternar={alternar}>{texto}</BotonOrden>;
  return (
  <TablaConEncabezadoFijo tabla="min-w-full text-xs">
    <thead>
      <tr>
        {onExcluir && <th className={`${th} text-center`} title="Si la relación cuenta para la antigüedad. Una relación mal cargada en ARCA se puede excluir: sigue acá, pero no suma.">{o("cuenta", "Cuenta")}</th>}
        <th className={th}>{o("empleadora", "Empleadora")}</th>
        <th className={th}>{o("inicio", "Inicio")}</th>
        <th className={th}>{o("fin", "Fin")}</th>
        <th className={`${th} text-right`} title="Días de la relación (abierta o con fin futuro: hasta hoy). Abajo, los que suma a «Trabajados»: sin los ya cubiertos por otra relación que se pisa.">{o("dias", "Días")}</th>
        <th className={th}>{o("modalidad", "Modalidad")}</th>
        <th className={th}>{o("puesto", "Puesto / Categoría")}</th>
        <th className={th}>{o("obraSocial", "Obra social")}</th>
        <th className={th}>{o("retribucion", "Retribución")}</th>
        <th className={th}>{o("baja", "Baja")}</th>
      </tr>
    </thead>
    <tbody>
      {ordenados.map((r) => {
        const ex = r.excluidaDeAntiguedad || null;
        return (
        <tr key={r._id} className={`border-t border-gray-100 dark:border-gray-800 align-top ${ex ? "opacity-60" : ""}`} title={ex ? `Excluida de la antigüedad por ${ex.porNombre || "—"} el ${fechaHora(ex.el)}: ${ex.motivo}` : undefined}>
          {onExcluir && (
            <td className="px-4 py-2 whitespace-nowrap text-center">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); void onExcluir(r, !ex); }}
                className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${ex ? "border-amber-400 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-900/30" : "border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"}`}
                title={ex ? "Volver a contarla en la antigüedad" : "Excluir de la antigüedad (pide un motivo)"}
              >
                {ex ? "Incluir" : "Excluir"}
              </button>
            </td>
          )}
          <td className="px-4 py-2 whitespace-nowrap">
            {razonSocialDe(r.empleadoraCuit)}
            {ex && <span className="block text-[11px] text-amber-600 dark:text-amber-400 whitespace-normal max-w-[220px]">No cuenta: {ex.motivo}</span>}
          </td>
          {/* Debajo del inicio, cuándo se registró el alta si pasó por WeProdu (06/12/2026, pedido del usuario). */}
          <td className="px-4 py-2 whitespace-nowrap">
            {fechaCortaArca(r.fechaInicio)}
            {r.registro && r.registro.via !== "externa" && r.registro.via !== "verificacion" ? (
              <span className="block text-[11px] text-gray-400" title="Presentada en ARCA desde WeProdu ese día">
                registrada el {fechaCortaArca(r.registro.fecha.slice(0, 10))}
              </span>
            ) : r.mesesIngreso && r.mesesIngreso.length ? (
              // El mes en que ARCA la informó (la sincronización consulta por fecha de ingreso de movimientos): el TXT no trae el día.
              <span className="block text-[11px] text-gray-400" title={`Meses en que ARCA informó un movimiento de esta relación (alta o baja): ${[...r.mesesIngreso].sort().map(mesCorto).join(", ")}. ARCA no informa el día.`}>
                registrada en {mesCorto([...r.mesesIngreso].sort()[0])}
              </span>
            ) : r.registro ? (
              <span className="block text-[11px] text-gray-400" title="Hecha en ARCA fuera de WeProdu: es el día en que WeProdu la encontró, no el del registro">
                vista el {fechaCortaArca(r.registro.fecha.slice(0, 10))}
              </span>
            ) : null}
          </td>
          <td className="px-4 py-2 whitespace-nowrap">{r.fechaFin ? fechaCortaArca(r.fechaFin) : <span className="text-green-600 font-semibold">abierta</span>}</td>
          <td className="px-4 py-2 whitespace-nowrap text-right">
            {(() => {
              if (ex) return <span className="text-amber-600 dark:text-amber-400 text-[11px]">excluida</span>;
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
        );
      })}
    </tbody>
  </TablaConEncabezadoFijo>
  );
};
