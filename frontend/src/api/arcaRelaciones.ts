import axios from "./axiosConfig";

/**
 * Relaciones laborales según ARCA y antigüedad de cada persona (Documentos → «Antigüedad ARCA»).
 * Ver `server/src/routes/arcaRelaciones.ts`. La sincronización sólo LEE en ARCA.
 */

export interface EmpresaConCuit {
  _id: string;
  cuit: string;
  razonSocial: string;
}

export interface AntiguedadFila {
  cuil: string;
  /** `null` en la fila global (todas las empleadoras). */
  empleadoraCuit: string | null;
  apellidoNombre: string;
  primeraAlta: string;
  ultimaFecha: string;
  antiguedadDesdePrimeraAlta: { dias: number; anios: number };
  diasTrabajados: number;
  aniosTrabajados: number;
  cantidadContratos: number;
  tieneRelacionAbierta: boolean;
  empresas: string[];
  calculadoEl: string;
  /**
   * La relación más reciente en ARCA (la abierta si hay): su modalidad y su modalidad de liquidación, como las declara
   * ARCA, y el tipo corto (`tipoDeModalidadArca`: Indeterminado, Plazo fijo, Directores (LRT)…). `null` si no hay.
   */
  ultimaRelacion?: { modalidad: string; liquidacion: string; tipo: string; abierta: boolean; empleadoraCuit: string; inicio: string | null } | null;
  /** El contrato que rige en WeProdu (en cualquier proyecto), con alta y baja ISO. `null` sin usuario o sin contratos. */
  ultimoContrato?: { vigente: boolean; alta: string; baja: string; tipo: string; proyecto?: { nombre: string; centroCosto: string } | null } | null;
  /** Por qué no hay `ultimoContrato`: sin usuario con ese CUIL, o con usuario pero sin contratos. */
  enWeprodu?: "con_contrato" | "sin_contratos" | "sin_usuario";
  /** La antigüedad por empleadora (días trabajados en cada una), la más reciente primero. */
  /** `corte`: terminó un contrato indeterminado y lo anterior no cuenta (10/12/2026). */
  porEmpresa?: Array<{ cuit: string; dias: number; anios: number; primeraAlta: string | null; ultimaFecha: string | null; abierta: boolean; corte?: { fecha: string; modalidad: string; motivo: string; diasDescontados: number; contratosDescontados: number } | null }>;
  /** El próximo contrato según la escalera (como si se renovara el que rige); `null` si no aplica o la escalera está apagada. */
  proximoSugerido?: { resultado: "plazo_fijo" | "indeterminado"; tipoNombre: string; plazoMeses: number | null; fin: string | null; inicio: string | null; motivo: string; alertas: Array<{ codigo: string; texto: string }> } | null;
  /** «Sigue / No sigue» en la razón social de la fila (`empresaCuit`). */
  continuidad?: { empresaCuit: string; decision: "sigue" | "no_sigue" | null; motivo: string; decididoPorNombre: string; decididoEl: string | null };
}

export interface RelacionLaboral {
  _id: string;
  empleadoraCuit: string;
  cuil: string;
  apellidoNombre: string;
  obraSocial: string;
  modalidadContrato: string;
  actividadLaboral: string;
  puestoDesempenado: string;
  retribucionPactada: number | null;
  modLiquidacion: string;
  fechaInicio: string;
  fechaFin: string | null;
  situacionBaja: string;
  convenioColectivo: string;
  categoria: string;
  tipoServicio: string;
  origen: "seed-dropbox" | "sync";
  sincronizadoEl: string;
  /** Marcada para NO contar en la antigüedad (relación mal cargada en ARCA); `null` o ausente = cuenta. */
  excluidaDeAntiguedad?: { el: string; por: string | null; porNombre: string; motivo: string } | null;
  /**
   * Cuándo se registró el alta, si pasó por WeProdu (el TXT de ARCA no lo trae). `via` carga_masiva/altas_masivas: la
   * presentó WeProdu ese día; externa/verificacion: se hizo en ARCA y WeProdu la encontró ese día.
   */
  registro?: { fecha: string; via: string } | null;
  /** Meses ("YYYY-MM") en que ARCA informó un movimiento de la relación (la consulta por fecha de ingreso de la sincronización). */
  mesesIngreso?: string[];
}

export interface ConfigSyncRelaciones {
  activa: boolean;
  /** "HH:MM" argentina. */
  hora: string;
  meses: number;
}

