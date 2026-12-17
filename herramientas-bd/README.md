# herramientas-bd

Scripts sueltos para relevar y copiar la base Mongo. Acompañan a `documentation/propuesta-mejoras-mongo.md`.

```bash
cd herramientas-bd && npm i
```

La conexión va **siempre por variable de entorno**: ningún script tiene credenciales adentro.

**Para aplicar la migración en producción, seguir [la entrega](../documentation/entrega-migracion.md)**: tiene el orden completo, ensayado el 17/12/2026. Las herramientas se niegan a tocar `weprodu_production_integration` salvo que se confirme con `CONFIRMO_PRODUCCION=weprodu_production_integration` ([`base-de-trabajo.mts`](base-de-trabajo.mts)).

| Script | Qué hace | ¿Escribe? |
|---|---|---|
| `perfil.mjs` | Por cada colección: cantidad de documentos, tamaño, índices y validadores, más la frecuencia y los tipos de cada campo (sobre una muestra; `MUESTRA=5000` por defecto). | No |
| `chequeos.mjs` | Consultas puntuales de calidad: campos deprecados, duplicados que impiden índices únicos, huérfanos, formatos de fecha, tamaños. | No |
| `diagnostico-saldos.mjs` | Inventario de índices de `user_order_balances` y retiro puntual del índice legado de saldos (B15). | Sólo con `--aplicar` |
| [`migrarCalificacionesFinContrato.ts`](../server/src/scripts/migrarCalificacionesFinContrato.ts) | Vincula el historial de calificaciones con contratos identificables y reemplaza el índice legado de B10. | Sólo con `--aplicar` |
| `migrar-solicitudes.mjs` | Cruza solicitudes históricas con sus referencias y copia las confirmadas a `solicitudes` conservando el `_id`. | Sólo con `--aplicar` |
| `auditar-identidades.mts` | Cruza CUIT duplicados, faltantes e inválidos con fichas, roles, accesos y referencias para conciliación manual. | No |
| `aplicar-resoluciones-identidad.mts` | Carga en la copia las unificaciones aprobadas de fichas con el mismo CUIT y las cuentas de sistema que se conservan sin persona. | Sólo con `--aplicar` |
| `unificar-fichas-arca.mts` | Transfiere el CUIL y el vínculo de Histórico ARCA a cada ficha activa aprobada. | Sólo con `--aplicar` |
| [`sincronizarPersonas.ts`](../server/src/scripts/sincronizarPersonas.ts) | Reconcilia `personas` con las fichas de `users` durante la transición (la aplicación ya lo hace en cada escritura). | Sólo con `--aplicar` |
| `migrar-personas-usuarios.mts` | Parte cada ficha de `users` en persona y, si corresponde, cuenta (D8), conservando el `_id`. Verifica las referencias. | Sólo con `--aplicar` |
| `diagnosticar-contratos.mts` | Diagnóstico previo a extraer los contratos (D3): claves, lápidas y anulados, vínculos borrados, referencias por clave, posición o fechas en doce fuentes, y formato de las fechas. `--detalles` lista cada caso (con IDs: guardarlo fuera de Git). | No |
| `proponer-tipos-contratos.mts` | Propone el tipo del catálogo para los contratos que no lo tienen, por nombre, sufijo del cliente, proyecto y familia, con la evidencia de cada grupo. Informa los contratos duplicados (mismo vínculo y fechas). `SALIDA` guarda la propuesta contrato por contrato (fuera de Git). | No |
| `aplicar-tipos-contratos.mts` | Aplica las resoluciones aprobadas de `resoluciones/tipos-contratos.json`: escribe `contrato_id` en los contratos vivos sin tipo con ese nombre y proyecto, con respaldo y auditoría. `--deshacer <respaldo>` lo revierte. | Sólo con `--aplicar` |
| `extraer-contratos.mts` | Arma `contratos` (un documento por contrato, `_id` = `contratoKey`) desde `users_&_projects.contracts[]` y `contratos_anulados`, con fechas normalizadas y `tipoContratoId`. Sólo inserta durante la extracción inicial. Bloquea diferencias y nunca reemplaza ni borra contratos. Se ejecuta con `tsx`. | Sólo con `--aplicar` |
| `recuperar-vinculos.mts` | Recupera como inactivos, con su `_id`, los vínculos que se borraron al anular su último contrato (D3, paso 4). Si la persona o el proyecto ya no existen, el contrato queda archivado sin vínculo y se informa aparte. Deja para revisión manual los de otro tenant, con otro vínculo para la misma persona y proyecto, o con huecos en las posiciones. Busca a la persona en `personas` y `fichas_historicas` (y en `users` mientras exista), porque corre después del corte. Se puede volver a correr. Corre con `tsx`. | Sólo con `--aplicar` |
| `migrar-tipos-contratos.mts` | Renombra el catálogo `contratos` a `tipos_contratos` (mismos `_id` e índices) para liberar `contratos` (D3). Informa cuántas referencias al catálogo resuelven. Usa `renombrar-coleccion.mts`, igual que el de partes. | Sólo con `--aplicar` |
| `migrar-partes-novedades.mts` | Renombra `requests` a `partes_novedades` (mismos `_id` e índices). Si el código viejo volvió a crear `requests`, mueve esos partes. Informa si autor y asistencia resuelven en `usuarios` y `personas`. | Sólo con `--aplicar` |
| `inicializar-contadores.mts` | Deja los contadores de pedidos y partes de cada tenant (`contadores`) en el mayor número existente e informa formatos raros y repetidos. | Sólo con `--aplicar` |
| `migrar-accesos-clientes.mts` | Carga `usuarios_clientes` (D2) desde `clients.usuarios`, `clients.assignedUsers` y los `clientIds` de cuentas y fichas. Informa por tenant los accesos otorgados, perdidos y conservados. | Sólo con `--aplicar` |
| `migrar-responsables.mts` | Carga `projects.responsableUsuarioId` (la cuenta del responsable, D8) a partir del legajo de FRAME del proyecto. Informa los casos sin resolver y las discrepancias. | Sólo con `--aplicar` |
| `proponer-cuits.mts` | Para las fichas que no pueden pasar a `personas`, junta la evidencia de ARCA y calcula el CUIL desde el DNI. | No |
| `corregir-cuits.mts` | Aplica en la copia las correcciones de CUIT aprobadas, guardando el valor anterior. | Sólo con `--aplicar` |
| `absorber-perfiles.mts` | Lleva cada perfil de `users_profiles` a `personas.detallePerfil` (§3.4) y completa en la persona sólo los datos que le faltan. Informa los perfiles sin persona. Corre con `tsx`. | Sólo con `--aplicar` |
| `preparar-fichas.mts` | Corte de `users` (D5, D8): archiva en `fichas_historicas` las fichas que no pasaron al padrón, completa en las personas lo que sólo estaba en la ficha y crea la vista `fichas_lectura` que lee el modelo `User`. Frena si alguna ficha no tiene destino. Con la vista instalada, sólo la actualiza y verifica. Corre con `tsx`. | Sólo con `--aplicar` |
| `retirar-copias.mts` | Etapa 6: con `--sellar`, al aplicar el corte, guarda la huella de `users` y `users_profiles`; con `--aplicar`, después de desplegar, verifica que no cambiaron y que ninguna cuenta pierde un acceso a un cliente, borra `projects.assignedUsers`, `clients.assignedUsers`, `clients.usuarios` y `usuarios.clientIds` con sus índices, y renombra las dos colecciones a `*_retirada`. Se puede volver a correr. | Sólo con `--sellar` o `--aplicar` |
| `copiar-base.mjs` | Clona `ORIGEN` en `DESTINO` (colecciones con sus opciones, documentos e índices) y deja `_copia_meta`. **No pisa:** aborta si el destino ya tiene colecciones. | Solo en `DESTINO` |

