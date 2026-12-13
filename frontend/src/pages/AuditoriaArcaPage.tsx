import { useCallback, useState } from "react";
import { faTriangleExclamation } from "@fortawesome/free-solid-svg-icons";
import { PageLayout } from "../components/ui/PageLayout";
import { AuditoriaArcaTab } from "../components/arca/AuditoriaArcaTab";
import { PestanasContratos } from "../components/contratos/PestanasContratos";
import { tituloDeContratos } from "../config/bandejasContratacion";

/*
  AUDITORÍA ARCA COMO PESTAÑA DE «CONTRATOS» (06/12/2026, pedido del usuario: estaba en Documentos). Es la misma pantalla
  de antes (`AuditoriaArcaTab`: lo que no encaja entre WeProdu y ARCA y lo tiene que mirar una persona), con su ruta.
*/
export function AuditoriaArcaPage() {
  const [total, setTotal] = useState<number | undefined>(undefined);
  const alContar = useCallback((n: number | undefined) => setTotal(n), []);
  return (
    <PageLayout
      title={tituloDeContratos("Auditoría ARCA")}
      subtitle="Lo que no encaja entre WeProdu y ARCA: bajas que faltan en ARCA, casos para revisar, altas con fecha distinta y discrepancias con FRAME."
      faIcon={{ icon: faTriangleExclamation }}
      itemCount={total}
      pestanas={<PestanasContratos />}
    >
      <AuditoriaArcaTab onCountChange={alContar} />
    </PageLayout>
  );
}

export default AuditoriaArcaPage;
