import React, { useCallback, useEffect, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faSpinner, faCircleInfo, faEye } from "@fortawesome/free-solid-svg-icons";
import { Modal } from "../ui/Modal";
import { BadgeCentroCosto } from "../ui/BadgeCentroCosto";
import { arcaRelacionesAPI, type AntiguedadFila, type EmpresaConCuit, type EstadoSyncRelaciones, type RelacionLaboral } from "../../api/arcaRelaciones";
import { BotonOrden, useOrden } from "../ui/OrdenTabla";
import { Paginador } from "../contratos/ContractBulkTabs";
import { SearchAndFilters } from "../ui/SearchAndFilters";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { sweetAlert } from "../../utils/sweetAlert";
import { antiguedadPorEmpresa, fechaCortaArca, TablaRelacionesArca } from "./TablaRelacionesArca";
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
const corta = (razonSocial: string) => razonSocial.replace(/\s+S\.?\s*R\.?\s*L\.?.*$/i, "").replace(/\s+S\.?\s*A\.?$/i, "").trim() || razonSocial;

/**
 * LA ANTIGÜEDAD DE UNA EMPRESA, PROLIJA (06/12/2026, pedido del usuario): el nombre corto de la empleadora a la izquierda
 * (siempre del mismo ancho, así las filas quedan alineadas), los años y, debajo, los días. En gris si ya está cerrada.
 */
const LineaAntiguedad: React.FC<{ empresa: string; anios: number; dias: number; abierta: boolean; title?: string }> = ({ empresa, anios: a, dias: d, abierta, title }) => (
  <div className="grid grid-cols-[3.5rem_auto] items-baseline gap-x-2" title={title}>
    <span className={`truncate text-[10px] font-bold uppercase tracking-wide ${abierta ? "text-gray-600 dark:text-gray-300" : "text-gray-400 dark:text-gray-500"}`}>{empresa}</span>
    <span className={`whitespace-nowrap ${abierta ? "text-gray-900 dark:text-gray-100" : "text-gray-500 dark:text-gray-400"}`}>{anios(a)}</span>
    <span />
    <span className="whitespace-nowrap text-[11px] text-gray-400">{dias(d)}</span>
  </div>
);

