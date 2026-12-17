import { createHash } from "crypto";
import { Types } from "mongoose";
import xlsx from "xlsx";
import { User } from "../../models/User.js";
import { MovimientoCompensatorio } from "../../models/MovimientoCompensatorio.js";
import { ConfigCompensatorios } from "../../models/ConfigCompensatorios.js";
import { vencimientoDe } from "../../compartido/compensatorios/reglas.js";
import { hoyArgentina } from "../../utils/contratoVigencia.js";
import { ErrorCompensatorio, oid } from "./banco.js";
import { saldarDeudas } from "./ledger.js";

/**
 * BANCO DE COMPENSATORIOS (15/12/2026): importación inicial de los saldos que ya se llevaban en planillas.
 * Cada fila = un ajuste manual + ya validado, que vence el 31/03 del año siguiente a su fecha (hoy si no tiene).
 * La persona se busca por CUIL, DNI o email. En seco devuelve la vista previa; aplicar no duplica si se vuelve
 * a subir el mismo archivo (`claveOrigen` = huella del archivo + fila).
 */
export const COLUMNAS_IMPORTACION = ["CUIL", "DNI", "Email", "Apellido y nombre", "Días", "Fecha", "Comentario"];

export function plantillaImportacion(): Buffer {
  const hoja = xlsx.utils.aoa_to_sheet([COLUMNAS_IMPORTACION, ["20-12345678-6", "", "", "Persona de ejemplo (sólo referencia)", 2, "2026-12-01", "Saldo de la planilla 2026"]]);
  const libro = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(libro, hoja, "Compensatorios");
  return xlsx.write(libro, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

const dig = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const norm = (k: string) => k.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

function fechaDe(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (typeof v === "number") return new Date(Math.round((v - 25569) * 86400 * 1000)).toISOString().slice(0, 10);
  const t = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

export interface FilaImportada {
  fila: number;
  persona: string | null;
  userId: string | null;
  dias: number | null;
  fecha: string | null;
  vencimiento: string | null;
  comentario: string;
  error: string | null;
  yaImportada?: boolean;
}

export async function importarSaldos(tenantId: Types.ObjectId, archivo: Buffer, opciones: { enSeco: boolean; actorId: string }) {
  const huella = createHash("sha1").update(archivo).digest("hex").slice(0, 16);
  const libro = xlsx.read(archivo, { type: "buffer" });
  const hoja = libro.Sheets[libro.SheetNames[0]];
  if (!hoja) throw new ErrorCompensatorio("El archivo no tiene hojas.");
  const filas: any[] = xlsx.utils.sheet_to_json(hoja, { defval: "" });
  if (!filas.length) throw new ErrorCompensatorio("El archivo no tiene filas.");
  if (filas.length > 5000) throw new ErrorCompensatorio("Máximo 5000 filas por archivo.");

  const usuarios: any[] = await User.find({ tenantId }).select("firstName lastName email documento cuit metadata.documento metadata.cuit").lean();
  const porCuil = new Map<string, any>();
  const porDni = new Map<string, any>();
  const porEmail = new Map<string, any>();
  for (const u of usuarios) {
    for (const c of [u.cuit, u.metadata?.cuit]) if (dig(c).length === 11) porCuil.set(dig(c), u);
    for (const d of [u.documento, u.metadata?.documento]) if (dig(d).length >= 6) porDni.set(dig(d), u);
    if (u.email) porEmail.set(String(u.email).toLowerCase().trim(), u);
  }
  const config = await ConfigCompensatorios.getOrCreateDefault(tenantId);
  const hoy = hoyArgentina();

  const resultado: FilaImportada[] = filas.map((crudo, i) => {
    const r: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(crudo)) r[norm(k)] = v;
    const cuil = dig(r["cuil"] ?? r["cuit"]);
    const dni = dig(r["dni"] ?? r["documento"]);
    const email = String(r["email"] ?? "").toLowerCase().trim();
    const u = (cuil && porCuil.get(cuil)) || (dni && porDni.get(dni)) || (email && porEmail.get(email)) || (cuil.length === 11 ? porDni.get(cuil.slice(2, 10)) : null);
    const diasTexto = String(r["dias"] ?? "").replace(",", ".").trim();
    const dias = diasTexto === "" ? null : Number(diasTexto);
    const fecha = fechaDe(r["fecha"]) ?? hoy;
    const comentario = String(r["comentario"] ?? "").trim();
    let error: string | null = null;
    if (!u) error = cuil || dni || email ? "No se encontró la persona" : "Falta CUIL, DNI o email";
    else if (dias == null || !Number.isFinite(dias) || dias <= 0) error = "Días inválidos (tiene que ser mayor que 0)";
    else if (Math.round(dias * 2) !== dias * 2) error = "Los días van enteros o en medios";
    else if (fecha > hoy) error = "La fecha no puede ser futura";
    return { fila: i + 2, persona: u ? [u.firstName, u.lastName].filter(Boolean).join(" ") : null, userId: u ? String(u._id) : null, dias, fecha, vencimiento: vencimientoDe(fecha, config.vencimiento), comentario, error };
  });

  const claves = resultado.map((f) => `imp:${huella}:${f.fila}`);
  const ya = new Set(((await MovimientoCompensatorio.find({ tenantId, claveOrigen: { $in: claves } }).select("claveOrigen").lean()) as any[]).map((m) => m.claveOrigen));
  for (const f of resultado) f.yaImportada = ya.has(`imp:${huella}:${f.fila}`);

  const validas = resultado.filter((f) => !f.error && !f.yaImportada);
  if (!opciones.enSeco && validas.length) {
    await MovimientoCompensatorio.insertMany(
      validas.map((f) => ({
        tenantId,
        userId: oid(f.userId),
        tipo: "MANUAL_ADJUSTMENT",
        cantidad: f.dias,
        fechaOrigen: f.fecha,
        vencimiento: f.vencimiento,
        estado: "AVAILABLE",
        claveOrigen: `imp:${huella}:${f.fila}`,
        validadoPor: oid(opciones.actorId),
        validadoEn: new Date(),
        creadoPor: oid(opciones.actorId),
        comentario: `Importación inicial${f.comentario ? `: ${f.comentario}` : ""}`,
        importacionId: huella,
      })),
      { ordered: false },
    );
    for (const u of new Set(validas.map((f) => f.userId!))) await saldarDeudas(tenantId, u);
  }
  return {
    enSeco: opciones.enSeco,
    importacionId: huella,
    total: resultado.length,
    validas: validas.length,
    conError: resultado.filter((f) => f.error).length,
    yaImportadas: resultado.filter((f) => f.yaImportada).length,
    dias: validas.reduce((s, f) => s + (f.dias ?? 0), 0),
    filas: resultado,
  };
}
