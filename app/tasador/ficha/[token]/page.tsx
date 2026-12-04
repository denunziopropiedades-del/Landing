import type { Metadata } from "next";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { INSTITUCION } from "@/lib/docs-clientes/compartido";
import { EncabezadoInstitucional, PieInstitucional } from "@/components/docs-clientes/Institucional";
import { nombrePartido } from "@/lib/zonas";
import { caracteristicas, descripcionInmueble, informeEfectivo, mapTasacion, usd } from "@/lib/tasador";
import { idDeTokenFicha } from "@/lib/tasador-ficha-link";

export const metadata: Metadata = {
  title: "Propiedad en venta",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** Página pública de la ficha de venta, para enviar a interesados, con el botón "Ver informe". */
export default async function FichaVentaPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const id = idDeTokenFicha(token);
  const admin = await getSupabaseAdminClient();
  const { data } = id && admin ? await admin.from("tasaciones").select("*").eq("id", id).maybeSingle() : { data: null };

  if (!data) {
    return (
      <main className="min-h-screen bg-slate-50 pb-12">
        <EncabezadoInstitucional titulo="Enlace no disponible" />
        <p className="mx-auto max-w-md p-6 text-center text-sm text-slate-600">
          Este enlace no existe o fue dado de baja. Escribinos por WhatsApp al {INSTITUCION.whatsapp[0]}.
        </p>
        <PieInstitucional />
      </main>
    );
  }

  const t = mapTasacion(data);
  const inf = informeEfectivo(t);
  const inmueble = descripcionInmueble(t);
  const zona = [t.localidad, nombrePartido(t.partido)].filter(Boolean).join(", ");
  const pdfUrl = `/api/tasador/ficha/${token}/pdf`;
  const lat = t.detalles?.lat;
  const lng = t.detalles?.lng;

  return (
    <main className="min-h-screen bg-slate-50 pb-12">
      <EncabezadoInstitucional titulo="Propiedad en venta" sub={zona} />
      <div className="mx-auto max-w-2xl space-y-5 px-4 pt-6">
        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">En venta</p>
          <p className="text-lg font-bold text-slate-900">{inmueble}</p>
          {zona && <p className="text-sm text-slate-500">{zona}</p>}
          <div className="mt-4 rounded-xl bg-[#0f1b2d] p-4 text-center">
            <p className="text-xs uppercase tracking-widest text-slate-300">Precio de venta</p>
            <p className="mt-1 text-3xl font-bold text-[#6cc72f]">{usd(inf.publicacion)}</p>
          </div>
          <a
            href={pdfUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 block rounded-full bg-[#16294f] px-6 py-3 text-center font-semibold text-white"
          >
            Ver informe
          </a>
          <a href={`${pdfUrl}?descargar=1`} className="mt-2 block rounded-full border border-[#16294f] px-6 py-2.5 text-center text-sm font-semibold text-[#16294f]">
            Descargar PDF
          </a>
        </section>

        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <p className="text-sm font-bold text-slate-900">Características</p>
          <dl className="mt-2 divide-y divide-slate-100 text-sm">
            {caracteristicas(t).map((c) => (
              <div key={c.etiqueta} className="flex justify-between gap-4 py-2">
                <dt className="text-slate-500">{c.etiqueta}</dt>
                <dd className="text-right font-medium text-slate-900">{c.valor}</dd>
              </div>
            ))}
          </dl>
          {lat != null && lng != null && (
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-block text-sm font-semibold text-[#16294f] underline"
            >
              Ver ubicación en Google Maps
            </a>
          )}
        </section>

        <a
          href={`https://wa.me/${INSTITUCION.whatsappIntl}?text=${encodeURIComponent(`Hola, vi el informe de ${inmueble}${zona ? ` en ${zona}` : ""} y quiero más información.`)}`}
          className="block rounded-full bg-[#25d366] px-6 py-3 text-center font-semibold text-white shadow-sm"
        >
          Consultar por WhatsApp
        </a>
        <p className="text-center text-xs text-slate-500">Seguinos en Instagram, Facebook y TikTok: @inmobiliaria.denunzio</p>
      </div>
      <PieInstitucional />
    </main>
  );
}
