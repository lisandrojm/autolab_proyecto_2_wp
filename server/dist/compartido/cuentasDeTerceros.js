import { cuitEsValido } from "./cuit.js";
import { errorDeCbu } from "./cbu.js";
const dig = (v) => String(v ?? "").replace(/\D/g, "");
const txt = (v) => String(v ?? "").trim();
/** La cuenta como se guarda: CUIT y CBU sólo dígitos, textos sin espacios de más, sin campos vacíos. Puro. */
export function normalizarCuentaDeTercero(c) {
    const x = c || {};
    const banco = x.bancoId === null || x.bancoId === undefined || String(x.bancoId).trim() === "" ? null : Number(x.bancoId);
    const out = { nombre: txt(x.nombre), cuit: dig(x.cuit) };
    if (txt(x.vinculo))
        out.vinculo = txt(x.vinculo);
    if (txt(x.email))
        out.email = txt(x.email);
    if (txt(x.tipoEntidadFinanciera))
        out.tipoEntidadFinanciera = txt(x.tipoEntidadFinanciera);
    if (banco !== null && Number.isFinite(banco))
        out.bancoId = banco;
    if (txt(x.tipoDeCuentaBancaria))
        out.tipoDeCuentaBancaria = txt(x.tipoDeCuentaBancaria);
    if (dig(x.cbu))
        out.cbu = dig(x.cbu);
    if (txt(x.aliasBancario))
        out.aliasBancario = txt(x.aliasBancario);
    if (txt(x.nroDeCuentaBancaria))
        out.nroDeCuentaBancaria = txt(x.nroDeCuentaBancaria);
    if (x.creadaEl)
        out.creadaEl = x.creadaEl;
    return out;
}
/** Lo que le falta a una cuenta de tercero para guardarse. Vacío = está bien. Puro. */
export function faltasDeCuentaDeTercero(c) {
    const n = normalizarCuentaDeTercero(c);
    const faltan = [];
    if (!n.nombre)
        faltan.push("nombre o razón social");
    if (!n.cuit)
        faltan.push("CUIT");
    else if (!cuitEsValido(n.cuit))
        faltan.push("un CUIT válido");
    if (n.bancoId === undefined)
        faltan.push("entidad financiera");
    if (!n.cbu && !n.aliasBancario)
        faltan.push("CBU o alias");
    if (n.cbu && n.cbu.length !== 22)
        faltan.push("CBU de 22 dígitos");
    else if (n.cbu && errorDeCbu(n.cbu))
        faltan.push("un CBU válido (el dígito verificador no cierra)");
    return faltan;
}
/** ¿La persona tiene cargada una cuenta a su nombre? Basta con algún dato de cuenta. Puro. */
export function tieneCuentaPropia(m) {
    return !!(m && (txt(m.cbu) || txt(m.aliasBancario) || txt(m.nroDeCuentaBancaria) || (m.bancoId !== null && m.bancoId !== undefined && String(m.bancoId).trim() !== "")));
}
/** A nombre de quién se cobra; sin elegir, la propia. Puro. */
export const cobraEnDe = (m) => (m?.cobraEn === "tercero" || m?.cobraEn === "ambas" ? m.cobraEn : "propia");
/** Las cuentas de terceros que cuentan para cobrar: con `cobraEn` propia no cuenta ninguna. Puro. */
export function tercerosParaCobrar(m) {
    if (cobraEnDe(m) === "propia" || !Array.isArray(m?.cuentasDeTerceros))
        return [];
    return m.cuentasDeTerceros.map(normalizarCuentaDeTercero);
}
/** ¿Hay al menos un tercero completo (entidad + CBU o alias) para pagarle? Puro. */
export const hayTerceroConCuenta = (m) => tercerosParaCobrar(m).some((c) => c.bancoId !== undefined && (!!c.cbu || !!c.aliasBancario));
/**
 * Las cuentas con las que se le paga a la persona, en orden: la propia y después los terceros.
 *
 * La propia cuenta si tiene CBU, alias o número de cuenta (un banco elegido sin nada más no es una
 * cuenta) y si no cobra sólo por un tercero. Los terceros, los que cuentan para cobrar
 * (`tercerosParaCobrar`). Puro.
 */
