import { Types } from "mongoose";
import { type CadenaDeAprobacion } from "../../compartido/vacaciones/etapaDeAprobacion.js";
export declare function cadenaDeAprobacion(tenantId: Types.ObjectId | string, userId: Types.ObjectId | string, hoy?: string): Promise<CadenaDeAprobacion>;
