import React, { useEffect, useMemo, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPlus, faSave, faTrash, faSpinner, faPenToSquare, faPaperPlane, faCheck } from "@fortawesome/free-solid-svg-icons";
import { estadosFirmaAPI } from "../../api/estadosFirma";
import { orderConfigAPI } from "../../api/orderConfig";
import { useEstadoFirmaStore } from "../../stores/estadoFirmaStore";
import { sweetAlert } from "../../utils/sweetAlert";
import { SeleccionMultiple } from "../ui/SeleccionMultiple";
import { BASES_FIRMA, ESTADO_FIRMA_POR_DEFECTO, type BaseFirma, type EntidadFirma, type EstadoFirma } from "@compartido/firmaDocumentos";

/**
 * ESTADOS DE FIRMA (08/12/2026, pedido del usuario: «esta firma también tiene que tener estados como los contratos»).
 * Paso 1, decidido por el usuario: NOMBRES Y COLORES de cada etapa de la firma. El circuito no cambia (al aprobar queda
 * enviada, la persona avisa que firmó y RR.HH. la marca firmada). En Pedidos se puede agregar un estado para algunas
 * categorías, que para ellas le gana al general. Reglas: `compartido/firmaDocumentos.ts`.
 */

const ETAPA: Record<BaseFirma, { titulo: string; icono: any }> = {
  pending: { titulo: "Pendiente", icono: faPenToSquare },
  sent: { titulo: "Enviada", icono: faPaperPlane },
  signed: { titulo: "Firmada", icono: faCheck },
};

type Fila = EstadoFirma & { _nuevo?: boolean; _sucio?: boolean };

const Vista: React.FC<{ fila: Fila }> = ({ fila }) => (
  <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium" style={{ color: fila.color, backgroundColor: `${fila.color}1f` }}>
    <FontAwesomeIcon icon={ETAPA[fila.base].icono} className="h-2.5 w-2.5" />
    {fila.nombre || "—"}
  </span>
);

