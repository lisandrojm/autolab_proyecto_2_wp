import type { Db } from 'mongodb';

/** Después de D3 el nombre del catálogo viejo se reutiliza para los contratos de personas.
 * Las instalaciones anteriores pueden no tener aún el registro de cierre de la extracción. */
export async function exigirAntesDeExtraer(db: Db) {
  const cerrada = await db.collection<{ _id: string }>('migraciones_bd').findOne({ _id: 'contratos-1' });
  const contratos = db.collection('contratos');
  if (cerrada || await contratos.findOne({ userProjectId: { $exists: true } }, { projection: { _id: 1 } })
    || ((await db.listCollections({ name: 'contratos' }).hasNext()) && (await contratos.indexes()).some(i => i.key.userProjectId))) {
    throw new Error('Etapa bloqueada: contratos ya es la colección de personas. No repetir la migración del catálogo ni modificar el array original.');
  }
}
