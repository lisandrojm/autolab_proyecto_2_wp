import { MongoClient } from 'mongodb';

const { MONGO_URI, DB } = process.env;
if (!MONGO_URI || !DB) {
  console.error('Indicá MONGO_URI y DB explícitamente. Para simular, usá credenciales de lectura.');
  process.exit(1);
}
const argumentos = process.argv.slice(2);
if (argumentos.length > 1 || (argumentos.length === 1 && argumentos[0] !== '--aplicar')) {
  console.error('Uso: node diagnostico-saldos.mjs [--aplicar]');
  process.exit(1);
}
const aplicar = argumentos.length === 1;

const coleccion = 'user_order_balances';
const camposLegados = ['tenantId', 'userId', 'orderConfigId', 'year'];
const claveLegada = Object.fromEntries(camposLegados.map((campo) => [campo, `$${campo}`]));
const camposPorSubtipo = [...camposLegados, 'subtypeId'];
const nombreIndiceB15 = 'tenantId_1_userId_1_orderConfigId_1_year_1';

function coincideClave(indice, campos) {
  return Object.keys(indice.key).length === campos.length
    && campos.every((campo) => [1, -1].includes(indice.key[campo]));
}

function esUnicoCompleto(indice) {
  return !!indice?.unique && !indice.sparse && !indice.partialFilterExpression
    && (!indice.collation || indice.collation.locale === 'simple');
}

function esIndiceB15(indice) {
  const claveEsperada = Object.fromEntries(camposLegados.map((campo) => [campo, 1]));
  return esUnicoCompleto(indice) && JSON.stringify(indice.key) === JSON.stringify(claveEsperada);
}

const client = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 5000 });

try {
  await client.connect();
  const db = client.db(DB);
  const [info] = await db.listCollections({ name: coleccion }, { nameOnly: true }).toArray();
  const informe = { base: db.databaseName, coleccion, existe: info?.type === 'collection' };
  if (aplicar && !informe.existe) {
    console.error(`Falta la colección ${coleccion} en ${db.databaseName}.`);
    process.exitCode = 1;
  }

  if (informe.existe) {
    const saldos = db.collection(coleccion);
    const [indices, documentos, [grupos]] = await Promise.all([
      saldos.indexes(),
      saldos.countDocuments(),
      saldos.aggregate([
        {
          $group: {
            _id: { ...claveLegada, subtypeId: { $ifNull: ['$subtypeId', null] } },
            documentos: { $sum: 1 },
          },
        },
        {
          $facet: {
            duplicadosPorSubtipo: [
              { $match: { documentos: { $gt: 1 } } },
              { $count: 'grupos' },
            ],
            gruposConVariosSubtipos: [
              {
                $group: {
                  _id: Object.fromEntries(camposLegados.map((campo) => [campo, `$_id.${campo}`])),
                  subtipos: { $sum: 1 },
                },
              },
              { $match: { subtipos: { $gt: 1 } } },
              { $count: 'grupos' },
            ],
          },
        },
      ]).toArray(),
    ]);

    informe.documentos = documentos;
    informe.indices = indices;
    informe.indicesUnicosLegados = indices.filter((i) => i.unique && coincideClave(i, camposLegados)).map((i) => i.name);
    informe.indicesUnicosPorSubtipo = indices.filter((i) => i.unique && coincideClave(i, camposPorSubtipo)).map((i) => i.name);
    // Un ajuste general (subtypeId nulo o ausente) cuenta como un grupo separado.
    informe.gruposConVariosSubtipos = grupos?.gruposConVariosSubtipos[0]?.grupos ?? 0;
    informe.gruposDuplicadosPorSubtipo = grupos?.duplicadosPorSubtipo[0]?.grupos ?? 0;

    const indiceAnterior = indices.find((indice) => indice.name === nombreIndiceB15);
    const tieneIndicePorSubtipo = (lista) => lista.some((indice) => esUnicoCompleto(indice) && coincideClave(indice, camposPorSubtipo));
    const indicePorSubtipoConfirmado = tieneIndicePorSubtipo(indices);
    informe.retiroB15 = { indice: indiceAnterior?.name ?? null, indicePorSubtipoConfirmado, estado: 'simulación' };

    if (!indicePorSubtipoConfirmado || (indiceAnterior && !esIndiceB15(indiceAnterior))
      || (!indiceAnterior && informe.indicesUnicosLegados.length)) {
      informe.retiroB15.estado = 'requiere revisión del catálogo';
      if (aplicar) process.exitCode = 1;
    } else if (aplicar && indiceAnterior) {
      await saldos.dropIndex(indiceAnterior.name);
      const indicesFinales = await saldos.indexes();
      if (!tieneIndicePorSubtipo(indicesFinales) || indicesFinales.some((indice) => indice.name === indiceAnterior.name)) {
        throw new Error('No se verificó el catálogo resultante');
      }
      informe.retiroB15.estado = 'aplicado';
    } else if (aplicar) {
      informe.retiroB15.estado = 'índice anterior ausente';
    }
  }

  console.log(JSON.stringify(informe, null, 2));
} catch (error) {
  console.error('Falló el diagnóstico de saldos.', error.name, error.codeName ?? error.code ?? '');
  process.exitCode = 1;
} finally {
  await client.close();
}
