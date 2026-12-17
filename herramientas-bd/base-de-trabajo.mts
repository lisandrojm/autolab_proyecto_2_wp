/*
  CONTRA QUÉ BASE CORRE UNA HERRAMIENTA.

  Durante el ensayo las herramientas se negaban a tocar producción, y las que escriben identidades exigían
  además el manifiesto de una copia (`_copia_meta`). Para la migración real hay que correrlas contra
  producción, pero sólo a propósito: el operador lo confirma nombrando la base en una variable aparte,

    CONFIRMO_PRODUCCION=weprodu_production_integration

  Sin esa confirmación, producción sigue rechazada y las de identidades siguen pidiendo el manifiesto.
*/
export const PRODUCCION = 'weprodu_production_integration';

/** La confirmación explícita de que se quiere trabajar sobre producción. */
export const produccionConfirmada = (db?: string): boolean => db === PRODUCCION && process.env.CONFIRMO_PRODUCCION === PRODUCCION;

/** `true` si la base no se puede usar: producción sin la confirmación. */
export const baseNoPermitida = (db?: string): boolean => db === PRODUCCION && !produccionConfirmada(db);
