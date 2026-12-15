/**
 * ¿EL NOMBRE DE LA SOLICITUD ES EL DE LA PERSONA A LA QUE APUNTA? (15/12/2026)
 *
 * Una solicitud guarda dos cosas de quién es: el nombre (`metadata.fullName`, lo que se lee en todas las
 * pantallas) y la persona (`metadata.solicitudUserId`, a cuya ficha va el contrato al aprobar). Un bug de
 * la app las separó: 13 solicitudes decían «OCTAVIO MARMOL» y apuntaban a otra persona, y el contrato se
 * escribió en la ficha equivocada sin que nadie lo viera. Esto es el control que lo frena.
 *
 * Compara PALABRAS, sin tildes ni mayúsculas ni orden, y alcanza con que las del nombre más corto estén
 * todas en el otro: «Muñoz Loto, Rodrigo» coincide con «RODRIGO ALEJANDRO MUNOZ LOTO». Un nombre vacío
 * no se puede comparar y no frena (solicitudes viejas sin nombre).
 */
const palabras = (t: unknown) =>
  new Set(
    String(t ?? "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase()
      .match(/[A-Z]{2,}/g) || [],
  );

export function nombresCoinciden(a: unknown, b: unknown): boolean {
  const [x, y] = [palabras(a), palabras(b)];
  if (!x.size || !y.size) return true;
  const [chico, grande] = x.size <= y.size ? [x, y] : [y, x];
  return [...chico].every((p) => grande.has(p));
}

/** El nombre con que se muestra una persona o una solicitud. */
export const nombreParaComparar = (u: any): string => String(u?.metadata?.fullName || "").trim() || `${u?.firstName || ""} ${u?.lastName || ""}`.trim();
