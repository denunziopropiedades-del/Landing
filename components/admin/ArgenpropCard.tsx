"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { actualizarPerfilArgenpropAction, sincronizarArgenpropAction, type EstadoArgenprop } from "@/lib/admin/argenprop-actions";

/** Publicación en Argenprop: sincroniza propiedades y desarrollos de la web, y muestra el estado de cada aviso. */
export default function ArgenpropCard({ estado }: { estado: EstadoArgenprop }) {
  const router = useRouter();
  const [pendiente, start] = useTransition();
  const [aviso, setAviso] = useState<string | null>(null);
  const [errores, setErrores] = useState<{ titulo: string; error: string }[]>([]);
  const publicados = estado.avisos.filter((a) => a.estado === "publicado").length;
  const conError = estado.avisos.filter((a) => a.error);

  return (
    <div className="rounded-xl border border-black/5 bg-white p-4 text-sm shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold text-brand-black">🏷️ ARGENPROP</p>
          <p className="text-xs text-brand-black/60">
            {estado.configurado
              ? `Las propiedades y los desarrollos publicados en la web se publican solos en Argenprop todos los días. ${publicados} avisos publicados${
                  conError.length ? `, ${conError.length} con error` : ""
                }. Las consultas entran al CRM con la etiqueta ARGENPROP.`
              : "Falta cargar en Vercel el Token CRM y el usuario y contraseña de Argenprop."}
          </p>
        </div>
        {estado.configurado && (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={pendiente}
              className="rounded-lg bg-brand-black px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              onClick={() =>
                start(async () => {
                  setAviso("Publicando en Argenprop…");
                  const r = await sincronizarArgenpropAction();
                  if (r.ok && r.resultado) {
                    setAviso(`✅ ${r.resultado.publicados} nuevos, ${r.resultado.actualizados} actualizados, ${r.resultado.dadosDeBaja} suspendidos.`);
                    setErrores(r.resultado.errores);
                  } else setAviso(r.ok ? "Listo." : r.error);
                  router.refresh();
                })
              }
            >
              {pendiente ? "Publicando…" : "Publicar todo en Argenprop"}
            </button>
            <button
              type="button"
              disabled={pendiente}
              className="rounded-lg border border-brand-black/20 px-3 py-1.5 text-xs font-semibold text-brand-black disabled:opacity-50"
              onClick={() =>
                start(async () => {
                  const r = await actualizarPerfilArgenpropAction();
                  setAviso(r.ok ? r.aviso ?? "Listo." : r.error);
                })
              }
            >
              Actualizar perfil de la inmobiliaria
            </button>
          </div>
        )}
      </div>
      {aviso && <p className="mt-2 text-xs font-medium text-brand-black">{aviso}</p>}
      {(errores.length ? errores : conError.map((a) => ({ titulo: a.codigo, error: a.error ?? "" }))).length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs text-red-700">
          {(errores.length ? errores : conError.map((a) => ({ titulo: a.codigo, error: a.error ?? "" }))).map((e, i) => (
            <li key={i}>
              <b>{e.titulo}:</b> {e.error}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
