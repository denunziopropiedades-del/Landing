const RESEND_API_KEY = process.env.RESEND_API_KEY;
const EMAIL_FROM = process.env.EMAIL_FROM ?? "De Nunzio Negocios Inmobiliarios <no-reply@matulotes.app>";
const EMAIL_TO = process.env.EMAIL_TO ?? "denunziopropiedades@gmail.com";

const FIRMA_HTML = `
  <div style="margin-top: 32px; padding-top: 16px; border-top: 1px solid #e5e5e5; font-family: sans-serif; color: #333;">
    <p style="margin: 0; font-weight: bold;">INMOBILIARIA</p>
    <p style="margin: 0; font-weight: bold;">DE NUNZIO NEGOCIOS INMOBILIARIOS</p>
    <p style="margin: 4px 0 0 10px;">Matías De Nunzio</p>
    <p style="margin: 0 0 0 10px; color: #666;">Martillero Público</p>
    <p style="margin: 2px 0 0 10px; color: #666;">Tel: 11-2742-4512</p>
  </div>
`;


/** "USD 300" o "$ 500.000" según la moneda. */
/** "Llevás X de N cuotas pagas" con barra de avance (para los mails de cuotas). */
function barraProgresoCuotas(pagadas: number | undefined, total: number) {
  if (pagadas === undefined || !total) return "";
  const pct = Math.max(0, Math.min(100, Math.round((pagadas / total) * 100)));
  return `
    <div style="margin: 0 0 18px;">
      <p style="margin: 0 0 6px; color: #333;">Llevás <b>${pagadas} de ${total}</b> cuotas pagas (${pct}%).</p>
      <div style="height: 10px; border-radius: 999px; background: #e5e7eb; overflow: hidden;">
        <div style="height: 10px; width: ${pct}%; background: #6cc72f;"></div>
      </div>
    </div>`;
}

function botonMisCuotas(link: string | null | undefined) {
  if (!link) return "";
  return `
    <p style="margin: 0 0 18px;">
      <a href="${link}" style="display: inline-block; padding: 12px 22px; border-radius: 999px; background: #16294f; color: #ffffff; font-weight: bold; text-decoration: none;">Ver mis cuotas</a>
    </p>`;
}

function montoTexto(n: number, moneda?: string | null) {
  const v = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 }).format(n);
  return moneda === "ARS" ? `$ ${v}` : `USD ${v}`;
}

export const NOTA_COORDINACION_VISITA_HTML = `
  <div style="margin-top: 20px; padding: 16px; border: 1px solid #f5c6cb; background: #fff5f5; border-radius: 8px;">
    <p style="margin: 0 0 8px; font-weight: bold; color: #c0392b;">Importante &ndash; Coordinación de visitas</p>
    <p style="margin: 0 0 8px; color: #333;">
      Las visitas se coordinan exclusivamente con cita previa y
      <b style="color: #c0392b;">deben ser tomadas con responsabilidad</b>, ya que serán realizadas por
      De Nunzio Negocios Inmobiliarios o por un integrante de su equipo, quienes destinan tiempo y recursos para
      brindar un asesoramiento personalizado.
    </p>
    <p style="margin: 0 0 8px; color: #333;">
      En caso de no poder asistir,
      <b style="color: #c0392b;">solicitamos comunicar la cancelación o reprogramación con la mayor anticipación posible</b>.
      Esto nos permite reorganizar la agenda y ofrecer ese horario a otros interesados.
    </p>
    <p style="margin: 0; color: #333;">
      Agradecemos su compromiso, puntualidad y comprensión. Será un placer acompañarlo en la búsqueda de la mejor
      opción para su inversión.
    </p>
  </div>
`;

export const NOTA_RESERVA_LOTE_HTML = `
  <div style="margin-top: 20px; padding: 16px; border: 1px solid #f0d999; background: #fffbeb; border-radius: 8px;">
    <p style="margin: 0 0 8px; font-weight: bold; color: #96741f;">Importante &ndash; Reserva del lote</p>
    <p style="margin: 0 0 8px; color: #333;">
      Recordá que, una vez realizada la visita y si el lote cumple con tus expectativas y decidís avanzar con la
      operación, podrás reservarlo mediante una <b style="color: #96741f;">seña de $200.000</b>.
    </p>
    <p style="margin: 0 0 8px; color: #333;">
      Este importe <b style="color: #96741f;">se imputa íntegramente al precio de la operación</b>, es decir,
      <b style="color: #96741f;">se descuenta del monto que debas abonar al concretar la compra</b>, por lo que no
      representa un costo adicional.
    </p>
    <p style="margin: 0 0 8px; color: #333;">
      La reserva permite asegurar la disponibilidad del lote seleccionado y dar inicio al proceso de compra con la
      correspondiente documentación.
    </p>
    <p style="margin: 0; color: #333;">
      Ante cualquier consulta, nuestro equipo estará a disposición para brindarte asesoramiento personalizado.
    </p>
  </div>
`;

