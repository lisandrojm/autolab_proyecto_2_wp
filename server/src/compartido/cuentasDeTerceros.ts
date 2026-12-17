import { cuitEsValido } from "./cuit.js";
import { errorDeCbu } from "./cbu.js";

/*
  CUENTAS DE TERCEROS (13/12/2026, pedido del usuario: «que se pueda agregar una persona para facturarle; puede ser un
  tercero… o es tu cuenta, o es de terceros, o ambas… así se puede identificar desde la factura a qué usuario está
  asociada esa cuenta de terceros»).

  Hay gente que no cobra en una cuenta a su nombre: factura y cobra otro —su productora, un familiar, una sociedad—.
  Ese tercero queda en la ficha de la persona con su CUIT y sus datos bancarios (los mismos que la cuenta propia). El
  CUIT es la llave: el que figura en la factura. Buscándolo en Usuarios aparece la persona a la que está asociado.

  `cobraEn` dice a nombre de quién se cobra: la cuenta propia, la de un tercero o las dos. Sin elegir (fichas
  anteriores), vale la propia.

  Puro: lo usan el server (modelo, PATCH, chequeo de datos bancarios del alta) y la pantalla.
*/

export type CobraEn = "propia" | "tercero" | "ambas";

export interface CuentaDeTercero {
  /** Nombre y apellido o razón social del titular: quien factura. */
  nombre: string;
  /** CUIT/CUIL del titular, 11 dígitos sin guiones. Es lo que trae la factura. */
  cuit: string;
  /** Qué es de la persona: «Productora propia», «Cónyuge»… Texto libre, opcional. */
  vinculo?: string;
  email?: string;
  tipoEntidadFinanciera?: string;
  bancoId?: number | null;
  tipoDeCuentaBancaria?: string;
  cbu?: string;
  aliasBancario?: string;
  nroDeCuentaBancaria?: string;
  creadaEl?: string | Date;
}

const dig = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const txt = (v: unknown) => String(v ?? "").trim();

/** La cuenta como se guarda: CUIT y CBU sólo dígitos, textos sin espacios de más, sin campos vacíos. Puro. */
export function normalizarCuentaDeTercero(c: Partial<CuentaDeTercero> | null | undefined): CuentaDeTercero {
  const x = c || {};
  const banco = x.bancoId === null || x.bancoId === undefined || String(x.bancoId).trim() === "" ? null : Number(x.bancoId);
  const out: CuentaDeTercero = { nombre: txt(x.nombre), cuit: dig(x.cuit) };
  if (txt(x.vinculo)) out.vinculo = txt(x.vinculo);
  if (txt(x.email)) out.email = txt(x.email);
  if (txt(x.tipoEntidadFinanciera)) out.tipoEntidadFinanciera = txt(x.tipoEntidadFinanciera);
  if (banco !== null && Number.isFinite(banco)) out.bancoId = banco;
  if (txt(x.tipoDeCuentaBancaria)) out.tipoDeCuentaBancaria = txt(x.tipoDeCuentaBancaria);
  if (dig(x.cbu)) out.cbu = dig(x.cbu);
  if (txt(x.aliasBancario)) out.aliasBancario = txt(x.aliasBancario);
  if (txt(x.nroDeCuentaBancaria)) out.nroDeCuentaBancaria = txt(x.nroDeCuentaBancaria);
  if (x.creadaEl) out.creadaEl = x.creadaEl;
  return out;
}

/** Lo que le falta a una cuenta de tercero para guardarse. Vacío = está bien. Puro. */
export function faltasDeCuentaDeTercero(c: Partial<CuentaDeTercero>): string[] {
  const n = normalizarCuentaDeTercero(c);
  const faltan: string[] = [];
  if (!n.nombre) faltan.push("nombre o razón social");
  if (!n.cuit) faltan.push("CUIT");
  else if (!cuitEsValido(n.cuit)) faltan.push("un CUIT válido");
  if (n.bancoId === undefined) faltan.push("entidad financiera");
  if (!n.cbu && !n.aliasBancario) faltan.push("CBU o alias");
  if (n.cbu && n.cbu.length !== 22) faltan.push("CBU de 22 dígitos");
  else if (n.cbu && errorDeCbu(n.cbu)) faltan.push("un CBU válido (el dígito verificador no cierra)");
  return faltan;
}