const th = "px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900 text-left";
/*
  LAS COLUMNAS FIJAS (ver `.fija-izq` en index.css): ancho fijo y corrimiento = la suma de los anchos de las de su izquierda.
  Si se cambia un ancho, hay que correr los `left` de las que siguen.
*/
const FIJA_COLABORADOR = "fija-izq fija-izq-primera left-0 w-[13rem] min-w-[13rem] max-w-[13rem]";
const FIJA_MODALIDAD = "fija-izq left-[13rem] w-[10rem] min-w-[10rem] max-w-[10rem] !whitespace-normal";
const FIJA_PROXIMO = "fija-izq fija-izq-ultima left-[23rem] w-[11rem] min-w-[11rem] max-w-[11rem] !whitespace-normal";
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
    EL DETALLE DE UNA PERSONA, EN UN MODAL (06/12/2026, pedido del usuario: «en vez de un accordion, un botón de ver detalle
    que abra un modal con la tabla de cuenta, empleadora, etc. y los datos fijos del colaborador como header»). Reemplaza
    al desplegable con su fila fija y la copia de los títulos, que se rompían al hacer scroll. En el modal el encabezado
    no se mueve (los datos del colaborador) y la tabla de relaciones scrollea en el cuerpo, con su encabezado pegado arriba.
  */
  const abierto = abierta ? filas.find((x) => x.cuil === abierta) || null : null;

  /*
    «SIGUE / NO SIGUE» EN LA RAZÓN SOCIAL (06/12/2026, pedido del usuario): para que, cuando haya que hacerle el próximo
    contrato, se sepa si sigue. «No sigue» pide el motivo. Tocar la decisión que ya está la deshace. No cambia contratos
    ni ARCA: la escalera la muestra como alerta al armar el próximo contrato con esa empleadora.
  */
  const decidir = async (f: AntiguedadFila, decision: "sigue" | "no_sigue") => {
    const c = f.continuidad;
    if (!c?.empresaCuit) return;
    const empresa = razonSocialDe(c.empresaCuit);
    let motivo = "";
    let nueva: "sigue" | "no_sigue" | null = decision;
    if (c.decision === decision) {
      const ok = await sweetAlert.confirm("Deshacer la decisión", `${f.apellidoNombre} queda sin decisión en ${empresa}.`, "Sí, deshacer");
      if (!ok.isConfirmed) return;
      nueva = null;
    } else if (decision === "sigue") {
      const ok = await sweetAlert.confirm(`Sigue en ${empresa}`, `${f.apellidoNombre}: cuando haya que hacerle el próximo contrato en ${empresa}, queda indicado que sigue.`, "Sí, sigue");
      if (!ok.isConfirmed) return;
    } else if (decision === "no_sigue") {
      const res = await sweetAlert.prompt(`No sigue en ${empresa}`, {
        text: `${f.apellidoNombre}: cuando haya que hacerle el próximo contrato en ${empresa}, la plataforma va a avisar que no se recomienda renovarlo. ¿Por qué?`,
        placeholder: "Ej.: llega a los 24 meses y no se lo pasa a tiempo indeterminado",
        confirmText: "No sigue",
        multilinea: true,
        mensajeVacio: "Escribí el motivo: queda registrado junto con quién lo decidió.",
      });
      if (!res.isConfirmed) return;
      motivo = String(res.value || "").trim();
    }
    try {
      await arcaRelacionesAPI.continuidad({ cuil: f.cuil, empresaCuit: c.empresaCuit, decision: nueva, motivo });
      await cargarFilas();
    } catch (err: any) {
      sweetAlert.error("No se pudo guardar", err?.response?.data?.error || err?.message || "");
    }
  };

  /*
    LAS CELDAS DE LA FILA DE UNA PERSONA: las usan la fila de la tabla y su copia fija de arriba (06/12/2026, pedido del
    usuario: «usar como sticky la misma fila, no cambiarla»), así las dos son idénticas.
  */
  const celdasDeFila = (f: AntiguedadFila) => (
    <>
      {/*
        TRES COLUMNAS FIJAS A LA IZQUIERDA (06/12/2026, pedido del usuario): Colaborador, Mod. Contrato y Prox. Contr. Sugerido,
        con anchos fijos (de eso sale el corrimiento de cada una: ver FIJA_*). Con el scroll lateral no se pierde de quién es
        la fila ni qué contrato le toca.
      */}
      <td className={`${td} ${FIJA_COLABORADOR}`}>
        <div className="flex items-center gap-2">
          <div>
            <p className="font-medium text-gray-900 dark:text-gray-100">{f.apellidoNombre || "—"}</p>
            <p className="text-xs text-gray-500 font-mono">{fmtCuil(f.cuil)}{f.tieneRelacionAbierta && <span className="ml-2 px-1.5 rounded bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300 text-[10px] font-bold uppercase">activa</span>}</p>
          </div>
        </div>
      </td>
      {/*
        TIPO DE CONTRATO (06/12/2026, pedido del usuario): el de su relación más reciente en ARCA (la abierta si
        hay). Modalidad de contrato (el tipo corto y, abajo, el texto de ARCA) y modalidad de liquidación en
        columnas separadas (06/12/2026, pedido del usuario).
      */}
      <td className={`${td} ${FIJA_MODALIDAD}`}>
        {f.ultimaRelacion ? (
          <div title={`${f.ultimaRelacion.abierta ? "Relación abierta" : "Última relación (cerrada)"}${!empresaCuit && f.ultimaRelacion.empleadoraCuit ? ` · ${razonSocialDe(f.ultimaRelacion.empleadoraCuit)}` : ""}${f.ultimaRelacion.inicio ? ` · desde ${fechaCorta(f.ultimaRelacion.inicio)}` : ""}`}>
            <p className={`font-medium ${f.ultimaRelacion.abierta ? "text-gray-900 dark:text-gray-100" : "text-gray-500 dark:text-gray-400"}`}>{f.ultimaRelacion.tipo}</p>
            {f.ultimaRelacion.modalidad && <p className="text-[11px] leading-snug text-gray-400 truncate">{f.ultimaRelacion.modalidad}</p>}
          </div>
        ) : (
          <span className="text-gray-400">—</span>
        )}
      </td>
      {/*
        EL PRÓXIMO CONTRATO SUGERIDO (06/12/2026, pedido del usuario): la escalera aplicada al último contrato, como si se lo
        renovara. Con «No sigue» decidido, eso va primero y en rojo.
      */}
      <td className={`${td} text-xs ${FIJA_PROXIMO}`}>
        {f.continuidad?.decision === "no_sigue" ? (
          <span className="font-semibold text-red-600 dark:text-red-400" title={f.continuidad.motivo}>No sigue en {corta(razonSocialDe(f.continuidad.empresaCuit))}</span>
        ) : f.proximoSugerido ? (
          <div title={[f.proximoSugerido.motivo, ...f.proximoSugerido.alertas.map((a) => a.texto)].filter(Boolean).join("\n")}>
            {f.proximoSugerido.resultado === "indeterminado" ? (
              <span className="font-semibold text-amber-600 dark:text-amber-400">Tiempo indeterminado</span>
            ) : (
              <>
                {/* En renglones cortos (06/12/2026): en una sola línea las fechas se salían de la columna, que es angosta y fija. */}
                <span className="block font-semibold leading-snug text-gray-900 dark:text-gray-100">{f.proximoSugerido.tipoNombre || "Plazo fijo"}</span>
                {f.proximoSugerido.plazoMeses ? <span className="block text-gray-600 dark:text-gray-300">{f.proximoSugerido.plazoMeses} {f.proximoSugerido.plazoMeses === 1 ? "mes" : "meses"}</span> : null}
                {f.proximoSugerido.inicio && f.proximoSugerido.fin && (
                  <span className="block text-[11px] text-gray-500 dark:text-gray-400">
                    {fechaCorta(f.proximoSugerido.inicio)}
                    <br />→ {fechaCorta(f.proximoSugerido.fin)}
                  </span>
                )}
              </>
            )}
            {f.continuidad?.decision === "sigue" && <span className="block text-[11px] font-semibold text-green-600 dark:text-green-400">Sigue (decidido)</span>}
          </div>
        ) : (
          <span className="text-gray-400">—</span>
        )}
      </td>
      {!empresaCuit && <td className={`${td} text-xs`}>{f.empresas.map(razonSocialDe).join(" · ")}</td>}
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
      {/* EL PROYECTO DEL ÚLTIMO CONTRATO (06/12/2026), con el centro de costo adelante, como en Contratos. */}
      <td className={`${td} whitespace-nowrap`}>
        {f.ultimoContrato?.proyecto ? (
          <span className="inline-flex items-center gap-1.5">
            <BadgeCentroCosto codigo={f.ultimoContrato.proyecto.centroCosto} />
            {f.ultimoContrato.proyecto.nombre || "—"}
          </span>
        ) : (
          <span className="text-gray-400">—</span>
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
          <div className="space-y-1.5">
            {(f.porEmpresa || []).map((e) => (
              <LineaAntiguedad key={e.cuit} empresa={corta(razonSocialDe(e.cuit))} anios={e.anios} dias={e.dias} abierta={e.abierta} title={`${razonSocialDe(e.cuit)} · desde ${fechaCorta(e.primeraAlta)}${e.abierta ? " · sigue abierta" : ` · hasta ${fechaCorta(e.ultimaFecha)}`}`} />
            ))}
          </div>
        ) : f.empresas.length === 1 ? (
          // Sin el detalle del server, con una sola empleadora el total ES el de esa empresa: se dice de cuál.
          <LineaAntiguedad empresa={corta(razonSocialDe(f.empresas[0]))} anios={f.aniosTrabajados} dias={f.diasTrabajados} abierta={f.tieneRelacionAbierta} title={`${razonSocialDe(f.empresas[0])} · desde ${fechaCorta(f.primeraAlta)}${f.tieneRelacionAbierta ? " · sigue abierta" : ` · hasta ${fechaCorta(f.ultimaFecha)}`}`} />
        ) : (
          // Varias empleadoras y el server todavía no manda el detalle: el total, dicho como tal (el detalle está en «Ver detalle»).
          <LineaAntiguedad empresa="Todas" anios={f.aniosTrabajados} dias={f.diasTrabajados} abierta={f.tieneRelacionAbierta} title={`Todas las empleadoras juntas (${f.empresas.map(razonSocialDe).join(", ")}). El detalle por empresa está en «Ver detalle».`} />
        )}
      </td>
      <td className={`${td} whitespace-nowrap`}>{anios(f.aniosTrabajados)}<span className="block text-[11px] text-gray-400">{dias(f.diasTrabajados)}</span></td>
      <td className={`${td} text-center`}>{f.cantidadContratos}</td>
      <td className={`${td} whitespace-nowrap`}>{fechaCorta(f.ultimaFecha)}</td>
      <td className="px-4 py-3">
        {/*
          ACCIONES (06/12/2026, pedido del usuario): primero el ojo (ver detalle); después «Sigue» en verde y «No sigue» en rojo,
          con los colores de aprobar / rechazar de Solicitudes pero con texto, para que sea bien claro. Las dos piden confirmación.
          La decisión tomada se ve rellena; tocarla de nuevo la deshace.
        */}
        <div className="flex items-center gap-1.5">
        <button type="button" onClick={(e) => { e.stopPropagation(); void toggleFila(f.cuil); }} title="Ver detalle" aria-label="Ver detalle" className="h-8 w-8 rounded flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors">
          <FontAwesomeIcon icon={faEye} className="h-4 w-4" />
        </button>
        {f.continuidad?.empresaCuit && (
          <>
            <button type="button" onClick={(e) => { e.stopPropagation(); void decidir(f, "sigue"); }} aria-label="Sigue" title={`Sigue en ${razonSocialDe(f.continuidad.empresaCuit)} en el próximo contrato${f.continuidad.decision === "sigue" ? " (decidido; click para deshacer)" : ""}`} className={`h-8 px-3 rounded transition-colors flex items-center justify-center text-xs font-bold whitespace-nowrap ${f.continuidad.decision === "sigue" ? "bg-green-600 text-white hover:bg-green-700" : "bg-green-100 text-green-700 hover:bg-green-200 dark:bg-green-900/30 dark:text-green-400 dark:hover:bg-green-900/50"}`}>
              Sigue
            </button>
            <button type="button" onClick={(e) => { e.stopPropagation(); void decidir(f, "no_sigue"); }} aria-label="No sigue" title={`No sigue en ${razonSocialDe(f.continuidad.empresaCuit)} en el próximo contrato${f.continuidad.decision === "no_sigue" ? ` (decidido: «${f.continuidad.motivo}»; click para deshacer)` : ""}`} className={`h-8 px-3 rounded transition-colors flex items-center justify-center text-xs font-bold whitespace-nowrap ${f.continuidad.decision === "no_sigue" ? "bg-red-600 text-white hover:bg-red-700" : "bg-red-100 text-red-700 hover:bg-red-200 dark:bg-red-900/30 dark:text-red-400 dark:hover:bg-red-900/50"}`}>
              No sigue
            </button>
          </>
        )}
        </div>
      </td>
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
        <TablaConEncabezadoFijo className="rounded-xl border border-gray-200 dark:border-gray-700" tabla="min-w-full">
          <thead>
            <tr>
              <th className={`${th} ${FIJA_COLABORADOR}`}><BotonOrden columna="colaborador" orden={orden} onAlternar={alternar}>Colaborador</BotonOrden></th>
              <th className={`${th} ${FIJA_MODALIDAD}`} title="Modalidad de contrato de su relación más reciente en ARCA">Mod. Contrato</th>
              <th className={`${th} ${FIJA_PROXIMO}`} title="Próximo contrato sugerido según la escalera de contratación (Configuración › Contratos › Escalera), como si se renovara el último contrato">Prox. Contr. Sugerido</th>
              {!empresaCuit && <th className={th}>Empresas</th>}
              <th className={th}>Mod. liquidación</th>
              <th className={th}>Último contrato</th>
              <th className={th} title="El proyecto del último contrato en WeProdu">Proyecto</th>
              <th className={th}><BotonOrden columna="primeraAlta" orden={orden} onAlternar={alternar}>Primera alta</BotonOrden></th>
              <th className={th}><BotonOrden columna="antiguedad" orden={orden} onAlternar={alternar}>Antigüedad</BotonOrden></th>
              <th className={th}><BotonOrden columna="trabajados" orden={orden} onAlternar={alternar}>Trabajados</BotonOrden></th>
              <th className={th}><BotonOrden columna="contratos" orden={orden} onAlternar={alternar}># Contratos</BotonOrden></th>
              <th className={th}><BotonOrden columna="ultima" orden={orden} onAlternar={alternar}>Última fecha</BotonOrden></th>
              <th className={`${th} col-acciones`}>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => {
              const clave = `${f.cuil}|${f.empleadoraCuit || ""}`;
              return (
                <tr key={clave} className="group border-t border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/50 cursor-pointer" onClick={() => void toggleFila(f.cuil)}>
                  {celdasDeFila(f)}
                </tr>
              );
            })}
          </tbody>
        </TablaConEncabezadoFijo>
        </>
      )}
      {!cargando && <Paginador pagina={pagina} totalPaginas={totalPaginas} total={total} desde={(pagina - 1) * POR_PAGINA} mostrados={filas.length} onPagina={setPagina} />}
      {abierto && (() => {
        const rel = relaciones[abierto.cuil];
        // La antigüedad por empresa: la del server o, si no la mandó, la cuenta sobre las relaciones ya cargadas.
        const porEmpresaDetalle = (abierto.porEmpresa || []).length ? abierto.porEmpresa || [] : Array.isArray(rel) ? antiguedadPorEmpresa(rel) : [];
        const dato = (rotulo: string, valor: React.ReactNode) => (
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">{rotulo}</p>
            <div className="text-sm text-gray-900 dark:text-gray-100">{valor}</div>
          </div>
        );
        return (
          <Modal
            isOpen
            onClose={() => setAbierta(null)}
            size="95"
            title={abierto.apellidoNombre || fmtCuil(abierto.cuil)}
            subtitle={
              <div className="space-y-3">
                <p className="text-sm text-gray-500 font-mono">
                  {fmtCuil(abierto.cuil)}
                  {abierto.tieneRelacionAbierta && <span className="ml-2 px-1.5 rounded bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300 text-[10px] font-bold uppercase font-sans">activa</span>}
                </p>
                <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4 xl:grid-cols-7">
                  {dato("Empresas", abierto.empresas.map(razonSocialDe).join(" · ") || "—")}
                  {dato("Modalidad de contrato", abierto.ultimaRelacion ? (
                    <span title={abierto.ultimaRelacion.modalidad}>
                      {abierto.ultimaRelacion.tipo}
                      {abierto.ultimaRelacion.modalidad && abierto.ultimaRelacion.modalidad !== abierto.ultimaRelacion.tipo && <span className="block text-[11px] leading-snug text-gray-500">{abierto.ultimaRelacion.modalidad}</span>}
                    </span>
                  ) : "—")}
                  {dato("Mod. liquidación", abierto.ultimaRelacion?.liquidacion || "—")}
                  {dato("Último contrato", abierto.ultimoContrato ? (
                    <span>
                      <span className={`mr-1 inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${abierto.ultimoContrato.vigente ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"}`}>{abierto.ultimoContrato.vigente ? "Vigente" : "No vigente"}</span>
                      {fechaCorta(abierto.ultimoContrato.alta)} → {abierto.ultimoContrato.baja ? fechaCorta(abierto.ultimoContrato.baja) : "sin fin"}
                    </span>
                  ) : abierto.enWeprodu === "sin_contratos" ? "Sin contratos en WeProdu" : "Sin usuario en WeProdu")}
                  {dato("Primera alta", fechaCorta(abierto.primeraAlta))}
                  {dato("Antigüedad por empresa", porEmpresaDetalle.length ? (
                    <div className="space-y-1.5">
                      {porEmpresaDetalle.map((e) => {
                        const corte = (e as { corte?: { fecha: string; motivo: string; diasDescontados: number; contratosDescontados: number } | null }).corte;
                        return (
                          <div key={e.cuit}>
                            <LineaAntiguedad empresa={corta(razonSocialDe(e.cuit))} anios={e.anios} dias={e.dias} abierta={e.abierta} title={`${razonSocialDe(e.cuit)} · desde ${fechaCorta(e.primeraAlta)}${e.abierta ? " · sigue abierta" : ` · hasta ${fechaCorta(e.ultimaFecha)}`}`} />
                            {/* El corte (10/12/2026): terminó un contrato indeterminado y lo anterior no cuenta. */}
                            {corte && (
                              <p className="mt-0.5 max-w-[16rem] whitespace-normal text-[11px] leading-snug text-amber-600 dark:text-amber-400" title={corte.motivo}>
                                Cuenta desde el {fechaCorta(new Date(Date.parse(`${corte.fecha}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10))}: el {fechaCorta(corte.fecha)} terminó un contrato indeterminado. No cuentan {dias(corte.diasDescontados)} ({corte.contratosDescontados} contrato{corte.contratosDescontados === 1 ? "" : "s"}).
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : <span className="text-gray-500">Cargando…</span>)}
                  {dato("Trabajados · contratos", `${dias(abierto.diasTrabajados)} · ${abierto.cantidadContratos}`)}
                </div>
              </div>
            }
          >
            {rel === "cargando" || !rel ? (
              <span className="block py-6 text-center text-xs text-gray-500"><FontAwesomeIcon icon={faSpinner} spin /> Cargando relaciones…</span>
            ) : (
              <TablaRelacionesArca relaciones={rel} razonSocialDe={razonSocialDe} onExcluir={excluirRelacion} />
            )}
          </Modal>
        );
      })()}
      </>
      )}
    </div>
  );
};

export default AntiguedadArcaTab;
