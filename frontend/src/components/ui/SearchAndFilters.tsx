import React, { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faMagnifyingGlass, faChevronDown, faFilter, faXmark } from "@fortawesome/free-solid-svg-icons";
import { Modal } from "./Modal";
import { fuzzyMatch } from "../../utils/searchHelpers";
import { sweetAlert } from "../../utils/sweetAlert";
import { fechaDeCalendario } from "../../utils/fechas";

export interface FilterOption {
  value: string;
  label: string;
}

export interface FilterProps {
  value: string;
  onChange: (value: string) => void;
  options: FilterOption[];
  placeholder?: string;
}

export interface DateRangeFilter {
  startDate: string;
  endDate: string;
  onStartDateChange: (value: string) => void;
  onEndDateChange: (value: string) => void;
  /** De qué fecha se trata («Fecha de inicio»): titula la sección del modal y la etiqueta del filtro aplicado. Sin esto, «Filtrar por Fecha». */
  label?: string;
  /** Una línea debajo del título, cuando el nombre solo no alcanza. */
  ayuda?: string;
}

export interface SelectFilter {
  value: string;
  onChange: (value: string) => void;
  options: FilterOption[];
  label: string;
  placeholder?: string;
  /**
   * Render alternativo de cada opción (p. ej. un badge de color). Si se pasa, el filtro se muestra como
   * un dropdown propio en vez del <select> nativo, que no permite colorear sus <option>.
   */
  renderOption?: (option: FilterOption) => React.ReactNode;
  /**
   * Se elige en un modal propio (15/11/2026): el campo es un botón que abre la lista de opciones como
   * tarjetas, con buscador, y tocar una la elige y cierra. Para listas largas (tipos de contrato,
   * áreas y turnos) donde el <select> nativo no se lee.
   */
  enModal?: boolean;
}

/**
 * VARIAS opciones a la vez. En el modal se ve como un select; al tocarlo abre otro modal con casillas,
 * y lo elegido queda debajo como badges que se quitan con la ✕. Vacío = sin filtrar (todos).
 */
export interface MultiSelectFilter {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  options: FilterOption[];
  /** Lo que dice el campo cuando no hay nada elegido («Todos los tipos»). */
  placeholder?: string;
  /** Cómo se ve cada opción en el modal de casillas (p. ej. el badge de un estado, con su color). Sin esto, el texto. */
  renderOption?: (opt: FilterOption) => React.ReactNode;
}

export interface SwitchFilter {
  value: boolean;
  onChange: (value: boolean) => void;
  label: string;
}

export interface RadioFilterOption {
  value: string;
  label: string;
}

export interface RadioFilter {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: RadioFilterOption[];
}

interface SearchAndFiltersProps {
  searchTerm: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  filters?: FilterProps[];
  dateFilter?: DateRangeFilter;
  /** Varios rangos de fechas, cada uno con su `label` y su etiqueta de filtro aplicado (11/12/2026, Contratos). */
  dateFilters?: DateRangeFilter[];
  // New filter props for modal
  selectFilters?: SelectFilter[];
  multiSelectFilters?: MultiSelectFilter[];
  switchFilters?: SwitchFilter[];
  radioFilters?: RadioFilter[];

  className?: string;
  extraActions?: React.ReactNode;
  /**
   * Un control propio de la pantalla que va PRIMERO en la fila de los filtros aplicados (el «Período
   * Anual» de Vacaciones): es un filtro más, pero siempre tiene valor, así que no entra en el modal.
   * Con esto la fila se dibuja aunque no haya ningún filtro aplicado.
   */
  antesDeLosFiltros?: React.ReactNode;
}

const FilterSelect: React.FC<FilterProps> = ({ value, onChange, options, placeholder }) => {
  return (
    <div className="relative flex items-center">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="appearance-none w-full px-3 py-2 pe-8 border border-gray-300 dark:border-gray-600 rounded
                   focus:ring-2 focus:ring-primary-500 focus:border-primary-500 dark:bg-gray-700 dark:text-white"
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>

      {/* Ícono fijo, sin rotación */}
      <FontAwesomeIcon icon={faChevronDown} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
    </div>
  );
};