function conFirma(html: string) {
  return `${html}${FIRMA_HTML}`;
}

/** HTML completo (con firma) tal como le llega al cliente: sirve para vistas previas. */
export function htmlConFirma(html: string) {
  return conFirma(html);
}

const fechaLarga = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  const t = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(d);
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Mail al cliente cuando se le cancela una visita agendada. */
export function armarMailVisitaCancelada(datos: {
  nombre: string;
  fecha: string;
  horario: string;
  lugar?: string | null;
  motivo?: string | null;
  linkAgendar: string;
  linkWhatsapp: string;
}) {
  const asunto = `Tu visita del ${fechaLarga(datos.fecha).toLowerCase()} fue cancelada`;
  const html = `
    <div style="font-family: sans-serif; color: #333; max-width: 560px;">
      <div style="padding: 14px 18px; border-radius: 10px; background: #dc2626; color: #ffffff;">
        <p style="margin: 0; font-size: 18px; font-weight: bold;">Visita cancelada</p>
      </div>
      <p style="margin: 18px 0 8px;">Hola ${datos.nombre},</p>
      <p style="margin: 0 0 14px;">Te informamos que <b>tu visita fue cancelada</b> y el horario quedó liberado en nuestra agenda.</p>
      <table style="border-collapse: collapse; width: 100%; margin: 0 0 14px; border: 1px solid #f1c4c4; border-radius: 8px; background: #fff5f5;">
        ${datos.lugar ? `<tr><td style="padding: 8px 12px; color: #666; width: 110px;">Lugar</td><td style="padding: 8px 12px;"><b>${datos.lugar}</b></td></tr>` : ""}
        <tr><td style="padding: 8px 12px; color: #666; width: 110px;">Fecha</td><td style="padding: 8px 12px;"><s>${fechaLarga(datos.fecha)}</s></td></tr>
        <tr><td style="padding: 8px 12px; color: #666;">Horario</td><td style="padding: 8px 12px;"><s>${datos.horario} hs</s></td></tr>
        ${datos.motivo ? `<tr><td style="padding: 8px 12px; color: #666;">Motivo</td><td style="padding: 8px 12px;">${datos.motivo}</td></tr>` : ""}
      </table>
      <p style="margin: 0 0 16px;">Si querés conocer el lugar en otro momento, podés coordinar un nuevo horario cuando quieras:</p>
      <p style="margin: 0 0 8px;">
        <a href="${datos.linkAgendar}" style="display: inline-block; padding: 12px 22px; border-radius: 999px; background: #16294f; color: #ffffff; font-weight: bold; text-decoration: none;">Agendar una nueva visita</a>
      </p>
      <p style="margin: 0 0 4px;">
        <a href="${datos.linkWhatsapp}" style="display: inline-block; padding: 10px 20px; border-radius: 999px; background: #25d366; color: #ffffff; font-weight: bold; text-decoration: none;">Escribinos por WhatsApp</a>
      </p>
    </div>`;
  return { asunto, html };
}

