import { Types } from "mongoose";
import UserProject from "../models/UserProject.js";
/**
 * Normaliza una fecha de contrato ADENTRO de Mongo, igual que `fechaISO` de `contratoVigencia`:
 * "YYYY-MM-DD...", "DD/MM/YYYY" y "DD-MM-YYYY" → "YYYY-MM-DD"; vacío, "null", "-" o lo que no sea
 * texto → "". (En JS un Date pasado por `String()` tampoco matchea ningún formato, así que también da "".)
 */
export const fechaISOExpr = (campo) => ({
    $let: {
        vars: { t: { $cond: [{ $eq: [{ $type: campo }, "string"] }, { $trim: { input: campo } }, ""] } },
        in: {
            $switch: {
                branches: [
                    { case: { $in: [{ $toLower: "$$t" }, ["", "null", "undefined", "-", "—"]] }, then: "" },
                    { case: { $regexMatch: { input: "$$t", regex: /^\d{4}-\d{2}-\d{2}/ } }, then: { $substrCP: ["$$t", 0, 10] } },
                ],
                default: {
                    $let: {
                        vars: { p: { $split: ["$$t", { $cond: [{ $gt: [{ $indexOfCP: ["$$t", "/"] }, -1] }, "/", "-"] }] } },
                        in: {
                            $cond: [
                                { $and: [{ $eq: [{ $size: "$$p" }, 3] }, { $eq: [{ $strLenCP: { $arrayElemAt: ["$$p", 2] } }, 4] }] },
                                {
                                    $concat: [
                                        { $arrayElemAt: ["$$p", 2] },
                                        "-",
                                        { $cond: [{ $eq: [{ $strLenCP: { $arrayElemAt: ["$$p", 1] } }, 1] }, { $concat: ["0", { $arrayElemAt: ["$$p", 1] }] }, { $arrayElemAt: ["$$p", 1] }] },
                                        "-",
                                        { $cond: [{ $eq: [{ $strLenCP: { $arrayElemAt: ["$$p", 0] } }, 1] }, { $concat: ["0", { $arrayElemAt: ["$$p", 0] }] }, { $arrayElemAt: ["$$p", 0] }] },
                                    ],
                                },
                                "",
                            ],
                        },
                    },
                },
            },
        },
    },
});
/**
 * `esContratoVigente` como expresión de Mongo, sobre una clave `{ estado, alta, baja }` (`$$k`): estado
 * VIGENTE, alta presente y <= hoy, y sin baja o baja >= hoy. Sin estado no rige (no se adivina).
 */
export const condicionVigenteExpr = (hoy) => ({
    $and: [{ $eq: ["$$k.estado", "VIGENTE"] }, { $ne: ["$$k.alta", ""] }, { $lte: ["$$k.alta", hoy] }, { $or: [{ $eq: ["$$k.baja", ""] }, { $gte: ["$$k.baja", hoy] }] }],
});
/**
 * EL CONTRATO QUE RIGE DE CADA MIEMBRO, ELEGIDO ADENTRO DE MONGO.
 *
 * Los vínculos de un proyecto grande pesan: 254 personas con 22 contratos de promedio son 5,3 MB.
 * Traerlos para quedarse con UNO por persona hacía que `area-shift-counts` bajara ~1 MB aun pidiendo
 * cuatro campos (11 s medidos), y la Jerarquía lo repetía una vez por área. Acá la elección se hace
 * en la base con la misma regla que `getContratoActivo` —vigentes (estado VIGENTE y por fechas, etapa 3); entre ellos manda el tiempo
 * indeterminado; el más reciente por alta y, a igualdad, por carga; sin vigentes, el más reciente de
 * todos— y viaja una fila chica por persona.
 *
 * Si se toca la regla de `getContratoActivo`, hay que tocar esta también.
 *
 * Devuelve userId → contrato que rige (sólo los campos que usan los contadores y el detalle), o sin
 * entrada si la persona no tiene vínculo con el proyecto.
 */
