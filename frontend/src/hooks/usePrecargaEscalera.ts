import { useEffect, useRef } from 'react';
import type { SugerenciaConContexto } from '../api/escaleraContratacion';

export type EstadoPrecarga = 'precargada' | 'cambiada' | 'distinta';

export interface PrecargaEscalera {
  /** precargada: la baja es la sugerida · cambiada: la escalera la puso y la persona la cambió · distinta: ya había otra. */
  estado: EstadoPrecarga | null;
  /**
   * La sugerencia VIGENTE: la que repone `volver`. Aunque la escalera hubiera puesto otra antes (y la persona la
   * cambió, y después cambió el alta), se muestra la de ahora (30/11/2026, pedido del usuario).
   */
  sugerida: string | null;
  volver: () => void;
}

/**
 * LA FECHA DE BAJA SUGERIDA SE PRECARGA SOLA EN LAS ALTAS NUEVAS (29/11/2026, pedido del usuario después de probarla;
 * antes sólo se ofrecía con un botón).
 *
 *  · Con una sugerencia de plazo fijo, la baja se completa con la sugerida si está VACÍA o si tiene la que puso la
 *    escalera. Una fecha que la persona escribió a mano no se pisa nunca.
 *  · Si cambian el alta, el tipo o la empresa, la sugerencia se recalcula (la pide `useSugerenciaEscalera`) y la baja
 *    se actualiza sola mientras siga siendo la precargada.
 *  · «Corresponde tiempo indeterminado»: no se precarga ninguna fecha, y si la que había la puso la escalera, se limpia.
 *  · `volver`: vuelve a la sugerida (el botón «Volver a la sugerida»).
 *
 * Lo que la escalera puso se recuerda en un ref: es lo que distingue «la precargué yo» de «la escribió la persona».
 */
export function usePrecargaEscalera(p: { activa: boolean; sugerencia: SugerenciaConContexto | null; baja: string; ponerBaja: (fecha: string) => void }): PrecargaEscalera {
  const puesta = useRef<string | null>(null);
  const bajaRef = useRef(p.baja);
  bajaRef.current = p.baja;
  const ponerRef = useRef(p.ponerBaja);
  ponerRef.current = p.ponerBaja;

  const fin = p.activa && p.sugerencia?.resultado === 'plazo_fijo' ? p.sugerencia.fin : null;
  const indeterminado = p.activa && p.sugerencia?.resultado === 'indeterminado';

  useEffect(() => {
    // Apagada (se cerró el formulario, se pasó a editar un contrato existente): se olvida lo que puso.
    if (!p.activa) {
      puesta.current = null;
      return;
    }
    const actual = bajaRef.current || '';
    const esDeLaEscalera = actual !== '' && puesta.current !== null && actual === puesta.current;
    if (fin) {
      if (actual === '' || esDeLaEscalera) {
        puesta.current = fin;
        if (actual !== fin) ponerRef.current(fin);
      }
    } else if (indeterminado && esDeLaEscalera) {
      puesta.current = null;
      ponerRef.current('');
    }
  }, [p.activa, fin, indeterminado]);

  const baja = p.baja || '';
  const estado: EstadoPrecarga | null = !fin ? null : baja === fin ? 'precargada' : puesta.current ? 'cambiada' : 'distinta';
  return {
    estado,
    sugerida: fin,
    volver: () => {
      if (!fin) return;
      puesta.current = fin;
      p.ponerBaja(fin);
    },
  };
}
