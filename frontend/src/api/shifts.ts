import axios from "./axiosConfig";

export interface Shift {
  _id: string;
  tenantId: string;
  name: string;
  /**
   * Días en que se trabaja (0 = domingo … 6). DERIVADO por el server de los días en que abren las sedes donde
   * vale el turno (@compartido/diasDesdeSedes): no se edita acá, se lee.
   */
  days: number[];
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  order: number;
  description?: string;
  isSystem?: boolean;
  /** En qué sedes vale (`data.id` del Info «sede»). Vacío = en todas. Regla: `turnoValeEnSede` (@compartido/areaTurno). */
  sedeIds?: number[];
  /** Horario por sede en el catálogo: le gana al por defecto en esa sede; el override de un proyecto le gana a éste. */
  horariosPorSede?: HorarioDeSedeDelTurno[];
  createdAt: string;

  updatedAt: string;
}

export interface HorarioDeSedeDelTurno {
  sedeId: number;
  startTime: string;
  endTime: string;
  /** Días en que abre esa sede (0 = domingo … 6). Lo pone el server; el front no lo manda. */
  dias?: number[];
}

/** Lo que se manda al crear o editar: los días NO van, salen de las sedes. */
export interface ShiftFormData {
  name: string;
  startTime: string;
  endTime: string;
  description?: string;
  sedeIds?: number[];
  horariosPorSede?: HorarioDeSedeDelTurno[];
}

export interface ShiftListResponse {
  shifts: Shift[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}

export const shiftsAPI = {
  list: async (params?: { page?: number; limit?: number; name?: string }): Promise<ShiftListResponse> => {
    const response = await axios.get("/shifts", { params });
    return response.data;
  },

  getAll: async (): Promise<Shift[]> => {
    const response = await axios.get("/shifts", { params: { limit: 1000 } });
    const shifts = response.data.shifts || [];
    // Ensure shifts are sorted by the order field defined in Admin Usuarios / Turnos
    return shifts.sort((a: Shift, b: Shift) => (a.order ?? 0) - (b.order ?? 0));
  },

  getById: async (id: string): Promise<Shift> => {
    const response = await axios.get(`/shifts/${id}`);
    return response.data;
  },

  create: async (data: ShiftFormData): Promise<Shift> => {
    const response = await axios.post("/shifts", data);
    return response.data;
  },

  /**
   * Qué proyectos activos alcanza un cambio (para avisar antes de guardar; ver `GET /shifts/:id/uso`).
   * `horario`: los que usan el horario por defecto en alguna sede (sin override ni horario de sede).
   * `horarioSede`: los que lo usan en esas sedes sin override propio. `sedes`: los que lo usan en una sede que no está en `quedan`.
   */
  uso: async (id: string, cambio: { motivo: "horario" } | { motivo: "horarioSede"; sedes: number[] } | { motivo: "sedes"; quedan: number[] }): Promise<{ total: number; proyectos: { projectId: string; nombre: string; sedes: (number | null)[] }[] }> => {
    const params =
      cambio.motivo === "sedes" ? { motivo: "sedes", quedan: cambio.quedan.join(",") } : cambio.motivo === "horarioSede" ? { motivo: "horarioSede", sedes: cambio.sedes.join(",") } : { motivo: "horario" };
    const response = await axios.get(`/shifts/${id}/uso`, { params });
    return response.data;
  },

  update: async (id: string, data: Partial<ShiftFormData>): Promise<Shift> => {
    const response = await axios.patch(`/shifts/${id}`, data);
    return response.data;
  },

  remove: async (id: string): Promise<void> => {
    await axios.delete(`/shifts/${id}`);
  },
  reorder: async (items: { id: string; order: number }[]): Promise<void> => {
    await axios.patch("/shifts/reorder", { items });
  },
};
