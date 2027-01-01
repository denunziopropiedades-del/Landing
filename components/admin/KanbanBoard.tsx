"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ChevronDown, ChevronUp, CreditCard, GripVertical, Mail, Phone, Trash2 } from "lucide-react";
import {
  actualizarComisionHonorariosLeadAction,
  actualizarDatosContactoLeadAction,
  actualizarDocumentosLeadAction,
  actualizarEstadoLeadAction,
  actualizarFechaNacimientoLeadAction,
  actualizarFirmaEscribaniaLeadAction,
  actualizarFormaPagoLeadAction,
  actualizarObservacionesLeadAction,
  actualizarPagoLeadAction,
  actualizarPartidaLeadAction,
  actualizarSexoLeadAction,
  asignarLeadAction,
  asignarLoteLeadAction,
  crearLoteParaLeadAction,
  cambiarInteresLeadAction,
  deleteLeadAction,
  generarCuotasLeadAction,
  guardarOperacionManualLeadAction,
} from "@/lib/admin/actions";
import { buildWhatsappClienteUrl } from "@/lib/whatsapp";
import { formatMoneda } from "@/lib/utils";
import { honorariosAlFirmar, monto } from "@/lib/docs-clientes/compartido";
import { nombrePartido, normalizarCodigoPartido, separarPartida } from "@/lib/partidos";
import type { EstadoLead, Lead, Lote, Perfil, PlanFinanciacionFijo, Proyecto, Rol } from "@/types/site";
import PlanFinanciacionCampos, { planAEditable, type PlanEditable } from "@/components/admin/PlanFinanciacionCampos";
import LinkFirmaEscribania from "@/components/admin/LinkFirmaEscribania";
import PerfilBusquedaLead, { BotonBloquearAgenda, EtiquetasOrigen, VisitasLead } from "@/components/admin/PerfilBusquedaLead";

/** Propiedades (venta, alquiler, campos…) para elegir qué le interesa a cada lead. */
export type OpcionPropiedad = { id: string; titulo: string; grupo: "venta" | "alquiler" | "campo" };
const GRUPOS_PROPIEDAD: { grupo: OpcionPropiedad["grupo"]; label: string }[] = [
  { grupo: "venta", label: "Compra / Venta" },
  { grupo: "alquiler", label: "Alquileres" },
  { grupo: "campo", label: "Campos" },
];

const COLUMNAS: { estado: EstadoLead; label: string; color: string }[] = [
  { estado: "nuevo", label: "Nuevo", color: "border-t-blue-500" },
  { estado: "contactado", label: "Contactado", color: "border-t-purple-500" },
  { estado: "visita_programada", label: "Visita Programada", color: "border-t-amber-500" },
  { estado: "visita_realizada", label: "Visita realizada / Seguimiento", color: "border-t-sky-500" },
  { estado: "reservado", label: "Reservado", color: "border-t-yellow-500" },
  { estado: "pago_confirmado", label: "Pago confirmado", color: "border-t-cyan-500" },
  { estado: "pendiente_firma_escribania", label: "Pendiente firma escribanía", color: "border-t-orange-500" },
  { estado: "firmado_escribania", label: "Firmado escribanía", color: "border-t-teal-500" },
  { estado: "vendido", label: "Vendido", color: "border-t-green-600" },
  { estado: "descartado", label: "Descartado", color: "border-t-red-500" },
];


