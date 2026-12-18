import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCheck, faDownload, faEye, faFileContract, faFilePdf, faPen, faPenToSquare, faPlus, faRocket, faRotate, faScaleBalanced, faTrash, faUpload, faXmark } from "@fortawesome/free-solid-svg-icons";
import { Modal } from "../components/ui/Modal";
import { SearchAndFilters } from "../components/ui/SearchAndFilters";
import { PageLayout } from "../components/ui/PageLayout";
import { ComoSeGeneran } from "../components/compensatorios/ComoSeGeneran";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { TablaConEncabezadoFijo } from "../components/ui/TablaConEncabezadoFijo";
import { sweetAlert } from "../utils/sweetAlert";
import { useAuthStore } from "../stores/authStore";
import { usePuedeAbrir } from "../hooks/usePuedeAbrir";
import { compensatoriosAPI, ETIQUETA_ESTADO_SOLICITUD, ETIQUETA_PASO, type CampaniaCompensatorio, type ConfigCompensatorios, type DatosCampania, type FilaCampania, type PorValidar, type Solicitud, type TablaBanco } from "../api/compensatorios";
import { ETIQUETA_TIPO } from "@compartido/compensatorios/reglas";
import { TIPOS_DE_FERIADO } from "@compartido/tiposDeFeriado";
import { DetallePersonaModal } from "../components/compensatorios/DetallePersonaModal";
import { errorDe, fechaDM } from "../components/compensatorios/comunes";
import { SECCIONES_COMPENSATORIOS, seccionDeRuta } from "../config/seccionesCompensatorios";
import { PasoDelFlujoFirma } from "../components/firmas/PasoDelFlujoFirma";
import { EstadosFirmaConfig } from "../components/firmas/EstadosFirmaConfig";
import { StatusBadge } from "../components/ui/StatusBadge";
import type { StatusType } from "../config/statusConfig";
import { useFlujoFirmaStore } from "../stores/flujoFirmaStore";
import { BADGE_DE_BASE, etapaDeFirma } from "@compartido/firmaDocumentos";

/**
 * BANCO DE COMPENSATORIOS (15/12/2026). Cada sección es una ruta y un ítem del menú (Operación › Compensatorios),
 * no una pestaña: Solicitudes (paso 1 del flujo de firma, 18/12/2026), Banco y Campañas. La configuración vive en Configuración › Compensatorios.
 * Las reglas son las de `@compartido/compensatorios/*`; el server decide.
 */

const hoy = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });

// ─── Banco ────────────────────────────────────────────────────────────────

/**
 * FILTRO POR SITUACIÓN Y POR CAMPAÑA (18/12/2026, pedido del usuario: «cuántas personas hay», «debería haber un
 * filtro», «el banco debería estar por campaña»). El banco es TODO lo de cada persona; elegir una campaña muestra
 * sólo lo ganado en su período, con su fecha límite.
 */
const SITUACIONES: { clave: string; label: string; cumple: (r: TablaBanco["filas"][number]["resumen"], pendientes: number) => boolean }[] = [
  { clave: "", label: "Todas las situaciones", cumple: () => true },
  { clave: "con_saldo", label: "Con saldo", cumple: (r) => r.saldo > 0 },
  { clave: "pendientes", label: "Con días pendientes de aprobar", cumple: (_r, pendientes) => pendientes > 0 },
  { clave: "por_vencer", label: "Con días por vencer", cumple: (r) => r.semaforo === "rojo" || r.semaforo === "amarillo" },
  { clave: "negativo", label: "Saldo negativo", cumple: (r) => r.saldo < 0 },
  { clave: "sin_saldo", label: "Sin saldo", cumple: (r) => r.saldo === 0 },
  { clave: "con_vencidos", label: "Con días vencidos", cumple: (r) => r.vencidos > 0 },
];

