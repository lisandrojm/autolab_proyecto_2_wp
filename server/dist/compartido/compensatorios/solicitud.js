import { asignarFIFO, diasEntre, sumarDias } from "./reglas.js";
const dm = (iso) => iso.split("-").reverse().join("/");
export function normalizarFechas(fechas) {
    return [...new Set((fechas || []).filter((f) => /^\d{4}-\d{2}-\d{2}$/.test(f)))].sort();
}
/** Los bloques de días corridos seguidos. */
export function bloquesDe(fechas) {
    const out = [];
    for (const f of normalizarFechas(fechas)) {
        const ultimo = out[out.length - 1];
        if (ultimo && diasEntre(ultimo[ultimo.length - 1], f) === 1)
            ultimo.push(f);
        else
            out.push([f]);
    }
    return out;
}
export function revisarSolicitud(entrada, opciones = {}) {
    const fechas = normalizarFechas(entrada.fechas);
    const errores = [];
    const avisos = [];
    if (!fechas.length)
        return { errores: ["Elegí al menos un día."], avisos, fechas };
    const minimo = sumarDias(entrada.hoy, entrada.config.avisoMinimoDias);
    if (!opciones.ignorarAviso && fechas[0] < minimo)
        errores.push(`Hay que pedirlo con ${entrada.config.avisoMinimoDias} días de aviso: el primer día posible es el ${dm(minimo)}.`);
    if (fechas[0] <= entrada.hoy && opciones.ignorarAviso)
        errores.push("Los días tienen que ser futuros.");
    for (const b of bloquesDe(fechas))
        if (b.length > entrada.config.maximoContinuoDias)
            errores.push(`Del ${dm(b[0])} al ${dm(b[b.length - 1])} son ${b.length} días seguidos: el máximo es ${entrada.config.maximoContinuoDias}.`);
    for (const f of fechas)
        if (entrada.ocupadas?.[f])
            errores.push(`El ${dm(f)} ya tenés ${entrada.ocupadas[f]}.`);
    // Saldo: FIFO estricto, día por día, descontando lo que ya usaron los días anteriores de esta misma solicitud.
    // Lo pedido antes y todavía sin aprobar va primero: si no, se podía pedir dos veces el mismo día a favor.
    const lotes = entrada.lotes.map((l) => ({ ...l }));
    const sinSaldo = [];
    const reservadas = [...(entrada.reservadas ?? [])].sort();
    for (const [i, f] of [...reservadas, ...fechas].entries()) {
        const { asignaciones, sinCubrir } = asignarFIFO(lotes, 1, f, { estricto: true });
        if (sinCubrir > 0 && i >= reservadas.length)
            sinSaldo.push(f);
        for (const a of asignaciones) {
            const l = lotes.find((x) => x._id === a.movimientoId);
            l.restante = Math.round((l.restante - a.cantidad) * 1000) / 1000;
        }
    }
    if (sinSaldo.length)
        errores.push(`No te alcanzan los días ya disponibles para: ${sinSaldo.map(dm).join(", ")}. Lo generado se puede usar desde la semana siguiente y hasta que vence${reservadas.length ? `, y tenés ${reservadas.length} día(s) pendientes de aprobación` : ""}.`);
    for (const f of fechas) {
        const quienes = entrada.companieros?.[f] ?? [];
        if (quienes.length)
            avisos.push(`El ${dm(f)} ya tiene compensatorio aprobado: ${quienes.join(", ")}.`);
    }
    return { errores, avisos, fechas };
}
/** ¿Todavía la puede cancelar quien la pidió? Hasta N días antes del primer día (0 = hasta el día anterior). */
export function puedeCancelarLaPersona(fechas, hoy, hastaDiasAntes) {
    const primera = normalizarFechas(fechas)[0];
    if (!primera)
        return false;
    return diasEntre(hoy, primera) >= Math.max(1, hastaDiasAntes);
}
