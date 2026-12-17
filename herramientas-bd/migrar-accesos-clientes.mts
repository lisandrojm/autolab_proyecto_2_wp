import { MongoClient, ObjectId, type Db, type Document } from 'mongodb';
import { baseNoPermitida } from './base-de-trabajo.mts';

/*
  ETAPA accesos-clientes-1 (D2, §3.3 y §9.1 de la propuesta).

  Carga `usuarios_clientes` (un acceso por cuenta y cliente, con permiso `ver` o `editar`) a partir de
  las tres listas de hoy:
    - `clients.usuarios`: el permiso explícito. Prevalece.
    - `clients.assignedUsers`: hoy deja listar, abrir, modificar y borrar el cliente → `editar`.
    - `clientIds` de la cuenta o de la ficha: hoy sólo deja entrar por ese cliente → `ver`.

  Informa por tenant los accesos que se otorgan, se pierden y se conservan para consultar, editar y
  borrar, además del ingreso por cliente de las cuentas de cliente. Los administradores alcanzan todo
  antes y después. El alcance
  por proyectos a cargo no cambia y no entra en la cuenta.

  Simula por defecto. Con `--aplicar` crea los índices, inserta los accesos que faltan y verifica. No
  pisa un acceso ya cargado con otro permiso: lo informa. Repetirla no cambia nada.
*/

const { MONGO_URI, DB } = process.env;
const args = process.argv.slice(2);
const opciones = ['--aplicar', '--detalles'];
if (!MONGO_URI || !DB || baseNoPermitida(DB) || new Set(args).size !== args.length || args.some((a) => !opciones.includes(a))) {
  console.error('Uso: MONGO_URI=… DB=weprodu_propuesta node migrar-accesos-clientes.mts [--aplicar] [--detalles]');
  process.exit(1);
}
const aplicar = args.includes('--aplicar');
const detalles = args.includes('--detalles');

type Permiso = 'ver' | 'editar';
type Par = { usuarioId: string; clientId: string; fuentes: Set<string>; explicito?: Permiso };
type Decision =
  | { estado: 'cargar'; permiso: Permiso; nota?: string }
  | { estado: 'sin_cambios'; permiso: Permiso }
  | { estado: 'discrepancia'; actual: Permiso; esperado: Permiso }
  | { estado: 'pendiente' | 'descartado'; motivo: string };

const OPERACIONES = ['consultar', 'editar', 'borrar', 'ingresoCliente'] as const;

async function relevar(db: Db) {
  const [clientes, cuentas, fichas, roles, existentes] = await Promise.all([
    db.collection('clients').find({}, { projection: { tenantId: 1, name: 1, assignedUsers: 1, usuarios: 1 } }).toArray(),
    db.collection('usuarios').find({}, { projection: { tenantId: 1, roles: 1, clientIds: 1 } }).toArray(),
    db.collection('users').find({ 'clientIds.0': { $exists: true } }, { projection: { tenantId: 1, clientIds: 1 } }).toArray(),
    db.collection('roles').find({}, { projection: { name: 1 } }).toArray(),
    db.collection('usuarios_clientes').find({}).toArray(),
  ]);
  const nombreRol = new Map(roles.map((r) => [String(r._id), String(r.name || '')]));
  const cuentaPorId = new Map(cuentas.map((c) => [String(c._id), c]));
  const clientePorId = new Map(clientes.map((c) => [String(c._id), c]));
  const esAdmin = (c: Document | undefined) => !!c && (c.roles ?? []).some((r: unknown) => /^(admin|superadmin)$/i.test(nombreRol.get(String(r)) ?? ''));
  // El ingreso por cliente sólo lo usa una cuenta cuyo primer rol es «client» (ver `routes/auth.ts`).
  const esCuentaDeCliente = (c: Document | undefined) => !!c && (nombreRol.get(String((c.roles ?? [])[0])) ?? '') === 'client';
  const fichaExiste = new Set((await db.collection('users').find({}, { projection: { _id: 1 } }).toArray()).map((u) => String(u._id)));

  const pares = new Map<string, Par>();
  const par = (u: unknown, c: unknown) => {
    const k = `${u}|${c}`;
    if (!pares.has(k)) pares.set(k, { usuarioId: String(u), clientId: String(c), fuentes: new Set() });
    return pares.get(k)!;
  };
  for (const c of clientes) {
    for (const u of c.assignedUsers ?? []) par(u, c._id).fuentes.add('assignedUsers');
    for (const x of c.usuarios ?? []) {
      const p = par(x.userId, c._id);
      p.fuentes.add('usuarios');
      if (x.permiso === 'ver' || x.permiso === 'editar') p.explicito = x.permiso;
    }
  }
  for (const c of cuentas) for (const id of c.clientIds ?? []) par(c._id, id).fuentes.add('clientIds');
  for (const f of fichas) for (const id of f.clientIds ?? []) par(f._id, id).fuentes.add('clientIds');
  const existente = new Map(existentes.map((a) => [`${a.usuarioId}|${a.clientId}`, a]));

  const decisiones: { par: Par; tenant: string; decision: Decision }[] = [];
  for (const p of pares.values()) {
    const cliente = clientePorId.get(p.clientId);
    const cuenta = cuentaPorId.get(p.usuarioId);
    const tenant = String(cliente?.tenantId ?? cuenta?.tenantId ?? '?');
    const permiso: Permiso = p.explicito ?? (p.fuentes.has('assignedUsers') ? 'editar' : 'ver');
    const nota = p.explicito === 'ver' && p.fuentes.has('assignedUsers') ? 'pierde la edición: clients.usuarios dice ver' : undefined;
    const ya = existente.get(`${p.usuarioId}|${p.clientId}`);
    let decision: Decision;
    if (!cliente) decision = { estado: 'descartado', motivo: 'el cliente no existe' };
    else if (!cuenta) decision = fichaExiste.has(p.usuarioId) ? { estado: 'pendiente', motivo: 'la persona no tiene cuenta' } : { estado: 'descartado', motivo: 'la cuenta no existe' };
    else if (String(cuenta.tenantId) !== String(cliente.tenantId)) decision = { estado: 'pendiente', motivo: 'la cuenta es de otro tenant' };
    else if (ya) decision = ya.permiso === permiso ? { estado: 'sin_cambios', permiso } : { estado: 'discrepancia', actual: ya.permiso, esperado: permiso };
    else decision = { estado: 'cargar', permiso, ...(nota ? { nota } : {}) };
    decisiones.push({ par: p, tenant, decision });
  }

  // Acceso efectivo de las cuentas que no administran, antes y después.
  const accesos: Record<string, Record<string, Record<string, number>>> = {};
  const contar = (tenant: string, op: string, clase: string) => {
    const t = (accesos[tenant] ??= {});
    const o = (t[op] ??= {});
    o[clase] = (o[clase] ?? 0) + 1;
  };
  for (const { par: p, tenant, decision } of decisiones) {
    const cuenta = cuentaPorId.get(p.usuarioId);
    if (!cuenta || esAdmin(cuenta) || decision.estado === 'descartado') continue;
    const nuevoPermiso = decision.estado === 'cargar' || decision.estado === 'sin_cambios' ? decision.permiso : decision.estado === 'discrepancia' ? decision.actual : null;
    const antes = { consultar: p.fuentes.has('assignedUsers'), editar: p.fuentes.has('assignedUsers'), borrar: p.fuentes.has('assignedUsers'), ingresoCliente: p.fuentes.has('clientIds') };
    const despues = { consultar: !!nuevoPermiso, editar: nuevoPermiso === 'editar', borrar: false, ingresoCliente: !!nuevoPermiso };
    for (const op of OPERACIONES) {
      if (op === 'ingresoCliente' && !esCuentaDeCliente(cuenta)) continue;
      if (antes[op] && despues[op]) contar(tenant, op, 'conservados');
      else if (antes[op]) contar(tenant, op, 'perdidos');
      else if (despues[op]) contar(tenant, op, 'otorgados');
    }
  }
  const admins = decisiones.filter(({ par: p, decision }) => esAdmin(cuentaPorId.get(p.usuarioId)) && decision.estado !== 'descartado').length;
  return { decisiones, accesos, admins };
}

