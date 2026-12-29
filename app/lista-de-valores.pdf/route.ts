import { getDolarBlue } from "@/lib/dolar";
import { getListaValores } from "@/lib/lista-valores";
import { generarPdfLista } from "@/lib/lista-valores-pdf";

/** La lista se arma con lo que está cargado en el panel (Propiedades → Lista de valores).
 * Los pesos salen del dólar blue venta de DolarHoy, renovado cada 1 hora; si no se puede leer, van solo los dólares. */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Un PDF no puede llevar vista previa propia: a los lectores de enlaces (WhatsApp, Facebook, etc.)
 * se les entrega esta ficha con título e imagen. Las personas siempre reciben el PDF. */
const LECTOR_DE_ENLACES = /^WhatsApp\/|facebookexternalhit|Facebot|Twitterbot|TelegramBot|LinkedInBot/i;
const SITIO = "https://matulotes.app";
const TITULO = "Ubicaciones y precios";
const DESCRIPCION = "Lista de valores de nuestros lotes en Zona Sur, con la ubicación de cada barrio.";
const VISTA_PREVIA = `<!DOCTYPE html><html lang="es-AR"><head><meta charset="utf-8"><title>${TITULO}</title>
<meta name="description" content="${DESCRIPCION}">
<meta property="og:type" content="website">
<meta property="og:locale" content="es_AR">
<meta property="og:site_name" content="De Nunzio Negocios Inmobiliarios">
<meta property="og:url" content="${SITIO}/lista-de-valores.pdf">
<meta property="og:title" content="${TITULO}">
<meta property="og:description" content="${DESCRIPCION}">
<meta property="og:image" content="${SITIO}/opengraph-image.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
</head><body>${TITULO}</body></html>`;

export async function GET(req: Request) {
  if (LECTOR_DE_ENLACES.test(req.headers.get("user-agent") ?? "")) {
    return new Response(VISTA_PREVIA, {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=0, must-revalidate", Vary: "User-Agent" },
    });
  }
  try {
    const [{ barrios, config }, dolar] = await Promise.all([getListaValores(), getDolarBlue({ cadaHora: true })]);
    if (!barrios.length || !config) throw new Error("La lista está vacía.");
    const pdf = await generarPdfLista(barrios, config, dolar, "oscuro");
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="lista-de-valores.pdf"',
        "Cache-Control": "public, max-age=0, must-revalidate",
        Vary: "User-Agent",
      },
    });
  } catch (e) {
    console.error("Lista de valores:", e);
    return new Response("La lista de valores no está disponible en este momento. Consultanos por WhatsApp al 11-2742-4512.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}