/** Dropdown para filtros cuyas opciones se muestran con un render propio (badges de color). */
const RenderedSelect: React.FC<SelectFilter> = ({ value, onChange, options, placeholder, renderOption }) => {
  const [open, setOpen] = useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const selected = options.find((o) => o.value === value);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded
                   focus:ring-2 focus:ring-primary-500 focus:border-primary-500 dark:bg-gray-700 dark:text-white text-sm text-left"
      >
        {selected ? renderOption?.(selected) : <span className="text-gray-900 dark:text-white">{placeholder || "Todos"}</span>}
        <FontAwesomeIcon icon={faChevronDown} className={`h-3 w-3 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        // Se abre hacia arriba: estos filtros quedan al pie del modal y la lista se cortaba.
        <div className="absolute bottom-full z-50 mb-1 w-full max-h-60 overflow-auto rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-lg py-1">
          <button
            type="button"
            onClick={() => {
              onChange("");
              setOpen(false);
            }}
            className="w-full px-3 py-2 text-left text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
          >
            {placeholder || "Todos"}
          </button>
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                onChange(opt.value);
                setOpen(false);
              }}
              className={`w-full flex items-center px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors ${opt.value === value ? "bg-gray-50 dark:bg-gray-700/40" : ""}`}
            >
              {renderOption?.(opt)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export const SearchAndFilters: React.FC<SearchAndFiltersProps> = ({ searchTerm, onSearchChange, searchPlaceholder = "Buscar...", filters = [], dateFilter, dateFilters = [], selectFilters = [], multiSelectFilters = [], switchFilters = [], radioFilters = [], className = "", extraActions, antesDeLosFiltros }) => {
  const [showFilterModal, setShowFilterModal] = useState(false);
  /** El filtro múltiple que tiene abierto su modal de casillas, y lo que se va marcando hasta «Aplicar». */
  const [eligiendo, setEligiendo] = useState<{ idx: number; marcados: string[]; busqueda?: string } | null>(null);
  /** El filtro de UNA opción (`enModal`) que tiene abierto su modal, con lo que se va buscando. */
  const [eligiendoUno, setEligiendoUno] = useState<{ idx: number; busqueda: string } | null>(null);

  const rangos = dateFilter ? [dateFilter, ...dateFilters] : dateFilters;
  const rangosPuestos = rangos.filter((f) => f.startDate || f.endDate);
  const hasDateFilters = rangosPuestos.length > 0;
  const hasSelectFilters = selectFilters.some((sf) => sf.value !== "");
  const hasSwitchFilters = switchFilters.some((sw) => sw.value);
  const hasRadioFilters = radioFilters.some((rf) => rf.value !== "");
  const hasMultiFilters = multiSelectFilters.some((mf) => mf.values.length > 0);
  const hasActiveFilters = hasDateFilters || hasSelectFilters || hasSwitchFilters || hasRadioFilters || hasMultiFilters;
  const activeFilterCount = [...rangosPuestos.map(() => true), ...selectFilters.map((sf) => sf.value !== ""), ...multiSelectFilters.map((mf) => mf.values.length > 0), ...switchFilters.map((sw) => sw.value), ...radioFilters.map((rf) => rf.value !== "")].filter(Boolean).length;
  const shouldShowBadges = hasDateFilters || hasSelectFilters || hasSwitchFilters || hasMultiFilters || radioFilters.length > 0;
  const etiquetaDe = (mf: MultiSelectFilter, v: string) => mf.options.find((o) => o.value === v)?.label || v;
  /** Quitar UNA opción de un filtro múltiple (la ✕ de su badge), con el mismo aviso que los demás filtros. */
  const quitarDeMulti = (mf: MultiSelectFilter, v: string) => {
    const quedan = mf.values.filter((x) => x !== v);
    mf.onChange(quedan);
    sweetAlert.filtro(`${mf.label}: ${quedan.length === 0 ? mf.placeholder || "Todos" : quedan.map((x) => etiquetaDe(mf, x)).join(", ")}`);
  };

  /*
    Los filtros se aplican SOLOS: cada onChange ya dispara el filtrado de la lista. El problema es que
    con el modal abierto tapando los resultados no se ve el efecto, y era fácil mover tres controles
    sin registrar qué quedó puesto. Cada cambio avisa ahora con un toast que dice el valor elegido.

    Por eso también el botón dice "Cerrar" y no "Aplicar": no había nada que aplicar al tocarlo, y
    nombrarlo así hacía pensar que sin apretarlo el filtro no contaba.
  */
  const conAviso = <T,>(etiqueta: string, onChange: (v: T) => void, describir: (v: T) => string) => (v: T) => {
    onChange(v);
    sweetAlert.filtro(`${etiqueta}: ${describir(v)}`);
  };

  const selectFiltersUI = selectFilters.map((sf) => ({
    ...sf,
    onChange: conAviso(sf.label, sf.onChange, (v: string) => (v ? sf.options.find((o) => o.value === v)?.label || v : sf.placeholder || "Todos")),
  }));
  const switchFiltersUI = switchFilters.map((sw) => ({
    ...sw,
    onChange: conAviso(sw.label, sw.onChange, (v: boolean) => (v ? "activado" : "desactivado")),
  }));
  const radioFiltersUI = radioFilters.map((rf) => ({
    ...rf,
    onChange: conAviso(rf.label, rf.onChange, (v: string) => rf.options.find((o) => o.value === v)?.label || "Todos"),
  }));

  const handleApply = () => {
    setShowFilterModal(false);
  };

  const quitarRango = (f: DateRangeFilter) => {
    f.onStartDateChange("");
    f.onEndDateChange("");
  };

  const handleClearAll = () => {
    rangos.forEach(quitarRango);
    selectFilters.forEach((sf) => sf.onChange(""));
    multiSelectFilters.forEach((mf) => mf.onChange([]));
    switchFilters.forEach((sw) => sw.onChange(false));
    radioFilters.forEach((rf) => rf.onChange(""));
    // Un solo aviso: usa los onChange originales justamente para no disparar uno por filtro.
    sweetAlert.filtro("Filtros limpiados", "info");
    setShowFilterModal(false);
  };

  const textoDelRango = (f: DateRangeFilter) => {
    const dia = (v: string) => fechaDeCalendario(v)?.toLocaleDateString();
    const texto = [f.startDate && `desde ${dia(f.startDate)}`, f.endDate && `hasta ${dia(f.endDate)}`].filter(Boolean).join(" ");
    return f.label ? `${f.label}: ${texto}` : texto.charAt(0).toUpperCase() + texto.slice(1);
  };

  // Check if filter modal should be shown (date filter OR new filters exist)
  const showFilterButton = rangos.length > 0 || selectFilters.length > 0 || multiSelectFilters.length > 0 || switchFilters.length > 0 || radioFilters.length > 0;

  return (
    <>
      <div className="space-y-3">
        <div className={`flex gap-4 w-auto ${className}`}>
          {/* Search */}
          <div className="flex-1 relative">
            <FontAwesomeIcon icon={faMagnifyingGlass} className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
            <input
              type="text"
              placeholder={searchPlaceholder}
              value={searchTerm}
              onChange={(e) => onSearchChange(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-300 dark:border-gray-600 rounded
                         focus:ring-2 focus:ring-primary-500 focus:border-primary-500 dark:bg-gray-700 dark:text-white"
            />
          </div>
          <div className="flex gap-3">
            {/* Inline Filters */}
            {filters.map((filter, idx) => (
              <FilterSelect key={idx} value={filter.value} onChange={filter.onChange} options={filter.options} placeholder={filter.placeholder} />
            ))}

            {/* Filter Modal Button */}
            {showFilterButton && (
              <button
                onClick={() => setShowFilterModal(true)}
                className={`relative inline-flex items-center gap-2 
                   px-3 py-2 border rounded 
                   transition-all duration-200
                   w-auto
                   ${hasActiveFilters ? "bg-primary-50 dark:bg-primary-900/20 border-primary-500 dark:border-primary-600 text-primary-700 dark:text-primary-300" : "border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300"}`}
                title="Filtros avanzados"
              >
                <FontAwesomeIcon icon={faFilter} className="h-4 w-4" />
                {activeFilterCount > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] flex items-center justify-center text-[10px] font-bold bg-primary-500 text-white rounded-full">{activeFilterCount}</span>}
              </button>
            )}
            {extraActions && <div className="flex items-center ml-2 pl-2 border-l border-gray-200 dark:border-gray-700">{extraActions}</div>}
          </div>
        </div>

        {/* Active Filter Badges */}
        {(shouldShowBadges || !!antesDeLosFiltros) && (
          <div className="flex flex-wrap items-center gap-2">
            {antesDeLosFiltros}
            {rangosPuestos.map((f, idx) => (
              <span
                key={`fecha-${f.label || idx}`}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded text-sm font-medium
                             bg-primary-100 dark:bg-primary-900/30 text-primary-800 dark:text-primary-200
                             border border-primary-300 dark:border-primary-700"
              >
                {textoDelRango(f)}
                <button onClick={() => quitarRango(f)} className="p-0.5 rounded hover:bg-primary-200 dark:hover:bg-primary-800/50 transition-colors" title={f.label ? `Quitar filtro de ${f.label}` : "Quitar filtro de fecha"}>
                  <FontAwesomeIcon icon={faXmark} className="h-3 w-3" />
                </button>
              </span>
            ))}
            {selectFiltersUI
              .filter((sf) => sf.value !== "")
              .map((sf, idx) => (
                <span
                  key={`select-${idx}`}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded text-sm font-medium
                               bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-200
                               border border-blue-300 dark:border-blue-700"
                >
                  {sf.label}:{" "}
                  {sf.renderOption ? sf.renderOption(sf.options.find((o) => o.value === sf.value) || { value: sf.value, label: sf.value }) : sf.options.find((o) => o.value === sf.value)?.label || sf.value}
                  <button onClick={() => sf.onChange("")} className="p-0.5 rounded hover:bg-blue-200 dark:hover:bg-blue-800/50 transition-colors" title={`Quitar filtro de ${sf.label}`}>
                    <FontAwesomeIcon icon={faXmark} className="h-3 w-3" />
                  </button>
                </span>
              ))}
            {multiSelectFilters.flatMap((mf, idx) =>
              mf.values.map((v) => (
                <span
                  key={`multi-${idx}-${v}`}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded text-sm font-medium
                               bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-200
                               border border-blue-300 dark:border-blue-700"
                >
                  {mf.label}: {etiquetaDe(mf, v)}
                  <button onClick={() => quitarDeMulti(mf, v)} className="p-0.5 rounded hover:bg-blue-200 dark:hover:bg-blue-800/50 transition-colors" title={`Quitar ${etiquetaDe(mf, v)}`}>
                    <FontAwesomeIcon icon={faXmark} className="h-3 w-3" />
                  </button>
                </span>
              )),
            )}
            {switchFiltersUI
              .filter((sw) => sw.value)
              .map((sw, idx) => (
                <span
                  key={`switch-${idx}`}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded text-sm font-medium
                               bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-200
                               border border-green-300 dark:border-green-700"
                >
                  {sw.label}
                  <button onClick={() => sw.onChange(false)} className="p-0.5 rounded hover:bg-green-200 dark:hover:bg-green-800/50 transition-colors" title={`Quitar filtro ${sw.label}`}>
                    <FontAwesomeIcon icon={faXmark} className="h-3 w-3" />
                  </button>
                </span>
              ))}
            {radioFiltersUI.map((rf, idx) => {
              const isDefault = rf.value === "";
              const isActive = rf.value === "active";
              const isInactive = rf.value === "inactive";
              
              return (
                <span
                  key={`radio-${idx}`}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded text-sm font-medium border ${
                    isActive
                      ? "bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-200 border-green-300 dark:border-green-700"
                      : isInactive
                        ? "bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-200 border-red-300 dark:border-red-700"
                        : "bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-200 border-blue-300 dark:border-blue-700"
                  }`}
                >
                  {rf.label}: {rf.options.find((o) => o.value === rf.value)?.label || rf.value || "Todos"}
                  {!isDefault && (
                    <button
                      onClick={() => rf.onChange("")}
                      className={`p-0.5 rounded transition-colors ${
                        isActive
                          ? "hover:bg-green-200 dark:hover:bg-green-800/50"
                          : isInactive
                            ? "hover:bg-red-200 dark:hover:bg-red-800/50"
                            : "hover:bg-blue-200 dark:hover:bg-blue-800/50"
                      }`}
                      title={`Quitar filtro de ${rf.label}`}
                    >
                      <FontAwesomeIcon icon={faXmark} className="h-3 w-3" />
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Filter Modal */}
      {showFilterButton && (
        <Modal
          isOpen={showFilterModal}
          onClose={() => setShowFilterModal(false)}
          title="Filtros Avanzados"
          subtitle="Configura los filtros para refinar los resultados"
          size={rangos.length > 1 ? "lg" : "sm"}
          footer={
            <>
              <button onClick={handleClearAll} className="btn-secondary">
                Limpiar Todo
              </button>
              <button onClick={handleApply} className="btn-primary">
                Cerrar
              </button>
            </>
          }
        >
          <div className="space-y-4">
            {/* Radio Filters Section (Top) */}
            {radioFilters.length > 0 && (
              <div className="space-y-4 pb-4 border-b border-gray-200 dark:border-gray-700">
                {radioFiltersUI.map((rf, idx) => (
                  <div key={`modal-radio-${idx}`} className="space-y-2">
                    <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300">{rf.label}</h4>
                    {rf.options.map((opt, optIdx) => (
                      <label key={optIdx} className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-750 transition-colors">
                        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{opt.label}</span>
                        <div
                          className={`relative w-11 h-6 rounded-full transition-colors ${rf.value === opt.value ? "bg-blue-500" : "bg-gray-300 dark:bg-gray-600"}`}
                          onClick={(e) => {
                            e.preventDefault();
                            rf.onChange(opt.value);
                          }}
                        >
                          <div className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${rf.value === opt.value ? "translate-x-5" : "translate-x-0"}`} />
                        </div>
                      </label>
                    ))}
                  </div>
                ))}
              </div>
            )}

            {/* Date Filter Section */}
            {rangos.length > 0 && (
              <div className={`pb-4 border-b border-gray-200 dark:border-gray-700 ${rangos.length > 1 ? "grid sm:grid-cols-2 gap-x-6 gap-y-5 items-end" : ""}`}>
                {rangos.map((f, idx) => (
                  <div key={f.label || idx} className="space-y-3">
                    <div>
                      <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300">{f.label || "Filtrar por Fecha"}</h4>
                      {f.ayuda && <p className="text-xs text-gray-500 dark:text-gray-400">{f.ayuda}</p>}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">Desde</label>
                        <input
                          type="date"
                          aria-label={`${f.label || "Fecha"}: desde`}
                          value={f.startDate}
                          onChange={(e) => f.onStartDateChange(e.target.value)}
                          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded
                                     focus:ring-2 focus:ring-primary-500 focus:border-primary-500 dark:bg-gray-700 dark:text-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">Hasta</label>
                        <input
                          type="date"
                          aria-label={`${f.label || "Fecha"}: hasta`}
                          value={f.endDate}
                          onChange={(e) => f.onEndDateChange(e.target.value)}
                          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded
                                     focus:ring-2 focus:ring-primary-500 focus:border-primary-500 dark:bg-gray-700 dark:text-white text-sm"
                        />
                      </div>
                    </div>
                    {f.startDate && f.endDate && f.startDate > f.endDate && <p className="text-xs text-red-600 dark:text-red-400">«Desde» es posterior a «Hasta»: así no aparece nada.</p>}
                  </div>
                ))}
              </div>
            )}

            {/* Select Filters Section */}
            {selectFilters.length > 0 && (
              <div className={`space-y-3 ${multiSelectFilters.length > 0 ? "" : "pb-4 border-b border-gray-200 dark:border-gray-700"}`}>
                <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Filtros por Categoría</h4>
                {selectFiltersUI.map((sf, idx) => (
                  <div key={idx}>
                    <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">{sf.label}</label>
                    {sf.enModal ? (
                      <button
                        type="button"
                        onClick={() => setEligiendoUno({ idx, busqueda: "" })}
                        className="relative w-full px-3 py-2 pr-8 text-left border border-gray-300 dark:border-gray-600 rounded focus:ring-2 focus:ring-primary-500 focus:border-primary-500 dark:bg-gray-700 dark:text-white text-sm"
                      >
                        {(() => {
                          const elegida = sf.options.find((o) => o.value === sf.value);
                          return elegida ? (sf.renderOption ? sf.renderOption(elegida) : elegida.label) : sf.placeholder || "Todos";
                        })()}
                        <FontAwesomeIcon icon={faChevronDown} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                      </button>
                    ) : sf.renderOption ? (
                      <RenderedSelect {...sf} />
                    ) : (
                    <div className="relative">
                      <select
                        value={sf.value}
                        onChange={(e) => sf.onChange(e.target.value)}
                        className="appearance-none w-full px-3 py-2 pr-8 border border-gray-300 dark:border-gray-600 rounded
                                   focus:ring-2 focus:ring-primary-500 focus:border-primary-500 dark:bg-gray-700 dark:text-white text-sm"
                      >
                        <option value="">{sf.placeholder || `Todos los ${sf.label}`}</option>
                        {sf.options.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <FontAwesomeIcon icon={faChevronDown} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Multi-select: un campo como select que abre un modal de casillas; lo elegido, como badges. */}
            {multiSelectFilters.length > 0 && (
              <div className="space-y-3 pb-4 border-b border-gray-200 dark:border-gray-700">
                {selectFilters.length === 0 && <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Filtros por Categoría</h4>}
                {multiSelectFilters.map((mf, idx) => (
                  <div key={`multi-${idx}`}>
                    <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">{mf.label}</label>
                    <button
                      type="button"
                      onClick={() => setEligiendo({ idx, marcados: mf.values })}
                      className="relative w-full px-3 py-2 pr-8 text-left border border-gray-300 dark:border-gray-600 rounded focus:ring-2 focus:ring-primary-500 focus:border-primary-500 dark:bg-gray-700 dark:text-white text-sm"
                    >
                      {mf.values.length === 0 ? mf.placeholder || "Todos" : mf.values.length === 1 ? etiquetaDe(mf, mf.values[0]) : `${mf.values.length} elegidos`}
                      <FontAwesomeIcon icon={faChevronDown} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    </button>
                    {mf.values.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {mf.values.map((v) => (
                          <span key={v} className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-200 border border-blue-300 dark:border-blue-700">
                            {etiquetaDe(mf, v)}
                            <button type="button" onClick={() => quitarDeMulti(mf, v)} className="p-0.5 rounded hover:bg-blue-200 dark:hover:bg-blue-800/50 transition-colors" title={`Quitar ${etiquetaDe(mf, v)}`}>
                              <FontAwesomeIcon icon={faXmark} className="h-2.5 w-2.5" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Switch Filters Section */}
            {switchFilters.length > 0 && (
              <div className="space-y-3">
                <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Opciones</h4>
                {switchFiltersUI.map((sw, idx) => (
                  <label key={idx} className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-750 transition-colors">
                    <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{sw.label}</span>
                    <div
                      className={`relative w-11 h-6 rounded-full transition-colors ${sw.value ? "bg-blue-500" : "bg-gray-300 dark:bg-gray-600"}`}
                      onClick={(e) => {
                        e.preventDefault();
                        sw.onChange(!sw.value);
                      }}
                    >
                      <div className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${sw.value ? "translate-x-5" : "translate-x-0"}`} />
                    </div>
                  </label>
                ))}
              </div>
            )}

            {/* Active filters summary */}
            {activeFilterCount > 0 && (
              <div className="p-3 bg-blue-50 dark:bg-blue-900/20 rounded border border-blue-200 dark:border-blue-800">
                <p className="text-sm text-blue-700 dark:text-blue-300">
                  <strong>{activeFilterCount}</strong> filtro{activeFilterCount > 1 ? "s" : ""} activo{activeFilterCount > 1 ? "s" : ""}
                </p>
              </div>
            )}
          </div>
        </Modal>
      )}
      {/*
        EL MODAL DE CASILLAS DE UN FILTRO MÚLTIPLE, ARRIBA DEL DE FILTROS. Con el mismo gesto que
        «Rol/es Empresa» de la ficha de usuario (25/10/2026): lo elegido arriba como badges, un buscador,
        la grilla de casillas en tres columnas, y «Limpiar» / «Listo». Era una lista vertical sin
        buscador, y con decenas de proyectos no se encontraba nada.
      */}
      {/*
        EL MODAL DE UN FILTRO DE UNA OPCIÓN (`enModal`), ARRIBA DEL DE FILTROS: la primera tarjeta es
        «Todos» (sin filtrar), la elegida queda marcada, y tocar cualquiera la aplica y cierra.
      */}
      {eligiendoUno && selectFiltersUI[eligiendoUno.idx] && (() => {
        const sf = selectFiltersUI[eligiendoUno.idx];
        const busqueda = eligiendoUno.busqueda;
        const todas: FilterOption[] = [{ value: "", label: sf.placeholder || "Todos" }, ...sf.options];
        const visibles = todas.filter((o) => !busqueda || o.value === "" || fuzzyMatch(o.label, busqueda));
        const elegir = (v: string) => {
          if (v !== sf.value) sf.onChange(v);
          setEligiendoUno(null);
        };
        return (
          <Modal isOpen zIndex={70} onClose={() => setEligiendoUno(null)} title={sf.label} subtitle="Tocá una opción para filtrar" size="lg">
            {/* Alto fijo sólo con listas largas (el buscador encoge la lista y «mover» el modal molesta); con pocas, lo justo. */}
            <div className={`flex flex-col ${sf.options.length > 8 ? "h-[60vh]" : ""}`}>
              {sf.options.length > 8 && (
                <div className="relative mb-3 shrink-0">
                  <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                    <FontAwesomeIcon icon={faMagnifyingGlass} className="h-3.5 w-3.5 text-gray-400" />
                  </div>
                  <input type="text" autoFocus value={busqueda} onChange={(e) => setEligiendoUno({ ...eligiendoUno, busqueda: e.target.value })} placeholder={`Buscar ${sf.label.toLowerCase()}...`} className="input-field pl-9 pr-8" />
                  {busqueda && (
                    <button type="button" onClick={() => setEligiendoUno({ ...eligiendoUno, busqueda: "" })} className="absolute inset-y-0 right-0 flex items-center pr-3 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
                      <FontAwesomeIcon icon={faXmark} className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}
              <div className="grid flex-1 grid-cols-1 content-start gap-2 overflow-y-auto pr-1 sm:grid-cols-2 md:grid-cols-3">
                {visibles.map((o) => {
                  const elegida = o.value === sf.value;
                  return (
                    <button
                      key={o.value || "__todos__"}
                      type="button"
                      onClick={() => elegir(o.value)}
                      title={o.label}
                      className={`flex items-center gap-3 rounded-lg border p-2.5 text-left transition-all ${elegida ? "border-blue-200 bg-blue-50 ring-2 ring-blue-500/20 dark:border-blue-800 dark:bg-blue-900/20" : "border-gray-100 bg-white hover:border-gray-300 dark:border-gray-700 dark:bg-gray-800"}`}
                    >
                      <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${elegida ? "border-blue-500" : "border-gray-300 dark:border-gray-600"}`}>{elegida && <span className="h-2 w-2 rounded-full bg-blue-500" />}</span>
                      {o.value && sf.renderOption ? <span className="min-w-0 truncate">{sf.renderOption(o)}</span> : <span className={`truncate text-xs ${o.value ? "font-medium text-gray-700 dark:text-gray-300" : "font-bold text-gray-900 dark:text-white"}`}>{o.label}</span>}
                    </button>
                  );
                })}
                {visibles.length <= 1 && busqueda && <div className="col-span-full py-8 text-center text-xs italic text-gray-500">No hay coincidencias con «{busqueda}»</div>}
              </div>
            </div>
          </Modal>
        );
      })()}
      {eligiendo && multiSelectFilters[eligiendo.idx] && (() => {
        const mf = multiSelectFilters[eligiendo.idx];
        const busqueda = eligiendo.busqueda || "";
        const visibles = mf.options.filter((o) => fuzzyMatch(o.label, busqueda));
        const alternar = (v: string) => setEligiendo({ ...eligiendo, marcados: eligiendo.marcados.includes(v) ? eligiendo.marcados.filter((x) => x !== v) : [...eligiendo.marcados, v] });
        const aplicar = () => {
          mf.onChange(eligiendo.marcados);
          sweetAlert.filtro(`${mf.label}: ${eligiendo.marcados.length === 0 ? mf.placeholder || "Todos" : eligiendo.marcados.map((x) => etiquetaDe(mf, x)).join(", ")}`);
          setEligiendo(null);
        };
        return (
          <Modal
            isOpen
            zIndex={70}
            onClose={() => setEligiendo(null)}
            title={mf.label}
            subtitle={`${eligiendo.marcados.length} seleccionado(s) · sin ninguno, se ven todos`}
            size="lg"
            footer={
              <>
                <button type="button" onClick={() => setEligiendo({ ...eligiendo, marcados: [] })} className="btn-secondary" disabled={eligiendo.marcados.length === 0}>
                  Limpiar
                </button>
                <button type="button" onClick={aplicar} className="btn-primary">
                  Listo
                </button>
              </>
            }
          >
            {/* Alto fijo: con la altura atada al contenido, filtrar encogía el modal y «Listo» se movía. */}
            <div className="flex h-[60vh] flex-col">
              {eligiendo.marcados.length > 0 && (
                <div className="mb-3 flex shrink-0 flex-wrap gap-1.5">
                  {eligiendo.marcados.map((v) => (
                    <span key={v} className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 py-1 pl-2.5 pr-1.5 text-[11px] font-semibold text-blue-700 dark:border-blue-800 dark:bg-blue-900/30 dark:text-blue-300">
                      {mf.renderOption ? mf.renderOption(mf.options.find((o) => o.value === v) || { value: v, label: etiquetaDe(mf, v) }) : etiquetaDe(mf, v)}
                      <button type="button" onClick={() => alternar(v)} title={`Quitar ${etiquetaDe(mf, v)}`} className="rounded-full p-0.5 hover:bg-blue-200 dark:hover:bg-blue-800/60">
                        <FontAwesomeIcon icon={faXmark} className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="relative mb-3 shrink-0">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                  <FontAwesomeIcon icon={faMagnifyingGlass} className="h-3.5 w-3.5 text-gray-400" />
                </div>
                <input type="text" autoFocus value={busqueda} onChange={(e) => setEligiendo({ ...eligiendo, busqueda: e.target.value })} placeholder={`Buscar ${mf.label.toLowerCase()}...`} className="input-field pl-9 pr-8" />
                {busqueda && (
                  <button type="button" onClick={() => setEligiendo({ ...eligiendo, busqueda: "" })} className="absolute inset-y-0 right-0 flex items-center pr-3 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
                    <FontAwesomeIcon icon={faXmark} className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <div className="grid flex-1 grid-cols-1 content-start gap-2 overflow-y-auto pr-1 sm:grid-cols-2 md:grid-cols-3">
                {visibles.map((o) => {
                  const marcado = eligiendo.marcados.includes(o.value);
                  return (
                    <label key={o.value} title={o.label} className={`flex cursor-pointer items-center gap-3 rounded-lg border p-2.5 transition-all ${marcado ? "border-blue-200 bg-blue-50 ring-2 ring-blue-500/20 dark:border-blue-800 dark:bg-blue-900/20" : "border-gray-100 bg-white hover:border-gray-300 dark:border-gray-700 dark:bg-gray-800"}`}>
                      <input type="checkbox" checked={marcado} onChange={() => alternar(o.value)} className="h-4 w-4 shrink-0 rounded text-blue-500 focus:ring-blue-500" />
                      {mf.renderOption ? <span className="min-w-0 truncate">{mf.renderOption(o)}</span> : <span className="truncate text-xs font-medium text-gray-700 dark:text-gray-300">{o.label}</span>}
                    </label>
                  );
                })}
                {visibles.length === 0 && <div className="col-span-full py-8 text-center text-xs italic text-gray-500">{busqueda ? `No hay coincidencias con «${busqueda}»` : "No hay opciones."}</div>}
              </div>
            </div>
          </Modal>
        );
      })()}
    </>
  );
};