function LeadCard({
  lead,
  vendedores,
  proyectos,
  propiedades,
  lotes,
  planesSugeridos,
  puedeAsignar,
  puedeBorrar,
  onMoved,
  onMover,
  onActualizado,
}: {
  lead: Lead;
  vendedores: Perfil[];
  proyectos: Proyecto[];
  propiedades: OpcionPropiedad[];
  lotes: Lote[];
  planesSugeridos: PlanFinanciacionFijo[];
  puedeAsignar: boolean;
  puedeBorrar: boolean;
  onMoved: () => void;
  onMover: (id: string, estado: EstadoLead) => void;
  onActualizado: (id: string, patch: Partial<Lead>) => void;
}) {
  const [nombre, setNombre] = useState(lead.nombre);
  const [apellido, setApellido] = useState(lead.apellido ?? "");
  const [dni, setDni] = useState(lead.dni ?? "");
  const [email, setEmail] = useState(lead.email);
  const [telefono, setTelefono] = useState(lead.telefono);
  const [partidoCodigo, setPartidoCodigo] = useState(lead.partidoCodigo ?? "");
  const [partida, setPartida] = useState(lead.partida ?? "");
  const [barrio, setBarrio] = useState(lead.barrio ?? "");
  const [observaciones, setObservaciones] = useState(lead.observaciones);
  const [numeroTransaccion, setNumeroTransaccion] = useState(lead.numeroTransaccion ?? "");
  const [importeCobrado, setImporteCobrado] = useState(lead.importeCobrado?.toString() ?? "");
  const [medioPagoSena, setMedioPagoSena] = useState<"transferencia" | "efectivo" | "mercadopago" | "">(lead.medioPagoSena ?? "");
  const [fechaFirma, setFechaFirma] = useState(lead.fechaFirmaEscribania ?? "");
  const [horarioFirma, setHorarioFirma] = useState(lead.horarioFirmaEscribania ?? "");
  const [comisionUsd, setComisionUsd] = useState(lead.comisionUsd?.toString() ?? "");
  const [honorariosUsd, setHonorariosUsd] = useState(lead.honorariosUsd?.toString() ?? "");
  const [honorariosArs, setHonorariosArs] = useState(lead.honorariosArs?.toString() ?? "");
  const [gastosArs, setGastosArs] = useState(lead.gastosArs?.toString() ?? "");
  const [fechaPrimeraCuota, setFechaPrimeraCuota] = useState("");
  const [formaPago, setFormaPago] = useState<"contado" | "financiado">(lead.formaPago ?? "contado");
  const [plan, setPlan] = useState<PlanEditable>(planAEditable(lead.planFinanciacion));
  const [editandoPlan, setEditandoPlan] = useState(false);
  const [guardandoPlan, setGuardandoPlan] = useState(false);
  const [generandoCuotas, setGenerandoCuotas] = useState(false);
  const [expandido, setExpandido] = useState(false);
  const [, startTransition] = useTransition();

  // Todas las acciones de guardado "onBlur" avisan si falla (antes fallaban en
  // silencio: el campo parecía guardado pero, al no persistir, volvía a verse
  // vacío en la próxima carga de la página). Si funcionan, avisan al tablero
  // (onActualizado) para que la tarjeta no "vuelva atrás" al cambiar de columna
  // (antes solo se actualizaba el estado local de este componente, y al mover
  // el lead a otra columna se remonta desde el dato viejo que tenía el tablero).
  const guardarDatosContacto = () => {
    if (
      nombre === lead.nombre &&
      apellido === (lead.apellido ?? "") &&
      dni === (lead.dni ?? "") &&
      email === lead.email &&
      telefono === lead.telefono
    )
      return;
    startTransition(() => {
      actualizarDatosContactoLeadAction(lead.id, { nombre, apellido, dni, email, telefono }).then((res) => {
        if (!res.ok) alert(`No se pudieron guardar los datos de contacto: ${res.error}`);
        else onActualizado(lead.id, { nombre, apellido: apellido || undefined, dni: dni || undefined, email, telefono });
      });
    });
  };

  // Municipio por código de ARBA (129 = Presidente Perón) y número de partida.
  // Si se pega la partida completa ("129-12345") se separa sola.
  const municipio = nombrePartido(partidoCodigo);
  const guardarPartida = () => {
    const separada = separarPartida(partida);
    const codigo = separada.codigo ?? normalizarCodigoPartido(partidoCodigo);
    setPartidoCodigo(codigo);
    setPartida(separada.partida);
    if (codigo && !nombrePartido(codigo)) return; // el aviso se ve debajo del campo
    if (codigo === (lead.partidoCodigo ?? "") && separada.partida === (lead.partida ?? "") && barrio.trim() === (lead.barrio ?? "")) return;
    startTransition(() => {
      actualizarPartidaLeadAction(lead.id, codigo, separada.partida, barrio).then((res) => {
        if (!res.ok) alert(`No se pudo guardar barrio, municipio o partida: ${res.error}`);
        else onActualizado(lead.id, { partidoCodigo: codigo || null, partida: separada.partida || null, barrio: barrio.trim() || null });
      });
    });
  };

  const guardarObservaciones = () => {
    if (observaciones === lead.observaciones) return;
    startTransition(() => {
      actualizarObservacionesLeadAction(lead.id, observaciones).then((res) => {
        if (!res.ok) alert(`No se pudo guardar la observación: ${res.error}`);
        else onActualizado(lead.id, { observaciones });
      });
    });
  };

  const guardarPago = () => {
    if (
      numeroTransaccion === (lead.numeroTransaccion ?? "") &&
      importeCobrado === (lead.importeCobrado?.toString() ?? "") &&
      medioPagoSena === (lead.medioPagoSena ?? "")
    )
      return;
    startTransition(() => {
      actualizarPagoLeadAction(lead.id, numeroTransaccion, importeCobrado, medioPagoSena).then((res) => {
        if (!res.ok) alert(`No se pudo guardar el pago: ${res.error}`);
        else
          onActualizado(lead.id, {
            numeroTransaccion: numeroTransaccion || null,
            importeCobrado: importeCobrado ? Number(importeCobrado) : null,
            medioPagoSena: medioPagoSena || null,
          });
      });
    });
  };

  const guardarFormaPago = (nueva: "contado" | "financiado", planAGuardar: PlanEditable) => {
    setGuardandoPlan(true);
    startTransition(() => {
      actualizarFormaPagoLeadAction(lead.id, nueva, planAGuardar.anticipoUsd, planAGuardar.cuotas, planAGuardar.valorCuotaUsd, planAGuardar.moneda, planAGuardar.monedaAnticipo).then(
        (res) => {
          setGuardandoPlan(false);
          if (!res.ok) {
            alert(`No se pudo guardar la forma de pago: ${res.error}`);
            return;
          }
          setEditandoPlan(false);
          onActualizado(lead.id, {
            formaPago: nueva,
            planFinanciacion:
              nueva === "financiado"
                ? {
                    anticipoUsd: Number(planAGuardar.anticipoUsd),
                    cuotas: Number(planAGuardar.cuotas),
                    valorCuotaUsd: Number(planAGuardar.valorCuotaUsd),
                    ...(planAGuardar.moneda === "ARS" ? { moneda: "ARS" as const } : {}),
                    ...(planAGuardar.monedaAnticipo !== planAGuardar.moneda ? { monedaAnticipo: planAGuardar.monedaAnticipo } : {}),
                  }
                : null,
          });
        }
      );
    });
  };

  const generarCuotas = () => {
    if (!fechaPrimeraCuota) return;
    setGenerandoCuotas(true);
    startTransition(() => {
      generarCuotasLeadAction(lead.id, fechaPrimeraCuota).then((res) => {
        setGenerandoCuotas(false);
        if (!res.ok) alert(`No se pudieron generar las cuotas: ${res.error}`);
        else onActualizado(lead.id, { cantidadCuotas: lead.planFinanciacion?.cuotas ?? 0, cuotasPagadas: 0 });
      });
    });
  };

  // Barrio del que se eligen los lotes: el desarrollo del lead o, si vino por una
  // propiedad (ej. "LOTE 20X30" de Arroyos de San Vicente), el que se elija acá.
  const loteActual = lotes.find((l) => l.id === (lead.lotes[0]?.id ?? lead.loteId));
  const [proyectoLotesId, setProyectoLotesId] = useState<string>(lead.proyectoId ?? loteActual?.proyectoId ?? "");
  const proyectoParaLotes = lead.proyectoId ?? (proyectoLotesId || null);
  const proyectosConLotes = useMemo(
    () => proyectos.filter((p) => lotes.some((l) => l.proyectoId === p.id)),
    [proyectos, lotes]
  );
  const [loteElegido, setLoteElegido] = useState<string>(lead.lotes[0]?.id ?? lead.loteId ?? "");
  // Lotes creados desde esta tarjeta (todavía no están en la lista que vino del servidor).
  const lotesCreados = useRef<Lote[]>([]);
  const lotesDelProyecto = useMemo(
    () => [...lotes, ...lotesCreados.current].filter((l) => l.proyectoId === proyectoParaLotes),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lotes, proyectoParaLotes, loteElegido]
  );
  const [manzanaManual, setManzanaManual] = useState(loteActual?.manzana ?? lead.manzana ?? "");
  const [loteManual, setLoteManual] = useState(loteActual?.numero ?? lead.loteManual ?? "");

  // Proyecto, barrio, manzana y lote escritos a mano, cuando no están en las listas.
  const [aMano, setAMano] = useState(!lead.proyectoId && !loteActual && Boolean(lead.proyectoManual || lead.loteManual));
  const [proyectoManual, setProyectoManual] = useState(lead.proyectoManual ?? "");
  const [guardandoManual, setGuardandoManual] = useState(false);
  const abrirCargaAMano = () => {
    if (loteElegido || lead.lotes.length > 0) {
      alert('Este cliente ya tiene un lote de la lista. Elegí primero "Sin lote puntual asignado" y después cargá los datos a mano.');
      return;
    }
    setManzanaManual(lead.manzana ?? "");
    setLoteManual(lead.loteManual ?? "");
    setAMano(true);
  };
  const guardarAMano = () => {
    const datos = { proyecto: proyectoManual.trim(), barrio: barrio.trim(), manzana: manzanaManual.trim(), lote: loteManual.trim() };
    setGuardandoManual(true);
    startTransition(() => {
      guardarOperacionManualLeadAction(lead.id, datos).then((res) => {
        setGuardandoManual(false);
        if (!res.ok) return alert(`No se pudieron guardar los datos: ${res.error}`);
        if (datos.proyecto) setProyectoLotesId("");
        onActualizado(lead.id, {
          ...(datos.proyecto ? { proyectoId: null, proyectoNombre: datos.proyecto } : lead.proyectoId ? {} : { proyectoNombre: undefined }),
          proyectoManual: datos.proyecto || null,
          barrio: datos.barrio || null,
          manzana: datos.manzana || undefined,
          loteManual: datos.lote || null,
          loteNumero: datos.lote || undefined,
          loteNombre: datos.lote ? `Lote ${datos.lote}` : undefined,
        });
      });
    });
  };

  const asignarLote = (loteId: string) => {
    const lote = lotes.find((l) => l.id === loteId);
    startTransition(() => {
      asignarLoteLeadAction(lead.id, loteId || null).then((res) => {
        if (!res.ok) alert(`No se pudo asignar el lote: ${res.error}`);
        else {
          setLoteElegido(loteId);
          setManzanaManual(lote?.manzana ?? "");
          setLoteManual(lote?.numero ?? "");
          onActualizado(lead.id, {
            loteId: loteId || null,
            manzana: lote?.manzana,
            loteNumero: lote?.numero,
            loteNombre: lote?.nombre,
            lotes: lote ? [{ id: lote.id, manzana: lote.manzana, numero: lote.numero, superficieM2: lote.superficieM2, nombre: lote.nombre }] : [],
            ...(lote ? { proyectoManual: null, loteManual: null } : {}),
            ...(lote && !lead.proyectoId
              ? { proyectoId: lote.proyectoId, proyectoNombre: proyectos.find((p) => p.id === lote.proyectoId)?.nombre }
              : {}),
          });
        }
      });
    });
  };

  // Carga a mano: se escribe manzana y lote y se busca ese lote en el barrio.
  const normalizar = (v: string) => v.trim().toLowerCase().replace(/^0+(?=\d)/, "");
  const asignarLoteManual = () => {
    if (!proyectoParaLotes) return alert("Elegí primero el barrio.");
    const mz = normalizar(manzanaManual);
    const nro = normalizar(loteManual);
    if (!mz || !nro) return alert("Completá manzana y lote.");
    const lote = lotesDelProyecto.find((l) => normalizar(l.manzana) === mz && normalizar(l.numero) === nro);
    if (!lote) {
      const barrio = proyectos.find((p) => p.id === proyectoParaLotes)?.nombre ?? "este barrio";
      const mzTxt = manzanaManual.trim();
      const nroTxt = loteManual.trim();
      if (
        !confirm(
          `La Manzana ${mzTxt} — Lote ${nroTxt} no está cargada en ${barrio}.\n\n¿Crearla y asignársela a este cliente? Se crea con las medidas y el precio de los otros lotes de esa manzana (después los podés corregir en "Lotes y precios").`
        )
      )
        return;
      const proyectoId = proyectoParaLotes;
      startTransition(() => {
        crearLoteParaLeadAction(lead.id, proyectoId, mzTxt, nroTxt).then((res) => {
          if (!res.ok) return alert(`No se pudo crear el lote: ${res.error}`);
          const l = res.lote;
          lotesCreados.current.push({ ...l } as unknown as Lote);
          setLoteElegido(l.id);
          setManzanaManual(l.manzana);
          setLoteManual(l.numero);
          onActualizado(lead.id, {
            loteId: l.id,
            manzana: l.manzana,
            loteNumero: l.numero,
            loteNombre: l.nombre,
            lotes: [{ id: l.id, manzana: l.manzana, numero: l.numero, superficieM2: l.superficieM2, nombre: l.nombre }],
            proyectoManual: null,
            loteManual: null,
            ...(!lead.proyectoId
              ? { proyectoId: l.proyectoId, proyectoNombre: proyectos.find((p) => p.id === l.proyectoId)?.nombre }
              : {}),
          });
        });
      });
      return;
    }
    if (lote.id === loteElegido) return;
    asignarLote(lote.id);
  };

  const guardarFirma = () => {
    if (fechaFirma === (lead.fechaFirmaEscribania ?? "") && horarioFirma === (lead.horarioFirmaEscribania ?? "")) return;
    startTransition(() => {
      actualizarFirmaEscribaniaLeadAction(lead.id, fechaFirma, horarioFirma).then((res) => {
        if (!res.ok) alert(`No se pudo guardar la fecha/horario de firma: ${res.error}`);
        else {
          if (res.aviso) alert(res.aviso);
          onActualizado(lead.id, {
            fechaFirmaEscribania: fechaFirma || null,
            horarioFirmaEscribania: horarioFirma || null,
          });
        }
      });
    });
  };

  const toggleDocumento = (documento: string) => {
    const actuales = lead.documentosEntregados ?? [];
    const nuevos = actuales.includes(documento) ? actuales.filter((d) => d !== documento) : [...actuales, documento];
    startTransition(() => {
      actualizarDocumentosLeadAction(lead.id, nuevos).then((res) => {
        if (!res.ok) alert(`No se pudo guardar la documentación: ${res.error}`);
        else onActualizado(lead.id, { documentosEntregados: nuevos });
      });
    });
  };

  const guardarComisionHonorarios = () => {
    if (
      comisionUsd === (lead.comisionUsd?.toString() ?? "") &&
      honorariosUsd === (lead.honorariosUsd?.toString() ?? "") &&
      honorariosArs === (lead.honorariosArs?.toString() ?? "") &&
      gastosArs === (lead.gastosArs?.toString() ?? "")
    )
      return;
    startTransition(() => {
      actualizarComisionHonorariosLeadAction(lead.id, comisionUsd, honorariosUsd, honorariosArs, gastosArs).then((res) => {
        if (!res.ok) alert(`No se pudo guardar comisión/honorarios/gastos: ${res.error}`);
        else
          onActualizado(lead.id, {
            comisionUsd: comisionUsd ? Number(comisionUsd) : null,
            honorariosUsd: honorariosUsd ? Number(honorariosUsd) : null,
            honorariosArs: honorariosArs ? Number(honorariosArs) : null,
            gastosArs: gastosArs ? Number(gastosArs) : null,
          });
      });
    });
  };

  const eliminar = () => {
    if (!confirm(`¿Eliminar la reserva de ${lead.nombre}? Esta acción no se puede deshacer.`)) return;
    startTransition(() => {
      deleteLeadAction(lead.id);
    });
  };

  return (
    <div
      id={`lead-${lead.id}`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", lead.id);
      }}
      onDragEnd={onMoved}
      className="cursor-grab rounded-xl border border-black/5 bg-white p-3 shadow-sm active:cursor-grabbing"
    >
      <div className="mb-1.5 flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-brand-black">
          {lead.nombre} {lead.apellido ?? ""}
        </p>
        <div className="flex shrink-0 items-center gap-1.5">
          {puedeBorrar && (
            <button type="button" onClick={eliminar} aria-label="Eliminar" className="text-brand-black/25 hover:text-red-600">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          <GripVertical className="h-4 w-4 text-brand-black/25" />
        </div>
      </div>

      {/* Datos principales, siempre visibles */}
      <div className="space-y-0.5 text-xs text-brand-black/60">
        {lead.proyectoNombre && <p>{lead.proyectoId ? "Barrio" : "Proyecto"}: {lead.proyectoNombre}</p>}
        {!lead.proyectoId && lead.proyectoManual && lead.barrio && <p>Barrio: {lead.barrio}</p>}
        {lead.propiedadTitulo && <p>Propiedad: {lead.propiedadTitulo}</p>}
        {lead.manzana && <p>Manzana: {lead.manzana}</p>}
        {lead.loteNumero && <p>Lote: {lead.loteNumero}</p>}
      </div>
      {(lead.importeCobrado || lead.numeroTransaccion) && (
        <div className="mt-1.5 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800">
          💰 Seña{lead.importeCobrado ? ` $ ${new Intl.NumberFormat("es-AR").format(lead.importeCobrado)}` : ""}
          {lead.numeroTransaccion ? ` · Op. N.º ${lead.numeroTransaccion}` : ""}
          {lead.medioPagoSena ? ` · ${lead.medioPagoSena === "mercadopago" ? "Mercado Pago" : lead.medioPagoSena === "efectivo" ? "Efectivo" : "Transferencia"}` : ""}
        </div>
      )}
      <EtiquetasOrigen lead={lead} />
      <VisitasLead lead={lead} onActualizado={onActualizado} />

      {/* Alternativa a arrastrar la tarjeta: en el celular no se puede arrastrar
          (el drag-and-drop nativo no funciona por touch), así que este selector
          mueve el lead de columna igual de bien tocando con el dedo. */}
      <select
        value={lead.estado}
        onChange={(e) => onMover(lead.id, e.target.value as EstadoLead)}
        onClick={(e) => e.stopPropagation()}
        className="mt-1.5 w-full rounded-lg border border-black/10 bg-brand-cream/60 px-2 py-1 text-xs font-medium text-brand-black/70"
      >
        {COLUMNAS.map((c) => (
          <option key={c.estado} value={c.estado}>
            {c.label}
          </option>
        ))}
      </select>

      <button
        type="button"
        onClick={() => setExpandido((v) => !v)}
        className="mt-1.5 flex items-center gap-1 text-xs font-medium text-brand-green-700"
      >
        {expandido ? (
          <>
            <ChevronUp className="h-3.5 w-3.5" /> Ver menos
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5" /> Ver más
          </>
        )}
      </button>

      {expandido && (
        <div className="mt-2 space-y-2">
          {puedeAsignar ? (
            <select
              value={lead.propiedadId ? `prop:${lead.propiedadId}` : lead.proyectoId ? `des:${lead.proyectoId}` : aMano ? "mano" : ""}
              onChange={(e) => {
                const v = e.target.value;
                if (v === "mano") return abrirCargaAMano();
                const proyectoId = v.startsWith("des:") ? v.slice(4) : null;
                const propiedadId = v.startsWith("prop:") ? v.slice(5) : null;
                const proyectoNombre = proyectos.find((p) => p.id === proyectoId)?.nombre;
                const propiedadTitulo = propiedades.find((p) => p.id === propiedadId)?.titulo;
                startTransition(() => {
                  cambiarInteresLeadAction(lead.id, { proyectoId, propiedadId }).then((res) => {
                    if (!res.ok) return alert(res.error);
                    if (!propiedadId) {
                      setAMano(false);
                      setProyectoManual("");
                    }
                    onActualizado(lead.id, {
                      proyectoId,
                      proyectoNombre: proyectoNombre ?? (propiedadId ? lead.proyectoManual ?? undefined : undefined),
                      propiedadId,
                      propiedadTitulo,
                      ...(propiedadId ? {} : { proyectoManual: null }),
                    });
                  });
                });
              }}
              className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs text-brand-black/70"
            >
              <option value="">Sin asignar</option>
              <option value="mano">✏️ Otro: escribir a mano…</option>
              <optgroup label="Desarrollos">
                {proyectos.map((p) => (
                  <option key={p.id} value={`des:${p.id}`}>
                    {p.nombre}
                  </option>
                ))}
              </optgroup>
              {GRUPOS_PROPIEDAD.map((g) => {
                const lista = propiedades.filter((p) => p.grupo === g.grupo);
                return lista.length ? (
                  <optgroup key={g.grupo} label={g.label}>
                    {lista.map((p) => (
                      <option key={p.id} value={`prop:${p.id}`}>
                        {p.titulo}
                      </option>
                    ))}
                  </optgroup>
                ) : null;
              })}
            </select>
          ) : null}

          {/* Leads de un solo lote (lead.lotes.length <= 1, ya sea porque no tiene
              ninguno o porque tiene el clásico lote_id puntual): el admin/supervisor
              puede corregir a qué lote apunta, sin crear una venta nueva. Para
              operaciones de 2-3 lotes juntos (reservar_lotes) se muestra solo lectura
              más abajo, porque reasignar ahí requiere elegir el combo completo. */}
          {puedeAsignar && aMano && (
            <div className="space-y-1.5 rounded-lg border border-black/10 p-2">
              <p className="text-[11px] font-medium text-brand-black/50">Proyecto y lote escritos a mano</p>
              <input
                value={proyectoManual}
                onChange={(e) => setProyectoManual(e.target.value)}
                maxLength={120}
                placeholder="Proyecto"
                aria-label="Proyecto escrito a mano"
                className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs"
              />
              <input
                value={barrio}
                onChange={(e) => setBarrio(e.target.value)}
                maxLength={120}
                placeholder="Barrio"
                aria-label="Barrio escrito a mano"
                className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  value={manzanaManual}
                  onChange={(e) => setManzanaManual(e.target.value)}
                  maxLength={40}
                  placeholder="Manzana"
                  aria-label="Manzana escrita a mano"
                  className="w-full min-w-0 rounded-lg border border-black/10 px-2 py-1 text-xs"
                />
                <input
                  value={loteManual}
                  onChange={(e) => setLoteManual(e.target.value)}
                  maxLength={40}
                  placeholder="Lote"
                  aria-label="Lote escrito a mano"
                  className="w-full min-w-0 rounded-lg border border-black/10 px-2 py-1 text-xs"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={guardandoManual}
                  onClick={guardarAMano}
                  className="rounded-lg bg-brand-black px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {guardandoManual ? "Guardando..." : "Guardar"}
                </button>
                <button type="button" onClick={() => setAMano(false)} className="text-xs font-medium text-brand-black/60 underline">
                  Elegir de la lista
                </button>
              </div>
            </div>
          )}

          {puedeAsignar && !aMano && lead.lotes.length <= 1 && (
            <div className="space-y-1.5">
              {!lead.proyectoId && (
                <select
                  value={proyectoLotesId}
                  onChange={(e) => (e.target.value === "mano" ? abrirCargaAMano() : setProyectoLotesId(e.target.value))}
                  className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs text-brand-black/70"
                >
                  <option value="">Barrio del lote…</option>
                  <option value="mano">✏️ Otro: escribir a mano…</option>
                  {proyectosConLotes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                    </option>
                  ))}
                </select>
              )}
              <select
                value={loteElegido}
                disabled={!proyectoParaLotes}
                onChange={(e) => asignarLote(e.target.value)}
                className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs text-brand-black/70 disabled:opacity-50"
              >
                <option value="">Sin lote puntual asignado</option>
                {lotesDelProyecto.map((l) => (
                  <option key={l.id} value={l.id}>
                    Manzana {l.manzana} — Lote {l.numero}
                  </option>
                ))}
              </select>
              {proyectoParaLotes && (
                <div className="flex items-center gap-1.5">
                  <input
                    value={manzanaManual}
                    onChange={(e) => setManzanaManual(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && asignarLoteManual()}
                    placeholder="Manzana"
                    className="w-full min-w-0 rounded-lg border border-black/10 px-2 py-1 text-xs"
                  />
                  <input
                    value={loteManual}
                    onChange={(e) => setLoteManual(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && asignarLoteManual()}
                    placeholder="Lote"
                    className="w-full min-w-0 rounded-lg border border-black/10 px-2 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={asignarLoteManual}
                    className="shrink-0 rounded-lg bg-brand-black px-2.5 py-1 text-xs font-semibold text-white"
                  >
                    Asignar
                  </button>
                </div>
              )}
              {proyectoParaLotes && lotesDelProyecto.length === 0 && (
                <p className="mt-1 text-[11px] text-brand-black/40">Este barrio todavía no tiene lotes cargados.</p>
              )}
            </div>
          )}

          {(!puedeAsignar || lead.lotes.length > 1) && lead.lotes.length > 0 && (
            <div className="text-xs text-brand-black/50">
              {lead.lotes.length > 1 && (
                <p className="font-medium text-brand-black/70">{lead.lotes.length} lotes en esta operación</p>
              )}
              {lead.lotes.map((l) => (
                <p key={l.id}>
                  Manzana {l.manzana} — Lote {l.numero} ({l.superficieM2} m²)
                </p>
              ))}
            </div>
          )}

          <div>
            {!(puedeAsignar && aMano) && (
              <input
                value={barrio}
                onChange={(e) => setBarrio(e.target.value)}
                onBlur={guardarPartida}
                maxLength={120}
                placeholder="Barrio (escribilo a mano)"
                aria-label="Barrio"
                className="mb-1.5 w-full rounded-lg border border-black/10 px-2 py-1 text-xs"
              />
            )}
            <label className="mb-1 block text-[11px] font-medium text-brand-black/50">Municipio (código) y partida</label>
            <div className="flex items-center gap-1.5">
              <input
                value={partidoCodigo}
                onChange={(e) => setPartidoCodigo(e.target.value.replace(/\D/g, "").slice(0, 3))}
                onBlur={guardarPartida}
                inputMode="numeric"
                placeholder="129"
                aria-label="Código de municipio"
                className="w-14 shrink-0 rounded-lg border border-black/10 px-2 py-1 text-center text-xs"
              />
              <input
                value={partida}
                onChange={(e) => setPartida(e.target.value)}
                onBlur={guardarPartida}
                placeholder="N° de partida"
                aria-label="Número de partida"
                className="w-full min-w-0 rounded-lg border border-black/10 px-2 py-1 text-xs"
              />
            </div>
            {municipio ? (
              <p className="mt-1 text-[11px] font-medium text-brand-black/70">{municipio}</p>
            ) : partidoCodigo.length === 3 ? (
              <p className="mt-1 text-[11px] font-medium text-red-600">Ese código de municipio no existe.</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label className="mb-1 block text-[11px] font-medium text-brand-black/50">
              Datos del titular (editables por si el cliente los cambia)
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                onBlur={guardarDatosContacto}
                placeholder="Nombre"
                className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs"
              />
              <input
                value={apellido}
                onChange={(e) => setApellido(e.target.value)}
                onBlur={guardarDatosContacto}
                placeholder="Apellido"
                className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs"
              />
            </div>
            <input
              value={dni}
              onChange={(e) => setDni(e.target.value)}
              onBlur={guardarDatosContacto}
              placeholder="DNI"
              className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs"
            />
            <div className="flex items-center gap-1.5">
              <Mail className="h-3 w-3 shrink-0 text-brand-black/40" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={guardarDatosContacto}
                placeholder="Email"
                className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <input
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                onBlur={guardarDatosContacto}
                placeholder="Teléfono"
                className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs"
              />
              <a
                href={buildWhatsappClienteUrl(telefono)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="shrink-0 rounded-lg border border-black/10 p-1.5 text-brand-black/50 hover:border-brand-green-700 hover:text-brand-green-700"
                title="Abrir conversación de WhatsApp"
              >
                <Phone className="h-3 w-3" />
              </a>
            </div>
          </div>

          {lead.linkPagoSena && (
            <a
              href={buildWhatsappClienteUrl(
                telefono,
                `Hola ${lead.nombre}! Te paso el link para abonar la seña de tu reserva: ${lead.linkPagoSena}`
              )}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-brand-green-700/30 bg-brand-green-700/10 px-2 py-1.5 text-xs font-medium text-brand-green-700 hover:bg-brand-green-700/20"
            >
              <CreditCard className="h-3.5 w-3.5" />
              Enviar link de pago por WhatsApp
            </a>
          )}

          {puedeAsignar && (
            <select
              defaultValue={lead.asignadoA ?? ""}
              onChange={(e) => {
                const asignadoA = e.target.value || null;
                const asignadoNombre = vendedores.find((v) => v.id === asignadoA)?.nombre ?? undefined;
                startTransition(() => {
                  asignarLeadAction(lead.id, asignadoA).then((res) => {
                    if (res.ok) onActualizado(lead.id, { asignadoA, asignadoNombre });
                  });
                });
              }}
              className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs"
            >
              <option value="">Sin asignar</option>
              {vendedores.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.nombre ?? v.email}
                </option>
              ))}
            </select>
          )}

          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-brand-black/50">Fecha de firma escribanía</label>
              <input
                type="date"
                value={fechaFirma}
                onChange={(e) => setFechaFirma(e.target.value)}
                onBlur={guardarFirma}
                className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-brand-black/50">Horario</label>
              <input
                type="time"
                value={horarioFirma}
                onChange={(e) => setHorarioFirma(e.target.value)}
                onBlur={guardarFirma}
                className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs"
              />
            </div>
          </div>
          <LinkFirmaEscribania lead={lead} onActualizado={onActualizado} />

          <div>
            <label className="mb-1 block text-[11px] font-medium text-brand-black/50">Forma de pago</label>
            {!lead.cantidadCuotas && (
              <div className="mb-1.5 inline-flex rounded-full border border-black/10 p-0.5">
                {(["contado", "financiado"] as const).map((op) => (
                  <button
                    key={op}
                    type="button"
                    disabled={guardandoPlan}
                    onClick={() => {
                      if (op === formaPago) return;
                      setFormaPago(op);
                      if (op === "contado") {
                        if (lead.formaPago === "financiado") guardarFormaPago("contado", plan);
                        setEditandoPlan(false);
                      } else {
                        setEditandoPlan(true);
                      }
                    }}
                    className={`rounded-full px-3 py-0.5 text-xs font-semibold ${
                      formaPago === op ? "bg-brand-green-700 text-white" : "text-brand-black/60"
                    }`}
                  >
                    {op === "contado" ? "Contado" : "Financiado"}
                  </button>
                ))}
              </div>
            )}
            {formaPago === "financiado" && (editandoPlan || !lead.planFinanciacion) && !lead.cantidadCuotas && (
              <div className="space-y-1.5 rounded-lg border border-black/10 p-2">
                <PlanFinanciacionCampos plan={plan} onChange={setPlan} planesSugeridos={planesSugeridos} compacto />
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={guardandoPlan}
                    onClick={() => guardarFormaPago("financiado", plan)}
                    className="rounded-full bg-brand-green-700 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {guardandoPlan ? "Guardando..." : "Guardar plan"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditandoPlan(false);
                      setPlan(planAEditable(lead.planFinanciacion));
                      setFormaPago(lead.formaPago ?? "contado");
                    }}
                    className="rounded-full px-3 py-1 text-xs text-brand-black/60"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>

          {lead.formaPago === "financiado" && lead.planFinanciacion && !editandoPlan && (
            <div>
              <div className="rounded-lg border border-black/10 p-2 text-xs text-brand-black/70">
                <p>
                  Financiado — anticipo {formatMoneda(lead.planFinanciacion.anticipoUsd, lead.planFinanciacion.monedaAnticipo ?? lead.planFinanciacion.moneda)}, {lead.planFinanciacion.cuotas} cuotas
                  de {formatMoneda(lead.planFinanciacion.valorCuotaUsd, lead.planFinanciacion.moneda)}
                  {!lead.cantidadCuotas && (
                    <button
                      type="button"
                      onClick={() => setEditandoPlan(true)}
                      className="ml-1.5 text-brand-green-700 underline"
                    >
                      editar
                    </button>
                  )}
                </p>
                {!lead.importeCobrado && !lead.numeroTransaccion && !lead.pagoConfirmadoEn && (
                  <p className="mt-1 text-[11px] text-amber-700">
                    Cargá la seña (abajo) para que aparezca en Cobranzas.
                  </p>
                )}
                {!lead.cantidadCuotas ? (
                  <div className="mt-2 flex items-center gap-1.5">
                    <input
                      type="date"
                      value={fechaPrimeraCuota}
                      onChange={(e) => setFechaPrimeraCuota(e.target.value)}
                      className="rounded-lg border border-black/10 px-2 py-1 text-xs"
                    />
                    <button
                      type="button"
                      disabled={!fechaPrimeraCuota || generandoCuotas}
                      onClick={generarCuotas}
                      className="rounded-full bg-brand-green-700 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {generandoCuotas ? "Generando..." : "Generar cuotas"}
                    </button>
                  </div>
                ) : (
                  <p className="mt-1.5 text-brand-black/60">
                    {lead.cuotasPagadas ?? 0}/{lead.cantidadCuotas} cuotas pagadas
                    {lead.proximoVencimientoCuota
                      ? ` · próximo vencimiento ${new Date(`${lead.proximoVencimientoCuota}T12:00:00`).toLocaleDateString("es-AR")}`
                      : ""}
                    {lead.cuotasEnMora ? (
                      <span className="ml-1 font-semibold text-red-600">
                        · {lead.cuotasEnMora} en mora
                      </span>
                    ) : null}
                    {" — "}
                    <a href="/admin/cobranzas" className="text-brand-green-700 underline">
                      ver detalle en Cobranzas
                    </a>
                  </p>
                )}
              </div>
            </div>
          )}

          {(() => {
            const documentosProyecto = proyectos.find((p) => p.id === lead.proyectoId)?.documentosRequeridos ?? [];
            if (documentosProyecto.length === 0) return null;
            return (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-brand-black/50">Documentación entregada</label>
                <div className="space-y-1 rounded-lg border border-black/10 p-2">
                  {documentosProyecto.map((doc) => (
                    <label key={doc} className="flex items-center gap-1.5 text-xs text-brand-black/70">
                      <input
                        type="checkbox"
                        checked={(lead.documentosEntregados ?? []).includes(doc)}
                        onChange={() => toggleDocumento(doc)}
                        className="h-3.5 w-3.5 accent-brand-green-700"
                      />
                      {doc}
                    </label>
                  ))}
                </div>
              </div>
            );
          })()}

          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-brand-black/50">N° de transacción</label>
              <input
                value={numeroTransaccion}
                onChange={(e) => setNumeroTransaccion(e.target.value)}
                onBlur={guardarPago}
                className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-brand-black/50">Importe cobrado (seña, $ ARS)</label>
              <input
                type="number"
                value={importeCobrado}
                onChange={(e) => setImporteCobrado(e.target.value)}
                onBlur={guardarPago}
                className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs"
              />
            </div>
            <div className="col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-brand-black/50">Medio de pago de la seña</label>
              <select
                value={medioPagoSena}
                onChange={(e) => {
                  setMedioPagoSena(e.target.value as "transferencia" | "efectivo" | "mercadopago" | "");
                  startTransition(() => {
                    actualizarPagoLeadAction(lead.id, numeroTransaccion, importeCobrado, e.target.value).then((res) => {
                      if (res.ok) onActualizado(lead.id, { medioPagoSena: (e.target.value || null) as Lead["medioPagoSena"] });
                    });
                  });
                }}
                className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs"
              >
                <option value="">Sin especificar</option>
                <option value="transferencia">Transferencia</option>
                <option value="efectivo">Efectivo</option>
                <option value="mercadopago">Mercado Pago</option>
              </select>
            </div>
          </div>

          {puedeAsignar && (
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-brand-black/50">Comisión (USD)</label>
                <input
                  type="number"
                  value={comisionUsd}
                  onChange={(e) => setComisionUsd(e.target.value)}
                  onBlur={guardarComisionHonorarios}
                  className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-brand-black/50">Honorarios (USD)</label>
                <input
                  type="number"
                  value={honorariosUsd}
                  onChange={(e) => setHonorariosUsd(e.target.value)}
                  onBlur={guardarComisionHonorarios}
                  className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-brand-black/50">Honorarios (ARS)</label>
                <input
                  type="number"
                  value={honorariosArs}
                  onChange={(e) => setHonorariosArs(e.target.value)}
                  onBlur={guardarComisionHonorarios}
                  className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-brand-black/50">Gastos (ARS)</label>
                <input
                  type="number"
                  value={gastosArs}
                  onChange={(e) => setGastosArs(e.target.value)}
                  onBlur={guardarComisionHonorarios}
                  className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs"
                />
              </div>
              {lead.honorariosReserva && (
                <p className="col-span-2 text-[11px] text-brand-black/60">
                  Honorarios según reserva {lead.honorariosReserva.numero}:{" "}
                  <strong className="text-brand-black">
                    {monto(lead.honorariosReserva.monto, lead.honorariosReserva.moneda)}
                  </strong>{" "}
                  ({String(lead.honorariosReserva.pct).replace(".", ",")}%)
                </p>
              )}
            </div>
          )}

          {lead.estado === "vendido" && (
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-brand-black/50">
                  Fecha de nacimiento (cumpleaños)
                </label>
                <input
                  type="date"
                  defaultValue={lead.fechaNacimiento ?? ""}
                  onChange={(e) => {
                    const fechaNacimiento = e.target.value || null;
                    startTransition(() => {
                      actualizarFechaNacimientoLeadAction(lead.id, fechaNacimiento).then((res) => {
                        if (res.ok) onActualizado(lead.id, { fechaNacimiento });
                      });
                    });
                  }}
                  className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-brand-black/50">
                  Sexo (día del padre/madre)
                </label>
                <select
                  defaultValue={lead.sexo ?? ""}
                  onChange={(e) => {
                    const sexo = (e.target.value || null) as "M" | "F" | null;
                    startTransition(() => {
                      actualizarSexoLeadAction(lead.id, sexo).then((res) => {
                        if (res.ok) onActualizado(lead.id, { sexo });
                      });
                    });
                  }}
                  className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs"
                >
                  <option value="">Sin definir</option>
                  <option value="M">Masculino</option>
                  <option value="F">Femenino</option>
                </select>
              </div>
            </div>
          )}

          <PerfilBusquedaLead lead={lead} onActualizado={onActualizado} />
          <BotonBloquearAgenda lead={lead} onActualizado={onActualizado} />

          <textarea
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
            onBlur={guardarObservaciones}
            placeholder="Observaciones..."
            rows={2}
            className="w-full rounded-lg border border-black/10 px-2 py-1 text-xs focus:border-brand-green-600 focus:outline-none"
          />
        </div>
      )}
    </div>
  );
}

