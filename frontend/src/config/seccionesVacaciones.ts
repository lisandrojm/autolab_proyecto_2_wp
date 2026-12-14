/**
 * LAS SECCIONES DE ADMIN GENERAL › VACACIONES (16/11/2026, pedido del usuario).
 *
 * Eran cuatro pestañas en `/vacations`. Ahora cada una es una ruta propia y en el menú cuelgan del
 * grupo «Vacaciones», como las bandejas de Contratación y las secciones de Configuración › Vacaciones
 * (`seccionesReglasVacaciones.ts`). Esta lista la leen el menú (`Navbar`), la tabla de permisos
 * (`accesoRutas`) y la pantalla (`VacationsPage`), así los tres dicen lo mismo.
 *
 * El orden es el del menú: no es alfabético, va de lo diario (las solicitudes) a lo de temporada.
 *
 * `tabViejo` es el `?tab=` con que se linkeaba antes: una URL vieja (un aviso, favoritos) se redirige
 * a su sección conservando el resto (`planId`, `campaniaId`).
 */
import { RUTA_TODAS_LAS_VACACIONES } from "./flujoFirma";

export const RUTA_VACACIONES = "/vacations";
/** La lista de campañas; una campaña es `?campaniaId=…` sobre la misma ruta. */
export const RUTA_CAMPANIAS = `${RUTA_VACACIONES}/campania`;
/** El nombre corto de una campaña para el menú: «Vacaciones 2026/27 (2)» → «2026/27 (2)». */
export const nombreCortoDeCampania = (nombre: string): string => nombre.replace(/^\s*vacaciones\s+/i, "").trim() || nombre;

export type ClaveSeccionAdminVacaciones = "solicitudes" | "todas" | "gestion" | "plan" | "campania";

export interface SeccionAdminVacaciones {
  clave: ClaveSeccionAdminVacaciones;
  ruta: string;
  label: string;
  tabViejo: string;
}

export const SECCIONES_VACACIONES: SeccionAdminVacaciones[] = [
  // Solicitudes se queda en la ruta de siempre: es adonde llevan los avisos (`/vacations?id=…`).
  { clave: "solicitudes", ruta: RUTA_VACACIONES, label: "Solicitudes", tabViejo: "solicitudes" },
  // El paso 6 del flujo (11/12/2026): todas, en cualquier estado. La misma tabla que Solicitudes, sin el filtro «Por aprobar».
  { clave: "todas", ruta: RUTA_TODAS_LAS_VACACIONES, label: "Listado", tabViejo: "todas" },
  { clave: "gestion", ruta: `${RUTA_VACACIONES}/gestion-por-usuario`, label: "Gestión por usuario", tabViejo: "gestion" },
  { clave: "plan", ruta: `${RUTA_VACACIONES}/plan-por-proyecto`, label: "Plan por proyecto", tabViejo: "plan" },
  // «Campañas» en plural (14/12/2026, pedido del usuario: «va a haber varias»); en el menú es un grupo con cada una.
  { clave: "campania", ruta: RUTA_CAMPANIAS, label: "Campañas", tabViejo: "campania" },
];

export const RUTAS_VACACIONES = SECCIONES_VACACIONES.map((s) => s.ruta);

export const seccionDeVacaciones = (pathname: string): SeccionAdminVacaciones | undefined => SECCIONES_VACACIONES.find((s) => s.ruta === pathname.replace(/\/+$/, ""));

/** La ruta nueva de un link viejo (`/vacations?tab=plan&planId=…` → `/vacations/plan-por-proyecto?planId=…`), o null si no es uno. */
export function rutaNuevaDeVacaciones(search: string): string | null {
  const q = new URLSearchParams(search);
  const seccion = SECCIONES_VACACIONES.find((s) => s.tabViejo === q.get("tab"));
  if (!seccion) return null;
  q.delete("tab");
  return `${seccion.ruta}${q.toString() ? `?${q.toString()}` : ""}`;
}
