import mongoose from "mongoose";

/** Las migraciones históricas sobre contracts[] no se pueden repetir después de extraer contratos. */
export async function exigirContratosEmbebidos(): Promise<void> {
  const db = mongoose.connection.db!;
  if (await db.listCollections({ name: "tipos_contratos" }, { nameOnly: true }).hasNext()) {
    throw new Error("Migración histórica deshabilitada desde el cambio de catálogo de D3. El array de contratos puede estar desactualizado.");
  }
}
