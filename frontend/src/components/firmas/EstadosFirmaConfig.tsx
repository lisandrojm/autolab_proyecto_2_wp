import React, { useEffect, useMemo, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPlus, faEdit, faTrash, faPenToSquare, faPaperPlane, faCheck, faSignature, faCircleInfo, faLayerGroup, faClipboardList } from "@fortawesome/free-solid-svg-icons";
import { estadosFirmaAPI } from "../../api/estadosFirma";
import { orderConfigAPI } from "../../api/orderConfig";
import { useEstadoFirmaStore } from "../../stores/estadoFirmaStore";
import { sweetAlert } from "../../utils/sweetAlert";
import { Modal } from "../ui/Modal";
import { InfoModal } from "../ui/InfoModal";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { SelectorBadges } from "../ui/SelectorBadges";
import { BadgePreview, CardFooterAction, ChipPaso, ChipSistema, SelectorColorTipografia } from "../estados/piezasDeEstado";
import { BASES_FIRMA, ESTADO_FIRMA_POR_DEFECTO, ETIQUETA_ENTIDAD, type BaseFirma, type EntidadFirma, type EstadoFirma } from "@compartido/firmaDocumentos";

/**
 * ESTADOS DE FIRMA DE VACACIONES Y PEDIDOS (08/12/2026).
 *  · Paso 1, decidido por el usuario: NOMBRES Y COLORES de cada etapa de la firma (pendiente, enviada, firmada). El
 *    circuito no cambia. En Pedidos se puede agregar un estado para algunas categorías, que para ellas le gana al
 *    general de su etapa. Reglas: `compartido/firmaDocumentos.ts`.
 *  · Dependencias: el flujo FIJO, como Contratos › Dependencias (decisión del usuario).
 *  · UX/UI IGUAL A CONTRATOS › ESTADOS («lo más parecido posible, si no uno se marea»): pestañas Estados /
 *    Dependencias, tarjetas con el badge, «Sistema» y «Paso N», editar y borrar abajo, y el modal «Editar Estado»
 *    con «Color de la tipografía» y «Así se va a ver». Las piezas son las mismas (`estados/piezasDeEstado.tsx`).
 */

const ICONO_ETAPA: Record<BaseFirma, typeof faCheck> = { pending: faPenToSquare, sent: faPaperPlane, signed: faCheck };
const TITULO_ETAPA: Record<BaseFirma, string> = { pending: "Pendiente", sent: "Enviada", signed: "Firmada" };
const pasoDe = (base: BaseFirma) => BASES_FIRMA.indexOf(base) + 1;
const claseTab = (activa: boolean) => `px-4 py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${activa ? "border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400" : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"}`;

interface Formulario {
  nombre: string;
  color: string;
  base: BaseFirma;
  categoriaIds: string[];
}

