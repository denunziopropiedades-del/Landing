"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  eliminarBarrioListaAction,
  guardarBarrioListaAction,
  guardarConfigListaAction,
  ordenarListaAction,
  visibleBarrioListaAction,
  type DatosBarrio,
} from "@/lib/admin/lista-valores-actions";
import { COLORES_PIN, nombreCompleto, type BarrioLista, type ConfigLista } from "@/lib/lista-valores-tipos";

const inputClass = "w-full rounded-lg border border-black/10 bg-white px-3 py-2 text-sm focus:border-brand-green-600 focus:outline-none";
const labelClass = "mb-1 block text-xs font-medium text-brand-black/70";
const chipClass = "rounded-full border px-3 py-1 text-xs font-medium transition";
const botonClass = "inline-flex items-center gap-2 rounded-full bg-brand-green-700 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-green-600 disabled:opacity-60";

const ESCRITURAS = ["Con escritura", "Escritura inmediata", "Boleto y escritura 2027"];
const TITULOS = ["Contado", "Financiado", "Expensas", "Posesión", "Servicios"];

type Mensaje = { tipo: "ok" | "error" | "aviso"; texto: string } | null;

function Aviso({ m }: { m: Mensaje }) {
  if (!m) return null;
  const c = m.tipo === "ok" ? "text-green-700" : m.tipo === "error" ? "text-red-600" : "text-amber-800";
  return (
    <p role="status" className={`text-sm ${c}`}>
      {m.texto}
    </p>
  );
}

