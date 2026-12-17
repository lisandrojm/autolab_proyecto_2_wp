import axios from "./axiosConfig";
import { NuevaCalificacion } from "./calificaciones";
import type { SugerenciaConContexto } from "./escaleraContratacion";

/**
 * Un contrato vigente que termina en los próximos 7 días, para decidir si se renueva o se deja vencer.
 *
 * Lo arma el server (`services/contratosPorVencer.ts`): ahí están las reglas de qué contrato entra
 * (ya empezó, dura más de una semana, nadie lo resolvió) y quién lo ve (supervisor del proyecto o
 * coordinador de su área/turno).
 */
export interface ContratoPorVencer {
  userProjectId: string;
  contratoKey?: string | null;
  /** Posición en `UserProject.contracts`, para las operaciones que todavía la usan. */
  indice: number;
  userId: string;
  nombre: string;
  projectId: string;
  proyectoNombre: string;
  clienteNombre: string;
  areaNombre: string;
  turnoNombre: string;
  rolFrame: string;
  contrato: string;
  horario: string;
  /** "YYYY-MM-DD" */
  fechaAlta: string;
  /** "YYYY-MM-DD" */
  fechaBaja: string;
  /** 0 = vence hoy; negativo = ya venció (−1 = ayer). */
  diasRestantes: number;
  /** Por qué le aparece a quien mira. */
  motivo: "supervisa" | "coordina";
  /** Ya se había pedido la renovación y la rechazaron o cancelaron: vuelve a estar sin resolver. */
  renovacionRechazada: boolean;
  /** Dura más de un mes y el preaviso largo está prendido (se avisa 60 días antes). Falta en un server viejo. */
  largo?: boolean;
  /** Rojo: 30 días o menos los largos, 2 o menos el resto. Falta en un server viejo. */
  urgente?: boolean;
  /** Suma al número del inicio. */
  cuentaEnElInicio?: boolean;
  /** Lo que sugiere la escalera de contratación (`null`: apagada o el tipo no entra). */
  sugerencia?: SugerenciaConContexto | null;
  /**
   * Los datos del contrato con la forma de una solicitud: con esto se abre el formulario ya completo. Con la escalera
   * prendida, el tipo y la fecha de fin vienen sugeridos, y `sugerencia` (afuera de `metadata`) explica por qué.
   */
  plantilla: { firstName: string; lastName: string; hireDate?: string; metadata: Record<string, any>; sugerencia?: SugerenciaConContexto | null };
}

/** Los días de anticipación que se pueden elegir en el filtro. El primero es el de siempre. */
export const DIAS_DE_AVISO_OPCIONES = [7, 15, 30, 45, 60];

export const contratosPorVencerAPI = {
  /**
   * `dias`: con cuánta anticipación verlos (7 por defecto; el server acepta hasta 60).
   * `vencidos`: en cambio, los que YA terminaron en los últimos `dias` días sin que nadie decidiera.
   */
  async listar(dias?: number, vencidos = false): Promise<ContratoPorVencer[]> {
    const params: Record<string, unknown> = {};
    if (dias) params.dias = dias;
    if (vencidos) params.vencidos = 1;
    const { data } = await axios.get(`/contratos-por-vencer`, { params });
    return Array.isArray(data?.contratos) ? data.contratos : [];
  },

  /** Sólo el número, para el aviso de la tarjeta Contratación del inicio. */
  async contar(): Promise<number> {
    const { data } = await axios.get(`/contratos-por-vencer/count`);
    return Number(data?.count) || 0;
  },

  /*
    Las dos reciben EL CONTRATO ENTERO y no sus partes sueltas.

    Mandan la clave del contrato junto con el vínculo y la fecha de baja.
  */

  /** No se renueva: sale de la lista y el contrato termina en su fecha. Se decide calificando a la persona. */
  async dejarVencer(c: ContratoPorVencer, calificacion: NuevaCalificacion): Promise<void> {
    await axios.post(`/contratos-por-vencer/dejar-vencer`, { userProjectId: c.userProjectId, fechaBajaContrato: c.fechaBaja, indiceContrato: c.indice, contratoKey: c.contratoKey, ...calificacion });
  },

  /** La calificación al renovar: va antes de abrir el formulario de la renovación. */
  async calificar(c: ContratoPorVencer, calificacion: NuevaCalificacion): Promise<void> {
    await axios.post(`/contratos-por-vencer/calificar`, { userProjectId: c.userProjectId, fechaBajaContrato: c.fechaBaja, indiceContrato: c.indice, contratoKey: c.contratoKey, ...calificacion });
  },
};
