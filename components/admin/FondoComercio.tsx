"use client";

import { useEffect, useMemo, useState } from "react";
import { BookOpen, Calculator, CheckSquare, ClipboardCopy, Scale } from "lucide-react";
const formatMiles = (v: number) => v.toLocaleString("es-AR", { maximumFractionDigits: 0 });

const input = "w-full rounded-lg border border-black/10 px-3 py-2 text-sm focus:border-brand-green-600 focus:outline-none";
const label = "mb-1 block text-xs font-medium text-brand-black/70";
const tarjeta = "rounded-2xl border border-black/5 bg-white p-5 shadow-sm";
const CLAVE = "fondo-comercio-borrador";

/* ------------------------------------------------------------------ Guía */

const CHECKLIST: { titulo: string; items: string[] }[] = [
  {
    titulo: "1. Identificación del negocio",
    items: [
      "Titular o razón social, CUIT y condición fiscal (monotributo y categoría, o responsable inscripto)",
      "Rubro, nombre comercial y antigüedad del negocio",
      "Dirección del local, m² de atención al público y de depósito",
      "Motivo de la venta",
    ],
  },
  {
    titulo: "2. Habilitación municipal",
    items: [
      "Número de habilitación, rubro habilitado y a nombre de quién está",
      "Vigencia y si el rubro permite la transferencia (algunos municipios exigen habilitación nueva)",
      "Libre deuda de la tasa de seguridad e higiene",
    ],
  },
  {
    titulo: "3. Local y contrato de alquiler",
    items: [
      "¿Local propio o alquilado? Si es propio: ¿se vende, se alquila al comprador o se excluye?",
      "Contrato de alquiler: vencimiento, monto actual, ajustes y garantía",
      "Cláusula de cesión o subalquiler y conformidad escrita del propietario del local",
      "Años de contrato que quedan (pesa mucho en el valor)",
    ],
  },
  {
    titulo: "4. Ventas demostrables (últimos 12 meses)",
    items: [
      "Declaraciones juradas de IVA o facturación de monotributo mes a mes",
      "Resúmenes de posnet, Mercado Pago y cuentas bancarias del negocio",
      "Estacionalidad: meses fuertes y flojos, ticket promedio, cantidad de clientes",
      "Solo se computan las ventas que se pueden demostrar con papeles",
    ],
  },
  {
    titulo: "5. Costos y gastos mensuales",
    items: [
      "Costo de la mercadería vendida (% sobre ventas) con facturas de proveedores",
      "Alquiler, sueldos y cargas sociales, servicios (luz, gas, agua, internet)",
      "Ingresos brutos (ARBA), tasas municipales, seguros, contador, sistemas, mantenimiento",
      "Si el dueño trabaja en el negocio: cuánto costaría reemplazarlo por un empleado",
    ],
  },
  {
    titulo: "6. Personal",
    items: [
      "Cantidad de empleados, convenio, antigüedad y si están registrados",
      "Recibos de sueldo y F.931; juicios o reclamos laborales en curso",
      "Quién se queda y quién no (el comprador responde por las deudas laborales: art. 225 LCT)",
    ],
  },
  {
    titulo: "7. Bienes incluidos (inventario firmado)",
    items: [
      "Mobiliario, maquinaria, equipos, instalaciones y vehículos, con estado y antigüedad",
      "Valor de reposición de cada bien (lo que costaría comprarlo hoy usado en buen estado)",
      "Bienes en leasing, prendados o de terceros (no entran en la venta)",
    ],
  },
  {
    titulo: "8. Mercadería",
    items: ["Inventario y valuación al costo a la fecha de entrega (se suma aparte del precio del fondo)", "Mercadería vencida, dañada u obsoleta: se excluye"],
  },
  {
    titulo: "9. Intangibles",
    items: [
      "Nombre o marca (¿registrada en el INPI?), logo, dominio web",
      "Redes sociales, teléfono y WhatsApp del negocio, base de clientes",
      "Contratos con proveedores, distribuciones exclusivas o franquicia (¿la franquicia autoriza la venta?)",
    ],
  },
  {
    titulo: "10. Deudas y riesgos",
    items: [
      "Deudas con proveedores, ARCA, ARBA, municipio, sindicato y cargas sociales",
      "Informe de inhibiciones del titular y embargos",
      "Juicios en curso, multas, clausuras previas",
    ],
  },
];

