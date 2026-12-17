import { useCallback, useEffect, useRef, useState } from "react";
import { faFileContract, faRotateRight, faLandmark, faReceipt, faUsersGear, faTriangleExclamation, type IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { bandejaPorClave } from "../../config/bandejasContratacion";
import { usePuedeAbrir } from "../../hooks/usePuedeAbrir";
import { arcaRelacionesAPI } from "../../api/arcaRelaciones";
import { arcaOperacionesAPI } from "../../api/arcaOperaciones";
import { createNavbarEventListener } from "../../utils/navbarEvents";

/*
  EL BLOQUE «GESTIÓN» DE CONTRATACIÓN (13/12/2026, pedido del usuario: «que diga otra cosa en vez de Todos, igual para
  todo»): Listado, Renovaciones, Bajas, Recibos de sueldo, Gestión colaboradores y Auditoría ARCA son ítems sueltos bajo
  el rótulo «Gestión», como los pasos bajo «Flujo»; lo mismo en Vacaciones y Pedidos. Lo que sigue es la historia.

  EL SUBMENÚ DE «TODOS» (13/12/2026, pedido del usuario: «que sean submenú de Todos y no tabs»): Contratos | Renovaciones |
  Bajas | Recibos de sueldo | Gestión colaboradores | Auditoría ARCA cuelgan de «Contratación › Todos» en el menú lateral.

  Del 06/12/2026 al 13/12/2026 eran una barra de pestañas en el encabezado de cada una de esas páginas. Antes de eso
  Renovaciones, Recibos de sueldo y Bajas ARCA eran ítems sueltos del menú (Gestión) y Antigüedad y Auditoría ARCA eran
  pestañas de Documentos.

  Cada una sigue siendo su propia página con su ruta (los links, avisos y favoritos viejos siguen andando). Acá está la
  definición (la lee el menú, `Navbar`) y los dos números que vinieron con ellas: Bajas (todas las relaciones vivas en
  ARCA, se vuelve a leer cuando alguien recalcula la lista: `bajasArcaChanged`) y Auditoría ARCA (los totales que deja
  guardados el server). Cada ítem se ve si su ruta se puede abrir (la misma tabla que la guarda de rutas).
*/
export const RUTA_ANTIGUEDAD_ARCA = "/admin/antiguedad-arca";
export const RUTA_AUDITORIA_ARCA = "/admin/auditoria-arca";

export interface ItemDeTodos {
  ruta: string;
  label: string;
  icono: IconDefinition;
  contador?: "bajas" | "auditoria";
}

export const ITEMS_DE_TODOS: ItemDeTodos[] = [
  { ruta: bandejaPorClave("contratos").ruta, label: bandejaPorClave("contratos").label, icono: faFileContract },
  { ruta: "/admin/renovaciones", label: "Renovaciones", icono: faRotateRight },
  { ruta: "/admin/arca-bajas", label: "Bajas", icono: faLandmark, contador: "bajas" },
  { ruta: "/admin/recibos-sueldo", label: "Recibos de sueldo", icono: faReceipt },
  { ruta: RUTA_ANTIGUEDAD_ARCA, label: "Gestión colaboradores", icono: faUsersGear },
  { ruta: RUTA_AUDITORIA_ARCA, label: "Auditoría ARCA", icono: faTriangleExclamation, contador: "auditoria" },
];

/** Las rutas del submenú: con cualquiera de ellas abierta, «Todos» (y «Contratación») se abren solos en el menú. */
export const RUTAS_DE_TODOS = ITEMS_DE_TODOS.map((p) => p.ruta);

export interface NumerosDeTodos {
  bajas: { total: number; pendientes: number } | null;
  auditoria: { total: number } | null;
}

// Los números se comparten entre montajes del menú: navegar no los vuelve a pedir enseguida.
let bajasCache: { total: number; pendientes: number; el: number } | null = null;
let auditoriaCache: { total: number; el: number } | null = null;

/** Los números de Bajas y de Auditoría ARCA, para el submenú (sólo se piden si la ruta se puede abrir). */
export const useNumerosDeTodos = (): NumerosDeTodos => {
  const puedeAbrir = usePuedeAbrir();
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
  return { bajas, auditoria };
};

/** El número de un ítem del submenú y su explicación (el title del ítem). */
export const numeroDeItem = (item: ItemDeTodos, n: NumerosDeTodos): { numero?: number; titulo?: string } => {
  if (item.contador === "bajas" && n.bajas) {
    return { numero: n.bajas.total, titulo: `Bajas ARCA: ${n.bajas.total} ${n.bajas.total === 1 ? "relación viva" : "relaciones vivas"} en ARCA · ${n.bajas.pendientes} para resolver (situaciones 1 a 4)` };
  }
  if (item.contador === "auditoria" && n.auditoria) {
    return { numero: n.auditoria.total, titulo: `Auditoría ARCA: ${n.auditoria.total} para que mire una persona` };
  }
  return {};
};
