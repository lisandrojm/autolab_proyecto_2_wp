/*
  VALIDAR UN CBU/CVU Y SACAR DE ÉL LA ENTIDAD (pedido del usuario, 13/12/2026: «implementar esta
  validación de CBU en el registro… en todos los lugares donde se ingrese un CBU, y en base al CBU que
  tire el resto de los datos y los complete solos»).

  Un CBU son 22 dígitos en dos bloques, cada uno con su dígito verificador (algoritmo del BCRA):
    · bloque 1 (8): entidad (3) + sucursal (4) + verificador;
    · bloque 2 (14): número de cuenta (13) + verificador.
  Un CVU (billeteras) tiene la misma forma, pero empieza con «000» y los 4 dígitos siguientes son el
  código del proveedor (Mercado Pago = 0003).

  Lo que se puede sacar del número sin consultar a nadie es la ENTIDAD: en el ABM de Entidades
  Financieras, el `data.id` de cada banco ES su código BCRA (Nación 11, Galicia 7, Provincia 14…), así
  que los 3 primeros dígitos lo eligen solos. El titular, el CUIT y el tipo de cuenta no están en el
  número: para eso hace falta un servicio pago que consulte a COELSA.

  Puro: lo usan el server (rechazar un CBU mal copiado) y las pantallas (completar la entidad).
*/

export const CBU_LARGO = 22;

const dig = (v: unknown) => String(v ?? "").replace(/\D/g, "");

function verificadorOk(bloque: string, pesos: number[]): boolean {
  const suma = pesos.reduce((t, p, i) => t + Number(bloque[i]) * p, 0);
  return (10 - (suma % 10)) % 10 === Number(bloque[pesos.length]);
}

const PESOS_BLOQUE_1 = [7, 1, 3, 9, 7, 1, 3];
const PESOS_BLOQUE_2 = [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3];

/** ¿Los dos dígitos verificadores cierran? Sólo con los 22 dígitos. Puro. */
export function cbuValido(valor: unknown): boolean {
  const d = dig(valor);
  if (d.length !== CBU_LARGO) return false;
  return verificadorOk(d.slice(0, 8), PESOS_BLOQUE_1) && verificadorOk(d.slice(8), PESOS_BLOQUE_2);
}

/**
 * Qué está mal en un CBU completo, en palabras para quien lo cargó. `null` si está bien, vacío o
 * todavía incompleto (el largo lo avisa el contador). Puro.
 */
export function errorDeCbu(valor: unknown): string | null {
  const d = dig(valor);
  if (d.length !== CBU_LARGO) return null;
  if (!/[1-9]/.test(d)) return "El CBU no puede ser todo ceros.";
  const b1 = verificadorOk(d.slice(0, 8), PESOS_BLOQUE_1);
  const b2 = verificadorOk(d.slice(8), PESOS_BLOQUE_2);
  if (b1 && b2) return null;
  const donde = !b1 && !b2 ? "en los dos bloques" : !b1 ? "en los primeros 8 dígitos (entidad y sucursal)" : "en los últimos 14 dígitos (la cuenta)";
  return `El CBU no es válido: el dígito verificador no cierra ${donde}. Revisá que esté bien copiado.`;
}

export interface DatosDelCbu {
  /** CVU = billetera virtual (empieza con 000). */
  esCvu: boolean;
  /** Código BCRA de la entidad (los 3 primeros dígitos), en un CBU. */
  codigoEntidad?: number;
  /** Los 4 dígitos de la sucursal, en un CBU. */
  sucursal?: string;
  /** Código del proveedor de la billetera (4 dígitos), en un CVU. */
  codigoProveedor?: string;
}

/** Lo que dice el número por sí solo. `null` si no es un CBU/CVU válido. Puro. */
export function datosDelCbu(valor: unknown): DatosDelCbu | null {
  const d = dig(valor);
  if (!cbuValido(d) || errorDeCbu(d)) return null;
  if (d.startsWith("000")) return { esCvu: true, codigoProveedor: d.slice(3, 7) };
  return { esCvu: false, codigoEntidad: Number(d.slice(0, 3)), sucursal: d.slice(3, 7) };
}

