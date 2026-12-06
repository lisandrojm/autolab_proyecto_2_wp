import React, { useEffect, useMemo, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faToggleOn, faMobileAlt, faUserShield, faBriefcase, faShieldHalved, faSearch, faLock } from "@fortawesome/free-solid-svg-icons";
import { PageLayout } from "../components/ui/PageLayout";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { useAuthStore } from "../stores/authStore";
import { rolesAPI, type Role } from "../api/roles";
import { sweetAlert } from "../utils/sweetAlert";
import { AVAILABLE_PERMISSIONS, MODULE_LABELS, SUPERADMIN_ONLY_PERMISSIONS } from "./RolesPage";
import { MOBILE_GRUPOS, MOBILE_ITEMS, PROJECT_COORDINATOR, PROJECT_SUPERVISOR } from "../utils/permisosMobile";
import { usePermisosInactivosStore } from "../stores/permisosInactivosStore";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * PERMISOS: CUÁLES SE PUEDEN ASIGNAR, PARA TODA LA PLATAFORMA
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Un permiso INACTIVO está en desarrollo: la función se sigue viendo DONDE SE USA —el ítem del menú de
 * la plataforma, la tarjeta del inicio del móvil—, pero gris, con «En desarrollo» y sin poder entrar.
 * En los roles no cambia nada: se asigna igual, así cuando se active ya está dado a quien corresponde.
 * Es una sola lista para toda la plataforma y se maneja acá, de una vez. Sólo el SuperAdmin la cambia,
 * y para él las funciones inactivas siguen andando: es quien las prueba.
 *
 * Los grupos y los nombres son los MISMOS del editor de roles (se importan de ahí): si esta pantalla
 * los tuviera propios, se desfasarían y no se sabría qué se está apagando.
 */

interface ItemPermiso {
  permiso: string;
  label: string;
  ayuda?: string;
  /** Es de la app: se elige si lo ve el coordinador, el supervisor o ambos (ver `QuienLoVe`). */
  mobile?: boolean;
}

/*
  QUIÉN LO VE EN LA APP: COORDINADOR, SUPERVISOR O AMBOS (03/12/2026, pedido del usuario). Cada función de la app
  se le da o se le saca a los roles que coordinan proyectos (capacidad «Coordinador del Proyecto») y a los que
  supervisan áreas y turnos («Supervisa áreas y turnos»), del tenant en el que se está. Se reconocen por la
  capacidad y no por el nombre del rol. Es lo mismo que tildarlo en Usuarios → Roles, de una vez para los dos.
*/
/*
  Tres switches por función (03/12/2026, «que sean switchs» y «agregar colaborador»). El Colaborador no tiene
  capacidad: es el rol por defecto (el que recibe toda alta) o, si no hay, el que se llama así.
*/
const TIPOS_DE_ROL = [
  { clave: "colaborador", label: "Colaborador", capacidad: null },
  { clave: "coordinador", label: "Coordinador", capacidad: PROJECT_SUPERVISOR },
  { clave: "supervisor", label: "Supervisor", capacidad: PROJECT_COORDINATOR },
] as const;
type TipoDeRol = (typeof TIPOS_DE_ROL)[number];

/** Un switch chico con su nombre debajo: una columna por tipo de rol. */
const SwitchRol: React.FC<{ label: string; estado: "si" | "no" | "algunos"; disabled?: boolean; titulo: string; onClick: () => void }> = ({ label, estado, disabled, titulo, onClick }) => (
  <button type="button" onClick={onClick} disabled={disabled} aria-pressed={estado === "si"} title={titulo} className="flex w-20 shrink-0 flex-col items-center gap-1 disabled:opacity-40">
    <span className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${estado === "si" ? "bg-blue-600" : estado === "algunos" ? "bg-blue-300 dark:bg-blue-800" : "bg-gray-300 dark:bg-gray-600"}`}>
      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${estado === "no" ? "translate-x-0.5" : "translate-x-4"}`} />
    </span>
    <span className={`text-[10px] font-semibold ${estado === "no" ? "text-gray-400" : "text-blue-700 dark:text-blue-300"}`}>{estado === "algunos" ? `${label} (algunos)` : label}</span>
  </button>
);

interface GrupoPermisos {
  clave: string;
  titulo: string;
  descripcion?: string;
  items: ItemPermiso[];
}

interface Seccion {
  titulo: string;
  icono: any;
  grupos: GrupoPermisos[];
}

