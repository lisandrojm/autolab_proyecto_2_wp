import React, { useState, useRef } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faSpinner, faTimes, faCamera, faUpload, faFileArrowUp, faBell, faClock, faCheckCircle, faDownload } from "@fortawesome/free-solid-svg-icons";
import { Order } from "../../../../api/management";
import { personnelAPI } from "../../../../api/personnel";
import { Modal } from "../../../../components/ui/Modal";
import { getUserName, getUserAvatar, formatDateShort, getCategoryName, getOrderNumber, getSubcategoriesArray, getUserRoleFrame } from "../utils/orderHelpers";
import { sweetAlert } from "../utils/sweetAlert";
import { StatusBadge } from "../../../../components/ui/StatusBadge";
import { mapOrderStatusToStatusTypeForMobile, mapDocumentStateToStatusType, mapSignatureStateToStatusType, isOrderInFinalState, categoriaDelPedido } from "../../../../utils/statusHelpers";
import { ProposedPersonalDataDetails } from "../../../../components/orders/ProposedPersonalDataDetails";
import { CambioTurnoDetails } from "../../../../components/orders/CambioTurnoDetails";

interface OrderDetailModalProps {
  order: Order | null;
  isOpen: boolean;
  onClose: () => void;
  onStatusUpdate?: (orderId: string, newStatus: string) => Promise<any>;
  onRefresh?: () => Promise<void>;
  currentIndex?: number;
  totalOrders?: number;
  onNavigate?: (direction: "prev" | "next") => void;
}

