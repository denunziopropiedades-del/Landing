"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownCircle, ArrowUpCircle, Download, Landmark, Loader2, Pencil, Plus, Trash2, Wallet, X } from "lucide-react";
import {
  CATEGORIAS_POR_TIPO,
  MEDIOS_CAJA,
  TIPOS_MOVIMIENTO,
  labelMedio,
  labelTipo,
  type MonedaCaja,
  type MovimientoCaja,
  type TipoMovimiento,
} from "@/lib/caja";
import {
  actualizarMovimientoCajaAction,
  crearMovimientoCajaAction,
  eliminarMovimientoCajaAction,
  type DatosMovimiento,
} from "@/lib/admin/caja-actions";
import { formatArs, formatUsd } from "@/lib/utils";

const inputClass = "w-full rounded-lg border border-black/10 px-3 py-2 text-sm focus:border-brand-green-600 focus:outline-none";
const labelClass = "mb-1 block text-xs font-medium text-brand-black/70";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

const hoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
const mesDe = (fecha: string) => fecha.slice(0, 7);
const nombreMes = (clave: string) => `${MESES[Number(clave.slice(5, 7)) - 1]} ${clave.slice(0, 4)}`;
const fechaCorta = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(2, 4)}`;

/** Clave YYYY-MM sumando (o restando) meses. */
function moverMes(clave: string, delta: number) {
  const [a, m] = clave.split("-").map(Number);
  const d = new Date(a, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const COLOR_TIPO: Record<TipoMovimiento, string> = {
  ingreso: "bg-emerald-100 text-emerald-800",
  gasto: "bg-red-100 text-red-800",
  extraccion: "bg-sky-100 text-sky-800",
};

const vacio = (): DatosMovimiento => ({
  fecha: hoy(),
  tipo: "gasto",
  categoria: CATEGORIAS_POR_TIPO.gasto[0],
  monto: "",
  moneda: "ARS",
  medio: "efectivo",
  concepto: "",
  notas: "",
  proyectoId: "",
});

type Proyecto = { id: string; nombre: string };

export default function CajaManager({ movimientos, proyectos }: { movimientos: MovimientoCaja[]; proyectos: Proyecto[] }) {
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<DatosMovimiento>(vacio);
  const [editando, setEditando] = useState<string | null>(null);
  const [mes, setMes] = useState(mesDe(hoy()));
  const [moneda, setMoneda] = useState<MonedaCaja>("ARS");
  const [filtroTipo, setFiltroTipo] = useState<string>("");
  const [filtroCategoria, setFiltroCategoria] = useState<string>("");

  const fmt = (n: number) => (moneda === "USD" ? formatUsd(n) : formatArs(n));
  const enMoneda = useMemo(() => movimientos.filter((m) => m.moneda === moneda), [movimientos, moneda]);

  // Totales del mes elegido
  const delMes = useMemo(() => enMoneda.filter((m) => mesDe(m.fecha) === mes), [enMoneda, mes]);
  const totales = useMemo(() => {
    const t = { ingreso: 0, gasto: 0, extraccion: 0 };
    for (const m of delMes) t[m.tipo] += m.monto;
    return t;
  }, [delMes]);

  // Gastos por categoría del mes
  const porCategoria = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const m of delMes) if (m.tipo === "gasto") mapa.set(m.categoria, (mapa.get(m.categoria) ?? 0) + m.monto);
    for (const c of CATEGORIAS_POR_TIPO.gasto) if (!mapa.has(c)) mapa.set(c, 0);
    return [...mapa.entries()].sort((a, b) => b[1] - a[1]);
  }, [delMes]);
  const maxCategoria = Math.max(1, ...porCategoria.map(([, v]) => v));

  // Flujo de caja: últimos 12 meses hasta el elegido, con saldo acumulado desde el primer movimiento
  const flujo = useMemo(() => {
    const porMes = new Map<string, { ingreso: number; gasto: number; extraccion: number }>();
    for (const m of enMoneda) {
      const k = mesDe(m.fecha);
      const f = porMes.get(k) ?? { ingreso: 0, gasto: 0, extraccion: 0 };
      f[m.tipo] += m.monto;
      porMes.set(k, f);
    }
    const desde = moverMes(mes, -11);
    let saldo = 0;
    for (const [k, f] of porMes) if (k < desde) saldo += f.ingreso - f.gasto;
    const filas = [];
    for (let i = 0; i < 12; i++) {
      const k = moverMes(desde, i);
      const f = porMes.get(k) ?? { ingreso: 0, gasto: 0, extraccion: 0 };
      const neto = f.ingreso - f.gasto;
      saldo += neto;
      filas.push({ mes: k, ...f, neto, saldo });
    }
    return filas.reverse();
  }, [enMoneda, mes]);

  const lista = useMemo(
    () =>
      delMes.filter((m) => (!filtroTipo || m.tipo === filtroTipo) && (!filtroCategoria || m.categoria === filtroCategoria)),
    [delMes, filtroTipo, filtroCategoria]
  );
  const categoriasDelMes = useMemo(() => [...new Set(delMes.map((m) => m.categoria))].sort(), [delMes]);

  function cambiarTipo(tipo: TipoMovimiento) {
    setForm((f) => ({ ...f, tipo, categoria: CATEGORIAS_POR_TIPO[tipo][0] }));
  }

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = editando ? await actualizarMovimientoCajaAction(editando, form) : await crearMovimientoCajaAction(form);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setForm((f) => ({ ...vacio(), fecha: f.fecha, tipo: f.tipo, categoria: f.categoria, moneda: f.moneda, medio: f.medio }));
      setEditando(null);
      router.refresh();
    });
  }

  function editar(m: MovimientoCaja) {
    if (m.automatico && !window.confirm("Este movimiento se cargó solo desde el sistema. Si después se cambia el cobro en su ficha, se vuelve a actualizar. ¿Editarlo igual?")) return;
    setEditando(m.id);
    setForm({
      fecha: m.fecha,
      tipo: m.tipo,
      categoria: m.categoria,
      monto: String(m.monto),
      moneda: m.moneda,
      medio: m.medio ?? "",
      concepto: m.concepto ?? "",
      notas: m.notas ?? "",
      proyectoId: m.proyectoId ?? "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function eliminar(m: MovimientoCaja) {
    if (!window.confirm(`¿Eliminar el movimiento "${m.concepto || m.categoria}" de ${fmt(m.monto)}?`)) return;
    startTransition(async () => {
      const res = await eliminarMovimientoCajaAction(m.id);
      if (!res.ok) setError(res.error);
      else router.refresh();
    });
  }

  function exportarCsv() {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const filas = [
      ["Fecha", "Tipo", "Categoría", "Monto", "Moneda", "Medio", "Concepto", "Proyecto", "Notas"],
      ...lista.map((m) => [
        fechaCorta(m.fecha),
        labelTipo(m.tipo),
        m.categoria,
        String(m.monto).replace(".", ","),
        m.moneda,
        labelMedio(m.medio),
        m.concepto ?? "",
        m.proyectoNombre ?? "",
        m.notas ?? "",
      ]),
    ];
    const csv = "﻿" + filas.map((f) => f.map(esc).join(";")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `caja-${mes}-${moneda}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const tarjetas = [
    { label: "Ingresos", valor: totales.ingreso, icon: ArrowUpCircle, color: "text-emerald-700" },
    { label: "Gastos", valor: totales.gasto, icon: ArrowDownCircle, color: "text-red-600" },
    { label: "Extracciones bancarias", valor: totales.extraccion, icon: Landmark, color: "text-sky-700" },
    {
      label: "Neto del mes (ingresos − gastos)",
      valor: totales.ingreso - totales.gasto,
      icon: Wallet,
      color: totales.ingreso - totales.gasto >= 0 ? "text-emerald-700" : "text-red-600",
    },
  ];

  return (
    <div className="space-y-8">
      {/* Carga de movimiento */}
      <div className="rounded-2xl border border-black/5 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-brand-black">
            {editando ? "Editar movimiento" : "Cargar movimiento"}
          </h2>
          {editando && (
            <button
              type="button"
              onClick={() => {
                setEditando(null);
                setForm(vacio());
              }}
              className="inline-flex items-center gap-1 text-sm text-brand-black/60 hover:text-brand-black"
            >
              <X className="h-4 w-4" /> Cancelar edición
            </button>
          )}
        </div>

        <div className="mb-4 flex flex-wrap gap-2">
          {TIPOS_MOVIMIENTO.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => cambiarTipo(t.value)}
              className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${
                form.tipo === t.value ? COLOR_TIPO[t.value] + " ring-2 ring-black/10" : "bg-black/5 text-brand-black/60 hover:bg-black/10"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <form onSubmit={guardar} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className={labelClass}>Fecha</label>
            <input
              type="date"
              value={form.fecha}
              onChange={(e) => setForm({ ...form, fecha: e.target.value })}
              required
              className={inputClass}
            />
          </div>
          {form.tipo !== "extraccion" && (
            <div>
              <label className={labelClass}>Categoría</label>
              <select value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })} className={inputClass}>
                {CATEGORIAS_POR_TIPO[form.tipo as TipoMovimiento].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                {!CATEGORIAS_POR_TIPO[form.tipo as TipoMovimiento].includes(form.categoria) && (
                  <option value={form.categoria}>{form.categoria}</option>
                )}
              </select>
            </div>
          )}
          <div>
            <label className={labelClass}>Monto</label>
            <input
              inputMode="decimal"
              value={form.monto}
              onChange={(e) => setForm({ ...form, monto: e.target.value })}
              placeholder="Ej. 150000"
              required
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Moneda</label>
            <select value={form.moneda} onChange={(e) => setForm({ ...form, moneda: e.target.value })} className={inputClass}>
              <option value="ARS">Pesos (ARS)</option>
              <option value="USD">Dólares (USD)</option>
            </select>
          </div>
          {form.tipo !== "extraccion" && (
            <div>
              <label className={labelClass}>Medio de pago</label>
              <select value={form.medio} onChange={(e) => setForm({ ...form, medio: e.target.value })} className={inputClass}>
                <option value="">—</option>
                {MEDIOS_CAJA.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className={form.tipo === "extraccion" ? "sm:col-span-2 lg:col-span-1" : "sm:col-span-2"}>
            <label className={labelClass}>{form.tipo === "extraccion" ? "Banco / cuenta" : "Concepto / detalle"}</label>
            <input
              value={form.concepto}
              onChange={(e) => setForm({ ...form, concepto: e.target.value })}
              placeholder={
                form.tipo === "extraccion" ? "Ej. Banco Provincia" : form.tipo === "gasto" ? "Ej. Jornal albañil obra Guernica" : "Ej. Honorarios reserva Mz 2 Lote 10"
              }
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Proyecto (opcional)</label>
            <select value={form.proyectoId} onChange={(e) => setForm({ ...form, proyectoId: e.target.value })} className={inputClass}>
              <option value="">General</option>
              {proyectos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className={labelClass}>Notas (opcional)</label>
            <input value={form.notas} onChange={(e) => setForm({ ...form, notas: e.target.value })} className={inputClass} />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={pendiente}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand-green-700 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-green-600 disabled:opacity-60"
            >
              {pendiente ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              {editando ? "Guardar cambios" : "Agregar"}
            </button>
          </div>
        </form>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      </div>

      {/* Mes y moneda */}
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className={labelClass}>Mes</label>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setMes(moverMes(mes, -1))} className="rounded-lg border border-black/10 px-2 py-2 text-sm">
              ‹
            </button>
            <input type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} className={inputClass} />
            <button type="button" onClick={() => setMes(moverMes(mes, 1))} className="rounded-lg border border-black/10 px-2 py-2 text-sm">
              ›
            </button>
          </div>
        </div>
        <div>
          <label className={labelClass}>Moneda</label>
          <div className="flex rounded-lg border border-black/10 p-0.5">
            {(["ARS", "USD"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMoneda(m)}
                className={`rounded-md px-3 py-1.5 text-sm font-semibold ${moneda === m ? "bg-brand-black text-white" : "text-brand-black/60"}`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Tarjetas del mes */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tarjetas.map((t) => (
          <div key={t.label} className="rounded-2xl border border-black/5 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-medium text-brand-black/60">
              <t.icon className={`h-4 w-4 ${t.color}`} />
              {t.label}
            </div>
            <p className={`mt-2 font-display text-xl font-bold ${t.color}`}>{fmt(t.valor)}</p>
            <p className="text-xs text-brand-black/40">{nombreMes(mes)}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Gastos por categoría */}
        <div className="rounded-2xl border border-black/5 bg-white p-6 shadow-sm">
          <h3 className="mb-4 font-display text-lg font-bold text-brand-black">Gastos por categoría · {nombreMes(mes)}</h3>
          <div className="space-y-3">
            {porCategoria.map(([cat, valor]) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setFiltroTipo("gasto");
                  setFiltroCategoria(cat);
                }}
                className="block w-full text-left"
              >
                <div className="flex justify-between text-sm">
                  <span className="text-brand-black/80">{cat}</span>
                  <span className="font-semibold text-brand-black">
                    {fmt(valor)}
                    {totales.gasto > 0 && (
                      <span className="ml-1 text-xs font-normal text-brand-black/40">{Math.round((valor / totales.gasto) * 100)}%</span>
                    )}
                  </span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-black/5">
                  <div className="h-2 rounded-full bg-red-400" style={{ width: `${(valor / maxCategoria) * 100}%` }} />
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Flujo de caja */}
        <div className="rounded-2xl border border-black/5 bg-white p-6 shadow-sm">
          <h3 className="mb-1 font-display text-lg font-bold text-brand-black">Flujo de caja ({moneda})</h3>
          <p className="mb-4 text-xs text-brand-black/50">
            Neto = ingresos − gastos. Las extracciones se muestran aparte: pasan plata del banco a efectivo, no son un gasto.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-right text-sm">
              <thead className="border-b border-black/10 text-xs text-brand-black/50">
                <tr>
                  <th className="py-2 text-left font-medium">Mes</th>
                  <th className="py-2 font-medium">Ingresos</th>
                  <th className="py-2 font-medium">Gastos</th>
                  <th className="py-2 font-medium">Extracc.</th>
                  <th className="py-2 font-medium">Neto</th>
                  <th className="py-2 font-medium">Saldo</th>
                </tr>
              </thead>
              <tbody>
                {flujo.map((f) => (
                  <tr
                    key={f.mes}
                    onClick={() => setMes(f.mes)}
                    className={`cursor-pointer border-b border-black/5 hover:bg-black/[0.02] ${f.mes === mes ? "bg-amber-50" : ""}`}
                  >
                    <td className="py-2 text-left">{nombreMes(f.mes)}</td>
                    <td className="py-2 text-emerald-700">{fmt(f.ingreso)}</td>
                    <td className="py-2 text-red-600">{fmt(f.gasto)}</td>
                    <td className="py-2 text-sky-700">{fmt(f.extraccion)}</td>
                    <td className={`py-2 font-semibold ${f.neto >= 0 ? "text-emerald-700" : "text-red-600"}`}>{fmt(f.neto)}</td>
                    <td className={`py-2 font-semibold ${f.saldo >= 0 ? "text-brand-black" : "text-red-600"}`}>{fmt(f.saldo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Movimientos del mes */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h3 className="font-display text-lg font-bold text-brand-black">Movimientos · {nombreMes(mes)} ({moneda})</h3>
          <div className="flex flex-wrap items-end gap-2">
            <select
              value={filtroTipo}
              onChange={(e) => {
                setFiltroTipo(e.target.value);
                setFiltroCategoria("");
              }}
              className={inputClass + " w-auto"}
            >
              <option value="">Todos los tipos</option>
              {TIPOS_MOVIMIENTO.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <select value={filtroCategoria} onChange={(e) => setFiltroCategoria(e.target.value)} className={inputClass + " w-auto"}>
              <option value="">Todas las categorías</option>
              {(filtroCategoria && !categoriasDelMes.includes(filtroCategoria) ? [...categoriasDelMes, filtroCategoria] : categoriasDelMes).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={exportarCsv}
              disabled={lista.length === 0}
              className="inline-flex items-center gap-2 rounded-lg border border-black/10 bg-white px-3 py-2 text-sm font-semibold text-brand-black hover:bg-black/5 disabled:opacity-50"
            >
              <Download className="h-4 w-4" /> Excel (CSV)
            </button>
          </div>
        </div>
        <div className="overflow-x-auto rounded-2xl border border-black/5 bg-white shadow-sm">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-black/10 text-brand-black/50">
              <tr>
                <th className="px-4 py-3 font-medium">Fecha</th>
                <th className="px-4 py-3 font-medium">Tipo</th>
                <th className="px-4 py-3 font-medium">Categoría</th>
                <th className="px-4 py-3 font-medium">Concepto</th>
                <th className="px-4 py-3 font-medium">Medio</th>
                <th className="px-4 py-3 text-right font-medium">Monto</th>
                <th className="px-4 py-3 text-right font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((m) => (
                <tr key={m.id} className="border-b border-black/5 align-top">
                  <td className="whitespace-nowrap px-4 py-3">{fechaCorta(m.fecha)}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${COLOR_TIPO[m.tipo]}`}>{labelTipo(m.tipo)}</span>
                  </td>
                  <td className="px-4 py-3">
                    {m.categoria}
                    {m.automatico && (
                      <span
                        title="Cargado solo desde el CRM, Cobranzas, Reservas o Alquileres"
                        className="ml-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800"
                      >
                        Automático
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {m.concepto || <span className="text-brand-black/30">—</span>}
                    {m.proyectoNombre && <p className="text-xs text-brand-black/50">{m.proyectoNombre}</p>}
                    {m.notas && <p className="text-xs text-brand-black/50">{m.notas}</p>}
                  </td>
                  <td className="px-4 py-3">{labelMedio(m.medio)}</td>
                  <td
                    className={`whitespace-nowrap px-4 py-3 text-right font-semibold ${
                      m.tipo === "ingreso" ? "text-emerald-700" : m.tipo === "gasto" ? "text-red-600" : "text-sky-700"
                    }`}
                  >
                    {m.tipo === "gasto" ? "− " : m.tipo === "ingreso" ? "+ " : ""}
                    {fmt(m.monto)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <button type="button" onClick={() => editar(m)} className="mr-2 text-brand-black/50 hover:text-brand-black" title="Editar">
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => eliminar(m)} className="text-red-500 hover:text-red-700" title="Eliminar">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {lista.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-brand-black/40">
                    No hay movimientos en {moneda} para {nombreMes(mes)}
                    {filtroTipo || filtroCategoria ? " con ese filtro" : ""}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
