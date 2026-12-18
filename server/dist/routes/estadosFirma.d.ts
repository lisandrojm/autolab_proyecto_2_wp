/**
 * ESTADOS Y DEPENDENCIAS DE LA FIRMA DE VACACIONES Y PEDIDOS (08/12/2026). Ver `compartido/firmaDocumentos.ts`.
 *   GET    /?entidad=vacacion|pedido|compensatorio  → cualquiera con sesión (los badges de la app también los dibujan).
 *   POST   /                          → un estado nuevo (atado a una etapa).
 *   PUT    /dependencias              → los pasos del flujo («Guardar flujo»).
 *   PUT    /asignar                   → el estado de una solicitud o un pedido, dentro de su etapa.
 *   PUT    /:id                       → nombre, color (y etapa y categorías, si no es de los que vienen cargados).
 *   DELETE /:id                       → sólo los que no vienen cargados.
 * Configurar pide el permiso de la configuración de esa entidad; asignar, el de la administración.
 */
declare const router: import("express-serve-static-core").Router;
export default router;
