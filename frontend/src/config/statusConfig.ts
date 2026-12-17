import { faCheck, faClock, faTimes, faUpload, faFile, faExclamationTriangle, faCheckCircle, faTruck, faBan, faTimesCircle, faPenToSquare, faPaperPlane } from "@fortawesome/free-solid-svg-icons";
import { IconDefinition } from "@fortawesome/fontawesome-svg-core";

export type StatusType = "pendiente" | "preaprobado" | "aprobado" | "rechazado" | "entregado" | "cancelado" | "doc_pendiente" | "doc_subido" | "doc_vencido" | "firma_solicitud" | "firma_envio_documentacion" | "firma_pendiente" | "firma_enviado_a_firmar" | "firma_firmado" | "vacaciones_pendiente" | "vacaciones_preaprobada" | "vacaciones_esperando_supervisor" | "vacaciones_esperando_coordinador" | "vacaciones_aprobada" | "vacaciones_rechazada" | "vacaciones_entregada" | "vacaciones_cancelada";

export interface StatusConfig {
  icon: IconDefinition;
  prefix: string | null;
  label: string;
  bgClass: string;
  textClass: string;
  borderClass?: string;
}

export const STATUS_CONFIG: Record<StatusType, StatusConfig> = {
  pendiente: {
    icon: faClock,
    prefix: null,
    label: "Pendiente",
    bgClass: "bg-yellow-50 dark:bg-yellow-900/20",
    textClass: "text-yellow-600 dark:text-yellow-400",
  },
  preaprobado: {
    icon: faCheck,
    prefix: null,
    label: "Preaprobado",
    bgClass: "bg-cyan-50 dark:bg-cyan-900/20",
    textClass: "text-cyan-600 dark:text-cyan-400",
  },
  aprobado: {
    icon: faCheckCircle,
    prefix: null,
    label: "Aprobado",
    bgClass: "bg-blue-50 dark:bg-blue-900/20",
    textClass: "text-blue-600 dark:text-blue-400",
  },
  rechazado: {
    icon: faTimesCircle,
    prefix: null,
    label: "Rechazado",
    bgClass: "bg-red-50 dark:bg-red-900/20",
    textClass: "text-red-600 dark:text-red-400",
  },
  entregado: {
    icon: faTruck,
    prefix: null,
    label: "Entregado",
    bgClass: "bg-green-50 dark:bg-green-900/20",
    textClass: "text-green-600 dark:text-green-400",
  },
  cancelado: {
    icon: faBan,
    prefix: null,
    label: "Cancelado",
    bgClass: "bg-bg-orange-600/20 dark:bg-orange-600/20",
    textClass: "text-orange-600 dark:text-orange-400",
  },
  doc_pendiente: {
    icon: faFile,
    prefix: "Doc.",
    label: "Pendiente",
    bgClass: "bg-yellow-50 dark:bg-yellow-900/20",
    textClass: "text-yellow-600 dark:text-yellow-400",
    borderClass: "",
  },
  doc_subido: {
    icon: faUpload,
    prefix: "Doc.",
    label: "Subido",
    bgClass: "bg-blue-50 dark:bg-blue-900/20",
    textClass: "text-blue-600 dark:text-blue-400",
  },
  doc_vencido: {
    icon: faExclamationTriangle,
    prefix: "Doc.",
    label: "Vencido",
    bgClass: "bg-red-50 dark:bg-red-900/20",
    textClass: "text-red-600 dark:text-red-400",
  },
  // Las dos primeras etapas de la firma de vacaciones y pedidos (09/12/2026, como contratos). Las pantallas toman el
  // nombre y el color de Estados de firma; esto es lo que se ve si el catálogo no cargó.
  firma_solicitud: {
    icon: faClock,
    prefix: null,
    label: "Solicitud pendiente",
    bgClass: "bg-amber-50 dark:bg-amber-900/20",
    textClass: "text-amber-600 dark:text-amber-400",
  },
  firma_envio_documentacion: {
    icon: faFile,
    prefix: null,
    label: "Envío de documentación",
    bgClass: "bg-blue-50 dark:bg-blue-900/20",
    textClass: "text-blue-700 dark:text-blue-300",
  },
  firma_pendiente: {
    icon: faPenToSquare,
    prefix: "Firma",
    label: "Pendiente",
    bgClass: "bg-yellow-50 dark:bg-yellow-900/20",
    textClass: "text-yellow-600 dark:text-yellow-400",
  },
  firma_enviado_a_firmar: {
    icon: faPaperPlane,
    prefix: "Firma",
    label: "Enviada",
    bgClass: "bg-emerald-50 dark:bg-emerald-900/20",
    textClass: "text-emerald-600 dark:text-emerald-400",
  },
  firma_firmado: {
    icon: faCheck,
    prefix: "Firma",
    label: "Firmado",
    bgClass: "bg-blue-50 dark:bg-blue-900/20",
    textClass: "text-blue-600 dark:text-blue-400",
  },
  vacaciones_pendiente: {
    icon: faClock,
    prefix: null,
    label: "Pendiente",
    bgClass: "bg-yellow-50 dark:bg-yellow-900/20",
    textClass: "text-yellow-600 dark:text-yellow-400",
  },
  /*
    APROBACIÓN POR JERARQUÍA (15/11/2026): `pre_approved` ya no lo pone el admin. Quiere decir que el
    supervisor y el coordinador terminaron y le toca al admin: «Para aprobar». Mientras tanto, `pending`
    dice a quién espera.
  */
  vacaciones_preaprobada: {
    icon: faCheck,
    prefix: null,
    label: "Para aprobar",
    bgClass: "bg-cyan-50 dark:bg-cyan-900/20",
    textClass: "text-cyan-600 dark:text-cyan-400",
  },
  vacaciones_esperando_supervisor: {
    icon: faClock,
    prefix: "Espera",
    label: "Supervisor",
    bgClass: "bg-yellow-50 dark:bg-yellow-900/20",
    textClass: "text-yellow-600 dark:text-yellow-400",
  },
  vacaciones_esperando_coordinador: {
    icon: faClock,
    prefix: "Espera",
    label: "Coordinador",
    bgClass: "bg-yellow-50 dark:bg-yellow-900/20",
    textClass: "text-yellow-600 dark:text-yellow-400",
  },
  vacaciones_aprobada: {
    icon: faCheckCircle,
    prefix: null,
    label: "Aprobada",
    bgClass: "bg-blue-50 dark:bg-blue-900/20",
    textClass: "text-blue-600 dark:text-blue-400",
  },
  vacaciones_rechazada: {
    icon: faTimesCircle,
    prefix: null,
    label: "Rechazada",
    bgClass: "bg-red-50 dark:bg-red-900/20",
    textClass: "text-red-600 dark:text-red-400",
  },
  vacaciones_entregada: {
    icon: faTruck,
    prefix: null,
    label: "Entregada",
    bgClass: "bg-green-50 dark:bg-green-900/20",
    textClass: "text-green-600 dark:text-green-400",
  },
  vacaciones_cancelada: {
    icon: faBan,
    prefix: null,
    label: "Cancelada",
    bgClass: "bg-orange-50 dark:bg-orange-900/20",
    textClass: "text-orange-600 dark:text-orange-400",
  },
};