export default function OrderDetailModal({ order, isOpen, onClose, onStatusUpdate, onRefresh, currentIndex = -1, totalOrders = 0, onNavigate }: OrderDetailModalProps) {
  const [viewingImage, setViewingImage] = useState<string | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [uploadingDocument, setUploadingDocument] = useState(false);
  const [documentToUpload, setDocumentToUpload] = useState<File | null>(null);
  const [documentPreview, setDocumentPreview] = useState<string | null>(null);
  const [notifyingSignature, setNotifyingSignature] = useState(false);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  if (!order) return null;

  // const documentUrl = order.documents && order.documents.length > 0 ? order.documents[0].fileUrl : undefined;
  // const needsDocument = order.categoryId && !documentUrl;

  const handleDocumentChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 10 * 1024 * 1024) {
        sweetAlert.warning("Archivo muy grande", "El archivo debe ser menor a 10MB");
        return;
      }
      setDocumentToUpload(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setDocumentPreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRemoveDocument = () => {
    setDocumentToUpload(null);
    setDocumentPreview(null);
    if (cameraInputRef.current) cameraInputRef.current.value = "";
    if (galleryInputRef.current) galleryInputRef.current.value = "";
  };

  const handleUploadDocument = async () => {
    if (!documentToUpload || !order) return;

    try {
      setUploadingDocument(true);
      await personnelAPI.uploadOrderDocument(order._id, documentToUpload);
      setUploadingDocument(false);
      await sweetAlert.success("Documento subido", "El documento se ha subido correctamente");
      setDocumentToUpload(null);
      setDocumentPreview(null);
      if (onRefresh) {
        await onRefresh();
      }
      onClose();
    } catch (error: any) {
      console.error("Error uploading document:", error);
      setUploadingDocument(false);
      await sweetAlert.error("Error", error?.response?.data?.error || "No se pudo subir el documento");
    }
  };

  const handleNotifySignature = async () => {
    if (!order) return;

    const result = await sweetAlert.confirm("¿Avisar al coordinador?", "¿Ya completaste la firma del documento? Esto enviará una notificación al coordinador para que verifique.", "Sí, avisar", "Todavía no");

    if (!result.isConfirmed) return;

    try {
      setNotifyingSignature(true);
      const response = await personnelAPI.notifySignatureCompleted(order._id);
      const notifiedCount = (response as any)?.notifiedCount || 0;
      const message = notifiedCount > 0 ? `Se ha notificado a ${notifiedCount} coordinador(es). Esperá que verifiquen la firma del documento.` : "Se ha registrado tu notificación. Esperá que el coordinador verifique la firma del documento.";

      setNotifyingSignature(false);
      await sweetAlert.success("Notificación enviada", message);

      if (onRefresh) {
        await onRefresh();
      }
      onClose();
    } catch (error: any) {
      console.error("Error notifying signature:", error);
      console.error("Error response:", error?.response);
      console.error("Error data:", error?.response?.data);

      const errorMessage = error?.response?.data?.error || error?.message || "No se pudo enviar la notificación";
      setNotifyingSignature(false);

      if (errorMessage.includes("Ya notificaste") || errorMessage.includes("ya notificaste")) {
        await sweetAlert.info("Ya notificado", "Ya notificaste anteriormente que completaste la firma. El coordinador está revisando.");
        if (onRefresh) {
          await onRefresh();
        }
        onClose();
      } else {
        await sweetAlert.error("Error", errorMessage);
      }
    }
  };

  const handleCancelOrder = async () => {
    if (!order || !onStatusUpdate) return;

    const categoryName = getCategoryName(order);
    const subcategoryText = getSubcategoriesArray(order).length > 0 ? ` - ${getSubcategoriesArray(order).join(", ")}` : "";
    const orderDisplayName = `${categoryName}${subcategoryText}`;

    const result = await sweetAlert.confirm("¿Cancelar este pedido?", `¿Estás seguro de cancelar el pedido "${orderDisplayName}"?`, "Sí, cancelar", "No cancelar");

    if (!result.isConfirmed) return;

    try {
      setUpdatingStatus(true);
      await onStatusUpdate(order._id, "cancelled");
      setUpdatingStatus(false);
      await sweetAlert.success("Pedido cancelado", "El pedido ha sido cancelado correctamente");
      if (onRefresh) {
        await onRefresh();
      }
      onClose();
    } catch (error: any) {
      console.error("Error canceling order:", error);
      setUpdatingStatus(false);
      await sweetAlert.error("Error", error?.response?.data?.error || "No se pudo cancelar el pedido");
    }
  };

  const getDocumentUrl = (targetOrder: Order): string | undefined => {
    if (targetOrder.documentoUrl) return targetOrder.documentoUrl;
    const futureAction = targetOrder.futureActions && targetOrder.futureActions.length > 0 ? targetOrder.futureActions[0] : null;
    if (futureAction?.documentoUrl) return futureAction.documentoUrl;
    if (targetOrder.documents && targetOrder.documents.length > 0) return targetOrder.documents[0].fileUrl;
    return undefined;
  };

  const renderFooter = () => {
    const futureAction = order.futureActions && order.futureActions.length > 0 ? order.futureActions[0] : null;
    const isPendingDocument = futureAction && futureAction.tipoAccionFutura === "documento" && futureAction.estadoAccion === "pendiente_documento";

    if (updatingStatus || uploadingDocument || notifyingSignature) {
      return (
        <div className="flex items-center justify-end gap-2 text-blue-600 dark:text-blue-400 w-full px-2">
          <FontAwesomeIcon icon={faSpinner} className="w-4 h-4" spin />
          <span className="text-sm">{uploadingDocument ? "Subiendo..." : notifyingSignature ? "Notificando..." : "Actualizando..."}</span>
        </div>
      );
    }

    return (
      <div className="flex flex-row items-center justify-end gap-3 w-full px-2">
        {!["approved", "rejected", "cancelled", "delivered"].includes(order.status) && (
          <button onClick={handleCancelOrder} disabled={updatingStatus} className="px-6 py-2.5 rounded bg-red-500/10 dark:bg-red-500/20 text-red-600 dark:text-red-400 font-semibold text-sm hover:bg-red-500/20 dark:hover:bg-red-500/30 transition-colors disabled:opacity-50">
            Cancelar Pedido
          </button>
        )}

        {isPendingDocument && (
          <button onClick={documentToUpload ? handleUploadDocument : () => (galleryInputRef.current ? galleryInputRef.current.click() : null)} className="px-6 py-2.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-sm transition-colors flex items-center gap-2">
            <FontAwesomeIcon icon={documentToUpload ? faUpload : faFileArrowUp} className="w-4 h-4" />
            Enviar Documento
          </button>
        )}
      </div>
    );
  };

  const getMonto = (): number | null => {
    if (order.amount) return order.amount;
    if (typeof order.dynamicValue === "number") return order.dynamicValue;
    return null;
  };

  const monto = getMonto();

  /*
  const hasPrevious = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < totalOrders - 1;
  */

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title="Detalles del Pedido"
        size="md"
        footer={renderFooter()}
        customHeader={
          onNavigate ? (
            <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-slate-900 sticky top-0 py-3 z-50">
              <div className="flex items-center gap-3">
                {/*                 <button onClick={() => onNavigate("prev")} disabled={!hasPrevious} className="p-2 rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors" title="Pedido anterior">
                  <FontAwesomeIcon icon={faChevronLeft} className="h-4 w-4 text-gray-700 dark:text-gray-300" />
                </button> */}
                <h2 className="text-xl font-bold text-gray-900 dark:text-white">Detalles del Pedido</h2>
                {/*                 <button onClick={() => onNavigate("next")} disabled={!hasNext} className="p-2 rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors" title="Siguiente pedido">
                  <FontAwesomeIcon icon={faChevronRight} className="h-4 w-4 text-gray-700 dark:text-gray-300" />
                </button> */}
                {currentIndex >= 0 && totalOrders > 0 && (
                  <span className="text-sm text-gray-500 dark:text-gray-400 ml-2">
                    {currentIndex + 1} de {totalOrders}
                  </span>
                )}
              </div>
              <button onClick={onClose} className="p-2 rounded hover:bg-gray-100 dark:hover:bg-gray-700" aria-label="Cerrar modal" title="Cerrar">
                <FontAwesomeIcon icon={faTimes} className="h-5 w-5 text-gray-500" />
              </button>
            </div>
          ) : undefined
        }
      >
        <div className="space-y-6">
          {/* Nº Pedido y Status Badge */}
          <div className="flex flex-wrap justify-between gap-3">
            {/* Pedido */}
            <span>
              <p className="text-sm px-2 text-gray-600 dark:bg-gray-600/20 dark:text-gray-400 rounded">Nº Pedido: {getOrderNumber(order.orderNumber)}</p>
            </span>
            {/* Estado */}
            <div className="flex flex-wrap gap-2">
              <StatusBadge type={mapOrderStatusToStatusTypeForMobile(order.status)} size="sm" />
              {/* Documento */}
              {(() => {
                const futureAction = order.futureActions && order.futureActions.length > 0 ? order.futureActions[0] : null;
                const docStatusType = mapDocumentStateToStatusType(futureAction);
                const isInFinalState = isOrderInFinalState(order.status);

                if (!docStatusType) return null;

                const documentUrl = getDocumentUrl(order);
                const isDocumentUploaded = docStatusType === "doc_subido" && documentUrl;

                if (isDocumentUploaded) {
                  return (
                    <button onClick={() => setViewingImage(`${import.meta.env.VITE_API_URL}${documentUrl}`)} className="hover:opacity-80 transition-opacity" title="Ver documento">
                      <StatusBadge type={docStatusType} size="sm" overrideStyle={isInFinalState} />
                    </button>
                  );
                }

                return <StatusBadge type={docStatusType} size="sm" overrideStyle={isInFinalState} />;
              })()}
              {/* Firma */}
              <StatusBadge type={mapSignatureStateToStatusType(order)} size="sm" overrideStyle={isOrderInFinalState(order.status)} firma={{ entidad: "pedido", categoriaId: categoriaDelPedido(order), estadoFirmaId: (order as any).estadoFirmaId }} />
            </div>
          </div>

          {/* Avatar y Usuario */}
          <div className="flex items-center gap-3">
            <div>
              {getUserAvatar(order.userId) ? (
                <img alt={`Foto de perfil de ${getUserName(order.userId)}`} className="w-10 h-10 rounded object-cover" src={`${import.meta.env.VITE_API_URL}${getUserAvatar(order.userId)}`} />
              ) : (
                <div className="w-10 h-10 rounded bg-blue-500 dark:bg-blue-600 flex items-center justify-center text-white font-semibold">
                  {getUserName(order.userId)
                    .split(" ")
                    .map((n) => n[0])
                    .join("")
                    .toUpperCase()
                    .slice(0, 2)}
                </div>
              )}
            </div>
            <div>
              <p className="font-semibold text-slate-800 dark:text-slate-100">{getUserName(order.userId)}</p>
              <span className="bg-purple-600/20 text-purple-600 dark:text-purple-400 border border-purple-600/30 rounded px-2 py-0.5 text-xs inline-block mt-0.5 font-medium">{getUserRoleFrame(order.userId)}</span>
            </div>
          </div>

          {/* Grid con Tipo de Pedido y Detalles */}
          <div className="flex flex-col gap-4">
            <div>
              <p className="text-sm text-slate-500 dark:text-slate-400">Tipo de pedido</p>
              <div className="flex flex-wrap gap-1.5 mt-2">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded text-sm font-medium bg-gray-50 text-gray-600 dark:bg-gray-600/50 dark:text-gray-300">{getCategoryName(order)}</span>
                {getSubcategoriesArray(order).map((subcategory, index) => (
                  <span key={index} className="inline-flex items-center px-2 py-0.5 rounded text-sm font-medium bg-gray-50 text-gray-600 dark:bg-gray-600/20 dark:text-gray-400">
                    {subcategory}
                  </span>
                ))}
              </div>
            </div>
            {(order.categoryId as any)?.categoryType === "datos_personales" && ((order as any).metadata?.proposedUserData || (order.dynamicValue && typeof order.dynamicValue === "object")) && (
              <ProposedPersonalDataDetails proposedUserData={(order as any).metadata?.proposedUserData || order.dynamicValue} />
            )}
            {(order.categoryId as any)?.categoryType === "cambio_turno" && <CambioTurnoDetails order={order} />}
            <div className="flex flex-wrap gap-10">
              {typeof order.dynamicValue === "string" && !/^\d{4}-\d{2}-\d{2}/.test(order.dynamicValue) && (
                <div>
                  <p className="text-sm text-slate-500 dark:text-slate-400">{(order.categoryId as any)?.categoryType === "otros" ? "Detalle" : "Objeto Especificado"}</p>
                  <p className="font-medium text-slate-800 dark:text-slate-100">{order.dynamicValue}</p>
                </div>
              )}
              {((typeof order.dynamicValue === "string" && /^\d{4}-\d{2}-\d{2}/.test(order.dynamicValue)) || order.dynamicValue?.fechaUnica || Array.isArray(order.dynamicValue)) && (
                <div>
                  <p className="text-sm text-slate-500 dark:text-slate-400">Fecha Solicitada</p>
                  <p className="font-medium text-slate-800 dark:text-slate-100">{Array.isArray(order.dynamicValue) ? order.dynamicValue.map((d) => formatDateShort(d)).join(", ") : typeof order.dynamicValue === "string" ? formatDateShort(order.dynamicValue) : formatDateShort(order.dynamicValue.fechaUnica)}</p>
                </div>
              )}
              {monto !== null && (
                <div>
                  <p className="text-sm text-slate-500 dark:text-slate-400">Importe</p>
                  <p className="font-medium text-slate-800 dark:text-slate-100">$ {monto.toLocaleString("es-AR")}</p>
                </div>
              )}
              {(() => {
                const isDinero = (order.categoryId && typeof order.categoryId === "object" && (order.categoryId as any).categoryType === "dinero") || order.category === "dinero";
                if (!isDinero) return null;

                let installments = order.installments;
                if (!installments && typeof order.categoryId === "object" && order.categoryId) {
                  const category = order.categoryId as any;
                  if (order.subcategories && order.subcategories.length > 0 && category.config?.subtipos) {
                    const subId = order.subcategories[0];
                    const subtype = category.config.subtipos.find((st: any) => st.id === subId);
                    if (subtype?.repayment?.installments) {
                      installments = subtype.repayment.installments;
                    }
                  }
                  if (!installments && category.config?.repayment?.installments) {
                    installments = category.config.repayment.installments;
                  }
                }

                return (
                  <div>
                    <p className="text-sm text-slate-500 dark:text-slate-400">Cuotas</p>
                    <p className="font-medium text-slate-800 dark:text-slate-100">{installments || 1}</p>
                  </div>
                );
              })()}
              {order.dynamicValue?.fechaDesde && (
                <div>
                  <p className="text-sm text-slate-500 dark:text-slate-400">Fecha de Inicio</p>
                  <p className="font-medium text-slate-800 dark:text-slate-100">{formatDateShort(order.dynamicValue.fechaDesde)}</p>
                </div>
              )}
              {order.dynamicValue?.fechaHasta && (
                <div>
                  <p className="text-sm text-slate-500 dark:text-slate-400">Fecha de Fin</p>
                  <p className="font-medium text-slate-800 dark:text-slate-100">{formatDateShort(order.dynamicValue.fechaHasta)}</p>
                </div>
              )}
              {(() => {
                const parseDate = (dateStr: string) => {
                  const [y, m, d] = dateStr.split("-").map(Number);
                  return new Date(y, m - 1, d);
                };

                let lastDate: Date | null = null;
                if (order.dynamicValue?.fechaHasta) {
                  lastDate = parseDate(order.dynamicValue.fechaHasta);
                } else if (order.dynamicValue?.fechaUnica) {
                  lastDate = parseDate(order.dynamicValue.fechaUnica);
                } else if (typeof order.dynamicValue === "string" && /^\d{4}-\d{2}-\d{2}$/.test(order.dynamicValue)) {
                  lastDate = parseDate(order.dynamicValue);
                } else if (Array.isArray(order.dynamicValue) && order.dynamicValue.length > 0) {
                  lastDate = parseDate(order.dynamicValue[order.dynamicValue.length - 1]);
                }

                if (!lastDate) return null;

                const nextWorkingDay = new Date(lastDate);
                nextWorkingDay.setDate(nextWorkingDay.getDate() + 1);

                // If Saturday (6), add 2 days -> Monday
                if (nextWorkingDay.getDay() === 6) nextWorkingDay.setDate(nextWorkingDay.getDate() + 2);
                // If Sunday (0), add 1 day -> Monday
                else if (nextWorkingDay.getDay() === 0) nextWorkingDay.setDate(nextWorkingDay.getDate() + 1);

                return (
                  <div className="w-full mt-2 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded p-3 text-sm text-emerald-700 dark:text-emerald-400">
                    <p>
                      <span className="font-bold">Presentarse a trabajar el día:</span> {nextWorkingDay.toLocaleDateString("es-ES", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
                    </p>
                  </div>
                );
              })()}
              {order.photoUrl && (
                <div>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mb-2">Imagen adjunta</p>
                  <img src={`${import.meta.env.VITE_API_URL}${order.photoUrl}`} alt="Imagen del pedido" className="max-w-xs w-full h-auto rounded border border-slate-200 dark:border-slate-600 cursor-pointer hover:opacity-90 transition-opacity" onClick={() => setViewingImage(`${import.meta.env.VITE_API_URL}${order.photoUrl}`)} />
                </div>
              )}
            </div>
            
            {(() => {
              const isDinero = (order.categoryId && typeof order.categoryId === "object" && (order.categoryId as any).categoryType === "dinero") || order.category === "dinero";
              if (!isDinero) return null;

              let installments = order.installments;
              if (!installments && typeof order.categoryId === "object" && order.categoryId) {
                const category = order.categoryId as any;
                if (order.subcategories && order.subcategories.length > 0 && category.config?.subtipos) {
                  const subId = order.subcategories[0];
                  const subtype = category.config.subtipos.find((st: any) => st.id === subId);
                  if (subtype?.repayment?.installments) {
                    installments = subtype.repayment.installments;
                  }
                }
                if (!installments && category.config?.repayment?.installments) {
                  installments = category.config.repayment.installments;
                }
              }

              const numInstallments = installments || 1;
              const baseDateStr = order.approvedAt || order.preApprovedAt || order.deliveredAt || order.requestedAt;
              if (!baseDateStr) return null;

              const baseDate = new Date(baseDateStr);
              if (isNaN(baseDate.getTime())) return null;

              const dates: Date[] = [];
              const startYear = baseDate.getFullYear();
              const startMonth = baseDate.getMonth();
              for (let i = 0; i < numInstallments; i++) {
                dates.push(new Date(startYear, startMonth + i + 1, 0));
              }

              const toISODateString = (date: Date): string => {
                const y = date.getFullYear();
                const m = String(date.getMonth() + 1).padStart(2, "0");
                const d = String(date.getDate()).padStart(2, "0");
                return `${y}-${m}-${d}`;
              };

              return (
                <div className="w-full mt-4 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 rounded p-3 text-sm text-slate-700 dark:text-slate-300">
                  <p className="font-semibold text-slate-800 dark:text-slate-200 mb-2">Fechas estimadas de descuento de sueldo:</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {dates.map((d, index) => (
                      <div key={index} className="bg-white dark:bg-slate-800/80 px-3 py-1.5 rounded border border-slate-200 dark:border-slate-700 flex justify-between items-center shadow-sm">
                        <span className="text-slate-500 dark:text-slate-400 text-xs">Cuota {index + 1} de {numInstallments}</span>
                        <span className="text-slate-800 dark:text-slate-200 font-bold text-xs">{formatDateShort(toISODateString(d))}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Descripción */}
          {order.description && order.description.trim() !== "" && (
            <div className="bg-slate-100 dark:bg-slate-700/50 p-3 py-3 rounded">
              <div className="flex justify-between items-start">
                <div className="flex justify-between items-center w-full">
                  <p className="font-semibold text-sm text-slate-800 dark:text-slate-500">Comentario</p>
                </div>
              </div>
              <p className="text-md text-slate-600 dark:text-slate-300 leading-relaxed">{order.description}</p>
            </div>
          )}
          {/* Document Upload Section with Future Action */}
          {(() => {
            const futureAction = order.futureActions && order.futureActions.length > 0 ? order.futureActions[0] : null;

            if (!futureAction || futureAction.tipoAccionFutura !== "documento" || futureAction.estadoAccion !== "pendiente_documento") {
              return null;
            }

            const daysRemaining = futureAction.fechaLimite ? Math.ceil((new Date(futureAction.fechaLimite).getTime() - Date.now()) / (24 * 60 * 60 * 1000)) : null;

            return (
              <div className="bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-500/50 p-4 rounded">
                <div className="flex items-start gap-3 mb-3">
                  <FontAwesomeIcon icon={faFileArrowUp} className="h-5 w-5 text-yellow-600 dark:text-yellow-400 mt-0.5" />
                  <div className="flex-1">
                    <h4 className="font-semibold text-yellow-800 dark:text-yellow-400 mb-1">Documento Pendiente</h4>
                    {futureAction.documentoRequerido && (
                      <p className="text-sm text-yellow-600 dark:text-yellow-400 mb-3">
                        <strong>"{futureAction.documentoRequerido}"</strong>
                      </p>
                    )}
                    <p className="text-sm text-yellow-700 dark:text-yellow-300 mb-2">Este pedido requiere que subas un documento para completar la solicitud.</p>
                    {/*                     <p className="text-sm text-yellow-700 dark:text-yellow-300 mb-2">{futureAction.descripcionAccion}</p> */}
                    {daysRemaining !== null && <p className={`text- font-medium mb-3 ${daysRemaining <= 2 ? "text-red-600 dark:text-red-400" : "text-yellow-600 dark:text-yellow-400"}`}>{daysRemaining > 0 ? `Vence en ${daysRemaining} día${daysRemaining !== 1 ? "s" : ""}` : daysRemaining === 0 ? "Vence hoy" : `Vencido hace ${Math.abs(daysRemaining)} día${Math.abs(daysRemaining) !== 1 ? "s" : ""}`}</p>}
                  </div>
                </div>

                {documentPreview ? (
                  <div className="space-y-3">
                    <div className="relative rounded overflow-hidden border-2 border-slate-300 dark:border-slate-600">
                      <img src={documentPreview} alt="Preview" className="w-full h-48 object-cover" />
                      <button type="button" onClick={handleRemoveDocument} className="absolute top-2 right-2 p-2 rounded bg-red-500 text-white hover:bg-red-600 transition-colors shadow-lg">
                        <FontAwesomeIcon icon={faTimes} className="w-4 h-4" />
                      </button>
                    </div>
                    <button onClick={handleUploadDocument} disabled={uploadingDocument} className="w-full flex items-center justify-center gap-2 rounded h-10 px-4 bg-yellow-600 hover:bg-yellow-700 text-white text-sm font-medium leading-normal shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
                      {uploadingDocument ? (
                        <>
                          <FontAwesomeIcon icon={faSpinner} spin className="w-4 h-4" />
                          <span>Subiendo...</span>
                        </>
                      ) : (
                        <>
                          <FontAwesomeIcon icon={faUpload} className="w-4 h-4" />
                          <span>Enviar Documento</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col lg:flex-row gap-3">
                    <input ref={cameraInputRef} type="file" accept="image/*,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf" capture="environment" onChange={handleDocumentChange} className="hidden" />
                    <button type="button" onClick={() => cameraInputRef.current?.click()} className="flex-1 flex items-center justify-center gap-2 rounded border border-yellow-600 bg-slate-800 hover:bg-slate-900/40 text-white py-2.5 px-4 transition-colors shadow-sm lg:hidden">
                      <FontAwesomeIcon icon={faCamera} className="w-4 h-4" />
                      <span className="text-sm font-medium">Tomar Foto</span>
                    </button>

                    <input ref={galleryInputRef} type="file" accept="image/*,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf" onChange={handleDocumentChange} className="hidden" />
                    <button type="button" onClick={() => galleryInputRef.current?.click()} className="flex-1 flex items-center justify-center gap-2 rounded border border-yellow-600 bg-slate-800 hover:bg-slate-900/40 text-white py-2.5 px-4 transition-colors shadow-sm">
                      <FontAwesomeIcon icon={faUpload} className="w-4 h-4" />
                      <span className="text-sm font-medium">Subir Archivo</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Document Uploaded Section */}
          {(() => {
            const futureAction = order.futureActions && order.futureActions.length > 0 ? order.futureActions[0] : null;
            const documentUrl = getDocumentUrl(order);

            if (!futureAction || futureAction.tipoAccionFutura !== "documento" || futureAction.estadoAccion !== "documento_presentado" || !documentUrl) {
              return null;
            }

            return (
              <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-500/50 p-4 rounded shadow-sm">
                <div className="flex items-start gap-3 mb-4">
                  <FontAwesomeIcon icon={faCheckCircle} className="h-5 w-5 text-blue-600 dark:text-blue-400 mt-0.5" />
                  <div className="flex-1">
                    <h4 className="font-semibold text-blue-800 dark:text-blue-400 mb-1">Documento Subido</h4>
                    {futureAction.documentoRequerido && (
                      <p className="text-sm text-blue-600 dark:text-blue-400 mb-3">
                        <strong>"{futureAction.documentoRequerido}"</strong>
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex gap-2">
                  <button onClick={() => setViewingImage(`${import.meta.env.VITE_API_URL}${documentUrl}`)} className="flex-1 flex items-center justify-center gap-2 rounded h-10 px-4 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium leading-normal shadow-sm transition-colors">
                    <FontAwesomeIcon icon={faFileArrowUp} className="w-4 h-4" />
                    <span>Ver</span>
                  </button>
                  <a href={`${import.meta.env.VITE_API_URL}${documentUrl}`} download target="_blank" rel="noopener noreferrer" className="flex items-center justify-center rounded h-10 px-4 bg-blue-600 hover:bg-blue-700 text-white transition-colors shadow-sm">
                    <FontAwesomeIcon icon={faDownload} className="w-4 h-4" />
                  </a>
                </div>
              </div>
            );
          })()}

          {/* Signature Notification Section */}
          {(() => {
            const categoryInfo = typeof order.categoryId === "object" ? order.categoryId : null;
            if (!categoryInfo?.requiresSignature || order.signatureStatus !== "sent") {
              return null;
            }

            const alreadyNotified = !!order.signatureNotifiedAt;

            // Ocultar si el pedido está en estado final
            const isFinalState = ["delivered", "rejected", "cancelled"].includes(order.status);
            if (alreadyNotified && isFinalState) {
              return null;
            }

            if (alreadyNotified) {
              return (
                <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-500/50 p-4 rounded">
                  <div className="flex items-start gap-3">
                    <FontAwesomeIcon icon={faClock} className="h-5 w-5 text-amber-600 dark:text-amber-400 mt-0.5" />
                    <div className="flex-1">
                      <h4 className="font-semibold text-amber-800 dark:text-amber-400 mb-1">Esperando Verificación</h4>
                      <p className="text-xs text-amber-600 dark:text-amber-400">Notificado el: {order.signatureNotifiedAt ? new Date(order.signatureNotifiedAt).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "N/A"}</p>
                    </div>
                  </div>
                  <div className="mt-3">
                    <button disabled className="w-full flex items-center justify-center gap-2 rounded h-10 px-4 bg-amber-600/50 text-white text-sm font-medium leading-normal cursor-not-allowed opacity-60">
                      <FontAwesomeIcon icon={faCheckCircle} className="w-4 h-4" />
                      <span>Ya Notificado</span>
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-500/50 p-4 rounded">
                <div className="flex items-start gap-3 mb-3">
                  <FontAwesomeIcon icon={faBell} className="h-5 w-5 text-blue-600 dark:text-blue-400 mt-0.5" />
                  <div className="flex-1">
                    <h4 className="font-semibold text-blue-800 dark:text-blue-400 mb-1">Documento Enviado para Firma</h4>
                    <p className="text-sm text-blue-700 dark:text-blue-300 mb-2">Se te ha enviado un email con el documento para firmar.</p>
                    <p className="text-sm text-blue-700 dark:text-blue-300">Una vez que hayas completado la firma, avisá al coordinador presionando el botón de abajo.</p>
                  </div>
                </div>
                <button onClick={handleNotifySignature} disabled={notifyingSignature} className="w-full flex items-center justify-center gap-2 rounded h-10 px-4 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium leading-normal shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
                  {notifyingSignature ? (
                    <>
                      <FontAwesomeIcon icon={faSpinner} spin className="w-4 h-4" />
                      <span>Enviando notificación...</span>
                    </>
                  ) : (
                    <>
                      <FontAwesomeIcon icon={faBell} className="w-4 h-4" />
                      <span>Avisar que Firmé</span>
                    </>
                  )}
                </button>
              </div>
            );
          })()}

          {/* Show uploaded document */}
          {/*           {order.documentoUrl && (
            <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded p-4">
              <div className="flex items-center justify-between mb-2">
                <p className="font-semibold text-green-800 dark:text-green-300">Documento Presentado</p>
              </div>
              <img src={`${import.meta.env.VITE_API_URL}${order.documentoUrl}`} alt="Documento subido" className="w-full h-auto rounded border border-green-200 dark:border-green-600 cursor-pointer hover:opacity-90 transition-opacity" onClick={() => setViewingImage(`${import.meta.env.VITE_API_URL}${order.documentoUrl}`)} />
            </div>
          )} */}

          {/* Fechas importantes */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-x-8 gap-y-4 pt-6 border-t border-slate-200 dark:border-slate-700">
            <div>
              <p className="text-sm text-slate-500 dark:text-slate-400">Fecha de Solicitud</p>
              <p className="font-medium text-slate-800 dark:text-slate-100">{formatDateShort(order.requestedAt)}</p>
            </div>
            <div>
              <p className="text-sm text-slate-500 dark:text-slate-400">Fecha de Aprobación</p>
              <p className="font-medium text-slate-800 dark:text-slate-100">{formatDateShort(order.approvedAt)}</p>
            </div>
            <div>
              <p className="text-sm text-slate-500 dark:text-slate-400">Fecha de Entrega</p>
              <p className="font-medium text-slate-800 dark:text-slate-100">{formatDateShort(order.deliveredAt)}</p>
            </div>
          </div>
        </div>
      </Modal>

      {/* Modal de imagen en pantalla completa */}
      {viewingImage && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 w-full" onClick={() => setViewingImage(null)}>
          <div className="relative w-full flex justify-center max-h-[70svh]" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setViewingImage(null)} className="absolute -top-4 -right-0 p-2 rounded text-gray-400">
              <FontAwesomeIcon icon={faTimes} className="w-5 h-5" />
            </button>
            {viewingImage.toLowerCase().endsWith(".pdf") ? <iframe src={viewingImage} className="w-full h-[90vh] rounded shadow-2xl bg-white" title="Documento" /> : <img src={viewingImage} alt="Order" className="max-w-full max-h-[90vh] object-contain rounded shadow-2xl" />}
          </div>
        </div>
      )}
    </>
  );
}
