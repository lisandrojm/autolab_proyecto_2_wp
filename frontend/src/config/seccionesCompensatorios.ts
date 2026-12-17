/**
 * BANCO DE COMPENSATORIOS (15/12/2026): las secciones de Admin GENERAL › Compensatorios, cada una una ruta y un ítem
 * del menú (no pestañas, como pidió el usuario para Tipos de entidad). La lista la leen el menú (`Navbar`), los
 * permisos (`accesoRutas`) y la pantalla (`CompensatoriosPage`). La configuración va en Configuración.
 */
export type ClaveSeccionCompensatorios = "banco" | "validacion" | "solicitudes" | "campanias" | "importar" | "config";

export const RUTA_COMPENSATORIOS = "/compensatorios";

export const SECCIONES_COMPENSATORIOS: { clave: ClaveSeccionCompensatorios; ruta: string; label: string; permiso: string }[] = [
  { clave: "banco", ruta: RUTA_COMPENSATORIOS, label: "Banco", permiso: "admin_compensatorios:view" },
  { clave: "validacion", ruta: `${RUTA_COMPENSATORIOS}/validacion`, label: "Por validar", permiso: "admin_compensatorios:view" },
  { clave: "solicitudes", ruta: `${RUTA_COMPENSATORIOS}/solicitudes`, label: "Solicitudes", permiso: "admin_compensatorios:view" },
  { clave: "campanias", ruta: `${RUTA_COMPENSATORIOS}/campanias`, label: "Campañas", permiso: "admin_compensatorios:view" },
  { clave: "importar", ruta: `${RUTA_COMPENSATORIOS}/importar`, label: "Importar y reprocesar", permiso: "admin_compensatorios:view" },
  { clave: "config", ruta: `${RUTA_COMPENSATORIOS}/config`, label: "Configuración", permiso: "config_compensatorios:view" },
];

export function seccionDeRuta(pathname: string): ClaveSeccionCompensatorios {
  const exacta = SECCIONES_COMPENSATORIOS.find((s) => s.ruta === pathname.replace(/\/+$/, ""));
  return exacta?.clave ?? "banco";
}