/** ¿La persona tiene cargada una cuenta a su nombre? Basta con algún dato de cuenta. Puro. */
export function tieneCuentaPropia(m: { cbu?: unknown; aliasBancario?: unknown; bancoId?: unknown; nroDeCuentaBancaria?: unknown } | null | undefined): boolean {
  return !!(m && (txt(m.cbu) || txt(m.aliasBancario) || txt(m.nroDeCuentaBancaria) || (m.bancoId !== null && m.bancoId !== undefined && String(m.bancoId).trim() !== "")));
}

/** A nombre de quién se cobra; sin elegir, la propia. Puro. */
export const cobraEnDe = (m: { cobraEn?: unknown } | null | undefined): CobraEn => (m?.cobraEn === "tercero" || m?.cobraEn === "ambas" ? m.cobraEn : "propia");

/** Las cuentas de terceros que cuentan para cobrar: con `cobraEn` propia no cuenta ninguna. Puro. */
export function tercerosParaCobrar(m: { cobraEn?: unknown; cuentasDeTerceros?: unknown } | null | undefined): CuentaDeTercero[] {
  if (cobraEnDe(m) === "propia" || !Array.isArray(m?.cuentasDeTerceros)) return [];
  return (m!.cuentasDeTerceros as Partial<CuentaDeTercero>[]).map(normalizarCuentaDeTercero);
}

/** ¿Hay al menos un tercero completo (entidad + CBU o alias) para pagarle? Puro. */
export const hayTerceroConCuenta = (m: Parameters<typeof tercerosParaCobrar>[0]): boolean =>
  tercerosParaCobrar(m).some((c) => c.bancoId !== undefined && (!!c.cbu || !!c.aliasBancario));

/** Una cuenta lista para mostrar en la tarjeta o la tabla de Usuarios. */
export interface CuentaParaMostrar {
  /** `propia`: a nombre de la persona; `tercero`: de quien factura por ella. */
  tipo: "propia" | "tercero";
  /** Sólo en las de terceros: nombre o razón social y CUIT (sólo dígitos). */
  titular?: string;
  cuit?: string;
  bancoId?: number;
  tipoDeCuentaBancaria?: string;
  cbu?: string;
  aliasBancario?: string;
  nroDeCuentaBancaria?: string;
}

/**
 * Las cuentas con las que se le paga a la persona, en orden: la propia y después los terceros.
 *
 * La propia cuenta si tiene CBU, alias o número de cuenta (un banco elegido sin nada más no es una
 * cuenta) y si no cobra sólo por un tercero. Los terceros, los que cuentan para cobrar
 * (`tercerosParaCobrar`). Puro.
 */
export function cuentasParaMostrar(m: (Parameters<typeof tercerosParaCobrar>[0] & { bancoId?: unknown; tipoDeCuentaBancaria?: unknown; cbu?: unknown; aliasBancario?: unknown; nroDeCuentaBancaria?: unknown }) | null | undefined): CuentaParaMostrar[] {
  const salida: CuentaParaMostrar[] = [];
  if (m && cobraEnDe(m) !== "tercero" && (txt(m.cbu) || txt(m.aliasBancario) || txt(m.nroDeCuentaBancaria))) {
    const banco = Number(m.bancoId);
    salida.push({
      tipo: "propia",
      ...(m.bancoId !== null && m.bancoId !== undefined && m.bancoId !== "" && Number.isFinite(banco) ? { bancoId: banco } : {}),
      ...(txt(m.tipoDeCuentaBancaria) ? { tipoDeCuentaBancaria: txt(m.tipoDeCuentaBancaria) } : {}),
      ...(txt(m.cbu) ? { cbu: txt(m.cbu) } : {}),
      ...(txt(m.aliasBancario) ? { aliasBancario: txt(m.aliasBancario) } : {}),
      ...(txt(m.nroDeCuentaBancaria) ? { nroDeCuentaBancaria: txt(m.nroDeCuentaBancaria) } : {}),
    });
  }
  for (const c of tercerosParaCobrar(m)) {
    salida.push({ tipo: "tercero", titular: c.nombre, cuit: c.cuit, bancoId: c.bancoId ?? undefined, tipoDeCuentaBancaria: c.tipoDeCuentaBancaria, cbu: c.cbu, aliasBancario: c.aliasBancario, nroDeCuentaBancaria: c.nroDeCuentaBancaria });
  }
  return salida;
}

