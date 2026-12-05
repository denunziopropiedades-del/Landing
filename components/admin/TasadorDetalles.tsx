"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Calculator, Loader2, LocateFixed, MapPin, Save } from "lucide-react";
import {
  CALIDADES,
  CALLES,
  COCHERAS,
  ESTADOS_CONSERVACION,
  FACHADAS,
  GRUPOS_COEF,
  MEJORAS_DETALLE,
  PAREDES,
  SERVICIO_AGUA,
  SERVICIO_CLOACA,
  SERVICIO_GAS,
  SERVICIO_LUZ,
  TECHOS,
  TIPOS_COCINA,
  TIPOS_PILETA,
  grupoDe,
  esLinkCortoMaps,
  conEdificacion,
  m2DeSuperficie,
  USOS_SUPERFICIE,
  parsearCoordenadas,
  usd,
  valorCoef,
  type Coeficientes,
  type DetallesTasacion,
  type Tasacion,
} from "@/lib/tasador";
import { formatoDistancia, fuentesDe } from "@/lib/puntos-interes";
import { coordenadasDeLinkAction, generarTasacionFinalAction, guardarCoeficientesAction, guardarDetallesAction, ubicarPorDireccionAction } from "@/lib/admin/tasador-actions";

const input = "w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-sm text-brand-black outline-none focus:border-brand-green-700";
const boton = "inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-50";
const campo = "block text-xs font-semibold text-brand-black/70";

type Opcion = { value: string; label: string };

