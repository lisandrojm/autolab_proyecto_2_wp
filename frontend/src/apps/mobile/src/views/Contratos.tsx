import { useCallback, useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faFileContract, faUsers } from "@fortawesome/free-solid-svg-icons";
import type { MiContrato } from "@compartido/misContratos";
import { personnelAPI, NOVEDADES_CONTRATACION } from "../../../../api/personnel";
import { contratosPorVencerAPI } from "../../../../api/contratosPorVencer";
import { LoadingSpinner } from "../../../../components/ui/LoadingSpinner";
import SectionHeader from "../components/SectionHeader";
import MenuDeTarjetas from "../components/MenuDeTarjetas";
import { useNotifications } from "../hooks/useNotifications";
import { useRefrescoEnFoco } from "../hooks/useRefrescoEnFoco";
import { ViewType } from "../types";

/**
 * «CONTRATOS» EN LA APP (29/11/2026, pedido del usuario), para todos los que usan la app:
 *  · «Solicitud de contratación»: la pantalla de siempre (pedir altas y renovar). Sólo con el permiso; sin él
 *    (los colaboradores) no se muestra, y como queda una sola opción se entra directo a «Mis contratos» (29/11/2026).
 *  · «Mis contratos»: todos los contratos de la persona, en todos sus proyectos, con si está vigente o no
 *    (`GET /profile/contratos`; la regla está en `compartido/misContratos.ts`).
 * Como el resto de la app, se elige con tarjetas: tocar una entra y la flecha vuelve a las tarjetas.
 */
const INFO =
  "«Solicitud de contratación» es donde se piden altas y se renuevan contratos (si tu rol lo permite). «Mis contratos» muestra todos tus contratos, en todos tus proyectos: primero los vigentes y después los que ya terminaron o todavía no empezaron.";

type Parte = "menu" | "mis";

export default function Contratos({ onNavigate, puedeSolicitar }: { onNavigate: (v: ViewType) => void; puedeSolicitar: boolean }) {
  const [parte, setParte] = useState<Parte>(puedeSolicitar ? "menu" : "mis");
  const [contratos, setContratos] = useState<MiContrato[] | null>(null);
  const [error, setError] = useState(false);

  // El mismo número que tenía la tarjeta «Contratos» del inicio: novedades sin leer + contratos por vencer.
  const { porTipo } = useNotifications();
  const nuevas = NOVEDADES_CONTRATACION.reduce((total, tipo) => total + (porTipo[tipo] || 0), 0);
  const [porVencer, setPorVencer] = useState(0);
  const contarPorVencer = useCallback(() => {
    if (!puedeSolicitar) return;
    contratosPorVencerAPI
      .contar()
      .then(setPorVencer)
      .catch(() => undefined);
  }, [puedeSolicitar]);
  useEffect(() => {
    contarPorVencer();
  }, [contarPorVencer]);
  useRefrescoEnFoco(contarPorVencer);

  const cargar = useCallback(() => {
    setError(false);
    personnelAPI
      .misContratos()
      .then(setContratos)
      .catch(() => setError(true));
  }, []);
  useEffect(() => {
    if (parte === "mis") cargar();
  }, [parte, cargar]);

  const elegir = (id: "solicitud" | "mis") => (id === "solicitud" ? onNavigate("user_history") : setParte("mis"));

  return (
    <div className="flex-1 pb-24">
      <SectionHeader icon={parte === "mis" && puedeSolicitar ? faFileContract : faUsers} titulo={parte === "mis" && puedeSolicitar ? "Mis contratos" : "Contratos"} onBack={() => (parte === "mis" && puedeSolicitar ? setParte("menu") : onNavigate("home"))} info={INFO} />

      {parte === "menu" && (
        <div className="px-4 pt-4">
          <MenuDeTarjetas
            opciones={[
              { id: "solicitud", label: "Solicitud de contratación", icon: faUsers, contador: nuevas + porVencer },
              { id: "mis", label: "Mis contratos", icon: faFileContract },
            ]}
            onElegir={elegir}
          />
        </div>
      )}

      {parte === "mis" && (
        <div className="space-y-3 px-4 pt-4">
          {contratos === null && !error && (
            <div className="flex justify-center py-10">
              <LoadingSpinner />
            </div>
          )}
          {error && (
            <div className="rounded-xl border bg-white p-4 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-400">
              No se pudieron cargar tus contratos.{" "}
              <button type="button" onClick={cargar} className="font-bold text-blue-500">
                Reintentar
              </button>
            </div>
          )}
          {contratos && contratos.length === 0 && (
            <div className="flex flex-col items-center rounded-xl border bg-slate-50 p-10 text-center dark:border-slate-700 dark:bg-slate-800/50">
              <FontAwesomeIcon icon={faFileContract} className="mb-3 h-10 w-10 text-slate-300" />
              <p className="text-sm text-slate-500 dark:text-slate-400">No tenés contratos cargados.</p>
            </div>
          )}
          {/*
            VIGENTE EN VERDE, EL RESTO EN GRIS (29/11/2026, pedido del usuario): el vigente lleva el borde verde, como su
            chip; en los no vigentes todos los textos van grises, para que el que rige se vea de un vistazo.
          */}
          {contratos?.map((c) => {
            const principal = c.vigente ? "text-slate-900 dark:text-slate-100" : "text-slate-500 dark:text-slate-400";
            const secundario = c.vigente ? "text-slate-700 dark:text-slate-300" : "text-slate-500 dark:text-slate-400";
            const tenue = c.vigente ? "text-slate-500 dark:text-slate-400" : "text-slate-400 dark:text-slate-500";
            return (
              <div key={c.id} className={`rounded-xl border bg-white p-4 shadow-sm dark:bg-slate-900/70 ${c.vigente ? "border-emerald-500 dark:border-emerald-500/70" : "dark:border-slate-700"}`}>
                <div className="flex items-start justify-between gap-2">
                  <p className={`min-w-0 text-[15px] font-bold leading-snug ${principal}`}>{c.tipo || "Contrato"}</p>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${c.vigente ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-slate-500/15 text-slate-500 dark:text-slate-400"}`}>
                    {c.vigente ? "Vigente" : "No vigente"}
                  </span>
                </div>
                <p className={`mt-1 text-sm ${secundario}`}>
                  {c.proyecto}
                  {c.cliente ? <span className={tenue}> · {c.cliente}</span> : null}
                </p>
                {(c.rol || c.area) && <p className={`text-xs ${tenue}`}>{[c.rol, c.area].filter(Boolean).join(" · ")}</p>}
                {c.empresa && <p className={`text-xs ${tenue}`}>{c.empresa}</p>}
                {c.detalle && <p className={`mt-1 text-xs font-medium ${secundario}`}>{c.detalle}</p>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
