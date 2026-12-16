"use client";

import { useMemo, useState, useTransition } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, ChevronUp, Clock, Pencil, Plus, Trash2 } from "lucide-react";
import DescargarPagares from "@/components/admin/DescargarPagares";
import {
  agregarCuotaAction,
  desmarcarCuotaPagadaAction,
  editarCuotaAction,
  eliminarCuotaAction,
  anularOperacionAction,
  guardarHonorarioCobranzaAction,
  guardarFacturarHonorarioAction,
  marcarCuotaPagadaAction,
} from "@/lib/admin/actions";
import { formatArs, formatUsd } from "@/lib/utils";
import { buildWhatsappClienteUrl } from "@/lib/whatsapp";
import type { ClienteCobranzas, Cuota, MedioPago, MonedaHonorario } from "@/types/site";

function hoyIso() {
  return new Date().toISOString().slice(0, 10);
}

function mesActual() {
  return hoyIso().slice(0, 7);
}

function formatearFecha(fecha: string) {
  return new Date(`${fecha}T12:00:00`).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

const LABEL_MEDIO_PAGO: Record<MedioPago, string> = {
  transferencia: "Transferencia",
  efectivo: "Efectivo",
  mercadopago: "Mercado Pago",
};

type Honorario = { monto: number; moneda: MonedaHonorario } | null;

const fmtHonorario = (h: NonNullable<Honorario>) => (h.moneda === "ARS" ? formatArs(h.monto) : formatUsd(h.monto));
const fmtMoneda = (monto: number, moneda: MonedaHonorario) => (moneda === "ARS" ? formatArs(monto) : formatUsd(monto));

/** Lo que le queda a la desarrolladora de una cuota después de los honorarios. */
function netoDesarrolladora(monto: number, moneda: MonedaHonorario, h: Honorario) {
  if (!h) return fmtMoneda(monto, moneda);
  if (h.moneda === moneda) return fmtMoneda(Math.max(0, monto - h.monto), moneda);
  return `${fmtMoneda(monto, moneda)} − ${fmtMoneda(h.monto, h.moneda)}`;
}

/** Suma por moneda y lo muestra como "1.200 USD + $ 500.000". */
function sumaPorMoneda(items: { monto: number; moneda: MonedaHonorario }[]) {
  const t = { USD: 0, ARS: 0 };
  for (const i of items) t[i.moneda] += i.monto;
  const partes = [t.USD || !t.ARS ? formatUsd(t.USD) : "", t.ARS ? formatArs(t.ARS) : ""].filter(Boolean);
  return partes.join(" + ");
}

const monedaDe = (c: Cuota): MonedaHonorario => (c.moneda === "ARS" ? "ARS" : "USD");
const montoCobrado = (c: Cuota) => c.montoPagadoUsd ?? c.montoUsd;

function FilaCuota({ cuota, honorario, faltaDespues }: { cuota: Cuota; honorario: Honorario; faltaDespues: number }) {
  const [editando, setEditando] = useState(false);
  const [monto, setMonto] = useState(cuota.montoUsd.toString());
  const [fecha, setFecha] = useState(hoyIso());
  const [medioPago, setMedioPago] = useState<MedioPago | "">(cuota.medioPago ?? "");
  const [enPesos, setEnPesos] = useState(false);
  const [pesos, setPesos] = useState("");
  const [cotizacion, setCotizacion] = useState("");
  const [modificando, setModificando] = useState(false);
  const [nuevoMonto, setNuevoMonto] = useState(cuota.montoUsd.toString());
  const [nuevaFecha, setNuevaFecha] = useState(cuota.vencimiento);
  const [, startTransition] = useTransition();
  const moneda = monedaDe(cuota);

  const guardarCambios = () => {
    startTransition(() => {
      editarCuotaAction(cuota.id, nuevoMonto, nuevaFecha).then((res) => {
        if (!res.ok) alert(`No se pudo modificar la cuota: ${res.error}`);
        else setModificando(false);
      });
    });
  };

  const borrar = () => {
    if (!confirm(`¿Borrar la cuota ${cuota.numero}? Las siguientes se renumeran.`)) return;
    startTransition(() => {
      eliminarCuotaAction(cuota.id).then((res) => {
        if (!res.ok) alert(`No se pudo borrar la cuota: ${res.error}`);
      });
    });
  };
  const leerNum = (t: string) => {
    let v = t.trim().replace(/[$\s]/g, "");
    if (v.includes(",")) v = v.replace(/\./g, "").replace(",", ".");
    else if (/^\d{1,3}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, "");
    return Number(v);
  };
  const equivalenteUsd = enPesos && leerNum(pesos) > 0 && leerNum(cotizacion) > 0 ? leerNum(pesos) / leerNum(cotizacion) : null;

  const confirmarPago = () => {
    startTransition(() => {
      marcarCuotaPagadaAction(cuota.id, monto, fecha, medioPago, enPesos ? { montoArs: pesos, cotizacion } : undefined).then((res) => {
        if (!res.ok) alert(`No se pudo marcar la cuota como pagada: ${res.error}`);
        else setEditando(false);
      });
    });
  };

  const [pidiendoClave, setPidiendoClave] = useState(false);
  const [clave, setClave] = useState("");
  const deshacer = () => {
    if (!confirm(`¿Borrar el pago de la cuota ${cuota.numero}? Te voy a pedir la clave del sistema.`)) return;
    setClave("");
    setPidiendoClave(true);
  };
  const confirmarBorrado = () => {
    startTransition(() => {
      desmarcarCuotaPagadaAction(cuota.id, clave).then((res) => {
        setClave("");
        if (!res.ok) alert(res.error ?? "No se pudo borrar el pago.");
        else setPidiendoClave(false);
      });
    });
  };

  return (
    <tr className="border-b border-black/5 transition-colors last:border-0 even:bg-[#faf6ec] hover:bg-brand-gold-100/60">
      <td
        className={`border-l-4 px-3 py-2 font-medium text-brand-black/70 ${
          cuota.pagada ? "border-l-emerald-500" : cuota.diasMora > 0 ? "border-l-red-500" : "border-l-transparent"
        }`}
      >
        {cuota.numero}
      </td>
      <td className="px-3 py-2 text-brand-black/70">
        {modificando ? (
          <input
            type="date"
            value={nuevaFecha}
            onChange={(e) => setNuevaFecha(e.target.value)}
            className="rounded-lg border border-black/10 px-1.5 py-1 text-xs"
          />
        ) : (
          formatearFecha(cuota.vencimiento)
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-right text-brand-black/70">
        {modificando ? (
          <span className="inline-flex items-center gap-1">
            {moneda === "ARS" && <span className="text-xs text-brand-black/50">$</span>}
            <input
              inputMode="decimal"
              value={nuevoMonto}
              onChange={(e) => setNuevoMonto(e.target.value)}
              className="w-24 rounded-lg border border-black/10 px-1.5 py-1 text-right text-xs"
            />
            {moneda === "USD" && <span className="text-xs text-brand-black/50">USD</span>}
          </span>
        ) : (
          fmtMoneda(cuota.pagada ? montoCobrado(cuota) : cuota.montoUsd, moneda)
        )}
        {cuota.pagada && cuota.montoPagadoArs ? (
          <span className="block text-[11px] text-brand-black/45">
            pagó {formatArs(cuota.montoPagadoArs)}
            {cuota.cotizacion ? ` · TC ${formatArs(cuota.cotizacion)}` : ""}
          </span>
        ) : null}
      </td>
      {honorario && (
        <>
          <td className="whitespace-nowrap px-3 py-2 text-right font-medium text-brand-green-700">{fmtHonorario(honorario)}</td>
          <td className="whitespace-nowrap px-3 py-2 text-right text-brand-black/70">
            {netoDesarrolladora(cuota.pagada ? montoCobrado(cuota) : cuota.montoUsd, moneda, honorario)}
          </td>
          <td className="whitespace-nowrap px-3 py-2 text-right text-brand-black/60">{fmtMoneda(faltaDespues, honorario.moneda)}</td>
        </>
      )}
      <td className="px-3 py-2">
        {cuota.pagada ? (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              Pagada
              {cuota.pagadoEn ? <span className="font-medium text-emerald-700/80">· {formatearFecha(cuota.pagadoEn.slice(0, 10))}</span> : null}
              {cuota.medioPago ? <span className="font-medium text-emerald-700/80">· {LABEL_MEDIO_PAGO[cuota.medioPago]}</span> : null}
            </span>
            {pidiendoClave ? (
              <span className="inline-flex items-center gap-1">
                <input
                  type="password"
                  autoFocus
                  autoComplete="current-password"
                  placeholder="Clave del sistema"
                  value={clave}
                  onChange={(e) => setClave(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && clave && confirmarBorrado()}
                  className="w-32 rounded border border-black/15 px-2 py-0.5 text-xs"
                />
                <button type="button" disabled={!clave} onClick={confirmarBorrado} className="rounded bg-red-600 px-2 py-0.5 text-xs font-semibold text-white disabled:opacity-50">
                  Borrar pago
                </button>
                <button type="button" onClick={() => setPidiendoClave(false)} className="text-xs text-brand-black/50 underline">
                  Cancelar
                </button>
              </span>
            ) : (
              <button type="button" onClick={deshacer} className="text-xs text-brand-black/40 underline hover:text-brand-black/60">
                Deshacer
              </button>
            )}
          </span>
        ) : cuota.diasMora > 0 ? (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 ring-1 ring-red-200">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {cuota.diasMora} día{cuota.diasMora === 1 ? "" : "s"} de mora
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-black/[0.04] px-2.5 py-1 text-xs font-semibold text-brand-black/55 ring-1 ring-black/10">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            Pendiente
          </span>
        )}
      </td>
      <td className="px-3 py-2 text-right">
        {!cuota.pagada && modificando && (
          <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
            <button type="button" onClick={guardarCambios} className="rounded-full bg-brand-green-700 px-2.5 py-1 text-xs font-semibold text-white">
              Guardar
            </button>
            <button
              type="button"
              onClick={() => { setModificando(false); setNuevoMonto(cuota.montoUsd.toString()); setNuevaFecha(cuota.vencimiento); }}
              className="text-xs text-brand-black/40"
            >
              Cancelar
            </button>
          </span>
        )}
        {!cuota.pagada &&
          !modificando &&
          (editando ? (
            <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
              {moneda === "USD" && (
                <label className="flex items-center gap-1 text-xs text-brand-black/60">
                  <input type="checkbox" checked={enPesos} onChange={(e) => setEnPesos(e.target.checked)} className="accent-brand-green-700" />
                  Pagó en pesos
                </label>
              )}
              {enPesos ? (
                <>
                  <input
                    inputMode="decimal"
                    placeholder="$ recibidos"
                    value={pesos}
                    onChange={(e) => setPesos(e.target.value)}
                    className="w-28 rounded-lg border border-black/10 px-1.5 py-1 text-xs"
                  />
                  <input
                    inputMode="decimal"
                    placeholder="Tipo de cambio"
                    value={cotizacion}
                    onChange={(e) => setCotizacion(e.target.value)}
                    className="w-24 rounded-lg border border-black/10 px-1.5 py-1 text-xs"
                  />
                  {equivalenteUsd !== null && <span className="text-xs text-brand-black/50">= {formatUsd(Math.round(equivalenteUsd * 100) / 100)}</span>}
                </>
              ) : (
                <span className="inline-flex items-center gap-1">
                  {moneda === "ARS" && <span className="text-xs text-brand-black/50">$</span>}
                  <input
                    inputMode="decimal"
                    value={monto}
                    onChange={(e) => setMonto(e.target.value)}
                    className="w-24 rounded-lg border border-black/10 px-1.5 py-1 text-xs"
                  />
                  {moneda === "USD" && <span className="text-xs text-brand-black/50">USD</span>}
                </span>
              )}
              <input
                type="date"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                className="rounded-lg border border-black/10 px-1.5 py-1 text-xs"
              />
              <select
                value={medioPago}
                onChange={(e) => setMedioPago(e.target.value as MedioPago | "")}
                className="rounded-lg border border-black/10 px-1.5 py-1 text-xs"
              >
                <option value="">Medio de pago</option>
                <option value="transferencia">Transferencia</option>
                <option value="efectivo">Efectivo</option>
              </select>
              <button
                type="button"
                onClick={confirmarPago}
                className="rounded-full bg-brand-green-700 px-2.5 py-1 text-xs font-semibold text-white"
              >
                Confirmar
              </button>
              <button type="button" onClick={() => setEditando(false)} className="text-xs text-brand-black/40">
                Cancelar
              </button>
            </span>
          ) : (
            <span className="inline-flex items-center justify-end gap-1">
              <button
                type="button"
                onClick={() => setEditando(true)}
                className="whitespace-nowrap rounded-full border border-brand-green-600/40 px-3 py-1 text-xs font-medium text-brand-green-700 hover:bg-brand-green-700/5"
              >
                Marcar pagada
              </button>
              <button type="button" onClick={() => setModificando(true)} className="rounded-lg p-1.5 text-brand-black/50 hover:bg-black/5" aria-label="Modificar cuota" title="Modificar monto o vencimiento">
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={borrar} className="rounded-lg p-1.5 text-red-600/70 hover:bg-red-50" aria-label="Borrar cuota" title="Borrar cuota">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
      </td>
    </tr>
  );
}

/** Marcar varias cuotas como pagadas de una sola vez (desde la cuota N hasta la M). */
function MarcarPorBloque({ cliente }: { cliente: ClienteCobranzas }) {
  const pendientes = cliente.cuotas.filter((c) => !c.pagada).sort((a, b) => a.numero - b.numero);
  const [abierto, setAbierto] = useState(false);
  const [desde, setDesde] = useState(String(pendientes[0]?.numero ?? ""));
  const [hasta, setHasta] = useState(String(pendientes[0]?.numero ?? ""));
  const [fecha, setFecha] = useState(hoyIso());
  const [medio, setMedio] = useState<MedioPago | "">("transferencia");
  const [progreso, setProgreso] = useState("");
  const [pend, start] = useTransition();
  if (!pendientes.length) return null;

  const d = Number(desde);
  const h = Number(hasta);
  const elegidas = pendientes.filter((c) => c.numero >= d && c.numero <= h);
  const total = elegidas.reduce((t, c) => t + c.montoUsd, 0);

  const marcar = () => {
    if (!elegidas.length) return;
    if (!confirm(`Vas a marcar como pagadas ${elegidas.length} cuota${elegidas.length === 1 ? "" : "s"} (de la ${d} a la ${h}), con fecha ${formatearFecha(fecha)}. ¿Confirmás?`)) return;
    start(async () => {
      let ok = 0;
      for (const c of elegidas) {
        setProgreso(`Marcando cuota ${c.numero}… (${ok + 1} de ${elegidas.length})`);
        const r = await marcarCuotaPagadaAction(c.id, "", fecha, medio || undefined);
        if (!r.ok) {
          setProgreso(`Se marcaron ${ok}. Falló la cuota ${c.numero}: ${r.error}`);
          return;
        }
        ok++;
      }
      setProgreso(`Listo: ${ok} cuota${ok === 1 ? "" : "s"} marcada${ok === 1 ? "" : "s"} como pagada${ok === 1 ? "" : "s"}.`);
      setAbierto(false);
    });
  };

  return (
    <div className="border-t border-black/5 px-4 py-3">
      {!abierto ? (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setAbierto(true)}
            className="rounded-full bg-brand-green-700 px-3 py-1.5 text-xs font-semibold text-white"
          >
            Marcar pagadas por bloque
          </button>
          {progreso && <span className="text-xs text-brand-black/60">{progreso}</span>}
        </div>
      ) : (
        <div className="rounded-xl bg-brand-green-700/5 p-3">
          <p className="text-xs font-semibold text-brand-black/70">Marcar varias cuotas como pagadas</p>
          <div className="mt-2 flex flex-wrap items-end gap-2 text-xs">
            <label className="flex flex-col gap-1">
              Desde cuota
              <select value={desde} onChange={(e) => setDesde(e.target.value)} className="rounded-lg border border-black/10 px-2 py-1.5 text-sm">
                {pendientes.map((c) => (
                  <option key={c.id} value={c.numero}>
                    {c.numero}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              Hasta cuota
              <select value={hasta} onChange={(e) => setHasta(e.target.value)} className="rounded-lg border border-black/10 px-2 py-1.5 text-sm">
                {pendientes
                  .filter((c) => c.numero >= d)
                  .map((c) => (
                    <option key={c.id} value={c.numero}>
                      {c.numero}
                    </option>
                  ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              Fecha de pago
              <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className="rounded-lg border border-black/10 px-2 py-1.5 text-sm" />
            </label>
            <label className="flex flex-col gap-1">
              Medio de pago
              <select value={medio} onChange={(e) => setMedio(e.target.value as MedioPago | "")} className="rounded-lg border border-black/10 px-2 py-1.5 text-sm">
                <option value="transferencia">Transferencia</option>
                <option value="efectivo">Efectivo</option>
                <option value="mercadopago">Mercado Pago</option>
                <option value="">Sin especificar</option>
              </select>
            </label>
          </div>
          <p className="mt-2 text-xs text-brand-black/60">
            {elegidas.length} cuota{elegidas.length === 1 ? "" : "s"} · total {fmtMoneda(total, cliente.planFinanciacion?.moneda === "ARS" ? "ARS" : "USD")} · cada una por su monto
            {cliente.honorarioCobranza && cliente.facturarHonorario ? " · se genera la factura del honorario de cada cuota" : ""}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={pend || !elegidas.length}
              onClick={marcar}
              className="rounded-full bg-brand-green-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
            >
              {pend ? "Marcando…" : `Marcar ${elegidas.length} como pagada${elegidas.length === 1 ? "" : "s"}`}
            </button>
            <button type="button" disabled={pend} onClick={() => setAbierto(false)} className="rounded-full px-3 py-1.5 text-xs text-brand-black/60">
              Cancelar
            </button>
            {progreso && <span className="text-xs text-brand-black/60">{progreso}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

function AgregarCuota({ cliente }: { cliente: ClienteCobranzas }) {
  const ultima = cliente.cuotas[cliente.cuotas.length - 1];
  const moneda: MonedaHonorario = cliente.planFinanciacion?.moneda === "ARS" ? "ARS" : "USD";
  const sugerida = () => {
    if (!ultima) return hoyIso();
    const [a, m, d] = ultima.vencimiento.split("-").map(Number);
    const f = new Date(Date.UTC(a, m, 1));
    const dia = Math.min(d, new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + 1, 0)).getUTCDate());
    return `${f.getUTCFullYear()}-${String(f.getUTCMonth() + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
  };
  const [abierto, setAbierto] = useState(false);
  const [monto, setMonto] = useState(ultima?.montoUsd.toString() ?? cliente.planFinanciacion?.valorCuotaUsd.toString() ?? "");
  const [fecha, setFecha] = useState(sugerida);
  const [pend, start] = useTransition();
  const agregar = () =>
    start(async () => {
      const r = await agregarCuotaAction(cliente.leadId, monto, fecha);
      if (!r.ok) alert(`No se pudo agregar la cuota: ${r.error}`);
      else setAbierto(false);
    });
  if (!abierto)
    return (
      <button type="button" onClick={() => { setFecha(sugerida()); setAbierto(true); }} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-green-700 hover:underline">
        <Plus className="h-3.5 w-3.5" /> Agregar cuota
      </button>
    );
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-xs">
      <span className="text-brand-black/50">Nueva cuota:</span>
      {moneda === "ARS" && <span className="text-brand-black/50">$</span>}
      <input inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} className="w-24 rounded-lg border border-black/10 px-1.5 py-1" />
      {moneda === "USD" && <span className="text-brand-black/50">USD</span>}
      <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className="rounded-lg border border-black/10 px-1.5 py-1" />
      <button type="button" onClick={agregar} disabled={pend} className="rounded-full bg-brand-green-700 px-2.5 py-1 font-semibold text-white disabled:opacity-60">
        Agregar
      </button>
      <button type="button" onClick={() => setAbierto(false)} className="text-brand-black/40">
        Cancelar
      </button>
    </span>
  );
}

function HonorariosCobranza({ cliente }: { cliente: ClienteCobranzas }) {
  const [monto, setMonto] = useState(cliente.honorarioCobranza?.toString() ?? "");
  const [moneda, setMoneda] = useState<MonedaHonorario>(cliente.honorarioCobranzaMoneda);
  const [mensaje, setMensaje] = useState("");
  const [facturar, setFacturar] = useState(cliente.facturarHonorario);
  const [pend, start] = useTransition();
  const cambio = monto !== (cliente.honorarioCobranza?.toString() ?? "") || moneda !== cliente.honorarioCobranzaMoneda;
  const guardar = () =>
    start(async () => {
      const r = await guardarHonorarioCobranzaAction(cliente.leadId, monto, moneda);
      setMensaje(r.ok ? "Guardado." : r.error);
    });
  return (
    <div className="border-t border-black/5 p-4">
      <p className="text-xs font-medium text-brand-black/50">Mis honorarios de gestión de cobranza (se descuentan de cada cuota)</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <input
          inputMode="decimal"
          placeholder="Monto por cuota"
          value={monto}
          onChange={(e) => { setMonto(e.target.value); setMensaje(""); }}
          className="w-36 rounded-lg border border-black/10 px-2 py-1.5 text-sm"
        />
        <select
          value={moneda}
          onChange={(e) => { setMoneda(e.target.value as MonedaHonorario); setMensaje(""); }}
          className="rounded-lg border border-black/10 px-2 py-1.5 text-sm"
        >
          <option value="USD">USD</option>
          <option value="ARS">Pesos</option>
        </select>
        <span className="text-xs text-brand-black/50">por cuota</span>
        {cambio && (
          <button type="button" onClick={guardar} disabled={pend} className="rounded-full bg-brand-green-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60">
            {pend ? "Guardando…" : "Guardar"}
          </button>
        )}
        {mensaje && <span className="text-xs text-brand-black/60">{mensaje}</span>}
      </div>
      {cliente.honorarioCobranza ? (
        <label className="mt-2 flex items-center gap-2 text-xs text-brand-black/70">
          <input
            type="checkbox"
            checked={facturar}
            disabled={pend}
            onChange={(e) => {
              const v = e.target.checked;
              setFacturar(v);
              start(async () => {
                const r = await guardarFacturarHonorarioAction(cliente.leadId, v);
                setMensaje(r.ok ? (v ? "Se va a facturar en ARCA." : "No se factura en ARCA.") : r.error);
                if (!r.ok) setFacturar(!v);
              });
            }}
          />
          Facturar este honorario en ARCA {facturar ? "(sí)" : "(no: se registra pero no se emite factura)"}
        </label>
      ) : null}
    </div>
  );
}

function TarjetaCliente({ cliente }: { cliente: ClienteCobranzas }) {
  const [abierto, setAbierto] = useState(false);
  const honorario: Honorario = cliente.honorarioCobranza ? { monto: cliente.honorarioCobranza, moneda: cliente.honorarioCobranzaMoneda } : null;
  const { cuotas } = cliente;
  const pagadas = cuotas.filter((c) => c.pagada).length;
  const enMora = cuotas.filter((c) => c.diasMora > 0).length;
  const proximaPendiente = cuotas.find((c) => !c.pagada);
  const nombreCompleto = `${cliente.nombre} ${cliente.apellido ?? ""}`.trim();
  const loteTexto = cliente.lotes.map((l) => `Lote ${l.numero}`).join(", ");
  const monedaPlan: MonedaHonorario = cliente.planFinanciacion?.moneda === "ARS" ? "ARS" : "USD";
  const totalCobrado = cuotas.filter((c) => c.pagada).reduce((acc, c) => acc + montoCobrado(c), 0);
  const avance = cuotas.length ? Math.round((pagadas / cuotas.length) * 100) : 0;
  const estadoCliente =
    cuotas.length === 0 ? "sin_cuotas" : enMora > 0 ? "mora" : pagadas === cuotas.length ? "cancelado" : "al_dia";
  const ESTADO_TARJETA = {
    mora: { barra: "border-l-red-500", chip: "bg-red-50 text-red-700 ring-red-200", texto: "En mora", Icono: AlertCircle },
    al_dia: { barra: "border-l-emerald-500", chip: "bg-emerald-50 text-emerald-700 ring-emerald-200", texto: "Al día", Icono: CheckCircle2 },
    cancelado: { barra: "border-l-emerald-600", chip: "bg-emerald-600 text-white ring-emerald-600", texto: "Plan cancelado", Icono: CheckCircle2 },
    sin_cuotas: { barra: "border-l-amber-400", chip: "bg-amber-50 text-amber-700 ring-amber-200", texto: "Sin cuotas", Icono: Clock },
  }[estadoCliente];

  return (
    <div className={`overflow-hidden rounded-2xl border border-l-4 border-black/5 bg-white shadow-sm transition-shadow hover:shadow-md ${ESTADO_TARJETA.barra}`}>
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        className="flex w-full items-center justify-between gap-3 p-4 text-left"
      >
        <div>
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-brand-black">
            {nombreCompleto}
            <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${ESTADO_TARJETA.chip}`}>
              <ESTADO_TARJETA.Icono className="h-3.5 w-3.5" />
              {ESTADO_TARJETA.texto}
            </span>
          </p>
          <p className="text-xs text-brand-black/50">
            {cliente.proyectoNombre}
            {cliente.manzana ? ` — Manzana ${cliente.manzana}` : ""}
            {loteTexto ? ` — ${loteTexto}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-3 text-right">
          <div>
            {cuotas.length > 0 ? (
              <p className="text-xs text-brand-black/50">
                {pagadas}/{cuotas.length} cuotas pagadas
                {proximaPendiente ? ` · próx. vence ${formatearFecha(proximaPendiente.vencimiento)}` : ""}
              </p>
            ) : null}
            {cuotas.length > 0 ? (
              <div className="my-1 ml-auto h-1.5 w-44 overflow-hidden rounded-full bg-black/[0.07]" title={`${avance}% del plan pagado`}>
                <div className={`h-full rounded-full ${enMora > 0 ? "bg-red-400" : "bg-emerald-500"}`} style={{ width: `${avance}%` }} />
              </div>
            ) : null}
            {cuotas.length > 0 && honorario ? (
              <p className="text-xs font-semibold text-brand-green-700">
                Mis honorarios: {fmtMoneda(honorario.monto * pagadas, honorario.moneda)} de {fmtMoneda(honorario.monto * cuotas.length, honorario.moneda)}
              </p>
            ) : cuotas.length > 0 ? null : (
              <p className="text-xs font-medium text-amber-600">Seña abonada — faltan generar las cuotas</p>
            )}
            {enMora > 0 && (
              <p className="text-xs font-semibold text-red-600">
                {enMora} cuota{enMora === 1 ? "" : "s"} en mora
              </p>
            )}
          </div>
          {abierto ? <ChevronUp className="h-4 w-4 text-brand-black/40" /> : <ChevronDown className="h-4 w-4 text-brand-black/40" />}
        </div>
      </button>

      {abierto && (
        <div className="border-t border-black/5">
          <div className="grid gap-3 p-4 text-xs sm:grid-cols-2">
            <div>
              <p className="font-medium text-brand-black/50">Contacto</p>
              <p className="mt-0.5 text-brand-black/80">{cliente.email}</p>
              <p className="text-brand-black/80">{cliente.telefono}</p>
              {cliente.linkPortal && <LinkPortalCliente cliente={cliente} pagadas={pagadas} />}
            </div>
            <div>
              <p className="font-medium text-brand-black/50">Plan elegido</p>
              {cliente.planFinanciacion ? (
                <p className="mt-0.5 text-brand-black/80">
                  Anticipo {fmtMoneda(cliente.planFinanciacion.anticipoUsd, cliente.planFinanciacion.monedaAnticipo ?? monedaPlan)} + {cliente.planFinanciacion.cuotas} cuotas de{" "}
                  {fmtMoneda(cliente.planFinanciacion.valorCuotaUsd, monedaPlan)}
                  {monedaPlan === "ARS" && <span className="ml-1 rounded bg-sky-100 px-1 text-[10px] font-semibold text-sky-800">CUOTAS EN PESOS</span>}
                </p>
              ) : (
                <p className="mt-0.5 text-brand-black/40">Sin plan cargado</p>
              )}
            </div>
            <div>
              <p className="font-medium text-brand-black/50">Seña abonada</p>
              {cliente.senaImporteArs ? (
                <p className="mt-0.5 text-brand-black/80">
                  {formatArs(cliente.senaImporteArs)}
                  {cliente.senaMedioPago ? ` — ${LABEL_MEDIO_PAGO[cliente.senaMedioPago]}` : ""}
                  {cliente.senaNumeroTransaccion ? ` (Nº ${cliente.senaNumeroTransaccion})` : ""}
                </p>
              ) : (
                <p className="mt-0.5 text-brand-black/40">Sin monto cargado todavía</p>
              )}
            </div>
            <div>
              <p className="font-medium text-brand-black/50">Cobrado en cuotas</p>
              <p className="mt-0.5 text-brand-black/80">
                {fmtMoneda(totalCobrado, monedaPlan)} de {fmtMoneda(cuotas.reduce((acc, c) => acc + c.montoUsd, 0), monedaPlan)}
              </p>
            </div>
          </div>

          <AnularOperacion leadId={cliente.leadId} nombre={nombreCompleto} pagadas={pagadas} pendientes={cuotas.length - pagadas} />

          {cuotas.length > 0 && (() => {
            const total = cuotas.reduce((acc, c) => acc + c.montoUsd, 0);
            const pendientes = cuotas.filter((c) => !c.pagada);
            const falta = pendientes.reduce((acc, c) => acc + c.montoUsd, 0);
            const pesosRecibidos = cuotas.reduce((acc, c) => acc + (c.pagada && c.montoPagadoArs ? c.montoPagadoArs : 0), 0);
            return (
              <div className="border-t border-black/5 px-4 pt-4">
                <p className="text-xs font-medium text-brand-black/50">
                  Cuotas del cliente {monedaPlan === "ARS" ? "(en pesos)" : "(en dólares)"}
                  {honorario ? ` — importe de la DESARROLLADORA${cliente.desarrolladora ? ` ${cliente.desarrolladora.toUpperCase()}` : ""} (yo solo cobro mis honorarios)` : ""}
                </p>
                <div className="mt-1.5 grid grid-cols-3 gap-3 text-xs">
                  <div className="rounded-xl bg-brand-black/[0.03] p-3">
                    <p className="text-brand-black/50">Total del plan</p>
                    <p className="mt-0.5 font-display text-base font-bold text-brand-black">{fmtMoneda(total, monedaPlan)}</p>
                    <p className="text-[11px] text-brand-black/40">{cuotas.length} cuotas</p>
                  </div>
                  <div className={`rounded-xl p-3 ${honorario ? "bg-brand-black/[0.03]" : "bg-brand-green-700/5"}`}>
                    <p className="text-brand-black/50">{honorario ? "Cliente ya pagó" : "Ya cobrado"}</p>
                    <p className={`mt-0.5 font-display text-base font-bold ${honorario ? "text-brand-black" : "text-brand-green-700"}`}>{fmtMoneda(totalCobrado, monedaPlan)}</p>
                    <p className="text-[11px] text-brand-black/40">
                      {pagadas} cuotas pagas
                      {pesosRecibidos > 0 ? ` · ${formatArs(pesosRecibidos)} recibidos en pesos` : ""}
                    </p>
                  </div>
                  <div className={`rounded-xl p-3 ${honorario ? "bg-brand-black/[0.03]" : "bg-amber-500/5"}`}>
                    <p className="text-brand-black/50">{honorario ? "Al cliente le falta pagar" : "Me falta cobrar"}</p>
                    <p className={`mt-0.5 font-display text-base font-bold ${honorario ? "text-brand-black" : "text-amber-700"}`}>{fmtMoneda(falta, monedaPlan)}</p>
                    <p className="text-[11px] text-brand-black/40">{pendientes.length} cuotas pendientes</p>
                  </div>
                </div>
              </div>
            );
          })()}

          <HonorariosCobranza cliente={cliente} />

          <div className="px-4 pb-3">
            <a
              href={`/admin/arca?lead=${cliente.leadId}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-black/10 px-3 py-1.5 text-xs font-medium hover:bg-black/5"
            >
              ARCA - FACTURAS · facturar a este cliente
            </a>
          </div>

          {cuotas.length > 0 && (
            <DescargarPagares
              leadId={cliente.leadId}
              proyecto={cliente.proyectoNombre}
              cuotasTotal={cuotas.length}
              cuotasPendientes={cuotas.filter((c) => !c.pagada).length}
            />
          )}

          {honorario && cuotas.length > 0 && (
            <>
            <p className="px-4 pb-1 text-xs font-semibold text-brand-green-700">💰 MI INGRESO (honorarios de cobranza)</p>
            <div className="grid grid-cols-3 gap-3 px-4 pb-4 text-xs">
              <div className="rounded-xl bg-brand-black/[0.03] p-3">
                <p className="text-brand-black/50">Mis honorarios totales</p>
                <p className="mt-0.5 font-display text-base font-bold text-brand-black">{fmtMoneda(honorario.monto * cuotas.length, honorario.moneda)}</p>
                <p className="text-[11px] text-brand-black/40">
                  {cuotas.length} cuotas × {fmtHonorario(honorario)}
                </p>
              </div>
              <div className="rounded-xl bg-brand-green-700/5 p-3">
                <p className="text-brand-black/50">Ya cobrados</p>
                <p className="mt-0.5 font-display text-base font-bold text-brand-green-700">{fmtMoneda(honorario.monto * pagadas, honorario.moneda)}</p>
                <p className="text-[11px] text-brand-black/40">{pagadas} cuotas pagas</p>
              </div>
              <div className="rounded-xl bg-amber-500/5 p-3">
                <p className="text-brand-black/50">Me falta cobrar</p>
                <p className="mt-0.5 font-display text-base font-bold text-amber-700">
                  {fmtMoneda(honorario.monto * (cuotas.length - pagadas), honorario.moneda)}
                </p>
                <p className="text-[11px] text-brand-black/40">{cuotas.length - pagadas} cuotas pendientes</p>
              </div>
            </div>
            </>
          )}

          <MarcarPorBloque cliente={cliente} />

          {cuotas.length > 0 ? (
            <div className="overflow-x-auto border-t border-black/5">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-brand-gold-500/40 bg-brand-cream text-left text-xs font-semibold uppercase tracking-wide text-brand-black/55">
                    <th className="border-l-4 border-l-transparent px-3 py-2">N.º</th>
                    <th className="px-3 py-2">Vencimiento</th>
                    <th className="px-3 py-2 text-right">Cuota</th>
                    {honorario && (
                      <>
                        <th className="whitespace-nowrap px-3 py-2 text-right">Mis honorarios</th>
                        <th className="whitespace-nowrap px-3 py-2 text-right">Neto desarrolladora</th>
                        <th className="whitespace-nowrap px-3 py-2 text-right" title="Lo que me queda por cobrar de honorarios una vez paga esta cuota">
                          Me falta cobrar
                        </th>
                      </>
                    )}
                    <th className="px-3 py-2">Estado</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {cuotas.map((c, i) => (
                    <FilaCuota
                      key={c.id}
                      cuota={c}
                      honorario={honorario}
                      faltaDespues={honorario ? honorario.monto * (cuotas.length - (i + 1)) : 0}
                    />
                  ))}
                </tbody>
              </table>
              <div className="border-t border-black/5 px-3 py-2.5">
                <AgregarCuota cliente={cliente} />
              </div>
            </div>
          ) : (
            <p className="border-t border-black/5 p-4 text-xs text-brand-black/60">
              Todavía no se pactó la fecha de la primera cuota. Cargala desde la tarjeta de este lead en el{" "}
              <a href="/admin/crm" className="font-medium text-brand-green-700 underline">
                CRM
              </a>{" "}
              para que se generen automáticamente.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export default function CobranzasManager({ clientes }: { clientes: ClienteCobranzas[] }) {
  const [soloMora, setSoloMora] = useState(false);
  const [soloPendientesDeCuotas, setSoloPendientesDeCuotas] = useState(false);

  const cuotasTodas = useMemo(() => clientes.flatMap((c) => c.cuotas), [clientes]);

  const resumen = useMemo(() => {
    // Totales separados por moneda (planes en dólares y planes en pesos).
    // Las cuotas de clientes con honorario de cobranza son de la desarrolladora: no cuentan como plata mía.
    const propias = new Set(clientes.filter((cl) => !cl.honorarioCobranza).flatMap((cl) => cl.cuotas.map((cu) => cu.id)));
    const cuotasPropias = cuotasTodas.filter((c) => propias.has(c.id));
    const financiado = cuotasPropias.map((c) => ({ monto: c.montoUsd, moneda: monedaDe(c) }));
    const cobrado = cuotasPropias.filter((c) => c.pagada).map((c) => ({ monto: montoCobrado(c), moneda: monedaDe(c) }));
    const pendiente = cuotasPropias.filter((c) => !c.pagada).map((c) => ({ monto: c.montoUsd, moneda: monedaDe(c) }));
    const enMora = cuotasTodas.filter((c) => c.diasMora > 0);
    const mes = mesActual();
    const vencenEsteMes = cuotasTodas.filter((c) => c.vencimiento.slice(0, 7) === mes);
    const cobradasEsteMes = cuotasTodas.filter((c) => c.pagada && c.pagadoEn && c.pagadoEn.slice(0, 7) === mes);
    const totalSenasArs = clientes.reduce((acc, c) => acc + (c.senaImporteArs ?? 0), 0);
    // Mis honorarios cobrados: monto fijo por cada cuota pagada, separado por moneda.
    const honorarios = { USD: 0, ARS: 0, USDMes: 0, ARSMes: 0, USDFalta: 0, ARSFalta: 0 };
    for (const cl of clientes) {
      if (!cl.honorarioCobranza) continue;
      for (const cu of cl.cuotas) {
        if (!cu.pagada) {
          honorarios[`${cl.honorarioCobranzaMoneda}Falta`] += cl.honorarioCobranza;
          continue;
        }
        honorarios[cl.honorarioCobranzaMoneda] += cl.honorarioCobranza;
        if (cu.pagadoEn?.slice(0, 7) === mes) honorarios[`${cl.honorarioCobranzaMoneda}Mes`] += cl.honorarioCobranza;
      }
    }
    return {
      totalFinanciado: sumaPorMoneda(financiado),
      totalCobrado: sumaPorMoneda(cobrado),
      totalPendiente: sumaPorMoneda(pendiente),
      enMoraCantidad: enMora.length,
      vencenEsteMes: vencenEsteMes.length,
      cobradasEsteMes: cobradasEsteMes.length,
      totalSenasArs,
      honorarios,
      sinCuotasGeneradas: clientes.filter((c) => c.cuotas.length === 0).length,
    };
  }, [cuotasTodas, clientes]);

  const clientesFiltrados = useMemo(() => {
    return clientes
      .filter((c) => !soloMora || c.cuotas.some((cu) => cu.diasMora > 0))
      .filter((c) => !soloPendientesDeCuotas || c.cuotas.length === 0)
      .slice()
      .sort((a, b) => (a.cuotas[0]?.vencimiento ?? "9999-99").localeCompare(b.cuotas[0]?.vencimiento ?? "9999-99"));
  }, [clientes, soloMora, soloPendientesDeCuotas]);

  const tarjetas = [
    { label: "Financiado propio", valor: resumen.totalFinanciado },
    { label: "Cobrado propio", valor: resumen.totalCobrado, destacado: true },
    { label: "Pendiente propio", valor: resumen.totalPendiente },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {tarjetas.map((t) => (
          <div key={t.label} className="rounded-2xl border border-black/5 bg-white p-4 shadow-sm">
            <p className="text-xs text-brand-black/50">{t.label}</p>
            <p className={`mt-1 font-display text-lg font-bold ${t.destacado ? "text-brand-green-700" : "text-brand-black"}`}>
              {t.valor}
            </p>
          </div>
        ))}
        <div className="rounded-2xl border border-black/5 bg-white p-4 shadow-sm">
          <p className="text-xs text-brand-black/50">Señas abonadas</p>
          <p className="mt-1 font-display text-lg font-bold text-brand-black">{formatArs(resumen.totalSenasArs)}</p>
        </div>
        {(resumen.honorarios.USDFalta > 0 || resumen.honorarios.ARSFalta > 0) && (
          <div className="rounded-2xl border border-black/5 bg-white p-4 shadow-sm">
            <p className="text-xs text-brand-black/50">Mis honorarios por cobrar</p>
            <p className="mt-1 font-display text-lg font-bold text-amber-700">
              {[resumen.honorarios.USDFalta > 0 && formatUsd(resumen.honorarios.USDFalta), resumen.honorarios.ARSFalta > 0 && formatArs(resumen.honorarios.ARSFalta)].filter(Boolean).join(" + ")}
            </p>
            <p className="text-[11px] text-brand-black/40">de las cuotas que faltan pagar</p>
          </div>
        )}
        {(resumen.honorarios.USD > 0 || resumen.honorarios.ARS > 0) && (
          <div className="rounded-2xl border border-black/5 bg-white p-4 shadow-sm">
            <p className="text-xs text-brand-black/50">Mis honorarios cobrados</p>
            <p className="mt-1 font-display text-lg font-bold text-brand-green-700">
              {[resumen.honorarios.USD > 0 && formatUsd(resumen.honorarios.USD), resumen.honorarios.ARS > 0 && formatArs(resumen.honorarios.ARS)].filter(Boolean).join(" + ")}
            </p>
            <p className="text-[11px] text-brand-black/40">
              este mes: {[resumen.honorarios.USD > 0 && formatUsd(resumen.honorarios.USDMes), resumen.honorarios.ARS > 0 && formatArs(resumen.honorarios.ARSMes)].filter(Boolean).join(" + ")}
            </p>
          </div>
        )}
        <div className="rounded-2xl border border-black/5 bg-white p-4 shadow-sm">
          <p className="text-xs text-brand-black/50">Cuotas en mora</p>
          <p className={`mt-1 font-display text-lg font-bold ${resumen.enMoraCantidad > 0 ? "text-red-600" : "text-brand-black"}`}>
            {resumen.enMoraCantidad}
          </p>
        </div>
        <div className="rounded-2xl border border-black/5 bg-white p-4 shadow-sm">
          <p className="text-xs text-brand-black/50">Ciclo de este mes</p>
          <p className="mt-1 font-display text-lg font-bold text-brand-black">
            {resumen.cobradasEsteMes}/{resumen.vencenEsteMes}
          </p>
          <p className="text-[11px] text-brand-black/40">cobradas / vencen</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm text-brand-black/70">
          <input
            type="checkbox"
            checked={soloMora}
            onChange={(e) => setSoloMora(e.target.checked)}
            className="h-4 w-4 accent-brand-green-700"
          />
          Mostrar solo clientes con cuotas en mora
        </label>
        <label className="flex items-center gap-2 text-sm text-brand-black/70">
          <input
            type="checkbox"
            checked={soloPendientesDeCuotas}
            onChange={(e) => setSoloPendientesDeCuotas(e.target.checked)}
            className="h-4 w-4 accent-brand-green-700"
          />
          Mostrar solo señas sin cuotas generadas
          {resumen.sinCuotasGeneradas > 0 && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700">
              {resumen.sinCuotasGeneradas}
            </span>
          )}
        </label>
      </div>

      <div className="space-y-3">
        {clientesFiltrados.length === 0 && (
          <p className="rounded-2xl border border-black/5 bg-white p-8 text-center text-sm text-brand-black/50 shadow-sm">
            {soloMora || soloPendientesDeCuotas
              ? "No hay clientes que cumplan ese filtro."
              : "Todavía no hay clientes financiados con seña abonada."}
          </p>
        )}
        {clientesFiltrados.map((c) => (
          <TarjetaCliente key={c.leadId} cliente={c} />
        ))}
      </div>
    </div>
  );
}

/** Link personal del cliente a "Mis cuotas": copiar o mandárselo por WhatsApp. */
function LinkPortalCliente({ cliente, pagadas }: { cliente: ClienteCobranzas; pagadas: number }) {
  const [copiado, setCopiado] = useState(false);
  const link = cliente.linkPortal!;
  const total = cliente.planFinanciacion?.cuotas ?? cliente.cuotas.length;
  const mensaje = `Hola ${cliente.nombre}! Te paso tu link personal para ver tus cuotas${
    cliente.proyectoNombre ? ` de ${cliente.proyectoNombre}` : ""
  }: cuántas llevás pagas (${pagadas} de ${total}) y cuándo vence la próxima.\n${link}`;
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      window.prompt("Copiá el link:", link);
    }
  };
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      <button type="button" onClick={copiar} className="rounded-lg border border-black/10 px-2 py-1 font-semibold text-brand-black/70">
        {copiado ? "¡Copiado!" : "Copiar link \"Mis cuotas\""}
      </button>
      <a
        href={buildWhatsappClienteUrl(cliente.telefono, mensaje)}
        target="_blank"
        rel="noopener noreferrer"
        className="rounded-lg bg-[#25d366] px-2 py-1 font-semibold text-white"
      >
        Enviar por WhatsApp
      </a>
      <a href={link} target="_blank" rel="noopener noreferrer" className="rounded-lg px-2 py-1 font-semibold text-brand-green-700 underline">
        Ver
      </a>
    </div>
  );
}

/** Anula la operación de un cliente que no sigue: borra cuotas pendientes, libera el lote y lo saca de Cobranzas. */
function AnularOperacion({ leadId, nombre, pagadas, pendientes }: { leadId: string; nombre: string; pagadas: number; pendientes: number }) {
  const [pend, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const anular = () => {
    const motivo = window.prompt(
      `¿Anular la operación de ${nombre}?\n\n` +
        `• Se borran las ${pendientes} cuota(s) sin pagar.\n` +
        (pagadas ? `• Las ${pagadas} cuota(s) pagadas quedan guardadas como historial.\n` : "") +
        `• El lote vuelve a quedar disponible.\n• El cliente pasa a "Descartado" y sale de Cobranzas.\n\nEscribí el motivo:`
    );
    if (motivo === null) return;
    if (!motivo.trim()) return setError("Escribí el motivo para poder anular.");
    start(async () => {
      setError(null);
      const r = await anularOperacionAction(leadId, motivo);
      if (!r.ok) setError(r.error ?? "No se pudo anular.");
    });
  };
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 px-4 pb-2">
      {error && <span className="text-xs text-red-600">{error}</span>}
      <button type="button" disabled={pend} onClick={anular} className="rounded-full border border-red-200 px-3 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60">
        {pend ? "Anulando…" : "Anular operación (no sigue)"}
      </button>
    </div>
  );
}