export const EstadosFirmaConfig: React.FC<{ entidad: EntidadFirma }> = ({ entidad }) => {
  const setCatalogo = useEstadoFirmaStore((s) => s.setEstados);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState<string | null>(null);
  const [categorias, setCategorias] = useState<{ id: string; nombre: string }[]>([]);

  const refrescarCatalogo = async () => setCatalogo(await estadosFirmaAPI.listar());

  const cargar = async () => {
    setCargando(true);
    try {
      setFilas(await estadosFirmaAPI.listar(entidad));
    } catch (e: any) {
      sweetAlert.error("Estados de firma", e?.response?.data?.error || "No se pudieron cargar.");
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargar();
    if (entidad === "pedido")
      orderConfigAPI
        .getAll()
        .then((cs) => setCategorias(cs.map((c: any) => ({ id: String(c._id), nombre: `${c.name}${c.requiresSignature === false ? " (sin firma)" : ""}` }))))
        .catch(() => setCategorias([]));
  }, [entidad]);

  const cambiar = (i: number, cambios: Partial<Fila>) => setFilas((fs) => fs.map((f, j) => (j === i ? { ...f, ...cambios, _sucio: true } : f)));
  const nombreCategoria = useMemo(() => new Map(categorias.map((c) => [c.id, c.nombre])), [categorias]);

  const guardar = async (i: number) => {
    const f = filas[i];
    setGuardando(f._id || `nuevo-${i}`);
    try {
      const guardada = f._nuevo ? await estadosFirmaAPI.crear({ entidad: "pedido", base: f.base, nombre: f.nombre, color: f.color, categoriaIds: f.categoriaIds || [] }) : await estadosFirmaAPI.editar(f._id!, { nombre: f.nombre, color: f.color, base: f.base, categoriaIds: f.categoriaIds });
      setFilas((fs) => fs.map((x, j) => (j === i ? guardada : x)));
      await refrescarCatalogo();
      sweetAlert.success("Guardado", `«${guardada.nombre}»`);
    } catch (e: any) {
      sweetAlert.error("No se guardó", e?.response?.data?.error || "Revisá los datos.");
    } finally {
      setGuardando(null);
    }
  };

  const borrar = async (i: number) => {
    const f = filas[i];
    if (f._nuevo) return setFilas((fs) => fs.filter((_, j) => j !== i));
    const r = await sweetAlert.confirm("¿Borrar este estado?", `«${f.nombre}». Esas categorías vuelven a mostrar el estado general de la etapa.`, "Sí, borrar", "Cancelar");
    if (!r.isConfirmed) return;
    try {
      await estadosFirmaAPI.borrar(f._id!);
      setFilas((fs) => fs.filter((_, j) => j !== i));
      await refrescarCatalogo();
    } catch (e: any) {
      sweetAlert.error("No se borró", e?.response?.data?.error || "");
    }
  };

  const agregar = () => setFilas((fs) => [...fs, { entidad: "pedido", base: "sent", nombre: "", color: "#7c3aed", categoriaIds: [], esBase: false, _nuevo: true, _sucio: true }]);

  const ordenadas = filas.map((f, i) => ({ f, i })).sort((a, b) => BASES_FIRMA.indexOf(a.f.base) - BASES_FIRMA.indexOf(b.f.base) || Number(!!b.f.esBase) - Number(!!a.f.esBase));

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Estados de firma</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          Cómo se ve cada etapa de la firma {entidad === "vacacion" ? "de las vacaciones" : "de los pedidos"}, en la administración y en la app. El circuito no cambia: al aprobar queda <b>enviada</b>, la persona avisa que firmó y RR.HH. la marca <b>firmada</b>.
          {entidad === "pedido" && " Podés agregar un estado sólo para algunas categorías: para ellas le gana al general de su etapa."}
        </p>
      </div>

      {cargando ? (
        <div className="py-8 text-center text-gray-400">
          <FontAwesomeIcon icon={faSpinner} spin />
        </div>
      ) : (
        <div className="overflow-x-auto rounded border border-gray-200 dark:border-gray-700">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800/60 text-gray-500 dark:text-gray-400">
              <tr>
                <th className="px-4 py-2.5 font-medium text-left">Etapa</th>
                <th className="px-4 py-2.5 font-medium text-left">Nombre</th>
                <th className="px-4 py-2.5 font-medium text-left">Color</th>
                {entidad === "pedido" && <th className="px-4 py-2.5 font-medium text-left">Categorías</th>}
                <th className="px-4 py-2.5 font-medium text-left">Se ve así</th>
                <th className="col-acciones px-4 py-2.5 font-medium text-left">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {ordenadas.map(({ f, i }) => (
                <tr key={f._id || `nuevo-${i}`} className="align-top">
                  <td className="px-4 py-3">
                    {f.esBase ? (
                      <div>
                        <p className="font-medium text-gray-800 dark:text-gray-200">{ETAPA[f.base].titulo}</p>
                        <p className="text-xs text-gray-400 max-w-[16rem]">{ESTADO_FIRMA_POR_DEFECTO[f.base].queEs}</p>
                      </div>
                    ) : (
                      <select value={f.base} onChange={(e) => cambiar(i, { base: e.target.value as BaseFirma })} className="px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded dark:bg-gray-700 dark:text-white" aria-label="Etapa">
                        {BASES_FIRMA.map((b) => (
                          <option key={b} value={b}>
                            {ETAPA[b].titulo}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <input value={f.nombre} maxLength={40} onChange={(e) => cambiar(i, { nombre: e.target.value })} placeholder="Nombre del estado" className="w-56 px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded dark:bg-gray-700 dark:text-white" aria-label="Nombre" />
                  </td>
                  <td className="px-4 py-3">
                    <input type="color" value={f.color} onChange={(e) => cambiar(i, { color: e.target.value })} className="h-9 w-14 cursor-pointer rounded border border-gray-300 dark:border-gray-600 bg-transparent" aria-label="Color" />
                  </td>
                  {entidad === "pedido" && (
                    <td className="px-4 py-3 min-w-[16rem]">
                      {f.esBase ? (
                        <span className="text-xs text-gray-400">Todas (general)</span>
                      ) : (
                        <SeleccionMultiple label={<span className="text-xs text-gray-400">Categorías</span>} titulo="Categorías de este estado" opciones={categorias} valor={f.categoriaIds || []} onChange={(ids) => cambiar(i, { categoriaIds: ids })} placeholder="Elegí categorías…" placeholderBusqueda="Buscar categoría..." vacio="No hay categorías." />
                      )}
                      {!f.esBase && !f._sucio && (f.categoriaIds || []).length > 0 && <p className="mt-1 text-[11px] text-gray-400">{(f.categoriaIds || []).map((c) => nombreCategoria.get(c) || "—").join(", ")}</p>}
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <Vista fila={f} />
                  </td>
                  <td className="col-acciones px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => guardar(i)} disabled={!f._sucio || !!guardando} title="Guardar" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed">
                        <FontAwesomeIcon icon={guardando === (f._id || `nuevo-${i}`) ? faSpinner : faSave} spin={guardando === (f._id || `nuevo-${i}`)} />
                        Guardar
                      </button>
                      {!f.esBase && (
                        <button type="button" onClick={() => borrar(i)} title="Borrar" aria-label="Borrar" className="p-1.5 rounded text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/30">
                          <FontAwesomeIcon icon={faTrash} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {entidad === "pedido" && !cargando && (
        <button type="button" onClick={agregar} className="inline-flex items-center gap-2 px-3 py-1.5 text-sm rounded border border-blue-600 text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:border-blue-400 dark:hover:bg-blue-900/30">
          <FontAwesomeIcon icon={faPlus} className="h-3 w-3" />
          Agregar estado para algunas categorías
        </button>
      )}

      {/*
        EL ORDEN DE LA FIRMA (08/12/2026, decisión del usuario: «mostrar el flujo fijo», como Dependencias de contratos).
        No se configura: lo marca el circuito (aprobar → enviada; RR.HH. marca firmada). Los estados por categoría son
        alternativas dentro de su paso, como los estados del mismo paso en contratos.
      */}
      {!cargando && (
        <div className="space-y-3">
          <div>
            <h4 className="text-sm font-semibold text-gray-800 dark:text-gray-200">Orden de la firma</h4>
            <p className="text-xs text-gray-500 dark:text-gray-400">El orden es fijo: lo marca el circuito. {entidad === "pedido" ? "Los estados de un mismo paso son alternativas (cada uno para sus categorías)." : "Hay un estado por paso."}</p>
          </div>
          {BASES_FIRMA.map((base, k) => {
            const delPaso = filas.filter((f) => f.base === base && !f._nuevo).sort((a, b) => Number(!!b.esBase) - Number(!!a.esBase));
            return (
              <div key={base} className="rounded-lg border border-blue-200/60 dark:border-blue-900/50 bg-blue-50/30 dark:bg-blue-950/20 p-3">
                <p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300">
                  Paso {k + 1} · {ETAPA[base].titulo}
                  {delPaso.length > 1 && <span className="font-medium normal-case tracking-normal text-gray-400">({delPaso.length} alternativas)</span>}
                </p>
                <div className="flex flex-wrap gap-2">
                  {delPaso.map((f) => (
                    <div key={f._id} className="inline-flex items-center gap-2 rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 py-1">
                      <Vista fila={f} />
                      <span className="text-[11px] text-gray-400">{f.esBase ? (entidad === "pedido" ? "General" : "") : (f.categoriaIds || []).map((c) => nombreCategoria.get(c) || "—").join(", ")}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

    </div>
  );
};

export default EstadosFirmaConfig;
