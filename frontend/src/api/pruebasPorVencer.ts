import axios from "./axiosConfig";

/**
 * PRUEBAS POR VENCER (29/11/2026): los contratos «a prueba» cuyo período de prueba termina, la decisión («Sigue» /
 * «No sigue») y las tareas de baja de los Admin. Las reglas están en el server (`services/pruebasPorVencer.ts` y
 * `compartido/pruebasPorVencer.ts`).
 */

export interface PruebaPorVencer {
  userProjectId: string;
  /** Posición del contrato en `UserProject.contracts`: su identidad (con `userProjectId`). */
  indice: number;
  userId: string;
  nombre: string;
  projectId: string;
  proyectoNombre: string;
  clienteNombre: string;
  empresa: string;
  contrato: string;
  fechaAlta: string;
  /** El último día de la prueba. */
  finPrueba: string;
  /** Negativo: la prueba ya terminó. */
  diasRestantes: number;
  estado: "por_vencer" | "urgente" | "superada_sin_evaluacion";
}

export interface TareaDeBaja {
  id: string;
  userId: string;
  nombre: string;
  projectId: string;
  proyectoNombre: string;
  limite: string;
  atrasada: boolean;
  comentario: string;
  decididoPorNombre: string;
  decididoEl: string;
  estado: "abierta" | "hecha";
  cerradaPorNombre: string | null;
  cerradaEl: string | null;
}

export interface ListaDePruebas {
  activo: boolean;
  esAdmin: boolean;
  porVencer: PruebaPorVencer[];
  sinEvaluacion: PruebaPorVencer[];
  tareas: TareaDeBaja[];
  avisoPruebaDias: number;
  urgentePruebaDias: number;
}

export const pruebasPorVencerAPI = {
  async listar(): Promise<ListaDePruebas> {
    const { data } = await axios.get("/pruebas-por-vencer");
    return data;
  },
  /** La tarjeta del inicio: el número y si se muestra. */
  async contar(): Promise<{ count: number; visible: boolean }> {
    const { data } = await axios.get("/pruebas-por-vencer/count");
    return { count: Number(data?.count) || 0, visible: !!data?.visible };
  },
  async decidir(p: PruebaPorVencer, decision: "sigue" | "no_sigue", comentario = ""): Promise<void> {
    await axios.post("/pruebas-por-vencer/decidir", { userProjectId: p.userProjectId, indiceContrato: p.indice, decision, comentario });
  },
  async tareaHecha(id: string): Promise<void> {
    await axios.post(`/pruebas-por-vencer/tareas/${id}/hecha`);
  },
};
