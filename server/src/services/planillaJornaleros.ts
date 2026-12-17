import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Types } from "mongoose";
import { User } from "../models/User.js";
import { fichasDePersonas } from "./personas.js";
import { RoleFrame } from "../models/RoleFrame.js";
import { Categoria } from "../models/Categoria.js";
import { ConvenioGrupo } from "../models/ConvenioGrupo.js";
import { Contrato } from "../models/Contrato.js";
import { TipoContrato } from "../models/TipoContrato.js";
import { armarPlanilla, PlanillaJornaleros, rangoDelMes, SolicitudJornada } from "../utils/planillaJornaleros.js";
import { generarXlsxJornaleros } from "./planillaJornalerosXlsx.js";

/*
  LA PLANILLA DE JORNALEROS DEL MES: de la base a las filas (ver `utils/planillaJornaleros.ts`).

  La fuente es la SOLICITUD APROBADA, no el contrato: un documento de `users` («usuario fantasma»)
  vinculado a la persona real por `solicitudUserId`. Filtros:
    · `metadata.solicitudStatus = "aprobada"` y `metadata.startDate` dentro del mes.
    · NO `isSolicitud`: pasa a false al aprobarse, y filtrar por él deja el mes vacío.
    · Tipo «Jornada» DEL CONTRATO que se creó al aprobarla (`contracts[].solicitudId`), no el de la
      solicitud: la solicitud guarda lo que se PIDIÓ (lo corregido al aprobar queda en el contrato y en
      `solicitudRevision`). Pedida como Jornada y aprobada como Servicios Intercambio no entra; al revés,
      sí. El jornal y las fechas también salen del contrato. Sólo sin contrato vinculado (datos viejos)
      se usa lo de la solicitud. Los mensualizados (plazo fijo) y los de servicios van por otro circuito.
  `categoriaSatId` apunta a `categorias` (no a `categorias-sat`); el número de categoría es el del
  grupo del convenio.
*/

const DIR = path.dirname(fileURLToPath(import.meta.url));
/** `server/plantillas/` desde `src/services` (tsx) y desde `dist/services` (producción). */
export const RUTA_PLANTILLA = path.resolve(DIR, "../../plantillas/jornaleros.xlsx");

export const TIPO_CONTRATO_JORNALEROS = "Jornada";

