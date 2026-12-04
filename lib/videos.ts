// Convierte un link normal de YouTube o TikTok al formato "embed" que hace falta para
// mostrarlo en un iframe dentro de la galería. Si no es de ninguno de los dos, lo deja igual.
export async function normalizarUrlVideo(url: string): Promise<string> {
  const yt = url.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/
  );
  if (yt) return `https://www.youtube.com/embed/${yt[1]}`;

  let urlTiktok = url;
  if (/vm\.tiktok\.com|vt\.tiktok\.com|tiktok\.com\/t\//.test(url)) {
    // Los links cortos que copia la app de TikTok redirigen a la URL completa con el ID del video.
    try {
      const res = await fetch(url, { redirect: "follow" });
      urlTiktok = res.url;
    } catch {
      // Si falla la resolución del link corto, seguimos con la URL original.
    }
  }
  const tk = urlTiktok.match(/tiktok\.com\/@[\w.-]+\/video\/(\d+)/);
  if (tk) return `https://www.tiktok.com/embed/v2/${tk[1]}`;

  return url;
}

/** Los videos de TikTok son verticales (9:16); los de YouTube, horizontales (16:9). */
export const esVideoVertical = (url: string) => url.includes("tiktok.com");

/** Video subido al Cloudinary propio (archivo .mp4/.mov): se muestra con <video> y se puede subir a YouTube. */
export const esVideoArchivo = (url: string) => /res\.cloudinary\.com\/[^/]+\/video\/upload\//.test(url);
