/**
 * DESHACE EL ACUSE DE RECIBO DE LA INVITACIÓN DE UNA PERSONA EN UNA CAMPAÑA DE VACACIONES (27/11/2026): el recibo
 * vuelve a «No» y, si estaba en «Acusó recibo», el estado vuelve a «Invitado». No borra nada: queda anotado en el
 * historial. Pensado para volver a probar el flujo del empleado, o si la persona dice que no acusó.
 *
 * Sólo mientras todavía puede elegir («Invitado», «Acusó recibo» o «Propuesta rechazada»): si ya propuso fechas, el
 * acuse es parte de la propuesta y no se toca (se niega).
 *
 *   ./node_modules/.bin/dotenv -e .env.production -- ./node_modules/.bin/tsx src/scripts/deshacerAcuseInvitacion.ts \
 *       (--invitacion <invId> | --nombre <texto>) [--campania <campaniaId>] [--commit]
 *
 * Sin --campania usa la única campaña lanzada (si hay más de una, hay que decir cuál). En seco por defecto.
 */
export {};
