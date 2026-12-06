import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faFileContract, faRotateRight, faLandmark, faReceipt, faUsersGear, faTriangleExclamation, type IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { bandejaPorClave } from "../../config/bandejasContratacion";
import { usePuedeAbrir } from "../../hooks/usePuedeAbrir";
import { arcaRelacionesAPI } from "../../api/arcaRelaciones";
import { arcaOperacionesAPI } from "../../api/arcaOperaciones";
import { createNavbarEventListener } from "../../utils/navbarEvents";

/*
  LAS PESTAÑAS DE «CONTRATOS» (06/12/2026, pedido del usuario): Contratos | Renovaciones | Bajas | Recibos de sueldo |
  Antigüedad | Auditoría ARCA. Antes Renovaciones, Recibos de sueldo y Bajas ARCA eran ítems sueltos del menú (Gestión) y
  Antigüedad y Auditoría ARCA eran pestañas de Documentos, donde «quedaban muy colgadas».

  Cada pestaña sigue siendo su propia página con su ruta (los links, avisos y favoritos viejos siguen andando); acá sólo
  se dibuja la barra, en el encabezado fijo de cada una (`PageLayout` › `pestanas`). En el menú lateral, el ítem
  «Contratos» queda marcado en todas (`RUTAS_PESTANAS_CONTRATOS`, ver Navbar). Cada pestaña se ve si su ruta se puede
  abrir (la misma tabla que la guarda de rutas).

  Los números que estaban en el menú vinieron con ellas: Bajas (todas las relaciones vivas en ARCA, se vuelve a leer
  cuando alguien recalcula la lista: `bajasArcaChanged`) y Auditoría ARCA (los totales que deja guardados el server).
*/
export const RUTA_ANTIGUEDAD_ARCA = "/admin/antiguedad-arca";
export const RUTA_AUDITORIA_ARCA = "/admin/auditoria-arca";

interface Pestana {
  ruta: string;
  label: string;
  icono: IconDefinition;
  contador?: "bajas" | "auditoria";
}

const PESTANAS: Pestana[] = [
  { ruta: bandejaPorClave("contratos").ruta, label: "Contratos", icono: faFileContract },
  { ruta: "/admin/renovaciones", label: "Renovaciones", icono: faRotateRight },
  { ruta: "/admin/arca-bajas", label: "Bajas", icono: faLandmark, contador: "bajas" },
  { ruta: "/admin/recibos-sueldo", label: "Recibos de sueldo", icono: faReceipt },
  { ruta: RUTA_ANTIGUEDAD_ARCA, label: "Gestión colaboradores", icono: faUsersGear },
  { ruta: RUTA_AUDITORIA_ARCA, label: "Auditoría ARCA", icono: faTriangleExclamation, contador: "auditoria" },
];

/** Las rutas de las pestañas: con cualquiera de ellas abierta, el ítem «Contratos» del menú queda marcado. */
export const RUTAS_PESTANAS_CONTRATOS = PESTANAS.map((p) => p.ruta);

// Los números se comparten entre páginas: cambiar de pestaña no los vuelve a pedir enseguida.
let bajasCache: { total: number; pendientes: number; el: number } | null = null;
let auditoriaCache: { total: number; el: number } | null = null;

export const PestanasContratos: React.FC = () => {
  const { pathname } = useLocation();
  const puedeAbrir = usePuedeAbrir();
  const visibles = PESTANAS.filter((p) => puedeAbrir(p.ruta));

  const [bajas, setBajas] = useState(bajasCache);
  const [auditoria, setAuditoria] = useState(auditoriaCache);
  const pidiendoBajas = useRef(false);
  const leerBajas = useCallback((forzar = false) => {
    if (!puedeAbrir("/admin/arca-bajas") || pidiendoBajas.current) return;
    if (!forzar && bajasCache && Date.now() - bajasCache.el < 30_000) return;
    pidiendoBajas.current = true;
    arcaOperacionesAPI
      .listaResumen()
      .then((r) => {
        const c = r.conteos;
        bajasCache = c ? { total: c.total ?? c.pendientes + c.s5 + (c.s6 ?? 0), pendientes: c.pendientes, el: Date.now() } : null;
        setBajas(bajasCache);
        // El server lo está recalculando en segundo plano: se vuelve a leer una vez.
        if (r.actualizando) window.setTimeout(() => leerBajas(true), 12_000);
      })
      .catch(() => {})
      .finally(() => { pidiendoBajas.current = false; });
  }, [puedeAbrir]);
  useEffect(() => { leerBajas(); }, [leerBajas]);
  useEffect(() => createNavbarEventListener("bajasArcaChanged", () => leerBajas(true)), [leerBajas]);
  useEffect(() => {
    if (!puedeAbrir(RUTA_AUDITORIA_ARCA)) return;
    if (auditoriaCache && Date.now() - auditoriaCache.el < 60_000) return;
    arcaRelacionesAPI
      .auditoriaResumen()
      .then((r) => {
        auditoriaCache = typeof r.totales?.total === "number" ? { total: r.totales.total, el: Date.now() } : null;
        setAuditoria(auditoriaCache);
      })
      .catch(() => {});
  }, [puedeAbrir]);

  if (visibles.length < 2) return null;
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-gray-200 dark:border-gray-700 -mb-px" aria-label="Contratos">
      {visibles.map((p) => {
        const activa = pathname === p.ruta;
        const numero = p.contador === "bajas" ? bajas?.total : p.contador === "auditoria" ? auditoria?.total : undefined;
        const titulo = p.contador === "bajas" && bajas ? `Bajas ARCA: ${bajas.total} ${bajas.total === 1 ? "relación viva" : "relaciones vivas"} en ARCA · ${bajas.pendientes} para resolver (situaciones 1 a 4)` : p.contador === "auditoria" && auditoria ? `Auditoría ARCA: ${auditoria.total} para que mire una persona` : undefined;
        return (
          <Link
            key={p.ruta}
            to={p.ruta}
            title={titulo}
            aria-current={activa ? "page" : undefined}
            className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium transition-colors ${activa ? "border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400" : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"}`}
          >
            <FontAwesomeIcon icon={p.icono} className="text-xs" />
            {p.label}
            {typeof numero === "number" && (
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${p.contador === "auditoria" && numero > 0 ? "bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-200" : "bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-300"}`}>{numero}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
};

export default PestanasContratos;
