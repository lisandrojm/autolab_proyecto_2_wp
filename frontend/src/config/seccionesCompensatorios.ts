/**
 * BANCO DE COMPENSATORIOS (15/12/2026): las secciones de Admin GENERAL › Compensatorios, cada una una ruta y un ítem
 * del menú (no pestañas, como pidió el usuario para Tipos de entidad). La lista la leen el menú (`Navbar`), los
 * permisos (`accesoRutas`) y la pantalla (`CompensatoriosPage`). La configuración va en Configuración.
 */
/*
  SOLICITUDES VOLVIÓ AL MENÚ (18/12/2026, pedido del usuario: «los sacaría de pedidos y les daría un tratamiento
  especial como las vacaciones»): es el paso 1 del flujo (aprobación → documento → firma, ver `config/flujoFirma.ts`).

  SÓLO BANCO Y CAMPAÑAS (18/12/2026, pedido del usuario): «los compensatorios no se aprueban, se computan directamente»
  (presente en un feriado, o un contrato de franco con compensatorio) y «en realidad todos son campañas». Se sacaron
  del menú Por validar, Solicitudes e Importar y reprocesar (ganar el día no se aprueba; tomárselo, sí).
*/
export type ClaveSeccionCompensatorios = "banco" | "solicitudes" | "campanias" | "config";

export const RUTA_COMPENSATORIOS = "/compensatorios";

export const SECCIONES_COMPENSATORIOS: { clave: ClaveSeccionCompensatorios; ruta: string; label: string; permiso: string }[] = [
  { clave: "banco", ruta: RUTA_COMPENSATORIOS, label: "Banco", permiso: "admin_compensatorios:view" },
  { clave: "solicitudes", ruta: `${RUTA_COMPENSATORIOS}/solicitudes`, label: "Solicitudes", permiso: "admin_compensatorios:view" },
  { clave: "campanias", ruta: `${RUTA_COMPENSATORIOS}/campanias`, label: "Campañas", permiso: "admin_compensatorios:view" },
  { clave: "config", ruta: `${RUTA_COMPENSATORIOS}/config`, label: "Configuración", permiso: "config_compensatorios:view" },
];

export function seccionDeRuta(pathname: string): ClaveSeccionCompensatorios {
  const exacta = SECCIONES_COMPENSATORIOS.find((s) => s.ruta === pathname.replace(/\/+$/, ""));
  return exacta?.clave ?? "banco";
}
