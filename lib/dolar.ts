/** Cotización del dólar blue (valor de venta, el más alto) tomada de DolarHoy. Se renueva cada 1 hora. */
export type DolarBlue = { venta: number; compra: number | null; fecha: string; fuente: string };

const UNA_HORA = 3600;

async function desdeDolarApi(): Promise<DolarBlue | null> {
  // dolarapi.com publica la cotización "blue" que informa DolarHoy.
  const r = await fetch("https://dolarapi.com/v1/dolares/blue", { next: { revalidate: UNA_HORA } });
  if (!r.ok) return null;
  const j = (await r.json()) as { compra?: number; venta?: number; fechaActualizacion?: string };
  if (!j.venta || j.venta <= 0) return null;
  return { venta: j.venta, compra: j.compra ?? null, fecha: j.fechaActualizacion ?? new Date().toISOString(), fuente: "DolarHoy" };
}

async function desdeDolarHoy(): Promise<DolarBlue | null> {
  const r = await fetch("https://dolarhoy.com/cotizacion-dolar-blue", {
    next: { revalidate: UNA_HORA },
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  if (!r.ok) return null;
  const html = await r.text();
  const num = (s?: string) => (s ? Number(s.replace(/\./g, "").replace(",", ".")) : NaN);
  const venta = num(html.match(/Venta<\/div>\s*<div class="value">\$?\s*([\d.,]+)/i)?.[1]);
  const compra = num(html.match(/Compra<\/div>\s*<div class="value">\$?\s*([\d.,]+)/i)?.[1]);
  if (!Number.isFinite(venta) || venta <= 0) return null;
  return { venta, compra: Number.isFinite(compra) ? compra : null, fecha: new Date().toISOString(), fuente: "DolarHoy" };
}

export async function getDolarBlue(): Promise<DolarBlue | null> {
  for (const f of [desdeDolarApi, desdeDolarHoy]) {
    try {
      const d = await f();
      if (d) return d;
    } catch (err) {
      console.error("Dólar blue: no se pudo leer la cotización", err);
    }
  }
  return null;
}
