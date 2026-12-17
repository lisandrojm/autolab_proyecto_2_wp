/**
 * ESCALERA DE CONTRATACIÓN (29/11/2026): QUÉ PLAZO SUGERIR PARA EL PRÓXIMO CONTRATO SEGÚN LA ANTIGÜEDAD.
 *
 * La empresa renovaba los plazos fijos mes a mes (18 vigentes en LN+): mucha carga operativa por nada. La escalera
 * SUGIERE plazos crecientes a medida que la persona suma antigüedad —1, 3, 3, 5, 6 y 6 meses con los hitos de
 * fábrica— hasta el umbral (24 meses), donde lo que corresponde es el tiempo indeterminado. Es una SUGERENCIA: se
 * precarga o se ofrece, se puede cambiar, nunca se aplica sola y nunca frena a nadie.
 *
 * Puro, sin Mongo ni reloj: todo entra por parámetro. Lo usan el server (Por vencer, la sugerencia del alta, la
 * ficha) y la vista previa de Configuración → Contratos → Escalera, con el mismo cálculo.
 *
 * CÓMO SE CALCULA (reglas del brief del 29/11/2026, con las correcciones del usuario del mismo día):
 *   · Antigüedad en meses = días / 30,44, a la fecha de INICIO del contrato nuevo.
 *   · Sin antigüedad (nunca estuvo): 1 mes, y el tipo «a prueba» como alternativa.
 *   · En el umbral o más (el último hito, 24): tiempo indeterminado, con alerta. Nunca más plazo fijo.
 *   · Si no: falta = próximo hito − antigüedad. Si falta menos de un mes se apunta al hito siguiente; si no hay
 *     siguiente, tiempo indeterminado con alerta. Plazo = `falta` redondeado, entre 1 y `topeMeses`.
 *   · «No bajar»: nunca menos que el último plazo (aunque pase el tope de 6), salvo que eso haga pasar el umbral.
 *   · Tope de salto (opcional): no más de N meses sobre el último.
 *   · TOPE DURO de 11 meses: ningún plazo sugerido llega a 12, ni por «no bajar». Un contrato de un año o más ya
 *     no es una renovación: es otra conversación.
 *   · Nunca se pasa el umbral: se recorta para llegar justo.
 *   · Nunca se pasa el fin del proyecto. Salvo que ese fin ya haya pasado (LN+ figura con fin 22/02/2025): ahí el
 *     dato está viejo, no se recorta y se avisa.
 *   · Si el contrato anterior NO SE CUMPLIÓ (terminó antes de su fin pactado), no se avanza: mismo plazo que ese.
 */

export type MedidaAntiguedad = "diasTrabajados" | "antiguedadDesdePrimeraAlta";

