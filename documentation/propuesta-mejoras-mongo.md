# Propuesta de mejoras a la base MongoDB (`weprodu_production_integration`)

> **Estado: borrador, versión 2.** Tiene dos fuentes:
> - **El código:** los 96 modelos de `server/src/models/` y dónde los usan el server y el front.
> - **Un relevamiento de solo lectura de la base de producción (27/11/2026):** 103 colecciones y 94 MB. Los resultados están en la [§7](#7-verificación-contra-la-base-de-producción-27112026).
>
> Confianza: **[alta]** = confirmado en el código · **[media]** = probable · **[baja]** = a revisar.
> Las rutas son relativas a `server/src/`.

---

## 0. Resumen ejecutivo

La base funciona, pero arrastra cinco problemas estructurales que generan casi todos los demás:

1. **Las mismas relaciones se guardan en 4 o 5 lugares.**
   - La relación User↔Project está en `User.projectIds`, `User.metadata.projects`, `User.metadata.projectIds`, `Project.assignedUsers`, `Project.teamConfig` y `users_&_projects`.
   - La relación User↔Client está en `User.clientIds`, `Client.assignedUsers` y `Client.usuarios`.
   - Ya hay scripts para reparar huérfanos (`cleanupOrphanedUserProjects`, `nombresProyectoEnVinculos`), que confirman que estas copias se desincronizan.
2. **Los contratos están embebidos en `users_&_projects.contracts[]`.**
   - Es un array sin tope de unos 150 campos por contrato, con HTML de hasta 200 KB adentro.
   - Como el subdocumento no tiene `_id`, hubo que inventar `contratoKey` y una maquinaria de «posición → clave».
   - La mitad de las colecciones satélite ya migró a `contratoKey` y la otra mitad todavía no.
3. **Las solicitudes de alta se guardan como documentos `User` falsos.**
   - Usan un email de relleno `solicitud_…@pending.com` y unos 50 campos `metadata.solicitud*`.
   - Ensucian el índice único `{email, tenantId}` y obligan a cargar `password` y `hireDate`.
4. **Los ids de FRAME siguen funcionando como claves foráneas.** Es una migración que quedó a medias. FRAME era un sistema anterior, en MySQL (`weprodu/frame_schema_mysql.sql`). Cada contrato de `users_&_projects.contracts[]` es **una fila de la tabla MySQL `proyecto_empleado` copiada tal cual**: `proyecto_id`, `empleado_id`, `estado_id`, `categoria_sat_id`, `sede_id`, `rol_frame_id`, `empleado_id_reemplazado` (que en Mongo quedó como «reemplezado») y `fecha_inicio_participacion` (que en Mongo siempre es null). Las tablas chicas (`sede`, `estado_empleado`, `banco`, `pais`…) se volcaron en `infos` con `type` = nombre de la tabla y `data.id` = el id de MySQL. Después se fueron creando colecciones propias con ObjectId (`companies`, y `empresaContratoId` en el contrato), pero las referencias viejas del contrato no se migraron. Ejemplo real: en `infos`, `data.id: 1` es a la vez la sede «La corte», el banco «REBA», el país «Alemania» y 10 cosas más.

   Lo que sigue es el detalle de las claves que quedaron, aunque la importación de FRAME está deprecada desde el 22/11/2026 (`services/cronService.ts:43`).
   - Las claves son números que apuntan a `infos.data.id`: `sede_id`, `estado_id`, `tipo_contrato_id`, `categoria_sat_id`, `responsableId`, `contractRules.contractId`.
   - Conviven con ObjectId para los mismos conceptos.
5. **Las reglas de negocio están solo en el código.**
   - Faltan índices únicos que las respalden: CUIT de empresa, código de convenio, «un solo default», «un solo vigente».
   - Algunos índices viven en scripts sueltos (`scripts/indicesFaltantes.ts`, `scripts/indicesCampaniaVacaciones.ts`) en lugar del schema, así que un entorno nuevo arranca sin ellos.
   - Otros índices apuntan a campos que ya no existen.

Además hay **bugs concretos** que esta revisión encontró de paso ([§1](#1-bugs-encontrados-arreglar-ya)) y **una credencial de Atlas versionada en git**.

**Lo que confirmaron los datos ([§7](#7-verificación-contra-la-base-de-producción-27112026)):**
- **El 29 % de `users` no son personas.** Son 664 documentos de solicitudes; 596 de ellos son usuarios fantasma que dejó la aprobación de solicitudes de personas que ya existían.
- **Fechas de contrato en dos formatos dentro del mismo campo:** 7.408 en ISO con hora y 668 en `YYYY-MM-DD`.
- **`Project.assignedUsers` se desincronizó:** 315 usuarios en 23 de los 51 proyectos.
- **6 colecciones huérfanas** sin modelo en el código, y otras 3 vacías.
- **Campos deprecados que siguen en 1.500 usuarios o más,** con migraciones que no se corrieron en producción (`metadata.visa`, `metadata.osId`).
- **La buena noticia:** casi no hay duplicados. Casi todos los índices únicos propuestos se pueden crear ya, y `contratoKey` ya está completo en los 8.096 contratos.

### Decisiones tomadas (27/11/2026)
| # | Decisión |
|---|---|
| D1 | **`users_&_projects` es la única fuente de la relación User↔Project.** Se eliminan `User.projectIds`, `User.metadata.projects`, `User.metadata.projectIds` y `Project.assignedUsers`. Hay que darle lugar propio a quién coordina o supervisa (ver [§7.5](#75-integridad-y-relaciones)). |
| D2 | **Una colección intermedia nueva para User↔Client.** Se eliminan `User.clientIds`, `Client.assignedUsers` y `Client.usuarios`. |
| D3 | **El catálogo `contratos` se renombra a `tipos_contratos`,** y la colección nueva de contratos de personas pasa a llamarse **`contratos`**. Se arma con un `$unwind` de `users_&_projects.contracts[]`, que después se elimina. La identidad del contrato es `contratoKey`. |
| D4 | **Integridad referencial: todos los controles posibles.** Referencia con `userProjectId`, un único servicio de escritura con validación de existencia, transacciones, `$jsonSchema` y control periódico de huérfanos. |
| D5 | **Colección propia para las solicitudes de alta,** conservando el `_id`. |
| D6 | **La consistencia se asegura desde la base con índices únicos,** también parciales. |
| D7 | **Se trabaja en la rama `mejoras-bd`, contra una copia de la base (`weprodu_propuesta`).** |

---

## 1. Bugs encontrados (arreglar ya)

| # | Dónde | Qué pasa | Conf. |
|---|---|---|---|
| B1 | `routes/dashboard.ts:35` | `User.countDocuments({isActive:true})` siempre da 0: `isActive` se migró a `metadata.activo` (`scripts/migrateIsActive.ts`). | alta |
| B2 | `routes/dashboard.ts:25` | Cuenta proyectos con `status:"draft"`, que no está en el enum de Project (`active/completed/on_hold/archived`). Siempre da 0. | alta |
| B3 | `routes/users.ts:842`, `:1431` | `Info.find({tenantId, type:"estado-empleado"})`, pero los estados se crean sin `tenantId` (`routes/info.ts:347`). Devuelve `[]` y la lógica de «proceso terminado» queda sin estados. **En la base, ninguno de los 7 estados tiene `tenantId`.** | alta (verificado en datos) |
| B4 | `routes/clientAssets.ts:130` | Registra el scope `"campaigns"`, pero `Asset.scope` tiene `enum:["brandkit","assets"]`. Guardar un asset de campaña falla la validación. | alta |
| B5 | `services/valorarFunciones.ts:34` | `CategoriaSat.find({_id:{$in:ids}})` con ids de `categorias`: no encuentra nada (es el mismo bug que documenta `utils/categoriaCompat.ts:9`). | alta |
| B6 | `services/escalasConvenio.ts:117,135` | El índice único de EscalaPeriodo incluye `categoriaId`, pero la superposición y el cierre filtran solo por `{convenio, grupo}`. En convenios sin grupo, los períodos de categorías distintas chocan o se cierran entre sí. | alta |
| B7 | `utils/orderHelpers.ts:136-172` | El reintento ante el error 11000 (número de pedido duplicado) está en `pre("validate")`, pero el error salta en el insert, así que ese reintento nunca se ejecuta. | alta |
| B8 | `routes/hr-management.ts:244` | Busca Order por `title`, un campo que no existe. Como `strictQuery` es false, no da error y devuelve 0. | alta |
| B9 | `routes/users.ts:355,365` + índice `User.ts:570` | `metadata.projects.projectId` no existe (`metadata.projects` es `[ObjectId]`): esas ramas del `$or` y ese índice no sirven. | alta |
| B10 | `models/Calificacion.ts:67` | El índice único `{tenantId, userProjectId, fechaBajaContrato}` no incluye `contratoKey`. Es el mismo problema que ya se corrigió en RenovacionContrato, donde había 515 pares con la misma fecha de baja. | alta |
| B11 | `models/PlantillaEquipo.ts:169` | `ref:"CategoriaSat"`, pero guarda ids de `categorias`: un `populate` fallaría. | media |
| B12 | `routes/projects.ts:1175`, `services/centroCostoDeProyectos.ts:47`, `services/consolidadoNovedades.ts:62` | Buscan el centro de costo por `idAuxiliar` o `data.id` sin `empresaTangoId`, y en producción **ese id se repite entre empresas en 679 casos**: pueden tomar el centro de costo de otra empresa. | alta (verificado en datos) |
| B13 | `routes/projects.ts:2691` | Al aprobar la solicitud de una persona que ya existe, el documento de la solicitud queda como un User fantasma. Ya hay **596** (§7.3). | alta (verificado en datos) |
| B15 | `user_order_balances` (en la base) | Sigue vivo un índice **único viejo** `{tenantId, userId, orderConfigId, year}` **sin `subtypeId`**, al lado del que declara el schema. Una persona no puede tener saldos de dos subtipos de la misma categoría en el mismo año: la segunda inserción falla con E11000. Lo borra `npm run indices -- --crear --borrar`. | alta (verificado en datos) |
| B14 | `tenants.userIds` + `services/conteoUsuariosTenant.ts` | Es el conteo de usuarios que cuentan para el plan. Por diseño excluye las solicitudes, pero dice **166 cuando hay 1.595 usuarios activos**. Probablemente solo cuenta a quienes entraron desde que existe esa lógica. Hay que verificarlo y recalcularlo, o derivarlo con un `countDocuments` en lugar de guardar el array. | media |

### Seguridad

- **S1.** `server/src/scripts/migrateIsActive.ts` y `server/src/checkModels.ts` tienen la URI de Atlas con usuario y contraseña escritos en el código, versionados en git. Hay que **rotar esa contraseña** y pasar los scripts a `process.env.MONGO_URI`. **[alta]**
- **S2.** `DemoCredential` guarda `passwordPlain` en texto plano y no se usa en ningún lado. Hay que borrar el modelo y la colección. **[alta]**
- **S3.** `TAREA.md` (en la raíz del repo) tiene las credenciales del usuario de Atlas en texto plano. No hay que commitearlo; conviene sacar esas credenciales de ahí.

---

## 2. Limpieza de código muerto y campos deprecados

### 2.1 Modelos o colecciones que se pueden borrar
| Modelo | Motivo | Conf. |
|---|---|---|
| Colecciones huérfanas: `signaturedocuments` (9.901 docs), `pdf_configs`, `project_pdf_configs`, `compensatorios_*` (3), `estados_arca`, `order_configs` | No tienen modelo en el código. El detalle está en la [§7.2](#72-colecciones-huérfanas-existen-en-la-base-y-no-tienen-modelo-en-el-código--borrar). | alta |
| `UserOld`, `ClientOld`, `ProjectOld` | Nadie los importa. Registran los mismos nombres de modelo que los vigentes: si alguien los importara, Mongoose tiraría `OverwriteModelError`. | alta |
| `DemoCredential` | No se usa y guarda contraseñas en texto plano. | alta |
| `ImportConfig`, `ImportHistory` | La importación de FRAME está deprecada. Conviene archivarlas, o ponerle TTL a `importhistories`. | alta |
| `DiscrepanciaFrame` | Ya no recibe datos nuevos porque la importación de FRAME está deprecada. Conviene archivarla. | media |
| `HistorialEquipo` | Solo se escribe y nunca se lee. Hay que decidir si es auditoría (agregarle `tenantId` obligatorio) o si se borra. | media |
| `CategoriaSat` | Todavía la leen 6 consumidores: `valorarFunciones`, `consolidadoNovedades:83`, `users.ts:2226`, `contratoMiembro.ts:91`, `arcaCategorias.ts:217` y `seed634Tramos.ts:71`. Primero hay que pasarlos a `categoriaCompat` y recién después borrarla. | alta |

### 2.2 Campos que se pueden eliminar (`$unset` + sacarlos del schema)
| Colección | Campo(s) | Motivo | Conf. |
|---|---|---|---|
| `users` | `osId` | Se migró a los contratos (`migrarObraSocialAContratos.ts`). | alta |
| `users` | `swift`, `bancoReceptor`, `informacionBancariaAdicional`, `rutaImagen`, `inHouse`, `estadoId` | Solo los escribe el sync de FRAME y nadie los lee. | media |
| `users` | `name` (el «compatibility field») | Duplica `firstName`/`lastName`/`metadata.fullName`. | baja |
| `users` | `empleado_id_reemplezado` | Tiene un typo y es Mixed. Hay que verificar si se usa. | media |
| `users` | método `closeYear` y los virtuales de vacaciones | Nadie los llama; los pisan UserProfile y UserVacationBalance. | media |
| `tenants` | `userIds` | Es un array sin tope que duplica `User.tenantId`. Solo se usa para un conteo. | alta |
| `tenants` | `billing`, `invoices`, `usage`, `subscription`, `company.firmaRRHHUrl` | Parecen restos de una plantilla SaaS. | alta |
| `clients` | `costCenters`, `brief`, `ownerUserId` | No se usan; los centros de costo viven en `centros-costo`. | media |
| `clients` | `proyectos` | Duplica `Project.clientId` y se mantiene a mano con `$push`/`$pull`. | alta |
| `contratos` | `data.afipActividad` | Está `@deprecated`, pero la API lo sigue aceptando. | alta |
| `convenios` | `sindicatosAdicionalesIds` | Nunca se lee ni se escribe. | alta |
| `obras-sociales` | `data.porDefecto` | Ya no tiene uso (`routes/obrasSociales.ts:20`). | alta |
| `arca-sucursales` | `actividades` | Se migró a `Company.sucursalActividades`. | alta |
| `vacations` | `level` (siempre `"Sin Nivel"`), `diasDeVacacionesAnuales` (= `rules.diasAnuales`), `comments` (= `reason`), `requiresSignature` (= `rules.requiereFirma`) | Constantes o duplicados. | alta |
| `vacations_configs` | `contractRules.contractId` | Es la clave vieja de FRAME; ya se completó el backfill a `tipoContratoId`. | alta |
| `orders` | `requiereAccionFutura` (raíz), `category` (texto, = `categoryId`) | Nunca se escribe / duplicado. | alta |
| `projects` | `teamConfig.areaId`/`shiftId` (legados), `turnos` (= `areasConfig.shiftIds`) | Coexisten con `areaShiftAssignments`. Primero hay que migrar `routes/areas.ts:267`. | alta |
| `plantillas_equipo` | `reemplazadoDePersonaId`, `reemplazadoEl`, `contratoId` (raíz, «VIEJO») | Ya los pasó `migrarPlantillasEquipo.ts`. | media |
| `release` / `roles_frame` | `valoracionId` (= `valoracionIds[0]`) | Duplicación de compatibilidad. | media |
| Catálogos estilo FRAME | `data.id` y `data.nombre` cuando repiten `externalId` y `name` | Se confirmó en `infos`: `name === data.nombre` en los 651 documentos. | alta |

---

## 3. Cambios en las colecciones

Están ordenados por impacto y riesgo; los primeros son los más convenientes de encarar.

### 3.1 Sacar las solicitudes de `users` → colección `solicitudes` **[alta]**
- **Hoy:** un User con `metadata.isSolicitud`, unos 50 campos `metadata.solicitud*`, `workdays*`, `renovacionDe` y `avisosSuperposicion`, más un email de relleno. Ese diseño obliga a poner `ref:"User"` en `RenovacionContrato.solicitudId`, `LoteContratacion.solicitudIds` y `contracts.solicitudId`.
- **Propuesta:** crear la colección `solicitudes` `{tenantId, projectId, estado, datosPersona{…}, contratoPropuesto{…}, renovacionDe, userIdResultante, …}`. Cuando se aprueba, se crea o se vincula el User real.
- **Beneficio:** `users` queda con personas reales solamente; `password` y `hireDate` vuelven a ser obligatorios sin trampas; hay menos índices sobre `metadata.*`.

### 3.2 Sacar los contratos de `users_&_projects.contracts[]` → colección `contratos_persona` (u otro nombre) **[alta, cambio grande]**
- **Hoy:** cada contrato es un subdocumento sin `_id` dentro de UserProject, que tiene cerca de 900 líneas de schema. Las referencias usan unas posición más `contratoKey` y otras solo posición más fechas (`DocumentoGenerado`, `Calificacion`).
- **Propuesta:** un documento por contrato, `{_id, tenantId, userProjectId, userId, projectId, …}`, con `contratoKey` (o el `_id`) como única identidad. `contenidoCustomContrato` y `contenidoCustomReleases` pasan a una colección aparte o a storage.
- **Beneficio:** se elimina la maquinaria de posiciones, se acaba el riesgo de llegar al límite de 16 MB y las escrituras son más chicas. Las colecciones satélite (`renovaciones_contrato`, `calificaciones`, `documentos_generados`, `recibos`, `arca_*`) referencian por `_id`.
- **Paso intermedio, si no se hace todo ahora:** que `contratoKey` sea obligatorio, con un índice único parcial, en todas las referencias. Hoy no está en DocumentoGenerado ni en Calificacion.

### 3.3 Una sola fuente de verdad para las relaciones **[alta]**
| Relación | Fuente propuesta | Qué se elimina o se vuelve derivado |
|---|---|---|
| User ↔ Project | `users_&_projects` | `User.projectIds`, `User.metadata.projects`, `User.metadata.projectIds`, `Project.assignedUsers`. `Project.teamConfig` queda solo para la configuración, no para la membresía. |
| User ↔ Client | Un solo array `Client.usuarios[{userId, permiso}]`, o `User.clientIds` | `Client.assignedUsers` y el otro de los dos. |
| Client ↔ Project | `Project.clientId` | `Client.proyectos` |
| Área/turno de una persona | `contracts.areaShiftAssignments` | `UserProject.areaId` en la raíz, `contracts.areaId`/`shiftId` y `teamConfig.areaId`/`shiftId` |

### 3.4 Unir `users_profiles` con `users` **[alta]**
`UserProfile` es 1:1 con User y repite `firstName`, `lastName`, `email`, `hireDate`, `isActive`, `phone`, `birthDate`, `address` y `profilePhotoUrl`. Hay que llevar lo que tenga de único (`vacationPolicy`) a User o a `user_vacation_balances` y borrar la colección.
Además, las vacaciones tienen tres fuentes: `User.extraVacationDays`/`carryOverVacationDays`, `UserProfile.vacationPolicy` y `UserVacationBalance`. Conviene dejar solo `UserVacationBalance`.

### 3.5 Vaciar `infos` (EAV genérico de FRAME) **[media]**
`infos` (`strict:false`, sin índices, sin `tenantId`) todavía guarda `sede`, `contrato`, `banco`, `pais`, `tipo-documento`, `cliente`, `obra-social`, `genero`, `nivel-estudio`, `estado-empleado`, `centro-costo` y `feriado`. **Seis de esos tipos ya tienen colección propia:** `bancos`, `paises_residencia`, `obras-sociales`, `centros-costo`, `holidays` y `clients`. `scripts/migrateInfosCatalog.ts` ya empezó esa migración.
- Hay que terminarla: mover cada tipo que quede a su colección (`sedes`, `estados-empleado`, `tipos-documento`, etc.) o, si se mantienen en `infos`, ponerle un índice único `{type, externalId}` y `enum` en `type`.
- **Caso grave:** la obra social se resuelve contra `Info{type:"obra-social"}` en `routes/contratoMiembro.ts:93` y contra `obras-sociales` en el resto del código. Hay dos catálogos para el mismo dato.

### 3.6 Consolidar los catálogos ARCA **[media]**
Ocho colecciones chicas (`arca-actividades`, `arca-modalidades-*`, `arca-tipos-servicio`, `arca-situaciones-*`, `arca-puestos-desempenados`, …) duplican lo que ya trae `arca_catalogo`, el espejo del CSV oficial. Salvo la de puestos desempeñados, todas se mantienen a mano por Excel y pueden divergir del espejo.
- **Propuesta:** `arca_catalogo` como fuente única de códigos y descripciones; agregarle `GRUPO_TIPO_SERVICIO` y `SITUACION_BAJA`, que son las que faltan.
- Los atributos propios de la plataforma (`retribucionPactada`, `grupo`, `activo`) van a un overlay `arca_catalogo_config {tabla, codigo, …}`.
- **Antes hay que corregir la clave del espejo:** el índice único `{tabla, filtroPadre, codigo}` no incluye la empleadora, y SUCURSAL_DOMICILIO es por CUIT.

### 3.7 La escala salarial está en cuatro lugares **[alta]**
`convenio-escala-periodos` (historia), `convenio-grupos` (lo vigente), `categorias` (escala propia) y `categorias-sat` (una foto vieja). La propuesta es retirar `categorias-sat` (ver [§2.1](#21-modelos-o-colecciones-que-se-pueden-borrar)) y, a mediano plazo, que `convenio-grupos` se derive de `EscalaPeriodo`.

### 3.8 Recibos de sueldo: el dato está dos veces **[alta]**
`datos`, `estado`, `firmadoEl` y `codigo` viven en `ReciboSueldoEnviado` y en `LoteRecibosSueldo.recibos[]`, y se escriben dos veces (`services/recibosSueldo.ts:647`). La propuesta es que el lote guarde solo los ids y el resumen.

### 3.9 Renombres de colección y modelo **[baja; se puede hacer junto con otro cambio]**
- El modelo `Request` (colección `requests`) es en realidad el **parte de novedades**. Hay que renombrarlo a `ParteNovedades` / `partes_novedades`.
- Hay que unificar la convención de nombres de colección. Hoy conviven kebab-case (`contratos-frame`), snake_case (`contratos_anulados`), nombres por defecto de Mongoose (`orders`, `importhistories`, `nomenclaturaarchivos`, `arcadefaults`), singulares (`pdf`, `release`, `calendar`) y `users_&_projects`. Propongo **snake_case en plural** con `collection:` explícito en todos los modelos.
- Hay que unificar los flags: `isActive`/`activo`/`activa`/`vigente`, `status`/`estado` y `orden`/`order`/`sortOrder`.

### 3.10 Contadores **[alta]**
Hoy conviven tres formas de numerar: `contadores` con `$inc` (la correcta), `VacationConfig.vacationSequence`, y el máximo más uno con riesgo de carrera en `orders`, `requests`, `paises_residencia`, `categorias.legacyId` y `dropbox_sign_envios.orden`. La propuesta es pasar todas a `contadores` con `findOneAndUpdate({$inc}, {upsert:true})`.

---

## 4. Restricciones (sí, Mongo las permite)

MongoDB tiene tres mecanismos, y conviene usar los tres:

1. **Índices únicos**, también **parciales** (`partialFilterExpression`), para reglas del tipo «una por…». Son la restricción más fuerte y la más barata.
2. **Validación con `$jsonSchema`** a nivel de colección (`collMod` con `validator`). Rechaza documentos con tipos o campos obligatorios incorrectos aunque no los escriba Mongoose (scripts, la consola de Atlas, otro servicio). Se puede arrancar con `validationLevel:"moderate"` y `validationAction:"warn"`: registra las violaciones en el log sin romper nada. Recién después de limpiar se pasa a `"error"`.
3. **El schema de Mongoose** (`required`, `enum`, `match`, `ref`). Solo vale para lo que pasa por la app.

### 4.1 Índices únicos que faltan (reglas de negocio)
| Colección | Índice | Regla |
|---|---|---|
| `companies` | `{cuit:1}` unique | Es la identidad fiscal que se le informa a ARCA. |
| `convenios` | `{externalId:1}` unique | El código CCT es la clave de búsqueda en todo el sistema y hoy no tiene ningún índice. |
| Catálogos ARCA chicos, `obras-sociales`, `bancos`, `sindicatos` | `{externalId:1}` unique | El import hace upsert por `externalId` y puede duplicar filas. |
| `paises_residencia` | `{"data.id":1}` unique | Es la FK de `metadata.paisId`; hoy tiene índice pero no único. |
| `categorias` | `{legacyId:1}` unique, parcial (`legacyId` existe) | Es la FK de `contracts.categoria_sat_id`. |
| `modalidades`, `valoraciones` | `{tenantId:1}` unique, parcial `{esDefault:true}` | Una sola por defecto. Hoy se aplica con un `updateMany` que corre después de responder. |
| `terminos_condiciones` | `{tenantId:1}` unique, parcial `{vigente:true}` | Uno solo vigente. |
| `arcadefaults` | singleton (`{_id:"default"}` o un campo `clave` con índice único) | Dos upserts simultáneos pueden crear dos documentos. |
| `tenants` | `{"integrations.dropbox.accountId":1}` unique sparse | El webhook resuelve el tenant con ese campo. |
| `invitaciones_vacaciones` | `{tenantId, userId, campaniaId}` unique **en el schema** | Hoy solo lo crea un script. |
| `calificaciones` | sumar `contratoKey` al índice único | Ver B10. |
| `acuerdos-paritarios` | `{expediente:1}` unique parcial (no vacío) | Si es el identificador real del acta. |

### 4.2 Enums que existen en TypeScript pero no en el schema
`User.tipoEntidadFinanciera`, `User.estadoCivil`, `UserProject.contracts.clase`, `bajaArca.tipo`, `origenBaja`, `ConstanciaArca.estado`/`tipoConstancia`, `ArcaDescargaLog.origen`, `ArcaAltasLog.resultado` (falta `presentada`/`ya_hecha`), `ArcaModalidadLiquidacion.retribucionPactada`, `DocumentoGenerado.tipo` (ya existe `TIPOS_NOMENCLATURA`), `DropboxSignEnvioLog.resultado`, `LoteRecibosSueldo.envio.estado`, `Info.type`, `ArcaCatalogo.tabla`, `Role.permissions`, `Project.presupuestoMoneda`, `Banco.tipoEntidad`.

### 4.3 Tipos que hay que corregir
- **Referencias guardadas como String o Number en lugar de ObjectId:**
  - `User.sindicatoIds`, `User.categoriaSatId`;
  - `Release.contratoIds`;
  - `Vacation.rules.pdfId`, `VacationConfig.pdfId`;
  - `AuditoriaContrato.por.userId`, `ConstanciaArca.redescarga.porUsuarioId`;
  - `Asset.tenantId`/`clientId`/`projectId`/`creadoPor`;
  - `Project.createdBy`, `Client.createdBy`;
  - `firmaReleases.releaseId`, `Convenio.fuenteRevisadaPor`.
- **Fechas como String "YYYY-MM-DD":** `User.metadata.fechaNac`/`fechaAlta`, todo `contracts.fecha_*`, `Project.metadata.fechaInicio`/`fechaFin`, `Request.date`, `ConstanciaArca.fechaAlta`/`fechaBaja`, `ArcaVerificacionAlta`, `RenovacionContrato.fechaBajaContrato`, `Calificacion` y `DocumentoGenerado`.
  - Si se mantienen como String (hay razones válidas: son fechas sin hora y sin zona horaria), hay que al menos validarlas con `match: /^\d{4}-\d{2}-\d{2}$/`. Y no tiene que haber un campo Date y otro String para el mismo concepto (`hireDate` vs `metadata.fechaAlta`, `startDate` vs `metadata.fechaInicio`).
- **Campos `Mixed` que tienen forma conocida:** `ConvenioGrupo.fechaActualizacion`/`vigenciaHasta`, `UserProject.contracts.circuitoReparado`/`cierreSinFirma`/`reciboDesvinculado` (la interfaz ya define la forma), `ArcaAltasLog.operacion` (se consulta `operacion.claveRelacion` y no está declarado), `ImportHistory.executedBy`, `PlantillaEquipo.condiciones`.
- **Dinero:** todos los importes de escalas y paritarias son `Number` (double), y ya hay desvíos de centavos. Conviene pasarlos a `Decimal128` o a centavos enteros.
- **Mismo nombre, distinto tipo:** `codigoArca` es Number en AdicionalConvenio y String de 6 dígitos en Categoria; `externalId` es String en Client y Number en Project; `obraSocialDefaultId` es Number, así que pierde el cero a la izquierda del código RNOS.

### 4.4 Multi-tenant
- **Colecciones con datos de tenant pero sin `tenantId`:** `users_&_projects`, `auditoria_contratos`, `arca_catalogo_lecturas`, `centros-costo-respaldo`. Con `tenantId` que admite null: `contratos_anulados`, `discrepancias_frame` (que se consulta con `{$in:[tid,null]}`, así que cualquier tenant ve esas filas) y `historial_equipo`.
- **Catálogos globales** (`companies`, `contratos`, `contratos-frame`, `convenios`, `bancos`, `formas-pago`, ARCA): hay que decidir explícitamente que son globales por instalación, documentarlo y dejar de referenciarlos como si fueran por tenant.
- Hay unas 22 búsquedas por `_id` sin `tenantId` sobre Area y Shift, y algunas más en `referenciasContrato` y `campaniaVacaciones`.

---

## 5. Índices

### 5.1 Faltan (hay consultas reales que hoy recorren la colección entera)
- `users`: `{tenantId, "metadata.cuit"}`, `{tenantId, "metadata.activo"}`, `{tenantId, "metadata.id"}`. `metadata.solicitud*` desaparece con la [§3.1](#31-sacar-las-solicitudes-de-users--colección-solicitudes-alta).
- `users_&_projects`: `{userId}` (28 consultas; hoy lo crea un script), y `contracts.estadoContrato`, `contracts.nombre_estado_empleado` y `contracts.empresaContratoId`.
- `projects`: `{tenantId, "teamConfig.userId"}`.
- `roles_frame`: `{"data.rol.id"}`.
- `contratos-frame`: `{"data.id"}`.
- `infos`: `{type, externalId}` unique y `{type, "data.id"}`.
- `requests` (partes): `{tenantId, date, createdAt}` y `{tenantId, projectId, date}`.
- `orders`: `{tenantId, userId, categoryId, requestedAt}`.
- `constancias_arca`: `{tenantId, userProjectId}` y `{tenantId, empresaId}`.
- `arca_altas_log`: `{"contratos.userProjectId"}`, `{"contratos.contratoKey"}` y `{"operacion.claveRelacion"}`.
- `recibos_sueldo_enviados`: `{tenantId, userProjectId}` y `{tenantId, userId}`. `lotes_recibos_sueldo`: `{"recibos.userProjectId"}`.
- `renovaciones_contrato`: `{tenantId, solicitudId}`.
- `importhistories`: `{tenantId, createdAt}`, si no se archiva.

### 5.2 Sobran (prefijos redundantes de índices compuestos, o campos que ya no existen)
- **Apuntan a campos que no existen:** `users {tenantId, isActive, createdAt}` (B1) y `users {tenantId, "metadata.projects.projectId"}` (B9).
- **Índices simples cubiertos por un compuesto:**
  - `orders`: `userId`, `orderNumber`, `categoryId`, `subcategories`, `status`.
  - `vacations`: `tenantId`, `userId`, `vacationNumber`, `status`.
  - `pdf`: `tenantId`, `code`, `isActive`.
  - `release`: `tenantId`, `isActive`.
  - `notifications`: `userId`, `type`, `isRead`.
  - `assets`: `clientId`, `projectId`, `scope`, `creadoPor`, `tags`, más el compuesto `{tenantId, clientId}`.
  - `users_profiles.userId`, `user_*_balances` (simples), `antiguedad_arca.tenantId`, `relaciones_laborales_arca.tenantId`, `clients.slug`.
- **Sparse que no tiene efecto:** `lotes_recibos_sueldo {tenantId, "recibos.codigo"}` (`tenantId` siempre existe).
- **Regex que anula el índice:** `services/vacaciones/crearVacacion.ts:323` busca `code` con `/^vacaciones$/i`.

### 5.3 Proceso (implementado en la rama `mejoras-bd`)
- **Todos los índices se declaran en el schema.** Lo que creaban a mano `scripts/indicesFaltantes.ts` e `indicesCampaniaVacaciones.ts` ya está en los modelos, y esos dos scripts se borraron.
- **`npm run indices`** (`server/src/scripts/sincronizarIndices.ts`) compara cada modelo con la base mediante `diffIndexes()`. Tiene tres modos:
  - **Sin flags:** simula y no escribe nada.
  - **`--crear`:** crea los índices que faltan.
  - **`--crear --borrar`:** además borra los que no declara ningún schema y aplica los **reemplazos**, es decir, los índices que mantienen la clave y cambian de opciones, como uno que pasa a ser único. Mongo no admite dos índices con la misma clave, así que el viejo se borra primero.
  - **Duplicados:** antes de crear un índice único cuenta los duplicados; si los hay, no lo intenta y los muestra.
- **Simulación contra producción (27/11/2026):** faltan 33 índices, ninguno bloqueado por duplicados, y sobran 6 más 3 reemplazos.
- **Orden de deploy:** primero `npm run indices -- --crear --borrar` y después el deploy de la rama. Hay que hacerlo en ese orden porque `autoIndex` está prendido (`config/db.ts` no lo apaga), así que al arrancar Mongoose intenta crear los índices que falten. Los 3 reemplazos fallarían con `IndexOptionsConflict`: el server arranca igual, pero el error queda en el log y el índice no se crea.
- **Decisión pendiente:** apagar `autoIndex` en producción, para que crear índices sea siempre una decisión explícita (la intención que tenían los scripts viejos), o dejarlo como está.
- **Quedan para un commit aparte** los únicos de «un solo default» (`modalidades`, `valoraciones`) y «un solo vigente» (`terminos_condiciones`). Hoy el código guarda el nuevo y **después** desmarca el anterior (a propósito: `routes/valoraciones.ts:110`), así que un índice único haría fallar ese guardado. Hace falta hacer las dos escrituras en una transacción.

---

## 6. Crecimiento y retención

| Colección | Hoy | Propuesta |
|---|---|---|
| `arca_altas_log` | Sin TTL (a propósito), con HTML embebido en `tandas[].html`, `htmlResultado` y `operacion.html`. | Pasar el HTML a una colección `arca_altas_html` con TTL de 90 días y mantener el log liviano. |
| `arca_descargas_log` | Sin TTL; el estado ya vive en `constancias_arca`. | TTL de 90 a 180 días. |
| `arca_verificaciones_alta` | Sin TTL, con HTML. | TTL o sacar el HTML aparte. |
| `arca_catalogo_lecturas` | Guarda la lectura completa (`Mixed`) cada vez. | TTL de 30 días o borrarla al aplicar o descartar. |
| `centros-costo-respaldo` | Copia completa del catálogo en cada reemplazo, sin límite. | Conservar los últimos N respaldos o ponerle TTL. |
| `importhistories` | Sin índices ni TTL, y la importación está deprecada. | Archivar. |
| `notifications` | Sin TTL. | TTL de unos 180 días para las leídas (índice parcial `{isRead:true}`). |
| `dropbox_sign_envios_log` | TTL de 30 días, pero con capturas PNG en base64. | Pasar la captura a storage. |
| `historial_equipo` | Solo se escribe. | Decidir si es auditoría o si se borra. |
| `auditoria_contratos`, `firmados_rescatados`, `recibos_sueldo_enviados` | Permanentes por cumplimiento. | Sin TTL; agregar `tenantId` donde falta y definir un plan de archivo por año. |
| `tenants` | Corridas y estado de jobs `Mixed` embebidos (acotados con `$slice`). | Pasar a una colección `job_runs`; el documento del tenant queda solo con la configuración. |
| `users_&_projects.contracts[]`, `projects.teamConfig[]` | Arrays sin tope dentro de documentos pesados. | Ver la [§3.2](#32-sacar-los-contratos-de-users__projectscontracts--colección-contratos_persona-u-otro-nombre-alta-cambio-grande) y la [§3.3](#33-una-sola-fuente-de-verdad-para-las-relaciones-alta). |

---

## 7. Verificación contra la base de producción (27/11/2026)

El relevamiento fue **de solo lectura**. Se hizo con dos scripts:
- **`perfil.mjs`:** cantidad de documentos, tamaño, índices y validadores de cada colección, más la frecuencia y los tipos de cada campo sobre una muestra de 5000 documentos.
- **`checks*.mjs`:** consultas puntuales.

Las dos restricciones de este plan de Atlas:
- **No se puede medir el uso de los índices:** el usuario no tiene permiso para `$indexStats`.
- **No hay validadores:** ninguna colección tiene uno.

### 7.1 Panorama
- **Tamaño:** 103 colecciones y **94 MB** en total, una base chica. Cualquier migración de las propuestas corre en segundos o minutos.
- **Tenants:** hay solo **2**: `superadmin` (1 usuario) y `demo-tenant`. **Todos los datos reales de producción están en el tenant llamado «Demo Tenant»** (2.260 usuarios). Conviene renombrarlo (`name`/`slug`): hoy es fácil confundirlo con un tenant de prueba y borrarlo o resetearlo por error.
- **Colecciones más pesadas:** `relaciones_laborales_arca` (27 MB, 14.190 documentos), `users_&_projects` (11,6 MB), `arca_altas_logs` (8,3 MB en solo 184 documentos: es el HTML), `signaturedocuments` (8,2 MB), `recibos_sueldo_lotes` (6,2 MB en 13 documentos) y `auditoria_contratos` (5,6 MB).

### 7.2 Colecciones huérfanas (existen en la base y no tienen modelo en el código) → borrar
| Colección | Docs | Qué es |
|---|---|---|
| `signaturedocuments` | 9.901 (8 MB) | Nada en el repo la lee ni la escribe. Todos los documentos son del **17/07/2026, entre las 15:49 y las 16:46**: una importación única que no se repitió. Hay que confirmar con quien la corrió y borrarla. |
| `pdf_configs`, `project_pdf_configs` | 1 + 1 | Sus modelos se borraron en el commit `fd3c4ec1` («membrete»). |
| `compensatorios_config`, `compensatorios_periodos`, `compensatorios_movimientos` | 0 | Están vacías y no tienen modelo. |
| `estados_arca` | 0 | Está vacía y no tiene modelo. |
| `order_configs` | 0 | Está vacía; la colección real es `orders_configs`. |

**Colecciones vacías que sí tienen modelo:**
- `vacations` (**0 documentos**: el módulo de vacaciones no se usa todavía en producción, aunque `invitaciones_vacaciones` tiene 1.000);
- los modelos de paritarias `convenio-escala-periodos`, `convenio-adicionales`, `convenio-adicional-valores`, `convenio-pequenas-empresas` y `acuerdos-paritarios`;
- `discrepancias_frame`.

Esto **baja la urgencia** de B6 (todavía no afecta datos) y de la limpieza de `vacations` (se arregla el schema sin migrar nada).

### 7.3 Solicitudes guardadas como usuarios: el caso más grave
- **Hay 664 documentos de `users` con un email de relleno** `solicitud_…@pending.com`. Son el **29 % de la colección**:
  - **68** son solicitudes vivas (64 pendientes y 4 rechazadas);
  - **596 son solicitudes aprobadas para personas que ya existían.** Cuando se aprueba la solicitud de una persona que ya tiene usuario, el documento de la solicitud no se borra: queda como User con `isSolicitud:false`, `activo:false`, sin CUIT y sin ningún UserProject (`routes/projects.ts:2691`). Son **usuarios fantasma**. Las 596 son de octubre y noviembre de 2026, así que crecen al ritmo de cada lote de contratación.
- **Esto confirma la [§3.1](#31-sacar-las-solicitudes-de-users--colección-solicitudes-alta) y la vuelve prioritaria.** Mientras tanto, cualquier listado o conteo de «usuarios inactivos» los incluye.

### 7.4 Campos deprecados: cuántos documentos los tienen todavía
| Campo | Docs | Lectura |
|---|---|---|
| `users.metadata.visa` | 1.531 / 2.261 | **`scripts/dropVisaDeUsuarios.ts` no se corrió en producción.** |
| `users.metadata.osId` | 1.556 | No se borró en producción (la migración de obra social a contratos dejó el campo). |
| `users.metadata.{swift, bancoReceptor, informacionBancariaAdicional, rutaImagen, inHouse, estadoId}` | 1.571 cada uno | Basura del sync de FRAME. Se puede hacer un `$unset` directo. |
| `users.name` | 1.571, **y en 1.458 no coincide con `firstName + " " + lastName`** | Está desactualizado. Se puede hacer `$unset`. |
| `users.isActive` | 1 | La migración quedó prácticamente completa. Queda B1. |
| `users.turnos` | 9 | Resto de `fix_turnos.mjs`. |
| `users.metadata.empleado_id_reemplezado` | 189 (188 string, 1 number) | Tipo mezclado. |
| `tenants.userIds` | 166 ids contra 1.595 usuarios activos | El conteo del plan no cierra (ver B14). |
| `projects.teamConfig.areaId`/`shiftId` (legados) | 15 / 51 proyectos | Hay que migrar a `areaShiftAssignments` y hacer `$unset`. |
| `users_&_projects.contracts.areaId`/`shiftId` | 212 / 908 | Lo mismo. |
| `plantillas_equipo.contratoId` (raíz, «VIEJO») | 12 / 12 | Se puede hacer `$unset`. |
| `plantillas_equipo.…reemplazadoDePersonaId` | 5 | Se puede hacer `$unset`. |
| `vacations_configs` / `order_general_configs` `.contractRules.contractId` | 1 / 1 | Se puede hacer `$unset`, pero en Order hay que migrar el código primero. |
| `arca-sucursales.actividades` | 4 / 4 | Se puede hacer `$unset`. |
| `obras-sociales.data.porDefecto` | 1 | Se puede hacer `$unset`. |
| `convenios.sindicatosAdicionalesIds` | 2 | Se puede hacer `$unset`. |
| `companies.sedes` | 1 / 3 | Se puede hacer `$unset` (ya se migró a sucursales). |
| `contracts.fecha_inicio_participacion` | siempre null o ausente (8.096 contratos) | Campo muerto. |
| `contracts.constanciaVigenciaDesde` | 0 | Campo muerto. |
| `contratos.data.afipActividad` | 0 | Solo hay que sacarlo de la API y del schema. |

### 7.5 Integridad y relaciones
- **`Project.assignedUsers` se desincronizó:** en **23 de los 51 proyectos** hay **315 usuarios** en `assignedUsers` que no tienen UserProject en ese proyecto, mientras que la dirección inversa da 0. Confirma la [§3.3](#33-una-sola-fuente-de-verdad-para-las-relaciones-alta): `assignedUsers` hay que derivarlo, no guardarlo. El desglose:
  - **304 apuntan a usuarios que ya no existen.** Se borró el User y la referencia quedó colgando: es basura (158 solo en «SABLANUT EL CONQUISTADOR RRHH POST»).
  - **8 son admins, supervisores o coordinadores** sin UserProject. El código agrega a los coordinadores a `assignedUsers` sin crearles un vínculo (`routes/projects.ts:1432`). Es decir, `assignedUsers` **también guarda quién coordina o supervisa el proyecto**, algo que `users_&_projects` hoy no registra. Al migrar, eso tiene que tener lugar propio: `Project.coordinatorAssignments`, que ya existe, o un UserProject sin contratos con un rol en el proyecto.
  - **3 son colaboradores reales** sin vínculo. Hay que revisarlos uno por uno.
- **`users_profiles`:** 19 de 75 perfiles apuntan a usuarios que no existen.
- **`users_&_projects`:** 1 documento sin User (`userId` 6a9d4ddf…, con 2 contratos); 0 sin Project; 0 pares (user, project) duplicados.
- **`users.metadata.projects`:** 4 de 912 referencias apuntan a UserProjects inexistentes.
- **`email` y `metadata.email`** no coinciden en 5 usuarios.

### 7.6 Contratos embebidos (users_&_projects)
- Hay 908 documentos con 8.096 contratos (**9 en promedio**). **El documento más grande tiene 196 contratos** (proyecto LN+); los cinco más grandes son de ese proyecto y pesan entre 200 y 260 KB. 227 documentos tienen más de 5 contratos.
- Todavía está lejos de los 16 MB, pero cada edición de un contrato reescribe el documento entero de hasta 260 KB. Y LN+ suma un contrato por persona cada vez que se renueva.
- **`contratoKey` está en los 8.096 contratos:** el backfill está completo. Ya se puede declarar `required` y crear el índice único (es el paso intermedio de la [§3.2](#32-sacar-los-contratos-de-users__projectscontracts--colección-contratos_persona-u-otro-nombre-alta-cambio-grande)).
- **Hay dos formatos de fecha en el mismo campo.** En `fecha_alta_contrato`, **7.408 contratos usan una fecha ISO con hora (`2024-10-01T00:00:00.000Z`) y 668 usan `2024-10-01`**. `fecha_baja_contrato` está igual, y además expresa «sin baja» de **tres maneras**: `""` (37), `null` (45) y campo ausente (20). Cualquier comparación entre strings mezcla los dos formatos. Hay que **normalizar todo a `YYYY-MM-DD`** y validar con `match`.
- `calificaciones` no tiene `contratoKey` en ningún documento. Hoy no hay choques de `(userProject, fechaBaja)`, así que B10 es latente: se puede corregir el índice sin limpiar nada.

### 7.7 Duplicados: qué índices únicos se pueden crear ya
| Índice propuesto | Estado de los datos |
|---|---|
| `companies {cuit}`, `convenios {externalId}`, los 8 catálogos ARCA `{externalId}`, `obras-sociales {externalId}`/`{data.id}`, `bancos`, `paises_residencia {data.id}`, `categorias {legacyId}`, `infos {type, externalId}`, `roles_frame {externalId}` | **Sin duplicados.** Se pueden crear hoy mismo. |
| «Un solo default/vigente» en `modalidades`, `valoraciones`, `terminos_condiciones`; singleton de `arcadefaults` | **Sin duplicados.** Se pueden crear hoy mismo. |
| `sindicatos {externalId}` | Los **180 tienen `externalId:""`.** Hay que usar un índice parcial (solo los no vacíos) o completar el código primero. |
| `contratos-frame {data.id}` | 16 de 18 tienen `0` o `null`: el campo está muerto. Hay que **borrarlo, no indexarlo**. |
| `users {tenantId, metadata.cuit}` (parcial: CUIT no vacío y no solicitud) | **4 grupos duplicados:** un CUIT de relleno `00000000000` (7 usuarios) y **3 personas con dos cuentas cada una** (emails distintos, mismo CUIT). Hay que unificar esas cuentas y vaciar los CUIT de relleno antes de crear el índice. |
| `centros-costo {empresaTangoId, idAuxiliar}` | Es único. Pero **`idAuxiliar` se repite entre empresas en 679 casos**, así que las consultas que buscan solo por `idAuxiliar` o `data.id` (`routes/projects.ts:1175`, `services/centroCostoDeProyectos.ts:47`, `services/consolidadoNovedades.ts:62`) **pueden resolver el centro de costo de otra empresa**. Pasa a ser un bug de prioridad alta. |

### 7.8 Tipos mezclados (en la muestra)
Hay menos de lo que hacía temer el código:
- `users_&_projects.contracts.empresaContratoId`: 632 ObjectId y 1 string.
- `users.metadata.empleado_id_reemplezado`: 188 string y 1 number.
- `roles_frame.data.categoriasSat.fechaActualizacion`: 83 string y 1 date.
- `afip_logs.raw.persona.domicilio`: objeto o array. Viene así de AFIP, así que es aceptable en un log.
- `projects.externalId` es `int` en 44 documentos y falta en 7; `clients.externalId` es string, y falta en 2.

El problema grande de tipos no es BSON sino de **formato dentro de los strings** (ver las fechas en la [§7.6](#76-contratos-embebidos-users_projects)).

### 7.9 Documentos grandes
- `recibos_sueldo_lotes`: un documento de **1,76 MB** y 487 KB en promedio. Es la colección más cerca de tener problemas: un lote 10 veces más grande llega al límite. Refuerza la [§3.8](#38-recibos-de-sueldo-el-dato-está-dos-veces-alta).
- `arca_catalogo_lecturas`: 367 KB por lectura (6 documentos). `arca_altas_logs`: hasta 210 KB por log. `contratos-frame`: hasta 115 KB (HTML de la plantilla). `tenants`: 78 KB (los jobs embebidos).
- `notifications`: 1.744 desde enero, de las que 609 están leídas. Un TTL sobre las leídas casi no cambia nada hoy, pero evita que crezca.

---

## 8. Plan sugerido

1. **Fase 0, inmediata y sin riesgo:** rotar la credencial (S1); arreglar los bugs B1 a B14; borrar `UserOld`, `ClientOld`, `ProjectOld` y `DemoCredential`; renombrar el tenant «Demo Tenant».
2. **Fase 1, base copia:** clonar `weprodu_production_integration` en una base de trabajo; borrar las colecciones huérfanas; crear los índices únicos que ya no tienen duplicados ([§7.7](#77-duplicados-qué-índices-únicos-se-pueden-crear-ya)); unificar las 3 personas con cuenta doble; crear los validadores en modo `warn`.
3. **Fase 2, limpieza:** aplicar los `$unset` de la [§2.2](#22-campos-que-se-pueden-eliminar-unset--sacarlos-del-schema) (con respaldo en `migraciones-respaldo/`, como ya se hace), los TTL de la [§6](#6-crecimiento-y-retención), declarar los índices en el schema y aplicar `syncIndexes`.
4. **Fase 3, estructura:** solicitudes fuera de `users` ([§3.1](#31-sacar-las-solicitudes-de-users--colección-solicitudes-alta)), fuente única de relaciones ([§3.3](#33-una-sola-fuente-de-verdad-para-las-relaciones-alta)), unir UserProfile ([§3.4](#34-unir-users_profiles-con-users-alta)), retirar CategoriaSat y vaciar `infos`.
5. **Fase 4, la más grande:** contratos en una colección propia ([§3.2](#32-sacar-los-contratos-de-users__projectscontracts--colección-contratos_persona-u-otro-nombre-alta-cambio-grande)) y consolidación de los catálogos ARCA ([§3.6](#36-consolidar-los-catálogos-arca-media)).
6. **Validadores en modo `error`** una vez que la base está limpia.
