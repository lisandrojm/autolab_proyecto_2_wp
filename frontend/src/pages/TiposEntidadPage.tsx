import React, { useCallback, useEffect, useState } from "react";
import { faTags } from "@fortawesome/free-solid-svg-icons";
import { PageLayout } from "../components/ui/PageLayout";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { createSimpleCatalogApi } from "../api/simpleCatalog";
import { TiposEntidadFinancieraTab } from "../components/bancos/TiposEntidadFinancieraTab";
import type { SimpleCatalogItem } from "../api/simpleCatalog";

const bancosApi = createSimpleCatalogApi("/bancos");

/**
 * TIPOS DE ENTIDAD, ÍTEM PROPIO DEL MENÚ (14/12/2026, pedido del usuario: «debe ser un ítem del navbar llamado
 * "Tipos de entidad", no un tab»). Antes era una pestaña de Entidades Financieras. Las entidades se leen sólo para
 * contar cuántas usa cada tipo (no se elimina un tipo en uso).
 */
export const TiposEntidadPage: React.FC = () => {
  const [entidades, setEntidades] = useState<SimpleCatalogItem[] | null>(null);
  const cargar = useCallback(() => {
    bancosApi
      .list()
      .then((r: any) => setEntidades(Array.isArray(r) ? r : r?.items || r?.data || []))
      .catch(() => setEntidades([]));
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);
  return (
    <PageLayout title="Tipos de entidad" faIcon={{ icon: faTags }}>
      {entidades === null ? <LoadingSpinner message="Cargando datos..." /> : <TiposEntidadFinancieraTab entidades={entidades} onCambio={cargar} />}
    </PageLayout>
  );
};

export default TiposEntidadPage;