export interface ConfigEscalera {
  /** La sugerencia en Por vencer, en la renovación, en el alta y en la ficha. Apagada por defecto. */
  activo: boolean;
  /**
   * PREAVISO LARGO (interruptor propio, 29/11/2026, pedido del usuario: «poder prender el preaviso sin prender la
   * escalera»): los contratos de más de un mes aparecen en Por vencer 60 días antes y son urgentes desde los 30.
   * Apagado por defecto.
   */
  preavisoActivo: boolean;
  /** Hitos de antigüedad en meses, crecientes. El ÚLTIMO es el umbral del tiempo indeterminado. */
  hitosMeses: number[];
  /** El plazo más largo que sale de los hitos. «No bajar» puede pasarlo; el tope duro (11) no. */
  topeMeses: number;
  /** Cuánto puede subir el plazo sobre el último, como mucho. `null` = sin tope. */
  topeSaltoMeses: number | null;
  medida: MedidaAntiguedad;
  /** Tipo de contrato (`contratos._id`) «a prueba»: indeterminado con período de prueba. Se elige por id. */
  tipoAPruebaId: string | null;
  /** Tipo de contrato (`contratos._id`) por tiempo indeterminado. Se elige por id. */
  tipoIndeterminadoId: string | null;
  /**
   * LOS TIPOS A LOS QUE APLICA (revisión del usuario, 29/11/2026): explícito, con tilde. Un tipo entra sólo si está
   * acá —y sigue siendo elegible: alta temprana, no indeterminado—; de fábrica, ninguno. Antes entraba todo tipo
   * elegible, Jornada incluida. La antigüedad NO mira esta lista: cuenta todos los contratos con la empleadora.
   */
  tiposIncluidosIds: string[];
  /**
   * TERMINAR A FIN DE MES (29/11/2026, pedido del usuario; prendido de fábrica): el vencimiento sugerido va al fin de
   * mes MÁS CERCANO (30/11/2026: antes iba siempre al del mes en que caía): del 1 al 15, el último día del mes anterior;
   * del 16 en adelante, el de ese mes. Ver `finDeMesMasCercano`. Nunca si eso pasa el umbral; el fin del proyecto se
   * aplica después, igual que siempre.
   */
  terminarAFinDeMes: boolean;
  /**
   * PERÍODO DE PRUEBA del tipo «a prueba», en meses (6 de fábrica; un convenio puede llevarlo a 8 o 12). Sólo para
   * avisar cuándo termina: el contrato no lleva fecha de baja y a ARCA no se manda nada por esto.
   */
  mesesDePrueba: number;
  /**
   * PRUEBAS POR VENCER (29/11/2026, módulo propio, apagado de fábrica): avisa de los contratos «a prueba» cuya prueba
   * termina, pide «Sigue» / «No sigue» y arma la tarea de baja para los Admin. Independiente de `activo`: sólo
   * necesita el tipo «a prueba» elegido. Ver `compartido/pruebasPorVencer.ts`.
   */
  pruebasActivo: boolean;
  /** Con cuántos días de anticipación aparece una prueba que termina (45 de fábrica). */
  avisoPruebaDias: number;
  /** Desde cuántos días antes es urgente (15 de fábrica): sólo las urgentes suman al número del inicio. */
  urgentePruebaDias: number;
}

export const CONFIG_ESCALERA_POR_DEFECTO: ConfigEscalera = {
  activo: false,
  preavisoActivo: false,
  hitosMeses: [1, 4, 7, 12, 18, 24],
  topeMeses: 6,
  topeSaltoMeses: null,
  medida: "diasTrabajados",
  tipoAPruebaId: null,
  tipoIndeterminadoId: null,
  tiposIncluidosIds: [],
  terminarAFinDeMes: true,
  mesesDePrueba: 6,
  pruebasActivo: false,
  avisoPruebaDias: 45,
  urgentePruebaDias: 15,
};

/** Días de un mes para medir antigüedad (365,25 / 12). */
export const DIAS_POR_MES = 30.44;
/** Ningún plazo sugerido llega a 12 meses (corrección del usuario, 29/11/2026). */
export const TOPE_DURO_MESES = 11;
/**
 * LA TOLERANCIA DEL REDONDEO, en días. Medir en meses de 30,44 días es una aproximación, y los días de ARCA son
 * enteros: con 18 meses «justos» (548 días) y 6 de plazo se llega a 24 meses y 0,08 días, que no es pasarse; con 11
 * meses justos (335 días) al hito de 12 le faltan 30,3 días, que es un mes y no «menos de un mes». Se usa igual en
 * los tres bordes: pasar el umbral, «falta menos de un mes» y estar antes del primer hito.
 */
const TOLERANCIA_DIAS = 1;

/** El trámite del tipo de contrato que exige alta temprana (la clave guardada sigue siendo la vieja, ver `arca/altaTemprana.ts`). */
const ALTA_TEMPRANA = "alta_temprana_afip";

/**
 * ¿ESTE TIPO PUEDE ENTRAR EN LA ESCALERA? (es lo que se ofrece para tildar). Sólo los que hacen alta temprana en ARCA
 * y NO son por tiempo indeterminado. Nunca Servicios (constancia de CUIT): no es relación laboral.
 */
export const entraEnLaEscalera = (tipo: { esTiempoIndeterminado?: boolean | null } | null | undefined, tramite: string | null | undefined): boolean =>
  !!tipo && tramite === ALTA_TEMPRANA && !tipo.esTiempoIndeterminado;

/** ¿Está prendido el módulo «Pruebas por vencer»? Sólo necesita el tipo «a prueba», no la escalera. */
export const pruebasPrendidas = (c: Pick<ConfigEscalera, "pruebasActivo" | "tipoAPruebaId">): boolean => c.pruebasActivo && !!c.tipoAPruebaId;

