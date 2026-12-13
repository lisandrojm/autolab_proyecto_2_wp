/*
  DE QUÉ CONTRATO ES CADA ARCHIVO DE LAS CARPETAS DE FIRMA (13/12/2026, pedido del usuario: «que Para firmar, Enviado
  a la firma y Firmados tengan las mismas columnas que Contratos»). Las tres bandejas listan archivos de Dropbox; para
  dibujar las columnas del padrón hay que saber de qué contrato es cada uno. Se resuelve en el navegador, con la misma
  lista de contratos que baja Contratación | Todos (sin pedidos nuevos al server), en este orden:

  1. EL CÓDIGO «ID-000123» del nombre: va en el nombre del contrato, de cada release y de la constancia de alta que
     genera la plataforma, y no se repite nunca. Es lo que usa el server cuando vuelve un aviso de Dropbox Sign.
  2. EL NOMBRE ENTERO: el archivo se llama igual que el documento que se generó (los de antes del código).
  3. LAS ANCLAS: la persona (CUIT o, sin CUIT, el email) y la fecha de alta del contrato entre las fechas del nombre.
     Con varios contratos posibles gana el que también tiene la fecha de baja en el nombre, y después el más nuevo.

  Si nada de eso alcanza, el archivo queda sin contrato pero con la persona, si se la reconoce: así un recibo de
  sueldo o un documento viejo muestra al menos de quién es. Mismo criterio que `server/src/utils/anclasNombre.ts`
  (que no se puede importar desde acá): CUIT pelado de once dígitos que no sea el de la empleadora, email con
  «-ARROBA-», fechas YYYYMMDD sueltas.
*/

export interface FilaBuscable {
  userName: string;
  userEmail?: string;
  cuit?: string;
  fecha_alta_contrato?: string;
  fecha_baja_contrato?: string | null;
  fecha_carga?: string;
  firmaContratoNombre?: string;
  firmaReleases?: { nombre: string }[];
  altaDocumentoNombre?: string;
  constanciaArca?: { documento?: { codigo?: string; nombre?: string } | null } | null;
  /** Las solicitudes sin aprobar del padrón: no tienen documentos y no se buscan. */
  solicitudPendienteId?: string;
}

export interface ContratoDelArchivo<T> {
  contrato: T | null;
  /** Una fila de la persona (cualquiera de sus contratos), cuando no se encontró el contrato. */
  persona: T | null;
  /** `persona`: no es de un contrato (un recibo, una vacación): el contrato de la persona que regía en su período. */
  por: "codigo" | "nombre" | "anclas" | "persona" | null;
}

const RE_CODIGO = /(?<![A-Za-z0-9])(ID-\d{6,})(?!\d)/i;
const RE_CUIT = /(?<!\d)(?<!Empresa-)(?<!empresa-)(?<!EMPRESA-)(\d{2}-?\d{8}-?\d)(?!\d)/;
const RE_CUIL_ETIQUETADO = /(?:^|_)CUIL-(\d{11})/i;
const RE_FECHA = /(?<!\d)(?<!(?:DNI|CI|LE|LC|PAS|DOC|ID)-)(\d{8})(?!\d)/gi;
const RE_EMAIL = /([A-Za-z0-9.%+-]+)-ARROBA-([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/i;

const sinExtension = (n: string) => String(n || "").replace(/\.pdf$/i, "").trim().toLowerCase();
const soloDigitos = (s: unknown) => String(s ?? "").replace(/\D/g, "");
/** Sólo letras y números: el email del nombre viene con sus símbolos cambiados (ver `normalizarEmail` del server). */
const normalizarEmail = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
/** «2026-12-10» o «2026-12-10T…» → «20261210». */
const fechaCompacta = (s: unknown) => soloDigitos(String(s ?? "").slice(0, 10));

export interface AnclasArchivo {
  codigo: string;
  cuit: string;
  /** El email del nombre, normalizado. Lleva pegado adelante el nombre de la persona: se compara por cómo termina. */
  email: string;
  fechas: string[];
}

export function anclasDelArchivo(nombre: string): AnclasArchivo {
  const n = String(nombre || "");
  const etiquetado = RE_CUIL_ETIQUETADO.exec(n);
  const suelto = etiquetado ? null : RE_CUIT.exec(n);
  const cuit = etiquetado ? etiquetado[1] : suelto ? soloDigitos(suelto[1]) : "";
  const email = RE_EMAIL.exec(n);
  const fechas: string[] = [];
  const re = new RegExp(RE_FECHA.source, "gi");
  // Sin el CUIT: «20-11111111-1» tiene ocho dígitos en el medio que se leerían como una fecha.
  const sinCuit = suelto ? n.replace(suelto[1], "") : n;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sinCuit))) fechas.push(m[1]);
  return { codigo: (RE_CODIGO.exec(n)?.[1] || "").toUpperCase(), cuit: cuit.length === 11 ? cuit : "", email: email ? normalizarEmail(`${email[1]}${email[2]}`) : "", fechas };
}

