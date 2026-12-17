export const esProyectoSeleccionable = (p) => !!p && (!p.status || p.status === "active");
export function soloSeleccionables(proyectos, conElegidos = []) {
    const elegidos = new Set(conElegidos.filter(Boolean).map(String));
    return (proyectos || []).filter((p) => esProyectoSeleccionable(p) || elegidos.has(String(p._id ?? p.id)));
}
