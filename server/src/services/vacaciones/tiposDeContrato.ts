/**
 * LOS TIPOS DE CONTRATO PARA VACACIONES, DEL CATÁLOGO (23/11/2026). Ver `compartido/vacaciones/tipoDeContrato.ts`
 * por qué no se usa más el número de FRAME. Acá se cargan el catálogo y las plantillas UNA vez por pedido, y se arma:
 *  · `lectorDeTiposDeContrato`: el tipo del catálogo de un contrato (saldos, campaña, perfil).
 *  · `tiposParaVacaciones`: la lista que muestran «Visibilidad por tipo de Contrato» y la campaña de goce.
 */
import { Types } from "mongoose";
import { TipoContrato } from "../../models/TipoContrato.js";
import { ContratoFrame } from "../../models/ContratoFrame.js";
import { User } from "../../models/User.js";
import UserProject from "../../models/UserProject.js";
import { Contrato } from "../../models/Contrato.js";
import { contratosComoArray } from "../contratosDeVinculos.js";
import { esContratoVigente, hoyArgentina } from "../../utils/contratoVigencia.js";
import { tipoDelCatalogo, tipoDeLaRegla, tiposSinVacaciones, type ContratoConTipo, type PlantillaConTipo, type ReglaDeVisibilidad, type TipoDelCatalogo } from "../../compartido/vacaciones/tipoDeContrato.js";

export interface CatalogoDeTipos {
  tipos: Array<TipoDelCatalogo & { activo: boolean; orden: number; arca: { modalidad: string; servicio: string; liquidacion: string } }>;
  plantillas: PlantillaConTipo[];
}

export async function cargarCatalogoDeTipos(): Promise<CatalogoDeTipos> {
  const [tipos, plantillas]: [any[], any[]] = await Promise.all([
    TipoContrato.find({}).select("name isActive orden data.afipModalidadContrato data.afipTipoServicio data.afipModalidadLiquidacion").lean(),
    ContratoFrame.find({}).select("name data.id data.nombre contratoId contratoIds").lean(),
  ]);
  return {
    tipos: tipos.map((t) => ({
      _id: String(t._id),
      name: String(t.name || ""),
      activo: t.isActive !== false,
      orden: Number.isFinite(Number(t.orden)) ? Number(t.orden) : 9999,
      arca: { modalidad: String(t.data?.afipModalidadContrato || ""), servicio: String(t.data?.afipTipoServicio || ""), liquidacion: String(t.data?.afipModalidadLiquidacion || "") },
    })),
    plantillas: plantillas.map((p) => ({ name: p.name, data: p.data ? { id: p.data.id, nombre: p.data.nombre } : null, contratoId: p.contratoId, contratoIds: p.contratoIds || [] })),
  };
}

/** El tipo del catálogo de cada contrato, con el catálogo ya cargado. */
export async function lectorDeTiposDeContrato(cat?: CatalogoDeTipos): Promise<(c: ContratoConTipo) => string | null> {
  const { tipos, plantillas } = cat || (await cargarCatalogoDeTipos());
  return (c) => tipoDelCatalogo(c, tipos, plantillas);
}

/** Los tipos del catálogo sin vacaciones, según las reglas guardadas (viejas o nuevas). */
export async function tiposSinVacacionesDe(reglas: ReglaDeVisibilidad[] | null | undefined, cat?: CatalogoDeTipos): Promise<string[]> {
  if (!reglas?.length) return [];
  const { tipos, plantillas } = cat || (await cargarCatalogoDeTipos());
  return tiposSinVacaciones(reglas, tipos, plantillas);
}

export interface TipoParaVacaciones {
  id: string;
  name: string;
  activo: boolean;
  arca: { modalidad: string; servicio: string; liquidacion: string };
  /** Personas del tenant con un contrato vigente de este tipo. */
  vigentes: number;
  /** Lo que dice «Visibilidad por tipo de Contrato» (sin regla = con vacaciones). */
  vacationsEnabled: boolean;
}

/**
 * LA LISTA DE TIPOS para «Visibilidad por tipo de Contrato» y la campaña de goce: uno por tipo del catálogo, en su
 * orden. Van los activos, y un inactivo sólo si todavía hay alguien con un contrato vigente de ese tipo.
 */
