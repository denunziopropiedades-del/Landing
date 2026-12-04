import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { mapTasacion } from "@/lib/tasador";
import { generarPdfFichaVenta } from "@/lib/tasador-pdf";
import { idDeTokenFicha } from "@/lib/tasador-ficha-link";

export const runtime = "nodejs";

/** PDF público de la ficha de venta (para interesados). ?descargar=1 lo baja como archivo. */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const rate = await checkRateLimit(request, "tasador-ficha-pdf", 30, 600);
  if (!rate.success) return new NextResponse("Demasiadas solicitudes. Probá en unos minutos.", { status: 429 });
  const { token } = await params;
  const id = idDeTokenFicha(token);
  if (!id) return new NextResponse("El enlace no es válido.", { status: 404 });
  const admin = await getSupabaseAdminClient();
  if (!admin) return new NextResponse("No disponible", { status: 503 });
  const { data } = await admin.from("tasaciones").select("*").eq("id", id).maybeSingle();
  if (!data) return new NextResponse("El enlace no es válido.", { status: 404 });
  const pdf = await generarPdfFichaVenta(mapTasacion(data));
  const descargar = new URL(request.url).searchParams.get("descargar") === "1";
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${descargar ? "attachment" : "inline"}; filename="ficha-de-venta.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
