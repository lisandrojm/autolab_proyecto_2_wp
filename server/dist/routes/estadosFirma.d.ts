/**
 * ESTADOS DE FIRMA DE VACACIONES Y PEDIDOS (08/12/2026). Ver `compartido/firmaDocumentos.ts`.
 *   GET    /?entidad=vacacion|pedido  → cualquiera con sesión (los badges de la app también los dibujan).
 *   POST   /                          → un estado de pedidos para algunas categorías.
 *   PUT    /:id                       → nombre y color (y categorías, si no es de los tres generales).
 *   DELETE /:id                       → sólo los que no son de los tres generales.
 * Escribir pide el permiso de la configuración de esa entidad (Vacaciones o Pedidos).
 */
declare const router: import("express-serve-static-core").Router;
export default router;
