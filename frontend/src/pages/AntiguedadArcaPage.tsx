import { useCallback, useState } from "react";
import { faHourglassHalf } from "@fortawesome/free-solid-svg-icons";
import { PageLayout } from "../components/ui/PageLayout";
import { AntiguedadArcaTab } from "../components/arca/AntiguedadArcaTab";
import { PestanasContratos } from "../components/contratos/PestanasContratos";

/*
  ANTIGÜEDAD ARCA COMO PESTAÑA DE «CONTRATOS» (06/12/2026, pedido del usuario: en Documentos «quedaba muy colgada»).
  Es la misma pantalla de antes (`AntiguedadArcaTab`: la tabla por persona y la sincronización con ARCA), con su ruta.
*/
export function AntiguedadArcaPage() {
  const [total, setTotal] = useState<number | undefined>(undefined);
  const alContar = useCallback((n: number | undefined) => setTotal(n), []);
  return (
    <PageLayout
      title="Contratos | Antigüedad"
      subtitle="La antigüedad de cada persona según las relaciones laborales que ARCA tiene registradas, sincronizadas todos los días."
      faIcon={{ icon: faHourglassHalf }}
      itemCount={total}
      pestanas={<PestanasContratos />}
    >
      <AntiguedadArcaTab onCountChange={alContar} />
    </PageLayout>
  );
}

export default AntiguedadArcaPage;
