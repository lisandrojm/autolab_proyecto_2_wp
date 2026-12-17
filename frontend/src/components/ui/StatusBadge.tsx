import { useEffect } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { STATUS_CONFIG, StatusType } from "../../config/statusConfig";
import { useEstadoFirmaStore } from "../../stores/estadoFirmaStore";
import { BASE_DE_BADGE, estadoFirmaPara, type EntidadFirma } from "@compartido/firmaDocumentos";
import { useThemeStore } from "../../stores/themeStore";
import { estiloBadgeDeEstado } from "../estados/piezasDeEstado";

interface StatusBadgeProps {
  type: StatusType | null | undefined;
  hideIcon?: boolean;
  hidePrefix?: boolean;
  className?: string;
  size?: "sm" | "md" | "lg";
  overrideStyle?: boolean;
  /**
   * ESTADOS DE FIRMA CONFIGURABLES (08/12/2026): con esto, un badge de firma (`firma_pendiente`, `firma_enviado_a_firmar`,
   * `firma_firmado`) toma el nombre y el color que se configuraron para esa entidad (y la categoría del pedido). Sin
   * catálogo cargado, se ve como siempre.
   */
  firma?: { entidad: EntidadFirma; categoriaId?: string | null; estadoFirmaId?: string | null };
}

export function StatusBadge({ type, hideIcon = false, hidePrefix = false, className = "", size = "md", overrideStyle = false, firma }: StatusBadgeProps) {
  const estadosFirma = useEstadoFirmaStore((s) => s.estados);
  const ensureLoaded = useEstadoFirmaStore((s) => s.ensureLoaded);
  const temaOscuro = useThemeStore((s) => s.theme) === "dark";
  useEffect(() => {
    if (firma) ensureLoaded();
  }, [!!firma, ensureLoaded]);

  if (!type || !STATUS_CONFIG[type]) return null;

  const cfg = STATUS_CONFIG[type];
  const base = BASE_DE_BADGE[type];
  const propio = firma && base ? estadoFirmaPara(estadosFirma, firma.entidad, base, firma.categoriaId, firma.estadoFirmaId) : null;

  const finalBgClass = overrideStyle ? "bg-gray-50 dark:bg-gray-600/20" : propio ? "" : cfg.bgClass;
  const finalTextClass = overrideStyle ? "text-gray-600 dark:text-gray-400" : propio ? "" : cfg.textClass;
  // El color configurado, con el mismo estilo que los badges de estados de contratos (texto legible, fondo y borde suaves).
  const estilo = propio && !overrideStyle ? estiloBadgeDeEstado(propio.color, temaOscuro) : undefined;

  const sizeClasses = {
    sm: "px-2 py-0.5 text-xs gap-1",
    md: "px-3 py-1 text-sm gap-1.5",
    lg: "px-4 py-1.5 text-base gap-2",
  };

  const iconSizes = {
    sm: "h-2.5 w-2.5",
    md: "h-3 w-3",
    lg: "h-4 w-4",
  };

  return (
    <span className={`inline-flex items-center rounded font-medium ${sizeClasses[size]} ${finalBgClass} ${finalTextClass} ${cfg.borderClass || ""} ${className}`} style={estilo} title={propio ? propio.nombre : undefined}>
      {!hideIcon && cfg.icon && <FontAwesomeIcon icon={cfg.icon} className={iconSizes[size]} />}
      {/* Con nombre propio, el nombre va entero (sin el prefijo «Firma»). */}
      {!propio && !hidePrefix && cfg.prefix && <span>{cfg.prefix}</span>}
      <span>{propio ? propio.nombre : cfg.label}</span>
    </span>
  );
}