/*
  LOS CUIT QUE VALIDA EL TRÁMITE IMPOSITIVO › CONSTANCIA DE CUIT (pedido del usuario, 13/12/2026).

  «Se deben validar ambos CUIT. Lo mismo si factura sólo con un CUIT de terceros: se debe validar el
  que está en la cuenta bancaria, sea de la persona o de un tercero.» O sea, los CUIT con los que se
  factura y se cobra:
    · cobra en su cuenta → el CUIT de la persona;
    · cobra por un tercero → el de cada tercero (el de la persona no, porque no factura con él);
    · ambas → el de la persona y el de cada tercero.
  El contrato queda validado recién cuando TODOS dan activo en el Padrón (`estadoCombinado`).
*/
export type TipoCuitConstancia = "personal" | "tercero";

export interface CuitParaConstancia {
  /** Sólo dígitos, tal como está cargado: quien lo usa revisa que sea válido. */
  cuit: string;
  tipo: TipoCuitConstancia;
  /** Del tercero: su nombre o razón social. */
  titular?: string;
}

/** Lo que dio el Padrón para cada CUIT del contrato (`contracts[].constanciaAfipCuits`). */
export interface ConstanciaDeCuit extends CuitParaConstancia {
  estado?: "activo" | "inactivo" | "desconocido";
  /** El nombre o la razón social que devolvió ARCA. */
  denominacion?: string;
  consultadaAt?: string | Date;
}

/** Los CUIT a validar, en orden: el de la persona y después los terceros. Sin repetir. Puro. */
export function cuitsParaConstancia(m: (Parameters<typeof tercerosParaCobrar>[0] & { cuit?: unknown }) | null | undefined): CuitParaConstancia[] {
  const personal: CuitParaConstancia = { cuit: dig(m?.cuit), tipo: "personal" };
  const terceros = tercerosParaCobrar(m).filter((c) => c.cuit);
  // «Cobra por un tercero» sin ningún tercero cargado no debería existir (el formulario no lo deja
  // guardar); si pasa, se valida el de la persona antes que no validar nada.
  const salida: CuitParaConstancia[] = cobraEnDe(m) === "tercero" && terceros.length > 0 ? [] : [personal];
  for (const t of terceros) {
    if (salida.some((x) => x.cuit === t.cuit)) continue;
    salida.push({ cuit: t.cuit, tipo: "tercero", titular: t.nombre });
  }
  return salida;
}

/** ¿Algún CUIT a validar es de un tercero? Ahí la pantalla marca cada uno como personal o de terceros. Puro. */
export const constanciaConTerceros = (cuits: CuitParaConstancia[] | null | undefined): boolean => (cuits || []).some((c) => c.tipo === "tercero");

/** El estado del contrato con varios CUIT: activo si TODOS lo están; inactivo si alguno lo está; si no, desconocido. Puro. */
export function estadoCombinado(estados: Array<string | undefined>): "activo" | "inactivo" | "desconocido" {
  if (estados.length > 0 && estados.every((e) => e === "activo")) return "activo";
  if (estados.some((e) => e === "inactivo")) return "inactivo";
  return "desconocido";
}

