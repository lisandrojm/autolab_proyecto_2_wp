import type { ContractOverviewRow } from "../../api/users";
import type { ConstanciaArcaEnPantalla } from "../../api/projects";

/*
  EN UN SOLO LUGAR, QUÉ ESTÁ DADO DE ALTA EN ARCA Y QUÉ NO (09/11/2026, pedido del usuario). El padrón de
  Contratados mezcla los dos trámites, y cada uno se prueba con algo distinto:

   - ARCA (alta temprana): el alta presentada —por la corrida automática, adoptada al sincronizar, o
     porque está su constancia— y, si la hay, la constancia: su archivo y por dónde va en el circuito.
   - Servicios (constancia de CUIT): no lleva alta. Lo que vale es el JSON del Padrón que confirma el CUIT
     activo, archivado en Dropbox al validar.
*/

/*
  «servicios_sin_validar» (14/11/2026): un Servicios al que todavía no se le validó el CUIT, o que dio
  inactivo. Va aparte de «servicios» (CUIT validado) para poder filtrarlos: a ésos no se les puede facturar.
*/
export type GrupoArca = "con_alta" | "sin_alta" | "sin_confirmar" | "servicios" | "servicios_sin_validar" | "no_corresponde";

/** Lo que la columna necesita de la fila: la del padrón trae además la constancia del ciclo. */
export type FilaConArca = ContractOverviewRow & { constanciaArca?: ConstanciaArcaEnPantalla | null };

export interface SituacionArca {
  grupo: GrupoArca;
  texto: string;
  titulo: string;
  clase: string;
  /** Cuándo se presentó el alta ("" si no se sabe). */
  fecha: string;
  /** Una línea debajo del badge (la solicitud sin aprobar dice qué le falta todavía). */
  detalle?: string;
}

const VERDE = "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400";
const ROJO = "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400";
const AMBAR = "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300";
const GRIS = "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400";

/**
 * La situación ante ARCA de una fila. `tipo` es el trámite del tipo de contrato
 * (`estadoImpositivoDelContrato(...).data.tipoImpositivo`); una solicitud sin aprobar todavía no es un
 * contrato, así que no cuenta ni como alta ni como falta.
 */