/** Lo que devuelve siempre: lo que miran los contadores y la Jerarquía. */
// `sede_id`: la sede del contrato decide en qué fila «área · sede» cae la persona (ver `compartido/areaTurno.ts`).
// `areaId`/`shiftId`: los contratos viejos sólo tienen ésos (ver `services/equipoSegunContratos.ts`).
const CAMPOS_BASE = ["estadoContrato", "fecha_alta_contrato", "fecha_baja_contrato", "nombre_estado_empleado", "nombre_contrato", "areaShiftAssignments", "areaId", "shiftId", "sede_id"];
/**
 * `camposExtra`: campos del contrato que además hacen falta. La tabla de Gestionar Equipo pide una
 * docena —tipo, reemplazo, horario, jornadas, empresas— porque los muestra en sus columnas. Se piden
 * explícitos y no «todo el contrato» para que el peso de esto no crezca cada vez que alguien agrega
 * un campo al contrato.
 *
 * `_indice` es la posición en el array del UserProject —la que esperan editar y descargar— y `_total`
 * cuántos contratos tiene la persona en ese proyecto, que es lo que muestra la columna CONTRATOS.
 *
 * `_vigentes` (14/11/2026) viaja SÓLO cuando la persona tiene más de un contrato vigente hoy en el proyecto:
 * de cada uno, su posición, sus fechas, su nombre y su área/turno. El área del equipo es la suma de todos
 * (ver `services/equipoSegunContratos.ts`): con «el que rige» solo, quien tenía un contrato a la Mañana y
 * otro a la Tarde desaparecía de uno de los dos turnos. Son pocos (22 personas el 14/11), así que no pesa.
 */
