import { useEffect, useState } from "react";
import { REGLAS_POR_DEFECTO } from "@compartido/reglasEstrellas";
import { calificacionesAPI, ReglasEstrellasDelTenant } from "../../api/calificaciones";

/*
  LAS REGLAS DE LAS ESTRELLAS, UNA VEZ POR SESIÓN. Las piden todas las estrellas que se pueden tocar;
  se guarda la respuesta acá y, si un Admin las cambia, se avisa a las que estén abiertas.
  Hasta que llegan (o si el server todavía no las sabe dar) valen las por defecto: las cinco normales.
*/
let actual: ReglasEstrellasDelTenant = { reglas: REGLAS_POR_DEFECTO, puedeConfigurar: false };
let pedido: Promise<void> | null = null;
const oyentes = new Set<(r: ReglasEstrellasDelTenant) => void>();

const avisar = (r: ReglasEstrellasDelTenant) => {
  actual = r;
  oyentes.forEach((f) => f(r));
};

export const pedirReglasEstrellas = () => {
  if (!pedido) {
    pedido = calificacionesAPI
      .reglasEstrellas()
      .then(avisar)
      .catch(() => {
        pedido = null; // se reintenta la próxima vez que se abra
      });
  }
  return pedido;
};

export const guardarReglasEstrellas = async (reglas: ReglasEstrellasDelTenant["reglas"]) => avisar(await calificacionesAPI.guardarReglasEstrellas(reglas));

export const useReglasEstrellas = (): ReglasEstrellasDelTenant => {
  const [r, setR] = useState(actual);
  useEffect(() => {
    oyentes.add(setR);
    void pedirReglasEstrellas();
    setR(actual);
    return () => {
      oyentes.delete(setR);
    };
  }, []);
  return r;
};
