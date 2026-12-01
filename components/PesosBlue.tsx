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
export default function PesosBlue({ usd, className = "", detalle = true }: { usd: number | null | undefined; className?: string; detalle?: boolean }) {
  const [dolar, setDolar] = useState<Dolar | null>(null);
  useEffect(() => {
    let vivo = true;
    void cargarDolar().then((d) => vivo && setDolar(d));
    return () => {
      vivo = false;
    };
  }, []);
  if (!usd || usd <= 0 || !dolar) return null;
  const hora = new Date(dolar.fecha).toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return (
    <span className={`block text-xs font-medium text-brand-black/55 ${className}`} title={`Dólar blue venta $ ${dolar.venta.toLocaleString("es-AR")} (DolarHoy, ${hora})`}>
      ≈ {pesos(usd * dolar.venta)}
      {detalle && <> · dólar blue {pesos(dolar.venta)}</>}
    </span>
  );
}
