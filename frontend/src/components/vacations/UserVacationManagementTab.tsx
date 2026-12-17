import { soloSeleccionables } from "@compartido/proyectoSeleccionable";
import React, { useState, useEffect, useMemo } from "react";
import { flushSync } from "react-dom";
import { useNavigate } from "react-router-dom";
import { rolDelMiembroHoy } from '@compartido/configDelEquipo';
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faSpinner, faSave, faCalendarAlt, faCircleInfo, faChevronDown, faChevronRight, faFileContract } from "@fortawesome/free-solid-svg-icons";
import { BotonOrden, useOrdenTabla, type Orden } from "../ui/OrdenTabla";
import { companiesAPI, CLAVE_CACHE_EMPRESAS } from "../../api/companies";
import { cachedFetch } from "../../utils/refCache";
import { arcaRelacionesAPI, type RelacionResumida } from "../../api/arcaRelaciones";
import { vacationsAPI } from "../../api/vacations";
import { campaniasVacacionesAPI } from "../../api/campaniasVacaciones";
import { InfoModal } from "../ui/InfoModal";
import { Paginador, POR_PAGINA } from "../ui/Paginador";
import { SearchAndFilters } from "../ui/SearchAndFilters";
import { getContratoActivo, esContratoVigente, fechaISO } from "../../utils/contratoVigencia";
import { projectsAPI, Project } from "../../api/projects";
import { roleFrameAPI, RoleFrameItem } from "../../api/roleFrames";
import { contratosAPI, CLAVE_CACHE_TIPOS_CONTRATO } from "../../api/contratos";
import { sweetAlert } from "../../utils/sweetAlert";
import { TablaConEncabezadoFijo } from '../ui/TablaConEncabezadoFijo';
import { useTodasLasFilas } from '../ui/useTodasLasFilas';
import { CLASE_BARRA_FIJA, useBarraFija } from '../ui/BarraFija';
import { formatCuit } from '../../utils/cuit';
import { explicacionDeEmpresaComputo, porQueDeLaEmpresa, RUTA_CONFIG_ANTIGUEDAD, type EmpresaComputo } from "../../utils/explicacionAntiguedad";
import { LinkSiPuede } from "../LinkSiPuede";
import { textoAntiguedad } from "@compartido/antiguedadTexto";

type CuentaDeEmpresa = NonNullable<UserVacationBalance['porEmpresa']>[number];
/** La cuenta de la persona con UNA empleadora (por CUIT); nada si no trabajó para ella. */
const deLaEmpresa = (b: UserVacationBalance, cuit: string): CuentaDeEmpresa | undefined => (b.porEmpresa || []).find((e) => e.cuit === cuit);

/** El badge de un rol empresa: el mismo de la tarjeta de Usuarios (`UserCard`). */
const BADGE_ROL = 'inline-flex items-center px-2 py-1 rounded-md text-[10px] font-bold bg-purple-600 text-white dark:bg-purple-900 dark:text-purple-300 shadow-sm uppercase tracking-tight';

/**
 * Fecha de un contrato en DD/MM/YYYY. Pasa por `fechaISO` y no por el `formatDate` de más abajo porque
 * las fechas de contrato llegan en varias formas —"2026-09-01", "2026-09-01T00:00:00.000Z",
 * "01/09/2026" y hasta el string "null"—, y partirlas por "-" a mano devuelve cosas como
 * "01T00:00:00.000Z/09/2026". Sin fecha de baja no es un dato faltante: es tiempo indeterminado.
 */
const fechaContrato = (valor?: string | null): string => {
  const iso = fechaISO(valor);
  return iso ? iso.split("-").reverse().join("/") : "—";
};

interface UserVacationBalance {
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  hireDate: string | null;
  seniority: string;
  /** El CUIL de la persona: con él se piden a ARCA sus relaciones con cada empleadora (detalle por empresa). */
  cuil?: string;
  /** Las empleadoras para las que trabajó («FZERO S.R.L | GRINI S.R.L.»). */
  empresas?: string[];
  /** La cuenta por cada empleadora (pestaña «Por empresa»): antigüedad en esa empresa, días por ley y las vacaciones tomadas estando contratado por ella. */
  porEmpresa?: Array<{ cuit: string; nombre: string; fuente: "arca" | "contratos"; dias: number; texto: string; tieneRelacionAbierta: boolean; totalAnnual: number; taken: number; pending: number; available: number; contratos?: Array<{ tipo: string; alta: string; baja: string; proyecto: string }> }>;
  /** «Días Empresa» (10/12/2026): la antigüedad de todas las empresas sumada, con la escala de la LCT. */
  diasEmpresa?: { antiguedadDias: number; texto: string; proyectaAl31: boolean; ley: number } | null;
  /** Si su total anual sale de «Días Empresa» (switch de la persona, 10/12/2026). */
  usarDiasEmpresa?: boolean;
  /** La campaña del período, a la que pertenecen los Días Extra y el switch de Días Empresa. null = ese año no tiene. */
  campania?: string | null;
  /** El total por la empresa de cómputo (la configuración), aunque rija Días Empresa. */
  totalAnualComputo?: number;
  /** Sobre qué se cuentan los disponibles: el total anual, o el de Días Empresa con el switch prendido. */
  baseDisponibles?: number;
  /** De dónde salió la antigüedad y cómo se llegó a los días por ley (ver el modal de la celda). */
  antiguedad?: {
    fuente: "arca" | "contratos" | "ingreso" | "ninguna";
    dias: number;
    diasWeProdu: number;
    diasProyectadosAl31: number;
    /** Hasta qué día se supuso que sigue trabajando; null = no se proyectó porque la relación ya terminó. */
    proyectadoHasta: string | null;
    aniosAl31: number;
    diasLey: number;
    /** De qué empleadora salió la antigüedad (15/11/2026: ya no se suman). `null` si se sumaron todas. */
    empresaComputo?: EmpresaComputo | null;
    /** Por qué se sumaron todas: la configuración lo pide, o el período ya cerró. */
    sumaEntreEmpresas?: "config" | "periodoCerrado" | null;
    arca: {
      primeraAlta: string | null;
      ultimaFecha: string | null;
      diasTrabajados: number;
      antiguedadDesdePrimeraAlta: { dias: number; anios: number };
      cantidadContratos: number;
      empresas: string[];
      tieneRelacionAbierta: boolean;
      calculadoEl: string;
    } | null;
  };
  /** Días extra: beneficio de la compañía, ya sumado dentro de `calculated.totalAnnual`. */
  extraVacationDays?: number;
  calculated: {
    totalAnnual: number;
    taken: number;
    pending: number;
    available: number;
  };
  override?: {
    totalAnnual?: number;
    taken?: number;
    pending?: number;
    available?: number;
  };
  display: {
    totalAnnual: number;
    taken: number;
    pending: number;
    available: number;
  };
  projectIds: string[];
  metadata?: any;
  /*
    LO QUE ANTES SE SACABA RECORRIENDO `metadata.projects`.

    Para mostrar el rol empresa y el contrato que rige, esta pantalla recorría los vínculos de cada
    persona con TODOS sus contratos adentro: 1576 usuarios y 7462 contratos, 10,8 MB, y la consulta
    no llegaba a terminar —por eso la tabla aparecía vacía—. Ahora los resuelve el server con las
    mismas funciones y viajan resueltos.
  */
  rolEmpresa?: string;
  /** Los mismos roles, uno por elemento (un badge cada uno). Un servidor anterior no lo manda: ver `rolesDe`. */
  rolesEmpresa?: string[];
  contratoQueRige?: any | null;
  rolesFrame?: { rol_frame_id?: any; nombre_rol_frame?: string }[];
}

/**
 * Un color por columna, para reconocer cada cifra por el color y no por la posición.
 * Las clases se escriben completas y literales: Tailwind las descarta del build si se arman
 * concatenando el nombre del color.
 */
const COLORES_COLUMNA = {
  extra: {
    encabezado: "text-blue-600 dark:text-blue-400",
    campo: "text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/20 border-blue-300 dark:border-blue-700/60 focus:ring-blue-500",
    editado: "border-blue-500 ring-1 ring-blue-500",
  },
  total: {
    encabezado: "text-violet-600 dark:text-violet-400",
    campo: "text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-900/20 border-violet-300 dark:border-violet-700/60 focus:ring-violet-500",
    editado: "border-violet-500 ring-1 ring-violet-500",
  },
  tomados: {
    encabezado: "text-red-600 dark:text-red-400",
    campo: "text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-900/20 border-red-300 dark:border-red-700/60 focus:ring-red-500",
    editado: "border-red-500 ring-1 ring-red-500",
  },
  pendientes: {
    encabezado: "text-amber-600 dark:text-amber-400",
    campo: "text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 border-amber-300 dark:border-amber-700/60 focus:ring-amber-500",
    editado: "border-amber-500 ring-1 ring-amber-500",
  },
  disponibles: {
    encabezado: "text-emerald-600 dark:text-emerald-400",
    campo: "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-900/20 border-emerald-300 dark:border-emerald-700/60 focus:ring-emerald-500",
    editado: "border-emerald-500 ring-1 ring-emerald-500",
  },
} as const;

/** Clases del input de una columna. `editado` marca el valor todavía sin guardar. */
const claseCampo = (color: keyof typeof COLORES_COLUMNA, editado: boolean) =>
  `w-20 px-2 py-1 text-center border rounded text-sm font-semibold focus:ring-1 ${COLORES_COLUMNA[color].campo} ${editado ? `${COLORES_COLUMNA[color].editado} font-bold` : ""}`;

type FilaEmpresa = { b: UserVacationBalance; e: NonNullable<UserVacationBalance['porEmpresa']>[number] | null };
const fechaCorta = (iso?: string | null) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');

/**
 * EL DETALLE DE LOS CONTRATOS de una persona con una empleadora: lo que ARCA tiene registrado (se pide
 * al abrir la fila, por CUIL, y se filtra por el CUIT de la empresa) y lo que hay cargado en WeProdu.
 */
const DetalleContratosEmpresa: React.FC<{ fila: FilaEmpresa; arca: RelacionResumida[] | 'cargando' | 'error' }> = ({ fila, arca }) => {
  const { b, e } = fila;
  const th = 'px-3 py-1.5 text-left text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400';
  const td = 'px-3 py-1.5 text-xs text-gray-700 dark:text-gray-300';
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 px-4 py-3 bg-gray-50 dark:bg-gray-900/40 text-xs">
      <div>
        <p className="font-bold uppercase tracking-wider text-[10px] text-emerald-700 dark:text-emerald-400 mb-1">Contratos en ARCA{e?.nombre ? ` · ${e.nombre}` : ''}</p>
        {arca === 'cargando' ? (
          <p className="text-gray-500"><FontAwesomeIcon icon={faSpinner} spin /> Cargando…</p>
        ) : arca === 'error' ? (
          <p className="text-red-600">No se pudieron leer las relaciones de ARCA.</p>
        ) : arca.length === 0 ? (
          <p className="text-gray-500">{b.cuil ? 'ARCA no tiene relaciones de esta persona con esta empleadora.' : 'La persona no tiene CUIL cargado.'}</p>
        ) : (
          <TablaConEncabezadoFijo tabla="min-w-full">
            <thead><tr><th className={th}>Inicio</th><th className={th}>Fin</th><th className={th}>Modalidad</th><th className={th}>Puesto</th></tr></thead>
            <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
              {arca.map((r, i) => (
                <tr key={`${r.fechaInicio}-${i}`}>
                  <td className={`${td} whitespace-nowrap`}>{fechaCorta(r.fechaInicio)}</td>
                  <td className={`${td} whitespace-nowrap`}>{r.fechaFin ? fechaCorta(r.fechaFin) : <span className="text-green-600 font-semibold">abierta</span>}</td>
                  <td className={td}>{r.modalidadContrato}</td>
                  <td className={td}>{r.puestoDesempenado}</td>
                </tr>
              ))}
            </tbody>
          </TablaConEncabezadoFijo>
        )}
      </div>
      <div>
        <p className="font-bold uppercase tracking-wider text-[10px] text-blue-700 dark:text-blue-400 mb-1">Contratos en WeProdu</p>
        {!e?.contratos || e.contratos.length === 0 ? (
          <p className="text-gray-500">Sin contratos cargados en WeProdu con esta empleadora.</p>
        ) : (
          <TablaConEncabezadoFijo tabla="min-w-full">
            <thead><tr><th className={th}>Tipo</th><th className={th}>Alta</th><th className={th}>Baja</th><th className={th}>Proyecto</th></tr></thead>
            <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
              {e.contratos.map((ct, i) => (
                <tr key={i}>
                  <td className={td}>{ct.tipo || '—'}</td>
                  <td className={`${td} whitespace-nowrap`}>{fechaCorta(ct.alta)}</td>
                  <td className={`${td} whitespace-nowrap`}>{ct.baja ? fechaCorta(ct.baja) : '—'}</td>
                  <td className={td}>{ct.proyecto || '—'}</td>
                </tr>
              ))}
            </tbody>
          </TablaConEncabezadoFijo>
        )}
      </div>
    </div>
  );
};

