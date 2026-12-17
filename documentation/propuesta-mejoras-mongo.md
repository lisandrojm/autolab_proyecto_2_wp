# Propuesta de mejoras a la base MongoDB (`weprodu_production_integration`)

> **Estado: borrador.** Revisión del código y del plan de ensayo el 04/12/2026. Los conteos de producción son históricos.
> - **El código:** los 96 modelos de `server/src/models/` y dónde los usan el server y el front.
> - **Un relevamiento de solo lectura de la base de producción (27/11/2026):** 103 colecciones y 94 MB. Los resultados están en la [§7](#7-verificación-contra-la-base-de-producción-27112026).
> - **Un relevamiento posterior de `users` (03/12/2026):** sustenta la decisión D8 sobre personas y cuentas.
>
> **Alcance operativo.** Producción es solo origen de lecturas o copias. Los ensayos de limpieza, índices y validadores corresponden a una instancia separada. Esta revisión se hizo sin conectarse a MongoDB.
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
- **8 colecciones sin modelo en el código**, de las cuales 5 estaban vacías.
- **Campos deprecados que siguen en 1.500 usuarios o más,** con migraciones que no se corrieron en producción (`metadata.visa`, `metadata.osId`).
- **El relevamiento histórico encontró pocos duplicados** en las claves de catálogo revisadas. Antes de ensayar índices únicos hay que volver a contar con el filtro de cada índice. Los 8.096 contratos relevados ya tenían `contratoKey`; su unicidad requiere un chequeo aparte.

### Decisiones tomadas (27/11/2026)
| # | Decisión |
|---|---|
| D1 | **`users_&_projects` es la única fuente de la relación Persona↔Proyecto.** El vínculo apunta a `personas` mediante `personaId`. Responsables y coordinadores se registran en el proyecto (ver [§3.3](#33-una-sola-fuente-de-verdad-para-las-relaciones-alta)). |
| D2 | **`usuarios_clientes` concentra el acceso de cuentas a clientes.** Hay un vínculo por cuenta y cliente dentro del mismo tenant. Al conciliar asignaciones, prevalece el `ver` o `editar` explícito. Borrar clientes queda reservado a Admin y Superadmin. Se eliminan `User.clientIds`, `Client.assignedUsers` y `Client.usuarios` después de la conciliación. |
| D3 | **El catálogo `contratos` se renombra a `tipos_contratos`,** y la colección nueva de contratos de personas pasa a llamarse **`contratos`**. Se arma con un `$unwind` de `users_&_projects.contracts[]`, que después se elimina. El `contratoKey` de origen pasa a ser el `_id` del contrato tras verificar su unicidad en la copia. Cada contrato identifica a su persona y proyecto mediante `userProjectId`. |
| D4 | **Integridad referencial: todos los controles posibles.** Referencia con `userProjectId`, un único servicio de escritura con validación de existencia, transacciones, `$jsonSchema` y control periódico de huérfanos. |
| D5 | **Colección propia para las solicitudes de alta en proyectos,** conservando el `_id`. Al crear una solicitud se elige una persona ya registrada en el tenant, con CUIT obligatorio. |
| D6 | **La consistencia se asegura desde la base con índices únicos,** también parciales. |
| D7 | **Se trabaja en la rama `mejoras-bd`, contra una copia de la base (`weprodu_propuesta`).** Para el ensayo se propone restaurarla en una instancia separada, según el [plan de trabajo](#8-plan-de-trabajo-en-una-copia-aislada). |
| D8 | **`users` se parte en `personas` (quién es) y `usuarios` (cómo entra).** El vínculo `usuarios.personaId` es obligatorio para las cuentas de colaboradores, con excepción de las que se conservan deshabilitadas sólo por historial. Es opcional para cuentas de clientes y superadmin. Una cuenta de colaborador se crea cuando la persona necesita acceder. Las personas son por tenant. Los vínculos con proyectos, vacaciones, pedidos, saldos y recibos apuntan a la persona. La autoría (`approvedBy`, `preApprovedBy`, `signedBy`, `creadoPor`…) y la conducción de proyectos apuntan a la cuenta. Detalle en [§3.11](#311-separar-personas-de-cuentas-d8-alta). *(Decidida el 03/12/2026 y precisada el 09/12/2026.)* |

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
| B7 | `models/Order.ts:136-172` | El reintento ante el error 11000 por número de pedido duplicado está en `pre("validate")`. El conflicto entre dos pedidos con el mismo número ocurre al insertar. | alta |
| B8 | `routes/hr-management.ts:244` | Busca Order por `title`, un campo que no existe. Como `strictQuery` es false, no da error y devuelve 0. | alta |
| B9 | `routes/users.ts` y los índices de `models/User.ts` | Las ramas del `$or` sobre `metadata.projects.projectId` consultan un subcampo de un array de ObjectId. El índice sobre esa ruta figura en el relevamiento histórico. El modelo actual ya retiró su declaración. | alta |
| B10 | `models/Calificacion.ts:67` | El índice único `{tenantId, userProjectId, fechaBajaContrato}` no incluye `contratoKey`. Es el mismo problema que ya se corrigió en RenovacionContrato, donde había 515 pares con la misma fecha de baja. | alta |
| B11 | `models/PlantillaEquipo.ts:169` | `ref:"CategoriaSat"`, pero guarda ids de `categorias`: un `populate` fallaría. | media |
| B12 | `routes/projects.ts:1175`, `services/centroCostoDeProyectos.ts:64`, `services/consolidadoNovedades.ts:62` | **Se conserva la resolución actual.** El listado prioriza el par empresa e ID y usa el ID solo como respaldo, incorporado para proyectos históricos sin empresa guardada. El relevamiento encontró IDs repetidos entre empresas en 679 casos, por lo que el respaldo puede devolver un centro de otra empresa. | alta (verificado en datos históricos) |
| B13 | `routes/projects.ts:2691` | Al aprobar la solicitud de una persona que ya existe, el documento de la solicitud queda como un User fantasma. Ya hay **596** (§7.3). | alta (verificado en datos) |
| B15 | `user_order_balances` (relevamiento del 27/11) | **Se acordó un ajuste de saldo por persona, categoría, subtipo y año dentro del tenant.** Verificar en la copia si coexisten el índice único del modelo y el anterior `{tenantId, userId, orderConfigId, year}`. Si el anterior bloquea el alta de un segundo subtipo con E11000, ensayar el retiro de ese índice puntual. Verificar que ambos subtipos se guardan por separado, que guardar de nuevo el mismo subtipo actualiza su registro y que el tope general de categoría se sigue aplicando cuando está configurado. | alta (verificado en datos históricos) |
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
| Colecciones huérfanas: `signaturedocuments` (9.901 docs), `pdf_configs`, `project_pdf_configs`, `compensatorios_*` (3), `estados_arca`, `order_configs` | No tienen modelo en el código. El detalle está en la [§7.2](#72-colecciones-candidatas-a-archivo). | alta |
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
- **Propuesta.** Crear la colección `solicitudes` con `tenantId`, `projectId`, `personaId`, `estado`, `contratoPropuesto` y `renovacionDe` cuando corresponda. El formulario permite elegir una persona ya registrada dentro del tenant. Su `personaId` identifica a quien se propone contratar desde el comienzo. `contratoPropuesto.tipoContratoId` apunta al catálogo `tipos_contratos`.
- **Datos personales.** La solicitud identifica a la persona mediante `personaId`. El CUIT se obtiene de su ficha en `personas`, donde es obligatorio desde el registro. El domicilio también se mantiene en esa ficha.
- **Aprobación.** Usar la misma `personaId` para el alta en el proyecto. El registro en el padrón ocurre antes de crear la solicitud.
- **Solicitudes históricas.** Se acordó conservar las 803 solicitudes identificadas en la lectura del 04/12/2026 y migrarlas de `users` a `solicitudes` con su mismo `_id`. Conservar el historial y las referencias de contratos, renovaciones y lotes. Si no se puede verificar la referencia de una solicitud histórica a una persona, conservar la solicitud y dejar ese vínculo pendiente de conciliación.
- **Un contrato por solicitud en el vínculo.** El contrato guarda `solicitudId`. Si se vuelve a intentar la aprobación y ya existe un contrato sin anular para esa solicitud y ese vínculo, el sistema señala el contrato existente para que se pueda abrir. Los contratos anulados se conservan en el historial y quedan fuera de la restricción de unicidad.
- **Beneficio:** `personas` queda con personas reales solamente y `usuarios` con cuentas reales; `password` vuelve a ser obligatorio sin trampas; hay menos índices sobre `metadata.*`.

### 3.2 Sacar los contratos de `users_&_projects.contracts[]` → colección `contratos` **[alta, cambio grande]**
- **Hoy:** cada contrato es un subdocumento sin `_id` dentro de UserProject, que tiene cerca de 900 líneas de schema. Las referencias usan unas posición más `contratoKey` y otras solo posición más fechas (`DocumentoGenerado`, `Calificacion`).
- **Propuesta (D3):** un documento por contrato, `{_id, tenantId, userProjectId, …}`. El catálogo que hoy se llama `contratos` pasa a ser `tipos_contratos`. `contenidoCustomContrato` y `contenidoCustomReleases` pasan a una colección aparte o a storage.
- **Identidad del contrato.** Usar el valor de `contratoKey` de origen como `_id` del documento nuevo. En la copia, verificar que cada clave sea un ObjectId único en toda la colección. Resolver claves ausentes, inválidas o duplicadas y conciliar sus referencias antes de migrar.
- **Relación con el proyecto.** `userProjectId` es obligatorio y apunta a un vínculo de `users_&_projects` del mismo tenant. El contrato obtiene `personaId` y `projectId` a través de ese vínculo.
- **Nombres de las referencias.** `contratoId` apunta a `contratos._id` y se usa en recibos, renovaciones, calificaciones, documentos generados y demás registros que referencian un contrato concreto. `tipoContratoId` apunta a `tipos_contratos._id` y se usa cuando el dato identifica un tipo. En la migración, verificar la colección de destino de cada referencia antigua antes de renombrarla.
- **Fechas de alta y baja.** Guardarlas como fechas de calendario en formato `YYYY-MM-DD`. Cuando el contrato carece de fecha de baja, guardar `fechaBaja: null`. En el ensayo, verificar que la conversión de las fechas históricas con hora conserva el día contractual.
- **Anulación.** Conservar el documento en `contratos` con el mismo `_id`, marcarlo como `ANULADO` y registrar la fecha, el motivo y la cuenta que realizó la operación. Durante la migración, conciliar los documentos de `contratos_anulados` con sus claves y referencias. Revisar los casos históricos donde la anulación eliminó el vínculo al proyecto.
- **Beneficio:** el contrato se localiza por su identidad estable y cada escritura afecta un documento individual.
- **Paso intermedio:** completar `contratoKey` en `DocumentoGenerado` y `Calificacion` y comprobar que cada referencia resuelve un contrato. Declarar unicidad solo donde la regla sea de un registro por contrato. Mientras los contratos sigan embebidos, auditar las claves repetidas dentro del vínculo además de las que se repiten entre vínculos. Un índice único multikey cubre únicamente el segundo caso. [MongoDB, unicidad entre documentos](https://www.mongodb.com/docs/manual/core/index-unique/#unique-constraint-across-separate-documents).

### 3.3 Una sola fuente de verdad para las relaciones **[alta]**
| Relación | Fuente propuesta | Qué se elimina o se vuelve derivado |
|---|---|---|
| Persona ↔ Project (D1) | `users_&_projects` (`userId` pasa a ser `personaId`) | `User.projectIds`, `User.metadata.projects`, `User.metadata.projectIds`, `Project.assignedUsers`. `Project.teamConfig` queda solo para la configuración, no para la membresía. |
| Responsable del proyecto (D8) | `projects.responsableUsuarioId` es obligatorio desde el alta y apunta a una cuenta de `usuarios` del mismo tenant. | `Project.metadata.responsableId` (número FRAME). |
| Coordinación del proyecto (D8) | `projects.coordinatorAssignments` conserva las asignaciones actuales por `areaId` y `shiftId`, con `sedeId` opcional. Si se omite la sede, la asignación abarca todas las de esa combinación. El campo existente `userId` pasa a referenciar la cuenta en `usuarios`. | Las copias de las asignaciones de coordinación en `assignedUsers` (§7.5). |
| Cuenta ↔ Client (D2) | `usuarios_clientes` guarda `{tenantId, usuarioId, clientId, permiso}`. La cuenta y el cliente pertenecen al mismo tenant. El permiso conserva los valores `ver` y `editar`. | `User.clientIds`, `Client.assignedUsers` y `Client.usuarios`. |
| Cliente ↔ Proyecto | `projects.clientId` es opcional, apunta a un solo cliente del mismo tenant y es la única fuente de la relación. El listado de proyectos de un cliente se obtiene consultando ese campo. | Retirar `clients.proyectos` y el uso de `projects.metadata.clienteId` como referencia después de conciliar los vínculos existentes. |
| Área/turno de una persona | Se conserva la regla actual. El equipo obtiene área, turno y sede de `contratos.areaShiftAssignments` del contrato que rige. Cuando hay varios contratos vigentes, combina sus asignaciones. Si los contratos no aportan asignaciones, usa la configuración de `projects.teamConfig` como respaldo. | Migrar las lecturas de los campos simples de compatibilidad a las asignaciones antes de retirar esos campos. |

**Membresía acordada.** El vínculo requiere `tenantId`, `projectId` y `personaId`, con un índice único sobre esos tres campos. Una persona del padrón puede pertenecer a un proyecto sin tener cuenta. Su cuenta, si se crea, accede a los vínculos a través de `usuarios.personaId`.

**Historial del proyecto.** Al anular el último contrato que quedaba sin anular, marcar el vínculo como inactivo y conservar su `_id`. El equipo operativo muestra los vínculos activos. El historial incluye los vínculos inactivos y permite distinguir los contratos anulados.

**Reactivación del vínculo.** Si se aprueba una nueva solicitud para la misma persona y el mismo proyecto, reactivar el vínculo existente al aprobar y asociarle el contrato nuevo. Los contratos anteriores siguen referenciando el mismo vínculo.

### 3.4 Absorber `users_profiles` en `personas` **[alta]**
`UserProfile` es 1:1 con User y repite `firstName`, `lastName`, `email`, `hireDate`, `isActive`, `phone`, `birthDate`, `address` y `profilePhotoUrl`. Con D8 todos esos datos son de la persona: hay que llevar lo que tenga de único (`vacationPolicy`) a `personas` o a `user_vacation_balances` y borrar la colección. En producción, 19 de los 75 perfiles ya apuntan a usuarios que no existen (§7.5).
Además, las vacaciones tienen tres fuentes: `User.extraVacationDays`/`carryOverVacationDays`, `UserProfile.vacationPolicy` y `UserVacationBalance`. Conviene dejar solo `UserVacationBalance`.

### 3.5 Vaciar `infos` (EAV genérico de FRAME) **[media]**
`infos` (`strict:false`, sin índices, sin `tenantId`) todavía guarda `sede`, `contrato`, `banco`, `pais`, `tipo-documento`, `cliente`, `obra-social`, `genero`, `nivel-estudio`, `estado-empleado`, `centro-costo` y `feriado`. **Seis de esos tipos ya tienen colección propia:** `bancos`, `paises_residencia`, `obras-sociales`, `centros-costo`, `holidays` y `clients`. `scripts/migrateInfosCatalog.ts` ya empezó esa migración.
- Hay que terminarla: mover cada tipo que quede a su colección (`sedes`, `estados-empleado`, `tipos-documento`, etc.) o, si se mantienen en `infos`, ponerle un índice único `{type, externalId}` y `enum` en `type`.
- **Obras sociales.** Se acordó usar `obras-sociales` como catálogo único. El detalle del contrato todavía busca el nombre en `Info{type:"obra-social"}` (`routes/contratoMiembro.ts:93`). Conciliar las referencias y migrar esa lectura antes de retirar las entradas antiguas de `infos`. En el catálogo, `data.id` es la clave numérica legada y `externalId` guarda el código RNOS como texto.
- **Referencia desde el contrato.** `contratos.obraSocialId` apunta al `_id` de `obras-sociales` cuando la obra social está fijada en el contrato. Para migrar el valor numérico existente, resolver su correspondencia mediante `obras-sociales.data.id`. Cuando el contrato carece de una obra social fijada, se mantiene la regla actual de constatación y resolución.
- **Obra social por defecto.** `convenios.obraSocialDefaultId` y `companies.obraSocialDefaultId` también apuntan al `_id` de `obras-sociales`. Conciliar los valores numéricos existentes con `data.id` y conservar las reglas que determinan cuándo se usa el valor de cada convenio o empresa.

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
- **Nombre acordado para los partes de novedades.** Renombrar la colección `requests` a `partes_novedades`, conservar el `_id` de cada parte y actualizar las referencias a la colección. El nombre propuesto para el modelo en código es `ParteNovedades`.
- **Referencias del parte.** Migrar el `userId` del autor a `creadoPorUsuarioId`, que apunta a `usuarios`. En los renglones de asistencia, migrar `employeeId` a `personaId` y `replacementId` a `reemplazoPersonaId` cuando exista. Ambos apuntan a `personas`.
- Hay que unificar la convención de nombres de colección. Hoy conviven kebab-case (`contratos-frame`), snake_case (`contratos_anulados`), nombres por defecto de Mongoose (`orders`, `importhistories`, `nomenclaturaarchivos`, `arcadefaults`), singulares (`pdf`, `release`, `calendar`) y `users_&_projects`. Propongo **snake_case en plural** con `collection:` explícito en todos los modelos.
- Hay que unificar los flags: `isActive`/`activo`/`activa`/`vigente`, `status`/`estado` y `orden`/`order`/`sortOrder`.

### 3.10 Contadores **[alta]**

- **Pedidos.** Usar un contador por tenant en `contadores` e incrementarlo de forma atómica al asignar un número. En la copia, inicializarlo con el mayor correlativo numérico existente de ese tenant. Se conservan los números asignados, el formato `ABC-ORD-000123` y el índice único `{tenantId, orderNumber}`. Puede quedar un salto si se reserva un número y el pedido falla al guardarse.
- **Partes de novedades.** Usar un contador por tenant en `contadores`, independiente del de pedidos. En la copia, inicializarlo con el mayor correlativo numérico existente de los partes de ese tenant. Se conservan los números asignados y el formato `ABC-REG-000123`.
- **Otras secuencias.** El borrador propone evaluar el mismo mecanismo para `paises_residencia`, `categorias.legacyId`, `dropbox_sign_envios.orden` y la secuencia que hoy guarda `VacationConfig`.

### 3.11 Separar personas de cuentas (D8) **[alta]**
**Por qué:** el relevamiento del 03/12/2026 registró 2.356 documentos en `users`, 61 con historial de ingreso, 1.536 con CUIT y solo rol Colaborador, y 757 clasificados como solicitudes de alta. El modelo actual mezcla el padrón, las cuentas y las solicitudes.

| `personas` (quién es) | `usuarios` (cómo entra) |
|---|---|
| Nombre, documento, CUIT (obligatorio desde el alta y único por tenant, salvo para quien declara no tenerlo) | Email (único por tenant), contraseña |
| Nacimiento, domicilio, nacionalidad, teléfono, foto | `roles[]` (permisos de plataforma) |
| Banco, CBU, sindicatos | `lastLoginAt`, activo/bloqueado |
| Legajo FRAME (`metadata.id`), legajo Tango | `personaId` → `personas` (requerido para colaboradores salvo cuentas conservadas sólo por historial, único por tenant cuando está informado) |
| Funciones que sabe hacer (`roles_frame`) | |
| `hireDate`, términos aceptados, link de registro | |

**Reglas acordadas:**
- **Cardinalidad.** Una cuenta de colaborador debe apuntar a una persona. Pueden existir sin persona vinculada las cuentas de clientes y superadmin, las cuentas de sistema aprobadas y las cuentas históricas que se conservan deshabilitadas sólo para mantener sus referencias. Un índice único parcial en `usuarios` sobre `{tenantId, personaId}` garantiza que cada persona tenga como máximo una cuenta vinculada.
- **La cuenta se crea solo cuando hace falta entrar.** El registro en el padrón y el alta en un proyecto (D5) se tramitan sobre `personas`. La habilitación del acceso tiene su propio flujo en `usuarios`.
- **Cómo se habilita el acceso** *(decidido el 10/12/2026)*. Se habilita desde el panel. También se habilita solo cuando se invita a la persona a algo que se responde desde la app, como una campaña de vacaciones. La cuenta usa la contraseña de la ficha, que inicialmente es el DNI. Una cuenta a la que se le cortó el acceso no se vuelve a habilitar por una invitación.
- **Personas por tenant.** Toda persona debe tener un CUIT desde su primer alta. La validación exige el campo y rechaza valores nulos, vacíos o de relleno. Un índice único compuesto sobre `{tenantId, cuit}` aplica a todas las personas con CUIT. En la migración, corregir los CUIT ausentes o de relleno y conciliar los duplicados antes de insertar en `personas`.
- **Personas sin CUIT argentino** *(decidido el 10/12/2026)*. Quien declara no tener CUIT, típicamente una persona extranjera, se identifica por tipo y número de documento. Esa declaración es la que ya existe en el alta (`sinCuit`). La persona guarda `cuit: null`, `sinCuit: true` y `documento: {tipoId, numero}`, con el número normalizado sin puntos, espacios ni guiones. Un índice único parcial sobre `{tenantId, documento.tipoId, documento.numero}` aplica a quienes declaran no tener CUIT. Si la ficha declara no tener CUIT pero tiene uno válido cargado, el caso se revisa a mano.
- **El CUIT es la clave y el documento no** *(confirmado el 10/12/2026)*. En la copia, 440 de las 2.034 fichas no tienen documento cargado, aunque 439 tienen un CUIT válido. ARCA trabaja con el CUIL: las altas, las constancias, las relaciones laborales y la antigüedad se buscan por ese número. El `_id` de la persona sigue siendo el de su ficha y no un dato de identidad: así las referencias no se reescriben y una corrección del documento o del CUIT no cambia la clave.
- **Responsable y coordinadores de proyecto apuntan a la cuenta.** Cada proyecto se crea con una cuenta responsable del mismo tenant en `responsableUsuarioId`. Durante la migración, identificar a esa cuenta a partir del `metadata.responsableId` de FRAME y revisar los casos que no se puedan resolver.
- **Lo que es *de* una persona apunta a la persona:** `users_&_projects.userId` (y los contratos de D3), vacaciones, pedidos, saldos, invitaciones y planes de vacaciones, recibos de sueldo. La campaña de vacaciones invitó a 999 personas, de las que 958 nunca entraron, y se enviaron recibos a 178 personas, 134 sin login. Cuando alguien pide desde la app, el servidor toma la `personaId` de su cuenta.
- **Quién hizo algo apunta a la cuenta:** `approvedBy`, `preApprovedBy`, `signedBy`, `rechazadoPor`, `creadoPor`, `cargadoPor`, `enviadoPor`, `porUserId`, `obraSocialAplicadaPor`, etc.
- **User↔Client (D2):** el acceso de un cliente es de una cuenta.
- **`users_profiles` (§3.4)** se absorbe en `personas`, no en `usuarios`.

**Migración propuesta:** cada persona conserva el `_id` de su `User` de origen. Si se migra su cuenta, esta conserva el mismo valor de `_id` en `usuarios`. Para cada referencia existente, anotar si apunta a una persona, a una cuenta o a una solicitud y conciliar `{tenantId, id}` contra la colección correspondiente. Reutilizar `_id` simplifica el traslado, pero una referencia queda huérfana si su destino se excluye de la migración. Primero hay que clasificar los 757 documentos reportados como solicitudes el 03/12/2026 y revisar las referencias de cada grupo.

**Cuentas que se conservan.** Migrar a `usuarios` las cuentas con ingreso registrado, registro completado, invitación de acceso vigente, permisos asignados explícitamente o referencias de responsabilidad, coordinación o autoría. Una ficha activa que sólo tiene el rol automático de Colaborador queda en `personas` si carece de esas señales. Las cuentas desactivadas conservan ese estado. El flujo vigente de primer ingreso ya considera `lastLoginAt`, `metadata.registro.linkId` y `metadata.registro.registradoAt` (`routes/auth.ts:94-112`).

**Revisión manual de CUIT duplicados.** Preparar en la copia un listado por tenant y CUIT con el ID, correo, estado de acceso, último ingreso, permisos y referencias históricas de cada cuenta candidata. Confirmar la identidad y elegir una sola cuenta operativa vinculada a la persona. Si se acuerda retirar el acceso a otra cuenta con referencias históricas, conservar su `_id` en `usuarios` como cuenta deshabilitada para que el historial siga identificando a quien actuó.

---

## 4. Restricciones (sí, Mongo las permite)

MongoDB tiene tres mecanismos, y conviene usar los tres:

1. **Índices únicos**, también **parciales** (`partialFilterExpression`), para reglas del tipo «una por…». Son la restricción más fuerte y la más barata.
2. **Validación con `$jsonSchema`** a nivel de colección. En la copia, consultar primero el conjunto de documentos que incumple la regla. Ensayar `validationLevel: "strict"` con `validationAction: "warn"` para registrar las violaciones en inserciones y actualizaciones. Pasar a `"error"` cuando los datos y los flujos de escritura cumplan la regla. `$jsonSchema` comprueba la forma de la referencia. Su existencia y su pertenencia al tenant se verifican por separado. [Niveles de validación de MongoDB](https://www.mongodb.com/docs/manual/core/schema-validation/specify-validation-level/), [acciones de validación](https://www.mongodb.com/docs/manual/core/schema-validation/handle-invalid-documents/).
3. **El schema de Mongoose** (`required`, `enum`, `match`, `ref`). Solo vale para lo que pasa por la app.

### 4.1 Índices únicos que faltan (reglas de negocio)
| Colección | Índice | Regla |
|---|---|---|
| `personas` | `{tenantId:1, cuit:1}` unique, parcial (`cuit` de tipo texto) | Cada persona con CUIT lo tiene único dentro de su tenant. |
| `personas` | `{tenantId:1, "documento.tipoId":1, "documento.numero":1}` unique, parcial `{sinCuit:true}` | Quien declara no tener CUIT es único por tipo y número de documento dentro de su tenant. |
| `usuarios_clientes` | `{tenantId:1, usuarioId:1, clientId:1}` unique | Un vínculo por cuenta y cliente dentro de su tenant. |
| `contratos` (nueva) | `{tenantId:1, userProjectId:1, solicitudId:1}` unique parcial para contratos sin anular con solicitud | Una solicitud tiene como máximo un contrato sin anular en el mismo vínculo. |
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
- **Fechas como String "YYYY-MM-DD":** `User.metadata.fechaNac`/`fechaAlta`, `Project.metadata.fechaInicio`/`fechaFin`, `Request.date`, `ConstanciaArca.fechaAlta`/`fechaBaja`, `ArcaVerificacionAlta`, `RenovacionContrato.fechaBajaContrato`, `Calificacion` y `DocumentoGenerado`. Las fechas de alta y baja del contrato siguen la decisión de la §3.2.
  - Si se mantienen como String (hay razones válidas: son fechas sin hora y sin zona horaria), hay que al menos validarlas con `match: /^\d{4}-\d{2}-\d{2}$/`. Y no tiene que haber un campo Date y otro String para el mismo concepto (`hireDate` vs `metadata.fechaAlta`, `startDate` vs `metadata.fechaInicio`).
- **Campos `Mixed` que tienen forma conocida:** `ConvenioGrupo.fechaActualizacion`/`vigenciaHasta`, `UserProject.contracts.circuitoReparado`/`cierreSinFirma`/`reciboDesvinculado` (la interfaz ya define la forma), `ArcaAltasLog.operacion` (se consulta `operacion.claveRelacion` y no está declarado), `ImportHistory.executedBy`, `PlantillaEquipo.condiciones`.
- **Dinero:** todos los importes de escalas y paritarias son `Number` (double), y ya hay desvíos de centavos. Conviene pasarlos a `Decimal128` o a centavos enteros.
- **Mismo nombre, distinto tipo:** `codigoArca` es Number en AdicionalConvenio y String de 6 dígitos en Categoria. `externalId` es String en Client y Number en Project.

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
- `arca_altas_logs`: `{"contratos.userProjectId"}`, `{"contratos.contratoKey"}` y `{"operacion.claveRelacion"}`.
- `recibos_sueldo_enviados`: `{tenantId, userProjectId}` y `{tenantId, userId}`. `recibos_sueldo_lotes`: `{"recibos.userProjectId"}`.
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
- **Sparse que no tiene efecto:** `recibos_sueldo_lotes {tenantId, "recibos.codigo"}` (`tenantId` siempre existe).
- **Regex que anula el índice:** `services/vacaciones/crearVacacion.ts:323` busca `code` con `/^vacaciones$/i`.

### 5.3 Proceso (implementado en la rama `mejoras-bd`)
- **Todos los índices se declaran en el schema.** Lo que creaban a mano `scripts/indicesFaltantes.ts` e `indicesCampaniaVacaciones.ts` ya está en los modelos, y esos dos scripts se borraron.
- **Simulación.** `server/src/scripts/sincronizarIndices.ts` usa `diffIndexes()` y desactiva `autoCreate` y `autoIndex` en su conexión. Invocar el script sin flags con la URI, la base y una credencial `read` explícitas. El alias `npm run indices` carga `.env.production`, por lo que queda fuera del ensayo.
- **Cambios de índices en la copia.** Revisar cada alta, baja o cambio de opciones por separado. El modo masivo del script borra primero el índice anterior y captura fallos de creación por índice. Ante un fallo puede dejar la base sin el índice anterior y terminar con código 0. MongoDB admite algunas combinaciones de índices con la misma clave y opciones distintas. Guardar las especificaciones anteriores y comparar el catálogo final con el previsto. [MongoDB, índices con la misma clave](https://www.mongodb.com/docs/manual/core/index-unique/#basic-and-unique-indexes-with-duplicate-key-patterns).
- **Duplicados.** La simulación agrupa valores de documentos y devuelve hasta cinco ejemplos. Revisar por separado los casos multikey, de collation y de filtros de índices `sparse` y parciales. Los ejemplos pueden incluir claves de negocio. Compartir solo los conteos necesarios.
- **Simulación contra producción (27/11/2026):** faltan 33 índices, ninguno bloqueado por duplicados, y sobran 6 más 3 reemplazos.
- **Arranque del backend.** `config/db.ts` no desactiva `autoIndex`. `server.ts` además sincroniza los índices de `plantillas_equipo` y ejecuta inicializaciones de datos aunque `SIN_TAREAS_PROGRAMADAS=true`. Registrar la línea de base antes del primer arranque y usar una configuración de ensayo con integraciones aisladas.
- **«Un solo default/vigente».** `modalidades`, `valoraciones` y `terminos_condiciones` activan el nuevo documento antes de desactivar el anterior. Primero hay que adaptar ese flujo al índice único parcial. En un conjunto de réplicas de prueba, ensayar dos cambios simultáneos, un fallo antes de completar el cambio y el traspaso normal. El criterio de aceptación es conservar exactamente un documento activo en los casos en los que el negocio lo exige.

---

## 6. Crecimiento y retención

| Colección | Hoy | Propuesta |
|---|---|---|
| `arca_altas_logs` | Sin TTL (a propósito), con HTML embebido en `tandas[].html`, `htmlResultado` y `operacion.html`. | Pasar el HTML a una colección `arca_altas_html` con TTL de 90 días y mantener el log liviano. |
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
| `users_&_projects.contracts[]`, `projects.teamConfig[]` | Arrays sin tope dentro de documentos pesados. | Ver la [§3.2](#32-sacar-los-contratos-de-users__projectscontracts--colección-contratos-alta-cambio-grande) y la [§3.3](#33-una-sola-fuente-de-verdad-para-las-relaciones-alta). |

---

## 7. Verificación contra la base de producción (27/11/2026)

El relevamiento fue **de solo lectura**. Se hizo con dos scripts:
- **`perfil.mjs`:** cantidad de documentos, tamaño, índices y validadores de cada colección, más la frecuencia y los tipos de cada campo sobre una muestra de 5000 documentos.
- **`chequeos.mjs`:** consultas puntuales.

El relevamiento dejó dos observaciones:
- **No se puede medir el uso de los índices:** el usuario no tiene permiso para `$indexStats`.
- **No hay validadores:** ninguna colección tiene uno.

### 7.1 Panorama
- **Tamaño:** 103 colecciones y **94 MB** en total. Medir la duración de cada migración con la copia y el entorno del ensayo.
- **Tenants:** hay solo **2**: `superadmin` (1 usuario) y `demo-tenant`. **Todos los datos reales de producción están en el tenant llamado «Demo Tenant»** (2.260 usuarios). Conviene renombrarlo (`name`/`slug`): hoy es fácil confundirlo con un tenant de prueba y borrarlo o resetearlo por error.
- **Colecciones más pesadas:** `relaciones_laborales_arca` (27 MB, 14.190 documentos), `users_&_projects` (11,6 MB), `arca_altas_logs` (8,3 MB en solo 184 documentos: es el HTML), `signaturedocuments` (8,2 MB), `recibos_sueldo_lotes` (6,2 MB en 13 documentos) y `auditoria_contratos` (5,6 MB).

### 7.2 Colecciones candidatas a archivo

Son candidatas a inventario y archivo. Confirmar consumidores externos, valor histórico y posibilidad de restauración antes de ensayar su retiro en la copia.

| Colección | Docs | Qué es |
|---|---|---|
| `signaturedocuments` | 9.901 (8 MB) | El repositorio no registra lectores ni escritores. Todos los documentos son del **17/07/2026, entre las 15:49 y las 16:46**. Confirmar finalidad y retención con quien realizó la importación. |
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
  - **8 son admins, supervisores o coordinadores** sin UserProject. El código agrega a los coordinadores a `assignedUsers` sin crearles un vínculo (`routes/projects.ts:1432`). Al migrar, verificar qué función cumple cada cuenta y llevarla a los campos de responsabilidad o coordinación del proyecto.
  - **3 son colaboradores reales** sin vínculo. Hay que revisarlos uno por uno.
- **`users_profiles`:** 19 de 75 perfiles apuntan a usuarios que no existen.
- **`users_&_projects`:** 1 documento sin User (`userId` 6a9d4ddf…, con 2 contratos); 0 sin Project; 0 pares (user, project) duplicados.
- **`users.metadata.projects`:** 4 de 912 referencias apuntan a UserProjects inexistentes.
- **`email` y `metadata.email`** no coinciden en 5 usuarios.

### 7.6 Contratos embebidos
- Hay 908 documentos con 8.096 contratos (**9 en promedio**). **El documento más grande tiene 196 contratos** (proyecto LN+); los cinco más grandes son de ese proyecto y pesan entre 200 y 260 KB. 227 documentos tienen más de 5 contratos.
- Todavía está lejos de los 16 MB, pero cada edición de un contrato reescribe el documento entero de hasta 260 KB. Y LN+ suma un contrato por persona cada vez que se renueva.
- **`contratoKey` estaba presente en los 8.096 contratos relevados.** Para ensayar la extracción, desplegar el array con `$unwind` y contar claves ausentes, con BSON distinto de ObjectId o duplicadas en toda la colección. Conciliar después las referencias de cada colección satélite. Véase la [§3.2](#32-sacar-los-contratos-de-users__projectscontracts--colección-contratos-alta-cambio-grande).
- **Hay dos formatos de fecha en el mismo campo.** En `fecha_alta_contrato`, **7.408 contratos usan una fecha ISO con hora (`2024-10-01T00:00:00.000Z`) y 668 usan `2024-10-01`**. `fecha_baja_contrato` también mezcla formatos y expresa «sin baja» con `""` (37), `null` (45) o campo ausente (20). En la copia, normalizar ambas fechas a `YYYY-MM-DD` y unificar las bajas sin fecha en `null`.
- El relevamiento de `calificaciones` encontró cero `contratoKey` y cero choques de `(userProject, fechaBaja)`. Para resolver B10 hay que completar las claves con una coincidencia verificable y probar que dos contratos con la misma fecha de baja puedan recibir calificaciones distintas.

### 7.7 Duplicados e índices únicos candidatos
| Índice propuesto | Estado de los datos |
|---|---|
| `companies {cuit}`, `convenios {externalId}`, los 8 catálogos ARCA `{externalId}`, `obras-sociales {externalId}`/`{data.id}`, `bancos`, `paises_residencia {data.id}`, `categorias {legacyId}`, `infos {type, externalId}`, `roles_frame {externalId}` | Sin duplicados en el relevamiento. Candidatos para ensayar en la copia con el filtro y la collation previstos. |
| «Un solo default/vigente» en `modalidades`, `valoraciones`, `terminos_condiciones`; singleton de `arcadefaults` | Sin duplicados en el relevamiento. Los defaults y vigencias requieren adaptar primero los flujos de escritura de la §5.3. El singleton requiere que los escritores usen la misma clave. |
| `sindicatos {externalId}` | Los **180 tienen `externalId:""`.** Hay que usar un índice parcial (solo los no vacíos) o completar el código primero. |
| `contratos-frame {data.id}` | 16 de 18 tienen `0` o `null`: el campo está muerto. Hay que **borrarlo, no indexarlo**. |
| `personas {tenantId, cuit}` (datos de origen en `users.metadata.cuit`) | El relevamiento encontró **4 grupos duplicados**: un CUIT de relleno `00000000000` (7 registros) y **3 personas con dos cuentas cada una** (emails distintos, mismo CUIT). Verificar los CUIT reales, conciliar los registros duplicados y resolver sus referencias antes del alta en `personas`. |
| `centros-costo {empresaTangoId, idAuxiliar}` | El par es único. El relevamiento registró 679 casos de `idAuxiliar` repetidos entre empresas. Se conserva el comportamiento de búsqueda descrito en B12. |

### 7.8 Tipos mezclados (en la muestra)
Hay menos de lo que hacía temer el código:
- `users_&_projects.contracts.empresaContratoId`: 632 ObjectId y 1 string.
- `users.metadata.empleado_id_reemplezado`: 188 string y 1 number.
- `roles_frame.data.categoriasSat.fechaActualizacion`: 83 string y 1 date.
- `afip_logs.raw.persona.domicilio`: objeto o array. Viene así de AFIP, así que es aceptable en un log.
- `projects.externalId` es `int` en 44 documentos y falta en 7; `clients.externalId` es string, y falta en 2.

La principal inconsistencia de tipos observada está en el **formato de las fechas guardadas como strings**. Véase la [§7.6](#76-contratos-embebidos).

### 7.9 Documentos grandes
- `recibos_sueldo_lotes`: un documento de **1,76 MB** y 487 KB en promedio. Es la colección más cerca de tener problemas: un lote 10 veces más grande llega al límite. Refuerza la [§3.8](#38-recibos-de-sueldo-el-dato-está-dos-veces-alta).
- `arca_catalogo_lecturas`: 367 KB por lectura (6 documentos). `arca_altas_logs`: hasta 210 KB por log. `contratos-frame`: hasta 115 KB (HTML de la plantilla). `tenants`: 78 KB (los jobs embebidos).
- `notifications`: 1.744 desde enero, de las que 609 están leídas. Un TTL sobre las leídas casi no cambia nada hoy, pero evita que crezca.

---

## 8. Plan de trabajo en una copia aislada

### 8.1 Estado al 10/12/2026

La rama `mejoras-bd` contiene `a84e9420`, que trasladó a los modelos los índices de los scripts anteriores y agregó `sincronizarIndices.ts`. Las decisiones D1–D8 definen la estructura objetivo. Para el ensayo alcanza una copia histórica de producción disponible que contenga los casos a migrar. Se usa la copia como línea de base y los cambios de aplicación se preparan en `mejoras-bd`. Una vez verificado el ensayo, el dueño del proyecto integra el código en `main` y ejecuta la migración sobre sus datos vigentes. La copia local, B15 y la carga del historial de solicitudes ya se verificaron. La etapa de personas y cuentas tiene sus colecciones cargadas en la copia y la autenticación pasó a `usuarios` en la rama. Las 37 fichas sin CUIT válido quedan fuera de `personas` como excepción histórica. Quedan pendientes las decisiones de la §9.5 y el cambio del resto de los lectores y escritores de `users`.

### 8.2 Análisis pendientes

| Tema | Resultado necesario para implementar |
|---|---|
| Solicitudes y padrón | Rehacer el conteo sobre un solo respaldo por tenant y estado. Cruzar `metadata.isSolicitud`, estado, correo de relleno y referencias desde contratos, renovaciones y lotes. Medir intersecciones y revisar los casos donde las señales discrepan. Los 757 del 03/12 y los 803 del 04/12 provienen de cortes y criterios distintos. Registrar qué referencias permiten vincular una solicitud a una persona y cuáles requieren revisión. |
| Identidad, acceso y autoría | Armar el inventario campo por campo con el tipo de destino (`personas`, `usuarios` o `solicitudes`), su tenant y la regla de conciliación. Revisar CUIT repetidos, de relleno o ausentes, cuentas de sistema y cuentas desactivadas. Si dos cuentas del mismo CUIT tienen historial, resolver qué cuenta queda vinculada a la persona y cómo conservar el acceso y la autoría de cada una. Verificar primer ingreso, sesiones, invitaciones, permisos y conteo del plan (B14). |
| Relaciones y permisos | Comparar la membresía y los accesos efectivos actuales con los que se obtendrían de `users_&_projects`, `usuarios_clientes` y `projects.clientId`. Aplicar la precedencia acordada para `ver` y `editar`. Revisar permisos ambiguos, responsables sin correspondencia en FRAME y vínculos cruzados entre tenants. Verificar la prioridad del par `{empresaTangoId, idAuxiliar}` y el respaldo por ID en proyectos históricos, según B12. |
| Contratos | Desplegar el array y contar `contratoKey` ausentes, con tipo incorrecto o duplicadas dentro y fuera de cada vínculo. Identificar lectores y escritores del catálogo `contratos` y los destinos de cada referencia histórica. Conciliar anulados y referencias por posición o fecha en documentos y calificaciones. Verificar que la normalización conserva el día contractual. |
| Índices, validadores y retención | Confirmar la versión y topología de MongoDB, guardar las especificaciones de los índices y medir datos con la clave, el filtro y la collation previstos. Para la unicidad de contratos por solicitud, definir el conjunto de estados y verificar que el filtro parcial y los escritores cubren también los estados históricos. Confirmar los consumidores externos y las reglas de retención antes de archivar o aplicar TTL. [Filtros parciales de MongoDB](https://www.mongodb.com/docs/manual/core/index-partial/). |

`routes/projects.ts` confirma dos casos de aprobación. En ambos se apaga `metadata.isSolicitud`. Si la solicitud se usó para dar de alta a una persona nueva, el documento original también quedó como registro activo de esa persona y puede tener referencias en ambos roles. Si ya existía la persona, la solicitud quedó en un documento separado. El diagnóstico y la carga histórica deben cubrir los dos casos. Cuando ambos roles comparten el `_id` original, se conserva en las dos colecciones y cada referencia se resuelve según su función.

### 8.3 Orden propuesto de implementación

| Etapa | Trabajo | Criterio de aceptación en la copia |
|---|---|---|
| 0. Preparar el ensayo | Usar la copia histórica disponible o restaurar un respaldo histórico en `weprodu_propuesta`, en un conjunto de réplicas separado. Registrar fecha, versión, colecciones, conteos, índices, validadores y errores antes de arrancar la app. Usar credenciales propias, `SIN_TAREAS_PROGRAMADAS=true`, `SEED_ON_START=false` y credenciales de prueba o servicios simulados para las integraciones. | Se puede repetir el ensayo desde la misma línea de base. Quedan identificadas las escrituras de inicialización del backend. Si falta un caso necesario, se agrega un dato de prueba a la copia. |
| 1. Ajustes de saldo y diagnóstico de índices | Ejecutar la simulación de `sincronizarIndices.ts` con la base explícita y credenciales de lectura, como indica la §5.3. Probar B15 desde `POST /api/v1/orders/users-balance`. Si el índice sin subtipo provoca `E11000`, verificar primero el índice correcto y ensayar el retiro puntual con la especificación anterior guardada. | Dos subtipos se guardan por separado, repetir el mismo subtipo actualiza su registro y el tope general de categoría sigue aplicándose. El inventario de índices explica cada cambio y cualquier error. |
| 2. Historial de solicitudes | Crear `solicitudes` y poblarla con los registros ya clasificados, preservando `_id`, estado, historial y referencias. Registrar los vínculos a personas pendientes de verificar. Validar lotes, renovaciones y contratos con `solicitudId`. | Cada solicitud clasificada aparece una sola vez y conserva su historial. Los conteos y las referencias se concilian por tenant. Repetir la carga produce el mismo resultado. |
| 3. Personas, cuentas y alta nueva | Poblar `personas` y `usuarios` con el mapa de identidad resuelto. Activar el formulario de solicitudes sobre `personas` en la copia y adaptar autenticación, autorización y autoría. Migrar las referencias de persona y de cuenta según D8. | Se puede tramitar el alta de una persona sin cuenta y habilitar su acceso después. Se conservan las sesiones válidas de cuentas habilitadas, el estado de las cuentas y la autoría histórica. Las revocaciones se aplican a sesiones abiertas. Reintentar una aprobación devuelve el contrato existente cuando corresponde. |
| 4. Relaciones, partes y numeración | Conciliar los vínculos antes de cambiar sus lectores y escritores. Migrar `requests` a `partes_novedades` con los mismos `_id`, autor, asistencia y reemplazos. Implementar los contadores atómicos de pedidos y partes como un cambio independiente, con el mayor sufijo numérico válido por tenant y serie. Aplicar el cambio de escritores al inicializar cada contador durante el ensayo. | Se conservan la membresía y el historial de partes. El acceso efectivo coincide con el relevamiento salvo las diferencias revisadas y las reglas aprobadas en la §9.1. Las altas simultáneas generan números únicos. Los tenants y series avanzan de forma independiente y se conservan los números históricos. |
| 5. Contratos y sus referencias | Corregir primero el guardado y el índice de calificaciones (B10). Ensayar el cambio del catálogo a `tipos_contratos` y actualizar sus consumidores antes de usar el nombre `contratos` para los contratos de personas. Extraer los contratos con la identidad y las referencias conciliadas. Probar el servicio de escritura y las restricciones de D3 y D4. | Dos contratos con la misma fecha de baja tienen calificaciones independientes. Cada contrato y sus referencias se concilian por clave y tenant, con las excepciones históricas documentadas. Alta, aprobación, renovación, anulación y reactivación conservan el historial del vínculo. Las escrituras concurrentes respetan la unicidad. |
| 6. Reglas y limpieza pendientes | Incorporar restricciones junto con los flujos que las puedan cumplir. Probar cambios de default o vigente con concurrencia y fallos. Ensayar validadores en `warn` y luego en `error`. Archivar colecciones y verificar su restauración antes de ensayar su retiro. Para cada `$unset` comprobar lectores, escritores y valores de reemplazo. | Los flujos válidos siguen funcionando, las escrituras inválidas se rechazan y el archivo se puede restaurar. Las tareas de retención tienen fecha de expiración y criterios comprobados. |

Si la copia histórica ya está restaurada, usarla y registrar qué datos e índices trae antes de modificarla. El backup de la aplicación exporta documentos EJSON por colección y un manifiesto con conteos. Para ensayar un cambio de índices con uno de esos backups, registrar por separado la especificación anterior y reconstruirla en la copia cuando sea parte de la prueba. El restaurador de Dropbox exige que el nombre de la base coincida con el del manifiesto y reemplaza datos del destino. Para una base nueva de ensayo, importar los archivos de datos a `weprodu_propuesta`. [Generación del backup](../server/src/services/backupService.ts#L190), [restaurador de Dropbox](../server/src/scripts/restaurarBackup.ts#L45).

### 8.4 Primer entregable y cierre del ensayo

- **Copia local verificada (09/12/2026).** Al quedar confirmada la lectura de la base fuente, se creó `weprodu_propuesta` en una réplica local con MongoDB 8.0.40. Se copiaron 107 colecciones y 71.958 documentos. Los conteos de origen y destino coincidieron para todas las colecciones copiadas. La sesión de origen usó `snapshot` para leer los documentos en el mismo corte. La simulación general encontró 33 índices por crear (cero bloqueados por duplicados según el simulador) y 6 para revisar como sobrantes. Los datos y los informes del ensayo quedaron fuera de Git. [Lecturas snapshot de MongoDB](https://www.mongodb.com/docs/manual/tutorial/long-running-queries/).
- **B15 verificado en la copia.** `POST /api/v1/orders/users-balance` guardó el primer subtipo y rechazó el segundo con `E11000` del índice `tenantId_1_userId_1_orderConfigId_1_year_1`. Se retiró ese índice en `weprodu_propuesta` y se verificó que ambos subtipos se guardan por separado, que editar uno mantiene su `_id` y el saldo del otro, y que la API respeta tanto el máximo de categoría como el ajuste general. Tras retirar los registros de prueba quedaron los dos ajustes originales y el índice único con `subtypeId`. Recrear el índice anterior falló en el ensayo sintético cuando ya existían ajustes para los dos subtipos. El [script de B15](../herramientas-bd/diagnostico-saldos.mjs) pasó simulación, aplicación y reejecución en una base sintética. Sobre `weprodu_propuesta` confirmó que el índice anterior ya estaba ausente.
- **Inventario inicial de solicitudes.** Sobre 2.876 documentos de `users`, 822 presentaron al menos una señal de solicitud y los 822 carecían de CUIT. Sólo 11 conservaban `isSolicitud: true`. Por estado hubo 811 aprobadas, 7 pendientes y 4 rechazadas. De 923 IDs distintos referenciados por contratos, anulados, lotes, renovaciones y calificaciones, 114 carecían de un documento correspondiente en `users`.
- **Historial de solicitudes cargado en `weprodu_propuesta` (09/12/2026).** El [migrador](../herramientas-bd/migrar-solicitudes.mjs) conservó los `_id` de las 822 solicitudes confirmadas, con sus fechas, estado e historial. Las 822 resolvieron persona de origen y proyecto dentro del mismo tenant. Se conciliaron 803 referencias de contratos embebidos, 268 de lotes, 28 de renovaciones, 3 de contratos anulados y 911 de avisos. La reejecución verificó las 822 y agregó cero documentos. Los hashes de las colecciones de origen coincidieron antes y después del ensayo.
- **Excepciones del historial.** Siguen identificadas 114 referencias previas sin documento de origen, 113 en lotes y una en un contrato anulado con origen `borrar_solicitud`. También quedó identificada una solicitud referenciada por dos contratos del mismo vínculo, cada uno con su propia `contratoKey`. El informe detallado quedó fuera de Git. La etapa de contratos debe conciliar ese par antes de aplicar la regla de unicidad.
- **Primer cruce para personas y cuentas.** Entre los 2.054 documentos de `users` fuera del historial cargado, la validación actual encontró 3 sin CUIT, 51 con CUIT inválido y 3 grupos de CUIT válido duplicado (6 registros). El conteo es previo a la clasificación de cuentas de sistema y personas. Los grupos se revisan junto con el inventario de permisos, acceso y autoría de la §9.1.
- **Copia reconstruida (10/12/2026).** `weprodu_propuesta_20261210` quedó en la réplica local del contenedor `weprodu-propuesta-mongo`, con el volumen persistente `weprodu_propuesta_mongo_data` y acceso por `127.0.0.1:37195`. Se verificaron 107 colecciones de origen con 72.272 documentos. Atlas cerró la lectura de `relaciones_laborales_arca` durante la primera transferencia. Esa colección se completó en un segundo corte de la misma mañana y se verificaron los 14.346 `_id`. La carga del historial verificó 831 solicitudes en la copia reconstruida. Reejecutarla agregó cero documentos.
- **B15 y solicitudes en la copia reconstruida.** El inventario de saldos volvió a mostrar ambos índices únicos. Se retiró el legado y se verificó el índice por subtipo y la presencia de los dos saldos originales. La simulación de solicitudes volvió a encontrar 831 cargadas, 114 referencias distintas sin origen y una solicitud asociada a dos contratos embebidos.
- **Revisión de identidades (10/12/2026).** El [auditor](../herramientas-bd/auditar-identidades.mts) confirmó los 3 grupos duplicados, los 3 faltantes y los 51 inválidos entre 2.054 fichas. Identificó 16 fichas con CUIT inválido y vínculos a proyectos. En 9 fichas, el respaldo local de ARCA coincidió por nombre y documento con un CUIL ya usado por otra ficha del tenant. Entre los faltantes quedaron dos cuentas de sistema y una ficha pendiente de confirmar. Un grupo duplicado incluye una tercera ficha con CUIT inválido y vínculo contractual. El listado individual queda en el informe privado fuera de Git para decidir identidades, CUIT y referencias antes de crear las colecciones nuevas.
- **Primeras resoluciones aplicadas en la copia.** Se creó una persona con el `_id` y los datos de su ficha principal. Se consolidó una asignación a proyecto y se archivó la ficha duplicada en `users`. `personas.origenIds` permite resolver sus dos documentos de firma histórica por el ID de origen. Las dos cuentas técnicas aprobadas se cargaron en `usuarios` con `personaId: null`, sus mismos `_id`, hashes, roles, estados de acceso y últimos ingresos. La [herramienta](../herramientas-bd/aplicar-resoluciones-identidad.mts) verificó la aplicación y la reejecución sin cambios. Sigue pendiente el cambio de lectores y escritores de la aplicación. El auditor posterior informa dos grupos de CUIT duplicado, un faltante y nueve cruces con ARCA pendientes de resolución.
- **Nueve cruces de ARCA aplicados en la copia.** Cada ficha activa conservó su `_id` y recibió el CUIL de su ficha histórica. Los nueve vínculos de Histórico ARCA mantuvieron sus propios `_id` y las claves y posiciones de sus contratos. Se conciliaron las membresías, el conteo legado, nueve constancias y un documento generado. Los diez eventos de auditoría siguen asociados a las mismas claves de contrato y a sus vínculos históricos. Los cinco vínculos operativos conservaron sus 19 contratos. La [herramienta](../herramientas-bd/unificar-fichas-arca.mts) verificó la reejecución sin cambios. Quedan dos grupos duplicados pendientes, un CUIT faltante y 42 fichas con CUIT inválido.
- **Siete cruces adicionales aprobados y aplicados en la copia.** Se conservaron las siete fichas elegidas y los 12 vínculos con sus 16 contratos. Cinco vínculos de Histórico ARCA y sus constancias pasaron a las fichas principales. La aplicación conservó los dos historiales que ya estaban en las fichas elegidas. Se trasladó un aviso y se conservó en archivo el duplicado de una invitación a la misma campaña. Una fecha de nacimiento quedó pendiente, con las dos fechas originales preservadas en la marca de migración. La reejecución produjo cero cambios. El auditor posterior confirmó 35 CUIT inválidos, un faltante y dos grupos de duplicados todavía pendientes.
- **B10 aplicado en la copia (10/12/2026).** El [migrador](../server/src/scripts/migrarCalificacionesFinContrato.ts) reemplazó el índice por vínculo y fecha por un índice único parcial por tenant y `contratoKey`. Conservó los 34 registros de calificaciones y sus campos originales. De las 33 calificaciones de fin de contrato, vinculó 31 y dejó dos en el historial con su referencia anterior porque la fecha coincidía con varios contratos del mismo vínculo. Una segunda aplicación actualizó cero registros. En una base sintética, la API guardó dos calificaciones para contratos del mismo vínculo y fecha, actualizó uno por separado, y mantuvo un solo registro ante ocho escrituras simultáneas sobre la misma clave. El [orden de despliegue](../herramientas-bd/README.md) documenta el cambio de índice antes de habilitar el escritor nuevo.
- **Un grupo adicional con CUIL duplicado conciliado en la copia.** La persona conserva el ID de la ficha operativa y ambos IDs de origen. Se preservaron los dos vínculos, sus ocho contratos con las claves originales, nueve firmas, dos constancias y ocho eventos de auditoría. Quedaron pendientes la fecha de nacimiento y la conciliación de dos contratos que representan la misma relación. La reejecución produjo cero cambios. La comparación de registros ajenos y el inventario de identidades confirmaron que los demás casos siguen intactos. Quedan un grupo duplicado, 35 fichas con CUIT inválido y una sin CUIT.
- **Personas y cuentas cargadas en la copia (10/12/2026).** El [migrador](../herramientas-bd/migrar-personas-usuarios.mts) leyó 2.885 documentos de `users`. Excluyó las 831 solicitudes y las 18 fichas archivadas por unificaciones. Creó 1.978 personas y 121 cuentas, que se suman a las 18 personas y las 2 cuentas de sistema cargadas antes. Cada persona y cada cuenta conserva el `_id` de su ficha. La cuenta de un colaborador usa el mismo `_id` que su persona. Quedaron 38 fichas sin persona: 36 con CUIT faltante o inválido y las 2 del grupo duplicado. Ninguna de ellas reunía señales para tener cuenta. La reejecución reconstruyó y comparó las 1.978 personas y las 121 cuentas sin encontrar diferencias.
- **Qué fichas tienen cuenta.** El migrador aplica la regla de la §3.11. Las señales encontradas en el tenant con datos fueron: 61 con ingreso, 24 con registro por link, 20 con roles además del automático, 18 con conducción, 14 con autoría, 3 con acceso a clientes y 74 con invitación vigente. Se tomó como invitación vigente la invitación a una campaña de vacaciones lanzada que todavía espera una respuesta de la persona: sin cuenta no podría responderla. Los 53 responsables de proyecto guardados como legajo de FRAME se resolvieron con coincidencia única. **1.472 fichas activas quedan sin cuenta.** Hoy cualquiera de ellas puede entrar la primera vez con su DNI como contraseña; con D8 necesitan que se les habilite el acceso (§9.5).
- **Referencias después de la carga.** Las referencias de persona resuelven en `personas`, y las de autoría, conducción y acceso a clientes resuelven en `usuarios`. Las excepciones son 31 referencias a fichas pendientes de CUIT y 340 a documentos que ya no existían antes de la migración. Entre estas últimas hay 305 en `projects.assignedUsers`, 19 perfiles y 10 avisos. Nueve renglones de partes de novedades tenían como asistente el documento de una solicitud aprobada del mismo proyecto. Esos renglones pasaron a la persona de la solicitud.
- **Propuestas para los 38 casos pendientes.** La [herramienta de propuestas](../herramientas-bd/proponer-cuits.mts) cruzó cada ficha con relaciones laborales, antigüedad, constancias y consultas al Padrón de la copia. No encontró registros de ARCA para ninguna. Para 30 calculó el CUIL que corresponde al DNI y al género declarados. En 10 de ellas, el CUIT guardado difiere del calculado sólo en el dígito verificador o en un dígito faltante. Las 2 fichas del grupo duplicado tienen el mismo nombre y DNI distintos, y sólo uno de esos DNI corresponde al CUIT compartido. Cuatro fichas tienen pasaporte y CUIT de relleno, y una está marcada como «sin CUIT». Las correcciones aprobadas se aplican con [corregir-cuits.mts](../herramientas-bd/corregir-cuits.mts), que se probó en una base descartable.
- **Autenticación sobre `usuarios` (rama `mejoras-bd`).** El ingreso, `/auth/me`, la detección del primer ingreso y la selección de tenant leen `usuarios`. El middleware consulta la cuenta en cada pedido, con una caché de 30 segundos. Así una cuenta deshabilitada pierde sus sesiones abiertas y un cambio de roles o de clientes alcanza a esas sesiones. Las escrituras de contraseña, roles, clientes, último ingreso y responsable pasan por [`services/cuentas.ts`](../server/src/services/cuentas.ts). Mientras el resto de la aplicación lea `users`, ese servicio aplica el mismo cambio en las dos colecciones. Se agregaron `GET`, `POST` y `DELETE /users/:id/acceso` para consultar, habilitar y cortar el acceso de una persona. El registro por link, el alta de clientes y de administradores de tenant, y las altas del panel con roles adicionales crean su cuenta. Las altas con sólo el rol automático quedan en el padrón.
- **Ensayo de la autenticación.** Se levantó el backend contra un clon de la copia, sin tareas programadas. Pasaron las 36 verificaciones del recorrido. Ese recorrido incluye una persona sin cuenta que no puede entrar ni con su DNI, la habilitación y el primer ingreso, y un cambio de roles visto desde la sesión ya abierta. También incluye el cambio de contraseña, el corte de una sesión abierta y la rehabilitación, la baja desde el panel, el rechazo por CUIT inválido y las dos variantes del alta desde el panel.
- **Acceso al invitar a una campaña (10/12/2026).** Lanzar una campaña de vacaciones, o ampliar sus tipos de contrato, crea la cuenta de cada persona invitada que no la tenía. También lo hace con las invitaciones que vuelven a la campaña. El resultado informa cuántas cuentas se habilitaron, cuántas ya existían, cuántas tenían el acceso cortado y quiénes no pueden tener cuenta, con el motivo. En el clon se lanzó una campaña con las 73 personas de la campaña vigente, que ya tenían cuenta. Una de ellas tenía el acceso cortado y lo conservó cortado. Al ampliar los tipos se invitó a 31 personas más y se crearon 25 cuentas. Una de esas personas entró con su DNI y vio su invitación. Ninguna operación tardó más de dos segundos.
- **Personas sin CUIT identificadas por documento (10/12/2026).** El migrador, la habilitación de acceso y las altas del servidor aceptan como identidad el tipo y número de documento de quien declara no tener CUIT. El índice de CUIT de `personas` pasó a ser parcial y se agregó el de documento. El reemplazo crea primero el índice nuevo y no deja la colección sin restricción de identidad. En la copia se creó la persona de la única ficha que ya declaraba no tener CUIT. La reejecución verificó las 1.979 personas creadas por la etapa y quedan 37 casos pendientes. En una base descartable, `corregir-cuits.mts` registró la declaración en dos fichas con pasaporte y rechazó una tercera que repetía el documento de otra. El migrador creó las dos personas. En el clon del backend se probó un alta desde el panel sin CUIT con pasaporte y rol de Supervisor: creó la persona y la cuenta, y la persona entró. Un segundo alta con el mismo pasaporte dejó la cuenta sin persona y se informó para conciliar. También se probó la habilitación de la persona migrada y el rechazo de una ficha sin documento suficiente.
- **`personas` al día durante la transición (10/12/2026).** Mientras la aplicación siga escribiendo los datos de las personas en `users`, cada escritura del modelo `User` se refleja en su persona. Lo hace [`services/personas.ts`](../server/src/services/personas.ts), enganchado en el modelo, con la misma regla del migrador. Cubre guardar, crear, actualizar de a uno o de a muchos, y borrar. Los cambios que sólo tocan roles, contraseña o solicitudes no disparan nada. Dentro de una transacción, la persona se escribe en la misma sesión. Hay tres casos especiales:
  - La identidad sólo cambia si la nueva es válida y libre. Una persona extranjera que consigue su CUIL pasa a identificarse por CUIT con el mismo `_id`.
  - Borrar una ficha retira su persona y deja la cuenta deshabilitada y sin persona, para que su autoría siga resolviendo.
  - Las fichas sin identidad válida o con la identidad repetida no crean persona, igual que en el migrador.
  [`scripts/sincronizarPersonas.ts`](../server/src/scripts/sincronizarPersonas.ts) recorre todas las fichas para reconciliar lo que haya quedado atrás. Sobre la copia informó las 1.997 personas sin cambios. En un clon se probó cada forma de escritura, incluida una transacción abortada, y se repitieron los recorridos de autenticación, altas, personas sin CUIT, campañas y edición y baja desde el panel. Después la reconciliación del clon encontró las 1.999 personas al día. El migrador ya no compara `updatedAt`, que la sincronización actualiza en cada cambio.
- **Primeros lectores en `personas` (10/12/2026).**
  - **Nombre y correo.** La regla de la persona toma el nombre de `firstName`/`lastName`: es el que muestran las pantallas y el que se valida en el Padrón. El correo es el de la ficha, al que hoy se mandan recibos y firmas. `metadata.nombre` y `metadata.email` quedan como respaldo. En la copia se actualizaron 78 personas: 17 nombres, 9 apellidos y 62 correos de contacto.
  - **Lectura compatible.** `fichasDePersonas` y `fichasDelTenant` ([`services/personas.ts`](../server/src/services/personas.ts)) devuelven los datos de la persona con la forma de su ficha. Si un ID no tiene persona (una ficha excluida o una solicitud), se lee de `users`. Sobre las 1.997 personas de la copia, esta lectura coincidió con `users` en nombre, correo, CUIT, documento, legajo, estado, funciones, CBU y fecha de nacimiento. `datosDeCuentas` ([`services/cuentas.ts`](../server/src/services/cuentas.ts)) da el nombre de quien actuó con una cuenta.
  - **Lectores pasados.** Contratos por vencer, el contrato de un miembro, el detalle de vacaciones para aprobar, el nombre de archivo de los PDF, y en ARCA las relaciones operables, el barrido de obras sociales y la validación de lotes de altas. En recibos de sueldo pasaron la búsqueda por CUIL y por nombre y la asignación de persona. Quién envió un lote se lee de `usuarios`.
  - **Comparación.** Se levantaron el código anterior y el nuevo contra el mismo clon y se compararon sus respuestas: 62 consultas (incluidos 12 vínculos de fichas excluidas) y la validación de altas de las tres empresas, con 466 líneas bloqueadas. Coincidieron todas, salvo una hora calculada en el momento y el correo que muestra el contrato de 9 personas. Ese correo era de relleno (`…@sin-email.invalid`) y ahora se muestra vacío.
- **Circuito de documentos en `personas` (10/12/2026).** *Decidido*: los documentos de quien no tiene un correo real llevan el nombre de archivo sin correo. Pasaron a `personas`:
  - la generación de contratos, releases y documentación de ARCA;
  - la firma digital y el alta temprana;
  - el envío de recibos y el buzón de firmas;
  - el control de documentos firmados y la búsqueda de la persona en los correos de firma.
  Releases y contratos toman el vínculo con el proyecto de `users_&_projects` y no de `metadata.projects`. En la copia, las dos fuentes coincidían en 2.189 de 2.205 referencias. De las otras, 15 son fichas archivadas por unificaciones, que ahora encuentran el vínculo de su persona. Una es una ficha que listaba el vínculo de otra persona. Quién validó una documentación se lee de la cuenta. Para las 1.997 personas se comparó el nombre de archivo de recibos, contratos y altas armado con la ficha y con la persona. Sólo cambió el correo de las 439 personas que lo tenían de relleno. El CUIT o documento del nombre no cambió para nadie. Pasaron las 409 pruebas del circuito de documentos, anclas y firma. Siguen en `users` el barrido que sella el nombre validado en el Padrón, que escribe la ficha, y dos chequeos de existencia.
- **Segunda tanda de lectores (10/12/2026).** Pasaron a `personas`:
  - la persona de una vacación;
  - el reemplazado de una solicitud;
  - la planilla de jornaleros;
  - la superposición con altas de ARCA;
  - las constancias de altas;
  - el lote de obras sociales.

  Pasaron a `usuarios` las lecturas de quien actuó: quien creó una solicitud, quien cambió el equipo, quien calificó y quienes aprueban vacaciones. Las listas que mezclan a quien pidió con quien aprobó usan `personasOCuentas`. Los nombres y correos de las 123 cuentas coincidieron con `users`. La comparación entre el código anterior y el nuevo dio respuestas iguales en la planilla de tres meses y en las constancias de las tres empresas, salvo la hora del momento. Quedaron para después las lecturas que dependen de los vínculos copiados en la ficha (`projectIds`, `metadata.projects`) o de los días de vacaciones guardados en ella. Son de las etapas de relaciones (§3.3) y de vacaciones (§3.4).
- **Alcance de proyectos desde los vínculos (10/12/2026, D1 y D8).**
  - **Las copias.** `users.projectIds` coincide con `users_&_projects` en 2.189 de 2.190 vínculos. Tiene además 18 pares de personas sin vínculo, de las que 17 son responsables, coordinadores o supervisores, y 15 de solicitudes o fichas archivadas. `projects.assignedUsers` contiene todos los vínculos y 323 entradas de más, entre personas borradas y personal. Las dos listas cumplían dos papeles: la membresía y el acceso del personal de cada proyecto.
  - **La regla nueva.** [`services/vinculos.ts`](../server/src/services/vinculos.ts) calcula el alcance de una cuenta que no administra: los proyectos de los vínculos de su persona, los que coordina y los que tiene a cargo. Para las 111 cuentas activas que no administran, da el mismo alcance que la regla anterior (`assignedUsers` más los proyectos a cargo).
  - **Qué cambió.** La lista de proyectos, su conteo, la consulta de un proyecto y el selector de proyectos usan ese alcance.
  - **Comparación.** Se comparó el código anterior con el nuevo para cinco cuentas de distintos roles, en las listas, el conteo y cada uno de los 53 proyectos: las 285 respuestas fueron idénticas.
  - **Membresía desde los vínculos.** Pasaron a `users_&_projects`:
    - los miembros de un proyecto para el resumen de calificaciones, la sede por área, los turnos de elección y el plan de vacaciones;
    - los proyectos de una persona para la cadena de aprobación, la configuración de vacaciones, la campaña, el solapamiento y los filtros por proyecto de saldos y pedidos.
    En la copia, los miembros por copia y por vínculo coinciden en 37 de 50 proyectos. La diferencia son 18 personas que figuraban como miembros sólo en la copia: personal sin vínculo y una ficha vieja. Con D1 dejan de contarse como miembros. La comparación contra el código anterior dio 107 respuestas idénticas de 109. En las otras dos, saldos de vacaciones y de pedidos, sólo cambian esas personas y el orden de la lista de proyectos de 36 filas.
  - **Lectores de `metadata.projects`.** El perfil, la lista de vacaciones, el alta de una vacación y las reglas de solapamiento leen los vínculos de `users_&_projects` (`vinculosDePersonas`, `conVinculos`). El perfil sigue devolviendo los vínculos en `metadata.projects`, convertidos con el modelo como antes. La comparación del perfil, sus estadísticas y la lista de vacaciones, para un administrador y cinco cuentas de distintos roles, dio 24 respuestas idénticas. Las reglas de solapamiento por rol buscaban el rol en el vínculo, y con un `$elemMatch` sobre `metadata.projects`, que guarda IDs, por lo que nunca encontraban a nadie. Ahora lo buscan en los contratos del vínculo. Al 10/12/2026 ninguna regla usaba rol, así que el cambio no altera los datos actuales.
  - **Pedidos y RR. HH.** Pasaron a `users_&_projects` los pedidos y la gestión de pedidos de RR. HH. (`conVinculosDeLaPersona`), los saldos de pedidos y los topes por porcentaje. Siguen devolviendo los vínculos de la persona en `metadata.projects`. Las listas de pedidos de RR. HH. salieron idénticas al código anterior. En los saldos de pedidos (2.883 filas), 2.867 tienen los mismos vínculos con el mismo contenido. En 37 de ellas cambia sólo el orden. En las otras 16 cambia el conjunto por las fichas unificadas: la persona principal ahora suma los vínculos que se le trasladaron y la ficha archivada ya no los lista. La antigüedad calculada sólo cambia en esas 16 personas.
  - **Rutas de usuarios.**
    - **Qué pasó.** La lista (en todos sus modos), el directorio, el detalle de un usuario y el conteo por rol leen los vínculos de `users_&_projects`. Los filtros por cliente o proyecto también. El filtro por proyecto usaba `metadata.projects.projectId`, una ruta que no existe porque la copia guarda IDs (B9).
    - **Proyectos relacionados.** En estas pantallas, los proyectos de cada persona y las personas de un proyecto incluyen, además de los vínculos, a quien lo coordina o lo tiene a cargo (`proyectosRelacionados`, `personasRelacionadas`). Es lo que mostraba la copia. En la copia, esa regla coincide con `projectIds` en 2.030 de 2.036 personas.
    - **Comparación.** Se compararon 179 respuestas con el código anterior. Las diferencias son de tres tipos:
      - el orden de vínculos, proyectos y roles;
      - 16 personas de fichas unificadas, que ahora ven los vínculos que se les trasladaron;
      - las listas por proyecto: suman 37 responsables por legajo que la copia no tenía y 12 personas con vínculo que la copia no listaba, y dejan 14 entradas que sólo estaban en la copia.
    - El conteo por rol dio los mismos nombres y cantidades.
  - **Últimas lecturas de `users.projectIds` y `users.metadata.projects`.**
    - **Qué pasó.** Leen los vínculos:
      - las respuestas del alta, la edición, las dos confirmaciones bancarias y la aprobación de una solicitud (`fichaConProyectos`);
      - la lista y la ficha de RR. HH.;
      - el chequeo que impide borrar un registro por link de alguien que está en un proyecto.
    - **El diagnóstico de contratos desalineados.** Ya no busca por la copia a la persona de un vínculo sin `userId`. La migración de D1 les puso el `userId` que indicaba la copia (en la copia de trabajo no queda ninguno sin él) y el modelo lo exige. Por eso esa migración tiene que correr antes de desplegar este código.
    - **Comparación.**
      - RR. HH.: 56 de 58 respuestas son idénticas. Las otras 2 son de personas cuya relación cambia a propósito.
      - Ediciones: 20 de 20 idénticas.
      - Respuesta de la aprobación, armada con la copia y con los vínculos: 287 de 289 fichas idénticas y 2 que solo difieren en el orden.
      - Selector de personas y diagnóstico de los 53 proyectos: todo idéntico.
    - **Lo que queda en esas dos copias son escrituras.** Lo único que todavía se lee son los `projectIds` en la raíz de una solicitud, que son datos de la solicitud y no una copia de vínculos: ninguna de las 20 solicitudes los tiene, y van con D5. (Quedaban cuatro lectores más de `users.projectIds`, que pasaron después: ver «Escritores de las tres copias».)
  - **Lectores de `projects.assignedUsers` (11/12/2026).**
    - **Qué pasó.** El detalle de un proyecto, poblado o con `?team=ids`, y el listado arman `assignedUsers` con las personas relacionadas (`personasRelacionadasPorProyecto`): las de los vínculos, quienes coordinan el proyecto y quien lo tiene a cargo. Son las mismas que lista `/users?projectId`. Los datos de cada persona se siguen leyendo de la ficha, con los mismos campos.
    - **Editar y borrar.** Hace falta un vínculo o coordinar el proyecto (`proyectosEditables`). Tenerlo a cargo sólo da lectura, como ya decía el código y como pide la §9.1. Antes alcanzaba con figurar en la copia.
    - **El chequeo del middleware.** Nadie llamaba a `canViewDocument`, así que se retiró.
    - **Responsables dentro del tenant.** `proyectosRelacionados` y `personasRelacionadas` cruzaban el legajo de FRAME sin mirar el tenant. Ahora la persona y el proyecto tienen que ser del mismo tenant. En la copia hay un solo tenant con datos, así que ningún resultado cambia.
    - **Comparación.** Se compararon el código anterior y el nuevo con ocho cuentas: un administrador y siete de otros roles, con y sin vínculos, coordinación o proyectos a cargo. Se pidieron el listado completo, el selector, el conteo y el detalle de los 53 proyectos en los dos modos, 872 pares de respuestas en total. Los códigos de estado coincidieron en todos. Fuera del equipo, las respuestas fueron idénticas, y las personas que figuran en los dos equipos vienen con los mismos datos. En el equipo de los 53 proyectos:
      - salen 304 IDs de fichas que ya no existen, que sólo aparecían con `?team=ids` y abultaban el contador del detalle;
      - salen dos personas sin vínculo, coordinación ni responsabilidad en ese proyecto: una ficha sin cuenta que tiene vínculo en otro proyecto y una cuenta Admin, que sigue viendo todo por su rol;
      - entran 36 responsables por legajo que la copia no tenía.
    - **Edición y borrado.** Se probaron en proyectos temporales del clon, con los dos códigos:

      | La cuenta… | Antes | Ahora |
      |---|---|---|
      | tiene un vínculo o coordina el proyecto | ve, edita y borra | igual |
      | sólo figura en la copia | no lo ve, pero lo edita y lo borra | no lo ve, ni lo edita ni lo borra |
      | lo tiene a cargo y no figura en la copia | sólo lo ve | igual |
      | lo tiene a cargo y figura en la copia | ve, edita y borra | sólo lo ve |

      En las 113 cuentas activas que no administran, el conjunto de proyectos editables es el mismo en 112. La otra cuenta tiene 16 proyectos a cargo y podía editar uno: el que la tenía en la copia porque la eligieron responsable en el formulario. Si se decide que el responsable también edite, alcanza con sumar los proyectos a cargo en `proyectosEditables`.
    - **Tiempos.** En el proyecto con más vínculos (1.281), la mediana del detalle pasó de 288 a 333 ms, la de `?team=ids` de 78 a 104 ms y la del listado de 74 a 117 ms.
  - **Escritores de las tres copias (11/12/2026).**
    - **Cuatro lectores que faltaban.** Las dos etapas anteriores dieron por terminadas las lecturas de `users.projectIds`, pero quedaban cuatro:
      - los filtros de Gestionar Equipo (vigencia, tipo y estado de contrato, área y turno, reemplazo);
      - el conteo de personas por área y turno;
      - la lista de personas por área y turno;
      - el equipo contra el que el plan de una plantilla valida a la persona reemplazada.

      Ahora usan las personas relacionadas (`personasRelacionadas`), igual que la lista del equipo.
    - **Escritores retirados.** Estas operaciones ya no escriben `projects.assignedUsers`, `users.projectIds` ni `users.metadata.projects`:
      - el alta, la edición y la baja de proyectos;
      - asignar un miembro o editar su contrato (`assign-member`) y quitarlo del equipo;
      - el alta y la edición de personas;
      - el borrado de una solicitud y la aprobación vieja de solicitudes (`approve-solicitud`);
      - borrar un registro por link;
      - la anulación del último contrato (`eliminarVinculo`);
      - la importación de FRAME y el script `contratosDesdeArca`.

      El alta y la edición de personas dejan de aceptar `projectIds`, y la edición de proyectos deja de aceptar `assignedUsers`: ningún cliente los mandaba. La edición de una persona conserva lo que su ficha ya tenía en `metadata.projects`, para no perder datos antes del `$unset`.
    - **Retirados del todo.**
      - `POST /projects/:id/cleanup-team` sólo limpiaba la copia.
      - `scripts/cleanupOrphanedUserProjects.ts` borraba cada vínculo cuya persona no figurara en `assignedUsers`. Con la copia sin mantener, borraría vínculos con contratos.
      - El diagnóstico de miembros de FRAME deja de informar `NO_EN_ASSIGNEDUSERS`. La falta de vínculo ya la informaba como `VINCULO_FALTANTE`.
    - **Comparación.** Se ejecutaron las mismas operaciones con el código anterior y con el nuevo, cada uno sobre su propio clon de la copia.
      - **Lecturas (225 pares).**
        - Conteo por área y turno: las mismas personas en los 53 proyectos.
        - Lista por área y turno y filtros del equipo: entran los 37 responsables por legajo y salen 17 personas que estaban sólo en la copia, sin vínculo, coordinación ni responsabilidad. Es la diferencia que ya tenía la lista del equipo. Como el filtro trata como vigente a quien no tiene contrato en el proyecto, ahora la lista y sus filtros coinciden.
        - Las 13 vistas previas de plantillas dieron la misma respuesta: 6 con plan y 7 que no encuentran el equipo, en los dos códigos.
      - **Escrituras (10 operaciones).** Se probaron:
        - el alta de un proyecto, el cambio de su responsable y su baja;
        - la edición de un contrato;
        - quitar a alguien del equipo;
        - anular el único contrato de un vínculo;
        - el alta de una persona, su edición con `projectIds` y su baja;
        - la aprobación vieja de una solicitud.

        Los códigos de respuesta coincidieron. Fuera de las copias, los documentos tocados quedaron iguales, salvo IDs generados y marcas de tiempo. El código anterior escribió las copias de 4 fichas y 4 proyectos. El nuevo no cambió ninguna copia en toda la base.
      - **Sin probar.** La importación de FRAME, que necesita la API externa.
    - **Qué queda.**
      - Las copias quedan congeladas con lo que tenían. Se retiran en la etapa 6 con [`retirar-copias.mts`](../herramientas-bd/retirar-copias.mts) (§9.5): `projects.assignedUsers` y su índice se borran, y `users.projectIds` y `users.metadata.projects` se van con `users`. Los modelos ya no declaran `Project.assignedUsers` (17/12/2026).
      - Los scripts de medición (`medir*`, `test_*` y `debug_user`) todavía leen las copias para comparar tiempos de versiones viejas. Quedan como registro.
      - `projects.teamConfig` sigue siendo la configuración del equipo, no la membresía.
      - El acceso a clientes es otra relación (D2): pasó a `usuarios_clientes` (ver «Acceso a clientes» más abajo).
- **Responsable del proyecto como cuenta (11/12/2026, D8).**
  - **El campo.** `projects.responsableUsuarioId` apunta a la cuenta del responsable, con un índice `{tenantId, responsableUsuarioId}`. El [migrador](../herramientas-bd/migrar-responsables.mts) lo carga a partir del legajo de FRAME: la persona del tenant con ese legajo, si hay una sola, y su cuenta. En la copia resolvió los 53 proyectos sin casos pendientes ni discrepancias. Cada legajo dio una ficha, una persona y una cuenta activa con el mismo `_id`. La reejecución no cambió nada. Tiene que correr antes de desplegar este código, que ya no busca al responsable por el legajo.
  - **Lectores.** Leen la cuenta:
    - el alcance de un responsable (`alcanceDeResponsable`), que usan clientes, contratos por vencer, calificaciones, novedades, el plan de vacaciones, el contrato de un miembro y los registros por link;
    - el alcance y las personas relacionadas de `services/vinculos.ts`;
    - el nombre del responsable en el listado y el detalle de proyectos;
    - «Mis áreas y turnos»;
    - los avisos de novedades;
    - la cadena de aprobación de vacaciones.
  - **Escritores.** El formulario elige la cuenta (`responsableUsuarioId`); los pedidos que todavía mandan el legajo se resuelven a la cuenta ([`services/responsables.ts`](../server/src/services/responsables.ts)). El proyecto conserva el legajo en `metadata.responsableId` sólo si la persona lo tiene. **Coordinar exige una cuenta previa (decidido el 17/12/2026):** si la persona elegida no tiene cuenta, el alta o la edición se rechazan y el acceso se habilita a propósito desde Usuarios. Vale para el responsable del proyecto y para los supervisores de área y turno nuevos; las asignaciones de supervisión anteriores se pueden conservar o quitar aunque ya no tengan cuenta. Antes se habilitaba solo, con la regla de las invitaciones. La importación de FRAME aplica la misma regla (*17/12/2026*): traduce el legajo a la cuenta y, si la persona no tiene cuenta o no está en el padrón, no crea el proyecto. Lo anota en `proyectosPendientes` del historial de la importación, que la pantalla de importación muestra con el aviso de habilitar el acceso, y lo reintenta en la próxima corrida. No crea cuentas. Probado con FRAME simulado ([`test/importacion-frame-local.test.ts`](../server/test/importacion-frame-local.test.ts)); contra la API real no se probó.
  - **Comparación.** Se compararon el código anterior y el nuevo, cada uno sobre su clon, con un administrador, dos responsables y cuatro cuentas de otros roles. Las rutas pedidas fueron proyectos (listado, selector, conteo, detalle de los 53), clientes, «Mis áreas y turnos», contratos por vencer, el plan de vacaciones, registros por link, partes, calificaciones, el contrato de un miembro y el equipo de los 53 proyectos. Las 818 respuestas fueron idénticas, sin contar el campo nuevo. La cadena de aprobación dio lo mismo para las 1.773 personas con vínculo, y los avisos encontraron al mismo responsable en los 53 proyectos. Las altas y el cambio de responsable dieron los mismos códigos. Con el código nuevo, el proyecto guarda la cuenta, y a la persona elegida sin cuenta se le habilitó el acceso. Un legajo inexistente se rechaza igual que antes.
  - **Qué queda.** El selector del formulario ya elige una cuenta y la web y el móvil reconocen al coordinador por `responsableUsuarioId` (el legajo sólo decide en proyectos sin cuenta resuelta). La importación de FRAME ya crea los proyectos con la cuenta. Falta hacer obligatorio `responsableUsuarioId` en el modelo, después de que `migrar-responsables.mts` confirme en producción que ningún proyecto queda sin resolver (en la copia, los 53 están resueltos); hasta entonces se puede editar un proyecto viejo sin responsable. `metadata.responsableId` queda como dato auxiliar de FRAME: la importación lo usa para encontrar la cuenta.
- **Acceso a clientes en `usuarios_clientes` (11/12/2026, D2).**
  - **Lo que había.** Tres listas que no se cruzaban.
    - `clients.assignedUsers` filtraba las pantallas de clientes para quien no administra: listar, abrir, modificar y borrar.
    - `clients.usuarios` guardaba el permiso `ver` o `editar` de las cuentas de cliente, pero ninguna ruta lo leía.
    - Los `clientIds` de la cuenta decidían el ingreso por cliente.

    En la copia había 3 asignaciones, las tres de cuentas Admin en `assignedUsers`. No había `clients.usuarios`, ni `clientIds`, ni rol de cliente.
  - **La colección.** `usuarios_clientes` guarda `{tenantId, usuarioId, clientId, permiso}`, con un índice único por tenant, cuenta y cliente ([modelo](../server/src/models/UsuarioCliente.ts), [servicio](../server/src/services/accesoClientes.ts)).
    - Consultar un cliente pide un acceso `ver` o `editar`, o tener a cargo uno de sus proyectos.
    - Modificarlo pide `editar`.
    - Borrarlo queda para Admin y Superadmin.
    - Una cuenta de cliente entra por cualquiera de sus clientes.
  - **El migrador.** [`migrar-accesos-clientes.mts`](../herramientas-bd/migrar-accesos-clientes.mts) aplica la regla de la §9.1: el permiso explícito de `clients.usuarios` prevalece, `assignedUsers` da `editar` y los `clientIds` dan `ver`. Informa por tenant los accesos otorgados, perdidos y conservados para consultar, editar y borrar, y el ingreso de las cuentas de cliente. En la copia cargó los 3 accesos `editar` de las cuentas Admin, sin cambios en el acceso efectivo. La reejecución no cambió nada. Tiene que correr antes de desplegar este código.
  - **Escritores.** Dan acceso:
    - el alta de un cliente: quien lo crea, con `editar`;
    - el registro de una cuenta de cliente: su dueño, con `editar`;
    - el registro por un link con cliente: con `ver`.

    Borrar un cliente o una ficha saca sus accesos. Ya nadie escribe las listas viejas, que quedan congeladas hasta que [`retirar-copias.mts`](../herramientas-bd/retirar-copias.mts) las borre (§9.5): `clients.assignedUsers`, `clients.usuarios` y `usuarios.clientIds`, con sus índices. Los modelos ya no las declaran (17/12/2026). El alta y la edición de personas dejan de aceptar `clientIds`: el formulario sólo devolvía los que había recibido. Se retiraron `clientUsuariosService` y el middleware `requireClientScope`, que no usaba nadie.
  - **Lectores.**
    - Leen el acceso: las rutas de clientes, el login y la sesión, la búsqueda de clientes por correo, el filtro de personas por cliente y los clientes que muestran las fichas, los pedidos de RR. HH. y las vacaciones.
    - Las respuestas de clientes ya no traen `assignedUsers` ni `usuarios`. `assignedUsersResolved` lista las cuentas con acceso y su permiso.
    - El login y `/auth/me` informan clientes sólo para las cuentas de cliente. Si una cuenta interna con acceso a un cliente recibiera `clientId`, el front guardaría sus membretes en la carpeta del cliente.
  - **Comparación.** Se compararon el código anterior y el nuevo, cada uno sobre su clon. Los dos clones tenían los mismos casos agregados:
    - una cuenta Supervisor en `assignedUsers`;
    - una colaboradora en `assignedUsers` con `ver` explícito en `clients.usuarios`;
    - una cuenta de cliente con `clientIds` y `editar`.

    Con esos casos, el informe del migrador dio para consultar 1 acceso otorgado y 2 conservados. Para editar dio 1 otorgado, 1 perdido y 1 conservado. Para borrar dio 2 perdidos, y el ingreso por cliente se conservó. De 126 lecturas, 115 fueron iguales y las otras 11 son esas mismas diferencias:
    - la cuenta de cliente ve su cliente;
    - el detalle lista también a la cuenta de cliente;
    - el filtro por cliente y las fichas muestran a quien tiene acceso.

    El login de la cuenta de cliente dio lo mismo con su cliente, sin cliente y con otro cliente (403). En las escrituras:
    - la colaboradora con `ver` ya no modifica el cliente;
    - la cuenta de cliente modifica el suyo;
    - nadie que no administre borra un cliente;
    - borrar un cliente saca sus accesos.
- **Contadores de pedidos y partes (11/12/2026, §3.10).**
  - **Lo que pasaba.** El número de un pedido o de un parte se calculaba leyendo el último guardado del tenant y sumándole uno.
    - Dos altas al mismo tiempo leían el mismo último número y la segunda chocaba con el índice único.
    - El reintento del hook no servía: atrapaba el duplicado al validar, pero el choque recién se producía al guardar.
    - Además, «el último» era el mayor como texto, no como número.
  - **El cambio.** Cada serie tiene su contador en `contadores`, la colección que ya usaban los códigos de documentos («ID-000123»). El `_id` es `<serie>:<tenantId>` y el número se incrementa con `$inc` ([servicio](../server/src/services/contadores.ts), [modelo](../server/src/models/Contador.ts)). Las series son `pedidos` («ABC-ORD-000123»), `partes` («ABC-REG-000123») y `documentos`, cada una independiente por tenant. Se conservan el formato, el prefijo, los números ya asignados y los índices únicos. Un número pedido para algo que no se llegó a guardar deja un salto.
  - **Arranque.** Si un contador no existe, la aplicación lo crea con el mayor sufijo numérico de esa serie en el tenant, y nunca lo baja (`$max`). El [inicializador](../herramientas-bd/inicializar-contadores.mts) los deja listos antes del despliegue e informa números con otro formato o repetidos. En la copia no encontró ninguno: los pedidos arrancan en 12 y los partes en 1.133.
  - **Prueba de concurrencia.** Se usó el código anterior y el nuevo, cada uno sobre su clon. Primero se creó un pedido y un parte en secuencia, y después 25 pedidos y 25 partes a la vez en el tenant con datos, más 5 de cada uno en otro tenant.
    - En secuencia, los dos códigos dieron los mismos números: `DEM-ORD-000013` y `DEM-REG-001134`.
    - A la vez, el código anterior guardó 1 de 25 pedidos, 1 de 25 partes y 1 de 5 en el otro tenant. Los demás fallaron con E11000.
    - El código nuevo guardó todos, con números únicos y seguidos, y cada tenant avanzó por su cuenta.
    - Con los contadores borrados, para que el primer uso fuera simultáneo, guardó otra vez los 25 a partir del mayor número existente más uno.
    - Después, el inicializador informó todos los contadores al día.
    - Por la API se crearon 8 partes simultáneos, todos con 201 y números seguidos.
    - El correlativo de documentos siguió desde 2.542 sin repetidos.
  - **Qué queda.** La propuesta sugiere evaluar el mismo mecanismo para `paises_residencia`, `categorias.legacyId`, `dropbox_sign_envios.orden` y la secuencia de `VacationConfig`.
- **Partes de novedades en `partes_novedades` (11/12/2026, §3.9).**
  - **El cambio.** La colección `requests` pasó a llamarse `partes_novedades`, y el modelo `Request` pasó a ser `ParteNovedades` ([modelo](../server/src/models/ParteNovedades.ts)). Se cambiaron los cinco archivos que lo usan y el script `limpiarAlcancePuesto`. Las rutas de la API (`/activity-reports`) y los campos de cada parte no cambian.
  - **El migrador.** [`migrar-partes-novedades.mts`](../herramientas-bd/migrar-partes-novedades.mts) usa `renameCollection`, que conserva cada parte con su `_id`, su autor, su asistencia y sus reemplazos, y también los índices, sin sumar colecciones al cluster. En la copia renombró los 1.132 partes con sus índices, y la reejecución no cambió nada. Hay que pausar la aplicación durante el renombre. Si el código anterior vuelve a crear `requests` con partes nuevos, el script los mueve con sus `_id` y borra `requests` sólo si todo quedó copiado e igual. Se probó en una base sintética:
    - sin conflictos, movió los dos partes que faltaban y borró `requests`;
    - con un parte de mismo `_id` y distinto contenido, movió el resto, conservó `requests` y terminó con error.
  - **Las referencias.** El migrador informa si resuelven, como insumo para la segunda parte de la §3.9:
    - los autores de los 1.132 partes son cuentas;
    - de 12.914 renglones de asistencia, 3 apuntan a personas que no existen;
    - los 1.209 reemplazos resuelven en `personas`.
  - **Comparación.** Se compararon el código anterior y el nuevo, cada uno sobre su clon, con un administrador, tres coordinadores y una colaboradora. Las rutas pedidas fueron el listado (todos, los propios, el equipo), el cumplimiento, las asistencias, los filtros de personas, los feriados y 40 partes por cuenta, 240 respuestas en total.
    - Fueron iguales todas salvo la hora en que se armó el informe de cumplimiento y el orden de dos listas del filtro de personas. Ese orden ya cambiaba entre dos pedidos al código anterior, y como conjunto las listas son iguales.
    - El consolidado de tres períodos, de hasta 1,6 MB, salió idéntico.
    - El alta, la edición y la baja de un parte dieron los mismos códigos y el mismo número (`DEM-REG-001134`).
    - Con el código nuevo no se volvió a crear `requests`.
  - **Qué queda de la §3.9.** Renombrar los campos: `userId` → `creadoPorUsuarioId` y, en la asistencia, `employeeId` → `personaId` y `replacementId` → `reemplazoPersonaId`. Es un cambio de la API, porque la app móvil usa esos nombres unas 80 veces en la vista de partes. Conviene hacerlo con una capa que traduzca los nombres en las respuestas, o dejar los nombres de la API como están y cambiar sólo los guardados.
- **Catálogo de tipos de contrato en `tipos_contratos` (11/12/2026, D3, §9.2 punto 5).**
  - **El cambio.** El catálogo pasó de la colección `contratos` a `tipos_contratos`, y el modelo de `Contrato` a `TipoContrato` ([modelo](../server/src/models/TipoContrato.ts)). Así quedan libres el nombre `contratos` y el modelo `Contrato` para los contratos de las personas.
    - Se actualizaron los 28 archivos que lo usaban y las `ref` de seis esquemas.
    - La ruta de nomenclaturas y cinco scripts nombraban la colección como texto y también se actualizaron. El script que restaura tipos desde un respaldo de septiembre sigue leyendo el archivo `contratos.json` de ese respaldo, pero escribe en `tipos_contratos`.
    - La API (`/contratos`) no cambia.
  - **El migrador.** [`migrar-tipos-contratos.mts`](../herramientas-bd/migrar-tipos-contratos.mts) comparte con el de partes el módulo [`renombrar-coleccion.mts`](../herramientas-bd/renombrar-coleccion.mts): renombra con los mismos `_id` e índices y, si el código anterior vuelve a crear `contratos`, mueve lo que haya. En la copia renombró los 19 tipos, 11 de ellos activos. Las referencias guardan el `_id` y resuelven igual antes y después:
    - de 2.276 en `users_&_projects.contracts.contrato_id`, resuelven 2.269 y 7 apuntan a tipos que no existen (previo);
    - las 37 de `contratos-frame` resuelven todas;
    - la de `plantillas_equipo` también.

    La rama que mueve se probó en una base sintética.
  - **Comparación.** Se compararon el código anterior y el nuevo, cada uno sobre su clon. Las rutas pedidas fueron el catálogo, las plantillas FRAME, la configuración y los tipos de vacaciones, nomenclaturas, formas de pago, `info`, contratos por vencer, el equipo de un proyecto, 30 fichas con contratos, la planilla de jornaleros y 13 vistas previas de plantillas de equipo. Las 56 respuestas fueron idénticas. El alta, la edición y la baja de un tipo dieron los mismos códigos, y el código nuevo no volvió a crear `contratos`. En `test:plantillas` siguen fallando 10 pruebas, que ya fallaban antes de las etapas de hoy. Ninguna es nueva.
  - **A tener en cuenta.** Los respaldos anteriores a este cambio guardan el catálogo como `contratos`. Cuando exista la colección nueva de contratos de personas, restaurar uno de esos respaldos sobre la base nueva necesita traducir ese nombre.
  - **Qué sigue de la etapa 5.** Extraer los contratos de `users_&_projects.contracts[]` a la colección `contratos`, con su identidad (`contratoKey`) y sus referencias conciliadas (§9.2, puntos 1 a 3).
- **Diagnóstico de los contratos embebidos (11/12/2026, D3, §8.2 y §9.2 puntos 1 a 3).** [`diagnosticar-contratos.mts`](../herramientas-bd/diagnosticar-contratos.mts) sólo lee. Sobre la copia tarda un segundo. El detalle caso por caso (918 líneas, con IDs) quedó en `privado/`, fuera de Git.
  - **Las claves están bien.** Hay 9.730 contratos en 2.190 vínculos, 23 de ellos lápidas. Todos tienen `contratoKey` de tipo ObjectId, sin repetidas dentro de un vínculo ni entre vínculos. Se puede usar como `_id` de la colección `contratos`.
  - **Anulados.** Hay 33 contratos archivados en `contratos_anulados`:
    - 23 tienen su lápida en el vínculo. Es el mismo contrato y se cuenta una vez, con el contenido del archivo.
    - Los otros 10 son de vínculos que se borraron al anular el último contrato. En 9 no hay otro vínculo de la misma persona y proyecto, así que se puede recuperar el vínculo con su `_id` (§9.2 punto 2).
    - Al décimo le falta la persona: es un huérfano anulado a propósito y queda archivado sin vínculo (ver «Los vínculos ya borrados»).
  - **El tipo de contrato.** 7.431 contratos (los importados de FRAME) no tienen `contrato_id` del catálogo, sólo el número de tipo de FRAME (`tipo_contrato_id`) y el nombre. Ese número no identifica un tipo: el 7 se usa para «Eventual Talento» y para «Eventual Talento Surrender Nudity rider», y el 5 para dos tipos «Eventual». El nombre sí:
    - en 7.193 coincide con un tipo del catálogo;
    - los otros 238 contratos usan 8 nombres que no están: variantes de «Eventual … Reelshort», «Eventual Talento» y un «Plazo fijo 5x10 2030 SRL + Release JSA FZERO».
    - Antes de extraer hay que decidir a qué tipo va cada uno (existe `scripts/unificarTiposDeContrato.ts`).
    - Además, 7 contratos apuntan a un tipo que ya no existe.
  - **Las fechas.**
    - 2.305 altas y 2.263 bajas están como «AAAA-MM-DD».
    - 7.402 altas y 7.369 bajas están como texto ISO a medianoche UTC (`T00:00:00.000Z`), y ninguna fecha de contrato tiene otra hora.
    - La app toma el día de los primeros diez caracteres. Leídas en hora de Argentina, esas 14.771 fechas caerían el día anterior. La extracción tiene que guardar el día con la misma regla de la app (`fechaISO`).
    - Hay 2 contratos con la baja anterior al alta.
  - **Personas.** 11 vínculos son de fichas que quedaron fuera de `personas` (las 37 excepciones de la §9.5) y 1 de alguien que no existe. Esas fichas se conservan en `fichas_historicas` (§9.5, decisión 3). Desde el 17/12/2026 quedan 5: los 6 de las tres personas con pasaporte pasaron al padrón (§9.5, decisión 2).
  - **Solicitudes.** Una solicitud figura en dos contratos del mismo vínculo, el caso ya conocido.
  - **Las referencias.** Se revisaron doce fuentes. Las que guardan la clave resuelven al contrato de su vínculo, o a su lápida o a un anulado archivado:
    - constancias de ARCA, 1.991;
    - verificaciones de ARCA, 17;
    - auditoría de contratos, 14.383, de las que 36 van a lápidas y 23 a anulados de vínculos borrados;
    - calificaciones, 31 de 33;
    - recibos, 317 de 330;
    - lotes de recibos, 317 de 330 (12 sólo tienen la posición y 1 no tiene vínculo; el primer conteo daba 215 por un filtro mal armado sobre el array).

    Las que no tienen clave se resuelven con evidencia:

    | Fuente | Sin clave | Fechas y posición coinciden | Las fechas señalan otra posición | Varias con esas fechas | Sólo posición | Sin vínculo |
    |---|---|---|---|---|---|---|
    | `documentos_generados` (no guarda clave) | 2.527 | 2.294 | 105 | 96 que la posición desempata, 3 ambiguas | 20 sin fechas que coincidan | 9 |
    | `arca_altas_logs.contratos` | 455 | — | — | — | 450, más 5 en una lápida | — |
    | `renovaciones_contrato` | 15 | 5 | 8 | 2 ambiguas | — | — |
    | Solicitudes de renovación | 13 | 11 | — | 2 ambiguas | — | — |
    | `recibos_sueldo_enviados` | 13 | — | — | — | 12 | 1 |
    | `calificaciones` | 2 | — | — | 2 ambiguas (las de B10) | — | — |

    Cuando las fechas señalan otra posición, la posición se corrió al borrarse un contrato (antes de las lápidas). La regla para la extracción es la de la §9.2: si las fechas dan un solo contrato, manda la fecha; si hay varios con esas fechas, desempata la posición; lo ambiguo se conserva con su evidencia para revisarlo.

    Los 5 registros de ARCA que caen en una lápida son corridas del 12 al 15 de octubre, anteriores a las lápidas, y hay que verificarlos. Las solicitudes de renovación figuran igual en `users` y en `solicitudes`, porque la segunda se cargó desde la primera.
  - **Qué falta decidir antes de extraer.** *Decidido el 11/12/2026*: lo viejo queda como excepción histórica (ver «Criterio para lo viejo de los contratos»).
- **Propuesta de tipo para los contratos sin tipo del catálogo (11/12/2026, D3).** [`proponer-tipos-contratos.mts`](../herramientas-bd/proponer-tipos-contratos.mts) sólo lee. La propuesta contrato por contrato quedó en `privado/`, para que la extracción tome de ahí las resoluciones aprobadas (§9.4).
  - **De dónde sale.** El nombre de un contrato de FRAME es la mejor pista, pero no alcanza solo:
    - FRAME tenía tipos genéricos: 5 «Eventual», 7 «Eventual Talento» y 8 «Eventual Musico».
    - El catálogo los partió por producción (Crew, Talento y Músico de Surrender, My secret y STMP-MSLIHB). Todos esos tipos están inactivos.
    - La producción la dice el proyecto.

    Por eso se agrupa por nombre y proyecto, y se aplican estas reglas en orden: nombre exacto, nombre sin el sufijo « - Reelshort», el único tipo de la misma familia que usan los demás contratos del proyecto, y el único tipo de la familia en el catálogo.

  | Contratos | Nombre | Proyecto | Propuesta | Confianza |
  |---|---|---|---|---|
  | 13 | Eventual Crew My secret - Reelshort | REELSHORT MYSECRETLOVER | Eventual Crew My secret | alta |
  | 4 | Eventual Crew Surrender - Reelshort | REELSHORT SURRENDER | Eventual Crew Surrender | alta |
  | 42 | Eventual Crew Reelshort | REELSHORT 2H 2026 | Eventual Crew Reelshort - STMP - MSLIHB (el único tipo Crew del proyecto) | media |
  | 2 | Eventual Crew Reelshort | REELSHORT SURRENDER | Eventual Crew Surrender | media |
  | 1 | Eventual Crew Reelshort | REELSHORT MYSECRETLOVER | Eventual Crew My secret | media |
  | 1 | Eventual Musico - STMP - MSLIHB - Reelshort | REELSHORT 2H 2026 | Eventual Musico Reelshort (el único tipo Músico) | media |
  | 63 | Eventual Talento (FRAME 7) | REEL SHORT CDDUJDF (2025) | a decidir | — |
  | 53 | Eventual Reelshort (FRAME 5) | REEL SHORT CDDUJDF (2025) | a decidir | — |
  | 1 | Eventual talento Reelshort (FRAME 8, «Eventual Musico») | REEL SHORT CDDUJDF (2025) | a decidir | — |
  | 58 | Plazo fijo 5x10 2030 SRL + Release JSA FZERO (FRAME 16) | TELECOM JSA PROD POST | a decidir | — |
  | 7 | Servicios Jornada (tipo borrado) | LN+ (octubre de 2026) | a decidir | — |

  - **Lo que hay que decidir.**
    1. **Las 63 asignaciones de confianza alta y media.** *Aprobadas el 11/12/2026 y aplicadas en la copia* (ver más abajo).
    2. **El resto (175 contratos y los 7 de «Servicios Jornada»).** *Decidido el 11/12/2026*: no se corrigen. Son excepciones históricas (ver «Criterio para lo viejo de los contratos»).
  - **Contratos duplicados.** Fuera del tipo, el cruce encontró 534 pares de contratos vivos del mismo vínculo con las mismas fechas de alta y de baja, en 245 vínculos:
    - 162 pares son de tipos distintos, como un plazo fijo y un servicio en el mismo período, y pueden ser legítimos;
    - 372 son del mismo tipo: en 244 coinciden sueldo, área, turno, horario, rol, empresa y estado, y casi seguro son duplicados (199 son «Plazo fijo 6x6» en LN+); los otros 128 difieren sobre todo en el horario y pueden ser dos turnos del mismo día.

    *Decidido el 11/12/2026*: no se anulan. La extracción conserva los dos de cada par, cada uno con su clave.
- **Tipos aprobados aplicados en la copia (11/12/2026, D3).** Las 63 asignaciones están en [`resoluciones/tipos-contratos.json`](../herramientas-bd/resoluciones/tipos-contratos.json): seis reglas de nombre exacto y proyecto hacia un tipo del catálogo, sin datos personales. Las aplica [`aplicar-tipos-contratos.mts`](../herramientas-bd/aplicar-tipos-contratos.mts).
  - **Qué escribe.** Sólo `contrato_id`, en contratos vivos sin tipo. `nombre_contrato` conserva el texto que se cargó: la extracción toma el tipo del `_id`. No toca lápidas, y si un contrato con ese nombre ya tiene otro tipo, lo informa como conflicto.
  - **Respaldo y auditoría.** Antes de escribir guarda un respaldo fuera de Git, que es lo que usa `--deshacer`, y deja una entrada en `auditoria_contratos` por contrato, con origen `script`.
  - **Qué cambia en la app.** La app ya resolvía 59 de esos contratos por nombre al mismo tipo. Los otros 4 cambian:
    - 3 «Eventual Crew Reelshort» de los proyectos Surrender y My secret, que la app tomaba como de STMP-MSLIHB, pasan al tipo de su producción. Los tres tipos Crew tienen la misma configuración.
    - Un contrato de músico que no tenía tipo pasa a «Eventual Musico Reelshort». Una regla general de vacaciones dice que ese tipo no genera vacaciones.
  - **Prueba en un clon de la copia.**
    - La simulación dio 63 contratos a aplicar, sin conflictos. La aplicación escribió 63 y la verificación dio bien. Repetirla no escribió nada.
    - Después de aplicar, la función de la app (`tipoDelCatalogo`) resolvió los 63 al tipo aprobado.
    - Los saldos de vacaciones de 2026 y 2027 de las 54 personas afectadas, pedidos a la app antes y después, fueron idénticos.
    - `--deshacer` revirtió los 63 y dejó `users_&_projects` con el mismo hash que al principio. La auditoría sumó 63 entradas al aplicar y 63 al deshacer.
  - **Dónde quedó aplicado.** En `weprodu_propuesta_20261210` y en el clon de ensayo, con los respaldos en `privado/`. Para la base vigente, el dueño corre la misma herramienta con el mismo archivo de resoluciones: las reglas van por nombre y proyecto, así que alcanzan también a contratos que se carguen después con esos nombres.
- **Criterio para lo viejo de los contratos (decidido el 11/12/2026).** Es el mismo de los CUIT mal cargados: lo que ya está mal de antes no se corrige a mano. Queda como excepción histórica, con la regla más simple que mantenga las referencias resolviendo, y la extracción informa cuántos casos hay. Para la extracción:
  - **Tipo.** `tipoContratoId` es el tipo que la app ya resuelve hoy (`tipoDelCatalogo`: `contrato_id`, después el nombre y después la plantilla), o `null` si no resuelve ninguno. Quedan sin tipo:
    - los 117 contratos de la producción de 2025;
    - los 58 «Plazo fijo 5x10»;
    - los «Servicios Jornada» que no resuelvan por nombre. Su `contrato_id` apunta a un tipo borrado y no se lleva.

    `nombre_contrato` se conserva como texto en todos.
  - **Duplicados.** Los 534 pares con las mismas fechas se extraen los dos, cada uno con su clave. No se anula nada.
  - **Referencias sin clave.** Si las fechas dan un solo contrato, se usa ése. Si no, se usa la posición. Las 9 ambiguas quedan con la referencia vieja (vínculo y posición) y sin `contratoId`.
  - **Fichas sin persona.** Los contratos de esos 12 vínculos conservan el `userId` de la ficha. Resuelven cuando se decida dónde se archivan esas fichas con su `_id` (§9.5).
  - **Vínculos borrados.** La extracción recupera los 9 que se pueden recuperar con su `_id`. El que no tiene persona ni proyecto queda sólo en `contratos_anulados`.
  - **Lo demás.** Los 2 contratos con la baja anterior al alta y los 5 registros de ARCA que caen en una lápida quedan como están.
- **Extracción de los contratos a `contratos` (11/12/2026, D3).** [`extraer-contratos.mts`](../herramientas-bd/extraer-contratos.mts) arma la colección a partir de `users_&_projects.contracts[]` y `contratos_anulados`. No toca ninguna de las dos.
  - **El documento.**
    - `_id` es la `contratoKey`.
    - `tenantId` sale del proyecto y `userProjectId` es el vínculo. La persona y el proyecto se obtienen por el vínculo, como dice la §3.2.
    - `posicion` es el lugar que tenía en el array, para las referencias viejas por posición mientras existan.
    - El resto del contrato se copia tal cual, con estos cambios:
      - las fechas de alta y de baja quedan como «AAAA-MM-DD» con la regla de la app, y la baja vacía como `null`;
      - `tipoContratoId` es el tipo que la app ya resuelve, o `null` según el criterio para lo viejo.
    - Un anulado se guarda con el contrato entero de su archivo, no con la lápida, más `estadoContrato: "ANULADO"` y `anulacion` (cuándo, quién, motivo y origen).
    - Si al anularlo se borró el vínculo, el contrato conserva su `userProjectId` y lleva `vinculoEliminado: true`.
  - **El resultado en la copia.**
    - Son 9.740 documentos: 9.707 contratos vivos, 23 anulados con lápida y 10 anulados de vínculos borrados. Ocupan 15 MB y el documento más grande pesa 5,5 KB.
    - Todas las altas quedaron como «AAAA-MM-DD» y 102 bajas en `null`.
    - Quedaron sin tipo los 175 de las excepciones históricas. Los 7 «Servicios Jornada» resolvieron a «Servicios», que es lo que la app ya muestra.
    - Las referencias por clave de las demás colecciones encuentran todas su contrato en `contratos`: auditoría 14.446, constancias de ARCA 1.991, registros de corridas de ARCA 677, recibos 317, lotes de recibos 317, calificaciones 31, renovaciones 17 y verificaciones de ARCA 17.
    - Cada vínculo nombrado existe, salvo los 10 marcados como borrados.
    - `users_&_projects` y `contratos_anulados` quedaron con el mismo hash.
    - La reejecución dio 9.740 sin cambios. En la copia tarda unos 4 segundos.
  - **Cómo se usa.** Mientras la app siga leyendo el array, el array es la fuente. El migrador se puede volver a correr y sincroniza: agrega lo nuevo, reemplaza lo que cambió y saca lo que ya no está. Crea índices por vínculo y posición, por tipo, por fecha de baja y por solicitud. Está aplicado en `weprodu_propuesta_20261210`.
  - **Qué sigue.** Pasar el código del array a la colección. Hoy leen o escriben el array 146 archivos del servidor (501 líneas, 22 escrituras directas) y 20 del frontend, que reciben los contratos en las respuestas. El orden es el de D1 y D8:
    1. `contratos` al día mientras la app escribe el array (hecho, ver abajo);
    2. los lectores, de a grupos, comparando contra el código anterior (hechas «el contrato que rige», vacaciones, novedades y pedidos, las respuestas que mandan contratos al frontend, las lecturas de proyectos, las de ARCA y recibos, y las de usuarios y las sueltas; ver abajo);
    3. los escritores, con un servicio único de escritura (D4) (hechos: los cambios por posición de proyectos, el asistente de contratos, la anulación, la firma digital y las constancias, ARCA, las transiciones de estado y Dropbox, y los renombres y la importación de FRAME: ya no queda código de la app que escriba contratos por fuera, y los scripts que se siguen usando tampoco (las migraciones ya aplicadas se retiran con el array); ver abajo);
    4. la recuperación de los vínculos borrados como vínculos inactivos (hecho: ver abajo);
    5. dejar de escribir el array (hecho el 16/12/2026, ver el cierre de D3 abajo).

    El array se retira recién cuando nadie lo lea.
- **`contratos` al día durante la transición (11/12/2026, D3).** Mientras la app siga escribiendo el array, cada escritura se refleja en `contratos`, como se hizo con `personas`.
  - **Una sola transformación.** La lógica que arma cada documento pasó a [`compartido/contratoComoDocumento.ts`](../server/src/compartido/contratoComoDocumento.ts). La usan el migrador y la app, así que producen el mismo documento. El migrador refactorizado dio los 9.740 documentos de la copia sin cambios.
  - **La sincronización.** [`services/contratosAlDia.ts`](../server/src/services/contratosAlDia.ts) trabaja por vínculo: arma los documentos que el vínculo tiene que tener (su array y sus anulados archivados), escribe sólo la diferencia y saca lo que sobra. Eso cubre también el vínculo que se borra al anular su último contrato. Dentro de una transacción escribe en la misma sesión. Si falla, avisa en el log y no rompe la operación; el migrador reconcilia lo que se escape. No hace nada mientras no exista la colección `contratos` de personas, así que el código se puede desplegar antes de la extracción sin armar una colección a medias.
  - **Dónde se dispara.**
    - En `UserProject`, en los mismos puntos que la auditoría de contratos: guardar, crear, actualizar por consulta y borrar. También el borrado de un documento suelto (`eliminarVinculo`), que la auditoría no ve.
    - En `ContratoAnulado`, al archivar un anulado o deshacerlo.
    - En `escribirContratosAuditado`, el camino obligado de los scripts que escriben con el driver.

    Las actualizaciones que no tocan los contratos ni el proyecto del vínculo no disparan nada. Un cambio en el catálogo de tipos o en una plantilla puede cambiar `tipoContratoId` sin pasar por acá: lo corrige el migrador.
  - **Prueba en un clon de la copia con `contratos` extraída.** Con el backend nuevo se hicieron:
    - la edición de un contrato;
    - dos anulaciones, una con lápida y otra del último contrato, que borra el vínculo;
    - quitar a alguien del equipo;
    - la aprobación vieja de una solicitud;
    - un `updateMany` con `arrayFilters` sobre los 1.281 vínculos de un proyecto, que cambió 124 contratos;
    - un `findOneAndUpdate`;
    - una escritura cruda con `escribirContratosAuditado`.

    Después, la simulación del migrador encontró los 9.738 documentos sin diferencias. La auditoría siguió registrando y el log no mostró fallas de sincronización. Sincronizar un vínculo tarda unos 30 ms y los 1.281 del proyecto más grande unos 200 ms.
  - **Pruebas existentes.** `test:auditoria-contratos`, `test:contrato-solicitud` y `test:identidad-contrato` pasan. En `test:anulacion-contrato` falla una prueba, «si era el último contrato de verdad, se va el vínculo…», que ya fallaba antes de este cambio. Espera que también se quite la copia del vínculo en la ficha, que dejó de escribirse con D1.
- **Primera tanda de lectores en `contratos` (14/12/2026, D3).** «El contrato que rige» se lee de la colección.
  - **Qué cambió.** [`utils/contratosQueRigen.ts`](../server/src/utils/contratosQueRigen.ts) parte de los vínculos y trae sus contratos de `contratos` con un `$lookup` por `{userProjectId, posicion}`, ordenados por `posicion`. La regla que elige el contrato que rige es la misma. La usan la tabla y la jerarquía del equipo, los selectores de personas, el plan y la campaña de vacaciones, los saldos, la sede de cada área y los scripts del equipo. El modelo [`Contrato`](../server/src/models/Contrato.ts) es sólo de lectura: no crea la colección ni sus índices, que crea el migrador.
  - **Qué cambia en la respuesta.** El lector por proyecto devuelve las fechas de alta y baja como «AAAA-MM-DD» o `null`, no como están escritas en el array. En la copia, el array tiene 14.771 fechas con «T00:00:00.000Z», 4.568 como día y 37 vacías. Los formateadores de la tabla del equipo, las tarjetas de contrato y el móvil toman los diez primeros caracteres o interpretan las dos formas como el mismo instante, así que muestran el mismo día. Cada contrato trae además su `contratoKey`. La posición que reciben las pantallas (`_indice`, `lastContractIndex`) es la `posicion` guardada.
  - **El escritor de áreas.** [`llevarAreasAlContratoQueRige`](../server/src/services/areasDelContratoQueRige.ts) escribe en una posición del array sólo si ahí sigue el mismo contrato. Antes lo comprobaba con la fecha de alta y la de baja. Con las fechas normalizadas, esa comprobación ya no coincidía con las altas guardadas con hora, así que ahora compara la `contratoKey`.
  - **Comparación con el código anterior.** Sobre `weprodu_propuesta_20261210` se corrieron los dos lectores para los 49 proyectos y las 1.773 personas con vínculos. Se usaron cinco días (14/12/2026, 10/12/2026, 01/07/2026, 31/12/2025 y 01/03/2027), sin campos extra y con los 106 campos que aparecen en los contratos. Fueron 21.900 filas por proyecto (10 con varios contratos vigentes) y 17.730 por persona. Sólo aparecieron las dos diferencias esperadas: 13.710 fechas iguales como día y distintas como texto, y 10.970 contratos que ahora traen su clave.
  - **Tiempo.** En el proyecto de 1.281 vínculos, el lector tarda 25 ms en lugar de 17, y 39 ms en lugar de 28 con los campos de la tabla del equipo. Para 50 personas tarda 3,6 ms en lugar de 2,7. Son medianas de 15 corridas en la réplica local.
  - **Prueba del escritor en un clon de la copia.** Pasaron las 16 verificaciones:
    - Un contrato con el alta guardada con hora recibe el área y el turno en su misma posición. No cambian sus fechas ni su sueldo, `contratos` queda al día y repetir la escritura no cambia nada.
    - Con dos contratos vigentes a la vez, sólo cambia el que rige y cada uno conserva su clave.
    - Con `contratos` desactualizada a propósito (dos posiciones intercambiadas sin pasar por la app), el lector devuelve la posición equivocada y el escritor no escribe nada. La siguiente escritura del vínculo corrige la posición y entonces el escritor escribe en el contrato correcto.

    Después, la simulación del migrador encontró los 9.740 documentos del clon sin diferencias.
  - **Orden de despliegue.** Sin la colección `contratos`, estas pantallas muestran a todos sin contrato. La extracción tiene que estar aplicada antes de desplegar este código, como indica el [README de las herramientas](../herramientas-bd/README.md). Si falla la sincronización de un vínculo, el error queda en el log y la colección muestra el dato anterior hasta que el migrador la reconcilie. La comparación por clave evita que ese desfase lleve una escritura a otro contrato.
  - **Pruebas existentes.** Pasan 141 de las 142 pruebas de equipo, auditoría de contratos, contrato de solicitud, identidad, anulación y campañas de vacaciones. La que falla es la de anulación mencionada arriba, que falla igual con el código anterior.
- **Lectores de vacaciones en `contratos` (14/12/2026, D3).** Vacaciones ya no lee el array.
  - **Un lector común.** [`services/contratosDeVinculos.ts`](../server/src/services/contratosDeVinculos.ts) devuelve los contratos de cada vínculo en el orden del array y sólo con los campos pedidos, como una proyección `contracts.<campo>`. Ofrece etapas de agregación (`contratosComoArray`) y una lectura por vínculos (`contratosPorVinculo`, `conContratos`). Un anulado llega como lápida, con su clave, su estado y su posición: en la colección está el contrato entero, y sin esto sus fechas, su empresa y su rol volverían a contar. `vinculosDePersonas` y `conVinculos` aceptan `contratos` con los campos que hacen falta, y entonces leen el vínculo sin el array. «El contrato que rige» pasó a usar el mismo lector.
  - **Qué pasó.**
    - Los saldos de vacaciones ([`saldos.ts`](../server/src/services/vacaciones/saldos.ts)): antigüedad, empresa de cómputo y contrato vigente por empresa.
    - Los tipos de contrato para vacaciones ([`tiposDeContrato.ts`](../server/src/services/vacaciones/tiposDeContrato.ts)), que leen los contratos vigentes de la colección y la persona de su vínculo. También `GET /vacation-config/contracts-available`, que pasó a `tiposDeContratoDisponibles` y recorre los vínculos en su orden para que «el primer nombre» de cada tipo siga siendo el mismo.
    - Las reglas de solapamiento ([`solapamiento.ts`](../server/src/services/vacaciones/solapamiento.ts)): el horario y la baja para el choque de horario, y el rol de FRAME para las reglas por rol.
    - La bandeja de vacaciones (`GET /vacations`): la baja, la sede y el rol de cada contrato.
  - **Comparación con el código anterior.** Los módulos anteriores se corrieron al lado de los nuevos contra la misma base. Sobre `weprodu_propuesta_20261210` coincidieron:
    - 8.649 filas de saldos (los dos tenants, años 2025 a 2027);
    - los tipos para vacaciones, con y sin las reglas de visibilidad del tenant, y los 18 tipos disponibles;
    - lo que mira el solapamiento de las 1.772 personas con vínculos y ficha (vínculos, proyectos, área y los campos de sus contratos) y las personas que alcanza cada uno de los 86 roles de FRAME;
    - los vínculos de la bandeja para las mismas 1.772 personas.

    La copia tiene una sola regla de solapamiento, inactiva. Por eso, en un clon se cargaron tres reglas (por rol, por el proyecto de 1.281 vínculos y general) y 300 vacaciones de prueba en 2027. Para 400 personas coincidieron las fechas bloqueadas (390 tenían alguna) y la evaluación de un pedido en febrero (384 violaban una regla). Las reglas y las vacaciones de prueba se retiraron al terminar. No hubo diferencias.
  - **Tiempo.** Los saldos de todo el tenant tardan 773 ms en lugar de 642, y los de una persona lo mismo que antes (unos 55 ms). Los tipos para vacaciones tardan 42 ms en lugar de 49. El perfil de solapamiento de una persona con 9 vínculos, 8 ms en lugar de 12. Los tipos disponibles, 91 ms en lugar de 38. Son medianas en la réplica local.
  - **Pruebas existentes.** Pasan 190 de 191 (vacaciones, plan de vacaciones, auditoría de ARCA y las de la tanda anterior). Falla la misma prueba de anulación.
  - **Cómo se compara.** Los scripts de comparación y la copia del código anterior, con sus imports pasados a rutas absolutas, quedan en `privado/comparaciones/`, fuera de Git.
- **Lectores de novedades y pedidos en `contratos` (14/12/2026, D3).**
  - **Qué pasó.**
    - Los filtros del reporte de novedades ([`filtrosDeNovedades.ts`](../server/src/services/filtrosDeNovedades.ts)), con el lector común. Un anulado llega sin fecha de alta y no es fila, como la lápida.
    - El consolidado de novedades ([`consolidadoNovedades.ts`](../server/src/services/consolidadoNovedades.ts)), con los campos que usa de cada contrato.
    - La planilla de jornaleros ([`planillaJornaleros.ts`](../server/src/services/planillaJornaleros.ts)), que busca los contratos de cada solicitud por el índice de `solicitudId`, sin los anulados.
    - En pedidos ([`routes/orders.ts`](../server/src/routes/orders.ts)): los saldos de `GET /orders/users-balance`, los días pedidos según el tipo de contrato y el tope por porcentaje del sueldo. Los saldos mandan ahora sólo los campos que usa la pestaña de saldos: estado, fechas, sueldo, nombre y tipo del contrato, y rol. Antes mandaban los contratos enteros.
    - `vinculosDePersonas` acepta `contratos` también con `conEsquema`: el esquema se aplica al vínculo y los contratos llegan como están en la colección.
  - **Qué no pasó todavía.** Las respuestas de pedidos que llevan la persona con sus vínculos (`conVinculosDeLaPersona`) mandan los contratos enteros, y el frontend los lee en varios lugares; por ejemplo, el rol de FRAME de un pedido. Van en una tanda propia, junto con el perfil y las demás respuestas que mandan contratos al frontend (hecha el 15/12/2026, ver abajo).
  - **Comparación con el código anterior.** Sobre `weprodu_propuesta_20261210` coincidieron:
    - los filtros de novedades de los dos tenants, en cuatro meses y con seis combinaciones de filtros, más cinco tipos y cinco estados de contrato (58 casos);
    - el consolidado de cada proyecto y de todos juntos, en los mismos cuatro meses (220 casos; 38.828 contratos en los consolidados de todos los proyectos);
    - la planilla de jornaleros de cada mes de 2025 y 2026 (48 planillas, 633 contratos de solicitudes);
    - lo que leen los saldos, los días y el tope de pedidos para las 1.773 personas con vínculos, reducido a los campos que usan.

    El código anterior de los filtros devuelve las claves en un orden que cambia entre una corrida y otra (sale de un `$group`), así que se compararon ordenadas.
  - **Tiempo.** Los vínculos de los saldos de pedidos del tenant (2.883 personas) tardan 254 ms en lugar de 1.809 y pesan 2,5 MB en lugar de 17,9. El consolidado de los 53 proyectos tarda 273 ms en lugar de 462. La planilla de jornaleros tarda 39 ms en lugar de 80. Los filtros de novedades, 282 ms en lugar de 157: cruzan todos los vínculos con sus contratos. Son medianas en la réplica local.
  - **Pruebas existentes.** Pasan 232 de 234 (las de la tanda anterior más consolidado, planilla, configuración del equipo y contadores de contratación). Además de la de anulación, falla «el rol de hoy: el del EQUIPO del proyecto donde rige el contrato…» de `configDelEquipo.test.ts`, que espera «Peinador» y recibe «Asistente». Falla igual con el código anterior.
- **Respuestas que mandan contratos al frontend (15/12/2026, D3).**
  - **Por qué los contratos van enteros.** El asistente de contratos manda el contrato entero al guardarlo, y el servidor lo escribe tal cual (`POST /projects/:projectId/assign-member`). Un contrato al que le faltaran campos en la respuesta podría volver recortado al guardarse. Por eso estas respuestas no se recortan: el lector común acepta `contratos: "todos"` y da cada contrato como estaba en el array, sin lo que agrega la colección (`userProjectId`, `tenantId`, `posicion`, `tipoContratoId`, `migracion`). Con `conEsquema`, el vínculo se arma con sus contratos y pasa entero por el modelo, como antes: los contratos llegan con el esquema aplicado y se pueden poblar por dentro.
  - **Las lápidas.** La lectura por vínculos devuelve ahora cada lápida como se guardaba en el array, con los valores vacíos que el esquema le pone al guardarla (`areaShiftAssignments: []`, `dias_rotativos: false`…). Con `"todos"` trae además `anulacion` (cuándo, quién y por qué). No trae `claveFrame` ni `claveIdentidad`, que sólo usaba la importación de FRAME (deprecada) y no están en la colección.
  - **Qué pasó.**
    - Pedidos: la persona de cada pedido con sus vínculos (`GET /orders`, `GET /orders/:id`, `POST /orders`, `PUT /orders/:id` y `PATCH /orders/:id/upload-document`).
    - Perfil: `GET /profile` y `GET /profile/stats`, con los contratos poblados por dentro (área, turnos).
    - Usuarios: la lista (`GET /users`), la ficha (`GET /users/:id`), lo que devuelve `PUT /users/:id/approve-solicitud` y los vínculos de Reportes. Reportes pide sólo sus campos.
    - RR. HH.: `GET /hr-admin/users/:id`.
  - **Comparación con el código anterior.** Se compararon los vínculos que arma cada ruta, con sus mismas opciones, con contratos del array y de la colección. Fueron seis casos para las 1.773 personas con vínculos (58.380 contratos recorridos). Coincidió todo salvo las diferencias esperadas, que se contaron:
    - 88.626 fechas «…T00:00:00.000Z» que llegan como «AAAA-MM-DD»;
    - 222 fechas vacías que llegan como `null`;
    - 115 lápidas sin las claves de FRAME en `anulacion`.

    Las pantallas y el servidor leen esas fechas por día o como instante, que es igual con las dos formas. El asistente ya mandaba las fechas como «AAAA-MM-DD» al guardar, y el guardado compara fechas por día. Ninguna pantalla lee las claves de FRAME de una lápida. Además se volvieron a correr las comparaciones de las tandas anteriores con las lápidas nuevas, sin diferencias.
  - **Tiempo.** Leer los vínculos de cien personas tarda entre 1,1 y 2 veces lo de antes, según el caso, porque suma la consulta a la colección. Por ejemplo, la lista de usuarios pasa de unos 15 a unos 30 ms por cada cien personas, y el perfil, de unos 74 a unos 89 ms.
  - **Sin probar por HTTP.** No se levantó el backend. Las rutas sólo cambian las opciones de la llamada; lo que hacen después con los contratos (el área del equipo en la ficha, los contratos vigentes y la antigüedad del perfil) lee las fechas por día o como instante.
- **Lecturas de proyectos (15/12/2026, D3).** Casi todo `routes/projects.ts` escribe contratos por posición, y eso queda para la etapa de los escritores. Pasaron las lecturas:
  - **Qué pasó.**
    - El detalle del proyecto (`GET /projects/:projectId`): los vínculos de sus miembros, con los campos que lee el móvil.
    - Los contratos desalineados (`GET /projects/:projectId/contratos-desalineados`), con la consulta en [`contratosDesalineados.ts`](../server/src/services/contratosDesalineados.ts).
    - El contrato de un miembro (`GET /projects/:projectId/miembros/:userId/contrato`), con los contratos enteros.
    - Los contratos sin días (`GET /contratos-sin-dias`).
    - Los contratos por vencer ([`contratosPorVencer.ts`](../server/src/services/contratosPorVencer.ts)): como la baja ya es «AAAA-MM-DD», la ventana es un rango exacto sobre el índice `{tenantId, fecha_baja_contrato}`. Se retiró `variantesDMY`, que armaba las formas día/mes/año de cada fecha.
  - **Un cambio a propósito: más contratos desalineados.** Sobre el array, la condición de los contratos con excepción por rol era `"contracts.valoracion_regla_id": { $ne: null }`. En un array, eso pide que NINGÚN contrato del vínculo tenga la excepción vacía. Así, un vínculo con un contrato con excepción y otro sin ella quedaba afuera, aunque el de la excepción estuviera desalineado según la misma regla de la ruta. En la colección el filtro es por contrato. Con la valoración real de cada proyecto, la lista pasa de 85 a 121 contratos: los 36 nuevos vienen de los 42 vínculos que mezclan contratos con y sin excepción. Los 85 de antes siguen iguales.
  - **Comparación con el código anterior.** Sobre `weprodu_propuesta_20261210` coincidieron, salvo los 36 contratos desalineados nuevos y las fechas que llegan como día (18.884, y 143 vacías como `null`):
    - los vínculos del detalle de los 53 proyectos;
    - los contratos desalineados de cada proyecto con su valoración y con cada una de las tres valoraciones del catálogo (180 casos);
    - el contrato que rige de cada uno de los 2.190 vínculos en tres días (6.570 casos);
    - los contratos sin días de los dos tenants en dos días;
    - los contratos por vencer de cada cuenta en dos días, con ventanas de 7, 30 y 60 días, por vencer y vencidos (1.476 casos, 265 filas).
  - **Tiempo.** Los contratos por vencer de la cuenta con más filas tardan 36 ms en lugar de 42. Los desalineados del proyecto de 1.281 vínculos, 18 ms en lugar de 3. Son medianas en la réplica local.
  - **Pruebas existentes.** Pasan 300 de 302; fallan las mismas dos que fallaban antes.
- **Lecturas de ARCA y recibos (15/12/2026, D3).** Lo demás de ARCA, la firma digital y el envío de recibos cargan el vínculo para escribirlo, y quedan para la etapa de los escritores.
  - **Qué pasó.**
    - Constancias pendientes ([`constanciasAltas.ts`](../server/src/services/arca/constanciasAltas.ts)), las de una empleadora y las de todas.
    - Altas presentadas ([`altasVigentes.ts`](../server/src/services/arca/altasVigentes.ts)).
    - Candidatos de alta temprana ([`presentacionAutomatica.ts`](../server/src/services/arca/presentacionAutomatica.ts)).
    - Validación del lote de altas y su prechequeo de vigencia ([`validarLoteAltas.ts`](../server/src/services/arca/validarLoteAltas.ts)), con los contratos enteros.
    - Barrido de obras sociales ([`barridoObrasSociales.ts`](../server/src/services/arca/barridoObrasSociales.ts)) y relaciones operables ([`relacionesOperables.ts`](../server/src/services/arca/relacionesOperables.ts)).
    - Nombres por pantalla ([`nombresPorPantalla.ts`](../server/src/services/arca/nombresPorPantalla.ts)) y el historial de altas (`GET /contratos/altas-arca/historial`).
    - El contrato al que va cada recibo de sueldo (`personaYContrato` en [`recibosSueldo.ts`](../server/src/services/recibosSueldo.ts)).
  - **Cómo se reemplaza un `$elemMatch`.** Varias consultas elegían los vínculos con un `$elemMatch` sobre el array y después recorrían todos sus contratos por posición. Ahora `vinculosConContrato` ([`contratosDeVinculos.ts`](../server/src/services/contratosDeVinculos.ts)) da los vínculos con algún contrato que cumple el filtro en la colección, sin los anulados (en el array eran lápidas sin esos campos), y la consulta sigue igual.
  - **Un cambio de orden.** Las constancias pendientes y las altas presentadas salen ahora ordenadas por vínculo. Antes salían en el orden en que la base encontraba los vínculos, que dependía del índice elegido. El contenido es el mismo. La pantalla de descargas muestra la lista en ese orden, y la descarga elige qué pedir con su propia cola.
  - **Comparación con el código anterior.** Sobre `weprodu_propuesta_20261210` coincidieron:
    - las constancias pendientes de los dos tenants, de todas y de cada empleadora (1.185 filas), comparadas sin mirar el orden;
    - las altas presentadas de todas las personas, sin y con el cruce con ARCA (3.930 filas), también sin mirar el orden;
    - los candidatos de alta en cuatro ventanas, y 57 contratos pedidos de a uno;
    - la validación del lote con los candidatos presentables, en los dos modos, con y sin forzar, y su prechequeo;
    - los contratos sin validar del barrido en tres ventanas (en la copia no hubo ninguno) y las fichas de sus 1.996 personas;
    - las relaciones operables vivas y las de 150 personas;
    - el contrato del recibo de cada persona en dos días (3.546 casos);
    - lo que leen el historial de altas y los nombres por pantalla, de los 2.190 vínculos.
  - **Tiempo.** Algunas lecturas tardan unos 50 ms más: las constancias pendientes 131 ms en lugar de 77, los candidatos de alta 206 en lugar de 143, las altas presentadas de todas las personas 84 en lugar de 36. Las relaciones operables, 58 en lugar de 77. Son medianas en la réplica local.
  - **Pruebas existentes.** Pasan 724 de 726 (se sumaron las de ARCA y recibos); fallan las mismas dos de antes.
  - **Para los escritores: los nombres de archivo.** `fechaCompacta` (`utils/employeeDocData.ts`) sólo acepta una fecha «AAAA-MM-DD» exacta. Con una fecha del array guardada con hora devuelve vacío, y el nombre del documento lleva «-» en lugar de la fecha. Leídas de la colección, esas fechas ya son «AAAA-MM-DD», así que los documentos de esos contratos (firma, recibos) van a salir con la fecha en el nombre. Antes de pasar esos generadores hay que revisar si algo busca un documento ya generado por su nombre.
- **Lecturas de usuarios y sueltas (15/12/2026, D3).** Con esta tanda, fuera de los scripts sólo leen el array los caminos que lo cargan para escribirlo.
  - **Qué pasó.**
    - En `routes/users.ts`: la lista (el filtro por rol de FRAME, la tabla del equipo, el contrato que rige entero de `conContrato`, el origen del contrato copiado), el resumen de contratos (`GET /users/contracts-overview`), los contadores de contratación, el resumen de solicitudes, `POST /users/contrato-en-fechas`, los contratos de la persona en un proyecto (`GET /users/:id/contracts`, enteros: el modal los edita y los manda de vuelta), el contrato que rige, todos los contratos (`GET /users/:id/all-contracts`) y los últimos importados.
    - Catálogos y guardas: el uso por categoría y los contratos huérfanos de `arca/categorias`, las funciones rotas (`GET /role-frames/rotas`), las obras sociales en uso de una empleadora, el uso de una forma de pago y las guardas de borrado de modalidades, valoraciones y áreas, y el uso por categoría del catálogo de ARCA.
    - Servicios: las claves por posición (`claveDeContrato.ts`), la empleadora del contrato (`utils/contractEmpresa.ts`), los compromisos de una persona (`superposicion.ts`), la cadena de aprobación y el detalle para aprobar de vacaciones, la renovación de una solicitud y el link de la constancia en Dropbox.
  - **Dos cosas del lector común.** `distinctEnContratos` reemplaza los `distinct("contracts.<campo>")`. Y los campos que agrega la colección (`_id`, `userProjectId`…) no se devuelven aunque se pidan: las filas del resumen de contratos piden `_id`, que en el array nunca existió, y la colección lo tiene (es la clave).
  - **Comparación por HTTP.** Por primera vez se levantaron dos backends contra el mismo clon de ensayo: uno con el código anterior (un worktree de la revisión anterior) y otro con el nuevo, sin tareas programadas y con un secreto de JWT de ensayo. Se les mandaron los mismos 856 pedidos de lectura y se comparó el JSON de cada respuesta:
    - la tabla del equipo de los 53 proyectos y la lista de usuarios en sus modos;
    - 13 variantes del resumen de contratos, los contadores, las solicitudes y los últimos importados;
    - para 150 personas, el contrato que rige, todos los contratos y el contrato en fechas;
    - para 150 vínculos, los contratos de la persona en el proyecto y el contrato en fechas excluyendo el que se edita;
    - los catálogos y las obras sociales en uso.

    Sólo aparecieron las diferencias esperadas: 6.749 fechas que llegan como día, 61 fechas vacías como `null` y 4 lápidas sin las claves de FRAME. El backend limita a 500 pedidos por minuto en desarrollo, así que el comparador va a 400. La configuración para levantarlos queda en `.claude/launch.json`, sin commitear.
  - **Comparación por función.** Sobre `weprodu_propuesta_20261210` coincidieron también las claves por posición, la empleadora y los compromisos de las 1.773 personas, la cadena de aprobación de 846 cuentas y personas (sin la hora del cálculo), el detalle de las 7 vacaciones, el uso de las formas de pago, las guardas de borrado, el uso por categoría y lo que leen el link de la constancia y la renovación.
  - **Tiempo.** Por HTTP, los mismos pedidos tardan casi lo mismo que antes. Por ejemplo, la tabla del equipo de los 53 proyectos tarda 5,6 s en total en lugar de 5,3, y el resumen de contratos 9,0 s en lugar de 8,3.
  - **Pruebas existentes.** Pasan 811 de 813; fallan las mismas dos de antes.
  - **Lo que queda leyendo el array.** Los caminos que cargan el vínculo para escribirlo: el asistente de contratos y los cambios por posición de `routes/projects.ts`, la firma digital, el envío de recibos, las corridas y operaciones de ARCA, la transición de estados, Dropbox, el lote de obras sociales, `contratosSinDias` al guardar y la generación de documentos (`generarContratoPdf`, `generarReleasePdf`). Más los scripts. Pasan con los escritores.
- **El servicio de escritura de contratos (15/12/2026, D3 y D4).** Empieza la etapa de los escritores.
  - **El servicio.** [`services/escrituraContratos.ts`](../server/src/services/escrituraContratos.ts) cambia uno o varios contratos del mismo vínculo (`cambiarContrato`, `cambiarContratos`) en una sola transacción:
    1. carga el vínculo y encuentra cada contrato por su `contratoKey`; la posición sirve para quien todavía no tiene la clave, y si vienen las dos tienen que coincidir (si no, 409: el contrato cambió de lugar mientras se editaba);
    2. rechaza un contrato anulado (409) y uno que no está (404);
    3. escribe el array con los ganchos del modelo de siempre (clave, estado al guardar, auditoría);
    4. escribe la colección `contratos` con la misma transformación que el migrador.

    Si el paso 4 falla, no queda nada escrito: ni el array ni la auditoría. Para eso, el gancho de `contratosAlDia` no sincroniza lo que escribe el servicio (que sincroniza él mismo y no se traga el error), y la auditoría se registra en la sesión de la escritura cuando la hay. Mientras el array exista, es lo que se escribe primero y la colección se arma desde ahí. Cuando nadie lo lea, el servicio escribe sólo la colección, y quien lo usa no cambia. Las transacciones piden un conjunto de réplicas: Atlas lo es, y la réplica local también.
  - **Qué pasó.** Los cambios por posición de `routes/projects.ts`: empresa del contrato, obra social (de a uno y quitar en lote), sucursal y actividad de ARCA, puesto desempeñado, categoría (al cambiarla y al quitarla) y empresa del release. Cada ruta sigue validando como antes y escribe por el servicio. Un `ErrorDeContrato` se contesta con su estado (404, 409) en lugar de 500.
  - **Prueba del servicio, en un clon.** Pasaron las 16 verificaciones:
    - un cambio queda en el array, en la colección y en la auditoría, sin tocar lo demás del contrato;
    - dos contratos del mismo vínculo cambian juntos, también con una función que lee el contrato guardado;
    - con una falla simulada al escribir la colección, el error llega a quien llama y no queda nada: ni el array, ni la colección, ni la auditoría;
    - se rechazan una lápida, una clave y una posición que no coinciden, una clave que no está y un vínculo que no está, sin escribir nada.
  - **Comparación de escrituras.** Se hicieron dos clones iguales de `weprodu_propuesta_20261210`, uno para el backend con el código anterior y otro para el nuevo. Se les mandaron las mismas 465 escrituras: cada cambio sobre 40 contratos (por clave y por posición), quitar categorías y empleadoras, 10 lotes de obras sociales y 15 pedidos que se tienen que rechazar. Coincidieron las 465 respuestas y lo que quedó en las dos bases para los 72 vínculos tocados: el array, los 2.711 documentos de `contratos` y los 971 eventos de auditoría. Después, el migrador encontró las dos colecciones al día con sus arrays.
  - **Pruebas existentes.** Sobre todas las pruebas de `utils`, `services`, `compartido` y `scripts` (1.776), fallan las mismas 12 que con el código anterior; entre ellas, las 10 de `solicitudDeContratacion.test.ts`, que fallan igual sin estos cambios. La prueba que verifica que asignar empleadora encola la validación de la obra social después de guardar ahora busca la llamada al servicio. La que recorre los reemplazos de contratos cuenta 8 sitios menos (se fueron 9 y entró el del servicio).
  - **Lo que falta pasar al servicio.** El asistente de contratos (`assign-member`, que también agrega contratos), la anulación, la firma digital, el envío de recibos, las corridas y operaciones de ARCA, la transición de estados, Dropbox, `contratosSinDias` al guardar, la generación de documentos y los scripts. Para agregar un contrato y para anular, el servicio necesita dos operaciones más.
- **El asistente de contratos y la anulación por el servicio (15/12/2026, D4).**
  - **Guardar un vínculo entero.** El asistente no cambia campos sueltos: reemplaza el contrato entero, lo agrega o crea el vínculo con su primer contrato, y además toca el rol del equipo. Para eso el servicio suma `guardarVinculo`: guarda el documento que la ruta ya cargó y cambió, con la auditoría y la colección, en una transacción. Va sin reintentos automáticos (`enTransaccionUnica`): si se reintentara, Mongoose encontraría el documento ya «guardado» y no escribiría nada. Ante una falla pasajera, el error llega a la ruta y no queda nada escrito. Lo usan el guardado del asistente y su salida por clave duplicada.
  - **La anulación, en una transacción.** [`anulacionContrato.ts`](../server/src/services/anulacionContrato.ts) escribe en la misma transacción el archivo en `contratos_anulados`, la lápida (o el borrado del vínculo y la limpieza del equipo, si era el último), la auditoría y la colección. Antes, si la lápida fallaba, se borraba el archivo a mano; ahora no queda nada que borrar. La usan el panel, el borrado de una solicitud, el DELETE deprecado y el script `anularContratos.ts`.
  - **La auditoría, en la sesión.** Los ganchos de auditoría de las operaciones por consulta (actualizar y borrar) leen el antes y el después en la sesión de la operación, y registran el evento en esa sesión. Sin esto, el borrado de un vínculo adentro de la transacción no se veía desde afuera y se perdía el evento «vínculo eliminado».
  - **Prueba del servicio, en un clon.** A las 16 verificaciones anteriores se sumaron 20:
    - agregar un contrato (con su propia clave, en la colección y en la auditoría), y con una falla simulada que no deja nada;
    - el documento queda sin la sesión ni la marca del servicio;
    - anular con lápida y anular el último contrato (se borra el vínculo y la colección lo marca), cada uno también con una falla simulada que deja el contrato vivo, sin archivo y sin auditoría.

    Pasaron las 36.
  - **Comparación de escrituras.** Con dos clones iguales y los dos backends, las mismas escrituras: 25 ediciones por posición, 10 del «último», 10 contratos agregados, 6 personas sumadas a otro proyecto, 20 anulaciones con lápida, 8 del último contrato y 4 por el DELETE deprecado. Las respuestas válidas fueron 30 guardados del asistente y 20 anulaciones; los rechazos de valoración (422), de superposición (409) y de anulación (400) también coincidieron. Quedaron iguales los 79 vínculos que siguen, los 723 documentos de `contratos`, los 20 archivos de anulados, la configuración del equipo de los 13 proyectos tocados y los 271 eventos de auditoría. El migrador encontró las dos colecciones al día con sus arrays.
  - **Prueba existente arreglada.** La de anulación que esperaba que también se quitara la copia del vínculo en la ficha ahora espera sólo la limpieza del equipo, como quedó con D1. Sobre las 1.776 pruebas, fallan 11: las mismas que antes, menos ésa.
  - **Para el ensayo.** Los backends de ensayo arrancan con `ARCA_VALIDACION_AUTOMATICA=0`. Asignar empleadora encola la validación de la obra social contra ARCA. En el ensayo no podía llegar a ARCA, porque la clave guardada se descifra con `ENCRYPTION_KEY` (o el secreto de JWT), que no estaba, pero así no depende de eso.
  - **Lo que falta pasar al servicio.** La firma digital, el envío de recibos, las corridas y operaciones de ARCA, la transición de estados, Dropbox, `contratosSinDias` al guardar, la generación de documentos y los scripts.
- **Firma digital, documentos y constancias por el servicio (15/12/2026, D4).**
  - **Qué pasó.** Todos son cambios de campos de un contrato, salvo uno, y van por `cambiarContrato`:
    - firma digital (`routes/firmaDigital.ts`): generar el contrato y los releases, quitarlos, el texto custom del contrato y de un release, y la marca de enviado a firmar;
    - cerrar sin firma (`services/cierreSinFirma.ts`) y la carga del alta temprana (`registrarAltaDeContrato`, que arma los cambios sobre el contrato como está guardado);
    - en `routes/afip.ts`: quitar la constancia archivada, habilitar la firma sin constancia y la validación de quien no tiene CUIT (cargar, validar y quitar documentos).

    La consulta masiva al padrón cambia varios contratos de varios vínculos y guarda al final: cada vínculo va por `guardarVinculo`. `refDelContrato` pasó al servicio para que lo usen todas las rutas, y estas rutas contestan un `ErrorDeContrato` con su estado.
  - **Lo que cambia.** Escribir sobre una lápida ahora es un 409 del servicio. Antes era un 500, porque el modelo se negaba a guardarla. En los dos casos no se escribe nada.
  - **Los nombres de archivo, todavía no.** Los documentos se siguen generando con el contrato leído del array, así que sus nombres no cambian. Lo anotado sobre `fechaCompacta` aplica cuando la generación lea de la colección.
  - **Comparación de escrituras.** Con dos clones nuevos y los dos backends:
    - el texto custom de 30 contratos y de 15 releases;
    - quitar el contrato y los releases generados de 15 contratos cada uno;
    - cerrar sin firma 15 contratos en un estado anterior al final;
    - la validación sin CUIT de 10;
    - los rechazos: 5 ya enviados a firmar y 5 sobre una lápida.

    Coincidieron las respuestas (salvo las 5 de la lápida, 500 antes y 409 ahora) y lo que quedó para los 74 vínculos tocados: el array, los 2.232 documentos de `contratos` y los 888 eventos de auditoría. El migrador encontró las dos colecciones al día. No se probaron por HTTP generar documentos (escriben archivos en `server/storage`), enviar a firmar, habilitar la firma, la constancia archivada ni la consulta al padrón, porque llaman a Dropbox o a ARCA. Su escritura es la misma del servicio, probada aparte.
  - **Pruebas existentes.** La que recorre los reemplazos de contratos pedía al menos 20 sitios para asegurarse de que la búsqueda funciona. Quedan 7 (el servicio, la lápida, el asistente, la consulta al padrón y dos escritores que faltan), así que ahora pide 3. Fallan las mismas 11 de antes. (Se corrigieron el 17/12/2026: eran pruebas desactualizadas respecto del rol del día y de la modalidad de la solicitud.)
  - **Lo que falta pasar al servicio.** El envío de recibos, las corridas y operaciones de ARCA (`corridaAltas`, `operacionRelacion`, `bajasArcaContratos`, `constanciasArca`, `verificacionAltas`), la transición de estados (`transicionEstadoContratos`, `estadoTransicionAutomaticaService`), Dropbox (`dropboxSignMailService`, `estadoDropboxCronService`), el lote de obras sociales, `contratosSinDias` al guardar y los scripts.
- **ARCA, las transiciones de estado y Dropbox escriben por el servicio (15/12/2026, D4).**
  - **Una operación nueva.** `actualizarContratos` hace lo que hacían los `updateOne` sobre campos del contrato: `$set`, `$unset` y `$inc` con condiciones, sin reescribir el contrato entero. Va por la clave del contrato (por su posición sólo si no tiene), nunca escribe una lápida y sincroniza `contratos` en la misma transacción. Los ganchos de consulta de `contratosAlDia` la saltean, como ya hacían con el guardado del servicio: el servicio sincroniza y no se traga el error. Por posición exige que el contrato exista, porque un `$set` en una posición que no está rellena el array con `null`.
  - **Los escritores que pasaron:**
    - ARCA: la presentación de altas (`corridaAltas`: la marca, el contador de envíos y el borrado de «presentando»), las operaciones de Modificaciones y Bajas (`corridaOperacionRelacion`), el motivo de baja (`operacionRelacion`), las bajas según ARCA (`bajasArcaContratos`), la verificación de altas (`verificacionAltas`) y las constancias (`constanciasArca`: pedir la re-descarga y anotar la copia archivada);
    - las transiciones de estado: la diaria (`transicionEstadoContratos`) y la de un contrato (`aplicarTransicion`), que usan el reloj de carpetas de Dropbox, los avisos de Dropbox Sign, la carga del alta y la consulta al padrón;
    - el lote de obras sociales y los días del contrato (`contratosSinDias`).

    `aplicarTransicion` y el lote cambian el documento que ya tienen y lo guardan con `guardarVinculo`, porque quien llama lo sigue usando. Los servicios de Dropbox no escriben contratos por otro lado. El envío de recibos no los escribe.
  - **Una corrección del lote anterior.** La carga del alta temprana había pasado a `cambiarContrato`, que relee el vínculo y guarda otro documento. Después, `aplicarTransicion` guardaba el documento viejo con el array entero y borraba la constancia recién cargada. Ahora la carga cambia el mismo documento y lo guarda con `guardarVinculo`. Los demás `cambiarContrato` del lote anterior no vuelven a guardar el documento.
  - **Lo que cambia.** Las corridas escribían por posición sin mirar si el contrato estaba anulado. Ahora no escriben sobre una lápida. Las operaciones de ARCA ya rechazaban un contrato anulado.
  - **Comparación.** Ninguno de estos escritores se puede probar por HTTP sin ARCA o Dropbox. Se corrió el mismo guion en dos clones nuevos, con el código anterior y con el nuevo, llamando a las funciones:
    - la transición diaria al 01/02/2027 (33 contratos finalizados) y su repetición;
    - las bajas según ARCA del cliente;
    - el lote de obras sociales: previsualizar, aplicar 12 CUIL (9 contratos, más uno sin contrato, uno con una obra social desconocida y uno ya bloqueado), repetirlo (10 bloqueados) y forzar 3;
    - el motivo de baja de 5 contratos, uno con un motivo que no existe;
    - el aplicador de la verificación de altas con 13 decisiones (sigue trabada, revisión manual, presentada, ya resuelta, contrato cambiado y sin cambios);
    - `aplicarTransicion` en 2 contratos, sólo hacia estados que se firman (con los otros copia a Dropbox);
    - las 23 escrituras que viven adentro de una corrida y la de los días del contrato: la consulta anterior, copiada tal cual, contra la llamada nueva.

    Coincidieron los resultados y todo lo que cambió en las bases: los 2.190 vínculos, los 9.740 documentos de `contratos`, los 102 eventos de auditoría nuevos, las 12 verificaciones y el log de ARCA. El migrador encontró las dos colecciones al día.
  - **Un error que encontró la comparación.** Con un `$or` en la condición (la verificación), mongoose casteaba el `$or` como si fuera un contrato y MongoDB rechazaba el filtro. Los lógicos van ahora dentro de un `$and`.
  - **Prueba del servicio.** Suma 12 chequeos, 48 en total: condiciones verdaderas y falsas, `$or` por clave y por posición, dos contratos con condiciones distintas, una clave y una posición que no existen, la lápida, y el mismo documento guardado dos veces, como hace el reloj de Dropbox. Fallan las mismas 11 pruebas de antes.
  - **Lo que falta pasar al servicio.** Cuatro escritores que propagan nombres o importan contratos: el nombre del proyecto en sus contratos (`routes/projects.ts`), el nombre de un estado (`routes/info.ts`), las áreas del contrato que rige (`areasDelContratoQueRige`) y los contratos que trae la API externa (`externalApiService`). Faltan también los scripts. Mientras tanto, los ganchos mantienen `contratos` al día.
- **Los últimos escritores de la app pasan por el servicio (15/12/2026, D4).**
  - **Dos operaciones nuevas.**
    - `actualizarContratosDeVinculos` cambia los contratos de muchos vínculos: renombrar un proyecto o un estado. Va de a tandas de 200 vínculos, cada una en su transacción con la colección, y nunca toca una lápida. Un renombre que se corta a la mitad se completa repitiéndolo.
    - `agregarContratos` suma contratos al final de un vínculo sin cargarlo, como la importación de FRAME. A los que no traen clave o estado se los pone el servicio, así que no depende de que quien llama se acuerde.
  - **Los escritores que pasaron:**
    - renombrar un proyecto (`routes/projects.ts`) copia el nombre al vínculo y a sus contratos;
    - renombrar un estado (`routes/info.ts`) renombra sus contratos; los nombres guardados se leen ahora de la colección;
    - las áreas del contrato que rige (`areasDelContratoQueRige`) se escriben por la clave del contrato;
    - la importación de FRAME (`externalApiService`) crea el vínculo nuevo con `guardarVinculo` y suma contratos a uno existente con `agregarContratos`;
    - aprobar una solicitud por la ruta vieja (`PUT /users/:id/approve-solicitud`) guarda con `guardarVinculo`. No se probó: está desactivada desde el 30/10/2026 y contesta 410.

    Con esto, ningún código de la app escribe contratos por fuera del servicio.
  - **Lo que cambia.** Renombrar un proyecto escribía el nombre también en las lápidas de sus vínculos, y la auditoría lo registraba como un cambio del contrato anulado. Ahora las lápidas quedan como están.
  - **Comparación.** Con el mismo esquema que el lote anterior, en dos clones nuevos:
    - renombrar dos proyectos: uno de 271 vínculos, con lápidas, y otro de 1.281, en tandas de 7 con el código nuevo;
    - renombrar el estado «ARCA» (43 vínculos);
    - llevar áreas y turnos al contrato que rige de 25 personas (cambiaron 20 contratos) y repetirlo (no cambió ninguno);
    - la importación: un vínculo nuevo con 2 contratos y 3 existentes (campos y contratos, sólo campos, sólo contratos).

    Coincidieron los resultados y los 9.745 documentos de `contratos`. En los vínculos y la auditoría coincidió todo salvo lo esperado: el código anterior escribió el nombre en 21 lápidas de 20 vínculos y registró esos 21 eventos. El migrador encontró las dos colecciones al día.
  - **Pruebas.** La prueba del servicio suma 12 chequeos, 60 en total: las tandas de a uno, la lápida, la condición falsa, el agregado sin clave ni estado y el rechazo de un anulado. Dos pruebas que revisan el código exigían que todo `$push` de contratos pusiera la clave y el estado. Ahora lo hace el servicio, así que la importación ya no los calcula. Fallan las mismas 11 de antes.
  - **Lo que queda de la etapa.**
    - Tres rutas borran vínculos enteros con sus contratos: sacar a una persona de un proyecto, borrar un proyecto y borrar un usuario (una cuarta, la del registro, sólo borra si la persona no tiene proyectos). Es el paso 4 de arriba: un vínculo con historia no se borra, queda inactivo.
    - Los scripts siguen escribiendo el array. Mientras tanto, los ganchos mantienen `contratos` al día.
    - Después, dejar de escribir el array.
- **Vínculos inactivos en vez de borrados (15/12/2026, D3 paso 4; §3.3 y §9.2).**
  - **La regla.** Al anular el último contrato que quedaba sin anular, el vínculo ya no se borra. Queda su lápida, la persona sale del equipo (su fila de la configuración y su coordinación) y el vínculo queda inactivo (`inactivoDesde`, `inactivoMotivo`), con su `_id`. El archivo lo dice con `vinculoInactivado`. Si la persona vuelve al proyecto, es el mismo vínculo: guardarle o agregarle un contrato vivo lo reactiva (`guardarVinculo`, `agregarContratos`). El asistente, la importación de FRAME y la aprobación vieja buscan el vínculo también entre los inactivos, así no chocan con el índice único de persona y proyecto.
  - **Las lecturas no cambian.** Hay 177 lecturas de vínculos en 93 archivos, todas escritas cuando un vínculo sin contratos vivos no existía. En vez de tocarlas, el modelo agrega `inactivoDesde: null` a toda lectura que enumera vínculos (`find`, `findOne`, `countDocuments`, `distinct` y `aggregate`): el equipo operativo, los conteos y los listados ven lo mismo que antes. Ven también los inactivos:
    - las búsquedas por `_id` (`findById`, `populate`, `_id: {$in}`), porque son referencias históricas;
    - las consultas marcadas con `conInactivos`: el historial de contratos de la persona y quien busca el vínculo para reactivarlo;
    - las lecturas internas de la sincronización y de la auditoría, porque una escritura también los toca.

    Ningún `aggregate` de vínculos empieza con una etapa que tenga que ir primera. Las lecturas crudas de la colección saltean los anulados, así que un vínculo inactivo no les aporta nada.
  - **El historial.** «Todos los contratos» de la persona muestra el anulado en su vínculo inactivo, con su posición, y la pantalla dice «era su último contrato en el proyecto: salió del equipo» también en ese caso (`vinculoInactivo`).
  - **Los vínculos ya borrados.** `herramientas-bd/recuperar-vinculos.mts` los recupera inactivos con su `_id`, con la lápida de cada anulado, y sincroniza `contratos`. En la copia había 10, cada uno con un anulado: se recuperan 9. *Revisado el 17/12/2026*: el décimo es un contrato huérfano que un script anuló el 18/11/2026 porque su persona se había borrado (sin CUIL, recibos ni registros en ARCA o Dropbox). No hay a quién volver a vincularlo, así que queda archivado como anulado, sin vínculo; la herramienta informa ese caso aparte y ya no lo pide como revisión manual. La herramienta busca a la persona en `personas` y `fichas_historicas` (y en `users` mientras exista): leerla sólo de `users` habría fallado después del corte. Se probó en un clon sin `users`: recuperó los 9 y la repetición no cambió nada. Ninguno tenía otro vínculo posterior para la misma persona y proyecto. Se aplica después de desplegar el código nuevo: antes, el código anterior los vería activos.
  - **Comparación.** Por HTTP, el código anterior sobre un clon sin recuperar contra el nuevo sobre un clon con los 9 vínculos recuperados: 1.103 lecturas, incluidas todas las de las personas y proyectos recuperados (tabla del equipo, listas, resumen de contratos, contrato que rige, historial de la persona, detalle y conteos de cada proyecto, contratos desalineados, por vencer, sin días y saldos de vacaciones). Hubo 7 diferencias, todas en el historial de la persona y todas esperadas:
    - en tres personas, sólo el campo nuevo `vinculoInactivo`;
    - en las cuatro personas de los vínculos recuperados, sus 9 anulados salen desde su vínculo inactivo, con la lápida, en vez de como filas sueltas del archivo. Las filas, los contratos vivos y los anulados (proyecto, contrato, motivo y fecha) son los mismos.

    «Miembros por área y turno» contestó lo mismo en los dos, pero sin parámetros (no 200), así que no prueba nada. De punta a punta, contra el backend nuevo, en 5 personas (una real y cuatro sumadas a un proyecto): anular el último contrato da 200 y deja el vínculo inactivo con su lápida; la persona sale de la tabla del equipo y su historial muestra el anulado; anular otra vez da 404, como cuando el vínculo se borraba; volver a asignarla reactiva el mismo vínculo, que vuelve a la tabla. El migrador encontró `contratos` al día, y la recuperación, corrida otra vez, no encuentra nada nuevo.
  - **Pruebas.** La anulación prueba la inactivación y el caso que sigue activo. La prueba del servicio suma 6 chequeos, 66 en total: la lápida y el vínculo inactivo, que las lecturas que enumeran no lo ven y las que van por `_id` o `conInactivos` sí, la salida del equipo y la reactivación con el mismo `_id`. Fallan las mismas 11 de antes.
  - **Lo que no se decidió.** Tres rutas siguen borrando vínculos enteros con sus contratos: sacar a una persona del equipo, borrar un proyecto y borrar un usuario. La propuesta decidió la inactivación para la anulación del último contrato, no para estas. Si «sacar del equipo» tiene que conservar la historia, el cambio es pequeño con este mecanismo. (Resuelto para «sacar del equipo» en la entrada siguiente.)
- **Sacar del equipo deja el vínculo inactivo (15/12/2026, D3 paso 4; lo decidió el usuario).**
  - **La regla.** Sacar a una persona del equipo ya no borra su vínculo con todos sus contratos (y con ellos su historia: contratos firmados, altas en ARCA, recibos). La persona sale de la configuración del equipo y de la coordinación, como antes, y el vínculo queda inactivo con sus contratos tal cual, también los vivos (`inactivarVinculo`). Un vínculo sin ningún contrato no tiene historia y se sigue borrando. La confirmación de la pantalla dice que sus contratos quedan en su historial.
  - **Los contratos vivos de un vínculo inactivo.** Hasta ahora un vínculo inactivo tenía sólo lápidas. Con contratos vivos adentro, el filtro tiene que llegar también a la colección `contratos`: hay unas diez lecturas que la enumeran sin pasar por un vínculo (usos de formas de pago, roles, obras sociales y categorías, por vencer, solapamiento de vacaciones, desalineados), y algunas después buscan el vínculo por `_id`. Cada documento de un vínculo inactivo lleva `vinculoInactivo: true`, puesto por la misma transformación que usan la sincronización y el migrador. El modelo `Contrato` los deja fuera de las lecturas que enumeran, salvo las que van por `_id` o por `userProjectId`, que ya parten de un vínculo elegido. Así esos contratos dejan de verse en lo operativo, como cuando se borraban.
  - **La reactivación, más fina.** Guardar un vínculo inactivo ya no lo reactiva por tener un contrato vivo, porque el de alguien que salió del equipo los tiene. Lo reactiva un contrato vivo nuevo: uno que no estaba cuando se cargó el vínculo.
  - **El historial.** «Todos los contratos» de la persona muestra los contratos del vínculo inactivo con la marca «Salió del equipo», sin editar, anular ni subir el alta (las rutas por persona y proyecto no ven el vínculo). Generar el documento del contrato o de un release sí funciona: también es historial.
  - **«Por vencer».** Sacar a alguien del equipo ahora invalida el caché de un minuto de esa lista, porque sus contratos salen de ella.
  - **Comparación.** La comparación HTTP de lecturas se repitió con el filtro de `Contrato`: el código anterior sobre el clon sin recuperar contra el nuevo sobre el clon con los vínculos recuperados, cuyos contratos ya llevan la marca. De 1.103 lecturas, difieren sólo los historiales de las cuatro personas recuperadas, como en la entrada anterior. De punta a punta, contra el backend nuevo, se sacó del equipo a tres personas, con 19, 5 y 40 contratos vivos:
    - sacarla da 200, y el vínculo queda inactivo con todos sus contratos, marcados en la colección;
    - la persona sale de la tabla del equipo; una de ellas es la responsable del proyecto y sigue en la tabla, como antes, porque sacar del equipo no toca la responsabilidad;
    - «obras sociales en uso» de su empleadora, que cuenta directo de la colección, deja de contar sus contratos;
    - su historial los muestra marcados;
    - volver a asignarla reactiva el mismo vínculo, con sus contratos de antes más el nuevo, y todo vuelve a contarse.

    En otra persona, el asistente rechazó la nueva asignación (422) y el vínculo quedó inactivo, como corresponde. «Por vencer» vino vacía para la cuenta de ensayo, así que no se pudo mirar por HTTP; el filtro de `Contrato` lo prueban la de obras sociales y la prueba del servicio, que suma 8 chequeos (74 en total): que el contrato deja de enumerarse y lo ven `conInactivos` y la lectura por vínculo, que guardar el vínculo inactivo no lo reactiva y que un contrato nuevo sí. El migrador encontró `contratos` al día. Fallan las mismas 11 pruebas de antes.
  - **Lo que sigue sin decidir.** Borrar un proyecto y borrar un usuario siguen borrando sus vínculos con sus contratos. (Resuelto en la entrada siguiente.)
- **Con historia, un proyecto o una persona no se borran (15/12/2026, D3 paso 4; lo decidió el usuario).**
  - **Lo que había.** Borrar un proyecto se llevaba sus vínculos con todos sus contratos. Borrar un usuario (`DELETE /users/:id`) borraba sólo la ficha y dejaba sus vínculos y contratos apuntando a una persona que ya no existe: el vínculo que la recuperación dejó para revisión manual es uno de ésos. Borrar una solicitud y borrar el registro de una persona también borran sus vínculos.
  - **La regla.** Si el proyecto o la persona tiene algún contrato en su historia (en sus vínculos, también inactivos y anulados, o anulados de vínculos borrados antes), la ruta contesta 409 con cuántos y qué hacer en cambio: archivar el proyecto (el estado «Archivado» ya existe) o marcar a la persona inactiva (`metadata.activo`, como las 1.290 que ya lo están). Sin contratos se borra como siempre. Las cuatro rutas usan la misma cuenta (`services/historiaDeContratos.ts`). La del registro ya rechazaba a quien tenía contratos, pero miraba los vínculos con el filtro de activos: alguien que salió del equipo pasaba y se borraba su historia. Las dos pantallas muestran el mensaje del servidor.
  - **Por qué no un borrado lógico.** Un proyecto «borrado» que en realidad quedara archivado seguiría en las listas (los archivados no se ocultan), y ocultar fichas de personas en todas sus lecturas es mucho más arriesgado que hacerlo con los vínculos. Rechazar con el camino alternativo conserva la historia sin cambiar qué se ve.
  - **Prueba.** Por HTTP contra el backend nuevo: un proyecto con 16 contratos da 409 y sigue con sus vínculos, y uno sin contratos se borra. Una persona con contratos vivos, otra que sólo tiene el vínculo inactivo de cuando la sacaron del equipo y otra de un vínculo recuperado dan 409 y siguen con su historia. Una cuenta sin historia se borra. Las solicitudes de la copia no tienen vínculos, así que esa protección no cambia nada hoy. Fallan las mismas 11 pruebas de antes.
- **Los scripts escriben por el servicio (15/12/2026, D4).**
  - **`escribirContratosAuditado` pasa a ser parte del servicio.** Los scripts que escriben por la colección cruda lo hacen a propósito: respetan el tipo guardado de cada campo (una empleadora guardada como texto sigue como texto), que el modelo convertiría. Ahora la escritura, su auditoría y `contratos` van en una transacción, la de quien llama si pasa una sesión. Si la colección no se puede escribir no queda nada; antes se tragaba el error y lo reconciliaba después el migrador. La usan la corrección de la empleadora y de la fecha de alta, la obra social de liquidaciones y varias migraciones viejas.
  - **Las herramientas que se vuelven a usar.** Reponer el estado impositivo, completar los días desde el turno (y revertirlo) y volver a Generar Documentos escriben con `actualizarContratos`. Corregir encuadres y crear desde ARCA los contratos que faltan guardan con `guardarVinculo`, que además reactiva un vínculo inactivo si se le suma un contrato. Anular contratos ya usaba la anulación del servicio.
  - **Las migraciones ya aplicadas no se tocan**, por el criterio de mínimo esfuerzo con lo viejo: `backfillReplacementAreaShifts`, `codigosEnOutbox`, `completarClaveIdentidadLapidas`, `contratosCorregirJornadas`, `deshacerAltasOutbox`, `limpiarAlcancePuesto`, `migrarEstadoContrato`, `nombresProyectoEnVinculos`, `pasarAContratados`, `reasignarCategoriaActor` y su reversión, `repararCategoriasHuerfanas`, `sedeEnAsignaciones` y `unificarTiposDeContrato`. Escriben el array directamente, algunas sin la auditoría. Se retiran cuando se deje de escribir el array. Si alguna se volviera a correr antes, el migrador reconcilia `contratos`.
  - **Comparación.** Las herramientas se corrieron de verdad, con el código anterior y con el nuevo, en dos clones nuevos y con los mismos casos:
    - completar los días de 107 contratos y revertirlo;
    - reponer el estado de 6 referencias (se escriben 2);
    - corregir la empleadora de dos contratos, una guardada como texto y otra como ObjectId, y revertir una;
    - crear desde ARCA el contrato que faltaba, con su alta adoptada.

    Coincidieron las 9 colecciones que cambiaron, con 236 eventos de auditoría. La corrección de encuadres y la de fecha de alta rechazaron sus casos por sus propias validaciones (los datos de la copia ya cambiaron, y ARCA no tiene esa fecha), así que no escribieron; usan las mismas escrituras ya probadas. «Volver a Generar Documentos» no se corrió, porque lista Dropbox con las credenciales del cliente guardadas en la base; su escritura es `actualizarContratos`. La de obra social de liquidaciones necesita la planilla del período; escribe con `escribirContratosAuditado`. Los respaldos y logs de estas corridas quedaron fuera de Git.
  - **Prueba del servicio.** Suma 3 chequeos, 77 en total: con la colección fallando, la escritura cruda no deja ni el array ni la auditoría; sin falla, escribe el array, la colección y un evento; la que no toca contratos pasa derecho. Fallan las mismas 11 pruebas de antes.
- **Cierre de contratos en la copia (16/12/2026, D3 paso 5 y D4).**
  - **Fuente de datos.** La app lee y escribe `contratos`. El modelo arma `vinculo.contracts` en memoria para los consumidores existentes. Los vínculos nuevos y los que se recuperan no guardan el array. Las 14 migraciones históricas del paso anterior se detienen si el catálogo ya fue renombrado.
  - **Protección.** El [extractor](../herramientas-bd/extraer-contratos.mts) sólo inserta y registra el cierre de la etapa tras verificarla. Los contratos distintos o exclusivos del destino bloquean la carga incluso sin registro de cierre. Se protegieron también el renombre del catálogo y la aplicación de tipos. El [orden de ejecución](../herramientas-bd/README.md#contratos-d3-y-d4) reemplaza las instrucciones de sincronización de la transición.
  - **Ensayo en dos clones nuevos de la copia del 10/12.** La extracción creó 9.740 documentos. Las referencias por clave verificadas resolvieron todas y la segunda ejecución escribió cero. Para los 2.190 vínculos originales se compararon los 9.730 contratos del array con la lectura desde la colección, en documentos y objetos planos. No hubo diferencias inesperadas. Los otros 10 contratos provenían del archivo de anulados.
  - **Sin arrays.** Se retiraron sólo en los clones. Pasaron 76 controles del servicio y 12 de escritura cruda. En el segundo clon se recuperaron 9 vínculos inactivos, cero adicionales al repetir y uno quedó para revisión. Tras las escrituras de prueba quedaron 9.742 contratos en cada clon. Repetir la extracción con `--aplicar` dio salida 2. Los hashes de contratos, vínculos, anulados y auditoría coincidieron antes y después del intento y los de la copia de origen no cambiaron.
  - **Regresiones.** La [prueba local](../server/test/contratos-local.test.ts) cubre el cambio de catálogo, reejecuciones con y sin registro de cierre, claves duplicadas, ediciones, altas concurrentes, anulación, guardados obsoletos, escritura cruda y reversión ante fallas de auditoría. La suite del servidor pasó de 1.810 a 1.816 pruebas. Fallaron las mismas 11 en la base y con los cambios (10 de solicitudes de contratación y una de configuración del equipo).
- **Corte de `users` (16/12/2026, D5, D8 y §3.4).**
  - **La regla.** La aplicación ya no escribe en `users`. Las personas se escriben en `personas` (`services/escrituraPersonas.ts`), las cuentas en `usuarios` (`services/cuentas.ts`, sin el espejo hacia `users`) y las solicitudes en `solicitudes` (`crearSolicitud`, siempre sobre una persona del padrón). El modelo `User` lee la vista `fichas_lectura` ([`compartido/vistaFichas.ts`](../server/src/compartido/vistaFichas.ts)), que junta personas con su cuenta, cuentas sin persona, solicitudes y `fichas_historicas` con la forma de la ficha de siempre. Así siguen andando las unas 120 lecturas y los `populate` con `ref: "User"`. El tipo del modelo no tiene métodos de escritura y sus ganchos cortan lo que se escape; Mongo tampoco deja escribir en una vista. Se retiró la sincronización `users` → `personas`.
  - **Quién escribe qué.** El alta del panel crea la persona y, si tiene un rol que no es el de por defecto o puede quedar a cargo de proyectos, su cuenta, en una transacción. La edición reparte: datos del pedido a la solicitud, datos personales a la persona, correo, contraseña, roles y responsable a la cuenta. Darle un rol de operación a quien no tiene cuenta le habilita el acceso. Desactivar a la persona sigue cortando su ingreso. Cambiar la contraseña de alguien sin cuenta da 409. Aprobar una solicitud exige que el contrato vaya a una persona del padrón (409 si es una solicitud), la marca aprobada en su colección y guarda la revisión en su historial. Borrar una solicitud aprobada ya no tiene el caso «la solicitud es la persona». Una ficha histórica no se edita ni se borra (409).
  - **Perfiles.** `users_profiles` se absorbió en `personas.detallePerfil` ([`absorber-perfiles.mts`](../herramientas-bd/absorber-perfiles.mts)). Quedan fuera 20 perfiles de usuarios que ya no existen y 2 de cuentas demo sin persona.
  - **Fichas que no son del padrón.** [`preparar-fichas.mts`](../herramientas-bd/preparar-fichas.mts) archiva en `fichas_historicas` las fichas de la excepción histórica de CUIT (§9.5; 37 en el ensayo del corte, 34 desde el 17/12/2026), con su `_id`, para que sus referencias sigan resolviendo, y crea la vista. Las 18 fichas unificadas no se archivan: ninguna referencia apunta a ellas.
  - **Scripts.** La semilla de desarrollo crea cuentas sin persona. La importación de FRAME, el nombre de ARCA, los contratos desde ARCA, el reemplazo mensual y las referencias por posición escriben en su colección. Se retiraron seis migraciones ya aplicadas que escribían en `users` (`alinearSolicitudesAprobadas`, `assignImportedUsersRoleAndDNI`, `backfillUserRolesFrame`, `contratosCorregirJornadas`, `sacarSolicitudesDelConteo` y `syncUserStatus`) y `sincronizarPersonas`.
  - **Comparación de lecturas.** Por HTTP, el código anterior sobre un clon de la copia contra el nuevo sobre otro clon con los perfiles absorbidos y la vista: 371 lecturas (listados, búsquedas, contadores, solicitudes, 80 personas, 40 solicitudes, 10 fichas históricas, el acceso de las 122 cuentas, `/auth/me` y el perfil de 25 cuentas, RR.HH., equipos de 20 proyectos). El acceso y `/auth/me` coincidieron en todo. Las diferencias son de forma:
    - salen del listado las 18 fichas unificadas (2.053 → 2.035), que eran duplicados;
    - la persona sin cuenta no tiene roles (antes llevaba el rol por defecto) ni el correo de relleno;
    - el nombre, el CUIT y el correo son los de la persona (el ARCA validado, sin espacios), no los de la copia de FRAME ni los del perfil viejo;
    - no viajan los vacíos guardados en la ficha (`projectIds: []`, `estadoId: null`, `osId`) ni la copia vieja de los vínculos (`metadata.projects`);
    - se suman `accesoActivo`, `tieneCuenta`, `name` y `metadata.fullName`;
    - el perfil trae domicilio, nacimiento y teléfono de la persona; `GET /hr-admin/users/:id` contestaba 500 y ahora contesta.
  - **Tiempo.** La vista arma las fichas en cada consulta. Por `_id` tarda lo mismo; un listado o un conteo filtrado, unos 35 ms más en la réplica local (el listado de usuarios, de 39 a 92 ms). El cruce con la cuenta va por `_id`, que usa el índice: con un sub-pipeline por persona tardaba diez veces más. Las solicitudes pendientes del listado se leen de su colección.
  - **Escrituras.** Contra el backend nuevo, 40 chequeos de punta a punta: alta con y sin cuenta, correo o CUIT repetido o inválido, ingreso de la cuenta nueva, edición, rol de operación sin cuenta, contraseña, desactivar y reactivar, roles empresa, datos bancarios, solicitud nueva, sin persona, rechazada, corregida, aprobada y borrada, contrato a una solicitud, borrar persona y ficha histórica, perfil propio, RR.HH. y registro por link con su ingreso. Ninguna escritura tocó `users`. La suite del servidor da los mismos 11 fallos de antes; la prueba local de contratos pasa entera.
  - **Para desplegar.** Con la aplicación detenida, después de los migradores de las etapas anteriores: `absorber-perfiles.mts` y `preparar-fichas.mts` (ver el [orden](../herramientas-bd/README.md#corte-de-users-d5-d8)), y enseguida el código nuevo. `users` y `users_profiles` quedan como respaldo hasta retirarlas.
- **Entorno del ensayo.** Durante las pruebas, Mongo se detuvo por superar el límite de 1.024 archivos abiertos del contenedor. Se recuperó desde su último punto de control y las colecciones de la etapa validaron sin errores. El contenedor `weprodu-propuesta-mongo` se recreó con los mismos volúmenes y un límite de 65.536 archivos. El anterior quedó detenido como `weprodu-propuesta-mongo-anterior`.
- **Seguridad en paralelo.** Gestionar con quien administra Atlas la rotación de la credencial versionada (S1), verificar qué conexiones la usan y pasar los scripts a configuración externa.
- **Cierre de cada etapa.** Registrar tiempo, conteos por tenant y excepciones. Verificar que las referencias conservadas resuelvan al mismo tenant o queden en un listado de excepciones históricas revisadas, y que la etapa no genere huérfanos nuevos. Repetir sobre la misma copia para verificar la idempotencia y desde el respaldo inicial para verificar la reproducibilidad y la reversión.
- **Entrega al dueño del proyecto.** Entregar un migrador versionado junto con el código que usa el esquema nuevo, las instrucciones de ejecución y un informe del ensayo. El migrador transforma la base que recibe. El detalle de la ejecución y la verificación está en la §9.4.

## 9. Revisión detallada para implementar

Las reglas de esta sección se confirmaron el 09/12/2026. El ensayo de las resoluciones de identidad, la carga de personas y cuentas y el cambio de la autenticación están registrados en la §8.4. Lo que sigue pendiente de la etapa está en la §9.5.

### 9.1 Cuentas, personas y permisos

**El estado actual mezcla dos conceptos.** El login y `/auth/me` consultan `metadata.activo`. La aprobación de una solicitud también activa ese campo en la ficha de la persona que recibe el contrato. En el destino, migrar el estado de acceso de las cuentas conservadas y definir por separado el estado operativo de la persona. Conservar el hash de contraseña sin volver a pasarlo por el hook de guardado que lo cifra, además del identificador, los roles, su orden, el registro previo y el último ingreso. El rol por defecto se asigna automáticamente y puede traer permisos base. Para decidir qué cuentas conservar, distinguir el rol automático de un alta de acceso, un rol adicional o una referencia de autoría o conducción. Una cuenta conservada por autoría mantiene sus datos históricos y su estado de acceso requiere evidencia independiente. [Login y perfil](../server/src/routes/auth.ts#L121), [aprobación](../server/src/routes/projects.ts#L2675), [hash de contraseña](../server/src/models/User.ts#L574), [rol por defecto](../server/src/services/roleInitService.ts#L477).

**Sesiones y alcance.** Conservar las sesiones válidas de las cuentas migradas con el mismo `_id` que sigan habilitadas en su tenant. Usar el token para identificar la cuenta y el backend para consultar su estado, sus roles y sus vínculos vigentes. Probar que una baja de cuenta o un cambio de roles o clientes afecte a una sesión ya iniciada. Mantener la semántica actual de permisos de módulo, incluida la regla que trata `modulo:view` como permiso del módulo. Aplicar `ver` y `editar` al cliente asignado. [Token](../server/src/utils/jwt.ts#L4), [middleware de autenticación](../server/src/middleware/auth.ts#L34), [permisos de módulo](../server/src/middleware/permissions.ts#L43).

| Origen actual | Regla acordada y verificación |
|---|---|
| `User.clientIds` | Es lo que usa el login para aceptar el cliente elegido. Compararlo con el listado y las operaciones que responde la API actual. Revisar cualquier vínculo que figure sólo en esta lista cuando su permiso sea ambiguo. |
| `Client.usuarios` | Prevalece el `ver` o `editar` explícito al conciliar una asignación. Si dice `ver` y `assignedUsers` hoy habilita editar, migrar la asignación como `ver` y registrar la pérdida de edición en la simulación. |
| `Client.assignedUsers` | Influye en listados y también en `PATCH` y `DELETE` para cuentas no admin. Si es la única evidencia y el permiso es ambiguo, revisar el caso. Borrar clientes queda reservado a Admin y Superadmin. |
| Responsable y coordinación | El responsable ve el proyecto y su cliente por la responsabilidad asignada. La escritura tiene su propio control. Conservar ese acceso derivado y resolver al responsable por `{tenantId, idFrame}` con coincidencia única. Conservar el ámbito real de la coordinación por proyecto, área, turno y sede cuando corresponda. |
| Cuentas con el mismo CUIT | Revisar los IDs y sus roles caso por caso. Conservar una cuenta operativa vinculada a la persona. Si se retira el acceso a otra y tiene referencias históricas, mantener su `_id` como cuenta deshabilitada para conservar la autoría. |

La conciliación debería producir por tenant y por cuenta los accesos otorgados, perdidos y conservados para consultar, editar y borrar. Los casos con diferencias quedan documentados antes de aplicar el cambio. La prueba incluye un colaborador con sólo permisos base, una persona sin cuenta, una cuenta desactivada con autoría, un cliente `ver`, un cliente `editar`, un responsable, un coordinador, un admin y un superadmin. Verificar en cada caso las operaciones permitidas y rechazadas, incluido el acceso a datos de otro tenant. [Login por cliente](../server/src/routes/auth.ts#L174), [asignaciones de clientes](../server/src/services/clientUsuariosService.ts#L11), [edición y borrado de clientes](../server/src/routes/clients.ts#L230), [alcance del responsable](../server/src/utils/visibilidadResponsable.ts#L5).

### 9.2 Contratos y referencias históricas

1. **Adoptar la clave estable antes de extraer la colección.** Inventariar `contratoKey` en todo el array y en `contratos_anulados`. El mismo contrato anulado puede estar representado por una marca mínima en el array y por el documento completo en el archivo. Contarlo una sola vez y llevar al destino el contenido archivado y los datos de anulación. Dos contratos distintos con la misma clave requieren resolución explícita, aun si están en el mismo vínculo. [Modelo de anulados](../server/src/models/ContratoAnulado.ts#L3), [unicidad de los índices multikey](https://www.mongodb.com/docs/manual/core/index-unique/#unique-constraint-across-separate-documents).
2. **Tratar los vínculos borrados antes de hacer obligatorio `userProjectId`.** La anulación del último contrato podía borrar `UserProject`, y el archivo conserva su ID, persona de origen y proyecto. Si los tres destinos se pueden conciliar, recuperar el vínculo inactivo con su ID anterior cuando no exista otro para la misma persona y proyecto. Si ya existe un vínculo posterior, usar ese vínculo como destino y guardar el mapeo entre el ID histórico y el de destino para migrar las referencias. Revisar manualmente tenant, persona o proyecto ambiguos. [Flujo de anulación](../server/src/services/anulacionContrato.ts#L67).
3. **Usar evidencia para resolver referencias por posición.** Reusar la clasificación del backfill existente sobre ARCA, renovaciones y recibos. El diagnóstico nuevo debe verificar también las referencias que ya tienen clave, y cubrir documentos generados y calificaciones, que ese backfill no lee. Una posición histórica pudo cambiar al borrarse un contrato y una misma fecha de baja puede corresponder a dos contratos. Conservar los registros ambiguos con la evidencia original para conciliación. [Criterios del backfill](../server/src/scripts/backfillClaveEnReferencias.ts#L10), [colecciones que consulta](../server/src/services/referenciasPorPosicion.ts#L27).
4. **B10 implementado y ensayado.** «Por vencer» pasa la clave del contrato elegido a `calificarFinDeContrato`. Las pantallas anteriores siguen seleccionando desde la lista por posición, o por fecha si allí hay un solo contrato. El `upsert` usa la clave y el índice único parcial la exige para las calificaciones vinculadas de `fin_contrato`. Las dos calificaciones históricas ambiguas siguen visibles en el historial. [Selección en la ruta](../server/src/routes/contratosPorVencer.ts), [escritura por clave](../server/src/services/calificaciones.ts), [índice parcial](../server/src/models/Calificacion.ts).
5. **Cambiar los escritores y el significado de las referencias.** El modelo `Contrato` actual guarda tipos en la colección `contratos`. Mover ese catálogo a `tipos_contratos` con los mismos IDs y apuntar sus consumidores al nuevo nombre antes de usar `contratos` para contratos de personas. Conservar el formato de salida que necesiten las pantallas durante el cambio a `contratoId`. Probar alta, aprobación concurrente, renovación, anulación y reactivación, accesos directos a documentos, recibos y consultas de ARCA con los servicios externos simulados. [Modelo del catálogo actual](../server/src/models/Contrato.ts#L152).

### 9.3 Índices que acompañan cada cambio

| Cambio | Índice y condición previa |
|---|---|
| Personas y cuentas | `personas {tenantId, cuit}` único parcial sobre CUIT cargados, con CUIT normalizado y validado. `personas {tenantId, documento.tipoId, documento.numero}` único parcial para quienes declaran no tener CUIT. `usuarios {tenantId, email}` único, con el mismo criterio de normalización del login. `usuarios {tenantId, personaId}` único parcial sobre referencias ObjectId, luego de resolver duplicados. Verificar en la aplicación que la persona pertenezca al tenant de la cuenta. |
| Acceso a clientes y proyectos | `usuarios_clientes {tenantId, usuarioId, clientId}` y `users_&_projects {tenantId, projectId, personaId}` únicos. Resolver primero el origen de cada permiso y los vínculos ya duplicados o reabiertos. |
| Contrato creado por una solicitud | Índice único parcial sobre `{tenantId, userProjectId, solicitudId}` para solicitudes con identificador ObjectId y contratos sin anular. Enumerar los estados que participan después de normalizar históricos, incluyendo `SIN_DETERMINAR` si sigue siendo un contrato sin anular. El índice garantiza como máximo un contrato para esa clave. La aprobación completa debe mantener coherentes la solicitud, el vínculo y el contrato. |
| Ajuste de saldo B15 | Confirmar el índice único con `subtypeId` y ensayar el retiro del índice anterior por nombre y opciones, sólo si el anterior existe y causa el rechazo. La reversión a ese índice viejo podría fallar si ya se guardaron dos subtipos para la misma combinación. Registrar la especificación y probar la reversión antes de usarla como salida del despliegue. |
| Calificación B10, defaults y vigentes | Migrar escritores junto con restricciones. En B10, comprobar que el filtro del `upsert` usa la misma identidad del índice y retirar la restricción anterior al habilitar calificaciones independientes. En defaults y vigencias, probar el traspaso y dos cambios simultáneos, con inyección de un fallo entre las escrituras. |

Antes y después de cada etapa comparar el catálogo real de índices, incluyendo nombre, clave ordenada, filtro, unicidad y collation. Conservar los índices de consulta hasta comprobar en la copia con `explain("executionStats")` que las consultas relevantes tienen un reemplazo. Usar la simulación actual para inventariar discrepancias y aplicar sólo cambios explícitos por etapa. El arranque de la app también puede modificar índices. Coordinarlo con el migrador cuando la compatibilidad del esquema dependa del orden. [Simulador](../server/src/scripts/sincronizarIndices.ts#L63), [arranque del backend](../server/src/server.ts#L400), [filtros de índices parciales](https://www.mongodb.com/docs/manual/core/index-partial/), [transacciones de MongoDB](https://www.mongodb.com/docs/manual/core/transactions/).

### 9.4 Migrador y entrega

1. **Simulación por defecto.** Un comando en `mejoras-bd` con base explícita, que se pueda ejecutar con credencial de lectura y emita conteos por tenant, cambios previstos, índices y casos por resolver. Las resoluciones manuales se pasan en un archivo por ejecución, separado de Git si contiene datos privados. Una excepción nueva se reporta con el mismo criterio que durante el ensayo.
2. **Aplicación por etapas y verificación.** Cada etapa registra su versión y resultado, comprueba su estado previo, transforma los datos de esa base y verifica el resultado. Repetir una etapa aplicada deja los mismos documentos e IDs. Un error devuelve un estado de salida distinto de cero y deja identificada la etapa que se puede reanudar. Usar transacciones en cambios que requieren consistencia entre documentos y un registro de avance para cargas largas. Conservar los datos legacy hasta que las lecturas nuevas y los conteos pasen la verificación.
3. **Entrega al dueño.** *Hecha el 17/12/2026*: [entrega-migracion.md](entrega-migracion.md), con el orden ensayado de punta a punta sobre una copia de producción de ese día. Entregar el script, el informe sobre la copia y el orden de respaldo, simulación, aplicación y despliegue. Si integrar `main` dispara el despliegue, acordar cómo impedir que los escritores nuevos arranquen antes de que la base esté lista. El dueño corre la simulación contra la base vigente, revisa los casos nuevos y aplica allí las mismas transformaciones ensayadas. El informe de verificación compara conteos, referencias, acceso e índices. Definir cuándo volver a la versión anterior es viable y cómo conservar las escrituras que ingresaron después del cambio.

### 9.5 Pendientes de la etapa de personas y cuentas

**Decisiones.**
1. **Acceso de las 1.472 fichas activas sin cuenta.** *Decidido el 10/12/2026* (§3.11): se habilita desde el panel y al invitar a la persona a algo que se responde desde la app. Ya está implementado para las campañas de vacaciones. Si aparece otra invitación de ese tipo, tiene que usar `habilitarAccesoPorInvitacion` (`services/cuentas.ts`). **Coordinar no es una invitación** (*decidido el 17/12/2026*): el responsable de un proyecto y cada supervisor de área y turno nuevo tienen que tener cuenta antes de la asignación. Si no la tienen, se rechaza y el acceso se habilita a propósito desde Usuarios (§8.4, «Responsable del proyecto como cuenta»).
2. **Personas sin CUIT argentino.** *Decidido el 10/12/2026* (§3.11): se identifican por tipo y número de documento. *Resuelto el 17/12/2026*: las tres fichas con pasaporte y CUIT de relleno (`00000000000`) se declararon sin CUIT. Son extranjeras según FRAME, no tienen registros en ARCA, cobraron en dólares o pesos colombianos y siguen trabajando (contratos hasta octubre de 2026). Con `corregir-cuits.mts` y el archivo privado `privado/cuits-sin-cuit-pasaporte-2026-12-17.json`, y volviendo a correr el migrador, entraron al padrón en la copia principal con su `_id`, su legajo de FRAME y el pasaporte como identidad. En la migración real ese archivo se aplica antes del migrador de personas.
3. **CUIT mal cargados.** *Decidido el 10/12/2026*: no se corrigen. Hace tiempo que el alta valida el CUIT, así que son fichas viejas. Las fichas sin CUIT válido o con un CUIT repetido quedan fuera de `personas` como excepción histórica: eran 37 y quedan 34 después de resolver las tres con pasaporte (decisión 2). El migrador las sigue informando. Las 21 personas cuyo CUIT válido no contiene el DNI cargado conservan los dos datos como están. Cuatro de las 34 tienen contratos. Se conservan en `fichas_historicas` con su `_id` (*hecho el 16/12/2026* con `preparar-fichas.mts`, §8.4), y la vista las incluye, así sus referencias siguen resolviendo. Si alguna vuelve a necesitarse, se corrige con `corregir-cuits.mts` y se vuelve a correr el migrador. La planilla privada con la evidencia de cada caso queda en `privado/`, fuera de Git.

**Código.**
- **Lectores y escritores de datos de la persona.** *Hecho el 16/12/2026* (§8.4, corte de `users`): ningún escritor queda en `users` y los ganchos del modelo se retiraron. Los lectores leen la vista `fichas_lectura` por el modelo `User`; pasarlos a `personas` de a uno sigue siendo posible, y conviene en los listados, donde la vista cuesta unos 35 ms.
- **Lectores de datos de cuenta.** *Hecho el 16/12/2026*: la vista toma roles, correo de acceso y responsable de `usuarios`, y el espejo hacia `users` se retiró.
- **Coordinación y responsabilidad.** *Hecho el 17/12/2026*: el formulario elige la cuenta del responsable (`responsableUsuarioId`) y la web y el móvil lo reconocen por la cuenta; el legajo sólo decide en proyectos sin cuenta resuelta. Asignar una supervisión suma el rol Supervisor en la cuenta (`usuarios`). Sin cuenta, la asignación se rechaza (decisión 1). La importación de FRAME también exige la cuenta: sin ella, el proyecto queda pendiente en el historial y se reintenta (§8.4). Falta hacer obligatorio `responsableUsuarioId` cuando `migrar-responsables.mts` confirme en producción que ningún proyecto queda sin resolver. La importación no se probó contra la API real de FRAME, sólo simulada.
- **Solicitudes sobre personas (D5).** *Hecho el 16/12/2026*: la solicitud va a `solicitudes` sobre una persona del padrón; sin persona, 400.
- **Pantallas.** *Hecho el 17/12/2026*: el panel de Usuarios muestra si cada persona tiene cuenta y si su acceso está habilitado o cortado, y el detalle permite habilitar, cortar y rehabilitar. La propia cuenta y las de sistema están protegidas. Probado en el navegador sobre un clon local.
- **`users_profiles`** (§3.4). *Hecho el 16/12/2026*: absorbido en `personas.detallePerfil`.
- **Integración de `main` (17/12/2026).** Se integraron los 662 commits de `main` (del 26/11 al 17/12). Además de los 32 archivos en conflicto, se adaptó el código nuevo que escribía o leía los lugares que la migración retira:
  - **Contratos:** los servicios nuevos (automatizaciones de contratación, pruebas por vencer, vuelta al trámite, constancias, relaciones de ARCA, firma digital, padrón de ARCA) leen y escriben por la colección `contratos` y el servicio de escritura. Los que usaban `Contrato` como catálogo usan `TipoContrato`.
  - **Personas:** `cobraEn` y `cuentasDeTerceros` (13/12) pasan a `personas.perfil`; `usarDiasEmpresa` (10/12) lo completa `preparar-fichas.mts` y la vista lo expone. Hay que volver a correr `preparar-fichas.mts --aplicar` para actualizar la vista.
  - **Relaciones:** lo que leía `projectIds` (cambio de turno, banco de compensatorios, equipo de las personas, cambio de turno del miembro) usa los vínculos; lo que buscaba al responsable por legajo, `responsableUsuarioId`. «Agregar con contrato vigente» para un coordinador lo suma al equipo sin vínculo: eso se guarda en `projects.miembrosSinVinculo`, que es la única fuente de esa relación y cuenta como relacionado (D1); sacarlo del equipo lo quita.
  - **Scripts puntuales de `main`** que escriben el array o `users` (`corregirDiasContrato`, `repararSolicitudesDeOtraPersona`, `sacarPaseHistoricoDeConstancias`, `turnosGenericosPorSede`, `diagSolicitudesSinContrato`) se detienen después de la migración (`exigirContratosEmbebidos`); `contratosHistoricosDesdeArca` crea la persona y los vínculos por los servicios.
  - **El test de compensatorios** (de `main`) carga los datos por los servicios y crea sus colecciones e índices antes de las transacciones: con los índices creándose en segundo plano, una transacción no conseguía el lock, el driver reintentaba dos minutos y la base quedaba al 100%.
- **Retirar `users`, `users_profiles` y las copias viejas (etapa 6).** *Preparado el 17/12/2026*, falta aplicarlo en producción después del despliegue. [`retirar-copias.mts`](../herramientas-bd/retirar-copias.mts) guarda al aplicar el corte una huella de `users` y `users_profiles` (cantidad de documentos y hash del contenido), porque las marcas de tiempo no prueban que nada escribió: una escritura directa no las actualiza. Después del despliegue vuelve a calcularla. Si coincide, y ninguna cuenta pierde un acceso a un cliente que falte en `usuarios_clientes`, borra `projects.assignedUsers`, `clients.assignedUsers`, `clients.usuarios` y `usuarios.clientIds` con sus índices, y renombra las dos colecciones a `users_retirada` y `users_profiles_retirada`. Lo que todavía dependiera de ellas falla a la vista y los datos siguen ahí para volver atrás. Borrarlas es un último paso manual con respaldo (README). Los modelos ya no declaran esos campos y se borraron `UserOld`, `ProjectOld` y `ClientOld`, que no se cargaban. `User` conserva `clientIds` y `projectIds` sólo como forma de la respuesta: la vista no los trae y los completan `conClientes` y `services/vinculos.ts`.
  - **Ensayo.** En un clon del corte: sin huella no aplica; una escritura en `users` después del sellado y un acceso a cliente faltante frenan la aplicación sin tocar nada; aplicada, borró los campos de 53 proyectos, 16 clientes y 131 cuentas y los dos índices, renombró las colecciones con el mismo contenido, y repetirla no cambió nada. La aplicación sobre ese clon respondió bien en las pantallas principales (sesión, usuarios y ficha, directorio, solicitudes, clientes, proyectos y equipo, vacaciones y saldos, pedidos, perfil, tablero, RR. HH., contratos por vencer, importación) y no volvió a crear `users`.
- **Personas extranjeras.** Cuando alguien que se identificaba por documento consigue su CUIL, la misma persona pasa a identificarse por CUIT. Conserva su `_id` y guarda el pasaporte como dato. No se crea otra persona. Al dar un alta conviene avisar si ya existe una persona sin CUIT con el mismo nombre y fecha de nacimiento, porque los índices no detectan a la misma persona cargada con dos identidades distintas. Opcional: sumar la nacionalidad a la clave de documento, para el caso improbable de dos pasaportes de países distintos con el mismo número.
- **Reejecución del migrador.** Compara cada documento con la ficha de origen. Después de que la aplicación modifica una cuenta o una ficha, informa esa diferencia en lugar de corregirla. En la migración real se ejecuta una vez, antes de desplegar el código nuevo.
