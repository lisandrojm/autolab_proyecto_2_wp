import { isDeepStrictEqual } from "node:util";
import { mongo, Types } from "mongoose";
import { INDICE_CALIFICACION_FIN_CONTRATO } from "../models/Calificacion.js";
import { fechaISO } from "../utils/contratoVigencia.js";

const NUEVO = INDICE_CALIFICACION_FIN_CONTRATO;
const LEGADO = {
  clave: { tenantId: 1, userProjectId: 1, fechaBajaContrato: 1 },
  filtro: { origen: "fin_contrato" },
};
const FIN = { origen: "fin_contrato" };

interface Contrato {
  contratoKey?: Types.ObjectId;
  fecha_baja_contrato?: string;
}

interface Referencia {
  tenantId: Types.ObjectId;
  userProjectId: Types.ObjectId;
  userId: Types.ObjectId;
  projectId: Types.ObjectId;
}

interface CalificacionHistorica extends Referencia {
  _id: Types.ObjectId;
  fechaBajaContrato?: string;
  contratoKey?: Types.ObjectId;
}

function idValido(id: unknown): id is Types.ObjectId {
  return id instanceof Types.ObjectId;
}

function identidad(userProjectId: Types.ObjectId, userId: Types.ObjectId, projectId: Types.ObjectId) {
  return `${userProjectId}:${userId}:${projectId}`;
}

async function planificar(db: mongo.Db) {
  const calificaciones = db.collection<CalificacionHistorica>("calificaciones");
  const filas = await calificaciones.find(FIN).project<CalificacionHistorica>({
    tenantId: 1, userProjectId: 1, userId: 1, projectId: 1, fechaBajaContrato: 1, contratoKey: 1,
  }).toArray();
  const historicas = filas.filter((fila) => fila.contratoKey == null);
  const userProjectIds = historicas.map((fila) => fila.userProjectId).filter(idValido);
  const projectIds = historicas.map((fila) => fila.projectId).filter(idValido);
  const [vinculos, anulados, proyectos] = await Promise.all([
    db.collection("users_&_projects").find({ _id: { $in: userProjectIds } })
      .project({ projectId: 1, userId: 1, "contracts.contratoKey": 1, "contracts.fecha_baja_contrato": 1 }).toArray(),
    db.collection("contratos_anulados").find({ userProjectId: { $in: userProjectIds } })
      .project({ tenantId: 1, userProjectId: 1, userId: 1, projectId: 1, contratoKey: 1, "contrato.fecha_baja_contrato": 1 }).toArray(),
    db.collection("projects").find({ _id: { $in: projectIds } }).project({ tenantId: 1 }).toArray(),
  ]);
  const tenants = new Map(proyectos.map((p) => [String(p._id), String(p.tenantId)]));
  const contratosPorVinculo = new Map<string, Contrato[]>();
  for (const v of vinculos) {
    contratosPorVinculo.set(identidad(v._id, v.userId, v.projectId), v.contracts ?? []);
  }
  for (const a of anulados) {
    if (a.tenantId != null && String(a.tenantId) !== tenants.get(String(a.projectId))) continue;
    const clave = identidad(a.userProjectId, a.userId, a.projectId);
    const contratos = contratosPorVinculo.get(clave) ?? [];
    contratos.push({ contratoKey: a.contratoKey, fecha_baja_contrato: a.contrato?.fecha_baja_contrato });
    contratosPorVinculo.set(clave, contratos);
  }

  const ocupadas = new Set<string>();
  const conflictos: Types.ObjectId[] = [];
  for (const fila of filas) {
    if (fila.contratoKey == null) continue;
    const clave = `${fila.tenantId}:${fila.contratoKey}`;
    if (!idValido(fila.contratoKey) || !idValido(fila.tenantId) || ocupadas.has(clave)) conflictos.push(fila._id);
    ocupadas.add(clave);
  }
  const candidatas = new Map<string, { fila: CalificacionHistorica; contratoKey: Types.ObjectId }[]>();
  const pendientes: { id: Types.ObjectId; motivo: string }[] = [];
  for (const fila of historicas) {
    const fecha = fechaISO(fila.fechaBajaContrato);
    const mismoTenant = idValido(fila.tenantId) && tenants.get(String(fila.projectId)) === String(fila.tenantId);
    const contratos = mismoTenant && fecha
      ? (contratosPorVinculo.get(identidad(fila.userProjectId, fila.userId, fila.projectId)) ?? []).filter((c) => fechaISO(c.fecha_baja_contrato) === fecha)
      : [];
    const [contrato] = contratos;
    if (contratos.length !== 1 || !idValido(contrato?.contratoKey)) {
      const motivo = contratos.length > 1 ? "varios contratos en la fecha" : "sin contrato inequívoco con clave";
      pendientes.push({ id: fila._id, motivo });
      continue;
    }
    const clave = `${fila.tenantId}:${contrato.contratoKey}`;
    const grupo = candidatas.get(clave) ?? [];
    grupo.push({ fila, contratoKey: contrato.contratoKey });
    candidatas.set(clave, grupo);
  }
  const escrituras = [];
  for (const [clave, grupo] of candidatas) {
    if (grupo.length > 1 || ocupadas.has(clave)) {
      for (const { fila } of grupo) pendientes.push({ id: fila._id, motivo: "varias calificaciones para la misma clave" });
      continue;
    }
    const [{ fila, contratoKey }] = grupo;
    escrituras.push({
      updateOne: {
        filter: { _id: fila._id, ...FIN, tenantId: fila.tenantId, userProjectId: fila.userProjectId, userId: fila.userId, projectId: fila.projectId, fechaBajaContrato: fila.fechaBajaContrato, contratoKey: null },
        update: { $set: { contratoKey } },
      },
    });
  }
  return { total: filas.length, escrituras, pendientes, conflictos };
}