export function cuentasParaMostrar(m) {
    const salida = [];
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
/** Los CUIT a validar, en orden: el de la persona y después los terceros. Sin repetir. Puro. */
export function cuitsParaConstancia(m) {
    const personal = { cuit: dig(m?.cuit), tipo: "personal" };
    const terceros = tercerosParaCobrar(m).filter((c) => c.cuit);
    // «Cobra por un tercero» sin ningún tercero cargado no debería existir (el formulario no lo deja
    // guardar); si pasa, se valida el de la persona antes que no validar nada.
    const salida = cobraEnDe(m) === "tercero" && terceros.length > 0 ? [] : [personal];
    for (const t of terceros) {
        if (salida.some((x) => x.cuit === t.cuit))
            continue;
        salida.push({ cuit: t.cuit, tipo: "tercero", titular: t.nombre });
    }
    return salida;
}
/** ¿Algún CUIT a validar es de un tercero? Ahí la pantalla marca cada uno como personal o de terceros. Puro. */
export const constanciaConTerceros = (cuits) => (cuits || []).some((c) => c.tipo === "tercero");
/** El estado del contrato con varios CUIT: activo si TODOS lo están; inactivo si alguno lo está; si no, desconocido. Puro. */
export function estadoCombinado(estados) {
    if (estados.length > 0 && estados.every((e) => e === "activo"))
        return "activo";
    if (estados.some((e) => e === "inactivo"))
        return "inactivo";
    return "desconocido";
}
/*
  UN TERCERO NO PUEDE TENER EL CUIT DE LA PERSONA (pedido del usuario, 13/12/2026: «que no deje poner el
  mismo CUIT que ya tiene como personal… porque dejaría de ser de un tercero»). Si cobra con su propio
  CUIT, es su cuenta: va en «Su cuenta».
*/
/** El tercero cargado con el mismo CUIT que la persona, si hay. Puro. */
export function terceroConCuitPropio(cuentas, cuitPropio) {
    const propio = dig(cuitPropio);
    if (!propio)
        return undefined;
    return (cuentas || []).find((c) => dig(c?.cuit) === propio);
}
/** El mensaje cuando un tercero tiene el CUIT de la persona. Puro. */
export const mensajeCuitPropioEnTercero = (t) => `El CUIT de ${t.nombre ? `«${t.nombre}»` : "un tercero"} es el mismo de la persona: un tercero tiene que facturar con otro CUIT. Si cobra con el suyo, es su cuenta: cargala en «Su cuenta».`;
/**
 * Normaliza y valida `metadata.cuentasDeTerceros` y `metadata.cobraEn` antes de guardar: la ficha de
 * Usuarios (POST y PATCH) y el registro público. Deja las cuentas normalizadas en `metadata` y conserva
 * `creadaEl` de las que ya estaban. `cuitPropio` es el de la persona (por defecto `metadata.cuit`): ningún
 * tercero puede tenerlo. Devuelve el mensaje de error, o `null` si está bien.
 */
export function prepararCuentasDeTerceros(metadata, anteriores = [], cuitPropio) {
    if (!metadata || metadata.cuentasDeTerceros === undefined)
        return null;
    if (metadata.cuentasDeTerceros === null) {
        metadata.cuentasDeTerceros = [];
        return null;
    }
    if (!Array.isArray(metadata.cuentasDeTerceros))
        return "Las cuentas de terceros tienen que ser una lista.";
    const cuentas = metadata.cuentasDeTerceros.map(normalizarCuentaDeTercero).filter((c) => Object.keys(c).some((k) => k !== "creadaEl" && c[k] !== "" && c[k] !== undefined));
    for (const [i, c] of cuentas.entries()) {
        const faltan = faltasDeCuentaDeTercero(c);
        if (faltan.length > 0)
            return `A la cuenta de tercero ${c.nombre ? `«${c.nombre}»` : `n.º ${i + 1}`} le falta: ${faltan.join(", ")}.`;
        if (!c.creadaEl)
            c.creadaEl = anteriores.find((a) => String(a?.cuit || "") === c.cuit)?.creadaEl || new Date();
    }
    const repetido = cuentas.find((c, i) => cuentas.findIndex((o) => o.cuit === c.cuit) !== i);
    if (repetido)
        return `El CUIT ${repetido.cuit} está dos veces en las cuentas de terceros.`;
    const conCuitPropio = terceroConCuitPropio(cuentas, cuitPropio !== undefined ? cuitPropio : metadata.cuit);
    if (conCuitPropio)
        return mensajeCuitPropioEnTercero(conCuitPropio);
    metadata.cuentasDeTerceros = cuentas;
    if (metadata.cobraEn !== undefined && !["propia", "tercero", "ambas", null].includes(metadata.cobraEn))
        return "«Cobra en» tiene que ser propia, tercero o ambas.";
    return null;
}
/** La expresión para buscar un CUIT tipeado con o sin guiones («20-12345678-9» o «20123456789»). `null` si no son dígitos suficientes. Puro. */
export function regexCuitParcial(texto, minimo = 7) {
    const d = dig(texto);
    if (d.length < minimo || /[a-zA-Z]/.test(texto))
        return null;
    return d.split("").join("-?");
}
