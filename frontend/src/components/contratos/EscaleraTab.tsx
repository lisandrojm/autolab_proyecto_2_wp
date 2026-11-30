import React, { useEffect, useMemo, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPlus, faTrash, faTriangleExclamation, faStairs } from '@fortawesome/free-solid-svg-icons';
import { LoadingSpinner } from '../ui/LoadingSpinner';
import { sweetAlert } from '../../utils/sweetAlert';
import { escaleraContratacionAPI, type TipoParaLaEscalera } from '../../api/escaleraContratacion';
import { ALERTAS_ROJAS } from './SugerenciaEscalera';
import { olvidarConfigEscalera } from '../../hooks/useConfigEscalera';
import { CONFIG_ESCALERA_POR_DEFECTO, DIAS_POR_MES, TOPE_DURO_MESES, sugerirPlazo, validarConfigEscalera, type ConfigEscalera, type SugerenciaEscalera } from '@compartido/escaleraContratacion';

/*
  CONFIGURACIÓN → CONTRATOS → ESCALERA (29/11/2026).

  Qué plazo sugiere el sistema para el próximo contrato según la antigüedad de la persona: los hitos, los topes, la
  medida de antigüedad y qué tipos se sugieren al llegar al umbral. La vista previa corre en el navegador con la MISMA
  regla que el server (`@compartido/escaleraContratacion`), así lo que se ve acá es lo que va a sugerir.

  Dos interruptores separados, los dos apagados de fábrica: la escalera y el preaviso largo de «Por vencer» (el usuario
  quiere poder prender el preaviso sin la escalera).
*/

