const DIA = 1440;
const SEMANA = 7 * DIA;
const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;
const aMin = (hhmm) => {
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
};
const aHora = (min) => {
    const m = ((min % DIA) + DIA) % DIA;
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
const diasValidos = (raw) => {
    const d = Array.isArray(raw) ? [...new Set(raw.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))] : [];
    return d.length ? d.sort((a, b) => a - b) : [0, 1, 2, 3, 4, 5, 6];
};
/** [inicio, fin) en minutos desde el domingo 00:00, para el día `dia`; fin puede pasar de la semana (se envuelve al marcar). */
function intervalo(dia, desde, hasta) {
    const a = aMin(desde);
    let b = aMin(hasta);
    if (b <= a)
        b += DIA;
    return [dia * DIA + a, dia * DIA + b];
}
function marcar(semana, [a, b]) {
    for (let m = a; m < b; m++)
        semana[m % SEMANA] = 1;
}
const NOMBRES = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
/** Orden de lectura: lunes primero, domingo al final. */
const ORDEN = [1, 2, 3, 4, 5, 6, 0];
/** «lun–vie», «sáb y dom», «lun, mié, vie», «dom». */
export function textoDeDiasCortos(dias) {
    const enOrden = ORDEN.filter((d) => dias.includes(d));
    const tramos = [];
    for (const d of enOrden) {
        const ultimo = tramos[tramos.length - 1];
        if (ultimo && ORDEN.indexOf(d) === ORDEN.indexOf(ultimo[ultimo.length - 1]) + 1)
            ultimo.push(d);
        else
            tramos.push([d]);
    }
    const partes = tramos.map((t) => (t.length >= 3 ? `${NOMBRES[t[0]]}–${NOMBRES[t[t.length - 1]]}` : t.map((d) => NOMBRES[d]).join(", ")));
    if (partes.length === 1 && tramos[0].length === 2)
        return `${NOMBRES[tramos[0][0]]} y ${NOMBRES[tramos[0][1]]}`;
    return partes.join(", ");
}
/**
 * Los huecos de cobertura, agrupados por días con los mismos huecos. `null` = no se controla (la sede no
 * tiene horario cargado). `[]` = cubre todo.
 */
export function huecosDeCobertura(horarioSede, diasSede, turnos) {
    if (!horarioSede)
        return null;
    if (horarioSede.tipo === "rango" && (!HORA.test(horarioSede.desde) || !HORA.test(horarioSede.hasta)))
        return null;
    const dias = diasValidos(diasSede);
    const cubierto = new Uint8Array(SEMANA);
    for (const t of turnos) {
        if (!HORA.test(t.startTime || "") || !HORA.test(t.endTime || ""))
            continue;
        for (const d of diasValidos(t.days))
            marcar(cubierto, intervalo(d, t.startTime, t.endTime));
    }
    // Por cada día de apertura, sus franjas sin cubrir (dentro de SU ventana, que puede seguir al día siguiente).
    const porDia = new Map();
    for (const d of dias) {
        const [a, b] = horarioSede.tipo === "24hs" ? [d * DIA, d * DIA + DIA] : intervalo(d, horarioSede.desde, horarioSede.hasta);
        const franjas = [];
        let inicio = null;
        let libres = 0;
        for (let m = a; m <= b; m++) {
            const hueco = m < b && !cubierto[m % SEMANA];
            if (hueco)
                libres++;
            if (hueco && inicio == null)
                inicio = m;
            if (!hueco && inicio != null) {
                franjas.push({ desde: aHora(inicio), hasta: aHora(m) });
                inicio = null;
            }
        }
        if (franjas.length)
            porDia.set(d, { franjas, sinTurnos: libres === b - a });
    }
    // Días con los mismos huecos, juntos.
    const grupos = new Map();
    for (const d of ORDEN) {
        const h = porDia.get(d);
        if (!h)
            continue;
        const firma = h.sinTurnos ? "sin" : h.franjas.map((f) => `${f.desde}-${f.hasta}`).join(",");
        const g = grupos.get(firma);
        if (g)
            g.dias.push(d);
        else
            grupos.set(firma, { dias: [d], franjas: h.franjas, sinTurnos: h.sinTurnos, texto: "" });
    }
    return [...grupos.values()].map((g) => ({
        ...g,
        texto: `${textoDeDiasCortos(g.dias)} ${g.sinTurnos ? "sin turnos" : g.franjas.map((f) => `${f.desde}–${f.hasta}`).join(", ")}`,
    }));
}
