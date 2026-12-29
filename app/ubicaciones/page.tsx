import type { Metadata } from "next";
import PaginaPortal from "@/components/propiedades/PaginaPortal";
import MapaUbicaciones from "@/components/mapa/MapaUbicaciones";
import { getSiteTextos } from "@/lib/content";
import { getListaValores } from "@/lib/lista-valores";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Ubicación de los lotes en Zona Sur",
  description: "Dónde queda cada barrio de De Nunzio Negocios Inmobiliarios: Guernica, San Vicente, Almirante Brown y Florencio Varela.",
  alternates: { canonical: "/ubicaciones" },
  // Vista previa al compartir el link (WhatsApp, Facebook, etc.)
  openGraph: {
    type: "website",
    locale: "es_AR",
    url: "/ubicaciones",
    siteName: "De Nunzio Negocios Inmobiliarios",
    title: "Conocé las ubicaciones de nuestros proyectos",
    description: "Guernica, San Vicente, Almirante Brown y Florencio Varela. Tocá cada barrio en el mapa y mirá cómo llegar.",
    images: [{ url: "/opengraph-image.jpg", width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Conocé las ubicaciones de nuestros proyectos",
    description: "Guernica, San Vicente, Almirante Brown y Florencio Varela. Tocá cada barrio en el mapa y mirá cómo llegar.",
    images: ["/opengraph-image.jpg"],
  },
};

export default async function UbicacionesPage() {
  const [textos, { barrios }] = await Promise.all([getSiteTextos(), getListaValores()]);
  return (
    <PaginaPortal textos={textos}>
      <h1 className="font-display text-3xl font-bold text-brand-black sm:text-4xl">Dónde queda cada barrio</h1>
      <p className="mb-6 mt-1.5 text-brand-black/65">
        Tocá un pin o un barrio de la lista para ver cómo llegar.{" "}
        <a href="/lista-de-valores.pdf" className="font-semibold text-brand-green-700 hover:underline">
          Ver la lista de valores
        </a>
      </p>
      <MapaUbicaciones barrios={barrios} />
    </PaginaPortal>
  );
}
