import { Camera, Music2, PlayCircle, Star, ThumbsUp } from "lucide-react";

/** Redes oficiales de De Nunzio Negocios Inmobiliarios. */
export const REDES = [
  { nombre: "Instagram", usuario: "@inmobiliariadenunzio", href: "https://www.instagram.com/inmobiliariadenunzio", color: "bg-gradient-to-r from-[#f58529] via-[#dd2a7b] to-[#8134af]", Icono: Camera },
  { nombre: "Facebook", usuario: "Inmobiliaria De Nunzio", href: "https://www.facebook.com/profile.php?id=61582453469204", color: "bg-[#1877F2]", Icono: ThumbsUp },
  { nombre: "TikTok", usuario: "@inmobiliaria.denunzio", href: "https://www.tiktok.com/@inmobiliaria.denunzio", color: "bg-[#111111] ring-1 ring-white/20", Icono: Music2 },
  { nombre: "YouTube", usuario: "@inmobiliaria.denunzio", href: "https://www.youtube.com/@inmobiliaria.denunzio", color: "bg-[#FF0000]", Icono: PlayCircle },
  { nombre: "Google", usuario: "Calificanos ★★★★★", href: "https://g.page/r/Ceg4IKe9XuNhEBM/review", color: "bg-[#0D0D0D] ring-1 ring-[#C9A24A]", Icono: Star },
] as const;

export default function RedesSociales({ titulo = "Seguinos en nuestras redes", subtitulo = "Novedades, lotes nuevos y oportunidades antes que nadie." }: { titulo?: string; subtitulo?: string }) {
  return (
    <div className="mx-auto mb-8 max-w-3xl rounded-2xl bg-white/5 px-5 py-6 ring-1 ring-white/10">
      <p className="font-display text-lg font-bold text-white">{titulo}</p>
      {subtitulo && <p className="mt-1 text-[13px] text-white/60">{subtitulo}</p>}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {REDES.map(({ nombre, usuario, href, color, Icono }) => (
          <a
            key={nombre}
            href={href}
            target="_blank"
            rel="noopener"
            className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg ${color}`}
          >
            <Icono className="h-5 w-5 shrink-0" aria-hidden />
            <span className="min-w-0 leading-tight">
              <span className="block text-sm font-bold">{nombre}</span>
              <span className="block truncate text-[11px] text-white/80">{usuario}</span>
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}