/** Proveedores de CVU conocidos → cómo se llaman en el ABM (se busca por nombre: su `data.id` no es un código BCRA). */
const PROVEEDORES_CVU: Record<string, RegExp> = {
  "0003": /mercado\s*pago/i,
};

/** Una entidad del ABM, con lo mínimo para elegirla. */
export interface EntidadDelCatalogo {
  name?: string;
  tipoEntidad?: string;
  activo?: boolean;
  data?: { id?: number | string | null } | null;
}

export interface EntidadDeducida {
  /** Tipo de entidad financiera a elegir (`banco`, `billetera_virtual`…). */
  tipoEntidadFinanciera: string;
  /** El `data.id` de la entidad en el ABM, si se encontró. */
  bancoId?: number;
  /** Su nombre, para mostrarlo. */
  nombre?: string;
  esCvu: boolean;
}

/**
 * La entidad que corresponde al CBU según el ABM. Un CBU: el banco cuyo `data.id` es el código BCRA
 * (sólo los de tipo banco, que son los que tienen ese código como id). Un CVU: billetera virtual, y la
 * billetera si es un proveedor conocido. `null` si el CBU no es válido. Puro.
 */
export function entidadDelCbu(valor: unknown, catalogo: EntidadDelCatalogo[] | null | undefined): EntidadDeducida | null {
  const datos = datosDelCbu(valor);
  if (!datos) return null;
  const lista = catalogo || [];
  if (datos.esCvu) {
    const patron = PROVEEDORES_CVU[datos.codigoProveedor || ""];
    const billetera = patron ? lista.find((e) => (e.tipoEntidad || "banco") === "billetera_virtual" && patron.test(String(e.name || ""))) : undefined;
    const id = billetera ? Number(billetera.data?.id) : NaN;
    return { tipoEntidadFinanciera: "billetera_virtual", esCvu: true, ...(Number.isFinite(id) ? { bancoId: id, nombre: billetera!.name } : {}) };
  }
  const banco = lista.find((e) => (e.tipoEntidad || "banco") === "banco" && Number(e.data?.id) === datos.codigoEntidad);
  if (!banco) return { tipoEntidadFinanciera: "banco", esCvu: false };
  return { tipoEntidadFinanciera: "banco", bancoId: Number(banco.data!.id), nombre: banco.name, esCvu: false };
}

/**
 * Qué cambiar en el formulario para que tipo y entidad coincidan con el CBU. Vacío = ya coinciden (o el
 * CBU no dice nada). Se aplica solo al terminar de escribir el CBU, y como sugerencia («Usar …») si
 * después se cambia la entidad a mano.
 *
 * · CBU de un banco del ABM → tipo banco y ese banco.
 * · CBU de un código que no está en el ABM → no se toca nada, salvo que diga billetera (un CBU no es de
 *   una billetera: pasa a banco y se vacía la entidad). Las compañías financieras y cajas de crédito
 *   tienen otros códigos: si se eligió una, se respeta.
 * · CVU → billetera virtual, y la billetera si se la reconoce. Puro.
 */
export function cambiosPorCbu(
  valor: unknown,
  actual: { tipoEntidadFinanciera?: string | null; bancoId?: number | string | null },
  catalogo: EntidadDelCatalogo[] | null | undefined,
): { tipoEntidadFinanciera?: string; bancoId?: number | null } {
  const ent = entidadDelCbu(valor, catalogo);
  if (!ent) return {};
  const tipo = String(actual.tipoEntidadFinanciera || "");
  const banco = actual.bancoId === null || actual.bancoId === undefined || actual.bancoId === "" ? null : Number(actual.bancoId);
  const cambios: { tipoEntidadFinanciera?: string; bancoId?: number | null } = {};
  if (ent.bancoId !== undefined) {
    if (tipo !== ent.tipoEntidadFinanciera) cambios.tipoEntidadFinanciera = ent.tipoEntidadFinanciera;
    if (banco !== ent.bancoId) cambios.bancoId = ent.bancoId;
    return cambios;
  }
  const tipoQueNoVa = ent.esCvu ? tipo !== "billetera_virtual" && tipo !== "otro" : tipo === "billetera_virtual" || !tipo;
  if (tipoQueNoVa) {
    cambios.tipoEntidadFinanciera = ent.tipoEntidadFinanciera;
    if (banco !== null) cambios.bancoId = null;
  }
  return cambios;
}
