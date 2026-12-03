import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faSpinner, faChevronDown, faChevronRight, faCircleInfo } from "@fortawesome/free-solid-svg-icons";
import { arcaRelacionesAPI, type AntiguedadFila, type EmpresaConCuit, type EstadoSyncRelaciones, type RelacionLaboral } from "../../api/arcaRelaciones";
import { BotonOrden, useOrdenTabla } from "../ui/OrdenTabla";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { sweetAlert } from "../../utils/sweetAlert";
import { fechaCortaArca, TablaRelacionesArca } from "./TablaRelacionesArca";
import { TablaConEncabezadoFijo } from "../ui/TablaConEncabezadoFijo";
import { EncabezadoSincronizacionArca } from "./EncabezadoSincronizacionArca";

/*
  ANTIGÜEDAD SEGÚN ARCA: la copia local de las relaciones laborales de Simplificación Registral y la
  antigüedad de cada persona calculada sobre ella (ver `server/src/utils/antiguedadArca.ts`). Arriba,
  la sincronización: cuándo corre sola, cómo le fue la última vez y «Sincronizar ahora». Abajo, la
  tabla por persona: con «Todas las empresas» se ven las filas globales (las tres empleadoras
  juntas, sin contar dos veces los días solapados); con una empresa, las de esa empleadora.
*/

const fmtCuil = (c: string) => (c.length === 11 ? `${c.slice(0, 2)}-${c.slice(2, 10)}-${c.slice(10)}` : c);
const fechaCorta = (iso: string | null | undefined) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");
/** "5,53 años"; los días van debajo, en gris. */
const anios = (a: number) => `${a.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} años`;
const dias = (d: number) => `${d.toLocaleString("es-AR")} días`;

const th = "px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900 text-left";
const td = "px-4 py-3 text-sm text-gray-700 dark:text-gray-300";