/** ¿Se informa el período de prueba (la caja del alta, la ficha)? Con la escalera o con «Pruebas por vencer» prendidas. */
export const infoDePruebaVisible = (c: Pick<ConfigEscalera, "pruebasActivo" | "activo" | "tipoAPruebaId">): boolean => !!c.tipoAPruebaId && (c.pruebasActivo || c.activo);

/** ¿Este tipo entra? Tiene que estar tildado en la configuración Y seguir siendo elegible. */
export const tipoEnLaEscalera = (config: Pick<ConfigEscalera, "tiposIncluidosIds">, tipoId: string | null | undefined, elegible: boolean): boolean =>
  !!tipoId && elegible && config.tiposIncluidosIds.includes(tipoId);

/* ─── Configuración ─── */

const entero = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
};
const idOnull = (v: unknown): string | null => (typeof v === "string" && /^[0-9a-f]{24}$/i.test(v.trim()) ? v.trim() : null);

/** Lo guardado (o lo que manda la pantalla) con los valores de fábrica donde falte. No valida: ver `validarConfigEscalera`. */
export function normalizarConfigEscalera(raw: any): ConfigEscalera {
  const d = CONFIG_ESCALERA_POR_DEFECTO;
  const hitos = Array.isArray(raw?.hitosMeses) ? raw.hitosMeses.map(entero).filter((n: number | null): n is number => n !== null) : null;
  const salto = raw?.topeSaltoMeses === null || raw?.topeSaltoMeses === "" || raw?.topeSaltoMeses === undefined ? null : entero(raw.topeSaltoMeses);
  return {
    activo: raw?.activo === true,
    preavisoActivo: raw?.preavisoActivo === true,
    hitosMeses: hitos && hitos.length ? hitos : [...d.hitosMeses],
    topeMeses: entero(raw?.topeMeses) ?? d.topeMeses,
    topeSaltoMeses: salto,
    medida: raw?.medida === "antiguedadDesdePrimeraAlta" ? "antiguedadDesdePrimeraAlta" : "diasTrabajados",
    tipoAPruebaId: idOnull(raw?.tipoAPruebaId),
    tipoIndeterminadoId: idOnull(raw?.tipoIndeterminadoId),
    terminarAFinDeMes: raw?.terminarAFinDeMes !== false,
    mesesDePrueba: entero(raw?.mesesDePrueba) ?? d.mesesDePrueba,
    pruebasActivo: raw?.pruebasActivo === true,
    avisoPruebaDias: entero(raw?.avisoPruebaDias) ?? d.avisoPruebaDias,
    urgentePruebaDias: entero(raw?.urgentePruebaDias) ?? d.urgentePruebaDias,
    tiposIncluidosIds: Array.isArray(raw?.tiposIncluidosIds) ? [...new Set((raw.tiposIncluidosIds as unknown[]).map((x) => idOnull(x === null || x === undefined ? x : String(x))).filter((x): x is string => !!x))] : [],
  };
}

/** El primer problema de la configuración, o `null` si se puede guardar. */
export function validarConfigEscalera(c: ConfigEscalera): string | null {
  if (c.hitosMeses.length === 0) return "Tiene que haber al menos un hito.";
  if (c.hitosMeses.some((h) => h < 1)) return "Los hitos son meses de antigüedad: 1 o más.";
  for (let i = 1; i < c.hitosMeses.length; i++) if (c.hitosMeses[i] <= c.hitosMeses[i - 1]) return "Los hitos tienen que ir de menor a mayor, sin repetirse.";
  if (c.topeMeses < 1 || c.topeMeses > TOPE_DURO_MESES) return `El tope de plazo va de 1 a ${TOPE_DURO_MESES} meses.`;
  if (c.topeSaltoMeses !== null && c.topeSaltoMeses < 1) return "El tope de salto es de 1 mes o más (o vacío, sin tope).";
  if (c.mesesDePrueba < 1 || c.mesesDePrueba > 12) return "El período de prueba va de 1 a 12 meses.";
  if (c.avisoPruebaDias < 1 || c.avisoPruebaDias > 120) return "El aviso de las pruebas va de 1 a 120 días.";
  if (c.urgentePruebaDias < 1 || c.urgentePruebaDias > c.avisoPruebaDias) return "Las pruebas son urgentes desde 1 día hasta los días del aviso.";
  if (c.pruebasActivo && !c.tipoAPruebaId) return "Para prender «Pruebas por vencer» hay que elegir el tipo «a prueba».";
  if (c.tipoAPruebaId && c.tipoAPruebaId === c.tipoIndeterminadoId) return "El tipo «a prueba» y el de tiempo indeterminado tienen que ser distintos.";
  if (c.activo && !c.tipoIndeterminadoId) return "Para prender la escalera hay que elegir el tipo de tiempo indeterminado: es lo que sugiere al llegar al umbral.";
  if (c.activo && c.tiposIncluidosIds.length === 0) return "Para prender la escalera hay que tildar al menos un tipo de contrato al que aplique.";
  return null;
}