const input = 'w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500';
const label = 'block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1';
const tarjeta = 'rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4';
const coma = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');
const meses = (n: number) => (n === 1 ? '1 mes' : `${n} meses`);
const fecha = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const hoyISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const Interruptor: React.FC<{ activo: boolean; onCambiar: (v: boolean) => void; titulo: string; detalle: string }> = ({ activo, onCambiar, titulo, detalle }) => (
  <label className="flex items-start gap-3 cursor-pointer">
    <button type="button" role="switch" aria-checked={activo} onClick={() => onCambiar(!activo)} className={`mt-0.5 relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${activo ? 'bg-blue-600' : 'bg-gray-300 dark:bg-gray-600'}`}>
      <span className={`inline-block h-5 w-5 mt-0.5 rounded-full bg-white shadow transition-transform ${activo ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
    </button>
    <span>
      <span className="block text-sm font-semibold text-gray-900 dark:text-white">{titulo}</span>
      <span className="block text-xs text-gray-500 dark:text-gray-400">{detalle}</span>
    </span>
  </label>
);

/** La sugerencia con su motivo y sus alertas: la misma caja que se ve en Por vencer y en el alta. */
export const ResultadoDeLaEscalera: React.FC<{ s: SugerenciaEscalera; nombreDeTipo: (id: string | null) => string }> = ({ s, nombreDeTipo }) => (
  <div className="space-y-2">
    <p className="text-sm font-bold text-gray-900 dark:text-white">
      {s.resultado === 'indeterminado' ? `Sugiere ${nombreDeTipo(s.tipoId) || 'tiempo indeterminado'}` : s.resultado === 'sin_datos' ? 'Sin sugerencia' : `Sugiere ${meses(s.plazoMeses || 0)}${s.fin ? `, hasta el ${fecha(s.fin)}` : ''}`}
    </p>
    <p className="text-xs text-gray-600 dark:text-gray-300">{s.motivo}</p>
    {s.alternativa && <p className="text-xs text-blue-700 dark:text-blue-300">Alternativa: {nombreDeTipo(s.alternativa.tipoId) || 'a prueba'}. {s.alternativa.motivo}</p>}
    {s.alertas.length > 0 && (
      <ul className="space-y-1">
        {s.alertas.map((a) => (
          <li key={a.codigo} className={`flex items-start gap-1.5 text-xs ${ALERTAS_ROJAS.has(a.codigo) ? 'text-red-600 dark:text-red-400 font-semibold' : 'text-amber-700 dark:text-amber-400'}`}>
            <FontAwesomeIcon icon={faTriangleExclamation} className="mt-0.5 h-3 w-3 shrink-0" />
            {a.texto}
          </li>
        ))}
      </ul>
    )}
  </div>
);

export const EscaleraTab: React.FC = () => {
  const [config, setConfig] = useState<ConfigEscalera | null>(null);
  const [tipos, setTipos] = useState<TipoParaLaEscalera[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [cambiado, setCambiado] = useState(false);
  // La vista previa: lo que se prueba no se guarda.
  const [prueba, setPrueba] = useState({ antiguedad: '11', ultimo: '1', inicio: hoyISO(), finProyecto: '', cumplido: true });

  useEffect(() => {
    escaleraContratacionAPI
      .config()
      .then((r) => {
        setConfig(r.config);
        setTipos(r.tipos);
      })
      .catch(() => sweetAlert.error('Error', 'No se pudo cargar la escalera.'));
  }, []);

  const cambiar = (p: Partial<ConfigEscalera>) => {
    setConfig((c) => (c ? { ...c, ...p } : c));
    setCambiado(true);
  };
  const error = config ? validarConfigEscalera(config) : null;
  const nombreDeTipo = (id: string | null) => tipos.find((t) => t.id === id)?.nombre || '';

  const vistaPrevia = useMemo(() => {
    if (!config || validarConfigEscalera({ ...config, activo: false })) return null;
    const antig = Number(String(prueba.antiguedad).replace(',', '.'));
    if (!Number.isFinite(antig) || antig < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(prueba.inicio)) return null;
    const ultimo = prueba.ultimo.trim() === '' ? null : Number(prueba.ultimo);
    return sugerirPlazo({
      config,
      antiguedadDias: Math.round(antig * DIAS_POR_MES),
      ultimoPlazoMeses: ultimo !== null && Number.isFinite(ultimo) ? ultimo : null,
      anteriorCumplido: prueba.cumplido,
      inicio: prueba.inicio,
      finProyecto: prueba.finProyecto || null,
      tipoActualId: null,
    });
  }, [config, prueba]);

  const guardar = async () => {
    if (!config || error) return;
    setGuardando(true);
    try {
      setConfig(await escaleraContratacionAPI.guardar(config));
      // Los formularios de alta la leen de una caché: que la próxima vez lean la nueva.
      olvidarConfigEscalera();
      setCambiado(false);
      sweetAlert.success('Guardado', 'La escalera se guardó.');
    } catch (e: any) {
      sweetAlert.error('Error', e?.response?.data?.error || 'No se pudo guardar.');
    } finally {
      setGuardando(false);
    }
  };

  if (!config) {
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner />
      </div>
    );
  }

  const hitos = config.hitosMeses;
  const umbral = hitos.length ? Math.max(...hitos) : 0;
  const ponerHito = (i: number, v: string) => cambiar({ hitosMeses: hitos.map((h, j) => (j === i ? Math.max(0, Math.round(Number(v) || 0)) : h)) });
  /*
    LO QUE SE OFRECE (revisión del 29/11/2026, el server valida lo mismo al guardar):
     · «indeterminado» y «a prueba»: sólo tipos por tiempo indeterminado y activos;
     · para tildar: sólo los elegibles (alta temprana, no indeterminados) y activos.
    Lo ya guardado que dejó de cumplirlo se muestra igual, marcado, para poder sacarlo.
  */
  const indeterminados = tipos.filter((t) => t.esTiempoIndeterminado && t.activo).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const opcionGuardada = (id: string | null) => {
    const t = id ? tipos.find((x) => x.id === id) : undefined;
    return t && !indeterminados.includes(t) ? t : null;
  };
  const elegibles = tipos.filter((t) => t.elegible && t.activo).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const tildadosQueNoSirven = config.tiposIncluidosIds.filter((id) => !elegibles.some((t) => t.id === id)).map((id) => tipos.find((t) => t.id === id) || { id, nombre: 'Tipo que ya no existe' });
  const tildar = (id: string, si: boolean) => cambiar({ tiposIncluidosIds: si ? [...new Set([...config.tiposIncluidosIds, id])] : config.tiposIncluidosIds.filter((x) => x !== id) });

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-start gap-3">
        <FontAwesomeIcon icon={faStairs} className="mt-1 h-5 w-5 text-blue-600 dark:text-blue-400" />
        <p className="text-sm text-gray-600 dark:text-gray-300">
          Sugiere el plazo del próximo contrato según la antigüedad de la persona con la empleadora del contrato, para pasar de renovaciones mensuales a plazos crecientes. Es una sugerencia: en las altas nuevas la fecha de baja se precarga sola (nunca pisa una escrita a mano) y siempre se puede cambiar. Sólo para tipos con alta temprana de ARCA que no son por tiempo
          indeterminado.
        </p>
      </div>

      <div className={`${tarjeta} grid gap-4 md:grid-cols-2`}>
        <Interruptor activo={config.activo} onCambiar={(v) => cambiar({ activo: v })} titulo="Escalera activa" detalle="La sugerencia en Por vencer, en la renovación, en el alta de miembros y la alerta del umbral en la ficha." />
        <Interruptor activo={config.preavisoActivo} onCambiar={(v) => cambiar({ preavisoActivo: v })} titulo="Preaviso largo en Por vencer" detalle="Los contratos de más de un mes aparecen 60 días antes y son urgentes desde los 30. El número del inicio cuenta sólo los urgentes." />
      </div>

      {/*
        PRUEBAS POR VENCER (29/11/2026): módulo propio, independiente de la escalera. Sólo necesita el tipo «a prueba»
        (abajo) y los meses de prueba.
      */}
      <div className={`${tarjeta} grid gap-4 md:grid-cols-3`}>
        <div className="md:col-span-3">
          <Interruptor
            activo={config.pruebasActivo}
            onCambiar={(v) => cambiar({ pruebasActivo: v })}
            titulo="Pruebas por vencer"
            detalle="Avisa de los contratos «a prueba» cuya prueba termina, pide «Sigue» / «No sigue» y arma la tarea de baja para los Admin. Independiente de la escalera: sólo necesita el tipo «a prueba» elegido."
          />
        </div>
        <div>
          <span className={label}>Aviso (días antes)</span>
          <input type="number" min={1} max={120} className={input} value={config.avisoPruebaDias} onChange={(e) => cambiar({ avisoPruebaDias: Math.round(Number(e.target.value) || 0) })} />
        </div>
        <div>
          <span className={label}>Urgente desde (días antes)</span>
          <input type="number" min={1} max={120} className={input} value={config.urgentePruebaDias} onChange={(e) => cambiar({ urgentePruebaDias: Math.round(Number(e.target.value) || 0) })} />
        </div>
        <p className="self-end text-[11px] text-gray-500 dark:text-gray-400">Sólo las urgentes y las tareas de baja abiertas suman al número de la tarjeta del inicio.</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className={`${tarjeta} space-y-4`}>
          <div>
            <h3 className="text-sm font-bold text-gray-900 dark:text-white">Hitos de antigüedad</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">En meses, de menor a mayor. El último es el umbral: desde ahí se sugiere tiempo indeterminado.</p>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 dark:border-gray-700">
                <th className="text-left py-2 font-semibold text-gray-700 dark:text-gray-300">Hito (meses)</th>
                <th className="text-left py-2 font-semibold text-gray-700 dark:text-gray-300">Plazo que equivale</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {hitos.map((h, i) => (
                <tr key={i} className="border-b border-gray-100 dark:border-gray-700/60">
                  <td className="py-1.5 pr-3">
                    <input type="number" min={1} className={`${input} max-w-[7rem]`} value={h} onChange={(e) => ponerHito(i, e.target.value)} />
                  </td>
                  <td className="py-1.5 text-gray-700 dark:text-gray-300">
                    {meses(h - (i > 0 ? hitos[i - 1] : 0))}
                    {i === hitos.length - 1 && <span className="ml-2 text-xs font-semibold text-red-600 dark:text-red-400">umbral: tiempo indeterminado</span>}
                  </td>
                  <td className="py-1.5 text-right">
                    <button type="button" disabled={hitos.length <= 1} onClick={() => cambiar({ hitosMeses: hitos.filter((_, j) => j !== i) })} className="text-gray-400 hover:text-red-600 disabled:opacity-30" title="Quitar hito">
                      <FontAwesomeIcon icon={faTrash} className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex gap-2">
            <button type="button" onClick={() => cambiar({ hitosMeses: [...hitos, (hitos[hitos.length - 1] || 0) + 6] })} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 dark:border-gray-600 px-3 py-1.5 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700">
              <FontAwesomeIcon icon={faPlus} className="h-3 w-3" /> Agregar hito
            </button>
            <button type="button" onClick={() => cambiar({ hitosMeses: [...CONFIG_ESCALERA_POR_DEFECTO.hitosMeses] })} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline">
              Volver a los de fábrica
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <span className={label}>Tope de plazo (meses)</span>
              <input type="number" min={1} max={TOPE_DURO_MESES} className={input} value={config.topeMeses} onChange={(e) => cambiar({ topeMeses: Math.round(Number(e.target.value) || 0) })} />
              <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">«No bajar del último plazo» puede pasarlo, pero ningún plazo sugerido llega a 12 meses ({TOPE_DURO_MESES} como mucho).</p>
            </div>
            <div className="sm:col-span-2">
              <label className="flex items-start gap-2 text-sm cursor-pointer">
                <input type="checkbox" className="mt-1" checked={config.terminarAFinDeMes} onChange={(e) => cambiar({ terminarAFinDeMes: e.target.checked })} />
                <span>
                  <span className="font-medium text-gray-900 dark:text-white">Terminar a fin de mes</span>
                  <span className="block text-xs text-gray-500 dark:text-gray-400">El vencimiento sugerido va al fin de mes más cercano: si cae del 1 al 15, el último día del mes anterior; del 16 en adelante, el de ese mes (alta 10/12 + 1 mes → 31/12; alta 20/12 + 1 mes → 31/01). Nunca antes del alta ni con menos de 15 días en el mes del alta, nunca si pasa el umbral; el fin del proyecto se respeta igual.</span>
                </span>
              </label>
            </div>
            <div>
              <span className={label}>Tope de salto (meses)</span>
              <input type="number" min={1} placeholder="Sin tope" className={input} value={config.topeSaltoMeses ?? ''} onChange={(e) => cambiar({ topeSaltoMeses: e.target.value === '' ? null : Math.round(Number(e.target.value) || 0) })} />
              <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">Cuánto puede subir sobre el plazo anterior. Vacío: sin tope.</p>
            </div>
          </div>

          <div>
            <span className={label}>Medida de antigüedad</span>
            <div className="space-y-1">
              {[
                ['diasTrabajados', 'Días trabajados', 'La suma de los períodos trabajados, sin contar dos veces lo que se solapa.'],
                ['antiguedadDesdePrimeraAlta', 'Desde la primera alta', 'Días corridos desde la primera alta, con los huecos y todo.'],
              ].map(([v, t, d]) => (
                <label key={v} className="flex items-start gap-2 text-sm cursor-pointer">
                  <input type="radio" className="mt-1" checked={config.medida === v} onChange={() => cambiar({ medida: v as ConfigEscalera['medida'] })} />
                  <span>
                    <span className="font-medium text-gray-900 dark:text-white">{t}</span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400">{d}</span>
                  </span>
                </label>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">Siempre con la empleadora del contrato, y se calcula con ARCA y con los contratos de WeProdu: se usa la mayor.</p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <span className={label}>Tipo por tiempo indeterminado</span>
              <select className={input} value={config.tipoIndeterminadoId || ''} onChange={(e) => cambiar({ tipoIndeterminadoId: e.target.value || null })}>
                <option value="">Elegir…</option>
                {opcionGuardada(config.tipoIndeterminadoId) && <option value={config.tipoIndeterminadoId!}>{opcionGuardada(config.tipoIndeterminadoId)!.nombre} (no es indeterminado activo)</option>}
                {indeterminados.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">El que se sugiere al llegar al umbral de {umbral} meses.</p>
            </div>
            <div>
              <span className={label}>Tipo «a prueba»</span>
              <select className={input} value={config.tipoAPruebaId || ''} onChange={(e) => cambiar({ tipoAPruebaId: e.target.value || null })}>
                <option value="">Ninguno</option>
                {opcionGuardada(config.tipoAPruebaId) && <option value={config.tipoAPruebaId!}>{opcionGuardada(config.tipoAPruebaId)!.nombre} (no es indeterminado activo)</option>}
                {indeterminados.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">Indeterminado con período de prueba: la alternativa para quien nunca estuvo.</p>
            </div>
            <div>
              <span className={label}>Meses de prueba</span>
              <input type="number" min={1} max={12} className={input} value={config.mesesDePrueba} onChange={(e) => cambiar({ mesesDePrueba: Math.round(Number(e.target.value) || 0) })} />
              <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">Cuánto dura el período de prueba del tipo «a prueba» (6 de fábrica; un convenio puede llevarlo a 8 o 12). Sólo para avisar cuándo termina: el contrato no lleva baja y a ARCA no va nada.</p>
            </div>
          </div>

          <div>
            <span className={label}>Tipos a los que aplica</span>
            <p className="mb-1.5 text-[11px] text-gray-500 dark:text-gray-400">Sólo los tildados. Se ofrecen los de alta temprana que no son por tiempo indeterminado y están activos. La antigüedad cuenta todos los contratos con la empleadora, tildados o no.</p>
            <div className="grid gap-1 sm:grid-cols-2">
              {elegibles.map((t) => (
                <label key={t.id} className="flex items-center gap-2 text-sm text-gray-800 dark:text-gray-200 cursor-pointer">
                  <input type="checkbox" checked={config.tiposIncluidosIds.includes(t.id)} onChange={(e) => tildar(t.id, e.target.checked)} />
                  {t.nombre}
                </label>
              ))}
              {elegibles.length === 0 && <span className="text-xs text-gray-500">No hay tipos elegibles.</span>}
            </div>
            {tildadosQueNoSirven.map((t) => (
              <label key={t.id} className="mt-1 flex items-center gap-2 text-sm text-red-600 dark:text-red-400 cursor-pointer">
                <input type="checkbox" checked onChange={() => tildar(t.id, false)} />
                {t.nombre}: ya no es elegible, destildalo para poder guardar.
              </label>
            ))}
          </div>
        </div>

        <div className={`${tarjeta} space-y-4 self-start`}>
          <div>
            <h3 className="text-sm font-bold text-gray-900 dark:text-white">Vista previa</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">Con la configuración de la izquierda, sin guardar.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <span className={label}>Antigüedad al inicio (meses)</span>
              <input className={input} inputMode="decimal" value={prueba.antiguedad} onChange={(e) => setPrueba((p) => ({ ...p, antiguedad: e.target.value }))} />
            </div>
            <div>
              <span className={label}>Último plazo (meses)</span>
              <input className={input} inputMode="numeric" placeholder="No hubo" value={prueba.ultimo} onChange={(e) => setPrueba((p) => ({ ...p, ultimo: e.target.value }))} />
            </div>
            <div>
              <span className={label}>Inicio del contrato</span>
              <input type="date" className={input} value={prueba.inicio} onChange={(e) => setPrueba((p) => ({ ...p, inicio: e.target.value }))} />
            </div>
            <div>
              <span className={label}>Fin del proyecto (opcional)</span>
              <input type="date" className={input} value={prueba.finProyecto} onChange={(e) => setPrueba((p) => ({ ...p, finProyecto: e.target.value }))} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300 cursor-pointer">
            <input type="checkbox" checked={prueba.cumplido} onChange={(e) => setPrueba((p) => ({ ...p, cumplido: e.target.checked }))} />
            El contrato anterior se cumplió (llegó a su fecha de fin)
          </label>
          <div className="rounded-lg bg-gray-50 dark:bg-gray-900/40 p-3">
            {vistaPrevia ? (
              <>
                <p className="mb-2 text-xs text-gray-500 dark:text-gray-400">
                  Con {coma(Number(String(prueba.antiguedad).replace(',', '.')))} meses de antigüedad
                  {prueba.ultimo.trim() ? ` y último plazo de ${meses(Number(prueba.ultimo))}` : ' y sin contrato anterior'}:
                </p>
                <ResultadoDeLaEscalera s={vistaPrevia} nombreDeTipo={nombreDeTipo} />
              </>
            ) : (
              <p className="text-xs text-gray-500">Completá la antigüedad y el inicio (y corregí la configuración si tiene errores).</p>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {error && <span className="text-xs font-semibold text-red-600 dark:text-red-400">{error}</span>}
        <button type="button" onClick={guardar} disabled={!!error || guardando || !cambiado} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
          {guardando ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </div>
  );
};
