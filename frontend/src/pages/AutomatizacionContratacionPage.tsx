import React from "react";
import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowRight, faBolt } from "@fortawesome/free-solid-svg-icons";
import { PageLayout } from "../components/ui/PageLayout";
import { AutomatizacionCard } from "../components/contratos/AutomatizacionCard";
import type { ClaveAutomatizacion } from "../api/firmaDigital";
import { RUTA_CONTRATACION } from "../config/bandejasContratacion";

/*
  CONFIGURACIÓN › AUTOMATIZACIONES › UNA AUTOMATIZACIÓN DE CONTRATACIÓN (28/11/2026, pedido del usuario): la misma
  tarjeta que está arriba de su bandeja (prender o apagar, cada cuánto, «Correr ahora», la última corrida) y, debajo,
  qué hace con detalle. Desde la bandeja se llega con el botón «Configuración», como en «Para Firmar». La regla vive
  en el server (`services/automatizacionesContratacion/`); el texto de acá la cuenta.
*/

const DETALLE: Record<ClaveAutomatizacion, { titulo: string; subtitulo: string; bandeja: { ruta: string; nombre: string }; que: string[]; queda: string[]; despues: React.ReactNode }> = {
  generacionDocumentos: {
    titulo: "Automatizaciones | Generación y envío de documentos",
    subtitulo: "Lo que hace «Generar todo y enviar a firmar» en Generar Documentos, sin que nadie lo apriete",
    bandeja: { ruta: `${RUTA_CONTRATACION}/generar-documentos`, nombre: "Generar Documentos (paso 3)" },
    que: [
      "Cada tanto (la frecuencia de arriba) mira los contratos que están en «Envío de documentación» y todavía no se mandaron a firmar: los que llegan solos cuando ARCA confirma el alta temprana o cuando se valida la constancia de CUIT.",
      "A cada uno le genera lo que le falte —el contrato y/o los releases— con la misma regla y los mismos servicios que los botones de la bandeja.",
      "Con todo generado, lo manda a «Para Firmar».",
      "Va de a uno: cada PDF lo arma el servidor y el reloj no tiene apuro.",
    ],
    queda: [
      "Lo que necesita una decisión de una persona no se toca y queda en la bandeja: el proyecto tiene varias empresas y la fila no eligió, un contrato custom sin texto, una plantilla vacía. La tarjeta lo lista como «para resolver a mano».",
      "Lo que falla al generar o al enviar queda en la bandeja con su motivo y se reintenta en la corrida siguiente.",
    ],
    despues: (
      <>
        Lo que llega a «Para Firmar» lo envía a Dropbox Sign otra automatización, la del envío a la firma, que se configura en{" "}
        <Link to="/dropbox-sign?tab=envio" className="font-semibold text-blue-600 hover:underline dark:text-blue-400">
          DropboxSign › Envío
        </Link>
        .
      </>
    ),
  },
  validacionCuit: {
    titulo: "Automatizaciones | Validación del CUIT en ARCA",
    subtitulo: "Lo que hace «Validar Masivo» en Trámite impositivo › Constancia de CUIT, sin que nadie lo apriete",
    bandeja: { ruta: `${RUTA_CONTRATACION}/tramite-impositivo`, nombre: "Trámite impositivo (paso 2)" },
    que: [
      "Cada tanto (la frecuencia de arriba) mira los contratos de Constancia de CUIT que todavía no se validaron.",
      "Consulta el CUIT al padrón de ARCA: si da activo, archiva el comprobante y el contrato pasa a Generar Documentos (o a Contratos, si su tipo no firma nada).",
      "Los que ya estaban activos y archivados pero quedaron en la bandeja, los avanza.",
      "Los inactivos o desconocidos se vuelven a consultar una vez por día: ARCA no cambia de un minuto al otro.",
    ],
    queda: ["Los que no tienen un CUIT válido o no tienen empleadora (sin ella el comprobante no se puede archivar) quedan en la bandeja para una persona, y la tarjeta los lista."],
    despues: <>Lo que pasa a Generar Documentos lo puede generar y mandar a firmar la automatización de «Generación y envío de documentos».</>,
  },
};

export const AutomatizacionContratacionPage: React.FC<{ clave: ClaveAutomatizacion }> = ({ clave }) => {
  const d = DETALLE[clave];
  return (
    <PageLayout title={d.titulo} subtitle={d.subtitulo} faIcon={{ icon: faBolt }}>
      <div className="space-y-4">
        <AutomatizacionCard clave={clave} enConfiguracion />
        <section className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-700 dark:border-gray-700 dark:bg-gray-800/60 dark:text-gray-300 space-y-3">
          <h2 className="text-sm font-bold text-gray-900 dark:text-white">Qué hace</h2>
          <ul className="list-disc space-y-1 pl-5">
            {d.que.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <h2 className="text-sm font-bold text-gray-900 dark:text-white">Qué deja para una persona</h2>
          <ul className="list-disc space-y-1 pl-5">
            {d.queda.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <h2 className="text-sm font-bold text-gray-900 dark:text-white">Y después</h2>
          <p>{d.despues}</p>
          <p className="text-xs text-gray-500 dark:text-gray-400">Viene apagada. Prenderla, apagarla o cambiar la frecuencia es de administrador; quien no lo es la ve igual. «Correr ahora» hace una corrida en el momento, con las mismas reglas.</p>
          <Link to={d.bandeja.ruta} className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:underline dark:text-blue-400">
            Ir a la bandeja: {d.bandeja.nombre} <FontAwesomeIcon icon={faArrowRight} className="h-3 w-3" />
          </Link>
        </section>
      </div>
    </PageLayout>
  );
};
