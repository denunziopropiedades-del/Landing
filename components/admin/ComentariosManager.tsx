"use client";

import { useMemo, useState, useTransition } from "react";
import { ExternalLink, Lock, MessageCircle, Check, RotateCcw } from "lucide-react";
import {
  getComentarios,
  marcarComentarioAction,
  responderComentarioAction,
  responderVariosAction,
  type Comentario,
  type ResultadoVarios,
} from "@/lib/admin/comentarios-actions";

const RED = {
  facebook: { nombre: "Facebook", color: "#0a7cff" },
  instagram: { nombre: "Instagram", color: "#e1306c" },
} as const;

function cuando(iso: string) {
  return new Date(iso).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" });
}

export default function ComentariosManager({ iniciales }: { iniciales: Comentario[] }) {
  const [lista, setLista] = useState(iniciales);
  const [filtro, setFiltro] = useState<"pendientes" | "todos" | "facebook" | "instagram">("pendientes");
  const [borradores, setBorradores] = useState<Record<string, string>>({});
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [ocupado, start] = useTransition();

  const visibles = useMemo(
    () =>
      lista.filter((c) =>
        filtro === "pendientes" ? !c.atendido : filtro === "facebook" || filtro === "instagram" ? c.red === filtro : true
      ),
    [lista, filtro]
  );
  const pendientes = lista.filter((c) => !c.atendido).length;

  // Respuesta a varios comentarios: cada persona recibe su propio mensaje.
  const [seleccion, setSeleccion] = useState<Set<string>>(new Set());
  const [textoVarios, setTextoVarios] = useState("Hola {nombre}, gracias por tu consulta. ");
  const [resVarios, setResVarios] = useState<ResultadoVarios | null>(null);
  const [errorVarios, setErrorVarios] = useState<string | null>(null);
  const seleccionables = visibles.filter((c) => !c.atendido);
  const todos = seleccionables.length > 0 && seleccionables.every((c) => seleccion.has(c.id));
  const toggle = (id: string) =>
    setSeleccion((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const responderVarios = (modo: "privado" | "publico") => {
    const ids = [...seleccion];
    if (!ids.length || !textoVarios.trim()) return;
    const como = modo === "privado" ? "por privado (Messenger / Instagram Direct)" : "en público";
    if (!window.confirm(`Se va a responder ${como} a ${ids.length} comentario${ids.length === 1 ? "" : "s"}, a cada persona por separado. ¿Confirmás?`)) return;
    setErrorVarios(null);
    setResVarios(null);
    start(async () => {
      const r = await responderVariosAction(ids, textoVarios, modo);
      if (!r.ok) {
        setErrorVarios(r.error);
        return;
      }
      setResVarios(r.resultado);
      setSeleccion(new Set());
      const nuevo = await getComentarios();
      setLista(nuevo.comentarios);
    });
  };

  const refrescar = () =>
    start(async () => {
      const r = await getComentarios();
      setLista(r.comentarios);
    });

  const responder = (c: Comentario, privado: boolean) => {
    const texto = (borradores[c.id] ?? "").trim();
    if (!texto) return;
    start(async () => {
      const r = await responderComentarioAction(c.id, texto, privado);
      if (!r.ok) {
        setErrores((e) => ({ ...e, [c.id]: r.error }));
        return;
      }
      setErrores((e) => ({ ...e, [c.id]: "" }));
      setBorradores((b) => ({ ...b, [c.id]: "" }));
      setLista((l) =>
        l.map((x) => (x.id === c.id ? { ...x, atendido: true, respuesta: texto, respuestaPrivada: privado, respondidoEn: new Date().toISOString() } : x))
      );
    });
  };

  const marcar = (c: Comentario, atendido: boolean) =>
    start(async () => {
      const r = await marcarComentarioAction(c.id, atendido);
      if (r.ok) setLista((l) => l.map((x) => (x.id === c.id ? { ...x, atendido } : x)));
    });

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(
          [
            ["pendientes", `Sin responder (${pendientes})`],
            ["todos", "Todos"],
            ["facebook", "Facebook"],
            ["instagram", "Instagram"],
          ] as const
        ).map(([id, txt]) => (
          <button
            key={id}
            onClick={() => setFiltro(id)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${filtro === id ? "bg-brand-black text-white" : "bg-white text-brand-black/70"}`}
          >
            {txt}
          </button>
        ))}
        <button onClick={refrescar} disabled={ocupado} className="ml-auto flex items-center gap-1 text-xs font-semibold text-brand-black/60">
          <RotateCcw className="h-3.5 w-3.5" /> Actualizar
        </button>
      </div>

      {seleccionables.length > 0 && (
        <div className="mb-4 rounded-xl border border-black/5 bg-white p-3 shadow-sm">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              checked={todos}
              onChange={(e) => setSeleccion(e.target.checked ? new Set(seleccionables.map((c) => c.id)) : new Set())}
              className="h-4 w-4"
            />
            Seleccionar todos ({seleccionables.length}) · {seleccion.size} elegido{seleccion.size === 1 ? "" : "s"}
          </label>
          {seleccion.size > 0 && (
            <div className="mt-2">
              <textarea
                value={textoVarios}
                onChange={(e) => setTextoVarios(e.target.value)}
                rows={3}
                className="w-full rounded-lg border border-black/10 px-3 py-2 text-sm focus:border-brand-black/40 focus:outline-none"
              />
              <p className="text-[11px] text-brand-black/50">
                {"{nombre}"} se reemplaza por el nombre de cada persona. Por privado: un mensaje por comentario y solo los de los últimos 7 días (regla de Meta).
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  onClick={() => responderVarios("privado")}
                  disabled={ocupado || !textoVarios.trim()}
                  className="flex items-center gap-1 rounded-lg bg-brand-black px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
                >
                  <Lock className="h-3 w-3" /> Responder por privado a {seleccion.size}
                </button>
                <button
                  onClick={() => responderVarios("publico")}
                  disabled={ocupado || !textoVarios.trim()}
                  className="rounded-lg border border-black/15 px-3 py-1.5 text-xs font-bold text-brand-black disabled:opacity-40"
                >
                  Responder en público a {seleccion.size}
                </button>
              </div>
            </div>
          )}
          {errorVarios && <p className="mt-2 text-xs text-red-700">{errorVarios}</p>}
          {resVarios && (
            <div className="mt-2 space-y-0.5 text-xs">
              <p className="font-semibold text-[#128c4a]">Enviados: {resVarios.enviados}</p>
              {resVarios.saltados.length > 0 && <p className="text-brand-black/60">Salteados: {resVarios.saltados.join(", ")}</p>}
              {resVarios.errores.length > 0 && (
                <p className="text-red-700">Con error: {resVarios.errores.map((x) => `${x.autor}: ${x.error}`).join(" · ")}</p>
              )}
            </div>
          )}
        </div>
      )}

      {visibles.length === 0 && (
        <div className="rounded-xl border border-black/5 bg-white p-10 text-center text-sm text-brand-black/50">
          <MessageCircle className="mx-auto mb-2 h-8 w-8" />
          {filtro === "pendientes" ? "No hay comentarios sin responder." : "Todavía no llegaron comentarios."}
        </div>
      )}

      <ul className="space-y-3">
        {visibles.map((c) => (
          <li key={c.id} className="rounded-xl border border-black/5 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {!c.atendido && (
                <input type="checkbox" checked={seleccion.has(c.id)} onChange={() => toggle(c.id)} className="h-4 w-4" aria-label={`Seleccionar a ${c.autor}`} />
              )}
              <span className="rounded-full px-2 py-0.5 font-bold text-white" style={{ background: RED[c.red as keyof typeof RED].color }}>
                {RED[c.red as keyof typeof RED].nombre}
              </span>
              <b className="text-sm text-brand-black">{c.autor}</b>
              <span className="text-brand-black/50">{cuando(c.creadoEn)}</span>
              {c.postLink && (
                <a href={c.postLink} target="_blank" rel="noopener noreferrer" className="ml-auto flex items-center gap-1 font-semibold text-brand-black/60 hover:underline">
                  Ver publicación <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
            {c.postTexto && <p className="mt-1 truncate text-xs text-brand-black/40">En: “{c.postTexto}”</p>}
            <p className="mt-2 whitespace-pre-wrap text-sm text-brand-black">{c.texto}</p>

            {c.respuesta ? (
              <div className="mt-3 rounded-lg bg-[#e9f9ef] px-3 py-2 text-sm">
                <p className="mb-0.5 flex items-center gap-1 text-xs font-semibold text-[#128c4a]">
                  {c.respuestaPrivada ? <Lock className="h-3 w-3" /> : <Check className="h-3 w-3" />}
                  {c.respuestaPrivada ? "Respondido por privado" : "Respondido en público"}
                  {c.respondidoEn ? ` · ${cuando(c.respondidoEn)}` : ""}
                </p>
                <p className="whitespace-pre-wrap">{c.respuesta}</p>
              </div>
            ) : (
              <div className="mt-3">
                <textarea
                  value={borradores[c.id] ?? ""}
                  onChange={(e) => setBorradores((b) => ({ ...b, [c.id]: e.target.value }))}
                  placeholder="Escribí la respuesta…"
                  className="h-16 w-full rounded-lg border border-black/10 px-3 py-2 text-sm focus:border-brand-black/40 focus:outline-none"
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    onClick={() => responder(c, false)}
                    disabled={ocupado || !(borradores[c.id] ?? "").trim()}
                    className="rounded-lg bg-brand-black px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
                  >
                    Responder en público
                  </button>
                  <button
                    onClick={() => responder(c, true)}
                    disabled={ocupado || !(borradores[c.id] ?? "").trim()}
                    className="flex items-center gap-1 rounded-lg border border-black/15 px-3 py-1.5 text-xs font-bold text-brand-black disabled:opacity-40"
                    title="Le llega por Messenger o Instagram Direct. Meta permite un solo mensaje privado por comentario."
                  >
                    <Lock className="h-3 w-3" /> Responder por privado
                  </button>
                  <button
                    onClick={() => marcar(c, !c.atendido)}
                    disabled={ocupado}
                    className="ml-auto rounded-lg px-3 py-1.5 text-xs font-semibold text-brand-black/60"
                  >
                    {c.atendido ? "Marcar pendiente" : "Marcar como atendido"}
                  </button>
                </div>
              </div>
            )}
            {errores[c.id] && <p className="mt-2 text-xs text-red-600">{errores[c.id]}</p>}
            {!errores[c.id] && c.error && !c.respuesta && <p className="mt-2 text-xs text-red-600">Último error: {c.error}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
