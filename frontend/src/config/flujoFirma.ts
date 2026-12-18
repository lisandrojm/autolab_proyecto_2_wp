import type { TipoBandejaDropbox } from "../components/contratos/ContractDropboxTabs";
import { etapaDeFirma, type BaseFirma } from "@compartido/firmaDocumentos";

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
 * COMPENSATORIOS (18/12/2026): el mismo flujo, con sus documentos -COMP-. Su lista completa es el filtro «Todas» de
 * Solicitudes (`/compensatorios/solicitudes`); `/compensatorios` es el Banco.
 *
 * Lo leen el menú (subgrupo «Flujo» de Vacaciones, Pedidos y Compensatorios), la tabla de permisos y `FlujoFirmaPage`.
 */
export type EntidadFlujo = "vacacion" | "pedido" | "compensatorio";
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

/** Las solicitudes de compensatorio: el paso 1 de su flujo. */
export const RUTA_SOLICITUDES_COMPENSATORIOS = "/compensatorios/solicitudes";

/** El nombre del módulo, la primera mitad del título («Vacaciones | Para firmar»). */
export const MODULO_FLUJO: Record<EntidadFlujo, string> = { vacacion: "Vacaciones", pedido: "Pedidos", compensatorio: "Compensatorios" };
/** La lista completa de cada módulo: primera en el menú, arriba de «Flujo». El rótulo concuerda en género. */
export const TODOS_DEL_FLUJO: Record<Exclude<EntidadFlujo, "compensatorio">, { label: string; ruta: string; descripcion: string }> = {
  // «Listado» en los tres módulos (13/12/2026): ver `bandejasContratacion.ts`.
  vacacion: { label: "Listado", ruta: RUTA_TODAS_LAS_VACACIONES, descripcion: "Todas las solicitudes de vacaciones, cada una con el estado de la instancia en la que está. Las firmadas figuran como Disponible." },
  pedido: { label: "Listado", ruta: RUTA_TODOS_LOS_PEDIDOS, descripcion: "Todos los pedidos juntos, en cualquier estado, cada uno con el paso del flujo en el que está." },
};
/** «Módulo | Vista»: el título de cada pantalla de vacaciones y pedidos sale de acá, con el mismo rótulo que el menú. */
export const tituloDelFlujo = (entidad: EntidadFlujo, vista: string): string => `${MODULO_FLUJO[entidad]} | ${vista}`;

export const RUTA_BASE_FLUJO: Record<EntidadFlujo, string> = { vacacion: "/vacations", pedido: "/orders", compensatorio: "/compensatorios" };
export const PERMISO_FLUJO: Record<EntidadFlujo, string> = { vacacion: "admin_vacations:view", pedido: "admin_orders:view", compensatorio: "admin_compensatorios:view" };
const QUE: Record<EntidadFlujo, { singular: string; plural: string }> = { vacacion: { singular: "la solicitud", plural: "las solicitudes de vacaciones" }, pedido: { singular: "el pedido", plural: "los pedidos" }, compensatorio: { singular: "la solicitud", plural: "las solicitudes de compensatorio" } };

export function pasosDeFlujo(entidad: EntidadFlujo): PasoFlujo[] {
  const base = RUTA_BASE_FLUJO[entidad];
  const q = QUE[entidad];
  const pasos: PasoFlujo[] = [
    { entidad, clave: "solicitudes", numero: 1, label: "Solicitudes", ruta: entidad === "compensatorio" ? RUTA_SOLICITUDES_COMPENSATORIOS : base, descripcion: `Lo que espera aprobación (supervisor → coordinador → RR.HH., según quién pide). Al aprobar ${q.singular}, si requiere firma pasa a Generar documentos.`, accionable: true },
    { entidad, clave: "generar-documentos", numero: 2, label: "Generar documentos", ruta: `${base}/flujo/generar-documentos`, descripcion: `Aprobado que requiere firma y todavía no está en Dropbox Sign. Desde acá se manda el documento al Outbox.`, accionable: true },
    { entidad, clave: "para-firmar", numero: 3, label: "Para firmar", ruta: `${base}/flujo/para-firmar`, carpeta: "para_firmar", descripcion: "Lee el Outbox de Dropbox Sign: documentos listos para mandar a firmar (Firma pendiente).", accionable: true },
    { entidad, clave: "enviado-a-la-firma", numero: 4, label: "Enviado a la firma", ruta: `${base}/flujo/enviado-a-la-firma`, carpeta: "enviado_firma", descripcion: "Lee el Pendbox: Dropbox Sign ya lo mandó y se espera la firma (Firma enviada).", accionable: false },
    { entidad, clave: "firmados", numero: 5, label: "Firmados", ruta: `${base}/flujo/firmados`, carpeta: "firmados", descripcion: `Lee Requested signatures: volvió firmado (Disponible). Al llegar acá, ${q.singular} queda firmada como con «Firmado».`, accionable: false },
  ];
  return pasos;
}

