import { create } from "zustand";
import { estadosFirmaAPI } from "../api/estadosFirma";
import { firmaDigitalAPI } from "../api/firmaDigital";
import { dropboxAPI } from "../api/dropbox";
import type { ClavePasoFlujo, EntidadFlujo } from "../config/flujoFirma";

/**
 * LOS NÚMEROS DEL FLUJO DE VACACIONES Y PEDIDOS en el menú (08/12/2026), como los de las bandejas de Contratación.
 * Solicitudes y Generar documentos salen de la base; Para firmar / Enviado / Firmados, de UNA lectura de cada carpeta de
 * Dropbox Sign, contando los -VAC-, los -ORD- y los -COMP- (así no se lee tres veces lo mismo).
 */
type Numeros = Partial<Record<ClavePasoFlujo, number | null>>;

interface FlujoFirmaState {
  numeros: Record<EntidadFlujo, Numeros>;
  /** Vuelve a contar (con `forzar`, aunque haya contado hace poco). Sin forzar, a lo sumo una vez por minuto: lee tres carpetas de Dropbox. */
  cargar: (forzar?: boolean) => Promise<void>;
  /** El número de un paso, contado por la propia bandeja al abrirla (así el menú lo tiene aunque el conteo general no haya llegado). */
  fijar: (entidad: EntidadFlujo, clave: ClavePasoFlujo, n: number) => void;
}

let ultimo = 0;

let enVuelo: Promise<void> | null = null;
const RE: Record<EntidadFlujo, RegExp> = { vacacion: /-VAC-\d{6}/i, pedido: /-ORD-\d{6}/i, compensatorio: /-COMP-\d{6}/i };

/*
  CADA NÚMERO SE GUARDA APENAS SE CUENTA (14/12/2026, pedido del usuario: «faltan los números entre paréntesis»). Antes
  se guardaba todo junto al final, después de leer las tres carpetas de Dropbox: en producción esa lectura tarda o se
  corta, y el menú se quedaba sin NINGÚN número, ni siquiera los de la base (Solicitudes, Generar documentos), que
  llegan al instante. Es lo mismo que se arregló en Contratación el 14/11.
*/
export const useFlujoFirmaStore = create<FlujoFirmaState>((set) => ({
  numeros: { vacacion: {}, pedido: {}, compensatorio: {} },
  fijar: (entidad, clave, n) => set((st) => ({ numeros: { ...st.numeros, [entidad]: { ...st.numeros[entidad], [clave]: n } } })),
  cargar: (forzar = false) => {
    if (enVuelo) return enVuelo;
    if (!forzar && Date.now() - ultimo < 60_000) return Promise.resolve();
    ultimo = Date.now();
    enVuelo = (async () => {
      const poner = (entidad: EntidadFlujo, valores: Numeros) => set((st) => ({ numeros: { ...st.numeros, [entidad]: { ...st.numeros[entidad], ...valores } } }));
      await Promise.all(
        (["vacacion", "pedido", "compensatorio"] as EntidadFlujo[]).map(async (entidad) => {
          try {
            const c = await estadosFirmaAPI.contadoresFlujo(entidad);
            poner(entidad, { solicitudes: c.solicitudes, "generar-documentos": c.generar });
          } catch {
            /* sin número */
          }
        }),
      );
      try {
        const cfg = await firmaDigitalAPI.config();
        const carpetas: [ClavePasoFlujo, string | null | undefined][] = [
          ["para-firmar", cfg?.outboxCarpeta],
          ["enviado-a-la-firma", cfg?.pendienteFirmaCarpeta],
          ["firmados", cfg?.firmadosCarpeta],
        ];
        await Promise.all(
          carpetas.map(async ([clave, ruta]) => {
            if (!ruta) return;
            try {
              const res = await dropboxAPI.list(ruta, true);
              const archivos = (res.entries || []).filter((e: any) => e.tag === "file");
              for (const entidad of ["vacacion", "pedido", "compensatorio"] as EntidadFlujo[]) poner(entidad, { [clave]: archivos.filter((e: any) => RE[entidad].test(e.name)).length });
            } catch {
              /* sin número */
            }
          }),
        );
      } catch {
        /* sin Dropbox: sin números de las carpetas */
      }
    })().finally(() => {
      enVuelo = null;
    });
    return enVuelo;
  },
}));