```bash
MONGO_URI='mongodb+srv://…' DB=weprodu_production_integration node perfil.mjs > perfil.json
MONGO_URI='mongodb+srv://…' DB=weprodu_production_integration node chequeos.mjs > chequeos.json
MONGO_URI='mongodb+srv://…' MONGO_URI_DESTINO='mongodb://127.0.0.1:27017' ORIGEN=weprodu_production_integration DESTINO=weprodu_propuesta CON_SNAPSHOT=1 node copiar-base.mjs
```

Para simular B15, cargar `MONGO_URI` con una conexión de lectura y ejecutar `DB=weprodu_propuesta node diagnostico-saldos.mjs`. El informe incluye el catálogo anterior y el retiro previsto. Un ajuste general con subtipo nulo o ausente cuenta por separado de los ajustes por subtipo. Después de ensayar el rechazo en la copia y verificar el inventario, `--aplicar` retira por nombre y especificación el índice confirmado en B15. Exige que siga presente un índice único completo con `subtypeId` y verifica el catálogo resultante. Si el índice legado ya fue retirado, la aplicación no realiza otra escritura.

Para B10, ejecutar desde `server` con `MONGO_URI` y `MONGO_DB_NAME` explícitos. `--detalles` agrega los IDs de las calificaciones pendientes. El migrador vincula las que tienen un único contrato con la misma persona, proyecto, vínculo y fecha de baja, incluidos los contratos conservados en el archivo de anulados.

