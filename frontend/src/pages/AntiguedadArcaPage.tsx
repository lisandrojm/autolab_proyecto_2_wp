import { useCallback, useState } from "react";
import { faUsersGear } from "@fortawesome/free-solid-svg-icons";
import { PageLayout } from "../components/ui/PageLayout";
import { AntiguedadArcaTab } from "../components/arca/AntiguedadArcaTab";
import { PestanasContratos } from "../components/contratos/PestanasContratos";
import { tituloDeContratos } from "../config/bandejasContratacion";

/*
  ANTIGÜEDAD ARCA COMO PESTAÑA DE «CONTRATOS» (06/12/2026, pedido del usuario: en Documentos «quedaba muy colgada»).
  Es la misma pantalla de antes (`AntiguedadArcaTab`: la tabla por persona y la sincronización con ARCA), con su ruta.
  Desde el 06/12/2026 se llama «Gestión colaboradores» (pedido del usuario: es más que la antigüedad; ahí se decide
  Sigue / No sigue y el próximo contrato). La ruta sigue siendo la de antes, para no romper links.
*/
export function AntiguedadArcaPage() {
  const [total, setTotal] = useState<number | undefined>(undefined);
  const alContar = useCallback((n: number | undefined) => setTotal(n), []);
  return (
    <PageLayout
      title={tituloDeContratos("Gestión colaboradores")}
      subtitle="Cada persona con su antigüedad según ARCA (sincronizada todos los días), su último contrato, el próximo sugerido y si sigue o no."
      faIcon={{ icon: faUsersGear }}
      itemCount={total}
      pestanas={<PestanasContratos />}
    >
      <AntiguedadArcaTab onCountChange={alContar} />
    </PageLayout>
  );
}

export default AntiguedadArcaPage;
