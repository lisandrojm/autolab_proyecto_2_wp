import React from "react";
import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowRight } from "@fortawesome/free-solid-svg-icons";
import { pasoDeFlujo, pasosDeFlujo, siguientePaso, type ClavePasoFlujo, type EntidadFlujo } from "../../config/flujoFirma";
import { usePuedeAbrir } from "../../hooks/usePuedeAbrir";

const CHIP = "inline-flex items-center px-2.5 py-1 rounded text-xs font-medium border whitespace-nowrap bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-200 border-blue-300 dark:border-blue-700";

/** Al lado del título, como `contratos/PasoDelFlujo`: en qué paso del flujo de vacaciones / pedidos se está y el link al que sigue. */
export const PasoDelFlujoFirma: React.FC<{ entidad: EntidadFlujo; clave: ClavePasoFlujo }> = ({ entidad, clave }) => {
  const puedeAbrir = usePuedeAbrir();
  const paso = pasoDeFlujo(entidad, clave);
  const siguiente = siguientePaso(entidad, clave);
  return (
    <span className="flex items-center gap-1.5 flex-wrap min-w-0 ml-1">
      <span className={CHIP} title={paso.descripcion}>
        Paso {paso.numero} de {pasosDeFlujo(entidad).length}
      </span>
      {siguiente && puedeAbrir(siguiente.ruta) && (
        <Link to={siguiente.ruta} title={siguiente.descripcion} className="ml-2 inline-flex items-center gap-1 text-xs text-gray-500 hover:text-blue-600 dark:text-gray-400 dark:hover:text-blue-400 hover:underline whitespace-nowrap">
          Siguiente paso: {siguiente.numero} · {siguiente.label}
          <FontAwesomeIcon icon={faArrowRight} className="h-2.5 w-2.5" />
        </Link>
      )}
    </span>
  );
};

export default PasoDelFlujoFirma;