```bash
node --import tsx src/scripts/migrarCalificacionesFinContrato.ts
node --import tsx src/scripts/migrarCalificacionesFinContrato.ts --aplicar
```

Guardar el respaldo y pausar los escritores antiguos antes de aplicar. El migrador crea el índice único por tenant y clave, completa las referencias inequívocas y retira el índice por vínculo y fecha. Conserva en el historial las calificaciones ambiguas. Arrancar el backend nuevo después de verificar el resultado. Para volver al índice anterior, primero comprobar que siga habiendo como máximo una calificación de fin de contrato por vínculo y fecha dentro de cada tenant. Una vez registradas dos calificaciones en la misma fecha, volver a ese índice exige conciliar esos datos.

Para cargar las solicitudes históricas, ejecutar primero la simulación sobre la copia con una conexión de lectura. El migrador usa una lectura snapshot y requiere una réplica. El informe agrupa por tenant y estado, y cruza contratos, lotes, renovaciones, calificaciones, reemplazos de vacaciones y avisos. `--detalles` agrega identificadores de casos concretos para su conciliación. Guardar ese informe fuera de Git.

```bash
DB=weprodu_propuesta node migrar-solicitudes.mjs
DB=weprodu_propuesta node migrar-solicitudes.mjs --detalles
DB=weprodu_propuesta node migrar-solicitudes.mjs --aplicar
```

Para aplicar, usar la conexión con permisos de escritura y pausar los escritores de la aplicación durante la carga. El script conserva las fechas, los datos del pedido y el historial disponible. Comprueba `personaId` contra la ficha de origen en el mismo tenant. Ante un vínculo ambiguo, conserva la solicitud con el campo pendiente en `null`. Una referencia cuyo documento de origen falta queda registrada en el informe. El script inserta por `_id`, verifica los documentos cargados y devuelve un error si encuentra una versión distinta bajo el mismo `_id`. Repetir la carga después de una interrupción completa las inserciones pendientes. Los registros de `users` siguen disponibles para la aplicación hasta el cambio de lectores y escritores.

Para revisar identidades, usar la copia con `_copia_meta` y las solicitudes históricas ya cargadas. El auditor reutiliza el validador de CUIT del servidor y consulta los roles y las referencias listadas en el script. Usa Node.js 22.18 o posterior. El JSON incluye datos personales y correos; guardarlo con permisos restringidos fuera de Git.

```bash
umask 077
DB=weprodu_propuesta node auditar-identidades.mts > informe-privado.json
```

Para aplicar resoluciones de identidad, usar el URI de la réplica local y un archivo privado con `unificaciones` (`principal` y `duplicado` por par) y `cuentasSistemaSinPersona` (IDs de `users`). La herramienta concilia `projects.assignedUsers` cuando el duplicado sólo tiene esa asignación y las referencias de firmas históricas. La ficha principal aporta los datos personales y el contacto. `personas.origenIds` conserva ambos IDs y la ficha duplicada queda archivada y desactivada en `users`. Las cuentas técnicas se copian con el mismo `_id`, hash, roles y estado en `usuarios`, con `personaId: null`. Los demás tipos de referencias requieren su propia conciliación. Ejecutar primero en simulación y aplicar en la copia con los escritores de la aplicación pausados.

```bash
DB=weprodu_propuesta_20261210 node aplicar-resoluciones-identidad.mts resoluciones.json
DB=weprodu_propuesta_20261210 node aplicar-resoluciones-identidad.mts resoluciones.json --aplicar
```

Las unificaciones con ARCA usan el listado de cruces aprobados. Cada fila identifica la ficha con CUIT inválido (`origenId`), la que tiene el CUIL válido (`destinoId`), el `cuil` y el vínculo de Histórico ARCA (`vinculosDestino[0].id`). `conservarId` permite elegir la ficha con CUIL válido; el valor por defecto conserva `origenId`. `aceptarNombreAbreviado` registra que se aprobó ese cruce de nombre. `fechaNacimientoPendiente` deja el nacimiento sin completar y conserva las dos fechas de origen en la marca de migración.

