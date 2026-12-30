/** Lectura de un lead de formulario instantáneo de Meta: datos de la persona y anuncio de procedencia. */

const GRAPH = "https://graph.facebook.com/v21.0";

export type CampoLead = { name: string; values?: string[] };

export type DetalleLeadMeta = {
  field_data?: CampoLead[];
  created_time?: string;
  campaign_name?: string;
  adset_name?: string;
  ad_name?: string;
  platform?: string;
};

/** Pide el lead a Meta con su campaña, conjunto y anuncio. Si el token no puede ver los anuncios, trae al menos los datos de la persona. */
export async function pedirLeadMeta(leadgenId: string, token: string): Promise<DetalleLeadMeta | null> {
  for (const campos of ["field_data,created_time,campaign_name,adset_name,ad_name,platform", "field_data,created_time"]) {
    const res = await fetch(`${GRAPH}/${leadgenId}?fields=${campos}&access_token=${encodeURIComponent(token)}`);
    if (res.ok) return (await res.json()) as DetalleLeadMeta;
    console.error("Error consultando lead de Meta", await res.text());
  }
  return null;
}

const sinAcentos = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function campo(campos: CampoLead[], prueba: RegExp): string {
  for (const c of campos) {
    const valor = c.values?.[0]?.trim();
    if (valor && prueba.test(sinAcentos(c.name ?? ""))) return valor;
  }
  return "";
}

/** Acepta los campos estándar de Meta y también preguntas propias ("Teléfono", "Teléfono (WhatsApp)"…). */
export function datosPersona(campos: CampoLead[]) {
  const nombreCompleto = campo(campos, /^(full_name|nombre_completo|nombre_y_apellido|name)\b/);
  const partes = [campo(campos, /^(first_name|nombre)$/), campo(campos, /^(last_name|apellido)$/)].filter(Boolean).join(" ");
  return {
    nombre: nombreCompleto || partes || "Consulta de Meta Ads",
    email: campo(campos, /e-?mail|correo/),
    telefono: campo(campos, /phone|telefono|celular|whatsapp/),
  };
}

export type TipoInteres = "COMPRADOR" | "INVERSOR" | "PROPIETARIO";

/** El tipo de interés sale del nombre del anuncio (o del conjunto), porque el formulario solo pide tres datos. */
export function tipoInteres(anuncio?: string | null, conjunto?: string | null): TipoInteres | null {
  for (const texto of [anuncio, conjunto]) {
    const t = sinAcentos(texto ?? "");
    if (/propietari|tasaci|captaci/.test(t)) return "PROPIETARIO";
    if (/inversor|inversion/.test(t)) return "INVERSOR";
    if (/comprador|compra/.test(t)) return "COMPRADOR";
  }
  return null;
}

export function observacionesLeadMeta(d: DetalleLeadMeta, interes: TipoInteres | null): string {
  return [
    "Lead generado desde un formulario de Meta Ads (Facebook/Instagram).",
    d.campaign_name && `Campaña: ${d.campaign_name}`,
    d.adset_name && `Conjunto: ${d.adset_name}`,
    d.ad_name && `Anuncio: ${d.ad_name}`,
    interes && `Tipo de interés: ${interes}`,
  ]
    .filter(Boolean)
    .join("\n");
}