export default function KanbanBoard({
  leads: leadsIniciales,
  vendedores,
  proyectos,
  propiedades = [],
  lotes,
  planesPorProyecto = {},
  rolActual,
}: {
  leads: Lead[];
  vendedores: Perfil[];
  proyectos: Proyecto[];
  propiedades?: OpcionPropiedad[];
  lotes: Lote[];
  planesPorProyecto?: Record<string, PlanFinanciacionFijo[]>;
  rolActual: Rol;
}) {
  const [leads, setLeads] = useState(leadsIniciales);
  const [dragOver, setDragOver] = useState<EstadoLead | null>(null);
  const puedeAsignar = rolActual === "administrador" || rolActual === "supervisor";
  const puedeBorrar = rolActual === "administrador";

  const columnas = useMemo(
    () => COLUMNAS.map((col) => ({ ...col, leads: ordenarPorVisita(leads.filter((l) => l.estado === col.estado)) })),
    [leads]
  );

  const mover = async (id: string, estado: EstadoLead) => {
    const previo = leads.find((l) => l.id === id);
    const anterior = previo?.estado;
    // Mismo criterio que el servidor: al firmar se cargan los honorarios de la seña/reserva.
    const h =
      previo && anterior !== estado
        ? honorariosAlFirmar(estado, previo.honorariosUsd, previo.honorariosArs, previo.honorariosReserva)
        : null;
    const cambios: Partial<Lead> = h ? { estado, honorariosUsd: h.usd, honorariosArs: h.ars } : { estado };
    setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, ...cambios } : l)));
    const res = await actualizarEstadoLeadAction(id, estado);
    if (!res.ok && anterior) {
      setLeads((prev) =>
        prev.map((l) =>
          l.id === id
            ? { ...l, estado: anterior, ...(h ? { honorariosUsd: previo?.honorariosUsd, honorariosArs: previo?.honorariosArs } : {}) }
            : l
        )
      );
      alert(res.error);
    }
  };

  // Navegación horizontal del tablero (flechas, chips de columnas y teclado).
  const tablero = useRef<HTMLDivElement>(null);
  const [visibles, setVisibles] = useState<EstadoLead[]>([]);
  const [puedeIzq, setPuedeIzq] = useState(false);
  const [puedeDer, setPuedeDer] = useState(true);
  const actualizarVisibles = () => {
    const el = tablero.current;
    if (!el) return;
    const caja = el.getBoundingClientRect();
    const vis: EstadoLead[] = [];
    el.querySelectorAll<HTMLElement>("[data-columna]").forEach((c) => {
      const r = c.getBoundingClientRect();
      if (r.right > caja.left + 40 && r.left < caja.right - 40) vis.push(c.dataset.columna as EstadoLead);
    });
    setVisibles(vis);
    setPuedeIzq(el.scrollLeft > 4);
    setPuedeDer(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };
  // Link directo a una ficha (ej. desde Mensajes): /admin/crm#lead-<id>
  useEffect(() => {
    const id = window.location.hash.startsWith("#lead-") ? window.location.hash.slice(1) : null;
    if (!id) return;
    const t = setTimeout(() => {
      const card = document.getElementById(id);
      if (!card) return;
      card.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
      card.classList.add("ring-2", "ring-brand-gold-500");
      setTimeout(() => card.classList.remove("ring-2", "ring-brand-gold-500"), 4000);
    }, 400);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    actualizarVisibles();
    window.addEventListener("resize", actualizarVisibles);
    return () => window.removeEventListener("resize", actualizarVisibles);
  }, []);
  const desplazar = (dir: 1 | -1) => {
    const el = tablero.current;
    if (el) el.scrollBy({ left: dir * Math.max(300, el.clientWidth * 0.8), behavior: "smooth" });
  };
  const irAColumna = (estado: EstadoLead) => {
    const el = tablero.current;
    const col = el?.querySelector<HTMLElement>(`[data-columna="${estado}"]`);
    if (el && col) el.scrollTo({ left: col.offsetLeft - el.offsetLeft, behavior: "smooth" });
  };

  // El tablero es la fuente de verdad de cada lead mientras la página está
  // abierta; cada guardado exitoso en la tarjeta actualiza esta copia para
  // que no se "revierta" al mover el lead a otra columna.
  const actualizarLeadLocal = (id: string, patch: Partial<Lead>) => {
    setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  return (
    <div>
      {/* Guía para moverse hacia los costados sin mouse (touchpad, tablet o teclado). */}
      <div className="sticky top-0 z-20 -mx-1 mb-3 flex items-center gap-2 rounded-xl bg-white/95 px-2 py-2 shadow-sm backdrop-blur">
        <button
          type="button"
          aria-label="Ver columnas a la izquierda"
          onClick={() => desplazar(-1)}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-black text-lg font-bold text-white disabled:opacity-30"
          disabled={!puedeIzq}
        >
          ‹
        </button>
        <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto">
          {columnas.map((col) => (
            <button
              key={col.estado}
              type="button"
              onClick={() => irAColumna(col.estado)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${
                visibles.includes(col.estado) ? "bg-brand-green-700 text-white" : "bg-brand-black/5 text-brand-black/70 hover:bg-brand-black/10"
              }`}
            >
              {col.label} <span className="opacity-70">({col.leads.length})</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label="Ver columnas a la derecha"
          onClick={() => desplazar(1)}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-black text-lg font-bold text-white disabled:opacity-30"
          disabled={!puedeDer}
        >
          ›
        </button>
      </div>
    <div
      ref={tablero}
      onScroll={actualizarVisibles}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "ArrowRight") desplazar(1);
        if (e.key === "ArrowLeft") desplazar(-1);
      }}
      className="flex snap-x gap-4 overflow-x-auto scroll-smooth pb-4 focus:outline-none"
    >
      {columnas.map((col) => (
        <div
          key={col.estado}
          data-columna={col.estado}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(col.estado);
          }}
          onDragLeave={() => setDragOver(null)}
          onDrop={(e) => {
            e.preventDefault();
            const id = e.dataTransfer.getData("text/plain");
            if (id) mover(id, col.estado);
            setDragOver(null);
          }}
          className={`flex w-72 shrink-0 snap-start flex-col rounded-2xl border-t-4 bg-brand-cream/60 p-3 ${col.color} ${
            dragOver === col.estado ? "ring-2 ring-brand-green-500" : ""
          }`}
        >
          <div className="mb-3 flex items-center justify-between px-1">
            <h3 className="text-sm font-bold text-brand-black">{col.label}</h3>
            <span className="rounded-full bg-black/5 px-2 py-0.5 text-xs font-semibold text-brand-black/60">
              {col.leads.length}
            </span>
          </div>
          <div className="flex-1 space-y-2">
            {col.leads.map((lead) => (
              <LeadCard
                key={lead.id}
                lead={lead}
                vendedores={vendedores}
                proyectos={proyectos}
                propiedades={propiedades}
                lotes={lotes}
                planesSugeridos={(lead.proyectoId && planesPorProyecto[lead.proyectoId]) || []}
                puedeAsignar={puedeAsignar}
                puedeBorrar={puedeBorrar}
                onMoved={() => setDragOver(null)}
                onMover={mover}
                onActualizado={actualizarLeadLocal}
              />
            ))}
            {col.leads.length === 0 && <p className="px-1 py-6 text-center text-xs text-brand-black/30">Sin leads</p>}
          </div>
        </div>
      ))}
    </div>
    </div>
  );
}

/**
 * Orden de las tarjetas: primero las que tienen visita próxima (la más cercana arriba),
 * después las que ya tuvieron visita (la más reciente arriba) y al final el resto,
 * en el orden en que llegaron.
 */
function ordenarPorVisita(lista: Lead[]): Lead[] {
  const grupo = (l: Lead) => (l.proximaVisita ? 0 : l.ultimaVisita ? 1 : 2);
  return lista
    .map((l, i) => ({ l, i }))
    .sort((a, b) => {
      const ga = grupo(a.l);
      const gb = grupo(b.l);
      if (ga !== gb) return ga - gb;
      if (ga === 0) return a.l.proximaVisita!.localeCompare(b.l.proximaVisita!);
      if (ga === 1) return b.l.ultimaVisita!.localeCompare(a.l.ultimaVisita!);
      return a.i - b.i;
    })
    .map((x) => x.l);
}
