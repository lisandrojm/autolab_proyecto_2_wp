import { PlanillaJornaleros } from "../utils/planillaJornaleros.js";
/**
  Corre `k` filas las referencias A1 de la propia hoja desde la fila `desde` (las de otra hoja, `Reporte!…`,
  quedan). Un rango que empieza antes y termina justo arriba de `desde` (`E14:E22`, la tabla 1) se estira.
  Lo que está entre comillas (textos de las fórmulas) no se toca.
*/
export declare const correrRefs: (expr: string, desde: number, k: number) => string;
export declare function generarXlsxJornaleros(plantilla: Buffer, p: PlanillaJornaleros): Promise<Buffer>;