const normalizar = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

const Interruptor: React.FC<{ activo: boolean; onClick: () => void; disabled?: boolean; titulo: string }> = ({ activo, onClick, disabled, titulo }) => (
  <button type="button" onClick={onClick} disabled={disabled} aria-pressed={activo} title={titulo} className="inline-flex shrink-0 items-center gap-2 text-xs font-semibold disabled:opacity-50">
    <span className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${activo ? "bg-green-500" : "bg-gray-300 dark:bg-gray-600"}`}>
      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${activo ? "translate-x-4" : "translate-x-0.5"}`} />
    </span>
    <span className={`w-14 text-left ${activo ? "text-green-700 dark:text-green-400" : "text-amber-700 dark:text-amber-400"}`}>{activo ? "Activo" : "Inactivo"}</span>
  </button>
);

export const PermisosPage: React.FC = () => {
  const { user } = useAuthStore();
  const esSuperAdmin = user?.primaryRole?.toLowerCase() === "superadmin" || (user?.roles || []).some((r: any) => String(typeof r === "string" ? r : r?.name || "").toLowerCase() === "superadmin");

  /** Los permisos INACTIVOS (en desarrollo). `null` mientras carga. */
  const [inactivos, setInactivos] = useState<Set<string> | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  /** Los roles del tenant, para «quién lo ve» en la app. `null` mientras carga. */
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [guardandoRol, setGuardandoRol] = useState(false);
  useEffect(() => {
    if (!esSuperAdmin) return;
    const cargar = () =>
      rolesAPI
        .listAll()
        // El SuperAdmin ve los roles de todos los tenants: el de la plataforma no es de nadie de la app.
        .then((rs) => setRoles(rs.filter((r) => r.tenant?.slug !== "superadmin")))
        .catch(() => setRoles((prev) => prev ?? []));
    cargar();
    // Al volver a la pestaña se releen: un rol tocado en otro lado (Roles, un script) no queda viejo acá.
    const alVolver = () => document.visibilityState === "visible" && cargar();
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [esSuperAdmin]);
  const rolesDe = (tipo: TipoDeRol | string | null) => {
    const t = typeof tipo === "object" && tipo ? tipo : TIPOS_DE_ROL.find((x) => x.capacidad === tipo) || TIPOS_DE_ROL[0];
    if (t.capacidad) return (roles || []).filter((r) => (r.permissions || []).includes(t.capacidad!));
    const porDefecto = (roles || []).filter((r) => r.isDefault);
    return porDefecto.length ? porDefecto : (roles || []).filter((r) => /^colaborador$/i.test(r.name.trim()));
  };
  /** Si los roles de ese tipo lo tienen: todos, ninguno o algunos. */
  const estadoEn = (capacidad: string | null, permiso: string): "si" | "no" | "algunos" => {
    const rs = rolesDe(capacidad);
    const con = rs.filter((r) => r.permissions.includes(permiso)).length;
    return con === 0 ? "no" : con === rs.length ? "si" : "algunos";
  };
  const alternarEnRoles = async (capacidad: string | null, permiso: string) => {
    const rs = rolesDe(capacidad);
    if (!rs.length) return;
    const dar = estadoEn(capacidad, permiso) !== "si";
    setGuardandoRol(true);
    try {
      const actualizados = await Promise.all(rs.map((r) => rolesAPI.update(r._id, { permissions: dar ? [...new Set([...r.permissions, permiso])] : r.permissions.filter((p) => p !== permiso) })));
      const porId = new Map(actualizados.map((r) => [r._id, r]));
      setRoles((prev) => (prev || []).map((r) => porId.get(r._id) || r));
    } catch (error: any) {
      sweetAlert.error("No se pudo guardar", error?.response?.data?.error || "Probá de nuevo en un momento.");
    } finally {
      setGuardandoRol(false);
    }
  };

  useEffect(() => {
    rolesAPI
      .getPermisosEnDesarrollo()
      .then((ps) => setInactivos(new Set(ps)))
      .catch((error: any) => {
        setInactivos(new Set());
        sweetAlert.error("No se pudo cargar", error?.response?.data?.error || "Probá de nuevo en un momento.");
      });
  }, []);

  const secciones: Seccion[] = useMemo(
    () => [
      {
        titulo: "Plataforma",
        icono: faUserShield,
        grupos: Object.entries(AVAILABLE_PERMISSIONS)
          .filter(([clave]) => clave !== "mobile" && clave !== "proyectos")
          .map(([clave, m]) => ({ clave, titulo: m.label, descripcion: m.description, items: m.permissions.map((p) => ({ permiso: p, label: MODULE_LABELS[p] || p })) })),
      },
      {
        titulo: "SuperAdmin",
        icono: faShieldHalved,
        grupos: Object.entries(SUPERADMIN_ONLY_PERMISSIONS).map(([clave, m]) => ({ clave: `superadmin-${clave}`, titulo: m.label, descripcion: m.description, items: m.permissions.map((p) => ({ permiso: p, label: MODULE_LABELS[p] || (p === "*" ? "Acceso Total" : p) })) })),
      },
      {
        titulo: "App Mobile",
        icono: faMobileAlt,
        grupos: MOBILE_GRUPOS.map((grupo) => ({ clave: `mobile-${grupo}`, titulo: grupo, items: MOBILE_ITEMS.filter((i) => i.grupo === grupo).map((i) => ({ permiso: i.permiso, label: i.label, ayuda: i.ayuda, mobile: true })) })),
      },
      {
        titulo: "Proyectos",
        icono: faBriefcase,
        grupos: AVAILABLE_PERMISSIONS.proyectos
          ? [{ clave: "proyectos", titulo: AVAILABLE_PERMISSIONS.proyectos.label, descripcion: AVAILABLE_PERMISSIONS.proyectos.description, items: AVAILABLE_PERMISSIONS.proyectos.permissions.map((p) => ({ permiso: p, label: MODULE_LABELS[p] || p })) }]
          : [],
      },
    ],
    [],
  );

  const todos = useMemo(() => [...new Set(secciones.flatMap((s) => s.grupos.flatMap((g) => g.items.map((i) => i.permiso))))], [secciones]);

  /** Lo que coincide con la búsqueda, sin grupos ni secciones vacías. */
  const visibles = useMemo(() => {
    const q = normalizar(busqueda.trim());
    if (!q) return secciones;
    return secciones
      .map((s) => ({ ...s, grupos: s.grupos.map((g) => ({ ...g, items: g.items.filter((i) => normalizar(`${i.label} ${i.permiso} ${g.titulo}`).includes(q)) })).filter((g) => g.items.length > 0) }))
      .filter((s) => s.grupos.length > 0);
  }, [secciones, busqueda]);

  /** Se guarda al instante, la lista entera. Si falla, vuelve a como estaba. */
  const guardar = async (siguiente: Set<string>) => {
    if (!inactivos) return;
    const anterior = inactivos;
    setInactivos(siguiente);
    setGuardando(true);
    try {
      const guardados = await rolesAPI.setPermisosEnDesarrollo([...siguiente]);
      setInactivos(new Set(guardados));
      // El menú y el móvil leen del store: así el cambio se ve sin recargar.
      usePermisosInactivosStore.getState().setInactivos(guardados);
    } catch (error: any) {
      setInactivos(anterior);
      sweetAlert.error("No se pudo guardar", error?.response?.data?.error || "Probá de nuevo en un momento.");
    } finally {
      setGuardando(false);
    }
  };

  const alternar = (permiso: string) => {
    if (!inactivos) return;
    const siguiente = new Set(inactivos);
    if (siguiente.has(permiso)) siguiente.delete(permiso);
    else siguiente.add(permiso);
    guardar(siguiente);
  };

  const ponerGrupo = (permisos: string[], activos: boolean) => {
    if (!inactivos) return;
    const siguiente = new Set(inactivos);
    permisos.forEach((p) => (activos ? siguiente.delete(p) : siguiente.add(p)));
    guardar(siguiente);
  };

  return (
    <PageLayout title="Permisos" subtitle="Inactivo = en desarrollo: se ve en el menú y en la app, pero deshabilitado para los usuarios. En los roles se asigna igual." faIcon={{ icon: faToggleOn }}>
      {!esSuperAdmin ? (
        <div className="flex items-center gap-3 rounded-lg border border-gray-200 p-6 text-sm text-gray-600 dark:border-gray-700 dark:text-gray-300">
          <FontAwesomeIcon icon={faLock} className="text-gray-400" />
          Sólo el SuperAdmin puede cambiar qué permisos están activos.
        </div>
      ) : inactivos === null ? (
        <div className="py-12">
          <LoadingSpinner message="Cargando permisos..." />
        </div>
      ) : (
        <div className="space-y-6">
          {/* RESUMEN Y BÚSQUEDA */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-gray-600 dark:text-gray-300">
              <strong className={inactivos.size > 0 ? "text-amber-600 dark:text-amber-400" : ""}>{inactivos.size}</strong> inactivo{inactivos.size === 1 ? "" : "s"} de {todos.length} permisos
              {guardando && <span className="ml-2 text-xs text-gray-400">Guardando…</span>}
            </p>
            <div className="flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-600 sm:w-72">
              <FontAwesomeIcon icon={faSearch} className="h-3.5 w-3.5 text-gray-400" />
              <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar permiso…" className="w-full bg-transparent text-sm text-gray-900 outline-none dark:text-gray-100" />
            </div>
          </div>

          {visibles.length === 0 && <p className="py-8 text-center text-sm text-gray-500">Ningún permiso coincide con «{busqueda}».</p>}

          {visibles.map((seccion) => (
            <section key={seccion.titulo} className="space-y-3">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300">
                <FontAwesomeIcon icon={seccion.icono} className="text-blue-600 dark:text-blue-400" />
                {seccion.titulo}
              </h2>

              {seccion.grupos.map((grupo) => {
                const permisos = grupo.items.map((i) => i.permiso);
                const inactivosDelGrupo = permisos.filter((p) => inactivos.has(p)).length;
                return (
                  <div key={grupo.clave} className="rounded-lg border border-gray-200 p-4 dark:border-gray-700">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="flex flex-wrap items-center gap-2 font-semibold text-gray-900 dark:text-white">
                          {grupo.titulo}
                          {inactivosDelGrupo > 0 && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">{inactivosDelGrupo} inactivo{inactivosDelGrupo === 1 ? "" : "s"}</span>}
                        </h3>
                        {grupo.descripcion && <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{grupo.descripcion}</p>}
                      </div>
                      {permisos.length > 1 && (
                        <div className="flex shrink-0 items-center gap-3 text-xs font-semibold">
                          <button type="button" onClick={() => ponerGrupo(permisos, true)} disabled={guardando || inactivosDelGrupo === 0} className="text-green-700 hover:underline disabled:opacity-40 dark:text-green-400">
                            Activar todos
                          </button>
                          <button type="button" onClick={() => ponerGrupo(permisos, false)} disabled={guardando || inactivosDelGrupo === permisos.length} className="text-amber-700 hover:underline disabled:opacity-40 dark:text-amber-400">
                            Desactivar todos
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="mt-3 flex flex-col divide-y divide-gray-100 dark:divide-gray-800">
                      {grupo.items.map((item) => {
                        const activo = !inactivos.has(item.permiso);
                        return (
                          <div key={item.permiso} className="flex items-center gap-3 py-2">
                            <div className="min-w-0 flex-1">
                              <p className={`text-sm ${activo ? "text-gray-800 dark:text-gray-200" : "text-gray-500 dark:text-gray-400"}`}>{item.label}</p>
                              {item.ayuda && <p className="text-xs text-gray-500 dark:text-gray-400">{item.ayuda}</p>}
                              <p className="font-mono text-[10px] text-gray-400">{item.permiso}</p>
                            </div>
                            {item.mobile && roles && (
                              <div className="flex shrink-0 items-start border-r border-gray-200 pr-3 dark:border-gray-700" aria-label={`Quién ve ${item.label}`}>
                                {TIPOS_DE_ROL.map((t) => {
                                  const rs = rolesDe(t);
                                  const estado = estadoEn(t.capacidad, item.permiso);
                                  return (
                                    <SwitchRol
                                      key={t.clave}
                                      label={t.label}
                                      estado={estado}
                                      disabled={guardandoRol || rs.length === 0}
                                      onClick={() => alternarEnRoles(t.capacidad, item.permiso)}
                                      titulo={rs.length === 0 ? `No hay un rol de ${t.label}` : `${estado === "si" ? "Sacárselo" : "Dárselo"} a: ${rs.map((r) => r.name).join(", ")}`}
                                    />
                                  );
                                })}
                              </div>
                            )}
                            <div className="flex w-28 shrink-0 justify-start">
                              <Interruptor activo={activo} disabled={guardando} onClick={() => alternar(item.permiso)} titulo={activo ? "Desactivar: se ve en el menú y en la app, pero deshabilitado" : "Activar: los usuarios con este permiso van a poder usarlo"} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      )}
    </PageLayout>
  );
};
