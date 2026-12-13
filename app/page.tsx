import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ClipboardCheck, KeyRound, LayoutGrid, Scale, Wheat } from "lucide-react";
import Navbar from "@/components/Navbar";
import Banners from "@/components/Banners";
import ProyectoCard from "@/components/ProyectoCard";
import Testimonios from "@/components/Testimonios";
import Faq from "@/components/Faq";
import Contacto from "@/components/Contacto";
import Footer from "@/components/Footer";
import IntroPortada from "@/components/IntroPortada";
import { Horizonte, Isotipo } from "@/components/CiudadNoche";
import BuscadorPropiedades from "@/components/propiedades/BuscadorPropiedades";
import ZonasGrid from "@/components/propiedades/ZonasGrid";
import PropiedadCard from "@/components/propiedades/PropiedadCard";
import { getBanners, getFaqs, getProyectos, getSiteTextos, getTestimonios } from "@/lib/content";
import { getConteoPorPartido, getPropiedades } from "@/lib/propiedades";
import { getPuntosMapa } from "@/lib/mapa";
import MapaPuntos from "@/components/mapa/MapaPuntos";

export const revalidate = 60;

// La portada declara su URL canónica para que Google no la duplique con otros dominios (ej. *.vercel.app).
export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default async function PortalHome() {
  // Portada limpia: solo lo marcado como destacado. El resto está en Comprar, Alquilar, Campos y Desarrollos.
  const [proyectos, testimonios, faqs, banners, textos, destacadas, conteo, puntos] = await Promise.all([
    getProyectos(),
    getTestimonios(),
    getFaqs(),
    getBanners(),
    getSiteTextos(),
    getPropiedades({ destacadas: true, limite: 8 }),
    getConteoPorPartido(),
    getPuntosMapa(),
  ]);

  const desarrollos = proyectos.filter((p) => p.destacado).slice(0, 3);

  return (
    <>
      <IntroPortada />
      <Navbar numero={textos.whatsappNumero} />
      <main>
        {/* Portada "Ciudad de noche": el logo grande sobre la ciudad con las ventanas encendidas, y el buscador */}
        <section id="inicio" className="relative overflow-hidden bg-brand-black">
          <div className="pointer-events-none absolute inset-x-0 bottom-0" aria-hidden>
            <Horizonte alto={300} semilla={41} />
          </div>
          <div className="relative mx-auto flex max-w-7xl flex-col items-center px-4 pb-[340px] pt-28 text-center sm:px-6 sm:pt-32 lg:px-8">
            <Isotipo ancho={118} />
            <p className="mt-5 pl-[0.6em] text-[13px] font-medium uppercase tracking-[0.6em] text-brand-gold-400 sm:text-[15px]">Inmobiliaria</p>
            <p className="mt-1 font-display text-6xl font-bold leading-none tracking-[0.03em] text-brand-gold-500 sm:text-8xl lg:text-[112px]">DE NUNZIO</p>
            <div className="mt-4 flex items-center gap-4">
              <span className="h-px w-10 bg-brand-gold-500 sm:w-20" />
              <span className="text-[11px] uppercase tracking-[0.4em] text-brand-gold-400 sm:text-sm">Negocios Inmobiliarios</span>
              <span className="h-px w-10 bg-brand-gold-500 sm:w-20" />
            </div>
            <p className="mt-5 border border-brand-gold-500 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-gold-500 sm:text-xs">
              Martillero Público · Mat. 7886 · Tomo XIV · Folio 149
            </p>
            <h1 className="mt-8 max-w-3xl font-display text-3xl font-semibold leading-tight text-white sm:text-4xl">
              Tu próxima propiedad, <span className="italic text-brand-gold-500">en tu zona.</span>
            </h1>
            <p className="mt-3 max-w-2xl text-lg text-white/75">
              ¿Querés comprar, vender o alquilar? <span className="font-semibold text-brand-gold-400">Consultanos sin compromiso.</span>
            </p>
            <div className="mt-8 w-full max-w-5xl text-left">
              <BuscadorPropiedades />
            </div>
          </div>
        </section>

        {/* Accesos rápidos por categoría */}
        <section className="border-y border-brand-gold-500/30 bg-brand-cream">
          <nav aria-label="Categorías" className="mx-auto flex max-w-7xl flex-wrap justify-center gap-3 px-4 py-6 sm:px-6 lg:px-8">
            {[
              ["/comprar", "Comprar"],
              ["/alquilar", "Alquilar"],
              ["/desarrollos", "Lotes y desarrollos"],
              ["/campos", "Campos"],
              ["/tasaciones", "Tasaciones"],
              ["/propietarios", "Vendé o alquilá tu propiedad"],
            ].map(([href, label]) => (
              <Link
                key={href}
                href={href}
                className="inline-flex min-h-11 items-center border border-brand-gold-500 px-5 text-sm tracking-wide text-white transition hover:bg-brand-gold-500 hover:text-brand-black"
              >
                {label}
              </Link>
            ))}
          </nav>
        </section>

        <Banners items={banners} numero={textos.whatsappNumero} />

        {/* Zonas */}
        <section className="bg-brand-cream py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-green-700">Explorá por zona</p>
                <h2 className="mt-1.5 font-display text-3xl font-bold text-brand-black sm:text-4xl">
                  Las 4 zonas del Departamento Judicial La Plata
                </h2>
                <p className="mt-1.5 text-brand-black/65">Agrupamos los 14 partidos de la jurisdicción del Colegio de Martilleros de La Plata.</p>
              </div>
              <Link href="/zonas" className="font-semibold text-brand-green-700 hover:underline">
                Ver todas las zonas →
              </Link>
            </div>
            <div className="mt-8">
              <ZonasGrid conteo={conteo} />
            </div>
          </div>
        </section>

        {/* Propiedades destacadas */}
        {destacadas.length > 0 && (
          <section className="bg-brand-cream pb-16 sm:pb-20">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <h2 className="font-display text-3xl font-bold text-brand-black">Propiedades destacadas</h2>
                <div className="flex gap-2 text-sm font-semibold">
                  <Link href="/comprar" className="rounded-full border border-black/10 bg-white px-4 py-2 hover:border-black/40">
                    En venta
                  </Link>
                  <Link href="/alquilar" className="rounded-full border border-black/10 bg-white px-4 py-2 hover:border-black/40">
                    En alquiler
                  </Link>
                </div>
              </div>
              <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {destacadas.map((p) => (
                  <PropiedadCard key={p.id} propiedad={p} />
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Mapa */}
        {puntos.length > 0 && (
          <section className="bg-brand-cream pb-16 sm:pb-20">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-green-700">Mapa</p>
                  <h2 className="mt-1.5 font-display text-3xl font-bold text-brand-black">Dónde están nuestras propiedades</h2>
                </div>
                <Link href="/mapa" className="font-semibold text-brand-green-700 hover:underline">
                  Ver mapa completo →
                </Link>
              </div>
              <MapaPuntos puntos={puntos} alto={460} compacto />
            </div>
          </section>
        )}

        {/* Campos */}
        <section className="bg-brand-cream pb-16 sm:pb-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="rounded-[28px] bg-gradient-to-br from-[#f3ead2] to-[#e3ecd2] p-6 sm:p-10">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[#6b5a2a]">
                    <Wheat className="h-4 w-4" /> Campos
                  </p>
                  <h2 className="mt-1.5 font-display text-3xl font-bold text-brand-black">Campos en venta y arrendamiento</h2>
                  <p className="mt-1.5 max-w-2xl text-brand-black/65">
                    Agrícolas, ganaderos, mixtos y chacras. Precio por hectárea o total, y arrendamientos por campaña.
                  </p>
                </div>
                <div className="flex gap-2 text-sm font-semibold">
                  <Link href="/campos?operacion=venta" className="rounded-full bg-[#5c4a1c] px-4 py-2 text-white hover:brightness-110">
                    En venta
                  </Link>
                  <Link href="/campos?operacion=alquiler" className="rounded-full border border-black/10 bg-white px-4 py-2 hover:border-black/40">
                    Arrendamiento
                  </Link>
                </div>
              </div>
              <div className="mt-6 flex flex-col items-start gap-3 rounded-2xl bg-white/70 p-5 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-brand-black/75">
                  ¿Tenés un campo para vender o arrendar en Lobos, Monte, Saladillo, Roque Pérez, Cañuelas o la Ribera?
                </p>
                <Link href="/tasaciones" className="shrink-0 rounded-full bg-brand-black px-5 py-2.5 text-sm font-bold text-white">
                  Pedí tu tasación
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Desarrollos */}
        <section id="desarrollos" className="bg-brand-black py-16 text-white sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-gold-500 px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-brand-black">
                  <LayoutGrid className="h-3.5 w-3.5" /> Desarrollos
                </span>
                <h2 className="mt-3 font-display text-3xl font-bold sm:text-4xl">Lotes con escritura garantizada</h2>
                <p className="mt-1.5 text-white/65">Loteos con financiación propia en las zonas de mayor crecimiento.</p>
              </div>
              <Link
                href="/desarrollos"
                className="inline-flex items-center gap-2 rounded-full bg-brand-gold-500 px-6 py-3 font-semibold text-brand-black transition hover:bg-brand-gold-400"
              >
                Ver todos los desarrollos
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            {desarrollos.length > 0 && (
              <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {desarrollos.map((p) => (
                  <ProyectoCard key={p.id} proyecto={p} />
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Respaldo */}
        <section className="bg-brand-cream py-14">
          <div className="mx-auto grid max-w-7xl gap-4 px-4 sm:px-6 md:grid-cols-3 lg:px-8">
            {[
              {
                icono: Scale,
                titulo: "Martillero Público colegiado",
                texto: "Matías De Nunzio, Colegio de Martilleros y Corredores Públicos del Depto. Judicial La Plata.",
                href: "/zonas",
              },
              {
                icono: ClipboardCheck,
                titulo: "Tasamos tu propiedad",
                texto: "¿Querés vender o alquilar? Te hacemos la tasación y la publicamos en tu zona.",
                href: "/tasaciones",
              },
              {
                icono: KeyRound,
                titulo: "Alquileres con contrato",
                texto: "Casas y departamentos en alquiler con asesoramiento de la inmobiliaria.",
                href: "/alquilar",
              },
            ].map(({ icono: Icono, titulo, texto, href }) => (
              <Link key={titulo} href={href} className="flex gap-4 rounded-2xl border border-black/5 bg-white p-5 transition hover:shadow-md">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-green-700/10 text-brand-green-700">
                  <Icono className="h-5 w-5" />
                </span>
                <span>
                  <span className="block font-bold text-brand-black">{titulo}</span>
                  <span className="mt-1 block text-sm text-brand-black/65">{texto}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* De la consulta a la escritura */}
        <section className="bg-brand-black py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.3em] text-brand-gold-500">
              <span className="h-px w-8 bg-brand-gold-500" /> Cómo trabajamos
            </p>
            <h2 className="mt-3 font-display text-4xl font-semibold text-white sm:text-5xl">De la consulta a la escritura</h2>
            <div className="relative mt-10">
              <div className="absolute inset-x-0 top-2.5 h-px bg-brand-gold-500" aria-hidden />
              <ol className="relative grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ["Consulta", "Nos contás qué buscás y te mostramos opciones reales."],
                  ["Visita sin compromiso", "Lo recorrés en persona: no es lo mismo en foto que en vivo."],
                  ["Reserva", "Reserva y documentación revisadas por un martillero matriculado."],
                  ["Escritura", "Te acompañamos hasta la firma y la entrega."],
                ].map(([titulo, texto], i) => (
                  <li key={titulo} className="relative pt-9">
                    <span className="absolute top-0 h-5 w-5 border border-brand-gold-500 bg-brand-gold-500/40" aria-hidden />
                    <span className="font-display text-4xl text-brand-gold-500">{String(i + 1).padStart(2, "0")}</span>
                    <p className="mt-1 text-lg font-medium text-white">{titulo}</p>
                    <p className="mt-1.5 text-white/65">{texto}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        <div id="testimonios">
          <Testimonios testimonios={testimonios} />
        </div>
        <Faq faqs={faqs} />
        <Contacto textos={textos} />
      </main>
      <Footer textos={textos} />
    </>
  );
}
