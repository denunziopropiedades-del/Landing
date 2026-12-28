"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import { nombreCompleto, type BarrioLista } from "@/lib/lista-valores-tipos";

/* eslint-disable @typescript-eslint/no-explicit-any */

type Punto = { slug: string; numero: number; nombre: string; zona: string; medida: string; escritura: string | null; color: string; lat: number; lng: number; maps: string };

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const pin = (u: Punto) =>
  `<svg width="36" height="46" viewBox="0 0 36 46" style="display:block;filter:drop-shadow(0 2px 3px rgba(0,0,0,.4))"><path d="M18 1.5C8.9 1.5 1.5 8.8 1.5 17.8 1.5 29.6 18 44.5 18 44.5s16.5-14.9 16.5-26.7C34.5 8.8 27.1 1.5 18 1.5z" fill="${u.color}" stroke="#fff" stroke-width="2.5"/><text x="18" y="23.5" text-anchor="middle" font-size="16" font-weight="700" fill="#fff" font-family="inherit">${u.numero}</text></svg>`;

const globo = (u: Punto) =>
  `<div style="width:210px;font-family:inherit"><div style="font-size:11px;font-weight:700;color:${u.color}">${esc(u.zona)}</div>
  <div style="margin-top:2px;font-weight:700;font-size:16px;line-height:1.25;color:#0d0d0d">${esc(u.nombre)}</div>
  <div style="margin-top:2px;font-size:13px;color:#555">${esc([u.medida, u.escritura].filter(Boolean).join(" · "))}</div>
  <a href="${esc(u.maps)}" target="_blank" rel="noopener" style="display:block;margin-top:10px;text-align:center;background:#0d0d0d;color:#e6c77a;border-radius:999px;padding:9px 0;font-size:13px;font-weight:700;text-decoration:none">Cómo llegar en Google Maps</a>
  <a href="https://wa.me/5491127424512?text=${encodeURIComponent(`Hola, quiero información de ${u.nombre}`)}" target="_blank" rel="noopener" style="display:block;margin-top:6px;text-align:center;border:1px solid #a8843c;color:#7a5c24;border-radius:999px;padding:8px 0;font-size:13px;font-weight:700;text-decoration:none">Consultar por WhatsApp</a></div>`;

/** Mapa con un pin de color por barrio. Con ?p=slug abre directamente ese barrio. */
export default function MapaUbicaciones({ barrios }: { barrios: BarrioLista[] }) {
  // El número es el mismo que lleva el pin en el PDF: el lugar en la lista.
  const puntos = useMemo<Punto[]>(
    () =>
      barrios.flatMap((b, i) =>
        b.lat == null || b.lng == null
          ? []
          : [{ slug: b.slug, numero: i + 1, nombre: nombreCompleto(b), zona: b.zona, medida: b.medida, escritura: b.escritura, color: b.color, lat: b.lat, lng: b.lng, maps: b.mapsUrl ?? `https://www.google.com/maps?q=${b.lat},${b.lng}` }]
      ),
    [barrios]
  );
  const caja = useRef<HTMLDivElement>(null);
  const div = useRef<HTMLDivElement>(null);
  const mapa = useRef<any>(null);
  const marcas = useRef<Record<string, any>>({});
  const [activo, setActivo] = useState<string | null>(null);
  const [estado, setEstado] = useState<"cargando" | "listo" | "error">("cargando");

  const abrir = useCallback((slug: string) => {
    const u = puntos.find((x) => x.slug === slug);
    const m = mapa.current;
    if (!u || !m) return;
    m.setView([u.lat, u.lng], 15, { animate: false });
    marcas.current[slug]?.openPopup();
    setActivo(slug);
  }, [puntos]);

  const verTodos = useCallback(() => {
    const m = mapa.current;
    if (!m || !puntos.length) return;
    m.closePopup();
    m.fitBounds(puntos.map((u) => [u.lat, u.lng]), { padding: [45, 45], animate: false });
    setActivo(null);
  }, [puntos]);

  useEffect(() => {
    let vivo = true;
    // Leaflet viene sin tipos en este proyecto.
    import("leaflet")
      .then((mod: any) => {
        const L = mod.default ?? mod;
        if (!vivo || !div.current || mapa.current) return;
        const m = L.map(div.current, { scrollWheelZoom: false }).setView([-34.95, -58.38], 10);
        const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        }).addTo(m);
        let fallas = 0;
        osm.on("tileerror", () => {
          if (++fallas !== 4) return;
          m.removeLayer(osm);
          L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "Tiles &copy; Esri" }).addTo(m);
        });
        m.on("click focus", () => m.scrollWheelZoom.enable());
        m.on("mouseout", () => m.scrollWheelZoom.disable());
        for (const u of puntos) {
          marcas.current[u.slug] = L.marker([u.lat, u.lng], {
            icon: L.divIcon({ className: "", iconSize: [36, 46], iconAnchor: [18, 45], popupAnchor: [0, -40], html: pin(u) }),
            title: u.nombre,
            alt: u.nombre,
            riseOnHover: true,
          })
            .bindPopup(globo(u), { maxWidth: 230 })
            .on("click", () => setActivo(u.slug))
            .addTo(m);
        }
        mapa.current = m;
        const pedido = new URLSearchParams(window.location.search).get("p");
        const inicio = () => {
          m.invalidateSize();
          if (pedido && marcas.current[pedido]) abrir(pedido);
          else verTodos();
        };
        inicio();
        setTimeout(() => vivo && inicio(), 500);
        setEstado("listo");
      })
      .catch(() => vivo && setEstado("error"));
    return () => {
      vivo = false;
      mapa.current?.remove();
      mapa.current = null;
      marcas.current = {};
    };
  }, [abrir, verTodos, puntos]);

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
      <div ref={caja} className="scroll-mt-24">
        <div className="relative isolate h-[62vh] min-h-[420px] overflow-hidden rounded-3xl border border-black/10 bg-[#e8e4da]">
          <div ref={div} className="absolute inset-0 z-0" />
          {estado === "cargando" && <p className="absolute inset-0 flex items-center justify-center text-sm text-[#555]">Cargando mapa…</p>}
          {estado === "error" && <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-[#555]">No se pudo cargar el mapa. Probá recargar la página.</p>}
        </div>
      </div>
      <div>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
          {puntos.map((u) => (
            <li key={u.slug}>
              <button
                type="button"
                aria-pressed={activo === u.slug}
                onClick={() => {
                  abrir(u.slug);
                  caja.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                className={`flex w-full items-center gap-3 rounded-2xl border bg-white px-3 py-2 text-left transition ${activo === u.slug ? "border-brand-gold-500" : "border-black/10 hover:border-brand-gold-500"}`}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: u.color }}>
                  {u.numero}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold leading-tight text-brand-black">{u.nombre}</span>
                  <span className="block text-xs text-brand-black/60">{u.zona}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => {
            verTodos();
            caja.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
          className="mt-3 text-sm font-semibold text-brand-green-700 hover:underline"
        >
          Ver todos en el mapa
        </button>
      </div>
    </div>
  );
}
