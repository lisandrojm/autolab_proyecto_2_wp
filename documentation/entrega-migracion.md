# Entrega: migración de la base de datos (rama `mejoras-bd`)

Este documento es para quien aplica la migración en producción. Dice qué hay que tener antes de empezar, el orden exacto de los pasos, qué esperar en cada uno y cómo volver atrás. El porqué de cada cambio está en la [propuesta](propuesta-mejoras-mongo.md); las herramientas, en [`herramientas-bd/`](../herramientas-bd/README.md).

**Ensayado de punta a punta el 17/12/2026** sobre una copia de producción de ese mismo día (109 colecciones, 75.491 documentos): todas las etapas aplicaron y verificaron, la aplicación nueva respondió bien sobre la base migrada y siguió funcionando después de retirar `users`. Los números de este documento son los de ese ensayo: si en producción dan muy distinto, parar y revisar antes de aplicar.

## Qué cambia, en una línea por decisión

- **Personas y cuentas (D8):** `users` se parte en `personas` (quién es) y `usuarios` (cómo entra). Una persona puede no tener cuenta.
- **Solicitudes (D5):** salen de `users` a `solicitudes`.
- **Contratos (D3, D4):** salen del array `users_&_projects.contracts[]` a la colección `contratos`; el catálogo de tipos pasa a `tipos_contratos`. Todo cambio a un contrato pasa por un único servicio.
- **Relaciones (D1, D2):** el equipo de un proyecto sale de los vínculos; el acceso a clientes, de `usuarios_clientes`; el responsable de un proyecto es una cuenta (`responsableUsuarioId`).
- **Otros:** los partes pasan a `partes_novedades`; los números de pedidos y partes salen de contadores atómicos; índices que faltaban.

## Antes de la ventana

### 1. Integrar `main` otra vez

La rama incluye `main` hasta el 17/12/2026 (`fdb2c241`). `main` sigue recibiendo commits: hay que integrarlo de nuevo justo antes de la ventana. **El código nuevo de `main` no puede usar los lugares que la migración retira**, o sus datos se pierden sin aviso. Al integrar, revisar que no aparezcan:

| No usar | Usar en cambio |
|---|---|
| Escrituras sobre el modelo `User` (es de sólo lectura: lee la vista `fichas_lectura`) | `services/escrituraPersonas.ts`, `services/cuentas.ts`, `services/solicitudes.ts` (`crearSolicitud`) |
| `UserProject` con rutas `contracts.*` en un `update`, un filtro o un `$unwind` | `services/escrituraContratos.ts` para escribir; `contratosComoArray`, `vinculosConContrato`, `conContratos` para leer |
| `models/Contrato.js` como catálogo de tipos | `models/TipoContrato.js` (`Contrato` ahora son los contratos de las personas) |
| `models/Request.js` | `models/ParteNovedades.js` |
| `projectIds`, `metadata.projects`, `assignedUsers`, `clientIds` | `services/vinculos.ts` (`proyectosDePersonas`, `personasRelacionadas`) y `usuarios_clientes` |
| `metadata.responsableId` (legajo de FRAME) para saber quién es el responsable | `responsableUsuarioId` (la cuenta) |
| Campos nuevos de la persona sólo en `User` | Agregarlos a `CAMPOS_PERSONALES` (`compartido/identidadDeFicha.ts`) para que lleguen a `personas` |

El compilador marca las escrituras sobre `User`; lo demás hay que buscarlo. Después de integrar: `npx tsc -p tsconfig.json --noEmit` y los tests (ver «Verificar el código» abajo).

### 2. Lo que hace falta

- **Acceso:** una credencial con `readWrite` y `dbAdmin` sobre `weprodu_production_integration` (crea colecciones, índices y una vista), `mongodump`/`mongorestore` y `mongosh`, y Node.js 22.18 o posterior.
- **Lugar en Atlas:** la migración suma **8 colecciones** (de 109 a 117, contando la vista). El cluster admite 500 en total entre todas las bases: contar las libres antes de empezar. En la copia los datos pasaron de unos 65 MB a **134 MB más 16 MB de índices**, porque hasta retirar el array los contratos están dos veces: revisar que el plan de Atlas tenga espacio.
- **Archivos privados.** Tienen datos personales y **no están en Git**: se pasan por un canal seguro y se guardan con permisos restringidos.

  | Archivo | Lo usa | Qué es |
  |---|---|---|
  | `resoluciones-aprobadas.json` | paso 3a | La unificación aprobada y las 2 cuentas de sistema sin persona |
  | `nueve-cruces-arca.json` | paso 3b | 9 fichas que reciben el CUIL de su ficha de Histórico ARCA |
  | `siete-cruces-aprobados.json` | paso 3c | 7 cruces más, aprobados el 10/12 |
  | `pablo-unificacion-aprobada.json` | paso 3d | Un grupo con el mismo CUIL |
  | `cuits-sin-cuit-pasaporte-2026-12-17.json` | paso 5a | 3 personas con pasaporte declaradas sin CUIT |

  `herramientas-bd/resoluciones/tipos-contratos.json` (paso 10b) sí está en Git: no tiene datos personales.