export const EstadosFirmaConfig: React.FC<{ entidad: EntidadFirma }> = ({ entidad }) => {
  const setCatalogo = useEstadoFirmaStore((s) => s.setEstados);
  const [tab, setTab] = useState<"estados" | "dependencias">("estados");
  const [estados, setEstados] = useState<EstadoFirma[]>([]);
  const [cargando, setCargando] = useState(true);
  const [categorias, setCategorias] = useState<{ id: string; nombre: string }[]>([]);
  const [modal, setModal] = useState<{ abierto: boolean; editando: EstadoFirma | null }>({ abierto: false, editando: null });
  const [form, setForm] = useState<Formulario>({ nombre: "", color: "#7c3aed", base: "sent", categoriaIds: [] });
  const [guardando, setGuardando] = useState(false);
  const [info, setInfo] = useState(false);
  const esPedido = entidad === "pedido";

  const cargar = async () => {
    setCargando(true);
    try {
      setEstados(await estadosFirmaAPI.listar(entidad));
    } catch (e: any) {
      sweetAlert.error("Estados de firma", e?.response?.data?.error || "No se pudieron cargar.");
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargar();
    if (esPedido)
      orderConfigAPI
        .getAll()
        .then((cs) => setCategorias(cs.map((c: any) => ({ id: String(c._id), nombre: `${c.name}${c.requiresSignature === false ? " (sin firma)" : ""}` }))))
        .catch(() => setCategorias([]));
  }, [entidad]);

  const nombreCategoria = useMemo(() => new Map(categorias.map((c) => [c.id, c.nombre])), [categorias]);
  const ordenados = useMemo(() => [...estados].sort((a, b) => pasoDe(a.base) - pasoDe(b.base) || Number(!!b.esBase) - Number(!!a.esBase) || a.nombre.localeCompare(b.nombre)), [estados]);

  const abrirNuevo = () => {
    setForm({ nombre: "", color: "#7c3aed", base: "sent", categoriaIds: [] });
    setModal({ abierto: true, editando: null });
  };
  const abrirEditar = (e: EstadoFirma) => {
    setForm({ nombre: e.nombre, color: e.color, base: e.base, categoriaIds: e.categoriaIds || [] });
    setModal({ abierto: true, editando: e });
  };

  const guardar = async () => {
    setGuardando(true);
    try {
      const ed = modal.editando;
      if (ed?._id) await estadosFirmaAPI.editar(ed._id, { nombre: form.nombre, color: form.color, base: form.base, categoriaIds: form.categoriaIds });
      else await estadosFirmaAPI.crear({ entidad: "pedido", base: form.base, nombre: form.nombre, color: form.color, categoriaIds: form.categoriaIds });
      setModal({ abierto: false, editando: null });
      await cargar();
      setCatalogo(await estadosFirmaAPI.listar());
      sweetAlert.success(ed ? "Estado actualizado" : "Estado creado", `«${form.nombre.trim()}»`);
    } catch (e: any) {
      sweetAlert.error("No se guardó", e?.response?.data?.error || "Revisá los datos.");
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async (e: EstadoFirma) => {
    const r = await sweetAlert.confirm("¿Eliminar este estado?", `«${e.nombre}». Esas categorías vuelven a mostrar el estado general de la etapa.`, "Sí, eliminar", "Cancelar");
    if (!r.isConfirmed) return;
    try {
      await estadosFirmaAPI.borrar(e._id!);
      await cargar();
      setCatalogo(await estadosFirmaAPI.listar());
    } catch (err: any) {
      sweetAlert.error("No se eliminó", err?.response?.data?.error || "");
    }
  };

  const queDescribe = esPedido ? "de los pedidos" : "de las vacaciones";

  return (
    <div className="space-y-6">
      {/* Las pestañas, como Contratos › Tipos / Estados / Dependencias. */}
      <div className="flex items-center justify-between gap-3 border-b border-gray-200 dark:border-gray-700">
        <div className="flex">
          <button className={claseTab(tab === "estados")} onClick={() => setTab("estados")}>
            Estados
          </button>
          <button className={claseTab(tab === "dependencias")} onClick={() => setTab("dependencias")}>
            Dependencias
          </button>
        </div>
        {tab === "estados" && esPedido && (
          <button type="button" onClick={abrirNuevo} title="Nuevo estado para algunas categorías" aria-label="Nuevo estado" className="mb-1.5 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white hover:bg-blue-700">
            <FontAwesomeIcon icon={faPlus} />
          </button>
        )}
      </div>

      {cargando ? (
        <div className="py-10 flex justify-center">
          <LoadingSpinner />
        </div>
      ) : tab === "estados" ? (
        <section>
          <div className="flex items-center gap-2 mb-3">
            <FontAwesomeIcon icon={faSignature} className="h-3.5 w-3.5 text-sky-500" />
            <h3 className="text-sm font-bold text-gray-700 dark:text-gray-200">Estados de firma</h3>
            <span className="text-xs text-gray-400">({estados.length})</span>
            <button type="button" onClick={() => setInfo(true)} title="¿Qué son estos estados?" aria-label="Información sobre los estados de firma" className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors shrink-0">
              <FontAwesomeIcon icon={faCircleInfo} className="h-3.5 w-3.5" />
            </button>
            <span className="flex-1 border-t border-gray-200 dark:border-gray-700 ml-2" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {ordenados.map((e) => {
              const cats = (e.categoriaIds || []).map((c) => ({ id: c, nombre: nombreCategoria.get(c) || "—" }));
              return (
                <div key={e._id} className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4 flex flex-col gap-3">
                  <div className="flex flex-col gap-1.5 min-w-0">
                    <BadgePreview texto={e.nombre} color={e.color} icono={ICONO_ETAPA[e.base]} className="self-start" />
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate">{e.nombre}</span>
                      {esPedido && <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 shrink-0">({e.esBase ? "Todas" : cats.length})</span>}
                      {e.esBase && <ChipSistema title="Etapa del circuito de firma: se le cambia el nombre y el color, pero no se elimina" />}
                      <ChipPaso n={pasoDe(e.base)} />
                    </div>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400">
                      {TITULO_ETAPA[e.base]}: {ESTADO_FIRMA_POR_DEFECTO[e.base].queEs}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1 border-t border-gray-100 dark:border-gray-700/60">
                    {e.esBase || cats.length === 0 ? (
                      <span className="text-[11px] text-gray-500 dark:text-gray-400 pt-2">{esPedido ? "Disponible en todas las categorías de pedido" : "Todas las vacaciones que requieren firma"}</span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5 pt-2">
                        {cats.map((c) => (
                          <span key={c.id} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 border border-blue-100 dark:border-blue-800 whitespace-nowrap">
                            <FontAwesomeIcon icon={faClipboardList} className="h-2.5 w-2.5" />
                            {c.nombre}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-1 pt-2 mt-auto border-t border-gray-100 dark:border-gray-700/60">
                    <CardFooterAction icon={faEdit} title="Editar estado" onClick={() => abrirEditar(e)} />
                    {!e.esBase && <CardFooterAction icon={faTrash} title="Eliminar estado" onClick={() => eliminar(e)} />}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        /* DEPENDENCIAS, como Contratos › Dependencias: los pasos y, en cada uno, sus estados. Acá el orden es fijo. */
        <section>
          <div className="mb-4">
            <h3 className="text-base font-bold text-gray-800 dark:text-gray-100 flex items-center gap-2">
              Orden de dependencias
              <button type="button" onClick={() => setInfo(true)} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300" aria-label="Información">
                <FontAwesomeIcon icon={faCircleInfo} className="h-3.5 w-3.5" />
              </button>
            </h3>
            <p className="text-sm text-gray-500 dark:text-gray-400">El orden es fijo: lo marca el circuito de firma {queDescribe}. {esPedido ? "Los estados en el mismo paso son alternativas (cada uno para sus categorías)." : "Hay un estado por paso."}</p>
          </div>
          <div className="space-y-3">
            {BASES_FIRMA.map((base, i) => {
              const delPaso = ordenados.filter((e) => e.base === base);
              return (
                <div key={base} className="rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/40 dark:bg-blue-900/10 p-3">
                  <div className="mb-2">
                    <span className="inline-flex items-center gap-2 text-xs font-bold text-blue-700 dark:text-blue-300 uppercase tracking-widest">
                      <FontAwesomeIcon icon={faLayerGroup} className="h-3.5 w-3.5" />
                      Paso {i + 1} · {TITULO_ETAPA[base]}
                      {delPaso.length > 1 && <span className="normal-case tracking-normal text-[10px] text-gray-500 dark:text-gray-400">({delPaso.length} alternativas)</span>}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 min-h-[40px]">
                    {delPaso.map((e) => (
                      <div key={e._id} className="inline-flex items-center gap-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 py-1.5">
                        <BadgePreview texto={e.nombre} color={e.color} icono={ICONO_ETAPA[e.base]} />
                        {esPedido && (
                          <span className="text-[10px] text-gray-500 dark:text-gray-400">{e.esBase ? "General" : (e.categoriaIds || []).map((c) => nombreCategoria.get(c) || "—").join(", ")}</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* EDITAR / NUEVO ESTADO, como el modal de Contratos › Estados. */}
      <Modal
        isOpen={modal.abierto}
        onClose={() => setModal({ abierto: false, editando: null })}
        title={modal.editando ? "Editar Estado" : "Nuevo Estado"}
        subtitle={modal.editando ? modal.editando.nombre : "Para algunas categorías de pedido: les gana al estado general de su etapa"}
        size="md"
        footer={
          <div className="flex items-center justify-end gap-3 w-full">
            <button onClick={() => setModal({ abierto: false, editando: null })} className="btn-secondary" disabled={guardando}>
              Cancelar
            </button>
            <button onClick={guardar} className="btn-primary" disabled={guardando}>
              {guardando ? "Guardando..." : modal.editando ? "Actualizar" : "Crear"}
            </button>
          </div>
        }
      >
        <div className="space-y-5">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Nombre *</label>
            <input className="input-field w-full" maxLength={40} value={form.nombre} onChange={(e) => setForm((p) => ({ ...p, nombre: e.target.value }))} placeholder="Ej: Firma pendiente" />
          </div>

          <SelectorColorTipografia color={form.color} onChange={(hex) => setForm((p) => ({ ...p, color: hex }))} texto={form.nombre} icono={ICONO_ETAPA[form.base]} />

          <div className="space-y-2">
            <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Etapa de la firma *</label>
            {modal.editando?.esBase ? (
              <p className="ml-1 text-sm text-gray-700 dark:text-gray-200">
                Paso {pasoDe(form.base)} · {TITULO_ETAPA[form.base]} <span className="text-xs text-gray-400">— {ESTADO_FIRMA_POR_DEFECTO[form.base].queEs}</span>
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {BASES_FIRMA.map((b) => (
                  <label key={b} className={`flex items-center gap-2 p-3 rounded-lg border cursor-pointer transition-colors ${form.base === b ? "border-purple-500 bg-purple-50 dark:bg-purple-900/20" : "border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/40"}`}>
                    <input type="radio" name="etapa-firma" checked={form.base === b} onChange={() => setForm((p) => ({ ...p, base: b }))} />
                    <span className="text-sm font-medium text-gray-800 dark:text-gray-100">
                      Paso {pasoDe(b)} · {TITULO_ETAPA[b]}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {esPedido &&
            (modal.editando?.esBase ? (
              <p className="ml-1 text-xs text-gray-500 dark:text-gray-400">Estado general de la etapa: rige en todas las categorías que no tengan uno propio.</p>
            ) : (
              <SelectorBadges
                etiqueta="Categorías de pedido"
                tituloModal="Categorías de pedido"
                descripcion="en qué categorías se muestra este estado"
                placeholder="Buscar categoría…"
                permitirTodos
                zIndex={110}
                items={categorias.map((c) => ({ id: c.id, nombre: c.nombre }))}
                value={form.categoriaIds}
                onChange={(ids) => setForm((p) => ({ ...p, categoriaIds: ids }))}
                textoVacio={categorias.length === 0 ? "No hay categorías cargadas." : "Elegir categorías…"}
              />
            ))}
        </div>
      </Modal>

      <InfoModal isOpen={info} onClose={() => setInfo(false)} title="Estados de firma">
        Cómo se ve cada etapa de la firma {queDescribe}, en la administración y en la app ({ETIQUETA_ENTIDAD[entidad]}). El circuito no cambia: al aprobar queda <b>enviada</b>, la persona avisa que firmó y RR.HH. la marca <b>firmada</b>. Por eso las tres etapas no se eliminan ni cambian de orden: se les cambia el nombre y el color.
        {esPedido && " Con el + se agrega un estado para algunas categorías: para ellas reemplaza al general de su etapa."}
      </InfoModal>
    </div>
  );
};

export default EstadosFirmaConfig;
