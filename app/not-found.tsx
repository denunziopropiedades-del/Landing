import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Página no encontrada",
  robots: { index: false, follow: true },
};

const LINKS: [string, string][] = [
  ["/desarrollos", "Desarrollos y lotes en cuotas"],
  ["/comprar", "Propiedades en venta"],
  ["/alquilar", "Alquileres"],
  ["/campos", "Campos"],
  ["/tasador", "Tasá tu propiedad"],
  ["/notas", "Notas y guías"],
];

export default function NotFound() {
  return (
    <main className="flex min-h-[70vh] flex-col items-center justify-center bg-brand-black px-6 py-16 text-center text-white">
      <p className="font-display text-3xl font-black">
        Matu<span className="text-brand-green-500">Lotes</span>
      </p>
      <h1 className="mt-6 font-display text-4xl font-bold sm:text-5xl">Esta página ya no está disponible</h1>
      <p className="mt-4 max-w-xl text-white/75">
        Puede que la propiedad se haya vendido o que el link haya cambiado. Mirá lo que tenemos hoy disponible:
      </p>
      <nav className="mt-8 grid w-full max-w-xl gap-3 sm:grid-cols-2">
        {LINKS.map(([href, texto]) => (
          <Link key={href} href={href} className="rounded-2xl bg-white/10 px-5 py-3 font-semibold hover:bg-white/20">
            {texto}
          </Link>
        ))}
      </nav>
      <a
        href="https://wa.me/5491127424512"
        className="mt-8 rounded-full bg-brand-green-500 px-6 py-3 font-bold text-brand-black"
      >
        Consultanos por WhatsApp: 11-2742-4512
      </a>
      <p className="mt-6 text-sm text-white/60">De Nunzio Negocios Inmobiliarios · Mat. 7886 · Tomo XIV · Folio 149 · matulotes.app</p>
    </main>
  );
}