export const PASOS_FLUJO_FIRMA: PasoFlujo[] = [...pasosDeFlujo("vacacion"), ...pasosDeFlujo("pedido"), ...pasosDeFlujo("compensatorio")];

/** Los pasos que no son una bandeja de `FlujoFirmaPage`: tienen su propia pantalla. */
export const PASOS_CON_PANTALLA_PROPIA: ClavePasoFlujo[] = ["solicitudes"];

/** El paso de una ruta de flujo (`/vacations/flujo/para-firmar`), o undefined. Los de pantalla propia no entran. */
export const pasoDeRuta = (pathname: string): PasoFlujo | undefined => PASOS_FLUJO_FIRMA.find((p) => !PASOS_CON_PANTALLA_PROPIA.includes(p.clave) && p.ruta === pathname.replace(/\/+$/, ""));
export const pasoDeFlujo = (entidad: EntidadFlujo, clave: ClavePasoFlujo): PasoFlujo => pasosDeFlujo(entidad).find((p) => p.clave === clave)!;

/*
  DÓNDE ESTÁ CADA UNO (12/12/2026, pedido del usuario: «Pedidos | Todos» inspirado en «Contratos | Todos»). La lista
  completa dice en qué paso del flujo está cada registro, como el padrón de Contratos. Lo que no está en ningún paso
  —aprobado sin firma, entregado, rechazado, cancelado— va aparte, sin número. La etapa de la firma es la regla del
  server (`etapaDeFirma`), la misma que pinta la columna «Firma».
*/
export type ClaveUbicacion = ClavePasoFlujo | "sin-firma" | "entregado" | "rechazado" | "cancelado";
export interface UbicacionEnFlujo {
  clave: ClaveUbicacion;
  label: string;
  /** El número del paso; sin número = fuera del flujo. */
  numero?: number;
  /** La bandeja del paso, para ir a verlo ahí. */
  ruta?: string;
}

/** Lo que queda fuera del flujo, en el orden en que se muestra después de los pasos. */
export const FUERA_DEL_FLUJO: { clave: Exclude<ClaveUbicacion, ClavePasoFlujo>; label: string }[] = [
  { clave: "sin-firma", label: "Aprobado sin firma" },
  { clave: "entregado", label: "Entregado" },
  { clave: "rechazado", label: "Rechazado" },
  { clave: "cancelado", label: "Cancelado" },
];

const PASO_DE_ETAPA: Record<BaseFirma, ClavePasoFlujo> = {
  solicitud: "solicitudes",
  envio_documentacion: "generar-documentos",
  pending: "para-firmar",
  sent: "enviado-a-la-firma",
  signed: "firmados",
};

/** Las ubicaciones posibles de un módulo, en orden: los pasos numerados y después lo de afuera. */
export const ubicacionesDelFlujo = (entidad: EntidadFlujo): UbicacionEnFlujo[] => [
  ...pasosDeFlujo(entidad).map((p) => ({ clave: p.clave, label: p.label, numero: p.numero, ruta: p.ruta })),
  ...FUERA_DEL_FLUJO,
];

export function ubicacionEnElFlujo(
  entidad: EntidadFlujo,
  r: { status?: string | null; requiere?: boolean | null; signatureStatus?: string | null; enCircuito?: boolean | null },
): UbicacionEnFlujo {
  const status = String(r.status || "");
  // "firmado" es un valor viejo de la firma de los pedidos.
  const signatureStatus = r.signatureStatus === "firmado" ? "signed" : r.signatureStatus;
  const etapa = etapaDeFirma({ requiere: r.requiere, status, signatureStatus, enCircuito: r.enCircuito });
  const clave: ClaveUbicacion = etapa
    ? PASO_DE_ETAPA[etapa]
    : status === "pending" || status === "pre_approved"
      ? "solicitudes"
      : status === "rejected"
        ? "rechazado"
        : status === "cancelled"
          ? "cancelado"
          : status === "delivered"
            ? "entregado"
            : "sin-firma";
  return ubicacionesDelFlujo(entidad).find((u) => u.clave === clave)!;
}
export const siguientePaso = (entidad: EntidadFlujo, clave: ClavePasoFlujo): PasoFlujo | undefined => pasosDeFlujo(entidad).find((p) => p.numero === pasoDeFlujo(entidad, clave).numero + 1);