const PASOS_LEGALES = [
  "Reserva o boleto de transferencia con el precio, la forma de pago, el inventario de bienes y la lista de acreedores firmada por el vendedor.",
  "Publicación de edictos durante 5 días en el Boletín Oficial y en un diario de la zona, anunciando la transferencia (Ley 11.867).",
  "Plazo de 10 días desde la última publicación para que los acreedores se opongan. A los que se oponen se les retiene el monto reclamado del precio.",
  "Firma del documento definitivo de transferencia ante escribano o martillero, e inscripción en el Registro Público dentro de los 10 días.",
  "Cesión del contrato de alquiler con firma del propietario, transferencia o nueva habilitación municipal, cambio de titularidad en servicios.",
  "Alta del comprador en ARCA y ARBA; baja o cambio del vendedor. Entrega de la mercadería inventariada al costo y toma de posesión.",
];

function Guia() {
  const [hechos, setHechos] = useState<Record<string, boolean>>({});
  return (
    <div className="space-y-6">
      <div className={tarjeta}>
        <p className="flex items-center gap-2 font-bold text-brand-black">
          <BookOpen className="h-4 w-4" /> Qué se tasa
        </p>
        <p className="mt-2 text-sm text-brand-black/70">
          El fondo de comercio es el negocio en marcha: instalaciones, mercadería, nombre, clientela, derecho al local y la capacidad de generar ganancia (Ley 11.867). No
          incluye el inmueble: si el local es del vendedor, se tasa aparte como local comercial y se define si se vende, se alquila al comprador o se excluye.
        </p>
        <p className="mt-2 text-sm text-brand-black/70">
          Se valúa por dos caminos y se toma el mayor: <b>lo que rinde</b> (utilidad neta mensual × meses de recupero) y <b>lo que tiene</b> (bienes a valor de mercado). La
          diferencia entre los dos es el <b>valor llave</b>. La mercadería se suma siempre aparte, al costo, el día de la entrega.
        </p>
      </div>

      <div className={tarjeta}>
        <p className="flex items-center gap-2 font-bold text-brand-black">
          <CheckSquare className="h-4 w-4" /> Datos y papeles que hay que pedir
        </p>
        <p className="mt-1 text-xs text-brand-black/50">Tildá lo que ya tenés. Sin ventas y gastos demostrables no se puede tasar por rendimiento.</p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {CHECKLIST.map((g) => (
            <div key={g.titulo}>
              <p className="text-sm font-bold text-brand-black">{g.titulo}</p>
              <ul className="mt-2 space-y-1.5">
                {g.items.map((it) => (
                  <li key={it}>
                    <label className="flex cursor-pointer items-start gap-2 text-sm text-brand-black/75">
                      <input type="checkbox" checked={!!hechos[it]} onChange={(e) => setHechos({ ...hechos, [it]: e.target.checked })} className="mt-0.5" />
                      <span className={hechos[it] ? "line-through opacity-60" : ""}>{it}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div className={tarjeta}>
        <p className="flex items-center gap-2 font-bold text-brand-black">
          <Calculator className="h-4 w-4" /> Cómo se calcula
        </p>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-brand-black/75">
          <li>
            <b>Utilidad neta mensual normalizada:</b> ventas demostrables − costo de mercadería − gastos fijos. Se normaliza: si el dueño trabaja, se resta lo que costaría un
            empleado que lo reemplace; si el local es propio, se resta un alquiler de mercado.
          </li>
          <li>
            <b>Meses de recupero:</b> cuántos meses de utilidad paga el comprador. Como punto de partida se usan 18 meses y se ajusta por contrato, antigüedad, tendencia de
            ventas, dependencia del dueño y situación del personal. Es criterio profesional: revisalo en cada caso.
          </li>
          <li>
            <b>Valor por rendimiento</b> = utilidad mensual × meses. <b>Valor de bienes</b> = suma del inventario a valor de mercado.
          </li>
          <li>
            <b>Precio del fondo</b> = el mayor de los dos, menos las deudas que asuma el comprador. <b>Valor llave</b> = rendimiento − bienes (si da positivo).
          </li>
          <li>
            <b>Mercadería</b>: aparte, al costo, inventariada el día de la entrega.
          </li>
        </ol>
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Si la utilidad da cero o negativa, el negocio no tiene llave: se vende por el valor de sus bienes. Ventas sin facturar no se computan; se pueden mencionar en el
          informe como dato informado por el vendedor, sin sumarlas al valor.
        </p>
      </div>

      <div className={tarjeta}>
        <p className="flex items-center gap-2 font-bold text-brand-black">
          <Scale className="h-4 w-4" /> Transferencia: pasos legales (Ley 11.867)
        </p>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-brand-black/75">
          {PASOS_LEGALES.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-brand-black/50">
          Hasta que no se cumplen los edictos y el plazo de oposición, el comprador puede responder por deudas del vendedor. Las deudas laborales pasan al comprador (art. 225
          de la Ley de Contrato de Trabajo). Verificá siempre con el escribano o contador de la operación.
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- Calculadora */

type Datos = Record<string, string>;
const VACIO: Datos = {
  nombre: "",
  rubro: "",
  moneda: "USD",
  ventas: "",
  costoPct: "",
  alquiler: "",
  sueldos: "",
  servicios: "",
  impuestos: "",
  otros: "",
  sueldoDueno: "",
  alquilerMercado: "",
  bienes: "",
  mercaderia: "",
  deudas: "",
  contrato: "2a5",
  antiguedad: "2a10",
  tendencia: "estable",
  dependencia: "media",
  personal: "ok",
  mesesManual: "",
  honorariosPct: "3",
};

const FACTORES: { clave: string; titulo: string; opciones: { value: string; label: string; meses: number }[] }[] = [
  {
    clave: "contrato",
    titulo: "Contrato del local que queda",
    opciones: [
      { value: "menos2", label: "Menos de 2 años o sin contrato", meses: -6 },
      { value: "2a5", label: "De 2 a 5 años", meses: 0 },
      { value: "mas5", label: "Más de 5 años o local propio incluido", meses: 3 },
    ],
  },
  {
    clave: "antiguedad",
    titulo: "Antigüedad del negocio",
    opciones: [
      { value: "menos2", label: "Menos de 2 años", meses: -6 },
      { value: "2a10", label: "De 2 a 10 años", meses: 0 },
      { value: "mas10", label: "Más de 10 años", meses: 3 },
    ],
  },
  {
    clave: "tendencia",
    titulo: "Tendencia de ventas (12 meses)",
    opciones: [
      { value: "baja", label: "En baja", meses: -4 },
      { value: "estable", label: "Estable", meses: 0 },
      { value: "alza", label: "En alza", meses: 3 },
    ],
  },
  {
    clave: "dependencia",
    titulo: "Dependencia del dueño",
    opciones: [
      { value: "alta", label: "Alta: los clientes vienen por él", meses: -4 },
      { value: "media", label: "Media", meses: 0 },
      { value: "baja", label: "Baja: funciona con personal", meses: 2 },
    ],
  },
  {
    clave: "personal",
    titulo: "Personal",
    opciones: [
      { value: "ok", label: "Registrado y sin reclamos (o sin empleados)", meses: 0 },
      { value: "riesgo", label: "Sin registrar o con reclamos", meses: -3 },
    ],
  },
];

const num = (v: string | undefined) => {
  const n = Number(String(v ?? "").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

function Campo({ titulo, valor, onChange, ayuda, sufijo }: { titulo: string; valor: string; onChange: (v: string) => void; ayuda?: string; sufijo?: string }) {
  return (
    <div>
      <label className={label}>
        {titulo}
        {sufijo ? <span className="text-brand-black/40"> ({sufijo})</span> : null}
      </label>
      <input value={valor} onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ""))} inputMode="decimal" placeholder="0" className={input} />
      {ayuda && <p className="mt-1 text-[11px] text-brand-black/45">{ayuda}</p>}
    </div>
  );
}

function Fila({ t, v, fuerte, verde }: { t: string; v: string; fuerte?: boolean; verde?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-3 py-1.5 text-sm ${verde ? "rounded-lg bg-brand-green-700 px-3 text-white" : ""}`}>
      <span className={verde ? "font-semibold" : "text-brand-black/70"}>{t}</span>
      <span className={fuerte || verde ? "font-bold" : "font-semibold text-brand-black"}>{v}</span>
    </div>
  );
}

function CalculadoraFondo() {
  const [d, setD] = useState<Datos>(VACIO);
  const [copiado, setCopiado] = useState(false);
  useEffect(() => {
    try {
      const g = localStorage.getItem(CLAVE);
      if (g) setD({ ...VACIO, ...JSON.parse(g) });
    } catch {
      /* sin borrador */
    }
  }, []);
  const set = (k: string, v: string) => {
    const n = { ...d, [k]: v };
    setD(n);
    try {
      localStorage.setItem(CLAVE, JSON.stringify(n));
    } catch {
      /* sin almacenamiento */
    }
  };

  const r = useMemo(() => {
    const ventas = num(d.ventas);
    const costo = (ventas * Math.min(num(d.costoPct), 100)) / 100;
    const fijos = num(d.alquiler) + num(d.sueldos) + num(d.servicios) + num(d.impuestos) + num(d.otros);
    const normalizacion = num(d.sueldoDueno) + num(d.alquilerMercado);
    const utilidad = ventas - costo - fijos - normalizacion;
    const ajustes = FACTORES.map((f) => {
      const o = f.opciones.find((x) => x.value === d[f.clave]) ?? f.opciones[0];
      return { titulo: f.titulo, label: o.label, meses: o.meses };
    });
    const sugeridos = Math.max(6, Math.min(36, 18 + ajustes.reduce((a, x) => a + x.meses, 0)));
    const meses = num(d.mesesManual) || sugeridos;
    const bienes = num(d.bienes);
    const deudas = num(d.deudas);
    const rendimiento = Math.max(0, utilidad) * meses;
    const llave = Math.max(0, rendimiento - bienes);
    const fondo = Math.max(rendimiento, bienes) - deudas;
    const minimo = Math.max(Math.max(0, utilidad) * Math.max(6, meses - 3), bienes) - deudas;
    const maximo = Math.max(Math.max(0, utilidad) * Math.min(36, meses + 3), bienes) - deudas;
    const mercaderia = num(d.mercaderia);
    const hon = num(d.honorariosPct);
    return {
      ventas,
      costo,
      fijos,
      normalizacion,
      utilidad,
      margen: ventas ? (utilidad / ventas) * 100 : 0,
      ajustes,
      sugeridos,
      meses,
      bienes,
      deudas,
      rendimiento,
      llave,
      fondo: Math.max(0, fondo),
      minimo: Math.max(0, minimo),
      maximo: Math.max(0, maximo),
      mercaderia,
      honorarios: (Math.max(0, maximo) * hon) / 100,
      recupero: utilidad > 0 ? (Math.max(0, maximo) + mercaderia) / utilidad : null,
    };
  }, [d]);

  const m = (v: number) => `${d.moneda === "ARS" ? "$ " : ""}${formatMiles(Math.round(v))}${d.moneda === "USD" ? " USD" : ""}`;

  const resumen = [
    `TASACIÓN DE FONDO DE COMERCIO${d.nombre ? ` — ${d.nombre}` : ""}${d.rubro ? ` (${d.rubro})` : ""}`,
    `Utilidad neta mensual normalizada: ${m(r.utilidad)} (margen ${r.margen.toFixed(1)}%)`,
    `Meses de recupero aplicados: ${r.meses}`,
    `Valor por rendimiento: ${m(r.rendimiento)} · Valor de bienes: ${m(r.bienes)} · Valor llave: ${m(r.llave)}`,
    r.deudas ? `Deudas que asume el comprador (descontadas): ${m(r.deudas)}` : "",
    `Rango: ${m(r.minimo)} a ${m(r.maximo)}`,
    `Precio de venta y publicación del fondo: ${m(r.maximo)}`,
    r.mercaderia ? `Mercadería aparte, al costo a la fecha de entrega (estimada): ${m(r.mercaderia)}` : "",
    "Valores sujetos a la verificación de la documentación. No incluye el inmueble.",
    "DE NUNZIO NEGOCIOS INMOBILIARIOS · Martillero Público y Corredor Inmobiliario Mat. 7886 · 11-2742-4512 · matulotes.app",
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div className="space-y-6">
        <div className={tarjeta}>
          <p className="font-bold text-brand-black">Negocio</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <label className={label}>Nombre</label>
              <input value={d.nombre} onChange={(e) => set("nombre", e.target.value)} maxLength={80} className={input} />
            </div>
            <div>
              <label className={label}>Rubro</label>
              <input value={d.rubro} onChange={(e) => set("rubro", e.target.value)} maxLength={80} placeholder="Ej. rotisería, kiosco, ferretería" className={input} />
            </div>
            <div>
              <label className={label}>Moneda</label>
              <select value={d.moneda} onChange={(e) => set("moneda", e.target.value)} className={input}>
                <option value="USD">Dólares</option>
                <option value="ARS">Pesos</option>
              </select>
            </div>
          </div>
        </div>

        <div className={tarjeta}>
          <p className="font-bold text-brand-black">Ventas y costos (promedio mensual de los últimos 12 meses)</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Campo titulo="Ventas demostrables" valor={d.ventas} onChange={(v) => set("ventas", v)} ayuda="Con DDJJ, posnet o banco" />
            <Campo titulo="Costo de mercadería" sufijo="% de ventas" valor={d.costoPct} onChange={(v) => set("costoPct", v)} />
            <Campo titulo="Alquiler" valor={d.alquiler} onChange={(v) => set("alquiler", v)} />
            <Campo titulo="Sueldos y cargas" valor={d.sueldos} onChange={(v) => set("sueldos", v)} />
            <Campo titulo="Servicios" valor={d.servicios} onChange={(v) => set("servicios", v)} ayuda="Luz, gas, agua, internet" />
            <Campo titulo="Impuestos y tasas" valor={d.impuestos} onChange={(v) => set("impuestos", v)} ayuda="IIBB, monotributo, seguridad e higiene" />
            <Campo titulo="Otros gastos" valor={d.otros} onChange={(v) => set("otros", v)} ayuda="Contador, seguros, mantenimiento" />
          </div>
          <p className="mt-4 text-xs font-bold uppercase text-brand-black/50">Normalización</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <Campo titulo="Sueldo de reemplazo del dueño" valor={d.sueldoDueno} onChange={(v) => set("sueldoDueno", v)} ayuda="Si el dueño atiende el negocio" />
            <Campo titulo="Alquiler de mercado" valor={d.alquilerMercado} onChange={(v) => set("alquilerMercado", v)} ayuda="Si el local es propio y no paga alquiler" />
          </div>
        </div>

        <div className={tarjeta}>
          <p className="font-bold text-brand-black">Bienes, mercadería y deudas</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Campo titulo="Bienes incluidos" valor={d.bienes} onChange={(v) => set("bienes", v)} ayuda="Suma del inventario a valor de mercado" />
            <Campo titulo="Mercadería al costo" valor={d.mercaderia} onChange={(v) => set("mercaderia", v)} ayuda="Se suma aparte del precio" />
            <Campo titulo="Deudas que asume el comprador" valor={d.deudas} onChange={(v) => set("deudas", v)} />
          </div>
        </div>

        <div className={tarjeta}>
          <p className="font-bold text-brand-black">Riesgo del negocio → meses de recupero</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {FACTORES.map((f) => (
              <div key={f.clave}>
                <label className={label}>{f.titulo}</label>
                <select value={d[f.clave]} onChange={(e) => set(f.clave, e.target.value)} className={input}>
                  {f.opciones.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label} ({o.meses > 0 ? `+${o.meses}` : o.meses} meses)
                    </option>
                  ))}
                </select>
              </div>
            ))}
            <Campo
              titulo="Meses a aplicar"
              valor={d.mesesManual}
              onChange={(v) => set("mesesManual", v)}
              ayuda={`Sugerido: ${r.sugeridos} meses (base 18). Dejalo vacío para usar el sugerido.`}
            />
          </div>
        </div>
      </div>

      <div className="space-y-4 lg:sticky lg:top-4 lg:self-start">
        <div className={tarjeta}>
          <p className="font-bold text-brand-black">Resultado</p>
          <div className="mt-3 divide-y divide-black/5">
            <Fila t="Ventas mensuales" v={m(r.ventas)} />
            <Fila t="− Costo de mercadería" v={m(r.costo)} />
            <Fila t="− Gastos fijos" v={m(r.fijos)} />
            {r.normalizacion > 0 && <Fila t="− Normalización" v={m(r.normalizacion)} />}
            <Fila t={`Utilidad neta mensual (${r.margen.toFixed(1)}%)`} v={m(r.utilidad)} fuerte />
            <Fila t={`Valor por rendimiento (${r.meses} meses)`} v={m(r.rendimiento)} />
            <Fila t="Valor de bienes" v={m(r.bienes)} />
            <Fila t="Valor llave" v={m(r.llave)} />
            {r.deudas > 0 && <Fila t="− Deudas que asume el comprador" v={m(r.deudas)} />}
            <Fila t="Mínimo" v={m(r.minimo)} />
            <Fila t="Central" v={m(r.fondo)} />
            <Fila t="Máximo" v={m(r.maximo)} />
          </div>
          <div className="mt-3">
            <Fila t="Precio de venta y publicación · va al contrato" v={m(r.maximo)} verde />
          </div>
          {r.mercaderia > 0 && <p className="mt-2 text-xs text-brand-black/60">+ Mercadería aparte, al costo a la fecha de entrega: {m(r.mercaderia)}</p>}
          {r.recupero !== null && <p className="mt-1 text-xs text-brand-black/60">El comprador recupera la inversión en {Math.round(r.recupero)} meses.</p>}
          {r.utilidad <= 0 && r.ventas > 0 && (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Con estos números el negocio no da ganancia: no tiene llave y se vende por sus bienes.</p>
          )}
        </div>

        <div className={tarjeta}>
          <p className="font-bold text-brand-black">Honorarios</p>
          <div className="mt-2 flex items-center gap-2">
            <input value={d.honorariosPct} onChange={(e) => set("honorariosPct", e.target.value.replace(/[^\d.,]/g, ""))} className={`${input} w-20`} />
            <span className="text-sm text-brand-black/70">% por cada parte = {m(r.honorarios)} c/u</span>
          </div>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(resumen);
                setCopiado(true);
                setTimeout(() => setCopiado(false), 2000);
              } catch {
                /* sin portapapeles */
              }
            }}
            className="flex flex-1 items-center justify-center gap-2 rounded-full bg-brand-black px-4 py-2.5 text-sm font-bold text-white"
          >
            <ClipboardCopy className="h-4 w-4" /> {copiado ? "¡Copiado!" : "Copiar resumen"}
          </button>
          <button type="button" onClick={() => {
              setD(VACIO);
              try {
                localStorage.removeItem(CLAVE);
              } catch {
                /* sin almacenamiento */
              }
            }} className="rounded-full border border-black/15 px-4 py-2.5 text-sm font-bold text-brand-black">
            Limpiar
          </button>
        </div>
      </div>
    </div>
  );
}

export default function FondoComercio() {
  const [pestana, setPestana] = useState<"guia" | "calculadora">("guia");
  return (
    <div>
      <div className="mb-6 flex gap-2">
        {(
          [
            ["guia", "Guía y datos a pedir"],
            ["calculadora", "Calculadora"],
          ] as const
        ).map(([v, t]) => (
          <button
            key={v}
            type="button"
            onClick={() => setPestana(v)}
            className={`rounded-full px-4 py-2 text-sm font-bold ${pestana === v ? "bg-brand-black text-white" : "border border-black/15 text-brand-black"}`}
          >
            {t}
          </button>
        ))}
      </div>
      {pestana === "guia" ? <Guia /> : <CalculadoraFondo />}
    </div>
  );
}
