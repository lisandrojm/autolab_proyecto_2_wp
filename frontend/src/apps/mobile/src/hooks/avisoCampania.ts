import { create } from "zustand";
import type { MiInvitacion } from "../../../../api/campaniasVacaciones";
import { diasHasta, fechaCorta } from "@compartido/planVacaciones/fechas";
import { hoyISO } from "../../../../utils/contratoVigencia";

/*
  EL RECORDATORIO DE LA CAMPAÑA VA EN LA CAMPANITA (17/12/2026, pedido del usuario: «las notificaciones deben ir en la
  campanita con un círculo y el número»). Era un cartel naranja arriba de las tarjetas del inicio. Ahora suma uno al
  número de la campanita y se muestra primero en «Avisos», mientras la persona pueda proponer; cuando manda la
  propuesta deja de poder y el aviso se va solo. No se marca leído: es un pendiente, no una novedad.

  La campaña la carga el inicio (que ya la pedía para la tarjeta) y la deja acá para la barra y para «Avisos».
*/
export const useAvisoCampania = create<{ campania: MiInvitacion | null }>(() => ({ campania: null }));

/** El texto del recordatorio, o null si no hay nada que pedir. */
export function textoAvisoCampania(campania: MiInvitacion | null): string | null {
  if (!campania?.puedeProponer || !(campania.diasDisponibles > 0)) return null;
  const limite = String(campania.campania.fechaLimite || "").slice(0, 10);
  const n = limite ? diasHasta(hoyISO(), limite) : NaN;
  if (!Number.isFinite(n)) return "Ya podés pedir tus vacaciones";
  if (n <= 0) return `Hoy es el último día para pedir tus vacaciones (${fechaCorta(limite)})`;
  return `Te ${n === 1 ? "queda 1 día" : `quedan ${n} días`} para pedir tus vacaciones, hasta el ${fechaCorta(limite)}`;
}
