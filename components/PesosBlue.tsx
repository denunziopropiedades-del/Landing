"use client";

import { useEffect, useState } from "react";

type Dolar = { venta: number; fecha: string };

let pedido: Promise<Dolar | null> | null = null;
function cargarDolar() {
  if (!pedido) {
    pedido = fetch("/api/dolar")
      .then((r) => (r.ok ? (r.json() as Promise<Dolar>) : null))
      .catch(() => null);
  }
  return pedido;
}

const pesos = (n: number) => `$ ${Math.round(n).toLocaleString("es-AR")}`;

/** Muestra el equivalente en pesos de un precio en dólares, al dólar blue venta (DolarHoy), actualizado cada hora. */
export default function PesosBlue({
  usd,
  className = "",
  detalle = true,
  tono = "claro",
}: {
  usd: number | null | undefined;
  className?: string;
  detalle?: boolean;
  tono?: "claro" | "oscuro";
}) {
  const [dolar, setDolar] = useState<Dolar | null>(null);
  useEffect(() => {
    let vivo = true;
    void cargarDolar().then((d) => vivo && setDolar(d));
    return () => {
      vivo = false;
    };
  }, []);
  if (!usd || usd <= 0 || !dolar) return null;
  const hora = new Date(dolar.fecha).toLocaleTimeString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const oscuro = tono === "oscuro";
  return (
    <span className={`mt-1.5 flex flex-col items-start gap-0.5 font-sans ${className}`}>
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-bold leading-none ring-1 ${
          oscuro ? "bg-emerald-500/20 text-emerald-300 ring-emerald-400/50" : "bg-emerald-50 text-emerald-800 ring-emerald-200"
        }`}
        title={`Dólar blue venta $ ${dolar.venta.toLocaleString("es-AR")} (DolarHoy, ${hora} hs)`}
      >
        <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-extrabold tracking-wider ${oscuro ? "bg-emerald-500 text-white" : "bg-emerald-600 text-white"}`}>ARS</span>
        {pesos(usd * dolar.venta)}
      </span>
      {detalle && (
        <span className={`pl-1 text-[10px] font-medium ${oscuro ? "text-emerald-200/70" : "text-brand-black/45"}`}>
          Dólar blue {pesos(dolar.venta)} · DolarHoy {hora} hs
        </span>
      )}
    </span>
  );
}
