import React, { useEffect, useMemo, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCircleExclamation, faInfoCircle, faScaleBalanced, faSpinner, faToggleOff, faToggleOn, faTriangleExclamation } from "@fortawesome/free-solid-svg-icons";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { vacationConfigAPI, VacationConfig, type TipoContratoVacaciones } from "../../api/vacationConfig";
import { SelectorTiposContrato } from "./campania/SelectorTiposContrato";
import { SelectorDiasDeInicio } from "./campania/SelectorDiasDeInicio";
import { SelectorDiaMes } from "./AnnualWindowConfigTab";
import { sweetAlert } from "../../utils/sweetAlert";
import { hoyISO } from "../../utils/contratoVigencia";
import { fechaCorta } from "@compartido/planVacaciones/fechas";
import { alertasDeLanzamiento, fechaLimite, normalizarConfigCampania, ventanaDeLaTemporada, type ConfigCampania } from "@compartido/vacaciones/campania";

/*
  CAMPAÑA DE GOCE DE VACACIONES (15/11/2026): la configuración.

  La campaña invita a cada persona con días disponibles a elegir sus fechas dentro de la ventana anual, con
  una fecha límite; si no elige, la empresa le asigna un tramo único. Acá se fijan los plazos; la campaña
  se lanza desde Vacaciones › Campaña. La ventana es la de «Ventana Anual» (sus fechas, aunque esté
  deshabilitada para las solicitudes sueltas).

  Se guarda sólo `campania`: mandar la configuración entera pisaría lo cambiado en otra sección.
*/

const claseNumero = "w-20 px-2 py-1.5 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-sm text-gray-900 dark:text-white";

const Campo: React.FC<{ etiqueta: string; ayuda: string; value: number; min: number; max: number; onChange: (n: number) => void; sufijo?: string }> = ({ etiqueta, ayuda, value, min, max, onChange, sufijo = "días" }) => (
  <label className="flex flex-col gap-1">
    <span className="text-sm font-medium text-gray-800 dark:text-gray-200">{etiqueta}</span>
    <span className="flex items-center gap-2">
      <input type="number" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className={claseNumero} />
      <span className="text-sm text-gray-500 dark:text-gray-400">{sufijo}</span>
    </span>
    <span className="text-xs text-gray-500 dark:text-gray-400">{ayuda}</span>
  </label>
);