/* ─── Fechas ─── */

const MS_DIA = 86_400_000;
const utc = (iso: string): number => Date.parse(`${iso}T00:00:00.000Z`);
const isoDe = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
export const diasEntre = (a: string, b: string): number => Math.round((utc(b) - utc(a)) / MS_DIA);
export const sumarDias = (iso: string, dias: number): string => isoDe(utc(iso) + dias * MS_DIA);

/**
 * EL ÚLTIMO DÍA DE UN PLAZO DE N MESES CALENDARIO: el día anterior al mismo día del mes, N meses después. Del 01/12
 * por 2 meses, hasta el 31/01. Si ese día no existe (del 31/01 por 1 mes no hay 31/02), se toma el 1 del mes
 * siguiente, así que termina el último día del mes: 28/02.
 */
/** El último día del mes de una fecha: 28/01/2027 → 31/01/2027. */
export function ultimoDiaDelMes(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  return isoDe(Date.UTC(y, m, 0));
}

/** Con el fin de mes, el contrato no puede quedar con menos que esto en el mes del alta. */
export const DIAS_MINIMOS_EN_EL_MES_DEL_ALTA = 15;

/**
 * EL FIN DE MES MÁS CERCANO A UN VENCIMIENTO (30/11/2026, pedido del usuario después de probarlo). Si el vencimiento
 * calendario cae del 1 al 15, el último día del mes anterior; del 16 en adelante, el último día de ese mes. Nunca
 * antes del alta, ni en el mismo mes del alta si eso deja menos de 15 días: en ese caso, el fin del mes siguiente.
 *   alta 10/12 + 1 mes (vence 09/01) → 31/12 · alta 29/11 + 2 (28/01) → 31/01 · alta 20/12 + 1 (19/01) → 31/01
 *   alta 01/12 + 1 (31/12) → 31/12 · alta 16/02 + 1 (15/03 → 28/02, 13 días en febrero) → 31/03
 */
export function finDeMesMasCercano(alta: string, vencimiento: string): string {
  let fin = Number(vencimiento.slice(8, 10)) <= 15 ? sumarDias(`${vencimiento.slice(0, 8)}01`, -1) : ultimoDiaDelMes(vencimiento);
  const corto = (f: string) => f < alta || (f.slice(0, 7) === alta.slice(0, 7) && diasEntre(alta, f) + 1 < DIAS_MINIMOS_EN_EL_MES_DEL_ALTA);
  while (corto(fin)) fin = ultimoDiaDelMes(sumarDias(fin, 1));
  return fin;
}

/**
 * EL ÚLTIMO DÍA DEL PERÍODO DE PRUEBA: N meses calendario desde el alta (alta 01/12 con 6 meses → 31/05). No se corre
 * a fin de mes: es un plazo legal, no un vencimiento que se elige.
 */
export const finDePrueba = (alta: string, meses: number): string => finDePlazo(alta, meses);

export function finDePlazo(inicio: string, meses: number): string {
  const [y, m, d] = inicio.split("-").map(Number);
  const mesDestino = m - 1 + meses;
  const anio = y + Math.floor(mesDestino / 12);
  const mes = ((mesDestino % 12) + 12) % 12;
  const diasDelMes = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  const siguiente = d <= diasDelMes ? Date.UTC(anio, mes, d) : Date.UTC(anio, mes + 1, 1);
  return isoDe(siguiente - MS_DIA);
}

