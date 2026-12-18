import api from "./axiosConfig";
import type { BaseFirma, EntidadFirma, EstadoFirma } from "@compartido/firmaDocumentos";

export interface ItemParaGenerar {
  _id: string;
  numero: string;
  persona: string;
  detalle: { desde?: string; hasta?: string; dias?: number; categoria?: string; fechas?: string[] };
  signatureStatus: string;
  pdfUrl: string | null;
  aprobadaAt: string | null;
  campania: { _id: string; nombre: string } | null;
  /** La empresa del documento: por defecto la del contrato; se puede elegir entre las del proyecto. */
  empresa: { porDefecto: string | null; opciones: { id: string; label: string }[] };
}

/** Estados y dependencias de la firma de vacaciones y pedidos (08/12/2026). Ver `compartido/firmaDocumentos.ts`. */
export const estadosFirmaAPI = {
  async listar(entidad?: EntidadFirma): Promise<EstadoFirma[]> {
    const r = await api.get("/estados-firma", { params: entidad ? { entidad } : {} });
    return r.data;
  },
  async crear(datos: { entidad: EntidadFirma; base: BaseFirma; nombre: string; color: string; categoriaIds: string[] }): Promise<EstadoFirma> {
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
  /** «Guardar flujo»: los ids de cada paso, en orden; lo que no aparece queda Sin asignar. */
  async guardarDependencias(entidad: EntidadFirma, pasos: string[][]): Promise<EstadoFirma[]> {
    const r = await api.put("/estados-firma/dependencias", { entidad, pasos });
    return r.data;
  },
  /** Firma por Dropbox Sign de esa entidad (Outbox → Pendbox → Requested signatures), apagada por defecto. */
  async config(entidad: EntidadFirma): Promise<{ firmaPorDropboxSign: boolean }> {
    const r = await api.get("/estados-firma/config", { params: { entidad } });
    return r.data;
  },
  async guardarConfig(entidad: EntidadFirma, firmaPorDropboxSign: boolean): Promise<{ firmaPorDropboxSign: boolean }> {
    const r = await api.put("/estados-firma/config", { entidad, firmaPorDropboxSign });
    return r.data;
  },
  /** El flujo (08/12/2026): números de Solicitudes y Generar documentos. `null` sin permiso. */
  async contadoresFlujo(entidad: EntidadFirma): Promise<{ solicitudes: number | null; generar: number | null }> {
    const r = await api.get("/estados-firma/flujo/contadores", { params: { entidad } });
    return r.data;
  },
  /** «Generar documentos»: lo aprobado que requiere firma y todavía no está en Dropbox Sign. */
  async paraGenerar(entidad: EntidadFirma): Promise<ItemParaGenerar[]> {
    const r = await api.get("/estados-firma/flujo/generar", { params: { entidad } });
    return r.data;
  },
  /** Genera (o vuelve a generar) el PDF con la empresa elegida (sin elegir, la del contrato). */
  async generarDocumento(entidad: EntidadFirma, ids: string[], empresaId?: string | null): Promise<{ generados: number; resultados: { id: string; numero: string; ok: boolean; pdfUrl?: string; error?: string }[] }> {
    const r = await api.post("/estados-firma/flujo/generar", { entidad, ids, empresaId: empresaId || null });
    return r.data;
  },
  /** «Eliminar y volver a generar»: borra el PDF generado (no con el documento ya en Dropbox Sign). */
  async quitarDocumento(entidad: EntidadFirma, id: string): Promise<void> {
    await api.post("/estados-firma/flujo/quitar-documento", { entidad, id });
  },
  /** Después de borrar documentos de Dropbox Sign: la vacación se resetea y el pedido vuelve a Generar documentos. */
  /** La campaña de goce de cada archivo de vacaciones (columna «Campaña» de las bandejas de Dropbox Sign). null = el server todavía no lo sabe responder. */
  async campaniasPorArchivo(archivos: string[]): Promise<Record<string, { _id: string; nombre: string }> | null> {
    try {
      const r = await api.post("/estados-firma/flujo/campanias-por-archivo", { archivos });
      return r.data?.campanias || {};
    } catch (e: any) {
      if (e?.response?.status === 404) return null;
      throw e;
    }
  },
  async resetearPorArchivo(archivos: string[]): Promise<{ reseteadas: number; liberados: number }> {
    const r = await api.post("/estados-firma/flujo/resetear-por-archivo", { archivos });
    return r.data;
  },
  async enviarAlOutbox(entidad: EntidadFirma, ids: string[]): Promise<{ enviados: number; resultados: { id: string; numero: string; ok: boolean; error?: string }[] }> {
    const r = await api.post("/estados-firma/flujo/enviar-outbox", { entidad, ids });
    return r.data;
  },
  /** El estado de una solicitud o un pedido, dentro de su etapa (null = el de la etapa). */
  async asignar(entidad: EntidadFirma, id: string, estadoFirmaId: string | null): Promise<{ _id: string; estadoFirmaId: string | null }> {
    const r = await api.put("/estados-firma/asignar", { entidad, id, estadoFirmaId });
    return r.data;
  },
};