/** Arma el índice una vez (la lista del padrón tiene miles de contratos) y devuelve la búsqueda. */
export function indiceDeContratos<T extends FilaBuscable>(filas: T[]): (nombreArchivo: string) => ContratoDelArchivo<T> {
  const porCodigo = new Map<string, T>();
  const porNombre = new Map<string, T>();
  const porCuit = new Map<string, T[]>();
  const conEmail: Array<{ email: string; fila: T }> = [];
  for (const f of filas) {
    if (f.solicitudPendienteId) continue;
    const nombres = [f.firmaContratoNombre, f.altaDocumentoNombre, f.constanciaArca?.documento?.nombre, ...(f.firmaReleases || []).map((x) => x.nombre)].filter(Boolean) as string[];
    for (const nom of nombres) {
      porNombre.set(sinExtension(nom), f);
      const c = RE_CODIGO.exec(nom)?.[1];
      if (c) porCodigo.set(c.toUpperCase(), f);
    }
    const codigoConstancia = f.constanciaArca?.documento?.codigo;
    if (codigoConstancia) porCodigo.set(codigoConstancia.toUpperCase(), f);
    const cuit = soloDigitos(f.cuit);
    if (cuit.length === 11) porCuit.set(cuit, [...(porCuit.get(cuit) || []), f]);
    const email = normalizarEmail(f.userEmail);
    if (email.length >= 6) conEmail.push({ email, fila: f });
  }

  const deLaPersona = (a: AnclasArchivo): T[] => {
    if (a.cuit && porCuit.has(a.cuit)) return porCuit.get(a.cuit)!;
    if (!a.email) return [];
    return conEmail.filter((x) => a.email.endsWith(x.email)).map((x) => x.fila);
  };

  return (nombreArchivo: string) => {
    const a = anclasDelArchivo(nombreArchivo);
    if (a.codigo && porCodigo.has(a.codigo)) return { contrato: porCodigo.get(a.codigo)!, persona: null, por: "codigo" };
    const exacto = porNombre.get(sinExtension(nombreArchivo));
    if (exacto) return { contrato: exacto, persona: null, por: "nombre" };
    const suyos = deLaPersona(a);
    const conAlta = suyos.filter((f) => f.fecha_alta_contrato && a.fechas.includes(fechaCompacta(f.fecha_alta_contrato)));
    if (conAlta.length > 0) {
      const puntaje = (f: T) => (f.fecha_baja_contrato && a.fechas.includes(fechaCompacta(f.fecha_baja_contrato)) ? 1 : 0);
      const elegido = [...conAlta].sort((x, y) => puntaje(y) - puntaje(x) || String(y.fecha_carga || "").localeCompare(String(x.fecha_carga || "")))[0];
      return { contrato: elegido, persona: null, por: "anclas" };
    }
    const persona = [...suyos].sort((x, y) => String(y.fecha_carga || "").localeCompare(String(x.fecha_carga || "")))[0] || null;
    return { contrato: null, persona, por: null };
  };
}

/*
  LOS ARCHIVOS QUE NO SON DE UN CONTRATO, PERO SÍ DE UNA PERSONA CON CONTRATO (13/12/2026, pedido del usuario: «está
  mostrando gente sin contrato que no puede ser que no lo tenga»). Un recibo de sueldo (o un documento de vacaciones)
  no se genera para un contrato, pero la persona trabaja con uno: se muestra el contrato que regía en el período del
  archivo. Esa persona puede tener sólo contratos importados de FRAME/WP, que no están en la lista de Todos (sólo los
  creados en WeProdu), así que sus contratos se piden aparte, por persona y sólo para la página a la vista.
*/

/**
 * Lo que se le pide al server para encontrar a la persona: un pedazo de su email, SÓLO letras y números. La búsqueda del
 * server escapa los símbolos y después intercala espacios opcionales letra por letra, así que con un «@» o un «.» la
 * expresión queda rota y no encuentra nada. El local puede venir pegado al nombre («LUCAS-GABRIEL-lucasramirez»): se
 * toma el último tramo y, de él, el pedazo alfanumérico más largo. Lo que vuelve se confirma con `esDeLaPersona`.
 */
