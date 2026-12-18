import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faScaleBalanced } from "@fortawesome/free-solid-svg-icons";
import SectionHeader from "../components/SectionHeader";
import CompensatoriosEmpleado from "../components/CompensatoriosEmpleado";
import { ViewType } from "../types";

/**
 * «MIS COMPENSATORIOS» (17/12/2026, pedido del usuario: «Compensatorios debe ser un botón como Vacaciones y ahí deben
 * estar los compensatorios que pido»). Tarjeta propia en el inicio: saldo, vencimientos, pedir días y sus pedidos.
 * Es el mismo bloque que está en «Mis Vacaciones», en el perfil: un solo componente. Desde el 18/12/2026 se pide acá y no en Pedidos.
 */
const INFO =
  "Los compensatorios son días a favor que ganás al trabajar un feriado, un franco o un día no laborable. Acá ves cuántos tenés, cuándo vencen (el 31/03, o la fecha límite de la campaña) y podés pedir tomártelos. Lo que pedís queda pendiente y reservado: pasa por tu supervisor y tu coordinador, y lo aprueba la administración. Después firmás el documento, igual que con las vacaciones.";

export default function MisCompensatorios({ onNavigate }: { onNavigate: (v: ViewType) => void }) {
  return (
    <div className="flex-1 pb-24">
      <SectionHeader icon={faScaleBalanced} titulo="Compensatorios" onBack={() => onNavigate("home")} info={INFO} />
      <div className="px-4 pt-4">
        <CompensatoriosEmpleado
          sinTitulo
          sinModulo={
            <div className="flex flex-col items-center rounded-xl border bg-slate-50 p-10 text-center dark:border-slate-700 dark:bg-slate-800/50">
              <FontAwesomeIcon icon={faScaleBalanced} className="mb-3 h-10 w-10 text-slate-300" />
              <p className="text-sm text-slate-500 dark:text-slate-400">No hay compensatorios para mostrar.</p>
            </div>
          }
        />
      </div>
    </div>
  );
}
