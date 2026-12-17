import React, { useState } from "react";
import { faStar } from "@fortawesome/free-solid-svg-icons";
import { PageLayout } from "../components/ui/PageLayout";
import { ConfigEstrellas } from "../components/calificaciones/ConfigEstrellas";
import { getHelp, hasHelp } from "../data/help/helpContent";

const HELP_KEY = "calificacionesConfig" as const;

/** Configuración › Calificaciones: qué hace cada estrella al calificar (ver `compartido/reglasEstrellas.ts`). */
export const CalificacionesConfigPage: React.FC = () => {
  const [showInfo, setShowInfo] = useState(false);
  const helpEntry = getHelp(HELP_KEY);
  return (
    <PageLayout
      title="Calificaciones"
      subtitle="Qué hace cada estrella cuando se califica a una persona"
      faIcon={{ icon: faStar }}
      shouldShowInfo={hasHelp(HELP_KEY)}
      infoModal={{ isOpen: showInfo, onOpen: () => setShowInfo(true), onClose: () => setShowInfo(false), title: helpEntry.title, size: helpEntry.size, content: helpEntry.content }}
    >
      <ConfigEstrellas />
    </PageLayout>
  );
};