Para un par con el mismo CUIL válido, declarar `mismoCuil: true`, indicar la ficha principal como `origenId` y la histórica como `destinoId`. El script comprueba el DNI y la evidencia de ARCA. Si una relación está representada en los dos vínculos, `contratoRepetidoPendiente` registra los IDs `vinculoOperativo`, `contratoOperativo` y `contratoHistorico`. Se comprueban las claves, la empleadora y las fechas, y se guardan ambas referencias en la persona para conciliarlas después.

Con la aplicación detenida, ejecutar primero la simulación y luego `--aplicar` en la réplica local. La ficha elegida conserva su `_id`, sus vínculos y sus datos personales. El vínculo histórico conserva su `_id` y sus contratos. Se concilian la membresía, el conteo legado, las constancias, los documentos y los avisos. Cuando las dos fichas ya recibieron la misma invitación de campaña, se conserva un aviso en la ficha principal y el otro queda en la ficha archivada. Los eventos de auditoría siguen asociados por `userProjectId` y `contratoKey`. La ficha archivada conserva su ID como origen y registra el CUIT anterior en la marca de migración.

```bash
DB=weprodu_propuesta_20261210 node unificar-fichas-arca.mts cruces-aprobados.json
DB=weprodu_propuesta_20261210 node unificar-fichas-arca.mts cruces-aprobados.json --aplicar
```

El origen requiere acceso de lectura y el destino requiere `readWrite`. `MONGO_URI_DESTINO` permite usar credenciales y un servidor distintos para el destino. Para un ensayo aislado, apuntarlo a la instancia de prueba vacía. `CON_SNAPSHOT=1` lee los documentos del origen en una sesión con snapshot. Las opciones de colección y los índices se consultan por separado. La copia terminada deja `_copia_meta` con el origen, la fecha y el momento del snapshot si está disponible.

El plan actual de Atlas no permite `$indexStats`, así que no se puede medir el uso de los índices.

**Ojo con el tope de colecciones.** Atlas Free/Flex admite **500 colecciones en todo el cluster**, sumando todas las bases. La base de producción ocupa 103, así que una copia en el mismo cluster necesita al menos 103 lugares libres. Si el cluster llega a 500, ni producción ni desarrollo pueden crear colecciones nuevas. El 27/11/2026 una copia se cortó en 82 de 103 por ese motivo y se borró para liberar el cluster.

## Personas y cuentas (D8)

El migrador necesita la copia con `_copia_meta` y la colección `solicitudes` ya cargada. Lee con snapshot, así que requiere una réplica. Arma cada persona y cada cuenta con [`compartido/identidadDeFicha.ts`](../server/src/compartido/identidadDeFicha.ts), la misma regla que usa el servidor. Respeta las personas unificadas y las cuentas de sistema que cargaron las herramientas anteriores, y completa en esas personas los datos que esas herramientas no copiaban.

```bash
umask 077
DB=weprodu_propuesta node migrar-personas-usuarios.mts --detalles > informe-privado.json
DB=weprodu_propuesta node migrar-personas-usuarios.mts --aplicar
```

Una ficha pasa a `personas` si tiene un CUIT válido que no usa otra ficha del tenant. Si declara no tener CUIT (`metadata.sinCuit`), pasa si su tipo y número de documento la identifican sin repetirse entre quienes hacen la misma declaración. Al aplicar, el índice de CUIT de `personas` se reemplaza por uno parcial y se agrega el de documento. Tiene cuenta si muestra alguna de estas señales: ingreso registrado, registro por link, un rol además del automático, autoría, conducción, acceso a clientes, invitación vigente a una campaña de vacaciones o cuenta de sistema. El informe cuenta, por tenant, las personas y cuentas creadas o pendientes, las señales y las fichas activas que quedan sin cuenta. También clasifica cada referencia según dónde resuelve. `--detalles` agrega los IDs de los casos pendientes. Los partes de novedades que anotaron como asistente el documento de una solicitud aprobada pasan a la persona de esa solicitud. La reejecución reconstruye y compara lo que creó la etapa. Una diferencia indica que la ficha o la cuenta cambió después de la carga.

