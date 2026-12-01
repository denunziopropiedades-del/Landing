"use client";

import { useEffect, useRef, useState } from "react";

/** Recuadro para firmar con el dedo o el mouse. Devuelve la firma como PNG (data URL) o null si está vacía. */
export default function PadFirma({ onChange }: { onChange: (png: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const dibujando = useRef(false);
  const trazos = useRef(0);
  const [vacia, setVacia] = useState(true);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ajustar = () => {
      const r = c.getBoundingClientRect();
      const escala = Math.max(2, window.devicePixelRatio || 1);
      c.width = Math.round(r.width * escala);
      c.height = Math.round(r.height * escala);
      const x = c.getContext("2d")!;
      x.setTransform(escala, 0, 0, escala, 0, 0);
      x.lineWidth = 2.6;
      x.lineCap = "round";
      x.lineJoin = "round";
      x.strokeStyle = "#0b1f3a";
    };
    ajustar();
  }, []);

  const punto = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  const inicio = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dibujando.current = true;
    const x = e.currentTarget.getContext("2d")!;
    const [a, b] = punto(e);
    x.beginPath();
    x.moveTo(a, b);
    x.lineTo(a + 0.1, b + 0.1);
    x.stroke();
  };
  const mover = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dibujando.current) return;
    const x = e.currentTarget.getContext("2d")!;
    const [a, b] = punto(e);
    x.lineTo(a, b);
    x.stroke();
    trazos.current++;
  };
  const fin = () => {
    if (!dibujando.current) return;
    dibujando.current = false;
    const c = ref.current;
    if (!c) return;
    const ok = trazos.current > 15;
    setVacia(!ok);
    onChange(ok ? c.toDataURL("image/png") : null);
  };
  const borrar = () => {
    const c = ref.current;
    if (!c) return;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    trazos.current = 0;
    setVacia(true);
    onChange(null);
  };

  return (
    <div>
      <p className="mb-1.5 text-center text-sm font-medium text-slate-700">Firmá dentro del recuadro</p>
      <canvas
        ref={ref}
        onPointerDown={inicio}
        onPointerMove={mover}
        onPointerUp={fin}
        onPointerCancel={fin}
        onPointerLeave={fin}
        className="h-40 w-full touch-none rounded-xl border-2 border-dashed border-slate-400 bg-white"
        style={{ touchAction: "none" }}
        aria-label="Recuadro para firmar"
      />
      <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
        <span>{vacia ? "Usá el dedo (o el mouse) para firmar." : "Firma lista ✓"}</span>
        <button type="button" onClick={borrar} className="rounded-full border border-slate-300 px-3 py-1 font-medium text-slate-600">
          Borrar y firmar de nuevo
        </button>
      </div>
    </div>
  );
}
