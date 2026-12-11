import { isDeepStrictEqual } from 'node:util';
import type { Db } from 'mongodb';

/*
  RENOMBRAR UNA COLECCIÓN SIN PERDER LO QUE SE CARGUE EN EL MEDIO.

  `renameCollection` conserva cada documento con su `_id` y los índices, y no suma una colección al
  cluster. Si el código anterior sigue corriendo después del renombre, vuelve a crear la colección vieja
  con lo que se cargue. En ese caso se mueven esos documentos a la nueva (los mismos `_id`) y la vieja se
  borra sólo si quedó todo copiado e igual.

  Lo usan `migrar-partes-novedades.mts` y `migrar-tipos-contratos.mts`.
*/

export type Estado = { origen: boolean; destino: boolean; enOrigen: number; enDestino: number; indicesOrigen: string[]; indicesDestino: string[] };
export type Decision = 'renombrar' | 'mover lo que quedó en el origen' | 'sin_cambios' | 'no hay documentos';

export async function estadoDelRenombre(db: Db, origen: string, destino: string): Promise<Estado> {
  const nombres = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  const contar = async (c: string) => (nombres.has(c) ? db.collection(c).countDocuments() : 0);
  const indices = async (c: string) => (nombres.has(c) ? (await db.collection(c).indexes()).map((i) => String(i.name)).sort() : []);
  return { origen: nombres.has(origen), destino: nombres.has(destino), enOrigen: await contar(origen), enDestino: await contar(destino), indicesOrigen: await indices(origen), indicesDestino: await indices(destino) };
}

export const decidir = (e: Estado): Decision => (e.origen && !e.destino ? 'renombrar' : e.origen && e.destino ? 'mover lo que quedó en el origen' : e.destino ? 'sin_cambios' : 'no hay documentos');

/** Aplica la decisión y verifica. Devuelve el código de salida: 0 si quedó bien, 2 si no. */
export async function aplicarRenombre(db: Db, origen: string, destino: string, antes: Estado): Promise<number> {
  const decision = decidir(antes);
  let codigo = 0;
  if (decision === 'renombrar') {
    await db.collection(origen).rename(destino);
  } else if (decision === 'mover lo que quedó en el origen') {
    const col = db.collection(destino);
    let movidos = 0, distintos = 0;
    for await (const d of db.collection(origen).find({})) {
      const ya = await col.findOne({ _id: d._id });
      if (!ya) { await col.insertOne(d); movidos++; }
      else if (!isDeepStrictEqual(ya, d)) distintos++;
    }
    console.log(JSON.stringify({ movidos, conElMismoIdYDistintos: distintos }));
    if (distintos) {
      console.error(`Hay documentos con el mismo _id y distinto contenido en ${origen} y ${destino}: ${origen} no se borra. Revisarlos a mano.`);
      codigo = 2;
    } else {
      await db.collection(origen).drop();
    }
  }
  const despues = await estadoDelRenombre(db, origen, destino);
  // Renombrar: los mismos documentos y los mismos índices. Mover: cada documento del origen quedó en el
  // destino (copiado o ya igual) y el origen ya no existe.
  const ok = decision === 'renombrar'
    ? !despues.origen && despues.enDestino === antes.enOrigen && isDeepStrictEqual(despues.indicesDestino, antes.indicesOrigen)
    : decision === 'mover lo que quedó en el origen' ? !despues.origen && despues.destino : despues.destino || decision === 'no hay documentos';
  console.log(JSON.stringify({ verificacion: ok && codigo === 0 ? 'ok' : 'FALLA', ...despues }, null, 2));
  return ok && codigo === 0 ? 0 : 2;
}
