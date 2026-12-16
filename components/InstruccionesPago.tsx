"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import type { CuentasCliente, CuentaPago } from "@/lib/cuentas-pago";

const usd = (n: number) => `${new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)} USD`;
const pesos = (n: number) => `$ ${Math.round(n).toLocaleString("es-AR")}`;

function Copiar({ texto, etiqueta }: { texto: string; etiqueta: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texto);
          setOk(true);
          setTimeout(() => setOk(false), 2000);
        } catch {
          /* sin portapapeles: el dato igual queda visible para copiarlo a mano */
        }
      }}
      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#c9a24a] px-2.5 py-1 text-xs font-medium text-[#e6c77a] transition hover:bg-[#c9a24a] hover:text-[#0d0d0d]"
      aria-label={`Copiar ${etiqueta}`}
    >
      {ok ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      {ok ? "Copiado" : etiqueta}
    </button>
  );
}

function Cuenta({ titulo, monto, c }: { titulo: string; monto: string; c: CuentaPago }) {
  return (
    <div className="rounded-xl border border-[#c9a24a]/35 p-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs text-[#f2ebdd]/65">{titulo}</p>
        <p className="whitespace-nowrap text-lg font-semibold text-[#e6c77a]">{monto}</p>
      </div>
      <p className="mt-1.5 text-sm text-[#f2ebdd]">
        {c.titular}
        {c.banco ? <span className="text-[#f2ebdd]/60"> · {c.banco}</span> : null}
      </p>
      {c.cuit && <p className="text-xs text-[#f2ebdd]/60">CUIT/CUIL {c.cuit}</p>}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="break-all font-mono text-[13px] text-[#f2ebdd]">CBU {c.cbu}</p>
        <Copiar texto={c.cbu} etiqueta="Copiar CBU" />
      </div>
      {c.alias && (
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] text-[#f2ebdd]">Alias {c.alias}</p>
          <Copiar texto={c.alias} etiqueta="Copiar alias" />
        </div>
      )}
    </div>
  );
}

/** Instrucciones de pago del link "Mis cuotas": el cliente elige pagar en dólares o en pesos (dólar blue venta del día). */
export default function InstruccionesPago({
  cuotaNumero,
  monto,
  monedaPlan,
  honorario,
  cuentas,
  dolar,
}: {
  cuotaNumero: number;
  monto: number;
  monedaPlan: "USD" | "ARS";
  honorario: number | null;
  cuentas: CuentasCliente;
  dolar: { venta: number; fecha: string } | null;
}) {
  const hayUsd = monedaPlan === "USD" && !!cuentas.desarrolloUsd;
  const hayPesos = !!cuentas.pesos && (monedaPlan === "ARS" || !!dolar);
  const [modo, setModo] = useState<"USD" | "ARS">(hayUsd ? "USD" : "ARS");
  if (!hayUsd && !hayPesos) return null;

  // Honorario aparte (a mi cuenta) solo si es menor que la cuota y hay cuenta propia en USD; si no, todo a la desarrolladora.
  const separarHonorario = !!honorario && honorario > 0 && honorario < monto && !!cuentas.propiaUsd;
  const totalPesos = monedaPlan === "ARS" ? monto : dolar ? monto * dolar.venta : 0;
  const hora = dolar
    ? new Date(dolar.fecha).toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    : "";
  const boton = (activo: boolean) =>
    `rounded-lg px-4 py-1.5 text-sm font-medium transition ${activo ? "bg-[#c9a24a] text-[#0d0d0d]" : "border border-[#c9a24a] text-[#e6c77a]"}`;

  return (
    <section className="rounded-2xl bg-[#0d0d0d] p-5 text-[#f2ebdd] shadow-sm">
      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#c9a24a]">Cómo pagar tu cuota N.º {cuotaNumero}</p>
      {hayUsd && hayPesos && (
        <div className="mt-3 flex gap-2">
          <button type="button" className={boton(modo === "USD")} onClick={() => setModo("USD")}>
            Dólares
          </button>
          <button type="button" className={boton(modo === "ARS")} onClick={() => setModo("ARS")}>
            Pesos
          </button>
        </div>
      )}

      <div className="mt-4 space-y-3">
        {modo === "USD" && cuentas.desarrolloUsd ? (
          <>
            <p className="text-sm text-[#f2ebdd]/80">
              {separarHonorario ? "Hacé dos transferencias en dólares:" : "Transferí en dólares a esta cuenta:"}
            </p>
            <Cuenta
              titulo={separarHonorario ? "1 · Cuota a la desarrolladora" : "Cuota"}
              monto={usd(separarHonorario ? monto - honorario! : monto)}
              c={cuentas.desarrolloUsd}
            />
            {separarHonorario && <Cuenta titulo="2 · Gestión de cobranza · De Nunzio" monto={usd(honorario!)} c={cuentas.propiaUsd!} />}
          </>
        ) : cuentas.pesos ? (
          <>
            <p className="text-sm text-[#f2ebdd]/80">Transferí el total en pesos en una sola transferencia:</p>
            <Cuenta titulo="Total en pesos" monto={pesos(totalPesos)} c={cuentas.pesos} />
            {monedaPlan === "USD" && dolar && (
              <p className="text-xs text-[#f2ebdd]/60">
                {usd(monto)} × {pesos(dolar.venta)} (dólar blue venta, DolarHoy, {hora} h). El monto en pesos cambia con la cotización del día en que pagás.
              </p>
            )}
          </>
        ) : null}
      </div>

      <p className="mt-4 border-t border-[#c9a24a]/25 pt-3 text-xs text-[#f2ebdd]/70">
        Después de pagar, mandanos el comprobante por WhatsApp al 11-2742-4512.
      </p>
    </section>
  );
}
