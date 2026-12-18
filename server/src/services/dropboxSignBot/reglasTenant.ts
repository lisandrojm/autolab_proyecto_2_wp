import { Tenant } from "../../models/Tenant.js";
import { PATRON_ALTA_ARCA, REGLAS_BASE, validarReglas, type ReglaColocacion } from "../../compartido/reglasColocacionFirma.js";

/**
 * Las reglas guardadas antes del 04/11/2026 buscan «_AltaAFIP_», y desde ese día las constancias se
 * llaman «…_AltaArca_…»: sin esto, el bot dejaba de reconocerlas. Sólo se corrige el patrón de fábrica
 * viejo; uno que alguien escribió distinto se respeta.
 */
const conPatronDeAltaActual = (reglas: ReglaColocacion[]): ReglaColocacion[] => reglas.map((r) => (r.patronNombre === "_AltaAFIP_" ? { ...r, patronNombre: PATRON_ALTA_ARCA } : r));

/**
 * LAS REGLAS DE FÁBRICA QUE NACIERON DESPUÉS de que el tenant guardara las suyas (08/12/2026: vacaciones y pedidos por
 * Dropbox Sign). Una copia guardada es la lista entera, así que sin esto una regla nueva de fábrica no regiría nunca.
 * Sólo se suman las de estos tipos y sólo si faltan: lo que el tenant tiene, aunque sea distinto, se respeta.
 */
const TIPOS_NUEVOS_DE_FABRICA = ["Vacacion", "Pedido", "Compensatorio"];
export const conReglasNuevasDeFabrica = (reglas: ReglaColocacion[]): ReglaColocacion[] => [...reglas, ...REGLAS_BASE.filter((b) => TIPOS_NUEVOS_DE_FABRICA.includes(b.tipo) && !reglas.some((r) => r.tipo === b.tipo))];

/**
 * LAS REGLAS DE COLOCACIÓN DE CADA TENANT. El catálogo de `compartido/reglasColocacionFirma.ts` es el
 * de fábrica; lo que la UI edita se guarda entero en `integrations.dropboxSign.bot.reglasColocacion`
 * (patrones como texto). Si no hay nada guardado, o lo guardado no pasa la validación, rige el catálogo.
 */
const BASE = "integrations.dropboxSign.bot";

export interface ReglasDelTenant {
  reglas: ReglaColocacion[];
  /** Hay una copia editada guardada (si no, rige el catálogo de fábrica). */
  personalizadas: boolean;
  actualizadasAt: Date | null;
  /** Cuándo cambiaron por última vez (guardar o volver al catálogo). Una verificación anterior a esto está desactualizada. */
  cambiadasAt: Date | null;
}

export async function reglasDelTenant(tenantId: string): Promise<ReglasDelTenant> {
  const t: any = await Tenant.findById(tenantId).select(`${BASE}.reglasColocacion ${BASE}.reglasColocacionAt ${BASE}.reglasCambiadasAt`).lean();
  const bot = t?.integrations?.dropboxSign?.bot || {};
  const cambiadasAt = bot.reglasCambiadasAt ? new Date(bot.reglasCambiadasAt) : bot.reglasColocacionAt ? new Date(bot.reglasColocacionAt) : null;
  const guardadas = bot.reglasColocacion;
  if (Array.isArray(guardadas) && guardadas.length > 0) {
    const v = validarReglas(guardadas);
    if (v.ok === true) return { reglas: conReglasNuevasDeFabrica(conPatronDeAltaActual(v.reglas)), personalizadas: true, actualizadasAt: bot.reglasColocacionAt ? new Date(bot.reglasColocacionAt) : null, cambiadasAt };
    console.warn(`[DROPBOX-SIGN-BOT] Las reglas de colocación guardadas del tenant ${tenantId} no pasan la validación (${v.error}): rige el catálogo.`);
  }
  return { reglas: REGLAS_BASE, personalizadas: false, actualizadasAt: null, cambiadasAt };
}

/** Guarda la lista entera (validada). Con `null` se vuelve al catálogo de fábrica. */
export async function guardarReglasDelTenant(tenantId: string, entrada: unknown | null): Promise<ReglasDelTenant> {
  const ahora = new Date();
  if (entrada === null) {
    await Tenant.updateOne({ _id: tenantId }, { $unset: { [`${BASE}.reglasColocacion`]: "", [`${BASE}.reglasColocacionAt`]: "" }, $set: { [`${BASE}.reglasCambiadasAt`]: ahora } });
    return { reglas: REGLAS_BASE, personalizadas: false, actualizadasAt: null, cambiadasAt: ahora };
  }
  const v = validarReglas(entrada);
  if (v.ok === false) throw Object.assign(new Error(v.error), { status: 400 });
  const reglas = conPatronDeAltaActual(v.reglas);
  await Tenant.updateOne({ _id: tenantId }, { $set: { [`${BASE}.reglasColocacion`]: reglas, [`${BASE}.reglasColocacionAt`]: ahora, [`${BASE}.reglasCambiadasAt`]: ahora } });
  return { reglas, personalizadas: true, actualizadasAt: ahora, cambiadasAt: ahora };
}
