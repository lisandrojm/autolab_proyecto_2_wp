import React from "react";
import { faStar } from "@fortawesome/free-solid-svg-icons";
import { PageLayout } from "../components/ui/PageLayout";
import { ConfigEstrellas } from "../components/calificaciones/ConfigEstrellas";

/** Configuración › Calificaciones: qué hace cada estrella al calificar (ver `compartido/reglasEstrellas.ts`). */
export const CalificacionesConfigPage: React.FC = () => (
  <PageLayout title="Calificaciones" subtitle="Qué hace cada estrella cuando se califica a una persona" faIcon={{ icon: faStar }}>
    <ConfigEstrellas />
  </PageLayout>
);