/*
  UN TERCERO NO PUEDE TENER EL CUIT DE LA PERSONA (pedido del usuario, 13/12/2026: «que no deje poner el
  mismo CUIT que ya tiene como personal… porque dejaría de ser de un tercero»). Si cobra con su propio
  CUIT, es su cuenta: va en «Su cuenta».
*/
/** El tercero cargado con el mismo CUIT que la persona, si hay. Puro. */
export function terceroConCuitPropio(cuentas: Array<Partial<CuentaDeTercero>> | null | undefined, cuitPropio: unknown): Partial<CuentaDeTercero> | undefined {
  const propio = dig(cuitPropio);
  if (!propio) return undefined;
  return (cuentas || []).find((c) => dig(c?.cuit) === propio);
}

/** El mensaje cuando un tercero tiene el CUIT de la persona. Puro. */
export const mensajeCuitPropioEnTercero = (t: Partial<CuentaDeTercero>): string =>
  `El CUIT de ${t.nombre ? `«${t.nombre}»` : "un tercero"} es el mismo de la persona: un tercero tiene que facturar con otro CUIT. Si cobra con el suyo, es su cuenta: cargala en «Su cuenta».`;

/**
 * Normaliza y valida `metadata.cuentasDeTerceros` y `metadata.cobraEn` antes de guardar: la ficha de
 * Usuarios (POST y PATCH) y el registro público. Deja las cuentas normalizadas en `metadata` y conserva
 * `creadaEl` de las que ya estaban. `cuitPropio` es el de la persona (por defecto `metadata.cuit`): ningún
 * tercero puede tenerlo. Devuelve el mensaje de error, o `null` si está bien.
 */
export function prepararCuentasDeTerceros(metadata: any, anteriores: any[] = [], cuitPropio?: unknown): string | null {
  if (!metadata || metadata.cuentasDeTerceros === undefined) return null;
  if (metadata.cuentasDeTerceros === null) { metadata.cuentasDeTerceros = []; return null; }
  if (!Array.isArray(metadata.cuentasDeTerceros)) return "Las cuentas de terceros tienen que ser una lista.";
  const cuentas = metadata.cuentasDeTerceros.map(normalizarCuentaDeTercero).filter((c: any) => Object.keys(c).some((k) => k !== "creadaEl" && c[k] !== "" && c[k] !== undefined));
  for (const [i, c] of cuentas.entries()) {
    const faltan = faltasDeCuentaDeTercero(c);
    if (faltan.length > 0) return `A la cuenta de tercero ${c.nombre ? `«${c.nombre}»` : `n.º ${i + 1}`} le falta: ${faltan.join(", ")}.`;
    if (!c.creadaEl) c.creadaEl = anteriores.find((a) => String(a?.cuit || "") === c.cuit)?.creadaEl || new Date();
  }
  const repetido = cuentas.find((c: any, i: number) => cuentas.findIndex((o: any) => o.cuit === c.cuit) !== i);
  if (repetido) return `El CUIT ${repetido.cuit} está dos veces en las cuentas de terceros.`;
  const conCuitPropio = terceroConCuitPropio(cuentas, cuitPropio !== undefined ? cuitPropio : metadata.cuit);
  if (conCuitPropio) return mensajeCuitPropioEnTercero(conCuitPropio);
  metadata.cuentasDeTerceros = cuentas;
  if (metadata.cobraEn !== undefined && !["propia", "tercero", "ambas", null].includes(metadata.cobraEn)) return "«Cobra en» tiene que ser propia, tercero o ambas.";
  return null;
}

/** La expresión para buscar un CUIT tipeado con o sin guiones («20-12345678-9» o «20123456789»). `null` si no son dígitos suficientes. Puro. */
export function regexCuitParcial(texto: string, minimo = 7): string | null {
  const d = dig(texto);
  if (d.length < minimo || /[a-zA-Z]/.test(texto)) return null;
  return d.split("").join("-?");
}
