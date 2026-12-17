import { MongoClient, type Db } from 'mongodb';
import { baseNoPermitida } from './base-de-trabajo.mts';

/*
  ETAPA contadores-1 (§3.10 de la propuesta).

  Deja en `contadores` el correlativo de pedidos (`pedidos:<tenantId>`) y de partes de novedades
  (`partes:<tenantId>`) de cada tenant, en el mayor sufijo numérico que ya exista: «ABC-ORD-000123» y
  «ABC-REG-000123». La aplicación los incrementa de forma atómica desde ahí.

  La aplicación también arranca el contador sola la primera vez que lo necesita, con el mismo criterio.
  Este script lo deja listo antes del despliegue y además informa lo que el contador no ve: números con
  otro formato, repetidos, o un contador por debajo del mayor número existente.

  Simula por defecto. Con `--aplicar` sube cada contador al mayor número con `$max` (nunca lo baja) y
  verifica. Repetirla no cambia nada.
*/

const { MONGO_URI, DB } = process.env;
const args = process.argv.slice(2);
const opciones = ['--aplicar', '--detalles'];
if (!MONGO_URI || !DB || baseNoPermitida(DB) || new Set(args).size !== args.length || args.some((a) => !opciones.includes(a))) {
  console.error('Uso: MONGO_URI=… DB=weprodu_propuesta node inicializar-contadores.mts [--aplicar] [--detalles]');
  process.exit(1);
}
const aplicar = args.includes('--aplicar');
const detalles = args.includes('--detalles');

const SERIES = [
  { serie: 'pedidos', coleccion: 'orders', campo: 'orderNumber', tramo: 'ORD' },
  { serie: 'partes', coleccion: 'requests', campo: 'reportNumber', tramo: 'REG' },
] as const;

type Fila = { serie: string; tenant: string; documentos: number; sinNumero: number; otroFormato: string[]; prefijos: Record<string, number>; repetidos: number[]; mayor: number; contador: number | null; decision: string };

async function relevar(db: Db): Promise<Fila[]> {
  const filas: Fila[] = [];
  const contadores = new Map((await db.collection<{ _id: string; seq: number }>('contadores').find({}).toArray()).map((c) => [String(c._id), Number(c.seq)]));
  for (const s of SERIES) {
    const re = new RegExp(`^([A-Z0-9]+)-${s.tramo}-(\\d+)$`);
    const porTenant = new Map<string, Fila & { vistos: Map<number, number> }>();
    for await (const d of db.collection(s.coleccion).find({}, { projection: { tenantId: 1, [s.campo]: 1 } })) {
      const tenant = String(d.tenantId);
      if (!porTenant.has(tenant)) porTenant.set(tenant, { serie: s.serie, tenant, documentos: 0, sinNumero: 0, otroFormato: [], prefijos: {}, repetidos: [], mayor: 0, contador: null, decision: '', vistos: new Map() });
      const f = porTenant.get(tenant)!;
      f.documentos++;
      const valor = d[s.campo];
      if (!valor) { f.sinNumero++; continue; }
      const m = String(valor).match(re);
      if (!m) { f.otroFormato.push(String(valor)); continue; }
      f.prefijos[m[1]] = (f.prefijos[m[1]] ?? 0) + 1;
      const n = parseInt(m[2], 10);
      f.mayor = Math.max(f.mayor, n);
      f.vistos.set(n, (f.vistos.get(n) ?? 0) + 1);
    }
    for (const f of porTenant.values()) {
      f.repetidos = [...f.vistos.entries()].filter(([, c]) => c > 1).map(([n]) => n);
      const { vistos: _, ...fila } = f;
      fila.contador = contadores.get(`${s.serie}:${f.tenant}`) ?? null;
      fila.decision = fila.contador === null ? (fila.mayor > 0 ? 'crear' : 'sin números: arranca solo') : fila.contador < fila.mayor ? 'subir' : 'sin_cambios';
      filas.push(fila);
    }
  }
  return filas;
}

const resumen = (filas: Fila[]) => filas.map((f) => ({
  serie: f.serie, tenant: f.tenant, documentos: f.documentos, mayor: f.mayor, contador: f.contador, decision: f.decision,
  ...(f.sinNumero ? { sinNumero: f.sinNumero } : {}),
  ...(f.otroFormato.length ? { otroFormato: f.otroFormato.length } : {}),
  ...(f.repetidos.length ? { repetidos: f.repetidos.length } : {}),
  prefijos: f.prefijos,
}));

const cliente = await MongoClient.connect(MONGO_URI);
let codigo = 0;
try {
  const db = cliente.db(DB);
  const antes = await relevar(db);
  console.log(JSON.stringify({ base: DB, modo: aplicar ? 'aplicar' : 'simulación', series: resumen(antes) }, null, 2));
  if (detalles) for (const f of antes) if (f.otroFormato.length || f.repetidos.length) console.log(JSON.stringify({ serie: f.serie, tenant: f.tenant, otroFormato: f.otroFormato.slice(0, 50), repetidos: f.repetidos.slice(0, 50) }));
  if (aplicar) {
    const cambiar = antes.filter((f) => f.decision === 'crear' || f.decision === 'subir');
    for (const f of cambiar) await db.collection<{ _id: string; seq: number }>('contadores').updateOne({ _id: `${f.serie}:${f.tenant}` }, { $max: { seq: f.mayor } }, { upsert: true });
    const despues = await relevar(db);
    const fallan = despues.filter((f) => f.decision === 'crear' || f.decision === 'subir');
    console.log(JSON.stringify({ actualizados: cambiar.length, verificacion: fallan.length ? 'FALLA' : 'ok', series: resumen(despues) }, null, 2));
    if (fallan.length) codigo = 2;
  }
} finally {
  await cliente.close();
}
process.exit(codigo);
