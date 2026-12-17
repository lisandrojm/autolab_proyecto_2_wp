import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Types } from "mongoose";
import { User } from "../models/User.js";
import { RoleFrame } from "../models/RoleFrame.js";
import { Categoria } from "../models/Categoria.js";
import { ConvenioGrupo } from "../models/ConvenioGrupo.js";
import UserProject from "../models/UserProject.js";
import { Contrato } from "../models/Contrato.js";
import { armarPlanilla, rangoDelMes } from "../utils/planillaJornaleros.js";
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
export async function datosPlanillaJornaleros(tenantId, mes) {
    const { desde, hasta } = rangoDelMes(mes);
    const solicitudesTodas = await User.find({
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
    }).lean();
    /*
      El contrato de cada solicitud: lo que efectivamente se contrató.
      SÓLO ESOS CONTRATOS Y SÓLO ESTOS CAMPOS, filtrados en la base. Traer los `contracts` enteros eran
      6,3 MB por mes (107 UserProjects con todo su historial): la planilla pasaba el minuto que espera
      el panel y quedaba en «Armando la planilla…» hasta caer en «No se pudo armar la planilla».
    */
    const idsSolicitudes = solicitudesTodas.map((s) => s._id);
    const contratoPorSolicitud = new Map();
    const contratos = await UserProject.aggregate([
        { $match: { "contracts.solicitudId": { $in: idsSolicitudes } } },
        { $unwind: "$contracts" },
        { $match: { "contracts.solicitudId": { $in: idsSolicitudes } } },
        {
            $project: {
                _id: 0,
                solicitudId: "$contracts.solicitudId",
                contrato_id: "$contracts.contrato_id",
                nombre_contrato: "$contracts.nombre_contrato",
                sueldo_jornada: "$contracts.sueldo_jornada",
                fechas_trabajadas: "$contracts.fechas_trabajadas",
            },
        },
    ]);
    for (const c of contratos)
        contratoPorSolicitud.set(String(c.solicitudId), c);
    const idsTipos = [...new Set([...contratoPorSolicitud.values()].map((c) => c.contrato_id).filter(Boolean).map(String))];
    const nombreDeTipo = new Map((await Contrato.find({ _id: { $in: idsTipos } }, { name: 1 }).lean()).map((t) => [String(t._id), t.name]));
    const tipoDe = (s) => {
        const c = contratoPorSolicitud.get(String(s._id));
        const delContrato = c ? c.nombre_contrato || nombreDeTipo.get(String(c.contrato_id || "")) : null;
        return String(delContrato || s.metadata?.nombre_contrato || "").trim();
    };
    const solicitudes = solicitudesTodas.filter((s) => tipoDe(s) === TIPO_CONTRATO_JORNALEROS);
    const idsPersonas = [...new Set(solicitudes.map((s) => s.metadata?.solicitudUserId).filter(Boolean).map(String))];
    const idsRoles = [...new Set(solicitudes.flatMap((s) => s.metadata?.roles_frame || []).map(String))];
    const idsCategorias = [...new Set(solicitudes.map((s) => s.metadata?.categoriaSatId).filter((id) => id && Types.ObjectId.isValid(id)).map(String))];
    const [personas, roles, categorias] = await Promise.all([
        User.find({ _id: { $in: idsPersonas }, tenantId }, { firstName: 1, lastName: 1, "metadata.apellido": 1, "metadata.nombre": 1, "metadata.numeroLegajoTango": 1 }).lean(),
        RoleFrame.find({ _id: { $in: idsRoles } }, { name: 1 }).lean(),
        Categoria.find({ _id: { $in: idsCategorias } }, { nombre: 1, grupoId: 1 }).lean(),
    ]);
    const grupos = await ConvenioGrupo.find({ _id: { $in: categorias.map((c) => c.grupoId).filter(Boolean) } }, { numero: 1, sueldoBasico: 1, sueldoAdicional: 1 }).lean();
    const personaPorId = new Map(personas.map((p) => [String(p._id), p]));
    const rolPorId = new Map(roles.map((r) => [String(r._id), r.name]));
    const numeroPorGrupo = new Map(grupos.map((g) => [String(g._id), Number(g.numero)]));
    const categoriaPorId = new Map(categorias.map((c) => [String(c._id), { nombre: c.nombre, numero: c.grupoId ? numeroPorGrupo.get(String(c.grupoId)) ?? null : null }]));
    const filas = solicitudes.map((s) => {
        const m = s.metadata || {};
        // Sin `solicitudUserId` la solicitud es el alta de alguien nuevo: la persona es ella misma.
        const persona = (m.solicitudUserId && personaPorId.get(String(m.solicitudUserId))) || s;
        const cat = categoriaPorId.get(String(m.categoriaSatId || ""));
        const contrato = contratoPorSolicitud.get(String(s._id));
        const fechasContrato = Array.isArray(contrato?.fechas_trabajadas) ? contrato.fechas_trabajadas : [];
        const fechas = fechasContrato.length ? fechasContrato : Array.isArray(m.fechasTrabajadas) && m.fechasTrabajadas.length ? m.fechasTrabajadas : m.startDate ? [m.startDate] : [];
        return {
            id: String(s._id),
            personaId: String(persona._id),
            legajo: String(persona.metadata?.numeroLegajoTango || "").trim(),
            apellido: String(persona.metadata?.apellido || persona.lastName || "").trim(),
            nombre: String(persona.metadata?.nombre || persona.firstName || "").trim(),
            rol: (m.roles_frame || []).map((id) => rolPorId.get(String(id))).filter(Boolean).join(" / "),
            categoriaNumero: cat?.numero ?? null,
            categoriaNombre: cat?.nombre || "",
            // `sueldo_jornada` del contrato es el mismo bruto por jornada que `dailyRate`, ya con lo corregido al aprobar.
            dailyRate: (contrato ? Number(contrato.sueldo_jornada) : Number(m.dailyRate)) || 0,
            fechas: [...new Set(fechas)],
        };
    });
    // La escala de LIQUIDACION (AI:AL): básico y adicional de cada grupo, como están en Configuración ARCA › Categorías.
    const gruposDelConvenio = new Map(grupos.map((g) => [Number(g.numero), { basico: Number(g.sueldoBasico) || 0, adicional: Number(g.sueldoAdicional) || 0 }]));
    return armarPlanilla(mes, filas, gruposDelConvenio);
}
export async function xlsxPlanillaJornaleros(p) {
    return generarXlsxJornaleros(await fs.promises.readFile(RUTA_PLANTILLA), p);
}
