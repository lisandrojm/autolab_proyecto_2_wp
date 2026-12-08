import React from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faFileInvoiceDollar, faLock, faSitemap, type IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { colorTextoBadge } from "../EstadoSelect";
import { useThemeStore } from "../../stores/themeStore";

/**
 * LAS PIEZAS DE LA PANTALLA DE ESTADOS (08/12/2026, pedido del usuario: «respetar la UX/UI de los estados de los
 * contratos para vacaciones y pedidos, lo más parecido posible, si no uno se marea»). Estaban adentro de
 * `contratos/ContractStatesTab.tsx`; ahora las usan ella y los Estados de firma (`firmas/EstadosFirmaConfig.tsx`),
 * así las dos pantallas se ven y se manejan igual y no se desfasan.
 */

/** Paleta sugerida: solo se elige el color de la tipografía; el fondo es ese color con transparencia. */
export const COLORES_ESTADO = [
  { hex: "#16a34a", label: "Verde" },
  { hex: "#0ea5e9", label: "Celeste" },
  { hex: "#2563eb", label: "Azul" },
  { hex: "#7c3aed", label: "Violeta" },
  { hex: "#db2777", label: "Rosa" },
  { hex: "#dc2626", label: "Rojo" },
  { hex: "#ea580c", label: "Naranja" },
  { hex: "#d97706", label: "Ámbar" },
  { hex: "#0d9488", label: "Verde azulado" },
  { hex: "#64748b", label: "Gris" },
];

/** #rrggbb → rgba, para el fondo translúcido del badge. */
export const conAlpha = (hex: string, alpha: number): string => {
  const m = /^#([0-9a-f]{6})$/i.exec((hex || "").trim());
  if (!m) return "transparent";
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};

/** El estilo del badge de un estado con su color (texto legible en claro y oscuro, fondo y borde translúcidos). */
export const estiloBadgeDeEstado = (color: string, temaOscuro: boolean): React.CSSProperties => ({ color: colorTextoBadge(color, temaOscuro), backgroundColor: conAlpha(color, 0.14), border: `1px solid ${conAlpha(color, 0.35)}` });

/** Vista previa del badge tal cual se va a ver. `icono`: el de la etapa (firma) o, en contratos, el de impositivo. */
export const BadgePreview: React.FC<{ texto: string; color: string; esImpositivo?: boolean; icono?: IconDefinition; className?: string }> = ({ texto, color, esImpositivo, icono, className = "" }) => {
  const theme = useThemeStore((s) => s.theme);
  const icon = icono || (esImpositivo ? faFileInvoiceDollar : null);
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold uppercase tracking-wide whitespace-nowrap ${className}`} style={estiloBadgeDeEstado(color, theme === "dark")}>
      {icon && <FontAwesomeIcon icon={icon} className="h-2.5 w-2.5" title={esImpositivo ? "Estado impositivo" : undefined} />}
      {texto || "Estado"}
    </span>
  );
};

export const ChipSistema: React.FC<{ title?: string }> = ({ title = "Estado del sistema: se puede editar, pero no eliminar" }) => (
  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-800 text-slate-100 dark:bg-slate-200 dark:text-slate-800 border border-slate-800 dark:border-slate-200 whitespace-nowrap" title={title}>
    <FontAwesomeIcon icon={faLock} className="h-2.5 w-2.5" />
    Sistema
  </span>
);

/** «Paso N» del flujo de dependencias. */
export const ChipPaso: React.FC<{ n: number }> = ({ n }) => (
  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700 dark:bg-slate-700/40 dark:text-slate-300 border border-slate-200 dark:border-slate-700 whitespace-nowrap">
    <FontAwesomeIcon icon={faSitemap} className="h-2.5 w-2.5" />
    Paso {n}
  </span>
);

export const CardFooterAction: React.FC<{ icon: IconDefinition; title: string; onClick: () => void }> = ({ icon, title, onClick }) => (
  <div className="relative group/action flex items-center">
    <button onClick={onClick} className="p-1 rounded transition-colors hover:text-gray-800 dark:hover:text-gray-300 text-gray-600 dark:text-gray-400">
      <FontAwesomeIcon icon={icon} className="h-4 w-4" />
    </button>
    <span className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-gray-900 px-2 py-1 text-[11px] font-medium text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover/action:opacity-100 dark:bg-gray-700">
      {title}
    </span>
  </div>
);

/** «Color de la tipografía»: la paleta, el color a mano y la vista previa, como en el modal de estados de contratos. */
export const SelectorColorTipografia: React.FC<{ color: string; onChange: (hex: string) => void; texto: string; icono?: IconDefinition; esImpositivo?: boolean }> = ({ color, onChange, texto, icono, esImpositivo }) => {
  const temaOscuro = useThemeStore((s) => s.theme) === "dark";
  return (
    <div className="space-y-2">
      <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">Color de la tipografía</label>
      <div className="flex flex-wrap gap-2">
        {COLORES_ESTADO.map((c) => (
          <button
            key={c.hex}
            type="button"
            onClick={() => onChange(c.hex)}
            title={c.label}
            className={`w-8 h-8 rounded-lg border-2 transition-all ${color.toLowerCase() === c.hex.toLowerCase() ? "border-gray-900 dark:border-white scale-110" : "border-transparent"}`}
            style={{ backgroundColor: conAlpha(c.hex, 0.2), color: colorTextoBadge(c.hex, temaOscuro) }}
          >
            <span className="text-sm font-black">A</span>
          </button>
        ))}
        <label className="flex items-center gap-2 ml-1">
          <input type="color" value={color} onChange={(e) => onChange(e.target.value)} className="w-8 h-8 rounded-lg bg-transparent cursor-pointer" title="Color personalizado" />
          <span className="text-[11px] text-gray-500 dark:text-gray-400">{color}</span>
        </label>
      </div>
      <div className="flex items-center gap-2 pt-1 ml-1">
        <span className="text-[11px] text-gray-500 dark:text-gray-400">Así se va a ver:</span>
        <BadgePreview texto={texto} color={color} icono={icono} esImpositivo={esImpositivo} />
      </div>
    </div>
  );
};
