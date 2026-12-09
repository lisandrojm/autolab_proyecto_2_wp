import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faEye, faPaperPlane, faSpinner, faUmbrellaBeach, faShoppingCart, faRotateRight, faBullhorn } from "@fortawesome/free-solid-svg-icons";
import { PageLayout } from "../components/ui/PageLayout";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { ContractDropboxTab } from "../components/contratos/ContractDropboxTabs";
import { PasoDelFlujoFirma } from "../components/firmas/PasoDelFlujoFirma";
import { StatusBadge } from "../components/ui/StatusBadge";
import { estadosFirmaAPI, type ItemParaGenerar } from "../api/estadosFirma";
import { useFlujoFirmaStore } from "../stores/flujoFirmaStore";
import { sweetAlert } from "../utils/sweetAlert";
import { pasoDeRuta, type EntidadFlujo } from "../config/flujoFirma";

/**
 * LAS BANDEJAS 2 A 5 DEL FLUJO DE VACACIONES Y DE PEDIDOS (08/12/2026, «el mismo flujo que Contratos»). La 1
 * (Solicitudes) es la pantalla de solicitudes de siempre. Ver `config/flujoFirma.ts`.
 *   · Generar documentos: lo aprobado que requiere firma y todavía no está en Dropbox Sign → «Enviar al Outbox».
 *   · Para Firmar / Enviado a la firma / Firmados: la misma bandeja de Dropbox Sign que Contratación, con los
 *     archivos de este circuito (-VAC- / -ORD-).
 */
const fechaCorta = (v?: string | null) => (v ? new Date(v).toLocaleDateString("es-AR", { timeZone: "UTC" }) : "—");
const BADGE_FIRMA: Record<string, any> = { pending: "firma_pendiente", sent: "firma_enviado_a_firmar", not_required: "firma_pendiente" };

const GenerarDocumentos: React.FC<{ entidad: EntidadFlujo; onCount: (n: number) => void }> = ({ entidad, onCount }) => {
  const [items, setItems] = useState<ItemParaGenerar[]>([]);
  const [cargando, setCargando] = useState(true);
  const [seleccion, setSeleccion] = useState<Set<string>>(new Set());
  const [enviando, setEnviando] = useState(false);
  const recargarMenu = useFlujoFirmaStore((s) => s.cargar);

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
    const r0 = await sweetAlert.confirm(ids.length === 1 ? "¿Mandar al Outbox?" : `¿Mandar ${ids.length} al Outbox?`, "El documento va al Outbox de Dropbox Sign (Firma pendiente): desde Para Firmar se manda a firmar con el bot, como los contratos.", "Sí, mandar", "Cancelar");
    if (!r0.isConfirmed) return;
    setEnviando(true);
    try {
      const r = await estadosFirmaAPI.enviarAlOutbox(entidad, ids);
      const fallidos = r.resultados.filter((x) => !x.ok);
      if (!fallidos.length) sweetAlert.success("En el Outbox", `${r.enviados} documento${r.enviados === 1 ? "" : "s"} en Para Firmar.`);
      else sweetAlert.warning("Algunos no se mandaron", `${r.enviados} en el Outbox; ${fallidos.length} no:\n${fallidos.slice(0, 8).map((f) => `${f.numero}: ${f.error}`).join("\n")}`);
      await cargar();
      recargarMenu();
    } catch (e: any) {
      sweetAlert.error("No se mandó", e?.response?.data?.error || "");
    } finally {
      setEnviando(false);
    }
  };

  const todos = items.length > 0 && items.every((i) => seleccion.has(i._id));
  if (cargando) return <div className="py-12 flex justify-center"><LoadingSpinner /></div>;
  return (
    <div className="space-y-3">
      {seleccion.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20 px-3 py-2">
          <span className="text-sm text-blue-800 dark:text-blue-200">
            {seleccion.size} seleccionado{seleccion.size === 1 ? "" : "s"}
          </span>
          <div className="flex items-center gap-2">
            <button onClick={() => setSeleccion(new Set())} className="text-xs text-gray-500 hover:text-gray-700 dark:text-gray-400">Deseleccionar</button>
            <button onClick={() => enviar([...seleccion])} disabled={enviando} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60">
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
              <th className="px-4 py-3 text-left">{entidad === "vacacion" ? "Período" : "Categoría"}</th>
              <th className="px-4 py-3 text-left">Aprobada</th>
              <th className="px-4 py-3 text-left">Firma</th>
              <th className="col-acciones px-4 py-3 text-left">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {items.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-gray-400">No hay nada para generar: lo aprobado que requiere firma ya está en Dropbox Sign.</td>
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
                    {/* Las de la campaña llevan su link (pedido del usuario: «que remitan a la campaña»). */}
                    {i.campania && (
                      <Link to="/vacations/campania" title={`Elegida en la campaña «${i.campania.nombre}»`} className="ml-2 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold border bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:border-amber-800 hover:underline">
                        <FontAwesomeIcon icon={faBullhorn} className="h-2.5 w-2.5" /> {i.campania.nombre}
                      </Link>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{entidad === "vacacion" ? `${fechaCorta(i.detalle.desde)} → ${fechaCorta(i.detalle.hasta)} (${i.detalle.dias ?? "—"} días)` : i.detalle.categoria || "—"}</td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{fechaCorta(i.aprobadaAt)}</td>
                  <td className="px-4 py-3">
                    <StatusBadge type={BADGE_FIRMA[i.signatureStatus] || "firma_pendiente"} size="sm" firma={{ entidad }} />
                  </td>
                  <td className="col-acciones px-4 py-3">
                    <div className="flex items-center gap-2">
                      {i.pdfUrl ? (
                        <a href={`${import.meta.env.VITE_API_URL}${i.pdfUrl}`} target="_blank" rel="noopener noreferrer" title="Ver documento" className="p-1.5 rounded text-gray-600 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900/40">
                          <FontAwesomeIcon icon={faEye} />
                        </a>
                      ) : (
                        <span className="text-[11px] text-amber-600" title="Generalo desde el detalle de la solicitud o el pedido">Sin PDF</span>
                      )}
                      <button onClick={() => enviar([i._id])} disabled={enviando || !i.pdfUrl} title="Mandar al Outbox de Dropbox Sign" className="p-1.5 rounded text-blue-600 hover:bg-blue-100 dark:hover:bg-blue-900/40 disabled:opacity-40">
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
  const onCount = useCallback((n: number) => setCantidad(n), []);
  const titulo = useMemo(() => (paso ? `${paso.entidad === "vacacion" ? "Vacaciones" : "Pedidos"} | ${paso.label}` : ""), [paso]);
  useEffect(() => setCantidad(undefined), [location.pathname]);
  if (!paso) return <Navigate to="/vacations" replace />;
  return (
    <PageLayout title={titulo} itemCount={cantidad} subtitle={paso.descripcion} faIcon={{ icon: paso.entidad === "vacacion" ? faUmbrellaBeach : faShoppingCart }} titleBadge={<PasoDelFlujoFirma entidad={paso.entidad} clave={paso.clave} />}>
      {paso.clave === "generar-documentos" ? <GenerarDocumentos key={paso.ruta} entidad={paso.entidad} onCount={onCount} /> : paso.carpeta ? <ContractDropboxTab key={paso.ruta} tipo={paso.carpeta} circuito={paso.entidad} onCount={onCount} /> : null}
    </PageLayout>
  );
};

export default FlujoFirmaPage;
