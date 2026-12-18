import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPaperPlane, faSpinner, faUmbrellaBeach, faShoppingCart, faScaleBalanced, faRotateRight, faBullhorn, faFileSignature, faFilePdf, faTrash } from "@fortawesome/free-solid-svg-icons";
import { PageLayout } from "../components/ui/PageLayout";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { ContractDropboxTab } from "../components/contratos/ContractDropboxTabs";
import { GenerarMenu } from "../components/contratos/ContractBulkTabs";
import { PasoDelFlujoFirma } from "../components/firmas/PasoDelFlujoFirma";
import { StatusBadge } from "../components/ui/StatusBadge";
import { estadosFirmaAPI, type ItemParaGenerar } from "../api/estadosFirma";
import { firmaDigitalAPI } from "../api/firmaDigital";
import { useFlujoFirmaStore } from "../stores/flujoFirmaStore";
import { sweetAlert } from "../utils/sweetAlert";
import { pasoDeRuta, tituloDelFlujo, type EntidadFlujo } from "../config/flujoFirma";

/**
 * LAS BANDEJAS 2 A 5 DEL FLUJO DE VACACIONES, PEDIDOS Y COMPENSATORIOS (08/12/2026, «el mismo flujo que Contratos»). La 1
 * (Solicitudes) es la pantalla de solicitudes de siempre. Ver `config/flujoFirma.ts`.
 *   · Generar documentos: lo aprobado que requiere firma y todavía no está en Dropbox Sign → «Enviar al Outbox».
 *   · Para firmar / Enviado a la firma / Firmados: la misma bandeja de Dropbox Sign que Contratación, con los
 *     archivos de este circuito (-VAC- / -ORD- / -COMP-).
 */
const ICONO_ENTIDAD = { vacacion: faUmbrellaBeach, pedido: faShoppingCart, compensatorio: faScaleBalanced };
const COLUMNA_DETALLE: Record<EntidadFlujo, string> = { vacacion: "Período", pedido: "Categoría", compensatorio: "Días" };
const LABEL_GENERAR: Record<EntidadFlujo, string> = { vacacion: "Solicitud", pedido: "Pedido", compensatorio: "Compensatorio" };
const detalleDe = (entidad: EntidadFlujo, d: ItemParaGenerar["detalle"]): string =>
  entidad === "vacacion"
    ? `${fechaCorta(d.desde)} → ${fechaCorta(d.hasta)} (${d.dias ?? "—"} días)`
    : entidad === "compensatorio"
      ? `${(d.fechas || []).map(fechaCorta).join(", ") || "—"} (${d.dias ?? "—"} ${d.dias === 1 ? "día" : "días"})`
      : d.categoria || "—";
const fechaCorta = (v?: string | null) => (v ? new Date(v).toLocaleDateString("es-AR", { timeZone: "UTC" }) : "—");

