import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { esVideoArchivo } from "@/lib/videos";
import { descripcionYoutube } from "@/lib/youtube";

export const dynamic = "force-dynamic";

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Feed RSS con los videos que se pidieron subir a YouTube desde el panel (últimos 7 días).
 * Zapier lo revisa y sube cada item nuevo al canal. Solo lleva datos que ya son públicos. */
export async function GET() {
  const admin = await getSupabaseAdminClient();
  const desde = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const { data } = admin
    ? await admin
        .from("propiedades")
        .select("id, slug, titulo, descripcion, videos, tipo, localidad, youtube_enviado_en")
        .eq("publicado", true)
        .gte("youtube_enviado_en", desde)
        .order("youtube_enviado_en", { ascending: false })
        .limit(20)
    : { data: [] };

  const items = (data ?? [])
    .map((p) => {
      const video = ((p.videos as string[]) ?? []).find(esVideoArchivo);
      if (!video) return "";
      const link = `https://matulotes.app/propiedades/${p.slug}`;
      const fecha = new Date(String(p.youtube_enviado_en));
      const tags = ["inmobiliaria", "propiedades", "zona sur", String(p.tipo ?? ""), String(p.localidad ?? ""), "De Nunzio"].filter(Boolean).join(",");
      return `<item>
<title>${xml(String(p.titulo).slice(0, 100))}</title>
<link>${xml(link)}</link>
<guid isPermaLink="false">${xml(`${p.id}-${fecha.getTime()}`)}</guid>
<pubDate>${fecha.toUTCString()}</pubDate>
<description>${xml(descripcionYoutube(p))}</description>
<category>${xml(tags)}</category>
<enclosure url="${xml(video)}" type="video/mp4" length="0" />
</item>`;
    })
    .filter(Boolean)
    .join("\n");

  const cuerpo = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
<channel>
<title>De Nunzio Negocios Inmobiliarios · videos para YouTube</title>
<link>https://matulotes.app</link>
<description>Videos de propiedades para publicar en YouTube</description>
${items}
</channel>
</rss>`;
  return new Response(cuerpo, { headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "no-store" } });
}