/** Arma el HTML del mail de bienvenida que recibe el cliente al reservar 1, 2 o 3 lotes juntos. */
export function armarMailBienvenidaReserva(datos: {
  nombre: string;
  proyectoNombre: string;
  manzana: string;
  lotes: { numero: string; superficieM2: number }[];
  linkPago?: string | null;
  planFinanciacion?: { anticipoUsd: number; cuotas: number; valorCuotaUsd: number; moneda?: string; monedaAnticipo?: string } | null;
}) {
  const filasLotes = datos.lotes
    .map((l) => `<li>Lote ${l.numero} &ndash; ${l.superficieM2} m²</li>`)
    .join("");

  const formaPagoHtml = datos.planFinanciacion
    ? `<p style="margin: 0 0 4px; color: #333;"><b>FORMA DE PAGO:</b> Financiado — anticipo ${montoTexto(datos.planFinanciacion.anticipoUsd, datos.planFinanciacion.monedaAnticipo ?? datos.planFinanciacion.moneda)}, en ${datos.planFinanciacion.cuotas} cuotas de ${montoTexto(datos.planFinanciacion.valorCuotaUsd, datos.planFinanciacion.moneda)} c/u. Nuestro equipo se va a comunicar para acordar la fecha de la primera cuota.</p>`
    : `<p style="margin: 0 0 4px; color: #333;"><b>FORMA DE PAGO:</b> Contado</p>`;

  const botonPago = datos.linkPago
    ? `
    <div style="margin: 20px 0; padding: 16px; border: 1px solid #b3e0f2; background: #f0faff; border-radius: 8px; text-align: center;">
      <p style="margin: 0 0 12px; color: #333;">
        Si te resulta más fácil, podés abonar la seña del terreno directamente desde acá:
      </p>
      <a
        href="${datos.linkPago}"
        style="display: inline-block; background: #009EE3; color: #ffffff; text-decoration: none; padding: 14px 28px; border-radius: 999px; font-weight: bold; font-family: sans-serif;"
      >
        Abona desde acá la seña del terreno
      </a>
    </div>`
    : "";

  return `
    <h2>¡Gracias por tu reserva, ${datos.nombre}!</h2>
    <p style="color: #333;">Recibimos tu operación correctamente. Este es el detalle:</p>
    <p style="margin: 16px 0 4px; color: #333;"><b>PROYECTO:</b> ${datos.proyectoNombre}</p>
    <p style="margin: 0 0 4px; color: #333;"><b>MANZANA:</b> ${datos.manzana}</p>
    <p style="margin: 0 0 4px; color: #333;"><b>LOTES RESERVADOS:</b></p>
    <ul style="color: #333;">${filasLotes}</ul>
    <p style="margin: 4px 0; color: #333;"><b>TOTAL DE LOTES:</b> ${datos.lotes.length}</p>
    <p style="margin: 16px 0 4px; color: #333;"><b>Estado de la operación:</b> Reserva recibida</p>
    ${formaPagoHtml}
    ${botonPago}
    <p style="margin: 16px 0 4px; color: #333;"><b>Próximos pasos:</b></p>
    <p style="margin: 0; color: #333;">
      Nuestro equipo se va a comunicar con vos para coordinar la seña y el resto de la
      documentación. Ante cualquier consulta, respondé este correo o escribinos por WhatsApp.
    </p>
  `;
}

/** Arma el HTML del recordatorio que se manda 7 días antes de que venza una cuota. */
export function armarMailRecordatorioCuota(datos: {
  nombre: string;
  proyectoNombre: string;
  numeroCuota: number;
  totalCuotas: number;
  montoUsd: number;
  moneda?: string;
  vencimiento: string;
  /** Cuántas cuotas lleva pagas el cliente. */
  pagadas?: number;
  /** Días que faltan para el vencimiento (para el texto "vence en X días"). */
  diasParaVencer?: number;
  /** Link a su página personal "Mis cuotas". */
  linkPortal?: string | null;
}) {
  const fecha = new Date(`${datos.vencimiento}T12:00:00`).toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });

  return `
    <h2>Tu cuota está por vencer</h2>
    <p style="color: #333;">Hola ${datos.nombre}, te recordamos que ${
      datos.diasParaVencer === undefined || datos.diasParaVencer >= 7
        ? "en una semana"
        : datos.diasParaVencer <= 0
          ? "hoy"
          : datos.diasParaVencer === 1
            ? "mañana"
            : `en ${datos.diasParaVencer} días`
    } vence tu próxima cuota de ${datos.proyectoNombre}:</p>
    <div style="margin: 20px 0; padding: 16px; border: 1px solid #f0d999; background: #fffbeb; border-radius: 8px;">
      <p style="margin: 0 0 4px; color: #333;"><b>Cuota:</b> ${datos.numeroCuota} de ${datos.totalCuotas}</p>
      <p style="margin: 0 0 4px; color: #333;"><b>Monto:</b> ${montoTexto(datos.montoUsd, datos.moneda)}</p>
      <p style="margin: 0; color: #333;"><b>Vencimiento:</b> ${fecha}</p>
    </div>
    ${barraProgresoCuotas(datos.pagadas, datos.totalCuotas)}
    ${botonMisCuotas(datos.linkPortal)}
    <p style="margin: 0; color: #333;">
      Ante cualquier consulta sobre cómo abonarla, respondé este correo o escribinos por WhatsApp.
    </p>
  `;
}