const GenerarDocumentos: React.FC<{ entidad: EntidadFlujo; onCount: (n: number) => void }> = ({ entidad, onCount }) => {
  const [items, setItems] = useState<ItemParaGenerar[]>([]);
  const [cargando, setCargando] = useState(true);
  const [seleccion, setSeleccion] = useState<Set<string>>(new Set());
  const [enviando, setEnviando] = useState(false);
  const [generando, setGenerando] = useState(false);
  /** La empresa elegida por fila (sin elegir: la del contrato, `empresa.porDefecto`). */
  const [empresaDe, setEmpresaDe] = useState<Record<string, string>>({});
  const [generandoId, setGenerandoId] = useState<string | null>(null);
  /** Generar uno con la empresa elegida en el botón (como «Generar Contrato · empresa» de contratos). */
  const generarCon = async (id: string, empresaId?: string) => {
    setGenerandoId(id);
    try {
      const r = await estadosFirmaAPI.generarDocumento(entidad, [id], empresaId || items.find((x) => x._id === id)?.empresa.porDefecto || null);
      const falla = r.resultados.find((x) => !x.ok);
      if (falla) sweetAlert.error("No se generó", falla.error || "");
      if (empresaId) setEmpresaDe((p) => ({ ...p, [id]: empresaId }));
      await cargar();
    } catch (e: any) {
      sweetAlert.error("No se generó", e?.response?.data?.error || "");
    } finally {
      setGenerandoId(null);
    }
  };
  const quitarDoc = async (id: string) => {
    const ok = await sweetAlert.confirm("Eliminar el documento generado", "Se borra el PDF generado y se puede volver a generar (por ejemplo, para elegir otra empresa).", "Sí, eliminar", "Cancelar");
    if (!ok.isConfirmed) return;
    setGenerandoId(id);
    try {
      await estadosFirmaAPI.quitarDocumento(entidad, id);
      await cargar();
    } catch (e: any) {
      sweetAlert.error("No se eliminó", e?.response?.data?.error || "");
    } finally {
      setGenerandoId(null);
    }
  };
  const recargarMenu = useFlujoFirmaStore((s) => s.cargar);
  /** La automatización de contratos, que también genera y manda esto (estado para el aviso de arriba). */
  const [auto, setAuto] = useState<{ activa: boolean; cadaMinutos: number; proximaAt: string | null } | null>(null);
  useEffect(() => {
    firmaDigitalAPI
      .automatizacion()
      .then((a) => setAuto(a.generacionDocumentos ? { activa: a.generacionDocumentos.activa, cadaMinutos: a.generacionDocumentos.cadaMinutos, proximaAt: a.generacionDocumentos.proximaAt } : null))
      .catch(() => setAuto(null));
  }, []);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const l = await estadosFirmaAPI.paraGenerar(entidad);
      setItems(l);
      onCount(l.length);
      setSeleccion(new Set());
    } catch (e: any) {
      sweetAlert.error("No se pudo cargar", e?.response?.data?.error || "");
    } finally {
      setCargando(false);
    }
  }, [entidad, onCount]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const enviar = async (ids: string[]) => {
    if (!ids.length) return;
    const r0 = await sweetAlert.confirm(ids.length === 1 ? "¿Mandar al Outbox?" : `¿Mandar ${ids.length} al Outbox?`, "El documento va al Outbox de Dropbox Sign (Firma pendiente): desde Para firmar se manda a firmar con el bot, como los contratos.", "Sí, mandar", "Cancelar");
    if (!r0.isConfirmed) return;
    setEnviando(true);
    try {
      const r = await estadosFirmaAPI.enviarAlOutbox(entidad, ids);
      const fallidos = r.resultados.filter((x) => !x.ok);
      if (!fallidos.length) sweetAlert.success("En el Outbox", `${r.enviados} documento${r.enviados === 1 ? "" : "s"} en Para firmar.`);
      else sweetAlert.warning("Algunos no se mandaron", `${r.enviados} en el Outbox; ${fallidos.length} no:\n${fallidos.slice(0, 8).map((f) => `${f.numero}: ${f.error}`).join("\n")}`);
      await cargar();
      recargarMenu();
    } catch (e: any) {
      sweetAlert.error("No se mandó", e?.response?.data?.error || "");
    } finally {
      setEnviando(false);
    }
  };

  /*
    GENERAR, COMO EN CONTRATOS (08/12/2026): el PDF con la empresa elegida —por defecto la del contrato—. La
    automatización de generación de contratos (Contratación › Automatizaciones) hace lo mismo sola y lo manda al Outbox.
  */
  const generar = async (ids: string[]) => {
    if (!ids.length) return;
    setGenerando(true);
    try {
      let ok = 0;
      const fallas: string[] = [];
      // Cada uno con su empresa: se generan de a uno.
      for (const id of ids) {
        const item = items.find((i) => i._id === id);
        const r = await estadosFirmaAPI.generarDocumento(entidad, [id], empresaDe[id] || item?.empresa.porDefecto || null);
        ok += r.generados;
        for (const x of r.resultados.filter((y) => !y.ok)) fallas.push(`${x.numero}: ${x.error}`);
      }
      if (!fallas.length) sweetAlert.success("Documento generado", ok === 1 ? "Ya se puede ver con el ojito y mandar al Outbox." : `${ok} documentos generados.`);
      else sweetAlert.warning("Algunos no se generaron", `${ok} generados; ${fallas.length} no:\n${fallas.slice(0, 8).join("\n")}`);
      await cargar();
    } catch (e: any) {
      sweetAlert.error("No se generó", e?.response?.data?.error || "");
    } finally {
      setGenerando(false);
    }
  };

  const todos = items.length > 0 && items.every((i) => seleccion.has(i._id));
  if (cargando) return <div className="py-12 flex justify-center"><LoadingSpinner /></div>;
  return (
    <div className="space-y-3">
      {/* AUTOMÁTICO COMO CONTRATOS: la misma «Generación y envío automáticos de documentos» genera y manda esto al Outbox. */}
      {auto && (
        <div className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${auto.activa ? "border-green-200 bg-green-50 text-green-800 dark:border-green-800 dark:bg-green-900/20 dark:text-green-300" : "border-gray-200 bg-gray-50 text-gray-600 dark:border-gray-700 dark:bg-gray-800/40 dark:text-gray-300"}`}>
          <span>
            {auto.activa
              ? `Automático: cada ${auto.cadaMinutos} min se generan (empresa del contrato) y se mandan al Outbox, junto con los contratos.${auto.proximaAt ? ` Próxima corrida: ${new Date(auto.proximaAt).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}.` : ""}`
              : "La generación automática está apagada: se genera y se manda a mano desde acá."}
          </span>
          <Link to="/automatizaciones/generacion-documentos" className="text-xs font-semibold underline">
            Automatización de documentos
          </Link>
        </div>
      )}
      {seleccion.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20 px-3 py-2">
          <span className="text-sm text-blue-800 dark:text-blue-200">
            {seleccion.size} seleccionado{seleccion.size === 1 ? "" : "s"}
          </span>
          <div className="flex items-center gap-2">
            <button onClick={() => setSeleccion(new Set())} className="text-xs text-gray-500 hover:text-gray-700 dark:text-gray-400">Deseleccionar</button>
            <button onClick={() => generar([...seleccion])} disabled={generando || enviando} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold border border-blue-600 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/30 disabled:opacity-60">
              <FontAwesomeIcon icon={generando ? faSpinner : faFileSignature} spin={generando} /> Generar ({seleccion.size})
            </button>
            <button onClick={() => enviar([...seleccion])} disabled={enviando || generando} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60">
              <FontAwesomeIcon icon={enviando ? faSpinner : faPaperPlane} spin={enviando} /> Enviar al Outbox ({seleccion.size})
            </button>
          </div>
        </div>
      )}
      <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-700">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 dark:bg-gray-800/60 text-gray-500 dark:text-gray-400 text-xs uppercase tracking-wider">
            <tr>
              <th className="px-4 py-3 text-left w-10">
                <input type="checkbox" checked={todos} onChange={(e) => setSeleccion(e.target.checked ? new Set(items.map((i) => i._id)) : new Set())} aria-label="Seleccionar todo" />
              </th>
              <th className="px-4 py-3 text-left">N°</th>
              <th className="px-4 py-3 text-left">Persona</th>
              {entidad === "vacacion" && <th className="px-4 py-3 text-left">Campaña</th>}
              <th className="px-4 py-3 text-left">{COLUMNA_DETALLE[entidad]}</th>
              <th className="px-4 py-3 text-left">Documento</th>
              <th className="px-4 py-3 text-left">Aprobada</th>
              <th className="px-4 py-3 text-left">Firma</th>
              <th className="col-acciones px-4 py-3 text-left">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {items.length === 0 ? (
              <tr>
                <td colSpan={entidad === "vacacion" ? 9 : 8} className="px-4 py-10 text-center text-gray-400">No hay nada para generar: lo aprobado que requiere firma ya está en Dropbox Sign.</td>
              </tr>
            ) : (
              items.map((i) => (
                <tr key={i._id} className="hover:bg-gray-50 dark:hover:bg-gray-800/40">
                  <td className="px-4 py-3">
                    <input type="checkbox" checked={seleccion.has(i._id)} onChange={(e) => setSeleccion((p) => { const n = new Set(p); if (e.target.checked) n.add(i._id); else n.delete(i._id); return n; })} aria-label={`Seleccionar ${i.numero}`} />
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-600 dark:text-gray-300">{i.numero}</td>
                  <td className="px-4 py-3 text-gray-800 dark:text-gray-100">
                    {i.persona}
                  </td>
                  {/* La campaña de la que salió, con su link (13/12/2026: en su propia columna, «cómo identifico a qué campaña pertenece»). */}
                  {entidad === "vacacion" && (
                    <td className="px-4 py-3">
                      {i.campania ? (
                        <Link to={`/vacations/campania?campaniaId=${encodeURIComponent(i.campania._id)}`} title={`Elegida en la campaña «${i.campania.nombre}»: ver la campaña`} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold border bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:border-amber-800 hover:underline whitespace-nowrap">
                          <FontAwesomeIcon icon={faBullhorn} className="h-2.5 w-2.5" /> {i.campania.nombre}
                        </Link>
                      ) : (
                        <span className="text-xs text-gray-400">—</span>
                      )}
                    </td>
                  )}
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{detalleDe(entidad, i.detalle)}</td>
                  <td className="px-4 py-3">
                    {/*
                      EL DOCUMENTO, COMO «DOC. CONTRATO» EN CONTRATOS (09/12/2026): sin generar, el botón «Generar …» con la
                      empresa del contrato (y su menú si el proyecto tiene otras); generado, el PDF y «Eliminar y volver a
                      generar» para cambiar de empresa.
                    */}
                    {!i.pdfUrl ? (
                      <GenerarMenu
                        empresas={[...i.empresa.opciones].sort((a, b) => Number(b.id === i.empresa.porDefecto) - Number(a.id === i.empresa.porDefecto))}
                        onGenerar={(empresaId) => void generarCon(i._id, empresaId)}
                        generando={generandoId === i._id}
                        label={`Generar ${LABEL_GENERAR[entidad]}${i.empresa.opciones.length <= 1 && i.empresa.opciones[0] ? ` · ${i.empresa.opciones[0].label}` : ""}`}
                      />
                    ) : (
                      <div className="flex items-center gap-3">
                        <a href={`${import.meta.env.VITE_API_URL}${i.pdfUrl}`} target="_blank" rel="noopener noreferrer" title="Ver documento" className="p-1 rounded hover:bg-blue-100 dark:hover:bg-blue-900/40">
                          <FontAwesomeIcon icon={faFilePdf} className="h-6 w-6 text-violet-600" />
                        </a>
                        <button type="button" onClick={() => void quitarDoc(i._id)} disabled={generandoId === i._id} title="Eliminar y volver a generar (por ejemplo, para elegir otra empresa)" className="p-1 rounded text-gray-600 dark:text-gray-300 hover:bg-red-100 dark:hover:bg-red-900/40 hover:text-red-600">
                          <FontAwesomeIcon icon={generandoId === i._id ? faSpinner : faTrash} spin={generandoId === i._id} className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{fechaCorta(i.aprobadaAt)}</td>
                  <td className="px-4 py-3">
                    {/* Lo que está acá está en «Envío de documentación» (aprobado, fuera de Dropbox Sign). */}
                    <StatusBadge type="firma_envio_documentacion" size="sm" firma={{ entidad }} />
                  </td>
                  <td className="col-acciones px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button onClick={() => enviar([i._id])} disabled={enviando || generando || !i.pdfUrl} title="Mandar al Outbox de Dropbox Sign" className="p-1.5 rounded text-blue-600 hover:bg-blue-100 dark:hover:bg-blue-900/40 disabled:opacity-40">
                        <FontAwesomeIcon icon={faPaperPlane} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="flex justify-end">
        <button onClick={cargar} className="inline-flex items-center gap-2 text-xs text-gray-500 hover:text-blue-600">
          <FontAwesomeIcon icon={faRotateRight} /> Actualizar
        </button>
      </div>
    </div>
  );
};

export const FlujoFirmaPage: React.FC = () => {
  const location = useLocation();
  const paso = pasoDeRuta(location.pathname);
  const [cantidad, setCantidad] = useState<number | undefined>(undefined);
  const fijar = useFlujoFirmaStore((s) => s.fijar);
  // El número de la bandeja abierta también va al menú: lo que se ve en pantalla es lo último contado.
  const onCount = useCallback(
    (n: number) => {
      setCantidad(n);
      if (paso) fijar(paso.entidad, paso.clave, n);
    },
    [paso, fijar],
  );
  const titulo = useMemo(() => (paso ? tituloDelFlujo(paso.entidad, paso.label) : ""), [paso]);
  useEffect(() => setCantidad(undefined), [location.pathname]);
  if (!paso) return <Navigate to="/vacations" replace />;
  return (
    <PageLayout title={titulo} itemCount={cantidad} subtitle={paso.descripcion} faIcon={{ icon: ICONO_ENTIDAD[paso.entidad] }} titleBadge={<PasoDelFlujoFirma entidad={paso.entidad} clave={paso.clave} />}>
      {paso.clave === "generar-documentos" ? <GenerarDocumentos key={paso.ruta} entidad={paso.entidad} onCount={onCount} /> : paso.carpeta ? <ContractDropboxTab key={paso.ruta} tipo={paso.carpeta} circuito={paso.entidad} onCount={onCount} /> : null}
    </PageLayout>
  );
};

export default FlujoFirmaPage;
