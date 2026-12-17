import { useEffect, useState } from 'react';
import { escaleraContratacionAPI, type SugerenciaConContexto } from '../api/escaleraContratacion';

/**
 * LA SUGERENCIA DE LA ESCALERA PARA UN ALTA O PARA CONFIGURAR UN MIEMBRO (29/11/2026). Se pide con la persona, la
 * empleadora, el tipo y el inicio elegidos; `null` si falta alguno, si la escalera está apagada o si el tipo no entra
 * (el server lo decide). Espera un respiro antes de pedir: las fechas se cambian de a toques.
 */
export function useSugerenciaEscalera(p: { activo: boolean; userId?: string | null; empresaId?: string | null; contratoId?: string | null; inicio?: string | null; projectId?: string | null }): SugerenciaConContexto | null {
  const [s, setS] = useState<SugerenciaConContexto | null>(null);
  const inicio = String(p.inicio || '').slice(0, 10);
  useEffect(() => {
    if (!p.activo || !p.userId || !p.empresaId || !p.contratoId || !/^\d{4}-\d{2}-\d{2}$/.test(inicio)) {
      setS(null);
      return;
    }
    let vigente = true;
    const t = setTimeout(() => {
      escaleraContratacionAPI
        .sugerencia({ userId: p.userId!, empresaId: p.empresaId!, contratoId: p.contratoId!, inicio, projectId: p.projectId || undefined })
        .then((r) => vigente && setS(r))
        .catch(() => vigente && setS(null));
    }, 400);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [p.activo, p.userId, p.empresaId, p.contratoId, inicio, p.projectId]);
  return s;
}