export function situacionArca(r: FilaConArca, tipo: string | undefined, o: { pendiente?: boolean; noValidaCuit?: boolean } = {}): SituacionArca {
  const nada = { fecha: "" };
  /*
    LA SOLICITUD SIN APROBAR LO DICE (09/11/2026, pedido del usuario): todavía no hay contrato, así que no se
    pudo dar el alta ni validar nada. No cuenta ni como alta ni como falta para el filtro.
  */
  if (o.pendiente) {
    const detalle = tipo === "alta_temprana_afip" ? "Alta en ARCA: no dada aún" : tipo === "constancia_cuit" && !o.noValidaCuit ? "CUIT: sin validar aún" : "";
    return { ...nada, grupo: "no_corresponde", texto: "Es solicitud", titulo: "Solicitud sin aprobar: todavía no hay contrato", clase: GRIS, detalle };
  }
  if (r.sinCuit) return { ...nada, grupo: "no_corresponde", texto: "Sin CUIT", titulo: "La persona no tiene CUIT/CUIL argentino: no va por ARCA", clase: GRIS };
  if (tipo === "constancia_cuit") {
    if (r.constanciaAfipDropboxSubidaAt) return { ...nada, grupo: "servicios", texto: "CUIT validado", titulo: "Servicios no lleva alta en ARCA. El CUIT figura activo en el Padrón y el JSON quedó archivado en Dropbox.", clase: VERDE };
    /*
      EL TIPO NO VALIDA EL CUIT (09/12/2026, pedido del usuario): con «Valida el CUIT en ARCA antes de Contratos» apagado
      en el tipo de contrato, «CUIT sin validar» + «Validar ARCA» confundía: no hace falta validarlo. Se dice eso, en
      gris, y no cuenta como falta (no entra en el filtro «Servicios: CUIT sin validar»).
    */
    if (o.noValidaCuit) return { ...nada, grupo: "no_corresponde", texto: "No valida CUIT", titulo: "Servicios no lleva alta en ARCA, y este tipo de contrato no valida el CUIT (Configuración → Contratos → «Valida el CUIT en ARCA antes de Contratos» apagado): no hace falta validarlo.", clase: GRIS };
    if (r.constanciaAfipEstado === "inactivo") return { ...nada, grupo: "servicios_sin_validar", texto: "CUIT inactivo", titulo: "Servicios no lleva alta en ARCA, pero el Padrón dice que el CUIT está inactivo.", clase: ROJO };
    return { ...nada, grupo: "servicios_sin_validar", texto: "CUIT sin validar", titulo: "Servicios no lleva alta en ARCA. Falta validar el CUIT en el Padrón: sin eso no se le puede facturar. Se valida con «Validar ARCA», acá o en Trámite impositivo → Constancia de CUIT.", clase: AMBAR };
  }
  if (tipo !== "alta_temprana_afip") return { ...nada, grupo: "no_corresponde", texto: "", titulo: "Este tipo de contrato no tiene trámite en ARCA", clase: "" };

  const a = r.altaArcaPresentada;
  const ciclo = r.constanciaArca;
  const fecha = ciclo?.presentadaEl || (a?.resultado === "presentada" ? a.fecha : "") || "";
  /*
    LAS OPERACIONES DE MODIFICACIONES Y BAJAS (20/11/2026): un alta anulada en ARCA desde WeProdu ya no es un alta
    (ni traba, ni se presenta sola); una baja registrada desde WeProdu se dice junto al alta, con su fecha y su C.B.T.
  */
  if (a?.resultado === "anulada") return { ...nada, grupo: "sin_alta", texto: "Alta anulada en ARCA", titulo: a.motivo || "El alta se anuló en ARCA desde WeProdu. Si corresponde, se puede volver a presentar.", clase: ROJO };
  const b = r.bajaArcaPresentada;
  if (b?.resultado === "presentada" && (ciclo || a?.resultado === "presentada" || r.altaDocumentoUrl)) {
    const fin = String((b.payload as any)?.fechaFin || b.relacion?.fin || "");
    return { grupo: "con_alta", texto: "Alta y baja en ARCA", titulo: `La relación tiene la baja registrada en ARCA desde WeProdu${fin ? ` al ${fin}` : ""}${b.acuse?.cbt ? ` (C.B.T. ${b.acuse.cbt})` : ""}.`, clase: VERDE, fecha };
  }
  // La fila del ciclo nace cuando el alta se presentó; la constancia bajada también lo prueba.
  if (ciclo || a?.resultado === "presentada" || r.altaDocumentoUrl) {
    const como = a?.via === "externa" ? "Hecha a mano en ARCA y adoptada al sincronizar." : a?.via === "verificacion" ? "Ya estaba hecha en ARCA (se encontró al verificar)." : "";
    return { grupo: "con_alta", texto: "Alta en ARCA", titulo: ["El alta está presentada en ARCA.", como].filter(Boolean).join(" "), clase: VERDE, fecha };
  }
  if (a?.resultado === "indeterminado" || a?.resultado === "presentando") {
    return { grupo: "sin_confirmar", texto: "Sin confirmar", titulo: "Se presentó y no se pudo leer el resultado: mirá en ARCA si figura antes de volver a presentarla.", clase: AMBAR, fecha: "" };
  }
  // ARCA no mostró la relación al bajar la constancia: el alta volvió a Trámite impositivo (09/12/2026).
  if (a?.resultado === "fallida" && a.sinConstancia) return { ...nada, grupo: "sin_alta", texto: "Sin constancia en ARCA", titulo: a.motivo || "ARCA no muestra la relación: hay que volver a presentar el alta.", clase: ROJO };
  if (a?.resultado === "fallida") return { ...nada, grupo: "sin_alta", texto: "Rechazada por ARCA", titulo: a.motivo || "ARCA rechazó el alta", clase: ROJO };
  return { ...nada, grupo: "sin_alta", texto: "Sin alta en ARCA", titulo: "No hay alta presentada en ARCA para este contrato", clase: ROJO };
}

/** El orden de la columna al ordenar: primero lo que falta. */
export const ORDEN_GRUPO_ARCA: Record<GrupoArca, number> = { sin_alta: 0, servicios_sin_validar: 1, sin_confirmar: 2, con_alta: 3, servicios: 4, no_corresponde: 5 };

export const OPCIONES_FILTRO_ARCA: { label: string; value: "" | GrupoArca }[] = [
  { label: "Todos", value: "" },
  { label: "Con alta en ARCA", value: "con_alta" },
  { label: "Sin alta en ARCA", value: "sin_alta" },
  { label: "Alta sin confirmar", value: "sin_confirmar" },
  { label: "Servicios: CUIT validado", value: "servicios" },
  { label: "Servicios: CUIT sin validar", value: "servicios_sin_validar" },
];
