import mongoose, { type ClientSession } from "mongoose";
import UserProject from "../models/UserProject.js";
import { sincronizarContratosDeVinculos } from "./contratosAlDia.js";
import { esLapida } from "../utils/anulacionContrato.js";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * EL SERVICIO DE ESCRITURA DE CONTRATOS (D3, D4)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Todo cambio a un contrato existente pasa por acá. En una sola transacción:
 *  1. carga el vínculo y encuentra el contrato por su `contratoKey` (la posición sólo para quien
 *     todavía no tiene la clave, y si vienen las dos tienen que coincidir);
 *  2. rechaza un contrato anulado: su lápida no se escribe (el modelo también se niega);
 *  3. escribe el contrato en el array de `users_&_projects`, con los ganchos del modelo de siempre: la
 *     clave, el estado al guardar y la auditoría (que ahora se registra en la misma transacción);
 *  4. escribe el documento de la colección `contratos` con la misma transformación que el migrador.
 *     Si esto falla, no queda nada escrito: ni el array, ni la auditoría.
 *
 * Mientras el array exista, es lo que se escribe primero y la colección se arma desde ahí. Cuando ya no
 * lo lea nadie, este servicio pasa a escribir sólo la colección, y quien lo usa no cambia.
 *
 * Con `session`, se suma a la transacción de quien llama; sin ella, abre la suya.
 */

export class ErrorDeContrato extends Error {
  constructor(
    message: string,
    public status: number = 400,
  ) {
    super(message);
    this.name = "ErrorDeContrato";
  }
}

/** Los campos que se cambian, o una función que los calcula a partir del contrato como está guardado. */
export type CambiosDeContrato = Record<string, unknown> | ((actual: Record<string, any>) => Record<string, unknown>);

/** Un contrato del vínculo: por su clave y, si se sabe, por su posición (tienen que coincidir). */
export interface ContratoAEscribir {
  contratoKey?: unknown;
  posicion?: number;
  cambios: CambiosDeContrato;
}

/** Corre `fn` en una transacción: la de quien llama, o una nueva. */
export async function enTransaccion<T>(session: ClientSession | null | undefined, fn: (session: ClientSession) => Promise<T>): Promise<T> {
  if (session) return fn(session);
  const propia = await mongoose.startSession();
  try {
    let resultado!: T;
    await propia.withTransaction(async () => {
      resultado = await fn(propia);
    });
    return resultado;
  } finally {
    await propia.endSession();
  }
}

/** La posición del contrato en el array. -1 si no está; error si la clave y la posición no coinciden. */
function posicionDe(contratos: any[], c: Pick<ContratoAEscribir, "contratoKey" | "posicion">): number {
  const clave = c.contratoKey != null && String(c.contratoKey) !== "" ? String(c.contratoKey) : null;
  if (clave) {
    const i = contratos.findIndex((x) => String(x?.contratoKey ?? "") === clave);
    if (i >= 0 && c.posicion != null && Number(c.posicion) !== i) throw new ErrorDeContrato("El contrato cambió de lugar mientras se editaba: volvé a abrirlo.", 409);
    return i;
  }
  const p = Number(c.posicion);
  return Number.isInteger(p) && p >= 0 && p < contratos.length ? p : -1;
}

/**
 * Cambia uno o varios contratos del MISMO vínculo, todos juntos o ninguno. Devuelve cada contrato como
 * quedó guardado, en el orden en que se pidieron.
 */
export async function cambiarContratos(userProjectId: unknown, lista: ContratoAEscribir[], opciones: { session?: ClientSession | null } = {}): Promise<Record<string, any>[]> {
  if (!mongoose.Types.ObjectId.isValid(String(userProjectId))) throw new ErrorDeContrato("Vínculo inválido.", 400);
  return enTransaccion(opciones.session, async (session) => {
    const vinculo: any = await UserProject.findById(userProjectId).session(session);
    if (!vinculo) throw new ErrorDeContrato("No hay contratos para esta persona en el proyecto.", 404);
    const posiciones: number[] = [];
    for (const c of lista) {
      const i = posicionDe(vinculo.contracts || [], c);
      if (i < 0) throw new ErrorDeContrato("Contrato no encontrado.", 404);
      const actual = vinculo.contracts[i].toObject();
      if (esLapida(actual)) throw new ErrorDeContrato("El contrato está anulado: no se puede modificar.", 409);
      const cambios = typeof c.cambios === "function" ? c.cambios(actual) : c.cambios;
      vinculo.contracts[i] = { ...actual, ...cambios };
      posiciones.push(i);
    }
    vinculo.markModified("contracts");
    // La colección la escribe este servicio (abajo), sin tragarse el error como el gancho del modelo.
    vinculo.$locals.contratosLosEscribeElServicio = true;
    await vinculo.save({ session });
    await sincronizarContratosDeVinculos([vinculo._id], { session });
    return posiciones.map((i) => vinculo.contracts[i].toObject());
  });
}

/** Cambia UN contrato (ver `cambiarContratos`). */
export async function cambiarContrato(
  ref: { userProjectId: unknown; contratoKey?: unknown; posicion?: number },
  cambios: CambiosDeContrato,
  opciones: { session?: ClientSession | null } = {},
): Promise<Record<string, any>> {
  const [contrato] = await cambiarContratos(ref.userProjectId, [{ contratoKey: ref.contratoKey, posicion: ref.posicion, cambios }], opciones);
  return contrato;
}

/** La respuesta para un `ErrorDeContrato` en una ruta; `false` si el error es otro. */
export function responderErrorDeContrato(res: { status: (n: number) => { json: (b: unknown) => unknown } }, error: unknown): boolean {
  if (!(error instanceof ErrorDeContrato)) return false;
  res.status(error.status).json({ error: error.message });
  return true;
}