async function main() {
  const { MONGO_URI, MONGO_DB_NAME } = process.env;
  if (!MONGO_URI || !MONGO_DB_NAME) throw new Error("Definí MONGO_URI y MONGO_DB_NAME de forma explícita.");
  const opciones = process.argv.slice(2);
  if (opciones.some((arg) => arg !== "--aplicar" && arg !== "--detalles")) throw new Error("Opciones: --aplicar y --detalles.");
  const aplicar = opciones.includes("--aplicar");
  const client = new mongo.MongoClient(MONGO_URI);
  try {
    const db = client.db(MONGO_DB_NAME);
    const calificaciones = db.collection<CalificacionHistorica>("calificaciones");
    const existe = await db.listCollections({ name: calificaciones.collectionName }, { nameOnly: true }).hasNext();
    const indices = existe ? await calificaciones.indexes() : [];
    const nuevo = indices.find((i) => i.name === NUEVO.opciones.name);
    if (nuevo && (!isDeepStrictEqual(Object.entries(nuevo.key), Object.entries(NUEVO.clave)) || nuevo.unique !== true || nuevo.sparse || nuevo.collation
      || !isDeepStrictEqual(nuevo.partialFilterExpression, NUEVO.opciones.partialFilterExpression))) {
      throw new Error("El índice nuevo ya existe con una especificación distinta.");
    }
    const legados = indices.filter((i) => isDeepStrictEqual(Object.entries(i.key), Object.entries(LEGADO.clave)) && i.unique);
    if (legados.some((i) => !isDeepStrictEqual(i.partialFilterExpression, LEGADO.filtro) || i.collation)) {
      throw new Error("El índice legado tiene una especificación distinta de la ensayada.");
    }

    const plan = await planificar(db);
    const pendientesPorMotivo: Record<string, number> = {};
    for (const { motivo } of plan.pendientes) pendientesPorMotivo[motivo] = (pendientesPorMotivo[motivo] ?? 0) + 1;
    console.log(JSON.stringify({
      base: db.databaseName, etapa: "calificaciones-fin-contrato-1", modo: aplicar ? "aplicación" : "simulación",
      calificacionesFinContrato: plan.total, vincular: plan.escrituras.length, pendientesPorMotivo,
      conflictosEnClavesExistentes: plan.conflictos.length,
      crearIndice: nuevo ? null : NUEVO, indicesARetirar: legados,
      ...(opciones.includes("--detalles") ? { pendientes: plan.pendientes, conflictos: plan.conflictos } : {}),
    }, null, 2));
    if (plan.conflictos.length) throw new Error("Hay claves existentes inválidas o duplicadas en calificaciones.");
    if (!aplicar) return;

    if (!nuevo) await calificaciones.createIndex(NUEVO.clave, NUEVO.opciones);
    if (plan.escrituras.length) {
      const resultado = await calificaciones.bulkWrite(plan.escrituras);
      if (resultado.modifiedCount !== plan.escrituras.length) throw new Error("Cambió alguna calificación durante la migración. Volvé a simular.");
    }
    const verificacion = await planificar(db);
    if (verificacion.escrituras.length || verificacion.conflictos.length || verificacion.total !== plan.total) {
      throw new Error("La verificación encontró cambios pendientes o inesperados.");
    }
    for (const { name } of legados) await calificaciones.dropIndex(name);
    const finales = await calificaciones.indexes();
    if (!finales.some((i) => i.name === NUEVO.opciones.name) || legados.some((i) => finales.some((f) => f.name === i.name))) {
      throw new Error("El catálogo de índices no coincide con el plan aplicado.");
    }
    console.log(JSON.stringify({ vinculadas: plan.escrituras.length, pendientes: verificacion.pendientes.length, verificado: true }));
  } finally {
    await client.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Falló la migración de calificaciones.");
  process.exitCode = 1;
});
