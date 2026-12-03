import { fechaISO } from "./contratoVigencia.js";

/*
  LO QUE VA A ARCA NO SE CAMBIA EDITANDO EL CONTRATO (03/12/2026, pedido del usuario). Al editar un contrato
  que ya existe (Configurar Miembro / Editar Miembro) no se tocan el tipo de contrato, el alta, la baja (o los
  días, en los contratos por día), el rol FRAME ni las empresas del contrato y del release: son lo que se
  presentó (o se va a presentar) en ARCA y lo que firma la persona. Otro tipo, otras fechas u otra empresa es
  una renovación o un contrato nuevo.

  Cada campo se bloquea SÓLO si el contrato guardado lo tiene cargado: a un contrato viejo al que le falta
  (FRAME, copias) se le puede completar. El formulario aplica la misma regla (`camposArcaBloqueados` en
  ProjectTeamPage) y devuelve lo guardado tal cual.
*/

const dia = (v: any): string => (v instanceof Date ? v.toISOString().slice(0, 10) : fechaISO(v == null ? "" : String(v)));
const texto = (v: any): string => (v == null ? "" : String(v).trim());
const dias = (v: any): string => (Array.isArray(v) ? v.map(dia).filter(Boolean).sort().join(",") : "");

const CAMPOS: { campo: string; nombre: string; valor: (c: any) => string }[] = [
  { campo: "contrato_id", nombre: "tipo de contrato", valor: (c) => texto(c?.contrato_id) },
  { campo: "fecha_alta_contrato", nombre: "fecha de alta", valor: (c) => dia(c?.fecha_alta_contrato) },
  { campo: "fecha_baja_contrato", nombre: "fecha de baja", valor: (c) => dia(c?.fecha_baja_contrato) },
  { campo: "fechas_trabajadas", nombre: "días que trabaja", valor: (c) => dias(c?.fechas_trabajadas) },
  { campo: "rol_frame_id", nombre: "rol FRAME", valor: (c) => (Number(c?.rol_frame_id) > 0 ? String(Number(c.rol_frame_id)) : "") },
  { campo: "empresaContratoId", nombre: "empresa del contrato", valor: (c) => texto(c?.empresaContratoId) },
  { campo: "empresaReleaseId", nombre: "empresa del release", valor: (c) => texto(c?.empresaReleaseId) },
];

/** Los datos de ARCA que la edición cambiaría (vacío si ninguno). Sólo cuentan los que el contrato guardado tiene cargados. */
export function datosArcaCambiados(previo: any, nuevo: any): string[] {
  return CAMPOS.filter(({ valor }) => {
    const antes = valor(previo);
    return !!antes && antes !== valor(nuevo);
  }).map(({ nombre }) => nombre);
}
