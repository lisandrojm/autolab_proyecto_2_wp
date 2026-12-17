import { StatusType } from "../config/statusConfig";
import { BADGE_DE_BASE, etapaDeFirma } from "@compartido/firmaDocumentos";

export interface OrderFutureAction {
  _id: string;
  tipoAccionFutura: "documento" | "otra";
  estadoAccion: "pendiente" | "cumplida" | "vencida" | "pendiente_documento" | "documento_presentado" | "en_revision";
  fechaLimite?: string;
  [key: string]: any;
}

export interface OrderWithCategory {
  status: string;
  categoryId?: string | { requiresSignature?: boolean; [key: string]: any };
  signatureStatus?: string;
  [key: string]: any;
}

export function mapOrderStatusToStatusType(status: string): StatusType {
  const statusMap: Record<string, StatusType> = {
    pending: "pendiente",
    pre_approved: "preaprobado",
    approved: "aprobado",
    rejected: "rechazado",
    delivered: "entregado",
    cancelled: "cancelado",
  };

  return statusMap[status] || "pendiente";
}

export function mapOrderStatusToStatusTypeForMobile(status: string): StatusType {
  const statusMap: Record<string, StatusType> = {
    pending: "pendiente",
    pre_approved: "pendiente",
    approved: "aprobado",
    rejected: "rechazado",
    delivered: "entregado",
    cancelled: "cancelado",
  };

  return statusMap[status] || "pendiente";
}

export function mapDocumentStateToStatusType(futureAction: OrderFutureAction | null | undefined): StatusType | null {
  if (!futureAction || futureAction.tipoAccionFutura !== "documento") {
    return null;
  }

  if (futureAction.estadoAccion === "documento_presentado") {
    return "doc_subido";
  }

  if (futureAction.estadoAccion === "pendiente_documento") {
    const daysRemaining = futureAction.fechaLimite ? Math.ceil((new Date(futureAction.fechaLimite).getTime() - Date.now()) / (24 * 60 * 60 * 1000)) : null;

    if (daysRemaining !== null && daysRemaining < 0) {
      return "doc_vencido";
    }

    return "doc_pendiente";
  }

  return null;
}

/** El id de la categoría (OrderConfig) del pedido, venga poblada o como id: los estados de firma pueden ser por categoría. */
export function categoriaDelPedido(order: OrderWithCategory | null | undefined): string | null {
  const c: any = order?.categoryId;
  if (!c) return null;
  return typeof c === "object" ? (c._id ? String(c._id) : null) : String(c);
}

export function mapSignatureStateToStatusType(order: OrderWithCategory | null | undefined): StatusType | null {
  if (!order) return null;

  const categoryData = typeof order.categoryId === "object" ? order.categoryId : null;
  const requiresSignature = categoryData?.requiresSignature ?? false;
  // La etapa de la firma (09/12/2026, las cinco de contratos): la regla del server, `etapaDeFirma`. "firmado" es un valor viejo.
  const signatureStatus = order.signatureStatus === "firmado" ? "signed" : order.signatureStatus;
  const base = etapaDeFirma({ requiere: requiresSignature, status: order.status, signatureStatus, enCircuito: !!(order as any).firmaEnCircuito });
  return base ? (BADGE_DE_BASE[base] as StatusType) : null;
}

export function isOrderInFinalState(status: string): boolean {
  return status === "rejected" || status === "cancelled" || status === "delivered";
}

export interface VacationRequest {
  status: string;
  requiresSignature?: boolean;
  signatureStatus?: string;
  [key: string]: any;
}

/** `etapa` (de `etapaDe`, @compartido/vacaciones/etapaDeAprobacion): una pendiente dice a quién espera. */
export function mapVacationStatusToStatusType(status: string, etapa?: string | null): StatusType {
  if (status === "pending" && etapa === "supervisor") return "vacaciones_esperando_supervisor";
  if (status === "pending" && etapa === "coordinador") return "vacaciones_esperando_coordinador";
  const statusMap: Record<string, StatusType> = {
    pending: "vacaciones_pendiente",
    pre_approved: "vacaciones_preaprobada",
    approved: "vacaciones_aprobada",
    rejected: "vacaciones_rechazada",
    delivered: "vacaciones_entregada",
    cancelled: "vacaciones_cancelada",
  };

  return statusMap[status] || "vacaciones_pendiente";
}

export function mapVacationStatusToStatusTypeForMobile(status: string): StatusType {
  const statusMap: Record<string, StatusType> = {
    pending: "vacaciones_pendiente",
    pre_approved: "vacaciones_pendiente",
    approved: "vacaciones_aprobada",
    rejected: "vacaciones_rechazada",
    delivered: "vacaciones_entregada",
    cancelled: "vacaciones_cancelada",
  };

  return statusMap[status] || "vacaciones_pendiente";
}

/**
 * LA ETAPA DE LA FIRMA (09/12/2026, las cinco de contratos: Solicitud pendiente, Envío de documentación, Firma pendiente,
 * Firma enviada, Disponible). La regla es la del server (`compartido/firmaDocumentos.etapaDeFirma`).
 */
export function mapVacationSignatureStateToStatusType(vacation: (Partial<VacationRequest> & { firmaEnCircuito?: boolean }) | null | undefined): StatusType | null {
  if (!vacation) return null;
  const base = etapaDeFirma({ requiere: !!vacation.requiresSignature, status: vacation.status ?? "approved", signatureStatus: vacation.signatureStatus, enCircuito: !!vacation.firmaEnCircuito });
  return base ? (BADGE_DE_BASE[base] as StatusType) : null;
}

export function isVacationInFinalState(status: string): boolean {
  return status === "rejected" || status === "cancelled" || status === "delivered";
}
