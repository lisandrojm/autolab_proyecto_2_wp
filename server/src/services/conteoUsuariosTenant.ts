import { Types, type ClientSession } from "mongoose";
import { Tenant } from "../models/Tenant.js";

/*
  QUIÉN CUENTA COMO USUARIO DEL TENANT (`Tenant.userIds` y `usage.users.current`).

  El conteo incluye las personas del padrón y las cuentas de administración del tenant.
  Una solicitud de contratación suma recién cuando da de alta una persona nueva.

  Las dos funciones son CONDICIONALES a estar (o no) en `userIds`: sumar dos veces o restar a quien nunca
  sumó no desacomoda el número. Por eso los borrados usan `quitarDelConteo` y no un `$inc: -1` suelto.
*/

export async function sumarAlConteo(tenantId: Types.ObjectId | string, userId: Types.ObjectId | string, session?: ClientSession): Promise<void> {
  const id = new Types.ObjectId(String(userId));
  await Tenant.updateOne({ _id: tenantId, userIds: { $ne: id } }, { $addToSet: { userIds: id }, $inc: { "usage.users.current": 1 } }, { session });
}

export async function quitarDelConteo(tenantId: Types.ObjectId | string, userId: Types.ObjectId | string, session?: ClientSession): Promise<void> {
  const id = new Types.ObjectId(String(userId));
  await Tenant.updateOne({ _id: tenantId, userIds: id }, { $pull: { userIds: id }, $inc: { "usage.users.current": -1 } }, { session });
}
