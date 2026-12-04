import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { getPerfilActual } from "@/lib/admin/auth";
import { mapTasacion } from "@/lib/tasador";
import { generarPdfFichaVenta } from "@/lib/tasador-pdf";

export const runtime = "nodejs";

/** Ficha de venta en PDF para enviar a interesados (precio de venta, sin datos internos). ?descargar=1 la baja como archivo. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const perfil = await getPerfilActual();
  if (!perfil || !["administrador", "supervisor"].includes(perfil.rol)) return new NextResponse("No autorizado", { status: 401 });
  const { id } = await params;
  const admin = await getSupabaseAdminClient();
  if (!admin) return new NextResponse("No disponible", { status: 503 });
  const { data } = await admin.from("tasaciones").select("*").eq("id", id).maybeSingle();
  if (!data) return new NextResponse("No encontrado", { status: 404 });
  const pdf = await generarPdfFichaVenta(mapTasacion(data));
  const descargar = new URL(request.url).searchParams.get("descargar") === "1";
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${descargar ? "attachment" : "inline"}; filename="ficha-de-venta.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