### 3. Despliegue

- El frontend y el backend van **juntos**: el frontend nuevo elige al responsable por cuenta y el backend viejo no lo entiende.
- **El backend compilado (`server/dist`) está commiteado** y en la rama es el de `main`, sin el código de la migración: hay que recompilarlo después de la última integración de `main` y antes de desplegar (paso 13b).
- Si integrar en `main` dispara un despliegue automático, **no integrar antes de la ventana**: el código nuevo no anda sobre la base vieja, ni el viejo sobre la nueva.
- Durante los pasos 0 a 13 la aplicación tiene que estar **detenida**, con sus tareas programadas, para que nadie escriba en los lugares viejos mientras se migra.
- Tiempo: en el ensayo, los pasos con la aplicación detenida llevaron unos 6 minutos contra una Mongo local. Contra Atlas, con la latencia de red, prever al menos una hora de ventana.
- Avisar antes: **1.469 personas activas quedan sin cuenta** (D8). Hasta ahora cualquiera entraba la primera vez con su DNI; con la migración, a quien no tiene cuenta hay que habilitarle el acceso desde Usuarios (o se le habilita sola al invitarla a una campaña de vacaciones). Quienes ya entraban siguen entrando.

## La ventana, paso a paso

Desde `herramientas-bd/` (`npm i` la primera vez), con estas variables. La última es la confirmación explícita: sin ella las herramientas se niegan a tocar producción.

```bash
export MONGO_URI='mongodb+srv://…'          # la credencial de la migración
export DB=weprodu_production_integration MONGO_DB_NAME=weprodu_production_integration
export CONFIRMO_PRODUCCION=weprodu_production_integration
umask 077                                    # los informes pueden tener datos personales
```

**Cada paso: primero sin `--aplicar` (simula y no escribe), comparar con lo esperado, y recién ahí con `--aplicar`.** Si una herramienta frena (sale con código 2 o dice «NO SE APLICÓ»), no escribió nada: no forzarla, revisar el caso.

