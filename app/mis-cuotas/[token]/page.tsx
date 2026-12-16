import type { Metadata } from "next";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { cargarPortalCuotas } from "@/lib/mis-cuotas";
import { cuentasParaCliente } from "@/lib/cuentas-pago";
import { getDolarBlue } from "@/lib/dolar";
import InstruccionesPago from "@/components/InstruccionesPago";

export const metadata: Metadata = {
  title: "Mis cuotas",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const monto = (n: number, moneda: "USD" | "ARS") => {
  const v = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 }).format(n);
  return moneda === "ARS" ? `$ ${v}` : `USD ${v}`;
};

const fecha = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  return new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(d);
};

const hoyAr = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());

const dias = (desde: string, hasta: string) =>
  Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86400000);

function Encabezado({ titulo, sub }: { titulo: string; sub?: string }) {
  return (
    <header className="bg-[#0f1b2d] px-4 py-8 text-center text-white">
      <p className="text-xs font-semibold uppercase tracking-widest text-[#6cc72f]">De Nunzio Negocios Inmobiliarios</p>
      <h1 className="mt-2 font-display text-2xl font-bold sm:text-3xl">{titulo}</h1>
      {sub && <p className="mt-1 text-sm text-white/70">{sub}</p>}
    </header>
  );
}

