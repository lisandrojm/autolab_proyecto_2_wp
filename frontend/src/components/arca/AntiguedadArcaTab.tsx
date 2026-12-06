import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faSpinner, faChevronDown, faChevronRight, faCircleInfo } from "@fortawesome/free-solid-svg-icons";
import { arcaRelacionesAPI, type AntiguedadFila, type EmpresaConCuit, type EstadoSyncRelaciones, type RelacionLaboral } from "../../api/arcaRelaciones";
import { BotonOrden, useOrden } from "../ui/OrdenTabla";
import { Paginador } from "../contratos/ContractBulkTabs";
import { SearchAndFilters } from "../ui/SearchAndFilters";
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

  DOS SUB-PESTAÑAS (06/12/2026, pedido del usuario): «Contratos» (la tabla por persona, paginada en el server) y
  «Sincronización ARCA» (el encabezado de la sincronización, con su detalle por empleadora). Los datos de la tabla
  viven acá, así cambiar de sub-pestaña no los vuelve a pedir; al terminar una sincronización se recargan.
*/
type SubPestana = "contratos" | "sincronizacion";
const POR_PAGINA = 50;

const fmtCuil = (c: string) => (c.length === 11 ? `${c.slice(0, 2)}-${c.slice(2, 10)}-${c.slice(10)}` : c);
const fechaCorta = (iso: string | null | undefined) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");
/** "5,53 años"; los días van debajo, en gris. */
const anios = (a: number) => `${a.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} años`;
const dias = (d: number) => `${d.toLocaleString("es-AR")} días`;
/** Nombre corto de la empleadora («2030», «FZERO», «GRINI»): la razón social sin el tipo de sociedad. */
const corta = (razonSocial: string) => razonSocial.replace(/s+S.?s*R.?s*L.?.*$/i, "").replace(/s+S.?s*A.?$/i, "").trim() || razonSocial;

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
  /*
    EL BOTÓN «FILTRAR» (06/12/2026, pedido del usuario: como el resto de la plataforma, en vez del select de empresas).
    Todo se filtra en el server (la lista está paginada).
  */
  const [relacion, setRelacion] = useState("");
  const [contrato, setContrato] = useState("");
  const [tipos, setTipos] = useState<string[]>([]);
  const [liquidaciones, setLiquidaciones] = useState<string[]>([]);
  const [opciones, setOpciones] = useState<{ tipos: string[]; liquidaciones: string[] }>({ tipos: [], liquidaciones: [] });
  const [abierta, setAbierta] = useState<string | null>(null);
  const [relaciones, setRelaciones] = useState<Record<string, RelacionLaboral[] | "cargando">>({});
  const [sub, setSub] = useState<SubPestana>("contratos");
  const [pagina, setPagina] = useState(1);
  // El orden lo resuelve el server (sólo por las columnas guardadas): las que se arman por fila no se ordenan.
  const { orden, alternar } = useOrden({ columna: "colaborador", direccion: "asc" });

  const razonSocialDe = useCallback((cuit: string) => empresas.find((e) => e.cuit === cuit)?.razonSocial || cuit, [empresas]);

  /*
    SÓLO VALE LA ÚLTIMA RESPUESTA (03/12/2026). La lista entera (1.645 personas) tarda más que la búsqueda: si
    llegaba después, pisaba el resultado filtrado y «SORIA REBORA» mostraba a todos con el texto en el buscador.
  */
  const pedidoVigente = useRef(0);
  const cargarFilas = useCallback(async () => {
    const n = ++pedidoVigente.current;
    try {
      const r = await arcaRelacionesAPI.antiguedad({
        empresaCuit: empresaCuit || undefined,
        q: qAplicada || undefined,
        pagina,
        porPagina: POR_PAGINA,
        orden: orden?.columna,
        direccion: orden?.direccion,
        relacion: relacion || undefined,
        contrato: contrato || undefined,
        tipos: tipos.length ? tipos.join(",") : undefined,
        liquidaciones: liquidaciones.length ? liquidaciones.join(",") : undefined,
      });
      if (r.opciones) setOpciones(r.opciones);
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
  }, [empresaCuit, qAplicada, pagina, orden, relacion, contrato, tipos, liquidaciones, onCountChange]);

  useEffect(() => { void cargarFilas(); }, [cargarFilas]);
  // La búsqueda va al server, con una pausa corta para no pedir por cada tecla.
  useEffect(() => { const t = setTimeout(() => setQAplicada(q.trim()), 350); return () => clearTimeout(t); }, [q]);
  // Otro filtro u otro orden: de vuelta a la primera página.
  useEffect(() => { setPagina(1); }, [empresaCuit, qAplicada, orden, relacion, contrato, tipos, liquidaciones]);
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));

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
  // La copia de la fila: el ancho de cada celda, el de la fila y cuánto está corrida (scroll lateral de la tabla).
  const [copiaFila, setCopiaFila] = useState<{ anchos: number[]; ancho: number; x: number }>({ anchos: [], ancho: 0, x: 0 });
  /*
    LOS TÍTULOS DE LAS RELACIONES, FIJOS DEBAJO DE LA PERSONA (06/12/2026, pedido del usuario: «Cuenta, Empleadora, Inicio,
    Fin… deben quedar sticky debajo del nombre del colaborador»). Por lo mismo que la persona, el encabezado de la tabla
    de relaciones no se puede pegar donde está (queda dentro de la caja con scroll lateral). Se dibuja una copia en la
    barra fija, debajo de la persona, y sólo cuando el encabezado real ya pasó por debajo de la barra.
    ES UN CLON DEL ENCABEZADO REAL (06/12/2026, pedido del usuario: «que sea la misma de punta a punta y no cambie»): el
    mismo DOM, en el mismo lugar y con el mismo corrimiento lateral; mientras se ve el clon, el original se oculta (si
    no, se lo veía pasar por encima del encabezado de la tabla).
  */
  const rotulosRef = useRef<HTMLDivElement | null>(null);
  const copiaRotulosRef = useRef<HTMLElement | null>(null);
  const [rotulosCaja, setRotulosCaja] = useState<{ x: number; ancho: number }>({ x: 0, ancho: 0 });
  const [altoRotulos, setAltoRotulos] = useState(0);
  const [rotulosPegados, setRotulosPegados] = useState(false);
  useEffect(() => {
    if (!abierta) { setPegada(false); return; }
    const medir = () => {
      const fila = filaAbiertaRef.current, detalle = detalleRef.current, ancla = anclaRef.current;
      if (!fila || !detalle || !ancla) { setPegada(false); return; }
      const tope = parseFloat(getComputedStyle(ancla).top) || 64;
      // Aparece justo cuando la fila llega al tope, con su mismo alto: la tapa exacta y no se ve un salto.
      // Debajo del encabezado de columnas (que también queda pegado): ahí es donde la fila desaparece.
      setAltoFila(fila.offsetHeight);
      // El encabezado de columnas de la tabla queda a la vista (06/12/2026, pedido del usuario: sin él «no se entiende»):
      // la copia de la fila va DEBAJO de él, y los títulos de las relaciones debajo de la copia.
      const encabezado = fila.closest("table")?.tHead?.offsetHeight || 0;
      setAltoEncabezado(encabezado);
      const rFila = fila.getBoundingClientRect();
      setCopiaFila({ anchos: Array.from(fila.children).map((c) => (c as HTMLElement).getBoundingClientRect().width), ancho: rFila.width, x: rFila.left - ancla.getBoundingClientRect().left });
      // El encabezado visible de la tabla de relaciones es la copia que dibuja TablaConEncabezadoFijo (su caja `sticky`).
      const copia = detalle.querySelector<HTMLElement>("div.sticky");
      const limite = tope + encabezado + fila.offsetHeight;
      copiaRotulosRef.current = copia;
      const alto = copia?.offsetHeight || 0;
      setAltoRotulos(alto);
      const rCopia = copia?.getBoundingClientRect();
      if (rCopia) setRotulosCaja({ x: rCopia.left - ancla.getBoundingClientRect().left, ancho: rCopia.width });
      const pegados = !!copia && !!rCopia && rCopia.top < limite;
      setRotulosPegados(pegados);
      // El original se oculta mientras se ve el clon: si no, pasaba por encima del encabezado de la tabla.
      if (copia) copia.style.visibility = pegados ? "hidden" : "";
      // Aparece cuando la fila pasa por debajo del encabezado (no antes: si no, se veían la copia y la fila a la vez).
      setPegada(rFila.top <= tope + encabezado && detalle.getBoundingClientRect().bottom > limite + alto);
    };
    medir();
    window.addEventListener("scroll", medir, { passive: true, capture: true });
    window.addEventListener("resize", medir);
    return () => {
      window.removeEventListener("scroll", medir, { capture: true } as any);
      window.removeEventListener("resize", medir);
      if (copiaRotulosRef.current) copiaRotulosRef.current.style.visibility = "";
    };
  }, [abierta, relaciones]);

  // El clon del encabezado de las relaciones: se rearma en cada render mientras está pegado (es chico).
  useLayoutEffect(() => {
    const destino = rotulosRef.current, original = copiaRotulosRef.current;
    if (!destino || !original) return;
    const clon = original.cloneNode(true) as HTMLElement;
    clon.classList.remove("sticky");
    clon.style.top = "";
    clon.style.visibility = "";
    destino.replaceChildren(clon);
    clon.scrollLeft = original.scrollLeft;
  });

  /*
    LAS CELDAS DE LA FILA DE UNA PERSONA: las usan la fila de la tabla y su copia fija de arriba (06/12/2026, pedido del
    usuario: «usar como sticky la misma fila, no cambiarla»), así las dos son idénticas.
  */
  const celdasDeFila = (f: AntiguedadFila, desplegada: boolean) => (
    <>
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
      {/*
        TIPO DE CONTRATO (06/12/2026, pedido del usuario): el de su relación más reciente en ARCA (la abierta si
        hay). Modalidad de contrato (el tipo corto y, abajo, el texto de ARCA) y modalidad de liquidación en
        columnas separadas (06/12/2026, pedido del usuario).
      */}
      <td className={`${td} max-w-[260px]`}>
        {f.ultimaRelacion ? (
          <div title={`${f.ultimaRelacion.abierta ? "Relación abierta" : "Última relación (cerrada)"}${!empresaCuit && f.ultimaRelacion.empleadoraCuit ? ` · ${razonSocialDe(f.ultimaRelacion.empleadoraCuit)}` : ""}${f.ultimaRelacion.inicio ? ` · desde ${fechaCorta(f.ultimaRelacion.inicio)}` : ""}`}>
            <p className={`font-medium ${f.ultimaRelacion.abierta ? "text-gray-900 dark:text-gray-100" : "text-gray-500 dark:text-gray-400"}`}>{f.ultimaRelacion.tipo}</p>
            {f.ultimaRelacion.modalidad && <p className="text-[11px] leading-snug text-gray-400 truncate">{f.ultimaRelacion.modalidad}</p>}
          </div>
        ) : (
          <span className="text-gray-400">—</span>
        )}
      </td>
      <td className={`${td} whitespace-nowrap ${f.ultimaRelacion && !f.ultimaRelacion.abierta ? "text-gray-500 dark:text-gray-400" : ""}`}>{f.ultimaRelacion?.liquidacion || <span className="text-gray-400">—</span>}</td>
      {/*
        ÚLTIMO CONTRATO EN WEPRODU (06/12/2026, pedido del usuario), como en Contratos: vigente o no, y desde/hasta.
        Es el que rige en cualquier proyecto; sin usuario con ese CUIL o sin contratos, «—».
      */}
      <td className={`${td} whitespace-nowrap text-xs`}>
        {f.ultimoContrato ? (
          <div className="flex flex-col gap-1" title={f.ultimoContrato.tipo || undefined}>
            <span className={`inline-flex w-fit items-center rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${f.ultimoContrato.vigente ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"}`}>{f.ultimoContrato.vigente ? "Vigente" : "No vigente"}</span>
            <span className="text-gray-500 dark:text-gray-400"><span className="text-gray-400">Alta:</span> {fechaCorta(f.ultimoContrato.alta)}</span>
            <span className="text-gray-500 dark:text-gray-400"><span className="text-gray-400">Baja:</span> {f.ultimoContrato.baja ? fechaCorta(f.ultimoContrato.baja) : "Sin fecha de fin"}</span>
          </div>
        ) : (
          // Sin último contrato, se dice por qué (06/12/2026): no hay usuario con ese CUIL, o no tiene contratos.
          <span className="text-gray-400" title={f.enWeprodu === "sin_contratos" ? "La persona está en WeProdu pero no tiene contratos cargados" : "No hay ningún usuario de WeProdu con este CUIL: está sólo en ARCA"}>
            {f.enWeprodu === "sin_contratos" ? "Sin contratos en WeProdu" : "Sin usuario en WeProdu"}
          </span>
        )}
      </td>
      <td className={`${td} whitespace-nowrap`}>{fechaCorta(f.primeraAlta)}</td>
      {/*
        LA ANTIGÜEDAD POR EMPRESA (06/12/2026, pedido del usuario: «por empresa, no por años»): los días trabajados en
        cada empleadora, la más reciente primero; en gris la que ya está cerrada. La de vacaciones es de una sola
        empleadora, así que el total sumado entre empresas no dice nada. El orden de la columna sigue siendo por la
        antigüedad total.
      */}
      <td className={`${td} whitespace-nowrap`}>
        {(f.porEmpresa || []).length ? (
          <div className="space-y-1">
            {(f.porEmpresa || []).map((e) => (
              <div key={e.cuit} title={`Desde ${fechaCorta(e.primeraAlta)}${e.abierta ? " · sigue abierta" : ` · hasta ${fechaCorta(e.ultimaFecha)}`}`}>
                <span className={`text-xs font-semibold ${e.abierta ? "text-gray-900 dark:text-gray-100" : "text-gray-500 dark:text-gray-400"}`}>{corta(razonSocialDe(e.cuit))}</span>{" "}
                <span className={e.abierta ? "" : "text-gray-500 dark:text-gray-400"}>{anios(e.anios)}</span>
                <span className="block text-[11px] text-gray-400">{dias(e.dias)}</span>
              </div>
            ))}
          </div>
        ) : (
          <>{anios(f.antiguedadDesdePrimeraAlta.anios)}<span className="block text-[11px] text-gray-400">{dias(f.antiguedadDesdePrimeraAlta.dias)}</span></>
        )}
      </td>
      <td className={`${td} whitespace-nowrap`}>{anios(f.aniosTrabajados)}<span className="block text-[11px] text-gray-400">{dias(f.diasTrabajados)}</span></td>
      <td className={`${td} text-center`}>{f.cantidadContratos}</td>
      <td className={`${td} whitespace-nowrap`}>{fechaCorta(f.ultimaFecha)}</td>
    </>
  );

  const botonSub = (id: SubPestana, texto: string) => (
    <button type="button" onClick={() => setSub(id)} className={`px-3 py-1.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${sub === id ? "border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400" : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"}`}>
      {texto}
    </button>
  );

  return (
    <div className="space-y-6">
      <div className="flex gap-1 border-b border-gray-200 dark:border-gray-700">
        {botonSub("contratos", "Contratos")}
        {botonSub("sincronizacion", "Sincronización ARCA")}
      </div>

      {/* La sincronización: el mismo encabezado que Gestión › Bajas ARCA (`EncabezadoSincronizacionArca`). */}
      {/* Montado aunque no se vea: si una sincronización termina mientras se mira «Contratos», la tabla igual se recarga. */}
      <div className={sub === "sincronizacion" ? "" : "hidden"}>
        <EncabezadoSincronizacionArca onEstado={setEstado} onSincronizada={() => void cargarFilas()} />
      </div>

      {sub === "contratos" && (
      <>

      {/* Filtros */}
      <SearchAndFilters
        searchTerm={q}
        onSearchChange={setQ}
        searchPlaceholder="Buscar por apellido o CUIL…"
        selectFilters={[{ label: "Empresa", value: empresaCuit, onChange: setEmpresaCuit, placeholder: "Todas las empresas (global)", options: empresas.map((e) => ({ value: e.cuit, label: e.razonSocial })) }]}
        radioFilters={[
          {
            label: "Último contrato en WeProdu",
            value: contrato,
            onChange: setContrato,
            options: [
              { label: "Vigente", value: "vigente" },
              { label: "No vigente", value: "no_vigente" },
              { label: "Sin contrato en WeProdu", value: "sin_contrato" },
              { label: "Todos", value: "" },
            ],
          },
          {
            label: "Relación en ARCA",
            value: relacion,
            onChange: setRelacion,
            options: [
              { label: "Activa", value: "activa" },
              { label: "Cerrada", value: "cerrada" },
              { label: "Todas", value: "" },
            ],
          },
        ]}
        multiSelectFilters={[
          { label: "Modalidad de contrato", values: tipos, onChange: setTipos, placeholder: "Todas las modalidades", options: opciones.tipos.map((t) => ({ value: t, label: t })) },
          { label: "Mod. liquidación", values: liquidaciones, onChange: setLiquidaciones, placeholder: "Todas", options: opciones.liquidaciones.map((t) => ({ value: t, label: t })) },
        ]}
      />
      <div className="flex flex-wrap items-center gap-3">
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
              <div style={{ top: altoEncabezado }} className="relative">
              {/* La MISMA fila (`celdasDeFila`), con los anchos de columna de la real y su mismo corrimiento lateral. */}
              <div className="overflow-hidden border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm">
                <table className="table-fixed" style={{ width: copiaFila.ancho || undefined, marginLeft: copiaFila.x }}>
                  <colgroup>
                    {copiaFila.anchos.map((w, i) => <col key={i} style={{ width: w }} />)}
                  </colgroup>
                  <tbody>
                    <tr style={{ height: altoFila || undefined }} className="cursor-pointer" title="Cerrar" onClick={() => { void toggleFila(f.cuil); filaAbiertaRef.current?.scrollIntoView({ block: "center" }); }}>
                      {celdasDeFila(f, true)}
                    </tr>
                  </tbody>
                </table>
              </div>
              {rotulosPegados && (
                <div style={{ height: altoRotulos || undefined }} className="relative overflow-hidden bg-white dark:bg-gray-900">
                  <div ref={rotulosRef} style={{ left: rotulosCaja.x, width: rotulosCaja.ancho || undefined }} className="absolute inset-y-0" />
                </div>
              )}
              </div>
            );
          })()}
        </div>
        <TablaConEncabezadoFijo className="rounded-xl border border-gray-200 dark:border-gray-700" tabla="min-w-full">
          <thead>
            <tr>
              <th className={th}><BotonOrden columna="colaborador" orden={orden} onAlternar={alternar}>Colaborador</BotonOrden></th>
              {!empresaCuit && <th className={th}>Empresas</th>}
              <th className={th}>Modalidad de contrato</th>
              <th className={th}>Mod. liquidación</th>
              <th className={th}>Último contrato</th>
              <th className={th}><BotonOrden columna="primeraAlta" orden={orden} onAlternar={alternar}>Primera alta</BotonOrden></th>
              <th className={th}><BotonOrden columna="antiguedad" orden={orden} onAlternar={alternar}>Antigüedad</BotonOrden></th>
              <th className={th}><BotonOrden columna="trabajados" orden={orden} onAlternar={alternar}>Trabajados</BotonOrden></th>
              <th className={th}><BotonOrden columna="contratos" orden={orden} onAlternar={alternar}># Contratos</BotonOrden></th>
              <th className={th}><BotonOrden columna="ultima" orden={orden} onAlternar={alternar}>Última fecha</BotonOrden></th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => {
              const clave = `${f.cuil}|${f.empleadoraCuit || ""}`;
              const desplegada = abierta === f.cuil;
              const rel = relaciones[f.cuil];
              return (
                <React.Fragment key={clave}>
                  <tr ref={desplegada ? filaAbiertaRef : undefined} className="border-t border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/50 cursor-pointer" onClick={() => void toggleFila(f.cuil)}>
                    {celdasDeFila(f, desplegada)}
                  </tr>
                  {desplegada && (
                    <tr ref={detalleRef} className="bg-gray-50 dark:bg-gray-900/40">
                      {/* De borde a borde, sin margen (06/12/2026, pedido del usuario): así los títulos de las relaciones van de punta a punta, en la tabla y fijos arriba. */}
                      <td colSpan={empresaCuit ? 9 : 10} className="p-0">
                        {rel === "cargando" || !rel ? (
                          <span className="block px-6 py-3 text-xs text-gray-500"><FontAwesomeIcon icon={faSpinner} spin /> Cargando relaciones…</span>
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
      {!cargando && <Paginador pagina={pagina} totalPaginas={totalPaginas} total={total} desde={(pagina - 1) * POR_PAGINA} mostrados={filas.length} onPagina={setPagina} />}
      </>
      )}
    </div>
  );
};

export default AntiguedadArcaTab;