function BarrioForm({ barrio, colorNuevo, onListo, onCancelar }: { barrio?: BarrioLista; colorNuevo: string; onListo: (m: Mensaje) => void; onCancelar: () => void }) {
  const [d, setD] = useState<DatosBarrio>({
    id: barrio?.id,
    nombre: barrio?.nombre ?? "",
    etapa: barrio?.etapa ?? "",
    zona: barrio?.zona ?? "",
    medida: barrio?.medida ?? "",
    renglones: barrio?.renglones ?? [
      { titulo: "Contado", valor: "" },
      { titulo: "Financiado", valor: "" },
    ],
    escritura: barrio?.escritura ?? "",
    etiqueta: barrio?.etiqueta ?? "",
    color: barrio?.color ?? colorNuevo,
    mapsUrl: barrio?.mapsUrl ?? "",
    visible: barrio?.visible ?? true,
  });
  const [error, setError] = useState<Mensaje>(null);
  const [pending, start] = useTransition();
  const uid = barrio?.id ?? "nuevo";
  const poner = <K extends keyof DatosBarrio>(k: K, v: DatosBarrio[K]) => setD((x) => ({ ...x, [k]: v }));
  const renglon = (i: number, k: "titulo" | "valor", v: string) => poner("renglones", d.renglones.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  const guardar = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      // Un renglón con título pero sin valor se toma como no usado.
      const r = await guardarBarrioListaAction({ ...d, renglones: d.renglones.filter((x) => x.valor.trim()) });
      if (r.ok) onListo(r.aviso ? { tipo: "aviso", texto: r.aviso } : { tipo: "ok", texto: `Guardado: ${nombreCompleto(d)}. El PDF y el mapa ya están actualizados.` });
      else setError({ tipo: "error", texto: r.error });
    });
  };

  return (
    <form onSubmit={guardar} className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <div>
          <label htmlFor={`n-${uid}`} className={labelClass}>Nombre del barrio</label>
          <input id={`n-${uid}`} value={d.nombre} onChange={(e) => poner("nombre", e.target.value)} required maxLength={60} className={inputClass} />
        </div>
        <div>
          <label htmlFor={`e-${uid}`} className={labelClass}>Etapa (opcional)</label>
          <input id={`e-${uid}`} value={d.etapa} onChange={(e) => poner("etapa", e.target.value)} placeholder="Etapa 1" maxLength={30} className={inputClass} />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`z-${uid}`} className={labelClass}>Zona</label>
          <input id={`z-${uid}`} value={d.zona} onChange={(e) => poner("zona", e.target.value)} placeholder="Guernica · Pte. Perón" required maxLength={60} className={inputClass} />
        </div>
        <div>
          <label htmlFor={`m-${uid}`} className={labelClass}>Medidas</label>
          <input id={`m-${uid}`} value={d.medida} onChange={(e) => poner("medida", e.target.value)} placeholder="Desde 10 x 30 m" maxLength={100} className={inputClass} />
        </div>
      </div>

      <fieldset>
        <legend className={labelClass}>Valores y otros renglones</legend>
        <div className="space-y-2">
          {d.renglones.map((r, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <input aria-label={`Título del renglón ${i + 1}`} list="titulos-lista" value={r.titulo} onChange={(e) => renglon(i, "titulo", e.target.value)} placeholder="Título" maxLength={40} className={`${inputClass} sm:w-48 sm:shrink-0`} />
              <input aria-label={`Valor del renglón ${i + 1}`} value={r.valor} onChange={(e) => renglon(i, "valor", e.target.value)} placeholder="USD 2.700 + 12 cuotas de USD 300" maxLength={140} className={inputClass} />
              <button type="button" aria-label={`Quitar renglón ${i + 1}`} onClick={() => poner("renglones", d.renglones.filter((_, j) => j !== i))} className="shrink-0 rounded-lg p-2 text-brand-black/50 hover:text-red-600">
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
        {d.renglones.length < 8 && (
          <button type="button" onClick={() => poner("renglones", [...d.renglones, { titulo: "", valor: "" }])} className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-brand-green-700 hover:underline">
            <Plus className="h-4 w-4" /> Agregar renglón
          </button>
        )}
        <datalist id="titulos-lista">
          {TITULOS.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      </fieldset>

      <div>
        <label htmlFor={`s-${uid}`} className={labelClass}>Escritura</label>
        <div className="mb-2 flex flex-wrap gap-2">
          <button type="button" aria-pressed={!d.escritura} onClick={() => poner("escritura", "")} className={`${chipClass} ${!d.escritura ? "border-brand-black bg-brand-black text-white" : "border-black/15 bg-white text-brand-black/70"}`}>
            No mostrar
          </button>
          {ESCRITURAS.map((o) => (
            <button key={o} type="button" aria-pressed={d.escritura === o} onClick={() => poner("escritura", o)} className={`${chipClass} ${d.escritura === o ? "border-brand-black bg-brand-black text-white" : "border-black/15 bg-white text-brand-black/70"}`}>
              {o}
            </button>
          ))}
        </div>
        <input id={`s-${uid}`} value={d.escritura} onChange={(e) => poner("escritura", e.target.value)} placeholder="O escribí otro texto" maxLength={40} className={inputClass} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`t-${uid}`} className={labelClass}>Etiqueta (opcional)</label>
          <input id={`t-${uid}`} value={d.etiqueta} onChange={(e) => poner("etiqueta", e.target.value)} placeholder="Nuevo" maxLength={25} className={inputClass} />
        </div>
        <div>
          <label htmlFor={`g-${uid}`} className={labelClass}>Link de Google Maps (o coordenadas)</label>
          <input id={`g-${uid}`} value={d.mapsUrl} onChange={(e) => poner("mapsUrl", e.target.value)} placeholder="https://maps.app.goo.gl/…" className={inputClass} />
        </div>
      </div>

      <fieldset>
        <legend className={labelClass}>Color del pin</legend>
        <div className="flex flex-wrap items-center gap-2">
          {COLORES_PIN.map((c) => (
            <button key={c} type="button" aria-label={`Color ${c}`} aria-pressed={d.color === c} onClick={() => poner("color", c)} className={`h-8 w-8 rounded-full border-2 border-white ${d.color === c ? "ring-2 ring-brand-black" : "ring-1 ring-black/10"}`} style={{ background: c }} />
          ))}
          <input type="color" aria-label="Otro color" value={d.color} onChange={(e) => poner("color", e.target.value)} className="h-8 w-10 cursor-pointer rounded border border-black/10 bg-white" />
        </div>
      </fieldset>

      <label className="flex items-center gap-2 text-sm text-brand-black/70">
        <input type="checkbox" checked={d.visible} onChange={(e) => poner("visible", e.target.checked)} />
        Mostrar en la lista y en el mapa
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={botonClass}>
          {pending ? "Guardando…" : "Guardar"}
        </button>
        <button type="button" onClick={onCancelar} className="text-sm text-brand-black/60 hover:underline">
          Cancelar
        </button>
        <Aviso m={error} />
      </div>
    </form>
  );
}

function ConfigForm({ config }: { config: ConfigLista }) {
  const [periodo, setPeriodo] = useState(config.periodo);
  const [nota, setNota] = useState(config.nota);
  const [m, setM] = useState<Mensaje>(null);
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await guardarConfigListaAction(periodo, nota);
          setM(r.ok ? { tipo: "ok", texto: "Guardado." } : { tipo: "error", texto: r.error });
        });
      }}
      className="grid gap-3 rounded-2xl border border-black/5 bg-white p-6 shadow-sm"
    >
      <h2 className="font-display text-lg font-bold text-brand-black">Fecha y nota del pie</h2>
      <div>
        <label htmlFor="lista-periodo" className={labelClass}>Fecha que figura arriba</label>
        <input id="lista-periodo" value={periodo} onChange={(e) => setPeriodo(e.target.value)} required maxLength={40} className={`${inputClass} sm:max-w-xs`} />
      </div>
      <div>
        <label htmlFor="lista-nota" className={labelClass}>Nota</label>
        <textarea id="lista-nota" value={nota} onChange={(e) => setNota(e.target.value)} required rows={2} maxLength={300} className={inputClass} />
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={botonClass}>
          {pending ? "Guardando…" : "Guardar fecha y nota"}
        </button>
        <Aviso m={m} />
      </div>
    </form>
  );
}

