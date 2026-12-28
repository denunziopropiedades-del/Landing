import { getDolarBlue } from "@/lib/dolar";
import { getListaValores } from "@/lib/lista-valores";
import { generarPdfLista } from "@/lib/lista-valores-pdf";

/** La lista se arma con lo que está cargado en el panel (Propiedades → Lista de valores).
 * Los pesos salen del dólar blue venta de DolarHoy, renovado cada 1 hora; si no se puede leer, van solo los dólares. */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const [{ barrios, config }, dolar] = await Promise.all([getListaValores(), getDolarBlue({ cadaHora: true })]);
    if (!barrios.length || !config) throw new Error("La lista está vacía.");
    const pdf = await generarPdfLista(barrios, config, dolar, "oscuro");
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="lista-de-valores.pdf"',
        "Cache-Control": "public, max-age=0, must-revalidate",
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
