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
  /**
   * LA POSICIÓN DEL CONTRATO en `UserProject.contracts`: es lo que lo identifica.
   *
   * Los contratos no tienen `_id` propio. Se los nombraba por (asignación, fecha de baja), dando por
   * sentado que dos contratos de la misma asignación no terminan el mismo día; en la base hay 515
   * pares que lo desmienten. Sin esto, la lista dibujaba dos filas idénticas para React y decidir
   * sobre una resolvía la otra.
   */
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
  /** "YYYY-MM-DD". Junto con `userProjectId` e `indice`, identifica el contrato. */
  fechaBaja: string;
  /** 0 = vence hoy; negativo = ya venció (−1 = ayer). */
  diasRestantes: number;
  /** Por qué le aparece a quien mira. */
  motivo: "supervisa" | "coordina";
  /** Ya se había pedido la renovación y la rechazaron o cancelaron: vuelve a estar sin resolver. */
  renovacionRechazada: boolean;
  /** El supervisor pidió renovarlo y espera al coordinador del proyecto (17/12/2026). Falta en un server viejo. */
  renovacionPedida?: { porNombre: string; el: string; pedido?: "renovar" | "no_renovar"; comentario?: string } | null;
  /** El coordinador rechazó el pedido del supervisor: quién y por qué. */
  pedidoRechazado?: { porNombre: string; motivo: string; pedido?: "renovar" | "no_renovar" } | null;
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

    Su identidad son tres campos que tienen que viajar juntos; pasándolos de a uno, nada impide
    mandar la fecha de una fila con el índice de otra, y el error sería una decisión aplicada al
    contrato equivocado, en silencio.
  */

  /** No se renueva: sale de la lista y el contrato termina en su fecha. Se decide calificando a la persona. */
  async dejarVencer(c: ContratoPorVencer, calificacion: NuevaCalificacion): Promise<void> {
    await axios.post(`/contratos-por-vencer/dejar-vencer`, { userProjectId: c.userProjectId, fechaBajaContrato: c.fechaBaja, indiceContrato: c.indice, ...calificacion });
  },

  /**
   * EL SUPERVISOR PIDE LA RENOVACIÓN (17/12/2026): califica y la deja esperando al coordinador del proyecto, que la
   * completa y la manda desde Aprobaciones › Vencimientos.
   */
  /** `pedido`: renovar o sugerir no renovar (18/12/2026); `comentarioPedido`: lo que lee el coordinador. */
  async pedirRenovacion(c: ContratoPorVencer, calificacion: NuevaCalificacion, pedido: "renovar" | "no_renovar" = "renovar", comentarioPedido = ""): Promise<void> {
    await axios.post(`/contratos-por-vencer/pedir-renovacion`, { userProjectId: c.userProjectId, fechaBajaContrato: c.fechaBaja, indiceContrato: c.indice, ...calificacion, pedido, comentarioPedido });
  },

  /** El coordinador acepta el «no renovar» del supervisor: el contrato termina en su fecha. */
  async aceptarNoRenovar(c: ContratoPorVencer): Promise<void> {
    await axios.post(`/contratos-por-vencer/aceptar-no-renovar`, { userProjectId: c.userProjectId, fechaBajaContrato: c.fechaBaja, indiceContrato: c.indice });
  },

  /** El supervisor cancela su pedido: el contrato vuelve a su bandeja como estaba. */
  async cancelarPedido(c: ContratoPorVencer): Promise<void> {
    await axios.post(`/contratos-por-vencer/cancelar-pedido`, { userProjectId: c.userProjectId, fechaBajaContrato: c.fechaBaja, indiceContrato: c.indice });
  },

  /** Los pedidos de renovación de los supervisores que esperan al coordinador que mira. */
  async pedidos(): Promise<ContratoPorVencer[]> {
    const { data } = await axios.get(`/contratos-por-vencer/pedidos`);
    return Array.isArray(data?.contratos) ? data.contratos : [];
  },

  async contarPedidos(): Promise<number> {
    const { data } = await axios.get(`/contratos-por-vencer/pedidos/count`);
    return Number(data?.count) || 0;
  },

  /** El coordinador no acepta el pedido: el contrato vuelve a la lista, marcado. */
  async rechazarPedido(c: ContratoPorVencer, motivo: string): Promise<void> {
    await axios.post(`/contratos-por-vencer/rechazar-pedido`, { userProjectId: c.userProjectId, fechaBajaContrato: c.fechaBaja, indiceContrato: c.indice, motivo });
  },

  /** La calificación al renovar: va antes de abrir el formulario de la renovación. */
  async calificar(c: ContratoPorVencer, calificacion: NuevaCalificacion): Promise<void> {
    await axios.post(`/contratos-por-vencer/calificar`, { userProjectId: c.userProjectId, fechaBajaContrato: c.fechaBaja, indiceContrato: c.indice, ...calificacion });
  },
};
