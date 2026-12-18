import { type IPdf } from "../../models/Pdf.js";
/**
 * LA PLANTILLA DEL DOCUMENTO DE COMPENSATORIOS (18/12/2026, pedido del usuario: «tiene que ser igual al de pedidos pero
 * creemos uno junto con su plantilla, como vacaciones»). Es una plantilla más (`Pdf`, código «compensatorio»), que se
 * edita en Plantillas | Compensatorios. La primera vez se crea con el mismo texto que tenía el tipo de pedido
 * «Compensatorio»: la autorización y el art. 18 del convenio 634/11.
 */
export declare const PLANTILLA_COMPENSATORIO: {
    name: string;
    title: string;
    usaMembrete: boolean;
    content: string;
};
/** Si el tenant no tiene ninguna con ese código, la crea. El índice único (tenant + código) evita dos a la vez. */
export declare function asegurarPlantillaDeCompensatorio(tenantId: unknown): Promise<void>;
/** La que eligió la configuración, si sigue activa; si no, la del código «compensatorio». null = está desactivada. */
export declare function plantillaDeCompensatorio(tenantId: unknown): Promise<IPdf | null>;
