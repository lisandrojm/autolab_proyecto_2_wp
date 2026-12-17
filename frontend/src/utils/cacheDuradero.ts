/*
  LO ÚLTIMO QUE SE VIO, GUARDADO EN EL NAVEGADOR (13/12/2026, pedido del usuario: «lazy loading para que no quede
  colgado»). Las bandejas de firma dependen de pedidos que hoy tardan 20 s o más cada uno (la carpeta de Dropbox, los
  contratos). El caché de `refCache` vive en memoria: al recargar la página se esperaba todo de nuevo, desde cero.

  Esto guarda en IndexedDB (no en localStorage: son varios MB) lo último leído, por tenant, para mostrarlo al instante
  en la próxima visita mientras se vuelve a pedir por detrás. Es sólo para mostrar: lo fresco siempre pisa lo guardado.
  Se borra todo al cerrar la sesión (`borrarCacheDuradero`, en `authStore.logout`).
*/

const BASE = "weprodu-cache";
const ALMACEN = "claves";

let abierta: Promise<IDBDatabase | null> | null = null;
const abrir = (): Promise<IDBDatabase | null> => {
  if (abierta) return abierta;
  abierta = new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const pedido = indexedDB.open(BASE, 1);
      pedido.onupgradeneeded = () => pedido.result.createObjectStore(ALMACEN);
      pedido.onsuccess = () => resolve(pedido.result);
      pedido.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return abierta;
};

/** La clave lleva el tenant: dos tenants en el mismo navegador no se mezclan. */
const conTenant = (clave: string) => `${localStorage.getItem("tenantId") || "-"}:${clave}`;

export interface Guardado<T> {
  data: T;
  /** Cuándo se guardó (ms). */
  el: number;
}

/** Lo guardado con esa clave, o `null` (si no hay, si es más viejo que `maxEdadMs` o si el navegador no deja). */
export async function leerCacheDuradero<T>(clave: string, maxEdadMs = 7 * 24 * 3600 * 1000): Promise<Guardado<T> | null> {
  const db = await abrir();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const pedido = db.transaction(ALMACEN, "readonly").objectStore(ALMACEN).get(conTenant(clave));
      pedido.onsuccess = () => {
        const g = pedido.result as Guardado<T> | undefined;
        resolve(g && Date.now() - g.el <= maxEdadMs ? g : null);
      };
      pedido.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Guarda (pisa) lo de esa clave. Si no se puede, no pasa nada: es sólo un atajo. */
export async function guardarCacheDuradero<T>(clave: string, data: T): Promise<void> {
  const db = await abrir();
  if (!db) return;
  try {
    db.transaction(ALMACEN, "readwrite").objectStore(ALMACEN).put({ data, el: Date.now() } satisfies Guardado<T>, conTenant(clave));
  } catch {
    /* sin lugar o sin permiso: se sigue sin guardar */
  }
}

/** Borra todo lo guardado (al cerrar la sesión: son datos de personas). */
export async function borrarCacheDuradero(): Promise<void> {
  const db = await abrir();
  if (!db) return;
  try {
    db.transaction(ALMACEN, "readwrite").objectStore(ALMACEN).clear();
  } catch {
    /* nada */
  }
}
