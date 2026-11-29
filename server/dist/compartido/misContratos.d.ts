/**
 * «MIS CONTRATOS» EN LA APP (29/11/2026, pedido del usuario): todos los contratos de la persona, en todos sus
 * proyectos (también los que ya no rigen), cada uno con si está vigente o no. Lo arma el server
 * (`GET /profile/contratos`) y lo muestra la app; acá vive la regla para que no haya dos.
 *
 * Vigente = la misma regla que `esContratoVigente` (estado VIGENTE, ya empezó y no terminó). Un contrato
 * anulado no se lista: es una lápida, no un contrato que la persona tuvo.
 */
export interface MiContrato {
    id: string;
    proyecto: string;
    cliente: string;
    /** El tipo de contrato (del catálogo, o el nombre que trae el contrato si no se resuelve). */
    tipo: string;
    empresa: string;
    rol: string;
    area: string;
    /** YYYY-MM-DD, o "" si no tiene. */
    alta: string;
    baja: string;
    vigente: boolean;
    /** Por qué no está vigente o desde cuándo rige: «Desde el 01/03/2026», «Terminó el 30/06/2026», «Empieza el 01/12/2026». */
    detalle: string;
    turno?: string;
    /** «18:00 a 00:00», o "" si no tiene. */
    horario?: string;
    sede?: string;
    modalidad?: string;
    /** Días de la semana (0 = domingo … 6 = sábado) y si rota entre ellos. */
    diasSemana?: number[];
    diasRotativos?: boolean;
    /** Jornadas totales del contrato (no por semana), si las tiene. */
    jornadas?: number | null;
    reemplazo?: boolean;
    /** Cuándo se cargó en la plataforma (YYYY-MM-DD). */
    cargado?: string;
    /** Cuándo se pidió (la solicitud de contratación), si salió de una (YYYY-MM-DD). */
    solicitado?: string;
}
/**
 * LA FECHA DE LA SOLICITUD, DE SU ID (29/11/2026, pedido del usuario: «falta la fecha de solicitud»). La solicitud
 * es un documento que se borra al aprobarse (se funde con la persona), pero el contrato guarda su `solicitudId`, y un
 * ObjectId lleva adentro el segundo en que se creó. Día en hora argentina (UTC−3), YYYY-MM-DD; "" si no es un id.
 */
export declare function fechaDeSolicitud(solicitudId: unknown): string;
/** «Lun a Sáb», «Lun, Mié y Vie» (en orden de lunes a domingo). */
export declare function textoDiasSemana(dias: number[] | null | undefined): string;
/** «2026-03-01T03:00:00.000Z» / «2026-03-01» / Date → «2026-03-01» (o "" si no es una fecha). */
export declare function fechaDelContrato(valor: unknown): string;
export declare function estadoDeMiContrato(c: {
    estadoContrato?: unknown;
    alta: string;
    baja: string;
}, hoy: string): {
    vigente: boolean;
    detalle: string;
};
/** Los vigentes primero; dentro de cada grupo, el que empezó (o empieza) más tarde arriba. */
export declare function ordenarMisContratos<T extends Pick<MiContrato, "vigente" | "alta">>(lista: T[]): T[];