/** Arma el HTML del mail que confirma al cliente que le registramos el pago de una cuota. */
export function armarMailConfirmacionCuotaPagada(datos: {
  nombre: string;
  proyectoNombre: string;
  numeroCuota: number;
  totalCuotas: number;
  montoPagadoUsd: number;
  moneda?: string;
  pagoEnPesos?: { montoArs: number; cotizacion: number } | null;
  cuotasRestantes: number;
  proximoVencimiento: string | null;
  linkPortal?: string | null;
}) {
  const proximo = datos.proximoVencimiento
    ? new Date(`${datos.proximoVencimiento}T12:00:00`).toLocaleDateString("es-AR", {
        day: "2-digit",
        month: "long",
        year: "numeric",
      })
    : null;

  return `
    <h2>¡Recibimos tu pago, ${datos.nombre}!</h2>
    <p style="color: #333;">Te confirmamos que registramos el pago de tu cuota de ${datos.proyectoNombre}:</p>
    <div style="margin: 20px 0; padding: 16px; border: 1px solid #b3e0c6; background: #f0faf3; border-radius: 8px;">
      <p style="margin: 0 0 4px; color: #333;"><b>Cuota:</b> ${datos.numeroCuota} de ${datos.totalCuotas}</p>
      <p style="margin: 0; color: #333;"><b>Monto pagado:</b> ${
        datos.pagoEnPesos
          ? `${montoTexto(datos.pagoEnPesos.montoArs, "ARS")} (equivalente a ${montoTexto(datos.montoPagadoUsd, "USD")}, tipo de cambio ${montoTexto(datos.pagoEnPesos.cotizacion, "ARS")})`
          : montoTexto(datos.montoPagadoUsd, datos.moneda)
      }</p>
    </div>
    ${
      datos.cuotasRestantes > 0
        ? `<p style="margin: 0; color: #333;">
             Te quedan <b>${datos.cuotasRestantes}</b> cuota${datos.cuotasRestantes === 1 ? "" : "s"} más.
             ${proximo ? `La próxima vence el <b>${proximo}</b>.` : ""}
           </p>`
        : `<p style="margin: 0; color: #333;"><b>¡Esta era tu última cuota! Terminaste de abonar tu plan de financiación.</b></p>`
    }
    <div style="margin-top: 16px;">${barraProgresoCuotas(datos.totalCuotas - datos.cuotasRestantes, datos.totalCuotas)}</div>
    ${botonMisCuotas(datos.linkPortal)}
    <p style="margin: 16px 0 0; color: #333;">
      Ante cualquier consulta, respondé este correo o escribinos por WhatsApp.
    </p>
  `;
}

/** Arma el HTML del mail que avisa al cliente el día/horario de la firma en escribanía,
 * con los datos de la escribanía del proyecto y la documentación requerida. */
export function armarMailFirmaEscribania(datos: {
  nombre: string;
  proyectoNombre: string;
  manzana: string;
  lotes: { numero: string; superficieM2: number }[];
  fecha: string;
  horario: string;
  escribaniaNombre: string | null;
  escribaniaDireccion: string | null;
  escribaniaMapsUrl: string | null;
  escribaniaInstrucciones: string | null;
  documentosRequeridos: string[];
}) {
  const filasLotes = datos.lotes
    .map((l) => `<li>Lote ${l.numero}${l.superficieM2 ? ` &ndash; ${l.superficieM2} m²` : ""}</li>`)
    .join("");
  const fechaFormateada = new Date(`${datos.fecha}T00:00:00`).toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const filasDocumentos = [...datos.documentosRequeridos, "DNI físico (obligatorio)"]
    .map((d) => `<li>${d}</li>`)
    .join("");

  return `
    <h2>¡Ya tenemos día y horario para tu firma, ${datos.nombre}!</h2>
    <p style="margin: 16px 0 4px; color: #333;"><b>PROYECTO:</b> ${datos.proyectoNombre}</p>
    <p style="margin: 0 0 4px; color: #333;"><b>MANZANA:</b> ${datos.manzana}</p>
    <p style="margin: 0 0 4px; color: #333;"><b>LOTE/S:</b></p>
    <ul style="color: #333;">${filasLotes}</ul>
    <p style="margin: 16px 0 4px; color: #333;"><b>FECHA DE FIRMA:</b> ${fechaFormateada}</p>
    <p style="margin: 0 0 4px; color: #333;"><b>HORARIO:</b> ${datos.horario} hs</p>
    ${
      datos.escribaniaNombre || datos.escribaniaDireccion
        ? `<p style="margin: 16px 0 4px; color: #333;"><b>ESCRIBANÍA:</b> ${datos.escribaniaNombre ?? ""}</p>
           ${datos.escribaniaDireccion ? `<p style="margin: 0 0 4px; color: #333;"><b>DIRECCIÓN:</b> ${datos.escribaniaDireccion}</p>` : ""}
           ${
             datos.escribaniaMapsUrl
               ? `<p style="margin: 0 0 4px;"><a href="${datos.escribaniaMapsUrl}" target="_blank" rel="noopener noreferrer" style="color: #16a34a; font-weight: 600;">Ver ubicación en Google Maps</a></p>`
               : ""
           }`
        : ""
    }
    <div style="margin-top: 20px; padding: 16px; border: 1px solid #f5c6cb; background: #fff5f5; border-radius: 8px;">
      <p style="margin: 0 0 8px; font-weight: bold; color: #c0392b;">Documentación a presentar</p>
      <ul style="margin: 0; color: #333;">${filasDocumentos}</ul>
      <p style="margin: 8px 0 0; color: #c0392b;"><b>Es imprescindible presentarte con tu DNI físico</b> — no se aceptan copias ni versiones digitales.</p>
    </div>
    ${datos.escribaniaInstrucciones ? `<p style="margin: 16px 0 4px; color: #333;">${datos.escribaniaInstrucciones}</p>` : ""}
    <p style="margin: 16px 0 0; color: #333;">Ante cualquier consulta, respondé este correo o escribinos por WhatsApp.</p>
  `;
}

