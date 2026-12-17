import { useCallback, useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCalendarAlt, faFileContract, faUsers } from "@fortawesome/free-solid-svg-icons";
import { textoDiasSemana, type MiContrato } from "@compartido/misContratos";
import { personnelAPI, NOVEDADES_CONTRATACION } from "../../../../api/personnel";
import { contratosPorVencerAPI } from "../../../../api/contratosPorVencer";
import { LoadingSpinner } from "../../../../components/ui/LoadingSpinner";
import SectionHeader from "../components/SectionHeader";
import MenuDeTarjetas from "../components/MenuDeTarjetas";
import { useNotifications } from "../hooks/useNotifications";
import { useRefrescoEnFoco } from "../hooks/useRefrescoEnFoco";
import { ViewType } from "../types";
import { Modal } from "../components/Modal";

const dma = (iso?: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");

/*
  EL DETALLE DE UN CONTRATO (29/11/2026, pedido del usuario: «que se pueda hacer click y abran un modal, que tengan
  desde, hasta, etc.»). Renglón por renglón, sólo lo que tiene dato.
*/
function DetalleDeContrato({ c, onCerrar }: { c: MiContrato; onCerrar: () => void }) {
  const dias = textoDiasSemana(c.diasSemana);
  const filas: Array<[string, string]> = [
    ["Estado", c.vigente ? "Vigente" : "No vigente"],
    ["Desde", dma(c.alta) || "—"],
    ["Hasta", c.baja ? dma(c.baja) : "Sin fecha de fin"],
    ["Proyecto", c.proyecto],
    ["Cliente", c.cliente],
    ["Rol", c.rol],
    ["Área", c.area],
    ["Turno", c.turno || ""],
    ["Horario", c.horario || ""],
    ["Días", dias ? `${dias}${c.diasRotativos ? " (rotativos)" : ""}` : ""],
    ["Jornadas", c.jornadas ? String(c.jornadas) : ""],
    ["Sede", c.sede || ""],
    ["Modalidad", c.modalidad || ""],
    ["Empresa", c.empresa],
    ["Reemplazo", c.reemplazo ? "Sí" : ""],
    ["Solicitado el", dma(c.solicitado)],
    ["Cargado el", dma(c.cargado)],
  ].filter(([, v]) => !!v) as Array<[string, string]>;
  return (
    <Modal isOpen onClose={onCerrar} title={c.tipo || "Contrato"} subtitle={c.detalle} size="sm">
      <dl className="divide-y divide-slate-200 dark:divide-slate-700">
        {filas.map(([k, v]) => (
          <div key={k} className="flex items-start justify-between gap-4 py-2 text-sm">
            <dt className="shrink-0 text-slate-500 dark:text-slate-400">{k}</dt>
            <dd className={`text-right font-medium ${k === "Estado" ? (c.vigente ? "text-emerald-600 dark:text-emerald-300" : "text-slate-500 dark:text-slate-400") : "text-slate-900 dark:text-slate-100"}`}>{v}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}

/**
 * «CONTRATOS» EN LA APP (29/11/2026, pedido del usuario), para todos los que usan la app:
 *  · «Solicitud de contratación»: la pantalla de siempre (pedir altas y renovar). Sólo con el permiso; sin él
 *    (los colaboradores) no se muestra, y como queda una sola opción se entra directo a «Mis contratos» (29/11/2026).
 *  · «Vencimientos» (30/11/2026, pedido del usuario: antes estaba adentro de Solicitud de contratación): los contratos
 *    de la gente a cargo que terminan, para renovarlos o dejarlos vencer. Con el mismo permiso que la solicitud.
 *  · «Mis contratos»: todos los contratos de la persona, en todos sus proyectos, con si está vigente o no
 *    (`GET /profile/contratos`; la regla está en `compartido/misContratos.ts`).
 * Como el resto de la app, se elige con tarjetas: tocar una entra y la flecha vuelve a las tarjetas.
 */
const INFO =
  "«Solicitud de contratación» es donde se piden altas (si tu rol lo permite). «Renovaciones» muestra los contratos de tu gente que terminan, para renovarlos o dejarlos vencer. «Mis contratos» muestra todos tus contratos, en todos tus proyectos: primero los vigentes y después los que ya terminaron o todavía no empezaron.";

type Parte = "menu" | "mis";

export default function Contratos({ onNavigate, puedeSolicitar, puedeVencimientos = false, soloMios = false }: { onNavigate: (v: ViewType) => void; puedeSolicitar: boolean; /** Vencimientos tiene permiso propio (03/12/2026). */ puedeVencimientos?: boolean; /** «Mis contratos» desde su propia tarjeta del inicio (17/12/2026). */ soloMios?: boolean }) {
  /*
    «MIS CONTRATOS» TIENE TARJETA PROPIA (17/12/2026, pedido del usuario: «ponerle Mis a las que son mías, para evitar
    clicks»). Con `soloMios` se abre directo en los de la persona y la flecha vuelve al inicio; la tarjeta «Contratos»
    queda para la gestión (Solicitud y Vencimientos) y ya no repite «Mis contratos» adentro.
  */
  const conMenu = !soloMios && (puedeSolicitar || puedeVencimientos);
  const [parte, setParte] = useState<Parte>(conMenu ? "menu" : "mis");
  const [contratos, setContratos] = useState<MiContrato[] | null>(null);
  const [error, setError] = useState(false);
  const [abierto, setAbierto] = useState<MiContrato | null>(null);

  // El mismo número que tenía la tarjeta «Contratos» del inicio: novedades sin leer + contratos por vencer.
  const { porTipo } = useNotifications();
  const nuevas = NOVEDADES_CONTRATACION.reduce((total, tipo) => total + (porTipo[tipo] || 0), 0);
  const [porVencer, setPorVencer] = useState(0);
  const contarPorVencer = useCallback(() => {
    if (!puedeVencimientos) return;
    contratosPorVencerAPI
      .contar()
      .then(setPorVencer)
      .catch(() => undefined);
  }, [puedeVencimientos]);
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

  const elegir = (id: "solicitud" | "vencimientos" | "mis") => (id === "solicitud" ? onNavigate("user_history") : id === "vencimientos" ? onNavigate("vencimientos") : setParte("mis"));

  return (
    <div className="flex-1 pb-24">
      <SectionHeader icon={parte === "mis" ? faFileContract : faUsers} titulo={parte === "mis" ? "Mis contratos" : "Contratos"} onBack={() => (parte === "mis" && conMenu ? setParte("menu") : onNavigate("home"))} info={INFO} />

      {parte === "menu" && (
        <div className="px-4 pt-4">
          <MenuDeTarjetas
            opciones={[
              ...(puedeSolicitar ? [{ id: "solicitud" as const, label: "Solicitud de contratación", icon: faUsers, contador: nuevas }] : []),
              ...(puedeVencimientos ? [{ id: "vencimientos" as const, label: "Renovaciones", icon: faCalendarAlt, contador: porVencer }] : []),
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
              <button type="button" key={c.id} onClick={() => setAbierto(c)} className={`block w-full rounded-xl border bg-white p-4 text-left shadow-sm transition-transform active:scale-[0.99] dark:bg-slate-900/70 ${c.vigente ? "border-emerald-500 dark:border-emerald-500/70" : "dark:border-slate-700"}`}>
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
              </button>
            );
          })}
        </div>
      )}
      {abierto && <DetalleDeContrato c={abierto} onCerrar={() => setAbierto(null)} />}
    </div>
  );
}