export async function contratosQueRigenDelProyecto(projectId, hoy, camposExtra = []) {
    const campos = [...new Set([...CAMPOS_BASE, ...camposExtra])];
    const condVigente = condicionVigenteExpr(hoy);
    const filas = await UserProject.aggregate([
        { $match: { projectId: new Types.ObjectId(projectId) } },
        {
            $project: {
                userId: 1,
                contracts: 1,
                // Sin las lápidas de contratos anulados (etapa 2b): sin fechas parecían vigentes e indeterminadas.
                // Se filtran DESPUÉS de numerar: `i` sigue siendo la posición real en el array.
                claves: {
                    $filter: {
                        input: {
                            $map: {
                                input: { $range: [0, { $size: { $ifNull: ["$contracts", []] } }] },
                                as: "i",
                                in: {
                                    $let: {
                                        vars: { c: { $arrayElemAt: ["$contracts", "$$i"] } },
                                        in: {
                                            i: "$$i",
                                            anulado: { $eq: ["$$c.estadoContrato", "ANULADO"] },
                                            estado: { $ifNull: ["$$c.estadoContrato", null] },
                                            alta: fechaISOExpr("$$c.fecha_alta_contrato"),
                                            baja: fechaISOExpr("$$c.fecha_baja_contrato"),
                                            carga: { $toString: { $ifNull: ["$$c.fecha_carga", ""] } },
                                        },
                                    },
                                },
                            },
                        },
                        as: "x",
                        cond: { $not: ["$$x.anulado"] },
                    },
                },
            },
        },
        {
            $addFields: {
                // La misma regla que `esContratoVigente` (etapa 3): estado VIGENTE, ya arrancó y no terminó.
                vigentes: { $filter: { input: "$claves", as: "k", cond: condVigente } },
            },
        },
        {
            $addFields: {
                candidatos: {
                    $let: {
                        vars: { indeterminados: { $filter: { input: "$vigentes", as: "k", cond: { $eq: ["$$k.baja", ""] } } } },
                        in: { $cond: [{ $gt: [{ $size: "$$indeterminados" }, 0] }, "$$indeterminados", { $cond: [{ $gt: [{ $size: "$vigentes" }, 0] }, "$vigentes", "$claves"] }] },
                    },
                },
            },
        },
        {
            $addFields: {
                // Mismo desempate que `masReciente`: el de clave mayor, y a igualdad gana el que viene después.
                elegido: {
                    $reduce: {
                        input: "$candidatos",
                        initialValue: null,
                        in: { $cond: [{ $or: [{ $eq: ["$$value", null] }, { $gte: [{ $concat: ["$$this.alta", "|", "$$this.carga"] }, { $concat: ["$$value.alta", "|", "$$value.carga"] }] }] }, "$$this", "$$value"] },
                    },
                },
            },
        },
        {
            $project: {
                _id: 0,
                userId: 1,
                indice: "$elegido.i",
                // Cuántos contratos de verdad: sin lápidas.
                total: { $size: { $filter: { input: { $ifNull: ["$contracts", []] }, as: "c", cond: { $ne: ["$$c.estadoContrato", "ANULADO"] } } } },
                vigentes: {
                    $cond: [
                        { $gt: [{ $size: "$vigentes" }, 1] },
                        {
                            $map: {
                                input: "$vigentes",
                                as: "k",
                                in: {
                                    $let: {
                                        vars: { c: { $arrayElemAt: ["$contracts", "$$k.i"] } },
                                        in: {
                                            _indice: "$$k.i",
                                            estadoContrato: "$$c.estadoContrato", fecha_alta_contrato: "$$c.fecha_alta_contrato",
                                            fecha_baja_contrato: "$$c.fecha_baja_contrato",
                                            nombre_contrato: "$$c.nombre_contrato",
                                            nombre_estado_empleado: "$$c.nombre_estado_empleado",
                                            hora_inicio: "$$c.hora_inicio",
                                            hora_fin: "$$c.hora_fin",
                                            dias_semana: "$$c.dias_semana",
                                            areaShiftAssignments: "$$c.areaShiftAssignments",
                                            areaId: "$$c.areaId",
                                            shiftId: "$$c.shiftId",
                                        },
                                    },
                                },
                            },
                        },
                        "$$REMOVE",
                    ],
                },
                contrato: {
                    $cond: [
                        { $eq: ["$elegido", null] },
                        null,
                        {
                            $let: {
                                vars: { c: { $arrayElemAt: ["$contracts", "$elegido.i"] } },
                                in: Object.fromEntries(campos.map((campo) => [campo, `$$c.${campo}`])),
                            },
                        },
                    ],
                },
            },
        },
    ]);
    return new Map(filas.map((f) => [String(f.userId), f.contrato ? { ...f.contrato, _indice: f.indice, _total: f.total, ...(Array.isArray(f.vigentes) && f.vigentes.length > 1 ? { _vigentes: f.vigentes } : {}) } : null]));
}
/**
 * EL CONTRATO QUE RIGE DE CADA PERSONA, MIRANDO TODOS SUS PROYECTOS.
 *
 * La variante de arriba responde «en este proyecto»; ésta responde «hoy, en cualquier lado», que es
 * lo que pregunta el buscador de personas de la solicitud de contratación: al lado de cada nombre
 * dice si tiene contrato vigente y desde cuándo, sin importar de qué proyecto salga.
 *
 * Devuelve SÓLO las dos fechas porque es lo único que esa fila muestra. Antes el front recibía las
 * fechas de TODOS los contratos de TODAS las personas para calcular esto en el teléfono: 4592
 * contratos y 638 KB por página de 1000 personas, casi 11 segundos contra Atlas.
 *
 * Misma regla que `getContratoActivo`: entre los vigentes manda el de tiempo indeterminado; si no,
 * el más reciente por alta y, a igualdad, por carga; sin vigentes, el más reciente de todos.
 */