export default async function MisCuotasPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const admin = await getSupabaseAdminClient();
  const portal = admin ? await cargarPortalCuotas(admin, token) : null;

  if (!portal) {
    return (
      <main className="min-h-screen bg-slate-50">
        <Encabezado titulo="Link no válido" />
        <p className="mx-auto max-w-md p-6 text-center text-sm text-slate-600">
          Este link no existe o fue renovado. Pedile a la inmobiliaria tu link actualizado por WhatsApp al 11-2742-4512.
        </p>
      </main>
    );
  }

  const hoy = hoyAr();
  const m = portal.moneda;
  const pagadas = portal.cuotas.filter((c) => c.pagada);
  const pendientes = portal.cuotas.filter((c) => !c.pagada).sort((a, b) => a.vencimiento.localeCompare(b.vencimiento));
  const vencidas = pendientes.filter((c) => c.vencimiento < hoy);
  const proxima = pendientes.find((c) => c.vencimiento >= hoy) ?? null;
  const total = portal.totalCuotas || portal.cuotas.length;
  const pct = total ? Math.round((pagadas.length / total) * 100) : 0;
  const totalPagado = pagadas.reduce((s, c) => s + (c.montoPagadoUsd ?? c.montoUsd), 0);
  const saldo = pendientes.reduce((s, c) => s + c.montoUsd, 0);
  const deuda = vencidas.reduce((s, c) => s + c.montoUsd, 0);
  // Instrucciones de pago para la cuota más vieja sin pagar (la vencida, o si no la próxima).
  const aPagar = pendientes[0] ?? null;
  const [cuentas, dolar] = aPagar ? await Promise.all([cuentasParaCliente(admin!, portal.proyectoId), getDolarBlue()]) : [null, null];
  const wa = `https://wa.me/5491127424512?text=${encodeURIComponent(`Hola, soy ${portal.nombre}. Consulta sobre mis cuotas${portal.proyecto ? ` de ${portal.proyecto}` : ""}.`)}`;

  return (
    <main className="min-h-screen bg-slate-50 pb-16">
      <Encabezado titulo="Mis cuotas" sub={portal.nombre} />
      <div className="mx-auto max-w-2xl space-y-5 px-4 pt-6">
        <section className="rounded-2xl bg-white p-5 shadow-sm">
          {portal.proyecto && <p className="text-xs font-semibold uppercase text-slate-500">{portal.proyecto}</p>}
          {portal.lotes.length > 0 && (
            <p className="text-lg font-bold text-slate-900">
              {portal.lotes.map((l) => `Manzana ${l.manzana} · Lote ${l.numero}`).join(" / ")}
            </p>
          )}
          {portal.ubicacion && <p className="text-sm text-slate-500">{portal.ubicacion}</p>}

          <div className="mt-5">
            <div className="flex items-end justify-between">
              <p className="text-sm font-semibold text-slate-700">Cuotas pagas</p>
              <p className="font-display text-3xl font-bold text-slate-900">
                {pagadas.length}
                <span className="text-lg font-semibold text-slate-400"> de {total}</span>
              </p>
            </div>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-[#6cc72f]" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-1 text-right text-xs text-slate-500">{pct}% del plan</p>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Pagado en cuotas</p>
              <p className="font-semibold text-slate-900">{monto(totalPagado, m)}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Saldo pendiente</p>
              <p className="font-semibold text-slate-900">{monto(saldo, m)}</p>
            </div>
          </div>
        </section>

        {vencidas.length > 0 && (
          <section className="rounded-2xl bg-red-600 p-5 text-white shadow-sm">
            <p className="text-base font-bold">
              Tenés {vencidas.length} cuota{vencidas.length === 1 ? "" : "s"} vencida{vencidas.length === 1 ? "" : "s"}
            </p>
            <p className="mt-1 text-sm">
              Total vencido: <b>{monto(deuda, m)}</b>. Escribinos para regularizar.
            </p>
          </section>
        )}

        {pendientes.length === 0 && portal.cuotas.length > 0 && (
          <section className="rounded-2xl bg-emerald-600 p-5 text-center text-white shadow-sm">
            <p className="text-lg font-bold">¡Plan terminado!</p>
            <p className="text-sm">Abonaste todas las cuotas de tu plan.</p>
          </section>
        )}

        {aPagar && cuentas && (
          <InstruccionesPago
            cuotaNumero={aPagar.numero}
            monto={aPagar.montoUsd}
            monedaPlan={m}
            honorario={portal.honorario && portal.honorario.moneda === m ? portal.honorario.monto : null}
            cuentas={cuentas}
            dolar={dolar ? { venta: dolar.venta, fecha: dolar.fecha } : null}
          />
        )}

        {portal.cuotas.length === 0 ? (
          <p className="rounded-xl bg-white p-4 text-sm text-slate-600 shadow-sm">
            Todavía no se generaron tus cuotas. Te avisamos cuando estén listas.
          </p>
        ) : (
          <section className="rounded-2xl bg-white p-5 shadow-sm">
            <div className="flex items-baseline justify-between">
              <p className="text-base font-bold text-slate-900">Tu plan de {total} cuotas</p>
              <p className="text-xs text-slate-500">{pct}% pago</p>
            </div>

            {/* Grilla de casilleros: una casilla por cuota */}
            <div className="mt-3 grid grid-cols-10 gap-1 sm:grid-cols-15">
              {Array.from({ length: total }, (_, k) => {
                const n = k + 1;
                const c = portal.cuotas.find((x) => x.numero === n);
                const vencida = !!c && !c.pagada && c.vencimiento < hoy;
                const esProxima = !!proxima && proxima.numero === n;
                const clase = c?.pagada
                  ? "bg-[#6cc72f] text-[#173404]"
                  : vencida
                    ? "bg-red-500 text-white"
                    : esProxima
                      ? "bg-amber-400 font-bold text-amber-950"
                      : "bg-slate-200 text-slate-400";
                const titulo = c
                  ? c.pagada
                    ? `Cuota ${n}: pagada el ${fecha(c.pagadoEn)}`
                    : `Cuota ${n}: vence el ${fecha(c.vencimiento)}`
                  : `Cuota ${n}`;
                return (
                  <div key={n} title={titulo} className={`flex aspect-square items-center justify-center rounded text-[10px] ${clase}`}>
                    {n}
                  </div>
                );
              })}
            </div>
            <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-500">
              <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-[#6cc72f]" /> Pagada</span>
              <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> Próxima</span>
              {vencidas.length > 0 && <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-red-500" /> Vencida</span>}
              <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-slate-200" /> Pendiente</span>
            </div>

            {/* Próxima cuota con desglose */}
            {proxima && (
              <div className="mt-4 rounded-xl bg-[#0f1b2d] p-4 text-white">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[#6cc72f]">
                  Cuota {proxima.numero} · vence el {fecha(proxima.vencimiento)}
                  {(() => {
                    const d = dias(hoy, proxima.vencimiento);
                    return d === 0 ? " (hoy)" : d === 1 ? " (mañana)" : ` (en ${d} días)`;
                  })()}
                </p>
                <p className="mt-1 font-display text-3xl font-bold">{monto(proxima.montoUsd, m)}</p>
                {portal.honorario && portal.honorario.moneda === m && proxima.montoUsd > portal.honorario.monto && (
                  <>
                  <div className="mt-3 flex h-6 overflow-hidden rounded-md text-[11px] font-semibold">
                    <div
                      className="flex items-center bg-white/90 pl-2 text-[#0f1b2d]"
                      style={{ flex: proxima.montoUsd - portal.honorario.monto }}
                    >
                      Lote
                    </div>
                    <div className="flex min-w-[44px] items-center justify-center bg-[#6cc72f] text-[#173404]" style={{ flex: portal.honorario.monto * 3 }}>
                      Gestión
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
                    <div className="rounded-lg bg-white/10 px-3 py-2">
                      <p className="text-[11px] text-slate-300">Cuota del lote</p>
                      <p className="font-semibold">{monto(proxima.montoUsd - portal.honorario.monto, m)}</p>
                    </div>
                    <div className="rounded-lg bg-white/10 px-3 py-2">
                      <p className="text-[11px] text-slate-300">Gestión de cobranza</p>
                      <p className="font-semibold">{monto(portal.honorario.monto, m)}</p>
                    </div>
                  </div>
                  </>
                )}
              </div>
            )}

            {/* Cuotas pagadas agrupadas (desplegable) */}
            {pagadas.length > 0 && (
              <details className="mt-4 rounded-xl bg-emerald-50">
                <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm">
                  <span className="font-semibold text-emerald-900">
                    {pagadas.length} cuota{pagadas.length === 1 ? "" : "s"} pagada{pagadas.length === 1 ? "" : "s"}
                  </span>
                  <span className="text-xs text-emerald-800">{monto(totalPagado, m)} · ver detalle ▾</span>
                </summary>
                <ul className="divide-y divide-emerald-100 px-4 pb-2">
                  {pagadas.map((c) => (
                    <li key={c.numero} className="flex justify-between py-2 text-sm">
                      <span className="text-slate-700">Cuota {c.numero}</span>
                      <span className="flex items-center gap-3 text-slate-500">
                        {monto(c.montoPagadoUsd ?? c.montoUsd, m)} · {fecha(c.pagadoEn)}
                        <a
                          href={`/api/mis-cuotas/${token}/recibo/${c.numero}`}
                          target="_blank"
                          className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-[#2f7d16] ring-1 ring-emerald-200"
                        >
                          Recibo
                        </a>
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            {/* Pendientes agrupadas por año */}
            {(() => {
              const resto = pendientes.filter((c) => !proxima || c.numero !== proxima.numero);
              const porAnio = new Map<string, typeof resto>();
              for (const c of resto) {
                const a = c.vencimiento.slice(0, 4);
                porAnio.set(a, [...(porAnio.get(a) ?? []), c]);
              }
              return [...porAnio.entries()].map(([anio, cs]) => (
                <details key={anio} className="mt-2 rounded-xl border border-slate-200">
                  <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm">
                    <span className="font-semibold text-slate-800">{anio}</span>
                    <span className="text-xs text-slate-500">
                      {cs.length} cuota{cs.length === 1 ? "" : "s"} · {monto(cs.reduce((t, c) => t + c.montoUsd, 0), m)} ▾
                    </span>
                  </summary>
                  <ul className="divide-y divide-slate-100 px-4 pb-2">
                    {cs.map((c) => (
                      <li key={c.numero} className="flex justify-between py-2 text-sm">
                        <span className={c.vencimiento < hoy ? "font-semibold text-red-700" : "text-slate-700"}>Cuota {c.numero}</span>
                        <span className="text-slate-500">
                          {monto(c.montoUsd, m)} · {c.vencimiento < hoy ? "vencida el" : "vence el"} {fecha(c.vencimiento)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              ));
            })()}
          </section>
        )}

        <a
          href={wa}
          className="block rounded-full bg-[#25d366] px-6 py-3 text-center font-semibold text-white shadow-sm"
        >
          Consultas por WhatsApp
        </a>
      </div>
    </main>
  );
}
