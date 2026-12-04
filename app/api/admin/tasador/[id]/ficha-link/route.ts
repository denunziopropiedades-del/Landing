import { NextResponse } from "next/server";
import { getPerfilActual } from "@/lib/admin/auth";
import { urlFicha } from "@/lib/tasador-ficha-link";

export const runtime = "nodejs";

/** Link público de la ficha de venta para mandar a interesados. ?ir=1 abre la página. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const perfil = await getPerfilActual();
  if (!perfil || !["administrador", "supervisor"].includes(perfil.rol)) return new NextResponse("No autorizado", { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse("No encontrado", { status: 404 });
  const url = urlFicha(id);
  if (new URL(request.url).searchParams.get("ir") === "1") return NextResponse.redirect(url);
  return NextResponse.json({ url });
}