export default function ListaValoresManager({ barrios, config }: { barrios: BarrioLista[]; config: ConfigLista }) {
  const [abierto, setAbierto] = useState<string | null>(null);
  const [m, setM] = useState<Mensaje>(null);
  const [pending, start] = useTransition();
  const colorNuevo = COLORES_PIN.find((c) => !barrios.some((b) => b.color === c)) ?? COLORES_PIN[0];
  const visibles = barrios.filter((b) => b.visible);

  const correr = (f: () => Promise<{ ok: boolean; error?: string }>, ok: string) =>
    start(async () => {
      const r = await f();
      setM(r.ok ? { tipo: "ok", texto: ok } : { tipo: "error", texto: r.error ?? "No se pudo guardar." });
    });
  const mover = (i: number, paso: number) => {
    const ids = barrios.map((b) => b.id);
    [ids[i], ids[i + paso]] = [ids[i + paso], ids[i]];
    correr(() => ordenarListaAction(ids), "Orden actualizado.");
  };
  const listo = (x: Mensaje) => {
    setAbierto(null);
    setM(x);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setAbierto(abierto === "nuevo" ? null : "nuevo")} className={botonClass}>
          <Plus className="h-4 w-4" /> Agregar barrio
        </button>
        <a href="/lista-de-valores.pdf" target="_blank" rel="noopener" className="rounded-full border border-black/15 bg-white px-5 py-2 text-sm font-semibold text-brand-black hover:border-brand-black">
          Ver PDF
        </a>
        <a href="/ubicaciones" target="_blank" rel="noopener" className="rounded-full border border-black/15 bg-white px-5 py-2 text-sm font-semibold text-brand-black hover:border-brand-black">
          Ver mapa
        </a>
      </div>
      <Aviso m={m} />

      {abierto === "nuevo" && (
        <div className="rounded-2xl border border-black/5 bg-white p-6 shadow-sm">
          <h2 className="mb-4 font-display text-lg font-bold text-brand-black">Barrio nuevo</h2>
          <BarrioForm colorNuevo={colorNuevo} onListo={listo} onCancelar={() => setAbierto(null)} />
        </div>
      )}

      <ul className="space-y-3">
        {barrios.map((b, i) => (
          <li key={b.id} className="rounded-2xl border border-black/5 bg-white p-4 shadow-sm">
            <div className={`flex flex-wrap items-start gap-3 ${b.visible ? "" : "opacity-60"}`}>
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: b.color }}>
                {b.visible ? visibles.indexOf(b) + 1 : "–"}
              </span>
              <div className="min-w-[200px] flex-1">
                <p className="font-semibold text-brand-black">
                  {nombreCompleto(b)}
                  {[!b.visible && "Oculto", b.escritura, b.etiqueta].filter(Boolean).map((t) => (
                    <span key={String(t)} className="ml-2 inline-block rounded border border-brand-gold-600/50 px-1.5 py-0.5 text-[11px] font-medium text-brand-black/70">
                      {t}
                    </span>
                  ))}
                </p>
                <p className="text-xs text-brand-black/60">{[b.zona, b.medida].filter(Boolean).join(" · ")}</p>
                {b.renglones.map((r, k) => (
                  <p key={k} className="mt-0.5 text-sm text-brand-black/80">
                    {r.titulo}: <strong className="font-semibold">{r.valor}</strong>
                  </p>
                ))}
                {b.lat == null && <p className="mt-1 text-xs text-amber-800">Sin punto en el mapa: cargá el link de Google Maps.</p>}
              </div>
              <div className="flex shrink-0 items-center gap-1 text-brand-black/60">
                <button type="button" aria-label={`Subir ${nombreCompleto(b)}`} disabled={pending || i === 0} onClick={() => mover(i, -1)} className="rounded p-2 hover:text-brand-black disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                <button type="button" aria-label={`Bajar ${nombreCompleto(b)}`} disabled={pending || i === barrios.length - 1} onClick={() => mover(i, 1)} className="rounded p-2 hover:text-brand-black disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                <button type="button" aria-label={`${b.visible ? "Ocultar" : "Mostrar"} ${nombreCompleto(b)}`} disabled={pending} onClick={() => correr(() => visibleBarrioListaAction(b.id, !b.visible), b.visible ? "Ya no se muestra en la lista." : "Ya se muestra en la lista.")} className="rounded p-2 hover:text-brand-black disabled:opacity-30">
                  {b.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                </button>
                <button type="button" onClick={() => setAbierto(abierto === b.id ? null : b.id)} className="inline-flex items-center gap-1 rounded p-2 text-sm font-medium text-brand-green-700 hover:underline"><Pencil className="h-4 w-4" /> Editar</button>
                <button
                  type="button"
                  aria-label={`Borrar ${nombreCompleto(b)}`}
                  disabled={pending}
                  onClick={() => {
                    if (confirm(`¿Borrar ${nombreCompleto(b)} de la lista? Si solo querés que no se vea, usá el ojo.`)) correr(() => eliminarBarrioListaAction(b.id), "Barrio borrado.");
                  }}
                  className="rounded p-2 hover:text-red-600 disabled:opacity-30"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
            {abierto === b.id && (
              <div className="mt-4 border-t border-black/5 pt-4">
                <BarrioForm barrio={b} colorNuevo={colorNuevo} onListo={listo} onCancelar={() => setAbierto(null)} />
              </div>
            )}
          </li>
        ))}
      </ul>

      <ConfigForm config={config} />
    </div>
  );
}
