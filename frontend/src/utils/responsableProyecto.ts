import type { Project } from "../api/projects";

type Proyecto = Pick<Project, "responsableUsuarioId" | "metadata">;

export interface ResponsableElegible {
  _id: string;
  firstName: string;
  lastName?: string;
}

/** Las cuentas de colaboradores comparten _id con su ficha. El legajo sólo sirve en proyectos anteriores a D8. */
export function esResponsable(proyecto: Proyecto | null | undefined, cuentaId: string | undefined, legajo: unknown): boolean {
  if (proyecto?.responsableUsuarioId) return proyecto.responsableUsuarioId === cuentaId;
  const anterior = Number(proyecto?.metadata?.responsableId);
  return Number.isFinite(anterior) && anterior > 0 && anterior === Number(legajo);
}

export function esResponsableEnSesion(
  proyecto: Proyecto | null,
  usuario: { id?: string; _id?: string; metadata?: { id?: number } } | null,
  perfil: { userId?: string; metadata?: Record<string, unknown> } | null,
): boolean {
  const cuenta = usuario?.id || usuario?._id || perfil?.userId;
  const legajoPerfil = !perfil?.userId || perfil.userId === cuenta ? perfil?.metadata?.id : undefined;
  return esResponsable(proyecto, cuenta, legajoPerfil ?? usuario?.metadata?.id);
}

// Nunca se manda este valor a la API. Editar otro dato de un proyecto anterior a D8 conserva el legajo.
export const CONSERVAR_LEGAJO = "conservar-legajo";

export function seleccionResponsable(proyecto: Proyecto | null, eleccion?: string) {
  const anterior = proyecto?.metadata?.responsableId ? CONSERVAR_LEGAJO : "";
  const valor = eleccion ?? (proyecto?.responsableUsuarioId || anterior);
  return { valor, responsableUsuarioId: valor === CONSERVAR_LEGAJO ? undefined : valor };
}
