/**
 * PROYECTOS QUE SE PUEDEN ELEGIR (07/12/2026, pedido del usuario): «si el proyecto está desactivado o en espera ya
 * no se tendría que mostrar en ninguno de los select ni poder seleccionar en la plataforma». Sólo se elige un proyecto
 * ACTIVO; En Espera, Completado y Archivado quedan afuera. Un proyecto sin estado cuenta como activo (es el default
 * del modelo).
 *
 * Lo que ya existe en un proyecto inactivo (reportes, contratos, vacaciones) se sigue viendo: los filtros armados con
 * los registros no pasan por acá. `conElegidos` deja además el que YA está elegido (editar un reporte viejo), para
 * que el select no quede vacío ni cambie solo de proyecto.
 */
export interface ConEstado {
  _id?: unknown;
  id?: unknown;
  status?: string | null;
}

export const esProyectoSeleccionable = (p: ConEstado | null | undefined): boolean => !!p && (!p.status || p.status === "active");

export function soloSeleccionables<T extends ConEstado>(proyectos: T[] | null | undefined, conElegidos: Array<string | null | undefined> = []): T[] {
  const elegidos = new Set(conElegidos.filter(Boolean).map(String));
  return (proyectos || []).filter((p) => esProyectoSeleccionable(p) || elegidos.has(String(p._id ?? p.id)));
}
