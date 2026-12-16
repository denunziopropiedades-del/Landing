import Image from "next/image";
import type { Banner } from "@/types/site";
import { buildWhatsappUrl } from "@/lib/whatsapp";

export default function Banners({ items, numero }: { items: Banner[]; numero?: string }) {
  if (items.length === 0) return null;

  return (
    <section className="bg-brand-cream py-10 sm:py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-6">
          {items.map((banner) => (
            <a
              key={banner.id}
              href={banner.linkUrl ?? buildWhatsappUrl(undefined, numero)}
              target="_blank"
              rel="noopener"
              className="group relative block overflow-hidden rounded-2xl border border-black/5 shadow-sm transition hover:shadow-xl"
            >
              <div className="relative aspect-[16/9] w-full sm:aspect-[3/1]">
                <Image
                  src={banner.imagenUrl}
                  alt={banner.titulo}
                  fill
                  sizes="(min-width: 1280px) 1280px, 100vw"
                  className="object-cover transition duration-500 group-hover:scale-105"
                />
              </div>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
