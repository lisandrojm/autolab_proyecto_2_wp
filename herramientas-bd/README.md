# herramientas-bd

Scripts sueltos para relevar y copiar la base Mongo. Acompañan a `documentation/propuesta-mejoras-mongo.md`.

```bash
cd herramientas-bd && npm i
```

La conexión va **siempre por variable de entorno**: ningún script tiene credenciales adentro.

| Script | Qué hace | ¿Escribe? |
|---|---|---|
| `perfil.mjs` | Por cada colección: cantidad de documentos, tamaño, índices y validadores, más la frecuencia y los tipos de cada campo (sobre una muestra; `MUESTRA=5000` por defecto). | No |
| `chequeos.mjs` | Consultas puntuales de calidad: campos deprecados, duplicados que impiden índices únicos, huérfanos, formatos de fecha, tamaños. | No |
| `copiar-base.mjs` | Clona `ORIGEN` en `DESTINO` (colecciones con sus opciones, documentos e índices) y deja `_copia_meta`. **No pisa:** aborta si el destino ya tiene colecciones. | Solo en `DESTINO` |

```bash
MONGO_URI='mongodb+srv://…' DB=weprodu_production_integration node perfil.mjs > perfil.json
MONGO_URI='mongodb+srv://…' DB=weprodu_production_integration node chequeos.mjs > chequeos.json
MONGO_URI='mongodb+srv://…' ORIGEN=weprodu_production_integration DESTINO=weprodu_propuesta node copiar-base.mjs
```

Para copiar, el usuario de Mongo necesita `readWrite` sobre la base destino, además de leer el origen.

El plan actual de Atlas no permite `$indexStats`, así que no se puede medir el uso de los índices.

**Ojo con el tope de colecciones.** Atlas Free/Flex admite **500 colecciones en todo el cluster**, sumando todas las bases. La base de producción ocupa 103, así que una copia en el mismo cluster necesita al menos 103 lugares libres. Si el cluster llega a 500, ni producción ni desarrollo pueden crear colecciones nuevas. El 27/11/2026 una copia se cortó en 82 de 103 por ese motivo y se borró para liberar el cluster.