/** Cuántos meses dura un contrato (alta y baja incluidas), redondeado y 1 como mínimo: uno de 28 a 31 días es de 1 mes. */
export const plazoEnMeses = (alta: string, baja: string): number => Math.max(1, Math.round((diasEntre(alta, baja) + 1) / DIAS_POR_MES));

/* ─── La sugerencia ─── */

export type CodigoAlertaEscalera =
  | "umbral" // en el umbral o más: corresponde tiempo indeterminado
  | "sin_hito_siguiente" // el último hito queda a menos de un mes: tiempo indeterminado
  | "llega_al_umbral" // con este contrato llega al umbral: el próximo es indeterminado
  | "recorte_umbral" // se recortó para no pasar el umbral
  | "tope_duro" // se recortó a 11 meses
  | "recorte_fin_proyecto" // se recortó al fin del proyecto
  | "fin_proyecto_vencido" // el proyecto tiene fecha de fin vencida: no se recortó
  | "anterior_no_cumplido" // el contrato anterior terminó antes: no se avanza
  | "sin_tipo_indeterminado" // corresponde indeterminado pero no hay tipo configurado
  | "sin_datos" // no se puede saber la antigüedad
  | "fuentes_difieren" // ARCA y WeProdu difieren en más de 30 días (la pone el server, que es quien las cruza)
  | "decision_no_sigue" // la empresa decidió que no sigue en esa razón social (Antigüedad ARCA, la pone el server)
  | "decision_sigue"; // la empresa decidió que sigue en esa razón social (la pone el server)

export interface AlertaEscalera {
  codigo: CodigoAlertaEscalera;
  texto: string;
}

export interface EntradaEscalera {
  config: ConfigEscalera;
  /** Días de antigüedad con la empleadora del contrato, al inicio. `null` = no se puede saber (sin CUIL). */
  antiguedadDias: number | null;
  /** Cuánto duró el contrato anterior con esa empleadora, en meses (`plazoEnMeses`). `null` = no hubo. */
  ultimoPlazoMeses: number | null;
  /** ¿El anterior llegó a su fin pactado? Ausente = sí. */
  anteriorCumplido?: boolean;
  /** "YYYY-MM-DD": inicio del contrato nuevo. */
  inicio: string;
  /** "YYYY-MM-DD" del fin del proyecto, si tiene. */
  finProyecto?: string | null;
  /** El tipo del contrato (el que vence, o el elegido en el alta): es el que se sugiere mientras sea plazo fijo. */
  tipoActualId: string | null;
}

export interface SugerenciaEscalera {
  resultado: "plazo_fijo" | "indeterminado" | "sin_datos";
  /** El tipo sugerido (`contratos._id`): el mismo del contrato, o el de tiempo indeterminado. */
  tipoId: string | null;
  plazoMeses: number | null;
  /** "YYYY-MM-DD", o `null` si es indeterminado. */
  fin: string | null;
  /** El hito de antigüedad al que apunta este contrato. */
  hito: number | null;
  antiguedadMeses: number | null;
  alertas: AlertaEscalera[];
  /** Para mostrar: por qué ese plazo, en una o dos oraciones. */
  motivo: string;
  /** Otra opción válida: el tipo «a prueba» para quien nunca estuvo. */
  alternativa: { tipoId: string; motivo: string } | null;
}

