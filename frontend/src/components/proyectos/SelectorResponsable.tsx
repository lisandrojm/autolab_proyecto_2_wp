import type { Project } from "../../api/projects";
import { seleccionResponsable, type ResponsableElegible } from "../../utils/responsableProyecto";
import { nombreCoordinador } from "./BadgeCoordinador";

interface Props {
  proyecto: Pick<Project, "responsableUsuarioId" | "metadata" | "metadataResolutions"> | null;
  elegibles: ResponsableElegible[];
  valor: string;
  onCambio: (id: string) => void;
}

export function SelectorResponsable({ proyecto, elegibles, valor, onCambio }: Props) {
  const actual = seleccionResponsable(proyecto).valor;
  return (
    <select className="input-field py-2.5" aria-label="Coordinador del proyecto" required value={valor} onChange={(e) => onCambio(e.target.value)}>
      <option value="">Seleccionar del sistema...</option>
      {/* Conservamos también al responsable histórico o que dejó de ser elegible. */}
      {actual && !elegibles.some((c) => c._id === actual) && (
        <option value={actual}>{nombreCoordinador(proyecto)} (actual)</option>
      )}
      {elegibles.map((c) => (
        <option key={c._id} value={c._id}>{c.firstName} {c.lastName}</option>
      ))}
    </select>
  );
}
