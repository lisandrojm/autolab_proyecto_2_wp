/** El día del cambio: lo creado antes hereda lo que estaba en la ficha. */
export const CORTE_DIAS_POR_CAMPANIA = new Date("2026-12-12T03:00:00.000Z");
const ULTIMO_ANIO_HEREDADO = 2026;
export function heredaDeLaFicha(anio, campaniasDelAnio) {
    if (anio <= ULTIMO_ANIO_HEREDADO)
        return true;
    return campaniasDelAnio.some((c) => !!c.createdAt && new Date(c.createdAt) < CORTE_DIAS_POR_CAMPANIA);
}
/** Lo cargado en la campaña manda, campo por campo; lo que no se cargó, sale de la ficha si hereda, y si no es cero. */
export function diasDeCampania(guardado, ficha, hereda) {
    return {
        diasExtra: guardado?.diasExtra ?? (hereda ? Number(ficha?.extraVacationDays) || 0 : 0),
        usarDiasEmpresa: guardado?.usarDiasEmpresa ?? (hereda ? !!ficha?.usarDiasEmpresa : false),
    };
}