export function busquedaDePersona(nombre: string): string {
  const m = RE_EMAIL.exec(String(nombre || ""));
  if (!m) return "";
  const tramos = m[1].split("-").filter(Boolean);
  const pedazos = (tramos[tramos.length - 1] || "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  // El más largo; a igual largo, el último (en «lucas.maeda», el apellido: «lucas» trae a medio padrón).
  const mejor = pedazos.reduce((m, p) => (p.length >= m.length ? p : m), "");
  return mejor.length >= 4 ? mejor : "";
}

/** Las filas de cada persona (por CUIT o, sin CUIT, por email), para buscar las de la persona de un archivo. */
export function indiceDePersonas<T extends FilaBuscable>(filas: T[]): (nombreArchivo: string) => T[] {
  const porCuit = new Map<string, T[]>();
  const conEmail: Array<{ email: string; fila: T }> = [];
  for (const f of filas) {
    if (f.solicitudPendienteId) continue;
    const cuit = soloDigitos(f.cuit);
    if (cuit.length === 11) porCuit.set(cuit, [...(porCuit.get(cuit) || []), f]);
    const email = normalizarEmail(f.userEmail);
    if (email.length >= 6) conEmail.push({ email, fila: f });
  }
  return (nombreArchivo: string) => {
    const a = anclasDelArchivo(nombreArchivo);
    if (a.cuit && porCuit.has(a.cuit)) return porCuit.get(a.cuit)!;
    if (!a.email) return [];
    return conEmail.filter((x) => a.email.endsWith(x.email)).map((x) => x.fila);
  };
}

/** ¿Esta fila es de la persona del archivo? Por CUIT si los dos lo tienen; si no, el email del nombre termina con el suyo. */
export function esDeLaPersona(nombre: string, f: FilaBuscable): boolean {
  const a = anclasDelArchivo(nombre);
  const cuit = soloDigitos(f.cuit);
  if (a.cuit && cuit.length === 11) return a.cuit === cuit;
  const email = normalizarEmail(f.userEmail);
  return !!a.email && email.length >= 6 && a.email.endsWith(email);
}

/** El período del archivo (YYYY-MM-DD): el mes del recibo, las fechas del nombre o, si no hay, el día en que llegó a la carpeta. */
export function periodoDelArchivo(nombre: string, llegada?: string): { desde: string; hasta: string } | null {
  const rec = /REC_SUELDO_(\d{4})_PERIODO_(\d{1,2})(?!\d)/i.exec(nombre);
  if (rec) {
    const anio = Number(rec[1]);
    const mes = Number(rec[2]);
    if (mes >= 1 && mes <= 12) {
      const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
      const mm = String(mes).padStart(2, "0");
      return { desde: `${anio}-${mm}-01`, hasta: `${anio}-${mm}-${String(ultimo).padStart(2, "0")}` };
    }
  }
  const fechas = anclasDelArchivo(nombre).fechas.filter((f) => Number(f.slice(4, 6)) >= 1 && Number(f.slice(4, 6)) <= 12);
  const iso = (f: string) => `${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6, 8)}`;
  if (fechas.length) return { desde: iso(fechas[0]), hasta: iso(fechas[fechas.length - 1]) };
  const dia = String(llegada || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(dia) ? { desde: dia, hasta: dia } : null;
}

/**
 * El contrato de la persona que regía en el período: el que se superpone (el de alta más nueva si hay varios); si
 * ninguno, el último que empezó antes del fin del período; si tampoco, el más nuevo.
 */
export function contratoDelPeriodo<T extends FilaBuscable>(filas: T[], periodo: { desde: string; hasta: string } | null): T | null {
  const contratos = filas.filter((f) => !f.solicitudPendienteId && f.fecha_alta_contrato);
  if (contratos.length === 0) return null;
  const alta = (f: T) => String(f.fecha_alta_contrato || "").slice(0, 10);
  const baja = (f: T) => String(f.fecha_baja_contrato || "").slice(0, 10);
  const porAlta = [...contratos].sort((x, y) => alta(y).localeCompare(alta(x)));
  if (!periodo) return porAlta[0];
  return porAlta.find((f) => alta(f) <= periodo.hasta && (!baja(f) || baja(f) >= periodo.desde)) || porAlta.find((f) => alta(f) <= periodo.hasta) || porAlta[0];
}