export const CampaniaGoceConfigTab: React.FC = () => {
  const [config, setConfig] = useState<VacationConfig | null>(null);
  const [borrador, setBorrador] = useState<ConfigCampania>(normalizarConfigCampania(undefined));
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [tiposDeContrato, setTiposDeContrato] = useState<TipoContratoVacaciones[]>([]);

  useEffect(() => {
    // Los tipos del catálogo (uno por tipo, los activos): si no llegan, la sección de tipos no se muestra y el resto funciona igual.
    vacationConfigAPI
      .getTiposContrato()
      .then(setTiposDeContrato)
      .catch(() => setTiposDeContrato([]));
  }, []);

  useEffect(() => {
    vacationConfigAPI
      .getConfig()
      .then((c) => {
        setConfig(c);
        setBorrador(normalizarConfigCampania(c?.campania));
      })
      .catch(() => sweetAlert.error("Error", "No se pudo cargar la configuración de vacaciones."))
      .finally(() => setCargando(false));
  }, []);

  const guardado = normalizarConfigCampania(config?.campania);
  // Lo dice el server para cada tipo del catálogo (las reglas viejas por número de FRAME ya vienen traducidas).
  const tiposSinVacaciones = tiposDeContrato.filter((t) => !t.vacationsEnabled).map((t) => t.id);
  const cambio = JSON.stringify(guardado) !== JSON.stringify(borrador);

  const guardar = async (nueva: ConfigCampania) => {
    setGuardando(true);
    try {
      const respuesta = await vacationConfigAPI.updateConfig({ campania: nueva });
      if (!respuesta?.campania) {
        sweetAlert.warning("No se guardó", "El servidor todavía no admite la campaña de goce: hay que publicar la versión nueva.");
        return;
      }
      setConfig(respuesta);
      setBorrador(normalizarConfigCampania(respuesta.campania));
      sweetAlert.success("Guardado", "Configuración de la campaña actualizada");
    } catch (e: any) {
      sweetAlert.error("Error", e?.response?.data?.error || "No se pudo guardar");
    } finally {
      setGuardando(false);
    }
  };

  // La vista previa: si se lanzara hoy, con la ventana de la temporada en curso o la próxima.
  const hoy = hoyISO();
  // La de la campaña (07/12/2026): ya no sale de Ventana Anual.
  const ventana = useMemo(() => ventanaDeLaTemporada(hoy, { inicio: borrador.ventanaInicio, fin: borrador.ventanaFin }), [hoy, borrador.ventanaInicio, borrador.ventanaFin]);
  const alertas = alertasDeLanzamiento({ hoy, plazoDias: borrador.plazoParaDefinirDias, avisoDias: borrador.avisoMinimoDias, ventana, diasMasLargo: 21 });

  if (cargando) return <LoadingSpinner message="Cargando configuración..." />;

  return (
    <div className="bg-white dark:bg-gray-800 rounded shadow-sm border border-gray-200 dark:border-gray-700 p-6 space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Campaña de goce de vacaciones</h3>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          Se invita a cada persona con días disponibles a elegir sus fechas dentro de la ventana anual, con una fecha límite. Si no elige a tiempo, <strong>la empresa le asigna un tramo único</strong>. En los dos casos queda el aviso por escrito y el acuse de recibo. La campaña se lanza desde <strong>Vacaciones › Campaña</strong>.
        </p>
      </div>

      {/* Lo que el sistema hace y no hace, por ley (LCT 20.744; a confirmar con el asesor). */}
      <div className="text-xs bg-amber-50 dark:bg-amber-900/20 text-amber-900 dark:text-amber-200 p-3 rounded border border-amber-200 dark:border-amber-800 space-y-1">
        <p className="flex items-center gap-2 font-semibold">
          <FontAwesomeIcon icon={faScaleBalanced} /> Reglas que la campaña respeta siempre
        </p>
        <p>· Lo que elige la persona se aprueba aunque falten menos días para empezar. Cuando vence el plazo y la empresa asigna las fechas, el aviso por escrito sale con al menos los días de anticipación configurados (LCT art. 154: 30; el convenio puede pedir más).</p>
        <p>· La persona puede fraccionar, y eso es un acuerdo que aprueba la empresa: en orden de fecha, cada tramo con el mínimo configurado o más, salvo el último si quedan menos. Con menos días que el mínimo no se fracciona: van seguidos. Si asigna la empresa, es <strong>un tramo único continuo</strong>: no fracciona sola.</p>
        <p>· <strong>Nunca se paga en lugar de gozar</strong> con la relación vigente (art. 156): esa opción no existe. El pago de vacaciones no gozadas corresponde sólo al egreso.</p>
        <p>· La campaña no se cierra mientras quede alguien con días sin el otorgamiento notificado: la obligación de otorgarlas es de la empresa (art. 157).</p>
      </div>

      <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded border border-blue-100 dark:border-blue-800 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => guardar({ ...guardado, activa: !guardado.activa })}
            disabled={guardando}
            className={`px-3 py-1.5 rounded border text-sm font-medium flex items-center gap-2 transition-colors ${guardado.activa ? "bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-900/30 dark:border-blue-800 dark:text-blue-300" : "bg-gray-50 border-gray-200 text-gray-600 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-400"}`}
          >
            {guardando ? <FontAwesomeIcon icon={faSpinner} spin /> : <FontAwesomeIcon icon={guardado.activa ? faToggleOn : faToggleOff} />}
            {guardado.activa ? "Activa" : "Desactivada (no se pueden lanzar campañas)"}
          </button>
          <span className="text-sm text-blue-900 dark:text-blue-100">
            Ventana de la temporada: <strong>{fechaCorta(ventana.desde)} al {fechaCorta(ventana.hasta)}</strong>
          </span>
        </div>

        {/* La ventana que propone cada campaña nueva (07/12/2026, pedido del usuario: siempre del 1/10 al 30/4 del año siguiente). */}
        <div className="space-y-2">
          <p className="text-sm font-medium text-gray-800 dark:text-gray-200">Ventana que propone una campaña nueva</p>
          <div className="flex flex-wrap items-center gap-4">
            <SelectorDiaMes etiqueta="Desde" value={borrador.ventanaInicio} disabled={guardando} onChange={(v) => setBorrador({ ...borrador, ventanaInicio: v })} />
            <SelectorDiaMes etiqueta="Hasta" value={borrador.ventanaFin} disabled={guardando} onChange={(v) => setBorrador({ ...borrador, ventanaFin: v })} />
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400">Si el «hasta» es antes que el «desde» en el año, termina el año siguiente (del 1/10 al 30/4 = de octubre a abril del otro año). Cada campaña guarda sus fechas: en una ya creada se cambian desde «Editar» en Vacaciones › Campaña. La ventana de goce de cada persona (Ventana Anual, de su área o proyecto) sigue rigiendo aparte.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Campo etiqueta="Plazo para elegir" ayuda="Desde que se la invita. Pasado el plazo, asigna la empresa." value={borrador.plazoParaDefinirDias} min={1} max={120} onChange={(n) => setBorrador({ ...borrador, plazoParaDefinirDias: n })} />
          <Campo etiqueta="Aviso por escrito" ayuda="Mínimo entre el aviso y el inicio, cuando las fechas las asigna la empresa (no para lo que elige la persona)." value={borrador.avisoMinimoDias} min={0} max={180} onChange={(n) => setBorrador({ ...borrador, avisoMinimoDias: n })} sufijo="días antes" />
          <Campo etiqueta="Tramo mínimo al fraccionar" ayuda="En orden de fecha, cada parte; la última puede tener menos si quedan menos. Con menos días en total, van seguidos." value={borrador.minDiasPorTramo} min={1} max={60} onChange={(n) => setBorrador({ ...borrador, minDiasPorTramo: n })} />
        </div>

        {/*
          ANTICIPACIÓN PARA LO QUE ELIGE LA PERSONA (06/12/2026, pedido del usuario): al lado del aviso de la empresa, que es
          la otra anticipación. Un interruptor, porque hay campañas en que la empresa se atrasó y no se puede exigir.
        */}
        <div className="space-y-2">
          <p className="text-sm font-medium text-gray-800 dark:text-gray-200">Anticipación para lo que elige la persona</p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setBorrador({ ...borrador, anticipacionPersona: !borrador.anticipacionPersona })}
              disabled={guardando}
              aria-pressed={borrador.anticipacionPersona}
              className={`px-3 py-1.5 rounded border text-sm font-medium flex items-center gap-2 transition-colors ${borrador.anticipacionPersona ? "bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-900/30 dark:border-blue-800 dark:text-blue-300" : "bg-gray-50 border-gray-200 text-gray-600 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-400"}`}
            >
              <FontAwesomeIcon icon={borrador.anticipacionPersona ? faToggleOn : faToggleOff} />
              {borrador.anticipacionPersona ? "Activa" : "Desactivada (pueden empezar desde mañana)"}
            </button>
            {borrador.anticipacionPersona && (
              <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                Como mínimo
                <input type="number" min={1} max={180} value={borrador.anticipacionPersonaDias} onChange={(e) => setBorrador({ ...borrador, anticipacionPersonaDias: Number(e.target.value) })} className="w-20 rounded border border-gray-300 bg-white px-2 py-1 text-sm dark:border-gray-600 dark:bg-gray-800" />
                días antes del inicio
              </label>
            )}
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400">Activa, cada tramo que propone la persona tiene que empezar al menos esos días después del día en que lo pide (30 = un mes). Desactivada, puede empezar desde mañana. Es con lo que arranca cada campaña nueva: en una que ya está corriendo (por ejemplo, si se lanzó tarde) se cambia desde «Editar» en Vacaciones › Campaña.</p>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium text-gray-800 dark:text-gray-200">Días en que pueden empezar las vacaciones</p>
          <SelectorDiasDeInicio value={borrador.diasDeInicio} onChange={(diasDeInicio) => setBorrador({ ...borrador, diasDeInicio })} disabled={guardando} />
          <p className="text-xs text-gray-500 dark:text-gray-400">Cada tramo que elija la persona (y el que asigne la empresa) empieza uno de estos días. Lo copia cada campaña nueva; en una que ya está corriendo se cambia desde «Editar» en Vacaciones › Campaña.</p>
        </div>

        {tiposDeContrato.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm font-medium text-gray-800 dark:text-gray-200">Tipos de contrato que se invitan</p>
            <SelectorTiposContrato tipos={tiposDeContrato} personas={Object.fromEntries(tiposDeContrato.map((t) => [t.id, t.vigentes]))} queCuenta="personas con un contrato vigente de este tipo" deshabilitados={tiposSinVacaciones} seleccion={borrador.tiposContratoInvitar.filter((t) => !tiposSinVacaciones.includes(t))} onChange={(tiposContratoInvitar) => setBorrador({ ...borrador, tiposContratoInvitar })} disabled={guardando} />
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Con qué selección arranca cada campaña nueva (después se puede cambiar en la campaña, antes de lanzarla). Se invita a quien tiene de ese tipo su contrato vigente en la empresa de cómputo. Los tachados no tienen vacaciones (Visibilidad por tipo de Contrato) y no se invitan nunca. Al lado de cada tipo, sus códigos de ARCA y cuántas personas lo tienen vigente hoy.
            </p>
          </div>
        )}

        <div className="flex items-center gap-3">
          <button type="button" onClick={() => guardar(normalizarConfigCampania(borrador))} disabled={!cambio || guardando} className="btn-primary disabled:opacity-50">
            {guardando ? "Guardando..." : "Guardar"}
          </button>
          {cambio && (
            <button type="button" onClick={() => setBorrador(guardado)} className="btn-secondary">
              Descartar
            </button>
          )}
        </div>
      </div>

      {/* Si se lanzara hoy: cuándo vence el plazo y si el peor caso llega a otorgarse dentro de la ventana. */}
      <div className="rounded border border-gray-200 dark:border-gray-700 p-4 space-y-2">
        <p className="text-sm font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-2">
          <FontAwesomeIcon icon={faInfoCircle} className="text-blue-500" /> Si se lanzara hoy ({fechaCorta(hoy)})
        </p>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          Podrían elegir hasta el <strong>{fechaCorta(fechaLimite(hoy, borrador.plazoParaDefinirDias))}</strong>. A quien no elija, la empresa le asigna desde el {fechaCorta(fechaLimite(hoy, borrador.plazoParaDefinirDias + borrador.avisoMinimoDias))} (el aviso corre desde que se asigna).
        </p>
        {alertas.length === 0 ? (
          <p className="text-sm text-green-700 dark:text-green-400">Los plazos alcanzan para otorgar en término.</p>
        ) : (
          alertas.map((a) => (
            <p key={a.codigo} className={`text-sm flex items-start gap-2 ${a.nivel === "error" ? "text-red-700 dark:text-red-400" : "text-amber-700 dark:text-amber-400"}`}>
              <FontAwesomeIcon icon={a.nivel === "error" ? faCircleExclamation : faTriangleExclamation} className="mt-0.5" />
              {a.mensaje}
            </p>
          ))
        )}
        <p className="text-xs text-gray-500 dark:text-gray-400">La cuenta toma 21 días para el que más tiene; al lanzar se hace con los días reales de cada persona.</p>
      </div>
    </div>
  );
};