function Selector({ label, valor, opciones, onChange }: { label: string; valor: string | undefined; opciones: readonly Opcion[]; onChange: (v: string | undefined) => void }) {
  return (
    <label className={campo}>
      {label}
      <select value={valor ?? ""} onChange={(e) => onChange(e.target.value || undefined)} className={`${input} mt-1`}>
        <option value="">Sin dato</option>
        {opciones.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function Numero({ label, valor, onChange, decimal = false }: { label: string; valor: number | undefined; onChange: (v: number | undefined) => void; decimal?: boolean }) {
  return (
    <label className={campo}>
      {label}
      <input
        value={valor ?? ""}
        onChange={(e) => {
          const t = e.target.value.replace(",", ".").replace(decimal ? /[^\d.]/g : /[^\d]/g, "");
          onChange(t === "" ? undefined : Number(t));
        }}
        inputMode={decimal ? "decimal" : "numeric"}
        className={`${input} mt-1`}
      />
    </label>
  );
}

/** Ficha de detalles que carga la inmobiliaria y botón "Generar tasación final". */
export function FichaDetalles({
  t,
  onGenerado,
}: {
  t: Tasacion;
  onGenerado: (v: { minimo: number; central: number; maximo: number; publicacion: number }) => void;
}) {
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const previo: DetallesTasacion = t.detalles ?? {};
  const [d, setD] = useState<DetallesTasacion>({ ...previo, puntos: undefined, desgloseFinal: undefined, generadoEn: undefined });
  const [coordTexto, setCoordTexto] = useState(previo.lat != null && previo.lng != null ? `${previo.lat}, ${previo.lng}` : "");
  const g = grupoDe(t.tipo);
  const conConstruccion = conEdificacion(g);
  const set = <K extends keyof DetallesTasacion>(k: K, v: DetallesTasacion[K]) => setD((p) => ({ ...p, [k]: v }));

  const fichaLimpia = (): DetallesTasacion | null => {
    const c = coordTexto.trim() ? parsearCoordenadas(coordTexto) : null;
    if (coordTexto.trim() && !c && esLinkCortoMaps(coordTexto)) {
      setError("Estoy leyendo el link de Google Maps, esperá un segundo y volvé a intentar.");
      return null;
    }
    if (coordTexto.trim() && !c) {
      setError("Eso no son coordenadas. Si es una dirección (calle altura, localidad), tocá «Buscar por dirección»; si no, pegá el link de Google Maps.");
      return null;
    }
    const limpio: DetallesTasacion = { ...d, lat: c?.lat, lng: c?.lng };
    for (const k of Object.keys(limpio) as (keyof DetallesTasacion)[]) if (limpio[k] === undefined || limpio[k] === "") delete limpio[k];
    return limpio;
  };

  const cambiarCoordenadas = (texto: string) => {
    setCoordTexto(texto);
    setError(null);
    if (parsearCoordenadas(texto) || !esLinkCortoMaps(texto)) return;
    startTransition(async () => {
      const r = await coordenadasDeLinkAction(texto);
      if (!r.ok) return setError(r.error);
      setCoordTexto(`${r.lat.toFixed(6)}, ${r.lng.toFixed(6)}`);
      setUbicacionTexto("Ubicación leída del link de Google Maps. Revisá que sea correcta.");
    });
  };

  const usarUbicacion = () => {
    if (!navigator.geolocation) return setError("Este dispositivo no permite obtener la ubicación.");
    navigator.geolocation.getCurrentPosition(
      (p) => setCoordTexto(`${p.coords.latitude.toFixed(6)}, ${p.coords.longitude.toFixed(6)}`),
      () => setError("No se pudo obtener la ubicación. Revisá el permiso del navegador."),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  const [ubicacionTexto, setUbicacionTexto] = useState<string | null>(
    previo.ubicacionAuto ? `Ubicación encontrada automáticamente en ${previo.ubicacionAuto.fuente}: ${previo.ubicacionAuto.texto}. Confirmala antes de generar la tasación.` : null
  );
  const ubicarPorDireccion = () =>
    startTransition(async () => {
      setError(null);
      const escrita = coordTexto.trim() && !parsearCoordenadas(coordTexto) && !esLinkCortoMaps(coordTexto) ? coordTexto : undefined;
      const r = await ubicarPorDireccionAction(t.id, escrita);
      if (!r.ok) return setError(r.error);
      setCoordTexto(`${r.lat.toFixed(6)}, ${r.lng.toFixed(6)}`);
      setUbicacionTexto(`Encontrada en ${r.fuente}: ${r.texto}. Revisá que sea correcta.`);
    });

  const guardar = () => {
    const det = fichaLimpia();
    if (!det) return;
    startTransition(async () => {
      setError(null);
      setAviso(null);
      const r = await guardarDetallesAction(t.id, det);
      if (!r.ok) return setError(r.error);
      setAviso("Ficha guardada.");
      router.refresh();
    });
  };

  const generar = () => {
    const det = fichaLimpia();
    if (!det) return;
    startTransition(async () => {
      setError(null);
      setAviso(null);
      const r = await generarTasacionFinalAction(t.id, det);
      if (!r.ok) return setError(r.error);
      onGenerado({ minimo: r.minimo, central: r.central, maximo: r.maximo, publicacion: r.publicacion });
      setAviso(
        `Tasación final generada: ${usd(r.central)} (${usd(r.minimo)} a ${usd(r.maximo)}), publicación ${usd(r.publicacion)}.` +
          (r.buscandoPuntos ? " Los puntos de interés se están actualizando: en 1 minuto recargá la página para verlos en la ficha y en el PDF." : "") +
          " Revisá los valores en el informe y guardalo o aprobalo."
      );
      router.refresh();
    });
  };

  const mejoras = new Set(d.mejoras ?? []);
  const final = t.detalles?.desgloseFinal;

  return (
    <div className="rounded-xl border border-black/10 p-4">
      <p className="flex items-center gap-2 font-bold text-brand-black">
        <Calculator className="h-4 w-4" /> Ficha para la tasación final
      </p>
      <p className="mt-1 text-xs text-brand-black/60">
        Completá lo que verificaste. Lo que quede en &quot;Sin dato&quot; no se usa en el cálculo. Los ajustes salen de tus coeficientes (pestaña Coeficientes).
      </p>

      {g === "comercial" && (
        <>
          <p className="mt-4 text-xs font-bold uppercase text-brand-black/50">Medidas del local</p>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Numero label="Frente / ancho (m)" valor={d.localAncho} onChange={(v) => set("localAncho", v)} decimal />
            <Numero label="Fondo / largo (m)" valor={d.localLargo} onChange={(v) => set("localLargo", v)} decimal />
            <div className={campo}>
              Superficie del local
              <p className="mt-1 rounded-lg bg-black/5 px-3 py-2 text-sm font-bold text-brand-black">
                {d.localAncho && d.localLargo ? `${(Math.round(d.localAncho * d.localLargo * 100) / 100).toLocaleString("es-AR")} m²` : `${Number(t.datos.supCubierta ?? 0).toLocaleString("es-AR")} m² (del pedido)`}
              </p>
            </div>
          </div>

        </>
      )}

      {(conConstruccion || g === "lote") && (
        <>
          <p className="mt-4 text-xs font-bold uppercase text-brand-black/50">
            {g === "comercial"
              ? "Otras superficies (otro local, vivienda, depósito, patio…)"
              : g === "lote"
                ? "Construcciones en el terreno (local 1, local 2, casa al fondo, depósito…)"
                : "Otras construcciones (local comercial, depósito, otra vivienda…)"}
          </p>
          {g === "lote" && (
            <p className="mt-1 text-xs text-brand-black/50">
              El terreno se valúa por sus m² y se le suma cada construcción. Ponele nombre a cada una (ej. «Local 1», «Local 2», «Casa al fondo – acceso por pasillo de 1 m»).
            </p>
          )}
          <div className="mt-2 space-y-2">
            {(d.otrasSup ?? []).map((o, i) => {
              const cambiar = (c: Partial<typeof o>) => set("otrasSup", (d.otrasSup ?? []).map((x, k) => (k === i ? { ...x, ...c } : x)));
              return (
                <div key={i} className="grid grid-cols-2 items-end gap-2 rounded-lg border border-black/10 p-2 sm:grid-cols-7">
                  <label className={`${campo} col-span-2`}>
                    Nombre
                    <input value={o.nombre ?? ""} onChange={(e) => cambiar({ nombre: e.target.value })} maxLength={60} placeholder="Ej. Vivienda al fondo" className={`${input} mt-1`} />
                  </label>
                  <Selector label="Uso" valor={o.uso} opciones={USOS_SUPERFICIE} onChange={(v) => cambiar({ uso: v ?? "deposito" })} />
                  <Selector label="Estado" valor={o.estado} opciones={ESTADOS_CONSERVACION} onChange={(v) => cambiar({ estado: v })} />
                  <Numero label="Ancho (m)" valor={o.ancho} onChange={(v) => cambiar({ ancho: v, m2: undefined })} decimal />
                  <Numero label="Largo (m)" valor={o.largo} onChange={(v) => cambiar({ largo: v, m2: undefined })} decimal />
                  <div className="flex items-end gap-2">
                    <Numero label="m²" valor={o.m2 ?? (m2DeSuperficie(o) || undefined)} onChange={(v) => cambiar({ m2: v })} decimal />
                    <button type="button" onClick={() => set("otrasSup", (d.otrasSup ?? []).filter((_, k) => k !== i))} className="mb-1 rounded-lg px-2 py-2 text-xs font-bold text-red-700 hover:bg-red-50">
                      Quitar
                    </button>
                  </div>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => {
                const n = (d.otrasSup ?? []).length;
                set("otrasSup", [...(d.otrasSup ?? []), g === "lote" ? { uso: n < 2 ? "local" : "vivienda", nombre: n < 2 ? `Local ${n + 1}` : "Casa al fondo" } : { uso: "vivienda" }]);
              }}
              className="rounded-full border border-black/15 px-4 py-2 text-xs font-bold text-brand-black hover:bg-black/5"
            >
              {g === "lote" ? "+ Agregar construcción" : "+ Agregar superficie"}
            </button>
            <p className="text-xs text-brand-black/50">
              Local u oficina al 100% del valor de local · vivienda al 100% del valor de casa · depósito al 50% del local · semicubierto al 35% y patio al 10% del valor de casa.
            </p>
          </div>
        </>
      )}

      {conConstruccion && (
        <>
          <p className="mt-4 text-xs font-bold uppercase text-brand-black/50">Ambientes</p>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Numero label="Dormitorios" valor={d.dormitorios} onChange={(v) => set("dormitorios", v)} />
            <Numero label="Baños" valor={d.banos} onChange={(v) => set("banos", v)} />
            <Selector label="Baño" valor={d.banoCalidad} opciones={CALIDADES} onChange={(v) => set("banoCalidad", v)} />
            <Selector label="Cocina" valor={d.cocina} opciones={TIPOS_COCINA} onChange={(v) => set("cocina", v)} />
            <Selector label="Calidad de cocina" valor={d.cocinaCalidad} opciones={CALIDADES} onChange={(v) => set("cocinaCalidad", v)} />
          </div>

          <p className="mt-4 text-xs font-bold uppercase text-brand-black/50">Construcción</p>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Selector label="Paredes" valor={d.paredes} opciones={PAREDES} onChange={(v) => set("paredes", v)} />
            <Selector label="Techo" valor={d.techo} opciones={TECHOS} onChange={(v) => set("techo", v)} />
            <Selector label="Fachada" valor={d.fachada} opciones={FACHADAS} onChange={(v) => set("fachada", v)} />
          </div>

          <p className="mt-4 text-xs font-bold uppercase text-brand-black/50">Cochera y pileta</p>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Selector label="Cochera" valor={d.cochera} opciones={COCHERAS} onChange={(v) => set("cochera", v)} />
            {d.cochera && d.cochera !== "no" && <Numero label="Autos" valor={d.cocheraAutos} onChange={(v) => set("cocheraAutos", v)} />}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Selector label="Pileta" valor={d.piletaTipo} opciones={TIPOS_PILETA} onChange={(v) => set("piletaTipo", v)} />
            {d.piletaTipo && (
              <>
                <Numero label="Ancho (m)" valor={d.piletaAncho} onChange={(v) => set("piletaAncho", v)} decimal />
                <Numero label="Largo (m)" valor={d.piletaLargo} onChange={(v) => set("piletaLargo", v)} decimal />
                <Numero label="Profundidad (m)" valor={d.piletaProfundidad} onChange={(v) => set("piletaProfundidad", v)} decimal />
              </>
            )}
          </div>
          {d.piletaTipo && !(Number(d.piletaAncho) > 0 && Number(d.piletaLargo) > 0) && (
            <p className="mt-1 text-xs text-amber-700">Sin ancho y largo la pileta figura en la ficha pero no suma al valor.</p>
          )}

          <p className="mt-4 text-xs font-bold uppercase text-brand-black/50">Mejoras</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {MEJORAS_DETALLE.map((m) => (
              <label key={m.value} className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${mejoras.has(m.value) ? "border-brand-green-700 bg-brand-green-700/10 text-brand-green-700" : "border-black/15 text-brand-black/70"}`}>
                <input
                  type="checkbox"
                  checked={mejoras.has(m.value)}
                  onChange={(e) => {
                    const n = new Set(mejoras);
                    if (e.target.checked) n.add(m.value);
                    else n.delete(m.value);
                    set("mejoras", [...n]);
                  }}
                  className="h-3.5 w-3.5"
                />
                {m.label}
              </label>
            ))}
          </div>
        </>
      )}

      <p className="mt-4 text-xs font-bold uppercase text-brand-black/50">Servicios y calle</p>
      <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Selector label="Luz" valor={d.luz} opciones={SERVICIO_LUZ} onChange={(v) => set("luz", v)} />
        <Selector label="Agua" valor={d.agua} opciones={SERVICIO_AGUA} onChange={(v) => set("agua", v)} />
        <Selector label="Gas" valor={d.gas} opciones={SERVICIO_GAS} onChange={(v) => set("gas", v)} />
        <Selector label="Desagüe" valor={d.cloaca} opciones={SERVICIO_CLOACA} onChange={(v) => set("cloaca", v)} />
        <Selector label="Calle" valor={d.calle} opciones={CALLES} onChange={(v) => set("calle", v)} />
      </div>

      <p className="mt-4 text-xs font-bold uppercase text-brand-black/50">Ubicación</p>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <input value={coordTexto} onChange={(e) => cambiarCoordenadas(e.target.value)} placeholder="Coordenadas, link de Google Maps o «calle altura, localidad»" className={input} />
        <button type="button" onClick={usarUbicacion} className={`${boton} shrink-0 border border-black/15 text-brand-black/80`}>
          <LocateFixed className="h-4 w-4" /> Usar mi ubicación
        </button>
        {t.direccion && (
          <button type="button" disabled={pendiente} onClick={ubicarPorDireccion} className={`${boton} shrink-0 border border-black/15 text-brand-black/80`}>
            <MapPin className="h-4 w-4" /> Buscar por dirección
          </button>
        )}
      </div>
      {ubicacionTexto && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{ubicacionTexto}</p>}
      <p className="mt-1 text-xs text-brand-black/50">Con las coordenadas se buscan los puntos de interés cercanos en Google Maps y OpenStreetMap (distancias en línea recta).</p>

      <label className={`${campo} mt-4`}>
        Notas de la inspección (salen en el informe)
        <textarea value={d.notas ?? ""} onChange={(e) => set("notas", e.target.value || undefined)} rows={2} maxLength={1000} className={`${input} mt-1`} />
      </label>

      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      {aviso && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{aviso}</p>}

      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" disabled={pendiente} onClick={guardar} className={`${boton} border border-brand-green-700 text-brand-green-700`}>
          <Save className="h-4 w-4" /> Guardar ficha
        </button>
        <button type="button" disabled={pendiente} onClick={generar} className={`${boton} bg-brand-black text-white`}>
          {pendiente ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calculator className="h-4 w-4" />} {pendiente ? "Calculando…" : "Generar tasación final"}
        </button>
      </div>

      {final && final.length > 0 && (
        <div className="mt-4 rounded-lg bg-brand-cream p-3 text-sm">
          <p className="font-bold text-brand-black">Cálculo de la tasación final</p>
          <ul className="mt-2 space-y-1 text-brand-black/75">
            {final.map((r, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span>
                  <b>{r.concepto}:</b> {r.detalle}
                </span>
                {r.importe ? <span className="shrink-0 font-medium">{usd(r.importe)}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      )}

      {(t.detalles?.puntos?.length ?? 0) > 0 && (
        <div className="mt-4 rounded-lg bg-sky-50 p-3 text-sm">
          <p className="flex items-center gap-2 font-bold text-sky-900">
            <MapPin className="h-4 w-4" /> Puntos de interés ({fuentesDe(t.detalles!.puntos!)})
          </p>
          {[...new Set(t.detalles!.puntos!.map((p) => p.grupo ?? "Otros"))].map((g) => (
            <div key={g} className="mt-2">
              <p className="text-xs font-bold uppercase text-sky-900">{g}</p>
              <ul className="mt-1 space-y-1 text-sky-900/80">
                {t.detalles!.puntos!
                  .filter((p) => (p.grupo ?? "Otros") === g)
                  .map((p, i) => (
                    <li key={i} className="flex justify-between gap-3">
                      <span>
                        {p.categoria}: {p.nombre}
                      </span>
                      <span className="shrink-0">{formatoDistancia(p.distancia)}</span>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Coeficientes de ajuste: el criterio profesional del martillero. */
export function CoeficientesForm({ coeficientes }: { coeficientes: Coeficientes }) {
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  const [mensaje, setMensaje] = useState<{ texto: string; error: boolean } | null>(null);
  const [edit, setEdit] = useState<Record<string, string>>(() =>
    Object.fromEntries(GRUPOS_COEF.flatMap((g) => g.opciones.map((o) => [`${g.key}.${o.value}`, String(valorCoef(coeficientes, g.key, o.value))])))
  );

  const guardar = () =>
    startTransition(async () => {
      const valores = Object.fromEntries(Object.entries(edit).map(([k, v]) => [k, Number(String(v).replace(",", "."))]));
      const r = await guardarCoeficientesAction(valores);
      setMensaje({ texto: r.ok ? "Coeficientes guardados." : r.error, error: !r.ok });
      if (r.ok) router.refresh();
    });

  const guardados = Object.keys(coeficientes).length;

  return (
    <div className="space-y-3">
      <p className={`rounded-lg px-3 py-2 text-sm ${guardados ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900"}`}>
        {guardados
          ? "Estos son tus coeficientes de ajuste. Se aplican al tocar «Generar tasación final» y figuran en el desglose del informe."
          : "Los valores cargados son solo un punto de partida y todavía no los revisaste: ajustalos con tu criterio profesional y guardalos antes de usar la tasación final."}{" "}
        Factor: 1 = sin ajuste, 1,05 = +5 %, 0,95 = −5 %.
      </p>
      {GRUPOS_COEF.map((g) => (
        <div key={g.key} className="rounded-xl bg-white p-4 shadow-sm">
          <p className="text-sm font-bold text-brand-black">
            {g.titulo} <span className="text-xs font-normal text-brand-black/50">· {g.ayuda}</span>
          </p>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {g.opciones.map((o) => {
              const k = `${g.key}.${o.value}`;
              return (
                <label key={k} className="text-xs font-semibold text-brand-black/70">
                  {o.label} <span className="font-normal">({g.tipo === "factor" ? "factor" : g.tipo === "usd_m2" ? "USD/m²" : "USD"})</span>
                  <input value={edit[k]} onChange={(e) => setEdit((p) => ({ ...p, [k]: e.target.value.replace(/[^\d.,]/g, "") }))} inputMode="decimal" className={`${input} mt-1`} />
                </label>
              );
            })}
          </div>
        </div>
      ))}
      <div className="flex items-center gap-3">
        <button type="button" disabled={pendiente} onClick={guardar} className={`${boton} bg-brand-green-700 text-white`}>
          {pendiente ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Guardar coeficientes
        </button>
        {mensaje && <span className={`text-sm ${mensaje.error ? "text-red-700" : "text-emerald-700"}`}>{mensaje.texto}</span>}
      </div>
    </div>
  );
}