| Paso | Comando (desde `herramientas-bd/` salvo indicación) | Qué esperar (ensayo del 17/12) |
|---|---|---|
| 0. Respaldo | `mongodump --uri "$MONGO_URI" --db "$DB" --gzip --archive=antes-de-migrar.gz` | Guardar el archivo hasta cerrar la migración. Es lo que permite volver atrás. |
| 0b. Verificar vínculos | `mongosh "$MONGO_URI" --eval 'db.getSiblingDB(process.env.DB).getCollection("users_&_projects").countDocuments({$or:[{userId:null},{userId:{$exists:false}}]})'` | `0`. Si no, parar: los vínculos sin persona tienen que resolverse antes (D1). |
| 0c. Índices (simulación) | desde `server/`: `npx tsx src/scripts/sincronizarIndices.ts` | Faltan 39, ninguno bloqueado por duplicados. No escribe. |
| 1. Saldos (B15) | `node diagnostico-saldos.mjs` → `--aplicar` | Retira el índice viejo `tenantId_1_userId_1_orderConfigId_1_year_1`. |
| 2. Solicitudes | `node migrar-solicitudes.mjs` → `--aplicar` | 911 solicitudes cargadas y verificadas. 11 con la persona pendiente (ver «Casos conocidos»). |
| 3a. Identidades | `npx tsx aplicar-resoluciones-identidad.mts resoluciones-aprobadas.json` → `--aplicar` | 1 persona, 2 cuentas de sistema, 1 ficha archivada. |
| 3b–3d. Cruces | `npx tsx unificar-fichas-arca.mts <archivo>` → `--aplicar`, con `nueve-cruces-arca.json`, después `siete-cruces-aprobados.json`, después `pablo-unificacion-aprobada.json` | 9, 7 y 1 cruces, cada uno «aplicación verificada». Al final: 18 personas, 2 cuentas, 18 fichas archivadas. |
| 4. Calificaciones (B10) | desde `server/`: `node --import tsx src/scripts/migrarCalificacionesFinContrato.ts` → `--aplicar` | 31 vinculadas a su contrato, 2 quedan en el historial; `verificado: true`. |
| 5a. Sin CUIT | `npx tsx corregir-cuits.mts cuits-sin-cuit-pasaporte-2026-12-17.json` → `--aplicar` | 3 escritas. |
| 5b. Personas y cuentas | `npx tsx migrar-personas-usuarios.mts --detalles > personas.json` → `--aplicar` | 1.983 personas y 125 cuentas. Quedan 34 fichas sin persona (las excepciones de CUIT). Repetirlo sin `--aplicar` no encuentra diferencias. |
| 6. Responsables | `npx tsx migrar-responsables.mts` → `--aplicar` | 53 de 53 proyectos con su cuenta responsable. |
| 7. Acceso a clientes | `npx tsx migrar-accesos-clientes.mts` → `--aplicar` | 3 accesos cargados. |
| 8. Contadores | `npx tsx inicializar-contadores.mts` → `--aplicar` | Pedidos y partes arrancan del mayor número existente. |
| 9. Partes | `npx tsx migrar-partes-novedades.mts` → `--aplicar` | `requests` pasa a `partes_novedades` (1.184 partes). |
| 10a. Catálogo de tipos | `npx tsx migrar-tipos-contratos.mts` → `--aplicar` | `contratos` (el catálogo, 19 tipos) pasa a `tipos_contratos`. |
| 10b. Tipos aprobados | `npx tsx aplicar-tipos-contratos.mts` → `RESPALDO=tipos-respaldo.json npx tsx aplicar-tipos-contratos.mts --aplicar` | 63 contratos reciben su tipo. El respaldo sirve para `--deshacer`. |
| 11. Contratos | `npx tsx extraer-contratos.mts` → `--aplicar` | 9.836 contratos, sin diferencias; registra el cierre `contratos-1`. |
| 12a. Perfiles | `npx tsx absorber-perfiles.mts` → `--aplicar` | 84 perfiles absorbidos en sus personas. |
| 12b. Corte de `users` | `npx tsx preparar-fichas.mts` → `--aplicar` | 0 conflictos; 34 fichas a `fichas_historicas`; la vista verifica 2.948 fichas sin repetidas. |
| 12c. Sello | `node retirar-copias.mts --sellar` | «sellada»: la huella de `users` y `users_profiles` para el paso 16. |
| 13. Índices | desde `server/`: `npx tsx src/scripts/sincronizarIndices.ts`, comparar con «Índices que se borran», y `--crear --borrar` | Crea 34, aplica 3 reemplazos y borra 10 que sobran. Después, la simulación da «Faltan 0 · sobran 0». |
| 13b. Compilar el backend | desde `server/`: `npm run build` y commitear `server/dist`, como hace el equipo en sus commits `server-dist` | **Sin esto se despliega el compilado viejo**: el `server/dist` de la rama es el de `main` y no tiene el código de la migración. |
| **14. Desplegar** | Frontend y backend nuevos, juntos. | Entrar con un administrador, un responsable y un colaborador; revisar usuarios, proyectos y su equipo, contratos, vacaciones, compensatorios, «Mis contratos». En el ensayo, 51 de 52 rutas respondieron bien (la otra no existe) y ninguna tardó más de medio segundo. |
| 15. Vínculos borrados | `../server/node_modules/.bin/tsx recuperar-vinculos.mts` → `--aplicar` | **Después** del despliegue (el código viejo los vería activos). 8 recuperados inactivos; 1 queda archivado y 1 para revisión manual (ver «Casos conocidos»). |

### Días después: retirar `users` y las copias viejas