export const AntiguedadArcaTab: React.FC<{ onCountChange?: (n: number | undefined) => void }> = ({ onCountChange }) => {
  const [estado, setEstado] = useState<EstadoSyncRelaciones | null>(null);
  const [empresas, setEmpresas] = useState<EmpresaConCuit[]>([]);
  const [filas, setFilas] = useState<AntiguedadFila[]>([]);
  const [total, setTotal] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [empresaCuit, setEmpresaCuit] = useState("");
  const [q, setQ] = useState("");
  const [qAplicada, setQAplicada] = useState("");
  const [abierta, setAbierta] = useState<string | null>(null);
  const [relaciones, setRelaciones] = useState<Record<string, RelacionLaboral[] | "cargando">>({});

  const razonSocialDe = useCallback((cuit: string) => empresas.find((e) => e.cuit === cuit)?.razonSocial || cuit, [empresas]);

  /*
    SÓLO VALE LA ÚLTIMA RESPUESTA (03/12/2026). La lista entera (1.645 personas) tarda más que la búsqueda: si
    llegaba después, pisaba el resultado filtrado y «SORIA REBORA» mostraba a todos con el texto en el buscador.
  */
  const pedidoVigente = useRef(0);
  const cargarFilas = useCallback(async () => {
    const n = ++pedidoVigente.current;
    try {
      const r = await arcaRelacionesAPI.antiguedad({ empresaCuit: empresaCuit || undefined, q: qAplicada || undefined });
      if (n !== pedidoVigente.current) return;
      setEmpresas(r.empresas);
      setFilas(r.filas);
      setTotal(r.total);
      onCountChange?.(r.total);
    } catch (err: any) {
      if (n !== pedidoVigente.current) return;
      sweetAlert.error("No se pudo cargar la antigüedad", err?.response?.data?.error || err?.message || "");
    } finally {
      if (n === pedidoVigente.current) setCargando(false);
    }
  }, [empresaCuit, qAplicada, onCountChange]);

  useEffect(() => { void cargarFilas(); }, [cargarFilas]);
  // La búsqueda va al server, con una pausa corta para no pedir por cada tecla.
  useEffect(() => { const t = setTimeout(() => setQAplicada(q.trim()), 350); return () => clearTimeout(t); }, [q]);

  const toggleFila = async (cuil: string) => {
    if (abierta === cuil) { setAbierta(null); return; }
    setAbierta(cuil);
    if (!relaciones[cuil]) {
      setRelaciones((r) => ({ ...r, [cuil]: "cargando" }));
      try {
        const lista = await arcaRelacionesAPI.relacionesDe(cuil);
        setRelaciones((r) => ({ ...r, [cuil]: lista }));
      } catch (err: any) {
        setRelaciones((r) => { const { [cuil]: _x, ...resto } = r; return resto; });
        sweetAlert.error("No se pudieron cargar las relaciones", err?.response?.data?.error || err?.message || "");
      }
    }
  };

  /*
    EXCLUIR UNA RELACIÓN DE LA ANTIGÜEDAD (03/12/2026): pide el motivo, el server la marca y recalcula a la persona;
    acá se vuelven a pedir sus relaciones y la tabla de arriba, así la primera alta y los días cambian a la vista.
  */
  const excluirRelacion = async (r: RelacionLaboral, excluir: boolean) => {
    let motivo = "";
    if (excluir) {
      const res = await sweetAlert.prompt("Excluir de la antigüedad", {
        text: `${fechaCortaArca(r.fechaInicio)} → ${r.fechaFin ? fechaCortaArca(r.fechaFin) : "abierta"} · ${r.puestoDesempenado || r.modalidadContrato}. La relación sigue en ARCA; acá deja de sumar días y de contar como primera alta. ¿Por qué?`,
        placeholder: "Ej.: fecha de inicio mal cargada en ARCA (2022 en lugar de 2025)",
        confirmText: "Excluir",
        multilinea: true,
        mensajeVacio: "Escribí el motivo: queda registrado junto con quién la excluyó.",
      });
      if (!res.isConfirmed) return;
      motivo = String(res.value || "").trim();
    } else {
      const ok = await sweetAlert.confirm("Volver a contarla", "La relación vuelve a sumar en la antigüedad de la persona.", "Sí, incluir");
      if (!ok.isConfirmed) return;
    }
    try {
      await arcaRelacionesAPI.excluirDeAntiguedad(r._id, excluir, motivo);
      const [lista] = await Promise.all([arcaRelacionesAPI.relacionesDe(r.cuil), cargarFilas()]);
      setRelaciones((x) => ({ ...x, [r.cuil]: lista }));
      sweetAlert.success(excluir ? "Excluida" : "Incluida", excluir ? "Ya no cuenta para la antigüedad." : "Vuelve a contar para la antigüedad.");
    } catch (err: any) {
      sweetAlert.error("No se pudo cambiar", err?.response?.data?.error || err?.message || "");
    }
  };

  /*
    LA PERSONA DESPLEGADA, FIJA DEBAJO DE LAS PESTAÑAS (03/12/2026, pedido del usuario). Con 86 relaciones, al bajar
    se perdía de quién eran. La fila no se puede pegar con `sticky`: la tabla está dentro de una caja con scroll
    lateral, que es su contenedor de scroll (ver TablaConEncabezadoFijo). Va una barra aparte, en una caja `sticky`
    de alto 0 encima de la tabla, que aparece cuando la fila de la persona ya pasó por debajo del encabezado y
    mientras su detalle siga a la vista. Va debajo del encabezado de columnas, con el alto de la fila: la reemplaza justo donde desaparece.
  */
  const filaAbiertaRef = useRef<HTMLTableRowElement | null>(null);
  const detalleRef = useRef<HTMLTableRowElement | null>(null);
  const anclaRef = useRef<HTMLDivElement | null>(null);
  const [pegada, setPegada] = useState(false);
  const [altoFila, setAltoFila] = useState(0);
  const [altoEncabezado, setAltoEncabezado] = useState(0);
  useEffect(() => {
    if (!abierta) { setPegada(false); return; }
    const medir = () => {
      const fila = filaAbiertaRef.current, detalle = detalleRef.current, ancla = anclaRef.current;
      if (!fila || !detalle || !ancla) { setPegada(false); return; }
      const tope = parseFloat(getComputedStyle(ancla).top) || 64;
      // Aparece justo cuando la fila llega al tope, con su mismo alto: la tapa exacta y no se ve un salto.
      // Debajo del encabezado de columnas (que también queda pegado): ahí es donde la fila desaparece.
      const encabezado = fila.closest("table")?.tHead?.offsetHeight || 0;
      setAltoFila(fila.offsetHeight);
      setAltoEncabezado(encabezado);
      setPegada(fila.getBoundingClientRect().top <= tope + encabezado && detalle.getBoundingClientRect().bottom > tope + encabezado + fila.offsetHeight);
    };
    medir();
    window.addEventListener("scroll", medir, { passive: true, capture: true });
    window.addEventListener("resize", medir);
    return () => { window.removeEventListener("scroll", medir, { capture: true } as any); window.removeEventListener("resize", medir); };
  }, [abierta, relaciones]);

  const { ordenados, orden, alternar } = useOrdenTabla(
    filas,
    useMemo(() => ({
      colaborador: (f: AntiguedadFila) => f.apellidoNombre,
      primeraAlta: (f: AntiguedadFila) => f.primeraAlta,
      antiguedad: (f: AntiguedadFila) => f.antiguedadDesdePrimeraAlta.dias,
      trabajados: (f: AntiguedadFila) => f.diasTrabajados,
      contratos: (f: AntiguedadFila) => f.cantidadContratos,
      ultima: (f: AntiguedadFila) => f.ultimaFecha,
    }), []),
    { columna: "colaborador", direccion: "asc", porDefecto: true },
  );

  return (
    <div className="space-y-6">
      {/* La sincronización: el mismo encabezado que Gestión › Bajas ARCA (`EncabezadoSincronizacionArca`). */}
      <EncabezadoSincronizacionArca onEstado={setEstado} onSincronizada={() => void cargarFilas()} />

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por apellido o CUIL…"
          className="px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm w-72"
        />
        <select value={empresaCuit} onChange={(e) => setEmpresaCuit(e.target.value)} className="px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm">
          <option value="">Todas las empresas (global)</option>
          {empresas.map((e) => <option key={e.cuit} value={e.cuit}>{e.razonSocial}</option>)}
        </select>
        <span className="text-xs text-gray-500">{total.toLocaleString("es-AR")} persona(s)</span>
        <span className="text-[11px] text-gray-400 inline-flex items-center gap-1" title="Antigüedad: días corridos desde la primera alta hasta hoy, con huecos. Trabajados: días de cada relación sumados, sin contar dos veces los que se solapan; una relación abierta cuenta hasta hoy.">
          <FontAwesomeIcon icon={faCircleInfo} /> Antigüedad vs. trabajados
        </span>
      </div>

      {/* La tabla */}
      {cargando ? (
        <div className="flex justify-center py-16"><LoadingSpinner /></div>
      ) : filas.length === 0 ? (
        <p className="text-sm text-gray-500 py-10 text-center">
          {estado && estado.totales.relaciones === 0 ? "Todavía no hay relaciones cargadas: corré el seed desde los TXT de Dropbox o «Sincronizar ahora»." : "No hay personas que coincidan."}
        </p>
      ) : (
        <>
        <div ref={anclaRef} className="sticky top-[var(--wp-sticky-top,64px)] z-30 h-0">
          {pegada && (() => {
            const f = filas.find((x) => x.cuil === abierta);
            if (!f) return null;
            return (
              <div style={{ height: altoFila || undefined, top: altoEncabezado }} className="relative flex items-center gap-4 border-x border-b border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-900 px-4">
                <button type="button" onClick={() => { void toggleFila(f.cuil); filaAbiertaRef.current?.scrollIntoView({ block: "center" }); }} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200" title="Cerrar">
                  <FontAwesomeIcon icon={faChevronDown} className="h-3 w-3" />
                </button>
                <div className="min-w-0">
                  <p className="font-medium text-gray-900 dark:text-gray-100 truncate">{f.apellidoNombre || "—"}</p>
                  <p className="text-xs text-gray-500 font-mono">{fmtCuil(f.cuil)}</p>
                </div>
                <div className="ml-auto flex items-center gap-6 text-xs text-gray-600 dark:text-gray-300 whitespace-nowrap">
                  <span>Primera alta <strong className="text-gray-900 dark:text-gray-100">{fechaCorta(f.primeraAlta)}</strong></span>
                  <span>Antigüedad <strong className="text-gray-900 dark:text-gray-100">{anios(f.antiguedadDesdePrimeraAlta.anios)}</strong></span>
                  <span>Trabajados <strong className="text-gray-900 dark:text-gray-100">{dias(f.diasTrabajados)}</strong></span>
                  <span><strong className="text-gray-900 dark:text-gray-100">{f.cantidadContratos}</strong> contratos</span>
                </div>
              </div>
            );
          })()}
        </div>
        <TablaConEncabezadoFijo className="rounded-xl border border-gray-200 dark:border-gray-700" tabla="min-w-full">
          <thead>
            <tr>
              <th className={th}><BotonOrden columna="colaborador" orden={orden} onAlternar={alternar}>Colaborador</BotonOrden></th>
              {!empresaCuit && <th className={th}>Empresas</th>}
              <th className={th}><BotonOrden columna="primeraAlta" orden={orden} onAlternar={alternar}>Primera alta</BotonOrden></th>
              <th className={th}><BotonOrden columna="antiguedad" orden={orden} onAlternar={alternar}>Antigüedad</BotonOrden></th>
              <th className={th}><BotonOrden columna="trabajados" orden={orden} onAlternar={alternar}>Trabajados</BotonOrden></th>
              <th className={th}><BotonOrden columna="contratos" orden={orden} onAlternar={alternar}># Contratos</BotonOrden></th>
              <th className={th}><BotonOrden columna="ultima" orden={orden} onAlternar={alternar}>Última fecha</BotonOrden></th>
            </tr>
          </thead>
          <tbody>
            {ordenados.map((f) => {
              const clave = `${f.cuil}|${f.empleadoraCuit || ""}`;
              const desplegada = abierta === f.cuil;
              const rel = relaciones[f.cuil];
              return (
                <React.Fragment key={clave}>
                  <tr ref={desplegada ? filaAbiertaRef : undefined} className="border-t border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/50 cursor-pointer" onClick={() => void toggleFila(f.cuil)}>
                    <td className={td}>
                      <div className="flex items-center gap-2">
                        <FontAwesomeIcon icon={desplegada ? faChevronDown : faChevronRight} className="h-3 w-3 text-gray-400" />
                        <div>
                          <p className="font-medium text-gray-900 dark:text-gray-100">{f.apellidoNombre || "—"}</p>
                          <p className="text-xs text-gray-500 font-mono">{fmtCuil(f.cuil)}{f.tieneRelacionAbierta && <span className="ml-2 px-1.5 rounded bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300 text-[10px] font-bold uppercase">activa</span>}</p>
                        </div>
                      </div>
                    </td>
                    {!empresaCuit && <td className={`${td} text-xs`}>{f.empresas.map(razonSocialDe).join(" · ")}</td>}
                    <td className={`${td} whitespace-nowrap`}>{fechaCorta(f.primeraAlta)}</td>
                    <td className={`${td} whitespace-nowrap`} title={dias(f.antiguedadDesdePrimeraAlta.dias)}>{anios(f.antiguedadDesdePrimeraAlta.anios)}<span className="block text-[11px] text-gray-400">{dias(f.antiguedadDesdePrimeraAlta.dias)}</span></td>
                    <td className={`${td} whitespace-nowrap`}>{anios(f.aniosTrabajados)}<span className="block text-[11px] text-gray-400">{dias(f.diasTrabajados)}</span></td>
                    <td className={`${td} text-center`}>{f.cantidadContratos}</td>
                    <td className={`${td} whitespace-nowrap`}>{fechaCorta(f.ultimaFecha)}</td>
                  </tr>
                  {desplegada && (
                    <tr ref={detalleRef} className="bg-gray-50 dark:bg-gray-900/40">
                      <td colSpan={empresaCuit ? 6 : 7} className="px-6 py-3">
                        {rel === "cargando" || !rel ? (
                          <span className="text-xs text-gray-500"><FontAwesomeIcon icon={faSpinner} spin /> Cargando relaciones…</span>
                        ) : (
                          <TablaRelacionesArca relaciones={rel} razonSocialDe={razonSocialDe} onExcluir={excluirRelacion} />
                        )}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </TablaConEncabezadoFijo>
        </>
      )}
    </div>
  );
};

export default AntiguedadArcaTab;