export async function contratosQueRigenDeLasPersonas(userIds, hoy, 
/**
 * Campos del contrato elegido que además hacen falta (`nombre_contrato`, `tipo_contrato`…).
 *
 * Las fechas van siempre: son las que deciden cuál rige y las que dicen si está vigente. Lo demás
 * se pide explícito y no «todo el contrato», para que esto no engorde cada vez que alguien le
 * agrega un campo al contrato.
 */
camposExtra = []) {
    const ids = userIds.map((id) => new Types.ObjectId(String(id)));
    if (ids.length === 0)
        return new Map();
    const filas = await UserProject.aggregate([
        { $match: { userId: { $in: ids } } },
        /*
          Se desarma el array y se vuelve a armar con TRES CAMPOS por contrato, no con el contrato.
    
          Una persona puede tener varios vínculos (uno por proyecto) y la elección es sobre todos sus
          contratos juntos, así que hay que juntarlos. Juntar los contratos ENTEROS para quedarse con dos
          fechas sería mover el historial completo adentro de Mongo; con las claves, cada contrato son
          tres strings cortos.
        */
        // `_pos`: la posición real en el array (06/12/2026): el elegido la devuelve, para poder renovarlo desde otra pantalla.
        { $unwind: { path: "$contracts", preserveNullAndEmptyArrays: false, includeArrayIndex: "_pos" } },
        // Sin las lápidas de contratos anulados (etapa 2b).
        { $match: { "contracts.estadoContrato": { $ne: "ANULADO" } } },
        {
            $project: {
                _id: 0,
                userId: 1,
                pos: "$_pos",
                estado: { $ifNull: ["$contracts.estadoContrato", null] },
                alta: fechaISOExpr("$contracts.fecha_alta_contrato"),
                baja: fechaISOExpr("$contracts.fecha_baja_contrato"),
                carga: { $toString: { $ifNull: ["$contracts.fecha_carga", ""] } },
                // De qué proyecto es (el vínculo): para llevar a la persona a ese proyecto («contrato de otro proyecto»).
                proyecto: { $toString: "$projectId" },
                ...Object.fromEntries(camposExtra.map((campo) => [campo, `$contracts.${campo}`])),
            },
        },
        { $group: { _id: "$userId", claves: { $push: { estado: "$estado", alta: "$alta", baja: "$baja", carga: "$carga", proyecto: "$proyecto", pos: "$pos", ...Object.fromEntries(camposExtra.map((campo) => [campo, `$${campo}`])) } } } },
        {
            $addFields: {
                // La misma regla que `esContratoVigente` (etapa 3).
                vigentes: { $filter: { input: "$claves", as: "k", cond: condicionVigenteExpr(hoy) } },
            },
        },
        {
            $addFields: {
                candidatos: {
                    $let: {
                        vars: { indeterminados: { $filter: { input: "$vigentes", as: "k", cond: { $eq: ["$$k.baja", ""] } } } },
                        in: { $cond: [{ $gt: [{ $size: "$$indeterminados" }, 0] }, "$$indeterminados", { $cond: [{ $gt: [{ $size: "$vigentes" }, 0] }, "$vigentes", "$claves"] }] },
                    },
                },
            },
        },
        {
            $addFields: {
                elegido: {
                    $reduce: {
                        input: "$candidatos",
                        initialValue: null,
                        in: { $cond: [{ $or: [{ $eq: ["$$value", null] }, { $gte: [{ $concat: ["$$this.alta", "|", "$$this.carga"] }, { $concat: ["$$value.alta", "|", "$$value.carga"] }] }] }, "$$this", "$$value"] },
                    },
                },
            },
        },
        { $project: { _id: 1, elegido: 1 } },
    ]);
    return new Map(filas.map((f) => [
        String(f._id),
        f.elegido
            ? {
                estadoContrato: f.elegido.estado ?? null,
                fecha_alta_contrato: f.elegido.alta || "",
                fecha_baja_contrato: f.elegido.baja || "",
                projectId: f.elegido.proyecto || null,
                // En qué posición del vínculo está (06/12/2026): para renovarlo desde Antigüedad ARCA.
                indice: typeof f.elegido.pos === "number" ? f.elegido.pos : null,
                ...Object.fromEntries(camposExtra.map((campo) => [campo, f.elegido[campo] ?? null])),
            }
            : null,
    ]));
}