export interface ResumenSyncRelaciones {
  fecha: string;
  hoy: string;
  meses: string[];
  automatica: boolean;
  empresas: Array<{
    cuit: string;
    razonSocial: string;
    meses: Array<{ mes: string; resultado: "ok" | "sin_datos" | "error"; paginas: number; filas: number; descartes: number; error?: string }>;
    nuevas: number;
    actualizadas: number;
    bajasAplicadas: number;
    sinCambios: number;
    error?: string;
  }>;
  cuilsRecalculados: number;
  filasAntiguedad: number;
  duracionMs: number;
  error?: string;
  htmlGuardado?: string;
  /** Las bajas de ARCA aplicadas solas a los contratos después de la corrida automática (con tope). */
  bajasContratos?: { aplicables: number; aplicadas: number; cambiaron: number; listadas: number; excluidasPorEmpleadora: number; frenada: boolean; tope: number; error?: string };
}

export interface EstadoSyncRelaciones {
  config: ConfigSyncRelaciones;
  ultimoDia: string | null;
  ultimaSync: ResumenSyncRelaciones | null;
  enCurso: { desde: string; automatica: boolean; progreso: string[] } | null;
  /** Qué otra corrida tiene tomada la sesión de ARCA, si hay una. */
  arcaOcupadaPor: string | null;
  hayCredenciales: boolean;
  totales: { relaciones: number; personas: number };
  hoy: string;
  /** Los totales guardados de la Auditoría ARCA: lo que dice la barra («N para que mire una persona» y las históricas). */
  auditoria?: { el: string | null; totales: TotalesAuditoria | null } | null;
}

/** Una relación resumida, para la columna «Contratos en ARCA» de Contratación → Contratos. */
export interface RelacionResumida {
  empleadoraCuit: string;
  fechaInicio: string;
  /** `null` = sigue abierta. */
  fechaFin: string | null;
  modalidadContrato: string;
  puestoDesempenado: string;
}

/** Un contrato que «Sincronizar bajas» escribiría (o no, y por qué). Ver server `utils/bajasArcaContrato.ts`. */
export type TipoCambioBaja = "baja_nueva" | "baja_por_tramos" | "baja_anterior" | "baja_paraguas" | "arca_granularidad" | "revision_manual" | "arca_posterior" | "arca_abierta";
export interface ItemBajaArca {
  userProjectId: string;
  userId: string;
  persona: string;
  cuil: string;
  proyecto: string;
  contratoKey: string;
  posicion: number;
  contrato: string;
  alta: string;
  bajaContrato: string;
  finArca: string;
  situacionBaja: string;
  empleadora: string;
  tipo: TipoCambioBaja;
  aplicar: boolean;
  /** Por qué va a revisión manual, o qué mirar. */
  alerta?: string;
}
export interface PlanBajasArca {
  hoy: string;
  espejoAl: string | null;
  items: ItemBajaArca[];
  resumen: Record<TipoCambioBaja, number>;
  enCurso?: unknown;
}

/** AUDITORÍA ARCA (etapa 5): lo que no encaja entre WeProdu y ARCA. Ver server `services/arca/auditoriaArca.ts`. */
export type ItemAuditoriaBaja = ItemBajaArca & { diasAntesDelFin?: number; tramos?: { inicio: string; fin: string; situacionBaja: string }[] };
export interface ItemRelacionSinContrato {
  userId: string;
  persona: string;
  cuil: string;
  empleadora: string;
  empleadoraCuit: string;
  inicio: string;
  fin: string;
  situacionBaja: string;
  /** Los contratos solapados, del más cercano al más lejano. `dias` positivo = ARCA empieza después. */
  contratos: { contratoKey: string; userProjectId: string; posicion: number; proyecto: string; contrato: string; alta: string; baja: string; dias: number }[];
}
/** Una relación viva en ARCA con varios contratos en WeProdu (misma persona, empleadora y fecha de alta). */
export interface ItemRelacionVariosContratos {
  userId: string;
  persona: string;
  cuil: string;
  empleadora: string;
  empleadoraCuit: string;
  inicio: string;
  fin: string;
  /** `duplicado`: varios contratos en un mismo proyecto. `varios_proyectos`: la misma relación en varios proyectos (se resuelve a mano). */
  tipo?: "duplicado" | "varios_proyectos";
  nota?: string;
  contratos: { contratoKey: string | null; userProjectId: string; posicion: number; proyecto: string; contrato: string; alta: string; baja: string }[];
}
export interface ItemDiscrepanciaFrame {
  _id: string;
  userId: string;
  persona: string;
  userProjectId: string;
  contratoKey: string | null;
  posicion: number;
  campo: string;
  weprodu: string;
  frame: string;
  detectadaEl: string;
  ultimaVezEl: string;
  veces: number;
}
export interface TotalesAuditoria {
  faltaBajaArca: number;
  revisionManual: number;
  granularidad: number;
  relacionSinContrato: number;
  /** Desde el 22/11/2026: los totales guardados antes no lo traen. */
  relacionVariosContratos?: number;
  discrepanciasFrame: number;
  total: number;
  /** Altas hechas a mano donde ARCA termina después que el contrato: histórico, sin acción. No suma al total. */
  historicasArcaPosterior?: number;
}
export interface AuditoriaArca {
  hoy: string;
  espejoAl: string | null;
  calculadoEl: string;
  faltaBajaArca: ItemAuditoriaBaja[];
  revisionManual: ItemAuditoriaBaja[];
  granularidad: ItemAuditoriaBaja[];
  relacionSinContrato: ItemRelacionSinContrato[];
  relacionVariosContratos?: ItemRelacionVariosContratos[];
  discrepanciasFrame: ItemDiscrepanciaFrame[];
  totales: TotalesAuditoria;
}