16. Con la aplicación nueva andando un tiempo: `node retirar-copias.mts --detalles` y después `--aplicar`. Antes de tocar nada verifica que la huella de `users` no cambió desde el paso 12c (si algo escribió ahí, frena: averiguar qué). Borra `projects.assignedUsers`, `clients.assignedUsers`, `clients.usuarios` y `usuarios.clientIds` con sus índices, y renombra `users` y `users_profiles` a `*_retirada`. En el ensayo: «aplicada y verificada», y la aplicación siguió respondiendo igual sin `users`.
17. Cuando ya no se necesiten, borrar `users_retirada` y `users_profiles_retirada` con un respaldo previo ([README](../herramientas-bd/README.md#retirar-users-y-las-copias-viejas-etapa-6)).

## Índices que se borran

El paso 13 borra 10 índices que ningún esquema declara. Ninguno es único, así que borrarlos no quita ninguna regla de negocio; se revisó que ninguna consulta los use:

| Colección | Índice | Por qué sobra |
|---|---|---|
| `clients`, `projects` | `assignedUsers_1` | Copias retiradas (D1, D2); si se corre después del paso 16, ya no están. |
| `users_&_projects` | `contracts.fecha_baja_contrato_1`, `contracts.forma_pago_id_1`, `contracts.contratoKey_1` | Indexan el array de contratos, que ya no se consulta: los contratos se leen de `contratos`. |
| `compensatorios_movimientos` | `tenantId_1_fecha_1`, `tenantId_1_userId_1_fecha_1` | De una versión anterior de compensatorios: el campo `fecha` pasó a ser `fechaOrigen`, que tiene su índice. |
| `projects` | `centroCostoRef_1` | Ningún código usa `centroCostoRef`. |
| `companies` | `tenantId_1_razonSocial_1` | `Company` no tiene `tenantId` (hay 3 empresas). |
| `contratos-frame` | `externalId_1` | No se consulta por ese campo (hay 18 plantillas). |

Los 3 reemplazos cambian un índice por otro de la misma clave, único y parcial: `categorias.legacyId`, `paises_residencia.data.id` y `tenants.integrations.dropbox.accountId`. En la copia no había duplicados que lo impidieran.

## Casos conocidos

Son datos viejos que quedan como excepción histórica (criterio acordado: no se construyen herramientas a medida para corregirlos). Ninguno frena la migración.

- **34 fichas con CUIT inválido o repetido** no pasan al padrón: quedan en `fichas_historicas` con su `_id`, así sus referencias siguen resolviendo. Si alguna vuelve a necesitarse, se corrige su CUIT con `corregir-cuits.mts` y se vuelve a correr el migrador de personas.
- **11 solicitudes con la persona pendiente:** aparecen en contratos de dos personas distintas (la reparación de «solicitudes que apuntan a otra persona» del 15/12). Se cargan sin persona.
- **1 vínculo para revisión manual:** a una persona se le borró el vínculo al anular su último contrato y después tuvo otro vínculo en el mismo proyecto. Recomendación: dejarlo así; el contrato anulado queda archivado y no se pierde.
- **1 contrato huérfano** de una persona borrada queda archivado como anulado, sin vínculo.
- **175 contratos sin tipo del catálogo** (importados de FRAME): se extraen con `tipoContratoId: null`.
- **3 renglones de asistencia** de partes apuntan a alguien que no está en el padrón.
- **2 calificaciones** quedan en el historial porque la fecha coincide con varios contratos del mismo vínculo.

## Volver atrás

- **Antes de desplegar (pasos 0 a 13):** restaurar el respaldo del paso 0 (`mongorestore --uri "$MONGO_URI" --gzip --archive=antes-de-migrar.gz --drop`). No se pierde nada: la aplicación estuvo detenida.
- **Después de desplegar:** las escrituras nuevas viven sólo en las colecciones nuevas (`contratos`, `personas`, `usuarios`, `solicitudes`…). Volver a la versión anterior exige conciliarlas a mano antes de restaurar, y no hay herramienta para eso. Por eso: verificar bien en el paso 14 antes de abrir la aplicación a todos.
- **El paso 16** se deshace renombrando `users_retirada` y `users_profiles_retirada` a sus nombres.

## Verificar el código

Desde `server/`, con un tope para que nada quede colgado:

```bash
npx tsc -p tsconfig.json --noEmit
timeout 300 npx tsx --test --test-timeout=60000 $(find src -name '*.test.ts')
```

En la rama al 17/12: compila y pasan los 2.206 tests. Hay pruebas contra una Mongo descartable (`server/test/*-local.test.ts` con `PUERTO_MONGO_ENSAYO`, y la de compensatorios con `MONGO_PRUEBA_URI`, que necesita un replica set): no correrlas nunca contra producción.
