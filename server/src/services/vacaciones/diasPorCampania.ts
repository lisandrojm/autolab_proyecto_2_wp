import { Types } from "mongoose";
import { CampaniaVacaciones } from "../../models/CampaniaVacaciones.js";
import { DiasPorCampania } from "../../models/DiasPorCampania.js";
import { User } from "../../models/User.js";
import { diasDeCampania, heredaDeLaFicha, type DiasDeCampania } from "../../compartido/vacaciones/diasPorCampania.js";

/** Los Días Extra y Días Empresa de cada persona en la campaña de un año (ver `compartido/vacaciones/diasPorCampania.ts`). */

const claveDe = (tid: unknown, userId: unknown, anio: number) => `${String(tid)}:${String(userId)}:${anio}`;

/** La campaña que se nombra en la pantalla: la lanzada; si no, la más nueva. null = ese año no tiene campaña. */
async function campaniasDelAnio(tid: Types.ObjectId, anio: number): Promise<{ nombre: string | null; hereda: boolean }> {
  const cs: any[] = await CampaniaVacaciones.find({ tenantId: tid, anio }).select("nombre estado createdAt").sort({ createdAt: -1 }).lean();
  return { nombre: (cs.find((c) => c.estado === "lanzada") || cs[0])?.nombre || null, hereda: heredaDeLaFicha(anio, cs) };
}

/** `ficha`: las personas con sus dos campos viejos (`extraVacationDays`, `usarDiasEmpresa`), de donde se hereda. */
export async function lectorDeDiasPorCampania(tenantId: unknown, anio: number, userIds?: unknown[]): Promise<{ campania: string | null; de: (ficha: any) => DiasDeCampania }> {
  const tid = new Types.ObjectId(String(tenantId));
  const [c, guardados] = await Promise.all([
    campaniasDelAnio(tid, anio),
    // Con pocas personas, por clave; para el tenant entero, todas las del año.
    DiasPorCampania.find(userIds ? { _id: { $in: userIds.map((u) => claveDe(tid, u, anio)) } } : { tenantId: tid, anio }).select("userId diasExtra usarDiasEmpresa").lean(),
  ]);
  const porPersona = new Map((guardados as any[]).map((g) => [String(g.userId), g]));
  return { campania: c.nombre, de: (ficha) => diasDeCampania(porPersona.get(String(ficha?._id)), ficha, c.hereda) };
}

export class ErrorDiasPorCampania extends Error {}

export async function guardarDiasPorCampania(tid: Types.ObjectId, anio: number, items: { userId: string; diasExtra?: number; usarDiasEmpresa?: boolean }[], actorId: string): Promise<number> {
  if (!(await campaniasDelAnio(tid, anio)).nombre) throw new ErrorDiasPorCampania(`No hay una campaña de vacaciones ${anio}: creala en Vacaciones › Campaña para cargarle días extra o Días Empresa.`);
  const ids = [...new Set(items.map((i) => i.userId))];
  const propias = await User.countDocuments({ _id: { $in: ids }, tenantId: tid });
  if (propias !== ids.length) throw new ErrorDiasPorCampania("Alguna de las personas no existe.");
  await DiasPorCampania.bulkWrite(
    items.map((i) => ({
      updateOne: {
        filter: { _id: claveDe(tid, i.userId, anio) },
        update: {
          $set: {
            tenantId: tid,
            userId: new Types.ObjectId(i.userId),
            anio,
            actualizadoPor: new Types.ObjectId(actorId),
            ...(i.diasExtra !== undefined ? { diasExtra: i.diasExtra } : {}),
            ...(i.usarDiasEmpresa !== undefined ? { usarDiasEmpresa: i.usarDiasEmpresa } : {}),
          },
        },
        upsert: true,
      },
    })),
  );
  return items.length;
}