Para los casos pendientes, `proponer-cuits.mts` lista candidatos con su nivel de evidencia: `fuerte` (documento y nombre en ARCA), `documento`, `derivado` (sólo el cálculo desde el DNI y el género) o `nombre`. Marca los candidatos que ya usa otra ficha. El informe tiene nombres y documentos: guardarlo fuera de Git. Con las decisiones tomadas se arma un archivo privado `[{ "id", "cuit", "evidencia" }]` y se aplica con `corregir-cuits.mts`, primero en simulación. Para registrar que una persona no tiene CUIT argentino, la entrada lleva `"sinCuit": true` en lugar de `cuit`. Necesita tipo y número de documento cargados, y no puede repetir el de otra ficha o persona que haya declarado lo mismo. Rechaza un CUIT inválido o que ya tenga otra ficha o persona del tenant, porque ese caso es una unificación. Después se vuelve a correr el migrador.

```bash
DB=weprodu_propuesta node proponer-cuits.mts > propuestas-privadas.json
DB=weprodu_propuesta node corregir-cuits.mts aprobadas.json
DB=weprodu_propuesta node corregir-cuits.mts aprobadas.json --aplicar
```

Para cargar el responsable de cada proyecto como cuenta (D8), simular primero y aplicar antes de desplegar el código que lee `responsableUsuarioId`: ese código ya no busca al responsable por el legajo. Cada proyecto se resuelve por la persona del tenant con ese legajo, si hay una sola, y su cuenta. No pisa un responsable ya cargado.

```bash
DB=weprodu_propuesta node migrar-responsables.mts --detalles
DB=weprodu_propuesta node migrar-responsables.mts --aplicar
```

Para el acceso a clientes (D2), simular y revisar el informe de accesos otorgados, perdidos y conservados antes de aplicar. Aplicar antes de desplegar el código que lee `usuarios_clientes`. El permiso explícito de `clients.usuarios` prevalece. `assignedUsers` da `editar` y los `clientIds` dan `ver`.

```bash
DB=weprodu_propuesta node migrar-accesos-clientes.mts --detalles
DB=weprodu_propuesta node migrar-accesos-clientes.mts --aplicar
```

Para los contadores de pedidos y partes (§3.10), simular y aplicar antes de desplegar. La aplicación también arranca cada contador desde el mayor número existente la primera vez que lo usa, así que el orden no es crítico. El script deja todo listo y muestra lo que el contador no ve.

```bash
DB=weprodu_propuesta node inicializar-contadores.mts --detalles
DB=weprodu_propuesta node inicializar-contadores.mts --aplicar
```

Para renombrar la colección de partes, pausar la aplicación, aplicar y desplegar enseguida el código que usa `partes_novedades`. Si el código anterior llegó a cargar partes después del renombre, volver a correr el script: los mueve con sus `_id` y borra `requests` sólo si quedó todo igual.

```bash
DB=weprodu_propuesta node migrar-partes-novedades.mts
DB=weprodu_propuesta node migrar-partes-novedades.mts --aplicar
```

### Corte de `users` (D5, D8)

Después de cargar personas, cuentas y solicitudes, con la aplicación detenida y antes de desplegar el código que ya no escribe en `users`: primero los perfiles, después las fichas. Las dos se simulan primero. `preparar-fichas.mts` frena y lista los casos si alguna ficha no tiene destino (una solicitud sin migrar, una cuenta sin su persona, un CUIT válido y único que no está en el padrón): esos se resuelven con los migradores anteriores. Las fichas con un CUIT repetido o inválido son la excepción histórica y se archivan.

```bash
DB=weprodu_propuesta npx tsx absorber-perfiles.mts
DB=weprodu_propuesta npx tsx absorber-perfiles.mts --aplicar
DB=weprodu_propuesta npx tsx preparar-fichas.mts
DB=weprodu_propuesta npx tsx preparar-fichas.mts --aplicar
DB=weprodu_propuesta node retirar-copias.mts --sellar
```

`--sellar` guarda en `semillas_aplicadas` (clave `huella-users-corte`) la cantidad de documentos y un hash del contenido de `users` y `users_profiles`. Tiene que correr en el momento del corte, antes de que arranque el código nuevo: es la referencia para saber después que nada volvió a escribir ahí.

#### Retirar `users` y las copias viejas (etapa 6)

Con el código nuevo andando en producción un tiempo, simular y después aplicar:

```bash
DB=weprodu_propuesta node retirar-copias.mts --detalles
DB=weprodu_propuesta node retirar-copias.mts --aplicar
```

No aplica nada si cambió la huella (algo escribió en `users` o `users_profiles` después del corte: averiguar qué) o si alguna cuenta perdería un acceso a un cliente que tendría que estar en `usuarios_clientes` (correr `migrar-accesos-clientes.mts`). Los accesos de personas sin cuenta sólo se informan: con D8 el acceso exige una cuenta. Las colecciones quedan como `users_retirada` y `users_profiles_retirada`: para volver atrás, renombrarlas de nuevo. Borrarlas del todo es el último paso, a mano y con un respaldo, cuando ya no se necesiten:

