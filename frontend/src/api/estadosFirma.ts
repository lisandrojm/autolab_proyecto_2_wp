import api from "./axiosConfig";
import type { BaseFirma, EntidadFirma, EstadoFirma } from "@compartido/firmaDocumentos";

/** Estados de firma de vacaciones y pedidos (08/12/2026): nombres y colores por etapa. Ver `compartido/firmaDocumentos.ts`. */
export const estadosFirmaAPI = {
  async listar(entidad?: EntidadFirma): Promise<EstadoFirma[]> {
    const r = await api.get("/estados-firma", { params: entidad ? { entidad } : {} });
    return r.data;
  },
  async crear(datos: { entidad: "pedido"; base: BaseFirma; nombre: string; color: string; categoriaIds: string[] }): Promise<EstadoFirma> {
    const r = await api.post("/estados-firma", datos);
    return r.data;
  },
  async editar(id: string, datos: { nombre: string; color: string; base?: BaseFirma; categoriaIds?: string[] }): Promise<EstadoFirma> {
    const r = await api.put(`/estados-firma/${id}`, datos);
    return r.data;
  },
  async borrar(id: string): Promise<void> {
    await api.delete(`/estados-firma/${id}`);
  },
};
