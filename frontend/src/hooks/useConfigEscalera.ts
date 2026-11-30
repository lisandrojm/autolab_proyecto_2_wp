import { useEffect, useState } from 'react';
import type { ConfigEscalera } from '@compartido/escaleraContratacion';
import { escaleraContratacionAPI } from '../api/escaleraContratacion';

/*
  LA CONFIGURACIÓN DE LA ESCALERA, UNA VEZ POR PANTALLA (29/11/2026). La necesitan los formularios de alta para saber
  cuál es el tipo «a prueba» y cuántos meses dura la prueba. Se pide una sola vez y se comparte; la pestaña Escalera la
  olvida al guardar. Si falla, \`null\`: los formularios siguen como si estuviera apagada.
*/
let pedido: Promise<ConfigEscalera | null> | null = null;

export const olvidarConfigEscalera = () => {
  pedido = null;
};

/** La misma config, esperándola: para quien la necesita en el momento (abrir el formulario de renovar), sin carrera. */
export function leerConfigEscalera(): Promise<ConfigEscalera | null> {
  if (!pedido) {
    pedido = escaleraContratacionAPI
      .config()
      .then((r) => r.config)
      .catch(() => {
        pedido = null;
        return null;
      });
  }
  return pedido;
}

export function useConfigEscalera(): ConfigEscalera | null {
  const [config, setConfig] = useState<ConfigEscalera | null>(null);
  useEffect(() => {
    let vigente = true;
    leerConfigEscalera().then((c) => vigente && setConfig(c));
    return () => {
      vigente = false;
    };
  }, []);
  return config;
}
