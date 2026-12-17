/**
 * ═══════════════════════════════════════════════════════════════════════
 * PERSONA Y CUENTA A PARTIR DE UNA FICHA DE `users` (D8, 10/12/2026)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * `users` mezclaba dos cosas: quién es alguien (la persona: nombre, CUIT, domicilio, banco) y cómo
 * entra a la plataforma (la cuenta: email, contraseña, roles). D8 las separa en `personas` y
 * `usuarios`. Las dos conservan el `_id` de la ficha de origen, así que las referencias que ya existían
 * siguen resolviendo: lo que cambia es la colección donde se las busca.
 *
 * IDENTIDAD DE LA PERSONA. Es el CUIT, único por tenant. Quien declara no tener CUIT argentino
 * (`metadata.sinCuit`, típicamente extranjeros) se identifica por tipo y número de documento, también
 * únicos por tenant entre quienes lo declaran (decisión del 10/12/2026). Esas personas guardan
 * `cuit: null`, `sinCuit: true` y `documento`.
 *
 * Este módulo es la ÚNICA regla de cómo se arma cada una. La usan el migrador de la copia
 * (`herramientas-bd/migrar-personas-usuarios.mts`) y el servidor cuando habilita el acceso de una
 * persona que todavía no estaba en `personas`. No importa nada a propósito: el migrador lo carga con
 * Node sin compilar.
 */

/** Datos de la persona que se copian de `metadata` a `perfil`. */
export const CAMPOS_PERSONALES = [
  "generoId", "tipoDocumentoId", "documento", "estadoCivil", "calle", "altura", "pisoDepto", "codigoPostal",
  "localidad", "paisId", "nacionalidadId", "nacionalizado", "paisNacimientoId", "nivelEstudioId", "fechaNac",
  "fechaAlta", "telefono", "telefono2", "visa", "bancoId", "cbu", "tipoDeCuentaBancaria", "nroDeCuentaBancaria",
  "aliasBancario", "bancoReceptor", "swift", "informacionBancariaAdicional", "numeroLegajoTango", "afiliadoAlSindicato",
  "sindicatoIds", "rutaImagen", "roles_frame", "nombreValidadoArcaAt", "terminosAceptados", "registro",
];

/**
 * Datos de la persona que las primeras unificaciones no copiaban: la declaración de no tener CUIT, la
 * obra social prepaga y el circuito de cuenta bancaria.
 */
export const CAMPOS_PERSONALES_AGREGADOS = [
  "sinCuit", "osPrepaga", "tipoEntidadFinanciera", "solicitaCreacionCuenta", "sinBancoMotivo", "sinBancoDetalle",
  "cuentaBancariaConfirmada", "cuentaBancariaConfirmadaAt", "solicitaCambioCuenta", "cambioCuentaConfirmada",
  "cambioCuentaConfirmadaAt",
  // A nombre de quién se cobra y las cuentas de terceros (13/12/2026, ver `compartido/cuentasDeTerceros.ts`).
  "cobraEn", "cuentasDeTerceros",
];

type Doc = Record<string, any>;

const seleccionar = (origen: Doc, campos: string[]) =>
  Object.fromEntries(campos.filter((campo) => Object.hasOwn(origen, campo)).map((campo) => [campo, origen[campo]]));

/** Los correos que la plataforma inventó para fichas sin correo: no sirven para contactar a nadie. */
export const correoDeRelleno = (email: unknown) => typeof email === "string" && /@(pending\.com|sin-email\.invalid)$/i.test(email);

/** Tipo y número de documento normalizados: el número sin puntos, espacios ni guiones, en mayúsculas. */
export function documentoDeFicha(u: Doc): { tipoId: number | null; numero: string } {
  const m = u.metadata ?? {};
  const tipo = Number(m.tipoDocumentoId);
  return { tipoId: Number.isInteger(tipo) && tipo > 0 ? tipo : null, numero: String(m.documento ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "") };
}

/** ¿El documento alcanza para identificar a quien no tiene CUIT? Tipo conocido y al menos 5 caracteres. */
export const documentoIdentifica = (d: { tipoId: number | null; numero: string }) => d.tipoId != null && d.numero.length >= 5;

export const declaraSinCuit = (u: Doc) => u.metadata?.sinCuit === true;

/*
  NOMBRE Y CORREO: los mismos que usa la aplicación. El nombre es el de `firstName`/`lastName`, que es
  el que muestran las pantallas y el que se valida contra el Padrón de ARCA; `metadata.nombre` es el
  que vino de FRAME y sólo se usa si falta el otro. El correo es el de la ficha, al que hoy se mandan
  recibos y firmas; el de `metadata` sólo si falta. Ninguno de relleno.
*/
export function personaDesdeFicha(u: Doc) {
  const m = u.metadata ?? {};
  const email = [u.email, m.email].find((e) => e && !correoDeRelleno(e)) || null;
  const sinCuit = declaraSinCuit(u);
  return {
    _id: u._id, tenantId: u.tenantId, cuit: sinCuit ? null : String(m.cuit ?? "").replace(/\D/g, ""),
    ...(sinCuit ? { sinCuit: true, documento: documentoDeFicha(u) } : {}),
    nombre: u.firstName || m.nombre || "",
    apellido: u.lastName || m.apellido || "", emailContacto: email,
    legajoFrame: m.id ?? null, activo: m.activo === true,
    perfil: seleccionar(m, [...CAMPOS_PERSONALES, ...CAMPOS_PERSONALES_AGREGADOS]), origenIds: [u._id],
    ...seleccionar(u, ["hireDate", "createdAt", "updatedAt"]),
  };
}

/**
 * La cuenta lleva el hash tal como está (no pasa por el hook que cifra) y el estado de acceso de la
 * ficha. El nombre visible sólo se guarda en cuentas sin persona: las demás lo toman de su persona.
 */
export function cuentaDesdeFicha(u: Doc, personaId: unknown) {
  const m = u.metadata ?? {};
  const registro = seleccionar(m.registro ?? {}, ["linkId", "registradoAt"]);
  return {
    _id: u._id, tenantId: u.tenantId, personaId: personaId ?? null, email: u.email, password: u.password,
    roles: u.roles ?? [], isSystem: u.isSystem === true, activo: m.activo === true,
    ...(personaId ? {} : seleccionar(u, ["firstName", "lastName"])),
    ...seleccionar(u, ["lastLoginAt"]), clientIds: u.clientIds ?? [],
    ...(Object.keys(registro).length ? { registro } : {}),
    ...(u.isProjectResponsible === true ? { isProjectResponsible: true } : {}),
    ...seleccionar(u, ["createdAt", "updatedAt"]),
  };
}