export async function tiposParaVacaciones(tenantId: Types.ObjectId | string, reglas: ReglaDeVisibilidad[] | null | undefined): Promise<TipoParaVacaciones[]> {
  const tid = new Types.ObjectId(String(tenantId));
  const hoy = hoyArgentina();
  const [cat, usuarios] = await Promise.all([cargarCatalogoDeTipos(), User.find({ tenantId: tid, isSystem: { $ne: true } }).select("_id").lean()]);
  const delTenant = new Set(usuarios.map((u: any) => String(u._id)));
  /*
    Sólo los contratos vigentes, con los campos que hacen falta: la base está lejos. Salen de la colección
    `contratos` (D3) y la persona, de su vínculo. Un vínculo borrado no aporta: sus contratos son anulados.
  */
  const vigentes: any[] = await Contrato.find(
    { estadoContrato: "VIGENTE" },
    { userProjectId: 1, estadoContrato: 1, fecha_alta_contrato: 1, fecha_baja_contrato: 1, contrato_id: 1, nombre_contrato: 1, tipo_contrato_id: 1 },
  ).lean();
  const vinculos: any[] = await UserProject.find({ _id: { $in: [...new Set(vigentes.map((c) => String(c.userProjectId)))].map((id) => new Types.ObjectId(id)) } })
    .select("userId")
    .lean();
  const personaDelVinculo = new Map(vinculos.map((v) => [String(v._id), String(v.userId)]));
  const personas = new Map<string, Set<string>>();
  for (const c of vigentes) {
    const userId = personaDelVinculo.get(String(c.userProjectId));
    if (!userId || !delTenant.has(userId)) continue;
    if (!esContratoVigente(c, hoy)) continue;
    const t = tipoDelCatalogo(c, cat.tipos, cat.plantillas);
    if (t) (personas.get(t) || personas.set(t, new Set()).get(t)!).add(userId);
  }
  const sinVacaciones = new Set(tiposSinVacaciones(reglas, cat.tipos, cat.plantillas));
  return cat.tipos
    .map((t) => ({ id: t._id, name: t.name, activo: t.activo, arca: t.arca, vigentes: personas.get(t._id)?.size || 0, vacationsEnabled: !sinVacaciones.has(t._id), orden: t.orden }))
    .filter((t) => t.activo || t.vigentes > 0)
    .sort((a, b) => a.orden - b.orden || a.name.localeCompare(b.name, "es"))
    .map(({ orden: _o, ...t }) => t);
}

/**
 * Los tipos de contrato que aparecen en algún contrato (`GET /vacation-config/contracts-available`, para Órdenes):
 * uno por `tipo_contrato_id`, con el nombre del primer contrato que lo trae. Mira todos los vínculos, como siempre.
 *
 * Desde la colección `contratos` (D3), pero recorriendo los vínculos en su orden y sus contratos en el del array:
 * así «el primero» sigue siendo el mismo contrato que con el array.
 */
export async function tiposDeContratoDisponibles(): Promise<Array<{ id: unknown; name: string }>> {
  return UserProject.aggregate([
    { $project: { _id: 1 } },
    ...contratosComoArray(["estadoContrato", "tipo_contrato_id", "nombre_contrato"]),
    { $unwind: "$contracts" },
    // Sin los anulados: no tienen tipo y armaban un grupo vacío.
    { $match: { "contracts.estadoContrato": { $ne: "ANULADO" } } },
    { $group: { _id: "$contracts.tipo_contrato_id", name: { $first: "$contracts.nombre_contrato" } } },
    { $project: { _id: 0, id: "$_id", name: "$name" } },
    { $sort: { name: 1 } },
  ]);
}

/** Las reglas que se guardan desde «Visibilidad por tipo de Contrato»: una por tipo del catálogo. */
export function reglasParaGuardar(entrada: unknown, cat: CatalogoDeTipos): Array<{ tipoContratoId: string; contractName: string; vacationsEnabled: boolean }> {
  if (!Array.isArray(entrada)) return [];
  const nombre = new Map(cat.tipos.map((t) => [t._id, t.name]));
  const vistas = new Map<string, { tipoContratoId: string; contractName: string; vacationsEnabled: boolean }>();
  for (const r of entrada as ReglaDeVisibilidad[]) {
    const id = tipoDeLaRegla(r, cat.tipos, cat.plantillas);
    if (!id || !nombre.has(id)) continue;
    vistas.set(id, { tipoContratoId: id, contractName: nombre.get(id)!, vacationsEnabled: r.vacationsEnabled !== false });
  }
  return [...vistas.values()];
}