const Banco: React.FC<{ esAdmin: boolean; onCantidad: (n: number | null) => void }> = ({ esAdmin, onCantidad }) => {
  const [datos, setDatos] = useState<TablaBanco | null>(null);
  const [situacion, setSituacion] = useState("");
  const [campanias, setCampanias] = useState<CampaniaCompensatorio[]>([]);
  const [campaniaId, setCampaniaId] = useState("");
  const [deCampania, setDeCampania] = useState<{ campania: CampaniaCompensatorio; filas: FilaCampania[] } | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [cliente, setCliente] = useState("");
  const [proyecto, setProyecto] = useState("");
  const [abierta, setAbierta] = useState<{ userId: string; persona: string } | null>(null);
  const cargar = useCallback(() => {
    compensatoriosAPI
      .banco()
      .then(setDatos)
      .catch((e) => {
        sweetAlert.error("No se pudo cargar el banco", errorDe(e));
        setDatos({ filas: [], proyectos: [], clientes: [] });
      });
  }, []);
  useEffect(() => {
    cargar();
    if (esAdmin)
      compensatoriosAPI
        .campanias()
        .then(setCampanias)
        .catch(() => setCampanias([]));
  }, [cargar, esAdmin]);
  useEffect(() => {
    setDeCampania(null);
    if (!campaniaId) return;
    compensatoriosAPI
      .campania(campaniaId)
      .then(setDeCampania)
      .catch((e) => {
        sweetAlert.error("No se pudo cargar la campaña", errorDe(e));
        setCampaniaId("");
      });
  }, [campaniaId]);

  const proyectosDelCliente = useMemo(() => (datos?.proyectos || []).filter((p) => !cliente || p.clientId === cliente).sort((a, b) => a.name.localeCompare(b.name)), [datos, cliente]);
  const filas = useMemo(() => {
    if (!datos) return [];
    const q = busqueda.trim().toLowerCase();
    const delCliente = new Set(proyectosDelCliente.map((p) => p._id));
    return datos.filas.filter((f) => {
      if (q && !f.persona.toLowerCase().includes(q) && !f.cuil.includes(q.replace(/\D/g, "") || "§")) return false;
      if (proyecto && !f.proyectoIds.includes(proyecto)) return false;
      if (cliente && !f.proyectoIds.some((id) => delCliente.has(id))) return false;
      if (!SITUACIONES.find((x) => x.clave === situacion)!.cumple(f.resumen, f.pendientes || 0)) return false;
      return true;
    });
  }, [datos, busqueda, proyecto, cliente, proyectosDelCliente, situacion]);
  // Con una campaña elegida: sus filas, con los mismos filtros de persona, cliente, proyecto y situación.
  const filasCampania = useMemo(() => {
    if (!deCampania) return [];
    const visibles = new Set(filas.map((f) => f.userId));
    const conFiltroDePersona = !!(busqueda.trim() || proyecto || cliente || situacion);
    return deCampania.filas.filter((f) => !conFiltroDePersona || visibles.has(f.userId));
  }, [deCampania, filas, busqueda, proyecto, cliente, situacion]);
  const proyectosDe = useMemo(() => new Map((datos?.filas || []).map((f) => [f.userId, f.proyectoIds])), [datos]);
  const cantidad = !datos ? null : campaniaId ? (deCampania ? filasCampania.length : null) : filas.length;
  useEffect(() => {
    onCantidad(cantidad);
  }, [cantidad, onCantidad]);
  const nombreProyecto = useMemo(() => new Map((datos?.proyectos || []).map((p) => [p._id, p.name])), [datos]);
  const saldoTotal = useMemo(() => filas.reduce((t, f) => t + f.resumen.saldo, 0), [filas]);

  if (!datos) return <LoadingSpinner message="Cargando datos..." />;
  return (
    <div className="space-y-3">
      {/* Los filtros en el modal de «Filtros Avanzados» con botones (18/12/2026, pedido del usuario), como Contratación. */}
      <SearchAndFilters
        searchTerm={busqueda}
        onSearchChange={setBusqueda}
        searchPlaceholder="Buscar persona o CUIL…"
        selectFilters={[
          {
            label: "Cliente",
            value: cliente,
            onChange: (v) => {
              setCliente(v);
              setProyecto("");
            },
            placeholder: "Todos los clientes",
            options: [...datos.clientes].sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ value: c._id, label: c.name })),
          },
          { label: "Proyecto", value: proyecto, onChange: setProyecto, placeholder: "Todos los proyectos", options: proyectosDelCliente.map((p) => ({ value: p._id, label: p.name })) },
        ]}
        radioFilters={[
          { label: "Situación", value: situacion, onChange: setSituacion, options: SITUACIONES.map((x) => ({ value: x.clave, label: x.label })) },
          ...(esAdmin
            ? [
                {
                  label: "Campaña",
                  value: campaniaId,
                  onChange: setCampaniaId,
                  options: [{ value: "", label: "Global (todas las campañas)" }, ...campanias.map((c) => ({ value: c._id, label: `${c.nombre} (vence ${fechaDM(c.fechaLimite)})` }))],
                },
              ]
            : []),
        ]}
      />
      {!campaniaId ? (
        <p className="text-sm text-gray-600 dark:text-gray-300">
          <b className="text-gray-900 dark:text-white">{filas.length} personas</b>
          {filas.length !== datos.filas.length ? ` de ${datos.filas.length}` : ""} · {Math.round(saldoTotal * 10) / 10} días en el banco
          <span className="text-gray-400"> · El saldo total de cada persona, sumando todas las campañas y los negativos. Los vencimientos son de cada campaña: están en Campañas.</span>
        </p>
      ) : !deCampania ? (
        <LoadingSpinner message="Cargando datos..." />
      ) : (
        <p className="text-sm text-gray-600 dark:text-gray-300">
          <b className="text-gray-900 dark:text-white">{filasCampania.length} personas</b> · campaña <b>{deCampania.campania.nombre}</b>: lo ganado entre el {fechaDM(deCampania.campania.desde)} y el {fechaDM(deCampania.campania.hasta)}, que vence el{" "}
          <b>{fechaDM(deCampania.campania.fechaLimite)}</b> ({deCampania.campania.porConfiguracion ? `por configuración, ${deCampania.campania.estado}` : deCampania.campania.estado === "borrador" ? "en borrador: todavía no cambió ningún vencimiento" : deCampania.campania.estado}) · {Math.round(filasCampania.reduce((t, f) => t + f.disponibles, 0) * 10) / 10} días por tomar
        </p>
      )}
      {campaniaId && deCampania && (
        <TablaConEncabezadoFijo className="rounded border dark:border-slate-700" tabla="w-full text-sm" exportar={`banco-campania-${deCampania.campania.nombre}`}>
          <thead>
            <tr className="text-left text-xs uppercase text-gray-500 dark:text-gray-400">
              <th className="col-fija-izq px-3 py-2">Colaborador</th>
              <th className="px-3 py-2">Proyectos</th>
              <th className="px-3 py-2 text-right">Ganados</th>
              <th className="px-3 py-2 text-right">Tomados</th>
              <th className="px-3 py-2 text-right">Vencidos</th>
              <th className="px-3 py-2 text-right">Por tomar</th>
              <th className="px-3 py-2 text-right" title="El saldo en todo el banco: los negativos no se resetean con la campaña">
                Saldo global
              </th>
              <th className="col-acciones px-3 py-2">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {filasCampania.map((f) => (
              <tr key={f.userId} className="border-t border-gray-100 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-700/50">
                <td className="px-3 py-2 font-medium text-gray-900 dark:text-white whitespace-nowrap">{f.persona}</td>
                <td className="px-3 py-2 text-xs text-gray-600 dark:text-gray-300">{(proyectosDe.get(f.userId) || []).map((id) => nombreProyecto.get(id)).filter(Boolean).join(", ")}</td>
                <td className="px-3 py-2 text-right">{f.ganados}</td>
                <td className="px-3 py-2 text-right">{f.tomados}</td>
                <td className={`px-3 py-2 text-right ${f.vencidos ? "text-red-600" : ""}`}>{f.vencidos}</td>
                <td className="px-3 py-2 text-right font-bold text-emerald-600 dark:text-emerald-400">{f.disponibles}</td>
                <td className={`px-3 py-2 text-right font-semibold ${f.saldoGlobal < 0 ? "text-red-600" : ""}`}>{f.saldoGlobal}</td>
                <td className="px-3 py-2">
                  <button type="button" title="Ver movimientos" onClick={() => setAbierta({ userId: f.userId, persona: f.persona })} className="text-blue-600 hover:text-blue-800 dark:text-blue-400">
                    <FontAwesomeIcon icon={faEye} />
                  </button>
                </td>
              </tr>
            ))}
            {filasCampania.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-gray-500">
                  Nadie ganó compensatorios en el período de esta campaña con estos filtros.
                </td>
              </tr>
            )}
          </tbody>
        </TablaConEncabezadoFijo>
      )}
      {/* Sin vencimiento (18/12/2026, pedido del usuario): la fecha es de la campaña, y acá se repetía en cada fila. */}
      {!campaniaId && (
      <TablaConEncabezadoFijo className="rounded border dark:border-slate-700" tabla="w-full text-sm" exportar="banco-de-compensatorios">
        <thead>
          <tr className="text-left text-xs uppercase text-gray-500 dark:text-gray-400">
            <th className="col-fija-izq px-3 py-2">Colaborador</th>
            <th className="px-3 py-2">Proyectos</th>
            <th className="px-3 py-2 text-right">Saldo</th>
            <th className="px-3 py-2 text-right" title="Pedidos que esperan aprobación: están reservados y no se pueden volver a pedir">
              Pendientes
            </th>
            <th className="px-3 py-2 text-right">Generados</th>
            <th className="px-3 py-2 text-right">Usados</th>
            <th className="px-3 py-2 text-right">Vencidos</th>
            <th className="col-acciones px-3 py-2">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.userId} className="border-t border-gray-100 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-700/50">
              <td className="px-3 py-2 font-medium text-gray-900 dark:text-white whitespace-nowrap">{f.persona}</td>
              <td className="px-3 py-2 text-xs text-gray-600 dark:text-gray-300">{f.proyectoIds.map((id) => nombreProyecto.get(id)).filter(Boolean).join(", ")}</td>
              <td className={`px-3 py-2 text-right font-bold ${f.resumen.saldo < 0 ? "text-red-600" : "text-emerald-600 dark:text-emerald-400"}`}>{f.resumen.saldo}</td>
              <td className={`px-3 py-2 text-right ${f.pendientes ? "font-semibold text-amber-600 dark:text-amber-400" : "text-gray-400"}`}>{f.pendientes || 0}</td>
              <td className="px-3 py-2 text-right">{f.resumen.generados}</td>
              <td className="px-3 py-2 text-right">{f.resumen.usados}</td>
              <td className="px-3 py-2 text-right">{f.resumen.vencidos}</td>
              <td className="px-3 py-2">
                <button type="button" title="Ver movimientos" onClick={() => setAbierta({ userId: f.userId, persona: f.persona })} className="text-blue-600 hover:text-blue-800 dark:text-blue-400">
                  <FontAwesomeIcon icon={faEye} />
                </button>
              </td>
            </tr>
          ))}
          {filas.length === 0 && (
            <tr>
              <td colSpan={8} className="px-3 py-8 text-center text-gray-500">
                Nadie tiene movimientos con estos filtros.
              </td>
            </tr>
          )}
        </tbody>
      </TablaConEncabezadoFijo>
      )}
      {abierta && <DetallePersonaModal userId={abierta.userId} persona={abierta.persona} puedeAnular={esAdmin} onClose={() => setAbierta(null)} onCambio={cargar} />}
    </div>
  );
};