```bash
mongodump --uri "$MONGO_URI" --db "$DB" --collection users_retirada --gzip --archive=users_retirada.gz
mongodump --uri "$MONGO_URI" --db "$DB" --collection users_profiles_retirada --gzip --archive=users_profiles_retirada.gz
mongosh "$MONGO_URI" --eval 'const d = db.getSiblingDB(process.env.DB); d.users_retirada.drop(); d.users_profiles_retirada.drop()'
```

Si cambia la vista (`server/src/compartido/vistaFichas.ts`), volver a correr `preparar-fichas.mts --aplicar`: con la vista instalada no importa nada, sólo la actualiza y verifica que cada ficha aparezca una vez y sin contraseña.

### Contratos (D3 y D4)

Respaldar la base. Pausar todas las instancias de la app, tareas y scripts que escriban contratos. Mantenerlos detenidos hasta terminar la extracción y verificarla. No mezclar versiones que escriban en lugares distintos.

Primero renombrar el catálogo de tipos. El nombre `contratos` se reutiliza para los contratos de personas. Tanto el renombre como la aplicación de tipos se bloquean si ya comenzó la extracción. Esto también protege las bases que se extrajeron antes de incorporar el registro de cierre.

```bash
DB=weprodu_propuesta node migrar-tipos-contratos.mts
DB=weprodu_propuesta node migrar-tipos-contratos.mts --aplicar
```

Para aplicar los tipos de contrato aprobados, simular y aplicar con el respaldo fuera de Git. El respaldo es lo que usa `--deshacer`.

```bash
DB=weprodu_propuesta node aplicar-tipos-contratos.mts
umask 077; DB=weprodu_propuesta RESPALDO=../privado/tipos-contratos-respaldo.json node aplicar-tipos-contratos.mts --aplicar
DB=weprodu_propuesta node aplicar-tipos-contratos.mts --deshacer ../privado/tipos-contratos-respaldo.json
```

Simular la extracción. Revisar los conteos y las excepciones antes de aplicar. El extractor sólo inserta claves ausentes. Una carga interrumpida se puede reanudar mientras lo ya insertado coincida con el origen. Una clave inválida o repetida, un contrato distinto o uno exclusivo de la colección bloquean toda la carga antes de escribir (salida 2). Si hay una colisión durante la inserción, la clave existente queda intacta.

La primera verificación satisfactoria registra `contratos-1` en `migraciones_bd`. Desde entonces, una repetición idéntica escribe cero y cualquier diferencia bloquea la importación, incluso si sólo hay registros en el array. Ante un bloqueo, revisar `soloEnOrigen`, `diferentes` y `soloEnDestino`. Conservar la colección y el registro de cierre.

```bash
DB=weprodu_propuesta ../server/node_modules/.bin/tsx extraer-contratos.mts
DB=weprodu_propuesta ../server/node_modules/.bin/tsx extraer-contratos.mts --aplicar
```

Con la verificación en `ok`, desplegar la versión que lee y escribe la colección `contratos`. Los arrays originales quedan congelados. Una vez que entren escrituras nuevas, volver al código previo requiere conciliar esas escrituras antes de restaurar el respaldo. El extractor no sirve para revertir el cambio.

Para recuperar los vínculos borrados (D3, paso 4), simular, revisar los casos para revisión manual y aplicar DESPUÉS de desplegar el código que filtra los vínculos inactivos (`server/src/services/vinculosInactivos.ts`). Aplicado antes, el código anterior los vería como vínculos activos: esas personas volverían a aparecer en sus equipos, sin contratos vivos. Con el código nuevo, anular el último contrato ya deja el vínculo inactivo en vez de borrarlo, así que no aparecen vínculos borrados nuevos.

```bash
DB=weprodu_propuesta ../server/node_modules/.bin/tsx recuperar-vinculos.mts
DB=weprodu_propuesta ../server/node_modules/.bin/tsx recuperar-vinculos.mts --aplicar
```

La prueba de integración crea una base temporal con datos sintéticos en una réplica de MongoDB que escucha en `127.0.0.1`. Elige su propio nombre de base y la elimina al terminar. Desde `server/`, indicando el puerto local, ejecutar

```bash
PUERTO_MONGO_ENSAYO=37195 node --import tsx --test test/contratos-local.test.ts
```
