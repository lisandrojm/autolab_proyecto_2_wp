/**
 * «MIS CONTRATOS» EN LA APP (29/11/2026, pedido del usuario): todos los contratos de la persona, en todos sus
 * proyectos (también los que ya no rigen), cada uno con si está vigente o no. Lo arma el server
 * (`GET /profile/contratos`) y lo muestra la app; acá vive la regla para que no haya dos.
 *
 * Vigente = la misma regla que `esContratoVigente` (estado VIGENTE, ya empezó y no terminó). Un contrato
 * anulado no se lista: es una lápida, no un contrato que la persona tuvo.
 */
/**
 * LA FECHA DE LA SOLICITUD, DE SU ID (29/11/2026, pedido del usuario: «falta la fecha de solicitud»). La solicitud
 * es un documento que se borra al aprobarse (se funde con la persona), pero el contrato guarda su `solicitudId`, y un
 * ObjectId lleva adentro el segundo en que se creó. Día en hora argentina (UTC−3), YYYY-MM-DD; "" si no es un id.
 */
export function fechaDeSolicitud(solicitudId) {
    const hex = String(solicitudId || "");
    if (!/^[0-9a-f]{24}$/i.test(hex))
        return "";
    const ms = parseInt(hex.slice(0, 8), 16) * 1000 - 3 * 3600 * 1000;
    return new Date(ms).toISOString().slice(0, 10);
}
const DIAS_CORTOS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
/** «Lun a Sáb», «Lun, Mié y Vie» (en orden de lunes a domingo). */
export function textoDiasSemana(dias) {
    const orden = [1, 2, 3, 4, 5, 6, 0];
    const d = orden.filter((x) => (dias || []).includes(x));
    if (d.length === 0)
        return "";
    if (d.length === 7)
        return "Todos los días";
    const corrido = d.length >= 3 && d.every((x, i) => i === 0 || orden.indexOf(x) === orden.indexOf(d[i - 1]) + 1);
    if (corrido)
        return `${DIAS_CORTOS[d[0]]} a ${DIAS_CORTOS[d[d.length - 1]]}`;
    const n = d.map((x) => DIAS_CORTOS[x]);
    return n.length === 1 ? n[0] : `${n.slice(0, -1).join(", ")} y ${n[n.length - 1]}`;
}
/** «2026-03-01T03:00:00.000Z» / «2026-03-01» / Date → «2026-03-01» (o "" si no es una fecha). */
export function fechaDelContrato(valor) {
    if (!valor)
        return "";
    if (valor instanceof Date)
        return Number.isNaN(valor.getTime()) ? "" : valor.toISOString().slice(0, 10);
    const s = String(valor).trim();
    return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : "";
}
const dma = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
export function estadoDeMiContrato(c, hoy) {
    const empezo = !!c.alta && c.alta <= hoy;
    const termino = !!c.baja && c.baja < hoy;
    if (c.estadoContrato === "VIGENTE" && empezo && !termino)
        return { vigente: true, detalle: c.baja ? `Del ${dma(c.alta)} al ${dma(c.baja)}` : `Desde el ${dma(c.alta)}` };
    if (termino)
        return { vigente: false, detalle: `Terminó el ${dma(c.baja)}` };
    if (c.alta && c.alta > hoy)
        return { vigente: false, detalle: `Empieza el ${dma(c.alta)}` };
    return { vigente: false, detalle: c.alta ? `Desde el ${dma(c.alta)}` : "" };
}
/** Los vigentes primero; dentro de cada grupo, el que empezó (o empieza) más tarde arriba. */
export function ordenarMisContratos(lista) {
    return [...lista].sort((a, b) => (a.vigente === b.vigente ? b.alta.localeCompare(a.alta) : a.vigente ? -1 : 1));
}
