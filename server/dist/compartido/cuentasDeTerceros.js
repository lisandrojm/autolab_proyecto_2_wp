import { cuitEsValido } from "./cuit.js";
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
/** La expresión para buscar un CUIT tipeado con o sin guiones («20-12345678-9» o «20123456789»). `null` si no son dígitos suficientes. Puro. */
export function regexCuitParcial(texto, minimo = 7) {
    const d = dig(texto);
    if (d.length < minimo || /[a-zA-Z]/.test(texto))
        return null;
    return d.split("").join("-?");
}