export type AdjuntoEmail = { filename: string; content: string };

/** Mail del dueño del sitio (va en copia en las facturas enviadas). */
export const EMAIL_DUENO = EMAIL_TO;

async function enviar(to: string, subject: string, html: string, adjuntos?: AdjuntoEmail[], cc?: string[]) {
  const copia = (cc ?? []).map((c) => c.trim()).filter((c) => c && c.toLowerCase() !== to.trim().toLowerCase());
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: EMAIL_FROM,
      to: [to],
      ...(copia.length > 0 ? { cc: copia } : {}),
      reply_to: EMAIL_TO,
      subject,
      html: conFirma(html),
      ...(adjuntos && adjuntos.length > 0 ? { attachments: adjuntos } : {}),
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Resend error (${res.status}): ${text}`);
  }

  return { skipped: false as const };
}

/**
 * Envía un email de notificación al dueño del sitio (EMAIL_TO) vía Resend
 * (https://resend.com). Si RESEND_API_KEY no está configurada, no hace nada
 * (modo demo/dev).
 */
export async function sendNotificationEmail(subject: string, html: string) {
  if (!RESEND_API_KEY) return { skipped: true as const };
  return enviar(EMAIL_TO, subject, html);
}

/**
 * Envía un email a un destinatario puntual (ej. un cliente), a diferencia de
 * sendNotificationEmail que siempre le avisa al dueño del sitio.
 * Si RESEND_API_KEY no está configurada, no hace nada (modo demo/dev).
 */
export async function sendEmail(to: string, subject: string, html: string, adjuntos?: AdjuntoEmail[], cc?: string[]) {
  if (!RESEND_API_KEY || !to) return { skipped: true as const };
  return enviar(to, subject, html, adjuntos, cc);
}

export type EmailMasivo = { to: string; subject: string; html: string; headers?: Record<string, string> };

/**
 * Envía mails masivos (newsletter) con la API batch de Resend: hasta 100 por
 * llamada, con una pausa entre tandas para no pasar el límite de pedidos por
 * segundo. No agrega la firma (el newsletter tiene su propio diseño).
 * Devuelve cuántos se enviaron y cuántos fallaron.
 */
export async function sendEmailsMasivos(mails: EmailMasivo[]): Promise<{ enviados: number; fallidos: number; errores: string[] }> {
  if (!RESEND_API_KEY) throw new Error("Falta configurar RESEND_API_KEY: no se puede enviar el newsletter.");
  let enviados = 0;
  let fallidos = 0;
  const errores: string[] = [];

  for (let i = 0; i < mails.length; i += 100) {
    const tanda = mails.slice(i, i + 100);
    try {
      const res = await fetch("https://api.resend.com/emails/batch", {
        method: "POST",
        headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify(
          tanda.map((m) => ({
            from: EMAIL_FROM,
            to: [m.to],
            reply_to: EMAIL_TO,
            subject: m.subject,
            html: m.html,
            ...(m.headers ? { headers: m.headers } : {}),
          }))
        ),
      });
      if (res.ok) enviados += tanda.length;
      else {
        fallidos += tanda.length;
        errores.push(`Resend (${res.status}): ${(await res.text()).slice(0, 300)}`);
      }
    } catch (err) {
      fallidos += tanda.length;
      errores.push(err instanceof Error ? err.message : String(err));
    }
    if (i + 100 < mails.length) await new Promise((r) => setTimeout(r, 700));
  }

  return { enviados, fallidos, errores };
}
