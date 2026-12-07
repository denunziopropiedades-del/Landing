import { NextResponse } from "next/server";
import { getPerfilActual } from "@/lib/admin/auth";
import { generarPdfEnBlanco } from "@/lib/docs-clientes/pdf";
import { condicionesReservaBase } from "@/lib/admin/docs-clientes-actions";

export const runtime = "nodejs";

/** Modelo en blanco para imprimir y completar a mano: ?tipo=reserva | autorizacion_venta */
export async function GET(request: Request) {
  const perfil = await getPerfilActual();
  if (!perfil || !["administrador", "supervisor"].includes(perfil.rol)) return new NextResponse("No autorizado", { status: 401 });
  const tipo = new URL(request.url).searchParams.get("tipo") === "autorizacion_venta" ? "autorizacion_venta" : "reserva";
  const pdf = await generarPdfEnBlanco(tipo, await condicionesReservaBase());
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="modelo-${tipo === "reserva" ? "sena" : "autorizacion-venta"}-en-blanco.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