/**
 * Una fila por persona y empleadora: antigüedad en esa empresa, días por ley y vacaciones tomadas con
 * ella. Sólo lectura, ordenable por cualquier columna (como un datatables), y cada fila se despliega
 * con el detalle de los contratos.
 */
const TablaPorEmpresa: React.FC<{ filas: FilaEmpresa[]; /** Las de todas las páginas, para el Excel. */ filasCompletas: FilaEmpresa[]; orden: Orden | null; onAlternar: (columna: string) => void; formatDate: (d: string | null) => string }> = ({ filas, filasCompletas, orden, onAlternar, formatDate }) => {
  const [abierta, setAbierta] = useState<string | null>(null);
  /*
    LOS CONTRATOS DE ARCA DE TODA LA PÁGINA, EN UNA LLAMADA (`POST /arca/relaciones/personas`), por CUIL.
    La columna «Contratos» los lista por fila (los de esa empleadora) y el detalle desplegado los repite
    con más datos. Se piden por página y no por persona: eran una request por fila.
  */
  const [relPorCuil, setRelPorCuil] = useState<Record<string, RelacionResumida[]>>({});
  const [cargandoRel, setCargandoRel] = useState(false);
  const [errorRel, setErrorRel] = useState(false);
  const cuilsDeLaPagina = useMemo(() => [...new Set(filas.map((f) => f.b.cuil || '').filter((x) => x.length === 11))], [filas]);
  const clavePagina = cuilsDeLaPagina.join(',');
  useEffect(() => {
    const faltan = cuilsDeLaPagina.filter((x) => !(x in relPorCuil));
    if (faltan.length === 0) return;
    let vivo = true;
    setCargandoRel(true);
    setErrorRel(false);
    arcaRelacionesAPI
      .relacionesDePersonas(faltan)
      .then((r) => { if (vivo) setRelPorCuil((prev) => ({ ...prev, ...Object.fromEntries(faltan.map((x) => [x, r.relaciones[x] || []])) })); })
      .catch(() => vivo && setErrorRel(true))
      .finally(() => vivo && setCargandoRel(false));
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clavePagina]);
  // El Excel lleva todas las páginas: antes trae los contratos de quienes no pasaron por la pantalla.
  const { filas: enTabla, todas } = useTodasLasFilas(filas, async () => {
    const faltan = [...new Set(filasCompletas.map((f) => f.b.cuil || '').filter((x) => x.length === 11 && !(x in relPorCuil)))];
    const nuevas: Record<string, RelacionResumida[]> = {};
    for (let i = 0; i < faltan.length; i += 200) {
      const tanda = faltan.slice(i, i + 200);
      const r = await arcaRelacionesAPI.relacionesDePersonas(tanda);
      for (const x of tanda) nuevas[x] = r.relaciones[x] || [];
    }
    if (faltan.length) flushSync(() => setRelPorCuil((prev) => ({ ...prev, ...nuevas })));
    return filasCompletas;
  });
  const relacionesDe = (f: FilaEmpresa): RelacionResumida[] | 'cargando' | 'error' => {
    if (!f.b.cuil || !f.e?.cuit) return [];
    if (errorRel && !(f.b.cuil in relPorCuil)) return 'error';
    const lista = relPorCuil[f.b.cuil];
    if (!lista) return cargandoRel ? 'cargando' : [];
    return lista.filter((r) => r.empleadoraCuit === f.e!.cuit);
  };
  const th = (extra = '') => `px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider bg-gray-50 dark:bg-gray-900 text-gray-500 dark:text-gray-400 ${extra}`;
  const num = (v: number, color: string) => <span className={`inline-flex min-w-[2.5rem] justify-center px-2 py-1 rounded border font-bold text-sm ${color}`}>{v}</span>;
  const claveDe = (f: FilaEmpresa) => `${f.b.userId}-${f.e?.cuit || f.e?.nombre || 'sin'}`;
  return (
    <TablaConEncabezadoFijo todasLasFilas={todas} className="rounded border border-gray-200 dark:border-gray-700 mb-6" tabla="min-w-full divide-y divide-gray-200 dark:divide-gray-700 relative">
      <thead className="bg-gray-50 dark:bg-gray-800 shadow-sm">
        <tr>
          <th className={th()}><BotonOrden columna="empresa" orden={orden} onAlternar={onAlternar}>Empresa</BotonOrden></th>
          <th className={th()}><BotonOrden columna="usuario" orden={orden} onAlternar={onAlternar}>Usuario</BotonOrden></th>
          <th className={th()}><BotonOrden columna="antiguedad" orden={orden} onAlternar={onAlternar}>Antigüedad en la empresa</BotonOrden></th>
          <th className={th()}><span className="inline-flex items-center gap-1.5"><FontAwesomeIcon icon={faFileContract} className="h-3 w-3 text-blue-500" />Contratos</span></th>
          <th className={th('text-left text-violet-600 dark:text-violet-400 w-24')}><BotonOrden columna="total" orden={orden} onAlternar={onAlternar}>Total Anual (ley)</BotonOrden></th>
          <th className={th('text-left text-red-600 dark:text-red-400 w-24')}><BotonOrden columna="tomados" orden={orden} onAlternar={onAlternar}>Tomados (Gozados)</BotonOrden></th>
          <th className={th('text-left text-amber-600 dark:text-amber-400 w-24')}><BotonOrden columna="pendientes" orden={orden} onAlternar={onAlternar}>Pendientes</BotonOrden></th>
          <th className={th('text-left text-emerald-600 dark:text-emerald-400 w-24')}><BotonOrden columna="disponibles" orden={orden} onAlternar={onAlternar}>Disponibles</BotonOrden></th>
        </tr>
      </thead>
      <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
        {filas.length === 0 ? (
          <tr>
            <td colSpan={8} className="px-6 py-10 text-center text-sm text-gray-500">No hay filas para mostrar.</td>
          </tr>
        ) : (
          enTabla.map((fila) => {
            const { b, e } = fila;
            const clave = claveDe(fila);
            const desplegada = abierta === clave;
            return (
              <React.Fragment key={clave}>
                <tr onClick={() => setAbierta(desplegada ? null : clave)} title="Ver los contratos con esta empresa" className="hover:bg-gray-50 dark:hover:bg-gray-800/50 cursor-pointer">
                  <td className="px-4 py-3 text-sm font-semibold text-gray-900 dark:text-gray-100 whitespace-nowrap">
                    <FontAwesomeIcon icon={desplegada ? faChevronDown : faChevronRight} className="h-3 w-3 text-gray-400 mr-2" />
                    {e ? e.nombre : <span className="text-gray-400 font-normal">Sin empresa</span>}
                    {e && e.fuente === 'arca' && <span className="ml-2 px-1.5 py-0.5 rounded text-[9px] uppercase font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300" title="Según las relaciones laborales registradas en ARCA">ARCA</span>}
                    {e && e.tieneRelacionAbierta && <span className="ml-1 px-1.5 py-0.5 rounded text-[9px] uppercase font-bold bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300">activa</span>}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="text-sm font-medium text-gray-900 dark:text-white">
                      {b.firstName} {b.lastName}
                    </div>
                    <div className="text-xs text-gray-500">{b.email} · ingreso {formatDate(b.hireDate)}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-600 dark:text-gray-400 whitespace-nowrap">{e ? `${e.texto} (${e.dias.toLocaleString('es-AR')} días)` : '—'}</td>
                  {/* Todos los contratos de ARCA con esta empleadora, del más nuevo al más viejo. */}
                  <td className="px-4 py-3 text-xs text-gray-700 dark:text-gray-300 align-top">
                    {(() => {
                      const rel = relacionesDe(fila);
                      if (rel === 'cargando') return <span className="text-gray-400"><FontAwesomeIcon icon={faSpinner} spin /> Cargando…</span>;
                      if (rel === 'error') return <span className="text-red-600">No se pudieron leer.</span>;
                      if (!b.cuil) return <span className="text-gray-400">Sin CUIL</span>;
                      if (rel.length === 0) return <span className="text-gray-400">—</span>;
                      const MAX = 6;
                      return (
                        <div className="flex flex-col gap-0.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">{rel.length} {rel.length === 1 ? 'contrato' : 'contratos'}</span>
                          {rel.slice(0, MAX).map((r, i) => (
                            <span key={`${r.fechaInicio}-${i}`} className="whitespace-nowrap">
                              <FontAwesomeIcon icon={faFileContract} className="h-2.5 w-2.5 text-gray-400 mr-1" />
                              {fechaCorta(r.fechaInicio)} → {r.fechaFin ? fechaCorta(r.fechaFin) : <span className="text-green-600 font-semibold">abierta</span>}
                              {r.modalidadContrato && <span className="text-gray-500"> · {r.modalidadContrato.length > 38 ? `${r.modalidadContrato.slice(0, 38)}…` : r.modalidadContrato}</span>}
                            </span>
                          ))}
                          {rel.length > MAX && <span className="text-[11px] text-gray-500">+{rel.length - MAX} más · click en la fila para verlos todos</span>}
                        </div>
                      );
                    })()}
                  </td>
                  <td className="px-4 py-3 text-center">{num(e?.totalAnnual ?? 0, 'border-violet-300 text-violet-700 dark:border-violet-700 dark:text-violet-300')}</td>
                  <td className="px-4 py-3 text-center">{num(e?.taken ?? 0, 'border-red-300 text-red-700 dark:border-red-700 dark:text-red-300')}</td>
                  <td className="px-4 py-3 text-center">{num(e?.pending ?? 0, 'border-amber-300 text-amber-700 dark:border-amber-700 dark:text-amber-300')}</td>
                  <td className="px-4 py-3 text-center">{num(e?.available ?? 0, 'border-emerald-300 text-emerald-700 dark:border-emerald-700 dark:text-emerald-300')}</td>
                </tr>
                {desplegada && (
                  <tr>
                    <td colSpan={8} className="p-0">
                      <DetalleContratosEmpresa fila={fila} arca={relacionesDe(fila)} />
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })
        )}
      </tbody>
    </TablaConEncabezadoFijo>
  );
};

const normalizarTipo = (s: string | null | undefined) => (s || "").trim().toLowerCase();

export const UserVacationManagementTab: React.FC = () => {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  /*
    ARRANCA EN EL PERÍODO DE LA CAMPAÑA ACTIVA (11/12/2026): la campaña 2026/2027 sigue en enero y febrero, y ahí el año
    de hoy ya no es el suyo. Se averigua antes de pedir los saldos, para no calcular el tenant entero dos veces.
  */
  const [periodoListo, setPeriodoListo] = useState(false);
  /*
    SE ELIGE LA CAMPAÑA (13/12/2026, pedido del usuario: «en Gestión por usuario se debería elegir la campaña»). Los
    saldos y los Días Extra / Días Empresa se guardan por el AÑO de la campaña: elegir una campaña fija `selectedYear`.
    Dos campañas del mismo año comparten esos datos. Sin poder leer las campañas (no admin), queda el selector de años.
  */
  const [campanias, setCampanias] = useState<{ _id: string; nombre: string; anio: number; estado: string; createdAt: string }[] | null>(null);
  const [campaniaElegidaId, setCampaniaElegidaId] = useState<string>("");
  const navigate = useNavigate();
  useEffect(() => {
    campaniasVacacionesAPI
      .listar()
      .then((cs) => {
        setCampanias(cs);
        const activas = cs.filter((c) => c.estado === "lanzada").map((c) => c.anio);
        // La lanzada; si no hay, la del año; si tampoco, la más reciente. Sin campañas, el año de hoy.
        const masReciente = [...cs].sort((x, y) => y.anio - x.anio || String(y.createdAt).localeCompare(String(x.createdAt)))[0];
        const anio = activas.length ? (activas.includes(currentYear) ? currentYear : Math.max(...activas)) : cs.some((c) => c.anio === currentYear) ? currentYear : masReciente?.anio ?? currentYear;
        if (anio !== currentYear) setSelectedYear(anio);
        const delAnio = cs.filter((c) => c.anio === anio).sort((a, b) => Number(b.estado === "lanzada") - Number(a.estado === "lanzada") || String(b.createdAt).localeCompare(String(a.createdAt)));
        if (delAnio[0]) setCampaniaElegidaId(delAnio[0]._id);
      })
      .catch(() => undefined)
      .finally(() => setPeriodoListo(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [balances, setBalances] = useState<UserVacationBalance[]>([]);
  const [filteredBalances, setFilteredBalances] = useState<UserVacationBalance[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [projects, setProjects] = useState<Project[]>([]);
  const [roleFrames, setRoleFrames] = useState<RoleFrameItem[]>([]);
  const [contractTypes, setContractTypes] = useState<string[]>([]);
  // Nombres de los tipos de contrato ACTIVOS del catálogo (Configuración → Contratos). El filtro «Contrato» sólo
  // ofrece esos (09/12/2026, pedido del usuario: aparecían tipos inactivos). null = todavía no se leyó.
  const [tiposActivos, setTiposActivos] = useState<Set<string> | null>(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [selectedProject, setSelectedProject] = useState<string>("");
  const [selectedRoleFrame, setSelectedRoleFrame] = useState<string>("");
  // Varios tipos a la vez, con badges (10/12/2026, pedido del usuario); vacío = todos.
  const [selectedContract, setSelectedContract] = useState<string[]>([]);
  const [selectedStatus, setSelectedStatus] = useState<string>("active");
  // Vigencia del contrato que se muestra en la columna «Contrato» (09/12/2026): "" = todas.
  const [selectedVigencia, setSelectedVigencia] = useState<string>("");

  // Editing state: userId -> edited fields
  const [editedValues, setEditedValues] = useState<Record<string, { totalAnnual?: number; taken?: number; pending?: number; available?: number }>>({});
  // Los días extra son de la campaña del período (no del saldo cargado a mano), así que se guardan aparte.
  const [editedExtras, setEditedExtras] = useState<Record<string, number>>({});
  /*
    EL SWITCH «USAR DÍAS EMPRESA» (10/12/2026, pedido del usuario): por persona, el total anual sale de «Días Empresa»
    en vez de la empresa de cómputo. Se guarda al tocarlo, en la campaña del período (11/12/2026, como los días extra), y se
    vuelven a leer los saldos, que los calcula el server.
  */
  const [cambiandoDiasEmpresa, setCambiandoDiasEmpresa] = useState<string | null>(null);
  const cambiarUsarDiasEmpresa = async (b: UserVacationBalance, usar: boolean) => {
    const r = await sweetAlert.confirm(
      usar ? "¿Forzar Días Empresa como total?" : "¿Volver a la empresa de cómputo?",
      usar
        ? `El total anual de ${b.firstName} ${b.lastName} queda igual, pero sus disponibles pasan a contarse con la antigüedad de todas las empresas sumada (${b.diasEmpresa?.ley ?? 0} días por ley), sólo en «${b.campania}». Es lo que va a ver en la app y lo que puede pedir.`
        : `Los disponibles de ${b.firstName} ${b.lastName} vuelven a contarse con el total anual (empresa de cómputo) en «${b.campania}».`,
      usar ? "Forzar" : "Volver",
    );
    if (!r.isConfirmed) return;
    setCambiandoDiasEmpresa(b.userId);
    try {
      await vacationsAPI.guardarDiasDeCampania(selectedYear, [{ userId: b.userId, usarDiasEmpresa: usar }]);
      // Sólo los saldos: sin borrar lo que se esté editando en otras filas (loadBalances lo limpia).
      setBalances(await vacationsAPI.getUsersBalance(selectedYear));
    } catch (e: any) {
      console.error("Error al guardar usarDiasEmpresa:", e);
      sweetAlert.error("No se pudo", e?.response?.data?.error || "No se pudo guardar el cambio. Probá de nuevo.");
    } finally {
      setCambiandoDiasEmpresa(null);
    }
  };
  const [submitting, setSubmitting] = useState(false);
  const [openInfo, setOpenInfo] = useState(false);
  /**
   * «acumulado» (una fila por persona, todas sus empresas juntas), «todas» (una fila por persona y
   * empresa) o «cuit:<cuit>» (sólo esa empresa). Las pestañas de empresas salen del catálogo de Empresas.
   */
  const [vista, setVista] = useState<string>('acumulado');
  const [empresasTabs, setEmpresasTabs] = useState<Array<{ cuit: string; nombre: string }>>([]);
  useEffect(() => {
    cachedFetch(CLAVE_CACHE_EMPRESAS, () => companiesAPI.list())
      .then((lista) => setEmpresasTabs(lista.map((e) => ({ cuit: String(e.cuit || '').replace(/\D/g, ''), nombre: e.razonSocial })).filter((e) => e.cuit.length === 11).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))))
      .catch(() => setEmpresasTabs([]));
  }, []);
  const [openInfoExtra, setOpenInfoExtra] = useState(false);
  /** La persona cuya cuenta de antigüedad se está mirando. */
  const [antiguedadDe, setAntiguedadDe] = useState<UserVacationBalance | null>(null);
  /** La persona cuyos roles empresa se están mirando (cuando tiene más de uno, la celda sólo dice cuántos). */
  const [rolesDeQuien, setRolesDeQuien] = useState<UserVacationBalance | null>(null);
  /**
   * Página que se está viendo. Son 1573 personas: dibujarlas todas son 1573 filas con cinco inputs
   * cada una —casi ocho mil campos— y el navegador se arrastra al tipear en cualquiera de ellos.
   *
   * Los cambios sin guardar NO se pierden al cambiar de página: `editedValues` y `editedExtras` están
   * indexados por `userId` y `handleSaveAll` recorre esos mapas, no lo que está dibujado. Se puede
   * editar en la página 1, saltar a la 7, editar ahí y guardar las dos cosas de una.
   */
  const [pagina, setPagina] = useState(1);
  // El buscador y los filtros quedan fijos debajo del encabezado de Vacaciones; la tabla pega el suyo debajo (ver `BarraFija`).
  const barra = useBarraFija();
  /*
    UNA COLUMNA POR EMPLEADORA EN «ACUMULADO» (10/11/2026). Las columnas son las empresas del catálogo
    (las mismas de las pestañas). Si alguien trabajó para una que no está ahí —un CUIT sin cargar— no
    se pierde: aparece una columna «Otras empresas», que sólo se dibuja si hace falta.
  */
  const cuitsDelCatalogo = useMemo(() => new Set(empresasTabs.map((e) => e.cuit)), [empresasTabs]);
  const otrasEmpresasDe = (b: UserVacationBalance) => (b.porEmpresa || []).filter((e) => e.nombre !== 'Sin empresa' && !cuitsDelCatalogo.has(e.cuit));
  const hayOtrasEmpresas = useMemo(() => balances.some((b) => (b.porEmpresa || []).some((e) => e.nombre !== 'Sin empresa' && !cuitsDelCatalogo.has(e.cuit))), [balances, cuitsDelCatalogo]);

  useEffect(() => {
    loadFilters();
  }, []);

  useEffect(() => {
    if (periodoListo) loadBalances();
  }, [selectedYear, periodoListo]);

  useEffect(() => {
    filterBalances();
    // Volver a la 1 al cambiar un filtro: quedarse en la página 7 de un resultado de 3 páginas es una
    // tabla vacía que parece "no hay nadie".
    setPagina(1);
  }, [balances, searchTerm, selectedProject, selectedRoleFrame, selectedContract, selectedVigencia, selectedStatus]);

  const loadFilters = async () => {
    try {
      const [projectsData, roleFramesData] = await Promise.all([
        projectsAPI.listAll(),
        roleFrameAPI.list(),
      ]);
      setProjects(projectsData);
      setRoleFrames(roleFramesData);
    } catch (error) {
      console.error("Error loading filters:", error);
    }
    try {
      const catalogo = await cachedFetch(CLAVE_CACHE_TIPOS_CONTRATO, () => contratosAPI.list());
      setTiposActivos(new Set(catalogo.filter((c) => c.isActive !== false).map((c) => normalizarTipo(c.name))));
    } catch (error) {
      console.error("Error loading contract types:", error);
    }
  };

  const loadBalances = async () => {
    setLoading(true);
    try {
      const data = await vacationsAPI.getUsersBalance(selectedYear);
      setBalances(data);

      const contractsSet = new Set<string>();
      data.forEach((b) => {
        const cType = getActiveContractType(b);
        if (cType) contractsSet.add(cType);
      });
      setContractTypes(Array.from(contractsSet).sort());
      setEditedValues({}); // Clear edits on year change
      setEditedExtras({});
    } catch (error) {
      console.error("Error loading balances:", error);
      sweetAlert.error("Error", "No se pudieron cargar los balances de vacaciones");
    } finally {
      setLoading(false);
    }
  };

  /**
   * EL CONTRATO QUE RIGE HOY, con el mismo criterio que el resto de la plataforma.
   *
   * Antes esto recorría todos los contratos de todos los proyectos y se quedaba con el ÚLTIMO que
   * encontraba sin fecha de baja vencida — o sea, con el último del recorrido, que depende del orden en
   * que estén guardados y no de cuál manda. `getContratoActivo` es la regla única: entre los vigentes
   * gana el de tiempo indeterminado, después el más reciente, y si no hay ninguno vigente, el más
   * reciente de todos (para poder mostrarlo como NO VIGENTE en vez de esconderlo).
   *
   * Se juntan los contratos de TODOS los proyectos antes de elegir: una persona puede tener varias
   * filas de `UserProject` con parte de sus contratos en cada una, y elegir dentro de cada una por
   * separado devuelve un contrato que la vista de al lado ya descartó.
   */
  const contratoQueRige = (balance: UserVacationBalance): any | null => {
    // Lo elige el server con esta misma función (ver `routes/vacations.ts`). El `??` deja andando
    // cualquier respuesta vieja que todavía traiga los vínculos.
    if (balance.contratoQueRige !== undefined) return balance.contratoQueRige;
    const todos: any[] = [];
    for (const p of balance.metadata?.projects || []) {
      for (const c of (p as any)?.contracts || []) todos.push(c);
    }
    return getContratoActivo(todos);
  };

  const getActiveContractType = (balance: UserVacationBalance): string | null => {
    const c = contratoQueRige(balance);
    return c ? c.nombre_contrato || c.tipo_contrato || null : null;
  };

  // Misma regla que el server (`rolDelMiembroHoy`): el rol del EQUIPO donde rige su contrato.
  const getActiveRoleFrame = (balance: UserVacationBalance): string => {
    if (balance.rolEmpresa) return balance.rolEmpresa;
    return rolDelMiembroHoy((balance.metadata?.projects || []) as any[], new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' })) || 'Sin rol empresa';
  };

  /**
   * Los roles empresa, de a uno. La lista la manda el server (`rolesEmpresa`); con uno anterior se
   * parte el texto por «, », que es como los unía.
   */
  const rolesDe = (balance: UserVacationBalance): string[] => {
    if (balance.rolesEmpresa) return balance.rolesEmpresa;
    const texto = getActiveRoleFrame(balance);
    return texto && texto !== 'Sin rol empresa' ? texto.split(', ').map((r) => r.trim()).filter(Boolean) : [];
  };

  const filterBalances = () => {
    let result = balances;

    if (searchTerm) {
      const lowerTerm = searchTerm.toLowerCase();
      // También por CUIT, con o sin guiones (desde tres dígitos, para que «20» no traiga a media lista).
      const digitos = searchTerm.replace(/\D/g, '');
      result = result.filter((b) => 
        b.firstName?.toLowerCase().includes(lowerTerm) || 
        b.lastName?.toLowerCase().includes(lowerTerm) || 
        b.email.toLowerCase().includes(lowerTerm) ||
        (digitos.length >= 3 && (b.cuil || '').includes(digitos))
      );
    }

    if (selectedProject) {
      result = result.filter((b) => {
        const userProjectIds = b.projectIds || [];
        return userProjectIds.includes(selectedProject);
      });
    }

    if (selectedRoleFrame) {
      result = result.filter((b) => {
        // Los vínculos de la persona, ya recortados a lo que el filtro mira (ver `rolesFrame`).
        const userMetaProjects = b.rolesFrame ?? b.metadata?.projects ?? [];
        const rf = roleFrames.find((r) => r._id === selectedRoleFrame);
        if (rf) {
          return userMetaProjects.some((mp: any) => 
            mp.rol_frame_id == rf.externalId || 
            mp.rol_frame_id == rf.data?.rol?.id || 
            mp.nombre_rol_frame === rf.name
          );
        }
        return false;
      });
    }

    if (selectedContract.length > 0) {
      result = result.filter((b) => {
        const tipo = getActiveContractType(b);
        return !!tipo && selectedContract.includes(tipo);
      });
    }

    if (selectedVigencia) {
      // Misma regla que el badge VIGENTE / NO VIGENTE de la columna «Contrato».
      result = result.filter((b) => {
        const c = contratoQueRige(b);
        if (selectedVigencia === "sin") return !c;
        if (!c) return false;
        return selectedVigencia === "vigente" ? esContratoVigente(c) : !esContratoVigente(c);
      });
    }

    if (selectedStatus) {
      result = result.filter((b) => {
        const isUserActive = b.metadata?.activo !== false;
        if (selectedStatus === "active") return isUserActive;
        if (selectedStatus === "inactive") return !isUserActive;
        return true; // "all"
      });
    }

    setFilteredBalances(result);
  };

  const handleFieldChange = (userId: string, field: "totalAnnual" | "taken" | "pending" | "available", value: string) => {
    const numValue = value === "" ? 0 : parseInt(value);
    if (isNaN(numValue) || numValue < 0) return;

    setEditedValues((prev) => {
      const userEdits = { ...(prev[userId] || {}) };
      userEdits[field] = numValue;

      // Auto-calculate available if totalAnnual, taken, or pending changes
      const balance = balances.find((b) => b.userId === userId);
      if (balance && field !== "available") {
        // Con «Días Empresa» forzado los disponibles se cuentan sobre esa base, no sobre el total anual (10/12/2026).
        const forzado = balance.usarDiasEmpresa && balance.baseDisponibles != null;
        if (forzado && field === "totalAnnual") return { ...prev, [userId]: userEdits };
        const t = forzado ? balance.baseDisponibles! : userEdits.totalAnnual ?? balance.display.totalAnnual;
        const tk = userEdits.taken ?? balance.display.taken;
        const p = userEdits.pending ?? balance.display.pending;
        userEdits.available = Math.max(0, t - tk - p);
      }

      return { ...prev, [userId]: userEdits };
    });
  };

  const hasRowChanges = (balance: UserVacationBalance) => {
    const edits = editedValues[balance.userId];
    if (!edits) return false;

    return (
      (edits.totalAnnual !== undefined && edits.totalAnnual !== balance.display.totalAnnual) ||
      (edits.taken !== undefined && edits.taken !== balance.display.taken) ||
      (edits.pending !== undefined && edits.pending !== balance.display.pending) ||
      (edits.available !== undefined && edits.available !== balance.display.available)
    );
  };

  const handleExtraChange = (userId: string, value: string) => {
    const numValue = value === "" ? 0 : parseInt(value);
    if (isNaN(numValue) || numValue < 0) return;
    setEditedExtras((prev) => ({ ...prev, [userId]: numValue }));
  };

  const hasExtraChange = (balance: UserVacationBalance) => {
    const editado = editedExtras[balance.userId];
    return editado !== undefined && editado !== (balance.extraVacationDays || 0);
  };

  const hasAnyChanges =
    Object.keys(editedValues).some((userId) => {
      const balance = balances.find((b) => b.userId === userId);
      return balance && hasRowChanges(balance);
    }) ||
    Object.keys(editedExtras).some((userId) => {
      const balance = balances.find((b) => b.userId === userId);
      return balance && hasExtraChange(balance);
    });

  const handleSaveAll = async () => {
    if (!hasAnyChanges) return;

    setSubmitting(true);
    try {
      const updates = Object.entries(editedValues)
        .map(([userId, edits]) => {
          const balance = balances.find((b) => b.userId === userId);
          if (!balance || !hasRowChanges(balance)) return null;

          return {
            userId,
            year: selectedYear,
            totalAnnual: edits.totalAnnual ?? balance.display.totalAnnual,
            taken: edits.taken ?? balance.display.taken,
            pending: edits.pending ?? balance.display.pending,
            available: edits.available ?? balance.display.available,
          };
        })
        .filter(Boolean);

      // Los días extra se guardan en la campaña del período, no como override del año: si se guardaran como
      // override del Total Anual quedarían congelados y el beneficio dejaría de recalcularse.
      const extras = Object.entries(editedExtras).filter(([userId]) => {
        const balance = balances.find((b) => b.userId === userId);
        return balance && hasExtraChange(balance);
      });

      if (updates.length > 0) await vacationsAPI.saveUsersBalance(updates);
      if (extras.length > 0) await vacationsAPI.guardarDiasDeCampania(selectedYear, extras.map(([userId, diasExtra]) => ({ userId, diasExtra })));

      sweetAlert.success("Cambios guardados correctamente");
      loadBalances();
    } catch (error: any) {
      console.error("Error saving user vacation balances:", error);
      sweetAlert.error("Error", error?.response?.data?.error || "No se pudieron guardar los cambios");
    } finally {
      setSubmitting(false);
    }
  };

  /*
    ORDEN COMO UN DATATABLES: cualquier encabezado ordena ascendente, descendente o quita el orden
    (`BotonOrden`). Se ordena el total filtrado y recién después se corta la página, igual que el filtro.
  */
  const ordenAcumulado = useOrdenTabla(filteredBalances, {
    ...Object.fromEntries(empresasTabs.map((e) => [`emp:${e.cuit}`, (b: UserVacationBalance) => deLaEmpresa(b, e.cuit)?.totalAnnual ?? -1])),
    usuario: (b: UserVacationBalance) => `${b.lastName || ''} ${b.firstName || ''}`.trim(),
    diasEmpresa: (b: UserVacationBalance) => b.diasEmpresa?.ley ?? -1,
    cuit: (b: UserVacationBalance) => b.cuil || '',
    ingreso: (b: UserVacationBalance) => b.hireDate || '',
    antiguedad: (b: UserVacationBalance) => b.antiguedad?.dias ?? 0,
    rol: (b: UserVacationBalance) => getActiveRoleFrame(b),
    contrato: (b: UserVacationBalance) => contratoQueRige(b)?.nombre_contrato || '',
    total: (b: UserVacationBalance) => b.display.totalAnnual,
    tomados: (b: UserVacationBalance) => b.display.taken,
    pendientes: (b: UserVacationBalance) => b.display.pending,
    disponibles: (b: UserVacationBalance) => b.display.available,
    extra: (b: UserVacationBalance) => b.extraVacationDays ?? 0,
  });
  // Las filas por empresa: todas, o sólo las de la empresa de la pestaña (quien no trabajó para ella no aparece).
  const cuitDeLaVista = vista.startsWith('cuit:') ? vista.slice(5) : '';
  const filasEmpresa = useMemo<FilaEmpresa[]>(
    () => filteredBalances.flatMap((b): FilaEmpresa[] => (b.porEmpresa && b.porEmpresa.length > 0 ? b.porEmpresa.map((e) => ({ b, e })) : cuitDeLaVista ? [] : [{ b, e: null }])).filter(({ e }) => !cuitDeLaVista || e?.cuit === cuitDeLaVista),
    [filteredBalances, cuitDeLaVista],
  );
  const ordenEmpresa = useOrdenTabla(filasEmpresa, {
    empresa: (f: FilaEmpresa) => f.e?.nombre || '',
    usuario: (f: FilaEmpresa) => `${f.b.lastName || ''} ${f.b.firstName || ''}`.trim(),
    antiguedad: (f: FilaEmpresa) => f.e?.dias ?? 0,
    total: (f: FilaEmpresa) => f.e?.totalAnnual ?? 0,
    tomados: (f: FilaEmpresa) => f.e?.taken ?? 0,
    pendientes: (f: FilaEmpresa) => f.e?.pending ?? 0,
    disponibles: (f: FilaEmpresa) => f.e?.available ?? 0,
  });
  // Cambiar de pestaña vuelve a la primera página: la cuenta de filas es otra.
  useEffect(() => { setPagina(1); }, [vista]);

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "N/A";
    try {
      const [y, m, d] = dateStr.split("-");
      return `${d}/${m}/${y}`;
    } catch {
      return dateStr;
    }
  };

  const yearsOptions = [];
  for (let y = currentYear - 2; y <= currentYear + 4; y++) {
    yearsOptions.push(y);
  }

  /*
    Los filtros y el buscador trabajan SIEMPRE sobre el total y recién después se corta la página. Al
    revés —filtrar dentro de la página— el buscador contestaría "no hay nadie" sobre gente que sí está.

    La página se acota acá y no en el `setPagina`: si un filtro deja menos páginas que la que se estaba
    mirando, esto la trae a la última que existe en vez de dibujar una tabla vacía.
  */
  const esPorEmpresa = vista !== 'acumulado';
  // La campaña del período (la misma en todas las filas): da el título de Días Empresa y Días Extra.
  const campaniaDelPeriodo = balances[0]?.campania || null;
  const totalItems = esPorEmpresa ? ordenEmpresa.ordenados.length : ordenAcumulado.ordenados.length;
  const totalPaginas = Math.max(1, Math.ceil(totalItems / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const balancesDeLaPagina = ordenAcumulado.ordenados.slice((paginaActual - 1) * POR_PAGINA, paginaActual * POR_PAGINA);
  const { filas: balancesEnTabla, todas: todosLosBalances } = useTodasLasFilas(balancesDeLaPagina, () => ordenAcumulado.ordenados);
  // Después de TODOS los hooks (13/12/2026): con el return antes de useTodasLasFilas, al terminar de cargar había un hook más y la pantalla se rompía.
  if (loading) {
    return <LoadingSpinner message="Cargando balances de vacaciones..." />;
  }
  const filasEmpresaDeLaPagina = ordenEmpresa.ordenados.slice((paginaActual - 1) * POR_PAGINA, paginaActual * POR_PAGINA);

  /*
    EL PERÍODO VA CON LOS FILTROS (10/11/2026): es lo primero de la fila donde se ven los aplicados, y
    esa fila queda fija con el buscador. Arriba a la derecha del título se perdía al scrollear, y para
    cambiar de año había que volver al principio de la lista.
  */
  const ordenCampanias = [...(campanias || [])].sort((a, b) => b.anio - a.anio || String(b.createdAt).localeCompare(String(a.createdAt)));
  const campaniaElegida = ordenCampanias.find((c) => c._id === campaniaElegidaId && c.anio === selectedYear) || ordenCampanias.find((c) => c.anio === selectedYear) || null;
  const selectorDePeriodo = campanias && campanias.length ? (
    <label className="inline-flex items-center gap-2 px-3 py-1 rounded text-sm font-medium border bg-gray-50 dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300">
      <FontAwesomeIcon icon={faCalendarAlt} className="text-blue-500 dark:text-blue-400" />
      Campaña:
      <select
        value={campaniaElegida ? `c:${campaniaElegida._id}` : ""}
        onChange={(e) => {
          if (e.target.value === "crear") {
            navigate("/vacations/campania");
            return;
          }
          const [tipo, valor] = [e.target.value.slice(0, 1), e.target.value.slice(2)];
          if (tipo === "c") {
            const c = ordenCampanias.find((x) => x._id === valor);
            if (!c) return;
            setCampaniaElegidaId(c._id);
            setSelectedYear(c.anio);
          } else {
            setCampaniaElegidaId("");
            setSelectedYear(parseInt(valor));
          }
        }}
        title="Los saldos, los Días Extra y Días Empresa son del año de la campaña"
        className="bg-transparent border-none py-0.5 pl-0 text-sm font-bold text-blue-600 dark:text-blue-400 focus:ring-0 focus:outline-none"
      >
        {ordenCampanias.map((c) => (
          <option key={c._id} value={`c:${c._id}`} className="bg-white dark:bg-gray-800 text-gray-900 dark:text-white">
            {c.nombre}
            {c.estado === "lanzada" ? " · lanzada" : c.estado === "cerrada" ? " · cerrada" : " · borrador"}
          </option>
        ))}
        {/* Sin la campaña que hace falta, se crea (13/12/2026, pedido del usuario): lleva a Vacaciones › Campaña. */}
        <option value="crear" className="bg-white dark:bg-gray-800 text-blue-600 dark:text-blue-400">＋ Crear campaña</option>
      </select>
    </label>
  ) : campanias ? (
    // No hay ninguna campaña: en vez de elegir un año, crearla (13/12/2026, pedido del usuario).
    <button type="button" onClick={() => navigate("/vacations/campania")} title="Los Días Extra y Días Empresa son de una campaña: creala en Vacaciones › Campaña" className="inline-flex items-center gap-2 px-3 py-1 rounded text-sm font-semibold border bg-amber-50 dark:bg-amber-900/20 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40">
      <FontAwesomeIcon icon={faCalendarAlt} />
      Sin campaña · Crear campaña
    </button>
  ) : (
    <label className="inline-flex items-center gap-2 px-3 py-1 rounded text-sm font-medium border bg-gray-50 dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300">
      <FontAwesomeIcon icon={faCalendarAlt} className="text-blue-500 dark:text-blue-400" />
      Período Anual:
      <select
        value={selectedYear}
        onChange={(e) => setSelectedYear(parseInt(e.target.value))}
        className="bg-transparent border-none py-0.5 pl-0 text-sm font-bold text-blue-600 dark:text-blue-400 focus:ring-0 focus:outline-none"
      >
        {yearsOptions.map((y) => (
          <option key={y} value={y} className="bg-white dark:bg-gray-800 text-gray-900 dark:text-white">
            {y}
          </option>
        ))}
      </select>
    </label>
  );

  /*
    SIN TARJETA NI «VENTANA» (10/11/2026, pedido del usuario). La lista iba dentro de una tarjeta con
    la barra de «Guardar Cambios» pegada abajo todo el tiempo: entre el encabezado y esa barra quedaba
    una franja de tres filas, y se leía como una ventana con alto propio aunque la que scrolleaba era
    la página. Ahora va suelta sobre la página, como las Solicitudes, de a 50 con el paginador; y la
    barra de Guardar sólo se pega abajo cuando hay cambios sin guardar.
  */
  return (
    <div style={barra.raiz}>
      <div className="flex items-center gap-4 mb-2">
        <div className="flex items-center gap-2">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Gestión de Vacaciones por Usuario ({filteredBalances.length})</h3>
          <button type="button" onClick={() => setOpenInfo(true)} title="Cómo se usa esta tabla" className="text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-300">
            <FontAwesomeIcon icon={faCircleInfo} className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Los filtros van en el modal de «Filtros», el mismo control que en Usuarios y Pedidos: eran
          cinco selects ocupando una fila entera, y lo aplicado no se veía al scrollear la tabla.
          Ahora queda como badges con su X. */}
      <div ref={barra.ref} className={`${CLASE_BARRA_FIJA} mb-4`}>
        <SearchAndFilters
          antesDeLosFiltros={selectorDePeriodo}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          searchPlaceholder="Buscar usuario..."
          selectFilters={[
            {
              label: "Proyecto",
              value: selectedProject,
              onChange: setSelectedProject,
              placeholder: "Todos los Proyectos",
              options: soloSeleccionables(projects, [selectedProject]).map((p) => ({ value: p._id, label: p.name })),
            },
            {
              label: "Rol Empresa",
              value: selectedRoleFrame,
              onChange: setSelectedRoleFrame,
              placeholder: "Todos los Roles Empresa",
              options: roleFrames.map((rf) => ({ value: rf._id, label: rf.name })),
            },
            {
              label: "Vigencia del contrato",
              value: selectedVigencia,
              onChange: setSelectedVigencia,
              placeholder: "Vigentes y no vigentes",
              options: [
                { value: "vigente", label: "Vigente" },
                { value: "no_vigente", label: "No vigente" },
                { value: "sin", label: "Sin contrato" },
              ],
            },
          ]}
          multiSelectFilters={[
            {
              label: "Contrato",
              values: selectedContract,
              onChange: setSelectedContract,
              placeholder: "Todos los Contratos",
              // Sólo los tipos activos; los elegidos se conservan aunque no lo estén, para no cambiarlos por debajo.
              options: contractTypes
                .filter((c) => !tiposActivos || tiposActivos.has(normalizarTipo(c)) || selectedContract.includes(c))
                .map((c) => ({ value: c, label: c })),
            },
          ]}
          radioFilters={[
            {
              label: "Estado de usuarios",
              value: selectedStatus,
              onChange: setSelectedStatus,
              options: [
                { value: "active", label: "Solo Activos" },
                { value: "inactive", label: "Solo Inactivos" },
                { value: "all", label: "Todos (Activos e Inactivos)" },
              ],
            },
          ]}
        />
      </div>

      {/*
        UNA SOLA BARRA VERTICAL: la de la página. El encabezado de la tabla queda pegado debajo del header
        con `TablaConEncabezadoFijo`; antes la tabla tenía un alto calculado y scroll propio, y la cuenta de
        lo que había debajo (paginador, barra de Guardar) se desajustaba y aparecía una segunda barra.
      */}
      {/*
        DOS VISTAS DE LA MISMA CUENTA (pedido del 17/10/2026). «Acumulado» es la de siempre: una fila por
        persona con todas sus empleadoras juntas (y, al inicio, cuáles son). «Por empresa» abre esa fila
        en una por empleadora —antigüedad en ESA empresa, sus días por ley y las vacaciones tomadas con
        ella— para poder compararlas. La por empresa es de lectura: lo que se edita es el acumulado.
      */}
      <div className="flex items-center gap-1 border-b border-gray-200 dark:border-gray-700 mb-4">
        {[['acumulado', 'Acumulado'], ['todas', 'Todas'], ...empresasTabs.map((e) => [`cuit:${e.cuit}`, e.nombre])].map(([k, rotulo]) => (
          <button key={k} type="button" onClick={() => setVista(k)} className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap ${vista === k ? 'border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400' : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300'}`}>
            {rotulo}
          </button>
        ))}
        <span className="ml-auto text-[11px] text-gray-500 dark:text-gray-400 pb-1 whitespace-nowrap">{vista === 'acumulado' ? 'Total vigente (empresa de cómputo); editable.' :'Una fila por persona y empresa; sólo lectura. Click en una fila para ver sus contratos.'}</span>
      </div>

      {esPorEmpresa ? (
        <TablaPorEmpresa filas={filasEmpresaDeLaPagina} filasCompletas={ordenEmpresa.ordenados} orden={ordenEmpresa.orden} onAlternar={ordenEmpresa.alternar} formatDate={formatDate} />
      ) : (
      <TablaConEncabezadoFijo todasLasFilas={todosLosBalances} className="rounded border border-gray-200 dark:border-gray-700 mb-6" tabla="min-w-full divide-y divide-gray-200 dark:divide-gray-700 relative">
        <thead className="bg-gray-50 dark:bg-gray-800 shadow-sm">
          <tr>
            {/* USUARIO FIJO A LA IZQUIERDA (10/12/2026, pedido del usuario): angosta y con el nombre en varias líneas. */}
            <th rowSpan={2} className="sticky left-0 z-[15] w-56 min-w-[14rem] max-w-[14rem] px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider bg-gray-50 dark:bg-gray-900"><BotonOrden columna="usuario" orden={ordenAcumulado.orden} onAlternar={ordenAcumulado.alternar}>Usuario</BotonOrden></th>
            <th rowSpan={2} className="px-6 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider bg-gray-50 dark:bg-gray-900"><BotonOrden columna="cuit" orden={ordenAcumulado.orden} onAlternar={ordenAcumulado.alternar}>CUIT</BotonOrden></th>
            <th rowSpan={2} className="px-6 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider bg-gray-50 dark:bg-gray-900"><span className="inline-flex items-center gap-2"><BotonOrden columna="ingreso" orden={ordenAcumulado.orden} onAlternar={ordenAcumulado.alternar}>Ingreso</BotonOrden><span className="text-gray-300">/</span><BotonOrden columna="antiguedad" orden={ordenAcumulado.orden} onAlternar={ordenAcumulado.alternar}>Antigüedad</BotonOrden></span></th>
            {/* Una columna por empleadora: los días que le corresponden por su antigüedad en ella. */}
            {empresasTabs.map((e) => (
              <th rowSpan={2} key={e.cuit} title={`Días que le corresponden por su antigüedad en ${e.nombre}`} className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900 text-violet-600 dark:text-violet-400"><BotonOrden columna={`emp:${e.cuit}`} orden={ordenAcumulado.orden} onAlternar={ordenAcumulado.alternar}>{e.nombre}</BotonOrden></th>
            ))}
            {hayOtrasEmpresas && <th rowSpan={2} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900">Otras empresas</th>}
            <th rowSpan={2} className="px-6 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider bg-gray-50 dark:bg-gray-900"><BotonOrden columna="rol" orden={ordenAcumulado.orden} onAlternar={ordenAcumulado.alternar}>Rol Empresa</BotonOrden></th>
            <th rowSpan={2} className="px-6 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider bg-gray-50 dark:bg-gray-900"><BotonOrden columna="contrato" orden={ordenAcumulado.orden} onAlternar={ordenAcumulado.alternar}>Contrato</BotonOrden></th>
            {/* DÍAS EMPRESA Y DÍAS EXTRA SON DE LA CAMPAÑA (11/12/2026, pedido del usuario): juntos, con su campaña de título. */}
            <th colSpan={2} title={campaniaDelPeriodo || `Creá la campaña ${selectedYear} en Vacaciones › Campaña para cargar estos días`} className={`px-4 pt-2 pb-1 text-center text-xs font-bold uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900 border-x border-b border-gray-200 dark:border-gray-700 ${campaniaDelPeriodo ? 'text-amber-600 dark:text-amber-400' : 'text-gray-400'}`}>{campaniaDelPeriodo ? campaniaElegida?.nombre || campaniaDelPeriodo : `Sin campaña ${selectedYear}/${selectedYear + 1}`}</th>
            <th rowSpan={2} className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider w-24 bg-gray-50 dark:bg-gray-900 text-violet-600 dark:text-violet-400"><BotonOrden columna="total" orden={ordenAcumulado.orden} onAlternar={ordenAcumulado.alternar}>Total Anual</BotonOrden></th>
            <th rowSpan={2} className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider w-24 bg-gray-50 dark:bg-gray-900 text-red-600 dark:text-red-400"><BotonOrden columna="tomados" orden={ordenAcumulado.orden} onAlternar={ordenAcumulado.alternar}>Tomados (Gozados)</BotonOrden></th>
            <th rowSpan={2} className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider w-24 bg-gray-50 dark:bg-gray-900 text-amber-600 dark:text-amber-400"><BotonOrden columna="pendientes" orden={ordenAcumulado.orden} onAlternar={ordenAcumulado.alternar}>Pendientes</BotonOrden></th>
            <th rowSpan={2} className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider w-24 bg-gray-50 dark:bg-gray-900 text-emerald-600 dark:text-emerald-400"><BotonOrden columna="disponibles" orden={ordenAcumulado.orden} onAlternar={ordenAcumulado.alternar}>Disponibles</BotonOrden></th>
          </tr>
          <tr>
            <th title="Los días por la Escala Legal (LCT N° 20.744) con la antigüedad de todas las empresas sumada" className="px-4 py-2 text-left text-xs font-semibold uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900 text-indigo-600 dark:text-indigo-400 border-l border-gray-200 dark:border-gray-700"><BotonOrden columna="diasEmpresa" orden={ordenAcumulado.orden} onAlternar={ordenAcumulado.alternar}>Días Empresa</BotonOrden></th>
            <th className="px-4 py-2 text-left text-xs font-semibold uppercase tracking-wider whitespace-nowrap bg-gray-50 dark:bg-gray-900 text-blue-600 dark:text-blue-400 border-r border-gray-200 dark:border-gray-700">
              <span className="inline-flex items-center gap-1.5">
                <BotonOrden columna="extra" orden={ordenAcumulado.orden} onAlternar={ordenAcumulado.alternar}>Días Extra</BotonOrden>
                <button type="button" onClick={() => setOpenInfoExtra(true)} title="Qué son los días extra" className="text-blue-500 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300">
                  <FontAwesomeIcon icon={faCircleInfo} className="h-3.5 w-3.5" />
                </button>
              </span>
            </th>
          </tr>
        </thead>
        <tbody className="bg-white dark:bg-gray-900 divide-y divide-gray-200 dark:divide-gray-700">
          {filteredBalances.length > 0 ? (
            balancesEnTabla.map((balance) => {
              const edits = editedValues[balance.userId] || {};
              const isModified = hasRowChanges(balance) || hasExtraChange(balance);

              const totalValue = edits.totalAnnual ?? balance.display.totalAnnual;
              const takenValue = edits.taken ?? balance.display.taken;
              const pendingValue = edits.pending ?? balance.display.pending;
              const availableValue = edits.available ?? balance.display.available;
              const extraValue = editedExtras[balance.userId] ?? balance.extraVacationDays ?? 0;

              return (
                <tr key={balance.userId} className={`group hover:bg-gray-50 dark:hover:bg-gray-800/50 ${isModified ? "bg-amber-50/10 dark:bg-amber-900/5" : ""}`}>
                  <td className="sticky left-0 z-[5] w-56 min-w-[14rem] max-w-[14rem] px-4 py-4 bg-white dark:bg-gray-900 group-hover:bg-gray-50 dark:group-hover:bg-gray-800">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <div className="text-sm font-medium text-gray-900 dark:text-white break-words">
                        {balance.firstName} {balance.lastName}
                      </div>
                      <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] uppercase font-bold ${balance.metadata?.activo !== false ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"}`}>
                        {balance.metadata?.activo !== false ? "Activo" : "Inactivo"}
                      </span>
                    </div>
                    <div className="text-xs text-gray-500 truncate" title={balance.email}>{balance.email}</div>
                  </td>
                  {/* El CUIT/CUIL de la ficha, con guiones como en Usuarios. */}
                  <td className="px-6 py-4 whitespace-nowrap text-xs font-mono text-gray-700 dark:text-gray-300">
                    {balance.cuil ? formatCuit(balance.cuil) : <span className="font-sans text-gray-400 dark:text-gray-500">Sin CUIT</span>}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-xs text-gray-500 dark:text-gray-400">
                    <div>
                      Ingreso: <span className="font-semibold text-gray-750 dark:text-gray-300">{formatDate(balance.hireDate)}</span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      Antigüedad: <span className="font-semibold text-gray-750 dark:text-gray-300">{balance.seniority}</span>
                      {/*
                        DE QUÉ EMPRESA Y POR QUÉ (15/11/2026, pedido del usuario): el texto al pasar el mouse; el
                        click abre la cuenta, que tiene el link a la configuración. Con una sola empresa no hay nada
                        que explicar. Sumando todas, en ámbar.
                      */}
                      {balance.antiguedad?.empresaComputo && balance.antiguedad.empresaComputo.motivo !== "unica" && (
                        <button
                          type="button"
                          onClick={() => setAntiguedadDe(balance)}
                          title={porQueDeLaEmpresa(balance.antiguedad.empresaComputo, balance.empresas).join("\n")}
                          aria-label="De qué empresa se tomó la antigüedad"
                          className={balance.antiguedad.empresaComputo.motivo === "suma" ? "text-amber-500 hover:text-amber-600" : "text-violet-500 hover:text-violet-700 dark:text-violet-400 dark:hover:text-violet-300"}
                        >
                          <FontAwesomeIcon icon={faCircleInfo} className="h-3 w-3" />
                        </button>
                      )}
                      {/* De dónde salió: ARCA (el registro oficial) o lo de WeProdu. El click abre la cuenta. */}
                      {balance.antiguedad && balance.antiguedad.fuente !== "ninguna" && (
                        <button
                          type="button"
                          onClick={() => setAntiguedadDe(balance)}
                          title="Ver cómo se calculó la antigüedad y los días por ley"
                          className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] uppercase font-bold hover:opacity-80 ${balance.antiguedad.fuente === "arca" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300" : "bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300"}`}
                        >
                          {balance.antiguedad.fuente === "arca" ? "ARCA" : balance.antiguedad.fuente === "contratos" ? "Contratos" : "Ingreso"}
                        </button>
                      )}
                    </div>
                    {/*
                      LA ANTIGÜEDAD DISCRIMINADA POR EMPRESA, Y EL TOTAL (06/12/2026, pedido del usuario). La de arriba es la que
                      cuenta para las vacaciones (la de la empresa de cómputo); acá, la de cada empleadora —en violeta la de
                      cómputo, en gris las cerradas— y el total entre todas (ARCA, sin contar dos veces los días que se pisan).
                      Con una sola empresa no se repite.
                    */}
                    {(() => {
                      const empresas = (balance.porEmpresa || []).filter((e) => e.nombre !== "Sin empresa");
                      /*
                        SIEMPRE DICE DE DÓNDE SALE (10/12/2026, pedido del usuario): sin contratos ni ARCA la antigüedad
                        es la fecha de ingreso de la ficha y no hay empresa; con una sola empresa, se nombra igual.
                      */
                      if (balance.antiguedad?.fuente === "ingreso" && empresas.length === 0) {
                        return (
                          <div className="mt-1 text-gray-400 dark:text-gray-500" title="No tiene contratos en WeProdu ni relaciones laborales de ARCA: la antigüedad se cuenta desde la fecha de ingreso de la ficha. Cuando tenga contrato o se lea ARCA, sale de la empresa.">
                            Sin empresa: sale de la fecha de ingreso de la ficha (no tiene contratos ni ARCA)
                          </div>
                        );
                      }
                      if (empresas.length === 1) {
                        const e = empresas[0];
                        return (
                          <div className="mt-1" title="La única empresa: es la que cuenta para las vacaciones">
                            <span className="font-semibold text-violet-600 dark:text-violet-300">{e.nombre}</span>
                            <span className="text-gray-700 dark:text-gray-300">: {e.texto}</span>
                          </div>
                        );
                      }
                      if (empresas.length < 2) return null;
                      const computo = balance.antiguedad?.empresaComputo?.cuit || "";
                      const total = balance.antiguedad?.arca?.diasTrabajados ?? null;
                      return (
                        <div className="mt-1 space-y-0.5">
                          {empresas.map((e) => (
                            <div key={e.cuit || e.nombre} title={e.cuit === computo ? "Es la empresa de cómputo: la que cuenta para las vacaciones" : e.tieneRelacionAbierta ? "Sigue trabajando ahí" : "Ya no trabaja ahí"}>
                              <span className={e.cuit === computo ? "font-semibold text-violet-600 dark:text-violet-300" : e.tieneRelacionAbierta ? "text-gray-600 dark:text-gray-300" : "text-gray-400 dark:text-gray-500"}>{e.nombre}</span>
                              <span className={e.tieneRelacionAbierta || e.cuit === computo ? "text-gray-700 dark:text-gray-300" : "text-gray-400 dark:text-gray-500"}>: {e.texto}</span>
                            </div>
                          ))}
                          {total !== null && (
                            <div className="pt-0.5 border-t border-gray-100 dark:border-gray-700" title="Todas las empleadoras juntas, según ARCA, sin contar dos veces los días que se pisan. No es la que cuenta para las vacaciones.">
                              Total: <span className="text-gray-700 dark:text-gray-300">{textoAntiguedad(total)}</span>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                  {/* Por empleadora: los días por ley con la antigüedad en ESA empresa (la antigüedad, al pasar el mouse). */}
                  {empresasTabs.map((emp) => {
                    const cuenta = deLaEmpresa(balance, emp.cuit);
                    return (
                      <td key={emp.cuit} className="px-4 py-4 whitespace-nowrap text-xs text-gray-500 dark:text-gray-400">
                        {cuenta ? (
                          <div title={`Antigüedad en ${emp.nombre}: ${cuenta.texto} (${cuenta.fuente === 'arca' ? 'según ARCA' : 'según los contratos de WeProdu'})`}>
                            <span className="inline-flex w-fit items-center px-2 py-1 rounded border font-bold text-sm bg-violet-50 dark:bg-violet-900/20 border-violet-200 dark:border-violet-800 text-violet-700 dark:text-violet-300">
                              {cuenta.totalAnnual} {cuenta.totalAnnual === 1 ? 'día' : 'días'}
                            </span>
                          </div>
                        ) : (
                          <span className="text-gray-400 dark:text-gray-500">—</span>
                        )}
                      </td>
                    );
                  })}
                  {hayOtrasEmpresas && (
                    <td className="px-4 py-4 text-xs text-gray-700 dark:text-gray-300 max-w-[220px]">
                      {otrasEmpresasDe(balance).length > 0 ? otrasEmpresasDe(balance).map((e) => `${e.nombre} (${e.totalAnnual})`).join(' | ') : <span className="text-gray-400 dark:text-gray-500">—</span>}
                    </td>
                  )}
                  {/*
                    ROL EMPRESA: badge como en Usuarios. Con varios (los de la ficha, cuando no hay un
                    equipo que fije uno) iban todos seguidos en un renglón y la columna se llevaba media
                    tabla: ahora la celda dice cuántos son y el click los abre (10/11/2026).
                  */}
                  <td className="px-6 py-4 whitespace-nowrap text-xs text-gray-700 dark:text-gray-300">
                    {(() => {
                      const roles = rolesDe(balance);
                      if (roles.length === 0) return <span className="text-gray-400 dark:text-gray-500">Sin rol empresa</span>;
                      if (roles.length === 1) return <span className={BADGE_ROL}>{roles[0]}</span>;
                      return (
                        <button type="button" onClick={() => setRolesDeQuien(balance)} title={roles.join(', ')} className={`${BADGE_ROL} gap-1.5 hover:opacity-80`}>
                          {roles.length} roles
                          <FontAwesomeIcon icon={faChevronRight} className="h-2 w-2" />
                        </button>
                      );
                    })()}
                  </td>
                  {/* Contrato: el tipo, si está vigente y sus fechas — igual que en Contratos. */}
                  <td className="px-6 py-4 whitespace-nowrap text-xs text-gray-700 dark:text-gray-300">
                    {(() => {
                      const contrato = contratoQueRige(balance);
                      if (!contrato) return <span className="text-gray-400 dark:text-gray-500">Sin contrato</span>;
                      const vigente = esContratoVigente(contrato);
                      return (
                        <div className="flex flex-col gap-1">
                          <span>{contrato.nombre_contrato || contrato.tipo_contrato || "Sin tipo"}</span>
                          <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] uppercase font-bold w-fit ${vigente ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"}`}>{vigente ? "VIGENTE" : "NO VIGENTE"}</span>
                          <div className="flex flex-col gap-0.5">
                            <span>
                              <span className="text-gray-400 dark:text-gray-500">Alta:</span> {fechaContrato(contrato.fecha_alta_contrato)}
                            </span>
                            <span>
                              {/* Sin baja = tiempo indeterminado, no un dato que falte. */}
                              <span className="text-gray-400 dark:text-gray-500">Baja:</span> {fechaContrato(contrato.fecha_baja_contrato)}
                            </span>
                          </div>
                        </div>
                      );
                    })()}
                  </td>
                  {/* Días Empresa: la escala de la LCT con la antigüedad de todas las empresas sumada (10/12/2026). */}
                  <td className="px-4 py-4 whitespace-nowrap text-xs text-gray-500 dark:text-gray-400">
                    {balance.diasEmpresa ? (
                      <div title={`Antigüedad sumando todas las empresas: ${balance.diasEmpresa.texto}${balance.diasEmpresa.proyectaAl31 ? ` (proyectada al 31/12/${selectedYear})` : ''}. Escala Legal (LCT N° 20.744).`}>
                        <span className={`inline-flex w-fit items-center px-2 py-1 rounded border font-bold text-sm ${balance.usarDiasEmpresa ? "bg-emerald-50 dark:bg-emerald-900/30 border-emerald-400 dark:border-emerald-600 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-400/50" : "bg-indigo-50 dark:bg-indigo-900/20 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300"}`}>
                          {balance.diasEmpresa.ley} {balance.diasEmpresa.ley === 1 ? 'día' : 'días'}
                        </span>
                        <p className="mt-1 text-[11px]">{balance.diasEmpresa.texto}</p>
                        <label className="mt-1.5 inline-flex items-center gap-1.5 cursor-pointer select-none" title={balance.campania ? `Contar los disponibles de esta persona con Días Empresa en «${balance.campania}»` : `No hay una campaña ${selectedYear}: creala en Vacaciones › Campaña.`}>
                          <input type="checkbox" className="sr-only peer" checked={!!balance.usarDiasEmpresa} disabled={!balance.campania || cambiandoDiasEmpresa === balance.userId} onChange={(e) => void cambiarUsarDiasEmpresa(balance, e.target.checked)} />
                          <span className="relative w-8 h-4 rounded-full bg-gray-300 dark:bg-gray-600 peer-checked:bg-emerald-600 peer-disabled:opacity-50 transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-3 after:h-3 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4" />
                          {cambiandoDiasEmpresa === balance.userId ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                              <FontAwesomeIcon icon={faSpinner} spin className="h-3 w-3" />
                              Guardando…
                            </span>
                          ) : (
                            <span className={`text-[11px] font-semibold ${balance.usarDiasEmpresa ? 'text-emerald-700 dark:text-emerald-300' : 'text-gray-500'}`}>{balance.usarDiasEmpresa ? 'En disponibles' : 'Forzar como total'}</span>
                          )}
                        </label>
                      </div>
                    ) : (
                      <span className="text-gray-400 dark:text-gray-500">—</span>
                    )}
                  </td>
                  {/* Días Extra: de la campaña del período, como Días Empresa (11/12/2026). */}
                  <td className="px-4 py-4 text-center">
                    <input
                      type="number"
                      min="0"
                      value={extraValue}
                      disabled={!balance.campania}
                      onChange={(e) => handleExtraChange(balance.userId, e.target.value)}
                      title={balance.campania ? `Días extra de «${balance.campania}»: los que la empresa suma a los que fija la ley.` : `No hay una campaña ${selectedYear}: creala en Vacaciones › Campaña para cargar días extra.`}
                      className={`${claseCampo("extra", hasExtraChange(balance))} disabled:opacity-50 disabled:cursor-not-allowed`}
                    />
                  </td>
                  {/* Total Annual */}
                  <td className="px-4 py-4 text-center">
                    {/* DE QUÉ EMPRESA SALE EL TOTAL (15/11/2026): sólo la (i) a la derecha del input; el texto al pasar el mouse, el click abre la cuenta. */}
                    <div className="inline-flex items-center gap-1.5">
                      <input
                        type="number"
                        min="0"
                        value={totalValue}
                        onChange={(e) => handleFieldChange(balance.userId, "totalAnnual", e.target.value)}
                        className={claseCampo("total", edits.totalAnnual !== undefined && edits.totalAnnual !== balance.display.totalAnnual)}
                      />
                      {balance.antiguedad?.empresaComputo && (
                        <button
                          type="button"
                          onClick={() => setAntiguedadDe(balance)}
                          title={explicacionDeEmpresaComputo(balance.antiguedad.empresaComputo, balance.display.totalAnnual, `${balance.firstName} ${balance.lastName}`.trim(), balance.antiguedad.sumaEntreEmpresas).join("\n")}
                          aria-label="De qué empresa se tomaron los días"
                          className={`shrink-0 ${balance.antiguedad.empresaComputo.motivo === "suma" ? "text-amber-500 hover:text-amber-600" : "text-gray-400 hover:text-violet-600 dark:hover:text-violet-300"}`}
                        >
                          <FontAwesomeIcon icon={faCircleInfo} className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                  {/* Tomados */}
                  <td className="px-4 py-4 text-center">
                    <input
                      type="number"
                      min="0"
                      value={takenValue}
                      onChange={(e) => handleFieldChange(balance.userId, "taken", e.target.value)}
                      className={claseCampo("tomados", edits.taken !== undefined && edits.taken !== balance.display.taken)}
                    />
                  </td>
                  {/* Pendientes */}
                  <td className="px-4 py-4 text-center">
                    <input
                      type="number"
                      min="0"
                      value={pendingValue}
                      onChange={(e) => handleFieldChange(balance.userId, "pending", e.target.value)}
                      className={claseCampo("pendientes", edits.pending !== undefined && edits.pending !== balance.display.pending)}
                    />
                  </td>
                  {/* Disponibles */}
                  <td className="px-4 py-4 text-center">
                    <input
                      type="number"
                      min="0"
                      value={availableValue}
                      onChange={(e) => handleFieldChange(balance.userId, "available", e.target.value)}
                      // Con «Días Empresa» forzado, los disponibles salen de ahí y no del total anual (10/12/2026, pedido del usuario).
                      title={balance.usarDiasEmpresa ? `Contados con Días Empresa: ${balance.baseDisponibles ?? "—"} − tomados − pendientes (el total anual queda en ${balance.display.totalAnnual})` : undefined}
                      className={`${claseCampo("disponibles", edits.available !== undefined && edits.available !== balance.display.available)} ${balance.usarDiasEmpresa ? "ring-2 ring-emerald-400" : ""}`}
                    />
                  </td>
                </tr>
              );
            })
          ) : (
            <tr>
              <td colSpan={11 + empresasTabs.length + (hayOtrasEmpresas ? 1 : 0)} className="px-6 py-8 text-center text-gray-500">
                No se encontraron usuarios con los filtros seleccionados
              </td>
            </tr>
          )}
        </tbody>
      </TablaConEncabezadoFijo>

      )}

      <Paginador total={totalItems} pagina={paginaActual} onCambiar={setPagina} entidadPlural={esPorEmpresa ? 'filas' : 'personas'} />

      {vista === 'acumulado' && (
      <div className={`flex justify-end gap-3 py-4 mt-4 border-t border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-900 ${hasAnyChanges ? 'sticky bottom-0 z-20' : ''}`}>
        <button
          onClick={handleSaveAll}
          disabled={submitting || !hasAnyChanges}
          className="px-6 py-2.5 rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 font-semibold shadow-sm"
        >
          {submitting ? (
            <>
              <FontAwesomeIcon icon={faSpinner} spin />
              Guardando...
            </>
          ) : (
            <>
              <FontAwesomeIcon icon={faSave} />
              Guardar Cambios
            </>
          )}
        </button>
      </div>
      )}

      <InfoModal isOpen={openInfo} onClose={() => setOpenInfo(false)} title="Gestión de Vacaciones por Usuario" size="md">
        <div className="space-y-4 text-sm text-gray-700 dark:text-gray-300">
          <p>Configura y edita los días correspondientes, gozados, pendientes y disponibles para cada año.</p>
          <div>
            <p className="font-semibold mb-2">Las columnas</p>
            {/* En el mismo orden en que están en la tabla, para poder leerlas de corrido. */}
            <ul className="space-y-1">
              <li>
                <span className="font-semibold text-indigo-600 dark:text-indigo-400">Días Empresa</span>: los días por ley con la antigüedad de todas las empresas sumada. El switch los usa para contar los disponibles.
              </li>
              <li>
                <span className="font-semibold text-blue-600 dark:text-blue-400">Días Extra</span>: el beneficio de la compañía. Como el switch de Días Empresa, es de la campaña del período: cada campaña tiene los suyos.
              </li>
              <li>
                <span className="font-semibold text-violet-600 dark:text-violet-400">Total Anual</span>: los días que le corresponden, ya con los Días Extra sumados.
              </li>
              <li>
                <span className="font-semibold text-red-600 dark:text-red-400">Tomados (Gozados)</span>: los que ya se usaron.
              </li>
              <li>
                <span className="font-semibold text-amber-600 dark:text-amber-400">Pendientes</span>: los pedidos que todavía no están cerrados.
              </li>
              <li>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">Disponibles</span>: lo que queda por tomar.
              </li>
            </ul>
          </div>
          <div>
            <p className="font-semibold mb-2">Acumulado y Por empresa</p>
            <p>
              <strong>Acumulado</strong> es una fila por persona (hay una columna por empresa: los días que le corresponden por su antigüedad en ella) y es lo que se edita. Su total sale de la antigüedad en UNA empresa —la «empresa de cómputo», que se ve debajo del total—: no se suman entre empresas (se configura en Configuración Global › Antigüedad por empresa). <strong>Por empresa</strong> abre esa fila en
              una por empleadora: la antigüedad en esa empresa, sus días por ley y las vacaciones tomadas estando contratado por ella (una vacación es de la empresa del contrato que regía el día que
              empezó). Los días extra, el beneficio y el arrastre no son de una empresa: están sólo en el acumulado.
            </p>
          </div>
          <div>
            <p className="font-semibold mb-2">La antigüedad</p>
            <p>
              Si la persona está en ARCA, la antigüedad es la de sus relaciones laborales registradas en Simplificación Registral (etiqueta{" "}
              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] uppercase font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">ARCA</span>): los días de sus relaciones con UNA empleadora —la vigente, o la que diga la precedencia de la
              configuración—, sin contar dos veces los que se solapan, y una relación abierta cuenta hasta hoy. No se suman entre empresas: quien pasó de una a otra arranca de cero en la nueva. Si no
              está en ARCA, cuentan los contratos cargados en WeProdu con esa empresa, y si tampoco hay, se usa la fecha de ingreso. Los períodos ya cerrados conservan la antigüedad sumada. Con esa antigüedad proyectada al 31 de diciembre del período se fijan los días por ley (LCT: 14 hasta 5 años, 21 hasta 10, 28 hasta 20, 35 después;
              menos de 6 meses, 1 día cada 20 trabajados). Tocando la etiqueta se ve la cuenta de cada persona; el detalle de las relaciones está en Documentos → Antigüedad ARCA.
            </p>
          </div>
          <p className="text-xs text-gray-500">Un valor con el borde resaltado es un cambio sin guardar.</p>
        </div>
      </InfoModal>

      {/* La cuenta de la antigüedad de una persona: de dónde salió y cómo se llegó a los días por ley. */}
      <InfoModal isOpen={!!antiguedadDe} onClose={() => setAntiguedadDe(null)} title={`Antigüedad de ${antiguedadDe?.firstName || ""} ${antiguedadDe?.lastName || ""}`} size="md">
        {antiguedadDe?.antiguedad && (
          <div className="space-y-3 text-sm text-gray-700 dark:text-gray-300">
            {/* DE QUÉ EMPRESA (15/11/2026): el mismo texto que el tooltip del total. */}
            {antiguedadDe.antiguedad.empresaComputo ? (
              <div className={`rounded-lg border p-3 space-y-1 ${antiguedadDe.antiguedad.empresaComputo.motivo === "suma" ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200" : "border-violet-200 bg-violet-50 text-violet-900 dark:border-violet-800 dark:bg-violet-900/20 dark:text-violet-200"}`}>
                {/* Por qué esa empresa (el mismo texto que el (i) de la fila) y la cuenta. */}
                {antiguedadDe.antiguedad.empresaComputo.motivo !== "unica" && porQueDeLaEmpresa(antiguedadDe.antiguedad.empresaComputo, antiguedadDe.empresas).map((linea) => (
                  <p key={linea} className="font-semibold">{linea}</p>
                ))}
                {explicacionDeEmpresaComputo(antiguedadDe.antiguedad.empresaComputo, antiguedadDe.display.totalAnnual, `${antiguedadDe.firstName} ${antiguedadDe.lastName}`.trim(), antiguedadDe.antiguedad.sumaEntreEmpresas).map((linea) => (
                  <p key={linea}>{linea}</p>
                ))}
                {antiguedadDe.antiguedad.empresaComputo.motivo !== "unica" && (
                  <LinkSiPuede to={RUTA_CONFIG_ANTIGUEDAD} className="inline-block pt-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400">
                    ¿Por qué? Configurar en Antigüedad por empresa
                  </LinkSiPuede>
                )}
              </div>
            ) : antiguedadDe.antiguedad.sumaEntreEmpresas ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
                {antiguedadDe.antiguedad.sumaEntreEmpresas === "periodoCerrado" ? `${selectedYear} es un período cerrado: conserva la antigüedad sumada entre empresas con que se calculó.` : "La configuración de Vacaciones pide sumar la antigüedad de todas las empresas (cálculo anterior)."}
              </p>
            ) : null}
            {antiguedadDe.antiguedad.arca ? (
              <>
                <p>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">Según ARCA</span>: las relaciones laborales registradas en Simplificación Registral con las empleadoras,
                  sincronizadas el {formatDate(antiguedadDe.antiguedad.arca.calculadoEl?.slice(0, 10) || null)}.
                </p>
                <ul className="space-y-1 text-xs">
                  <li>Primera alta: <span className="font-semibold">{formatDate(antiguedadDe.antiguedad.arca.primeraAlta)}</span></li>
                  <li>Última fecha: <span className="font-semibold">{formatDate(antiguedadDe.antiguedad.arca.ultimaFecha)}</span>{antiguedadDe.antiguedad.arca.tieneRelacionAbierta && <span className="ml-1 text-emerald-600">(tiene una relación abierta)</span>}</li>
                  <li>Relaciones registradas: <span className="font-semibold">{antiguedadDe.antiguedad.arca.cantidadContratos}</span> con {antiguedadDe.antiguedad.arca.empresas.length} empleadora(s)</li>
                  {antiguedadDe.antiguedad.empresaComputo ? (
                    <li className="text-gray-500">Días trabajados en todas las empleadoras juntas (para auditar, no cuentan): {antiguedadDe.antiguedad.arca.diasTrabajados.toLocaleString("es-AR")}</li>
                  ) : (
                    <li>Días trabajados (sin contar dos veces los solapados): <span className="font-semibold">{antiguedadDe.antiguedad.arca.diasTrabajados.toLocaleString("es-AR")}</span> → {antiguedadDe.seniority}</li>
                  )}
                  <li>Desde la primera alta hasta hoy, con huecos: {antiguedadDe.antiguedad.arca.antiguedadDesdePrimeraAlta.dias.toLocaleString("es-AR")} días ({antiguedadDe.antiguedad.arca.antiguedadDesdePrimeraAlta.anios} años)</li>
                  {antiguedadDe.antiguedad.diasWeProdu > 0 && <li className="text-gray-500">Los contratos cargados en WeProdu suman {antiguedadDe.antiguedad.diasWeProdu.toLocaleString("es-AR")} días; manda ARCA.</li>}
                </ul>
              </>
            ) : (
              <p>
                <span className="font-semibold">{antiguedadDe.antiguedad.fuente === "contratos" ? "Según los contratos de WeProdu" : "Según la fecha de ingreso"}</span>: la persona no figura en las relaciones laborales de ARCA (no tiene CUIL cargado, o ARCA no tiene relaciones suyas con estas empleadoras).{" "}
                {antiguedadDe.antiguedad.fuente === "contratos"
                  ? antiguedadDe.antiguedad.empresaComputo
                    ? `Cuentan los contratos con ${antiguedadDe.antiguedad.empresaComputo.nombre}: ${antiguedadDe.antiguedad.dias.toLocaleString("es-AR")} días.`
                    : `Se suman los días de sus contratos: ${antiguedadDe.antiguedad.dias.toLocaleString("es-AR")} días.`
                  : `Ingreso: ${formatDate(antiguedadDe.hireDate)}.`}
              </p>
            )}
            <div className="rounded-lg bg-gray-50 dark:bg-gray-900/40 p-3 text-xs space-y-1">
              <p className="font-semibold">Días por ley para {selectedYear}</p>
              <p>
                {antiguedadDe.antiguedad.proyectadoHasta
                  ? `A los ${antiguedadDe.antiguedad.dias.toLocaleString("es-AR")} días trabajados se les suma lo que falta hasta el ${formatDate(antiguedadDe.antiguedad.proyectadoHasta)}${antiguedadDe.antiguedad.arca ? ((antiguedadDe.antiguedad.empresaComputo ?? antiguedadDe.antiguedad.arca).tieneRelacionAbierta ? " (tiene una relación abierta)" : " (su última relación termina ese día)") : antiguedadDe.antiguedad.empresaComputo && antiguedadDe.antiguedad.empresaComputo.motivo !== "suma" ? ` (tiene un contrato abierto con ${antiguedadDe.antiguedad.empresaComputo.nombre})` : " (está activo, se supone que sigue hasta fin de año)"}: `
                  : `No se proyecta nada: ${antiguedadDe.antiguedad.arca ? "su última relación en ARCA ya terminó" : antiguedadDe.antiguedad.empresaComputo && antiguedadDe.antiguedad.empresaComputo.motivo !== "suma" ? `sus contratos con ${antiguedadDe.antiguedad.empresaComputo.nombre} tienen fecha de baja y ya cuentan hasta ese día` : "no está activo"}. Antigüedad al 31/12/${selectedYear}: `}
                {antiguedadDe.antiguedad.diasProyectadosAl31.toLocaleString("es-AR")} días ≈ {antiguedadDe.antiguedad.aniosAl31} años → <span className="font-semibold text-violet-600 dark:text-violet-400">{antiguedadDe.antiguedad.diasLey} días</span> (LCT: 14 hasta 5 años, 21 hasta 10, 28 hasta 20, 35 después; menos de 6 meses, 1 cada 20 trabajados).</p>
              <p>Total anual = días por ley + días extra{antiguedadDe.extraVacationDays ? ` (${antiguedadDe.extraVacationDays})` : ""} + beneficio de la compañía (+ arrastre si está habilitado) = <span className="font-semibold">{antiguedadDe.calculated.totalAnnual}</span>{antiguedadDe.override?.totalAnnual !== undefined && antiguedadDe.override.totalAnnual !== antiguedadDe.calculated.totalAnnual ? `, editado a mano a ${antiguedadDe.override.totalAnnual}` : ""}.</p>
            </div>
            <p className="text-xs text-gray-500">
              El detalle de cada relación (fechas, modalidad, puesto, obra social) está en{" "}
              <LinkSiPuede to="/admin/antiguedad-arca" target="_blank" className="font-semibold text-blue-600 hover:underline dark:text-blue-400">
                Documentos → Antigüedad ARCA
              </LinkSiPuede>
              .
            </p>
          </div>
        )}
      </InfoModal>

      <InfoModal isOpen={!!rolesDeQuien} onClose={() => setRolesDeQuien(null)} title={`Rol/es Empresa de ${rolesDeQuien?.firstName || ""} ${rolesDeQuien?.lastName || ""}`} size="md">
        {rolesDeQuien && (
          <div className="space-y-3">
            <p className="text-sm text-gray-600 dark:text-gray-300">Son los {rolesDe(rolesDeQuien).length} roles de su ficha. Hoy no tiene un contrato vigente en un equipo que fije uno solo.</p>
            <div className="flex flex-wrap gap-1.5">
              {rolesDe(rolesDeQuien).map((rol) => (
                <span key={rol} className={BADGE_ROL}>{rol}</span>
              ))}
            </div>
          </div>
        )}
      </InfoModal>

      <InfoModal isOpen={openInfoExtra} onClose={() => setOpenInfoExtra(false)} title="Días Extra" size="sm">
        <p className="text-sm text-gray-700 dark:text-gray-300">
          <span className="font-semibold text-blue-600 dark:text-blue-400">Días Extra</span> es un beneficio de la compañía: días que la empresa otorga por encima
          de los que fija la ley por antigüedad. Se suman al Total Anual y son de la campaña del período elegido: cada campaña tiene los suyos, y una campaña nueva arranca sin días extra.
        </p>
      </InfoModal>
    </div>
  );
};