export async function datosPlanillaJornaleros(tenantId: Types.ObjectId, mes: string): Promise<PlanillaJornaleros> {
  const { desde, hasta } = rangoDelMes(mes);
  const solicitudesTodas: any[] = await User.find(
    {
      tenantId,
      "metadata.solicitudStatus": "aprobada",
      "metadata.startDate": { $gte: desde, $lte: hasta },
    },
    // Sólo lo que lee la planilla: la `metadata` entera de cada solicitud son cientos de KB por mes.
    {
      firstName: 1,
      lastName: 1,
      "metadata.nombre_contrato": 1,
      "metadata.solicitudUserId": 1,
      "metadata.roles_frame": 1,
      "metadata.categoriaSatId": 1,
      "metadata.startDate": 1,
      "metadata.fechasTrabajadas": 1,
      "metadata.dailyRate": 1,
      "metadata.apellido": 1,
      "metadata.nombre": 1,
      "metadata.numeroLegajoTango": 1,
    },
  ).lean();

  /*
    El contrato de cada solicitud: lo que efectivamente se contrató.
    SÓLO ESOS CONTRATOS Y SÓLO ESTOS CAMPOS, filtrados en la base. Traer los `contracts` enteros eran
    6,3 MB por mes (107 UserProjects con todo su historial): la planilla pasaba el minuto que espera
    el panel y quedaba en «Armando la planilla…» hasta caer en «No se pudo armar la planilla».
  */
  const idsSolicitudes = solicitudesTodas.map((s) => s._id);
  const contratoPorSolicitud = new Map<string, any>();
  /*
    De la colección `contratos` (D3), por el índice de `solicitudId`. Los anulados no cuentan: en el array
    eran lápidas sin solicitud. Por vínculo y en el orden del array: si una solicitud tiene dos contratos
    en el mismo vínculo, queda el mismo que antes (el último).
  */
  const contratos: any[] = await Contrato.find(
    // `$type` deja usar el índice parcial de `solicitudId`; los IDs que se buscan ya son ObjectId.
    { solicitudId: { $in: idsSolicitudes, $type: "objectId" }, estadoContrato: { $ne: "ANULADO" } },
    { _id: 0, solicitudId: 1, contrato_id: 1, nombre_contrato: 1, sueldo_jornada: 1, fechas_trabajadas: 1 },
  )
    .sort({ userProjectId: 1, posicion: 1 })
    .lean();
  for (const c of contratos) contratoPorSolicitud.set(String(c.solicitudId), c);
  const idsTipos = [...new Set([...contratoPorSolicitud.values()].map((c) => c.contrato_id).filter(Boolean).map(String))];
  const nombreDeTipo = new Map((await TipoContrato.find({ _id: { $in: idsTipos } }, { name: 1 }).lean()).map((t: any) => [String(t._id), t.name]));
  const tipoDe = (s: any) => {
    const c = contratoPorSolicitud.get(String(s._id));
    const delContrato = c ? c.nombre_contrato || nombreDeTipo.get(String(c.contrato_id || "")) : null;
    return String(delContrato || s.metadata?.nombre_contrato || "").trim();
  };
  const solicitudes = solicitudesTodas.filter((s) => tipoDe(s) === TIPO_CONTRATO_JORNALEROS);

  const idsPersonas = [...new Set(solicitudes.map((s) => s.metadata?.solicitudUserId).filter(Boolean).map(String))];
  const idsRoles = [...new Set(solicitudes.flatMap((s) => s.metadata?.roles_frame || []).map(String))];
  const idsCategorias = [...new Set(solicitudes.map((s) => s.metadata?.categoriaSatId).filter((id) => id && Types.ObjectId.isValid(id)).map(String))];

  const [personas, roles, categorias] = await Promise.all([
    fichasDePersonas(idsPersonas, { tenantId }).then((m) => [...m.values()]),
    RoleFrame.find({ _id: { $in: idsRoles } }, { name: 1 }).lean(),
    Categoria.find({ _id: { $in: idsCategorias } }, { nombre: 1, grupoId: 1 }).lean(),
  ]);
  const grupos = await ConvenioGrupo.find({ _id: { $in: categorias.map((c: any) => c.grupoId).filter(Boolean) } }, { numero: 1, sueldoBasico: 1, sueldoAdicional: 1 }).lean();

  const personaPorId = new Map(personas.map((p: any) => [String(p._id), p]));
  const rolPorId = new Map(roles.map((r: any) => [String(r._id), r.name]));
  const numeroPorGrupo = new Map(grupos.map((g: any) => [String(g._id), Number(g.numero)]));
  const categoriaPorId = new Map(categorias.map((c: any) => [String(c._id), { nombre: c.nombre, numero: c.grupoId ? numeroPorGrupo.get(String(c.grupoId)) ?? null : null }]));

  const filas: SolicitudJornada[] = solicitudes.map((s) => {
    const m = s.metadata || {};
    // Sin `solicitudUserId` la solicitud es el alta de alguien nuevo: la persona es ella misma.
    const persona: any = (m.solicitudUserId && personaPorId.get(String(m.solicitudUserId))) || s;
    const cat = categoriaPorId.get(String(m.categoriaSatId || ""));
    const contrato = contratoPorSolicitud.get(String(s._id));
    const fechasContrato: string[] = Array.isArray(contrato?.fechas_trabajadas) ? contrato.fechas_trabajadas : [];
    const fechas: string[] = fechasContrato.length ? fechasContrato : Array.isArray(m.fechasTrabajadas) && m.fechasTrabajadas.length ? m.fechasTrabajadas : m.startDate ? [m.startDate] : [];
    return {
      id: String(s._id),
      personaId: String(persona._id),
      legajo: String(persona.metadata?.numeroLegajoTango || "").trim(),
      apellido: String(persona.metadata?.apellido || persona.lastName || "").trim(),
      nombre: String(persona.metadata?.nombre || persona.firstName || "").trim(),
      rol: (m.roles_frame || []).map((id: any) => rolPorId.get(String(id))).filter(Boolean).join(" / "),
      categoriaNumero: cat?.numero ?? null,
      categoriaNombre: cat?.nombre || "",
      // `sueldo_jornada` del contrato es el mismo bruto por jornada que `dailyRate`, ya con lo corregido al aprobar.
      dailyRate: (contrato ? Number(contrato.sueldo_jornada) : Number(m.dailyRate)) || 0,
      fechas: [...new Set(fechas)],
    };
  });
  // La escala de LIQUIDACION (AI:AL): básico y adicional de cada grupo, como están en Configuración ARCA › Categorías.
  const gruposDelConvenio = new Map(grupos.map((g: any) => [Number(g.numero), { basico: Number(g.sueldoBasico) || 0, adicional: Number(g.sueldoAdicional) || 0 }]));
  return armarPlanilla(mes, filas, gruposDelConvenio);
}

export async function xlsxPlanillaJornaleros(p: PlanillaJornaleros): Promise<Buffer> {
  return generarXlsxJornaleros(await fs.promises.readFile(RUTA_PLANTILLA), p);
}
