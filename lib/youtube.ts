/** Texto que acompaña a cada video de una propiedad en YouTube. */
export function descripcionYoutube(p: { descripcion?: unknown; slug?: unknown }): string {
  const texto = String(p.descripcion ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|h3)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[<>]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return [
    texto.slice(0, 3800),
    "",
    `📍 Ficha completa, fotos y ubicación: https://matulotes.app/propiedades/${p.slug}`,
    "📲 WhatsApp: 11-2742-4512",
    "Seguinos en TikTok: @inmobiliaria.denunzio",
    "",
    "DE NUNZIO NEGOCIOS INMOBILIARIOS · Martillero Público y Corredor Inmobiliario Mat. 7886, Tomo XIV, Folio 149",
  ].join("\n");
}
