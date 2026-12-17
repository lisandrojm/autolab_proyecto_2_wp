/**
 * Días de antigüedad como «X años, Y meses, Z días» (01/12/2026, pedido del usuario). Misma cuenta
 * que la app móvil: año = 365 días, mes = 30. Cero días = «0 días».
 */
export function diasComoAniosMesesDias(totalDias: number): string {
  const total = Math.max(0, Math.floor(totalDias || 0));
  const anios = Math.floor(total / 365);
  const meses = Math.floor((total % 365) / 30);
  const dias = (total % 365) % 30;
  const partes: string[] = [];
  if (anios > 0) partes.push(`${anios} ${anios === 1 ? "año" : "años"}`);
  if (meses > 0) partes.push(`${meses} ${meses === 1 ? "mes" : "meses"}`);
  if (dias > 0 || partes.length === 0) partes.push(`${dias} ${dias === 1 ? "día" : "días"}`);
  return partes.join(", ");
}
