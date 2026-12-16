"use client";

import { useState, useTransition } from "react";
import { Landmark, Pencil, Trash2 } from "lucide-react";
import { borrarCuentaPagoAction, guardarCuentaPagoAction } from "@/lib/admin/cuentas-pago-actions";
import type { CuentaPago } from "@/lib/cuentas-pago";

type Proyecto = { id: string; nombre: string; desarrolladora: string | null };

const VACIO = { id: "", proyectoId: "", moneda: "USD", titular: "", banco: "", cbu: "", alias: "", cuit: "" };

/** Cuentas que aparecen en las instrucciones de pago del link "Mis cuotas" de cada cliente. */
export default function CuentasPagoManager({ iniciales, proyectos }: { iniciales: CuentaPago[] | null; proyectos: Proyecto[] }) {
  const [cuentas, setCuentas] = useState<CuentaPago[]>(iniciales ?? []);
  const [abierto, setAbierto] = useState(false);
  const [form, setForm] = useState(VACIO);
  const [error, setError] = useState<string | null>(null);
  const [guardando, start] = useTransition();
  const faltaTabla = iniciales === null;

  const nombreDe = (c: CuentaPago) =>
    c.proyectoId ? `Desarrolladora · ${proyectos.find((p) => p.id === c.proyectoId)?.nombre ?? "desarrollo"}` : "De Nunzio";

  const guardar = () => {
    setError(null);
    start(async () => {
      const r = await guardarCuentaPagoAction({ ...form, id: form.id || undefined, proyectoId: form.proyectoId || null });
      if (!r.ok) return setError(r.error);
      setCuentas((prev) => (form.id ? prev.map((c) => (c.id === form.id ? r.cuenta : c)) : [...prev, r.cuenta]));
      setForm(VACIO);
    });
  };
  const borrar = (c: CuentaPago) => {
    if (!confirm(`¿Borrar la cuenta ${c.moneda} de ${c.titular}?`)) return;
    start(async () => {
      const r = await borrarCuentaPagoAction(c.id);
      if (!r.ok) return alert(r.error);
      setCuentas((prev) => prev.filter((x) => x.id !== c.id));
    });
  };
  const campo = "w-full min-w-0 rounded-lg border border-black/10 bg-white px-2.5 py-1.5 text-sm";

  return (
    <div className="mb-6 rounded-2xl border border-black/5 bg-white shadow-sm">
      <button type="button" onClick={() => setAbierto((v) => !v)} className="flex w-full items-center justify-between gap-3 p-4 text-left">
        <span className="flex items-center gap-2 text-sm font-semibold text-brand-black">
          <Landmark className="h-4 w-4 text-brand-gold-600" />
          Cuentas para pagos (link del cliente)
        </span>
        <span className="text-xs text-brand-black/50">
          {cuentas.length ? `${cuentas.length} cuenta${cuentas.length === 1 ? "" : "s"} cargada${cuentas.length === 1 ? "" : "s"}` : "Sin cuentas cargadas"} ▾
        </span>
      </button>
      {abierto && (
        <div className="space-y-4 border-t border-black/5 p-4">
          {faltaTabla && (
            <p className="rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900">
              Falta correr <b>sql-cuentas-pago.sql</b> en Supabase (SQL Editor) para poder guardar las cuentas.
            </p>
          )}
          <p className="text-xs text-brand-black/60">
            En el link de cuotas, el cliente ve: la cuenta en dólares de la desarrolladora de su desarrollo (para la cuota), tu cuenta en dólares
            (para tus honorarios) y la cuenta en pesos (la del desarrollo si tiene una cargada; si no, la tuya), con el total al dólar blue del día.
          </p>

          {cuentas.length > 0 && (
            <ul className="divide-y divide-black/5 rounded-xl border border-black/5">
              {cuentas.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm">
                  <div>
                    <p className="font-semibold text-brand-black">
                      <span className="mr-2 rounded-md bg-brand-gold-100 px-1.5 py-0.5 text-[11px] font-bold text-brand-gold-700">{c.moneda}</span>
                      {nombreDe(c)}
                    </p>
                    <p className="text-xs text-brand-black/60">
                      {c.titular}
                      {c.banco ? ` · ${c.banco}` : ""} · CBU {c.cbu}
                      {c.alias ? ` · Alias ${c.alias}` : ""}
                    </p>
                  </div>
                  <span className="flex gap-1">
                    <button
                      type="button"
                      title="Editar"
                      onClick={() =>
                        setForm({ id: c.id, proyectoId: c.proyectoId ?? "", moneda: c.moneda, titular: c.titular, banco: c.banco ?? "", cbu: c.cbu, alias: c.alias ?? "", cuit: c.cuit ?? "" })
                      }
                      className="rounded-lg p-2 text-brand-black/50 hover:bg-brand-cream"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button type="button" title="Borrar" onClick={() => borrar(c)} className="rounded-lg p-2 text-red-500 hover:bg-red-50">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div className="rounded-xl bg-brand-cream p-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-brand-black/55">{form.id ? "Editar cuenta" : "Agregar cuenta"}</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select value={form.proyectoId} onChange={(e) => setForm({ ...form, proyectoId: e.target.value })} className={campo}>
                <option value="">De Nunzio (mía)</option>
                {proyectos.map((p) => (
                  <option key={p.id} value={p.id}>
                    Desarrolladora · {p.nombre}
                    {p.desarrolladora ? ` (${p.desarrolladora})` : ""}
                  </option>
                ))}
              </select>
              <select value={form.moneda} onChange={(e) => setForm({ ...form, moneda: e.target.value })} className={campo}>
                <option value="USD">Dólares (USD)</option>
                <option value="ARS">Pesos (ARS)</option>
              </select>
              <input value={form.titular} onChange={(e) => setForm({ ...form, titular: e.target.value })} placeholder="Titular" className={campo} />
              <input value={form.banco} onChange={(e) => setForm({ ...form, banco: e.target.value })} placeholder="Banco" className={campo} />
              <input value={form.cbu} onChange={(e) => setForm({ ...form, cbu: e.target.value })} inputMode="numeric" placeholder="CBU o CVU (22 números)" className={campo} />
              <input value={form.alias} onChange={(e) => setForm({ ...form, alias: e.target.value })} placeholder="Alias" className={campo} />
              <input value={form.cuit} onChange={(e) => setForm({ ...form, cuit: e.target.value })} placeholder="CUIT/CUIL (opcional)" className={campo} />
            </div>
            {error && <p className="mt-2 text-xs text-red-700">{error}</p>}
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={guardar} disabled={guardando} className="rounded-lg bg-brand-black px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
                {guardando ? "Guardando…" : form.id ? "Guardar cambios" : "Agregar"}
              </button>
              {form.id && (
                <button type="button" onClick={() => setForm(VACIO)} className="text-sm text-brand-black/60 underline">
                  Cancelar
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