function resumir(r: Awaited<ReturnType<typeof relevar>>) {
  const porTenant: Record<string, Record<string, number>> = {};
  for (const { tenant, decision } of r.decisiones) {
    const clave = decision.estado === 'pendiente' || decision.estado === 'descartado' ? `${decision.estado}: ${decision.motivo}` : decision.estado === 'discrepancia' ? 'discrepancia' : `${decision.estado} (${decision.permiso})`;
    const t = (porTenant[tenant] ??= {});
    t[clave] = (t[clave] ?? 0) + 1;
  }
  return { porTenant, accesosDeCuentasNoAdmin: r.accesos, accesosDeAdministradores: r.admins };
}

const cliente = await MongoClient.connect(MONGO_URI);
let codigo = 0;
try {
  const db = cliente.db(DB);
  const antes = await relevar(db);
  console.log(JSON.stringify({ base: DB, modo: aplicar ? 'aplicar' : 'simulación', pares: antes.decisiones.length, ...resumir(antes) }, null, 2));
  if (detalles) {
    for (const { par: p, decision } of antes.decisiones) console.log(JSON.stringify({ usuarioId: p.usuarioId, clientId: p.clientId, fuentes: [...p.fuentes], ...decision }));
  }
  if (aplicar) {
    const col = db.collection('usuarios_clientes');
    await col.createIndex({ tenantId: 1, usuarioId: 1, clientId: 1 }, { unique: true, name: 'tenantId_1_usuarioId_1_clientId_1' });
    await col.createIndex({ tenantId: 1, clientId: 1 }, { name: 'tenantId_1_clientId_1' });
    const cargar = antes.decisiones.filter((d) => d.decision.estado === 'cargar');
    if (cargar.length) {
      const ahora = new Date();
      const r = await col.bulkWrite(cargar.map(({ par: p, tenant, decision }) => ({
        updateOne: {
          filter: { tenantId: new ObjectId(tenant), usuarioId: new ObjectId(p.usuarioId), clientId: new ObjectId(p.clientId) },
          update: { $setOnInsert: { permiso: (decision as { permiso: Permiso }).permiso, origen: 'migracion', createdAt: ahora, updatedAt: ahora } },
          upsert: true,
        },
      })), { ordered: false });
      console.log(JSON.stringify({ cargados: r.upsertedCount, previstos: cargar.length }));
    }
    const despues = await relevar(db);
    const fallan = despues.decisiones.filter((d) => d.decision.estado === 'cargar');
    console.log(JSON.stringify({ verificacion: fallan.length ? 'FALLA' : 'ok', ...resumir(despues) }, null, 2));
    if (fallan.length) codigo = 2;
  }
} finally {
  await cliente.close();
}
process.exit(codigo);
