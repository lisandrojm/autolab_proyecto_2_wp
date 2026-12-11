/**
 * DÍAS EXTRA Y DÍAS EMPRESA, POR CAMPAÑA (11/12/2026, pedido del usuario: «deben ser a nivel campaña y no más a nivel
 * usuario; moverlos, no borrar todo a cero»).
 *
 * Eran dos campos de la persona (`User.extraVacationDays`, `User.usarDiasEmpresa`) que valían igual para todos los años.
 * Ahora cada campaña tiene los suyos. Se guardan por el AÑO de la campaña, que es el del saldo: todas las campañas de un
 * mismo año reparten el mismo saldo (y sólo una puede estar lanzada), así que no hay dos respuestas posibles.
 *
 * LO QUE YA ESTABA CARGADO SE HEREDA: las campañas que existían al hacer el cambio, y los años hasta 2026, muestran lo de
 * la ficha hasta que alguien lo edite. Las campañas nuevas arrancan sin días extra y sin Días Empresa.
 *
 * Reglas puras, sin base.
 */
export interface DiasDeCampania {
  diasExtra: number;
  usarDiasEmpresa: boolean;
}

/** El día del cambio: lo creado antes hereda lo que estaba en la ficha. */
export const CORTE_DIAS_POR_CAMPANIA = new Date("2026-12-12T03:00:00.000Z");
const ULTIMO_ANIO_HEREDADO = 2026;

export function heredaDeLaFicha(anio: number, campaniasDelAnio: readonly { createdAt?: Date | string | null }[]): boolean {
  if (anio <= ULTIMO_ANIO_HEREDADO) return true;
  return campaniasDelAnio.some((c) => !!c.createdAt && new Date(c.createdAt) < CORTE_DIAS_POR_CAMPANIA);
}

/** Lo cargado en la campaña manda, campo por campo; lo que no se cargó, sale de la ficha si hereda, y si no es cero. */
export function diasDeCampania(
  guardado: { diasExtra?: number | null; usarDiasEmpresa?: boolean | null } | null | undefined,
  ficha: { extraVacationDays?: number | null; usarDiasEmpresa?: boolean | null } | null | undefined,
  hereda: boolean,
): DiasDeCampania {
  return {
    diasExtra: guardado?.diasExtra ?? (hereda ? Number(ficha?.extraVacationDays) || 0 : 0),
    usarDiasEmpresa: guardado?.usarDiasEmpresa ?? (hereda ? !!ficha?.usarDiasEmpresa : false),
  };
}
