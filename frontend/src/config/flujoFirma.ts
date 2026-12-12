import type { TipoBandejaDropbox } from "../components/contratos/ContractDropboxTabs";

/**
 * EL FLUJO DE VACACIONES Y DE PEDIDOS (08/12/2026, pedido del usuario: «que tengan el mismo flujo que Contratos y las
 * aprobaciones sean iguales»). Como las bandejas de Contratación, sin Trámite impositivo:
 *
 *   1 Solicitudes          → la pantalla de solicitudes de siempre (aprobación supervisor → coordinador → RR.HH.).
 *   2 Generar documentos   → aprobado que requiere firma y todavía no entró a Dropbox Sign: se manda al Outbox.
 *   3 Para firmar          → Outbox de Dropbox Sign (sólo los -VAC- / -ORD-).
 *   4 Enviado a la firma   → Pendbox.
 *   5 Firmados             → Requested signatures.
 *
 * «TODAS» / «TODOS» NO ES UN PASO (12/12/2026, pedido del usuario: unificar los tres módulos). La lista completa, en
 * cualquier estado, va primera en el menú del módulo, arriba del bloque Flujo y sin número, como «Contratos | Todos»:
 * `/vacations/todas` («Vacaciones | Todas») y `/orders/todos` («Pedidos | Todos»). Antes la de vacaciones era el paso 6.
 *
 * El rótulo del menú es exactamente lo que va después de «Módulo |» en el título de la pantalla.
 *
 * Lo leen el menú (subgrupo «Flujo» de Vacaciones y de Pedidos), la tabla de permisos y `FlujoFirmaPage`.
 */
export type EntidadFlujo = "vacacion" | "pedido";
export type ClavePasoFlujo = "solicitudes" | "generar-documentos" | "para-firmar" | "enviado-a-la-firma" | "firmados";

export interface PasoFlujo {
  entidad: EntidadFlujo;
  clave: ClavePasoFlujo;
  numero: number;
  label: string;
  ruta: string;
  /** La carpeta de Dropbox Sign que muestra (los pasos 3 a 5). */
  carpeta?: TipoBandejaDropbox;
  descripcion: string;
  /** Espera que alguien haga algo (suma en el número del grupo). */
  accionable: boolean;
}

/** La lista completa de vacaciones (sección «todas» de `config/seccionesVacaciones.ts`). No es un paso del flujo. */
export const RUTA_TODAS_LAS_VACACIONES = "/vacations/todas";
/** La lista completa de pedidos (`OrdersPage` sin el filtro «Por aprobar»). No es un paso del flujo. */
export const RUTA_TODOS_LOS_PEDIDOS = "/orders/todos";

/** El nombre del módulo, la primera mitad del título («Vacaciones | Para firmar»). */
export const MODULO_FLUJO: Record<EntidadFlujo, string> = { vacacion: "Vacaciones", pedido: "Pedidos" };
/** La lista completa de cada módulo: primera en el menú, arriba de «Flujo». El rótulo concuerda en género. */
export const TODOS_DEL_FLUJO: Record<EntidadFlujo, { label: string; ruta: string; descripcion: string }> = {
  vacacion: { label: "Todas", ruta: RUTA_TODAS_LAS_VACACIONES, descripcion: "Todas las solicitudes de vacaciones, cada una con el estado de la instancia en la que está. Las firmadas figuran como Disponible." },
  pedido: { label: "Todos", ruta: RUTA_TODOS_LOS_PEDIDOS, descripcion: "Todos los pedidos, en cualquier estado." },
};
/** «Módulo | Vista»: el título de cada pantalla de vacaciones y pedidos sale de acá, con el mismo rótulo que el menú. */
export const tituloDelFlujo = (entidad: EntidadFlujo, vista: string): string => `${MODULO_FLUJO[entidad]} | ${vista}`;

export const RUTA_BASE_FLUJO: Record<EntidadFlujo, string> = { vacacion: "/vacations", pedido: "/orders" };
export const PERMISO_FLUJO: Record<EntidadFlujo, string> = { vacacion: "admin_vacations:view", pedido: "admin_orders:view" };
const QUE: Record<EntidadFlujo, { singular: string; plural: string }> = { vacacion: { singular: "la solicitud", plural: "las solicitudes de vacaciones" }, pedido: { singular: "el pedido", plural: "los pedidos" } };

export function pasosDeFlujo(entidad: EntidadFlujo): PasoFlujo[] {
  const base = RUTA_BASE_FLUJO[entidad];
  const q = QUE[entidad];
  const pasos: PasoFlujo[] = [
    { entidad, clave: "solicitudes", numero: 1, label: "Solicitudes", ruta: base, descripcion: `Lo que espera aprobación (supervisor → coordinador → RR.HH., según quién pide). Al aprobar ${q.singular}, si requiere firma pasa a Generar documentos.`, accionable: true },
    { entidad, clave: "generar-documentos", numero: 2, label: "Generar documentos", ruta: `${base}/flujo/generar-documentos`, descripcion: `Aprobado que requiere firma y todavía no está en Dropbox Sign. Desde acá se manda el documento al Outbox.`, accionable: true },
    { entidad, clave: "para-firmar", numero: 3, label: "Para firmar", ruta: `${base}/flujo/para-firmar`, carpeta: "para_firmar", descripcion: "Lee el Outbox de Dropbox Sign: documentos listos para mandar a firmar (Firma pendiente).", accionable: true },
    { entidad, clave: "enviado-a-la-firma", numero: 4, label: "Enviado a la firma", ruta: `${base}/flujo/enviado-a-la-firma`, carpeta: "enviado_firma", descripcion: "Lee el Pendbox: Dropbox Sign ya lo mandó y se espera la firma (Firma enviada).", accionable: false },
    { entidad, clave: "firmados", numero: 5, label: "Firmados", ruta: `${base}/flujo/firmados`, carpeta: "firmados", descripcion: `Lee Requested signatures: volvió firmado (Disponible). Al llegar acá, ${q.singular} queda firmada como con «Firmado».`, accionable: false },
  ];
  return pasos;
}

export const PASOS_FLUJO_FIRMA: PasoFlujo[] = [...pasosDeFlujo("vacacion"), ...pasosDeFlujo("pedido")];

/** Los pasos que no son una bandeja de `FlujoFirmaPage`: tienen su propia pantalla. */
export const PASOS_CON_PANTALLA_PROPIA: ClavePasoFlujo[] = ["solicitudes"];

/** El paso de una ruta de flujo (`/vacations/flujo/para-firmar`), o undefined. Los de pantalla propia no entran. */
export const pasoDeRuta = (pathname: string): PasoFlujo | undefined => PASOS_FLUJO_FIRMA.find((p) => !PASOS_CON_PANTALLA_PROPIA.includes(p.clave) && p.ruta === pathname.replace(/\/+$/, ""));
export const pasoDeFlujo = (entidad: EntidadFlujo, clave: ClavePasoFlujo): PasoFlujo => pasosDeFlujo(entidad).find((p) => p.clave === clave)!;
export const siguientePaso = (entidad: EntidadFlujo, clave: ClavePasoFlujo): PasoFlujo | undefined => pasosDeFlujo(entidad).find((p) => p.numero === pasoDeFlujo(entidad, clave).numero + 1);