// ─── Por validar ──────────────────────────────────────────────────────────

const PorValidarSeccion: React.FC = () => {
  const [lista, setLista] = useState<PorValidar[] | null>(null);
  const [tildados, setTildados] = useState<Set<string>>(new Set());
  const [trabajando, setTrabajando] = useState(false);
  const cargar = useCallback(() => {
    compensatoriosAPI
      .porValidar()
      .then((l) => {
        setLista(l);
        setTildados(new Set());
      })
      .catch((e) => {
        sweetAlert.error("No se pudo cargar", errorDe(e));
        setLista([]);
      });
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const resolver = async (accion: "confirmar" | "rechazar", ids: string[]) => {
    if (!ids.length) return;
    let motivo: string | undefined;
    if (accion === "rechazar") {
      const r = await sweetAlert.prompt(`Rechazar ${ids.length} día(s)`, { text: "Motivo (le queda a la persona en el historial).", multilinea: true, confirmText: "Rechazar", mensajeVacio: "Escribí el motivo." });
      if (!r.isConfirmed) return;
      motivo = String(r.value);
    }
    setTrabajando(true);
    try {
      const r = await compensatoriosAPI.validar(ids, accion, motivo);
      sweetAlert.successBreve(accion === "confirmar" ? `Validados: ${r.hechos}` : `Rechazados: ${r.hechos}`, r.saltados.length ? r.saltados.join(" · ") : undefined);
      cargar();
      window.dispatchEvent(new Event("compensatorios:contadores"));
    } catch (e) {
      sweetAlert.error("No se pudo", errorDe(e));
    } finally {
      setTrabajando(false);
    }
  };

  if (!lista) return <LoadingSpinner message="Cargando datos..." />;
  const todos = lista.length > 0 && tildados.size === lista.length;
  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600 dark:text-gray-300">Los días que generaron los partes (feriado, franco, 12/08 o no laborable trabajado). Al validarlos pasan al saldo de la persona; rechazados, se anulan.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!tildados.size || trabajando} onClick={() => resolver("confirmar", [...tildados])} className="btn-primary text-sm disabled:opacity-50">
          <FontAwesomeIcon icon={faCheck} className="mr-1.5" />
          Validar {tildados.size || ""}
        </button>
        <button type="button" disabled={!tildados.size || trabajando} onClick={() => resolver("rechazar", [...tildados])} className="btn-secondary text-sm disabled:opacity-50">
          <FontAwesomeIcon icon={faXmark} className="mr-1.5" />
          Rechazar {tildados.size || ""}
        </button>
      </div>
      <TablaConEncabezadoFijo className="rounded border dark:border-slate-700" tabla="w-full text-sm" exportar="compensatorios-por-validar">
        <thead>
          <tr className="text-left text-xs uppercase text-gray-500 dark:text-gray-400">
            <th className="col-fija-izq px-3 py-2">
              <span className="flex items-center gap-2">
                <input type="checkbox" checked={todos} onChange={() => setTildados(todos ? new Set() : new Set(lista.map((m) => m._id)))} aria-label="Seleccionar todos" />
                Colaborador
              </span>
            </th>
            <th className="px-3 py-2">Fecha</th>
            <th className="px-3 py-2">Motivo</th>
            <th className="px-3 py-2">Proyecto</th>
            <th className="px-3 py-2">Parte</th>
            <th className="px-3 py-2 text-right">Días</th>
            <th className="px-3 py-2">Vence</th>
            <th className="col-acciones px-3 py-2">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {lista.map((m) => (
            <tr key={m._id} className="border-t border-gray-100 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-700/50">
              <td className="px-3 py-2 whitespace-nowrap">
                <label className="flex items-center gap-2 font-medium text-gray-900 dark:text-white">
                  <input
                    type="checkbox"
                    checked={tildados.has(m._id)}
                    onChange={() =>
                      setTildados((t) => {
                        const n = new Set(t);
                        if (n.has(m._id)) n.delete(m._id);
                        else n.add(m._id);
                        return n;
                      })
                    }
                  />
                  {m.persona}
                </label>
              </td>
              <td className="px-3 py-2 whitespace-nowrap">{fechaDM(m.fechaOrigen)}</td>
              <td className="px-3 py-2">
                {ETIQUETA_TIPO[m.tipo]}
                {m.feriado && <div className="text-xs text-gray-500">{m.feriado.nombre}</div>}
              </td>
              <td className="px-3 py-2">{m.proyecto}</td>
              <td className="px-3 py-2">
                {m.novedadId && (
                  <Link to={`/requests?report=${m.novedadId}`} className="text-blue-600 hover:underline dark:text-blue-400">
                    {m.novedad || "Ver parte"}
                  </Link>
                )}
              </td>
              <td className="px-3 py-2 text-right">{m.cantidad}</td>
              <td className="px-3 py-2 whitespace-nowrap">{fechaDM(m.vencimiento)}</td>
              <td className="px-3 py-2 whitespace-nowrap">
                <button type="button" title="Validar" disabled={trabajando} onClick={() => resolver("confirmar", [m._id])} className="mr-3 text-emerald-600 hover:text-emerald-800">
                  <FontAwesomeIcon icon={faCheck} />
                </button>
                <button type="button" title="Rechazar" disabled={trabajando} onClick={() => resolver("rechazar", [m._id])} className="text-red-500 hover:text-red-700">
                  <FontAwesomeIcon icon={faXmark} />
                </button>
              </td>
            </tr>
          ))}
          {lista.length === 0 && (
            <tr>
              <td colSpan={8} className="px-3 py-8 text-center text-gray-500">
                No hay días por validar.
              </td>
            </tr>
          )}
        </tbody>
      </TablaConEncabezadoFijo>
    </div>
  );
};

// ─── Solicitudes ──────────────────────────────────────────────────────────

const ESTADOS_FILTRO = [
  { valor: "pending", texto: "Pendientes" },
  { valor: "approved", texto: "Aprobadas" },
  { valor: "rejected", texto: "Rechazadas" },
  { valor: "cancelled", texto: "Canceladas" },
  { valor: "", texto: "Todas" },
];

/** El badge de la firma, el mismo de vacaciones y pedidos (nombre y color configurables). */
const FirmaDeSolicitud: React.FC<{ s: Solicitud }> = ({ s }) => {
  const base = etapaDeFirma({ requiere: s.requiresSignature, status: s.estado, signatureStatus: s.signatureStatus, enCircuito: s.firmaEnCircuito });
  if (!base) return <span className="text-xs text-gray-400">—</span>;
  return <StatusBadge type={BADGE_DE_BASE[base] as StatusType} size="sm" firma={{ entidad: "compensatorio", estadoFirmaId: s.estadoFirmaId }} />;
};

/*
  SOLICITUDES (18/12/2026, pedido del usuario: «la da el admin de desk, ni el supervisor ni el coordinador»): el paso 1
  del flujo. Desde acá se da la aprobación final; si a la jerarquía todavía le falta aprobar, se avisa pero no se frena.
*/
const SolicitudesSeccion: React.FC<{ esAdmin: boolean; onCantidad: (n: number | null) => void }> = ({ esAdmin, onCantidad }) => {
  const [estado, setEstado] = useState("pending");
  const [lista, setLista] = useState<Solicitud[] | null>(null);
  const cargar = useCallback(() => {
    setLista(null);
    compensatoriosAPI
      .solicitudes({ estado })
      .then(setLista)
      .catch((e) => {
        sweetAlert.error("No se pudo cargar", errorDe(e));
        setLista([]);
      });
  }, [estado]);
  useEffect(() => {
    cargar();
  }, [cargar]);
  useEffect(() => {
    onCantidad(lista ? lista.length : null);
  }, [lista, onCantidad]);
  const avisarMenu = () => void useFlujoFirmaStore.getState().cargar(true);

  const aprobar = async (s: Solicitud) => {
    const ok = await sweetAlert.confirmParrafos(`Aprobar ${s.numero}`, [`${s.persona}: ${s.fechas.map(fechaDM).join(", ")}.`, ...(s.paso && s.paso !== "admin" ? [`Todavía no la aprobó el ${ETIQUETA_PASO[s.paso].toLowerCase()}. Si seguís, queda aprobada sin esperarlo.`] : []), ...(s.avisos || [])], "Sí, aprobar");
    if (!ok.isConfirmed) return;
    try {
      await compensatoriosAPI.aprobar(s._id, true);
      cargar();
      avisarMenu();
    } catch (e) {
      sweetAlert.error("No se pudo aprobar", errorDe(e));
    }
  };
  const rechazar = async (s: Solicitud) => {
    const r = await sweetAlert.prompt(`Rechazar ${s.numero}`, { text: "Motivo (le llega a la persona).", multilinea: true, confirmText: "Rechazar", mensajeVacio: "Escribí el motivo." });
    if (!r.isConfirmed) return;
    try {
      await compensatoriosAPI.rechazar(s._id, String(r.value));
      cargar();
      avisarMenu();
    } catch (e) {
      sweetAlert.error("No se pudo rechazar", errorDe(e));
    }
  };
  const cancelar = async (s: Solicitud) => {
    const r = await sweetAlert.prompt(`Cancelar ${s.numero}`, { text: "Los días vuelven al banco. Motivo:", multilinea: true, confirmText: "Cancelar la solicitud", cancelText: "Volver", mensajeVacio: "Escribí el motivo." });
    if (!r.isConfirmed) return;
    try {
      await compensatoriosAPI.cancelar(s._id, String(r.value));
      cargar();
      avisarMenu();
    } catch (e) {
      sweetAlert.error("No se pudo cancelar", errorDe(e));
    }
  };
  const marcarFirmada = async (s: Solicitud) => {
    const ok = await sweetAlert.confirm(`¿Marcar firmada ${s.numero}?`, `${s.persona} ya firmó el documento por fuera de Dropbox Sign. Si va a firmar por Dropbox Sign, no hace falta: avanza sola.`, "Sí, firmada");
    if (!ok.isConfirmed) return;
    try {
      await compensatoriosAPI.marcarFirmada(s._id);
      cargar();
      avisarMenu();
    } catch (e) {
      sweetAlert.error("No se pudo marcar", errorDe(e));
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {ESTADOS_FILTRO.map((e) => (
          <button key={e.valor} type="button" onClick={() => setEstado(e.valor)} className={`rounded-full border px-3 py-1 text-xs font-semibold ${estado === e.valor ? "border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300" : "border-gray-300 text-gray-600 dark:border-gray-600 dark:text-gray-300"}`}>
            {e.texto}
          </button>
        ))}
      </div>
      {!lista ? (
        <LoadingSpinner message="Cargando datos..." />
      ) : (
        <TablaConEncabezadoFijo className="rounded border dark:border-slate-700" tabla="w-full text-sm" exportar="solicitudes-de-compensatorio">
          <thead>
            <tr className="text-left text-xs uppercase text-gray-500 dark:text-gray-400">
              <th className="col-fija-izq px-3 py-2">Colaborador</th>
              <th className="px-3 py-2">N°</th>
              <th className="px-3 py-2">Días</th>
              <th className="px-3 py-2">Proyecto</th>
              <th className="px-3 py-2">Estado</th>
              <th className="px-3 py-2">Firma</th>
              <th className="px-3 py-2">Avisos</th>
              <th className="col-acciones px-3 py-2">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((s) => (
              <tr key={s._id} className="border-t border-gray-100 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-700/50">
                <td className="px-3 py-2 font-medium text-gray-900 dark:text-white whitespace-nowrap">{s.persona}</td>
                <td className="px-3 py-2 whitespace-nowrap">{s.numero}</td>
                <td className="px-3 py-2">
                  {s.fechas.map(fechaDM).join(", ")} <span className="text-xs text-gray-500">({s.cantidadDias})</span>
                  {s.comentario && <div className="text-xs text-gray-500">«{s.comentario}»</div>}
                </td>
                <td className="px-3 py-2">{s.proyecto}</td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {ETIQUETA_ESTADO_SOLICITUD[s.estado]}
                  {s.paso && <div className="text-xs text-gray-500">Espera: {ETIQUETA_PASO[s.paso]}</div>}
                  {s.rechazo && <div className="text-xs text-red-500">{s.rechazo.motivo}</div>}
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <FirmaDeSolicitud s={s} />
                </td>
                <td className="px-3 py-2 text-xs text-amber-600">{(s.avisos || []).join(" ")}</td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {s.pdfPreAprobacionUrl && (
                    <a href={`${import.meta.env.VITE_API_URL}${s.pdfPreAprobacionUrl}`} target="_blank" rel="noopener noreferrer" title="Ver documento" className="mr-3 text-violet-600 hover:text-violet-800">
                      <FontAwesomeIcon icon={faFilePdf} />
                    </a>
                  )}
                  {esAdmin && s.estado === "approved" && s.requiresSignature && s.signatureStatus !== "signed" && !s.firmaEnCircuito && (
                    <button type="button" title="Marcar firmada (firmó por fuera de Dropbox Sign)" onClick={() => marcarFirmada(s)} className="mr-3 text-blue-600 hover:text-blue-800 dark:text-blue-400">
                      <FontAwesomeIcon icon={faPenToSquare} />
                    </button>
                  )}
                  {esAdmin && s.estado === "pending" && (
                    <>
                      <button type="button" title="Aprobar" onClick={() => aprobar(s)} className="mr-3 text-emerald-600 hover:text-emerald-800">
                        <FontAwesomeIcon icon={faCheck} />
                      </button>
                      <button type="button" title="Rechazar" onClick={() => rechazar(s)} className="mr-3 text-red-500 hover:text-red-700">
                        <FontAwesomeIcon icon={faXmark} />
                      </button>
                    </>
                  )}
                  {esAdmin && (s.estado === "pending" || s.estado === "approved") && (
                    <button type="button" title="Cancelar (devuelve los días)" onClick={() => cancelar(s)} className="text-gray-500 hover:text-gray-800 dark:hover:text-gray-200">
                      <FontAwesomeIcon icon={faRotate} />
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {lista.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-gray-500">
                  No hay solicitudes.
                </td>
              </tr>
            )}
          </tbody>
        </TablaConEncabezadoFijo>
      )}
    </div>
  );
};

// ─── Importar y reprocesar ────────────────────────────────────────────────

const ImportarSeccion: React.FC = () => {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [vista, setVista] = useState<any | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [desde, setDesde] = useState(() => `${hoy().slice(0, 7)}-01`);
  const [hasta, setHasta] = useState(hoy);
  const [reproceso, setReproceso] = useState<any | null>(null);

  const bajarPlantilla = async () => {
    const blob = await compensatoriosAPI.plantilla();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "plantilla-compensatorios.xlsx";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const importar = async (enSeco: boolean) => {
    if (!archivo) return;
    setTrabajando(true);
    try {
      const r = await compensatoriosAPI.importar(archivo, enSeco);
      setVista(r);
      if (!enSeco) sweetAlert.success("Importado", `${r.validas} fila(s), ${r.dias} día(s).`);
    } catch (e) {
      sweetAlert.error("No se pudo importar", errorDe(e));
    } finally {
      setTrabajando(false);
    }
  };
  const reprocesar = async (enSeco: boolean) => {
    setTrabajando(true);
    try {
      setReproceso(await compensatoriosAPI.reprocesar(desde, hasta, enSeco));
    } catch (e) {
      sweetAlert.error("No se pudo reprocesar", errorDe(e));
    } finally {
      setTrabajando(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="space-y-3 rounded-lg border border-gray-200 p-4 dark:border-gray-700">
        <h3 className="font-semibold text-gray-900 dark:text-white">Importación inicial de saldos</h3>
        <p className="text-sm text-gray-600 dark:text-gray-300">Un Excel con CUIL (o DNI o email), días, fecha y comentario. Cada fila suma días ya validados que vencen el 31/03 del año siguiente a su fecha (o en la fecha límite de la campaña que cubre esa fecha). Primero se ve la vista previa; subir dos veces el mismo archivo no duplica.</p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={bajarPlantilla} className="btn-secondary text-sm">
            <FontAwesomeIcon icon={faDownload} className="mr-1.5" />
            Plantilla
          </button>
          <input
            type="file"
            accept=".xlsx,.xls"
            onChange={(e) => {
              setArchivo(e.target.files?.[0] ?? null);
              setVista(null);
            }}
            className="text-sm"
          />
        </div>
        <div className="flex gap-2">
          <button type="button" disabled={!archivo || trabajando} onClick={() => importar(true)} className="btn-secondary text-sm disabled:opacity-50">
            Vista previa
          </button>
          <button type="button" disabled={!vista || !vista.enSeco || !vista.validas || trabajando} onClick={() => importar(false)} className="btn-primary text-sm disabled:opacity-50">
            <FontAwesomeIcon icon={faUpload} className="mr-1.5" />
            Importar {vista?.validas ? `${vista.validas} fila(s)` : ""}
          </button>
        </div>
        {vista && (
          <div className="space-y-2 text-sm">
            <p>
              {vista.total} filas · <b className="text-emerald-600">{vista.validas} válidas</b> ({vista.dias} días) · <b className="text-red-600">{vista.conError} con error</b>
              {vista.yaImportadas ? ` · ${vista.yaImportadas} ya importadas` : ""}
            </p>
            <div className="max-h-80 overflow-auto rounded border dark:border-gray-700">
              <table className="w-full text-xs">
                <tbody>
                  {vista.filas.map((f: any) => (
                    <tr key={f.fila} className={`border-t dark:border-gray-700 ${f.error ? "text-red-600" : f.yaImportada ? "text-gray-400" : ""}`}>
                      <td className="px-2 py-1">Fila {f.fila}</td>
                      <td className="px-2 py-1">{f.persona || "—"}</td>
                      <td className="px-2 py-1">{f.dias ?? ""}</td>
                      <td className="px-2 py-1">{fechaDM(f.fecha)}</td>
                      <td className="px-2 py-1">{f.error || (f.yaImportada ? "Ya importada" : `Vence ${fechaDM(f.vencimiento)}`)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <section className="space-y-3 rounded-lg border border-gray-200 p-4 dark:border-gray-700">
        <h3 className="font-semibold text-gray-900 dark:text-white">Reprocesar partes</h3>
        <p className="text-sm text-gray-600 dark:text-gray-300">Vuelve a pasar por el banco los partes de un período: sirve si se cargó un feriado después, o para generar lo de partes viejos. Lo ya generado no se duplica. Primero se simula.</p>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="input-field max-w-[11rem]" />
          <span className="text-sm text-gray-500">al</span>
          <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="input-field max-w-[11rem]" />
        </div>
        <div className="flex gap-2">
          <button type="button" disabled={trabajando} onClick={() => reprocesar(true)} className="btn-secondary text-sm disabled:opacity-50">
            Simular
          </button>
          <button type="button" disabled={trabajando || !reproceso?.enSeco} onClick={() => reprocesar(false)} className="btn-primary text-sm disabled:opacity-50">
            Aplicar
          </button>
        </div>
        {trabajando && <LoadingSpinner message="Procesando..." />}
        {reproceso && (
          <div className="space-y-1 text-sm">
            <p>
              {reproceso.enSeco ? "Simulación" : "Aplicado"}: {reproceso.partes} partes ·{" "}
              {Object.entries(reproceso.porAccion)
                .map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`)
                .join(" · ") || "sin cambios"}
            </p>
            <ul className="max-h-64 list-disc overflow-auto pl-5 text-xs text-gray-600 dark:text-gray-300">
              {reproceso.acciones.slice(0, 200).map((a: any, i: number) => (
                <li key={i}>{a.detalle}</li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
};

// ─── Campañas (17/12/2026) ───────────────────────────────────────────────

const ESTILO_ESTADO: Record<CampaniaCompensatorio["estado"], string> = {
  borrador: "bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200",
  lanzada: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
  cerrada: "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
};
const ETIQUETA_ESTADO_CAMPANIA: Record<CampaniaCompensatorio["estado"], string> = { borrador: "Borrador", lanzada: "Lanzada", cerrada: "Cerrada" };

const nuevaCampania = (): DatosCampania => {
  const anio = Number(hoy().slice(0, 4));
  return { nombre: `Compensatorios ${anio}`, desde: `${anio}-01-01`, hasta: `${anio}-12-31`, fechaLimite: `${anio + 1}-03-31` };
};

const CampaniasSeccion: React.FC = () => {
  const [lista, setLista] = useState<CampaniaCompensatorio[] | null>(null);
  const [form, setForm] = useState<{ id: string | null; datos: DatosCampania; lanzada: boolean } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [detalle, setDetalle] = useState<{ campania: CampaniaCompensatorio; filas: FilaCampania[] } | null>(null);
  const [verPersona, setVerPersona] = useState<{ userId: string; persona: string } | null>(null);

  const cargar = useCallback(() => {
    compensatoriosAPI
      .campanias()
      .then(setLista)
      .catch((e) => {
        sweetAlert.error("No se pudieron cargar las campañas", errorDe(e));
        setLista([]);
      });
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);
  useEffect(() => {
    if (!abierta) return setDetalle(null);
    setDetalle(null);
    compensatoriosAPI
      .campania(abierta)
      .then(setDetalle)
      .catch((e) => {
        sweetAlert.error("No se pudo cargar la campaña", errorDe(e));
        setAbierta(null);
      });
  }, [abierta]);

  const guardar = async () => {
    if (!form) return;
    setGuardando(true);
    try {
      if (form.id) {
        const r = await compensatoriosAPI.editarCampania(form.id, form.datos);
        if (form.lanzada) sweetAlert.success("Campaña actualizada", `${r.lotesMovidos} lote(s) con el vencimiento nuevo.`);
      } else await compensatoriosAPI.crearCampania(form.datos);
      setForm(null);
      cargar();
      if (form.id && abierta === form.id) setAbierta(null);
    } catch (e) {
      sweetAlert.error("No se pudo guardar", errorDe(e));
    } finally {
      setGuardando(false);
    }
  };
  const lanzar = async (c: CampaniaCompensatorio) => {
    const ok = await sweetAlert.confirm(
      `¿Lanzar «${c.nombre}»?`,
      `Los compensatorios ganados entre el ${fechaDM(c.desde)} y el ${fechaDM(c.hasta)} van a vencer el ${fechaDM(c.fechaLimite)} en lugar del vencimiento de la configuración. Lo que no se tome para esa fecha se pierde. Se avisa a cada persona con días para tomar.`,
      "Sí, lanzar",
    );
    if (!ok.isConfirmed) return;
    try {
      const r = await compensatoriosAPI.lanzarCampania(c._id);
      sweetAlert.success("Campaña lanzada", `${r.lotesMovidos} lote(s) con el vencimiento de la campaña · ${r.avisadas} persona(s) avisadas.`);
      cargar();
    } catch (e) {
      sweetAlert.error("No se pudo lanzar", errorDe(e));
    }
  };
  const eliminar = async (c: CampaniaCompensatorio) => {
    const ok = await sweetAlert.confirm(
      `¿Eliminar «${c.nombre}»?`,
      c.estado === "lanzada" ? `Los compensatorios ganados en el período vuelven a vencer según la configuración.` : "Es un borrador: no cambia ningún vencimiento.",
    );
    if (!ok.isConfirmed) return;
    try {
      await compensatoriosAPI.eliminarCampania(c._id);
      if (abierta === c._id) setAbierta(null);
      cargar();
    } catch (e) {
      sweetAlert.error("No se pudo eliminar", errorDe(e));
    }
  };

  if (!lista) return <LoadingSpinner message="Cargando datos..." />;
  const totales = detalle?.filas.reduce((t, f) => ({ ganados: t.ganados + f.ganados, tomados: t.tomados + f.tomados, vencidos: t.vencidos + f.vencidos, disponibles: t.disponibles + f.disponibles }), { ganados: 0, tomados: 0, vencidos: 0, disponibles: 0 });
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-gray-600 dark:text-gray-300">Cada año es una campaña «por configuración» (lo ganado en el año vence en la fecha de la configuración, hoy el 31/03 del año siguiente). Una campaña propia cambia esa fecha para lo ganado en su período. Lo que no se toma para la fecha límite se pierde; los saldos negativos no se resetean: siguen en el global.</p>
        <button type="button" onClick={() => setForm({ id: null, datos: nuevaCampania(), lanzada: false })} className="btn-primary ml-auto text-sm">
          <FontAwesomeIcon icon={faPlus} className="mr-1.5" />
          Nueva campaña
        </button>
      </div>

      <TablaConEncabezadoFijo className="rounded border dark:border-slate-700" tabla="w-full text-sm" exportar="campanias-de-compensatorios">
        <thead>
          <tr className="text-left text-xs uppercase text-gray-500 dark:text-gray-400">
            <th className="col-fija-izq px-3 py-2">Campaña</th>
            <th className="px-3 py-2">Ganados entre</th>
            <th className="px-3 py-2">Fecha límite</th>
            <th className="px-3 py-2">Estado</th>
            <th className="px-3 py-2 text-right">Días ganados</th>
            <th className="px-3 py-2 text-right">Personas</th>
            <th className="col-acciones px-3 py-2">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {lista.map((c) => (
            <tr key={c._id} className={`border-t border-gray-100 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-700/50 ${abierta === c._id ? "bg-blue-50 dark:bg-blue-900/20" : ""}`}>
              <td className="px-3 py-2 font-medium text-gray-900 dark:text-white whitespace-nowrap">{c.nombre}</td>
              <td className="px-3 py-2 whitespace-nowrap">
                {fechaDM(c.desde)} al {fechaDM(c.hasta)}
              </td>
              <td className="px-3 py-2 font-semibold whitespace-nowrap">{fechaDM(c.fechaLimite)}</td>
              <td className="px-3 py-2">
                <span className={`rounded px-2 py-0.5 text-xs font-medium ${ESTILO_ESTADO[c.estado]}`}>{ETIQUETA_ESTADO_CAMPANIA[c.estado]}</span>
                {c.porConfiguracion && (
                  <span className="ml-1 rounded bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-900/40 dark:text-blue-300" title="Sale del vencimiento de la configuración: lo ganado en el año que no cubre otra campaña. Para cambiar su fecha, creá una campaña para ese período.">
                    Por configuración
                  </span>
                )}
              </td>
              <td className="px-3 py-2 text-right">{c.ganados ?? 0}</td>
              <td className="px-3 py-2 text-right">{c.personas ?? 0}</td>
              <td className="px-3 py-2 whitespace-nowrap">
                <div className="flex items-center gap-3">
                  <button type="button" title="Ver personas" onClick={() => setAbierta(abierta === c._id ? null : c._id)} className="text-blue-600 hover:text-blue-800 dark:text-blue-400">
                    <FontAwesomeIcon icon={faEye} />
                  </button>
                  {c.estado !== "cerrada" && !c.porConfiguracion && (
                    <button type="button" title="Editar" onClick={() => setForm({ id: c._id, datos: { nombre: c.nombre, desde: c.desde, hasta: c.hasta, fechaLimite: c.fechaLimite }, lanzada: c.estado === "lanzada" })} className="text-gray-600 hover:text-gray-900 dark:text-gray-300">
                      <FontAwesomeIcon icon={faPen} />
                    </button>
                  )}
                  {c.estado === "borrador" && (
                    <button type="button" onClick={() => lanzar(c)} className="rounded bg-emerald-600 px-2 py-0.5 text-xs font-medium text-white hover:bg-emerald-700">
                      <FontAwesomeIcon icon={faRocket} className="mr-1" />
                      Lanzar
                    </button>
                  )}
                  {c.estado !== "cerrada" && !c.porConfiguracion && (
                    <button type="button" title="Eliminar" onClick={() => eliminar(c)} className="text-red-600 hover:text-red-800">
                      <FontAwesomeIcon icon={faTrash} />
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
          {lista.length === 0 && (
            <tr>
              <td colSpan={7} className="px-3 py-8 text-center text-gray-500">
                Todavía no hay campañas. Sin campaña, los compensatorios vencen según la configuración.
              </td>
            </tr>
          )}
        </tbody>
      </TablaConEncabezadoFijo>

      {abierta && (
        <section className="space-y-2">
          {!detalle ? (
            <LoadingSpinner message="Cargando datos..." />
          ) : (
            <>
              <div className="flex flex-wrap items-baseline gap-2">
                <h3 className="font-semibold text-gray-900 dark:text-white">{detalle.campania.nombre}</h3>
                <span className="text-sm text-gray-600 dark:text-gray-300">
                  {detalle.campania.estado === "borrador" ? "En borrador: al lanzarla vencería el" : "Vence el"} <b>{fechaDM(detalle.campania.fechaLimite)}</b>
                </span>
                {totales && (
                  <span className="ml-auto text-sm text-gray-500">
                    {detalle.filas.length} personas · {r1(totales.ganados)} ganados · {r1(totales.tomados)} tomados · {r1(totales.vencidos)} vencidos · <b className="text-emerald-600">{r1(totales.disponibles)} por tomar</b>
                  </span>
                )}
              </div>
              <TablaConEncabezadoFijo className="rounded border dark:border-slate-700" tabla="w-full text-sm" exportar={`campania-${detalle.campania.nombre}`}>
                <thead>
                  <tr className="text-left text-xs uppercase text-gray-500 dark:text-gray-400">
                    <th className="col-fija-izq px-3 py-2">Colaborador</th>
                    <th className="px-3 py-2 text-right">Ganados</th>
                    <th className="px-3 py-2 text-right">Tomados</th>
                    <th className="px-3 py-2 text-right">Vencidos</th>
                    <th className="px-3 py-2 text-right">Por tomar</th>
                    <th className="col-acciones px-3 py-2">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {detalle.filas.map((f) => (
                    <tr key={f.userId} className="border-t border-gray-100 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-700/50">
                      <td className="px-3 py-2 font-medium text-gray-900 dark:text-white whitespace-nowrap">{f.persona}</td>
                      <td className="px-3 py-2 text-right">{f.ganados}</td>
                      <td className="px-3 py-2 text-right">{f.tomados}</td>
                      <td className={`px-3 py-2 text-right ${f.vencidos ? "text-red-600" : ""}`}>{f.vencidos}</td>
                      <td className="px-3 py-2 text-right font-bold text-emerald-600 dark:text-emerald-400">{f.disponibles}</td>
                      <td className="px-3 py-2">
                        <button type="button" title="Ver movimientos" onClick={() => setVerPersona({ userId: f.userId, persona: f.persona })} className="text-blue-600 hover:text-blue-800 dark:text-blue-400">
                          <FontAwesomeIcon icon={faEye} />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {detalle.filas.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-3 py-8 text-center text-gray-500">
                        Nadie ganó compensatorios en este período.
                      </td>
                    </tr>
                  )}
                </tbody>
              </TablaConEncabezadoFijo>
            </>
          )}
        </section>
      )}

      {form && (
        <Modal
          isOpen
          onClose={() => setForm(null)}
          title={form.id ? "Editar campaña" : "Nueva campaña"}
          size="md"
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setForm(null)} className="btn-secondary text-sm">
                Cancelar
              </button>
              <button type="button" disabled={guardando} onClick={guardar} className="btn-primary text-sm disabled:opacity-50">
                <FontAwesomeIcon icon={faCheck} className="mr-1.5" />
                Guardar
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <Campo titulo="Nombre">
              <input value={form.datos.nombre} onChange={(e) => setForm({ ...form, datos: { ...form.datos, nombre: e.target.value } })} className="input-field" />
            </Campo>
            <Campo titulo="Compensatorios ganados entre" ayuda="El día trabajado (feriado o franco) tiene que caer en este período.">
              <div className="flex flex-wrap items-center gap-2">
                <input type="date" value={form.datos.desde} onChange={(e) => setForm({ ...form, datos: { ...form.datos, desde: e.target.value } })} className="input-field max-w-[11rem]" />
                <span className="text-sm text-gray-500">y</span>
                <input type="date" value={form.datos.hasta} onChange={(e) => setForm({ ...form, datos: { ...form.datos, hasta: e.target.value } })} className="input-field max-w-[11rem]" />
              </div>
            </Campo>
            <Campo titulo="Fecha límite para tomarlos" ayuda="Lo que no se tome para esta fecha se pierde. Reemplaza el vencimiento de la configuración para lo ganado en el período.">
              <input type="date" value={form.datos.fechaLimite} onChange={(e) => setForm({ ...form, datos: { ...form.datos, fechaLimite: e.target.value } })} className="input-field max-w-[11rem]" />
            </Campo>
            {form.lanzada && <p className="text-xs text-amber-700 dark:text-amber-400">La campaña está lanzada: al guardar se mueve el vencimiento de los compensatorios del período.</p>}
          </div>
        </Modal>
      )}

      {verPersona && <DetallePersonaModal userId={verPersona.userId} persona={verPersona.persona} puedeAnular onClose={() => setVerPersona(null)} onCambio={() => abierta && compensatoriosAPI.campania(abierta).then(setDetalle)} />}
    </div>
  );
};

// ─── Configuración ────────────────────────────────────────────────────────

/**
 * Un campo de la configuración: título arriba, el control y la ayuda abajo, todo alineado a la izquierda.
 * Afuera del componente: definido adentro, cada tecla lo volvía a montar y el input perdía el foco.
 */
const Campo: React.FC<{ titulo: string; ayuda?: React.ReactNode; children: React.ReactNode }> = ({ titulo, ayuda, children }) => (
  <div className="flex flex-col items-start gap-1.5">
    <span className="text-sm font-medium text-gray-700 dark:text-gray-200">{titulo}</span>
    {children}
    {ayuda && <span className="text-xs text-gray-500">{ayuda}</span>}
  </div>
);

export const ConfigCompensatoriosSeccion: React.FC = () => {
  const [c, setC] = useState<ConfigCompensatorios | null>(null);
  const [guardando, setGuardando] = useState(false);
  const puedeAbrir = usePuedeAbrir();
  useEffect(() => {
    compensatoriosAPI
      .config()
      .then(setC)
      .catch((e) => sweetAlert.error("No se pudo cargar", errorDe(e)));
  }, []);
  if (!c) return <LoadingSpinner message="Cargando datos..." />;
  // El año del campo fecha: el que viene (lo generado este año vence el año próximo).
  const anioEjemplo = new Date().getFullYear() + 1;
  const num = (k: keyof ConfigCompensatorios) => (e: React.ChangeEvent<HTMLInputElement>) => setC({ ...c, [k]: Number(e.target.value) });
  const guardar = async () => {
    setGuardando(true);
    try {
      setC(await compensatoriosAPI.guardarConfig({ vencimiento: c.vencimiento, avisoMinimoDias: c.avisoMinimoDias, maximoContinuoDias: c.maximoContinuoDias, generaPorFranco: c.generaPorFranco, diasPorFeriado: c.diasPorFeriado, diasPorFranco: c.diasPorFranco, tiposDeFeriadoQueGeneran: c.tiposDeFeriadoQueGeneran, alertasVencimientoDias: c.alertasVencimientoDias, cancelacionHastaDiasAntes: c.cancelacionHastaDiasAntes, requiereFirma: c.requiereFirma }));
      sweetAlert.successBreve("Guardado");
    } catch (e) {
      sweetAlert.error("No se pudo guardar", errorDe(e));
    } finally {
      setGuardando(false);
    }
  };
  return (
    <div className="space-y-10">
    {/* Una sola columna a la izquierda (15/12/2026, pedido del usuario), con el mismo espacio entre campos. */}
    <div className="max-w-xl flex flex-col items-start gap-6">
      {/* Campo fecha (15/12/2026, pedido del usuario). Se guarda sólo día y mes: el año es siempre el siguiente al día trabajado. */}
      <Campo
        titulo="Vencimiento"
        ayuda={`Se usan el día y el mes: vencen en esa fecha del año siguiente al día trabajado. Ej.: trabajado el 08/12/${anioEjemplo - 1}, vence el ${String(c.vencimiento.dia).padStart(2, "0")}/${String(c.vencimiento.mes).padStart(2, "0")}/${anioEjemplo}. CCT 634/11: 31/03.`}
      >
        <input
          type="date"
          required
          value={`${anioEjemplo}-${String(c.vencimiento.mes).padStart(2, "0")}-${String(Math.min(c.vencimiento.dia, new Date(Date.UTC(anioEjemplo, c.vencimiento.mes, 0)).getUTCDate())).padStart(2, "0")}`}
          onChange={(e) => {
            const [, mes, dia] = e.target.value.split("-").map(Number);
            if (mes && dia) setC({ ...c, vencimiento: { dia, mes } });
          }}
          className="input-field w-48"
        />
      </Campo>
      <Campo titulo="Aviso mínimo (días)" ayuda="Con cuánta anticipación se pide.">
        <input type="number" min={0} value={c.avisoMinimoDias} onChange={num("avisoMinimoDias")} className="input-field w-28" />
      </Campo>
      <Campo titulo="Máximo de días seguidos">
        <input type="number" min={1} value={c.maximoContinuoDias} onChange={num("maximoContinuoDias")} className="input-field w-28" />
      </Campo>
      <Campo titulo="Cancelar una aprobada hasta (días antes)" ayuda="Después, sólo el admin la cancela.">
        <input type="number" min={0} value={c.cancelacionHastaDiasAntes} onChange={num("cancelacionHastaDiasAntes")} className="input-field w-28" />
      </Campo>
      <Campo titulo="Días por feriado trabajado">
        <input type="number" min={0} step={0.5} value={c.diasPorFeriado} onChange={num("diasPorFeriado")} className="input-field w-28" />
      </Campo>
      <Campo titulo="Días por franco trabajado" ayuda="Fijo: un día que no está en los días de la semana de su contrato. Rotativo: sólo con un contrato de un tipo «Es franco trabajado» ese día (p. ej. Servicios Franco).">
        <div className="flex items-center gap-3">
          <input type="number" min={0} step={0.5} value={c.diasPorFranco} onChange={num("diasPorFranco")} className="input-field w-28" disabled={!c.generaPorFranco} />
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={c.generaPorFranco} onChange={(e) => setC({ ...c, generaPorFranco: e.target.checked })} />
            Genera por franco
          </label>
        </div>
      </Campo>
      <Campo titulo="Avisos de vencimiento (días antes)" ayuda="Separados por coma. A la persona y al coordinador.">
        <input
          value={c.alertasVencimientoDias.join(", ")}
          onChange={(e) =>
            setC({
              ...c,
              alertasVencimientoDias: e.target.value
                .split(/[,\s]+/)
                .map(Number)
                .filter((n) => Number.isFinite(n) && n > 0),
            })
          }
          className="input-field w-40"
        />
      </Campo>
      <Campo
        titulo="Tipos de feriado que generan compensatorio"
        ayuda={
          <>
            El calendario está en{" "}
            <Link to="/holidays" className="text-blue-600 hover:underline dark:text-blue-400">
              Configuración › Feriados
            </Link>
            . El 12/08 va como «Convencional».
          </>
        }
      >
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {TIPOS_DE_FERIADO.map((t) => (
            <label key={t} className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" checked={c.tiposDeFeriadoQueGeneran.includes(t)} onChange={(e) => setC({ ...c, tiposDeFeriadoQueGeneran: e.target.checked ? [...c.tiposDeFeriadoQueGeneran, t] : c.tiposDeFeriadoQueGeneran.filter((x) => x !== t) })} />
              {t}
            </label>
          ))}
        </div>
      </Campo>
      {/* El documento de la solicitud (18/12/2026, pedido del usuario: «igual al de pedidos, junto con su plantilla, como vacaciones»). */}
      <Campo titulo="Documento de la solicitud" ayuda="Al aprobarla, la persona firma el documento de la solicitud por el mismo circuito que vacaciones y pedidos.">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={c.requiereFirma !== false} onChange={(e) => setC({ ...c, requiereFirma: e.target.checked })} />
            Requiere firma
          </label>
          {puedeAbrir("/pdfs-compensatorios") && (
            <Link to="/pdfs-compensatorios" className="btn-secondary text-sm">
              <FontAwesomeIcon icon={faFileContract} className="mr-1.5" />
              Plantillas | Compensatorios
            </Link>
          )}
        </div>
      </Campo>
      <button type="button" onClick={guardar} disabled={guardando} className="btn-primary disabled:opacity-50">
        Guardar
      </button>
    </div>
    <EstadosFirmaConfig entidad="compensatorio" />
    </div>
  );
};

// ─── La página ────────────────────────────────────────────────────────────

// Fuera del menú desde el 18/12/2026 (ver `config/seccionesCompensatorios.ts`); quedan por si vuelven.
void [PorValidarSeccion, ImportarSeccion];

export const CompensatoriosPage: React.FC = () => {
  const { pathname } = useLocation();
  const seccion = seccionDeRuta(pathname);
  const { hasPermission } = useAuthStore();
  const esAdmin = hasPermission("admin_compensatorios:view");
  const def = SECCIONES_COMPENSATORIOS.find((s) => s.clave === seccion)!;
  const [verInfo, setVerInfo] = useState(false);
  const [cantidad, setCantidad] = useState<number | null>(null);
  return (
    <PageLayout
      title={`Compensatorios | ${def.label}`}
      itemCount={(seccion === "banco" || seccion === "solicitudes") && cantidad != null ? cantidad : undefined}
      faIcon={{ icon: faScaleBalanced }}
      titleBadge={seccion === "solicitudes" ? <PasoDelFlujoFirma entidad="compensatorio" clave="solicitudes" /> : undefined}
      // Cómo se generan ante un feriado o un franco (15/12/2026, pedido del usuario): en todas las secciones.
      infoModal={{ isOpen: verInfo, onOpen: () => setVerInfo(true), onClose: () => setVerInfo(false), title: "Cómo se generan los compensatorios", size: "lg", content: <ComoSeGeneran /> }}
    >
      {seccion === "banco" && <Banco esAdmin={esAdmin} onCantidad={setCantidad} />}
      {seccion === "solicitudes" && <SolicitudesSeccion esAdmin={esAdmin} onCantidad={setCantidad} />}
      {seccion === "campanias" && <CampaniasSeccion />}
      {seccion === "config" && <ConfigCompensatoriosSeccion />}
    </PageLayout>
  );
};

export default CompensatoriosPage;
