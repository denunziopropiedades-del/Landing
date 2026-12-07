import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { getPerfilActual } from "@/lib/admin/auth";
import { BUCKET } from "@/lib/docs-clientes/core";

export const runtime = "nodejs";

/** Foto o PDF del documento firmado en papel, para verlo desde el panel. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const perfil = await getPerfilActual();
  if (!perfil || !["administrador", "supervisor"].includes(perfil.rol)) return new NextResponse("No autorizado", { status: 401 });
  const { id } = await params;
  const admin = await getSupabaseAdminClient();
  if (!admin) return new NextResponse("No disponible", { status: 503 });
  const { data } = await admin.from("doc_emitidos").select("numero, escaneo_path").eq("id", id).maybeSingle();
  if (!data?.escaneo_path) return new NextResponse("No hay copia firmada cargada", { status: 404 });
  const { data: blob, error } = await admin.storage.from(BUCKET).download(data.escaneo_path);
  if (error || !blob) return new NextResponse("No se pudo leer el archivo", { status: 404 });
  const ext = data.escaneo_path.split(".").pop() ?? "";
  return new NextResponse(new Uint8Array(await blob.arrayBuffer()), {
    headers: {
      "Content-Type": blob.type || (ext === "pdf" ? "application/pdf" : "image/jpeg"),
      "Content-Disposition": `inline; filename="${data.numero}-firmado.${ext}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
