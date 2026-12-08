import { create } from "zustand";
import { estadosFirmaAPI } from "../api/estadosFirma";
import type { EstadoFirma } from "@compartido/firmaDocumentos";

/**
 * Estados de firma de vacaciones y pedidos (08/12/2026): nombres y colores por etapa, como los configura
 * Configuración › Vacaciones › Estados de firma y Pedidos › Estados de firma. Lo consume `StatusBadge` (prop `firma`):
 * se carga una sola vez por sesión y, mientras no llega (o si falla), los badges se ven como siempre.
 */
let enVuelo: Promise<void> | null = null;

interface EstadoFirmaState {
  estados: EstadoFirma[];
  cargado: boolean;
  /** Reemplaza el catálogo (lo usa el ABM después de guardar, para refrescar los badges). */
  setEstados: (estados: EstadoFirma[]) => void;
  ensureLoaded: () => void;
}

export const useEstadoFirmaStore = create<EstadoFirmaState>((set, get) => ({
  estados: [],
  cargado: false,
  setEstados: (estados) => set({ estados, cargado: true }),
  ensureLoaded: () => {
    if (get().cargado || enVuelo) return;
    enVuelo = estadosFirmaAPI
      .listar()
      .then((estados) => set({ estados, cargado: true }))
      .catch(() => {
        /* sin catálogo, los badges usan el texto y el color de siempre */
      })
      .finally(() => {
        enVuelo = null;
      });
  },
}));