const coma = (n: number): string => String(Math.round(n * 10) / 10).replace(".", ",");
const meses = (n: number): string => (n === 1 ? "1 mes" : `${n} meses`);
const fecha = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export function sugerirPlazo(e: EntradaEscalera): SugerenciaEscalera {
  const { config } = e;
  const hitos = [...config.hitosMeses].sort((a, b) => a - b);
  const umbral = hitos[hitos.length - 1];
  const alertas: AlertaEscalera[] = [];

  if (e.antiguedadDias === null || !Number.isFinite(e.antiguedadDias)) {
    return {
      resultado: "sin_datos",
      tipoId: null,
      plazoMeses: null,
      fin: null,
      hito: null,
      antiguedadMeses: null,
      alertas: [{ codigo: "sin_datos", texto: "Sin datos de antigüedad." }],
      motivo: "Sin datos de antigüedad: no se puede sugerir un plazo.",
      alternativa: null,
    };
  }

  const dias = Math.max(0, e.antiguedadDias);
  const antig = dias / DIAS_POR_MES;

  const indeterminado = (motivo: string, codigo: CodigoAlertaEscalera): SugerenciaEscalera => {
    const a: AlertaEscalera[] = [{ codigo, texto: codigo === "umbral" ? `Tiene ${coma(antig)} meses de antigüedad: pasó los ${umbral}. Corresponde tiempo indeterminado.` : `Le faltan menos de un mes para los ${umbral} meses: corresponde tiempo indeterminado.` }];
    if (!config.tipoIndeterminadoId) a.push({ codigo: "sin_tipo_indeterminado", texto: "No hay un tipo de tiempo indeterminado elegido en la escalera." });
    return { resultado: "indeterminado", tipoId: config.tipoIndeterminadoId, plazoMeses: null, fin: null, hito: umbral, antiguedadMeses: antig, alertas: a, motivo, alternativa: null };
  };

  if (antig >= umbral) return indeterminado(`Con ${coma(antig)} meses de antigüedad ya pasó los ${umbral}: no se sugiere más plazo fijo.`, "umbral");

  const partes: string[] = [];
  let plazo: number;
  let hito: number | null = null;
  const ultimo = e.ultimoPlazoMeses !== null && Number.isFinite(e.ultimoPlazoMeses) ? Math.max(1, Math.round(e.ultimoPlazoMeses)) : null;
  let alternativa: SugerenciaEscalera["alternativa"] = null;

  if (dias === 0) {
    // Nunca estuvo con esta empleadora: arranca por un mes, y el «a prueba» es la otra puerta.
    plazo = 1;
    hito = hitos[0];
    partes.push("Sin antigüedad con esta empleadora: arranca con 1 mes.");
    if (config.tipoAPruebaId) alternativa = { tipoId: config.tipoAPruebaId, motivo: "También puede entrar por tiempo indeterminado con período de prueba." };
  } else if (dias < hitos[0] * DIAS_POR_MES - TOLERANCIA_DIAS) {
    /*
      ANTES DEL PRIMER HITO (revisión del usuario, 29/11/2026): 1 mes, apuntando al primer hito, sin saltar al
      siguiente y sin la alternativa «a prueba» (ya estuvo). Antes la regla de «falta menos de un mes» corría también
      acá: con 1 día se apuntaba al hito de 4 y sugería 4 meses.
    */
    plazo = 1;
    hito = hitos[0];
    partes.push(`Con ${dias === 1 ? "1 día" : `${dias} días`} de antigüedad todavía no llega al primer hito (${meses(hitos[0])}): 1 mes.`);
  } else if (e.anteriorCumplido === false && ultimo !== null) {
    // El anterior terminó antes de lo pactado: no se sube de escalón.
    plazo = ultimo;
    partes.push(`El contrato anterior terminó antes de su fecha de fin: no se avanza, mismo plazo que ese (${meses(ultimo)}).`);
    alertas.push({ codigo: "anterior_no_cumplido", texto: "El contrato anterior no se cumplió: la sugerencia no avanza." });
  } else {
    const proximo = hitos.find((h) => h > antig);
    if (proximo === undefined) return indeterminado(`Con ${coma(antig)} meses de antigüedad no queda hito por delante.`, "sin_hito_siguiente");
    let falta = proximo - antig;
    hito = proximo;
    // «Falta menos de un mes», con la misma tolerancia de un día (11 meses justos → al hito de 12 le falta un mes).
    if (falta * DIAS_POR_MES < DIAS_POR_MES - TOLERANCIA_DIAS) {
      const siguiente = hitos.find((h) => h > proximo);
      if (siguiente === undefined) return indeterminado(`Con ${coma(antig)} meses de antigüedad, a los ${umbral} le falta menos de un mes.`, "sin_hito_siguiente");
      partes.push(`Con ${coma(antig)} meses de antigüedad, el hito de ${proximo} queda a menos de un mes: se apunta al de ${siguiente}.`);
      hito = siguiente;
      falta = siguiente - antig;
    } else {
      partes.push(`Con ${coma(antig)} meses de antigüedad, el próximo hito es ${proximo} meses.`);
    }
    const base = Math.max(1, Math.round(falta));
    plazo = Math.min(base, config.topeMeses);
    partes.push(`Le faltan ${coma(falta)} meses: ${meses(base)}${plazo < base ? `, y con el tope de ${meses(config.topeMeses)}, ${plazo}` : ""}.`);
    if (ultimo !== null && plazo < ultimo) {
      plazo = ultimo;
      partes.push(`No baja del último plazo (${meses(ultimo)}).`);
    }
    if (ultimo !== null && config.topeSaltoMeses !== null && plazo > ultimo + config.topeSaltoMeses) {
      plazo = ultimo + config.topeSaltoMeses;
      partes.push(`No sube más de ${meses(config.topeSaltoMeses)} sobre el último: ${meses(plazo)}.`);
    }
  }

  if (plazo > TOPE_DURO_MESES) {
    plazo = TOPE_DURO_MESES;
    partes.push(`Ningún plazo sugerido llega a 12 meses: ${TOPE_DURO_MESES}.`);
    alertas.push({ codigo: "tope_duro", texto: `El contrato anterior fue de ${meses(ultimo ?? plazo)}: se sugieren ${TOPE_DURO_MESES}, nunca un año o más.` });
  }

  // Nunca pasar el umbral: se recorta para llegar justo.
  const pasa = (p: number) => dias + p * DIAS_POR_MES > umbral * DIAS_POR_MES + TOLERANCIA_DIAS;
  if (pasa(plazo)) {
    const antes = plazo;
    while (plazo > 1 && pasa(plazo)) plazo--;
    if (plazo < antes) {
      partes.push(`Se recorta a ${meses(plazo)} para no pasar los ${umbral} meses.`);
      alertas.push({ codigo: "recorte_umbral", texto: `Recortado a ${meses(plazo)} para no pasar los ${umbral} meses de antigüedad.` });
    }
  }
  // Al terminar este contrato le queda menos de un mes al umbral: la próxima renovación ya es por tiempo indeterminado.
  if (umbral - (dias + plazo * DIAS_POR_MES) / DIAS_POR_MES < 1) {
    alertas.push({ codigo: "llega_al_umbral", texto: `Con este contrato llega a los ${umbral} meses: el próximo corresponde por tiempo indeterminado.` });
  }

  let fin = finDePlazo(e.inicio, plazo);
  // Al fin de mes más cercano (si está prendido), salvo que eso pase el umbral: ahí queda la fecha del plazo.
  if (config.terminarAFinDeMes) {
    const finMes = finDeMesMasCercano(e.inicio, fin);
    if (finMes !== fin) {
      if (dias + diasEntre(e.inicio, finMes) + 1 > umbral * DIAS_POR_MES + TOLERANCIA_DIAS) {
        partes.push(`No se lleva a fin de mes (${fecha(finMes)}): pasaría los ${umbral} meses.`);
      } else {
        fin = finMes;
        partes.push(`Termina a fin de mes: ${fecha(finMes)}.`);
      }
    }
  }
  let plazoFinal = plazo;
  if (e.finProyecto) {
    if (e.finProyecto < e.inicio) {
      // Dato viejo (LN+ figura con fin 22/02/2025): no se recorta a un pasado.
      alertas.push({ codigo: "fin_proyecto_vencido", texto: `El proyecto tiene fecha de fin vencida (${fecha(e.finProyecto)}): no se tuvo en cuenta.` });
    } else if (fin > e.finProyecto) {
      fin = e.finProyecto;
      plazoFinal = plazoEnMeses(e.inicio, fin);
      partes.push(`Se recorta al fin del proyecto (${fecha(fin)}).`);
      alertas.push({ codigo: "recorte_fin_proyecto", texto: `Recortado al fin del proyecto: ${fecha(fin)}.` });
    }
  }

  return { resultado: "plazo_fijo", tipoId: e.tipoActualId, plazoMeses: plazoFinal, fin, hito, antiguedadMeses: antig, alertas, motivo: partes.join(" "), alternativa };
}