export const arcaRelacionesAPI = {
  /** La auditoría completa (etapa 5). Calcula en el momento y deja guardados los totales. */
  async auditoria(): Promise<AuditoriaArca> {
    const { data } = await axios.get("/arca/relaciones/auditoria");
    return data;
  },
  /** Los totales guardados de la auditoría (barato: para el contador). */
  async auditoriaResumen(): Promise<{ el: string | null; totales: TotalesAuditoria | null }> {
    const { data } = await axios.get("/arca/relaciones/auditoria/resumen");
    return data;
  },
  /** Qué bajas de ARCA se llevarían a los contratos (no escribe). */
  async planBajas(): Promise<PlanBajasArca> {
    const { data } = await axios.get("/arca/relaciones/bajas-contratos");
    return data;
  },
  /** Escribe las bajas (todas las aplicables, o las de esas claves). El server recalcula el plan. */
  async aplicarBajas(claves?: string[]): Promise<{ escritos: ItemBajaArca[]; cambiaron: ItemBajaArca[] }> {
    const { data } = await axios.post("/arca/relaciones/bajas-contratos/aplicar", claves ? { claves } : {});
    return data;
  },
  /** Las relaciones de varias personas por CUIL, de la más nueva a la más vieja (una sola consulta). */
  async relacionesDePersonas(cuils: string[]): Promise<{ empresas: EmpresaConCuit[]; relaciones: Record<string, RelacionResumida[]> }> {
    const { data } = await axios.post("/arca/relaciones/personas", { cuils });
    return data;
  },
  /** Paginada en el server: `orden` es la columna (colaborador, primeraAlta, antiguedad, trabajados, contratos, ultima). */
  async antiguedad(
    params: { empresaCuit?: string; cuil?: string; q?: string; pagina?: number; porPagina?: number; orden?: string; direccion?: "asc" | "desc"; relacion?: string; contrato?: string; tipos?: string; liquidaciones?: string } = {},
  ): Promise<{ total: number; pagina: number; porPagina: number; empresas: EmpresaConCuit[]; opciones?: { tipos: string[]; liquidaciones: string[] }; filas: AntiguedadFila[] }> {
    const { data } = await axios.get("/arca/relaciones/antiguedad", { params });
    return data;
  },
  async relacionesDe(cuil: string): Promise<RelacionLaboral[]> {
    const { data } = await axios.get(`/arca/relaciones/persona/${cuil}`);
    return data;
  },
  /** Marca (o desmarca) una relación para que no cuente en la antigüedad; el server recalcula a la persona. */
  /** «Sigue / No sigue» de una persona en una razón social (`null` la borra). «No sigue» pide motivo. */
  async continuidad(p: { cuil: string; empresaCuit: string; decision: "sigue" | "no_sigue" | null; motivo?: string }): Promise<{ ok: boolean; decision: "sigue" | "no_sigue" | null }> {
    const { data } = await axios.put("/arca/relaciones/continuidad", p);
    return data;
  },
  async excluirDeAntiguedad(relacionId: string, excluir: boolean, motivo?: string): Promise<{ cuil: string; excluidaDeAntiguedad: RelacionLaboral["excluidaDeAntiguedad"] }> {
    const { data } = await axios.put(`/arca/relaciones/relacion/${relacionId}/exclusion`, { excluir, motivo });
    return data;
  },
  async estado(): Promise<EstadoSyncRelaciones> {
    const { data } = await axios.get("/arca/relaciones/estado");
    return data;
  },
  async sincronizar(meses?: number): Promise<{ arrancada: boolean; meses: number }> {
    const { data } = await axios.post("/arca/relaciones/sincronizar", meses ? { meses } : {});
    return data;
  },
  async setConfig(cambios: Partial<ConfigSyncRelaciones>): Promise<ConfigSyncRelaciones> {
    const { data } = await axios.put("/arca/relaciones/sync-config", cambios);
    return data;
  },
};
